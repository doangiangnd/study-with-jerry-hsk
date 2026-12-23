'use client';
import { BookFilled, BookOutlined, CheckOutlined, CloseOutlined } from '@ant-design/icons';
import { showReading, type Word, type WordDetails, type WordState } from '@swj/shared';
import { Button, Collapse, Space, Tag, Tooltip } from 'antd';
import type { ReactNode } from 'react';
import { AudioButton, ChineseLine } from './ui';

const DETAIL_LABEL: [keyof WordDetails, string][] = [
    ['usage', 'Cách dùng'],
    ['collocations', 'Kết hợp thường gặp'],
    ['compare', 'Phân biệt'],
    ['mistakes', 'Lỗi hay gặp'],
    ['extra', 'Mở rộng'],
    ['cross', 'Liên hệ'],
];

export function StatusTag({ state }: { state: WordState }) {
    if (state.status === 1)
        return (
            <Tag color="success" bordered={false}>
                Đã nhớ
            </Tag>
        );
    if (state.status === 2)
        return (
            <Tag color="orange" bordered={false}>
                Cần ôn
            </Tag>
        );
    return <Tag bordered={false}>Chưa học</Tag>;
}

/** Câu ví dụ và phần giải thích thêm của một từ. */
export function WordExtras({ course, word, compact }: { course: string; word: Word; compact?: boolean }) {
    const details = DETAIL_LABEL.filter(([k]) => word.details?.[k]);
    return (
        <div style={{ display: 'grid', gap: 10, textAlign: 'left' }}>
            {word.examples.map((ex, i) => (
                <div key={i} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                    {ex.audio && <AudioButton course={course} code={ex.audio} label="Nghe câu ví dụ" size="small" />}
                    <div style={{ minWidth: 0 }}>
                        <ChineseLine parts={ex.zh} />
                        <div className="example-vi">{ex.vi}</div>
                    </div>
                </div>
            ))}
            {word.note && <div className="detail-block muted">{word.note}</div>}
            {!compact && details.length > 0 && (
                <Collapse
                    size="small"
                    ghost
                    items={details.map(([k, label]) => ({
                        key: k,
                        label: <b>{label}</b>,
                        children: <div className="detail-block">{word.details![k]}</div>,
                    }))}
                />
            )}
        </div>
    );
}

/** Phần phân biệt từ gần nghĩa và lỗi hay gặp: hiện ngay sau khi trả lời để tránh nhầm lần sau. */
export function ConfusionNote({ word }: { word: Word }) {
    const items = DETAIL_LABEL.filter(([k]) => (k === 'compare' || k === 'mistakes') && word.details?.[k]);
    if (!items.length) return null;
    return (
        <div className="confusion-note">
            {items.map(([k, label]) => (
                <div key={k}>
                    <div className="confusion-label">{label}</div>
                    <div className="detail-block">{word.details![k]}</div>
                </div>
            ))}
        </div>
    );
}

/** Mặt chữ, cách đọc và nghĩa. */
export function WordTitle({
    course,
    word,
    size = 'md',
    hideMeaning,
}: {
    course: string;
    word: Word;
    size?: 'md' | 'lg' | 'xl';
    hideMeaning?: boolean;
}) {
    return (
        <div>
            <div className="word-head" style={size !== 'md' ? { justifyContent: 'center' } : undefined}>
                <span className={`term term-${size}`} lang="zh-CN">
                    {word.term}
                </span>
                {showReading(word.term, word.reading) && (
                    <span className="reading" lang="zh-CN" style={{ fontSize: size === 'md' ? 15 : 20 }}>
                        {word.reading}
                    </span>
                )}
                {word.audio && <AudioButton course={course} code={word.audio} label="Nghe từ" size="small" />}
            </div>
            {!hideMeaning && (
                <div className="meaning" style={{ marginTop: 4 }}>
                    {word.meaning}
                </div>
            )}
            {!hideMeaning && word.annotation && (
                <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>
                    {word.annotation}
                </div>
            )}
        </div>
    );
}

/** Một dòng trong danh sách tra từ. */
export function WordRow({
    course,
    word,
    state,
    lesson,
    open,
    onToggle,
    onMark,
    onSave,
    extra,
}: {
    course: string;
    word: Word;
    state: WordState;
    lesson?: string;
    open: boolean;
    onToggle: () => void;
    onMark: (remembered: boolean) => void;
    onSave: () => void;
    extra?: ReactNode;
}) {
    return (
        <div className="word-row">
            <div style={{ minWidth: 0 }}>
                <WordTitle course={course} word={word} />
                <Space size={4} wrap style={{ marginTop: 6 }}>
                    <StatusTag state={state} />
                    {lesson && <Tag bordered={false}>{lesson}</Tag>}
                    {word.page && <Tag bordered={false}>Tr. {word.page}</Tag>}
                    {word.featured && (
                        <Tag color="gold" bordered={false}>
                            Từ trọng tâm
                        </Tag>
                    )}
                    {extra}
                    <Button
                        type="link"
                        size="small"
                        onClick={onToggle}
                        aria-expanded={open}
                        style={{ paddingInline: 4 }}
                    >
                        {open ? 'Thu gọn' : 'Ví dụ & ghi chú'}
                    </Button>
                </Space>
                {open && (
                    <div style={{ marginTop: 10 }}>
                        <WordExtras course={course} word={word} />
                    </div>
                )}
            </div>
            <Space direction="vertical" size={6} align="end">
                <Tooltip title={state.saved ? 'Bỏ khỏi sổ từ' : 'Lưu vào sổ từ'}>
                    <Button
                        shape="circle"
                        icon={state.saved ? <BookFilled style={{ color: 'var(--amber)' }} /> : <BookOutlined />}
                        onClick={onSave}
                        aria-pressed={state.saved}
                        aria-label={state.saved ? 'Bỏ khỏi sổ từ' : 'Lưu vào sổ từ'}
                    />
                </Tooltip>
                <Space.Compact size="small">
                    <Tooltip title="Đánh dấu đã nhớ">
                        <Button
                            icon={<CheckOutlined />}
                            onClick={() => onMark(true)}
                            type={state.status === 1 ? 'primary' : 'default'}
                            aria-label="Đã nhớ"
                        />
                    </Tooltip>
                    <Tooltip title="Đánh dấu cần ôn">
                        <Button
                            icon={<CloseOutlined />}
                            onClick={() => onMark(false)}
                            danger={state.status === 2}
                            type={state.status === 2 ? 'primary' : 'default'}
                            aria-label="Cần ôn"
                        />
                    </Tooltip>
                </Space.Compact>
            </Space>
        </div>
    );
}
