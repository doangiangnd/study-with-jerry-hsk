'use client';

/**
 * Giọng đọc tiếng Trung. Mã âm thanh có hai dạng:
 * - 18 ký tự hex: bản ghi mp3 trong gói JSON của khóa (32 gói/khóa, mp3 dạng base64), file tĩnh được trình duyệt giữ lâu.
 * - Còn lại là chính chữ cần đọc: đọc bằng giọng tiếng Trung (zh-CN) có sẵn trên thiết bị (Web Speech API).
 * Chỉ một âm thanh phát tại một thời điểm; nhấn lại đúng nút đang phát thì dừng.
 *
 * Safari (iPhone) chỉ cho phát khi gọi play() ngay trong lúc người dùng nhấn, còn gói âm thanh phải tải
 * vài giây. Vì vậy lần nhấn đầu tiên phát ngay một đoạn im lặng để "mở khóa" thẻ audio; từ đó thẻ này
 * được phép phát cả khi đã chờ tải xong và khi tự đọc ở chế độ Nghe.
 */
type Listener = (playing: string | null) => void;

const packs = new Map<string, Promise<Record<string, string>>>();
const listeners = new Set<Listener>();
/** WAV im lặng 10 ms. */
const SILENT =
    'data:audio/wav;base64,UklGRnQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YVAAAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA==';

let audio: HTMLAudioElement | null = null,
    current: string | null = null,
    rate = 1,
    ticket = 0,
    unlocked = false,
    /** Đang tải gói: bỏ qua sự kiện dừng của đoạn im lặng để nút vẫn hiện trạng thái đang phát. */
    loading = false,
    blobUrl: string | null = null;

function element() {
    if (!audio) {
        audio = new Audio();
        audio.preload = 'none';
        const done = () => {
            if (!loading) setCurrent(null);
        };
        audio.addEventListener('ended', done);
        audio.addEventListener('pause', done);
        audio.addEventListener('error', done);
    }
    return audio;
}

/** Gọi đồng bộ trong lúc người dùng nhấn (trước mọi await). */
function unlock(el: HTMLAudioElement) {
    if (unlocked) return;
    unlocked = true;
    el.src = SILENT;
    el.play().catch((err: unknown) => {
        // AbortError: âm thanh thật đã thay chỗ đoạn im lặng, thẻ vẫn được mở khóa.
        if (!(err instanceof DOMException && err.name === 'AbortError')) unlocked = false;
    });
}

/** base64 → URL blob: nhẹ hơn data URL dài vài trăm KB, và Safari phát ổn định hơn. */
function toUrl(base64: string) {
    const bin = atob(base64),
        bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    if (blobUrl) URL.revokeObjectURL(blobUrl);
    blobUrl = URL.createObjectURL(new Blob([bytes], { type: 'audio/mpeg' }));
    return blobUrl;
}

/** Lỗi phát âm thanh kèm lý do, để báo đúng cho người học. */
export class AudioError extends Error {
    constructor(readonly reason: 'network' | 'blocked' | 'missing' | 'decode' | 'voice') {
        super(reason);
    }
}

export function audioErrorText(err: unknown): string {
    if (!(err instanceof AudioError)) return 'Chưa phát được âm thanh. Thử lại sau.';
    switch (err.reason) {
        case 'network':
            return 'Chưa tải được âm thanh. Kiểm tra mạng rồi thử lại.';
        case 'blocked':
            return 'Trình duyệt chưa cho phát âm thanh. Nhấn nút nghe lần nữa.';
        case 'missing':
            return 'Từ này chưa có âm thanh.';
        case 'decode':
            return 'Thiết bị không phát được âm thanh này.';
        case 'voice':
            return 'Trình duyệt này chưa có giọng đọc tiếng Trung. Thử Chrome, Safari hoặc Edge bản mới.';
    }
}

function setCurrent(value: string | null) {
    current = value;
    for (const l of listeners) l(value);
}

function pack(course: string, code: string) {
    const group = parseInt(code.slice(0, 2), 16) >> 3,
        id = `${course}/${group}`;
    let task = packs.get(id);
    if (!task) {
        task = fetch(`/audio/${course}/${group}.json`)
            .catch(() => {
                throw new AudioError('network');
            })
            .then(r => {
                if (!r.ok) throw new AudioError('network');
                return r.json() as Promise<Record<string, string>>;
            });
        task.catch(() => packs.delete(id));
        packs.set(id, task);
        // Giữ tối đa 4 gói trong bộ nhớ.
        if (packs.size > 4) packs.delete(packs.keys().next().value!);
    }
    return task;
}

const PACKED = /^[0-9a-f]{18}$/;

const synth = () => (typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null);

let voices: SpeechSynthesisVoice[] = [];
function chineseVoice() {
    const s = synth();
    if (!s) return null;
    if (!voices.length) voices = s.getVoices();
    const zh = voices.filter(v => /^zh|^cmn/i.test(v.lang));
    const score = (v: SpeechSynthesisVoice) =>
        (/zh[-_]CN|cmn/i.test(v.lang) ? 4 : /TW|HK/i.test(v.lang) ? 0 : 2) +
        (v.localService ? 1 : 0) +
        (/natural|premium|enhanced/i.test(v.name) ? 2 : 0);
    return zh.sort((a, b) => score(b) - score(a))[0] ?? null;
}
if (typeof window !== 'undefined')
    synth()?.addEventListener?.('voiceschanged', () => {
        voices = synth()?.getVoices() ?? [];
    });

/** Đọc chữ bằng giọng tiếng Trung của thiết bị. Phải gọi đồng bộ trong lúc người dùng nhấn ở lần đầu (iPhone). */
function speak(id: string, text: string) {
    const s = synth();
    if (!s) throw new AudioError('voice');
    if (current === id && s.speaking) {
        s.cancel();
        setCurrent(null);
        return;
    }
    const mine = ++ticket;
    loading = false;
    audio?.pause();
    s.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'zh-CN';
    const v = chineseVoice();
    if (v) u.voice = v;
    // Giọng tổng hợp đọc hơi nhanh với người mới học.
    u.rate = Math.min(2, 0.85 * rate);
    const done = () => {
        if (mine === ticket) setCurrent(null);
    };
    u.onend = done;
    u.onerror = done;
    setCurrent(id);
    s.speak(u);
}

/** Phát âm thanh; lỗi ném ra là AudioError. Bị âm thanh khác chen ngang thì kết thúc êm, không lỗi. */
export async function play(course: string, code: string) {
    if (!PACKED.test(code)) return speak(`${course}:${code}`, code);
    synth()?.cancel();
    const el = element(),
        id = `${course}:${code}`;
    if (current === id && !el.paused) {
        el.pause();
        return;
    }
    const mine = ++ticket;
    loading = true;
    el.pause();
    unlock(el);
    setCurrent(id);
    let data: Record<string, string>;
    try {
        data = await pack(course, code);
    } catch (err) {
        if (mine === ticket) {
            loading = false;
            setCurrent(null);
        }
        throw err;
    }
    if (mine !== ticket) return;
    loading = false;
    if (!data[code]) {
        setCurrent(null);
        throw new AudioError('missing');
    }
    el.src = toUrl(data[code]);
    el.playbackRate = rate;
    el.preservesPitch = true;
    setCurrent(id);
    try {
        await el.play();
    } catch (err) {
        // Bị lần nhấn khác hoặc stop() chen ngang.
        if (mine !== ticket || (err instanceof DOMException && err.name === 'AbortError')) return;
        setCurrent(null);
        throw new AudioError(err instanceof DOMException && err.name === 'NotAllowedError' ? 'blocked' : 'decode');
    }
}

export function stop() {
    ticket++;
    loading = false;
    audio?.pause();
    synth()?.cancel();
    setCurrent(null);
}

export function setRate(value: number) {
    rate = value;
    if (audio) audio.playbackRate = value;
}

export function onPlaying(listener: Listener) {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

export const playing = () => current;
