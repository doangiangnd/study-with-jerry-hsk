import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CourseContent } from '@swj/shared';
import { PrismaService } from '../../prisma/prisma.service';

/** Nội dung khóa học nằm trong prisma/content/*.json, nạp vào database khi khởi động nếu có thay đổi. */
export const CONTENT_DIR = [
    join(__dirname, '..', '..', '..', 'prisma', 'content'),
    join(process.cwd(), 'prisma', 'content'),
].find(existsSync)!;

@Injectable()
export class ContentService {
    private readonly logger = new Logger('Content');

    /** Khóa học quản lý bằng file trong code: trang Quản trị không được ghi đè, vì lần khởi động sau file sẽ thắng. */
    readonly fileSlugs = new Set<string>();

    constructor(private readonly prisma: PrismaService) {}

    async seed() {
        for (const file of readdirSync(CONTENT_DIR)
            .filter(f => f.endsWith('.json'))
            .sort()) {
            const raw = readFileSync(join(CONTENT_DIR, file), 'utf8'),
                version = createHash('sha256').update(raw).digest('hex');
            const course: CourseContent = JSON.parse(raw);
            this.fileSlugs.add(course.slug);
            const existing = await this.prisma.course.findUnique({
                where: { slug: course.slug },
                select: { version: true },
            });
            if (existing?.version === version) continue;
            await this.load(course, version);
        }
    }

    /**
     * Ghi một khóa học vào database trong một transaction. Từ giữ id theo thứ tự trong sách (position), nên tiến độ học
     * còn nguyên khi sửa nội dung; từ ở cuối bị bỏ bớt thì tiến độ của chúng mất theo.
     */
    async load(course: CourseContent, version: string) {
        const started = Date.now();
        await this.prisma.$transaction(
            async tx => {
                const meta = {
                    title: course.title,
                    description: course.description,
                    level: course.level,
                    cover: course.cover ?? null,
                    position: course.position,
                };
                // Phiên bản tạm cho tới khi nạp xong, để lần khởi động sau thử lại nếu bị ngắt giữa chừng.
                const { id } = await tx.course.upsert({
                    where: { slug: course.slug },
                    create: { slug: course.slug, ...meta, version: 'loading' },
                    update: { ...meta, version: 'loading' },
                });
                for (const [position, lesson] of course.lessons.entries())
                    await tx.lesson.upsert({
                        where: { courseId_code: { courseId: id, code: lesson.code } },
                        create: { courseId: id, code: lesson.code, title: lesson.title, position },
                        update: { title: lesson.title, position },
                    });
                const rows = JSON.stringify(course.words.map((w, position) => ({ position, ...w })));
                await tx.$executeRaw`
          INSERT INTO words (course_id, lesson_id, position, term, reading, meaning, annotation, page, note, audio, featured, details, examples)
          SELECT ${id}, l.id, w.position, w.term, w.reading, w.meaning, w.annotation, w.page, w.note, w.audio, coalesce(w.featured, false), w.details, coalesce(w.examples, '[]'::jsonb)
          FROM jsonb_to_recordset(${rows}::jsonb) AS w(position int, lesson text, term text, reading text, meaning text, annotation text, page int, note text, audio text, featured boolean, details jsonb, examples jsonb)
          JOIN lessons l ON l.course_id = ${id} AND l.code = w.lesson
          ON CONFLICT (course_id, position) DO UPDATE SET lesson_id = excluded.lesson_id, term = excluded.term, reading = excluded.reading,
            meaning = excluded.meaning, annotation = excluded.annotation, page = excluded.page, note = excluded.note, audio = excluded.audio,
            featured = excluded.featured, details = excluded.details, examples = excluded.examples`;
                await tx.word.deleteMany({ where: { courseId: id, position: { gte: course.words.length } } });
                await tx.lesson.deleteMany({
                    where: { courseId: id, code: { notIn: course.lessons.map(l => l.code) } },
                });
                const count = await tx.word.count({ where: { courseId: id } });
                if (count !== course.words.length)
                    throw new Error(`Khóa ${course.slug}: nạp ${count}/${course.words.length} từ (sai mã bài học?)`);
                await tx.course.update({ where: { id }, data: { version } });
            },
            { timeout: 120_000 },
        );
        this.logger.log(
            `Đã nạp khóa ${course.slug}: ${course.words.length} từ, ${course.lessons.length} bài (${Date.now() - started} ms).`,
        );
    }
}
