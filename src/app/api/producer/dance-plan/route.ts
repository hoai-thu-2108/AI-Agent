import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { kocProfiles, products, videoAssets, videoBriefs } from "@/db/schema";
import {
  TIKTOK_TREND_PRESET_MAP,
  buildEffectiveDanceOutfitLock,
  getDanceSourceById,
  isDeprecatedTrendPresetId,
  isSceneDanceEligible,
  normalizeMotionMode,
  normalizeTrendSelectionMode,
  resolveTrendPresetForScene,
} from "@/lib/ai/skills/tiktok-dance-trends.skill";
import { buildDanceCampaignPlan } from "@/lib/ai/choreography-planner";
import {
  resolveAllPlanMotionAnchors,
  resolveMotionAnchorAt,
  type Point2D,
  type ResolvedMotionAnchor,
} from "@/lib/ai/motion-anchor-resolver";
import { retargetMotionAnchorToXu } from "@/lib/ai/pose-retargeter";
import { compileDanceRenderClipPrompt } from "@/lib/ai/dance-video-prompt-compiler";
import { isLookbookCampaign } from "@/lib/lookbook-blueprints";
import { stripWardrobePositionTag } from "@/lib/lookbook-prompt";
import type {
  MotionMode,
  TikTokTrendPresetId,
  TrendSelectionMode,
} from "@/types/agent";

export const maxDuration = 30;

export interface DancePlanPreviewAssets {
  bodySkeletonSheetUrl: string | null;
  handLandmarksSheetUrl: string | null;
  transitionAnchorsSheetUrl: string | null;
  xuRetargetingPreviewUrl: string;
}

export interface DancePlanAnchorView {
  anchorId: string;
  timestampSec: number;
  sourceFrameTimestampSec: number;
  timestampErrorSec: number;
  staticPose: string | null;
  bodyFacing: ResolvedMotionAnchor["bodyFacing"];
  supportingLeg: ResolvedMotionAnchor["supportingLeg"];
  incomingSummary: string;
  outgoingSummary: string;
  incomingRightWrist: ResolvedMotionAnchor["incomingMotion"]["rightWrist"];
  incomingLeftWrist: ResolvedMotionAnchor["incomingMotion"]["leftWrist"];
  outgoingRightWrist: ResolvedMotionAnchor["outgoingMotion"]["rightWrist"];
  outgoingLeftWrist: ResolvedMotionAnchor["outgoingMotion"]["leftWrist"];
  poseConfidence: number;
  trackingConfidence: number;
  handConfidence: number;
  requiresManualReview: boolean;
  extractionMethod: ResolvedMotionAnchor["extractionMethod"];
  sourceSkeleton: Readonly<Record<string, Point2D>>;
  xuTargetSkeleton: Readonly<Record<string, Point2D>>;
  xuFloorContactY: number | null;
  xuWithinSafeFraming: boolean;
  xuLimitations: readonly string[];
}

export interface DancePlanClipView {
  clipId: string;
  clipIndex: number;
  renderStartSec: number;
  renderEndSec: number;
  renderDurationSec: number;
  usedDurationSec: number;
  trimInSec: number;
  trimOutSec: number;
  paddingPolicy: string;
  localBeatTimestampsSec: readonly number[];
  compiledPrompt: string;
  validationOk: boolean;
  validationErrors: readonly string[];
  validationWarnings: readonly string[];
  approxInputTokens: number;
}

export interface DancePlanLookView {
  lookIndex: number;
  lookId: string;
  sceneNumber: number;
  outfitTitle: string;
  outfitLockEffective: string;
  sourceStartSec: number;
  sourceEndSec: number;
  displayDurationSec: number;
  renderDurationSec: number;
  renderClipCount: number;
  transitionReason: string;
  transitionConfidence: number;
  warnings: readonly string[];
  imagePrompt: string;
  hasUploadedImage: boolean;
  uploadedImageUrl: string | null;
  poseQaStatus: "PASS" | "WARN" | "FAIL" | "NOT_VERIFIED";
  poseQaSummaryVi: string;
  savedVeoPrompt: string;
  veoPromptSource: string | null;
  startAnchor: DancePlanAnchorView;
  endAnchor: DancePlanAnchorView;
  renderClips: DancePlanClipView[];
}

export interface DancePlanResponsePayload {
  enabled: boolean;
  reason?: string;
  trendId?: TikTokTrendPresetId;
  trendLabelVi?: string;
  sourceCreator?: string;
  framing?: "full_body" | "medium_upper_body";
  sourceDurationSec?: number;
  sourceBpm?: number;
  totalLooks?: number;
  totalRenderClips?: number;
  totalRenderDurationSec?: number;
  totalSurplusSec?: number;
  planFingerprint?: string;
  warnings?: readonly string[];
  previewAssets?: DancePlanPreviewAssets;
  looks?: DancePlanLookView[];
}

function getPreviewAssetsForTrend(
  trendId: TikTokTrendPresetId
): DancePlanPreviewAssets {
  const base = "/api/producer/dance-preview?file=";
  if (trendId === "beat_point_cheek_tap") {
    return {
      bodySkeletonSheetUrl: `${base}bai1_body_skeleton_overlay.jpg`,
      handLandmarksSheetUrl: `${base}bai1_hand_landmarks.jpg`,
      transitionAnchorsSheetUrl: `${base}bai1_3looks_anchors.jpg`,
      xuRetargetingPreviewUrl: `${base}xu_retargeting_preview.jpg`,
    };
  }
  if (trendId === "skirt_sway_joyful_bounce") {
    return {
      bodySkeletonSheetUrl: `${base}bai2_body_skeleton_overlay.jpg`,
      handLandmarksSheetUrl: `${base}bai2_hand_landmarks.jpg`,
      transitionAnchorsSheetUrl: `${base}bai2_6looks_anchors.jpg`,
      xuRetargetingPreviewUrl: `${base}xu_retargeting_preview.jpg`,
    };
  }
  if (trendId === "closeup_hand_heart_dance") {
    return {
      bodySkeletonSheetUrl: `${base}bai4_body_skeleton_overlay.jpg`,
      handLandmarksSheetUrl: `${base}bai4_hand_landmarks.jpg`,
      transitionAnchorsSheetUrl: `${base}bai4_3looks_anchors.jpg`,
      xuRetargetingPreviewUrl: `${base}xu_retargeting_preview.jpg`,
    };
  }
  return {
    bodySkeletonSheetUrl: null,
    handLandmarksSheetUrl: null,
    transitionAnchorsSheetUrl: null,
    xuRetargetingPreviewUrl: `${base}xu_retargeting_preview.jpg`,
  };
}

function toAnchorView(params: {
  anchor: ResolvedMotionAnchor;
  framing: "full_body" | "medium_upper_body";
  originHipX: number;
  outfitText: string;
}): DancePlanAnchorView {
  const { anchor, framing, originHipX, outfitText } = params;
  const retargeted = retargetMotionAnchorToXu({
    anchor,
    framing,
    sourceOriginHipX: originHipX,
    outfitHasNoHat: !/\b(hat|beanie|cap|beret)\b|mũ/i.test(outfitText),
  });
  return {
    anchorId: anchor.id,
    timestampSec: anchor.timestampSec,
    sourceFrameTimestampSec: anchor.sourceFrameTimestampSec,
    timestampErrorSec: anchor.timestampErrorSec,
    staticPose: anchor.staticPose,
    bodyFacing: anchor.bodyFacing,
    supportingLeg: anchor.supportingLeg,
    incomingSummary: anchor.incomingMotion.summary,
    outgoingSummary: anchor.outgoingMotion.summary,
    incomingRightWrist: anchor.incomingMotion.rightWrist,
    incomingLeftWrist: anchor.incomingMotion.leftWrist,
    outgoingRightWrist: anchor.outgoingMotion.rightWrist,
    outgoingLeftWrist: anchor.outgoingMotion.leftWrist,
    poseConfidence: anchor.confidence.poseConfidence,
    trackingConfidence: anchor.confidence.trackingConfidence,
    handConfidence: anchor.confidence.handConfidence,
    requiresManualReview: anchor.requiresManualReview,
    extractionMethod: anchor.extractionMethod,
    sourceSkeleton: anchor.bodyLandmarks,
    xuTargetSkeleton: retargeted.targetSkeleton,
    xuFloorContactY: retargeted.normalizedPlacement.floorContactY,
    xuWithinSafeFraming: retargeted.normalizedPlacement.withinSafeFraming,
    xuLimitations: retargeted.limitations,
  };
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      briefId?: number;
      motionModeOverride?: MotionMode;
      trendSelectionModeOverride?: TrendSelectionMode;
    };

    const briefId = Number(body.briefId);
    if (!Number.isFinite(briefId) || briefId <= 0) {
      return NextResponse.json(
        { error: "Thiếu briefId hợp lệ." },
        { status: 400 }
      );
    }

    const db = getDb();
    const [brief] = await db
      .select()
      .from(videoBriefs)
      .where(eq(videoBriefs.id, briefId))
      .limit(1);
    if (!brief) {
      return NextResponse.json(
        { error: "Không tìm thấy Video Brief." },
        { status: 404 }
      );
    }

    const [product] = await db
      .select()
      .from(products)
      .where(eq(products.id, brief.productId))
      .limit(1);
    const [koc] = await db.select().from(kocProfiles).limit(1);
    const [asset] = await db
      .select()
      .from(videoAssets)
      .where(eq(videoAssets.briefId, brief.id))
      .limit(1);

    if (!product) {
      return NextResponse.json(
        { error: "Không tìm thấy Product của brief." },
        { status: 404 }
      );
    }

    const isLookbook = isLookbookCampaign(product);
    const lookbookCfg = product.analysis?.lookbookConfig;
    const allScenes = brief.scenes ?? [];
    const firstNonIntro = allScenes.find((s) => s.sceneRole !== "intro_bundle");

    const effectiveMotionMode = normalizeMotionMode(
      body.motionModeOverride ??
        lookbookCfg?.motionMode ??
        firstNonIntro?.motionMode
    );
    if (effectiveMotionMode !== "tiktok_dance") {
      return NextResponse.json<DancePlanResponsePayload>({
        enabled: false,
        reason: "fashion_showcase_mode",
      });
    }

    const effectiveSelectionMode = normalizeTrendSelectionMode(
      body.trendSelectionModeOverride ??
        lookbookCfg?.trendSelectionMode ??
        firstNonIntro?.trendSelectionMode
    );

    const danceScenes = allScenes.filter((sc) =>
      isSceneDanceEligible(sc, effectiveMotionMode)
    );
    if (danceScenes.length === 0) {
      return NextResponse.json<DancePlanResponsePayload>({
        enabled: false,
        reason: "no_eligible_dance_scenes",
      });
    }

    const stylingItems = product.stylingItems ?? [];
    const getSceneOutfitRaw = (sc: (typeof allScenes)[number]): string => {
      if (isLookbook && sc.assignedWardrobeItemId) {
        const matched = stylingItems.find(
          (it) => it.wardrobeItemId === sc.assignedWardrobeItemId
        );
        if (matched) {
          return `${matched.name}: ${stripWardrobePositionTag(matched.englishVisualLock)}`;
        }
      }
      return [
        product.analysis?.englishProductLockPrompt ?? product.name,
        product.selectedColor ? `Colorway: ${product.selectedColor}` : "",
      ]
        .filter(Boolean)
        .join(" | ");
    };

    const primaryPresetId = resolveTrendPresetForScene({
      selectionMode: effectiveSelectionMode,
      outfitText: `${danceScenes[0].title} ${getSceneOutfitRaw(danceScenes[0])}`,
      sceneIndex: 0,
      productCategory: product.category,
      audioBeatMap: brief.audioBeatMap ?? null,
      existingPresetId: danceScenes[0].trendPresetId ?? null,
      forceReassign: body.trendSelectionModeOverride !== undefined,
    });

    if (!primaryPresetId || isDeprecatedTrendPresetId(primaryPresetId)) {
      return NextResponse.json<DancePlanResponsePayload>({
        enabled: false,
        reason: "legacy_or_deprecated_preset",
      });
    }

    const source = getDanceSourceById(primaryPresetId);
    if (!source) {
      return NextResponse.json<DancePlanResponsePayload>({
        enabled: false,
        reason: "missing_source_choreography",
      });
    }

    const plan = buildDanceCampaignPlan({
      source,
      lookCount: danceScenes.length,
      outfits: danceScenes.map((sc, idx) => ({
        outfitId: String(sc.assignedWardrobeItemId ?? `scene-${sc.sceneNumber}`),
        label: sc.title || `Look ${idx + 1}`,
      })),
      supportedRenderDurationsSec: [4, 6, 8],
    });

    const resolvedAnchors = resolveAllPlanMotionAnchors(plan);
    const originAnchor = resolveMotionAnchorAt(source.id, 0);
    const originHipX = originAnchor.bodyLandmarks.hip_center?.x ?? 0.5;
    const assetByScene = new Map(
      (asset?.sceneAssets ?? []).map((sa) => [sa.sceneNumber, sa])
    );

    const looks: DancePlanLookView[] = plan.looks.map((look, idx) => {
      const sc = danceScenes[idx];
      const sa = sc ? assetByScene.get(sc.sceneNumber) : undefined;
      const fallbackLabel = look.outfitLabel ?? `Look ${look.lookIndex}`;
      const rawOutfit = sc ? getSceneOutfitRaw(sc) : fallbackLabel;
      const effectiveOutfit = buildEffectiveDanceOutfitLock(rawOutfit);
      const startAnchorRaw =
        resolvedAnchors[look.startPoseAnchorId] ??
        resolveMotionAnchorAt(source.id, look.sourceStartSec);
      const endAnchorRaw =
        resolvedAnchors[look.endPoseAnchorId] ??
        resolveMotionAnchorAt(source.id, look.sourceEndSec);

      const uploadedUrl =
        sa?.angleImageUrl ||
        (sc?.sceneNumber === 1 ? asset?.masterTryOnImageUrl : null) ||
        null;

      const handsCheck = sa?.qaReport?.motionReadiness?.checks?.handsFreeForDance;
      let poseQaStatus: DancePlanLookView["poseQaStatus"] = "NOT_VERIFIED";
      let poseQaSummaryVi = uploadedUrl
        ? "Chưa chạy Vision QA cho ảnh Bước 3."
        : "Chưa có ảnh Bước 3 để chấm Pose QA.";
      if (handsCheck) {
        if (handsCheck.status === "fail") {
          poseQaStatus = "FAIL";
          poseQaSummaryVi = `Chặn render: ${handsCheck.evidence || "Phát hiện túi/đạo cụ cầm tay (handsFreeForDance = fail)"}`;
        } else if (handsCheck.status === "suspect" || handsCheck.status === "occluded") {
          poseQaStatus = "WARN";
          poseQaSummaryVi = `Cảnh báo: ${handsCheck.evidence || "Kiểm tra lại tay/tư thế mở đầu"}`;
        } else {
          poseQaStatus = "PASS";
          poseQaSummaryVi = `Đạt Hands-Free QA (${sa?.qaReport?.overallScore ?? "—"}/100) · Tư thế sẵn sàng nhảy.`;
        }
      } else if (sa?.qaReport) {
        poseQaStatus = sa.qaReport.passed ? "PASS" : "WARN";
        poseQaSummaryVi = `Vision QA ${sa.qaReport.overallScore}/100`;
      }

      const compiledClips: DancePlanClipView[] = look.renderClips.map(
        (rc, clipIdx) => {
          const compiled = compileDanceRenderClipPrompt({
            plan,
            look,
            clip: rc,
            kocName: koc?.name ?? "Xu",
            outfitLock: effectiveOutfit,
            backgroundLock:
              brief.backgroundLabel?.trim() || "Locked KOC apartment room",
            startMotionAnchor: startAnchorRaw,
            endMotionAnchor: endAnchorRaw,
          });
          return {
            clipId: rc.clipId,
            clipIndex: clipIdx,
            renderStartSec: rc.renderStartSec,
            renderEndSec: rc.renderEndSec,
            renderDurationSec: rc.renderDurationSec,
            usedDurationSec: rc.usedDurationSec,
            trimInSec: rc.trimInSec,
            trimOutSec: rc.trimOutSec,
            paddingPolicy: rc.paddingWindow.policy,
            localBeatTimestampsSec: rc.localBeatTimestampsSec,
            compiledPrompt: compiled.compiledPrompt,
            validationOk: compiled.validation.ok,
            validationErrors: compiled.validation.errors,
            validationWarnings: compiled.validation.warnings,
            approxInputTokens: compiled.approxInputTokens,
          };
        }
      );

      const renderDurTotal = look.renderClips.reduce(
        (acc, rc) => acc + rc.renderDurationSec,
        0
      );

      const lookWarnings = plan.warnings
        .filter((w) => w.lookIndex === look.lookIndex)
        .map((w) => w.messageVi);

      return {
        lookIndex: look.lookIndex,
        lookId: look.lookId,
        sceneNumber: sc?.sceneNumber ?? idx + 1,
        outfitTitle: sc?.title || fallbackLabel,
        outfitLockEffective: effectiveOutfit,
        sourceStartSec: look.sourceStartSec,
        sourceEndSec: look.sourceEndSec,
        displayDurationSec: look.usedDurationSec,
        renderDurationSec: renderDurTotal,
        renderClipCount: look.renderClips.length,
        transitionReason: look.transitionReason,
        transitionConfidence: look.transitionConfidence,
        warnings: lookWarnings,
        imagePrompt: sc?.imagePrompt ?? "",
        hasUploadedImage: Boolean(uploadedUrl),
        uploadedImageUrl: uploadedUrl,
        poseQaStatus,
        poseQaSummaryVi,
        savedVeoPrompt: sc?.veoVideoPrompt ?? "",
        veoPromptSource: sc?.veoPromptSource ?? null,
        startAnchor: toAnchorView({
          anchor: startAnchorRaw,
          framing: source.framing,
          originHipX,
          outfitText: `${sc?.title || ""} ${effectiveOutfit}`,
        }),
        endAnchor: toAnchorView({
          anchor: endAnchorRaw,
          framing: source.framing,
          originHipX,
          outfitText: `${sc?.title || ""} ${effectiveOutfit}`,
        }),
        renderClips: compiledClips,
      };
    });

    const planFingerprint = [
      brief.id,
      source.id,
      danceScenes.length,
      danceScenes.map((s) => `${s.sceneNumber}:${s.assignedWardrobeItemId ?? s.title}`).join("|"),
    ].join("::");

    return NextResponse.json<DancePlanResponsePayload>({
      enabled: true,
      trendId: source.id,
      trendLabelVi: TIKTOK_TREND_PRESET_MAP[source.id]?.labelVi ?? source.labelVi,
      sourceCreator: source.sourceCreator,
      framing: source.framing,
      sourceDurationSec: source.sourceDurationSec,
      sourceBpm: source.audioBeatMap.sourceBpm,
      totalLooks: plan.totalLooks,
      totalRenderClips: plan.summary.totalRenderClips,
      totalRenderDurationSec: plan.summary.totalRenderDurationSec,
      totalSurplusSec: plan.summary.totalSurplusSec,
      planFingerprint,
      warnings: plan.warnings.map((w) => `[${w.severity.toUpperCase()}] ${w.messageVi}`),
      previewAssets: getPreviewAssetsForTrend(source.id),
      looks,
    });
  } catch (err) {
    console.error("[/api/producer/dance-plan] Error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Lỗi tính toán Dance Choreography Plan.",
      },
      { status: 500 }
    );
  }
}

