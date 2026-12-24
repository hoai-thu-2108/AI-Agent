import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { products } from "@/db/schema";
import {
  analyzeProductWithVision,
  analyzeStylingItemWithVision,
} from "@/lib/ai/product-analyst";
import {
  detectMarketplacePlatform,
  type LookbookCampaignConfig,
  type ProductAnalysis,
  type StylingAccessoryItem,
} from "@/types/agent";

export const maxDuration = 60;

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const productId = Number(id);
    const body = (await request.json().catch(() => ({}))) as {
      sourceSpecText?: string;
      specImageUrls?: string[];
      sourceUrl?: string;
      notes?: string;
      stylingItems?: StylingAccessoryItem[];
    };
    const db = getDb();

    const [product] = await db
      .select()
      .from(products)
      .where(eq(products.id, productId))
      .limit(1);

    if (!product) {
      return NextResponse.json({ error: "Không tìm thấy sản phẩm." }, { status: 404 });
    }

    const nextSourceUrl =
      typeof body.sourceUrl === "string" ? body.sourceUrl.trim() || null : product.sourceUrl;
    const nextPlatform = detectMarketplacePlatform(nextSourceUrl);
    const nextSourceSpecText =
      typeof body.sourceSpecText === "string"
        ? body.sourceSpecText.trim() || null
        : product.sourceSpecText;
    const nextSpecImages = Array.isArray(body.specImageUrls)
      ? body.specImageUrls.filter(Boolean).slice(0, 2)
      : product.specImageUrls ?? [];
    const nextNotes =
      typeof body.notes === "string" ? body.notes.trim() || null : product.notes;

    const analysis = await analyzeProductWithVision({
      name: product.name,
      category: product.category,
      price: product.price,
      notes: nextNotes,
      sourceSpecText: nextSourceSpecText,
      specImageUrls: nextSpecImages,
      imageUrls: product.imageUrls,
    });

    const nextColor =
      product.selectedColor &&
      (analysis.availableColors ?? []).includes(product.selectedColor)
        ? product.selectedColor
        : analysis.availableColors?.[0] || analysis.colorPalette?.[0] || null;

    const existingStyling: StylingAccessoryItem[] = Array.isArray(body.stylingItems)
      ? body.stylingItems.slice(0, 10)
      : product.stylingItems ?? [];

    let nextStyling: StylingAccessoryItem[];
    if (existingStyling.length > 0) {
      // Re-analyze any companion styling item that has a user-attached photo or link
      // so Try-on specs never keep stale AI guesses or empty visual locks.
      nextStyling = await Promise.all(
        existingStyling.map(async (item) => {
          const hasAttachment = Boolean(
            item.imageUrl?.trim() || item.affiliateUrl?.trim()
          );
          if (!hasAttachment) return item;
          try {
            const analyzed = await analyzeStylingItemWithVision({
              item,
              mainProductName: product.name,
              mainProductColor: nextColor,
            });
            return analyzed.item;
          } catch {
            return item;
          }
        })
      );
    } else {
      nextStyling = (analysis.recommendedStyling ?? []).map((item, idx) => ({
        id: `style-${Date.now()}-${idx}`,
        slot: item.slot,
        name: item.name,
        englishVisualLock: item.englishVisualLock,
        searchKeyword: item.searchKeyword,
        platform: nextPlatform,
        affiliateUrl: null,
        imageUrl: null,
        priceNote: null,
      }));
    }

    const [updated] = await db
      .update(products)
      .set({
        sourceUrl: nextSourceUrl,
        platform: nextPlatform,
        sourceSpecText: nextSourceSpecText,
        specImageUrls: nextSpecImages,
        notes: nextNotes,
        selectedColor: nextColor,
        stylingItems: nextStyling,
        analysis,
        specApproved: false,
      })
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
      sourceUrl?: string;
      sourceSpecText?: string;
      specImageUrls?: string[];
      selectedColor?: string | null;
      stylingItems?: StylingAccessoryItem[];
      garmentType?: string;
      silhouetteAndFit?: string;
      exactDimensions?: string;
      availableColors?: string[];
      patternAndDesignLock?: string[];
      englishProductLockPrompt?: string;
      specApproved?: boolean;
      lookbookConfig?: Partial<LookbookCampaignConfig>;
      analysis?: Partial<ProductAnalysis>;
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
      ...(typeof body.garmentType === "string" && body.garmentType.trim()
        ? { garmentType: body.garmentType.trim() }
        : {}),
      ...(typeof body.silhouetteAndFit === "string" && body.silhouetteAndFit.trim()
        ? { silhouetteAndFit: body.silhouetteAndFit.trim() }
        : {}),
      ...(typeof body.exactDimensions === "string"
        ? { exactDimensions: body.exactDimensions.trim() }
        : {}),
      ...(Array.isArray(body.availableColors)
        ? {
            availableColors: body.availableColors
              .map((s) => s.trim())
              .filter(Boolean),
          }
        : {}),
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
      ...((body.lookbookConfig || body.analysis?.lookbookConfig)
        ? {
            lookbookConfig: {
              ...(product.analysis.lookbookConfig ?? {}),
              ...(body.analysis?.lookbookConfig ?? {}),
              ...(body.lookbookConfig ?? {}),
              isLookbook: true as const,
            } as LookbookCampaignConfig,
          }
        : {}),
    };

    const nextSourceUrl =
      typeof body.sourceUrl === "string"
        ? body.sourceUrl.trim() || null
        : product.sourceUrl;

    const [updated] = await db
      .update(products)
      .set({
        analysis: updatedAnalysis,
        ...(typeof body.sourceUrl === "string"
          ? {
              sourceUrl: nextSourceUrl,
              platform: detectMarketplacePlatform(nextSourceUrl),
            }
          : {}),
        ...(typeof body.sourceSpecText === "string"
          ? { sourceSpecText: body.sourceSpecText.trim() || null }
          : {}),
        ...(Array.isArray(body.specImageUrls)
          ? { specImageUrls: body.specImageUrls.filter(Boolean).slice(0, 2) }
          : {}),
        ...(body.selectedColor !== undefined
          ? { selectedColor: body.selectedColor?.trim() || null }
          : {}),
        ...(Array.isArray(body.stylingItems)
          ? { stylingItems: body.stylingItems.slice(0, 10) }
          : {}),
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

