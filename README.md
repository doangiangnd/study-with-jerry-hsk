# Study with Jerry · Tiếng Trung HSK

Web học tiếng Trung cho người Việt: HSK 1–4 (giáo trình HSK 3.0), bài học HSK 5–6, bảng từ HSK 3.0 cấp 1–6, ngữ pháp HSK 3.0 cấp 1–4, Giáo trình Hán ngữ 1–6 và 贯通中文. Lộ trình 30 từ mỗi ngày, ôn cách quãng, thẻ nhớ, chọn nghĩa, chọn pinyin, điền từ vào câu, luyện nghe, thi thử, bài đọc, đề thi HSK có bản thu, bạn học và trang quản trị.

Dự án độc lập, cùng kiến trúc với web học tiếng Nhật [study-with-jerry-n1](https://github.com/doangiangnd/study-with-jerry-n1), tông màu vàng đất.

**Công nghệ:** NestJS 12 · Next.js 16 (xuất tĩnh) · Ant Design 6 · PostgreSQL (Prisma 7) · TypeScript.

## Nội dung

| Khóa                          | Bài | Từ    |
| ----------------------------- | --- | ----- |
| HSK 1 · Giáo trình chuẩn      | 15  | 368   |
| HSK 2 · Giáo trình chuẩn      | 15  | 278   |
| HSK 3 · Giáo trình chuẩn      | 18  | 521   |
| HSK 4 · Giáo trình chuẩn      | 20  | 889   |
| HSK 5 · Bài học theo chủ đề   | 28  | 207   |
| HSK 6 · Bài học luyện kỹ năng | 30  | 224   |
| Từ vựng HSK 3.0 · Cấp 1–4     | 80  | 2.000 |
| Từ vựng HSK 3.0 · Cấp 5       | 64  | 1.600 |
| Từ vựng HSK 3.0 · Cấp 6       | 72  | 1.800 |
| Ngữ pháp HSK 3.0 · Cấp 1–4    | 18  | 339   |
| Giáo trình Hán ngữ 1–6        | 76  | 2.866 |
| 贯通中文 · Hội thoại thực tế  | 15  | 325   |

- Mỗi từ có pinyin, nghĩa, từ loại, cấp HSK và tối đa 2 câu ví dụ có pinyin trên từng từ (lấy từ hội thoại, ngữ pháp và bài khóa trong gói dữ liệu, ưu tiên câu cùng bài).
- Âm thanh: từ có trong bảng từ HSK 3.0 phát file MP3 (`apps/web/public/audio/tu/<số thẻ>.mp3`, giọng tổng hợp). Từ khác, câu ví dụ và bài đọc dùng giọng tiếng Trung (zh-CN) của thiết bị (Web Speech API); mất mạng hoặc thiếu file MP3 thì cũng chuyển sang giọng này. Tốc độ đọc chỉnh ở trang Tài khoản. Nguồn âm thanh: [nguon-am-thanh.txt](apps/web/public/files/nguon-am-thanh.txt).
- **Bài đọc** (`/bai-doc/`): 28 bài HSK 5 và 30 bài HSK 6, có từ mới, bản dịch hoặc phân tích, câu hỏi và bài mẫu.
- **Đề thi** (`/de-thi/`): HSK 1–4 mỗi cấp 2 đề có bản thu, phần nghe của đề mẫu HSK 5, và 2 đề HSK 6 (bản thu ở trang nhà xuất bản). Thi có đồng hồ hoặc luyện tập; bài làm và kết quả lưu trên thiết bị. File nằm ở `apps/api/media/`, tải qua `/api/library/` nên phải đăng nhập. Bản thu (`*.m4a`) có bản quyền nên không đưa vào git; tạo ở máy bằng `make import-media`. Thiếu bản thu thì phần nghe HSK 1–4 đọc bằng giọng của thiết bị.
- Tạo lại từ gói dữ liệu gốc (chỉ đọc dữ liệu, không chạy mã của gói): `make import-hsk HSK_SOURCE=~/Downloads/Study-with-Jerry` cho 13 khóa đầu, `make import-hsk56 HSK56_SOURCE=~/Downloads/Jerry_HSK_1-6_v11_5400_Render` cho 4 khóa HSK 5–6. Sau đó chạy `make import-media` để lấy đề thi, bài đọc và gắn lại file MP3 cho từ.
- Khóa HSK 5–6: câu mẫu ghép sai từ và nghĩa dịch sai của gói được sửa trong `apps/api/scripts/hsk56-examples.mjs`. Một phần câu lấy từ Tatoeba (CC BY 2.0 FR), danh sách ghi công ở [nguon-cau-vi-du.txt](apps/web/public/files/nguon-cau-vi-du.txt) (trên web: `/files/nguon-cau-vi-du.txt`).

## Chạy trên máy

Cần Node 22 và Docker Desktop. Cổng mặc định khác web tiếng Nhật nên chạy song song được.

```bash
make install   # cài thư viện (lần đầu)
make dev       # bật PostgreSQL (cổng 5434), build, chạy ở http://localhost:3100
make           # xem mọi lệnh, đường dẫn và tài khoản dùng thử
```

Tài khoản dùng thử (chỉ có trên database dev trong Docker):

| Vai trò  | Tên đăng nhập | Mật khẩu         | Vào                             |
| -------- | ------------- | ---------------- | ------------------------------- |
| Admin    | `admin`       | `admin-dev-2026` | http://localhost:3100/quan-tri/ |
| Học viên | `hocvien`     | `hocvien-2026`   | http://localhost:3100/          |

Lệnh khác: `make web-dev` (sửa giao diện, tự tải lại ở cổng 3101), `make test`, `make typecheck`, `make clean-db`.

Makefile không đọc file `.env`: mọi lệnh chỉ dùng database dev trong Docker.

Giao diện cài được như ứng dụng (PWA) và học được khi mất mạng: `apps/web/scripts/build-sw.mjs` chạy sau `next build`, ghi `out/sw.js` với danh sách file cần lưu sẵn. Service worker chỉ có ở bản build (`make dev`), không có ở `make web-dev`.

Mỗi lần đẩy lên `main` hoặc mở pull request, GitHub Actions ([.github/workflows/ci.yml](.github/workflows/ci.yml)) kiểm tra format, build, kiểu TypeScript và chạy kiểm thử với một PostgreSQL riêng. Chạy `make format-check typecheck test` trước khi đẩy để thấy lỗi sớm.

## Chạy bằng Docker

Chạy cả ứng dụng (bản build production) và PostgreSQL trong Docker, không cần cài Node:

```bash
make docker-up     # build ảnh, bật database + ứng dụng ở http://localhost:8080
make docker-logs   # xem log
make docker-down   # tắt (giữ dữ liệu)
```

Không có `make` thì dùng thẳng `docker compose --profile app up -d --build`. Đăng nhập `admin` / `admin-docker-2026`; đổi bằng `ADMIN_PASSWORD=... make docker-up` (từ 12 ký tự). Đổi cổng bằng `APP_PORT=9000`. `Dockerfile` cũng dùng được để triển khai lên nơi chạy container bất kỳ, chỉ cần đặt `DATABASE_URL` và `ADMIN_PASSWORD`.

## Thêm sách

Định dạng sách (JSON, có thể nén gzip), cách chuyển đổi nằm ở `packages/shared/src/book.ts`:

```json
[
    {
        "name": "Bài 1 · Chào hỏi",
        "items": [
            {
                "hz": "你好",
                "py": "nǐ hǎo",
                "vi": "xin chào",
                "pos": "动",
                "level": "1",
                "examples": [{ "zh": "老师，您好！", "py": "lǎoshī, nín hǎo!", "vi": "Em chào thầy cô ạ!" }]
            }
        ]
    }
]
```

- **Trang Quản trị → Sách → Nhập sách:** chọn file, điền mã, tên và mô tả, bấm **Kiểm tra** để xem số bài, số từ và lỗi, rồi **Nhập sách**. Sách được ghi thẳng vào database, không cần deploy. Nhập lại cùng mã sẽ cập nhật sách đó; tiến độ học giữ theo thứ tự từ, nên chỉ thêm từ vào cuối. Ẩn sách bằng công tắc **Hiện cho học viên**.
- **Trong code:** `make import-book FROM=sach.json SLUG=sach-moi TITLE="Sách mới" DESC="Mô tả." LEVEL="HSK" POSITION=21` ghi `apps/api/prisma/content/sach-moi.json`; server nạp file khi khởi động. Sách dạng này trang Quản trị không nhập đè được.
- Pinyin của câu ví dụ được ghép lên từng chữ Hán khi số âm tiết khớp số chữ; không khớp thì câu hiện không có pinyin.

## Cấu trúc

```
apps/
  api/                 NestJS: API, đăng nhập, phục vụ giao diện đã build
    prisma/            schema, migrations, nội dung khóa học (JSON, tự nạp vào database)
    media/             đề thi, bài đọc (JSON) và bản thu của đề (M4A)
    scripts/           import-hsk, import-hsk56 (tạo khóa từ gói dữ liệu), import-media (đề thi, bài đọc, âm thanh), import-book (thêm sách), seed-demo
    src/common/        bảo mật (phiên, CSRF, mật khẩu), kiểm tra dữ liệu vào
    src/modules/       auth, account, admin, courses, library, progress, study, friends, audit, web
    test/              kiểm thử API (tạo database riêng cho mỗi lần chạy)
  web/                 Next.js + Ant Design: giao diện, xuất thành trang tĩnh
    app/(auth)/        đăng nhập, đăng ký, đổi mật khẩu tạm
    app/(app)/         tổng quan, khóa học, học, ôn tập, bài đọc, đề thi, kết quả, bạn học, tài khoản, quản trị
packages/shared/       kiểu dữ liệu và logic học dùng chung (lịch ôn, lộ trình, gộp tiến độ, pinyin, chuyển sách)
```

## Quyền

- Mọi trang học đều cần đăng nhập.
- Học viên: học, ôn tập, xem kết quả, kết bạn học, sửa hồ sơ, đổi mật khẩu, quản lý thiết bị đăng nhập.
- Admin: thêm trang **Quản trị** để tạo tài khoản (mật khẩu tạm, người dùng phải đổi khi đăng nhập lần đầu), duyệt hoặc từ chối đăng ký, đặt lại mật khẩu, mở khóa, khóa tài khoản và xem nhật ký. API quản trị luôn kiểm tra vai trò ở server.
- Người tự đăng ký phải chờ admin duyệt.

## Bảo mật

- Phiên đăng nhập lưu ở server, cookie httpOnly (`__Host-` và Secure khi production). Database chỉ lưu mã băm của phiên.
- Chống CSRF kiểu Laravel/Sanctum (cookie `XSRF-TOKEN` và header `X-XSRF-TOKEN`), có kiểm tra Origin.
- Mật khẩu băm bằng scrypt. Nhập sai 10 lần thì khóa đăng nhập 15 phút. Có giới hạn số lần gọi theo IP.
- CSP chặt: chỉ cho chạy đúng các script của trang (theo mã băm), không có `unsafe-inline` cho script.

## Triển khai lên Render (không cần Docker)

`render.yaml` tạo một web service Node tên `study-with-jerry-hsk-web`:

- Build: `npm ci --include=dev && npm run build`
- Start: `npm start` (tự chạy migrate rồi khởi động)
- Biến môi trường: `DATABASE_URL` (PostgreSQL riêng cho web này, ví dụ Neon hoặc Render Postgres) và `ADMIN_PASSWORD` (ít nhất 12 ký tự).

Các bước: Render Dashboard → **New → Blueprint** → chọn repo này (nhánh `main`) → nhập `DATABASE_URL` và `ADMIN_PASSWORD` → **Apply**. Mở `https://<tên-service>.onrender.com/healthz` thấy `{"status":"ok"}` là xong. Từ đó mỗi lần đẩy lên `main`, Render tự deploy.
