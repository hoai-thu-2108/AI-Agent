import { NextResponse } from "next/server";
import { inArray } from "drizzle-orm";
import { generateObject } from "ai";
import { z } from "zod";
import { getDb } from "@/db";
import { kocProfiles, kocWardrobe } from "@/db/schema";
import {
  AI_MODELS,
  buildAiSdkGoogleOptions,
  getRecommendedMaxOutputTokens,
  runCloudflareStructuredObject,
  runWithModelFallback,
} from "@/lib/ai/clients";
import { LOOKBOOK_BLUEPRINTS } from "@/lib/lookbook-blueprints";
import type { LookbookHookTheme, LookbookTemplateId } from "@/types/agent";

export const maxDuration = 30;

const SuggestLookbookMetaSchema = z.object({
  campaignTitle: z.string(),
  hookTheme: z
    .enum(["color_pairing", "tryon_haul_rating", "occasion_styling", "clean_no_text"])
    .optional()
    .default("color_pairing"),
  customHookHint: z.string(),
  reasonVi: z.string().optional().default(""),
});

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      wardrobeItemIds?: number[];
      templateId?: LookbookTemplateId;
      mainIdea?: string | null;
    };

    const mainIdea = typeof body.mainIdea === "string" ? body.mainIdea.trim() : "";

    const ids = Array.isArray(body.wardrobeItemIds)
      ? body.wardrobeItemIds.filter((id) => Number.isInteger(id) && id > 0).slice(0, 10)
      : [];

    if (ids.length < 2) {
      return NextResponse.json(
        { error: "Hãy chọn ít nhất 2 set đồ để AI gợi ý Hook & Tên chiến dịch." },
        { status: 400 }
      );
    }

    const db = getDb();
    const [kocRows, wardrobeRows] = await Promise.all([
      db.select().from(kocProfiles).limit(1),
      db.select().from(kocWardrobe).where(inArray(kocWardrobe.id, ids)),
    ]);

    const koc = kocRows[0];
    const rowMap = new Map(wardrobeRows.map((r) => [r.id, r]));
    const ordered = ids
      .map((id) => rowMap.get(id))
      .filter((r): r is (typeof wardrobeRows)[number] => Boolean(r));

    if (ordered.length < 2) {
      return NextResponse.json(
        { error: "Không tìm thấy đủ set đồ đã chọn trong Tủ đồ." },
        { status: 404 }
      );
    }

    const templateId: LookbookTemplateId =
      body.templateId && body.templateId in LOOKBOOK_BLUEPRINTS
        ? body.templateId
        : "paper_doll_match_cut";
    const bp = LOOKBOOK_BLUEPRINTS[templateId];

    const heightCm = koc?.heightCm || 167;
    const weightKg = koc?.weightKg || 48;
    const heightText = `${Math.floor(heightCm / 100)}m${String(heightCm % 100).padStart(2, "0")}`;

    const setsSummary = ordered
      .map(
        (s, idx) =>
          `Look ${idx + 1}: "${s.name}" | Colors: [${s.colorTags.join(", ")}] | Styles: [${s.styleTags.join(", ")}]`
      )
      .join("\n");

    const suggestPrompt = `Bạn là Creative Director cho KOC thời trang Việt Nam "${koc?.name || "Xu"}" (${heightText} / ${weightKg}kg, phong cách Hà Nội tự nhiên anti-hype).
Dựa trên ${ordered.length} set đồ Lookbook và Template "${bp.titleVi}" (${bp.blueprintVersion}):
${setsSummary}
${
  mainIdea
    ? `\nÝ TƯỞNG CHỦ ĐẠO DO NGƯỜI DÙNG CHỈ ĐỊNH (ƯU TIÊN CAO NHẤT — BẮT BUỘC BÁM SÁT 100%):\n"${mainIdea}"\nHãy phát triển Tên chiến dịch, Kiểu Hook phù hợp nhất và Câu Hook 3 giây bám chặt theo ý tưởng chủ đạo này kết hợp với ${ordered.length} set đồ trên.\n`
    : ""
}
Hãy đề xuất nhanh:
1. "campaignTitle": Tên chiến dịch Lookbook ngắn gọn, bắt mắt (tối đa 55 ký tự, ${mainIdea ? "nêu bật đúng ý tưởng chủ đạo và vibe các set" : "nêu đúng vibe/màu chủ đạo của các set"}).
2. "hookTheme": Chọn 1 kiểu hook phù hợp nhất trong ["color_pairing", "tryon_haul_rating", "occasion_styling", "clean_no_text"].
3. "customHookHint": 1 câu ý tưởng Hook TikTok 3 giây tự nhiên kiểu Gen-Z Hà Nội ${mainIdea ? "bám sát ý tưởng chủ đạo ở trên " : ""}(KHÔNG dùng "siêu phẩm", "xin chào mọi người", "không thể bỏ qua"; luôn tôn dáng ${heightText} / ${weightKg}kg).
4. "reasonVi": 1 câu ngắn giải thích lý do chọn kiểu Hook này.`;

    const { object } = await runWithModelFallback(
      AI_MODELS.lite,
      (modelId, signal, googleProvider) =>
        generateObject({
          model: googleProvider(modelId),
          maxRetries: 0,
          maxTokens: getRecommendedMaxOutputTokens("lite"),
          providerOptions: buildAiSdkGoogleOptions(modelId, "lite"),
          abortSignal: signal,
          schema: SuggestLookbookMetaSchema,
          prompt: suggestPrompt,
        }),
      {
        label: "Lookbook-SuggestMeta",
        agentId: "hook_suggest",
        tier: "lite",
        slot: "creative",
        perModelTimeoutMs: 12_000,
        totalBudgetMs: 24_000,
        modalities: ["text"],
        cloudflareFallback: (cfModelId, signal) =>
          runCloudflareStructuredObject({
            modelId: cfModelId,
            schema: SuggestLookbookMetaSchema,
            prompt: suggestPrompt,
            maxOutputTokens: getRecommendedMaxOutputTokens("lite"),
            signal,
            label: "Lookbook-SuggestMeta",
          }),
      }
    );

    return NextResponse.json({
      campaignTitle: object.campaignTitle.trim(),
      hookTheme: object.hookTheme as LookbookHookTheme,
      customHookHint: object.customHookHint.trim(),
      reasonVi: object.reasonVi.trim(),
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "AI gợi ý Hook & Tên chiến dịch thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

