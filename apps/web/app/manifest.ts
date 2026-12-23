import type { MetadataRoute } from 'next';

export const dynamic = 'force-static';

/** Cho phép cài lên màn hình chính như một ứng dụng (Android, máy tính; iOS dùng apple-touch-icon). */
export default function manifest(): MetadataRoute.Manifest {
    return {
        id: '/',
        name: 'Study with Jerry · Tiếng Trung HSK',
        short_name: 'Jerry HSK',
        description:
            'Học tiếng Trung HSK theo lộ trình 30 từ mỗi ngày, có pinyin, ôn cách quãng, luyện đề và học cả khi mất mạng.',
        lang: 'vi',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#faf6ec',
        theme_color: '#e6c27c',
        categories: ['education'],
        icons: [
            { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
            { name: 'Khóa học', url: '/khoa-hoc/', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
            { name: 'Kết quả học', url: '/ket-qua/', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
        ],
    };
}
