'use client';
import type { FormInstance } from 'antd';
import { PASSWORD_MAX, PASSWORD_MIN, USERNAME } from '@swj/shared';
import type { Rule } from 'antd/es/form';
import { errorText, fieldOf } from './errors';

/** Hiện lỗi từ server ngay dưới ô nhập liên quan; trả về thông báo chung khi lỗi không gắn với ô nào. */
export function showServerError(form: FormInstance, err: unknown): string | null {
    const field = fieldOf(err);
    if (field && form.getFieldInstance(field) !== undefined) {
        form.setFields([{ name: field, errors: [errorText(err)] }]);
        return null;
    }
    return errorText(err);
}

export const usernameRules: Rule[] = [
    { required: true, message: 'Nhập tên đăng nhập.' },
    {
        transform: v =>
            String(v ?? '')
                .trim()
                .toLowerCase(),
        pattern: USERNAME,
        message: 'Từ 3 đến 30 ký tự: chữ thường không dấu, số, dấu chấm, gạch ngang hoặc gạch dưới.',
    },
    {
        validator: (_, v) =>
            String(v ?? '')
                .trim()
                .toLowerCase() === 'admin'
                ? Promise.reject(new Error('Tên này đã được dành riêng.'))
                : Promise.resolve(),
    },
];

export const displayNameRules: Rule[] = [
    { required: true, whitespace: true, message: 'Nhập tên hiển thị.' },
    { max: 60, message: 'Tối đa 60 ký tự.' },
];
export const emailRules: Rule[] = [{ type: 'email', message: 'Email chưa đúng định dạng.' }, { max: 254 }];

export const passwordRules: Rule[] = [
    { required: true, message: 'Nhập mật khẩu.' },
    { min: PASSWORD_MIN, message: `Mật khẩu cần ít nhất ${PASSWORD_MIN} ký tự.` },
    { max: PASSWORD_MAX, message: `Tối đa ${PASSWORD_MAX} ký tự.` },
];

export const confirmRules = (field = 'password'): Rule[] => [
    { required: true, message: 'Nhập lại mật khẩu.' },
    ({ getFieldValue }) => ({
        validator: (_, v) =>
            !v || getFieldValue(field) === v
                ? Promise.resolve()
                : Promise.reject(new Error('Hai mật khẩu chưa khớp nhau.')),
    }),
];

/** Mật khẩu ngẫu nhiên dễ đọc (bỏ các ký tự dễ nhầm), dùng cho mật khẩu tạm admin cấp. */
export function randomPassword(length = 14) {
    const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const bytes = crypto.getRandomValues(new Uint32Array(length));
    return [...bytes].map(b => chars[b % chars.length]).join('');
}
