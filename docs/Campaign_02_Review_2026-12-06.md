# Báo Cáo Đánh Giá Trải Nghiệm Chiến Dịch #2 & Các Lỗi Ghi Nhận (v3)

- **Ngày ghi nhận:** 06/12/2026
- **Chiến dịch đánh giá:** Chiến dịch #2 — *Áo Khoác Kaki Nữ Cổ Bẻ Form Croptop 2 Lớp (Màu Nâu)* (`https://ai-agent-aki.vercel.app/studio/2`)
- **Mục tiêu tài liệu:** Ghi nhận các lỗi logic UI, đồng bộ dữ liệu và chất lượng nội dung phát sinh trong quá trình test phiên bản v3 (7-Skill System + 2-Agent Zero-Token Auto-Edit), kèm trạng thái xử lý để theo dõi xuyên suốt.

---

## Tổng Quan Nhanh

| # | Khu vực / Công đoạn | Vấn đề ghi nhận | Trạng thái |
|---|---|---|---|
| 1 | Bước 01 · Form Phối đồ & Link Affiliate | Browser automation điền hàng loạt chuỗi dài làm React bỏ sót `onChange` (chỉ lưu 1/6 link, giữ prompt cũ ở Giày, trống prompt Kính) | **Đã xử lý dữ liệu** (nhập từng ô & reload xác nhận đủ 6/6 link) |
| 2 | Bước 02 · Đồng bộ Concept → Playbook | Chọn Concept `Fashion Try-on + Đi cà phê` nhưng hệ thống tự chọn nhầm Playbook `1 Item Phối Nhiều OOTD` (chỉ khớp theo `format`) | **Đã sửa code & deploy** (`2e857f8` · [StudioClient.tsx](file:///c:/Users/thunth/Desktop/AI-Agent/src/components/StudioClient.tsx)) |
| 3 | Bước 02 · Chọn Playbook làm mất Concept | Khi bấm Playbook `Visual Lookbook Cafe / Dạo Phố (Candid)`, hàm `applyViralPlaybook` ghi đè `format` sang `product_showcase` làm mất trạng thái "Đang chọn" của Concept ở Khu vực 1 | **Đã sửa code & deploy** (`2e857f8` · [StudioClient.tsx](file:///c:/Users/thunth/Desktop/AI-Agent/src/components/StudioClient.tsx)) |
| 4 | Bước 02 · Brief #2 (`imagePrompt` Cảnh 1) | Màu túi xách trong `imagePrompt` Cảnh 1 bị AI sinh lệch thành `"cream baguette shoulder bag"`, không khớp với túi Cocotaya màu nâu ở Bước 01 và `"dark brown shoulder bag"` ở Cảnh 3 | **Đã sửa code & deploy** (`creative-director.ts` khóa bảng `MANDATORY STYLING LOCK TABLE` xuyên suốt mọi cảnh) |
| 5 | Bước 02 · Brief #2 (`microActions` Cảnh 3) | Lỗi chính tả nhỏ `"quạt túi kẹp nách"` (đúng là `"quai túi kẹp nách"`); hiện `microActions` render dạng thẻ chỉ đọc nên không sửa trực tiếp trên UI được | **Đã sửa code & deploy** (`StudioClient.tsx` mở chỉnh tay trực tiếp `microActions` & mọi trường cảnh) |
| 6 | Bước 03 · Master Try-on | Tạo ảnh Master Try-on không khớp với các trang phục / phụ kiện đi kèm ngoài sản phẩm chính | **Đã sửa code & deploy** (`outfit-board.ts` tạo ảnh ghép Collage cho Flow + `video-producer.ts` truyền đủ `stylingItems` & tối đa 3 ảnh ref) |
| 7 | Bước 03 · Copy Prompt góc quay cảnh | Prompt góc quay (`imagePrompt`) chỉ mô tả trang phục/bối cảnh, thiếu chỉ dẫn đổi tư thế/góc máy/khoảng cách nên AI tạo ra ảnh giống hệt Master Try-on | **Đã sửa code & deploy** (`StudioClient.tsx`, `creative-director.ts` & `video-producer.ts` ép đổi tư thế/góc máy khác Master Try-on) |
| 8 | Bước 03 · Giữ cố định background giữa các cảnh | Tạo ảnh từng cảnh trên Flow bị nhảy background do câu khóa nền ở nút Copy Prompt quá sơ sài (`Keep identical room background...`), chưa khóa tường/nội thất/ánh sáng từ Master Try-on | **Đã sửa code & deploy** ([StudioClient.tsx](file:///c:/Users/thunth/Desktop/AI-Agent/src/components/StudioClient.tsx) & `video-producer.ts` bổ sung `BACKGROUND LOCK (CRITICAL)`) |
| 9 | Bước 04 · Thiếu hướng dẫn ảnh tạo video | Giao diện Bước 04 có `Copy Prompt Pro` nhưng chưa có dòng hướng dẫn cần đính kèm ảnh nào (First Frame = ảnh keyframe của chính cảnh đó) khi sang Google Flow | **Đã sửa code & deploy** ([StudioClient.tsx](file:///c:/Users/thunth/Desktop/AI-Agent/src/components/StudioClient.tsx) bổ sung hộp hướng dẫn đính kèm ảnh cho cả Bước 03 & Bước 04) |
| 10 | Bước 04 · Auto-Edit render MP4 chậm | Dựng/ghép 3 clip thành video cuối bằng FFmpeg.wasm đơn luồng mất nhiều thời gian (đặc biệt ở 1080p + `xfade` + trộn BGM/SFX phải re-encode 2–3 vòng) | **Đã sửa code & deploy** ([ffmpeg-pipeline.ts](file:///c:/Users/thunth/Desktop/AI-Agent/src/lib/video/ffmpeg-pipeline.ts) gộp `xfade` + audio 1 pass, `-c:v copy` cho `cut` & mặc định `720p` nhanh) |
| 11 | Bước 02 & 03 · Playbook Candid thiếu action đời thực & prompt đơn điệu | Playbook `Visual Lookbook Cafe` hứa hẹn *"chỉnh kính/vén tóc/tương tác cốc cafe/ngồi ghế vắt chân/ngoái cười chốt"*, nhưng `directorBlueprint` & ảnh keyframe Bước 03 chỉ toàn dáng đứng nên video Veo 3 ra đơn điệu | **Đã sửa code & deploy** ([concept-library.ts](file:///c:/Users/thunth/Desktop/AI-Agent/src/lib/concept-library.ts) nâng cấp `street_visual_vibe` + `creative-director.ts` áp quy tắc chống trùng tư thế cho cả 8 Playbook) |
| 12 | Bước 04 · Text Overlay che mặt KOC | Khung chữ vị trí `top` ở Cảnh 1 (`00:00`) và Cảnh 3 (`00:15`) trong `campaign2_final.mp4` đè trực tiếp lên mặt & mắt kính KOC | **Đã sửa code & deploy** ([canvas-overlays.ts](file:///c:/Users/thunth/Desktop/AI-Agent/src/lib/video/canvas-overlays.ts) đẩy `top` lên `8.5%`, `bottom` Hook `70%` & mặc định `visual_music_only` xuống `bottom`) |
| 13 | Toàn app · Mở lại campaign bị mất data / reset về default | Ngoài Khu vực 2 (Bước 02), còn bị mất ở **Agent 06A & 06B (Bước 04)** và **`customNotes` (Bước 02)** do thiếu DB/state hydration khi reload | **Đã sửa code, migrate Neon & deploy** (thêm 4 cột DB + hydrate đủ Bước 02 + auto-save debounced 800ms cho 06A/06B) |
| 14 | Bước 02 · Storyboard chưa cho sửa tay & tạo lại Prompt | Các trường phân tích cảnh (`Góc`, `Camera`, `Hành động KOC`, `Biểu cảm`, `Micro-actions`, `Điểm SP nhấn mạnh`) hiện không cho chỉnh tay kèm nút **"Tạo lại Prompt Ảnh & Video"** theo thông tin mới | **Đã sửa code & deploy** (`StudioClient.tsx` + `POST /api/products/[id]/brief/scene-recompile` biên dịch lại 2 prompt theo từng cảnh) |
| 15 | Bước 03 · AI QA Score thiếu lý do chi tiết từng tiêu chí | Dưới mỗi tiêu chí chấm điểm (`KOC Identity`, `Pattern`, `Silhouette`, `Color`) chưa hiện lý do chi tiết vì sao bị trừ điểm (< 100%) để người dùng ghép vào prompt sửa ảnh Try-on đạt > 95% | **Đã sửa code & deploy** ([video-producer.ts](file:///c:/Users/thunth/Desktop/AI-Agent/src/lib/ai/video-producer.ts), `qa-defect-rubric.skill.ts` & `StudioClient.tsx` nâng cấp 5 tiêu chí + lý do + nút ghép fix 1-click) |
| 16 | Bước 04 · Thiếu gợi ý thời lượng clip (4s / 8s) theo beat | Cụm tạo video từng cảnh ngoài gợi ý ảnh First Frame cần hiện thêm **thời lượng dự kiến (4s / 8s)** khớp với Veo 3 và nhịp nhảy/đổi dáng theo beat | **Đã sửa code & deploy** (`beat-choreography.ts` + [StudioClient.tsx](file:///c:/Users/thunth/Desktop/AI-Agent/src/components/StudioClient.tsx) hiển thị badge `Gợi ý Veo 3: 4s / 8s`) |
| 17 | Bước 02 → 04 · Phân tích nhạc/beat chưa điều phối được động tác | Đã có Agent 06A phân tích nhạc trước khi viết kịch bản, nhưng `audioBeatMap` mới dùng cho nhịp cắt cảnh chứ chưa chỉ đạo chi tiết *giây nào beat trầm → động tác chậm, giây nào beat drop/dồn dập → động tác bắt beat* trong `veoVideoPrompt` | **Đã sửa code & deploy** (`beat-choreography.ts` + [creative-director.ts](file:///c:/Users/thunth/Desktop/AI-Agent/src/lib/ai/creative-director.ts) nhúng mốc giây Beat & động tác bắt nhịp vào `veoVideoPrompt`) |

---

## Chi Tiết Từng Hạng Mục

### 1. Bước 01 · Form Phối đồ & Link Affiliate (`01 · Product Spec`)
- **Hiện tượng:** Khi tự động điền 6 món phối đồ cùng lúc, một số ô `Link Affiliate` và `English prompt lock` không kích hoạt sự kiện `onChange` của React, dẫn đến DB chỉ lưu 1 link (`Quần / Váy`), `Giày dép` giữ prompt cũ và `Kính râm` bị trống prompt.
- **Cách khắc phục:** Nhập trực tiếp từng ô, bấm lưu (`PATCH /api/products/2/analyze` → `200 OK`) và tải lại trang để kiểm tra xác nhận đủ 6 món + 6 link TikTok Shop VN.

### 2. Bước 02 · Lỗi đồng bộ Concept × Viral Playbook (`StudioClient.tsx`)
- **Nguyên nhân gốc:**
  1. `applyRecommendedConcept` trước đó chỉ tìm Playbook đầu tiên khớp `pb.defaultFormat === rec.format`, nên mọi concept `fashion_try_on` (kể cả `cafe` / `street`) đều bị gán vào `multi_ootd` (`1 Item Phối Nhiều OOTD`).
  2. `applyViralPlaybook` gọi `setFormat(pb.defaultFormat)`, ghi đè `format` của Concept đã chọn ở Khu vực 1 làm mất highlight `Đang chọn`.
- **Đã sửa (`2e857f8`):**
  - Thêm `pickMatchingPlaybook(rec)` ưu tiên khớp theo `category` + `scenario` + `format` (VD: `cafe`/`street` không phải `product_review` → `street_visual_vibe`).
  - Xóa `setFormat(pb.defaultFormat)` khỏi `applyViralPlaybook` để chọn Playbook không bao giờ làm mất Concept ở Khu vực 1.

### 3. Bước 02 · Rà soát nội dung Brief #2 (`Quality Gate: 100/100`)
- **Điểm đạt chuẩn:** Bố cục 3 cảnh (`Medium-full` → `Self-zoom cận chất` → `Full-body khoe cả set`), khóa chuẩn `silent_broll` (0% thoại), đồng bộ nhịp Music-First (`ref-31 · 120 BPM · Drop 3.4s`) và ASMR `Quán Cafe & Đá`.
- **Điểm lệch cần lưu ý cho Agent 03 (`creative-director.ts`):**
  - **Lệch chi tiết đồ phối giữa các cảnh:** `imagePrompt` Cảnh 1 tự đổi màu túi từ nâu sang kem (`"cream baguette shoulder bag"`), trong khi Cảnh 3 dùng `"dark brown shoulder bag"`. Cần đảm bảo Agent 03 bám chặt `stylingItems[].englishVisualLock` xuyên suốt mọi cảnh.
  - **`microActions` chỉ đọc trên UI:** Cảnh 3 bị lỗi chính tả `"quạt túi kẹp nách"` nhưng UI hiện không cho sửa `microActions`. Dù `microActions` không đưa vào prompt Veo 3 hay text overlay video, có thể cân nhắc cho chỉnh sửa hoặc rút gọn hiển thị ở bản polish sau.

### 4. Bước 03 · Tạo Master Try-on không khớp đồ phối đi kèm
- **Hiện tượng:** Khi tạo ảnh Master Try-on (ngoài sản phẩm chính là áo khoác kaki nâu), các trang phục và phụ kiện phối kèm (áo trong, quần jeans nâu, giày thể thao, túi kẹp nách, kính râm, khuyên tai) chưa khớp đúng với set đồ đã cấu hình ở Bước 01.
- **Trạng thái:** Cần kiểm tra lại nguyên nhân (thiếu ảnh ref đồ phối / cách truyền `stylingItems` vào prompt hoặc ảnh tham chiếu khi tạo Try-on) để xử lý triệt để.

### 5. Bước 03 · Ảnh góc quay Cảnh 1 giống hệt ảnh Master Try-on
- **Hiện tượng:** Dùng nút Copy Prompt góc quay Cảnh 1 dán sang Flow/Gemini thì ra ảnh gần như y hệt Master Try-on.
- **Nguyên nhân gốc:**
  - `StudioClient.tsx` (hàm copy `anglePrompt`) chỉ lấy `scene.imagePrompt` mà không chèn `actionDescription`, `expressionAndGaze`, và không có câu lệnh bắt buộc đổi góc máy/tư thế khác với ảnh Master Try-on.
  - `scene.imagePrompt` do Agent 03 sinh ra cho Cảnh 1 chỉ lặp lại mô tả trang phục & quán cafe, thiếu mô tả **tư thế mới + góc máy mới** (VD: góc nghiêng 3/4 từ đùi lên, tay chạm gọng kính, mắt nhìn lơ đãng).
- **Hướng xử lý:** Bổ sung chỉ dẫn bắt buộc đổi góc máy/tư thế (`MUST use a DIFFERENT pose, camera framing, and candid expression from Master Try-on`) vào cả `StudioClient.tsx` và prompt Agent 03 (`creative-director.ts`).

### 6. Bước 03 · Lỗi nhảy background khi tạo ảnh từng cảnh trên Flow
- **Hiện tượng:** Một số ảnh cảnh tạo trên Flow bị thay đổi không gian/bàn ghế/tường so với ảnh Master Try-on.
- **Nguyên nhân gốc:**
  - Nút Copy Prompt góc quay trong [StudioClient.tsx](file:///c:/Users/thunth/Desktop/AI-Agent/src/components/StudioClient.tsx#L3660-L3661) chỉ có 1 dòng ngắn `- Keep identical room background and natural daylight.`, không ép giữ nguyên kiến trúc phòng, màu tường, sàn, nội thất và hướng nắng từ Master Try-on.
  - Bối cảnh ngoài nhà (như `Đi cà phê`) không có ảnh nền khóa riêng nếu người dùng không tự upload ở Bước 02, nên khi đổi góc máy Flow dễ tự vẽ góc quán khác.
- **Hướng xử lý:** Nâng cấp `anglePrompt` với `BACKGROUND LOCK (CRITICAL)` ép giữ 100% nội thất/tường/sàn/ánh sáng từ Master Try-on (và nhắc đính kèm ảnh nền khóa nếu có).

### 7. Bước 04 · Thiếu hướng dẫn đính kèm ảnh khi Copy Prompt Pro
- **Hiện tượng:** Bước 04 chỉ hiện nút `Copy Prompt Pro` và `Upload MP4 Pro`, không có hướng dẫn cần chọn ảnh nào để ghép cùng prompt tạo video trên Flow.
- **Hướng xử lý:** Bổ sung dòng hướng dẫn ngắn ngay dưới cụm nút thao tác từng cảnh: chọn chế độ **Frames to Video (First Frame)** trên Flow và đính kèm **chính ảnh keyframe của Cảnh đó** (không cần đính kèm lại ảnh KOC/sản phẩm gốc).

### 8. Bước 04 · Tối ưu tốc độ dựng video cuối (`ffmpeg-pipeline.ts`)
- **Hiện tượng:** Dựng 3 clip thành video MP4 hoàn chỉnh chạy lâu do FFmpeg.wasm đơn luồng phải encode video qua 2–3 vòng liên tiếp (từng cảnh + `xfade` + trộn BGM/SFX).
- **Hướng xử lý:**
  - Dùng `-c:v copy` ở bước trộn âm thanh cuối khi chuyển cảnh là `Cut` (`concat`), tránh encode lại hình ảnh thêm 1 lần.
  - Gộp bước `xfade` và trộn âm thanh BGM/SFX thành 1 pass duy nhất khi có chuyển cảnh.
  - Gợi ý mặc định `720p` khi test nháp nhanh (nhanh hơn ~2–2.5× so với `1080p`).

### 9. Bước 02 & 03 · Video Candid Cafe đơn điệu, thiếu action & Text Overlay che mặt (#11, #12)
- **Đánh giá trực tiếp từ video thành phẩm (`campaign2_final.mp4`):**
  - *Điểm tốt:* Ngoại hình KOC Xu, set đồ phối nâu–kem (áo khoác kaki, quần jeans, túi, kính Y2K, giày đế kếp) và màu quán cafe rất đồng bộ, thật.
  - *Điểm chưa đạt:* Dù Playbook ghi *"chỉnh kính/vén tóc/tương tác cafe, ngoái cười chốt"*, video thực tế chỉ toàn dáng **đứng quay nghiêng / cận sờ cúc áo / đứng xoay 45° vẫy tay** — thiếu hẳn cảnh ngồi ghế vắt chân, tương tác cốc cafe, bước đi rồi ngoái đầu lại cười.
  - *Nguyên nhân:* `directorBlueprint` của `street_visual_vibe` chưa chia rõ cảnh ngồi bàn cafe / cảnh quay lưng ngoái đầu; đồng thời ảnh keyframe Bước 03 đều chụp dáng đứng thẳng nên Veo 3 (`Frames to Video`) bị bó vào tư thế đứng.
  - *Lỗi Text Overlay:* Chữ ở vị trí `top` (`00:00` & `00:15`) đè trực tiếp lên mặt và mắt kính KOC Xu. Cần dịch xuống vùng an toàn (mép trên sát 6–8% hoặc vùng dưới 68–74%).

### 10. Kiểm tra toàn hệ thống: Các vị trí bị mất data / reset về default khi mở lại campaign (#13)
Đã rà soát toàn bộ 5 bước trên [StudioClient.tsx](file:///c:/Users/thunth/Desktop/AI-Agent/src/components/StudioClient.tsx), [AudioDirectorStudio.tsx](file:///c:/Users/thunth/Desktop/AI-Agent/src/components/AudioDirectorStudio.tsx) và [VisualEditorStudio.tsx](file:///c:/Users/thunth/Desktop/AI-Agent/src/components/VisualEditorStudio.tsx), phát hiện **4 nhóm bị mất hoặc reset trạng thái** khi F5 / mở lại campaign:

1. **Bước 02 · Khu vực 1 & Khu vực 2 (bị ghi đè bởi `topRec` mặc định):**
   - `useEffect([data?.product])` luôn ghi đè `format`, `scenario`, `creativeStyleId` bằng `recommendedConcepts[0]` mà không kiểm tra `activeBrief` đã tồn tại hay chưa.
   - `useEffect([activeBrief])` mới chỉ nạp `editBrief`, **chưa nạp ngược** `format`, `scenario`, `creativeStyleId`, `makeupPresetId`, `hairPresetId`, `deliveryMode`, `asmrPreset`, `backgroundImageUrl`, `backgroundLabel`, `bgmTrackUrl`, `audioBeatMap` từ `activeBrief` vào state hiển thị của Bước 02.
   - `playbookId` và `sceneCount` hiện chưa có cột lưu trong `video_briefs`.
2. **Bước 02 · Ô `Ghi chú thêm cho Creative Director` (`customNotes`):**
   - Hiện chỉ là state tạm (`useState("")`), không lưu vào `video_briefs` nên mở lại campaign không xem lại được ghi chú đã nhập khi tạo Brief.
3. **Bước 04 · Agent 06A (`AudioDirectorStudio.tsx`) — Mất cấu hình trộn âm thanh:**
   - Các tùy chọn `bgmVolume`, `enableDucking`, `enableAutoSfx`, `sfxType`, `enableTrimSilence`, `keepNativeAudio`, `voiceoverVolume`, `bgmTrimStartSec` chỉ lưu bằng `useState` trên trình duyệt, chưa lưu xuống DB nên mở lại campaign bị reset về mặc định.
4. **Bước 04 · Agent 06B (`VisualEditorStudio.tsx`) — Mất cấu hình dựng hình:**
   - Toàn bộ thông số chỉnh sửa video (`ordered` thứ tự cảnh, `trimStartSec`, `trimDurationSec`, `speed`, `textTimingMode`, `textPreset`, `textPosition`, `enableWatermark`, `watermarkText`, `enableLookBadge`, `enableAutoCaption`, `transitionMode`, `exportQuality`, `colorPreset`, `enableSplitScreen`, `enablePip`) đều dùng `useState` tạm, mở lại campaign là quay về mặc định Smart Preset.

- **Hướng xử lý tổng thể:** Bổ sung `playbookId`, `sceneCount`, `customNotes` vào `video_briefs` + thêm cột JSONB `autoEditConfig` vào `video_assets` (hoặc `video_briefs`) và hydrate đầy đủ toàn bộ state khi mở `/studio/[id]`.

### 11. Bước 02 · Cho phép chỉnh tay thông số Storyboard & Tạo lại Prompt Ảnh/Video (#14)
- **Nhu cầu:** Hiện `Góc`, `Camera`, `Hành động KOC`, `Biểu cảm & Ánh mắt`, `Micro-actions`, `Điểm sản phẩm nhấn mạnh` đang do Agent 03 sinh 1 lần cùng lúc với `imagePrompt` và `veoVideoPrompt`, chưa cho chỉnh tay trên UI để tự động tái tạo prompt.
- **Hướng xử lý:** Mở quyền chỉnh sửa trực tiếp các trường thông số cảnh trên UI và thêm nút **"Tạo lại Prompt Ảnh & Veo 3 từ thông số cảnh"** (gọi nhẹ Agent 03/API re-compile lại 2 prompt theo đúng dữ liệu người dùng vừa sửa).

### 12. Bước 03 · AI QA Score cần giải thích lý do chi tiết dưới từng tiêu chí (#15)
- **Nhu cầu:** Hiện `TryOnQaReport` chỉ gom lỗi chung vào một mảng `issues[]`, chưa giải thích cụ thể dưới từng tiêu chí (`KOC Identity`, `Pattern & Print`, `Silhouette & Cut`, `Color Accuracy`) tại sao chưa đạt 100%.
- **Hướng xử lý:** Mở rộng schema Agent 04b để trả về **lý do cụ thể cho từng tiêu chí** (nếu `< 100%`) + gợi ý đoạn prompt sửa lỗi tương ứng, giúp người dùng copy ghép vào prompt tạo lại Try-on đạt độ khớp > 95%.

### 13. Bước 04 · Đồng bộ thời lượng clip (4s / 8s) & Nhạc/Beat điều phối động tác (#16, #17)
- **Thời lượng từng phân cảnh:** Ở Bước 04 (cạnh `Copy Prompt Pro` và gợi ý ảnh First Frame), hiển thị rõ thời lượng dự kiến của từng cảnh (VD: **4s** hoặc **8s** khớp với tùy chọn trên Veo 3) dựa trên nhịp nhạc và độ dài động tác.
- **Vai trò của Phân tích âm thanh (`Agent 06A`):** Hiện Agent 06A chạy **trước** bước viết kịch bản, nhưng `audioBeatMap` (`bpm`, `beatDropSec`, `energyCurve`) mới chỉ dùng để gợi ý thời điểm chuyển cảnh chứ chưa biến thành **kịch bản nhịp điệu động tác** cho Veo 3 (lúc beat trầm → động tác chậm, giữ dáng; đúng giây `beatDropSec` / đoạn beat nhanh → đổi tư thế, xoay người, bước chân bắt beat) — khiến các prompt của Campaign #2 còn đơn điệu, thiếu biến tấu theo nhạc.

