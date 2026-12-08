# Agent 06B — Yêu cầu nâng cấp Video Editing Engine (V2)

**Phiên bản:** 2.0 · 07/12/2026  
**Đối tượng thực hiện:** Antigravity / coding agent làm việc trực tiếp với repository AI-Agent.  
**Tài liệu thay thế:** `Agent_06B_FFmpeg_Upgrade.md` (V1). V2 là nguồn yêu cầu chính; V1 chỉ dùng đối chiếu lịch sử.

## 0. Cách sử dụng tài liệu

- Giai đoạn đầu chỉ audit, kiểm tra capability, lập ma trận tính năng và kế hoạch. Chưa sửa source code, cài dependency, thay cấu hình deploy hoặc gọi API trả phí cho đến khi người dùng phê duyệt.
- V2 giữ toàn bộ đề xuất chưa được xác nhận đã có của V1, đồng thời bổ sung các ràng buộc dựa trên báo cáo audit Agent 06B do người dùng cung cấp. Báo cáo audit không phải kết quả kiểm chứng trực tiếp của người soạn tài liệu; Antigravity phải xác nhận lại ở commit hiện hành.
- Không loại bỏ cả nhóm vì một vài tính năng trong nhóm đã có. Không triển khai lại chức năng đầy đủ; chỉ tái sử dụng hoặc mở rộng phần thiếu. Tính năng nặng/không tương thích phải được giữ trong backlog với blocker và điều kiện triển khai lại.
- Mọi filter, codec, library và phương án kỹ thuật dưới đây là ứng viên, không phải cam kết có sẵn trong WASM. Không coi việc filter tồn tại là bằng chứng rằng tính năng hoàn chỉnh đã hoạt động.

## 1. Mục tiêu và ràng buộc bắt buộc

Mở rộng Agent 06B thành Video Editing Director phục vụ video review KOC (Cafe, Try-on, OOTD và các concept khác), ưu tiên lời thoại tự nhiên, nhịp dựng hợp lý, hình ảnh trung thực và không lạm dụng hiệu ứng. Agent 06A/06B phải tiếp tục dùng pipeline client-side hiện tại; không thay bằng OpenCut, Remotion hoặc một editor mới trong phạm vi mặc định.

1. **Zero Token by Default:** Manual Editing và Smart Preset/rule engine không gọi thêm LLM, VLM, ASR API hoặc dịch vụ tính phí. Thay option, preview, export, render lại không tự gọi AI. Không sửa hành vi các Agent upstream ngoài phạm vi; tận dụng dữ liệu kịch bản đã có.
2. **Browser-first:** Render và phân tích nhẹ trên thiết bị người dùng. Vercel chỉ tiếp tục hosting, API điều phối/metadata/presign; không chuyển render sang Functions. Không thuê VPS, worker cloud, nâng gói, đổi DB/storage hoặc tự tích hợp API trả phí.
3. **Chi phí hạ tầng:** Không mặc định upload proxy/cache/model results/video trung gian lên R2. Không tự upload final sau mỗi thay đổi. Tiếp tục luồng Lưu Cloud do người dùng chủ động. Không hứa chi phí tuyệt đối bằng 0: R2 operations/storage, Vercel requests, Neon và traffic vẫn có thể tiêu hao quota.
4. **Bảo toàn hiện trạng:** Không đổi mặc định 720p/1080p, style, preset, tốc độ, chuyển cảnh, dữ liệu cũ, Agent 06A, download, quản lý cloud hoặc luồng xử lý thiếu audio. Mọi hiệu ứng mới mặc định tắt (trừ người dùng chủ động chọn preset mới).
5. **Tài nguyên:** Chỉ tải/khởi tạo/thực thi effect được bật, không đưa toàn bộ dependency nặng vào bundle chính. Giới hạn bộ nhớ, chạy tuần tự, có cancel, recovery, fallback rõ ràng; không tự hạ chất lượng hoặc bỏ hiệu ứng mà không thông báo.
6. **Trung thực:** Không tự bịa thông tin giá, size, chất liệu, công dụng hay footage sản phẩm. Không làm sai màu/logo/chữ của sản phẩm. Không mặc định che mặt, sản phẩm hoặc thay đổi lời review.
7. **Phát triển từng phần:** Audit → baseline → P0 → P1 → P2 → P3. Mỗi vertical slice gồm UI, schema, compiler, test và render thực tế. Không refactor lớn ngoài phạm vi; nếu cần, trình bày lý do và xin duyệt.

## 2. Baseline hạ tầng và source code đã biết

### 2.1. Kiến trúc từ báo cáo audit

```mermaid
flowchart TD
    A[Next.js Web App trên Vercel] --> B[Agent 06A / 06B trong trình duyệt]
    B --> C[FFmpeg.wasm singleton single-thread]
    B --> D[HTML5 Canvas: overlay và typography]
    D --> C
    C --> E[Final MP4 local]
    E --> F[Download]
    E --> G[Lưu Cloud do người dùng chọn]
    G --> H[API presign trên Vercel]
    H --> I[Browser PUT trực tiếp lên R2]
    I --> J[API final cập nhật Neon]
```

| Thành phần | Baseline được báo cáo | Ràng buộc khi nâng cấp |
|---|---|---|
| Hosting | Next.js trên Vercel; dashboard hiển thị 20m06s/4h Active CPU tại thời điểm chụp | Render không chạy trên Vercel; vẫn có API/hosting usage |
| Runtime FFmpeg | `@ffmpeg/ffmpeg ^0.12.15`, `@ffmpeg/util ^0.12.2` | Kiểm tra lockfile; không nhầm version wrapper với version FFmpeg thực tế |
| WASM core | `@ffmpeg/core@0.12.6` UMD single-thread, tải unpkg | Giữ baseline; kiểm tra log version/build, lazy load, độ tin cậy CDN |
| Shared engine | `getSharedFFmpeg()` dùng giữa 06A và 06B | Một render job tại một thời điểm trên instance; cancel/recovery không phá job khác |
| Rendering | `renderAutoEditMp4()` gọi từ client, Canvas tạo PNG overlay | Không đưa file/video render qua Function |
| 720p | 720×1280, 24 fps, CRF 24, preset ultrafast | Giữ nguyên mặc định |
| 1080p | 1080×1920, 30 fps, CRF 21, preset ultrafast | Giữ nguyên mặc định |
| Video/audio | `libx264`, `yuv420p`, MP4 `+faststart`; AAC 44.1kHz stereo 128k; có helper MP3 `libmp3lame` | Không đổi codec mặc định; giữ concat stream copy khi an toàn |
| Bộ nhớ | raw clips, PNG, `norm_*.mp4`, output trong MEMFS; dọn raw/PNG sau normalize và tempFiles trong finally | Kiểm soát nhiều bản sao dữ liệu, buffer frame, WASM heap và Blob URLs |
| Fallback | 1080p với >=5 cảnh: ép xfade về cut; SFX tối đa 5 mốc; caption tối đa 3 chunk/cảnh | Giữ guard baseline, kiểm tra và cải tiến có benchmark; không bỏ giới hạn mù quáng |
| Cloudflare R2 | Cảnh báo 8 GB, chặn upload mới ở 9 GB (guard app); presign 900s | Giữ guard, xác nhận concurrency/quota/operations; không coi là giới hạn chi phí tuyệt đối |
| Neon | PATCH auto-edit trước export, POST final lưu URL/metadata | Giữ backward compatibility; không tạo API mới nếu không cần |
| Cross-origin | Chưa có COOP/COEP; CDN và R2 cần CORS | Không bật isolation toàn site khi chưa thử auth, CDN, R2, iframe |

### 2.2. Luồng lưu cloud cần giữ

`POST /api/upload/presign` → kiểm tra quota và ký PUT URL → browser upload thẳng R2 → `POST /api/producer/final` cập nhật `video_assets.finalMp4Url` trên Neon → dọn object cũ khi thay thế thành công. Không truyền payload MP4 qua Vercel trong luồng R2. Nhánh `server_fallback` hiện có chỉ dùng khi chưa cấu hình R2; báo cáo audit nêu giới hạn payload 4.5 MB, cần xác minh hiện trạng và xử lý lỗi rõ ràng. Không vô tình xóa bản cũ khi PUT hoặc cập nhật DB thất bại. Kiểm tra quyền sở hữu asset, kích thước upload thực tế, URL hết hạn, object mồ côi và request đồng thời; không log presigned URL/secret.

### 2.3. File/module đã được nêu trong audit (xác minh lại đường dẫn và dòng)

| Module | Nội dung cần kiểm tra |
|---|---|
| `package.json`, lockfile | Wrapper, core, dependency và version đã resolve |
| `src/lib/video/ffmpeg-pipeline.ts` | Singleton (~L38–56), presets màu (~L75–86), render/output (~L141–153), normalize (~L384–481), xfade guard (~L636–639), SFX/audio (~L743–840), cleanup (~L926–931), helper audio (~L948–995) |
| `src/components/VisualEditorStudio.tsx` | Client UI, export (~L406), save cloud (~L457–480) |
| `VideoStitcher.tsx` | Luồng onBeforeExport (~L199–206), 06A/06B integration |
| `src/lib/video/canvas-overlays.ts` | Unicode overlay, caption chunks, light leak, reusable renderer |
| `audio-analyzer.ts` | Beat analysis, voice/silence timestamp thực tế và dữ liệu có thể tái sử dụng |
| `src/lib/utils.ts` | `uploadFileToServer` (~L73–144) |
| `src/lib/storage.ts` | R2 quota (~L19–21), presign (~L210–235) |
| `src/app/api/upload/presign/route.ts`, `src/app/api/producer/final/route.ts`, API auto-edit | Presign, ownership, metadata, migration và cleanup |
| `next.config.ts` | CDN/CORS, isolation headers và deployment compatibility |

## 3. Danh mục đã có: không xây dựng lại

Đây là danh mục bảo toàn và tái sử dụng, không phải backlog phát triển mới. Nếu audit chi tiết phát hiện chức năng chỉ có UI hoặc lỗi thực tế, ghi rõ `PARTIAL` và sửa phần thiếu, không viết bản sao.

| Nhóm | Hiện trạng được báo cáo qua UI/source audit |
|---|---|
| Timeline | Trim, chọn start/duration, reorder, tốc độ 1.0x/0.8x/1.25x/1.5x |
| Speed Ramp | Đã có chuỗi 1.35x → 0.85x → 1.30x; `split`, `trim`, `setpts`, `concat`, `atempo` |
| Transition | Cut, Flash vàng cam, Flash trắng, Dissolve 0.35s, Slide ngang, Zoom-in transition; `xfade` dissolve/fadewhite/smoothleft/zoomin, PNG warm leak |
| Text | Hook 3.5s/cả cảnh/ẩn, fade-in 0.25s; 7 style: Glass Blur, Fashion Serif, Pastel Sticker, Bold Pop, TikTok Pill, Viral Yellow, Minimal Editorial; vị trí trên/giữa/dưới |
| Overlay | Watermark giỏ hàng, Look label, Canvas PNG, PiP sản phẩm, split-screen 50/50 (`hstack`) |
| Caption | Auto-Caption hiện có (tối đa 3 chunk/cảnh theo audit); chưa xác nhận ASR hoặc timestamp từng từ |
| Màu | Warm Cafe `eq`/`colorbalance`, Crisp Fabric `unsharp`; không thêm filter/preset trùng; chưa rõ UI điều chỉnh từng tham số |
| Audio | Tiếng gốc, SFX, Beat-Drop; `amix`, `volume` ducking theo khoảng thời gian, `acrossfade`, `alimiter`, `adelay`, `apad`, `aformat`, `anullsrc`, `atempo` |
| Export | MP4 9:16 720p/1080p, download; audio extraction/MP3 chorus helper; copy stream khi phù hợp |
| Hạ tầng | Shared singleton, dọn file tạm, fallback xfade, R2 presign trực tiếp, Neon metadata, dọn bản cũ, quota guard |

**Đặc biệt:** Không thay audio ducking hiện tại bằng `sidechaincompress` chỉ vì V1 đề xuất. Không đổi Canvas sang ASS chỉ để thêm phụ đề; chỉ bổ sung renderer khác nếu chứng minh Canvas hiện tại không đáp ứng và build hỗ trợ.

## 4. Backlog chi tiết — 10 nhóm tính năng

### Quy ước ma trận

- Trạng thái độc lập: `EXISTING` = đã đầy đủ; `PARTIAL` = có nền tảng, chỉ mở rộng; `MISSING?` = chưa thấy trong báo cáo, ứng viên bổ sung; `UNVERIFIED` = chưa đủ dữ kiện. Dấu `?` bắt buộc audit lại trước khi code. Không suy diễn "không thấy" thành chắc chắn chưa có.
- Khả thi độc lập: `READY` = hướng triển khai trên baseline sau smoke test; `LIMIT` = cần guard/benchmark; `TEST` = chưa xác nhận build, dữ liệu hoặc tính khả thi; `FUTURE` = giữ backlog, chưa triển khai mặc định. Không đồng nhất status triển khai với khả thi.
- P0: nền tảng/an toàn; P1: nâng chất lượng KOC và các effect cơ bản; P2: tính năng nâng cao; P3: nghiên cứu/tương lai. Thứ tự cụ thể trong nhóm có thể điều chỉnh sau baseline.
- Các mục dưới đây mặc định không gọi API AI. Trường hợp cần mô hình/asset ngoài phải có gate riêng. Mỗi ID là một deliverable để kiểm tra, không gộp mất chức năng nhỏ.

### 4.1. Transition (TR)

| ID | Tính năng còn cần xem xét | Status | Khả thi / phase | Kỹ thuật và ghi chú |
|---|---|---|---|---|
| TR01 | Slide dọc lên/xuống | MISSING? | READY / P1 | `xfade`; không tạo lại slide ngang |
| TR02 | Wipe ngang/dọc | MISSING? | READY / P1 | `xfade`; khác slide |
| TR03 | Diagonal Wipe | MISSING? | READY / P1 | `xfade` |
| TR04 | Circle Open/Close | MISSING? | READY / P2 | `xfade` |
| TR05 | Pixelize | MISSING? | READY / P2 | `xfade` |
| TR06 | Blur transition | MISSING? | LIMIT / P2 | `xfade` phù hợp hoặc `gblur`; khác Glass Blur text |
| TR07 | Custom transition | MISSING? | TEST / P2 | `xfade` custom biểu thức whitelist, không nhận expression tùy ý |
| TR08 | Duration/offset mỗi điểm nối | UNVERIFIED | READY / P1 | Tái sử dụng xfade; chỉ thêm UI/tham số chưa có |
| TR09 | Điều khiển audio crossfade theo điểm nối | PARTIAL | READY / P1 | `acrossfade` đã có; chỉ mở rộng duration/curve nếu thiếu |

Chuẩn hóa resolution, FPS, timebase, pixel format, PTS; cập nhật duration do overlap. Giữ guard >=5 cảnh 1080p; không ép xfade nếu preflight không an toàn. Ưu tiên cut tự nhiên hơn hiệu ứng trang trí.

### 4.2. Camera Movement / Keyframe (CAM)

| ID | Tính năng | Status | Khả thi / phase | Kỹ thuật |
|---|---|---|---|---|
| CAM01 | Punch-in nội cảnh | MISSING? | READY / P1 | `scale`, `crop`; không phải zoom transition |
| CAM02 | Smooth zoom in/out / dynamic zoom | MISSING? | LIMIT / P1 | `zoompan` hoặc crop động; test PTS/FPS, tránh nhảy frame |
| CAM03 | Pan ngang/dọc | MISSING? | READY / P1 | `crop` động |
| CAM04 | Tilt giả lập | MISSING? | READY / P1 | `crop` động; không thể đổi góc nhìn thật |
| CAM05 | Ken Burns ảnh tĩnh | MISSING? | READY / P1 | `zoompan` |
| CAM06 | Camera shake / handheld nhẹ | MISSING? | LIMIT / P2 | `rotate`, `crop` động |
| CAM07 | Rotate | MISSING? | READY / P1 | `rotate` |
| CAM08 | Horizontal flip | MISSING? | READY / P1 | `hflip` |
| CAM09 | Vertical flip | MISSING? | READY / P1 | `vflip` |
| CAM10 | Stabilization | MISSING? | TEST / P2 | `deshake`; `vidstabdetect`/`vidstabtransform` chỉ nếu build hỗ trợ |
| CAM11 | Auto reframe | MISSING? | TEST / P2 | Manual anchor → tracking nhẹ optional, crop bounds |
| CAM12 | Keyframe scale/position/rotation/opacity + easing | MISSING? | LIMIT / P1 | Timeline time/frame, bounded expressions, Canvas/overlay |
| CAM13 | Subject tracking | MISSING? | TEST / P2 | Browser-compatible landmark/tracker; xem MASK09 |

Ví dụ punch-in từ 1.0 → 1.15 trong 0.4s tại lời nhấn mạnh; thông số minh họa, không ép mọi clip. Không crop mất mặt/tay/sản phẩm, không lật chữ/logo sai. Không giả tạo chi tiết cận cảnh nếu nguồn không đủ resolution.

### 4.3. Advanced Time Control (TIME)

| ID | Tính năng | Status | Khả thi / phase | Kỹ thuật |
|---|---|---|---|---|
| TIME01 | Freeze Frame | MISSING? | READY / P1 | `tpad` hoặc trim/concat; chọn frame/thời lượng |
| TIME02 | Reverse Video | MISSING? | LIMIT / P1 | `reverse` cho đoạn ngắn; `areverse` chỉ opt-in; buffer toàn đoạn |
| TIME03 | Boomerang | MISSING? | LIMIT / P1 | Ghép thuận/ngược; tránh frame lặp ở điểm nối |
| TIME04 | Frame Interpolation | MISSING? | FUTURE / P3 | `minterpolate` nếu build có; phân biệt với lặp frame FPS thông thường |
| TIME05 | Time-lapse | MISSING? | READY / P1 | `setpts`, `fps` |
| TIME06 | Custom Speed Curve / ramp tùy chỉnh | PARTIAL | LIMIT / P1 | Mở rộng ramp 3 đoạn hiện hữu; không xây lại tốc độ cố định |

Không mặc định đảo lời thoại. Khi thay đổi duration, ánh xạ toàn bộ caption, overlay, SFX, beat, B-roll, audio time. Reverse/boomerang chỉ chạy trên đoạn giới hạn theo benchmark; không áp toàn timeline mặc định. Nội suy frame có nguy cơ artefact, đặc biệt tay và trang phục, phải QC.

### 4.4. Typography & Subtitle (TXT)

| ID | Tính năng | Status | Khả thi / phase | Kỹ thuật |
|---|---|---|---|---|
| TXT01 | Word-by-word captions | UNVERIFIED | TEST / P1 | Cần timestamp thực từng từ; tái sử dụng dữ liệu sẵn có |
| TXT02 | Keyword highlight | MISSING? | READY / P1 | Keyword từ script/metadata/rule, Canvas |
| TXT03 | Karaoke subtitle | UNVERIFIED | TEST / P1 | Dữ liệu word timing; không giả timestamp chính xác |
| TXT04 | Typewriter | MISSING? | READY / P1 | Canvas hoặc overlay theo mốc thời gian |
| TXT05 | Text slide-in/out | MISSING? | READY / P1 | Overlay position theo thời gian |
| TXT06 | Text pop-up | MISSING? | READY / P1 | Scale/alpha easing |
| TXT07 | Text bounce | MISSING? | LIMIT / P1 | Keyframe ngắn, không lạm dụng |
| TXT08 | Text scale animation | MISSING? | LIMIT / P1 | Canvas/overlay + keyframe |
| TXT09 | Text fade-out | MISSING? | READY / P1 | Alpha fade, tái dùng fade-in code |
| TXT10 | Text gradient | MISSING? | READY / P1 | Canvas gradient/mask |
| TXT11 | Outline/shadow tùy chỉnh | PARTIAL | READY / P1 | Một số style đã có; chỉ thêm khả năng điều khiển chưa có |
| TXT12 | Sticker/emoji động | MISSING? | LIMIT / P2 | Asset hợp lệ, giới hạn kích thước/frame |
| TXT13 | Animated CTA | MISSING? | READY / P1 | Tận dụng CTA/overlay renderer |
| TXT14 | Product information card/price tag | MISSING? | READY / P1 | Chỉ lấy size/giá/chất liệu từ nguồn đã xác nhận |
| TXT15 | Text marquee/chữ chạy ngang | MISSING? | READY / P2 | Position animation, mặc định tắt |
| TXT16 | Safe area theo bounding box, wrap và độ dài chữ | PARTIAL | READY / P1 | Mở rộng 3 vị trí preset, không tạo lại |

Ưu tiên `canvas-overlays.ts`: font Unicode tiếng Việt, đo text, wrap, bounding box, alpha, hiệu ứng bằng số asset tối thiểu; dùng timed event và overlay biểu thức nếu có thể, không tạo hàng nghìn PNG vào MEMFS. Kiểm tra font load và asset CORS; fallback font có dấu. ASS/libass (`ass`, `subtitles`, karaoke, `\\move`, `\\t`) hoặc `drawtext` chỉ là renderer tùy chọn sau capability test. Không giả định build có libass/fontconfig. Word timing: lấy timestamp từ upstream nếu đã có; timing ước lượng phải dán nhãn ước lượng, hoặc cho chỉnh tay; local ASR là opt-in P3. Không thay đổi giới hạn 3 chunk/cảnh khi chưa benchmark.

### 4.5. Advanced Color Grading (COL)

| ID | Tính năng | Status | Khả thi / phase | Kỹ thuật |
|---|---|---|---|---|
| COL01 | LUT 3D `.cube`, intensity | MISSING? | LIMIT / P1 | `lut3d`, blend nếu cần; validate LUT size/range |
| COL02 | Brightness | PARTIAL | READY / P1 | `eq` đã có; UI/cường độ riêng nếu thiếu |
| COL03 | Contrast | PARTIAL | READY / P1 | `eq` đã có; chỉ mở rộng |
| COL04 | Saturation | PARTIAL | READY / P1 | `eq` đã có; chỉ mở rộng |
| COL05 | Exposure | MISSING? | READY / P1 | `exposure` hoặc tương đương |
| COL06 | Temperature/white balance | MISSING? | READY / P1 | `colortemperature` hoặc tương đương |
| COL07 | RGB curves | MISSING? | READY / P1 | `curves` |
| COL08 | Color balance tùy chỉnh | PARTIAL | READY / P1 | Tận dụng `colorbalance` Warm Cafe |
| COL09 | Film grain | MISSING? | LIMIT / P2 | `noise` |
| COL10 | Vignette | MISSING? | READY / P1 | `vignette` |
| COL11 | Sharpen tùy chỉnh | PARTIAL | READY / P1 | Tận dụng `unsharp` Crisp Fabric |
| COL12 | Denoise hình ảnh | MISSING? | TEST / P2 | `hqdn3d`, `nlmeans` nếu có; thử nhẹ trước |
| COL13 | Glow | MISSING? | LIMIT / P2 | `gblur`, `blend` |
| COL14 | HDR → SDR | UNVERIFIED | TEST / P2 | Metadata/transfer/primaries/range; `zscale`, `tonemap` tùy build |
| COL15 | Color matching giữa các clip | MISSING? | TEST / P2 | Sample frame, hiệu chỉnh thống kê có giới hạn |
| COL16 | Custom color preset | UNVERIFIED | READY / P1 | Dùng schema preset hiện hữu |
| COL17 | Clean Korean | UNVERIFIED | READY / P1 | Chỉ thêm nếu chưa có |
| COL18 | Moody Street | UNVERIFIED | READY / P1 | Như trên |
| COL19 | Vintage Film | UNVERIFIED | READY / P1 | Như trên |
| COL20 | Soft Pastel | UNVERIFIED | READY / P1 | Như trên |
| COL21 | Luxury Fashion | UNVERIFIED | READY / P1 | Như trên |

Không tạo lại Warm Cafe/Crisp Fabric. Giới hạn cường độ, giữ màu sản phẩm/da tự nhiên. HDR chỉ xử lý khi metadata cho thấy cần; không áp tonemap mù quáng.

### 4.6. Professional Audio Editing (AUD)

| ID | Tính năng | Status | Khả thi / phase | Kỹ thuật |
|---|---|---|---|---|
| AUD01 | Multi-track mixer: voiceover/music/ambience/tiếng gốc/SFX | PARTIAL | READY / P1 | `amix` hiện có; mở rộng routing/timeline track |
| AUD02 | Gain, mute, solo, preview từng track | UNVERIFIED | READY / P1 | Tận dụng `volume`, Web Audio khi phù hợp |
| AUD03 | Audio ducking tùy chỉnh attack/release, gain | PARTIAL | LIMIT / P1 | Giữ ducking `volume` theo mốc; chỉ cải tiến điều khiển nếu thiếu |
| AUD04 | Noise reduction | MISSING? | TEST / P2 | `afftdn`; `arnndn` cần model/build phù hợp |
| AUD05 | Loudness normalization | MISSING? | LIMIT / P1 | `loudnorm`/`ebur128`; hai pass chỉ nếu tài nguyên phù hợp |
| AUD06 | Voice compressor | MISSING? | READY / P2 | `acompressor` |
| AUD07 | Voice EQ | MISSING? | READY / P2 | `equalizer` |
| AUD08 | Giảm rumble/tần số thấp | MISSING? | READY / P2 | `highpass` |
| AUD09 | De-esser | MISSING? | READY / P2 | `deesser` |
| AUD10 | Fade-in/out từng track | UNVERIFIED | READY / P1 | `afade`; khác crossfade đang có |
| AUD11 | Peak limiter tùy chỉnh nếu thiếu | PARTIAL | READY / P2 | Tận dụng `alimiter=limit=0.95`; không tạo limiter trùng |
| AUD12 | Silence detection | UNVERIFIED | READY / P1 | `silencedetect`/audio analyzer; dùng chung QC |
| AUD13 | Silence removal có điều kiện | MISSING? | LIMIT / P1 | Trim/concat cả hình và tiếng theo silence intervals |
| AUD14 | Điều chỉnh độ trễ từng track | PARTIAL | READY / P1 | `adelay` đã dùng cho SFX; mở rộng UI/routing |
| AUD15 | Time stretch audio độc lập, giữ pitch | PARTIAL | READY / P1 | `atempo` hiện có cho speed; mở rộng nếu thiếu |
| AUD16 | Voice separation | MISSING? | FUTURE / P3 | Demucs hoặc model nhẹ phù hợp; không đưa Python runtime vào Vercel |

Giữ audio ducking, `amix normalize=0`, limiter, SFX offsets và crossfade hiện có. Chỉ cân nhắc `sidechaincompress` + `asplit` nếu cách hiện tại không đáp ứng, có smoke test và benchmark. Không mix trùng voice hoặc clipping/double-normalization. Không cắt mọi khoảng lặng/nhịp thở; cắt hình và tiếng đồng bộ. Giữ fallback cho clip không audio. Các tham số loudness/peak phải được chọn theo baseline và nhu cầu thực tế, không cam kết chuẩn nền tảng chưa xác minh.

### 4.7. Masking & Compositing (MASK)

| ID | Tính năng | Status | Khả thi / phase | Kỹ thuật |
|---|---|---|---|---|
| MASK01 | Circle PiP | MISSING? | READY / P2 | Canvas alpha/`alphamerge`, `overlay` |
| MASK02 | Rounded PiP / rectangle mask | MISSING? | READY / P2 | Tái sử dụng PiP hiện hữu |
| MASK03 | Custom shape mask | MISSING? | LIMIT / P2 | Canvas/`geq`/alpha mask |
| MASK04 | Gradient mask/feather | MISSING? | LIMIT / P2 | Alpha mask, `gblur` |
| MASK05 | Regional blur | MISSING? | LIMIT / P2 | Crop/blur/overlay hoặc `maskedmerge` |
| MASK06 | Green screen/chroma key | MISSING? | READY / P2 | `chromakey` |
| MASK07 | Multi-layer composition tổng quát | PARTIAL | LIMIT / P2 | Mở rộng `overlay` và `hstack` hiện có |
| MASK08 | Blend modes | MISSING? | LIMIT / P2 | `blend` |
| MASK09 | Motion-tracked overlay | MISSING? | TEST / P2 | Tái dùng CAM13 tracker/bbox theo frame |
| MASK10 | Double exposure | MISSING? | LIMIT / P2 | `blend`, không mặc định |
| MASK11 | Background blur theo chủ thể | MISSING? | TEST / P2–P3 | Cần mask; thử mask cung cấp sẵn trước |
| MASK12 | Background replacement | MISSING? | TEST / P2–P3 | Mask + compositor, segmentation tự động P3 |
| MASK13 | Text behind subject | MISSING? | TEST / P2–P3 | Mask alpha + layer order; không cần model nếu có mask sẵn |
| MASK14 | Segmentation tự động (SAM 2 hoặc lựa chọn nhẹ) | MISSING? | FUTURE / P3 | Model browser-compatible, opt-in, benchmark/giấy phép |

FFmpeg không tự hiểu chủ thể. Đồng bộ mask FPS/resolution/PTS, tránh flicker; ưu tiên mask tĩnh/asset nhỏ và vùng xử lý nhỏ. Không tạo full-resolution mask PNG cho mọi frame trong một lượt. Không thay thế split-screen/PiP cũ.

### 4.8. Smart Editing & B-roll (CUT)

| ID | Tính năng | Status | Khả thi / phase | Kỹ thuật / dữ liệu |
|---|---|---|---|---|
| CUT01 | Smart Jump Cut | MISSING? | LIMIT / P1 | Silence + script/scene timestamps; trim đồng bộ |
| CUT02 | Match Cut | MISSING? | TEST / P1 | Rule/metadata/bố cục hoặc frame similarity; không hứa hiểu ngữ nghĩa |
| CUT03 | J-Cut | MISSING? | READY / P1 | Audio cảnh sau vào trước hình |
| CUT04 | L-Cut | MISSING? | READY / P1 | Audio cảnh trước tiếp tục khi hình đã đổi |
| CUT05 | Cutaway | MISSING? | READY / P1 | Chèn shot minh họa có sẵn |
| CUT06 | B-roll overlay | MISSING? | LIMIT / P1 | Hình B-roll, voice A-roll liên tục |
| CUT07 | Reaction Cut | MISSING? | READY / P1 | Chèn biểu cảm thật sự có trong assets |
| CUT08 | Montage | MISSING? | READY / P1 | Ghép nhanh các shot chi tiết theo EDL |
| CUT09 | Insert shot | MISSING? | READY / P1 | Cận cảnh thực sự có trong nguồn |
| CUT10 | Loop ending | MISSING? | READY / P1 | Nối cuối/đầu tự nhiên, không mất CTA |
| CUT11 | Beat analysis đầy đủ | UNVERIFIED | TEST / P2 | Kiểm tra `audio-analyzer.ts`; Web Audio/JS onset/beat tracker; không xây lại Beat-Drop |
| CUT12 | Semantic B-roll/shot selection | MISSING? | TEST / P2–P3 | Ưu tiên tags, hook/body/CTA, script metadata; VLM tùy chọn P3 |

Ví dụ 12s: A-roll voice 0–12s, B-roll chất vải 3–6s, outfit 8–11s. Không tự gọi LLM để chọn cảnh nếu metadata/rule đủ; không bịa footage. Match/Reaction Cut không thể đảm bảo tự động chính xác nếu thiếu dữ liệu. Tham chiếu nguồn và thời gian output riêng biệt.

### 4.9. Video Quality Control (QC)

| ID | Tính năng | Status | Khả thi / phase | Kỹ thuật |
|---|---|---|---|---|
| QC01 | Scene detection | UNVERIFIED | READY / P2 | `scdet`, `select` scene score |
| QC02 | Black frame | MISSING? | READY / P2 | `blackdetect` |
| QC03 | Freeze detection | MISSING? | READY / P2 | `freezedetect` |
| QC04 | Blur detection | MISSING? | TEST / P2 | `blurdetect` hoặc sample-frame metric |
| QC05 | Viền đen/crop detection | MISSING? | READY / P2 | `cropdetect` |
| QC06 | Duplicate frames | MISSING? | TEST / P2 | `mpdecimate` hoặc metric; không tự xóa |
| QC07 | Volume/loudness analysis | PARTIAL | READY / P2 | Tái dùng audio analyzer, `volumedetect`, `ebur128` |
| QC08 | Silence analysis | UNVERIFIED | READY / P2 | Tái dùng AUD12 |
| QC09 | Metadata/duration/stream/FPS | UNVERIFIED | READY / P0–P2 | Browser media metadata, FFmpeg log hoặc demuxer; ffprobe native cho test dev |
| QC10 | SSIM | MISSING? | TEST / P2 | Chỉ khi có nguồn tham chiếu tương ứng |
| QC11 | PSNR | MISSING? | TEST / P2 | Như trên |
| QC12 | VMAF | MISSING? | FUTURE / P3 | `libvmaf` tùy build; không bắt buộc |
| QC13 | Thumbnail/preview QC | UNVERIFIED | READY / P2 | `thumbnail` hoặc browser frame extraction; dùng chung REN08 |
| QC14 | Phát hiện lỗi tay/mặt/biến dạng sản phẩm | MISSING? | FUTURE / P3 | Manual QC hoặc vision model opt-in; không gọi VLM mặc định |

QC lightweight/metadata có thể chạy sau export; QC decode toàn video là tùy chọn riêng, không chạy mỗi lần chỉnh option. Kết quả gồm timestamp, severity, bằng chứng và gợi ý; freeze cố ý/cảnh tối/khoảng lặng tự nhiên không mặc định là lỗi. SSIM/PSNR/VMAF không phải thước đo độ tự nhiên của KOC và không so trực tiếp nguồn khác timeline.

### 4.10. Rendering & Export (REN)

| ID | Tính năng | Status | Khả thi / phase | Kỹ thuật |
|---|---|---|---|---|
| REN01 | Proxy preview | MISSING? | LIMIT / P2 | Local low-res, không tự upload cloud, lazy generation |
| REN02 | Local cache asset/intermediate | MISSING? | LIMIT / P2 | Hash input + EDL + core/settings; IndexedDB/OPFS tùy browser, TTL/LRU |
| REN03 | Tỷ lệ 1:1, 16:9, 4:5 | MISSING? | READY / P2 | Crop/reframe/letterbox; 9:16 giữ mặc định |
| REN04 | Bitrate/CRF/custom compression/size budget | PARTIAL | LIMIT / P2 | Tận dụng CRF cũ, không hứa size chính xác từ CRF |
| REN05 | Batch rendering | MISSING? | LIMIT / P2 | Tuần tự, queue giới hạn, cancel |
| REN06 | Render progress/stage | UNVERIFIED | READY / P0 | Wrapper progress/log; tính theo stage/timeline, không giả phần trăm chính xác |
| REN07 | Cancel render & recovery | UNVERIFIED | READY / P0 | Job ownership, terminate/recreate có kiểm soát, cleanup |
| REN08 | Thumbnail extraction | UNVERIFIED | READY / P2 | FFmpeg hoặc Canvas/browser frame |
| REN09 | GIF export | MISSING? | LIMIT / P2 | `palettegen`, `paletteuse`; giới hạn duration/resolution/FPS |
| REN10 | Audio extraction UI/export | PARTIAL | READY / P2 | Helper MP3 hiện có; tái sử dụng nếu thiếu UI |
| REN11 | Export video không tiếng | MISSING? | READY / P2 | `-an`/stream mapping |
| REN12 | Multi-thread WASM | MISSING? | TEST / P3 | Optional Performance Mode, xem mục 8 |
| REN13 | WebCodecs/hardware acceleration | MISSING? | FUTURE / P3 | Feature-detect, demux/mux, codec support, fallback; không cam kết GPU |
| REN14 | Native GPU encoder NVENC/QSV/AMF | MISSING? | FUTURE / P3 | Không chạy trực tiếp trong WASM hiện tại; chỉ nghiên cứu nếu sau này được duyệt native/external runtime |

Giữ output H.264/AAC MP4 và hai preset mặc định. Không tạo lại download hay xóa R2. Tất cả export mới vẫn phải chạy local, không phá luồng cloud hiện có. Chỉ dùng stream copy nếu codec params, timebase, PTS, audio và container phù hợp; nếu cần filter video thì không thể copy stream đó.

## 5. Capability Audit — kiểm tra trước khi chọn công nghệ

- Xác nhận phiên bản runtime FFmpeg thực tế qua log `-version`, `-buildconf`, `-filters`, `-encoders`, `-decoders`, `-formats`, và `-h filter=<name>` khi khả dụng. Dùng wrapper `exec([...])` và log event trong browser dev/test harness, không giả định có shell hoặc binary native trên Vercel.
- Kiểm tra từng filter/transition/codec ứng viên bằng smoke test trên clip nhỏ có video/audio. Kiểm tra cả chuỗi filter phối hợp, pixel format, alpha, PTS và kết quả decode được. Ghi lại exit code/log, thời gian, core version và browser.
- `ffprobe` native có thể dùng trong môi trường phát triển/CI để xác nhận artifact export. Không mặc định `ffprobe` có trong core WASM; runtime dùng API wrapper khả dụng, browser metadata, FFmpeg log hoặc demuxer nhẹ khi cần.
- Lập capability manifest theo core/build; nếu thiếu filter, thử giải pháp tương đương bằng Canvas, Web Audio, filter sẵn có hoặc đánh dấu blocker. Không tự thay core/custom build nếu chưa có phê duyệt.
- Kiểm tra hỗ trợ alpha, font Unicode, browser/codec, CORS và tải core trên Chrome/Edge/Safari (desktop/mobile nếu có). Không giả định cùng một browser có khả năng encode giống nhau trên mọi thiết bị.

## 6. Kiến trúc nâng cấp: EDL, Effect Registry và compiler

Mở rộng schema hiện tại nếu đã có cấu trúc tương đương; không tạo hai nguồn sự thật cho cùng timeline. Không bắt buộc rewrite cả `ffmpeg-pipeline.ts` để thêm registry.

```mermaid
flowchart TD
    A[Input assets + script + metadata] --> B[Manual Editing]
    A --> C[Smart Preset / rule engine]
    A -. opt-in, tương lai .-> D[AI Director hoặc local analysis]
    B --> E[EDL JSON / schema hiện có]
    C --> E
    D --> E
    E --> F[Validator + Effect Registry]
    F --> G[Capability check + memory preflight]
    G --> H[FFmpeg compiler theo scene]
    H --> I[Client render queue 06A/06B]
    I --> J[Normalize scene / combine compatible filters]
    J --> K[Ghép cảnh + audio mix + MP4]
    K --> L[QC tùy mức]
    L --> M[Preview / Download / Lưu Cloud chủ động]
```

### 6.1. Ba chế độ hoạt động

| Mode | Quyết định dựng | Chi phí API |
|---|---|---|
| Manual | Người dùng chỉnh option | 0 token mới |
| Smart Preset | Rule engine + script metadata có sẵn (Hook, Body, CTA, concept, scene tags, beat) | 0 token mới |
| AI Director (P3, tùy chọn) | Phân tích ngữ nghĩa/local model hoặc API được duyệt | Local không tốn token API; API ngoài có thể tính phí |

Mặc định giữ Mode Manual/Smart Preset. AI Director không phải dependency bắt buộc của render. Nếu được phê duyệt sau này: minh bạch chi phí và dữ liệu gửi đi, chỉ gọi khi người dùng chủ động yêu cầu, lưu EDL để render lại không gọi AI. Không tự phát sinh API trên preview, retry hay export. Tận dụng các quyết định từ upstream, không gọi lại model chỉ để sinh tham số FFmpeg.

### 6.2. EDL (Edit Decision List)

Schema cần phân biệt source time, scene output time và project output time; trim, speed mapping, reverse/freeze, transition overlap, layers, keyframes, audio routing, caption timestamps và output settings. Lưu `schemaVersion` và default để đọc project cũ không mất dữ liệu. Chỉ migration additive nếu có thể. Không ghi đè preset người dùng khi phát hiện feature unsupported.

Ví dụ minh họa (không phải schema chính thức hiện tại):

```json
{
  "schemaVersion": 2,
  "mode": "manual",
  "output": {"width": 720, "height": 1280, "fps": 24, "crf": 24},
  "scenes": [
    {
      "sceneId": "scene_2",
      "assetId": "clip_02",
      "sourceTrim": {"startSec": 0, "endSec": 8},
      "timeReference": "scene_output",
      "effects": [
        {"type": "punch_in", "enabled": true, "startSec": 1.2, "durationSec": 0.4, "scale": 1.15, "easing": "ease_in_out"},
        {"type": "keyword_caption", "enabled": true, "startSec": 1.5, "durationSec": 1.7, "text": "Chất vải dày dặn", "highlight": "dày dặn"},
        {"type": "lut_color", "enabled": false, "assetId": "approved_lut_01", "intensity": 0.65}
      ]
    }
  ],
  "audioTracks": [],
  "transitions": []
}
```

Chỉ sử dụng EDL mẫu nếu phù hợp cấu trúc repo; không bắt buộc đổi API/schema. Tính time mapping duy nhất, dùng chung preview, compiler, caption, B-roll, SFX và QC. Kiểm tra timestamp/clip bounds, finite numeric values, overlap, easing, gain, asset ownership và input size.

### 6.3. Effect Registry và compiler

Mỗi effect có ID, schema tham số, default, version, enabled, capability requirements, resource class, compatibility/order, preview, compile function, fallback, unit tests. Chỉ effect đang bật mới tạo filter/asset/job. Dùng whitelist filter/asset/biểu thức; không cho LLM hoặc người dùng truyền shell command/filtergraph tùy ý. Trong WASM dùng argv; tránh path traversal, filter injection, asset URL tùy ý và text escape lỗi.

Giữ normalize theo từng scene để giới hạn RAM; gom scale/crop/color/overlay tương thích trong cùng encode thay vì encode mỗi effect một lần. Không gộp toàn timeline vào graph khổng lồ nếu làm tăng peak memory. Tận dụng concat/copy khi tương thích và không còn filter video cần chạy. Chuẩn hóa rotation metadata, VFR, FPS, resolution, pixel format, sample rate, channel layout, timestamps; fallback silence cho clip không audio.

### 6.4. UI và dữ liệu

Giữ giao diện Agent 06B hiện có, thêm accordion Advanced theo từng nhóm, search/reset nếu cần, mặc định tắt. Thay option không render full video tự động; dùng preview nhẹ khi khả thi và debounce. Hiển thị mức độ nặng, feature không tương thích, lý do fallback; người dùng xác nhận nếu thay đổi output đáng kể. Không chỉ thêm menu: mọi option mới phải đi hết UI → schema → compile → render → preview/QC. Giữ nguyên tiếng Việt, các style/preset hiện có và luồng mobile.

## 7. Memory Safety, hiệu năng và Device Capability Manager (P0)

### 7.1. Vì sao RAM là ràng buộc chính

H.264 nén trên R2 khác kích thước frame giải mã. Ví dụ YUV420P 1080×1920×30 fps: ~89 MiB dữ liệu frame/giây; 8s ~712 MiB nếu giữ toàn bộ. RGBA tương ứng ~237 MiB/giây; 8s ~1,898 MiB. Đây là ước lượng lý thuyết, không phải peak RAM của pipeline; filter tuần tự có thể giữ ít frame hơn. WASM heap, MEMFS, JS arrays, Canvas, Blob và decoder/encoder buffer còn tạo thêm overhead. Không xem 2 GiB là ngân sách an toàn cố định cho tab. Browser có thể OOM sớm hơn, nhất là iOS.

### 7.2. Quản lý tài nguyên

- Một job độc quyền trên singleton, kể cả helper audio/06A/06B; queue có jobId, lock, trạng thái, cleanup và giới hạn kích thước. Batch mặc định tuần tự. Kiểm tra tránh race giữa render, cancel, upload và download.
- Dùng tên file MEMFS theo job/scene, dọn raw/PNG/normalized intermediates ngay sau lần dùng cuối; giữ file output cho đến khi read xong. `finally` cleanup cả success, failure, cancel. Không xóa file đang được job khác dùng.
- Giảm bản sao ArrayBuffer/Uint8Array, giải phóng Blob URL khi không dùng, bỏ reference, dọn Canvas/worker; không hứa GC hoặc WASM heap tự co ngay. Nếu memory giữ cao hoặc core lỗi, recycle instance khi không có job khác.
- `terminate()` của wrapper có thể làm core/worker phải load lại; xử lý lifecycle, hủy đúng job, reset singleton và chờ worker mới. Chạy test render lại sau cancel/crash. Không gọi terminate vô điều kiện khi Agent 06A đang dùng engine.
- Preflight dựa trên duration, resolution, FPS, layer count, pixel format, số cảnh, kích thước nguồn và nhóm filter cần buffer. Reverse/boomerang/stabilization/blur/animated overlay cần giới hạn riêng. Đặt ngưỡng từ benchmark; không tự áp số RAM đoán là an toàn.
- Giữ guard >=5 cảnh 1080p xfade và SFX/caption cap; xem lại theo dữ liệu. Nếu fallback, UI nêu rõ điều gì thay đổi và cách chọn chất lượng thấp hơn. Không tự retry vô hạn hoặc tự gọi API.
- Không load model/extra core/LUT library nếu không dùng; code splitting. Preview dùng downscale/cached segment hoặc media/Canvas khi có thể. Không bắt buộc decode/export toàn video mỗi lần sửa tham số.
- Local cache tùy chọn: key gồm content hash, EDL, core version, profile; giới hạn dung lượng, TTL/LRU, clear cache; kiểm tra storage quota và eviction. Không lưu lên R2 mặc định.

### 7.3. Device Capability Manager

Dùng feature detection (`navigator.hardwareConcurrency`, `navigator.deviceMemory` nếu có, `crossOriginIsolated`, SharedArrayBuffer, WebCodecs support, browser constraints) + benchmark nhỏ tùy chọn. Giá trị chỉ là ước lượng, không phải số nhân vật lý hay RAM còn trống của tab. Không yêu cầu quyền riêng tư mới để fingerprint thiết bị.

| Profile | Đề xuất | Hành vi |
|---|---|---|
| Lite | Single-thread, ưu tiên 720p, preview nhẹ | Giới hạn hiệu ứng nặng, không bật model |
| Standard (mặc định) | Single-thread, giữ hai preset export hiện có | Guard dựa trên số cảnh/buffer, fallback có giải thích |
| Performance (thử nghiệm) | Multi-thread hoặc WebCodecs nếu được hỗ trợ | Chỉ opt-in sau benchmark, fallback Standard |

Không tự thay đổi output đã chọn; profile đề xuất cấu hình, người dùng có quyền xác nhận/đổi. Nếu capability không xác định, chọn hành vi bảo thủ. Giữ tính năng nặng trong backlog thay vì xóa.

## 8. Multi-thread WASM, WebCodecs và công cụ bổ trợ (P3)

- Single-thread core 0.12.6 là baseline; không thay core mặc định. Multi-thread cần core tương thích, SharedArrayBuffer/cross-origin isolation; kiểm tra COOP/COEP (CDN, R2 CORS/CORP, auth popup, iframe, OAuth, third-party resources). Cân nhắc phạm vi route thử nghiệm thay vì bật toàn site. So peak RAM, CPU, render duration, browser support, fallback và chất lượng; không cam kết tăng tốc gấp đôi.
- WebCodecs là nhánh nghiên cứu, không phải thay encoder FFmpeg tức thì. Kiểm tra `VideoEncoder.isConfigSupported`, audio codec, browser, hardwareAcceleration hint (không đảm bảo GPU), demux/mux MP4, timestamps, A/V sync và cleanup `VideoFrame`. Giữ output tương thích và fallback WASM.
- NVENC/QSV/AMF chỉ giữ như lựa chọn dài hạn nếu thay kiến trúc được phê duyệt; không hỗ trợ trực tiếp trong core WASM hiện tại. Không triển khai native GPU trên Vercel Functions.

| Nhu cầu | Ứng viên | Điều kiện |
|---|---|---|
| Face/person/product tracking | MediaPipe, OpenCV.js, YOLO runtime tương thích browser | Chọn model nhỏ, test CPU/RAM/giấy phép; không tự thêm Python server |
| Segmentation | SAM 2 hoặc model nhẹ browser-compatible | Có mask sẵn trước, model tự động P3; không mặc định tải model |
| Beat/onset | Web Audio/JS DSP; Librosa trong nghiên cứu/dev nếu phù hợp | Tận dụng `audio-analyzer.ts`; không chạy Python trên web mặc định |
| Timestamp từ | Upstream timestamp, ASR hiện hữu, Whisper/WhisperX hoặc runtime local phù hợp | Không gọi API mới; local model có compute/download/license; timestamp ước lượng không gọi là chính xác |
| Voice separation | Demucs hoặc model tương đương | P3, opt-in; browser feasibility/compute/license |
| Semantic editing/QC | Rule-based trước, VLM optional | Chỉ API được người dùng phê duyệt; không gửi video tự động |
| Lip sync | Model chuyên dụng | Ngoài phạm vi lõi; backlog nghiên cứu nếu cần |
| Motion graphics phức tạp | Canvas trước, Remotion nếu cần | P3, kiểm tra license/runtime; không thay editor hiện tại |
| Timeline kéo thả | Nghiên cứu OpenCut | P3, kiểm tra API/repo thực tế; không tích hợp mặc định |
| 3D animation | Blender | Ngoài phạm vi hiện tại; nghiên cứu riêng nếu được duyệt |

Không thêm toàn bộ dependency một lần. Mô hình local không phát sinh token API nhưng vẫn tiêu thụ CPU/GPU/RAM, storage và bandwidth tải model; không bảo đảm chạy tốt trên browser hiện tại. Kiểm tra giấy phép code, model weights, font, LUT, music/SFX và asset trước khi dùng thương mại.

## 9. Chi phí và bảo toàn hạ tầng

| Hạng mục | Quy tắc |
|---|---|
| Token/API AI | 0 request AI mới cho manual, preset, preview, render, QC nhẹ; chứng minh bằng test network/log |
| Vercel | Không encode/decode/render ở server; không upload MP4 qua Functions khi R2 có sẵn; API metadata/presign vẫn tính quota |
| R2 | Giữ warning 8 GB, guard 9 GB; không lưu proxy/cache mặc định; theo dõi cả operations, dung lượng và race của quota guard |
| Neon | Chỉ lưu metadata/EDL cần thiết; không ghi DB mỗi frame hoặc mỗi thao tác preview; kiểm tra migration/ownership |
| Browser | CPU/RAM/điện/nhiệt/render time tăng theo effect thực sự dùng; UI phải responsive |
| CDN/dependency | Lazy load, pin phiên bản, kiểm tra availability và bundle; nếu muốn self-host WASM thì đề xuất riêng vì ảnh hưởng deployment/traffic |

Không yêu cầu mua dịch vụ mới, không tự nâng cấp gói. Nếu một tính năng không khả thi miễn phí trong kiến trúc này, giữ `FUTURE`, nêu chi phí/điều kiện và chờ duyệt. Không coi zero token là zero cost. Phân biệt chi phí Antigravity khi phát triển code với chi phí runtime web app.

## 10. Roadmap và deliverables

| Phase | Công việc | Gate hoàn thành |
|---|---|---|
| Audit (chưa sửa code) | Mapping từng ID, hiện trạng source và UI, runtime capabilities dự kiến, blocker, file cần sửa, phương pháp benchmark | Người dùng phê duyệt kế hoạch trước khi triển khai |
| P0 | Baseline benchmark; capability manifest; registry/EDL mở rộng tối thiểu; time mapping; lock/queue/cancel/progress; cleanup/recovery; preflight/device profile | Regression baseline qua; không có AI calls mới; render/cancel/render lại ổn định |
| P1 | Punch-in/zoom/keyframe; Freeze/Reverse/Boomerang/Time-lapse/Speed Curve; typography; LUT/controls; audio mixer/ducking extension; Smart Cut/B-roll/J/L; transition nhẹ | Mỗi ID có test và clip output; timing/quality/guard đạt yêu cầu |
| P2 | Mask/shape/compositing; audio nâng cao; QC; local proxy/cache; export extras; reframe/tracking nhẹ; transition/blur/stabilization có kiểm soát | Benchmark tài nguyên, regression mobile/desktop; opt-in heavy feature |
| P3 | Multi-thread, WebCodecs, Frame Interpolation, local ASR/segmentation/separation, AI Director, motion graphics/other tooling | Báo cáo feasibility; chỉ triển khai sau phê duyệt riêng; không ảnh hưởng baseline |

Không đợi hoàn thành cả phase mới kiểm thử. Ưu tiên trong P1: CAM01/02, TXT02, AUD01/02, CUT03–06 trước các hiệu ứng trang trí; có thể làm TIME01 sớm vì đơn giản. Các mục P2/P3 không bị xóa. Duy trì checklist trạng thái từng ID trong báo cáo thực thi, cập nhật khi phát hiện `EXISTING`.

## 11. Benchmark và Acceptance Criteria

### 11.1. Ma trận test bắt buộc

| Scenario | Input/thiết lập | Mục đích |
|---|---|---|
| B01 | 1 clip 8s, 720p/24fps và 1080p/30fps | Baseline encode, mỗi effect nhẹ |
| B02 | 3 clip ~24s, hai preset chất lượng | Giống dự án KOC hiện tại; preset/transition/overlay/audio |
| B03 | >=5 cảnh, hai preset | Guard xfade, MEMFS và fallback |
| B04 | Clip VFR, FPS/resolution khác nhau, rotation, không audio | Normalize, stream mapping, fallback |
| B05 | Reverse/Boomerang đoạn ngắn, tăng dần có giới hạn; nhiều layer; sticker/blur | Memory preflight, peak, stability |
| B06 | Tiếng Việt dài, emoji, dấu, font load lỗi, asset CORS lỗi | Caption/Canvas, fallback |
| B07 | Cancel giữa normalize/ghép/export; render lại, 06A và 06B cùng yêu cầu | Queue, ownership, cleanup, recovery |
| B08 | Render nhiều lần liên tiếp và batch tuần tự | Heap growth/cache cleanup; không leak tăng không kiểm soát |
| B09 | Upload R2 thành công/thất bại, quota, URL hết hạn, cập nhật DB lỗi | Không mất bản cũ, không tạo orphan không kiểm soát |
| B10 | Desktop Chrome/Edge, Safari macOS/iOS, Android Chrome nếu có | Compatibility và device guard |
| B11 | Manual/preset/preview/render/re-render/QC | Network audit: không phát sinh AI request mới, không upload ngầm |

Ghi commit, core version, máy/browser, input, scene duration, resolution/FPS, effect IDs, cold/warm load và thông số output. So sánh cùng input, cùng điều kiện; nếu khả thi chạy ít nhất 3 lần, báo median/range, không tuyên bố nhanh hơn chỉ dựa trên một lần. Không mở rộng benchmark đến mức cố tình làm crash thiết bị.

Chỉ số: wall-clock render duration theo stage; CPU/GPU khi công cụ đo hỗ trợ; peak memory/heap nếu đo được (nêu phạm vi, không coi JS heap là tổng RAM); tổng kích thước file MEMFS và lớn nhất, số lần encode, output size, A/V sync, duration, error rate/recovery, bundle/core/model download, API requests/token, R2 operations/storage phát sinh. Nếu browser không hỗ trợ đo peak RAM, ghi `not measurable` và dùng proxy metrics, không bịa số. Native ffprobe/CI test output khi có thể.

### 11.2. Acceptance Criteria theo chức năng

- **Baseline:** preset/option cũ, project/schema cũ, 06A/06B, video 720p/1080p, preview/download/save cloud/delete vẫn hoạt động. Tắt mọi effect mới phải giữ hành vi cũ, không yêu cầu bitwise identical nếu encoder nondeterministic. Chốt ngưỡng regression runtime/memory sau đo baseline và trước triển khai; không tự tuyên bố pass nếu chưa đo.
- **Transition:** hiệu ứng đúng chiều, offset/duration, overlap và audio continuity; test guard >=5 cảnh ở 1080p và fallback. Không gap/frame đen ngoài ý muốn.
- **Camera/keyframe:** đúng timestamp, easing, scale/crop bounds, không méo hoặc nhảy frame; chủ thể trong khung. Preview phản ánh đúng effect cuối trong sai số đã xác định.
- **Time control:** Freeze giữ đúng frame và duration; Reverse đúng thứ tự; Boomerang không trùng điểm nối ngoài thiết kế; custom ramp cập nhật duration/timing; Time-lapse đúng tốc độ; Interpolation chỉ đánh dấu hỗ trợ sau test artefact/peak.
- **Typography:** tiếng Việt đúng dấu, font, safe area/wrap; effect animation đúng start/end; word timing có nguồn hoặc label ước lượng; caption đúng sau trim/speed/overlap. Không tự vượt cap gây OOM.
- **Color:** các tham số/preset có preview, reset, intensity đúng; không sai màu sản phẩm ngoài chủ đích đã chọn; test LUT malformed và HDR metadata.
- **Audio:** gain/mute/solo đúng; ducking vẫn giảm/phục hồi tại mốc thoại; limiter không clipping; SFX đúng timestamp; không mất lời thoại; silence removal giữ A/V sync; không double-normalize.
- **Mask/compositing:** đúng alpha, shape, layer, FPS/timebase; không flicker bất thường; fallback rõ khi mask thiếu. Không tự áp segmentation nặng.
- **Smart Cut/B-roll:** audio continuity, J/L-cut đúng hướng, asset đúng nội dung, CTA không mất; không tự sinh footage/claim; rules có thể sửa thủ công.
- **QC:** sample có black/freeze/silence/blur và mẫu cố ý tương ứng, report timestamp/severity; ghi false positives; không tự sửa không an toàn. Metadata/output decode kiểm tra trước download/upload nếu phù hợp.
- **Render:** MP4 có resolution/FPS/codec/duration như config, phát được trên thiết bị hỗ trợ; target A/V sync theo baseline (ví dụ ≤1–2 frame nếu khả thi; xác nhận bằng test). Hủy và render lại không mất project, không có job chạy mồ côi.
- **Cost:** 0 API AI mới trong các flow mặc định, không render server-side, không auto upload proxy/cache, direct PUT R2 giữ nguyên. Nếu cần dịch vụ ngoài, blocker + xin duyệt.
- **Completeness:** mỗi ID phải có trạng thái, evidence file/line, test result hoặc blocker. `EXISTING` không cần code mới; `PARTIAL` chỉ mở rộng; `MISSING` phải có vertical slice; `FUTURE` phải có điều kiện triển khai lại. UI-only không được tính hoàn thành.

## 12. Báo cáo Antigravity phải trả về trước khi sửa code

Tạo báo cáo theo cấu trúc sau, không chỉ tóm tắt theo nhóm:

```text
ID | Tính năng | Status thực tế | Evidence (file:line) | Capability evidence
   | Feasibility | Phase | Phần còn thiếu | Phương án | RAM/CPU risk
   | API/infra impact | Test plan | Blocker/approval needed
```

1. Xác nhận kiến trúc và phiên bản core, luồng render, shared singleton, UI/schema/asset/cloud.
2. Mapping toàn bộ ID ở mục 4; các ID có cùng backend vẫn phải được ghi riêng để không bỏ sót tính năng. Nếu đã có hoàn toàn, loại khỏi implementation backlog nhưng giữ trong audit trail. Nếu chưa có bằng chứng, `UNVERIFIED` và nêu cách xác minh.
3. Capability inventory và kế hoạch smoke test; nếu chưa thể chạy browser, ghi rõ. Không coi FFmpeg native tại máy dev là bằng chứng filter WASM.
4. Kế hoạch file/module, thứ tự P0–P3, thay đổi schema/compatibility, chiến lược UI và fallback; giải thích nếu cần sửa code ngoài phạm vi.
5. Baseline benchmark plan, acceptance thresholds cần thống nhất, risks và rollback plan. Không commit, cài package, thay deployment hay tích hợp API khi chưa duyệt.

Sau khi người dùng duyệt mỗi phase: triển khai theo vertical slice, cập nhật mapping, chạy test, cung cấp danh sách file sửa, cách sử dụng, clip render mẫu hoặc đường dẫn local hợp lệ, benchmark trước/sau, test chưa chạy và blocker. Không tuyên bố hoàn thành chỉ vì build pass. Dừng xin duyệt nếu cần thêm chi phí, model/dependency lớn, thay đổi core/COOP/COEP, schema breaking hoặc kiến trúc khác.

## 13. Tài liệu tham khảo để Antigravity kiểm tra

- FFmpeg filters: https://ffmpeg.org/ffmpeg-filters.html
- FFmpeg CLI: https://ffmpeg.org/ffmpeg.html
- FFmpeg codecs: https://ffmpeg.org/ffmpeg-codecs.html
- FFprobe: https://ffmpeg.org/ffprobe.html
- FFmpeg.wasm docs: https://ffmpegwasm.netlify.app/docs/overview/
- FFmpeg.wasm FAQ: https://ffmpegwasm.netlify.app/docs/faq/
- WebCodecs: https://developer.mozilla.org/en-US/docs/Web/API/WebCodecs_API
- ASS tags (renderer tùy chọn): https://aegisub.org/docs/latest/ass_tags/
- OpenCut (nghiên cứu dài hạn): https://github.com/OpenCut-app/OpenCut

Các liên kết để tra cứu lúc triển khai, không phải kết quả capability test. Tài liệu V2 được tổng hợp từ V1, các ảnh menu và báo cáo audit được cung cấp trong hội thoại; chưa chạy repo, chưa benchmark thiết bị thật. Mọi nhận định triển khai/phase là đề xuất kỹ thuật có điều kiện, không phải cam kết mọi filter hoạt động trong core hiện tại.

