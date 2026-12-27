import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { kocProfiles, products, socialPosts, videoBriefs } from "@/db/schema";
import { generateSocialContent } from "@/lib/ai/social-writer";
import { isDecorCampaign } from "@/lib/decor-blueprints";
import { isLookbookPhotoMode } from "@/lib/lookbook-blueprints";

export const maxDuration = 60;

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const productId = Number(id);
    const body = (await request.json()) as { briefId?: number };

    const db = getDb();
    const [product] = await db
      .select()
      .from(products)
      .where(eq(products.id, productId))
      .limit(1);

    if (!product || !product.analysis) {
      return NextResponse.json(
        { error: "Sản phẩm chưa được phân tích (Agent 02)." },
        { status: 400 }
      );
    }

    let brief = null;
    if (body.briefId) {
      const rows = await db
        .select()
        .from(videoBriefs)
        .where(eq(videoBriefs.id, body.briefId))
        .limit(1);
      brief = rows[0] ?? null;
    }

    const [koc] = await db.select().from(kocProfiles).limit(1);

    const generated = await generateSocialContent({
      productName: product.name,
      price: product.price,
      sourceUrl: product.sourceUrl,
      selectedColor: product.selectedColor,
      stylingItems: product.stylingItems ?? [],
      kocHeightCm: koc?.heightCm ?? 167,
      kocWeightKg: koc?.weightKg ?? 48,
      analysis: product.analysis,
      aestheticStyle: brief?.aestheticStyle || product.analysis.recommendedAesthetics[0] || "Minimalist",
      hook3s: brief?.hook3s || product.analysis.usp[0] || product.name,
      cta: brief?.cta || "Bấm giỏ hàng góc trái màn hình nhé!",
      conceptSummary: brief?.conceptSummary || product.analysis.summary,
      isPhotoCarousel: isLookbookPhotoMode(product),
      isDecor: isDecorCampaign(product),
    });

    const [created] = await db
      .insert(socialPosts)
      .values({
        productId,
        briefId: brief?.id ?? null,
        tiktokHook: generated.tiktokHook,
        tiktokCaption: generated.tiktokCaption,
        tiktokHashtags: generated.tiktokHashtags,
        tiktokCta: generated.tiktokCta,
        facebookPost: generated.facebookPost,
        facebookFirstComment: generated.facebookFirstComment,
      })
      .returning();

    return NextResponse.json({ socialPost: created }, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Tạo content MXH thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

