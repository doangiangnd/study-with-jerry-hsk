import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import { json, type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { env } from './config/env';
import { API_CSP, WebHandler } from './modules/web/web.handler';

export async function createApp() {
    const config = env();
    const app = await NestFactory.create<NestExpressApplication>(AppModule, {
        bodyParser: false,
        logger: config.NODE_ENV === 'test' ? ['error', 'warn'] : undefined,
    });
    app.disable('x-powered-by');
    // Render kết thúc HTTPS ở proxy phía trước: cần tin proxy để biết đúng giao thức và IP người dùng.
    app.set('trust proxy', 1);
    app.use(
        helmet({
            contentSecurityPolicy: false, // Trang HTML có CSP riêng theo mã băm script (WebHandler); API dùng API_CSP.
            crossOriginEmbedderPolicy: false,
            strictTransportSecurity: config.secureCookies ? { maxAge: 31_536_000 } : false,
            referrerPolicy: { policy: 'same-origin' },
        }),
    );
    app.use((_req: Request, res: Response, next: NextFunction) => {
        res.setHeader('Content-Security-Policy', API_CSP);
        res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
        next();
    });
    app.use(compression());
    app.use(cookieParser());
    // Tiến độ học gửi nhiều từ mỗi lượt nên cần giới hạn riêng; các API khác chỉ nhận body nhỏ.
    app.use(['/api/courses', '/api/study-sessions'], json({ limit: '512kb' }));
    // Admin nhập cả cuốn sách một lần (sách lớn nhất hiện có ~1,3 MB).
    app.use('/api/admin/books', json({ limit: '8mb' }));
    app.use(json({ limit: '16kb' }));
    app.use(new WebHandler().handle);
    app.enableShutdownHooks();
    return app;
}

async function bootstrap() {
    const app = await createApp();
    await app.listen(env().PORT, '0.0.0.0');
    new Logger('Main').log(`Study with Jerry: http://localhost:${env().PORT}`);
}

if (require.main === module)
    bootstrap().catch(err => {
        console.error(err);
        process.exit(1);
    });
