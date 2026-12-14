import { NextResponse } from "next/server";
import { generateObject } from "ai";
import { z } from "zod";
import {
  AI_MODELS,
  getGeminiKeyPool,
  getGoogleProvider,
  getTextFallbackModels,
} from "@/lib/ai/clients";
import type {
  AutoEditTextPosition,
  AutoEditTextPreset,
} from "@/lib/ai/skills/auto-edit-pacing.skill";

export const maxDuration = 60;

interface SegmentPayload {
  index: number;
  startSec: number;
  endSec: number;
  thumbnailDataUrl: string;
}

const VALID_PRESETS: AutoEditTextPreset[] = [
  "tiktok_pill",
  "viral_yellow",
  "minimal_editorial",
  "glass_blur",
  "fashion_serif",
  "pastel_sticker",
  "bold_pop",
];

const VALID_POSITIONS: AutoEditTextPosition[] = ["top", "center", "bottom"];

// Permissive Zod schema per Rule 11 — normalize/clamp deterministically after parsing
const textOverlayResponseSchema = z.object({
  summaryVi: z.string().optional().default(""),
  recommendedTextPreset: z.string().optional().default("tiktok_pill"),
  recommendedWatermarkText: z.string().optional().default("Xu 1m67 Phối Đồ ↓"),
  segments: z
    .array(
      z.object({
        index: z.number().optional(),
        text: z.string().optional().default(""),
        position: z.string().optional().default("top"),
        lookBadge: z.string().optional().default(""),
        reasonVi: z.string().optional().default(""),
      })
    )
    .optional()
    .default([]),
});

function isQuotaOrRateLimitError(error: unknown): boolean {
  const msg = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return (
    msg.includes("429") ||
    msg.includes("resource_exhausted") ||
    msg.includes("rate limit") ||
    msg.includes("quota")
  );
}

function isModelLevelFallbackError(error: unknown): boolean {
  const msg = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return (
    msg.includes("high demand") ||
    msg.includes("overloaded") ||
    msg.includes("unavailable") ||
    msg.includes("503") ||
    msg.includes("502") ||
    msg.includes("500") ||
    msg.includes("404") ||
    msg.includes("not found") ||
    msg.includes("timeout") ||
    msg.includes("timed out") ||
    msg.includes("abort") ||
    msg.includes("no object generated")
  );
}

function parseDataUrlToImagePart(dataUrl: string): {
  mimeType: string;
  base64: string;
} | null {
  const m = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(dataUrl.trim());
  if (!m) return null;
  return { mimeType: m[1], base64: m[2] };
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      productName?: string;
      briefFormat?: string | null;
      briefScenario?: string | null;
      existingSceneTitles?: string[];
      customInstruction?: string;
      segments?: SegmentPayload[];
    };

    const rawSegments = Array.isArray(body.segments) ? body.segments : [];
    if (rawSegments.length === 0) {
      return NextResponse.json(
        { error: "Thiếu danh sách phân cảnh cần phân tích." },
        { status: 400 }
      );
    }

    const segments = rawSegments.slice(0, 12);
    const productName = (body.productName || "Thời trang nữ").trim();
    const briefScenario = (body.briefScenario || "").trim();
    const briefFormat = (body.briefFormat || "").trim();
    const customInstruction = (body.customInstruction || "").trim();
    const existingSceneTitles = Array.isArray(body.existingSceneTitles)
      ? body.existingSceneTitles.filter(Boolean).slice(0, 10)
      : [];

    const segmentSummaryLines = segments
      .map(
        (s) =>
          `- Phân cảnh #${s.index}: từ ${Number(s.startSec).toFixed(1)}s đến ${Number(s.endSec).toFixed(1)}s (${Math.max(0.3, Number(s.endSec) - Number(s.startSec)).toFixed(1)}s)`
      )
      .join("\n");

    const promptText = `Bạn là Đạo diễn Text Overlay cho kênh TikTok thời trang nữ "Xu 1m67 Phối Đồ" (KOC Xu, 21 tuổi, 1m67 / 48kg, giọng văn Hà Nội tự nhiên, anti-hype, gần gũi, KHÔNG dùng từ sáo rỗng kiểu "siêu phẩm", "chấn động", "đỉnh nóc").

Người dùng đã tự cắt ghép sẵn 1 video 9:16 hoàn chỉnh về nhịp nhưng CHƯA có chữ.
Nhiệm vụ của bạn: Xem ảnh đại diện của TỪNG phân cảnh bên dưới và viết dòng text tiếng Việt hiển thị trên màn hình sao cho khớp từng bộ đồ / hoàn cảnh / mục đích sử dụng.

THÔNG TIN CHIẾN DỊCH (tham khảo nếu khớp hình ảnh):
- Tên sản phẩm / chiến dịch: ${productName}
${briefFormat ? `- Định dạng: ${briefFormat}` : ""}
${briefScenario ? `- Kịch bản / bối cảnh: ${briefScenario}` : ""}
${existingSceneTitles.length > 0 ? `- Các cảnh trong kịch bản gốc: ${existingSceneTitles.join(" | ")}` : ""}
${customInstruction ? `- Yêu cầu riêng từ người dùng (ƯU TIÊN CAO NHẤT): ${customInstruction}` : ""}

DANH SÁCH PHÂN CẢNH ĐÃ BẮT MỐC THỜI GIAN:
${segmentSummaryLines}

QUY TẮC VIẾT CHỮ CHUẨN TIKTOK KÊNH XU:
1. Mỗi phân cảnh PHẢI có 1 mục tương ứng theo đúng \`index\` (1..${segments.length}).
2. \`text\`: Ngắn gọn, súc tích 2–7 từ (tối đa 2 dòng ngắn, đọc lướt < 1.5 giây).
   - Nếu là cảnh mở đầu / cầm đồ / giới thiệu tổng quan: dùng hook ngắn kiểu \`"OOTD 1m67 48kg"\`, \`"Gợi ý phối đồ tuần này"\`, \`"1m67 48kg lên đồ"\`, hoặc theo đúng cảnh thấy trong ảnh.
   - Nếu là các cảnh mặc từng outfit / look cụ thể: đặt tiêu đề theo đúng phong cách & dịp mặc nhìn thấy trong ảnh — ví dụ: \`"Đi học thanh lịch"\`, \`"Đi hẹn hò cuối tuần"\`, \`"Đi cà phê tối giản"\`, \`"Đi làm gọn gàng"\`, \`"Dạo phố năng động"\`, \`"Đi tiệc nhẹ nhàng"\`... KHÔNG lặp lại y hệt nhau giữa các cảnh!
   - Nếu là cảnh cận chất liệu / chi tiết: nhấn điểm thật mắt thấy (vd: \`"Form ôm nhẹ tôn eo"\`, \`"Chất vải đứng form"\`).
   - Có thể bọc 1–2 từ khóa đắt giá bằng dấu \`*\` (vd: \`"Đi hẹn hò *cuối tuần*"\`) để làm nổi bật nhẹ, nhưng giữ thật tinh tế.
3. \`position\`: Chọn \`"top"\` (ưu tiên cho toàn thân để không che mặt & outfit), \`"center"\` (chỉ dùng cho cảnh Intro / tiêu đề mở màn ngắn nếu thoáng), hoặc \`"bottom"\` (khi phần trên quá chật).
4. \`lookBadge\`:
   - Với các cảnh KOC đang mặc 1 outfit/Look rõ ràng: đặt dạng \`"OOTD | LOOK 1"\`, \`"OOTD | LOOK 2"\`, \`"OOTD | LOOK 3"\`... tăng dần theo từng bộ đồ khác nhau (nếu 2 cảnh liên tiếp mặc CÙNG 1 bộ đồ thì giữ cùng số LOOK).
   - Với cảnh mở đầu chưa lên đồ (cầm móc/ôm đồ/intro chữ) hoặc cảnh cận chi tiết không phải đổi look mới: để chuỗi rỗng \`""\`.
5. \`recommendedTextPreset\`: chọn 1 trong: \`"tiktok_pill"\`, \`"viral_yellow"\`, \`"minimal_editorial"\`, \`"glass_blur"\`, \`"fashion_serif"\`, \`"pastel_sticker"\`, \`"bold_pop"\`.
6. \`recommendedWatermarkText\`: mặc định \`"Xu 1m67 Phối Đồ ↓"\` (hoặc \`"Tủ đồ của Xu ↓"\` nếu người dùng yêu cầu).
7. \`reasonVi\`: 1 câu ngắn tiếng Việt mô tả bạn thấy gì trong khung hình đó.`;

    const contentParts: Array<
      | { type: "text"; text: string }
      | { type: "image"; image: Buffer; mimeType?: string }
    > = [{ type: "text", text: promptText }];

    for (const seg of segments) {
      contentParts.push({
        type: "text",
        text: `Ảnh đại diện Phân cảnh #${seg.index} (${Number(seg.startSec).toFixed(1)}s–${Number(seg.endSec).toFixed(1)}s):`,
      });
      const parsed = parseDataUrlToImagePart(seg.thumbnailDataUrl || "");
      if (parsed) {
        contentParts.push({
          type: "image",
          image: Buffer.from(parsed.base64, "base64"),
          mimeType: parsed.mimeType,
        });
      }
    }

    const keyPool = getGeminiKeyPool("editor");
    const modelCandidates = Array.from(
      new Set([AI_MODELS.text, ...getTextFallbackModels()])
    );
    // 9s for first 2 heavier models + 12s for 2 fast lite models (9+9+12+12 = 42s <= 45s budget < 60s Vercel Hobby cap)
    const totalBudgetMs = 45_000;
    const deadline = Date.now() + totalBudgetMs;

    let result: z.infer<typeof textOverlayResponseSchema> | null = null;
    let lastError: unknown = null;

    outer: for (let mIdx = 0; mIdx < modelCandidates.length; mIdx++) {
      const modelId = modelCandidates[mIdx];
      const isLiteModel = modelId.toLowerCase().includes("lite");
      const perModelTimeoutMs = isLiteModel ? 12_000 : 9_000;

      for (let kIdx = 0; kIdx < keyPool.length; kIdx++) {
        const remainingMs = deadline - Date.now();
        if (remainingMs < 3_500) {
          console.warn(
            `[text-overlay-director] Total time budget (${totalBudgetMs}ms) exhausted.`
          );
          break outer;
        }
        const apiKey = keyPool[kIdx];
        const attemptTimeoutMs = Math.min(perModelTimeoutMs, remainingMs);
        try {
          const provider = getGoogleProvider("editor", apiKey);
          const out = await generateObject({
            model: provider(modelId),
            schema: textOverlayResponseSchema,
            maxRetries: 0,
            abortSignal: AbortSignal.timeout(attemptTimeoutMs),
            messages: [
              {
                role: "user",
                content: contentParts,
              },
            ],
          });
          result = out.object;
          break outer;
        } catch (err) {
          lastError = err;
          const isQuota = isQuotaOrRateLimitError(err);
          const isModelErr = isModelLevelFallbackError(err);
          const errSnippet = err instanceof Error ? err.message.slice(0, 120) : String(err);

          // Rotate API key ONLY for per-key quota/rate-limit (429) errors
          if (isQuota && kIdx < keyPool.length - 1) {
            console.warn(
              `[text-overlay-director] Key#${kIdx + 1} / "${modelId}" quota/429 (${errSnippet}). Rotating key...`
            );
            continue;
          }

          // For 503 High Demand / Timeout / 404 / No object generated (or last key on 429), jump straight to next model
          if ((isModelErr || isQuota) && mIdx < modelCandidates.length - 1) {
            console.warn(
              `[text-overlay-director] Model "${modelId}" failed (${errSnippet}). Jumping directly to next model...`
            );
            break;
          }

          throw err;
        }
      }
    }

    if (!result) {
      throw lastError instanceof Error
        ? lastError
        : new Error("Tất cả key và model Gemini dự phòng đều đang bận. Vui lòng thử lại sau.");
    }

    const recommendedTextPreset: AutoEditTextPreset = VALID_PRESETS.includes(
      result.recommendedTextPreset as AutoEditTextPreset
    )
      ? (result.recommendedTextPreset as AutoEditTextPreset)
      : "tiktok_pill";

    const recommendedWatermarkText =
      (result.recommendedWatermarkText || "").trim() || "Xu 1m67 Phối Đồ ↓";

    const byIndex = new Map<
      number,
      NonNullable<typeof result.segments>[number]
    >();
    for (const item of result.segments || []) {
      if (typeof item.index === "number") {
        byIndex.set(Math.round(item.index), item);
      }
    }

    const normalizedSegments = segments.map((seg, idx) => {
      const matched = byIndex.get(seg.index) ?? result.segments?.[idx];
      const rawPos = (matched?.position || "top").toLowerCase().trim();
      const position: AutoEditTextPosition = VALID_POSITIONS.includes(
        rawPos as AutoEditTextPosition
      )
        ? (rawPos as AutoEditTextPosition)
        : "top";

      const text = (matched?.text || "").trim() || (idx === 0 ? "OOTD 1m67 48kg" : `Look ${idx}`);
      const lookBadge = (matched?.lookBadge || "").trim();
      const reasonVi = (matched?.reasonVi || "").trim();

      return {
        index: seg.index,
        text,
        position,
        lookBadge,
        reasonVi,
      };
    });

    return NextResponse.json({
      summaryVi:
        (result.summaryVi || "").trim() ||
        `AI đã phân tích ${normalizedSegments.length} phân cảnh và đề xuất bộ chữ khớp từng trang phục.`,
      recommendedTextPreset,
      recommendedWatermarkText,
      segments: normalizedSegments,
    });
  } catch (err) {
    console.error("[text-overlay] Error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Không thể phân tích chữ cho video lúc này.",
      },
      { status: 500 }
    );
  }
}
