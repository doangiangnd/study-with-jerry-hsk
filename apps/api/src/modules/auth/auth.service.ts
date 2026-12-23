import {
    ConflictException,
    ForbiddenException,
    HttpException,
    Injectable,
    UnauthorizedException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type { z } from 'zod';
import { type AuthUser, SessionService, userSelect } from '../../common/auth/session.service';
import { hashPassword, sha256, verifyPassword } from '../../common/security/password';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { loginSchema, registerSchema } from './auth.schemas';

const MAX_FAILS = 10,
    LOCK_MS = 15 * 60_000,
    MAX_PENDING = 100;

export const publicUser = (u: AuthUser) => ({
    id: u.id,
    username: u.username,
    displayName: u.displayName,
    email: u.email,
    role: u.role,
    mustChangePassword: u.mustChangePassword,
    createdAt: u.createdAt,
});

@Injectable()
export class AuthService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly sessions: SessionService,
        private readonly audit: AuditService,
    ) {}

    /**
     * Sai tên hay sai mật khẩu đều trả lời như nhau. Lượt thử được ghi trước khi kiểm tra mật khẩu, nên gửi nhiều
     * request cùng lúc cũng không vượt quá giới hạn. Trạng thái chờ duyệt/bị khóa chỉ được báo khi đã nhập đúng mật khẩu.
     */
    async login({ username, password, remember }: z.infer<typeof loginSchema>, req: Request, res: Response) {
        const user = await this.prisma.user.findUnique({
            where: { username },
            select: { ...userSelect, passwordHash: true, lockedUntil: true },
        });
        if (!user) {
            await verifyPassword(password, null);
            throw new UnauthorizedException('login');
        }
        if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) throw new HttpException('locked', 429);
        const [counted] = await this.prisma.$queryRaw<{ failed_logins: number }[]>`
      UPDATE users SET failed_logins = CASE WHEN locked_until IS NOT NULL AND locked_until <= now() THEN 1 ELSE failed_logins + 1 END,
        locked_until = CASE WHEN locked_until IS NOT NULL AND locked_until <= now() THEN NULL ELSE locked_until END
      WHERE id = ${user.id} RETURNING failed_logins`;
        if (counted.failed_logins > MAX_FAILS) throw new HttpException('locked', 429);
        if (!(await verifyPassword(password, user.passwordHash))) {
            if (counted.failed_logins >= MAX_FAILS)
                await this.prisma.user.update({
                    where: { id: user.id },
                    data: { lockedUntil: new Date(Date.now() + LOCK_MS) },
                });
            await this.audit.record('login-failed', null, req, user.id);
            throw new UnauthorizedException('login');
        }
        await this.prisma.user.update({
            where: { id: user.id },
            data: { failedLogins: 0, lockedUntil: null, ...(user.status === 'ACTIVE' && { lastLoginAt: new Date() }) },
        });
        if (user.status === 'PENDING') throw new ForbiddenException('pending');
        if (user.status === 'DISABLED') throw new ForbiddenException('disabled');
        // Phiên cũ trên trình duyệt này (nếu có) bị thay bằng phiên mới.
        const old = req.cookies?.[this.sessions.cookieName];
        if (typeof old === 'string') await this.sessions.destroy(sha256(old));
        await this.sessions.create(user.id, remember, req, res);
        await this.audit.record('login', user.id, req, user.id);
        return publicUser(user);
    }

    async logout(sessionId: string | undefined, userId: number | undefined, req: Request, res: Response) {
        if (sessionId) await this.sessions.destroy(sessionId, res);
        else res.clearCookie(this.sessions.cookieName, { path: '/' });
        this.sessions.issueCsrf(res);
        if (userId) await this.audit.record('logout', userId, req, userId);
        return { done: true };
    }

    /** Ai cũng gửi được đăng ký, nhưng phải chờ admin duyệt mới đăng nhập được. */
    async register(input: z.infer<typeof registerSchema>, req: Request) {
        if ((await this.prisma.user.count({ where: { status: 'PENDING' } })) >= MAX_PENDING)
            throw new HttpException('full', 429);
        const passwordHash = await hashPassword(input.password);
        try {
            const user = await this.prisma.user.create({
                data: {
                    username: input.username,
                    displayName: input.displayName,
                    email: input.email ?? null,
                    passwordHash,
                    status: 'PENDING',
                },
                select: { id: true, username: true },
            });
            await this.audit.record('register', user.id, req, user.id);
            return { username: user.username, status: 'PENDING' as const };
        } catch (err) {
            throw uniqueError(err) ?? err;
        }
    }
}

/** Lỗi trùng tên đăng nhập hoặc email thành 409 với mã của trường bị trùng. */
export function uniqueError(err: unknown) {
    if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== 'P2002') return null;
    const target = JSON.stringify(err.meta ?? {});
    return new ConflictException(target.includes('email') ? 'email-taken' : 'username-taken');
}
