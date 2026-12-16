import type { z } from "zod";
import type { AiAgentId, AiInputModality } from "./gemini-registry";

/**
 * Cloudflare Workers AI — Shared Free-Tier Neuron Guard + Controlled Text/Vision Adapter (A3 #8 & A5).
 *
 * NON-NEGOTIABLE FREE TIER GUARD:
 * - Free allowance: 10,000 Neurons/day, resets 00:00 UTC (07:00 Vietnam).
 * - Shared conservative in-memory budget across Image, Text, and Vision (including in-flight).
 * - Warns at 8,500 Neurons; hard-blocks at 9,500 Neurons or if an estimated request would exceed 9,500.
 * - On HTTP 429 / error code 4006, locks Workers AI until next 00:00 UTC (never affects Gemini or R2).
 * - Local counter is a conservative estimator, not a replacement for provider-side limits.
 * - Feature flags default to FALSE (`CLOUDFLARE_TEXT_ENABLED`, `CLOUDFLARE_VISION_ENABLED`,
 *   `CLOUDFLARE_IMAGE_ENABLED`) until the user explicitly enables controlled testing.
 */

export const CLOUDFLARE_DAILY_FREE_NEURONS = 10_000;
export const CLOUDFLARE_NEURON_WARN_THRESHOLD = 8_500;
export const CLOUDFLARE_NEURON_HARD_BLOCK_THRESHOLD = 9_500;

export interface CloudflareModelSpec {
  id: string;
  supportsText: boolean;
  supportsVision: boolean;
  supportsVideo: boolean;
  supportsAudio: boolean;
  maxImages: number;
  /** Conservative Neurons per 1,000 input tokens (model-specific, never reused across models) */
  neuronsPer1kInputTokens: number;
  /** Conservative Neurons per 1,000 output/reasoning tokens */
  neuronsPer1kOutputTokens: number;
  /** Conservative extra Neurons per reference image */
  neuronsPerImage: number;
}

/**
 * Candidate Workers AI Text/Vision models (A5).
 * Official rates from https://developers.cloudflare.com/workers-ai/platform/pricing/ ($0.011 / 1,000 Neurons):
 * - @cf/qwen/qwen3.8-27b:        40.909 Neurons/1K input, 290.909 Neurons/1K output
 * - @cf/openai/gpt-oss-120b:     31.818 Neurons/1K input,  68.182 Neurons/1K output
 * - @cf/google/gemma-4-26b-a4b-it: 9.091 Neurons/1K input, 27.273 Neurons/1K output
 * All remain OFF by default until corresponding feature flags are enabled.
 * For Deep Strict tasks, models ALSO require explicit `agentId:modelId` approval via `CLOUDFLARE_DEEP_APPROVED_MODELS`.
 */
export const CLOUDFLARE_TEXT_VISION_MODELS: Record<string, CloudflareModelSpec> = {
  "@cf/qwen/qwen3.8-27b": {
    id: "@cf/qwen/qwen3.8-27b",
    supportsText: true,
    supportsVision: true,
    supportsVideo: false,
    supportsAudio: false,
    maxImages: 4,
    neuronsPer1kInputTokens: 40.909,
    neuronsPer1kOutputTokens: 290.909,
    neuronsPerImage: 150,
  },
  "@cf/openai/gpt-oss-120b": {
    id: "@cf/openai/gpt-oss-120b",
    supportsText: true,
    supportsVision: false,
    supportsVideo: false,
    supportsAudio: false,
    maxImages: 0,
    neuronsPer1kInputTokens: 31.818,
    neuronsPer1kOutputTokens: 68.182,
    neuronsPerImage: 0,
  },
  "@cf/google/gemma-4-26b-a4b-it": {
    id: "@cf/google/gemma-4-26b-a4b-it",
    supportsText: true,
    supportsVision: true,
    supportsVideo: false,
    supportsAudio: false,
    maxImages: 4,
    neuronsPer1kInputTokens: 9.091,
    neuronsPer1kOutputTokens: 27.273,
    neuronsPerImage: 60,
  },
};

export interface CloudflareAiFlags {
  textEnabled: boolean;
  visionEnabled: boolean;
  imageEnabled: boolean;
  enabledAgents: Set<string> | null;
  /** Exact `agentId:modelId` pairs approved by the user for Deep Strict tasks (no global wildcard!) */
  deepApprovedPairs: Set<string>;
}

function parseBoolEnv(name: string, defaultVal = false): boolean {
  const raw = process.env[name]?.trim().toLowerCase();
  if (raw === "true" || raw === "1") return true;
  if (raw === "false" || raw === "0") return false;
  return defaultVal;
}

export function getCloudflareAiFlags(): CloudflareAiFlags {
  const rawAgents = process.env.CLOUDFLARE_ENABLED_AGENTS?.trim();
  const enabledAgents = rawAgents
    ? new Set(
        rawAgents
          .split(/[,;]/)
          .map((s) => s.trim())
          .filter(Boolean)
      )
    : null;

  // Format: `agentId:modelId` (e.g. `creative_director:@cf/openai/gpt-oss-120b,product_analyst:@cf/qwen/qwen3.8-27b`)
  // Entries without `:` are ignored so one model is NEVER globally unlocked across all Deep agents.
  const rawDeepApproved = process.env.CLOUDFLARE_DEEP_APPROVED_MODELS?.trim() || "";
  const deepApprovedPairs = new Set(
    rawDeepApproved
      .split(/[,;]/)
      .map((s) => s.trim())
      .filter((entry) => {
        const colonIdx = entry.indexOf(":");
        return colonIdx > 0 && colonIdx < entry.length - 1;
      })
  );

  return {
    textEnabled: parseBoolEnv("CLOUDFLARE_TEXT_ENABLED", false),
    visionEnabled: parseBoolEnv("CLOUDFLARE_VISION_ENABLED", false),
    imageEnabled: parseBoolEnv("CLOUDFLARE_IMAGE_ENABLED", false),
    enabledAgents,
    deepApprovedPairs,
  };
}

export function getCloudflareCredentials(): {
  accountId: string;
  apiToken: string;
} | null {
  const apiToken = process.env.CLOUDFLARE_AI_API_TOKEN?.trim() || "";
  const accountId =
    process.env.CLOUDFLARE_ACCOUNT_ID?.trim() ||
    process.env.R2_ACCOUNT_ID?.trim() ||
    "";
  if (!apiToken || !accountId) return null;
  return { accountId, apiToken };
}

// ---------------------------------------------------------------------------
// Shared In-Memory Daily Neuron Guard (Resets 00:00 UTC / 07:00 VN)
// ---------------------------------------------------------------------------

interface CloudflareNeuronState {
  dayUtc: string;
  usedNeurons: number;
  inFlightNeurons: number;
  lockedUntilUtcMs: number;
  lockReason?: string;
}

let neuronState: CloudflareNeuronState = {
  dayUtc: new Date().toISOString().slice(0, 10),
  usedNeurons: 0,
  inFlightNeurons: 0,
  lockedUntilUtcMs: 0,
};

function getUtcDayKey(now = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10);
}

export function getNextUtcMidnightMs(now = Date.now()): number {
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 0, 0);
}

function ensureCurrentUtcDay(now = Date.now()): CloudflareNeuronState {
  const today = getUtcDayKey(now);
  if (neuronState.dayUtc !== today) {
    neuronState = {
      dayUtc: today,
      usedNeurons: 0,
      inFlightNeurons: 0,
      lockedUntilUtcMs: 0,
    };
  }
  return neuronState;
}

export interface CloudflareNeuronReservation {
  estimatedNeurons: number;
  commit: (actualNeurons?: number) => void;
  release: (opts?: { refund?: boolean }) => void;
}

export function reserveCloudflareNeurons(
  estimatedNeurons: number,
  label: string
): {
  allowed: boolean;
  reason?: string;
  reservation?: CloudflareNeuronReservation;
  projectedTotal: number;
} {
  const now = Date.now();
  const state = ensureCurrentUtcDay(now);

  if (state.lockedUntilUtcMs > now) {
    const minsLeft = Math.ceil((state.lockedUntilUtcMs - now) / 60_000);
    return {
      allowed: false,
      reason: `cf_locked_until_utc_midnight(${minsLeft}m:${state.lockReason || "4006"})`,
      projectedTotal: state.usedNeurons + state.inFlightNeurons,
    };
  }

  if (!Number.isFinite(estimatedNeurons) || estimatedNeurons <= 0) {
    return {
      allowed: false,
      reason: "cf_unestimable_neuron_cost",
      projectedTotal: state.usedNeurons + state.inFlightNeurons,
    };
  }

  const currentTotal = state.usedNeurons + state.inFlightNeurons;
  const projectedTotal = currentTotal + Math.ceil(estimatedNeurons);

  if (
    currentTotal >= CLOUDFLARE_NEURON_HARD_BLOCK_THRESHOLD ||
    projectedTotal > CLOUDFLARE_NEURON_HARD_BLOCK_THRESHOLD
  ) {
    return {
      allowed: false,
      reason: `cf_neuron_guard_block(${projectedTotal}/${CLOUDFLARE_NEURON_HARD_BLOCK_THRESHOLD} of ${CLOUDFLARE_DAILY_FREE_NEURONS})`,
      projectedTotal,
    };
  }

  if (projectedTotal >= CLOUDFLARE_NEURON_WARN_THRESHOLD) {
    console.warn(
      `[CF-NeuronGuard] [${label}] Approaching daily free tier cap: ${projectedTotal}/${CLOUDFLARE_DAILY_FREE_NEURONS} Neurons (resets 00:00 UTC / 07:00 VN).`
    );
  }

  const reserved = Math.ceil(estimatedNeurons);
  state.inFlightNeurons += reserved;
  let finalized = false;

  return {
    allowed: true,
    projectedTotal,
    reservation: {
      estimatedNeurons: reserved,
      commit: (actualNeurons?: number) => {
        if (finalized) return;
        finalized = true;
        const s = ensureCurrentUtcDay();
        s.inFlightNeurons = Math.max(0, s.inFlightNeurons - reserved);
        s.usedNeurons += Math.ceil(actualNeurons ?? reserved);
      },
      release: (opts?: { refund?: boolean }) => {
        if (finalized) return;
        finalized = true;
        const s = ensureCurrentUtcDay();
        s.inFlightNeurons = Math.max(0, s.inFlightNeurons - reserved);
        if (!opts?.refund) {
          s.usedNeurons += reserved;
        }
      },
    },
  };
}

export function markCloudflareQuotaExhausted(reason = "4006"): void {
  const now = Date.now();
  const state = ensureCurrentUtcDay(now);
  state.lockedUntilUtcMs = getNextUtcMidnightMs(now);
  state.lockReason = reason;
  console.warn(
    `[CF-NeuronGuard] Workers AI locked until 00:00 UTC / 07:00 VN (reason=${reason}). Gemini and R2 remain unaffected.`
  );
}

export function getCloudflareNeuronSnapshot(): {
  dayUtc: string;
  usedNeurons: number;
  inFlightNeurons: number;
  hardBlockThreshold: number;
  dailyLimit: number;
  lockedUntilUtcIso: string | null;
} {
  const now = Date.now();
  const state = ensureCurrentUtcDay(now);
  return {
    dayUtc: state.dayUtc,
    usedNeurons: state.usedNeurons,
    inFlightNeurons: state.inFlightNeurons,
    hardBlockThreshold: CLOUDFLARE_NEURON_HARD_BLOCK_THRESHOLD,
    dailyLimit: CLOUDFLARE_DAILY_FREE_NEURONS,
    lockedUntilUtcIso:
      state.lockedUntilUtcMs > now ? new Date(state.lockedUntilUtcMs).toISOString() : null,
  };
}

/**
 * Official Cloudflare Workers AI Image pricing ($0.011 / 1,000 Neurons):
 * - flux-2-klein-9b: 1,363.64 Neurons first MP + 181.82 Neurons/additional MP + 181.82 Neurons/input MP
 * - flux-2-dev:      37.50 Neurons/output 512x512 tile/step + 18.75 Neurons/input 512x512 tile/step
 */
export function estimateImageGenerationNeurons(
  modelId: string,
  width: number,
  height: number,
  refImageCount = 0
): number {
  const outputMp = Math.max(0.5, (width * height) / 1_000_000);
  const safeRefs = Math.max(0, Math.min(4, Math.floor(refImageCount)));

  if (modelId.includes("dev")) {
    const outTiles = Math.max(1, Math.ceil(width / 512) * Math.ceil(height / 512));
    // Conservative default 25 steps + ~3 tiles per reference image
    const steps = 25;
    const outputNeurons = outTiles * steps * 37.5;
    const inputNeurons = safeRefs * 3 * steps * 18.75;
    return Math.ceil(outputNeurons + inputNeurons);
  }

  // flux-2-klein-9b: first MP = 1,363.64, subsequent MP = 181.82, conservative ~1 MP per ref image
  const extraOutputMp = Math.max(0, outputMp - 1);
  const total = 1_363.64 + extraOutputMp * 181.82 + safeRefs * 181.82;
  return Math.ceil(total);
}

export function computeActualTextVisionNeurons(params: {
  modelId: string;
  promptTokens?: number | null;
  completionTokens?: number | null;
  fallbackPromptTokens?: number;
  fallbackCompletionTokens?: number;
  imageCount?: number;
}): number | null {
  const spec = CLOUDFLARE_TEXT_VISION_MODELS[params.modelId];
  if (!spec) return null;
  const pTok =
    typeof params.promptTokens === "number" &&
    Number.isFinite(params.promptTokens) &&
    params.promptTokens > 0
      ? params.promptTokens
      : null;
  const cTok =
    typeof params.completionTokens === "number" &&
    Number.isFinite(params.completionTokens) &&
    params.completionTokens > 0
      ? params.completionTokens
      : null;
  if (pTok === null && cTok === null) return null;

  // Use conservative estimates for whichever half of usage is missing (never default missing half to 0)
  const effectivePromptTokens = pTok ?? Math.max(100, params.fallbackPromptTokens ?? 0);
  const effectiveCompletionTokens =
    cTok ?? Math.max(100, params.fallbackCompletionTokens ?? 0);
  const inputCost = (effectivePromptTokens / 1000) * spec.neuronsPer1kInputTokens;
  const outputCost = (effectiveCompletionTokens / 1000) * spec.neuronsPer1kOutputTokens;
  const imageCost = pTok === null ? (params.imageCount ?? 0) * spec.neuronsPerImage : 0;
  return Math.max(1, Math.ceil(inputCost + outputCost + imageCost));
}

export function estimateTextVisionNeurons(params: {
  modelId: string;
  inputChars: number;
  imageCount: number;
  maxOutputTokens: number;
}): number | null {
  const spec = CLOUDFLARE_TEXT_VISION_MODELS[params.modelId];
  if (!spec) return null;
  const estInputTokens = Math.max(100, Math.ceil(params.inputChars / 3.5));
  const inputCost = (estInputTokens / 1000) * spec.neuronsPer1kInputTokens;
  const outputCost = (params.maxOutputTokens / 1000) * spec.neuronsPer1kOutputTokens;
  const imageCost = params.imageCount * spec.neuronsPerImage;
  return Math.ceil(inputCost + outputCost + imageCost);
}

/**
 * Checks whether a Cloudflare Workers AI Text/Vision model is eligible for a given Agent & request.
 * Enforces:
 * - Feature flags (`CLOUDFLARE_TEXT_ENABLED`, `CLOUDFLARE_VISION_ENABLED`, `CLOUDFLARE_ENABLED_AGENTS`)
 * - Strict Quality approval allowlist (`CLOUDFLARE_DEEP_APPROVED_MODELS`) for Deep Strict tasks
 * - Exact capability match (never routes video/audio or vision-for-text-only models)
 */
export function isCloudflareModelEligible(params: {
  modelId: string;
  agentId: AiAgentId;
  strictQuality: boolean;
  isDeepTier: boolean;
  modalities: AiInputModality[];
  imageCount: number;
}): { eligible: boolean; reason?: string } {
  const creds = getCloudflareCredentials();
  if (!creds) return { eligible: false, reason: "cf_unconfigured" };

  const flags = getCloudflareAiFlags();
  const needsVision = params.modalities.includes("image") || params.imageCount > 0;
  const needsVideoOrAudio =
    params.modalities.includes("video") || params.modalities.includes("audio");

  if (needsVideoOrAudio) {
    return { eligible: false, reason: "cf_no_video_audio_support" };
  }
  if (needsVision && !flags.visionEnabled) {
    return { eligible: false, reason: "cf_vision_flag_off" };
  }
  if (!needsVision && !flags.textEnabled) {
    return { eligible: false, reason: "cf_text_flag_off" };
  }
  if (flags.enabledAgents && !flags.enabledAgents.has(params.agentId)) {
    return { eligible: false, reason: "cf_agent_not_enabled" };
  }

  // Deep Strict requires explicit per-(agentId:modelId) approval in addition to general flags (A5)
  if (params.isDeepTier && params.strictQuality) {
    const pairKey = `${params.agentId}:${params.modelId}`;
    if (!flags.deepApprovedPairs.has(pairKey)) {
      return { eligible: false, reason: `cf_not_approved_for_deep_strict(${pairKey})` };
    }
  }

  const spec = CLOUDFLARE_TEXT_VISION_MODELS[params.modelId];
  if (!spec) return { eligible: false, reason: "cf_model_not_in_allowlist" };
  if (needsVision && !spec.supportsVision) {
    return { eligible: false, reason: "cf_model_text_only" };
  }
  if (params.imageCount > spec.maxImages) {
    return { eligible: false, reason: `cf_too_many_images(${params.imageCount}>${spec.maxImages})` };
  }

  return { eligible: true };
}

export interface CloudflareTextVisionRequest {
  modelId: string;
  prompt: string;
  systemPrompt?: string;
  images?: Array<{ mimeType: string; base64: string }>;
  maxOutputTokens?: number;
  temperature?: number;
  expectJson?: boolean;
  signal: AbortSignal;
  label: string;
}

/**
 * Executes a single controlled Text or Vision request on Cloudflare Workers AI
 * under the shared Neuron Guard, preserving exact reference image order and
 * validating JSON strictly when `expectJson` is true.
 */
export async function runCloudflareTextOrVision(
  req: CloudflareTextVisionRequest
): Promise<string> {
  const creds = getCloudflareCredentials();
  if (!creds) {
    throw new Error("Cloudflare Workers AI chưa được cấu hình.");
  }

  const images = req.images ?? [];
  const maxOutputTokens = req.maxOutputTokens ?? 2048;
  const estNeurons = estimateTextVisionNeurons({
    modelId: req.modelId,
    inputChars: (req.systemPrompt?.length ?? 0) + req.prompt.length,
    imageCount: images.length,
    maxOutputTokens,
  });

  if (estNeurons === null) {
    throw new Error(`[${req.label}] Không ước tính được Neuron an toàn cho model ${req.modelId}.`);
  }

  const guard = reserveCloudflareNeurons(estNeurons, req.label);
  if (!guard.allowed || !guard.reservation) {
    throw new Error(`[${req.label}] Cloudflare Neuron Guard chặn (${guard.reason}).`);
  }

  const url = `https://api.cloudflare.com/client/v4/accounts/${creds.accountId}/ai/run/${req.modelId}`;
  const messages: Array<Record<string, unknown>> = [];
  if (req.systemPrompt?.trim()) {
    messages.push({ role: "system", content: req.systemPrompt.trim() });
  }

  if (images.length > 0) {
    const contentParts: Array<Record<string, unknown>> = [
      { type: "text", text: req.prompt },
      ...images.map((img) => ({
        type: "image_url",
        image_url: { url: `data:${img.mimeType || "image/jpeg"};base64,${img.base64}` },
      })),
    ];
    messages.push({ role: "user", content: contentParts });
  } else {
    messages.push({ role: "user", content: req.prompt });
  }

  const body: Record<string, unknown> = {
    messages,
    max_tokens: maxOutputTokens,
    temperature: req.temperature ?? 0.25,
  };
  if (req.expectJson) {
    body.response_format = { type: "json_object" };
  }

  let sent = false;
  try {
    sent = true;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${creds.apiToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: req.signal,
    });

    const rawText = await res.text();
    if (!res.ok) {
      const isQuota4006 =
        res.status === 429 ||
        rawText.includes("4006") ||
        /daily\s+free\s+allocation|neuron/i.test(rawText);
      if (isQuota4006) {
        markCloudflareQuotaExhausted(`http_${res.status}`);
      }
      guard.reservation.release({ refund: res.status === 401 || res.status === 403 });
      throw new Error(
        `[${req.label}] Cloudflare ${req.modelId} HTTP ${res.status}: ${rawText.slice(0, 180)}`
      );
    }

    const parsed = JSON.parse(rawText) as {
      success?: boolean;
      result?: {
        response?: string;
        choices?: Array<{ message?: { content?: string } }>;
        usage?: {
          prompt_tokens?: number;
          completion_tokens?: number;
          total_tokens?: number;
        };
      };
      errors?: Array<{ code?: number; message?: string }>;
    };

    const fallbackPromptTokens = Math.max(
      100,
      Math.ceil(((req.systemPrompt?.length ?? 0) + req.prompt.length) / 3.5)
    );
    const actualNeurons = computeActualTextVisionNeurons({
      modelId: req.modelId,
      promptTokens: parsed?.result?.usage?.prompt_tokens,
      completionTokens: parsed?.result?.usage?.completion_tokens,
      fallbackPromptTokens,
      fallbackCompletionTokens: maxOutputTokens,
      imageCount: images.length,
    });

    const outputText =
      parsed?.result?.response ??
      parsed?.result?.choices?.[0]?.message?.content ??
      "";

    if (!outputText || typeof outputText !== "string") {
      guard.reservation.release({ refund: false });
      throw new Error(`[${req.label}] Cloudflare ${req.modelId} returned empty response.`);
    }

    if (req.expectJson) {
      const cleaned = outputText
        .replace(/^```json\s*/i, "")
        .replace(/```\s*$/, "")
        .trim();
      try {
        JSON.parse(cleaned);
      } catch {
        guard.reservation.release({ refund: false });
        throw new Error(
          `[${req.label}] Cloudflare ${req.modelId} returned invalid JSON (rejected without retry).`
        );
      }
      guard.reservation.commit(actualNeurons ?? undefined);
      return cleaned;
    }

    guard.reservation.commit(actualNeurons ?? undefined);
    return outputText;
  } catch (err) {
    guard.reservation.release({ refund: !sent });
    throw err;
  }
}

/**
 * Convenience helper for `generateObject` call sites:
 * Calls Cloudflare Workers AI with JSON mode under the shared Neuron Guard,
 * parses JSON, and strictly validates against the caller's existing Zod schema
 * (invalid JSON or schema mismatch throws immediately without extra AI repair calls).
 */
export async function runCloudflareStructuredObject<T extends z.ZodTypeAny>(params: {
  modelId: string;
  schema: T;
  prompt: string;
  systemPrompt?: string;
  images?: Array<{ mimeType: string; base64: string }>;
  maxOutputTokens?: number;
  temperature?: number;
  signal: AbortSignal;
  label: string;
}): Promise<{ object: z.infer<T> }> {
  const jsonPrompt = `${params.prompt}\n\nSTRICT OUTPUT FORMAT: Reply ONLY with ONE valid JSON object matching the required fields (no markdown fences, no commentary).`;
  const rawJson = await runCloudflareTextOrVision({
    modelId: params.modelId,
    prompt: jsonPrompt,
    systemPrompt: params.systemPrompt,
    images: params.images,
    maxOutputTokens: params.maxOutputTokens,
    temperature: params.temperature,
    expectJson: true,
    signal: params.signal,
    label: params.label,
  });
  const parsed = JSON.parse(rawJson);
  const validated = params.schema.parse(parsed);
  return { object: validated };
}

/**
 * Convenience helper for `generateText` call sites (e.g. KOC DNA / Makeup Extract).
 */
export async function runCloudflareText(params: {
  modelId: string;
  prompt: string;
  systemPrompt?: string;
  images?: Array<{ mimeType: string; base64: string }>;
  maxOutputTokens?: number;
  temperature?: number;
  signal: AbortSignal;
  label: string;
}): Promise<{ text: string }> {
  const text = await runCloudflareTextOrVision({
    modelId: params.modelId,
    prompt: params.prompt,
    systemPrompt: params.systemPrompt,
    images: params.images,
    maxOutputTokens: params.maxOutputTokens,
    temperature: params.temperature,
    expectJson: false,
    signal: params.signal,
    label: params.label,
  });
  return { text };
}

