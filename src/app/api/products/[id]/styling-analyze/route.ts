import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { products } from "@/db/schema";
import { analyzeStylingItemWithVision } from "@/lib/ai/product-analyst";
import type { StylingAccessoryItem } from "@/types/agent";

export const maxDuration = 60;

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const productId = Number(id);
    if (!Number.isInteger(productId)) {
      return NextResponse.json(
        { error: "ID sản phẩm không hợp lệ." },
        { status: 400 }
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      itemId?: string;
      stylingItems?: StylingAccessoryItem[];
    };

    const db = getDb();
    const [product] = await db
      .select()
      .from(products)
      .where(eq(products.id, productId))
      .limit(1);

    if (!product) {
      return NextResponse.json(
        { error: "Không tìm thấy sản phẩm." },
        { status: 404 }
      );
    }

    const sourceItems: StylingAccessoryItem[] = Array.isArray(body.stylingItems)
      ? body.stylingItems.slice(0, 10)
      : product.stylingItems ?? [];

    if (sourceItems.length === 0) {
      return NextResponse.json(
        { error: "Chưa có món đồ phối nào để phân tích." },
        { status: 400 }
      );
    }

    const targetIds = new Set<string>(
      body.itemId
        ? [body.itemId]
        : sourceItems
            .filter(
              (it) =>
                it.imageUrl?.trim() ||
                it.affiliateUrl?.trim() ||
                it.name?.trim()
            )
            .map((it) => it.id)
    );

    if (targetIds.size === 0) {
      return NextResponse.json(
        { error: "Hãy nhập tên, dán link hoặc tải ảnh mẫu cho món đồ phối trước khi phân tích." },
        { status: 400 }
      );
    }

    const warnings: string[] = [];
    const sources: Record<string, string> = {};

    const updatedItems = await Promise.all(
      sourceItems.map(async (item) => {
        if (!targetIds.has(item.id)) return item;
        if (!item.imageUrl?.trim() && !item.affiliateUrl?.trim() && !item.name?.trim()) {
          return item;
        }
        const analyzed = await analyzeStylingItemWithVision({
          item,
          mainProductName: product.name,
          mainProductColor: product.selectedColor,
        });
        sources[item.id] = analyzed.analyzedSource;
        if (analyzed.warning) {
          warnings.push(`${analyzed.item.name || "Món phối"}: ${analyzed.warning}`);
        }
        return analyzed.item;
      })
    );

    const [updated] = await db
      .update(products)
      .set({ stylingItems: updatedItems })
      .where(eq(products.id, productId))
      .returning();

    return NextResponse.json({
      product: updated,
      stylingItems: updatedItems,
      sources,
      warnings,
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Phân tích món đồ phối thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

