'use client';
import { ClockCircleOutlined, FireOutlined, RightOutlined, StarOutlined, ThunderboltOutlined } from '@ant-design/icons';
import { LIMITS, localDay, streak } from '@swj/shared';
import { Avatar, Button, Card, Col, Empty, List, Progress, Row } from 'antd';
import dayjs from 'dayjs';
import Link from 'next/link';
import { useMemo } from 'react';
import { initials } from '@/components/AppShell';
import { CourseCard } from '@/components/CourseCard';
import { DayChart } from '@/components/DayChart';
import { InstallBanner } from '@/components/Pwa';
import { ErrorState, formatMinutes, formatNumber, Loading, StatTile } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useCourses, useDays, useFriends, useOverview } from '@/lib/queries';

function greeting() {
    const h = new Date().getHours();
    return h < 11 ? 'Chào buổi sáng' : h < 14 ? 'Chào buổi trưa' : h < 18 ? 'Chào buổi chiều' : 'Chào buổi tối';
}

export default function HomePage() {
    const { me } = useAuth();
    const courses = useCourses(),
        overview = useOverview(),
        days = useDays(),
        friends = useFriends();

    const today = useMemo(() => {
        const t = { fresh: 0, answers: 0, correct: 0, seconds: 0 };
        for (const c of overview.data?.courses ?? []) {
            t.fresh += c.today.fresh;
            t.answers += c.today.answers;
            t.correct += c.today.correct;
            t.seconds += c.today.seconds;
        }
        return t;
    }, [overview.data]);
    const run = useMemo(() => streak((days.data ?? []).map(d => d.day)), [days.data]);
    const last = useMemo(
        () => [...(overview.data?.courses ?? [])].sort((a, b) => (b.lastActivity ?? 0) - (a.lastActivity ?? 0))[0],
        [overview.data],
    );
    const goal = Math.min(100, (today.fresh / LIMITS.dailyGoal) * 100);

    return (
        <>
            <section className="hero">
                <span className="page-eyebrow">{dayjs().format('dddd, DD/MM/YYYY')}</span>
                <h1>
                    {greeting()}, {me?.displayName}.
                </h1>
                <p>
                    {today.fresh >= LIMITS.dailyGoal
                        ? 'Bạn đã đủ 30 từ mới hôm nay. Ôn lại thêm một lượt để nhớ lâu hơn nhé.'
                        : `Mục tiêu hôm nay: ${LIMITS.dailyGoal} từ mới. Còn ${LIMITS.dailyGoal - today.fresh} từ nữa.`}
                </p>
                <div
                    style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: 10,
                        marginTop: 20,
                        position: 'relative',
                        zIndex: 1,
                    }}
                >
                    <Link
                        href={`/hoc/?course=${last?.lastActivity ? last.slug : (courses.data?.[0]?.slug ?? 'hsk-1')}`}
                    >
                        <Button
                            size="large"
                            style={{ background: '#fff', borderColor: '#fff', color: 'var(--brand-dark)' }}
                            icon={<ThunderboltOutlined />}
                        >
                            {last?.lastActivity ? `Học tiếp ${last.title}` : 'Bắt đầu học'}
                        </Button>
                    </Link>
                    <Link href="/ket-qua/">
                        <Button
                            size="large"
                            style={{
                                background: 'rgb(255 255 255 / 35%)',
                                borderColor: 'rgb(80 58 18 / 30%)',
                                color: 'var(--brand-dark)',
                            }}
                        >
                            Xem kết quả
                        </Button>
                    </Link>
                </div>
            </section>

            <InstallBanner />

            <Row gutter={[14, 14]} style={{ marginTop: 18 }}>
                <Col xs={12} md={6}>
                    <div className="stat-tile">
                        <span className="label">
                            <StarOutlined style={{ color: 'var(--amber)' }} />
                            Từ mới hôm nay
                        </span>
                        <span className="value">
                            {today.fresh}
                            <span className="muted" style={{ fontSize: 16 }}>
                                {' '}
                                / {LIMITS.dailyGoal}
                            </span>
                        </span>
                        <Progress percent={goal} showInfo={false} size="small" strokeColor="#c4621f" />
                    </div>
                </Col>
                <Col xs={12} md={6}>
                    <StatTile
                        icon={<ThunderboltOutlined />}
                        label="Lượt trả lời"
                        value={formatNumber(today.answers)}
                        hint={
                            today.answers
                                ? `${Math.round((today.correct / today.answers) * 100)}% nhớ`
                                : 'Chưa có lượt nào'
                        }
                    />
                </Col>
                <Col xs={12} md={6}>
                    <StatTile
                        icon={<ClockCircleOutlined />}
                        label="Thời gian học"
                        value={formatMinutes(today.seconds)}
                        hint="hôm nay"
                    />
                </Col>
                <Col xs={12} md={6}>
                    <StatTile
                        icon={<FireOutlined />}
                        color="#c4472f"
                        label="Chuỗi ngày học"
                        value={`${run.current} ngày`}
                        hint={`Dài nhất: ${run.best} ngày`}
                    />
                </Col>
            </Row>

            <div className="page-head" style={{ marginTop: 28, marginBottom: 14 }}>
                <h2 className="section-title">Khóa học của bạn</h2>
                <Link href="/khoa-hoc/">
                    Tất cả {courses.data ? `${courses.data.length} khóa` : ''} <RightOutlined />
                </Link>
            </div>
            {courses.error ? (
                <ErrorState error={courses.error} onRetry={() => void courses.refetch()} />
            ) : courses.isPending ? (
                <Loading rows={4} />
            ) : (
                <Row gutter={[16, 16]}>
                    {(courses.data.some(c => c.known + c.weak > 0)
                        ? courses.data.filter(c => c.known + c.weak > 0)
                        : courses.data
                    )
                        .slice(0, 3)
                        .map(c => (
                            <Col key={c.slug} xs={24} sm={12} xl={8}>
                                <CourseCard course={c} />
                            </Col>
                        ))}
                </Row>
            )}

            <Row gutter={[16, 16]} style={{ marginTop: 20 }}>
                <Col xs={24} lg={15}>
                    <Card title="30 ngày gần đây" extra={<Link href="/ket-qua/">Chi tiết</Link>}>
                        {days.isPending ? <Loading rows={3} /> : <DayChart days={days.data ?? []} />}
                    </Card>
                </Col>
                <Col xs={24} lg={9}>
                    <Card
                        title="Bạn học"
                        extra={<Link href="/ban-hoc/">Quản lý</Link>}
                        styles={{ body: { paddingTop: 8 } }}
                    >
                        {friends.data?.incoming.length ? (
                            <Link
                                href="/ban-hoc/"
                                style={{ display: 'block', marginBottom: 8, color: 'var(--accent)', fontWeight: 600 }}
                            >
                                {friends.data.incoming.length} lời mời kết bạn đang chờ
                            </Link>
                        ) : null}
                        {friends.data?.friends.length ? (
                            <List
                                dataSource={friends.data.friends.slice(0, 5)}
                                renderItem={f => (
                                    <List.Item
                                        actions={[
                                            <Link key="v" href={`/ket-qua/?user=${f.id}`}>
                                                Kết quả
                                            </Link>,
                                        ]}
                                    >
                                        <List.Item.Meta
                                            avatar={
                                                <Avatar style={{ background: '#f5ead2', color: 'var(--brand)' }}>
                                                    {initials(f.displayName)}
                                                </Avatar>
                                            }
                                            title={f.displayName}
                                            description={`@${f.username}`}
                                        />
                                    </List.Item>
                                )}
                            />
                        ) : (
                            <Empty
                                image={Empty.PRESENTED_IMAGE_SIMPLE}
                                description="Kết bạn để cùng xem tiến độ của nhau."
                            >
                                <Link href="/ban-hoc/">
                                    <Button>Tìm bạn học</Button>
                                </Link>
                            </Empty>
                        )}
                    </Card>
                </Col>
            </Row>
            <p className="muted" style={{ fontSize: 12, marginTop: 24, textAlign: 'center' }}>
                Ngày học tính theo giờ trên máy của bạn ({localDay().iso}).
            </p>
        </>
    );
}
