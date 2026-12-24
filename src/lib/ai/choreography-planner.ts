import {
  getDanceSegmentAt,
  sliceDanceSegments,
  type DanceAudioBeatMap,
  type DanceSegment,
  type DanceTrendSource,
} from "./skills/tiktok-dance-source-data";
import type { TikTokTrendPresetId } from "@/types/agent";

// ============================================================================
// Phase 2A.1 — Refined Deterministic Dynamic Choreography Planner (0 LLM Tokens)
// 3-Tier Data Model: DanceCampaignPlan -> DanceLookPlan -> DanceRenderClip
// Features:
//  1. Point-in-time PoseAnchor semantics (staticPose / incoming / outgoing / confidence)
//  2. Shared Transition Pose Anchors (look[i].endPoseAnchorId === look[i+1].startPoseAnchorId)
//  3. Explicit Partial Segment Slicing + micro-sliver transition_context + [start, end) beats
//  4. Render-Aware Dynamic Programming (balances motion safety, beats & render clip cost)
//  5. Configurable Look Duration Balancing soft penalties
//  6. Explicit 4-window Render Surplus & Padding Policy (natural_ending_hold when past source end)
// ============================================================================

export type PoseAnchorSource =
  | "verified_segment_boundary"
  | "requires_frame_extraction";

export interface PoseMotionContext {
  segmentId: string;
  summary: string;
}

/** Prepared skeleton/landmark payload for Phase 2B (not computed in Phase 2A.1) */
export interface ExtractedPoseSkeleton {
  body?: {
    torsoRotation?: number;
    torsoLean?: number;
    headTilt?: number;
    hipDirection: string;
    weightDistribution: string;
  };
  leftArm?: { shoulder: string; elbow: string; wrist: string; fingers: string };
  rightArm?: { shoulder: string; elbow: string; wrist: string; fingers: string };
  legs?: {
    leftFoot: string;
    rightFoot: string;
    supportingLeg: string;
    kneeState: string;
  };
  framing?: {
    centerX: number;
    subjectHeightRatio: number;
    cameraAngle: string;
  };
  referenceFramePath?: string;
}

/**
 * Point-in-time PoseAnchor representing body state at ONE exact timestamp `timestampSec`.
 * Shared across adjacent looks/clips via `anchorId` (never duplicated per side of a cut).
 */
export interface PoseAnchor {
  anchorId: string;
  timestampSec: number;
  /** Static pose at this exact timestamp (null if mid-segment and not yet frame-extracted) */
  staticPose: string | null;
  incomingMotion: PoseMotionContext | null;
  outgoingMotion: PoseMotionContext | null;
  poseSource: PoseAnchorSource;
  confidence: number;
  requiresPoseExtraction: boolean;
  /** Optional Phase 2B hydrated skeleton/landmark anchor */
  extractedSkeleton?: ExtractedPoseSkeleton;
}

export interface PlannedChoreographySlice {
  segmentId: string;
  originalStartSec: number;
  originalEndSec: number;
  effectiveStartSec: number;
  effectiveEndSec: number;
  localStartSec: number;
  localEndSec: number;
  isPartialStart: boolean;
  isPartialEnd: boolean;
  /**
   * "transition_context" when intersection duration is tiny (< microSliverThresholdSec),
   * preserving 100% source duration without re-triggering the prior look's choreography.
   */
  role: "active_choreography" | "transition_context";
  segment: DanceSegment;
}

export interface TimeWindow {
  startSec: number;
  endSec: number;
  durationSec: number;
}

export type RenderPaddingPolicy =
  | "none"
  | "source_overlap_within_bounds"
  | "natural_ending_hold";

export interface PaddingWindow extends TimeWindow {
  policy: RenderPaddingPolicy;
  reason: string;
}

export interface MotionOverlapConfig {
  /** Prepared for Phase 2B/2E; defaults to false in Phase 2A.1 */
  enabled: boolean;
  overlapBeforeSec: number;
  overlapAfterSec: number;
}

export interface LookDurationBalancingConfig {
  /** Soft penalty threshold for very short looks (default 1.2s) */
  minComfortableLookSec: number;
  /** Soft penalty threshold below ratio of average look duration (default 0.6) */
  minRatioOfAvg: number;
  /** Soft penalty threshold above ratio of average look duration (default 1.6) */
  maxRatioOfAvg: number;
  /** Threshold below which a partial segment intersection is treated as transition_context (default 0.05s) */
  microSliverThresholdSec: number;
}

export interface DanceOutfitRef {
  outfitId: string;
  label?: string;
}

export type PlanWarningCode =
  | "RAPID_OUTFIT_CHANGE"
  | "MULTI_CLIP_LOOK_SPLIT"
  | "CUT_INSIDE_SIGNATURE_MOVE"
  | "HIGH_SURPLUS_RENDER_RATIO"
  | "EXTREME_LOOK_IMBALANCE"
  | "RENDER_PADDING_PAST_SOURCE_END"
  | "DOWNBEAT_HEURISTIC_CONFIDENCE";

export interface PlanWarning {
  code: PlanWarningCode;
  severity: "info" | "warning";
  lookIndex?: number;
  timestampSec?: number;
  segmentId?: string;
  messageVi: string;
  suggestedActionVi: string;
}

export interface DanceRenderClip {
  clipId: string;
  lookId: string;
  clipIndexInLook: number;
  outfitId: string;

  /** Display window on master source timeline (strictly contiguous, zero overlap) */
  sourceStartSec: number;
  sourceEndSec: number;
  usedDurationSec: number;

  /** Render window requested from model */
  renderStartSec: number;
  renderEndSec: number;
  renderDurationSec: number;

  /** Trim points in local clip time [0, renderDurationSec] to recover exact display window */
  trimInSec: number;
  trimOutSec: number;

  overlapBeforeSec: number;
  overlapAfterSec: number;

  /** Explicit 4-window separation (Phase 2A.1) */
  sourceWindow: TimeWindow;
  displayWindow: TimeWindow;
  renderWindow: TimeWindow;
  paddingWindow: PaddingWindow;

  choreographySlice: readonly PlannedChoreographySlice[];
  globalBeatTimestampsSec: readonly number[];
  localBeatTimestampsSec: readonly number[];

  /** Shared PoseAnchor IDs (referencing plan.poseAnchors) */
  startPoseAnchorId: string;
  endPoseAnchorId: string;
  startPoseRef: PoseAnchor;
  endPoseRef: PoseAnchor;

  transitionReason: string;
  transitionConfidence: number;
}

export interface DanceLookPlan {
  lookId: string;
  outfitId: string;
  outfitLabel?: string;
  lookIndex: number;

  sourceStartSec: number;
  sourceEndSec: number;
  usedDurationSec: number;

  renderStartSec: number;
  renderEndSec: number;
  renderDurationSec: number;
  trimInSec: number;
  trimOutSec: number;

  choreographySlice: readonly PlannedChoreographySlice[];
  globalBeatTimestampsSec: readonly number[];
  localBeatTimestampsSec: readonly number[];

  /** Shared PoseAnchor IDs (look[i].endPoseAnchorId === look[i+1].startPoseAnchorId) */
  startPoseAnchorId: string;
  endPoseAnchorId: string;
  startPoseRef: PoseAnchor;
  endPoseRef: PoseAnchor;

  transitionReason: string;
  transitionConfidence: number;

  renderClips: readonly DanceRenderClip[];
}

export interface DanceCampaignPlan {
  planVersion: "2a.1@v1";
  trendId: TikTokTrendPresetId;
  trendLabelVi: string;
  sourceCreator: string;
  sourceDurationSec: number;
  sourceBpm: number;
  framing: "full_body" | "medium_upper_body";

  totalLooks: number;
  supportedRenderDurationsSec: readonly number[];
  overlapConfig: MotionOverlapConfig;
  balancingConfig: LookDurationBalancingConfig;

  /** Shared canonical PoseAnchor registry keyed by anchorId */
  poseAnchors: Readonly<Record<string, PoseAnchor>>;

  looks: readonly DanceLookPlan[];

  summary: {
    totalRenderClips: number;
    totalUsedDurationSec: number;
    totalRenderDurationSec: number;
    totalSurplusSec: number;
    minLookSec: number;
    maxLookSec: number;
    avgLookSec: number;
    avgPoseConfidence: number;
    anchorsRequiringExtraction: number;
  };

  warnings: readonly PlanWarning[];
}

export interface ChoreographyPlanInput {
  source: DanceTrendSource;
  lookCount: number;
  outfits?: readonly DanceOutfitRef[];
  supportedRenderDurationsSec?: readonly number[];
  audioBeatMap?: DanceAudioBeatMap;
  overlapConfig?: Partial<MotionOverlapConfig>;
  balancingConfig?: Partial<LookDurationBalancingConfig>;
}

export interface PlanIntegrityReport {
  ok: boolean;
  errors: string[];
  totalUsedSec: number;
  totalRenderSec: number;
  totalSurplusSec: number;
  gapCount: number;
  overlapCount: number;
  duplicateBeatCount: number;
  missingSegmentIds: string[];
}

// ============================================================================
// Internal Helpers
// ============================================================================

const DEFAULT_BALANCING_CONFIG: LookDurationBalancingConfig = {
  minComfortableLookSec: 1.2,
  minRatioOfAvg: 0.6,
  maxRatioOfAvg: 1.6,
  microSliverThresholdSec: 0.05,
};

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function makeAnchorId(timestampSec: number): string {
  return `anchor-${round3(timestampSec).toFixed(3)}s`;
}

/**
 * Builds ONE canonical point-in-time PoseAnchor at `timestampSec`.
 * Never copies full multi-timestamp motion strings into `staticPose`.
 * If `timestampSec` does not coincide with a verified segment boundary, marks
 * `requiresPoseExtraction = true` and `staticPose = null` instead of guessing.
 */
function createPointInTimePoseAnchor(
  source: DanceTrendSource,
  timestampSec: number
): PoseAnchor {
  const t = round3(Math.max(0, Math.min(source.sourceDurationSec, timestampSec)));
  const anchorId = makeAnchorId(t);
  const timeline = source.choreographyTimeline;
  const BOUNDARY_TOL = 0.06;

  // Check if t lands on a verified segment start or end boundary
  let incomingSeg: DanceSegment | null = null;
  let outgoingSeg: DanceSegment | null = null;
  let verifiedStaticPose: string | null = null;

  for (const seg of timeline) {
    if (Math.abs(t - seg.endSec) <= BOUNDARY_TOL && t > 0) {
      incomingSeg = seg;
      if (!verifiedStaticPose) {
        verifiedStaticPose = `End of ${seg.segmentId} (${seg.endSec.toFixed(2)}s): ${seg.torso} | Footwork: ${seg.footwork} | Expression: ${seg.facialExpression}`;
      }
    }
    if (Math.abs(t - seg.startSec) <= BOUNDARY_TOL && t < source.sourceDurationSec) {
      outgoingSeg = seg;
      if (!verifiedStaticPose) {
        verifiedStaticPose = `Start of ${seg.segmentId} (${seg.startSec.toFixed(2)}s): ${seg.torso} | Footwork: ${seg.footwork} | Expression: ${seg.facialExpression}`;
      }
    }
  }

  // Fallback incoming/outgoing context when t is strictly mid-segment
  if (!incomingSeg && t > 0) {
    incomingSeg = getDanceSegmentAt(source.id, Math.max(0, t - 0.001));
  }
  if (!outgoingSeg && t < source.sourceDurationSec) {
    outgoingSeg = getDanceSegmentAt(source.id, t);
  }

  const isVerifiedBoundary = Boolean(verifiedStaticPose);

  return {
    anchorId,
    timestampSec: t,
    staticPose: verifiedStaticPose,
    incomingMotion: incomingSeg
      ? {
          segmentId: incomingSeg.segmentId,
          summary: incomingSeg.transition || `${incomingSeg.segmentId} ending`,
        }
      : null,
    outgoingMotion: outgoingSeg
      ? {
          segmentId: outgoingSeg.segmentId,
          summary: `${outgoingSeg.segmentId}: ${outgoingSeg.fingerGesture}`,
        }
      : null,
    poseSource: isVerifiedBoundary
      ? "verified_segment_boundary"
      : "requires_frame_extraction",
    confidence: isVerifiedBoundary ? 0.92 : 0.35,
    requiresPoseExtraction: !isVerifiedBoundary,
  };
}

/**
 * Slices choreography segments for `[windowStart, windowEnd]` with explicit partial flags,
 * local timestamps relative to `renderStartSec`, and `transition_context` tagging for tiny slivers.
 */
function buildPlannedChoreographySlice(
  source: DanceTrendSource,
  windowStart: number,
  windowEnd: number,
  renderStartSec: number,
  microSliverThresholdSec: number
): PlannedChoreographySlice[] {
  const segs = sliceDanceSegments(source.id, windowStart, windowEnd);
  return segs.map((seg) => {
    const effStart = round3(Math.max(seg.startSec, windowStart));
    const effEnd = round3(Math.min(seg.endSec, windowEnd));
    const isPartialStart = effStart > seg.startSec + 0.001;
    const isPartialEnd = effEnd < seg.endSec - 0.001;
    const effDur = round3(effEnd - effStart);
    const isSliver =
      effDur < microSliverThresholdSec && (isPartialStart || isPartialEnd);
    return {
      segmentId: seg.segmentId,
      originalStartSec: seg.startSec,
      originalEndSec: seg.endSec,
      effectiveStartSec: effStart,
      effectiveEndSec: effEnd,
      localStartSec: round3(effStart - renderStartSec),
      localEndSec: round3(effEnd - renderStartSec),
      isPartialStart,
      isPartialEnd,
      role: isSliver ? "transition_context" : "active_choreography",
      segment: seg,
    };
  });
}

/**
 * Half-open `[start, end)` beat selection (closed `[start, end]` only when `isFinalWindow` is true)
 * so no boundary beat is EVER duplicated across adjacent display windows.
 */
function selectBeatsHalfOpen(
  beats: readonly number[],
  startSec: number,
  endSec: number,
  isFinalWindow: boolean
): number[] {
  const EPS = 1e-6;
  return beats.filter(
    (b) =>
      b >= startSec - EPS &&
      (isFinalWindow ? b <= endSec + EPS : b < endSec - EPS)
  );
}

interface CutCandidate {
  t: number;
  qualityScore: number; // higher is better [0..1]
  confidence: number; // [0..1]
  reason: string;
  insideAvoidSegment: DanceSegment | null;
}

function nearestDist(t: number, arr: readonly number[]): number {
  let best = Infinity;
  for (const x of arr) {
    const d = Math.abs(t - x);
    if (d < best) best = d;
  }
  return best;
}

function evaluateCutPoint(
  t: number,
  source: DanceTrendSource,
  beatMap: DanceAudioBeatMap
): CutCandidate {
  const beatDist = nearestDist(t, beatMap.beatTimestampsSec);
  const downbeatDist = nearestDist(t, beatMap.downbeatTimestampsSec);
  const accentDist = nearestDist(t, beatMap.strongAccentBeatsSec);

  const boundaries = source.choreographyTimeline
    .slice(0, -1)
    .map((s) => s.endSec);
  const boundaryDist = nearestDist(t, boundaries);

  const reasons: string[] = [];
  let score = 0.25;

  // 1) Audio beat & accent alignment
  if (downbeatDist <= 0.08) {
    score += 0.3 * beatMap.downbeatConfidence;
    reasons.push(
      `downbeat (${Math.round(beatMap.downbeatConfidence * 100)}% conf)`
    );
  } else if (accentDist <= 0.08) {
    score += 0.26;
    reasons.push("strong accent beat");
  } else if (beatDist <= 0.08) {
    score += 0.18;
    reasons.push("on audio beat");
  }

  // 2) Segment boundary alignment
  let matchedBoundarySeg: DanceSegment | null = null;
  for (let i = 0; i < source.choreographyTimeline.length - 1; i++) {
    if (Math.abs(t - source.choreographyTimeline[i].endSec) <= 0.14) {
      matchedBoundarySeg = source.choreographyTimeline[i];
      break;
    }
  }
  if (boundaryDist <= 0.04) {
    score += 0.3;
    const nextSeg = matchedBoundarySeg
      ? source.choreographyTimeline[
          source.choreographyTimeline.indexOf(matchedBoundarySeg) + 1
        ]
      : null;
    reasons.push(
      matchedBoundarySeg && nextSeg
        ? `exact segment boundary (${matchedBoundarySeg.segmentId} -> ${nextSeg.segmentId})`
        : "exact segment boundary"
    );
  } else if (boundaryDist <= 0.14) {
    score += 0.2;
    reasons.push(
      matchedBoundarySeg
        ? `near segment boundary (${matchedBoundarySeg.segmentId})`
        : "near segment boundary"
    );
  }

  // 3) Motion safety (highest priority)
  let insideAvoidSegment: DanceSegment | null = null;
  let insideSignatureOnly = false;
  for (const seg of source.choreographyTimeline) {
    if (t > seg.startSec + 0.14 && t < seg.endSec - 0.14) {
      if (seg.avoidCutDuringMove) {
        insideAvoidSegment = seg;
      } else if (seg.isSignatureMove) {
        insideSignatureOnly = true;
      }
      break;
    }
  }

  if (insideAvoidSegment) {
    score -= 0.65;
    reasons.push(
      `PENALTY: mid-move inside ${insideAvoidSegment.segmentId} (${insideAvoidSegment.cutSafetyNote || "avoidCutDuringMove"})`
    );
  } else if (insideSignatureOnly) {
    score -= 0.12;
    reasons.push("mid-signature segment (non-critical)");
  } else {
    score += 0.2;
    reasons.push("clean motion transition");
  }

  const clampedScore = Math.max(0, Math.min(1, round3(score)));
  const confidence = Math.max(
    0.15,
    Math.min(
      0.98,
      round3(
        insideAvoidSegment
          ? 0.35
          : 0.55 +
              (boundaryDist <= 0.14 ? 0.22 : 0) +
              (beatDist <= 0.08 ? 0.15 : 0) +
              (downbeatDist <= 0.08 ? 0.06 * beatMap.downbeatConfidence : 0)
      )
    )
  );

  return {
    t: round3(t),
    qualityScore: clampedScore,
    confidence,
    reason: reasons.join(" + ") || "beat-aligned cut",
    insideAvoidSegment,
  };
}

function buildCutCandidates(
  source: DanceTrendSource,
  beatMap: DanceAudioBeatMap,
  windowStart: number,
  windowEnd: number
): CutCandidate[] {
  const raw: number[] = [];
  for (const b of beatMap.beatTimestampsSec) {
    if (b > windowStart + 0.35 && b < windowEnd - 0.35) {
      raw.push(round3(b));
    }
  }
  for (const seg of source.choreographyTimeline) {
    if (seg.endSec > windowStart + 0.35 && seg.endSec < windowEnd - 0.35) {
      raw.push(round3(seg.endSec));
    }
  }
  raw.sort((a, b) => a - b);

  const deduped: CutCandidate[] = [];
  for (const t of raw) {
    const evalT = evaluateCutPoint(t, source, beatMap);
    const prev = deduped[deduped.length - 1];
    if (prev && Math.abs(evalT.t - prev.t) < 0.05) {
      if (evalT.qualityScore > prev.qualityScore) {
        deduped[deduped.length - 1] = evalT;
      }
    } else {
      deduped.push(evalT);
    }
  }
  return deduped;
}

function pickRenderDuration(
  usedSec: number,
  sortedDurations: readonly number[]
): number {
  for (const d of sortedDurations) {
    if (d + 1e-6 >= usedSec) return d;
  }
  return sortedDurations[sortedDurations.length - 1];
}

/**
 * Estimates minimal render clips, total render seconds, surplus, and internal seam count
 * for a look of duration `dur` given `sortedDurations` (e.g., [4, 6, 8]).
 */
function estimateLookRenderCost(
  dur: number,
  sortedDurations: readonly number[]
): { clips: number; renderSec: number; surplusSec: number; internalSeams: number } {
  const maxD = sortedDurations[sortedDurations.length - 1];
  if (dur <= maxD + 1e-6) {
    const renderSec = pickRenderDuration(dur, sortedDurations);
    return {
      clips: 1,
      renderSec,
      surplusSec: round3(Math.max(0, renderSec - dur)),
      internalSeams: 0,
    };
  }
  const clips = Math.ceil((dur - 1e-6) / maxD);
  // Minimal sum of `clips` buckets from sortedDurations >= dur
  const avgClip = dur / clips;
  const perClipD = pickRenderDuration(avgClip, sortedDurations);
  let renderSec = perClipD * clips;
  if (renderSec + 1e-6 < dur) {
    renderSec = maxD * clips;
  }
  return {
    clips,
    renderSec,
    surplusSec: round3(Math.max(0, renderSec - dur)),
    internalSeams: clips - 1,
  };
}

/**
 * Render-Aware Global Dynamic Programming optimizer (Phase 2A.1):
 * Simultaneously optimizes:
 *  1. Motion safety & choreography fidelity (HIGHEST priority)
 *  2. Beat / accent / downbeat & segment boundary alignment
 *  3. Render clip cost (avoiding unnecessary 8.1s -> 2-clip splits when safe)
 *  4. Look duration balancing (configurable soft penalties for < 1.2s, < 60% avg, > 160% avg)
 */
function optimizeCutsWithDP(params: {
  source: DanceTrendSource;
  beatMap: DanceAudioBeatMap;
  windowStart: number;
  windowEnd: number;
  partCount: number;
  sortedRenderDurations: readonly number[];
  balancingConfig: LookDurationBalancingConfig;
  maxPartDurationSec?: number;
  enableRenderAwareCost?: boolean;
}): {
  boundaries: number[];
  cutMeta: Map<number, CutCandidate>;
} {
  const {
    source,
    beatMap,
    windowStart,
    windowEnd,
    partCount,
    sortedRenderDurations,
    balancingConfig,
    maxPartDurationSec,
    enableRenderAwareCost = true,
  } = params;
  const totalDur = round3(windowEnd - windowStart);
  if (partCount <= 1) {
    return {
      boundaries: [round3(windowStart), round3(windowEnd)],
      cutMeta: new Map(),
    };
  }

  const idealPart = totalDur / partCount;
  const minPartSec = Math.max(0.45, Math.min(idealPart * 0.4, 0.95));

  const internalCandidates = buildCutCandidates(
    source,
    beatMap,
    windowStart,
    windowEnd
  );

  const nodes: CutCandidate[] = [
    {
      t: round3(windowStart),
      qualityScore: 1,
      confidence: 1,
      reason: "campaign start",
      insideAvoidSegment: null,
    },
    ...internalCandidates,
    {
      t: round3(windowEnd),
      qualityScore: 1,
      confidence: 1,
      reason: "campaign end",
      insideAvoidSegment: null,
    },
  ];

  const N = nodes.length;
  const INF = 1e12;
  const dp: number[][] = Array.from({ length: partCount + 1 }, () =>
    Array(N).fill(INF)
  );
  const parent: number[][] = Array.from({ length: partCount + 1 }, () =>
    Array(N).fill(-1)
  );
  dp[0][0] = 0;

  for (let k = 1; k <= partCount; k++) {
    const jMin = k === partCount ? N - 1 : k;
    const jMax = k === partCount ? N - 1 : N - 1 - (partCount - k);

    for (let j = jMin; j <= jMax; j++) {
      const iMin = k === 1 ? 0 : k - 1;
      const iMax = k === 1 ? 0 : j - 1;

      for (let i = iMin; i <= iMax; i++) {
        if (dp[k - 1][i] >= INF) continue;
        const dur = nodes[j].t - nodes[i].t;
        if (dur < minPartSec) continue;
        if (maxPartDurationSec && dur > maxPartDurationSec + 1e-6) continue;

        // 1) Duration balance + soft imbalance penalties
        const dev = (dur - idealPart) / Math.max(0.5, idealPart);
        let balanceCost = 1.2 * dev * dev;
        if (dur < balancingConfig.minComfortableLookSec) {
          const deficit = balancingConfig.minComfortableLookSec - dur;
          balanceCost += 0.55 * (1 + deficit);
        }
        const ratio = dur / Math.max(0.25, idealPart);
        if (ratio < balancingConfig.minRatioOfAvg) {
          balanceCost += 0.95 * (balancingConfig.minRatioOfAvg - ratio + 0.35);
        } else if (ratio > balancingConfig.maxRatioOfAvg) {
          balanceCost += 0.95 * (ratio - balancingConfig.maxRatioOfAvg + 0.35);
        }

        // 2) Cut point quality & motion safety (HIGHEST PRIORITY)
        let cutCost = 0;
        if (j < N - 1) {
          cutCost = 1.8 * (1 - nodes[j].qualityScore);
          if (nodes[j].insideAvoidSegment) {
            // Extra explicit safety barrier so render savings NEVER force a cut inside a signature move
            cutCost += 1.25;
          }
        }

        // 3) Render-aware cost (clip count, internal seams, surplus ratio)
        // Kept strictly below avoidCutDuringMove safety barrier (~2.42) so motion safety always wins
        let renderCost = 0;
        if (enableRenderAwareCost) {
          const rc = estimateLookRenderCost(dur, sortedRenderDurations);
          renderCost =
            1.15 * rc.internalSeams +
            0.16 * (rc.surplusSec / Math.max(2, sortedRenderDurations[0])) +
            0.05 * (rc.renderSec / Math.max(4, idealPart));
        }

        const candCost = dp[k - 1][i] + balanceCost + cutCost + renderCost;
        if (candCost < dp[k][j]) {
          dp[k][j] = candCost;
          parent[k][j] = i;
        }
      }
    }
  }

  if (dp[partCount][N - 1] >= INF) {
    const boundaries: number[] = [round3(windowStart)];
    const cutMeta = new Map<number, CutCandidate>();
    for (let k = 1; k < partCount; k++) {
      const target = round3(windowStart + idealPart * k);
      const best =
        internalCandidates.length > 0
          ? internalCandidates.reduce((acc, c) =>
              Math.abs(c.t - target) < Math.abs(acc.t - target) ? c : acc
            )
          : evaluateCutPoint(target, source, beatMap);
      const tVal =
        best.t > boundaries[boundaries.length - 1] + 0.1 &&
        best.t < windowEnd - 0.1
          ? best.t
          : target;
      boundaries.push(tVal);
      cutMeta.set(tVal, evaluateCutPoint(tVal, source, beatMap));
    }
    boundaries.push(round3(windowEnd));
    return { boundaries, cutMeta };
  }

  const idxs: number[] = [];
  let cur = N - 1;
  for (let k = partCount; k >= 0; k--) {
    idxs.push(cur);
    cur = parent[k][cur];
  }
  idxs.reverse();

  const boundaries = idxs.map((idx) => nodes[idx].t);
  const cutMeta = new Map<number, CutCandidate>();
  for (let m = 1; m < idxs.length - 1; m++) {
    const node = nodes[idxs[m]];
    cutMeta.set(node.t, node);
  }
  return { boundaries, cutMeta };
}

function buildPaddingWindow(
  displayEndSec: number,
  renderEndSec: number,
  sourceDurationSec: number
): PaddingWindow {
  const surplus = round3(renderEndSec - displayEndSec);
  if (surplus <= 0.001) {
    return {
      startSec: round3(displayEndSec),
      endSec: round3(displayEndSec),
      durationSec: 0,
      policy: "none",
      reason: "Render duration matches display window exactly.",
    };
  }
  if (renderEndSec <= sourceDurationSec + 0.001) {
    return {
      startSec: round3(displayEndSec),
      endSec: round3(renderEndSec),
      durationSec: surplus,
      policy: "source_overlap_within_bounds",
      reason:
        "Surplus stays within source video bounds — usable as natural source choreography continuation/overlap and trimmed at displayEndSec.",
    };
  }
  return {
    startSec: round3(Math.max(displayEndSec, sourceDurationSec)),
    endSec: round3(renderEndSec),
    durationSec: round3(renderEndSec - Math.max(displayEndSec, sourceDurationSec)),
    policy: "natural_ending_hold",
    reason:
      "Render window extends past sourceDurationSec — apply natural ending hold after source choreography completes (ZERO fabricated moves, ZERO time-stretching).",
  };
}

// ============================================================================
// Public Planner API
// ============================================================================

export function buildDanceCampaignPlan(
  input: ChoreographyPlanInput
): DanceCampaignPlan {
  const { source, lookCount } = input;
  if (!source || !source.choreographyTimeline.length) {
    throw new Error("DanceTrendSource thiếu choreographyTimeline.");
  }
  if (!Number.isInteger(lookCount) || lookCount < 1) {
    throw new Error(`lookCount phải là số nguyên >= 1 (nhận được: ${lookCount}).`);
  }

  const supportedRenderDurationsSec = [
    ...(input.supportedRenderDurationsSec?.length
      ? input.supportedRenderDurationsSec
      : [4, 6, 8]),
  ]
    .filter((d) => Number.isFinite(d) && d > 0)
    .sort((a, b) => a - b);

  if (supportedRenderDurationsSec.length === 0) {
    throw new Error("supportedRenderDurationsSec phải có ít nhất 1 mức thời lượng hợp lệ.");
  }

  const maxRenderSec =
    supportedRenderDurationsSec[supportedRenderDurationsSec.length - 1];
  const beatMap = input.audioBeatMap ?? source.audioBeatMap;
  const overlapConfig: MotionOverlapConfig = {
    enabled: Boolean(input.overlapConfig?.enabled),
    overlapBeforeSec: Math.max(0, input.overlapConfig?.overlapBeforeSec ?? 0),
    overlapAfterSec: Math.max(0, input.overlapConfig?.overlapAfterSec ?? 0),
  };
  const balancingConfig: LookDurationBalancingConfig = {
    minComfortableLookSec:
      input.balancingConfig?.minComfortableLookSec ??
      DEFAULT_BALANCING_CONFIG.minComfortableLookSec,
    minRatioOfAvg:
      input.balancingConfig?.minRatioOfAvg ??
      DEFAULT_BALANCING_CONFIG.minRatioOfAvg,
    maxRatioOfAvg:
      input.balancingConfig?.maxRatioOfAvg ??
      DEFAULT_BALANCING_CONFIG.maxRatioOfAvg,
    microSliverThresholdSec:
      input.balancingConfig?.microSliverThresholdSec ??
      DEFAULT_BALANCING_CONFIG.microSliverThresholdSec,
  };

  const outfits: DanceOutfitRef[] = Array.from({ length: lookCount }, (_, i) => ({
    outfitId: input.outfits?.[i]?.outfitId || `outfit-${i + 1}`,
    label: input.outfits?.[i]?.label || `Look ${i + 1}`,
  }));

  const warnings: PlanWarning[] = [];

  if (beatMap.downbeatMethod === "inferred_4beat_onset_phase") {
    warnings.push({
      code: "DOWNBEAT_HEURISTIC_CONFIDENCE",
      severity: "info",
      messageVi: `Downbeat của "${source.labelVi}" được suy luận bằng heuristic pha 4-beat (confidence ${Math.round(beatMap.downbeatConfidence * 100)}%).`,
      suggestedActionVi:
        "Có thể kiểm chứng thủ công từng ô nhịp 1-2-3-4 trên waveform nếu muốn độ chính xác nhạc lý 100%.",
    });
  }

  const avgLookSec = source.sourceDurationSec / lookCount;
  if (avgLookSec < 1.8) {
    warnings.push({
      code: "RAPID_OUTFIT_CHANGE",
      severity: "warning",
      messageVi: `Với ${lookCount} look trên bài dài ${source.sourceDurationSec.toFixed(2)}s, mỗi look chỉ hiển thị trung bình ${avgLookSec.toFixed(2)}s — trang phục thay đổi rất nhanh.`,
      suggestedActionVi:
        "Khuyến nghị giảm số look (ví dụ 3-5 look) hoặc chọn bài dài hơn (như Bài #4 · 21.87s); hệ thống giữ nguyên nhạc & vũ đạo gốc.",
    });
  }

  // Canonical shared PoseAnchor registry (1 anchor per unique timestamp)
  const poseAnchorsMap: Record<string, PoseAnchor> = {};
  const getOrCreateAnchor = (timestampSec: number): PoseAnchor => {
    const id = makeAnchorId(timestampSec);
    if (!poseAnchorsMap[id]) {
      poseAnchorsMap[id] = createPointInTimePoseAnchor(source, timestampSec);
    }
    return poseAnchorsMap[id];
  };

  // Step 1: Render-Aware Global DP for Look Boundaries
  const { boundaries: lookBounds, cutMeta: lookCutMeta } = optimizeCutsWithDP({
    source,
    beatMap,
    windowStart: 0,
    windowEnd: source.sourceDurationSec,
    partCount: lookCount,
    sortedRenderDurations: supportedRenderDurationsSec,
    balancingConfig,
    enableRenderAwareCost: true,
  });

  const looks: DanceLookPlan[] = [];
  let totalRenderClips = 0;
  let totalRenderDurationSec = 0;

  for (let i = 0; i < lookCount; i++) {
    const lookId = `look-${i + 1}`;
    const outfit = outfits[i];
    const sourceStartSec = round3(lookBounds[i]);
    const sourceEndSec = round3(lookBounds[i + 1]);
    const usedDurationSec = round3(sourceEndSec - sourceStartSec);
    const isFinalLook = i === lookCount - 1;

    // Check look duration imbalance warning
    if (
      lookCount > 1 &&
      (usedDurationSec < balancingConfig.minComfortableLookSec ||
        usedDurationSec < avgLookSec * balancingConfig.minRatioOfAvg ||
        usedDurationSec > avgLookSec * balancingConfig.maxRatioOfAvg)
    ) {
      warnings.push({
        code: "EXTREME_LOOK_IMBALANCE",
        severity: "warning",
        lookIndex: i,
        messageVi: `Look ${i + 1} có thời lượng ${usedDurationSec.toFixed(2)}s lệch đáng kể so với trung bình ${avgLookSec.toFixed(2)}s (ưu tiên bảo toàn signature move).`,
        suggestedActionVi:
          "Giữ nguyên nếu muốn ưu tiên không cắt ngang động tác, hoặc điều chỉnh số look.",
      });
    }

    const cutAtEnd = !isFinalLook ? lookCutMeta.get(sourceEndSec) : null;
    if (cutAtEnd?.insideAvoidSegment) {
      warnings.push({
        code: "CUT_INSIDE_SIGNATURE_MOVE",
        severity: "warning",
        lookIndex: i,
        timestampSec: sourceEndSec,
        segmentId: cutAtEnd.insideAvoidSegment.segmentId,
        messageVi: `Điểm chuyển Look ${i + 1} -> Look ${i + 2} tại ${sourceEndSec.toFixed(2)}s nằm trong đoạn nhạy cảm ${cutAtEnd.insideAvoidSegment.segmentId} (${cutAtEnd.insideAvoidSegment.cutSafetyNote || "avoidCutDuringMove"}).`,
        suggestedActionVi:
          "Giảm số look hoặc dùng motion overlap ở Giai đoạn 2E để tìm điểm nối mượt.",
      });
    }

    // Step 2: Split look into 1+ DanceRenderClips if usedDurationSec > maxRenderSec
    const clipsNeeded = Math.max(
      1,
      Math.ceil((usedDurationSec - 1e-6) / maxRenderSec)
    );
    if (clipsNeeded > 1) {
      warnings.push({
        code: "MULTI_CLIP_LOOK_SPLIT",
        severity: "info",
        lookIndex: i,
        messageVi: `Look ${i + 1} dài ${usedDurationSec.toFixed(2)}s > mức render tối đa ${maxRenderSec}s -> tách thành ${clipsNeeded} render clips dùng chung outfit "${outfit.outfitId}".`,
        suggestedActionVi:
          "Giữ nguyên cùng 1 outfit cho tất cả renderClips trong Look này ở Phase 2B-2D.",
      });
    }

    const { boundaries: clipBounds, cutMeta: clipCutMeta } =
      clipsNeeded > 1
        ? optimizeCutsWithDP({
            source,
            beatMap,
            windowStart: sourceStartSec,
            windowEnd: sourceEndSec,
            partCount: clipsNeeded,
            sortedRenderDurations: supportedRenderDurationsSec,
            balancingConfig,
            maxPartDurationSec: maxRenderSec,
            enableRenderAwareCost: true,
          })
        : {
            boundaries: [sourceStartSec, sourceEndSec],
            cutMeta: new Map<number, CutCandidate>(),
          };

    const renderClips: DanceRenderClip[] = [];
    for (let c = 0; c < clipsNeeded; c++) {
      const cStart = round3(clipBounds[c]);
      const cEnd = round3(clipBounds[c + 1]);
      const cUsed = round3(cEnd - cStart);
      const isFinalClipOfLook = c === clipsNeeded - 1;
      const isFinalClipOfCampaign = isFinalLook && isFinalClipOfLook;

      const ovBefore =
        overlapConfig.enabled && cStart > 0
          ? round3(Math.min(overlapConfig.overlapBeforeSec, cStart))
          : 0;
      const ovAfter =
        overlapConfig.enabled && cEnd < source.sourceDurationSec
          ? round3(
              Math.min(
                overlapConfig.overlapAfterSec,
                source.sourceDurationSec - cEnd
              )
            )
          : 0;

      const requestedWindow = round3(cUsed + ovBefore + ovAfter);
      const renderDurationSec = pickRenderDuration(
        requestedWindow,
        supportedRenderDurationsSec
      );
      const renderStartSec = round3(cStart - ovBefore);
      const renderEndSec = round3(renderStartSec + renderDurationSec);
      const trimInSec = ovBefore;
      const trimOutSec = round3(trimInSec + cUsed);

      const paddingWindow = buildPaddingWindow(
        cEnd,
        renderEndSec,
        source.sourceDurationSec
      );
      if (paddingWindow.policy === "natural_ending_hold") {
        warnings.push({
          code: "RENDER_PADDING_PAST_SOURCE_END",
          severity: "info",
          lookIndex: i,
          timestampSec: source.sourceDurationSec,
          messageVi: `${lookId}-clip-${c + 1} có renderEndSec (${renderEndSec.toFixed(2)}s) vượt sourceDurationSec (${source.sourceDurationSec.toFixed(2)}s) -> áp chính sách natural_ending_hold (${paddingWindow.durationSec.toFixed(2)}s), không sáng tác thêm động tác.`,
          suggestedActionVi:
            "Auto-Edit cắt chính xác tại trimOutSec để bỏ phần ending hold dư.",
        });
      }

      const cSlice = buildPlannedChoreographySlice(
        source,
        cStart,
        cEnd,
        renderStartSec,
        balancingConfig.microSliverThresholdSec
      );
      const cGlobalBeats = selectBeatsHalfOpen(
        beatMap.beatTimestampsSec,
        cStart,
        cEnd,
        isFinalClipOfCampaign
      );
      const cLocalBeats = cGlobalBeats.map((b) => round3(b - renderStartSec));

      const cStartAnchor = getOrCreateAnchor(cStart);
      const cEndAnchor = getOrCreateAnchor(cEnd);

      const clipCut = !isFinalClipOfLook
        ? clipCutMeta.get(cEnd)
        : cutAtEnd ?? null;

      renderClips.push({
        clipId: `${lookId}-clip-${c + 1}`,
        lookId,
        clipIndexInLook: c,
        outfitId: outfit.outfitId,
        sourceStartSec: cStart,
        sourceEndSec: cEnd,
        usedDurationSec: cUsed,
        renderStartSec,
        renderEndSec,
        renderDurationSec,
        trimInSec,
        trimOutSec,
        overlapBeforeSec: ovBefore,
        overlapAfterSec: ovAfter,
        sourceWindow: {
          startSec: cStart,
          endSec: cEnd,
          durationSec: cUsed,
        },
        displayWindow: {
          startSec: cStart,
          endSec: cEnd,
          durationSec: cUsed,
        },
        renderWindow: {
          startSec: renderStartSec,
          endSec: renderEndSec,
          durationSec: renderDurationSec,
        },
        paddingWindow,
        choreographySlice: cSlice,
        globalBeatTimestampsSec: cGlobalBeats,
        localBeatTimestampsSec: cLocalBeats,
        startPoseAnchorId: cStartAnchor.anchorId,
        endPoseAnchorId: cEndAnchor.anchorId,
        startPoseRef: cStartAnchor,
        endPoseRef: cEndAnchor,
        transitionReason: clipCut
          ? clipCut.reason
          : isFinalClipOfCampaign
            ? "end of source choreography"
            : "internal look clip split",
        transitionConfidence: clipCut ? clipCut.confidence : 1,
      });

      totalRenderClips++;
      totalRenderDurationSec += renderDurationSec;
    }

    const firstClip = renderClips[0];
    const lastClip = renderClips[renderClips.length - 1];
    const lookSlice = buildPlannedChoreographySlice(
      source,
      sourceStartSec,
      sourceEndSec,
      firstClip.renderStartSec,
      balancingConfig.microSliverThresholdSec
    );
    const lookGlobalBeats = selectBeatsHalfOpen(
      beatMap.beatTimestampsSec,
      sourceStartSec,
      sourceEndSec,
      isFinalLook
    );
    const lookLocalBeats = lookGlobalBeats.map((b) =>
      round3(b - firstClip.renderStartSec)
    );
    const lookRenderDur = round3(
      renderClips.reduce((acc, rc) => acc + rc.renderDurationSec, 0)
    );
    const lookStartAnchor = getOrCreateAnchor(sourceStartSec);
    const lookEndAnchor = getOrCreateAnchor(sourceEndSec);

    looks.push({
      lookId,
      outfitId: outfit.outfitId,
      outfitLabel: outfit.label,
      lookIndex: i,
      sourceStartSec,
      sourceEndSec,
      usedDurationSec,
      renderStartSec: firstClip.renderStartSec,
      renderEndSec: lastClip.renderEndSec,
      renderDurationSec: lookRenderDur,
      trimInSec: firstClip.trimInSec,
      trimOutSec: round3(firstClip.trimInSec + usedDurationSec),
      choreographySlice: lookSlice,
      globalBeatTimestampsSec: lookGlobalBeats,
      localBeatTimestampsSec: lookLocalBeats,
      startPoseAnchorId: lookStartAnchor.anchorId,
      endPoseAnchorId: lookEndAnchor.anchorId,
      startPoseRef: lookStartAnchor,
      endPoseRef: lookEndAnchor,
      transitionReason: cutAtEnd
        ? cutAtEnd.reason
        : "end of source choreography",
      transitionConfidence: cutAtEnd ? cutAtEnd.confidence : 1,
      renderClips,
    });
  }

  const totalUsedDurationSec = round3(
    looks.reduce((acc, l) => acc + l.usedDurationSec, 0)
  );
  const totalSurplusSec = round3(totalRenderDurationSec - totalUsedDurationSec);
  const lookDurs = looks.map((l) => l.usedDurationSec);

  if (totalRenderDurationSec > totalUsedDurationSec * 1.9) {
    warnings.push({
      code: "HIGH_SURPLUS_RENDER_RATIO",
      severity: "warning",
      messageVi: `Tổng thời lượng phải render (${totalRenderDurationSec.toFixed(1)}s) gần gấp đôi thời lượng hiển thị (${totalUsedDurationSec.toFixed(2)}s, dư ${totalSurplusSec.toFixed(2)}s).`,
      suggestedActionVi:
        "Giảm số look để tối ưu chi phí render hoặc tận dụng phần dư làm vùng motion overlap ở Phase 2E.",
    });
  }

  const allAnchors = Object.values(poseAnchorsMap);
  const avgPoseConfidence =
    allAnchors.length > 0
      ? round3(
          allAnchors.reduce((acc, a) => acc + a.confidence, 0) /
            allAnchors.length
        )
      : 0;
  const anchorsRequiringExtraction = allAnchors.filter(
    (a) => a.requiresPoseExtraction
  ).length;

  return {
    planVersion: "2a.1@v1",
    trendId: source.id,
    trendLabelVi: source.labelVi,
    sourceCreator: source.sourceCreator,
    sourceDurationSec: source.sourceDurationSec,
    sourceBpm: beatMap.sourceBpm,
    framing: source.framing,
    totalLooks: lookCount,
    supportedRenderDurationsSec,
    overlapConfig,
    balancingConfig,
    poseAnchors: Object.freeze(poseAnchorsMap),
    looks,
    summary: {
      totalRenderClips,
      totalUsedDurationSec,
      totalRenderDurationSec: round3(totalRenderDurationSec),
      totalSurplusSec,
      minLookSec: round3(Math.min(...lookDurs)),
      maxLookSec: round3(Math.max(...lookDurs)),
      avgLookSec: round3(totalUsedDurationSec / lookCount),
      avgPoseConfidence,
      anchorsRequiringExtraction,
    },
    warnings,
  };
}

/**
 * Verifies 100% display timeline integrity, shared pose anchors, half-open beat uniqueness,
 * partial slicing invariants, and render/padding policy consistency.
 */
export function verifyCampaignPlanIntegrity(
  plan: DanceCampaignPlan,
  source: DanceTrendSource
): PlanIntegrityReport {
  const errors: string[] = [];
  let gapCount = 0;
  let overlapCount = 0;
  let duplicateBeatCount = 0;

  if (plan.looks.length !== plan.totalLooks) {
    errors.push(`Expected ${plan.totalLooks} looks, got ${plan.looks.length}.`);
  }
  if (plan.looks.length > 0) {
    if (Math.abs(plan.looks[0].sourceStartSec) > 0.002) {
      errors.push(
        `First look must start at 0.000s (got ${plan.looks[0].sourceStartSec}).`
      );
    }
    const last = plan.looks[plan.looks.length - 1];
    if (Math.abs(last.sourceEndSec - source.sourceDurationSec) > 0.005) {
      errors.push(
        `Last look must end at ${source.sourceDurationSec}s (got ${last.sourceEndSec}).`
      );
    }
  }

  const coveredSegmentIds = new Set<string>();
  const seenLookBeats = new Set<number>();
  let totalUsedSec = 0;
  let totalRenderSec = 0;

  for (let i = 0; i < plan.looks.length; i++) {
    const look = plan.looks[i];
    if (i > 0) {
      const prev = plan.looks[i - 1];
      const delta = round3(look.sourceStartSec - prev.sourceEndSec);
      if (delta > 0.002) {
        gapCount++;
        errors.push(`Gap of ${delta}s between ${prev.lookId} and ${look.lookId}.`);
      } else if (delta < -0.002) {
        overlapCount++;
        errors.push(
          `Display overlap of ${Math.abs(delta)}s between ${prev.lookId} and ${look.lookId}.`
        );
      }
      if (prev.endPoseAnchorId !== look.startPoseAnchorId) {
        errors.push(
          `Shared pose anchor mismatch between ${prev.lookId} (${prev.endPoseAnchorId}) and ${look.lookId} (${look.startPoseAnchorId}).`
        );
      }
    }

    for (const b of look.globalBeatTimestampsSec) {
      if (seenLookBeats.has(b)) {
        duplicateBeatCount++;
        errors.push(`Duplicate boundary beat ${b}s across looks.`);
      }
      seenLookBeats.add(b);
    }

    for (const slice of look.choreographySlice) {
      coveredSegmentIds.add(slice.segmentId);
      if (slice.effectiveStartSec < look.sourceStartSec - 0.002 || slice.effectiveEndSec > look.sourceEndSec + 0.002) {
        errors.push(
          `${look.lookId} slice ${slice.segmentId} effective bounds [${slice.effectiveStartSec}, ${slice.effectiveEndSec}] outside look window.`
        );
      }
    }

    let clipUsedSum = 0;
    for (let c = 0; c < look.renderClips.length; c++) {
      const rc = look.renderClips[c];
      if (c === 0) {
        if (Math.abs(rc.sourceStartSec - look.sourceStartSec) > 0.002) {
          errors.push(`${rc.clipId} start does not match ${look.lookId} start.`);
        }
        if (rc.startPoseAnchorId !== look.startPoseAnchorId) {
          errors.push(`${rc.clipId} startPoseAnchorId != ${look.lookId} startPoseAnchorId.`);
        }
      }
      if (c > 0) {
        const prevClip = look.renderClips[c - 1];
        const delta = round3(rc.sourceStartSec - prevClip.sourceEndSec);
        if (delta > 0.002) {
          gapCount++;
          errors.push(`Gap between ${prevClip.clipId} and ${rc.clipId}.`);
        } else if (delta < -0.002) {
          overlapCount++;
          errors.push(`Overlap between ${prevClip.clipId} and ${rc.clipId}.`);
        }
        if (prevClip.endPoseAnchorId !== rc.startPoseAnchorId) {
          errors.push(
            `Shared pose anchor mismatch between ${prevClip.clipId} and ${rc.clipId}.`
          );
        }
      }
      if (c === look.renderClips.length - 1) {
        if (Math.abs(rc.sourceEndSec - look.sourceEndSec) > 0.002) {
          errors.push(`${rc.clipId} end does not match ${look.lookId} end.`);
        }
        if (rc.endPoseAnchorId !== look.endPoseAnchorId) {
          errors.push(`${rc.clipId} endPoseAnchorId != ${look.lookId} endPoseAnchorId.`);
        }
      }
      if (rc.usedDurationSec > rc.renderDurationSec + 0.002) {
        errors.push(
          `${rc.clipId} usedDurationSec (${rc.usedDurationSec}) > renderDurationSec (${rc.renderDurationSec}).`
        );
      }
      const trimSpan = round3(rc.trimOutSec - rc.trimInSec);
      if (Math.abs(trimSpan - rc.usedDurationSec) > 0.003) {
        errors.push(
          `${rc.clipId} trim span (${trimSpan}) != usedDurationSec (${rc.usedDurationSec}).`
        );
      }
      if (
        rc.renderEndSec > source.sourceDurationSec + 0.002 &&
        rc.paddingWindow.policy !== "natural_ending_hold"
      ) {
        errors.push(
          `${rc.clipId} renders past sourceDurationSec without natural_ending_hold padding policy.`
        );
      }
      clipUsedSum += rc.usedDurationSec;
      totalRenderSec += rc.renderDurationSec;
    }

    if (Math.abs(clipUsedSum - look.usedDurationSec) > 0.004) {
      errors.push(
        `${look.lookId} clip used sum (${round3(clipUsedSum)}) != look usedDurationSec (${look.usedDurationSec}).`
      );
    }
    totalUsedSec += look.usedDurationSec;
  }

  totalUsedSec = round3(totalUsedSec);
  totalRenderSec = round3(totalRenderSec);
  if (Math.abs(totalUsedSec - source.sourceDurationSec) > 0.006) {
    errors.push(
      `Total usedDurationSec (${totalUsedSec}) != sourceDurationSec (${source.sourceDurationSec}).`
    );
  }

  const missingSegmentIds = source.choreographyTimeline
    .map((s) => s.segmentId)
    .filter((id) => !coveredSegmentIds.has(id));
  if (missingSegmentIds.length > 0) {
    errors.push(`Missing source segments: ${missingSegmentIds.join(", ")}.`);
  }

  return {
    ok: errors.length === 0,
    errors,
    totalUsedSec,
    totalRenderSec,
    totalSurplusSec: round3(totalRenderSec - totalUsedSec),
    gapCount,
    overlapCount,
    duplicateBeatCount,
    missingSegmentIds,
  };
}
