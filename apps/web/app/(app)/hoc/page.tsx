'use client';
import {
    BookOutlined,
    CalendarOutlined,
    CheckCircleOutlined,
    CloudOutlined,
    CloudSyncOutlined,
    DisconnectOutlined,
    FlagOutlined,
    PlayCircleOutlined,
    ReadOutlined,
    ScheduleOutlined,
    SearchOutlined,
    ThunderboltOutlined,
} from '@ant-design/icons';
import { dueWords, isoOfDay, LIMITS, localDay, nextBatch, nextDue, percent } from '@swj/shared';
import {
    App,
    Button,
    Card,
    Col,
    Empty,
    Input,
    InputNumber,
    Pagination,
    Progress,
    Radio,
    Result,
    Row,
    Segmented,
    Select,
    Space,
    Steps,
    Switch,
    Tabs,
    Tag,
    Tooltip,
} from 'antd';
import dayjs from 'dayjs';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { ExamTab } from '@/components/ExamTab';
import { ErrorState, formatNumber, Loading, PageHeader, StatTile } from '@/components/ui';
import { WordRow } from '@/components/WordView';
import { useAuth } from '@/lib/auth';
import { type CourseData, summarize, useCourse, useProgress } from '@/lib/course';
import type { CourseProgress } from '@/lib/progress';
import { loadPrefs, savePrefs } from '@/lib/storage';
import { fitsMode, isConfusing, MODES, saveStudy, shuffle, type StudyRequest } from '@/lib/study';
import { markWord } from '@/lib/study-log';
import { searchKey } from '@swj/shared';

type Summary = ReturnType<typeof summarize>;
type Start = (req: Omit<StudyRequest, 'course'>) => void;

const TABS = ['lo-trinh', 'bai-hoc', 'tra-tu', 'on-tap', 'thi-thu'] as const;
type TabKey = (typeof TABS)[number];

function SyncBadge({ store }: { store: CourseProgress }) {
    const map = {
        idle: { icon: <CloudOutlined />, text: 'Chưa đồng bộ', color: 'default' },
        syncing: { icon: <CloudSyncOutlined spin />, text: 'Đang đồng bộ', color: 'processing' },
        ok: { icon: <CloudOutlined />, text: 'Đã lưu lên máy chủ', color: 'success' },
        offline: { icon: <DisconnectOutlined />, text: 'Chưa gửi được, đã lưu trên máy', color: 'warning' },
    } as const;
    const s = map[store.state];
    return (
        <Tooltip title="Tiến độ được lưu ngay trên máy và tự gửi lên máy chủ.">
            <Tag
                icon={s.icon}
                color={s.color}
                style={{ paddingBlock: 4, cursor: 'pointer' }}
                onClick={() => void store.sync(true)}
            >
                {s.text}
            </Tag>
        </Tooltip>
    );
}

// ---------- Lộ trình ----------

function PlanTab({
    course,
    store,
    sum,
    start,
}: {
    course: CourseData;
    store: CourseProgress;
    sum: Summary;
    start: Start;
}) {
    const v = sum.plan,
        today = sum.today;
    const isLearned = (id: number) => store.get(id).status !== 0,
        isWeak = (id: number) => store.get(id).status === 2;
    const batch = nextBatch(v, course.order, isLearned, isWeak);
    const due = dueWords(store.words, today).filter(id => course.byId.has(id));
    const upcoming = nextDue(store.words, today);
    // Từ đã học dùng được cho từng dạng đề; chưa học từ nào thì không mở luyện đề.
    const learned = course.order.filter(isLearned);
    const exam = {
        reading: learned.filter(id => fitsMode('reading', course.byId.get(id))),
        cloze: learned.filter(id => fitsMode('cloze', course.byId.get(id))),
    };
    const reviewedCount = v.plan.reviewed.length;
    const step = v.phase === 'review' ? 7 : Math.min(v.day, 7) - 1;

    const learnLabel = `Tuần ${v.plan.number} · ngày ${Math.min(v.day, 7)} · từ mới`;
    let action: React.ReactNode;
    if (v.phase === 'learn') {
        action = batch.length ? (
            <Button
                type="primary"
                size="large"
                icon={<PlayCircleOutlined />}
                onClick={() => start({ mode: 'card', kind: 'new', ids: batch, label: learnLabel })}
            >
                Học {batch.length} từ mới
            </Button>
        ) : (
            <Result
                status="success"
                title="Đủ 30 từ mới hôm nay"
                subTitle="Ngày mai lộ trình mở tiếp 30 từ. Bạn có thể ôn lại các từ đã học bên dưới."
                style={{ padding: 12 }}
            />
        );
    } else if (v.phase === 'review') {
        action = (
            <Button
                type="primary"
                size="large"
                icon={<FlagOutlined />}
                onClick={() =>
                    start({
                        mode: 'card',
                        kind: 'week',
                        ids: batch,
                        cycle: v.plan.number,
                        label: `Tổng ôn tuần ${v.plan.number}`,
                    })
                }
                disabled={!batch.length}
            >
                Tổng ôn tuần {v.plan.number} ({reviewedCount}/{v.members.length})
            </Button>
        );
    } else if (v.phase === 'rest') {
        action = (
            <Result
                status="success"
                title={`Đã xong tuần ${v.plan.number}`}
                subTitle="Hôm nay nghỉ ngơi hoặc ôn tự do. Ngày mai bắt đầu tuần mới."
                style={{ padding: 12 }}
            />
        );
    } else {
        action = (
            <Result
                status="success"
                title="Bạn đã học hết khóa"
                subTitle="Tiếp tục ôn theo lịch để giữ trí nhớ lâu dài."
                style={{ padding: 12 }}
            />
        );
    }

    return (
        <Row gutter={[16, 16]}>
            <Col xs={24} lg={15}>
                <Card
                    title={
                        <span>
                            <CalendarOutlined /> Lộ trình tuần {v.plan.number}
                        </span>
                    }
                    extra={
                        v.plan.start !== null && (
                            <span className="muted">Bắt đầu {dayjs(isoOfDay(v.plan.start)).format('DD/MM')}</span>
                        )
                    }
                >
                    <Steps
                        size="small"
                        current={step}
                        responsive={false}
                        items={[...Array.from({ length: 7 }, (_, i) => ({ title: `N${i + 1}` })), { title: 'Ôn' }]}
                        style={{ marginBottom: 20, overflowX: 'auto' }}
                    />
                    <Row gutter={[12, 12]} style={{ marginBottom: 20 }}>
                        <Col xs={12} sm={8}>
                            <StatTile label="Từ mới hôm nay" value={`${v.today}/${LIMITS.dailyGoal}`} />
                        </Col>
                        <Col xs={12} sm={8}>
                            <StatTile label="Từ trong tuần" value={v.members.length} />
                        </Col>
                        <Col xs={24} sm={8}>
                            <StatTile label="Còn lại trong khóa" value={formatNumber(v.left)} />
                        </Col>
                    </Row>
                    {v.phase === 'learn' && (
                        <Progress
                            percent={(v.today / LIMITS.dailyGoal) * 100}
                            showInfo={false}
                            strokeColor="#c4621f"
                            style={{ marginBottom: 16 }}
                        />
                    )}
                    <div>{action}</div>
                    <p className="muted" style={{ fontSize: 13, marginTop: 16, marginBottom: 0 }}>
                        Mỗi ngày học 30 từ mới, chia thành các lượt 10 từ. Hết 7 ngày, ngày thứ 8 tổng ôn toàn bộ từ của
                        tuần (từ đang yếu ôn trước) rồi sang tuần mới.
                    </p>
                </Card>
            </Col>
            <Col xs={24} lg={9}>
                <Card
                    title={
                        <span>
                            <ScheduleOutlined /> Lịch ôn hôm nay
                        </span>
                    }
                    style={{ height: '100%' }}
                >
                    <div className="stat-tile" style={{ border: 0, padding: 0 }}>
                        <span className="value">
                            {due.length}{' '}
                            <span className="muted" style={{ fontSize: 16 }}>
                                từ đến hạn
                            </span>
                        </span>
                        <span className="hint">
                            {upcoming
                                ? `Đợt ôn tiếp theo: ${dayjs(isoOfDay(upcoming)).format('DD/MM')}`
                                : 'Chưa có từ nào trong lịch ôn.'}
                        </span>
                    </div>
                    <Space direction="vertical" style={{ width: '100%', marginTop: 16 }}>
                        <Button
                            block
                            type={due.length ? 'primary' : 'default'}
                            disabled={!due.length}
                            icon={<ThunderboltOutlined />}
                            onClick={() =>
                                start({ mode: 'card', kind: 'review', ids: due.slice(0, 30), label: 'Ôn theo lịch' })
                            }
                        >
                            Ôn {Math.min(due.length, 30)} từ đến hạn
                        </Button>
                        <Button
                            block
                            disabled={!sum.weak}
                            onClick={() =>
                                start({
                                    mode: 'quiz',
                                    kind: 'review',
                                    ids: shuffle(course.order.filter(isWeak)).slice(0, 20),
                                    label: 'Ôn từ cần ôn',
                                })
                            }
                        >
                            Luyện {Math.min(sum.weak, 20)} từ cần ôn
                        </Button>
                    </Space>
                    <div className="muted" style={{ fontSize: 13, margin: '16px 0 8px' }}>
                        Luyện dạng đề HSK với từ đã học
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                        {(['reading', 'cloze'] as const).map(mode => {
                            const ids = exam[mode];
                            return (
                                <Button
                                    key={mode}
                                    disabled={!ids.length}
                                    onClick={() =>
                                        start({
                                            mode,
                                            kind: 'review',
                                            ids: shuffle(ids).slice(0, 20),
                                            label: 'Luyện dạng đề HSK',
                                        })
                                    }
                                >
                                    {mode === 'reading' ? 'Chọn pinyin' : 'Điền từ'}
                                </Button>
                            );
                        })}
                    </div>
                    <p className="muted" style={{ fontSize: 13, marginTop: 16, marginBottom: 0 }}>
                        Nhớ đúng khi đến hạn thì giãn lịch 1 → 3 → 7 → 14 → 30 ngày; quên thì ôn lại ngày mai.
                    </p>
                </Card>
            </Col>
        </Row>
    );
}

// ---------- Bài học ----------

function LessonsTab({
    course,
    sum,
    openLesson,
    start,
}: {
    course: CourseData;
    sum: Summary;
    openLesson: (code: string) => void;
    start: Start;
}) {
    return (
        <Row gutter={[14, 14]}>
            {course.detail.lessons.map((l, i) => {
                const learned = sum.learnedByLesson.get(l.code) ?? 0;
                const ids = course.words.filter(w => w.lesson === l.code).map(w => w.id);
                return (
                    <Col key={l.code} xs={24} sm={12} xl={8}>
                        <Card
                            size="small"
                            style={{ height: '100%' }}
                            styles={{ body: { display: 'flex', flexDirection: 'column', gap: 10, height: '100%' } }}
                        >
                            <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                                <span
                                    style={{
                                        flex: 'none',
                                        width: 40,
                                        height: 40,
                                        borderRadius: 10,
                                        display: 'grid',
                                        placeItems: 'center',
                                        background: i % 3 === 0 ? '#f5ead2' : i % 3 === 1 ? '#f8e4d4' : '#eae7f3',
                                        fontWeight: 700,
                                        color: 'var(--brand-dark)',
                                    }}
                                >
                                    {l.code}
                                </span>
                                <div style={{ minWidth: 0 }}>
                                    <b style={{ display: 'block' }}>{l.title}</b>
                                    <span className="muted" style={{ fontSize: 13 }}>
                                        {learned}/{l.wordCount} từ đã học
                                    </span>
                                </div>
                            </div>
                            <Progress
                                percent={(learned / Math.max(1, l.wordCount)) * 100}
                                showInfo={false}
                                size="small"
                            />
                            <Space style={{ marginTop: 'auto' }} wrap>
                                <Button size="small" icon={<ReadOutlined />} onClick={() => openLesson(l.code)}>
                                    Xem từ
                                </Button>
                                <Button
                                    size="small"
                                    type="primary"
                                    ghost
                                    icon={<PlayCircleOutlined />}
                                    onClick={() =>
                                        start({
                                            mode: 'card',
                                            kind: 'review',
                                            ids: shuffle(ids).slice(0, 20),
                                            label: `Bài ${l.code}: ${l.title}`,
                                        })
                                    }
                                >
                                    Ôn 20 từ
                                </Button>
                            </Space>
                        </Card>
                    </Col>
                );
            })}
        </Row>
    );
}

// ---------- Tra từ ----------

type Filter = 'all' | 'new' | 'known' | 'weak' | 'saved';

function DictionaryTab({
    course,
    store,
    lesson,
    setLesson,
}: {
    course: CourseData;
    store: CourseProgress;
    lesson: string | null;
    setLesson: (v: string | null) => void;
}) {
    const { me } = useAuth(),
        { message } = App.useApp();
    const [query, setQuery] = useState(''),
        [filter, setFilter] = useState<Filter>('all'),
        [page, setPage] = useState(1),
        [open, setOpen] = useState<Set<number>>(new Set());
    const [furigana, setFurigana] = useState(true);
    const deferred = useDeferredValue(query);
    useEffect(() => setFurigana(loadPrefs().furigana), []);
    useEffect(() => setPage(1), [deferred, filter, lesson]);

    const results = useMemo(() => {
        const q = searchKey(deferred.trim());
        return course.words.filter(w => {
            if (lesson && w.lesson !== lesson) return false;
            const s = store.get(w.id);
            if (filter === 'new' && s.status !== 0) return false;
            if (filter === 'known' && s.status !== 1) return false;
            if (filter === 'weak' && s.status !== 2) return false;
            if (filter === 'saved' && !s.saved) return false;
            return !q || course.keys.get(w.id)!.includes(q);
        });
        // store.version: đổi trạng thái thì lọc lại.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [course, deferred, filter, lesson, store, store.version]);
    const PAGE = 20,
        shown = results.slice((page - 1) * PAGE, page * PAGE);

    const mark = (id: number, remembered: boolean) => {
        const fresh = store.get(id).status === 0;
        store.mark(id, remembered, 'mark');
        if (me) markWord(me.id, course.detail.slug, id, remembered ? 1 : 0, fresh);
    };

    return (
        <div className={furigana ? undefined : 'hide-furigana'}>
            <div
                className="surface"
                style={{
                    padding: 14,
                    marginBottom: 14,
                    display: 'grid',
                    gridTemplateColumns: 'minmax(0, 1fr)',
                    gap: 12,
                }}
            >
                <Input
                    size="large"
                    allowClear
                    prefix={<SearchOutlined />}
                    placeholder="Tìm theo chữ Hán, pinyin, nghĩa (không cần dấu)…"
                    value={query}
                    onChange={e => setQuery(e.target.value)}
                    lang="zh-CN"
                    maxLength={80}
                />
                <div
                    style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: 10,
                        alignItems: 'center',
                        justifyContent: 'space-between',
                    }}
                >
                    <Space wrap>
                        <Select
                            style={{ minWidth: 220 }}
                            value={lesson ?? ''}
                            onChange={v => setLesson(v || null)}
                            options={[
                                { value: '', label: 'Tất cả bài' },
                                ...course.detail.lessons.map(l => ({ value: l.code, label: `${l.code}. ${l.title}` })),
                            ]}
                            popupMatchSelectWidth={false}
                            showSearch={{ optionFilterProp: 'label' }}
                        />
                        <div style={{ maxWidth: '100%', overflowX: 'auto' }}>
                            <Segmented<Filter>
                                value={filter}
                                onChange={setFilter}
                                options={[
                                    { value: 'all', label: 'Tất cả' },
                                    { value: 'new', label: 'Chưa học' },
                                    { value: 'known', label: 'Đã nhớ' },
                                    { value: 'weak', label: 'Cần ôn' },
                                    { value: 'saved', label: 'Sổ từ' },
                                ]}
                            />
                        </div>
                    </Space>
                    <Space>
                        <span className="muted" style={{ fontSize: 13 }}>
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
            </div>
            <div className="muted" style={{ fontSize: 13, margin: '0 4px 8px' }}>
                {formatNumber(results.length)} mục từ
            </div>
            {shown.length ? (
                <div className="surface">
                    {shown.map(w => (
                        <WordRow
                            key={w.id}
                            course={course.detail.slug}
                            word={w}
                            state={store.get(w.id)}
                            lesson={course.lessonTitle.get(w.lesson)}
                            open={open.has(w.id)}
                            onToggle={() =>
                                setOpen(s => {
                                    const n = new Set(s);
                                    if (!n.delete(w.id)) n.add(w.id);
                                    return n;
                                })
                            }
                            onMark={r => mark(w.id, r)}
                            onSave={() =>
                                message.success(store.toggleSaved(w.id) ? 'Đã lưu vào sổ từ.' : 'Đã bỏ khỏi sổ từ.')
                            }
                        />
                    ))}
                </div>
            ) : (
                <div className="surface" style={{ padding: 32 }}>
                    <Empty
                        description={
                            filter === 'saved'
                                ? 'Sổ từ đang trống. Nhấn biểu tượng sách ở mỗi từ để lưu.'
                                : 'Chưa tìm thấy từ phù hợp.'
                        }
                    />
                </div>
            )}
            {results.length > PAGE && (
                <Pagination
                    style={{ marginTop: 16, justifyContent: 'center' }}
                    current={page}
                    pageSize={PAGE}
                    total={results.length}
                    showSizeChanger={false}
                    onChange={p => {
                        setPage(p);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                />
            )}
        </div>
    );
}

// ---------- Ôn tập tự chọn ----------

type Source = 'due' | 'weak' | 'saved' | 'learned' | 'confusing' | 'lesson' | 'all';

function ReviewTab({ course, store, start }: { course: CourseData; store: CourseProgress; start: Start }) {
    const [source, setSource] = useState<Source>('due'),
        [mode, setMode] = useState<StudyRequest['mode']>('card'),
        [size, setSize] = useState(20),
        [lesson, setLesson] = useState(course.detail.lessons[0]?.code ?? '');
    const today = localDay().number;
    const pools: Record<Source, number[]> = useMemo(
        () => ({
            due: dueWords(store.words, today).filter(id => course.byId.has(id)),
            weak: course.order.filter(id => store.get(id).status === 2),
            saved: course.order.filter(id => store.get(id).saved),
            learned: course.order.filter(id => store.get(id).status !== 0),
            confusing: course.order.filter(id => isConfusing(course.byId.get(id)!)),
            lesson: course.words.filter(w => w.lesson === lesson).map(w => w.id),
            all: course.order,
            // eslint-disable-next-line react-hooks/exhaustive-deps
        }),
        [course, store, store.version, today, lesson],
    );
    // Chỉ giữ từ dùng được cho cách ôn đang chọn (nghe cần âm thanh, điền từ cần câu ví dụ...).
    const fitting = useMemo(() => new Set(course.words.filter(w => fitsMode(mode, w)).map(w => w.id)), [course, mode]);
    const usable = (s: Source) => pools[s].filter(id => fitting.has(id));
    const pool = usable(source);
    const labels: Record<Source, string> = {
        due: 'Đến hạn ôn',
        weak: 'Từ cần ôn',
        saved: 'Sổ từ',
        learned: 'Từ đã học',
        confusing: 'Từ dễ nhầm',
        lesson: 'Theo bài',
        all: 'Ngẫu nhiên cả khóa',
    };
    const modes = MODES.filter(m => m.value !== 'listen' || course.hasWordAudio);

    return (
        <Row gutter={[16, 16]}>
            <Col xs={24} lg={14}>
                <Card title="1. Chọn nhóm từ">
                    <Radio.Group
                        value={source}
                        onChange={e => setSource(e.target.value)}
                        style={{ display: 'grid', gap: 10 }}
                    >
                        {(Object.keys(labels) as Source[])
                            .filter(s => s !== 'confusing' || pools.confusing.length > 0)
                            .map(s => (
                                <Radio key={s} value={s}>
                                    {labels[s]} <span className="muted">({formatNumber(usable(s).length)})</span>
                                </Radio>
                            ))}
                    </Radio.Group>
                    {source === 'lesson' && (
                        <Select
                            style={{ width: '100%', marginTop: 12 }}
                            value={lesson}
                            onChange={setLesson}
                            options={course.detail.lessons.map(l => ({
                                value: l.code,
                                label: `${l.code}. ${l.title}`,
                            }))}
                            showSearch={{ optionFilterProp: 'label' }}
                        />
                    )}
                </Card>
            </Col>
            <Col xs={24} lg={10}>
                <Card title="2. Cách ôn">
                    <Radio.Group
                        value={mode}
                        onChange={e => setMode(e.target.value)}
                        style={{ display: 'grid', gap: 10 }}
                    >
                        {modes.map(m => (
                            <Radio key={m.value} value={m.value}>
                                <b>{m.title}</b>
                                <div className="muted" style={{ fontSize: 13 }}>
                                    {m.text}
                                </div>
                            </Radio>
                        ))}
                    </Radio.Group>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 18 }}>
                        <span>Số từ</span>
                        <InputNumber
                            min={5}
                            max={LIMITS.answersPerSession}
                            step={5}
                            value={size}
                            onChange={v => setSize(v ?? 20)}
                        />
                    </div>
                    <Button
                        type="primary"
                        size="large"
                        block
                        style={{ marginTop: 18 }}
                        icon={<PlayCircleOutlined />}
                        disabled={!pool.length}
                        onClick={() =>
                            start({
                                mode,
                                kind: 'review',
                                ids: (source === 'due' ? pool : shuffle(pool)).slice(0, size),
                                label: source === 'lesson' ? `Bài ${lesson}` : labels[source],
                            })
                        }
                    >
                        {pool.length ? `Bắt đầu ${Math.min(size, pool.length)} từ` : 'Nhóm này chưa có từ'}
                    </Button>
                </Card>
            </Col>
        </Row>
    );
}

// ---------- Trang ----------

function CoursePage() {
    const params = useSearchParams(),
        router = useRouter(),
        { message } = App.useApp();
    const slug = params.get('course');
    const tab = (TABS as readonly string[]).includes(params.get('tab') ?? '')
        ? (params.get('tab') as TabKey)
        : 'lo-trinh';
    const course = useCourse(slug),
        store = useProgress(slug);
    const [lesson, setLesson] = useState<string | null>(null);

    const setTab = (t: string) => router.replace(`/hoc/?course=${slug}&tab=${t}`, { scroll: false });
    const start: Start = req => {
        if (!slug || !req.ids.length) return;
        if (!saveStudy({ ...req, course: slug })) {
            message.error('Trình duyệt đang chặn lưu dữ liệu tạm. Hãy tắt chế độ riêng tư rồi thử lại.');
            return;
        }
        router.push('/on-tap/');
    };

    if (!slug)
        return (
            <Result
                status="404"
                title="Chưa chọn khóa học"
                extra={
                    <Link href="/khoa-hoc/">
                        <Button type="primary">Xem các khóa học</Button>
                    </Link>
                }
            />
        );
    if (course.error) return <ErrorState error={course.error} onRetry={() => void course.retry()} />;
    if (course.loading || !course.data || !store) return <Loading rows={10} />;
    const data = course.data,
        sum = summarize(data, store);

    return (
        <>
            <PageHeader
                eyebrow={
                    <span>
                        {data.detail.level} · {formatNumber(data.detail.wordCount)} từ
                    </span>
                }
                title={data.detail.title}
                description={data.detail.description}
                extra={<SyncBadge store={store} />}
            />
            <Row gutter={[12, 12]} style={{ marginBottom: 18 }}>
                <Col xs={12} md={6}>
                    <StatTile
                        icon={<CheckCircleOutlined />}
                        color="#6b7d2e"
                        label="Đã nhớ"
                        value={formatNumber(sum.known)}
                        hint={percent(sum.known, sum.total)}
                    />
                </Col>
                <Col xs={12} md={6}>
                    <StatTile
                        icon={<ThunderboltOutlined />}
                        color="#c4621f"
                        label="Cần ôn"
                        value={formatNumber(sum.weak)}
                    />
                </Col>
                <Col xs={12} md={6}>
                    <StatTile icon={<BookOutlined />} label="Sổ từ" value={formatNumber(sum.saved)} />
                </Col>
                <Col xs={12} md={6}>
                    <StatTile
                        label="Tiến độ khóa"
                        value={percent(sum.learned, sum.total)}
                        hint={`${formatNumber(sum.learned)}/${formatNumber(sum.total)} từ đã học`}
                    />
                </Col>
            </Row>
            <Tabs
                activeKey={tab}
                onChange={setTab}
                size="large"
                items={[
                    {
                        key: 'lo-trinh',
                        label: 'Lộ trình',
                        children: <PlanTab course={data} store={store} sum={sum} start={start} />,
                    },
                    {
                        key: 'bai-hoc',
                        label: 'Bài học',
                        children: (
                            <LessonsTab
                                course={data}
                                sum={sum}
                                start={start}
                                openLesson={code => {
                                    setLesson(code);
                                    setTab('tra-tu');
                                }}
                            />
                        ),
                    },
                    {
                        key: 'tra-tu',
                        label: 'Tra từ',
                        children: <DictionaryTab course={data} store={store} lesson={lesson} setLesson={setLesson} />,
                    },
                    {
                        key: 'on-tap',
                        label: 'Ôn tập',
                        children: <ReviewTab course={data} store={store} start={start} />,
                    },
                    {
                        key: 'thi-thu',
                        label: 'Thi thử',
                        children: <ExamTab course={data} store={store} />,
                    },
                ]}
            />
        </>
    );
}

export default function Page() {
    return (
        <Suspense fallback={<Loading rows={10} />}>
            <CoursePage />
        </Suspense>
    );
}
