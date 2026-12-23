'use client';
import { Alert, Button, Form, Input, Result, Typography } from 'antd';
import Link from 'next/link';
import { useState } from 'react';
import { post } from '@/lib/api';
import { confirmRules, displayNameRules, emailRules, passwordRules, showServerError, usernameRules } from '@/lib/forms';

interface Values {
    username: string;
    displayName: string;
    email?: string;
    password: string;
    passwordConfirmation: string;
}

export default function RegisterPage() {
    const [form] = Form.useForm<Values>();
    const [error, setError] = useState<string | null>(null),
        [busy, setBusy] = useState(false),
        [done, setDone] = useState<string | null>(null);

    const submit = async (values: Values) => {
        setBusy(true);
        setError(null);
        try {
            await post('/api/auth/register', {
                ...values,
                username: values.username.trim().toLowerCase(),
                email: values.email?.trim() || null,
            });
            setDone(values.username.trim().toLowerCase());
        } catch (err) {
            setError(showServerError(form, err));
        } finally {
            setBusy(false);
        }
    };

    if (done) {
        return (
            <Result
                status="success"
                title="Đã gửi đăng ký"
                subTitle={
                    <>
                        Tài khoản <b>{done}</b> đang chờ quản trị viên duyệt. Sau khi được duyệt, bạn đăng nhập bằng mật
                        khẩu vừa đặt.
                    </>
                }
                extra={
                    <Link href="/dang-nhap/">
                        <Button type="primary">Về trang đăng nhập</Button>
                    </Link>
                }
            />
        );
    }

    return (
        <>
            <h2>Tạo tài khoản</h2>
            <Typography.Paragraph type="secondary">
                Đăng ký xong, tài khoản cần quản trị viên duyệt trước khi dùng.
            </Typography.Paragraph>
            {error && <Alert type="error" showIcon title={error} style={{ marginBottom: 16 }} />}
            <Form<Values> form={form} layout="vertical" onFinish={submit} requiredMark="optional" disabled={busy}>
                <Form.Item name="displayName" label="Tên hiển thị" rules={displayNameRules}>
                    <Input autoComplete="name" maxLength={60} autoFocus />
                </Form.Item>
                <Form.Item
                    name="username"
                    label="Tên đăng nhập"
                    rules={usernameRules}
                    extra="Chữ thường không dấu, số và . _ -"
                >
                    <Input autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={30} />
                </Form.Item>
                <Form.Item name="email" label="Email" rules={emailRules}>
                    <Input type="email" autoComplete="email" maxLength={254} />
                </Form.Item>
                <Form.Item name="password" label="Mật khẩu" rules={passwordRules} hasFeedback>
                    <Input.Password autoComplete="new-password" maxLength={128} />
                </Form.Item>
                <Form.Item
                    name="passwordConfirmation"
                    label="Nhập lại mật khẩu"
                    dependencies={['password']}
                    rules={confirmRules()}
                    hasFeedback
                >
                    <Input.Password autoComplete="new-password" maxLength={128} />
                </Form.Item>
                <Button type="primary" htmlType="submit" size="large" block loading={busy}>
                    Gửi đăng ký
                </Button>
            </Form>
            <Typography.Paragraph type="secondary" style={{ marginTop: 24, textAlign: 'center' }}>
                Đã có tài khoản? <Link href="/dang-nhap/">Đăng nhập</Link>
            </Typography.Paragraph>
        </>
    );
}
