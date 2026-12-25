'use client';
import {
    ArrowLeftOutlined,
    ClockCircleOutlined,
    FlagFilled,
    FlagOutlined,
    LeftOutlined,
    LinkOutlined,
    PlayCircleOutlined,
    RedoOutlined,
    RightOutlined,
    SendOutlined,
} from '@ant-design/icons';
import {
    countHan,
    EXAM_SKILLS,
    type ExamSkill,
    gradeAnswer,
    gradePaper,
    type Paper,
    type PaperGroup,
    type PaperQuestion,
} from '@swj/shared';
import { Alert, App, Button, Card, Col, Collapse, Input, Progress, Row, Space, Tag } from 'antd';
import { type ReactNode, type RefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AudioButton, ChineseLine, formatMinutes } from '@/components/ui';
import { stop } from '@/lib/audio';
import {
    type Attempt,
    loadPaperState,
    newAttempt,
    type PaperMode,
    type PaperState,
    recordingUrl,
    savePaperState,
    submitAttempt,
} from '@/lib/library';
import { loadPrefs } from '@/lib/storage';

const LETTERS = 'ABCDEF';
const SKILLS = Object.keys(EXAM_SKILLS) as ExamSkill[];

const clock = (ms: number) => {
    const s = Math.max(0, Math.ceil(ms / 1000)),
        h = Math.floor(s / 3600),
        m = Math.floor(s / 60) % 60;
    return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(s % 60).padStart(2, '0')}`;
};
const plain = (parts: NonNullable<PaperQuestion['text']>) => parts.map(p => p[0]).join('');
const range = (g: PaperGroup) => {
    const from = g.questions[0].n,
        to = g.questions[g.questions.length - 1].n;
    return from === to ? `Câu ${from}` : `Câu ${from}–${to}`;
};

// ---------- Bản thu ----------

/** Thi có giờ: phát một lượt, không tua. Luyện tập và xem lại: có thanh điều khiển. */
function Recording({
    src,
    once,
    attempt,
    onProgress,
    player,
    clipEnd,
}: {
    src: string;
    once: boolean;
    attempt: Attempt;
    onProgress: (at: number, done: boolean) => void;
    player: RefObject<HTMLAudioElement | null>;
    clipEnd: RefObject<number | null>;
}) {
    const [playing, setPlaying] = useState(false);
    const [failed, setFailed] = useState(false);
    const saved = useRef(attempt.audioAt);
    const start = () => {
        stop();
        setFailed(false);
        const el = player.current!;
        if (el.error) el.load();
        el.play().catch((err: unknown) => {
            if (!(err instanceof DOMException && err.name === 'AbortError')) setFailed(true);
        });
    };
    return (
        <div className="paper-recording">
            <audio
                ref={player}
                src={src}
                preload="metadata"
                controls={!once}
                controlsList="nodownload"
                onLoadedMetadata={e => {
                    if (once && attempt.audioAt) e.currentTarget.currentTime = attempt.audioAt;
                }}
                onPlay={() => {
                    stop();
                    setPlaying(true);
                    setFailed(false);
                }}
                onPause={e => {
                    setPlaying(false);
                    if (once) onProgress(e.currentTarget.currentTime, attempt.audioDone);
                }}
                onTimeUpdate={e => {
                    const at = e.currentTarget.currentTime;
                    if (clipEnd.current !== null && at >= clipEnd.current) {
                        clipEnd.current = null;
                        e.currentTarget.pause();
                    }
                    if (once && Math.abs(at - saved.current) >= 3) {
                        saved.current = at;
                        onProgress(at, false);
                    }
                }}
                onEnded={e => {
                    setPlaying(false);
                    if (once) onProgress(e.currentTarget.currentTime, true);
                }}
                onError={() => setFailed(true)}
            />
            {once && (
                <Button
                    type="primary"
                    ghost
                    icon={<PlayCircleOutlined />}
                    onClick={start}
                    disabled={playing || attempt.audioDone}
                >
                    {attempt.audioDone
                        ? 'Đã nghe xong'
                        : playing
                          ? 'Đang phát…'
                          : attempt.audioAt
                            ? 'Nghe tiếp'
                            : 'Phát bản thu (một lượt)'}
                </Button>
            )}
            {failed && (
                <span role="alert" className="paper-recording-error">
                    Chưa phát được bản thu. Kiểm tra mạng rồi{' '}
                    <Button type="link" size="small" onClick={start} style={{ padding: 0 }}>
                        thử lại
                    </Button>
                    .
                </span>
            )}
        </div>
    );
}

// ---------- Một nhóm câu ----------

/** Đoạn văn có chỗ trống 【41】: hiện từ đã chọn (hoặc đáp án khi xem lại), nhấn để tới câu đó. */
function Passage({ group, answers, review }: { group: PaperGroup; answers: Record<number, string>; review: boolean }) {
    return (
        <p className="paper-passage" lang="zh-CN">
            {group.passage!.split(/【(\d+)】/).map((part, i) => {
                if (i % 2 === 0) return <span key={i}>{part}</span>;
                const q = group.questions.find(x => x.n === Number(part)),
                    letter = review ? q?.key : answers[Number(part)],
                    option = letter && q?.options?.[LETTERS.indexOf(letter)];
                return (
                    <a key={i} href={`#cau-${part}`} className={`paper-blank${option ? ' filled' : ''}`}>
                        {option ? plain(option) : part}
                    </a>
                );
            })}
        </p>
    );
}

function Question({
    q,
    group,
    bank,
    speak,
    attempt,
    onAnswer,
    onFlag,
}: {
    q: PaperQuestion;
    group: PaperGroup;
    /** Phương án dùng chung đã in ở đầu nhóm: ở đây chỉ cần chọn chữ cái. */
    bank: boolean;
    /** Đề không có bản thu: đọc lời nghe bằng giọng của thiết bị. */
    speak: boolean;
    attempt: Attempt;
    onAnswer: (n: number, value: string) => void;
    onFlag: (n: number) => void;
}) {
    const review = Boolean(attempt.submittedAt),
        value = attempt.answers[q.n] ?? '',
        ok = gradeAnswer(q, value),
        flagged = attempt.flags.includes(q.n);
    // Phần nghe không có đoạn chung: chữ của câu chính là lời nghe, không cho xem khi đang thi.
    const transcript = group.skill === 'listen' && !group.passage;
    const stateOf = (letter: string) =>
        review ? (letter === q.key ? ' good' : letter === value ? ' bad' : '') : letter === value ? ' picked' : '';
    const pick = (letter: string) => onAnswer(q.n, value === letter ? '' : letter);

    let input: ReactNode;
    if (q.options)
        input = (
            <div className={bank ? 'paper-letters' : 'paper-options'} role="group" aria-label={`Phương án câu ${q.n}`}>
                {q.options.map((o, i) => {
                    const letter = LETTERS[i];
                    return (
                        <Button
                            key={letter}
                            className={`${bank ? 'paper-letter' : 'choice'}${stateOf(letter)}`}
                            disabled={review}
                            aria-pressed={value === letter}
                            aria-label={bank ? `${letter}. ${plain(o)}` : undefined}
                            onClick={() => pick(letter)}
                        >
                            {bank ? (
                                letter
                            ) : (
                                <>
                                    <span className="kbd" style={{ marginRight: 10 }}>
                                        {letter}
                                    </span>
                                    <ChineseLine parts={o} />
                                </>
                            )}
                        </Button>
                    );
                })}
            </div>
        );
    else if (q.key)
        input = (
            <Input
                value={value}
                onChange={e => onAnswer(q.n, e.target.value)}
                readOnly={review}
                status={review && !ok ? 'error' : undefined}
                placeholder="Một chữ Hán"
                aria-label={`Trả lời câu ${q.n}`}
                lang="zh-CN"
                style={{ width: 160, fontSize: 18 }}
            />
        );
    else
        input = (
            <>
                <Input.TextArea
                    value={value}
                    onChange={e => onAnswer(q.n, e.target.value)}
                    readOnly={review}
                    autoSize={{ minRows: q.min ? 6 : 2 }}
                    placeholder={
                        group.skill === 'speak' ? 'Ghi từ khóa rồi tự nói thành tiếng' : 'Viết bằng tiếng Trung'
                    }
                    aria-label={`Trả lời câu ${q.n}`}
                    lang="zh-CN"
                    style={{ fontSize: 17 }}
                />
                {q.min && (
                    <span className="muted tabular" style={{ fontSize: 13 }}>
                        {countHan(value)} / {q.min} chữ Hán tối thiểu
                    </span>
                )}
            </>
        );

    return (
        <section className="paper-question" id={`cau-${q.n}`}>
            <div className="paper-question-head">
                <b>Câu {q.n}</b>
                {review ? (
                    ok === null ? (
                        <Tag bordered={false}>Tự đối chiếu</Tag>
                    ) : (
                        <Tag color={ok ? 'success' : 'error'} bordered={false}>
                            {ok ? 'Đúng' : `${value ? 'Sai' : 'Bỏ trống'} · Đáp án ${q.key}`}
                        </Tag>
                    )
                ) : (
                    <Button
                        type="text"
                        size="small"
                        icon={flagged ? <FlagFilled style={{ color: 'var(--amber)' }} /> : <FlagOutlined />}
                        aria-pressed={flagged}
                        onClick={() => onFlag(q.n)}
                    >
                        {flagged ? 'Đã đánh dấu' : 'Đánh dấu'}
                    </Button>
                )}
            </div>
            {speak && transcript && q.text && (
                <div>
                    <AudioButton course="de-thi" code={plain(q.text)} text label="Nghe bằng giọng của máy" />
                </div>
            )}
            {q.text &&
                (!transcript ? (
                    <ChineseLine parts={q.text} />
                ) : review ? (
                    <div>
                        <span className="muted" style={{ fontSize: 13 }}>
                            Lời nghe tham khảo
                        </span>
                        <br />
                        <ChineseLine parts={q.text} />
                    </div>
                ) : (
                    attempt.mode === 'practice' && (
                        <Collapse
                            size="small"
                            ghost
                            items={[{ key: 't', label: 'Xem lời nghe', children: <ChineseLine parts={q.text} /> }]}
                        />
                    )
                ))}
            {input}
            {bank && value && <ChineseLine parts={q.options![LETTERS.indexOf(value)]} />}
            {review && q.model && (
                <div className="paper-model" lang="zh-CN">
                    <small lang="vi">{group.skill === 'speak' || q.min ? 'Gợi ý và câu mẫu' : 'Câu tham khảo'}</small>
                    {q.model.map((m, i) => (
                        <p key={i}>
                            {m} <AudioButton course="de-thi" code={m} label="Nghe câu mẫu" size="small" />
                        </p>
                    ))}
                </div>
            )}
            {review && q.why && <p className="paper-why">{q.why}</p>}
        </section>
    );
}

function Group({
    group,
    paper,
    attempt,
    onAnswer,
    onFlag,
    onClip,
}: {
    group: PaperGroup;
    paper: Paper;
    attempt: Attempt;
    onAnswer: (n: number, value: string) => void;
    onFlag: (n: number) => void;
    onClip: (clip: [number, number]) => void;
}) {
    const review = Boolean(attempt.submittedAt),
        first = group.questions[0].options;
    const bank =
        group.questions.length > 1 &&
        Boolean(first && first.length >= 5) &&
        group.questions.every(q => JSON.stringify(q.options) === JSON.stringify(first));
    const free = review || attempt.mode === 'practice';
    return (
        <>
            <p className="muted" style={{ marginTop: 0 }}>
                {group.guide}
            </p>
            {group.clip && paper.audio && free && (
                <Button icon={<PlayCircleOutlined />} onClick={() => onClip(group.clip!)} style={{ marginBottom: 12 }}>
                    Nghe đoạn này
                </Button>
            )}
            {group.skill === 'listen' && group.passage && (
                <>
                    <Space wrap style={{ marginBottom: 12 }}>
                        <AudioButton course="de-thi" code={group.passage} text label="Nghe bằng giọng của máy" />
                        {paper.audioLink && (
                            <Button icon={<LinkOutlined />} href={paper.audioLink} target="_blank" rel="noreferrer">
                                Bản thu của nhà xuất bản
                            </Button>
                        )}
                    </Space>
                    {review ? (
                        <Passage group={group} answers={attempt.answers} review />
                    ) : (
                        attempt.mode === 'practice' && (
                            <Collapse
                                size="small"
                                style={{ marginBottom: 12 }}
                                items={[
                                    {
                                        key: 't',
                                        label: 'Xem lời nghe',
                                        children: <Passage group={group} answers={attempt.answers} review={false} />,
                                    },
                                ]}
                            />
                        )
                    )}
                </>
            )}
            {group.skill !== 'listen' && group.passage && (
                <Passage group={group} answers={attempt.answers} review={review} />
            )}
            {bank && (
                <ol className="paper-bank" type="A">
                    {first!.map((o, i) => (
                        <li key={i}>
                            <span className="kbd">{LETTERS[i]}</span> <ChineseLine parts={o} />
                        </li>
                    ))}
                </ol>
            )}
            {group.questions.map(q => (
                <Question
                    key={q.n}
                    q={q}
                    group={group}
                    bank={bank}
                    speak={!paper.audio}
                    attempt={attempt}
                    onAnswer={onAnswer}
                    onFlag={onFlag}
                />
            ))}
        </>
    );
}

// ---------- Màn hình bắt đầu, kết quả ----------

function Intro({ paper, onStart }: { paper: Paper; onStart: (mode: PaperMode) => void }) {
    const open = Object.values(paper.counts).reduce((a, b) => a + b, 0) - paper.graded;
    return (
        <div style={{ display: 'grid', gap: 16 }}>
            {paper.note && <Alert type="info" showIcon title={paper.note} />}
            <Row gutter={[16, 16]}>
                <Col xs={24} md={12}>
                    <Card title={`Thi thử · ${paper.minutes} phút`}>
                        <p style={{ marginTop: 0 }}>
                            Đồng hồ chạy liên tục kể cả khi rời trang, hết giờ tự nộp bài.
                            {paper.audio && ' Bản thu chỉ phát một lượt.'}
                        </p>
                        <Button type="primary" icon={<ClockCircleOutlined />} onClick={() => onStart('exam')}>
                            Bắt đầu thi
                        </Button>
                    </Card>
                </Col>
                <Col xs={24} md={12}>
                    <Card title="Luyện tập">
                        <p style={{ marginTop: 0 }}>
                            Không giới hạn thời gian, nghe lại thoải mái và xem được lời nghe khi cần.
                        </p>
                        <Button icon={<PlayCircleOutlined />} onClick={() => onStart('practice')}>
                            Bắt đầu luyện
                        </Button>
                    </Card>
                </Col>
            </Row>
            <p className="muted" style={{ margin: 0 }}>
                {paper.graded} câu chấm theo đáp án
                {open > 0 && `, ${open} câu viết hoặc nói có bài mẫu để tự đối chiếu`}. Kết quả là số câu đúng, không
                phải điểm thi chính thức.
            </p>
        </div>
    );
}

function Score({ paper, attempt, onRetake }: { paper: Paper; attempt: Attempt; onRetake: () => void }) {
    const result = gradePaper(paper, attempt.answers),
        pct = Math.round((result.correct / Math.max(1, result.total)) * 100);
    return (
        <Card style={{ marginBottom: 16 }}>
            <div className="exam-score">
                <div>
                    <div className="muted" style={{ fontSize: 13 }}>
                        {attempt.mode === 'exam' ? 'Kết quả thi thử' : 'Kết quả luyện tập'}
                    </div>
                    <div className="exam-score-value tabular">
                        {result.correct}
                        <span className="muted">/{result.total}</span>
                    </div>
                    <Space size={6} wrap>
                        <Tag color={pct >= 60 ? 'success' : 'warning'} bordered={false}>
                            Đúng {pct}%
                        </Tag>
                        <span className="muted" style={{ fontSize: 13 }}>
                            Làm trong {formatMinutes((attempt.submittedAt! - attempt.startedAt) / 1000)}
                        </span>
                    </Space>
                </div>
                <Button icon={<RedoOutlined />} onClick={onRetake}>
                    Làm lại đề
                </Button>
            </div>
            <Row gutter={[16, 12]} style={{ marginTop: 16 }}>
                {SKILLS.filter(s => result.skills[s]).map(s => {
                    const [ok, total] = result.skills[s]!;
                    return (
                        <Col key={s} xs={24} sm={8}>
                            <div className="exam-section">
                                <div className="exam-section-head">
                                    <b>{EXAM_SKILLS[s]}</b>
                                    <span className="tabular">
                                        {ok}/{total}
                                    </span>
                                </div>
                                <Progress percent={(ok / total) * 100} showInfo={false} strokeColor="#9a6a1d" />
                            </div>
                        </Col>
                    );
                })}
            </Row>
        </Card>
    );
}

// ---------- Trang làm đề ----------

export function PaperRunner({ paper, userId, onBack }: { paper: Paper; userId: number; onBack: () => void }) {
    const { modal, message } = App.useApp();
    const [state, setState] = useState<PaperState>(() => loadPaperState(userId, paper.id));
    const [now, setNow] = useState(() => Date.now());
    const [pinyin] = useState(() => loadPrefs().furigana);
    const player = useRef<HTMLAudioElement>(null),
        clipEnd = useRef<number | null>(null),
        top = useRef<HTMLDivElement>(null);
    const { attempt } = state;
    const review = Boolean(attempt?.submittedAt);
    const recording = recordingUrl(paper);

    // Mọi thay đổi được ghi ngay xuống máy: tải lại trang hoặc mất mạng vẫn làm tiếp được.
    useEffect(() => {
        savePaperState(userId, paper.id, state);
    }, [state, userId, paper.id]);
    useEffect(() => () => stop(), []);

    const change = useCallback(
        (fn: (a: Attempt) => Partial<Attempt>) =>
            setState(s =>
                s.attempt && !s.attempt.submittedAt ? { ...s, attempt: { ...s.attempt, ...fn(s.attempt) } } : s,
            ),
        [],
    );
    const submit = useCallback(() => {
        stop();
        player.current?.pause();
        setState(s => submitAttempt(paper, s));
        window.scrollTo({ top: 0 });
    }, [paper]);

    const deadline = review ? null : (attempt?.deadline ?? null),
        left = deadline === null ? null : deadline - now;
    useEffect(() => {
        if (deadline === null) return;
        const t = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(t);
    }, [deadline]);
    useEffect(() => {
        if (left !== null && left <= 0) {
            submit();
            message.info('Đã hết giờ, bài làm được nộp tự động.');
        }
    }, [left, submit, message]);

    const groups = useMemo(
        () =>
            SKILLS.map(skill => ({
                skill,
                cells: paper.groups.flatMap((g, i) =>
                    g.skill === skill ? g.questions.map(q => ({ q, group: i })) : [],
                ),
            })).filter(x => x.cells.length),
        [paper],
    );

    const begin = (mode: PaperMode) => {
        setNow(Date.now());
        setState(s => ({ ...s, attempt: newAttempt(paper, mode) }));
        window.scrollTo({ top: 0 });
    };
    const back = (
        <Button type="text" icon={<ArrowLeftOutlined />} onClick={onBack} style={{ paddingInline: 4, marginBottom: 8 }}>
            Danh sách đề
        </Button>
    );
    if (!attempt)
        return (
            <>
                {back}
                <h1 className="page-title" style={{ marginBottom: 16 }}>
                    {paper.title}
                </h1>
                <Intro paper={paper} onStart={begin} />
            </>
        );

    const index = Math.min(attempt.group, paper.groups.length - 1),
        group = paper.groups[index],
        all = paper.groups.flatMap(g => g.questions),
        answered = all.filter(q => attempt.answers[q.n]?.trim()).length;

    const go = (i: number, n?: number) => {
        stop();
        setState(s => (s.attempt ? { ...s, attempt: { ...s.attempt, group: i } } : s));
        // Chờ nhóm câu mới hiện ra rồi mới cuộn.
        setTimeout(() => {
            // Câu đầu nhóm: cuộn tới đầu nhóm để thấy cả đoạn văn hoặc bảng phương án chung.
            const inside = n && n !== paper.groups[i].questions[0].n,
                target = inside ? document.getElementById(`cau-${n}`) : top.current;
            target?.scrollIntoView({ block: 'start' });
        });
    };
    const ask = () => {
        const missing = all.filter(q => q.key && !attempt.answers[q.n]?.trim()).length;
        modal.confirm({
            title: missing ? `Còn ${missing} câu có chấm điểm chưa trả lời` : 'Nộp bài?',
            content: missing
                ? 'Câu chưa trả lời được tính là sai. Bạn vẫn muốn nộp bài?'
                : 'Sau khi nộp, bạn xem được đáp án và lời nghe.',
            okText: 'Nộp bài',
            cancelText: 'Làm tiếp',
            onOk: submit,
        });
    };
    const retake = () =>
        setState(s => ({
            ...s,
            attempt: null,
        }));
    const clip = ([from, to]: [number, number]) => {
        const el = player.current;
        if (!el) return;
        stop();
        clipEnd.current = to;
        el.currentTime = from;
        el.play().catch(() => message.error({ content: 'Chưa phát được bản thu. Thử lại sau.', key: 'audio' }));
    };

    return (
        <div className={pinyin ? undefined : 'hide-furigana'}>
            {back}
            <h1 className="page-title" style={{ marginBottom: 12 }}>
                {paper.title}
            </h1>
            {review && <Score paper={paper} attempt={attempt} onRetake={retake} />}
            {(recording || !review) && (
                <div className="exam-bar">
                    {recording ? (
                        <Recording
                            key={`${attempt.startedAt}-${review}`}
                            src={recording}
                            once={attempt.mode === 'exam' && !review}
                            attempt={attempt}
                            onProgress={(audioAt, audioDone) => change(() => ({ audioAt, audioDone }))}
                            player={player}
                            clipEnd={clipEnd}
                        />
                    ) : (
                        <span />
                    )}
                    {!review && (
                        <Space size={8} wrap>
                            <span className="muted tabular" style={{ fontSize: 13 }}>
                                Đã làm {answered}/{all.length}
                            </span>
                            {left !== null && (
                                <span
                                    className={`exam-clock tabular${left < 300_000 ? ' urgent' : ''}`}
                                    aria-label="Thời gian còn lại"
                                >
                                    <ClockCircleOutlined /> {clock(left)}
                                </span>
                            )}
                            <Button type="primary" icon={<SendOutlined />} onClick={ask}>
                                Nộp bài
                            </Button>
                        </Space>
                    )}
                </div>
            )}
            <Row gutter={[16, 16]}>
                <Col xs={24} lg={17} className="paper-group" ref={top}>
                    <Card title={`${EXAM_SKILLS[group.skill]} · ${range(group)}`}>
                        <Group
                            key={index}
                            group={group}
                            paper={paper}
                            attempt={attempt}
                            onAnswer={(n, v) => change(a => ({ answers: { ...a.answers, [n]: v } }))}
                            onFlag={n =>
                                change(a => ({
                                    flags: a.flags.includes(n) ? a.flags.filter(x => x !== n) : [...a.flags, n],
                                }))
                            }
                            onClip={clip}
                        />
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 20, gap: 8 }}>
                            <Button icon={<LeftOutlined />} disabled={index === 0} onClick={() => go(index - 1)}>
                                Trước
                            </Button>
                            {index + 1 < paper.groups.length ? (
                                <Button type="primary" ghost onClick={() => go(index + 1)}>
                                    Tiếp <RightOutlined />
                                </Button>
                            ) : (
                                !review && (
                                    <Button type="primary" icon={<SendOutlined />} onClick={ask}>
                                        Nộp bài
                                    </Button>
                                )
                            )}
                        </div>
                    </Card>
                </Col>
                <Col xs={24} lg={7}>
                    <Card size="small" title="Danh sách câu">
                        {groups.map(({ skill, cells }) => (
                            <div key={skill} style={{ marginBottom: 10 }}>
                                <div className="muted" style={{ fontSize: 12, marginBottom: 6 }}>
                                    {EXAM_SKILLS[skill]}
                                </div>
                                <div className="exam-grid">
                                    {cells.map(({ q, group: g }) => {
                                        const value = attempt.answers[q.n]?.trim(),
                                            ok = gradeAnswer(q, value),
                                            flagged = attempt.flags.includes(q.n);
                                        const mark = review
                                            ? ok === null
                                                ? ''
                                                : ok
                                                  ? ' good'
                                                  : ' bad'
                                            : value
                                              ? ' done'
                                              : '';
                                        const label = review
                                            ? ok === null
                                                ? ', tự đối chiếu'
                                                : ok
                                                  ? ', đúng'
                                                  : ', sai'
                                            : value
                                              ? ', đã trả lời'
                                              : '';
                                        return (
                                            <button
                                                key={q.n}
                                                type="button"
                                                className={`exam-cell${mark}${g === index ? ' current' : ''}${flagged ? ' flagged' : ''}`}
                                                onClick={() => go(g, q.n)}
                                                aria-label={`Câu ${q.n}${label}${flagged ? ', đã đánh dấu' : ''}`}
                                            >
                                                {q.n}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        ))}
                    </Card>
                </Col>
            </Row>
        </div>
    );
}
