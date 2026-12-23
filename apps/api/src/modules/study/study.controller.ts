import { Body, Controller, Get, Header, HttpCode, Post, Query } from '@nestjs/common';
import { localDay } from '@swj/shared';
import { z } from 'zod';
import { CurrentUser } from '../../common/auth/auth.decorators';
import type { AuthUser } from '../../common/auth/session.service';
import { id, ZodPipe } from '../../common/http/validation';
import { isoDay, sessionsSchema, StudyService } from './study.service';

const who = z.object({ userId: id.optional() });
const dayQuery = who.extend({ day: isoDay });
const todayQuery = who.extend({ today: isoDay.optional() });
const wordsQuery = who.extend({ course: z.string().regex(/^[a-z0-9-]{1,60}$/, 'course') });

@Controller('api')
export class StudyController {
    constructor(private readonly study: StudyService) {}

    @Post('study-sessions')
    @HttpCode(200)
    save(@CurrentUser() user: AuthUser, @Body(new ZodPipe(sessionsSchema)) body: z.infer<typeof sessionsSchema>) {
        return this.study.save(user.id, body);
    }

    @Get('stats/days')
    @Header('Cache-Control', 'no-store')
    days(@CurrentUser() user: AuthUser, @Query(new ZodPipe(who)) q: z.infer<typeof who>) {
        return this.study.days(user.id, q.userId ?? user.id);
    }

    @Get('stats/sessions')
    @Header('Cache-Control', 'no-store')
    sessions(@CurrentUser() user: AuthUser, @Query(new ZodPipe(dayQuery)) q: z.infer<typeof dayQuery>) {
        return this.study.sessions(user.id, q.userId ?? user.id, q.day);
    }

    @Get('stats/overview')
    @Header('Cache-Control', 'no-store')
    overview(@CurrentUser() user: AuthUser, @Query(new ZodPipe(todayQuery)) q: z.infer<typeof todayQuery>) {
        return this.study.overview(user.id, q.userId ?? user.id, q.today ?? localDay().iso);
    }

    @Get('stats/words')
    @Header('Cache-Control', 'no-store')
    words(@CurrentUser() user: AuthUser, @Query(new ZodPipe(wordsQuery)) q: z.infer<typeof wordsQuery>) {
        return this.study.words(user.id, q.userId ?? user.id, q.course);
    }
}
