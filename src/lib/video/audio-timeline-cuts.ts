import type {
  AudioSilenceInterval,
  AudioSilenceRemovalConfig,
  SmartJumpCutConfig,
} from "@/types/agent";

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

function round3(val: number): number {
  return Number(val.toFixed(3));
}

function wrapLabel(label: string): string {
  const trimmed = label.trim();
  if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
    return trimmed;
  }
  return `[${trimmed.replace(/^\[|\]$/g, "")}]`;
}

function buildAtempoChain(speed: number): string {
  const clamped = clamp(speed, 0.5, 4.0);
  if (Math.abs(clamped - 1.0) <= 0.005) return "";
  const parts: string[] = [];
  let remaining = clamped;
  while (remaining > 2.0) {
    parts.push("atempo=2.0");
    remaining /= 2.0;
  }
  while (remaining < 0.5) {
    parts.push("atempo=0.5");
    remaining /= 0.5;
  }
  parts.push(`atempo=${remaining.toFixed(4)}`);
  return `,${parts.join(",")}`;
}

// ---------------------------------------------------------------------------
// 1. AUD13 (Silence Removal) & CUT01 (Smart Jump Cut)
// ---------------------------------------------------------------------------

export interface KeptCutSegment {
  startSec: number;
  endSec: number;
  durationSec: number;
  outStartSec: number;
  outEndSec: number;
  punchInScale: number;
}

export interface SilenceRemovalPlan {
  active: boolean;
  mode: "none" | "aud13" | "cut01";
  keptSegments: KeptCutSegment[];
  removedIntervals: Array<{ startSec: number; endSec: number }>;
  originalDurSec: number;
  outputDurSec: number;
  removedTotalSec: number;
  warnings: string[];
}

const MIN_KEPT_SEGMENT_SEC = 0.15;
const MIN_OUTPUT_DURATION_SEC = 0.5;

function buildInactiveSilencePlan(
  originalDurSec: number,
  warnings: string[]
): SilenceRemovalPlan {
  const keptSegments: KeptCutSegment[] =
    originalDurSec > 0
      ? [
          {
            startSec: 0,
            endSec: originalDurSec,
            durationSec: originalDurSec,
            outStartSec: 0,
            outEndSec: originalDurSec,
            punchInScale: 1.0,
          },
        ]
      : [];
  return {
    active: false,
    mode: "none",
    keptSegments,
    removedIntervals: [],
    originalDurSec,
    outputDurSec: originalDurSec,
    removedTotalSec: 0,
    warnings,
  };
}

/**
 * Pure, deterministic planner for AUD13 (Silence Removal) and CUT01 (Smart Jump Cut).
 * Priority: `smartJumpCut.enabled` ("cut01") > `silenceRemoval.enabled` ("aud13") > inactive ("none").
 * Strictly protects `preserveTailSec` (default 0.80s) at the end of the clip and keeps
 * `breathBufferSec` (default 0.12s) around speech boundaries.
 */
export function computeSilenceRemovalPlan(params: {
  postTrimDurSec: number;
  verifiedSilenceIntervals?: AudioSilenceInterval[];
  silenceRemoval?: AudioSilenceRemovalConfig;
  smartJumpCut?: SmartJumpCutConfig;
  isVeoLipSync?: boolean;
}): SilenceRemovalPlan {
  const originalDurSec = round3(
    Math.max(0, Number.isFinite(params.postTrimDurSec) ? params.postTrimDurSec : 0)
  );

  const mode: "none" | "aud13" | "cut01" = params.smartJumpCut?.enabled
    ? "cut01"
    : params.silenceRemoval?.enabled
      ? "aud13"
      : "none";

  if (mode === "none") {
    return buildInactiveSilencePlan(originalDurSec, []);
  }

  if (originalDurSec < MIN_OUTPUT_DURATION_SEC) {
    return buildInactiveSilencePlan(originalDurSec, [
      `Clip quá ngắn (${originalDurSec.toFixed(2)}s < ${MIN_OUTPUT_DURATION_SEC.toFixed(2)}s) — bỏ qua cắt khoảng lặng.`,
    ]);
  }

  if (
    !params.verifiedSilenceIntervals ||
    params.verifiedSilenceIntervals.length === 0
  ) {
    return buildInactiveSilencePlan(originalDurSec, [
      "Chưa có khoảng im lặng đã xác minh (AUD12) — bỏ qua cắt khoảng lặng.",
    ]);
  }

  const cfg = mode === "cut01" ? params.smartJumpCut : params.silenceRemoval;
  const minSilenceSec = clamp(cfg?.minSilenceSec ?? 0.6, 0.4, 2.0);
  const breathBufferSec = clamp(cfg?.breathBufferSec ?? 0.12, 0.08, 0.3);
  const preserveTailSec = clamp(cfg?.preserveTailSec ?? 0.8, 0.5, 1.5);
  const maxPunchIn = 1.12;
  const punchInScale =
    mode === "cut01"
      ? round3(clamp(params.smartJumpCut?.punchInScale ?? 1.06, 1.03, maxPunchIn))
      : 1.0;

  const protectedEndSec = Math.max(0, originalDurSec - preserveTailSec);

  // 1. Collect eligible removable windows inside [0, protectedEndSec]
  const rawRemovable: Array<{ startSec: number; endSec: number }> = [];
  for (const iv of params.verifiedSilenceIntervals) {
    if (!Number.isFinite(iv.startSec) || !Number.isFinite(iv.endSec)) continue;
    const s = clamp(iv.startSec, 0, originalDurSec);
    const e = clamp(iv.endSec, 0, originalDurSec);
    if (e <= s) continue;

    const remStart = Math.max(0, s + breathBufferSec);
    const remEnd = Math.min(protectedEndSec, e - breathBufferSec);
    if (remEnd - remStart >= minSilenceSec) {
      rawRemovable.push({ startSec: round3(remStart), endSec: round3(remEnd) });
    }
  }

  if (rawRemovable.length === 0) {
    return buildInactiveSilencePlan(originalDurSec, [
      `Không tìm thấy khoảng im lặng đủ dài (≥ ${minSilenceSec.toFixed(2)}s sau vùng đệm thở & bảo vệ đuôi ${preserveTailSec.toFixed(2)}s) — giữ nguyên clip.`,
    ]);
  }

  // 2. Sort and merge overlapping/touching removable windows
  rawRemovable.sort((a, b) => a.startSec - b.startSec || a.endSec - b.endSec);
  const mergedRemovable: Array<{ startSec: number; endSec: number }> = [];
  for (const win of rawRemovable) {
    const prev = mergedRemovable[mergedRemovable.length - 1];
    if (prev && win.startSec <= prev.endSec + 0.001) {
      prev.endSec = Math.max(prev.endSec, win.endSec);
    } else {
      mergedRemovable.push({ startSec: win.startSec, endSec: win.endSec });
    }
  }

  // 3. Invert removable windows against [0, originalDurSec] and skip tiny < 0.15s slivers
  const rawKept: Array<{ startSec: number; endSec: number }> = [];
  let cursor = 0;
  for (const rem of mergedRemovable) {
    if (rem.startSec - cursor >= MIN_KEPT_SEGMENT_SEC) {
      rawKept.push({ startSec: round3(cursor), endSec: round3(rem.startSec) });
    }
    cursor = Math.max(cursor, rem.endSec);
  }
  if (originalDurSec - cursor >= MIN_KEPT_SEGMENT_SEC) {
    rawKept.push({ startSec: round3(cursor), endSec: originalDurSec });
  }

  // 4. Build final keptSegments and consistent removedIntervals partition
  let outCursor = 0;
  const keptSegments: KeptCutSegment[] = rawKept.map((seg, idx) => {
    const durationSec = round3(seg.endSec - seg.startSec);
    const outStartSec = round3(outCursor);
    const outEndSec = round3(outCursor + durationSec);
    outCursor = outEndSec;
    return {
      startSec: seg.startSec,
      endSec: seg.endSec,
      durationSec,
      outStartSec,
      outEndSec,
      punchInScale: mode === "cut01" && idx % 2 === 1 ? punchInScale : 1.0,
    };
  });

  const outputDurSec = round3(outCursor);
  if (keptSegments.length === 0 || outputDurSec < MIN_OUTPUT_DURATION_SEC) {
    return buildInactiveSilencePlan(originalDurSec, [
      `Thời lượng còn lại sau khi cắt (${outputDurSec.toFixed(2)}s) nhỏ hơn mức tối thiểu ${MIN_OUTPUT_DURATION_SEC.toFixed(2)}s — giữ nguyên clip.`,
    ]);
  }

  // Recompute exact removedIntervals as the complement of keptSegments in [0, originalDurSec]
  const removedIntervals: Array<{ startSec: number; endSec: number }> = [];
  let gapCursor = 0;
  for (const seg of keptSegments) {
    if (seg.startSec - gapCursor > 0.001) {
      removedIntervals.push({
        startSec: round3(gapCursor),
        endSec: seg.startSec,
      });
    }
    gapCursor = seg.endSec;
  }
  if (originalDurSec - gapCursor > 0.001) {
    removedIntervals.push({
      startSec: round3(gapCursor),
      endSec: originalDurSec,
    });
  }

  if (removedIntervals.length === 0) {
    return buildInactiveSilencePlan(originalDurSec, [
      "Không có khoảng im lặng nào bị loại bỏ — giữ nguyên clip.",
    ]);
  }

  const removedTotalSec = round3(Math.max(0, originalDurSec - outputDurSec));

  return {
    active: true,
    mode,
    keptSegments,
    removedIntervals,
    originalDurSec,
    outputDurSec,
    removedTotalSec,
    warnings: [],
  };
}

/**
 * Maps any pre-cut timestamp `tSec` (e.g. Auto-Caption or Hook timing) into the
 * exact post-cut output timeline. Timestamps inside a removed silence gap clamp
 * cleanly to the cut seam (`nextSeg.outStartSec` or `plan.outputDurSec`).
 */
export function mapTimeThroughSilencePlan(
  tSec: number,
  plan: SilenceRemovalPlan
): number {
  if (!Number.isFinite(tSec)) return 0;
  if (!plan.active || plan.keptSegments.length === 0) {
    return round3(clamp(tSec, 0, Math.max(0, plan.outputDurSec)));
  }

  const clamped = clamp(tSec, 0, Math.max(0, plan.originalDurSec));
  for (const seg of plan.keptSegments) {
    if (clamped < seg.startSec) {
      return seg.outStartSec;
    }
    if (clamped <= seg.endSec) {
      return round3(seg.outStartSec + (clamped - seg.startSec));
    }
  }
  return plan.outputDurSec;
}

/**
 * Builds a deterministic FFmpeg 5.1.4 WASM filter graph for AUD13 / CUT01.
 * Uses `settb=1/10000` before `split` to prevent integer PTS truncation,
 * optional face-safe upper-25% anchor punch-in on odd segments (`mode === "cut01"`),
 * and synchronous `concat=n=K:v=1:a=0|1`.
 */
export function buildSilenceCutFilterGraph(params: {
  plan: SilenceRemovalPlan;
  hasAudio: boolean;
  targetW: number;
  targetH: number;
  targetFps: number;
  videoInLabel?: string;
  audioInLabel?: string;
  videoOutLabel?: string;
  audioOutLabel?: string;
}): {
  filterGraph: string | null;
  videoOutLabel: string;
  audioOutLabel: string | null;
} {
  const vIn = wrapLabel(params.videoInLabel ?? "[0:v]");
  const aIn = wrapLabel(params.audioInLabel ?? "[0:a]");
  const vOut = wrapLabel(params.videoOutLabel ?? "[vcut]");
  const aOut = wrapLabel(params.audioOutLabel ?? "[acut]");

  if (!params.plan.active || params.plan.keptSegments.length === 0) {
    return {
      filterGraph: null,
      videoOutLabel: vIn,
      audioOutLabel: params.hasAudio ? aIn : null,
    };
  }

  const segs = params.plan.keptSegments;
  const k = segs.length;
  const targetW = Math.max(2, Math.round(params.targetW / 2) * 2);
  const targetH = Math.max(2, Math.round(params.targetH / 2) * 2);
  const targetFps = Math.max(1, Math.round(params.targetFps || 24));

  const chains: string[] = [];

  // Video split + trim (+ optional face-safe upper-25% punch-in for CUT01)
  if (k === 1) {
    const seg = segs[0];
    const punchFilter = buildPunchInFilter(seg.punchInScale, targetW, targetH);
    chains.push(
      `${vIn}settb=1/10000,trim=start=${seg.startSec.toFixed(3)}:end=${seg.endSec.toFixed(3)},setpts=PTS-STARTPTS${punchFilter},fps=${targetFps}${vOut}`
    );
  } else {
    const splitLabels = segs.map((_, i) => `[vsp${i}]`).join("");
    chains.push(`${vIn}settb=1/10000,split=${k}${splitLabels}`);
    for (let i = 0; i < k; i++) {
      const seg = segs[i];
      const punchFilter = buildPunchInFilter(seg.punchInScale, targetW, targetH);
      chains.push(
        `[vsp${i}]trim=start=${seg.startSec.toFixed(3)}:end=${seg.endSec.toFixed(3)},setpts=PTS-STARTPTS${punchFilter},fps=${targetFps}[vseg${i}]`
      );
    }
  }

  // Audio split + trim (synchronous with video)
  if (params.hasAudio) {
    if (k === 1) {
      const seg = segs[0];
      chains.push(
        `${aIn}atrim=start=${seg.startSec.toFixed(3)}:end=${seg.endSec.toFixed(3)},asetpts=PTS-STARTPTS${aOut}`
      );
    } else {
      const asplitLabels = segs.map((_, i) => `[asp${i}]`).join("");
      chains.push(`${aIn}asplit=${k}${asplitLabels}`);
      for (let i = 0; i < k; i++) {
        const seg = segs[i];
        chains.push(
          `[asp${i}]atrim=start=${seg.startSec.toFixed(3)}:end=${seg.endSec.toFixed(3)},asetpts=PTS-STARTPTS[aseg${i}]`
        );
      }
    }
  }

  // Synchronous concat for multi-segment plans
  if (k > 1) {
    if (params.hasAudio) {
      const concatInputs = segs
        .map((_, i) => `[vseg${i}][aseg${i}]`)
        .join("");
      chains.push(`${concatInputs}concat=n=${k}:v=1:a=1${vOut}${aOut}`);
    } else {
      const concatInputs = segs.map((_, i) => `[vseg${i}]`).join("");
      chains.push(`${concatInputs}concat=n=${k}:v=1:a=0${vOut}`);
    }
  }

  return {
    filterGraph: chains.join(";"),
    videoOutLabel: vOut,
    audioOutLabel: params.hasAudio ? aOut : null,
  };
}

function buildPunchInFilter(
  punchInScale: number,
  targetW: number,
  targetH: number
): string {
  if (!Number.isFinite(punchInScale) || punchInScale <= 1.001) {
    return "";
  }
  const overW = Math.max(
    targetW + 2,
    Math.round((targetW * punchInScale) / 2) * 2
  );
  const overH = Math.max(
    targetH + 2,
    Math.round((targetH * punchInScale) / 2) * 2
  );
  // Face-safe upper-25% vertical anchor; setsar=1 prevents FFmpeg 5.1.4 concat SAR mismatch
  return `,scale=${overW}:${overH},crop=${targetW}:${targetH}:(iw-${targetW})/2:(ih-${targetH})*0.25,setsar=1`;
}

// ---------------------------------------------------------------------------
// 2. CUT03 (J-Cut) & CUT04 (L-Cut)
// ---------------------------------------------------------------------------

export interface JLCutSceneAudioSpec {
  sceneNumber: number;
  inputIdx: number;
  sourceStartSec: number;
  sourceEndSec: number;
  rawDurationSec: number;
  projectStartSec: number;
  projectEndSec: number;
  effectiveJCutLeadSec: number;
  effectiveLCutTailSec: number;
  hasAudio: boolean;
  isVeoLipSync: boolean;
  effectiveSpeed?: number;
}

export interface JLCutSceneWindow {
  sceneNumber: number;
  audioSrcStartSec: number;
  audioSrcEndSec: number;
  projectDelayMs: number;
  effectiveJCutLeadSec: number;
  effectiveLCutTailSec: number;
}

export interface JLCutAudioGraphResult {
  active: boolean;
  filterChains: string[];
  outputLabel: string | null;
  sceneWindows: JLCutSceneWindow[];
  warnings: string[];
}

/**
 * Builds an FFmpeg 5.1.4 WASM audio filter graph for CUT03 (J-Cut) & CUT04 (L-Cut).
 * Audio of scene `i` may start up to `lead` seconds earlier (into scene `i-1`'s video)
 * and/or continue up to `tail` seconds later (over scene `i+1`'s video), strictly clamped
 * to real available source handles and project boundaries.
 *
 * Lip-sync guarantee: scene `i`'s speech at `sourceStartSec` lands at
 * `(projectStartSec - lead) + lead = projectStartSec` (0ms lip-sync drift).
 * All overlapping audio beds are mixed with `amix ... normalize=0` so voice gain never drops.
 */
export function buildJLCutAudioGraph(params: {
  scenes: JLCutSceneAudioSpec[];
  totalProjectDurationSec: number;
  outputLabel?: string;
}): JLCutAudioGraphResult {
  const outLabel = wrapLabel(params.outputLabel ?? "[ajl_mix]");
  const totalDur = round3(
    Math.max(
      0.05,
      Number.isFinite(params.totalProjectDurationSec)
        ? params.totalProjectDurationSec
        : 0.05
    )
  );
  const warnings: string[] = [];

  if (!params.scenes || params.scenes.length === 0) {
    return {
      active: false,
      filterChains: [],
      outputLabel: null,
      sceneWindows: [],
      warnings,
    };
  }

  // First pass: clamp lead & tail against scene index, source handles, and project bounds
  const resolved = params.scenes.map((scene, i) => {
    const rawDur = Math.max(
      0.05,
      Number.isFinite(scene.rawDurationSec) ? scene.rawDurationSec : 8
    );
    const srcStart = clamp(scene.sourceStartSec, 0, rawDur);
    const srcEnd = clamp(scene.sourceEndSec, srcStart, rawDur);
    const projStart = clamp(scene.projectStartSec, 0, totalDur);
    const projEnd = clamp(scene.projectEndSec, projStart, totalDur);

    const reqLead = Math.max(
      0,
      Number.isFinite(scene.effectiveJCutLeadSec)
        ? scene.effectiveJCutLeadSec
        : 0
    );
    const reqTail = Math.max(
      0,
      Number.isFinite(scene.effectiveLCutTailSec)
        ? scene.effectiveLCutTailSec
        : 0
    );

    if (!scene.hasAudio) {
      return {
        scene,
        idx: i,
        hasAudio: false,
        lead: 0,
        tail: 0,
        audioSrcStart: srcStart,
        audioSrcEnd: srcEnd,
        projectDelayMs: Math.max(0, Math.round(projStart * 1000)),
      };
    }

    if (i === 0 && reqLead > 0.01) {
      warnings.push(
        `Cảnh đầu SC-0${scene.sceneNumber} không thể J-Cut trước 0s — đã đặt về 0s.`
      );
    }
    if (i === params.scenes.length - 1 && reqTail > 0.01) {
      warnings.push(
        `Cảnh cuối SC-0${scene.sceneNumber} không thể L-Cut vượt cuối video — đã đặt về 0s.`
      );
    }

    const lead =
      i === 0
        ? 0
        : round3(Math.min(reqLead, srcStart, projStart));
    const tail =
      i === params.scenes.length - 1
        ? 0
        : round3(
            Math.min(
              reqTail,
              Math.max(0, rawDur - srcEnd),
              Math.max(0, totalDur - projEnd)
            )
          );

    const audioSrcStart = round3(Math.max(0, srcStart - lead));
    const audioSrcEnd = round3(Math.min(rawDur, srcEnd + tail));
    const projectDelayMs = Math.max(0, Math.round((projStart - lead) * 1000));

    return {
      scene,
      idx: i,
      hasAudio: true,
      lead,
      tail,
      audioSrcStart,
      audioSrcEnd,
      projectDelayMs,
    };
  });

  // Only activate when at least 1 audio scene actually has a J-Cut or L-Cut > 0.01s
  const hasAnyJL = resolved.some(
    (r) => r.hasAudio && (r.lead > 0.01 || r.tail > 0.01)
  );
  if (!hasAnyJL) {
    return {
      active: false,
      filterChains: [],
      outputLabel: null,
      sceneWindows: [],
      warnings,
    };
  }

  const filterChains: string[] = [];
  const activeLabels: string[] = [];
  const sceneWindows: JLCutSceneWindow[] = [];

  for (const r of resolved) {
    if (!r.hasAudio) continue;

    const speed =
      !r.scene.isVeoLipSync &&
      typeof r.scene.effectiveSpeed === "number" &&
      Number.isFinite(r.scene.effectiveSpeed) &&
      Math.abs(r.scene.effectiveSpeed - 1.0) > 0.005
        ? clamp(r.scene.effectiveSpeed, 0.5, 4.0)
        : 1.0;

    const rawWindowDur = Math.max(0.05, r.audioSrcEnd - r.audioSrcStart);
    const audioDur = Math.max(0.05, rawWindowDur / speed);
    const fadeDur = Math.min(0.03, round3(audioDur / 2));
    const fadeOutStart = Math.max(0, audioDur - fadeDur);
    const atempoFilter = buildAtempoChain(speed);

    const label = `[ajl${r.idx}]`;
    filterChains.push(
      `[${r.scene.inputIdx}:a]atrim=start=${r.audioSrcStart.toFixed(3)}:end=${r.audioSrcEnd.toFixed(3)},asetpts=PTS-STARTPTS${atempoFilter},afade=t=in:st=0:d=${fadeDur.toFixed(3)},afade=t=out:st=${fadeOutStart.toFixed(3)}:d=${fadeDur.toFixed(3)},adelay=${r.projectDelayMs}|${r.projectDelayMs},aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo${label}`
    );

    activeLabels.push(label);
    sceneWindows.push({
      sceneNumber: r.scene.sceneNumber,
      audioSrcStartSec: r.audioSrcStart,
      audioSrcEndSec: r.audioSrcEnd,
      projectDelayMs: r.projectDelayMs,
      effectiveJCutLeadSec: r.lead,
      effectiveLCutTailSec: r.tail,
    });
  }

  if (activeLabels.length === 0) {
    return {
      active: false,
      filterChains: [],
      outputLabel: null,
      sceneWindows: [],
      warnings,
    };
  }

  if (activeLabels.length === 1) {
    filterChains.push(
      `${activeLabels[0]}atrim=0:${totalDur.toFixed(3)},asetpts=PTS-STARTPTS${outLabel}`
    );
  } else {
    filterChains.push(
      `${activeLabels.join("")}amix=inputs=${activeLabels.length}:duration=longest:dropout_transition=0:normalize=0,atrim=0:${totalDur.toFixed(3)},asetpts=PTS-STARTPTS${outLabel}`
    );
  }

  return {
    active: true,
    filterChains,
    outputLabel: outLabel,
    sceneWindows,
    warnings,
  };
}
