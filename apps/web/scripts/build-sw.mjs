// Sau "next build": ghi out/sw.js với danh sách file cần lưu sẵn và phiên bản theo nội dung bản build.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const out = join(root, 'out');
// Âm thanh (hàng trăm MB) chỉ lưu khi nghe; PDF tải riêng; trang lỗi không cần.
const SKIP = /^(audio|files|404|_not-found)(\/|$)|^404\.html$|^sw\.js$/;

function walk(dir) {
    return readdirSync(dir).flatMap(name => {
        const full = join(dir, name);
        return statSync(full).isDirectory() ? walk(full) : [full];
    });
}

const files = walk(out)
    .map(f => relative(out, f).split(sep).join('/'))
    .filter(f => !SKIP.test(f))
    .sort();
const hash = createHash('sha256');
for (const f of files) hash.update(f).update(readFileSync(join(out, f)));
const version = hash.digest('hex').slice(0, 12);

// Trang HTML lưu theo đường dẫn (x/index.html → /x/), các file khác theo đúng tên.
const urls = files.map(f => (f === 'index.html' ? '/' : f.endsWith('/index.html') ? `/${f.slice(0, -10)}` : `/${f}`));
const template = readFileSync(join(root, 'scripts', 'sw-template.js'), 'utf8');
const sw = template
    .replace("'__VERSION__'", JSON.stringify(version))
    .replace('/*__PRECACHE__*/ []', JSON.stringify(urls));
writeFileSync(join(out, 'sw.js'), sw);
console.log(`sw.js: phiên bản ${version}, lưu sẵn ${urls.length} file`);
