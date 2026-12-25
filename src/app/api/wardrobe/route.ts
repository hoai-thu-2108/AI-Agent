import { NextResponse } from "next/server";
import { desc } from "drizzle-orm";
import { getDb } from "@/db";
import { kocWardrobe, products, videoBriefs } from "@/db/schema";
import { sortWardrobeItemsByRecency } from "@/lib/utils";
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

    const items = sortWardrobeItemsByRecency(rawItems, "newest").map((item) => {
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

function computeNextSetNumber(existingNames: Array<string | null | undefined>): number {
  let maxNum = 0;
  for (const raw of existingNames) {
    const m = (raw || "").match(/^\s*Set\s*(\d+)\b/i);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > maxNum) {
        maxNum = n;
      }
    }
  }
  return maxNum + 1;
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
      imageUrls?: string[];
      affiliateUrl?: string | null;
      priceNote?: string | null;
      autoAnalyzeVision?: boolean;
    };

    const rawName = body.name?.trim() || "";
    const normalizedUrls: string[] = Array.isArray(body.imageUrls)
      ? body.imageUrls
          .map((u) => (typeof u === "string" ? u.trim() : ""))
          .filter(Boolean)
          .slice(0, 25)
      : body.imageUrl?.trim()
        ? [body.imageUrl.trim()]
        : [];

    if (!rawName && normalizedUrls.length === 0) {
      return NextResponse.json(
        { error: "Vui lòng nhập tên món đồ hoặc tải lên ít nhất 1 ảnh." },
        { status: 400 }
      );
    }

    const slot = sanitizeSlot(body.slot);
    const platform = detectMarketplacePlatform(body.affiliateUrl);
    const colorTags = Array.isArray(body.colorTags)
      ? body.colorTags.map((t) => t.trim()).filter(Boolean).slice(0, 8)
      : [];
    const styleTags = Array.isArray(body.styleTags)
      ? body.styleTags.map((t) => t.trim()).filter(Boolean).slice(0, 8)
      : [];
    const customLock = body.englishVisualLock?.trim() || "";
    const affiliateUrl = body.affiliateUrl?.trim() || null;
    const priceNote = body.priceNote?.trim() || null;

    const db = getDb();
    let nextSetNum = 1;
    if (!rawName) {
      const existing = await db.select({ name: kocWardrobe.name }).from(kocWardrobe);
      nextSetNum = computeNextSetNumber(existing.map((r) => r.name));
    }

    // Build 1..N rows (batch when multiple images are uploaded)
    const targetUrls: Array<string | null> =
      normalizedUrls.length > 0 ? normalizedUrls : [null];
    const trailingNumMatch =
      rawName && targetUrls.length > 1 ? rawName.match(/^(.*?)(\d+)$/) : null;

    const rowsToInsert = targetUrls.map((imgUrl, idx) => {
      let itemName: string;
      if (!rawName) {
        itemName = `Set ${nextSetNum + idx}`;
      } else if (targetUrls.length === 1) {
        itemName = rawName;
      } else if (trailingNumMatch) {
        const prefix = trailingNumMatch[1];
        const startNum = Number(trailingNumMatch[2]);
        itemName = `${prefix}${startNum + idx}`;
      } else {
        itemName = `${rawName} ${idx + 1}`;
      }
      return {
        slot,
        name: itemName,
        colorTags,
        styleTags,
        englishVisualLock: customLock || itemName,
        imageUrl: imgUrl,
        affiliateUrl,
        priceNote,
        platform,
      };
    });

    const createdItems = await db
      .insert(kocWardrobe)
      .values(rowsToInsert)
      .returning();

    return NextResponse.json(
      { item: createdItems[0], items: createdItems },
      { status: 201 }
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Thêm món vào Tủ đồ thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
