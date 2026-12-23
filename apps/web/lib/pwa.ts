'use client';
import { useSyncExternalStore } from 'react';

/**
 * Cài ứng dụng (PWA) và học khi mất mạng: đăng ký service worker, bắt lời mời cài đặt của trình duyệt,
 * báo khi có phiên bản mới và khi mất mạng.
 */
interface InstallPrompt extends Event {
    prompt(): Promise<void>;
    userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export interface PwaState {
    /** Trình duyệt cho phép mời cài (Chrome, Edge, Android). */
    canInstall: boolean;
    /** Đang chạy như ứng dụng đã cài. */
    installed: boolean;
    /** iPhone/iPad: chỉ cài được bằng "Thêm vào Màn hình chính" trong Safari. */
    ios: boolean;
    online: boolean;
    /** Đã lưu xong giao diện, mở được khi mất mạng. */
    offlineReady: boolean;
    /** Có phiên bản mới đang chờ. */
    updateReady: boolean;
}

const SERVER: PwaState = {
    canInstall: false,
    installed: false,
    ios: false,
    online: true,
    offlineReady: false,
    updateReady: false,
};
let state = SERVER;
let installEvent: InstallPrompt | null = null;
let waiting: ServiceWorker | null = null;
const listeners = new Set<() => void>();

function set(patch: Partial<PwaState>) {
    state = { ...state, ...patch };
    for (const l of listeners) l();
}

const subscribe = (l: () => void) => {
    listeners.add(l);
    return () => void listeners.delete(l);
};

export const usePwa = () =>
    useSyncExternalStore(
        subscribe,
        () => state,
        () => SERVER,
    );

if (typeof window !== 'undefined') {
    const standalone =
        window.matchMedia('(display-mode: standalone)').matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true;
    state = {
        ...SERVER,
        installed: standalone,
        ios:
            /iphone|ipad|ipod/i.test(navigator.userAgent) ||
            (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1),
        online: navigator.onLine,
    };
    // Lời mời cài chỉ đến một lần, có thể trước khi giao diện sẵn sàng: bắt ngay khi tải file.
    window.addEventListener('beforeinstallprompt', e => {
        e.preventDefault();
        installEvent = e as InstallPrompt;
        set({ canInstall: true });
    });
    window.addEventListener('appinstalled', () => {
        installEvent = null;
        set({ canInstall: false, installed: true });
    });
    window.addEventListener('online', () => reportNetwork(true));
    window.addEventListener('offline', () => reportNetwork(false));
}

let probe: ReturnType<typeof setInterval> | undefined;

/**
 * Trạng thái kết nối theo kết quả gọi API thật, không chỉ navigator.onLine (vẫn báo "có mạng" khi Wi-Fi
 * không vào được Internet hoặc máy chủ không trả lời). Mất kết nối thì thử /healthz định kỳ; có lại thì
 * phát sự kiện swj:online để gửi nốt tiến độ và nhật ký học.
 */
export function reportNetwork(ok: boolean) {
    if (typeof window === 'undefined' || ok === state.online) return;
    set({ online: ok });
    if (ok) {
        clearInterval(probe);
        probe = undefined;
        window.dispatchEvent(new Event('swj:online'));
    } else if (!probe)
        probe = setInterval(() => {
            fetch('/healthz', { cache: 'no-store', signal: AbortSignal.timeout(10_000) })
                .then(r => r.ok && reportNetwork(true))
                .catch(() => undefined);
        }, 15_000);
}

let registered = false;

/** Chỉ chạy ở bản build (next dev không có sw.js). */
export async function registerWorker() {
    if (registered || process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    registered = true;
    try {
        const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' });
        const watch = (w: ServiceWorker | null) =>
            w?.addEventListener('statechange', () => {
                // Đã có bản cũ điều khiển trang: bản mới chờ người dùng đồng ý mới thay.
                if (w.state === 'installed' && navigator.serviceWorker.controller) {
                    waiting = w;
                    set({ updateReady: true });
                }
                if (w.state === 'activated') set({ offlineReady: true });
            });
        if (reg.waiting && navigator.serviceWorker.controller) {
            waiting = reg.waiting;
            set({ updateReady: true });
        }
        if (reg.active) set({ offlineReady: true });
        watch(reg.installing);
        reg.addEventListener('updatefound', () => watch(reg.installing));
        // Ứng dụng đã cài có thể mở nhiều ngày liền: thỉnh thoảng kiểm tra bản mới.
        setInterval(() => !document.hidden && void reg.update().catch(() => undefined), 60 * 60_000);
    } catch {
        registered = false;
    }
}

/** Dùng phiên bản mới: service worker mới tiếp quản rồi tải lại trang. */
export function applyUpdate() {
    if (!waiting) return location.reload();
    let done = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (done) return;
        done = true;
        location.reload();
    });
    waiting.postMessage('skip-waiting');
}

export async function install() {
    if (!installEvent) return false;
    await installEvent.prompt();
    const { outcome } = await installEvent.userChoice;
    installEvent = null;
    set({ canInstall: false });
    return outcome === 'accepted';
}

/** Dung lượng đang dùng để học ngoại tuyến (giao diện, dữ liệu khóa học, âm thanh đã nghe). */
export async function offlineUsage() {
    try {
        const { usage } = (await navigator.storage?.estimate?.()) ?? {};
        return usage ?? null;
    } catch {
        return null;
    }
}

/** Xóa dữ liệu khóa học và âm thanh đã lưu; giao diện vẫn giữ để mở được khi mất mạng. */
export async function clearOfflineData() {
    if (!('caches' in window)) return;
    await Promise.all([caches.delete('swj-data'), caches.delete('swj-audio')]);
}
