import type { AudioBeatMap, AudioSilenceInterval } from "@/types/agent";
import { computeBeatGridFromPcm } from "./beat-broll-p23";

function getAudioContext(): AudioContext {
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctx) throw new Error("Trình duyệt không hỗ trợ Web Audio API.");
  return new Ctx();
}

/**
 * Measures real leading silence at the beginning of a clip using Web Audio API (<100ms).
 * Always leaves a 0.12s safety buffer before the first real speech/sound onset and caps
 * trimming at 0.40s max so Xu's first syllable is NEVER clipped!
 */
export async function detectLeadingSilenceSec(
  mediaUrl: string
): Promise<number> {
  let ctx: AudioContext | null = null;
  try {
    const res = await fetch(mediaUrl);
    if (!res.ok) return 0;
    const buf = await res.arrayBuffer();
    ctx = getAudioContext();
    const audioBuf = await ctx.decodeAudioData(buf);
    const channel = audioBuf.getChannelData(0);
    const sr = audioBuf.sampleRate;
    const windowSize = Math.max(1, Math.floor(sr * 0.02)); // 20ms windows
    const maxScanSamples = Math.min(channel.length, Math.floor(sr * 0.75));

    // Measure peak RMS over first 3s to calibrate adaptive threshold
    let refPeak = 0;
    const refLimit = Math.min(channel.length, Math.floor(sr * 3));
    for (let i = 0; i < refLimit; i += 4) {
      const v = Math.abs(channel[i]);
      if (v > refPeak) refPeak = v;
    }
    if (refPeak < 0.008) return 0; // Essentially silent clip -> don't trim

    const threshold = Math.max(0.015, refPeak * 0.12);
    let firstSoundSec = 0;
    for (let start = 0; start < maxScanSamples; start += windowSize) {
      let sumSq = 0;
      const end = Math.min(maxScanSamples, start + windowSize);
      for (let i = start; i < end; i++) {
        sumSq += channel[i] * channel[i];
      }
      const rms = Math.sqrt(sumSq / Math.max(1, end - start));
      if (rms >= threshold) {
        firstSoundSec = start / sr;
        break;
      }
    }

    const safeTrim = Math.max(0, Math.min(0.4, firstSoundSec - 0.12));
    return Number(safeTrim.toFixed(2));
  } catch {
    return 0;
  } finally {
    if (ctx) {
      await ctx.close().catch(() => {});
    }
  }
}

/**
 * Analyzes an audio File or URL via Web Audio API (<1s, 0 LLM tokens) to compute:
 * - Estimated BPM
 * - Strongest Beat-Drop timestamp (within 2.0s..9.0s window)
 * - Energy curve classification
 * - Recommended scene cut timestamps
 * - 60-bar normalized waveform peaks for interactive Beat-Drop scrubbing UI
 */
export async function analyzeAudioBeatMap(
  source: File | string,
  trackTitle?: string | null
): Promise<AudioBeatMap> {
  const ctx = getAudioContext();
  try {
    const arrayBuffer =
      typeof source === "string"
        ? await (await fetch(source)).arrayBuffer()
        : await source.arrayBuffer();
    const audioBuf = await ctx.decodeAudioData(arrayBuffer);
    const channel = audioBuf.getChannelData(0);
    const sr = audioBuf.sampleRate;
    const durationSec = Number(audioBuf.duration.toFixed(1));

    // 1. Compute 100ms RMS energy envelope (cap analysis to first 45s for speed)
    const analyzeDur = Math.min(audioBuf.duration, 45);
    const stepSamples = Math.max(1, Math.floor(sr * 0.1));
    const numFrames = Math.max(1, Math.floor((analyzeDur * sr) / stepSamples));
    const rmsArr: number[] = [];
    let maxRms = 0.0001;

    for (let f = 0; f < numFrames; f++) {
      const start = f * stepSamples;
      const end = Math.min(channel.length, start + stepSamples);
      let sumSq = 0;
      for (let i = start; i < end; i += 2) {
        sumSq += channel[i] * channel[i];
      }
      const rms = Math.sqrt(sumSq / Math.max(1, (end - start) / 2));
      rmsArr.push(rms);
      if (rms > maxRms) maxRms = rms;
    }

    const normRms = rmsArr.map((v) => v / maxRms);

    // 2. Detect Beat-Drop: strongest positive energy jump between 2.0s and min(9.5s, 60% duration)
    const minDropIdx = Math.min(normRms.length - 2, Math.floor(2.0 / 0.1));
    const maxDropIdx = Math.min(
      normRms.length - 3,
      Math.floor(Math.min(9.5, analyzeDur * 0.6) / 0.1)
    );

    let bestIdx = Math.min(normRms.length - 1, Math.floor(4.0 / 0.1));
    let bestJump = 0;
    for (let i = Math.max(2, minDropIdx); i <= maxDropIdx; i++) {
      const prevAvg =
        normRms.slice(Math.max(0, i - 8), i).reduce((a, b) => a + b, 0) /
        Math.max(1, Math.min(8, i));
      const nextAvg =
        normRms.slice(i, Math.min(normRms.length, i + 6)).reduce((a, b) => a + b, 0) /
        Math.max(1, Math.min(6, normRms.length - i));
      const jump = nextAvg - prevAvg;
      if (jump > bestJump) {
        bestJump = jump;
        bestIdx = i;
      }
    }

    const beatDropSec = Number((bestIdx * 0.1).toFixed(1));
    const energyCurve: AudioBeatMap["energyCurve"] =
      bestJump >= 0.16
        ? "slow_build_then_drop"
        : normRms.reduce((a, b) => a + b, 0) / normRms.length >= 0.52
          ? "steady_upbeat"
          : "calm_chill";

    // 3. Estimate BPM via simple onset autocorrelation (range 85..150 BPM -> lag 0.4s..0.7s)
    const onset: number[] = normRms.map((v, i) =>
      i === 0 ? 0 : Math.max(0, v - normRms[i - 1])
    );
    let bestLag = 5; // 0.5s -> 120 BPM default
    let bestCorr = -1;
    for (let lag = 4; lag <= 7; lag++) {
      let corr = 0;
      for (let i = lag; i < onset.length; i++) {
        corr += onset[i] * onset[i - lag];
      }
      if (corr > bestCorr) {
        bestCorr = corr;
        bestLag = lag;
      }
    }
    const rawBpm = Math.round(60 / (bestLag * 0.1));
    const bpm = Math.max(85, Math.min(150, rawBpm));

    // 4. Build recommended scene cuts aligned to beatDropSec + 4-beat or 8-beat bars
    const beatDur = 60 / bpm;
    const barDur = Number(Math.max(2.0, Math.min(4.5, beatDur * 4)).toFixed(1));
    const cuts: number[] = [beatDropSec];
    let cur = beatDropSec + barDur;
    while (cur < Math.min(durationSec - 1, 28) && cuts.length < 6) {
      cuts.push(Number(cur.toFixed(1)));
      cur += barDur;
    }

    // 5. Downsample to 60 waveform bars for mini interactive canvas/UI
    const barCount = 60;
    const waveformPeaks: number[] = [];
    for (let b = 0; b < barCount; b++) {
      const s = Math.floor((b / barCount) * normRms.length);
      const e = Math.max(s + 1, Math.floor(((b + 1) / barCount) * normRms.length));
      const peak = Math.max(...normRms.slice(s, e), 0.05);
      waveformPeaks.push(Number(peak.toFixed(2)));
    }

    // CUT11: Compute 20ms energy-flux beat grid & downbeats alongside legacy AudioBeatMap
    const grid = computeBeatGridFromPcm({
      samples: channel,
      sampleRate: sr,
      durationSec,
      hintBpm: bpm,
    });

    return {
      bpm,
      durationSec,
      energyCurve,
      introEndSec: beatDropSec,
      beatDropSec,
      recommendedCutsSec: cuts,
      waveformPeaks,
      trackTitle: trackTitle || (typeof source === "string" ? null : source.name),
      beatGridSec: grid.beatGridSec,
      downbeatSec: grid.downbeatSec,
    };
  } finally {
    await ctx.close().catch(() => {});
  }
}

export function rebuildCutsForBeatDrop(
  beatMap: AudioBeatMap,
  nextBeatDropSec: number
): AudioBeatMap {
  const clamped = Number(
    Math.max(1.0, Math.min(Math.max(2.0, beatMap.durationSec - 2), nextBeatDropSec)).toFixed(1)
  );
  const beatDur = 60 / Math.max(80, beatMap.bpm || 120);
  const barDur = Number(Math.max(2.0, Math.min(4.5, beatDur * 4)).toFixed(1));
  const cuts: number[] = [clamped];
  let cur = clamped + barDur;
  while (cur < Math.min(beatMap.durationSec - 1, 28) && cuts.length < 6) {
    cuts.push(Number(cur.toFixed(1)));
    cur += barDur;
  }
  return {
    ...beatMap,
    introEndSec: clamped,
    beatDropSec: clamped,
    recommendedCutsSec: cuts,
  };
}

/**
 * AUD12: Conservative dual-gate silence detector for verified silence intervals (Veo Freeze safety).
 * A 20ms window is marked silent ONLY when BOTH hold simultaneously:
 *   1. Window Peak < `peakNoiseDb` (default -35 dBFS — matches FFmpeg `silencedetect=n=-35dB` sample-peak gate)
 *   2. Window RMS  < `rmsNoiseDb`  (default -40 dBFS — 5 dB extra margin rejecting quiet breaths/murmur)
 * This prevents low-volume audio (e.g. peak -32 dB with RMS -37 dB) from being misclassified as verified silence.
 */
export const AUD12_DEFAULT_PEAK_NOISE_DB = -35;
export const AUD12_DEFAULT_RMS_NOISE_DB = -40;

export function detectSilenceIntervalsFromPcm(
  samples: Float32Array,
  sampleRate: number,
  options?: {
    /** Alias for peakNoiseDb (when set, rmsNoiseDb defaults to noiseDb - 5) */
    noiseDb?: number;
    peakNoiseDb?: number;
    rmsNoiseDb?: number;
    minSilenceDurSec?: number;
    windowMs?: number;
  }
): AudioSilenceInterval[] {
  if (
    !samples ||
    samples.length === 0 ||
    !Number.isFinite(sampleRate) ||
    sampleRate <= 0
  ) {
    return [];
  }

  const peakNoiseDb =
    typeof options?.peakNoiseDb === "number" && Number.isFinite(options.peakNoiseDb)
      ? options.peakNoiseDb
      : typeof options?.noiseDb === "number" && Number.isFinite(options.noiseDb)
        ? options.noiseDb
        : AUD12_DEFAULT_PEAK_NOISE_DB;
  const rmsNoiseDb =
    typeof options?.rmsNoiseDb === "number" && Number.isFinite(options.rmsNoiseDb)
      ? options.rmsNoiseDb
      : typeof options?.noiseDb === "number" && Number.isFinite(options.noiseDb)
        ? options.noiseDb - 5
        : AUD12_DEFAULT_RMS_NOISE_DB;
  const minSilenceDurSec =
    typeof options?.minSilenceDurSec === "number" &&
    Number.isFinite(options.minSilenceDurSec) &&
    options.minSilenceDurSec > 0
      ? options.minSilenceDurSec
      : 0.25;
  const windowMs =
    typeof options?.windowMs === "number" &&
    Number.isFinite(options.windowMs) &&
    options.windowMs > 0
      ? options.windowMs
      : 20;

  const peakThreshold = Math.pow(10, peakNoiseDb / 20);
  const rmsThreshold = Math.pow(10, rmsNoiseDb / 20);
  const windowSize = Math.max(1, Math.round((sampleRate * windowMs) / 1000));
  const intervals: AudioSilenceInterval[] = [];
  let silenceStartSample: number | null = null;

  for (let start = 0; start < samples.length; start += windowSize) {
    const end = Math.min(samples.length, start + windowSize);
    let sumSq = 0;
    let peak = 0;
    for (let i = start; i < end; i++) {
      const s = samples[i];
      const a = Math.abs(s);
      if (a > peak) peak = a;
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, end - start));

    if (peak < peakThreshold && rms < rmsThreshold) {
      if (silenceStartSample === null) {
        silenceStartSample = start;
      }
    } else if (silenceStartSample !== null) {
      const startSec = silenceStartSample / sampleRate;
      const endSec = start / sampleRate;
      if (endSec - startSec >= minSilenceDurSec - 1e-9) {
        intervals.push({
          startSec: Number(startSec.toFixed(3)),
          endSec: Number(endSec.toFixed(3)),
        });
      }
      silenceStartSample = null;
    }
  }

  if (silenceStartSample !== null) {
    const startSec = silenceStartSample / sampleRate;
    const endSec = samples.length / sampleRate;
    if (endSec - startSec >= minSilenceDurSec - 1e-9) {
      intervals.push({
        startSec: Number(startSec.toFixed(3)),
        endSec: Number(endSec.toFixed(3)),
      });
    }
  }

  return intervals;
}

/**
 * AUD12: Parses FFmpeg `silencedetect` log lines into structured silence intervals.
 * Closes any trailing open `silence_start` at `totalDurationSec` if >= 0.15s remains.
 */
export function parseFFmpegSilenceDetectLogs(
  logs: string[],
  totalDurationSec?: number
): AudioSilenceInterval[] {
  if (!Array.isArray(logs) || logs.length === 0) {
    return [];
  }

  const intervals: AudioSilenceInterval[] = [];
  let openStart: number | null = null;

  for (const entry of logs) {
    if (typeof entry !== "string" || !entry) continue;
    const lines = entry.split(/\r?\n/);
    for (const line of lines) {
      const startMatch = line.match(/silence_start:\s*([\d.]+)/);
      if (startMatch) {
        const val = Number(startMatch[1]);
        if (Number.isFinite(val) && val >= 0) {
          openStart = val;
        }
      }
      const endMatch = line.match(/silence_end:\s*([\d.]+)/);
      if (endMatch && openStart !== null) {
        const endVal = Number(endMatch[1]);
        if (Number.isFinite(endVal) && endVal > openStart) {
          intervals.push({
            startSec: Number(openStart.toFixed(3)),
            endSec: Number(endVal.toFixed(3)),
          });
        }
        openStart = null;
      }
    }
  }

  if (
    openStart !== null &&
    typeof totalDurationSec === "number" &&
    Number.isFinite(totalDurationSec) &&
    totalDurationSec - openStart >= 0.15 - 1e-9
  ) {
    intervals.push({
      startSec: Number(openStart.toFixed(3)),
      endSec: Number(totalDurationSec.toFixed(3)),
    });
  }

  return intervals;
}

/**
 * AUD12: Intersects raw-source silence intervals with `[trimStartSec, trimStartSec + effectiveRawDurSec]`
 * and remaps surviving intervals (>= 0.15s raw overlap) into post-trim, post-speed scene output coordinates.
 */
export function remapSilenceIntervalsAfterTrim(
  intervals: AudioSilenceInterval[],
  params: {
    trimStartSec: number;
    effectiveRawDurSec: number;
    speedFactor?: number;
  }
): AudioSilenceInterval[] {
  if (!Array.isArray(intervals) || intervals.length === 0) {
    return [];
  }

  const trimStart =
    Number.isFinite(params.trimStartSec) && params.trimStartSec > 0
      ? params.trimStartSec
      : 0;
  const rawDur =
    Number.isFinite(params.effectiveRawDurSec) && params.effectiveRawDurSec > 0
      ? params.effectiveRawDurSec
      : 0;
  if (rawDur <= 0) {
    return [];
  }

  const trimEnd = trimStart + rawDur;
  const safeSpeed =
    typeof params.speedFactor === "number" &&
    Number.isFinite(params.speedFactor) &&
    params.speedFactor > 0
      ? params.speedFactor
      : 1;

  const mapped: AudioSilenceInterval[] = [];
  for (const iv of intervals) {
    if (
      !iv ||
      !Number.isFinite(iv.startSec) ||
      !Number.isFinite(iv.endSec) ||
      iv.endSec <= iv.startSec
    ) {
      continue;
    }
    const clampedS = Math.max(trimStart, iv.startSec);
    const clampedE = Math.min(trimEnd, iv.endSec);
    if (clampedE - clampedS >= 0.15 - 1e-9) {
      const outStart = Number(((clampedS - trimStart) / safeSpeed).toFixed(3));
      const outEnd = Number(((clampedE - trimStart) / safeSpeed).toFixed(3));
      if (outEnd > outStart) {
        mapped.push({ startSec: outStart, endSec: outEnd });
      }
    }
  }

  return mapped;
}

/**
 * AUD12: Fetches and decodes a media URL via Web Audio API to detect raw-source silence intervals.
 * Always closes the AudioContext in `finally` and returns `[]` safely on error.
 */
export async function detectSilenceIntervalsFromMediaUrl(
  mediaUrl: string,
  options?: {
    noiseDb?: number;
    peakNoiseDb?: number;
    rmsNoiseDb?: number;
    minSilenceDurSec?: number;
  }
): Promise<AudioSilenceInterval[]> {
  let ctx: AudioContext | null = null;
  try {
    if (!mediaUrl) return [];
    const res = await fetch(mediaUrl);
    if (!res.ok) return [];
    const buf = await res.arrayBuffer();
    ctx = getAudioContext();
    const audioBuf = await ctx.decodeAudioData(buf);
    const numCh = audioBuf.numberOfChannels;
    if (numCh <= 1) {
      return detectSilenceIntervalsFromPcm(
        audioBuf.getChannelData(0),
        audioBuf.sampleRate,
        options
      );
    }
    // Conservative multi-channel envelope: take per-sample max magnitude across all channels
    // so quiet speech/sound on any channel is never masked by averaging.
    const len = audioBuf.length;
    const merged = new Float32Array(len);
    for (let ch = 0; ch < numCh; ch++) {
      const data = audioBuf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const v = Math.abs(data[i]);
        if (v > merged[i]) merged[i] = v;
      }
    }
    return detectSilenceIntervalsFromPcm(merged, audioBuf.sampleRate, options);
  } catch {
    return [];
  } finally {
    if (ctx) {
      await ctx.close().catch(() => {});
    }
  }
}

