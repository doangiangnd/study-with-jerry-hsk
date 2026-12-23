'use client';
import { type Cloze, clozeParts, type Word } from '@swj/shared';
import { ChineseLine } from './ui';

/** Câu ví dụ có chỗ trống (điền từ) hoặc gạch chân từ cần đọc (chọn pinyin). */
export function ClozeLine({
    word,
    cloze,
    mark,
    revealed,
}: {
    word: Word;
    cloze: Cloze;
    mark: 'blank' | 'underline';
    revealed: boolean;
}) {
    const example = word.examples[cloze.example];
    const { before, after } = clozeParts(example, cloze);
    const middle = example.zh
        .map(p => p[0])
        .join('')
        .slice(cloze.start, cloze.end);
    return (
        <span className="example-ja cloze-line" lang="zh-CN">
            <ChineseLine parts={before} />
            {mark === 'underline' ? (
                <u className="cloze-mark">{middle}</u>
            ) : revealed ? (
                <span className="cloze-fill">{middle}</span>
            ) : (
                <span className="cloze-blank" aria-label="chỗ trống" />
            )}
            <ChineseLine parts={after} />
        </span>
    );
}
