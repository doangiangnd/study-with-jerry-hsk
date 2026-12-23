'use client';
import { type Cloze, findCloze, readingChoices, showReading } from '@swj/shared';
import type { CourseData } from './course';
import { choicesFor, courseReadings } from './questions';
import { read, write } from './storage';
import { fitsMode, shuffle } from './study';

/** Các phần của đề, theo thứ tự trong đề HSK. */
export type Section = 'reading' | 'cloze' | 'meaning' | 'listen';

export const SECTIONS: Record<Section, { no: number; title: string; jp: string; prompt: string }> = {
    reading: { no: 1, title: 'Chọn pinyin', jp: '拼音', prompt: 'Chọn pinyin đúng của từ được gạch chân.' },
    cloze: {
        no: 2,
        title: 'Điền từ theo ngữ cảnh',
        jp: '选词填空',
        prompt: 'Chọn từ phù hợp nhất điền vào chỗ trống.',
    },
    meaning: { no: 3, title: 'Chọn nghĩa', jp: '词义', prompt: 'Chọn nghĩa đúng của từ.' },
    listen: { no: 4, title: 'Nghe chọn từ', jp: '听力', prompt: 'Nghe giọng đọc rồi chọn đúng từ.' },
};
export const SECTION_ORDER: Section[] = ['reading', 'cloze', 'meaning', 'listen'];

/** Cách ôn tương ứng, để luyện thêm phần còn yếu sau khi thi. */
export const SECTION_MODE = { reading: 'reading', cloze: 'cloze', meaning: 'quiz', listen: 'listen' } as const;

export type Scope = 'learned' | 'all';
export const SCOPE_LABEL: Record<Scope, string> = { learned: 'Từ đã học', all: 'Cả khóa' };

export interface ExamOption {
    text: string;
    sub?: string;
}

export interface ExamQuestion {
    section: Section;
    word: number;
    options: ExamOption[];
    answer: number;
    cloze?: Cloze;
}

export interface Exam {
    id: string;
    course: string;
    scope: Scope;
    questions: ExamQuestion[];
    picks: (number | null)[];
    startedAt: number;
    /** Hết giờ thì tự nộp bài. */
    deadline: number;
    submittedAt?: number;
}

/** Thời gian cho mỗi câu, gần với nhịp làm bài của đề HSK. */
export const SECONDS_PER_QUESTION = 40;
export const EXAM_SIZES = [20, 40] as const;
export const MIN_QUESTIONS = 10;
export const examMinutes = (n: number) => Math.ceil((n * SECONDS_PER_QUESTION) / 60);

/** Số câu mỗi phần: phần điền từ nhiều nhất như đề thật; khóa không có âm thanh thì bỏ phần nghe. */
export function examPlan(n: number, listen: boolean): Record<Section, number> {
    const share: Record<Section, number> = listen
        ? { reading: 0.25, cloze: 0.35, meaning: 0.25, listen: 0.15 }
        : { reading: 0.3, cloze: 0.4, meaning: 0.3, listen: 0 };
    const out = {} as Record<Section, number>;
    for (const s of SECTION_ORDER) out[s] = Math.round(n * share[s]);
    out.cloze += n - SECTION_ORDER.reduce((sum, s) => sum + out[s], 0);
    return out;
}

function question(section: Section, course: CourseData, id: number): ExamQuestion {
    const word = course.byId.get(id)!;
    if (section === 'reading') {
        const options = readingChoices(word.reading, courseReadings(course));
        return {
            section,
            word: id,
            options: options.map(text => ({ text })),
            answer: options.indexOf(word.reading),
            cloze: findCloze(word.term, word.examples) ?? undefined,
        };
    }
    const choices = choicesFor(course, word, section === 'meaning' ? 'quiz' : section);
    return {
        section,
        word: id,
        answer: choices.findIndex(c => c.id === id),
        cloze: section === 'cloze' ? findCloze(word.term, word.examples)! : undefined,
        options: choices.map(c =>
            section === 'meaning'
                ? { text: c.meaning }
                : section === 'listen' && showReading(c.term, c.reading)
                  ? { text: c.term, sub: c.reading }
                  : { text: c.term },
        ),
    };
}

/**
 * Tạo đề từ các từ trong pool: mỗi từ chỉ xuất hiện một lần. Phần nào thiếu từ phù hợp
 * (ví dụ ít câu ví dụ chứa từ) thì dồn số câu sang phần chọn nghĩa.
 */
export function buildExam(course: CourseData, pool: number[], size: number, scope: Scope): Exam | null {
    const n = Math.min(size, pool.length);
    if (n < MIN_QUESTIONS) return null;
    const want = examPlan(n, course.hasWordAudio);
    const left = shuffle(pool);
    const used = new Set<number>();
    const picked: Record<Section, number[]> = { reading: [], cloze: [], meaning: [], listen: [] };
    // Phần kén từ chọn trước: nghe cần âm thanh, điền từ cần câu ví dụ.
    for (const s of ['listen', 'cloze', 'reading'] as const) {
        const mode = SECTION_MODE[s];
        for (const id of left) {
            if (picked[s].length >= want[s]) break;
            if (!used.has(id) && fitsMode(mode, course.byId.get(id))) {
                picked[s].push(id);
                used.add(id);
            }
        }
    }
    const meaningCount = n - picked.listen.length - picked.cloze.length - picked.reading.length;
    for (const id of left) {
        if (picked.meaning.length >= meaningCount) break;
        if (!used.has(id)) {
            picked.meaning.push(id);
            used.add(id);
        }
    }
    const questions = SECTION_ORDER.flatMap(s => picked[s].map(id => question(s, course, id)));
    const now = Date.now();
    return {
        id: now.toString(36),
        course: course.detail.slug,
        scope,
        questions,
        picks: questions.map(() => null),
        startedAt: now,
        deadline: now + questions.length * SECONDS_PER_QUESTION * 1000,
    };
}

const KEY = 'swj:exam';

export function saveExam(exam: Exam) {
    try {
        sessionStorage.setItem(KEY, JSON.stringify(exam));
        return true;
    } catch {
        return false;
    }
}

export function loadExam(): Exam | null {
    try {
        const v = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Exam | null;
        return v && Array.isArray(v.questions) && v.questions.length && Array.isArray(v.picks) ? v : null;
    } catch {
        return null;
    }
}

// ---------- Lịch sử thi (lưu trên máy) ----------

export interface ExamRecord {
    at: number;
    scope: Scope;
    total: number;
    correct: number;
    seconds: number;
    sections: Partial<Record<Section, [correct: number, total: number]>>;
}

const historyKey = (userId: number, course: string) => `swj:exam:u${userId}:${course}`;

export const loadHistory = (userId: number, course: string) => read<ExamRecord[]>(historyKey(userId, course)) ?? [];

export function addHistory(userId: number, course: string, record: ExamRecord) {
    write(historyKey(userId, course), [record, ...loadHistory(userId, course)].slice(0, 20));
}

/** Kết quả từng phần của một bài đã làm. */
export function score(exam: Exam) {
    const sections: Partial<Record<Section, [number, number]>> = {};
    let correct = 0;
    exam.questions.forEach((q, i) => {
        const ok = exam.picks[i] === q.answer;
        if (ok) correct++;
        const cur = sections[q.section] ?? [0, 0];
        sections[q.section] = [cur[0] + (ok ? 1 : 0), cur[1] + 1];
    });
    return { correct, total: exam.questions.length, sections };
}
