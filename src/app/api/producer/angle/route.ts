import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { kocProfiles, products, videoAssets, videoBriefs } from "@/db/schema";
import {
  evaluateTryOnFidelity,
  generateSceneAngleImage,
} from "@/lib/ai/video-producer";
import { formatFriendlyAiError } from "@/lib/ai/clients";
import { isLookbookCampaign } from "@/lib/lookbook-blueprints";
import { checkWardrobeCropReady } from "@/lib/wardrobe-crop";
import { deleteMediaUrl } from "@/lib/storage";
import {
  DEFAULT_MAKEUP_PRESETS,
  KOC_HAIR_PRESETS,
  filterCleanMakeupPresets,
  resolveKocFaceRef,
  type SceneAsset,
} from "@/types/agent";

export const maxDuration = 60;

function parseDataUrlBase64(
  dataUrl?: string | null
): { mimeType: string; data: string } | null {
  if (typeof dataUrl !== "string" || dataUrl.length > 2_000_000) return null;
  const m = dataUrl.match(/^data:(image\/jpeg);base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!m) return null;
  return { mimeType: m[1], data: m[2] };
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      action?: "generate" | "qa";
      briefId?: number;
      sceneNumber?: number;
      manualImageUrl?: string;
      /** Pre-cropped EXIF-normalized outfit image for Lookbook per-Look QA */
      croppedOutfitDataUrl?: string | null;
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

    const isLookbook = isLookbookCampaign(product);

    let [asset] = await db
      .select()
      .from(videoAssets)
      .where(eq(videoAssets.briefId, body.briefId))
      .limit(1);

    const scene = brief.scenes.find((s) => s.sceneNumber === body.sceneNumber);
    if (!scene) {
      return NextResponse.json(
        { error: "Không tìm thấy cảnh yêu cầu." },
        { status: 404 }
      );
    }

    const isIntro = isLookbook && scene.sceneRole === "intro_bundle";
    const lookScenes = brief.scenes.filter((entry) => entry.sceneRole !== "intro_bundle");
    const lookIndex = lookScenes.findIndex((entry) => entry.sceneNumber === scene.sceneNumber);
    const needsReference = body.action === "qa" || !body.manualImageUrl;
    let overrideProductImage: ReturnType<typeof parseDataUrlBase64> = null;
    let productImageUrl: string | undefined = product?.imageUrls[0];
    let productionAnalysis = product?.analysis;
    let stylingItems = product?.stylingItems ?? [];

    if (isLookbook && needsReference) {
      if (isIntro) {
        if (body.action !== "qa") {
          return NextResponse.json({ error: "Hãy tạo Intro trong Flow rồi tải ảnh lên." }, { status: 400 });
        }
        // For Intro QA, compare strictly against Look 1 Room Anchor (if available) or fixed room background
        const look1AnchorForIntro = asset?.sceneAssets.find(
          (entry) => entry.sceneNumber === lookScenes[0]?.sceneNumber
        )?.angleImageUrl;
        productImageUrl = look1AnchorForIntro || brief.backgroundImageUrl || undefined;
        if (!productImageUrl || !productionAnalysis) {
          return NextResponse.json(
            { error: "Thiếu ảnh Bối cảnh hoặc Look 1 Anchor để chấm QA cho Intro." },
            { status: 400 }
          );
        }
        stylingItems = [];
      } else {
        const assignedItem = typeof scene.assignedWardrobeItemId === "number"
          ? stylingItems.find((item) => item.wardrobeItemId === scene.assignedWardrobeItemId)
          : stylingItems[lookIndex];
        if (!assignedItem || !productionAnalysis) {
          return NextResponse.json({ error: "Không tìm thấy set đồ của cảnh này." }, { status: 400 });
        }
        const crop = checkWardrobeCropReady(assignedItem, stylingItems);
        productImageUrl = assignedItem.sourceImageUrl || assignedItem.imageUrl || undefined;
        overrideProductImage = crop.isCollage ? parseDataUrlBase64(body.croppedOutfitDataUrl) : null;
        if (!crop.ready || !productImageUrl || (crop.isCollage && !overrideProductImage)) {
          return NextResponse.json({
            error: crop.reasonVi || "Cảnh này cần ảnh riêng hoặc ảnh cắt đã duyệt của đúng set.",
          }, { status: 400 });
        }
        productionAnalysis = {
          ...productionAnalysis,
          patternAndDesignLock: [assignedItem.englishVisualLock],
          englishProductLockPrompt: assignedItem.englishVisualLock,
        };
        stylingItems = [];
      }
    }

    // Action QA: Run Vision QA + Full Fixed Prompt on an existing scene/Look image
    if (body.action === "qa") {
      const targetAngleUrl =
        body.manualImageUrl ||
        asset?.sceneAssets.find((sa) => sa.sceneNumber === body.sceneNumber)
          ?.angleImageUrl ||
        null;
      if (!asset || !targetAngleUrl) {
        return NextResponse.json(
          { error: `Cảnh SC-0${body.sceneNumber} chưa có ảnh để kiểm tra QA.` },
          { status: 400 }
        );
      }
      const [koc] = await db.select().from(kocProfiles).limit(1);
      if (!product || !productionAnalysis || !koc) {
        return NextResponse.json(
          { error: "Thiếu dữ liệu sản phẩm hoặc hồ sơ KOC." },
          { status: 400 }
        );
      }

      const rawMakeups = filterCleanMakeupPresets(koc.makeupPresets);
      const availableMakeups = rawMakeups.some((m) => m.id === "bare_face")
        ? rawMakeups
        : [DEFAULT_MAKEUP_PRESETS[0], ...rawMakeups];
      const effMakeupId =
        scene.makeupPresetId ||
        (isIntro ? "bare_face" : brief.makeupPresetId) ||
        "daily_clean";
      const effHairId =
        scene.hairPresetId || brief.hairPresetId || "straight_wispy";
      const resolvedMakeup =
        availableMakeups.find((m) => m.id === effMakeupId) ??
        availableMakeups.find((m) => m.id === "daily_clean") ??
        availableMakeups[0] ??
        null;
      const resolvedHair =
        KOC_HAIR_PRESETS.find((h) => h.id === effHairId) ??
        KOC_HAIR_PRESETS[0] ??
        null;

      const resolvedFaceRef = resolveKocFaceRef({
        kocFaceUrl: koc.faceImageUrl,
        makeupPreset: resolvedMakeup,
      });

      const qaReport = await evaluateTryOnFidelity({
        tryOnImageUrl: targetAngleUrl,
        kocFaceUrl: isIntro ? koc.faceImageUrl : (resolvedFaceRef.url || koc.faceImageUrl),
        faceRefHasMakeup: isIntro ? false : resolvedFaceRef.isMakeupRef,
        isIntroBundle: isIntro,
        backgroundLabel: brief.backgroundLabel,
        productImageUrls: isLookbook && productImageUrl ? [productImageUrl] : product.imageUrls,
        productAnalysis: productionAnalysis,
        productCategory: product.category,
        stylingItems,
        makeupPreset: resolvedMakeup,
        hairPreset: resolvedHair,
        overrideProductImage,
      });

      // Persist per-scene QA report into video_assets.sceneAssets JSONB
      const updatedScenes: SceneAsset[] = brief.scenes.map((s) => {
        const existing = asset.sceneAssets.find(
          (sa) => sa.sceneNumber === s.sceneNumber
        );
        if (s.sceneNumber !== body.sceneNumber) {
          return existing ?? { sceneNumber: s.sceneNumber, status: "idle" };
        }
        return {
          ...(existing ?? { sceneNumber: s.sceneNumber, status: "image_ready" }),
          qaReport,
        };
      });

      const [updatedAsset] = await db
        .update(videoAssets)
        .set({ sceneAssets: updatedScenes, updatedAt: new Date() })
        .where(eq(videoAssets.id, asset.id))
        .returning();

      // Auto-sync QA fullFixedPrompt back into video_briefs.scenes[i].imagePrompt
      // Only for Legacy Review scenes; Lookbook scenes compose the full 4-ref prompt
      // dynamically from scene + assignedItem + qaReport so we never clobber scene.imagePrompt.
      let updatedBrief = null;
      const fixedPrompt = qaReport.fullFixedPrompt?.trim();
      if (fixedPrompt && !isLookbook) {
        const updatedBriefScenes = brief.scenes.map((s) =>
          s.sceneNumber === body.sceneNumber
            ? { ...s, imagePrompt: fixedPrompt }
            : s
        );
        const [savedBrief] = await db
          .update(videoBriefs)
          .set({ scenes: updatedBriefScenes })
          .where(eq(videoBriefs.id, brief.id))
          .returning();
        updatedBrief = savedBrief ?? null;
      }

      return NextResponse.json({
        sceneNumber: body.sceneNumber,
        qaReport,
        videoAsset: updatedAsset,
        ...(updatedBrief ? { brief: updatedBrief } : {}),
      });
    }

    let angleImageUrl = body.manualImageUrl || null;

    if (!angleImageUrl) {
      const roomAnchorUrl = asset?.sceneAssets.find(
        (entry) => entry.sceneNumber === lookScenes[0]?.sceneNumber
      )?.angleImageUrl;
      const referenceUrl = isLookbook
        ? lookIndex === 0 ? brief.backgroundImageUrl : roomAnchorUrl
        : asset?.masterTryOnImageUrl;
      if (!referenceUrl) {
        return NextResponse.json(
          {
            error: isLookbook
              ? lookIndex === 0 ? "Hãy chọn hoặc tải lên ảnh bối cảnh (Background) trước khi tạo Look 1." : "Hãy tạo hoặc tải ảnh Look 1 trước."
              : "Hãy tạo và duyệt Ảnh Master Try-on (Bước 2) trước khi tạo các góc quay.",
          },
          { status: 400 }
        );
      }
      const [koc] = await db.select().from(kocProfiles).limit(1);

      if (!product || !productionAnalysis || !koc) {
        return NextResponse.json(
          { error: "Thiếu dữ liệu sản phẩm hoặc hồ sơ KOC." },
          { status: 400 }
        );
      }

      if (!productImageUrl) {
        return NextResponse.json({ error: "Không tìm thấy ảnh tham chiếu của sản phẩm." }, { status: 400 });
      }
      const existingSceneAsset = asset?.sceneAssets.find(
        (entry) => entry.sceneNumber === body.sceneNumber
      );
      const preferHighQuality = Boolean(
        existingSceneAsset?.qaReport && !existingSceneAsset.qaReport.passed
      );

      const rawMakeups = filterCleanMakeupPresets(koc.makeupPresets);
      const availableMakeups = rawMakeups.some((m) => m.id === "bare_face")
        ? rawMakeups
        : [DEFAULT_MAKEUP_PRESETS[0], ...rawMakeups];
      const effMakeupId =
        scene.makeupPresetId ||
        (isIntro ? "bare_face" : brief.makeupPresetId) ||
        "daily_clean";
      const effHairId =
        scene.hairPresetId || brief.hairPresetId || "straight_wispy";
      const resolvedMakeup =
        availableMakeups.find((m) => m.id === effMakeupId) ??
        availableMakeups.find((m) => m.id === "daily_clean") ??
        availableMakeups[0] ??
        null;
      const resolvedHair =
        KOC_HAIR_PRESETS.find((h) => h.id === effHairId) ??
        KOC_HAIR_PRESETS[0] ??
        null;

      const resolvedFaceRef = resolveKocFaceRef({
        kocFaceUrl: koc.faceImageUrl,
        makeupPreset: resolvedMakeup,
      });

      angleImageUrl = await generateSceneAngleImage({
        masterTryOnUrl: referenceUrl,
        kocFaceUrl: resolvedFaceRef.url || koc.faceImageUrl,
        faceRefHasMakeup: resolvedFaceRef.isMakeupRef,
        kocExtraImageUrls: isLookbook ? [] : koc.extraImageUrls,
        lookbookBodyUrl: isLookbook ? koc.fullBodyImageUrl : undefined,
        overrideProductImage,
        productImageUrl,
        characterDna: koc.characterDna,
        productAnalysis: productionAnalysis,
        stylingItems,
        scenario: brief.scenario,
        backgroundImageUrl: isLookbook ? null : brief.backgroundImageUrl,
        backgroundLabel: brief.backgroundLabel,
        makeupPreset: resolvedMakeup,
        hairPreset: resolvedHair,
        scene,
        previousQaReport: existingSceneAsset?.qaReport ?? null,
        preferHighQuality,
      });
    }

    if (!asset) {
      await db.insert(videoAssets).values({ briefId: brief.id })
        .onConflictDoNothing({ target: videoAssets.briefId });
      [asset] = await db.select().from(videoAssets).where(eq(videoAssets.briefId, brief.id)).limit(1);
    }

    const previousAngleUrl =
      asset.sceneAssets.find((sa) => sa.sceneNumber === body.sceneNumber)
        ?.angleImageUrl ?? null;

    const updatedScenes: SceneAsset[] = brief.scenes.map((s) => {
      const existing = asset.sceneAssets.find(
        (sa) => sa.sceneNumber === s.sceneNumber
      );
      if (s.sceneNumber !== body.sceneNumber) {
        return existing ?? { sceneNumber: s.sceneNumber, status: "idle" };
      }
      return {
        ...(existing ?? { sceneNumber: s.sceneNumber }),
        angleImageUrl,
        qaReport: null, // Reset stale QA when new image is uploaded
        status: existing?.videoUrl ? "done" : "image_ready",
        errorMessage: null,
      };
    });

    // In Lookbook mode, the first uploaded Look (Look 1) becomes the Room Anchor (`masterTryOnImageUrl`)
    const isLook1Scene =
      isLookbook &&
      scene.sceneRole !== "intro_bundle" &&
      brief.scenes.find((s) => s.sceneRole !== "intro_bundle")?.sceneNumber ===
        body.sceneNumber;

    const nextMasterUrl =
      isLook1Scene
        ? angleImageUrl
        : asset.masterTryOnImageUrl;

    const [updated] = await db
      .update(videoAssets)
      .set({
        sceneAssets: updatedScenes,
        masterTryOnImageUrl: nextMasterUrl,
        updatedAt: new Date(),
      })
      .where(eq(videoAssets.id, asset.id))
      .returning();

    if (
      previousAngleUrl &&
      previousAngleUrl !== angleImageUrl &&
      previousAngleUrl !== nextMasterUrl
    ) {
      await deleteMediaUrl(previousAngleUrl).catch(() => {});
    }

    return NextResponse.json({ videoAsset: updated });
  } catch (error) {
    const formatted = formatFriendlyAiError(
      error,
      "Tạo ảnh góc quay thất bại.",
      "image"
    );
    return NextResponse.json(
      { error: formatted.message },
      { status: formatted.status }
    );
  }
}
