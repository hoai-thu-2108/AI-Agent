import { generateObject } from "ai";
import { z } from "zod";
import { AI_MODELS, getGoogleProvider, runWithModelFallback } from "./clients";
import { getSocialPolicyCroSkill } from "./skills";
import type { ProductAnalysis, SocialPostData } from "@/types/agent";

const SocialPostSchema = z.object({
  tiktokHook: z.string().describe("Câu hook cực ngắn, cuốn hút cho dòng đầu caption TikTok"),
  tiktokCaption: z
    .string()
    .describe("Caption TikTok ngắn gọn, tự nhiên kiểu KOC thời trang Việt Nam (2-4 dòng)"),
  tiktokHashtags: z
    .array(z.string())
    .min(5)
    .max(8)
    .describe("5-8 hashtag tiếng Việt + ngách thời trang (có dấu # ở đầu)"),
  tiktokCta: z.string().describe("CTA kêu gọi bấm giỏ hàng vàng / bình luận tư vấn size"),
  facebookPost: z
    .string()
    .describe(
      "Bài đăng Facebook Reels/Post dài hơn, có tâm kiểu review thật, chia đoạn thoáng, nhấn mạnh chất liệu/form/phối đồ"
    ),
  facebookFirstComment: z
    .string()
    .describe(
      "Mẫu bình luận đầu tiên để tự gắn link mua hàng Shopee/TikTok (có sẵn placeholder [DÁN LINK TẠI ĐÂY])"
    ),
});

export async function generateSocialContent(params: {
  productName: string;
  price?: string | null;
  sourceUrl?: string | null;
  analysis: ProductAnalysis;
  aestheticStyle: string;
  hook3s: string;
  cta: string;
  conceptSummary: string;
}): Promise<SocialPostData> {
  const google = getGoogleProvider();

  const { object } = await runWithModelFallback(
    AI_MODELS.text,
    (modelId, signal) =>
      generateObject({
        model: google(modelId),
        maxRetries: 0,
        abortSignal: signal,
        schema: SocialPostSchema,
        prompt: `Bạn là Agent 05 — Chuyên gia viết Content bán hàng Thời trang trên TikTok & Facebook Việt Nam.
Dựa trên thông tin sản phẩm và kịch bản video dưới đây, hãy viết bộ content tự nhiên, gần gũi như KOC review thật (tránh văn phong quảng cáo cứng nhắc).

- Tên sản phẩm: ${params.productName}
- Giá tham khảo: ${params.price || "Chưa nêu"}
- Link gốc (nếu có): ${params.sourceUrl || "[DÁN LINK TẠI ĐÂY]"}
- Phong cách video: ${params.aestheticStyle}
- Concept video: ${params.conceptSummary}
- Hook 3s trong video: ${params.hook3s}
- CTA định hướng: ${params.cta}
- USP nổi bật: ${params.analysis.usp.join("; ")}
- Chất liệu & form dáng: ${params.analysis.materialEstimate} | ${params.analysis.silhouetteAndFit}
- Tệp khách hàng: ${params.analysis.targetAudience}

${getSocialPolicyCroSkill()}`,
      }),
    { label: "Agent05-SocialWriter", perModelTimeoutMs: 18_000 }
  );

  return object;
}

