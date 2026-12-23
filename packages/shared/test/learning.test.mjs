import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
    cleanPlan,
    dueWords,
    emptyPlan,
    mergePlan,
    mergeWord,
    nextBatch,
    noteNew,
    noteReviewed,
    percent,
    schedule,
    streak,
    viewPlan,
    searchKey,
    hideChinese,
    showReading,
} from '../dist/index.js';

test('lịch ôn cách quãng', () => {
    assert.deepEqual(schedule({ level: null, due: null }, true, 'recall', 100), { level: 0, due: 101 });
    assert.deepEqual(schedule({ level: 0, due: 101 }, true, 'recall', 101), { level: 1, due: 104 });
    assert.deepEqual(schedule({ level: 4, due: 130 }, true, 'recall', 130), { level: 4, due: 160 });
    assert.deepEqual(schedule({ level: 2, due: 110 }, true, 'recall', 105), { level: 2, due: 110 }); // chưa đến hạn: giữ lịch
    assert.deepEqual(schedule({ level: 2, due: 105 }, true, 'quiz', 105), { level: 0, due: 106 });
    assert.deepEqual(schedule({ level: 2, due: 105 }, false, 'quiz', 105), { level: -1, due: 106 });
    assert.deepEqual(schedule({ level: null, due: null }, false, 'mark', 105), { level: -1, due: 105 });
    const words = new Map([
        [1, { status: 1, level: 0, due: 99 }],
        [2, { status: 2, level: -1, due: 99 }],
        [3, { status: 1, level: 1, due: 200 }],
        [4, { status: 0, level: null, due: null }],
    ]);
    assert.deepEqual(dueWords(words, 100), [2, 1]);
});

test('gộp từng từ: mốc mới hơn thắng, phần lưu sổ từ tính riêng', () => {
    const a = { status: 1, level: 0, due: 5, at: 10, saved: false, savedAt: 0 };
    assert.equal(mergeWord(a, { ...a }), null);
    assert.equal(mergeWord(a, { ...a, status: 2, at: 9 }), null);
    assert.deepEqual(mergeWord(a, { status: 2, level: -1, due: 6, at: 11, saved: true, savedAt: 3 }), {
        status: 2,
        level: -1,
        due: 6,
        at: 11,
        saved: true,
        savedAt: 3,
    });
    assert.deepEqual(mergeWord(a, { ...a, at: 1, saved: true, savedAt: 3 }), { ...a, saved: true, savedAt: 3 });
});

test('lộ trình tuần: 30 từ mỗi ngày, ngày thứ 8 tổng ôn, xong thì sang tuần mới', () => {
    const order = Array.from({ length: 100 }, (_, i) => i + 1000),
        learned = new Set();
    let plan = emptyPlan();
    for (let day = 0; day < 7; day++) {
        for (;;) {
            const v = viewPlan(plan, 100, learned.size, 500 + day),
                batch = nextBatch(
                    v,
                    order,
                    id => learned.has(id),
                    () => false,
                );
            if (v.phase !== 'learn' || !batch.length) break;
            assert.ok(batch.length <= 10);
            for (const id of batch) {
                plan = noteNew(plan, id, 500 + day);
                learned.add(id);
            }
        }
        if (learned.size === 100) break;
    }
    let v = viewPlan(plan, 100, learned.size, 507);
    assert.equal(v.phase, 'review');
    for (const id of v.members) plan = noteReviewed(plan, id, v.plan.number, 507);
    assert.equal(viewPlan(plan, 100, learned.size, 507).phase, 'finished');
    assert.equal(viewPlan(plan, 200, learned.size, 507).phase, 'rest');
    v = viewPlan(plan, 200, learned.size, 508);
    assert.deepEqual([v.plan.number, v.phase], [2, 'learn']);
    const clean = cleanPlan(
        { number: 2, start: 3, closed: null, words: { 5: 3, x: 1, 9999: 3 }, ahead: {}, reviewed: [5, 6] },
        id => id < 100,
    );
    assert.deepEqual(clean, { number: 2, start: 3, closed: null, words: { 5: 3 }, ahead: {}, reviewed: [5] });
    assert.deepEqual(mergePlan({ ...clean, words: { 5: 4, 6: 4 } }, clean).words, { 5: 3, 6: 4 });
});

test('tiện ích', () => {
    assert.equal(percent(0, 10), '0%');
    assert.equal(percent(1, 4469), '<0,1%');
    assert.equal(percent(5, 10), '50%');
    assert.deepEqual(streak(['2026-12-10', '2026-12-11', '2026-12-13', '2026-12-14'], 20801), { current: 2, best: 2 });
    assert.equal(searchKey('Đất NƯỚC nǐ hǎo Lǚ 你好'), 'dat nuoc ni hao lu 你好');
    assert.equal(showReading('AI', 'AI'), false);
    assert.equal(showReading('你好', 'nǐ hǎo'), true);
    assert.equal(hideChinese('Giống 好看 nhưng trang trọng'), 'Giống … nhưng trang trọng');
});
