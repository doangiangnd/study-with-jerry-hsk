'use client';
import {
    ArrowLeftOutlined,
    CheckCircleFilled,
    ClockCircleOutlined,
    CloseCircleFilled,
    LeftOutlined,
    RedoOutlined,
    RightOutlined,
    SendOutlined,
    SoundOutlined,
} from '@ant-design/icons';
import type { Word } from '@swj/shared';
import { App, Button, Card, Col, Collapse, Empty, Progress, Result, Row, Segmented, Space, Tag } from 'antd';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ClozeLine } from '@/components/Quiz';
import { ErrorState, formatMinutes, Loading } from '@/components/ui';
import { ConfusionNote, WordExtras, WordTitle } from '@/components/WordView';
import { play, stop } from '@/lib/audio';
import { useAuth } from '@/lib/auth';
import { type CourseData, useCourse, useProgress } from '@/lib/course';
import {
    addHistory,
    buildExam,
    type Exam,
    type ExamQuestion,
    loadExam,
    loadHistory,
    saveExam,
    score,
    SECTION_MODE,
    SECTION_ORDER,
    SECTIONS,
    type Section,
} from '@/lib/exam';
import { loadPrefs } from '@/lib/storage';
import { saveStudy, shuffle, type StudyRequest } from '@/lib/study';
import { answer, begin, flushLog, settle } from '@/lib/study-log';

const clock = (ms: number) => {
    const s = Math.max(0, Math.ceil(ms / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** Đề bài của một câu: chữ Hán có gạch chân, câu có chỗ trống, từ cần chọn nghĩa hoặc nút nghe. */
function Prompt({ q, word, course, revealed }: { q: ExamQuestion; word: Word; course: string; revealed?: boolean }) {
    if (q.section === 'listen')
        return (
            <Button
                size="large"
                shape="round"
                icon={<SoundOutlined />}
                onClick={() => word.audio && void play(course, word.audio).catch(() => undefined)}
            >
                Nghe lại
            </Button>
        );
    if (q.section === 'cloze' && q.cloze)
        return (
            <div className="cloze-sentence">
                <ClozeLine word={word} cloze={q.cloze} mark="blank" revealed={Boolean(revealed)} />
            </div>
        );
    return (
        <>
            <div className="term term-lg" lang="zh-CN">
                {word.term}
            </div>
            {q.section === 'reading' && q.cloze && (
                <div className="cloze-sentence">
                    <ClozeLine word={word} cloze={q.cloze} mark="underline" revealed />
                </div>
            )}
        </>
    );
}

function OptionText({ q, i }: { q: ExamQuestion; i: number }) {
    const o = q.options[i];
    if (q.section === 'meaning') return <>{o.text}</>;
    return (
        <span lang="zh-CN" className="jp" style={{ fontSize: q.section === 'reading' ? 22 : 20 }}>
            {o.text}
            {o.sub && (
                <span className="muted" style={{ fontSize: 14, marginLeft: 8 }}>
                    {o.sub}
                </span>
            )}
        </span>
    );
}

// ---------- Làm bài ----------

function Runner({
    exam,
    course,
    onChange,
    onSubmit,
}: {
    exam: Exam;
    course: CourseData;
    onChange: (e: Exam) => void;
    onSubmit: () => void;
}) {
    const { modal } = App.useApp();
    const [index, setIndex] = useState(() => Math.max(0, exam.picks.indexOf(null)));
    const [now, setNow] = useState(() => Date.now());
    const [furigana] = useState(() => loadPrefs().furigana);
    const advance = useRef<ReturnType<typeof setTimeout>>(undefined);
    const q = exam.questions[index];
    const word = course.byId.get(q.word)!;
    const answered = exam.picks.filter(p => p !== null).length;
    const left = exam.deadline - now;

    useEffect(() => {
        const t = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(t);
    }, []);
    useEffect(() => {
        if (left <= 0) onSubmit();
    }, [left, onSubmit]);
    useEffect(() => {
        if (q.section === 'listen' && word.audio) void play(exam.course, word.audio).catch(() => undefined);
        return () => stop();
    }, [q, word, exam.course]);
    useEffect(() => () => clearTimeout(advance.current), []);

    const go = useCallback(
        (i: number) => {
            clearTimeout(advance.current);
            setIndex(Math.min(exam.questions.length - 1, Math.max(0, i)));
        },
        [exam.questions.length],
    );

    const pick = useCallback(
        (choice: number) => {
            const picks = [...exam.picks];
            picks[index] = choice;
            onChange({ ...exam, picks });
            // Chọn xong tự sang câu tiếp theo; vẫn quay lại sửa được trước khi nộp.
            clearTimeout(advance.current);
            if (index + 1 < exam.questions.length) advance.current = setTimeout(() => go(index + 1), 350);
        },
        [exam, index, onChange, go],
    );

    const submit = useCallback(() => {
        const missing = exam.picks.filter(p => p === null).length;
        if (!missing) return onSubmit();
        modal.confirm({
            title: `Còn ${missing} câu chưa trả lời`,
            content: 'Câu chưa trả lời được tính là sai. Bạn vẫn muốn nộp bài?',
            okText: 'Nộp bài',
            cancelText: 'Làm tiếp',
            onOk: onSubmit,
        });
    }, [exam.picks, modal, onSubmit]);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.metaKey || e.ctrlKey || e.altKey) return;
            if (document.querySelector('.ant-modal')) return;
            if (/^[1-4]$/.test(e.key) && Number(e.key) <= q.options.length) pick(Number(e.key) - 1);
            else if (e.key === 'ArrowRight') go(index + 1);
            else if (e.key === 'ArrowLeft') go(index - 1);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [q, pick, go, index]);

    const section = SECTIONS[q.section];
    const urgent = left < 60_000;

    return (
        <div className={furigana ? undefined : 'hide-furigana'}>
            <div className="exam-bar">
                <Space size={6} wrap>
                    <Tag color="success" bordered={false}>
                        問題{section.no} · {section.title}
                    </Tag>
                    <span className="muted" style={{ fontSize: 13 }}>
                        Đã làm {answered}/{exam.questions.length}
                    </span>
                </Space>
                <Space size={8}>
                    <span className={`exam-clock tabular${urgent ? ' urgent' : ''}`} aria-label="Thời gian còn lại">
                        <ClockCircleOutlined /> {clock(left)}
                    </span>
                    <Button type="primary" icon={<SendOutlined />} onClick={submit}>
                        Nộp bài
                    </Button>
                </Space>
            </div>
            <Progress
                percent={(answered / exam.questions.length) * 100}
                showInfo={false}
                strokeColor="#9a6a1d"
                style={{ marginBottom: 12 }}
            />
            <Row gutter={[16, 16]}>
                <Col xs={24} lg={17}>
                    <Card styles={{ body: { padding: 'clamp(18px, 4vw, 32px)' } }}>
                        <div className="muted" style={{ fontSize: 13, marginBottom: 4 }}>
                            Câu {index + 1} / {exam.questions.length}
                        </div>
                        <div style={{ textAlign: 'center', marginBottom: 20 }}>
                            <div className="muted" style={{ fontSize: 13, marginBottom: 8 }}>
                                {section.prompt}
                            </div>
                            <Prompt q={q} word={word} course={exam.course} />
                        </div>
                        <div style={{ display: 'grid', gap: 10 }} role="radiogroup" aria-label="Đáp án">
                            {q.options.map((_, i) => (
                                <Button
                                    key={i}
                                    role="radio"
                                    aria-checked={exam.picks[index] === i}
                                    className={`choice${exam.picks[index] === i ? ' picked' : ''}`}
                                    size="large"
                                    onClick={() => pick(i)}
                                >
                                    <span className="kbd" style={{ marginRight: 10 }}>
                                        {i + 1}
                                    </span>
                                    <OptionText q={q} i={i} />
                                </Button>
                            ))}
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 20, gap: 8 }}>
                            <Button icon={<LeftOutlined />} disabled={index === 0} onClick={() => go(index - 1)}>
                                Câu trước
                            </Button>
                            {index + 1 < exam.questions.length ? (
                                <Button onClick={() => go(index + 1)}>
                                    Câu sau <RightOutlined />
                                </Button>
                            ) : (
                                <Button type="primary" icon={<SendOutlined />} onClick={submit}>
                                    Nộp bài
                                </Button>
                            )}
                        </div>
                    </Card>
                </Col>
                <Col xs={24} lg={7}>
                    <Card size="small" title="Danh sách câu">
                        {SECTION_ORDER.filter(s => exam.questions.some(x => x.section === s)).map(s => (
                            <div key={s} style={{ marginBottom: 10 }}>
                                <div className="muted" style={{ fontSize: 12, marginBottom: 6 }}>
                                    問題{SECTIONS[s].no} · {SECTIONS[s].title}
                                </div>
                                <div className="exam-grid">
                                    {exam.questions.map((x, i) =>
                                        x.section === s ? (
                                            <button
                                                key={i}
                                                type="button"
                                                className={`exam-cell${exam.picks[i] !== null ? ' done' : ''}${
                                                    i === index ? ' current' : ''
                                                }`}
                                                onClick={() => go(i)}
                                                aria-label={`Câu ${i + 1}${exam.picks[i] !== null ? ', đã trả lời' : ''}`}
                                            >
                                                {i + 1}
                                            </button>
                                        ) : null,
                                    )}
                                </div>
                            </div>
                        ))}
                        <p className="muted" style={{ fontSize: 12, margin: 0 }}>
                            Phím <span className="kbd">1</span>–<span className="kbd">4</span> để chọn,{' '}
                            <span className="kbd">←</span> <span className="kbd">→</span> để chuyển câu.
                        </p>
                    </Card>
                </Col>
            </Row>
        </div>
    );
}

// ---------- Kết quả ----------

function verdict(pct: number) {
    if (pct >= 80) return { text: 'Rất tốt', color: 'success' as const };
    if (pct >= 60) return { text: 'Đạt', color: 'processing' as const };
    return { text: 'Cần luyện thêm', color: 'warning' as const };
}

function Report({ exam, course, retake }: { exam: Exam; course: CourseData; retake: () => void }) {
    const router = useRouter();
    const { me } = useAuth();
    const [filter, setFilter] = useState<'wrong' | 'all'>('wrong');
    const result = score(exam);
    const pct = Math.round((result.correct / result.total) * 100);
    const v = verdict(pct);
    const seconds = Math.round(((exam.submittedAt ?? exam.deadline) - exam.startedAt) / 1000);
    // Lần thi trước (bỏ chính lần này, vốn đã ghi vào đầu lịch sử).
    const previous = me ? loadHistory(me.id, exam.course).find(h => h.at !== exam.submittedAt) : undefined;
    const diff = previous ? pct - Math.round((previous.correct / previous.total) * 100) : null;
    const wrongIds = exam.questions.filter((q, i) => exam.picks[i] !== q.answer).map(q => q.word);
    const sections = SECTION_ORDER.filter(s => result.sections[s]);
    const weakest = sections.reduce<Section | null>((best, s) => {
        const [ok, total] = result.sections[s]!;
        if (ok === total) return best;
        if (!best) return s;
        const [bOk, bTotal] = result.sections[best]!;
        return ok / total < bOk / bTotal ? s : best;
    }, null);

    const practice = (req: Omit<StudyRequest, 'course'>) => {
        if (saveStudy({ ...req, course: exam.course })) router.push('/on-tap/');
    };
    const items = exam.questions
        .map((q, i) => ({ q, i, ok: exam.picks[i] === q.answer }))
        .filter(x => filter === 'all' || !x.ok);

    return (
        <div style={{ display: 'grid', gap: 16 }}>
            <Card>
                <div className="exam-score">
                    <div>
                        <div className="muted" style={{ fontSize: 13 }}>
                            Điểm thi thử
                        </div>
                        <div className="exam-score-value tabular">
                            {result.correct}
                            <span className="muted">/{result.total}</span>
                        </div>
                        <Space size={6} wrap>
                            <Tag color={v.color} bordered={false}>
                                {v.text} · {pct}%
                            </Tag>
                            {diff !== null && (
                                <Tag bordered={false} color={diff >= 0 ? 'success' : 'error'}>
                                    {diff >= 0 ? '+' : ''}
                                    {diff}% so với lần trước
                                </Tag>
                            )}
                            <span className="muted" style={{ fontSize: 13 }}>
                                Làm trong {formatMinutes(seconds)}
                            </span>
                        </Space>
                    </div>
                    <Space wrap>
                        {wrongIds.length > 0 && (
                            <Button
                                type="primary"
                                icon={<RedoOutlined />}
                                onClick={() =>
                                    practice({
                                        mode: 'card',
                                        kind: 'review',
                                        ids: shuffle([...new Set(wrongIds)]),
                                        label: 'Ôn câu sai khi thi thử',
                                    })
                                }
                            >
                                Ôn {wrongIds.length} từ làm sai
                            </Button>
                        )}
                        <Button onClick={retake}>Thi đề khác</Button>
                        <Link href={`/hoc/?course=${exam.course}&tab=thi-thu`}>
                            <Button>Về khóa học</Button>
                        </Link>
                    </Space>
                </div>
            </Card>

            <Card title="Kết quả từng phần">
                <div style={{ display: 'grid', gap: 14 }}>
                    {sections.map(s => {
                        const [ok, total] = result.sections[s]!;
                        const wrong = exam.questions.filter((q, i) => q.section === s && exam.picks[i] !== q.answer);
                        return (
                            <div key={s} className="exam-section">
                                <div className="exam-section-head">
                                    <span>
                                        <b>
                                            問題{SECTIONS[s].no} · {SECTIONS[s].title}
                                        </b>
                                        {s === weakest && (
                                            <Tag color="orange" bordered={false} style={{ marginLeft: 8 }}>
                                                Yếu nhất
                                            </Tag>
                                        )}
                                    </span>
                                    <span className="tabular">
                                        {ok}/{total}
                                    </span>
                                </div>
                                <Progress
                                    percent={Math.round((ok / total) * 100)}
                                    strokeColor={ok / total >= 0.6 ? '#9a6a1d' : '#c4621f'}
                                    size="small"
                                />
                                {wrong.length > 0 && (
                                    <Button
                                        size="small"
                                        type={s === weakest ? 'primary' : 'default'}
                                        ghost={s === weakest}
                                        onClick={() =>
                                            practice({
                                                mode: SECTION_MODE[s],
                                                kind: 'review',
                                                ids: shuffle(wrong.map(q => q.word)),
                                                label: `Luyện lại: ${SECTIONS[s].title}`,
                                            })
                                        }
                                    >
                                        Luyện lại {wrong.length} câu sai
                                    </Button>
                                )}
                            </div>
                        );
                    })}
                </div>
            </Card>

            <Card
                title="Xem lại bài làm"
                extra={
                    <Segmented<'wrong' | 'all'>
                        size="small"
                        value={filter}
                        onChange={setFilter}
                        options={[
                            { value: 'wrong', label: `Câu sai (${result.total - result.correct})` },
                            { value: 'all', label: 'Tất cả' },
                        ]}
                    />
                }
            >
                {items.length ? (
                    <Collapse
                        ghost
                        items={items.map(({ q, i, ok }) => {
                            const word = course.byId.get(q.word)!;
                            const pick = exam.picks[i];
                            return {
                                key: i,
                                label: (
                                    <div className="exam-review-head">
                                        {ok ? (
                                            <CheckCircleFilled style={{ color: '#9a6a1d' }} />
                                        ) : (
                                            <CloseCircleFilled style={{ color: '#c4472f' }} />
                                        )}
                                        <span className="muted tabular">Câu {i + 1}</span>
                                        <span lang="zh-CN" className="jp" style={{ fontWeight: 600 }}>
                                            {word.term}
                                        </span>
                                        <span className="muted" style={{ fontSize: 12 }}>
                                            {SECTIONS[q.section].title}
                                        </span>
                                    </div>
                                ),
                                children: (
                                    <div style={{ display: 'grid', gap: 12 }}>
                                        {q.section !== 'meaning' && q.section !== 'listen' && (
                                            <div style={{ textAlign: 'center' }}>
                                                <Prompt q={q} word={word} course={exam.course} revealed />
                                            </div>
                                        )}
                                        <div className="exam-answers">
                                            {!ok && (
                                                <div className="exam-answer bad">
                                                    <span>Bạn chọn</span>
                                                    {pick === null ? (
                                                        <i className="muted">Chưa trả lời</i>
                                                    ) : (
                                                        <OptionText q={q} i={pick} />
                                                    )}
                                                </div>
                                            )}
                                            <div className="exam-answer good">
                                                <span>Đáp án</span>
                                                <OptionText q={q} i={q.answer} />
                                            </div>
                                        </div>
                                        <WordTitle course={exam.course} word={word} />
                                        <WordExtras course={exam.course} word={word} compact />
                                        <ConfusionNote word={word} />
                                    </div>
                                ),
                            };
                        })}
                    />
                ) : (
                    <Empty description="Không có câu sai nào. Tuyệt vời!" />
                )}
            </Card>
        </div>
    );
}

// ---------- Trang ----------

export default function ExamPage() {
    const router = useRouter();
    const { me } = useAuth();
    const { message } = App.useApp();
    const [exam, setExam] = useState<Exam | null | undefined>(undefined);
    useEffect(() => setExam(loadExam()), []);
    const course = useCourse(exam?.course ?? null),
        store = useProgress(exam?.course ?? null);
    const submitting = useRef(false);

    const update = useCallback((e: Exam) => {
        setExam(e);
        saveExam(e);
    }, []);

    const submit = useCallback(() => {
        if (!exam || exam.submittedAt || !store || submitting.current) return;
        submitting.current = true;
        const at = Math.min(Date.now(), exam.deadline);
        const done = { ...exam, submittedAt: at };
        const result = score(done);
        // Mỗi câu tính như một lượt trả lời trắc nghiệm: cập nhật lịch ôn và ghi vào nhật ký học.
        const run = me ? begin(me.id, exam.course, 'exam', 'Thi thử dạng đề HSK', exam.questions.length) : null;
        exam.questions.forEach((q, i) => {
            const ok = exam.picks[i] === q.answer;
            const fresh = store.get(q.word).status === 0;
            store.mark(q.word, ok, 'quiz');
            if (run) answer(run, q.word, ok ? 1 : 0, fresh);
        });
        if (run && me) {
            settle(run, exam.startedAt, (at - exam.startedAt) / 1000);
            void flushLog(me.id);
            addHistory(me.id, exam.course, {
                at,
                scope: exam.scope,
                total: result.total,
                correct: result.correct,
                seconds: Math.round((at - exam.startedAt) / 1000),
                sections: result.sections,
            });
        }
        void store.sync();
        update(done);
        submitting.current = false;
        window.scrollTo({ top: 0 });
    }, [exam, store, me, update]);

    const retake = useCallback(() => {
        if (!exam || !course.data || !store) return;
        const pool =
            exam.scope === 'learned' ? course.data.order.filter(id => store.get(id).status !== 0) : course.data.order;
        const next = buildExam(course.data, pool, exam.questions.length, exam.scope);
        if (!next) return void message.warning('Chưa đủ từ để tạo đề mới.');
        update(next);
        window.scrollTo({ top: 0 });
    }, [exam, course.data, store, update, message]);

    const body = useMemo(() => {
        if (!exam || !course.data || !store) return null;
        // Đề cũ có thể chứa từ đã bị xóa khỏi khóa.
        if (exam.questions.some(q => !course.data!.byId.has(q.word))) return 'stale';
        return 'ok';
    }, [exam, course.data, store]);

    if (exam === undefined) return <Loading />;
    if (exam === null || body === 'stale')
        return (
            <Result
                status="info"
                title="Chưa có bài thi nào"
                subTitle="Vào một khóa học, chọn tab Thi thử để tạo đề."
                extra={
                    <Link href="/khoa-hoc/">
                        <Button type="primary">Chọn khóa học</Button>
                    </Link>
                }
            />
        );
    if (course.error) return <ErrorState error={course.error} onRetry={() => void course.retry()} />;
    if (course.loading || !course.data || !store) return <Loading />;

    return (
        <div style={{ maxWidth: 1080, margin: '0 auto' }}>
            <Button
                type="text"
                icon={<ArrowLeftOutlined />}
                onClick={() => router.push(`/hoc/?course=${exam.course}&tab=thi-thu`)}
                style={{ paddingInline: 4, marginBottom: 8 }}
            >
                {course.data.detail.title}
            </Button>
            {exam.submittedAt ? (
                <Report exam={exam} course={course.data} retake={retake} />
            ) : (
                <Runner key={exam.id} exam={exam} course={course.data} onChange={update} onSubmit={submit} />
            )}
        </div>
    );
}
