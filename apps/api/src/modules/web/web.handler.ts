import { Logger } from '@nestjs/common';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { env } from '../../config/env';

/** Giao diện Next.js đã build thành trang tĩnh (output: 'export'). */
export const WEB_DIR = env().WEB_DIR ?? join(__dirname, '..', '..', '..', '..', 'web', 'out');

const BASE_CSP = [
    "default-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "media-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "manifest-src 'self'",
];
export const API_CSP = "default-src 'none'; frame-ancestors 'none'";
/** Service worker cần gọi mạng cùng tên miền (lấy trang, dữ liệu, âm thanh) nên không dùng CSP chặn hết của API. */
export const WORKER_CSP = "default-src 'self'; object-src 'none'; base-uri 'none'";

/**
 * Next.js chèn script nội tuyến để khởi động trang. Thay vì mở 'unsafe-inline', server tính mã băm của từng script
 * trong trang HTML và chỉ cho phép đúng các script đó. Trang và CSP được đọc cùng lúc, tính lại khi file đổi
 * (build lại giao diện khi server đang chạy), nên hai thứ luôn khớp nhau.
 */
function policyFor(html: string) {
    const hashes = new Set<string>();
    for (const [, attrs, body] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi))
        if (!/\bsrc\s*=/.test(attrs) && body)
            hashes.add(`'sha256-${createHash('sha256').update(body).digest('base64')}'`);
    return [...BASE_CSP, `script-src 'self' ${[...hashes].join(' ')}`.trim()].join('; ');
}

interface Page {
    mtime: number;
    html: string;
    csp: string;
}

/** Phục vụ giao diện: trang HTML kèm CSP riêng, file tĩnh, trang 404. API và /healthz đi tiếp vào NestJS. */
export class WebHandler {
    private readonly logger = new Logger('Web');
    private readonly ready = existsSync(join(WEB_DIR, 'index.html'));
    private readonly pages = new Map<string, Page>();
    private readonly assets = express.static(WEB_DIR, {
        index: false,
        redirect: false,
        fallthrough: true,
        setHeaders: (res, path) => {
            const file = relative(WEB_DIR, path).split(sep).join('/');
            // File có mã băm trong tên (Next.js) không bao giờ đổi; audio cũng vậy. Trang HTML luôn kiểm tra bản mới.
            if (file === 'sw.js') res.setHeader('Content-Security-Policy', WORKER_CSP);
            res.setHeader(
                'Cache-Control',
                file.startsWith('_next/static/')
                    ? 'public, max-age=31536000, immutable'
                    : file.startsWith('audio/')
                      ? 'public, max-age=2592000'
                      : 'no-cache',
            );
        },
    });

    constructor() {
        if (!this.ready) this.logger.warn(`Chưa có giao diện ở ${WEB_DIR}. Chạy "npm run build" ở thư mục gốc.`);
    }

    readonly handle = (req: Request, res: Response, next: NextFunction) => {
        if (req.path.startsWith('/api/') || req.path === '/api' || req.path === '/healthz') return next();
        if (req.method !== 'GET' && req.method !== 'HEAD') return next();
        const page = this.page(req.path);
        if (page) return this.sendPage(res, page, 200);
        this.assets(req, res, () => {
            const missing = this.load('404.html');
            if (missing) return this.sendPage(res, missing, 404);
            next();
        });
    };

    /** /dang-nhap, /dang-nhap/ → dang-nhap/index.html hoặc dang-nhap.html. */
    private page(path: string) {
        let clean: string;
        try {
            clean = decodeURIComponent(path).replace(/^\/+|\/+$/g, '');
        } catch {
            return null;
        }
        if (clean.includes('..') || clean.includes('\0')) return null;
        for (const candidate of clean ? [`${clean}/index.html`, `${clean}.html`] : ['index.html']) {
            const found = this.load(candidate);
            if (found) return found;
        }
        return null;
    }

    private load(file: string): Page | null {
        const full = join(WEB_DIR, file);
        let mtime: number;
        try {
            const stat = statSync(full);
            if (!stat.isFile()) return null;
            mtime = stat.mtimeMs;
        } catch {
            return null;
        }
        const cached = this.pages.get(file);
        if (cached?.mtime === mtime) return cached;
        const html = readFileSync(full, 'utf8'),
            page = { mtime, html, csp: policyFor(html) };
        this.pages.set(file, page);
        return page;
    }

    private sendPage(res: Response, page: Page, status: number) {
        res.status(status);
        res.setHeader('Content-Security-Policy', page.csp);
        res.setHeader('Cache-Control', 'no-cache');
        res.type('html').send(page.html);
    }
}
