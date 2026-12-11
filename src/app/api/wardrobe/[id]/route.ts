import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { kocWardrobe } from "@/db/schema";
import { isValidCropBox } from "@/lib/wardrobe-crop";
import type { WardrobeCropBox } from "@/types/agent";
import { deleteMediaUrl } from "@/lib/storage";
import { detectMarketplacePlatform, type StylingSlot } from "@/types/agent";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const itemId = Number(id);
    if (!Number.isInteger(itemId) || itemId <= 0) {
      return NextResponse.json({ error: "ID không hợp lệ." }, { status: 400 });
    }

    const body = (await request.json()) as {
      slot?: StylingSlot;
      name?: string;
      colorTags?: string[];
      styleTags?: string[];
      englishVisualLock?: string;
      imageUrl?: string | null;
      affiliateUrl?: string | null;
      priceNote?: string | null;
      cropBox?: WardrobeCropBox;
      cropApproved?: boolean;
    };

    const db = getDb();
    const [existing] = await db
      .select()
      .from(kocWardrobe)
      .where(eq(kocWardrobe.id, itemId))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: "Không tìm thấy món đồ trong tủ." },
        { status: 404 }
      );
    }

    const nextAffiliateUrl =
      body.affiliateUrl !== undefined
        ? body.affiliateUrl?.trim() || null
        : existing.affiliateUrl;
    const nextImageUrl =
      body.imageUrl !== undefined
        ? body.imageUrl?.trim() || null
        : existing.imageUrl;

    if (body.cropBox !== undefined && !isValidCropBox(body.cropBox)) {
      return NextResponse.json({ error: "Khung cắt nằm ngoài ảnh hoặc quá nhỏ." }, { status: 400 });
    }
    const replacePhoto = existing.imageUrl !== nextImageUrl;
    const [updated] = await db
      .update(kocWardrobe)
      .set({
        slot: body.slot ?? existing.slot,
        name: body.name?.trim() || existing.name,
        colorTags: Array.isArray(body.colorTags)
          ? body.colorTags.map((t) => t.trim()).filter(Boolean)
          : existing.colorTags,
        styleTags: Array.isArray(body.styleTags)
          ? body.styleTags.map((t) => t.trim()).filter(Boolean)
          : existing.styleTags,
        englishVisualLock:
          body.englishVisualLock?.trim() || existing.englishVisualLock,
        imageUrl: nextImageUrl,
        ...(replacePhoto ? { cropBox: null, cropApproved: false, isCollage: null } : {}),
        ...(body.cropBox ? { cropBox: body.cropBox, cropApproved: body.cropApproved === true } : {}),
        affiliateUrl: nextAffiliateUrl,
        priceNote:
          body.priceNote !== undefined
            ? body.priceNote?.trim() || null
            : existing.priceNote,
        platform: detectMarketplacePlatform(nextAffiliateUrl),
        updatedAt: new Date(),
      })
      .where(eq(kocWardrobe.id, itemId))
      .returning();

    if (updated && existing.imageUrl && existing.imageUrl !== nextImageUrl) {
      const references = await db.select({ id: kocWardrobe.id }).from(kocWardrobe)
        .where(eq(kocWardrobe.imageUrl, existing.imageUrl)).limit(1);
      if (references.length === 0) await deleteMediaUrl(existing.imageUrl).catch(() => {});
    }

    return NextResponse.json({ item: updated });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Cập nhật món đồ thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const itemId = Number(id);
    if (!Number.isInteger(itemId) || itemId <= 0) {
      return NextResponse.json({ error: "ID không hợp lệ." }, { status: 400 });
    }

    const db = getDb();
    const [existing] = await db
      .select()
      .from(kocWardrobe)
      .where(eq(kocWardrobe.id, itemId))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: "Không tìm thấy món đồ trong tủ." },
        { status: 404 }
      );
    }

    await db.delete(kocWardrobe).where(eq(kocWardrobe.id, itemId));
    if (existing.imageUrl) {
      const stillReferenced = await db
        .select({ id: kocWardrobe.id })
        .from(kocWardrobe)
        .where(eq(kocWardrobe.imageUrl, existing.imageUrl))
        .limit(1);
      if (stillReferenced.length === 0) {
        await deleteMediaUrl(existing.imageUrl).catch(() => {});
      }
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Xóa món đồ thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

