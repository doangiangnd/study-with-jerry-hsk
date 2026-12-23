import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Providers } from '@/components/Providers';
import './globals.css';

export const metadata: Metadata = {
    title: { default: 'Study with Jerry · Tiếng Trung HSK', template: '%s · Study with Jerry' },
    description:
        'Học tiếng Trung HSK 1-4 và Giáo trình Hán ngữ theo lộ trình 30 từ mỗi ngày, có pinyin, câu ví dụ, giọng đọc và ôn cách quãng.',
    icons: { icon: '/icon.svg', apple: '/icons/apple-touch-icon.png' },
    appleWebApp: { capable: true, title: 'Jerry HSK', statusBarStyle: 'default' },
    robots: { index: false, follow: false },
};

export const viewport: Viewport = {
    width: 'device-width',
    initialScale: 1,
    viewportFit: 'cover',
    themeColor: '#e6c27c',
};

export default function RootLayout({ children }: { children: ReactNode }) {
    return (
        <html lang="vi">
            <body>
                <Providers>{children}</Providers>
            </body>
        </html>
    );
}
