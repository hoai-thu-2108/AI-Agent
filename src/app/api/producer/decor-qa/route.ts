import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { products } from "@/db/schema";
import {
  AI_MODELS,
  buildGenAiThinkingConfig,
  getRecommendedMaxOutputTokens,
  runWithKeyAndModelFallback,
} from "@/lib/ai/clients";
import { isDecorCampaign, resolveDecorConfig } from "@/lib/decor-blueprints";
import { fetchMediaAsBase64 } from "@/lib/storage";
import type { DecorQaReport, ProductAnalysis } from "@/types/agent";

export const maxDuration = 60;

const DecorQaSchema = z.object({
  overallScore: z.number().min(0).max(100),
  passed: z.boolean(),
  productLockScore: z.number().min(0).max(100),
  tripodLockScore: z.number().min(0).max(100),
  realismMouthScore: z.number().min(0).max(100),
  textSafetyScore: z.number().min(0).max(100),
  issues: z.array(z.string()).default([]),
  verdict: z.string(),
  fixPrompt: z.string().optional().nullable(),
});

function parseStructuredJson<S extends z.ZodTypeAny>(rawText: string, schema: S): z.infer<S> {
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const first = candidate.indexOf("{");
  const last = candidate.lastIndexOf("}");
  const slice = first >= 0 && last > first ? candidate.slice(first, last + 1) : candidate;
  return schema.parse(JSON.parse(slice));
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { productId?: number };
    const productId = Number(body.productId);
    if (!Number.isInteger(productId) || productId <= 0) {
      return NextResponse.json({ error: "Thiếu productId hợp lệ." }, { status: 400 });
    }

    const db = getDb();
    const [product] = await db
      .select()
      .from(products)
      .where(eq(products.id, productId))
      .limit(1);

    if (!product || !product.analysis || !isDecorCampaign(product)) {
      return NextResponse.json(
        { error: "Không tìm thấy chiến dịch Decor hợp lệ." },
        { status: 404 }
      );
    }

    const cfg = resolveDecorConfig(product.analysis);
    const uploadedSlots = (cfg.keyframeSlots ?? []).filter((s) => Boolean(s.imageUrl));
    if (uploadedSlots.length < 2) {
      return NextResponse.json(
        { error: "Cần tải lên ít nhất 2 ảnh keyframe (Start & End) trước khi chấm Vision QA." },
        { status: 400 }
      );
    }

    const parts: Array<
      { text: string } | { inlineData: { mimeType: string; data: string } }
    > = [];

    const isFlower = cfg.subNiche === "flower_vase";
    parts.push({
      text: `Bạn là Agent QA Vision chuyên kiểm định bộ ảnh Keyframe cho video AI ${isFlower ? "Cắm hoa" : "Decor nhà cửa"} (Before -> After).

Sản phẩm gốc cần khóa: "${product.name}" (${product.analysis.englishProductLockPrompt})

Hãy đối chiếu ảnh sản phẩm gốc (nếu có) với chuỗi ảnh Keyframe theo thứ tự thời gian đã đính kèm, chấm điểm 0–100 cho đúng 4 tiêu chí:
1. productLockScore: Hình dáng, kích thước, màu sắc, chất liệu miệng/thân sản phẩm có khớp ảnh gốc không?
2. tripodLockScore: Các ảnh trong chuỗi (Ảnh 1 → Ảnh 2 → Ảnh 3) có giữ CỐ ĐỊNH 100% góc máy tripod, vị trí mặt bàn/tường và ánh sáng không? (Nếu bị zoom/lệch góc máy phải trừ nặng!)
3. realismMouthScore: ${isFlower ? "Gốc cành có cắm gọn tự nhiên vào trong miệng bình không (không lộ xốp cắm hoa, không cảm giác cắt dán giả, không tự bịa thêm lá che miệng bình một cách gượng gạo)?" : "Bố cục decor có chân thực, bóng đổ tiếp xúc tự nhiên, không bị lơ lửng giả AI không?"}
4. textSafetyScore: Có bị dính chữ tiếng Việt nhỏ méo mó, logo, watermark hay giao diện Shopee sót lại không? (Sạch hoàn toàn = 95–100).

overallScore >= 82 và không có lỗi lệch góc máy nghiêm trọng thì passed = true.
Trả về JSON thuần theo schema:
{
  "overallScore": 88,
  "passed": true,
  "productLockScore": 90,
  "tripodLockScore": 88,
  "realismMouthScore": 86,
  "textSafetyScore": 95,
  "issues": ["Liệt kê lỗi cụ thể bằng tiếng Việt nếu có"],
  "verdict": "Nhận xét ngắn gọn 1-2 câu bằng tiếng Việt",
  "fixPrompt": "Câu lệnh sửa ngắn gọn tiếng Việt/Anh nếu chưa đạt (null nếu đã đạt)"
}`,
    });

    // Attach original product reference image first if available
    const originalImgUrl = product.imageUrls?.[0];
    if (originalImgUrl) {
      try {
        const refImg = await fetchMediaAsBase64(originalImgUrl);
        parts.push({ text: "REFERENCE: Original Product Photo:" });
        parts.push({ inlineData: { mimeType: refImg.mimeType, data: refImg.data } });
      } catch {
        // Continue QA even if product ref cannot be fetched
      }
    }

    // Attach uploaded keyframe slots in timeline order
    for (const slot of uploadedSlots) {
      if (!slot.imageUrl) continue;
      const img = await fetchMediaAsBase64(slot.imageUrl);
      parts.push({ text: `KEYFRAME SLOT ${slot.slotNumber} (${slot.labelVi}):` });
      parts.push({ inlineData: { mimeType: img.mimeType, data: img.data } });
    }

    const result = await runWithKeyAndModelFallback<z.infer<typeof DecorQaSchema>>(
      "creative",
      AI_MODELS.standard,
      async (ai, modelId, signal) => {
        const response = await ai.models.generateContent({
          model: modelId,
          contents: [{ role: "user", parts }],
          config: {
            responseMimeType: "application/json",
            maxOutputTokens: getRecommendedMaxOutputTokens("standard"),
            thinkingConfig: buildGenAiThinkingConfig(modelId, "standard"),
            abortSignal: signal,
          },
        });
        return parseStructuredJson(response.text || "", DecorQaSchema);
      },
      {
        label: "Decor-VisionQA",
        agentId: "creative_director",
        perModelTimeoutMs: 16_000,
        totalBudgetMs: 42_000,
        modalities: ["text", "image"],
      }
    );

    const qaReport: DecorQaReport = {
      ...result,
      checkedAt: new Date().toISOString(),
    };

    const nextAnalysis: ProductAnalysis = {
      ...product.analysis,
      decorConfig: {
        ...cfg,
        decorQaReport: qaReport,
      },
    };

    await db
      .update(products)
      .set({ analysis: nextAnalysis })
      .where(eq(products.id, productId));

    return NextResponse.json({ qaReport });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Chấm Vision QA Decor thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

