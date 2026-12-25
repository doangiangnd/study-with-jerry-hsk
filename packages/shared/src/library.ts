import type { Segments } from './book';

/** Đề thi và bài đọc: file JSON trong apps/api/media, tạo bằng `make import-media`, xem qua /api/library/<file>. */

export type ExamSkill = 'listen' | 'read' | 'write' | 'speak';

export const EXAM_SKILLS: Record<ExamSkill, string> = { listen: 'Nghe', read: 'Đọc', write: 'Viết', speak: 'Nói' };

export interface PaperQuestion {
    n: number;
    /** Câu hỏi. Phần nghe: lời nghe tham khảo, chỉ hiện khi luyện tập hoặc đã nộp bài. */
    text?: Segments;
    /** Có lựa chọn thì trả lời bằng chữ A, B, C… */
    options?: Segments[];
    /** Đáp án: chữ cái hoặc chữ Hán cần điền. Không có thì người học tự đối chiếu với bài mẫu. */
    key?: string;
    /** Giải thích tiếng Việt. */
    why?: string;
    /** Câu hoặc bài mẫu tiếng Trung. */
    model?: string[];
    /** Số chữ Hán tối thiểu của bài viết dài. */
    min?: number;
}

export interface PaperGroup {
    skill: ExamSkill;
    guide: string;
    /** Đoạn văn chung của nhóm; chỗ trống ghi 【số câu】. Phần nghe: lời nghe tham khảo. */
    passage?: string;
    /** Đoạn của bản thu ứng với nhóm câu này: [giây bắt đầu, giây kết thúc]. */
    clip?: [number, number];
    questions: PaperQuestion[];
}

export interface PaperSummary {
    id: string;
    level: number;
    title: string;
    minutes: number;
    counts: Partial<Record<ExamSkill, number>>;
    /** Số câu chấm được theo đáp án. */
    graded: number;
    note?: string;
}

export interface Paper extends PaperSummary {
    /** Tên file bản thu trong /api/library/. */
    audio?: string;
    /** Bản thu ở trang của nhà xuất bản (không có file trong web). */
    audioLink?: string;
    groups: PaperGroup[];
}

export interface Reading {
    id: string;
    level: number;
    part: string;
    title: string;
    zh: string;
    body: string;
    /** Bản dịch (HSK 5) hoặc phân tích nội dung (HSK 6). */
    vi: string;
    vocab: { hz: string; py: string; vi: string; audio: string }[];
    pattern?: { zh: string; note: string; example?: [zh: string, vi: string] };
    quiz: { q: string; options: string[]; key: number; why: string }[];
    task: string;
    model: string;
}

/** Trả lời đúng hay sai; null khi câu không có đáp án để chấm. */
export function gradeAnswer(q: PaperQuestion, answer: string | undefined): boolean | null {
    if (!q.key) return null;
    return (answer ?? '').replace(/\s/g, '') === q.key;
}

export function gradePaper(paper: Pick<Paper, 'groups'>, answers: Record<number, string>) {
    const skills: Partial<Record<ExamSkill, [correct: number, total: number]>> = {};
    let correct = 0,
        total = 0;
    for (const g of paper.groups)
        for (const q of g.questions) {
            const ok = gradeAnswer(q, answers[q.n]);
            if (ok === null) continue;
            const s = (skills[g.skill] ??= [0, 0]);
            s[1]++;
            total++;
            if (ok) {
                s[0]++;
                correct++;
            }
        }
    return { correct, total, skills };
}

export const countHan = (s: string) => (s.match(/\p{Script=Han}/gu) ?? []).length;

/** Mã âm thanh của từ có bản MP3: "#<số file> <chữ>". Giữ chữ để đọc bằng giọng của máy khi không tải được file. */
export const mp3Code = (num: number, text: string) => `#${num} ${text}`;
export function parseMp3Code(code: string): { num: number; text: string } | null {
    const m = /^#(\d{1,5}) (.+)$/.exec(code);
    return m && { num: Number(m[1]), text: m[2] };
}
