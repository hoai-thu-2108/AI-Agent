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
  6. **Xuất MP4 chuẩn TikTok/Reels (9:16)**.
- **Agent 05 — Social Writer:** Tự động viết trọn bộ caption, hook, hashtag, CTA cho **TikTok** và **Facebook** (kèm mẫu comment gắn link).
- **Lưu trữ Media thông minh:** Ưu tiên **Cloudflare R2** (Presigned Direct Upload, 10GB free, 0đ băng thông, không đụng giới hạn 4.5MB của Vercel) → fallback tự động sang **Vercel Blob** → fallback **Local `/public/uploads`**.

## Cấu hình Cloudflare R2 (Khuyến nghị)

1. Vào **Cloudflare Dashboard → R2 Object Storage → Create bucket** (VD: `fashion-ai-agent`).
2. Mở bucket → **Settings → Public Development URL (`r2.dev`) → Enable** để lấy `R2_PUBLIC_URL`.
3. Trong mục **Settings → CORS Policy**, dán cấu hình sau để trình duyệt upload trực tiếp & FFmpeg.wasm đọc video:
   ```json
   [
     {
       "AllowedOrigins": ["*"],
       "AllowedMethods": ["GET", "PUT", "HEAD"],
       "AllowedHeaders": ["*"],
       "ExposeHeaders": ["ETag"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```
4. Vào **R2 → Manage R2 API Tokens → Create API Token** (quyền `Object Read & Write` cho bucket vừa tạo) để lấy `R2_ACCESS_KEY_ID` và `R2_SECRET_ACCESS_KEY` (cùng `R2_ACCOUNT_ID` trên URL/Dashboard).

## Cài đặt & Chạy Local

1. Copy `.env.example` thành `.env.local` và điền `DATABASE_URL`, `GOOGLE_GENERATIVE_AI_API_KEY`, và các biến `R2_*` (nếu dùng R2).
2. Tạo bảng trên Neon Postgres:
   ```bash
   npm run db:push
   ```
3. Chạy server dev:
   ```bash
   npm run dev
   ```

## Deploy lên Vercel

1. Import repo `hoai-thu-2108/AI-Agent` vào **Vercel**.
2. Thêm Environment Variables: `DATABASE_URL`, `GOOGLE_GENERATIVE_AI_API_KEY`, và 5 biến `R2_*`.
3. Bật **Deployment Protection → Vercel Authentication** (miễn phí) để bảo vệ link app cá nhân, và bật **Fluid Compute** để bước Try-on không bị timeout 60s.
4. Chạy `npm run db:push` một lần để khởi tạo 5 bảng database, sau đó vào `/koc` để khóa KOC cố định!
