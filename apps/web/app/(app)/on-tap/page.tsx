'use client';
import {
    ArrowLeftOutlined,
    CheckOutlined,
    CloseOutlined,
    RedoOutlined,
    RightOutlined,
    SoundOutlined,
} from '@ant-design/icons';
import {
    clozeParts,
    type Cloze,
    findCloze,
    hideChinese,
    nextBatch,
    readingChoices,
    showReading,
    type Word,
} from '@swj/shared';
import { Button, Card, Empty, Progress, Result, Space, Switch, Tag } from 'antd';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ClozeLine } from '@/components/Quiz';
import { AudioButton, ErrorState, Loading } from '@/components/ui';
import { ConfusionNote, StatusTag, WordExtras, WordTitle } from '@/components/WordView';
import { play, stop } from '@/lib/audio';
import { useAuth } from '@/lib/auth';
import { type CourseData, summarize, useCourse, useProgress } from '@/lib/course';
import type { CourseProgress } from '@/lib/progress';
import { choicesFor, courseReadings } from '@/lib/questions';
import { loadPrefs, savePrefs } from '@/lib/storage';
import { loadStudy, MODES, saveStudy, shuffle, type StudyRequest } from '@/lib/study';
import { answer, begin, flushLog, type Run } from '@/lib/study-log';

interface Outcome {
    id: number;
    ok: boolean;
}

interface Choice {
    key: string;
    label: ReactNode;
    correct: boolean;
}

const jp = (text: string, size = 20, extra?: ReactNode) => (
    <span lang="zh-CN" className="jp" style={{ fontSize: size }}>
        {text}
        {extra}
    </span>
);

function buildChoices(mode: StudyRequest['mode'], course: CourseData, word: Word, readings: string[]): Choice[] {
    if (mode === 'reading')
        return readingChoices(word.reading, readings).map(r => ({
            key: r,
            label: jp(r, 22),
            correct: r === word.reading,
        }));
    return choicesFor(course, word, mode).map(c => ({
        key: String(c.id),
        correct: c.id === word.id,
        label:
            mode === 'quiz'
                ? c.meaning
                : mode === 'cloze'
                  ? jp(c.term, 22)
                  : jp(
                        c.term,
                        20,
                        showReading(c.term, c.reading) ? (
                            <span className="muted" style={{ fontSize: 14, marginLeft: 8 }}>
                                {c.reading}
                            </span>
                        ) : null,
                    ),
    }));
}

function Runner({
    req,
    course,
    store,
    onFinish,
}: {
    req: StudyRequest;
    course: CourseData;
    store: CourseProgress;
    onFinish: (o: Outcome[]) => void;
}) {
    const { me } = useAuth();
    const words = useMemo(
        () => req.ids.map(id => course.byId.get(id)).filter((w): w is Word => Boolean(w)),
        [req, course],
    );
    const [index, setIndex] = useState(0),
        [flipped, setFlipped] = useState(false),
        [picked, setPicked] = useState<number | null>(null),
        [hint, setHint] = useState(false);
    const [outcomes, setOutcomes] = useState<Outcome[]>([]);
    const [furigana, setFurigana] = useState(true);
    const run = useRef<Run | null>(null);
    const word = words[index];
    const recall = req.mode === 'card' || req.mode === 'reverse';
    const readings = useMemo(() => (req.mode === 'reading' ? courseReadings(course) : []), [req.mode, course]);
    const choices = useMemo(
        () => (word && !recall ? buildChoices(req.mode, course, word, readings) : []),
        [word, recall, req.mode, course, readings],
    );
    const cloze = useMemo(
        () => (word && (req.mode === 'cloze' || req.mode === 'reading') ? findCloze(word.term, word.examples) : null),
        [word, req.mode],
    );

    useEffect(() => setFurigana(loadPrefs().furigana), []);
    useEffect(() => {
        if (me && !run.current) run.current = begin(me.id, req.course, req.mode, req.label, words.length);
    }, [me, req, words.length]);
    useEffect(() => {
        if (req.mode === 'listen' && word?.audio) void play(req.course, word.audio).catch(() => undefined);
        return () => stop();
    }, [req.mode, req.course, word]);

    const record = useCallback(
        (ok: boolean) => {
            if (!word) return;
            const fresh = store.get(word.id).status === 0;
            store.mark(word.id, ok, recall ? 'recall' : 'quiz');
            if (req.kind === 'week' && req.cycle) store.reviewed(word.id, req.cycle);
            if (run.current) answer(run.current, word.id, ok ? 1 : 0, fresh);
            setOutcomes(o => [...o, { id: word.id, ok }]);
        },
        [word, store, recall, req],
    );

    const next = useCallback(() => {
        if (index + 1 >= words.length) {
            if (me) void flushLog(me.id);
            void store.sync();
            onFinish(outcomes);
            return;
        }
        setIndex(i => i + 1);
        setFlipped(false);
        setPicked(null);
        setHint(false);
    }, [index, words.length, me, store, onFinish, outcomes]);

    const grade = useCallback(
        (ok: boolean) => {
            record(ok);
            // outcomes cập nhật sau render: kết thúc dựa trên danh sách kèm lượt vừa trả lời.
            if (index + 1 >= words.length) {
                if (me) void flushLog(me.id);
                void store.sync();
                onFinish([...outcomes, { id: word!.id, ok }]);
                return;
            }
            setIndex(i => i + 1);
            setFlipped(false);
        },
        [record, index, words.length, me, store, onFinish, outcomes, word],
    );

    const choose = useCallback(
        (i: number) => {
            if (picked !== null || !choices[i]) return;
            setPicked(i);
            record(choices[i].correct);
            setFlipped(true);
        },
        [picked, choices, record, word],
    );

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.target instanceof HTMLElement && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
            if (e.metaKey || e.ctrlKey || e.altKey) return;
            if (recall) {
                if (e.key === ' ' || e.key === 'Enter') {
                    e.preventDefault();
                    if (!flipped) setFlipped(true);
                } else if (flipped && (e.key === '1' || e.key === 'ArrowLeft')) grade(false);
                else if (flipped && (e.key === '2' || e.key === 'ArrowRight')) grade(true);
            } else if (picked === null && /^[1-4]$/.test(e.key)) choose(Number(e.key) - 1);
            else if (picked !== null && (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight')) {
                e.preventDefault();
                next();
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [recall, flipped, picked, grade, choose, next]);

    if (!word) return <Empty description="Lượt học này không còn từ nào." />;
    const modeTitle = MODES.find(m => m.value === req.mode)?.title;

    return (
        <div className={furigana ? undefined : 'hide-furigana'} style={{ maxWidth: 760, margin: '0 auto' }}>
            <div
                style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    marginBottom: 10,
                }}
            >
                <Space size={6} wrap>
                    <Tag color="success" bordered={false}>
                        {modeTitle}
                    </Tag>
                    <span className="muted" style={{ fontSize: 13 }}>
                        {req.label}
                    </span>
                </Space>
                <Space size={6}>
                    <span className="muted" style={{ fontSize: 12 }}>
                        Pinyin
                    </span>
                    <Switch
                        size="small"
                        checked={furigana}
                        onChange={v => {
                            setFurigana(v);
                            savePrefs({ ...loadPrefs(), furigana: v });
                        }}
                    />
                </Space>
            </div>
            <Progress percent={(index / words.length) * 100} showInfo={false} strokeColor="#9a6a1d" />
            <div
                className="muted tabular"
                style={{ fontSize: 13, textAlign: 'right', marginTop: -4, marginBottom: 10 }}
            >
                {index + 1} / {words.length}
            </div>

            <Card styles={{ body: { padding: 0 } }}>
                {recall ? (
                    <div
                        className="flashcard"
                        onClick={() => !flipped && setFlipped(true)}
                        role="button"
                        tabIndex={0}
                        aria-label={flipped ? undefined : 'Lật thẻ'}
                    >
                        <StatusTag state={store.get(word.id)} />
                        {req.mode === 'card' ? (
                            <>
                                <span className="term term-xl" lang="zh-CN">
                                    {word.term}
                                </span>
                                {flipped && showReading(word.term, word.reading) && (
                                    <span className="reading" style={{ fontSize: 22 }} lang="zh-CN">
                                        {word.reading}
                                    </span>
                                )}
                                {word.audio && (
                                    <AudioButton course={req.course} code={word.audio} text label="Nghe" size="small" />
                                )}
                            </>
                        ) : (
                            <>
                                <span
                                    className="meaning"
                                    style={{ fontSize: 'clamp(20px, 3.2vw, 28px)', maxWidth: 600 }}
                                >
                                    {hideChinese(word.meaning)}
                                </span>
                                {word.annotation && <span className="muted">{hideChinese(word.annotation)}</span>}
                                {flipped && <WordTitle course={req.course} word={word} size="lg" hideMeaning />}
                            </>
                        )}
                        {flipped ? (
                            <div className="flashcard-back" onClick={e => e.stopPropagation()}>
                                {req.mode === 'card' && (
                                    <div className="meaning" style={{ fontSize: 20, textAlign: 'center' }}>
                                        {word.meaning}
                                    </div>
                                )}
                                {req.mode === 'card' && word.annotation && (
                                    <div className="muted" style={{ textAlign: 'center', marginBottom: 10 }}>
                                        {word.annotation}
                                    </div>
                                )}
                                <WordExtras course={req.course} word={word} compact />
                                <div style={{ marginTop: 10 }}>
                                    <ConfusionNote word={word} />
                                </div>
                            </div>
                        ) : (
                            <span className="muted" style={{ marginTop: 12 }}>
                                Tự nhớ rồi chạm để lật thẻ <span className="kbd">Space</span>
                            </span>
                        )}
                    </div>
                ) : (
                    <div style={{ padding: 'clamp(18px, 4vw, 32px)' }}>
                        <div style={{ textAlign: 'center', marginBottom: 20 }}>
                            {req.mode === 'quiz' ? (
                                <>
                                    <div className="term term-lg" lang="zh-CN">
                                        {word.term}
                                    </div>
                                    {showReading(word.term, word.reading) && (
                                        <div className="reading" style={{ fontSize: 18 }} lang="zh-CN">
                                            {word.reading}
                                        </div>
                                    )}
                                </>
                            ) : req.mode === 'reading' ? (
                                <>
                                    <div className="muted" style={{ fontSize: 13, marginBottom: 6 }}>
                                        Chọn pinyin đúng của từ
                                    </div>
                                    <div className="term term-lg" lang="zh-CN">
                                        {word.term}
                                    </div>
                                    {cloze && (
                                        <div className="cloze-sentence">
                                            <ClozeLine word={word} cloze={cloze} mark="underline" revealed />
                                        </div>
                                    )}
                                </>
                            ) : req.mode === 'cloze' ? (
                                cloze ? (
                                    <>
                                        <div className="muted" style={{ fontSize: 13, marginBottom: 6 }}>
                                            Chọn từ phù hợp nhất điền vào chỗ trống
                                        </div>
                                        <div className="cloze-sentence">
                                            <ClozeLine
                                                word={word}
                                                cloze={cloze}
                                                mark="blank"
                                                revealed={picked !== null}
                                            />
                                        </div>
                                        {picked !== null || hint ? (
                                            <div className="example-vi" style={{ marginTop: 6 }}>
                                                {word.examples[cloze.example].vi}
                                            </div>
                                        ) : (
                                            <Button type="link" size="small" onClick={() => setHint(true)}>
                                                Xem nghĩa câu
                                            </Button>
                                        )}
                                    </>
                                ) : (
                                    <div className="term term-lg" lang="zh-CN">
                                        {word.term}
                                    </div>
                                )
                            ) : (
                                <Button
                                    size="large"
                                    shape="round"
                                    icon={<SoundOutlined />}
                                    onClick={() =>
                                        word.audio && void play(req.course, word.audio).catch(() => undefined)
                                    }
                                >
                                    Nghe lại
                                </Button>
                            )}
                        </div>
                        <div style={{ display: 'grid', gap: 10 }}>
                            {choices.map((c, i) => {
                                const state = picked === null ? '' : c.correct ? 'good' : picked === i ? 'bad' : '';
                                return (
                                    <Button
                                        key={c.key}
                                        className={`choice ${state}`}
                                        size="large"
                                        onClick={() => choose(i)}
                                        disabled={picked !== null && !state}
                                    >
                                        <span className="kbd" style={{ marginRight: 10 }}>
                                            {i + 1}
                                        </span>
                                        {c.label}
                                    </Button>
                                );
                            })}
                        </div>
                        {picked !== null && (
                            <div style={{ marginTop: 20, borderTop: '1px dashed var(--line)', paddingTop: 16 }}>
                                <WordTitle course={req.course} word={word} />
                                <div style={{ marginTop: 10 }}>
                                    <WordExtras course={req.course} word={word} compact />
                                </div>
                                <div style={{ marginTop: 12 }}>
                                    <ConfusionNote word={word} />
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </Card>

            <div style={{ display: 'flex', justifyContent: 'center', gap: 12, marginTop: 18 }}>
                {recall ? (
                    flipped ? (
                        <>
                            <Button
                                size="large"
                                danger
                                icon={<CloseOutlined />}
                                onClick={() => grade(false)}
                                style={{ minWidth: 150 }}
                            >
                                Chưa nhớ{' '}
                                <span className="kbd" style={{ marginLeft: 6 }}>
                                    1
                                </span>
                            </Button>
                            <Button
                                size="large"
                                type="primary"
                                icon={<CheckOutlined />}
                                onClick={() => grade(true)}
                                style={{ minWidth: 150 }}
                            >
                                Đã nhớ{' '}
                                <span className="kbd" style={{ marginLeft: 6 }}>
                                    2
                                </span>
                            </Button>
                        </>
                    ) : (
                        <Button size="large" type="primary" onClick={() => setFlipped(true)} style={{ minWidth: 200 }}>
                            Lật thẻ
                        </Button>
                    )
                ) : (
                    picked !== null && (
                        <Button size="large" type="primary" onClick={next} style={{ minWidth: 200 }}>
                            {index + 1 >= words.length ? 'Xem kết quả' : 'Từ tiếp theo'} <RightOutlined />
                        </Button>
                    )
                )}
            </div>
        </div>
    );
}

function Summary({
    req,
    course,
    store,
    outcomes,
    restart,
}: {
    req: StudyRequest;
    course: CourseData;
    store: CourseProgress;
    outcomes: Outcome[];
    restart: (r: StudyRequest) => void;
}) {
    const good = outcomes.filter(o => o.ok).length,
        missed = outcomes.filter(o => !o.ok).map(o => o.id);
    const sum = summarize(course, store);
    const isLearned = (id: number) => store.get(id).status !== 0,
        isWeak = (id: number) => store.get(id).status === 2;
    const following = req.kind === 'review' ? [] : nextBatch(sum.plan, course.order, isLearned, isWeak);
    const pct = outcomes.length ? Math.round((good / outcomes.length) * 100) : 0;
    return (
        <div style={{ maxWidth: 760, margin: '0 auto' }}>
            <Card>
                <Result
                    status={pct >= 80 ? 'success' : 'info'}
                    title={`Xong lượt học: nhớ ${good}/${outcomes.length} từ`}
                    subTitle={
                        pct >= 80
                            ? 'Rất tốt! Tiến độ đã được lưu.'
                            : 'Các từ chưa nhớ sẽ được ôn lại vào ngày mai. Tiến độ đã được lưu.'
                    }
                    extra={
                        <Space wrap style={{ justifyContent: 'center' }}>
                            {missed.length > 0 && (
                                <Button
                                    icon={<RedoOutlined />}
                                    onClick={() =>
                                        restart({
                                            ...req,
                                            kind: 'review',
                                            ids: shuffle(missed),
                                            label: 'Ôn lại từ chưa nhớ',
                                        })
                                    }
                                >
                                    Ôn lại {missed.length} từ chưa nhớ
                                </Button>
                            )}
                            {following.length > 0 && (
                                <Button
                                    type="primary"
                                    icon={<RightOutlined />}
                                    onClick={() =>
                                        restart(
                                            sum.plan.phase === 'review'
                                                ? {
                                                      ...req,
                                                      kind: 'week',
                                                      cycle: sum.plan.plan.number,
                                                      ids: following,
                                                      label: `Tổng ôn tuần ${sum.plan.plan.number}`,
                                                  }
                                                : {
                                                      ...req,
                                                      kind: 'new',
                                                      ids: following,
                                                      label: `Tuần ${sum.plan.plan.number} · ngày ${Math.min(sum.plan.day, 7)} · từ mới`,
                                                  },
                                        )
                                    }
                                >
                                    Lượt tiếp theo ({following.length} từ)
                                </Button>
                            )}
                            <Link href={`/hoc/?course=${req.course}`}>
                                <Button>Về khóa học</Button>
                            </Link>
                        </Space>
                    }
                />
                {missed.length > 0 && (
                    <div style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
                        <b>Từ chưa nhớ</b>
                        {missed.map(id => {
                            const w = course.byId.get(id)!;
                            return (
                                <div key={id} style={{ padding: '10px 0', borderBottom: '1px solid var(--line)' }}>
                                    <WordTitle course={req.course} word={w} />
                                </div>
                            );
                        })}
                    </div>
                )}
            </Card>
        </div>
    );
}

export default function StudyPage() {
    const router = useRouter();
    const [req, setReq] = useState<StudyRequest | null | undefined>(undefined),
        [round, setRound] = useState(0),
        [done, setDone] = useState<Outcome[] | null>(null);
    useEffect(() => setReq(loadStudy()), []);
    const course = useCourse(req?.course ?? null),
        store = useProgress(req?.course ?? null);

    const restart = (r: StudyRequest) => {
        saveStudy(r);
        setReq(r);
        setDone(null);
        setRound(n => n + 1);
        window.scrollTo({ top: 0 });
    };

    if (req === undefined) return <Loading />;
    if (req === null)
        return (
            <Result
                status="info"
                title="Chưa có lượt học nào"
                subTitle="Chọn một khóa học rồi bắt đầu học hoặc ôn tập."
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
        <>
            <div style={{ maxWidth: 760, margin: '0 auto 12px' }}>
                <Button
                    type="text"
                    icon={<ArrowLeftOutlined />}
                    onClick={() => router.push(`/hoc/?course=${req.course}`)}
                    style={{ paddingInline: 4 }}
                >
                    {course.data.detail.title}
                </Button>
            </div>
            {done ? (
                <Summary req={req} course={course.data} store={store} outcomes={done} restart={restart} />
            ) : (
                <Runner key={round} req={req} course={course.data} store={store} onFinish={setDone} />
            )}
        </>
    );
}
