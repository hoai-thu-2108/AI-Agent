/**
 * Cloudflare Workers AI — FLUX.2 Multi-Reference Image Generation Client
 *
 * Routing priority (default):
 *   1. @cf/black-forest-labs/flux-2-klein-9b  (fast ~5s, 4 refs, optimal for 10k free Neurons/day)
 *   2. @cf/black-forest-labs/flux-2-dev       (HQ ~12s, 4 refs, auto-selected for QA repair / regeneration)
 *
 * Callers fall back to Gemini (`gemini-3.1-flash-image`) if Cloudflare is unconfigured,
 * hits daily Neuron quota (429), or fails across all configured FLUX.2 models.
 */

export const CLOUDFLARE_IMAGE_MODELS = {
  primary:
    process.env.CLOUDFLARE_IMAGE_MODEL?.trim() ||
    "@cf/black-forest-labs/flux-2-klein-9b",
  highQuality:
    process.env.CLOUDFLARE_IMAGE_HQ_MODEL?.trim() ||
    "@cf/black-forest-labs/flux-2-dev",
} as const;

export interface CloudflareFluxReferenceImage {
  data: string; // base64 without data: prefix
  mimeType: string;
  role: string;
}

export interface CloudflareFluxResult {
  buffer: Buffer;
  mimeType: string;
  model: string;
}

export function getCloudflareAiConfig(): {
  accountId: string;
  apiToken: string;
} | null {
  const apiToken = process.env.CLOUDFLARE_AI_API_TOKEN?.trim() || "";
  const accountId =
    process.env.CLOUDFLARE_ACCOUNT_ID?.trim() ||
    process.env.R2_ACCOUNT_ID?.trim() ||
    "";

  if (!apiToken || !accountId) {
    return null;
  }

  return { accountId, apiToken };
}

export function isCloudflareImageConfigured(): boolean {
  return getCloudflareAiConfig() !== null;
}

function detectImageMimeType(buf: Buffer): string {
  if (buf.length >= 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return "image/png";
  }
  if (buf.length >= 12 && buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") {
    return "image/webp";
  }
  return "image/jpeg";
}

function extensionForMime(mimeType: string): string {
  if (mimeType.includes("png")) return "png";
  if (mimeType.includes("webp")) return "webp";
  return "jpg";
}

function isQuotaOrAuthError(status: number, message: string): boolean {
  if (status === 401 || status === 403 || status === 429) return true;
  const lower = message.toLowerCase();
  return (
    lower.includes("quota") ||
    lower.includes("neuron") ||
    lower.includes("rate limit") ||
    lower.includes("daily limit") ||
    lower.includes("billing") ||
    lower.includes("unauthorized")
  );
}

/**
 * Generates a 9:16 portrait fashion image using Cloudflare Workers AI FLUX.2
 * with up to 4 multi-reference images (`input_image_0` .. `input_image_3`).
 */
export async function generateCloudflareFluxImage(params: {
  prompt: string;
  referenceImages: CloudflareFluxReferenceImage[];
  width?: number;
  height?: number;
  preferHighQuality?: boolean;
  timeoutMs?: number;
  label?: string;
}): Promise<CloudflareFluxResult> {
  const cfg = getCloudflareAiConfig();
  if (!cfg) {
    throw new Error("Cloudflare Workers AI chưa được cấu hình (thiếu CLOUDFLARE_AI_API_TOKEN hoặc CLOUDFLARE_ACCOUNT_ID).");
  }

  const width = params.width ?? 768;
  const height = params.height ?? 1344;
  const timeoutMs = params.timeoutMs ?? 35_000;
  const label = params.label ?? "CloudflareFlux";

  const refs = params.referenceImages.slice(0, 4);
  const indexHeader =
    refs.length > 0
      ? `[REFERENCE IMAGE SLOTS — FOLLOW STRICTLY]\n${refs
          .map((ref, idx) => `- image ${idx} (input_image_${idx}): ${ref.role}`)
          .join("\n")}\n\n`
      : "";

  const fullPrompt = `${indexHeader}${params.prompt}`.trim();

  const orderedModels = Array.from(
    new Set(
      params.preferHighQuality
        ? [CLOUDFLARE_IMAGE_MODELS.highQuality, CLOUDFLARE_IMAGE_MODELS.primary]
        : [CLOUDFLARE_IMAGE_MODELS.primary, CLOUDFLARE_IMAGE_MODELS.highQuality]
    )
  );

  let lastError: Error | null = null;

  for (let i = 0; i < orderedModels.length; i++) {
    const model = orderedModels[i];
    const url = `https://api.cloudflare.com/client/v4/accounts/${cfg.accountId}/ai/run/${model}`;

    const formData = new FormData();
    formData.append("prompt", fullPrompt);
    formData.append("width", String(width));
    formData.append("height", String(height));

    refs.forEach((ref, idx) => {
      const bytes = new Uint8Array(Buffer.from(ref.data, "base64"));
      const ext = extensionForMime(ref.mimeType);
      formData.append(
        `input_image_${idx}`,
        new Blob([bytes], { type: ref.mimeType || "image/jpeg" }),
        `ref-${idx}.${ext}`
      );
    });

    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${cfg.apiToken}`,
        },
        body: formData,
        signal: AbortSignal.timeout(timeoutMs),
      });

      const contentType = res.headers.get("content-type") || "";
      if (!res.ok) {
        let errDetail = `HTTP ${res.status}`;
        if (contentType.includes("application/json")) {
          try {
            const errJson = (await res.json()) as {
              errors?: Array<{ message?: string; code?: number }>;
            };
            const msg = errJson.errors?.map((e) => e.message).filter(Boolean).join("; ");
            if (msg) errDetail = `${errDetail}: ${msg}`;
          } catch {
            // ignore JSON parse error
          }
        } else {
          const text = (await res.text().catch(() => "")).slice(0, 200);
          if (text) errDetail = `${errDetail}: ${text}`;
        }

        const err = new Error(`[${label}] Cloudflare ${model} failed (${errDetail})`);
        lastError = err;

        // Account-wide quota/auth errors won't succeed on another FLUX.2 model
        if (isQuotaOrAuthError(res.status, errDetail) || i === orderedModels.length - 1) {
          throw err;
        }

        console.warn(`${err.message} — retrying with fallback FLUX.2 model...`);
        continue;
      }

      if (contentType.includes("application/json")) {
        const payload = (await res.json()) as {
          success?: boolean;
          result?: { image?: string };
          errors?: Array<{ message?: string }>;
        };
        const base64Img = payload?.result?.image;
        if (!payload?.success || !base64Img) {
          const msg =
            payload?.errors?.map((e) => e.message).filter(Boolean).join("; ") ||
            "Không nhận được dữ liệu ảnh từ Cloudflare Workers AI";
          throw new Error(`[${label}] Cloudflare ${model} returned empty image (${msg})`);
        }
        const buffer = Buffer.from(base64Img, "base64");
        const mimeType = detectImageMimeType(buffer);
        return { buffer, mimeType, model };
      }

      // Raw binary image response (fallback if CF returns direct image/*)
      const arrayBuf = await res.arrayBuffer();
      const buffer = Buffer.from(arrayBuf);
      if (buffer.length === 0) {
        throw new Error(`[${label}] Cloudflare ${model} returned 0-byte image`);
      }
      const mimeType = contentType.startsWith("image/")
        ? contentType.split(";")[0].trim()
        : detectImageMimeType(buffer);
      return { buffer, mimeType, model };
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      lastError = err;
      const isLast = i === orderedModels.length - 1;
      if (isLast || isQuotaOrAuthError(0, err.message)) {
        throw err;
      }
      console.warn(`[${label}] ${model} error (${err.message.slice(0, 140)}) — trying fallback FLUX.2 model...`);
    }
  }

  throw lastError ?? new Error(`[${label}] Cloudflare FLUX.2 failed.`);
}

