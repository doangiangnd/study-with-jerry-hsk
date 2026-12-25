'use client';
import { EXAM_SKILLS, type ExamSkill, type PaperSummary } from '@swj/shared';
import { Button, Card, Col, Row, Tag } from 'antd';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useMemo } from 'react';
import { PaperRunner } from '@/components/PaperRunner';
import { ErrorState, Loading, PageHeader } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { loadPaperState, usePaper, usePapers } from '@/lib/library';

function PaperCard({ paper, userId }: { paper: PaperSummary; userId: number }) {
    const { attempt, history } = useMemo(() => loadPaperState(userId, paper.id), [userId, paper.id]);
    const running = attempt && !attempt.submittedAt,
        last = history[0],
        best = history.reduce((m, h) => Math.max(m, h.correct), 0);
    return (
        <Card
            title={paper.title}
            extra={<Tag bordered={false}>{paper.minutes} phút</Tag>}
            style={{ height: '100%' }}
            styles={{ body: { display: 'grid', gap: 10 } }}
        >
            <span>
                {(Object.entries(paper.counts) as [ExamSkill, number][])
                    .map(([skill, n]) => `${EXAM_SKILLS[skill]} ${n} câu`)
                    .join(' · ')}
            </span>
            <span className="muted" style={{ fontSize: 13 }}>
                {running
                    ? 'Đang làm dở'
                    : last
                      ? `Lần gần nhất đúng ${last.correct}/${last.total}, cao nhất ${best}/${last.total}`
                      : 'Chưa làm'}
            </span>
            <Link href={`/de-thi/?de=${paper.id}`}>
                <Button type={running || !last ? 'primary' : 'default'}>
                    {running ? 'Làm tiếp' : last ? 'Xem kết quả' : 'Mở đề'}
                </Button>
            </Link>
        </Card>
    );
}

function PaperList({ userId }: { userId: number }) {
    const papers = usePapers();
    const levels = [...new Set(papers.data?.map(p => p.level))];
    return (
        <>
            <PageHeader
                eyebrow="Luyện thi"
                title="Đề thi HSK"
                description="Thi có đồng hồ hoặc luyện từng phần, chấm theo đáp án ngay khi nộp. Bài làm và kết quả lưu trên thiết bị này."
            />
            {papers.error ? (
                <ErrorState error={papers.error} onRetry={() => void papers.refetch()} />
            ) : papers.isPending ? (
                <Loading />
            ) : (
                levels.map(level => (
                    <section key={level} className="course-section">
                        <h2 className="section-title">HSK {level}</h2>
                        <Row gutter={[18, 18]}>
                            {papers.data
                                .filter(p => p.level === level)
                                .map(p => (
                                    <Col key={p.id} xs={24} md={12}>
                                        <PaperCard paper={p} userId={userId} />
                                    </Col>
                                ))}
                        </Row>
                    </section>
                ))
            )}
        </>
    );
}

function PaperView({ id, userId }: { id: string; userId: number }) {
    const router = useRouter(),
        paper = usePaper(id);
    if (paper.error) return <ErrorState error={paper.error} onRetry={() => void paper.refetch()} />;
    if (paper.isPending) return <Loading rows={10} />;
    return <PaperRunner paper={paper.data} userId={userId} onBack={() => router.push('/de-thi/')} />;
}

function Papers() {
    const id = useSearchParams().get('de'),
        { me } = useAuth();
    if (!me) return <Loading />;
    return id && /^[a-z0-9-]+$/.test(id) ? <PaperView key={id} id={id} userId={me.id} /> : <PaperList userId={me.id} />;
}

export default function PapersPage() {
    return (
        <Suspense fallback={<Loading />}>
            <Papers />
        </Suspense>
    );
}
