import type {
  AudioDeEsserConfig,
  AudioHighPassConfig,
  AudioMixerTrackId,
  AudioNoiseReductionConfig,
  AudioVoiceFxTarget,
  AudioVoiceProcessingConfig,
} from "@/types/agent";

export const DEFAULT_AUDIO_HIGH_PASS: AudioHighPassConfig = {
  enabled: false,
  cutoffHz: 80,
};

export const DEFAULT_AUDIO_NOISE_REDUCTION: AudioNoiseReductionConfig = {
  enabled: false,
  noiseFloorDb: -25,
  reductionDb: 12,
};

export const DEFAULT_AUDIO_DE_ESSER: AudioDeEsserConfig = {
  enabled: false,
  intensity: 0.4,
};

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function finiteOr(val: number | undefined | null, fallback: number): number {
  return typeof val === "number" && Number.isFinite(val) ? val : fallback;
}

/**
 * Determines whether voice cleanup/processing FX apply to the given mixer track.
 * Only vocal tracks (`"voice"` or `"native"`) are eligible; `"bgm"`, `"ambience"`,
 * and `"sfx"` never receive voice FX. Default target is `"both"`.
 */
export function shouldApplyVoiceFxToTrack(
  trackId: AudioMixerTrackId,
  target?: AudioVoiceFxTarget
): boolean {
  if (trackId !== "voice" && trackId !== "native") {
    return false;
  }
  const effectiveTarget: AudioVoiceFxTarget = target ?? "both";
  return effectiveTarget === "both" || effectiveTarget === trackId;
}

/**
 * Returns true if any P2.2 audio cleanup stage (AUD08, AUD04, AUD09) is enabled.
 */
export function hasActiveAudioCleanup(
  cfg?: AudioVoiceProcessingConfig
): boolean {
  if (!cfg) return false;
  return Boolean(
    cfg.highPass?.enabled ||
      cfg.noiseReduction?.enabled ||
      cfg.deEsser?.enabled
  );
}

/**
 * AUD08: Builds FFmpeg 5.1.4 WASM high-pass rumble filter (`highpass=f=...`).
 * Cutoff is clamped to 60..160 Hz (integer).
 */
export function buildHighPassFilter(
  cfg?: AudioHighPassConfig
): string | null {
  if (!cfg?.enabled) return null;
  const cutoff = Math.round(
    clamp(
      finiteOr(cfg.cutoffHz, DEFAULT_AUDIO_HIGH_PASS.cutoffHz ?? 80),
      60,
      160
    )
  );
  return `highpass=f=${cutoff}`;
}

/**
 * AUD04: Builds FFmpeg 5.1.4 WASM FFT noise reduction filter (`afftdn=nf=...:nr=...`).
 * `noiseFloorDb` is clamped to -40..-15 dB and `reductionDb` to 6..24 dB (up to 1 decimal).
 */
export function buildNoiseReductionFilter(
  cfg?: AudioNoiseReductionConfig
): string | null {
  if (!cfg?.enabled) return null;
  const nf = Number(
    clamp(
      finiteOr(
        cfg.noiseFloorDb,
        DEFAULT_AUDIO_NOISE_REDUCTION.noiseFloorDb ?? -25
      ),
      -40,
      -15
    ).toFixed(1)
  );
  const nr = Number(
    clamp(
      finiteOr(
        cfg.reductionDb,
        DEFAULT_AUDIO_NOISE_REDUCTION.reductionDb ?? 12
      ),
      6,
      24
    ).toFixed(1)
  );
  return `afftdn=nf=${nf}:nr=${nr}`;
}

/**
 * AUD09: Builds FFmpeg 5.1.4 WASM de-esser filter (`deesser=i=...:m=0.5:f=0.5:s=o`).
 * Intensity is clamped to 0.1..0.8 (2 decimals).
 */
export function buildDeEsserFilter(
  cfg?: AudioDeEsserConfig
): string | null {
  if (!cfg?.enabled) return null;
  const intensity = clamp(
    finiteOr(cfg.intensity, DEFAULT_AUDIO_DE_ESSER.intensity ?? 0.4),
    0.1,
    0.8
  ).toFixed(2);
  return `deesser=i=${intensity}:m=0.5:f=0.5:s=o`;
}

/**
 * Builds the P2.2 voice cleanup filter chain in strict canonical order:
 * AUD08 (`highpass`) -> AUD04 (`afftdn`) -> AUD09 (`deesser`).
 */
export function buildVoiceCleanupFilters(
  cfg?: AudioVoiceProcessingConfig
): { filters: string[]; appliedIds: string[] } {
  if (!cfg) {
    return { filters: [], appliedIds: [] };
  }

  const filters: string[] = [];
  const appliedIds: string[] = [];

  const highPass = buildHighPassFilter(cfg.highPass);
  if (highPass) {
    filters.push(highPass);
    appliedIds.push("AUD08");
  }

  const noiseReduction = buildNoiseReductionFilter(cfg.noiseReduction);
  if (noiseReduction) {
    filters.push(noiseReduction);
    appliedIds.push("AUD04");
  }

  const deEsser = buildDeEsserFilter(cfg.deEsser);
  if (deEsser) {
    filters.push(deEsser);
    appliedIds.push("AUD09");
  }

  return { filters, appliedIds };
}
