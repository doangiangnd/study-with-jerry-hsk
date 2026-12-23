'use client';
import {
    ArrowDownOutlined,
    ArrowUpOutlined,
    BookOutlined,
    CheckSquareOutlined,
    ClockCircleOutlined,
    FireOutlined,
    FontSizeOutlined,
    FormOutlined,
    LeftOutlined,
    RightOutlined,
    SoundOutlined,
    StarOutlined,
    SwapOutlined,
    TagOutlined,
    ThunderboltOutlined,
    TrophyOutlined,
} from '@ant-design/icons';
import { type DayTotal, dayNumber, isoOfDay, localDay, percent, streak } from '@swj/shared';
import { Avatar, Button, Collapse, Empty, Segmented, Select, Skeleton, Tag, Tooltip } from 'antd';
import dayjs from 'dayjs';
import { useRouter, useSearchParams } from 'next/navigation';
import { type ReactNode, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { initials } from '@/components/AppShell';
import { DayChart } from '@/components/DayChart';
import { ErrorState, formatMinutes, formatNumber, Loading, PageHeader } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useCourse } from '@/lib/course';
import {
    MODE_LABEL,
    type Overview,
    type SessionLog,
    useDays,
    useFriends,
    useOverview,
    useSessions,
} from '@/lib/queries';

interface Totals {
    sessions: number;
    answers: number;
    correct: number;
    wrong: number;
    fresh: number;
    seconds: number;
    days: number;
}

const empty = (): Totals => ({ sessions: 0, answers: 0, correct: 0, wrong: 0, fresh: 0, seconds: 0, days: 0 });

/** Gộp số liệu theo ngày (lọc theo khóa). */
function byDay(days: DayTotal[], course: string) {
    const map = new Map<string, Totals>();
    for (const d of days) {
        if (course !== 'all' && d.course !== course) continue;
        const t = map.get(d.day) ?? { ...empty(), days: 1 };
        t.sessions += d.sessions;
        t.answers += d.answers;
        t.correct += d.correct;
        t.wrong += d.wrong;
        t.fresh += d.fresh;
        t.seconds += d.seconds;
        map.set(d.day, t);
    }
    return map;
}

/** Tổng của các ngày trong khoảng [from, to] (số ngày kể từ 1970). */
function sumRange(map: Map<string, Totals>, from: number, to: number) {
    const t = empty();
    for (const [day, v] of map) {
        const n = dayNumber(day);
        if (n < from || n > to) continue;
        t.sessions += v.sessions;
        t.answers += v.answers;
        t.correct += v.correct;
        t.wrong += v.wrong;
        t.fresh += v.fresh;
        t.seconds += v.seconds;
        t.days++;
    }
    return t;
}

const accuracy = (t: { correct: number; wrong: number }) =>
    t.correct + t.wrong ? Math.round((t.correct / (t.correct + t.wrong)) * 100) : null;

// ---------- Ô số liệu có so sánh kỳ trước ----------

function Kpi({
    icon,
    label,
    value,
    hint,
    now,
    before,
    color,
}: {
    icon: ReactNode;
    label: string;
    value: ReactNode;
    hint?: ReactNode;
    now?: number;
    before?: number;
    color?: string;
}) {
    let trend: ReactNode = null;
    if (now !== undefined && before !== undefined && (now || before)) {
        const diff = before ? Math.round(((now - before) / before) * 100) : 100;
        const up = now >= before;
        trend = (
            <Tooltip title="So với kỳ trước cùng độ dài">
                <span className={up ? 'kpi-trend up' : 'kpi-trend down'}>
                    {up ? <ArrowUpOutlined /> : <ArrowDownOutlined />} {Math.abs(diff)}%
                </span>
            </Tooltip>
        );
    }
    return (
        <div className="kpi">
            <div className="kpi-head">
                <span className="kpi-icon" style={{ color, background: color ? `${color}1a` : undefined }}>
                    {icon}
                </span>
                <span className="kpi-label">{label}</span>
            </div>
            <div className="kpi-value">
                {value}
                {trend}
            </div>
            {hint && <div className="kpi-hint">{hint}</div>}
        </div>
    );
}

// ---------- Lịch học dạng bảng màu ----------

const WEEKS = 52;
const LEVELS = [0, 1, 10, 30, 60];
const level = (n: number) => LEVELS.filter(l => n >= l).length - 1;

function Heatmap({
    map,
    selected,
    onSelect,
}: {
    map: Map<string, Totals>;
    selected: string | null;
    onSelect: (day: string) => void;
}) {
    const scroller = useRef<HTMLDivElement>(null);
    const today = localDay().number;
    // Cột cuối là tuần hiện tại; hàng là thứ Hai → Chủ nhật.
    const weekday = (new Date(isoOfDay(today) + 'T00:00:00Z').getUTCDay() + 6) % 7;
    const start = today - weekday - (WEEKS - 1) * 7;
    const columns = Array.from({ length: WEEKS }, (_, w) => Array.from({ length: 7 }, (_, d) => start + w * 7 + d));
    useEffect(() => {
        if (scroller.current) scroller.current.scrollLeft = scroller.current.scrollWidth;
    }, []);

    return (
        <div className="heatmap">
            <div className="heatmap-days" aria-hidden>
                <span />
                {['T2', '', 'T4', '', 'T6', '', 'CN'].map((d, i) => (
                    <span key={i}>{d}</span>
                ))}
            </div>
            <div className="heatmap-scroll" ref={scroller}>
                <div className="heatmap-grid" role="grid" aria-label={`Lịch học ${WEEKS} tuần gần nhất`}>
                    {columns.map((col, w) => {
                        const first = isoOfDay(col[0]);
                        const month = (c: number[]) => isoOfDay(c[0]).slice(5, 7);
                        // Cột đầu chỉ ghi tháng khi tháng đó còn ít nhất 3 cột, để nhãn không đè lên tháng sau.
                        const showMonth =
                            w === 0
                                ? columns.slice(0, 3).every(c => month(c) === month(col))
                                : month(col) !== month(columns[w - 1]);
                        return (
                            <div key={w} className="heatmap-col" role="row">
                                <span className="heatmap-month">
                                    {showMonth ? `Th${Number(first.slice(5, 7))}` : ''}
                                </span>
                                {col.map(n => {
                                    const iso = isoOfDay(n),
                                        t = map.get(iso),
                                        future = n > today;
                                    return (
                                        <Tooltip
                                            key={n}
                                            title={
                                                future ? null : (
                                                    <>
                                                        <b>{dayjs(iso).format('dddd, DD/MM/YYYY')}</b>
                                                        <br />
                                                        {t
                                                            ? `${t.answers} lượt · ${t.fresh} từ mới · ${formatMinutes(t.seconds)}`
                                                            : 'Không học'}
                                                    </>
                                                )
                                            }
                                        >
                                            <button
                                                type="button"
                                                role="gridcell"
                                                className={`heat l${future ? 'x' : level(t?.answers ?? 0)}${selected === iso ? ' on' : ''}${n === today ? ' today' : ''}`}
                                                disabled={future}
                                                aria-label={`${iso}: ${t?.answers ?? 0} lượt`}
                                                onClick={() => onSelect(iso)}
                                            />
                                        </Tooltip>
                                    );
                                })}
                            </div>
                        );
                    })}
                </div>
            </div>
            <div className="heatmap-legend">
                Ít
                {[0, 1, 2, 3, 4].map(l => (
                    <i key={l} className={`heat l${l}`} />
                ))}
                Nhiều
            </div>
        </div>
    );
}

// ---------- Tiến độ khóa ----------

const PROGRESS_LIMIT = 5;

function CourseProgressList({ courses }: { courses: Overview['courses'] }) {
    const [all, setAll] = useState(false);
    const started = courses
        .filter(c => c.known + c.weak > 0)
        .sort((a, b) => (b.known + b.weak) / b.wordCount - (a.known + a.weak) / a.wordCount);
    const idle = courses.length - started.length;
    if (!started.length)
        return (
            <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={courses.length > 1 ? 'Chưa học khóa nào.' : 'Chưa học khóa này.'}
            />
        );
    const shown = all ? started : started.slice(0, PROGRESS_LIMIT);
    return (
        <div className="course-progress">
            {shown.map(c => {
                const total = Math.max(1, c.wordCount),
                    rest = c.wordCount - c.known - c.weak;
                return (
                    <div key={c.slug} className="course-progress-item">
                        <div className="course-progress-head">
                            <b title={c.title}>{c.title}</b>
                            <span>{percent(c.known + c.weak, c.wordCount)}</span>
                        </div>
                        <div
                            className="stack-bar"
                            role="img"
                            aria-label={`${c.known} đã nhớ, ${c.weak} cần ôn, ${rest} chưa học`}
                        >
                            <i style={{ width: `${(c.known / total) * 100}%`, background: 'var(--brand)' }} />
                            <i style={{ width: `${(c.weak / total) * 100}%`, background: 'var(--amber)' }} />
                        </div>
                        <div className="course-progress-legend">
                            <span>
                                <i style={{ background: 'var(--brand)' }} />
                                {formatNumber(c.known)} đã nhớ
                            </span>
                            <span>
                                <i style={{ background: 'var(--amber)' }} />
                                {formatNumber(c.weak)} cần ôn
                            </span>
                            <span>
                                <i style={{ background: '#efe3c8' }} />
                                {formatNumber(rest)} chưa học
                            </span>
                        </div>
                    </div>
                );
            })}
            {(started.length > PROGRESS_LIMIT || idle > 0) && (
                <div className="course-progress-foot">
                    <span>{idle > 0 ? `${idle} khóa chưa bắt đầu` : ''}</span>
                    {started.length > PROGRESS_LIMIT && (
                        <Button type="link" size="small" onClick={() => setAll(v => !v)}>
                            {all ? 'Thu gọn' : `Xem cả ${started.length} khóa`}
                        </Button>
                    )}
                </div>
            )}
        </div>
    );
}

// ---------- Nhật ký một ngày ----------

const MODE_ICON: Record<string, ReactNode> = {
    card: <BookOutlined />,
    reverse: <SwapOutlined />,
    quiz: <CheckSquareOutlined />,
    listen: <SoundOutlined />,
    reading: <FontSizeOutlined />,
    cloze: <FormOutlined />,
    exam: <TrophyOutlined />,
    mark: <TagOutlined />,
    legacy: <BookOutlined />,
};

/** Các từ đã trả lời trong một lần học: xanh là nhớ, đỏ là chưa nhớ. */
function SessionWords({ session }: { session: SessionLog }) {
    const course = useCourse(session.course);
    if (course.loading) return <Skeleton active title={false} paragraph={{ rows: 2 }} />;
    if (!course.data) return <span className="muted">Chưa tải được danh sách từ.</span>;
    return (
        <div className="session-words">
            {session.answers.map(([id, result], i) => {
                const w = course.data!.byId.get(id);
                if (!w) return null;
                return (
                    <Tooltip key={i} title={w.meaning}>
                        <span
                            className={result === 1 ? 'word-chip good' : result === 0 ? 'word-chip bad' : 'word-chip'}
                            lang="zh-CN"
                        >
                            {w.term}
                        </span>
                    </Tooltip>
                );
            })}
        </div>
    );
}

function DayLog({
    day,
    userId,
    titles,
    studyDays,
    onDay,
}: {
    day: string;
    userId?: number;
    titles: Map<string, string>;
    studyDays: string[];
    onDay: (d: string) => void;
}) {
    const sessions = useSessions(day, userId);
    const prev = studyDays.find(d => d < day),
        next = [...studyDays].reverse().find(d => d > day);
    const t = useMemo(() => {
        const s = sessions.data ?? [];
        const correct = s.reduce((n, x) => n + x.answers.filter(a => a[1] === 1).length, 0);
        const wrong = s.reduce((n, x) => n + x.answers.filter(a => a[1] === 0).length, 0);
        return {
            count: s.length,
            answers: s.reduce((n, x) => n + x.answers.length, 0),
            correct,
            wrong,
            seconds: s.reduce((n, x) => n + x.seconds, 0),
        };
    }, [sessions.data]);

    return (
        <section className="panel">
            <header className="panel-head">
                <div>
                    <h2>Nhật ký học</h2>
                    <p>{dayjs(day).format('dddd, DD/MM/YYYY')}</p>
                </div>
                <div className="day-nav">
                    <Tooltip
                        title={prev ? `Ngày học trước (${dayjs(prev).format('DD/MM')})` : 'Không có ngày học trước'}
                    >
                        <Button
                            icon={<LeftOutlined />}
                            disabled={!prev}
                            onClick={() => prev && onDay(prev)}
                            aria-label="Ngày học trước"
                        />
                    </Tooltip>
                    <Button onClick={() => onDay(localDay().iso)} disabled={day === localDay().iso}>
                        Hôm nay
                    </Button>
                    <Tooltip title={next ? `Ngày học sau (${dayjs(next).format('DD/MM')})` : 'Không có ngày học sau'}>
                        <Button
                            icon={<RightOutlined />}
                            disabled={!next}
                            onClick={() => next && onDay(next)}
                            aria-label="Ngày học sau"
                        />
                    </Tooltip>
                </div>
            </header>
            <div className="panel-body">
                {sessions.error ? (
                    <ErrorState error={sessions.error} onRetry={() => void sessions.refetch()} />
                ) : sessions.isPending ? (
                    <Skeleton active paragraph={{ rows: 3 }} />
                ) : !sessions.data.length ? (
                    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Ngày này chưa có lần học nào." />
                ) : (
                    <>
                        <div className="day-summary">
                            <span>
                                <b>{t.count}</b> lần học
                            </span>
                            <span>
                                <b>{t.answers}</b> lượt
                            </span>
                            <span>
                                <b style={{ color: '#6b7d2e' }}>{t.correct}</b> nhớ
                            </span>
                            <span>
                                <b style={{ color: 'var(--accent)' }}>{t.wrong}</b> chưa nhớ
                            </span>
                            <span>
                                <b>{formatMinutes(t.seconds)}</b>
                            </span>
                        </div>
                        <Collapse
                            className="timeline"
                            bordered={false}
                            expandIconPosition="end"
                            items={sessions.data.map(s => {
                                const ok = s.answers.filter(a => a[1] === 1).length,
                                    bad = s.answers.filter(a => a[1] === 0).length;
                                const acc = ok + bad ? Math.round((ok / (ok + bad)) * 100) : null;
                                return {
                                    key: s.id,
                                    label: (
                                        <div className="timeline-item">
                                            <span className="timeline-time">{dayjs(s.startedAt).format('HH:mm')}</span>
                                            <span className="timeline-icon">
                                                {MODE_ICON[s.mode] ?? <BookOutlined />}
                                            </span>
                                            <div className="timeline-text">
                                                <div className="timeline-title">{s.label || MODE_LABEL[s.mode]}</div>
                                                <div className="timeline-sub">
                                                    {MODE_LABEL[s.mode] ?? s.mode} · {titles.get(s.course) ?? s.course}{' '}
                                                    · {formatMinutes(s.seconds)}
                                                </div>
                                            </div>
                                            <div className="timeline-score">
                                                <span>
                                                    <b>{ok}</b>/{ok + bad}
                                                </span>
                                                {acc !== null && (
                                                    <div className="mini-bar" aria-label={`${acc}% nhớ`}>
                                                        <i
                                                            style={{
                                                                width: `${acc}%`,
                                                                background:
                                                                    acc >= 80
                                                                        ? '#6b7d2e'
                                                                        : acc >= 50
                                                                          ? 'var(--amber)'
                                                                          : 'var(--accent)',
                                                            }}
                                                        />
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    ),
                                    children: <SessionWords session={s} />,
                                };
                            })}
                        />
                    </>
                )}
            </div>
        </section>
    );
}

// ---------- Trang ----------

const PERIODS = [
    { value: 7, label: '7 ngày' },
    { value: 30, label: '30 ngày' },
    { value: 90, label: '90 ngày' },
];

function ResultsPage() {
    const { me } = useAuth(),
        params = useSearchParams(),
        router = useRouter();
    const raw = Number(params.get('user'));
    const userId = Number.isInteger(raw) && raw > 0 && raw !== me?.id ? raw : undefined;
    const overview = useOverview(userId),
        days = useDays(userId),
        friends = useFriends();
    const [course, setCourse] = useState('all'),
        [period, setPeriod] = useState(30),
        [selected, setSelected] = useState(localDay().iso);

    const map = useMemo(() => byDay(days.data ?? [], course), [days.data, course]);
    const studyDays = useMemo(() => [...map.keys()].sort().reverse(), [map]);
    const today = localDay().number;
    const now = useMemo(() => sumRange(map, today - period + 1, today), [map, today, period]);
    const before = useMemo(() => sumRange(map, today - 2 * period + 1, today - period), [map, today, period]);
    const run = useMemo(() => streak(studyDays), [studyDays]);
    const titles = useMemo(() => new Map((overview.data?.courses ?? []).map(c => [c.slug, c.title])), [overview.data]);

    if (overview.error) return <ErrorState error={overview.error} onRetry={() => void overview.refetch()} />;
    if (overview.isPending || days.isPending) return <Loading rows={10} />;
    const person = overview.data.user;
    const courses = overview.data.courses.filter(c => course === 'all' || c.slug === course);
    const known = courses.reduce((n, c) => n + c.known, 0),
        weak = courses.reduce((n, c) => n + c.weak, 0);
    const acc = accuracy(now),
        accBefore = accuracy(before);
    const chartDays = (days.data ?? []).filter(d => course === 'all' || d.course === course);
    const friendList = friends.data?.friends ?? [];

    return (
        <div className="results-page">
            <PageHeader
                eyebrow="Thống kê"
                title={userId ? `Kết quả của ${person.displayName}` : 'Kết quả học'}
                description="Số liệu tổng hợp từ mọi thiết bị, tính theo ngày trên máy của người học."
            />

            <div className="results-filters">
                {friendList.length > 0 && (
                    <Select
                        className="results-person"
                        value={userId ?? 0}
                        onChange={v => router.replace(v ? `/ket-qua/?user=${v}` : '/ket-qua/')}
                        options={[
                            { value: 0, label: 'Của tôi', name: me?.displayName ?? '' },
                            ...friendList.map(f => ({ value: f.id, label: f.displayName, name: f.displayName })),
                        ]}
                        optionRender={o => (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                                <Avatar
                                    size={20}
                                    style={{ background: '#f5ead2', color: 'var(--brand)', fontSize: 11 }}
                                >
                                    {initials(String(o.data.name))}
                                </Avatar>
                                {o.label}
                            </span>
                        )}
                        aria-label="Xem kết quả của"
                    />
                )}
                <Select
                    className="results-course"
                    value={course}
                    onChange={setCourse}
                    showSearch={{ optionFilterProp: 'label' }}
                    popupMatchSelectWidth={false}
                    options={[
                        { value: 'all', label: `Mọi khóa (${overview.data.courses.length})` },
                        ...overview.data.courses.map(c => ({ value: c.slug, label: c.title })),
                    ]}
                    aria-label="Lọc theo khóa học"
                />
                <Segmented<number> className="results-period" value={period} onChange={setPeriod} options={PERIODS} />
            </div>

            <div className="kpi-grid">
                <Kpi
                    icon={<StarOutlined />}
                    color="#9a6a1d"
                    label="Từ đã nhớ"
                    value={formatNumber(known)}
                    hint={`${formatNumber(weak)} từ cần ôn · tổng tích lũy`}
                />
                <Kpi
                    icon={<ThunderboltOutlined />}
                    color="#34507a"
                    label="Lượt trả lời"
                    value={formatNumber(now.answers)}
                    now={now.answers}
                    before={before.answers}
                    hint={`${formatNumber(now.fresh)} từ mới · ${now.days} ngày học`}
                />
                <Kpi
                    icon={<CheckSquareOutlined />}
                    color="#6b7d2e"
                    label="Tỉ lệ nhớ"
                    value={acc === null ? '—' : `${acc}%`}
                    now={acc ?? undefined}
                    before={accBefore ?? undefined}
                    hint={`${formatNumber(now.correct)} nhớ · ${formatNumber(now.wrong)} chưa nhớ`}
                />
                <Kpi
                    icon={<ClockCircleOutlined />}
                    color="#8f4515"
                    label="Thời gian học"
                    value={formatMinutes(now.seconds)}
                    now={now.seconds}
                    before={before.seconds}
                    hint={
                        now.days
                            ? `Trung bình ${formatMinutes(now.seconds / now.days)} mỗi ngày học`
                            : 'Chưa học trong kỳ này'
                    }
                />
                <Kpi
                    icon={<FireOutlined />}
                    color="#c4472f"
                    label="Chuỗi ngày học"
                    value={`${run.current} ngày`}
                    hint={`Dài nhất ${run.best} ngày · ${studyDays.length} ngày đã học`}
                />
            </div>

            <div className="results-main">
                <section className="panel">
                    <header className="panel-head">
                        <div>
                            <h2>Hoạt động {period} ngày</h2>
                            <p>Nhấn một cột để xem nhật ký ngày đó.</p>
                        </div>
                    </header>
                    <div className="panel-body">
                        <DayChart days={chartDays} span={period} selected={selected} onSelect={setSelected} />
                    </div>
                </section>
                <section className="panel">
                    <header className="panel-head">
                        <div>
                            <h2>Tiến độ khóa học</h2>
                            <p>Phần đã học trên toàn bộ từ của khóa.</p>
                        </div>
                    </header>
                    <div className="panel-body">
                        <CourseProgressList courses={courses} />
                    </div>
                </section>
            </div>

            <section className="panel">
                <header className="panel-head">
                    <div>
                        <h2>Lịch học 12 tháng qua</h2>
                        <p>Mỗi ô là một ngày; màu càng đậm là học càng nhiều.</p>
                    </div>
                    <Tag bordered={false} color={run.current ? 'volcano' : 'default'} icon={<FireOutlined />}>
                        {run.current ? `Đang giữ chuỗi ${run.current} ngày` : 'Học hôm nay để bắt đầu chuỗi'}
                    </Tag>
                </header>
                <div className="panel-body">
                    <Heatmap map={map} selected={selected} onSelect={setSelected} />
                </div>
            </section>

            <DayLog day={selected} userId={userId} titles={titles} studyDays={studyDays} onDay={setSelected} />
        </div>
    );
}

export default function Page() {
    return (
        <Suspense fallback={<Loading rows={10} />}>
            <ResultsPage />
        </Suspense>
    );
}
