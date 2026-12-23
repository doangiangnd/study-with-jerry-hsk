import { HttpException } from '@nestjs/common';
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

const COST = { N: 2 ** 15, r: 8, p: 3, maxmem: 2 ** 26 },
    KEY_LENGTH = 32,
    MAX_PENDING = 16;
let pending = 0;

/** Bộ gõ tiếng Việt có thể gõ cùng một chữ thành hai chuỗi Unicode khác nhau, nên chuẩn hóa trước khi băm. */
async function derive(password: string, salt: string, cost = COST): Promise<Buffer> {
    // Băm tốn CPU và bộ nhớ: dồn quá nhiều thì từ chối, để server vẫn phục vụ người đang học.
    if (pending >= MAX_PENDING) throw new HttpException('busy', 429);
    pending++;
    try {
        return await new Promise((resolve, reject) =>
            scrypt(password.normalize('NFKC'), salt, KEY_LENGTH, cost, (err, key) =>
                err ? reject(err) : resolve(key),
            ),
        );
    } finally {
        pending--;
    }
}

/** Định dạng lưu: scrypt$N$r$p$salt$hash. Cùng thuật toán với bản cũ nên mật khẩu cũ vẫn đăng nhập được. */
export async function hashPassword(password: string) {
    const salt = randomBytes(16).toString('hex');
    return `scrypt$${COST.N}$${COST.r}$${COST.p}$${salt}$${(await derive(password, salt)).toString('hex')}`;
}

export const legacyHash = (salt: string, hash: string) => `scrypt$${COST.N}$${COST.r}$${COST.p}$${salt}$${hash}`;

const DUMMY = legacyHash('0'.repeat(32), '0'.repeat(64));

/** Không có tài khoản vẫn băm như thật, để thời gian trả lời không tiết lộ tên nào tồn tại. */
export async function verifyPassword(password: string, stored: string | null) {
    const [kind, N, r, p, salt, hash] = (stored ?? DUMMY).split('$');
    if (kind !== 'scrypt' || !salt || !hash) return false;
    const key = await derive(password, salt, { N: Number(N), r: Number(r), p: Number(p), maxmem: COST.maxmem });
    const expected = Buffer.from(hash, 'hex');
    return stored !== null && expected.length === key.length && timingSafeEqual(key, expected);
}

export const newToken = () => randomBytes(32).toString('base64url');
export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
