import { NextResponse } from "next/server";
import { desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { products, videoAssets, videoBriefs } from "@/db/schema";
import { deleteMediaUrl, getStorageUsage } from "@/lib/storage";

const R2_SUGGEST_CLEANUP_BYTES = 7.5 * 1024 * 1024 * 1024; // 7.5 GB

export interface CleanupCandidateItem {
  productId: number;
  productName: string;
  briefId: number;
  finalMp4Url: string;
  rawSceneVideoCount: number;
  tryOnHistoryCount: number;
  totalRawFileCount: number;
  updatedAt: string;
}

function getRawFilesForAsset(asset: typeof videoAssets.$inferSelect) {
  const rawSceneUrls = (asset.sceneAssets ?? [])
    .map((s) => s.videoUrl)
    .filter((u): u is string => Boolean(u));

  const masterUrl = asset.masterTryOnImageUrl || null;
  const rawHistoryUrls = (asset.tryOnHistory ?? [])
    .map((h) => h.imageUrl)
    .filter((u): u is string => Boolean(u) && u !== masterUrl);

  return { rawSceneUrls, rawHistoryUrls };
}

export async function GET() {
  try {
    const db = getDb();
    const [usage, allProducts, allBriefs, allAssets] = await Promise.all([
      getStorageUsage(),
      db.select().from(products).orderBy(desc(products.createdAt)),
      db.select().from(videoBriefs),
      db.select().from(videoAssets),
    ]);

    const productMap = new Map(allProducts.map((p) => [p.id, p]));
    const briefMap = new Map(allBriefs.map((b) => [b.id, b]));

    const candidates: CleanupCandidateItem[] = [];
    for (const asset of allAssets) {
      if (!asset.finalMp4Url) continue;
      const { rawSceneUrls, rawHistoryUrls } = getRawFilesForAsset(asset);
      const totalRawFileCount = rawSceneUrls.length + rawHistoryUrls.length;
      if (totalRawFileCount === 0) continue;

      const brief = briefMap.get(asset.briefId);
      const product = brief ? productMap.get(brief.productId) : null;
      if (!brief || !product) continue;

      candidates.push({
        productId: product.id,
        productName: product.name,
        briefId: brief.id,
        finalMp4Url: asset.finalMp4Url,
        rawSceneVideoCount: rawSceneUrls.length,
        tryOnHistoryCount: rawHistoryUrls.length,
        totalRawFileCount,
        updatedAt: asset.updatedAt.toISOString(),
      });
    }

    candidates.sort((a, b) => b.totalRawFileCount - a.totalRawFileCount);

    const shouldSuggestCleanup =
      usage.provider === "r2" && usage.usedBytes >= R2_SUGGEST_CLEANUP_BYTES;

    return NextResponse.json({
      usage,
      shouldSuggestCleanup,
      suggestThresholdBytes: R2_SUGGEST_CLEANUP_BYTES,
      candidates,
      totalRawFiles: candidates.reduce((s, c) => s + c.totalRawFileCount, 0),
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Không thể quét danh sách file thô trên R2.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      briefIds?: number[];
    };

    const db = getDb();
    const requestedIds = Array.isArray(body.briefIds)
      ? body.briefIds.filter((id): id is number => Number.isInteger(id) && id > 0)
      : [];

    const targetAssets = requestedIds.length
      ? await db
          .select()
          .from(videoAssets)
          .where(inArray(videoAssets.briefId, requestedIds))
      : await db.select().from(videoAssets);

    const urlsToDelete = new Set<string>();
    let cleanedBriefCount = 0;

    for (const asset of targetAssets) {
      // Safety guard: ONLY clean raw files when finalMp4Url already exists
      if (!asset.finalMp4Url) continue;

      const { rawSceneUrls, rawHistoryUrls } = getRawFilesForAsset(asset);
      if (rawSceneUrls.length === 0 && rawHistoryUrls.length === 0) continue;

      for (const u of rawSceneUrls) urlsToDelete.add(u);
      for (const u of rawHistoryUrls) urlsToDelete.add(u);

      const cleanedScenes = (asset.sceneAssets ?? []).map((s) => {
        if (!s.videoUrl) return s;
        return {
          ...s,
          videoUrl: null,
          veoOperationName: null,
          status: s.angleImageUrl ? ("image_ready" as const) : ("idle" as const),
        };
      });

      const masterUrl = asset.masterTryOnImageUrl || null;
      const preservedHistory = masterUrl
        ? (asset.tryOnHistory ?? []).filter((h) => h.imageUrl === masterUrl)
        : [];

      await db
        .update(videoAssets)
        .set({
          sceneAssets: cleanedScenes,
          tryOnHistory: preservedHistory,
          updatedAt: new Date(),
        })
        .where(eq(videoAssets.id, asset.id));

      cleanedBriefCount += 1;
    }

    if (urlsToDelete.size > 0) {
      await Promise.allSettled([...urlsToDelete].map((u) => deleteMediaUrl(u)));
    }

    const usage = await getStorageUsage();

    return NextResponse.json({
      ok: true,
      cleanedBriefCount,
      deletedFileCount: urlsToDelete.size,
      usage,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Dọn file thô trên R2 thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

