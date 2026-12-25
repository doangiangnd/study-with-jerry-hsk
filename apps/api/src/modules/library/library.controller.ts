import { Controller, Get, NotFoundException, Param, Res } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';
import { join } from 'node:path';

/** Đề thi, bài đọc (JSON) và bản thu của đề (M4A), tạo bằng scripts/import-media.mjs. */
const MEDIA_DIR = join(__dirname, '..', '..', '..', 'media');
const FILE = /^[a-z0-9][a-z0-9-]*\.(json|m4a)$/;

@Controller('api/library')
export class LibraryController {
    /**
     * Chỉ người đã đăng nhập tải được (AuthGuard), khác với file tĩnh của giao diện.
     * sendFile trả lời cả yêu cầu từng đoạn (Range) để tua bản thu, và 304 khi file chưa đổi.
     */
    @Get(':file')
    @SkipThrottle()
    file(@Param('file') file: string, @Res() res: Response) {
        if (!FILE.test(file)) throw new NotFoundException('not-found');
        const audio = file.endsWith('.m4a');
        res.sendFile(
            file,
            {
                root: MEDIA_DIR,
                cacheControl: false,
                headers: {
                    'Cache-Control': audio ? 'private, max-age=604800' : 'private, no-cache',
                    ...(audio && { 'Content-Type': 'audio/mp4' }),
                },
            },
            err => {
                // Trình duyệt thường ngắt giữa chừng khi tua: không phải lỗi.
                if (err && !res.headersSent) res.status(404).json({ statusCode: 404, message: 'not-found' });
            },
        );
    }
}
