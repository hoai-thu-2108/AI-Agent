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

const RecommendedStylingItemSchema = z.object({
  slot: z.enum(["inner_top", "bottom", "shoes", "bag", "accessory", "other"]),
  name: z
    .string()
    .describe("Tên món đồ phối kèm ngắn gọn bằng tiếng Việt (VD: Áo thun gân trắng cổ tròn, Quần suông ống rộng kem...)"),
  englishVisualLock: z
    .string()
    .describe(
      "Concise English visual description (10-18 words) to lock this styling item cleanly in 4K Try-on prompts"
    ),
  searchKeyword: z
    .string()
    .describe("Từ khóa tiếng Việt chuẩn để tìm đúng món đồ này trên TikTok Shop / Shopee"),
});

const ProductAnalysisSchema = z.object({
  summary: z.string().describe("Tóm tắt ngắn gọn sản phẩm bằng tiếng Việt (2-3 câu), tuyệt đối bám sát thông số gốc, không suy diễn"),
  garmentType: z.string().describe("Loại sản phẩm chính xác theo thông số sàn & ảnh gốc (VD: Áo khoác kaki cổ bẻ dáng vừa, Váy midi cổ vuông...). CẤM tự gán 'croptop' hoặc thuộc tính không có trong thông số gốc"),
  colorPalette: z.array(z.string()).describe("Các màu sắc chính xác xuất hiện trên sản phẩm"),
  availableColors: z
    .array(z.string())
    .describe(
      "Danh sách các phân loại MÀU SẮC của sản phẩm trích xuất từ mô tả sàn / bảng màu / ảnh (VD: ['Nâu', 'Be Sáng', 'Đen', 'Vàng Bơ']). Nếu chỉ thấy 1 màu, trả về mảng 1 phần tử màu chính xác đó."
    ),
  exactDimensions: z
    .string()
    .describe(
      "Thông số kích thước / chiều dài / chiều rộng / size trích xuất CHÍNH XÁC từ mô tả gốc hoặc ảnh chụp bảng size (VD: 'Dài áo 58cm, Ngực 104cm, Freesize <58kg'). Nếu không có số đo gốc, ghi rõ: 'Chưa có thông số đo cụ thể từ sàn' — TUYỆT ĐỐI KHÔNG tự bịa số đo."
    ),
  materialEstimate: z.string().describe("Chất liệu vải/da/đế ưu tiên lấy đúng từ mô tả gốc (nếu có) và đối chiếu ảnh"),
  silhouetteAndFit: z.string().describe("Phom dáng, độ ôm/rộng, chiều dài thực tế bám sát 100% thông số gốc & ảnh (CẤM tự ý đổi dáng thường thành croptop hay dáng ôm thành dáng rộng)"),
  patternAndDesignLock: z
    .array(z.string())
    .describe(
      "Danh sách chi tiết BẮT BUỘC GIỮ NGUYÊN 100%: họa tiết in/thêu, đường may, cổ áo, tay áo, cúc, khóa kéo, bèo nhún, logo, dây giày, kiểu đế..."
    ),
  priceSegment: z.string().describe("Phân khúc giá và góc tiếp cận giá (VD: bình dân dễ chốt, tầm trung đáng tiền...)"),
  targetAudience: z.string().describe("Đối tượng khách hàng mục tiêu phù hợp nhất"),
  usp: z.array(z.string()).describe("3-5 điểm bán hàng nổi bật nhất (USP) dựa trên sự thật sản phẩm"),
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
  recommendedStyling: z
    .array(RecommendedStylingItemSchema)
    .min(2)
    .max(4)
    .describe(
      "AI Stylist đề xuất 3-4 món đồ phối kèm thời trang (áo trong, quần/chân váy, giày, túi xách, phụ kiện) hợp gu KOC nữ 1m67-48kg để bộ outfit lên ảnh 4K cực có gu và gắn thêm giỏ hàng Affiliate. KHÔNG lặp lại sản phẩm chính."
    ),
  reviewAngles: z.array(z.string()).describe("3 góc review thực tế, dễ viral trên TikTok/Reels"),
  englishProductLockPrompt: z
    .string()
    .describe(
      "Hyper-accurate English visual specification (70-110 words) describing the EXACT garment/footwear colors, prints, patterns, seams, neckline, buttons, fabric drape, exact length/silhouette (strictly matching source specs), and structural lines so AI image/video generators preserve 100% fidelity."
    ),
});

export async function analyzeProductWithVision(params: {
  name: string;
  category: ProductCategory;
  price?: string | null;
  notes?: string | null;
  sourceSpecText?: string | null;
  specImageUrls?: string[];
  imageUrls: string[];
}): Promise<ProductAnalysis> {
  const google = getGoogleProvider();
  const productImages = await Promise.all(
    params.imageUrls.slice(0, 3).map((url) => fetchMediaAsBase64(url))
  );
  const specImages = await Promise.all(
    (params.specImageUrls ?? []).slice(0, 2).map((url) => fetchMediaAsBase64(url))
  );
  const images = [...productImages, ...specImages];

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
- THÔNG SỐ & MÔ TẢ GỐC TỪ SÀN (SOURCE OF TRUTH — BẮT BUỘC TUÂN THỦ TUYỆT ĐỐI):
${params.sourceSpecText?.trim() || "(Người dùng chưa dán text thông số — chỉ đối chiếu ảnh sản phẩm & ảnh chụp bảng size/bảng màu đính kèm nếu có)"}
${specImages.length > 0 ? `- Có đính kèm ${specImages.length} ảnh chụp màn hình bảng size / bảng phân loại màu từ sàn ở cuối danh sách ảnh — HÃY ĐỌC KỸ OCR CHÍNH XÁC từng chữ và từng màu.` : ""}

QUY TẮC KHÓA SỰ THẬT (ANTI-HALLUCINATION — CẤM SUY DIỄN):
1. TUYỆT ĐỐI KHÔNG tự ý thêm bớt hoặc bịa thuộc tính không có trong thông số gốc và ảnh (VD: nếu thông số sàn không ghi áo "croptop" hay "dáng ngắn" thì CẤM tuyệt đối tự gán là croptop; không tự bịa số đo chiều dài/chiều rộng nếu bảng size không ghi).
2. Trích xuất chính xác "availableColors" (các phân loại màu của sản phẩm) và "exactDimensions" (số đo/size thật từ mô tả hoặc ảnh bảng size).
3. Liệt kê cực kỳ chi tiết các yếu tố trong "patternAndDesignLock" (họa tiết, đường cắt may, cổ áo, tay áo, cúc, khóa, nếp gấp, logo, dáng mũi/đế giày...) để làm chuẩn khóa thiết kế cho các agent tạo ảnh/video sau này.
4. Viết "englishProductLockPrompt" bằng tiếng Anh sắc nét, mô tả đúng 100% sản phẩm thật trong ảnh & thông số gốc để đưa vào prompt Try-on & Veo 3.
5. Đóng vai AI Stylist: đề xuất 3-4 món trong "recommendedStyling" (quần/chân váy, áo mặc trong, giày, túi xách hoặc phụ kiện) thật có gu, hợp phối với sản phẩm chính cho KOC nữ cao 1m67 - 48kg.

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

