import { reportNetwork } from './pwa';

/** Lỗi từ API: status HTTP và mã lỗi (message) do server trả về, ví dụ "login", "csrf", "username-taken". */
export class ApiError extends Error {
    constructor(
        readonly status: number,
        readonly code: string,
        readonly field?: string,
    ) {
        super(code);
    }
}

const SAFE = new Set(['GET', 'HEAD']);

function csrfToken() {
    const match = document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]+)/);
    return match ? decodeURIComponent(match[1]) : '';
}

async function ensureCsrf() {
    if (!csrfToken()) await fetch('/api/auth/csrf', { credentials: 'same-origin', cache: 'no-store' });
}

interface Options {
    body?: unknown;
    /** Gửi được cả khi đang đóng trang (giới hạn 64 KB). */
    keepalive?: boolean;
    signal?: AbortSignal;
    headers?: Record<string, string>;
}

/**
 * Gọi API cùng tên miền: cookie đăng nhập httpOnly tự đi kèm, request ghi dữ liệu gửi kèm X-XSRF-TOKEN.
 * Mã CSRF hết hạn (403 csrf) thì lấy mã mới và thử lại một lần.
 */
export async function api<T>(
    method: string,
    path: string,
    { body, keepalive, signal, headers = {} }: Options = {},
    retried = false,
): Promise<T> {
    if (!SAFE.has(method)) await ensureCsrf();
    let res: Response;
    try {
        res = await fetch(path, {
            method,
            credentials: 'same-origin',
            cache: 'no-store',
            keepalive,
            signal: signal ?? AbortSignal.timeout(20_000),
            headers: {
                ...(body !== undefined && { 'Content-Type': 'application/json' }),
                ...(!SAFE.has(method) && { 'X-XSRF-TOKEN': csrfToken() }),
                ...headers,
            },
            body: body === undefined ? undefined : JSON.stringify(body),
        });
    } catch (err) {
        if (!signal?.aborted) reportNetwork(false);
        throw new ApiError(0, (err as Error).name === 'TimeoutError' ? 'timeout' : 'network');
    }
    // Service worker trả bản đã lưu khi không gọi được máy chủ.
    reportNetwork(!res.headers.has('X-SWJ-Offline'));
    if (res.status === 204) return undefined as T;
    const data = await res.json().catch(() => null);
    if (res.ok) return data as T;
    const code =
        typeof data?.message === 'string'
            ? data.message
            : Array.isArray(data?.message)
              ? String(data.message[0])
              : 'http-' + res.status;
    if (res.status === 403 && code === 'csrf' && !retried)
        return api(method, path, { body, keepalive, signal, headers }, true);
    if (res.status === 401 && code === 'unauthenticated' && typeof window !== 'undefined')
        window.dispatchEvent(new Event('swj:signed-out'));
    throw new ApiError(res.status, code, data?.field);
}

export const get = <T>(path: string, signal?: AbortSignal) => api<T>('GET', path, { signal });
export const post = <T>(path: string, body: unknown = {}) => api<T>('POST', path, { body });
export const patch = <T>(path: string, body: unknown) => api<T>('PATCH', path, { body });
export const del = <T>(path: string) => api<T>('DELETE', path);
