'use client';
import type { Me } from '@swj/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo } from 'react';
import { ApiError, get, post } from './api';
import { dropStores, flushAll } from './progress';
import { forgetUser } from './storage';
import { flushLog } from './study-log';

interface AuthValue {
    me: Me | null;
    loading: boolean;
    refresh: () => Promise<unknown>;
    setMe: (me: Me) => void;
    /** Gửi nốt tiến độ rồi đăng xuất. confirmLoss() được hỏi khi còn phần chưa gửi được. */
    logout: (confirmLoss?: () => Promise<boolean>) => Promise<boolean>;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
    const client = useQueryClient(),
        router = useRouter();
    const query = useQuery({
        queryKey: ['me'],
        queryFn: async () => {
            try {
                return await get<Me>('/api/auth/me');
            } catch (err) {
                if (err instanceof ApiError && err.status === 401) return null;
                throw err;
            }
        },
        staleTime: 60_000,
        retry: (count, err) => !(err instanceof ApiError && err.status < 500) && count < 3,
    });
    const me = query.data ?? null;

    useEffect(() => {
        if (me) document.documentElement.dataset.user = String(me.id);
        else delete document.documentElement.dataset.user;
    }, [me]);

    // Phiên hết hạn hoặc bị đăng xuất từ thiết bị khác: về trang đăng nhập.
    useEffect(() => {
        const onSignedOut = () => client.setQueryData(['me'], null);
        window.addEventListener('swj:signed-out', onSignedOut);
        return () => window.removeEventListener('swj:signed-out', onSignedOut);
    }, [client]);

    const logout = useCallback(
        async (confirmLoss?: () => Promise<boolean>) => {
            if (me) {
                const sent = (await flushAll()) && (await flushLog(me.id));
                if (!sent && confirmLoss && !(await confirmLoss())) return false;
            }
            await post('/api/auth/logout').catch(() => undefined);
            if (me) forgetUser(me.id);
            dropStores();
            client.clear();
            client.setQueryData(['me'], null);
            router.replace('/dang-nhap/');
            return true;
        },
        [client, me, router],
    );

    const value = useMemo<AuthValue>(
        () => ({
            me,
            loading: query.isPending,
            refresh: () => query.refetch(),
            setMe: (m: Me) => client.setQueryData(['me'], m),
            logout,
        }),
        [me, query, client, logout],
    );
    return <AuthContext value={value}>{children}</AuthContext>;
}

export function useAuth() {
    const value = useContext(AuthContext);
    if (!value) throw new Error('useAuth ngoài AuthProvider');
    return value;
}

/** Chỉ nhận đường dẫn nội bộ để quay lại sau khi đăng nhập (chống chuyển hướng sang trang lạ). */
export function safeNext(value: string | null) {
    return value && /^\/(?!\/)[\w\-./?=&%#]*$/.test(value) && !value.startsWith('/dang-nhap') ? value : '/';
}
