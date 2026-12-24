import fs from "node:fs";
import path from "node:path";
import type { TikTokTrendPresetId } from "@/types/agent";
import {
  getDanceSegmentAt,
  getDanceSourceById,
  type DanceSegment,
  type DanceTrendSource,
} from "./skills/tiktok-dance-source-data";
import type {
  DanceCampaignPlan,
  PoseAnchor,
} from "./choreography-planner";

// ============================================================================
// Phase 2B.2 — MotionAnchorResolver
// Resolves full motion state at any timestamp T using cached static offline
// extraction artifacts (docs/refs/dance-references/<trendId>/) + Stage 1 data.
// ============================================================================

export interface Point2D {
  x: number;
  y: number;
  z?: number;
  visibility: number;
  status: "measured" | "interpolated" | "inferred" | "occluded" | "out_of_frame" | "missing";
}

export interface VelocityVector2D {
  vx: number; // normalized body-heights per second
  vy: number;
  magnitude: number;
  directionLabel:
    | "up"
    | "down"
    | "left"
    | "right"
    | "up_left"
    | "up_right"
    | "down_left"
    | "down_right"
    | "stationary";
}

export interface MotionWindowSample {
  offsetMs: number;
  requestedSec: number;
  sourceFrameIndex: number;
  sourceTimestampSec: number;
  hipCenter: Point2D | null;
  leftWrist: Point2D | null;
  rightWrist: Point2D | null;
  leftKnee: Point2D | null;
  rightKnee: Point2D | null;
  trackingConfidence: number;
}

export interface ResolvedMotionAnchor {
  id: string;
  trendId: TikTokTrendPresetId;
  timestampSec: number;
  sourceFrameIndex: number;
  sourceFrameTimestampSec: number;
  timestampErrorSec: number;

  /** Point-in-time static pose description (never copies multi-timestamp segment sequence) */
  staticPose: string | null;
  segmentId: string | null;

  bodyLandmarks: Readonly<Record<string, Point2D>>;
  handLandmarks: {
    left: readonly Point2D[];
    right: readonly Point2D[];
  };
  headOrientation: {
    yawDeg: number | null;
    pitchDeg: number | null;
    rollDeg: number | null;
  };
  bodyFacing: "front" | "angled_left" | "angled_right" | "back" | "unknown";
  supportingLeg: "left" | "right" | "both" | "out_of_frame" | "unknown";

  incomingMotion: {
    leftWrist: VelocityVector2D;
    rightWrist: VelocityVector2D;
    hipCenter: VelocityVector2D;
    summary: string;
  };
  outgoingMotion: {
    leftWrist: VelocityVector2D;
    rightWrist: VelocityVector2D;
    hipCenter: VelocityVector2D;
    summary: string;
  };

  motionWindow: readonly MotionWindowSample[];

  confidence: {
    poseConfidence: number;
    handConfidence: number;
    trackingConfidence: number;
    motionConfidence: number;
  };
  occludedJoints: readonly string[];
  requiresManualReview: boolean;
  extractionMethod: "mediapipe_cached_2d" | "stage1_boundary_fallback";
}

export interface CachedMotionFrame {
  frameIndex: number;
  timestampSec: number;
  trackingConfidence: number;
  bodyFacing: "front" | "angled_left" | "angled_right" | "back" | "unknown";
  supportingLeg: "left" | "right" | "both" | "out_of_frame" | "unknown";
  subjectHeightNorm: number;
  headRollDeg: number | null;
  headYawDeg: number | null;
  headPitchDeg: number | null;
  landmarks: Record<string, Point2D>;
  leftHand: Point2D[];
  rightHand: Point2D[];
  occludedJoints: string[];
}

export interface CachedMotionDataset {
  trendId: TikTokTrendPresetId;
  sourceHash: string;
  extractorVersion: string;
  fps: number;
  totalFrames: number;
  frames: CachedMotionFrame[];
}

export interface MotionAnchorResolverOptions {
  /** Relative window offsets in ms (default [-200, -100, 0, 100, 200]) */
  windowOffsetsMs?: readonly number[];
  /** Max allowed search radius when seeking a higher-confidence nearby frame (default 0.08s) */
  fallbackSearchRadiusSec?: number;
  /** Minimum poseConfidence before triggering nearby-frame fallback (default 0.55) */
  minConfidenceThreshold?: number;
  /** Root directory containing cached dance-references/<trendId>/ (default docs/refs/dance-references) */
  cacheRootDir?: string;
}

const DEFAULT_OFFSETS_MS = [-200, -100, 0, 100, 200] as const;

const datasetCache = new Map<string, CachedMotionDataset | null>();

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

export function loadCachedMotionDataset(
  trendId: TikTokTrendPresetId,
  cacheRootDir?: string
): CachedMotionDataset | null {
  const root =
    cacheRootDir ||
    path.join(process.cwd(), "docs", "refs", "dance-references");
  const cacheKey = `${root}::${trendId}`;
  if (datasetCache.has(cacheKey)) {
    return datasetCache.get(cacheKey) ?? null;
  }

  const filePath = path.join(root, trendId, "motion-features.json");
  if (!fs.existsSync(filePath)) {
    datasetCache.set(cacheKey, null);
    return null;
  }

  try {
    const raw = JSON.parse(
      fs.readFileSync(filePath, "utf8")
    ) as CachedMotionDataset;
    if (!raw || !Array.isArray(raw.frames) || raw.frames.length === 0) {
      datasetCache.set(cacheKey, null);
      return null;
    }
    datasetCache.set(cacheKey, raw);
    return raw;
  } catch {
    datasetCache.set(cacheKey, null);
    return null;
  }
}

export function clearMotionDatasetCache(): void {
  datasetCache.clear();
}

function findNearestFrame(
  frames: readonly CachedMotionFrame[],
  targetSec: number
): CachedMotionFrame {
  let lo = 0;
  let hi = frames.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].timestampSec < targetSec) lo = mid + 1;
    else hi = mid;
  }
  if (
    lo > 0 &&
    Math.abs(frames[lo - 1].timestampSec - targetSec) <
      Math.abs(frames[lo].timestampSec - targetSec)
  ) {
    return frames[lo - 1];
  }
  return frames[lo];
}

function classifyDirection(vx: number, vy: number): VelocityVector2D["directionLabel"] {
  const mag = Math.hypot(vx, vy);
  if (mag < 0.08) return "stationary";
  // Screen y increases downward: vy < 0 means moving UP
  const deg = (Math.atan2(-vy, vx) * 180) / Math.PI;
  if (deg >= -22.5 && deg < 22.5) return "right";
  if (deg >= 22.5 && deg < 67.5) return "up_right";
  if (deg >= 67.5 && deg < 112.5) return "up";
  if (deg >= 112.5 && deg < 157.5) return "up_left";
  if (deg >= 157.5 || deg < -157.5) return "left";
  if (deg >= -157.5 && deg < -112.5) return "down_left";
  if (deg >= -112.5 && deg < -67.5) return "down";
  return "down_right";
}

function computeVelocity(
  p1: Point2D | null | undefined,
  t1: number,
  p2: Point2D | null | undefined,
  t2: number,
  bodyScale: number
): VelocityVector2D {
  const dt = t2 - t1;
  if (
    !p1 ||
    !p2 ||
    dt <= 0.005 ||
    p1.status === "missing" ||
    p1.status === "out_of_frame" ||
    p2.status === "missing" ||
    p2.status === "out_of_frame"
  ) {
    return { vx: 0, vy: 0, magnitude: 0, directionLabel: "stationary" };
  }
  const scale = Math.max(0.25, bodyScale || 0.7);
  const vx = round3((p2.x - p1.x) / (dt * scale));
  const vy = round3((p2.y - p1.y) / (dt * scale));
  const magnitude = round3(Math.hypot(vx, vy));
  return {
    vx,
    vy,
    magnitude,
    directionLabel: classifyDirection(vx, vy),
  };
}

function describeVelocitySummary(
  leftW: VelocityVector2D,
  rightW: VelocityVector2D,
  hip: VelocityVector2D
): string {
  const parts: string[] = [];
  if (rightW.directionLabel !== "stationary") {
    parts.push(`right hand moving ${rightW.directionLabel} (${rightW.magnitude.toFixed(2)} bh/s)`);
  }
  if (leftW.directionLabel !== "stationary") {
    parts.push(`left hand moving ${leftW.directionLabel} (${leftW.magnitude.toFixed(2)} bh/s)`);
  }
  if (hip.directionLabel !== "stationary") {
    parts.push(`hips shifting ${hip.directionLabel}`);
  }
  return parts.length > 0 ? parts.join("; ") : "settled/minimal motion";
}

function stripSequentialMotionClause(raw?: string | null): string {
  const trimmed = (raw || "").trim();
  if (!trimmed || /^(?:out_of_frame|none|n\/a)$/i.test(trimmed)) return "";
  return trimmed
    .split(/\s*(?:,?\s*\bthen\b|\bfollowed\s+by\b|\btransitioning\s+(?:in)?to\b|->|→)/i)[0]
    .replace(/\(\s*\d+(?:\.\d+)?(?:\s*[-–]\s*\d+(?:\.\d+)?)?s\s*\)/gi, "")
    .replace(/\(\s*\)/g, "")
    .replace(/\s{2,}/g, " ")
    .replace(/[,;:\-–—\s.]+$/g, "")
    .trim();
}

function summarizeStaticPoseFromLandmarks(
  frame: CachedMotionFrame,
  seg: DanceSegment | null
): string {
  const lw = frame.landmarks.left_wrist;
  const rw = frame.landmarks.right_wrist;
  const ls = frame.landmarks.left_shoulder;
  const rs = frame.landmarks.right_shoulder;
  const parts: string[] = [
    `Facing ${frame.bodyFacing}`,
    `supporting leg: ${frame.supportingLeg}`,
  ];
  if (rw && rs && rw.status !== "missing") {
    const pos = rw.y < rs.y - 0.05 ? "raised above shoulder" : rw.y < rs.y + 0.12 ? "at chest/shoulder height" : "lowered near hip/waist";
    parts.push(`right wrist ${pos}`);
  }
  if (lw && ls && lw.status !== "missing") {
    const pos = lw.y < ls.y - 0.05 ? "raised above shoulder" : lw.y < ls.y + 0.12 ? "at chest/shoulder height" : "lowered near hip/waist";
    parts.push(`left wrist ${pos}`);
  }
  if (seg) {
    const hips = stripSequentialMotionClause(seg.hips);
    const knees = stripSequentialMotionClause(seg.knees);
    const footwork = stripSequentialMotionClause(seg.footwork);
    if (hips) parts.push(`hips: ${hips}`);
    if (knees) parts.push(`knees: ${knees}`);
    if (footwork) parts.push(`feet/stance: ${footwork}`);
  }
  if (frame.headRollDeg !== null) {
    const tilt =
      Math.abs(frame.headRollDeg) < 4
        ? "head level"
        : frame.headRollDeg > 0
          ? `head tilted ${Math.round(Math.abs(frame.headRollDeg))}° right`
          : `head tilted ${Math.round(Math.abs(frame.headRollDeg))}° left`;
    parts.push(tilt);
  }
  if (seg) {
    parts.push(`expression: ${seg.facialExpression}`);
  }
  return parts.join(" | ");
}

/**
 * Resolves ONE canonical MotionAnchor at `timestampSec` for `trendId`.
 * Uses cached MediaPipe 2D motion dataset when available, falling back safely
 * to Stage 1 boundary metadata (never fabricating unverified poses).
 */
export function resolveMotionAnchorAt(
  trendId: TikTokTrendPresetId,
  timestampSec: number,
  options: MotionAnchorResolverOptions = {}
): ResolvedMotionAnchor {
  const source: DanceTrendSource | null = getDanceSourceById(trendId);
  const maxDur = source?.sourceDurationSec ?? Math.max(0, timestampSec);
  const clampedT = round3(Math.max(0, Math.min(maxDur, timestampSec)));
  const anchorId = `anchor-${clampedT.toFixed(3)}s`;
  const seg = getDanceSegmentAt(trendId, clampedT);

  const offsetsMs = options.windowOffsetsMs ?? DEFAULT_OFFSETS_MS;
  const searchRadius = options.fallbackSearchRadiusSec ?? 0.08;
  const minConf = options.minConfidenceThreshold ?? 0.55;

  const dataset = loadCachedMotionDataset(trendId, options.cacheRootDir);

  if (!dataset) {
    // Graceful Stage 1 boundary fallback (no fabricated landmarks)
    const zeroVel: VelocityVector2D = {
      vx: 0,
      vy: 0,
      magnitude: 0,
      directionLabel: "stationary",
    };
    return {
      id: anchorId,
      trendId,
      timestampSec: clampedT,
      sourceFrameIndex: -1,
      sourceFrameTimestampSec: clampedT,
      timestampErrorSec: 0,
      staticPose: seg
        ? `${seg.torso} | Footwork: ${seg.footwork} | Expression: ${seg.facialExpression}`
        : null,
      segmentId: seg?.segmentId ?? null,
      bodyLandmarks: {},
      handLandmarks: { left: [], right: [] },
      headOrientation: { yawDeg: null, pitchDeg: null, rollDeg: null },
      bodyFacing: "unknown",
      supportingLeg: source?.framing === "medium_upper_body" ? "out_of_frame" : "unknown",
      incomingMotion: {
        leftWrist: zeroVel,
        rightWrist: zeroVel,
        hipCenter: zeroVel,
        summary: "motion cache unavailable (Stage 1 fallback)",
      },
      outgoingMotion: {
        leftWrist: zeroVel,
        rightWrist: zeroVel,
        hipCenter: zeroVel,
        summary: "motion cache unavailable (Stage 1 fallback)",
      },
      motionWindow: [],
      confidence: {
        poseConfidence: 0.35,
        handConfidence: 0,
        trackingConfidence: 0,
        motionConfidence: 0,
      },
      occludedJoints: [],
      requiresManualReview: true,
      extractionMethod: "stage1_boundary_fallback",
    };
  }

  let centerFrame = findNearestFrame(dataset.frames, clampedT);
  if (centerFrame.trackingConfidence < minConf && searchRadius > 0) {
    let best = centerFrame;
    for (const fr of dataset.frames) {
      if (Math.abs(fr.timestampSec - clampedT) <= searchRadius) {
        if (fr.trackingConfidence > best.trackingConfidence) {
          best = fr;
        }
      }
    }
    centerFrame = best;
  }

  const motionWindow: MotionWindowSample[] = offsetsMs.map((offsetMs) => {
    const reqSec = round3(Math.max(0, Math.min(maxDur, clampedT + offsetMs / 1000)));
    const fr = findNearestFrame(dataset.frames, reqSec);
    return {
      offsetMs,
      requestedSec: reqSec,
      sourceFrameIndex: fr.frameIndex,
      sourceTimestampSec: fr.timestampSec,
      hipCenter: fr.landmarks.hip_center ?? null,
      leftWrist: fr.landmarks.left_wrist ?? null,
      rightWrist: fr.landmarks.right_wrist ?? null,
      leftKnee: fr.landmarks.left_knee ?? null,
      rightKnee: fr.landmarks.right_knee ?? null,
      trackingConfidence: fr.trackingConfidence,
    };
  });

  // Incoming motion: [T - 100ms -> T] (or earliest available before T)
  const prevSample =
    motionWindow.find((s) => s.offsetMs === -100) ?? motionWindow[0];
  const nextSample =
    motionWindow.find((s) => s.offsetMs === 100) ??
    motionWindow[motionWindow.length - 1];

  const bodyScale = centerFrame.subjectHeightNorm || 0.7;
  const inLeftW = computeVelocity(
    prevSample.leftWrist,
    prevSample.sourceTimestampSec,
    centerFrame.landmarks.left_wrist,
    centerFrame.timestampSec,
    bodyScale
  );
  const inRightW = computeVelocity(
    prevSample.rightWrist,
    prevSample.sourceTimestampSec,
    centerFrame.landmarks.right_wrist,
    centerFrame.timestampSec,
    bodyScale
  );
  const inHip = computeVelocity(
    prevSample.hipCenter,
    prevSample.sourceTimestampSec,
    centerFrame.landmarks.hip_center,
    centerFrame.timestampSec,
    bodyScale
  );

  const outLeftW = computeVelocity(
    centerFrame.landmarks.left_wrist,
    centerFrame.timestampSec,
    nextSample.leftWrist,
    nextSample.sourceTimestampSec,
    bodyScale
  );
  const outRightW = computeVelocity(
    centerFrame.landmarks.right_wrist,
    centerFrame.timestampSec,
    nextSample.rightWrist,
    nextSample.sourceTimestampSec,
    bodyScale
  );
  const outHip = computeVelocity(
    centerFrame.landmarks.hip_center,
    centerFrame.timestampSec,
    nextSample.hipCenter,
    nextSample.sourceTimestampSec,
    bodyScale
  );

  const handPts = [...centerFrame.leftHand, ...centerFrame.rightHand];
  const handConfidence =
    handPts.length > 0
      ? round3(
          handPts.reduce((acc, p) => acc + p.visibility, 0) / handPts.length
        )
      : 0;
  const poseConfidence = round3(centerFrame.trackingConfidence);
  const motionConfidence = round3(
    Math.min(
      poseConfidence,
      prevSample.trackingConfidence,
      nextSample.trackingConfidence
    )
  );
  const tsError = round3(Math.abs(centerFrame.timestampSec - clampedT));

  return {
    id: anchorId,
    trendId,
    timestampSec: clampedT,
    sourceFrameIndex: centerFrame.frameIndex,
    sourceFrameTimestampSec: centerFrame.timestampSec,
    timestampErrorSec: tsError,
    staticPose: summarizeStaticPoseFromLandmarks(centerFrame, seg),
    segmentId: seg?.segmentId ?? null,
    bodyLandmarks: centerFrame.landmarks,
    handLandmarks: {
      left: centerFrame.leftHand,
      right: centerFrame.rightHand,
    },
    headOrientation: {
      yawDeg: centerFrame.headYawDeg,
      pitchDeg: centerFrame.headPitchDeg,
      rollDeg: centerFrame.headRollDeg,
    },
    bodyFacing: centerFrame.bodyFacing,
    supportingLeg: centerFrame.supportingLeg,
    incomingMotion: {
      leftWrist: inLeftW,
      rightWrist: inRightW,
      hipCenter: inHip,
      summary: describeVelocitySummary(inLeftW, inRightW, inHip),
    },
    outgoingMotion: {
      leftWrist: outLeftW,
      rightWrist: outRightW,
      hipCenter: outHip,
      summary: describeVelocitySummary(outLeftW, outRightW, outHip),
    },
    motionWindow,
    confidence: {
      poseConfidence,
      handConfidence,
      trackingConfidence: poseConfidence,
      motionConfidence,
    },
    occludedJoints: centerFrame.occludedJoints,
    requiresManualReview:
      poseConfidence < minConf ||
      tsError > 0.05 ||
      centerFrame.occludedJoints.length >= 6,
    extractionMethod: "mediapipe_cached_2d",
  };
}

/**
 * Hydrates all shared PoseAnchors in a DanceCampaignPlan with ResolvedMotionAnchors
 * while strictly preserving 1-to-1 shared anchor identity (`endPoseAnchorId === next.startPoseAnchorId`).
 */
export function resolveAllPlanMotionAnchors(
  plan: DanceCampaignPlan,
  options: MotionAnchorResolverOptions = {}
): Readonly<Record<string, ResolvedMotionAnchor>> {
  const resolved: Record<string, ResolvedMotionAnchor> = {};
  const anchors: PoseAnchor[] = Object.values(plan.poseAnchors);
  for (const anchor of anchors) {
    resolved[anchor.anchorId] = resolveMotionAnchorAt(
      plan.trendId,
      anchor.timestampSec,
      options
    );
  }
  return Object.freeze(resolved);
}

