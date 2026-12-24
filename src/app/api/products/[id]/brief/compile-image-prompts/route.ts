import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { generateObject } from "ai";
import { z } from "zod";
import { getDb } from "@/db";
import { kocProfiles, products, videoAssets, videoBriefs } from "@/db/schema";
import {
  AI_MODELS,
  buildAiSdkGoogleOptions,
  getRecommendedMaxOutputTokens,
  runCloudflareStructuredObject,
  runWithModelFallback,
} from "@/lib/ai/clients";
import { updateVideoBriefAtomic } from "@/lib/db/optimistic-jsonb";
import {
  LOOKBOOK_BLUEPRINTS,
  buildIntroBundlePromptDirective,
  isLookbookCampaign,
  isLookbookPhotoMode,
} from "@/lib/lookbook-blueprints";
import {
  assignPhotoDirectionForLook,
  buildPhotoLookbookPromptDirective,
} from "@/lib/ai/skills/lookbook-photo-poses.skill";
import { isCustomUploadedBackground } from "@/lib/ai/body-proportion-lock";
import {
  resolveSmartFootwearFallbackDirective,
  softenGlassSkinDirective,
  stripWardrobePositionTag,
} from "@/lib/lookbook-prompt";
import {
  TIKTOK_TREND_PRESET_MAP,
  buildEffectiveDanceOutfitLock,
  buildTrendImageFramingDirective,
  computeImagePromptConfigFingerprint,
  filterStylingItemsForDance,
  formatTrendActionDescriptionVi,
  getDanceSourceById,
  isDeprecatedTrendPresetId,
  isSceneDanceEligible,
  looksLikeDanceActionVi,
  normalizeMotionMode,
  normalizeTrendSelectionMode,
  resolveTrendPresetForScene,
} from "@/lib/ai/skills/tiktok-dance-trends.skill";
import { buildDanceCampaignPlan } from "@/lib/ai/choreography-planner";
import { resolveMotionAnchorAt } from "@/lib/ai/motion-anchor-resolver";
import { retargetMotionAnchorToXu } from "@/lib/ai/pose-retargeter";
import type { TikTokTrendPresetId } from "@/types/agent";
import {
  DEFAULT_MAKEUP_PRESETS,
  KOC_HAIR_PRESETS,
  filterCleanMakeupPresets,
  getKocDefaultNailPresetId,
  resolveNailPresetDirective,
  type LookbookCampaignConfig,
  type MotionMode,
  type TrendSelectionMode,
  type VideoBriefScene,
} from "@/types/agent";

export const maxDuration = 60;

const CompiledImagePromptsSchema = z.object({
  scenes: z.array(
    z.object({
      sceneNumber: z.number(),
      imagePrompt: z.string(),
    })
  ),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const productId = Number(id);
    if (!Number.isInteger(productId) || productId <= 0) {
      return NextResponse.json({ error: "productId không hợp lệ." }, { status: 400 });
    }

    const body = (await request.json()) as {
      briefId?: number;
      motionMode?: MotionMode;
      trendSelectionMode?: TrendSelectionMode;
      forceRegenerate?: boolean;
      sceneNumbers?: number[];
    };

    const briefId = Number(body.briefId);
    if (!Number.isInteger(briefId) || briefId <= 0) {
      return NextResponse.json({ error: "Thiếu briefId hợp lệ." }, { status: 400 });
    }

    const db = getDb();
    const [[product], [brief], [koc], [asset]] = await Promise.all([
      db.select().from(products).where(eq(products.id, productId)).limit(1),
      db.select().from(videoBriefs).where(eq(videoBriefs.id, briefId)).limit(1),
      db.select().from(kocProfiles).limit(1),
      db.select().from(videoAssets).where(eq(videoAssets.briefId, briefId)).limit(1),
    ]);

    if (!product || !product.analysis || !brief || !koc) {
      return NextResponse.json(
        { error: "Không tìm thấy sản phẩm, kịch bản hoặc hồ sơ KOC." },
        { status: 404 }
      );
    }
    if (brief.productId !== productId) {
      return NextResponse.json(
        { error: "Brief không thuộc sản phẩm này." },
        { status: 400 }
      );
    }

    const isLookbook = isLookbookCampaign(product);
    const lookbookCfg = product.analysis.lookbookConfig ?? null;
    const firstScene = (brief.scenes ?? [])[0];
    const motionMode: MotionMode = normalizeMotionMode(
      body.motionMode ?? lookbookCfg?.motionMode ?? firstScene?.motionMode
    );
    const trendSelectionMode: TrendSelectionMode = normalizeTrendSelectionMode(
      body.trendSelectionMode ??
        lookbookCfg?.trendSelectionMode ??
        firstScene?.trendSelectionMode
    );
    const forceRegenerate = Boolean(body.forceRegenerate);
    const requestedSceneSet =
      Array.isArray(body.sceneNumbers) && body.sceneNumbers.length > 0
        ? new Set(body.sceneNumbers.map((n) => Number(n)))
        : null;

    const sceneAssetsByNumber = new Map(
      (asset?.sceneAssets ?? []).map((sa) => [sa.sceneNumber, sa])
    );

    const rawMakeups = filterCleanMakeupPresets(koc.makeupPresets);
    const availableMakeups = rawMakeups.some((m) => m.id === "bare_face")
      ? rawMakeups
      : [DEFAULT_MAKEUP_PRESETS[0], ...rawMakeups];
    const defaultMakeup =
      availableMakeups.find((m) => m.id === brief.makeupPresetId) ??
      availableMakeups.find((m) => m.id === "korean_cafe") ??
      availableMakeups[0];
    const defaultHair =
      KOC_HAIR_PRESETS.find((h) => h.id === brief.hairPresetId) ??
      KOC_HAIR_PRESETS[0];
    const defaultNailId =
      lookbookCfg?.nailPresetId ||
      getKocDefaultNailPresetId(koc.makeupPresets, koc.defaultNailPresetId);

    const stylingItems = product.stylingItems ?? [];
    const heightCm = koc.heightCm || 167;
    const weightKg = koc.weightKg || 48;
    const heightText = `${Math.floor(heightCm / 100)}m${String(heightCm % 100).padStart(2, "0")}`;
    const resolvedBgLabel =
      brief.backgroundLabel?.trim() || "Phòng khách chính (Toàn thân)";
    const bp =
      isLookbook && lookbookCfg?.templateId && lookbookCfg.templateId in LOOKBOOK_BLUEPRINTS
        ? LOOKBOOK_BLUEPRINTS[lookbookCfg.templateId]
        : null;

    // Step 1: Resolve deterministic motionMode / trendPresetId & identify scenes needing imagePrompt compilation
    const preparedScenes: Array<{
      scene: VideoBriefScene;
      outfitLock: string;
      isActiveDanceScene: boolean;
      makeupDirective: string;
      hairDirective: string;
      nailDirective: string;
      configFingerprint: string;
      isConfigUpToDate: boolean;
      needsCompile: boolean;
      skipReason?: string;
    }> = [];

    let lookCounter = 0;
    for (let idx = 0; idx < (brief.scenes ?? []).length; idx++) {
      const sc = brief.scenes[idx];
      const sa = sceneAssetsByNumber.get(sc.sceneNumber);
      const hasUploadedImage = Boolean(sa?.angleImageUrl);
      const isIntro = isLookbook && sc.sceneRole === "intro_bundle";
      const lookIndex = isIntro ? -1 : lookCounter++;

      const assignedStyling = isLookbook
        ? stylingItems.find(
            (item) =>
              sc.assignedWardrobeItemId != null &&
              item.wardrobeItemId === sc.assignedWardrobeItemId
          ) ?? (!isIntro ? stylingItems[lookIndex] : undefined)
        : undefined;

      const outfitLock = isLookbook
        ? isIntro
          ? buildIntroBundlePromptDirective({
              introStyle: lookbookCfg?.introStyle ?? "arm_bundle",
              setCount: Math.max(2, stylingItems.length),
              colorSummary: (product.analysis.colorPalette ?? ["trung tính"])
                .slice(0, 5)
                .join(", "),
            })
          : stripWardrobePositionTag(assignedStyling?.englishVisualLock) ||
            assignedStyling?.name ||
            sc.title
        : [
            `MAIN PRODUCT: ${product.analysis.englishProductLockPrompt}`,
            product.selectedColor ? `COLORWAY: ${product.selectedColor}` : "",
            stylingItems.length > 0
              ? `PAIRED STYLING ITEMS (COPY VERBATIM): ${stylingItems
                  .map(
                    (it) =>
                      `[${it.slot}] ${it.name}: ${stripWardrobePositionTag(it.englishVisualLock)}`
                  )
                  .join(" | ")}`
              : "",
          ]
            .filter(Boolean)
            .join("\n");

      const danceEligible = isSceneDanceEligible(sc, motionMode);
      const nextTrendPresetId = danceEligible
        ? resolveTrendPresetForScene({
            selectionMode: trendSelectionMode,
            outfitText: `${sc.title} ${outfitLock}`,
            sceneIndex: isLookbook ? Math.max(0, lookIndex) : idx,
            productCategory: product.category,
            audioBeatMap: brief.audioBeatMap ?? null,
            existingPresetId: hasUploadedImage ? sc.trendPresetId : null,
            forceReassign: !hasUploadedImage,
          })
        : null;
      const trendPreset = nextTrendPresetId
        ? TIKTOK_TREND_PRESET_MAP[nextTrendPresetId]
        : null;

      const motionOrTrendChanged =
        (sc.motionMode ?? "pose_default") !== motionMode ||
        (sc.trendPresetId ?? null) !== (nextTrendPresetId ?? null);
      const wasMediumUpperBodyShot =
        sc.framingEnum === "medium_upper_body" ||
        /medium\s+upper-body|mid-thigh\s+up/i.test(sc.shotType || "");

      let nextShotType = sc.shotType;
      let nextFramingEnum = sc.framingEnum;
      let nextRecommendedClipSec = sc.recommendedClipSec;
      let nextDurationSec = sc.durationSec;

      if (!hasUploadedImage && !asset?.imagesApproved) {
        if (trendPreset) {
          nextRecommendedClipSec = trendPreset.recommendedClipSec;
          nextDurationSec = trendPreset.recommendedClipSec;
          if (trendPreset.framing === "medium_upper_body") {
            nextShotType = "Medium upper-body 9:16 (Mid-thigh up)";
            if (isLookbook) {
              nextFramingEnum = "medium_upper_body";
            }
          } else if (wasMediumUpperBodyShot) {
            nextShotType =
              isLookbook && bp ? `${bp.expectedFraming} (9:16)` : "Full-body 9:16";
            if (isLookbook && bp) {
              nextFramingEnum = bp.expectedFraming;
            }
          }
        } else {
          // Switched back to pose_default (or non-dance scene) — restore clean default framing/clipSec/durationSec
          if (isLookbook && !isIntro && bp) {
            nextRecommendedClipSec = bp.clipDurationSec;
            nextDurationSec =
              lookbookCfg?.templateId === "doorway_walk_editorial"
                ? bp.clipDurationSec
                : bp.targetLookSec;
            nextFramingEnum = bp.expectedFraming;
            if (wasMediumUpperBodyShot) {
              nextShotType = `${bp.expectedFraming} (9:16)`;
            }
          } else if (!isLookbook && sc.speakingMode !== "veo_lip_sync") {
            if (wasMediumUpperBodyShot) {
              nextShotType = "Full-body 9:16";
            }
          }
        }
      }

      let nextActionDescription = sc.actionDescription;
      if (
        !hasUploadedImage &&
        !asset?.imagesApproved &&
        sc.promptSource !== "user_edited" &&
        trendPreset &&
        nextTrendPresetId &&
        !looksLikeDanceActionVi(sc.actionDescription)
      ) {
        nextActionDescription = formatTrendActionDescriptionVi(nextTrendPresetId);
      }

      const updatedScene: VideoBriefScene = {
        ...sc,
        actionDescription: nextActionDescription,
        motionMode,
        trendSelectionMode,
        trendPresetId: nextTrendPresetId,
        shotType: nextShotType,
        framingEnum: nextFramingEnum,
        recommendedClipSec: nextRecommendedClipSec,
        durationSec: nextDurationSec,
      };

      const effMakeupId =
        sc.makeupPresetId ||
        (isIntro ? "bare_face" : brief.makeupPresetId) ||
        "korean_cafe";
      const effMakeup =
        availableMakeups.find((m) => m.id === effMakeupId) ?? defaultMakeup;
      const effHairId = sc.hairPresetId || brief.hairPresetId || "straight_wispy";
      const effHair =
        KOC_HAIR_PRESETS.find((h) => h.id === effHairId) ?? defaultHair;
      const effNailId = sc.nailPresetId || defaultNailId;

      const configFingerprint = computeImagePromptConfigFingerprint({
        motionMode,
        trendSelectionMode,
        trendPresetId: nextTrendPresetId,
        makeupPresetId: effMakeup?.id || effMakeupId,
        hairPresetId: effHair?.id || effHairId,
        nailPresetId: effNailId,
        backgroundLabel: resolvedBgLabel,
        speakingMode: sc.speakingMode,
      });
      const configFingerprintChanged =
        Boolean(sc.imagePromptConfigFingerprint) &&
        sc.imagePromptConfigFingerprint !== configFingerprint;

      const isConfigUpToDate = !motionOrTrendChanged && !configFingerprintChanged;

      const isRequested = !requestedSceneSet || requestedSceneSet.has(sc.sceneNumber);
      const hasExistingPrompt = (sc.imagePrompt || "").trim().length >= 30;
      const isUserEdited = sc.promptSource === "user_edited";

      let needsCompile = isRequested;
      let skipReason: string | undefined;
      if (!isRequested) {
        needsCompile = false;
        skipReason = "not_requested";
      } else if (hasUploadedImage || asset?.imagesApproved) {
        needsCompile = false;
        skipReason = "image_locked";
      } else if (isUserEdited && !forceRegenerate) {
        needsCompile = false;
        skipReason = "user_edited";
      } else if (hasExistingPrompt && !forceRegenerate && isConfigUpToDate) {
        needsCompile = false;
        skipReason = "already_compiled";
      }

      const isActiveDanceScene = Boolean(
        trendPreset && !isDeprecatedTrendPresetId(nextTrendPresetId)
      );
      const effectiveOutfitLock = isActiveDanceScene
        ? isLookbook
          ? buildEffectiveDanceOutfitLock(outfitLock)
          : [
              `MAIN PRODUCT: ${buildEffectiveDanceOutfitLock(product.analysis.englishProductLockPrompt)}`,
              product.selectedColor ? `COLORWAY: ${product.selectedColor}` : "",
              filterStylingItemsForDance(stylingItems).length > 0
                ? `PAIRED STYLING ITEMS (BAGS/HANDHELD PROPS REMOVED FOR DANCE): ${filterStylingItemsForDance(
                    stylingItems
                  )
                    .map(
                      (it) =>
                        `[${it.slot}] ${it.name}: ${buildEffectiveDanceOutfitLock(
                          stripWardrobePositionTag(it.englishVisualLock)
                        )}`
                    )
                    .join(" | ")}`
                : "",
            ]
              .filter(Boolean)
              .join("\n")
        : outfitLock;

      preparedScenes.push({
        scene: updatedScene,
        outfitLock: effectiveOutfitLock,
        isActiveDanceScene,
        makeupDirective: softenGlassSkinDirective(effMakeup?.englishDirective),
        hairDirective: effHair?.englishDirective || "long straight jet-black hair with wispy see-through bangs",
        nailDirective: resolveNailPresetDirective(effNailId),
        configFingerprint,
        isConfigUpToDate,
        needsCompile,
        skipReason,
      });
    }

    const targets = preparedScenes.filter((item) => item.needsCompile);
    const compiledMap = new Map<number, string>();

    if (targets.length > 0) {
      const isOutdoor = isCustomUploadedBackground({
        backgroundType: lookbookCfg?.backgroundType,
        backgroundImageUrl: brief.backgroundImageUrl,
        homeBackgroundUrls: (koc.homeBackgrounds ?? []).map((b) => b.imageUrl),
      });
      const isPhotoMode = isLookbook && isLookbookPhotoMode(lookbookCfg);
      const photoVibe = lookbookCfg?.photoVibe ?? "natural_pretty";
      const usedPhotoPoseIds = new Set<string>();
      const isTemplateCloneCampaign =
        isLookbook &&
        !isPhotoMode &&
        (lookbookCfg?.actingMode ?? "template_clone") === "template_clone";
      const isPaperDollMatchCut =
        isLookbook &&
        !isPhotoMode &&
        lookbookCfg?.templateId === "paper_doll_match_cut";

      // Phase 2B.4: Pre-compute deterministic DanceCampaignPlan per distinct trendId (supports multi-preset campaigns)
      const activeDanceScenes = preparedScenes.filter((p) => p.isActiveDanceScene);
      const dancePlanByTrendId = new Map<
        TikTokTrendPresetId,
        {
          source: NonNullable<ReturnType<typeof getDanceSourceById>>;
          plan: ReturnType<typeof buildDanceCampaignPlan>;
          sceneNumbers: number[];
          originHipX: number;
        }
      >();
      const scenesByTrendId = new Map<TikTokTrendPresetId, number[]>();
      for (const item of activeDanceScenes) {
        const tid = item.scene.trendPresetId;
        if (!tid) continue;
        const list = scenesByTrendId.get(tid) ?? [];
        list.push(item.scene.sceneNumber);
        scenesByTrendId.set(tid, list);
      }
      for (const [tid, sceneNumbers] of scenesByTrendId.entries()) {
        const src = getDanceSourceById(tid);
        if (!src || sceneNumbers.length === 0) continue;
        const plan = buildDanceCampaignPlan({
          source: src,
          lookCount: sceneNumbers.length,
          supportedRenderDurationsSec: [4, 6, 8],
        });
        const originAnchor = resolveMotionAnchorAt(src.id, 0);
        const originHipX = originAnchor.bodyLandmarks.hip_center?.x ?? 0.5;
        dancePlanByTrendId.set(tid, { source: src, plan, sceneNumbers, originHipX });
      }

      const sceneSpecsText = targets
        .map((t) => {
          const sc = t.scene;
          const trendEntry =
            t.isActiveDanceScene && sc.trendPresetId
              ? dancePlanByTrendId.get(sc.trendPresetId) ?? null
              : null;
          const danceLookIdx = trendEntry
            ? trendEntry.sceneNumbers.indexOf(sc.sceneNumber)
            : -1;
          const danceLookPlan =
            trendEntry && danceLookIdx >= 0
              ? trendEntry.plan.looks[danceLookIdx] ?? null
              : null;
          const dancePoseDirective =
            t.isActiveDanceScene && danceLookPlan && trendEntry
              ? (() => {
                  const anchor = resolveMotionAnchorAt(
                    trendEntry.source.id,
                    danceLookPlan.renderStartSec
                  );
                  const retargeted = retargetMotionAnchorToXu({
                    anchor,
                    framing: trendEntry.source.framing,
                    sourceOriginHipX: trendEntry.originHipX,
                    outfitHasNoHat: !/\b(hat|beanie|cap|beret)\b|mũ/i.test(
                      `${sc.title || ""} ${t.outfitLock}`
                    ),
                  });
                  return [
                    `[PHASE 2B.4 POSE-CONDITIONED START FRAME — ${anchor.id} · Strategy C 4-Ref Fallback (Structured Pose Directive)]`,
                    retargeted.imagePoseDirective,
                  ].join("\n");
                })()
              : "";
          const trendDir = sc.trendPresetId
            ? [
                buildTrendImageFramingDirective(sc.trendPresetId),
                dancePoseDirective,
              ]
                .filter(Boolean)
                .join("\n")
            : "";
          const lipSyncLock =
            sc.speakingMode === "veo_lip_sync"
              ? "MANDATORY FRAMING: Vertical 9:16 eye-level medium close-up (chest-up framing) so her face is crisp for Vietnamese lip-sync."
              : "";
          const presetFraming = sc.trendPresetId
            ? TIKTOK_TREND_PRESET_MAP[sc.trendPresetId]?.framing
            : undefined;
          const isMediumUpper =
            sc.speakingMode === "veo_lip_sync" ||
            sc.framingEnum === "medium_upper_body" ||
            presetFraming === "medium_upper_body" ||
            (!sc.framingEnum &&
              !presetFraming &&
              /medium\s+upper|mid[- ]?thigh|nửa\s*người|từ\s*đùi/i.test(
                sc.shotType || ""
              ));
          const isCloseupOrNonFullBody =
            sc.framingEnum === "closeup_detail" ||
            sc.framingEnum === "medium_closeup_intro" ||
            sc.speakingMode === "veo_lip_sync" ||
            /close[- ]?up|cận\s*(?:cảnh|chi\s*tiết|mặt)|mid[- ]?thigh|chest[- ]?up|upper[- ]?body|nửa\s*người/i.test(
              sc.shotType || ""
            );
          const isEligibleLookbookIndoorFullBody =
            isLookbook &&
            !isOutdoor &&
            sc.sceneRole !== "intro_bundle" &&
            !isMediumUpper &&
            !isCloseupOrNonFullBody &&
            !(presetFraming && presetFraming !== "full_body");
          const footwearFallback = resolveSmartFootwearFallbackDirective({
            outfitText: `${sc.title || ""} ${t.outfitLock}`,
            isOutdoorCustom: isOutdoor,
            isMediumUpperBody: isMediumUpper || isCloseupOrNonFullBody,
            isIntro: sc.sceneRole === "intro_bundle",
          });
          const enforceTemplateCloneLock =
            isTemplateCloneCampaign &&
            !sc.trendPresetId &&
            sc.sceneRole !== "intro_bundle";
          const templateCloneLockDirective = enforceTemplateCloneLock
            ? [
                `[TEMPLATE CLONE 1:1 LOCK — MINIMAL EXPRESSION & EXACT TEMPLATE POSE]:`,
                `- Expression: Calm, cool, neutral minimalist fashion-editorial expression looking steadily into the camera lens with relaxed closed lips (STRICTLY ZERO open-tooth smile, ZERO wide grin, ZERO wink, ZERO pout, ZERO closed eyes, ZERO bashful/surprised acting).`,
                isPaperDollMatchCut && isEligibleLookbookIndoorFullBody
                  ? `- Pose & Scale (Paper-Doll Match-Cut — Indoor): Xu's full head-to-shoe figure should occupy ~80% of the vertical 9:16 frame height (reference balance: ~81% subject, ~11% headroom, ~8% floor margin below uncropped shoes) with natural iPhone 18 Pro Max 1x waist/belly-height (~85–95cm) gentle ~2–3° upward perspective, standing front-facing centered on the vertical axis across all Looks with only subtle natural hand/weight micro-variation (no 180° turns, no stepping off-axis, no back-turned poses).`
                  : isPaperDollMatchCut && isOutdoor && !isMediumUpper && !isCloseupOrNonFullBody
                    ? `- Pose & Scale (Paper-Doll Match-Cut ref-39@v1 — Outdoor / Custom BG): Xu's full head-to-shoe figure MUST occupy ~70% of the vertical 9:16 frame height (~22–23% breathable sky/scenery headroom above head, ~7–8% clean ground margin below uncropped shoes), standing strictly front-facing centered on the exact X=50% vertical axis with identical tripod distance and ground horizon across all Looks; only subtle natural hand/weight micro-variation (STRICTLY ZERO 180° turns, ZERO mid-step off-axis, ZERO back-turned over-the-shoulder poses, ZERO hands hidden behind back).`
                    : `- Pose (${bp?.blueprintVersion || "Lookbook Template"}): Keep posture clean, grounded, and 100% faithful to this scene's assigned framing (${sc.framingEnum || sc.shotType}) and axis (ZERO exaggerated 180° spins, ZERO back-turned poses, ZERO theatrical gestures).`,
              ].join("\n")
            : "";
          const photoModeDirective = isPhotoMode
            ? (() => {
                const assigned = assignPhotoDirectionForLook({
                  lookIndex: Math.max(0, sc.sceneNumber - 1),
                  outfitText: `${sc.title || ""} ${t.outfitLock}`,
                  vibe: photoVibe,
                  isOutdoor,
                  usedPoseIds: usedPhotoPoseIds,
                });
                return buildPhotoLookbookPromptDirective({
                  vibe: photoVibe,
                  poseEn: assigned.pose.poseEn,
                  expressionEn: assigned.expression.expressionEn,
                });
              })()
            : "";
          const indoorFullBodyCameraNote =
            isEligibleLookbookIndoorFullBody &&
            !(enforceTemplateCloneLock && isPaperDollMatchCut)
              ? `Indoor Full-Body Camera (this scene only): Candid vertical 9:16 iPhone 18 Pro Max 1x rear-camera aesthetic, waist/belly height (~85–95cm reference), gentle ~2–3° upward tilt, flexible natural distance, ~80% subject height (~81% person / ~11% headroom / ~8% floor margin below uncropped shoes) — avoid conflicting 50mm / 2.5–2.7m / 100–110cm optical specs.`
              : "";
          return [
            `--- SCENE SC-0${sc.sceneNumber}: "${sc.title}" ---`,
            `Role: ${sc.sceneRole || sc.purpose || "scene"} | Shot: ${sc.shotType} | Camera: ${isPhotoMode ? "Static still editorial photo (NOT video start-frame)" : sc.cameraMovement}`,
            enforceTemplateCloneLock
              ? `Action plan: Match ${bp?.blueprintVersion || "Template"} 1:1 — grounded editorial stance with subtle garment/bag hand placement only.`
              : `Action plan (Vi): ${sc.actionDescription}`,
            enforceTemplateCloneLock
              ? `Expression & gaze: Calm, cool, neutral editorial gaze directly into the lens with relaxed closed lips (NO smile/wink/closed eyes).`
              : `Expression & gaze: ${sc.expressionAndGaze || "Natural relaxed KOC expression"}`,
            !isPhotoMode && !enforceTemplateCloneLock && !sc.trendPresetId && sc.actingPlan?.startFrameState
              ? `Start-Frame physical pose: ${sc.actingPlan.startFrameState}`
              : "",
            `Makeup: ${t.makeupDirective}`,
            `Hair: ${t.hairDirective}`,
            `Nails: ${t.nailDirective}`,
            t.isActiveDanceScene
              ? `EFFECTIVE DANCE OUTFIT LOCK (PRESERVE GARMENTS, FOOTWEAR, JEWELRY & HAIR ACCESSORIES 100%; OMIT BAGS, BAG STRAPS & HANDHELD PROPS EVEN IF SHOWN IN REFERENCE):\n${t.outfitLock}`
              : `EXACT OUTFIT / PRODUCT LOCK (COPY EVERY COLOR, PATTERN & ACCESSORY VERBATIM — ZERO DRIFT):\n${t.outfitLock}`,
            footwearFallback,
            indoorFullBodyCameraNote,
            photoModeDirective,
            templateCloneLockDirective,
            trendDir,
            lipSyncLock,
          ]
            .filter(Boolean)
            .join("\n");
        })
        .join("\n\n");

      const allTargetsAreActiveDance = targets.every((t) => t.isActiveDanceScene);
      const hasAnyActiveDance = targets.some((t) => t.isActiveDanceScene);

      const compilerPrompt = `You are Agent 03b — Specialist 9:16 Keyframe Image Prompt Compiler for Vietnamese Fashion KOC "${koc.name}" (${heightText} / ${weightKg}kg).
Your ONLY job is to compile ${
        isLookbook && allTargetsAreActiveDance
          ? "concise, pose-focused English Start-Frame `imagePrompt` strings (35–65 words each)"
          : "rich, photorealistic, motion-ready English `imagePrompt` strings (90–160 words each)"
      } for the ${targets.length} target scene(s) below.

=== KOC IDENTITY & ENVIRONMENT LOCK ===
- Character DNA (bone structure & proportions ONLY — NEVER let bare-face DNA override the per-scene Makeup directive below): ${koc.characterDna}
- Locked Background / Environment: ${
        isOutdoor
          ? `Outdoor / custom setting "${resolvedBgLabel}" with natural daylight.`
          : `Locked modern Vietnamese apartment "${resolvedBgLabel}" (dark walnut wood plank flooring, dark walnut baseboards, warm off-white walls, soft diffused natural daylight, all visible interior lamps such as the curved wooden floor lamp or scalloped ceiling lamp switched OFF).`
      }
${bp ? `- Lookbook Blueprint: ${bp.blueprintVersion} (${bp.expectedFraming} · ${bp.expectedCameraAxis}).` : ""}

=== CRITICAL START-FRAME IMAGE RULES ===
1. ${
        isLookbook
          ? "Every `imagePrompt` MUST describe ONE single photorealistic vertical 9:16 fashion photograph at ONE single captured moment (one pose, one hand configuration, one expression, one gaze; specify supporting leg and left/right hand from Xu's perspective when known; realistic skin micro-texture, natural fabric folds, ZERO AI plastic glow, ZERO text/watermarks, ZERO collage or split frames, ZERO extra unlisted props). NEVER include BPM, timeline timestamps, routine names, multi-step sequential actions, camera movement over time, or ending states. Apply any per-scene `Indoor Full-Body Camera (this scene only)` note ONLY to that scene; never apply indoor full-body camera rules to outdoor, intro, close-up, lip-sync, or medium upper-body shots."
          : "Every `imagePrompt` MUST produce a crisp, authentic vertical 9:16 iPhone/editorial fashion photo (realistic skin micro-texture, natural fabric folds, ZERO AI plastic glow, ZERO text/watermarks, ZERO extra unlisted props)."
      }
2. Pose & Start-Frame Physics: ${
        allTargetsAreActiveDance
          ? `STRICT TIKTOK DANCE START-FRAME MODE (Phase 2B.4) — Match each look's exact [PHASE 2B.4 POSE-CONDITIONED START FRAME] target static pose, body orientation, relative horizontal placement, and grounded lower-body stance. NEVER write "captured mid-dance" or "performing a TikTok dance" — describe a crisp, grounded Start Frame. For full-body dance scenes, ALWAYS specify BOTH upper body (torso, shoulders, exact left & right arm/hand placement, both hands empty) AND lower body (hips, weight-bearing supporting leg, knee state, and feet placement) plus single-moment facial expression and eye gaze.${
              isLookbook
                ? " IMPORTANT FOR LOOKBOOK DANCE: Keep each `imagePrompt` concise (35–65 words) and strictly focused on POSE, LOWER-BODY STANCE, PLACEMENT, EXPRESSION, and GAZE — DO NOT repeat character age/ethnicity/hair/makeup, outfit garment lists, room walls/flooring/lighting, or camera specs (those are already rendered by dedicated Identity, Body Proportions, Outfit, and Camera blocks)."
                : ""
            } DO NOT force standing straight, DO NOT force arms relaxed at sides, DO NOT force X=50% centering when the dance shifts off-center, and ZERO fashion-catalog or contrapposto posing.`
          : isTemplateCloneCampaign
            ? `STRICT TEMPLATE CLONE 1:1 MODE${hasAnyActiveDance ? " (APPLIES ONLY TO NON-DANCE SCENES — scenes with [PHASE 2B.4 POSE-CONDITIONED START FRAME] or [TREND DANCE START-FRAME LOCK] MUST follow their exact Phase 2B.4 pose/placement/hands-free dance rules instead of static X=50% centering)" : ""} — Follow each scene's [TEMPLATE CLONE 1:1 LOCK] strictly: keep KOC Xu's face calm/cool/neutral with relaxed closed lips and direct lens gaze, and keep her body aligned to the exact Template axis (e.g. centered X=50% front-facing for Paper-Doll Match-Cut, ZERO 180° turns, ZERO open-tooth smiles, ZERO closed eyes, ZERO looking back over shoulder).`
            : `Place KOC Xu in a natural, candid, motion-ready pose (NOT a stiff ID-photo mannequin stare) that physically prepares for the scene's opening action (e.g. contrapposto stance, bag on exact consistent shoulder for Fashion Showcase).${hasAnyActiveDance ? " For any scene carrying [PHASE 2B.4 POSE-CONDITIONED START FRAME], match its exact target static pose, body orientation, relative screen placement, and incoming motion energy with both hands completely empty of bags/props (DO NOT force standing straight or X=50% centering)." : ""}`
      }
3. ${
        allTargetsAreActiveDance
          ? "For every Dance scene, strictly follow its EFFECTIVE DANCE OUTFIT LOCK: preserve EVERY garment, shoe, jewelry piece, belt, headwear, scarf, and hair accessory verbatim with zero color/item drift, while REMOVING all handbags, shoulder/crossbody/tote bags, backpacks, bag straps, and handheld props (preserve garment straps and footwear straps visible in the outfit reference; reconstruct any occluded garment fabric cleanly)."
          : hasAnyActiveDance
            ? "For Fashion Showcase scenes, include EVERY garment, shoe, bag, and accessory from EXACT OUTFIT / PRODUCT LOCK verbatim; for Dance scenes carrying EFFECTIVE DANCE OUTFIT LOCK, preserve garments, footwear, jewelry & hair accessories 100% while REMOVING all bags and handheld props."
            : "Include EVERY garment, shoe, bag, and accessory from that scene's EXACT OUTFIT / PRODUCT LOCK verbatim with zero color or item drift (and zero bleed from other looks)."
      }
4. Strictly follow any [TREND DANCE START-FRAME LOCK], [FOOTWEAR FALLBACK], or chest-up lip-sync framing directive attached to a scene. NEVER write "barefoot" or show bare feet in full-body fashion shots; when an outfit lock omits shoes, always pair the outfit with tasteful 4–7cm heeled slingbacks/Mary Janes (or clean white sneakers for casual/denim sets).
5. Return EXACTLY the ${targets.length} sceneNumber(s) listed below.

=== TARGET SCENES ===
${sceneSpecsText}`;

      const { object } = await runWithModelFallback(
        AI_MODELS.deep,
        (modelId, signal, googleProvider) =>
          generateObject({
            model: googleProvider(modelId),
            maxRetries: 0,
            maxTokens: getRecommendedMaxOutputTokens("deep"),
            providerOptions: buildAiSdkGoogleOptions(modelId, "deep"),
            abortSignal: signal,
            schema: CompiledImagePromptsSchema,
            prompt: compilerPrompt,
          }),
        {
          label: "Agent03b-ImagePromptCompiler",
          agentId: "creative_director",
          perModelTimeoutMs: 18_000,
          totalBudgetMs: 45_000,
          modalities: ["text"],
          cloudflareFallback: (cfModelId, signal) =>
            runCloudflareStructuredObject({
              modelId: cfModelId,
              schema: CompiledImagePromptsSchema,
              prompt: compilerPrompt,
              maxOutputTokens: getRecommendedMaxOutputTokens("deep"),
              signal,
              label: "Agent03b-ImagePromptCompiler",
            }),
        }
      );

      for (const item of object.scenes) {
        const cleaned = (item.imagePrompt || "").trim();
        if (cleaned.length >= 20) {
          compiledMap.set(Math.round(item.sceneNumber), cleaned);
        }
      }
    }

    // Merge deterministically into brief.scenes via atomic CAS
    const atomicResult = await updateVideoBriefAtomic({
      briefId,
      productId,
      computeNext: (latest) => {
        const preparedByNum = new Map(
          preparedScenes.map((p) => [p.scene.sceneNumber, p])
        );
        const nextScenes = (latest.scenes ?? []).map((sc) => {
          const prep = preparedByNum.get(sc.sceneNumber);
          if (!prep) return sc;
          // Codex Round-3 #1: When retrying a subset (`sceneNumbers`), never mutate or stamp
          // a new configFingerprint onto un-retried scenes outside the retry subset!
          if (prep.skipReason === "not_requested") {
            return sc;
          }
          const compiledPrompt = compiledMap.get(sc.sceneNumber);
          const compileSucceeded = Boolean(compiledPrompt);
          // Only stamp the new configFingerprint when compilation succeeded OR the scene
          // was explicitly verified as already compiled & matching current config.
          const canStampFingerprint =
            compileSucceeded ||
            (prep.skipReason === "already_compiled" &&
              prep.isConfigUpToDate &&
              (sc.imagePrompt || "").trim().length >= 30);
          return {
            ...sc,
            motionMode: prep.scene.motionMode,
            trendSelectionMode: prep.scene.trendSelectionMode,
            trendPresetId: prep.scene.trendPresetId,
            recommendedClipSec: prep.scene.recommendedClipSec,
            durationSec: prep.scene.durationSec,
            shotType: prep.scene.shotType,
            framingEnum: prep.scene.framingEnum,
            ...(compiledPrompt ? { imagePrompt: compiledPrompt } : {}),
            ...(canStampFingerprint
              ? { imagePromptConfigFingerprint: prep.configFingerprint }
              : {}),
          };
        });

        const nextTotalDurationSec = Math.max(
          4,
          Math.min(
            80,
            Math.round(nextScenes.reduce((sum, s) => sum + (s.durationSec || 4), 0))
          )
        );
        const missingSceneNumbers = nextScenes
          .filter((s) => {
            const sa = sceneAssetsByNumber.get(s.sceneNumber);
            if (sa?.angleImageUrl) return false;
            if ((s.imagePrompt || "").trim().length < 30) return true;
            if (s.promptSource === "user_edited") return false;
            const prep = preparedByNum.get(s.sceneNumber);
            if (!prep) return false;
            if (compiledMap.has(s.sceneNumber)) return false;
            if (prep.needsCompile || !prep.isConfigUpToDate) {
              return s.imagePromptConfigFingerprint !== prep.configFingerprint;
            }
            return false;
          })
          .map((s) => s.sceneNumber);

        return {
          setValues: {
            scenes: nextScenes,
            totalDurationSec: nextTotalDurationSec,
          },
          result: {
            compiledSceneNumbers: Array.from(compiledMap.keys()),
            skippedSceneNumbers: preparedScenes
              .filter((p) => !p.needsCompile)
              .map((p) => p.scene.sceneNumber),
            missingSceneNumbers,
          },
        };
      },
    });

    // Also persist motionMode / trendSelectionMode on LookbookCampaignConfig if Lookbook
    let updatedProduct = product;
    if (isLookbook && lookbookCfg) {
      const nextCfg: LookbookCampaignConfig = {
        ...lookbookCfg,
        motionMode,
        trendSelectionMode,
      };
      const [prodRow] = await db
        .update(products)
        .set({
          analysis: {
            ...product.analysis,
            lookbookConfig: nextCfg,
          },
        })
        .where(eq(products.id, productId))
        .returning();
      if (prodRow) updatedProduct = prodRow;
    }

    const missingSceneNumbers = atomicResult.result?.missingSceneNumbers ?? [];

    return NextResponse.json({
      brief: atomicResult.brief ?? brief,
      product: updatedProduct,
      compiledSceneNumbers: atomicResult.result?.compiledSceneNumbers ?? [],
      skippedSceneNumbers: atomicResult.result?.skippedSceneNumbers ?? [],
      missingSceneNumbers,
      allRequiredCompiled: missingSceneNumbers.length === 0,
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Biên soạn Image Prompt (Chặng 2) thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

