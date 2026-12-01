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
      .set({ analysis })
      .where(eq(products.id, productId))
      .returning();

    return NextResponse.json({ product: updated });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Phân tích sản phẩm thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

