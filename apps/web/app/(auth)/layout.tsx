'use client';
import { CheckCircleFilled } from '@ant-design/icons';
import Link from 'next/link';
import type { ReactNode } from 'react';

export default function AuthLayout({ children }: { children: ReactNode }) {
    return (
        <div className="auth-wrap">
            <aside className="auth-art">
                <Link
                    href="/"
                    style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 12,
                        textDecoration: 'none',
                        color: 'inherit',
                    }}
                >
                    <img src="/icon.svg" alt="" width={40} height={40} style={{ borderRadius: 9 }} />
                    <span style={{ font: '500 20px var(--font-serif)' }}>Study with Jerry</span>
                </Link>
                <div style={{ position: 'relative', zIndex: 1 }}>
                    <span className="page-eyebrow" style={{ color: 'var(--brand)' }}>
                        Tiếng Trung HSK
                    </span>
                    <h1>Tiếng Trung, mỗi ngày một chút.</h1>
                    <p>Hơn 7.500 từ của HSK 1–4, Giáo trình Hán ngữ và 贯通中文, có pinyin, câu ví dụ và giọng đọc.</p>
                    <ul className="auth-points">
                        <li>
                            <CheckCircleFilled /> Lộ trình 30 từ mỗi ngày, tổng ôn cuối tuần
                        </li>
                        <li>
                            <CheckCircleFilled /> Ôn cách quãng 1 · 3 · 7 · 14 · 30 ngày
                        </li>
                        <li>
                            <CheckCircleFilled /> Đồng bộ tiến độ trên mọi thiết bị
                        </li>
                    </ul>
                </div>
                <small style={{ color: '#7c561a', position: 'relative', zIndex: 1 }}>© Study with Jerry</small>
            </aside>
            <main className="auth-panel">
                <div className="auth-box">
                    <Link href="/" className="auth-mobile-brand">
                        <img src="/icon.svg" alt="" />
                        Study with Jerry
                    </Link>
                    {children}
                </div>
            </main>
        </div>
    );
}
