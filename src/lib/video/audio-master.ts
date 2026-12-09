import type {
  AudioDuckingV2Config,
  AudioLimiterConfig,
  AudioLoudnessNormConfig,
} from "@/types/agent";
import { buildMasterLimiterFilter } from "./audio-dynamics";

export const DEFAULT_AUDIO_DUCKING_V2: AudioDuckingV2Config = {
  enabled: false,
  duckGainPct: 12,
  brollGainPct: 38,
  attackSec: 0.25,
  releaseSec: 0.35,
  duckAmbience: true,
};

export const DEFAULT_AUDIO_LOUDNESS_NORM: AudioLoudnessNormConfig = {
  enabled: false,
  targetLufs: -16,
  truePeakDb: -1.5,
  lra: 11,
};

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function finiteOr(val: number | undefined | null, fallback: number): number {
  return typeof val === "number" && Number.isFinite(val) ? val : fallback;
}

function fmtSec(val: number): string {
  const safe = Number.isFinite(val) ? Math.max(0, val) : 0;
  return Number(safe.toFixed(3)).toString();
}

/**
 * Sorts, filters invalid intervals (`e <= s` or non-finite), and merges
 * overlapping or near-adjacent speaking windows so smooth ramp expressions
 * never fight each other.
 */
export function mergeSpeakingWindows(
  windows: Array<[number, number]>,
  minGapSec = 0.05
): Array<[number, number]> {
  if (!Array.isArray(windows) || windows.length === 0) return [];

  const safeGap =
    Number.isFinite(minGapSec) && minGapSec >= 0 ? minGapSec : 0.05;

  const valid: Array<[number, number]> = [];
  for (const w of windows) {
    if (!Array.isArray(w) || w.length < 2) continue;
    const rawS = w[0];
    const rawE = w[1];
    if (!Number.isFinite(rawS) || !Number.isFinite(rawE)) continue;
    const s = Math.max(0, rawS);
    const e = rawE;
    if (e <= s) continue;
    valid.push([Number(s.toFixed(3)), Number(e.toFixed(3))]);
  }

  if (valid.length === 0) return [];

  valid.sort((a, b) => (a[0] !== b[0] ? a[0] - b[0] : a[1] - b[1]));

  const merged: Array<[number, number]> = [valid[0]];
  for (let i = 1; i < valid.length; i++) {
    const [nextS, nextE] = valid[i];
    const last = merged[merged.length - 1];
    if (nextS <= last[1] + safeGap) {
      if (nextE > last[1]) {
        last[1] = nextE;
      }
    } else {
      merged.push([nextS, nextE]);
    }
  }

  return merged;
}

export interface SmoothDuckingFilterOptions {
  baseVol: number;
  trackGainMultiplier: number;
  speakingWindows: Array<[number, number]>;
  totalScenes: number;
  enableDynamicDucking: boolean;
  duckingV2?: AudioDuckingV2Config;
  isAmbienceTrack?: boolean;
}

/**
 * AUD03: Builds a deterministic FFmpeg 5.1.4 WASM `volume=...` filter string
 * with smooth linear attack/release ramps when `duckingV2.enabled` is true,
 * or preserves 100% v1 hard-step ducking parity when disabled.
 */
export function buildSmoothDuckingVolumeFilter(
  opts: SmoothDuckingFilterOptions
): string {
  const baseVol = Math.max(0, finiteOr(opts.baseVol, 0));
  const effectiveGain = Math.max(0, finiteOr(opts.trackGainMultiplier, 1));
  const flatVolStr = `volume=${(baseVol * effectiveGain).toFixed(4)}`;

  if (opts.duckingV2?.enabled) {
    if (opts.isAmbienceTrack && opts.duckingV2.duckAmbience === false) {
      return flatVolStr;
    }

    const merged = mergeSpeakingWindows(opts.speakingWindows);
    if (merged.length === 0) {
      return flatVolStr;
    }

    const duckGainPct = clamp(
      finiteOr(opts.duckingV2.duckGainPct, DEFAULT_AUDIO_DUCKING_V2.duckGainPct),
      5,
      40
    );
    const brollGainPct = clamp(
      finiteOr(
        opts.duckingV2.brollGainPct,
        DEFAULT_AUDIO_DUCKING_V2.brollGainPct
      ),
      15,
      80
    );
    const attack = clamp(
      finiteOr(opts.duckingV2.attackSec, DEFAULT_AUDIO_DUCKING_V2.attackSec),
      0.05,
      1.0
    );
    const release = clamp(
      finiteOr(opts.duckingV2.releaseSec, DEFAULT_AUDIO_DUCKING_V2.releaseSec),
      0.05,
      1.0
    );

    let broll: number;
    let duck: number;
    if (opts.isAmbienceTrack) {
      // Scale proportionally under ambience's own base level so it never jumps louder than baseVol
      broll = baseVol * effectiveGain;
      const duckRatio = Math.min(
        1,
        duckGainPct / Math.max(duckGainPct, brollGainPct)
      );
      duck = broll * duckRatio;
    } else {
      const rawDuck = clamp(duckGainPct / 100, 0.05, 0.4) * effectiveGain;
      const rawBroll = clamp(brollGainPct / 100, 0.15, 0.8) * effectiveGain;
      broll = rawBroll;
      duck = Math.min(rawDuck, rawBroll);
    }

    const delta = Math.max(0, broll - duck);
    if (delta < 1e-6) {
      return `volume=${broll.toFixed(4)}`;
    }

    const relStr = fmtSec(release);
    const terms = merged.map(([s, e]) => {
      const dur = e - s;
      // Keep attack <= half window duration so attEnd never exceeds e on micro-windows
      const att = Math.min(
        Math.min(attack, Math.max(0.02, dur * 0.5)),
        Math.max(0.001, dur * 0.5)
      );
      const sStr = fmtSec(s);
      const eStr = fmtSec(e);
      const attStr = fmtSec(att);
      const attEndStr = fmtSec(s + att);
      const relEndStr = fmtSec(e + release);

      return `if(between(t,${sStr},${attEndStr}),(t-${sStr})/${attStr},if(between(t,${attEndStr},${eStr}),1,if(between(t,${eStr},${relEndStr}),1-(t-${eStr})/${relStr},0)))`;
    });

    const duckFactorExpr =
      terms.length === 1 ? terms[0] : `min(1,${terms.join("+")})`;

    return `volume='${broll.toFixed(4)}-(${delta.toFixed(4)})*(${duckFactorExpr})':eval=frame`;
  }

  // V1 fallback when duckingV2 is disabled
  if (opts.isAmbienceTrack) {
    return flatVolStr;
  }

  const validV1Windows = (opts.speakingWindows || []).filter(
    (w): w is [number, number] =>
      Array.isArray(w) &&
      w.length >= 2 &&
      Number.isFinite(w[0]) &&
      Number.isFinite(w[1]) &&
      w[1] > w[0]
  );

  if (
    opts.enableDynamicDucking &&
    validV1Windows.length > 0 &&
    validV1Windows.length < opts.totalScenes
  ) {
    const duckVol = Math.min(0.12, Math.max(0.08, baseVol)) * effectiveGain;
    const brollVol =
      Math.max(0.35, Math.min(0.45, baseVol * 2.5)) * effectiveGain;
    const cond = validV1Windows
      .map(([s, e]) => `between(t,${fmtSec(s)},${fmtSec(e)})`)
      .join("+");
    return `volume='if(${cond},${duckVol.toFixed(4)},${brollVol.toFixed(4)})':eval=frame`;
  }

  return flatVolStr;
}

export interface MasterBusFilterOptions {
  inputLabels: string[];
  loudness?: AudioLoudnessNormConfig;
  limiter?: AudioLimiterConfig;
  outputLabel?: string;
  forceLimiter?: boolean;
}

export interface MasterBusFilterResult {
  filterChain: string | null;
  outputLabel: string | null;
  loudnessApplied: boolean;
}

/**
 * AUD05: Builds the final master audio bus filter chain.
 * - Uses `amix=...:normalize=0` when mixing >1 streams to preserve KOC voice level.
 * - Applies single-pass `loudnorm` ONCE on the master bus (opt-in) followed by
 *   `alimiter=limit=0.95` ceiling to prevent clipping.
 * - Preserves 100% v1 parity when `loudness.enabled` is false.
 */
export function buildMasterBusFilter(
  opts: MasterBusFilterOptions
): MasterBusFilterResult {
  const labels = (opts.inputLabels || [])
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const count = labels.length;

  if (count === 0) {
    return { filterChain: null, outputLabel: null, loudnessApplied: false };
  }

  const out = opts.outputLabel?.trim() || "[aout]";
  const limiterInfo = buildMasterLimiterFilter(opts.limiter);
  const limiterFilter = limiterInfo.filter;

  if (opts.loudness?.enabled === true) {
    const I = clamp(
      finiteOr(
        opts.loudness.targetLufs,
        DEFAULT_AUDIO_LOUDNESS_NORM.targetLufs ?? -16
      ),
      -24,
      -12
    );
    const TP = clamp(
      finiteOr(
        opts.loudness.truePeakDb,
        DEFAULT_AUDIO_LOUDNESS_NORM.truePeakDb ?? -1.5
      ),
      -3.0,
      -1.0
    );
    const LRA = clamp(
      finiteOr(opts.loudness.lra, DEFAULT_AUDIO_LOUDNESS_NORM.lra ?? 11),
      5,
      18
    );

    const loudnormFilter = `loudnorm=I=${I.toFixed(1)}:TP=${TP.toFixed(1)}:LRA=${LRA.toFixed(1)}`;

    if (count === 1) {
      return {
        filterChain: `${labels[0]}${loudnormFilter},${limiterFilter}${out}`,
        outputLabel: out,
        loudnessApplied: true,
      };
    }

    return {
      filterChain: `${labels.join("")}amix=inputs=${count}:duration=first:dropout_transition=2:normalize=0,${loudnormFilter},${limiterFilter}${out}`,
      outputLabel: out,
      loudnessApplied: true,
    };
  }

  // Loudness disabled (default — 100% v1 parity when limiter is also OFF)
  if (count === 1) {
    if (opts.forceLimiter || limiterInfo.isCustom) {
      return {
        filterChain: `${labels[0]}${limiterFilter}${out}`,
        outputLabel: out,
        loudnessApplied: false,
      };
    }
    return {
      filterChain: null,
      outputLabel: labels[0],
      loudnessApplied: false,
    };
  }

  return {
    filterChain: `${labels.join("")}amix=inputs=${count}:duration=first:dropout_transition=2:normalize=0,${limiterFilter}${out}`,
    outputLabel: out,
    loudnessApplied: false,
  };
}

export interface ParsedAudioLoudnessMetrics {
  integratedLufs: number | null;
  truePeakDb: number | null;
  maxVolumeDb: number | null;
  meanVolumeDb: number | null;
}

function parseFiniteNum(raw: string | undefined): number | null {
  if (!raw) return null;
  const n = Number(raw.trim());
  return Number.isFinite(n) ? n : null;
}

/**
 * Parses loudness & volume QA metrics from FFmpeg stderr log lines.
 * Supports `ebur128`, `loudnorm` (JSON & text summary), and `volumedetect`.
 */
export function parseAudioLoudnessMetrics(
  logs: string[]
): ParsedAudioLoudnessMetrics {
  let eburIntegrated: number | null = null;
  let eburTruePeak: number | null = null;
  let loudnormInputI: number | null = null;
  let loudnormOutputI: number | null = null;
  let loudnormInputTp: number | null = null;
  let loudnormOutputTp: number | null = null;
  let maxVolumeDb: number | null = null;
  let meanVolumeDb: number | null = null;

  if (!Array.isArray(logs) || logs.length === 0) {
    return {
      integratedLufs: null,
      truePeakDb: null,
      maxVolumeDb: null,
      meanVolumeDb: null,
    };
  }

  for (const rawLine of logs) {
    if (typeof rawLine !== "string" || !rawLine) continue;
    const line = rawLine.trim();

    // 1. volumedetect
    const maxVolMatch = line.match(/max_volume:\s*([-+]?\d+(?:\.\d+)?)\s*dB/i);
    if (maxVolMatch) {
      const v = parseFiniteNum(maxVolMatch[1]);
      if (v !== null) maxVolumeDb = v;
    }

    const meanVolMatch = line.match(
      /mean_volume:\s*([-+]?\d+(?:\.\d+)?)\s*dB/i
    );
    if (meanVolMatch) {
      const v = parseFiniteNum(meanVolMatch[1]);
      if (v !== null) meanVolumeDb = v;
    }

    // 2. loudnorm JSON summary ("output_i" : "-16.01", "input_i" : "-18.42", ...)
    const outIJson = line.match(/"output_i"\s*:\s*"([-+]?\d+(?:\.\d+)?)"/i);
    if (outIJson) {
      const v = parseFiniteNum(outIJson[1]);
      if (v !== null) loudnormOutputI = v;
    }
    const inIJson = line.match(/"input_i"\s*:\s*"([-+]?\d+(?:\.\d+)?)"/i);
    if (inIJson) {
      const v = parseFiniteNum(inIJson[1]);
      if (v !== null) loudnormInputI = v;
    }
    const outTpJson = line.match(/"output_tp"\s*:\s*"([-+]?\d+(?:\.\d+)?)"/i);
    if (outTpJson) {
      const v = parseFiniteNum(outTpJson[1]);
      if (v !== null) loudnormOutputTp = v;
    }
    const inTpJson = line.match(/"input_tp"\s*:\s*"([-+]?\d+(?:\.\d+)?)"/i);
    if (inTpJson) {
      const v = parseFiniteNum(inTpJson[1]);
      if (v !== null) loudnormInputTp = v;
    }

    // 2b. loudnorm text summary
    const outIText = line.match(
      /Output Integrated:\s*([-+]?\d+(?:\.\d+)?)\s*LUFS/i
    );
    if (outIText) {
      const v = parseFiniteNum(outIText[1]);
      if (v !== null) loudnormOutputI = v;
    }
    const inIText = line.match(
      /Input Integrated:\s*([-+]?\d+(?:\.\d+)?)\s*LUFS/i
    );
    if (inIText) {
      const v = parseFiniteNum(inIText[1]);
      if (v !== null) loudnormInputI = v;
    }
    const outTpText = line.match(
      /Output True Peak:\s*([-+]?\d+(?:\.\d+)?)\s*dB(?:TP|FS)?/i
    );
    if (outTpText) {
      const v = parseFiniteNum(outTpText[1]);
      if (v !== null) loudnormOutputTp = v;
    }
    const inTpText = line.match(
      /Input True Peak:\s*([-+]?\d+(?:\.\d+)?)\s*dB(?:TP|FS)?/i
    );
    if (inTpText) {
      const v = parseFiniteNum(inTpText[1]);
      if (v !== null) loudnormInputTp = v;
    }

    // 3. ebur128 (Summary & frame lines)
    const eburIMatch = line.match(/\bI:\s*([-+]?\d+(?:\.\d+)?)\s*LUFS/i);
    if (eburIMatch) {
      const v = parseFiniteNum(eburIMatch[1]);
      if (v !== null) eburIntegrated = v;
    }

    const eburPeakMatch = line.match(
      /(?:\bTrue\s+peak|\bPeak|\bTPK):\s*([-+]?\d+(?:\.\d+)?)\s*dB(?:FS|TP)?/i
    );
    if (eburPeakMatch) {
      const v = parseFiniteNum(eburPeakMatch[1]);
      if (v !== null) eburTruePeak = v;
    }
  }

  // Prefer loudnorm output_i / output_tp -> ebur128 -> loudnorm input_i / input_tp
  const integratedLufs =
    loudnormOutputI ?? eburIntegrated ?? loudnormInputI ?? null;
  const truePeakDb = loudnormOutputTp ?? eburTruePeak ?? loudnormInputTp ?? null;

  return {
    integratedLufs,
    truePeakDb,
    maxVolumeDb,
    meanVolumeDb,
  };
}
