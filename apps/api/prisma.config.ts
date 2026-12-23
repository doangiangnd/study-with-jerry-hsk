import { defineConfig } from 'prisma/config';
import { appDatabaseUrl } from './src/config/database-url';

// Bảng của ứng dụng nằm trong schema "app"; schema public giữ nguyên dữ liệu của phiên bản cũ.
// DATABASE_URL chỉ cần khi chạy migrate; build (prisma generate) không kết nối database.
export default defineConfig({
    schema: 'prisma/schema.prisma',
    migrations: { path: 'prisma/migrations' },
    datasource: { url: appDatabaseUrl(process.env.DATABASE_URL) },
});
