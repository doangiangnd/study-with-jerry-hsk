import { PASSWORD_MAX, PASSWORD_MIN, USERNAME } from '@swj/shared';
import { z } from 'zod';

export const username = z
    .string()
    .trim()
    .toLowerCase()
    .regex(USERNAME, 'username')
    .refine(v => v !== 'admin', 'username');
export const displayName = z.string().trim().min(1, 'display-name').max(60, 'display-name');
export const email = z
    .string()
    .trim()
    .toLowerCase()
    .max(254, 'email')
    .email('email')
    .nullable()
    .optional()
    .or(z.literal('').transform(() => null));
export const password = z
    .string()
    .min(PASSWORD_MIN, 'password')
    .max(PASSWORD_MAX, 'password')
    .refine(v => [...v].length >= PASSWORD_MIN, 'password');

/** Mật khẩu không được trùng tên đăng nhập; hai ô nhập phải khớp. */
const confirmed = <T extends z.ZodObject>(schema: T, field = 'password') =>
    schema.superRefine((v: Record<string, unknown>, ctx) => {
        if (v[field] !== v[field + 'Confirmation'])
            ctx.addIssue({ code: 'custom', path: [field + 'Confirmation'], message: 'password-confirmation' });
        if (typeof v.username === 'string' && String(v[field]).toLowerCase() === v.username)
            ctx.addIssue({ code: 'custom', path: [field], message: 'password-username' });
    });

export const loginSchema = z.object({
    username: z.string().trim().toLowerCase().max(60, 'login'),
    password: z.string().max(PASSWORD_MAX, 'login'),
    remember: z.boolean().default(false),
});

export const registerSchema = confirmed(
    z.object({ username, displayName, email, password, passwordConfirmation: z.string() }),
);

export const changePasswordSchema = z
    .object({
        currentPassword: z.string().max(PASSWORD_MAX, 'current-password'),
        password,
        passwordConfirmation: z.string(),
    })
    .superRefine((v, ctx) => {
        if (v.password !== v.passwordConfirmation)
            ctx.addIssue({ code: 'custom', path: ['passwordConfirmation'], message: 'password-confirmation' });
        if (v.password === v.currentPassword)
            ctx.addIssue({ code: 'custom', path: ['password'], message: 'password-same' });
    });

export const profileSchema = z.object({ displayName, email });

export const createUserSchema = confirmed(
    z.object({
        username,
        displayName,
        email,
        password,
        passwordConfirmation: z.string(),
        role: z.enum(['ADMIN', 'LEARNER']).default('LEARNER'),
    }),
);
export const updateUserSchema = z.object({
    displayName: displayName.optional(),
    email,
    role: z.enum(['ADMIN', 'LEARNER']).optional(),
    status: z.enum(['ACTIVE', 'DISABLED']).optional(),
});
export const resetPasswordSchema = confirmed(z.object({ password, passwordConfirmation: z.string() }));
