import type {
  AudioSilenceRemovalConfig,
  AutoEditSpeedProfile,
  AutoEditTransitionMode,
  AutoEditV2Config,
  DeliveryMode,
  MappedFinalInterval,
  ReverseMappedSourceTime,
  SceneSpeakingMode,
  SmartJumpCutConfig,
  TimeBoomerangConfig,
  TimeLapseConfig,
  TimeReverseConfig,
  TimeSpeedCurveConfig,
  TimelineOccurrenceMapping,
} from "@/types/agent";
import { resolveSceneSpeedPlan } from "./effect-registry";
import {
  computeSilenceRemovalPlan,
  mapTimeThroughSilencePlan,
} from "./audio-timeline-cuts";
import { mapProjectTimeWithInserts } from "./visual-inserts";

export { mapTimeThroughSilencePlan, mapProjectTimeWithInserts };

export interface SilenceInterval {
  startSec: number;
  endSec: number;
}

export interface TimelineSceneSpec {
  sceneNumber: number;
  rawDurationSec: number;
  trimStartSec: number;
  trimDurationSec?: number | null;
  speed: number;
  speedProfile: AutoEditSpeedProfile;
  speakingMode?: SceneSpeakingMode;
  hasAudioStream?: boolean;
  /** Optional Freeze Frame (TIME01) */
  freezeFrame?: {
    enabled: boolean;
    atSec: number;
    holdSec: number;
  };
  /** Optional Reverse (TIME02) */
  reverse?: TimeReverseConfig;
  /** Optional Boomerang (TIME03) */
  boomerang?: TimeBoomerangConfig;
  /** Optional Time-lapse (TIME05) */
  timeLapse?: TimeLapseConfig;
  /** Optional Custom Speed Curve (TIME06) */
  speedCurve?: TimeSpeedCurveConfig;
  /** Optional target FPS (default 24, used for exact Boomerang 2x - 1 frame duration) */
  targetFps?: number;
  /** Verified silence intervals from AUD12 (used to validate Freeze Frame on Veo scenes & AUD13/CUT01) */
  verifiedSilenceIntervals?: SilenceInterval[];
  /** Optional AUD13 silence removal */
  silenceRemoval?: AudioSilenceRemovalConfig;
  /** Optional CUT01 smart jump cut */
  smartJumpCut?: SmartJumpCutConfig;
  /** Optional J/L-cut requests (CUT03/CUT04) */
  jCutLeadSec?: number;
  lCutTailSec?: number;
  /** P2.2/P2.3: Optional source clip identifier (videoUrl or clipId) for duplicate detection */
  sourceClipId?: string | null;
  /** HK03: Explicit provenance of rawDurationSec */
  durationSource?: SceneDurationSource;
  durationEstimated?: boolean;
}

export interface PiecewiseSpeedSegment {
  /** Source clip start/end seconds (absolute in source clip, after trimStartSec) */
  srcStartSec: number;
  srcEndSec: number;
  /** Scene local output start/end seconds (before freeze shift) */
  outStartSec: number;
  outEndSec: number;
  speed: number;
}

export type SceneDurationSource =
  | "measured_media"
  | "motion_qa_measured"
  | "motion_qa_estimated"
  | "fallback_estimated";

export interface ComputedSceneTimeline {
  sceneNumber: number;
  sourceClipId?: string | null;
  isVeoLipSync: boolean;
  sourceStartSec: number;
  sourceEndSec: number;
  sourceEffectiveDurSec: number;
  effectiveSpeed: number;
  effectiveSpeedProfile: AutoEditSpeedProfile;
  /** HK03: Piecewise speed segments for exact speedCurve / ramp_editorial mapping */
  speedSegments?: PiecewiseSpeedSegment[];
  /** HK03: Explicit provenance of rawDurationSec */
  durationSource?: SceneDurationSource;
  durationEstimated?: boolean;
  isReversed?: boolean;
  isBoomerang?: boolean;
  freezeAtSceneSec?: number | null;
  freezeAppliedSec: number;
  sceneOutputDurSec: number;
  projectStartSec: number;
  projectEndSec: number;
  /** Real available handles before trimStartSec and after sourceEndSec */
  availableHeadHandleSec: number;
  availableTailHandleSec: number;
  /** Clamped J/L-cut values (never exceed available audio handle) */
  effectiveJCutLeadSec: number;
  effectiveLCutTailSec: number;
  warnings: string[];
}

export interface ComputedTransitionSync {
  betweenScenes: [number, number];
  videoOverlapSec: number;
  requestedAudioFadeSec: number;
  effectiveAudioFadeSec: number;
  /** Audio start offset in project timeline anchored to videoOverlapSec */
  audioNextStartProjectSec: number;
  warning?: string;
}

export interface ProjectTimelineMap {
  scenes: ComputedSceneTimeline[];
  transitions: ComputedTransitionSync[];
  effectiveTransitionMode: AutoEditTransitionMode;
  xfadeGuarded1080p?: boolean;
  forcedCutByPostStitch?: boolean;
  preLoopDurationSec: number;
  loopCount: number;
  loopSeamCrossfadeSec: number;
  totalProjectDurationSec: number;
  warnings: string[];
}

/**
 * HK03: Single shared predicate deciding whether V2 post-stitch smart editing
 * (Insert shots, Cutaways, B-roll overlays, Loop Ending >= 2x, or J/L-Cut)
 * forces FFmpeg.wasm onto the Cut-concat pipeline instead of unified xfade.
 */
export function hasPostStitchSmartEditConfig(params: {
  v2Config?: AutoEditV2Config | null;
  keepNativeAudio?: boolean;
  sceneCount: number;
}): boolean {
  const { v2Config, keepNativeAudio, sceneCount } = params;
  const smartEditingV2 = v2Config?.smartEditing;
  const hasAnyJLCutRequest = Boolean(
    keepNativeAudio &&
      sceneCount >= 2 &&
      v2Config?.sceneEffects?.some(
        (se) => (se.jCutLeadSec ?? 0) > 0.01 || (se.lCutTailSec ?? 0) > 0.01
      )
  );
  return Boolean(
    smartEditingV2?.insertShots?.some((ins) => ins.enabled && ins.sourceUrl.trim()) ||
      smartEditingV2?.cutaways?.some((c) => c.enabled && c.sourceUrl.trim()) ||
      smartEditingV2?.brollOverlays?.some((b) => b.enabled && b.sourceUrl.trim()) ||
      (smartEditingV2?.loopEnding?.enabled &&
        (smartEditingV2.loopEnding.loopCount ?? 0) >= 2) ||
      hasAnyJLCutRequest
  );
}

/**
 * HK03: Single shared stitch-transition decision used by BOTH QA Timeline and FFmpeg Renderer.
 * Enforces Veo Lip-Sync Cut lock, 1080p >= 5 scenes Cut guard, and post-stitch/Loop Cut lock.
 */
export function resolveEffectiveStitchTransition(params: {
  requestedTransition: AutoEditTransitionMode;
  sceneCount: number;
  exportQuality?: "720p" | "1080p";
  hasVeoLipSync: boolean;
  hasPostStitchSmartEdit?: boolean;
  loopEndingEnabled?: boolean;
}): {
  effectiveTransitionMode: AutoEditTransitionMode;
  xfadeGuarded1080p: boolean;
  forcedCutByPostStitch: boolean;
  warnings: string[];
} {
  const warnings: string[] = [];
  let effectiveTransitionMode = params.requestedTransition;
  let xfadeGuarded1080p = false;
  let forcedCutByPostStitch = false;

  if (params.hasVeoLipSync && effectiveTransitionMode !== "cut") {
    effectiveTransitionMode = "cut";
    warnings.push(
      "Ràng buộc compiler Veo Lip-Sync: khóa chuyển cảnh Cut để bảo toàn khẩu hình."
    );
  }
  if (
    params.exportQuality === "1080p" &&
    params.sceneCount >= 5 &&
    effectiveTransitionMode !== "cut"
  ) {
    effectiveTransitionMode = "cut";
    xfadeGuarded1080p = true;
    warnings.push(
      "Guard 1080p từ 5 cảnh: tự chuyển Cut để tránh tràn bộ nhớ WASM (xfade chỉ bật khi ≤ 4 cảnh ở 1080p)."
    );
  }
  if (
    (params.hasPostStitchSmartEdit || params.loopEndingEnabled) &&
    effectiveTransitionMode !== "cut"
  ) {
    effectiveTransitionMode = "cut";
    forcedCutByPostStitch = true;
    warnings.push(
      "Chế độ Loop Ending / hiệu ứng sau ghép: pipeline dùng ghép Cut (không chồng overlap xfade)."
    );
  }

  return {
    effectiveTransitionMode,
    xfadeGuarded1080p,
    forcedCutByPostStitch,
    warnings,
  };
}

/**
 * Single source of truth for mapping sourceTime <-> sceneOutputTime <-> projectOutputTime.
 * Enforces compiler-level constraints:
 * 1. Veo lip-sync scenes MUST lock 1.0x speed and `cut` transition.
 * 2. Freeze Frame on Veo lip-sync scenes is ONLY allowed after speech ends
 *    or strictly inside a verified silence interval (never mutes mid-sentence).
 * 3. J/L-cut lead/tail are clamped to real available audio handles (never fabricates audio).
 * 4. Audio crossfade duration is anchored to videoOverlapSec to prevent A/V drift.
 */
export function buildProjectTimelineMap(params: {
  scenes: TimelineSceneSpec[];
  briefDeliveryMode?: DeliveryMode | null;
  transitionMode: AutoEditTransitionMode;
  exportQuality?: "720p" | "1080p";
  keepNativeAudio?: boolean;
  /** HK03: True when post-stitch smart edits force Cut-concat in FFmpeg pipeline */
  hasPostStitchSmartEdit?: boolean;
  perCutOverlapSec?: number[];
  perCutAudioFadeSec?: number[];
  /** Optional Loop Ending configuration (P2.2) */
  loopEnding?: {
    enabled?: boolean;
    loopCount?: number;
    seamCrossfadeSec?: number;
  } | null;
}): ProjectTimelineMap {
  const hasAnyVeoLipSync =
    params.briefDeliveryMode === "veo_talking_head" ||
    params.scenes.some((s) => s.speakingMode === "veo_lip_sync");
  const loopEndingActive = Boolean(
    params.loopEnding?.enabled &&
      typeof params.loopEnding.loopCount === "number" &&
      params.loopEnding.loopCount >= 2
  );

  const stitchDecision = resolveEffectiveStitchTransition({
    requestedTransition: params.transitionMode,
    sceneCount: params.scenes.length,
    exportQuality: params.exportQuality,
    hasVeoLipSync: hasAnyVeoLipSync,
    hasPostStitchSmartEdit: Boolean(params.hasPostStitchSmartEdit),
    loopEndingEnabled: loopEndingActive,
  });
  const effectiveTransitionMode = stitchDecision.effectiveTransitionMode;
  const xfadeGuarded1080p = stitchDecision.xfadeGuarded1080p;
  const forcedCutByPostStitch = stitchDecision.forcedCutByPostStitch;
  const globalWarnings: string[] = [...stitchDecision.warnings];

  const computedScenes: ComputedSceneTimeline[] = [];
  const computedTransitions: ComputedTransitionSync[] = [];
  let cursor = 0;

  for (let i = 0; i < params.scenes.length; i++) {
    const s = params.scenes[i];
    const warnings: string[] = [];
    const isVeoLipSync =
      s.speakingMode === "veo_lip_sync" ||
      params.briefDeliveryMode === "veo_talking_head";

    const rawDur = Math.max(0.5, Number.isFinite(s.rawDurationSec) ? s.rawDurationSec : 8);
    const sourceStartSec = Math.max(0, Math.min(rawDur - 0.5, s.trimStartSec || 0));
    const requestedDur =
      typeof s.trimDurationSec === "number" &&
      Number.isFinite(s.trimDurationSec) &&
      s.trimDurationSec > 0.5
        ? s.trimDurationSec
        : rawDur - sourceStartSec;
    const sourceEffectiveDurSec = Math.max(
      0.5,
      Math.min(requestedDur, rawDur - sourceStartSec)
    );
    const sourceEndSec = Number((sourceStartSec + sourceEffectiveDurSec).toFixed(3));

    // AUD13 / CUT01: Remap verified silence intervals to post-trim and compute post-cut duration
    let postCutDurSec = sourceEffectiveDurSec;
    if (s.silenceRemoval?.enabled || s.smartJumpCut?.enabled) {
      const remappedSilences = (s.verifiedSilenceIntervals ?? [])
        .map((iv) => ({
          startSec: Math.max(0, iv.startSec - sourceStartSec),
          endSec: Math.min(sourceEffectiveDurSec, iv.endSec - sourceStartSec),
        }))
        .filter((iv) => iv.endSec > iv.startSec);
      const silencePlan = computeSilenceRemovalPlan({
        postTrimDurSec: sourceEffectiveDurSec,
        verifiedSilenceIntervals: remappedSilences,
        silenceRemoval: s.silenceRemoval,
        smartJumpCut: s.smartJumpCut,
        isVeoLipSync,
      });
      if (silencePlan.warnings.length > 0) {
        for (const w of silencePlan.warnings) {
          warnings.push(`Cảnh SC-0${s.sceneNumber}: ${w}`);
        }
      }
      if (silencePlan.active) {
        postCutDurSec = silencePlan.outputDurSec;
      }
    }

    // Resolve active speed/time plan (TIME03 > TIME02 > TIME06 > TIME05 > legacy ramp_editorial / normal) with Veo Lip-Sync 1.0x lock
    const speedPlan = resolveSceneSpeedPlan({
      effectiveRawDurSec: postCutDurSec,
      legacySpeed: s.speed,
      legacySpeedProfile: s.speedProfile || "normal",
      isVeoLipSync,
      keepNativeAudio: Boolean(params.keepNativeAudio),
      reverse: s.reverse,
      boomerang: s.boomerang,
      timeLapse: s.timeLapse,
      speedCurve: s.speedCurve,
      targetFps: s.targetFps,
    });
    if (speedPlan.warning) {
      warnings.push(`Cảnh SC-0${s.sceneNumber}: ${speedPlan.warning}`);
    }
    const effectiveSpeed = speedPlan.effectiveSpeed;
    const effectiveSpeedProfile: AutoEditSpeedProfile =
      speedPlan.mode === "ramp_editorial"
        ? "ramp_editorial"
        : isVeoLipSync
          ? "normal"
          : s.speedProfile || "normal";
    const baseOutDur = speedPlan.baseOutDurSec;

    // HK03: Build piecewise speed segments (absolute source seconds -> local output seconds)
    let speedSegments: PiecewiseSpeedSegment[] | undefined;
    if (
      (speedPlan.mode === "speed_curve" || speedPlan.mode === "ramp_editorial") &&
      speedPlan.segments.length > 0
    ) {
      let outCursor = 0;
      speedSegments = speedPlan.segments.map((seg) => {
        const segSrcStart = round3(sourceStartSec + seg.srcStartSec);
        const segSrcEnd = round3(sourceStartSec + seg.srcEndSec);
        const segSpd = Math.max(0.25, seg.speed || 1);
        const segOutDur = (segSrcEnd - segSrcStart) / segSpd;
        const outStart = round3(outCursor);
        outCursor += segOutDur;
        return {
          srcStartSec: segSrcStart,
          srcEndSec: segSrcEnd,
          outStartSec: outStart,
          outEndSec: round3(outCursor),
          speed: segSpd,
        };
      });
    }

    // Freeze Frame (TIME01) validation on Veo Lip-Sync scenes
    let freezeAppliedSec = 0;
    let freezeAtSceneSec: number | null = null;
    if (s.freezeFrame?.enabled && s.freezeFrame.holdSec > 0) {
      const atSec = Math.max(0, Math.min(baseOutDur, s.freezeFrame.atSec));
      const holdSec = Math.min(3.0, Math.max(0.3, s.freezeFrame.holdSec));
      if (isVeoLipSync) {
        const isAtEnd = atSec >= baseOutDur - 0.15;
        const inVerifiedSilence = (s.verifiedSilenceIntervals ?? []).some(
          (iv) => atSec >= iv.startSec + 0.05 && atSec <= iv.endSec - 0.05
        );
        if (isAtEnd || inVerifiedSilence) {
          freezeAppliedSec = holdSec;
          freezeAtSceneSec = atSec;
        } else {
          warnings.push(
            `Cảnh thoại Veo SC-0${s.sceneNumber}: từ chối Freeze Frame tại ${atSec.toFixed(2)}s vì nằm giữa câu thoại (chỉ cho phép sau khi nói xong hoặc trong khoảng im lặng đã xác minh).`
          );
        }
      } else {
        freezeAppliedSec = holdSec;
        freezeAtSceneSec = atSec;
      }
    }

    const sceneOutputDurSec = Number((baseOutDur + freezeAppliedSec).toFixed(3));

    // Real audio handles for J/L-cut clamp
    const hasAudio = s.hasAudioStream !== false;
    const availableHeadHandleSec = hasAudio ? Number(sourceStartSec.toFixed(3)) : 0;
    const availableTailHandleSec = hasAudio
      ? Number(Math.max(0, rawDur - sourceEndSec).toFixed(3))
      : 0;

    let effectiveJCutLeadSec = 0;
    if (s.jCutLeadSec && s.jCutLeadSec > 0) {
      if (!hasAudio) {
        warnings.push(`Cảnh SC-0${s.sceneNumber} không có audio nguồn — bỏ qua J-Cut.`);
      } else if (availableHeadHandleSec < s.jCutLeadSec) {
        effectiveJCutLeadSec = availableHeadHandleSec;
        warnings.push(
          `Cảnh SC-0${s.sceneNumber} thiếu đoạn dư đầu clip: J-Cut được giới hạn về ${effectiveJCutLeadSec.toFixed(2)}s.`
        );
      } else {
        effectiveJCutLeadSec = s.jCutLeadSec;
      }
    }

    let effectiveLCutTailSec = 0;
    if (s.lCutTailSec && s.lCutTailSec > 0) {
      if (!hasAudio) {
        warnings.push(`Cảnh SC-0${s.sceneNumber} không có audio nguồn — bỏ qua L-Cut.`);
      } else if (availableTailHandleSec < s.lCutTailSec) {
        effectiveLCutTailSec = availableTailHandleSec;
        warnings.push(
          `Cảnh SC-0${s.sceneNumber} thiếu đoạn dư cuối clip: L-Cut được giới hạn về ${effectiveLCutTailSec.toFixed(2)}s.`
        );
      } else {
        effectiveLCutTailSec = s.lCutTailSec;
      }
    }

    // Overlap with previous scene
    let overlapFromPrev = 0;
    if (i > 0 && effectiveTransitionMode !== "cut") {
      const defaultOverlap = effectiveTransitionMode === "warm_flash" ? 0.3 : 0.35;
      const requestedOverlap = params.perCutOverlapSec?.[i - 1] ?? defaultOverlap;
      const prevDur = computedScenes[i - 1].sceneOutputDurSec;
      overlapFromPrev = Number(
        Math.max(0.1, Math.min(requestedOverlap, prevDur * 0.4, sceneOutputDurSec * 0.4)).toFixed(3)
      );

      const requestedAudioFade =
        params.perCutAudioFadeSec?.[i - 1] ?? overlapFromPrev;
      let effectiveAudioFade = requestedAudioFade;
      let syncWarning: string | undefined;
      if (effectiveAudioFade > overlapFromPrev) {
        effectiveAudioFade = overlapFromPrev;
        syncWarning = `Audio crossfade giữa SC-0${computedScenes[i - 1].sceneNumber} và SC-0${s.sceneNumber} được giới hạn bằng video overlap (${overlapFromPrev.toFixed(2)}s) để tránh trôi A/V sync.`;
        globalWarnings.push(syncWarning);
      }

      const nextProjectStart = Math.max(0, Number((cursor - overlapFromPrev).toFixed(3)));
      computedTransitions.push({
        betweenScenes: [computedScenes[i - 1].sceneNumber, s.sceneNumber],
        videoOverlapSec: overlapFromPrev,
        requestedAudioFadeSec: requestedAudioFade,
        effectiveAudioFadeSec: effectiveAudioFade,
        audioNextStartProjectSec: nextProjectStart,
        warning: syncWarning,
      });
      cursor = nextProjectStart;
    }

    const projectStartSec = Number(cursor.toFixed(3));
    const projectEndSec = Number((projectStartSec + sceneOutputDurSec).toFixed(3));
    cursor = projectEndSec;

    computedScenes.push({
      sceneNumber: s.sceneNumber,
      sourceClipId: s.sourceClipId ?? null,
      isVeoLipSync,
      sourceStartSec,
      sourceEndSec,
      sourceEffectiveDurSec,
      effectiveSpeed,
      effectiveSpeedProfile,
      ...(speedSegments ? { speedSegments } : {}),
      ...(s.durationSource ? { durationSource: s.durationSource } : {}),
      ...(s.durationEstimated ? { durationEstimated: true } : {}),
      isReversed: speedPlan.mode === "reverse",
      isBoomerang: speedPlan.mode === "boomerang",
      freezeAtSceneSec,
      freezeAppliedSec,
      sceneOutputDurSec,
      projectStartSec,
      projectEndSec,
      availableHeadHandleSec,
      availableTailHandleSec,
      effectiveJCutLeadSec,
      effectiveLCutTailSec,
      warnings,
    });
    globalWarnings.push(...warnings);
  }

  const preLoopDurationSec = Number(cursor.toFixed(3));
  const loopCount =
    params.loopEnding?.enabled &&
    typeof params.loopEnding.loopCount === "number" &&
    params.loopEnding.loopCount >= 2
      ? Math.min(4, Math.round(params.loopEnding.loopCount))
      : 1;
  const loopSeamCrossfadeSec =
    loopCount > 1 &&
    typeof params.loopEnding?.seamCrossfadeSec === "number" &&
    Number.isFinite(params.loopEnding.seamCrossfadeSec)
      ? Math.max(0, Math.min(0.8, preLoopDurationSec * 0.25, params.loopEnding.seamCrossfadeSec))
      : 0;
  const totalProjectDurationSec =
    loopCount > 1
      ? Number(
          Math.max(
            0,
            preLoopDurationSec * loopCount - (loopCount - 1) * loopSeamCrossfadeSec
          ).toFixed(3)
        )
      : preLoopDurationSec;

  return {
    scenes: computedScenes,
    transitions: computedTransitions,
    effectiveTransitionMode,
    ...(xfadeGuarded1080p ? { xfadeGuarded1080p: true } : {}),
    ...(forcedCutByPostStitch ? { forcedCutByPostStitch: true } : {}),
    preLoopDurationSec,
    loopCount,
    loopSeamCrossfadeSec: Number(loopSeamCrossfadeSec.toFixed(3)),
    totalProjectDurationSec,
    warnings: globalWarnings,
  };
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/**
 * P2.2: Maps a source-clip timestamp `tSourceSec` for `sceneNumber` into ALL final-edit
 * timestamp occurrences, accounting for trim, constant speed, reverse, boomerang (2 passes),
 * freeze frame shifts, transition overlaps, and Loop Ending repetitions.
 */
export function mapSourceTimeToFinal(
  timeline: ProjectTimelineMap,
  sceneNumber: number,
  tSourceSec: number
): TimelineOccurrenceMapping[] {
  const sc = timeline.scenes.find((s) => s.sceneNumber === sceneNumber);
  if (!sc || !Number.isFinite(tSourceSec)) return [];

  const withinKeptRange =
    tSourceSec >= sc.sourceStartSec - 0.001 &&
    tSourceSec <= sc.sourceEndSec + 0.001;
  if (!withinKeptRange) return [];

  const clampedSource = Math.max(sc.sourceStartSec, Math.min(sc.sourceEndSec, tSourceSec));
  const speed = Math.max(0.25, sc.effectiveSpeed || 1);
  const freezeInfo =
    sc.freezeAppliedSec > 0 && typeof sc.freezeAtSceneSec === "number"
      ? { active: true, atSec: sc.freezeAtSceneSec, holdSec: sc.freezeAppliedSec }
      : undefined;

  const basePasses: Array<{ localSec: number; pass: "forward" | "reverse" }> = [];
  if (sc.isBoomerang) {
    const forwardLocal = (clampedSource - sc.sourceStartSec) / speed;
    const halfDur = (sc.sourceEndSec - sc.sourceStartSec) / speed;
    const reverseLocal = halfDur + (sc.sourceEndSec - clampedSource) / speed;
    basePasses.push(
      { localSec: mapSceneTimeWithFreeze(forwardLocal, freezeInfo), pass: "forward" },
      { localSec: mapSceneTimeWithFreeze(reverseLocal, freezeInfo), pass: "reverse" }
    );
  } else if (sc.isReversed) {
    const revLocal = (sc.sourceEndSec - clampedSource) / speed;
    basePasses.push({
      localSec: mapSceneTimeWithFreeze(revLocal, freezeInfo),
      pass: "reverse",
    });
  } else if (sc.speedSegments && sc.speedSegments.length > 0) {
    // HK03: Piecewise speed curve / ramp_editorial forward mapping
    let fwdLocal = 0;
    let matchedSeg = sc.speedSegments[sc.speedSegments.length - 1];
    for (const seg of sc.speedSegments) {
      if (clampedSource <= seg.srcEndSec + 0.0005) {
        matchedSeg = seg;
        break;
      }
    }
    const clampedInSeg = Math.max(
      matchedSeg.srcStartSec,
      Math.min(matchedSeg.srcEndSec, clampedSource)
    );
    fwdLocal =
      matchedSeg.outStartSec +
      (clampedInSeg - matchedSeg.srcStartSec) / Math.max(0.25, matchedSeg.speed);
    basePasses.push({
      localSec: mapSceneTimeWithFreeze(fwdLocal, freezeInfo),
      pass: "forward",
    });
  } else {
    // Constant speed formula: tFinal = startFinal + (tSource - trimIn) / speed (+ freeze shift)
    const fwdLocal = (clampedSource - sc.sourceStartSec) / speed;
    basePasses.push({
      localSec: mapSceneTimeWithFreeze(fwdLocal, freezeInfo),
      pass: "forward",
    });
  }

  const loopStep = Math.max(0, timeline.preLoopDurationSec - timeline.loopSeamCrossfadeSec);
  const loopCount = Math.max(1, timeline.loopCount || 1);
  const occurrences: TimelineOccurrenceMapping[] = [];

  for (let iter = 0; iter < loopCount; iter++) {
    const iterOffset = iter * loopStep;
    for (const bp of basePasses) {
      occurrences.push({
        sceneNumber,
        tSourceSec: round3(clampedSource),
        tFinalSec: round3(sc.projectStartSec + bp.localSec + iterOffset),
        loopIteration: iter,
        pass: bp.pass,
        withinKeptRange: true,
      });
    }
  }

  return occurrences;
}

/**
 * P2.2: Maps a source-clip interval `[sourceStartSec, sourceEndSec]` (e.g., from Motion QA)
 * into final-edit interval occurrence(s). Returns `trimmedOut: true` single marker if the
 * defect interval lies completely outside the kept trim window.
 */
export function mapSourceIntervalToFinal(
  timeline: ProjectTimelineMap,
  sceneNumber: number,
  sourceStartSec: number,
  sourceEndSec: number
): MappedFinalInterval[] {
  const sc = timeline.scenes.find((s) => s.sceneNumber === sceneNumber);
  if (!sc) return [];

  const overlapStart = Math.max(sc.sourceStartSec, sourceStartSec);
  const overlapEnd = Math.min(sc.sourceEndSec, sourceEndSec);
  if (overlapEnd - overlapStart < 0.05) {
    return [
      {
        sceneNumber,
        sourceStartSec: round3(sourceStartSec),
        sourceEndSec: round3(sourceEndSec),
        finalStartSec: 0,
        finalEndSec: 0,
        loopIteration: 0,
        pass: "forward",
        trimmedOut: true,
      },
    ];
  }

  const startOccs = mapSourceTimeToFinal(timeline, sceneNumber, overlapStart);
  const endOccs = mapSourceTimeToFinal(timeline, sceneNumber, overlapEnd);
  const intervals: MappedFinalInterval[] = [];

  for (let i = 0; i < Math.min(startOccs.length, endOccs.length); i++) {
    const a = startOccs[i];
    const b = endOccs[i];
    const fStart = Math.min(a.tFinalSec, b.tFinalSec);
    const fEnd = Math.max(a.tFinalSec, b.tFinalSec);
    intervals.push({
      sceneNumber,
      sourceStartSec: round3(overlapStart),
      sourceEndSec: round3(overlapEnd),
      finalStartSec: round3(fStart),
      finalEndSec: round3(fEnd),
      loopIteration: a.loopIteration,
      pass: a.pass === "reverse" ? "reverse" : "forward",
      trimmedOut: false,
    });
  }

  return intervals;
}

/**
 * P2.2: Reverse-maps a final-edit timestamp `tFinalSec` back to its source scene & timestamp.
 * Returns null if `tFinalSec` falls outside the mapped timeline.
 */
export function mapFinalTimeToSource(
  timeline: ProjectTimelineMap,
  tFinalSec: number
): ReverseMappedSourceTime | null {
  if (!Number.isFinite(tFinalSec) || tFinalSec < 0 || timeline.scenes.length === 0) {
    return null;
  }
  if (tFinalSec > timeline.totalProjectDurationSec + 0.05) {
    return null;
  }

  const loopStep = Math.max(0.1, timeline.preLoopDurationSec - timeline.loopSeamCrossfadeSec);
  const loopIteration =
    timeline.loopCount > 1
      ? Math.min(timeline.loopCount - 1, Math.floor(tFinalSec / loopStep))
      : 0;
  const localProjectSec = Math.max(0, tFinalSec - loopIteration * loopStep);

  // Check if timestamp falls inside a transition overlap window
  const inTransitionOverlap = timeline.transitions.some(
    (tr) =>
      localProjectSec >= tr.audioNextStartProjectSec &&
      localProjectSec <= tr.audioNextStartProjectSec + tr.videoOverlapSec
  );

  // Find active scene (prefer later scene on overlap boundary)
  let matched: ComputedSceneTimeline | null = null;
  for (const sc of timeline.scenes) {
    if (
      localProjectSec >= sc.projectStartSec - 0.001 &&
      localProjectSec <= sc.projectEndSec + 0.001
    ) {
      matched = sc;
    }
  }
  if (!matched) return null;

  let localSceneSec = Math.max(0, localProjectSec - matched.projectStartSec);
  // Undo freeze shift if applicable
  if (
    matched.freezeAppliedSec > 0 &&
    typeof matched.freezeAtSceneSec === "number"
  ) {
    if (localSceneSec >= matched.freezeAtSceneSec + matched.freezeAppliedSec) {
      localSceneSec -= matched.freezeAppliedSec;
    } else if (localSceneSec >= matched.freezeAtSceneSec) {
      localSceneSec = matched.freezeAtSceneSec;
    }
  }

  const speed = Math.max(0.25, matched.effectiveSpeed || 1);
  let tSourceSec: number;
  if (matched.isBoomerang) {
    const halfDur = (matched.sourceEndSec - matched.sourceStartSec) / speed;
    tSourceSec =
      localSceneSec <= halfDur
        ? matched.sourceStartSec + localSceneSec * speed
        : matched.sourceEndSec - (localSceneSec - halfDur) * speed;
  } else if (matched.isReversed) {
    tSourceSec = matched.sourceEndSec - localSceneSec * speed;
  } else if (matched.speedSegments && matched.speedSegments.length > 0) {
    // HK03: Piecewise speed curve / ramp_editorial reverse mapping
    let seg = matched.speedSegments[matched.speedSegments.length - 1];
    for (const candidate of matched.speedSegments) {
      if (localSceneSec <= candidate.outEndSec + 0.0005) {
        seg = candidate;
        break;
      }
    }
    const clampedOut = Math.max(seg.outStartSec, Math.min(seg.outEndSec, localSceneSec));
    tSourceSec = seg.srcStartSec + (clampedOut - seg.outStartSec) * Math.max(0.25, seg.speed);
  } else {
    tSourceSec = matched.sourceStartSec + localSceneSec * speed;
  }

  tSourceSec = Math.max(matched.sourceStartSec, Math.min(matched.sourceEndSec, tSourceSec));
  return {
    sceneNumber: matched.sceneNumber,
    tSourceSec: round3(tSourceSec),
    loopIteration,
    inTransitionOverlap,
  };
}

/**
 * Maps a pre-freeze scene timestamp to post-freeze scene output time.
 * Any timestamp at or after `freeze.atSec` shifts forward by `+freeze.holdSec`.
 */
export function mapSceneTimeWithFreeze(
  timeSec: number,
  freeze?: { active: boolean; atSec: number; holdSec: number }
): number {
  if (!freeze?.active || !Number.isFinite(freeze.holdSec) || freeze.holdSec <= 0) {
    return timeSec;
  }
  return timeSec >= freeze.atSec
    ? Number((timeSec + freeze.holdSec).toFixed(3))
    : timeSec;
}

