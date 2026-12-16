import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { products } from "@/db/schema";
import { AI_MODELS, getGenAiClient, runWithModelFallback } from "@/lib/ai/clients";
import {
  buildPlatformSearchUrl,
  detectMarketplacePlatform,
  type MarketplacePlatform,
} from "@/types/agent";

export const maxDuration = 60;

export interface StylingSearchCandidate {
  title: string;
  url: string;
  snippet?: string;
  platform: MarketplacePlatform;
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const productId = Number(id);
    const body = (await request.json()) as {
      keyword?: string;
      platform?: MarketplacePlatform;
    };

    const keyword = body.keyword?.trim();
    if (!keyword) {
      return NextResponse.json(
        { error: "Thiếu từ khóa tìm kiếm món đồ phối." },
        { status: 400 }
      );
    }

    const db = getDb();
    const [product] = await db
      .select()
      .from(products)
      .where(eq(products.id, productId))
      .limit(1);

    const platform: MarketplacePlatform =
      body.platform ||
      product?.platform ||
      detectMarketplacePlatform(product?.sourceUrl);

    const siteFilter =
      platform === "tiktok_shop"
        ? "site:shop.tiktok.com OR site:tiktok.com"
        : platform === "shopee"
          ? "site:shopee.vn"
          : "shopee.vn OR tiktok.com";

    const platformLabel =
      platform === "tiktok_shop"
        ? "TikTok Shop Việt Nam"
        : platform === "shopee"
          ? "Shopee Việt Nam"
          : "sàn TMĐT Việt Nam";

    const directSearchUrl = buildPlatformSearchUrl(platform, keyword);
    const ai = getGenAiClient();
    const candidates: StylingSearchCandidate[] = [];

    try {
      const response = await runWithModelFallback(
        AI_MODELS.standard,
        (modelId, signal) =>
          ai.models.generateContent({
            model: modelId,
            contents: `Tìm giúp tôi 3 link sản phẩm thật đang bán trên ${platformLabel} khớp với từ khóa thời trang nữ: "${keyword}" (${siteFilter}). Ưu tiên sản phẩm phổ biến, dễ phối đồ cho nữ 1m67-48kg. Trả lời ngắn gọn tên sản phẩm và link.`,
            config: {
              tools: [{ googleSearch: {} }],
              maxOutputTokens: 1024,
              abortSignal: signal,
            },
          }),
        { label: "Stylist-PlatformSearch", agentId: "styling_vision", tier: "standard", perModelTimeoutMs: 16_000 }
      );

      const chunks =
        response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
      const seen = new Set<string>();
      for (const chunk of chunks) {
        const web = chunk.web;
        if (!web?.uri || seen.has(web.uri)) continue;
        seen.add(web.uri);
        candidates.push({
          title: web.title || keyword,
          url: web.uri,
          platform,
        });
        if (candidates.length >= 4) break;
      }
    } catch {
      // Fall back gracefully to direct marketplace search link
    }

    return NextResponse.json({
      platform,
      platformLabel,
      keyword,
      directSearchUrl,
      candidates,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Tìm gợi ý đồ phối thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
