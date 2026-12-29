import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { kocProfiles, products, videoAssets, videoBriefs } from "@/db/schema";
import {
  AI_MODELS,
  buildGenAiThinkingConfig,
  getRecommendedMaxOutputTokens,
  runCloudflareStructuredObject,
  runWithKeyAndModelFallback,
} from "@/lib/ai/clients";
import { updateVideoBriefAtomic } from "@/lib/db/optimistic-jsonb";
import { fetchMediaAsBase64 } from "@/lib/storage";
import { LOOKBOOK_BLUEPRINTS, isLookbookCampaign } from "@/lib/lookbook-blueprints";
import {
  computeDecorVideoInputFingerprint,
  isDecorCampaign,
  normalizeDecorVideoEngine,
  resolveDecorConfig,
} from "@/lib/decor-blueprints";
import {
  DECOR_HAND_ANATOMY_LOCK,
  GROK_MAX_PROMPT_CHARS,
  buildDecorSharedLockBlock,
  buildDecorVideoDirectorSystemPrompt,
  clampGrokPromptLength,
  splitDecorVoiceoverForScenes,
} from "@/lib/ai/skills/decor-reverse-keyframe.skill";
import { stripWardrobePositionTag } from "@/lib/lookbook-prompt";
import {
  ASMR_FOLEY_PROMPTS,
  VIETNAMESE_LIP_SYNC_DIRECTIVE,
  XU_VOICE_DNA_LOCK,
} from "@/lib/ai/skills/veo-prompt-craft.skill";
import {
  TIKTOK_TREND_PRESET_MAP,
  buildEffectiveDanceOutfitLock,
  buildTrendVisionDirective,
  computeVisionVideoInputFingerprint,
  enforceBagHandConsistencyInVeoPrompt,
  getDanceSourceById,
  isDeprecatedTrendPresetId,
  isSceneDanceEligible,
  normalizeMotionMode,
  normalizeTrendSelectionMode,
  resolveTrendPresetForScene,
} from "@/lib/ai/skills/tiktok-dance-trends.skill";
import { buildDanceCampaignPlan } from "@/lib/ai/choreography-planner";
import {
  compileDanceRenderClipPrompt,
  validateCompiledDancePrompt,
  type CompiledDanceClipPrompt,
} from "@/lib/ai/dance-video-prompt-compiler";
import type {
  MotionMode,
  TikTokTrendPresetId,
  TrendSelectionMode,
} from "@/types/agent";

export const maxDuration = 60;

const VisionVideoPromptSchema = z.object({
  observedStartFrameVi: z
    .string()
    .optional()
    .default("")
    .describe(
      "Tóm tắt ngắn 1 câu tiếng Việt những gì Vision nhìn thấy ở ảnh Bước 3 (tư thế chân/tay, hướng nhìn, vị trí túi, trạng thái đèn phòng)."
    ),
  veoVideoPrompt: z
    .string()
    .describe(
      "Production-ready 4-layer English Veo 3 Image-to-Video prompt (220-320 words) grounded 100% in the attached Step 3 photo."
    ),
});

function parseStructuredJson<S extends z.ZodTypeAny>(
  rawText: string,
  schema: S
): z.infer<S> {
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const firstBrace = candidate.indexOf("{");
  const lastBrace = candidate.lastIndexOf("}");
  const jsonSlice =
    firstBrace >= 0 && lastBrace > firstBrace
      ? candidate.slice(firstBrace, lastBrace + 1)
      : candidate;
  const parsed: unknown = JSON.parse(jsonSlice);
  return schema.parse(parsed);
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      briefId?: number;
      sceneNumber?: number;
      clipIndex?: number;
      forceRegenerate?: boolean;
      motionModeOverride?: MotionMode;
      trendSelectionModeOverride?: TrendSelectionMode;
      overrideHandsFreeBlock?: boolean;
    };

    const briefId = Number(body.briefId);
    const sceneNumber = Number(body.sceneNumber);
    if (!Number.isInteger(briefId) || briefId <= 0 || !Number.isInteger(sceneNumber) || sceneNumber <= 0) {
      return NextResponse.json(
        { error: "Thiếu briefId hoặc sceneNumber hợp lệ." },
        { status: 400 }
      );
    }

    const db = getDb();
    const [[brief], [koc], [asset]] = await Promise.all([
      db.select().from(videoBriefs).where(eq(videoBriefs.id, briefId)).limit(1),
      db.select().from(kocProfiles).limit(1),
      db.select().from(videoAssets).where(eq(videoAssets.briefId, briefId)).limit(1),
    ]);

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

    if (!product || !product.analysis) {
      return NextResponse.json(
        { error: "Không tìm thấy sản phẩm hoặc dữ liệu phân tích." },
        { status: 404 }
      );
    }

    const sceneIndex = (brief.scenes ?? []).findIndex(
      (s) => s.sceneNumber === sceneNumber
    );
    if (sceneIndex === -1) {
      return NextResponse.json(
        { error: `Không tìm thấy cảnh SC-0${sceneNumber} trong kịch bản.` },
        { status: 404 }
      );
    }
    const scene = brief.scenes[sceneIndex];

    // ── Early Dedicated Branch: Faceless Decor & Flower Arrangement Studio ──
    // Independent of KOC profile; reads BOTH Start Frame + End Frame into Gemini Vision.
    if (isDecorCampaign(product)) {
      const decorCfg = resolveDecorConfig(product.analysis);
      const engine = normalizeDecorVideoEngine(decorCfg.videoEngine);
      const totalScenes = (brief.scenes ?? []).length || 1;
      const sceneDurationSec = Math.max(
        3,
        Math.min(15, Math.round(scene.durationSec || (engine === "gemini_10s" ? 10 : 8)))
      );
      const decorSa = (asset?.sceneAssets ?? []).find(
        (x) => x.sceneNumber === sceneNumber
      );
      const slots = decorCfg.keyframeSlots ?? [];
      const isSingleClip = engine === "gemini_10s" || engine === "veo_1x8s";
      const fallbackStart = isSingleClip
        ? slots.find((s) => s.slotNumber === 1)?.imageUrl
        : slots.find((s) => s.slotNumber === sceneNumber)?.imageUrl;
      const fallbackEnd = isSingleClip
        ? slots.find((s) => s.slotNumber === 2)?.imageUrl
        : slots.find((s) => s.slotNumber === sceneNumber + 1)?.imageUrl;

      const startImageUrl = decorSa?.angleImageUrl || fallbackStart || null;
      const endImageUrl = decorSa?.endImageUrl || fallbackEnd || null;

      if (!startImageUrl || !endImageUrl) {
        return NextResponse.json(
          {
            error: `Cảnh SC-0${sceneNumber} cần đủ cả 2 ảnh Start Frame và End Frame ở Bước 3 trước khi Agent 04v viết Prompt Video.`,
          },
          { status: 400 }
        );
      }

      const effectiveVoiceover =
        engine !== "gemini_10s"
          ? (scene.voice || "").trim() ||
            splitDecorVoiceoverForScenes(
              brief.voiceoverScript || "",
              sceneNumber,
              totalScenes
            )
          : (scene.voice || brief.voiceoverScript || "").trim();

      const inputFingerprint = computeDecorVideoInputFingerprint({
        startImageUrl,
        endImageUrl,
        videoEngine: engine,
        actorMode: decorCfg.actorMode,
        subNiche: decorCfg.subNiche,
        voiceoverLine: `${sceneDurationSec}s|${effectiveVoiceover}`,
      });

      if (
        !body.forceRegenerate &&
        scene.veoPromptSource === "vision_from_image" &&
        scene.veoPromptInputFingerprint === inputFingerprint &&
        (scene.veoVideoPrompt || "").trim().length > 40
      ) {
        return NextResponse.json({
          brief,
          scene,
          cached: true,
          charCount: scene.veoVideoPrompt.length,
          truncated: false,
        });
      }

      const [startMedia, endMedia] = await Promise.all([
        fetchMediaAsBase64(startImageUrl),
        fetchMediaAsBase64(endImageUrl),
      ]);

      const systemPrompt = buildDecorVideoDirectorSystemPrompt({
        subNiche: decorCfg.subNiche,
        actorMode: decorCfg.actorMode,
        videoEngine: engine,
        sceneNumber,
        durationSec: sceneDurationSec,
        productName: product.name,
        englishProductLock: product.analysis.englishProductLockPrompt,
        voiceoverLine: effectiveVoiceover,
      });

      const userInstruction = `Analyze BOTH attached photos carefully:
- IMAGE 1 (Start Frame): Exact opening state.
- IMAGE 2 (End Frame): Exact final state.${
        decorCfg.subNiche === "tet_table_tray"
          ? "\n- INVENTORY REQUIREMENT: Carefully count EVERY visible fruit, treat, cluster, flower arch, fan, or ribbon in IMAGE 2 (exact quantities, aesthetic shape, symmetry, facing direction, and layer position) so the timeline places them in true physical bottom-up order at exact Image 2 scale."
          : ""
      }

Return ONLY valid JSON:
{
  "observedStartFrameVi": "Tóm tắt ngắn 1 câu tiếng Việt về sự khác biệt chính từ Ảnh 1 sang Ảnh 2 (số lượng từng loại quả/cành/món đồ cần đặt).",
  "veoVideoPrompt": "The complete ready-to-paste ${engine === "gemini_10s" ? "Gemini 10s (STRICTLY <= 1,850 characters total!)" : `Veo 3.1 ${sceneDurationSec}s`} video prompt."
}`;

      const generated = await runWithKeyAndModelFallback(
        "creative",
        AI_MODELS.standard,
        async (ai, modelId, signal) => {
          const response = await ai.models.generateContent({
            model: modelId,
            contents: [
              {
                role: "user",
                parts: [
                  { text: `${systemPrompt}\n\n${userInstruction}` },
                  { text: "IMAGE 1 (Start Frame / First Frame):" },
                  {
                    inlineData: {
                      mimeType: startMedia.mimeType,
                      data: startMedia.data,
                    },
                  },
                  { text: "IMAGE 2 (End Frame / Final Frame):" },
                  {
                    inlineData: {
                      mimeType: endMedia.mimeType,
                      data: endMedia.data,
                    },
                  },
                ],
              },
            ],
            config: {
              responseMimeType: "application/json",
              maxOutputTokens: getRecommendedMaxOutputTokens("standard"),
              thinkingConfig: buildGenAiThinkingConfig(modelId, "standard"),
              abortSignal: signal,
            },
          });
          return parseStructuredJson(response.text || "", VisionVideoPromptSchema);
        },
        {
          label: `Agent04v-Decor-${decorCfg.videoEngine}-SC0${sceneNumber}`,
          agentId: "creative_director",
          perModelTimeoutMs: 16_000,
          totalBudgetMs: 42_000,
          modalities: ["text", "image"],
          imageCount: 2,
        }
      );

      let finalPrompt = generated.veoVideoPrompt.trim();
      let truncated = false;
      if (engine === "gemini_10s") {
        const lowerInit = finalPrompt.toLowerCase();
        if (
          decorCfg.actorMode === "faceless_hands" &&
          decorCfg.subNiche !== "tet_table_tray" &&
          !lowerInit.includes("enter/exit") &&
          !lowerInit.includes("one full main stem")
        ) {
          finalPrompt = `${finalPrompt}\n${DECOR_HAND_ANATOMY_LOCK}`;
        }
        const clamped = clampGrokPromptLength(finalPrompt, GROK_MAX_PROMPT_CHARS);
        finalPrompt = clamped.text;
        truncated = clamped.truncated;
      } else {
        // Code-assembled Shared Continuity Lock for Veo 3.1 (100% identical across all scenes, zero LLM drift/duplication)
        const sharedLock = buildDecorSharedLockBlock({
          subNiche: decorCfg.subNiche,
          actorMode: decorCfg.actorMode,
          productName: product.name,
          englishProductLock: product.analysis.englishProductLockPrompt,
          voiceoverLine: effectiveVoiceover,
          durationSec: sceneDurationSec,
        });
        const cleanTimeline = finalPrompt
          .replace(/\[SHARED CONTINUITY LOCK\][\s\S]*$/i, "")
          .replace(/\[DECOR VOICE DNA LOCK\][\s\S]*$/i, "")
          .trim();
        finalPrompt = `[SCENE ${sceneNumber} ACTION (${sceneDurationSec}s · Start Image 1 -> End Image 2)]\n${cleanTimeline}\n\n${sharedLock}`;
      }

      const atomic = await updateVideoBriefAtomic({
        briefId,
        productId: brief.productId,
        computeNext: (latestBrief) => {
          const nextScenes = (latestBrief.scenes ?? []).map((s) =>
            s.sceneNumber === sceneNumber
              ? {
                  ...s,
                  veoVideoPrompt: finalPrompt,
                  veoPromptSource: "vision_from_image" as const,
                  veoPromptInputFingerprint: inputFingerprint,
                }
              : s
          );
          return {
            setValues: { scenes: nextScenes },
            result: nextScenes.find((s) => s.sceneNumber === sceneNumber) ?? null,
          };
        },
      });

      return NextResponse.json({
        brief: atomic.brief,
        scene: atomic.result,
        observedStartFrameVi: generated.observedStartFrameVi || "",
        cached: false,
        charCount: finalPrompt.length,
        truncated,
      });
    }

    if (!koc) {
      return NextResponse.json(
        { error: "Không tìm thấy hồ sơ KOC." },
        { status: 404 }
      );
    }

    const isLookbook = isLookbookCampaign(product);
    const lookbookCfg = product.analysis.lookbookConfig ?? null;
    const sa = (asset?.sceneAssets ?? []).find((x) => x.sceneNumber === sceneNumber);

    if (asset?.finalMp4Url) {
      return NextResponse.json(
        {
          error:
            "Chiến dịch đã xuất video hoàn chỉnh — không thể ghi đè prompt vào DB.",
        },
        { status: 409 }
      );
    }

    const forceRegenerate = Boolean(body.forceRegenerate);
    const hasExistingVideo = Boolean(sa?.videoUrl || sa?.veoOperationName);
    const isAlreadyVisionSynced = scene.veoPromptSource === "vision_from_image";
    const isUserEditedVeo =
      scene.veoPromptSource === "user_edited" ||
      (scene.veoPromptSource === undefined &&
        scene.promptSource === "user_edited" &&
        (scene.veoVideoPrompt || "").trim().length >= 30);

    const imageUrl =
      sa?.angleImageUrl || (!isLookbook ? asset?.masterTryOnImageUrl : null);
    if (!imageUrl) {
      return NextResponse.json(
        {
          error: `Cảnh SC-0${sceneNumber} chưa có ảnh thật ở Bước 3 — hãy tạo hoặc upload ảnh trước.`,
        },
        { status: 400 }
      );
    }

    const effectiveMotionMode: MotionMode = normalizeMotionMode(
      body.motionModeOverride ??
        scene.motionMode ??
        lookbookCfg?.motionMode ??
        "pose_default"
    );
    const effectiveTrendSelectionMode: TrendSelectionMode =
      normalizeTrendSelectionMode(
        body.trendSelectionModeOverride ??
          scene.trendSelectionMode ??
          lookbookCfg?.trendSelectionMode ??
          "auto_by_accessories"
      );

    const stylingItems = product.stylingItems ?? [];
    const assignedStyling = isLookbook
      ? stylingItems.find(
          (item) =>
            scene.assignedWardrobeItemId != null &&
            item.wardrobeItemId === scene.assignedWardrobeItemId
        )
      : null;
    const outfitLockText = isLookbook
      ? stripWardrobePositionTag(assignedStyling?.englishVisualLock) ||
        assignedStyling?.name ||
        scene.title
      : [
          product.analysis.englishProductLockPrompt,
          product.selectedColor ? `Colorway: ${product.selectedColor}` : "",
          ...stylingItems.map(
            (it) => `[${it.slot}] ${it.name}: ${stripWardrobePositionTag(it.englishVisualLock)}`
          ),
        ]
          .filter(Boolean)
          .join(" | ");

    const lookIndex = isLookbook
      ? (brief.scenes ?? [])
          .slice(0, sceneIndex)
          .filter((s) => s.sceneRole !== "intro_bundle").length
      : sceneIndex;

    const danceEligible = isSceneDanceEligible(scene, effectiveMotionMode);
    const shouldForceReassign =
      body.trendSelectionModeOverride !== undefined &&
      body.trendSelectionModeOverride !== scene.trendSelectionMode;
    let effectiveTrendPresetId: TikTokTrendPresetId | null = null;
    if (danceEligible) {
      effectiveTrendPresetId = resolveTrendPresetForScene({
        selectionMode: effectiveTrendSelectionMode,
        outfitText: `${scene.title} ${outfitLockText}`,
        sceneIndex: lookIndex,
        productCategory: product.category,
        audioBeatMap: brief.audioBeatMap ?? null,
        existingPresetId: scene.trendPresetId ?? null,
        forceReassign: shouldForceReassign,
      });
    }

    const isLipSync =
      brief.deliveryMode === "veo_talking_head" &&
      scene.speakingMode === "veo_lip_sync" &&
      Boolean(scene.voice?.trim());

    const isDynamicOutdoor =
      isLookbook &&
      lookbookCfg?.backgroundType === "outdoor_custom" &&
      lookbookCfg?.outdoorCameraMode === "dynamic_travel_angle";

    const bp =
      isLookbook &&
      lookbookCfg?.templateId &&
      lookbookCfg.templateId in LOOKBOOK_BLUEPRINTS
        ? LOOKBOOK_BLUEPRINTS[lookbookCfg.templateId]
        : null;

    const isActiveDanceMode = Boolean(
      effectiveTrendPresetId && !isDeprecatedTrendPresetId(effectiveTrendPresetId)
    );

    const effectiveOutfitLockText = isActiveDanceMode
      ? buildEffectiveDanceOutfitLock(outfitLockText)
      : outfitLockText;

    // Phase 2C: Deterministic Dance Video Prompt Compiler (single source of truth for active dance mode)
    const activeDanceSource =
      isActiveDanceMode && effectiveTrendPresetId
        ? getDanceSourceById(effectiveTrendPresetId)
        : null;
    const totalDanceLooks = (brief.scenes ?? []).filter(
      (s) => s.sceneRole !== "intro_bundle" && s.speakingMode !== "veo_lip_sync"
    ).length;
    const requestedClipIndex =
      typeof body.clipIndex === "number" && Number.isInteger(body.clipIndex) && body.clipIndex >= 0
        ? body.clipIndex
        : 0;
    let compiledDanceClip: CompiledDanceClipPrompt | null = null;
    let activeTargetRenderClip:
      | ReturnType<typeof buildDanceCampaignPlan>["looks"][number]["renderClips"][number]
      | null = null;
    if (activeDanceSource && totalDanceLooks > 0) {
      const dancePlan = buildDanceCampaignPlan({
        source: activeDanceSource,
        lookCount: totalDanceLooks,
        supportedRenderDurationsSec: [4, 6, 8],
      });
      const targetLookPlan =
        dancePlan.looks[Math.min(lookIndex, dancePlan.looks.length - 1)];
      const safeClipIdx = targetLookPlan
        ? Math.min(requestedClipIndex, Math.max(0, targetLookPlan.renderClips.length - 1))
        : 0;
      const targetRenderClip = targetLookPlan?.renderClips[safeClipIdx] ?? null;
      if (targetLookPlan && targetRenderClip) {
        activeTargetRenderClip = targetRenderClip;
        compiledDanceClip = compileDanceRenderClipPrompt({
          plan: dancePlan,
          look: targetLookPlan,
          clip: targetRenderClip,
          kocName: koc.name,
          outfitLock: effectiveOutfitLockText,
          backgroundLock:
            brief.backgroundLabel?.trim() || "Locked KOC apartment room",
        });
      }
    }

    const clipSec: 4 | 6 | 8 = compiledDanceClip
      ? (compiledDanceClip.renderDurationSec as 4 | 6 | 8)
      : effectiveTrendPresetId
        ? TIKTOK_TREND_PRESET_MAP[effectiveTrendPresetId].recommendedClipSec
        : isLipSync
          ? 8
          : scene.recommendedClipSec ??
            (bp ? bp.clipDurationSec : scene.durationSec <= 5 ? 4 : 8);

    const nextInputFingerprint = computeVisionVideoInputFingerprint({
      imageUrl,
      motionMode: effectiveMotionMode,
      trendSelectionMode: effectiveTrendSelectionMode,
      trendPresetId: effectiveTrendPresetId,
      speakingMode: scene.speakingMode,
      voice: scene.voice,
      asmrPreset: scene.asmrPreset || brief.asmrPreset || "none",
      actionDescription:
        requestedClipIndex > 0
          ? `${scene.actionDescription}::clip=${requestedClipIndex}`
          : scene.actionDescription,
      recommendedClipSec: clipSec,
      audioBeatMap: brief.audioBeatMap ?? null,
    });

    if (!forceRegenerate) {
      if (hasExistingVideo) {
        return NextResponse.json({
          briefId: brief.id,
          brief,
          updatedScene: scene,
          sceneNumber,
          skipped: true,
          reason: "has_video",
        });
      }
      if (isUserEditedVeo) {
        return NextResponse.json({
          briefId: brief.id,
          brief,
          updatedScene: scene,
          sceneNumber,
          skipped: true,
          reason: "user_edited",
        });
      }
      if (
        isAlreadyVisionSynced &&
        Boolean(scene.veoPromptInputFingerprint) &&
        scene.veoPromptInputFingerprint === nextInputFingerprint
      ) {
        return NextResponse.json({
          briefId: brief.id,
          brief,
          updatedScene: scene,
          sceneNumber,
          veoPromptInputFingerprint: nextInputFingerprint,
          skipped: true,
          reason: "already_vision_synced",
        });
      }
    }

    if (
      isActiveDanceMode &&
      !body.overrideHandsFreeBlock &&
      sa?.qaReport?.motionReadiness?.checks?.handsFreeForDance?.status === "fail"
    ) {
      return NextResponse.json(
        {
          error:
            `Cảnh SC-0${sceneNumber} ở chế độ TikTok Dance đang bị QA cảnh báo còn túi xách/đạo cụ cầm tay (handsFreeForDance = fail). Hãy sửa/tạo lại ảnh Bước 3 không túi để 2 tay tự do trước khi sinh prompt nhảy!`,
          blockedByHandsFreeQa: true,
        },
        { status: 422 }
      );
    }

    const imageData = await fetchMediaAsBase64(imageUrl);

    const activeAsmr =
      scene.asmrPreset && scene.asmrPreset !== "none"
        ? ASMR_FOLEY_PROMPTS[scene.asmrPreset]
        : brief.asmrPreset && brief.asmrPreset !== "none"
          ? ASMR_FOLEY_PROMPTS[brief.asmrPreset]
          : null;

    const cameraRule = isDynamicOutdoor
      ? `Candid friend-filmed handheld smartphone motion at real-time 1.0x walking pace (${scene.cameraMovement || "natural gentle handheld"}).`
      : `Completely stationary tripod-locked smartphone camera — ZERO zoom, ZERO pan, ZERO tilt, ZERO handheld camera shake.`;

    const isTemplateCloneLook =
      isLookbook &&
      (lookbookCfg?.actingMode ?? "template_clone") === "template_clone" &&
      scene.sceneRole !== "intro_bundle";

    const choreographySection = compiledDanceClip
      ? compiledDanceClip.visionPolishSystemContext
      : effectiveTrendPresetId
        ? buildTrendVisionDirective(effectiveTrendPresetId, brief.audioBeatMap ?? null)
        : isLipSync
          ? [
              `[TALKING HEAD VIETNAMESE LIP-SYNC MODE — ${clipSec}s]`,
            `Exact Vietnamese Dialogue (MUST embed verbatim): Dialogue (Vietnamese): "${scene.voice!.trim()}"`,
            `[VOICE DNA LOCK — XU]: ${XU_VOICE_DNA_LOCK}`,
            `LIP-SYNC & FACIAL ARTICULATION: ${VIETNAMESE_LIP_SYNC_DIRECTIVE}`,
            `GESTURE RULE: Keep framing eye-level medium close-up (chest-up) matching the photo; natural subtle hand/shoulder gestures below chin level—NEVER cover her mouth or touch her lips while speaking. Finish speaking cleanly by 7.2s and hold a warm closed-lip smile 7.2-8.0s.`,
          ].join("\n")
        : isTemplateCloneLook
          ? [
              `[TEMPLATE CLONE 1:1 MINIMAL EDITORIAL MODE — ${clipSec}s · Real-Time 1.0x]`,
              bp ? `Template Blueprint: ${bp.blueprintVersion} (${bp.creatorHandle})` : "",
              `EXPRESSION LOCK: Keep her expression calm, cool, neutral minimalist editorial with relaxed closed lips and steady lens gaze (STRICTLY ZERO open-tooth smile, ZERO exaggerated grin, ZERO wink, ZERO pout, ZERO closed eyes).`,
              lookbookCfg?.templateId === "paper_doll_match_cut"
                ? `POSE & AXIS LOCK (Paper-Doll Match-Cut): Stay strictly front-facing on the centered X=50% vertical axis with only subtle natural weight shift and clean hand/bag/hem micro-movements (ZERO 180° turns, ZERO stepping off-axis, ZERO back-turned poses) so consecutive Looks match-cut 1:1 cleanly.`
                : `POSE LOCK: Stay 100% faithful to the Template's clean upright cadence without theatrical poses.`,
              scene.actionBeats && scene.actionBeats.length > 0
                ? `Beat timing: ${scene.actionBeats.map((b) => `${b.startSec}-${b.endSec}s (${b.beatType}: ${b.description || ""})`).join(" -> ")}`
                : "",
              `PACING RULE: Real-time 1.0x speed, clean settle onto X=50% for match-cut.`,
            ]
              .filter(Boolean)
              .join("\n")
          : [
              `[NATURAL ANTI-AI FASHION ACTING MODE — ${clipSec}s · Real-Time 1.0x]`,
              `Scene intent (Vi): ${scene.actionDescription}`,
              `Expression & gaze target: ${scene.expressionAndGaze || "Natural candid KOC eye-contact and subtle smile"}`,
              scene.actingPlan
                ? `Acting plan: primaryAction="${scene.actingPlan.primaryAction}" | initialExpression="${scene.actingPlan.initialExpression}" | peakExpression="${scene.actingPlan.peakExpression}" | gazeProgression="${scene.actingPlan.gazeProgression}" | endingState="${scene.actingPlan.endingState}"`
                : "",
              scene.actionBeats && scene.actionBeats.length > 0
                ? `Beat timing: ${scene.actionBeats.map((b) => `${b.startSec}-${b.endSec}s (${b.beatType}: ${b.description || ""})`).join(" -> ")}`
                : "",
              `PACING RULE: Real-time 1.0x everyday speed—NEVER slow-motion, NEVER stiff catalog mannequin freezing, crisp motivated gaze shifts and clean settle back onto centered X=50% axis.`,
            ]
              .filter(Boolean)
              .join("\n");

    const audioRule = isLipSync
      ? `Clean intimate indoor dialogue voice ONLY matching [VOICE DNA LOCK — XU]; ZERO background music, ZERO extra breathing or crowd chatter.${activeAsmr ? ` Subtle foley: ${activeAsmr}` : ""}`
      : activeAsmr
        ? `Silent B-roll acting (ZERO talking, ZERO lip-sync, ZERO heavy breathing/gasping, ZERO background music). Subtle natural foley only: ${activeAsmr}`
        : `Silent B-roll acting—quiet natural room ambience and faint realistic footsteps/fabric rustle only; STRICTLY ZERO heavy breathing, ZERO gasping, ZERO talking, ZERO background music.`;

    const visionDirectorPrompt = `You are Agent 04v — Vision Video Director for Google Veo 3 Image-to-Video (vertical 9:16).
CAREFULLY INSPECT THE ATTACHED REAL STEP-3 PHOTO FIRST before writing a single word!

Observe directly from the attached photo:
1. Exact starting pose at 0.0s: leg stance (crossed, contrapposto, straight), exact arm & hand placement, and head/gaze direction.
2. ${isActiveDanceMode
  ? `Exact outfit & hands-free dance readiness: observe the garments, footwear, jewelry, and headwear from the attached photo. Both hands MUST execute the full two-hand TikTok dance choreography faithfully — NEVER convert two-hand choreography into single-hand gestures and NEVER add fashion modeling poses, garment adjustments, or hair sweeping unless explicitly listed in the choreography below.`
  : `Exact accessories & bag physics: where every bag/strap sits in BOTH body space AND frame space (e.g., "her right hand, on the viewer's left side of the frame, gripping a small black top-handle bag down by her right hip", "left shoulder hobo strap on viewer's right", "diagonal crossbody", or "no bag"), gloves, scarf, earmuffs, hair clip, boots/shoes.`}
3. Exact room architecture & lighting state: notice whether any visible room lamps (such as the curved wooden floor lamp or ceiling lamp) are switched OFF or ON, and lock lighting 100% constant.

Now author ONE cohesive, production-grade English \`veoVideoPrompt\` (220–320 words) organized naturally into 4 layers (NO markdown headings, NO bullet clutter — clean natural cinematic paragraphs that Veo 3 executes with 9.8/10 fidelity):

1. **Format & Seamless Opening (0.0–1.0s):** Vertical 9:16 candid home-filmed / fashion video (${clipSec}s, real-time 1.0x speed). Start 100% seamlessly from the EXACT pose, hands, legs, and gaze you observed in the attached photo, unlocking smoothly into motion with ZERO teleportation.
2. **Core Choreography / Action (STRICTLY FOLLOW BELOW):**
${choreographySection}
3. **Hyper-Realistic Human Physics & Anti-AI Details:** Authentic weight transfer, natural hair and garment fabric inertia, realistic folds and knit/leather sheen, genuine irregular blinking, expressive natural facial muscles, and authentic iPhone daylight texture with ZERO plastic AI smoothing.
4. **Strict Continuity & Technical Locks:**
   - Camera: ${cameraRule}
   - Outfit & Identity Lock: Preserve 100% identical facial identity (KOC ${koc.name}), exact hemline length, exact garments & wearable accessories observed in the photo (${effectiveOutfitLockText.slice(0, 500)}), and 5 crisp natural fingers on both hands.
   - Lighting Lock: Keep room lighting 100% constant and preserve the exact lamp state observed in the photo (if visible room lamps are OFF, explicitly state "keep all visible room lamps switched OFF throughout").
   - Audio Lock: ${audioRule}

RETURN STRICT VALID JSON ONLY (NO markdown fences, NO extra text):
{
  "observedStartFrameVi": "1 concise Vietnamese sentence summarizing the exact Start-Frame posture, hands/bag placement, gaze, and lamp state seen in the attached photo",
  "veoVideoPrompt": "220-320 word production-ready 4-layer English Veo 3 Image-to-Video prompt grounded 100% in the attached photo"
}`;

    const object = await runWithKeyAndModelFallback(
      "creative",
      AI_MODELS.deep,
      async (client, modelId, signal) => {
        const res = await client.models.generateContent({
          model: modelId,
          contents: [
            {
              role: "user",
              parts: [
                { text: visionDirectorPrompt },
                {
                  inlineData: {
                    mimeType: imageData.mimeType,
                    data: imageData.data,
                  },
                },
              ],
            },
          ],
          config: {
            responseMimeType: "application/json",
            maxOutputTokens: Math.min(getRecommendedMaxOutputTokens("deep"), 2048),
            thinkingConfig: buildGenAiThinkingConfig(modelId, "deep"),
            abortSignal: signal,
          },
        });
        const text = res.text ?? "";
        if (!text.trim()) {
          throw new Error(`Empty JSON response from Gemini (04v SC0${sceneNumber})`);
        }
        return parseStructuredJson(text, VisionVideoPromptSchema);
      },
      {
        label: `Agent04v-VisionVideoDirector-SC0${sceneNumber}`,
        agentId: "creative_director",
        perModelTimeoutMs: 14_000,
        totalBudgetMs: 54_000,
        modalities: ["text", "image"],
        imageCount: 1,
        cloudflareFallback: (cfModelId, signal) =>
          runCloudflareStructuredObject({
            modelId: cfModelId,
            schema: VisionVideoPromptSchema,
            prompt: visionDirectorPrompt,
            images: [{ mimeType: imageData.mimeType, base64: imageData.data }],
            maxOutputTokens: Math.min(getRecommendedMaxOutputTokens("deep"), 2048),
            signal,
            label: `Agent04v-VisionVideoDirector-SC0${sceneNumber}`,
          }).then((r) => r.object),
      }
    );

    let compiledPrompt = (object.veoVideoPrompt || "").trim();
    if (compiledPrompt.length < 60) {
      return NextResponse.json(
        { error: `Vision Director trả về prompt quá ngắn cho SC-0${sceneNumber}.` },
        { status: 502 }
      );
    }

    // Phase 2C: Strict validation + deterministic fallback when active dance compiler is used
    if (compiledDanceClip && activeDanceSource && activeTargetRenderClip) {
      const check = validateCompiledDancePrompt({
        prompt: compiledPrompt,
        clip: activeTargetRenderClip,
        framing: activeDanceSource.framing,
      });
      if (!check.ok) {
        console.warn(
          `[Agent04v-SC0${sceneNumber}] Vision output failed Phase 2C validation (${check.errors.join("; ")}) — falling back to verified deterministic compiler prompt.`
        );
        compiledPrompt = compiledDanceClip.compiledPrompt;
      }
    }

    // Legacy bag-hand post-check ONLY for deprecated `one_hand_bag_groove` campaigns.
    // Active Dance Mode presets NEVER run enforceBagHandConsistencyInVeoPrompt().
    if (effectiveTrendPresetId && isDeprecatedTrendPresetId(effectiveTrendPresetId)) {
      const bagCheck = enforceBagHandConsistencyInVeoPrompt(
        compiledPrompt,
        object.observedStartFrameVi
      );
      compiledPrompt = bagCheck.prompt;
    }

    // Deterministic safety post-check for Vietnamese Lip-Sync scenes:
    // guarantee [VOICE DNA LOCK — XU] and verbatim Vietnamese dialogue are never dropped by the LLM.
    if (isLipSync && scene.voice?.trim()) {
      const verbatimVoice = scene.voice.trim();
      const lowerCompiled = compiledPrompt.toLowerCase();
      if (!lowerCompiled.includes("[voice dna lock")) {
        compiledPrompt = `${compiledPrompt}\n\n[VOICE DNA LOCK — XU]: ${XU_VOICE_DNA_LOCK}\n${VIETNAMESE_LIP_SYNC_DIRECTIVE}`;
      }
      if (!compiledPrompt.toLowerCase().includes(verbatimVoice.toLowerCase())) {
        compiledPrompt = `${compiledPrompt}\n\nDialogue (Vietnamese): "${verbatimVoice}"`;
      }
    }

    type VisionWriteDecision =
      | { stale: true; reason: string; messageVi: string }
      | { stale?: false; compiledPrompt: string; updatedScene: typeof scene };

    const atomicResult = await updateVideoBriefAtomic<VisionWriteDecision>({
      briefId,
      productId: brief.productId,
      computeNext: async (latest) => {
        // Codex Round-2 #2: Re-verify source image & input fingerprint right before DB write
        // so stale Vision output is discarded if image, preset, voice, or BGM changed mid-flight.
        const [[latestAsset], [latestProduct]] = await Promise.all([
          db
            .select()
            .from(videoAssets)
            .where(eq(videoAssets.briefId, briefId))
            .limit(1),
          db
            .select()
            .from(products)
            .where(eq(products.id, latest.productId))
            .limit(1),
        ]);
        const latestSceneIndex = (latest.scenes ?? []).findIndex(
          (s) => s.sceneNumber === sceneNumber
        );
        const latestScene =
          latestSceneIndex >= 0 ? latest.scenes[latestSceneIndex] : null;
        if (!latestScene) {
          return {
            skip: true,
            result: {
              stale: true,
              reason: "scene_missing",
              messageVi: `Cảnh SC-0${sceneNumber} không còn tồn tại trong kịch bản — đã hủy ghi kết quả Vision cũ.`,
            },
          };
        }
        if (latestAsset?.finalMp4Url) {
          return {
            skip: true,
            result: {
              stale: true,
              reason: "final_mp4_locked",
              messageVi:
                "Chiến dịch đã xuất video hoàn chỉnh trong lúc Vision chạy — đã hủy ghi đè.",
            },
          };
        }
        const latestSa = (latestAsset?.sceneAssets ?? []).find(
          (x) => x.sceneNumber === sceneNumber
        );
        if (!forceRegenerate && (latestSa?.videoUrl || latestSa?.veoOperationName)) {
          return {
            skip: true,
            result: {
              stale: true,
              reason: "video_locked",
              messageVi: `Cảnh SC-0${sceneNumber} đã có clip MP4 trong lúc Vision chạy — giữ nguyên prompt hiện tại.`,
            },
          };
        }
        if (!forceRegenerate && latestScene.veoPromptSource === "user_edited") {
          return {
            skip: true,
            result: {
              stale: true,
              reason: "user_edited_during_run",
              messageVi: `Prompt của SC-0${sceneNumber} vừa được chỉnh tay trong lúc Vision chạy — giữ nguyên bản chỉnh tay.`,
            },
          };
        }

        const latestIsLookbook = latestProduct
          ? isLookbookCampaign(latestProduct)
          : isLookbook;
        const latestImageUrl =
          latestSa?.angleImageUrl ||
          (!latestIsLookbook ? latestAsset?.masterTryOnImageUrl : null);
        if (latestImageUrl !== imageUrl) {
          return {
            skip: true,
            result: {
              stale: true,
              reason: "image_changed",
              messageVi: `Ảnh nguồn Bước 3 của SC-0${sceneNumber} đã thay đổi trong lúc Vision đang chạy — đã hủy kết quả cũ, hãy bấm chạy lại.`,
            },
          };
        }

        const latestLbCfg = latestProduct?.analysis?.lookbookConfig ?? null;
        const latestEffMotion: MotionMode = normalizeMotionMode(
          body.motionModeOverride ??
            latestScene.motionMode ??
            latestLbCfg?.motionMode ??
            "pose_default"
        );
        const latestEffTrendSel: TrendSelectionMode = normalizeTrendSelectionMode(
          body.trendSelectionModeOverride ??
            latestScene.trendSelectionMode ??
            latestLbCfg?.trendSelectionMode ??
            "auto_by_accessories"
        );
        const latestLookIndex = latestIsLookbook
          ? (latest.scenes ?? [])
              .slice(0, latestSceneIndex)
              .filter((s) => s.sceneRole !== "intro_bundle").length
          : latestSceneIndex;
        const latestDanceEligible = isSceneDanceEligible(
          latestScene,
          latestEffMotion
        );
        const latestShouldForceReassign =
          body.trendSelectionModeOverride !== undefined &&
          body.trendSelectionModeOverride !== latestScene.trendSelectionMode;
        const latestTrendPresetId: TikTokTrendPresetId | null = latestDanceEligible
          ? resolveTrendPresetForScene({
              selectionMode: latestEffTrendSel,
              outfitText: `${latestScene.title} ${outfitLockText}`,
              sceneIndex: latestLookIndex,
              productCategory: latestProduct?.category ?? product.category,
              audioBeatMap: latest.audioBeatMap ?? null,
              existingPresetId: latestScene.trendPresetId ?? null,
              forceReassign: latestShouldForceReassign,
            })
          : null;
        const latestIsLipSync =
          latest.deliveryMode === "veo_talking_head" &&
          latestScene.speakingMode === "veo_lip_sync" &&
          Boolean(latestScene.voice?.trim());
        const latestBp =
          latestIsLookbook &&
          latestLbCfg?.templateId &&
          latestLbCfg.templateId in LOOKBOOK_BLUEPRINTS
            ? LOOKBOOK_BLUEPRINTS[latestLbCfg.templateId]
            : null;
        const latestIsActiveDance = Boolean(
          latestTrendPresetId && !isDeprecatedTrendPresetId(latestTrendPresetId)
        );
        const latestCompiledClipSec: (4 | 6 | 8) | null = (() => {
          if (!latestIsActiveDance || !latestTrendPresetId) return null;
          const latestSrc = getDanceSourceById(latestTrendPresetId);
          if (!latestSrc) return null;
          const latestDanceScenes = (latest.scenes ?? []).filter(
            (s) =>
              s.sceneRole !== "intro_bundle" &&
              isSceneDanceEligible(s, latestEffMotion)
          );
          const latestDanceIdx = latestDanceScenes.findIndex(
            (s) => s.sceneNumber === sceneNumber
          );
          if (latestDanceScenes.length === 0 || latestDanceIdx < 0) return null;
          const latestPlan = buildDanceCampaignPlan({
            source: latestSrc,
            lookCount: latestDanceScenes.length,
            supportedRenderDurationsSec: [4, 6, 8],
          });
          const latestLook = latestPlan.looks[latestDanceIdx];
          const latestClip =
            latestLook?.renderClips[requestedClipIndex] ??
            latestLook?.renderClips[0];
          return latestClip ? (latestClip.renderDurationSec as 4 | 6 | 8) : null;
        })();
        const latestClipSec: 4 | 6 | 8 = latestCompiledClipSec
          ? latestCompiledClipSec
          : latestTrendPresetId
            ? TIKTOK_TREND_PRESET_MAP[latestTrendPresetId].recommendedClipSec
            : latestIsLipSync
              ? 8
              : latestScene.recommendedClipSec ??
                (latestBp ? latestBp.clipDurationSec : latestScene.durationSec <= 5 ? 4 : 8);

        const latestFingerprint = computeVisionVideoInputFingerprint({
          imageUrl: latestImageUrl,
          motionMode: latestEffMotion,
          trendSelectionMode: latestEffTrendSel,
          trendPresetId: latestTrendPresetId,
          speakingMode: latestScene.speakingMode,
          voice: latestScene.voice,
          asmrPreset: latestScene.asmrPreset || latest.asmrPreset || "none",
          actionDescription:
            requestedClipIndex > 0
              ? `${latestScene.actionDescription}::clip=${requestedClipIndex}`
              : latestScene.actionDescription,
          recommendedClipSec: latestClipSec,
          audioBeatMap: latest.audioBeatMap ?? null,
        });

        if (latestFingerprint !== nextInputFingerprint) {
          return {
            skip: true,
            result: {
              stale: true,
              reason: "input_changed",
              messageVi: `Cấu hình/nhạc/thoại của SC-0${sceneNumber} đã thay đổi trong lúc Vision đang chạy — đã hủy kết quả cũ để tránh ghi đè sai.`,
            },
          };
        }

        let updatedScene = latestScene;
        const nextScenes = (latest.scenes ?? []).map((sc) => {
          if (sc.sceneNumber !== sceneNumber) return sc;
          updatedScene = {
            ...sc,
            veoVideoPrompt: compiledPrompt,
            veoPromptSource: "vision_from_image" as const,
            veoPromptInputFingerprint: nextInputFingerprint,
            motionMode: effectiveMotionMode,
            trendSelectionMode: effectiveTrendSelectionMode,
            trendPresetId: effectiveTrendPresetId,
            recommendedClipSec: clipSec,
            ...(effectiveTrendPresetId ? { durationSec: clipSec } : {}),
          };
          return updatedScene;
        });
        const nextTotalDurationSec = Math.max(
          4,
          Math.min(
            80,
            Math.round(nextScenes.reduce((sum, s) => sum + (s.durationSec || 4), 0))
          )
        );
        return {
          setValues: {
            scenes: nextScenes,
            totalDurationSec: nextTotalDurationSec,
          },
          result: { stale: false, compiledPrompt, updatedScene },
        };
      },
    });

    if (atomicResult.result?.stale) {
      return NextResponse.json(
        {
          error: atomicResult.result.messageVi,
          stale: true,
          reason: atomicResult.result.reason,
          briefId: brief.id,
          sceneNumber,
        },
        { status: 409 }
      );
    }

    return NextResponse.json({
      briefId: brief.id,
      brief: atomicResult.brief ?? brief,
      updatedScene: atomicResult.result?.updatedScene ?? null,
      sceneNumber,
      veoVideoPrompt: compiledPrompt,
      veoPromptInputFingerprint: nextInputFingerprint,
      observedStartFrameVi: (object.observedStartFrameVi || "").trim(),
      motionMode: effectiveMotionMode,
      trendPresetId: effectiveTrendPresetId,
      skipped: false,
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Vision Video Director gặp lỗi khi phân tích ảnh Bước 3.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

