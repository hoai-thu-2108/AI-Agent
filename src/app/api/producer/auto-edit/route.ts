import { NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { videoAssets } from "@/db/schema";
import type { AutoEditSavedConfig } from "@/types/agent";

export async function PATCH(request: Request) {
  try {
    const body = (await request.json()) as {
      briefId?: number;
      autoEditConfig?: AutoEditSavedConfig | null;
      expectedRevision?: number;
      resetV2?: boolean;
    };

    if (!body.briefId || !body.autoEditConfig) {
      return NextResponse.json(
        { error: "Thiếu briefId hoặc autoEditConfig." },
        { status: 400 }
      );
    }

    const db = getDb();
    const [existing] = await db
      .select()
      .from(videoAssets)
      .where(eq(videoAssets.briefId, body.briefId))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: "Không tìm thấy video asset cho brief này." },
        { status: 404 }
      );
    }

    const currentRevision =
      typeof existing.autoEditConfig?.revision === "number" &&
      Number.isFinite(existing.autoEditConfig.revision)
        ? existing.autoEditConfig.revision
        : 0;

    // If caller provides expectedRevision, enforce atomic conditional DB update.
    // Legacy v1 clients omitting expectedRevision default to currentRevision (still atomic against concurrent writes).
    const expectedRevision =
      typeof body.expectedRevision === "number" &&
      Number.isFinite(body.expectedRevision)
        ? body.expectedRevision
        : typeof body.autoEditConfig.revision === "number" &&
            Number.isFinite(body.autoEditConfig.revision)
          ? body.autoEditConfig.revision
          : currentRevision;

    // Fast-fail conflict check before write (real atomicity is enforced by the WHERE clause below)
    if (expectedRevision !== currentRevision) {
      return NextResponse.json(
        {
          conflict: true,
          error:
            "Cấu hình Auto-Edit đã được cập nhật ở tab hoặc phiên khác. Vui lòng tải bản mới nhất hoặc xác nhận ghi đè.",
          latestRevision: currentRevision,
          latestConfig: existing.autoEditConfig ?? null,
        },
        { status: 409 }
      );
    }

    // Preserve existing `v2` branch if a v1 client / rolled-back UI sends a payload without `v2`.
    // When a v2 client explicitly sends `v2` (e.g. `{ sceneEffects: [] }` when disabling the last effect),
    // merge with existing `v2` fields so other v2 keys are preserved while `sceneEffects: []` is persisted.
    // Defense-in-depth: strip any ephemeral `blob:` URLs from Ken Burns before writing to DB.
    const incomingHasV2Key = Object.prototype.hasOwnProperty.call(
      body.autoEditConfig,
      "v2"
    );
    const rawMergedV2 = body.resetV2
      ? undefined
      : incomingHasV2Key
        ? body.autoEditConfig.v2
          ? {
              ...(existing.autoEditConfig?.v2 ?? {}),
              ...body.autoEditConfig.v2,
            }
          : existing.autoEditConfig?.v2
        : existing.autoEditConfig?.v2;

    // When a v2-aware client sends `v2`, `typography` and `audioMixer` are owned by that payload:
    // if all toggles are OFF or omitted, remove stale keys instead of resurrecting them from DB.
    let mergedV2 = rawMergedV2;
    if (incomingHasV2Key && body.autoEditConfig.v2 && mergedV2) {
      const incTypo = body.autoEditConfig.v2.typography;
      const hasActiveTypo = Boolean(
        incTypo?.keywordHighlight?.enabled ||
          incTypo?.fadeOut?.enabled ||
          incTypo?.safeArea?.enabled ||
          incTypo?.wordCaptions?.enabled ||
          incTypo?.animation?.enabled ||
          incTypo?.gradient?.enabled ||
          incTypo?.styleOverrides?.enabled ||
          incTypo?.animatedCta?.enabled ||
          incTypo?.productCard?.enabled ||
          incTypo?.stickers?.some((s) => s.enabled) ||
          incTypo?.marquee?.enabled
      );
      if (!hasActiveTypo && "typography" in mergedV2) {
        const rest = { ...mergedV2 };
        delete rest.typography;
        mergedV2 = rest;
      }

      const incColor = body.autoEditConfig.v2.colorGrading;
      const hasActiveColor = Boolean(
        incColor &&
          (incColor.lut?.enabled ||
            Math.abs(incColor.brightness ?? 0) > 0.001 ||
            Math.abs((incColor.contrast ?? 1) - 1) > 0.001 ||
            Math.abs((incColor.saturation ?? 1) - 1) > 0.001 ||
            Math.abs(incColor.exposure ?? 0) > 0.001 ||
            Math.abs((incColor.temperatureK ?? 6500) - 6500) >= 25 ||
            incColor.curves?.enabled ||
            incColor.colorBalance?.enabled ||
            incColor.vignette?.enabled ||
            (incColor.sharpen ?? 0) > 0.001 ||
            incColor.filmGrain?.enabled ||
            incColor.denoise?.enabled ||
            incColor.glow?.enabled ||
            incColor.hdrToSdr?.enabled ||
            incColor.colorMatch?.enabled ||
            Boolean(incColor.customPresetName))
      );
      if (!hasActiveColor && "colorGrading" in mergedV2) {
        const rest = { ...mergedV2 };
        delete rest.colorGrading;
        mergedV2 = rest;
      }

      const incMixer = body.autoEditConfig.v2.audioMixer;
      const hasActiveTrackOverride = Boolean(
        incMixer?.tracks &&
          Object.values(incMixer.tracks).some(
            (t) =>
              t &&
              (t.gainPct !== 100 ||
                Boolean(t.muted) ||
                Boolean(t.solo) ||
                (t.fadeInSec ?? 0) > 0 ||
                (t.fadeOutSec ?? 0) > 0 ||
                (t.delayMs ?? 0) > 0 ||
                Math.abs((t.timeStretch ?? 1) - 1) > 0.005)
          )
      );
      const hasActiveVoiceProcessing = Boolean(
        incMixer?.voiceProcessing?.highPass?.enabled ||
          incMixer?.voiceProcessing?.noiseReduction?.enabled ||
          incMixer?.voiceProcessing?.deEsser?.enabled ||
          incMixer?.voiceProcessing?.compressor?.enabled ||
          incMixer?.voiceProcessing?.eq?.enabled
      );
      const hasActiveAudioMixer = Boolean(
        incMixer?.ambience?.enabled ||
          incMixer?.ducking?.enabled ||
          incMixer?.loudness?.enabled ||
          incMixer?.limiter?.enabled ||
          hasActiveVoiceProcessing ||
          hasActiveTrackOverride
      );
      if (!hasActiveAudioMixer && "audioMixer" in mergedV2) {
        const rest = { ...mergedV2 };
        delete rest.audioMixer;
        mergedV2 = rest;
      }

      const incSmart = body.autoEditConfig.v2.smartEditing;
      const hasActiveSmart = Boolean(
        incSmart?.montage?.enabled ||
          incSmart?.loopEnding?.enabled ||
          incSmart?.cutaways?.some((c) => c.enabled) ||
          incSmart?.brollOverlays?.some((b) => b.enabled) ||
          incSmart?.insertShots?.some((ins) => ins.enabled)
      );
      if (!hasActiveSmart && "smartEditing" in mergedV2) {
        const rest = { ...mergedV2 };
        delete rest.smartEditing;
        mergedV2 = rest;
      }

      const incTrans = body.autoEditConfig.v2.transitions;
      const hasActiveTransitions = Boolean(Array.isArray(incTrans) && incTrans.length > 0);
      if (!hasActiveTransitions && "transitions" in mergedV2) {
        const rest = { ...mergedV2 };
        delete rest.transitions;
        mergedV2 = rest;
      }

      const incExport = body.autoEditConfig.v2.exportOptions;
      const hasActiveExportOptions = Boolean(
        incExport &&
          ((incExport.aspectRatio && incExport.aspectRatio !== "9:16") ||
            (incExport.fitMode && incExport.fitMode !== "fill") ||
            (incExport.compressionPreset && incExport.compressionPreset !== "standard") ||
            typeof incExport.customCrf === "number" ||
            typeof incExport.maxrateKbps === "number" ||
            incExport.enableLocalCache === true ||
            incExport.muteOutput === true ||
            incExport.proxyPreview === true)
      );
      if (!hasActiveExportOptions && "exportOptions" in mergedV2) {
        const rest = { ...mergedV2 };
        delete rest.exportOptions;
        mergedV2 = rest;
      }
    }

    let preservedV2 = mergedV2?.sceneEffects
      ? {
          ...mergedV2,
          sceneEffects: mergedV2.sceneEffects.map((se) => {
            let nextSe = se;
            if (se.kenBurns?.imageUrl?.trim().toLowerCase().startsWith("blob:")) {
              nextSe = {
                ...nextSe,
                kenBurns: {
                  ...se.kenBurns,
                  imageUrl: "",
                  localSessionOnly: true,
                },
              };
            }
            if (nextSe.compositing) {
              const comp = nextSe.compositing;
              const nextSubject = comp.subjectMask
                ? {
                    ...comp.subjectMask,
                    ...(comp.subjectMask.maskUrl?.trim().toLowerCase().startsWith("blob:")
                      ? { maskUrl: "", localSessionOnly: true }
                      : {}),
                    ...(comp.subjectMask.replacementBgUrl?.trim().toLowerCase().startsWith("blob:")
                      ? { replacementBgUrl: "", localSessionOnly: true }
                      : {}),
                  }
                : undefined;
              const nextLayers = comp.layers?.map((layer) =>
                layer.sourceUrl?.trim().toLowerCase().startsWith("blob:")
                  ? { ...layer, sourceUrl: "", localSessionOnly: true }
                  : layer
              );
              nextSe = {
                ...nextSe,
                compositing: {
                  ...comp,
                  ...(nextSubject ? { subjectMask: nextSubject } : {}),
                  ...(nextLayers ? { layers: nextLayers } : {}),
                },
              };
            }
            return nextSe;
          }),
        }
      : mergedV2;

    if (
      preservedV2?.colorGrading?.colorMatch?.referenceUrl
        ?.trim()
        .toLowerCase()
        .startsWith("blob:")
    ) {
      preservedV2 = {
        ...preservedV2,
        colorGrading: {
          ...preservedV2.colorGrading,
          colorMatch: {
            ...preservedV2.colorGrading.colorMatch,
            referenceUrl: null,
            localSessionOnly: true,
          },
        },
      };
    }

    if (
      preservedV2?.audioMixer?.ambience?.url
        ?.trim()
        .toLowerCase()
        .startsWith("blob:")
    ) {
      preservedV2 = {
        ...preservedV2,
        audioMixer: {
          ...preservedV2.audioMixer,
          ambience: {
            ...preservedV2.audioMixer.ambience,
            url: null,
            localSessionOnly: true,
          },
        },
      };
    }

    if (preservedV2?.smartEditing) {
      const se = preservedV2.smartEditing;
      const stripBlob = <T extends { sourceUrl: string; localSessionOnly?: boolean }>(
        items?: T[]
      ): T[] | undefined =>
        items?.map((item) =>
          item.sourceUrl?.trim().toLowerCase().startsWith("blob:")
            ? { ...item, sourceUrl: "", localSessionOnly: true }
            : item
        );
      preservedV2 = {
        ...preservedV2,
        smartEditing: {
          ...se,
          ...(se.cutaways ? { cutaways: stripBlob(se.cutaways) } : {}),
          ...(se.brollOverlays ? { brollOverlays: stripBlob(se.brollOverlays) } : {}),
          ...(se.insertShots ? { insertShots: stripBlob(se.insertShots) } : {}),
        },
      };
    }

    const nextRevision = expectedRevision + 1;
    const configToSave: AutoEditSavedConfig = {
      ...body.autoEditConfig,
      schemaVersion: preservedV2 !== undefined || body.autoEditConfig.schemaVersion === 2 ? 2 : 1,
      revision: nextRevision,
      ...(preservedV2 !== undefined ? { v2: preservedV2 } : {}),
      updatedAt: new Date().toISOString(),
    };

    // Atomic conditional update in Postgres: succeeds ONLY if stored revision still equals expectedRevision
    const [updated] = await db
      .update(videoAssets)
      .set({
        autoEditConfig: configToSave,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(videoAssets.id, existing.id),
          sql`COALESCE((${videoAssets.autoEditConfig}->>'revision')::int, 0) = ${expectedRevision}`
        )
      )
      .returning();

    if (!updated) {
      // Another concurrent PATCH won the race between SELECT and UPDATE -> return 409 Conflict with latest state
      const [latest] = await db
        .select()
        .from(videoAssets)
        .where(eq(videoAssets.id, existing.id))
        .limit(1);
      const latestRevision =
        typeof latest?.autoEditConfig?.revision === "number"
          ? latest.autoEditConfig.revision
          : 0;
      return NextResponse.json(
        {
          conflict: true,
          error:
            "Xung đột lưu đồng thời: cấu hình vừa được cập nhật ở tab/request khác.",
          latestRevision,
          latestConfig: latest?.autoEditConfig ?? null,
        },
        { status: 409 }
      );
    }

    return NextResponse.json({
      videoAsset: updated,
      revision: nextRevision,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Lưu cấu hình Auto-Edit thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
