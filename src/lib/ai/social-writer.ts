import { generateObject } from "ai";
import { z } from "zod";
import {
  AI_MODELS,
  buildAiSdkGoogleOptions,
  getRecommendedMaxOutputTokens,
  runCloudflareStructuredObject,
  runWithModelFallback,
} from "./clients";
import { getSocialPolicyCroSkill } from "./skills";
import type {
  ProductAnalysis,
  SocialPostData,
  StylingAccessoryItem,
} from "@/types/agent";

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
  selectedColor?: string | null;
  stylingItems?: StylingAccessoryItem[];
  kocHeightCm?: number | null;
  kocWeightKg?: number | null;
  analysis: ProductAnalysis;
  aestheticStyle: string;
  hook3s: string;
  cta: string;
  conceptSummary: string;
  /** True when writing copy for a TikTok Photo Carousel Lookbook (swipeable still images, no video) */
  isPhotoCarousel?: boolean;
  /** True when writing copy for the standalone Faceless Decor & Flower Arrangement Fanpage */
  isDecor?: boolean;
}): Promise<SocialPostData> {
  const heightCm = params.kocHeightCm || 167;
  const weightKg = params.kocWeightKg || 48;
  const heightText = `${Math.floor(heightCm / 100)}m${String(heightCm % 100).padStart(2, "0")}`;
  const stylingCartLines = (params.stylingItems ?? [])
    .filter((s) => s.name?.trim())
    .map(
      (s) =>
        `- ${s.name}: ${s.affiliateUrl?.trim() || "[DÁN LINK PHỤ KIỆN TẠI ĐÂY]"}`
    )
    .join("\n");

  const formatHint = params.isPhotoCarousel
    ? `ĐỊNH DẠNG BÀI ĐĂNG (QUAN TRỌNG): Đây là bài đăng **Ảnh Lướt TikTok Photo Mode (Photo Carousel)** gồm nhiều tấm ảnh Look phối đồ — KHÔNG PHẢI video!
- Tuyệt đối KHÔNG dùng chữ "xem hết video", "clip này", "quay cho mọi người xem".
- Hãy viết hook & caption mời người xem **lướt qua từng ảnh** để xem các set phối đồ và bình luận số Look yêu thích (VD: "Lướt sang xem đủ bộ Look... 👉", "Team thích Look mấy comment cho Xu biết với nha").`
    : `- Phong cách video: ${params.aestheticStyle}
- Concept video: ${params.conceptSummary}
- Hook 3s trong video: ${params.hook3s}`;

  const socialPrompt = params.isDecor
    ? `Bạn là người thật đang quản trị một Fanpage Decor & Cắm Hoa trên Facebook Reels và TikTok Việt Nam.
Hãy viết caption **CỰC KỲ NGẮN GỌN, ĐỜI THƯỜNG, TỰ NHIÊN NHƯ NGƯỜI THẬT ĐĂNG REELS** — TUYỆT ĐỐI KHÔNG viết văn dài dòng kiểu AI!

QUY TẮC CHỐNG VĂN AI (BẮT BUỘC):
- **CẤM TUYỆT ĐỐI** các cụm từ sáo rỗng đậm mùi AI: "nâng tầm không gian sống", "có những ngày chỉ muốn ở nhà", "thư thái và gần gũi", "trở nên có hồn", "tuyệt tác", "bí quyết", "tĩnh lặng", "đừng quên lưu lại và chia sẻ cho người thân", "hãy cùng mình khám phá".
- **TUYỆT ĐỐI KHÔNG** nhắc tên "Xu", chiều cao/cân nặng hay thời trang.
- **Độ dài chuẩn FB Reels thực tế:**
  - \`facebookPost\`: Chỉ **2–3 câu ngắn (tổng 25–48 từ)** + 3–5 hashtag gọn ở cuối. Viết như lời khen thật, tự nhiên kiểu *"Mê cái màu men này quá..."*, *"Tết này không cần cầu kỳ, chỉ cần..."*, kết nhẹ nhàng tự nhiên (VD: *"Link bình mình để dưới bình luận nha!"* hoặc *"Lưu lại cuối tuần cắm thử nha mọi người 🌸"*).
  - \`tiktokHook\`: 1 câu ngắn 6–12 từ bắt mắt, đời thường.
  - \`tiktokCaption\`: 1–2 câu ngắn (15–30 từ), tự nhiên, không văn vở.
  - \`facebookFirstComment\`: Chỉ 1 câu ngắn dẫn link (VD: "Link bình hoa mình cắm trong clip đây nha 👇") — ${params.sourceUrl?.trim() ? `chèn trực tiếp link thật "${params.sourceUrl.trim()}" và TUYỆT ĐỐI KHÔNG viết chữ "[DÁN LINK TẠI ĐÂY]".` : `để placeholder [DÁN LINK TẠI ĐÂY].`}

THÔNG TIN SẢN PHẨM:
- Sản phẩm chính: ${params.productName}
- Giá tham khảo: ${params.price || "Chưa nêu"}
- Link sản phẩm chính: ${params.sourceUrl || "[DÁN LINK TẠI ĐÂY]"}
${stylingCartLines ? `- Phụ kiện đi kèm:\n${stylingCartLines}` : ""}
- Chủ đề / Bối cảnh: ${params.aestheticStyle} · ${params.conceptSummary}
- Hook gợi ý: ${params.hook3s}

VÍ DỤ VĂN PHONG THẬT CẦN HỌC THEO (không copy y nguyên):
- "Bình gốm mộc cắm tuyết mai nhìn dịu mắt thật sự, để góc nào trong nhà cũng thấy Tết về sớm 🌸 Link bình mình để dưới bình luận nha!"
- "Tết này chẳng cần bày biện cầu kỳ, một bình hoa đơn giản vậy thôi là đủ sáng cả góc phòng khách rồi ✨ Ai cần link bình xem dưới bình luận nhé!"`
    : `Bạn là Agent 05 — Chuyên gia viết Content bán hàng Thời trang trên TikTok & Facebook Việt Nam.
Dựa trên thông tin sản phẩm và ${params.isPhotoCarousel ? "bộ ảnh Lookbook" : "kịch bản video"} dưới đây, hãy viết bộ content tự nhiên, gần gũi như KOC review thật (tránh văn phong quảng cáo cứng nhắc).

- Chỉ số KOC thật (KHÓA CỨNG, CẤM viết sai thành 1m52/nấm lùn): cao ${heightText} – ${weightKg}kg
- Tên sản phẩm chính: ${params.productName}${params.selectedColor ? ` (Màu: ${params.selectedColor})` : ""}
- Giá tham khảo: ${params.price || "Chưa nêu"}
- Link gốc sản phẩm chính: ${params.sourceUrl || "[DÁN LINK TẠI ĐÂY]"}
${stylingCartLines ? `- Danh sách đồ phối kèm gắn thêm giỏ hàng (đưa gọn vào facebookFirstComment):\n${stylingCartLines}` : ""}
${formatHint}
- Chủ đề / Concept: ${params.conceptSummary}
- CTA định hướng: ${params.cta}
- USP nổi bật: ${params.analysis.usp.join("; ")}
- Chất liệu & form dáng thật (không bịa): ${params.analysis.materialEstimate} | ${params.analysis.silhouetteAndFit}
- Tệp khách hàng: ${params.analysis.targetAudience}

${getSocialPolicyCroSkill()}`;

  const { object } = await runWithModelFallback(
    AI_MODELS.lite,
    (modelId, signal, googleProvider) =>
      generateObject({
        model: googleProvider(modelId),
        maxRetries: 0,
        maxTokens: getRecommendedMaxOutputTokens("lite"),
        providerOptions: buildAiSdkGoogleOptions(modelId, "lite"),
        abortSignal: signal,
        schema: SocialPostSchema,
        prompt: socialPrompt,
      }),
    {
      label: "Agent05-SocialWriter",
      agentId: "social_writer",
      tier: "lite",
      perModelTimeoutMs: 14_000,
      modalities: ["text"],
      cloudflareFallback: (cfModelId, signal) =>
        runCloudflareStructuredObject({
          modelId: cfModelId,
          schema: SocialPostSchema,
          prompt: socialPrompt,
          maxOutputTokens: getRecommendedMaxOutputTokens("lite"),
          signal,
          label: "Agent05-SocialWriter",
        }),
    }
  );

  // Deterministic guarantee: ensure real product & styling affiliate URLs are always present in facebookFirstComment
  let finalFirstComment = object.facebookFirstComment.trim();
  const mainUrl = params.sourceUrl?.trim();
  if (mainUrl) {
    // Strip leftover template placeholder when real URL exists
    finalFirstComment = finalFirstComment
      .replace(/\[DÁN LINK TẠI ĐÂY\]/gi, "")
      .replace(/:\s*$/gm, "")
      .trim();
  }
  const missingLinks: string[] = [];
  if (mainUrl && !finalFirstComment.includes(mainUrl)) {
    missingLinks.push(`• ${params.productName}: ${mainUrl}`);
  }
  for (const item of params.stylingItems ?? []) {
    const url = item.affiliateUrl?.trim();
    if (url && !finalFirstComment.includes(url)) {
      missingLinks.push(`• ${item.name || "Đồ phối kèm"}: ${url}`);
    }
  }
  if (missingLinks.length > 0) {
    const linkHeader = params.isDecor
      ? "Link sản phẩm trong clip:"
      : "Link đồ Xu mặc trong video:";
    finalFirstComment = `${finalFirstComment}\n${linkHeader}\n${missingLinks.join("\n")}`;
  }

  return {
    ...object,
    facebookFirstComment: finalFirstComment,
  };
}

