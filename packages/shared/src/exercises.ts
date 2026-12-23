import { pinyinVariants, syllableCount } from './pinyin';
import type { Example, Word } from './types';

/**
 * Tạo câu hỏi kiểu đề HSK từ dữ liệu sẵn có: chọn pinyin đúng và điền từ vào câu ví dụ.
 * Các hàm nhận rng để kiểm thử được kết quả.
 */
export type Rng = () => number;

export function shuffleWith<T>(list: readonly T[], rng: Rng = Math.random) {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

// ---------- Chọn pinyin đúng ----------

/** Cách đọc sai gần giống: sai thanh hoặc sai phụ âm/vần dễ nhầm. */
export const readingVariants = pinyinVariants;

/**
 * 4 cách đọc: đúng và 3 cách sai. Ưu tiên cách đọc sai "gần giống" (dễ nhầm như đề thi),
 * thiếu thì lấy cách đọc của từ khác cùng số âm tiết.
 */
export function readingChoices(reading: string, otherReadings: readonly string[], rng: Rng = Math.random) {
    const wrong = new Set<string>();
    for (const r of shuffleWith(readingVariants(reading), rng)) {
        if (wrong.size === 3) break;
        wrong.add(r);
    }
    const len = syllableCount(reading);
    const similar = otherReadings.filter(r => r !== reading && syllableCount(r) === len);
    for (const r of shuffleWith(similar, rng)) {
        if (wrong.size === 3) break;
        wrong.add(r);
    }
    return shuffleWith([reading, ...wrong], rng);
}

// ---------- Điền từ vào câu ----------

export interface Cloze {
    example: number;
    /** Vị trí từ cần điền trong câu (đếm theo ký tự của câu ghép từ các đoạn). */
    start: number;
    end: number;
}

/** Tìm từ trong câu ví dụ (chữ Hán không chia, chỉ cần tìm đúng mặt chữ). */
export function findCloze(term: string, examples: readonly Example[]): Cloze | null {
    const clean = cleanTerm(term);
    if (!clean) return null;
    const sentences = examples.map(e => e.zh.map(p => p[0]).join(''));
    for (let i = 0; i < sentences.length; i++) {
        const at = sentences[i].indexOf(clean);
        if (at >= 0) return { example: i, start: at, end: at + clean.length };
    }
    return null;
}

/** Chia câu thành các đoạn để hiển thị: đoạn trước chỗ trống, chỗ trống, đoạn sau (giữ pinyin ở phần không bị che). */
export function clozeParts(example: Example, cloze: Pick<Cloze, 'start' | 'end'>) {
    const before: [string, string?][] = [],
        after: [string, string?][] = [];
    let pos = 0;
    for (const [text, ruby] of example.zh) {
        const from = pos,
            to = pos + text.length;
        pos = to;
        if (to <= cloze.start) before.push(ruby ? [text, ruby] : [text]);
        else if (from >= cloze.end) after.push(ruby ? [text, ruby] : [text]);
        else {
            // Đoạn bị che một phần: giữ phần chữ nằm ngoài chỗ trống, bỏ pinyin vì không còn khớp.
            if (from < cloze.start) before.push([text.slice(0, cloze.start - from)]);
            if (to > cloze.end) after.push([text.slice(cloze.end - from)]);
        }
    }
    return { before, after };
}

// ---------- Đáp án gây nhiễu ----------

export type WordClass = 'verb' | 'adjective' | 'adverb' | 'measure' | 'other' | 'noun';

const CLASSES: [RegExp, WordClass][] = [
    [/^động từ/i, 'verb'],
    [/^tính từ/i, 'adjective'],
    [/^phó từ/i, 'adverb'],
    [/^lượng từ/i, 'measure'],
    [/^(danh từ|đại từ|số từ)/i, 'noun'],
    [/^(giới từ|liên từ|trợ từ|thán từ|trợ động từ)/i, 'other'],
];

/** Từ loại lấy từ phần chú thích (dạng "Động từ · HSK 1"), để đáp án nhiễu cùng loại với đáp án đúng. */
export function wordClass(word: Pick<Word, 'annotation'>): WordClass {
    const text = word.annotation ?? '';
    for (const [re, cls] of CLASSES) if (re.test(text)) return cls;
    return 'noun';
}

const cleanTerm = (term: string) => term.replace(/[～〜…·・\s]/g, '');

/** Các từ trong danh sách được nhắc tới ở phần phân biệt / lỗi hay gặp của từ này. */
export function mentionedWords<W extends Pick<Word, 'id' | 'term'>>(word: Word, words: readonly W[]) {
    const text = [word.details?.compare, word.details?.mistakes].filter(Boolean).join('\n');
    if (!text) return [];
    const own = cleanTerm(word.term);
    return words.filter(w => {
        const t = cleanTerm(w.term);
        return w.id !== word.id && t.length >= 2 && t !== own && text.includes(t);
    });
}

/**
 * Chọn n đáp án nhiễu: ưu tiên cùng từ loại, cùng bài, cùng đuôi chữ. Với nearMiss thì lấy trước
 * tối đa 2 từ được nhắc ở phần phân biệt. Chỉ dùng nearMiss khi chọn nghĩa: ở dạng điền từ,
 * từ gần nghĩa có thể cũng hợp câu ví dụ nên đề sẽ có hai đáp án đúng.
 * Không lấy từ trùng mặt chữ hoặc trùng nghĩa với đáp án đúng hay với nhau.
 */
export function pickDistractors(
    word: Word,
    words: readonly Word[],
    { n = 3, nearMiss = false, rng = Math.random }: { n?: number; nearMiss?: boolean; rng?: Rng } = {},
) {
    const cls = wordClass(word),
        last = cleanTerm(word.term).slice(-1);
    const picked: Word[] = [];
    const fits = (w: Word) =>
        w.id !== word.id &&
        w.term !== word.term &&
        w.meaning !== word.meaning &&
        !picked.some(p => p.term === w.term || p.meaning === w.meaning);
    if (nearMiss)
        for (const w of shuffleWith(mentionedWords(word, words), rng)) {
            if (picked.length >= Math.min(2, n)) break;
            if (fits(w) && wordClass(w) === cls) picked.push(w);
        }
    const ranked = words
        .filter(w => w.id !== word.id)
        .map(w => ({
            w,
            score:
                (wordClass(w) === cls ? 4 : 0) +
                (w.lesson === word.lesson ? 2 : 0) +
                (cleanTerm(w.term).slice(-1) === last ? 1 : 0) +
                rng() * 1.5,
        }))
        .sort((a, b) => b.score - a.score);
    for (const { w } of ranked) {
        if (picked.length >= n) break;
        if (fits(w)) picked.push(w);
    }
    return picked;
}
