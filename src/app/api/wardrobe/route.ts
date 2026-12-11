import { NextResponse } from "next/server";
import { desc } from "drizzle-orm";
import { getDb } from "@/db";
import { kocWardrobe } from "@/db/schema";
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
    const rawItems = await db
      .select()
      .from(kocWardrobe)
      .orderBy(desc(kocWardrobe.createdAt));
    const items = [...rawItems].sort((a, b) =>
      (a.name || "").localeCompare(b.name || "", "vi", {
        numeric: true,
        sensitivity: "base",
      })
    );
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
