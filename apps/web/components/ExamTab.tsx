'use client';
import { ClockCircleOutlined, HistoryOutlined, PlayCircleOutlined, TrophyOutlined } from '@ant-design/icons';
import { Alert, App, Button, Card, Col, Empty, Progress, Row, Segmented } from 'antd';
import dayjs from 'dayjs';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { formatMinutes, formatNumber } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import type { CourseData } from '@/lib/course';
import {
    buildExam,
    EXAM_SIZES,
    type Exam,
    examMinutes,
    examPlan,
    type ExamRecord,
    loadExam,
    loadHistory,
    MIN_QUESTIONS,
    saveExam,
    SCOPE_LABEL,
    type Scope,
    SECTION_ORDER,
    SECTIONS,
} from '@/lib/exam';
import type { CourseProgress } from '@/lib/progress';

const pctOf = (r: Pick<ExamRecord, 'correct' | 'total'>) => Math.round((r.correct / r.total) * 100);

export function ExamTab({ course, store }: { course: CourseData; store: CourseProgress }) {
    const router = useRouter();
    const { me } = useAuth();
    const { message } = App.useApp();
    const learned = useMemo(
        () => course.order.filter(id => store.get(id).status !== 0),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [course, store, store.version],
    );
    const [scope, setScope] = useState<Scope>(learned.length >= 20 ? 'learned' : 'all');
    const [size, setSize] = useState<number>(EXAM_SIZES[0]);
    const [history, setHistory] = useState<ExamRecord[]>([]);
    const [pending, setPending] = useState<Exam | null>(null);

    useEffect(() => {
        if (me) setHistory(loadHistory(me.id, course.detail.slug));
        const e = loadExam();
        setPending(e && e.course === course.detail.slug && !e.submittedAt && e.deadline > Date.now() ? e : null);
    }, [me, course.detail.slug]);

    const pool = scope === 'learned' ? learned : course.order;
    const count = Math.min(size, pool.length);
    const parts = examPlan(count, course.hasWordAudio);
    const enough = pool.length >= MIN_QUESTIONS;

    const start = () => {
        const exam = buildExam(course, pool, size, scope);
        if (!exam) return void message.warning(`Cần ít nhất ${MIN_QUESTIONS} từ để tạo đề.`);
        if (!saveExam(exam))
            return void message.error('Trình duyệt đang chặn lưu dữ liệu tạm. Hãy tắt chế độ riêng tư rồi thử lại.');
        router.push('/thi-thu/');
    };

    const best = history.length ? Math.max(...history.map(pctOf)) : null;
    const average = history.length ? Math.round(history.reduce((s, h) => s + pctOf(h), 0) / history.length) : null;

    return (
        <Row gutter={[16, 16]}>
            <Col xs={24} lg={14}>
                <Card
                    title={
                        <span>
                            <TrophyOutlined /> Thi thử dạng đề HSK
                        </span>
                    }
                >
                    {pending && (
                        <Alert
                            type="info"
                            showIcon
                            style={{ marginBottom: 16 }}
                            title={`Bạn đang làm dở một bài thi (${pending.picks.filter(p => p !== null).length}/${pending.questions.length} câu).`}
                            action={
                                <Button size="small" type="primary" onClick={() => router.push('/thi-thu/')}>
                                    Làm tiếp
                                </Button>
                            }
                        />
                    )}
                    <p className="muted" style={{ marginTop: 0 }}>
                        Đề trộn các dạng câu hỏi như đề HSK, có tính giờ. Không xem đáp án trong lúc làm; nộp bài xong
                        mới chấm điểm từng phần và chỉ ra phần cần luyện thêm.
                    </p>

                    <div className="exam-setup">
                        <div>
                            <div className="exam-setup-label">Nguồn từ</div>
                            <Segmented<Scope>
                                block
                                value={scope}
                                onChange={setScope}
                                options={(['learned', 'all'] as const).map(s => ({
                                    value: s,
                                    label: `${SCOPE_LABEL[s]} (${formatNumber(s === 'learned' ? learned.length : course.order.length)})`,
                                }))}
                            />
                        </div>
                        <div>
                            <div className="exam-setup-label">Số câu</div>
                            <Segmented<number>
                                block
                                value={size}
                                onChange={setSize}
                                options={EXAM_SIZES.map(n => ({
                                    value: n,
                                    label: `${n} câu · ${examMinutes(n)} phút`,
                                }))}
                            />
                        </div>
                    </div>

                    <div className="exam-parts">
                        {SECTION_ORDER.filter(s => parts[s] > 0).map(s => (
                            <div key={s} className="exam-part">
                                <span className="exam-part-no">問題{SECTIONS[s].no}</span>
                                <span>
                                    <b>{SECTIONS[s].title}</b>
                                    <span className="muted" lang="zh-CN" style={{ marginLeft: 6, fontSize: 12 }}>
                                        {SECTIONS[s].jp}
                                    </span>
                                </span>
                                <span className="muted tabular">{parts[s]} câu</span>
                            </div>
                        ))}
                    </div>

                    <Button
                        type="primary"
                        size="large"
                        block
                        icon={<PlayCircleOutlined />}
                        disabled={!enough}
                        onClick={start}
                    >
                        {enough
                            ? `Bắt đầu thi · ${count} câu · ${examMinutes(count)} phút`
                            : `Cần học ít nhất ${MIN_QUESTIONS} từ`}
                    </Button>
                    {enough && count < size && (
                        <div className="muted" style={{ fontSize: 12, marginTop: 8, textAlign: 'center' }}>
                            Nguồn từ chỉ có {count} từ nên đề có {count} câu.
                        </div>
                    )}
                </Card>
            </Col>
            <Col xs={24} lg={10}>
                <Card
                    title={
                        <span>
                            <HistoryOutlined /> Lịch sử thi
                        </span>
                    }
                    style={{ height: '100%' }}
                >
                    {history.length ? (
                        <>
                            <div className="exam-stats">
                                <div>
                                    <span className="muted">Số lần thi</span>
                                    <b className="tabular">{history.length}</b>
                                </div>
                                <div>
                                    <span className="muted">Cao nhất</span>
                                    <b className="tabular">{best}%</b>
                                </div>
                                <div>
                                    <span className="muted">Trung bình</span>
                                    <b className="tabular">{average}%</b>
                                </div>
                            </div>
                            <div style={{ display: 'grid', gap: 10 }}>
                                {history.slice(0, 8).map(h => (
                                    <div key={h.at} className="exam-history-row">
                                        <div className="exam-history-meta">
                                            <span>{dayjs(h.at).format('DD/MM HH:mm')}</span>
                                            <span className="muted">
                                                {SCOPE_LABEL[h.scope]} · <ClockCircleOutlined />{' '}
                                                {formatMinutes(h.seconds)}
                                            </span>
                                        </div>
                                        <Progress
                                            percent={pctOf(h)}
                                            size="small"
                                            strokeColor={pctOf(h) >= 60 ? '#9a6a1d' : '#c4621f'}
                                            format={() => `${h.correct}/${h.total}`}
                                        />
                                    </div>
                                ))}
                            </div>
                        </>
                    ) : (
                        <Empty description="Chưa thi lần nào" image={Empty.PRESENTED_IMAGE_SIMPLE} />
                    )}
                </Card>
            </Col>
        </Row>
    );
}
