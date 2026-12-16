import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { kocProfiles, products, videoAssets, videoBriefs } from "@/db/schema";
import {
  MOTION_QA_RUBRIC_VERSION,
  MOTION_QA_TOTAL_BUDGET_MS,
  computeClipVersion,
  inspectSourceClipMotion,
  isMotionQaStale,
  refreshCachedMotionQaForContext,
} from "@/lib/ai/video-motion-qa";
import {
  computeImageQaFingerprint,
  computeSceneFingerprint,
} from "@/lib/ai/skills/human-realism-critic.skill";
import {
  OptimisticLockConflictError,
  updateVideoAssetAtomic,
} from "@/lib/db/optimistic-jsonb";
import {
  getKocDefaultNailPresetId,
  type SceneAsset,
  type SceneMotionQaReport,
} from "@/types/agent";

export const maxDuration = 60;

const MIN_BATCH_SCENE_BUDGET_MS = 3_500;

export async function POST(request: Request) {
  const startedAt = Date.now();
  const routeDeadlineAt = startedAt + MOTION_QA_TOTAL_BUDGET_MS;

  try {
    const body = (await request.json()) as {
      briefId?: number;
      sceneNumber?: number;
      sceneNumbers?: number[];
      measuredDurations?: Record<number, number>;
      forceRefresh?: boolean;
    };

    const briefId = Number(body.briefId);
    if (!Number.isInteger(briefId) || briefId <= 0) {
      return NextResponse.json(
        { error: "Thiếu briefId hợp lệ." },
        { status: 400 }
      );
    }

    const requestedNumbersRaw = Array.isArray(body.sceneNumbers)
      ? body.sceneNumbers
      : typeof body.sceneNumber === "number"
        ? [body.sceneNumber]
        : [];
    const requestedNumbers = Array.from(
      new Set(
        requestedNumbersRaw
          .map((n) => Number(n))
          .filter((n) => Number.isInteger(n) && n > 0)
      )
    ).slice(0, 3); // bounded batch <= 3 per request (Vercel Hobby 60s guard)

    if (requestedNumbers.length === 0) {
      return NextResponse.json(
        { error: "Thiếu sceneNumber cần kiểm tra chuyển động." },
        { status: 400 }
      );
    }

    const db = getDb();
    const [[brief], [asset]] = await Promise.all([
      db.select().from(videoBriefs).where(eq(videoBriefs.id, briefId)).limit(1),
      db.select().from(videoAssets).where(eq(videoAssets.briefId, briefId)).limit(1),
    ]);

    if (!brief || !asset) {
      return NextResponse.json(
        { error: "Không tìm thấy Video Brief hoặc Asset." },
        { status: 404 }
      );
    }

    const [[product], [koc]] = await Promise.all([
      db.select().from(products).where(eq(products.id, brief.productId)).limit(1),
      db.select().from(kocProfiles).limit(1),
    ]);

    if (!product) {
      return NextResponse.json(
        { error: "Không tìm thấy sản phẩm." },
        { status: 404 }
      );
    }

    const results: Record<number, SceneMotionQaReport> = {};
    const freshReports = new Map<
      number,
      { videoUrl: string; report: SceneMotionQaReport }
    >();
    const staleScenes: number[] = [];

    for (const sceneNum of requestedNumbers) {
      const scene = brief.scenes.find((s) => s.sceneNumber === sceneNum);
      const sa = asset.sceneAssets.find((s) => s.sceneNumber === sceneNum);
      if (!scene || !sa?.videoUrl) {
        return NextResponse.json(
          {
            error: `Cảnh SC-0${sceneNum} chưa có clip nguồn trên hệ thống để kiểm tra.`,
          },
          { status: 400 }
        );
      }

      const currentPromptFingerprint = computeSceneFingerprint(scene);
      const currentImageQaFingerprint = computeImageQaFingerprint(sa.qaReport);
      const criticContext = {
        productName: product.name,
        productCategory: product.category,
        selectedColor: product.selectedColor,
        productAnalysis: product.analysis,
        stylingItems: product.stylingItems ?? [],
        kocName: koc?.name,
        kocHeightCm: koc?.heightCm,
        kocWeightKg: koc?.weightKg,
        characterDna: koc?.characterDna,
        makeupPresetId: scene.makeupPresetId || brief.makeupPresetId,
        makeupPresets: koc?.makeupPresets ?? [],
        hairPresetId: scene.hairPresetId || brief.hairPresetId,
        nailPresetId:
          scene.nailPresetId ||
          product.analysis?.lookbookConfig?.nailPresetId ||
          getKocDefaultNailPresetId(
            koc?.makeupPresets,
            koc?.defaultNailPresetId
          ),
        scenario: brief.scenario,
        backgroundLabel: brief.backgroundLabel,
        backgroundImageUrl: brief.backgroundImageUrl,
        aestheticStyle: brief.aestheticStyle,
        deliveryMode: brief.deliveryMode,
        briefAsmrPreset: brief.asmrPreset,
        lookbookConfig: product.analysis?.lookbookConfig ?? null,
      };

      // R05: Separate clip-observation cache from prompt/image-QA suggestions.
      // When clip is unchanged and complete, reuse observations (0 Vision calls)
      // and flag `suggestionsStale` if prompt or Step 03 image QA drifted.
      if (
        !body.forceRefresh &&
        sa.motionQa &&
        sa.motionQa.status === "complete" &&
        !isMotionQaStale(
          sa.motionQa,
          sa.videoUrl,
          currentPromptFingerprint,
          currentImageQaFingerprint
        ).clipStale
      ) {
        const refreshed = refreshCachedMotionQaForContext(sa.motionQa, {
          scene,
          currentVideoUrl: sa.videoUrl,
          currentPromptFingerprint,
          currentImageQaFingerprint,
          criticContext,
        });
        results[sceneNum] = refreshed.report;
        continue;
      }

      const measuredDur =
        body.measuredDurations &&
        typeof body.measuredDurations[sceneNum] === "number" &&
        Number.isFinite(body.measuredDurations[sceneNum]) &&
        body.measuredDurations[sceneNum] > 0
          ? body.measuredDurations[sceneNum]
          : null;
      const fallbackDur = scene.recommendedClipSec || scene.durationSec || 6;

      // R05: Enforce ONE shared deadline across the entire batch (fetch + prepare + Vision <= 28s)
      const remainingMs = routeDeadlineAt - Date.now();
      if (remainingMs < MIN_BATCH_SCENE_BUDGET_MS) {
        results[sceneNum] = {
          rubricVersion: MOTION_QA_RUBRIC_VERSION,
          clipVersion: computeClipVersion(sa.videoUrl),
          promptFingerprint: currentPromptFingerprint,
          imageQaFingerprint: currentImageQaFingerprint,
          status: "unavailable",
          measuredDurationSec: measuredDur,
          estimatedDurationSec: measuredDur === null ? fallbackDur : null,
          timestampEstimated: measuredDur === null,
          summaryVi:
            "Chưa đủ ngân sách thời gian chung (28s) trong lượt batch này — hãy bấm Kiểm tra riêng cho cảnh này.",
          attribution: "uncertain",
          attributionNoteVi: "Cần thử lại riêng từng cảnh.",
          findings: [],
          suggestedFixPrompt: null,
          suggestedFixCriticScore: null,
          suggestionsStale: false,
          recommendedWindow: null,
          checkedAt: new Date().toISOString(),
          errorMessage: "Hết ngân sách thời gian batch (28s).",
        };
        continue;
      }

      const report = await inspectSourceClipMotion({
        videoUrl: sa.videoUrl,
        scene,
        measuredDurationSec: measuredDur,
        deliveryMode: brief.deliveryMode,
        category: product.category,
        lookbookConfig: product.analysis?.lookbookConfig ?? null,
        imageMotionReadiness: sa.qaReport?.motionReadiness ?? null,
        imageQaFingerprint: currentImageQaFingerprint,
        criticContext,
        deadlineAt: routeDeadlineAt,
      });

      results[sceneNum] = report;
      freshReports.set(sceneNum, { videoUrl: sa.videoUrl, report });
    }

    let finalAsset = asset;
    if (freshReports.size > 0) {
      // R01: Atomic Compare-And-Swap update on video_assets.sceneAssets with stale media verification
      const atomicRes = await updateVideoAssetAtomic<{
        staleSceneNums: number[];
      }>({
        assetId: asset.id,
        computeNext: (latestAsset) => {
          const staleSceneNums: number[] = [];
          let anySceneChanged = false;

          const nextSceneAssets: SceneAsset[] = brief.scenes.map((s) => {
            const existing = (latestAsset.sceneAssets ?? []).find(
              (sa) => sa.sceneNumber === s.sceneNumber
            );
            const fresh = freshReports.get(s.sceneNumber);
            if (!fresh) {
              return existing ?? { sceneNumber: s.sceneNumber, status: "idle" };
            }
            // Reject stale save if clip was swapped/deleted during Vision inspection
            if (!existing || existing.videoUrl !== fresh.videoUrl) {
              staleSceneNums.push(s.sceneNumber);
              return existing ?? { sceneNumber: s.sceneNumber, status: "idle" };
            }
            // Keep previous valid report intact if the new Vision attempt was unavailable
            if (
              fresh.report.status === "unavailable" &&
              existing.motionQa &&
              existing.motionQa.status === "complete" &&
              !isMotionQaStale(existing.motionQa, existing.videoUrl).clipStale
            ) {
              return existing;
            }
            anySceneChanged = true;
            return {
              ...existing,
              motionQa: fresh.report,
            };
          });

          if (!anySceneChanged) {
            return { skip: true, result: { staleSceneNums } };
          }
          return {
            nextSceneAssets,
            result: { staleSceneNums },
          };
        },
      });

      if (atomicRes.videoAsset) {
        finalAsset = atomicRes.videoAsset;
      }

      // Mark any mid-flight swapped clips as explicitly stale in the response payload too (R01)
      for (const staleNum of atomicRes.result?.staleSceneNums ?? []) {
        staleScenes.push(staleNum);
        const prevReport = results[staleNum];
        if (prevReport) {
          results[staleNum] = {
            ...prevReport,
            status: "stale",
            stale: true,
            staleReasonVi:
              "Clip nguồn đã bị thay đổi trong lúc AI Vision phân tích — kết quả cũ đã bị bỏ qua.",
          };
        }
      }
    }

    return NextResponse.json({
      videoAsset: finalAsset,
      results,
      staleScenes,
      budgetUsedMs: Date.now() - startedAt,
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
        : "Kiểm tra chuyển động clip nguồn thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
