import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { GoogleGenAI } from "@google/genai";

export type GeminiKeySlot = "primary" | "creative" | "editor";

/**
 * Returns an ordered, deduplicated Gemini API key pool tailored to each agent slot
 * so Agents 01–06 spread traffic across all 4 keys and automatically rotate on 429/503.
 */
export function getGeminiKeyPool(slot: GeminiKeySlot = "primary"): string[] {
  const primary =
    process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim() ||
    process.env.GEMINI_API_KEY?.trim() ||
    "";
  const editor = process.env.GEMINI_EDITOR_API_KEY?.trim() || "";
  const backup1 = process.env.GEMINI_BACKUP_API_KEY_1?.trim() || "";
  const backup2 = process.env.GEMINI_BACKUP_API_KEY_2?.trim() || "";

  const ordered =
    slot === "editor"
      ? [editor, backup2, backup1, primary]
      : slot === "creative"
        ? [backup1, primary, backup2, editor]
        : [primary, backup1, backup2, editor];

  const pool = Array.from(new Set(ordered.filter(Boolean)));
  if (pool.length === 0) {
    throw new Error(
      "Thiếu biến môi trường GOOGLE_GENERATIVE_AI_API_KEY. Hãy lấy key miễn phí tại Google AI Studio và thêm vào .env.local hoặc Vercel Settings."
    );
  }
  return pool;
}

export function getGeminiApiKey(): string {
  return getGeminiKeyPool("primary")[0];
}

export function getGoogleProvider(slot: GeminiKeySlot = "primary", apiKeyOverride?: string) {
  return createGoogleGenerativeAI({
    apiKey: apiKeyOverride || getGeminiKeyPool(slot)[0],
  });
}

export function getGenAiClient(slot: GeminiKeySlot = "primary", apiKeyOverride?: string) {
  return new GoogleGenAI({
    apiKey: apiKeyOverride || getGeminiKeyPool(slot)[0],
  });
}

export function getGeminiEditorApiKey(): string {
  return getGeminiKeyPool("editor")[0];
}

export function getEditorGenAiClient(apiKeyOverride?: string) {
  return new GoogleGenAI({
    apiKey: apiKeyOverride || getGeminiKeyPool("editor")[0],
  });
}

/**
 * Runs a Gemini task across both the API key pool (for the given agent slot) and
 * the model fallback chain. Rotates keys first on 429/quota/503 before downgrading models.
 */
export async function runWithKeyAndModelFallback<T>(
  slot: GeminiKeySlot,
  primaryModel: string,
  task: (client: GoogleGenAI, modelId: string, signal: AbortSignal) => Promise<T>,
  options?: {
    perModelTimeoutMs?: number;
    fallbacks?: string[];
    label?: string;
  }
): Promise<T> {
  const keys = getGeminiKeyPool(slot);
  const models = Array.from(
    new Set([primaryModel, ...(options?.fallbacks ?? getTextFallbackModels())])
  );
  const perModelTimeoutMs = options?.perModelTimeoutMs ?? 20_000;
  const label = options?.label ?? `AI-${slot}`;

  let lastError: unknown = null;

  for (let mIdx = 0; mIdx < models.length; mIdx++) {
    const modelId = models[mIdx];
    for (let kIdx = 0; kIdx < keys.length; kIdx++) {
      const apiKey = keys[kIdx];
      try {
        const client = new GoogleGenAI({ apiKey });
        return await task(client, modelId, AbortSignal.timeout(perModelTimeoutMs));
      } catch (error) {
        lastError = error;
        const hasMoreAttempts = kIdx < keys.length - 1 || mIdx < models.length - 1;
        if (!hasMoreAttempts || !isFallbackableAiError(error)) {
          throw error;
        }
        console.warn(
          `[${label}] Key#${kIdx + 1} / "${modelId}" unavailable (${getErrorMessage(error).slice(0, 120)}). Rotating...`
        );
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Tất cả key và model Gemini dự phòng đều đang bận. Vui lòng thử lại sau.");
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
    totalBudgetMs?: number;
    fallbacks?: string[];
    label?: string;
  }
): Promise<T> {
  const candidates = Array.from(
    new Set([primaryModel, ...(options?.fallbacks ?? getTextFallbackModels())])
  );
  const perModelTimeoutMs = options?.perModelTimeoutMs ?? 18_000;
  // Hard total deadline stays safely under Vercel Hobby's 60s function timeout
  const totalBudgetMs = options?.totalBudgetMs ?? 46_000;
  const deadline = Date.now() + totalBudgetMs;
  const label = options?.label ?? "AI";

  let lastError: unknown = null;

  for (let i = 0; i < candidates.length; i++) {
    const remainingMs = deadline - Date.now();
    if (remainingMs < 5_000) {
      console.warn(
        `[${label}] Total time budget (${totalBudgetMs}ms) exhausted before trying "${candidates[i]}".`
      );
      break;
    }
    const modelId = candidates[i];
    const attemptTimeoutMs = Math.min(perModelTimeoutMs, remainingMs);
    try {
      return await task(modelId, AbortSignal.timeout(attemptTimeoutMs));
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

  if (
    lower.includes("timeout") ||
    lower.includes("timed out") ||
    lower.includes("aborted")
  ) {
    return {
      status: 504,
      message:
        "Google Gemini phản hồi quá chậm nên hệ thống tự ngắt để tránh treo. Vui lòng bấm thử lại ngay!",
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

