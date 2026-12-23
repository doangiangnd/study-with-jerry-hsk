import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
    clozeParts,
    findCloze,
    mentionedWords,
    pickDistractors,
    readingChoices,
    readingVariants,
    rubyFromPinyin,
    splitSyllables,
    syllableCount,
    toneOf,
    withTone,
    wordClass,
} from '../dist/index.js';

/** Bộ sinh số giả ngẫu nhiên cố định để kết quả lặp lại được. */
const seeded =
    (seed = 1) =>
    () =>
        ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

test('pinyin: tách âm tiết, đặt dấu thanh, ghép pinyin lên chữ Hán', () => {
    assert.deepEqual(splitSyllables('lǎoshī'), ['lǎo', 'shī']);
    assert.deepEqual(splitSyllables("Xī'ān"), ['Xī', 'ān']);
    assert.deepEqual(splitSyllables('zhōngguó'), ['zhōng', 'guó']);
    assert.equal(splitSyllables('hello'), null);
    assert.equal(withTone('lü', 3), 'lǚ');
    assert.equal(withTone('gou', 4), 'gòu');
    assert.equal(withTone('gui', 2), 'guí');
    assert.equal(toneOf('mā'), 1);
    assert.equal(toneOf('ma'), 0);
    assert.equal(syllableCount('nǐ hǎo'), 2);
    assert.deepEqual(rubyFromPinyin('老师，您好！', 'lǎoshī, nín hǎo!'), [
        ['老师', 'lǎoshī'],
        ['，'],
        ['您', 'nín'],
        ['好', 'hǎo'],
        ['！'],
    ]);
    // Số âm tiết không khớp số chữ: không đoán.
    assert.equal(rubyFromPinyin('你好', 'nǐ'), null);
});

test('cách đọc sai gần giống: sai thanh, sai phụ âm/vần dễ nhầm', () => {
    const v = readingVariants('lǎoshī');
    assert.ok(v.includes('láoshī'), 'đổi thanh âm đầu');
    assert.ok(v.includes('lǎoshi'), 'thanh nhẹ ở âm sau');
    assert.ok(v.includes('lǎosī'), 'sh → s');
    assert.ok(v.includes('nǎoshī'), 'l → n');
    assert.ok(!v.includes('lǎoshī'), 'không chứa cách đọc đúng');
    assert.ok(!v.includes('laoshī'), 'âm đầu không đọc thanh nhẹ');
    assert.ok(readingVariants('nǐ hǎo').includes('nǐ hào'), 'cụm có khoảng trắng');
});

test('4 đáp án pinyin: có đáp án đúng, không trùng nhau', () => {
    for (let s = 1; s < 30; s++) {
        const choices = readingChoices('xièxie', ['zàijiàn', 'lǎoshī', 'péngyou'], seeded(s));
        assert.equal(choices.length, 4);
        assert.equal(new Set(choices).size, 4);
        assert.ok(choices.includes('xièxie'));
    }
});

test('điền từ vào câu: tìm đúng mặt chữ và giữ pinyin phần không che', () => {
    const examples = [{ zh: [['我', 'wǒ'], ['喜欢', 'xǐhuan'], ['学习', 'xuéxí'], ['汉语', 'Hànyǔ'], ['。']], vi: '' }];
    const c = findCloze('学习', examples);
    assert.deepEqual(c, { example: 0, start: 3, end: 5 });
    const parts = clozeParts(examples[0], c);
    assert.deepEqual(parts.before, [
        ['我', 'wǒ'],
        ['喜欢', 'xǐhuan'],
    ]);
    assert.deepEqual(parts.after, [['汉语', 'Hànyǔ'], ['。']]);
    // Chỗ trống cắt ngang một đoạn: giữ phần chữ còn lại, bỏ pinyin.
    const half = clozeParts(examples[0], findCloze('汉', examples));
    assert.deepEqual(half.after, [['语'], ['。']]);
    assert.equal(findCloze('雨', examples), null);
    // Mẫu ngữ pháp có chỗ trống (都……了) không dùng làm câu điền từ.
    assert.equal(findCloze('都……了', [{ zh: [['都九点了。']], vi: '' }]), null);
});

test('từ loại lấy từ chú thích', () => {
    const cases = {
        'Động từ · HSK 1': 'verb',
        'Tính từ · HSK 2': 'adjective',
        'Phó từ': 'adverb',
        'Lượng từ, danh từ': 'measure',
        'Đại từ · HSK 1': 'noun',
        'Giới từ': 'other',
        '': 'noun',
    };
    for (const [annotation, cls] of Object.entries(cases)) assert.equal(wordClass({ annotation }), cls, annotation);
});

test('đáp án nhiễu cùng từ loại, không trùng, ưu tiên từ được nhắc khi phân biệt', () => {
    const ADJ = 'Tính từ',
        VERB = 'Động từ';
    const mk = (id, term, meaning, annotation, lesson = '1', details = null) => ({
        id,
        term,
        meaning,
        annotation,
        lesson,
        details,
    });
    const word = mk(1, '漂亮', 'đẹp', ADJ, '1', { compare: '好看 dùng rộng hơn, 漂亮 nhấn mạnh vẻ ngoài.' });
    const words = [
        word,
        mk(2, '好看', 'dễ nhìn', ADJ, '2'),
        mk(3, '学习', 'học', VERB),
        mk(4, '高兴', 'vui', ADJ),
        mk(5, '喜欢', 'thích', VERB),
        mk(6, '便宜', 'rẻ', ADJ, '3'),
        mk(7, '便宜', 'rẻ tiền', ADJ, '3'),
        mk(8, '美丽', 'đẹp', ADJ),
        mk(9, '努力', 'cố gắng', ADJ),
    ];
    let seed = 7;
    const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    assert.deepEqual(
        mentionedWords(word, words).map(w => w.id),
        [2],
    );
    for (let i = 0; i < 20; i++) {
        const near = pickDistractors(word, words, { nearMiss: true, rng });
        assert.equal(near.length, 3);
        assert.ok(
            near.some(w => w.id === 2),
            'có từ được nhắc',
        );
        assert.ok(near.every(w => wordClass(w) === 'adjective'));
        assert.equal(new Set(near.map(w => w.term)).size, 3);
        assert.ok(!near.some(w => w.id === 8), 'không lấy từ trùng nghĩa');
    }
});
