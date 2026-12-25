'use client';

/**
 * Giọng đọc tiếng Trung. Mã âm thanh có hai dạng:
 * - "#<số> <chữ>": file /audio/tu/<số>.mp3 (phát âm từ trong bảng từ HSK 3.0). Không tải được thì đọc phần chữ.
 * - Còn lại là chính chữ cần đọc: đọc bằng giọng tiếng Trung (zh-CN) có sẵn trên thiết bị (Web Speech API).
 * Chỉ một âm thanh phát tại một thời điểm; nhấn lại đúng nút đang phát thì dừng.
 *
 * Safari (iPhone) chỉ cho phát khi gọi play() ngay trong lúc người dùng nhấn, còn file phải tải một lúc.
 * Vì vậy lần nhấn đầu tiên phát ngay một đoạn im lặng để "mở khóa" thẻ audio; từ đó thẻ này
 * được phép phát cả khi đã chờ tải xong và khi tự đọc ở chế độ Nghe.
 */
import { parseMp3Code } from '@swj/shared';

type Listener = (playing: string | null) => void;

const files = new Map<number, Promise<Blob>>();
const listeners = new Set<Listener>();
/** WAV im lặng 10 ms. */
const SILENT =
    'data:audio/wav;base64,UklGRnQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YVAAAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA==';

let audio: HTMLAudioElement | null = null,
    current: string | null = null,
    rate = 1,
    ticket = 0,
    unlocked = false,
    /** Đang tải file: bỏ qua sự kiện dừng của đoạn im lặng để nút vẫn hiện trạng thái đang phát. */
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

function toUrl(blob: Blob) {
    if (blobUrl) URL.revokeObjectURL(blobUrl);
    blobUrl = URL.createObjectURL(blob);
    return blobUrl;
}

/** Lỗi phát âm thanh kèm lý do, để báo đúng cho người học. */
export class AudioError extends Error {
    constructor(readonly reason: 'blocked' | 'decode' | 'voice') {
        super(reason);
    }
}

export function audioErrorText(err: unknown): string {
    if (!(err instanceof AudioError)) return 'Chưa phát được âm thanh. Thử lại sau.';
    switch (err.reason) {
        case 'blocked':
            return 'Trình duyệt chưa cho phát âm thanh. Nhấn nút nghe lần nữa.';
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

/** Tải qua fetch (không gán thẳng src) để service worker lưu được cả file, dùng khi mất mạng. */
function load(num: number) {
    let task = files.get(num);
    if (!task) {
        task = fetch(`/audio/tu/${num}.mp3`).then(r => {
            if (!r.ok) throw new Error(`audio ${r.status}`);
            return r.blob();
        });
        task.catch(() => files.delete(num));
        files.set(num, task);
        if (files.size > 200) files.delete(files.keys().next().value!);
    }
    return task;
}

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
    const v = chineseVoice();
    const done = () => {
        if (mine === ticket) setCurrent(null);
    };
    // Đọc từng câu: Chrome tự ngắt một đoạn dài sau khoảng 15 giây.
    const sentences = text.match(/[^。！？；\n]+[。！？；\n]*[”’」』）]*/g) ?? [text];
    setCurrent(id);
    sentences.forEach((sentence, i) => {
        const u = new SpeechSynthesisUtterance(sentence);
        u.lang = 'zh-CN';
        if (v) u.voice = v;
        // Giọng tổng hợp đọc hơi nhanh với người mới học.
        u.rate = Math.min(2, 0.85 * rate);
        if (i === sentences.length - 1) u.onend = done;
        u.onerror = done;
        s.speak(u);
    });
}

/** Phát âm thanh; lỗi ném ra là AudioError. Bị âm thanh khác chen ngang thì kết thúc êm, không lỗi. */
export async function play(course: string, code: string) {
    const id = `${course}:${code}`,
        file = parseMp3Code(code);
    if (!file) return speak(id, code);
    synth()?.cancel();
    const el = element();
    if (current === id && !el.paused) {
        el.pause();
        return;
    }
    const mine = ++ticket;
    loading = true;
    el.pause();
    unlock(el);
    setCurrent(id);
    let blob: Blob;
    try {
        blob = await load(file.num);
    } catch {
        // Mất mạng hoặc thiếu file: đọc bằng giọng của thiết bị.
        if (mine !== ticket) return;
        loading = false;
        setCurrent(null);
        return speak(id, file.text);
    }
    if (mine !== ticket) return;
    loading = false;
    el.src = toUrl(blob);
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
