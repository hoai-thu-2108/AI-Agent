import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { kocProfiles, products, videoAssets, videoBriefs } from "@/db/schema";
import { buildFullVeoScenePrompt } from "@/lib/ai/veo-prompt-builder";
import {
  pollVeo3Operation,
  startVeo3SceneRender,
} from "@/lib/ai/video-producer";
import { formatFriendlyAiError } from "@/lib/ai/clients";
import {
  OptimisticLockConflictError,
  updateVideoAssetAtomic,
} from "@/lib/db/optimistic-jsonb";
import { deleteMediaUrl } from "@/lib/storage";
import { getKocDefaultNailPresetId, type SceneAsset } from "@/types/agent";
import {
  isDanceScene,
  isDeprecatedTrendPresetId,
} from "@/lib/ai/skills/tiktok-dance-trends.skill";

export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      briefId?: number;
      sceneNumber?: number;
      action?: "start" | "upload_pro" | "delete_video";
      videoUrl?: string;
      overrideHandsFreeBlock?: boolean;
    };

    if (!body.briefId || !body.sceneNumber) {
      return NextResponse.json(
        { error: "Thiếu briefId hoặc sceneNumber." },
        { status: 400 }
      );
    }

    const db = getDb();
    const [brief] = await db
      .select()
      .from(videoBriefs)
      .where(eq(videoBriefs.id, body.briefId))
      .limit(1);
    const [asset] = await db
      .select()
      .from(videoAssets)
      .where(eq(videoAssets.briefId, body.briefId))
      .limit(1);

    if (!brief || !asset) {
      return NextResponse.json(
        { error: "Không tìm thấy Video Brief hoặc Asset." },
        { status: 404 }
      );
    }

    const scene = brief.scenes.find((s) => s.sceneNumber === body.sceneNumber);
    if (!scene) {
      return NextResponse.json({ error: "Không tìm thấy cảnh." }, { status: 404 });
    }

    const currentSceneAsset = asset.sceneAssets.find(
      (sa) => sa.sceneNumber === body.sceneNumber
    );

    const updateScene = async (
      patchOrFn:
        | Partial<SceneAsset>
        | ((existing: SceneAsset | undefined) => Partial<SceneAsset>)
    ) => {
      const atomic = await updateVideoAssetAtomic<SceneAsset | undefined>({
        assetId: asset.id,
        computeNext: (latestAsset) => {
          const baseSceneAssets = latestAsset.sceneAssets ?? [];
          const prevExisting = baseSceneAssets.find(
            (sa) => sa.sceneNumber === body.sceneNumber
          );
          const patch =
            typeof patchOrFn === "function" ? patchOrFn(prevExisting) : patchOrFn;

          const nextScenes: SceneAsset[] = brief.scenes.map((s) => {
            const existing = baseSceneAssets.find(
              (sa) => sa.sceneNumber === s.sceneNumber
            );
            if (s.sceneNumber !== body.sceneNumber) {
              return existing ?? { sceneNumber: s.sceneNumber, status: "idle" };
            }
            return {
              ...(existing ?? { sceneNumber: s.sceneNumber, status: "idle" }),
              ...patch,
            };
          });

          return {
            nextSceneAssets: nextScenes,
            result: prevExisting,
          };
        },
      });
      return {
        videoAsset: atomic.videoAsset ?? asset,
        previousSceneAsset: atomic.result,
      };
    };

    if (body.action === "delete_video") {
      const { videoAsset: updated, previousSceneAsset } = await updateScene(
        (existing) => ({
          videoUrl: null,
          veoOperationName: null,
          mode: null,
          motionQa: null,
          status: existing?.angleImageUrl ? "image_ready" : "idle",
          errorMessage: null,
        })
      );
      if (previousSceneAsset?.videoUrl) {
        await deleteMediaUrl(previousSceneAsset.videoUrl).catch(() => {});
      }
      return NextResponse.json({ videoAsset: updated });
    }

    if (body.action === "upload_pro") {
      if (!body.videoUrl) {
        return NextResponse.json(
          { error: "Thiếu đường dẫn video upload từ Google Pro." },
          { status: 400 }
        );
      }
      const { videoAsset: updated, previousSceneAsset } = await updateScene(
        (existing) => {
          const prevUrl = existing?.videoUrl;
          return {
            videoUrl: body.videoUrl,
            mode: "manual_pro",
            motionQa:
              prevUrl && prevUrl === body.videoUrl
                ? existing?.motionQa ?? null
                : null,
            status: "done",
            errorMessage: null,
          };
        }
      );
      const oldVideoUrl = previousSceneAsset?.videoUrl;
      if (oldVideoUrl && oldVideoUrl !== body.videoUrl) {
        await deleteMediaUrl(oldVideoUrl).catch(() => {});
      }
      return NextResponse.json({ videoAsset: updated });
    }

    // Default: action === "start" (Auto Veo 3 API) — Enforce Image Approval Gate
    if (!asset.imagesApproved) {
      return NextResponse.json(
        {
          error:
            "Chưa duyệt bộ ảnh Try-on! Hãy vào Bước 03 (Image Studio) kiểm tra họa tiết/KOC và bấm 'Duyệt Bộ Ảnh' trước khi render Veo 3 để tránh tốn quota.",
        },
        { status: 400 }
      );
    }

    // Dance Mode Isolation: block default render if QA flagged bag/handheld prop on an active dance scene
    if (
      isDanceScene(scene) &&
      !isDeprecatedTrendPresetId(scene.trendPresetId) &&
      !body.overrideHandsFreeBlock &&
      currentSceneAsset?.qaReport?.motionReadiness?.checks?.handsFreeForDance?.status === "fail"
    ) {
      return NextResponse.json(
        {
          error:
            `Cảnh SC-0${body.sceneNumber} đang bật TikTok Dance nhưng ảnh Bước 3 bị QA phát hiện vẫn còn túi xách/đạo cụ cầm tay (handsFreeForDance = fail). Hãy sửa/tạo lại ảnh Bước 3 không túi trước khi render!`,
          blockedByHandsFreeQa: true,
        },
        { status: 422 }
      );
    }

    const sourceImageUrl =
      currentSceneAsset?.angleImageUrl || asset.masterTryOnImageUrl;

    if (!sourceImageUrl) {
      return NextResponse.json(
        {
          error:
            "Cần có ảnh góc quay (hoặc ảnh Master Try-on) trước khi render video Veo 3.",
        },
        { status: 400 }
      );
    }

    const [[product], [koc]] = await Promise.all([
      db
        .select()
        .from(products)
        .where(eq(products.id, brief.productId))
        .limit(1),
      db.select().from(kocProfiles).limit(1),
    ]);

    const lookbookCfg = product?.analysis?.lookbookConfig ?? null;
    const compiledVeoPrompt = product
      ? buildFullVeoScenePrompt({
          scene,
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
            lookbookCfg?.nailPresetId ||
            getKocDefaultNailPresetId(
              koc?.makeupPresets,
              koc?.defaultNailPresetId
            ),
          actingMode: scene.actingMode || lookbookCfg?.actingMode || undefined,
          scenario: brief.scenario,
          backgroundLabel: brief.backgroundLabel,
          backgroundImageUrl: brief.backgroundImageUrl,
          aestheticStyle: brief.aestheticStyle,
          deliveryMode: brief.deliveryMode,
          briefAsmrPreset: brief.asmrPreset,
          inputMode: "first_frame",
          hasAngleImage: Boolean(currentSceneAsset?.angleImageUrl),
        })
      : scene.veoVideoPrompt;

    const { operationName } = await startVeo3SceneRender({
      sourceImageUrl,
      veoVideoPrompt: compiledVeoPrompt,
    });

    const { videoAsset: updated } = await updateScene({
      veoOperationName: operationName,
      mode: "api",
      status: "rendering_video",
      errorMessage: null,
    });

    return NextResponse.json({ videoAsset: updated, operationName });
  } catch (error) {
    if (error instanceof OptimisticLockConflictError) {
      return NextResponse.json(
        { error: error.message, conflict: true },
        { status: 409 }
      );
    }
    const formatted = formatFriendlyAiError(
      error,
      "Khởi chạy Veo 3 thất bại.",
      "video"
    );
    return NextResponse.json(
      { error: formatted.message },
      { status: formatted.status }
    );
  }
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const briefId = Number(searchParams.get("briefId"));
    const sceneNumber = Number(searchParams.get("sceneNumber"));

    if (!Number.isInteger(briefId) || !Number.isInteger(sceneNumber)) {
      return NextResponse.json(
        { error: "Thiếu briefId hoặc sceneNumber." },
        { status: 400 }
      );
    }

    const db = getDb();
    const [asset] = await db
      .select()
      .from(videoAssets)
      .where(eq(videoAssets.briefId, briefId))
      .limit(1);

    if (!asset) {
      return NextResponse.json({ error: "Không tìm thấy video asset." }, { status: 404 });
    }

    const sceneAsset = asset.sceneAssets.find(
      (s) => s.sceneNumber === sceneNumber
    );
    if (!sceneAsset?.veoOperationName) {
      return NextResponse.json({ done: false, videoAsset: asset });
    }

    const poll = await pollVeo3Operation(sceneAsset.veoOperationName);
    if (!poll.done) {
      return NextResponse.json({ done: false, videoAsset: asset });
    }

    const atomicPoll = await updateVideoAssetAtomic<{
      previousVideoUrl: string | null;
    }>({
      assetId: asset.id,
      computeNext: (latestAsset) => {
        const baseScenes = latestAsset.sceneAssets ?? [];
        const current = baseScenes.find((s) => s.sceneNumber === sceneNumber);
        if (!current || current.veoOperationName !== sceneAsset.veoOperationName) {
          return { skip: true, result: { previousVideoUrl: null } };
        }
        const nextScenes: SceneAsset[] = baseScenes.map((s) => {
          if (s.sceneNumber !== sceneNumber) return s;
          if (poll.error) {
            return {
              ...s,
              status: "failed",
              errorMessage: poll.error,
            };
          }
          return {
            ...s,
            status: "done",
            videoUrl: poll.videoUrl ?? null,
            motionQa: null,
            errorMessage: null,
          };
        });
        return {
          nextSceneAssets: nextScenes,
          result: { previousVideoUrl: current.videoUrl ?? null },
        };
      },
    });

    const updated = atomicPoll.videoAsset ?? asset;
    const prevUrl = atomicPoll.result?.previousVideoUrl ?? null;

    if (!atomicPoll.skipped && !poll.error && poll.videoUrl && prevUrl && prevUrl !== poll.videoUrl) {
      await deleteMediaUrl(prevUrl).catch(() => {});
    }

    return NextResponse.json({
      done: true,
      videoUrl: poll.videoUrl,
      error: poll.error,
      videoAsset: updated,
    });
  } catch (error) {
    if (error instanceof OptimisticLockConflictError) {
      return NextResponse.json(
        { error: error.message, conflict: true },
        { status: 409 }
      );
    }
    const message =
      error instanceof Error ? error.message : "Kiểm tra tiến độ Veo 3 thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

