import type {
  AutoEditV2ColorGradingConfig,
  ColorDenoiseConfig,
  ColorDenoiseStrength,
  ColorFilmGrainConfig,
  ColorGlowConfig,
} from "@/types/agent";

// ---------------------------------------------------------------------------
// P2.2 Color Texture & Optics — Defaults
// ---------------------------------------------------------------------------

export const DEFAULT_COLOR_DENOISE: ColorDenoiseConfig = {
  enabled: false,
  strength: "light",
};

export const DEFAULT_COLOR_GLOW: ColorGlowConfig = {
  enabled: false,
  intensityPct: 20,
  radiusSigma: 10,
};

export const DEFAULT_COLOR_FILM_GRAIN: ColorFilmGrainConfig = {
  enabled: false,
  strength: 6,
  temporal: true,
};

// ---------------------------------------------------------------------------
// Internal Helpers
// ---------------------------------------------------------------------------

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function normalizePadLabel(label: string): string {
  const trimmed = label.trim();
  if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
    return trimmed;
  }
  return `[${trimmed}]`;
}

function sanitizeTagPrefix(tagPrefix?: string): string {
  const cleaned = (tagPrefix ?? "").trim().replace(/[^a-zA-Z0-9_]/g, "_");
  return cleaned.length > 0 ? cleaned : "glow";
}

const DENOISE_FILTER_MAP: Record<ColorDenoiseStrength, string> = {
  light: "hqdn3d=2.0:1.5:3.0:2.5",
  medium: "hqdn3d=4.0:3.0:6.0:4.5",
  strong: "hqdn3d=6.0:4.5:9.0:6.5",
};

// ---------------------------------------------------------------------------
// P2.2 Pure Filter Builders (FFmpeg 5.1.4 WASM Safe)
// ---------------------------------------------------------------------------

/**
 * COL12: Lightweight spatial-temporal denoise using `hqdn3d` (never `nlmeans`).
 * Returns `null` when disabled.
 */
export function buildColorDenoiseFilter(
  cfg?: ColorDenoiseConfig
): string | null {
  if (!cfg || !cfg.enabled) {
    return null;
  }
  const strength: ColorDenoiseStrength =
    cfg.strength && cfg.strength in DENOISE_FILTER_MAP
      ? cfg.strength
      : DEFAULT_COLOR_DENOISE.strength;
  return DENOISE_FILTER_MAP[strength];
}

export interface BuildColorGlowGraphParams {
  cfg?: ColorGlowConfig;
  inputLabel: string;
  outputLabel: string;
  tagPrefix?: string;
}

export interface BuildColorGlowGraphResult {
  filterGraph: string | null;
  active: boolean;
}

/**
 * COL13: Dreamy highlight glow via `split + gblur + blend=all_mode=screen`.
 * Normalizes both inputs to `yuv420p` and applies `shortest=1` for FFmpeg 5.1.4 WASM safety.
 */
export function buildColorGlowGraph(
  params: BuildColorGlowGraphParams
): BuildColorGlowGraphResult {
  const { cfg, inputLabel, outputLabel, tagPrefix } = params;
  if (!cfg || !cfg.enabled) {
    return { filterGraph: null, active: false };
  }

  const rawIntensity =
    typeof cfg.intensityPct === "number" && Number.isFinite(cfg.intensityPct)
      ? cfg.intensityPct
      : DEFAULT_COLOR_GLOW.intensityPct;

  if (rawIntensity < 1) {
    return { filterGraph: null, active: false };
  }

  const clampedIntensity = clamp(rawIntensity, 10, 40);
  const opacity = clamp(clampedIntensity / 100, 0.1, 0.4);

  const rawSigma =
    typeof cfg.radiusSigma === "number" && Number.isFinite(cfg.radiusSigma)
      ? cfg.radiusSigma
      : (DEFAULT_COLOR_GLOW.radiusSigma ?? 10);
  const sigma = clamp(rawSigma, 4, 20);

  const inPad = normalizePadLabel(inputLabel);
  const outPad = normalizePadLabel(outputLabel);
  const p = sanitizeTagPrefix(tagPrefix);

  // Apply screen blend ONLY on luma plane (c0) and keep original chroma planes (c1/c2)
  // so yuv420p 128-centered U/V never get screened into a magenta cast.
  const filterGraph = `${inPad}format=yuv420p,split[${p}_base][${p}_blur];[${p}_blur]gblur=sigma=${sigma.toFixed(1)}:steps=2[${p}_b];[${p}_base][${p}_b]blend=c0_mode=screen:c0_opacity=${opacity.toFixed(3)}:c1_mode=normal:c1_opacity=0:c2_mode=normal:c2_opacity=0:shortest=1${outPad}`;

  return { filterGraph, active: true };
}

/**
 * COL09: Subtle analog film grain via FFmpeg `noise` filter.
 * Returns `null` when disabled or strength < 1.
 */
export function buildColorFilmGrainFilter(
  cfg?: ColorFilmGrainConfig
): string | null {
  if (!cfg || !cfg.enabled) {
    return null;
  }

  const rawStrength =
    typeof cfg.strength === "number" && Number.isFinite(cfg.strength)
      ? cfg.strength
      : DEFAULT_COLOR_FILM_GRAIN.strength;

  if (rawStrength < 1) {
    return null;
  }

  const strength = Math.round(clamp(rawStrength, 2, 14));
  const flags = cfg.temporal === false ? "u" : "t+u";
  return `noise=alls=${strength}:allf=${flags}`;
}

/**
 * Returns true when any P2.2 color texture/optics effect (COL12, COL13, COL09) is active.
 */
export function hasActiveColorEffectsP22(
  cfg?: AutoEditV2ColorGradingConfig
): boolean {
  if (!cfg) {
    return false;
  }
  return Boolean(
    buildColorDenoiseFilter(cfg.denoise) !== null ||
      buildColorGlowGraph({
        cfg: cfg.glow,
        inputLabel: "in",
        outputLabel: "out",
      }).active ||
      buildColorFilmGrainFilter(cfg.filmGrain) !== null
  );
}
