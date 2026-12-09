import type { BrollOverlayConfig } from "@/types/agent";

// ============================================================================
// P2.3 — CUT11: Full Beat Grid Analysis (20ms Energy Flux + Adaptive Peak)
//        CUT12: 0-Token Rule-Based B-roll / Insert Suggester
// ============================================================================

const MIN_BPM = 70;
const MAX_BPM = 170;
const HOP_DURATION_SEC = 0.02; // 20ms hop window
const ADAPTIVE_HALF_WINDOW_SEC = 0.4; // ±0.4s moving average window
const ADAPTIVE_THRESHOLD_MULT = 1.45;
const MIN_PEAK_SPACING_SEC = 0.25;

const MIN_BROLL_DURATION_SEC = 1.2;
const MAX_BROLL_DURATION_SEC = 2.5;
const BEAT_SNAP_TOLERANCE_SEC = 0.35;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  if (max < min) return min;
  return Math.min(max, Math.max(min, value));
}

function clampBpm(bpm: number): number {
  if (!Number.isFinite(bpm) || bpm <= 0) return 120;
  return Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(bpm)));
}

function foldBpmIntoRange(rawBpm: number): number {
  if (!Number.isFinite(rawBpm) || rawBpm <= 0) return 120;
  let folded = rawBpm;
  let guard = 0;
  while (folded < MIN_BPM && guard < 8) {
    folded *= 2;
    guard++;
  }
  while (folded > MAX_BPM && guard < 16) {
    folded /= 2;
    guard++;
  }
  return clampBpm(folded);
}

function computeMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

function getBrowserAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctx) return null;
  return new Ctx();
}

export interface BeatGridAnalysisResult {
  beatGridSec: number[];
  downbeatSec: number[];
  bpm: number;
  onsetCount: number;
}

/**
 * CUT11 — Pure DSP Beat Grid Analyzer working in both Browser (Web Audio PCM)
 * and Node.js QA tests (raw Float32Array).
 *
 * Pipeline:
 * 1. Frame energy over 20ms hop windows.
 * 2. Positive half-wave rectified energy flux: max(0, E[i] - E[i - 1]).
 * 3. Adaptive local threshold (moving average * 1.45 over ±0.4s window) with
 *    minimum peak spacing of 0.25s.
 * 4. Median inter-onset interval BPM estimation (or hintBpm refinement, clamped 70..170).
 * 5. Quantized beatGridSec[] (2 decimals, deduplicated) and downbeatSec[]
 *    (every 4th beat aligned to the strongest detected beat).
 */
export function computeBeatGridFromPcm(params: {
  samples: Float32Array;
  sampleRate: number;
  durationSec?: number;
  hintBpm?: number;
}): BeatGridAnalysisResult {
  const { samples, sampleRate, durationSec, hintBpm } = params;

  const validRate =
    Number.isFinite(sampleRate) && sampleRate > 0 ? sampleRate : 44100;
  const sampleDurationSec =
    samples && samples.length > 0 ? samples.length / validRate : 0;
  const effectiveDurationSec =
    typeof durationSec === "number" &&
    Number.isFinite(durationSec) &&
    durationSec > 0
      ? durationSec
      : sampleDurationSec;

  const hasValidHint =
    typeof hintBpm === "number" && Number.isFinite(hintBpm) && hintBpm > 0;
  const fallbackBpm = hasValidHint ? clampBpm(hintBpm) : 120;

  if (!samples || samples.length === 0 || effectiveDurationSec <= 0) {
    return {
      beatGridSec: [],
      downbeatSec: [],
      bpm: fallbackBpm,
      onsetCount: 0,
    };
  }

  const hopSamples = Math.max(1, Math.round(validRate * HOP_DURATION_SEC));
  const hopSec = hopSamples / validRate;
  const numFrames = Math.max(1, Math.floor(samples.length / hopSamples));

  // 1. Frame mean energy
  const energy = new Float64Array(numFrames);
  for (let f = 0; f < numFrames; f++) {
    const start = f * hopSamples;
    const end = Math.min(samples.length, start + hopSamples);
    let sumSq = 0;
    for (let i = start; i < end; i++) {
      const s = samples[i];
      sumSq += s * s;
    }
    energy[f] = sumSq / Math.max(1, end - start);
  }

  // 2. Positive half-wave rectified energy flux
  const flux = new Float64Array(numFrames);
  let maxFlux = 0;
  flux[0] = 0;
  for (let i = 1; i < numFrames; i++) {
    const diff = energy[i] - energy[i - 1];
    const positiveFlux = diff > 0 ? diff : 0;
    flux[i] = positiveFlux;
    if (positiveFlux > maxFlux) {
      maxFlux = positiveFlux;
    }
  }

  // 3. Adaptive threshold (moving average * 1.45 over ±0.4s) + peak picking
  const onsets: Array<{ timeSec: number; strength: number }> = [];
  if (maxFlux > 1e-10 && numFrames >= 2) {
    const prefix = new Float64Array(numFrames + 1);
    for (let i = 0; i < numFrames; i++) {
      prefix[i + 1] = prefix[i] + flux[i];
    }

    const halfWin = Math.max(1, Math.round(ADAPTIVE_HALF_WINDOW_SEC / hopSec));
    const minFluxFloor = maxFlux * 0.05;

    for (let i = 1; i < numFrames; i++) {
      const lo = Math.max(0, i - halfWin);
      const hi = Math.min(numFrames - 1, i + halfWin);
      const localMean = (prefix[hi + 1] - prefix[lo]) / (hi - lo + 1);
      const threshold = Math.max(
        minFluxFloor,
        localMean * ADAPTIVE_THRESHOLD_MULT
      );

      const cur = flux[i];
      const prev = flux[i - 1];
      const next = i + 1 < numFrames ? flux[i + 1] : 0;

      if (cur > threshold && cur >= prev && cur >= next) {
        const timeSec = i * hopSec;
        if (timeSec > effectiveDurationSec) break;

        const last = onsets[onsets.length - 1];
        if (last && timeSec - last.timeSec < MIN_PEAK_SPACING_SEC) {
          if (cur > last.strength) {
            onsets[onsets.length - 1] = { timeSec, strength: cur };
          }
        } else {
          onsets.push({ timeSec, strength: cur });
        }
      }
    }
  }

  // 4. Estimate BPM from median inter-onset interval (or refine hintBpm)
  let bpm = fallbackBpm;
  if (onsets.length >= 2) {
    const intervals: number[] = [];
    for (let k = 1; k < onsets.length; k++) {
      const dt = onsets[k].timeSec - onsets[k - 1].timeSec;
      if (dt > 0) intervals.push(dt);
    }

    const medIoi = computeMedian(intervals);
    if (medIoi > 0) {
      const rawBpm = 60 / medIoi;
      const foldedBpm = foldBpmIntoRange(rawBpm);

      if (hasValidHint) {
        const clampedHint = clampBpm(hintBpm);
        const candidates = [rawBpm * 0.5, rawBpm, rawBpm * 2, foldedBpm].filter(
          (val) => Number.isFinite(val) && val > 0
        );
        let bestCandidate = foldedBpm;
        let bestDist = Infinity;
        for (const cand of candidates) {
          const clampedCand = clampBpm(cand);
          const dist = Math.abs(clampedCand - clampedHint);
          if (dist < bestDist) {
            bestDist = dist;
            bestCandidate = clampedCand;
          }
        }

        if (bestDist / clampedHint <= 0.18) {
          bpm =
            bestDist <= 2
              ? bestCandidate
              : clampBpm(0.65 * bestCandidate + 0.35 * clampedHint);
        } else {
          bpm = onsets.length >= 4 ? foldedBpm : clampedHint;
        }
      } else {
        bpm = foldedBpm;
      }
    }
  }

  // 5. Build quantized beatGridSec[] and downbeatSec[]
  const beatPeriodSec = 60 / bpm;
  let strongestOnset = { timeSec: 0, strength: 0 };
  for (const onset of onsets) {
    if (onset.strength > strongestOnset.strength) {
      strongestOnset = onset;
    }
  }

  const anchorSec = strongestOnset.timeSec;
  const maxAllowedRounded = round2(effectiveDurationSec);
  const rawBeats: number[] = [];

  for (let k = 1; ; k++) {
    const t = anchorSec - k * beatPeriodSec;
    if (t < -0.005) break;
    rawBeats.push(Math.max(0, t));
  }
  rawBeats.reverse();

  for (let k = 0; ; k++) {
    const t = anchorSec + k * beatPeriodSec;
    if (t > effectiveDurationSec + 0.005) break;
    rawBeats.push(Math.min(effectiveDurationSec, Math.max(0, t)));
  }

  const dedupedSet = new Set<number>();
  for (const t of rawBeats) {
    const rounded = round2(t);
    if (rounded >= 0 && rounded <= maxAllowedRounded) {
      dedupedSet.add(rounded);
    }
  }

  const beatGridSec = Array.from(dedupedSet).sort((a, b) => a - b);

  // Downbeats: every 4th beat aligned to (or starting from) the strongest beat
  const downbeatSec: number[] = [];
  if (beatGridSec.length > 0) {
    const anchorRounded = round2(anchorSec);
    let strongestGridIdx = 0;
    let minDiff = Infinity;
    for (let i = 0; i < beatGridSec.length; i++) {
      const diff = Math.abs(beatGridSec[i] - anchorRounded);
      if (diff < minDiff) {
        minDiff = diff;
        strongestGridIdx = i;
      }
    }

    const startIdx = strongestGridIdx % 4;
    for (let i = startIdx; i < beatGridSec.length; i += 4) {
      downbeatSec.push(beatGridSec[i]);
    }
  }

  return {
    beatGridSec,
    downbeatSec,
    bpm,
    onsetCount: onsets.length,
  };
}

/**
 * CUT11 Browser Helper: fetches an audio/video URL, decodes PCM via Web Audio API,
 * and computes the full 20ms beat grid + downbeats. Safely returns null on failure.
 */
export async function analyzeFullBeatGridFromUrl(
  url: string,
  hintBpm?: number
): Promise<{
  beatGridSec: number[];
  downbeatSec: number[];
  bpm: number;
} | null> {
  if (!url || typeof window === "undefined") return null;

  let ctx: AudioContext | null = null;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const arrayBuffer = await res.arrayBuffer();

    ctx = getBrowserAudioContext();
    if (!ctx) return null;

    const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
    const channelData = audioBuffer.getChannelData(0);
    const { beatGridSec, downbeatSec, bpm } = computeBeatGridFromPcm({
      samples: channelData,
      sampleRate: audioBuffer.sampleRate,
      durationSec: audioBuffer.duration,
      hintBpm,
    });

    return { beatGridSec, downbeatSec, bpm };
  } catch {
    return null;
  } finally {
    if (ctx) {
      await ctx.close().catch(() => {});
    }
  }
}

// ============================================================================
// CUT12 — 0-Token Rule-Based B-roll / Insert Suggester
// ============================================================================

export interface SemanticBrollSceneMeta {
  sceneNumber: number;
  videoUrl: string;
  durationSec: number;
  speakingMode?: "veo_lip_sync" | "voiceover" | "silent_broll" | null;
  purpose?: string | null;
  shotType?: string | null;
  productFocus?: string | null;
  voiceText?: string | null;
  overlayText?: string | null;
}

export interface BrollSuggestionReason {
  id: string;
  reason: string;
  snappedToBeat: boolean;
}

export interface RuleBasedBrollResult {
  suggestions: BrollOverlayConfig[];
  reasons: BrollSuggestionReason[];
}

interface FashionKeywordCluster {
  label: string;
  patterns: string[];
}

const FASHION_KEYWORD_CLUSTERS: FashionKeywordCluster[] = [
  {
    label: "chất vải",
    patterns: [
      "vải",
      "chất liệu",
      "chất vải",
      "chất",
      "mềm",
      "mịn",
      "mát",
      "dày dặn",
      "lụa",
      "ren",
      "cotton",
      "denim",
      "jean",
      "kaki",
      "len",
      "texture",
      "fabric",
      "material",
    ],
  },
  {
    label: "form dáng",
    patterns: [
      "form",
      "dáng",
      "tôn dáng",
      "hack dáng",
      "ôm",
      "xòe",
      "eo",
      "suông",
      "rộng",
      "fit",
      "silhouette",
    ],
  },
  {
    label: "đường may",
    patterns: ["đường may", "đường chỉ", "tỉ mỉ", "chỉ may", "stitch", "seam"],
  },
  {
    label: "cổ áo",
    patterns: ["cổ áo", "cổ vuông", "cổ tim", "ve áo", "cổ", "collar", "neck"],
  },
  {
    label: "tay áo",
    patterns: ["tay áo", "bo tay", "tay", "sleeve", "cuff"],
  },
  {
    label: "khóa & cúc",
    patterns: ["khóa kéo", "khóa", "cúc", "nút", "zip", "zipper", "button"],
  },
  {
    label: "giày & đế",
    patterns: [
      "giày",
      "đế",
      "gót",
      "mũi giày",
      "quai",
      "lót",
      "êm chân",
      "shoe",
      "footwear",
      "sole",
      "heel",
      "strap",
    ],
  },
  {
    label: "phối đồ",
    patterns: ["phối", "mix", "match", "lên đồ", "set", "outfit"],
  },
  {
    label: "cận chi tiết",
    patterns: [
      "cận cảnh",
      "cận",
      "chi tiết",
      "close-up",
      "closeup",
      "close up",
      "detail",
      "macro",
    ],
  },
];

const DIRECT_FASHION_TOKENS = Array.from(
  new Set(FASHION_KEYWORD_CLUSTERS.flatMap((c) => c.patterns))
).sort((a, b) => b.length - a.length);

const DETAIL_SHOT_REGEX =
  /close[\s-]?up|closeup|detail|texture|macro|cận|chi tiết|chất liệu|product|insert/i;

interface TimelineSceneEntry {
  meta: SemanticBrollSceneMeta;
  startSec: number;
  endSec: number;
}

interface TimeInterval {
  start: number;
  end: number;
}

function isArollSpeakingCandidate(scene: SemanticBrollSceneMeta): boolean {
  const hasVoice = Boolean(scene.voiceText && scene.voiceText.trim().length > 0);
  return hasVoice || scene.speakingMode === "veo_lip_sync";
}

function isDetailBrollCandidate(scene: SemanticBrollSceneMeta): boolean {
  if (scene.speakingMode === "silent_broll") return true;
  const descriptor = [scene.shotType, scene.purpose, scene.productFocus]
    .filter(Boolean)
    .join(" ");
  return DETAIL_SHOT_REGEX.test(descriptor);
}

function analyzeFashionKeywordMatch(
  voiceText: string,
  candidateMetaText: string
): {
  score: number;
  matchedTerms: string[];
  earliestRatio: number | null;
} {
  const voiceLower = voiceText.toLowerCase();
  const candLower = candidateMetaText.toLowerCase();
  if (!voiceLower || !candLower) {
    return { score: 0, matchedTerms: [], earliestRatio: null };
  }

  let score = 0;
  const matchedSet = new Set<string>();
  let earliestIdx = Infinity;

  // Direct keyword overlap
  for (const token of DIRECT_FASHION_TOKENS) {
    const vIdx = voiceLower.indexOf(token);
    if (vIdx !== -1 && candLower.includes(token)) {
      matchedSet.add(token);
      score += 15;
      if (vIdx < earliestIdx) earliestIdx = vIdx;
    }
  }

  // Semantic cluster overlap (e.g., voiceText "vải" <-> shotType "texture")
  for (const cluster of FASHION_KEYWORD_CLUSTERS) {
    let voiceHitIdx = -1;
    for (const p of cluster.patterns) {
      const idx = voiceLower.indexOf(p);
      if (idx !== -1 && (voiceHitIdx === -1 || idx < voiceHitIdx)) {
        voiceHitIdx = idx;
      }
    }
    if (voiceHitIdx === -1) continue;

    const candHit = cluster.patterns.some((p) => candLower.includes(p));
    if (candHit) {
      if (!matchedSet.has(cluster.label)) {
        matchedSet.add(cluster.label);
        score += 10;
      }
      if (voiceHitIdx < earliestIdx) earliestIdx = voiceHitIdx;
    }
  }

  // Fallback: detect any fashion keyword in voiceText for anchor timing even if B-roll metadata is generic
  if (!Number.isFinite(earliestIdx)) {
    for (const token of DIRECT_FASHION_TOKENS) {
      const idx = voiceLower.indexOf(token);
      if (idx !== -1 && idx < earliestIdx) {
        earliestIdx = idx;
      }
    }
  }

  const earliestRatio =
    Number.isFinite(earliestIdx) && voiceLower.length > 0
      ? clamp(earliestIdx / voiceLower.length, 0.15, 0.75)
      : null;

  return {
    score,
    matchedTerms: Array.from(matchedSet),
    earliestRatio,
  };
}

function intervalsOverlap(a: TimeInterval, b: TimeInterval): boolean {
  return a.start < b.end - 1e-4 && b.start < a.end - 1e-4;
}

function hasAnyOverlap(
  candidate: TimeInterval,
  existing: TimeInterval[]
): boolean {
  return existing.some((item) => intervalsOverlap(candidate, item));
}

function snapWindowToBeatGrid(params: {
  rawStart: number;
  rawEnd: number;
  minAllowedStart: number;
  maxAllowedEnd: number;
  beatGridSec?: number[];
}): { startSec: number; endSec: number; snappedToBeat: boolean } {
  const { rawStart, rawEnd, minAllowedStart, maxAllowedEnd, beatGridSec } =
    params;

  const baseDuration = clamp(
    rawEnd - rawStart,
    MIN_BROLL_DURATION_SEC,
    MAX_BROLL_DURATION_SEC
  );
  const cleanStart = clamp(
    rawStart,
    minAllowedStart,
    Math.max(minAllowedStart, maxAllowedEnd - MIN_BROLL_DURATION_SEC)
  );
  const cleanEnd = clamp(
    cleanStart + baseDuration,
    cleanStart + MIN_BROLL_DURATION_SEC,
    maxAllowedEnd
  );

  if (!beatGridSec || beatGridSec.length === 0) {
    return {
      startSec: round2(cleanStart),
      endSec: round2(cleanEnd),
      snappedToBeat: false,
    };
  }

  const startBeats = beatGridSec.filter(
    (b) =>
      Number.isFinite(b) &&
      b >= minAllowedStart &&
      b <= maxAllowedEnd - MIN_BROLL_DURATION_SEC &&
      Math.abs(b - cleanStart) <= BEAT_SNAP_TOLERANCE_SEC
  );

  const endBeats = beatGridSec.filter(
    (b) =>
      Number.isFinite(b) &&
      b >= minAllowedStart + MIN_BROLL_DURATION_SEC &&
      b <= maxAllowedEnd &&
      Math.abs(b - cleanEnd) <= BEAT_SNAP_TOLERANCE_SEC
  );

  // 1. Prefer snapping BOTH start & end to beatGridSec within ±0.35s while keeping 1.2..2.5s duration
  let bestPair: { s: number; e: number; error: number } | null = null;
  for (const s of startBeats) {
    for (const e of endBeats) {
      const dur = round2(e - s);
      if (dur >= MIN_BROLL_DURATION_SEC && dur <= MAX_BROLL_DURATION_SEC) {
        const error = Math.abs(s - cleanStart) + Math.abs(e - cleanEnd);
        if (!bestPair || error < bestPair.error) {
          bestPair = { s, e, error };
        }
      }
    }
  }

  if (bestPair) {
    return {
      startSec: round2(bestPair.s),
      endSec: round2(bestPair.e),
      snappedToBeat: true,
    };
  }

  // 2. Fallback: snap start to nearest beat within ±0.35s and preserve valid duration
  if (startBeats.length > 0) {
    let bestStart = startBeats[0];
    let bestErr = Math.abs(bestStart - cleanStart);
    for (const s of startBeats) {
      const err = Math.abs(s - cleanStart);
      if (err < bestErr) {
        bestErr = err;
        bestStart = s;
      }
    }
    const pairedEnd = clamp(
      bestStart + baseDuration,
      bestStart + MIN_BROLL_DURATION_SEC,
      maxAllowedEnd
    );
    const dur = round2(pairedEnd - bestStart);
    if (dur >= MIN_BROLL_DURATION_SEC && dur <= MAX_BROLL_DURATION_SEC) {
      return {
        startSec: round2(bestStart),
        endSec: round2(pairedEnd),
        snappedToBeat: true,
      };
    }
  }

  // 3. Fallback: snap end to nearest beat within ±0.35s and preserve valid duration
  if (endBeats.length > 0) {
    let bestEnd = endBeats[0];
    let bestErr = Math.abs(bestEnd - cleanEnd);
    for (const e of endBeats) {
      const err = Math.abs(e - cleanEnd);
      if (err < bestErr) {
        bestErr = err;
        bestEnd = e;
      }
    }
    const pairedStart = clamp(
      bestEnd - baseDuration,
      minAllowedStart,
      bestEnd - MIN_BROLL_DURATION_SEC
    );
    const dur = round2(bestEnd - pairedStart);
    if (dur >= MIN_BROLL_DURATION_SEC && dur <= MAX_BROLL_DURATION_SEC) {
      return {
        startSec: round2(pairedStart),
        endSec: round2(bestEnd),
        snappedToBeat: true,
      };
    }
  }

  return {
    startSec: round2(cleanStart),
    endSec: round2(cleanEnd),
    snappedToBeat: false,
  };
}

/**
 * CUT12 — 0-Token Rule-Based B-roll / Insert Suggester.
 *
 * Matches speaking A-roll scenes with detail/texture/silent B-roll candidate scenes
 * via Vietnamese/English fashion keywords, places non-overlapping 1.2..2.5s B-roll
 * overlays within timeline bounds, and snaps start/end to beatGridSec (±0.35s)
 * when available.
 */
export function suggestRuleBasedBrollOverlays(params: {
  scenes: SemanticBrollSceneMeta[];
  beatGridSec?: number[];
  maxSuggestions?: number;
}): RuleBasedBrollResult {
  const { scenes, beatGridSec, maxSuggestions = 3 } = params;
  const limit = Math.max(0, Math.floor(maxSuggestions));

  if (!Array.isArray(scenes) || scenes.length < 2 || limit === 0) {
    return { suggestions: [], reasons: [] };
  }

  // Build sequential timeline entries
  const timeline: TimelineSceneEntry[] = [];
  let cursorSec = 0;
  for (const scene of scenes) {
    const dur =
      typeof scene.durationSec === "number" &&
      Number.isFinite(scene.durationSec) &&
      scene.durationSec > 0
        ? scene.durationSec
        : 0;
    if (dur <= 0) continue;
    timeline.push({
      meta: scene,
      startSec: cursorSec,
      endSec: cursorSec + dur,
    });
    cursorSec += dur;
  }

  const totalDurationSec = round2(cursorSec);
  if (timeline.length < 2 || totalDurationSec < MIN_BROLL_DURATION_SEC) {
    return { suggestions: [], reasons: [] };
  }

  const arollTargets = timeline.filter((entry) =>
    isArollSpeakingCandidate(entry.meta)
  );
  const brollPool = timeline.filter((entry) =>
    Boolean(entry.meta.videoUrl && entry.meta.videoUrl.trim().length > 0)
  );

  if (arollTargets.length === 0 || brollPool.length === 0) {
    return { suggestions: [], reasons: [] };
  }

  interface CandidatePairing {
    target: TimelineSceneEntry;
    candidate: TimelineSceneEntry;
    score: number;
    matchedTerms: string[];
    earliestRatio: number | null;
    isDetailShot: boolean;
    isSilentBroll: boolean;
  }

  const pairings: CandidatePairing[] = [];
  for (const target of arollTargets) {
    const voiceText = target.meta.voiceText ?? "";
    for (const candidate of brollPool) {
      if (candidate.meta.sceneNumber === target.meta.sceneNumber) continue;

      const candMetaText = [
        candidate.meta.productFocus,
        candidate.meta.purpose,
        candidate.meta.shotType,
      ]
        .filter(Boolean)
        .join(" ");

      const kwMatch = analyzeFashionKeywordMatch(voiceText, candMetaText);
      const isDetailShot = isDetailBrollCandidate(candidate.meta);
      const isSilentBroll = candidate.meta.speakingMode === "silent_broll";

      let score = kwMatch.score;
      if (isSilentBroll) score += 12;
      if (isDetailShot) score += 10;
      if (candidate.meta.durationSec >= MIN_BROLL_DURATION_SEC) score += 4;
      if (target.meta.durationSec >= 1.8) score += 3;

      pairings.push({
        target,
        candidate,
        score,
        matchedTerms: kwMatch.matchedTerms,
        earliestRatio: kwMatch.earliestRatio,
        isDetailShot,
        isSilentBroll,
      });
    }
  }

  if (pairings.length === 0) {
    return { suggestions: [], reasons: [] };
  }

  // Sort pairings descending by score, then ascending by timeline position for stability
  pairings.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.target.startSec - b.target.startSec;
  });

  const placedIntervals: TimeInterval[] = [];
  const usedTargetScenes = new Set<number>();
  const usedBrollUsageCount = new Map<number, number>();

  const pendingItems: Array<{
    overlay: BrollOverlayConfig;
    reasonEntry: BrollSuggestionReason;
  }> = [];

  // Greedy selection prioritizing unused target A-roll scenes and diverse B-roll scenes
  const maxPasses = 2;
  for (let pass = 0; pass < maxPasses && pendingItems.length < limit; pass++) {
    // Re-rank dynamically so unused B-roll sources are strongly preferred
    const ranked = [...pairings].sort((a, b) => {
      const penaltyA =
        (usedBrollUsageCount.get(a.candidate.meta.sceneNumber) ?? 0) * 18;
      const penaltyB =
        (usedBrollUsageCount.get(b.candidate.meta.sceneNumber) ?? 0) * 18;
      const effA = a.score - penaltyA;
      const effB = b.score - penaltyB;
      if (effB !== effA) return effB - effA;
      return a.target.startSec - b.target.startSec;
    });

    for (const pair of ranked) {
      if (pendingItems.length >= limit) break;
      const targetNum = pair.target.meta.sceneNumber;
      const candNum = pair.candidate.meta.sceneNumber;

      // Pass 0: max 1 B-roll per A-roll scene & avoid reusing same B-roll clip
      if (pass === 0) {
        if (usedTargetScenes.has(targetNum)) continue;
        if ((usedBrollUsageCount.get(candNum) ?? 0) > 0) continue;
      } else {
        // Pass 1 fallback: allow reusing a B-roll scene on remaining unused A-roll scenes
        if (usedTargetScenes.has(targetNum)) continue;
      }

      const targetDur = pair.target.endSec - pair.target.startSec;
      const desiredDur = clamp(
        Math.min(
          MAX_BROLL_DURATION_SEC,
          Math.max(MIN_BROLL_DURATION_SEC, targetDur * 0.55)
        ),
        MIN_BROLL_DURATION_SEC,
        MAX_BROLL_DURATION_SEC
      );

      // Keep at least 0.35s intro on lip-sync scenes when room allows
      const introBuffer =
        pair.target.meta.speakingMode === "veo_lip_sync" && targetDur >= 2.0
          ? 0.35
          : 0.15;
      const minAllowedStart = pair.target.startSec;
      const maxAllowedEnd = Math.min(
        totalDurationSec,
        Math.max(
          pair.target.endSec,
          pair.target.startSec + MIN_BROLL_DURATION_SEC
        )
      );

      if (maxAllowedEnd - minAllowedStart < MIN_BROLL_DURATION_SEC) continue;

      const anchorRatio = pair.earliestRatio ?? 0.45;
      const rawStart = clamp(
        pair.target.startSec +
          Math.max(introBuffer, targetDur * anchorRatio - desiredDur * 0.35),
        minAllowedStart,
        Math.max(minAllowedStart, maxAllowedEnd - desiredDur)
      );
      const rawEnd = Math.min(maxAllowedEnd, rawStart + desiredDur);

      const snapped = snapWindowToBeatGrid({
        rawStart,
        rawEnd,
        minAllowedStart,
        maxAllowedEnd,
        beatGridSec,
      });

      const windowInterval: TimeInterval = {
        start: snapped.startSec,
        end: snapped.endSec,
      };
      const finalDuration = round2(windowInterval.end - windowInterval.start);

      if (
        finalDuration < MIN_BROLL_DURATION_SEC ||
        finalDuration > MAX_BROLL_DURATION_SEC ||
        windowInterval.start < 0 ||
        windowInterval.end > totalDurationSec ||
        hasAnyOverlap(windowInterval, placedIntervals)
      ) {
        continue;
      }

      const id = `broll-p23-s${targetNum}-c${candNum}-${pendingItems.length + 1}`;
      const shotBadge =
        pair.candidate.meta.shotType?.trim() ||
        pair.candidate.meta.productFocus?.trim() ||
        (pair.isSilentBroll ? "B-roll cận cảnh" : "B-roll sản phẩm");

      const reasonParts: string[] = [
        `Chèn cảnh ${candNum} (${shotBadge}) phủ lên lời thoại cảnh ${targetNum}`,
      ];
      if (pair.matchedTerms.length > 0) {
        reasonParts.push(`khớp từ khóa: ${pair.matchedTerms.slice(0, 3).join(", ")}`);
      } else if (pair.isDetailShot || pair.isSilentBroll) {
        reasonParts.push("ưu tiên góc cận/không thoại để minh họa trực quan");
      }
      if (snapped.snappedToBeat) {
        reasonParts.push("khớp nhịp beat grid");
      }

      // Offset sourceStartSec slightly when reusing a long B-roll clip in pass 1
      const reuseCount = usedBrollUsageCount.get(candNum) ?? 0;
      const sourceStartSec =
        reuseCount > 0 &&
        pair.candidate.meta.durationSec >= finalDuration + 0.6
          ? round2(
              Math.min(
                0.6 * reuseCount,
                pair.candidate.meta.durationSec - finalDuration
              )
            )
          : 0;

      placedIntervals.push(windowInterval);
      usedTargetScenes.add(targetNum);
      usedBrollUsageCount.set(candNum, reuseCount + 1);

      pendingItems.push({
        overlay: {
          id,
          enabled: true,
          sourceUrl: pair.candidate.meta.videoUrl,
          sourceLabel: `Cảnh ${candNum} · ${shotBadge}`,
          startProjectSec: snapped.startSec,
          endProjectSec: snapped.endSec,
          sourceStartSec,
        },
        reasonEntry: {
          id,
          reason: reasonParts.join(" — "),
          snappedToBeat: snapped.snappedToBeat,
        },
      });
    }
  }

  // Sort final suggestions chronologically
  pendingItems.sort(
    (a, b) => a.overlay.startProjectSec - b.overlay.startProjectSec
  );

  return {
    suggestions: pendingItems.map((item) => item.overlay),
    reasons: pendingItems.map((item) => item.reasonEntry),
  };
}
