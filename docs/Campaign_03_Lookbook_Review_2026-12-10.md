# Báo Cáo Đánh Giá Trải Nghiệm Chiến Dịch Lookbook & Kế Hoạch Nâng Cấp Toàn Diện

- **Ngày ghi nhận:** 10/12/2026
- **Phạm vi đánh giá:** Toàn bộ luồng **Video Lookbook (Try-on nhiều set đồ từ Tủ đồ)** từ Dashboard → Tách set → Chọn Template → Bước 2 Storyboard → Bước 3 Image Studio & QA → Bước 4 Veo 3 & Extension → Bước 5–6 Hậu kỳ Auto-Edit & đồng bộ UI khi mở lại chiến dịch.
- **Mục tiêu tài liệu:** Tổng hợp đầy đủ **15 vấn đề / yêu cầu nâng cấp** sau lượt chạy test thực tế đầu tiên, kèm **nguyên tắc cô lập phạm vi (không đụng luồng Review cũ)**, **nguyên nhân gốc rễ trong code hiện tại** và **đề xuất hướng xử lý theo từng hạng mục** để giải quyết lần lượt từng mục một.

---

## Nguyên Tắc Cô Lập Phạm Vi (Scope Isolation — Giữ Nguyên 100% Luồng Review Cũ)

Mọi thay đổi UI và luồng nghiệp vụ đặc thù dưới đây **CHỈ áp dụng cho chế độ Video Lookbook** (nhận diện qua cờ `isLookbook`), **tuyệt đối không làm thay đổi giao diện, dữ liệu hay hành vi của luồng tạo chiến dịch Review sản phẩm đơn hiện tại**:

| Nhóm phạm vi | Các hạng mục | Tệp / Vùng code tác động | Cam kết với luồng Review cũ |
|---|---|---|---|
| **Chỉ riêng Lookbook (Cô lập 100%)** | **#1, #4** (Chọn Set trước, xếp hạng Template, Agent tự điền + chọn nhạc) | Form `showLookbookForm` trong [DashboardClient.tsx](file:///c:/Users/thunth/Desktop/AI-Agent/src/components/DashboardClient.tsx) | Form Tạo chiến dịch mới & Autopilot giữ nguyên 100% |
| **Chỉ riêng Lookbook (Cô lập 100%)** | **#6, #10** (Storyboard >98% Template, Intro Bundle Tease) | [api/products/lookbook/route.ts](file:///c:/Users/thunth/Desktop/AI-Agent/src/app/api/products/lookbook/route.ts) | Luồng `creative-director.ts` của Review giữ nguyên 100% |
| **Chỉ riêng Lookbook (Cô lập 100%)** | **#7** (Try-on độc lập từng Look thay vì gộp Master) & **#14** (UI Studio riêng cho Lookbook) | Nhánh `if (isLookbook)` trong [StudioClient.tsx](file:///c:/Users/thunth/Desktop/AI-Agent/src/components/StudioClient.tsx) | Master Try-on 1 bộ + Outfit Board + UI 5 bước Review giữ nguyên 100% |
| **Áp dụng CẢ Lookbook & Review cũ (Nâng cấp chất lượng chung)** | **#3** (Nails — Phương án A), **#11** (2 chế độ Biểu cảm Anti-AI), **#13** (Agent 06 bật V2 theo Template / Playbook), **#15** (Kiểu tóc & Makeup riêng từng phân cảnh) | `/koc`, `StudioClient.tsx`, `creative-director.ts`, `veo-prompt-craft.skill.ts`, [auto-director.ts](file:///c:/Users/thunth/Desktop/AI-Agent/src/lib/ai/auto-director.ts) | Bổ sung mượt vào Review cũ mà không phá layout/dữ liệu cũ |
| **Áp dụng CẢ 2 phần lõi (Nhánh Lookbook tách riêng)** | **#8** (Fix QA chống im lặng/timeout + QA theo từng Look), **#9** (Luôn đính kèm ảnh chân dung KOC gốc `koc.faceImageUrl` khi tạo ảnh góc Bước 3.2) | `StudioClient.tsx`, `/api/producer/tryon`, `/api/producer/angle`, `video-producer.ts` | Review cũ hưởng lợi trực tiếp (giữ mặt KOC chuẩn >95% ở mọi góc quay & QA ổn định) |
| **Dùng chung an toàn / Tài liệu** | **#2** (Phân tích 3 video mẫu), **#5** (Fix bug Tách Set), **#12** (Hướng dẫn Extension trong file này) | `docs/refs/`, `/api/wardrobe/analyze-sets` | Không ảnh hưởng luồng Review; **#12 không sửa UI web** |

---

## Bảng Tổng Hợp 15 Hạng Mục (Theo Thứ Tự Luồng)

| # | Công đoạn | Vấn đề / Yêu cầu ghi nhận | Phạm vi | Độ ưu tiên | Trạng thái |
|---|---|---|---|---|---|
| 1 | Tạo Lookbook · Luồng chọn Set & Xếp hạng Template | Cho **chọn Set đồ trước**, sau đó dựa vào số lượng set & phong cách để **gợi ý / xếp hạng Template Lookbook** phù hợp | Chỉ Lookbook | Cao | Chờ xử lý |
| 2 | Nghiên cứu 3 Video Lookbook mẫu | Phân tích định lượng **3 video mẫu** (`ref-39`, `ref-40`, `ref-41`): số lượng set, nhịp cắt, góc máy, thao tác, biểu cảm để làm chuẩn gợi ý theo số set & chuẩn template | Research / KB | Cao (nền tảng cho #1, #6, #11, #13) | Chờ xử lý |
| 3 | Tùy chọn Nails (Móng tay) cạnh Kiểu tóc | **Đã chốt Phương án A:** Preset chữ (màu + form dáng) + AI tự phối theo set/sản phẩm + mặc định trong `/koc` (0 tốn R2, không loãng ref Flow) | **Cả Lookbook & Review cũ** | Trung bình | Chờ xử lý |
| 4 | Tạo Lookbook · Agent tự điền cấu hình & Nhạc theo Template | Thêm Agent tự động gợi ý & điền sẵn **Hook / Tên chiến dịch / Góc phòng / Nhạc trend** ngay sau khi chọn set; **tự động chọn đúng nhạc khớp với Template** | Chỉ Lookbook | Cao | Chờ xử lý |
| 5 | Tạo Lookbook · Bug `AI Tách / Khóa Set` | Bấm nút **AI Tách / Khóa Set** ngay ở màn tạo Lookbook bị lỗi | Tủ đồ / Lookbook | **Khẩn cấp** | Chờ xử lý |
| 6 | Bước 2 · Tự sinh Storyboard khớp > 98% Video Template | Khi bấm tạo Video Lookbook, Bước 2 phải tự sinh kịch bản / phần `Outfit Transformation` & Storyboard khớp chuẩn **> 98%** với cấu trúc video template đã chọn | Chỉ Lookbook | Cao | Chờ xử lý |
| 7 | Bước 3.1 · Kiến trúc Master Try-on cho Lookbook nhiều set | Hiện đang dùng ảnh gốc trước khi tách làm ref nên gộp nhiều set vào 1 ảnh Master Try-on; đổi sang Try-on độc lập từng Look | Chỉ Lookbook (Review cũ giữ Master 1 bộ) | **Khẩn cấp** | Chờ xử lý |
| 8 | Bước 3.1 · Bug AI QA Consistency Score không hoạt động | Sửa lỗi QA im lặng/timeout cho **cả 2 luồng** + thêm chế độ chấm QA theo từng Look riêng cho Lookbook | **Cả Lookbook & Review cũ** | **Khẩn cấp** | Chờ xử lý |
| 9 | Bước 3.2 · Tạo ảnh góc từng cảnh bị lệch mặt KOC nặng | Luôn đính kèm ảnh chân dung KOC gốc (`koc.faceImageUrl`) cho **cả 2 luồng** + chỉ truyền visual lock đúng Look `k` ở Lookbook | **Cả Lookbook & Review cũ** | **Khẩn cấp** | Chờ xử lý |
| 10 | Bước 3 · Master Prompt cho Intro Bundle Tease (cầm móc đồ) | Prompt Intro cầm móc treo cụm đồ rất kém (tạo 6 lần mới tạm dùng được; lỗi móc lơ lửng, móc xuyên ngón tay giả trân) | Chỉ Lookbook | Cao | Chờ xử lý |
| 11 | Bước 4 · Nâng cấp Prompt Video Veo 3 (Biểu cảm & Dáng Anti-AI) | Hỗ trợ **2 chế độ**: (1) Sao chép 1:1 biểu cảm/hành động video template; hoặc (2) Kho biểu cảm mắt/miệng/dáng/ngón tay phong phú, xóa hẳn nét AI cứng đờ | **Cả Lookbook & Review cũ** | Cao | Chờ xử lý |
| 12 | Bước 4 · Hướng dẫn cài đặt Extension Side Panel | Ghi thẳng hướng dẫn cài đặt & sử dụng Extension vào tài liệu này, **không cần sửa UI web** | Tài liệu (0 đổi code) | — | **Đã hoàn tất** |
| 13 | Bước 5–6 · Agent Hậu kỳ (06A/06B) bỏ trống nhiều tính năng V2 | Nâng cấp Agent 06 bật có chọn lọc các module V2 (hiệu ứng, chữ, dựng cảnh thông minh, màu, masking...) bám Video Template (Lookbook) & Viral Playbook (Review cũ) | **Cả Lookbook & Review cũ** | Cao | Chờ xử lý |
| 14 | Toàn luồng · Tách & Đồng bộ UI chuyên biệt cho Lookbook | UI Studio vẫn bê nguyên nhiều trường thừa của luồng Review thường; đặc biệt khi **mở lại chiến dịch Lookbook đã tạo** bị mất ngữ cảnh, lẫn UI Review gây rối | Chỉ Lookbook | Cao | Chờ xử lý |
| 15 | Bước 2–4 · Chọn Kiểu tóc & Makeup riêng theo từng phân cảnh | Cho phép mỗi cảnh chọn **Kiểu tóc riêng** + **Makeup riêng** (VD: Intro / Before = mặt mộc `bare_face`, Try-on / After = makeup đi chơi/editorial) | **Cả Lookbook & Review cũ** | Trung bình | Chờ xử lý |

---

## Chi Tiết Từng Hạng Mục, Nguyên Nhân Gốc & Đề Xuất Xử Lý

### 1. Đảo thứ tự tạo Lookbook: Chọn Set đồ trước → Gợi ý & Xếp hạng Template phù hợp
- **Hiện trạng trong code ([DashboardClient.tsx](file:///c:/Users/thunth/Desktop/AI-Agent/src/components/DashboardClient.tsx#L1005-L1283)):**
  - Mục **0. Chọn Template Lookbook chuẩn** đang đặt ở đầu form, còn mục **2. Chọn 2–6 set đồ** nằm tít ở cuối form.
  - Chưa có logic gợi ý/xếp hạng Template theo số lượng set đã chọn.
- **Đề xuất xử lý:**
  - Đưa khu vực **Chọn Set đồ từ Tủ đồ** lên bước đầu tiên ngay khi mở form Tạo Video Lookbook.
  - Ngay khi số lượng set thay đổi (`2`, `3`, `4`, `5`, `6` set), hiển thị badge xếp hạng (`Phù hợp nhất #1`, `Hợp #2`, `Khá hợp #3`) và lý do ngắn gọn trên từng thẻ Template dựa trên kết quả phân tích 3 video mẫu ở **Hạng mục #2**.

---

### 2. Phân tích chuyên sâu 3 Video Lookbook mẫu (`ref-39`, `ref-40`, `ref-41`)
- **Hiện trạng:**
  - 3 file video mẫu đã có sẵn cục bộ tại `docs/refs/ref-39.mp4`, `docs/refs/ref-40.mp4`, `docs/refs/ref-41.mp4` (kèm audio `ref-39-audio.m4a`, `ref-40-audio.mp3`, `ref-41-audio.mp3`), nhưng **chưa có tài liệu phân tích chi tiết** trong `docs/refs/`.
  - `TEMPLATE_DIRECTIVES` trong [api/products/lookbook/route.ts](file:///c:/Users/thunth/Desktop/AI-Agent/src/app/api/products/lookbook/route.ts#L70-L107) hiện chỉ là mô tả tóm tắt 4–5 dòng.
- **Đề xuất xử lý:**
  - Trích xuất khung hình + âm thanh của 3 video mẫu để lập tài liệu chuẩn (`docs/refs/Lookbook_3_Templates_Deep_Analysis.md`) gồm:
    1. **Số lượng set chuẩn** của từng video mẫu → xây ma trận gợi ý Template theo số set (2–3 set vs 4 set vs 5–6 set).
    2. **Timeline cắt cảnh & nhịp beat** (thời lượng từng Look, beat drop, tốc độ chuyển cảnh).
    3. **Bản đồ biểu cảm – ánh mắt – khuôn miệng – tư thế – ngón tay** từng giây (phục vụ trực tiếp cho **Hạng mục #6** và **#11**).
    4. **Bản đồ hậu kỳ mẫu** (text overlay, màu sắc, transition, zoom/punch-in, intro/outro) phục vụ trực tiếp cho **Hạng mục #13**.

---

### 3. Bổ sung tùy chọn Nails (Móng tay) cạnh Kiểu tóc & trong Hồ sơ KOC — **Đã chốt Phương án A**
- **Phạm vi:** Áp dụng cho **cả Lookbook & Review cũ**.
- **Thiết kế chốt (Phương án A — Preset chữ + AI tự phối, 0 ảnh R2):**
  - Không tạo thêm kho Nail hay upload ảnh Nail (giữ nhẹ R2 và không chiếm slot ảnh ref trên Google Flow).
  - Thêm bộ preset **Nails (Màu + Form dáng)** chuẩn KOC thời trang (VD: *Tự nhiên sạch / Nude thạch trong*, *Hạnh nhân sữa French tip*, *Mắt mèo trà sữa / nâu tây*, *Đỏ cherry ngắn vuông*, *Tự động theo AI*...).
  - Cho đặt **Nails mặc định** trong `/koc` (Hồ sơ KOC) và chọn nhanh ngay cạnh Kiểu tóc trong Studio; nhúng `nailPromptLock` vào cả Prompt ảnh và Prompt Veo 3.

---

### 4. Agent tự động gợi ý & điền cấu hình Lookbook + Tự động chọn đúng Nhạc theo Template
- **Hiện trạng ([DashboardClient.tsx](file:///c:/Users/thunth/Desktop/AI-Agent/src/components/DashboardClient.tsx#L469-L471)):**
  - Khi mở form Lookbook, `lookbookBgmUrl` mặc định lấy cứng `tracks[0]?.audioUrl` (bài đầu tiên trong thư viện `/bgm`).
  - Khi bấm đổi Template ([DashboardClient.tsx](file:///c:/Users/thunth/Desktop/AI-Agent/src/components/DashboardClient.tsx#L1036-L1050)), mới chỉ tự chọn góc phòng cho 2 template, **chưa tự chọn nhạc tương ứng với template** (`ref-39`, `ref-40`, `ref-41` hoặc track có mood/BPM khớp).
  - Các ô Hook Theme, Gợi ý Hook, Tên chiến dịch đang phải nhập tay.
- **Đề xuất xử lý:**
  - Thêm mapping/gắn thẻ bài nhạc mẫu tương ứng với từng Template trong thư viện `/bgm` (khi đổi Template → tự động chọn đúng bài nhạc chuẩn của Template đó nếu có trong `/bgm`, hoặc bài có BPM/mood khớp nhất).
  - Thêm nút / cơ chế **AI Tự động điền cấu hình Lookbook** sau khi chọn xong set đồ: Agent đọc bảng màu + style các set đã chọn để tự điền: *Template khuyến nghị #1 → Tên chiến dịch → Kiểu Hook & Gợi ý Hook → Góc phòng hợp nhất → Nhạc trend khớp Template*.

---

### 5. [BUG] Lỗi khi bấm `AI Tách / Khóa Set` ngay ở màn Tạo Lookbook
- **Hiện trạng ([DashboardClient.tsx](file:///c:/Users/thunth/Desktop/AI-Agent/src/components/DashboardClient.tsx#L493-L522) & [api/wardrobe/analyze-sets/route.ts](file:///c:/Users/thunth/Desktop/AI-Agent/src/app/api/wardrobe/analyze-sets/route.ts)):**
  - Người dùng bấm nút **AI Tách / Khóa Set** trên thẻ đồ trong form Tạo Lookbook thì báo lỗi.
  - **Các nghi vấn cần kiểm tra & sửa ngay:**
    1. `DashboardClient.tsx` gọi thẳng `await res.json()` không dùng `parseJsonSafely` — nếu API gặp timeout 504 hoặc lỗi server trả về HTML/text thì crash JSON parse.
    2. `analyze-sets/route.ts` dùng `perModelTimeoutMs: 25_000` qua chuỗi 4 model fallback của `AI_MODELS.text` → có thể vượt quá `maxDuration = 60` của Vercel Hobby hoặc lỗi fetch ảnh R2/external URL.
    3. Kiểm tra thêm trường hợp ảnh có > 6 set (schema `max(6)` bị reject bởi Zod) hoặc model trả về thiếu field.
- **Đề xuất xử lý:** Tái hiện lỗi trực tiếp trên API `/api/wardrobe/analyze-sets`, bọc parse JSON an toàn, tối ưu timeout/fallback và hiển thị thông báo lỗi cụ thể (kèm tự động nén/resize ảnh đầu vào nếu ảnh gốc quá nặng).

---

### 6. Bước 2: Tự động sinh Kịch bản / Outfit Transformation & Storyboard khớp > 98% Video Template
- **Hiện trạng ([api/products/lookbook/route.ts](file:///c:/Users/thunth/Desktop/AI-Agent/src/app/api/products/lookbook/route.ts#L206-L270)):**
  - Prompt gọi Agent 03 mới chỉ mô tả sơ lược từng template, gán cứng `durationSec = 4` cho mọi cảnh và `playbookId = "multi_ootd"`.
  - Chưa lưu `lookbookTemplateId`, `lookbookHookTheme`, `includeIntroBundle` vào DB nên khi mở Bước 2, Storyboard chưa bám sát > 98% nhịp cắt, góc máy, cấu trúc chuyển cảnh và phong cách dựng của đúng Template đã chọn.
- **Đề xuất xử lý:**
  - Xây **Template Blueprint Spec** chi tiết cho từng Template (dựa trên kết quả phân tích **Hạng mục #2**), bao gồm: khung máy chuẩn, trục đứng/di chuyển, tỷ lệ cảnh toàn/cận, thời lượng từng cảnh, nhịp chuyển cảnh và danh sách thao tác bắt buộc.
  - Lưu metadata Lookbook (`lookbookConfig` JSONB hoặc cột riêng trên `video_briefs`) để Bước 2, Bước 3, Bước 4 và Bước 5–6 đều đọc đúng Template chuẩn đã chọn.

---

### 7. Kiến trúc Master Try-on cho Lookbook nhiều Set (Giải quyết bài toán > 3 set)
- **Hiện trạng ([api/products/lookbook/route.ts](file:///c:/Users/thunth/Desktop/AI-Agent/src/app/api/products/lookbook/route.ts#L310-L337) & [StudioClient.tsx](file:///c:/Users/thunth/Desktop/AI-Agent/src/components/StudioClient.tsx#L4100-L4188)):**
  - `product.imageUrls` đang chứa tối đa 3 ảnh gốc (trước khi tách set), và `englishProductLockPrompt` ghép chung `LOOK 1: ... | LOOK 2: ... | LOOK 3: ...`.
  - Khi tạo Master Try-on, hệ thống cố gộp nhiều set vào **1 khung hình chung** — với 3 set còn tạm nhìn ra mặt KOC, nhưng với 4–6 set sẽ **rối chi tiết trang phục, lẫn màu giữa các set và giảm độ giống KOC**.
- **Đề xuất kiến trúc mới cho Lookbook:**
  - **Tách hẳn khái niệm Master Try-on của Review đơn vs Lookbook đa set:**
    - Trong Lookbook, **mỗi Look là một Keyframe Try-on độc lập** được sinh trực tiếp từ:
      1. **Ảnh KOC gốc** (`Full-body` + `Face lock` cố định — luôn giữ mặt KOC 100%).
      2. **Ảnh Góc phòng cố định** (`backgroundImageUrl` — khóa nền 100% giữa mọi Look, hoặc lấy nền từ Look 1 đã duyệt làm *Room Anchor*).
      3. **Đúng 1 ảnh & 1 `englishVisualLock` của riêng Look đó** (không bao giờ trộn mô tả của các Look khác vào cùng prompt!).
    - Như vậy dù Lookbook có 2 set hay 6 set, mỗi Look đều đạt độ nét khuôn mặt KOC và độ chuẩn trang phục tối đa như một ảnh Master Try-on độc lập, không bị giới hạn số lượng set.

---

### 8. [BUG] Agent đánh giá Consistency Score (AI QA) không chạy / không hiển thị ở Lookbook
- **Hiện trạng ([api/producer/tryon/route.ts](file:///c:/Users/thunth/Desktop/AI-Agent/src/app/api/producer/tryon/route.ts#L104-L139) & [video-producer.ts](file:///c:/Users/thunth/Desktop/AI-Agent/src/lib/ai/video-producer.ts#L311-L408)):**
  - `evaluateTryOnFidelity` gửi cùng lúc **1 ảnh Try-on + 1 ảnh Face KOC + 1 ảnh `product.imageUrls[0]` + tới 3 ảnh `stylingRefs` (= 6 ảnh Vision)** kèm `patternAndDesignLock` chứa mô tả của **tất cả các Look**.
  - Hệ quả: (1) dễ vượt timeout / lỗi schema khi AI bị mâu thuẫn vì 1 ảnh không thể khớp đồng thời 3–6 bộ đồ; (2) bên client ([StudioClient.tsx](file:///c:/Users/thunth/Desktop/AI-Agent/src/components/StudioClient.tsx#L1211-L1236)) khi `qaRes` lỗi hoặc trả về không hợp lệ thì `activeAsset.qaReport` vẫn là `null` nên giao diện không hiện điểm nào.
- **Đề xuất xử lý:**
  - Chuyển chế độ **QA theo từng Look** (khi chấm QA cho Look `k`, chỉ gửi đúng: *Ảnh Look `k` vừa tạo + Ảnh Face KOC gốc + Ảnh sản phẩm gốc của riêng Look `k` + `englishVisualLock` của riêng Look `k`*).
  - Hiển thị rõ trạng thái loading, thông báo lỗi cụ thể nếu API lỗi (không im lặng), và lưu điểm QA ngay trên từng thẻ Look (`sceneAssets[k].qaReport`).

---

### 9. [BUG] Ảnh góc quay từng cảnh bị lệch khuôn mặt KOC nặng khi tách từ Master nhiều set
- **Hiện trạng ([StudioClient.tsx](file:///c:/Users/thunth/Desktop/AI-Agent/src/components/StudioClient.tsx#L4820-L4871) & [api/producer/angle/route.ts](file:///c:/Users/thunth/Desktop/AI-Agent/src/app/api/producer/angle/route.ts)):**
  - Prompt copy góc quay hiện tại chỉ nhắc *"Using the attached Master Try-on photo..."* (không bắt buộc đính kèm **Ảnh chân dung KOC gốc `koc.faceImageUrl`**) và lại nhồi **toàn bộ `stylingItems` của tất cả các Look** vào prompt của từng cảnh.
  - Vì ảnh Master chứa nhiều set nên diện tích khuôn mặt KOC nhỏ; khi sinh lại 1 cảnh riêng, model bị suy giảm nhận diện (identity drift) → mất hẳn mặt KOC Xu.
- **Đề xuất xử lý:**
  - Kết hợp đồng bộ với **Hạng mục #7**:
    - Với từng cảnh Look `k`, checklist ảnh đính kèm lên Flow/Gemini **BẮT BUỘC có**: (1) Ảnh chân dung KOC gốc (`Face Lock`), (2) Ảnh toàn thân KOC gốc (hoặc Look 1 để khóa góc phòng), (3) Ảnh sản phẩm của riêng Look `k`.
    - Chỉ truyền `englishVisualLock` của **đúng Look `k`** vào prompt cảnh `k` (tuyệt đối không nhồi mô tả các Look khác).
    - Nếu dùng API tạo ảnh tự động (`/api/producer/angle`), luôn đính kèm `koc.faceImageUrl` trong mảng ảnh tham chiếu.

---

### 10. Thiết kế lại Master Prompt cho Cảnh Intro Bundle Tease (Cầm cụm đồ nhá hàng)
- **Hiện trạng ([api/products/lookbook/route.ts](file:///c:/Users/thunth/Desktop/AI-Agent/src/app/api/products/lookbook/route.ts#L233)):**
  - Chỉ có 1 dòng mô tả ngắn: `Xu smiling in casual home base top + shorts holding up the bundle of N outfits toward camera`.
  - Thực tế test: phải tạo lại **6 lần** mới chọn tạm được 1 ảnh; AI cực kỳ hay lỗi phần **tay cầm đầu móc treo quần áo** (móc lơ lửng không chạm tay, móc xuyên qua từng ngón tay trông rất giả).
- **Đề xuất xử lý:**
  - Nghiên cứu kỹ các video ref cầm đồ/nhá hàng trong `docs/refs/` để xây **Master Prompt Intro Bundle** tối ưu giải phẫu bàn tay cho Google Flow / Gemini:
    - Tránh bắt ngón tay kẹp nhiều đầu móc kim loại mảnh cùng lúc.
    - Chuyển sang các bố cục tự nhiên, tỷ lệ ra ảnh đẹp > 90% ngay lần 1–2:
      - *Phương án A (Ôm chồng đồ gấp / vắt tay):* KOC ôm gọn chồng đồ đã phối màu bằng cả 2 cẳng tay trước ngực (nhìn rõ lớp vải & màu sắc từng set, không lộ đầu móc kim loại).
      - *Phương án B (Móc gỗ kẹp gộp / Giá treo chữ A):* Quần áo treo sẵn trên giá chữ A hoặc móc gỗ bản dày; KOC đặt 1 bàn tay nhẹ lên vai móc gỗ hoặc gạt nhẹ dãy đồ (không nắm chùm đầu móc mảnh).
    - Khóa rõ trang phục mặc nền khi Intro (VD: áo thun ôm / pijama gọn gàng) + ánh sáng + góc phòng trùng 100% với các Look sau.

---

### 11. Nâng cấp Prompt Video Veo 3: Xóa nét AI cứng đờ (2 Chế độ Biểu cảm & Dáng)
- **Hiện trạng:**
  - Prompt Veo 3 hiện tại mô tả biểu cảm quá đơn điệu (`Natural relaxed smile`, đứng nhìn camera), khiến video ra hay bị "mặt AI": mắt nhìn chằm chằm camera vô hồn, miệng chỉ cười mỉm 1 kiểu, tư thế cứng.
- **Đề xuất xử lý:**
  - Thêm tùy chọn **2 Chế độ Diễn xuất & Biểu cảm (Acting Mode)** cho Lookbook (và áp dụng mở rộng cho toàn Studio):
    1. **Chế độ 1 — Sao chép 1:1 theo Video Template (`template_clone`):** Trích xuất chi tiết từng giây biểu cảm, hướng mắt, chuyển động tay/chân/đầu từ phân tích 3 video mẫu (**Hạng mục #2**) và nhúng chuẩn xác vào timeline Veo 3 của từng cảnh.
    2. **Chế độ 2 — Diễn xuất Sống động Anti-AI (`expressive_anti_ai`):** Xây dựng **Kho Biểu Cảm & Động Tác KOC** (Skill riêng hoặc mở rộng `veo-prompt-craft.skill.ts`) phân bổ đa dạng qua từng cảnh, tuyệt đối không lặp kiểu:
       - *Ánh mắt:* nhắm mắt nhẹ, nháy mắt tinh nghịch, nhìn lệch sang bên, liếc theo bàn tay, cúi nhìn vạt váy/giày, mắt cười híp, ánh mắt ngạc nhiên thích thú...
       - *Khuôn miệng:* cười tươi tự nhiên, chu mỏ nhẹ, cười chúm chím, thần thái lạnh editorial, bĩu môi đáng yêu, bắn tim...
       - *Tư thế & Hình thể:* đứng chuyển trọng tâm, vắt chéo chân, xoay nghiêng 3/4, quay gần hết lưng rồi ngoảnh đầu lại nhìn camera, tay đút túi quần, tay chống hông, vuốt/vén tóc, chạm cổ áo/vạt váy...
       - *Ngón tay linh hoạt (Hand & Finger Micro-choreography):* phân tích các thao tác ngón tay tự nhiên (nhón nhẹ vạt áo, kẹp quai túi bằng 2 ngón, vén tóc sau tai, gõ nhẹ mũi chân/giày...) để phá hoàn toàn cảm giác tay đơ của AI.

---

### 12. Hướng dẫn cài đặt & sử dụng `Gửi sang Extension Side Panel` (Không sửa UI web)
- **Trạng thái:** **Đã hoàn tất** — chỉ cần cài đặt 1 lần trên Chrome/Edge theo 4 bước dưới đây (mã nguồn tiện ích đã có sẵn tại thư mục [browser-extension](file:///c:/Users/thunth/Desktop/AI-Agent/browser-extension/README.md)):
  1. **Cài đặt tiện ích (chỉ làm 1 lần):**
     - Mở Chrome hoặc Edge, gõ lên thanh địa chỉ: `chrome://extensions` (hoặc `edge://extensions`).
     - Bật công tắc **Chế độ dành cho nhà phát triển (Developer mode)** ở góc trên bên phải.
     - Bấm **Tải tiện ích đã giải nén (Load unpacked)** → chọn đúng thư mục: `c:\Users\thunth\Desktop\AI-Agent\browser-extension`.
     - Ghim (Pin) icon tiện ích **Xu Studio — Flow Sidekick** lên thanh công cụ trình duyệt cho tiện bấm.
  2. **Gửi dữ liệu từ Studio sang Extension:**
     - Mở chiến dịch trên web (`https://ai-agent-aki.vercel.app/studio/...` hoặc `localhost:3000`), vào **Bước 4 (Video Veo 3)** và bấm nút **Gửi sang Extension Side Panel**.
     - Dữ liệu toàn bộ `Image Prompt`, `Veo 3 Prompt` và link tải ảnh Keyframe của các cảnh `SC-01..06` sẽ được lưu tức thì vào bộ nhớ Extension (**0 token**).
  3. **Mở Side Panel ngay bên cạnh Google Flow / Whisk / Gemini:**
     - Chuyển sang tab **Google Flow / Whisk / Gemini**.
     - Bấm icon Extension trên thanh công cụ → chọn **Mở Side Panel Flow Sidekick**.
  4. **Thao tác nhanh trên Side Panel:**
     - Thanh Side Panel ghim cố định bên phải màn hình (không tự đóng khi bạn click vào ô nhập prompt của Flow).
     - Hỗ trợ: **1-click Copy Image Prompt**, **1-click Copy Veo 3 Prompt**, **Tải nhanh ảnh Keyframe / Master**, và **tick xanh tiến độ từng cảnh `SC-01..06`**.

---

### 13. Nâng cấp Agent Hậu kỳ (Bước 5–6 · Agent 06A & 06B) tận dụng tối đa năng lực V2
- **Hiện trạng ([src/lib/ai/auto-director.ts](file:///c:/Users/thunth/Desktop/AI-Agent/src/lib/ai/auto-director.ts#L434-L465)):**
  - `runAutoDirector` hiện chỉ sinh cấu hình **V1 cơ bản** (`trim`, `cut`, `shutter`, `colorPreset: clean_seoul`, watermark, look badge), còn nhánh `config.v2` **bị bỏ trống hoàn toàn** (`...(input.existingV2 ? { v2: input.existingV2 } : {})`).
  - Hệ quả: các tính năng V2 đã đầu tư ở `src/lib/video/` (Chuyển cảnh P2.3, Hiệu ứng chữ/Keyword Highlight/Animation, Dựng cảnh thông minh/Beat Cutaway/Loop Ending, Chỉnh màu/Glow/Vignette, Audio Dynamics/Loudness, Masking/Compositing...) đều luôn bị Agent tắt.
- **Đề xuất xử lý:**
  - Nâng cấp `runAutoDirector` (Agent 06) nhận biết `lookbookTemplateId` + `hookTheme` + bảng màu set đồ + kết quả phân tích 3 video mẫu (**Hạng mục #2**):
    - Tự động bật **có chọn lọc & tinh tế** các module V2 phù hợp với từng Template (VD: `Template 1 Paper-Doll` → match-cut đúng beat + subtle punch-in nhẹ + typography clean + màu Clean Seoul/Glow nhẹ + Loop Ending; `Template 2 Doorway` → warm flash / slide nhẹ + color grading editorial + look badge; `Template 3 POV Chic` → beat-synced speed ramp/zoom + intro header "POV Try On" 1s + color match + audio loudness/ducking).
    - Giải thích rõ bằng tiếng Việt (`summaryVi`) Agent đã bật những hiệu ứng V2 nào và vì sao phù hợp với video template & set đồ.

---

### 14. Tách & Đồng bộ giao diện chuyên biệt cho Chiến dịch Lookbook (Cả tạo mới lẫn mở lại)
- **Hiện trạng ([StudioClient.tsx](file:///c:/Users/thunth/Desktop/AI-Agent/src/components/StudioClient.tsx)):**
  - `StudioClient.tsx` hiện **không phân biệt** chiến dịch Lookbook với chiến dịch Review sản phẩm đơn (không có cờ `isLookbook` chuyên biệt).
  - Hệ quả:
    1. Khi vừa tạo Lookbook xong và vào `/studio/[id]`, vẫn hiện nguyên các khối thừa của luồng Review (Form Sản phẩm đơn, Giá, Link sàn đơn, 3 trục Concept Review, 8 Viral Playbook, chọn Lip-sync/Voiceover, ASMR, Outfit Board đơn...).
    2. Khi **mở lại chiến dịch Lookbook đã tạo** từ Dashboard, UI hiển thị y hệt campaign Review thường → các thông tin đặc thù của Lookbook (Template đã chọn, Hook theme, danh sách các Set/Look đã chọn, trạng thái Intro Bundle...) không hiển thị rõ, gây rối và khó nhớ bước nào thực sự dùng cho Lookbook.
- **Đề xuất xử lý:**
  - Lưu nhận diện rõ ràng trong DB (VD: `campaignType: "lookbook" | "product_review"` + `lookbookMeta` gồm `templateId`, `hookTheme`, `includeIntroBundle`, `actingMode`, `nailPresetId`, `wardrobeItemIds`).
  - Trên `StudioClient.tsx`, khi `isLookbook === true`:
    - **Ẩn toàn bộ trường thừa** của luồng Review đơn (không hiển thị chọn Lip-sync/Voiceover, không hiện 8 Playbook review, không hiện form sản phẩm đơn lẻ).
    - **Hiển thị đúng UI tinh gọn của Lookbook** xuyên suốt 5 bước (Danh sách các Set đã chọn → Cấu hình Template/Hook/Tóc & Nails/Chế độ biểu cảm → Keyframe & QA theo từng Look → Veo 3 & Extension → Hậu kỳ theo Template).
    - **Đồng nhất 100%** cả lúc vừa tạo mới lẫn khi F5 / mở lại từ Dashboard hay Thư viện.

---

### 15. Chọn Kiểu tóc & Makeup riêng theo từng phân cảnh (Cả Lookbook & Review cũ)
- **Đánh giá khả thi:** **Hoàn toàn làm được, gọn nhẹ và không cần migrate DB** (vì `video_briefs.scenes` đã là cột JSONB).
- **Cách hoạt động (áp dụng cho cả Lookbook & Review cũ):**
  - Bổ sung 2 trường tùy chọn `hairPresetId?: string` và `makeupPresetId?: string` trên từng `VideoBriefScene`.
  - Bổ sung thêm preset **`bare_face` (Mặt mộc tự nhiên / No-makeup)** cho các cảnh chưa try-on / ở nhà trước khi biến hình (cảnh Intro Bundle Tease của Lookbook hoặc cảnh Before Pijama của Review cũ).
  - Mặc định các cảnh kế thừa `hairPresetId` & `makeupPresetId` chung của chiến dịch; riêng cảnh Intro/Before tự động gợi ý `bare_face` (mặt mộc), còn các cảnh Try-on/After cho phép đổi riêng từng cảnh ngay trên thẻ Storyboard Bước 2.
  - Khi Copy Prompt Keyframe (Bước 3) & Prompt Veo 3 (Bước 4) của cảnh `k`, hệ thống tự động lấy `scene.hairPresetId || activeBrief.hairPresetId` và `scene.makeupPresetId || activeBrief.makeupPresetId` để khóa đúng tóc & makeup cho cảnh đó trong khi vẫn giữ 100% khuôn mặt KOC Xu.

---

## Quyết Định Kiến Trúc Đã Chốt (Sau `/grill-me` — 10/12/2026)

| Nhóm | Hạng mục | Quyết định đã chốt (Single Source of Truth) |
|---|---|---|
| **Nhóm 1 · Bước 3 Lookbook** | **#7** Kiến trúc Try-on | **Bỏ bước 3.1 Master Try-on chung** (không gộp nhiều set vào 1 ảnh). **Tạo Look 1 trước** từ ảnh nền phòng cố định, sau đó dùng **Look 1 làm Room Anchor** đính kèm cho Look 2..N (và Intro) để khóa góc máy & ánh sáng tuyệt đối. |
| **Nhóm 1 · Bước 3 Lookbook** | **#9** Checklist ảnh Ref | **4 ảnh đầy đủ** cho từng Look: `(1) Face KOC gốc` + `(2) Toàn thân KOC gốc` + `(3) Ảnh góc phòng cố định` (Look 1) hoặc `Ảnh Look 1 Room Anchor` (Look 2..N) + `(4) Ảnh set đồ riêng của Look đó`. Áp dụng khóa `Face KOC gốc` cho cả Bước 3.2 của **Review cũ**. |
| **Nhóm 1 · Bước 3 Lookbook** | **#8** AI QA Consistency | **Chấm QA riêng ngay trên từng thẻ Look** (đối chiếu đúng 3 ảnh: *Ảnh Look `k` + Face KOC gốc + Ảnh set `k`*), hiện điểm tổng + lý do từng tiêu chí + nút Copy Prompt sửa ngay trên thẻ; tự chọn chấm Look nào cần để tiết kiệm token. Đồng thời sửa lỗi timeout/im lặng cho cả Review cũ. |
| **Nhóm 2 · Dashboard** | **#1, #4** Agent tự điền | **Hybrid 2 lớp:** Tick đủ ≥ 2 set → **tự động tức thì (0 token)** xếp hạng Template theo số set (từ phân tích 3 video mẫu) + tự chọn Góc phòng & Nhạc khớp Template #1; kèm **1 nút "AI Gợi ý Hook & Tên chiến dịch"** (chỉ gọi Gemini khi bấm). |
| **Nhóm 2 · Dashboard** | **#4** Map Nhạc Template | **Ưu tiên 2 tầng:** (1) Tự chọn đúng bài nhạc mẫu gắn với Template trong `/bgm` (`ref-39`/`40`/`41`); (2) Kèm nút **"Đổi bài cùng vibe"** chọn bài khác cùng BPM/Mood trong `/bgm` để tránh lặp nhạc giữa nhiều video. |
| **Nhóm 3 · Prompts** | **#10** Intro Bundle Tease | **Cho chọn nhanh 2 bố cục an toàn giải phẫu tay (mặc định Kiểu A):** **Kiểu A** = Ôm chồng đồ gấp/vắt gọn trên 2 cẳng tay trước ngực (0 móc kim loại); **Kiểu B** = Quần áo treo sẵn trên giá chữ A trong phòng, KOC đứng cạnh lướt tay chạm nhẹ. |
| **Nhóm 3 · Prompts** | **#11** Biểu cảm Veo 3 | **Có nút gạt 2 chế độ ở Bước 2:** `"Sao chép 1:1 Video Template"` (mặc định cho Lookbook) vs `"Diễn xuất Sống động Anti-AI"` (mặc định cho Review cũ — kho mắt/miệng/dáng/ngón tay phong phú). |
| **Nhóm 4 · UI Studio** | **#14** Bước 01 Lookbook | **Thay Bước 01 bằng màn "Danh sách Set Lookbook" tinh gọn** (ảnh, tên, `englishVisualLock`, link affiliate từng set để Bước 5 gắn comment); ẩn hoàn toàn form sản phẩm đơn (Giá, Bảng size, Phối đồ lẻ...). |
| **Nhóm 4 · UI Studio** | **#14** Bước 02 Lookbook | **Ẩn hẳn** 3 trục Concept Review, 8 Viral Playbook, Lip-sync/Voiceover, ASMR; thay bằng **Panel Lookbook gọn** (Template, Hook, Intro A/B, Chế độ Biểu cảm, Phòng, Nhạc, Tóc/Makeup/Nails mặc định) + **Storyboard từng cảnh** (có dropdown Tóc & Makeup riêng từng cảnh). Đồng nhất 100% lúc tạo mới và mở lại. |
| **Nhóm 5 · Hậu kỳ V2** | **#13** Mức độ bật V2 | **Cân bằng Đẹp – Sạch – An toàn Render** (áp dụng cả Lookbook theo Template & Review cũ theo Playbook): Agent 06 chủ động bật **5 nhóm V2 trọng tâm** *(1. Color Grading + Glow nhẹ; 2. Typography Animation + Keyword Highlight + Safe Area; 3. Beat Punch-in/Transition; 4. Audio Loudness/Ducking; 5. Look Badge/Loop Ending)*; giữ Masking & Multi-layer nặng OFF mặc định để FFmpeg.wasm không OOM/chậm. |
| **Bổ sung đã chốt** | **#3, #15** Nails, Tóc & Makeup | **#3 Nails = Phương án A** (preset chữ màu/form + AI tự phối + mặc định `/koc`, 0 ảnh R2). **#15** Cho phép chọn **Kiểu tóc & Makeup riêng từng cảnh** (kèm preset `bare_face` Mặt mộc tự động gợi ý cho Intro/Before) trên cả Lookbook & Review cũ. **#12** Tài liệu hóa xong, không sửa UI web. |

---

## Kế Hoạch Triển Khai Chi Tiết Theo 8 Giai Đoạn (Làm Từng Bước, Kiểm Chứng Từng Bước)

Mỗi giai đoạn kết thúc bằng kiểm tra `npx.cmd tsc --noEmit` + `npm.cmd run build` (giữ thay đổi cục bộ, chỉ commit/push khi bạn duyệt):

### Giai đoạn 1 — Fix Bug Khẩn `#5` (`AI Tách / Khóa Set`)
- Debug nguyên nhân lỗi thực tế ở [api/wardrobe/analyze-sets/route.ts](file:///c:/Users/thunth/Desktop/AI-Agent/src/app/api/wardrobe/analyze-sets/route.ts) và [DashboardClient.tsx](file:///c:/Users/thunth/Desktop/AI-Agent/src/components/DashboardClient.tsx#L493-L522).
- Bọc `parseJsonSafely`, tối ưu timeout/fallback & schema resilience (không crash khi ảnh có > 6 set hoặc Vercel trả non-JSON).

### Giai đoạn 2 — Phân Tích Sâu 3 Video Lookbook Mẫu `#2` (`ref-39`, `ref-40`, `ref-41`)
- Trích xuất khung hình & nhịp âm thanh từ `docs/refs/ref-39.mp4`, `ref-40.mp4`, `ref-41.mp4`.
- Tạo tài liệu chuẩn `docs/refs/Lookbook_3_Templates_Deep_Analysis.md` gồm: số lượng set chuẩn → bảng điểm xếp hạng Template theo số set (`2..6` set), timeline cắt cảnh từng giây, bản đồ biểu cảm/mắt/miệng/ngón tay từng giây, và cấu hình hậu kỳ V2 chuẩn từng Template.

### Giai đoạn 3 — Schema Metadata Lookbook + Nails `#3` + Tóc/Makeup Từng Cảnh `#15`
- Bổ sung trường JSONB `lookbookConfig` (lưu `templateId`, `hookTheme`, `includeIntroBundle`, `introStyle: "arm_bundle" | "rack_touch"`, `actingMode: "template_clone" | "expressive_anti_ai"`, `wardrobeItemIds`) & `nailPresetId` vào `video_briefs` + `defaultNailPresetId` vào `koc_profiles` (migrate Neon bằng `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`).
- Mở rộng `VideoBriefScene` thêm `hairPresetId?`, `makeupPresetId?` + thêm preset `bare_face` (Mặt mộc) và bộ preset Nails Phương án A trong `src/lib/concept-library.ts` + `/koc`.

### Giai đoạn 4 — Nâng Cấp Luồng Tạo Lookbook Trên Dashboard `#1` + `#4`
- Đảo thứ tự form `showLookbookForm`: **Bước 1 Chọn Set đồ trước** → tự động (0 token) xếp hạng Template (`#1 Phù hợp nhất`) + tự chọn Góc phòng + tự chọn Nhạc mẫu khớp Template (kèm nút **Đổi bài cùng vibe**).
- Thêm API nhẹ `/api/products/lookbook/suggest` + nút **"AI Gợi ý Hook & Tên chiến dịch"** điền sẵn Hook Theme, Hook Hint và Tên chiến dịch theo đúng bảng màu & style các set đã chọn.

### Giai đoạn 5 — Storyboard Chuẩn >98% Template `#6` + Intro Bundle `#10` + 2 Chế Độ Biểu Cảm Veo 3 `#11`
- Nâng cấp [api/products/lookbook/route.ts](file:///c:/Users/thunth/Desktop/AI-Agent/src/app/api/products/lookbook/route.ts) dùng trực tiếp Blueprint chi tiết từ Giai đoạn 2 để sinh `Outfit Transformation` & Storyboard khớp > 98% từng Template.
- Bổ sung Master Prompt Intro Bundle cho cả **Kiểu A** (ôm chồng đồ trên 2 cẳng tay) và **Kiểu B** (giá treo chữ A, lướt tay chạm nhẹ).
- Nâng cấp `src/lib/ai/skills/veo-prompt-craft.skill.ts` & `veo-prompt-builder.ts` với 2 chế độ: `template_clone` (1:1 theo video mẫu) & `expressive_anti_ai` (kho biểu cảm mắt/miệng/dáng/ngón tay đa dạng cho cả Lookbook & Review cũ).

### Giai đoạn 6 — Kiến Trúc Bước 3 Lookbook `#7`, `#8`, `#9` (Look 1 Room Anchor + QA Từng Look + Khóa Face KOC)
- **Lookbook:** Bỏ bước 3.1 Master Try-on chung; hiển thị lưới Keyframe từng cảnh với **Look 1** nổi bật ở vị trí đầu làm *Room Anchor*, sau khi upload Look 1 thì các cảnh còn lại tự động cập nhật checklist **4 ảnh đầy đủ** (`Face KOC + Toàn thân KOC + Look 1 Room Anchor + Ảnh set riêng của Look k`) và chỉ truyền đúng `englishVisualLock` của Look `k`.
- **QA (`#8`):** Chấm QA riêng trên từng thẻ Look (3 ảnh: *Ảnh Look `k` + Face KOC + Ảnh set `k`*), lưu kết quả vào `sceneAssets[k].qaReport`, hiển thị điểm + lý do + nút Copy Prompt sửa ngay trên thẻ; đồng thời fix lỗi im lặng/timeout cho cả Review cũ.
- **Review cũ (`#9`):** Cập nhật checklist Bước 3.2 & `/api/producer/angle` luôn đính kèm `koc.faceImageUrl` bên cạnh Master Try-on.

### Giai đoạn 7 — Tách & Đồng Bộ UI Studio Chuyên Biệt Cho Lookbook `#14`
- Nhận diện `isLookbook` từ `lookbookConfig` / `product.notes` trong [StudioClient.tsx](file:///c:/Users/thunth/Desktop/AI-Agent/src/components/StudioClient.tsx) (đảm bảo mở lại chiến dịch Lookbook cũ vẫn giữ 100% UI Lookbook).
- **Bước 01:** Màn *Danh sách Set Lookbook* tinh gọn (ảnh, tên, visual lock, link affiliate từng set).
- **Bước 02:** *Panel Lookbook gọn* (ẩn 3 trục Concept, 8 Playbook, Lip-sync/Voiceover, ASMR) + Storyboard có dropdown Tóc & Makeup riêng từng cảnh + Tùy chọn Nails.
- **Bước 03–05:** Đồng bộ hoàn toàn theo kiến trúc Look 1 Room Anchor, giữ nguyên 100% UI 5 bước cho chiến dịch Review cũ.

### Giai đoạn 8 — Nâng Cấp Agent 06 Hậu Kỳ V2 Thông Minh `#13`
- Nâng cấp [auto-director.ts](file:///c:/Users/thunth/Desktop/AI-Agent/src/lib/ai/auto-director.ts) chủ động cấu hình **5 nhóm V2 trọng tâm** (Color Grading + Glow nhẹ, Typography Animation + Keyword Highlight + Safe Area, Beat Punch-in/Transition, Audio Loudness/Ducking, Look Badge/Loop Ending) theo từng **Template Lookbook** (`ref-39/40/41`) và từng **Viral Playbook Review**, giữ Masking/Multi-layer nặng OFF mặc định để render FFmpeg.wasm mượt và ổn định.

## Bổ sung đã chốt ngày 11/12/2026

- Mỗi set gắn với wardrobeItemId, ảnh nguồn đã chuẩn chiều EXIF, visual lock, cropBox (x, y, w, h trên thang 0–1000) và trạng thái duyệt. Hiển thị collage với khung kéo chỉnh cùng ảnh cắt thực tế. Set đơn dùng toàn ảnh. Với collage thiếu khung, mất món hoặc lẫn set, cần sửa khung hoặc thay ảnh riêng trước khi gửi. Try-on, Angle, QA và Flow dùng cùng crop đã duyệt.
- Chấm storyboard theo blueprint có phiên bản cho ref-39/40/41, thích ứng 2–6 Look và Intro. Trọng số cấu trúc 15, khung/trục máy 20, timing theo beat 20, động tác 25, hook/chữ/chuyển cảnh 10, đúng outfit 10. Chấm trường cấu trúc từng cảnh. Dung sai được hiệu chỉnh từ video mẫu. Điểm chỉ áp dụng cho storyboard.
- Đạt khi điểm gốc >98 và qua mọi điều kiện về số/thứ tự cảnh, gán set, chế độ thoại/chữ. 95 là mốc cảnh báo chưa được hiệu chỉnh. 95 và 98 đều trượt, 98.01 đạt khi đủ điều kiện, 99.5 sai set vẫn trượt. Thiếu blueprint, beat map cần thiết hoặc trường bắt buộc thì báo chưa đủ dữ liệu.
