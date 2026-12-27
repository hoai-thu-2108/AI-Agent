import { zodSchema } from "ai";
import { z } from "zod";
import {
  AI_MODELS,
  buildGenAiThinkingConfig,
  getGenAiClient,
  getGeminiApiKey,
  getRecommendedMaxOutputTokens,
  runCloudflareStructuredObject,
  runWithKeyAndModelFallback,
} from "./clients";
import {
  getQaDefectRubricSkill,
  getTryOnPromptCraftSkill,
  isUpperBodyOnlyFraming,
} from "./skills";
import {
  buildEffectiveDanceOutfitLock,
  filterStylingItemsForDance,
} from "./skills/tiktok-dance-trends.skill";
import {
  buildCameraFramingDirective,
  buildKocBodyProportionLockDirective,
  extractSingleMomentExpressionForStill,
  isCustomUploadedBackground,
} from "./body-proportion-lock";
import {
  generateCloudflareFluxImage,
  isCloudflareImageConfigured,
  type CloudflareFluxReferenceImage,
} from "./cloudflare-image";
import { fetchMediaAsBase64, uploadMediaBuffer } from "@/lib/storage";
import { getScenarioMeta } from "@/lib/concept-library";
import {
  buildConciseQaFixDirectives,
  softenGlassSkinDirective,
  stripWardrobePositionTag,
} from "@/lib/lookbook-prompt";
import { applyPoseAndAngleToPrompt } from "@/lib/pose-controls";
import type {
  ImageMotionReadinessCheck,
  ImageMotionReadinessReport,
  ImageReadinessStatus,
  ProductAnalysis,
  ProductCategory,
  ScenePoseControl,
  StylingAccessoryItem,
  TryOnQaCriteriaDetails,
  TryOnQaReport,
  VideoBriefScene,
} from "@/types/agent";

const QaCriterionDetailSchema = z.object({
  score: z.number().int().min(0).max(100),
  reason: z
    .string()
    .describe(
      "Lý do sai lệch cụ thể bằng tiếng Việt nếu score < 100; để chuỗi rỗng '' nếu score === 100"
    ),
  fixPrompt: z
    .string()
    .describe(
      "Câu lệnh sửa lỗi ngắn gọn bằng tiếng Anh để ghép thẳng vào prompt tạo lại Try-on nếu score < 100; để chuỗi rỗng '' nếu score === 100"
    ),
});

const MotionCheckSchema = z
  .object({
    status: z.string().optional(),
    evidence: z.string().optional(),
  })
  .optional();

const MotionReadinessSchema = z
  .object({
    readyForVideo: z.boolean().optional(),
    summaryVi: z.string().optional(),
    observedPose: z.string().optional(),
    observedGaze: z.string().optional(),
    observedHands: z.string().optional(),
    observedFeet: z.string().optional(),
    checks: z
      .object({
        skinToneAndTexture: MotionCheckSchema,
        lightingAndBackground: MotionCheckSchema,
        footGroundContact: MotionCheckSchema,
        posePlausibility: MotionCheckSchema,
        expressionNaturalness: MotionCheckSchema,
        handObjectInteraction: MotionCheckSchema,
        openingMotionFit: MotionCheckSchema,
        handsFreeForDance: MotionCheckSchema,
      })
      .optional(),
    suggestedMotionAdjustmentVi: z.string().optional(),
  })
  .optional();

const TryOnQaSchema = z.object({
  overallScore: z.number().int().min(0).max(100),
  passed: z
    .boolean()
    .describe("true nếu overallScore >= 80 và họa tiết/thiết kế khớp chuẩn"),
  kocIdentityMatch: z
    .number()
    .int()
    .min(0)
    .max(100)
    .describe("Độ giống khuôn mặt, tóc và dáng của KOC cố định"),
  patternAndPrintMatch: z
    .number()
    .int()
    .min(0)
    .max(100)
    .describe("Độ chính xác của họa tiết, hoa văn, logo, đường may so với sản phẩm gốc"),
  silhouetteAndCutMatch: z
    .number()
    .int()
    .min(0)
    .max(100)
    .describe("Độ chuẩn của phom dáng, cổ áo, tay áo, chiều dài hoặc dáng giày"),
  colorAccuracy: z.number().int().min(0).max(100),
  stylingAndAccessoriesMatch: z
    .number()
    .int()
    .min(0)
    .max(100)
    .optional()
    .describe(
      "Độ khớp màu sắc, chất liệu và kiểu dáng của đồ phối & phụ kiện đi kèm (chấm khi có danh sách đồ phối)"
    ),
  criteriaDetails: z
    .object({
      kocIdentity: QaCriterionDetailSchema,
      patternAndPrint: QaCriterionDetailSchema,
      silhouetteAndCut: QaCriterionDetailSchema,
      colorAccuracy: QaCriterionDetailSchema,
      stylingAndAccessories: QaCriterionDetailSchema.optional(),
    })
    .describe(
      "Chi tiết chấm điểm kèm lý do tiếng Việt (reason) và câu lệnh sửa lỗi tiếng Anh (fixPrompt) cho từng tiêu chí"
    ),
  issues: z
    .array(z.string())
    .describe("Các lỗi sai lệch cụ thể bằng tiếng Việt (nếu có, để trống nếu chuẩn)"),
  verdict: z
    .string()
    .describe("Kết luận ngắn gọn bằng tiếng Việt: nên duyệt hay tạo lại"),
  fullFixedPrompt: z
    .string()
    .describe(
      "Nếu overallScore < 85 hoặc có bất kỳ lỗi nào: viết 1 FULL FIXED PROMPT tiếng Anh hoàn chỉnh (ready-to-paste vào Google Flow / Whisk) để tạo lại TỪ ĐẦU bằng Ảnh KOC gốc + Ảnh sản phẩm gốc (tuyệt đối KHÔNG sửa đè lên ảnh lỗi), đã vá chặt toàn bộ các điểm sai lệch về mặt KOC, họa tiết, form dáng, màu sắc và đồ phối. Để chuỗi rỗng nếu ảnh đã đạt chuẩn >= 85 không có lỗi."
    ),
  motionReadiness: MotionReadinessSchema.describe(
    "Đánh giá bổ sung độ tự nhiên và khả năng bắt đầu chuyển động video từ ảnh tĩnh (chỉ nêu bằng chứng nhìn thấy, đánh dấu occluded nếu chân/tay bị khuất)"
  ),
  bodyProportionQa: z
    .object({
      score: z.number().optional().default(0),
      measurementMethodVi: z.string().optional().default(""),
      verifiedMeasurementsVi: z.string().optional().default(""),
      visionEstimateNoteVi: z.string().optional().default(""),
      unevaluatedReasonVi: z.string().optional().default(""),
      visibleLandmarks: z.array(z.string()).optional().default([]),
      occludedLandmarks: z.array(z.string()).optional().default([]),
      issues: z.array(z.string()).optional().default([]),
      fixPrompt: z.string().optional().default(""),
    })
    .optional()
    .nullable()
    .describe(
      "Chấm điểm RIÊNG độ khớp tỷ lệ cơ thể KOC Xu (1m67/48kg) so với ảnh full-body gốc (ngưỡng đạt > 95%, chỉ chấm mốc nhìn rõ, ghi rõ mốc bị che & phần chưa đánh giá được)"
    ),
});

const VALID_READINESS_STATUS = new Set<ImageReadinessStatus>([
  "pass",
  "suspect",
  "fail",
  "occluded",
  "not_applicable",
]);

function normalizeReadinessCheck(
  raw?: { status?: string; evidence?: string } | null
): ImageMotionReadinessCheck | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const rawStatus = typeof raw.status === "string" ? raw.status.trim().toLowerCase() : "";
  const status: ImageReadinessStatus = VALID_READINESS_STATUS.has(
    rawStatus as ImageReadinessStatus
  )
    ? (rawStatus as ImageReadinessStatus)
    : "suspect";
  const evidence = typeof raw.evidence === "string" ? raw.evidence.trim() : "";
  if (!evidence && !rawStatus) return undefined;
  return {
    status,
    evidence: evidence || "Không có ghi chú thêm.",
  };
}

export interface NormalizeImageMotionReadinessContext {
  sceneFraming?: string | null;
  plannedStartingPose?: string | null;
  plannedOpeningAction?: string | null;
  isDanceMode?: boolean;
}

const OFF_SCREEN_ENTRY_RE =
  /\b(?:steps?|walks?|enters?)\s+(?:smoothly\s+)?(?:into\s+(?:the\s+)?frame|in\s+from\s+(?:the\s+)?(?:left|right|off[- ]?screen|doorway)|out\s+from\s+(?:the\s+)?(?:open\s+)?(?:left|right)?\s*doorway|from\s+(?:off[- ]?screen|outside\s+(?:the\s+)?frame|the\s+(?:left|right)\s+(?:side|edge)))|bước\s+(?:từ\s+ngoài\s+khung|vào\s+khung|từ\s+cửa\s+vào)/i;

const CENTERED_STANDING_POSE_RE =
  /\b(?:standing\s+(?:already\s+)?(?:in\s+)?(?:the\s+)?center|centered\s+in\s+(?:the\s+)?frame|center[- ]?frame\s+(?:standing|stance)|already\s+at\s+center|đứng\s+(?:sẵn\s+)?(?:ở\s+)?giữa\s+khung)\b/i;

const FEET_UNSEEN_EVIDENCE_RE =
  /\b(?:not\s+visible|out\s+of\s+frame|cropped\s+out|occluded|hidden|cut\s+off|outside\s+(?:the\s+)?frame|unverified|chưa\s+nhìn\s+thấy|khuất|ngoài\s+khung|che\s+chân|cắt\s+chân|chưa\s+xác\s+minh)\b/i;

/**
 * Pure normalizer for optional Vision Motion Readiness output (P1.2 + R03).
 * Returns null when Vision omitted/failed the block (never invents fake scores).
 * Enforces visible-only ground-contact checks and center-frame vs off-screen walk-in contradiction guard.
 */
export function normalizeImageMotionReadiness(
  raw: unknown,
  ctx?: NormalizeImageMotionReadinessContext
): ImageMotionReadinessReport | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const observedPose =
    typeof obj.observedPose === "string" ? obj.observedPose.trim() : "";
  const summaryVi =
    typeof obj.summaryVi === "string" ? obj.summaryVi.trim() : "";
  const rawChecks =
    obj.checks && typeof obj.checks === "object"
      ? (obj.checks as Record<string, { status?: string; evidence?: string } | undefined>)
      : {};

  const checks: ImageMotionReadinessReport["checks"] = {
    ...(normalizeReadinessCheck(rawChecks.skinToneAndTexture)
      ? { skinToneAndTexture: normalizeReadinessCheck(rawChecks.skinToneAndTexture) }
      : {}),
    ...(normalizeReadinessCheck(rawChecks.lightingAndBackground)
      ? { lightingAndBackground: normalizeReadinessCheck(rawChecks.lightingAndBackground) }
      : {}),
    ...(normalizeReadinessCheck(rawChecks.footGroundContact)
      ? { footGroundContact: normalizeReadinessCheck(rawChecks.footGroundContact) }
      : {}),
    ...(normalizeReadinessCheck(rawChecks.posePlausibility)
      ? { posePlausibility: normalizeReadinessCheck(rawChecks.posePlausibility) }
      : {}),
    ...(normalizeReadinessCheck(rawChecks.expressionNaturalness)
      ? { expressionNaturalness: normalizeReadinessCheck(rawChecks.expressionNaturalness) }
      : {}),
    ...(normalizeReadinessCheck(rawChecks.handObjectInteraction)
      ? { handObjectInteraction: normalizeReadinessCheck(rawChecks.handObjectInteraction) }
      : {}),
    ...(normalizeReadinessCheck(rawChecks.openingMotionFit)
      ? { openingMotionFit: normalizeReadinessCheck(rawChecks.openingMotionFit) }
      : {}),
    ...(ctx?.isDanceMode && normalizeReadinessCheck(rawChecks.handsFreeForDance)
      ? { handsFreeForDance: normalizeReadinessCheck(rawChecks.handsFreeForDance) }
      : {}),
  };

  const hasAnyCheck = Object.keys(checks).length > 0;
  if (!observedPose && !summaryVi && !hasAnyCheck) {
    return null;
  }

  let observedFeet =
    typeof obj.observedFeet === "string" && obj.observedFeet.trim()
      ? obj.observedFeet.trim()
      : null;

  // R03 Guard 1: Never allow `footGroundContact: pass` when framing crops feet or evidence says feet are occluded/unseen
  const upperBodyOnly = isUpperBodyOnlyFraming(ctx?.sceneFraming);
  const feetMentionedUnseen =
    FEET_UNSEEN_EVIDENCE_RE.test(observedFeet || "") ||
    FEET_UNSEEN_EVIDENCE_RE.test(checks.footGroundContact?.evidence || "");

  if (upperBodyOnly || feetMentionedUnseen) {
    const existingStatus = checks.footGroundContact?.status;
    if (!existingStatus || existingStatus === "pass" || existingStatus === "suspect") {
      checks.footGroundContact = {
        status: upperBodyOnly && !/khuất|che|hidden|occluded/i.test(observedFeet || "")
          ? "not_applicable"
          : "occluded",
        evidence:
          checks.footGroundContact?.evidence &&
          FEET_UNSEEN_EVIDENCE_RE.test(checks.footGroundContact.evidence)
            ? checks.footGroundContact.evidence
            : upperBodyOnly
              ? "Khung hình cận/nửa người không thấy chân — chưa xác minh tiếp xúc sàn."
              : "Chân/giày bị che khuất hoặc cắt khung — chưa xác minh điểm tiếp xúc nền.",
      };
    }
    if (!observedFeet || !FEET_UNSEEN_EVIDENCE_RE.test(observedFeet)) {
      observedFeet = upperBodyOnly
        ? "Ngoài khung hình (cận cảnh/nửa người — chưa xác minh)"
        : "Khuất / bị cắt khung (chưa xác minh)";
    }
  }

  let suggestedMotionAdjustmentVi =
    typeof obj.suggestedMotionAdjustmentVi === "string" &&
    obj.suggestedMotionAdjustmentVi.trim()
      ? obj.suggestedMotionAdjustmentVi.trim()
      : null;

  // R03 Guard 2: Catch center-frame static pose vs off-screen walk-in opening action contradiction
  const openingActionText = (ctx?.plannedOpeningAction || "").trim();
  const hasOffScreenEntry = OFF_SCREEN_ENTRY_RE.test(openingActionText);
  const imageAlreadyCentered =
    CENTERED_STANDING_POSE_RE.test(observedPose) ||
    CENTERED_STANDING_POSE_RE.test(checks.openingMotionFit?.evidence || "");

  let forcedByHandsFree = false;
  let forcedByOffScreenEntry = false;
  if (ctx?.isDanceMode && checks.handsFreeForDance?.status === "fail") {
    forcedByHandsFree = true;
    if (!suggestedMotionAdjustmentVi) {
      suggestedMotionAdjustmentVi =
        "Ảnh Bước 3 ở chế độ TikTok Dance vẫn còn túi xách hoặc đạo cụ cầm tay — hãy tạo lại/sửa ảnh để cả 2 tay hoàn toàn trống trước khi render video.";
    }
  }
  if (hasOffScreenEntry && imageAlreadyCentered) {
    forcedByOffScreenEntry = true;
    checks.openingMotionFit = {
      status: "fail",
      evidence:
        checks.openingMotionFit?.evidence &&
        checks.openingMotionFit.status === "fail"
          ? checks.openingMotionFit.evidence
          : "Ảnh nguồn đã đứng sẵn ở giữa khung hình, mâu thuẫn với hành động mở cảnh giây 0 yêu cầu bước từ ngoài khung/cửa vào.",
    };
    if (!suggestedMotionAdjustmentVi) {
      suggestedMotionAdjustmentVi =
        "Ảnh đang đứng sẵn giữa khung: đổi hành động 0.0s sang chuyển trọng tâm tại chỗ (First Frame) hoặc chuyển sang chế độ Ingredients nếu muốn bước từ ngoài khung vào.";
    }
  }

  const forcedNotReady = forcedByHandsFree || forcedByOffScreenEntry;
  const checkValues = Object.values(checks);
  const hasFailCheck = checkValues.some((c) => c?.status === "fail");
  const readyForVideo =
    forcedNotReady || hasFailCheck
      ? false
      : typeof obj.readyForVideo === "boolean"
        ? obj.readyForVideo
        : true;

  return {
    readyForVideo,
    summaryVi: forcedByOffScreenEntry
      ? "Ảnh đang đứng giữa khung, không khớp hành động mở cảnh bước từ ngoài khung vào."
      : forcedByHandsFree
        ? "Ảnh Bước 3 ở chế độ TikTok Dance vẫn còn túi xách hoặc đạo cụ cầm tay."
        : summaryVi ||
          (readyForVideo
            ? "Tư thế và ánh sáng đạt chuẩn để bắt đầu quay Veo 3."
            : "Cần chỉnh lại tư thế ảnh hoặc chỉ dẫn chuyển động mở cảnh."),
    observedPose: observedPose || "Chưa ghi nhận rõ tư thế",
    observedGaze:
      typeof obj.observedGaze === "string" && obj.observedGaze.trim()
        ? obj.observedGaze.trim()
        : null,
    observedHands:
      typeof obj.observedHands === "string" && obj.observedHands.trim()
        ? obj.observedHands.trim()
        : null,
    observedFeet,
    checks,
    suggestedMotionAdjustmentVi,
  };
}

async function fetchStylingReferenceImages(
  stylingItems: StylingAccessoryItem[] | undefined,
  maxImages = 3
): Promise<
  Array<{
    item: StylingAccessoryItem & { imageUrl: string };
    media: { data: string; mimeType: string };
  }>
> {
  const candidates = (stylingItems ?? [])
    .filter((item): item is StylingAccessoryItem & { imageUrl: string } =>
      Boolean(item.imageUrl)
    )
    .slice(0, maxImages);

  if (candidates.length === 0) return [];

  const results = await Promise.all(
    candidates.map(async (item) => {
      try {
        const media = await fetchMediaAsBase64(item.imageUrl);
        return { item, media };
      } catch {
        return null;
      }
    })
  );

  return results.filter(
    (
      entry
    ): entry is {
      item: StylingAccessoryItem & { imageUrl: string };
      media: { data: string; mimeType: string };
    } => entry !== null
  );
}

function buildStylingLockLines(
  stylingItems: StylingAccessoryItem[],
  refIndexById?: Map<string, number>
): string[] {
  return stylingItems.map((item, idx) => {
    const refIdx = refIndexById?.get(item.id);
    const refTag =
      refIdx !== undefined ? ` [MATCHES STYLING REF IMAGE #${refIdx}]` : "";
    const lockDesc = item.englishVisualLock?.trim() || item.name;
    return `   ${idx + 1}. [${item.slot.toUpperCase()}] ${item.name} — ${lockDesc}${refTag}`;
  });
}

function extractInlineImageFromGenAiResponse(response: unknown): {
  buffer: Buffer;
  mimeType: string;
} {
  const res = response as {
    candidates?: Array<{
      content?: {
        parts?: Array<{
          inlineData?: { data?: string; mimeType?: string };
        }>;
      };
    }>;
  };

  for (const candidate of res.candidates ?? []) {
    for (const part of candidate.content?.parts ?? []) {
      if (part.inlineData?.data) {
        return {
          buffer: Buffer.from(part.inlineData.data, "base64"),
          mimeType: part.inlineData.mimeType || "image/png",
        };
      }
    }
  }

  throw new Error(
    "Gemini Image model không trả về dữ liệu hình ảnh. Hãy thử tạo lại hoặc kiểm tra model GEMINI_IMAGE_MODEL."
  );
}

/**
 * Agent 04 — Step 2: Generate Master Try-on Image (Fixed KOC wearing exact product)
 */
export async function generateMasterTryOnImage(params: {
  kocFullBodyUrl: string;
  kocFaceUrl: string;
  faceRefHasMakeup?: boolean;
  kocExtraImageUrls?: string[];
  characterDna: string;
  productImageUrls: string[];
  productAnalysis: ProductAnalysis;
  productCategory?: ProductCategory;
  stylingItems?: StylingAccessoryItem[];
  aestheticStyle: string;
  scenario?: string | null;
  backgroundImageUrl?: string | null;
  briefBackgroundImageUrl?: string | null;
  homeBackgroundUrls?: Array<string | null | undefined> | null;
  backgroundLabel?: string | null;
  makeupPreset?: { id: string; name: string; englishDirective: string } | null;
  hairPreset?: { id: string; name: string; englishDirective: string } | null;
  previousQaIssues?: string[];
  regenerationNotes?: string;
  masterPoseConfig?: ScenePoseControl | null;
}): Promise<string> {
  const scenarioMeta = getScenarioMeta(params.scenario);
  const stylingItems = params.stylingItems ?? [];

  const extraUrls = (params.kocExtraImageUrls ?? []).slice(0, 1);
  const [kocBody, kocFace, extraImgs, productImages, stylingRefs, bgImage, poseRefImg] =
    await Promise.all([
      fetchMediaAsBase64(params.kocFullBodyUrl),
      fetchMediaAsBase64(params.kocFaceUrl),
      Promise.all(extraUrls.map((u) => fetchMediaAsBase64(u))),
      Promise.all(
        params.productImageUrls.slice(0, 2).map((u) => fetchMediaAsBase64(u))
      ),
      fetchStylingReferenceImages(stylingItems, 3),
      params.backgroundImageUrl
        ? fetchMediaAsBase64(params.backgroundImageUrl)
        : Promise.resolve(null),
      params.masterPoseConfig?.poseRefImageUrl
        ? fetchMediaAsBase64(params.masterPoseConfig.poseRefImageUrl).catch(() => null)
        : Promise.resolve(null),
    ]);

  const stylingRefIndexById = new Map<string, number>();
  stylingRefs.forEach((ref, idx) => {
    stylingRefIndexById.set(ref.item.id, idx + 1);
  });

  const stylingLockBlock =
    stylingItems.length > 0
      ? `\n3. PAIRED STYLING & ACCESSORIES LOCK (100% ITEM-BY-ITEM MATCH — DO NOT ALTER COLORS OR SUBSTITUTE):\n   Dress/style the KOC with EVERY paired item below matching the exact color, material, silhouette, and attached styling reference photo(s):\n${buildStylingLockLines(stylingItems, stylingRefIndexById).join("\n")}\n   NEVER change bag/shoe/inner-top/bottom colors, NEVER omit listed accessories, and NEVER invent unrequested items.`
      : "";

  const settingRuleNum = stylingItems.length > 0 ? 4 : 3;
  const feedbackRuleNum = stylingItems.length > 0 ? 5 : 4;

  const lockList = params.productAnalysis.patternAndDesignLock.join("; ");
  const feedbackLines: string[] = [];
  if (params.previousQaIssues?.length) {
    feedbackLines.push(
      `Previous QA caught these defects (MUST FIX ALL): ${params.previousQaIssues.join("; ")}.`
    );
  }
  if (params.regenerationNotes?.trim()) {
    feedbackLines.push(
      `User specific adjustment request: ${params.regenerationNotes.trim()}.`
    );
  }
  const feedbackBlock =
    feedbackLines.length > 0
      ? `\n${feedbackRuleNum}. CRITICAL CORRECTIONS FOR THIS REGENERATION:\n   ${feedbackLines.join("\n   ")}`
      : "";

  const stylingInputDesc =
    stylingRefs.length > 0
      ? `\n- Next ${stylingRefs.length} image(s): PAIRED STYLING & ACCESSORIES REFERENCE PHOTOS (${stylingRefs
        .map((r, i) => `Styling Ref #${i + 1}: ${r.item.name}`)
        .join("; ")}) — MUST match each item's exact color, texture, and shape 100%.`
      : "";

  const prompt = applyPoseAndAngleToPrompt(
    `STRICT FASHION VIRTUAL TRY-ON TASK (9:16 vertical portrait, photorealistic editorial photography).

INPUT IMAGES:
- Image 1: Fixed KOC full-body reference (KEEP exact person, body proportions, pose naturalness).
- Image 2: Fixed KOC face reference (KEEP exact facial features, eyes, nose, lips, skin tone, hair).
${extraImgs.length > 0 ? "- Next image: Additional KOC angle reference for facial & hair consistency.\n" : ""}- Product image(s): The REAL hero fashion product to dress the KOC in.${stylingInputDesc}${bgImage ? `\n- LOCKED BACKGROUND REFERENCE PHOTO (${params.backgroundLabel || "KOC Room / Location"}).` : ""}${poseRefImg ? "\n- FINAL IMAGE: POSE REFERENCE ONLY (copy posture & camera angle ONLY; keep KOC Xu identity & outfit)." : ""}

NON-NEGOTIABLE RULES:
1. LOCK KOC IDENTITY 100%: The person in the output MUST be the exact same KOC from the KOC reference images. Character DNA: ${params.characterDna}. Do NOT alter her/his facial bone structure, eye shape, nose bridge, lip shape, jawline, ethnicity, or body proportions.${params.makeupPreset || params.hairPreset
      ? `\n   ${params.faceRefHasMakeup ? "MAKEUP & HAIR LOCK (MATCH IMAGE 2 MAKEUP + APPLY REQUIRED HAIRSTYLE)" : 'MAKEUP & HAIR OVERRIDE (SUPERSEDES ANY DEFAULT "NO-MAKEUP" / BARE FACE IN REFERENCE IMAGES OR CHARACTER DNA)'}:${params.makeupPreset
        ? `\n   - REQUIRED MAKEUP (${params.makeupPreset.name}): ${softenGlassSkinDirective(params.makeupPreset.englishDirective)} — ${params.faceRefHasMakeup ? "preserve this exact makeup tone from Image 2 on Xu's identical facial bone structure." : "apply this exact makeup look faithfully on top of Xu's identical facial bone structure."}`
        : ""
      }${params.hairPreset
        ? `\n   - REQUIRED HAIRSTYLE (${params.hairPreset.name}): ${params.hairPreset.englishDirective}`
        : ""
      }`
      : ""
    }
2. LOCK HERO PRODUCT DESIGN 100%: Dress the KOC in the EXACT product shown in the product reference image(s): ${params.productAnalysis.englishProductLockPrompt}.
   MUST preserve verbatim: ${lockList}.
   ZERO hallucination, ZERO simplified prints, ZERO changed patterns, ZERO altered seams, buttons, neckline, sleeve length, or footwear shape.${stylingLockBlock}
${settingRuleNum}. CONSISTENT SETTING & LIGHTING (${params.backgroundLabel || scenarioMeta.label} · ${params.aestheticStyle}):
   ${bgImage
      ? "LOCK BACKGROUND 100%: Place the KOC naturally standing inside the EXACT room/location shown in the FINAL Background Reference Image. Preserve the exact wall color, furniture, doorway/mirror layout, floor perspective, and natural light direction from the background image (natural shadows on the floor, realistic scale). Do NOT invent a different room or alter the background architecture."
      : scenarioMeta.englishEnvironmentLock
    }
   Vertical 9:16 framing, sharp focus on garment texture and patterns, full-body shot from head to toe.
   ${getTryOnPromptCraftSkill(params.productCategory || "clothing")}${feedbackBlock}`,
    params.masterPoseConfig
  );

  // 1) Primary: Cloudflare Workers AI FLUX.2 (flux-2-klein-9b default; flux-2-dev on QA repair)
  let cloudflareError: string | null = null;
  if (isCloudflareImageConfigured()) {
    const cfRefs: CloudflareFluxReferenceImage[] = [
      {
        data: kocBody.data,
        mimeType: kocBody.mimeType,
        role: "Fixed KOC full-body reference (exact person, height, body proportions)",
      },
      {
        data: kocFace.data,
        mimeType: kocFace.mimeType,
        role: "Fixed KOC face reference (exact eyes, nose, lips, skin tone, hair)",
      },
    ];
    if (productImages[0]) {
      cfRefs.push({
        data: productImages[0].data,
        mimeType: productImages[0].mimeType,
        role: "REAL hero fashion product to dress the KOC in (preserve 100% exact pattern, color, cut, details)",
      });
    }
    if (bgImage) {
      cfRefs.push({
        data: bgImage.data,
        mimeType: bgImage.mimeType,
        role: `LOCKED room/background reference (${params.backgroundLabel || "KOC Room"}) — preserve exact walls, floor, furniture & natural light`,
      });
    } else if (productImages[1]) {
      cfRefs.push({
        data: productImages[1].data,
        mimeType: productImages[1].mimeType,
        role: "Secondary angle/detail photo of the same hero fashion product",
      });
    } else if (stylingRefs[0]) {
      cfRefs.push({
        data: stylingRefs[0].media.data,
        mimeType: stylingRefs[0].media.mimeType,
        role: `Paired styling accessory reference (${stylingRefs[0].item.name})`,
      });
    }
    if (poseRefImg) {
      cfRefs.push({
        data: poseRefImg.data,
        mimeType: poseRefImg.mimeType,
        role: "POSE REFERENCE ONLY — replicate ONLY body posture & camera angle; ignore mannequin/depth/model identity & clothes",
      });
    }

    const isQaRepair = Boolean(
      (params.previousQaIssues && params.previousQaIssues.length > 0) ||
      params.regenerationNotes?.trim()
    );

    try {
      const cfResult = await generateCloudflareFluxImage({
        prompt,
        referenceImages: cfRefs,
        width: 768,
        height: 1344,
        preferHighQuality: isQaRepair,
        label: "Agent04a-MasterTryOn",
      });
      console.info(
        `[Agent04a-MasterTryOn] Generated via Cloudflare ${cfResult.model} (${cfRefs.length} refs)`
      );
      const ext = cfResult.mimeType.includes("png") ? "png" : "jpg";
      return uploadMediaBuffer({
        buffer: cfResult.buffer,
        filename: `master-tryon.${ext}`,
        folder: "tryon",
        contentType: cfResult.mimeType,
      });
    } catch (err) {
      cloudflareError = err instanceof Error ? err.message : String(err);
      console.warn(
        `[Agent04a-MasterTryOn] Cloudflare FLUX.2 unavailable (${cloudflareError.slice(0, 180)}).`
      );
    }
  }

  // Strictly Free Tier (A5): Do NOT fall back to paid Gemini Image API.
  throw new Error(
    cloudflareError
      ? `${cloudflareError} — Hãy bấm "Copy Prompt Try-on" tạo ảnh miễn phí trên Google Flow / Whisk rồi bấm "Upload ảnh Try-on ngoài".`
      : 'Tạo ảnh tự động đang tắt (CLOUDFLARE_IMAGE_ENABLED=false) để bảo vệ Free Tier 0đ. Hãy bấm "Copy Prompt Try-on" tạo ảnh miễn phí trên Google Flow / Whisk rồi bấm "Upload ảnh Try-on ngoài"!'
  );
}

/**
 * Agent 04 — Step 2b: AI Vision QA Check comparing Master Try-on against Original Product, KOC & Paired Styling
 */
export async function evaluateTryOnFidelity(params: {
  tryOnImageUrl: string;
  kocFaceUrl: string;
  /** Original KOC Xu full-body photo (single source of truth for body proportions QA) */
  kocFullBodyUrl?: string | null;
  /** True when kocFaceUrl is already the selected makeup preset portrait rather than bare face */
  faceRefHasMakeup?: boolean;
  /** True when evaluating a Lookbook Intro (bare-face pajama + arm-bundle/rack + locked room/location) */
  isIntroBundle?: boolean;
  /** Optional background label for Lookbook Intro QA */
  backgroundLabel?: string | null;
  productImageUrls: string[];
  productAnalysis: ProductAnalysis;
  productCategory?: ProductCategory;
  stylingItems?: StylingAccessoryItem[];
  /** Selected Makeup preset for this scene/campaign (MUST be respected by QA — never penalize for differing from bare-face KOC reference!) */
  makeupPreset?: { id: string; name: string; englishDirective: string } | null;
  /** Selected Hair preset for this scene/campaign */
  hairPreset?: { id: string; name: string; englishDirective: string } | null;
  /** Optional pre-cropped single-Look outfit image (EXIF-normalized, fail-closed) */
  overrideProductImage?: { mimeType: string; data: string } | null;
  /** R03: Separate planned starting pose vs 0s timeline opening action & framing */
  plannedStartingPose?: string | null;
  plannedOpeningAction?: string | null;
  /** Legacy alias kept for backward compatibility */
  plannedOpeningMotion?: string | null;
  sceneFraming?: string | null;
  /** Dance Mode Isolation (Stage 1.5): exempts intentional bag/handheld-prop removal and requires `handsFreeForDance` check */
  isDanceMode?: boolean;
}): Promise<TryOnQaReport> {
  const rawStylingItems = params.stylingItems ?? [];
  const stylingItems = params.isDanceMode
    ? filterStylingItemsForDance(rawStylingItems)
    : rawStylingItems;
  const hasStylingItems = stylingItems.length > 0;

  const [tryOnImg, kocFace, kocFullBody, productImg, stylingRefs] = await Promise.all([
    fetchMediaAsBase64(params.tryOnImageUrl),
    fetchMediaAsBase64(params.kocFaceUrl),
    params.kocFullBodyUrl
      ? fetchMediaAsBase64(params.kocFullBodyUrl).catch(() => null)
      : Promise.resolve(null),
    params.overrideProductImage
      ? Promise.resolve(params.overrideProductImage)
      : fetchMediaAsBase64(params.productImageUrls[0]),
    params.overrideProductImage
      ? Promise.resolve([])
      : fetchStylingReferenceImages(stylingItems, 3),
  ]);

  const fullBodyImgNum = kocFullBody ? 4 : null;
  const stylingStartIndex = kocFullBody ? 5 : 4;
  const stylingRefIndexById = new Map<string, number>();
  stylingRefs.forEach((ref, idx) => {
    stylingRefIndexById.set(ref.item.id, idx + stylingStartIndex);
  });

  const fullBodyImageLine = kocFullBody
    ? `\n- Ảnh ${fullBodyImgNum}: Ảnh FULL-BODY GỐC của KOC Xu (1m67 / 48kg — CHUẨN DUY NHẤT để khóa & chấm tỷ lệ vóc dáng: đầu/thân, đầu/vai, vai, hông, eo, thân trên, cánh tay, đùi, cẳng chân, khuỷu tay, cổ tay, đầu gối, mắt cá)`
    : "";

  const stylingImageLines =
    stylingRefs.length > 0
      ? `\n${stylingRefs
        .map(
          (ref, idx) =>
            `- Ảnh ${idx + stylingStartIndex}: Ảnh tham chiếu đồ phối [${ref.item.slot}] ${ref.item.name} (${ref.item.englishVisualLock})`
        )
        .join("\n")}`
      : "";

  const bodyQaPromptBlock = `\n\nKIỂM ĐỊNH RIÊNG TỶ LỆ VÓC DÁNG (bodyProportionQa — TÁCH BIỆT HOÀN TOÀN VỚI kocIdentityMatch (mặt) VÀ overallScore · NGƯỠNG ĐẠT > 95%):
- Chuẩn duy nhất: ${kocFullBody ? `Ảnh ${fullBodyImgNum} (Ảnh full-body gốc của KOC Xu 1m67/48kg)` : "Ảnh full-body gốc trong hồ sơ KOC Xu (1m67/48kg)"}.
- Quy tắc đo bắt buộc:
  + Nếu Ảnh 1 là toàn thân có góc & tư thế tương đương: đưa chiều cao nhân vật trong Ảnh 1 và Ảnh full-body gốc về cùng tỷ lệ chiều cao trước khi so sánh (tách biệt với % nhân vật chiếm trong khung).
  + CHỈ chấm các mốc nhìn rõ và đối chiếu được theo tư thế/góc nhìn thực tế (đầu/thân, đầu/vai, độ rộng vai & hông, vị trí & độ thon eo, chiều dài thân trên, cánh tay, đùi, cẳng chân, vị trí khuỷu tay, cổ tay, đầu gối, mắt cá).
  + Cho phép thu ngắn biểu kiến tự nhiên do phối cảnh khi ngồi, xoay người, bước đi hoặc co chân.
  + Diễn giải độ phồng tóc, mũ, áo khoác rộng/váy xòe theo lớp styling bên ngoài trên cùng khung xương mảnh — không nhầm lớp quần áo rộng thành thân người mập, nhưng PHẢI trừ điểm nếu đầu to bất thường, thân/chân bị nén lùn, vai thô hoặc tỷ lệ cẳng chân/đùi ngắn bất thường.
  + Ghi rõ vào \`visibleLandmarks\` các mốc đo được, vào \`occludedLandmarks\` các mốc bị che/cắt khung (KHÔNG đoán mốc bị che), vào \`unevaluatedReasonVi\` nếu thiếu mốc hoặc góc nhìn không đủ tương đương để đo toàn thân, vào \`visionEstimateNoteVi\` ghi rõ đây là ước lượng thị giác của Vision (phân biệt với phép đo hình học kiểm chứng được).
  + Nếu \`score <= 95\` phải ghi lỗi cụ thể vào \`issues\` + câu lệnh sửa tiếng Anh ngắn gọn vào \`fixPrompt\` (và đưa vào \`fullFixedPrompt\` kèm KOC Full-Body Reference).`;

  const stylingChecklistBlock = hasStylingItems
    ? `\n\nDanh sách ĐỒ PHỐI & PHỤ KIỆN ĐI KÈM BẮT BUỘC KHỚP 100%:\n${stylingItems
      .map((item, idx) => {
        const refImgNum = stylingRefIndexById.get(item.id);
        const refNote =
          refImgNum !== undefined ? ` (đối chiếu Ảnh ${refImgNum})` : "";
        return `${idx + 1}. [${item.slot}] ${item.name} — ${item.englishVisualLock}${refNote}`;
      })
      .join("\n")}`
    : "";

  const totalImages = 3 + (kocFullBody ? 1 : 0) + stylingRefs.length;

  const makeupHairQaBlock =
    params.makeupPreset || params.hairPreset
      ? `\n\nQUY TẮC BẮT BUỘC VỀ MAKEUP & KIỂU TÓC ĐÃ CHỌN (CỰC KỲ QUAN TRỌNG):
${params.faceRefHasMakeup
        ? `- Ảnh 2 (chân dung KOC gốc) ĐÃ LÀ ảnh chân dung KOC Xu trang điểm đúng tone "${params.makeupPreset?.name || ""}" — dùng để đối chiếu CẢ cấu trúc xương mặt gốc LẪN độ chuẩn lớp makeup.`
        : `- Ảnh 2 (chân dung KOC gốc) là ảnh mặt mộc/tự nhiên — CHỈ dùng để đối chiếu CẤU TRÚC XƯƠNG MẶT & ĐƯỜNG NÉT GỐC (hình dáng mắt, sống mũi, khuôn môi, gò má, đường viền hàm, cằm).`
      }
${params.makeupPreset
        ? `- Tone Makeup NGƯỜI DÙNG ĐÃ CHỦ ĐỘNG CHỌN cho ảnh này: "${params.makeupPreset.name}" (${softenGlassSkinDirective(params.makeupPreset.englishDirective)}).`
        : ""
      }${params.hairPreset
        ? `\n- Kiểu Tóc NGƯỜI DÙNG ĐÃ CHỦ ĐỘNG CHỌN cho ảnh này: "${params.hairPreset.name}" (${params.hairPreset.englishDirective}).`
        : ""
      }
${params.faceRefHasMakeup
        ? `- ĐỐI CHIẾU MAKEUP & KIỂU TÓC: Ảnh 2 ĐÃ có sẵn đúng tone makeup "${params.makeupPreset?.name || ""}" — hãy đối chiếu CẢ cấu trúc xương mặt gốc LẪN độ khớp lớp makeup. TUYỆT ĐỐI KHÔNG trừ điểm "kocIdentityMatch" chỉ vì kiểu tóc khác với Ảnh 2 nếu kiểu tóc đã khớp Kiểu Tóc người dùng chọn.`
        : `- TUYỆT ĐỐI KHÔNG TRỪ ĐIỂM "kocIdentityMatch" chỉ vì lớp trang điểm (son đậm/tây, kẻ mắt, đánh khối, má hồng, chân mày) hoặc kiểu tóc khác với ảnh mặt mộc gốc ở Ảnh 2! Chỉ trừ điểm "kocIdentityMatch" nếu biến dạng cấu trúc gương mặt thành người khác.`
      }
- Khi viết "fixPrompt" và "fullFixedPrompt": TUYỆT ĐỐI KHÔNG dùng số thứ tự nội bộ "Image 1 / Image 2 / Image 3" (hãy gọi rõ vai trò là "KOC Face Lock Reference" và "Original Outfit Reference"), và BẮT BUỘC giữ nguyên tone Makeup ("${softenGlassSkinDirective(params.makeupPreset?.englishDirective) || ""}") và Kiểu Tóc ("${params.hairPreset?.englishDirective || ""}") mà người dùng đã chọn!`
      : "";

  const isOutdoorCustomQa =
    params.productAnalysis.lookbookConfig?.backgroundType === "outdoor_custom";
  const qaBgLabel =
    params.backgroundLabel?.trim() ||
    (isOutdoorCustomQa ? "Bối cảnh ngoài trời / Tùy chỉnh" : "Phòng cố định của Xu");

  const effectiveOpeningAction =
    params.plannedOpeningAction?.trim() ||
    params.plannedOpeningMotion?.trim() ||
    null;
  const effectiveStartingPose = params.plannedStartingPose?.trim() || null;
  const motionReadinessPromptBlock =
    effectiveOpeningAction || effectiveStartingPose || params.sceneFraming
      ? `\nKIỂM TRA ĐỘ SẴN SÀNG QUAY VIDEO (motionReadiness — R03):
- Khung hình dự kiến (sceneFraming): "${params.sceneFraming || "9:16"}"
${effectiveStartingPose ? `- Tư thế khởi đầu dự kiến (plannedStartingPose): "${effectiveStartingPose}"\n` : ""}- Hành động mở cảnh giây 0 trong timeline (plannedOpeningAction): "${effectiveOpeningAction || "Không có chỉ dẫn riêng"}"
- QUY TẮC BẮT BUỘC:
  + CHỈ xác nhận điểm tiếp xúc nhìn thấy trực tiếp trong Ảnh 1. Nếu khung hình cận/nửa người hoặc chân bị che khuất/cắt khung, đánh dấu footGroundContact là "occluded" hoặc "not_applicable" và ghi observedFeet là khuất/chưa xác minh — TUYỆT ĐỐI không tự khẳng định chân chạm đất.
  + Đối chiếu TRỰC TIẾP vị trí & tư thế thực tế trong Ảnh 1 với "Hành động mở cảnh giây 0 trong timeline": nếu Ảnh 1 đã đứng sẵn giữa khung mà hành động 0s yêu cầu bước từ ngoài khung/cửa vào, đánh dấu openingMotionFit = "fail", readyForVideo = false và gợi ý chỉnh rõ trong suggestedMotionAdjustmentVi.`
      : "";

  const danceQaOverrideBlock = params.isDanceMode
    ? `\n\nQUY TẮC BẮT BUỘC CHO CHẾ ĐỘ TIKTOK DANCE TREND (DANCE MODE ISOLATION — CỰC KỲ QUAN TRỌNG):
- Trong chế độ TikTok Dance Trend, hệ thống CHỦ ĐÍCH LOẠI BỎ toàn bộ túi xách (túi đeo vai, túi đeo chéo, túi cầm tay, túi tote, balo, ví cầm tay, quai túi) và đạo cụ cầm tay (điện thoại, cốc cà phê, hoa, sách) để giải phóng 2 tay nhảy đúng vũ đạo gốc.
- TUYỆT ĐỐI KHÔNG TRỪ ĐIỂM \`patternAndPrintMatch\`, \`silhouetteAndCutMatch\`, \`stylingAndAccessoriesMatch\` hay \`overallScore\` chỉ vì Ảnh 1 không có túi xách/đạo cụ cầm tay so với Ảnh 3 (ảnh gốc). Vẫn chấm nghiêm khắc quần áo, giày dép, trang sức, mũ/kính/khăn và phụ kiện tóc.
- BẮT BUỘC kiểm tra trường \`motionReadiness.checks.handsFreeForDance\`:
  + Nếu Ảnh 1 KHÔNG có túi xách (kể cả túi đeo vai/đeo chéo) và cả 2 bàn tay đều trống tự do: đánh dấu \`handsFreeForDance.status = "pass"\`.
  + Nếu Ảnh 1 VẪN CÒN túi xách/quai túi hoặc tay đang cầm bất kỳ đạo cụ nào: đánh dấu \`handsFreeForDance.status = "fail"\`, \`readyForVideo = false\`, ghi rõ cảnh báo cần xóa túi/tạo lại ảnh Bước 3 không túi vào \`suggestedMotionAdjustmentVi\` và thêm câu lệnh xóa túi vào \`fullFixedPrompt\`.`
    : "";

  const effectivePatternLockLines = (params.productAnalysis.patternAndDesignLock ?? []).map(
    (i) => {
      const stripped = stripWardrobePositionTag(i);
      return `- ${params.isDanceMode ? buildEffectiveDanceOutfitLock(stripped) : stripped}`;
    }
  );
  const effectiveProductLockForPrompt = params.isDanceMode
    ? buildEffectiveDanceOutfitLock(
        stripWardrobePositionTag(params.productAnalysis.englishProductLockPrompt)
      )
    : stripWardrobePositionTag(params.productAnalysis.englishProductLockPrompt);

  const qaPromptText = params.isIntroBundle
    ? `Bạn là hệ thống QA kiểm định chất lượng ảnh **Intro Mặt Mộc Lookbook** (Before biến hình).
Hãy đối chiếu thật kỹ 3 ảnh sau:
- Ảnh 1: Ảnh Intro KOC Xu (output cần chấm điểm)
- Ảnh 2: Ảnh chân dung mặt mộc gốc KOC Xu (khóa cấu trúc xương mặt, mặt mộc tự nhiên & màu da thật)
- Ảnh 3: ${isOutdoorCustomQa
      ? `Ảnh Bối cảnh ngoài trời / Look 1 Scene Anchor ("${qaBgLabel}" — khóa không gian, nền mặt đất, ánh sáng tự nhiên & góc máy)`
      : `Ảnh Phòng cố định / Look 1 Room Anchor (khóa góc máy, tường, sàn gỗ óc chó & ánh sáng)`
    }

Chấm điểm trung thực (0-100) cho 4 tiêu chí theo đúng chuẩn Intro Lookbook:
1. kocIdentityMatch: Độ giống khuôn mặt mộc gốc KOC Xu (Ảnh 2), đúng mặt mộc tự nhiên không trang điểm đậm, màu da ấm hồng thật (không trắng bệch/mịn nhựa AI) và tỷ lệ đầu nhỏ ~7.5 đầu trên dáng 1m67/48kg.
2. patternAndPrintMatch: KOC mặc đúng bộ đồ ngủ/pijama thoải mái + chồng quần áo vắt gọn trên cẳng tay hoặc giá treo chữ A tự nhiên, TUYỆT ĐỐI KHÔNG có móc treo bay lơ lửng, không lỗi bàn tay/ngón tay.
3. silhouetteAndCutMatch: Dáng người mảnh mai tự nhiên 1m67/48kg, tư thế cánh tay/bàn tay và tỷ lệ cơ thể chuẩn giải phẫu, không đứng đơ kiểu tượng sáp.
4. colorAccuracy: ${isOutdoorCustomQa
      ? `Khớp 100% bối cảnh ngoài trời/tùy chỉnh ("${qaBgLabel}"), cảnh quan, bề mặt nền, góc máy và ánh sáng tự nhiên của Ảnh 3 (Scene Anchor / Ảnh bối cảnh). TUYỆT ĐỐI KHÔNG đòi hỏi tường trắng hay sàn gỗ trong nhà.`
      : `Khớp 100% kiến trúc phòng khách, tường kem, sàn gỗ óc chó, góc máy và ánh sáng tự nhiên của Ảnh 3 (Room Anchor / Phòng cố định).`
    }

QUY TẮC CHUẨN HÓA THANG ĐIỂM: Nếu một tiêu chí KHÔNG có lỗi nào ("reason" là chuỗi rỗng ""), điểm của tiêu chí đó PHẢI nằm trong khoảng 92–100 (tuyệt đối không chấm 80–88 khi không phát hiện sai lệch).
Điền đầy đủ "criteriaDetails" gồm score, reason (tiếng Việt nếu score < 100, chuỗi rỗng nếu 100) và fixPrompt (tiếng Anh ngắn gọn KHÔNG ghi "Image 1/2/3").
Nếu overallScore < 85 hoặc có lỗi, viết "fullFixedPrompt" tiếng Anh ngắn gọn sửa đúng các lỗi vừa phát hiện (không dùng "Image 1/2/3").${motionReadinessPromptBlock}`
    : `Bạn là hệ thống QA kiểm định chất lượng ảnh Try-on thời trang.
Hãy đối chiếu thật khắt khe ${totalImages} ảnh sau:
- Ảnh 1: Ảnh KOC mặc thử (Try-on output)
- Ảnh 2: ${params.faceRefHasMakeup ? `Ảnh chân dung KOC gốc đã trang điểm đúng tone "${params.makeupPreset?.name || ""}" (khóa cấu trúc xương mặt & độ chuẩn makeup)` : "Ảnh chân dung KOC gốc (chỉ dùng khóa cấu trúc xương mặt & đường nét gốc)"}
- Ảnh 3: Ảnh sản phẩm chính gốc${fullBodyImageLine}${stylingImageLines}

Danh sách chi tiết sản phẩm chính BẮT BUỘC PHẢI KHỚP (bao gồm cả phụ kiện tóc như kẹp tóc/nơ/hoa cài/băng đô và trang sức như nhẫn/vòng cổ/khuyên tai nếu có trong ảnh gốc):
${effectivePatternLockLines.join("\n")}${stylingChecklistBlock}${makeupHairQaBlock}${danceQaOverrideBlock}

${getQaDefectRubricSkill(params.productCategory || "clothing", hasStylingItems)}

Hãy chấm điểm trung thực (0-100) cho độ giống KOC (kocIdentityMatch), độ khớp họa tiết/đường may (patternAndPrintMatch), phom dáng (silhouetteAndCutMatch), màu sắc (colorAccuracy)${hasStylingItems ? ", và độ khớp đồ phối & phụ kiện (stylingAndAccessoriesMatch)" : ""}.
QUY TẮC CHUẨN HÓA THANG ĐIỂM: Nếu một tiêu chí KHÔNG có lỗi nào ("reason" là chuỗi rỗng ""), điểm của tiêu chí đó PHẢI nằm trong khoảng 92–100 (tuyệt đối không chấm 80–88 khi không phát hiện sai lệch).
Điền đầy đủ "criteriaDetails" gồm score, reason (tiếng Việt nếu score < 100, chuỗi rỗng nếu 100) và fixPrompt (tiếng Anh ngắn gọn để ghép thẳng vào prompt tạo lại nếu score < 100, chuỗi rỗng nếu 100 — KHÔNG ghi "Image 1/2/3").
ĐẶC BIỆT (Cách 1 — Full Fixed Prompt): Nếu overallScore < 85 hoặc có lỗi, hãy viết "fullFixedPrompt" là một prompt tiếng Anh ĐẦY ĐỦ, hoàn chỉnh, copy dán thẳng vào Google Flow / Whisk cùng KOC Face Lock Reference + Original Outfit Reference để tạo lại từ đầu (KHÔNG dùng ảnh Try-on lỗi làm tham chiếu, KHÔNG ghi "Image 1/2/3"), khóa chặt Product Lock ("${effectiveProductLockForPrompt}")${params.makeupPreset ? `, giữ nguyên Makeup "${params.makeupPreset.name}" (${softenGlassSkinDirective(params.makeupPreset.englishDirective)})` : ""}${params.hairPreset ? `, giữ nguyên Kiểu tóc "${params.hairPreset.name}" (${params.hairPreset.englishDirective})` : ""} và nhấn mạnh sửa chính xác từng lỗi vừa phát hiện.${bodyQaPromptBlock}${motionReadinessPromptBlock}`;

  const qaImagesForCf: Array<{ mimeType: string; base64: string }> = [
    { mimeType: tryOnImg.mimeType, base64: tryOnImg.data },
    { mimeType: kocFace.mimeType, base64: kocFace.data },
    { mimeType: productImg.mimeType, base64: productImg.data },
    ...(kocFullBody ? [{ mimeType: kocFullBody.mimeType, base64: kocFullBody.data }] : []),
    ...stylingRefs.map((ref) => ({ mimeType: ref.media.mimeType, base64: ref.media.data })),
  ];

  const { $schema: _omitSchema, ...qaResponseJsonSchema } =
    zodSchema(TryOnQaSchema).jsonSchema as Record<string, unknown>;

  const { object } = await runWithKeyAndModelFallback(
    "primary",
    "gemini-3-flash-preview",
    async (client, modelId, signal) => {
      const response = await client.models.generateContent({
        model: modelId,
        contents: [
          {
            role: "user",
            parts: [
              { text: qaPromptText },
              ...qaImagesForCf.map((img) => ({
                inlineData: {
                  mimeType: img.mimeType,
                  data: img.base64,
                },
              })),
            ],
          },
        ],
        config: {
          abortSignal: signal,
          responseMimeType: "application/json",
          responseJsonSchema: qaResponseJsonSchema,
          maxOutputTokens: getRecommendedMaxOutputTokens("deep"),
          // Use @google/genai directly so gemini-3.6-flash / 3.8-flash / 4-hydrogen
          // receive `thinkingLevel: LOW` (unsupported by @ai-sdk/google v1.2, which left
          // them on uncapped HIGH thinking and caused 18–24s timeouts on 4-image Vision QA),
          // and gemini-3-flash-preview receives `thinkingBudget: 0`.
          thinkingConfig: buildGenAiThinkingConfig(modelId, "vision_fast"),
        },
      });

      const rawText = (response.text || "")
        .replace(/^```json\s*/i, "")
        .replace(/```\s*$/, "")
        .trim();
      if (!rawText) {
        throw new Error(`[Agent04b-VisionQA] ${modelId} returned empty JSON.`);
      }
      const parsed = JSON.parse(rawText);
      const validated = TryOnQaSchema.parse(parsed);
      return { object: validated };
    },
    {
      label: "Agent04b-VisionQA",
      agentId: "image_qa",
      tier: "deep",
      // Keep Gemini 3 Flash / 3.6 / 3.8 Flash first for high-fidelity Vision QA,
      // with gemini-3.5-flash-lite as last-resort safety net during Google 503/timeout spikes
      // (while Creative Director / Lookbook Storyboard / Product Analyst remain 100% Deep Strict).
      strictQuality: false,
      fallbacks: ["gemini-3.6-flash", "gemini-3.8-flash", "gemini-3.5-flash-lite"],
      perModelTimeoutMs: 12_000,
      totalBudgetMs: 45_000,
      modalities: ["text", "image"],
      imageCount: qaImagesForCf.length,
      cloudflareFallback: (cfModelId, signal) =>
        runCloudflareStructuredObject({
          modelId: cfModelId,
          schema: TryOnQaSchema,
          prompt: qaPromptText,
          images: qaImagesForCf,
          maxOutputTokens: getRecommendedMaxOutputTokens("deep"),
          signal,
          label: "Agent04b-VisionQA",
        }),
    }
  );

  const normalizedDetails: TryOnQaCriteriaDetails = {
    kocIdentity: {
      score: object.kocIdentityMatch,
      reason:
        object.kocIdentityMatch < 100
          ? object.criteriaDetails.kocIdentity.reason.trim()
          : "",
      fixPrompt:
        object.kocIdentityMatch < 100
          ? object.criteriaDetails.kocIdentity.fixPrompt.trim()
          : "",
    },
    patternAndPrint: {
      score: object.patternAndPrintMatch,
      reason:
        object.patternAndPrintMatch < 100
          ? object.criteriaDetails.patternAndPrint.reason.trim()
          : "",
      fixPrompt:
        object.patternAndPrintMatch < 100
          ? object.criteriaDetails.patternAndPrint.fixPrompt.trim()
          : "",
    },
    silhouetteAndCut: {
      score: object.silhouetteAndCutMatch,
      reason:
        object.silhouetteAndCutMatch < 100
          ? object.criteriaDetails.silhouetteAndCut.reason.trim()
          : "",
      fixPrompt:
        object.silhouetteAndCutMatch < 100
          ? object.criteriaDetails.silhouetteAndCut.fixPrompt.trim()
          : "",
    },
    colorAccuracy: {
      score: object.colorAccuracy,
      reason:
        object.colorAccuracy < 100
          ? object.criteriaDetails.colorAccuracy.reason.trim()
          : "",
      fixPrompt:
        object.colorAccuracy < 100
          ? object.criteriaDetails.colorAccuracy.fixPrompt.trim()
          : "",
    },
  };

  let stylingScore: number | undefined = undefined;
  if (hasStylingItems) {
    const rawStylingScore =
      object.stylingAndAccessoriesMatch ??
      object.criteriaDetails.stylingAndAccessories?.score ??
      object.overallScore;
    stylingScore = Math.max(0, Math.min(100, Math.round(rawStylingScore)));
    normalizedDetails.stylingAndAccessories = {
      score: stylingScore,
      reason:
        stylingScore < 100
          ? (object.criteriaDetails.stylingAndAccessories?.reason ?? "").trim()
          : "",
      fixPrompt:
        stylingScore < 100
          ? (object.criteriaDetails.stylingAndAccessories?.fixPrompt ?? "").trim()
          : "",
    };
  }

  const motionReadiness = normalizeImageMotionReadiness(object.motionReadiness, {
    sceneFraming: params.sceneFraming,
    plannedStartingPose: effectiveStartingPose,
    plannedOpeningAction: effectiveOpeningAction,
    isDanceMode: Boolean(params.isDanceMode),
  });

  const rawBodyQa = object.bodyProportionQa;
  const bodyProportionQa =
    rawBodyQa && typeof rawBodyQa.score === "number" && rawBodyQa.score > 0
      ? (() => {
          const roundedScore = Math.max(0, Math.min(100, Math.round(rawBodyQa.score)));
          return {
            score: roundedScore,
            // Strictly > 95% threshold (95% does NOT pass; >= 96% passes)
            passed: roundedScore > 95,
            measurementMethodVi:
              (rawBodyQa.measurementMethodVi || "").trim() ||
              "Đối chiếu tỷ lệ các mốc cơ thể nhìn rõ với ảnh full-body gốc KOC Xu (1m67/48kg).",
            verifiedMeasurementsVi: (rawBodyQa.verifiedMeasurementsVi || "").trim() || null,
            visionEstimateNoteVi:
              (rawBodyQa.visionEstimateNoteVi || "").trim() ||
              "Ước lượng thị giác từ Vision QA đối chiếu với ảnh full-body gốc Xu.",
            unevaluatedReasonVi: (rawBodyQa.unevaluatedReasonVi || "").trim() || null,
            visibleLandmarks: (rawBodyQa.visibleLandmarks ?? [])
              .map((s) => s.trim())
              .filter(Boolean),
            occludedLandmarks: (rawBodyQa.occludedLandmarks ?? [])
              .map((s) => s.trim())
              .filter(Boolean),
            issues: (rawBodyQa.issues ?? []).map((s) => s.trim()).filter(Boolean),
            fixPrompt: (rawBodyQa.fixPrompt || "").trim(),
          };
        })()
      : kocFullBody
        ? {
            score: 0,
            passed: false,
            measurementMethodVi: "Chưa đo được tỷ lệ vóc dáng trong lượt Vision này.",
            verifiedMeasurementsVi: null,
            visionEstimateNoteVi:
              "Model Vision không trả về kết quả bodyProportionQa (có thể do fallback model nhẹ hoặc góc nhìn thiếu mốc).",
            unevaluatedReasonVi:
              "Thiếu dữ liệu bodyProportionQa từ Vision — cần chấm lại hoặc kiểm tra trực quan so với ảnh full-body gốc Xu.",
            visibleLandmarks: [],
            occludedLandmarks: [],
            issues: [],
            fixPrompt: "",
          }
        : null;

  return {
    overallScore: object.overallScore,
    passed: object.passed,
    kocIdentityMatch: object.kocIdentityMatch,
    patternAndPrintMatch: object.patternAndPrintMatch,
    silhouetteAndCutMatch: object.silhouetteAndCutMatch,
    colorAccuracy: object.colorAccuracy,
    ...(stylingScore !== undefined
      ? { stylingAndAccessoriesMatch: stylingScore }
      : {}),
    ...(bodyProportionQa ? { bodyProportionQa } : {}),
    criteriaDetails: normalizedDetails,
    issues: object.issues,
    verdict: object.verdict,
    fullFixedPrompt: object.fullFixedPrompt?.trim() || null,
    evaluatedImageUrl: params.tryOnImageUrl,
    ...(motionReadiness ? { motionReadiness } : {}),
  };
}

/**
 * Agent 04 — Step 3: Generate Scene-Specific Camera Angle Image from Master Try-on
 */
export async function generateSceneAngleImage(params: {
  masterTryOnUrl: string;
  lookbookBodyUrl?: string;
  overrideProductImage?: { data: string; mimeType: string } | null;
  kocFaceUrl: string;
  faceRefHasMakeup?: boolean;
  kocExtraImageUrls?: string[];
  productImageUrl: string;
  characterDna: string;
  productAnalysis: ProductAnalysis;
  stylingItems?: StylingAccessoryItem[];
  scenario?: string | null;
  backgroundImageUrl?: string | null;
  briefBackgroundImageUrl?: string | null;
  homeBackgroundUrls?: Array<string | null | undefined> | null;
  backgroundLabel?: string | null;
  makeupPreset?: { id: string; name: string; englishDirective: string } | null;
  hairPreset?: { id: string; name: string; englishDirective: string } | null;
  scene: VideoBriefScene;
  /** Previous QA report for this Look/scene so AI regeneration fixes exact defects */
  previousQaReport?: TryOnQaReport | null;
  preferHighQuality?: boolean;
}): Promise<string> {
  const scenarioMeta = getScenarioMeta(params.scenario);
  const stylingItems = params.stylingItems ?? [];

  const extraUrls = (params.kocExtraImageUrls ?? []).slice(0, 2);
  const [masterTryOn, kocFace, extraImgs, productImg, bgImage, scenePoseRefImg] =
    await Promise.all([
      fetchMediaAsBase64(params.masterTryOnUrl),
      fetchMediaAsBase64(params.kocFaceUrl),
      Promise.all((params.lookbookBodyUrl ? [params.lookbookBodyUrl] : extraUrls).map((u) => fetchMediaAsBase64(u))),
      params.overrideProductImage ?? fetchMediaAsBase64(params.productImageUrl),
      params.backgroundImageUrl
        ? fetchMediaAsBase64(params.backgroundImageUrl)
        : Promise.resolve(null),
      params.scene.poseRefImageUrl
        ? fetchMediaAsBase64(params.scene.poseRefImageUrl).catch(() => null)
        : Promise.resolve(null),
    ]);

  const sceneActingPlan = params.scene.actingPlan ?? null;
  const focusStr = params.scene.productFocus?.length
    ? `\n- Highlighted Product Focus for this shot: ${params.scene.productFocus.join(", ")}`
    : "";
  const stillExpressionText =
    sceneActingPlan?.initialExpression?.trim() ||
    params.scene.expressionAndGaze?.trim() ||
    "";
  const expressionStr = stillExpressionText
    ? `\n- Expression & Eye Gaze (Single Capture Moment): ${extractSingleMomentExpressionForStill(stillExpressionText)}`
    : "";
  const microActionsStr = params.scene.microActions?.length
    ? `\n- Authentic Micro-Actions / Hand Placement: ${params.scene.microActions.join("; ")}`
    : "";
  const startFrameReadinessLine = sceneActingPlan?.startFrameState
    ? `\n- Start-Frame Resumable Moment: ${sceneActingPlan.startFrameState}${sceneActingPlan.handOccupancy ? ` | Hands: ${sceneActingPlan.handOccupancy}` : ""} (grounded contact shadows, natural framing space for opening motion, hands holding only visible props).`
    : params.scene.motionPlan?.startingPose
      ? `\n- Start-Frame Motion Readiness: ${params.scene.motionPlan.startingPose} (grounded feet with contact shadows, clear space for opening movement, hands matching real visible props only).`
      : "";
  const stylingLockStr =
    stylingItems.length > 0
      ? `\n- PAIRED STYLING LOCK (100% CONTINUITY — KEEP IDENTICAL TO MASTER TRY-ON):\n${buildStylingLockLines(stylingItems).join("\n")}\n  Do NOT change any accessory/shoe/bag/inner-top color or shape when changing camera angle.`
      : "";

  const cleanProductLock = stripWardrobePositionTag(
    params.productAnalysis.englishProductLockPrompt
  );
  const isOutdoorCustomLookbook = isCustomUploadedBackground({
    backgroundType: params.productAnalysis.lookbookConfig?.backgroundType,
    backgroundImageUrl:
      params.briefBackgroundImageUrl ?? params.backgroundImageUrl,
    homeBackgroundUrls: params.homeBackgroundUrls,
  });
  const resolvedOutdoorBgLabel =
    params.backgroundLabel?.trim() || "Outdoor / Custom location";
  const previousQaFixLines = buildConciseQaFixDirectives(params.previousQaReport);
  const previousQaFixBlock =
    previousQaFixLines.length > 0
      ? `\n5. PRIORITY QA CORRECTIONS (MUST FIX ALL DEFECTS FROM PREVIOUS ATTEMPT):\n${previousQaFixLines.join("\n")}`
      : "";

  const prompt = params.lookbookBodyUrl
    ? `STRICT FASHION LOOKBOOK VIRTUAL TRY-ON (9:16 vertical portrait, photorealistic editorial photography).

INPUT IMAGES (STRICT ROLE ASSIGNMENT):
- Reference 1 (image 0): FIXED KOC FACE LOCK PHOTO — HIGHEST PRIORITY. Lock 100% exact facial identity${params.faceRefHasMakeup ? " AND the exact makeup look" : ""} from this photo.
- Reference 2 (image 1): FIXED KOC FULL-BODY PHOTO — Lock exact 1m67/48kg body proportions, limb length, and natural silhouette.
- Reference 3 (image 2): SINGLE-LOOK OUTFIT REFERENCE — The ONLY garments, footwear, bags, hair accessories (clips/bows/floral pins/headbands), and jewelry (rings/necklaces/earrings/bracelets) to dress KOC Xu in. STRICTLY IGNORE & DISCARD the face, identity, hairstyle, and body of any model appearing in this outfit photo (but KEEP all hair accessories and jewelry shown on the outfit).
- Reference 4 (image 3): LOCKED ROOM / BACKGROUND ANCHOR — Locks ONLY the room architecture, walls, dark walnut floor, camera distance/axis, and natural lighting. STRICTLY IGNORE any person or outfit appearing in Reference 4.

NON-NEGOTIABLE RULES:
1. LOCK KOC FACE IDENTITY, ~7.5-HEAD PROPORTIONS & REALISTIC SKIN TONE 100% (ZERO DRIFT — IDENTICAL TO REFERENCE 1 & 2):
   - The woman's face MUST be a 100% IDENTICAL, unmistakable match to Reference 1 (KOC Face Lock).
   - Preserve verbatim her EXACT eye shape, eyelid fold, eyebrow arch, nose bridge & tip, lip shape & fullness, cheekbone & jawline contour, chin, and hairline.
   - ${buildKocBodyProportionLockDirective({ context: "image" })}
   - NATURAL REALISTIC SKIN TONE & UNRETOUCHED LIMB TEXTURE LOCK (RAW IPHONE LOOK): Preserve 100% of Xu's authentic natural fair-rosy Vietnamese skin tone from Reference 1 & Reference 2 uniformly across face, neck, collarbones, arms, hands, knees, and legs — unretouched real-human skin with visible fine pores, subtle natural skin grain, authentic wrist/knuckle/kneecap/ankle contours, and true ambient daylight shading on thighs and arms (raw candid iPhone camera photo, zero beauty-app smoothing). STRICTLY FORBIDDEN: bleached/overexposed pale whitewash, waxy/porcelain/plastic/airbrushed doll skin, smooth featureless limbs, added freckles/blemishes, Douyin whitening filter, or copying the whitened skin tone of any model in Reference 3 (Outfit).
   - Character DNA (bone structure & proportions ONLY): ${params.characterDna}.${params.makeupPreset || params.hairPreset
      ? `\n   - ${params.faceRefHasMakeup ? "MAKEUP & HAIR LOCK (MATCH REFERENCE 1 MAKEUP + APPLY REQUIRED HAIRSTYLE)" : "REQUIRED MAKEUP & HAIR OVERRIDE (SUPERSEDES ANY BARE-FACE / NO-MAKEUP LOOK IN REFERENCE 1 OR CHARACTER DNA)"}:${params.makeupPreset
        ? `\n     * Makeup (${params.makeupPreset.name}): ${softenGlassSkinDirective(params.makeupPreset.englishDirective)}`
        : ""
      }${params.hairPreset
        ? `\n     * Hairstyle (${params.hairPreset.name}): ${params.hairPreset.englishDirective}`
        : ""
      }`
      : ""
    }
   - STRICTLY FORBIDDEN: Do NOT average or blend her face with a generic AI Vietnamese face, do NOT apply beauty-filter reshaping, and NEVER copy or blend any facial features or whitened skin from the model in Reference 3 (Outfit) or Reference 4 (Room Anchor).
2. LOCK SINGLE-LOOK OUTFIT & ACCESSORIES 100% (ZERO HALLUCINATION):
   - Dress KOC Xu ONLY in the exact outfit from Reference 3: ${cleanProductLock}.
   - Preserve exact colors, prints, lace density, 3D floral appliqués, ruffle tiers, seams, buttons, neckline, sleeve/strap shape, hemline length, sock ruffles/bows, shoes, bags, AND every visible hair accessory (hair clips, bows, floral pins, headbands) & jewelry piece (rings, necklaces, earrings, bracelets) with ZERO bleed from any other Look.
3. NATURAL CANDID POSE & LIVELY EXPRESSION (ANTI-STIFFNESS):
   - Keep her 100% identical facial features from Reference 1, while posing her NATURALLY at a resumable candid moment (DO NOT copy a stiff straight-on passport/mannequin stance or identical completed smile): ${sceneActingPlan?.bodyWeightShift || "relaxed contrapposto weight shift (one foot slightly forward, soft asymmetric shoulders)"}, natural asymmetric hand placement (${sceneActingPlan?.handOccupancy || "hands relaxed and asymmetric, touching only real visible garments/accessories"}), ${stillExpressionText ? "and express THIS scene's exact initial Expression & Eye Gaze below (NEVER force a generic identical smile across all Looks)" : "calm lively eyes and unforced natural poise"}.
   - Framing: ${params.scene.shotType}. Camera: ${params.scene.cameraMovement}.
   - ${buildCameraFramingDirective({
     isOutdoorCustom: isOutdoorCustomLookbook,
     shotType: params.scene.shotType,
     cameraMovement: params.scene.cameraMovement,
     resolvedBg: resolvedOutdoorBgLabel,
   })}
   - Pose & Action: ${params.scene.actionDescription}${stillExpressionText ? `\n   - Expression (Single Capture Moment): ${extractSingleMomentExpressionForStill(stillExpressionText)}` : ""}${microActionsStr}${startFrameReadinessLine}
4. LOCK ${isOutdoorCustomLookbook ? "OUTDOOR / CUSTOM ENVIRONMENT" : "ROOM"} & LIGHTING 100%:
   - ${isOutdoorCustomLookbook
      ? `Place Xu naturally inside the EXACT outdoor/custom environment from Reference 4 ("${resolvedOutdoorBgLabel}" — identical scenery, ground surface, camera distance, depth of field, and natural ambient daylight with grounded contact shadows; do NOT replace with indoor apartment walls or dark walnut wood flooring).`
      : `Place Xu naturally inside the EXACT room from Reference 4 (identical walls, walnut flooring, furniture, camera distance, and directional natural daylight with grounded floor shadows).`
    }${previousQaFixBlock}
${params.scene.imagePrompt}`
    : `MULTI-ANGLE FASHION CONSISTENCY PHOTOGRAPHY (9:16 vertical frame).

INPUT IMAGES:
- Image 1: Master Try-on photo (use ONLY to lock the EXACT person, outfit, paired styling, and room/location continuity — DO NOT copy her exact standing pose or camera framing).
- Image 2: KOC Face Reference (keep exact facial identity).
${extraImgs.length > 0 ? `- Next ${extraImgs.length} image(s): KOC side-angle / profile reference photos (use these to preserve exact side facial geometry & hair in 3/4 or angled shots).\n` : ""}- Product image: Original Product Reference (keep 100% exact garment pattern, stitching, buttons, cut, and color).${bgImage ? `\n- FINAL IMAGE: Locked Background Reference (${params.backgroundLabel || "KOC Room / Location"}) — keep the EXACT same room/location & lighting from Image 1 and this background photo.` : ""}

MANDATORY POSE & FRAMING CHANGE (CRITICAL — DO NOT DUPLICATE MASTER TRY-ON):
- This keyframe MUST show a CLEARLY DIFFERENT body pose, camera distance/framing, angle, and facial expression compared to Image 1 (Master Try-on).
- Target Shot Type & Framing: ${params.scene.shotType}
- Camera Angle / Movement Intent: ${params.scene.cameraMovement}
- Scene Action & Starting Pose: ${params.scene.actionDescription}${expressionStr}${microActionsStr}${startFrameReadinessLine}

SCENE VISUAL DIRECTION (Scene ${params.scene.sceneNumber} — ${params.scene.title}):
${params.scene.imagePrompt}

BACKGROUND LOCK (CRITICAL — 100% ENVIRONMENT CONTINUITY):
- ${bgImage
      ? `LOCK 100% of the exact room/location architecture from Image 1 (Master Try-on) and the FINAL Background Reference Image (${params.backgroundLabel || scenarioMeta.label}): preserve the EXACT wall color/texture, flooring material, furniture/props/decor, doorway/window layout, and natural light direction. Only shift the camera perspective/depth-of-field naturally for "${params.scene.shotType}". NEVER invent a different room, swap walls/flooring, or change the lighting mood.`
      : `LOCK 100% of the exact location, wall color, flooring, furniture/props, and natural lighting direction shown in Image 1 (Master Try-on) (${scenarioMeta.label}: ${scenarioMeta.englishEnvironmentLock}). Only shift camera perspective/depth-of-field naturally for "${params.scene.shotType}". NEVER invent a different background or alter lighting.`
    }

STRICT IDENTITY & GARMENT LOCKS:
- KOC Identity: ${params.characterDna}
- Hero Product Lock: ${params.productAnalysis.englishProductLockPrompt}${focusStr}${stylingLockStr}
- Never simplify, blur, or hallucinate any pattern or seam. Photorealistic 9:16 vertical shot.`;

  const finalPrompt = applyPoseAndAngleToPrompt(prompt, params.scene, {
    isUpperBody: isUpperBodyOnlyFraming(params.scene.shotType),
  });

  // 1) Primary: Cloudflare Workers AI FLUX.2 (flux-2-klein-9b default; flux-2-dev on QA repair)
  let cloudflareError: string | null = null;
  if (isCloudflareImageConfigured()) {
    const cfRefs: CloudflareFluxReferenceImage[] = params.lookbookBodyUrl
      ? [
        {
          data: kocFace.data,
          mimeType: kocFace.mimeType,
          role: "HIGHEST PRIORITY — Fixed KOC Xu original face lock (MUST match 100% identical eyes, nose, lips, jawline, skin tone, and hair)",
        },
        ...(extraImgs[0]
          ? [
            {
              data: extraImgs[0].data,
              mimeType: extraImgs[0].mimeType,
              role: "Fixed KOC Xu full-body proportions reference (1m67 / 48kg slender silhouette)",
            },
          ]
          : []),
        {
          data: productImg.data,
          mimeType: productImg.mimeType,
          role: "THE ONLY OUTFIT for this Look — transfer ONLY garments & accessories 100% accurately; STRICTLY DISCARD any model's face/head/hair in this photo",
        },
        {
          data: masterTryOn.data,
          mimeType: masterTryOn.mimeType,
          role: isOutdoorCustomLookbook
            ? `Scene Anchor / Locked outdoor or custom background ("${resolvedOutdoorBgLabel}"), ground surface, camera distance, and natural ambient lighting ONLY (ignore any person/outfit in this image)`
            : "Room Anchor / Locked background geometry, walnut floor, camera distance, and natural lighting ONLY (ignore any person/outfit in this image)",
        },
      ]
      : [
        {
          data: masterTryOn.data,
          mimeType: masterTryOn.mimeType,
          role: "Master Try-on reference (lock person, outfit, paired styling, and room continuity — change pose & camera framing as instructed)",
        },
        {
          data: kocFace.data,
          mimeType: kocFace.mimeType,
          role: "Fixed KOC face reference (exact facial identity)",
        },
        {
          data: productImg.data,
          mimeType: productImg.mimeType,
          role: "Original hero product reference (exact garment pattern, stitching, cut, and color)",
        },
        ...(bgImage
          ? [
            {
              data: bgImage.data,
              mimeType: bgImage.mimeType,
              role: `Locked background reference (${params.backgroundLabel || "KOC Room"})`,
            },
          ]
          : extraImgs[0]
            ? [
              {
                data: extraImgs[0].data,
                mimeType: extraImgs[0].mimeType,
                role: "KOC side-angle / 3/4 facial & hair consistency reference",
              },
            ]
            : []),
      ];

    if (scenePoseRefImg) {
      cfRefs.push({
        data: scenePoseRefImg.data,
        mimeType: scenePoseRefImg.mimeType,
        role: "POSE REFERENCE ONLY — replicate ONLY body posture & camera angle; ignore mannequin/depth/model identity & clothes",
      });
    }

    try {
      const cfResult = await generateCloudflareFluxImage({
        prompt: finalPrompt,
        referenceImages: cfRefs,
        width: 768,
        height: 1344,
        preferHighQuality: Boolean(params.preferHighQuality),
        label: params.lookbookBodyUrl
          ? `Agent04c-Lookbook-SC${params.scene.sceneNumber}`
          : `Agent04c-Angle-SC${params.scene.sceneNumber}`,
      });
      console.info(
        `[Agent04c-SC${params.scene.sceneNumber}] Generated via Cloudflare ${cfResult.model} (${cfRefs.length} refs)`
      );
      const ext = cfResult.mimeType.includes("png") ? "png" : "jpg";
      return uploadMediaBuffer({
        buffer: cfResult.buffer,
        filename: `scene-${params.scene.sceneNumber}.${ext}`,
        folder: "angles",
        contentType: cfResult.mimeType,
      });
    } catch (err) {
      cloudflareError = err instanceof Error ? err.message : String(err);
      console.warn(
        `[Agent04c-SC${params.scene.sceneNumber}] Cloudflare FLUX.2 unavailable (${cloudflareError.slice(0, 180)}).`
      );
    }
  }

  // Strictly Free Tier (A5): Do NOT fall back to paid Gemini Image API.
  throw new Error(
    cloudflareError
      ? `${cloudflareError} — Hãy bấm "Copy Prompt" tạo ảnh miễn phí trên Google Flow / Whisk rồi Upload ảnh cho cảnh này.`
      : 'Tạo ảnh tự động đang tắt (CLOUDFLARE_IMAGE_ENABLED=false) để bảo vệ Free Tier 0đ. Hãy bấm "Copy Prompt" tạo ảnh miễn phí trên Google Flow / Whisk rồi Upload ảnh cho cảnh này!'
  );
}

/**
 * Agent 04 — Step 4a: Start Veo 3 Image-to-Video Async Operation (Never times out on Vercel)
 */
export async function startVeo3SceneRender(params: {
  sourceImageUrl: string;
  veoVideoPrompt: string;
}): Promise<{ operationName: string }> {
  const ai = getGenAiClient();
  const sourceImage = await fetchMediaAsBase64(params.sourceImageUrl);

  const operation = await ai.models.generateVideos({
    model: AI_MODELS.veo,
    prompt: params.veoVideoPrompt,
    image: {
      imageBytes: sourceImage.data,
      mimeType: sourceImage.mimeType,
    },
    config: {
      aspectRatio: "9:16",
      personGeneration: "allow_adult",
    },
  });

  if (!operation.name) {
    throw new Error("Veo 3 API không trả về operation name.");
  }

  return { operationName: operation.name };
}

/**
 * Agent 04 — Step 4b: Poll Veo 3 Async Operation & Upload Finished MP4 to Vercel Blob
 */
export async function pollVeo3Operation(operationName: string): Promise<{
  done: boolean;
  videoUrl?: string;
  error?: string;
}> {
  const apiKey = getGeminiApiKey();
  const pollUrl = `https://generativelanguage.googleapis.com/v1beta/${operationName}?key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(pollUrl, { cache: "no-store" });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Lỗi kiểm tra tiến độ Veo 3 (HTTP ${res.status}): ${errText}`);
  }

  const data = (await res.json()) as {
    done?: boolean;
    error?: { message?: string };
    response?: {
      generateVideoResponse?: {
        generatedSamples?: Array<{ video?: { uri?: string } }>;
      };
      generatedVideos?: Array<{ video?: { uri?: string } }>;
    };
  };

  if (!data.done) {
    return { done: false };
  }

  if (data.error) {
    return {
      done: true,
      error: data.error.message || "Veo 3 render thất bại.",
    };
  }

  const videoUri =
    data.response?.generateVideoResponse?.generatedSamples?.[0]?.video?.uri ||
    data.response?.generatedVideos?.[0]?.video?.uri;

  if (!videoUri) {
    return {
      done: true,
      error: "Veo 3 hoàn tất nhưng không tìm thấy đường dẫn video trả về.",
    };
  }

  // Download generated MP4 bytes using Gemini API key
  const downloadRes = await fetch(videoUri, {
    headers: { "x-goog-api-key": apiKey },
  });

  if (!downloadRes.ok) {
    return {
      done: true,
      error: `Không tải được file MP4 từ Veo 3 (HTTP ${downloadRes.status}).`,
    };
  }

  const videoBuffer = Buffer.from(await downloadRes.arrayBuffer());
  const storedUrl = await uploadMediaBuffer({
    buffer: videoBuffer,
    filename: `veo-scene-${Date.now()}.mp4`,
    folder: "videos",
    contentType: "video/mp4",
  });

  return {
    done: true,
    videoUrl: storedUrl,
  };
}

