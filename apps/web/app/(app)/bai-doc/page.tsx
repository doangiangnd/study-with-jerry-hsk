'use client';
import { ArrowLeftOutlined, CheckCircleFilled, LeftOutlined, RightOutlined } from '@ant-design/icons';
import type { Reading } from '@swj/shared';
import { Button, Card, Col, Collapse, Empty, Input, Row, Segmented, Tag } from 'antd';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { AudioButton, ErrorState, Loading, PageHeader } from '@/components/ui';
import { stop } from '@/lib/audio';
import { useAuth } from '@/lib/auth';
import { loadReadingLog, saveReadingLog, useReadings } from '@/lib/library';

const LETTERS = 'ABCD';
const url = (r: Reading) => `/bai-doc/?bai=${r.id}`;

function ReadingList({ readings, userId }: { readings: Reading[]; userId: number }) {
    const log = useMemo(() => loadReadingLog(userId), [userId]);
    const [level, setLevel] = useState(5);
    const levels = [...new Set(readings.map(r => r.level))],
        shown = readings.filter(r => r.level === level),
        parts = [...new Set(shown.map(r => r.part))];
    return (
        <>
            <PageHeader
                eyebrow="Luyện đọc"
                title="Bài đọc"
                description="Đoạn văn ngắn theo chủ đề, có từ mới, bản dịch hoặc phân tích và câu hỏi kiểm tra."
            />
            <div className="course-toolbar">
                <Segmented
                    value={level}
                    onChange={setLevel}
                    options={levels.map(l => {
                        const list = readings.filter(r => r.level === l);
                        return { value: l, label: `HSK ${l} (${list.filter(r => log[r.id]).length}/${list.length})` };
                    })}
                />
            </div>
            {parts.map(part => (
                <section key={part} className="course-section">
                    <h2 className="section-title">{part}</h2>
                    <Row gutter={[14, 14]}>
                        {shown
                            .filter(r => r.part === part)
                            .map(r => (
                                <Col key={r.id} xs={24} sm={12} xl={8}>
                                    <Link href={url(r)} className="reading-card">
                                        <b lang="zh-CN">{r.zh}</b>
                                        <span>{r.title}</span>
                                        {log[r.id] && (
                                            <small>
                                                <CheckCircleFilled /> Đúng {log[r.id].correct}/{log[r.id].total}
                                            </small>
                                        )}
                                    </Link>
                                </Col>
                            ))}
                    </Row>
                </section>
            ))}
        </>
    );
}

function ReadingView({ readings, reading: r, userId }: { readings: Reading[]; reading: Reading; userId: number }) {
    const router = useRouter();
    const [picks, setPicks] = useState<(number | null)[]>(() => r.quiz.map(() => null));
    const index = readings.indexOf(r),
        previous = readings[index - 1],
        next = readings[index + 1];
    useEffect(() => () => stop(), []);

    const pick = (i: number, choice: number) => {
        const now = picks.map((p, j) => (j === i ? choice : p));
        setPicks(now);
        if (now.every(p => p !== null))
            saveReadingLog(userId, {
                ...loadReadingLog(userId),
                [r.id]: {
                    at: Date.now(),
                    correct: now.filter((p, j) => p === r.quiz[j].key).length,
                    total: r.quiz.length,
                },
            });
    };

    return (
        <div className="reading">
            <Button
                type="text"
                icon={<ArrowLeftOutlined />}
                onClick={() => router.push('/bai-doc/')}
                style={{ paddingInline: 4, marginBottom: 8 }}
            >
                Danh sách bài đọc
            </Button>
            <PageHeader
                eyebrow={`HSK ${r.level} · ${r.part}`}
                title={<span lang="zh-CN">{r.zh}</span>}
                description={r.title}
            />
            <Card>
                <p className="paper-passage" lang="zh-CN">
                    {r.body}
                </p>
                <AudioButton course="bai-doc" code={r.body} text label="Nghe cả bài" />
                <Collapse
                    style={{ marginTop: 14 }}
                    items={[
                        {
                            key: 'vi',
                            label: r.level === 5 ? 'Bản dịch' : 'Nội dung chính và phân tích',
                            children: r.vi,
                        },
                    ]}
                />
            </Card>
            <Card title="Từ mới">
                <ul className="reading-words">
                    {r.vocab.map(w => (
                        <li key={w.hz}>
                            <AudioButton course="bai-doc" code={w.audio} label={`Nghe ${w.hz}`} size="small" />
                            <b lang="zh-CN">{w.hz}</b>
                            <span className="muted">{w.py}</span>
                            <span>{w.vi}</span>
                        </li>
                    ))}
                </ul>
                {r.pattern && (
                    <div className="paper-model">
                        <small>Mẫu câu và lưu ý</small>
                        <p lang="zh-CN">{r.pattern.zh}</p>
                        <span>{r.pattern.note}</span>
                        {r.pattern.example && (
                            <>
                                <p lang="zh-CN">{r.pattern.example[0]}</p>
                                <span className="muted">{r.pattern.example[1]}</span>
                            </>
                        )}
                    </div>
                )}
            </Card>
            <Card title="Câu hỏi">
                {r.quiz.map((q, i) => {
                    const chosen = picks[i];
                    return (
                        <section key={i} className="paper-question">
                            <p className="paper-prompt" lang="zh-CN">
                                {i + 1}. {q.q}
                            </p>
                            <div className="paper-options" role="group" aria-label={`Phương án câu ${i + 1}`}>
                                {q.options.map((o, j) => (
                                    <Button
                                        key={j}
                                        className={`choice${chosen === null ? '' : j === q.key ? ' good' : j === chosen ? ' bad' : ''}`}
                                        disabled={chosen !== null}
                                        onClick={() => pick(i, j)}
                                    >
                                        <span className="kbd" style={{ marginRight: 10 }}>
                                            {LETTERS[j]}
                                        </span>
                                        <span lang="zh-CN" className="jp" style={{ fontSize: 17 }}>
                                            {o}
                                        </span>
                                    </Button>
                                ))}
                            </div>
                            {chosen !== null && (
                                <p className="paper-why" role="status">
                                    <b>{chosen === q.key ? 'Đúng.' : `Chưa đúng, đáp án ${LETTERS[q.key]}.`}</b> {q.why}
                                </p>
                            )}
                        </section>
                    );
                })}
            </Card>
            <Card title="Tự diễn đạt">
                <p style={{ marginTop: 0 }}>{r.task}</p>
                <Input.TextArea
                    autoSize={{ minRows: 3 }}
                    lang="zh-CN"
                    aria-label="Bài viết của bạn"
                    placeholder="Viết thử ở đây, nội dung không được lưu"
                    style={{ fontSize: 17 }}
                />
                <Collapse
                    style={{ marginTop: 14 }}
                    items={[
                        {
                            key: 'model',
                            label: 'Xem bài mẫu',
                            children: (
                                <p className="paper-passage" lang="zh-CN" style={{ margin: 0 }}>
                                    {r.model}{' '}
                                    <AudioButton course="bai-doc" code={r.model} label="Nghe bài mẫu" size="small" />
                                </p>
                            ),
                        },
                    ]}
                />
            </Card>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <Button
                    icon={<LeftOutlined />}
                    disabled={!previous}
                    onClick={() => previous && router.push(url(previous))}
                >
                    Bài trước
                </Button>
                <Button type="primary" disabled={!next} onClick={() => next && router.push(url(next))}>
                    Bài sau <RightOutlined />
                </Button>
            </div>
        </div>
    );
}

function Readings() {
    const id = useSearchParams().get('bai'),
        { me } = useAuth(),
        readings = useReadings();
    if (readings.error) return <ErrorState error={readings.error} onRetry={() => void readings.refetch()} />;
    if (readings.isPending || !me) return <Loading />;
    if (!id) return <ReadingList readings={readings.data} userId={me.id} />;
    const reading = readings.data.find(r => r.id === id);
    if (!reading)
        return (
            <Empty description="Không có bài đọc này.">
                <Link href="/bai-doc/">
                    <Button type="primary">Danh sách bài đọc</Button>
                </Link>
            </Empty>
        );
    return <ReadingView key={id} readings={readings.data} reading={reading} userId={me.id} />;
}

export default function ReadingsPage() {
    return (
        <Suspense fallback={<Loading />}>
            <Readings />
        </Suspense>
    );
}
