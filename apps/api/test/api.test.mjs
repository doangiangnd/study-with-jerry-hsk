// Chạy server thật trên một database PostgreSQL mới tạo, rồi gọi qua HTTP như trình duyệt (cookie + CSRF).
// Cần TEST_DATABASE_URL trỏ tới một PostgreSQL mà tài khoản có quyền CREATE DATABASE.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
/** Khóa học trong prisma/content theo thứ tự hiển thị: [slug, số từ]. */
const CONTENT = readdirSync(join(root, 'prisma', 'content'))
    .filter(f => f.endsWith('.json'))
    .map(f => JSON.parse(readFileSync(join(root, 'prisma', 'content', f), 'utf8')))
    .sort((a, b) => a.position - b.position)
    .map(c => [c.slug, c.words.length]);
const CONTENT_WORDS = CONTENT.reduce((n, [, words]) => n + words, 0);
const BASE_URL = process.env.TEST_DATABASE_URL;
if (!BASE_URL) throw new Error('Đặt TEST_DATABASE_URL, ví dụ postgres://postgres:t@127.0.0.1:55439/postgres');
const PORT = 3977,
    BASE = `http://localhost:${PORT}`,
    ADMIN_PASSWORD = 'quan-tri-thu-nghiem-' + Date.now();
const dbName = 'swj_test_' + Date.now().toString(36);
const dbUrl = Object.assign(new URL(BASE_URL), { pathname: '/' + dbName }).toString();
let server;

async function sql(url, text, params) {
    const client = new pg.Client(url);
    await client.connect();
    try {
        return (await client.query(text, params)).rows;
    } finally {
        await client.end();
    }
}

async function start() {
    server = spawn(process.execPath, ['dist/main.js'], {
        cwd: root,
        stdio: ['ignore', 'ignore', 'inherit'],
        env: {
            ...process.env,
            NODE_ENV: 'test',
            PORT: String(PORT),
            DATABASE_URL: dbUrl,
            ADMIN_PASSWORD,
            AUTH_RATE_LIMIT: '1000',
            WEB_DIR: join(root, 'test', 'fixtures', 'web'),
        },
    });
    for (let i = 0; i < 150; i++) {
        if (
            await fetch(BASE + '/healthz').then(
                r => r.ok,
                () => false,
            )
        )
            return;
        await new Promise(r => setTimeout(r, 100));
    }
    throw new Error('server không khởi động');
}
async function stop() {
    const exited = new Promise(r => server.once('exit', r));
    server.kill();
    await exited;
}

before(async () => {
    await sql(BASE_URL, `CREATE DATABASE ${dbName}`);
    execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
        cwd: root,
        env: { ...process.env, DATABASE_URL: dbUrl },
        stdio: 'ignore',
    });
    await start();
});
after(async () => {
    await stop();
    await sql(BASE_URL, `DROP DATABASE ${dbName} WITH (FORCE)`);
});

/** Một "trình duyệt": giữ cookie, tự gửi X-XSRF-TOKEN. */
function browser() {
    const jar = new Map();
    const store = res => {
        for (const line of res.headers.getSetCookie()) {
            const [pair, ...attrs] = line.split(';'),
                [name, ...value] = pair.split('=');
            if (attrs.some(a => /max-age=0|expires=thu, 01 jan 1970/i.test(a))) jar.delete(name.trim());
            else jar.set(name.trim(), value.join('='));
        }
    };
    async function call(method, path, body, headers = {}) {
        if (method !== 'GET' && !jar.has('XSRF-TOKEN')) store(await fetch(BASE + '/api/auth/csrf'));
        const res = await fetch(BASE + path, {
            method,
            redirect: 'manual',
            headers: {
                cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '),
                ...(method !== 'GET' && { 'x-xsrf-token': decodeURIComponent(jar.get('XSRF-TOKEN') ?? '') }),
                ...(body !== undefined && { 'content-type': 'application/json' }),
                ...headers,
            },
            body: body === undefined ? undefined : JSON.stringify(body),
        });
        store(res);
        const text = await res.text();
        let data = null;
        try {
            data = JSON.parse(text);
        } catch {
            data = text;
        }
        return { status: res.status, data, headers: res.headers };
    }
    return {
        jar,
        call,
        get: path => call('GET', path),
        post: (path, body = {}) => call('POST', path, body),
        patch: (path, body) => call('PATCH', path, body),
        del: path => call('DELETE', path),
    };
}

let serial = 0;
const PASSWORD = 'mat-khau-hoc-1';
async function asAdmin() {
    const b = browser();
    assert.equal((await b.post('/api/auth/login', { username: 'admin', password: ADMIN_PASSWORD })).status, 200);
    return b;
}
/** Admin tạo tài khoản, người học đăng nhập và đổi mật khẩu tạm. */
async function learner(admin) {
    const username = `hoc-vien-${Date.now().toString(36)}-${++serial}`;
    const made = await admin.post('/api/admin/users', {
        username,
        displayName: 'Học viên ' + serial,
        password: 'mat-khau-tam-1',
        passwordConfirmation: 'mat-khau-tam-1',
    });
    assert.equal(made.status, 201, JSON.stringify(made.data));
    const b = browser();
    assert.equal((await b.post('/api/auth/login', { username, password: 'mat-khau-tam-1' })).status, 200);
    assert.equal(
        (
            await b.post('/api/account/password', {
                currentPassword: 'mat-khau-tam-1',
                password: PASSWORD,
                passwordConfirmation: PASSWORD,
            })
        ).status,
        200,
    );
    return Object.assign(b, { id: made.data.id, username });
}

test('bảo mật: CSRF, nguồn gọi, header, cần đăng nhập', async () => {
    const b = browser();
    const noToken = await fetch(BASE + '/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}',
    });
    assert.deepEqual([noToken.status, (await noToken.json()).message], [403, 'csrf']);
    assert.equal(
        (await b.call('POST', '/api/auth/login', { username: 'a', password: 'b' }, { origin: 'https://evil.example' }))
            .data.message,
        'origin',
    );
    const me = await b.get('/api/auth/me');
    assert.deepEqual([me.status, me.data.message], [401, 'unauthenticated']);
    assert.equal((await b.get('/api/courses')).status, 401);
    assert.equal(me.headers.get('x-content-type-options'), 'nosniff');
    assert.match(me.headers.get('content-security-policy'), /default-src 'none'/);
    assert.equal(me.headers.get('x-powered-by'), null);
    const page = await fetch(BASE + '/');
    assert.equal(page.status, 200);
    const csp = page.headers.get('content-security-policy');
    assert.match(csp, /script-src 'self' 'sha256-[A-Za-z0-9+/=]+'/);
    assert.doesNotMatch(csp, /unsafe-inline'[^;]*;?\s*$|script-src[^;]*unsafe-inline/);
    // Service worker cần gọi mạng cùng tên miền: không dùng CSP chặn hết của API, luôn kiểm tra bản mới.
    const sw = await fetch(BASE + '/sw.js');
    assert.equal(sw.status, 200);
    assert.match(sw.headers.get('content-security-policy'), /^default-src 'self'/);
    assert.equal(sw.headers.get('cache-control'), 'no-cache');
    assert.equal((await fetch(BASE + '/khong-co-trang-nay')).status, 404);
    assert.equal((await fetch(BASE + '/..%2f..%2fpackage.json')).status, 404);
});

test('đăng ký chờ duyệt, đăng nhập, đăng xuất, khóa tạm khi sai nhiều lần', async () => {
    const admin = await asAdmin(),
        guest = browser(),
        username = 'tu-dang-ky-' + Date.now().toString(36);
    const bad = await guest.post('/api/auth/register', {
        username,
        displayName: 'A',
        password: 'ngan',
        passwordConfirmation: 'ngan',
    });
    assert.deepEqual([bad.status, bad.data.message], [400, 'password']);
    assert.equal(
        (
            await guest.post('/api/auth/register', {
                username,
                displayName: 'A',
                password: PASSWORD,
                passwordConfirmation: PASSWORD + 'x',
            })
        ).data.message,
        'password-confirmation',
    );
    assert.equal(
        (
            await guest.post('/api/auth/register', {
                username: 'admin',
                displayName: 'A',
                password: PASSWORD,
                passwordConfirmation: PASSWORD,
            })
        ).data.message,
        'username',
    );
    assert.equal(
        (
            await guest.post('/api/auth/register', {
                username,
                displayName: 'Người tự đăng ký',
                password: PASSWORD,
                passwordConfirmation: PASSWORD,
            })
        ).status,
        201,
    );
    assert.equal(
        (
            await guest.post('/api/auth/register', {
                username,
                displayName: 'B',
                password: PASSWORD,
                passwordConfirmation: PASSWORD,
            })
        ).data.message,
        'username-taken',
    );
    assert.equal((await guest.post('/api/auth/login', { username, password: 'sai-mat-khau-1' })).data.message, 'login');
    assert.equal((await guest.post('/api/auth/login', { username, password: PASSWORD })).data.message, 'pending');

    const pending = (await admin.get('/api/admin/users?status=PENDING')).data.items.find(u => u.username === username);
    assert.equal((await admin.post(`/api/admin/users/${pending.id}/approve`)).status, 200);
    const me = await guest.post('/api/auth/login', {
        username: username.toUpperCase(),
        password: PASSWORD,
        remember: true,
    });
    assert.deepEqual([me.status, me.data.username, me.data.role], [200, username, 'LEARNER']);
    assert.match(guest.jar.get('swj_session'), /^[\w-]{40,}$/);
    assert.equal((await guest.get('/api/auth/me')).data.displayName, 'Người tự đăng ký');
    assert.equal((await guest.get('/api/admin/users')).status, 403);
    assert.equal((await guest.post('/api/auth/logout')).status, 200);
    assert.equal((await guest.get('/api/auth/me')).status, 401);

    // Gửi 14 lần sai cùng lúc: tối đa 10 lần được thử, sau đó khóa 15 phút kể cả khi nhập đúng.
    const attempts = await Promise.all(
        Array.from({ length: 14 }, () => browser().post('/api/auth/login', { username, password: 'sai-mat-khau-2' })),
    );
    assert.ok(attempts.filter(r => r.status === 401).length <= 10);
    const locked = await browser().post('/api/auth/login', { username, password: PASSWORD });
    assert.deepEqual([locked.status, locked.data.message], [429, 'locked']);
    assert.equal((await admin.post(`/api/admin/users/${pending.id}/unlock`)).status, 200);
    assert.equal((await browser().post('/api/auth/login', { username, password: PASSWORD })).status, 200);
});

test('admin: tạo tài khoản, mật khẩu tạm, đặt lại, khóa, nhật ký', async () => {
    const admin = await asAdmin(),
        username = 'do-admin-tao-' + Date.now().toString(36);
    const made = await admin.post('/api/admin/users', {
        username,
        displayName: 'Do admin tạo',
        password: 'mat-khau-tam-1',
        passwordConfirmation: 'mat-khau-tam-1',
    });
    assert.equal(made.status, 201);
    assert.equal(
        (
            await admin.post('/api/admin/users', {
                username,
                displayName: 'x',
                password: 'mat-khau-tam-1',
                passwordConfirmation: 'mat-khau-tam-1',
            })
        ).status,
        409,
    );
    const user = browser();
    assert.equal(
        (await user.post('/api/auth/login', { username, password: 'mat-khau-tam-1' })).data.mustChangePassword,
        true,
    );
    assert.equal((await user.get('/api/courses')).data.message, 'password-change-required');
    assert.equal(
        (
            await user.post('/api/account/password', {
                currentPassword: 'sai-roi-1',
                password: PASSWORD,
                passwordConfirmation: PASSWORD,
            })
        ).data.message,
        'current-password',
    );
    assert.equal(
        (
            await user.post('/api/account/password', {
                currentPassword: 'mat-khau-tam-1',
                password: PASSWORD,
                passwordConfirmation: PASSWORD,
            })
        ).status,
        200,
    );
    assert.equal((await user.get('/api/courses')).status, 200);

    const other = browser();
    await other.post('/api/auth/login', { username, password: PASSWORD });
    assert.equal((await user.get('/api/account/sessions')).data.length, 2);
    assert.equal((await user.post('/api/account/sessions/revoke-others')).data.signedOut, 1);
    assert.equal((await other.get('/api/auth/me')).status, 401);

    assert.equal(
        (
            await admin.post(`/api/admin/users/${made.data.id}/password`, {
                password: 'mat-khau-moi-1',
                passwordConfirmation: 'mat-khau-moi-1',
            })
        ).status,
        200,
    );
    assert.equal((await user.get('/api/auth/me')).status, 401);
    assert.equal(
        (await user.post('/api/auth/login', { username, password: 'mat-khau-moi-1' })).data.mustChangePassword,
        true,
    );
    assert.equal((await admin.patch(`/api/admin/users/${made.data.id}`, { status: 'DISABLED' })).status, 200);
    assert.equal((await user.get('/api/auth/me')).status, 401);
    assert.equal(
        (await user.post('/api/auth/login', { username, password: 'mat-khau-moi-1' })).data.message,
        'disabled',
    );
    const me = (await admin.get('/api/auth/me')).data;
    assert.equal((await admin.patch(`/api/admin/users/${me.id}`, { status: 'DISABLED' })).data.message, 'self');
    const overview = (await admin.get('/api/admin/overview')).data;
    assert.equal(overview.words, CONTENT_WORDS);
    const logs = (await admin.get('/api/admin/audit-logs?pageSize=50')).data.items.map(l => l.action);
    for (const action of ['user-create', 'user-password-reset', 'user-update', 'login'])
        assert.ok(logs.includes(action), action);
});

test('khóa học: danh sách, chi tiết, từ vựng có ETag', async () => {
    const user = await learner(await asAdmin());
    const courses = (await user.get('/api/courses')).data;
    assert.deepEqual(
        courses.map(c => [c.slug, c.wordCount]),
        CONTENT,
    );
    assert.deepEqual(CONTENT.slice(0, 2), [
        ['hsk-1', 368],
        ['hsk-2', 278],
    ]);
    const detail = (await user.get('/api/courses/hsk-2')).data;
    assert.equal(detail.lessons.length, 15);
    const words = await user.get('/api/courses/hsk-1/words');
    assert.equal(words.data.length, 368);
    assert.deepEqual(Object.keys(words.data[0]).sort(), [
        'annotation',
        'audio',
        'details',
        'examples',
        'featured',
        'id',
        'lesson',
        'meaning',
        'note',
        'page',
        'position',
        'reading',
        'term',
    ]);
    // Từ có bản MP3 trỏ tới file, kèm chữ để đọc bằng giọng của máy khi thiếu file.
    const AUDIO = words.data[0].audio;
    assert.match(AUDIO, /^#\d+ 不客气$/);
    assert.deepEqual([words.data[0].term, words.data[0].reading, words.data[0].audio], ['不客气', 'bú kèqi', AUDIO]);
    assert.equal(
        (await user.call('GET', '/api/courses/hsk-1/words', undefined, { 'if-none-match': words.headers.get('etag') }))
            .status,
        304,
    );
    assert.equal((await user.get('/api/courses/khong-co')).status, 404);
});

test('đề thi và bài đọc: cần đăng nhập, dữ liệu đủ, bản thu tua được', async () => {
    const anonymous = browser();
    for (const file of ['de-thi.json', 'bai-doc.json', 'de-hsk-1-1.m4a'])
        assert.equal((await anonymous.get(`/api/library/${file}`)).status, 401);

    const user = await learner(await asAdmin());
    const list = await user.get('/api/library/de-thi.json');
    assert.equal(list.status, 200);
    assert.equal(list.data.length, 11);
    for (const summary of list.data) {
        const paper = (await user.get(`/api/library/de-${summary.id}.json`)).data;
        const questions = paper.groups.flatMap(g => g.questions);
        assert.deepEqual(
            questions.map(q => q.n),
            questions.map((_, i) => i + 1),
            summary.id,
        );
        assert.equal(questions.filter(q => q.key).length, summary.graded, summary.id);
        for (const q of questions)
            if (q.options) assert.ok(q.options['ABCDEF'.indexOf(q.key)], `${summary.id} câu ${q.n}`);
        if (!paper.audio) assert.match(paper.audioLink, /^https:\/\//);
    }
    assert.equal((await user.get('/api/library/bai-doc.json')).data.length, 58);

    // Bản thu thật không nằm trong repo: dùng một file tạm.
    const recording = join(root, 'media', 'thu-nghiem.m4a');
    writeFileSync(recording, Buffer.alloc(1000));
    let part;
    try {
        part = await user.call('GET', '/api/library/thu-nghiem.m4a', undefined, { range: 'bytes=100-199' });
    } finally {
        rmSync(recording, { force: true });
    }
    assert.equal(part.status, 206);
    assert.equal(part.headers.get('content-type'), 'audio/mp4');
    assert.match(part.headers.get('content-range'), /^bytes 100-199\//);

    for (const bad of ['khong-co.json', '..%2Fpackage.json', 'de-thi.txt'])
        assert.equal((await user.get(`/api/library/${bad}`)).status, 404, bad);
});

test('âm thanh: mọi mã MP3 trong nội dung đều có file', () => {
    const files = new Set(readdirSync(join(root, '..', 'web', 'public', 'audio', 'tu')));
    const content = join(root, 'prisma', 'content');
    let linked = 0;
    for (const name of readdirSync(content).filter(f => f.endsWith('.json')))
        for (const w of JSON.parse(readFileSync(join(content, name), 'utf8')).words) {
            const m = /^#(\d+) (.+)$/.exec(w.audio ?? '');
            if (!m) continue;
            linked++;
            assert.ok(files.has(`${m[1]}.mp3`), `${name}: ${w.term}`);
            assert.equal(m[2], w.term);
        }
    assert.ok(linked > 5400);
});

test('tiến độ: hai thiết bị gộp theo từng từ, lộ trình ghi theo phiên bản', async () => {
    const admin = await asAdmin(),
        phone = await learner(admin),
        pc = browser();
    await pc.post('/api/auth/login', { username: phone.username, password: PASSWORD });
    const [a, b] = (await phone.get('/api/courses/hsk-1/words')).data;
    const sync = (who, body) =>
        who.post('/api/courses/hsk-1/progress/sync', { since: 0, planRev: 0, words: [], ...body });
    assert.deepEqual((await sync(phone, {})).data, { rev: 0, words: [], planRev: 0, plan: null });
    const plan = { number: 1, start: 20000, closed: null, words: { [a.id]: 20000 }, ahead: {}, reviewed: [] };
    const first = (await sync(phone, { words: [[a.id, 1, 0, 20001, 100, 0, 0]], plan })).data;
    assert.deepEqual([first.words.length, first.plan, first.planRev], [1, plan, first.rev]);
    // Máy tính học cùng từ nhưng cũ hơn, và một từ khác: từ cũ hơn không ghi đè.
    const second = (
        await sync(pc, {
            words: [
                [a.id, 2, -1, 20001, 50, 1, 60],
                [b.id, 2, -1, 20002, 120, 0, 0],
            ],
        })
    ).data;
    assert.deepEqual(
        second.words.sort((x, y) => x[0] - y[0]),
        [
            [a.id, 1, 0, 20001, 100, 1, 60],
            [b.id, 2, -1, 20002, 120, 0, 0],
        ],
    );
    const late = (await sync(phone, { since: first.rev, planRev: 0, plan: { ...plan, number: 2 } })).data;
    assert.deepEqual([late.plan.number, late.words.length], [1, 2]); // planRev cũ: không ghi đè lộ trình
    assert.equal((await sync(phone, { words: [[999999, 1, 0, 1, 1, 0, 0]] })).status, 400);
    assert.equal((await sync(phone, { words: [[a.id, 1, null, 3, 1, 0, 0]] })).status, 400);
    const speed = (await phone.get('/api/courses/hsk-2/words')).data[0];
    assert.equal((await sync(phone, { words: [[speed.id, 1, 0, 1, 1, 0, 0]] })).status, 400); // từ của khóa khác
    assert.equal((await phone.get('/api/courses')).data.find(c => c.slug === 'hsk-1').known, 1);
});

test('lần học, thống kê theo ngày, bạn học xem được của nhau', async () => {
    const admin = await asAdmin(),
        jerry = await learner(admin),
        hain = await learner(admin);
    const [w] = (await jerry.get('/api/courses/hsk-1/words')).data;
    const session = {
        id: 'lan-hoc-0001',
        course: 'hsk-1',
        mode: 'card',
        label: 'Từ mới',
        day: '2026-12-14',
        startedAt: 1,
        endedAt: 2,
        seconds: 30,
        total: 2,
        answers: [[w.id, 1, 1]],
    };
    assert.equal((await jerry.post('/api/study-sessions', { sessions: [session] })).status, 200);
    assert.equal(
        (
            await jerry.post('/api/study-sessions', {
                sessions: [
                    {
                        ...session,
                        answers: [
                            [w.id, 1, 1],
                            [w.id, 0, 0],
                        ],
                    },
                ],
            })
        ).status,
        200,
    );
    assert.equal((await jerry.post('/api/study-sessions', { sessions: [session] })).status, 200); // bản ít lượt hơn không ghi đè
    assert.deepEqual((await jerry.get('/api/stats/days')).data, [
        { day: '2026-12-14', course: 'hsk-1', sessions: 1, answers: 2, correct: 1, wrong: 1, fresh: 1, seconds: 30 },
    ]);
    assert.equal((await jerry.get('/api/stats/sessions?day=2026-12-14')).data[0].answers.length, 2);
    assert.equal(
        (
            await jerry.post('/api/study-sessions', {
                sessions: [{ ...session, id: 'lan-hoc-0002', answers: [[1e9, 1, 1]] }],
            })
        ).status,
        400,
    );
    assert.equal(
        (await jerry.post('/api/study-sessions', { sessions: [{ ...session, day: '2026-02-30' }] })).status,
        400,
    );

    // Chưa là bạn học: không xem được.
    assert.equal((await hain.get(`/api/stats/days?userId=${jerry.id}`)).data.message, 'not-friends');
    const found = (await hain.get('/api/friends/search?q=' + jerry.username.slice(0, 12))).data;
    assert.ok(found.some(u => u.id === jerry.id));
    assert.equal((await hain.post('/api/friends/requests', { userId: jerry.id })).data.status, 'PENDING');
    assert.equal((await hain.post('/api/friends/requests', { userId: jerry.id })).data.message, 'already-requested');
    const incoming = (await jerry.get('/api/friends')).data.incoming;
    assert.equal(incoming[0].user.id, hain.id);
    assert.equal((await hain.post(`/api/friends/requests/${incoming[0].requestId}/accept`)).status, 404); // chỉ người được mời mới đồng ý
    assert.equal((await jerry.post(`/api/friends/requests/${incoming[0].requestId}/accept`)).data.status, 'ACCEPTED');
    assert.equal((await hain.get(`/api/stats/days?userId=${jerry.id}`)).data.length, 1);
    const overview = (await hain.get(`/api/stats/overview?userId=${jerry.id}&today=2026-12-14`)).data;
    assert.deepEqual(overview.courses[0].today, { fresh: 1, answers: 2, correct: 1, wrong: 1, seconds: 30 });
    assert.equal((await hain.del(`/api/friends/${jerry.id}`)).status, 200);
    assert.equal((await hain.get(`/api/stats/days?userId=${jerry.id}`)).status, 403);
    // Mời lẫn nhau thì thành bạn ngay.
    await jerry.post('/api/friends/requests', { userId: hain.id });
    assert.equal((await hain.post('/api/friends/requests', { userId: jerry.id })).data.status, 'ACCEPTED');
    assert.equal((await jerry.get('/api/friends')).data.friends[0].id, hain.id);
});

test('quản trị sách: xem trước, nhập, nhập đè, ẩn/hiện', async () => {
    const admin = await asAdmin(),
        user = await learner(admin);
    const word = (hz, py, vi, extra = {}) => ({
        hz,
        py,
        vi,
        examples: [{ zh: '她很漂亮。', py: 'Tā hěn piàoliang.', vi: 'Cô ấy rất đẹp.' }],
        ...extra,
    });
    const book = {
        slug: 'sach-thu',
        title: 'Sách thử HSK',
        description: 'Dùng cho kiểm thử.',
        level: 'HSK 5',
        position: 99,
        source: [
            {
                name: 'Mở đầu',
                items: [word('漂亮', 'piàoliang', 'đẹp', { pos: '形', level: '1' }), word('古典', 'gǔdiǎn', 'cổ điển')],
            },
            { name: 'Tiếp', items: [word('见解', 'jiànjiě', 'hiểu biết')] },
        ],
    };

    assert.equal((await user.post('/api/admin/books/preview', book)).status, 403);
    assert.equal((await admin.post('/api/admin/books/preview', { ...book, slug: 'Sai Mã' })).data.message, 'slug');

    const broken = { ...book, source: [{ name: 'X', items: [{ hz: '语' }] }] };
    const bad = await admin.post('/api/admin/books/preview', broken);
    assert.equal(bad.status, 200);
    assert.match(bad.data.problems[0], /thiếu nghĩa/);
    assert.equal((await admin.post('/api/admin/books', broken)).data.message, 'book-invalid');

    // Khóa quản lý bằng file trong code thì không nhập đè được.
    assert.equal((await admin.post('/api/admin/books/preview', { ...book, slug: 'hsk-1' })).data.reserved, true);
    assert.equal((await admin.post('/api/admin/books', { ...book, slug: 'hsk-1' })).status, 409);

    const preview = (await admin.post('/api/admin/books/preview', book)).data;
    assert.equal(preview.wordCount, 3);
    assert.deepEqual(
        preview.lessons.map(l => [l.code, l.title, l.wordCount]),
        [
            ['1', 'Mở đầu', 2],
            ['2', 'Tiếp', 1],
        ],
    );
    assert.equal(preview.existing, null);
    assert.equal((await admin.post('/api/admin/books', book)).status, 201);

    const [first] = (await user.get('/api/courses/sach-thu/words')).data;
    assert.equal(first.term, '漂亮');
    assert.equal(first.reading, 'piàoliang');
    assert.equal(first.meaning, 'Đẹp');
    assert.equal(first.annotation, 'Tính từ · HSK 1');
    assert.equal(first.audio, '漂亮');
    assert.deepEqual(first.examples[0].zh, [['她', 'Tā'], ['很', 'hěn'], ['漂亮', 'piàoliang'], ['。']]);
    assert.ok((await user.get('/api/courses')).data.some(c => c.slug === 'sach-thu'));

    // Học viên nhớ từ cuối; nhập đè bằng bản ít từ hơn thì xem trước báo tiến độ sẽ mất.
    const words = (await user.get('/api/courses/sach-thu/words')).data;
    const synced = await user.post('/api/courses/sach-thu/progress/sync', {
        since: 0,
        planRev: 0,
        words: [[words[2].id, 1, 0, 20001, 100, 0, 0]],
    });
    assert.equal(synced.status, 200, JSON.stringify(synced.data));
    const shorter = { ...book, title: 'Sách thử HSK (sửa)', source: book.source.slice(0, 1) };
    const again = (await admin.post('/api/admin/books/preview', shorter)).data;
    assert.deepEqual(again.existing, { title: 'Sách thử HSK', wordCount: 3, learners: 1, lostProgress: 1 });
    assert.equal((await admin.post('/api/admin/books', shorter)).status, 201);
    const after = (await user.get('/api/courses/sach-thu/words')).data;
    assert.deepEqual(
        after.map(w => w.id),
        words.slice(0, 2).map(w => w.id),
    );

    const listed = (await admin.get('/api/admin/books')).data;
    assert.deepEqual(
        listed.find(b => b.slug === 'sach-thu'),
        {
            ...listed.find(b => b.slug === 'sach-thu'),
            title: 'Sách thử HSK (sửa)',
            wordCount: 2,
            lessonCount: 1,
            source: 'web',
            published: true,
        },
    );
    assert.equal(listed.find(b => b.slug === 'hsk-1').source, 'file');

    assert.equal((await admin.patch('/api/admin/books/sach-thu', { published: false })).status, 200);
    assert.equal((await user.get('/api/courses/sach-thu')).status, 404);
    assert.ok(!(await user.get('/api/courses')).data.some(c => c.slug === 'sach-thu'));
    assert.equal((await admin.patch('/api/admin/books/sach-thu', { published: true })).status, 200);
    assert.equal((await user.get('/api/courses/sach-thu')).status, 200);

    const logs = (await admin.get('/api/admin/audit-logs?pageSize=10')).data.items.map(l => l.action);
    assert.deepEqual(logs.slice(0, 4), ['book-show', 'book-hide', 'book-import', 'book-import']);
});
