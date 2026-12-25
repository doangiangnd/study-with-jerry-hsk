import assert from 'node:assert/strict';
import { test } from 'node:test';
import shared from '../dist/index.js';

const { countHan, gradeAnswer, gradePaper, mp3Code, parseMp3Code } = shared;

test('mã MP3: giữ số file và chữ, chữ thường không bị nhận nhầm', () => {
    assert.deepEqual(parseMp3Code(mp3Code(357, '花')), { num: 357, text: '花' });
    assert.equal(parseMp3Code('你好'), null);
    assert.equal(parseMp3Code('#12'), null);
});

test('chấm đề: tính theo kỹ năng, câu tự đối chiếu không tính điểm', () => {
    const paper = {
        groups: [
            { skill: 'listen', guide: '', questions: [{ n: 1, options: [[['a']], [['b']]], key: 'B' }] },
            {
                skill: 'write',
                guide: '',
                questions: [
                    { n: 2, key: '两' },
                    { n: 3, model: ['我很好。'] },
                ],
            },
        ],
    };
    assert.deepEqual(gradePaper(paper, { 1: 'B', 2: ' 两 ', 3: '我很好。' }), {
        correct: 2,
        total: 2,
        skills: { listen: [1, 1], write: [1, 1] },
    });
    assert.equal(gradePaper(paper, {}).correct, 0);
    assert.equal(gradeAnswer(paper.groups[1].questions[1], 'gì cũng được'), null);
});

test('đếm chữ Hán bỏ qua dấu câu, chữ La-tinh', () => {
    assert.equal(countHan('我爱你，HSK 6！'), 3);
});
