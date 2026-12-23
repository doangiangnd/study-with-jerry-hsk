import {
    BadRequestException,
    ConflictException,
    Injectable,
    Logger,
    NotFoundException,
    type OnApplicationBootstrap,
} from '@nestjs/common';
import type { Request } from 'express';
import type { z } from 'zod';
import { type AuthUser, SessionService, userSelect } from '../../common/auth/session.service';
import { hashPassword, verifyPassword } from '../../common/security/password';
import type { Prisma } from '../../generated/prisma/client';
import { env } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { createUserSchema, resetPasswordSchema, updateUserSchema } from '../auth/auth.schemas';
import { uniqueError } from '../auth/auth.service';

export interface UserQuery {
    q?: string;
    status?: 'PENDING' | 'ACTIVE' | 'DISABLED';
    role?: 'ADMIN' | 'LEARNER';
    page: number;
    pageSize: number;
}

const ADMIN_SEED = 'admin-seed';

@Injectable()
export class AdminService implements OnApplicationBootstrap {
    private readonly logger = new Logger('Admin');

    constructor(
        private readonly prisma: PrismaService,
        private readonly sessions: SessionService,
        private readonly audit: AuditService,
    ) {}

    /**
     * Tạo tài khoản admin theo ADMIN_USERNAME/ADMIN_PASSWORD. Khi ADMIN_PASSWORD đổi, mật khẩu admin được đặt lại
     * và mọi phiên admin bị đăng xuất; giữ nguyên biến thì mật khẩu admin tự đổi trên web vẫn giữ.
     */
    async onApplicationBootstrap() {
        const { ADMIN_USERNAME: username, ADMIN_PASSWORD: password } = env();
        if (!password) {
            if (!(await this.prisma.user.count({ where: { role: 'ADMIN', status: 'ACTIVE' } })))
                this.logger.warn('Chưa có ADMIN_PASSWORD nên chưa có tài khoản admin.');
            return;
        }
        if ([...password].length < 12 || password.length > 128) {
            this.logger.error('ADMIN_PASSWORD phải có từ 12 đến 128 ký tự; chưa áp dụng.');
            return;
        }
        const seed = await this.prisma.setting.findUnique({ where: { key: ADMIN_SEED } });
        const user = await this.prisma.user.findUnique({ where: { username } });
        const seedHash = (seed?.value as { hash?: string } | null)?.hash ?? null;
        if (user && seedHash && (await verifyPassword(password, seedHash))) return;
        const passwordHash = await hashPassword(password);
        const admin = await this.prisma.user.upsert({
            where: { username },
            create: { username, displayName: 'Quản trị viên', passwordHash, role: 'ADMIN', status: 'ACTIVE' },
            update: {
                passwordHash,
                role: 'ADMIN',
                status: 'ACTIVE',
                failedLogins: 0,
                lockedUntil: null,
                mustChangePassword: false,
            },
        });
        await this.prisma.setting.upsert({
            where: { key: ADMIN_SEED },
            create: { key: ADMIN_SEED, value: { hash: passwordHash } },
            update: { value: { hash: passwordHash } },
        });
        if (user) await this.sessions.destroyAll(admin.id);
        await this.audit.record('admin-seed', null, null, admin.id);
        this.logger.log(`Đã ${user ? 'đặt lại mật khẩu' : 'tạo'} tài khoản admin "${username}" theo ADMIN_PASSWORD.`);
    }

    async overview() {
        const since = new Date(Date.now() - 7 * 86_400_000),
            today = new Date(new Date().toISOString().slice(0, 10));
        const [byStatus, sessionsToday, active7, words] = await Promise.all([
            this.prisma.user.groupBy({ by: ['status'], _count: { _all: true } }),
            this.prisma.studySession.count({ where: { day: { gte: today } } }),
            this.prisma.studySession.findMany({
                where: { day: { gte: since } },
                distinct: ['userId'],
                select: { userId: true },
            }),
            this.prisma.word.count(),
        ]);
        const count = (s: string) => byStatus.find(b => b.status === s)?._count._all ?? 0;
        return {
            users: { active: count('ACTIVE'), pending: count('PENDING'), disabled: count('DISABLED') },
            sessionsToday,
            activeLearners7d: active7.length,
            words,
        };
    }

    async list({ q, status, role, page, pageSize }: UserQuery) {
        const where: Prisma.UserWhereInput = {
            ...(status && { status }),
            ...(role && { role }),
            ...(q && {
                OR: [
                    { username: { contains: q, mode: 'insensitive' } },
                    { displayName: { contains: q, mode: 'insensitive' } },
                    { email: { contains: q, mode: 'insensitive' } },
                ],
            }),
        };
        const [total, users] = await Promise.all([
            this.prisma.user.count({ where }),
            this.prisma.user.findMany({
                where,
                orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
                skip: (page - 1) * pageSize,
                take: pageSize,
                select: { ...userSelect, lastLoginAt: true, lockedUntil: true, _count: { select: { sessions: true } } },
            }),
        ]);
        const ids = users.map(u => u.id);
        const stats = ids.length
            ? await this.prisma.studySession.groupBy({
                  by: ['userId'],
                  where: { userId: { in: ids } },
                  _sum: { answered: true, seconds: true },
                  _max: { day: true },
              })
            : [];
        const learned = ids.length
            ? await this.prisma.wordProgress.groupBy({
                  by: ['userId'],
                  where: { userId: { in: ids }, status: { gt: 0 } },
                  _count: { _all: true },
              })
            : [];
        return {
            total,
            page,
            pageSize,
            items: users.map(({ _count, lockedUntil, ...u }) => {
                const s = stats.find(x => x.userId === u.id);
                return {
                    ...u,
                    locked: Boolean(lockedUntil && lockedUntil.getTime() > Date.now()),
                    devices: _count.sessions,
                    answers: s?._sum.answered ?? 0,
                    seconds: s?._sum.seconds ?? 0,
                    lastStudyDay: s?._max.day?.toISOString().slice(0, 10) ?? null,
                    learned: learned.find(x => x.userId === u.id)?._count._all ?? 0,
                };
            }),
        };
    }

    async create(admin: AuthUser, input: z.infer<typeof createUserSchema>, req: Request) {
        try {
            const user = await this.prisma.user.create({
                data: {
                    username: input.username,
                    displayName: input.displayName,
                    email: input.email ?? null,
                    role: input.role,
                    status: 'ACTIVE',
                    mustChangePassword: true,
                    passwordHash: await hashPassword(input.password),
                },
                select: userSelect,
            });
            await this.audit.record('user-create', admin.id, req, user.id, { role: user.role });
            return user;
        } catch (err) {
            throw uniqueError(err) ?? err;
        }
    }

    async update(admin: AuthUser, id: number, input: z.infer<typeof updateUserSchema>, req: Request) {
        const user = await this.find(id);
        if (user.status === 'PENDING') throw new ConflictException('pending');
        // Không tự khóa hoặc tự hạ quyền mình, để hệ thống luôn còn người quản trị.
        if (id === admin.id && ((input.status && input.status !== 'ACTIVE') || (input.role && input.role !== 'ADMIN')))
            throw new BadRequestException('self');
        try {
            const updated = await this.prisma.user.update({
                where: { id },
                select: userSelect,
                data: {
                    ...(input.displayName && { displayName: input.displayName }),
                    ...(input.email !== undefined && { email: input.email }),
                    ...(input.role && { role: input.role }),
                    ...(input.status && { status: input.status }),
                },
            });
            if (input.status === 'DISABLED' || (input.role && input.role !== user.role))
                await this.sessions.destroyAll(id);
            await this.audit.record('user-update', admin.id, req, id, { ...input });
            return updated;
        } catch (err) {
            throw uniqueError(err) ?? err;
        }
    }

    /** Đặt mật khẩu tạm: mở khóa, đăng xuất mọi thiết bị, người dùng phải đổi khi đăng nhập lại. */
    async resetPassword(admin: AuthUser, id: number, input: z.infer<typeof resetPasswordSchema>, req: Request) {
        const user = await this.find(id);
        if (input.password.toLowerCase() === user.username) throw new BadRequestException('password-username');
        await this.prisma.user.update({
            where: { id },
            data: {
                passwordHash: await hashPassword(input.password),
                mustChangePassword: id !== admin.id,
                failedLogins: 0,
                lockedUntil: null,
            },
        });
        await this.sessions.destroyAll(id, id === admin.id ? (req as { sessionId?: string }).sessionId : undefined);
        await this.audit.record('user-password-reset', admin.id, req, id);
        return { done: true };
    }

    async unlock(admin: AuthUser, id: number, req: Request) {
        await this.find(id);
        await this.prisma.user.update({ where: { id }, data: { failedLogins: 0, lockedUntil: null } });
        await this.audit.record('user-unlock', admin.id, req, id);
        return { done: true };
    }

    async approve(admin: AuthUser, id: number, req: Request) {
        const { count } = await this.prisma.user.updateMany({
            where: { id, status: 'PENDING' },
            data: { status: 'ACTIVE' },
        });
        if (!count) throw new NotFoundException('user');
        await this.audit.record('user-approve', admin.id, req, id);
        return { done: true };
    }

    /** Chỉ xóa được đăng ký đang chờ duyệt; tài khoản đã dùng thì khóa thay vì xóa, để giữ lịch sử học. */
    async reject(admin: AuthUser, id: number, req: Request) {
        const user = await this.prisma.user.findFirst({ where: { id, status: 'PENDING' }, select: { username: true } });
        if (!user) throw new NotFoundException('user');
        await this.prisma.user.deleteMany({ where: { id, status: 'PENDING' } });
        await this.audit.record('user-reject', admin.id, req, null, { username: user.username });
        return { done: true };
    }

    async auditLogs(page: number, pageSize: number) {
        const [total, items] = await Promise.all([
            this.prisma.auditLog.count(),
            this.prisma.auditLog.findMany({
                orderBy: { id: 'desc' },
                skip: (page - 1) * pageSize,
                take: pageSize,
                select: {
                    id: true,
                    action: true,
                    targetId: true,
                    detail: true,
                    ip: true,
                    createdAt: true,
                    actor: { select: { id: true, username: true } },
                },
            }),
        ]);
        const targets = await this.prisma.user.findMany({
            where: { id: { in: items.flatMap(i => (i.targetId ? [i.targetId] : [])) } },
            select: { id: true, username: true },
        });
        return {
            total,
            page,
            pageSize,
            items: items.map(i => ({ ...i, target: targets.find(t => t.id === i.targetId) ?? null })),
        };
    }

    private async find(id: number) {
        const user = await this.prisma.user.findUnique({ where: { id }, select: userSelect });
        if (!user) throw new NotFoundException('user');
        return user;
    }
}
