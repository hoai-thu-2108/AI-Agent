import { NextResponse } from "next/server";
import { desc } from "drizzle-orm";
import { getDb } from "@/db";
import { kocWardrobe, products, videoBriefs } from "@/db/schema";
import { analyzeStylingItemWithVision } from "@/lib/ai/product-analyst";
import {
  detectMarketplacePlatform,
  type StylingSlot,
} from "@/types/agent";

export const maxDuration = 60;

const VALID_SLOTS: StylingSlot[] = [
  "full_set",
  "inner_top",
  "bottom",
  "shoes",
  "bag",
  "accessory",
];

function sanitizeSlot(slot?: string): StylingSlot {
  if (slot && VALID_SLOTS.includes(slot as StylingSlot)) {
    return slot as StylingSlot;
  }
  return "bag";
}

export async function GET() {
  try {
    const db = getDb();
    const [rawItems, activeProducts, activeBriefs] = await Promise.all([
      db.select().from(kocWardrobe).orderBy(desc(kocWardrobe.createdAt)),
      db
        .select({
          id: products.id,
          name: products.name,
          stylingItems: products.stylingItems,
          analysis: products.analysis,
        })
        .from(products),
      db
        .select({
          productId: videoBriefs.productId,
          scenes: videoBriefs.scenes,
        })
        .from(videoBriefs),
    ]);

    // Track which wardrobe items are used in existing (non-deleted) campaigns
    const productNameById = new Map<number, string>();
    const usageByWardrobeId = new Map<number, Map<number, string>>();

    const markUsed = (wardrobeId: number, productId: number, productName: string) => {
      if (!Number.isFinite(wardrobeId)) return;
      let campMap = usageByWardrobeId.get(wardrobeId);
      if (!campMap) {
        campMap = new Map<number, string>();
        usageByWardrobeId.set(wardrobeId, campMap);
      }
      campMap.set(productId, productName);
    };

    for (const prod of activeProducts) {
      productNameById.set(prod.id, prod.name);

      const styling = Array.isArray(prod.stylingItems) ? prod.stylingItems : [];
      for (const st of styling) {
        if (typeof st?.wardrobeItemId === "number") {
          markUsed(st.wardrobeItemId, prod.id, prod.name);
        }
      }

      const lbIds = prod.analysis?.lookbookConfig?.wardrobeItemIds;
      if (Array.isArray(lbIds)) {
        for (const wid of lbIds) {
          if (typeof wid === "number") {
            markUsed(wid, prod.id, prod.name);
          }
        }
      }
    }

    for (const br of activeBriefs) {
      const prodName = productNameById.get(br.productId);
      if (!prodName) continue;
      const scenes = Array.isArray(br.scenes) ? br.scenes : [];
      for (const sc of scenes) {
        if (typeof sc?.assignedWardrobeItemId === "number") {
          markUsed(sc.assignedWardrobeItemId, br.productId, prodName);
        }
      }
    }

    const items = [...rawItems]
      .sort((a, b) =>
        (a.name || "").localeCompare(b.name || "", "vi", {
          numeric: true,
          sensitivity: "base",
        })
      )
      .map((item) => {
        const campMap = usageByWardrobeId.get(item.id);
        const usedCampaigns = campMap
          ? Array.from(campMap.entries()).map(([id, name]) => ({ id, name }))
          : [];
        return {
          ...item,
          usedCampaignCount: usedCampaigns.length,
          usedCampaigns,
        };
      });

    return NextResponse.json({ items });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Không thể tải Tủ đồ của Xu.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      slot?: StylingSlot;
      name?: string;
      colorTags?: string[];
      styleTags?: string[];
      englishVisualLock?: string;
      imageUrl?: string | null;
      affiliateUrl?: string | null;
      priceNote?: string | null;
      autoAnalyzeVision?: boolean;
    };

    const name = body.name?.trim();
    if (!name) {
      return NextResponse.json(
        { error: "Vui lòng nhập tên món đồ." },
        { status: 400 }
      );
    }

    const slot = sanitizeSlot(body.slot);
    const platform = detectMarketplacePlatform(body.affiliateUrl);
    let englishVisualLock = body.englishVisualLock?.trim() || "";

    if (!englishVisualLock || body.autoAnalyzeVision) {
      try {
        const analyzed = await analyzeStylingItemWithVision({
          item: {
            id: `wardrobe-${Date.now()}`,
            slot,
            name,
            englishVisualLock: englishVisualLock || name,
            searchKeyword: name,
            platform,
            affiliateUrl: body.affiliateUrl?.trim() || null,
            imageUrl: body.imageUrl?.trim() || null,
            priceNote: body.priceNote?.trim() || null,
          },
          mainProductName: "Xu KOC fixed wardrobe item",
        });
        englishVisualLock = analyzed.item.englishVisualLock || englishVisualLock || name;
      } catch {
        englishVisualLock = englishVisualLock || name;
      }
    }

    const colorTags = Array.isArray(body.colorTags)
      ? body.colorTags.map((t) => t.trim()).filter(Boolean).slice(0, 8)
      : [];
    const styleTags = Array.isArray(body.styleTags)
      ? body.styleTags.map((t) => t.trim()).filter(Boolean).slice(0, 8)
      : [];

    const db = getDb();
    const [created] = await db
      .insert(kocWardrobe)
      .values({
        slot,
        name,
        colorTags,
        styleTags,
        englishVisualLock,
        imageUrl: body.imageUrl?.trim() || null,
        affiliateUrl: body.affiliateUrl?.trim() || null,
        priceNote: body.priceNote?.trim() || null,
        platform,
      })
      .returning();

    return NextResponse.json({ item: created }, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Thêm món vào Tủ đồ thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
