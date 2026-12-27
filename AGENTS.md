# AGENTS.md — AI Fashion Creative Studio (Project Memory & Rules)

> **Auto-loaded workspace context for every new Antigravity chat.**
> Keep this file updated whenever major features, domains, or model IDs change.
> **SECURITY:** NEVER put API keys, DB passwords, R2 secrets, or `STUDIO_ACCESS_PIN` values in this file (the GitHub repository is **Public**).

---

## 1. Live Deployment & Infrastructure

- **App Name:** AI Fashion Creative Studio (solo-user Vietnamese Fashion & Footwear Affiliate 9:16 video studio)
- **Live Production URL:** `https://ai-agent-aki.vercel.app/`
- **GitHub Repo (Public):** `https://github.com/hoai-thu-2108/AI-Agent` (branch: `main`)
- **Vercel Project:** Team `aki-2f8b` (`AKI`) · Project `ai-agent` · Project ID: `prj_FAfMdIIAkzpleDUdgNTYMTKplAsv`
- **Database:** Standalone Neon Postgres (`ai-agent-db`, Singapore `sin1`, Drizzle ORM)
- **Media Storage (Primary):** Cloudflare R2 bucket `fashion-ai-agent` (APAC, CORS enabled `GET, PUT, HEAD` for browser Presigned PUT & FFmpeg.wasm).
  - **Hard Free-Tier Guard (`src/lib/storage.ts`):** Warns at **8.0 GB**, hard-blocks uploads (`HTTP 403`) at **9.0 GB** (stays safely under 10 GB Free Tier = \$0). Usage check is cached for 60s and invalidated on upload/delete.
- **Media Storage (Fallback):** Vercel Blob (`ai-agent-blob`) -> Local `/public/uploads`.
- **Access Protection:** Next.js Middleware (`src/middleware.ts`) + `/login` checks `STUDIO_ACCESS_PIN` env var (set in `.env.local` & Vercel Production Secret, 30-day HttpOnly cookie).

---

## 2. Tech Stack & Verified AI Model IDs

- **Framework:** Next.js 15 (App Router, TypeScript, Tailwind CSS v4) + Drizzle ORM + `@neondatabase/serverless`
- **AI SDKs:** `@ai-sdk/google` (Vercel AI SDK) + `@google/genai`
- **Active Model IDs (`src/lib/ai/clients.ts`)** — verified via smoke test:
  - Text / Vision / QA / Creative / Social (`src/lib/ai/gemini-registry.ts` + `src/lib/ai/clients.ts` + `src/lib/ai/cloudflare-ai.ts` — Hybrid Priority Routing, strictly Free Tier \$0, `projectId:modelId` PT-reset quota tracker, Priority + In-Flight Reservation, Deep Strict Quality default ON, consecutive-timeout circuit breaker, controlled Cloudflare Text/Vision flags default OFF, and `[AI-OK]`/`[AI-FAIL]` telemetry):
    - **Deep Strict tier** (`P0/P1`, `GEMINI_DEEP_STRICT_QUALITY=true` default — stops at `gemini-3-flash-preview`, NEVER drops to Flash Lite): `gemini-4-hydrogen` (5 RPM / 20 RPD) -> `gemini-3.8-flash` -> `gemini-3.6-flash` -> `gemini-3-flash-preview`
    - **Standard / Vision-Fast tier** (`P1/P2`): `gemini-3.8-flash` -> `gemini-3.6-flash` -> `gemini-3-flash-preview` -> `gemini-3.5-flash-lite` -> `gemini-3.1-flash-lite`
    - **Lite tier** (`P2`, 500 RPD): `gemini-3.5-flash-lite` -> `gemini-3.1-flash-lite` -> `gemini-3-flash-preview` -> `gemini-3.6-flash` -> `gemini-3.8-flash`
    - Per-model `thinkingConfig` verified via live API: `4-hydrogen`/`3.8-flash`/`3.6-flash` use `thinkingLevel: "LOW"` (reject `"MINIMAL"` with HTTP 400); `3-flash-preview` & `3.1-flash-lite` use `thinkingBudget`; `3.5-flash-lite` omits `thinkingConfig` (rejects `thinkingBudget: 0` with HTTP 400).
  - Image Generation (`src/lib/ai/cloudflare-ai.ts` + `src/lib/ai/cloudflare-image.ts` + `src/lib/ai/video-producer.ts`): Shared Cloudflare Workers AI **Neuron Guard** (10k/day `00:00 UTC`, warn 8.5k, hard-block 9.5k, `429/4006` lock) behind `CLOUDFLARE_IMAGE_ENABLED` (default `false`). When disabled or exhausted, switches directly to Hybrid Manual Pro Upload (Google Flow/Whisk) — **zero fallback to paid Gemini Image**.
  - Video Generation: `veo-3.0-generate-001` (Async start/poll in `/api/producer/veo`; Studio supports Copy Prompt -> Google Flow/Veo Pro -> Upload MP4 for \$0 API cost)

---

## 3. System Architecture Map

### Database (`src/db/schema.ts` — 8 Tables)
1. `koc_profiles`: Fixed KOC profile (Full-body, Face lock, Side angles up to 2, 1–4 fixed `home_backgrounds`, `makeup_presets`, `default_nail_preset_id` — Phương án A, `character_dna`, `voice_style`, default Edge TTS voice/rate).
2. `products`: Uploaded products (`category`: `"clothing" | "dress" | "footwear"`, `image_urls`, `spec_image_urls`, `styling_items` with optional `isCollage`/`cropBox`/`cropApproved`, `analysis` JSON including `lookbookConfig` for Lookbook campaigns, `spec_approved`).
3. `video_briefs`: Structured 8-part video briefs (`format`, `scenario`, `background_image_url`, `background_label`, `makeup_preset_id`, `hair_preset_id`, `delivery_mode`, `asmr_preset`, `bgm_track_url`, `audio_beat_map`, `voiceover_script`, `status`: `draft | approved`, `scenes[]` — linh hoạt 1–6 cảnh with per-scene `hairPresetId`/`makeupPresetId`/`nailPresetId` & structured Lookbook blueprint fields).
4. `video_assets`: `master_try_on_image_url` (or Look 1 Room Anchor for Lookbook), `try_on_history` (max 5, auto-cleans evicted files from R2), `qa_report`, `images_approved`, `scene_assets[]` (including per-Look `qaReport`), `voiceover_audio_url`, `final_mp4_url`, `auto_edit_config` (V2).
5. `social_posts`: TikTok (hook, caption, hashtags, CTA) & Facebook (post, first comment for affiliate link).
6. `bgm_tracks`: Personal Trending BGM Library on Cloudflare R2 (`title`, `audio_url`, `mood_tag`, `bpm`, `beat_map_json`), managed via `/api/bgm` (includes Lookbook Ref tracks `#34`–`#36` / `ref-39..41`).
7. `koc_wardrobe`: Fixed KOC Wardrobe & Lookbook Sets (`slot`: `"full_set" | "inner_top" | "bottom" | "shoes" | "bag" | "accessory" | "other"`, `name`, `color_tags`, `style_tags`, `english_visual_lock`, `is_collage`, `crop_box` `0–1000`, `crop_approved`, `image_url`, `affiliate_url`, `price_note`, `platform`), managed via `/wardrobe`, `/api/wardrobe`, and `/api/wardrobe/analyze-sets` (AI Vision full-set lock & 2–6 Look collage splitter with EXIF-normalized `cropBox`, migrated via `drizzle/0001_lookbook_local.sql`).
8. `koc_poses`: Curated KOC Pose Reference Library (`category`: `"standing" | "walking" | "sitting" | "leaning_twist" | "upper_body"`, `camera_angle`: 5 editorial angles, `asset_type`: `"mannequin" | "depth" | "photo"`, `outfit_tags`, `note_en`, `image_url` compressed ≤1024px on R2), managed via `/poses`, `/api/poses`, and optional Vision auto-tag `/api/poses/auto-tag` (migrated via `drizzle/0002_koc_poses.sql`; paired with opt-in `video_assets.master_pose_config` & per-scene `poseRefImageUrl`/`cameraAngle`/`photoPosePresetId` in `src/lib/pose-controls.ts` + `PoseControlBar.tsx`).

### AI Agents & Automation Suite (`src/lib/ai/`) — On-Demand Only (Never Background Loops)
- **Product Ingest Agent** (`/api/products/ingest-url` + `/api/upload/from-url`): Strictly reads directly from the pasted URL (never outside search; stops with `login/verify` toast if blocked), pulls image URLs directly into R2, and supports `Ctrl+V` clipboard image paste.
- **Agent 01 — KOC DNA Extractor** (`src/lib/ai/koc-dna.ts`): Extracts permanent `characterDna` from fixed KOC photos (`maxRetries: 1`, `AbortSignal.timeout(45_000)`; `/api/koc/extract-dna` returns clean JSON HTTP 504 on timeout and `KocSetupClient.tsx` parses responses via `parseJsonSafely`).
- **Agent 02 — Product Analyst** (`src/lib/ai/product-analyst.ts`): Vision analysis -> `patternAndDesignLock`, `englishProductLockPrompt`, Top 3 Concept Combos, and 0-token auto-matching against `koc_wardrobe` (`src/lib/wardrobe-match.ts`) while preserving manual Search/Upload/Analyze.
- **Agent 03 — Progressive 3-Stage Creative Director & Multi-Set Lookbook V2** (`src/lib/ai/creative-director.ts`, `src/lib/lookbook-blueprints.ts`, `/api/products/lookbook`, `/api/products/lookbook/suggest`, `/api/products/[id]/brief/compile-image-prompts`):
  - **Chặng 1 (Stage-1 Storyboard Planner):** `POST /api/products/lookbook` & `POST /api/products/[id]/brief` generate fast lightweight Storyboards/Scripts (leaving `imagePrompt: ""` and `veoVideoPrompt: ""` in Stage 1); supports **Motion Mode** (`pose_default` vs `tiktok_dance` + `auto_by_accessories` / locked preset for Match-Cut) at 1 unified Step 2 selector for both Lookbook & Review, **Lookbook Studio V2** (`2–3`→`ref-41@v1` / `4`→`ref-40@v1` / `5–6`→`ref-39@v1`, `> 98.00/100` `scoreLookbookStoryboard`, `PATCH /api/products/lookbook` with asset-lock guard), **Nails Phương án A** + per-scene Hair/Makeup overrides, and **Self-Healing Script Critic** (`/api/products/[id]/brief/repair`).
  - **Chặng 2 (Agent 03b Image Prompt Compiler + Server Approval Gate):** `POST /api/products/[id]/brief/compile-image-prompts` compiles motion-ready `imagePrompt`s (supporting `medium_upper_body` framing for Bài #4 and stamping `imagePromptConfigFingerprint`; never mutates un-retried scenes during subset retries). `PATCH /api/products/[id]/brief` (`status = "approved"`) enforces server-side validation blocking empty `scenes`, missing `imagePrompt`, or stale preset/config drift before approving or triggering Agent 05 Social Copy.
- **Agent 04 — Visual & Video Producer + Vision Video Director (`04v`)** (`src/lib/ai/video-producer.ts`, `src/lib/wardrobe-crop.ts`, `/api/producer/vision-video-prompt`):
  - `04a` Master Try-on + Feedback Loop (Legacy Review) vs **Look 1 Room Anchor** (Lookbook 4-ref checklist + `LookbookCropModal.tsx` fail-closed `cropBox` + Agent 03b `imagePrompt` & `isMediumUpperBody` framing in `src/lib/lookbook-prompt.ts` / `body-proportion-lock.ts`).
  - `04b` AI Vision QA (`/api/producer/tryon` & `/api/producer/angle` `action: "qa"`): per-Look isolated QA persisted in `sceneAssets[].qaReport`.
  - `04c` Multi-Angle Keyframes (`/api/producer/angle`): always locks original `koc.faceImageUrl`.
  - `04v` **Vision Video Director** (`/api/producer/vision-video-prompt` — Chặng 3 on Step 3 approval via serialized queue + per-scene Step 4 re-roll): inspects the actual Step 3 photo (`angleImageUrl || masterTryOnImageUrl`) to generate 4-layer Veo 3 prompts (`veoPromptSource: "vision_from_image"`, passed verbatim by `veo-prompt-builder.ts`) with deterministic `veoPromptInputFingerprint` (image + preset + voice + BPM/beat timings), pre-write DB re-verification (`HTTP 409` on mid-flight input drift), deterministic `[VOICE DNA LOCK — XU]` post-check on `veo_lip_sync`, and strict `briefId + sceneNumber` merge guarded by `activeBriefIdRef`.
  - `04d` Veo 3 Async/Poll Render (`/api/producer/veo`, locked behind `imagesApproved`) + **Smart Bulk MP4 Auto-Scene Matcher** (`/api/producer/bulk-match`).
- **Agent 05 — Social Copywriter** (`src/lib/ai/social-writer.ts`): Generates TikTok & Facebook affiliate copy; auto-triggers in background ONLY after Brief passes server-side approval and deterministically appends main + styling affiliate links to `facebookFirstComment`.
- **Agent 06 — Auto-Director V2 & One-Click Export** (`src/lib/ai/auto-director.ts`, `VideoStitcher.tsx`): Inspects up to 5–6 clips in 2 parallel batches with 28s hard budget, supports *AI Vision* ↔ *Quick (0 token)* switch, preserves full **8s @ 1.0x Dance choreography** clamped strictly downward via `floor1` to raw MP4 metadata duration (`measuredDurationsByScene`, preserving manual trims & Pose 3.5s/5.4s logic), auto-enables **5 balanced V2 groups**, auto-generates missing Edge TTS, and triggers FFmpeg.wasm export (with *Auto-save R2* checkbox default OFF).

### Modular 8-Skill System (`src/lib/ai/skills/`) — Selective Context Injection
1. `fashion-spec.skill.ts` (Agent 02): Sub-type detection for **Dresses** (party/evening, casual/beach, office), **Clothing** (tops/blazers, bottoms, pijama/sets), and **Footwear** (heels/Mary Jane, sneakers/loafers/boots).
2. `viral-hook-pacing.skill.ts` (Agent 03 · v3): Distilled from 36 KOC refs — 8 viral 3s hooks, Hanoi *anti-hype* lexicon for Xu, selective branch injection for 3 Delivery Modes (`veo_talking_head` 18–24 pure-VN words, `voiceover_broll` ~3 words/sec, `visual_music_only` 0% speech + 2-role Text Hook).
3. `veo-prompt-craft.skill.ts` (Agent 03 & 04 · v3): Selective Veo 3 Lip-Sync (`[VOICE DNA LOCK — XU]` + Vietnamese facial articulation + chest-up framing lock) vs Closed-Lip B-roll, 5 Optional ASMR Foley presets, Show-Don't-Tell Visual Proof, Eye Gaze & Anti-AI rules.
4. `qa-defect-rubric.skill.ts` (Agent 04b): Strict category-specific defect scoring feeding into regeneration Feedback Loop.
5. `social-policy-cro.skill.ts` (Agent 05): TikTok Shop & Facebook VN banned-word filter + platform-specific CRO CTA rules.
6. `auto-edit-pacing.skill.ts` (Auto-Edit Studio · v3 — **0 tokens**): Deterministic 1-click Smart Preset syncing Agent 06A & Agent 06B (`cut` default for `veo_talking_head`, `warm_flash`, Text Timing 3.5s, Watermark, Look Badge, Auto-Caption, Auto SFX, Dynamic Ducking, Color Preset & BGM mapping from 36 refs).
7. `script-critic.skill.ts` (Creative Studio Live Quality Gate — **0 tokens**): Deterministic validator enforcing 4 Hard Constraints (1m67/48kg stats lock, anti-AI cliché filter, 14–26 word pure-VN lip-sync & chest-up check, Flow safety) with 0–100 live score; skips compiled-prompt checks during Stage-1 draft.
8. `tiktok-dance-trends.skill.ts` (Agents 03b & 04v — **0 tokens**): 4-preset curated Veo-safe TikTok dance bank (`beat_point_cheek_tap` [verified], `closeup_hand_heart_dance` [verified], `skirt_sway_joyful_bounce` [experimental], `one_hand_bag_groove` [experimental]) with outfit compatibility filtering (trousers exclude skirt-sway, handheld/shoulder bags require 1-hand preset, negation stripping `"no handbag"`/`"không túi cầm tay"`, footwear stays full-body), verified-first auto priority, BPM & `AudioBeatMap` downbeat timing alignment, and isomorphic FNV-1a fingerprints (`computeImagePromptConfigFingerprint`, `computeVisionVideoInputFingerprint`).

### 2-Agent Zero-Token Post-Production Studio (`src/lib/video/` + `public/sfx/`)
1. **Edge TTS Voiceover Studio** (`src/app/api/producer/voice/route.ts`): Free Vietnamese KOC voice (`vi-VN-HoaiMyNeural` / `vi-VN-NamMinhNeural`).
2. **Agent 06A — `AudioDirectorStudio.tsx` (0 tokens):** Manages R2 Trending BGM Library (`/api/bgm`), MP4→MP3 audio extraction, Web Audio Beat-Drop Analyzer + interactive waveform scrubber (`audioBeatMap` embedded in Step 02 *Music-First* & Step 04), Native Veo 3 audio vs Edge TTS, 4 acoustic SFX (`public/sfx/shutter|whoosh|ting|pop.mp3`), Dynamic Audio Ducking, smart leading-silence trim, and 8s/15s chorus cutter.
3. **Agent 06B — `VisualEditorStudio.tsx` V2 (0 tokens · P0–P2.4 live, P3 backlog):** Modular client-side FFmpeg.wasm studio (`src/lib/video/` — 28 modules, summary in `docs/Agent_06B_V2_P0_P2_Summary_2026-12-09.md`). Covers 1-Click Smart Preset, Camera (`CAM01–06`, `CAM10–11`), Transitions (`TR01–09`, `warm_flash`), J/L-Cut & B-roll (`CUT01–12`, `AUD12–13`), Audio Mixer/Dynamics (`AUD01–15`), Typography & Safe Area (`TXT01–16`), Color/LUT/HDR/Glow (`COL01–21`), Masking & Compositing (`MASK01–13`, max 5 layers/scene), QC & Local Export (`QC01–13`, `REN01–05`, `REN08–11`, IndexedDB `localMediaCache`), plus static **Xu Brand Logo** (`public/brand/xu-logo.png`, default ON, post-transition overlay, `1080×1920` center `(904, 1768)` / `124 px`; `720×1280` center `(603, 1179)` / `83 px`) alongside untouched Cart Watermark (`Xu 1m67 Phối Đồ ↓`). All export entry points (`Xuất MP4`, `Proxy 360p`, `Batch REN05`) share one `buildEffectiveRenderParams()` snapshot. Bridged by thin `VideoStitcher.tsx`.

### UI & Routes
- `/` — Lavender-Indigo Dashboard (`DashboardClient.tsx`) with R2 storage bar (suggests R2 cleanup ≥ 7.5 GB), Campaign Autopilot + standard creation, **Create Lookbook Video** builder (3 templates × 4 hooks), URL ingest, and Chrome/Edge extension **v2.0.0 ("Xu Flow Sidekick")** (`browser-extension/`: reads Shopee/TikTok/FB listings + `specImages`, plus 0-token **Chrome Side Panel** for copying prompts, downloading keyframes & tracking `SC-01..06` progress on Flow/Whisk/Gemini).
- `/koc` — Fixed KOC AI Setup (`KocSetupClient.tsx`) with 3 equal `aspect-[3/4]` columns + 1–4 fixed room backgrounds.
- `/wardrobe` — Fixed KOC Wardrobe (`WardrobeClient.tsx`) with `full_set` support & AI multi-set collage splitter (`/api/wardrobe/analyze-sets`).
- `/poses` — Curated KOC Pose Reference Library (`PosesClient.tsx`) with global `Ctrl+V` paste, batch upload (auto-compressed ≤1024px on R2), 0-token tagging + optional AI auto-tag (`/api/poses/auto-tag`), integrated into Step 3 Lookbook & Legacy Review via `PoseControlBar.tsx` and synced to `Xu Flow Sidekick` extension.
- `/studio/[id]` — 5-Stage Studio (`StudioClient.tsx` + dedicated `LookbookStudioPanels.tsx` & `LookbookCropModal.tsx`) with strict `isLookbookCampaign(product)` UI isolation (Lookbook Steps 01–03 render dedicated Sets List, Config + `>98` Fidelity Panel & Look 1 Room Anchor Image Studio; Legacy Review 5-stage UI stays 100% untouched) & 3 Approval Gates (`specApproved` -> `brief.status === "approved"` -> `imagesApproved`).
- `/library` — Publishing Library (`LibraryClient.tsx`) with **R2 Cleanup Advisor** (`/api/storage/cleanup` — deletes raw scene MP4s & evicted try-on history while preserving `finalMp4Url`, product/angle images & captions).
- `/login` — PIN lock screen.
- Client uploads (`src/lib/utils.ts`) automatically resize/compress images > 1600px / 350KB to JPEG before uploading to R2.

### Active Fixed KOC Profile (Locked in Production DB & R2)
- **KOC Name:** `Xu` · **TikTok Channel:** `Xu 1m67 Phối Đồ`
- **Persona:** 21-year-old Vietnamese woman, 1m67 / 48kg, fair rosy natural skin, long straight jet-black hair to lower chest with wispy see-through bangs, minimal no-makeup makeup look, Hanoi voice (`vi-VN-HoaiMyNeural`, `+5%`).
- **Locked Reference Assets (4 KOC photos + 3 harmonized apartment backgrounds):**
  - KOC photos: Full-body, Face front, 3/4 angle looking camera (`extra[0]`, used for Try-on & Angle), Front smile (`extra[1]`, used for Angle).
  - Home backgrounds (unified dark walnut flooring, dark walnut baseboards, warm off-white walls): `Phòng khách chính (Toàn thân)`, `Lối cửa ra vào (OOTD / Giày)`, `Góc sofa nắng nhẹ (Ngồi / Review)`.
- **Local Backup Folders:** `koc-assets/`, `muse-ai/` (local-only, untracked — NEVER commit to public repo).

---

## 4. Strict Operational Rules & Quirks

1. **Windows PowerShell 5.1:** `npm` and `npx` scripts are blocked by execution policy — ALWAYS use `npm.cmd` and `npx.cmd`. Do NOT use `&&` in PowerShell 5.1; use `;` and check `$LASTEXITCODE`.
2. **Do NOT touch other projects:** Never modify or delete any unrelated projects on the user's Vercel (`bich-nguyet-ip`, `prototype`), Neon (`bich-nguyet-ip-db`, `neon-aureolin-mountain`), or Cloudflare accounts.
3. **Git Hygiene (CRITICAL):** The workspace folder may contain unrelated untracked `.md` documents (e.g., `Main_Workflow_Checklist.md`, `LIMS_Rebuild_*.md`) and local KOC/test media (`koc-assets/`, `muse-ai/`). NEVER run blind `git add .`. Always stage specific paths (`git add src/ AGENTS.md ...`). Never commit `.env.local`, `koc-assets/`, `muse-ai/`, or `docs/refs/*.mp4`.
4. **Deployment Cadence:** Prefer verifying with `npx.cmd tsc --noEmit` + `npm.cmd run build` and committing locally first; push to `origin/main` (triggering Vercel deploy) when the user asks or a batch of features is complete.
5. **Neon Drizzle Migrations:** If `drizzle-kit push` fails on Postgres 17 with `error 42P16 (column "id" is in a primary key)`, apply schema additions using idempotent `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` via `@neondatabase/serverless`.
6. **Language:** Communicate concisely in Vietnamese with clickable `file://` links.
7. **FFmpeg.wasm (`@ffmpeg/core@0.12.6` UMD) Quirks:**
   - Always inspect `const code = await ffmpeg.exec(...)` and handle `code !== 0` (FFmpeg.wasm returns non-zero exit codes without throwing).
   - Static PNG fade-in requires `-loop 1 -t <dur> -i overlay.png` before `fade=t=in:st=0:d=0.25:alpha=1`.
   - `xfade` has NO `fadeorange` preset — implement warm flash via `fadewhite` + warm gradient PNG overlay.
   - Every multi-input `amix` (BGM/SFX + voice) MUST include `normalize=0` (otherwise voice volume drops by `1/N`); use `volume='if(between(t,...))':eval=frame` for Dynamic Audio Ducking instead of heavy `sidechaincompress`; cap `xfade` at `≤ 4` scenes on 1080p to prevent WASM OOM.
   - **AUD12 Silence Verification:** Never mark a segment as verified silence for TIME01 freeze using RMS alone; require conservative RMS + peak checks so low-volume speech (e.g., peak > −35 dB with low RMS) is never frozen mid-sentence.
   - **COL13 Glow on `yuv420p`:** Apply screen blend on luma only (`c0_mode=screen:c1_expr=B:c2_expr=B`) to prevent magenta chroma cast; keep `deshake` (CAM10) `rx`/`ry` ≥ `16`.
   - **Post-Transition Logo & Cache Consistency:** Always overlay `public/brand/xu-logo.png` after crop/reframe and after `xfade`/`warm_flash` so it stays stationary across transitions (never copy `koc-assets/` into `public/`). Keep `isSceneSpeaking` identical between cache-hit and cache-miss branches in `ffmpeg-pipeline.ts` and never rewrite `localMediaCache.set` on cache-hit.
   - **V2 Compatibility Guards:** Keep all P1–P2 V2 options default OFF for legacy project compatibility (except `enableBrandLogo` default ON), cap compositing at ≤ 5 layers/scene, preserve `1.0x` + `Cut` lock on Veo speaking scenes, and keep 1080p ≥ 5-scene `xfade` guard.
   - **Chrome 206 Partial-Range Cache Fix:** Wrap `@ffmpeg/util`'s `fetchFile` for remote HTTP/R2 URLs in `src/lib/video/ffmpeg-pipeline.ts` with `fetch(url, { cache: "no-store", mode: "cors" })` + `/api/media/download` fallback (prevents `net::ERR_CACHE_OPERATION_NOT_SUPPORTED` when `<video>` 206 range cache collides with full `fetch()`), keeping parameter type strictly `string | File | Blob`.
8. **Veo 3 Native Vietnamese Lip-Sync, Start-Frame Physics & Selective Skill Injection:**
   - Restrict `veo_lip_sync` speaking scenes to **chest-up medium close-up** (`imagePrompt` locked chest-up), **18–24 pure Vietnamese words** (hard cap 26, zero abbreviations/English tokens like `2xx`, `ko`, `OOTD`, `freesize`), always embed `[VOICE DNA LOCK — XU]`, and lock `1.0x` speed + `cut` transition in Auto-Edit.
   - **Image-to-Video Start-Frame Physics:** Never author a `veoVideoPrompt` whose `0.0s` action contradicts the Step 3 keyframe Start Frame (e.g., KOC standing center-frame in the image while prompting `"0.0-1.3s: walks from left doorway to center"`). Start-Frame composition and opening Veo motion must match physically.
   - Always use **selective branch injection** in `src/lib/ai/skills/` (inject only the active `deliveryMode` and `asmrPreset` branch).
9. **Creative Knowledge Base (Local Refs):** Single source of truth for KOC hooks, Hanoi anti-hype lexicon, lip-sync & ASMR is `docs/refs/KOC_24_Refs_Creative_Knowledge_Base.md` (39 refs total) + empirical Lookbook 3-template spec in `docs/refs/Lookbook_3_Templates_Deep_Analysis.md` (`ref-39.mp4` `@mania.cutie`, `ref-40.mp4` `@heynew_girl4`, `ref-41.mp4` `@quinneeeee`); keep `docs/refs/*.mp4`, `*.mp3`, `*.m4a` strictly untracked.
10. **Vercel Hobby 60s Timeout Guard (Gemini Vision / Video & Fallback Chains):** Every `@google/genai` call inside `runWithKeyAndModelFallback` (e.g., `src/lib/ai/auto-director.ts`) MUST forward `abortSignal: signal` in `config` and wrap multi-clip Vision inspection in a hard `Promise.race` budget (≤ 28s), with graceful fallback to 0-token Smart Preset + Beat Map (both server-side and client-side retry with `skipVision: true` on HTTP 502/503/504). Serverless routes calling `runWithModelFallback` MUST set `maxRetries: 0`, `perModelTimeoutMs ≤ 18_000`, and `totalBudgetMs ≤ 45_000` so fallback chains never exceed Vercel Hobby's 60s hard ceiling.
11. **Zod Schema Resilience for `generateObject`:** Never put brittle `.int().min().max()` or `.max(N)` array constraints on LLM fields that prompts discuss in decimals or ranges (e.g., `durationSec` when templates mention `2.5s` / `2.8–3.2s` → causes `No object generated: response did not match schema`). Use permissive `z.number().optional()` / `z.array(z.string()).optional().default([])` and normalize/clamp deterministically in TypeScript after parsing.
12. **Strict Direct-Link Ingest Policy (`/api/products/ingest-url`):** NEVER fall back to Google Search or external sources when a marketplace URL blocks server fetch or requires login/CAPTCHA. Always stop immediately and surface a clear `login/verify` warning toast to the user.
13. **Protected Shared Media on R2 (`DELETE /api/products/[id]` & `DELETE /api/wardrobe/[id]`):** Always protect all URLs belonging to `koc_profiles` and `koc_wardrobe` when deleting a campaign (including Lookbook campaigns that preview wardrobe images). When deleting a wardrobe row split from a multi-set collage, only delete the R2 object if no other `koc_wardrobe` row still references that `imageUrl`.
14. **Git Commit Approval Gate:** Keep changes local after `npx.cmd tsc --noEmit` + `npm.cmd run build` and only run `git commit` / `git push` after the user explicitly approves.
15. **Lookbook V2 Guardrails & Safe Client Parsing:**
    - **Fail-Closed `cropBox` (`0–1000` EXIF-normalized):** Never silently send raw multi-set collage images to Flow, QA, or Angle when `cropBox` is missing or `cropApproved !== true`.
    - **Fail-Closed Storyboard Regeneration Guard:** `checkLookbookRegenerateBlocked(asset)` MUST block `PATCH /api/products/lookbook` (`HTTP 409`) and disable Template/Hook/Intro controls in `LookbookStep2ConfigPanel` whenever the brief already has images, QA, clips, voiceover, final MP4, or `imagesApproved` (prevents `sceneNumber` shifts from misaligning existing media).
    - **Clean Makeup & Nail Resolution:** Always use `filterCleanMakeupPresets()` when listing KOC makeup presets (so legacy `__default_nail__` markers never leak into Review UI) and `getKocDefaultNailPresetId(makeupPresets, defaultNailPresetId)` for backward-compatible default nail lookup.
    - **Makeup/Hair Propagation & QA Identity Lock:** Always pass effective `makeupPreset` & `hairPreset` into Lookbook/Review image generation, Vision QA (`evaluateTryOnFidelity`), `fullFixedPrompt`, and `PATCH /api/products/lookbook`. QA locks **bone structure & facial landmarks** against bare-face `koc.faceImageUrl` and NEVER penalizes `kocIdentityMatch` for intentional bold/Western makeup or hairstyle; never let bare-face `characterDna` override an active preset.
    - **Lookbook 4-Ref Face Lock Order:** Always pass `image 0` = KOC Face, `image 1` = KOC Full-Body, `image 2` = Cropped Outfit, `image 3` = Look 1 Room Anchor.
    - **Concurrent Per-Scene JSONB Safety:** Never fire parallel read-modify-write requests mutating `video_assets.sceneAssets` or `video_briefs.scenes` (race condition overwrites other scenes' QA/prompts); use a single atomic DB write or serialized queue for batch QA, and track per-scene loading state as `number[]` (never a single `number | null`).
    - **504 HTML Safe Parsing:** Client API handlers (`handleMasterTryOn`, `handleQaAngle`, etc.) MUST read `res.text()` + `try/catch JSON.parse` so Vercel Hobby HTTP 504 HTML timeouts display a clean Vietnamese retry error and always exit loading state.

