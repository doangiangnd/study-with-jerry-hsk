/** Schema PostgreSQL chứa các bảng của ứng dụng. Schema public để nguyên cho dữ liệu của phiên bản cũ. */
export const APP_SCHEMA = 'app';

/** Thêm ?schema=app vào chuỗi kết nối cho Prisma Migrate, giữ nguyên các tham số khác (sslmode...). */
export function appDatabaseUrl(url = '') {
    if (!url) return '';
    const parsed = new URL(url);
    parsed.searchParams.set('schema', APP_SCHEMA);
    return parsed.toString();
}
