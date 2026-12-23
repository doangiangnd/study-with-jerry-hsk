/**
 * Pinyin có dấu thanh: tách âm tiết, đổi thanh (tạo đáp án nhiễu) và ghép pinyin của cả câu lên từng chữ Hán.
 */

const INITIALS = [
    'zh',
    'ch',
    'sh',
    'b',
    'p',
    'm',
    'f',
    'd',
    't',
    'n',
    'l',
    'g',
    'k',
    'h',
    'j',
    'q',
    'x',
    'r',
    'z',
    'c',
    's',
    'y',
    'w',
    '',
];
const FINALS = [
    'a',
    'o',
    'e',
    'i',
    'u',
    'ü',
    'ai',
    'ei',
    'ao',
    'ou',
    'an',
    'en',
    'ang',
    'eng',
    'ong',
    'er',
    'ia',
    'ie',
    'iao',
    'iu',
    'ian',
    'in',
    'iang',
    'ing',
    'iong',
    'ua',
    'uo',
    'uai',
    'ui',
    'uan',
    'un',
    'uang',
    'üe',
    'üan',
    'ün',
    'ue',
    'van',
    'ê',
];
/** Mọi tổ hợp phụ âm đầu + vần (rộng hơn bảng chuẩn một chút, đủ để tách đúng pinyin thật). */
const SYLLABLES = new Set<string>();
for (const i of INITIALS) for (const f of FINALS) SYLLABLES.add(i + f);
for (const s of ['m', 'n', 'ng', 'hm', 'hng', 'r']) SYLLABLES.add(s);
const LONGEST = 6;

const TONE_MARKS = /[̀́̄̌]/g;
const MARK = ['', '̄', '́', '̌', '̀'];

/** Bỏ dấu thanh, giữ ü. */
export const toneless = (s: string) => s.normalize('NFD').replace(TONE_MARKS, '').normalize('NFC');

/** Thanh của âm tiết: 1-4, 0 là thanh nhẹ. */
export function toneOf(syllable: string) {
    const d = syllable.normalize('NFD');
    for (let t = 1; t <= 4; t++) if (d.includes(MARK[t])) return t;
    return 0;
}

/** Đặt dấu thanh theo quy tắc: a, e trước; ou đặt trên o; còn lại đặt trên nguyên âm cuối. */
export function withTone(syllable: string, tone: number) {
    const base = toneless(syllable);
    if (!tone) return base;
    const lower = base.toLowerCase();
    let at = lower.search(/[ae]/);
    if (at < 0) at = lower.indexOf('ou');
    if (at < 0) {
        for (let i = lower.length - 1; i >= 0; i--)
            if ('iouü'.includes(lower[i])) {
                at = i;
                break;
            }
    }
    if (at < 0) return base;
    return (base.slice(0, at + 1) + MARK[tone]).normalize('NFC') + base.slice(at + 1);
}

/** Tách một cụm pinyin liền (lǎoshī) thành âm tiết, giữ dấu. Không tách được thì trả null. */
export function splitSyllables(word: string): string[] | null {
    const chars = [...word.replace(/[’']/g, "'")];
    const base = chars.map(c => toneless(c).toLowerCase());
    const n = chars.length;
    // best[i]: cách tách đoạn từ i tới hết với ít âm tiết nhất.
    const best: (number[] | null)[] = Array(n + 1).fill(null);
    best[n] = [];
    for (let i = n - 1; i >= 0; i--) {
        if (base[i] === "'") {
            best[i] = best[i + 1];
            continue;
        }
        for (let len = Math.min(LONGEST, n - i); len >= 1; len--) {
            const piece = base.slice(i, i + len).join('');
            const rest = best[i + len];
            if (rest && SYLLABLES.has(piece) && (!best[i] || rest.length + 1 < best[i]!.length))
                best[i] = [len, ...rest];
        }
    }
    const lens = best[0];
    if (!lens) return null;
    const out: string[] = [];
    let i = 0;
    for (const len of lens) {
        while (base[i] === "'") i++;
        out.push(chars.slice(i, i + len).join(''));
        i += len;
    }
    return out;
}

/** Số âm tiết của cách đọc (không tách được thì đếm theo khoảng trắng). */
export function syllableCount(reading: string) {
    return reading
        .split(/[^\p{L}\p{M}'’]+/u)
        .filter(Boolean)
        .reduce((n, w) => n + (splitSyllables(w)?.length ?? 1), 0);
}

const HAN = /\p{Script=Han}/u;

/**
 * Ghép pinyin của cả câu lên chữ Hán: "老师，您好！" + "lǎoshī, nín hǎo!" → [["老师","lǎoshī"],["，"],["您","nín"],["好","hǎo"],["！"]].
 * Mỗi cụm pinyin liền nhau thành một đoạn. Số âm tiết không khớp số chữ Hán thì trả null.
 */
export function rubyFromPinyin(zh: string, py: string): [string, string?][] | null {
    const words = py.match(/[\p{L}\p{M}'’]+/gu) ?? [];
    const groups: string[][] = [];
    for (const w of words) {
        const s = splitSyllables(w);
        if (!s) return null;
        groups.push(s);
    }
    const chars = [...zh];
    const han = chars.filter(c => HAN.test(c)).length;
    if (!han || han !== groups.reduce((n, g) => n + g.length, 0)) return null;
    const out: [string, string?][] = [];
    let g = 0,
        k = 0,
        text = '',
        ruby: string[] = [];
    const flush = () => {
        if (text) out.push([text, ruby.join('')]);
        text = '';
        ruby = [];
    };
    for (const c of chars) {
        if (!HAN.test(c)) {
            flush();
            const last = out[out.length - 1];
            if (last && last.length === 1) last[0] += c;
            else out.push([c]);
            continue;
        }
        text += c;
        ruby.push(groups[g][k]);
        if (++k === groups[g].length) {
            flush();
            g++;
            k = 0;
        }
    }
    flush();
    return out;
}

const SWAPS: [RegExp, string][] = [
    [/^zh/, 'z'],
    [/^ch/, 'c'],
    [/^sh/, 's'],
    [/^z(?!h)/, 'zh'],
    [/^c(?!h)/, 'ch'],
    [/^s(?!h)/, 'sh'],
    [/^n/, 'l'],
    [/^l/, 'n'],
    [/^q/, 'j'],
    [/^j/, 'q'],
    [/^b/, 'p'],
    [/^p/, 'b'],
    [/^d/, 't'],
    [/^t/, 'd'],
    [/^g/, 'k'],
    [/^k/, 'g'],
    [/ang$/, 'an'],
    [/an$/, 'ang'],
    [/eng$/, 'en'],
    [/en$/, 'eng'],
    [/ing$/, 'in'],
    [/in$/, 'ing'],
];

/** Cách đọc sai dễ nhầm: đổi thanh của một âm tiết, hoặc đổi phụ âm/vần gần giống (zh ↔ z, an ↔ ang…). */
export function pinyinVariants(reading: string) {
    const words = reading.split(' ');
    const syl = words.map(w => splitSyllables(w));
    if (syl.some(s => !s)) return [];
    const out = new Set<string>();
    const build = (wi: number, si: number, value: string) =>
        words.map((w, i) => (i === wi ? syl[i]!.map((s, j) => (j === si ? value : s)).join('') : w)).join(' ');
    syl.forEach((list, wi) =>
        list!.forEach((s, si) => {
            const tone = toneOf(s);
            for (let t = 0; t <= 4; t++) if (t !== tone && (t || si > 0)) out.add(build(wi, si, withTone(s, t)));
            const base = toneless(s);
            for (const [from, to] of SWAPS) {
                if (!from.test(base)) continue;
                const changed = base.replace(from, to);
                if (SYLLABLES.has(changed) && changed !== base) out.add(build(wi, si, withTone(changed, tone)));
            }
        }),
    );
    out.delete(reading);
    return [...out];
}
