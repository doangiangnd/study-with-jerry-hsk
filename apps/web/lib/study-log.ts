'use client';
import { type Answer, LIMITS, localDay, type StudyMode, type StudySessionInput } from '@swj/shared';
import { api } from './api';
import { read, write } from './storage';

interface Logged extends StudySessionInput {
    /** Số lượt trả lời đã gửi lên server. */
    sent?: number;
}

export interface Run {
    userId: number;
    session: Logged;
}

const key = (userId: number) => `swj:log:u${userId}:sessions`;
const randomId = () =>
    [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, '0')).join('');

function save(userId: number, session: Logged) {
    const list = read<Logged[]>(key(userId)) ?? [],
        at = list.findIndex(s => s.id === session.id);
    if (at < 0) list.push(session);
    else list[at] = { ...session, sent: list[at].sent };
    // Giữ tối đa 300 lần học trên máy; bỏ những lần đã gửi lên server trước.
    const extra = list.length - 300;
    write(key(userId), extra > 0 ? list.filter((s, i) => !(s.sent === s.answers.length && i < extra)) : list);
    schedule(userId);
}

/** Bắt đầu một lần học. Chưa ghi gì cho tới lượt trả lời đầu tiên. */
export function begin(userId: number, course: string, mode: StudyMode, label: string, total: number): Run {
    const now = Date.now();
    return {
        userId,
        session: {
            id: randomId(),
            course,
            mode,
            label: label.slice(0, 80),
            day: localDay().iso,
            startedAt: now,
            endedAt: now,
            seconds: 0,
            total: Math.min(total, LIMITS.answersPerSession),
            answers: [],
        },
    };
}

export function answer(run: Run, word: number, result: Answer[1], fresh: boolean) {
    const now = Date.now(),
        today = localDay().iso;
    let s = run.session;
    // Học qua nửa đêm: phần sau thuộc về ngày mới.
    if (s.day !== today)
        s = run.session = {
            ...s,
            id: randomId(),
            day: today,
            startedAt: now,
            endedAt: now,
            seconds: 0,
            total: Math.max(1, s.total - s.answers.length),
            answers: [],
            sent: 0,
        };
    if (s.answers.length >= LIMITS.answersPerSession) return;
    // Mỗi lượt tính tối đa 60 giây, để lúc bỏ máy đi làm việc khác không thành giờ học.
    s.seconds = Math.min(86_400, s.seconds + Math.min(60, Math.max(0, Math.round((now - s.endedAt) / 1000))));
    s.endedAt = Math.max(now, s.endedAt);
    s.answers.push([word, result, fresh ? 1 : 0]);
    s.total = Math.max(s.total, s.answers.length);
    save(run.userId, s);
}

/**
 * Bài thi ghi mọi câu trả lời lúc nộp bài, nên thời gian học lấy theo thời gian làm bài thực tế
 * thay vì khoảng cách giữa các lượt trả lời.
 */
export function settle(run: Run, startedAt: number, seconds: number) {
    const s = run.session;
    if (!s.answers.length) return;
    s.startedAt = Math.min(s.startedAt, startedAt);
    s.seconds = Math.min(86_400, Math.max(s.seconds, Math.round(seconds)));
    save(run.userId, s);
}

/** Đánh dấu lẻ khi tra từ: gom các lượt gần nhau (trong 30 phút) thành một lần học. */
const marking = new Map<string, Run>();
export function markWord(userId: number, course: string, word: number, result: Answer[1], fresh: boolean) {
    const id = `${userId}:${course}`,
        current = marking.get(id);
    const run =
        current && current.session.answers.length < 100 && Date.now() - current.session.endedAt < 1_800_000
            ? current
            : begin(userId, course, 'mark', 'Đánh dấu khi tra từ', 1);
    marking.set(id, run);
    answer(run, word, result, fresh);
}

let timer: ReturnType<typeof setTimeout> | undefined;
function schedule(userId: number) {
    clearTimeout(timer);
    timer = setTimeout(() => void flushLog(userId), 1500);
}

/** Gửi các lần học chưa gửi, mỗi lượt tối đa 20 lần học. */
export async function flushLog(userId: number) {
    try {
        for (let round = 0; round < 20; round++) {
            const pending = (read<Logged[]>(key(userId)) ?? [])
                .filter(s => s.sent !== s.answers.length && s.answers.length)
                .slice(0, LIMITS.sessionsPerRequest);
            if (!pending.length) return true;
            await api('POST', '/api/study-sessions', { body: { sessions: pending.map(({ sent: _, ...s }) => s) } });
            const done = new Map(pending.map(s => [s.id, s.answers.length]));
            write(
                key(userId),
                (read<Logged[]>(key(userId)) ?? []).map(s => (done.has(s.id) ? { ...s, sent: done.get(s.id) } : s)),
            );
        }
        return true;
    } catch {
        return false;
    }
}

if (typeof window !== 'undefined') {
    const flushMine = () => {
        const userId = Number(document.documentElement.dataset.user);
        if (userId) void flushLog(userId);
    };
    document.addEventListener('visibilitychange', () => document.hidden && flushMine());
    // Có kết nối lại: gửi ngay các lần học làm khi mất mạng.
    window.addEventListener('online', flushMine);
    window.addEventListener('swj:online', flushMine);
}
