# Đề xuất Tích hợp AI-Agent & Tự động hóa Luồng (Giảm thao tác thủ công)

> **Ngày lập:** 2026-12-10  
> **Trạng thái:** ✅ Đã triển khai hoàn tất & Deploy Production (`8f29d09`, `a44a4aa`, `1d406ce`, `d4c64fa`, `2075b6f`)  
> **Mục tiêu:** Giảm tối đa thao tác lặp lại (click, sửa tay, upload lẻ, alt-tab copy-paste) trên **AI Fashion Creative Studio**, đồng thời giữ nguyên kiểm soát chất lượng của KOC **Xu** và tối ưu hạn mức **Gemini Free Tier (\$0)** + **Cloudflare R2 (< 10 GB)**.

---

## 0. Bản đồ đối chiếu: Các AI Agent nằm ở đâu trên giao diện Web App?

Để tránh nhầm lẫn vì trên UI đang hiển thị theo tên **Bước / Tab** chứ không ghi mã số Agent:

| Mã nội bộ | Tên hiển thị trên Web App | Vai trò hiện tại | File nguồn |
| :--- | :--- | :--- | :--- |
| **Agent 01** | Trang `/koc` → *Trích xuất DNA nhân vật* | Đọc ảnh KOC Xu → tạo `characterDna` cố định | `src/lib/ai/koc-dna.ts` |
| **Agent 02** | **Tab 1: Phân tích SP** (*Lưu & Phân tích* / *Phân tích lại*) | Vision đọc ảnh sản phẩm → Spec, màu, đồ phối, Top 3 Concept | `src/lib/ai/product-analyst.ts` |
| **Agent 03** | **Tab 2: Kịch bản & Concept** → nút *Tạo Kịch bản & Storyboard* & nút *Biên dịch lại cảnh* | Sinh kịch bản chi tiết 1–6 cảnh + lời thoại + Prompt Ảnh + Prompt Veo 3 | `src/lib/ai/creative-director.ts` |
| **Agent 04** | **Tab 3: Ảnh Try-on & Góc quay** & **Tab 4a: Video Veo 3** | Tạo ảnh Master Try-on (04a), chấm điểm QA Vision (04b), tạo ảnh góc (04c), render Veo 3 (04d) | `src/lib/ai/video-producer.ts` |
| **Agent 05** | **Tab 5: Social Copy** → nút *Tạo Content MXH* | Viết caption TikTok, bài Facebook & bình luận đầu tiên | `src/lib/ai/social-writer.ts` |
| **Agent 06** | **Tab 4b: Hậu kỳ & Xuất MP4** (`AudioDirectorStudio` + `VisualEditorStudio` + `Auto-Director`) | Chọn BGM, xem video chọn điểm cắt (`Auto-Director`), ghép FFmpeg.wasm | `src/lib/ai/auto-director.ts` |

---

## 1. Giải đáp chi tiết từng ý & Phương án đề xuất

### Ý 1 — Self-Healing Script Critic (Tự sửa lỗi kịch bản ở Tab 2)
* **Làm rõ Agent 03 là gì:** Agent 03 chính là bộ AI tạo kịch bản ở **Tab 2 (Kịch bản & Concept)** khi bạn bấm *"Tạo Kịch bản & Storyboard"*.
* **Vấn đề hiện tại:** Ngay dưới kịch bản vừa tạo, bộ kiểm duyệt `script-critic.skill.ts` (**0 token**, chạy bằng luật code) đang chấm điểm 0–100 và báo lỗi đỏ (ví dụ: lời thoại cảnh nói vượt quá 26 từ, lỡ dính từ tiếng Anh/viết tắt như `OOTD`, `freesize`, `2xx`, sai số đo `1m67/48kg`, hoặc cảnh lip-sync nhưng góc máy lại là toàn thân thay vì bán thân). Hiện tại nó **chỉ báo lỗi**, bạn vẫn phải tự đọc, tự sửa lời thoại từng ô rồi bấm biên dịch lại từng cảnh.
* **Đề xuất:**
  * Thêm nút **1-click "AI Tự sửa toàn bộ lỗi kịch bản"** (hoặc tự chạy 1 vòng sửa ngầm ngay khi điểm < 85 hoặc dính lỗi cứng).
  * Chỉ gửi **đúng các cảnh bị lỗi + danh sách lỗi cụ thể** cho Gemini sửa lại lời thoại & đồng bộ lại `imagePrompt`/`veoVideoPrompt`, không viết lại toàn bộ kịch bản.
* **Tiêu tốn token:**
  * Bộ kiểm tra lỗi (`script-critic`): **0 token**.
  * Nếu kịch bản đạt chuẩn ngay từ đầu: **0 token phát sinh**.
  * Nếu có lỗi và bấm AI tự sửa: tốn khoảng **~1.500 – 2.500 token** (chỉ bằng ~1/3 so với tạo lại cả Brief; chạy trên `gemini-3.5-flash` Free Tier \$0).

---

### Ý 2 — Tự động tạo Social Copy (Tab 5) + Tự ghép link đồ phối
* **Trả lời về token:** **CÓ phát sinh token** vì vẫn phải gọi `gemini-3.5-flash` (Agent 05) để viết caption TikTok & bài đăng Facebook (~1.500 – 2.500 token/lần).
* **Điểm cần lưu ý:** Thực chất đây là **tổng token KHÔNG đổi** so với hiện tại (trước đây bạn cũng phải bấm nút ở Tab 5 để tạo, tốn đúng chừng đó token), chỉ khác là tự chạy trước để sẵn sàng.
* **Rủi ro nếu chạy tự động 100%:** Nếu bạn tạo Brief nháp rồi bỏ không làm nữa thì sẽ lãng phí 1 lượt gọi Gemini.
* **Đề xuất an toàn (chống lãng phí token):**
  * **Chỉ tự động chạy** khi bạn bấm **"Duyệt Brief"** hoặc khi **xuất xong `finalMp4Url`** (tức là chiến dịch chắc chắn sẽ đăng), kèm một công tắc bật/tắt nhỏ (mặc định Bật hoặc Tắt theo ý bạn).
  * Tự động đính kèm luôn danh sách link affiliate của các món đồ phối (`stylingItems`) vào bình luận đầu tiên / caption.

---

### Ý 3 — Campaign Autopilot (Chạy nhanh 1-Click từ Sản phẩm → Brief)
* **Chế độ hoạt động:** **Giữ nguyên 100% chế độ thường (thủ công từng bước)** như hiện tại. Chỉ **thêm tùy chọn** nút **"Tạo & Chạy nhanh (Autopilot)"** bên cạnh nút tạo thường cho những sản phẩm đơn giản, muốn ra kịch bản ngay.
* **Luồng Autopilot:**
  1. Gọi Agent 02 phân tích sản phẩm (như hiện tại).
  2. Tự chọn Concept #1 (`recommendedConcepts[0]`) + tự chọn Background nhà Xu khớp ngành hàng (váy/đầm → Phòng khách, giày → Lối cửa ra vào, review → Góc sofa) + tự chọn BGM khớp nhất trong kho R2 (**0 token**).
  3. Gọi Agent 03 sinh Brief ngay lập tức → đưa bạn thẳng tới màn hình **xem & duyệt Brief**.
* **Tiêu tốn token:** **KHÔNG tốn thêm token nào** so với chạy thủ công (vẫn đúng 1 lượt Agent 02 + 1 lượt Agent 03, tổng ~5.000 – 8.000 token trên Free Tier). Chỉ bỏ đi các bước trung gian bạn phải chờ rồi bấm tay.

---

### Ý 4 — Tủ đồ cố định của KOC Xu (`koc_wardrobe`) + AI Stylist Auto-Match
* **Tiếp thu góp ý của bạn:** **KHÔNG xóa** luồng tìm kiếm / upload / phân tích đồ phối thủ công hiện tại.
* **Cách thiết kế song song (2 lựa chọn trong cùng ô Đồ phối ở Tab 1):**
  1. **Tủ đồ cố định của Xu (`/koc` hoặc tab phụ trong KOC Setup):** Lưu sẵn ~10–20 món Xu hay phối lặp lại (giày Mary Jane đen, sneaker trắng, túi kẹp nách, kính râm, khuyên tai…) kèm ảnh, `englishVisualLock` (chỉ phân tích Vision **1 lần duy nhất** khi thêm vào tủ) và link affiliate.
  2. **Tự khớp thông minh khi tạo sản phẩm mới:** Agent 02 vẫn gợi ý đồ phối; nếu món gợi ý trùng khớp với món có sẵn trong Tủ đồ của Xu → hệ thống **tự gắn sẵn (0 token, 0 thao tác)** kèm nút **"Đổi món khác / Tìm mới trên sàn"** nếu bạn muốn thay bằng đồ mới ngoài tủ đồ (dùng lại đúng luồng Search + Upload + Analyze thủ công hiện tại).
* **Tiêu tốn token:**
  * Phân tích 1 món mới khi thêm vào tủ đồ: ~1.500 token (**chỉ tốn 1 lần duy nhất**, dùng lại mãi mãi).
  * Khớp đồ từ tủ đồ vào chiến dịch mới: **0 token** (khớp theo slot/tag/từ khóa) hoặc gộp luôn vào prompt của Agent 02 (tốn thêm < 300 token).

---

### Ý 5 — Smart Bulk Upload MP4 + Auto-QA Ảnh & Targeted Fix Prompt (Hybrid Flow)

#### 5a. Auto-QA ảnh Try-on / Angle + Sinh lại **Full Fixed Prompt** (theo đúng Cách 1 bạn đề xuất)
* **Đồng ý hoàn toàn với Cách 1 của bạn:** Không dùng ảnh Try-on lỗi để sửa đè (dễ bị lan lỗi khuôn mặt/họa tiết). Thay vào đó, khi Agent 04b QA phát hiện ảnh upload có điểm < 80 hoặc có lỗi cụ thể (ví dụ: *sai chiều dài váy, mất họa tiết nơ ngực, lệch màu vải, mặt Xu bị già*), Agent sẽ **biên soạn lại một Prompt ĐẦY ĐỦ MỚI (Full Fixed Prompt)** đã vá chặt các điểm lỗi đó để bạn copy 1 click dán lại vào Google Flow / Whisk cùng với **ảnh KOC gốc + ảnh sản phẩm gốc**.
* **Tiêu tốn token (mỗi lần kiểm tra 1 ảnh):**
  * Input: 1 ảnh KOC gốc + 1 ảnh sản phẩm gốc + 1 ảnh Try-on vừa upload (~750 – 1.000 token ảnh) + prompt rubric QA (~1.000 token chữ).
  * Output: Báo cáo điểm QA + **Full Fixed Prompt** (gộp chung trong **cùng 1 lần gọi** Agent 04b, không cần gọi thêm lần 2!) → tổng cộng khoảng **~2.500 – 3.500 token / ảnh** (chỉ tăng ~400 token so với nút QA hiện tại vì thêm đoạn prompt sửa lỗi).
  * *Mẹo tiết kiệm:* Có thể để công tắc **"Tự động QA khi upload ảnh"** (mặc định Bật cho Master Try-on, còn ảnh góc SC-01..SC-06 thì tùy chọn bật hoặc bấm tay nếu muốn tiết kiệm quota Free Tier).

#### 5b. Smart Bulk Upload MP4 & Auto-Scene Matcher (Tab 4a)
* **Cơ chế:** Kéo-thả 1 lần toàn bộ 4–6 file MP4 tải từ Flow → trình duyệt tự trích **1 frame đại diện (ảnh JPEG nhỏ)** của mỗi clip (0 token) → gửi 1 request duy nhất cho Gemini Vision đối chiếu với mô tả `SC-01..SC-06` để tự xếp đúng ô + cảnh báo nhanh clip bị biến dạng mặt/tay/sai đồ.
* **Tiêu tốn token:** Khoảng **~2.500 – 4.000 token / 1 lần bulk upload 4–6 clip** (nhẹ hơn rất nhiều so với gửi cả file video MP4).

---

### Ý 6 — Nút "AI Dựng & Xuất trọn gói" (Nâng cấp Agent 06 ở Tab 4b) + Quản lý dung lượng R2

#### 6a. Kiểm tra chi phí Token của Agent 06
* **Edge TTS (tạo giọng đọc nếu thiếu):** **0 token Gemini** (dùng Edge TTS miễn phí).
* **FFmpeg.wasm (cắt, ghép, chèn chữ, logo, nhạc, xuất MP4):** **0 token** (chạy 100% trên trình duyệt máy bạn).
* **Smart Preset + Auto-Caption + Hook Text + Product Card:** **0 token** (lấy trực tiếp từ dữ liệu Brief & Product Spec có sẵn).
* **Pre-Export QC (kiểm tra clipping âm thanh, safe area, thời lượng):** **0 token** (đã có module `video-qc.ts` chạy local).
* **Duy nhất phần tốn token là Gemini Vision trong `Auto-Director`:**
  * Hiện tại `auto-director.ts` đang gửi tối đa 4 file MP4 lên Gemini Vision → tốn khoảng **~8.000 – 15.000 token** cho 1 chiến dịch (vì video ~260 token/giây × 8s × 4 clip ≈ ~8.300 token video + prompt).
  * Nếu mở rộng xem đủ **5–6 cảnh** (chia 2 batch): tốn khoảng **~12.000 – 20.000 token** (vẫn nằm trong Free Tier \$0 của `gemini-3.5-flash` và dùng key pool riêng `"editor"` đã tách sẵn).
  * *Tùy chọn tiết kiệm 0 token:* Nếu user chọn mode **Nhanh (0 token)** thì chỉ dùng Smart Preset + Beat Map có sẵn của BGM mà không gửi video lên Gemini Vision.

#### 6b. Kiểm tra rủi ro đầy Cloudflare R2 khi tự động lưu MP4
* **Kết quả kiểm tra code thực tế tại [src/app/api/producer/final/route.ts](file:///c:/Users/thunth/Desktop/AI-Agent/src/app/api/producer/final/route.ts#L32-L34):**
  ```ts
  if (existing.finalMp4Url && existing.finalMp4Url !== body.finalMp4Url) {
    await deleteMediaUrl(existing.finalMp4Url).catch(() => {});
  }
  ```
  → **ĐÃ CÓ cơ chế tự xóa video `finalMp4Url` cũ trên R2** mỗi khi bạn chỉnh sửa và lưu lại bản mới cho cùng 1 Brief! Vì vậy **không bao giờ bị trùng lặp/rác file MP4** cho cùng 1 chiến dịch (mỗi chiến dịch chỉ giữ đúng 1 file MP4 cuối cùng, nặng ~5–15 MB).
* **Đề xuất thêm để an toàn tuyệt đối cho R2:**
  * Trong nút *"AI Dựng & Xuất trọn gói"*, thêm 1 checkbox **"Tự động lưu bản cuối lên Cloud R2"** (nếu bạn chỉ muốn xuất thử xem trước trên máy rồi mới lưu R2 thì bỏ tích, tránh upload thử nghiệm tốn băng thông/dung lượng).

---

### Nhóm 3 — Chi tiết đề xuất nâng cấp Extension ("Xu Flow Sidekick") & Dọn dẹp R2

#### 3a. Nâng cấp Chrome Extension thành **"Xu Flow Sidekick"** (**0 token**)
* **Cơ chế hoạt động:** Hoạt động song song 2 chế độ tự nhận diện theo tab trình duyệt bạn đang mở:
  1. **Khi đang ở tab Shopee / TikTok Shop / Facebook Marketplace:** Giữ nguyên chức năng hiện tại — bấm đọc thông tin & ảnh sản phẩm gửi về Dashboard Studio.
  2. **Khi đang ở tab Studio (`/studio/[id]`):** Thêm nút **"Gửi bộ Prompt & Ảnh sang Extension"** (lưu danh sách `SC-01..SC-06` gồm: ảnh tham chiếu + `imagePrompt` + `veoVideoPrompt` vào `chrome.storage.local`, hoàn toàn trên máy bạn).
  3. **Khi bạn mở tab Google Flow / Whisk / Veo:** Mở popup Extension (hoặc panel nhỏ bên góc) sẽ thấy sẵn danh sách từng cảnh `SC-01` → `SC-06` của chiến dịch đang làm:
     * **1-click Copy Prompt** (hoặc **1-click Điền thẳng vào ô nhập prompt** trên trang Flow) cho từng cảnh, tự đánh dấu tích xanh cảnh nào đã copy/làm xong để không bị nhầm cảnh.
     * **1-click Tải nhanh ảnh Keyframe / Outfit Board** của đúng cảnh đó để kéo thả vào Flow.
     * **Không tự bấm nút tạo / không vượt bảo vệ của Google** → hoàn toàn an toàn, tuân thủ chính sách và **0 token**.

#### 3b. R2 Storage Cleanup Advisor (Quản lý & dọn rác R2 thông minh)
* **Hiện trạng đã kiểm tra khi xóa Campaign (`DELETE /api/products/[id]` tại [src/app/api/products/[id]/route.ts](file:///c:/Users/thunth/Desktop/AI-Agent/src/app/api/products/[id]/route.ts#L105-L120)):**
  * **ĐÃ xóa** hầu hết file trên R2: `product.imageUrls`, `masterTryOnImageUrl`, `voiceoverAudioUrl`, `finalMp4Url`, `tryOnHistory`, `sceneAssets[].angleImageUrl`, `sceneAssets[].videoUrl`.
  * **⚠️ Phát hiện 2 chỗ đang bị sót (chưa xóa trên R2 khi xóa campaign):**
    1. `product.specImageUrls` (ảnh bảng size/màu).
    2. `product.stylingItems[].imageUrl` (ảnh món đồ phối — *chú ý: sau này nếu nối với Tủ đồ cố định `koc_wardrobe` thì không được xóa ảnh thuộc Tủ đồ cố định*).
    3. `brief.backgroundImageUrl` (nếu là ảnh nền upload riêng cho chiến dịch, không thuộc 3 nền nhà cố định của KOC).
* **Đề xuất:**
  1. **Vá ngay lỗ hổng xóa sót** ở `DELETE /api/products/[id]` (chỉ xóa các file riêng của campaign, bảo vệ tuyệt đối ảnh thuộc `koc_profiles` và `koc_wardrobe`).
  2. **Thêm nút "Dọn file thô (Giữ MP4 hoàn chỉnh)"** trong `/library` và cảnh báo khi R2 > 7.5 GB: tự liệt kê các chiến dịch đã có `finalMp4Url` (ví dụ > 7 ngày) để dọn sạch các file nặng không còn cần nữa (`scene_assets` MP4 thô 4–6 cảnh, lịch sử `tryOnHistory`) giúp giải phóng 70–80% dung lượng R2 mà **vẫn giữ nguyên video `finalMp4Url`, ảnh sản phẩm và caption đăng bài**.

---

## 2. Xác nhận nhanh về Token của Extension

* **Extension hiện tại (`browser-extension/`):** **0 token (hoàn toàn miễn phí)**. Nó chỉ chạy mã JavaScript đọc trực tiếp HTML/DOM trên trang Shopee/TikTok Shop/Facebook Marketplace, nén ảnh bằng Canvas trên trình duyệt, rồi lưu vào `sessionStorage` của Dashboard.
* **Extension sau khi nâng cấp "Xu Flow Sidekick":** Cũng **0 token** vì chỉ đồng bộ text prompt & link ảnh giữa tab Studio và tab Flow trên chính trình duyệt của bạn.

---

## 3. Ước tính Token & Công suất (1 API Key Free Tier)

| Chế độ vận hành cho 1 Campaign hoàn chỉnh (4–6 cảnh) | Số Request | Token ước tính |
| :--- | :---: | :---: |
| **Chế độ Tiết kiệm** (Auto-Edit Nhanh 0 token ở bước 4c) | **5 – 7 request** | **~13.500 – 21.000 token** |
| **Chế độ Full AI tối đa** (bật cả Auto-Director Vision 5–6 clip + 1 lần sửa Script + 2 lần QA ảnh) | **7 – 10 request** | **~28.000 – 43.000 token** |

* **Công suất thực tế với 1 API Key Free Tier:** Nút thắt nằm ở **RPD** (Requests Per Day), không phải tổng token. Nhờ chuỗi 4 model tự xoay vòng trong `src/lib/ai/clients.ts` (`gemini-3.5-flash` → `gemini-3-flash-preview` → `gemini-3.5-flash-lite` → `gemini-flash-lite-latest`), riêng model chính chạy được ~3–7 campaign/ngày (nếu bị siết 20–50 RPD) hoặc ~25–40 campaign/ngày (mức chuẩn 250 RPD), và cộng dồn cả 4 model dự phòng trên **1 API Key** đạt **80–100+ campaign/ngày**.

---

## 4. Bản chốt thiết kế cuối cùng & Lộ trình triển khai 3 Đợt (Finalized Spec)

> **Trạng thái:** ✅ Đã hoàn tất 100% cả 3 Đợt + 2 mở rộng phát sinh (*Product Ingest Agent* & *Multi-Set Lookbook 3 Template chuẩn*) và deploy lên Production (`https://ai-agent-aki.vercel.app/`).

### Mở rộng bổ sung đã hoàn thành cùng đợt
11. **Product Ingest Agent (`/api/products/ingest-url` + `/api/upload/from-url`)**: Chỉ đọc trực tiếp link gốc (chặn/login/verify → hiện Toast cảnh báo, không lấy nguồn ngoài), hỗ trợ dán link ảnh trực tiếp & `Ctrl+V` từ clipboard lên R2, nâng cấp Extension đọc thêm `specImages`.
12. **Multi-Set Lookbook Studio (`/api/products/lookbook` + `/api/wardrobe/analyze-sets`)**: Nút *"Tạo Video Lookbook"* trên Dashboard với **3 Template chuẩn** (`ref-39.mp4` `@mania.cutie`, `ref-40.mp4` `@heynew_girl4`, `ref-41.mp4` `@quinneeeee` kèm 3 bản nhạc R2 `#34`–`#36`) × **4 kiểu Hook** + AI tách 2–6 Look từ ảnh collage trong `/wardrobe`.

### Đợt 1 — R2 Safety & Quick Wins (Tab 2 & Tab 5)
1. **Vá lỗi xóa sót R2 (`DELETE /api/products/[id]`):**
   * Bổ sung xóa `product.specImageUrls`, `product.stylingItems[].imageUrl` (chỉ xóa ảnh không thuộc tủ đồ cố định `/wardrobe`), và `brief.backgroundImageUrl` (chỉ xóa nếu không thuộc 3 nền nhà cố định của KOC).
2. **R2 Cleanup Advisor (0 token):**
   * Hiện cảnh báo gợi ý dọn khi dung lượng R2 > **7.5 GB** và luôn có nút dọn thủ công trong `/library`.
   * Khi bấm dọn cho các campaign đã có `finalMp4Url`: xóa `sceneAssets[].videoUrl` (MP4 thô) + `tryOnHistory`, **giữ nguyên** `finalMp4Url`, ảnh sản phẩm, ảnh master/góc và caption đăng bài.
3. **Ý 1 — Self-Healing Script Critic (Tab 2):**
   * Hiện nút **1-click "AI Tự sửa toàn bộ lỗi"** ngay cạnh danh sách lỗi đỏ của `script-critic` (user chủ động bấm để kiểm soát token).
   * Chỉ gửi các cảnh bị lỗi + danh sách lỗi cụ thể cho Gemini sửa lại lời thoại & đồng bộ lại `imagePrompt`/`veoVideoPrompt`.
4. **Ý 2 — Auto Social Copy (Tab 5):**
   * Tự chạy ngầm ngay khi bấm **"Duyệt Brief"** (kèm công tắc bật/tắt nhỏ ở Tab 2).
   * Tự động gắn link affiliate của sản phẩm chính + các món đồ phối (`stylingItems`) vào bình luận đầu tiên.

### Đợt 2 — Autopilot, Tủ đồ `/wardrobe` & Agent 06 Trọn gói
5. **Ý 3 — Campaign Autopilot (Dashboard):**
   * **Giữ nguyên 100% chế độ thường từng bước.**
   * Thêm nút **"Tạo & Chạy nhanh (Autopilot)"**: tự phân tích SP → tự đánh dấu Spec đã duyệt → tự chọn Concept #1, Background nhà Xu hợp ngành hàng & BGM hợp nhất → sinh Brief ở trạng thái **Nháp** → mở thẳng **Tab 2 (Storyboard)** để user kiểm tra rồi tự bấm Duyệt Brief.
6. **Ý 4 — Tủ đồ cố định của Xu (`/wardrobe`):**
   * Tạo trang menu riêng **`/wardrobe`** trên thanh điều hướng + bảng DB `koc_wardrobe` để quản lý tủ đồ cố định (ảnh, `englishVisualLock` phân tích 1 lần, link affiliate).
   * Khi Agent 02 phân tích sản phẩm mới ở Tab 1: tự đối chiếu và gắn sẵn món khớp từ `/wardrobe`, **giữ nguyên hoàn toàn** nút *"Đổi món khác / Tìm mới"* để tìm, upload và phân tích đồ mới ngoài tủ đồ bất cứ lúc nào.
7. **Ý 6 — Nút "AI Dựng & Xuất trọn gói" (Agent 06 — Tab 4b):**
   * Mở rộng `Auto-Director` xử lý đủ **5–6 clip** (chia 2 batch nếu > 4 clip); tự chạy Edge TTS nếu ở mode `voiceover_broll` mà chưa có file giọng đọc; tự bật sẵn Hook Text / Auto-Caption / Product Card theo Brief.
   * Mặc định chạy chế độ **"AI Vision (xem đủ 5–6 clip)"** + có nút chuyển sang **"Nhanh (0 token)"** ngay cạnh.
   * Checkbox **"Tự lưu lên Cloud R2"** mặc định **TẮT** để user xem bản xuất trước rồi bấm lưu (hoặc tích bật nếu muốn lưu luôn).

### Đợt 3 — Hybrid Flow Automation & Extension "Xu Flow Sidekick"
8. **Ý 5a — Auto-QA Ảnh + Full Fixed Prompt (Tab 3 — Cách 1):**
   * Tự động chạy QA ngầm khi upload ảnh **Master Try-on** (mặc định Bật, có công tắc tắt).
   * Với ảnh góc `SC-01..06`: có nút bấm **"QA + Viết lại Prompt vá lỗi"** khi cần để tiết kiệm token.
   * Khi điểm QA < 80, gộp chung trong **cùng 1 lần gọi** để sinh ra **Full Fixed Prompt mới** (vá toàn bộ lỗi để dùng lại ảnh KOC gốc + ảnh sản phẩm gốc, không sửa đè lên ảnh lỗi).
9. **Ý 5b — Smart Bulk Upload MP4 & Auto-Scene Matcher (Tab 4a):**
   * Kéo-thả 1 lần 4–6 file MP4 → trình duyệt trích frame đại diện → Gemini Vision ghép cặp (`File → SC-0x`) & cảnh báo lỗi hình.
   * Hiện **bảng xem trước ghép cặp** để user kiểm tra nhanh (có thể đổi lại slot nếu cần) rồi bấm **"Xác nhận upload tất cả"** lên R2.
10. **Nhóm 3 — Extension "Xu Flow Sidekick" (0 token):**
    * Giữ nguyên chức năng đọc trang sản phẩm Shopee / TikTok Shop / Facebook Marketplace.
    * Nâng cấp thêm **Chrome Side Panel** (ghim gọn bên phải trình duyệt, dùng được trên mọi trang Google Flow / Whisk / Gemini mà không tự đóng khi click sang ô nhập prompt): đồng bộ chiến dịch từ Studio sang Extension → 1-click Copy Prompt (ảnh & Veo), tải nhanh ảnh Keyframe / Outfit Board và đánh dấu tích xanh tiến độ `SC-01..06`.

