import { Body, Controller, Get, Header, HttpCode, Param, Patch, Post, Req } from '@nestjs/common';
import { BOOK_SLUG } from '@swj/shared';
import { z } from 'zod';
import { type AuthRequest, CurrentUser, Roles } from '../../common/auth/auth.decorators';
import type { AuthUser } from '../../common/auth/session.service';
import { ZodPipe } from '../../common/http/validation';
import { BooksService } from './books.service';

const slug = z.string().regex(BOOK_SLUG, 'slug');
const bookSchema = z.object({
    slug,
    title: z.string().trim().min(1, 'title').max(120, 'title'),
    description: z.string().trim().min(1, 'description').max(500, 'description'),
    level: z.string().trim().min(1, 'level').max(10, 'level'),
    position: z.coerce.number().int().min(0).max(10_000),
    /** Dữ liệu sách đã giải nén: danh sách bài học. Kiểm tra chi tiết ở convertBook. */
    source: z.array(z.unknown(), { error: 'source' }).min(1, 'source').max(2_000, 'source'),
});
const publishSchema = z.object({ published: z.boolean() });
const slugPipe = new ZodPipe(slug);

@Controller('api/admin/books')
@Roles('ADMIN')
export class BooksController {
    constructor(private readonly books: BooksService) {}

    @Get()
    @Header('Cache-Control', 'no-store')
    list() {
        return this.books.list();
    }

    @Post('preview')
    @HttpCode(200)
    preview(@Body(new ZodPipe(bookSchema)) body: z.infer<typeof bookSchema>) {
        return this.books.preview(body);
    }

    @Post()
    import(
        @CurrentUser() me: AuthUser,
        @Body(new ZodPipe(bookSchema)) body: z.infer<typeof bookSchema>,
        @Req() req: AuthRequest,
    ) {
        return this.books.import(me, body, req);
    }

    @Patch(':slug')
    publish(
        @CurrentUser() me: AuthUser,
        @Param('slug', slugPipe) target: string,
        @Body(new ZodPipe(publishSchema)) body: z.infer<typeof publishSchema>,
        @Req() req: AuthRequest,
    ) {
        return this.books.setPublished(me, target, body.published, req);
    }
}
