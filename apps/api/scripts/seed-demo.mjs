// Tạo (hoặc đặt lại) tài khoản học viên dùng thử trên database chạy ở máy dev.
// Chỉ chạy với database ở localhost và khi không phải production, để không bao giờ ghi vào database thật.
//   DATABASE_URL=postgres://... DEMO_USERNAME=hocvien DEMO_PASSWORD=... node scripts/seed-demo.mjs
import pg from 'pg';
import { hashPassword } from '../dist/common/security/password.js';

const url = process.env.DATABASE_URL ?? '';
const username = (process.env.DEMO_USERNAME ?? 'hocvien').toLowerCase();
const password = process.env.DEMO_PASSWORD ?? '';

let host = '';
try {
    host = new URL(url).hostname;
} catch {
    /* kiểm tra bên dưới */
}
if (process.env.NODE_ENV === 'production' || !['localhost', '127.0.0.1', '::1', '[::1]'].includes(host)) {
    console.error('seed-demo: chỉ chạy với database ở localhost (máy dev). Bỏ qua.');
    process.exit(1);
}
if (password.length < 8) {
    console.error('seed-demo: DEMO_PASSWORD cần ít nhất 8 ký tự.');
    process.exit(1);
}

const client = new pg.Client({ connectionString: url, options: '-c search_path=app' });
await client.connect();
try {
    const hash = await hashPassword(password);
    await client.query(
        `INSERT INTO users (username, display_name, password_hash, role, status, must_change_password, updated_at)
     VALUES ($1, $2, $3, 'LEARNER', 'ACTIVE', false, now())
     ON CONFLICT (username) DO UPDATE SET password_hash = excluded.password_hash, status = 'ACTIVE', role = 'LEARNER',
       must_change_password = false, failed_logins = 0, locked_until = NULL, updated_at = now()`,
        [username, 'Học viên dùng thử', hash],
    );
    console.log(`seed-demo: tài khoản học viên "${username}" đã sẵn sàng.`);
} finally {
    await client.end();
}
