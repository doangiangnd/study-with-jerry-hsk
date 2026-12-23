'use client';
import {
    CheckOutlined,
    KeyOutlined,
    LockOutlined,
    PlusOutlined,
    ReloadOutlined,
    SearchOutlined,
    StopOutlined,
    UnlockOutlined,
} from '@ant-design/icons';
import type { Role, UserStatus } from '@swj/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
    App,
    Badge,
    Button,
    Card,
    Col,
    Dropdown,
    Form,
    Input,
    Modal,
    Result,
    Row,
    Select,
    Space,
    Table,
    Tabs,
    Tag,
    Typography,
} from 'antd';
import dayjs from 'dayjs';
import { useDeferredValue, useState } from 'react';
import { ErrorState, formatMinutes, formatNumber, PageHeader, StatTile } from '@/components/ui';
import { del, get, patch, post } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { errorText } from '@/lib/errors';
import {
    confirmRules,
    displayNameRules,
    emailRules,
    passwordRules,
    randomPassword,
    showServerError,
    usernameRules,
} from '@/lib/forms';
import type { AdminUser, AuditEntry, Paged } from '@/lib/queries';
import { Books } from './Books';

interface OverviewData {
    users: { active: number; pending: number; disabled: number };
    sessionsToday: number;
    activeLearners7d: number;
    words: number;
}

const STATUS: Record<UserStatus, { text: string; color: string }> = {
    ACTIVE: { text: 'Hoạt động', color: 'success' },
    PENDING: { text: 'Chờ duyệt', color: 'gold' },
    DISABLED: { text: 'Đã khóa', color: 'red' },
};

const ACTION: Record<string, string> = {
    login: 'Đăng nhập',
    'login-failed': 'Đăng nhập sai',
    logout: 'Đăng xuất',
    register: 'Đăng ký',
    'password-change': 'Đổi mật khẩu',
    'profile-update': 'Sửa hồ sơ',
    'sessions-revoke': 'Đăng xuất thiết bị',
    'user-create': 'Tạo tài khoản',
    'user-update': 'Sửa tài khoản',
    'user-approve': 'Duyệt đăng ký',
    'user-reject': 'Từ chối đăng ký',
    'user-password-reset': 'Đặt lại mật khẩu',
    'user-unlock': 'Mở khóa đăng nhập',
    'admin-seed': 'Khởi tạo admin',
    'book-import': 'Nhập sách',
    'book-hide': 'Ẩn sách',
    'book-show': 'Hiện sách',
};

/** Tạo tài khoản mới, hoặc đặt mật khẩu tạm cho tài khoản có sẵn. */
function PasswordModal({
    user,
    open,
    onClose,
}: {
    user: AdminUser | 'new' | null;
    open: boolean;
    onClose: () => void;
}) {
    const [form] = Form.useForm(),
        client = useQueryClient(),
        { message, modal } = App.useApp();
    const [busy, setBusy] = useState(false);
    const creating = user === 'new';

    const generate = () => {
        const p = randomPassword();
        form.setFieldsValue({ password: p, passwordConfirmation: p });
    };

    const submit = async (values: Record<string, string>) => {
        setBusy(true);
        try {
            if (creating)
                await post('/api/admin/users', {
                    ...values,
                    username: values.username.trim().toLowerCase(),
                    email: values.email?.trim() || null,
                });
            else
                await post(`/api/admin/users/${(user as AdminUser).id}/password`, {
                    password: values.password,
                    passwordConfirmation: values.passwordConfirmation,
                });
            void client.invalidateQueries({ queryKey: ['admin'] });
            const name = creating ? values.username.trim().toLowerCase() : (user as AdminUser).username;
            onClose();
            form.resetFields();
            modal.success({
                title: creating ? 'Đã tạo tài khoản' : 'Đã đặt mật khẩu tạm',
                content: (
                    <div>
                        <p>Gửi thông tin sau cho học viên. Khi đăng nhập lần đầu, họ phải đổi sang mật khẩu riêng.</p>
                        <Typography.Paragraph
                            copyable={{
                                text: `Tên đăng nhập: ${name}\nMật khẩu tạm: ${values.password}\nĐịa chỉ: ${location.origin}/dang-nhap/`,
                            }}
                            style={{ background: '#faf6ec', padding: 12, borderRadius: 8 }}
                        >
                            Tên đăng nhập: <b>{name}</b>
                            <br />
                            Mật khẩu tạm: <b>{values.password}</b>
                        </Typography.Paragraph>
                    </div>
                ),
            });
        } catch (err) {
            const text = showServerError(form, err);
            if (text) message.error(text);
        } finally {
            setBusy(false);
        }
    };

    return (
        <Modal
            open={open}
            onCancel={onClose}
            title={
                creating
                    ? 'Tạo tài khoản học viên'
                    : `Đặt mật khẩu tạm cho @${(user as AdminUser | null)?.username ?? ''}`
            }
            footer={null}
            destroyOnHidden
        >
            <Form
                form={form}
                layout="vertical"
                onFinish={submit}
                disabled={busy}
                initialValues={{ role: 'LEARNER' }}
                preserve={false}
            >
                {creating && (
                    <>
                        <Form.Item name="displayName" label="Tên hiển thị" rules={displayNameRules}>
                            <Input maxLength={60} autoFocus />
                        </Form.Item>
                        <Form.Item name="username" label="Tên đăng nhập" rules={usernameRules}>
                            <Input maxLength={30} autoCapitalize="none" spellCheck={false} autoComplete="off" />
                        </Form.Item>
                        <Form.Item name="email" label="Email" rules={emailRules}>
                            <Input type="email" maxLength={254} autoComplete="off" />
                        </Form.Item>
                        <Form.Item name="role" label="Vai trò">
                            <Select
                                options={[
                                    { value: 'LEARNER', label: 'Học viên' },
                                    { value: 'ADMIN', label: 'Quản trị viên' },
                                ]}
                            />
                        </Form.Item>
                    </>
                )}
                <Form.Item label="Mật khẩu tạm" required>
                    <Space.Compact style={{ width: '100%' }}>
                        <Form.Item name="password" noStyle rules={passwordRules}>
                            <Input maxLength={128} autoComplete="new-password" />
                        </Form.Item>
                        <Button onClick={generate} icon={<ReloadOutlined />}>
                            Tạo ngẫu nhiên
                        </Button>
                    </Space.Compact>
                </Form.Item>
                <Form.Item
                    name="passwordConfirmation"
                    label="Nhập lại mật khẩu"
                    dependencies={['password']}
                    rules={confirmRules()}
                >
                    <Input maxLength={128} autoComplete="new-password" />
                </Form.Item>
                {!creating && (
                    <p className="muted" style={{ fontSize: 13 }}>
                        Tài khoản sẽ được mở khóa đăng nhập, đăng xuất khỏi mọi thiết bị và phải đổi mật khẩu khi đăng
                        nhập lại.
                    </p>
                )}
                <Button type="primary" htmlType="submit" block loading={busy}>
                    {creating ? 'Tạo tài khoản' : 'Đặt mật khẩu'}
                </Button>
            </Form>
        </Modal>
    );
}

function EditModal({ user, onClose }: { user: AdminUser | null; onClose: () => void }) {
    const [form] = Form.useForm(),
        client = useQueryClient(),
        { message } = App.useApp(),
        [busy, setBusy] = useState(false);
    const submit = async (values: { displayName: string; email?: string; role: Role }) => {
        setBusy(true);
        try {
            await patch(`/api/admin/users/${user!.id}`, {
                displayName: values.displayName.trim(),
                email: values.email?.trim() || null,
                role: values.role,
            });
            void client.invalidateQueries({ queryKey: ['admin'] });
            message.success('Đã lưu.');
            onClose();
        } catch (err) {
            const text = showServerError(form, err);
            if (text) message.error(text);
        } finally {
            setBusy(false);
        }
    };
    return (
        <Modal
            open={Boolean(user)}
            onCancel={onClose}
            title={`Sửa @${user?.username ?? ''}`}
            footer={null}
            destroyOnHidden
        >
            {user && (
                <Form
                    form={form}
                    layout="vertical"
                    onFinish={submit}
                    disabled={busy}
                    initialValues={{ displayName: user.displayName, email: user.email ?? '', role: user.role }}
                    preserve={false}
                >
                    <Form.Item name="displayName" label="Tên hiển thị" rules={displayNameRules}>
                        <Input maxLength={60} />
                    </Form.Item>
                    <Form.Item name="email" label="Email" rules={emailRules}>
                        <Input type="email" maxLength={254} />
                    </Form.Item>
                    <Form.Item name="role" label="Vai trò">
                        <Select
                            options={[
                                { value: 'LEARNER', label: 'Học viên' },
                                { value: 'ADMIN', label: 'Quản trị viên' },
                            ]}
                        />
                    </Form.Item>
                    <Button type="primary" htmlType="submit" block loading={busy}>
                        Lưu
                    </Button>
                </Form>
            )}
        </Modal>
    );
}

function Users({ status: fixed }: { status?: UserStatus }) {
    const { me } = useAuth(),
        { message, modal } = App.useApp(),
        client = useQueryClient();
    const [q, setQ] = useState(''),
        query = useDeferredValue(q.trim());
    const [status, setStatus] = useState<UserStatus | ''>(''),
        [role, setRole] = useState<Role | ''>(''),
        [page, setPage] = useState(1);
    const [password, setPassword] = useState<AdminUser | 'new' | null>(null),
        [edit, setEdit] = useState<AdminUser | null>(null);
    const st = fixed ?? status;
    const params = new URLSearchParams({
        page: String(page),
        pageSize: '20',
        ...(query && { q: query }),
        ...(st && { status: st }),
        ...(role && { role }),
    });
    const list = useQuery({
        queryKey: ['admin', 'users', params.toString()],
        queryFn: () => get<Paged<AdminUser>>(`/api/admin/users?${params}`),
        placeholderData: keepPreviousData,
    });

    const act = useMutation({
        mutationFn: ({ run }: { run: () => Promise<unknown>; done: string }) => run(),
        onSuccess: (_, v) => {
            message.success(v.done);
            void client.invalidateQueries({ queryKey: ['admin'] });
        },
        onError: err => message.error(errorText(err)),
    });

    const actions = (u: AdminUser) => {
        if (u.status === 'PENDING') {
            return (
                <Space>
                    <Button
                        size="small"
                        type="primary"
                        icon={<CheckOutlined />}
                        onClick={() =>
                            act.mutate({
                                run: () => post(`/api/admin/users/${u.id}/approve`),
                                done: `Đã duyệt @${u.username}.`,
                            })
                        }
                    >
                        Duyệt
                    </Button>
                    <Button
                        size="small"
                        danger
                        onClick={() =>
                            modal.confirm({
                                title: `Từ chối đăng ký của @${u.username}?`,
                                content: 'Đăng ký sẽ bị xóa.',
                                okText: 'Từ chối',
                                okButtonProps: { danger: true },
                                cancelText: 'Không',
                                onOk: () =>
                                    act.mutateAsync({
                                        run: () => del(`/api/admin/users/${u.id}`),
                                        done: 'Đã từ chối đăng ký.',
                                    }),
                            })
                        }
                    >
                        Từ chối
                    </Button>
                </Space>
            );
        }
        const self = u.id === me?.id;
        return (
            <Dropdown
                trigger={['click']}
                menu={{
                    items: [
                        { key: 'edit', label: 'Sửa thông tin', onClick: () => setEdit(u) },
                        { key: 'pw', icon: <KeyOutlined />, label: 'Đặt mật khẩu tạm', onClick: () => setPassword(u) },
                        ...(u.locked
                            ? [
                                  {
                                      key: 'unlock',
                                      icon: <UnlockOutlined />,
                                      label: 'Mở khóa đăng nhập',
                                      onClick: () =>
                                          act.mutate({
                                              run: () => post(`/api/admin/users/${u.id}/unlock`),
                                              done: 'Đã mở khóa.',
                                          }),
                                  },
                              ]
                            : []),
                        { type: 'divider' as const },
                        u.status === 'ACTIVE'
                            ? {
                                  key: 'disable',
                                  icon: <StopOutlined />,
                                  danger: true,
                                  disabled: self,
                                  label: 'Khóa tài khoản',
                                  onClick: () =>
                                      modal.confirm({
                                          title: `Khóa @${u.username}?`,
                                          content:
                                              'Tài khoản bị đăng xuất khỏi mọi thiết bị và không đăng nhập được nữa. Dữ liệu học vẫn được giữ.',
                                          okText: 'Khóa',
                                          okButtonProps: { danger: true },
                                          cancelText: 'Không',
                                          onOk: () =>
                                              act.mutateAsync({
                                                  run: () => patch(`/api/admin/users/${u.id}`, { status: 'DISABLED' }),
                                                  done: 'Đã khóa tài khoản.',
                                              }),
                                      }),
                              }
                            : {
                                  key: 'enable',
                                  icon: <UnlockOutlined />,
                                  label: 'Mở lại tài khoản',
                                  onClick: () =>
                                      act.mutate({
                                          run: () => patch(`/api/admin/users/${u.id}`, { status: 'ACTIVE' }),
                                          done: 'Đã mở lại tài khoản.',
                                      }),
                              },
                    ],
                }}
            >
                <Button size="small">Thao tác</Button>
            </Dropdown>
        );
    };

    if (list.error) return <ErrorState error={list.error} onRetry={() => void list.refetch()} />;
    return (
        <>
            <div
                style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 10,
                    justifyContent: 'space-between',
                    marginBottom: 14,
                }}
            >
                <Space wrap>
                    <Input
                        allowClear
                        prefix={<SearchOutlined />}
                        placeholder="Tìm tên, tên đăng nhập, email"
                        value={q}
                        onChange={e => {
                            setQ(e.target.value);
                            setPage(1);
                        }}
                        style={{ width: 260 }}
                        maxLength={60}
                    />
                    {!fixed && (
                        <Select
                            style={{ width: 150 }}
                            value={status}
                            onChange={v => {
                                setStatus(v);
                                setPage(1);
                            }}
                            options={[
                                { value: '', label: 'Mọi trạng thái' },
                                ...Object.entries(STATUS).map(([value, s]) => ({ value, label: s.text })),
                            ]}
                        />
                    )}
                    {!fixed && (
                        <Select
                            style={{ width: 150 }}
                            value={role}
                            onChange={v => {
                                setRole(v);
                                setPage(1);
                            }}
                            options={[
                                { value: '', label: 'Mọi vai trò' },
                                { value: 'LEARNER', label: 'Học viên' },
                                { value: 'ADMIN', label: 'Quản trị viên' },
                            ]}
                        />
                    )}
                </Space>
                {!fixed && (
                    <Button type="primary" icon={<PlusOutlined />} onClick={() => setPassword('new')}>
                        Tạo tài khoản
                    </Button>
                )}
            </div>
            <Table<AdminUser>
                rowKey="id"
                loading={list.isFetching}
                dataSource={list.data?.items}
                scroll={{ x: 900 }}
                pagination={{
                    current: page,
                    pageSize: 20,
                    total: list.data?.total ?? 0,
                    onChange: setPage,
                    showSizeChanger: false,
                    hideOnSinglePage: true,
                }}
                columns={[
                    {
                        title: 'Tài khoản',
                        fixed: 'left',
                        render: (_, u) => (
                            <div>
                                <b>{u.displayName}</b>{' '}
                                {u.role === 'ADMIN' && (
                                    <Tag color="gold" bordered={false}>
                                        Admin
                                    </Tag>
                                )}
                                <div className="muted" style={{ fontSize: 12 }}>
                                    @{u.username}
                                    {u.email ? ` · ${u.email}` : ''}
                                </div>
                            </div>
                        ),
                    },
                    {
                        title: 'Trạng thái',
                        render: (_, u) => (
                            <Space size={4} wrap>
                                <Tag color={STATUS[u.status].color} bordered={false}>
                                    {STATUS[u.status].text}
                                </Tag>
                                {u.locked && (
                                    <Tag icon={<LockOutlined />} color="red" bordered={false}>
                                        Tạm khóa
                                    </Tag>
                                )}
                                {u.mustChangePassword && <Tag bordered={false}>Chờ đổi mật khẩu</Tag>}
                            </Space>
                        ),
                    },
                    { title: 'Từ đã học', align: 'right', render: (_, u) => formatNumber(u.learned) },
                    { title: 'Thời gian học', align: 'right', render: (_, u) => formatMinutes(u.seconds) },
                    {
                        title: 'Học gần nhất',
                        render: (_, u) => (u.lastStudyDay ? dayjs(u.lastStudyDay).format('DD/MM/YYYY') : '—'),
                    },
                    {
                        title: 'Đăng nhập gần nhất',
                        render: (_, u) => (u.lastLoginAt ? dayjs(u.lastLoginAt).format('HH:mm DD/MM') : '—'),
                    },
                    { title: 'Tạo lúc', render: (_, u) => dayjs(u.createdAt).format('DD/MM/YYYY') },
                    { title: '', fixed: 'right', render: (_, u) => actions(u) },
                ]}
            />
            <PasswordModal user={password} open={password !== null} onClose={() => setPassword(null)} />
            <EditModal user={edit} onClose={() => setEdit(null)} />
        </>
    );
}

function AuditLog() {
    const [page, setPage] = useState(1);
    const list = useQuery({
        queryKey: ['admin', 'audit', page],
        queryFn: () => get<Paged<AuditEntry>>(`/api/admin/audit-logs?page=${page}&pageSize=30`),
        placeholderData: keepPreviousData,
    });
    if (list.error) return <ErrorState error={list.error} onRetry={() => void list.refetch()} />;
    return (
        <Table<AuditEntry>
            rowKey="id"
            size="small"
            loading={list.isFetching}
            dataSource={list.data?.items}
            scroll={{ x: 700 }}
            pagination={{
                current: page,
                pageSize: 30,
                total: list.data?.total ?? 0,
                onChange: setPage,
                showSizeChanger: false,
            }}
            columns={[
                { title: 'Thời điểm', render: (_, a) => dayjs(a.createdAt).format('HH:mm:ss DD/MM/YYYY'), width: 170 },
                {
                    title: 'Hành động',
                    render: (_, a) => (
                        <Tag
                            color={
                                a.action === 'login-failed'
                                    ? 'red'
                                    : a.action.startsWith('user-')
                                      ? 'blue'
                                      : a.action.startsWith('book-')
                                        ? 'purple'
                                        : undefined
                            }
                            bordered={false}
                        >
                            {ACTION[a.action] ?? a.action}
                        </Tag>
                    ),
                },
                { title: 'Người làm', render: (_, a) => (a.actor ? `@${a.actor.username}` : '—') },
                {
                    title: 'Liên quan',
                    render: (_, a) =>
                        a.target
                            ? `@${a.target.username}`
                            : typeof a.detail?.username === 'string'
                              ? `@${a.detail.username}`
                              : typeof a.detail?.title === 'string'
                                ? `Sách ${a.detail.title}`
                                : '—',
                },
                { title: 'IP', dataIndex: 'ip', render: ip => <span className="muted">{ip ?? '—'}</span> },
            ]}
        />
    );
}

export default function AdminPage() {
    const { me } = useAuth();
    const overview = useQuery({
        queryKey: ['admin', 'overview'],
        queryFn: () => get<OverviewData>('/api/admin/overview'),
        enabled: me?.role === 'ADMIN',
    });
    if (me?.role !== 'ADMIN')
        return <Result status="403" title="Không có quyền truy cập" subTitle="Trang này chỉ dành cho quản trị viên." />;
    const o = overview.data;
    return (
        <>
            <PageHeader
                eyebrow="Quản trị"
                title="Quản lý học viên và sách"
                description="Tạo tài khoản, duyệt đăng ký, đặt lại mật khẩu, khóa tài khoản, nhập sách và xem nhật ký hoạt động."
            />
            <Row gutter={[12, 12]} style={{ marginBottom: 18 }}>
                <Col xs={12} md={6}>
                    <StatTile
                        label="Tài khoản hoạt động"
                        value={o ? formatNumber(o.users.active) : '…'}
                        hint={o ? `${o.users.disabled} đã khóa` : undefined}
                    />
                </Col>
                <Col xs={12} md={6}>
                    <StatTile
                        label="Chờ duyệt"
                        color={o?.users.pending ? '#c4621f' : undefined}
                        value={o ? o.users.pending : '…'}
                    />
                </Col>
                <Col xs={12} md={6}>
                    <StatTile label="Học trong 7 ngày" value={o ? o.activeLearners7d : '…'} hint="người học" />
                </Col>
                <Col xs={12} md={6}>
                    <StatTile
                        label="Lần học hôm nay"
                        value={o ? o.sessionsToday : '…'}
                        hint={o ? `${formatNumber(o.words)} từ trong hệ thống` : undefined}
                    />
                </Col>
            </Row>
            <Card>
                <Tabs
                    items={[
                        { key: 'users', label: 'Tài khoản', children: <Users /> },
                        {
                            key: 'pending',
                            label: (
                                <Badge count={o?.users.pending ?? 0} size="small" offset={[10, 0]}>
                                    Chờ duyệt
                                </Badge>
                            ),
                            children: <Users status="PENDING" />,
                        },
                        { key: 'books', label: 'Sách', children: <Books /> },
                        { key: 'audit', label: 'Nhật ký', children: <AuditLog /> },
                    ]}
                />
            </Card>
        </>
    );
}
