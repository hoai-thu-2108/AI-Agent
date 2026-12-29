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

    return NextResponse.json({
      product,
      koc: koc ?? null,
      wardrobe,
      briefs,
      videoAssets: assets,
      socialPosts: posts,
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

