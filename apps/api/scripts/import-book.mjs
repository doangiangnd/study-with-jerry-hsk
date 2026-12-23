// Chuyển dữ liệu một cuốn sách thành khóa học trong prisma/content/<slug>.json. Server tự nạp file này vào database
// ở lần khởi động sau. Trên web, admin dùng trang Quản trị → Sách để nhập thẳng vào database, không cần file này.
//
//   node scripts/import-book.mjs --from <sach.json|sach.json.gz> --slug hsk-5 \
//       --title "HSK 5" --description "Từ vựng HSK 5." [--level "HSK 5"] [--position 20] [--cover /images/x.webp]
//
// Định dạng nguồn và cách chuyển đổi nằm ở packages/shared/src/book.ts (cần build @swj/shared trước).
// Giọng đọc dùng giọng tiếng Trung của thiết bị, không cần file âm thanh.
// Chạy lại với cùng slug sẽ ghi đè: tiến độ học giữ theo thứ tự từ, nên chỉ nên thêm từ vào cuối.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { gunzipSync } from 'node:zlib';
import shared from '@swj/shared';

const { BOOK_SLUG, convertBook } = shared;

const { values: args } = parseArgs({
    options: {
        from: { type: 'string' },
        slug: { type: 'string' },
        title: { type: 'string' },
        description: { type: 'string' },
        level: { type: 'string', default: 'HSK' },
        position: { type: 'string' },
        cover: { type: 'string' },
    },
});

function fail(message) {
    console.error(`import-book: ${message}`);
    process.exit(1);
}

for (const key of ['from', 'slug', 'title', 'description'])
    if (!args[key]) fail(`thiếu --${key}. Xem cách dùng ở đầu file scripts/import-book.mjs.`);
if (!BOOK_SLUG.test(args.slug)) fail('--slug chỉ gồm chữ thường, số và dấu gạch ngang.');
if (args.title.length > 120) fail('--title tối đa 120 ký tự.');

let bytes = readFileSync(args.from);
if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = gunzipSync(bytes);
let source;
try {
    source = JSON.parse(bytes.toString('utf8'));
} catch {
    fail(`${args.from} không phải JSON hoặc gzip của JSON.`);
}

const { course, problems } = convertBook(source, {
    slug: args.slug,
    title: args.title,
    description: args.description,
    level: args.level,
    position: Number(args.position ?? 100),
    ...(args.cover && { cover: args.cover }),
});
if (problems.length) fail(`dữ liệu chưa hợp lệ:\n  ${problems.join('\n  ')}`);

const out = join(import.meta.dirname, '..', 'prisma', 'content', `${args.slug}.json`);
writeFileSync(out, JSON.stringify(course));
console.log(`import-book: ${args.slug} · ${course.lessons.length} bài, ${course.words.length} từ → ${out}`);
