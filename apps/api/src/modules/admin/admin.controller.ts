import { Body, Controller, Delete, Get, Header, HttpCode, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { z } from 'zod';
import { type AuthRequest, CurrentUser, Roles } from '../../common/auth/auth.decorators';
import type { AuthUser } from '../../common/auth/session.service';
import { id, page, ZodPipe } from '../../common/http/validation';
import { createUserSchema, resetPasswordSchema, updateUserSchema } from '../auth/auth.schemas';
import { AdminService } from './admin.service';

const userQuery = page.extend({
    q: z.string().trim().max(60).optional(),
    status: z.enum(['PENDING', 'ACTIVE', 'DISABLED']).optional(),
    role: z.enum(['ADMIN', 'LEARNER']).optional(),
});
const userId = new ZodPipe(id);

@Controller('api/admin')
@Roles('ADMIN')
export class AdminController {
    constructor(private readonly admin: AdminService) {}

    @Get('overview')
    @Header('Cache-Control', 'no-store')
    overview() {
        return this.admin.overview();
    }

    @Get('users')
    @Header('Cache-Control', 'no-store')
    list(@Query(new ZodPipe(userQuery)) query: z.infer<typeof userQuery>) {
        return this.admin.list(query);
    }

    @Post('users')
    create(
        @CurrentUser() me: AuthUser,
        @Body(new ZodPipe(createUserSchema)) body: z.infer<typeof createUserSchema>,
        @Req() req: AuthRequest,
    ) {
        return this.admin.create(me, body, req);
    }

    @Patch('users/:id')
    update(
        @CurrentUser() me: AuthUser,
        @Param('id', userId) target: number,
        @Body(new ZodPipe(updateUserSchema)) body: z.infer<typeof updateUserSchema>,
        @Req() req: AuthRequest,
    ) {
        return this.admin.update(me, target, body, req);
    }

    @Post('users/:id/password')
    @HttpCode(200)
    resetPassword(
        @CurrentUser() me: AuthUser,
        @Param('id', userId) target: number,
        @Body(new ZodPipe(resetPasswordSchema)) body: z.infer<typeof resetPasswordSchema>,
        @Req() req: AuthRequest,
    ) {
        return this.admin.resetPassword(me, target, body, req);
    }

    @Post('users/:id/unlock')
    @HttpCode(200)
    unlock(@CurrentUser() me: AuthUser, @Param('id', userId) target: number, @Req() req: AuthRequest) {
        return this.admin.unlock(me, target, req);
    }

    @Post('users/:id/approve')
    @HttpCode(200)
    approve(@CurrentUser() me: AuthUser, @Param('id', userId) target: number, @Req() req: AuthRequest) {
        return this.admin.approve(me, target, req);
    }

    @Delete('users/:id')
    @HttpCode(200)
    reject(@CurrentUser() me: AuthUser, @Param('id', userId) target: number, @Req() req: AuthRequest) {
        return this.admin.reject(me, target, req);
    }

    @Get('audit-logs')
    @Header('Cache-Control', 'no-store')
    logs(@Query(new ZodPipe(page)) query: z.infer<typeof page>) {
        return this.admin.auditLogs(query.page, query.pageSize);
    }
}
