import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { kocProfiles, products, videoAssets, videoBriefs } from "@/db/schema";
import { generateStructuredVideoBrief } from "@/lib/ai/creative-director";
import {
  computeBriefVersion,
  computeSceneFingerprint,
} from "@/lib/ai/skills/human-realism-critic.skill";
import {
  OptimisticLockConflictError,
  checkBriefMediaLock,
  checkSceneMediaLock,
  sanitizeAllowedScenePatch,
  updateVideoBriefAtomic,
} from "@/lib/db/optimistic-jsonb";
import { isDecorCampaign } from "@/lib/decor-blueprints";
import { deleteMediaUrl } from "@/lib/storage";
import {
  VIDEO_SCENARIOS,
  type CreativeStyleId,
  type VideoScenario,
  type ViralPlaybookId,
} from "@/lib/concept-library";
import {
  ASMR_PRESETS,
  DEFAULT_MAKEUP_PRESETS,
  DELIVERY_MODES,
  KOC_HAIR_PRESETS,
  filterCleanMakeupPresets,
  getKocDefaultNailPresetId,
  type AsmrPreset,
  type AudioBeatMap,
  type DeliveryMode,
  type MotionMode,
  type SceneAsset,
  type TrendSelectionMode,
  type VideoBriefScene,
  type VideoFormat,
} from "@/types/agent";
import { isLookbookCampaign } from "@/lib/lookbook-blueprints";
import { stripWardrobePositionTag } from "@/lib/lookbook-prompt";
import {
  computeImagePromptConfigFingerprint,
  isSceneDanceEligible,
  normalizeMotionMode,
  normalizeTrendSelectionMode,
  resolveTrendPresetForScene,
} from "@/lib/ai/skills/tiktok-dance-trends.skill";

export const maxDuration = 60;

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const productId = Number(id);
    const body = (await request.json()) as {
      format?: VideoFormat;
      scenario?: VideoScenario;
      backgroundImageUrl?: string | null;
      backgroundLabel?: string | null;
      makeupPresetId?: string | null;
      hairPresetId?: string | null;
      creativeStyleId?: CreativeStyleId;
      playbookId?: ViralPlaybookId | null;
      deliveryMode?: DeliveryMode | null;
      sceneCount?: number | null;
      asmrPreset?: AsmrPreset | null;
      motionMode?: MotionMode | null;
      trendSelectionMode?: TrendSelectionMode | null;
      bgmTrackUrl?: string | null;
      audioBeatMap?: AudioBeatMap | null;
      preferredAesthetic?: string;
      customNotes?: string;
    };

    const db = getDb();
    const [product] = await db
      .select()
      .from(products)
      .where(eq(products.id, productId))
      .limit(1);

    if (!product) {
      return NextResponse.json({ error: "Không tìm thấy sản phẩm." }, { status: 404 });
    }
    if (!product.analysis) {
      return NextResponse.json(
        { error: "Hãy chạy Agent 02 (Phân tích sản phẩm) trước khi lên Video Brief." },
        { status: 400 }
      );
    }

    const [koc] = await db.select().from(kocProfiles).limit(1);
    if (!koc) {
      return NextResponse.json(
        {
          error:
            "Bạn chưa thiết lập nhân vật KOC cố định. Hãy vào mục Hồ sơ KOC để upload ảnh và khóa Character DNA trước.",
        },
        { status: 400 }
      );
    }

    const format: VideoFormat =
      body.format === "product_review" ||
      body.format === "outfit_transformation" ||
      body.format === "product_showcase"
        ? body.format
        : "fashion_try_on";

    const scenario: VideoScenario = VIDEO_SCENARIOS.some(
      (s) => s.id === body.scenario
    )
      ? (body.scenario as VideoScenario)
      : "koc_home";

    const availableMakeups = filterCleanMakeupPresets(koc.makeupPresets);
    const selectedMakeup =
      availableMakeups.find((m) => m.id === body.makeupPresetId) ??
      availableMakeups[0];
    const selectedHair =
      KOC_HAIR_PRESETS.find((h) => h.id === body.hairPresetId) ??
      KOC_HAIR_PRESETS[0];

    const validDeliveryMode: DeliveryMode | null = DELIVERY_MODES.some(
      (d) => d.id === body.deliveryMode
    )
      ? (body.deliveryMode as DeliveryMode)
      : null;

    const validAsmrPreset: AsmrPreset = ASMR_PRESETS.some(
      (a) => a.id === body.asmrPreset
    )
      ? (body.asmrPreset as AsmrPreset)
      : "none";

    const validSceneCount =
      typeof body.sceneCount === "number" &&
      Number.isFinite(body.sceneCount) &&
      body.sceneCount >= 1 &&
      body.sceneCount <= 6
        ? Math.round(body.sceneCount)
        : null;

    const generated = await generateStructuredVideoBrief({
      productName: product.name,
      category: product.category,
      price: product.price,
      selectedColor: product.selectedColor,
      stylingItems: product.stylingItems ?? [],
      analysis: product.analysis,
      kocName: koc.name,
      kocHeightCm: koc.heightCm,
      kocWeightKg: koc.weightKg,
      characterDna: koc.characterDna,
      voiceStyle: koc.voiceStyle,
      makeupDirective: selectedMakeup?.englishDirective || null,
      hairDirective: selectedHair?.englishDirective || null,
      format,
      scenario,
      backgroundLabel: body.backgroundLabel || null,
      creativeStyleId: body.creativeStyleId,
      playbookId: body.playbookId || null,
      deliveryMode: validDeliveryMode,
      sceneCount: validSceneCount,
      asmrPreset: validAsmrPreset,
      motionMode: body.motionMode || null,
      trendSelectionMode: body.trendSelectionMode || null,
      audioBeatMap: body.audioBeatMap || null,
      preferredAesthetic: body.preferredAesthetic,
      customNotes: body.customNotes,
    });

    const [brief] = await db
      .insert(videoBriefs)
      .values({
        productId,
        format,
        scenario,
        playbookId: body.playbookId || null,
        sceneCount: validSceneCount ?? generated.scenes.length,
        customNotes: body.customNotes?.trim() || null,
        backgroundImageUrl: body.backgroundImageUrl || null,
        backgroundLabel: body.backgroundLabel?.trim() || null,
        makeupPresetId: selectedMakeup?.id || null,
        hairPresetId: selectedHair?.id || null,
        aestheticStyle: generated.aestheticStyle,
        targetAudience: generated.targetAudience,
        conceptSummary: generated.conceptSummary,
        hook3s: generated.hook3s,
        cta: generated.cta,
        voiceoverScript: generated.voiceoverScript,
        deliveryMode: generated.deliveryMode,
        asmrPreset: validAsmrPreset,
        bgmTrackUrl: body.bgmTrackUrl || null,
        audioBeatMap: body.audioBeatMap || null,
        totalDurationSec: generated.totalDurationSec,
        scenes: generated.scenes,
      })
      .returning();

    const initialSceneAssets: SceneAsset[] = generated.scenes.map((s) => ({
      sceneNumber: s.sceneNumber,
      status: "idle",
      angleImageUrl: null,
      veoOperationName: null,
      videoUrl: null,
      mode: null,
      errorMessage: null,
    }));

    const [asset] = await db
      .insert(videoAssets)
      .values({
        briefId: brief.id,
        sceneAssets: initialSceneAssets,
      })
      .returning();

    return NextResponse.json({ brief, videoAsset: asset }, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Tạo Video Brief thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const productId = Number(id);
    const body = (await request.json()) as {
      briefId?: number;
      playbookId?: string | null;
      sceneCount?: number | null;
      customNotes?: string | null;
      aestheticStyle?: string;
      targetAudience?: string;
      conceptSummary?: string;
      hook3s?: string;
      cta?: string;
      voiceoverScript?: string;
      deliveryMode?: DeliveryMode;
      asmrPreset?: AsmrPreset;
      bgmTrackUrl?: string | null;
      audioBeatMap?: AudioBeatMap | null;
      totalDurationSec?: number;
      backgroundImageUrl?: string | null;
      backgroundLabel?: string | null;
      makeupPresetId?: string | null;
      hairPresetId?: string | null;
      status?: "draft" | "approved";
      scenes?: VideoBriefScene[];
      expectedBriefVersion?: string | null;
      scenePatch?: {
        sceneNumber: number;
        patch: Partial<VideoBriefScene>;
        expectedSceneFingerprint?: string | null;
      };
    };

    if (!Number.isInteger(productId) || productId <= 0) {
      return NextResponse.json({ error: "productId không hợp lệ." }, { status: 400 });
    }
    if (!body.briefId) {
      return NextResponse.json({ error: "Thiếu briefId." }, { status: 400 });
    }

    const db = getDb();

    // R02: Isolated single-scene patch with required version token, whitelisted fields,
    // write-time media lock check, and conditional DB Compare-And-Swap.
    if (body.scenePatch) {
      const targetSceneNumber = Number(body.scenePatch.sceneNumber);
      if (!Number.isInteger(targetSceneNumber) || targetSceneNumber <= 0) {
        return NextResponse.json(
          { error: "Thiếu sceneNumber hợp lệ cho scenePatch." },
          { status: 400 }
        );
      }

      const expectedFp =
        typeof body.scenePatch.expectedSceneFingerprint === "string"
          ? body.scenePatch.expectedSceneFingerprint.trim()
          : "";
      if (!expectedFp) {
        return NextResponse.json(
          {
            error:
              "Thiếu mã phiên bản cảnh (expectedSceneFingerprint). Hãy tải lại trang trước khi áp dụng.",
          },
          { status: 400 }
        );
      }

      const cleanPatch = sanitizeAllowedScenePatch(body.scenePatch.patch);
      if (Object.keys(cleanPatch).length === 0) {
        return NextResponse.json(
          { error: "Không có trường hợp lệ nào được phép cập nhật trong scenePatch." },
          { status: 400 }
        );
      }

      type ScenePatchDecision =
        | { kind: "not_found" }
        | { kind: "locked"; reasonVi: string; latestScene: VideoBriefScene }
        | { kind: "conflict"; latestScene: VideoBriefScene }
        | { kind: "ok"; mergedTarget: VideoBriefScene };

      const atomicResult = await updateVideoBriefAtomic<ScenePatchDecision>({
        briefId: body.briefId,
        productId,
        requireMediaUnlocked: { scope: "scene", sceneNumber: targetSceneNumber },
        computeNext: async (latestBrief) => {
          const currentScenes = Array.isArray(latestBrief.scenes)
            ? latestBrief.scenes
            : [];
          const targetIdx = currentScenes.findIndex(
            (s) => s.sceneNumber === targetSceneNumber
          );
          if (targetIdx === -1) {
            return { skip: true, result: { kind: "not_found" } };
          }
          const currentTarget = currentScenes[targetIdx];

          // Write-time media lock check (R02): prevents overwriting after media approval or clip upload
          const [latestAsset] = await db
            .select()
            .from(videoAssets)
            .where(eq(videoAssets.briefId, latestBrief.id))
            .limit(1);
          const lock = checkSceneMediaLock(latestAsset, targetSceneNumber);
          if (lock.locked) {
            return {
              skip: true,
              result: {
                kind: "locked",
                reasonVi:
                  lock.reasonVi ||
                  "Cảnh hoặc chiến dịch đã khóa media — không thể ghi đè prompt.",
                latestScene: currentTarget,
              },
            };
          }

          // Re-check target scene fingerprint on every CAS attempt:
          // - If ANOTHER scene changed concurrently, target fingerprint STILL matches -> merge cleanly!
          // - If THIS SAME scene changed concurrently -> conflict 409!
          const currentFingerprint = computeSceneFingerprint(currentTarget);
          if (expectedFp !== currentFingerprint) {
            return {
              skip: true,
              result: { kind: "conflict", latestScene: currentTarget },
            };
          }

          const mergedTarget: VideoBriefScene = {
            ...currentTarget,
            ...cleanPatch,
            sceneNumber: currentTarget.sceneNumber,
          };
          const nextScenes = currentScenes.map((s, idx) =>
            idx === targetIdx ? mergedTarget : s
          );
          const nextTotalDuration = Math.max(
            4,
            Math.min(
              48,
              Math.round(
                nextScenes.reduce((sum, s) => sum + (Number(s.durationSec) || 8), 0)
              )
            )
          );

          return {
            setValues: {
              scenes: nextScenes,
              totalDurationSec: nextTotalDuration,
            },
            result: { kind: "ok", mergedTarget },
          };
        },
      });

      if (!atomicResult.brief || !atomicResult.result) {
        return NextResponse.json(
          { error: "Không tìm thấy Video Brief tương ứng với sản phẩm." },
          { status: 404 }
        );
      }

      if (atomicResult.result.kind === "not_found") {
        return NextResponse.json(
          { error: `Không tìm thấy cảnh SC-0${targetSceneNumber}.` },
          { status: 404 }
        );
      }

      if (atomicResult.result.kind === "locked") {
        return NextResponse.json(
          {
            error: atomicResult.result.reasonVi,
            conflict: true,
            locked: true,
            latestScene: atomicResult.result.latestScene,
            latestBrief: atomicResult.brief,
            latestBriefVersion: computeBriefVersion(atomicResult.brief),
          },
          { status: 409 }
        );
      }

      if (atomicResult.result.kind === "conflict") {
        return NextResponse.json(
          {
            error:
              "Cảnh này đã thay đổi ở tab hoặc lượt sửa khác. Bản nháp của bạn vẫn được giữ — hãy đối chiếu bản mới nhất trước khi áp dụng.",
            conflict: true,
            latestScene: atomicResult.result.latestScene,
            latestBrief: atomicResult.brief,
            latestBriefVersion: computeBriefVersion(atomicResult.brief),
          },
          { status: 409 }
        );
      }

      return NextResponse.json({
        brief: atomicResult.brief,
        briefVersion: computeBriefVersion(atomicResult.brief),
        scene: atomicResult.result.mergedTarget,
        sceneFingerprint: computeSceneFingerprint(atomicResult.result.mergedTarget),
      });
    }

    const syncedTotalDurationSec =
      body.scenes !== undefined && Array.isArray(body.scenes) && body.scenes.length > 0
        ? Math.max(
            4,
            Math.min(
              48,
              Math.round(
                body.scenes.reduce((sum, s) => sum + (Number(s.durationSec) || 8), 0)
              )
            )
          )
        : typeof body.totalDurationSec === "number" && Number.isFinite(body.totalDurationSec)
          ? Math.max(4, Math.min(48, Math.round(body.totalDurationSec)))
          : undefined;

    const normalizedSceneCount =
      body.sceneCount === null
        ? null
        : typeof body.sceneCount === "number" &&
            Number.isFinite(body.sceneCount) &&
            body.sceneCount >= 1 &&
            body.sceneCount <= 6
          ? Math.round(body.sceneCount)
          : undefined;

    const expectedBriefVersion =
      typeof body.expectedBriefVersion === "string"
        ? body.expectedBriefVersion.trim()
        : "";

    // R02: Whole-brief PATCH with productId ownership check, expectedBriefVersion guard, and conditional CAS
    type FullPatchDecision =
      | { kind: "conflict" }
      | { kind: "locked" }
      | {
          kind: "incomplete_prompts";
          missingSceneNumbers: number[];
          staleSceneNumbers: number[];
          messageVi: string;
        }
      | { kind: "ok"; prevBackgroundUrl: string | null };

    // Pre-fetch product & KOC when approving so server-side approval gate verifies
    // every required scene has a valid Image Prompt matching current campaign config.
    const [approvalProductRow, approvalKocRow] =
      body.status === "approved"
        ? await Promise.all([
            db.select().from(products).where(eq(products.id, productId)).limit(1),
            db.select().from(kocProfiles).limit(1),
          ])
        : [[null], [null]];
    const approvalProduct = approvalProductRow[0] ?? null;
    const approvalKoc = approvalKocRow[0] ?? null;

    const fullAtomic = await updateVideoBriefAtomic<FullPatchDecision>({
      briefId: body.briefId,
      productId,
      ...(body.scenes !== undefined
        ? { requireMediaUnlocked: { scope: "brief" as const } }
        : {}),
      computeNext: async (latestBrief) => {
        const [latestAsset] =
          body.scenes !== undefined || body.status === "approved"
            ? await db
                .select()
                .from(videoAssets)
                .where(eq(videoAssets.briefId, latestBrief.id))
                .limit(1)
            : [null];

        if (body.scenes !== undefined) {
          if (checkBriefMediaLock(latestAsset).locked) {
            return { skip: true, result: { kind: "locked" } };
          }
        }
        if (
          expectedBriefVersion &&
          expectedBriefVersion !== computeBriefVersion(latestBrief)
        ) {
          return { skip: true, result: { kind: "conflict" } };
        }

        // Server-side approval gate (Codex Round-2 #1):
        // Block status="approved" unless every required scene has a valid Image Prompt
        // matching the current active preset/motion/look configuration.
        if (body.status === "approved") {
          const candidateScenes = body.scenes ?? latestBrief.scenes ?? [];
          if (candidateScenes.length === 0) {
            return {
              skip: true,
              result: {
                kind: "incomplete_prompts",
                missingSceneNumbers: [],
                staleSceneNumbers: [],
                messageVi:
                  "Không thể duyệt Brief vì chưa có phân cảnh nào (danh sách scenes đang rỗng).",
              },
            };
          }
          const saMap = new Map(
            (latestAsset?.sceneAssets ?? []).map((sa) => [sa.sceneNumber, sa])
          );
          const isDecor = approvalProduct
            ? isDecorCampaign(approvalProduct)
            : false;

          if (isDecor) {
            const decorMissing: number[] = [];
            for (const sc of candidateScenes) {
              const sa = saMap.get(sc.sceneNumber);
              if (sa?.angleImageUrl) continue;
              if ((sc.imagePrompt || "").trim().length < 20) {
                decorMissing.push(sc.sceneNumber);
              }
            }
            if (decorMissing.length > 0) {
              return {
                skip: true,
                result: {
                  kind: "incomplete_prompts",
                  missingSceneNumbers: decorMissing,
                  staleSceneNumbers: [],
                  messageVi: `Không thể duyệt Brief Decor: thiếu Prompt Ảnh ở ${decorMissing.map((n) => `SC-0${n}`).join(", ")}.`,
                },
              };
            }
          } else {
            const isLookbook = approvalProduct
              ? isLookbookCampaign(approvalProduct)
              : false;
          const lbCfg = approvalProduct?.analysis?.lookbookConfig ?? null;
          const stylingItems = approvalProduct?.stylingItems ?? [];
          const rawMakeups = filterCleanMakeupPresets(approvalKoc?.makeupPresets);
          const availMakeups = rawMakeups.some((m) => m.id === "bare_face")
            ? rawMakeups
            : [DEFAULT_MAKEUP_PRESETS[0], ...rawMakeups];
          const briefMakeupId =
            body.makeupPresetId !== undefined
              ? body.makeupPresetId
              : latestBrief.makeupPresetId;
          const briefHairId =
            body.hairPresetId !== undefined
              ? body.hairPresetId
              : latestBrief.hairPresetId;
          const briefBgLabel = (
            (body.backgroundLabel !== undefined
              ? body.backgroundLabel
              : latestBrief.backgroundLabel) || "Phòng khách chính (Toàn thân)"
          ).trim();
          const defaultNailId =
            lbCfg?.nailPresetId ||
            getKocDefaultNailPresetId(
              approvalKoc?.makeupPresets,
              approvalKoc?.defaultNailPresetId
            );
          const effectiveBeatMap =
            body.audioBeatMap !== undefined
              ? body.audioBeatMap
              : latestBrief.audioBeatMap ?? null;

          const missingSceneNumbers: number[] = [];
          const staleSceneNumbers: number[] = [];
          let lookCounter = 0;

          for (let idx = 0; idx < candidateScenes.length; idx++) {
            const sc = candidateScenes[idx];
            const isIntro = isLookbook && sc.sceneRole === "intro_bundle";
            const lookIndex = isIntro ? -1 : lookCounter++;
            const sa = saMap.get(sc.sceneNumber);

            // Scene already has an uploaded Step 3 image -> satisfied
            if (sa?.angleImageUrl) continue;

            if ((sc.imagePrompt || "").trim().length < 30) {
              missingSceneNumbers.push(sc.sceneNumber);
              continue;
            }

            // Manually edited imagePrompts are respected by the server gate
            if (sc.promptSource === "user_edited") continue;

            // Check config alignment (prevent stale prompt from previous preset/motionMode bypassing gate)
            const targetMotionMode: MotionMode = normalizeMotionMode(
              isLookbook && lbCfg?.motionMode !== undefined
                ? lbCfg.motionMode
                : sc.motionMode
            );
            const targetTrendSelection: TrendSelectionMode =
              normalizeTrendSelectionMode(
                isLookbook && lbCfg?.trendSelectionMode !== undefined
                  ? lbCfg.trendSelectionMode
                  : sc.trendSelectionMode
              );

            const assignedStyling = isLookbook
              ? stylingItems.find(
                  (item) =>
                    sc.assignedWardrobeItemId != null &&
                    item.wardrobeItemId === sc.assignedWardrobeItemId
                ) ?? (!isIntro ? stylingItems[lookIndex] : undefined)
              : undefined;
            const outfitText = isLookbook
              ? `${sc.title} ${stripWardrobePositionTag(assignedStyling?.englishVisualLock) || assignedStyling?.name || ""}`
              : `${sc.title} ${approvalProduct?.analysis?.englishProductLockPrompt || ""} ${stylingItems.map((it) => `${it.name} ${it.englishVisualLock}`).join(" ")}`;

            const danceEligible = isSceneDanceEligible(sc, targetMotionMode);
            const expectedTrendPresetId = danceEligible
              ? resolveTrendPresetForScene({
                  selectionMode: targetTrendSelection,
                  outfitText,
                  sceneIndex: isLookbook ? Math.max(0, lookIndex) : idx,
                  productCategory: approvalProduct?.category,
                  audioBeatMap: effectiveBeatMap,
                  existingPresetId: null,
                  forceReassign: true,
                })
              : null;

            const effMakeupId =
              sc.makeupPresetId ||
              (isIntro ? "bare_face" : briefMakeupId) ||
              "korean_cafe";
            const effMakeup =
              availMakeups.find((m) => m.id === effMakeupId) ??
              availMakeups.find((m) => m.id === "korean_cafe") ??
              availMakeups[0];
            const effHairId = sc.hairPresetId || briefHairId || "straight_wispy";
            const effHair =
              KOC_HAIR_PRESETS.find((h) => h.id === effHairId) ??
              KOC_HAIR_PRESETS[0];
            const effNailId = sc.nailPresetId || defaultNailId;

            const expectedConfigFp = computeImagePromptConfigFingerprint({
              motionMode: targetMotionMode,
              trendSelectionMode: targetTrendSelection,
              trendPresetId: expectedTrendPresetId,
              makeupPresetId: effMakeup?.id || effMakeupId,
              hairPresetId: effHair?.id || effHairId,
              nailPresetId: effNailId,
              backgroundLabel: briefBgLabel,
              speakingMode: sc.speakingMode,
            });

            const modeDrifted =
              normalizeMotionMode(sc.motionMode) !== targetMotionMode ||
              (sc.trendPresetId ?? null) !== (expectedTrendPresetId ?? null);
            const fpDrifted =
              Boolean(sc.imagePromptConfigFingerprint) &&
              sc.imagePromptConfigFingerprint !== expectedConfigFp;

            if (modeDrifted || fpDrifted) {
              staleSceneNumbers.push(sc.sceneNumber);
            }
          }

          if (!isDecor && (missingSceneNumbers.length > 0 || staleSceneNumbers.length > 0)) {
            const parts: string[] = [];
            if (missingSceneNumbers.length > 0) {
              parts.push(
                `thiếu Image Prompt ở ${missingSceneNumbers.map((n) => `SC-0${n}`).join(", ")}`
              );
            }
            if (staleSceneNumbers.length > 0) {
              parts.push(
                `Image Prompt chưa khớp cấu hình/preset mới ở ${staleSceneNumbers.map((n) => `SC-0${n}`).join(", ")}`
              );
            }
            return {
              skip: true,
              result: {
                kind: "incomplete_prompts",
                missingSceneNumbers,
                staleSceneNumbers,
                messageVi: `Không thể duyệt Brief: ${parts.join("; ")}. Hãy biên soạn lại Image Prompt cho các cảnh trên trước khi duyệt.`,
              },
            };
          }
          }
        }
        return {
          setValues: {
            ...(body.playbookId !== undefined
              ? { playbookId: body.playbookId || null }
              : {}),
            ...(normalizedSceneCount !== undefined
              ? { sceneCount: normalizedSceneCount }
              : {}),
            ...(body.customNotes !== undefined
              ? { customNotes: body.customNotes?.trim() || null }
              : {}),
            ...(body.aestheticStyle !== undefined
              ? { aestheticStyle: body.aestheticStyle }
              : {}),
            ...(body.targetAudience !== undefined
              ? { targetAudience: body.targetAudience }
              : {}),
            ...(body.conceptSummary !== undefined
              ? { conceptSummary: body.conceptSummary }
              : {}),
            ...(body.hook3s !== undefined ? { hook3s: body.hook3s } : {}),
            ...(body.cta !== undefined ? { cta: body.cta } : {}),
            ...(body.voiceoverScript !== undefined
              ? { voiceoverScript: body.voiceoverScript }
              : {}),
            ...(body.deliveryMode !== undefined &&
            DELIVERY_MODES.some((d) => d.id === body.deliveryMode)
              ? { deliveryMode: body.deliveryMode }
              : {}),
            ...(body.asmrPreset !== undefined &&
            ASMR_PRESETS.some((a) => a.id === body.asmrPreset)
              ? { asmrPreset: body.asmrPreset }
              : {}),
            ...(body.bgmTrackUrl !== undefined
              ? { bgmTrackUrl: body.bgmTrackUrl }
              : {}),
            ...(body.audioBeatMap !== undefined
              ? { audioBeatMap: body.audioBeatMap }
              : {}),
            ...(syncedTotalDurationSec !== undefined
              ? { totalDurationSec: syncedTotalDurationSec }
              : {}),
            ...(body.backgroundImageUrl !== undefined
              ? { backgroundImageUrl: body.backgroundImageUrl }
              : {}),
            ...(body.backgroundLabel !== undefined
              ? { backgroundLabel: body.backgroundLabel }
              : {}),
            ...(body.makeupPresetId !== undefined
              ? { makeupPresetId: body.makeupPresetId }
              : {}),
            ...(body.hairPresetId !== undefined
              ? { hairPresetId: body.hairPresetId }
              : {}),
            ...(body.status === "draft" || body.status === "approved"
              ? { status: body.status }
              : {}),
            ...(body.scenes !== undefined ? { scenes: body.scenes } : {}),
          },
          result: {
            kind: "ok",
            prevBackgroundUrl: latestBrief.backgroundImageUrl?.trim() || null,
          },
        };
      },
    });

    if (!fullAtomic.brief || !fullAtomic.result) {
      return NextResponse.json(
        { error: "Không tìm thấy Video Brief tương ứng với sản phẩm." },
        { status: 404 }
      );
    }

    if (fullAtomic.result.kind === "locked") {
      return NextResponse.json(
        {
          error:
            "Bộ ảnh hoặc video hoàn chỉnh đã được duyệt khóa — không thể ghi đè danh sách cảnh vào DB. Bản nháp của bạn vẫn được giữ.",
          conflict: true,
          locked: true,
          latestBrief: fullAtomic.brief,
          latestBriefVersion: computeBriefVersion(fullAtomic.brief),
        },
        { status: 409 }
      );
    }

    if (fullAtomic.result.kind === "conflict") {
      return NextResponse.json(
        {
          error:
            "Kịch bản đã được lưu mới ở tab hoặc lượt thao tác khác. Bản nháp hiện tại của bạn vẫn được giữ — hãy kiểm tra bản mới nhất trước khi lưu đè.",
          conflict: true,
          latestBrief: fullAtomic.brief,
          latestBriefVersion: computeBriefVersion(fullAtomic.brief),
        },
        { status: 409 }
      );
    }

    if (fullAtomic.result.kind === "incomplete_prompts") {
      return NextResponse.json(
        {
          error: fullAtomic.result.messageVi,
          incompletePrompts: true,
          missingSceneNumbers: fullAtomic.result.missingSceneNumbers,
          staleSceneNumbers: fullAtomic.result.staleSceneNumbers,
        },
        { status: 400 }
      );
    }

    // Clean up replaced custom/outdoor background image on R2 (never delete protected KOC home backgrounds)
    if (body.backgroundImageUrl !== undefined) {
      const prevUrl = fullAtomic.result.prevBackgroundUrl;
      const nextUrl = body.backgroundImageUrl?.trim() || null;
      if (prevUrl && prevUrl !== nextUrl) {
        const [kocRow] = await db
          .select({ homeBackgrounds: kocProfiles.homeBackgrounds })
          .from(kocProfiles)
          .limit(1);
        const protectedHomeUrls = new Set(
          (kocRow?.homeBackgrounds ?? [])
            .map((bg) => bg.imageUrl?.trim())
            .filter((u): u is string => Boolean(u))
        );
        if (!protectedHomeUrls.has(prevUrl)) {
          await deleteMediaUrl(prevUrl).catch(() => {});
        }
      }
    }

    return NextResponse.json({
      brief: fullAtomic.brief,
      briefVersion: computeBriefVersion(fullAtomic.brief),
    });
  } catch (error) {
    if (error instanceof OptimisticLockConflictError) {
      return NextResponse.json(
        { error: error.message, conflict: true },
        { status: 409 }
      );
    }
    const message =
      error instanceof Error ? error.message : "Cập nhật Video Brief thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

