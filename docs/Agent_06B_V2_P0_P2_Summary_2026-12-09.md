# Agent 06B V2 — Báo cáo Tổng kết Nghiệm thu P0 → P2

- **Ngày chốt:** 2026-12-09
- **Phạm vi:** P0 (Engine Foundation), P1 (P1.1–P1.7), P2 (P2.1–P2.4) trên `@ffmpeg/core@0.12.6` (FFmpeg 5.1.4 WASM single-thread) + Chrome Desktop (`/studio/1`).
- **Trạng thái Git & Infra:** Giữ 100% ở **local** (chưa `git add`, `commit`, `push` hay deploy; 0 AI API call mới; 0 R2 upload tự động; 0 npm dependency mới).
- **Trạng thái Build cuối cùng:** `npx.cmd tsc --noEmit` (exit `0`) · `npm.cmd run build` (exit `0`, `23/23` trang).
- **Hồi quy luồng xuất 9:16 mặc định sau P2.4 (Chrome `/studio/1`, toàn bộ P2.4 OFF):** **PASS** — [p24_chrome_default_9x16_regression.mp4](file:///C:/Users/thunth/.gemini/antigravity/brain/beacba1f-5b1e-4205-8330-7376451c143d/scratch/p24_chrome_default_9x16_regression.mp4) (`720×1280`, `24 fps`, `22,96s`, `14,78 MB`, `aac 44,1kHz stereo`, `max_volume -5,5 dB`, `mean -21,0 dB`, 0 lỗi console, 0 R2 PUT) · Ảnh đối chiếu 3 cảnh + caption: [sheet_p24_default_9x16.png](file:///C:/Users/thunth/.gemini/antigravity/brain/beacba1f-5b1e-4205-8330-7376451c143d/scratch/sheet_p24_default_9x16.png).

---

## 1. Trạng thái từng nhóm P0 – P2 & Bằng chứng chính

| Nhóm | Mã hạng mục | Trạng thái (Desktop + WASM) | Bằng chứng chính (Báo cáo / MP4 / Ảnh) |
|---|---|---|---|
| **P0 — Engine Foundation** | Render Queue, Capability Manifest, Time Mapper, Effect Registry, Atomic Revision `409`, `QC09`, `REN06–07` | **PASS** (checkpoint local `72d3ce5`) | `ffmpeg-queue.ts`, `capability-manifest.ts`, `timeline-mapper.ts`, `effect-registry.ts`, `video-qc.ts` |
| **P1.1–P1.2 — Camera, Time & Transitions** | `CAM01–05`, `CAM07–09`, `CAM12`, `TIME01–03` (Desktop), `TIME05–06`, `TR01–03`, `AUD12` (Dual-Gate `-35 dBFS Peak` / `-40 dBFS RMS`) | **PASS** (Desktop) | Guard 1080p ≥5 cảnh (`15,00s`, 450 frame, Cut tại `3/6/9/12s`); hồi quy `AUD12` + `TIME01` (chặn `1,00s`, cho phép `2,94s`) |
| **P1.3 — Typography & Audio Mixer** | `TXT02`, `TXT09`, `TXT16`, `AUD01–03`, `AUD05`, `AUD10`, `AUD14–15` | **PASS** (Desktop) | [p13_aud_qa_report.json](file:///C:/Users/thunth/.gemini/antigravity/brain/beacba1f-5b1e-4205-8330-7376451c143d/scratch/p13_aud_qa_report.json) · [p13_chrome_aud_5track_combo.mp4](file:///C:/Users/thunth/.gemini/antigravity/brain/beacba1f-5b1e-4205-8330-7376451c143d/scratch/p13_chrome_aud_5track_combo.mp4) (`23,01s`, `-17,2 LUFS`, `-3,0 dBTP`) |
| **P1.4 — J/L-Cut, B-roll & Smart Cuts** | `CUT01–10`, `AUD13` | **PASS** (Desktop · 11/11) | [p14_wasm_qa_report.json](file:///C:/Users/thunth/.gemini/antigravity/brain/beacba1f-5b1e-4205-8330-7376451c143d/scratch/p14_wasm_qa_report.json) · [p14_chrome_task15_final.mp4](file:///C:/Users/thunth/.gemini/antigravity/brain/beacba1f-5b1e-4205-8330-7376451c143d/scratch/p14_chrome_task15_final.mp4) (`10,80s` khớp timeline) · [sheet_p14_chrome_task15_final.png](file:///C:/Users/thunth/.gemini/antigravity/brain/beacba1f-5b1e-4205-8330-7376451c143d/scratch/sheet_p14_chrome_task15_final.png) |
| **P1.5 — Typography & Color Grading** | `TXT01`, `TXT03–08`, `TXT10–11`, `TXT13–14`, `COL01–08`, `COL10–11`, `COL16–21` | **PASS** (Desktop) | [p15_wasm_qa_report.json](file:///C:/Users/thunth/.gemini/antigravity/brain/beacba1f-5b1e-4205-8330-7376451c143d/scratch/p15_wasm_qa_report.json) · [p15_chrome_polish_final.mp4](file:///C:/Users/thunth/.gemini/antigravity/brain/beacba1f-5b1e-4205-8330-7376451c143d/scratch/p15_chrome_polish_final.mp4) · [sheet_p15_chrome_polish_final.png](file:///C:/Users/thunth/.gemini/antigravity/brain/beacba1f-5b1e-4205-8330-7376451c143d/scratch/sheet_p15_chrome_polish_final.png) |
| **P1.6 — Per-Cut Transitions & Audio Crossfade** | `TR08`, `TR09` | **PASS** (Desktop) | [p16_tr08_tr09_wasm_report.json](file:///C:/Users/thunth/.gemini/antigravity/brain/beacba1f-5b1e-4205-8330-7376451c143d/scratch/p16_tr08_tr09_wasm_report.json) · [p16_chrome_tr08_tr09_3scenes.mp4](file:///C:/Users/thunth/.gemini/antigravity/brain/beacba1f-5b1e-4205-8330-7376451c143d/scratch/p16_chrome_tr08_tr09_3scenes.mp4) (`7,917s`, `avDiff=0,001s`) |
| **P2.1 — Masking & Compositing** | `MASK01–08`, `MASK10–13` (giới hạn ≤5 lớp/cảnh) | **PASS** (Desktop · 12/12) | [p21_wasm_qa_report.json](file:///C:/Users/thunth/.gemini/antigravity/brain/beacba1f-5b1e-4205-8330-7376451c143d/scratch/p21_wasm_qa_report.json) · [p21_chrome_masking_3scenes.mp4](file:///C:/Users/thunth/.gemini/antigravity/brain/beacba1f-5b1e-4205-8330-7376451c143d/scratch/p21_chrome_masking_3scenes.mp4) (`7,90s`, 5 lớp SC-01) · [sheet_p21_chrome_masking.png](file:///C:/Users/thunth/.gemini/antigravity/brain/beacba1f-5b1e-4205-8330-7376451c143d/scratch/sheet_p21_chrome_masking.png) |
| **P2.2 — Advanced Audio & Color** | `AUD04`, `AUD06–09`, `AUD11`, `COL09`, `COL12–15` | **PASS** (Desktop · 15/15) | [p22_wasm_qa_report.json](file:///C:/Users/thunth/.gemini/antigravity/brain/beacba1f-5b1e-4205-8330-7376451c143d/scratch/p22_wasm_qa_report.json) · [p22_chrome_audio_combo.mp4](file:///C:/Users/thunth/.gemini/antigravity/brain/beacba1f-5b1e-4205-8330-7376451c143d/scratch/p22_chrome_audio_combo.mp4) · [p22_chrome_col13_glow_fixed.mp4](file:///C:/Users/thunth/.gemini/antigravity/brain/beacba1f-5b1e-4205-8330-7376451c143d/scratch/p22_chrome_col13_glow_fixed.mp4) (`magentaCastDelta -0,0006`) · [sheet_p22_chrome_glow_verify.png](file:///C:/Users/thunth/.gemini/antigravity/brain/beacba1f-5b1e-4205-8330-7376451c143d/scratch/sheet_p22_chrome_glow_verify.png) |
| **P2.3 — Transitions, Camera, Beat/B-roll & Sticker/Marquee** | `TR04–07`, `CAM06`, `CAM10–11`, `CUT11–12`, `TXT12`, `TXT15` | **PASS** (Desktop · 11/11) | [p23_wasm_qa_report.json](file:///C:/Users/thunth/.gemini/antigravity/brain/beacba1f-5b1e-4205-8330-7376451c143d/scratch/p23_wasm_qa_report.json) · [p23_chrome_combo.mp4](file:///C:/Users/thunth/.gemini/antigravity/brain/beacba1f-5b1e-4205-8330-7376451c143d/scratch/p23_chrome_combo.mp4) · [sheet_p23_chrome_combo.png](file:///C:/Users/thunth/.gemini/antigravity/brain/beacba1f-5b1e-4205-8330-7376451c143d/scratch/sheet_p23_chrome_combo.png) |
| **P2.4 — QC & Local Export** | `QC01–11`, `QC13`, `REN01–05`, `REN08–11` | **PASS** (Desktop · 21/21) | [p24_wasm_qa_report.json](file:///C:/Users/thunth/.gemini/antigravity/brain/beacba1f-5b1e-4205-8330-7376451c143d/scratch/p24_wasm_qa_report.json) · [p24_wasm_proxy_360p.mp4](file:///C:/Users/thunth/.gemini/antigravity/brain/beacba1f-5b1e-4205-8330-7376451c143d/scratch/p24_wasm_proxy_360p.mp4) · [p24_wasm_mute.mp4](file:///C:/Users/thunth/.gemini/antigravity/brain/beacba1f-5b1e-4205-8330-7376451c143d/scratch/p24_wasm_mute.mp4) · [p24_wasm_preview.gif](file:///C:/Users/thunth/.gemini/antigravity/brain/beacba1f-5b1e-4205-8330-7376451c143d/scratch/p24_wasm_preview.gif) · [p24_wasm_audio.mp3](file:///C:/Users/thunth/.gemini/antigravity/brain/beacba1f-5b1e-4205-8330-7376451c143d/scratch/p24_wasm_audio.mp3) |

---

## 2. Phạm vi đã nghiệm thu & Ca còn mở (Điều kiện đóng)

### Đã nghiệm thu đầy đủ
- Thực thi trực tiếp toàn bộ filter graph trên `@ffmpeg/core@0.12.6` (FFmpeg 5.1.4 WASM) và luồng UI end-to-end trên **Chrome Desktop** (`http://localhost:3000/studio/1`).
- Lưu/tải lại cấu hình (`PATCH /api/producer/auto-edit` với atomic `revision`, bảo toàn nhánh `v2`, strip `blob:`, hồi quy mặc định OFF không hồi sinh cấu hình cũ).
- Bảo toàn 100% luồng 9:16 mặc định có tiếng sau P2.4, guard 1080p ≥5 cảnh hạ `cut`, và chính sách 0 AI API / 0 R2 upload tự động.

### Ca còn mở & Điều kiện đóng
1. **Thiết bị Mobile thật (Safari iOS / Chrome Android — gồm IndexedDB cache quota/eviction & `<video>` filmstrip `QC13`):**
   - *Điều kiện đóng:* Chạy thực tế trên iPhone (Safari) và Android (Chrome) với 1 lượt xuất 720p, kiểm tra `TIME02/03` (đang tắt trên profile Lite), kiểm tra lưu/xóa IndexedDB (`REN02`) và render 5 khung filmstrip (`QC13`) không OOM/crash tab.
2. **Clip Veo thoại thật (`veo_talking_head` / `veo_lip_sync`) qua UI:**
   - *Điều kiện đóng:* Có 1 project trong DB chứa clip Veo 3 thoại tiếng Việt thật; kiểm tra qua UI khóa `1.0x + Cut`, `TIME01` chỉ cho freeze trong khoảng lặng `AUD12` đã xác minh, và A/V sync khẩu hình trên MP4 đầu ra.
3. **Clip HDR quay từ iPhone thật (HLG / Dolby Vision — `COL14`):**
   - *Điều kiện đóng:* Nạp 1 clip `.mov`/`.mp4` HDR thật quay từ iPhone (34/34 ref hiện tại đều là SDR; mới kiểm bằng fixture HLG/PQ có container metadata thật); xác nhận `Kiểm tra HDR` nhận đúng tag và xuất SDR BT.709 không cháy/bạc màu.
4. **Chọn file `.cube` lỗi qua hộp thoại OS trên UI Chrome (`COL01`):**
   - *Điều kiện đóng:* Thao tác tay chọn file `.cube` hỏng (hoặc `>33³`) qua OS file picker trên Chrome (bị chặn bởi sandbox MCP `upload_file`), xác nhận UI báo lỗi tiếng Việt và giữ nguyên LUT hợp lệ đang dùng (logic validator đã đạt 100% trên unit/WASM).
5. **Đo RAM tab thực tế (`performance.memory` / Chrome Task Manager):**
   - *Điều kiện đóng:* Mở Chrome DevTools Memory / Task Manager trên desktop khi chạy ca 5 lớp `MASK07` và ca `REN05` Batch 3–4 job liên tiếp (bị chặn đo tự động do policy chặn `evaluate_script` trong MCP), ghi lại peak heap/tab memory.
6. **Backlog P3 & hạng mục cần duyệt model/thư viện riêng (chưa mở):**
   - `CAM13` (Subject tracking tự động), `MASK14` (Segmentation tự động), `AUD16` (Voice separation), `TIME04` (`minterpolate`), `QC12` (`libvmaf`), `QC14` (VLM QC), `REN12` (Multi-thread WASM + COOP/COEP), `REN13` (WebCodecs), `REN14` (Native GPU).

---

## 3. Đề xuất tối ưu (Chỉ ghi nhận — Chưa thực hiện, chờ duyệt)

1. **Giảm thời gian xuất Chrome cho ca nặng Color/Glow (`~8,5 phút` cho 23s 720p ở P2.2 vs `~4,3 phút` cho bản mặc định 9:16):**
   - *Quan sát:* Trong `VisualEditorStudio.tsx`, nút `Xuất MP4` mặc định luôn encode lại toàn bộ 3 cảnh mỗi lần người dùng chỉ đổi màu hoặc chữ, ngay cả khi `REN02` đã có sẵn.
   - *Đề xuất:* Bật opt-in nhắc nhẹ người dùng sử dụng **Proxy 360p (`~16s`)** khi tinh chỉnh màu/chữ, và cho phép cache tách lớp `raw_asset` (`fetchFile` từ R2) riêng khỏi `norm_scene` để không tải lại clip gốc giữa các lần xuất.
2. **Làm mượt UX nhập số thập phân trên các ô `%` của `P2.1` Compositing:**
   - *Quan sát:* Các ô spinbutton `%` (`xPct`, `yPct`, `widthPct`, `heightPct`) trong `VisualEditorStudio.tsx` đang clamp ngay trên `onChange` (khác với `TR08/TR09` đã nâng cấp lên `trInputDrafts` + clamp khi `onBlur`).
   - *Đề xuất:* Đồng bộ pattern `draft + onBlur` cho các ô tọa độ Compositing nếu người dùng hay gõ tay trực tiếp.
3. **Nâng mức hiển thị lỗi khi một filter WASM trả mã lỗi khác `0`:**
   - *Quan sát:* Khi `CAM10` (`deshake rx=8`) lỗi trong quá trình QA P2.3, nút Export reset về idle mà không hiện rõ dòng log gốc từ `ffmpeg.on("log")` trên banner UI.
   - *Đề xuất:* Thu 5 dòng stderr cuối của FFmpeg khi `exec() !== 0` để gắn mã lỗi ngắn gọn vào banner đỏ, giúp chẩn đoán ngay nếu gặp clip nguồn dị biệt.

