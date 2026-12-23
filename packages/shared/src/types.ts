/** 0 chưa học, 1 đã nhớ, 2 cần ôn. */
export type WordStatus = 0 | 1 | 2;

/**
 * Trạng thái một từ của một người khi đồng bộ: [wordId, status, level, due, changedAt, saved, savedAt].
 * level/due là lịch ôn (null khi chưa có). changedAt/savedAt là mốc đổi gần nhất: nhiều thiết bị cùng ghi thì mốc mới hơn thắng, tính riêng từng từ.
 */
export type ProgressRow = [
    wordId: number,
    status: WordStatus,
    level: number | null,
    due: number | null,
    changedAt: number,
    saved: 0 | 1,
    savedAt: number,
];

/** Lộ trình tuần: 7 ngày học từ mới, ngày thứ 8 tổng ôn. Ngày là số ngày kể từ 1970-01-01 theo lịch của người học. */
export interface WeekPlan {
    number: number;
    start: number | null;
    closed: number | null;
    /** wordId → ngày học từ đó trong tuần này. */
    words: Record<string, number>;
    /** Từ học trước cho tuần sau. */
    ahead: Record<string, number>;
    reviewed: number[];
}

export interface SyncRequest {
    /** Bản mới nhất thiết bị đã nhận; server trả về mọi từ đổi sau bản này. */
    since: number;
    /** Lộ trình chỉ được ghi khi thiết bị đã gộp bản planRev đang lưu. */
    planRev: number;
    words: ProgressRow[];
    plan?: WeekPlan;
}

export interface SyncResponse {
    rev: number;
    words: ProgressRow[];
    planRev: number;
    plan: WeekPlan | null;
}

export const STUDY_MODES = ['card', 'reverse', 'quiz', 'listen', 'mark', 'reading', 'cloze', 'exam'] as const;
export type StudyMode = (typeof STUDY_MODES)[number] | 'legacy';

/** Một lượt trả lời: [wordId, kết quả (1 nhớ, 0 chưa nhớ, -1 không rõ), có phải từ mới]. */
export type Answer = [wordId: number, result: -1 | 0 | 1, fresh: 0 | 1];

export interface StudySessionInput {
    id: string;
    course: string;
    mode: StudyMode;
    label: string;
    /** Ngày theo lịch của người học, YYYY-MM-DD. */
    day: string;
    startedAt: number;
    endedAt: number;
    seconds: number;
    total: number;
    answers: Answer[];
}

export interface DayTotal {
    day: string;
    course: string;
    sessions: number;
    answers: number;
    correct: number;
    wrong: number;
    fresh: number;
    seconds: number;
}

export interface CourseSummary {
    slug: string;
    title: string;
    description: string;
    level: string;
    cover: string | null;
    wordCount: number;
    known: number;
    weak: number;
}

export interface Example {
    /** Câu tiếng Trung chia đoạn: [chữ, pinyin?]. */
    zh: [string, string?][];
    vi: string;
    audio?: string;
}

export interface WordDetails {
    usage?: string;
    collocations?: string;
    compare?: string;
    mistakes?: string;
    extra?: string;
    cross?: string;
}

export interface Word {
    id: number;
    position: number;
    lesson: string;
    term: string;
    reading: string;
    meaning: string;
    annotation: string | null;
    page: number | null;
    note: string | null;
    audio: string | null;
    featured: boolean;
    details: WordDetails | null;
    examples: Example[];
}

export interface Lesson {
    code: string;
    title: string;
    wordCount: number;
}

export interface CourseDetail {
    slug: string;
    title: string;
    description: string;
    level: string;
    cover: string | null;
    wordCount: number;
    lessons: Lesson[];
    version: string;
}

export type Role = 'ADMIN' | 'LEARNER';
export type UserStatus = 'PENDING' | 'ACTIVE' | 'DISABLED';

export interface Me {
    id: number;
    username: string;
    displayName: string;
    email: string | null;
    role: Role;
    mustChangePassword: boolean;
    createdAt: string;
}

export const LIMITS = {
    syncWords: 500,
    sessionsPerRequest: 20,
    answersPerSession: 200,
    /** Mục tiêu từ mới mỗi ngày. */
    dailyGoal: 30,
    /** Số từ mỗi lượt học. */
    batch: 10,
} as const;
