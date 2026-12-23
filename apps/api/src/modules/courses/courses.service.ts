import { Injectable, NotFoundException } from '@nestjs/common';
import type { CourseDetail, CourseSummary, Word } from '@swj/shared';
import { PrismaService } from '../../prisma/prisma.service';

interface CachedWords {
    version: string;
    body: string;
    ids: Set<number>;
}

@Injectable()
export class CoursesService {
    /** Danh sách từ ít khi đổi: giữ sẵn JSON đã dựng theo phiên bản nội dung. */
    private readonly cache = new Map<number, CachedWords>();

    constructor(private readonly prisma: PrismaService) {}

    async list(userId: number): Promise<CourseSummary[]> {
        const [courses, counts] = await Promise.all([
            this.prisma.course.findMany({
                where: { published: true },
                orderBy: { position: 'asc' },
                include: { _count: { select: { words: true } } },
            }),
            this.prisma.wordProgress.groupBy({
                by: ['courseId', 'status'],
                where: { userId, status: { gt: 0 } },
                _count: { _all: true },
            }),
        ]);
        const count = (courseId: number, status: number) =>
            counts.find(c => c.courseId === courseId && c.status === status)?._count._all ?? 0;
        return courses.map(c => ({
            slug: c.slug,
            title: c.title,
            description: c.description,
            level: c.level,
            cover: c.cover,
            wordCount: c._count.words,
            known: count(c.id, 1),
            weak: count(c.id, 2),
        }));
    }

    async find(slug: string) {
        const course =
            typeof slug === 'string' && /^[a-z0-9-]{1,60}$/.test(slug)
                ? await this.prisma.course.findUnique({ where: { slug } })
                : null;
        if (!course || !course.published || course.version === 'loading') throw new NotFoundException('course');
        return course;
    }

    async detail(slug: string): Promise<CourseDetail> {
        const course = await this.find(slug);
        const lessons = await this.prisma.lesson.findMany({
            where: { courseId: course.id },
            orderBy: { position: 'asc' },
            include: { _count: { select: { words: true } } },
        });
        return {
            slug: course.slug,
            title: course.title,
            description: course.description,
            level: course.level,
            cover: course.cover,
            version: course.version,
            wordCount: lessons.reduce((n, l) => n + l._count.words, 0),
            lessons: lessons.map(l => ({ code: l.code, title: l.title, wordCount: l._count.words })),
        };
    }

    /** Toàn bộ từ của khóa, theo thứ tự sách. */
    async words(courseId: number, version: string) {
        const hit = this.cache.get(courseId);
        if (hit?.version === version) return hit;
        const rows = await this.prisma.word.findMany({
            where: { courseId },
            orderBy: { position: 'asc' },
            include: { lesson: { select: { code: true } } },
        });
        const words: Word[] = rows.map(w => ({
            id: w.id,
            position: w.position,
            lesson: w.lesson.code,
            term: w.term,
            reading: w.reading,
            meaning: w.meaning,
            annotation: w.annotation,
            page: w.page,
            note: w.note,
            audio: w.audio,
            featured: w.featured,
            details: w.details as Word['details'],
            examples: w.examples as unknown as Word['examples'],
        }));
        const cached = { version, body: JSON.stringify(words), ids: new Set(words.map(w => w.id)) };
        this.cache.set(courseId, cached);
        return cached;
    }

    /** Các id từ thuộc khóa, để kiểm tra dữ liệu học gửi lên. */
    async wordIds(slug: string) {
        const course = await this.find(slug);
        return { course, ids: (await this.words(course.id, course.version)).ids };
    }
}
