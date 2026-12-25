import { readFileSync } from 'node:fs';

/**
 * Đọc giá trị JSON gán cho một biến trong file JS của gói website (const a=…,b=… hoặc mọi Object.assign(a,…)).
 * Chỉ tách phần JSON ra để đọc, không chạy file nào của gói.
 */
export function grab(path, name, assign = false) {
    const src = readFileSync(path, 'utf8');
    const keys = assign ? [`Object.assign(${name},`] : [`const ${name}=`, `,${name}=`];
    const key = keys.find(k => src.includes(k));
    const found = [];
    for (let from = 0; key;) {
        const start = src.indexOf(key, from);
        if (start < 0) break;
        const i = start + key.length;
        let depth = 0,
            quote = null,
            k = i;
        for (; k < src.length; k++) {
            const c = src[k];
            if (quote) {
                if (c === '\\') k++;
                else if (c === quote) quote = null;
            } else if (c === '"') quote = c;
            else if (c === '[' || c === '{') depth++;
            else if ((c === ']' || c === '}') && !--depth) break;
        }
        found.push(JSON.parse(src.slice(i, k + 1)));
        from = k;
        if (!assign) break;
    }
    if (!found.length) throw new Error(`không thấy ${name} trong ${path}`);
    return assign ? found : found[0];
}
