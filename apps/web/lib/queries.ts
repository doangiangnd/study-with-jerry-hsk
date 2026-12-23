'use client';
import {
    type Answer,
    type CourseSummary,
    type DayTotal,
    localDay,
    type Role,
    type StudyMode,
    type UserStatus,
} from '@swj/shared';
import { useQuery } from '@tanstack/react-query';
import { get } from './api';

export interface Person {
    id: number;
    username: string;
    displayName: string;
}

export interface Overview {
    user: Person;
    courses: {
        slug: string;
        title: string;
        wordCount: number;
        known: number;
        weak: number;
        today: { fresh: number; answers: number; correct: number; wrong: number; seconds: number };
        lastActivity: number | null;
    }[];
}

export interface SessionLog {
    id: string;
    course: string;
    mode: StudyMode;
    label: string;
    day: string;
    startedAt: number;
    endedAt: number;
    seconds: number;
    total: number;
    answers: Answer[];
}

export interface FriendList {
    friends: (Person & { since: string })[];
    incoming: { requestId: number; user: Person; at: string }[];
    outgoing: { requestId: number; user: Person; at: string }[];
}

export interface DeviceSession {
    id: string;
    createdAt: string;
    lastSeenAt: string;
    expiresAt: string;
    userAgent: string | null;
    ip: string | null;
    persistent: boolean;
    current: boolean;
}

export interface AdminUser extends Person {
    email: string | null;
    role: Role;
    status: UserStatus;
    mustChangePassword: boolean;
    createdAt: string;
    lastLoginAt: string | null;
    locked: boolean;
    devices: number;
    answers: number;
    seconds: number;
    lastStudyDay: string | null;
    learned: number;
}

export interface Paged<T> {
    total: number;
    page: number;
    pageSize: number;
    items: T[];
}

export interface AuditEntry {
    id: number;
    action: string;
    targetId: number | null;
    detail: Record<string, unknown> | null;
    ip: string | null;
    createdAt: string;
    actor: { id: number; username: string } | null;
    target: { id: number; username: string } | null;
}

const who = (userId?: number) => (userId ? `userId=${userId}&` : '');

export const useCourses = () =>
    useQuery({ queryKey: ['courses'], queryFn: () => get<CourseSummary[]>('/api/courses'), staleTime: 30_000 });
export const useOverview = (userId?: number) =>
    useQuery({
        queryKey: ['overview', userId ?? 'me'],
        queryFn: () => get<Overview>(`/api/stats/overview?${who(userId)}today=${localDay().iso}`),
    });
export const useDays = (userId?: number) =>
    useQuery({ queryKey: ['days', userId ?? 'me'], queryFn: () => get<DayTotal[]>(`/api/stats/days?${who(userId)}`) });
export const useSessions = (day: string | null, userId?: number) =>
    useQuery({
        queryKey: ['sessions', userId ?? 'me', day],
        queryFn: () => get<SessionLog[]>(`/api/stats/sessions?${who(userId)}day=${day}`),
        enabled: Boolean(day),
    });
export const useFriends = () => useQuery({ queryKey: ['friends'], queryFn: () => get<FriendList>('/api/friends') });

export const MODE_LABEL: Record<string, string> = {
    card: 'Thẻ nhớ',
    reverse: 'Việt → Trung',
    quiz: 'Chọn nghĩa',
    listen: 'Nghe chọn từ',
    reading: 'Chọn pinyin',
    cloze: 'Điền từ vào câu',
    exam: 'Thi thử',
    mark: 'Đánh dấu',
    legacy: 'Bản cũ',
};
