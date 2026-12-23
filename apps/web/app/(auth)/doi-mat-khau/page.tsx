'use client';
import { Alert, App, Button, Form, Input, Spin, Typography } from 'antd';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { post } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { confirmRules, passwordRules, showServerError } from '@/lib/forms';

interface Values {
    currentPassword: string;
    password: string;
    passwordConfirmation: string;
}

/** Bắt buộc đổi mật khẩu tạm do quản trị viên cấp trước khi vào học. */
export default function ForcePasswordPage() {
    const { me, loading, refresh, logout } = useAuth(),
        router = useRouter(),
        { message } = App.useApp();
    const [form] = Form.useForm<Values>();
    const [error, setError] = useState<string | null>(null),
        [busy, setBusy] = useState(false);

    useEffect(() => {
        if (loading) return;
        if (!me) router.replace('/dang-nhap/');
        else if (!me.mustChangePassword) router.replace('/');
    }, [loading, me, router]);

    if (loading || !me)
        return (
            <div className="center-screen">
                <Spin />
            </div>
        );

    const submit = async (values: Values) => {
        setBusy(true);
        setError(null);
        try {
            await post('/api/account/password', values);
            await refresh();
            message.success('Đã đổi mật khẩu. Lần sau hãy đăng nhập bằng mật khẩu mới.', 6);
            router.replace('/');
        } catch (err) {
            setError(showServerError(form, err));
            setBusy(false);
        }
    };

    return (
        <>
            <h2>Đặt mật khẩu mới</h2>
            <Typography.Paragraph type="secondary">
                Xin chào <b>{me.displayName}</b>. Tài khoản của bạn đang dùng mật khẩu tạm do quản trị viên cấp; hãy đặt
                mật khẩu riêng để tiếp tục.
            </Typography.Paragraph>
            <Alert
                type="warning"
                showIcon
                style={{ marginBottom: 16 }}
                title="Sau bước này, mật khẩu tạm không dùng được nữa"
                description={
                    <>
                        Từ lần sau, hãy đăng nhập bằng tên <b>{me.username}</b> và <b>mật khẩu mới</b> bạn đặt ở đây.
                        Nhớ ghi lại hoặc lưu vào trình quản lý mật khẩu.
                    </>
                }
            />
            {error && <Alert type="error" showIcon title={error} style={{ marginBottom: 16 }} />}
            <Form<Values>
                form={form}
                layout="vertical"
                size="large"
                onFinish={submit}
                requiredMark={false}
                disabled={busy}
            >
                <input type="text" name="username" autoComplete="username" value={me.username} readOnly hidden />
                <Form.Item
                    name="currentPassword"
                    label="Mật khẩu tạm"
                    rules={[{ required: true, message: 'Nhập mật khẩu tạm.' }]}
                >
                    <Input.Password autoComplete="current-password" autoFocus maxLength={128} />
                </Form.Item>
                <Form.Item name="password" label="Mật khẩu mới" rules={passwordRules} hasFeedback>
                    <Input.Password autoComplete="new-password" maxLength={128} />
                </Form.Item>
                <Form.Item
                    name="passwordConfirmation"
                    label="Nhập lại mật khẩu mới"
                    dependencies={['password']}
                    rules={confirmRules()}
                    hasFeedback
                >
                    <Input.Password autoComplete="new-password" maxLength={128} />
                </Form.Item>
                <Button type="primary" htmlType="submit" block loading={busy}>
                    Lưu và tiếp tục
                </Button>
            </Form>
            <Button type="link" block style={{ marginTop: 12 }} onClick={() => void logout()}>
                Đăng xuất
            </Button>
        </>
    );
}
