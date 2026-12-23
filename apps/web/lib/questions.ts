'use client';
import { pickDistractors, showReading, type Word } from '@swj/shared';
import type { CourseData } from './course';
import { shuffle, type StudyRequest } from './study';

/**
 * 4 đáp án: đáp án đúng và 3 từ cùng từ loại, ưu tiên cùng bài. Khi chọn nghĩa thì đưa thêm
 * từ gần nghĩa được nhắc ở phần phân biệt, để luyện tách nghĩa các từ dễ nhầm.
 */
export function choicesFor(course: CourseData, word: Word, mode: StudyRequest['mode']) {
    return shuffle([word, ...pickDistractors(word, course.words, { nearMiss: mode === 'quiz' })]);
}

const readingCache = new WeakMap<CourseData, string[]>();

/** Cách đọc của các từ có chữ Hán trong khóa, để bù khi một từ không tạo đủ cách đọc sai. */
export function courseReadings(course: CourseData) {
    let list = readingCache.get(course);
    if (!list) {
        list = course.words.filter(w => showReading(w.term, w.reading)).map(w => w.reading);
        readingCache.set(course, list);
    }
    return list;
}
