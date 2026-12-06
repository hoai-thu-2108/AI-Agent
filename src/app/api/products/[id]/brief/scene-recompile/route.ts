import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { kocProfiles, products, videoBriefs } from "@/db/schema";
import { recompileScenePrompts } from "@/lib/ai/creative-director";
import {
  DEFAULT_MAKEUP_PRESETS,
  KOC_HAIR_PRESETS,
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

    const availableMakeups =
      koc.makeupPresets && koc.makeupPresets.length > 0
        ? koc.makeupPresets
        : DEFAULT_MAKEUP_PRESETS;
    const selectedMakeup =
      availableMakeups.find((m) => m.id === brief.makeupPresetId) ??
      availableMakeups[0];
    const selectedHair =
      KOC_HAIR_PRESETS.find((h) => h.id === brief.hairPresetId) ??
      KOC_HAIR_PRESETS[0];

    const normalizedInputScene: VideoBriefScene = {
      ...body.scene,
      sceneNumber: body.sceneNumber,
      durationSec: Math.max(4, Math.min(8, Math.round(Number(body.scene.durationSec) || 8))),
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
    };

    const updatedScenes = existingScenes.map((s, idx) =>
      idx === targetIdx ? updatedScene : s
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
      brief.deliveryMode === "veo_talking_head"
        ? updatedScenes
            .filter((s) => s.speakingMode === "veo_lip_sync" && s.voice?.trim())
            .map((s) => s.voice!.trim())
            .join(" ")
        : brief.voiceoverScript;

    const [updatedBrief] = await db
      .update(videoBriefs)
      .set({
        scenes: updatedScenes,
        totalDurationSec: updatedTotalDurationSec,
        voiceoverScript: updatedVoiceoverScript,
      })
      .where(eq(videoBriefs.id, brief.id))
      .returning();

    return NextResponse.json({
      brief: updatedBrief,
      scene: updatedScene,
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Tạo lại Prompt Ảnh & Veo 3 cho cảnh thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
