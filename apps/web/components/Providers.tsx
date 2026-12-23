'use client';
import { AntdRegistry } from '@ant-design/nextjs-registry';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App, ConfigProvider, type ThemeConfig } from 'antd';
import viVN from 'antd/locale/vi_VN';
import dayjs from 'dayjs';
import 'dayjs/locale/vi';
import { type ReactNode, useState } from 'react';
import { ApiError } from '@/lib/api';
import { AuthProvider } from '@/lib/auth';
import { PwaRuntime } from './Pwa';

dayjs.locale('vi');

export const colors = {
    brand: '#9a6a1d',
    brandDark: '#4a3510',
    gold: '#e6c27c',
    accent: '#c4472f',
    amber: '#c4621f',
    paper: '#faf6ec',
    ink: '#33291a',
    muted: '#75684f',
};

const theme: ThemeConfig = {
    cssVar: { key: 'swj' },
    token: {
        colorPrimary: colors.brand,
        colorInfo: colors.brand,
        colorSuccess: '#6b7d2e',
        colorWarning: colors.amber,
        colorError: colors.accent,
        colorLink: colors.brand,
        colorText: colors.ink,
        colorTextSecondary: colors.muted,
        colorBgLayout: colors.paper,
        borderRadius: 10,
        borderRadiusLG: 14,
        fontFamily: 'var(--font-sans)',
        fontSize: 15,
        controlHeight: 38,
        controlHeightLG: 46,
        wireframe: false,
    },
    components: {
        Layout: {
            siderBg: colors.gold,
            headerBg: 'rgba(255,252,244,0.88)',
            bodyBg: colors.paper,
            headerPadding: '0 24px',
            headerHeight: 64,
        },
        Menu: {
            itemBg: 'transparent',
            itemColor: '#5c3f12',
            itemHoverColor: colors.brandDark,
            itemHoverBg: 'rgba(255,255,255,0.4)',
            itemSelectedColor: colors.brandDark,
            itemSelectedBg: 'rgba(255,255,255,0.7)',
            itemBorderRadius: 10,
            itemHeight: 44,
        },
        Card: { headerFontSize: 17 },
        Button: { fontWeight: 600, primaryShadow: 'none' },
        Statistic: { contentFontSize: 26 },
        Tabs: { titleFontSize: 15 },
    },
};

/** Thư viện giao diện, ngôn ngữ, dữ liệu từ server và đăng nhập dùng chung cho mọi trang. */
export function Providers({ children }: { children: ReactNode }) {
    const [client] = useState(
        () =>
            new QueryClient({
                defaultOptions: {
                    queries: {
                        // Mất mạng vẫn gọi thử một lần: service worker trả dữ liệu đã lưu nếu có.
                        networkMode: 'offlineFirst',
                        refetchOnWindowFocus: true,
                        retry: (count, err) =>
                            !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2,
                    },
                },
            }),
    );
    return (
        <AntdRegistry>
            <ConfigProvider theme={theme} locale={viVN}>
                <App>
                    <QueryClientProvider client={client}>
                        <AuthProvider>{children}</AuthProvider>
                        <PwaRuntime />
                    </QueryClientProvider>
                </App>
            </ConfigProvider>
        </AntdRegistry>
    );
}
