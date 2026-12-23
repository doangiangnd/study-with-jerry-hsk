import { z } from 'zod';

const schema = z.object({
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    PORT: z.coerce.number().int().positive().default(3000),
    DATABASE_URL: z.string().min(1, 'Thiếu DATABASE_URL (chuỗi kết nối PostgreSQL).'),
    DATABASE_POOL: z.coerce.number().int().min(1).max(50).default(5),
    /** Tài khoản admin được tạo, hoặc đặt lại mật khẩu khi ADMIN_PASSWORD đổi, mỗi lần khởi động. */
    ADMIN_USERNAME: z.string().trim().toLowerCase().default('admin'),
    ADMIN_PASSWORD: z.string().trim().optional(),
    /** Thư mục giao diện đã build (next build). */
    WEB_DIR: z.string().optional(),
    /** Cookie chỉ gửi qua HTTPS. Mặc định bật khi chạy production. */
    COOKIE_SECURE: z.enum(['true', 'false']).optional(),
    /** Số lần thử đăng nhập/đăng ký mỗi phút cho một địa chỉ IP. */
    AUTH_RATE_LIMIT: z.coerce.number().int().min(1).default(10),
    /** Chỉ dùng khi dev: các Origin khác được phép gửi request ghi dữ liệu (giao diện next dev ở cổng khác), cách nhau bằng dấu phẩy. */
    TRUSTED_ORIGINS: z.string().optional(),
});

export type Env = z.infer<typeof schema> & { secureCookies: boolean; trustedOrigins: string[] };

let cached: Env | null = null;

/** Đọc và kiểm tra biến môi trường một lần; thiếu hoặc sai thì dừng ngay khi khởi động. */
export function env(): Env {
    if (cached) return cached;
    const parsed = schema.safeParse(process.env);
    if (!parsed.success)
        throw new Error(
            'Cấu hình sai: ' + parsed.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; '),
        );
    const value = parsed.data;
    cached = {
        ...value,
        secureCookies: value.COOKIE_SECURE ? value.COOKIE_SECURE === 'true' : value.NODE_ENV === 'production',
        trustedOrigins:
            value.NODE_ENV === 'production'
                ? []
                : (value.TRUSTED_ORIGINS ?? '')
                      .split(',')
                      .map(s => s.trim())
                      .filter(Boolean),
    };
    return cached;
}
