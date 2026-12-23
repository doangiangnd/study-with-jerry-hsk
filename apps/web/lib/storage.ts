/** localStorage có kiểm tra lỗi (trình duyệt riêng tư, hết dung lượng). Mọi khóa của ứng dụng bắt đầu bằng "swj:". */
export function read<T>(key: string): T | null {
    try {
        const raw = localStorage.getItem(key);
        return raw ? (JSON.parse(raw) as T) : null;
    } catch {
        return null;
    }
}

export function write(key: string, value: unknown) {
    try {
        localStorage.setItem(key, JSON.stringify(value));
        return true;
    } catch {
        return false;
    }
}

/** Xóa dữ liệu học còn trên máy của một người (khi đăng xuất), để máy dùng chung không lộ dữ liệu. */
export function forgetUser(userId: number) {
    try {
        for (const key of Object.keys(localStorage))
            if (key.startsWith('swj:') && key.includes(`:u${userId}:`)) localStorage.removeItem(key);
        sessionStorage.removeItem('swj:study');
        sessionStorage.removeItem('swj:exam');
        // Dữ liệu API service worker lưu để dùng khi mất mạng có thông tin cá nhân: xóa cùng lúc.
        if ('caches' in window) void caches.delete('swj-data');
    } catch {
        /* không truy cập được localStorage */
    }
}

export interface Preferences {
    furigana: boolean;
    rate: number;
    autoFlip: boolean;
}

const PREFS = 'swj:prefs';
export const defaultPrefs: Preferences = { furigana: true, rate: 1, autoFlip: false };
export const loadPrefs = (): Preferences => ({ ...defaultPrefs, ...read<Partial<Preferences>>(PREFS) });
export const savePrefs = (p: Preferences) => write(PREFS, p);
