import { Body, Controller, Get, Header, HttpCode, Post, Req, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { AllowPendingPasswordChange, type AuthRequest, CurrentUser, Public } from '../../common/auth/auth.decorators';
import { type AuthUser, SessionService } from '../../common/auth/session.service';
import { env } from '../../config/env';
import { ZodPipe } from '../../common/http/validation';
import { loginSchema, registerSchema } from './auth.schemas';
import { AuthService, publicUser } from './auth.service';

/** Thử đăng nhập/đăng ký: mặc định tối đa 10 lần mỗi phút cho mỗi địa chỉ IP (AUTH_RATE_LIMIT). */
const STRICT = { default: { limit: () => env().AUTH_RATE_LIMIT, ttl: 60_000 } };

@Controller('api/auth')
export class AuthController {
    constructor(
        private readonly auth: AuthService,
        private readonly sessions: SessionService,
    ) {}

    /** Cấp cookie XSRF-TOKEN cho lần gửi biểu mẫu đầu tiên. */
    @Public()
    @Get('csrf')
    @Header('Cache-Control', 'no-store')
    csrf(@Res({ passthrough: true }) res: Response) {
        return { token: this.sessions.issueCsrf(res) };
    }

    @Public()
    @Throttle(STRICT)
    @Post('login')
    @HttpCode(200)
    @Header('Cache-Control', 'no-store')
    login(
        @Body(new ZodPipe(loginSchema)) body: ReturnType<typeof loginSchema.parse>,
        @Req() req: AuthRequest,
        @Res({ passthrough: true }) res: Response,
    ) {
        return this.auth.login(body, req, res);
    }

    @Public()
    @Throttle(STRICT)
    @Post('register')
    @HttpCode(201)
    register(
        @Body(new ZodPipe(registerSchema)) body: ReturnType<typeof registerSchema.parse>,
        @Req() req: AuthRequest,
    ) {
        return this.auth.register(body, req);
    }

    @Public()
    @Post('logout')
    @HttpCode(200)
    logout(@Req() req: AuthRequest, @Res({ passthrough: true }) res: Response) {
        return this.auth.logout(req.sessionId, req.user?.id, req, res);
    }

    @AllowPendingPasswordChange()
    @Get('me')
    @Header('Cache-Control', 'no-store')
    me(@CurrentUser() user: AuthUser) {
        return publicUser(user);
    }
}
