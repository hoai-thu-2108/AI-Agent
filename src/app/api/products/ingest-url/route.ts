import { NextResponse } from "next/server";
import { generateObject } from "ai";
import { z } from "zod";
import {
  AI_MODELS,
  buildAiSdkGoogleOptions,
  getRecommendedMaxOutputTokens,
  runCloudflareStructuredObject,
  runWithModelFallback,
} from "@/lib/ai/clients";
import { uploadMediaBuffer } from "@/lib/storage";

export const maxDuration = 60;

const IngestedFormSchema = z.object({
  name: z.string().describe("Tên sản phẩm chuẩn, gọn rõ ràng"),
  category: z.enum(["dress", "clothing", "footwear"]),
  price: z.string().describe("Giá bán tham khảo (vd: 289.000đ hoặc 250k - 320k), rỗng nếu không có"),
  sourceSpecText: z
    .string()
    .describe(
      "Toàn bộ thông số quan trọng trích trực tiếp từ trang: chất liệu, kích thước, bảng size, phân loại màu sắc, chiều dài, lưu ý giặt ủi (KHÔNG bịa thêm)"
    ),
  notes: z
    .string()
    .describe(
      "Ghi chú riêng 2-3 ý ngắn cho KOC Xu (1m67 / 48kg) dựa trên đúng thông số trang sản phẩm: gợi ý size phù hợp, điểm nhấn bán hàng/form dáng cần quay cận"
    ),
  productImageUrls: z
    .array(z.string())
    .max(3)
    .describe("Chọn tối đa 3 URL ảnh sản phẩm chính (mặt trước, dáng, cận vải) từ danh sách candidateImages"),
  specImageUrls: z
    .array(z.string())
    .max(2)
    .describe("Chọn tối đa 2 URL ảnh bảng size / bảng màu / thông số từ danh sách candidateImages (nếu có)"),
});

const LOGIN_VERIFY_URL_REGEX =
  /\/(login|signin|sign-in|verify|captcha|checkpoint|challenge|buyer\/login|account\/login|security)\b/i;

const LOGIN_VERIFY_TITLE_REGEX =
  /^(?:đăng nhập|log ?in|sign ?in|verify|captcha|access denied|just a moment|attention required|shopee(?: việt nam)?|tiktok(?: shop)?|facebook|marketplace)$/i;

const ALLOWED_IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
]);

function isSafePublicUrl(raw: string): boolean {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "https:" && u.protocol !== "http:") return false;
    if (u.username || u.password) return false;
    const host = u.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "0.0.0.0" ||
      host === "::1" ||
      host.endsWith(".local") ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      /^169\.254\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ");
}

function extractMeta(html: string, key: string): string {
  const regex = new RegExp(
    `<meta[^>]+(?:property|name)=["']${key}["'][^>]+content=["']([^"']+)["']|<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${key}["']`,
    "i"
  );
  const m = html.match(regex);
  return decodeHtmlEntities((m?.[1] || m?.[2] || "").trim());
}

function extractJsonLdProducts(html: string): Record<string, unknown>[] {
  const results: Record<string, unknown>[] = [];
  const regex = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(match[1].trim());
      const queue: unknown[] = Array.isArray(parsed) ? [...parsed] : [parsed];
      while (queue.length > 0) {
        const node = queue.shift();
        if (!node || typeof node !== "object") continue;
        const obj = node as Record<string, unknown>;
        const rawType = obj["@type"];
        const types = Array.isArray(rawType) ? rawType : [rawType];
        if (
          types.some(
            (t) => typeof t === "string" && /(?:^|\/)Product$/i.test(t)
          ) &&
          typeof obj.name === "string"
        ) {
          results.push(obj);
        }
        if (Array.isArray(obj["@graph"])) queue.push(...obj["@graph"]);
        if (obj.mainEntity) queue.push(obj.mainEntity);
      }
    } catch {
      // Ignore invalid JSON-LD
    }
  }
  return results;
}

function extractCandidateImages(html: string, baseUrl: string, jsonLd: Record<string, unknown>[]): string[] {
  const urls = new Set<string>();
  const addUrl = (raw?: unknown) => {
    if (typeof raw !== "string" || !raw.trim()) return;
    if (raw.startsWith("data:") || /\.(svg|ico|gif)(\?|$)/i.test(raw)) return;
    try {
      const resolved = new URL(decodeHtmlEntities(raw.trim()), baseUrl);
      if (resolved.protocol !== "https:" && resolved.protocol !== "http:") return;
      if (/logo|icon|avatar|sprite|badge|flag|payment|placeholder/i.test(resolved.pathname)) {
        return;
      }
      urls.add(resolved.href);
    } catch {
      // ignore
    }
  };

  for (const prod of jsonLd) {
    const imgs = Array.isArray(prod.image) ? prod.image : [prod.image];
    for (const img of imgs) {
      if (typeof img === "string") addUrl(img);
      else if (img && typeof img === "object") {
        addUrl((img as Record<string, unknown>).url);
        addUrl((img as Record<string, unknown>).contentUrl);
      }
    }
  }

  addUrl(extractMeta(html, "og:image"));
  addUrl(extractMeta(html, "twitter:image"));

  const imgRegex = /<img[^>]+(?:src|data-src|data-original)=["']([^"']+)["'][^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = imgRegex.exec(html)) !== null && urls.size < 16) {
    addUrl(m[1]);
  }

  return [...urls].slice(0, 14);
}

function extractVisibleText(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim()
  ).slice(0, 6000);
}

async function importImageToR2(imageUrl: string, prefix: string): Promise<string | null> {
  if (!isSafePublicUrl(imageUrl)) return null;
  try {
    const res = await fetch(imageUrl, {
      method: "GET",
      redirect: "follow",
      signal: AbortSignal.timeout(7_000),
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        Accept: "image/avif,image/webp,image/png,image/jpeg,*/*",
      },
    });
    if (!res.ok) return null;
    const mime = (res.headers.get("content-type") || "")
      .split(";")[0]
      .trim()
      .toLowerCase();
    if (!ALLOWED_IMAGE_MIMES.has(mime)) return null;
    const arr = await res.arrayBuffer();
    if (arr.byteLength < 1024 || arr.byteLength > 8 * 1024 * 1024) return null;
    const ext = mime.split("/")[1] || "jpg";
    return await uploadMediaBuffer({
      buffer: Buffer.from(arr),
      filename: `${prefix}-${Date.now()}.${ext}`,
      folder: "products",
      contentType: mime,
    });
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      url?: string;
      mode?: "url" | "notes_only";
      name?: string;
      price?: string;
      description?: string;
    };

    // Mode 2: Generate structured notes + cleaned fields from already-captured text (e.g. from Extension)
    if (body.mode === "notes_only") {
      const name = body.name?.trim() || "";
      const description = body.description?.trim() || "";
      if (!name && !description) {
        return NextResponse.json(
          { error: "Chưa có tên hoặc mô tả sản phẩm để AI tóm tắt ghi chú." },
          { status: 400 }
        );
      }
      const notesSchema = IngestedFormSchema.pick({
        category: true,
        notes: true,
      });
      const notesPrompt = `Chỉ dựa trên ĐÚNG thông tin sản phẩm dưới đây (KHÔNG bịa thêm từ nguồn ngoài), hãy:
1. Xác định category ("dress" | "clothing" | "footwear").
2. Viết "notes" (Ghi chú riêng 2-3 gạch đầu dòng ngắn gọn bằng tiếng Việt cho KOC Xu 1m67 / 48kg: gợi ý chọn size/chiều dài hợp dáng 1m67, điểm nhấn chất liệu/form cần quay cận).

Tên sản phẩm: ${name}
Giá: ${body.price || ""}
Thông số & mô tả: ${description.slice(0, 4000)}`;
      const { object } = await runWithModelFallback(
        AI_MODELS.lite,
        (modelId, signal, googleProvider) =>
          generateObject({
            model: googleProvider(modelId),
            maxRetries: 0,
            maxTokens: getRecommendedMaxOutputTokens("lite"),
            providerOptions: buildAiSdkGoogleOptions(modelId, "lite"),
            abortSignal: signal,
            schema: notesSchema,
            prompt: notesPrompt,
          }),
        {
          label: "ProductIngest-NotesOnly",
          agentId: "url_ingest",
          tier: "lite",
          perModelTimeoutMs: 14_000,
          modalities: ["text"],
          cloudflareFallback: (cfModelId, signal) =>
            runCloudflareStructuredObject({
              modelId: cfModelId,
              schema: notesSchema,
              prompt: notesPrompt,
              maxOutputTokens: getRecommendedMaxOutputTokens("lite"),
              signal,
              label: "ProductIngest-NotesOnly",
            }),
        }
      );
      return NextResponse.json({
        blocked: false,
        category: object.category,
        notes: object.notes,
      });
    }

    // Mode 1: Direct URL ingest (STRICTLY direct fetch — NO outside search fallback if blocked)
    const rawUrl = body.url?.trim() || "";
    if (!rawUrl || !isSafePublicUrl(rawUrl)) {
      return NextResponse.json(
        { error: "Vui lòng nhập link sản phẩm hợp lệ (https://...)." },
        { status: 400 }
      );
    }

    let res: Response;
    try {
      res = await fetch(rawUrl, {
        method: "GET",
        redirect: "follow",
        signal: AbortSignal.timeout(9_000),
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
          Accept:
            "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "vi-VN,vi;q=0.9,en;q=0.8",
        },
      });
    } catch {
      return NextResponse.json({
        blocked: true,
        reason: "login_or_verify",
        message:
          "Không thể kết nối trực tiếp tới trang sản phẩm (có thể sàn chặn server / yêu cầu login hoặc verify). Hãy dùng Extension trên tab đã đăng nhập hoặc dán trực tiếp ảnh (Ctrl+V / link ảnh) vào form.",
      });
    }

    const finalUrl = res.url || rawUrl;
    if (
      res.status === 401 ||
      res.status === 403 ||
      res.status === 429 ||
      LOGIN_VERIFY_URL_REGEX.test(finalUrl)
    ) {
      return NextResponse.json({
        blocked: true,
        reason: "login_or_verify",
        message:
          "Trang sàn yêu cầu đăng nhập / xác minh (login/verify) nên Agent không tự đọc được link này. Hãy mở trang đó đã đăng nhập rồi dùng Extension, hoặc dán ảnh trực tiếp (Ctrl+V / link ảnh) vào form.",
      });
    }

    if (!res.ok) {
      return NextResponse.json({
        blocked: true,
        reason: "http_error",
        message: `Không đọc được trang sản phẩm (HTTP ${res.status}). Hãy kiểm tra link hoặc dùng Extension.`,
      });
    }

    const html = await res.text();
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const pageTitle = decodeHtmlEntities((titleMatch?.[1] || "").trim());
    const ogTitle = extractMeta(html, "og:title");
    const ogDesc = extractMeta(html, "og:description");
    const jsonLd = extractJsonLdProducts(html);
    const visibleText = extractVisibleText(html);

    const detectedTitle =
      (jsonLd[0]?.name as string | undefined)?.trim() || ogTitle || pageTitle;

    const looksLikeAuthOrBotGate =
      !detectedTitle ||
      LOGIN_VERIFY_TITLE_REGEX.test(detectedTitle) ||
      (/captcha|verify you are human|please verify|traffic anomaly|robot check|đăng nhập để tiếp tục/i.test(
        visibleText.slice(0, 1200)
      ) &&
        jsonLd.length === 0) ||
      (visibleText.length < 180 && jsonLd.length === 0 && !ogDesc);

    if (looksLikeAuthOrBotGate) {
      return NextResponse.json({
        blocked: true,
        reason: "login_or_verify",
        message:
          "Trang sàn đang yêu cầu đăng nhập / xác minh (login/verify) nên Agent dừng đọc để tránh sai thông tin. Hãy dùng Extension trên tab đã đăng nhập hoặc dán ảnh (Ctrl+V / link ảnh) & mô tả vào form.",
      });
    }

    const candidateImages = extractCandidateImages(html, finalUrl, jsonLd);

    const directUrlPrompt = `Bạn là Agent nhập liệu sản phẩm thời trang.
CHỈ trích xuất và tổng hợp từ ĐÚNG nội dung trang web dưới đây — TUYỆT ĐỐI KHÔNG bịa thêm hoặc lấy thông tin từ sản phẩm khác bên ngoài.

URL: ${finalUrl}
Title: ${detectedTitle}
OG Description: ${ogDesc}
JSON-LD Product: ${JSON.stringify(jsonLd).slice(0, 3500)}
Visible Page Text: ${visibleText.slice(0, 4500)}

Danh sách candidateImages trên trang (chỉ chọn URL nằm đúng trong danh sách này):
${candidateImages.map((u, i) => `${i + 1}. ${u}`).join("\n") || "(Không có)"}

Yêu cầu:
- Điền chính xác: name, category ("dress"|"clothing"|"footwear"), price, sourceSpecText (chất liệu, bảng size, màu sắc, chiều dài nếu có trên trang).
- Viết "notes": 2-3 ý ngắn gọn cho KOC Xu (1m67 / 48kg) dựa trên đúng thông số trang (gợi ý size / chiều dài / chi tiết cần quay cận).
- Chọn tối đa 3 ảnh đẹp nhất cho productImageUrls và tối đa 2 ảnh bảng size/màu cho specImageUrls (chỉ lấy URL có trong danh sách candidateImages).`;

    const { object } = await runWithModelFallback(
      AI_MODELS.lite,
      (modelId, signal, googleProvider) =>
        generateObject({
          model: googleProvider(modelId),
          maxRetries: 0,
          maxTokens: getRecommendedMaxOutputTokens("lite"),
          providerOptions: buildAiSdkGoogleOptions(modelId, "lite"),
          abortSignal: signal,
          schema: IngestedFormSchema,
          prompt: directUrlPrompt,
        }),
      {
        label: "ProductIngest-DirectUrl",
        agentId: "url_ingest",
        tier: "lite",
        perModelTimeoutMs: 16_000,
        modalities: ["text"],
        cloudflareFallback: (cfModelId, signal) =>
          runCloudflareStructuredObject({
            modelId: cfModelId,
            schema: IngestedFormSchema,
            prompt: directUrlPrompt,
            maxOutputTokens: getRecommendedMaxOutputTokens("lite"),
            signal,
            label: "ProductIngest-DirectUrl",
          }),
      }
    );

    const candidateSet = new Set(candidateImages);
    const chosenProductImgs = object.productImageUrls
      .filter((u) => candidateSet.has(u))
      .slice(0, 3);
    const chosenSpecImgs = object.specImageUrls
      .filter((u) => candidateSet.has(u) && !chosenProductImgs.includes(u))
      .slice(0, 2);

    // Pull selected images directly into Cloudflare R2 so user never needs to download/upload manually
    const [uploadedProductImgs, uploadedSpecImgs] = await Promise.all([
      Promise.all(
        chosenProductImgs.map((u, idx) =>
          importImageToR2(u, `ingest-prod-${idx + 1}`)
        )
      ),
      Promise.all(
        chosenSpecImgs.map((u, idx) =>
          importImageToR2(u, `ingest-spec-${idx + 1}`)
        )
      ),
    ]);

    return NextResponse.json({
      blocked: false,
      finalUrl,
      name: object.name.trim(),
      category: object.category,
      price: object.price.trim(),
      sourceSpecText: object.sourceSpecText.trim(),
      notes: object.notes.trim(),
      imageUrls: uploadedProductImgs.filter((u): u is string => Boolean(u)),
      specImageUrls: uploadedSpecImgs.filter((u): u is string => Boolean(u)),
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Agent đọc link sản phẩm thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

