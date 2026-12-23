import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { type BookMeta, convertBook } from '@swj/shared';
import type { Request } from 'express';
import { createHash } from 'node:crypto';
import type { AuthUser } from '../../common/auth/session.service';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { ContentService } from '../courses/content.service';

export interface BookInput extends BookMeta {
    source: unknown[];
}

/** Trang Quản trị → Sách: xem, nhập và ẩn/hiện khóa học. */
@Injectable()
export class BooksService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly content: ContentService,
        private readonly audit: AuditService,
    ) {}

    async list() {
        const [courses, learners] = await Promise.all([
            this.prisma.course.findMany({
                orderBy: { position: 'asc' },
                include: { _count: { select: { words: true, lessons: true } } },
            }),
            this.prisma.courseProgress.groupBy({ by: ['courseId'], _count: { _all: true } }),
        ]);
        return courses.map(c => ({
            slug: c.slug,
            title: c.title,
            description: c.description,
            level: c.level,
            position: c.position,
            published: c.published,
            wordCount: c._count.words,
            lessonCount: c._count.lessons,
            learners: learners.find(l => l.courseId === c.id)?._count._all ?? 0,
            source: this.content.fileSlugs.has(c.slug) ? 'file' : 'web',
            updatedAt: c.updatedAt,
        }));
    }

    /** Chuyển đổi và kiểm tra, chưa ghi gì. Cho biết khóa đã có chưa và nhập đè thì mất tiến độ của bao nhiêu từ. */
    async preview(input: BookInput) {
        const { course, problems } = this.convert(input);
        const existing = await this.prisma.course.findUnique({
            where: { slug: input.slug },
            include: { _count: { select: { words: true } } },
        });
        let lostProgress = 0,
            learners = 0;
        if (existing) {
            [lostProgress, learners] = await Promise.all([
                this.prisma.wordProgress.count({
                    where: { courseId: existing.id, word: { position: { gte: course.words.length } } },
                }),
                this.prisma.courseProgress.count({ where: { courseId: existing.id } }),
            ]);
        }
        const perLesson = new Map<string, number>();
        for (const w of course.words) perLesson.set(w.lesson, (perLesson.get(w.lesson) ?? 0) + 1);
        return {
            wordCount: course.words.length,
            lessons: course.lessons.map(l => ({ ...l, wordCount: perLesson.get(l.code) ?? 0 })),
            sample: course.words.slice(0, 3).map(w => ({ term: w.term, reading: w.reading, meaning: w.meaning })),
            problems,
            reserved: this.content.fileSlugs.has(input.slug),
            existing: existing && {
                title: existing.title,
                wordCount: existing._count.words,
                learners,
                lostProgress,
            },
        };
    }

    async import(me: AuthUser, input: BookInput, req: Request) {
        if (this.content.fileSlugs.has(input.slug)) throw new ConflictException('book-reserved');
        const { course, problems } = this.convert(input);
        if (problems.length) throw new BadRequestException('book-invalid');
        const existed = await this.prisma.course.count({ where: { slug: input.slug } });
        const version = createHash('sha256').update(JSON.stringify(course)).digest('hex');
        await this.content.load(course, version);
        await this.audit.record('book-import', me.id, req, null, {
            slug: course.slug,
            title: course.title,
            words: course.words.length,
            lessons: course.lessons.length,
            replaced: existed > 0,
        });
        return { slug: course.slug, wordCount: course.words.length, lessonCount: course.lessons.length };
    }

    async setPublished(me: AuthUser, slug: string, published: boolean, req: Request) {
        const course = await this.prisma.course.findUnique({ where: { slug } });
        if (!course) throw new NotFoundException('course');
        await this.prisma.course.update({ where: { id: course.id }, data: { published } });
        await this.audit.record(published ? 'book-show' : 'book-hide', me.id, req, null, {
            slug,
            title: course.title,
        });
        return { slug, published };
    }

    private convert({ source, ...meta }: BookInput) {
        return convertBook(source, meta);
    }
}
