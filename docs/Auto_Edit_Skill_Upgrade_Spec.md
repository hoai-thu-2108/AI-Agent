# Đề Xuất Nâng Cấp Skill Auto-Edit Video (Skill 06 & `VideoStitcher.tsx`)

- **Ngày tạo:** 06/12/2026
- **Mục tiêu:** Nâng cấp chất lượng hậu kỳ video của **Auto-Edit Studio** từ mức *"ghép sạch, giữ đúng tiếng gốc Veo 3 & ASMR"* lên mức **xịn xò, có nhịp điệu và hút mắt tương đương 34 video KOC tham chiếu** trong [KOC_24_Refs_Creative_Knowledge_Base.md](./refs/KOC_24_Refs_Creative_Knowledge_Base.md).
- **Nguyên tắc kỹ thuật:**
  - **0 token AI:** 100% xử lý phía client bằng `FFmpeg.wasm` (`@ffmpeg/core@0.12.6` single-threaded UMD, dùng chung 1 singleton để không nhân đôi RAM) + `Web Audio API` + `HTML5 Canvas`.
  - **An toàn bộ nhớ trình duyệt:** Luôn dọn sạch file tạm trong virtual FS (`finally { deleteFile }`), không làm chậm hoặc crash tab khi xuất 1080p; với video dài 5–6 cảnh ưu tiên `cut` (concat) hoặc gợi ý `720p` nếu dùng `xfade`.
  - **Tương thích 3 chế độ thể hiện:** Hoạt động mượt với cả `veo_talking_head` (giữ tiếng gốc Xu), `voiceover_broll` (Edge TTS) và `visual_music_only` (nhạc nền + text hook).

---

## Kiến Trúc Tách Thành 2 Agent Hậu Kỳ Độc Lập (Chống Phình UI & Code)

Thay vì nhồi toàn bộ 8 tính năng vào 1 file `VideoStitcher.tsx` khổng lồ (~1.700+ dòng), Auto-Edit Studio được tách thành **2 file `.tsx` đóng vai 2 Agent hậu kỳ chuyên biệt (0 token AI)**, kết nối qua 1 gói dữ liệu chuẩn `AudioMasterConfig` và dùng chung 3 engine thuần client trong `src/lib/video/`:

```mermaid
flowchart LR
    S2["Bước 02: Music-First (nhúng gọn Agent 06A)"] -->|audioBeatMap| A3["Agent 03: Creative Director"]
    A3 -->|Video Brief + Scenes| S4["Bước 04: VideoStitcher.tsx (Vỏ nối ~60 dòng)"]
    S4 --> A6A["Agent 06A: AudioDirectorStudio.tsx\n(Âm thanh, Kho Nhạc R2, Beat-Drop, SFX, Ducking)"]
    A6A -->|AudioMasterConfig| A6B["Agent 06B: VisualEditorStudio.tsx\n(Timeline, Text 2 lớp, Caption, Màu, Split/PiP, Render MP4)"]
    S6["Skill 06: auto-edit-pacing.skill.ts\n(1-Click Smart Preset)"] --> A6A
    S6 --> A6B
    ENG["Shared Client Engines (src/lib/video/)\ncanvas-overlays · audio-analyzer · ffmpeg-pipeline (singleton)"] -.-> A6A
    ENG -.-> A6B
```

### 1. Agent 06A — `src/components/AudioDirectorStudio.tsx` *(Đạo diễn Âm thanh & Nhịp Beat · 0 token)*
- **Vai trò cốt lõi:** Quản lý 100% lớp âm thanh, nguồn nhạc trending, phân tích nhịp điệu và chuẩn hóa đầu vào audio cho cả **Bước 02 (Music-First)** lẫn **Bước 04 (Auto-Edit)**.
- **Nhiệm vụ chi tiết:**
  1. **Kho Nhạc Trending R2 (`bgm_tracks` trên Neon DB):** Lưu, gắn tag phong cách (*Beat-Drop OOTD*, *Ballad Xoay Váy*, *R&B Street*, *Lo-fi Cafe*), chọn lại bằng 1 click và xóa gọn file R2.
  2. **Tách audio & Phân tích nhịp Beat (`Web Audio API` < 1s):** Upload `.mp3`/`.m4a` hoặc kéo thả `.mp4` TikTok mẫu → đo BPM, tự bắt điểm **Beat-Drop**, vẽ waveform mini cho phép người dùng **kéo chỉnh tay vạch Beat-Drop ±0.1s** → xuất JSON `audioBeatMap`.
  3. **Quản lý Giọng nói KOC:** Điều khiển công tắc **Giữ tiếng gốc Veo 3** (khóa tốc độ `1.0x` cho cảnh nói) vs **Edge TTS** vs upload file thu âm rời.
  4. **Auto SFX & Dynamic Audio Ducking:** Chọn 4 tiếng SFX trong `public/sfx/` (`shutter`, `whoosh`, `ting`, `pop`), bật/tắt **Dynamic Ducking** (BGM tự hạ `10–12%` ở cảnh nói và nâng `35–45%` ở cảnh B-roll bằng `volume` expression nhẹ máy) và bật/tắt **Cắt khoảng lặng đầu thông minh** (đo bằng Web Audio, khóa giữ nguyên `0.8s` cuối).
  5. **Cắt điệp khúc 8s / 15s (Mục 8):** Cắt nhanh đoạn điệp khúc MP3 để phục vụ luồng Audio-Driven Lip-Sync ngoài khi cần.
- **Đầu ra bàn giao (`AudioMasterConfig`):** `{ musicFile, bgmTrackUrl, bgmVolumePct, audioBeatMap, keepNativeAudio, voiceoverAudioUrl, autoSfxMode, enableDynamicDucking, trimLeadingSilence }`.

### 2. Agent 06B — `src/components/VisualEditorStudio.tsx` *(Đạo diễn Dựng Hình & Xuất MP4 · 0 token)*
- **Vai trò cốt lõi:** Quản lý 100% lớp thị giác, timeline cắt cảnh, chữ/phụ đề, màu sắc, bố cục đặc biệt và thực thi render MP4 9:16 cuối cùng.
- **Nhiệm vụ chi tiết:**
  1. **1-Click Smart Preset (Skill 06):** Đồng bộ trọn bộ Text Timing, Watermark, Look Badge, Transition, Auto SFX và Ducking theo `deliveryMode` & `format` của Brief.
  2. **Timeline & Auto-Trim theo `audioBeatMap`:** Tự điền mốc `trimDurationSec` khớp đúng cú Beat-Drop nhận từ Agent 06A; cho phép đổi thứ tự, trim, chỉnh tốc độ từng cảnh.
  3. **Text Timing + 2 Lớp Text + Auto-Caption:** Chọn `Hiện 3.5s đầu` / `Cả cảnh` / `Ẩn`, bật **Watermark giỏ hàng** (`Xu 1m67 Phối Đồ ↓`), **Nhãn `OOTD LOOK 1..4`**, và **Auto-Caption 3 nhịp ngắn/cảnh** (`enable='between'`).
  4. **Chuyển cảnh & Khung thu gọn Nâng cao:** Thêm **Flash Vàng Cam (Warm Light Leak)**; gom **4 preset Color Matching**, **Split-Screen 50/50 (`hstack`)** và **PiP ảnh sản phẩm góc trên trái** vào khu vực thu gọn để giao diện mặc định luôn thoáng.
  5. **Render & Cloud Export:** Nhận `AudioMasterConfig` từ Agent 06A → gọi `ffmpeg-pipeline.ts` (luôn check `exitCode !== 0`, `amix normalize=0`, `anullsrc` fallback) xuất MP4 1080p/720p và lưu R2.

### 3. Vỏ Nối & Shared Client Engines
- `src/components/VideoStitcher.tsx` *(~60 dòng)*: Giữ nguyên props interface để `StudioClient.tsx` gọi không vỡ tương thích; giữ state `AudioMasterConfig` chung và đặt `AudioDirectorStudio` + `VisualEditorStudio` gọn gàng.
- `src/lib/video/canvas-overlays.ts`: Vẽ PNG Text Hook, Auto-Caption, Watermark + Look Badge (gộp lớp tĩnh để tối đa 2 input overlay), PiP.
- `src/lib/video/audio-analyzer.ts`: Web Audio API đo khoảng lặng đầu (`detectLeadingSilenceSec`), phân tích Beat-Drop (`analyzeAudioBeatMap`) và dữ liệu waveform.
- `src/lib/video/ffmpeg-pipeline.ts`: Singleton `FFmpeg.wasm` + toàn bộ filter graph dựng video, mix audio (`normalize=0`, `volume` expression ducking) và cắt điệp khúc MP3.

---

## ĐỢT 1 (P0 — Ưu Tiên Cao Nhất · Nhẹ Máy, Lên Chất Rõ Rệt Ngay)

### 1. Text Timing + Bố Cục 2 Lớp Text Độc Lập
*Nguồn tham chiếu: `ref-02, 03, 05, 14, 16, 17`*

- **Vấn đề hiện tại:** Text overlay đứng im suốt cả cảnh 8s tại 1 vị trí cố định, dễ che dáng váy/áo và tạo cảm giác "dán ảnh tĩnh".
- **Yêu cầu nâng cấp:**
  1. **Tự động ẩn Text Hook sau 3.0–3.5 giây đầu** (dùng `overlay=...:enable='between(t,0,3.5)'` trong FFmpeg) để 4.5–5 giây sau khung hình sạch 100% tập trung vào sản phẩm (đúng như `ref-03, 05, 16`). Cho phép chọn nhanh: `Hiện 3.5s đầu` / `Hiện cả cảnh` / `Ẩn`.
  2. **Hỗ trợ lớp Text thứ 2 độc lập:**
     - **Nhãn Look cố định mép trái ngang hông:** VD `OOTD` (đậm) + `LOOK 1..4` (mảnh) cho format Multi-OOTD / Transformation (`ref-02, 14, 17`).
     - **Watermark chữ ký trỏ giỏ hàng góc dưới trái:** VD `Xu 1m67 Phối Đồ ↓` (màu trắng mờ ~65%, đặt ngay phía trên vùng nút giỏ hàng TikTok Shop — học từ `Tủ đồ của Bun ↓` ở `ref-16`, tăng CTR giỏ hàng cực khéo).
  3. **Hiệu ứng vào chữ mượt:** Fade-in nhẹ `0.25s` khi xuất hiện text thay vì hiện cứng.

### 2. Thư Viện SFX Điểm Nhấn & Chuyển Cảnh (`public/sfx/`)
*Nguồn tham chiếu: `ref-35, 36`*

- **Vấn đề hiện tại:** Chỉ có track BGM nền, thiếu âm thanh chuyển cảnh và âm thanh nhấn USP nên cảm giác dựng còn hơi phẳng.
- **Yêu cầu nâng cấp:**
  1. Đóng gói sẵn 4 file SFX nhẹ (< 200 KB tổng) trong `public/sfx/`:
     - `shutter.mp3` — tiếng bấm máy ảnh khi đổi mẫu / chuyển cảnh (`ref-36`).
     - `whoosh.mp3` — tiếng lướt chuyển cảnh mượt.
     - `ting.mp3` / `pop.mp3` — tiếng nhấn khi hiện Text Hook hoặc điểm mạnh sản phẩm (`ref-36`).
  2. Công tắc bật/tắt **Auto SFX chuyển cảnh** (tự động đặt đúng mốc điểm cut giữa các cảnh với âm lượng vừa phải, không lấn giọng nói).
  3. Bổ sung chuyển cảnh **Flash Vàng Cam (Warm Light Leak)** bên cạnh Flash trắng (`ref-36` giây 00:06).

### 3. Dynamic Audio Ducking & Cắt Khoảng Lặng Chết
*Nguồn tham chiếu: `ref-05, 30, 36`*

- **Vấn đề hiện tại:** Nhạc nền BGM chạy phẳng 1 mức âm lượng cố định suốt video; khoảng lặng thừa đầu clip Veo 3 làm chậm nhịp vào Hook.
- **Yêu cầu nâng cấp:**
  1. **Dynamic Audio Ducking (BGM tự biết "thở"):** Khi đang ở cảnh có giọng nói (`veo_lip_sync` hoặc đoạn đang đọc Edge TTS), BGM tự hạ xuống **10–12%**; khi chuyển sang cảnh B-roll im môi (`silent_broll`), BGM tự nâng lên **35–45%** *(triển khai bằng biểu thức `volume='if(between(t,...),0.12,0.38)':eval=frame` siêu nhẹ thay cho `sidechaincompress` để tối ưu single-threaded WASM và chính xác 100% theo mốc cảnh)*.
  2. **Tự cắt khoảng lặng thừa ở đầu clip (`0.0–0.4s`):** Dùng Web Audio API đo điểm bắt đầu sóng âm thật (`firstSpeechSec`) rồi chỉ cắt phần im lặng thực sự (`max(0, firstSpeechSec - 0.12)`, tối đa `0.4s`) để không mất âm tiết đầu, và **tuyệt đối giữ nguyên 0.6–0.8s cuối** của cảnh Talking-Head để không cắt mất nụ cười kết câu của Xu.

---

## ĐỢT 2 (P1 — Chuẩn CapCut Pro / Performance Ads)

### 4. Luồng "Music-First": Kho Nhạc Trending R2 + Phân Tích Nhịp Beat (Bước 02 → Agent 03 → Auto-Edit)
*Nguồn tham chiếu: `ref-02, 03, 09, 11, 14, 17, 29, 31.mp3`*

- **Vấn đề hiện tại:** Người dùng chỉ upload nhạc nền MP3 ở tận cuối **Bước 04 (Auto-Edit)**, sau khi kịch bản và clip Veo 3 đã tạo xong — nên Agent 03 không hề biết bài nhạc nhanh/chậm thế nào hay điểm **Beat-Drop** nằm ở giây nào để biên đạo động tác cho khớp.
- **Giải pháp tổng thể (3 tầng, 0 token phân tích nhạc):**
  1. **Nguồn nhạc đầu vào siêu tiện (ngay tại Bước 02 khi chọn chế độ `Visual + Nhạc nền`):**
     - **Upload trực tiếp `.mp3` / `.m4a` hoặc kéo thả thẳng file `.mp4` video TikTok mẫu** → trình duyệt tự tách audio ra trong 1 giây bằng Web Audio / FFmpeg.wasm.
     - **Kho Nhạc Trending cá nhân trên R2:** Lưu sẵn 15–20 đoạn nhạc nền hay dùng (gắn tag phong cách: *Beat-Drop OOTD*, *Ballad Xoay Váy*, *R&B Street*, *Lo-fi Cafe*) để chọn lại bằng 1 click cho mọi chiến dịch sau. *(Không ép Vercel server tự cào link TikTok vì dễ bị chặn IP; khi có danh sách link mới thì tách audio ở local rồi nạp vào Kho R2.)*
  2. **Tầng 1 — Web Audio API phân tích sóng âm trên trình duyệt (< 1s, 0 token):**
     - Tự đo **BPM** (nhanh / vừa / chậm), phát hiện **điểm Beat-Drop mạnh nhất**, phân đoạn năng lượng (*Intro build-up → Drop cao trào → Outro*) và xuất JSON **`Audio Beat Map`** siêu gọn:
       ```json
       {
         "bpm": 124,
         "energyCurve": "slow_build_then_drop",
         "introEndSec": 4.2,
         "beatDropSec": 4.2,
         "recommendedCutsSec": [4.2, 6.2, 8.2, 10.2, 14.0]
       }
       ```
  3. **Tầng 2 — Truyền `Audio Beat Map` vào Agent 03 (`Creative Director`) ở Bước 02:**
     - Agent 03 tự biên đạo năng lượng & thời lượng từng cảnh khớp đúng cấu trúc nhạc:
       - *Cảnh Intro build-up (`0 → 4.2s`):* Động tác chậm/nhún nhẹ, chỉ tay vào Text Hook, tạo động tác chuyển cảnh cuối đoạn chờ drop.
       - *Cảnh ngay cú Beat-Drop (`4.2s` trở đi):* Động tác mở bùng năng lượng (biến hình lên đồ, bước tiến tới cam, xoay bung tà váy) ngay giây `0.0` của clip Veo 3.
  4. **Tầng 3 — Tự động đồng bộ sang Bước 04 (`VideoStitcher`):**
     - File nhạc nền + các mốc cắt `trimDurationSec` khớp đúng điểm Beat-Drop (`4.2s`, `2.0s`, `2.0s`...) được tự động điền sẵn — bấm 1 nút Xuất Video là khớp nhịp drop 90–95% như `ref-02, 03, 14, 17, 29`.
- **Ghi chú kỹ thuật thực tế:** Veo 3 không nghe được file MP3 khi render nên độ khớp beat tập trung vào **đúng mốc chuyển cảnh Beat-Drop & mức năng lượng chuyển động của từng phân cảnh**, không ép khớp từng cú lắc cổ tay lẻ 0.1s.

### 5. Phụ Đề Chạy Theo 2–3 Nhịp Ngắn / Cảnh (CapCut-Style Auto-Caption)
*Nguồn tham chiếu: `ref-05, 30, 36`*

- Với cảnh có lời thoại (18–24 từ), tự động tách câu thành **3 cụm ngắn (6–8 chữ/cụm)** theo dấu phẩy/mệnh đề, xuất 3 file PNG trong suốt nối tiếp nhau (`0–2.5s → 2.5–5.2s → 5.2–7.5s`) thay vì 1 khối chữ đứng yên 8 giây.

### 6. Color Matching & Độ Nét Vi Mô Nhẹ
*Nguồn tham chiếu: chống lệch sáng/màu từ `ref-11, 13`*

- Bổ sung 4 preset bộ lọc màu nhẹ bằng FFmpeg (`eq`, `colorbalance`, `unsharp` cường độ thấp) để đồng nhất độ sáng giữa các clip Veo 3 mà **không làm sai màu vải sản phẩm**:
  - `Raw (Nguyên bản 100%)`
  - `Clean Seoul Daylight` (sáng trong nhẹ)
  - `Warm Cafe Film` (ấm nhẹ tông gỗ cafe)
  - `Crisp Fabric Detail` (tăng nét vi mô cho ren/vải/giày)

### 7. Bố Cục Đặc Biệt: Split-Screen 50/50 & PiP Ảnh Sản Phẩm
*Nguồn tham chiếu: `ref-09, 30, 34`*

- **Split-Screen 50/50 (`hstack`):** Cho phép ghép 2 clip song song so sánh 2 hoàn cảnh (`ĐI HỌC` vs `ĐI CHƠI` như `ref-09`) hoặc Before/After.
- **PiP góc trên trái (Picture-in-Picture):** Cho phép ghim 1 ảnh sản phẩm gốc / thẻ chấm điểm anti-hype (`9,25/10`) góc trên trái trong 3–4 giây đầu như `ref-30`.

### 8. Tùy Chọn (Không Bắt Buộc): Hát Nhép Nhạc Trending (Audio-Driven Lip-Sync Sau Veo 3)
*Nguồn tham chiếu: `ref-21` (chuẩn thật) vs `ref-10, 11` (mẫu lỗi lệch miệng AI)*

- **Quy tắc kỹ thuật (BẮT BUỘC):** **KHÔNG ép Veo 3 tự hát nhép theo lời nhạc trích xuất** để ghép với file MP3 gốc — vì Veo 3 không nghe được đúng BPM, thời điểm vào câu và độ ngân nốt của ca sĩ gốc nên sẽ bị lệch pha `0.3–1.5s`, gây lộ lỗi AI. *(28/34 video refs dùng nhạc trending không hề hát nhép mà vẫn cực cuốn nhờ Beat-Drop + cười mỉm tự nhiên.)*
- **Luồng tùy chọn khi cần hát nhép khớp 100% (chạy SAU Veo 3, không thay thế Veo 3):**
  1. Thêm công cụ cắt đúng đoạn điệp khúc **8s / 15s** từ file MP3 nhạc trending.
  2. Veo 3 vẫn sinh clip thời trang toàn thân/xoay dáng **im môi** (giữ 90% chất lượng chuyển động & vải vóc).
  3. Đưa clip Veo 3 + đoạn điệp khúc 8s qua công cụ **Audio-Driven Lip-Sync** (như *Kling Lip-Sync / Sync.so / LatentSync* — thao tác thủ công hoặc tích hợp API về sau) chỉ vẽ lại vùng miệng khớp 100% ca sĩ gốc → upload lại vào Auto-Edit ghép nhạc.

---

## Trạng Thái Đánh Giá Kỹ Thuật (Đã Chốt — 06/12/2026)

Toàn bộ 5 điểm kỹ thuật đã được Agent chính thẩm định và chốt phương án triển khai **trọn bộ cả 2 đợt (Mục 1 → Mục 8)** theo kiến trúc **2 Agent hậu kỳ (`AudioDirectorStudio.tsx` + `VisualEditorStudio.tsx`)**:
1. **`@ffmpeg/core@0.12.6` UMD:** Đã xác nhận khả thi 100%; dùng `volume` expression cho Ducking, bắt buộc `normalize=0` cho `amix` SFX, gộp lớp tĩnh Watermark/Look để tối đa 2 overlay PNG, và dùng Web Audio đo khoảng lặng thật trước khi trim.
2. **Hiệu năng & RAM 1080p:** Đợt 1 chỉ tăng ~5–10s render và < 30 MB RAM; video dài 5–6 cảnh mặc định `cut` (concat) hoặc gợi ý `720p` nếu bật `xfade`.
3. **Kho Nhạc R2 (`bgm_tracks`):** Lưu metadata bằng bảng `bgm_tracks` trên Neon Postgres + thanh waveform kéo chỉnh tay Beat-Drop ±0.1s.
4. **Skill 06 (`auto-edit-pacing.skill.ts`):** Mở rộng thêm `textTimingMode`, `enableWatermark`, `enableLookBadge`, `autoSfxMode`, `enableDynamicDucking` để 1 click "Áp dụng Smart Preset" đồng bộ cả Agent 06A & Agent 06B.
5. **Chống phình UI:** Tách bạch `AudioDirectorStudio.tsx` (Agent 06A) và `VisualEditorStudio.tsx` (Agent 06B) + 3 engine trong `src/lib/video/`, sẵn sàng bước vào `/plan` và triển khai.

