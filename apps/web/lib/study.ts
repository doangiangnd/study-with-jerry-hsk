'use client';
import { findCloze, showReading, type StudyMode, type Word } from '@swj/shared';

/**
 * Một lượt học được chuẩn bị ở trang khóa học rồi chạy ở trang /on-tap.
 * kind: new (từ mới của lộ trình), week (tổng ôn tuần, cycle là số tuần), review (ôn tự chọn).
 */
export interface StudyRequest {
    course: string;
    mode: Exclude<StudyMode, 'mark' | 'legacy' | 'exam'>;
    kind: 'new' | 'week' | 'review';
    ids: number[];
    label: string;
    cycle?: number;
}

const KEY = 'swj:study';

export function saveStudy(req: StudyRequest) {
    try {
        sessionStorage.setItem(KEY, JSON.stringify(req));
        return true;
    } catch {
        return false;
    }
}

export function loadStudy(): StudyRequest | null {
    try {
        const v = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as StudyRequest | null;
        return v && Array.isArray(v.ids) && v.ids.length && typeof v.course === 'string' ? v : null;
    } catch {
        return null;
    }
}

export function shuffle<T>(list: T[]) {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

export const MODES: { value: StudyRequest['mode']; title: string; text: string }[] = [
    { value: 'card', title: 'Thẻ nhớ', text: 'Nhìn chữ Hán, tự nhớ pinyin và nghĩa rồi lật thẻ.' },
    { value: 'reverse', title: 'Việt → Trung', text: 'Nhìn nghĩa, nhớ lại chữ Hán.' },
    { value: 'quiz', title: 'Chọn nghĩa', text: 'Chọn nghĩa đúng trong 4 đáp án.' },
    { value: 'listen', title: 'Nghe chọn từ', text: 'Nghe giọng đọc, chọn đúng từ.' },
    { value: 'reading', title: 'Chọn pinyin', text: 'Chọn pinyin đúng giữa các cách đọc dễ nhầm thanh điệu, phụ âm.' },
    { value: 'cloze', title: 'Điền từ vào câu', text: 'Dạng đề HSK: chọn từ phù hợp điền vào chỗ trống trong câu.' },
];

/** Từ có dùng được cho cách học này không (nghe cần âm thanh, đọc cần chữ Hán, điền từ cần câu ví dụ chứa từ). */
export function fitsMode(mode: StudyRequest['mode'], word: Word | undefined) {
    if (!word) return false;
    if (mode === 'listen') return Boolean(word.audio);
    if (mode === 'reading') return showReading(word.term, word.reading);
    if (mode === 'cloze') return findCloze(word.term, word.examples) !== null;
    return true;
}

/** Từ có phần phân biệt từ gần nghĩa hoặc lỗi hay gặp. */
export const isConfusing = (word: Word) => Boolean(word.details?.compare || word.details?.mistakes);
