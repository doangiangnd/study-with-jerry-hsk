// Tạo các khóa HSK 5, HSK 6 trong prisma/content/ từ gói "Jerry_HSK_1-6" (bản v11, 5.400 thẻ).
//
//   node scripts/import-hsk56.mjs --from <thư mục Jerry_HSK_1-6_v11_5400_Render>
//
// Chỉ đọc dữ liệu trong dist/*.js (xem pack.mjs), không chạy file nào của gói. Đề thi, bài đọc, âm thanh: xem import-media.mjs.
// HSK 1-4 trong gói này trùng với các khóa của import-hsk.mjs nên không nhập lại.
//
// Khóa tạo ra: hsk-5, hsk-6 (bài học theo chủ đề), tu-vung-hsk-5, tu-vung-hsk-6 (bảng từ đầy đủ), và danh sách nguồn
// câu Tatoeba (CC BY 2.0 yêu cầu ghi công) ở apps/web/public/files/nguon-cau-vi-du.txt.
// Chạy lại sẽ ghi đè file (chạy import-media sau đó để gắn lại MP3); tiến độ học giữ theo thứ tự từ trong khóa.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import shared from '@swj/shared';
import { LESSON_WORDS, REPLACED, TRANSLATED } from './hsk56-examples.mjs';
import { grab as readPack } from './pack.mjs';

const { convertBook, sentenceSegments } = shared;
const { values: args } = parseArgs({ options: { from: { type: 'string' } } });
if (!args.from) {
    console.error('import-hsk56: thiếu --from <thư mục Jerry_HSK_1-6_v11_5400_Render>.');
    process.exit(1);
}
const OUT = join(import.meta.dirname, '..', 'prisma', 'content');
const CREDITS = join(import.meta.dirname, '..', '..', 'web', 'public', 'files');
const grab = (file, name) => readPack(join(args.from, 'dist', file), name);

const official = grab('course.js', 'officialWords'),
    hxWords = grab('deep-data.js', 'hxWords'),
    lessons5 = grab('hsk5/data5.js', 'lessons5'),
    bank5 = grab('hsk5/words5.js', 'bank5'),
    lessons6 = grab('hsk6/sixdata.js', 'data6').L,
    outline6 = grab('hsk6/outline.js', 'outline6'),
    samples = grab('samples.js', 'cardSentences');

// ---------- Bảng từ: số thứ tự thẻ (num) trùng với vị trí câu mẫu trong samples ----------

const bank = [
    ...official.map(w => ({ num: w[8], level: w[0], hz: w[1], py: w[2], vi: w[3], pos: w[4] })),
    ...bank5.map(w => ({ num: w[0], level: 5, hz: w[1], py: w[2], vi: w[3], pos: w[4] })),
    ...outline6.map(w => ({ num: w[3], level: 6, hz: w[0], py: w[1], vi: w[2], pos: w[4] })),
].sort((a, b) => a.num - b.num); // vài từ cấp 3, 4 không nằm đúng thứ tự số thẻ
if (bank.length !== samples.length || bank.some((w, i) => w.num !== i + 1))
    throw new Error('bảng từ và câu mẫu không khớp số thứ tự');
const entries = new Map();
for (const w of bank) entries.set(w.hz, [...(entries.get(w.hz) ?? []), w]);
const hxPos = new Map();
for (const w of hxWords) if (w[3] && !hxPos.has(w[0])) hxPos.set(w[0], w[3]);

// ---------- Câu ví dụ ----------

const same = (a, b) => {
    const norm = s =>
        s
            .normalize('NFC')
            .toLowerCase()
            .replace(/[^\p{L}\p{M}]/gu, '');
    return norm(a) === norm(b);
};
/** Ghép pinyin; "zhèr" ứng với hai chữ 这儿 nên tách r cuối khi ghép thẳng không được. */
function segments(zh, py) {
    const direct = sentenceSegments(zh, py);
    if (direct.some(p => p[1]) || !zh.includes('儿')) return direct;
    return sentenceSegments(zh, py.replace(/r(?!\p{L})/gu, "'r"));
}
const sentence = ([zh, py, vi]) => ({ parts: segments(zh, py), vi, text: zh });
// Một câu có thể dùng cho nhiều thẻ: nghĩa sửa theo mặt câu.
const better = new Map(Object.entries(TRANSLATED).map(([num, vi]) => [samples[num - 1][0], vi]));
const pool = samples.map((s, i) => sentence(REPLACED[i + 1] ?? [s[0], s[1], better.get(s[0]) ?? s[2]]));

const splitter = new Intl.Segmenter('zh', { granularity: 'word' });
/** Trong câu, từ đứng riêng thành một từ (không phải một phần của từ khác). */
const wordsOf = pool.map(s => new Set([...splitter.segment(s.text)].map(x => x.segment)));

/** Thêm một câu khác có đúng từ này và đúng cách đọc. Từ nhiều nghĩa thì không thêm, vì câu có thể dùng nghĩa khác. */
function another(w, not) {
    if ((entries.get(w.hz)?.length ?? 0) > 1) return [];
    return pool
        .filter((s, i) => {
            if (s.text === not || !wordsOf[i].has(w.hz)) return false;
            return s.parts.some(p => p[0] === w.hz && p[1] && same(p[1], w.py));
        })
        .sort((a, b) => a.text.length - b.text.length)
        .slice(0, 1);
}
const strip = ({ parts, vi }) => ({ parts, vi });
function examplesFor(w) {
    const own = LESSON_WORDS[w.hz] && !w.num ? sentence(LESSON_WORDS[w.hz]) : w.num ? pool[w.num - 1] : null;
    const first = own ? [own] : another(w);
    return [...first, ...another(w, first[0]?.text)].slice(0, 2).map(strip);
}

// ---------- Khóa học ----------

const courses = [];
function build(meta, source) {
    const { course, problems } = convertBook(source, meta);
    if (problems.length) throw new Error(`${meta.slug}: ${problems.join('; ')}`);
    courses.push(course);
}

/** Từ mới của bài trong gói bị cắt nhầm giữa pinyin và nghĩa. */
const FIXED = {
    循序渐进: ['xúnxù-jiànjìn', 'tiến từng bước'],
    伸出援手: ['shēnchū yuánshǒu', 'đưa tay giúp đỡ'],
};
/** Bộ tách từ gộp nhầm trong bài: 让他们学会, 才 + 能, 只 + 得了第三名. */
const NOT_WORDS = new Set(['学会', '才能', '只得']);

/** Từ loại cho từ mới trong bài không có ở bảng từ HSK. */
const POS = Object.fromEntries(
    Object.entries({
        'danh từ':
            '委托书 分量 候诊室 领队 长椅 叫法 预算 山脚 积雪 选项 机翼 明信片 省 展会 总额 上班族 接力 海报 端午节 红枣 水墨画 空白 船队 木版 题型 诉求 干扰项 偏差 主体 局部 浮力 藏品 上文 下文 主旨 落款 论据 神情 适应期 声誉 共鸣 路径',
        'động từ':
            '碰上 退货 定做 破损 补发 漏写 迎新 交接 缩成 交棒 合办 交稿 盖住 远航 随行 揭下来 相符 复述 作答 审题 磨损 迁徙 遗失 推断 取舍 遗漏 颠倒 抓住 转折 互补 借展 筹集 累计 触发 指代 衔接 递进 并列 演变 夸大 涵盖 敬请 谅解 反驳 权衡 自主 概述 察觉 挥发 动摇 自愈 遗忘 延缓 复盘',
        'tính từ': '宽阔 愉悦 得体',
        'phó từ': '略 照旧 沿途 届时 循序',
        'giới từ': '沿着',
        'số lượng từ': '一刻钟 一批',
        'thành ngữ': '画蛇添足 循序渐进',
        'cụm từ': '归根到底 伸出援手',
    }).flatMap(([pos, words]) => words.split(' ').map(w => [w, pos])),
);

/** Từ của một bài: từ mới gói đã chọn, rồi các từ cùng cấp (hoặc cao hơn) có trong bài đọc. */
function lessonItems(vocab, text, level, pattern, note) {
    const items = vocab.map(([hz, a, b]) => {
        const [py, vi] = FIXED[hz] ?? [a, b];
        const known = entries.get(hz)?.find(w => same(w.py, py) && !LESSON_WORDS[hz]);
        return { hz, py, vi, num: known?.num, pos: known?.pos ?? hxPos.get(hz) ?? POS[hz], level: known?.level };
    });
    const have = new Set([...items.map(w => w.hz), ...NOT_WORDS]);
    for (const { segment } of splitter.segment(text)) {
        const found = entries.get(segment);
        if (segment.length < 2 || have.has(segment) || found?.length !== 1 || found[0].level < level) continue;
        have.add(segment);
        items.push(found[0]);
    }
    const heads = (pattern ?? '').split(/[…\s+]+/);
    return items.map(w => ({
        ...w,
        level: w.level ? String(w.level) : '',
        ...(heads.includes(w.hz) && { note: `${pattern}: ${note}` }),
        examples: examplesFor(w),
    }));
}

const topics5 = lessons5.filter(l => l.vocab);
build(
    {
        slug: 'hsk-5',
        title: 'HSK 5 · Bài học theo chủ đề',
        description: `${topics5.length} bài theo nhiệm vụ giao tiếp của HSK 3.0 cấp 5: đời sống, học tập, công việc, công nghệ, xã hội, văn hóa và lịch sử. Từ mới và từ HSK 5 xuất hiện trong bài đọc.`,
        level: 'HSK 5',
        position: 5,
        cover: '/images/hsk-5.webp',
    },
    topics5.map(l => ({
        name: `${l.title} · ${l.zh}`,
        items: lessonItems(l.vocab, `${l.body}\n${l.model}`, 5, l.grammar, l.note),
    })),
);
build(
    {
        slug: 'hsk-6',
        title: 'HSK 6 · Bài học luyện kỹ năng',
        description: `${lessons6.length} bài theo các phần của đề HSK 3.0 cấp 6: nghe, đọc, viết và nói. Từ mới từng bài và từ HSK 6 xuất hiện trong ngữ liệu.`,
        level: 'HSK 6',
        position: 6,
        cover: '/images/hsk-6.webp',
    },
    lessons6.map(l => ({
        name: `${l.title} · ${l.ch}`,
        items: lessonItems(l.vocab, `${l.text}\n${l.ex}\n${l.model}`, 6),
    })),
);
for (const level of [5, 6]) {
    // Bảng từ, mỗi phần 25 từ theo thứ tự pinyin như khóa Từ vựng HSK 3.0 · Cấp 1–4.
    const list = bank.filter(w => w.level === level);
    const source = [];
    for (let i = 0; i < list.length; i += 25) {
        const chunk = list.slice(i, i + 25);
        source.push({
            name: `Cấp ${level} · Phần ${i / 25 + 1} (${chunk[0].py} – ${chunk[chunk.length - 1].py})`,
            items: chunk.map(w => ({ ...w, level: String(level), examples: examplesFor(w) })),
        });
    }
    build(
        {
            slug: `tu-vung-hsk-${level}`,
            title: `Từ vựng HSK 3.0 · Cấp ${level}`,
            description: `${list.length.toLocaleString('vi')} từ mới trong bảng từ HSK 3.0 cấp ${level}, chia phần 25 từ theo thứ tự pinyin, có từ loại và câu ví dụ (một phần từ Tatoeba, CC BY 2.0).`,
            level: 'HSK 3.0',
            position: level + 3,
            cover: `/images/tu-vung-hsk-${level}.webp`,
        },
        source,
    );
}

// ---------- Ghi file ----------

for (const course of courses) {
    writeFileSync(join(OUT, `${course.slug}.json`), JSON.stringify(course));
    const examples = course.words.flatMap(w => w.examples);
    console.log(
        `import-hsk56: ${course.slug.padEnd(14)} ${String(course.lessons.length).padStart(3)} bài ${String(course.words.length).padStart(5)} từ · ` +
            `có ví dụ ${course.words.filter(w => w.examples.length).length} · câu có pinyin ${examples.filter(e => e.zh.some(p => p[1])).length}/${examples.length}`,
    );
}

// Chỉ ghi công các câu Tatoeba thật sự có trong bốn khóa.
const used = new Set(courses.flatMap(c => c.words.flatMap(w => w.examples.map(e => e.audio))));
const credits = new Map();
samples.forEach(([zh, , , from], i) => {
    if (from && !REPLACED[i + 1] && used.has(pool[i].text)) credits.set(zh, from);
});
mkdirSync(CREDITS, { recursive: true });
writeFileSync(
    join(CREDITS, 'nguon-cau-vi-du.txt'),
    [
        'Nguồn câu ví dụ trong các khóa HSK 5, HSK 6 và Từ vựng HSK 3.0 cấp 5, 6',
        '',
        'Các câu dưới đây lấy từ Tatoeba (https://tatoeba.org), giấy phép CC BY 2.0 FR',
        '(https://creativecommons.org/licenses/by/2.0/fr/). Pinyin và nghĩa tiếng Việt do gói học liệu bổ sung.',
        'Mỗi dòng: câu, mã câu tiếng Trung và người viết, mã câu gốc liên kết và người viết.',
        '',
        ...[...credits].map(([zh, [id, by, source, sourceBy]]) => `${zh}\t#${id} ${by}\t#${source} ${sourceBy}`),
        '',
    ].join('\n'),
);
console.log(`import-hsk56: ghi công ${credits.size} câu Tatoeba`);
