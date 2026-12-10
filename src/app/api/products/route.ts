import { NextResponse } from "next/server";
import { desc } from "drizzle-orm";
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

export async function GET() {
  try {
    const db = getDb();
    const allProducts = await db
      .select()
      .from(products)
      .orderBy(desc(products.createdAt));

    const allBriefs = await db
      .select()
      .from(videoBriefs)
      .orderBy(desc(videoBriefs.createdAt));

    const allAssets = await db.select().from(videoAssets);

    const assetsByBriefId = new Map(allAssets.map((a) => [a.briefId, a]));

    const items = allProducts.map((p) => {
      const productBriefs = allBriefs.filter((b) => b.productId === p.id);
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
      const needsApproval =
        !p.specApproved ||
        (latestBrief !== null && latestBrief.status !== "approved") ||
        (latestAsset?.masterTryOnImageUrl ? !latestAsset.imagesApproved : false);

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
        hasFinalMp4: Boolean(latestAsset?.finalMp4Url),
      };
    });

    return NextResponse.json({ products: items });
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

