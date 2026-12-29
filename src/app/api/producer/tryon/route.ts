import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import {
  kocProfiles,
  products,
  videoAssets,
  videoBriefs,
  type TryOnHistoryItem,
} from "@/db/schema";
import {
  evaluateTryOnFidelity,
  generateMasterTryOnImage,
} from "@/lib/ai/video-producer";
import { formatFriendlyAiError } from "@/lib/ai/clients";
import { extractSceneOpeningMotionContext } from "@/lib/ai/skills/human-realism.skill";
import {
  isDanceScene,
  isDeprecatedTrendPresetId,
} from "@/lib/ai/skills/tiktok-dance-trends.skill";
import { isDecorCampaign } from "@/lib/decor-blueprints";
import { deleteMediaUrl } from "@/lib/storage";
import {
  DEFAULT_MAKEUP_PRESETS,
  DEFAULT_MAKEUP_PRESET_ID,
  KOC_HAIR_PRESETS,
  filterCleanMakeupPresets,
  resolveKocFaceRef,
  type ScenePoseControl,
} from "@/types/agent";

export const maxDuration = 60;

export async function POST(request: Request) {
  let isQaAction = false;
  try {
    const body = (await request.json()) as {
      briefId?: number;
      action?:
        | "generate"
        | "manual"
        | "qa"
        | "select_history"
        | "approve_images"
        | "save_master_pose";
      imageUrl?: string;
      approved?: boolean;
      regenerationNotes?: string;
      masterPoseConfig?: ScenePoseControl | null;
    };
    isQaAction = body.action === "qa";

    if (!body.briefId) {
      return NextResponse.json({ error: "Thiếu briefId." }, { status: 400 });
    }

    const db = getDb();
    const [brief] = await db
      .select()
      .from(videoBriefs)
      .where(eq(videoBriefs.id, body.briefId))
      .limit(1);

    if (!brief) {
      return NextResponse.json({ error: "Không tìm thấy Video Brief." }, { status: 404 });
    }

    const [product] = await db
      .select()
      .from(products)
      .where(eq(products.id, brief.productId))
      .limit(1);

    const [koc] = await db.select().from(kocProfiles).limit(1);

    if (!product || !product.analysis) {
      return NextResponse.json(
        { error: "Thiếu thông tin sản phẩm hoặc dữ liệu phân tích." },
        { status: 400 }
      );
    }

    const isDecor = isDecorCampaign(product);
    if (!koc && !(isDecor && body.action === "approve_images")) {
      return NextResponse.json(
        { error: "Thiếu hồ sơ KOC cố định." },
        { status: 400 }
      );
    }

    const [existingAsset] = await db
      .select()
      .from(videoAssets)
      .where(eq(videoAssets.briefId, brief.id))
      .limit(1);

    if (body.action === "save_master_pose") {
      const nextPose = body.masterPoseConfig ?? null;
      if (existingAsset) {
        const [updated] = await db
          .update(videoAssets)
          .set({
            masterPoseConfig: nextPose,
            updatedAt: new Date(),
          })
          .where(eq(videoAssets.id, existingAsset.id))
          .returning();
        return NextResponse.json({ videoAsset: updated });
      }
      const [created] = await db
        .insert(videoAssets)
        .values({
          briefId: brief.id,
          masterPoseConfig: nextPose,
          sceneAssets: brief.scenes.map((s) => ({
            sceneNumber: s.sceneNumber,
            status: "idle" as const,
          })),
        })
        .returning();
      return NextResponse.json({ videoAsset: created });
    }

    if (body.action === "approve_images") {
      const hasAnySceneImage = Boolean(
        existingAsset?.sceneAssets?.some((sa) => Boolean(sa.angleImageUrl))
      );
      if (!existingAsset?.masterTryOnImageUrl && !hasAnySceneImage) {
        return NextResponse.json(
          { error: "Chưa có ảnh Try-on hoặc ảnh từng Look để phê duyệt." },
          { status: 400 }
        );
      }
      const [updated] = await db
        .update(videoAssets)
        .set({
          imagesApproved: body.approved !== false,
          updatedAt: new Date(),
        })
        .where(eq(videoAssets.id, existingAsset.id))
        .returning();
      return NextResponse.json({ videoAsset: updated });
    }

    if (!koc) {
      return NextResponse.json(
        { error: "Thiếu hồ sơ KOC cố định." },
        { status: 400 }
      );
    }

    if (body.action === "select_history") {
      if (!existingAsset || !body.imageUrl) {
        return NextResponse.json(
          { error: "Không tìm thấy ảnh lịch sử để khôi phục." },
          { status: 400 }
        );
      }
      const [updated] = await db
        .update(videoAssets)
        .set({
          masterTryOnImageUrl: body.imageUrl,
          imagesApproved: false,
          updatedAt: new Date(),
        })
        .where(eq(videoAssets.id, existingAsset.id))
        .returning();
      return NextResponse.json({ videoAsset: updated });
    }

    // Independent QA action (split from image generation to prevent 60s Vercel Hobby timeout)
    if (body.action === "qa") {
      const targetUrl = existingAsset?.masterTryOnImageUrl;
      if (!existingAsset || !targetUrl) {
        return NextResponse.json(
          { error: "Chưa có ảnh Master Try-on để kiểm tra QA." },
          { status: 400 }
        );
      }

      const rawMakeups = filterCleanMakeupPresets(koc.makeupPresets);
      const availableMakeups = rawMakeups.some((m) => m.id === "bare_face")
        ? rawMakeups
        : [DEFAULT_MAKEUP_PRESETS[0], ...rawMakeups];
      const resolvedMakeup =
        availableMakeups.find((m) => m.id === (brief.makeupPresetId || DEFAULT_MAKEUP_PRESET_ID)) ??
        availableMakeups.find((m) => m.id === DEFAULT_MAKEUP_PRESET_ID) ??
        availableMakeups.find((m) => m.id === "korean_cafe") ??
        availableMakeups[0] ??
        null;
      const resolvedHair =
        KOC_HAIR_PRESETS.find((h) => h.id === (brief.hairPresetId || "straight_wispy")) ??
        KOC_HAIR_PRESETS[0] ??
        null;

      const resolvedFaceRef = resolveKocFaceRef({
        kocFaceUrl: koc.faceImageUrl,
        makeupPreset: resolvedMakeup,
      });

      const firstScene = brief.scenes[0];
      const openingCtx = extractSceneOpeningMotionContext(firstScene);
      const isActiveDanceQa = Boolean(
        firstScene &&
          isDanceScene(firstScene) &&
          !isDeprecatedTrendPresetId(firstScene.trendPresetId)
      );
      const qaReport = await evaluateTryOnFidelity({
        tryOnImageUrl: targetUrl,
        kocFaceUrl: resolvedFaceRef.url || koc.faceImageUrl,
        kocFullBodyUrl: koc.fullBodyImageUrl,
        faceRefHasMakeup: resolvedFaceRef.isMakeupRef,
        productImageUrls: product.imageUrls,
        productAnalysis: product.analysis,
        productCategory: product.category,
        stylingItems: product.stylingItems ?? [],
        makeupPreset: resolvedMakeup,
        hairPreset: resolvedHair,
        plannedStartingPose: openingCtx.plannedStartingPose,
        plannedOpeningAction: openingCtx.plannedOpeningAction,
        sceneFraming: openingCtx.sceneFraming || "Full-body 9:16",
        isDanceMode: isActiveDanceQa,
      });

      // Re-verify masterTryOnImageUrl hasn't changed while Vision QA was running
      const [latestAsset] = await db
        .select()
        .from(videoAssets)
        .where(eq(videoAssets.id, existingAsset.id))
        .limit(1);
      if (!latestAsset || latestAsset.masterTryOnImageUrl !== targetUrl) {
        const staleReasonVi =
          "Ảnh Master Try-on đã thay đổi trong lúc AI Vision chấm QA — kết quả cũ đã bị bỏ qua.";
        return NextResponse.json({
          stale: true,
          staleReasonVi,
          qaReport: { ...qaReport, stale: true, staleReasonVi },
          videoAsset: latestAsset ?? existingAsset,
        });
      }

      const updatedHistory: TryOnHistoryItem[] = (
        latestAsset.tryOnHistory ?? []
      ).map((h) =>
        h.imageUrl === targetUrl ? { ...h, qaScore: qaReport.overallScore } : h
      );

      const [updated] = await db
        .update(videoAssets)
        .set({
          qaReport,
          tryOnHistory: updatedHistory,
          updatedAt: new Date(),
        })
        .where(eq(videoAssets.id, latestAsset.id))
        .returning();

      return NextResponse.json({ stale: false, videoAsset: updated });
    }

    let masterTryOnUrl: string;

    if (body.action === "manual") {
      if (!body.imageUrl) {
        return NextResponse.json(
          { error: "Thiếu đường dẫn ảnh Try-on đã upload." },
          { status: 400 }
        );
      }
      masterTryOnUrl = body.imageUrl;
    } else {
      const rawMakeups = filterCleanMakeupPresets(koc.makeupPresets);
      const availableMakeups = rawMakeups.some((m) => m.id === "bare_face")
        ? rawMakeups
        : [DEFAULT_MAKEUP_PRESETS[0], ...rawMakeups];
      const resolvedMakeup =
        availableMakeups.find((m) => m.id === (brief.makeupPresetId || DEFAULT_MAKEUP_PRESET_ID)) ??
        availableMakeups.find((m) => m.id === DEFAULT_MAKEUP_PRESET_ID) ??
        availableMakeups.find((m) => m.id === "korean_cafe") ??
        availableMakeups[0] ??
        null;
      const resolvedHair =
        KOC_HAIR_PRESETS.find((h) => h.id === (brief.hairPresetId || "straight_wispy")) ??
        KOC_HAIR_PRESETS[0] ??
        null;

      const resolvedFaceRef = resolveKocFaceRef({
        kocFaceUrl: koc.faceImageUrl,
        makeupPreset: resolvedMakeup,
      });

      masterTryOnUrl = await generateMasterTryOnImage({
        kocFullBodyUrl: koc.fullBodyImageUrl,
        kocFaceUrl: resolvedFaceRef.url || koc.faceImageUrl,
        faceRefHasMakeup: resolvedFaceRef.isMakeupRef,
        kocExtraImageUrls: koc.extraImageUrls,
        characterDna: koc.characterDna,
        productImageUrls: product.imageUrls,
        productAnalysis: product.analysis,
        productCategory: product.category,
        stylingItems: product.stylingItems ?? [],
        aestheticStyle: brief.aestheticStyle,
        scenario: brief.scenario,
        backgroundImageUrl: brief.backgroundImageUrl,
        backgroundLabel: brief.backgroundLabel,
        makeupPreset: resolvedMakeup,
        hairPreset: resolvedHair,
        previousQaIssues: existingAsset?.qaReport?.issues,
        regenerationNotes: body.regenerationNotes,
        masterPoseConfig: existingAsset?.masterPoseConfig ?? null,
      });
    }

    const prevHistory: TryOnHistoryItem[] = existingAsset?.tryOnHistory ?? [];
    const combinedHistory: TryOnHistoryItem[] = [
      {
        imageUrl: masterTryOnUrl,
        qaScore: null,
        createdAt: new Date().toISOString(),
      },
      ...prevHistory.filter((h) => h.imageUrl !== masterTryOnUrl),
    ];
    const nextHistory = combinedHistory.slice(0, 5);
    const evictedHistory = combinedHistory.slice(5);

    let savedAsset;
    if (existingAsset) {
      const [updated] = await db
        .update(videoAssets)
        .set({
          masterTryOnImageUrl: masterTryOnUrl,
          tryOnHistory: nextHistory,
          qaReport: null,
          imagesApproved: false,
          updatedAt: new Date(),
        })
        .where(eq(videoAssets.id, existingAsset.id))
        .returning();
      savedAsset = updated;
    } else {
      const [created] = await db
        .insert(videoAssets)
        .values({
          briefId: brief.id,
          masterTryOnImageUrl: masterTryOnUrl,
          tryOnHistory: nextHistory,
          qaReport: null,
          sceneAssets: brief.scenes.map((s) => ({
            sceneNumber: s.sceneNumber,
            status: "idle" as const,
          })),
        })
        .returning();
      savedAsset = created;
    }

    // Clean up evicted history images from R2 (excluding any still referenced in sceneAssets)
    if (evictedHistory.length > 0) {
      const activeSceneUrls = new Set(
        (savedAsset.sceneAssets ?? [])
          .map((s) => s.angleImageUrl)
          .filter(Boolean)
      );
      await Promise.allSettled(
        evictedHistory
          .map((h) => h.imageUrl)
          .filter((u) => u && u !== masterTryOnUrl && !activeSceneUrls.has(u))
          .map((u) => deleteMediaUrl(u))
      );
    }

    return NextResponse.json({ videoAsset: savedAsset });
  } catch (error) {
    const formatted = formatFriendlyAiError(
      error,
      isQaAction ? "Chấm điểm AI QA ảnh Try-on thất bại." : "Tạo ảnh Master Try-on thất bại.",
      isQaAction ? "text" : "image"
    );
    return NextResponse.json(
      { error: formatted.message },
      { status: formatted.status }
    );
  }
}
