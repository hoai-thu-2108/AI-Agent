# Fashion AI Studio (Phase 1)

Hệ thống AI Agent tạo video thời trang (quần áo, váy, giày dép) chuẩn 9:16 cho TikTok & Facebook Reels — khóa **1 nhân vật KOC cố định** và **bảo toàn 100% họa tiết/đường nét sản phẩm**.

## Tính năng Phase 1

- **Hồ sơ KOC Cố định (`/koc`):** Upload ảnh toàn thân + chân dung rõ mặt, tự động trích xuất & khóa cứng **Character DNA** xuyên suốt dự án.
- **Agent 02 — Product Analyst:** Đọc ảnh sản phẩm bằng Gemini Vision, trích xuất **Pattern & Design Lock**, chất liệu, form dáng, phân khúc giá, tệp khách & USP.
- **Agent 03 — Creative Director:** Xuất **Video Brief có cấu trúc 8 mục** theo 4 format (`Fashion Try-on`, `Product Review`, `Outfit Transformation`, `Product Showcase`), cho phép chỉnh sửa trực tiếp.
- **Agent 04 — Video Producer (6 công đoạn):**
  1. Nhận ảnh sản phẩm + KOC cố định.
  2. Tạo **Master Try-on** (Gemini Image Edit hoặc upload ảnh làm ngoài) + **AI Vision QA** chấm điểm độ khớp họa tiết/form (Side-by-Side).
  3. Tạo ảnh các góc quay khác nhau đồng bộ từ Master Try-on.
  4. Tạo video chuyển động 9:16 với **2 chế độ song song**: Auto Veo 3 API (Async + Polling) **hoặc** Copy Prompt 1 chạm chạy bằng gói Google AI Pro + Upload MP4.
  5. **Ghép các scene & nhạc nền MP3** trực tiếp trên trình duyệt bằng **FFmpeg.wasm**.
  6. **Xuất MP4 chuẩn TikTok/Reels (9:16)** + nút xóa video cũ tiết kiệm Vercel Blob.
- **Agent 05 — Social Writer:** Tự động viết trọn bộ caption, hook, hashtag, CTA cho **TikTok** và **Facebook** (kèm mẫu comment gắn link).

## Cài đặt & Chạy Local

1. Copy `.env.example` thành `.env.local` và điền:
   - `DATABASE_URL` (lấy miễn phí từ [Neon Postgres](https://neon.tech))
   - `GOOGLE_GENERATIVE_AI_API_KEY` (lấy miễn phí từ [Google AI Studio](https://aistudio.google.com/apikey))
   - `BLOB_READ_WRITE_TOKEN` (tùy chọn khi chạy local; nếu bỏ trống file sẽ tự lưu vào `public/uploads`)

2. Tạo bảng trên Neon Postgres:
   ```bash
   npm run db:push
   ```

3. Chạy server dev:
   ```bash
   npm run dev
   ```

## Deploy lên Vercel

1. Push repo lên GitHub và Import vào **Vercel**.
2. Trong Vercel Dashboard → **Storage** → thêm **Neon Postgres** và **Vercel Blob** (hoặc điền `DATABASE_URL` + `BLOB_READ_WRITE_TOKEN` vào Environment Variables).
3. Thêm `GOOGLE_GENERATIVE_AI_API_KEY` vào Environment Variables.
4. Chạy `npm run db:push` một lần từ máy local (trỏ tới `DATABASE_URL` của Neon) để tạo 5 bảng database.
5. Deploy và mở `/koc` để khóa nhân vật KOC cố định trước khi thêm sản phẩm đầu tiên!

