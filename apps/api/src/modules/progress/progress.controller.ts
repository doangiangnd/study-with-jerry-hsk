import { Body, Controller, Header, HttpCode, Param, Post } from '@nestjs/common';
import type { z } from 'zod';
import { CurrentUser } from '../../common/auth/auth.decorators';
import type { AuthUser } from '../../common/auth/session.service';
import { ZodPipe } from '../../common/http/validation';
import { ProgressService, syncSchema } from './progress.service';

@Controller('api/courses/:slug/progress')
export class ProgressController {
    constructor(private readonly progress: ProgressService) {}

    @Post('sync')
    @HttpCode(200)
    @Header('Cache-Control', 'no-store')
    sync(
        @CurrentUser() user: AuthUser,
        @Param('slug') slug: string,
        @Body(new ZodPipe(syncSchema)) body: z.infer<typeof syncSchema>,
    ) {
        return this.progress.sync(user.id, slug, body);
    }
}
