import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { bgmTracks, products, videoAssets, videoBriefs } from "@/db/schema";
import { runAutoDirector, type AutoDirectorTrimPace } from "@/lib/ai/auto-director";
import { resolveLookbookConfig } from "@/lib/lookbook-blueprints";
import type { BgmTrackItem } from "@/types/agent";

export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      briefId?: number;
      skipVision?: boolean;
      trimPace?: AutoDirectorTrimPace;
      /** P2.2: When true, returns proposed config & notes without writing DB */
      previewOnly?: boolean;
      /** P2.2: Protect user-edited trims on manualTrimSceneNumbers / existing manualTrim scenes */
      preserveManualTrims?: boolean;
      manualTrimSceneNumbers?: number[];
      measuredDurationsByScene?: Record<string, number> | null;
    };
    const trimPace: AutoDirectorTrimPace =
      body?.trimPace === "fast" || body?.trimPace === "full"
        ? body.trimPace
        : "balanced";
    const briefId = Number(body?.briefId);
    if (!Number.isFinite(briefId) || briefId <= 0) {
      return NextResponse.json({ error: "Thiếu briefId hợp lệ." }, { status: 400 });
    }

    const db = getDb();

    const [brief] = await db
      .select()
      .from(videoBriefs)
      .where(eq(videoBriefs.id, briefId))
      .limit(1);

    if (!brief) {
      return NextResponse.json({ error: "Không tìm thấy video brief." }, { status: 404 });
    }

    const [product] = await db
      .select()
      .from(products)
      .where(eq(products.id, brief.productId))
      .limit(1);

    const [asset] = await db
      .select()
      .from(videoAssets)
      .where(eq(videoAssets.briefId, briefId))
      .limit(1);

    const dbTracks = await db
      .select()
      .from(bgmTracks)
      .orderBy(desc(bgmTracks.createdAt))
      .limit(60);

    const recentBriefs = await db
      .select({ id: videoBriefs.id, bgmTrackUrl: videoBriefs.bgmTrackUrl })
      .from(videoBriefs)
      .orderBy(desc(videoBriefs.createdAt))
      .limit(6);

    const recentBgmUrls = recentBriefs
      .filter((b) => b.id !== briefId && Boolean(b.bgmTrackUrl))
      .map((b) => b.bgmTrackUrl as string);

    const availableBgmTracks: BgmTrackItem[] = dbTracks.map((t) => ({
      id: t.id,
      title: t.title,
      audioUrl: t.audioUrl,
      moodTag: t.moodTag,
      bpm: t.bpm,
      beatMapJson: t.beatMapJson,
      createdAt: t.createdAt.toISOString(),
    }));

    const existingConfig = asset?.autoEditConfig ?? null;

    const resolvedLookbookCfg = resolveLookbookConfig(product);

    const result = await runAutoDirector({
      briefId,
      productName: product?.name || "Sản phẩm thời trang",
      format: brief.format,
      scenario: brief.scenario,
      playbookId: brief.playbookId,
      aestheticStyle: brief.aestheticStyle,
      deliveryMode: brief.deliveryMode,
      asmrPreset: brief.asmrPreset,
      lookbookConfig: resolvedLookbookCfg,
      lookbookTemplateId: resolvedLookbookCfg?.templateId ?? null,
      trimPace,
      currentBgmTrackUrl: existingConfig?.audio?.bgmTrackUrl ?? brief.bgmTrackUrl,
      currentAudioBeatMap: existingConfig?.audio?.audioBeatMap ?? brief.audioBeatMap,
      scenes: brief.scenes || [],
      sceneAssets: asset?.sceneAssets || [],
      availableBgmTracks,
      recentBgmUrls,
      currentRevision: existingConfig?.revision ?? 0,
      existingVisual: existingConfig?.visual,
      existingV2: existingConfig?.v2,
      preserveManualTrims: body?.preserveManualTrims !== false,
      manualTrimSceneNumbers: Array.isArray(body?.manualTrimSceneNumbers)
        ? body.manualTrimSceneNumbers
            .map((n) => Number(n))
            .filter((n) => Number.isInteger(n) && n > 0)
        : [],
      measuredDurationsByScene:
        body?.measuredDurationsByScene &&
        typeof body.measuredDurationsByScene === "object"
          ? Object.entries(body.measuredDurationsByScene).reduce<
              Record<number, number>
            >((acc, [k, v]) => {
              const sceneNum = Number(k);
              const dur = Number(v);
              if (
                Number.isInteger(sceneNum) &&
                sceneNum > 0 &&
                Number.isFinite(dur) &&
                dur > 0.5 &&
                dur <= 30
              ) {
                acc[sceneNum] = dur;
              }
              return acc;
            }, {})
          : null,
      skipVision: Boolean(body?.skipVision),
    });

    if (body?.previewOnly) {
      const baseRevision = existingConfig?.revision ?? 0;
      return NextResponse.json({
        ok: true,
        previewOnly: true,
        baseRevision,
        config: {
          ...result.config,
          revision: baseRevision,
        },
        summaryVi: result.summaryVi,
        sceneNotes: result.sceneNotes,
        usedVisionLayer: result.usedVisionLayer,
        usedMotionQaCount: result.usedMotionQaCount,
        usedDedicatedKey: result.usedDedicatedKey,
      });
    }

    // Persist selected BGM back to brief if resolved
    if (result.selectedBgmTrackUrl) {
      await db
        .update(videoBriefs)
        .set({
          bgmTrackUrl: result.selectedBgmTrackUrl,
          audioBeatMap: result.selectedAudioBeatMap,
        })
        .where(eq(videoBriefs.id, briefId));
    }

    // Persist autoEditConfig to video_assets
    let updatedAsset = asset ?? null;
    if (asset) {
      const [saved] = await db
        .update(videoAssets)
        .set({
          autoEditConfig: result.config,
          updatedAt: new Date(),
        })
        .where(eq(videoAssets.id, asset.id))
        .returning();
      updatedAsset = saved ?? asset;
    } else {
      const [created] = await db
        .insert(videoAssets)
        .values({
          briefId,
          autoEditConfig: result.config,
        })
        .returning();
      updatedAsset = created ?? null;
    }

    return NextResponse.json({
      ok: true,
      config: result.config,
      summaryVi: result.summaryVi,
      sceneNotes: result.sceneNotes,
      usedVisionLayer: result.usedVisionLayer,
      usedMotionQaCount: result.usedMotionQaCount,
      usedDedicatedKey: result.usedDedicatedKey,
      asset: updatedAsset,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Không thể tự cấu hình hậu kỳ lúc này.";
    console.error("[POST /api/producer/auto-director]", error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
