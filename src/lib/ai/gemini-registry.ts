import { ThinkingLevel, type ThinkingConfig } from "@google/genai";

/**
 * Gemini API Free Tier Model Registry, Hybrid Priority Policy Table,
 * Project-Level Quota Tracker (America/Los_Angeles PT reset),
 * Priority + In-Flight Reservation, and Granular 429/404/Timeout Circuit Breaker.
 *
 * NON-NEGOTIABLE POLICY:
 * - Strictly Free Tier models only (zero billing, zero paid-only models).
 * - Model IDs verified directly via GET /v1beta/models on Google AI Studio.
 * - In-memory state only (Method A): resets on serverless cold start;
 *   synchronized reactively from real API 429/404/503 responses.
 */

export type GeminiTaskTier = "deep" | "standard" | "lite" | "vision_fast";
export type AgentPriority = "P0" | "P1" | "P2";
export type GeminiKeyAlias = "K1" | "K2" | "K3" | "K4";
export type ThinkingMode = "level" | "budget" | "none";
export type AiInputModality = "text" | "image" | "video" | "audio";

export type AiAgentId =
  | "creative_director"
  | "lookbook_storyboard"
  | "product_analyst"
  | "image_qa"
  | "motion_qa"
  | "script_repair"
  | "koc_dna"
  | "styling_vision"
  | "wardrobe_analysis"
  | "auto_director"
  | "bgm_analyzer"
  | "bulk_match"
  | "text_overlay"
  | "social_writer"
  | "url_ingest"
  | "hook_suggest"
  | "generic";

export interface FreeTierModelSpec {
  id: string;
  displayName: string;
  rpmLimit: number;
  tpmLimit: number;
  rpdLimit: number;
  inputTokenLimit: number;
  outputTokenLimit: number;
  supportsVision: boolean;
  supportsVideo: boolean;
  supportsAudio: boolean;
  supportsStructuredJson: boolean;
  thinkingMode: ThinkingMode;
  /** True for 20-RPD scarce models protected by P0/P1/P2 priority reservation */
  isProtectedQuota: boolean;
  /** Default per-attempt timeout (ms) tuned for Vercel Hobby 60s ceiling */
  defaultTimeoutMs: number;
}

/**
 * Exact API-verified Free Tier model catalog (verified via /v1beta/models).
 */
export const FREE_TIER_GEMINI_MODELS = {
  "gemini-4-hydrogen": {
    id: "gemini-4-hydrogen",
    displayName: "Gemini 4 Hydrogen",
    rpmLimit: 5,
    tpmLimit: 250_000,
    rpdLimit: 20,
    inputTokenLimit: 1_048_576,
    outputTokenLimit: 65_536,
    supportsVision: true,
    supportsVideo: true,
    supportsAudio: true,
    supportsStructuredJson: true,
    thinkingMode: "level",
    isProtectedQuota: true,
    defaultTimeoutMs: 18_000,
  },
  "gemini-3.8-flash": {
    id: "gemini-3.8-flash",
    displayName: "Gemini 3.8 Flash",
    rpmLimit: 5,
    tpmLimit: 250_000,
    rpdLimit: 20,
    inputTokenLimit: 1_048_576,
    outputTokenLimit: 65_536,
    supportsVision: true,
    supportsVideo: true,
    supportsAudio: true,
    supportsStructuredJson: true,
    thinkingMode: "level",
    isProtectedQuota: true,
    defaultTimeoutMs: 18_000,
  },
  "gemini-3.6-flash": {
    id: "gemini-3.6-flash",
    displayName: "Gemini 3.6 Flash",
    rpmLimit: 5,
    tpmLimit: 250_000,
    rpdLimit: 20,
    inputTokenLimit: 1_048_576,
    outputTokenLimit: 65_536,
    supportsVision: true,
    supportsVideo: true,
    supportsAudio: true,
    supportsStructuredJson: true,
    thinkingMode: "level",
    isProtectedQuota: true,
    defaultTimeoutMs: 16_000,
  },
  "gemini-3-flash-preview": {
    id: "gemini-3-flash-preview",
    displayName: "Gemini 3 Flash",
    rpmLimit: 5,
    tpmLimit: 250_000,
    rpdLimit: 20,
    inputTokenLimit: 1_048_576,
    outputTokenLimit: 65_536,
    supportsVision: true,
    supportsVideo: true,
    supportsAudio: true,
    supportsStructuredJson: true,
    thinkingMode: "budget",
    isProtectedQuota: true,
    defaultTimeoutMs: 15_000,
  },
  "gemini-3.5-flash-lite": {
    id: "gemini-3.5-flash-lite",
    displayName: "Gemini 3.5 Flash Lite",
    rpmLimit: 15,
    tpmLimit: 250_000,
    rpdLimit: 500,
    inputTokenLimit: 1_048_576,
    outputTokenLimit: 65_536,
    supportsVision: true,
    supportsVideo: true,
    supportsAudio: true,
    supportsStructuredJson: true,
    // Verified via live probe: passing thinkingBudget: 0 causes HTTP 400 INVALID_ARGUMENT
    thinkingMode: "none",
    isProtectedQuota: false,
    defaultTimeoutMs: 14_000,
  },
  "gemini-3.1-flash-lite": {
    id: "gemini-3.1-flash-lite",
    displayName: "Gemini 3.1 Flash Lite",
    rpmLimit: 15,
    tpmLimit: 250_000,
    rpdLimit: 500,
    inputTokenLimit: 1_048_576,
    outputTokenLimit: 65_536,
    supportsVision: true,
    supportsVideo: true,
    supportsAudio: true,
    supportsStructuredJson: true,
    thinkingMode: "budget",
    isProtectedQuota: false,
    defaultTimeoutMs: 12_000,
  },
} as const satisfies Record<string, FreeTierModelSpec>;

export type FreeTierModelId = keyof typeof FREE_TIER_GEMINI_MODELS;

/**
 * Default ordered fallback chains per semantic task tier (100% Free Tier).
 * Deep Strict stops at `gemini-3-flash-preview` (NEVER drops to Flash Lite).
 */
export const TASK_TIER_CHAINS: Record<GeminiTaskTier, FreeTierModelId[]> = {
  deep: [
    "gemini-4-hydrogen",
    "gemini-3.8-flash",
    "gemini-3.6-flash",
    "gemini-3-flash-preview",
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
  ],
  standard: [
    "gemini-3.8-flash",
    "gemini-3.6-flash",
    "gemini-3-flash-preview",
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
  ],
  vision_fast: [
    "gemini-3.8-flash",
    "gemini-3-flash-preview",
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
  ],
  lite: [
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
    "gemini-3-flash-preview",
    "gemini-3.6-flash",
    "gemini-3.8-flash",
  ],
};

export const DEEP_STRICT_MAX_CHAIN: FreeTierModelId[] = [
  "gemini-4-hydrogen",
  "gemini-3.8-flash",
  "gemini-3.6-flash",
  "gemini-3-flash-preview",
];

/**
 * Strict Quality policy: defaults to `true` for Deep tier.
 * Invalid/unexpected ENV values NEVER disable protection (only explicit "false" disables it).
 */
export function isDeepStrictQualityEnabled(override?: boolean): boolean {
  if (typeof override === "boolean") return override;
  const raw = process.env.GEMINI_DEEP_STRICT_QUALITY?.trim().toLowerCase();
  if (raw === "false") return false;
  return true;
}

export function isLiteModelId(modelId: string): boolean {
  return modelId.toLowerCase().includes("lite");
}

export function getEffectiveGeminiChain(
  tier: GeminiTaskTier,
  options?: { strictQuality?: boolean; customFallbacks?: string[] }
): string[] {
  const strict =
    tier === "deep"
      ? isDeepStrictQualityEnabled(options?.strictQuality)
      : Boolean(options?.strictQuality);
  const base = options?.customFallbacks?.length
    ? options.customFallbacks
    : [...TASK_TIER_CHAINS[tier]];
  if (tier === "deep" && strict) {
    return base.filter((id) => !isLiteModelId(id));
  }
  return base;
}

// ---------------------------------------------------------------------------
// Central Agent Routing Policy Table (A2 Single Source of Truth)
// ---------------------------------------------------------------------------

export type ProviderStep =
  | { provider: "gemini" }
  | { provider: "cloudflare"; modelId: string };

export interface AgentRoutingPolicy {
  agentId: AiAgentId;
  priority: AgentPriority;
  tier: GeminiTaskTier;
  strictQuality: boolean;
  preferredKey: GeminiKeyAlias;
  allowedKeys: GeminiKeyAlias[];
  modalities: AiInputModality[];
  /** Candidate Cloudflare Workers AI models (ONLY used when CF flags & allowlist are enabled) */
  cloudflareCandidates: string[];
  /**
   * Ordered cross-provider execution sequence when Cloudflare flags are enabled for this Agent (A2).
   * When Cloudflare flags are OFF (default), Cloudflare steps are skipped in 0ms and pure Gemini runs.
   */
  experimentalProviderOrder: ProviderStep[];
  allowCloudflareForMedia: boolean;
}

const ALL_KEYS: GeminiKeyAlias[] = ["K1", "K2", "K3", "K4"];

export const AGENT_ROUTING_POLICIES: Record<AiAgentId, AgentRoutingPolicy> = {
  creative_director: {
    agentId: "creative_director",
    priority: "P0",
    tier: "deep",
    strictQuality: true,
    preferredKey: "K1",
    allowedKeys: ALL_KEYS,
    modalities: ["text"],
    cloudflareCandidates: ["@cf/openai/gpt-oss-120b", "@cf/qwen/qwen3.8-27b"],
    experimentalProviderOrder: [
      { provider: "gemini" },
      { provider: "cloudflare", modelId: "@cf/openai/gpt-oss-120b" },
      { provider: "cloudflare", modelId: "@cf/qwen/qwen3.8-27b" },
    ],
    allowCloudflareForMedia: true,
  },
  lookbook_storyboard: {
    agentId: "lookbook_storyboard",
    priority: "P0",
    tier: "deep",
    strictQuality: true,
    preferredKey: "K1",
    allowedKeys: ALL_KEYS,
    modalities: ["text"],
    cloudflareCandidates: ["@cf/openai/gpt-oss-120b", "@cf/qwen/qwen3.8-27b"],
    experimentalProviderOrder: [
      { provider: "gemini" },
      { provider: "cloudflare", modelId: "@cf/openai/gpt-oss-120b" },
      { provider: "cloudflare", modelId: "@cf/qwen/qwen3.8-27b" },
    ],
    allowCloudflareForMedia: true,
  },
  product_analyst: {
    agentId: "product_analyst",
    priority: "P0",
    tier: "deep",
    strictQuality: true,
    preferredKey: "K2",
    allowedKeys: ALL_KEYS,
    modalities: ["text", "image"],
    cloudflareCandidates: ["@cf/qwen/qwen3.8-27b", "@cf/google/gemma-4-26b-a4b-it"],
    experimentalProviderOrder: [
      { provider: "gemini" },
      { provider: "cloudflare", modelId: "@cf/qwen/qwen3.8-27b" },
      { provider: "cloudflare", modelId: "@cf/google/gemma-4-26b-a4b-it" },
    ],
    allowCloudflareForMedia: true,
  },
  image_qa: {
    agentId: "image_qa",
    priority: "P0",
    tier: "deep",
    strictQuality: true,
    preferredKey: "K2",
    allowedKeys: ALL_KEYS,
    modalities: ["text", "image"],
    cloudflareCandidates: ["@cf/qwen/qwen3.8-27b", "@cf/google/gemma-4-26b-a4b-it"],
    experimentalProviderOrder: [
      { provider: "gemini" },
      { provider: "cloudflare", modelId: "@cf/qwen/qwen3.8-27b" },
      { provider: "cloudflare", modelId: "@cf/google/gemma-4-26b-a4b-it" },
    ],
    allowCloudflareForMedia: true,
  },
  motion_qa: {
    agentId: "motion_qa",
    priority: "P0",
    tier: "deep",
    strictQuality: true,
    preferredKey: "K2",
    allowedKeys: ALL_KEYS,
    modalities: ["video"],
    cloudflareCandidates: [], // Disabled for MP4 video
    experimentalProviderOrder: [{ provider: "gemini" }],
    allowCloudflareForMedia: false,
  },
  script_repair: {
    agentId: "script_repair",
    priority: "P1",
    tier: "deep",
    strictQuality: true,
    preferredKey: "K1",
    allowedKeys: ALL_KEYS,
    modalities: ["text"],
    cloudflareCandidates: ["@cf/openai/gpt-oss-120b", "@cf/qwen/qwen3.8-27b"],
    experimentalProviderOrder: [
      { provider: "gemini" },
      { provider: "cloudflare", modelId: "@cf/openai/gpt-oss-120b" },
      { provider: "cloudflare", modelId: "@cf/qwen/qwen3.8-27b" },
    ],
    allowCloudflareForMedia: true,
  },
  koc_dna: {
    agentId: "koc_dna",
    priority: "P1",
    tier: "standard",
    strictQuality: false,
    preferredKey: "K3",
    allowedKeys: ALL_KEYS,
    modalities: ["text", "image"],
    cloudflareCandidates: ["@cf/qwen/qwen3.8-27b", "@cf/google/gemma-4-26b-a4b-it"],
    experimentalProviderOrder: [
      { provider: "gemini" },
      { provider: "cloudflare", modelId: "@cf/qwen/qwen3.8-27b" },
      { provider: "cloudflare", modelId: "@cf/google/gemma-4-26b-a4b-it" },
    ],
    allowCloudflareForMedia: true,
  },
  styling_vision: {
    agentId: "styling_vision",
    priority: "P1",
    tier: "standard",
    strictQuality: false,
    preferredKey: "K3",
    allowedKeys: ALL_KEYS,
    modalities: ["text", "image"],
    cloudflareCandidates: ["@cf/qwen/qwen3.8-27b", "@cf/google/gemma-4-26b-a4b-it"],
    experimentalProviderOrder: [
      { provider: "gemini" },
      { provider: "cloudflare", modelId: "@cf/qwen/qwen3.8-27b" },
      { provider: "cloudflare", modelId: "@cf/google/gemma-4-26b-a4b-it" },
    ],
    allowCloudflareForMedia: true,
  },
  wardrobe_analysis: {
    agentId: "wardrobe_analysis",
    priority: "P1",
    tier: "standard",
    strictQuality: false,
    preferredKey: "K3",
    allowedKeys: ALL_KEYS,
    modalities: ["text", "image"],
    cloudflareCandidates: ["@cf/google/gemma-4-26b-a4b-it", "@cf/qwen/qwen3.8-27b"],
    // A2 experimental order: Gemma -> Qwen -> Gemini Standard
    experimentalProviderOrder: [
      { provider: "cloudflare", modelId: "@cf/google/gemma-4-26b-a4b-it" },
      { provider: "cloudflare", modelId: "@cf/qwen/qwen3.8-27b" },
      { provider: "gemini" },
    ],
    allowCloudflareForMedia: true,
  },
  auto_director: {
    agentId: "auto_director",
    priority: "P1",
    tier: "vision_fast",
    strictQuality: false,
    preferredKey: "K4",
    allowedKeys: ALL_KEYS,
    modalities: ["video"],
    cloudflareCandidates: [], // Keep Gemini for MP4 + 0-token Quick Preset fallback
    experimentalProviderOrder: [{ provider: "gemini" }],
    allowCloudflareForMedia: false,
  },
  bgm_analyzer: {
    agentId: "bgm_analyzer",
    priority: "P2",
    tier: "standard",
    strictQuality: false,
    preferredKey: "K4",
    allowedKeys: ALL_KEYS,
    modalities: ["audio"],
    cloudflareCandidates: [], // Disabled for audio
    experimentalProviderOrder: [{ provider: "gemini" }],
    allowCloudflareForMedia: false,
  },
  bulk_match: {
    agentId: "bulk_match",
    priority: "P2",
    tier: "standard",
    strictQuality: false,
    preferredKey: "K4",
    allowedKeys: ALL_KEYS,
    modalities: ["text", "image"],
    cloudflareCandidates: ["@cf/qwen/qwen3.8-27b", "@cf/google/gemma-4-26b-a4b-it"],
    experimentalProviderOrder: [
      { provider: "gemini" },
      { provider: "cloudflare", modelId: "@cf/qwen/qwen3.8-27b" },
      { provider: "cloudflare", modelId: "@cf/google/gemma-4-26b-a4b-it" },
    ],
    allowCloudflareForMedia: true,
  },
  text_overlay: {
    agentId: "text_overlay",
    priority: "P2",
    tier: "vision_fast",
    strictQuality: false,
    preferredKey: "K4",
    allowedKeys: ALL_KEYS,
    modalities: ["text", "image"],
    cloudflareCandidates: ["@cf/google/gemma-4-26b-a4b-it"],
    // A2: Gemini Standard -> Gemma (text-only when no image)
    experimentalProviderOrder: [
      { provider: "gemini" },
      { provider: "cloudflare", modelId: "@cf/google/gemma-4-26b-a4b-it" },
    ],
    allowCloudflareForMedia: true,
  },
  social_writer: {
    agentId: "social_writer",
    priority: "P2",
    tier: "lite",
    strictQuality: false,
    preferredKey: "K3",
    allowedKeys: ALL_KEYS,
    modalities: ["text"],
    cloudflareCandidates: ["@cf/google/gemma-4-26b-a4b-it", "@cf/openai/gpt-oss-120b"],
    // A2 experimental order: Gemma -> Gemini Lite -> GPT-OSS
    experimentalProviderOrder: [
      { provider: "cloudflare", modelId: "@cf/google/gemma-4-26b-a4b-it" },
      { provider: "gemini" },
      { provider: "cloudflare", modelId: "@cf/openai/gpt-oss-120b" },
    ],
    allowCloudflareForMedia: true,
  },
  url_ingest: {
    agentId: "url_ingest",
    priority: "P2",
    tier: "lite",
    strictQuality: false,
    preferredKey: "K3",
    allowedKeys: ALL_KEYS,
    modalities: ["text"],
    cloudflareCandidates: ["@cf/google/gemma-4-26b-a4b-it"],
    // A2 experimental order: Gemma -> Gemini Lite
    experimentalProviderOrder: [
      { provider: "cloudflare", modelId: "@cf/google/gemma-4-26b-a4b-it" },
      { provider: "gemini" },
    ],
    allowCloudflareForMedia: true,
  },
  hook_suggest: {
    agentId: "hook_suggest",
    priority: "P2",
    tier: "lite",
    strictQuality: false,
    preferredKey: "K3",
    allowedKeys: ALL_KEYS,
    modalities: ["text"],
    cloudflareCandidates: ["@cf/google/gemma-4-26b-a4b-it"],
    // A2 experimental order: Gemma -> Gemini Lite
    experimentalProviderOrder: [
      { provider: "cloudflare", modelId: "@cf/google/gemma-4-26b-a4b-it" },
      { provider: "gemini" },
    ],
    allowCloudflareForMedia: true,
  },
  generic: {
    agentId: "generic",
    priority: "P1",
    tier: "standard",
    strictQuality: false,
    preferredKey: "K1",
    allowedKeys: ALL_KEYS,
    modalities: ["text"],
    cloudflareCandidates: [],
    experimentalProviderOrder: [{ provider: "gemini" }],
    allowCloudflareForMedia: false,
  },
};

export function getAgentRoutingPolicy(agentId?: AiAgentId): AgentRoutingPolicy {
  return AGENT_ROUTING_POLICIES[agentId ?? "generic"] ?? AGENT_ROUTING_POLICIES.generic;
}

export function getModelSpec(modelId: string): FreeTierModelSpec | null {
  return (FREE_TIER_GEMINI_MODELS as Record<string, FreeTierModelSpec>)[modelId] ?? null;
}

export function getRecommendedMaxOutputTokens(tier: GeminiTaskTier): number {
  switch (tier) {
    case "deep":
      return 6144;
    case "standard":
      return 4096;
    case "vision_fast":
      return 3072;
    case "lite":
      return 2048;
  }
}

/**
 * Builds optimal `@google/genai` thinkingConfig per model & task tier,
 * verified against live Gemini API behavior.
 */
export function buildGenAiThinkingConfig(
  modelId: string,
  tier: GeminiTaskTier
): ThinkingConfig | undefined {
  const spec = getModelSpec(modelId);
  if (!spec || spec.thinkingMode === "none") return undefined;

  if (spec.thinkingMode === "level") {
    const envDeepLevel = process.env.GEMINI_DEEP_THINKING_LEVEL?.toUpperCase();
    if (tier === "deep" && envDeepLevel === "MEDIUM") {
      return { thinkingLevel: ThinkingLevel.MEDIUM };
    }
    if (tier === "deep" && envDeepLevel === "HIGH") {
      return { thinkingLevel: ThinkingLevel.HIGH };
    }
    return { thinkingLevel: ThinkingLevel.LOW };
  }

  if (tier === "lite" || tier === "vision_fast") {
    return { thinkingBudget: 0 };
  }
  if (tier === "deep") {
    return { thinkingBudget: modelId === "gemini-3-flash-preview" ? 512 : 256 };
  }
  return { thinkingBudget: 256 };
}

/**
 * Builds `@ai-sdk/google` v1.2 compatible providerOptions.
 */
export function buildAiSdkGoogleOptions(
  modelId: string,
  tier: GeminiTaskTier
): { google: { thinkingConfig: { thinkingBudget: number } } } | undefined {
  const spec = getModelSpec(modelId);
  if (!spec || spec.thinkingMode !== "budget") return undefined;

  const budget =
    tier === "lite" || tier === "vision_fast"
      ? 0
      : tier === "deep"
        ? modelId === "gemini-3-flash-preview"
          ? 512
          : 256
        : 256;

  return {
    google: {
      thinkingConfig: { thinkingBudget: budget },
    },
  };
}

// ---------------------------------------------------------------------------
// A3 #1: America/Los_Angeles (Pacific Time, DST-aware) Quota Day & Midnight
// ---------------------------------------------------------------------------

const PT_DAY_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Los_Angeles",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const PT_PARTS_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Los_Angeles",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

export function getPacificDayKey(now = Date.now()): string {
  return PT_DAY_FORMATTER.format(new Date(now));
}

/**
 * Computes the exact UTC epoch ms of the next 00:00:00 America/Los_Angeles (handles PST/PDT DST).
 */
export function getNextPacificMidnightMs(now = Date.now()): number {
  const currentDay = getPacificDayKey(now);
  // Step forward in 1h increments until Pacific date changes, then refine to exact minute/second.
  let probe = now + 3_600_000;
  for (let i = 0; i < 26; i++) {
    if (getPacificDayKey(probe) !== currentDay) {
      // Binary search down to the exact second between [probe - 1h, probe]
      let lo = probe - 3_600_000;
      let hi = probe;
      while (hi - lo > 1_000) {
        const mid = Math.floor((lo + hi) / 2);
        if (getPacificDayKey(mid) === currentDay) {
          lo = mid;
        } else {
          hi = mid;
        }
      }
      return hi;
    }
    probe += 3_600_000;
  }
  // Fallback (unreachable under valid tzdata): compute from PT clock parts
  const parts = PT_PARTS_FORMATTER.formatToParts(new Date(now));
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0) % 24;
  const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  const s = Number(parts.find((p) => p.type === "second")?.value ?? 0);
  const elapsedSec = h * 3600 + m * 60 + s;
  return now + Math.max(60, 86_400 - elapsedSec) * 1000;
}

// ---------------------------------------------------------------------------
// A3 #2: Project-Level Bucket Resolution (Alias-Based, Zero Raw Keys in Config)
// ---------------------------------------------------------------------------

/**
 * Resolves the Google Cloud project bucket ID for a Gemini key alias (`K1`..`K4`).
 * Precedence:
 *   1. Explicit env var: `GEMINI_PRIMARY_PROJECT_ID` (K1), `GEMINI_BACKUP_1_PROJECT_ID` (K2),
 *      `GEMINI_BACKUP_2_PROJECT_ID` (K3), `GEMINI_EDITOR_PROJECT_ID` (K4)
 *   2. Alias map env var: `GEMINI_KEY_PROJECT_MAP` (e.g. `K1=proj-a,K2=proj-b,K3=proj-b,K4=proj-c`)
 *   3. Conservative fallback: `"unmapped_shared_project"` (shares one bucket across unmapped keys
 *      so we never falsely claim independent project quotas without explicit mapping).
 */
export function resolveProjectIdForKeyAlias(alias: GeminiKeyAlias): {
  projectId: string;
  isMapped: boolean;
} {
  const directEnvMap: Record<GeminiKeyAlias, string | undefined> = {
    K1: process.env.GEMINI_PRIMARY_PROJECT_ID,
    K2: process.env.GEMINI_BACKUP_1_PROJECT_ID,
    K3: process.env.GEMINI_BACKUP_2_PROJECT_ID,
    K4: process.env.GEMINI_EDITOR_PROJECT_ID,
  };
  const direct = directEnvMap[alias]?.trim();
  if (direct) {
    return { projectId: direct, isMapped: true };
  }

  const rawMap = process.env.GEMINI_KEY_PROJECT_MAP?.trim();
  if (rawMap) {
    for (const pair of rawMap.split(/[,;]/)) {
      const [k, v] = pair.split(/[=:]/).map((s) => s.trim());
      if (k?.toUpperCase() === alias && v) {
        return { projectId: v, isMapped: true };
      }
    }
  }

  return { projectId: "unmapped_shared_project", isMapped: false };
}

// ---------------------------------------------------------------------------
// A3 & A4: Project+Model Quota Tracker, Priority Reservation & In-Flight Lock
// ---------------------------------------------------------------------------

interface UsageEntry {
  ts: number;
  tokens: number;
}

interface QuotaBucket {
  dayPt: string;
  rpdCount: number;
  inFlightCount: number;
  inFlightTokens: number;
  recentCalls: UsageEntry[];
  cooldownUntil: number;
  cooldownReason?: string;
  rpdLockedUntil: number;
}

interface ConsecutiveTimeoutState {
  count: number;
  firstTs: number;
}

const quotaBuckets = new Map<string, QuotaBucket>();
const modelGlobalCooldown = new Map<string, { until: number; reason: string }>();
const consecutiveTimeouts = new Map<string, ConsecutiveTimeoutState>();

const TIMEOUT_WINDOW_MS = 120_000; // 2 minutes (A3 #4)
const CONSECUTIVE_TIMEOUT_THRESHOLD = 2;

function getBucket(projectId: string, modelId: string, now = Date.now()): QuotaBucket {
  const key = `${projectId}:${modelId}`;
  const todayPt = getPacificDayKey(now);
  let bucket = quotaBuckets.get(key);
  if (!bucket || bucket.dayPt !== todayPt) {
    bucket = {
      dayPt: todayPt,
      rpdCount: 0,
      inFlightCount: 0,
      inFlightTokens: 0,
      recentCalls: [],
      cooldownUntil: 0,
      rpdLockedUntil: 0,
    };
    quotaBuckets.set(key, bucket);
  }
  const cutoff = now - 60_000;
  if (bucket.recentCalls.length > 0 && bucket.recentCalls[0].ts < cutoff) {
    bucket.recentCalls = bucket.recentCalls.filter((c) => c.ts >= cutoff);
  }
  return bucket;
}

function getPriorityReserveBuffer(priority: AgentPriority, spec: FreeTierModelSpec | null): number {
  if (!spec || !spec.isProtectedQuota) return 0;
  const p1Raw = process.env.GEMINI_P1_RESERVE_BUFFER?.trim();
  const p2Raw = process.env.GEMINI_P2_RESERVE_BUFFER?.trim();
  const p1Buf = p1Raw ? Number(p1Raw) : NaN;
  const p2Buf = p2Raw ? Number(p2Raw) : NaN;
  if (priority === "P0") return 0;
  if (priority === "P1") return Number.isFinite(p1Buf) && p1Buf >= 0 ? p1Buf : 5;
  return Number.isFinite(p2Buf) && p2Buf >= 0 ? p2Buf : 10;
}

export interface GeminiSlotReservation {
  projectId: string;
  modelId: string;
  estimatedTokens: number;
  commit: (actualTokens?: number) => void;
  release: (opts?: { refundRpd?: boolean; refundRpm?: boolean }) => void;
}

export interface ReserveSlotResult {
  allowed: boolean;
  reason?: string;
  reservation?: GeminiSlotReservation;
  rpmUsed: number;
  rpmLimit: number;
  rpdUsed: number;
  rpdLimit: number;
}

/**
 * Synchronous atomic Priority + In-flight Quota Reservation (A4).
 * Checks global cooldown, project+model cooldown, PT RPD lock, Priority Reserve Buffer,
 * RPM, TPM, and reserves in-flight + RPD/RPM slots BEFORE any `await`.
 */
export function reserveGeminiSlot(params: {
  projectId: string;
  modelId: string;
  priority: AgentPriority;
  estimatedTokens?: number;
}): ReserveSlotResult {
  const now = Date.now();
  const { projectId, modelId, priority } = params;
  const estimatedTokens = params.estimatedTokens ?? 2_000;
  const spec = getModelSpec(modelId);
  const rpmLimit = spec?.rpmLimit ?? 5;
  const rpdLimit = spec?.rpdLimit ?? 20;
  const tpmLimit = spec?.tpmLimit ?? 250_000;

  const globalCd = modelGlobalCooldown.get(modelId);
  if (globalCd && globalCd.until > now) {
    return {
      allowed: false,
      reason: `model_cooldown(${Math.ceil((globalCd.until - now) / 1000)}s:${globalCd.reason})`,
      rpmUsed: 0,
      rpmLimit,
      rpdUsed: 0,
      rpdLimit,
    };
  }

  const bucket = getBucket(projectId, modelId, now);

  if (bucket.rpdLockedUntil > now) {
    return {
      allowed: false,
      reason: `rpd_locked_until_pt_midnight(${Math.ceil((bucket.rpdLockedUntil - now) / 60_000)}m)`,
      rpmUsed: bucket.recentCalls.length + bucket.inFlightCount,
      rpmLimit,
      rpdUsed: bucket.rpdCount,
      rpdLimit,
    };
  }

  if (bucket.cooldownUntil > now) {
    return {
      allowed: false,
      reason: `project_cooldown(${Math.ceil((bucket.cooldownUntil - now) / 1000)}s:${bucket.cooldownReason || "429"})`,
      rpmUsed: bucket.recentCalls.length + bucket.inFlightCount,
      rpmLimit,
      rpdUsed: bucket.rpdCount,
      rpdLimit,
    };
  }

  const effectiveRpdUsed = bucket.rpdCount + bucket.inFlightCount;
  const remainingRpd = rpdLimit - effectiveRpdUsed;
  const reserveBuffer = getPriorityReserveBuffer(priority, spec);

  if (remainingRpd <= 0) {
    return {
      allowed: false,
      reason: `rpd_limit(${effectiveRpdUsed}/${rpdLimit})`,
      rpmUsed: bucket.recentCalls.length + bucket.inFlightCount,
      rpmLimit,
      rpdUsed: effectiveRpdUsed,
      rpdLimit,
    };
  }

  if (remainingRpd <= reserveBuffer) {
    return {
      allowed: false,
      reason: `priority_reserved(${priority}:rem=${remainingRpd}<=buf=${reserveBuffer})`,
      rpmUsed: bucket.recentCalls.length + bucket.inFlightCount,
      rpmLimit,
      rpdUsed: effectiveRpdUsed,
      rpdLimit,
    };
  }

  const effectiveRpmUsed = bucket.recentCalls.length + bucket.inFlightCount;
  if (effectiveRpmUsed >= rpmLimit) {
    return {
      allowed: false,
      reason: `rpm_limit(${effectiveRpmUsed}/${rpmLimit})`,
      rpmUsed: effectiveRpmUsed,
      rpmLimit,
      rpdUsed: effectiveRpdUsed,
      rpdLimit,
    };
  }

  const effectiveTpmUsed =
    bucket.recentCalls.reduce((sum, c) => sum + c.tokens, 0) +
    bucket.inFlightTokens;
  if (effectiveTpmUsed + estimatedTokens > tpmLimit) {
    return {
      allowed: false,
      reason: `tpm_limit(${effectiveTpmUsed}/${tpmLimit})`,
      rpmUsed: effectiveRpmUsed,
      rpmLimit,
      rpdUsed: effectiveRpdUsed,
      rpdLimit,
    };
  }

  // Atomic synchronous reservation before await
  bucket.inFlightCount += 1;
  bucket.inFlightTokens += estimatedTokens;
  let finalized = false;

  const reservation: GeminiSlotReservation = {
    projectId,
    modelId,
    estimatedTokens,
    commit: (actualTokens?: number) => {
      if (finalized) return;
      finalized = true;
      const b = getBucket(projectId, modelId);
      b.inFlightCount = Math.max(0, b.inFlightCount - 1);
      b.inFlightTokens = Math.max(0, b.inFlightTokens - estimatedTokens);
      b.rpdCount += 1;
      b.recentCalls.push({ ts: Date.now(), tokens: actualTokens ?? estimatedTokens });
      // Reset consecutive timeout counter on success (A3 #4)
      consecutiveTimeouts.delete(modelId);
    },
    release: (opts?: { refundRpd?: boolean; refundRpm?: boolean }) => {
      if (finalized) return;
      finalized = true;
      const b = getBucket(projectId, modelId);
      b.inFlightCount = Math.max(0, b.inFlightCount - 1);
      b.inFlightTokens = Math.max(0, b.inFlightTokens - estimatedTokens);
      // Conservative accounting: if request already went over the wire and wasn't explicitly refunded,
      // count it toward RPD/RPM so we don't underestimate server-side quota consumption.
      if (!opts?.refundRpd) {
        b.rpdCount += 1;
      }
      if (!opts?.refundRpm) {
        b.recentCalls.push({ ts: Date.now(), tokens: estimatedTokens });
      }
    },
  };

  return {
    allowed: true,
    reservation,
    rpmUsed: effectiveRpmUsed + 1,
    rpmLimit,
    rpdUsed: effectiveRpdUsed + 1,
    rpdLimit,
  };
}

export function markProjectModelCooldown(
  projectId: string,
  modelId: string,
  durationMs: number,
  reason: string
): void {
  const now = Date.now();
  const bucket = getBucket(projectId, modelId, now);
  bucket.cooldownUntil = Math.max(bucket.cooldownUntil, now + durationMs);
  bucket.cooldownReason = reason;
}

export function lockProjectModelUntilPtMidnight(
  projectId: string,
  modelId: string,
  reason: string
): void {
  const now = Date.now();
  const bucket = getBucket(projectId, modelId, now);
  const midnightMs = getNextPacificMidnightMs(now);
  bucket.rpdLockedUntil = Math.max(bucket.rpdLockedUntil, midnightMs);
  bucket.cooldownReason = reason;
}

export function markModelGlobalCooldown(
  modelId: string,
  durationMs: number,
  reason: string
): void {
  const now = Date.now();
  const existing = modelGlobalCooldown.get(modelId);
  if (!existing || existing.until < now + durationMs) {
    modelGlobalCooldown.set(modelId, { until: now + durationMs, reason });
  }
}

/**
 * A3 #4: Never globally cool down a model on a single timeout.
 * Only activates a 45s global cooldown when >= 2 consecutive timeouts occur within 2 minutes.
 */
export function recordModelTimeoutAndCheckCooldown(modelId: string): boolean {
  const now = Date.now();
  const prev = consecutiveTimeouts.get(modelId);
  if (!prev || now - prev.firstTs > TIMEOUT_WINDOW_MS) {
    consecutiveTimeouts.set(modelId, { count: 1, firstTs: now });
    return false;
  }
  const nextCount = prev.count + 1;
  consecutiveTimeouts.set(modelId, { count: nextCount, firstTs: prev.firstTs });
  if (nextCount >= CONSECUTIVE_TIMEOUT_THRESHOLD) {
    markModelGlobalCooldown(modelId, 45_000, `consecutive_timeout(${nextCount})`);
    return true;
  }
  return false;
}

export function getGeminiQuotaSnapshot(): Record<
  string,
  {
    dayPt: string;
    rpmUsed: number;
    rpdUsed: number;
    inFlight: number;
    cooldownSec: number;
    rpdLockedMin: number;
  }
> {
  const now = Date.now();
  const todayPt = getPacificDayKey(now);
  const out: Record<
    string,
    {
      dayPt: string;
      rpmUsed: number;
      rpdUsed: number;
      inFlight: number;
      cooldownSec: number;
      rpdLockedMin: number;
    }
  > = {};
  for (const [k, b] of quotaBuckets.entries()) {
    const recent = b.recentCalls.filter((c) => c.ts >= now - 60_000);
    out[k] = {
      dayPt: todayPt,
      rpmUsed: recent.length + b.inFlightCount,
      rpdUsed: b.dayPt === todayPt ? b.rpdCount : 0,
      inFlight: b.inFlightCount,
      cooldownSec: b.cooldownUntil > now ? Math.ceil((b.cooldownUntil - now) / 1000) : 0,
      rpdLockedMin:
        b.rpdLockedUntil > now ? Math.ceil((b.rpdLockedUntil - now) / 60_000) : 0,
    };
  }
  return out;
}

// ---------------------------------------------------------------------------
// A3 #3 & #5: Granular Error Classification + RetryInfo / Retry-After Parser
// ---------------------------------------------------------------------------

export type ClassifiedAiErrorKind =
  | "quota_limit_zero"
  | "quota_rpd"
  | "quota_rpm"
  | "quota_tpm"
  | "overload_429"
  | "overload_503"
  | "timeout"
  | "user_abort"
  | "model_not_found_404"
  | "project_no_access_404"
  | "endpoint_error_404"
  | "schema_json"
  | "bad_request_400"
  | "fatal";

export interface ClassifiedAiError {
  kind: ClassifiedAiErrorKind;
  retryDelayMs: number | null;
  snippet: string;
}

function parseRetryDelayMs(raw: string): number | null {
  // Matches Google API RetryInfo `"retryDelay": "42s"` / `"retryDelay":"42.5s"` or `retry in 42.3s`
  const retryInfoMatch = raw.match(
    /(?:"retryDelay"\s*:\s*"|retry\s+in\s+)(\d+(?:\.\d+)?)s/i
  );
  if (retryInfoMatch) {
    const sec = Number(retryInfoMatch[1]);
    if (Number.isFinite(sec) && sec > 0) {
      return Math.min(300_000, Math.ceil(sec * 1000));
    }
  }
  const retryAfterMatch = raw.match(/retry-after["']?\s*[:=]\s*["']?(\d+)/i);
  if (retryAfterMatch) {
    const sec = Number(retryAfterMatch[1]);
    if (Number.isFinite(sec) && sec > 0) {
      return Math.min(300_000, sec * 1000);
    }
  }
  return null;
}

export function classifyGeminiErrorDetailed(
  error: unknown,
  opts?: { externalSignalAborted?: boolean }
): ClassifiedAiError {
  const raw =
    error instanceof Error
      ? `${error.message}${error.cause instanceof Error ? ` (${error.cause.message})` : ""}`
      : String(error);
  const lower = raw.toLowerCase();
  const retryDelayMs = parseRetryDelayMs(raw);
  const snippet = raw.slice(0, 160);

  if (opts?.externalSignalAborted) {
    return { kind: "user_abort", retryDelayMs: null, snippet };
  }

  // 429 / Quota family (A3 #3)
  const is429 =
    lower.includes("429") ||
    lower.includes("resource_exhausted") ||
    lower.includes("quota") ||
    lower.includes("rate limit");

  if (is429) {
    if (lower.includes("limit: 0") || lower.includes("limit\": 0") || lower.includes("limit\":0")) {
      return { kind: "quota_limit_zero", retryDelayMs, snippet };
    }
    if (
      lower.includes("perday") ||
      lower.includes("per_day") ||
      lower.includes("requestsperday") ||
      lower.includes("daily limit") ||
      lower.includes("rpd")
    ) {
      return { kind: "quota_rpd", retryDelayMs, snippet };
    }
    if (
      lower.includes("tokensperminute") ||
      lower.includes("input_token_count") ||
      lower.includes("tpm")
    ) {
      return { kind: "quota_tpm", retryDelayMs: retryDelayMs ?? 65_000, snippet };
    }
    if (
      lower.includes("requestsperminute") ||
      lower.includes("perminute") ||
      lower.includes("per_minute") ||
      lower.includes("rpm") ||
      lower.includes("rate limit")
    ) {
      return { kind: "quota_rpm", retryDelayMs: retryDelayMs ?? 65_000, snippet };
    }
    if (lower.includes("overloaded") || lower.includes("high demand")) {
      return { kind: "overload_429", retryDelayMs: retryDelayMs ?? 20_000, snippet };
    }
    return { kind: "quota_rpm", retryDelayMs: retryDelayMs ?? 65_000, snippet };
  }

  // Timeout / Abort checked BEFORE HTTP status regexes so "15000ms" never false-matches "500"
  if (
    lower.includes("timeout") ||
    lower.includes("timed out") ||
    lower.includes("aborted") ||
    lower.includes("abort")
  ) {
    return { kind: "timeout", retryDelayMs: null, snippet };
  }

  // 503 / Service overload (word-boundary regex avoids matching "5000ms"/"15000ms")
  if (
    /\b(?:503|502|500)\b/.test(lower) ||
    lower.includes("high demand") ||
    lower.includes("overloaded") ||
    lower.includes("unavailable")
  ) {
    return { kind: "overload_503", retryDelayMs: retryDelayMs ?? 45_000, snippet };
  }

  // 404 family (A3 #5)
  if (/\b404\b/.test(lower) || lower.includes("not found") || lower.includes("no longer available")) {
    if (
      lower.includes("permission") ||
      lower.includes("not enabled") ||
      lower.includes("does not have access") ||
      lower.includes("project")
    ) {
      return { kind: "project_no_access_404", retryDelayMs: null, snippet };
    }
    if (
      lower.includes("endpoint") ||
      lower.includes("url") ||
      lower.includes("method not found") ||
      lower.includes("unimplemented")
    ) {
      return { kind: "endpoint_error_404", retryDelayMs: null, snippet };
    }
    return { kind: "model_not_found_404", retryDelayMs: null, snippet };
  }

  // Structured output / JSON parse errors (never poison model global cooldown)
  if (
    lower.includes("no object generated") ||
    lower.includes("did not match schema") ||
    lower.includes("unexpected end of json") ||
    lower.includes("json")
  ) {
    return { kind: "schema_json", retryDelayMs: null, snippet };
  }

  if (/\b400\b/.test(lower) || lower.includes("invalid_argument")) {
    return { kind: "bad_request_400", retryDelayMs: null, snippet };
  }

  return { kind: "fatal", retryDelayMs: null, snippet };
}

// ---------------------------------------------------------------------------
// Structured Telemetry & Fallback Logging (Zero Secrets / Zero Raw Prompts)
// ---------------------------------------------------------------------------

export interface GeminiAttemptTrace {
  provider: "gemini" | "cloudflare";
  modelId: string;
  keyAlias: string;
  projectId?: string;
  status: "ok" | "skipped_quota" | "error";
  latencyMs: number;
  reason?: string;
}

export interface GeminiExecutionLog {
  timestamp: string;
  label: string;
  agentId: AiAgentId;
  priority: AgentPriority;
  tier: GeminiTaskTier;
  strictQuality: boolean;
  resolvedProvider: "gemini" | "cloudflare" | null;
  resolvedModel: string | null;
  keyAlias: string | null;
  totalLatencyMs: number;
  usedFallback: boolean;
  attempts: GeminiAttemptTrace[];
}

const MAX_RECENT_LOGS = 60;
const recentExecutionLogs: GeminiExecutionLog[] = [];

export function recordGeminiExecutionLog(entry: GeminiExecutionLog): void {
  recentExecutionLogs.push(entry);
  if (recentExecutionLogs.length > MAX_RECENT_LOGS) {
    recentExecutionLogs.shift();
  }

  const fallbackSummary = entry.usedFallback
    ? `FALLBACK(${entry.attempts.length}: ${entry.attempts
        .map(
          (a) =>
            `${a.provider}:${a.modelId}@${a.keyAlias}:${a.status}${a.reason ? `(${a.reason})` : ""}`
        )
        .join(" -> ")})`
    : "PRIMARY";

  if (entry.resolvedModel) {
    console.info(
      `[AI-OK] [${entry.label}] agent=${entry.agentId} prio=${entry.priority} tier=${entry.tier}${entry.strictQuality ? "(strict)" : ""} provider=${entry.resolvedProvider} model=${entry.resolvedModel} key=${entry.keyAlias} latency=${entry.totalLatencyMs}ms status=${fallbackSummary}`
    );
  } else {
    console.error(
      `[AI-FAIL] [${entry.label}] agent=${entry.agentId} prio=${entry.priority} tier=${entry.tier}${entry.strictQuality ? "(strict)" : ""} latency=${entry.totalLatencyMs}ms attempts=${entry.attempts
        .map(
          (a) =>
            `${a.provider}:${a.modelId}@${a.keyAlias}:${a.status}${a.reason ? `(${a.reason})` : ""}`
        )
        .join(" -> ")}`
    );
  }
}

export function getRecentGeminiLogs(limit = 20): GeminiExecutionLog[] {
  return recentExecutionLogs.slice(-limit);
}
