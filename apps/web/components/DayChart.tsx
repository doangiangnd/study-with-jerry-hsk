'use client';
import { type DayTotal, isoOfDay, localDay } from '@swj/shared';
import { Tooltip } from 'antd';
import dayjs from 'dayjs';
import { useMemo } from 'react';
import { formatMinutes } from './ui';

/** Số lượt học mỗi ngày trong N ngày gần nhất; phần màu vàng là từ mới. Nhấn một cột để xem chi tiết ngày đó. */
export function DayChart({
    days,
    span = 30,
    selected,
    onSelect,
}: {
    days: DayTotal[];
    span?: number;
    selected?: string | null;
    onSelect?: (day: string) => void;
}) {
    const series = useMemo(() => {
        const byDay = new Map<string, { answers: number; fresh: number; seconds: number; correct: number }>();
        for (const d of days) {
            const t = byDay.get(d.day) ?? { answers: 0, fresh: 0, seconds: 0, correct: 0 };
            byDay.set(d.day, {
                answers: t.answers + d.answers,
                fresh: t.fresh + d.fresh,
                seconds: t.seconds + d.seconds,
                correct: t.correct + d.correct,
            });
        }
        const today = localDay().number;
        return Array.from({ length: span }, (_, i) => {
            const day = isoOfDay(today - span + 1 + i);
            return { day, ...(byDay.get(day) ?? { answers: 0, fresh: 0, seconds: 0, correct: 0 }) };
        });
    }, [days, span]);
    const max = Math.max(20, ...series.map(s => s.answers));

    return (
        <div>
            <div className="bars" role="list" aria-label={`Số lượt học ${span} ngày gần nhất`}>
                {series.map(s => {
                    const total = (s.answers / max) * 100,
                        fresh = s.answers ? (Math.min(s.fresh, s.answers) / s.answers) * total : 0;
                    return (
                        <Tooltip
                            key={s.day}
                            title={
                                <>
                                    <b>{dayjs(s.day).format('dddd, DD/MM')}</b>
                                    <br />
                                    {s.answers} lượt · {s.fresh} từ mới
                                    <br />
                                    {formatMinutes(s.seconds)}
                                </>
                            }
                        >
                            <button
                                type="button"
                                role="listitem"
                                aria-pressed={selected === s.day}
                                aria-label={`${s.day}: ${s.answers} lượt`}
                                onClick={() => onSelect?.(s.day)}
                            >
                                {s.answers ? (
                                    <>
                                        <i style={{ height: `${total - fresh}%` }} />
                                        {fresh > 0 && (
                                            <i
                                                className="fresh"
                                                style={{
                                                    height: `${fresh}%`,
                                                    borderRadius: total - fresh < 1 ? '4px 4px 2px 2px' : undefined,
                                                }}
                                            />
                                        )}
                                    </>
                                ) : (
                                    <i className="empty" />
                                )}
                            </button>
                        </Tooltip>
                    );
                })}
            </div>
            <div className="bars-axis">
                <span>{dayjs(series[0].day).format('DD/MM')}</span>
                <span>Hôm nay</span>
            </div>
            <div style={{ display: 'flex', gap: 16, marginTop: 8 }}>
                <span className="legend">
                    <i style={{ background: 'var(--brand)' }} />
                    Ôn tập
                </span>
                <span className="legend">
                    <i style={{ background: 'var(--amber)' }} />
                    Từ mới
                </span>
            </div>
        </div>
    );
}
