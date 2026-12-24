import type { Point2D } from "./motion-anchor-resolver";
import type { RetargetedPoseResult } from "./pose-retargeter";

// ============================================================================
// Phase 2B.5 — Deterministic Pose QA & Cross-Look Transition Anchor QA
// Evaluates extracted landmarks of a generated Step 3 image against Xu's
// retargeted target skeleton using configurable thresholds.
// Never uses missing/occluded landmarks as evidence of PASS.
// ============================================================================

export type PoseQaStatus = "PASS" | "WARNING" | "FAIL" | "NOT_VERIFIABLE";

export interface PoseQaThresholds {
  /** Max hip center deviation in normalized frame width (default 0.02 = 2%) */
  maxHipCenterDevWidth: number;
  /** Max subject scale deviation (default 0.03 = 3%) */
  maxSubjectScaleDev: number;
  /** Max head tilt deviation in degrees (default 8) */
  maxHeadTiltDeg: number;
  /** Max shoulder line angle deviation in degrees (default 8) */
  maxShoulderAngleDeg: number;
  /** Max elbow angle deviation in degrees (default 15) */
  maxElbowAngleDeg: number;
  /** Max knee angle deviation in degrees (default 15) */
  maxKneeAngleDeg: number;
  /** Max wrist position deviation as fraction of body height (default 0.05 = 5%) */
  maxWristDevBodyHeight: number;
  /** Max ankle position deviation as fraction of body height (default 0.04 = 4%) */
  maxAnkleDevBodyHeight: number;
  /** Minimum visibility required to judge a landmark (default 0.5) */
  minVisibilityToJudge: number;
}

export const DEFAULT_POSE_QA_THRESHOLDS: Readonly<PoseQaThresholds> =
  Object.freeze({
    maxHipCenterDevWidth: 0.02,
    maxSubjectScaleDev: 0.03,
    maxHeadTiltDeg: 8,
    maxShoulderAngleDeg: 8,
    maxElbowAngleDeg: 15,
    maxKneeAngleDeg: 15,
    maxWristDevBodyHeight: 0.05,
    maxAnkleDevBodyHeight: 0.04,
    minVisibilityToJudge: 0.5,
  });

export interface PoseMetricCheck {
  metric: string;
  status: PoseQaStatus;
  measuredDelta: number | null;
  threshold: number;
  unit: string;
  note: string;
}

export interface DeterministicPoseQaReport {
  overallStatus: PoseQaStatus;
  poseScore: number; // 0..100
  landmarkCoverage: number; // 0..1
  leftRightMismatch: boolean;
  checks: readonly PoseMetricCheck[];
  criticalIssues: readonly string[];
  warnings: readonly string[];
  requiresRegeneration: boolean;
  suggestedCorrection: string;
}

function isUsable(pt: Point2D | undefined, minVis: number): pt is Point2D {
  return Boolean(
    pt &&
      pt.status !== "missing" &&
      pt.status !== "occluded" &&
      pt.status !== "out_of_frame" &&
      pt.visibility >= minVis
  );
}

function jointAngle(a?: Point2D, b?: Point2D, c?: Point2D, minVis = 0.5): number | null {
  if (!isUsable(a, minVis) || !isUsable(b, minVis) || !isUsable(c, minVis)) {
    return null;
  }
  const v1x = a.x - b.x;
  const v1y = a.y - b.y;
  const v2x = c.x - b.x;
  const v2y = c.y - b.y;
  const l1 = Math.hypot(v1x, v1y);
  const l2 = Math.hypot(v2x, v2y);
  if (l1 < 1e-4 || l2 < 1e-4) return null;
  const dot = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (l1 * l2)));
  return (Math.acos(dot) * 180) / Math.PI;
}

function shortestAngleDeltaDeg(a: number, b: number): number {
  const diff = (((a - b) % 360) + 540) % 360 - 180;
  return Math.abs(diff);
}

function classifyDelta(delta: number, threshold: number): PoseQaStatus {
  if (delta <= threshold) return "PASS";
  if (delta <= threshold * 1.6) return "WARNING";
  return "FAIL";
}

export function evaluateDeterministicPoseQa(params: {
  observedLandmarks: Readonly<Record<string, Point2D>>;
  observedSubjectScaleRatio?: number | null;
  observedHeadRollDeg?: number | null;
  target: RetargetedPoseResult;
  thresholds?: Partial<PoseQaThresholds>;
}): DeterministicPoseQaReport {
  const th: PoseQaThresholds = {
    ...DEFAULT_POSE_QA_THRESHOLDS,
    ...(params.thresholds ?? {}),
  };
  const obs = params.observedLandmarks;
  const tgt = params.target.targetSkeleton;
  const bodyH = Math.max(0.3, params.target.normalizedPlacement.subjectScaleRatio);

  const expectedJoints =
    params.target.framing === "full_body"
      ? [
          "nose",
          "left_shoulder",
          "right_shoulder",
          "left_elbow",
          "right_elbow",
          "left_wrist",
          "right_wrist",
          "left_hip",
          "right_hip",
          "left_knee",
          "right_knee",
          "left_ankle",
          "right_ankle",
        ]
      : [
          "nose",
          "left_shoulder",
          "right_shoulder",
          "left_elbow",
          "right_elbow",
          "left_wrist",
          "right_wrist",
          "left_hip",
          "right_hip",
        ];

  const visibleCount = expectedJoints.filter((k) =>
    isUsable(obs[k], th.minVisibilityToJudge)
  ).length;
  const landmarkCoverage = Math.round((visibleCount / expectedJoints.length) * 1000) / 1000;

  const checks: PoseMetricCheck[] = [];
  const criticalIssues: string[] = [];
  const warnings: string[] = [];

  // 1) Left/Right anatomical swap check (front-facing expected: right_shoulder.x < left_shoulder.x in viewer coords)
  let leftRightMismatch = false;
  if (
    isUsable(obs.left_shoulder, th.minVisibilityToJudge) &&
    isUsable(obs.right_shoulder, th.minVisibilityToJudge) &&
    isUsable(tgt.left_shoulder, 0.3) &&
    isUsable(tgt.right_shoulder, 0.3)
  ) {
    const tgtSign = Math.sign(tgt.left_shoulder.x - tgt.right_shoulder.x);
    const obsSign = Math.sign(obs.left_shoulder.x - obs.right_shoulder.x);
    if (tgtSign !== 0 && obsSign !== 0 && tgtSign !== obsSign) {
      leftRightMismatch = true;
      criticalIssues.push(
        "Phát hiện đảo trái/phải giải phẫu (left/right shoulder mirror mismatch)."
      );
    }
  }

  // 2) Hip center deviation
  if (isUsable(obs.hip_center, th.minVisibilityToJudge) && tgt.hip_center) {
    const d = Math.abs(obs.hip_center.x - tgt.hip_center.x);
    const status = classifyDelta(d, th.maxHipCenterDevWidth);
    checks.push({
      metric: "hip_center_x",
      status,
      measuredDelta: Math.round(d * 10000) / 100,
      threshold: th.maxHipCenterDevWidth * 100,
      unit: "% frame width",
      note: status === "PASS" ? "Hip X aligned" : `Hip center lệch ${(d * 100).toFixed(1)}% khung`,
    });
  } else {
    checks.push({
      metric: "hip_center_x",
      status: "NOT_VERIFIABLE",
      measuredDelta: null,
      threshold: th.maxHipCenterDevWidth * 100,
      unit: "% frame width",
      note: "Hip landmark occluded or missing",
    });
  }

  // 3) Subject scale deviation
  if (
    typeof params.observedSubjectScaleRatio === "number" &&
    Number.isFinite(params.observedSubjectScaleRatio)
  ) {
    const d = Math.abs(
      params.observedSubjectScaleRatio -
        params.target.normalizedPlacement.subjectScaleRatio
    );
    const status = classifyDelta(d, th.maxSubjectScaleDev);
    checks.push({
      metric: "subject_scale",
      status,
      measuredDelta: Math.round(d * 10000) / 100,
      threshold: th.maxSubjectScaleDev * 100,
      unit: "%",
      note: status === "PASS" ? "Subject scale consistent" : `Lệch tỷ lệ chiều cao ${(d * 100).toFixed(1)}%`,
    });
  }

  // 4) Shoulder angle deviation
  if (
    isUsable(obs.left_shoulder, th.minVisibilityToJudge) &&
    isUsable(obs.right_shoulder, th.minVisibilityToJudge) &&
    params.target.targetJointAnglesDeg.shoulderLine !== null
  ) {
    const obsAngle =
      (Math.atan2(
        obs.left_shoulder.y - obs.right_shoulder.y,
        obs.left_shoulder.x - obs.right_shoulder.x
      ) *
        180) /
      Math.PI;
    const d = shortestAngleDeltaDeg(
      obsAngle,
      params.target.targetJointAnglesDeg.shoulderLine
    );
    const status = classifyDelta(d, th.maxShoulderAngleDeg);
    checks.push({
      metric: "shoulder_angle",
      status,
      measuredDelta: Math.round(d * 10) / 10,
      threshold: th.maxShoulderAngleDeg,
      unit: "deg",
      note: status === "PASS" ? "Shoulder alignment matches" : `Lệch góc vai ${d.toFixed(1)}°`,
    });
  }

  // 5) Head tilt deviation
  if (
    typeof params.observedHeadRollDeg === "number" &&
    params.target.targetJointAnglesDeg.headRoll !== null
  ) {
    const d = shortestAngleDeltaDeg(
      params.observedHeadRollDeg,
      params.target.targetJointAnglesDeg.headRoll
    );
    const status = classifyDelta(d, th.maxHeadTiltDeg);
    checks.push({
      metric: "head_tilt",
      status,
      measuredDelta: Math.round(d * 10) / 10,
      threshold: th.maxHeadTiltDeg,
      unit: "deg",
      note: status === "PASS" ? "Head tilt matches" : `Lệch độ nghiêng đầu ${d.toFixed(1)}°`,
    });
  }

  // 6) Elbow angles
  for (const side of ["left", "right"] as const) {
    const tgtAng =
      side === "left"
        ? params.target.targetJointAnglesDeg.leftElbow
        : params.target.targetJointAnglesDeg.rightElbow;
    const obsAng = jointAngle(
      obs[`${side}_shoulder`],
      obs[`${side}_elbow`],
      obs[`${side}_wrist`],
      th.minVisibilityToJudge
    );
    if (tgtAng !== null && obsAng !== null) {
      const d = Math.abs(obsAng - tgtAng);
      const status = classifyDelta(d, th.maxElbowAngleDeg);
      checks.push({
        metric: `${side}_elbow_angle`,
        status,
        measuredDelta: Math.round(d * 10) / 10,
        threshold: th.maxElbowAngleDeg,
        unit: "deg",
        note: status === "PASS" ? `${side} elbow matches` : `${side} elbow lệch ${d.toFixed(1)}°`,
      });
    }
  }

  // 7) Wrist position deviations (normalized by body height)
  for (const side of ["left", "right"] as const) {
    const ow = obs[`${side}_wrist`];
    const tw = tgt[`${side}_wrist`];
    if (isUsable(ow, th.minVisibilityToJudge) && tw) {
      const d = Math.hypot(ow.x - tw.x, ow.y - tw.y) / bodyH;
      const status = classifyDelta(d, th.maxWristDevBodyHeight);
      checks.push({
        metric: `${side}_wrist_pos`,
        status,
        measuredDelta: Math.round(d * 10000) / 100,
        threshold: th.maxWristDevBodyHeight * 100,
        unit: "% body height",
        note: status === "PASS" ? `${side} wrist matches` : `${side} wrist lệch ${(d * 100).toFixed(1)}% body height`,
      });
    }
  }

  // 8) Knee angles & Ankle positions (full_body only)
  if (params.target.framing === "full_body") {
    for (const side of ["left", "right"] as const) {
      const tgtK =
        side === "left"
          ? params.target.targetJointAnglesDeg.leftKnee
          : params.target.targetJointAnglesDeg.rightKnee;
      const obsK = jointAngle(
        obs[`${side}_hip`],
        obs[`${side}_knee`],
        obs[`${side}_ankle`],
        th.minVisibilityToJudge
      );
      if (tgtK !== null && obsK !== null) {
        const d = Math.abs(obsK - tgtK);
        const status = classifyDelta(d, th.maxKneeAngleDeg);
        checks.push({
          metric: `${side}_knee_angle`,
          status,
          measuredDelta: Math.round(d * 10) / 10,
          threshold: th.maxKneeAngleDeg,
          unit: "deg",
          note: status === "PASS" ? `${side} knee matches` : `${side} knee lệch ${d.toFixed(1)}°`,
        });
      }
      const oa = obs[`${side}_ankle`];
      const ta = tgt[`${side}_ankle`];
      if (isUsable(oa, th.minVisibilityToJudge) && ta) {
        const d = Math.hypot(oa.x - ta.x, oa.y - ta.y) / bodyH;
        const status = classifyDelta(d, th.maxAnkleDevBodyHeight);
        checks.push({
          metric: `${side}_ankle_pos`,
          status,
          measuredDelta: Math.round(d * 10000) / 100,
          threshold: th.maxAnkleDevBodyHeight * 100,
          unit: "% body height",
          note: status === "PASS" ? `${side} ankle matches` : `${side} ankle lệch ${(d * 100).toFixed(1)}% body height`,
        });
      }
    }
  }

  const judged = checks.filter((c) => c.status !== "NOT_VERIFIABLE");
  const failChecks = judged.filter((c) => c.status === "FAIL");
  const warnChecks = judged.filter((c) => c.status === "WARNING");

  for (const fc of failChecks) criticalIssues.push(fc.note);
  for (const wc of warnChecks) warnings.push(wc.note);

  let overallStatus: PoseQaStatus;
  if (judged.length === 0 || landmarkCoverage < 0.45) {
    overallStatus = "NOT_VERIFIABLE";
    warnings.push(
      `Thiếu landmark nhìn thấy (${Math.round(landmarkCoverage * 100)}%) — không dùng landmark thiếu để chấm PASS.`
    );
  } else if (leftRightMismatch || failChecks.length > 0) {
    overallStatus = "FAIL";
  } else if (warnChecks.length > 0) {
    overallStatus = "WARNING";
  } else {
    overallStatus = "PASS";
  }

  const scoreBase =
    judged.length > 0
      ? Math.round(
          ((judged.filter((c) => c.status === "PASS").length +
            0.6 * warnChecks.length) /
            judged.length) *
            100
        )
      : 0;
  const poseScore = leftRightMismatch ? Math.min(40, scoreBase) : scoreBase;

  const suggestedCorrection =
    criticalIssues.length > 0
      ? `Adjust pose to match target dance anchor (${params.target.anchorId}): ${criticalIssues.join("; ")}.`
      : warnings.length > 0
        ? `Minor pose refinement: ${warnings.join("; ")}.`
        : "";

  return {
    overallStatus,
    poseScore,
    landmarkCoverage,
    leftRightMismatch,
    checks,
    criticalIssues,
    warnings,
    requiresRegeneration: overallStatus === "FAIL",
    suggestedCorrection,
  };
}

