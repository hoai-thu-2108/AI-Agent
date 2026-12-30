import { NextResponse } from "next/server";
import { desc, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { kocWardrobe, products, videoBriefs, videoAssets } from "@/db/schema";
import { analyzeProductWithVision } from "@/lib/ai/product-analyst";
import { matchStylingWithWardrobe } from "@/lib/wardrobe-match";
import {
  detectMarketplacePlatform,
  type ProductCategory,
  type StylingAccessoryItem,
} from "@/types/agent";

export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const db = getDb();
    const { searchParams } = new URL(request.url);
    const rawLimit = searchParams.get("limit");
    const parsedLimit = rawLimit ? Number.parseInt(rawLimit, 10) : NaN;
    const limitNum =
      Number.isFinite(parsedLimit) && parsedLimit > 0
        ? Math.min(parsedLimit, 200)
        : null;
    const incompleteOnly =
      searchParams.get("incompleteOnly") === "1" ||
      searchParams.get("incompleteOnly") === "true";

    const allProducts = await db
      .select()
      .from(products)
      .orderBy(desc(products.createdAt));

    const totalCount = allProducts.length;
    const allProductIds = allProducts.map((p) => p.id);

    const briefsForProducts =
      allProductIds.length > 0
        ? await db
            .select({
              id: videoBriefs.id,
              productId: videoBriefs.productId,
              status: videoBriefs.status,
              createdAt: videoBriefs.createdAt,
            })
            .from(videoBriefs)
            .where(inArray(videoBriefs.productId, allProductIds))
            .orderBy(desc(videoBriefs.createdAt))
        : [];

    const briefsByProductId = new Map<number, typeof briefsForProducts>();
    for (const b of briefsForProducts) {
      const list = briefsByProductId.get(b.productId);
      if (list) list.push(b);
      else briefsByProductId.set(b.productId, [b]);
    }

    const latestBriefIds = Array.from(briefsByProductId.values())
      .map((list) => list[0]?.id)
      .filter((id): id is number => typeof id === "number");

    const assetsForBriefs =
      latestBriefIds.length > 0
        ? await db
            .select({
              briefId: videoAssets.briefId,
              masterTryOnImageUrl: videoAssets.masterTryOnImageUrl,
              imagesApproved: videoAssets.imagesApproved,
              sceneAssets: videoAssets.sceneAssets,
              finalMp4Url: videoAssets.finalMp4Url,
            })
            .from(videoAssets)
            .where(inArray(videoAssets.briefId, latestBriefIds))
        : [];

    const assetsByBriefId = new Map(assetsForBriefs.map((a) => [a.briefId, a]));

    const allItems = allProducts.map((p) => {
      const productBriefs = briefsByProductId.get(p.id) ?? [];
      const latestBrief = productBriefs[0] ?? null;
      const latestAsset = latestBrief
        ? assetsByBriefId.get(latestBrief.id) ?? null
        : null;
      const sceneAssets = latestAsset?.sceneAssets ?? [];
      const doneSceneVideos = sceneAssets.filter(
        (s) => s.status === "done" && s.videoUrl
      ).length;
      const renderingCount = sceneAssets.filter(
        (s) => s.status === "rendering_video"
      ).length;
      const failedCount = sceneAssets.filter(
        (s) => s.status === "failed"
      ).length;
      const hasFinalMp4 = Boolean(latestAsset?.finalMp4Url);
      const isCompleted = Boolean(p.campaignCompleted) || hasFinalMp4;
      const needsApproval =
        !isCompleted &&
        (!p.specApproved ||
          (latestBrief !== null && latestBrief.status !== "approved") ||
          (latestAsset?.masterTryOnImageUrl ? !latestAsset.imagesApproved : false));

      return {
        ...p,
        briefCount: productBriefs.length,
        briefStatus: latestBrief?.status ?? null,
        hasMasterTryOn: Boolean(latestAsset?.masterTryOnImageUrl),
        imagesApproved: Boolean(latestAsset?.imagesApproved),
        doneSceneVideos,
        renderingCount,
        failedCount,
        needsApproval,
        hasFinalMp4,
      };
    });

    // Global production stats across ALL campaigns in DB (never affected by limit or incompleteOnly)
    const stats = {
      totalCampaigns: totalCount,
      needsApprovalCount: allItems.filter((item) => item.needsApproval).length,
      renderingOrFailedCount: allItems.reduce(
        (acc, item) => acc + item.renderingCount + item.failedCount,
        0
      ),
      completedMp4Count: allItems.filter(
        (item) => Boolean(item.campaignCompleted) || item.hasFinalMp4
      ).length,
      incompleteCount: allItems.filter(
        (item) => !item.campaignCompleted && !item.hasFinalMp4
      ).length,
    };

    const filteredItems = incompleteOnly
      ? allItems.filter((item) => !item.campaignCompleted && !item.hasFinalMp4)
      : allItems;
    const slicedItems = limitNum
      ? filteredItems.slice(0, limitNum)
      : filteredItems;

    return NextResponse.json({
      products: slicedItems,
      totalCount,
      filteredCount: filteredItems.length,
      stats,
      hasMore: slicedItems.length < filteredItems.length,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Không thể tải danh sách sản phẩm.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      name?: string;
      category?: ProductCategory;
      price?: string;
      sourceUrl?: string;
      sourceSpecText?: string;
      specImageUrls?: string[];
      notes?: string;
      imageUrls?: string[];
      autoAnalyze?: boolean;
    };

    if (!body.name?.trim() || !body.imageUrls?.length) {
      return NextResponse.json(
        { error: "Vui lòng nhập tên sản phẩm và upload ít nhất 1 ảnh sản phẩm." },
        { status: 400 }
      );
    }

    const category: ProductCategory =
      body.category === "dress" || body.category === "footwear"
        ? body.category
        : "clothing";

    const platform = detectMarketplacePlatform(body.sourceUrl);
    const cleanSpecImages = Array.isArray(body.specImageUrls)
      ? body.specImageUrls.filter(Boolean).slice(0, 2)
      : [];

    let analysis = null;
    if (body.autoAnalyze !== false) {
      analysis = await analyzeProductWithVision({
        name: body.name.trim(),
        category,
        price: body.price?.trim() || null,
        notes: body.notes?.trim() || null,
        sourceSpecText: body.sourceSpecText?.trim() || null,
        specImageUrls: cleanSpecImages,
        imageUrls: body.imageUrls,
      });
    }

    const initialColor =
      analysis?.availableColors?.[0] || analysis?.colorPalette?.[0] || null;
    const rawInitialStyling: StylingAccessoryItem[] = (
      analysis?.recommendedStyling ?? []
    ).map((item, idx) => ({
      id: `style-${Date.now()}-${idx}`,
      slot: item.slot,
      name: item.name,
      englishVisualLock: item.englishVisualLock,
      searchKeyword: item.searchKeyword,
      platform,
      affiliateUrl: null,
      imageUrl: null,
      priceNote: null,
    }));

    const db = getDb();
    const wardrobeItems = await db.select().from(kocWardrobe).catch(() => []);
    const initialStyling = matchStylingWithWardrobe(
      rawInitialStyling,
      wardrobeItems,
      platform
    );

    const [created] = await db
      .insert(products)
      .values({
        name: body.name.trim(),
        category,
        price: body.price?.trim() || null,
        sourceUrl: body.sourceUrl?.trim() || null,
        platform,
        sourceSpecText: body.sourceSpecText?.trim() || null,
        specImageUrls: cleanSpecImages,
        selectedColor: initialColor,
        stylingItems: initialStyling,
        notes: body.notes?.trim() || null,
        imageUrls: body.imageUrls,
        analysis,
      })
      .returning();

    return NextResponse.json({ product: created }, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Không thể tạo sản phẩm mới.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

