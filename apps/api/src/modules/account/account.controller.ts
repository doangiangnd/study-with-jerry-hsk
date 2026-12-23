import {
    Body,
    Controller,
    Delete,
    ForbiddenException,
    Get,
    Header,
    HttpCode,
    NotFoundException,
    Param,
    Patch,
    Post,
    Req,
    UnauthorizedException,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { z } from 'zod';
import {
    AllowPendingPasswordChange,
    type AuthRequest,
    CurrentSession,
    CurrentUser,
} from '../../common/auth/auth.decorators';
import { type AuthUser, SessionService, userSelect } from '../../common/auth/session.service';
import { env } from '../../config/env';
import { ZodPipe } from '../../common/http/validation';
import { hashPassword, verifyPassword } from '../../common/security/password';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { changePasswordSchema, profileSchema } from '../auth/auth.schemas';
import { publicUser, uniqueError } from '../auth/auth.service';

/** Tài khoản của chính người đang đăng nhập: hồ sơ, mật khẩu, các thiết bị đang đăng nhập. */
@Controller('api/account')
export class AccountController {
    constructor(
        private readonly prisma: PrismaService,
        private readonly sessions: SessionService,
        private readonly audit: AuditService,
    ) {}

    @Patch('profile')
    async profile(
        @CurrentUser() user: AuthUser,
        @Body(new ZodPipe(profileSchema)) body: z.infer<typeof profileSchema>,
        @Req() req: AuthRequest,
    ) {
        try {
            const updated = await this.prisma.user.update({
                where: { id: user.id },
                data: { displayName: body.displayName, ...(body.email !== undefined && { email: body.email }) },
                select: userSelect,
            });
            await this.audit.record('profile-update', user.id, req, user.id);
            return publicUser(updated);
        } catch (err) {
            throw uniqueError(err) ?? err;
        }
    }

    /** Đổi mật khẩu đăng xuất mọi thiết bị khác; thiết bị đang dùng giữ phiên. */
    @AllowPendingPasswordChange()
    @Throttle({ default: { limit: () => env().AUTH_RATE_LIMIT, ttl: 60_000 } })
    @Post('password')
    @HttpCode(200)
    async password(
        @CurrentUser() user: AuthUser,
        @CurrentSession() session: string,
        @Body(new ZodPipe(changePasswordSchema)) body: z.infer<typeof changePasswordSchema>,
        @Req() req: AuthRequest,
    ) {
        if (body.password.toLowerCase() === user.username) throw new ForbiddenException('password-username');
        const { passwordHash } = await this.prisma.user.findUniqueOrThrow({
            where: { id: user.id },
            select: { passwordHash: true },
        });
        if (!(await verifyPassword(body.currentPassword, passwordHash)))
            throw new UnauthorizedException('current-password');
        await this.prisma.user.update({
            where: { id: user.id },
            data: { passwordHash: await hashPassword(body.password), mustChangePassword: false },
        });
        const signedOut = await this.sessions.destroyAll(user.id, session);
        await this.audit.record('password-change', user.id, req, user.id, { signedOut });
        return { signedOut };
    }

    @AllowPendingPasswordChange()
    @Get('sessions')
    @Header('Cache-Control', 'no-store')
    async list(@CurrentUser() user: AuthUser, @CurrentSession() current: string) {
        const sessions = await this.prisma.session.findMany({
            where: { userId: user.id, expiresAt: { gt: new Date() } },
            orderBy: { lastSeenAt: 'desc' },
            select: {
                id: true,
                createdAt: true,
                lastSeenAt: true,
                expiresAt: true,
                userAgent: true,
                ip: true,
                persistent: true,
            },
        });
        // Mã băm của phiên chỉ dùng để thu hồi; cắt ngắn để không lộ nguyên giá trị.
        return sessions.map(({ id, ...s }) => ({ ...s, id: id.slice(0, 16), current: id === current }));
    }

    @Delete('sessions/:id')
    @HttpCode(200)
    async revoke(
        @CurrentUser() user: AuthUser,
        @CurrentSession() current: string,
        @Param('id') id: string,
        @Req() req: AuthRequest,
    ) {
        if (!/^[a-f0-9]{16}$/.test(id) || current.startsWith(id)) throw new NotFoundException('session');
        const { count } = await this.prisma.session.deleteMany({ where: { userId: user.id, id: { startsWith: id } } });
        if (!count) throw new NotFoundException('session');
        await this.audit.record('sessions-revoke', user.id, req, user.id, { count });
        return { signedOut: count };
    }

    @AllowPendingPasswordChange()
    @Post('sessions/revoke-others')
    @HttpCode(200)
    async revokeOthers(@CurrentUser() user: AuthUser, @CurrentSession() current: string, @Req() req: AuthRequest) {
        const signedOut = await this.sessions.destroyAll(user.id, current);
        await this.audit.record('sessions-revoke', user.id, req, user.id, { count: signedOut });
        return { signedOut };
    }
}
