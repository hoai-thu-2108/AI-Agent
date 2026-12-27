import { and, eq, isNull, sql, type SQL } from "drizzle-orm";
import { getDb } from "@/db";
import {
  videoAssets,
  videoBriefs,
  type VideoAsset,
  type VideoBrief,
} from "@/db/schema";
import type { SceneAsset, VideoBriefScene } from "@/types/agent";

export class OptimisticLockConflictError extends Error {
  readonly status = 409;
  constructor(message = "Dữ liệu vừa được cập nhật ở lượt khác — vui lòng thử lại.") {
    super(message);
    this.name = "OptimisticLockConflictError";
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Strict allowlist of editable scene fields for isolated `scenePatch` writes (R02).
 * Structural/identity fields (`sceneNumber`, `sceneRole`, `assignedWardrobeItemId`,
 * `assignedOutfitLabel`, `title`, `actionBeats`, `framingEnum`, `cameraAxisEnum`)
 * are intentionally excluded so patch endpoints can never corrupt Lookbook topology.
 */
export const ALLOWED_SCENE_PATCH_KEYS = [
  "veoVideoPrompt",
  "imagePrompt",
  "actionDescription",
  "expressionAndGaze",
  "cameraMovement",
  "microActions",
  "beatSyncCue",
  "recommendedClipSec",
  "motionPlan",
  "actingPlan",
  "promptSource",
  "makeupPresetId",
  "hairPresetId",
  "nailPresetId",
  "actingMode",
  "motionMode",
  "trendSelectionMode",
  "trendPresetId",
  "veoPromptSource",
  "veoPromptInputFingerprint",
  "imagePromptConfigFingerprint",
  "asmrPreset",
  "speakingMode",
  "voice",
  "onScreenText",
  "shotType",
  "durationSec",
  "poseRefImageUrl",
  "poseRefId",
  "poseRefAssetType",
  "cameraAngle",
  "photoPosePresetId",
] as const;

export type AllowedScenePatchKey = (typeof ALLOWED_SCENE_PATCH_KEYS)[number];

const ALLOWED_SCENE_PATCH_SET = new Set<string>(ALLOWED_SCENE_PATCH_KEYS);

export function sanitizeAllowedScenePatch(
  rawPatch: Record<string, unknown> | Partial<VideoBriefScene> | null | undefined
): Partial<VideoBriefScene> {
  if (!rawPatch || typeof rawPatch !== "object" || Array.isArray(rawPatch)) {
    return {};
  }
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(rawPatch)) {
    if (!ALLOWED_SCENE_PATCH_SET.has(key)) continue;
    if (value === undefined) continue;
    if (key === "durationSec") {
      const n = Number(value);
      if (Number.isFinite(n) && n >= 1 && n <= 12) {
        clean[key] = Math.round(n * 100) / 100;
      }
      continue;
    }
    if (key === "recommendedClipSec") {
      if (value === 4 || value === 6 || value === 8) {
        clean[key] = value;
      }
      continue;
    }
    if (key === "promptSource") {
      if (value === "ai" || value === "user_edited") {
        clean[key] = value;
      }
      continue;
    }
    if (key === "veoPromptSource") {
      if (
        value === "draft" ||
        value === "vision_from_image" ||
        value === "user_edited"
      ) {
        clean[key] = value;
      }
      continue;
    }
    if (key === "motionMode") {
      if (value === "pose_default" || value === "tiktok_dance") {
        clean[key] = value;
      }
      continue;
    }
    clean[key] = value;
  }
  return clean as Partial<VideoBriefScene>;
}

export interface MediaLockStatus {
  locked: boolean;
  reasonVi: string | null;
}

/**
 * Write-time media lock check for a specific scene (R02).
 * Blocks prompt/motion mutation once images are approved, the scene already has a
 * video/Veo render job, or a final stitched MP4 exists.
 */
export function checkSceneMediaLock(
  asset: Pick<VideoAsset, "imagesApproved" | "sceneAssets" | "finalMp4Url"> | null | undefined,
  sceneNumber: number,
  opts?: { allowPresetOnlyWhenImagesNotApproved?: boolean }
): MediaLockStatus {
  if (!asset) return { locked: false, reasonVi: null };
  if (asset.finalMp4Url) {
    return {
      locked: true,
      reasonVi: "Chiến dịch đã xuất video hoàn chỉnh — không thể ghi đè prompt cảnh vào DB.",
    };
  }
  if (asset.imagesApproved) {
    return {
      locked: true,
      reasonVi: "Bộ ảnh đã được duyệt khóa — không thể ghi đè prompt cảnh vào DB. Bản sửa của bạn vẫn được giữ để Copy.",
    };
  }
  const sa = (asset.sceneAssets ?? []).find((item) => item.sceneNumber === sceneNumber);
  if (sa?.videoUrl || sa?.veoOperationName) {
    return {
      locked: true,
      reasonVi: `Cảnh SC-0${sceneNumber} đã có clip nguồn hoặc đang render Veo — không thể ghi đè prompt vào DB.`,
    };
  }
  void opts;
  return { locked: false, reasonVi: null };
}

/**
 * Write-time media lock check for whole-brief mutations (e.g., AI repair).
 */
export function checkBriefMediaLock(
  asset: Pick<VideoAsset, "imagesApproved" | "sceneAssets" | "finalMp4Url"> | null | undefined
): MediaLockStatus {
  if (!asset) return { locked: false, reasonVi: null };
  if (asset.finalMp4Url) {
    return {
      locked: true,
      reasonVi: "Chiến dịch đã xuất video hoàn chỉnh — không thể ghi đè kịch bản.",
    };
  }
  if (asset.imagesApproved) {
    return {
      locked: true,
      reasonVi: "Bộ ảnh đã được duyệt khóa — không thể ghi đè kịch bản vào DB.",
    };
  }
  const hasAnyClip = (asset.sceneAssets ?? []).some(
    (sa) => Boolean(sa.videoUrl || sa.veoOperationName)
  );
  if (hasAnyClip) {
    return {
      locked: true,
      reasonVi: "Chiến dịch đã có clip nguồn — không thể ghi đè toàn bộ kịch bản vào DB.",
    };
  }
  return { locked: false, reasonVi: null };
}

export type VideoAssetAtomicDecision<TResult> =
  | {
      skip: true;
      result: TResult;
    }
  | {
      skip?: false;
      nextSceneAssets: SceneAsset[];
      nextMasterTryOnImageUrl?: string | null;
      result: TResult;
    };

/**
 * R01: Optimistic Compare-And-Swap (CAS) update for `video_assets.sceneAssets`
 * using exact Postgres JSONB equality (`scene_assets = <snapshot>::jsonb`) with bounded retries.
 * Prevents lost updates when concurrent Angle QA / Motion QA / Upload / Veo poll requests
 * touch different scenes at the same time.
 */
export async function updateVideoAssetAtomic<TResult>(params: {
  assetId: number;
  maxRetries?: number;
  computeNext: (
    latestAsset: VideoAsset
  ) => VideoAssetAtomicDecision<TResult> | Promise<VideoAssetAtomicDecision<TResult>>;
  /** Optional test-only delay between read and CAS UPDATE to deterministically exercise contention */
  beforeWriteDelayMs?: number;
}): Promise<{
  videoAsset: VideoAsset | null;
  result: TResult | null;
  skipped: boolean;
  attempts: number;
}> {
  const db = getDb();
  const maxRetries = Math.max(1, params.maxRetries ?? 6);

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    const [latest] = await db
      .select()
      .from(videoAssets)
      .where(eq(videoAssets.id, params.assetId))
      .limit(1);

    if (!latest) {
      return { videoAsset: null, result: null, skipped: true, attempts: attempt };
    }

    const decision = await params.computeNext(latest);
    if (decision.skip) {
      return {
        videoAsset: latest,
        result: decision.result,
        skipped: true,
        attempts: attempt,
      };
    }

    if (params.beforeWriteDelayMs && attempt === 1) {
      await sleep(params.beforeWriteDelayMs);
    }

    const snapshotJson = JSON.stringify(latest.sceneAssets ?? []);
    const masterChanged = decision.nextMasterTryOnImageUrl !== undefined;
    const whereConditions = [
      eq(videoAssets.id, latest.id),
      sql`${videoAssets.sceneAssets} = ${snapshotJson}::jsonb`,
      ...(masterChanged
        ? [
            latest.masterTryOnImageUrl === null
              ? isNull(videoAssets.masterTryOnImageUrl)
              : eq(videoAssets.masterTryOnImageUrl, latest.masterTryOnImageUrl),
          ]
        : []),
    ];

    const [updated] = await db
      .update(videoAssets)
      .set({
        sceneAssets: decision.nextSceneAssets,
        ...(masterChanged
          ? { masterTryOnImageUrl: decision.nextMasterTryOnImageUrl }
          : {}),
        updatedAt: new Date(),
      })
      .where(and(...whereConditions))
      .returning();

    if (updated) {
      return {
        videoAsset: updated,
        result: decision.result,
        skipped: false,
        attempts: attempt,
      };
    }

    // Contention detected — brief jittered backoff before re-reading and re-merging
    await sleep(15 + Math.floor(Math.random() * 25) * attempt);
  }

  throw new OptimisticLockConflictError(
    "Tài nguyên sceneAssets đang được cập nhật đồng thời quá nhiều lượt. Vui lòng thử lại."
  );
}

export type VideoBriefSetValues = Partial<{
  playbookId: string | null;
  sceneCount: number | null;
  customNotes: string | null;
  aestheticStyle: string;
  targetAudience: string;
  conceptSummary: string;
  hook3s: string;
  cta: string;
  voiceoverScript: string | null;
  deliveryMode: VideoBrief["deliveryMode"];
  asmrPreset: VideoBrief["asmrPreset"];
  bgmTrackUrl: string | null;
  audioBeatMap: VideoBrief["audioBeatMap"];
  totalDurationSec: number;
  backgroundImageUrl: string | null;
  backgroundLabel: string | null;
  makeupPresetId: string | null;
  hairPresetId: string | null;
  status: VideoBrief["status"];
  scenes: VideoBriefScene[];
}>;

export type VideoBriefMediaUnlockRequirement =
  | { scope: "scene"; sceneNumber: number }
  | { scope: "brief" };

export type VideoBriefAtomicDecision<TResult> =
  | {
      skip: true;
      result: TResult;
    }
  | {
      skip?: false;
      setValues: VideoBriefSetValues;
      result: TResult;
    };

function buildBriefSetAssignments(setValues: VideoBriefSetValues): SQL[] {
  const assignments: SQL[] = [];
  if (setValues.playbookId !== undefined) {
    assignments.push(sql`playbook_id = ${setValues.playbookId}`);
  }
  if (setValues.sceneCount !== undefined) {
    assignments.push(sql`scene_count = ${setValues.sceneCount}`);
  }
  if (setValues.customNotes !== undefined) {
    assignments.push(sql`custom_notes = ${setValues.customNotes}`);
  }
  if (setValues.aestheticStyle !== undefined) {
    assignments.push(sql`aesthetic_style = ${setValues.aestheticStyle}`);
  }
  if (setValues.targetAudience !== undefined) {
    assignments.push(sql`target_audience = ${setValues.targetAudience}`);
  }
  if (setValues.conceptSummary !== undefined) {
    assignments.push(sql`concept_summary = ${setValues.conceptSummary}`);
  }
  if (setValues.hook3s !== undefined) {
    assignments.push(sql`hook_3s = ${setValues.hook3s}`);
  }
  if (setValues.cta !== undefined) {
    assignments.push(sql`cta = ${setValues.cta}`);
  }
  if (setValues.voiceoverScript !== undefined) {
    assignments.push(sql`voiceover_script = ${setValues.voiceoverScript}`);
  }
  if (setValues.deliveryMode !== undefined) {
    assignments.push(sql`delivery_mode = ${setValues.deliveryMode}`);
  }
  if (setValues.asmrPreset !== undefined) {
    assignments.push(sql`asmr_preset = ${setValues.asmrPreset}`);
  }
  if (setValues.bgmTrackUrl !== undefined) {
    assignments.push(sql`bgm_track_url = ${setValues.bgmTrackUrl}`);
  }
  if (setValues.audioBeatMap !== undefined) {
    assignments.push(
      setValues.audioBeatMap === null
        ? sql`audio_beat_map = NULL`
        : sql`audio_beat_map = ${JSON.stringify(setValues.audioBeatMap)}::jsonb`
    );
  }
  if (setValues.totalDurationSec !== undefined) {
    assignments.push(sql`total_duration_sec = ${setValues.totalDurationSec}`);
  }
  if (setValues.backgroundImageUrl !== undefined) {
    assignments.push(sql`background_image_url = ${setValues.backgroundImageUrl}`);
  }
  if (setValues.backgroundLabel !== undefined) {
    assignments.push(sql`background_label = ${setValues.backgroundLabel}`);
  }
  if (setValues.makeupPresetId !== undefined) {
    assignments.push(sql`makeup_preset_id = ${setValues.makeupPresetId}`);
  }
  if (setValues.hairPresetId !== undefined) {
    assignments.push(sql`hair_preset_id = ${setValues.hairPresetId}`);
  }
  if (setValues.status !== undefined) {
    assignments.push(sql`status = ${setValues.status}`);
  }
  if (setValues.scenes !== undefined) {
    assignments.push(sql`scenes = ${JSON.stringify(setValues.scenes)}::jsonb`);
  }
  return assignments;
}

/**
 * R02: Optimistic Compare-And-Swap (CAS) update for `video_briefs`
 * verifying `productId` ownership, exact `scenes` JSONB snapshot equality, AND
 * (when `requireMediaUnlocked` is specified) atomically serializing against
 * `video_assets` via a PostgreSQL `MATERIALIZED ... FOR SHARE` CTE inside the
 * exact same SQL `UPDATE` statement so a concurrent `approve_images` or clip upload
 * can NEVER interleave between lock check and brief write.
 */
export async function updateVideoBriefAtomic<TResult>(params: {
  briefId: number;
  productId?: number | null;
  maxRetries?: number;
  requireMediaUnlocked?: VideoBriefMediaUnlockRequirement;
  computeNext: (
    latestBrief: VideoBrief
  ) => VideoBriefAtomicDecision<TResult> | Promise<VideoBriefAtomicDecision<TResult>>;
  beforeWriteDelayMs?: number;
  /** Optional deterministic synchronization barrier invoked after read & before atomic SQL write */
  onBeforeAtomicWrite?: (attempt: number) => Promise<void> | void;
}): Promise<{
  brief: VideoBrief | null;
  result: TResult | null;
  skipped: boolean;
  attempts: number;
}> {
  const db = getDb();
  const maxRetries = Math.max(1, params.maxRetries ?? 5);

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    const [latest] = await db
      .select()
      .from(videoBriefs)
      .where(eq(videoBriefs.id, params.briefId))
      .limit(1);

    if (
      !latest ||
      (typeof params.productId === "number" &&
        Number.isFinite(params.productId) &&
        params.productId > 0 &&
        latest.productId !== params.productId)
    ) {
      return { brief: null, result: null, skipped: true, attempts: attempt };
    }

    const decision = await params.computeNext(latest);
    if (decision.skip) {
      return {
        brief: latest,
        result: decision.result,
        skipped: true,
        attempts: attempt,
      };
    }

    if (params.onBeforeAtomicWrite) {
      await params.onBeforeAtomicWrite(attempt);
    }
    if (params.beforeWriteDelayMs && attempt === 1) {
      await sleep(params.beforeWriteDelayMs);
    }

    const snapshotScenesJson = JSON.stringify(latest.scenes ?? []);
    const hasProductFilter =
      typeof params.productId === "number" &&
      Number.isFinite(params.productId) &&
      params.productId > 0;

    if (params.requireMediaUnlocked) {
      const assignments = buildBriefSetAssignments(decision.setValues);
      if (assignments.length === 0) {
        return {
          brief: latest,
          result: decision.result,
          skipped: true,
          attempts: attempt,
        };
      }

      const sceneClipLockPredicate =
        params.requireMediaUnlocked.scope === "scene"
          ? sql`EXISTS (
              SELECT 1
              FROM jsonb_array_elements(COALESCE(al.scene_assets, '[]'::jsonb)) sa
              WHERE (sa->>'sceneNumber')::int = ${params.requireMediaUnlocked.sceneNumber}
                AND (
                  NULLIF(BTRIM(COALESCE(sa->>'videoUrl', '')), '') IS NOT NULL
                  OR NULLIF(BTRIM(COALESCE(sa->>'veoOperationName', '')), '') IS NOT NULL
                )
            )`
          : sql`EXISTS (
              SELECT 1
              FROM jsonb_array_elements(COALESCE(al.scene_assets, '[]'::jsonb)) sa
              WHERE NULLIF(BTRIM(COALESCE(sa->>'videoUrl', '')), '') IS NOT NULL
                 OR NULLIF(BTRIM(COALESCE(sa->>'veoOperationName', '')), '') IS NOT NULL
            )`;

      const productWhereSql = hasProductFilter
        ? sql`AND vb.product_id = ${params.productId}`
        : sql``;

      const execRes = await db.execute(sql`
        WITH asset_lock AS MATERIALIZED (
          SELECT id, images_approved, final_mp4_url, scene_assets
          FROM video_assets
          WHERE brief_id = ${latest.id}
          FOR SHARE
        )
        UPDATE video_briefs vb
        SET ${sql.join(assignments, sql`, `)}
        WHERE vb.id = ${latest.id}
          ${productWhereSql}
          AND vb.scenes = ${snapshotScenesJson}::jsonb
          AND NOT EXISTS (
            SELECT 1
            FROM asset_lock al
            WHERE al.images_approved = true
               OR NULLIF(BTRIM(COALESCE(al.final_mp4_url, '')), '') IS NOT NULL
               OR ${sceneClipLockPredicate}
          )
        RETURNING vb.id
      `);

      const updatedRows = Array.isArray(execRes.rows) ? execRes.rows : [];
      if (updatedRows.length > 0) {
        const updatedBrief: VideoBrief = {
          ...latest,
          ...decision.setValues,
        };
        return {
          brief: updatedBrief,
          result: decision.result,
          skipped: false,
          attempts: attempt,
        };
      }

      // 0 rows updated: either media was just locked OR another tab modified `scenes`.
      // Next iteration immediately re-reads both tables in `computeNext` and returns locked/conflict cleanly!
      await sleep(15 + Math.floor(Math.random() * 25) * attempt);
      continue;
    }

    const whereConditions = [
      eq(videoBriefs.id, latest.id),
      ...(hasProductFilter ? [eq(videoBriefs.productId, params.productId!)] : []),
      sql`${videoBriefs.scenes} = ${snapshotScenesJson}::jsonb`,
    ];

    const [updated] = await db
      .update(videoBriefs)
      .set(decision.setValues)
      .where(and(...whereConditions))
      .returning();

    if (updated) {
      return {
        brief: updated,
        result: decision.result,
        skipped: false,
        attempts: attempt,
      };
    }

    await sleep(15 + Math.floor(Math.random() * 25) * attempt);
  }

  throw new OptimisticLockConflictError(
    "Kịch bản vừa được cập nhật đồng thời ở tab khác. Bản nháp của bạn vẫn được giữ — vui lòng đối chiếu trước khi lưu."
  );
}
