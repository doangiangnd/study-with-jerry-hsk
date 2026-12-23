import { Body, Controller, Delete, Get, Header, HttpCode, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser } from '../../common/auth/auth.decorators';
import type { AuthUser } from '../../common/auth/session.service';
import { id, ZodPipe } from '../../common/http/validation';
import { FriendsService } from './friends.service';

const searchQuery = z.object({ q: z.string().trim().min(2, 'query').max(60, 'query') });
const requestBody = z.object({ userId: id });
const param = new ZodPipe(id);

@Controller('api/friends')
export class FriendsController {
    constructor(private readonly friends: FriendsService) {}

    @Get()
    @Header('Cache-Control', 'no-store')
    list(@CurrentUser() user: AuthUser) {
        return this.friends.list(user.id);
    }

    @Get('search')
    @Header('Cache-Control', 'no-store')
    search(@CurrentUser() user: AuthUser, @Query(new ZodPipe(searchQuery)) { q }: z.infer<typeof searchQuery>) {
        return this.friends.search(user.id, q);
    }

    @Post('requests')
    @HttpCode(200)
    request(@CurrentUser() user: AuthUser, @Body(new ZodPipe(requestBody)) { userId }: z.infer<typeof requestBody>) {
        return this.friends.request(user.id, userId);
    }

    @Post('requests/:id/accept')
    @HttpCode(200)
    accept(@CurrentUser() user: AuthUser, @Param('id', param) requestId: number) {
        return this.friends.accept(user.id, requestId);
    }

    @Delete('requests/:id')
    @HttpCode(200)
    dismiss(@CurrentUser() user: AuthUser, @Param('id', param) requestId: number) {
        return this.friends.dismiss(user.id, requestId);
    }

    @Delete(':id')
    @HttpCode(200)
    remove(@CurrentUser() user: AuthUser, @Param('id', param) friendId: number) {
        return this.friends.remove(user.id, friendId);
    }
}
