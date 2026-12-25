'use client';
import { FileDoneOutlined, ReadOutlined } from '@ant-design/icons';
import type { CourseSummary } from '@swj/shared';
import { Col, Empty, Row, Segmented } from 'antd';
import Link from 'next/link';
import { useState } from 'react';
import { CourseCard, type CourseTopic, courseTopics, TOPIC_LABEL } from '@/components/CourseCard';
import { ErrorState, Loading, PageHeader } from '@/components/ui';
import { useCourses } from '@/lib/queries';

/** Tất cả, theo chủ đề, hoặc theo cấp độ (`level:HSK 1`). */
type Filter = 'all' | CourseTopic | `level:${string}`;

function Grid({ courses }: { courses: CourseSummary[] }) {
    return (
        <Row gutter={[18, 18]}>
            {courses.map(c => (
                <Col key={c.slug} xs={24} sm={12} xl={8}>
                    <CourseCard course={c} />
                </Col>
            ))}
        </Row>
    );
}

export default function CoursesPage() {
    const courses = useCourses();
    const [filter, setFilter] = useState<Filter>('all');
    const list = courses.data ?? [];
    const levels = [...new Set(list.map(c => c.level))];
    const shown =
        filter === 'all'
            ? list
            : filter.startsWith('level:')
              ? list.filter(c => `level:${c.level}` === filter)
              : list.filter(c => courseTopics(c).includes(filter as CourseTopic));
    const active = shown.filter(c => c.known + c.weak > 0),
        rest = shown.filter(c => c.known + c.weak === 0);
    const count = (t: CourseTopic) => list.filter(c => courseTopics(c).includes(t)).length;

    return (
        <>
            <PageHeader
                eyebrow="Thư viện"
                title="Khóa học"
                description="Mỗi khóa có lộ trình 30 từ mới mỗi ngày, tra từ, sổ từ và các chế độ ôn tập riêng. Tiến độ được lưu trên máy chủ và đồng bộ giữa các thiết bị."
            />
            <Row gutter={[14, 14]} style={{ marginBottom: 20 }}>
                <Col xs={24} sm={12}>
                    <Link href="/bai-doc/" className="reading-card">
                        <b>
                            <ReadOutlined /> Bài đọc
                        </b>
                        <span>Đoạn văn HSK 5, 6 kèm từ mới và câu hỏi</span>
                    </Link>
                </Col>
                <Col xs={24} sm={12}>
                    <Link href="/de-thi/" className="reading-card">
                        <b>
                            <FileDoneOutlined /> Đề thi HSK
                        </b>
                        <span>Đề HSK 1–6 có bản thu, tính giờ và chấm điểm</span>
                    </Link>
                </Col>
            </Row>
            {courses.error ? (
                <ErrorState error={courses.error} onRetry={() => void courses.refetch()} />
            ) : courses.isPending ? (
                <Loading />
            ) : (
                <>
                    <div className="course-toolbar">
                        <Segmented<Filter>
                            value={filter}
                            onChange={setFilter}
                            options={[
                                { value: 'all', label: `Tất cả (${list.length})` },
                                ...(Object.keys(TOPIC_LABEL) as CourseTopic[])
                                    .filter(t => count(t) > 0)
                                    .map(t => ({ value: t, label: `${TOPIC_LABEL[t]} (${count(t)})` })),
                                // Lọc theo cấp độ khi thư viện có từ hai cấp độ trở lên (HSK 1, Hán ngữ…).
                                ...(levels.length > 1
                                    ? levels.map(l => ({
                                          value: `level:${l}` as Filter,
                                          label: `${l} (${list.filter(c => c.level === l).length})`,
                                      }))
                                    : []),
                            ]}
                        />
                    </div>
                    {!shown.length && <Empty description="Chưa có khóa học nào." />}
                    {active.length > 0 && (
                        <section className="course-section">
                            <h2 className="section-title">Đang học</h2>
                            <Grid courses={active} />
                        </section>
                    )}
                    {rest.length > 0 && (
                        <section className="course-section">
                            {active.length > 0 && <h2 className="section-title">Chưa bắt đầu</h2>}
                            <Grid courses={rest} />
                        </section>
                    )}
                </>
            )}
        </>
    );
}
