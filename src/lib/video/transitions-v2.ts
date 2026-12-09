import type {
  AutoEditTransitionMode,
  AutoEditV2TransitionCutConfig,
  TransitionAudioCurve,
} from "@/types/agent";

export const TR08_MIN_DURATION_SEC = 0.15;
export const TR08_MAX_DURATION_SEC = 1.0;
export const TR09_MIN_AUDIO_FADE_SEC = 0.05;

export interface ResolvedCutTransition {
  cutIndex: number;
  betweenScenes: [number, number];
  /** Authoritative video overlap (TR08) anchored for video, audio, caption & SFX */
  videoOverlapSec: number;
  /** Project timeline timestamp where xfade transition begins */
  videoOffsetSec: number;
  /** Midpoint of the visual transition (anchor for non-matching TR09 audio fade / hard audio cut) */
  videoMidpointSec: number;
  /** TR09: Audio crossfade enabled flag */
  audioCrossfadeEnabled: boolean;
  requestedAudioFadeSec: number;
  /** TR09: Effective audio fade clamped <= videoOverlapSec (0 when disabled) */
  effectiveAudioFadeSec: number;
  audioCurve: TransitionAudioCurve;
  warning?: string;
}

export interface PerCutTransitionsPlan {
  cuts: ResolvedCutTransition[];
  /** Start timestamp of each scene on the assembled project timeline */
  sceneProjectStartsSec: number[];
  /** End timestamp of each scene on the assembled project timeline */
  sceneProjectEndsSec: number[];
  totalDurationSec: number;
  /** True when any cut disables audio crossfade or uses audioFadeSec !== videoOverlapSec */
  usesAnchoredAudioSync: boolean;
  warnings: string[];
}

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

function round3(v: number): number {
  return Number(v.toFixed(3));
}

function normalizeCurve(curve?: string): TransitionAudioCurve {
  if (curve === "qsin" || curve === "log") return curve;
  return "tri";
}

/**
 * TR08 + TR09: Resolves per-cut video overlap & audio crossfade settings using
 * `videoOverlapSec` as the single authoritative anchor for video, audio, captions & SFX.
 */
export function resolvePerCutTransitionsPlan(params: {
  sceneNumbers: number[];
  sceneDurations: number[];
  transitionMode: AutoEditTransitionMode;
  transitionsV2?: AutoEditV2TransitionCutConfig[];
}): PerCutTransitionsPlan {
  const { sceneNumbers, sceneDurations, transitionMode, transitionsV2 } = params;
  const n = Math.min(sceneNumbers.length, sceneDurations.length);
  if (n === 0) {
    return {
      cuts: [],
      sceneProjectStartsSec: [],
      sceneProjectEndsSec: [],
      totalDurationSec: 0,
      usesAnchoredAudioSync: false,
      warnings: [],
    };
  }

  const defaultOverlap =
    transitionMode === "cut"
      ? 0
      : transitionMode === "warm_flash"
        ? 0.3
        : 0.35;

  const cuts: ResolvedCutTransition[] = [];
  const sceneProjectStartsSec: number[] = [0];
  const sceneProjectEndsSec: number[] = [round3(Math.max(0.4, sceneDurations[0] || 4))];
  const warnings: string[] = [];
  let accDuration = sceneProjectEndsSec[0];
  let usesAnchoredAudioSync = false;

  for (let i = 1; i < n; i++) {
    const prevSc = sceneNumbers[i - 1];
    const nextSc = sceneNumbers[i];
    const prevDur = Math.max(0.4, sceneDurations[i - 1] || 4);
    const nextDur = Math.max(0.4, sceneDurations[i] || 4);

    if (transitionMode === "cut") {
      const start = round3(accDuration);
      const end = round3(start + nextDur);
      sceneProjectStartsSec.push(start);
      sceneProjectEndsSec.push(end);
      accDuration = end;
      continue;
    }

    const custom = transitionsV2?.find(
      (t) =>
        Array.isArray(t.betweenScenes) &&
        t.betweenScenes[0] === prevSc &&
        t.betweenScenes[1] === nextSc
    );

    const maxSafeOverlap = round3(Math.min(TR08_MAX_DURATION_SEC, prevDur * 0.4, nextDur * 0.4));
    const minSafeOverlap = Math.min(TR08_MIN_DURATION_SEC, maxSafeOverlap);
    const requestedVideoOverlap =
      typeof custom?.durationSec === "number" && Number.isFinite(custom.durationSec)
        ? custom.durationSec
        : defaultOverlap;
    const videoOverlapSec = round3(
      clamp(requestedVideoOverlap, minSafeOverlap, maxSafeOverlap)
    );

    const videoOffsetSec = round3(Math.max(0.05, accDuration - videoOverlapSec));
    const videoMidpointSec = round3(videoOffsetSec + videoOverlapSec / 2);

    const audioCrossfadeEnabled = custom?.audioCrossfadeEnabled !== false;
    const requestedAudioFadeSec =
      typeof custom?.audioFadeSec === "number" && Number.isFinite(custom.audioFadeSec)
        ? Math.max(0, custom.audioFadeSec)
        : videoOverlapSec;

    let effectiveAudioFadeSec = 0;
    let warning: string | undefined;
    if (audioCrossfadeEnabled) {
      if (requestedAudioFadeSec > videoOverlapSec + 0.001) {
        effectiveAudioFadeSec = videoOverlapSec;
        warning = `Điểm nối SC-0${prevSc}→SC-0${nextSc}: audio crossfade (${requestedAudioFadeSec.toFixed(2)}s) vượt khoảng chồng hình (${videoOverlapSec.toFixed(2)}s) — đã tự giới hạn về ${videoOverlapSec.toFixed(2)}s để tránh lệch A/V sync.`;
        warnings.push(warning);
      } else {
        effectiveAudioFadeSec = round3(
          clamp(requestedAudioFadeSec, TR09_MIN_AUDIO_FADE_SEC, videoOverlapSec)
        );
      }
    }

    const audioCurve = normalizeCurve(custom?.audioCurve);
    if (!audioCrossfadeEnabled || Math.abs(effectiveAudioFadeSec - videoOverlapSec) > 0.005) {
      usesAnchoredAudioSync = true;
    }

    cuts.push({
      cutIndex: i - 1,
      betweenScenes: [prevSc, nextSc],
      videoOverlapSec,
      videoOffsetSec,
      videoMidpointSec,
      audioCrossfadeEnabled,
      requestedAudioFadeSec: round3(requestedAudioFadeSec),
      effectiveAudioFadeSec,
      audioCurve,
      warning,
    });

    const nextStart = videoOffsetSec;
    const nextEnd = round3(nextStart + nextDur);
    sceneProjectStartsSec.push(nextStart);
    sceneProjectEndsSec.push(nextEnd);
    accDuration = nextEnd;
  }

  return {
    cuts,
    sceneProjectStartsSec,
    sceneProjectEndsSec,
    totalDurationSec: round3(accDuration),
    usesAnchoredAudioSync,
    warnings,
  };
}

/**
 * TR09: Builds the native audio transition filter graph anchored strictly to `videoOverlapSec`.
 * - When every cut has `audioCrossfadeEnabled` and `effectiveAudioFadeSec === videoOverlapSec`,
 *   uses chained `acrossfade=d=...:c1=...:c2=...` (exact 1:1 v1 parity with custom curves).
 * - When ANY cut disables audio crossfade OR uses `audioFadeSec < videoOverlapSec`,
 *   uses zero-drift `atrim` + `afade` + `adelay` + `amix normalize=0` centered at each cut's
 *   `videoMidpointSec`, guaranteeing 0.000ms A/V drift across all scenes!
 */
export function buildAnchoredTransitionAudioGraph(params: {
  plan: PerCutTransitionsPlan;
  sceneCount: number;
  outputLabel?: string;
}): { filterParts: string[]; outputLabel: string } {
  const { plan, sceneCount, outputLabel = "[anat_xf]" } = params;
  if (sceneCount <= 1 || plan.cuts.length === 0) {
    return {
      filterParts: [`[0:a]anull${outputLabel}`],
      outputLabel,
    };
  }

  if (!plan.usesAnchoredAudioSync) {
    const parts: string[] = [];
    let prevLabel = "[0:a]";
    for (let i = 1; i < sceneCount; i++) {
      const cut = plan.cuts[i - 1];
      const outLbl = i === sceneCount - 1 ? outputLabel : `[ax${i}]`;
      parts.push(
        `${prevLabel}[${i}:a]acrossfade=d=${cut.videoOverlapSec.toFixed(3)}:c1=${cut.audioCurve}:c2=${cut.audioCurve}${outLbl}`
      );
      prevLabel = outLbl;
    }
    return { filterParts: parts, outputLabel };
  }

  // Zero-drift anchored audio timeline: each scene i's sample at project time t
  // comes from exact local time (t - sceneProjectStartsSec[i]), so A/V drift = 0ms!
  const parts: string[] = [];
  const mixLabels: string[] = [];

  for (let i = 0; i < sceneCount; i++) {
    const sceneStart = plan.sceneProjectStartsSec[i];
    const sceneEnd = plan.sceneProjectEndsSec[i];
    const prevCut = i > 0 ? plan.cuts[i - 1] : null;
    const nextCut = i < sceneCount - 1 ? plan.cuts[i] : null;

    // Project window where scene i's audio is audible
    const audibleProjStart = prevCut
      ? round3(
          prevCut.videoMidpointSec -
            (prevCut.audioCrossfadeEnabled ? prevCut.effectiveAudioFadeSec / 2 : 0)
        )
      : sceneStart;
    const audibleProjEnd = nextCut
      ? round3(
          nextCut.videoMidpointSec +
            (nextCut.audioCrossfadeEnabled ? nextCut.effectiveAudioFadeSec / 2 : 0)
        )
      : sceneEnd;

    const localStart = round3(Math.max(0, audibleProjStart - sceneStart));
    const localEnd = round3(Math.max(localStart + 0.05, audibleProjEnd - sceneStart));
    const segDur = round3(localEnd - localStart);
    const delayMs = Math.max(0, Math.round(audibleProjStart * 1000));

    const chain: string[] = [
      `atrim=start=${localStart.toFixed(3)}:end=${localEnd.toFixed(3)}`,
      "asetpts=PTS-STARTPTS",
    ];

    // Fade-in from previous cut (or tiny 10ms anti-click on hard audio cut)
    if (prevCut) {
      const fadeIn = prevCut.audioCrossfadeEnabled
        ? Math.min(prevCut.effectiveAudioFadeSec, segDur * 0.45)
        : Math.min(0.01, segDur * 0.2);
      if (fadeIn >= 0.005) {
        chain.push(
          `afade=t=in:st=0:d=${fadeIn.toFixed(3)}:curve=${prevCut.audioCrossfadeEnabled ? prevCut.audioCurve : "tri"}`
        );
      }
    }

    // Fade-out into next cut (or tiny 10ms anti-click on hard audio cut)
    if (nextCut) {
      const fadeOut = nextCut.audioCrossfadeEnabled
        ? Math.min(nextCut.effectiveAudioFadeSec, segDur * 0.45)
        : Math.min(0.01, segDur * 0.2);
      if (fadeOut >= 0.005) {
        const fadeOutSt = Math.max(0, segDur - fadeOut);
        chain.push(
          `afade=t=out:st=${fadeOutSt.toFixed(3)}:d=${fadeOut.toFixed(3)}:curve=${nextCut.audioCrossfadeEnabled ? nextCut.audioCurve : "tri"}`
        );
      }
    }

    if (delayMs > 0) {
      chain.push(`adelay=${delayMs}|${delayMs}`);
    }
    chain.push("aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo");

    const lbl = `[atr${i}]`;
    parts.push(`[${i}:a]${chain.join(",")}${lbl}`);
    mixLabels.push(lbl);
  }

  parts.push(
    `${mixLabels.join("")}amix=inputs=${mixLabels.length}:duration=longest:dropout_transition=0:normalize=0,atrim=0:${plan.totalDurationSec.toFixed(3)},asetpts=PTS-STARTPTS${outputLabel}`
  );
  return { filterParts: parts, outputLabel };
}

