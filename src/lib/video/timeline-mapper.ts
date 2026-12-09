import type {
  AudioSilenceRemovalConfig,
  AutoEditSpeedProfile,
  AutoEditTransitionMode,
  DeliveryMode,
  SceneSpeakingMode,
  SmartJumpCutConfig,
  TimeBoomerangConfig,
  TimeLapseConfig,
  TimeReverseConfig,
  TimeSpeedCurveConfig,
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
}

export interface ComputedSceneTimeline {
  sceneNumber: number;
  isVeoLipSync: boolean;
  sourceStartSec: number;
  sourceEndSec: number;
  sourceEffectiveDurSec: number;
  effectiveSpeed: number;
  effectiveSpeedProfile: AutoEditSpeedProfile;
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
  totalProjectDurationSec: number;
  warnings: string[];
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
  keepNativeAudio?: boolean;
  perCutOverlapSec?: number[];
  perCutAudioFadeSec?: number[];
}): ProjectTimelineMap {
  const globalWarnings: string[] = [];
  const hasAnyVeoLipSync =
    params.briefDeliveryMode === "veo_talking_head" ||
    params.scenes.some((s) => s.speakingMode === "veo_lip_sync");

  let effectiveTransitionMode = params.transitionMode;
  if (hasAnyVeoLipSync && effectiveTransitionMode !== "cut") {
    effectiveTransitionMode = "cut";
    globalWarnings.push(
      "Ràng buộc compiler Veo Lip-Sync: khóa chuyển cảnh Cut để bảo toàn khẩu hình."
    );
  }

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

    // Freeze Frame (TIME01) validation on Veo Lip-Sync scenes
    let freezeAppliedSec = 0;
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
        } else {
          warnings.push(
            `Cảnh thoại Veo SC-0${s.sceneNumber}: từ chối Freeze Frame tại ${atSec.toFixed(2)}s vì nằm giữa câu thoại (chỉ cho phép sau khi nói xong hoặc trong khoảng im lặng đã xác minh).`
          );
        }
      } else {
        freezeAppliedSec = holdSec;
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
      isVeoLipSync,
      sourceStartSec,
      sourceEndSec,
      sourceEffectiveDurSec,
      effectiveSpeed,
      effectiveSpeedProfile,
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

  return {
    scenes: computedScenes,
    transitions: computedTransitions,
    effectiveTransitionMode,
    totalProjectDurationSec: Number(cursor.toFixed(3)),
    warnings: globalWarnings,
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

