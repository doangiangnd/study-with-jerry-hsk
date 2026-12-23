'use client';
import { type CourseDetail, localDay, searchKey, viewPlan, type Word } from '@swj/shared';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { get } from './api';
import { useAuth } from './auth';
import { type CourseProgress, progressStore } from './progress';

export interface CourseData {
    detail: CourseDetail;
    words: Word[];
    byId: Map<number, Word>;
    order: number[];
    keys: Map<number, string>;
    lessonTitle: Map<string, string>;
    hasWordAudio: boolean;
}

/** Thông tin khóa và toàn bộ từ vựng (trình duyệt giữ bản cũ, chỉ tải lại khi nội dung đổi). */
export function useCourse(slug: string | null) {
    const detail = useQuery({
        queryKey: ['course', slug],
        queryFn: () => get<CourseDetail>(`/api/courses/${slug}`),
        enabled: Boolean(slug),
        staleTime: 5 * 60_000,
    });
    const words = useQuery({
        queryKey: ['words', slug, detail.data?.version],
        queryFn: () => get<Word[]>(`/api/courses/${slug}/words`),
        enabled: Boolean(detail.data),
        staleTime: Infinity,
        gcTime: 30 * 60_000,
    });
    const data = useMemo<CourseData | null>(() => {
        if (!detail.data || !words.data) return null;
        const list = words.data;
        return {
            detail: detail.data,
            words: list,
            byId: new Map(list.map(w => [w.id, w])),
            order: list.map(w => w.id),
            keys: new Map(
                list.map(w => [w.id, searchKey([w.term, w.reading, w.meaning, w.annotation ?? ''].join(' '))]),
            ),
            lessonTitle: new Map(detail.data.lessons.map(l => [l.code, l.title])),
            hasWordAudio: list.some(w => w.audio),
        };
    }, [detail.data, words.data]);
    return {
        data,
        error: detail.error ?? words.error,
        loading: detail.isPending || (Boolean(detail.data) && words.isPending),
        retry: () => (detail.error ? detail.refetch() : words.refetch()),
    };
}

/** Tiến độ của người đang đăng nhập trong một khóa; tự cập nhật khi đổi ở tab hoặc thiết bị khác. */
export function useProgress(slug: string | null): CourseProgress | null {
    const { me } = useAuth();
    const store = me && slug ? progressStore(me.id, slug) : null;
    useSyncExternalStore(store?.subscribe ?? noop, store?.getVersion ?? zero, zero);
    useEffect(() => {
        if (store) void store.sync(true);
    }, [store]);
    return store;
}
const noop = () => () => undefined,
    zero = () => 0;

/** Các con số tổng hợp từ tiến độ: đã nhớ, cần ôn, sổ từ, lộ trình hôm nay. */
export function summarize(course: CourseData, store: CourseProgress) {
    let known = 0,
        weak = 0,
        saved = 0;
    const learnedByLesson = new Map<string, number>();
    for (const w of course.words) {
        const s = store.get(w.id);
        if (s.status === 1) known++;
        if (s.status === 2) weak++;
        if (s.saved) saved++;
        if (s.status) learnedByLesson.set(w.lesson, (learnedByLesson.get(w.lesson) ?? 0) + 1);
    }
    const total = course.words.length,
        today = localDay().number;
    return {
        known,
        weak,
        saved,
        learned: known + weak,
        total,
        learnedByLesson,
        plan: viewPlan(store.plan, total, known + weak, today),
        today,
    };
}
