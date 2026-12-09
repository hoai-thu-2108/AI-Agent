import type {
  AudioMixerTrackId,
  AudioTrackMixConfig,
  DeliveryMode,
} from "@/types/agent";

/** AUD15: Minimum pitch-preserving time-stretch rate (FFmpeg atempo). */
export const AUDIO_TIME_STRETCH_MIN = 0.75;
/** AUD15: Maximum pitch-preserving time-stretch rate (FFmpeg atempo). */
export const AUDIO_TIME_STRETCH_MAX = 1.5;
/** AUD14: Maximum per-track start delay offset in milliseconds (FFmpeg adelay). */
export const AUDIO_DELAY_MAX_MS = 5000;
/** AUD10: Maximum per-track fade-in / fade-out duration in seconds (FFmpeg afade). */
export const AUDIO_FADE_MAX_SEC = 3.0;

/** Minimum audible duration required before applying fade-in/fade-out filters. */
const MIN_FADE_TRACK_DURATION_SEC = 0.2;
/** Maximum combined fraction of audible duration that fade-in + fade-out may occupy. */
const MAX_COMBINED_FADE_RATIO = 0.85;
/** Deadzone around 1.0x where time-stretch is treated as identity no-op. */
const TIME_STRETCH_IDENTITY_EPSILON = 0.005;
/** Minimum fade duration in seconds worth emitting to FFmpeg. */
const MIN_EMITTED_FADE_SEC = 0.005;

export interface VeoLipSyncLockOptions {
  hasVeoLipSyncScene?: boolean;
  briefDeliveryMode?: DeliveryMode | null;
}

export interface TrackTimeStretchResult {
  filter: string | null;
  effectiveRate: number;
  blockedByVeoLock: boolean;
  warning?: string;
}

export interface TrackDelayResult {
  filter: string | null;
  effectiveDelayMs: number;
  blockedByVeoLock: boolean;
  warning?: string;
}

export interface TrackFadeResult {
  filter: string | null;
  effectiveFadeInSec: number;
  effectiveFadeOutSec: number;
  fadeOutStartSec: number | null;
}

export interface TrackTimingChainParams {
  trackId: AudioMixerTrackId;
  config?: Partial<AudioTrackMixConfig>;
  /** Source/pre-stretch track duration in seconds. */
  trackDurationSec: number;
  /**
   * Optional overall timeline ceiling in seconds (e.g., exported video duration).
   * When provided, the post-stretch + post-delay audible window is clamped to
   * `[delaySec, Math.min(delaySec + trackDurationSec / rate, timelineDurationSec)]`
   * so fade-out lands inside the audible portion of the final mix.
   */
  timelineDurationSec?: number;
  hasVeoLipSyncScene?: boolean;
  briefDeliveryMode?: DeliveryMode | null;
}

export interface TrackTimingChainResult {
  filters: string[];
  effectiveRate: number;
  effectiveDelayMs: number;
  effectiveFadeInSec: number;
  effectiveFadeOutSec: number;
  fadeOutStartSec: number | null;
  warnings: string[];
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function formatTrackLabel(trackId: AudioMixerTrackId): string {
  switch (trackId) {
    case "native":
      return "Âm thanh gốc (Native)";
    case "voice":
      return "Giọng đọc (Voiceover)";
    case "bgm":
      return "Nhạc nền (BGM)";
    case "ambience":
      return "Âm nền (Ambience/ASMR)";
    case "sfx":
      return "Hiệu ứng (SFX)";
  }
}

/**
 * Determines whether a track's timing (time-stretch / start delay) must stay locked
 * to protect Veo 3 Vietnamese lip-sync alignment.
 *
 * - `native`: locked whenever any scene uses `veo_lip_sync` OR `briefDeliveryMode === "veo_talking_head"`.
 * - `voice`: locked when `briefDeliveryMode === "veo_talking_head"` so talking-head dialogue cannot drift.
 * - `bgm`, `ambience`, `sfx` (and `voice` on `voiceover_broll` / `visual_music_only`): never locked.
 */
export function isTrackLockedForVeoLipSync(
  trackId: AudioMixerTrackId,
  opts: VeoLipSyncLockOptions = {}
): boolean {
  if (trackId === "native") {
    return (
      opts.hasVeoLipSyncScene === true ||
      opts.briefDeliveryMode === "veo_talking_head"
    );
  }
  if (trackId === "voice") {
    return opts.briefDeliveryMode === "veo_talking_head";
  }
  return false;
}

/**
 * AUD15: Builds a pitch-preserving FFmpeg 5.1.4 `atempo` filter for a mixer track.
 * Clamps to `[0.75, 1.50]` and blocks non-1.0x changes on Veo lip-sync locked tracks.
 */
export function buildTrackTimeStretchFilter(
  trackId: AudioMixerTrackId,
  timeStretch: number | undefined,
  opts: VeoLipSyncLockOptions = {}
): TrackTimeStretchResult {
  if (timeStretch === undefined || !Number.isFinite(timeStretch)) {
    return {
      filter: null,
      effectiveRate: 1,
      blockedByVeoLock: false,
    };
  }

  const clamped = clamp(
    timeStretch,
    AUDIO_TIME_STRETCH_MIN,
    AUDIO_TIME_STRETCH_MAX
  );

  if (Math.abs(clamped - 1) < TIME_STRETCH_IDENTITY_EPSILON) {
    return {
      filter: null,
      effectiveRate: 1,
      blockedByVeoLock: false,
    };
  }

  if (isTrackLockedForVeoLipSync(trackId, opts)) {
    return {
      filter: null,
      effectiveRate: 1,
      blockedByVeoLock: true,
      warning: `Đã khóa tốc độ 1.0x cho ${formatTrackLabel(trackId)} để giữ khớp khẩu hình Veo 3 lip-sync.`,
    };
  }

  return {
    filter: `atempo=${clamped.toFixed(4)}`,
    effectiveRate: clamped,
    blockedByVeoLock: false,
  };
}

/**
 * AUD14: Builds a stereo-safe FFmpeg 5.1.4 `adelay=${ms}|${ms}` filter for a mixer track.
 * Clamps to `[0, 5000]` ms (integer) and blocks non-zero offsets on Veo lip-sync locked tracks.
 */
export function buildTrackDelayFilter(
  trackId: AudioMixerTrackId,
  delayMs: number | undefined,
  opts: VeoLipSyncLockOptions = {}
): TrackDelayResult {
  if (delayMs === undefined || !Number.isFinite(delayMs)) {
    return {
      filter: null,
      effectiveDelayMs: 0,
      blockedByVeoLock: false,
    };
  }

  const clampedMs = Math.round(clamp(delayMs, 0, AUDIO_DELAY_MAX_MS));

  if (clampedMs <= 0) {
    return {
      filter: null,
      effectiveDelayMs: 0,
      blockedByVeoLock: false,
    };
  }

  if (isTrackLockedForVeoLipSync(trackId, opts)) {
    return {
      filter: null,
      effectiveDelayMs: 0,
      blockedByVeoLock: true,
      warning: `Đã khóa độ trễ 0ms cho ${formatTrackLabel(trackId)} để giữ khớp khẩu hình Veo 3 lip-sync.`,
    };
  }

  return {
    filter: `adelay=${clampedMs}|${clampedMs}`,
    effectiveDelayMs: clampedMs,
    blockedByVeoLock: false,
  };
}

/**
 * AUD10: Builds FFmpeg 5.1.4 `afade` filter(s) for fade-in and/or fade-out.
 *
 * - Clamps `fadeInSec` and `fadeOutSec` to `[0, 3.0]`.
 * - Bounds `fadeIn + fadeOut <= trackDurationSec * 0.85` proportionally so fades never overlap.
 * - Supports `startOffsetSec` (default `0`) so delayed tracks fade in/out over their actual
 *   audible window `[startOffsetSec, startOffsetSec + trackDurationSec]`.
 */
export function buildTrackFadeFilter(
  fadeInSec: number | undefined,
  fadeOutSec: number | undefined,
  trackDurationSec: number,
  startOffsetSec = 0
): TrackFadeResult {
  if (
    !Number.isFinite(trackDurationSec) ||
    trackDurationSec < MIN_FADE_TRACK_DURATION_SEC
  ) {
    return {
      filter: null,
      effectiveFadeInSec: 0,
      effectiveFadeOutSec: 0,
      fadeOutStartSec: null,
    };
  }

  const safeOffset =
    Number.isFinite(startOffsetSec) && startOffsetSec > 0 ? startOffsetSec : 0;

  let fi =
    fadeInSec !== undefined && Number.isFinite(fadeInSec)
      ? clamp(fadeInSec, 0, AUDIO_FADE_MAX_SEC)
      : 0;
  let fo =
    fadeOutSec !== undefined && Number.isFinite(fadeOutSec)
      ? clamp(fadeOutSec, 0, AUDIO_FADE_MAX_SEC)
      : 0;

  if (fi <= 0 && fo <= 0) {
    return {
      filter: null,
      effectiveFadeInSec: 0,
      effectiveFadeOutSec: 0,
      fadeOutStartSec: null,
    };
  }

  const maxCombined = trackDurationSec * MAX_COMBINED_FADE_RATIO;
  if (fi + fo > maxCombined) {
    const scale = maxCombined / (fi + fo);
    fi *= scale;
    fo *= scale;
  }

  if (fi < MIN_EMITTED_FADE_SEC) fi = 0;
  if (fo < MIN_EMITTED_FADE_SEC) fo = 0;

  if (fi <= 0 && fo <= 0) {
    return {
      filter: null,
      effectiveFadeInSec: 0,
      effectiveFadeOutSec: 0,
      fadeOutStartSec: null,
    };
  }

  const parts: string[] = [];
  if (fi > 0) {
    const stIn = safeOffset === 0 ? "0" : safeOffset.toFixed(3);
    parts.push(`afade=t=in:st=${stIn}:d=${fi.toFixed(3)}`);
  }

  let fadeOutStartSec: number | null = null;
  if (fo > 0) {
    fadeOutStartSec = Math.max(safeOffset, safeOffset + trackDurationSec - fo);
    parts.push(
      `afade=t=out:st=${fadeOutStartSec.toFixed(3)}:d=${fo.toFixed(3)}`
    );
  }

  return {
    filter: parts.join(","),
    effectiveFadeInSec: fi,
    effectiveFadeOutSec: fo,
    fadeOutStartSec,
  };
}

/**
 * Composes the canonical per-track timing filter chain for FFmpeg 5.1.4 WASM:
 * `[atempo, adelay, afade]`.
 *
 * Computes the post-stretch, post-delay audible window so `afade` targets the exact
 * audible span `[delaySec, min(delaySec + trackDurationSec / rate, timelineDurationSec)]`.
 */
export function buildTrackTimingChain(
  params: TrackTimingChainParams
): TrackTimingChainResult {
  const {
    trackId,
    config,
    trackDurationSec,
    timelineDurationSec,
    hasVeoLipSyncScene,
    briefDeliveryMode,
  } = params;

  const lockOpts: VeoLipSyncLockOptions = {
    hasVeoLipSyncScene,
    briefDeliveryMode,
  };

  const warnings: string[] = [];
  const filters: string[] = [];

  // 1. AUD15: Pitch-preserving time stretch (atempo)
  const stretch = buildTrackTimeStretchFilter(
    trackId,
    config?.timeStretch,
    lockOpts
  );
  if (stretch.filter) {
    filters.push(stretch.filter);
  }
  if (stretch.warning) {
    warnings.push(stretch.warning);
  }

  // 2. AUD14: Start delay offset (adelay)
  const delay = buildTrackDelayFilter(trackId, config?.delayMs, lockOpts);
  if (delay.filter) {
    filters.push(delay.filter);
  }
  if (delay.warning) {
    warnings.push(delay.warning);
  }

  // 3. AUD10: Fade-in / Fade-out over the post-stretch, post-delay audible window
  const safeDuration =
    Number.isFinite(trackDurationSec) && trackDurationSec > 0
      ? trackDurationSec
      : 0;
  const stretchedDurationSec = safeDuration / stretch.effectiveRate;
  const delaySec = delay.effectiveDelayMs / 1000;

  let audibleDurationSec = stretchedDurationSec;
  if (
    timelineDurationSec !== undefined &&
    Number.isFinite(timelineDurationSec) &&
    timelineDurationSec > 0
  ) {
    const audibleEndSec = Math.min(
      delaySec + stretchedDurationSec,
      timelineDurationSec
    );
    audibleDurationSec = Math.max(0, audibleEndSec - delaySec);
  }

  const fade = buildTrackFadeFilter(
    config?.fadeInSec,
    config?.fadeOutSec,
    audibleDurationSec,
    delaySec
  );
  if (fade.filter) {
    filters.push(fade.filter);
  }

  return {
    filters,
    effectiveRate: stretch.effectiveRate,
    effectiveDelayMs: delay.effectiveDelayMs,
    effectiveFadeInSec: fade.effectiveFadeInSec,
    effectiveFadeOutSec: fade.effectiveFadeOutSec,
    fadeOutStartSec: fade.fadeOutStartSec,
    warnings,
  };
}
