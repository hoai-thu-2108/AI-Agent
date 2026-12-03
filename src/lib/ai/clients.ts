import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { GoogleGenAI } from "@google/genai";

export function getGeminiApiKey(): string {
  const key =
    process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GEMINI_API_KEY;
  if (!key) {
    throw new Error(
      "Thiếu biến môi trường GOOGLE_GENERATIVE_AI_API_KEY. Hãy lấy key miễn phí tại Google AI Studio và thêm vào .env.local hoặc Vercel Settings."
    );
  }
  return key;
}

export function getGoogleProvider() {
  return createGoogleGenerativeAI({
    apiKey: getGeminiApiKey(),
  });
}

export function getGenAiClient() {
  return new GoogleGenAI({
    apiKey: getGeminiApiKey(),
  });
}

export const AI_MODELS = {
  text: process.env.GEMINI_TEXT_MODEL || "gemini-3.5-flash",
  creative: process.env.GEMINI_CREATIVE_MODEL || "gemini-3.5-flash",
  image: process.env.GEMINI_IMAGE_MODEL || "gemini-3.1-flash-image",
  veo: process.env.VEO_MODEL || "veo-3.0-generate-001",
};

const DEFAULT_TEXT_FALLBACKS = [
  "gemini-3-flash-preview",
  "gemini-3.5-flash-lite",
  "gemini-flash-lite-latest",
];

export function getTextFallbackModels(): string[] {
  const custom = process.env.GEMINI_FALLBACK_MODELS;
  if (custom) {
    const parsed = custom
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (parsed.length > 0) return parsed;
  }
  return DEFAULT_TEXT_FALLBACKS;
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    const causeMsg =
      error.cause instanceof Error ? ` (${error.cause.message})` : "";
    return `${error.message}${causeMsg}`;
  }
  return String(error);
}

function isFallbackableAiError(error: unknown): boolean {
  const msg = getErrorMessage(error).toLowerCase();
  return (
    msg.includes("high demand") ||
    msg.includes("overloaded") ||
    msg.includes("unavailable") ||
    msg.includes("503") ||
    msg.includes("502") ||
    msg.includes("500") ||
    msg.includes("429") ||
    msg.includes("404") ||
    msg.includes("not found") ||
    msg.includes("no longer available") ||
    msg.includes("resource_exhausted") ||
    msg.includes("rate limit") ||
    msg.includes("quota") ||
    msg.includes("timeout") ||
    msg.includes("timed out") ||
    msg.includes("abort")
  );
}

/**
 * Runs a Gemini text/vision/object task with automatic model fallback on
 * transient overload (503 high demand), rate-limit (429), timeout, or 404.
 * Uses fail-fast `maxRetries: 0` at call sites so total latency stays well
 * within Vercel Hobby's 60s function limit.
 */
export async function runWithModelFallback<T>(
  primaryModel: string,
  task: (modelId: string, signal: AbortSignal) => Promise<T>,
  options?: {
    perModelTimeoutMs?: number;
    fallbacks?: string[];
    label?: string;
  }
): Promise<T> {
  const candidates = Array.from(
    new Set([primaryModel, ...(options?.fallbacks ?? getTextFallbackModels())])
  );
  const perModelTimeoutMs = options?.perModelTimeoutMs ?? 18_000;
  const label = options?.label ?? "AI";

  let lastError: unknown = null;

  for (let i = 0; i < candidates.length; i++) {
    const modelId = candidates[i];
    try {
      return await task(modelId, AbortSignal.timeout(perModelTimeoutMs));
    } catch (error) {
      lastError = error;
      const hasNext = i < candidates.length - 1;
      if (!hasNext || !isFallbackableAiError(error)) {
        throw error;
      }
      console.warn(
        `[${label}] Model "${modelId}" unavailable (${getErrorMessage(error).slice(0, 140)}). Falling back to "${candidates[i + 1]}"...`
      );
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Tất cả model Gemini dự phòng đều đang bận. Vui lòng thử lại sau ít phút.");
}

/**
 * Translates raw Google GenAI / Gemini JSON error payloads into concise,
 * actionable Vietnamese messages for the Studio UI.
 */
export function formatFriendlyAiError(
  error: unknown,
  fallbackMessage: string,
  context: "image" | "video" | "text" = "text"
): { message: string; status: number } {
  const raw = getErrorMessage(error);
  const lower = raw.toLowerCase();

  const isQuotaOrRateLimit =
    lower.includes("429") ||
    lower.includes("resource_exhausted") ||
    lower.includes("exceeded your current quota") ||
    lower.includes("limit: 0") ||
    lower.includes("rate limit");

  if (isQuotaOrRateLimit) {
    if (context === "image") {
      return {
        status: 429,
        message:
          'API tạo ảnh Gemini (gemini-3.1-flash-image) bị khóa limit = 0 trên gói Free Tier. Hãy bấm nút "Copy Prompt Try-on" (hoặc Copy Prompt góc quay) để tạo ảnh miễn phí trên Gemini Web / Google AI Pro rồi bấm "Upload ảnh Try-on ngoài" — hệ thống vẫn tự chấm điểm AI QA miễn phí! (Hoặc bật Billing trên Google AI Studio để tạo tự động 1 chạm.)',
      };
    }
    if (context === "video") {
      return {
        status: 429,
        message:
          'Veo 3 API yêu cầu bật Billing trên Google AI Studio (Free Tier limit = 0). Hãy bấm "Copy Prompt Veo 3" để tạo video miễn phí bằng Google Flow / Veo Pro rồi bấm "Upload MP4 Pro".',
      };
    }
    return {
      status: 429,
      message:
        "Gemini API đang vượt giới hạn tần suất tạm thời (429). Vui lòng chờ vài giây rồi thử lại.",
    };
  }

  if (
    lower.includes("503") ||
    lower.includes("high demand") ||
    lower.includes("overloaded") ||
    lower.includes("unavailable")
  ) {
    return {
      status: 503,
      message:
        "Máy chủ Google Gemini đang quá tải tạm thời (503). Vui lòng thử lại sau 1–2 phút.",
    };
  }

  // Try to unwrap nested JSON error strings returned by @google/genai
  try {
    const parsed = JSON.parse(raw) as {
      error?: { message?: string; code?: number };
    };
    if (parsed?.error?.message) {
      return {
        status: parsed.error.code === 400 ? 400 : 500,
        message: parsed.error.message.split("\n")[0],
      };
    }
  } catch {
    // not JSON, keep raw message
  }

  return {
    status: 500,
    message: raw || fallbackMessage,
  };
}

