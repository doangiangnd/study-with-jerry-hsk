import { LIMITS, type ProgressRow, type WeekPlan, type WordStatus } from './types';

// ---------- Ngày theo lịch của người học ----------

/** Ngày địa phương: chuỗi YYYY-MM-DD và số ngày kể từ 1970-01-01, để giờ mùa hè không làm lệch khoảng cách. */
export function localDay(date = new Date()) {
    const iso = [
        date.getFullYear(),
        String(date.getMonth() + 1).padStart(2, '0'),
        String(date.getDate()).padStart(2, '0'),
    ].join('-');
    return { iso, number: Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000) };
}

export const dayNumber = (iso: string) => Math.floor(Date.parse(iso + 'T00:00:00Z') / 86_400_000);
export const isoOfDay = (n: number) => new Date(n * 86_400_000).toISOString().slice(0, 10);

/** Phần trăm làm tròn xuống một chữ số: chỉ hiện 100% khi đã xong hết. */
export function percent(n: number, total: number) {
    if (!n || !total) return '0%';
    const v = Math.floor((n / total) * 1000) / 10;
    return v ? v.toLocaleString('vi-VN') + '%' : '<0,1%';
}

/** Chuỗi ngày học liên tiếp. Hôm nay chưa học thì chuỗi tính đến hôm qua vẫn còn. */
export function streak(days: string[], today = localDay().number) {
    const numbers = [...new Set(days.map(dayNumber))].sort((a, b) => a - b);
    let best = 0,
        run = 0,
        last: number | null = null;
    for (const n of numbers) {
        run = last !== null && n - 1 === last ? run + 1 : 1;
        best = Math.max(best, run);
        last = n;
    }
    return { current: last !== null && last >= today - 1 ? run : 0, best };
}

// ---------- Trạng thái từng từ ----------

export interface WordState {
    status: WordStatus;
    level: number | null;
    due: number | null;
    at: number;
    saved: boolean;
    savedAt: number;
}

export const blankWord = (): WordState => ({ status: 0, level: null, due: null, at: 0, saved: false, savedAt: 0 });
export const toRow = (id: number, w: WordState): ProgressRow => [
    id,
    w.status,
    w.level,
    w.due,
    w.at,
    w.saved ? 1 : 0,
    w.savedAt,
];
export const fromRow = ([, status, level, due, at, saved, savedAt]: ProgressRow): WordState => ({
    status,
    level,
    due,
    at,
    saved: saved === 1,
    savedAt,
});

/** Gộp một bản nhận được vào bản trên máy: phần học và phần lưu sổ từ, mốc nào mới hơn thì thắng. Trả về null khi không đổi. */
export function mergeWord(local: WordState, incoming: WordState): WordState | null {
    let next: WordState | null = null;
    if (
        incoming.at >= local.at &&
        (incoming.at > local.at ||
            incoming.status !== local.status ||
            incoming.level !== local.level ||
            incoming.due !== local.due)
    )
        next = { ...local, status: incoming.status, level: incoming.level, due: incoming.due, at: incoming.at };
    if (incoming.savedAt >= local.savedAt && (incoming.savedAt > local.savedAt || incoming.saved !== local.saved))
        next = { ...(next ?? local), saved: incoming.saved, savedAt: incoming.savedAt };
    return next;
}

/** Mốc đổi luôn tăng, kể cả khi đồng hồ máy bị chỉnh lùi. */
export const nextStamp = (previous: number) => Math.max(Date.now(), previous + 1);

// ---------- Lịch ôn cách quãng ----------

export const INTERVALS = [1, 3, 7, 14, 30] as const;
/** recall: tự nhớ trên thẻ; quiz: chọn đáp án; mark: tự đánh dấu khi đọc. */
export type Activity = 'recall' | 'quiz' | 'mark';

/**
 * Lịch ôn sau một lượt trả lời. Sai thì ôn lại ngày mai (đánh dấu tay thì ngay hôm nay).
 * Đúng khi chưa đến hạn thì giữ lịch; đúng khi đến hạn bằng thẻ tự nhớ thì giãn 1, 3, 7, 14, 30 ngày; chọn đúng trắc nghiệm thì về mức đầu.
 */
export function schedule(
    word: Pick<WordState, 'level' | 'due'>,
    remembered: boolean,
    activity: Activity,
    today: number,
) {
    if (!remembered) return { level: -1, due: activity === 'mark' ? today : today + 1 };
    if (word.level !== null && word.due !== null && word.due > today) return { level: word.level, due: word.due };
    const level = word.level !== null && activity === 'recall' ? Math.min(word.level + 1, INTERVALS.length - 1) : 0;
    return { level, due: today + INTERVALS[level] };
}

/** Các từ đã học và đến hạn ôn, hạn sớm trước, từ cần ôn trước. */
export function dueWords(words: Map<number, WordState>, today: number) {
    return [...words.entries()]
        .filter(([, w]) => w.status !== 0 && (w.due ?? today) <= today)
        .sort(
            ([a, x], [b, y]) =>
                (x.due ?? today) - (y.due ?? today) || Number(y.status === 2) - Number(x.status === 2) || a - b,
        )
        .map(([id]) => id);
}

export function nextDue(words: Map<number, WordState>, today: number) {
    let next = Infinity;
    for (const w of words.values()) if (w.status !== 0 && w.due !== null && w.due > today) next = Math.min(next, w.due);
    return Number.isFinite(next) ? next : null;
}

// ---------- Lộ trình 30 từ mỗi ngày ----------

const WEEK_DAYS = 7;

export const emptyPlan = (number = 1): WeekPlan => ({
    number,
    start: null,
    closed: null,
    words: {},
    ahead: {},
    reviewed: [],
});

/** Bỏ mục sai định dạng; reviewed chỉ giữ từ thuộc tuần này. */
export function cleanPlan(value: unknown, isWord: (id: number) => boolean): WeekPlan {
    const p = value as Partial<WeekPlan> | null;
    if (!p || !Number.isInteger(p.number) || (p.number as number) < 1) return emptyPlan();
    const isDate = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 1e6;
    const dates = (map: unknown) =>
        Object.fromEntries(
            Object.entries(map && typeof map === 'object' ? map : {}).filter(
                ([id, day]) => /^\d+$/.test(id) && isWord(Number(id)) && isDate(day),
            ),
        ) as Record<string, number>;
    const words = dates(p.words);
    return {
        number: p.number as number,
        start: isDate(p.start) ? p.start : null,
        closed: isDate(p.closed) ? p.closed : null,
        words,
        ahead: dates(p.ahead),
        reviewed: [
            ...new Set(
                (Array.isArray(p.reviewed) ? p.reviewed : []).filter(
                    id => Number.isInteger(id) && Object.hasOwn(words, id),
                ),
            ),
        ].sort((a, b) => a - b),
    };
}

/** Hai thiết bị cùng học một tuần: giữ ngày học sớm nhất của mỗi từ; tuần khác nhau thì tuần sau thắng. */
export function mergePlan(a: WeekPlan, b: WeekPlan): WeekPlan {
    if (a.number !== b.number) return a.number > b.number ? a : b;
    const earliest = (x: number | null, y: number | null) => (x === null ? y : y === null ? x : Math.min(x, y));
    const join = (x: Record<string, number>, y: Record<string, number>) => {
        const all = { ...x };
        for (const [id, day] of Object.entries(y)) all[id] = earliest(all[id] ?? null, day)!;
        return all;
    };
    return {
        number: a.number,
        start: earliest(a.start, b.start),
        closed: earliest(a.closed, b.closed),
        words: join(a.words, b.words),
        ahead: join(a.ahead, b.ahead),
        reviewed: [...new Set([...a.reviewed, ...b.reviewed])].sort((x, y) => x - y),
    };
}

/** Tuần đã tổng ôn xong thì sang tuần mới, mang theo các từ đã học trước. */
export function currentWeek(plan: WeekPlan, today: number): WeekPlan {
    if (plan.closed === null || today <= plan.closed) return plan;
    const next = emptyPlan(plan.number + 1);
    next.words = plan.ahead;
    if (Object.keys(next.words).length) next.start = today;
    return next;
}

export type PlanPhase = 'learn' | 'review' | 'rest' | 'finished';

export interface PlanView {
    plan: WeekPlan;
    members: number[];
    /** Số từ chưa học trong cả khóa. */
    left: number;
    /** Số từ mới đã học hôm nay. */
    today: number;
    day: number;
    phase: PlanPhase;
}

export function viewPlan(stored: WeekPlan, total: number, learned: number, todayNumber: number): PlanView {
    const plan = currentWeek(stored, todayNumber),
        members = Object.keys(plan.words).map(Number);
    const left = total - learned,
        today = members.filter(id => plan.words[id] === todayNumber).length;
    const day = plan.start === null ? 1 : Math.max(1, todayNumber - plan.start + 1);
    let phase: PlanPhase = 'learn';
    if (plan.closed !== null) phase = left || Object.keys(plan.ahead).length ? 'rest' : 'finished';
    else if (members.length && (day > WEEK_DAYS || left === 0)) phase = 'review';
    else if (!left) phase = 'finished';
    return { plan, members, left, today, day, phase };
}

/** Lượt học tiếp theo: từ mới theo thứ tự sách, hoặc từ cần tổng ôn (từ đang yếu trước). */
export function nextBatch(
    v: PlanView,
    order: number[],
    isLearned: (id: number) => boolean,
    isWeak: (id: number) => boolean,
) {
    if (v.phase === 'review') {
        const done = new Set(v.plan.reviewed);
        return v.members
            .filter(id => !done.has(id))
            .sort((a, b) => Number(isWeak(b)) - Number(isWeak(a)) || a - b)
            .slice(0, LIMITS.batch);
    }
    const result: number[] = [],
        limit = Math.min(LIMITS.batch, LIMITS.dailyGoal - v.today);
    if (v.phase === 'learn')
        for (const id of order) {
            if (result.length >= limit) break;
            if (!isLearned(id)) result.push(id);
        }
    return result;
}

/** Ghi một từ mới vào lộ trình. Hết 7 ngày hoặc tuần đã đóng thì tính cho tuần sau. */
export function noteNew(stored: WeekPlan, id: number, today: number): WeekPlan {
    const plan = currentWeek(stored, today);
    const start = plan.start ?? today,
        target = plan.closed !== null || today - start >= WEEK_DAYS ? 'ahead' : 'words';
    return { ...plan, start, [target]: { ...plan[target], [id]: today } };
}

/** Đánh dấu một từ đã tổng ôn; ôn đủ cả tuần thì đóng tuần. */
export function noteReviewed(stored: WeekPlan, id: number, cycle: number, today: number): WeekPlan {
    const plan = currentWeek(stored, today);
    if (plan.number !== cycle || !Object.hasOwn(plan.words, id) || plan.reviewed.includes(id)) return plan;
    const reviewed = [...plan.reviewed, id];
    return { ...plan, reviewed, closed: reviewed.length === Object.keys(plan.words).length ? today : plan.closed };
}
