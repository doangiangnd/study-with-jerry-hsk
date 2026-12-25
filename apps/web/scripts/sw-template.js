/* Service worker của Study with Jerry: mở ứng dụng và học khi mất mạng.
 * File này là khuôn mẫu; scripts/build-sw.mjs điền phiên bản và danh sách file rồi ghi ra out/sw.js. */
const VERSION = '__VERSION__';
const PRECACHE = /*__PRECACHE__*/ [];
const SHELL = `swj-shell-${VERSION}`;
/** Dữ liệu khóa học và thông tin người đăng nhập: dùng khi mất mạng. Xóa khi đăng xuất. */
const DATA = 'swj-data';
/** File phát âm đã nghe (mỗi từ khoảng 5 KB): giữ tối đa AUDIO_MAX file gần nhất. */
const AUDIO = 'swj-audio';
const AUDIO_MAX = 1000;
/** Mạng chậm (server đang khởi động lại) quá lâu thì mở trang đã lưu. */
const PAGE_TIMEOUT = 3500;

/** API chỉ đọc được lưu để dùng khi mất mạng. Tiến độ học không nằm ở đây: nó vốn lưu trên máy và tự đồng bộ. */
const CACHED_API =
    /^\/api\/(auth\/me|courses(\/[\w-]+(\/words)?)?|stats\/(days|overview|sessions)|library\/[\w-]+\.json)$/;

self.addEventListener('install', event => {
    event.waitUntil(
        (async () => {
            const cache = await caches.open(SHELL);
            // Một file lỗi không làm hỏng cả lần cài; file thiếu sẽ được lưu khi tải lần sau.
            await Promise.all(
                PRECACHE.map(url => cache.add(new Request(url, { cache: 'reload' })).catch(() => undefined)),
            );
        })(),
    );
});

self.addEventListener('activate', event => {
    event.waitUntil(
        (async () => {
            for (const key of await caches.keys())
                if (key.startsWith('swj-shell-') && key !== SHELL) await caches.delete(key);
            await self.clients.claim();
        })(),
    );
});

self.addEventListener('message', event => {
    if (event.data === 'skip-waiting') self.skipWaiting();
});

self.addEventListener('fetch', event => {
    const { request } = event;
    if (request.method !== 'GET') return;
    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return;
    const path = url.pathname;

    if (path.startsWith('/api/')) {
        if (CACHED_API.test(path)) event.respondWith(networkFirst(request, path));
        return;
    }
    if (path === '/healthz' || path === '/sw.js' || path.startsWith('/files/')) return;
    if (request.mode === 'navigate') return event.respondWith(page(request, url));
    if (path.startsWith('/audio/')) return event.respondWith(audio(event));
    if (path.startsWith('/_next/static/')) return event.respondWith(cacheFirst(request, SHELL));
    event.respondWith(staleWhileRevalidate(request));
});

/** API: luôn lấy bản mới khi có mạng; mất mạng thì dùng bản đã lưu. */
async function networkFirst(request, path) {
    const cache = await caches.open(DATA);
    try {
        const res = await fetch(request);
        if (res.ok) await cache.put(request, res.clone());
        // Hết phiên đăng nhập: bỏ thông tin người dùng đã lưu.
        else if (res.status === 401) await cache.delete(request);
        return res;
    } catch (err) {
        const hit = await cache.match(request);
        if (!hit) throw err;
        // Đánh dấu để giao diện biết đang dùng dữ liệu đã lưu (mất kết nối).
        const headers = new Headers(hit.headers);
        headers.set('X-SWJ-Offline', '1');
        return new Response(hit.body, { status: hit.status, statusText: hit.statusText, headers });
    }
}

/** Trang: ưu tiên bản mới; mất mạng hoặc server chậm thì mở bản đã lưu của đúng trang đó. */
async function page(request, url) {
    const cache = await caches.open(SHELL);
    const key = url.pathname.endsWith('/') ? url.pathname : `${url.pathname}/`;
    const cached = await cache.match(key, { ignoreSearch: true });
    const network = fetch(request).then(async res => {
        if (res.ok) await cache.put(key, res.clone());
        return res;
    });
    if (!cached) return network;
    const timeout = new Promise(resolve => setTimeout(() => resolve(cached), PAGE_TIMEOUT));
    return Promise.race([network.catch(() => cached), timeout]);
}

async function cacheFirst(request, name) {
    const cache = await caches.open(name);
    const hit = await cache.match(request, { ignoreSearch: true });
    if (hit) return hit;
    const res = await fetch(request);
    if (res.ok) await cache.put(request, res.clone());
    return res;
}

/** Icon, ảnh, manifest, dữ liệu RSC của trang: trả bản đã lưu ngay, cập nhật ngầm. */
async function staleWhileRevalidate(request) {
    const cache = await caches.open(SHELL);
    const hit = await cache.match(request, { ignoreSearch: true });
    const network = fetch(request)
        .then(async res => {
            if (res.ok) await cache.put(request, res.clone());
            return res;
        })
        .catch(() => undefined);
    return hit ?? (await network) ?? Response.error();
}

async function audio(event) {
    const { request } = event;
    const cache = await caches.open(AUDIO);
    const hit = await cache.match(request);
    if (hit) return hit;
    const res = await fetch(request);
    if (res.ok) {
        // Lưu không được (hết dung lượng, chế độ riêng tư) thì vẫn trả âm thanh cho trang.
        const copy = res.clone();
        const save = (async () => {
            await cache.put(request, copy);
            const keys = await cache.keys();
            for (const old of keys.slice(0, Math.max(0, keys.length - AUDIO_MAX))) await cache.delete(old);
        })();
        event.waitUntil(save.catch(() => undefined));
    }
    return res;
}
