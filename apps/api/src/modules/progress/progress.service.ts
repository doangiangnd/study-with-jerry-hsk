import { BadRequestException, Injectable } from '@nestjs/common';
import { cleanPlan, LIMITS, type ProgressRow, type SyncResponse, type WeekPlan } from '@swj/shared';
import { z } from 'zod';
import { PrismaService } from '../../prisma/prisma.service';
import { CoursesService } from '../courses/courses.service';

const time = z.number().int().min(0).max(8.64e15);
const row = z
    .tuple([
        z.number().int().positive(),
        z.union([z.literal(0), z.literal(1), z.literal(2)]),
        z.number().int().min(-1).max(4).nullable(),
        z.number().int().min(0).max(1e6).nullable(),
        time,
        z.union([z.literal(0), z.literal(1)]),
        time,
    ])
    .refine(([, , level, due]) => (level === null) === (due === null), 'progress');

export const syncSchema = z.object({
    since: time,
    planRev: time,
    words: z.array(row).max(LIMITS.syncWords),
    plan: z.unknown().optional(),
});

@Injectable()
export class ProgressService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly courses: CoursesService,
    ) {}

    /**
     * Ghi thay đổi rồi trả về mọi thứ thiết bị chưa có, trong một giao dịch. Mỗi từ giữ bản có mốc đổi mới hơn
     * (riêng phần học và phần lưu sổ từ), nên nhiều thiết bị học cùng lúc không mất lượt nào. Gọi lại nhiều lần vẫn an toàn.
     */
    async sync(userId: number, slug: string, input: z.infer<typeof syncSchema>): Promise<SyncResponse> {
        const { course, ids } = await this.courses.wordIds(slug);
        if (new Set(input.words.map(w => w[0])).size !== input.words.length || input.words.some(w => !ids.has(w[0])))
            throw new BadRequestException('progress');
        const plan: WeekPlan | null = input.plan === undefined ? null : cleanPlan(input.plan, id => ids.has(id));
        const courseId = course.id;
        return this.prisma.$transaction(async tx => {
            if (input.words.length || plan) {
                // Dòng này bị khóa tới hết giao dịch: các thiết bị của cùng một người ghi lần lượt, rev luôn tăng.
                const [{ rev }] = await tx.$queryRaw<{ rev: bigint }[]>`
          INSERT INTO course_progress (user_id, course_id, rev, plan_rev, updated_at) VALUES (${userId}, ${courseId}, 1, 0, now())
          ON CONFLICT (user_id, course_id) DO UPDATE SET rev = course_progress.rev + 1, updated_at = now() RETURNING rev`;
                if (input.words.length) {
                    const rows = JSON.stringify(
                        input.words.map(([id, status, level, due, at, saved, savedAt]) => ({
                            id,
                            status,
                            level,
                            due,
                            at,
                            saved: saved === 1,
                            savedAt,
                        })),
                    );
                    await tx.$executeRaw`
            INSERT INTO word_progress (user_id, word_id, course_id, status, level, due, changed_at, saved, saved_at, rev)
            SELECT ${userId}, w.id, ${courseId}, w.status, w.level, w.due, w.at, w.saved, w."savedAt", ${rev}
            FROM jsonb_to_recordset(${rows}::jsonb) AS w(id int, status smallint, level smallint, due int, at bigint, saved boolean, "savedAt" bigint)
            ON CONFLICT (user_id, word_id) DO UPDATE SET
              status = CASE WHEN excluded.changed_at > word_progress.changed_at THEN excluded.status ELSE word_progress.status END,
              level = CASE WHEN excluded.changed_at > word_progress.changed_at THEN excluded.level ELSE word_progress.level END,
              due = CASE WHEN excluded.changed_at > word_progress.changed_at THEN excluded.due ELSE word_progress.due END,
              changed_at = GREATEST(excluded.changed_at, word_progress.changed_at),
              saved = CASE WHEN excluded.saved_at > word_progress.saved_at THEN excluded.saved ELSE word_progress.saved END,
              saved_at = GREATEST(excluded.saved_at, word_progress.saved_at),
              rev = excluded.rev
            WHERE excluded.changed_at > word_progress.changed_at OR excluded.saved_at > word_progress.saved_at`;
                }
                if (plan)
                    await tx.$executeRaw`
          UPDATE course_progress SET plan = ${JSON.stringify(plan)}::jsonb, plan_rev = rev
          WHERE user_id = ${userId} AND course_id = ${courseId} AND plan_rev = ${input.planRev}`;
            }
            // Đọc rev trước, đọc từ sau: nếu có thiết bị khác vừa ghi xen vào thì lần sau nhận lại, không bỏ sót.
            const head = await tx.courseProgress.findUnique({ where: { userId_courseId: { userId, courseId } } });
            if (!head) return { rev: 0, words: [], planRev: 0, plan: null };
            const rows = await tx.wordProgress.findMany({
                where: { userId, courseId, rev: { gt: BigInt(input.since) } },
                select: {
                    wordId: true,
                    status: true,
                    level: true,
                    due: true,
                    changedAt: true,
                    saved: true,
                    savedAt: true,
                },
            });
            return {
                rev: Number(head.rev),
                planRev: Number(head.planRev),
                plan: head.plan as WeekPlan | null,
                words: rows.map(
                    r =>
                        [
                            r.wordId,
                            r.status,
                            r.level,
                            r.due,
                            Number(r.changedAt),
                            r.saved ? 1 : 0,
                            Number(r.savedAt),
                        ] as ProgressRow,
                ),
            };
        });
    }
}
