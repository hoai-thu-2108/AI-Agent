import type {
  AudioCompressorConfig,
  AudioLimiterConfig,
  AudioVoiceEqConfig,
  AudioVoiceEqPreset,
  AudioVoiceProcessingConfig,
} from "@/types/agent";

export interface VoiceEqPresetDef {
  id: AudioVoiceEqPreset;
  label: string;
  description: string;
}

export const DEFAULT_AUDIO_COMPRESSOR: AudioCompressorConfig = {
  enabled: false,
  thresholdDb: -18,
  ratio: 3,
  attackMs: 10,
  releaseMs: 120,
  makeupDb: 2,
};

export const DEFAULT_AUDIO_VOICE_EQ: AudioVoiceEqConfig = {
  enabled: false,
  preset: "warm",
  lowGainDb: 0,
  presenceGainDb: 0,
};

export const DEFAULT_AUDIO_LIMITER: AudioLimiterConfig = {
  enabled: false,
  ceilingDb: -0.5,
  attackMs: 5,
  releaseMs: 50,
};

export const VOICE_EQ_PRESET_DEFS: VoiceEqPresetDef[] = [
  {
    id: "warm",
    label: "Ấm áp (Warm)",
    description:
      "Tăng nhẹ độ dày ở 220 Hz (+2.5 dB) và giảm gắt 3.2 kHz (-1.0 dB) cho giọng tự nhiên.",
  },
  {
    id: "crisp",
    label: "Trong rõ (Crisp)",
    description:
      "Giảm ù đục 200 Hz (-1.5 dB), tăng độ nét 3.5 kHz (+2.5 dB) và độ sáng 7.5 kHz (+1.5 dB).",
  },
  {
    id: "broadcast",
    label: "Phát thanh (Broadcast)",
    description:
      "Giọng dày chắc ở 180 Hz (+2.0 dB) kết hợp nổi bật thoại ở 2.8 kHz (+2.5 dB).",
  },
  {
    id: "custom",
    label: "Tùy chỉnh (Custom)",
    description:
      "Tự cân chỉnh 2 dải EQ: độ ấm 200 Hz và độ rõ thoại 3.5 kHz (-6 đến +6 dB).",
  },
];

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function finiteOr(val: number | undefined | null, fallback: number): number {
  return typeof val === "number" && Number.isFinite(val) ? val : fallback;
}

/**
 * Converts a decibel value to linear amplitude gain (`10^(db / 20)`).
 * Non-finite inputs safely fall back to unity gain (`1`).
 */
export function dbToLinearGain(db: number): number {
  if (typeof db !== "number" || !Number.isFinite(db)) {
    return 1;
  }
  return Math.pow(10, db / 20);
}

/**
 * Returns true if any P2.2 voice dynamics filter (AUD06 compressor or AUD07 EQ)
 * will actually be emitted for the given configuration.
 */
export function hasActiveAudioDynamics(
  cfg?: AudioVoiceProcessingConfig
): boolean {
  if (!cfg) return false;
  if (cfg.compressor?.enabled === true) return true;
  if (cfg.eq?.enabled === true && buildVoiceEqFilters(cfg.eq).length > 0) {
    return true;
  }
  return false;
}

/**
 * Returns true if the parameterized master peak limiter (AUD11) is enabled.
 */
export function hasActiveAudioLimiter(cfg?: AudioLimiterConfig): boolean {
  return cfg?.enabled === true;
}

/**
 * AUD06: Builds an FFmpeg 5.1.4 WASM-compatible `acompressor` filter string.
 * Uses linear amplitude for `threshold` and `makeup` so behavior is identical
 * across all FFmpeg 5.1.x builds. Returns `null` when disabled.
 */
export function buildVoiceCompressorFilter(
  cfg?: AudioCompressorConfig
): string | null {
  if (!cfg?.enabled) return null;

  const thresholdDb = clamp(
    finiteOr(cfg.thresholdDb, DEFAULT_AUDIO_COMPRESSOR.thresholdDb ?? -18),
    -30,
    -6
  );
  const ratio = clamp(
    finiteOr(cfg.ratio, DEFAULT_AUDIO_COMPRESSOR.ratio ?? 3),
    1.5,
    8
  );
  const attackMs = Number(
    clamp(
      finiteOr(cfg.attackMs, DEFAULT_AUDIO_COMPRESSOR.attackMs ?? 10),
      5,
      50
    ).toFixed(1)
  );
  const releaseMs = Number(
    clamp(
      finiteOr(cfg.releaseMs, DEFAULT_AUDIO_COMPRESSOR.releaseMs ?? 120),
      50,
      300
    ).toFixed(1)
  );
  const makeupDb = clamp(
    finiteOr(cfg.makeupDb, DEFAULT_AUDIO_COMPRESSOR.makeupDb ?? 2),
    0,
    6
  );

  const thresholdLinear = clamp(dbToLinearGain(thresholdDb), 0.0316, 0.5012);
  const makeupLinear = clamp(dbToLinearGain(makeupDb), 1.0, 2.0);

  return `acompressor=threshold=${thresholdLinear.toFixed(4)}:ratio=${ratio.toFixed(2)}:attack=${attackMs}:release=${releaseMs}:makeup=${makeupLinear.toFixed(3)}`;
}

/**
 * AUD07: Builds FFmpeg 5.1.4 WASM `equalizer` filter stages for preset or
 * 2-band custom voice EQ. Returns `[]` when disabled or effectively flat.
 */
export function buildVoiceEqFilters(cfg?: AudioVoiceEqConfig): string[] {
  if (!cfg?.enabled) return [];

  switch (cfg.preset) {
    case "warm":
      return [
        "equalizer=f=220:t=q:w=1.2:g=2.5",
        "equalizer=f=3200:t=q:w=1.4:g=-1.0",
      ];
    case "crisp":
      return [
        "equalizer=f=200:t=q:w=1.2:g=-1.5",
        "equalizer=f=3500:t=q:w=1.2:g=2.5",
        "equalizer=f=7500:t=q:w=1.5:g=1.5",
      ];
    case "broadcast":
      return [
        "equalizer=f=180:t=q:w=1.2:g=2.0",
        "equalizer=f=2800:t=q:w=1.2:g=2.5",
      ];
    case "custom": {
      const low = clamp(
        finiteOr(cfg.lowGainDb, DEFAULT_AUDIO_VOICE_EQ.lowGainDb ?? 0),
        -6,
        6
      );
      const pres = clamp(
        finiteOr(cfg.presenceGainDb, DEFAULT_AUDIO_VOICE_EQ.presenceGainDb ?? 0),
        -6,
        6
      );
      const filters: string[] = [];
      if (Math.abs(low) >= 0.2) {
        filters.push(`equalizer=f=200:t=q:w=1.2:g=${low.toFixed(1)}`);
      }
      if (Math.abs(pres) >= 0.2) {
        filters.push(`equalizer=f=3500:t=q:w=1.2:g=${pres.toFixed(1)}`);
      }
      return filters;
    }
    default:
      return [];
  }
}

export interface VoiceDynamicsFiltersResult {
  filters: string[];
  appliedIds: string[];
  boostsGain: boolean;
}

/**
 * Combines P2.2 voice dynamics in canonical order:
 * `AUD06 (acompressor)` -> `AUD07 (equalizer)`.
 */
export function buildVoiceDynamicsFilters(
  cfg?: AudioVoiceProcessingConfig
): VoiceDynamicsFiltersResult {
  const filters: string[] = [];
  const appliedIds: string[] = [];

  const compressorFilter = buildVoiceCompressorFilter(cfg?.compressor);
  if (compressorFilter) {
    filters.push(compressorFilter);
    appliedIds.push("AUD06");
  }

  const eqFilters = buildVoiceEqFilters(cfg?.eq);
  if (eqFilters.length > 0) {
    filters.push(...eqFilters);
    appliedIds.push("AUD07");
  }

  return {
    filters,
    appliedIds,
    boostsGain: appliedIds.length > 0,
  };
}

export interface MasterLimiterFilterResult {
  filter: string;
  limitLinear: number;
  ceilingDb: number;
  isCustom: boolean;
}

/**
 * AUD11: Builds the master peak `alimiter` filter.
 * Preserves 100% v1 parity (`alimiter=limit=0.95`) when disabled.
 */
export function buildMasterLimiterFilter(
  cfg?: AudioLimiterConfig
): MasterLimiterFilterResult {
  if (!cfg?.enabled) {
    return {
      filter: "alimiter=limit=0.95",
      limitLinear: 0.95,
      ceilingDb: -0.45,
      isCustom: false,
    };
  }

  const ceilingDb = clamp(
    finiteOr(cfg.ceilingDb, DEFAULT_AUDIO_LIMITER.ceilingDb ?? -0.5),
    -3.0,
    -0.1
  );
  const limitLinearRaw = clamp(dbToLinearGain(ceilingDb), 0.5, 0.99);
  const limitLinear = Number(limitLinearRaw.toFixed(4));
  const attackMs = Number(
    clamp(
      finiteOr(cfg.attackMs, DEFAULT_AUDIO_LIMITER.attackMs ?? 5),
      1,
      20
    ).toFixed(1)
  );
  const releaseMs = Number(
    clamp(
      finiteOr(cfg.releaseMs, DEFAULT_AUDIO_LIMITER.releaseMs ?? 50),
      20,
      200
    ).toFixed(1)
  );

  return {
    filter: `alimiter=limit=${limitLinearRaw.toFixed(4)}:attack=${attackMs}:release=${releaseMs}:level=disabled`,
    limitLinear,
    ceilingDb,
    isCustom: true,
  };
}
