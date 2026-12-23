import {
    type CanActivate,
    type ExecutionContext,
    ForbiddenException,
    Injectable,
    UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Response } from 'express';
import type { Role } from '../../generated/prisma/enums';
import { ALLOW_PASSWORD_CHANGE, type AuthRequest, IS_PUBLIC, ROLES } from './auth.decorators';
import { SessionService } from './session.service';

/** Mặc định mọi API đều cần đăng nhập; @Public() mở cho khách, @Roles() giới hạn vai trò. */
@Injectable()
export class AuthGuard implements CanActivate {
    constructor(
        private readonly reflector: Reflector,
        private readonly sessions: SessionService,
    ) {}

    async canActivate(context: ExecutionContext) {
        const targets = [context.getHandler(), context.getClass()];
        const http = context.switchToHttp(),
            req = http.getRequest<AuthRequest>(),
            res = http.getResponse<Response>();
        const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets);
        const found = await this.sessions.resolve(req, res);
        if (found) Object.assign(req, found);
        if (isPublic) return true;
        if (!found) throw new UnauthorizedException('unauthenticated');
        if (found.user.mustChangePassword && !this.reflector.getAllAndOverride<boolean>(ALLOW_PASSWORD_CHANGE, targets))
            throw new ForbiddenException('password-change-required');
        const roles = this.reflector.getAllAndOverride<Role[]>(ROLES, targets);
        if (roles?.length && !roles.includes(found.user.role)) throw new ForbiddenException('forbidden');
        return true;
    }
}
