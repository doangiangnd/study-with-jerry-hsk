'use client';
import {
    BarChartOutlined,
    CheckOutlined,
    ClockCircleOutlined,
    CloseOutlined,
    MoreOutlined,
    SearchOutlined,
    TeamOutlined,
    UserAddOutlined,
    UserDeleteOutlined,
} from '@ant-design/icons';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { localDay } from '@swj/shared';
import { App, Avatar, Button, Dropdown, Empty, Input, type InputRef, Segmented, Skeleton, Tooltip } from 'antd';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import Link from 'next/link';
import { useDeferredValue, useRef, useState } from 'react';
import { initials } from '@/components/AppShell';
import { ErrorState, formatNumber, PageHeader } from '@/components/ui';
import { del, get, post } from '@/lib/api';
import { errorText } from '@/lib/errors';
import { type Overview, type Person, useFriends } from '@/lib/queries';

dayjs.extend(relativeTime);

const PALETTE = [
    ['#f5ead2', '#9a6a1d'],
    ['#f8e4d4', '#8f4515'],
    ['#f3e3dd', '#9a3a24'],
    ['#e4e9f2', '#34507a'],
    ['#ece6f3', '#5b3f7f'],
];

/** Ảnh đại diện chữ cái, màu cố định theo id để dễ nhận ra từng người. */
function PersonAvatar({ person, size = 44 }: { person: Person; size?: number }) {
    const [bg, fg] = PALETTE[person.id % PALETTE.length];
    return (
        <Avatar size={size} style={{ background: bg, color: fg, fontWeight: 600, flex: 'none' }}>
            {initials(person.displayName)}
        </Avatar>
    );
}

function PersonText({ person, sub }: { person: Person; sub?: string }) {
    return (
        <div className="person-text">
            <div className="person-name">{person.displayName}</div>
            <div className="person-sub">
                @{person.username}
                {sub ? ` · ${sub}` : ''}
            </div>
        </div>
    );
}

type Act = (run: () => Promise<unknown>, done?: string) => void;

// ---------- Tìm bạn ----------

function FindPeople({ act, busy }: { act: Act; busy: boolean }) {
    const [q, setQ] = useState(''),
        query = useDeferredValue(q.trim());
    const input = useRef<InputRef>(null);
    const search = useQuery({
        queryKey: ['friend-search', query],
        queryFn: () => get<Person[]>(`/api/friends/search?q=${encodeURIComponent(query)}`),
        enabled: query.length >= 2,
        staleTime: 10_000,
    });

    return (
        <section className="friends-search">
            <Input
                ref={input}
                size="large"
                allowClear
                prefix={<SearchOutlined />}
                placeholder="Tìm bạn theo tên hoặc tên đăng nhập…"
                value={q}
                onChange={e => setQ(e.target.value)}
                maxLength={60}
                aria-label="Tìm bạn học"
            />
            {query.length >= 2 && (
                <div className="search-results" role="list" aria-live="polite">
                    {search.isPending ? (
                        <Skeleton active avatar paragraph={{ rows: 1 }} style={{ padding: 12 }} />
                    ) : search.error ? (
                        <div className="search-empty">{errorText(search.error)}</div>
                    ) : search.data?.length ? (
                        search.data.map(p => (
                            <div key={p.id} className="person-row" role="listitem">
                                <PersonAvatar person={p} size={40} />
                                <PersonText person={p} />
                                <Button
                                    type="primary"
                                    ghost
                                    icon={<UserAddOutlined />}
                                    loading={busy}
                                    onClick={() =>
                                        act(
                                            () => post('/api/friends/requests', { userId: p.id }),
                                            `Đã gửi lời mời tới ${p.displayName}.`,
                                        )
                                    }
                                >
                                    Mời
                                </Button>
                            </div>
                        ))
                    ) : (
                        <div className="search-empty">Không tìm thấy ai phù hợp, hoặc người này đã là bạn của bạn.</div>
                    )}
                </div>
            )}
        </section>
    );
}

// ---------- Lời mời đến ----------

function Incoming({
    list,
    act,
    busy,
}: {
    list: { requestId: number; user: Person; at: string }[];
    act: Act;
    busy: boolean;
}) {
    if (!list.length) return null;
    return (
        <section className="friends-panel friends-incoming">
            <header>
                <h2>Lời mời kết bạn</h2>
                <span className="count-badge">{list.length}</span>
            </header>
            {list.map(r => (
                <div key={r.requestId} className="person-row">
                    <PersonAvatar person={r.user} />
                    <PersonText person={r.user} sub={`mời ${dayjs(r.at).fromNow()}`} />
                    <div className="person-actions">
                        <Button
                            type="primary"
                            icon={<CheckOutlined />}
                            loading={busy}
                            onClick={() =>
                                act(
                                    () => post(`/api/friends/requests/${r.requestId}/accept`),
                                    `Bạn và ${r.user.displayName} đã là bạn học.`,
                                )
                            }
                        >
                            Đồng ý
                        </Button>
                        <Tooltip title="Từ chối">
                            <Button
                                icon={<CloseOutlined />}
                                aria-label={`Từ chối lời mời của ${r.user.displayName}`}
                                onClick={() =>
                                    act(() => del(`/api/friends/requests/${r.requestId}`), 'Đã từ chối lời mời.')
                                }
                            />
                        </Tooltip>
                    </div>
                </div>
            ))}
        </section>
    );
}

// ---------- Thẻ bạn học ----------

function FriendCard({
    friend,
    overview,
    loading,
    act,
}: {
    friend: Person & { since: string };
    overview?: Overview;
    loading: boolean;
    act: Act;
}) {
    const { modal } = App.useApp();
    const known = overview?.courses.reduce((n, c) => n + c.known, 0) ?? 0;
    const fresh = overview?.courses.reduce((n, c) => n + c.today.fresh, 0) ?? 0;
    const answers = overview?.courses.reduce((n, c) => n + c.today.answers, 0) ?? 0;
    const last = Math.max(0, ...(overview?.courses.map(c => c.lastActivity ?? 0) ?? []));
    const activeToday = answers > 0;

    const remove = () =>
        modal.confirm({
            title: `Hủy kết bạn với ${friend.displayName}?`,
            content: 'Hai bạn sẽ không xem được tiến độ của nhau nữa. Có thể kết bạn lại bất cứ lúc nào.',
            okText: 'Hủy kết bạn',
            okButtonProps: { danger: true },
            cancelText: 'Không',
            onOk: () => act(() => del(`/api/friends/${friend.id}`), 'Đã hủy kết bạn.'),
        });

    return (
        <article className="friend-card">
            <div className="friend-card-head">
                <div style={{ position: 'relative' }}>
                    <PersonAvatar person={friend} size={48} />
                    {activeToday && <span className="online-dot" title="Đã học hôm nay" />}
                </div>
                <PersonText person={friend} />
                <Dropdown
                    trigger={['click']}
                    placement="bottomRight"
                    menu={{
                        items: [
                            {
                                key: 'remove',
                                icon: <UserDeleteOutlined />,
                                danger: true,
                                label: 'Hủy kết bạn',
                                onClick: remove,
                            },
                        ],
                    }}
                >
                    <Button type="text" icon={<MoreOutlined />} aria-label={`Tùy chọn cho ${friend.displayName}`} />
                </Dropdown>
            </div>
            {loading ? (
                <Skeleton active title={false} paragraph={{ rows: 2 }} />
            ) : (
                <dl className="friend-stats">
                    <div>
                        <dt>Đã nhớ</dt>
                        <dd>{formatNumber(known)}</dd>
                    </div>
                    <div>
                        <dt>Từ mới hôm nay</dt>
                        <dd>{fresh}</dd>
                    </div>
                    <div>
                        <dt>Lượt hôm nay</dt>
                        <dd>{answers}</dd>
                    </div>
                </dl>
            )}
            <div className="friend-card-foot">
                <span className="muted">
                    <ClockCircleOutlined /> {last ? `Học ${dayjs(last).fromNow()}` : 'Chưa học buổi nào'}
                </span>
                <Link href={`/ket-qua/?user=${friend.id}`}>
                    <Button size="small" icon={<BarChartOutlined />}>
                        Kết quả
                    </Button>
                </Link>
            </div>
        </article>
    );
}

// ---------- Trang ----------

export default function FriendsPage() {
    const { message } = App.useApp(),
        client = useQueryClient();
    const friends = useFriends();
    const [view, setView] = useState<'friends' | 'sent'>('friends');
    const list = friends.data?.friends ?? [];
    const today = localDay().iso;
    const overviews = useQueries({
        queries: list.map(f => ({
            queryKey: ['overview', f.id],
            queryFn: () => get<Overview>(`/api/stats/overview?userId=${f.id}&today=${today}`),
            staleTime: 60_000,
        })),
    });

    const mutation = useMutation({
        mutationFn: ({ run }: { run: () => Promise<unknown>; done?: string }) => run(),
        onSuccess: (_, v) => {
            if (v.done) message.success(v.done);
            void client.invalidateQueries({ queryKey: ['friends'] });
            void client.invalidateQueries({ queryKey: ['friend-search'] });
        },
        onError: err => message.error(errorText(err)),
    });
    const act: Act = (run, done) => mutation.mutate({ run, done });

    if (friends.error) return <ErrorState error={friends.error} onRetry={() => void friends.refetch()} />;
    const data = friends.data;
    const sent = data?.outgoing ?? [];

    return (
        <div className="friends-page">
            <PageHeader
                eyebrow="Cộng đồng"
                title="Bạn học"
                description="Kết bạn để xem tiến độ của nhau và cùng giữ nhịp học mỗi ngày."
            />

            <FindPeople act={act} busy={mutation.isPending} />

            {data && <Incoming list={data.incoming} act={act} busy={mutation.isPending} />}

            <div className="friends-toolbar">
                <Segmented<'friends' | 'sent'>
                    value={view}
                    onChange={v => setView(v)}
                    options={[
                        { value: 'friends', label: `Bạn học${data ? ` (${list.length})` : ''}` },
                        { value: 'sent', label: `Đã gửi lời mời${data ? ` (${sent.length})` : ''}` },
                    ]}
                />
            </div>

            {!data ? (
                <div className="friend-grid">
                    {[0, 1, 2].map(i => (
                        <div key={i} className="friend-card">
                            <Skeleton active avatar paragraph={{ rows: 2 }} />
                        </div>
                    ))}
                </div>
            ) : view === 'friends' ? (
                list.length ? (
                    <div className="friend-grid">
                        {list.map((f, i) => (
                            <FriendCard
                                key={f.id}
                                friend={f}
                                overview={overviews[i]?.data}
                                loading={overviews[i]?.isPending ?? true}
                                act={act}
                            />
                        ))}
                    </div>
                ) : (
                    <div className="friends-empty">
                        <span className="friends-empty-icon">
                            <TeamOutlined />
                        </span>
                        <h3>Chưa có bạn học</h3>
                        <p>
                            Tìm bạn theo tên ở ô phía trên và gửi lời mời. Khi họ đồng ý, hai bạn sẽ thấy tiến độ của
                            nhau tại đây.
                        </p>
                    </div>
                )
            ) : sent.length ? (
                <section className="friends-panel">
                    {sent.map(r => (
                        <div key={r.requestId} className="person-row">
                            <PersonAvatar person={r.user} />
                            <PersonText person={r.user} sub={`gửi ${dayjs(r.at).fromNow()}`} />
                            <Button
                                onClick={() =>
                                    act(() => del(`/api/friends/requests/${r.requestId}`), 'Đã rút lại lời mời.')
                                }
                            >
                                Rút lại
                            </Button>
                        </div>
                    ))}
                </section>
            ) : (
                <div className="friends-empty compact">
                    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có lời mời nào đang chờ trả lời." />
                </div>
            )}
        </div>
    );
}
