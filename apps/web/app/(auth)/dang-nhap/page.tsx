'use client';
import { LockOutlined, UserOutlined } from '@ant-design/icons';
import type { Me } from '@swj/shared';
import { Alert, Button, Checkbox, Form, Input, Typography } from 'antd';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { post } from '@/lib/api';
import { safeNext, useAuth } from '@/lib/auth';
import { errorText } from '@/lib/errors';

interface Values {
    username: string;
    password: string;
    remember: boolean;
}

function LoginForm() {
    const { me, loading, setMe } = useAuth(),
        router = useRouter(),
        params = useSearchParams();
    const next = safeNext(params.get('next'));
    const [error, setError] = useState<string | null>(null),
        [busy, setBusy] = useState(false);

    useEffect(() => {
        if (!loading && me) router.replace(me.mustChangePassword ? '/doi-mat-khau/' : next);
    }, [loading, me, next, router]);

    const submit = async (values: Values) => {
        setBusy(true);
        setError(null);
        try {
            const user = await post<Me>('/api/auth/login', { ...values, username: values.username.trim() });
            setMe(user);
            router.replace(user.mustChangePassword ? '/doi-mat-khau/' : next);
        } catch (err) {
            setError(errorText(err));
            setBusy(false);
        }
    };

    return (
        <>
            <h2>Đăng nhập</h2>
            <Typography.Paragraph type="secondary">
                Chào mừng bạn quay lại. Đăng nhập để học tiếp từ chỗ đã dừng.
            </Typography.Paragraph>
            {error && <Alert type="error" showIcon title={error} style={{ marginBottom: 16 }} />}
            <Form<Values>
                layout="vertical"
                size="large"
                onFinish={submit}
                initialValues={{ remember: true }}
                requiredMark={false}
                disabled={busy}
            >
                <Form.Item
                    name="username"
                    label="Tên đăng nhập"
                    rules={[{ required: true, whitespace: true, message: 'Nhập tên đăng nhập.' }]}
                >
                    <Input
                        prefix={<UserOutlined />}
                        autoComplete="username"
                        autoCapitalize="none"
                        spellCheck={false}
                        autoFocus
                        maxLength={60}
                    />
                </Form.Item>
                <Form.Item name="password" label="Mật khẩu" rules={[{ required: true, message: 'Nhập mật khẩu.' }]}>
                    <Input.Password prefix={<LockOutlined />} autoComplete="current-password" maxLength={128} />
                </Form.Item>
                <Form.Item
                    name="remember"
                    valuePropName="checked"
                    extra="Không chọn khi dùng máy chung: phiên tự hết sau 12 giờ."
                >
                    <Checkbox>Ghi nhớ đăng nhập 30 ngày</Checkbox>
                </Form.Item>
                <Button type="primary" htmlType="submit" block loading={busy}>
                    Đăng nhập
                </Button>
            </Form>
            <Typography.Paragraph type="secondary" style={{ marginTop: 24, textAlign: 'center' }}>
                Chưa có tài khoản? <Link href="/dang-ky/">Đăng ký</Link> và chờ quản trị viên duyệt.
                <br />
                Quên mật khẩu? Hãy nhờ quản trị viên đặt lại.
            </Typography.Paragraph>
        </>
    );
}

export default function LoginPage() {
    return (
        <Suspense>
            <LoginForm />
        </Suspense>
    );
}
