import { Controller, Get, Header, Headers, Param, Res } from '@nestjs/common';
import type { Response } from 'express';
import { CurrentUser } from '../../common/auth/auth.decorators';
import type { AuthUser } from '../../common/auth/session.service';
import { CoursesService } from './courses.service';

@Controller('api/courses')
export class CoursesController {
    constructor(private readonly courses: CoursesService) {}

    @Get()
    @Header('Cache-Control', 'no-store')
    list(@CurrentUser() user: AuthUser) {
        return this.courses.list(user.id);
    }

    @Get(':slug')
    @Header('Cache-Control', 'private, no-cache')
    detail(@Param('slug') slug: string) {
        return this.courses.detail(slug);
    }

    /** Danh sách từ lớn (~2 MB, nén còn ~400 KB): trình duyệt giữ bản cũ và chỉ tải lại khi nội dung đổi (ETag). */
    @Get(':slug/words')
    async words(@Param('slug') slug: string, @Headers('if-none-match') tag: string | undefined, @Res() res: Response) {
        const course = await this.courses.find(slug),
            etag = `"${course.version.slice(0, 32)}"`;
        res.setHeader('Cache-Control', 'private, no-cache');
        res.setHeader('ETag', etag);
        if (tag === etag) return res.status(304).end();
        const { body } = await this.courses.words(course.id, course.version);
        res.type('application/json').send(body);
    }
}
