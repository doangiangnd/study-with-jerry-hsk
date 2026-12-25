'use client';
import { type ExamSkill, gradePaper, type Paper, type PaperSummary, type Reading } from '@swj/shared';
import { useQuery } from '@tanstack/react-query';
import { get } from './api';
import { read, write } from './storage';

const file = <T>(name: string) => ({
    queryKey: ['library', name],
    queryFn: () => get<T>(`/api/library/${name}.json`),
    staleTime: 60 * 60_000,
});
export const usePapers = () => useQuery(file<PaperSummary[]>('de-thi'));
/** Bản thu có thể không có trên máy chủ (không đưa lên repo công khai): khi đó bỏ audio để trang đề dùng giọng của máy. */
export const usePaper = (id: string) =>
    useQuery({
        ...file<Paper>(`de-${id}`),
        queryFn: async () => {
            const paper = await get<Paper>(`/api/library/de-${id}.json`);
            if (!paper.audio) return paper;
            const missing = await fetch(`/api/library/${paper.audio}`, { method: 'HEAD' }).then(
                r => r.status === 404,
                () => false,
            );
            if (!missing) return paper;
            const spoken = paper.groups.some(g => g.skill === 'listen' && g.questions.some(q => q.text));
            const note = spoken
                ? 'Bản thu của đề này chưa có trên máy chủ. Phần nghe dùng giọng đọc của thiết bị.'
                : 'Bản thu của đề này chưa có trên máy chủ nên chưa làm được phần nghe.';
            return { ...paper, audio: undefined, note };
        },
    });
export const useReadings = () => useQuery(file<Reading[]>('bai-doc'));
export const recordingUrl = (paper: Paper) => (paper.audio ? `/api/library/${paper.audio}` : null);

// ---------- Bài làm đề thi: lưu trên máy, theo từng người ----------

export type PaperMode = 'exam' | 'practice';

export interface Attempt {
    mode: PaperMode;
    startedAt: number;
    /** Hết giờ thì tự nộp; null khi luyện tập. */
    deadline: number | null;
    answers: Record<number, string>;
    flags: number[];
    /** Nhóm câu đang mở. */
    group: number;
    /** Thi có giờ: bản thu chỉ phát một lượt, ghi lại vị trí để tải lại trang vẫn nghe tiếp. */
    audioAt: number;
    audioDone: boolean;
    submittedAt?: number;
}

export interface PaperRecord {
    at: number;
    mode: PaperMode;
    correct: number;
    total: number;
    seconds: number;
    skills: Partial<Record<ExamSkill, [correct: number, total: number]>>;
}

export interface PaperState {
    attempt: Attempt | null;
    history: PaperRecord[];
}

const HISTORY_MAX = 20;
const paperKey = (userId: number, id: string) => `swj:paper:u${userId}:${id}`;

export const loadPaperState = (userId: number, id: string): PaperState => ({
    attempt: null,
    history: [],
    ...read<Partial<PaperState>>(paperKey(userId, id)),
});
export const savePaperState = (userId: number, id: string, state: PaperState) => write(paperKey(userId, id), state);

export function newAttempt(paper: Pick<Paper, 'minutes'>, mode: PaperMode, now = Date.now()): Attempt {
    return {
        mode,
        startedAt: now,
        deadline: mode === 'exam' ? now + paper.minutes * 60_000 : null,
        answers: {},
        flags: [],
        group: 0,
        audioAt: 0,
        audioDone: false,
    };
}

/** Nộp bài: chốt giờ (không quá hạn), chấm và thêm vào lịch sử. */
export function submitAttempt(paper: Paper, state: PaperState, now = Date.now()): PaperState {
    const a = state.attempt;
    if (!a || a.submittedAt) return state;
    const at = Math.min(now, a.deadline ?? now);
    const record = {
        at,
        mode: a.mode,
        seconds: Math.max(0, Math.round((at - a.startedAt) / 1000)),
        ...gradePaper(paper, a.answers),
    };
    return {
        attempt: { ...a, submittedAt: at, group: 0 },
        history: [record, ...state.history].slice(0, HISTORY_MAX),
    };
}

// ---------- Bài đọc đã làm ----------

export type ReadingLog = Record<string, { at: number; correct: number; total: number }>;
const readingKey = (userId: number) => `swj:reading:u${userId}:done`;
export const loadReadingLog = (userId: number) => read<ReadingLog>(readingKey(userId)) ?? {};
export const saveReadingLog = (userId: number, log: ReadingLog) => write(readingKey(userId), log);
