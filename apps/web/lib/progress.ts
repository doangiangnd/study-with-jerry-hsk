'use client';
import {
    type Activity,
    blankWord,
    cleanPlan,
    emptyPlan,
    fromRow,
    localDay,
    mergePlan,
    mergeWord,
    nextStamp,
    noteNew,
    noteReviewed,
    type ProgressRow,
    schedule,
    type SyncResponse,
    toRow,
    type WeekPlan,
    type WordState,
} from '@swj/shared';
import { api, ApiError } from './api';
import { read, write } from './storage';

interface Saved {
    words: ProgressRow[];
    plan: WeekPlan;
    lastWord: number | null;
    meta: { since: number; planRev: number; planSynced: string; synced: Record<string, number> };
}

const stamp = (w: WordState) => w.at + w.savedAt;
/** jsonb đổi thứ tự khóa: so sánh lộ trình theo một thứ tự cố định. */
const canonical = (p: WeekPlan) =>
    JSON.stringify({
        number: p.number,
        start: p.start,
        closed: p.closed,
        words: { ...p.words },
        ahead: { ...p.ahead },
        reviewed: [...p.reviewed].sort((a, b) => a - b),
    });
const blankMeta = (): Saved['meta'] => ({ since: 0, planRev: 0, planSynced: canonical(emptyPlan()), synced: {} });

export type SyncState = 'idle' | 'syncing' | 'ok' | 'offline';

/**
 * Tiến độ của một người trong một khóa. Mỗi thao tác ghi ngay vào máy (học được cả khi mất mạng), rồi gửi lên
 * server theo từng từ; nhiều thiết bị cùng học thì mỗi từ giữ bản có mốc đổi mới hơn.
 */
export class CourseProgress {
    readonly words = new Map<number, WordState>();
    plan: WeekPlan = emptyPlan();
    lastWord: number | null = null;
    state: SyncState = 'idle';
    version = 0;
    private meta = blankMeta();
    private listeners = new Set<() => void>();
    private running: Promise<boolean> | null = null;
    private again = false;
    private timer?: ReturnType<typeof setTimeout>;
    private readonly key: string;

    constructor(
        readonly userId: number,
        readonly course: string,
    ) {
        this.key = `swj:progress:u${userId}:${course}`;
        this.load();
    }

    private load() {
        const saved = read<Saved>(this.key);
        this.words.clear();
        for (const row of saved?.words ?? []) this.words.set(row[0], fromRow(row));
        this.plan = saved?.plan ? cleanPlan(saved.plan, () => true) : emptyPlan();
        this.lastWord = saved?.lastWord ?? null;
        this.meta = saved?.meta ?? blankMeta();
    }

    /** Tab khác vừa ghi tiến độ của khóa này. */
    reloadIfMine(key: string | null) {
        if (key !== this.key) return;
        this.load();
        this.emit();
    }

    private persist() {
        write(this.key, {
            words: [...this.words].map(([id, w]) => toRow(id, w)),
            plan: this.plan,
            lastWord: this.lastWord,
            meta: this.meta,
        } satisfies Saved);
    }

    subscribe = (listener: () => void) => {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    };
    getVersion = () => this.version;

    private emit() {
        this.version++;
        for (const l of this.listeners) l();
    }

    private changed() {
        this.persist();
        this.emit();
        clearTimeout(this.timer);
        this.timer = setTimeout(() => void this.sync(), 800);
    }

    get(id: number) {
        return this.words.get(id) ?? blankWord();
    }

    /** Ghi một lượt trả lời hoặc một lần tự đánh dấu. Từ mới được tính vào lộ trình hôm nay. */
    mark(id: number, remembered: boolean, activity: Activity) {
        const today = localDay().number,
            old = this.get(id),
            next = schedule(old, remembered, activity, today);
        if (old.status === 0) this.plan = noteNew(this.plan, id, today);
        this.words.set(id, {
            ...old,
            status: remembered ? 1 : 2,
            level: next.level,
            due: next.due,
            at: nextStamp(old.at),
        });
        this.lastWord = id;
        this.changed();
    }

    toggleSaved(id: number) {
        const old = this.get(id);
        this.words.set(id, { ...old, saved: !old.saved, savedAt: nextStamp(old.savedAt) });
        this.changed();
        return !old.saved;
    }

    reviewed(id: number, cycle: number) {
        this.plan = noteReviewed(this.plan, id, cycle, localDay().number);
        this.changed();
    }

    /** Gửi phần chưa gửi và nhận phần mới. Trả về true khi mọi thứ trên máy đã nằm trên server. */
    sync(pull = false): Promise<boolean> {
        if (this.running) {
            this.again = true;
            return this.running;
        }
        this.state = 'syncing';
        this.emit();
        this.running = (async () => {
            try {
                do {
                    this.again = false;
                    await this.send(pull);
                    pull = false;
                } while (this.again);
                this.state = 'ok';
                return true;
            } catch (err) {
                this.state = 'offline';
                if (err instanceof ApiError && err.status === 401) return false;
                return false;
            } finally {
                this.running = null;
                this.emit();
            }
        })();
        return this.running;
    }

    private async send(pull: boolean) {
        for (let round = 0; round < 60; round++) {
            const rows = [...this.words]
                .filter(([id, w]) => this.meta.synced[id] !== stamp(w))
                .slice(0, 400)
                .map(([id, w]) => toRow(id, w));
            const plan = canonical(this.plan),
                planChanged = plan !== this.meta.planSynced;
            if (!rows.length && !planChanged && !pull && this.meta.since) return;
            const reply = await api<SyncResponse>('POST', `/api/courses/${this.course}/progress/sync`, {
                body: {
                    since: this.meta.since,
                    planRev: this.meta.planRev,
                    words: rows,
                    ...(planChanged && { plan: this.plan }),
                },
            });
            // Database được khôi phục về bản cũ hơn: mốc đã nhớ không còn đúng, gửi và nhận lại từ đầu.
            if (reply.rev < this.meta.since) {
                this.meta = blankMeta();
                pull = true;
                continue;
            }
            pull = false;
            for (const row of rows) this.meta.synced[row[0]] = row[4] + row[6];
            for (const row of reply.words) {
                const incoming = fromRow(row),
                    merged = mergeWord(this.get(row[0]), incoming);
                if (merged) this.words.set(row[0], merged);
                this.meta.synced[row[0]] = incoming.at + incoming.savedAt;
            }
            const server = reply.plan ? cleanPlan(reply.plan, () => true) : emptyPlan();
            this.plan = mergePlan(this.plan, server);
            this.meta = { ...this.meta, since: reply.rev, planRev: reply.planRev, planSynced: canonical(server) };
            this.persist();
            this.emit();
            if (!rows.length && canonical(this.plan) === this.meta.planSynced) return;
        }
    }
}

const stores = new Map<string, CourseProgress>();

export function progressStore(userId: number, course: string) {
    const id = `${userId}:${course}`;
    let store = stores.get(id);
    if (!store) {
        store = new CourseProgress(userId, course);
        stores.set(id, store);
    }
    return store;
}

/** Gửi nốt mọi tiến độ còn trên máy. */
export async function flushAll() {
    const results = await Promise.all([...stores.values()].map(s => s.sync()));
    return results.every(Boolean);
}

export function dropStores() {
    stores.clear();
}

if (typeof window !== 'undefined') {
    window.addEventListener('storage', e => {
        for (const s of stores.values()) s.reloadIfMine(e.key);
    });
    const flush = () => {
        for (const s of stores.values()) void s.sync();
    };
    const resync = () => {
        for (const s of stores.values()) void s.sync(true);
    };
    window.addEventListener('online', resync);
    window.addEventListener('swj:online', resync);
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) flush();
        else for (const s of stores.values()) void s.sync(true);
    });
    setInterval(() => {
        if (!document.hidden) flush();
    }, 30_000);
}
