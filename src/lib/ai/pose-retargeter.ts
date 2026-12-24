import type { Point2D, ResolvedMotionAnchor } from "./motion-anchor-resolver";

// ============================================================================
// Phase 2B.3 — PoseRetargeter (Source Dancer -> KOC Xu 1m67/48kg Proportions)
// Preserves Xu's body proportions & stationary 9:16 room camera while copying
// ONLY joint angles, limb directions, and relative horizontal/vertical trajectory.
// ============================================================================

export interface XuProportionProfile {
  heightCm: number;
  weightKg: number;
  /** Target vertical figure height ratio in 9:16 room frame (full_body vs medium_upper_body) */
  fullBodyHeightRatio: number;
  mediumUpperHeightRatio: number;
  /** Normalized floor contact Y in Xu's stationary 9:16 room frame (~0.91) */
  floorYNorm: number;
  /** Shoulder-to-height ratio (Xu's slender 1m67/48kg build) */
  shoulderWidthRatio: number;
  hipWidthRatio: number;
  upperArmRatio: number;
  forearmRatio: number;
  thighRatio: number;
  shinRatio: number;
  torsoRatio: number;
}

export const DEFAULT_XU_PROPORTIONS: Readonly<XuProportionProfile> = Object.freeze({
  heightCm: 167,
  weightKg: 48,
  fullBodyHeightRatio: 0.78,
  mediumUpperHeightRatio: 0.92,
  floorYNorm: 0.91,
  shoulderWidthRatio: 0.215,
  hipWidthRatio: 0.175,
  upperArmRatio: 0.17,
  forearmRatio: 0.155,
  thighRatio: 0.245,
  shinRatio: 0.24,
  torsoRatio: 0.285,
});

export interface RetargetedPoseResult {
  anchorId: string;
  framing: "full_body" | "medium_upper_body";
  /** Target skeleton joints in normalized 9:16 Xu frame coordinates [0..1] */
  targetSkeleton: Readonly<Record<string, Point2D>>;
  /** Joint angles in degrees computed from source skeleton */
  targetJointAnglesDeg: {
    leftElbow: number | null;
    rightElbow: number | null;
    leftKnee: number | null;
    rightKnee: number | null;
    shoulderLine: number | null;
    torsoLean: number | null;
    headRoll: number | null;
  };
  normalizedPlacement: {
    hipCenterX: number;
    hipCenterY: number;
    subjectScaleRatio: number;
    floorContactY: number | null;
    withinSafeFraming: boolean;
  };
  /** Concise English pose directive for Agent 03b (Step 3 image prompt) */
  imagePoseDirective: string;
  /** Explicit 2D technical limitations (never claims 3D recovery from 2D landmarks) */
  limitations: readonly string[];
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function unitVec(a: Point2D | undefined, b: Point2D | undefined): { dx: number; dy: number } | null {
  if (
    !a ||
    !b ||
    a.status === "missing" ||
    a.status === "out_of_frame" ||
    b.status === "missing" ||
    b.status === "out_of_frame"
  ) {
    return null;
  }
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-4) return null;
  return { dx: dx / len, dy: dy / len };
}

function angleDeg(
  a: Point2D | undefined,
  b: Point2D | undefined,
  c: Point2D | undefined
): number | null {
  const v1 = unitVec(b, a);
  const v2 = unitVec(b, c);
  if (!v1 || !v2) return null;
  const dot = clamp(v1.dx * v2.dx + v1.dy * v2.dy, -1, 1);
  return Math.round((Math.acos(dot) * 180) / Math.PI);
}

/**
 * Retargets a ResolvedMotionAnchor from the source dancer to KOC Xu's 1m67/48kg proportions
 * inside her stationary 9:16 apartment camera framing.
 * Preserves relative horizontal trajectory (never forces every look back to X=50%).
 */
export function retargetMotionAnchorToXu(params: {
  anchor: ResolvedMotionAnchor;
  framing: "full_body" | "medium_upper_body";
  /** Reference initial hip X of the source dancer at t=0 so relative offset is preserved */
  sourceOriginHipX?: number;
  xuProfile?: XuProportionProfile;
  /** True when Xu's outfit does NOT include a hat/beanie (keeps temple-side trajectory) */
  outfitHasNoHat?: boolean;
}): RetargetedPoseResult {
  const {
    anchor,
    framing,
    sourceOriginHipX = 0.5,
    xuProfile = DEFAULT_XU_PROPORTIONS,
    outfitHasNoHat = true,
  } = params;

  const src = anchor.bodyLandmarks;
  const targetH =
    framing === "full_body"
      ? xuProfile.fullBodyHeightRatio
      : xuProfile.mediumUpperHeightRatio;

  // Preserve relative horizontal trajectory around X=0.50 within safe framing [0.36..0.64]
  const srcHipX = src.hip_center?.x ?? sourceOriginHipX;
  const relOffsetX = (srcHipX - sourceOriginHipX) * 0.85;
  const targetHipX = round3(clamp(0.5 + relOffsetX, 0.36, 0.64));

  const targetHipY =
    framing === "full_body"
      ? round3(xuProfile.floorYNorm - targetH * (xuProfile.thighRatio + xuProfile.shinRatio))
      : 0.78;

  const targetSkeleton: Record<string, Point2D> = {};
  const setJoint = (name: string, x: number, y: number, srcPt?: Point2D) => {
    targetSkeleton[name] = {
      x: round3(clamp(x, 0.04, 0.96)),
      y: round3(clamp(y, 0.04, 0.96)),
      visibility: srcPt?.visibility ?? 0.85,
      status: srcPt?.status ?? "inferred",
    };
  };

  setJoint("hip_center", targetHipX, targetHipY, src.hip_center);

  // Torso direction from hip_center -> shoulder_center
  const torsoDir = unitVec(src.hip_center, src.shoulder_center) ?? { dx: 0, dy: -1 };
  const torsoLen = targetH * xuProfile.torsoRatio;
  const shCenterX = targetHipX + torsoDir.dx * torsoLen;
  const shCenterY = targetHipY + torsoDir.dy * torsoLen;
  setJoint("shoulder_center", shCenterX, shCenterY, src.shoulder_center);

  // Shoulders & Hips width locked to Xu's slender build
  const shDir = unitVec(src.right_shoulder, src.left_shoulder) ?? { dx: 1, dy: 0 };
  const halfSh = (targetH * xuProfile.shoulderWidthRatio) / 2;
  setJoint("right_shoulder", shCenterX - shDir.dx * halfSh, shCenterY - shDir.dy * halfSh, src.right_shoulder);
  setJoint("left_shoulder", shCenterX + shDir.dx * halfSh, shCenterY + shDir.dy * halfSh, src.left_shoulder);

  const hipDir = unitVec(src.right_hip, src.left_hip) ?? { dx: 1, dy: 0 };
  const halfHip = (targetH * xuProfile.hipWidthRatio) / 2;
  setJoint("right_hip", targetHipX - hipDir.dx * halfHip, targetHipY - hipDir.dy * halfHip, src.right_hip);
  setJoint("left_hip", targetHipX + hipDir.dx * halfHip, targetHipY + hipDir.dy * halfHip, src.left_hip);

  // Head / nose
  const neckDir = unitVec(src.shoulder_center, src.nose) ?? { dx: 0, dy: -1 };
  const neckLen = targetH * 0.11;
  setJoint("nose", shCenterX + neckDir.dx * neckLen, shCenterY + neckDir.dy * neckLen, src.nose);

  // Arms: preserve exact joint limb directions with Xu's arm lengths
  const upperArmLen = targetH * xuProfile.upperArmRatio;
  const forearmLen = targetH * xuProfile.forearmRatio;

  for (const side of ["left", "right"] as const) {
    const sh = targetSkeleton[`${side}_shoulder`];
    const dUpper = unitVec(src[`${side}_shoulder`], src[`${side}_elbow`]);
    if (dUpper) {
      const ex = sh.x + dUpper.dx * upperArmLen;
      const ey = sh.y + dUpper.dy * upperArmLen;
      setJoint(`${side}_elbow`, ex, ey, src[`${side}_elbow`]);
      const dFore = unitVec(src[`${side}_elbow`], src[`${side}_wrist`]);
      if (dFore) {
        setJoint(`${side}_wrist`, ex + dFore.dx * forearmLen, ey + dFore.dy * forearmLen, src[`${side}_wrist`]);
      }
    }
  }

  // Legs: ONLY for full_body framing (strictly out_of_frame for medium_upper_body)
  let floorContactY: number | null = null;
  if (framing === "full_body") {
    const thighLen = targetH * xuProfile.thighRatio;
    const shinLen = targetH * xuProfile.shinRatio;
    let lowestAnkleY = 0;

    for (const side of ["left", "right"] as const) {
      const hip = targetSkeleton[`${side}_hip`];
      const dThigh = unitVec(src[`${side}_hip`], src[`${side}_knee`]);
      if (dThigh) {
        const kx = hip.x + dThigh.dx * thighLen;
        const ky = hip.y + dThigh.dy * thighLen;
        setJoint(`${side}_knee`, kx, ky, src[`${side}_knee`]);
        const dShin = unitVec(src[`${side}_knee`], src[`${side}_ankle`]);
        if (dShin) {
          const ax = kx + dShin.dx * shinLen;
          const ay = Math.min(xuProfile.floorYNorm, ky + dShin.dy * shinLen);
          setJoint(`${side}_ankle`, ax, ay, src[`${side}_ankle`]);
          if (ay > lowestAnkleY) lowestAnkleY = ay;
        }
      }
    }
    floorContactY = lowestAnkleY > 0 ? round3(lowestAnkleY) : xuProfile.floorYNorm;
  }

  const shoulderLineDeg =
    src.right_shoulder && src.left_shoulder
      ? Math.round(
          (Math.atan2(
            src.left_shoulder.y - src.right_shoulder.y,
            src.left_shoulder.x - src.right_shoulder.x
          ) *
            180) /
            Math.PI
        )
      : null;

  const torsoLeanDeg = Math.round(
    (Math.atan2(torsoDir.dx, -torsoDir.dy) * 180) / Math.PI
  );

  const jointAngles = {
    leftElbow: angleDeg(src.left_shoulder, src.left_elbow, src.left_wrist),
    rightElbow: angleDeg(src.right_shoulder, src.right_elbow, src.right_wrist),
    leftKnee:
      framing === "full_body"
        ? angleDeg(src.left_hip, src.left_knee, src.left_ankle)
        : null,
    rightKnee:
      framing === "full_body"
        ? angleDeg(src.right_hip, src.right_knee, src.right_ankle)
        : null,
    shoulderLine: shoulderLineDeg,
    torsoLean: torsoLeanDeg,
    headRoll: anchor.headOrientation.rollDeg,
  };

  const withinSafeFraming = Object.values(targetSkeleton).every(
    (pt) => pt.x >= 0.05 && pt.x <= 0.95 && pt.y >= 0.04 && pt.y <= 0.96
  );

  const xPlacementText =
    Math.abs(targetHipX - 0.5) <= 0.02
      ? "centered near X=50%"
      : targetHipX < 0.5
        ? `shifted naturally to X=${Math.round(targetHipX * 100)}% (slightly left of center)`
        : `shifted naturally to X=${Math.round(targetHipX * 100)}% (slightly right of center)`;

  const isStartOfDance = anchor.timestampSec <= 0.05;
  const startFrameStateNote = isStartOfDance
    ? `Start-of-Dance Opening Stance (0.00s Start Frame): poised, grounded starting position ready to begin the routine — NEVER describe her as "captured mid-dance" or "performing a TikTok dance".`
    : `Transition Start Frame (${anchor.timestampSec.toFixed(2)}s): crisp, grounded single-moment opening posture at this transition beat (incoming: ${anchor.incomingMotion.summary}; outgoing: ${anchor.outgoingMotion.summary}) — NEVER describe her as "captured mid-dance" or motion-blurred.`;

  const poseDirectiveParts = [
    `TARGET DANCE START POSE (${anchor.id} · ${anchor.timestampSec.toFixed(2)}s · ${framing}):`,
    `- Placement & Scale: Preserve Xu's 1m67/48kg slender proportions inside her stationary 9:16 tripod room, ${xPlacementText}${floorContactY ? ` with grounded floor contact at Y≈${Math.round(floorContactY * 100)}%` : ""}.`,
    `- Full Body State (upper + lower body): ${anchor.staticPose || `Facing ${anchor.bodyFacing}, supporting leg: ${anchor.supportingLeg}`}.`,
    `- Start-Frame State: ${startFrameStateNote}`,
    `- Hands Free: Both hands completely empty (NO bags, bag straps, or handheld props; preserve garment straps and footwear straps) while holding the exact opening arm/hand geometry above.`,
  ];
  if (outfitHasNoHat) {
    poseDirectiveParts.push(
      "- Headwear Note: If the dance brings hands near temples/hat-brim, keep exact temple-side hand trajectory without inventing a hat."
    );
  }

  const limitations: string[] = [
    "2D-landmark retargeting only: depth (Z-axis foreshortening) and self-occlusion during 180-degree turns cannot be recovered as true 3D pose.",
  ];
  if (anchor.occludedJoints.length > 0) {
    limitations.push(
      `Occluded joints at ${anchor.timestampSec.toFixed(2)}s: ${anchor.occludedJoints.join(", ")}.`
    );
  }
  if (anchor.extractionMethod !== "mediapipe_cached_2d") {
    limitations.push(
      "Degraded mode: motion cache unavailable, using Stage 1 boundary pose description without 2D skeleton coordinates."
    );
  }

  return {
    anchorId: anchor.id,
    framing,
    targetSkeleton: Object.freeze(targetSkeleton),
    targetJointAnglesDeg: jointAngles,
    normalizedPlacement: {
      hipCenterX: targetHipX,
      hipCenterY: targetHipY,
      subjectScaleRatio: targetH,
      floorContactY,
      withinSafeFraming,
    },
    imagePoseDirective: poseDirectiveParts.join("\n"),
    limitations: Object.freeze(limitations),
  };
}

