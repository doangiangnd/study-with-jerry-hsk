import type { NextConfig } from 'next';

const production = process.env.NODE_ENV === 'production';

/**
 * Giao diện được build thành trang tĩnh (out/) và do NestJS phục vụ cùng tên miền với API: một service duy nhất,
 * cookie đăng nhập không phải đi qua tên miền khác. Khi chạy dev, /api được chuyển tới NestJS ở cổng 3000.
 */
const config: NextConfig = {
    output: production ? 'export' : undefined,
    trailingSlash: true,
    reactStrictMode: true,
    poweredByHeader: false,
    images: { unoptimized: true },
    transpilePackages: ['@swj/shared'],
    ...(!production && {
        // /api không có dấu / cuối: không để Next chuyển hướng trước khi chuyển tiếp sang NestJS.
        skipTrailingSlashRedirect: true,
        rewrites: async () => [{ source: '/api/:path*', destination: 'http://localhost:3000/api/:path*' }],
    }),
};

export default config;
