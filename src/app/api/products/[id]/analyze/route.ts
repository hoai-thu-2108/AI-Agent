import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { products } from "@/db/schema";
import { analyzeProductWithVision } from "@/lib/ai/product-analyst";

export const maxDuration = 60;

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const productId = Number(id);
    const db = getDb();

    const [product] = await db
      .select()
      .from(products)
      .where(eq(products.id, productId))
      .limit(1);

    if (!product) {
      return NextResponse.json({ error: "Không tìm thấy sản phẩm." }, { status: 404 });
    }

    const analysis = await analyzeProductWithVision({
      name: product.name,
      category: product.category,
      price: product.price,
      notes: product.notes,
      imageUrls: product.imageUrls,
    });

    const [updated] = await db
      .update(products)
      .set({ analysis, specApproved: false })
      .where(eq(products.id, productId))
      .returning();

    return NextResponse.json({ product: updated });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Phân tích sản phẩm thất bại.";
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
    const body = (await request.json()) as {
      patternAndDesignLock?: string[];
      englishProductLockPrompt?: string;
      specApproved?: boolean;
    };

    const db = getDb();
    const [product] = await db
      .select()
      .from(products)
      .where(eq(products.id, productId))
      .limit(1);

    if (!product || !product.analysis) {
      return NextResponse.json(
        { error: "Không tìm thấy sản phẩm hoặc dữ liệu phân tích." },
        { status: 404 }
      );
    }

    const updatedAnalysis = {
      ...product.analysis,
      ...(Array.isArray(body.patternAndDesignLock)
        ? {
            patternAndDesignLock: body.patternAndDesignLock
              .map((s) => s.trim())
              .filter(Boolean),
          }
        : {}),
      ...(typeof body.englishProductLockPrompt === "string"
        ? { englishProductLockPrompt: body.englishProductLockPrompt.trim() }
        : {}),
    };

    const [updated] = await db
      .update(products)
      .set({
        analysis: updatedAnalysis,
        ...(typeof body.specApproved === "boolean"
          ? { specApproved: body.specApproved }
          : {}),
      })
      .where(eq(products.id, productId))
      .returning();

    return NextResponse.json({ product: updated });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Cập nhật Product Spec thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

