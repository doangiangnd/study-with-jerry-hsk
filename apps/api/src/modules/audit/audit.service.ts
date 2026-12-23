import { Global, Injectable, Logger, Module } from '@nestjs/common';
import type { Request } from 'express';
import { clientIp } from '../../common/http/validation';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

export type AuditAction =
    | 'login'
    | 'login-failed'
    | 'logout'
    | 'register'
    | 'password-change'
    | 'profile-update'
    | 'sessions-revoke'
    | 'user-create'
    | 'user-update'
    | 'user-approve'
    | 'user-reject'
    | 'user-password-reset'
    | 'user-unlock'
    | 'admin-seed'
    | 'book-import'
    | 'book-hide'
    | 'book-show';

/** Nhật ký thao tác quan trọng. Ghi lỗi thì chỉ cảnh báo, không làm hỏng thao tác chính. Không bao giờ ghi mật khẩu. */
@Injectable()
export class AuditService {
    private readonly logger = new Logger('Audit');

    constructor(private readonly prisma: PrismaService) {}

    async record(
        action: AuditAction,
        actorId: number | null,
        req: Request | null,
        targetId?: number | null,
        detail?: Prisma.InputJsonValue,
    ) {
        try {
            await this.prisma.auditLog.create({
                data: { action, actorId, targetId: targetId ?? null, detail, ip: req ? clientIp(req) : null },
            });
        } catch (err) {
            this.logger.warn(`Chưa ghi được nhật ký ${action}: ${(err as Error).message}`);
        }
    }
}

@Global()
@Module({ providers: [AuditService], exports: [AuditService] })
export class AuditModule {}
