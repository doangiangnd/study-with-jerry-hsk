// Tạo các khóa học tiếng Trung trong prisma/content/ từ gói website "Study with Jerry · Tiếng Trung HSK" cũ.
//
//   node scripts/import-hsk.mjs --from <thư mục Study-with-Jerry>
//
// Chỉ đọc dữ liệu: các file public/*.js chứa biến dạng JSON (const lessons=[...]), script tách phần JSON ra để
// đọc, không chạy file nào của gói. Ảnh trang sách, âm thanh M4A và mã giao diện cũ không được dùng.
//
// Khóa tạo ra: HSK 1-4 (giáo trình HSK 3.0), Từ vựng HSK 3.0, Ngữ pháp HSK 3.0, Giáo trình Hán ngữ 1-6, 贯通中文.
// Câu ví dụ lấy từ hội thoại, ngữ pháp và bài đọc của cả gói: ưu tiên câu cùng bài, có đúng từ đang học, câu ngắn.
// Chạy lại sẽ ghi đè file; tiến độ học giữ theo thứ tự từ trong khóa.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import shared from '@swj/shared';

const { convertBook, sentenceSegments } = shared;
const { values: args } = parseArgs({ options: { from: { type: 'string' } } });
if (!args.from) {
    console.error('import-hsk: thiếu --from <thư mục Study-with-Jerry>.');
    process.exit(1);
}
const PUBLIC = join(args.from, 'public');
const OUT = join(import.meta.dirname, '..', 'prisma', 'content');

/** Đọc giá trị JSON gán cho một biến trong file JS (const name=… hoặc mọi Object.assign(name,…)). */
function grab(file, name, assign = false) {
    const src = readFileSync(join(PUBLIC, file), 'utf8');
    const key = assign ? `Object.assign(${name},` : `const ${name}=`;
    const found = [];
    for (let from = 0; ;) {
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
    if (!found.length) throw new Error(`không thấy ${name} trong ${file}`);
    return assign ? found : found[0];
}

const lessons = grab('course.js', 'lessons'),
    parts = grab('course.js', 'parts'),
    officialWords = grab('course.js', 'officialWords'),
    officialGrammar = grab('course.js', 'officialGrammar'),
    pronunciation = grab('course.js', 'pronunciationExamples'),
    studyData = grab('study-data.js', 'studyData'),
    hxCourse = grab('deep-data.js', 'hxCourse'),
    hxWords = grab('deep-data.js', 'hxWords'),
    gtUnits = grab('gtdata.js', 'gtUnits');

// ---------- Kho câu ví dụ ----------

const HAN = /\p{Script=Han}/u;
/** Từ đã chia sẵn [chữ, pinyin, …] → đoạn; dấu câu liền nhau gộp một đoạn. */
function fromTokens(tokens) {
    const out = [];
    for (const [hz, py] of tokens) {
        if (!hz) continue;
        const last = out[out.length - 1];
        if (!py || !HAN.test(hz)) {
            if (last && last.length === 1) last[0] += hz;
            else out.push([hz]);
        } else out.push([hz, py.trim()]);
    }
    return out;
}

const sentences = [];
const seen = new Set();
/** course/lesson: nơi câu xuất hiện, để ưu tiên câu cùng bài với từ. */
function addSentence(zh, vi, course, lesson) {
    const text = zh.map(p => p[0]).join('');
    if (!text || !vi || !HAN.test(text) || seen.has(text)) return;
    seen.add(text);
    sentences.push({ zh, vi: vi.trim(), text, course, lesson, tokens: new Set(zh.map(p => p[0])) });
}

for (const l of lessons) {
    const course = `hsk-${l.level}`,
        code = String(l.no);
    for (const track of l.talk ?? [])
        for (const line of track[2] ?? []) addSentence(fromTokens(line[0].map(i => parts[i])), line[2], course, code);
    if (l.ex) addSentence(sentenceSegments(l.ex, l.py), l.tr, course, code);
    for (const g of l.gr ?? []) addSentence(sentenceSegments(g[2], g[4]), g[3], course, code);
}
const hanNguBook = [];
{
    // Sáu quyển Hán ngữ nối tiếp nhau; số trang bắt đầu lại ở mỗi quyển.
    let book = 1,
        last = 0;
    hxCourse.forEach(([words], i) => {
        const page = words[0]?.[3] ?? last;
        if (i && page < last - 40) book++;
        last = Math.max(...words.map(w => w[3] ?? 0));
        hanNguBook.push(book);
    });
}
hxCourse.forEach(([, , lines], i) => {
    for (const line of lines ?? [])
        addSentence(fromTokens(line[4].map(k => hxWords[k])), line[3], `han-ngu-${hanNguBook[i]}`, String(i + 1));
});
studyData.forEach((d, i) => {
    for (const s of d[2] ?? [])
        addSentence(sentenceSegments(s[0], s[1]), s[2], `han-ngu-${hanNguBook[i]}`, String(i + 1));
});
for (const u of gtUnits)
    for (const talk of u.talks ?? [])
        for (const t of talk) addSentence(sentenceSegments(t[1], t[2]), t[3], 'quan-thong', String(u.n));
for (const g of officialGrammar) {
    const ex = g[4];
    if (Array.isArray(ex)) addSentence(sentenceSegments(ex[2], ex[4]), ex[3], 'ngu-phap-hsk', String(g[0]));
}
for (const [zh, py, vi] of Object.values(pronunciation)) addSentence(sentenceSegments(zh, py), vi, '', '');

/** Tối đa 2 câu chứa từ: cùng bài > có đúng từ đó (không phải một phần của từ khác) > cùng khóa > câu ngắn. */
function examplesFor(term, course, lesson) {
    const key = term.replace(/[…·\s]/g, '');
    if (!key || !HAN.test(key)) return [];
    const found = sentences.filter(s => s.text.includes(key) && s.text.length <= 80);
    const short = found.filter(s => s.text.length <= 32);
    return (short.length >= 2 ? short : found)
        .map(s => ({
            s,
            score:
                (s.course === course && s.lesson === lesson ? 8 : 0) +
                (s.tokens.has(key) ? 4 : 0) +
                (s.course === course ? 2 : 0) -
                s.text.length / 12,
        }))
        .sort((a, b) => b.score - a.score)
        .slice(0, 2)
        .map(({ s }) => ({ parts: s.zh, vi: s.vi }));
}

// ---------- Từ loại, cấp HSK ----------

const official = new Map();
for (const w of officialWords)
    if (!official.has(w[1])) official.set(w[1], { pos: w[4], level: String(w[5]).match(/^\d+/)?.[0] });
const hxPos = new Map();
for (const w of hxWords) if (w[3] && !hxPos.has(w[0])) hxPos.set(w[0], w[3]);
const info = hz => ({ pos: official.get(hz)?.pos ?? hxPos.get(hz), level: official.get(hz)?.level });

// ---------- Khóa học ----------

const courses = [];
function build(meta, source) {
    const { course, problems } = convertBook(source, meta);
    if (problems.length) throw new Error(`${meta.slug}: ${problems.join('; ')}`);
    courses.push(course);
}

const HSK_TOPICS = {
    1: 'chào hỏi, giới thiệu bản thân, số đếm, gia đình, thời gian và mua sắm cơ bản',
    2: 'sinh hoạt hằng ngày, sở thích, thời tiết, đi lại, hẹn gặp và kể việc đã làm',
    3: 'học tập, công việc, sức khỏe, du lịch, so sánh và diễn tả kết quả, mức độ',
    4: 'công việc, xã hội, văn hóa, cảm xúc và cách lập luận trong đoạn văn dài hơn',
};
for (const level of [1, 2, 3, 4]) {
    const list = lessons.filter(l => l.level === level);
    build(
        {
            slug: `hsk-${level}`,
            title: `HSK ${level} · Giáo trình chuẩn HSK 3.0`,
            description: `${list.length} bài theo giáo trình HSK 3.0 cấp ${level}: ${HSK_TOPICS[level]}. Từ vựng từng bài, câu ví dụ lấy từ hội thoại trong bài.`,
            level: `HSK ${level}`,
            position: level,
            cover: `/images/hsk-${level}.webp`,
        },
        list.map(l => ({
            name: `${l.vi} · ${l.zh}`,
            items: l.words.map(([hz, py, vi]) => {
                const { pos } = info(hz);
                const gr = (l.gr ?? []).find(g => g[0].includes(hz));
                return {
                    hz,
                    py,
                    vi,
                    pos,
                    level: String(level),
                    ...(gr && { note: `${gr[0]}: ${gr[1]}` }),
                    examples: examplesFor(hz, `hsk-${level}`, String(l.no)),
                };
            }),
        })),
    );
}

{
    // Bảng từ chính thức HSK 3.0 cấp 1-4, mỗi phần 25 từ theo thứ tự pinyin.
    const byLevel = new Map();
    for (const w of officialWords) {
        const level = String(w[5]).match(/^\d+/)?.[0] ?? '?';
        if (!byLevel.has(level)) byLevel.set(level, []);
        byLevel.get(level).push(w);
    }
    const source = [];
    for (const level of [...byLevel.keys()].sort()) {
        const list = byLevel.get(level);
        for (let i = 0; i < list.length; i += 25) {
            const chunk = list.slice(i, i + 25);
            const range = `${chunk[0][2]} – ${chunk[chunk.length - 1][2]}`;
            source.push({
                name: `Cấp ${level} · Phần ${i / 25 + 1} (${range})`,
                items: chunk.map(w => ({
                    hz: w[1],
                    py: w[2],
                    vi: w[3],
                    pos: w[4],
                    level: String(w[5]).match(/^\d+/)?.[0],
                    examples: examplesFor(w[1], 'tu-vung-hsk', ''),
                })),
            });
        }
    }
    build(
        {
            slug: 'tu-vung-hsk',
            title: 'Từ vựng HSK 3.0 · Cấp 1–4',
            description: `${officialWords.length.toLocaleString('vi')} từ trong bảng từ chính thức HSK 3.0 cấp 1 đến 4, chia phần 25 từ theo thứ tự pinyin, có từ loại và câu ví dụ.`,
            level: 'HSK 3.0',
            position: 5,
            cover: '/images/tu-vung-hsk.webp',
        },
        source,
    );
}

{
    // Ngữ pháp HSK 3.0: mỗi điểm ngữ pháp là một thẻ, kèm một câu mẫu.
    const byLevel = new Map();
    for (const g of officialGrammar) {
        if (!byLevel.has(g[0])) byLevel.set(g[0], []);
        byLevel.get(g[0]).push(g);
    }
    const source = [];
    for (const level of [...byLevel.keys()].sort((a, b) => a - b)) {
        const list = byLevel.get(level);
        for (let i = 0; i < list.length; i += 20)
            source.push({
                name: `Cấp ${level} · Phần ${i / 20 + 1}`,
                items: list.slice(i, i + 20).map(g => {
                    const [kind, text, zh, vi, py] = g[4];
                    return {
                        hz: g[3],
                        py: '',
                        vi: text,
                        pos: kind,
                        level: String(level),
                        examples: zh ? [{ zh, py, vi }] : [],
                    };
                }),
            });
    }
    build(
        {
            slug: 'ngu-phap-hsk',
            title: 'Ngữ pháp HSK 3.0 · Cấp 1–4',
            description: `${officialGrammar.length} điểm ngữ pháp trong đề cương HSK 3.0 cấp 1 đến 4, mỗi điểm có giải thích ngắn và câu mẫu.`,
            level: 'HSK 3.0',
            position: 6,
            cover: '/images/ngu-phap-hsk.webp',
        },
        source,
    );
}

{
    const books = Math.max(...hanNguBook);
    for (let book = 1; book <= books; book++) {
        const slug = `han-ngu-${book}`;
        const source = [];
        hxCourse.forEach(([words, notes], i) => {
            if (hanNguBook[i] !== book) return;
            const code = String(i + 1);
            const noteOf = new Map((notes ?? []).map(([t, n]) => [t, n]));
            source.push({
                name: `Bài ${i + 1} · ${studyData[i]?.[0] ?? ''}`,
                items: words.map(([hz, py, vi, page]) => ({
                    hz,
                    py,
                    vi,
                    pos: info(hz).pos,
                    level: info(hz).level,
                    page,
                    ...(noteOf.has(hz) && { note: noteOf.get(hz) }),
                    examples: examplesFor(hz, slug, code),
                })),
            });
        });
        const first = hanNguBook.indexOf(book) + 1,
            last = hanNguBook.lastIndexOf(book) + 1;
        build(
            {
                slug,
                title: `Giáo trình Hán ngữ ${book}`,
                description: `Bài ${first}–${last} của bộ Giáo trình Hán ngữ (6 quyển): từ mới từng bài, ghi chú cách dùng và câu trong bài khóa.`,
                level: 'Hán ngữ',
                position: 6 + book,
                cover: `/images/${slug}.webp`,
            },
            source,
        );
    }
}

build(
    {
        slug: 'quan-thong',
        title: '贯通中文 · Hội thoại thực tế',
        description: `${gtUnits.length} chủ đề giao tiếp: chào hỏi, mua sắm, hỏi đường, ăn uống… Từ mới đi kèm câu thoại có pinyin và lời dịch.`,
        level: '贯通中文',
        position: 20,
        cover: '/images/quan-thong.webp',
    },
    gtUnits.map(u => ({
        name: `${u.v} · ${u.z}`,
        items: (u.vocab ?? []).map(([hz, py, vi]) => ({
            hz,
            py,
            vi,
            pos: info(hz).pos,
            level: info(hz).level,
            examples: examplesFor(hz, 'quan-thong', String(u.n)),
        })),
    })),
);

for (const course of courses) {
    writeFileSync(join(OUT, `${course.slug}.json`), JSON.stringify(course));
    const withEx = course.words.filter(w => w.examples.length).length;
    const ruby = course.words.flatMap(w => w.examples).filter(e => e.zh.some(p => p[1])).length;
    const total = course.words.flatMap(w => w.examples).length;
    console.log(
        `import-hsk: ${course.slug.padEnd(14)} ${String(course.lessons.length).padStart(3)} bài ${String(course.words.length).padStart(5)} từ · ` +
            `có ví dụ ${withEx} · câu có pinyin ${ruby}/${total}`,
    );
}
console.log(`import-hsk: kho câu ${sentences.length} câu → ${OUT}`);
