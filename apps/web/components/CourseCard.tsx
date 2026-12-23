'use client';
import type { CourseSummary } from '@swj/shared';
import { percent } from '@swj/shared';
import { Progress, Tag } from 'antd';
import Link from 'next/link';
import { formatNumber } from './ui';

export type CourseTopic = 'vocab' | 'grammar' | 'talk';

export const TOPIC_LABEL: Record<CourseTopic, string> = {
    vocab: 'Từ vựng',
    grammar: 'Ngữ pháp',
    talk: 'Giao tiếp',
};

/** Chủ đề của khóa, đoán từ tên và mô tả (sách nhập từ trang quản trị cũng được xếp đúng). */
export function courseTopics(course: Pick<CourseSummary, 'title' | 'description'>): CourseTopic[] {
    const text = `${course.title} ${course.description}`.toLowerCase();
    const topics: CourseTopic[] = [];
    if (/từ vựng|từ mới|词汇/.test(text)) topics.push('vocab');
    if (/ngữ pháp|语法/.test(text)) topics.push('grammar');
    if (/giao tiếp|hội thoại thực tế|会话/.test(text)) topics.push('talk');
    return topics;
}

export function CourseCard({ course }: { course: CourseSummary }) {
    const learned = course.known + course.weak;
    const started = learned > 0;
    return (
        <Link href={`/hoc/?course=${course.slug}`} className="course-card">
            <div
                className="course-cover"
                style={{ backgroundImage: course.cover ? `url(${course.cover})` : undefined }}
                role="img"
                aria-label=""
            />
            <div className="course-body">
                <div className="course-tags">
                    <Tag color="#9a6a1d" bordered={false}>
                        {course.level}
                    </Tag>
                    {courseTopics(course).map(t => (
                        <Tag key={t} bordered={false}>
                            {TOPIC_LABEL[t]}
                        </Tag>
                    ))}
                    <span className="course-count">{formatNumber(course.wordCount)} từ</span>
                </div>
                <h3>{course.title}</h3>
                <p>{course.description}</p>
                <div className="course-card-progress">
                    <Progress
                        percent={(learned / Math.max(1, course.wordCount)) * 100}
                        success={{ percent: (course.known / Math.max(1, course.wordCount)) * 100 }}
                        showInfo={false}
                        strokeColor="#c4621f"
                        size="small"
                    />
                    <div className="course-card-progress-text">
                        {started ? (
                            <span>
                                <b style={{ color: 'var(--ink)' }}>{formatNumber(course.known)}</b> đã nhớ ·{' '}
                                <b style={{ color: 'var(--amber)' }}>{formatNumber(course.weak)}</b> cần ôn
                            </span>
                        ) : (
                            <span>Chưa bắt đầu</span>
                        )}
                        <span>{started ? percent(learned, course.wordCount) : 'Bắt đầu học →'}</span>
                    </div>
                </div>
            </div>
        </Link>
    );
}
