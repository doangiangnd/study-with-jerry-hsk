import { rubyFromPinyin } from './pinyin';

/**
 * Chuyển một cuốn sách (danh sách bài, mỗi bài có từ vựng) thành khóa học của app.
 * Dùng chung cho trang Quản trị → Sách (server), lệnh `make import-book` và `make import-hsk` (scripts/).
 *
 * Định dạng nguồn:
 *   [{ name, items: [{ hz, py, vi, pos?, level?, note?, page?, examples?: [{ zh, py?, vi }] }] }]
 * Viết term/reading/meaning thay cho hz/py/vi cũng được. Câu ví dụ có py thì pinyin được ghép lên từng chữ Hán;
 * có thể đưa sẵn câu đã chia đoạn ở trường parts: [[chữ, pinyin?]].
 */

export interface BookMeta {
    slug: string;
    title: string;
    description: string;
    level: string;
    position: number;
    cover?: string;
}

export type Segments = [string, string?][];

export interface BookExample {
    zh: Segments;
    vi: string;
    audio?: string;
}

export interface BookWord {
    term: string;
    reading: string;
    meaning: string;
    lesson: string;
    page?: number;
    annotation?: string;
    audio?: string;
    details?: { usage?: string; compare?: string };
    examples: BookExample[];
}

/** Đúng dạng file prisma/content/<slug>.json mà server nạp vào database. */
export interface CourseContent extends BookMeta {
    lessons: { code: string; title: string }[];
    words: BookWord[];
}

export interface ConvertResult {
    course: CourseContent;
    /** Lỗi chặn việc nhập (thiếu nghĩa, từ quá dài…), tối đa 50 dòng. */
    problems: string[];
}

export const BOOK_SLUG = /^[a-z0-9][a-z0-9-]{1,59}$/;

/** Giọng đọc tổng hợp đọc chính mặt chữ; cột audio của từ giữ tối đa 40 ký tự. */
export const AUDIO_MAX = 40;

const clean = (s: unknown) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim() : '');
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

/** Từ loại viết tắt của bảng từ HSK → tiếng Việt. */
const POS: Record<string, string> = {
    名: 'danh từ',
    动: 'động từ',
    形: 'tính từ',
    副: 'phó từ',
    代: 'đại từ',
    数: 'số từ',
    量: 'lượng từ',
    数量: 'số lượng từ',
    介: 'giới từ',
    连: 'liên từ',
    助: 'trợ từ',
    助动: 'trợ động từ',
    叹: 'thán từ',
    拟声: 'từ tượng thanh',
    前缀: 'tiền tố',
    后缀: 'hậu tố',
};

/** Viết hoa chữ cái đầu như các sách khác. */
export const capitalize = (s: string) => s.charAt(0).toLocaleUpperCase('vi') + s.slice(1);

/** "动、名" → "Động từ, danh từ"; "đại từ" → "Đại từ". */
export function partOfSpeech(raw: unknown) {
    const text = clean(raw);
    if (!text) return '';
    const parts = text
        .split(/[、,，/]\s*/)
        .map(p => p.replace(/[（）()]/g, '').trim())
        .map(p => POS[p] ?? p.toLocaleLowerCase('vi'));
    return capitalize([...new Set(parts.filter(Boolean))].join(', '));
}

/** Câu tiếng Trung + pinyin → các đoạn [chữ, pinyin?]. Không ghép được thì giữ cả câu, không pinyin. */
export function sentenceSegments(zh: string, py?: string): Segments {
    const text = clean(zh);
    return (py && rubyFromPinyin(text, clean(py))) || [[text]];
}

const isSegments = (v: unknown): v is Segments =>
    Array.isArray(v) &&
    v.length > 0 &&
    v.every(p => Array.isArray(p) && typeof p[0] === 'string' && (p[1] === undefined || typeof p[1] === 'string'));

export function convertBook(source: unknown, meta: BookMeta): ConvertResult {
    const problems: string[] = [];
    const course: CourseContent = { ...meta, lessons: [], words: [] };
    if (!Array.isArray(source) || !source.length)
        return { course, problems: ['File phải là danh sách bài học dạng [{ name, items }].'] };
    for (const [i, lesson] of source.entries()) {
        const code = String(i + 1);
        if (!isRecord(lesson) || !Array.isArray(lesson.items)) {
            problems.push(`Bài ${code}: thiếu danh sách items.`);
            continue;
        }
        course.lessons.push({ code, title: clean(lesson.name).slice(0, 200) || `Bài ${code}` });
        for (const item of lesson.items as unknown[]) {
            if (!isRecord(item)) {
                problems.push(`Bài ${code}: có mục không hợp lệ.`);
                continue;
            }
            const term = clean(item.hz ?? item.term),
                where = `Bài ${code} "${term || '?'}"`;
            if (!term) {
                problems.push(`${where}: thiếu chữ Hán (hz).`);
                continue;
            }
            if (term.length > 100) problems.push(`${where}: từ dài quá 100 ký tự.`);
            const reading = clean(item.py ?? item.reading);
            if (reading.length > 200) problems.push(`${where}: pinyin dài quá 200 ký tự.`);
            const meaning = capitalize(clean(item.vi ?? item.meaning));
            if (!meaning) problems.push(`${where}: thiếu nghĩa.`);
            const level = clean(item.level);
            const annotation = [partOfSpeech(item.pos), level && (/^\d/.test(level) ? `HSK ${level}` : level)]
                .filter(Boolean)
                .join(' · ');
            const usage = clean(item.note),
                compare = clean(item.compare);
            const examples = (Array.isArray(item.examples) ? item.examples : [])
                .filter(
                    (e): e is Record<string, unknown> => isRecord(e) && (Boolean(clean(e.zh)) || isSegments(e.parts)),
                )
                .map(e => {
                    const zh = isSegments(e.parts) ? e.parts : sentenceSegments(clean(e.zh), clean(e.py));
                    return { zh, vi: clean(e.vi), audio: zh.map(p => p[0]).join('') };
                });
            course.words.push({
                term,
                reading,
                meaning,
                lesson: code,
                ...(Number.isInteger(item.page) && { page: item.page as number }),
                ...(annotation && { annotation }),
                ...(term.length <= AUDIO_MAX && { audio: term }),
                ...((usage || compare) && {
                    details: { ...(usage && { usage }), ...(compare && { compare }) },
                }),
                examples,
            });
        }
    }
    if (!course.words.length && !problems.length) problems.push('Sách không có từ nào.');
    return { course, problems: problems.slice(0, 50) };
}
