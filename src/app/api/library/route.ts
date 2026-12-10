import { NextResponse } from "next/server";
import { desc } from "drizzle-orm";
import { getDb } from "@/db";
import { products, socialPosts, videoAssets, videoBriefs } from "@/db/schema";

export async function GET() {
  try {
    const db = getDb();
    const [allProducts, allBriefs, allAssets, allPosts] = await Promise.all([
      db.select().from(products).orderBy(desc(products.createdAt)),
      db.select().from(videoBriefs).orderBy(desc(videoBriefs.createdAt)),
      db.select().from(videoAssets),
      db.select().from(socialPosts).orderBy(desc(socialPosts.createdAt)),
    ]);

    const assetsByBrief = new Map(allAssets.map((a) => [a.briefId, a]));

    const items = allProducts.map((p) => {
      const pBriefs = allBriefs.filter((b) => b.productId === p.id);
      const latestBrief = pBriefs[0] ?? null;
      const latestAsset = latestBrief
        ? assetsByBrief.get(latestBrief.id) ?? null
        : null;
      const latestPost = allPosts.find((sp) => sp.productId === p.id) ?? null;

      const readySceneVideos = (latestAsset?.sceneAssets ?? []).filter(
        (s) => s.status === "done" && s.videoUrl
      );
      const masterUrl = latestAsset?.masterTryOnImageUrl || null;
      const extraTryOnHistoryCount = (latestAsset?.tryOnHistory ?? []).filter(
        (h) => h.imageUrl && h.imageUrl !== masterUrl
      ).length;
      const rawCleanupCount = latestAsset?.finalMp4Url
        ? readySceneVideos.length + extraTryOnHistoryCount
        : 0;

      return {
        productId: p.id,
        productName: p.name,
        category: p.category,
        price: p.price,
        thumbnailUrl: latestAsset?.masterTryOnImageUrl || p.imageUrls[0] || null,
        briefId: latestBrief?.id ?? null,
        aestheticStyle: latestBrief?.aestheticStyle ?? null,
        finalMp4Url: latestAsset?.finalMp4Url ?? null,
        voiceoverAudioUrl: latestAsset?.voiceoverAudioUrl ?? null,
        readySceneCount: readySceneVideos.length,
        rawCleanupCount,
        sceneVideoUrls: readySceneVideos.map((s) => ({
          sceneNumber: s.sceneNumber,
          videoUrl: s.videoUrl!,
        })),
        socialPost: latestPost,
        createdAt: p.createdAt,
      };
    });

    return NextResponse.json({ items });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Không thể tải Thư viện xuất bản.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

