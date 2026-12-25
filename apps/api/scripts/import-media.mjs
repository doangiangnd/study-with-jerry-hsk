// Lấy đề thi, bài đọc và âm thanh từ gói "Jerry_HSK_1-6" (bản v11, 5.400 thẻ).
//
//   node scripts/import-media.mjs --from <thư mục Jerry_HSK_1-6_v11_5400_Render>
//
// Chỉ đọc dữ liệu và chép file âm thanh, không chạy file nào của gói. Tạo ra:
//   apps/api/media/            đề thi, bài đọc (JSON) và bản thu của đề (M4A), chỉ người đã đăng nhập tải được
//   apps/web/public/audio/tu/  phát âm từng từ (MP3, giọng tổng hợp), tên file là số thẻ trong bảng từ HSK 3.0
//   prisma/content/*.json      cột audio của từ trỏ tới file MP3 khi trùng cả chữ lẫn pinyin; nội dung khác giữ nguyên
//
// Chạy lại sau mỗi lần import-hsk, import-hsk56 hoặc import-book, vì các lệnh đó ghi lại cột audio.
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import shared from '@swj/shared';
import { grab as readPack } from './pack.mjs';

const { AUDIO_MAX, mp3Code } = shared;
const { values: args } = parseArgs({ options: { from: { type: 'string' } } });
if (!args.from) {
    console.error('import-media: thiếu --from <thư mục Jerry_HSK_1-6_v11_5400_Render>.');
    process.exit(1);
}
const DIST = join(args.from, 'dist'),
    CONTENT = join(import.meta.dirname, '..', 'prisma', 'content'),
    MEDIA = join(import.meta.dirname, '..', 'media'),
    WORDS = join(import.meta.dirname, '..', '..', 'web', 'public', 'audio', 'tu');
const grab = (file, name) => readPack(join(DIST, file), name);
const source = file => readFileSync(join(DIST, file), 'utf8');
const fail = message => {
    throw new Error(message);
};

// ---------- Phát âm từng từ ----------

const official = grab('course.js', 'officialWords');
const bank = [
    ...official.map(w => ({ num: w[8], hz: w[1], py: w[2] })),
    ...grab('hsk5/words5.js', 'bank5').map(w => ({ num: w[0], hz: w[1], py: w[2] })),
    ...grab('hsk6/outline.js', 'outline6').map(w => ({ num: w[3], hz: w[0], py: w[1] })),
];
if (new Set(bank.map(w => w.num)).size !== 5400) fail('bảng từ không đủ 5.400 số thẻ');
const entries = new Map();
for (const w of bank) entries.set(w.hz, [...(entries.get(w.hz) ?? []), w]);

const letters = s =>
    s
        .normalize('NFC')
        .toLowerCase()
        .replace(/[^\p{L}\p{M}]/gu, '');
const toneless = s =>
    letters(s)
        .normalize('NFD')
        .replace(/[\u0300\u0301\u0304\u030c]/g, '');
/** Từ một chữ phải đúng cả thanh điệu; từ nhiều chữ chấp nhận khác cách ghi biến điệu (bú kèqi / bù kèqi). */
function soundOf(hz, py) {
    const found = entries.get(hz) ?? [];
    const exact = found.find(w => letters(w.py) === letters(py));
    if (exact) return exact.num;
    return hz.length > 1 && found.length === 1 && toneless(found[0].py) === toneless(py) ? found[0].num : null;
}
const wordAudio = (hz, py) => {
    const num = soundOf(hz, py);
    return num ? mp3Code(num, hz) : hz;
};

rmSync(WORDS, { recursive: true, force: true });
mkdirSync(WORDS, { recursive: true });
for (const { num } of bank) copyFileSync(join(DIST, 'pron', `${num}.mp3`), join(WORDS, `${num}.mp3`));
console.log(`import-media: ${bank.length} file phát âm`);

for (const file of readdirSync(CONTENT).filter(f => f.endsWith('.json'))) {
    const course = JSON.parse(readFileSync(join(CONTENT, file), 'utf8'));
    let linked = 0;
    for (const w of course.words) {
        const audio = wordAudio(w.term, w.reading);
        if (audio !== w.term && audio.length <= AUDIO_MAX) {
            w.audio = audio;
            linked++;
        } else if (w.audio) w.audio = w.term;
    }
    writeFileSync(join(CONTENT, file), JSON.stringify(course));
    console.log(`import-media: ${course.slug.padEnd(14)} ${linked}/${course.words.length} từ có MP3`);
}

// ---------- Pinyin cho đề HSK 1, 2 (đề thật in kèm pinyin) ----------

const paperText = grab('exam-text.js', 'paperText'),
    glyphs = grab('course.js', 'glyphs');
const lexicon = new Map();
for (const [hz, py] of [
    ...grab('course.js', 'parts'),
    ...grab('course.js', 'lessons').flatMap(l => l.words),
    ...grab('course.js', 'additional'),
])
    if (/^[\u4e00-\u9fff]{2,5}$/.test(hz) && py && !/[\u4e00-\u9fff,/'…（）]/.test(py)) lexicon.set(hz, py);
{
    // Bảng sửa cách đọc của gói: Object.entries({'过生日':'guò shēngrì',…})
    const src = source('exam-text.js'),
        start = src.indexOf('Object.entries({', src.indexOf('paperPinyin')),
        table = src.slice(start, src.indexOf('})', start));
    for (const [, hz, py] of table.matchAll(/'([^']+)':'([^']+)'/g)) lexicon.set(hz, py);
    // Từ đi liền mà bảng của gói còn thiếu, tách riêng từng chữ sẽ đọc sai.
    for (const [hz, py] of [
        ['有时间', 'yǒu shíjiān'],
        ['太长', 'tài cháng'],
        ['天一冷', 'tiān yì lěng'],
        ['让一让', 'ràng yi ràng'],
    ])
        lexicon.set(hz, py);
}
function withPinyin(text) {
    const out = [];
    for (let i = 0; i < text.length;) {
        let j = Math.min(text.length, i + 5);
        while (j > i + 1 && !lexicon.has(text.slice(i, j))) j--;
        const hz = text.slice(i, j),
            py = lexicon.get(hz) ?? glyphs[hz]?.[2];
        i = j;
        if (py) out.push([hz, py]);
        else if (out.at(-1)?.length === 1) out.at(-1)[0] += hz;
        else out.push([hz]);
    }
    return out;
}
const plain = text => [[text]];

// ---------- Đề HSK 1-4 ----------

const lab = source('lab.js');
const between = (from, to) => lab.slice(lab.indexOf(from), lab.indexOf(to, lab.indexOf(from)));
const keys = Object.fromEntries(
    [...between('const keys={', '\n}').matchAll(/\b(\d\d):'([^']*)'/g)].map(m => [m[1], [...m[2].replaceAll(' ', '')]]),
);
const models = {};
for (const [, id, body] of between('const models={', ']]}').matchAll(/(\d\d):\[([\s\S]*?)(?=\],\s*\d\d:|$)/g))
    models[id] = [...body.matchAll(/\[\s*'([^']*)',\s*'([^']*)',\s*'([^']*)'/g)].map(m => m.slice(1));
const essays = [...between('function essayText', '</p>').matchAll(/'([^'<>]{60,})'/g)].map(m => m[1]);
if (essays.length !== 2) fail('không thấy hai bài viết mẫu HSK 4');

const MINUTES = [0, 40, 60, 83, 85],
    LISTEN = [0, 20, 25, 30, 32],
    READ = [0, 40, 50, 60, 64];
const LISTEN_GUIDE =
    'Nghe câu tương ứng trong bản thu và chọn một phương án. Tranh trong đề gốc đã được mô tả bằng chữ.';

function guideFor(level, skill, q) {
    if (skill === 'listen') return LISTEN_GUIDE;
    if (skill === 'read')
        return q.text[0][0].includes('___') || q.text.some(p => p[0].includes('___'))
            ? 'Chọn từ hoặc cụm từ thích hợp cho từng chỗ trống.'
            : 'Đọc kỹ câu hoặc đoạn văn rồi chọn phương án phù hợp nhất.';
    if (q.options) return 'Chọn bộ phận còn thiếu để ghép thành chữ Hán theo pinyin.';
    if (q.key) return 'Điền một chữ Hán phù hợp với pinyin và ngữ cảnh.';
    if (q.min) return 'Viết đoạn văn theo yêu cầu. Sau khi nộp, so sánh với bài tham khảo.';
    return 'Dùng từ đã cho để viết một câu tiếng Trung theo tình huống mô tả.';
}

const papers = [];
for (const [id, rows] of Object.entries(paperText)) {
    const level = Number(id[0]),
        set = Number(id[1]);
    const say = level <= 2 ? withPinyin : plain;
    const groups = [];
    rows.forEach(([text, options], i) => {
        const n = i + 1,
            skill = n <= LISTEN[level] ? 'listen' : n <= READ[level] ? 'read' : 'write',
            essay = level === 4 && n === 70;
        const model = keys[id][i] ? null : models[id]?.[n - (level === 3 ? 66 : 65)];
        const show = skill === 'write' ? plain : say;
        const q = {
            n,
            text: show(text),
            ...(options.length && { options: options.map(show) }),
            ...(keys[id][i] && { key: keys[id][i] }),
            ...(model && {
                model: essay ? [model[0], essays[set - 1]] : [model[0]],
                why: `${model[1]} ${model[2]}`,
            }),
            ...(essay && { min: 80 }),
        };
        // Câu dùng chung bộ phương án (5-6 lựa chọn) đứng một nhóm; còn lại chia nhóm 5 câu như đề gốc.
        const shared = options.length >= 5 ? JSON.stringify(options) : '',
            guide = guideFor(level, skill, q),
            last = groups.at(-1);
        if (last && last.skill === skill && last.guide === guide && last.shared === shared && last.questions.length < 5)
            last.questions.push(q);
        else groups.push({ skill, guide, shared, questions: [q] });
    });
    papers.push({
        id: `hsk-${level}-${set}`,
        level,
        title: `HSK ${level} · Đề ${set}`,
        minutes: MINUTES[level],
        audio: `de-hsk-${level}-${set}.m4a`,
        from: `studylab/${id}.m4a`,
        groups: groups.map(({ shared: _, ...g }) => g),
    });
}

// ---------- Đề mẫu HSK 5 (phần nghe; gói không có chữ của phần đọc) ----------

{
    const guide5 = grab('hsk5/five.js', 'guide5'),
        tracks5 = grab('hsk5/words5.js', 'tracks5'),
        keys5 = /const keys5="([A-E]{70})"/.exec(source('hsk5/words5.js'))?.[1] ?? fail('không thấy keys5');
    if (guide5.length !== 35) fail('đề mẫu HSK 5 không đủ 35 câu nghe');
    papers.push({
        id: 'hsk-5-nghe',
        level: 5,
        title: 'HSK 5 · Đề mẫu phần nghe',
        minutes: 30,
        note: 'Chỉ có phần nghe. Phương án được ghi bằng tiếng Việt, câu hỏi nằm trong bản thu.',
        audio: 'de-hsk-5-nghe.m4a',
        from: 'hsk5/listening.m4a',
        groups: tracks5.map(([from, to, start, end]) => ({
            skill: 'listen',
            guide: 'Nghe đoạn hội thoại hoặc bài nói, câu hỏi được đọc ở cuối đoạn.',
            clip: [start, end],
            questions: guide5.slice(from - 1, to).map((g, i) => ({
                n: from + i,
                options: g.slice(0, 4).map(plain),
                key: keys5[from + i - 1],
                why: g[4],
            })),
        })),
    });
}

// ---------- Đề HSK 6 ----------

const data6 = grab('hsk6/sixdata.js', 'data6');
/** Phần nói: thời gian chuẩn bị và nói của từng câu. */
const SPEAK = [
    '',
    'Đọc một lượt rồi kể lại trong 90 giây.',
    'Đọc một lượt rồi kể lại trong 90 giây.',
    'Kể bốn cảnh thành một câu chuyện liền mạch. Chuẩn bị 3 phút, nói 2 phút.',
    'Chuẩn bị 3 phút 30 giây, nói 2 phút 30 giây.',
    'Chuẩn bị 3 phút 30 giây, nói 2 phút 30 giây.',
];
for (const e of [0, 1]) {
    const groups = data6.T[e].map((t, i) => ({
        skill: t.from <= 40 ? 'listen' : 'read',
        guide:
            t.from <= 40
                ? 'Nghe đoạn tương ứng rồi chọn đáp án.'
                : t.from <= 50
                  ? 'Chọn từ thích hợp cho từng chỗ trống.'
                  : t.from <= 60
                    ? 'Chọn câu thích hợp cho từng chỗ trống.'
                    : 'Đọc đoạn văn rồi trả lời câu hỏi.',
        passage: t.body,
        questions: data6.Q[e].flatMap((q, j) =>
            q.t === i
                ? [
                      {
                          n: j + 1,
                          text: plain(q.q),
                          options: q.opts.map(plain),
                          key: data6.keys[e][j],
                          why: data6.comments[e][j],
                      },
                  ]
                : [],
        ),
    }));
    const tasks = data6.W.filter(w => w.e === e).sort((a, b) => (a.n > 80 ? 0 : 1) - (b.n > 80 ? 0 : 1) || a.n - b.n);
    for (const w of tasks)
        groups.push({
            skill: w.n > 80 ? 'write' : 'speak',
            guide: w.n > 80 ? 'Viết bài theo yêu cầu. Sau khi nộp, so sánh với gợi ý.' : SPEAK[w.n],
            questions: [
                {
                    // Phần nói trong đề đánh số lại từ 1; nối tiếp số câu để không trùng câu nghe.
                    n: w.n > 80 ? w.n : 82 + w.n,
                    text: plain(w.prompt),
                    model: w.z,
                    why: `${w.tip} ${w.note}`,
                    ...(w.n > 80 && { min: w.n === 81 ? 150 : 300 }),
                },
            ],
        });
    papers.push({
        id: `hsk-6-${e + 1}`,
        level: 6,
        title: `HSK 6 · ${e ? 'Đề cuối khóa' : 'Đề đầu vào'}`,
        minutes: 135,
        note: 'Bản thu nằm ở trang của nhà xuất bản. Trong web có lời nghe biên soạn lại, đọc bằng giọng của thiết bị.',
        audioLink: `https://read.pupedu.cn/${data6.qr[e ? 6 : 2][2]}`,
        groups,
    });
}

// ---------- Bài đọc HSK 5, 6 ----------

const vocab = list => list.map(([hz, py, vi]) => ({ hz, py, vi, audio: wordAudio(hz, py) }));
/** Từ mới của bài trong gói bị cắt nhầm giữa pinyin và nghĩa (giống import-hsk56.mjs). */
const FIXED = {
    循序渐进: ['xúnxù-jiànjìn', 'tiến từng bước'],
    伸出援手: ['shēnchū yuánshǒu', 'đưa tay giúp đỡ'],
};
const fixed = list => vocab(list.map(([hz, py, vi]) => [hz, ...(FIXED[hz] ?? [py, vi])]));
const readings = [
    ...grab('hsk5/data5.js', 'lessons5')
        .filter(l => l.body && l.quiz)
        .map(l => ({
            id: `5-${l.n}`,
            level: 5,
            part: l.part,
            title: l.title,
            zh: l.zh,
            body: l.body,
            vi: l.vi,
            vocab: fixed(l.vocab),
            pattern: { zh: l.grammar, note: l.note },
            quiz: l.quiz.map(q => ({ q: q.q, options: q.choices, key: q.key, why: q.why })),
            task: l.task,
            model: l.model,
        })),
    ...data6.L.map(l => ({
        id: `6-${l.n}`,
        level: 6,
        part: l.part,
        title: l.title,
        zh: l.ch,
        body: l.text,
        vi: l.vi,
        vocab: fixed(l.vocab),
        pattern: { zh: l.pattern, note: l.guide, example: [l.ex, l.tr] },
        quiz: [{ q: l.q, options: l.opts, key: l.key, why: l.why }],
        task: l.task,
        model: l.model,
    })),
];

// ---------- Kiểm tra rồi ghi file ----------

for (const p of papers) {
    const qs = p.groups.flatMap(g => g.questions);
    if (qs.some((q, i) => q.n !== i + 1)) fail(`${p.id}: số câu không liên tục`);
    for (const q of qs) {
        if (!q.key && !q.model) fail(`${p.id} câu ${q.n}: không có đáp án lẫn bài mẫu`);
        if (q.key && q.options && !q.options['ABCDEF'.indexOf(q.key)])
            fail(`${p.id} câu ${q.n}: đáp án ngoài lựa chọn`);
        if (q.key && !q.options && !/^\p{Script=Han}$/u.test(q.key))
            fail(`${p.id} câu ${q.n}: đáp án không phải chữ Hán`);
    }
    p.counts = {};
    for (const g of p.groups) p.counts[g.skill] = (p.counts[g.skill] ?? 0) + g.questions.length;
    p.graded = qs.filter(q => q.key).length;
}
for (const r of readings) {
    if (!r.body || !r.vi || !r.vocab.length || !r.quiz.length || !r.model) fail(`bài đọc ${r.id}: thiếu nội dung`);
    for (const q of r.quiz) if (!q.options[q.key]) fail(`bài đọc ${r.id}: đáp án ngoài lựa chọn`);
}

rmSync(MEDIA, { recursive: true, force: true });
mkdirSync(MEDIA, { recursive: true });
const save = (name, data) => writeFileSync(join(MEDIA, name), JSON.stringify(data));
for (const { from, ...p } of papers) {
    if (from) copyFileSync(join(DIST, from), join(MEDIA, p.audio));
    save(`de-${p.id}.json`, p);
    console.log(
        `import-media: ${p.id.padEnd(11)} ${p.groups.length} nhóm · ${JSON.stringify(p.counts)} · chấm ${p.graded}`,
    );
}
save(
    'de-thi.json',
    papers.map(({ id, level, title, minutes, counts, graded, note }) => ({
        id,
        level,
        title,
        minutes,
        counts,
        graded,
        note,
    })),
);
save('bai-doc.json', readings);
console.log(`import-media: ${papers.length} đề, ${readings.length} bài đọc`);

writeFileSync(
    join(WORDS, '..', '..', 'files', 'nguon-am-thanh.txt'),
    [
        'Nguồn âm thanh',
        '',
        'Phát âm từng từ (5.400 file MP3): giọng tổng hợp theo pinyin bằng mô hình VITS sherpa-onnx-vits-zh-ll',
        '(https://huggingface.co/csukuangfj/sherpa-onnx-vits-zh-ll), lấy từ gói học liệu Jerry HSK 1-6 bản v11.',
        '',
        'Bản thu trong đề thi HSK 1-5: bản ghi của đề HSK 3.0 đi kèm gói, bản quyền thuộc đơn vị phát hành đề.',
        'Bản thu đề HSK 6 không lưu trong web, chỉ dẫn tới trang của nhà xuất bản.',
        '',
    ].join('\n'),
);
