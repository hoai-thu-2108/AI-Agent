import type {
  AudioMixerTrackId,
  AudioTrackMixConfig,
  AutoEditV2AudioMixerConfig,
  DeliveryMode,
} from "@/types/agent";
import {
  buildTrackDelayFilter,
  buildTrackFadeFilter,
  buildTrackTimeStretchFilter,
  buildTrackTimingChain,
  type VeoLipSyncLockOptions,
} from "./audio-timing";
import {
  buildMasterBusFilter,
  buildSmoothDuckingVolumeFilter,
} from "./audio-master";
import {
  buildVoiceCleanupFilters,
  hasActiveAudioCleanup,
  shouldApplyVoiceFxToTrack,
} from "./audio-cleanup";
import {
  buildVoiceDynamicsFilters,
  hasActiveAudioDynamics,
  hasActiveAudioLimiter,
} from "./audio-dynamics";

export const AUDIO_MIXER_TRACK_IDS = [
  "native",
  "voice",
  "bgm",
  "ambience",
  "sfx",
] as const;

export const DEFAULT_AUDIO_TRACK_MIX: AudioTrackMixConfig = {
  gainPct: 100,
  muted: false,
  solo: false,
  fadeInSec: 0,
  fadeOutSec: 0,
  delayMs: 0,
  timeStretch: 1,
};

const AFORMAT_STEREO =
  "aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo";

const SFX_NOMINAL_DURATION_SEC = 0.8;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function finiteOr(value: number | undefined | null, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

/**
 * Returns true iff any V2 Audio Mixer feature is actively configured
 * (ambience enabled, smooth ducking enabled, loudness enabled, or any track
 * has non-default gain/mute/solo/fade/delay/timeStretch).
 */
export function hasActiveAudioMixerV2(
  cfg?: AutoEditV2AudioMixerConfig
): boolean {
  if (!cfg) return false;
  if (cfg.ambience?.enabled === true) return true;
  if (cfg.ducking?.enabled === true) return true;
  if (cfg.loudness?.enabled === true) return true;
  if (hasActiveAudioCleanup(cfg.voiceProcessing)) return true;
  if (hasActiveAudioDynamics(cfg.voiceProcessing)) return true;
  if (hasActiveAudioLimiter(cfg.limiter)) return true;

  if (cfg.tracks) {
    for (const id of AUDIO_MIXER_TRACK_IDS) {
      const t = cfg.tracks[id];
      if (!t) continue;
      if (
        typeof t.gainPct === "number" &&
        Number.isFinite(t.gainPct) &&
        Math.abs(t.gainPct - 100) > 0.001
      ) {
        return true;
      }
      if (t.muted === true) return true;
      if (t.solo === true) return true;
      if (
        typeof t.fadeInSec === "number" &&
        Number.isFinite(t.fadeInSec) &&
        t.fadeInSec > 0.001
      ) {
        return true;
      }
      if (
        typeof t.fadeOutSec === "number" &&
        Number.isFinite(t.fadeOutSec) &&
        t.fadeOutSec > 0.001
      ) {
        return true;
      }
      if (
        typeof t.delayMs === "number" &&
        Number.isFinite(t.delayMs) &&
        Math.round(t.delayMs) > 0
      ) {
        return true;
      }
      if (
        typeof t.timeStretch === "number" &&
        Number.isFinite(t.timeStretch) &&
        Math.abs(t.timeStretch - 1) > 0.005
      ) {
        return true;
      }
    }
  }

  return false;
}

export interface EffectiveTrackState {
  rawGainPct: number;
  muted: boolean;
  solo: boolean;
  audible: boolean;
  gainMultiplier: number;
  baseVolume: number;
  effectiveVolume: number;
}

export interface ResolveEffectiveTrackStatesParams {
  tracks?: Partial<Record<AudioMixerTrackId, AudioTrackMixConfig>>;
  hasVoice: boolean;
  bgmVolumePct: number;
}

/**
 * AUD02 Single Source of Truth: resolves effective per-track audibility,
 * gain multiplier, base volume (100% v1 parity at gainPct=100), and effective volume.
 * Shared identically by Web Audio live preview and FFmpeg export.
 */
export function resolveEffectiveTrackStates(
  params: ResolveEffectiveTrackStatesParams
): Record<AudioMixerTrackId, EffectiveTrackState> {
  const { tracks, hasVoice, bgmVolumePct } = params;
  const anySolo = AUDIO_MIXER_TRACK_IDS.some((id) =>
    Boolean(tracks?.[id]?.solo)
  );

  const baseVolumes: Record<AudioMixerTrackId, number> = {
    native: hasVoice ? 0.2 : 1.0,
    voice: 1.0,
    bgm: clamp(finiteOr(bgmVolumePct, 0) / 100, 0, 1),
    ambience: 0.25,
    sfx: 0.45,
  };

  const result = {} as Record<AudioMixerTrackId, EffectiveTrackState>;
  for (const id of AUDIO_MIXER_TRACK_IDS) {
    const t = tracks?.[id];
    const rawGainPct = clamp(finiteOr(t?.gainPct, 100), 0, 200);
    const muted = Boolean(t?.muted);
    const solo = Boolean(t?.solo);
    const audible = !muted && (!anySolo || solo);
    const gainMultiplier = audible ? rawGainPct / 100 : 0;
    const baseVolume = baseVolumes[id];
    const effectiveVolume = baseVolume * gainMultiplier;

    result[id] = {
      rawGainPct,
      muted,
      solo,
      audible,
      gainMultiplier,
      baseVolume,
      effectiveVolume,
    };
  }

  return result;
}

export interface UnifiedAudioMixGraphParams {
  /** First FFmpeg input index available for newly appended audio inputs */
  startInputIdx: number;
  /** Output timeline duration in seconds (for looped bgm/ambience atrim & fade-out) */
  timelineDurationSec: number;
  /** Total number of scenes on the timeline (used by v1 dynamic ducking guard) */
  totalScenes: number;
  /** Speaking windows [startSec, endSec] on the output timeline */
  speakingWindows: Array<[number, number]>;
  /** Transition cut timestamps in seconds for SFX hits (capped at 5) */
  cutOffsetsSec: number[];
  /** Native audio stream label (e.g. "[anat_xf]" or "[0:a]"), or null if disabled */
  nativeInputLabel: string | null;
  /** VFS filename for voiceover MP3, or null if absent */
  voiceFileName: string | null;
  /** Optional known duration of voiceover clip in seconds */
  voiceDurationSec?: number | null;
  /** VFS filename for BGM MP3, or null if absent/unused */
  bgmFileName: string | null;
  /** BGM base volume percentage (0..100) */
  bgmVolumePct: number;
  /** VFS filename for Ambience/ASMR bed audio, or null if disabled/absent */
  ambienceFileName: string | null;
  /** VFS filename for transition SFX audio, or null if disabled/absent */
  sfxFileName: string | null;
  /** V1 Dynamic Ducking flag */
  enableDynamicDucking: boolean;
  /** Optional V2 Audio Mixer configuration */
  audioMixerV2?: AutoEditV2AudioMixerConfig;
  /** Veo 3 lip-sync lock flags */
  hasVeoLipSyncScene?: boolean;
  briefDeliveryMode?: DeliveryMode | null;
}

export interface UnifiedAudioMixGraphResult {
  extraInputs: string[];
  filterChains: string[];
  outputLabel: string | null;
  activeTracks: AudioMixerTrackId[];
  warnings: string[];
  loudnessApplied: boolean;
}

/**
 * Builds the unified 5-track FFmpeg 5.1.4 WASM audio mixing graph
 * (Native, Voice, BGM, Ambience, SFX) with canonical per-track filter order:
 *   1. `atrim=0:dur,asetpts=PTS-STARTPTS` (looped bgm & ambience)
 *   2. `buildTrackTimingChain` (`atempo` -> `adelay` -> `afade`)
 *   3. `volume` or `buildSmoothDuckingVolumeFilter`
 *   4. `aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo`
 * Followed by `buildMasterBusFilter` with `amix=duration=first:normalize=0`.
 */
export function buildUnifiedAudioMixGraph(
  params: UnifiedAudioMixGraphParams
): UnifiedAudioMixGraphResult {
  const {
    startInputIdx,
    timelineDurationSec,
    totalScenes,
    speakingWindows,
    cutOffsetsSec,
    nativeInputLabel,
    voiceFileName,
    voiceDurationSec,
    bgmFileName,
    bgmVolumePct,
    ambienceFileName,
    sfxFileName,
    enableDynamicDucking,
    audioMixerV2,
    hasVeoLipSyncScene,
    briefDeliveryMode,
  } = params;

  const safeTimelineDur = Math.max(
    0.5,
    Number(finiteOr(timelineDurationSec, 1).toFixed(2))
  );
  const tracks = audioMixerV2?.tracks;
  const trackStates = resolveEffectiveTrackStates({
    tracks,
    hasVoice: Boolean(voiceFileName),
    bgmVolumePct,
  });

  const lockOpts: VeoLipSyncLockOptions = {
    hasVeoLipSyncScene,
    briefDeliveryMode,
  };

  const extraInputs: string[] = [];
  const filterChains: string[] = [];
  const fullTimelineLabels: string[] = [];
  const otherTrackLabels: string[] = [];
  const activeTracks: AudioMixerTrackId[] = [];
  const warnings: string[] = [];

  let nextInputIdx = startInputIdx;
  let anyTrackOverUnity = false;

  // P2.2 Canonical Voice FX chain: AUD08 (highpass) -> AUD04 (afftdn) -> AUD09 (deesser) -> AUD06 (acompressor) -> AUD07 (equalizer)
  const voiceCleanup = buildVoiceCleanupFilters(audioMixerV2?.voiceProcessing);
  const voiceDynamics = buildVoiceDynamicsFilters(audioMixerV2?.voiceProcessing);
  const combinedVoiceFxFilters = [
    ...voiceCleanup.filters,
    ...voiceDynamics.filters,
  ];
  const voiceFxTarget = audioMixerV2?.voiceProcessing?.target ?? "both";
  if (voiceDynamics.boostsGain) {
    anyTrackOverUnity = true;
  }

  // 1. Native track (full-timeline)
  if (
    nativeInputLabel &&
    trackStates.native.audible &&
    trackStates.native.effectiveVolume > 0.0001
  ) {
    const timing = buildTrackTimingChain({
      trackId: "native",
      config: tracks?.native,
      trackDurationSec: safeTimelineDur,
      timelineDurationSec: safeTimelineDur,
      hasVeoLipSyncScene,
      briefDeliveryMode,
    });
    warnings.push(...timing.warnings);
    if (trackStates.native.effectiveVolume > 1.001) anyTrackOverUnity = true;

    const nativeVoiceFx = shouldApplyVoiceFxToTrack("native", voiceFxTarget)
      ? combinedVoiceFxFilters
      : [];

    const parts = [
      ...timing.filters,
      ...nativeVoiceFx,
      `volume=${trackStates.native.effectiveVolume.toFixed(4)}`,
      AFORMAT_STEREO,
    ];
    filterChains.push(`${nativeInputLabel}${parts.join(",")}[anat]`);
    fullTimelineLabels.push("[anat]");
    activeTracks.push("native");
  }

  // 2. Voiceover track (may be shorter than video -> placed after full-timeline tracks)
  if (
    voiceFileName &&
    trackStates.voice.audible &&
    trackStates.voice.effectiveVolume > 0.0001
  ) {
    extraInputs.push("-i", voiceFileName);
    const idx = nextInputIdx++;
    const voiceDur =
      voiceDurationSec && Number.isFinite(voiceDurationSec) && voiceDurationSec > 0
        ? voiceDurationSec
        : safeTimelineDur;
    const timing = buildTrackTimingChain({
      trackId: "voice",
      config: tracks?.voice,
      trackDurationSec: voiceDur,
      timelineDurationSec: safeTimelineDur,
      hasVeoLipSyncScene,
      briefDeliveryMode,
    });
    warnings.push(...timing.warnings);
    if (trackStates.voice.effectiveVolume > 1.001) anyTrackOverUnity = true;

    const voiceOnlyFx = shouldApplyVoiceFxToTrack("voice", voiceFxTarget)
      ? combinedVoiceFxFilters
      : [];

    const parts = [
      ...timing.filters,
      ...voiceOnlyFx,
      `volume=${trackStates.voice.effectiveVolume.toFixed(4)}`,
      AFORMAT_STEREO,
    ];
    filterChains.push(`[${idx}:a]${parts.join(",")}[avoice]`);
    otherTrackLabels.push("[avoice]");
    activeTracks.push("voice");
  }

  // 3. BGM track (looped full-timeline)
  const bgmHasOutput =
    trackStates.bgm.audible &&
    (trackStates.bgm.effectiveVolume > 0.0001 ||
      (audioMixerV2?.ducking?.enabled === true &&
        trackStates.bgm.gainMultiplier > 0.0001));
  if (bgmFileName && bgmHasOutput) {
    extraInputs.push("-stream_loop", "-1", "-i", bgmFileName);
    const idx = nextInputIdx++;
    const timing = buildTrackTimingChain({
      trackId: "bgm",
      config: tracks?.bgm,
      trackDurationSec: safeTimelineDur,
      timelineDurationSec: safeTimelineDur,
      hasVeoLipSyncScene,
      briefDeliveryMode,
    });
    warnings.push(...timing.warnings);
    if (
      trackStates.bgm.effectiveVolume > 1.001 ||
      trackStates.bgm.gainMultiplier > 1.001
    ) {
      anyTrackOverUnity = true;
    }

    const volFilter = buildSmoothDuckingVolumeFilter({
      baseVol: trackStates.bgm.baseVolume,
      trackGainMultiplier: trackStates.bgm.gainMultiplier,
      speakingWindows,
      totalScenes,
      enableDynamicDucking,
      duckingV2: audioMixerV2?.ducking,
      isAmbienceTrack: false,
    });
    const parts = [
      `atrim=0:${safeTimelineDur},asetpts=PTS-STARTPTS`,
      ...timing.filters,
      volFilter,
      AFORMAT_STEREO,
    ];
    filterChains.push(`[${idx}:a]${parts.join(",")}[abgm]`);
    fullTimelineLabels.push("[abgm]");
    activeTracks.push("bgm");
  }

  // 4. AUD01 Ambience / ASMR bed track (looped full-timeline)
  if (
    ambienceFileName &&
    trackStates.ambience.audible &&
    trackStates.ambience.effectiveVolume > 0.0001
  ) {
    extraInputs.push("-stream_loop", "-1", "-i", ambienceFileName);
    const idx = nextInputIdx++;
    const timing = buildTrackTimingChain({
      trackId: "ambience",
      config: tracks?.ambience,
      trackDurationSec: safeTimelineDur,
      timelineDurationSec: safeTimelineDur,
      hasVeoLipSyncScene,
      briefDeliveryMode,
    });
    warnings.push(...timing.warnings);
    if (
      trackStates.ambience.effectiveVolume > 1.001 ||
      trackStates.ambience.gainMultiplier > 1.001
    ) {
      anyTrackOverUnity = true;
    }

    const volFilter = buildSmoothDuckingVolumeFilter({
      baseVol: trackStates.ambience.baseVolume,
      trackGainMultiplier: trackStates.ambience.gainMultiplier,
      speakingWindows,
      totalScenes,
      enableDynamicDucking,
      duckingV2: audioMixerV2?.ducking,
      isAmbienceTrack: true,
    });
    const parts = [
      `atrim=0:${safeTimelineDur},asetpts=PTS-STARTPTS`,
      ...timing.filters,
      volFilter,
      AFORMAT_STEREO,
    ];
    filterChains.push(`[${idx}:a]${parts.join(",")}[aamb]`);
    fullTimelineLabels.push("[aamb]");
    activeTracks.push("ambience");
  }

  // 5. SFX transition hits (up to 5 cut offsets; placed after full-timeline tracks)
  if (
    sfxFileName &&
    cutOffsetsSec.length > 0 &&
    trackStates.sfx.audible &&
    trackStates.sfx.effectiveVolume > 0.0001
  ) {
    const cappedCuts = cutOffsetsSec.slice(0, 5);
    const stretch = buildTrackTimeStretchFilter(
      "sfx",
      tracks?.sfx?.timeStretch,
      lockOpts
    );
    const trackDelay = buildTrackDelayFilter(
      "sfx",
      tracks?.sfx?.delayMs,
      lockOpts
    );
    if (stretch.warning) warnings.push(stretch.warning);
    if (trackDelay.warning) warnings.push(trackDelay.warning);
    if (trackStates.sfx.effectiveVolume > 1.001) anyTrackOverUnity = true;

    for (let k = 0; k < cappedCuts.length; k++) {
      extraInputs.push("-i", sfxFileName);
      const idx = nextInputIdx++;
      const totalDelayMs = Math.max(
        0,
        Math.round((cappedCuts[k] - 0.08) * 1000) + trackDelay.effectiveDelayMs
      );
      const sfxParts: string[] = [];
      if (stretch.filter) {
        sfxParts.push(stretch.filter);
      }
      sfxParts.push(`adelay=${totalDelayMs}|${totalDelayMs}`);

      const fade = buildTrackFadeFilter(
        tracks?.sfx?.fadeInSec,
        tracks?.sfx?.fadeOutSec,
        SFX_NOMINAL_DURATION_SEC / stretch.effectiveRate,
        totalDelayMs / 1000
      );
      if (fade.filter) {
        sfxParts.push(fade.filter);
      }

      sfxParts.push(`volume=${trackStates.sfx.effectiveVolume.toFixed(4)}`);
      sfxParts.push(AFORMAT_STEREO);
      filterChains.push(`[${idx}:a]${sfxParts.join(",")}[asfx${k}]`);
      otherTrackLabels.push(`[asfx${k}]`);
    }
    activeTracks.push("sfx");
  }

  // CRITICAL: Put full-timeline tracks (native, bgm, ambience) FIRST so
  // `amix=duration=first` never cuts off early when voice or SFX is shorter.
  const orderedMixStreamLabels = [...fullTimelineLabels, ...otherTrackLabels];

  const masterBus = buildMasterBusFilter({
    inputLabels: orderedMixStreamLabels,
    loudness: audioMixerV2?.loudness,
    limiter: audioMixerV2?.limiter,
    forceLimiter: anyTrackOverUnity,
  });

  if (masterBus.filterChain) {
    filterChains.push(masterBus.filterChain);
  }

  return {
    extraInputs,
    filterChains,
    outputLabel: masterBus.outputLabel,
    activeTracks,
    warnings,
    loudnessApplied: masterBus.loudnessApplied,
  };
}
