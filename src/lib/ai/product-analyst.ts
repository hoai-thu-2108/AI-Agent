import { generateObject } from "ai";
import { z } from "zod";
import { AI_MODELS, getGoogleProvider, runWithModelFallback } from "./clients";
import { getFashionSpecSkill } from "./skills";
import { fetchMediaAsBase64 } from "@/lib/storage";
import type { ProductAnalysis, ProductCategory } from "@/types/agent";

const RecommendedConceptSchema = z.object({
  title: z
    .string()
    .describe("Tên combo ngắn gọn dễ hiểu, VD: Try-on + Đi cà phê · Korean Minimalist"),
  format: z.enum([
    "fashion_try_on",
    "product_review",
    "outfit_transformation",
    "product_showcase",
  ]),
  scenario: z.enum([
    "koc_home",
    "cafe",
    "street",
    "office",
    "travel",
    "date_night",
    "minimal_studio",
  ]),
  creativeStyle: z.enum([
    "korean_minimalist",
    "natural_ugc",
    "luxury_editorial",
    "cinematic_fashion",
    "cute_girly",
    "streetwear_y2k",
  ]),
  matchScore: z
    .number()
    .int()
    .min(75)
    .max(98)
    .describe("Điểm mức độ phù hợp tương đối (75-98) để xếp hạng ưu tiên"),
  reason: z
    .string()
    .describe("1 câu giải thích thực tế bằng tiếng Việt tại sao tổ hợp này hợp với sản phẩm và dễ viral"),
});

const ProductAnalysisSchema = z.object({
  summary: z.string().describe("Tóm tắt ngắn gọn sản phẩm bằng tiếng Việt (2-3 câu)"),
  garmentType: z.string().describe("Loại sản phẩm cụ thể, VD: Váy midi hoa nhí cổ vuông, Giày sneaker đế độn..."),
  colorPalette: z.array(z.string()).describe("Các màu sắc chính xác xuất hiện trên sản phẩm"),
  materialEstimate: z.string().describe("Nhận định chất liệu vải/da/đế nhìn từ ảnh"),
  silhouetteAndFit: z.string().describe("Phom dáng, độ ôm/rộng, chiều dài hoặc dáng giày"),
  patternAndDesignLock: z
    .array(z.string())
    .describe(
      "Danh sách chi tiết BẮT BUỘC GIỮ NGUYÊN 100%: họa tiết in/thêu, đường may, cổ áo, tay áo, cúc, khóa kéo, bèo nhún, logo, dây giày, kiểu đế..."
    ),
  priceSegment: z.string().describe("Phân khúc giá và góc tiếp cận giá (VD: bình dân dễ chốt, tầm trung đáng tiền...)"),
  targetAudience: z.string().describe("Đối tượng khách hàng mục tiêu phù hợp nhất"),
  usp: z.array(z.string()).describe("3-5 điểm bán hàng nổi bật nhất (USP)"),
  painPointsSolved: z.array(z.string()).describe("Nỗi đau/nhu cầu thời trang sản phẩm giải quyết được (che khuyết điểm, hack dáng, dễ phối...)"),
  recommendedAesthetics: z
    .array(z.string())
    .describe("2-3 phong cách phù hợp nhất từ: Korean Minimalist, Natural UGC, Luxury Editorial, Cinematic Fashion, Cute & Girly, Streetwear / Y2K"),
  recommendedConcepts: z
    .array(RecommendedConceptSchema)
    .length(3)
    .describe(
      "Đề xuất đúng 3 tổ hợp Concept (Format × Bối cảnh × Phong cách) phù hợp nhất cho sản phẩm này, sắp xếp từ cao xuống thấp theo matchScore, các bối cảnh nên đa dạng nhau."
    ),
  reviewAngles: z.array(z.string()).describe("3 góc review thực tế, dễ viral trên TikTok/Reels"),
  englishProductLockPrompt: z
    .string()
    .describe(
      "Hyper-accurate English visual specification (70-110 words) describing the EXACT garment/footwear colors, prints, patterns, seams, neckline, buttons, fabric drape, and structural lines so AI image/video generators preserve 100% fidelity."
    ),
});

export async function analyzeProductWithVision(params: {
  name: string;
  category: ProductCategory;
  price?: string | null;
  notes?: string | null;
  imageUrls: string[];
}): Promise<ProductAnalysis> {
  const google = getGoogleProvider();
  const images = await Promise.all(
    params.imageUrls.slice(0, 3).map((url) => fetchMediaAsBase64(url))
  );

  const categoryLabel =
    params.category === "dress"
      ? "Váy / Đầm"
      : params.category === "footwear"
        ? "Giày dép"
        : "Quần áo thời trang";

  const { object } = await runWithModelFallback(
    AI_MODELS.text,
    (modelId, signal) =>
      generateObject({
        model: google(modelId),
        maxRetries: 0,
        abortSignal: signal,
        schema: ProductAnalysisSchema,
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text: `Bạn là Agent 02 — Chuyên gia Phân tích Sản phẩm Thời trang & Thị trường (Shopee/TikTok Việt Nam).
Hãy quan sát thật kỹ các ảnh sản phẩm đính kèm và phân tích chính xác (tuyệt đối không bịa đặt chi tiết không có trong ảnh).

Thông tin người dùng cung cấp:
- Tên sản phẩm: ${params.name}
- Nhóm hàng: ${categoryLabel}
- Giá bán: ${params.price || "Chưa cung cấp"}
- Ghi chú thêm: ${params.notes || "Không có"}

Nhiệm vụ quan trọng nhất:
1. Liệt kê cực kỳ chi tiết các yếu tố trong "patternAndDesignLock" (họa tiết, đường cắt may, cổ áo, tay áo, cúc, khóa, nếp gấp, logo, dáng mũi/đế giày...) để làm chuẩn khóa thiết kế cho các agent tạo ảnh/video sau này.
2. Viết "englishProductLockPrompt" bằng tiếng Anh sắc nét, mô tả đúng 100% sản phẩm thật trong ảnh để đưa vào prompt Try-on & Veo 3.

${getFashionSpecSkill(params.category)}`,
              },
              ...images.map((img) => ({
                type: "image" as const,
                image: `data:${img.mimeType};base64,${img.data}`,
              })),
            ],
          },
        ],
      }),
    { label: "Agent02-ProductAnalyst", perModelTimeoutMs: 18_000 }
  );

  return object;
}

