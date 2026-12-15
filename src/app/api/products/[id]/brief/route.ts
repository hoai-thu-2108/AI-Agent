import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { kocProfiles, products, videoAssets, videoBriefs } from "@/db/schema";
import { generateStructuredVideoBrief } from "@/lib/ai/creative-director";
import { deleteMediaUrl } from "@/lib/storage";
import {
  VIDEO_SCENARIOS,
  type CreativeStyleId,
  type VideoScenario,
  type ViralPlaybookId,
} from "@/lib/concept-library";
import {
  ASMR_PRESETS,
  DELIVERY_MODES,
  KOC_HAIR_PRESETS,
  filterCleanMakeupPresets,
  type AsmrPreset,
  type AudioBeatMap,
  type DeliveryMode,
  type SceneAsset,
  type VideoBriefScene,
  type VideoFormat,
} from "@/types/agent";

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

export async function PATCH(request: Request) {
  try {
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
    };

    if (!body.briefId) {
      return NextResponse.json({ error: "Thiếu briefId." }, { status: 400 });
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

    const db = getDb();

    // Clean up replaced custom/outdoor background image on R2 (never delete protected KOC home backgrounds)
    let staleCustomBgUrl: string | null = null;
    if (body.backgroundImageUrl !== undefined) {
      const [[existingBrief], [kocRow]] = await Promise.all([
        db
          .select({ backgroundImageUrl: videoBriefs.backgroundImageUrl })
          .from(videoBriefs)
          .where(eq(videoBriefs.id, body.briefId))
          .limit(1),
        db
          .select({ homeBackgrounds: kocProfiles.homeBackgrounds })
          .from(kocProfiles)
          .limit(1),
      ]);
      const prevUrl = existingBrief?.backgroundImageUrl?.trim() || null;
      const nextUrl = body.backgroundImageUrl?.trim() || null;
      if (prevUrl && prevUrl !== nextUrl) {
        const protectedHomeUrls = new Set(
          (kocRow?.homeBackgrounds ?? [])
            .map((bg) => bg.imageUrl?.trim())
            .filter((u): u is string => Boolean(u))
        );
        if (!protectedHomeUrls.has(prevUrl)) {
          staleCustomBgUrl = prevUrl;
        }
      }
    }

    const [updated] = await db
      .update(videoBriefs)
      .set({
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
      })
      .where(eq(videoBriefs.id, body.briefId))
      .returning();

    if (staleCustomBgUrl) {
      await deleteMediaUrl(staleCustomBgUrl).catch(() => {});
    }

    return NextResponse.json({ brief: updated });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Cập nhật Video Brief thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

