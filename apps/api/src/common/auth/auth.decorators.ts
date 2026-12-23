import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Request } from 'express';
import type { Role } from '../../generated/prisma/enums';
import type { AuthUser } from './session.service';

export const IS_PUBLIC = 'auth:public';
export const ROLES = 'auth:roles';
export const ALLOW_PASSWORD_CHANGE = 'auth:password-change';

/** Không cần đăng nhập. */
export const Public = () => SetMetadata(IS_PUBLIC, true);
/** Chỉ các vai trò này mới được gọi. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES, roles);
/** Vẫn gọi được khi tài khoản đang phải đổi mật khẩu tạm. */
export const AllowPendingPasswordChange = () => SetMetadata(ALLOW_PASSWORD_CHANGE, true);

export interface AuthRequest extends Request {
    user?: AuthUser;
    sessionId?: string;
}

export const CurrentUser = createParamDecorator(
    (_: unknown, context: ExecutionContext) => context.switchToHttp().getRequest<AuthRequest>().user!,
);
export const CurrentSession = createParamDecorator(
    (_: unknown, context: ExecutionContext) => context.switchToHttp().getRequest<AuthRequest>().sessionId!,
);
