import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type { CookieOptions, Request, Response } from 'express';
import { env } from '../../config/env';
import type { Role, UserStatus } from '../../generated/prisma/enums';
import { PrismaService } from '../../prisma/prisma.service';
import { clientIp, userAgent } from '../http/validation';
import { newToken, sha256 } from '../security/password';

export interface AuthUser {
    id: number;
    username: string;
    displayName: string;
    email: string | null;
    role: Role;
    status: UserStatus;
    mustChangePassword: boolean;
    createdAt: Date;
}

export const userSelect = {
    id: true,
    username: true,
    displayName: true,
    email: true,
    role: true,
    status: true,
    mustChangePassword: true,
    createdAt: true,
} as const;

const HOUR = 3_600_000,
    DAY = 24 * HOUR;
/** "Ghi nhớ đăng nhập": 30 ngày, tự gia hạn khi dùng. Không ghi nhớ: 12 giờ, mất khi đóng trình duyệt. */
const PERSISTENT_MS = 30 * DAY,
    SESSION_MS = 12 * HOUR,
    TOUCH_MS = 10 * 60_000;
export const CSRF_COOKIE = 'XSRF-TOKEN',
    CSRF_HEADER = 'x-xsrf-token';

@Injectable()
export class SessionService implements OnModuleInit, OnModuleDestroy {
    private readonly logger = new Logger('Session');
    private timer?: NodeJS.Timeout;

    constructor(private readonly prisma: PrismaService) {}

    /** Tên có tiền tố __Host- trên HTTPS: trình duyệt bắt buộc Secure, Path=/ và không cho tên miền con ghi đè. */
    get cookieName() {
        return env().secureCookies ? '__Host-swj_session' : 'swj_session';
    }

    private options(maxAge?: number): CookieOptions {
        return { httpOnly: true, secure: env().secureCookies, sameSite: 'lax', path: '/', ...(maxAge && { maxAge }) };
    }

    async create(userId: number, persistent: boolean, req: Request, res: Response) {
        const token = newToken();
        await this.prisma.session.create({
            data: {
                id: sha256(token),
                userId,
                persistent,
                expiresAt: new Date(Date.now() + (persistent ? PERSISTENT_MS : SESSION_MS)),
                ip: clientIp(req),
                userAgent: userAgent(req),
            },
        });
        res.cookie(this.cookieName, token, this.options(persistent ? PERSISTENT_MS : undefined));
        // Mã chống CSRF mới cho phiên mới.
        this.issueCsrf(res);
    }

    /** Tìm phiên từ cookie. Hết hạn hoặc tài khoản không còn hoạt động thì coi như chưa đăng nhập. */
    async resolve(req: Request, res: Response) {
        const token = req.cookies?.[this.cookieName];
        if (typeof token !== 'string' || token.length < 20 || token.length > 100) return null;
        const id = sha256(token),
            now = Date.now();
        const session = await this.prisma.session.findUnique({
            where: { id },
            include: { user: { select: userSelect } },
        });
        if (!session || session.expiresAt.getTime() <= now || session.user.status !== 'ACTIVE') {
            if (session) await this.prisma.session.delete({ where: { id } }).catch(() => undefined);
            res.clearCookie(this.cookieName, this.options());
            return null;
        }
        if (now - session.lastSeenAt.getTime() > TOUCH_MS) {
            const expiresAt = session.persistent ? new Date(now + PERSISTENT_MS) : session.expiresAt;
            await this.prisma.session
                .update({ where: { id }, data: { lastSeenAt: new Date(now), expiresAt } })
                .catch(() => undefined);
            if (session.persistent) res.cookie(this.cookieName, token, this.options(PERSISTENT_MS));
        }
        return { user: session.user, sessionId: id };
    }

    async destroy(id: string, res?: Response) {
        await this.prisma.session.deleteMany({ where: { id } });
        if (res) res.clearCookie(this.cookieName, this.options());
    }

    /** Đăng xuất mọi thiết bị của một người, trừ phiên đang dùng nếu có. */
    async destroyAll(userId: number, except?: string) {
        const { count } = await this.prisma.session.deleteMany({
            where: { userId, ...(except && { id: { not: except } }) },
        });
        return count;
    }

    issueCsrf(res: Response) {
        const token = newToken();
        // Không httpOnly: giao diện đọc rồi gửi lại trong header X-XSRF-TOKEN. Trang khác không đọc được cookie này.
        res.cookie(CSRF_COOKIE, token, { httpOnly: false, secure: env().secureCookies, sameSite: 'strict', path: '/' });
        return token;
    }

    onModuleInit() {
        const sweep = () =>
            this.prisma.session.deleteMany({ where: { expiresAt: { lt: new Date() } } }).then(
                ({ count }) => count && this.logger.log(`Đã xóa ${count} phiên hết hạn.`),
                err => this.logger.warn('Chưa dọn được phiên hết hạn: ' + err.message),
            );
        this.timer = setInterval(sweep, 6 * HOUR);
        this.timer.unref();
        void sweep();
    }

    onModuleDestroy() {
        clearInterval(this.timer);
    }
}
