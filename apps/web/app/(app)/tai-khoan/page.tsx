'use client';
import {
    CalendarOutlined,
    CheckCircleFilled,
    DesktopOutlined,
    IdcardOutlined,
    LockOutlined,
    LogoutOutlined,
    MobileOutlined,
    ReadOutlined,
    SafetyCertificateOutlined,
    SoundOutlined,
    TabletOutlined,
} from '@ant-design/icons';
import type { Me } from '@swj/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
    App,
    Avatar,
    Button,
    Form,
    Grid,
    Input,
    Popconfirm,
    Segmented,
    Skeleton,
    Switch,
    Tabs,
    Tag,
    Tooltip,
} from 'antd';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { type ReactNode, Suspense, useCallback, useEffect, useState } from 'react';
import { initials } from '@/components/AppShell';
import { ErrorState } from '@/components/ui';
import { del, get, patch, post } from '@/lib/api';
import { InstallHint } from '@/components/Pwa';
import { play, setRate } from '@/lib/audio';
import { useAuth } from '@/lib/auth';
import { errorText } from '@/lib/errors';
import { confirmRules, displayNameRules, emailRules, passwordRules, showServerError } from '@/lib/forms';
import { clearOfflineData, offlineUsage, usePwa } from '@/lib/pwa';
import type { DeviceSession } from '@/lib/queries';
import { defaultPrefs, loadPrefs, type Preferences, savePrefs } from '@/lib/storage';

dayjs.extend(relativeTime);

// ---------- Khung chung ----------

/** Một nhóm cài đặt: tiêu đề, mô tả ngắn, nội dung. */
function Section({
    title,
    description,
    extra,
    children,
}: {
    title: string;
    description?: string;
    extra?: ReactNode;
    children: ReactNode;
}) {
    return (
        <section className="settings-section">
            <header className="settings-section-head">
                <div>
                    <h2>{title}</h2>
                    {description && <p>{description}</p>}
                </div>
                {extra}
            </header>
            <div className="settings-section-body">{children}</div>
        </section>
    );
}

/** Một hàng cài đặt: nhãn và giải thích bên trái, điều khiển bên phải. */
function SettingRow({
    label,
    hint,
    stack,
    children,
}: {
    label: ReactNode;
    hint?: ReactNode;
    stack?: boolean;
    children: ReactNode;
}) {
    return (
        <div className={stack ? 'setting-row stack' : 'setting-row'}>
            <div className="setting-row-text">
                <div className="setting-row-label">{label}</div>
                {hint && <div className="setting-row-hint">{hint}</div>}
            </div>
            <div className="setting-row-control">{children}</div>
        </div>
    );
}

// ---------- Hồ sơ ----------

function ProfileForm({ me }: { me: Me }) {
    const { setMe } = useAuth(),
        { message } = App.useApp();
    const [form] = Form.useForm<{ displayName: string; email: string }>();
    const [busy, setBusy] = useState(false);
    const displayName = Form.useWatch('displayName', form),
        email = Form.useWatch('email', form);
    const dirty =
        displayName !== undefined &&
        ((displayName ?? '').trim() !== me.displayName || (email ?? '').trim() !== (me.email ?? ''));

    const save = async (values: { displayName: string; email?: string }) => {
        setBusy(true);
        try {
            const updated = await patch<Me>('/api/account/profile', {
                displayName: values.displayName.trim(),
                email: values.email?.trim() || null,
            });
            setMe(updated);
            form.setFieldsValue({ displayName: updated.displayName, email: updated.email ?? '' });
            message.success('Đã lưu hồ sơ.');
        } catch (err) {
            const text = showServerError(form, err);
            if (text) message.error(text);
        } finally {
            setBusy(false);
        }
    };

    return (
        <Section title="Thông tin cá nhân" description="Tên hiển thị xuất hiện với bạn học và trong bảng kết quả.">
            <Form
                form={form}
                layout="vertical"
                requiredMark={false}
                initialValues={{ displayName: me.displayName, email: me.email ?? '' }}
                onFinish={save}
                disabled={busy}
                className="settings-form"
            >
                <Form.Item label="Tên đăng nhập" extra="Dùng để đăng nhập, không đổi được.">
                    <Input value={me.username} prefix="@" disabled />
                </Form.Item>
                <Form.Item name="displayName" label="Tên hiển thị" rules={displayNameRules}>
                    <Input maxLength={60} autoComplete="name" showCount />
                </Form.Item>
                <Form.Item
                    name="email"
                    label="Email"
                    rules={emailRules}
                    extra="Không bắt buộc. Chỉ quản trị viên thấy email của bạn."
                >
                    <Input type="email" maxLength={254} autoComplete="email" placeholder="ban@vidu.com" />
                </Form.Item>
                <div className="settings-actions">
                    <Button
                        onClick={() => form.setFieldsValue({ displayName: me.displayName, email: me.email ?? '' })}
                        disabled={!dirty || busy}
                    >
                        Hủy thay đổi
                    </Button>
                    <Button type="primary" htmlType="submit" loading={busy} disabled={!dirty}>
                        Lưu thay đổi
                    </Button>
                </div>
            </Form>
        </Section>
    );
}

// ---------- Bảo mật ----------

/** Độ mạnh mật khẩu: 0-4, dựa trên độ dài và số loại ký tự. */
function strength(p: string) {
    if (!p) return 0;
    const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter(r => r.test(p)).length;
    let score = p.length >= 8 ? 1 : 0;
    if (p.length >= 12) score++;
    if (kinds >= 3) score++;
    if (p.length >= 16 && kinds >= 2) score++;
    return Math.min(4, score);
}
const STRENGTH = [
    { text: 'Quá ngắn', color: '#c4472f' },
    { text: 'Yếu', color: '#c4472f' },
    { text: 'Tạm được', color: '#c4621f' },
    { text: 'Mạnh', color: '#6b7d2e' },
    { text: 'Rất mạnh', color: '#9a6a1d' },
];

function PasswordForm({ me }: { me: Me }) {
    const { message } = App.useApp(),
        client = useQueryClient();
    const [form] = Form.useForm();
    const [busy, setBusy] = useState(false),
        [open, setOpen] = useState(false);
    const value: string = Form.useWatch('password', form) ?? '';
    const score = strength(value);

    const save = async (values: Record<string, string>) => {
        setBusy(true);
        try {
            const { signedOut } = await post<{ signedOut: number }>('/api/account/password', values);
            form.resetFields();
            setOpen(false);
            void client.invalidateQueries({ queryKey: ['devices'] });
            message.success(
                signedOut ? `Đã đổi mật khẩu và đăng xuất ${signedOut} thiết bị khác.` : 'Đã đổi mật khẩu.',
            );
        } catch (err) {
            const text = showServerError(form, err);
            if (text) message.error(text);
        } finally {
            setBusy(false);
        }
    };

    return (
        <Section
            title="Mật khẩu"
            description="Đổi mật khẩu sẽ đăng xuất các thiết bị khác; thiết bị này vẫn giữ đăng nhập."
        >
            {!open ? (
                <SettingRow label="Mật khẩu đăng nhập" hint="Nên dùng ít nhất 12 ký tự, có chữ hoa, chữ thường và số.">
                    <Button icon={<LockOutlined />} onClick={() => setOpen(true)}>
                        Đổi mật khẩu
                    </Button>
                </SettingRow>
            ) : (
                <Form
                    form={form}
                    layout="vertical"
                    requiredMark={false}
                    onFinish={save}
                    disabled={busy}
                    className="settings-form"
                >
                    <input type="text" name="username" autoComplete="username" value={me.username} readOnly hidden />
                    <Form.Item
                        name="currentPassword"
                        label="Mật khẩu hiện tại"
                        rules={[{ required: true, message: 'Nhập mật khẩu hiện tại.' }]}
                    >
                        <Input.Password autoComplete="current-password" maxLength={128} autoFocus />
                    </Form.Item>
                    <Form.Item
                        name="password"
                        label="Mật khẩu mới"
                        rules={passwordRules}
                        extra={
                            value ? (
                                <div className="strength" aria-live="polite">
                                    <div className="strength-bars">
                                        {[1, 2, 3, 4].map(i => (
                                            <i
                                                key={i}
                                                style={{ background: i <= score ? STRENGTH[score].color : undefined }}
                                            />
                                        ))}
                                    </div>
                                    <span style={{ color: STRENGTH[score].color }}>{STRENGTH[score].text}</span>
                                </div>
                            ) : undefined
                        }
                    >
                        <Input.Password autoComplete="new-password" maxLength={128} />
                    </Form.Item>
                    <Form.Item
                        name="passwordConfirmation"
                        label="Nhập lại mật khẩu mới"
                        dependencies={['password']}
                        rules={confirmRules()}
                    >
                        <Input.Password autoComplete="new-password" maxLength={128} />
                    </Form.Item>
                    <div className="settings-actions">
                        <Button
                            onClick={() => {
                                form.resetFields();
                                setOpen(false);
                            }}
                            disabled={busy}
                        >
                            Hủy
                        </Button>
                        <Button type="primary" htmlType="submit" loading={busy}>
                            Cập nhật mật khẩu
                        </Button>
                    </div>
                </Form>
            )}
        </Section>
    );
}

function describeDevice(ua: string | null) {
    if (!ua) return { name: 'Thiết bị không rõ', icon: <DesktopOutlined /> };
    const os = /iPad/.test(ua)
        ? 'iPadOS'
        : /iPhone/.test(ua)
          ? 'iOS'
          : /Android/.test(ua)
            ? 'Android'
            : /Mac OS X/.test(ua)
              ? 'macOS'
              : /Windows/.test(ua)
                ? 'Windows'
                : /Linux/.test(ua)
                  ? 'Linux'
                  : '';
    const browser = /Edg\//.test(ua)
        ? 'Edge'
        : /OPR\//.test(ua)
          ? 'Opera'
          : /Chrome\//.test(ua)
            ? 'Chrome'
            : /Firefox\//.test(ua)
              ? 'Firefox'
              : /Safari\//.test(ua)
                ? 'Safari'
                : 'Trình duyệt';
    const icon = /iPad|Tablet/.test(ua) ? (
        <TabletOutlined />
    ) : /Mobile|Android|iPhone/.test(ua) ? (
        <MobileOutlined />
    ) : (
        <DesktopOutlined />
    );
    return { name: `${browser}${os ? ` · ${os}` : ''}`, icon };
}

function Devices() {
    const { message } = App.useApp(),
        client = useQueryClient();
    const list = useQuery({ queryKey: ['devices'], queryFn: () => get<DeviceSession[]>('/api/account/sessions') });
    const act = useMutation({
        mutationFn: (fn: () => Promise<{ signedOut: number }>) => fn(),
        onSuccess: r => {
            message.success(r.signedOut ? `Đã đăng xuất ${r.signedOut} thiết bị.` : 'Không còn thiết bị nào khác.');
            void client.invalidateQueries({ queryKey: ['devices'] });
        },
        onError: err => message.error(errorText(err)),
    });
    const sessions = [...(list.data ?? [])].sort((a, b) => Number(b.current) - Number(a.current));
    const others = sessions.filter(s => !s.current).length;

    return (
        <Section
            title="Thiết bị đang đăng nhập"
            description="Thấy thiết bị lạ? Hãy đăng xuất thiết bị đó và đổi mật khẩu."
            extra={
                others > 0 && (
                    <Popconfirm
                        title={`Đăng xuất ${others} thiết bị khác?`}
                        okText="Đăng xuất"
                        cancelText="Không"
                        okButtonProps={{ danger: true }}
                        onConfirm={() => act.mutate(() => post('/api/account/sessions/revoke-others'))}
                    >
                        <Button danger size="small">
                            Đăng xuất tất cả thiết bị khác
                        </Button>
                    </Popconfirm>
                )
            }
        >
            {list.error ? (
                <ErrorState error={list.error} onRetry={() => void list.refetch()} />
            ) : list.isPending ? (
                <Skeleton active avatar paragraph={{ rows: 1 }} />
            ) : (
                <ul className="device-list">
                    {sessions.map(s => {
                        const d = describeDevice(s.userAgent);
                        return (
                            <li key={s.id} className={s.current ? 'device current' : 'device'}>
                                <span className="device-icon">{d.icon}</span>
                                <div className="device-text">
                                    <div className="device-name">
                                        {d.name}
                                        {s.current && (
                                            <Tag color="success" bordered={false} icon={<CheckCircleFilled />}>
                                                Thiết bị này
                                            </Tag>
                                        )}
                                    </div>
                                    <div className="device-meta">
                                        <Tooltip title={dayjs(s.lastSeenAt).format('HH:mm, DD/MM/YYYY')}>
                                            <span>
                                                {s.current
                                                    ? 'Đang hoạt động'
                                                    : `Hoạt động ${dayjs(s.lastSeenAt).fromNow()}`}
                                            </span>
                                        </Tooltip>
                                        {` · ${s.ip ?? 'IP không rõ'} · ${s.persistent ? 'ghi nhớ 30 ngày' : 'phiên ngắn'}`}
                                    </div>
                                </div>
                                {!s.current && (
                                    <Button
                                        type="text"
                                        danger
                                        icon={<LogoutOutlined />}
                                        aria-label={`Đăng xuất ${d.name}`}
                                        onClick={() => act.mutate(() => del(`/api/account/sessions/${s.id}`))}
                                    >
                                        <span className="device-action-text">Đăng xuất</span>
                                    </Button>
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}
        </Section>
    );
}

// ---------- Tùy chọn học ----------

const RATES = [0.75, 0.9, 1, 1.1, 1.25];

function PreferencesPanel() {
    const [prefs, setPrefs] = useState<Preferences>(defaultPrefs);
    useEffect(() => setPrefs(loadPrefs()), []);
    const update = (p: Partial<Preferences>) => {
        const next = { ...prefs, ...p };
        setPrefs(next);
        savePrefs(next);
        setRate(next.rate);
    };
    const rate = RATES.reduce((best, r) => (Math.abs(r - prefs.rate) < Math.abs(best - prefs.rate) ? r : best), 1);

    return (
        <Section title="Tùy chọn học" description="Áp dụng ngay và lưu trên thiết bị này.">
            <SettingRow label="Pinyin" hint="Hiện pinyin phía trên chữ Hán trong câu ví dụ. Tắt đi để luyện đọc chữ.">
                <Switch checked={prefs.furigana} onChange={v => update({ furigana: v })} aria-label="Hiện pinyin" />
            </SettingRow>
            <SettingRow
                stack
                label="Tốc độ giọng đọc"
                hint={
                    <>
                        Áp dụng cho từ và câu ví dụ.{' '}
                        <Button
                            type="link"
                            size="small"
                            icon={<SoundOutlined />}
                            style={{ padding: 0, height: 'auto' }}
                            onClick={() => void play('hsk-1', '你好，很高兴认识你。').catch(() => undefined)}
                        >
                            Nghe thử
                        </Button>
                    </>
                }
            >
                <Segmented
                    value={rate}
                    onChange={v => update({ rate: v })}
                    options={RATES.map(r => ({ value: r, label: `${r.toLocaleString('vi-VN')}×` }))}
                />
            </SettingRow>
        </Section>
    );
}

// ---------- Ứng dụng ----------

const formatSize = (bytes: number) =>
    bytes < 1024 * 1024
        ? `${Math.max(1, Math.round(bytes / 1024))} KB`
        : `${(bytes / 1024 / 1024).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} MB`;

function AppPanel() {
    const { installed, canInstall, ios, offlineReady } = usePwa();
    const { message } = App.useApp();
    const [usage, setUsage] = useState<number | null>(null);
    const [busy, setBusy] = useState(false);
    const measure = useCallback(() => void offlineUsage().then(setUsage), []);
    useEffect(measure, [measure, offlineReady]);

    return (
        <Section title="Ứng dụng trên thiết bị" description="Cài lên màn hình chính và học tiếp khi mất mạng.">
            <SettingRow
                label="Cài ứng dụng"
                hint={
                    installed
                        ? 'Bạn đang dùng bản đã cài.'
                        : canInstall || ios
                          ? 'Mở nhanh từ màn hình chính, hiển thị toàn màn hình như ứng dụng.'
                          : 'Trình duyệt này chưa hỗ trợ cài. Dùng Chrome hoặc Edge (máy tính, Android), Safari (iPhone, iPad).'
                }
            >
                {installed ? (
                    <Tag color="success" bordered={false}>
                        Đã cài
                    </Tag>
                ) : (
                    <InstallHint />
                )}
            </SettingRow>
            <SettingRow
                label="Học khi mất mạng"
                hint={
                    offlineReady
                        ? 'Khóa học đã mở khi có mạng thì vẫn học, ôn và thi thử được khi mất mạng; âm thanh đã nghe được giữ lại. Tiến độ tự gửi khi có mạng.'
                        : 'Đang lưu giao diện về máy. Mở lại trang sau ít phút.'
                }
            >
                <Tag color={offlineReady ? 'success' : 'default'} bordered={false}>
                    {offlineReady ? 'Sẵn sàng' : 'Đang chuẩn bị'}
                </Tag>
            </SettingRow>
            <SettingRow
                stack
                label="Dữ liệu đã lưu"
                hint={
                    usage === null
                        ? 'Không đọc được dung lượng trên trình duyệt này.'
                        : `Đang dùng khoảng ${formatSize(usage)} cho giao diện, dữ liệu khóa học và âm thanh đã nghe.`
                }
            >
                <Button
                    loading={busy}
                    onClick={async () => {
                        setBusy(true);
                        await clearOfflineData();
                        setBusy(false);
                        measure();
                        message.success('Đã xóa dữ liệu khóa học và âm thanh đã lưu. Tiến độ học không bị ảnh hưởng.');
                    }}
                >
                    Xóa dữ liệu đã lưu
                </Button>
            </SettingRow>
        </Section>
    );
}

// ---------- Trang ----------

const TABS = [
    { key: 'ho-so', label: 'Hồ sơ', icon: <IdcardOutlined /> },
    { key: 'bao-mat', label: 'Bảo mật', icon: <LockOutlined /> },
    { key: 'tuy-chon', label: 'Tùy chọn học', icon: <ReadOutlined /> },
    { key: 'ung-dung', label: 'Ứng dụng', icon: <MobileOutlined /> },
] as const;

function AccountPage() {
    const { me, logout } = useAuth(),
        { modal } = App.useApp();
    const params = useSearchParams(),
        router = useRouter(),
        screens = Grid.useBreakpoint();
    const tab = TABS.some(t => t.key === params.get('muc')) ? params.get('muc')! : 'ho-so';
    if (!me) return null;

    const signOut = () =>
        logout(
            () =>
                new Promise(resolve =>
                    modal.confirm({
                        title: 'Còn kết quả chưa gửi được',
                        content: 'Một phần tiến độ chưa lưu lên máy chủ. Đăng xuất bây giờ sẽ mất phần này.',
                        okText: 'Vẫn đăng xuất',
                        okButtonProps: { danger: true },
                        cancelText: 'Ở lại',
                        onOk: () => resolve(true),
                        onCancel: () => resolve(false),
                    }),
                ),
        );

    const content: Record<string, ReactNode> = {
        'ho-so': <ProfileForm me={me} />,
        'bao-mat': (
            <>
                <PasswordForm me={me} />
                <Devices />
            </>
        ),
        'tuy-chon': <PreferencesPanel />,
        'ung-dung': <AppPanel />,
    };

    return (
        <div className="settings">
            <div className="profile-card">
                <Avatar size={screens.sm ? 72 : 56} className="profile-avatar">
                    {initials(me.displayName)}
                </Avatar>
                <div className="profile-text">
                    <h1>{me.displayName}</h1>
                    <div className="profile-meta">
                        <span>@{me.username}</span>
                        {me.role === 'ADMIN' ? (
                            <Tag color="gold" bordered={false}>
                                Quản trị viên
                            </Tag>
                        ) : (
                            <Tag color="success" bordered={false}>
                                Học viên
                            </Tag>
                        )}
                        <span>
                            <CalendarOutlined /> Tham gia {dayjs(me.createdAt).format('MM/YYYY')}
                        </span>
                    </div>
                </div>
                <div className="profile-actions">
                    {me.role === 'ADMIN' && (
                        <Link href="/quan-tri/">
                            <Button icon={<SafetyCertificateOutlined />}>Quản trị</Button>
                        </Link>
                    )}
                    <Button icon={<LogoutOutlined />} onClick={() => void signOut()}>
                        Đăng xuất
                    </Button>
                </div>
            </div>

            <Tabs
                className="settings-tabs"
                activeKey={tab}
                onChange={k => router.replace(`/tai-khoan/?muc=${k}`, { scroll: false })}
                tabPlacement={screens.lg ? 'start' : 'top'}
                items={TABS.map(t => ({
                    key: t.key,
                    label: (
                        <span className="settings-tab-label">
                            {t.icon}
                            {t.label}
                        </span>
                    ),
                    children: <div className="settings-panel">{content[t.key]}</div>,
                }))}
            />
        </div>
    );
}

export default function Page() {
    return (
        <Suspense>
            <AccountPage />
        </Suspense>
    );
}
