'use client';
import { PauseCircleOutlined, SoundOutlined } from '@ant-design/icons';
import type { Example } from '@swj/shared';
import { App, Button, Result, Skeleton, Tooltip } from 'antd';
import { type ReactNode, useEffect, useState } from 'react';
import { audioErrorText, onPlaying, play, playing } from '@/lib/audio';
import { errorText } from '@/lib/errors';

export function PageHeader({
    eyebrow,
    title,
    description,
    extra,
}: {
    eyebrow?: ReactNode;
    title: ReactNode;
    description?: ReactNode;
    extra?: ReactNode;
}) {
    return (
        <div className="page-head">
            <div style={{ minWidth: 0 }}>
                {eyebrow && <span className="page-eyebrow">{eyebrow}</span>}
                <h1 className="page-title" style={{ marginTop: eyebrow ? 8 : 0 }}>
                    {title}
                </h1>
                {description && <p>{description}</p>}
            </div>
            {extra && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{extra}</div>}
        </div>
    );
}

export function StatTile({
    label,
    value,
    hint,
    icon,
    color,
}: {
    label: ReactNode;
    value: ReactNode;
    hint?: ReactNode;
    icon?: ReactNode;
    color?: string;
}) {
    return (
        <div className="stat-tile">
            <span className="label">
                {icon && <span style={{ color }}>{icon}</span>}
                {label}
            </span>
            <span className="value" style={{ color }}>
                {value}
            </span>
            {hint && <span className="hint">{hint}</span>}
        </div>
    );
}

export function Loading({ rows = 6 }: { rows?: number }) {
    return (
        <div className="surface" style={{ padding: 24 }}>
            <Skeleton active paragraph={{ rows }} />
        </div>
    );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
    return (
        <div className="surface">
            <Result
                status="warning"
                title="Chưa tải được dữ liệu"
                subTitle={errorText(error)}
                extra={
                    onRetry && (
                        <Button type="primary" onClick={onRetry}>
                            Thử lại
                        </Button>
                    )
                }
            />
        </div>
    );
}

/** Câu ví dụ tiếng Trung có pinyin (ruby) trên từng từ. */
export function ChineseLine({ parts }: { parts: Example['zh'] }) {
    return (
        <span className="example-ja" lang="zh-CN">
            {parts.map(([text, reading], i) =>
                reading ? (
                    <ruby key={i}>
                        {text}
                        <rt>{reading}</rt>
                    </ruby>
                ) : (
                    <span key={i}>{text}</span>
                ),
            )}
        </span>
    );
}

export function usePlaying() {
    const [value, setValue] = useState<string | null>(null);
    useEffect(() => {
        setValue(playing());
        return onPlaying(setValue);
    }, []);
    return value;
}

/** Nút đọc âm thanh; nhấn lần nữa khi đang phát thì dừng. */
export function AudioButton({
    course,
    code,
    label = 'Nghe',
    size = 'middle',
    text,
}: {
    course: string;
    code: string;
    label?: string;
    size?: 'small' | 'middle' | 'large';
    text?: boolean;
}) {
    const current = usePlaying(),
        { message } = App.useApp(),
        on = current === `${course}:${code}`;
    const click = (e: React.MouseEvent) => {
        e.stopPropagation();
        play(course, code).catch(err => message.error({ content: audioErrorText(err), key: 'audio' }));
    };
    const icon = on ? <PauseCircleOutlined /> : <SoundOutlined />;
    if (text)
        return (
            <Button size={size} icon={icon} onClick={click} aria-pressed={on}>
                {on ? 'Dừng' : label}
            </Button>
        );
    return (
        <Tooltip title={on ? 'Dừng' : label}>
            <Button
                size={size}
                shape="circle"
                icon={icon}
                onClick={click}
                aria-label={on ? 'Dừng' : label}
                aria-pressed={on}
                type={on ? 'primary' : 'default'}
            />
        </Tooltip>
    );
}

export const formatMinutes = (seconds: number) => {
    if (seconds > 0 && seconds < 60) return '<1 phút';
    const m = Math.round(seconds / 60);
    return m < 60 ? `${m} phút` : `${Math.floor(m / 60)} giờ ${m % 60 ? `${m % 60} phút` : ''}`.trim();
};

export const formatNumber = (n: number) => n.toLocaleString('vi-VN');
