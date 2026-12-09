import type {
  BrollOverlayConfig,
  CutawayClipConfig,
  DeliveryMode,
  InsertShotConfig,
  LoopEndingConfig,
  MontageConfig,
  SceneSpeakingMode,
} from "@/types/agent";

const MAX_VISUAL_OVERLAY_LAYERS = 6;
const MAX_INSERT_SHOTS = 3;
const MIN_MONTAGE_SHOT_SEC = 0.6;
const MAX_MONTAGE_SHOT_SEC = 2.5;
const DEFAULT_MONTAGE_SHOT_SEC = 1.2;
const MIN_SEGMENT_SEC = 0.02;

function toFinite(value: number | undefined | null, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.min(max, Math.max(min, value));
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function fmtSec(value: number): string {
  return round3(value).toFixed(3);
}

// ============================================================================
// 1. CUT08 (Montage) — Shot Order & Rhythm Planner
// ============================================================================

export interface MontageSceneDescriptor {
  sceneNumber: number;
  speakingMode?: SceneSpeakingMode;
  rawDurationSec?: number;
}

export interface MontagePlanResult {
  active: boolean;
  orderedSceneNumbers: number[];
  perSceneDurationSec: Record<number, number>;
  warnings: string[];
}

export function resolveMontagePlan(params: {
  scenes: MontageSceneDescriptor[];
  montage?: MontageConfig;
  beatMapRecommendedCutsSec?: number[];
  briefDeliveryMode?: DeliveryMode | null;
}): MontagePlanResult {
  const { scenes, montage, beatMapRecommendedCutsSec, briefDeliveryMode } = params;
  const warnings: string[] = [];

  const sceneByNumber = new Map<number, MontageSceneDescriptor>();
  const defaultOrder: number[] = [];
  for (const scene of scenes) {
    if (!sceneByNumber.has(scene.sceneNumber)) {
      sceneByNumber.set(scene.sceneNumber, scene);
      defaultOrder.push(scene.sceneNumber);
    }
  }

  if (!montage?.enabled) {
    return {
      active: false,
      orderedSceneNumbers: defaultOrder,
      perSceneDurationSec: {},
      warnings,
    };
  }

  if (defaultOrder.length < 2) {
    warnings.push("Montage (CUT08) cần ít nhất 2 cảnh để kích hoạt.");
    return {
      active: false,
      orderedSceneNumbers: defaultOrder,
      perSceneDurationSec: {},
      warnings,
    };
  }

  // Resolve orderedSceneNumbers: filter sceneOrder to valid existing scene numbers
  let orderedSceneNumbers = defaultOrder;
  if (Array.isArray(montage.sceneOrder) && montage.sceneOrder.length > 0) {
    const seen = new Set<number>();
    const filtered: number[] = [];
    for (const num of montage.sceneOrder) {
      if (sceneByNumber.has(num) && !seen.has(num)) {
        seen.add(num);
        filtered.push(num);
      }
    }
    if (filtered.length >= 2) {
      orderedSceneNumbers = filtered;
    } else if (filtered.length > 0) {
      // Append remaining scenes in original order when specified subset has < 2 valid scenes
      orderedSceneNumbers = [
        ...filtered,
        ...defaultOrder.filter((num) => !seen.has(num)),
      ];
    }
  }

  const lipSyncSceneNumbers: number[] = [];
  const eligibleSceneNumbers: number[] = [];
  const isTalkingHeadBrief = briefDeliveryMode === "veo_talking_head";

  for (const num of orderedSceneNumbers) {
    const scene = sceneByNumber.get(num);
    const isLipSync =
      scene?.speakingMode === "veo_lip_sync" ||
      (isTalkingHeadBrief && scene?.speakingMode !== "silent_broll");
    if (isLipSync) {
      lipSyncSceneNumbers.push(num);
    } else {
      eligibleSceneNumbers.push(num);
    }
  }

  if (lipSyncSceneNumbers.length > 0) {
    warnings.push(
      `Montage (CUT08) không cắt ngắn cảnh nói khớp miệng (Veo lip-sync: cảnh ${lipSyncSceneNumbers.join(", ")}) để bảo toàn đồng bộ khẩu hình.`
    );
  }

  if (eligibleSceneNumbers.length === 0) {
    warnings.push(
      "Tất cả cảnh đều là Talking-Head / Veo lip-sync nên Montage (CUT08) đã tạm tắt."
    );
    return {
      active: false,
      orderedSceneNumbers: defaultOrder,
      perSceneDurationSec: {},
      warnings,
    };
  }

  const clampedShotSec = round3(
    clamp(
      toFinite(montage.shotDurationSec, DEFAULT_MONTAGE_SHOT_SEC),
      MIN_MONTAGE_SHOT_SEC,
      MAX_MONTAGE_SHOT_SEC
    )
  );

  // Extract valid beat intervals in [0.6, 2.5] when syncToBeatMap is enabled
  const beatIntervals: number[] = [];
  if (
    montage.syncToBeatMap &&
    Array.isArray(beatMapRecommendedCutsSec) &&
    beatMapRecommendedCutsSec.length > 0
  ) {
    const sortedCuts = Array.from(
      new Set(
        beatMapRecommendedCutsSec
          .filter((t) => typeof t === "number" && Number.isFinite(t) && t >= 0)
          .map(round3)
      )
    ).sort((a, b) => a - b);

    if (
      sortedCuts.length > 0 &&
      sortedCuts[0] >= MIN_MONTAGE_SHOT_SEC &&
      sortedCuts[0] <= MAX_MONTAGE_SHOT_SEC
    ) {
      beatIntervals.push(sortedCuts[0]);
    }
    for (let i = 1; i < sortedCuts.length; i++) {
      const delta = round3(sortedCuts[i] - sortedCuts[i - 1]);
      if (delta >= MIN_MONTAGE_SHOT_SEC && delta <= MAX_MONTAGE_SHOT_SEC) {
        beatIntervals.push(delta);
      }
    }
  }

  const perSceneDurationSec: Record<number, number> = {};
  for (let i = 0; i < eligibleSceneNumbers.length; i++) {
    const sceneNumber = eligibleSceneNumbers[i];
    const scene = sceneByNumber.get(sceneNumber);
    const desired =
      beatIntervals.length > 0
        ? beatIntervals[i % beatIntervals.length]
        : clampedShotSec;
    const rawDur = scene?.rawDurationSec;
    const effective =
      typeof rawDur === "number" && Number.isFinite(rawDur) && rawDur > 0
        ? round3(Math.min(desired, rawDur))
        : desired;
    perSceneDurationSec[sceneNumber] = effective;
  }

  return {
    active: true,
    orderedSceneNumbers,
    perSceneDurationSec,
    warnings,
  };
}

// ============================================================================
// 2. CUT05 (Cutaway), CUT06 (B-roll Overlay), CUT07 (Reaction)
// ============================================================================

export interface ResolvedVisualLayer {
  id: string;
  kind: "cutaway" | "broll" | "reaction";
  sourceUrl: string;
  startSec: number;
  endSec: number;
  durationSec: number;
  sourceStartSec: number;
  audioMode: "mute" | "mix";
  reactionGain: number;
}

export interface VisualOverlayLayersPlan {
  layers: ResolvedVisualLayer[];
  warnings: string[];
}

export function buildVisualOverlayLayersPlan(params: {
  cutaways?: CutawayClipConfig[];
  brollOverlays?: BrollOverlayConfig[];
  timelineDurationSec: number;
  maxLayers?: number;
}): VisualOverlayLayersPlan {
  const { cutaways = [], brollOverlays = [], timelineDurationSec } = params;
  const warnings: string[] = [];

  if (!Number.isFinite(timelineDurationSec) || timelineDurationSec <= 0) {
    return { layers: [], warnings };
  }

  const maxCap = Math.min(
    MAX_VISUAL_OVERLAY_LAYERS,
    Math.max(1, Math.floor(toFinite(params.maxLayers, MAX_VISUAL_OVERLAY_LAYERS)))
  );

  const normalized: ResolvedVisualLayer[] = [];

  for (const item of cutaways) {
    if (!item.enabled) continue;
    const label = item.sourceLabel || item.id;
    const kindTag = item.kind === "reaction" ? "Reaction (CUT07)" : "Cutaway (CUT05)";
    const sourceUrl = (item.sourceUrl || "").trim();
    if (!sourceUrl) {
      warnings.push(`Bỏ qua ${kindTag} "${label}" vì chưa chọn nguồn video.`);
      continue;
    }

    const startSec = round3(clamp(toFinite(item.atProjectSec, 0), 0, timelineDurationSec));
    const clampedDur = clamp(toFinite(item.durationSec, 1.5), 0.4, 6.0);
    const endSec = round3(clamp(startSec + clampedDur, startSec, timelineDurationSec));
    const durationSec = round3(endSec - startSec);

    if (durationSec < 0.2) {
      warnings.push(
        `Bỏ qua ${kindTag} "${label}" vì thời điểm chèn (${startSec}s) vượt sát cuối timeline (${round3(timelineDurationSec)}s).`
      );
      continue;
    }

    const sourceStartSec = round3(Math.max(0, toFinite(item.sourceStartSec, 0)));
    const kind: "cutaway" | "reaction" =
      item.kind === "reaction" ? "reaction" : "cutaway";
    const audioMode: "mute" | "mix" =
      kind === "reaction" && item.audioMode === "mix" ? "mix" : "mute";
    const reactionGain =
      audioMode === "mix"
        ? round3(clamp(toFinite(item.reactionGainPct, 60), 0, 150) / 100)
        : 0;

    normalized.push({
      id: item.id,
      kind,
      sourceUrl,
      startSec,
      endSec,
      durationSec,
      sourceStartSec,
      audioMode,
      reactionGain,
    });
  }

  for (const item of brollOverlays) {
    if (!item.enabled) continue;
    const label = item.sourceLabel || item.id;
    const sourceUrl = (item.sourceUrl || "").trim();
    if (!sourceUrl) {
      warnings.push(`Bỏ qua B-roll Overlay (CUT06) "${label}" vì chưa chọn nguồn video.`);
      continue;
    }

    const startSec = round3(clamp(toFinite(item.startProjectSec, 0), 0, timelineDurationSec));
    const endSec = round3(
      clamp(toFinite(item.endProjectSec, startSec + 2.0), 0, timelineDurationSec)
    );
    const durationSec = round3(endSec - startSec);

    if (durationSec < 0.2) {
      warnings.push(
        `Bỏ qua B-roll Overlay (CUT06) "${label}" vì khoảng thời gian [${startSec}s, ${endSec}s] quá ngắn hoặc không hợp lệ.`
      );
      continue;
    }

    const sourceStartSec = round3(Math.max(0, toFinite(item.sourceStartSec, 0)));

    normalized.push({
      id: item.id,
      kind: "broll",
      sourceUrl,
      startSec,
      endSec,
      durationSec,
      sourceStartSec,
      audioMode: "mute",
      reactionGain: 0,
    });
  }

  normalized.sort((a, b) => {
    if (a.startSec !== b.startSec) return a.startSec - b.startSec;
    if (a.endSec !== b.endSec) return a.endSec - b.endSec;
    return a.id.localeCompare(b.id);
  });

  if (normalized.length > maxCap) {
    warnings.push(
      `Giới hạn tối đa ${maxCap} lớp phủ hình ảnh (Cutaway/B-roll/Reaction) để đảm bảo bộ nhớ WASM; đã bỏ qua ${normalized.length - maxCap} lớp dư.`
    );
    return {
      layers: normalized.slice(0, maxCap),
      warnings,
    };
  }

  return {
    layers: normalized,
    warnings,
  };
}

export interface ReactionAudioChain {
  inputIdx: number;
  delayMs: number;
  durationSec: number;
  gain: number;
  label: string;
  chain: string;
}

export interface VisualOverlayFilterGraphResult {
  filterParts: string[];
  videoOutLabel: string;
  reactionAudioChains: ReactionAudioChain[];
}

export function buildVisualOverlayFilterGraph(params: {
  layers: ResolvedVisualLayer[];
  baseVideoLabel?: string;
  firstLayerInputIdx: number;
  targetW: number;
  targetH: number;
  targetFps: number;
  videoOutLabel?: string;
}): VisualOverlayFilterGraphResult {
  const {
    layers,
    baseVideoLabel = "[0:v]",
    firstLayerInputIdx,
    targetW,
    targetH,
    targetFps,
    videoOutLabel = "[voverlay]",
  } = params;

  if (layers.length === 0) {
    return {
      filterParts: [],
      videoOutLabel: baseVideoLabel,
      reactionAudioChains: [],
    };
  }

  const w = Math.max(2, Math.round(toFinite(targetW, 720)));
  const h = Math.max(2, Math.round(toFinite(targetH, 1280)));
  const fps = Math.max(1, Math.round(toFinite(targetFps, 30)));

  const filterParts: string[] = [];
  const reactionAudioChains: ReactionAudioChain[] = [];
  let prevV = baseVideoLabel;

  for (let k = 0; k < layers.length; k++) {
    const layer = layers[k];
    const idx = firstLayerInputIdx + k;
    const ovLabel = `[ov${k}]`;
    const nextV = k === layers.length - 1 ? videoOutLabel : `[vov${k}]`;
    const startStr = fmtSec(layer.startSec);
    const endStr = fmtSec(layer.endSec);

    // Input idx must be opened with `-ss ${layer.sourceStartSec} -t ${layer.durationSec} -i <file>`
    // so FFmpeg 5.1.4 WASM only decodes the exact needed duration.
    filterParts.push(
      `[${idx}:v]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},setsar=1,fps=${fps},setpts=PTS-STARTPTS+${startStr}/TB${ovLabel}`
    );
    filterParts.push(
      `${prevV}${ovLabel}overlay=0:0:enable='between(t,${startStr},${endStr})':eof_action=pass${nextV}`
    );

    if (
      layer.kind === "reaction" &&
      layer.audioMode === "mix" &&
      layer.reactionGain > 0
    ) {
      const delayMs = Math.max(0, Math.round(layer.startSec * 1000));
      const label = `[areact${k}]`;
      const durStr = fmtSec(layer.durationSec);
      const gainStr = layer.reactionGain.toFixed(3);
      const chain = `[${idx}:a]atrim=0:${durStr},asetpts=PTS-STARTPTS,volume=${gainStr},adelay=${delayMs}|${delayMs},aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo${label}`;
      reactionAudioChains.push({
        inputIdx: idx,
        delayMs,
        durationSec: layer.durationSec,
        gain: layer.reactionGain,
        label,
        chain,
      });
    }

    prevV = nextV;
  }

  return {
    filterParts,
    videoOutLabel: prevV,
    reactionAudioChains,
  };
}

// ============================================================================
// 3. CUT09 (Insert Shot) — Splice Planner, Time Remapper & Filter Builder
// ============================================================================

export interface ResolvedInsertShot {
  id: string;
  sourceUrl: string;
  sourceLabel?: string;
  atProjectSec: number;
  durationSec: number;
  sourceStartSec: number;
  keepInsertAudio: boolean;
  finalStartSec: number;
  finalEndSec: number;
}

export interface InsertShotsPlanResult {
  inserts: ResolvedInsertShot[];
  totalAddedSec: number;
  newTotalDurSec: number;
  warnings: string[];
}

export function resolveInsertShotsPlan(params: {
  insertShots?: InsertShotConfig[];
  baseTimelineDurSec: number;
}): InsertShotsPlanResult {
  const { insertShots = [], baseTimelineDurSec } = params;
  const warnings: string[] = [];
  const baseDur = round3(Math.max(0, toFinite(baseTimelineDurSec, 0)));

  if (baseDur <= 0 || insertShots.length === 0) {
    return {
      inserts: [],
      totalAddedSec: 0,
      newTotalDurSec: baseDur,
      warnings,
    };
  }

  const candidates: Array<{
    orderIdx: number;
    id: string;
    sourceUrl: string;
    sourceLabel?: string;
    atProjectSec: number;
    durationSec: number;
    sourceStartSec: number;
    keepInsertAudio: boolean;
  }> = [];

  for (let i = 0; i < insertShots.length; i++) {
    const item = insertShots[i];
    if (!item.enabled) continue;
    const label = item.sourceLabel || item.id;
    const sourceUrl = (item.sourceUrl || "").trim();
    if (!sourceUrl) {
      warnings.push(`Bỏ qua Insert Shot (CUT09) "${label}" vì chưa chọn nguồn video.`);
      continue;
    }

    const atProjectSec = round3(clamp(toFinite(item.atProjectSec, 0), 0, baseDur));
    const durationSec = round3(clamp(toFinite(item.durationSec, 1.5), 0.5, 5.0));
    const sourceStartSec = round3(Math.max(0, toFinite(item.sourceStartSec, 0)));

    candidates.push({
      orderIdx: i,
      id: item.id,
      sourceUrl,
      sourceLabel: item.sourceLabel,
      atProjectSec,
      durationSec,
      sourceStartSec,
      keepInsertAudio: Boolean(item.keepInsertAudio),
    });
  }

  candidates.sort((a, b) => {
    if (a.atProjectSec !== b.atProjectSec) return a.atProjectSec - b.atProjectSec;
    return a.orderIdx - b.orderIdx;
  });

  if (candidates.length > MAX_INSERT_SHOTS) {
    warnings.push(
      `Giới hạn tối đa ${MAX_INSERT_SHOTS} Insert Shot (CUT09) trên mỗi video để giữ ổn định bộ nhớ WASM; đã bỏ qua ${candidates.length - MAX_INSERT_SHOTS} cảnh chèn dư.`
    );
  }

  const capped = candidates.slice(0, MAX_INSERT_SHOTS);
  const inserts: ResolvedInsertShot[] = [];
  let cumulativeShift = 0;

  for (const item of capped) {
    const finalStartSec = round3(item.atProjectSec + cumulativeShift);
    const finalEndSec = round3(finalStartSec + item.durationSec);
    cumulativeShift = round3(cumulativeShift + item.durationSec);

    inserts.push({
      id: item.id,
      sourceUrl: item.sourceUrl,
      sourceLabel: item.sourceLabel,
      atProjectSec: item.atProjectSec,
      durationSec: item.durationSec,
      sourceStartSec: item.sourceStartSec,
      keepInsertAudio: item.keepInsertAudio,
      finalStartSec,
      finalEndSec,
    });
  }

  return {
    inserts,
    totalAddedSec: cumulativeShift,
    newTotalDurSec: round3(baseDur + cumulativeShift),
    warnings,
  };
}

export function mapProjectTimeWithInserts(
  originalProjectSec: number,
  resolvedInserts: ResolvedInsertShot[]
): number {
  if (!Number.isFinite(originalProjectSec)) return 0;
  let shifted = originalProjectSec;
  for (const ins of resolvedInserts) {
    if (ins.atProjectSec <= originalProjectSec) {
      shifted += ins.durationSec;
    }
  }
  return round3(shifted);
}

export interface InsertSpliceFilterGraphResult {
  filterGraph: string | null;
  videoOutLabel: string;
  audioOutLabel: string | null;
}

export function buildInsertSpliceFilterGraph(params: {
  inserts: ResolvedInsertShot[];
  baseTimelineDurSec: number;
  baseHasAudio: boolean;
  firstInsertInputIdx: number;
  targetW: number;
  targetH: number;
  targetFps: number;
  insertHasAudioFlags?: boolean[];
}): InsertSpliceFilterGraphResult {
  const {
    inserts,
    baseTimelineDurSec,
    baseHasAudio,
    firstInsertInputIdx,
    targetW,
    targetH,
    targetFps,
    insertHasAudioFlags,
  } = params;

  const baseDur = round3(Math.max(0, toFinite(baseTimelineDurSec, 0)));
  if (inserts.length === 0 || baseDur <= 0) {
    return {
      filterGraph: null,
      videoOutLabel: "[0:v]",
      audioOutLabel: baseHasAudio ? "[0:a]" : null,
    };
  }

  const w = Math.max(2, Math.round(toFinite(targetW, 720)));
  const h = Math.max(2, Math.round(toFinite(targetH, 1280)));
  const fps = Math.max(1, Math.round(toFinite(targetFps, 30)));

  // Preserve original indices for input mapping while ensuring ascending splice order
  const orderedInserts = inserts
    .map((insert, inputOffset) => ({ insert, inputOffset }))
    .sort((a, b) => a.insert.atProjectSec - b.insert.atProjectSec);

  type SpliceSegment =
    | { kind: "base"; baseIdx: number; startSec: number; endSec: number }
    | { kind: "insert"; inputOffset: number; insert: ResolvedInsertShot };

  const segments: SpliceSegment[] = [];
  let cursor = 0;
  let baseSegCount = 0;

  for (const entry of orderedInserts) {
    const cutPt = round3(clamp(entry.insert.atProjectSec, cursor, baseDur));
    if (cutPt - cursor >= MIN_SEGMENT_SEC) {
      segments.push({
        kind: "base",
        baseIdx: baseSegCount,
        startSec: cursor,
        endSec: cutPt,
      });
      baseSegCount++;
    }
    segments.push({
      kind: "insert",
      inputOffset: entry.inputOffset,
      insert: entry.insert,
    });
    cursor = cutPt;
  }

  if (baseDur - cursor >= MIN_SEGMENT_SEC) {
    segments.push({
      kind: "base",
      baseIdx: baseSegCount,
      startSec: cursor,
      endSec: baseDur,
    });
    baseSegCount++;
  }

  const parts: string[] = [];

  // Normalize & split [0:v] (settb=1/10000 BEFORE split so FFmpeg 5.1.4 WASM never truncates PTS)
  if (baseSegCount === 1) {
    parts.push(
      `[0:v]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},setsar=1,fps=${fps},settb=1/10000[bvsrc0]`
    );
  } else if (baseSegCount > 1) {
    const splitLabels = Array.from(
      { length: baseSegCount },
      (_, idx) => `[bvsrc${idx}]`
    ).join("");
    parts.push(
      `[0:v]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},setsar=1,fps=${fps},settb=1/10000,split=${baseSegCount}${splitLabels}`
    );
  }

  if (baseHasAudio) {
    if (baseSegCount === 1) {
      parts.push(
        `[0:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo[basrc0]`
      );
    } else if (baseSegCount > 1) {
      const asplitLabels = Array.from(
        { length: baseSegCount },
        (_, idx) => `[basrc${idx}]`
      ).join("");
      parts.push(
        `[0:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,asplit=${baseSegCount}${asplitLabels}`
      );
    }
  }

  const concatInputs: string[] = [];

  for (const seg of segments) {
    if (seg.kind === "base") {
      const startStr = fmtSec(seg.startSec);
      const endStr = fmtSec(seg.endSec);
      const vLabel = `[bsegv${seg.baseIdx}]`;
      parts.push(
        `[bvsrc${seg.baseIdx}]trim=start=${startStr}:end=${endStr},setpts=PTS-STARTPTS${vLabel}`
      );
      if (baseHasAudio) {
        const aLabel = `[bsega${seg.baseIdx}]`;
        parts.push(
          `[basrc${seg.baseIdx}]atrim=start=${startStr}:end=${endStr},asetpts=PTS-STARTPTS${aLabel}`
        );
        concatInputs.push(`${vLabel}${aLabel}`);
      } else {
        concatInputs.push(vLabel);
      }
    } else {
      const insInputIdx = firstInsertInputIdx + seg.inputOffset;
      const durStr = fmtSec(seg.insert.durationSec);
      const vLabel = `[isegv${seg.inputOffset}]`;

      parts.push(
        `[${insInputIdx}:v]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},setsar=1,fps=${fps},settb=1/10000,trim=0:${durStr},setpts=PTS-STARTPTS${vLabel}`
      );

      if (baseHasAudio) {
        const aLabel = `[isega${seg.inputOffset}]`;
        const insertHasAudio = insertHasAudioFlags
          ? insertHasAudioFlags[seg.inputOffset] !== false
          : true;
        if (seg.insert.keepInsertAudio && insertHasAudio) {
          parts.push(
            `[${insInputIdx}:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,atrim=0:${durStr},asetpts=PTS-STARTPTS${aLabel}`
          );
        } else {
          parts.push(
            `anullsrc=r=44100:cl=stereo,aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,atrim=0:${durStr},asetpts=PTS-STARTPTS${aLabel}`
          );
        }
        concatInputs.push(`${vLabel}${aLabel}`);
      } else {
        concatInputs.push(vLabel);
      }
    }
  }

  const videoOutLabel = "[vsplice]";
  const audioOutLabel = baseHasAudio ? "[asplice]" : null;
  parts.push(
    `${concatInputs.join("")}concat=n=${segments.length}:v=1:a=${baseHasAudio ? 1 : 0}${videoOutLabel}${audioOutLabel ?? ""}`
  );

  return {
    filterGraph: parts.join(";"),
    videoOutLabel,
    audioOutLabel,
  };
}

// ============================================================================
// 4. CUT10 (Loop Ending) — Seamless 2x / 3x Repeat Filter Builder
// ============================================================================

export interface LoopEndingFilterGraphResult {
  active: boolean;
  loopCount: number;
  effectiveSeamCrossfadeSec: number;
  expectedOutputDurSec: number;
  filterGraph: string | null;
  videoOutLabel: string;
  audioOutLabel: string | null;
}

export function buildLoopEndingFilterGraph(params: {
  loopEnding?: LoopEndingConfig;
  baseDurSec: number;
  hasAudio: boolean;
  targetFps: number;
}): LoopEndingFilterGraphResult {
  const { loopEnding, baseDurSec, hasAudio, targetFps } = params;

  const safeBaseDur =
    Number.isFinite(baseDurSec) && baseDurSec > 0 ? round3(baseDurSec) : 0;

  if (
    !loopEnding?.enabled ||
    !Number.isFinite(loopEnding.loopCount) ||
    loopEnding.loopCount < 2 ||
    safeBaseDur < 0.5
  ) {
    return {
      active: false,
      loopCount: 1,
      effectiveSeamCrossfadeSec: 0,
      expectedOutputDurSec: safeBaseDur,
      filterGraph: null,
      videoOutLabel: "[0:v]",
      audioOutLabel: hasAudio ? "[0:a]" : null,
    };
  }

  const loopCount: 2 | 3 = loopEnding.loopCount >= 3 ? 3 : 2;
  const fps = Math.max(1, Math.round(toFinite(targetFps, 30)));

  const rawCf = toFinite(loopEnding.seamCrossfadeSec, 0);
  const maxCf = Math.min(0.5, safeBaseDur * 0.25);
  const effectiveSeamCrossfadeSec =
    rawCf > 0 && maxCf >= 0.15 ? round3(clamp(rawCf, 0.15, maxCf)) : 0;

  const vSplitLabels = Array.from({ length: loopCount }, (_, i) => `[lv${i}]`);
  const aSplitLabels = Array.from({ length: loopCount }, (_, i) => `[la${i}]`);

  const parts: string[] = [];
  parts.push(
    `[0:v]fps=${fps},settb=1/10000,setpts=PTS-STARTPTS,split=${loopCount}${vSplitLabels.join("")}`
  );

  if (hasAudio) {
    parts.push(
      `[0:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,asetpts=PTS-STARTPTS,asplit=${loopCount}${aSplitLabels.join("")}`
    );
  }

  const videoOutLabel = "[vloop]";
  const audioOutLabel = hasAudio ? "[aloop]" : null;

  if (effectiveSeamCrossfadeSec === 0) {
    const concatInputs: string[] = [];
    for (let i = 0; i < loopCount; i++) {
      concatInputs.push(`${vSplitLabels[i]}${hasAudio ? aSplitLabels[i] : ""}`);
    }
    parts.push(
      `${concatInputs.join("")}concat=n=${loopCount}:v=1:a=${hasAudio ? 1 : 0}${videoOutLabel}${audioOutLabel ?? ""}`
    );

    return {
      active: true,
      loopCount,
      effectiveSeamCrossfadeSec: 0,
      expectedOutputDurSec: round3(loopCount * safeBaseDur),
      filterGraph: parts.join(";"),
      videoOutLabel,
      audioOutLabel,
    };
  }

  // Seam crossfade loop (xfade dissolve + acrossfade tri)
  const cf = effectiveSeamCrossfadeSec;
  const cfStr = fmtSec(cf);

  let prevV = vSplitLabels[0];
  for (let i = 1; i < loopCount; i++) {
    const offset = round3(i * (safeBaseDur - cf));
    const outV = i === loopCount - 1 ? videoOutLabel : `[vx${i}]`;
    parts.push(
      `${prevV}${vSplitLabels[i]}xfade=transition=dissolve:duration=${cfStr}:offset=${fmtSec(offset)}${outV}`
    );
    prevV = outV;
  }

  if (hasAudio) {
    let prevA = aSplitLabels[0];
    for (let i = 1; i < loopCount; i++) {
      const outA = i === loopCount - 1 ? "[aloop]" : `[ax${i}]`;
      parts.push(
        `${prevA}${aSplitLabels[i]}acrossfade=d=${cfStr}:c1=tri:c2=tri${outA}`
      );
      prevA = outA;
    }
  }

  const expectedOutputDurSec = round3(
    loopCount * safeBaseDur - (loopCount - 1) * cf
  );

  return {
    active: true,
    loopCount,
    effectiveSeamCrossfadeSec: cf,
    expectedOutputDurSec,
    filterGraph: parts.join(";"),
    videoOutLabel,
    audioOutLabel,
  };
}
