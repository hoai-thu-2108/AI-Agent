import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { GoogleGenAI } from "@google/genai";
import {
  AGENT_ROUTING_POLICIES,
  TASK_TIER_CHAINS,
  buildAiSdkGoogleOptions,
  buildGenAiThinkingConfig,
  classifyGeminiErrorDetailed,
  getAgentRoutingPolicy,
  getEffectiveGeminiChain,
  getGeminiQuotaSnapshot,
  getModelSpec,
  getNextPacificMidnightMs,
  getRecentGeminiLogs,
  getRecommendedMaxOutputTokens,
  isDeepStrictQualityEnabled,
  isLiteModelId,
  lockProjectModelUntilPtMidnight,
  markModelGlobalCooldown,
  markProjectModelCooldown,
  recordGeminiExecutionLog,
  recordModelTimeoutAndCheckCooldown,
  reserveGeminiSlot,
  resolveProjectIdForKeyAlias,
  type AgentPriority,
  type AiAgentId,
  type AiInputModality,
  type GeminiAttemptTrace,
  type GeminiKeyAlias,
  type GeminiTaskTier,
} from "./gemini-registry";
import {
  getCloudflareNeuronSnapshot,
  isCloudflareModelEligible,
  runCloudflareStructuredObject,
  runCloudflareText,
  runCloudflareTextOrVision,
} from "./cloudflare-ai";

export {
  AGENT_ROUTING_POLICIES,
  TASK_TIER_CHAINS,
  buildAiSdkGoogleOptions,
  buildGenAiThinkingConfig,
  getAgentRoutingPolicy,
  getCloudflareNeuronSnapshot,
  getGeminiQuotaSnapshot,
  getRecentGeminiLogs,
  getRecommendedMaxOutputTokens,
  isDeepStrictQualityEnabled,
  runCloudflareStructuredObject,
  runCloudflareText,
  runCloudflareTextOrVision,
  type AgentPriority,
  type AiAgentId,
  type AiInputModality,
  type GeminiKeyAlias,
  type GeminiTaskTier,
};

export type GeminiKeySlot = "primary" | "creative" | "editor";

export interface GeminiKeyEntry {
  alias: GeminiKeyAlias;
  apiKey: string;
  projectId: string;
  isProjectMapped: boolean;
}

const CANONICAL_KEY_ORDER: GeminiKeyAlias[] = ["K1", "K2", "K3", "K4"];

function readRawAliasKeys(): Record<GeminiKeyAlias, string> {
  return {
    K1:
      process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim() ||
      process.env.GEMINI_API_KEY?.trim() ||
      "",
    K2: process.env.GEMINI_BACKUP_API_KEY_1?.trim() || "",
    K3: process.env.GEMINI_BACKUP_API_KEY_2?.trim() || "",
    K4: process.env.GEMINI_EDITOR_API_KEY?.trim() || "",
  };
}

/**
 * Resolves ordered, deduplicated Gemini API key entries using Key Affinity:
 * preferredKey first, followed by K1 -> K2 -> K3 -> K4 (skipping already-checked keys).
 * Never exposes or logs raw API key strings.
 */
export function getOrderedGeminiKeyEntries(opts?: {
  slot?: GeminiKeySlot;
  preferredKey?: GeminiKeyAlias;
  allowedKeys?: GeminiKeyAlias[];
}): GeminiKeyEntry[] {
  const rawMap = readRawAliasKeys();
  const allowedSet = new Set<GeminiKeyAlias>(opts?.allowedKeys ?? CANONICAL_KEY_ORDER);

  const slotPreferred: GeminiKeyAlias =
    opts?.preferredKey ??
    (opts?.slot === "editor" ? "K4" : opts?.slot === "creative" ? "K2" : "K1");

  const order: GeminiKeyAlias[] = [];
  if (allowedSet.has(slotPreferred)) order.push(slotPreferred);
  for (const alias of CANONICAL_KEY_ORDER) {
    if (allowedSet.has(alias) && !order.includes(alias)) {
      order.push(alias);
    }
  }

  const seenRawKeys = new Set<string>();
  const entries: GeminiKeyEntry[] = [];
  for (const alias of order) {
    const apiKey = rawMap[alias];
    if (!apiKey || seenRawKeys.has(apiKey)) continue;
    seenRawKeys.add(apiKey);
    const { projectId, isMapped } = resolveProjectIdForKeyAlias(alias);
    entries.push({ alias, apiKey, projectId, isProjectMapped: isMapped });
  }

  if (entries.length === 0) {
    throw new Error(
      "Thiếu biến môi trường GOOGLE_GENERATIVE_AI_API_KEY. Hãy lấy key miễn phí tại Google AI Studio và thêm vào .env.local hoặc Vercel Settings."
    );
  }
  return entries;
}

export function getGeminiKeyPool(slot: GeminiKeySlot = "primary"): string[] {
  return getOrderedGeminiKeyEntries({ slot }).map((e) => e.apiKey);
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
 * Exact API-verified Free Tier model defaults (zero billing, zero paid-only models).
 */
export const AI_MODELS = {
  deep: process.env.GEMINI_DEEP_MODEL || "gemini-4-hydrogen",
  creative:
    process.env.GEMINI_CREATIVE_MODEL ||
    process.env.GEMINI_DEEP_MODEL ||
    "gemini-4-hydrogen",
  standard: process.env.GEMINI_STANDARD_MODEL || "gemini-3.8-flash",
  text:
    process.env.GEMINI_TEXT_MODEL ||
    process.env.GEMINI_STANDARD_MODEL ||
    "gemini-3.8-flash",
  lite: process.env.GEMINI_LITE_MODEL || "gemini-3.5-flash-lite",
  image: process.env.GEMINI_IMAGE_MODEL || "gemini-3.1-flash-image",
  veo: process.env.VEO_MODEL || "veo-3.0-generate-001",
};

export function getTextFallbackModels(
  tier?: GeminiTaskTier,
  strictQuality?: boolean
): string[] {
  const custom = process.env.GEMINI_FALLBACK_MODELS;
  const customList = custom
    ? custom
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    : undefined;
  return getEffectiveGeminiChain(tier ?? "standard", {
    strictQuality,
    customFallbacks: customList,
  });
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    const causeMsg =
      error.cause instanceof Error ? ` (${error.cause.message})` : "";
    return `${error.message}${causeMsg}`;
  }
  return String(error);
}

function resolveCandidateModels(params: {
  primaryModel: string;
  tier: GeminiTaskTier;
  strictQuality: boolean;
  explicitFallbacks?: string[];
}): string[] {
  const fallbacks =
    params.explicitFallbacks ??
    getTextFallbackModels(params.tier, params.strictQuality);
  const raw = Array.from(new Set([params.primaryModel, ...fallbacks]));
  // Enforce Strict Quality at every selection boundary (A2 #2 & A3 #7)
  if (params.tier === "deep" && params.strictQuality) {
    return raw.filter((id) => !isLiteModelId(id));
  }
  return raw;
}

function isRpdAttemptReason(reason?: string): boolean {
  if (!reason) return false;
  return (
    reason.includes("rpd_locked") ||
    reason.includes("quota_rpd") ||
    reason.includes("rpd_limit") ||
    reason.includes("quota_limit_zero")
  );
}

function isTimeoutAttemptReason(reason?: string): boolean {
  if (!reason) return false;
  const lower = reason.toLowerCase();
  return lower === "timeout" || lower.includes("timeout");
}

function buildExhaustionError(params: {
  lastError: unknown;
  tier: GeminiTaskTier;
  strictQuality: boolean;
  attempts: GeminiAttemptTrace[];
}): Error {
  const anyRpdLocked = params.attempts.some((a) => isRpdAttemptReason(a.reason));
  const anyTimeout = params.attempts.some((a) => isTimeoutAttemptReason(a.reason));
  const geminiAttempts = params.attempts.filter(
    (a) => a.provider === "gemini" && a.reason !== "same_project_already_failed"
  );
  const allGeminiRpdExhausted =
    geminiAttempts.length > 0 &&
    geminiAttempts.every((a) => isRpdAttemptReason(a.reason));

  if (params.tier === "deep" && params.strictQuality) {
    const resetIso = new Date(getNextPacificMidnightMs()).toLocaleTimeString("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Ho_Chi_Minh",
    });
    if (allGeminiRpdExhausted && !anyTimeout) {
      return new Error(
        `Các model Deep (Gemini 4 Hydrogen → 3.8/3.6/3 Flash) đã hết quota Free Tier trong ngày (reset lúc 00:00 Pacific Time ≈ ${resetIso} giờ VN). Hệ thống đang bật Strict Quality nên không tự hạ xuống Flash Lite.`
      );
    }
    if (anyRpdLocked && anyTimeout) {
      return new Error(
        `Một số key/model Deep đã hết quota ngày, các key/model dự phòng còn lại bị quá thời gian phản hồi (timeout). Vui lòng thử lại sau ít giây — hệ thống vẫn giữ Strict Quality và không tự hạ xuống Flash Lite.`
      );
    }
    if (anyTimeout) {
      return new Error(
        `Các model Deep (Strict Quality) bị quá thời gian phản hồi (timeout) trong ngân sách 54s. Vui lòng thử lại sau ít giây.`
      );
    }
    return new Error(
      `Các model Deep (Strict Quality) đều đang quá tải hoặc chạm giới hạn tạm thời. Vui lòng thử lại sau ít phút (hệ thống không tự hạ xuống Flash Lite để bảo toàn chất lượng).`
    );
  }
  if (params.lastError instanceof Error) {
    return params.lastError;
  }
  return new Error(
    "Tất cả key và model Gemini Free Tier dự phòng đều đang bận hoặc hết quota tạm thời. Vui lòng thử lại sau ít giây."
  );
}

export interface HybridFallbackOptions<T = unknown> {
  agentId?: AiAgentId;
  tier?: GeminiTaskTier;
  priority?: AgentPriority;
  strictQuality?: boolean;
  slot?: GeminiKeySlot;
  perModelTimeoutMs?: number;
  totalBudgetMs?: number;
  fallbacks?: string[];
  label?: string;
  estimatedTokens?: number;
  modalities?: AiInputModality[];
  imageCount?: number;
  /** Optional controlled Cloudflare Workers AI fallback executor (OFF by default unless ENV flags & allowlist enable it) */
  cloudflareFallback?: (cfModelId: string, signal: AbortSignal) => Promise<T>;
}

/**
 * Shared Hybrid Priority Router core (A2–A5):
 * - Model First -> Key Affinity -> Skip same-project exhausted buckets
 * - Synchronous Priority + In-flight Reservation before await
 * - Granular 429/404/Timeout handling (no global cooldown on 1 single timeout)
 * - Strict Quality guard (Deep Strict stops at gemini-3-flash-preview)
 * - Optional controlled Cloudflare Workers AI cross-provider fallback under shared deadline & Neuron Guard
 */
async function executeHybridRouting<T>(params: {
  primaryModel: string;
  options?: HybridFallbackOptions<T>;
  defaultSlot: GeminiKeySlot;
  invokeGemini: (
    entry: GeminiKeyEntry,
    modelId: string,
    signal: AbortSignal
  ) => Promise<T>;
}): Promise<T> {
  const opts = params.options;
  const policy = getAgentRoutingPolicy(opts?.agentId);
  const tier: GeminiTaskTier =
    opts?.tier ??
    (opts?.agentId
      ? policy.tier
      : params.primaryModel === AI_MODELS.deep || params.primaryModel === AI_MODELS.creative
        ? "deep"
        : params.primaryModel === AI_MODELS.lite || isLiteModelId(params.primaryModel)
          ? "lite"
          : "standard");
  const priority: AgentPriority = opts?.priority ?? policy.priority;
  const strictQuality: boolean =
    tier === "deep"
      ? isDeepStrictQualityEnabled(opts?.strictQuality)
      : Boolean(opts?.strictQuality);

  const keyEntries = getOrderedGeminiKeyEntries({
    slot: opts?.slot ?? params.defaultSlot,
    preferredKey: opts?.agentId ? policy.preferredKey : undefined,
    allowedKeys: opts?.agentId ? policy.allowedKeys : undefined,
  });

  const models = resolveCandidateModels({
    primaryModel: params.primaryModel,
    tier,
    strictQuality,
    explicitFallbacks: opts?.fallbacks,
  });

  // Hard total deadline capped at 54,000ms (leaves ~6s headroom for DB/cold-start under Vercel Hobby's 60s limit)
  const totalBudgetMs = Math.min(opts?.totalBudgetMs ?? 45_000, 54_000);
  const deadline = Date.now() + totalBudgetMs;
  const startTime = Date.now();
  const label = opts?.label ?? (opts?.agentId ? `Agent:${opts.agentId}` : "AI");
  const estimatedTokens = opts?.estimatedTokens ?? 2_000;
  const modalities = opts?.modalities ?? policy.modalities;
  const imageCount = opts?.imageCount ?? 0;

  const attempts: GeminiAttemptTrace[] = [];
  let lastError: unknown = null;

  // Build effective cross-provider execution plan from policy.experimentalProviderOrder (A2 & A5).
  // When Cloudflare flags are OFF (default) or callback is absent, CF steps are skipped in 0ms -> pure Gemini.
  const canConsiderCloudflare = Boolean(
    opts?.cloudflareFallback && policy.allowCloudflareForMedia
  );

  // Pre-check which Cloudflare steps are actually eligible right now so we can reserve
  // deadline headroom (12s) for trailing CF steps and never let Gemini starve Cloudflare.
  const providerOrder = policy.experimentalProviderOrder.length
    ? policy.experimentalProviderOrder
    : [{ provider: "gemini" as const }];

  const eligibleCfIndices = new Set<number>();
  if (canConsiderCloudflare) {
    providerOrder.forEach((step, idx) => {
      if (step.provider === "cloudflare") {
        const check = isCloudflareModelEligible({
          modelId: step.modelId,
          agentId: policy.agentId,
          strictQuality,
          isDeepTier: tier === "deep",
          modalities,
          imageCount,
        });
        if (check.eligible) {
          eligibleCfIndices.add(idx);
        } else {
          attempts.push({
            provider: "cloudflare",
            modelId: step.modelId,
            keyAlias: "CF",
            status: "skipped_quota",
            latencyMs: 0,
            reason: check.reason,
          });
        }
      }
    });
  }

  for (let stepIdx = 0; stepIdx < providerOrder.length; stepIdx++) {
    const step = providerOrder[stepIdx];

    if (step.provider === "cloudflare") {
      if (!canConsiderCloudflare || !opts?.cloudflareFallback || !eligibleCfIndices.has(stepIdx)) {
        continue;
      }
      const remainingMs = deadline - Date.now();
      if (remainingMs < 3_500) break;

      const cfStart = Date.now();
      try {
        const res = await opts.cloudflareFallback(
          step.modelId,
          AbortSignal.timeout(Math.min(18_000, remainingMs))
        );
        attempts.push({
          provider: "cloudflare",
          modelId: step.modelId,
          keyAlias: "CF",
          status: "ok",
          latencyMs: Date.now() - cfStart,
        });
        recordGeminiExecutionLog({
          timestamp: new Date().toISOString(),
          label,
          agentId: policy.agentId,
          priority,
          tier,
          strictQuality,
          resolvedProvider: "cloudflare",
          resolvedModel: step.modelId,
          keyAlias: "CF",
          totalLatencyMs: Date.now() - startTime,
          usedFallback: attempts.length > 1,
          attempts,
        });
        return res;
      } catch (cfErr) {
        lastError = cfErr;
        attempts.push({
          provider: "cloudflare",
          modelId: step.modelId,
          keyAlias: "CF",
          status: "error",
          latencyMs: Date.now() - cfStart,
          reason: getErrorMessage(cfErr).slice(0, 80),
        });
        continue;
      }
    }

    // --- Gemini Provider Step (Model First -> Key Affinity -> Same-Project Skip) ---
    // If an eligible Cloudflare step follows Gemini in the plan, reserve headroom for CF
    // WITHOUT ever extending past the global hard `deadline` (even in CF -> Gemini -> CF chains).
    const hasTrailingEligibleCf = Array.from(eligibleCfIndices).some((idx) => idx > stepIdx);
    const remainingTotalMs = deadline - Date.now();
    if (remainingTotalMs < 3_500) break;
    const geminiPhaseDeadline = hasTrailingEligibleCf
      ? remainingTotalMs > 24_000
        ? deadline - 12_000
        : remainingTotalMs > 16_000
          ? deadline - Math.floor(remainingTotalMs * 0.4)
          : deadline
      : deadline;

    for (let mIdx = 0; mIdx < models.length; mIdx++) {
      const modelId = models[mIdx];
      const spec = getModelSpec(modelId);
      // Long storyboard JSON generation (`lookbook_storyboard`, `creative_director`) allows up to 24s/model
      // when total 45s budget & trailing Cloudflare headroom allow; all other agents stay capped at 18s.
      const perModelCapMs =
        policy.agentId === "lookbook_storyboard" || policy.agentId === "creative_director"
          ? 24_000
          : 18_000;
      const defaultPerModelTimeout = Math.min(
        opts?.perModelTimeoutMs ?? spec?.defaultTimeoutMs ?? 18_000,
        perModelCapMs
      );
      const failedProjectsThisModel = new Set<string>();

      for (let kIdx = 0; kIdx < keyEntries.length; kIdx++) {
        const remainingMs = geminiPhaseDeadline - Date.now();
        if (remainingMs < 3_500) {
          break;
        }

        const entry = keyEntries[kIdx];
        if (failedProjectsThisModel.has(entry.projectId)) {
          attempts.push({
            provider: "gemini",
            modelId,
            keyAlias: entry.alias,
            projectId: entry.projectId,
            status: "skipped_quota",
            latencyMs: 0,
            reason: "same_project_already_failed",
          });
          continue;
        }

        const slotRes = reserveGeminiSlot({
          projectId: entry.projectId,
          modelId,
          priority,
          estimatedTokens,
        });

        if (!slotRes.allowed || !slotRes.reservation) {
          attempts.push({
            provider: "gemini",
            modelId,
            keyAlias: entry.alias,
            projectId: entry.projectId,
            status: "skipped_quota",
            latencyMs: 0,
            reason: slotRes.reason,
          });
          if (slotRes.reason?.startsWith("model_cooldown")) {
            break;
          }
          failedProjectsThisModel.add(entry.projectId);
          continue;
        }

        const reservation = slotRes.reservation;
        const attemptStart = Date.now();
        const attemptTimeoutMs = Math.min(defaultPerModelTimeout, remainingMs);

        try {
          const result = await params.invokeGemini(
            entry,
            modelId,
            AbortSignal.timeout(attemptTimeoutMs)
          );
          const latencyMs = Date.now() - attemptStart;
          reservation.commit();
          attempts.push({
            provider: "gemini",
            modelId,
            keyAlias: entry.alias,
            projectId: entry.projectId,
            status: "ok",
            latencyMs,
          });
          recordGeminiExecutionLog({
            timestamp: new Date().toISOString(),
            label,
            agentId: policy.agentId,
            priority,
            tier,
            strictQuality,
            resolvedProvider: "gemini",
            resolvedModel: modelId,
            keyAlias: entry.alias,
            totalLatencyMs: Date.now() - startTime,
            usedFallback: mIdx > 0 || kIdx > 0 || attempts.length > 1,
            attempts,
          });
          return result;
        } catch (error) {
          lastError = error;
          const latencyMs = Date.now() - attemptStart;
          const classified = classifyGeminiErrorDetailed(error);

          attempts.push({
            provider: "gemini",
            modelId,
            keyAlias: entry.alias,
            projectId: entry.projectId,
            status: "error",
            latencyMs,
            reason: classified.kind,
          });

          switch (classified.kind) {
            case "quota_limit_zero":
            case "quota_rpd":
              reservation.release({ refundRpd: true, refundRpm: true });
              lockProjectModelUntilPtMidnight(entry.projectId, modelId, classified.kind);
              failedProjectsThisModel.add(entry.projectId);
              continue;

            case "quota_rpm":
            case "quota_tpm":
              reservation.release({ refundRpd: true, refundRpm: true });
              markProjectModelCooldown(
                entry.projectId,
                modelId,
                classified.retryDelayMs ?? 65_000,
                classified.kind
              );
              failedProjectsThisModel.add(entry.projectId);
              continue;

            case "overload_429":
              reservation.release({ refundRpd: true, refundRpm: true });
              markProjectModelCooldown(
                entry.projectId,
                modelId,
                classified.retryDelayMs ?? 20_000,
                classified.kind
              );
              failedProjectsThisModel.add(entry.projectId);
              continue;

            case "project_no_access_404":
              reservation.release({ refundRpd: true, refundRpm: true });
              lockProjectModelUntilPtMidnight(entry.projectId, modelId, "404_project");
              failedProjectsThisModel.add(entry.projectId);
              continue;

            case "overload_503":
              reservation.release({ refundRpd: false, refundRpm: false });
              markModelGlobalCooldown(modelId, 45_000, "503");
              break;

            case "timeout":
              reservation.release({ refundRpd: false, refundRpm: false });
              recordModelTimeoutAndCheckCooldown(modelId);
              break;

            case "model_not_found_404":
              reservation.release({ refundRpd: true, refundRpm: true });
              markModelGlobalCooldown(modelId, 600_000, "404_model");
              break;

            case "schema_json":
              reservation.release({ refundRpd: false, refundRpm: false });
              break;

            case "endpoint_error_404":
            case "bad_request_400":
            case "user_abort":
            case "fatal":
            default:
              reservation.release({
                refundRpd:
                  classified.kind === "bad_request_400" ||
                  classified.kind === "endpoint_error_404",
                refundRpm:
                  classified.kind === "bad_request_400" ||
                  classified.kind === "endpoint_error_404",
              });
              recordGeminiExecutionLog({
                timestamp: new Date().toISOString(),
                label,
                agentId: policy.agentId,
                priority,
                tier,
                strictQuality,
                resolvedProvider: null,
                resolvedModel: null,
                keyAlias: null,
                totalLatencyMs: Date.now() - startTime,
                usedFallback: attempts.length > 1,
                attempts,
              });
              throw error;
          }
          break;
        }
      }
    }
  }

  recordGeminiExecutionLog({
    timestamp: new Date().toISOString(),
    label,
    agentId: policy.agentId,
    priority,
    tier,
    strictQuality,
    resolvedProvider: null,
    resolvedModel: null,
    keyAlias: null,
    totalLatencyMs: Date.now() - startTime,
    usedFallback: attempts.length > 1,
    attempts,
  });

  throw buildExhaustionError({ lastError, tier, strictQuality, attempts });
}

/**
 * Runs a Gemini `@google/genai` task with Hybrid Priority Routing (Model First,
 * Key Affinity, Project-level PT Quota, Priority & In-Flight Reservation, Strict Quality).
 */
export async function runWithKeyAndModelFallback<T>(
  slot: GeminiKeySlot,
  primaryModel: string,
  task: (client: GoogleGenAI, modelId: string, signal: AbortSignal) => Promise<T>,
  options?: HybridFallbackOptions<T>
): Promise<T> {
  return executeHybridRouting({
    primaryModel,
    options,
    defaultSlot: slot,
    invokeGemini: (entry, modelId, signal) => {
      const client = new GoogleGenAI({ apiKey: entry.apiKey });
      return task(client, modelId, signal);
    },
  });
}

/**
 * Runs a Gemini `@ai-sdk/google` (or custom) task with Hybrid Priority Routing (Model First,
 * Key Affinity, Project-level PT Quota, Priority & In-Flight Reservation, Strict Quality).
 */
export async function runWithModelFallback<T>(
  primaryModel: string,
  task: (
    modelId: string,
    signal: AbortSignal,
    googleProvider: ReturnType<typeof createGoogleGenerativeAI>
  ) => Promise<T>,
  options?: HybridFallbackOptions<T>
): Promise<T> {
  const defaultSlot: GeminiKeySlot =
    options?.slot ??
    (primaryModel === AI_MODELS.deep || primaryModel === AI_MODELS.creative
      ? "creative"
      : "primary");
  return executeHybridRouting({
    primaryModel,
    options,
    defaultSlot,
    invokeGemini: (entry, modelId, signal) => {
      const provider = createGoogleGenerativeAI({ apiKey: entry.apiKey });
      return task(modelId, signal, provider);
    },
  });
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
    lower.includes("rate limit") ||
    lower.includes("strict quality");

  if (isQuotaOrRateLimit) {
    if (context === "image") {
      return {
        status: 429,
        message:
          'API tạo ảnh đang tắt hoặc hết quota Free Tier. Hãy bấm nút "Copy Prompt Try-on" (hoặc Copy Prompt góc quay) để tạo ảnh miễn phí trên Google Flow / Whisk rồi bấm "Upload ảnh ngoài" — hệ thống vẫn tự chấm điểm AI QA miễn phí!',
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
      message: lower.includes("strict quality")
        ? raw
        : "Gemini API Free Tier đang vượt giới hạn tần suất tạm thời (429). Vui lòng chờ vài giây rồi thử lại.",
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
