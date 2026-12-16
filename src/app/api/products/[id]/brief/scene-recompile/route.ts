import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { kocProfiles, products, videoAssets, videoBriefs } from "@/db/schema";
import { recompileScenePrompts } from "@/lib/ai/creative-director";
import {
  computeBriefVersion,
  computeSceneFingerprint,
} from "@/lib/ai/skills/human-realism-critic.skill";
import {
  OptimisticLockConflictError,
  checkSceneMediaLock,
  updateVideoBriefAtomic,
} from "@/lib/db/optimistic-jsonb";
import {
  DEFAULT_MAKEUP_PRESETS,
  KOC_HAIR_PRESETS,
  filterCleanMakeupPresets,
  type VideoBriefScene,
} from "@/types/agent";

export const maxDuration = 60;

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const productId = Number(id);
    if (!Number.isFinite(productId) || productId <= 0) {
      return NextResponse.json({ error: "productId không hợp lệ." }, { status: 400 });
    }

    const body = (await request.json()) as {
      briefId?: number;
      sceneNumber?: number;
      scene?: VideoBriefScene;
      previewOnly?: boolean;
      expectedSceneFingerprint?: string | null;
    };

    if (!body.briefId || !body.sceneNumber || !body.scene) {
      return NextResponse.json(
        { error: "Thiếu briefId, sceneNumber hoặc dữ liệu scene cần biên dịch lại." },
        { status: 400 }
      );
    }

    const db = getDb();
    const [brief] = await db
      .select()
      .from(videoBriefs)
      .where(eq(videoBriefs.id, body.briefId))
      .limit(1);

    if (!brief || brief.productId !== productId) {
      return NextResponse.json(
        { error: "Không tìm thấy Video Brief tương ứng với sản phẩm." },
        { status: 404 }
      );
    }

    const [product] = await db
      .select()
      .from(products)
      .where(eq(products.id, productId))
      .limit(1);

    if (!product || !product.analysis) {
      return NextResponse.json(
        { error: "Không tìm thấy sản phẩm hoặc dữ liệu phân tích sản phẩm." },
        { status: 404 }
      );
    }

    const [koc] = await db.select().from(kocProfiles).limit(1);
    if (!koc) {
      return NextResponse.json(
        { error: "Chưa có hồ sơ nhân vật KOC cố định." },
        { status: 400 }
      );
    }

    const cleanMakeups = filterCleanMakeupPresets(koc.makeupPresets);
    const availableMakeups = cleanMakeups.some((m) => m.id === "bare_face")
      ? cleanMakeups
      : [DEFAULT_MAKEUP_PRESETS[0], ...cleanMakeups];
    const effectiveMakeupId = body.scene.makeupPresetId ?? brief.makeupPresetId;
    const effectiveHairId = body.scene.hairPresetId ?? brief.hairPresetId;
    const selectedMakeup =
      availableMakeups.find((m) => m.id === effectiveMakeupId) ??
      availableMakeups[0];
    const selectedHair =
      KOC_HAIR_PRESETS.find((h) => h.id === effectiveHairId) ??
      KOC_HAIR_PRESETS[0];

    const rawDuration = Number(body.scene.durationSec);
    const preservedDuration =
      Number.isFinite(rawDuration) && rawDuration > 0
        ? Math.round(Math.max(1, Math.min(12, rawDuration)) * 100) / 100
        : 8;

    const normalizedInputScene: VideoBriefScene = {
      ...body.scene,
      sceneNumber: body.sceneNumber,
      durationSec: preservedDuration,
    };

    const existingScenes = Array.isArray(brief.scenes) ? brief.scenes : [];
    const targetIdx = existingScenes.findIndex(
      (s) => s.sceneNumber === body.sceneNumber
    );
    if (targetIdx === -1) {
      return NextResponse.json(
        { error: `Không tìm thấy cảnh SC-0${body.sceneNumber} trong Video Brief.` },
        { status: 404 }
      );
    }

    const baseSceneFingerprint =
      (typeof body.expectedSceneFingerprint === "string" &&
        body.expectedSceneFingerprint.trim()) ||
      computeSceneFingerprint(existingScenes[targetIdx]);

    if (
      body.expectedSceneFingerprint &&
      body.expectedSceneFingerprint.trim() !==
        computeSceneFingerprint(existingScenes[targetIdx])
    ) {
      return NextResponse.json(
        {
          error:
            "Cảnh này đã thay đổi ở tab khác trước khi biên dịch lại. Bản nháp của bạn vẫn được giữ.",
          conflict: true,
          latestScene: existingScenes[targetIdx],
          latestBrief: brief,
          latestBriefVersion: computeBriefVersion(brief),
        },
        { status: 409 }
      );
    }

    if (!body.previewOnly) {
      const [asset] = await db
        .select()
        .from(videoAssets)
        .where(eq(videoAssets.briefId, brief.id))
        .limit(1);
      const lock = checkSceneMediaLock(asset, body.sceneNumber);
      if (lock.locked) {
        return NextResponse.json(
          {
            error: lock.reasonVi,
            conflict: true,
            locked: true,
            latestBrief: brief,
          },
          { status: 409 }
        );
      }
    }

    const compiled = await recompileScenePrompts({
      productName: product.name,
      category: product.category,
      selectedColor: product.selectedColor,
      stylingItems: product.stylingItems ?? [],
      analysis: product.analysis,
      kocName: koc.name,
      kocHeightCm: koc.heightCm,
      kocWeightKg: koc.weightKg,
      characterDna: koc.characterDna,
      makeupDirective: selectedMakeup?.englishDirective || null,
      hairDirective: selectedHair?.englishDirective || null,
      scenario: brief.scenario,
      backgroundLabel: brief.backgroundLabel,
      aestheticStyle: brief.aestheticStyle,
      deliveryMode: brief.deliveryMode,
      asmrPreset: brief.asmrPreset,
      audioBeatMap: brief.audioBeatMap,
      totalScenes: existingScenes.length,
      scene: normalizedInputScene,
    });

    const updatedScene: VideoBriefScene = {
      ...normalizedInputScene,
      imagePrompt: compiled.imagePrompt,
      veoVideoPrompt: compiled.veoVideoPrompt,
      recommendedClipSec: compiled.recommendedClipSec,
      beatSyncCue: compiled.beatSyncCue,
      motionPlan: compiled.motionPlan,
    };

    if (body.previewOnly) {
      return NextResponse.json({
        previewOnly: true,
        proposedScene: updatedScene,
        baseSceneFingerprint,
      });
    }

    // R02: Write-time media lock + per-scene CAS so concurrent edits on OTHER scenes survive
    type RecompileAtomicDecision =
      | { kind: "not_found" }
      | { kind: "locked"; reasonVi: string; latestScene: VideoBriefScene }
      | { kind: "conflict"; latestScene: VideoBriefScene }
      | { kind: "ok" };

    const atomicSave = await updateVideoBriefAtomic<RecompileAtomicDecision>({
      briefId: brief.id,
      productId,
      requireMediaUnlocked: { scope: "scene", sceneNumber: body.sceneNumber },
      computeNext: async (latestBrief) => {
        const latestScenes = Array.isArray(latestBrief.scenes)
          ? latestBrief.scenes
          : [];
        const latestIdx = latestScenes.findIndex(
          (s) => s.sceneNumber === body.sceneNumber
        );
        if (latestIdx === -1) {
          return { skip: true, result: { kind: "not_found" } };
        }
        const currentTarget = latestScenes[latestIdx];
        const [latestAsset] = await db
          .select()
          .from(videoAssets)
          .where(eq(videoAssets.briefId, latestBrief.id))
          .limit(1);
        const lock = checkSceneMediaLock(latestAsset, body.sceneNumber!);
        if (lock.locked) {
          return {
            skip: true,
            result: {
              kind: "locked",
              reasonVi:
                lock.reasonVi ||
                "Cảnh đã khóa media — không thể ghi đè prompt vào DB.",
              latestScene: currentTarget,
            },
          };
        }
        if (computeSceneFingerprint(currentTarget) !== baseSceneFingerprint) {
          return {
            skip: true,
            result: { kind: "conflict", latestScene: currentTarget },
          };
        }

        const updatedScenes = latestScenes.map((s, idx) =>
          idx === latestIdx ? updatedScene : s
        );
        const updatedTotalDurationSec = Math.max(
          4,
          Math.min(
            48,
            Math.round(
              updatedScenes.reduce((sum, s) => sum + (Number(s.durationSec) || 8), 0)
            )
          )
        );
        const updatedVoiceoverScript =
          latestBrief.deliveryMode === "veo_talking_head"
            ? updatedScenes
                .filter((s) => s.speakingMode === "veo_lip_sync" && s.voice?.trim())
                .map((s) => s.voice!.trim())
                .join(" ")
            : latestBrief.voiceoverScript;

        return {
          setValues: {
            scenes: updatedScenes,
            totalDurationSec: updatedTotalDurationSec,
            voiceoverScript: updatedVoiceoverScript,
          },
          result: { kind: "ok" },
        };
      },
    });

    if (atomicSave.result?.kind === "locked") {
      return NextResponse.json(
        {
          error: atomicSave.result.reasonVi,
          conflict: true,
          locked: true,
          proposedScene: updatedScene,
          latestScene: atomicSave.result.latestScene,
          latestBrief: atomicSave.brief,
        },
        { status: 409 }
      );
    }

    if (atomicSave.result?.kind === "conflict" || !atomicSave.brief) {
      return NextResponse.json(
        {
          error:
            "Cảnh này vừa thay đổi ở tab khác trong lúc AI biên dịch lại. Bản đề xuất vẫn được giữ — vui lòng kiểm tra lại.",
          conflict: true,
          proposedScene: updatedScene,
          latestScene:
            atomicSave.result?.kind === "conflict"
              ? atomicSave.result.latestScene
              : null,
          latestBrief: atomicSave.brief,
        },
        { status: 409 }
      );
    }

    return NextResponse.json({
      brief: atomicSave.brief,
      briefVersion: computeBriefVersion(atomicSave.brief),
      scene: updatedScene,
      sceneFingerprint: computeSceneFingerprint(updatedScene),
    });
  } catch (error) {
    if (error instanceof OptimisticLockConflictError) {
      return NextResponse.json(
        { error: error.message, conflict: true },
        { status: 409 }
      );
    }
    const message =
      error instanceof Error
        ? error.message
        : "Tạo lại Prompt Ảnh & Veo 3 cho cảnh thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
