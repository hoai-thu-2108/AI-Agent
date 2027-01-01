import { NextResponse } from "next/server";
import { desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import {
  kocProfiles,
  kocWardrobe,
  products,
  socialPosts,
  videoAssets,
  videoBriefs,
} from "@/db/schema";
import { deleteMediaUrl } from "@/lib/storage";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const productId = Number(id);
    if (!Number.isInteger(productId)) {
      return NextResponse.json({ error: "ID sản phẩm không hợp lệ." }, { status: 400 });
    }

    const { searchParams } = new URL(request.url);
    const navSource: "dashboard" | "library" =
      searchParams.get("nav") === "library" ? "library" : "dashboard";

    const db = getDb();
    const [product] = await db
      .select()
      .from(products)
      .where(eq(products.id, productId))
      .limit(1);

    if (!product) {
      return NextResponse.json({ error: "Không tìm thấy sản phẩm." }, { status: 404 });
    }

    const [koc] = await db.select().from(kocProfiles).limit(1);
    const rawWardrobe = await db
      .select()
      .from(kocWardrobe)
      .orderBy(desc(kocWardrobe.createdAt))
      .catch(() => []);
    const wardrobe = [...rawWardrobe].sort((a, b) =>
      (a.name || "").localeCompare(b.name || "", "vi", {
        numeric: true,
        sensitivity: "base",
      })
    );
    const briefs = await db
      .select()
      .from(videoBriefs)
      .where(eq(videoBriefs.productId, productId))
      .orderBy(desc(videoBriefs.createdAt));

    const briefIds = briefs.map((b) => b.id);
    const assets = briefIds.length
      ? await db
          .select()
          .from(videoAssets)
          .where(inArray(videoAssets.briefId, briefIds))
      : [];

    const posts = await db
      .select()
      .from(socialPosts)
      .where(eq(socialPosts.productId, productId))
      .orderBy(desc(socialPosts.createdAt));

    // Compute prev/next campaign navigation matching Dashboard (incomplete only) or Library (all)
    const orderedProducts = await db
      .select({
        id: products.id,
        name: products.name,
        campaignCompleted: products.campaignCompleted,
      })
      .from(products)
      .orderBy(desc(products.createdAt), desc(products.id));

    let completedByMp4Ids = new Set<number>();
    if (navSource === "dashboard" && orderedProducts.length > 0) {
      const allProductIds = orderedProducts.map((p) => p.id);
      const allLatestBriefs = await db
        .select({
          id: videoBriefs.id,
          productId: videoBriefs.productId,
        })
        .from(videoBriefs)
        .where(inArray(videoBriefs.productId, allProductIds))
        .orderBy(desc(videoBriefs.createdAt));

      const latestBriefIdByProduct = new Map<number, number>();
      for (const b of allLatestBriefs) {
        if (!latestBriefIdByProduct.has(b.productId)) {
          latestBriefIdByProduct.set(b.productId, b.id);
        }
      }

      const latestBriefIds = Array.from(latestBriefIdByProduct.values());
      if (latestBriefIds.length > 0) {
        const finalAssets = await db
          .select({
            briefId: videoAssets.briefId,
            finalMp4Url: videoAssets.finalMp4Url,
          })
          .from(videoAssets)
          .where(inArray(videoAssets.briefId, latestBriefIds));

        const briefHasFinalMp4 = new Set(
          finalAssets
            .filter((a) => Boolean(a.finalMp4Url))
            .map((a) => a.briefId)
        );
        completedByMp4Ids = new Set(
          orderedProducts
            .filter((p) => {
              const latestBid = latestBriefIdByProduct.get(p.id);
              return latestBid !== undefined && briefHasFinalMp4.has(latestBid);
            })
            .map((p) => p.id)
        );
      }
    }

    const isEligible = (p: (typeof orderedProducts)[number]) =>
      navSource === "library"
        ? true
        : !p.campaignCompleted && !completedByMp4Ids.has(p.id);

    const currentIdx = orderedProducts.findIndex((p) => p.id === productId);
    let prev: { id: number; name: string } | null = null;
    let next: { id: number; name: string } | null = null;

    if (currentIdx !== -1) {
      for (let i = currentIdx - 1; i >= 0; i--) {
        if (isEligible(orderedProducts[i])) {
          prev = { id: orderedProducts[i].id, name: orderedProducts[i].name };
          break;
        }
      }
      for (let i = currentIdx + 1; i < orderedProducts.length; i++) {
        if (isEligible(orderedProducts[i])) {
          next = { id: orderedProducts[i].id, name: orderedProducts[i].name };
          break;
        }
      }
    }

    const eligibleProducts = orderedProducts.filter(isEligible);
    const eligibleIdx = eligibleProducts.findIndex((p) => p.id === productId);

    return NextResponse.json({
      product,
      koc: koc ?? null,
      wardrobe,
      briefs,
      videoAssets: assets,
      socialPosts: posts,
      navigation: {
        source: navSource,
        prev,
        next,
        position: eligibleIdx >= 0 ? eligibleIdx + 1 : null,
        total: eligibleProducts.length,
      },
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Không thể tải dữ liệu sản phẩm.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const productId = Number(id);
    if (!Number.isInteger(productId)) {
      return NextResponse.json({ error: "ID sản phẩm không hợp lệ." }, { status: 400 });
    }

    const body = (await request.json()) as {
      campaignCompleted?: boolean;
    };

    if (typeof body.campaignCompleted !== "boolean") {
      return NextResponse.json(
        { error: "Thiếu trạng thái campaignCompleted hợp lệ." },
        { status: 400 }
      );
    }

    const db = getDb();
    const [updated] = await db
      .update(products)
      .set({ campaignCompleted: body.campaignCompleted })
      .where(eq(products.id, productId))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "Không tìm thấy sản phẩm." }, { status: 404 });
    }

    return NextResponse.json({ product: updated });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Không thể cập nhật trạng thái hoàn thành chiến dịch.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const productId = Number(id);
    if (!Number.isInteger(productId)) {
      return NextResponse.json({ error: "ID sản phẩm không hợp lệ." }, { status: 400 });
    }

    const db = getDb();
    const [product] = await db
      .select()
      .from(products)
      .where(eq(products.id, productId))
      .limit(1);

    if (!product) {
      return NextResponse.json({ error: "Không tìm thấy sản phẩm." }, { status: 404 });
    }

    // Collect associated media URLs to free R2 / storage space while protecting fixed KOC assets
    const [koc] = await db.select().from(kocProfiles).limit(1);
    const wardrobe = await db
      .select()
      .from(kocWardrobe)
      .catch(() => []);
    const protectedUrls = new Set<string>();
    if (koc) {
      if (koc.fullBodyImageUrl) protectedUrls.add(koc.fullBodyImageUrl);
      if (koc.faceImageUrl) protectedUrls.add(koc.faceImageUrl);
      for (const u of koc.extraImageUrls ?? []) {
        if (u) protectedUrls.add(u);
      }
      for (const bg of koc.homeBackgrounds ?? []) {
        if (bg?.imageUrl) protectedUrls.add(bg.imageUrl);
      }
    }
    for (const w of wardrobe) {
      if (w.imageUrl) protectedUrls.add(w.imageUrl);
    }

    const briefs = await db
      .select()
      .from(videoBriefs)
      .where(eq(videoBriefs.productId, productId));
    const briefIds = briefs.map((b) => b.id);
    const assets = briefIds.length
      ? await db
          .select()
          .from(videoAssets)
          .where(inArray(videoAssets.briefId, briefIds))
      : [];

    const urlsToDelete = new Set<string>(product.imageUrls ?? []);
    for (const specUrl of product.specImageUrls ?? []) {
      if (specUrl) urlsToDelete.add(specUrl);
    }
    for (const item of product.stylingItems ?? []) {
      // Keep shared wardrobe assets intact once /wardrobe is added in Batch 2
      const isSharedWardrobe = Boolean(
        (item as { wardrobeItemId?: number | null })?.wardrobeItemId
      );
      if (item?.imageUrl && !isSharedWardrobe) {
        urlsToDelete.add(item.imageUrl);
      }
    }
    for (const brief of briefs) {
      if (brief.backgroundImageUrl) {
        urlsToDelete.add(brief.backgroundImageUrl);
      }
    }
    for (const asset of assets) {
      if (asset.masterTryOnImageUrl) urlsToDelete.add(asset.masterTryOnImageUrl);
      if (asset.voiceoverAudioUrl) urlsToDelete.add(asset.voiceoverAudioUrl);
      if (asset.finalMp4Url) urlsToDelete.add(asset.finalMp4Url);
      for (const h of asset.tryOnHistory ?? []) {
        if (h.imageUrl) urlsToDelete.add(h.imageUrl);
      }
      for (const s of asset.sceneAssets ?? []) {
        if (s.angleImageUrl) urlsToDelete.add(s.angleImageUrl);
        if (s.videoUrl) urlsToDelete.add(s.videoUrl);
      }
    }

    for (const protectedUrl of protectedUrls) {
      urlsToDelete.delete(protectedUrl);
    }

    await db.delete(products).where(eq(products.id, productId));
    await Promise.allSettled([...urlsToDelete].map((u) => deleteMediaUrl(u)));

    return NextResponse.json({ ok: true });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Không thể xóa sản phẩm.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

