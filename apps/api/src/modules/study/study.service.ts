import { BadRequestException, Injectable } from '@nestjs/common';
import { type DayTotal, LIMITS, STUDY_MODES } from '@swj/shared';
import { z } from 'zod';
import { PrismaService } from '../../prisma/prisma.service';
import { CoursesService } from '../courses/courses.service';
import { FriendsService } from '../friends/friends.service';

const time = z.number().int().min(0).max(8.64e15);
export const isoDay = z
    .string()
    .regex(/^20\d{2}-\d{2}-\d{2}$/, 'day')
    .refine(v => new Date(v + 'T00:00:00Z').toISOString().startsWith(v), 'day');
const session = z
    .object({
        id: z.string().regex(/^[a-z0-9-]{8,64}$/),
        course: z.string().regex(/^[a-z0-9-]{1,60}$/),
        mode: z.enum([...STUDY_MODES, 'legacy']),
        label: z
            .string()
            .max(80)
            .refine(v => !v.includes('\0')),
        day: isoDay,
        startedAt: time,
        endedAt: time,
        seconds: z.number().int().min(0).max(86_400),
        total: z.number().int().min(1).max(LIMITS.answersPerSession),
        answers: z
            .array(
                z.tuple([
                    z.number().int().positive(),
                    z.union([z.literal(-1), z.literal(0), z.literal(1)]),
                    z.union([z.literal(0), z.literal(1)]),
                ]),
            )
            .min(1)
            .max(LIMITS.answersPerSession),
    })
    .refine(s => s.endedAt >= s.startedAt && s.answers.length <= s.total, 'sessions');
export const sessionsSchema = z
    .object({ sessions: z.array(session).min(1).max(LIMITS.sessionsPerRequest) })
    .refine(v => new Set(v.sessions.map(s => s.id)).size === v.sessions.length, 'sessions');

@Injectable()
export class StudyService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly courses: CoursesService,
        private readonly friends: FriendsService,
    ) {}

    /** Lần học đang dở được gửi lại nhiều lần; bản có nhiều lượt trả lời hơn thắng. Tổng đúng/sai do server tự đếm. */
    async save(userId: number, input: z.infer<typeof sessionsSchema>) {
        const courses = new Map<string, { id: number; ids: Set<number> }>();
        for (const s of input.sessions) {
            if (!courses.has(s.course)) {
                const { course, ids } = await this.courses.wordIds(s.course);
                courses.set(s.course, { id: course.id, ids });
            }
            if (s.answers.some(a => !courses.get(s.course)!.ids.has(a[0]))) throw new BadRequestException('sessions');
        }
        await this.prisma.$transaction(
            input.sessions.map(s => {
                const correct = s.answers.filter(a => a[1] === 1).length,
                    wrong = s.answers.filter(a => a[1] === 0).length,
                    fresh = s.answers.filter(a => a[2] === 1).length;
                return this.prisma.$executeRaw`
        INSERT INTO study_sessions (user_id, id, course_id, mode, label, day, started_at, ended_at, seconds, total, answered, correct, wrong, fresh, answers)
        VALUES (${userId}, ${s.id}, ${courses.get(s.course)!.id}, ${s.mode}, ${s.label}, ${s.day}::date, ${s.startedAt}, ${s.endedAt}, ${s.seconds}, ${s.total},
          ${s.answers.length}, ${correct}, ${wrong}, ${fresh}, ${JSON.stringify(s.answers)}::jsonb)
        ON CONFLICT (user_id, id) DO UPDATE SET ended_at = excluded.ended_at, seconds = excluded.seconds, total = excluded.total, answered = excluded.answered,
          correct = excluded.correct, wrong = excluded.wrong, fresh = excluded.fresh, answers = excluded.answers
        WHERE excluded.answered > study_sessions.answered`;
            }),
        );
        return { saved: input.sessions.length };
    }

    async days(viewerId: number, userId: number): Promise<DayTotal[]> {
        await this.friends.assertCanView(viewerId, userId);
        const rows = await this.prisma.$queryRaw<DayTotal[]>`
      SELECT to_char(s.day, 'YYYY-MM-DD') AS day, c.slug AS course, count(*)::int AS sessions, sum(s.answered)::int AS answers,
        sum(s.correct)::int AS correct, sum(s.wrong)::int AS wrong, sum(s.fresh)::int AS fresh, sum(s.seconds)::int AS seconds
      FROM study_sessions s JOIN courses c ON c.id = s.course_id
      WHERE s.user_id = ${userId} GROUP BY s.day, c.slug ORDER BY s.day DESC, c.slug`;
        return rows;
    }

    async sessions(viewerId: number, userId: number, day: string) {
        await this.friends.assertCanView(viewerId, userId);
        const rows = await this.prisma.studySession.findMany({
            where: { userId, day: new Date(day + 'T00:00:00Z') },
            orderBy: { startedAt: 'desc' },
            include: { course: { select: { slug: true } } },
        });
        return rows.map(s => ({
            id: s.id,
            course: s.course.slug,
            mode: s.mode,
            label: s.label,
            day,
            startedAt: Number(s.startedAt),
            endedAt: Number(s.endedAt),
            seconds: s.seconds,
            total: s.total,
            answers: s.answers,
        }));
    }

    /** Tổng quan của một người: số từ đã nhớ, cần ôn trong từng khóa và kết quả hôm nay (theo ngày của người xem). */
    async overview(viewerId: number, userId: number, today: string) {
        await this.friends.assertCanView(viewerId, userId);
        const [user, courses, counts, todays, latest] = await Promise.all([
            this.prisma.user.findUniqueOrThrow({
                where: { id: userId },
                select: { id: true, username: true, displayName: true },
            }),
            this.prisma.course.findMany({
                where: { published: true },
                orderBy: { position: 'asc' },
                select: { id: true, slug: true, title: true, _count: { select: { words: true } } },
            }),
            this.prisma.wordProgress.groupBy({
                by: ['courseId', 'status'],
                where: { userId, status: { gt: 0 } },
                _count: { _all: true },
            }),
            this.prisma.studySession.groupBy({
                by: ['courseId'],
                where: { userId, day: new Date(today + 'T00:00:00Z') },
                _sum: { fresh: true, answered: true, correct: true, wrong: true, seconds: true },
            }),
            this.prisma.wordProgress.groupBy({ by: ['courseId'], where: { userId }, _max: { changedAt: true } }),
        ]);
        const count = (courseId: number, status: number) =>
            counts.find(c => c.courseId === courseId && c.status === status)?._count._all ?? 0;
        return {
            user,
            courses: courses.map(c => {
                const t = todays.find(x => x.courseId === c.id)?._sum;
                return {
                    slug: c.slug,
                    title: c.title,
                    wordCount: c._count.words,
                    known: count(c.id, 1),
                    weak: count(c.id, 2),
                    today: {
                        fresh: t?.fresh ?? 0,
                        answers: t?.answered ?? 0,
                        correct: t?.correct ?? 0,
                        wrong: t?.wrong ?? 0,
                        seconds: t?.seconds ?? 0,
                    },
                    lastActivity: Number(latest.find(x => x.courseId === c.id)?._max.changedAt ?? 0) || null,
                };
            }),
        };
    }

    /** Trạng thái từng từ đã học của một người trong một khóa: [wordId, status]. */
    async words(viewerId: number, userId: number, slug: string) {
        await this.friends.assertCanView(viewerId, userId);
        const course = await this.courses.find(slug);
        const rows = await this.prisma.wordProgress.findMany({
            where: { userId, courseId: course.id, status: { gt: 0 } },
            orderBy: { changedAt: 'desc' },
            select: { wordId: true, status: true },
        });
        return rows.map(r => [r.wordId, r.status]);
    }
}
