# Báo Cáo Đánh Giá Trải Nghiệm Chiến Dịch #1 & Danh Sách Cải Tiến

- **Ngày ghi nhận:** 04/12/2026 *(Cập nhật tiến độ: 06/12/2026)*
- **Chiến dịch đánh giá:** Chiến dịch #1 — *Áo Khoác Kaki Nữ Cổ Bẻ Form Croptop 2 Lớp (Màu Nâu)* (`https://ai-agent-aki.vercel.app/studio/1`)
- **Mục tiêu tài liệu:** Lưu lại đầy đủ toàn bộ phản hồi thực chiến sau lần đầu hoàn thành 1 video end-to-end, phân nhóm theo từng chặng của hệ thống để lần lượt đi vào chi tiết và chốt giải pháp triển khai.

---

## Tổng Quan Nhanh (12 Hạng Mục Ghi Nhận)

| # | Khu vực / Giai đoạn | Hạng mục chính | Trạng thái |
|---|---|---|---|
| 1 | Hồ sơ KOC (`/koc`) | Tạo lại bộ ảnh KOC chuẩn 4K, sửa tỷ lệ chân/đùi & màu da tự nhiên | Đã chốt đủ 10 ảnh 4K trong `koc-assets/` (Sẵn sàng upload lên `/koc`) |
| 2 | Hồ sơ KOC & Concept | Tùy biến Makeup & Kiểu tóc theo concept (Master Makeup / Hair Presets) | Đã hoàn tất (v2) |
| 3 | Bước 01 · Product Spec | Chọn màu sắc như TikTok + Khóa chính xác thông số kích thước/thuộc tính (cấm AI suy diễn) | Đã hoàn tất (v2) |
| 4 | Phối đồ & Affiliate | Phối trang phục/phụ kiện/giày/túi đi kèm + Tìm trên sàn để gắn thêm giỏ hàng | Đã hoàn tất (v2) |
| 5 | Bước 02 · Creative Studio | Làm rõ vai trò Viral Playbook & đồng bộ liên kết giữa Khu vực 1 → Khu vực 2 → 3 Trục | Đã hoàn tất (v2) |
| 6 | Bước 02 · Hook & Voiceover | Sửa lỗi sai thông số KOC (1m67 thành 1m52) + Sub-agent học ≥ 10 video review viral thật | Đã hoàn tất (v3 · 36 refs + Veo 3 Lip-Sync & ASMR) |
| 7 | Bước 02 · Storyboard (Mục 5-6-7) | Tăng hành động chân thực trong 8s, đa dạng góc máy/bối cảnh & khóa cứng Background Lock | Đã hoàn tất (v2) |
| 8 | Bước 03 · Master Try-on (Flow) | Nâng cấp Prompt Copy Try-on chuẩn chuyên gia (4K, giữ mặt/phối đồ/nền, tư thế có hồn) | Đã hoàn tất (v2) |
| 9 | Bước 04 · Video Prompt (Veo 3) | Nâng cấp Prompt Video 8s sinh động, có biểu cảm/động tác/góc máy, bỏ cảm giác đơ AI | Đã hoàn tất (v2) |
| 10 | Bước 04 · Giọng đọc Voiceover | Giọng hiện tại còn hơi AI, thiếu cảm xúc — **Tạm giữ nguyên, cập nhật sau** | Hoãn Edge TTS (Đã có nhánh thay thế: Veo 3 Native Talking-Head giọng Hà Nội thật) |
| 11 | Bước 04 · Auto-Edit Video | Giữ đủ source ~24s (không cắt phí còn 15s) + Chuyển cảnh mượt, lớp phủ, tốc độ nhanh/chậm | Đã hoàn tất (v2 · 0 token) |
| 12 | Bước 04 · Text Overlay | Thêm nút ẩn chữ trên màn hình + Bổ sung thêm các style font chữ bắt mắt hơn | Đã hoàn tất (v2 · 0 token) |

---

## Chi Tiết Từng Vấn Đề

### PHẦN A · HỒ SƠ NHÂN VẬT KOC (`/koc`)

#### 1. Tạo lại bộ ảnh KOC chuẩn 4K & Chỉnh hình thể, màu da tự nhiên
- **Vấn đề thực tế:**
  - Ảnh KOC hiện tại (đặc biệt là **ảnh toàn thân**) chưa đủ độ sắc nét chuẩn **4K** để giữ rõ đường nét khuôn mặt.
  - **Phần chân & đùi** chưa tự nhiên: dáng đùi nhìn **quá thẳng** không giống người thật, đồng thời phần đùi trông **hơi béo** so với chỉ số mục tiêu **1m67 – 48kg**.
  - **Màu da tay và chân** nhìn còn giả trân, chưa đồng đều và thiếu kết cấu da người thật.
- **Yêu cầu:** Tạo lại bộ ảnh master KOC sắc nét chuẩn 4K, tỷ lệ chân/đùi thanh mảnh tự nhiên đúng dáng 1m67 / 48kg, màu da mặt–tay–chân chân thật.

#### 2. Tùy biến Makeup & Kiểu tóc theo từng loại video *(Cần trao đổi làm rõ)*
- **Vấn đề thực tế:** Hiện tại mọi ảnh và video đều khóa cứng mặt mộc/gốc của KOC, không thay đổi makeup hay kiểu tóc theo bối cảnh (đi cafe, đi tiệc, ở nhà, dạo phố...).
- **Ý tưởng ban đầu cần làm rõ:**
  - Tạo sẵn bộ **Master Mặt đã Makeup** theo một vài phong cách chủ đạo (VD: tự nhiên hằng ngày, tone Hàn đi cafe, đi tiệc nhẹ...).
  - Tạo sẵn bộ **Master Kiểu tóc** theo một vài kiểu phổ biến (VD: thẳng xõa mái thưa, uốn sóng lơi, buộc nửa đầu, búi gọn...).
  - Khi tạo chiến dịch/chọn concept, cho phép **chọn tùy chọn Makeup & Tóc** để đồng bộ với bối cảnh nhưng vẫn giữ nguyên 100% nhận diện gương mặt KOC.

---

### PHẦN B · BƯỚC 01 — PHÂN TÍCH SẢN PHẨM (`01 · Product Spec`) & PHỐI ĐỒ

#### 3. Chọn màu sắc như TikTok & Khóa chính xác thông số sản phẩm (Cấm AI suy diễn)
- **Vấn đề thực tế:**
  - **Thiếu lựa chọn màu sắc:** Sản phẩm trên sàn thường có nhiều màu (VD: Nâu, Be Sáng, Đen, Vàng Bơ), nhưng sau khi Agent quét phân tích chưa có **option chọn màu sắc giống trên TikTok** để người dùng chọn đúng biến thể muốn quay.
  - **AI tự ý thêm/đổi thuộc tính sản phẩm:** Hệ thống chưa phân tích/đọc kỹ **chiều dài, chiều rộng dự kiến** hoặc lấy chính xác từ **thông số sản phẩm trên sàn**. Dẫn đến tình trạng AI tự suy diễn sai bản chất sản phẩm *(ví dụ: thông tin sản phẩm không ghi áo ngắn hay croptop nhưng phân tích lại tự gán là áo croptop — điều này hoàn toàn không được phép)*.
- **Yêu cầu:**
  - Bổ sung option chọn phân loại màu sắc sau khi phân tích sản phẩm.
  - Bắt buộc bám sát tuyệt đối thông số kích thước/thuộc tính thật từ sàn & ảnh gốc; tuyệt đối không tự ý thêm bớt hoặc làm sai lệch thuộc tính sản phẩm.

#### 4. Phối trang phục, phụ kiện, giày, túi & Gắn thêm giỏ hàng Affiliate *(Cần trao đổi làm rõ)*
- **Vấn đề thực tế:** Khi review 1 sản phẩm chính (VD: áo khoác), KOC hiện chỉ mặc trang phục mặc định (default) đi kèm, chưa được đầu tư phối đồ thời trang và đồng bộ.
- **Yêu cầu & Ý tưởng mở rộng cần làm rõ:**
  - Với mỗi sản phẩm review chính, KOC cần được phối kèm **trang phục, phụ kiện, giày dép, túi xách** cho hợp gu và thời trang (fashionable).
  - **Cơ chế Agent tự tìm đồ phối:** Cho phép Agent tự tìm kiếm trên sàn thương mại các món trang phục/phụ kiện phù hợp để phối lên người KOC. Dù video không cần review trực tiếp các món phụ kiện đó, người dùng vẫn có thể **gắn luôn link các sản phẩm phối kèm vào giỏ hàng** để tăng doanh thu affiliate.

---

### PHẦN C · BƯỚC 02 — KỊCH BẢN & STORYBOARD (`02 · Creative Studio`)

#### 5. Làm rõ Viral Playbook & Đồng bộ liên kết giữa Khu vực 1 – Khu vực 2 – 3 Trục
- **Đánh giá hiện tại:**
  - **Khu vực 1 (Đề xuất Concept):** Đã làm khá tốt.
  - **Khuôn mẫu Viral Playbook:** Chưa rõ dụng ý thiết kế và mối quan hệ với Khu vực 1 *(đây có phải là template chuẩn cho các sản phẩm muốn làm theo các video refs hay hoạt động độc lập?)*.
  - **Khu vực 2 & Khu vực 3 (Chọn 3 trục):** Hiện thiếu sự liên kết với Khu vực 1 — ví dụ Khu vực 1 đã gợi ý concept *đi cafe*, nhưng sang phần cấu hình 3 trục lại phải chọn lại từ đầu và không có gợi ý/tự động điền cho khớp với Khu vực 1.
- **Yêu cầu:** Rà soát lại UX luồng chọn Concept → Playbook → 3 Trục để thống nhất, tự động đồng bộ lựa chọn và dễ hiểu ngay từ lần dùng đầu tiên.

#### 6. Câu Hook & Lời thoại Voiceover tổng bị "mùi AI" và sai thông số KOC
- **Vấn đề thực tế:**
  - Sai lệch thông số nghiêm trọng: KOC cao **1m67** nhưng câu Hook lại viết **"1m52..."** — hoàn toàn phi lý.
  - Cả câu Hook lẫn lời thoại Voiceover tổng đều không bám sát đặc điểm KOC & sản phẩm, **nghe rõ cảm giác AI viết**, thiếu sự tự nhiên và không đủ sức giữ chân người xem.
- **Yêu cầu hành động:**
  - Giao cho **sub-agent** nghiên cứu và phân tích sâu **tối thiểu 10 video review thời trang viral của KOC thật** *(sub-agent tự tìm hoặc phối hợp với người dùng gửi thêm nguồn video nếu gặp khó khăn)*.
  - Đúc kết công thức ngôn từ, cấu trúc hook, nhịp nói, cách khen/chốt đơn tự nhiên để nâng cấp Skill viết Hook & Voiceover: **đúng sản phẩm, đúng chỉ số KOC, nghe như người thật review 100%, xóa bỏ cảm giác AI**.

#### 7. Cải tổ Storyboard (Mục 5-6-7): Hành động thực tế, Đa dạng góc quay & Khóa Bối cảnh
- **Vấn đề thực tế:**
  - **Thiếu hành động & điểm nhấn:** Cả 3 phân cảnh chỉ lặp lại các động tác quá đơn giản (*đứng, cười, zoom*). Trong một cảnh dài **8 giây** mà quá ít hành động, cảm giác 1 chuyển động kéo dài rất chậm và thiếu sức sống. Cần có hành động chân thực của con người: *xoay vòng, tạo dáng, ngồi xuống, bước đi, chỉnh áo, cầm đồ...*
  - **Góc máy đơn điệu:** Hiện gần như cố định một góc quay giống nhau cho mọi phân cảnh. Cần đa dạng góc máy và khai thác thêm bối cảnh xung quanh *(VD: đi cafe thì phải có nhiều góc quay khác nhau, cảnh không gian quán xung quanh cho sinh động)*.
  - **Mất khóa Bối cảnh (Background Lock):** Cả 3 prompt chưa có ràng buộc đủ chặt để giữ cố định bối cảnh đã chọn ở bước trước *(VD: chọn quán cafe hoặc upload ảnh nền riêng ngoài phòng KOC, nhưng khi sinh prompt ảnh thì bối cảnh phía sau KOC lại bị đổi sang chỗ khác)*.

---

### PHẦN D · BƯỚC 03 — TẠO ẢNH TRY-ON (`03 · Image Studio`)

#### 8. Nâng cấp Prompt Master Try-on chuẩn chuyên gia cho Google Flow
- **Bối cảnh:** Do phải copy prompt mang sang **Google Flow** bên ngoài để tạo ảnh (nơi chưa có sẵn thông tin KOC, concept hay bối cảnh từ web).
- **Yêu cầu:**
  - Prompt Copy Try-on phải đạt trình độ **chuyên gia viết prompt chuyên nghiệp**, cực kỳ đầy đủ và chi tiết:
    - Khóa tuyệt đối: gương mặt KOC, bối cảnh đằng sau, sản phẩm chính + toàn bộ quần áo/phụ kiện phối kèm đã chọn ở bước trước (không được thay đổi).
    - Tiêu chuẩn chất lượng: **chuẩn 4K, siêu chân thực**, ánh sáng/chất vải/da thật, cấm tạo lỗi, **không mang cảm giác ảnh AI**.
    - **Tư thế & thần thái có gu, tự nhiên, cuốn hút** — tuyệt đối tránh kiểu tạo dáng nhàm chán lặp đi lặp lại (*đứng đơ, cười, quay nghiêng*).

---

### PHẦN E · BƯỚC 04 — TẠO VIDEO, GIỌNG ĐỌC & AUTO-EDIT (`04 · Video Studio`)

#### 9. Nâng cấp Prompt Video 8s cho từng phân cảnh (Veo 3 / Flow)
- **Vấn đề thực tế:** Prompt video hiện tại tạo ra clip bị **đơ, cảm giác AI rõ**, thiếu biểu cảm khuôn mặt, thiếu động tác tự nhiên và thiếu chuyển động máy quay nên xem rất nhàm.
- **Yêu cầu:** Viết lại hệ thống sinh prompt video 8s theo tiêu chuẩn **chuyên gia sản xuất prompt video viral chân thực**:
  - Phân bổ nhịp hành động hợp lý trọn vẹn trong 8 giây (không bị chậm/trống).
  - Biểu cảm tự nhiên, động tác đời thật, chuyển động camera có chủ đích, khớp chặt với sản phẩm, bối cảnh và concept.
  - Tránh các từ khóa dễ kích hoạt bộ lọc an toàn của Google Flow (như lỗi `prominent people`).

#### 10. Giọng đọc Voiceover *(Tạm giữ nguyên — Backlog)*
- **Đánh giá:** Giọng đọc hiện tại còn nghe rõ giọng AI và thiếu cảm xúc.
- **Quyết định hiện tại:** **Chưa xử lý ngay ở đợt này**, giữ nguyên để tập trung giải quyết các hạng mục ưu tiên; sẽ nâng cấp sau khi cần.

#### 11. Nâng cấp Agent Tự động Edit Video (Auto-Edit Studio)
- **Vấn đề thực tế:**
  - **Lãng phí source video:** Quay/tạo 3 phân cảnh × 8s = **~24s**, nhưng khi Auto-Edit lại tự cắt bớt chỉ còn **15s**.
  - **Chất lượng dựng phim còn sơ sài:** Hiện chỉ làm các thao tác cơ bản (*cut, trim, ghép thô*), chưa tạo được cảm giác một video review chuyên nghiệp.
- **Yêu cầu nâng cấp:**
  - Bảo toàn tối ưu thời lượng source (~24s hoặc cắt hợp lý theo lời thoại, không cắt phí vô lý).
  - Xử lý **chuyển cảnh thật mượt**, bổ sung **lớp phủ chuyển cảnh (transition overlay)**.
  - Hỗ trợ **điều chỉnh tốc độ linh hoạt (lúc nhanh, lúc chậm / speed ramp)** tùy theo tình tiết từng phân cảnh.
  - **Mục tiêu:** Video xuất ra phải liền mạch, tự nhiên, chuyên nghiệp và có tính thuyết phục như một buổi review quay thật.

#### 12. Tùy chọn Chữ trên màn hình (Text Overlay)
- **Yêu cầu bổ sung:**
  - Thêm **option ẩn chữ trên màn hình** (tắt hẳn Text Overlay khi không muốn chèn chữ).
  - Bổ sung thêm các **style font chữ bắt mắt, hiện đại, dễ đọc** hơn cho video TikTok/Reels.

---

## Quyết Định Giải Pháp Đã Chốt (Phỏng vấn 04/12/2026)

1. **Nhóm 1 — Nền tảng Nhân vật & Sản phẩm (Mục 1, 2, 3, 4):**
   - **Mục 1:** Giữ gương mặt gốc của Xu làm ảnh tham chiếu; xuất bộ Prompt chuẩn 4K ([KOC_4K_Master_Prompts.md](./KOC_4K_Master_Prompts.md)) để chạy trên Google Flow/Nano Banana Pro sửa tỷ lệ chân/đùi (`1m67 – 48kg`) và màu da tự nhiên, sau đó upload lên `/koc`.
   - **Mục 2:** Phương án dung hòa M×N — lưu **3–4 ảnh Master Mặt đã Makeup** trên `/koc` (*Tự nhiên hằng ngày*, *Tone Hàn đi cafe*, *Tiệc nhẹ sang chảnh*, *Cá tính dạo phố*) + tách riêng danh sách **Kiểu tóc (Text Preset)** để tự do phối ghép mà sang Flow chỉ cần đính kèm 1 ảnh mặt.
   - **Mục 3:** Hỗ trợ cả 2 nguồn **Source of Truth** ở Bước 01: dán text mô tả/thông số từ sàn VÀ/HOẶC upload ảnh chụp bảng size/bảng màu → AI trích xuất **bộ chọn Màu sắc kiểu TikTok** (chọn/sửa/thêm) và khóa cứng thông số thật, cấm tuyệt đối suy diễn sai bản chất (VD: cấm tự gán croptop).
   - **Mục 4:** Kiến trúc 2 lớp — (1) Trong Web App: tự nhận diện sàn từ URL sản phẩm chính (TikTok Shop / Shopee) → AI Stylist gợi ý set đồ phối thời trang + tìm gợi ý công khai đúng sàn + quản lý giỏ đồ phối (ảnh ref + link Affiliate) để khóa vào Prompt Try-on và xuất ở Bước 05; (2) Khi cần lục kho Affiliate đăng nhập thật: dùng Browser Subagent trên Antigravity để người dùng tự đăng nhập/xác thực trực tiếp trên Chrome.
2. **Nhóm 2 — Nghiên cứu Viral & Nâng cấp Kịch bản/Prompt (Mục 5, 6, 7, 8, 9):**
   - **Mục 5:** Gộp Viral Playbook thành "Cấu trúc kịch bản" đi kèm 3 trục (không ghi đè Bối cảnh đã chọn); Khu vực 1 (AI đề xuất) tự động điền trọn bộ 3 trục + Playbook phù hợp nhất; bảng tinh chỉnh 3 trục + Makeup/Tóc + Ảnh nền gom gọn thành thanh tóm tắt ngay dưới.
   - **Mục 6:** Khóa cứng chỉ số KOC (`1m67 – 48kg`) vào prompt Agent 03 & 05; người dùng sẽ gửi trước **5–10 link video/kênh KOC mẫu** để Sub-agent nghiên cứu sâu và nâng cấp Skill Hook & Voiceover.
   - **Mục 7–8–9:** Khóa cứng **1 Không gian thống nhất** với 3 góc máy & hành động thực tế khác nhau trong cùng không gian; Prompt Master Try-on 4K xuất kèm Checklist ảnh cần đính kèm vào Flow; Prompt Video Veo 3 chia rõ 3 nhịp hành động trong 8s (`0–2.5s` / `2.5–5.5s` / `5.5–8s`), biểu cảm tự nhiên không nhép miệng, lọc từ khóa tránh lỗi `prominent people`.
3. **Nhóm 3 — Hậu kỳ & Xuất bản (Mục 11, 12 — 0 token AI):**
   - **Mục 11:** Bỏ cờ cắt cụt `-shortest` + cân lời thoại ~22–24s để giữ trọn source; nâng cấp chuyển cảnh mượt `xfade` (Dissolve, Flash trắng, Slide, Zoom) + Preset Speed Ramp thông minh từng cảnh (FFmpeg.wasm trên trình duyệt = 0 token).
   - **Mục 12:** Thêm công tắc "Ẩn toàn bộ chữ trên màn hình" 1-click nổi bật + bổ sung 4 style font mới (*Glass Blur*, *Fashion Serif*, *Pastel Sticker*, *Bold Pop* — tổng 7 style).

---

## Cập Nhật Tiến Độ (05/12/2026)

- **Hoàn tất bộ ảnh Master KOC 4K (`koc-assets/`):** Đã tạo, tuyển chọn và chuẩn hóa đủ **10 file chính thức** sẵn sàng upload lên `/koc`:
  - Toàn thân 4K (`1m67 – 48kg`): `02_fullbody_master_4k.png`
  - Mặt gốc 4K / Makeup #1 Tự nhiên: `Calm Portrait with Dark Hair.png`
  - 2 ảnh góc phụ 4K: `Natural Warm-Toned Portrait.png` (nghiêng 3/4) & `03_face_front_smile_master_4k.png` (chính diện cười)
  - 3 ảnh bối cảnh nhà cố định: `bg_01_phong_khach.jpg`, `bg_02_loi_cua.jpg`, `bg_03_goc_sofa.jpg`
  - 3 ảnh Preset Makeup bổ sung: `makeup_02_korean_cafe.png` (Tone Hàn đi cafe), `makeup_03_party_glam.png` (Đi tiệc Douyin Soft-Glam), `makeup_04_western_brown.png` (Cá tính dạo phố Tone Tây nâu mịn lì)
  - Toàn bộ ảnh nháp/phiên bản cũ đã được gom gọn vào `koc-assets/ver cũ/`.
- **Còn lại tiếp theo:** Upload bộ 10 ảnh Master KOC mới lên `/koc` + chạy thử nghiệm thực chiến Chiến dịch #2 bằng hệ thống v3 mới.

## Cập Nhật Tiến Độ (06/12/2026)

- **Hoàn tất nghiên cứu 36 video/audio tham chiếu (6 batch + chuyên sâu Lip-Sync & ASMR):** Lưu vĩnh viễn tại `docs/refs/batches/batch_01..06.md`, `docs/refs/batches/lipsync_asmr_deepdive.md` và tổng hợp đủ 17/17 deliverable vào `docs/refs/KOC_24_Refs_Creative_Knowledge_Base.md`.
- **Hoàn tất nâng cấp v3 trọn bộ Mục 6 + Pipeline Talking-Head & ASMR:**
  - Nâng cấp Bộ 7 Skill Modular (`viral-hook-pacing` v3, `veo-prompt-craft` v3, `auto-edit-pacing` v2, thêm mới `script-critic` 0-token Quality Gate).
  - Mở khóa 8 Viral Playbooks, 3 Chế độ Thể hiện (`veo_talking_head`, `voiceover_broll`, `visual_music_only`), linh hoạt 1–6 phân cảnh, và 5 nhóm ASMR nền (Optional) trên Agent 03 + Neon DB + Bước 02 UI (tự đồng bộ `scene.voice` vào `Dialogue` của Veo 3 & chấm Quality Gate live).
  - Sửa lỗi xóa tiếng gốc (`-an`) trên `VideoStitcher.tsx` để giữ nguyên giọng Xu nói khớp miệng và ASMR gốc từ Veo 3 (có fallback `anullsrc` & `exitCode !== 0` safety check).

