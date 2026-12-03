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
  - Text / Vision / QA / Creative / Social: `gemini-3.5-flash` (primary, Free Tier \$0) with automatic `runWithModelFallback` chain on 503/429/timeout -> `gemini-3-flash-preview` -> `gemini-3.5-flash-lite` -> `gemini-flash-lite-latest` (note: `gemini-2.5-flash` is deprecated 404 for new keys)
  - Image Generation (Try-on / Multi-Angle): `gemini-3.1-flash-image` (free-tier API key returns `429` without billing -> Studio supports Hybrid Manual Pro Upload for \$0 API cost)
  - Video Generation: `veo-3.0-generate-001` (Async start/poll in `/api/producer/veo`; Studio supports Copy Prompt -> Google Flow/Veo Pro -> Upload MP4 for \$0 API cost)

---

## 3. System Architecture Map

### Database (`src/db/schema.ts` — 5 Tables)
1. `koc_profiles`: Fixed KOC profile (Full-body, Face lock, Side angles up to 2, 1–4 fixed `home_backgrounds`, `character_dna`, `voice_style`, default Edge TTS voice/rate).
2. `products`: Uploaded products (`category`: `"clothing" | "dress" | "footwear"`, `image_urls`, `analysis` JSON, `spec_approved`).
3. `video_briefs`: Structured 8-part video briefs (`format`, `scenario`, `background_image_url`, `background_label`, `voiceover_script`, `status`: `draft | approved`, `scenes[]`).
4. `video_assets`: `master_try_on_image_url`, `try_on_history` (max 5, auto-cleans evicted files from R2), `qa_report`, `images_approved`, `scene_assets[]`, `voiceover_audio_url`, `final_mp4_url`.
5. `social_posts`: TikTok (hook, caption, hashtags, CTA) & Facebook (post, first comment for affiliate link).

### 5 AI Agents (`src/lib/ai/`) — On-Demand Only (Never Background Loops)
- **Agent 01 — KOC DNA Extractor** (`src/lib/ai/koc-dna.ts`): Extracts permanent `characterDna` from fixed KOC photos (`maxRetries: 1`, `AbortSignal.timeout(45_000)`; `/api/koc/extract-dna` returns clean JSON HTTP 504 on timeout and `KocSetupClient.tsx` parses responses via `parseJsonSafely`).
- **Agent 02 — Product Analyst** (`src/lib/ai/product-analyst.ts`): Vision analysis -> `patternAndDesignLock`, `englishProductLockPrompt`, and Top 3 Concept Combos.
- **Agent 03 — Creative Director** (`src/lib/ai/creative-director.ts`): Combines Product Spec + Character DNA + 3-Axis Concept (`Format × Scenario × Style`) or 1 of 6 **Viral Playbooks** (`src/lib/concept-library.ts`) -> full storyboard + Veo 3 prompts.
- **Agent 04 — Visual & Video Producer** (`src/lib/ai/video-producer.ts`):
  - `04a` Master Try-on + Feedback Loop (auto-injects `previousQaIssues` & user `regenerationNotes`).
  - `04b` AI Vision QA (split into an independent API call `/api/producer/tryon` `action: "qa"` to avoid 60s Vercel Hobby timeout).
  - `04c` Multi-Angle Keyframes (`/api/producer/angle`).
  - `04d` Veo 3 Async/Poll Render (`/api/producer/veo`, locked behind `imagesApproved`).
- **Agent 05 — Social Copywriter** (`src/lib/ai/social-writer.ts`): Generates TikTok & Facebook affiliate copy.

### Modular 6-Skill System (`src/lib/ai/skills/`) — Selective Context Injection
1. `fashion-spec.skill.ts` (Agent 02): Sub-type detection for **Dresses** (party/evening, casual/beach, office), **Clothing** (tops/blazers, bottoms, pijama/sets), and **Footwear** (heels/Mary Jane, sneakers/loafers/boots).
2. `viral-hook-pacing.skill.ts` (Agent 03): 5 high-retention 3s hooks + Vietnamese voiceover word-count pacing (~3.0 words/sec).
3. `veo-prompt-craft.skill.ts` (Agent 03 & 04): 4-layer Veo 3 9:16 Image-to-Video craft + category-specific safe micro-motion + strict no-lip-movement rule.
4. `qa-defect-rubric.skill.ts` (Agent 04b): Strict category-specific defect scoring feeding into regeneration Feedback Loop.
5. `social-policy-cro.skill.ts` (Agent 05): TikTok Shop & Facebook VN banned-word filter + platform-specific CRO CTA rules.
6. `auto-edit-pacing.skill.ts` (Auto-Edit Studio — **0 tokens**): Deterministic 1-click edit preset (`Cut/Fade`, `Speed`, text preset/position) matched to the active Brief.

### 2 Zero-Token Automation Tools
1. **Edge TTS Voiceover Studio** (`src/app/api/producer/voice/route.ts`): Free Vietnamese KOC voice (`vi-VN-HoaiMyNeural` / `vi-VN-NamMinhNeural`).
2. **Auto-Edit Video Studio** (`src/components/VideoStitcher.tsx`): Client-side HTML5 Canvas Vietnamese Unicode Text Hook overlay (3 presets: `tiktok_pill`, `viral_yellow`, `minimal_editorial`) + FFmpeg.wasm (`@ffmpeg/core@0.12.6` single-threaded UMD) for Trim, Speed, Cut/Fade, Voiceover + BGM (18%) mix, 720p/1080p export, automatic virtual RAM cleanup (`finally { deleteFile }`), and Voiceover-vs-Video duration warning.

### UI & Routes
- `/` — Lavender-Indigo Dashboard (`DashboardClient.tsx`) with R2 storage bar & product stage status.
- `/koc` — Fixed KOC AI Setup (`KocSetupClient.tsx`) with 3 equal `aspect-[3/4]` columns + 1–4 fixed room backgrounds.
- `/studio/[id]` — 5-Stage Studio (`StudioClient.tsx`) with Cosmic Dark Image/Video Studio & 3 Approval Gates (`specApproved` -> `brief.status === "approved"` -> `imagesApproved`).
- `/library` — Publishing Library (`LibraryClient.tsx`).
- `/login` — PIN lock screen.
- Client uploads (`src/lib/utils.ts`) automatically resize/compress images > 1600px / 350KB to JPEG before uploading to R2.

### Active Fixed KOC Profile (Locked in Production DB & R2)
- **KOC Name:** `Xu` · **TikTok Channel:** `Xu 1m67 Phối Đồ`
- **Persona:** 21-year-old Vietnamese woman, 1m67 / 48kg, fair rosy natural skin, long straight jet-black hair to lower chest with wispy see-through bangs, minimal no-makeup makeup look, Hanoi voice (`vi-VN-HoaiMyNeural`, `+5%`).
- **Locked Reference Assets (4 KOC photos + 3 harmonized apartment backgrounds):**
  - KOC photos: Full-body, Face front, 3/4 angle looking camera (`extra[0]`, used for Try-on & Angle), Front smile (`extra[1]`, used for Angle).
  - Home backgrounds (unified dark walnut flooring, dark walnut baseboards, warm off-white walls): `Phòng khách chính (Toàn thân)`, `Lối cửa ra vào (OOTD / Giày)`, `Góc sofa nắng nhẹ (Ngồi / Review)`.
- **Local Backup Folder:** `koc-assets/` (local-only, untracked — NEVER commit to public repo).

---

## 4. Strict Operational Rules & Quirks

1. **Windows PowerShell 5.1:** `npm` and `npx` scripts are blocked by execution policy — ALWAYS use `npm.cmd` and `npx.cmd`. Do NOT use `&&` in PowerShell 5.1; use `;` and check `$LASTEXITCODE`.
2. **Do NOT touch other projects:** Never modify or delete any unrelated projects on the user's Vercel (`bich-nguyet-ip`, `prototype`), Neon (`bich-nguyet-ip-db`, `neon-aureolin-mountain`), or Cloudflare accounts.
3. **Git Hygiene (CRITICAL):** The workspace folder may contain unrelated untracked `.md` documents (e.g., `Main_Workflow_Checklist.md`, `LIMS_Rebuild_*.md`) and local KOC media (`koc-assets/`). NEVER run blind `git add .`. Always stage specific paths (`git add src/ AGENTS.md ...`). Never commit `.env.local`, `koc-assets/`, or `docs/refs/*.mp4`.
4. **Deployment Cadence:** Prefer verifying with `npx.cmd tsc --noEmit` + `npm.cmd run build` and committing locally first; push to `origin/main` (triggering Vercel deploy) when the user asks or a batch of features is complete.
5. **Neon Drizzle Migrations:** If `drizzle-kit push` fails on Postgres 17 with `error 42P16 (column "id" is in a primary key)`, apply schema additions using idempotent `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` via `@neondatabase/serverless`.
6. **Language:** Communicate concisely in Vietnamese with clickable `file://` links.

