'use client';
import {
    BarChartOutlined,
    BookOutlined,
    DownOutlined,
    FileDoneOutlined,
    HomeOutlined,
    LogoutOutlined,
    MenuOutlined,
    ReadOutlined,
    SafetyCertificateOutlined,
    TeamOutlined,
    UserOutlined,
} from '@ant-design/icons';
import { App, Avatar, Button, Drawer, Dropdown, Grid, Layout, Menu, type MenuProps, Spin, Tag } from 'antd';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { setRate } from '@/lib/audio';
import { useAuth } from '@/lib/auth';
import { OfflineBar } from './Pwa';
import { loadPrefs } from '@/lib/storage';

const { Sider, Header, Content } = Layout;

interface NavItem {
    href: string;
    label: string;
    short: string;
    icon: ReactNode;
    admin?: boolean;
}

const NAV: NavItem[] = [
    { href: '/', label: 'Tổng quan', short: 'Trang chủ', icon: <HomeOutlined /> },
    { href: '/khoa-hoc/', label: 'Khóa học', short: 'Khóa học', icon: <BookOutlined /> },
    { href: '/bai-doc/', label: 'Bài đọc', short: 'Bài đọc', icon: <ReadOutlined /> },
    { href: '/de-thi/', label: 'Đề thi HSK', short: 'Đề thi', icon: <FileDoneOutlined /> },
    { href: '/ket-qua/', label: 'Kết quả học', short: 'Kết quả', icon: <BarChartOutlined /> },
    { href: '/ban-hoc/', label: 'Bạn học', short: 'Bạn học', icon: <TeamOutlined /> },
    { href: '/tai-khoan/', label: 'Tài khoản', short: 'Tài khoản', icon: <UserOutlined /> },
    { href: '/quan-tri/', label: 'Quản trị', short: 'Quản trị', icon: <SafetyCertificateOutlined />, admin: true },
];

/** Mục đang mở: trang học thuộc về "Khóa học". */
function activeHref(path: string) {
    if (['/hoc', '/on-tap', '/thi-thu'].some(p => path.startsWith(p))) return '/khoa-hoc/';
    return NAV.slice(1).find(n => path.startsWith(n.href.slice(0, -1)))?.href ?? '/';
}

export function initials(name: string) {
    return name.trim().split(/\s+/).slice(-1)[0]?.[0]?.toUpperCase() ?? '?';
}

/** Khung chung sau khi đăng nhập: menu bên trái (máy tính) hoặc thanh tab dưới đáy (điện thoại). */
export function AppShell({ children }: { children: ReactNode }) {
    const { me, loading, logout } = useAuth();
    const router = useRouter(),
        path = usePathname(),
        screens = Grid.useBreakpoint(),
        { modal } = App.useApp();
    const [drawer, setDrawer] = useState(false);
    const desktop = screens.lg ?? true;

    useEffect(() => {
        if (loading) return;
        if (!me) router.replace(`/dang-nhap/?next=${encodeURIComponent(location.pathname + location.search)}`);
        else if (me.mustChangePassword) router.replace('/doi-mat-khau/');
    }, [loading, me, router]);

    useEffect(() => setDrawer(false), [path]);
    useEffect(() => setRate(loadPrefs().rate), []);

    const items = useMemo(() => NAV.filter(n => !n.admin || me?.role === 'ADMIN'), [me]);
    const active = activeHref(path);
    const menuItems: MenuProps['items'] = items.map(n => ({
        key: n.href,
        icon: n.icon,
        label: <Link href={n.href}>{n.label}</Link>,
    }));

    const signOut = () =>
        logout(
            () =>
                new Promise(resolve =>
                    modal.confirm({
                        title: 'Còn kết quả chưa gửi được',
                        content:
                            'Một phần tiến độ chưa lưu lên máy chủ (có thể do mất mạng). Đăng xuất bây giờ sẽ mất phần này.',
                        okText: 'Vẫn đăng xuất',
                        okButtonProps: { danger: true },
                        cancelText: 'Ở lại',
                        onOk: () => resolve(true),
                        onCancel: () => resolve(false),
                    }),
                ),
        );

    if (loading || !me || me.mustChangePassword)
        return (
            <div className="center-screen" style={{ minHeight: '100dvh' }}>
                <Spin size="large" />
            </div>
        );

    const userMenu: MenuProps = {
        items: [
            {
                key: 'who',
                disabled: true,
                label: (
                    <div style={{ lineHeight: 1.35, color: 'var(--ink)' }}>
                        <b>{me.displayName}</b>
                        <div className="muted" style={{ fontSize: 12 }}>
                            @{me.username}
                        </div>
                    </div>
                ),
            },
            { type: 'divider' },
            { key: 'account', icon: <UserOutlined />, label: <Link href="/tai-khoan/">Tài khoản</Link> },
            {
                key: 'logout',
                icon: <LogoutOutlined />,
                danger: true,
                label: 'Đăng xuất',
                onClick: () => void signOut(),
            },
        ],
    };
    const current = items.find(n => n.href === active);
    // Thanh tab chỉ đủ chỗ cho vài mục; các mục còn lại nằm trong menu và trang Khóa học.
    const tabs = items.filter(n => ['/', '/khoa-hoc/', '/ket-qua/', '/ban-hoc/'].includes(n.href));

    const nav = (
        <>
            <Link href="/" className="shell-brand">
                <img src="/icon.svg" alt="" />
                <span>
                    <b>Study with Jerry</b>
                    <small>TIẾNG TRUNG HSK</small>
                </span>
            </Link>
            <Menu mode="inline" selectedKeys={[active]} items={menuItems} />
            <div className="shell-sider-foot">Học 30 từ mỗi ngày, ôn cách quãng 1 · 3 · 7 · 14 · 30 ngày.</div>
        </>
    );

    return (
        <Layout style={{ minHeight: '100dvh' }}>
            <a href="#main" className="skip-link">
                Bỏ qua menu
            </a>
            {desktop && (
                <Sider width={248} className="shell-sider">
                    {nav}
                </Sider>
            )}
            <Layout className="shell-body">
                <Header className="shell-header">
                    <div className="shell-header-title">
                        {!desktop && (
                            <Button
                                type="text"
                                icon={<MenuOutlined />}
                                aria-label="Mở menu"
                                onClick={() => setDrawer(true)}
                            />
                        )}
                        {!desktop ? (
                            <Link href="/" className="shell-mobile-brand" aria-label="Trang chủ">
                                <img src="/icon.svg" alt="" width={30} height={30} style={{ borderRadius: 7 }} />
                            </Link>
                        ) : null}
                        <span>{current?.label ?? 'Study with Jerry'}</span>
                        {me.role === 'ADMIN' && (
                            <Tag color="gold" bordered={false} style={{ marginInlineStart: 4 }}>
                                Admin
                            </Tag>
                        )}
                    </div>
                    <Dropdown menu={userMenu} trigger={['click']} placement="bottomRight">
                        <button type="button" className="shell-user" aria-label="Tài khoản">
                            <Avatar
                                size={28}
                                style={{ background: '#f1deb4', color: '#6a4012', fontWeight: 600, fontSize: 13 }}
                            >
                                {initials(me.displayName)}
                            </Avatar>
                            <span className="shell-user-name">{me.displayName}</span>
                            <DownOutlined className="shell-user-caret" />
                        </button>
                    </Dropdown>
                </Header>
                <Content id="main" className="shell-main">
                    <OfflineBar />
                    {children}
                </Content>
            </Layout>
            {!desktop && (
                <>
                    <Drawer
                        open={drawer}
                        onClose={() => setDrawer(false)}
                        placement="left"
                        size={280}
                        closable={false}
                        styles={{ body: { padding: 0, background: 'var(--gold)' } }}
                    >
                        {nav}
                    </Drawer>
                    <nav className="tabbar" aria-label="Điều hướng chính">
                        {tabs.map(n => (
                            <Link key={n.href} href={n.href} aria-current={n.href === active ? 'page' : undefined}>
                                {n.icon}
                                <span>{n.short}</span>
                            </Link>
                        ))}
                        <Link
                            href="/tai-khoan/"
                            aria-current={active === '/tai-khoan/' || active === '/quan-tri/' ? 'page' : undefined}
                        >
                            <UserOutlined />
                            <span>Tài khoản</span>
                        </Link>
                    </nav>
                </>
            )}
        </Layout>
    );
}
