import { generateObject } from "ai";
import { z } from "zod";
import {
  AI_MODELS,
  buildAiSdkGoogleOptions,
  getGenAiClient,
  getRecommendedMaxOutputTokens,
  runCloudflareStructuredObject,
  runWithModelFallback,
} from "./clients";
import { getFashionSpecSkill } from "./skills";
import { fetchMediaAsBase64 } from "@/lib/storage";
import type { ProductAnalysis, ProductCategory, StylingAccessoryItem } from "@/types/agent";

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

  const analystPrompt = `Bạn là Agent 02 — Chuyên gia Phân tích Sản phẩm Thời trang & Thị trường (Shopee/TikTok Việt Nam).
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

${getFashionSpecSkill(params.category)}`;

  const { object } = await runWithModelFallback(
    "gemini-3-flash-preview",
    (modelId, signal, googleProvider) =>
      generateObject({
        model: googleProvider(modelId),
        maxRetries: 0,
        maxTokens: getRecommendedMaxOutputTokens("deep"),
        providerOptions: buildAiSdkGoogleOptions(modelId, "deep"),
        abortSignal: signal,
        schema: ProductAnalysisSchema,
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text: analystPrompt,
              },
              ...images.map((img) => ({
                type: "image" as const,
                image: `data:${img.mimeType};base64,${img.data}`,
              })),
            ],
          },
        ],
      }),
    {
      label: "Agent02-ProductAnalyst",
      agentId: "product_analyst",
      tier: "deep",
      fallbacks: ["gemini-3.6-flash", "gemini-3.8-flash", "gemini-4-hydrogen"],
      perModelTimeoutMs: 18_000,
      modalities: ["text", "image"],
      imageCount: images.length,
      cloudflareFallback: (cfModelId, signal) =>
        runCloudflareStructuredObject({
          modelId: cfModelId,
          schema: ProductAnalysisSchema,
          prompt: analystPrompt,
          images: images.map((img) => ({ mimeType: img.mimeType, base64: img.data })),
          maxOutputTokens: getRecommendedMaxOutputTokens("deep"),
          signal,
          label: "Agent02-ProductAnalyst",
        }),
    }
  );

  return object;
}

const StylingItemAnalysisSchema = z.object({
  refinedName: z
    .string()
    .describe(
      "Tên món đồ phối ngắn gọn, chính xác bằng tiếng Việt (VD: Giày Mary Jane da bóng đen quai ngang gót 3cm, Túi kẹp nách da nâu chocolate khóa vàng)"
    ),
  englishVisualLock: z
    .string()
    .describe(
      "Hyper-accurate English visual specification (25-45 words) locking EXACT color, material/finish, silhouette, length/cut, heel/sole/straps/hardware/closures, and key structural details so 4K Try-on & Veo 3 reproduce this exact companion item with 0% hallucination."
    ),
  searchKeyword: z
    .string()
    .describe("Từ khóa tiếng Việt ngắn gọn khớp đúng món đồ này trên sàn TMĐT"),
});

function decodeBasicHtmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function isSafePublicHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host.endsWith(".local") ||
      host.startsWith("127.") ||
      host.startsWith("10.") ||
      host.startsWith("192.168.") ||
      host === "0.0.0.0" ||
      host === "::1" ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host.startsWith("169.254.")
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function isLikelyGenericMarketplacePlaceholder(imageUrl: string): boolean {
  const lower = imageUrl.toLowerCase();
  return (
    lower.includes("tiktok-logo") ||
    lower.includes("tt_logo") ||
    lower.includes("favicon") ||
    lower.includes("shopee_logo") ||
    lower.includes("default_avatar") ||
    lower.endsWith(".svg")
  );
}

interface LinkMetadataResult {
  finalUrl: string;
  title?: string;
  description?: string;
  ogImageUrl?: string;
  blocked?: boolean;
}

async function fetchMarketplaceLinkMetadata(url: string): Promise<LinkMetadataResult> {
  if (!isSafePublicHttpUrl(url)) {
    return { finalUrl: url, blocked: true };
  }
  try {
    const res = await fetch(url, {
      method: "GET",
      redirect: "follow",
      signal: AbortSignal.timeout(6500),
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "vi-VN,vi;q=0.9,en;q=0.8",
      },
    });
    const finalUrl = res.url || url;
    if (!res.ok) {
      return { finalUrl, blocked: true };
    }
    const contentType = res.headers.get("content-type") || "";
    if (!contentType.includes("text/html") && !contentType.includes("application/xhtml")) {
      return { finalUrl, blocked: true };
    }
    const html = (await res.text()).slice(0, 120_000);

    const extractMeta = (attr: string, key: string): string | undefined => {
      const re1 = new RegExp(
        `<meta[^>]+${attr}=["']${key}["'][^>]+content=["']([^"']+)["']`,
        "i"
      );
      const re2 = new RegExp(
        `<meta[^>]+content=["']([^"']+)["'][^>]+${attr}=["']${key}["']`,
        "i"
      );
      const match = html.match(re1) || html.match(re2);
      return match?.[1] ? decodeBasicHtmlEntities(match[1]) : undefined;
    };

    const titleTag = html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1];
    const ogTitle = extractMeta("property", "og:title") || extractMeta("name", "twitter:title");
    const ogDesc =
      extractMeta("property", "og:description") ||
      extractMeta("name", "description") ||
      extractMeta("name", "twitter:description");
    const rawOgImage =
      extractMeta("property", "og:image") || extractMeta("name", "twitter:image");

    const title = (ogTitle || (titleTag ? decodeBasicHtmlEntities(titleTag) : "")).trim();
    const isGenericGate =
      !title ||
      /^(tiktok|shopee|log in|login|verify|captcha|access denied|robot|just a moment)/i.test(
        title
      );

    const ogImageUrl =
      rawOgImage &&
      isSafePublicHttpUrl(rawOgImage) &&
      !isLikelyGenericMarketplacePlaceholder(rawOgImage)
        ? rawOgImage
        : undefined;

    return {
      finalUrl,
      title: isGenericGate ? undefined : title,
      description: ogDesc && !isGenericGate ? ogDesc : undefined,
      ogImageUrl,
      blocked: isGenericGate && !ogImageUrl,
    };
  } catch {
    return { finalUrl: url, blocked: true };
  }
}

async function fetchExternalImageAsBase64(
  imageUrl: string
): Promise<{ data: string; mimeType: string } | null> {
  if (!isSafePublicHttpUrl(imageUrl)) return null;
  try {
    const res = await fetch(imageUrl, {
      redirect: "follow",
      signal: AbortSignal.timeout(5500),
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
      },
    });
    if (!res.ok) return null;
    const mimeType = (res.headers.get("content-type") || "").split(";")[0].trim();
    if (!mimeType.startsWith("image/")) return null;
    const arr = await res.arrayBuffer();
    if (arr.byteLength < 3000 || arr.byteLength > 8_000_000) return null;
    return {
      data: Buffer.from(arr).toString("base64"),
      mimeType,
    };
  } catch {
    return null;
  }
}

export interface AnalyzedStylingItemResult {
  item: StylingAccessoryItem;
  analyzedSource: "uploaded_image" | "link_image" | "link_metadata" | "text_only";
  warning?: string;
}

/**
 * Analyzes a single companion/styling item using its uploaded reference photo and/or
 * marketplace link (TikTok Shop / Shopee) to produce an exact `englishVisualLock`
 * so 4K Try-on & Veo 3 never hallucinate or substitute the companion product.
 */
export async function analyzeStylingItemWithVision(params: {
  item: StylingAccessoryItem;
  mainProductName: string;
  mainProductColor?: string | null;
}): Promise<AnalyzedStylingItemResult> {
  const { item } = params;

  let media: { data: string; mimeType: string } | null = null;
  let analyzedSource: AnalyzedStylingItemResult["analyzedSource"] = "text_only";
  let linkMeta: LinkMetadataResult | null = null;
  let searchSnippet = "";
  let warning: string | undefined;

  // 1. Prefer user-uploaded reference image (100% reliable)
  if (item.imageUrl?.trim()) {
    try {
      media = await fetchMediaAsBase64(item.imageUrl.trim());
      analyzedSource = "uploaded_image";
    } catch {
      media = null;
    }
  }

  // 2. If affiliate/product link is attached, extract public metadata (and og:image if no uploaded image)
  if (item.affiliateUrl?.trim()) {
    linkMeta = await fetchMarketplaceLinkMetadata(item.affiliateUrl.trim());
    if (!media && linkMeta.ogImageUrl) {
      const externalImg = await fetchExternalImageAsBase64(linkMeta.ogImageUrl);
      if (externalImg) {
        media = externalImg;
        analyzedSource = "link_image";
      }
    }
    if (!media && linkMeta.title) {
      analyzedSource = "link_metadata";
    }

    // 3. If link was bot-blocked AND no uploaded image, try lightweight Google Search grounding on the URL/name
    if (!media && linkMeta.blocked) {
      try {
        const ai = getGenAiClient();
        const queryHint = [item.affiliateUrl.trim(), item.name?.trim()]
          .filter(Boolean)
          .join(" ");
        const searchRes = await runWithModelFallback(
          AI_MODELS.standard,
          (modelId, signal) =>
            ai.models.generateContent({
              model: modelId,
              contents: `Trích xuất ngắn gọn tên, màu sắc, chất liệu và kiểu dáng của sản phẩm thời trang từ link/thông tin sau (chỉ nêu sự thật tìm thấy, không bịa): ${queryHint}`,
              config: {
                tools: [{ googleSearch: {} }],
                maxOutputTokens: 1024,
                abortSignal: signal,
              },
            }),
          { label: "Stylist-LinkGrounding", agentId: "styling_vision", tier: "standard", perModelTimeoutMs: 10_000 }
        );
        const txt = searchRes.text?.trim() || "";
        if (txt) {
          searchSnippet = txt.slice(0, 800);
          if (analyzedSource === "text_only") {
            analyzedSource = "link_metadata";
          }
        }
      } catch {
        // Ignore search errors gracefully
      }
      warning =
        "Link TikTok/Shopee chặn tải ảnh tự động — hãy bấm 'Ảnh ref' tải 1 ảnh chụp sản phẩm phối này để AI khóa chi tiết chuẩn 100%!";
    }
  }

  const slotLabelMap: Record<StylingAccessoryItem["slot"], string> = {
    full_set: "Nguyên Set đồ (Full Outfit)",
    inner_top: "Áo mặc trong (Inner Top)",
    bottom: "Quần / Chân váy (Bottom)",
    shoes: "Giày dép (Footwear)",
    bag: "Túi xách (Bag)",
    accessory: "Phụ kiện (Accessory)",
    other: "Đồ phối khác (Other)",
  };

  const contextLines = [
    `Bạn là chuyên gia Vision Spec cho Studio Thời trang 4K Try-on & Veo 3.`,
    `Hãy phân tích CHÍNH XÁC món đồ phối kèm sau đây (sẽ phối cùng sản phẩm chính "${params.mainProductName}"${params.mainProductColor ? ` màu ${params.mainProductColor}` : ""}):`,
    `- Vị trí phối (Slot): ${slotLabelMap[item.slot] || item.slot}`,
    `- Tên người dùng đang nhập: ${item.name?.trim() || "(chưa nhập — hãy đặt tên chuẩn từ ảnh/link)"}`,
    item.affiliateUrl?.trim() ? `- Link sản phẩm phối: ${item.affiliateUrl.trim()}` : null,
    linkMeta?.finalUrl && linkMeta.finalUrl !== item.affiliateUrl?.trim()
      ? `- Link đích sau redirect: ${linkMeta.finalUrl}`
      : null,
    linkMeta?.title ? `- Tiêu đề trích xuất từ link: ${linkMeta.title}` : null,
    linkMeta?.description ? `- Mô tả trích xuất từ link: ${linkMeta.description}` : null,
    searchSnippet ? `- Thông tin đối chiếu từ web: ${searchSnippet}` : null,
    media
      ? `- CÓ ẢNH THẬT CỦA SẢN PHẨM PHỐI ĐÍNH KÈM: BẮT BUỘC quan sát trực tiếp ảnh này làm nguồn sự thật tuyệt đối (Ghi đè hoàn toàn mô tả cũ nếu khác!). Mô tả cực kỳ chính xác màu sắc, chất liệu (da bóng/da lì/vải gân/kaki/lụa/kim loại), phom dáng, chiều dài, kiểu mũi/gót/quai/khóa kéo/nơ/chi tiết kim loại.`
      : `- CHƯA CÓ ẢNH THẬT: Tổng hợp chặt chẽ từ tên sản phẩm và thông tin link trên, tuyệt đối không bịa màu sắc hoặc họa tiết trái ngược.`,
    ``,
    `QUY TẮC BẮT BUỘC:`,
    `1. \`englishVisualLock\` (25-45 từ tiếng Anh) phải cực kỳ sắc nét để AI Try-on 4K & Veo 3 vẽ ĐÚNG 100% món đồ này, KHÔNG được chế ra sản phẩm khác.`,
    `2. Nếu là túi xách: khóa rõ form túi, màu chính xác, chất da/vải, kiểu quai (dây xích/quai da/kẹp nách/đeo chéo), màu khóa kim loại.`,
    `3. Nếu là giày dép: khóa rõ dáng mũi (tròn/vuông/nhọn), độ cao gót/đế, quai/dây/nơ, màu sắc và chất liệu.`,
    `4. Nếu là áo/quần/váy phối kèm: khóa rõ màu, chất vải, dáng cổ/cạp, độ dài chính xác.`,
  ]
    .filter(Boolean)
    .join("\n");

  const { object } = await runWithModelFallback(
    AI_MODELS.standard,
    (modelId, signal, googleProvider) =>
      generateObject({
        model: googleProvider(modelId),
        maxRetries: 0,
        maxTokens: getRecommendedMaxOutputTokens("standard"),
        providerOptions: buildAiSdkGoogleOptions(modelId, "standard"),
        abortSignal: signal,
        schema: StylingItemAnalysisSchema,
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: contextLines },
              ...(media
                ? [
                    {
                      type: "image" as const,
                      image: `data:${media.mimeType};base64,${media.data}`,
                    },
                  ]
                : []),
            ],
          },
        ],
      }),
    {
      label: "Agent02-StylingItemVision",
      agentId: "styling_vision",
      perModelTimeoutMs: 16_000,
      modalities: media ? ["text", "image"] : ["text"],
      imageCount: media ? 1 : 0,
      cloudflareFallback: (cfModelId, signal) =>
        runCloudflareStructuredObject({
          modelId: cfModelId,
          schema: StylingItemAnalysisSchema,
          prompt: contextLines,
          images: media ? [{ mimeType: media.mimeType, base64: media.data }] : undefined,
          maxOutputTokens: getRecommendedMaxOutputTokens("standard"),
          signal,
          label: "Agent02-StylingItemVision",
        }),
    }
  );

  const nextName =
    media || !item.name?.trim()
      ? object.refinedName.trim() || item.name
      : item.name.trim();

  return {
    item: {
      ...item,
      name: nextName,
      englishVisualLock: object.englishVisualLock.trim(),
      searchKeyword: item.searchKeyword?.trim() || object.searchKeyword.trim() || nextName,
    },
    analyzedSource,
    warning,
  };
}


