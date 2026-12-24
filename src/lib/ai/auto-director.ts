import { getAutoEditPresetForBrief } from "@/lib/ai/skills/auto-edit-pacing.skill";
import {
  AI_MODELS,
  buildGenAiThinkingConfig,
  getRecommendedMaxOutputTokens,
  runWithKeyAndModelFallback,
} from "./clients";
import { isMotionQaStale } from "./video-motion-qa-shared";
import { isDanceScene, getDanceSourceById } from "@/lib/ai/skills/tiktok-dance-trends.skill";
import { buildDanceCampaignPlan } from "@/lib/ai/choreography-planner";
import {
  buildDanceAutoEditTimeline,
  type DanceAutoEditBuildResult,
  type ProvidedRenderClipMedia,
} from "@/lib/video/dance-auto-edit";
import { LOOKBOOK_BLUEPRINTS } from "@/lib/lookbook-blueprints";
import type {
  AudioBeatMap,
  AutoDirectorTrimSource,
  AutoEditColorPreset,
  AutoEditSavedConfig,
  AutoEditSavedSceneConfig,
  AutoEditSfxMode,
  AutoEditTransitionMode,
  AutoEditV2Config,
  BgmTrackItem,
  DeliveryMode,
  AsmrPreset,
  LookbookCampaignConfig,
  LookbookTemplateId,
  SceneAsset,
  SceneMotionQaReport,
  VideoBriefScene,
  VideoFormat,
} from "@/types/agent";

export type AutoDirectorTrimPace = "fast" | "balanced" | "full";

export interface AutoDirectorInput {
  briefId: number;
  productName: string;
  format: VideoFormat;
  scenario: string;
  playbookId?: string | null;
  aestheticStyle?: string | null;
  deliveryMode: DeliveryMode;
  asmrPreset: AsmrPreset;
  lookbookConfig?: LookbookCampaignConfig | null;
  lookbookTemplateId?: LookbookTemplateId | null;
  trimPace?: AutoDirectorTrimPace;
  currentBgmTrackUrl?: string | null;
  currentAudioBeatMap?: AudioBeatMap | null;
  scenes: VideoBriefScene[];
  sceneAssets: SceneAsset[];
  availableBgmTracks: BgmTrackItem[];
  recentBgmUrls?: string[];
  currentRevision?: number;
  existingVisual?: AutoEditSavedConfig["visual"];
  existingV2?: AutoEditSavedConfig["v2"];
  /** P2.2: Protect user-edited trims on specified scenes (or scenes marked manualTrim) */
  preserveManualTrims?: boolean;
  manualTrimSceneNumbers?: number[];
  /** Actual measured MP4 durations (seconds) per sceneNumber so Dance timing clamps strictly to real clips */
  measuredDurationsByScene?: Record<number, number> | null;
  skipVision?: boolean;
}

export interface AutoDirectorSceneNote {
  sceneNumber: number;
  trimStartSec: string;
  trimDurationSec: string;
  reasonVi: string;
  trimSource?: AutoDirectorTrimSource;
  needsReview?: boolean;
  manualPreserved?: boolean;
}

export interface AutoDirectorResult {
  config: AutoEditSavedConfig;
  selectedBgmTrackUrl: string | null;
  selectedAudioBeatMap: AudioBeatMap | null;
  usedVisionLayer: boolean;
  usedMotionQaCount: number;
  usedDedicatedKey: boolean;
  summaryVi: string;
  sceneNotes: AutoDirectorSceneNote[];
}

interface VisionSceneAnalysis {
  sceneNumber: number;
  actionPeakSec?: number | null;
  bestStartSec?: number | null;
  bestDurationSec?: number | null;
  reasonVi?: string;
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

/** Floor to 0.1s so clamping to actual MP4 duration NEVER exceeds source duration (e.g. 7.76s -> 7.7s). */
function floor1(val: number): number {
  return Math.floor(val * 10 + 1e-9) / 10;
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function pickBestBgmTrack(params: {
  tracks: BgmTrackItem[];
  format: VideoFormat;
  deliveryMode: DeliveryMode;
  playbookId?: string | null;
  recentBgmUrls?: string[];
}): BgmTrackItem | null {
  const { tracks, format, deliveryMode, playbookId, recentBgmUrls } = params;
  if (!tracks.length) return null;

  const recentSet = new Set((recentBgmUrls || []).filter(Boolean));
  const wantsBeatDrop =
    format === "outfit_transformation" ||
    playbookId === "pijama_transform" ||
    playbookId === "multi_ootd" ||
    deliveryMode === "visual_music_only";

  let best = tracks[0];
  let bestScore = -999;

  for (const t of tracks) {
    let score = 0;
    const mood = (t.moodTag || "").toLowerCase();
    const bm = t.beatMapJson;

    // 1. Direct Playbook match from 1-time AI BGM profile (highest signal)
    if (playbookId && Array.isArray(bm?.recommendedPlaybooks) && bm.recommendedPlaybooks.includes(playbookId)) {
      score += 55;
    }

    // 2. Energy curve & beat-drop match
    if (wantsBeatDrop) {
      if (bm?.energyCurve === "slow_build_then_drop") score += 25;
      else if (bm?.energyCurve === "steady_upbeat") score += 18;
      if (bm?.beatDropSec && bm.beatDropSec > 1.5) score += 25;
      if (mood.includes("beat") || mood.includes("ootd") || mood.includes("upbeat") || mood.includes("tươi") || mood.includes("remix")) {
        score += 18;
      }
      if ((t.bpm ?? 0) >= 110) score += 12;
    } else {
      if (bm?.energyCurve === "calm_chill") score += 30;
      if (mood.includes("lo-fi") || mood.includes("lofi") || mood.includes("cafe") || mood.includes("chill") || mood.includes("ballad")) {
        score += 25;
      }
    }

    if (bm?.recommendedCutsSec && bm.recommendedCutsSec.length > 0) score += 10;

    // 3. Soft penalty if recently used in another campaign (encourages variety across 30+ tracks)
    if (tracks.length > 2 && recentSet.has(t.audioUrl)) {
      score -= 18;
    }

    if (score > bestScore) {
      bestScore = score;
      best = t;
    }
  }
  return best;
}

async function fetchVideoInlineBase64(url: string, maxBytes = 8 * 1024 * 1024): Promise<string | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8_000) });
    if (!res.ok) return null;
    const arr = await res.arrayBuffer();
    if (arr.byteLength === 0 || arr.byteLength > maxBytes) return null;
    return Buffer.from(arr).toString("base64");
  } catch {
    return null;
  }
}

export interface MotionQaWindowSelection {
  trimStartSec: number;
  trimDurationSec: number;
  needsReview: boolean;
  reasonVi: string;
}

/**
 * HK02: Pure helper that merges live user manual trims (including edits made while
 * an Auto-Director preview panel was open) into a preview config before persisting.
 */
export function mergeAutoDirectorPreviewWithLiveTrims(params: {
  previewConfig: AutoEditSavedConfig;
  liveVisual?: AutoEditSavedConfig["visual"] | null;
  preserveManualTrims: boolean;
  previewSceneNotes: AutoDirectorSceneNote[];
}): {
  config: AutoEditSavedConfig;
  sceneNotes: AutoDirectorSceneNote[];
  preservedSceneNumbers: number[];
} {
  const { previewConfig, liveVisual, preserveManualTrims, previewSceneNotes } = params;
  if (
    !preserveManualTrims ||
    !liveVisual?.orderedScenes?.length ||
    !previewConfig.visual?.orderedScenes?.length
  ) {
    return {
      config: previewConfig,
      sceneNotes: previewSceneNotes,
      preservedSceneNumbers: [],
    };
  }

  const liveManualByScene = new Map<number, AutoEditSavedSceneConfig>();
  for (const sc of liveVisual.orderedScenes) {
    if (sc.manualTrim) {
      liveManualByScene.set(sc.sceneNumber, sc);
    }
  }
  if (liveManualByScene.size === 0) {
    return {
      config: previewConfig,
      sceneNotes: previewSceneNotes,
      preservedSceneNumbers: [],
    };
  }

  const preservedSceneNumbers: number[] = [];
  const mergedOrdered = previewConfig.visual.orderedScenes.map((sc) => {
    const liveManual = liveManualByScene.get(sc.sceneNumber);
    if (!liveManual) return sc;
    preservedSceneNumbers.push(sc.sceneNumber);
    return {
      ...sc,
      trimStartSec: liveManual.trimStartSec,
      trimDurationSec: liveManual.trimDurationSec,
      manualTrim: true,
    };
  });

  const preservedSet = new Set(preservedSceneNumbers);
  const mergedNotes = previewSceneNotes.map((note) => {
    if (!preservedSet.has(note.sceneNumber)) return note;
    const liveManual = liveManualByScene.get(note.sceneNumber)!;
    return {
      ...note,
      trimStartSec: liveManual.trimStartSec || "0",
      trimDurationSec: liveManual.trimDurationSec || note.trimDurationSec,
      trimSource: "manual_preserved" as AutoDirectorTrimSource,
      manualPreserved: true,
      reasonVi: `Giữ nguyên trim chỉnh tay mới nhất (${liveManual.trimStartSec || "0"}s · ${liveManual.trimDurationSec || "full"}s)`,
    };
  });

  return {
    config: {
      ...previewConfig,
      visual: {
        ...previewConfig.visual,
        orderedScenes: mergedOrdered,
      },
    },
    sceneNotes: mergedNotes,
    preservedSceneNumbers,
  };
}

/**
 * P2.2: Pure deterministic trim window selector from a valid, non-stale P2.1 Motion QA report.
 * - Prefers `recommendedWindow` if continuous & avoids confirmed error intervals
 * - Otherwise picks the longest continuous error-free window inside `[0, clipDur]`
 * - Never stitches two disjoint segments (no pose jump)
 * - Flags `needsReview: true` when no clean continuous window satisfies `minSec`
 */
export function selectBestWindowFromMotionQa(params: {
  motionQa: SceneMotionQaReport | null | undefined;
  videoUrl?: string | null;
  minSec: number;
  maxSec: number;
  targetSec: number;
  defaultStartSec: number;
  fallbackClipDurSec: number;
}): MotionQaWindowSelection | null {
  const { motionQa, videoUrl, minSec, maxSec, targetSec, defaultStartSec, fallbackClipDurSec } =
    params;
  if (!motionQa || motionQa.status !== "complete") return null;
  if (videoUrl && isMotionQaStale(motionQa, videoUrl).clipStale) return null;

  const clipDur = Math.max(
    minSec,
    motionQa.measuredDurationSec ?? motionQa.estimatedDurationSec ?? fallbackClipDurSec
  );

  // Collect confirmed error intervals (high/medium confidence errors) to avoid
  const badIntervals = (motionQa.findings ?? [])
    .filter(
      (f) =>
        f.severity === "error" &&
        typeof f.startSec === "number" &&
        typeof f.endSec === "number" &&
        f.endSec > f.startSec
    )
    .map((f) => ({
      start: clamp(f.startSec!, 0, clipDur),
      end: clamp(f.endSec!, 0, clipDur),
    }))
    .sort((a, b) => a.start - b.start);

  // Merge overlapping bad intervals
  const mergedBad: Array<{ start: number; end: number }> = [];
  for (const iv of badIntervals) {
    const prev = mergedBad[mergedBad.length - 1];
    if (prev && iv.start <= prev.end + 0.1) {
      prev.end = Math.max(prev.end, iv.end);
    } else {
      mergedBad.push({ ...iv });
    }
  }

  const overlapsBad = (start: number, end: number) =>
    mergedBad.some((b) => Math.min(end, b.end) - Math.max(start, b.start) > 0.15);

  // 1) Prefer Vision Motion QA's `recommendedWindow` if continuous & error-free
  if (motionQa.recommendedWindow) {
    const rwStart = clamp(motionQa.recommendedWindow.startSec, 0, Math.max(0, clipDur - 0.5));
    const rwEnd = clamp(motionQa.recommendedWindow.endSec, rwStart, clipDur);
    const rwDur = rwEnd - rwStart;
    if (rwDur >= minSec && !overlapsBad(rwStart, rwEnd)) {
      const dur = round1(clamp(rwDur, minSec, maxSec));
      const start = round1(clamp(rwStart, 0, Math.max(0, clipDur - dur)));
      return {
        trimStartSec: start,
        trimDurationSec: dur,
        needsReview: false,
        reasonVi: `Dùng lại Motion QA (0 Vision lặp): chọn đoạn mượt ${start}s → ${round1(start + dur)}s`,
      };
    }
  }

  // 2) Compute continuous clean intervals complementing mergedBad inside [0, clipDur]
  const cleanIntervals: Array<{ start: number; end: number }> = [];
  let cursor = 0;
  for (const b of mergedBad) {
    if (b.start - cursor >= 0.4) {
      cleanIntervals.push({ start: cursor, end: b.start });
    }
    cursor = Math.max(cursor, b.end);
  }
  if (clipDur - cursor >= 0.4) {
    cleanIntervals.push({ start: cursor, end: clipDur });
  }

  // Pick longest continuous clean interval (never stitch disjoint segments!)
  cleanIntervals.sort((a, b) => b.end - b.start - (a.end - a.start));
  const bestClean = cleanIntervals[0];

  if (bestClean && bestClean.end - bestClean.start >= minSec) {
    const avail = bestClean.end - bestClean.start;
    const dur = round1(clamp(Math.min(avail, targetSec), minSec, maxSec));
    const start = round1(
      clamp(
        bestClean.start === 0 ? Math.min(defaultStartSec, Math.max(0, bestClean.end - dur)) : bestClean.start,
        bestClean.start,
        Math.max(bestClean.start, bestClean.end - dur)
      )
    );
    return {
      trimStartSec: start,
      trimDurationSec: dur,
      needsReview: false,
      reasonVi:
        mergedBad.length > 0
          ? `Dùng lại Motion QA (0 Vision lặp): tránh đoạn lỗi, giữ đoạn liên tục ${start}s → ${round1(start + dur)}s`
          : `Dùng lại Motion QA (0 Vision lặp): clip ổn định, giữ ${start}s → ${round1(start + dur)}s`,
    };
  }

  // 3) No clean continuous window satisfies minSec -> return best fallback window & flag needsReview!
  const fallbackStart = round1(
    bestClean ? bestClean.start : clamp(defaultStartSec, 0, Math.max(0, clipDur - minSec))
  );
  const fallbackDur = round1(
    clamp(
      bestClean ? Math.max(minSec, bestClean.end - bestClean.start) : targetSec,
      Math.min(minSec, clipDur),
      Math.min(maxSec, clipDur)
    )
  );
  return {
    trimStartSec: fallbackStart,
    trimDurationSec: fallbackDur,
    needsReview: true,
    reasonVi:
      "Cần xem lại: Motion QA phát hiện lỗi kéo dài, thiếu đoạn liên tục đủ dài — tạm giữ đoạn ít lỗi nhất",
  };
}

function resolveTargetLookWindow(params: {
  trimPace: AutoDirectorTrimPace;
  templateId: LookbookTemplateId | null;
  scene: VideoBriefScene;
  isLast: boolean;
  measuredMp4Sec?: number | null;
}): { minSec: number; maxSec: number; targetSec: number; defaultStartSec: number } {
  const { trimPace, templateId, scene, isLast, measuredMp4Sec } = params;

  // Issue #1 & Codex Round-2 #5: Dedicated Dance timing — keep full 8s choreography at 1.0x,
  // clamped strictly with floor1 so trimDuration NEVER exceeds real MP4 duration (e.g. 7.76s -> 7.7s).
  if (isDanceScene(scene)) {
    const plannedDanceSec = clamp(scene.recommendedClipSec ?? scene.durationSec ?? 6, 4.0, 8.0);
    const effectiveMax =
      typeof measuredMp4Sec === "number" && Number.isFinite(measuredMp4Sec) && measuredMp4Sec > 0.5
        ? floor1(Math.min(plannedDanceSec, measuredMp4Sec))
        : floor1(plannedDanceSec);
    return {
      minSec: floor1(Math.max(1.0, effectiveMax)),
      maxSec: effectiveMax,
      targetSec: effectiveMax,
      defaultStartSec: 0,
    };
  }

  const clipLen =
    scene.recommendedClipSec ??
    (templateId === "doorway_walk_editorial"
      ? 6
      : templateId === "indoor_haul_detail" && (scene.durationSec || 0) >= 6
        ? 8
        : 4);

  if (trimPace === "fast") {
    if (templateId === "paper_doll_match_cut") {
      return { minSec: 1.4, maxSec: 1.9, targetSec: isLast ? 1.8 : 1.5, defaultStartSec: 0.8 };
    }
    return { minSec: 1.4, maxSec: 2.5, targetSec: isLast ? 2.4 : 2.0, defaultStartSec: 0.4 };
  }

  if (trimPace === "full") {
    if (templateId === "doorway_walk_editorial" || clipLen === 6) {
      return { minSec: 5.2, maxSec: 5.8, targetSec: 5.6, defaultStartSec: 0.2 };
    }
    if (clipLen >= 8) {
      return { minSec: 6.8, maxSec: 7.6, targetSec: 7.4, defaultStartSec: 0.2 };
    }
    return { minSec: 3.6, maxSec: 3.8, targetSec: 3.7, defaultStartSec: 0.2 };
  }

  // Default: "balanced" (keep >= 85% of every 4s / 6s / 8s clip so both expressions play cleanly)
  if (templateId === "paper_doll_match_cut") {
    return { minSec: 3.2, maxSec: 3.8, targetSec: isLast ? 3.6 : 3.5, defaultStartSec: 0.2 };
  }
  if (templateId === "doorway_walk_editorial") {
    // Keep full 3-beat walk-in/pose/walk-out (5.0-5.8s), trim tiny dead start & drop trailing empty hallway 00:06-00:08
    return { minSec: 5.0, maxSec: 5.8, targetSec: 5.4, defaultStartSec: 0.2 };
  }
  if (clipLen >= 8) {
    return { minSec: 6.8, maxSec: 7.6, targetSec: 7.2, defaultStartSec: 0.2 };
  }
  // ref-41 & other 4s Lookbooks (>= 85% = 3.2-3.6s)
  return { minSec: 3.2, maxSec: 3.6, targetSec: isLast ? 3.6 : 3.4, defaultStartSec: 0.2 };
}

async function analyzeClipBatchWithGeminiVision(params: {
  batchClips: Array<{ scene: VideoBriefScene; videoUrl: string }>;
  format: VideoFormat;
  deliveryMode: DeliveryMode;
  beatDropSec: number | null;
  lookWindowHint: string;
}): Promise<Map<number, VisionSceneAnalysis>> {
  const results = new Map<number, VisionSceneAnalysis>();
  const { batchClips, format, deliveryMode, beatDropSec, lookWindowHint } = params;
  if (batchClips.length === 0) return results;

  const inlineClips = await Promise.all(
    batchClips.map(async (item) => ({
      ...item,
      base64: await fetchVideoInlineBase64(item.videoUrl),
    }))
  );

  const validClips = inlineClips.filter((c): c is typeof c & { base64: string } => Boolean(c.base64));
  if (validClips.length === 0) return results;

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
    {
      text: `You are an expert TikTok fashion video editor (Agent 06 Auto-Director).
Inspect these ${validClips.length} short 9:16 fashion clips in order and pick the cleanest trim window for each clip.
Context: format="${format}", deliveryMode="${deliveryMode}", musicBeatDropSec=${beatDropSec ?? "none"}.
Rules:
1. For Scene 1 (Intro): find "actionPeakSec" — the exact timestamp (in seconds, e.g. 5.0) where the key transition gesture finishes (hand flick, finger snap, point, or main reveal). Avoid frozen/stiff tail seconds.
2. For OOTD Look scenes (Scene 2+ or all Look scenes): pick the cleanest ${lookWindowHint} window ("bestStartSec", "bestDurationSec") with natural motion, full outfit visibility, and zero empty/frozen start or tail seconds.
3. For any speaking/lip-sync scene: keep "bestStartSec": 0 and do not cut mid-speech.
4. Reply ONLY with valid JSON array (no markdown fences):
[{"sceneNumber":1,"actionPeakSec":5.0,"bestStartSec":0.2,"bestDurationSec":3.4,"reasonVi":"..."}]`,
    },
  ];

  for (const clip of validClips) {
    parts.push({
      text: `Clip for Scene ${clip.scene.sceneNumber} ("${clip.scene.title}", speakingMode=${clip.scene.speakingMode || "silent_broll"}, plannedDuration=${clip.scene.durationSec}s):`,
    });
    parts.push({
      inlineData: {
        mimeType: "video/mp4",
        data: clip.base64,
      },
    });
  }

  const rawText = await runWithKeyAndModelFallback(
    "editor",
    AI_MODELS.standard,
    async (client, modelId, signal) => {
      const thinkingConfig = buildGenAiThinkingConfig(modelId, "vision_fast");
      const response = await client.models.generateContent({
        model: modelId,
        contents: [{ role: "user", parts }],
        config: {
          temperature: 0.2,
          responseMimeType: "application/json",
          maxOutputTokens: getRecommendedMaxOutputTokens("vision_fast"),
          ...(thinkingConfig ? { thinkingConfig } : {}),
          abortSignal: signal,
        },
      });
      return response.text || "";
    },
    {
      label: "Agent06-AutoDirector",
      agentId: "auto_director",
      tier: "vision_fast",
      perModelTimeoutMs: 12_000,
      totalBudgetMs: 26_000,
    }
  );

  const cleaned = rawText.replace(/^```json\s*/i, "").replace(/```\s*$/, "").trim();
  const parsed = JSON.parse(cleaned);
  if (Array.isArray(parsed)) {
    for (const row of parsed) {
      if (row && typeof row.sceneNumber === "number") {
        results.set(row.sceneNumber, {
          sceneNumber: row.sceneNumber,
          actionPeakSec: typeof row.actionPeakSec === "number" ? row.actionPeakSec : null,
          bestStartSec: typeof row.bestStartSec === "number" ? row.bestStartSec : null,
          bestDurationSec: typeof row.bestDurationSec === "number" ? row.bestDurationSec : null,
          reasonVi: typeof row.reasonVi === "string" ? row.reasonVi : undefined,
        });
      }
    }
  }

  return results;
}

async function analyzeClipsWithGeminiVision(params: {
  scenes: VideoBriefScene[];
  sceneAssets: SceneAsset[];
  format: VideoFormat;
  deliveryMode: DeliveryMode;
  beatDropSec: number | null;
  lookWindowHint: string;
}): Promise<Map<number, VisionSceneAnalysis>> {
  const results = new Map<number, VisionSceneAnalysis>();
  const { scenes, sceneAssets, format, deliveryMode, beatDropSec, lookWindowHint } = params;

  const readyClips = scenes
    .map((sc) => {
      const asset = sceneAssets.find((a) => a.sceneNumber === sc.sceneNumber);
      return asset?.videoUrl ? { scene: sc, videoUrl: asset.videoUrl } : null;
    })
    .filter((x): x is { scene: VideoBriefScene; videoUrl: string } => Boolean(x))
    .slice(0, 10); // Analyze up to all 10 clips (split into 2 parallel batches when > 3 clips)

  if (readyClips.length === 0) return results;

  const batches: Array<Array<{ scene: VideoBriefScene; videoUrl: string }>> = [];
  if (readyClips.length <= 3) {
    batches.push(readyClips);
  } else {
    const mid = Math.ceil(readyClips.length / 2);
    batches.push(readyClips.slice(0, mid), readyClips.slice(mid));
  }

  const settled = await Promise.allSettled(
    batches.map((batchClips) =>
      analyzeClipBatchWithGeminiVision({
        batchClips,
        format,
        deliveryMode,
        beatDropSec,
        lookWindowHint,
      })
    )
  );

  for (const outcome of settled) {
    if (outcome.status === "fulfilled") {
      for (const [sceneNum, analysis] of outcome.value.entries()) {
        results.set(sceneNum, analysis);
      }
    }
  }

  return results;
}

export async function runAutoDirector(input: AutoDirectorInput): Promise<AutoDirectorResult> {
  const smartPreset = getAutoEditPresetForBrief({
    format: input.format,
    scenario: input.scenario,
    aestheticStyle: input.aestheticStyle,
    deliveryMode: input.deliveryMode,
    asmrPreset: input.asmrPreset,
  });

  // 1. Layer 1 — Resolve BGM + Beat Map
  let selectedBgmUrl = input.currentBgmTrackUrl || null;
  let selectedBeatMap = input.currentAudioBeatMap || null;
  let selectedBgmTitle: string | null = selectedBeatMap?.trackTitle || null;

  if (!selectedBgmUrl && input.availableBgmTracks.length > 0) {
    const picked = pickBestBgmTrack({
      tracks: input.availableBgmTracks,
      format: input.format,
      deliveryMode: input.deliveryMode,
      playbookId: input.playbookId,
      recentBgmUrls: input.recentBgmUrls,
    });
    if (picked) {
      selectedBgmUrl = picked.audioUrl;
      selectedBeatMap = picked.beatMapJson || null;
      selectedBgmTitle = picked.bpm
        ? `${picked.title} (${picked.bpm} BPM · ${picked.moodTag})`
        : picked.title;
    }
  } else if (selectedBgmUrl) {
    const matched = input.availableBgmTracks.find((t) => t.audioUrl === selectedBgmUrl);
    if (matched) {
      selectedBgmTitle = matched.bpm
        ? `${matched.title} (${matched.bpm} BPM · ${matched.moodTag})`
        : matched.title;
      if (!selectedBeatMap && matched.beatMapJson) {
        selectedBeatMap = matched.beatMapJson;
      }
    }
  }

  const beatDropSec =
    selectedBeatMap?.beatDropSec && selectedBeatMap.beatDropSec > 1.5
      ? round1(selectedBeatMap.beatDropSec)
      : null;

  const trimPace: AutoDirectorTrimPace =
    input.trimPace === "fast" || input.trimPace === "full"
      ? input.trimPace
      : "balanced";
  const resolvedTemplateId: LookbookTemplateId | null =
    input.lookbookTemplateId ?? input.lookbookConfig?.templateId ?? null;
  const sampleLookScene =
    input.scenes.find((s) => s.sceneRole !== "intro_bundle") ?? input.scenes[0];
  const sampleWindow = sampleLookScene
    ? resolveTargetLookWindow({
        trimPace,
        templateId: resolvedTemplateId,
        scene: sampleLookScene,
        isLast: false,
      })
    : { minSec: 3.2, maxSec: 3.6, targetSec: 3.4, defaultStartSec: 0.2 };
  const lookWindowHint =
    resolvedTemplateId === "doorway_walk_editorial"
      ? `${sampleWindow.minSec.toFixed(1)}s–${sampleWindow.maxSec.toFixed(1)}s (keep full doorway enter → center pose → doorway exit; trim only empty leading 0.2–0.3s and drop empty trailing hallway after 5.8s)`
      : `${sampleWindow.minSec.toFixed(1)}s–${sampleWindow.maxSec.toFixed(1)}s`;

  // 2. Layer 2 — Reuse valid P2.1 Motion QA reports first (0 redundant Vision calls);
  //    only call Gemini Vision for scenes lacking a valid Motion QA report (when !skipVision).
  const manualTrimSet = new Set<number>(input.manualTrimSceneNumbers ?? []);
  const existingVisualScenes = input.existingVisual?.orderedScenes ?? [];
  if (input.preserveManualTrims) {
    for (const esc of existingVisualScenes) {
      if (esc.manualTrim) manualTrimSet.add(esc.sceneNumber);
    }
  }

  const motionQaReusableScenes = new Set<number>();
  for (const sc of input.scenes) {
    const sa = input.sceneAssets.find((a) => a.sceneNumber === sc.sceneNumber);
    if (
      sa?.videoUrl &&
      sa.motionQa &&
      sa.motionQa.status === "complete" &&
      !isMotionQaStale(sa.motionQa, sa.videoUrl).clipStale
    ) {
      motionQaReusableScenes.add(sc.sceneNumber);
    }
  }

  const scenesNeedingVision = input.scenes.filter((sc) => {
    if (sc.speakingMode === "veo_lip_sync") return false;
    if (isDanceScene(sc)) return false;
    if (input.preserveManualTrims && manualTrimSet.has(sc.sceneNumber)) return false;
    if (motionQaReusableScenes.has(sc.sceneNumber)) return false;
    const sa = input.sceneAssets.find((a) => a.sceneNumber === sc.sceneNumber);
    return Boolean(sa?.videoUrl);
  });

  let visionMap = new Map<number, VisionSceneAnalysis>();
  let usedVisionLayer = false;
  const usedDedicatedKey = Boolean(process.env.GEMINI_EDITOR_API_KEY?.trim());

  if (!input.skipVision && scenesNeedingVision.length > 0) {
    try {
      // Hard 28s budget so Vercel Hobby 60s limit NEVER triggers HTTP 504
      const visionPromise = analyzeClipsWithGeminiVision({
        scenes: scenesNeedingVision,
        sceneAssets: input.sceneAssets,
        format: input.format,
        deliveryMode: input.deliveryMode,
        beatDropSec,
        lookWindowHint,
      });
      const timeoutPromise = new Promise<Map<number, VisionSceneAnalysis>>(
        (resolve) => setTimeout(() => resolve(new Map()), 28_000)
      );
      visionMap = await Promise.race([visionPromise, timeoutPromise]);
      usedVisionLayer = visionMap.size > 0;
    } catch (err) {
      console.warn("[Agent06-AutoDirector] Vision layer fallback to Layer 1:", err);
    }
  }

  // 3. Build per-scene trim & overlay configs
  const isTransform =
    input.format === "outfit_transformation" ||
    input.playbookId === "pijama_transform" ||
    input.playbookId === "multi_ootd";

  const orderedScenes: AutoEditSavedSceneConfig[] = [];
  const sceneNotes: AutoDirectorSceneNote[] = [];
  let usedMotionQaCount = 0;

  // Phase 2D: Wire frame-quantized DanceAutoEditTimeline into live runAutoDirector
  const phase2dDancePlan = buildPhase2dDanceAutoEditPlan({
    scenes: input.scenes,
    sceneAssets: input.sceneAssets,
    masterAudioUrl: selectedBgmUrl,
    measuredDurationsByScene: input.measuredDurationsByScene,
    outputFps: 30,
  });
  const danceSceneSegmentMap = new Map<
    number,
    { trimStartSec: number; trimDurationSec: number; clipCount: number }
  >();
  if (phase2dDancePlan?.ok && phase2dDancePlan.timeline) {
    const danceScenesList = input.scenes.filter((s) => isDanceScene(s));
    for (const seg of phase2dDancePlan.timeline.clips) {
      const parsedLookNum = parseInt(seg.lookId.replace(/^look-/i, ""), 10);
      const lookIdx = Number.isFinite(parsedLookNum) ? Math.max(0, parsedLookNum - 1) : 0;
      const sc = danceScenesList[lookIdx];
      if (!sc) continue;
      const existing = danceSceneSegmentMap.get(sc.sceneNumber);
      if (!existing) {
        danceSceneSegmentMap.set(sc.sceneNumber, {
          trimStartSec: Math.round(seg.trimInSec * 100) / 100,
          trimDurationSec: Math.round(seg.outputDurationSec * 100) / 100,
          clipCount: 1,
        });
      } else {
        existing.trimDurationSec =
          Math.round((existing.trimDurationSec + seg.outputDurationSec) * 100) / 100;
        existing.clipCount += 1;
      }
    }
  }
  const isContinuousDanceCampaign = Boolean(
    phase2dDancePlan?.ok &&
      phase2dDancePlan.timeline &&
      input.scenes.length > 0 &&
      input.scenes.every((s) => isDanceScene(s))
  );

  input.scenes.forEach((sc, idx) => {
    const isFirst = idx === 0;
    const isLast = idx === input.scenes.length - 1;
    const isIntroBundle = sc.sceneRole === "intro_bundle";
    const isLipSync =
      sc.speakingMode === "veo_lip_sync" ||
      (input.deliveryMode === "veo_talking_head" && sc.speakingMode !== "silent_broll");
    const vis = visionMap.get(sc.sceneNumber);
    const sa = input.sceneAssets.find((a) => a.sceneNumber === sc.sceneNumber);
    const existingSavedScene = existingVisualScenes.find(
      (es) => es.sceneNumber === sc.sceneNumber
    );
    const isDance = isDanceScene(sc);
    const rawMeasuredSec =
      input.measuredDurationsByScene?.[sc.sceneNumber] ??
      sa?.motionQa?.measuredDurationSec ??
      null;
    const measuredMp4Sec =
      typeof rawMeasuredSec === "number" &&
      Number.isFinite(rawMeasuredSec) &&
      rawMeasuredSec > 0.5
        ? rawMeasuredSec
        : null;
    const lookWin = resolveTargetLookWindow({
      trimPace,
      templateId: resolvedTemplateId,
      scene: sc,
      isLast,
      measuredMp4Sec,
    });

    let trimStart = 0;
    let trimDur = clamp(sc.durationSec || lookWin.targetSec, 1.4, 8.0);
    let reasonVi = "Cắt chuẩn theo nhịp kịch bản";
    let trimSource: AutoDirectorTrimSource = "quick";
    let needsReview = false;
    let manualPreserved = false;

    const shouldPreserveManual =
      Boolean(input.preserveManualTrims) &&
      manualTrimSet.has(sc.sceneNumber) &&
      Boolean(existingSavedScene) &&
      !isLipSync;

    if (isLipSync) {
      trimStart = 0;
      trimDur = clamp(sc.durationSec || 7.5, 3.0, 8.0);
      reasonVi = "Cảnh nói khớp miệng — giữ nguyên từ 0.0s, tốc độ 1.0x, Cut";
      trimSource = "veo_lipsync_locked";
    } else if (shouldPreserveManual && existingSavedScene) {
      trimStart = Number.isFinite(parseFloat(existingSavedScene.trimStartSec))
        ? Math.max(0, parseFloat(existingSavedScene.trimStartSec))
        : 0;
      trimDur = Number.isFinite(parseFloat(existingSavedScene.trimDurationSec))
        ? Math.max(0.5, parseFloat(existingSavedScene.trimDurationSec))
        : trimDur;
      reasonVi = `Giữ nguyên trim chỉnh tay (${trimStart}s · ${trimDur}s)`;
      trimSource = "manual_preserved";
      manualPreserved = true;
    } else if (isDance) {
      const p2d = danceSceneSegmentMap.get(sc.sceneNumber);
      if (p2d) {
        trimStart = p2d.trimStartSec;
        const maxAvail = measuredMp4Sec ? Math.max(0.5, floor1(measuredMp4Sec - trimStart)) : p2d.trimDurationSec;
        trimDur = Math.min(p2d.trimDurationSec, maxAvail);
        reasonVi = `Phase 2D Dance Timeline — cắt chuẩn phách ${trimDur}s (1.0x, Hard Cut, Master Audio)`;
        trimSource = "quick";
      } else {
        trimStart = 0;
        trimDur = lookWin.targetSec;
        reasonVi = measuredMp4Sec
          ? `Cảnh Nhảy bắt trend — giữ trọn vũ đạo ${trimDur}s ở tốc độ 1.0x (clamp theo MP4 ${floor1(measuredMp4Sec)}s)`
          : `Cảnh Nhảy bắt trend — giữ trọn vũ đạo ${trimDur}s ở tốc độ 1.0x`;
        trimSource = "quick";
      }
    } else {
      const mqaSelection = motionQaReusableScenes.has(sc.sceneNumber)
        ? selectBestWindowFromMotionQa({
            motionQa: sa?.motionQa,
            videoUrl: sa?.videoUrl,
            minSec:
              isFirst && (isIntroBundle || (!resolvedTemplateId && isTransform)) && beatDropSec
                ? clamp(beatDropSec, 1.8, 6.0)
                : lookWin.minSec,
            maxSec:
              isFirst && (isIntroBundle || (!resolvedTemplateId && isTransform)) && beatDropSec
                ? clamp(beatDropSec, 1.8, 6.0)
                : lookWin.maxSec,
            targetSec:
              isFirst && (isIntroBundle || (!resolvedTemplateId && isTransform)) && beatDropSec
                ? clamp(beatDropSec, 1.8, 6.0)
                : lookWin.targetSec,
            defaultStartSec: lookWin.defaultStartSec,
            fallbackClipDurSec: sc.recommendedClipSec || sc.durationSec || 6,
          })
        : null;

      if (mqaSelection) {
        trimStart = mqaSelection.trimStartSec;
        trimDur = mqaSelection.trimDurationSec;
        reasonVi = mqaSelection.reasonVi;
        needsReview = mqaSelection.needsReview;
        trimSource = "motion_qa";
        usedMotionQaCount += 1;
      } else if (isFirst && (isIntroBundle || (!resolvedTemplateId && isTransform)) && beatDropSec) {
        trimDur = clamp(beatDropSec, 1.8, 6.0);
        if (vis?.actionPeakSec && vis.actionPeakSec > trimDur) {
          trimStart = round1(clamp(vis.actionPeakSec - trimDur, 0, 4.0));
          reasonVi =
            vis.reasonVi ||
            `AI soi thấy điểm chuyển cảnh ở ${vis.actionPeakSec}s → tự căn cắt từ ${trimStart}s để rơi trúng beat drop ${trimDur}s`;
          trimSource = "vision";
        } else if (vis?.bestStartSec !== null && vis?.bestStartSec !== undefined) {
          trimStart = round1(clamp(vis.bestStartSec, 0, 3.0));
          reasonVi = vis.reasonVi || `Căn nhịp Intro khớp beat drop ${trimDur}s`;
          trimSource = "vision";
        } else {
          reasonVi = `Khớp đúng beat drop ${trimDur}s của nhạc nền`;
          trimSource = "quick";
        }
      } else if (isTransform || Boolean(resolvedTemplateId)) {
        const maxStart = resolvedTemplateId === "doorway_walk_editorial" ? 0.6 : 1.5;
        trimStart = round1(clamp(vis?.bestStartSec ?? lookWin.defaultStartSec, 0, maxStart));
        trimDur = round1(
          clamp(vis?.bestDurationSec ?? lookWin.targetSec, lookWin.minSec, lookWin.maxSec)
        );
        trimSource = vis ? "vision" : "quick";
        const paceLabel =
          trimPace === "fast"
            ? "Nhanh"
            : trimPace === "full"
              ? "Gần trọn (~95%)"
              : "Vừa (~85%)";
        reasonVi =
          vis?.reasonVi ||
          (resolvedTemplateId === "doorway_walk_editorial"
            ? `Nhịp ${paceLabel} (ref-40): giữ trọn 3 pha bước vào–dừng–ra ${trimDur}s, bỏ hành lang trống cuối`
            : `Nhịp ${paceLabel}: giữ ${trimDur}s mượt nhất cho Look ${isFirst ? 1 : idx + (isIntroBundle ? 0 : 1)}`);
      } else if (vis) {
        trimStart = round1(clamp(vis.bestStartSec ?? 0, 0, 3.0));
        trimDur = round1(clamp(vis.bestDurationSec ?? trimDur, 2.0, 6.0));
        reasonVi = vis.reasonVi || `AI chọn đoạn ${trimStart}s → ${round1(trimStart + trimDur)}s tự nhiên nhất`;
        trimSource = "vision";
      }
    }

    const startStr = String(trimStart);
    const durStr = String(trimDur);

    orderedScenes.push({
      sceneNumber: sc.sceneNumber,
      overlayText: existingSavedScene?.overlayText || sc.onScreenText || "",
      trimStartSec: startStr,
      trimDurationSec: durStr,
      speed:
        isLipSync || (isDance && !manualPreserved)
          ? 1.0
          : manualPreserved && existingSavedScene
            ? existingSavedScene.speed
            : smartPreset.recommendedSpeed,
      speedProfile:
        isLipSync || (isDance && !manualPreserved)
          ? "normal"
          : manualPreserved && existingSavedScene?.speedProfile
            ? existingSavedScene.speedProfile
            : smartPreset.recommendedSpeedProfile,
      ...(manualPreserved ? { manualTrim: true } : {}),
      ...(existingSavedScene?.intentionalRepeat ? { intentionalRepeat: true } : {}),
    });

    sceneNotes.push({
      sceneNumber: sc.sceneNumber,
      trimStartSec: startStr,
      trimDurationSec: durStr,
      reasonVi,
      trimSource,
      ...(needsReview ? { needsReview: true } : {}),
      ...(manualPreserved ? { manualPreserved: true } : {}),
    });
  });

  const transitionMode: AutoEditTransitionMode = isContinuousDanceCampaign
    ? "cut"
    : isTransform && input.deliveryMode === "visual_music_only"
      ? "cut"
      : smartPreset.transitionMode;

  const colorPreset: AutoEditColorPreset =
    smartPreset.colorPreset === "raw" && input.deliveryMode === "visual_music_only"
      ? "clean_seoul"
      : smartPreset.colorPreset;

  const autoSfxMode: AutoEditSfxMode = isTransform ? "shutter" : smartPreset.autoSfxMode;

  // 4. Build balanced V2 config (5 core groups — Beautiful, Clean & FFmpeg.wasm-safe;
  //    heavy Masking & multi-layer compositing stay OFF by default to avoid WASM OOM)
  const lookbookCfg = input.lookbookConfig ?? null;
  const isCleanNoText = lookbookCfg?.hookTheme === "clean_no_text";
  const hasSpokenAudio =
    input.deliveryMode === "veo_talking_head" ||
    input.deliveryMode === "voiceover_broll";

  const v2EnabledSummaryParts: string[] = [];

  // Group 1: Color Grading + subtle Glow / Vignette
  const colorGradingV2: AutoEditV2Config["colorGrading"] =
    lookbookCfg?.templateId === "doorway_walk_editorial"
      ? {
          contrast: 1.04,
          saturation: 1.03,
          temperatureK: 6750,
          vignette: { enabled: true, intensityPct: 18 },
        }
      : lookbookCfg?.templateId === "indoor_haul_detail"
        ? {
            contrast: 1.06,
            saturation: 1.04,
            sharpen: 0.25,
            glow: { enabled: true, intensityPct: 14, radiusSigma: 8 },
          }
        : {
            contrast: 1.03,
            saturation: 1.03,
            glow: { enabled: true, intensityPct: 15, radiusSigma: 9 },
          };
  v2EnabledSummaryParts.push(
    lookbookCfg?.templateId === "doorway_walk_editorial"
      ? "Màu Editorial + Vignette nhẹ"
      : "Màu Clean + Glow nhẹ"
  );

  // Group 2: Typography V2 (Safe Area + Fade-Out + Animation + Keyword Highlight when text is active)
  const typographyV2: AutoEditV2Config["typography"] = isCleanNoText
    ? { safeArea: { enabled: true, preset: "tiktok_9_16" } }
    : {
        safeArea: { enabled: true, preset: "tiktok_9_16" },
        fadeOut: { enabled: true, durationSec: 0.25 },
        animation: {
          enabled: true,
          mode: lookbookCfg ? "pop_up" : "slide_in_out",
          direction: "bottom",
          durationSec: 0.28,
        },
        keywordHighlight: {
          enabled: true,
          keywords: ["1m67", "48kg", "Look 1", "Look 2", "Look 3", "Look 4", "Look 5", "Look 6"],
          color: "#fde047",
        },
      };
  v2EnabledSummaryParts.push(
    isCleanNoText ? "Safe Area 9:16 (0 chữ)" : "Chữ V2 (Safe Area + Animation + Highlight)"
  );

  // Group 3: Audio Dynamics (Loudness -14 LUFS + smooth BGM fade-out 1.2s + Ducking for spoken modes)
  const existingTracks = input.existingV2?.audioMixer?.tracks ?? {};
  const audioMixerV2: AutoEditV2Config["audioMixer"] = {
    tracks: {
      ...existingTracks,
      bgm: {
        gainPct: existingTracks.bgm?.gainPct ?? 100,
        ...(existingTracks.bgm ?? {}),
        fadeOutSec: existingTracks.bgm?.fadeOutSec ?? 1.2,
      },
    },
    loudness: {
      enabled: true,
      targetLufs: -14,
      truePeakDb: -1.5,
      lra: 11,
    },
    ...(hasSpokenAudio
      ? {
          ducking: {
            enabled: true,
            duckGainPct: 14,
            brollGainPct: 42,
            attackSec: 0.25,
            releaseSec: 0.35,
            duckAmbience: true,
          },
        }
      : {}),
  };
  v2EnabledSummaryParts.push(
    hasSpokenAudio
      ? "Audio -14 LUFS + Ducking + BGM Fade-out 1.2s"
      : "Audio -14 LUFS + BGM Fade-out 1.2s"
  );

  // Group 4: Smart Editing (subtle Loop Ending for snappy Paper-Doll lookbooks <= 4 scenes; disabled for continuous Dance)
  const smartEditingV2: AutoEditV2Config["smartEditing"] | undefined =
    !isContinuousDanceCampaign &&
    lookbookCfg?.templateId === "paper_doll_match_cut" &&
    orderedScenes.length <= 4
      ? {
          loopEnding: {
            enabled: true,
            loopCount: 2,
            seamCrossfadeSec: 0,
          },
        }
      : undefined;
  if (smartEditingV2?.loopEnding?.enabled) {
    v2EnabledSummaryParts.push("Loop Ending mượt");
  }

  const resolvedV2: AutoEditV2Config = {
    ...(input.existingV2 ?? {}),
    deviceProfile: input.existingV2?.deviceProfile ?? "standard",
    colorGrading: colorGradingV2,
    typography: typographyV2,
    audioMixer: {
      ...(input.existingV2?.audioMixer ?? {}),
      ...audioMixerV2,
    },
    ...(smartEditingV2
      ? {
          smartEditing: {
            ...(input.existingV2?.smartEditing ?? {}),
            ...smartEditingV2,
          },
        }
      : {}),
  };

  const nextRevision = (input.currentRevision ?? 0) + 1;
  const config: AutoEditSavedConfig = {
    schemaVersion: 2,
    revision: nextRevision,
    audio: {
      bgmTrackUrl: selectedBgmUrl,
      bgmTrackTitle: selectedBgmTitle,
      bgmVolumePct: Math.round(smartPreset.recommendedBgmVolume * 100),
      audioBeatMap: selectedBeatMap,
      keepNativeAudio: isContinuousDanceCampaign ? false : smartPreset.keepNativeAudio,
      autoSfxMode,
      enableDynamicDucking: smartPreset.enableDynamicDucking,
      trimLeadingSilence: input.deliveryMode === "voiceover_broll",
      chorusStartSec: "0",
    },
    visual: {
      orderedScenes,
      textTimingMode: isTransform ? "full_scene" : smartPreset.textTimingMode,
      enableTextFadeIn: true,
      textPreset: lookbookCfg ? "tiktok_pill" : smartPreset.textPreset,
      textPosition: lookbookCfg ? "top" : smartPreset.textPosition,
      enableWatermark: true,
      watermarkText: "Xu 1m67 Phối Đồ ↓",
      enableBrandLogo: true,
      enableLookBadge: isCleanNoText
        ? false
        : isTransform
          ? true
          : smartPreset.enableLookBadge,
      enableAutoCaption: smartPreset.enableAutoCaption,
      transitionMode,
      exportQuality: "1080p",
      colorPreset,
    },
    v2: resolvedV2,
    updatedAt: new Date().toISOString(),
  };

  const totalSec = round1(
    orderedScenes.reduce((acc, s) => acc + (parseFloat(s.trimDurationSec) || 0), 0)
  );
  const templateTag = lookbookCfg
    ? `Template ${LOOKBOOK_BLUEPRINTS[lookbookCfg.templateId].blueprintVersion}`
    : null;
  const summaryVi = [
    usedMotionQaCount > 0 && !usedVisionLayer
      ? `Tái dùng Motion QA cho ${usedMotionQaCount} cảnh (0 lượt Vision lặp)`
      : usedMotionQaCount > 0 && usedVisionLayer
        ? `Tái dùng Motion QA (${usedMotionQaCount} cảnh) + AI Vision (${visionMap.size} cảnh còn thiếu)`
        : usedVisionLayer
          ? `AI Vision (${usedDedicatedKey ? "Key riêng Agent 06" : "Gemini"}) đã soi trực tiếp ${visionMap.size} clip`
          : "Đã áp cấu hình tự động Lớp 1 (0 token)",
    templateTag,
    `V2: ${v2EnabledSummaryParts.join(" + ")}`,
    selectedBgmTitle ? `Nhạc: ${selectedBgmTitle}` : "Chưa có nhạc trong thư viện R2",
    `Tổng thời lượng: ${totalSec}s (${orderedScenes.length} cảnh · ${transitionMode} · 1080p)`,
  ]
    .filter(Boolean)
    .join(" · ");

  return {
    config,
    selectedBgmTrackUrl: selectedBgmUrl,
    selectedAudioBeatMap: selectedBeatMap,
    usedVisionLayer,
    usedMotionQaCount,
    usedDedicatedKey,
    summaryVi,
    sceneNotes,
  };
}

/**
 * Phase 2D: Builds a frame-quantized DanceAutoEditTimeline directly from DanceCampaignPlan
 * when `motionMode === "tiktok_dance"` (zero Paper-Doll 1.4s cuts, zero crossfades, 1.0x speed,
 * single master audio track throughout). Leaves Fashion Showcase & legacy Pose campaigns untouched.
 */
export function buildPhase2dDanceAutoEditPlan(params: {
  scenes: VideoBriefScene[];
  sceneAssets: SceneAsset[];
  masterAudioUrl: string | null | undefined;
  measuredDurationsByScene?: Record<number, number> | null;
  clipMediaByClipId?: Record<
    string,
    { mediaUrl: string; measuredDurationSec?: number }
  > | null;
  outputFps?: number;
}): DanceAutoEditBuildResult | null {
  const danceScenes = params.scenes.filter((s) => isDanceScene(s));
  if (danceScenes.length === 0) return null;

  const primaryTrendId = danceScenes[0].trendPresetId;
  const source = primaryTrendId ? getDanceSourceById(primaryTrendId) : null;
  if (!source) return null;

  const plan = buildDanceCampaignPlan({
    source,
    lookCount: danceScenes.length,
    outfits: danceScenes.map((s, idx) => ({
      outfitId: String(s.assignedWardrobeItemId ?? `scene-${s.sceneNumber}`),
      label: s.title || `Look ${idx + 1}`,
    })),
    supportedRenderDurationsSec: [4, 6, 8],
  });

  const assetByScene = new Map(
    params.sceneAssets.map((a) => [a.sceneNumber, a])
  );
  const providedClips: ProvidedRenderClipMedia[] = [];
  for (let i = 0; i < plan.looks.length; i++) {
    const look = plan.looks[i];
    const sc = danceScenes[i];
    const sa = sc ? assetByScene.get(sc.sceneNumber) : undefined;
    look.renderClips.forEach((rc, clipIdx) => {
      const explicitMedia = params.clipMediaByClipId?.[rc.clipId];
      if (explicitMedia?.mediaUrl) {
        providedClips.push({
          clipId: rc.clipId,
          lookId: rc.lookId,
          outfitId: rc.outfitId,
          mediaUrl: explicitMedia.mediaUrl,
          measuredDurationSec:
            explicitMedia.measuredDurationSec ?? rc.renderDurationSec,
        });
      } else if (clipIdx === 0 && sa?.videoUrl) {
        // Only map single-scene videoUrl to clip 0; never silently duplicate clip 0 onto clips 1..N
        providedClips.push({
          clipId: rc.clipId,
          lookId: rc.lookId,
          outfitId: rc.outfitId,
          mediaUrl: sa.videoUrl,
          measuredDurationSec:
            params.measuredDurationsByScene?.[sc.sceneNumber] ??
            rc.renderDurationSec,
        });
      }
    });
  }

  return buildDanceAutoEditTimeline({
    plan,
    providedClips,
    masterAudioUrl: params.masterAudioUrl,
    musicStartSec: source.audioBeatMap.musicStartSec,
    outputFps: params.outputFps ?? 30,
  });
}

