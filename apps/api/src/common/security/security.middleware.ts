import { ForbiddenException, Injectable, UnsupportedMediaTypeException, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { env } from '../../config/env';
import { CSRF_COOKIE, CSRF_HEADER, SessionService } from '../auth/session.service';

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Chống CSRF cho /api theo kiểu double-submit (như Laravel/Sanctum): mọi request ghi dữ liệu phải gửi lại
 * giá trị cookie XSRF-TOKEN trong header X-XSRF-TOKEN, và Origin (nếu có) phải là chính trang này.
 */
@Injectable()
export class CsrfMiddleware implements NestMiddleware {
    constructor(private readonly sessions: SessionService) {}

    use(req: Request, res: Response, next: NextFunction) {
        const cookie = req.cookies?.[CSRF_COOKIE];
        if (SAFE.has(req.method)) {
            if (typeof cookie !== 'string' || !cookie) this.sessions.issueCsrf(res);
            return next();
        }
        const origin = req.headers.origin;
        if (origin && origin !== `${req.protocol}://${req.headers.host}` && !env().trustedOrigins.includes(origin))
            throw new ForbiddenException('origin');
        if (req.headers['sec-fetch-site'] === 'cross-site') throw new ForbiddenException('origin');
        const header = req.headers[CSRF_HEADER];
        if (
            typeof cookie !== 'string' ||
            typeof header !== 'string' ||
            !cookie ||
            cookie.length !== header.length ||
            !timingSafeEqual(Buffer.from(cookie), Buffer.from(header))
        ) {
            this.sessions.issueCsrf(res);
            throw new ForbiddenException('csrf');
        }
        if (!req.is('application/json') && req.headers['content-length'] && req.headers['content-length'] !== '0')
            throw new UnsupportedMediaTypeException('json');
        next();
    }
}
