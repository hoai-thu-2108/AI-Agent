import type {
  DuplicateFootagePair,
  FinalEditMappedMotionFinding,
  FinalEditQaReport,
  SceneMotionQaReport,
} from "@/types/agent";
import {
  mapSourceIntervalToFinal,
  type ProjectTimelineMap,
} from "./timeline-mapper";
import { isMotionQaStale } from "@/lib/ai/video-motion-qa-shared";

export interface TimelineSceneQaMetadata {
  sceneNumber: number;
  clipId?: string | null;
  videoUrl?: string | null;
  intentionalRepeat?: boolean;
  motionQa?: SceneMotionQaReport | null;
}

export interface TimelineDuplicateDetectOptions {
  montageEnabled?: boolean;
  /** Minimum overlapping source duration (sec) to flag duplicate usage (default 0.4s) */
  minOverlapSec?: number;
  /** Minimum overlap ratio vs shorter kept segment (default 0.25) */
  minOverlapRatio?: number;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export function normalizeClipId(raw?: string | null): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const u = new URL(trimmed);
    return `${u.origin}${u.pathname}`.replace(/\/+$/, "");
  } catch {
    return trimmed.split("?")[0].split("#")[0].replace(/\/+$/, "") || null;
  }
}

/**
 * P2.3: Metadata-first duplicate footage detection on project timelines.
 *
 * Rules from Human Realism V4 Plan:
 * 1. Prioritize clipId / normalized videoUrl + trimmed source interval overlap.
 * 2. Mark `intentional: true` ONLY when explicitly configured (`loopEnding`, `boomerang`,
 *    `intentionalRepeat`, or explicit `montageEnabled`). NEVER guess intentionality
 *    merely because a repeated clip happens to sit near the end of the timeline.
 * 3. Read-only: never deletes or mutates timeline segments.
 */
export function detectTimelineDuplicateFootage(
  timeline: ProjectTimelineMap,
  scenesMeta: TimelineSceneQaMetadata[],
  options?: TimelineDuplicateDetectOptions
): DuplicateFootagePair[] {
  const minOverlapSec = options?.minOverlapSec ?? 0.4;
  const minOverlapRatio = options?.minOverlapRatio ?? 0.25;
  const montageEnabled = Boolean(options?.montageEnabled);

  const metaByScene = new Map<number, TimelineSceneQaMetadata>();
  for (const m of scenesMeta) {
    metaByScene.set(m.sceneNumber, m);
  }

  const pairs: DuplicateFootagePair[] = [];

  // 1. Cross-scene clipId + trimmed source interval overlap
  for (let i = 0; i < timeline.scenes.length; i++) {
    const a = timeline.scenes[i];
    const metaA = metaByScene.get(a.sceneNumber);
    const clipA = normalizeClipId(a.sourceClipId ?? metaA?.clipId ?? metaA?.videoUrl);
    if (!clipA) continue;

    for (let j = i + 1; j < timeline.scenes.length; j++) {
      const b = timeline.scenes[j];
      const metaB = metaByScene.get(b.sceneNumber);
      const clipB = normalizeClipId(b.sourceClipId ?? metaB?.clipId ?? metaB?.videoUrl);
      if (!clipB || clipA !== clipB) continue;

      const overlapStart = Math.max(a.sourceStartSec, b.sourceStartSec);
      const overlapEnd = Math.min(a.sourceEndSec, b.sourceEndSec);
      const overlapDur = overlapEnd - overlapStart;
      const lenA = Math.max(0.05, a.sourceEndSec - a.sourceStartSec);
      const lenB = Math.max(0.05, b.sourceEndSec - b.sourceStartSec);
      const minLen = Math.min(lenA, lenB);

      if (overlapDur < minOverlapSec && overlapDur / minLen < minOverlapRatio) {
        continue;
      }

      const explicitIntentional = Boolean(
        metaA?.intentionalRepeat || metaB?.intentionalRepeat || montageEnabled
      );
      const intentionalReasonVi = metaA?.intentionalRepeat || metaB?.intentionalRepeat
        ? "Đã bật cờ lặp chủ đích (intentionalRepeat)"
        : montageEnabled
        ? "Đang bật chế độ Montage lặp nhịp chủ đích"
        : null;

      pairs.push({
        id: `meta-sc${a.sceneNumber}-sc${b.sceneNumber}-${round2(overlapStart)}-${round2(overlapEnd)}`,
        source: "timeline_metadata",
        rangeA: {
          startSec: round2(a.projectStartSec),
          endSec: round2(a.projectEndSec),
          sceneNumber: a.sceneNumber,
          clipId: clipA,
        },
        rangeB: {
          startSec: round2(b.projectStartSec),
          endSec: round2(b.projectEndSec),
          sceneNumber: b.sceneNumber,
          clipId: clipB,
        },
        sourceOverlapSec: {
          startSec: round2(overlapStart),
          endSec: round2(overlapEnd),
          overlapDurationSec: round2(overlapDur),
        },
        similarityScore: 1,
        intentional: explicitIntentional,
        intentionalReasonVi,
        mappedToSource: true,
        severity: explicitIntentional ? "info" : "warning",
        reasonVi: explicitIntentional
          ? `SC-0${a.sceneNumber} và SC-0${b.sceneNumber} dùng chung đoạn nguồn ${round2(overlapStart)}–${round2(overlapEnd)}s (${intentionalReasonVi}).`
          : `SC-0${a.sceneNumber} (${round2(a.projectStartSec)}–${round2(a.projectEndSec)}s) và SC-0${b.sceneNumber} (${round2(b.projectStartSec)}–${round2(b.projectEndSec)}s) dùng trùng ${round2(overlapDur)}s từ cùng clip nguồn (${round2(overlapStart)}–${round2(overlapEnd)}s).`,
      });
    }
  }

  // 2. Explicit Boomerang (intentional info-only)
  for (const sc of timeline.scenes) {
    if (sc.isBoomerang && sc.sceneOutputDurSec >= 0.8) {
      const mid = sc.projectStartSec + sc.sceneOutputDurSec / 2;
      pairs.push({
        id: `boomerang-sc${sc.sceneNumber}`,
        source: "timeline_metadata",
        rangeA: {
          startSec: round2(sc.projectStartSec),
          endSec: round2(mid),
          sceneNumber: sc.sceneNumber,
          clipId: normalizeClipId(sc.sourceClipId) ?? undefined,
        },
        rangeB: {
          startSec: round2(mid),
          endSec: round2(sc.projectEndSec),
          sceneNumber: sc.sceneNumber,
          clipId: normalizeClipId(sc.sourceClipId) ?? undefined,
        },
        sourceOverlapSec: {
          startSec: round2(sc.sourceStartSec),
          endSec: round2(sc.sourceEndSec),
          overlapDurationSec: round2(sc.sourceEndSec - sc.sourceStartSec),
        },
        similarityScore: 1,
        intentional: true,
        intentionalReasonVi: "Hiệu ứng Boomerang (xuôi + đảo ngược) chủ đích",
        mappedToSource: true,
        severity: "info",
        reasonVi: `SC-0${sc.sceneNumber} đang bật Boomerang (lặp xuôi–ngược chủ đích).`,
      });
    }
  }

  // 3. Explicit Loop Ending (CUT10 — intentional info-only)
  if (timeline.loopCount >= 2 && timeline.preLoopDurationSec > 0) {
    const loopStep = Math.max(0.1, timeline.preLoopDurationSec - timeline.loopSeamCrossfadeSec);
    pairs.push({
      id: `loop-ending-x${timeline.loopCount}`,
      source: "timeline_metadata",
      rangeA: {
        startSec: 0,
        endSec: round2(timeline.preLoopDurationSec),
      },
      rangeB: {
        startSec: round2(loopStep),
        endSec: round2(Math.min(timeline.totalProjectDurationSec, loopStep + timeline.preLoopDurationSec)),
      },
      sourceOverlapSec: null,
      similarityScore: 1,
      intentional: true,
      intentionalReasonVi: `Bật Loop Ending ×${timeline.loopCount} (CUT10) chủ đích`,
      mappedToSource: true,
      severity: "info",
      reasonVi: `Bản dựng đang bật Loop Ending ×${timeline.loopCount} chủ đích (chu kỳ 1: 0–${round2(timeline.preLoopDurationSec)}s, chu kỳ 2 từ ${round2(loopStep)}s).`,
    });
  }

  return pairs;
}

/**
 * P2.3: Builds a read-only Final Edit QA report combining:
 * - P2.1 Motion QA findings mapped into final edit timestamps via P2.2 timeline mapper
 * - Metadata-first duplicate footage detection
 * - FFmpeg compiler warnings
 */
export function buildFinalEditQaReport(params: {
  timeline: ProjectTimelineMap;
  scenesMeta: TimelineSceneQaMetadata[];
  montageEnabled?: boolean;
  compilerWarnings?: string[];
}): FinalEditQaReport {
  const { timeline, scenesMeta, montageEnabled, compilerWarnings = [] } = params;

  const mappedFindings: FinalEditMappedMotionFinding[] = [];
  let activeErrorCount = 0;
  let activeWarningCount = 0;
  let trimmedOutFindingCount = 0;

  for (const meta of scenesMeta) {
    const qa = meta.motionQa;
    if (!qa || qa.status === "unavailable" || qa.status === "stale") continue;
    if (isMotionQaStale(qa, meta.videoUrl ?? meta.clipId ?? null).clipStale) continue;

    for (const f of qa.findings ?? []) {
      const startSec = typeof f.startSec === "number" ? f.startSec : 0;
      const endSec =
        typeof f.endSec === "number" && f.endSec >= startSec ? f.endSec : startSec + 0.5;
      const occurrences = mapSourceIntervalToFinal(timeline, meta.sceneNumber, startSec, endSec);
      if (occurrences.length === 0) continue;

      const trimmedOut = occurrences.every((o) => o.trimmedOut);
      if (trimmedOut) {
        trimmedOutFindingCount += 1;
      } else if (f.severity === "error") {
        activeErrorCount += 1;
      } else if (f.severity === "warning") {
        activeWarningCount += 1;
      }

      mappedFindings.push({
        sceneNumber: meta.sceneNumber,
        code: f.code,
        severity: f.severity,
        labelVi: f.suggestionVi || f.evidence || f.code,
        sourceStartSec: round2(startSec),
        sourceEndSec: round2(endSec),
        finalOccurrences: occurrences,
        trimmedOut,
        timestampEstimated: Boolean(qa.timestampEstimated),
      });
    }
  }

  const duplicatePairs = detectTimelineDuplicateFootage(timeline, scenesMeta, {
    montageEnabled,
  });
  const unintentionalDuplicateCount = duplicatePairs.filter((p) => !p.intentional).length;

  const estimatedSceneNumbers = timeline.scenes
    .filter((sc) => sc.durationEstimated)
    .map((sc) => sc.sceneNumber);
  const timestampsEstimated =
    estimatedSceneNumbers.length > 0 ||
    mappedFindings.some((mf) => mf.timestampEstimated);

  return {
    totalFinalDurationSec: round2(timeline.totalProjectDurationSec),
    preLoopDurationSec: round2(timeline.preLoopDurationSec),
    loopCount: timeline.loopCount,
    mappedFindings,
    activeErrorCount,
    activeWarningCount,
    trimmedOutFindingCount,
    duplicatePairs,
    unintentionalDuplicateCount,
    compilerWarnings: [...timeline.warnings, ...compilerWarnings],
    timestampsEstimated,
    estimatedSceneNumbers,
    xfadeGuarded1080p: Boolean(timeline.xfadeGuarded1080p),
    readOnlyRecommendation: true,
  };
}

// ---------------------------------------------------------------------------
// P2.3 Local Visual Duplicate Detector (Tab 4.3 Pre-edited Videos · 0 tokens)
// ---------------------------------------------------------------------------

export interface VisualFrameSample {
  timeSec: number;
  /** Mean grayscale luma 0..255 */
  meanLuma: number;
  /** Normalized full-frame visual descriptor (e.g. 64 values in [0,1]) */
  fullDesc: number[];
  /** Normalized center-subject-weighted visual descriptor (e.g. 64 values in [0,1]) */
  centerDesc: number[];
  /** Normalized frame-to-frame center motion energy [0..1] */
  motionEnergy: number;
}

export interface LocalVisualDuplicateOptions {
  fps?: number;
  /** Minimum duplicate segment duration in seconds (default 1.0s) */
  minWindowSec?: number;
  /** Minimum time gap between start of A and start of B, and gap between endA and startB to ignore short transitions (default 0.6s) */
  minGapSec?: number;
  /** Combined similarity threshold (default 0.90) */
  similarityThreshold?: number;
  /** Center-subject similarity floor to reject static-room-only false positives (default 0.88) */
  minCenterSimilarity?: number;
  /** Speed ratios tested for mild speed variations (default [0.85, 1.0, 1.15]) */
  speedRatios?: number[];
}

export interface LocalVisualDuplicateResult {
  duplicatePairs: DuplicateFootagePair[];
  ignoredFlashFrames: number;
  ignoredFadeFrames: number;
}

function l1Similarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let diffSum = 0;
  for (let i = 0; i < len; i++) {
    diffSum += Math.abs(a[i] - b[i]);
  }
  return Math.max(0, 1 - diffSum / len);
}

/**
 * Computes frame-to-frame temporal delta vector for a window so two scenes on
 * the same static room background with different subject motion do not falsely match.
 */
function computeWindowMotionSignature(samples: VisualFrameSample[], indices: number[]): number[] {
  const sig: number[] = [];
  for (let k = 1; k < indices.length; k++) {
    const prev = samples[indices[k - 1]];
    const curr = samples[indices[k]];
    const len = Math.min(prev.centerDesc.length, curr.centerDesc.length);
    let delta = 0;
    for (let d = 0; d < len; d++) {
      delta += Math.abs(curr.centerDesc[d] - prev.centerDesc[d]);
    }
    sig.push(len > 0 ? delta / len : 0);
  }
  return sig;
}

/**
 * Pure 0-token visual duplicate detector over 4-fps frame descriptors.
 * - Ignores flash frames (`meanLuma > 235`) and fade-to-black/white (`meanLuma < 18` or `> 240`).
 * - Weights center subject (70%) + full frame (30%).
 * - Supports mild speed ratios (0.85x / 1.0x / 1.15x).
 * - Rejects short transition overlaps (`gap <= 0.5s`) and same-background-different-motion scenes.
 * - Returns timestamps strictly in the viewed file's local clock (`mappedToSource: false`).
 */
export function detectDuplicateSegmentsFromSamples(
  samples: VisualFrameSample[],
  options?: LocalVisualDuplicateOptions
): LocalVisualDuplicateResult {
  const fps = Math.max(1, options?.fps ?? 4);
  const minWindowSec = Math.max(0.8, options?.minWindowSec ?? 1.0);
  const minGapSec = Math.max(0.55, options?.minGapSec ?? 0.6);
  const similarityThreshold = options?.similarityThreshold ?? 0.90;
  const minCenterSimilarity = options?.minCenterSimilarity ?? 0.88;
  const speedRatios = options?.speedRatios ?? [0.85, 1.0, 1.15];

  let ignoredFlashFrames = 0;
  let ignoredFadeFrames = 0;
  const validMask: boolean[] = samples.map((s) => {
    if (s.meanLuma > 235) {
      ignoredFlashFrames += 1;
      return false;
    }
    if (s.meanLuma < 18) {
      ignoredFadeFrames += 1;
      return false;
    }
    return true;
  });

  const windowFrames = Math.max(4, Math.round(minWindowSec * fps));
  if (samples.length < windowFrames * 2) {
    return { duplicatePairs: [], ignoredFlashFrames, ignoredFadeFrames };
  }

  interface RawMatch {
    startA: number;
    endA: number;
    startB: number;
    endB: number;
    score: number;
  }

  const rawMatches: RawMatch[] = [];

  for (let i = 0; i <= samples.length - windowFrames; i++) {
    // Require at least 75% valid (non-flash/non-fade) frames in window A
    let validA = 0;
    for (let k = 0; k < windowFrames; k++) {
      if (validMask[i + k]) validA += 1;
    }
    if (validA < Math.ceil(windowFrames * 0.75)) continue;

    const startTimeA = samples[i].timeSec;
    const endTimeA = samples[i + windowFrames - 1].timeSec + 1 / fps;

    for (const ratio of speedRatios) {
      const spanB = Math.max(windowFrames - 1, Math.round((windowFrames - 1) * ratio));
      for (let j = i + windowFrames; j + spanB < samples.length; j++) {
        const startTimeB = samples[j].timeSec;
        if (startTimeB - endTimeA < minGapSec) continue;

        let sumCombined = 0;
        let sumCenter = 0;
        let compared = 0;
        const idxA: number[] = [];
        const idxB: number[] = [];

        for (let k = 0; k < windowFrames; k++) {
          const aIdx = i + k;
          const bIdx = Math.min(
            samples.length - 1,
            j + Math.round((k / Math.max(1, windowFrames - 1)) * spanB)
          );
          if (!validMask[aIdx] || !validMask[bIdx]) continue;
          const cSim = l1Similarity(samples[aIdx].centerDesc, samples[bIdx].centerDesc);
          const fSim = l1Similarity(samples[aIdx].fullDesc, samples[bIdx].fullDesc);
          sumCenter += cSim;
          sumCombined += 0.7 * cSim + 0.3 * fSim;
          compared += 1;
          idxA.push(aIdx);
          idxB.push(bIdx);
        }

        if (compared < Math.ceil(windowFrames * 0.75)) continue;
        const avgCenter = sumCenter / compared;
        const avgCombined = sumCombined / compared;
        if (avgCenter < minCenterSimilarity || avgCombined < similarityThreshold) continue;

        // Motion-profile consistency check: reject static-background scenes with divergent subject motion
        const motA = computeWindowMotionSignature(samples, idxA);
        const motB = computeWindowMotionSignature(samples, idxB);
        const avgMotA = motA.length ? motA.reduce((s, v) => s + v, 0) / motA.length : 0;
        const avgMotB = motB.length ? motB.reduce((s, v) => s + v, 0) / motB.length : 0;
        if (Math.max(avgMotA, avgMotB) > 0.035) {
          const motDiff = Math.abs(avgMotA - avgMotB) / Math.max(avgMotA, avgMotB, 0.001);
          if (motDiff > 0.55) continue;
        }

        const endTimeB = samples[j + spanB].timeSec + 1 / fps;
        rawMatches.push({
          startA: startTimeA,
          endA: endTimeA,
          startB: startTimeB,
          endB: endTimeB,
          score: avgCombined,
        });
      }
    }
  }

  // Merge contiguous/overlapping candidate matches into clean segments
  rawMatches.sort((a, b) => a.startA - b.startA || a.startB - b.startB);
  const merged: RawMatch[] = [];
  for (const m of rawMatches) {
    const prev = merged.find(
      (p) =>
        m.startA <= p.endA + 0.35 &&
        m.endA >= p.startA - 0.35 &&
        m.startB <= p.endB + 0.35 &&
        m.endB >= p.startB - 0.35
    );
    if (prev) {
      prev.startA = Math.min(prev.startA, m.startA);
      prev.endA = Math.max(prev.endA, m.endA);
      prev.startB = Math.min(prev.startB, m.startB);
      prev.endB = Math.max(prev.endB, m.endB);
      prev.score = Math.max(prev.score, m.score);
    } else {
      merged.push({ ...m });
    }
  }

  // Filter final merged pairs to ensure >= minWindowSec and non-overlapping with >= minGapSec
  const duplicatePairs: DuplicateFootagePair[] = merged
    .filter(
      (m) =>
        m.endA - m.startA >= minWindowSec - 0.05 &&
        m.endB - m.startB >= minWindowSec - 0.05 &&
        m.startB - m.endA >= minGapSec - 0.05
    )
    .slice(0, 12)
    .map((m, idx) => ({
      id: `local-dup-${idx + 1}-${round2(m.startA)}-${round2(m.startB)}`,
      source: "local_visual_scan",
      rangeA: { startSec: round2(m.startA), endSec: round2(m.endA) },
      rangeB: { startSec: round2(m.startB), endSec: round2(m.endB) },
      sourceOverlapSec: null,
      similarityScore: round2(m.score),
      intentional: false,
      intentionalReasonVi: null,
      mappedToSource: false,
      severity: "warning",
      reasonVi: `Nghi lặp hình giữa ${round2(m.startA)}–${round2(m.endA)}s và ${round2(m.startB)}–${round2(m.endB)}s (độ tương đồng ${Math.round(m.score * 100)}%, mốc theo file đang xem — chưa có mapping về clip nguồn).`,
    }));

  return {
    duplicatePairs,
    ignoredFlashFrames,
    ignoredFadeFrames,
  };
}
