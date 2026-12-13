import { getAutoEditPresetForBrief } from "@/lib/ai/skills/auto-edit-pacing.skill";
import { AI_MODELS, runWithKeyAndModelFallback } from "./clients";
import { LOOKBOOK_BLUEPRINTS } from "@/lib/lookbook-blueprints";
import type {
  AudioBeatMap,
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
  existingV2?: AutoEditSavedConfig["v2"];
  skipVision?: boolean;
}

export interface AutoDirectorSceneNote {
  sceneNumber: number;
  trimStartSec: string;
  trimDurationSec: string;
  reasonVi: string;
}

export interface AutoDirectorResult {
  config: AutoEditSavedConfig;
  selectedBgmTrackUrl: string | null;
  selectedAudioBeatMap: AudioBeatMap | null;
  usedVisionLayer: boolean;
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

function resolveTargetLookWindow(params: {
  trimPace: AutoDirectorTrimPace;
  templateId: LookbookTemplateId | null;
  scene: VideoBriefScene;
  isLast: boolean;
}): { minSec: number; maxSec: number; targetSec: number; defaultStartSec: number } {
  const { trimPace, templateId, scene, isLast } = params;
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
    AI_MODELS.text,
    async (client, modelId, signal) => {
      const response = await client.models.generateContent({
        model: modelId,
        contents: [{ role: "user", parts }],
        config: {
          temperature: 0.2,
          responseMimeType: "application/json",
          abortSignal: signal,
        },
      });
      return response.text || "";
    },
    {
      label: "Agent06-AutoDirector",
      perModelTimeoutMs: 16_000,
      fallbacks: ["gemini-3-flash-preview"],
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
    .slice(0, 8); // Analyze up to all 8 clips (split into 2 parallel batches when > 3 clips)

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

  // 2. Layer 2 — Gemini Vision inspection using dedicated GEMINI_EDITOR_API_KEY
  let visionMap = new Map<number, VisionSceneAnalysis>();
  let usedVisionLayer = false;
  const usedDedicatedKey = Boolean(process.env.GEMINI_EDITOR_API_KEY?.trim());

  if (!input.skipVision) {
    try {
      // Hard 28s budget so Vercel Hobby 60s limit NEVER triggers HTTP 504
      const visionPromise = analyzeClipsWithGeminiVision({
        scenes: input.scenes,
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

  input.scenes.forEach((sc, idx) => {
    const isFirst = idx === 0;
    const isLast = idx === input.scenes.length - 1;
    const isIntroBundle = sc.sceneRole === "intro_bundle";
    const isLipSync = sc.speakingMode === "veo_lip_sync";
    const vis = visionMap.get(sc.sceneNumber);
    const lookWin = resolveTargetLookWindow({
      trimPace,
      templateId: resolvedTemplateId,
      scene: sc,
      isLast,
    });

    let trimStart = 0;
    let trimDur = clamp(sc.durationSec || lookWin.targetSec, 1.4, 8.0);
    let reasonVi = "Cắt chuẩn theo nhịp kịch bản";

    if (isLipSync) {
      trimStart = 0;
      trimDur = clamp(sc.durationSec || 7.5, 3.0, 8.0);
      reasonVi = "Cảnh nói khớp miệng — giữ nguyên từ 0.0s, tốc độ 1.0x";
    } else if (isFirst && (isIntroBundle || (!resolvedTemplateId && isTransform)) && beatDropSec) {
      trimDur = clamp(beatDropSec, 1.8, 6.0);
      if (vis?.actionPeakSec && vis.actionPeakSec > trimDur) {
        trimStart = round1(clamp(vis.actionPeakSec - trimDur, 0, 4.0));
        reasonVi =
          vis.reasonVi ||
          `AI soi thấy điểm chuyển cảnh ở ${vis.actionPeakSec}s → tự căn cắt từ ${trimStart}s để rơi trúng beat drop ${trimDur}s`;
      } else if (vis?.bestStartSec !== null && vis?.bestStartSec !== undefined) {
        trimStart = round1(clamp(vis.bestStartSec, 0, 3.0));
        reasonVi = vis.reasonVi || `Căn nhịp Intro khớp beat drop ${trimDur}s`;
      } else {
        reasonVi = `Khớp đúng beat drop ${trimDur}s của nhạc nền`;
      }
    } else if (isTransform || Boolean(resolvedTemplateId)) {
      const maxStart = resolvedTemplateId === "doorway_walk_editorial" ? 0.6 : 1.5;
      trimStart = round1(clamp(vis?.bestStartSec ?? lookWin.defaultStartSec, 0, maxStart));
      trimDur = round1(
        clamp(vis?.bestDurationSec ?? lookWin.targetSec, lookWin.minSec, lookWin.maxSec)
      );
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
    }

    const startStr = String(trimStart);
    const durStr = String(trimDur);

    orderedScenes.push({
      sceneNumber: sc.sceneNumber,
      overlayText: sc.onScreenText || "",
      trimStartSec: startStr,
      trimDurationSec: durStr,
      speed: isLipSync ? 1.0 : smartPreset.recommendedSpeed,
      speedProfile: isLipSync ? "normal" : smartPreset.recommendedSpeedProfile,
    });

    sceneNotes.push({
      sceneNumber: sc.sceneNumber,
      trimStartSec: startStr,
      trimDurationSec: durStr,
      reasonVi,
    });
  });

  const transitionMode: AutoEditTransitionMode =
    isTransform && input.deliveryMode === "visual_music_only"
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

  // Group 4: Smart Editing (subtle Loop Ending for snappy Paper-Doll lookbooks <= 4 scenes)
  const smartEditingV2: AutoEditV2Config["smartEditing"] | undefined =
    lookbookCfg?.templateId === "paper_doll_match_cut" && orderedScenes.length <= 4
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
      keepNativeAudio: smartPreset.keepNativeAudio,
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
    usedVisionLayer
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
    usedDedicatedKey,
    summaryVi,
    sceneNotes,
  };
}

