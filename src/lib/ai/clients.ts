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

