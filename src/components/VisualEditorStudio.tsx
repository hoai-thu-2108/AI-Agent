"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  CloudUpload,
  Download,
  Film,
  Layers,
  Loader2,
  Palette,
  Plus,
  RotateCcw,
  Scissors,
  Sparkles,
  Square,
  Trash2,
  Type,
  Wand2,
} from "lucide-react";
import {
  buildMediaDownloadUrl,
  shareOrDownloadVideoBlob,
  uploadFileToServer,
} from "@/lib/utils";
import {
  FFmpegJobCancelledError,
  startAutoEditMp4Job,
  type ActiveRenderJobHandle,
  type PipelineSceneInput,
  type RenderStageProgress,
} from "@/lib/video/ffmpeg-pipeline";
import {
  detectDeviceCapability,
  getReverseBoomerangSourceCapSec,
  runRenderPreflight,
  type PreflightMessage,
} from "@/lib/video/capability-manifest";
import {
  detectSilenceIntervalsFromMediaUrl,
  remapSilenceIntervalsAfterTrim,
} from "@/lib/video/audio-analyzer";
import type {
  AutoEditPacingPreset,
  AutoEditSpeedProfile,
  AutoEditTextPosition,
  AutoEditTextPreset,
  AutoEditTransitionMode,
} from "@/lib/ai/skills/auto-edit-pacing.skill";
import { TIKTOK_9_16_SAFE_RECT } from "@/lib/video/canvas-overlays";
import {
  TR08_MAX_DURATION_SEC,
  TR08_MIN_DURATION_SEC,
  TR09_MIN_AUDIO_FADE_SEC,
  resolvePerCutTransitionsPlan,
} from "@/lib/video/transitions-v2";
import {
  MAX_COMPOSITING_LAYERS_PER_SCENE,
  hasActiveSceneCompositing,
  resolveSceneCompositingPlan,
} from "@/lib/video/compositing-v2";
import { P23_TRANSITION_DEFS } from "@/lib/video/transitions-p23";
import {
  DEFAULT_CAMERA_REFRAME,
  DEFAULT_CAMERA_SHAKE,
  DEFAULT_CAMERA_STABILIZE,
  hasActiveCameraP23,
} from "@/lib/video/camera-p23";
import { suggestRuleBasedBrollOverlays } from "@/lib/video/beat-broll-p23";
import {
  DEFAULT_TEXT_MARQUEE,
  MAX_STICKERS_PER_SCENE,
  STICKER_PRESET_DEFS,
} from "@/lib/video/typography-p23";
import {
  EXPORT_ASPECT_RATIO_DEFS,
  runSequentialBatchExports,
  type BatchVariantResult,
} from "@/lib/video/export-p24";
import { localMediaCache } from "@/lib/video/local-cache";
import {
  exportShortGifViaQueue,
  extractMp3FromVideoBlob,
  extractThumbnailFromVideo,
} from "@/lib/video/media-exports-p24";
import {
  runOptInVideoQc,
  type VideoQcReport,
} from "@/lib/video/video-qc-p24";
import {
  COLOR_PRESET_DEFS,
  deleteCustomColorPresetFromStorage,
  generateWarmTestCube,
  hasActiveColorGradingV2,
  loadCustomColorPresetsFromStorage,
  saveCustomColorPresetToStorage,
  validateCubeLutText,
  type SavedCustomColorPreset,
} from "@/lib/video/color-grading";
import {
  DEFAULT_COLOR_DENOISE,
  DEFAULT_COLOR_FILM_GRAIN,
  DEFAULT_COLOR_GLOW,
} from "@/lib/video/color-effects-p22";
import {
  DEFAULT_COLOR_HDR_TO_SDR,
  DEFAULT_COLOR_MATCH,
  computeColorMatchAdjustment,
  sampleImageColorStatsFromUrl,
  sampleVideoColorStatsFromUrl,
} from "@/lib/video/color-match-hdr";
import { probeMediaViaFFmpeg } from "@/lib/video/video-qc";
import {
  buildProjectTimelineMap,
  hasPostStitchSmartEditConfig,
  resolveEffectiveStitchTransition,
} from "@/lib/video/timeline-mapper";
import { buildFinalEditQaReport } from "@/lib/video/duplicate-footage-detector";
import type {
  AnimatedStickerConfig,
  AudioMasterConfig,
  AutoEditColorPreset,
  AutoEditSavedConfig,
  AutoEditTextTimingMode,
  AutoEditV2ColorGradingConfig,
  AutoEditV2Config,
  AutoEditV2ExportOptionsConfig,
  AutoEditV2SceneEffectConfig,
  AutoEditV2SmartEditingConfig,
  AutoEditV2TransitionCutConfig,
  AutoEditV2TypographyConfig,
  AvailableStaticImageOption,
  BrollOverlayConfig,
  CameraAnchorPreset,
  CameraKenBurnsPreset,
  CameraKeyframeEasing,
  CameraKeyframePoint,
  CameraPanDirection,
  CameraRotateDeg,
  CameraStabilizeStrength,
  CameraTiltDirection,
  ColorCurvesPreset,
  ColorDenoiseStrength,
  ColorMatchAdjustment,
  CompositingBlendMode,
  CompositingLayerConfig,
  CutawayClipConfig,
  CutawayKind,
  DeliveryMode,
  ExportAspectRatio,
  ExportCompressionPreset,
  ExportFitMode,
  HdrSourceTransfer,
  HdrTonemapAlgorithm,
  InsertShotConfig,
  MaskShapeKind,
  ProductCardRealData,
  RegionalBlurConfig,
  SceneCompositingV2Config,
  StickerPresetId,
  SceneSpeakingMode,
  SceneMotionQaReport,
  SpeedCurveSegment,
  SubjectMaskCompositingConfig,
  TextAnimationMode,
  TimeLapseFactor,
  TransitionAudioCurve,
  WordCaptionManualCue,
} from "@/types/agent";

export interface VisualSceneInput {
  sceneNumber: number;
  title: string;
  videoUrl: string;
  defaultText?: string;
  voiceText?: string;
  speakingMode?: SceneSpeakingMode;
  motionQa?: SceneMotionQaReport | null;
}

export interface VisualEditorStudioProps {
  briefId: number;
  productName: string;
  productInfo?: ProductCardRealData | null;
  productThumbnailUrl?: string | null;
  availableStaticImages?: AvailableStaticImageOption[];
  briefDeliveryMode?: DeliveryMode | null;
  smartPreset: AutoEditPacingPreset;
  scenes: VisualSceneInput[];
  audioConfig: AudioMasterConfig;
  voiceDurationSec: number | null;
  savedFinalMp4Url?: string | null;
  savedVisualConfig?: AutoEditSavedConfig["visual"] | null;
  savedV2Config?: AutoEditV2Config;
  onVisualConfigChange?: (
    visual: NonNullable<AutoEditSavedConfig["visual"]>
  ) => void;
  onV2ConfigChange?: (v2: AutoEditV2Config | undefined) => void;
  onBeforeExport?: () => Promise<void>;
  onApplySmartAudioPreset: () => void;
  onFinalSaved: (finalMp4Url: string | null) => void;
  autoExportTrigger?: number;
  autoSaveToCloudAfterExport?: boolean;
}

const COLOR_PRESET_OPTIONS = COLOR_PRESET_DEFS;

const TIME_LAPSE_FACTORS: TimeLapseFactor[] = [2, 3, 4, 6, 8];

const TYPO_HIGHLIGHT_COLORS: Array<{ hex: string; label: string }> = [
  { hex: "#fde047", label: "Vàng Viral" },
  { hex: "#38bdf8", label: "Xanh Cyan" },
  { hex: "#f472b6", label: "Hồng Pastel" },
  { hex: "#4ade80", label: "Xanh Neon" },
];

const TEXT_ANIMATION_OPTIONS: Array<{
  mode: Exclude<TextAnimationMode, "none">;
  code: string;
  label: string;
}> = [
  { mode: "typewriter", code: "TXT04", label: "Gõ chữ (Typewriter)" },
  { mode: "slide_in_out", code: "TXT05", label: "Trượt vào/ra (Slide)" },
  { mode: "pop_up", code: "TXT06", label: "Nảy Pop-up" },
  { mode: "bounce", code: "TXT07", label: "Nhún Bounce" },
  { mode: "scale", code: "TXT08", label: "Thu phóng (Scale)" },
];

const COLOR_CURVES_OPTIONS: Array<{
  id: ColorCurvesPreset;
  label: string;
}> = [
  { id: "none", label: "Không" },
  { id: "soft_s", label: "Soft S" },
  { id: "warm_fade", label: "Warm Fade" },
  { id: "crisp_lift", label: "Crisp Lift" },
  { id: "custom", label: "Tùy chỉnh 3 điểm" },
];

function parseManualCuesInput(raw: string): WordCaptionManualCue[] {
  const cues: WordCaptionManualCue[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const match = trimmed.match(
      /^(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*\|\s*(.+)$/
    );
    if (!match) continue;
    const startSec = Number(match[1]);
    const endSec = Number(match[2]);
    const text = match[3].trim();
    if (
      Number.isFinite(startSec) &&
      Number.isFinite(endSec) &&
      startSec >= 0 &&
      endSec > startSec &&
      text.length > 0
    ) {
      cues.push({
        startSec: Number(startSec.toFixed(2)),
        endSec: Number(endSec.toFixed(2)),
        text,
      });
    }
  }
  return cues;
}

function formatManualCuesInput(cues?: WordCaptionManualCue[]): string {
  if (!cues || cues.length === 0) return "";
  return cues
    .map((c) => `${c.startSec} - ${c.endSec} | ${c.text}`)
    .join("\n");
}

function hasActiveTypographyV2(
  typo: AutoEditV2TypographyConfig | undefined
): boolean {
  if (!typo) return false;
  return Boolean(
    typo.keywordHighlight?.enabled ||
      typo.fadeOut?.enabled ||
      typo.safeArea?.enabled ||
      typo.wordCaptions?.enabled ||
      (typo.animation?.enabled && typo.animation.mode !== "none") ||
      typo.gradient?.enabled ||
      typo.styleOverrides?.enabled ||
      typo.animatedCta?.enabled ||
      typo.productCard?.enabled ||
      Boolean(typo.stickers?.some((s) => s.enabled)) ||
      typo.marquee?.enabled
  );
}

function cleanTypographyV2(
  typo: AutoEditV2TypographyConfig | undefined
): AutoEditV2TypographyConfig | undefined {
  if (!typo) return undefined;
  const cleaned: AutoEditV2TypographyConfig = {};
  if (typo.keywordHighlight?.enabled) {
    cleaned.keywordHighlight = {
      enabled: true,
      keywords: (typo.keywordHighlight.keywords ?? [])
        .map((k) => k.trim())
        .filter(Boolean),
      color: typo.keywordHighlight.color ?? "#fde047",
    };
  }
  if (typo.fadeOut?.enabled) {
    const rawDur = Number(typo.fadeOut.durationSec);
    const clampedDur = Number.isFinite(rawDur)
      ? Math.max(0.15, Math.min(1.0, Number(rawDur.toFixed(2))))
      : 0.25;
    cleaned.fadeOut = {
      enabled: true,
      durationSec: clampedDur,
    };
  }
  if (typo.safeArea?.enabled) {
    cleaned.safeArea = {
      enabled: true,
      preset: typo.safeArea.preset ?? "tiktok_9_16",
      showGuideInEditor: Boolean(typo.safeArea.showGuideInEditor),
    };
  }
  if (typo.wordCaptions?.enabled) {
    const rawStep = Number(typo.wordCaptions.wordsPerStep);
    const wordsPerStep = Number.isFinite(rawStep)
      ? Math.max(1, Math.min(4, Math.round(rawStep)))
      : 2;
    const isValidCue = (c: WordCaptionManualCue) =>
      Number.isFinite(c.startSec) &&
      Number.isFinite(c.endSec) &&
      c.startSec >= 0 &&
      c.endSec > c.startSec &&
      c.text.trim().length > 0;

    const cleanedByScene: Record<number, WordCaptionManualCue[]> = {};
    if (typo.wordCaptions.manualCuesByScene) {
      for (const [key, list] of Object.entries(typo.wordCaptions.manualCuesByScene)) {
        const scNum = Number(key);
        if (!Number.isFinite(scNum) || !Array.isArray(list)) continue;
        const valid = list.filter(isValidCue);
        if (valid.length > 0) cleanedByScene[scNum] = valid;
      }
    }
    const validLegacyManual = (typo.wordCaptions.manualCues ?? []).filter(isValidCue);
    const hasScoped = Object.keys(cleanedByScene).length > 0;
    cleaned.wordCaptions = {
      enabled: true,
      mode: typo.wordCaptions.mode === "karaoke" ? "karaoke" : "word_by_word",
      wordsPerStep,
      highlightColor: typo.wordCaptions.highlightColor ?? "#fde047",
      ...(hasScoped
        ? { manualCuesByScene: cleanedByScene }
        : validLegacyManual.length > 0
          ? { manualCues: validLegacyManual }
          : {}),
    };
  }
  if (typo.animation?.enabled && typo.animation.mode !== "none") {
    const rawDur = Number(typo.animation.durationSec);
    const rawFrom = Number(typo.animation.scaleFrom);
    const rawTo = Number(typo.animation.scaleTo);
    cleaned.animation = {
      enabled: true,
      mode: typo.animation.mode,
      direction: typo.animation.direction ?? "left",
      durationSec: Number.isFinite(rawDur)
        ? Math.max(0.15, Math.min(1.0, Number(rawDur.toFixed(2))))
        : 0.3,
      scaleFrom: Number.isFinite(rawFrom)
        ? Math.max(0.5, Math.min(1.2, Number(rawFrom.toFixed(2))))
        : 0.85,
      scaleTo: Number.isFinite(rawTo)
        ? Math.max(0.8, Math.min(1.4, Number(rawTo.toFixed(2))))
        : 1.0,
    };
  }
  if (typo.gradient?.enabled) {
    cleaned.gradient = {
      enabled: true,
      fromColor: typo.gradient.fromColor || "#fde047",
      toColor: typo.gradient.toColor || "#f472b6",
      direction: typo.gradient.direction ?? "horizontal",
    };
  }
  if (typo.styleOverrides?.enabled) {
    const rawSw = Number(typo.styleOverrides.strokeWidth);
    const rawSb = Number(typo.styleOverrides.shadowBlur);
    const rawFs = Number(typo.styleOverrides.fontScale);
    cleaned.styleOverrides = {
      enabled: true,
      strokeColor: typo.styleOverrides.strokeColor || "#000000",
      strokeWidth: Number.isFinite(rawSw)
        ? Math.max(0, Math.min(10, Math.round(rawSw)))
        : 4,
      shadowBlur: Number.isFinite(rawSb)
        ? Math.max(0, Math.min(24, Math.round(rawSb)))
        : 8,
      shadowColor: typo.styleOverrides.shadowColor || "rgba(0,0,0,0.65)",
      fontScale: Number.isFinite(rawFs)
        ? Math.max(0.75, Math.min(1.35, Number(rawFs.toFixed(2))))
        : 1.0,
    };
  }
  if (typo.animatedCta?.enabled) {
    const rawDur = Number(typo.animatedCta.durationSec);
    const rawBounce = Number(typo.animatedCta.bouncePx);
    cleaned.animatedCta = {
      enabled: true,
      text: (typo.animatedCta.text ?? "Chốt ngay giỏ hàng ↓").trim() || "Chốt ngay giỏ hàng ↓",
      durationSec: Number.isFinite(rawDur)
        ? Math.max(1.5, Math.min(5.0, Number(rawDur.toFixed(1))))
        : 3.0,
      bouncePx: Number.isFinite(rawBounce)
        ? Math.max(0, Math.min(18, Math.round(rawBounce)))
        : 8,
    };
  }
  if (typo.productCard?.enabled) {
    const rawStart = Number(typo.productCard.startSec);
    const rawDur = Number(typo.productCard.durationSec);
    cleaned.productCard = {
      enabled: true,
      showPrice: typo.productCard.showPrice ?? true,
      showMaterial: typo.productCard.showMaterial ?? true,
      showDimensions: typo.productCard.showDimensions ?? true,
      showColors: typo.productCard.showColors ?? true,
      startSec: Number.isFinite(rawStart)
        ? Math.max(0, Math.min(6, Number(rawStart.toFixed(1))))
        : 0.4,
      durationSec: Number.isFinite(rawDur)
        ? Math.max(1.5, Math.min(8, Number(rawDur.toFixed(1))))
        : 3.6,
    };
  }
  const activeStickers = (typo.stickers ?? []).filter((s) => s.enabled);
  if (activeStickers.length > 0) {
    cleaned.stickers = activeStickers.slice(0, MAX_STICKERS_PER_SCENE * 4);
  }
  if (typo.marquee?.enabled && typo.marquee.text?.trim()) {
    const rawSpeed = Number(typo.marquee.speedPxPerSec);
    cleaned.marquee = {
      enabled: true,
      text: typo.marquee.text.trim(),
      position: typo.marquee.position === "bottom_safe" ? "bottom_safe" : "top_safe",
      direction: typo.marquee.direction === "ltr" ? "ltr" : "rtl",
      speedPxPerSec: Number.isFinite(rawSpeed)
        ? Math.max(60, Math.min(280, Math.round(rawSpeed)))
        : 130,
      textColor: typo.marquee.textColor || "#ffffff",
      bgColor: typo.marquee.bgColor || "rgba(15, 23, 42, 0.72)",
      ...(typeof typo.marquee.startSec === "number" ? { startSec: typo.marquee.startSec } : {}),
      ...(typeof typo.marquee.endSec === "number" ? { endSec: typo.marquee.endSec } : {}),
    };
  }
  return hasActiveTypographyV2(cleaned) ? cleaned : undefined;
}

function cleanColorGradingV2(
  cfg: AutoEditV2ColorGradingConfig | undefined
): AutoEditV2ColorGradingConfig | undefined {
  if (!cfg) return undefined;
  const cleaned: AutoEditV2ColorGradingConfig = {};
  if (cfg.lut?.enabled) {
    const rawInt = Number(cfg.lut.intensityPct);
    cleaned.lut = {
      enabled: true,
      fileName: cfg.lut.fileName ?? null,
      cubeSize: cfg.lut.cubeSize ?? null,
      intensityPct: Number.isFinite(rawInt)
        ? Math.max(0, Math.min(100, Math.round(rawInt)))
        : 80,
      localSessionOnly: true,
    };
  }
  if (
    typeof cfg.brightness === "number" &&
    Number.isFinite(cfg.brightness) &&
    Math.abs(cfg.brightness) >= 0.001
  ) {
    cleaned.brightness = Math.max(-0.2, Math.min(0.2, Number(cfg.brightness.toFixed(2))));
  }
  if (
    typeof cfg.contrast === "number" &&
    Number.isFinite(cfg.contrast) &&
    Math.abs(cfg.contrast - 1) >= 0.001
  ) {
    cleaned.contrast = Math.max(0.8, Math.min(1.3, Number(cfg.contrast.toFixed(2))));
  }
  if (
    typeof cfg.saturation === "number" &&
    Number.isFinite(cfg.saturation) &&
    Math.abs(cfg.saturation - 1) >= 0.001
  ) {
    cleaned.saturation = Math.max(0.6, Math.min(1.4, Number(cfg.saturation.toFixed(2))));
  }
  if (
    typeof cfg.exposure === "number" &&
    Number.isFinite(cfg.exposure) &&
    Math.abs(cfg.exposure) >= 0.005
  ) {
    cleaned.exposure = Math.max(-1.0, Math.min(1.0, Number(cfg.exposure.toFixed(2))));
  }
  if (
    typeof cfg.temperatureK === "number" &&
    Number.isFinite(cfg.temperatureK) &&
    Math.abs(cfg.temperatureK - 6500) >= 25
  ) {
    cleaned.temperatureK = Math.max(4000, Math.min(9000, Math.round(cfg.temperatureK)));
  }
  if (cfg.curves?.enabled && cfg.curves.preset && cfg.curves.preset !== "none") {
    cleaned.curves = {
      enabled: true,
      preset: cfg.curves.preset,
      ...(cfg.curves.preset === "custom"
        ? {
            shadowY: Math.max(0.05, Math.min(0.4, Number((cfg.curves.shadowY ?? 0.25).toFixed(2)))),
            midY: Math.max(0.35, Math.min(0.65, Number((cfg.curves.midY ?? 0.5).toFixed(2)))),
            highlightY: Math.max(0.6, Math.min(0.95, Number((cfg.curves.highlightY ?? 0.75).toFixed(2)))),
          }
        : {}),
    };
  }
  if (cfg.colorBalance?.enabled) {
    const clampCb = (v?: number) =>
      typeof v === "number" && Number.isFinite(v)
        ? Math.max(-0.25, Math.min(0.25, Number(v.toFixed(2))))
        : 0;
    const cb = {
      enabled: true,
      rs: clampCb(cfg.colorBalance.rs),
      gs: clampCb(cfg.colorBalance.gs),
      bs: clampCb(cfg.colorBalance.bs),
      rm: clampCb(cfg.colorBalance.rm),
      gm: clampCb(cfg.colorBalance.gm),
      bm: clampCb(cfg.colorBalance.bm),
      rh: clampCb(cfg.colorBalance.rh),
      gh: clampCb(cfg.colorBalance.gh),
      bh: clampCb(cfg.colorBalance.bh),
    };
    const anyNonZero = [cb.rs, cb.gs, cb.bs, cb.rm, cb.gm, cb.bm, cb.rh, cb.gh, cb.bh].some(
      (v) => Math.abs(v) >= 0.001
    );
    if (anyNonZero) {
      cleaned.colorBalance = cb;
    }
  }
  if (cfg.vignette?.enabled) {
    const rawVig = Number(cfg.vignette.intensityPct);
    cleaned.vignette = {
      enabled: true,
      intensityPct: Number.isFinite(rawVig)
        ? Math.max(10, Math.min(80, Math.round(rawVig)))
        : 35,
    };
  }
  if (
    typeof cfg.sharpen === "number" &&
    Number.isFinite(cfg.sharpen) &&
    cfg.sharpen >= 0.01
  ) {
    cleaned.sharpen = Math.max(0, Math.min(1.2, Number(cfg.sharpen.toFixed(2))));
  }
  if (cfg.filmGrain?.enabled) {
    const rawStr = Number(cfg.filmGrain.strength);
    cleaned.filmGrain = {
      enabled: true,
      strength: Number.isFinite(rawStr)
        ? Math.max(2, Math.min(14, Math.round(rawStr)))
        : 6,
      temporal: cfg.filmGrain.temporal !== false,
    };
  }
  if (cfg.denoise?.enabled) {
    cleaned.denoise = {
      enabled: true,
      strength:
        cfg.denoise.strength === "medium" || cfg.denoise.strength === "strong"
          ? cfg.denoise.strength
          : "light",
    };
  }
  if (cfg.glow?.enabled) {
    const rawInt = Number(cfg.glow.intensityPct);
    const rawRad = Number(cfg.glow.radiusSigma);
    cleaned.glow = {
      enabled: true,
      intensityPct: Number.isFinite(rawInt)
        ? Math.max(10, Math.min(40, Math.round(rawInt)))
        : 20,
      radiusSigma: Number.isFinite(rawRad)
        ? Math.max(4, Math.min(20, Math.round(rawRad)))
        : 10,
    };
  }
  if (cfg.hdrToSdr?.enabled) {
    cleaned.hdrToSdr = {
      enabled: true,
      autoDetect: cfg.hdrToSdr.autoDetect !== false,
      forceApply: Boolean(cfg.hdrToSdr.forceApply),
      algorithm:
        cfg.hdrToSdr.algorithm === "mobius" || cfg.hdrToSdr.algorithm === "reinhard"
          ? cfg.hdrToSdr.algorithm
          : "hable",
      desat:
        typeof cfg.hdrToSdr.desat === "number" && Number.isFinite(cfg.hdrToSdr.desat)
          ? Math.max(0, Math.min(1, Number(cfg.hdrToSdr.desat.toFixed(2))))
          : 0.2,
      peakNits:
        typeof cfg.hdrToSdr.peakNits === "number" && Number.isFinite(cfg.hdrToSdr.peakNits)
          ? Math.max(100, Math.min(1000, Math.round(cfg.hdrToSdr.peakNits)))
          : 100,
      sourceTransfer:
        cfg.hdrToSdr.sourceTransfer === "arib-std-b67" ||
        cfg.hdrToSdr.sourceTransfer === "smpte2084"
          ? cfg.hdrToSdr.sourceTransfer
          : "auto",
    };
  }
  if (cfg.colorMatch?.enabled) {
    const rawStr = Number(cfg.colorMatch.strengthPct);
    const refUrl = cfg.colorMatch.referenceUrl?.trim() || null;
    cleaned.colorMatch = {
      enabled: true,
      strengthPct: Number.isFinite(rawStr)
        ? Math.max(0, Math.min(100, Math.round(rawStr)))
        : 75,
      referenceLabel: cfg.colorMatch.referenceLabel ?? null,
      referenceUrl: refUrl && !refUrl.toLowerCase().startsWith("blob:") ? refUrl : null,
      localSessionOnly:
        Boolean(cfg.colorMatch.localSessionOnly) ||
        Boolean(refUrl && refUrl.toLowerCase().startsWith("blob:")),
      referenceStats: cfg.colorMatch.referenceStats ?? null,
      perSceneAdjustments: cfg.colorMatch.perSceneAdjustments ?? undefined,
      globalAdjustment: cfg.colorMatch.globalAdjustment ?? null,
    };
  }
  if (cfg.customPresetName && cfg.customPresetName.trim().length > 0) {
    cleaned.customPresetName = cfg.customPresetName.trim();
  }
  return hasActiveColorGradingV2(cleaned) || Boolean(cleaned.customPresetName)
    ? cleaned
    : undefined;
}

function countActiveColorGradingV2(cfg?: AutoEditV2ColorGradingConfig): number {
  if (!cfg) return 0;
  let count = 0;
  if (cfg.lut?.enabled && (cfg.lut.intensityPct ?? 0) > 0) count++;
  if (typeof cfg.brightness === "number" && Math.abs(cfg.brightness) >= 0.001) count++;
  if (typeof cfg.contrast === "number" && Math.abs(cfg.contrast - 1) >= 0.001) count++;
  if (typeof cfg.saturation === "number" && Math.abs(cfg.saturation - 1) >= 0.001) count++;
  if (typeof cfg.exposure === "number" && Math.abs(cfg.exposure) >= 0.005) count++;
  if (typeof cfg.temperatureK === "number" && Math.abs(cfg.temperatureK - 6500) >= 25) count++;
  if (cfg.curves?.enabled && cfg.curves.preset !== "none") count++;
  if (
    cfg.colorBalance?.enabled &&
    [
      cfg.colorBalance.rs,
      cfg.colorBalance.gs,
      cfg.colorBalance.bs,
      cfg.colorBalance.rm,
      cfg.colorBalance.gm,
      cfg.colorBalance.bm,
      cfg.colorBalance.rh,
      cfg.colorBalance.gh,
      cfg.colorBalance.bh,
    ].some((v) => typeof v === "number" && Math.abs(v) >= 0.001)
  ) {
    count++;
  }
  if (cfg.vignette?.enabled && (cfg.vignette.intensityPct ?? 0) >= 1) count++;
  if (typeof cfg.sharpen === "number" && cfg.sharpen >= 0.01) count++;
  if (cfg.filmGrain?.enabled) count++;
  if (cfg.denoise?.enabled) count++;
  if (cfg.glow?.enabled) count++;
  if (cfg.hdrToSdr?.enabled) count++;
  if (cfg.colorMatch?.enabled) count++;
  return count;
}

function parseKeywordListInput(raw: string): string[] {
  return raw
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean);
}

function cleanSmartEditingV2(
  se: AutoEditV2SmartEditingConfig | undefined
): AutoEditV2SmartEditingConfig | undefined {
  if (!se) return undefined;
  const cleaned: AutoEditV2SmartEditingConfig = {};
  const activeCutaways = (se.cutaways ?? []).filter((c) => c.enabled);
  if (activeCutaways.length > 0) {
    cleaned.cutaways = activeCutaways;
  }
  const activeBroll = (se.brollOverlays ?? []).filter((b) => b.enabled);
  if (activeBroll.length > 0) {
    cleaned.brollOverlays = activeBroll;
  }
  const activeInserts = (se.insertShots ?? []).filter((ins) => ins.enabled);
  if (activeInserts.length > 0) {
    cleaned.insertShots = activeInserts;
  }
  if (se.montage?.enabled) {
    const rawDur = Number(se.montage.shotDurationSec);
    cleaned.montage = {
      enabled: true,
      shotDurationSec: Number.isFinite(rawDur)
        ? Math.max(0.6, Math.min(2.5, Number(rawDur.toFixed(2))))
        : 1.2,
      ...(se.montage.sceneOrder && se.montage.sceneOrder.length > 0
        ? { sceneOrder: se.montage.sceneOrder }
        : {}),
      syncToBeatMap: Boolean(se.montage.syncToBeatMap),
    };
  }
  if (se.loopEnding?.enabled) {
    const rawSeam = Number(se.loopEnding.seamCrossfadeSec ?? 0);
    const clampedSeam =
      Number.isFinite(rawSeam) && rawSeam > 0
        ? Math.max(0.15, Math.min(0.5, Number(rawSeam.toFixed(2))))
        : 0;
    cleaned.loopEnding = {
      enabled: true,
      loopCount: se.loopEnding.loopCount === 3 ? 3 : 2,
      seamCrossfadeSec: clampedSeam,
    };
  }
  return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}

const TRANSITION_AUDIO_CURVE_OPTIONS: Array<{
  id: TransitionAudioCurve;
  label: string;
}> = [
  { id: "tri", label: "Tuyến tính (tri)" },
  { id: "qsin", label: "Mượt QSin (qsin)" },
  { id: "log", label: "Log (log)" },
];

const MASK_SHAPE_OPTIONS: Array<{
  id: MaskShapeKind;
  label: string;
}> = [
  { id: "circle", label: "Tròn (MASK01)" },
  { id: "rounded_rect", label: "Bo góc (MASK02)" },
  { id: "pill", label: "Viên thuốc (MASK03)" },
  { id: "arch", label: "Vòm (MASK03)" },
  { id: "heart", label: "Tim (MASK03)" },
  { id: "diagonal", label: "Cắt chéo (MASK03)" },
];

const COMPOSITING_BLEND_MODE_OPTIONS: Array<{
  id: CompositingBlendMode;
  label: string;
}> = [
  { id: "screen", label: "Screen" },
  { id: "overlay", label: "Overlay" },
  { id: "softlight", label: "Softlight" },
  { id: "multiply", label: "Multiply" },
];

function cleanTransitionsV2(
  list: AutoEditV2TransitionCutConfig[] | undefined
): AutoEditV2TransitionCutConfig[] | undefined {
  if (!Array.isArray(list) || list.length === 0) return undefined;
  const cleaned: AutoEditV2TransitionCutConfig[] = [];
  for (const item of list) {
    if (
      !item ||
      !Array.isArray(item.betweenScenes) ||
      item.betweenScenes.length !== 2 ||
      !Number.isFinite(item.betweenScenes[0]) ||
      !Number.isFinite(item.betweenScenes[1])
    ) {
      continue;
    }
    const entry: AutoEditV2TransitionCutConfig = {
      betweenScenes: [item.betweenScenes[0], item.betweenScenes[1]],
    };
    if (typeof item.durationSec === "number" && Number.isFinite(item.durationSec)) {
      entry.durationSec = Math.max(
        TR08_MIN_DURATION_SEC,
        Math.min(TR08_MAX_DURATION_SEC, Number(item.durationSec.toFixed(2)))
      );
    }
    if (typeof item.audioCrossfadeEnabled === "boolean") {
      entry.audioCrossfadeEnabled = item.audioCrossfadeEnabled;
    }
    if (typeof item.audioFadeSec === "number" && Number.isFinite(item.audioFadeSec)) {
      entry.audioFadeSec = Math.max(
        TR09_MIN_AUDIO_FADE_SEC,
        Math.min(TR08_MAX_DURATION_SEC, Number(item.audioFadeSec.toFixed(2)))
      );
    }
    if (
      item.audioCurve === "tri" ||
      item.audioCurve === "qsin" ||
      item.audioCurve === "log"
    ) {
      entry.audioCurve = item.audioCurve;
    }
    cleaned.push(entry);
  }
  return cleaned.length > 0 ? cleaned : undefined;
}

function makeSmartEditId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

const SPEED_CURVE_PRESETS: Array<{
  id: string;
  label: string;
  segments: SpeedCurveSegment[];
}> = [
  {
    id: "fast_to_slow_2",
    label: "2 đoạn (Nhanh → Chậm)",
    segments: [
      { endRatio: 0.4, speed: 2.0 },
      { endRatio: 1.0, speed: 0.75 },
    ],
  },
  {
    id: "editorial_3",
    label: "3 đoạn (Editorial)",
    segments: [
      { endRatio: 0.22, speed: 1.35 },
      { endRatio: 0.78, speed: 0.85 },
      { endRatio: 1.0, speed: 1.3 },
    ],
  },
  {
    id: "pulse_5",
    label: "5 đoạn (Nhịp biến tấu)",
    segments: [
      { endRatio: 0.2, speed: 2.0 },
      { endRatio: 0.4, speed: 0.75 },
      { endRatio: 0.6, speed: 1.8 },
      { endRatio: 0.8, speed: 0.8 },
      { endRatio: 1.0, speed: 1.5 },
    ],
  },
];

function computeSceneSourceDur(clip: PipelineSceneInput): number {
  const rawTrimStart = Number(clip.trimStartSec);
  const trimStart =
    Number.isFinite(rawTrimStart) && rawTrimStart > 0 ? rawTrimStart : 0;
  const rawTrimDur = Number(clip.trimDurationSec);
  return Number.isFinite(rawTrimDur) && rawTrimDur > 0.5
    ? rawTrimDur
    : Math.max(0.5, 8 - trimStart);
}

function computeSceneBaseOutDur(
  clip: PipelineSceneInput,
  se: AutoEditV2SceneEffectConfig | undefined,
  isVeo: boolean,
  exportQuality: "720p" | "1080p" = "720p"
): number {
  if (se?.kenBurns?.enabled) {
    const kbDur = Number(se.kenBurns.durationSec);
    return Number.isFinite(kbDur) && kbDur > 0 ? kbDur : 4.0;
  }
  const srcDur = computeSceneSourceDur(clip);

  if (!isVeo && se?.reverse?.enabled) {
    return srcDur;
  }

  if (!isVeo && se?.boomerang?.enabled) {
    const targetFps = exportQuality === "1080p" ? 30 : 24;
    return Number(Math.max(0.4, srcDur * 2 - 1 / targetFps).toFixed(2));
  }

  if (!isVeo && se?.timeLapse?.enabled) {
    const factor =
      Number.isFinite(se.timeLapse.factor) && se.timeLapse.factor >= 2
        ? se.timeLapse.factor
        : 4;
    return Math.max(0.2, Number((srcDur / factor).toFixed(2)));
  }

  if (
    !isVeo &&
    se?.speedCurve?.enabled &&
    Array.isArray(se.speedCurve.segments) &&
    se.speedCurve.segments.length >= 2
  ) {
    let prevRatio = 0;
    let totalOut = 0;
    const segs = se.speedCurve.segments;
    for (let i = 0; i < segs.length; i++) {
      const seg = segs[i];
      const isLast = i === segs.length - 1;
      const rawEnd = Number(seg.endRatio);
      const endR = isLast
        ? 1.0
        : Number.isFinite(rawEnd)
          ? Math.max(prevRatio, Math.min(1.0, rawEnd))
          : prevRatio;
      const spanRatio = Math.max(0, endR - prevRatio);
      const segSrcDur = srcDur * spanRatio;
      const rawSpd = Number(seg.speed);
      const clampedSpd = Number.isFinite(rawSpd)
        ? Math.max(0.5, Math.min(4.0, rawSpd))
        : 1.0;
      totalOut += segSrcDur / clampedSpd;
      prevRatio = endR;
    }
    if (totalOut > 0) {
      return Math.max(0.2, Number(totalOut.toFixed(2)));
    }
  }

  const effectiveSpeed = isVeo
    ? 1
    : clip.speed && clip.speed > 0
      ? clip.speed
      : 1;
  return Math.max(0.5, Number((srcDur / effectiveSpeed).toFixed(2)));
}

/**
 * Agent 06B — Visual Editor & MP4 Renderer Studio (0 LLM tokens!)
 * Dedicated agent component managing:
 * - 1-Click Smart Preset (Skill 06 v3) syncing both 06A & 06B
 * - Timeline + 1-Click Beat-Drop Auto-Trim from Agent 06A's audioBeatMap
 * - Text Timing (3.5s / Full / Hidden) + 0.25s Fade-in
 * - Layer 2 Independent Badges (Cart Watermark "Xu 1m67 Phối Đồ ↓" + "OOTD LOOK N")
 * - CapCut-Style Auto-Caption 3 chunks (locked at bottom ~76% so zero overlap with top Hook)
 * - Transitions (incl. Warm Light Leak Flash) + Collapsible Advanced (Color / Split-Screen / PiP)
 * - FFmpeg.wasm 1080p/720p MP4 Export & Cloudflare R2 Save
 */
export function VisualEditorStudio({
  briefId,
  productName,
  productInfo = null,
  productThumbnailUrl,
  availableStaticImages = [],
  briefDeliveryMode,
  smartPreset,
  scenes,
  audioConfig,
  voiceDurationSec,
  savedFinalMp4Url,
  savedVisualConfig,
  savedV2Config,
  onVisualConfigChange,
  onV2ConfigChange,
  onBeforeExport,
  onApplySmartAudioPreset,
  onFinalSaved,
  autoExportTrigger = 0,
  autoSaveToCloudAfterExport = false,
}: VisualEditorStudioProps) {
  const [ordered, setOrdered] = useState<PipelineSceneInput[]>(() => {
    const savedList = savedVisualConfig?.orderedScenes;
    if (savedList && savedList.length > 0) {
      const sceneMap = new Map(scenes.map((s) => [s.sceneNumber, s]));
      const result: PipelineSceneInput[] = [];
      const used = new Set<number>();
      for (const saved of savedList) {
        const fresh = sceneMap.get(saved.sceneNumber);
        if (!fresh) continue;
        used.add(saved.sceneNumber);
        result.push({
          sceneNumber: fresh.sceneNumber,
          title: fresh.title,
          videoUrl: fresh.videoUrl,
          overlayText: saved.overlayText ?? fresh.defaultText ?? "",
          voiceText: fresh.voiceText || "",
          speakingMode: fresh.speakingMode,
          trimStartSec: saved.trimStartSec ?? "",
          trimDurationSec: saved.trimDurationSec ?? "",
          speed: saved.speed ?? 1,
          speedProfile: (saved.speedProfile ?? "normal") as AutoEditSpeedProfile,
          manualTrim: Boolean(saved.manualTrim),
          intentionalRepeat: Boolean(saved.intentionalRepeat),
        });
      }
      for (const s of scenes) {
        if (used.has(s.sceneNumber)) continue;
        result.push({
          sceneNumber: s.sceneNumber,
          title: s.title,
          videoUrl: s.videoUrl,
          overlayText: s.defaultText || "",
          voiceText: s.voiceText || "",
          speakingMode: s.speakingMode,
          trimStartSec: "",
          trimDurationSec: "",
          speed: 1,
          speedProfile: "normal",
        });
      }
      return result;
    }

    return scenes.map((s) => ({
      sceneNumber: s.sceneNumber,
      title: s.title,
      videoUrl: s.videoUrl,
      overlayText: s.defaultText || "",
      voiceText: s.voiceText || "",
      speakingMode: s.speakingMode,
      trimStartSec: "",
      trimDurationSec: "",
      speed: 1,
      speedProfile: "normal",
    }));
  });

  // HK03: Lightweight metadata duration probe per clip URL so QA timeline uses real measured durations.
  // Track in-flight/probed URLs in a ref (never depend on measuredClipDurations) so clip 1 finishing
  // never aborts metadata probing for clips 2..N.
  const [measuredClipDurations, setMeasuredClipDurations] = useState<
    Record<string, number>
  >({});
  const probedClipUrlsRef = useRef<Set<string>>(new Set());
  const probeCleanupsRef = useRef<Set<() => void>>(new Set());
  const probeMountedRef = useRef(true);

  useEffect(() => {
    probeMountedRef.current = true;
    const cleanups = probeCleanupsRef.current;
    return () => {
      probeMountedRef.current = false;
      for (const fn of Array.from(cleanups)) fn();
      cleanups.clear();
    };
  }, []);

  useEffect(() => {
    const urlsToProbe = Array.from(
      new Set(
        ordered
          .map((sc) => sc.videoUrl)
          .filter((u) => Boolean(u) && !probedClipUrlsRef.current.has(u))
      )
    );
    if (urlsToProbe.length === 0) return;

    for (const url of urlsToProbe) {
      probedClipUrlsRef.current.add(url);
      const vid = document.createElement("video");
      vid.preload = "metadata";
      vid.muted = true;
      const cleanup = () => {
        vid.removeEventListener("loadedmetadata", onLoaded);
        vid.removeEventListener("error", onErr);
        vid.removeAttribute("src");
        vid.load();
        probeCleanupsRef.current.delete(cleanup);
      };
      const onLoaded = () => {
        if (probeMountedRef.current && Number.isFinite(vid.duration) && vid.duration > 0.2) {
          const dur = Number(vid.duration.toFixed(3));
          setMeasuredClipDurations((prev) =>
            prev[url] === dur ? prev : { ...prev, [url]: dur }
          );
        }
        cleanup();
      };
      const onErr = () => cleanup();
      probeCleanupsRef.current.add(cleanup);
      vid.addEventListener("loadedmetadata", onLoaded, { once: true });
      vid.addEventListener("error", onErr, { once: true });
      vid.src = url;
    }
  }, [ordered]);

  // Text Timing, Layer 2 & Auto-Caption state (hydrated from savedVisualConfig or Skill 06 v3)
  const [textTimingMode, setTextTimingMode] = useState<AutoEditTextTimingMode>(
    savedVisualConfig?.textTimingMode ?? smartPreset.textTimingMode
  );
  const [enableTextFadeIn, setEnableTextFadeIn] = useState(
    savedVisualConfig?.enableTextFadeIn ?? true
  );
  const [textPreset, setTextPreset] = useState<AutoEditTextPreset>(
    savedVisualConfig?.textPreset ?? smartPreset.textPreset
  );
  const [textPosition, setTextPosition] = useState<AutoEditTextPosition>(
    savedVisualConfig?.textPosition ?? smartPreset.textPosition
  );
  const [enableWatermark, setEnableWatermark] = useState(
    savedVisualConfig?.enableWatermark ?? smartPreset.enableWatermark
  );
  const [enableBrandLogo, setEnableBrandLogo] = useState(
    savedVisualConfig?.enableBrandLogo ?? true
  );
  const [watermarkText, setWatermarkText] = useState(
    savedVisualConfig?.watermarkText ?? "Xu 1m67 Phối Đồ ↓"
  );
  const [enableLookBadge, setEnableLookBadge] = useState(
    savedVisualConfig?.enableLookBadge ?? smartPreset.enableLookBadge
  );
  const [enableAutoCaption, setEnableAutoCaption] = useState(
    savedVisualConfig?.enableAutoCaption ?? smartPreset.enableAutoCaption
  );
  const [transitionMode, setTransitionMode] = useState<AutoEditTransitionMode>(
    savedVisualConfig?.transitionMode ?? smartPreset.transitionMode
  );
  const [exportQuality, setExportQuality] = useState<"720p" | "1080p">(
    savedVisualConfig?.exportQuality ?? "720p"
  );

  // Collapsible Advanced Panel (Đợt 2: Color Matching, Split-Screen 50/50, PiP)
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [colorPreset, setColorPreset] = useState<AutoEditColorPreset>(
    savedVisualConfig?.colorPreset ?? smartPreset.colorPreset
  );
  const [enableSplitScreen, setEnableSplitScreen] = useState(
    savedVisualConfig?.enableSplitScreen ?? false
  );
  const [splitLeftIdx, setSplitLeftIdx] = useState(
    savedVisualConfig?.splitLeftIdx ?? 0
  );
  const [splitRightIdx, setSplitRightIdx] = useState(
    savedVisualConfig?.splitRightIdx ?? 1
  );
  const [splitLeftLabel, setSplitLeftLabel] = useState(
    savedVisualConfig?.splitLeftLabel ?? "ĐI HỌC"
  );
  const [splitRightLabel, setSplitRightLabel] = useState(
    savedVisualConfig?.splitRightLabel ?? "ĐI CHƠI"
  );
  const [enablePip, setEnablePip] = useState(
    savedVisualConfig?.enablePip ?? false
  );
  const [pipBadgeText, setPipBadgeText] = useState(
    savedVisualConfig?.pipBadgeText ?? "9,25/10 · Gọn eo"
  );

  // V2 P1.1: Camera Motion (CAM01..CAM05 — Punch-in / Smooth Zoom / Pan / Tilt 2D / Ken Burns) — OFF by default
  const deviceCap = useMemo(() => detectDeviceCapability(), []);
  const isMobileOrLite = deviceCap.recommendedProfile === "lite";
  const [sceneEffectsV2, setSceneEffectsV2] = useState<
    AutoEditV2SceneEffectConfig[]
  >(() => savedV2Config?.sceneEffects ?? []);
  // V2 P1.5: Typography V2 (TXT01–16) — OFF by default
  const [typographyV2, setTypographyV2] = useState<AutoEditV2TypographyConfig>(
    () => savedV2Config?.typography ?? {}
  );
  // V2 P1.5: Color Grading V2 (COL01–11 · COL16) — collapsed & OFF by default
  const [showColorGradingV2, setShowColorGradingV2] = useState(false);
  const [colorGradingV2, setColorGradingV2] =
    useState<AutoEditV2ColorGradingConfig>(
      () => savedV2Config?.colorGrading ?? {}
    );
  // COL01: Session-only local `.cube` LUT text (NEVER persisted to DB or uploaded to R2!)
  const [lutFileText, setLutFileText] = useState<string | null>(null);
  const [lutError, setLutError] = useState<string | null>(null);
  // COL16: Saved custom color presets (localStorage, hydrated in useEffect for SSR safety)
  const [savedCustomColorPresets, setSavedCustomColorPresets] = useState<
    SavedCustomColorPreset[]
  >([]);
  const [customColorPresetNameInput, setCustomColorPresetNameInput] =
    useState("");
  // P2.2 COL14 HDR probe & COL15 Color Match UI status (session-only, 0 API / 0 R2)
  const [hdrProbeStatus, setHdrProbeStatus] = useState<string | null>(null);
  const [isProbingHdr, setIsProbingHdr] = useState(false);
  const [colorMatchStatus, setColorMatchStatus] = useState<string | null>(null);
  const [isMatchingColor, setIsMatchingColor] = useState(false);
  // V2 P1.4: Smart Editing (CUT01..CUT10 + AUD13) — OFF by default
  const [showSmartEditing, setShowSmartEditing] = useState(false);
  const [smartEditingV2, setSmartEditingV2] = useState<
    AutoEditV2SmartEditingConfig | undefined
  >(() => savedV2Config?.smartEditing);
  // V2 TR08/TR09: Per-cut transition overlap & audio crossfade — collapsed & OFF by default
  const [showTransitionsV2, setShowTransitionsV2] = useState(false);
  const [transitionsV2, setTransitionsV2] = useState<
    AutoEditV2TransitionCutConfig[]
  >(() => savedV2Config?.transitions ?? []);
  const [trInputDrafts, setTrInputDrafts] = useState<Record<string, string>>({});
  // V2 P2.4: QC & Local Export Options (default collapsed/OFF -> 100% v1 9:16 parity)
  const [showExportP24, setShowExportP24] = useState(false);
  const [exportOptionsV2, setExportOptionsV2] = useState<AutoEditV2ExportOptionsConfig>(
    () => savedV2Config?.exportOptions ?? {}
  );
  const exportOptionsV2Ref = useRef<AutoEditV2ExportOptionsConfig>(exportOptionsV2);
  exportOptionsV2Ref.current = exportOptionsV2;
  const [showQcPanel, setShowQcPanel] = useState(false);
  const [qcReport, setQcReport] = useState<VideoQcReport | null>(null);
  const [runningQc, setRunningQc] = useState(false);
  const [cacheStatsText, setCacheStatsText] = useState<string | null>(null);
  const [exportToolStatus, setExportToolStatus] = useState<string | null>(null);
  const [batchRunning, setBatchRunning] = useState(false);
  const [batchResults, setBatchResults] = useState<BatchVariantResult[]>([]);
  const batchCancelRef = useRef<(() => void) | null>(null);
  // V2 P2.1: Masking & Multi-Layer Compositing (MASK01–08 · MASK10–13) — collapsed & OFF by default
  const [showCompositingV2, setShowCompositingV2] = useState(false);
  const [compositingSceneNum, setCompositingSceneNum] = useState<number>(
    () => scenes[0]?.sceneNumber ?? 1
  );
  const [keywordInputRaw, setKeywordInputRaw] = useState<string>(() =>
    (savedV2Config?.typography?.keywordHighlight?.keywords ?? []).join(", ")
  );
  const [manualCueSceneNumber, setManualCueSceneNumber] = useState<number>(() => {
    const byScene = savedV2Config?.typography?.wordCaptions?.manualCuesByScene;
    if (byScene) {
      const firstKey = Object.keys(byScene).map(Number).find((n) => Number.isFinite(n));
      if (firstKey !== undefined) return firstKey;
    }
    return scenes[0]?.sceneNumber ?? 1;
  });
  const [manualCuesRaw, setManualCuesRaw] = useState<string>(() => {
    const wc = savedV2Config?.typography?.wordCaptions;
    const firstSc = scenes[0]?.sceneNumber ?? 1;
    const scoped = wc?.manualCuesByScene?.[firstSc];
    if (scoped && scoped.length > 0) return formatManualCuesInput(scoped);
    if (wc?.manualCuesByScene) {
      const firstKey = Object.keys(wc.manualCuesByScene).map(Number).find((n) => Number.isFinite(n));
      if (firstKey !== undefined) return formatManualCuesInput(wc.manualCuesByScene[firstKey]);
    }
    return formatManualCuesInput(wc?.manualCues);
  });
  const [kbImageErrors, setKbImageErrors] = useState<Record<number, boolean>>(
    {}
  );
  const [scanningSilenceMap, setScanningSilenceMap] = useState<
    Record<number, boolean>
  >({});
  const [silenceScannedMap, setSilenceScannedMap] = useState<
    Record<number, boolean>
  >({});
  const kbObjectUrlsRef = useRef<string[]>([]);
  const sceneEffectsV2Ref = useRef(sceneEffectsV2);
  sceneEffectsV2Ref.current = sceneEffectsV2;
  const typographyV2Ref = useRef(typographyV2);
  typographyV2Ref.current = typographyV2;
  const colorGradingV2Ref = useRef(colorGradingV2);
  colorGradingV2Ref.current = colorGradingV2;
  const smartEditingV2Ref = useRef(smartEditingV2);
  smartEditingV2Ref.current = smartEditingV2;
  const transitionsV2Ref = useRef(transitionsV2);
  transitionsV2Ref.current = transitionsV2;
  const savedV2ConfigRef = useRef(savedV2Config);
  savedV2ConfigRef.current = savedV2Config;

  useEffect(() => {
    setSavedCustomColorPresets(loadCustomColorPresetsFromStorage());
  }, []);

  useEffect(() => {
    const urls = kbObjectUrlsRef.current;
    return () => {
      for (const u of urls) {
        URL.revokeObjectURL(u);
      }
    };
  }, []);

  // Sync external V2 reload (e.g. after 409 "Tải bản mới nhất")
  useEffect(() => {
    setSceneEffectsV2(savedV2Config?.sceneEffects ?? []);
  }, [savedV2Config?.sceneEffects]);

  useEffect(() => {
    const incomingCleaned = cleanTypographyV2(savedV2Config?.typography);
    const currentCleaned = cleanTypographyV2(typographyV2Ref.current);
    if (JSON.stringify(incomingCleaned) !== JSON.stringify(currentCleaned)) {
      const nextTypo = savedV2Config?.typography ?? {};
      typographyV2Ref.current = nextTypo;
      setTypographyV2(nextTypo);
      setKeywordInputRaw(
        (nextTypo.keywordHighlight?.keywords ?? []).join(", ")
      );
      setManualCuesRaw(
        formatManualCuesInput(nextTypo.wordCaptions?.manualCues)
      );
    }
  }, [savedV2Config?.typography]);

  useEffect(() => {
    const incomingCleaned = cleanColorGradingV2(savedV2Config?.colorGrading);
    const currentCleaned = cleanColorGradingV2(colorGradingV2Ref.current);
    if (JSON.stringify(incomingCleaned) !== JSON.stringify(currentCleaned)) {
      const nextColor = savedV2Config?.colorGrading ?? {};
      colorGradingV2Ref.current = nextColor;
      setColorGradingV2(nextColor);
    }
  }, [savedV2Config?.colorGrading]);

  useEffect(() => {
    const incomingCleaned = cleanSmartEditingV2(savedV2Config?.smartEditing);
    const currentCleaned = cleanSmartEditingV2(smartEditingV2Ref.current);
    if (JSON.stringify(incomingCleaned) !== JSON.stringify(currentCleaned)) {
      const nextSe = savedV2Config?.smartEditing;
      smartEditingV2Ref.current = nextSe;
      setSmartEditingV2(nextSe);
    }
  }, [savedV2Config?.smartEditing]);

  useEffect(() => {
    const incomingCleaned = cleanTransitionsV2(savedV2Config?.transitions);
    const currentCleaned = cleanTransitionsV2(transitionsV2Ref.current);
    if (JSON.stringify(incomingCleaned) !== JSON.stringify(currentCleaned)) {
      const nextTr = savedV2Config?.transitions ?? [];
      transitionsV2Ref.current = nextTr;
      setTransitionsV2(nextTr);
    }
  }, [savedV2Config?.transitions]);

  function cleanExportOptionsV2(
    opts: AutoEditV2ExportOptionsConfig | undefined
  ): AutoEditV2ExportOptionsConfig | undefined {
    if (!opts) return undefined;
    const cleaned: AutoEditV2ExportOptionsConfig = {};
    if (opts.aspectRatio && opts.aspectRatio !== "9:16") cleaned.aspectRatio = opts.aspectRatio;
    if (opts.fitMode && opts.fitMode !== "fill") cleaned.fitMode = opts.fitMode;
    if (opts.compressionPreset && opts.compressionPreset !== "standard") {
      cleaned.compressionPreset = opts.compressionPreset;
    }
    if (typeof opts.customCrf === "number" && Number.isFinite(opts.customCrf)) {
      cleaned.customCrf = Math.max(18, Math.min(28, Math.round(opts.customCrf)));
    }
    if (typeof opts.maxrateKbps === "number" && Number.isFinite(opts.maxrateKbps) && opts.maxrateKbps >= 800) {
      cleaned.maxrateKbps = Math.max(800, Math.min(12000, Math.round(opts.maxrateKbps)));
    }
    if (opts.enableLocalCache) cleaned.enableLocalCache = true;
    if (opts.muteOutput) cleaned.muteOutput = true;
    return Object.keys(cleaned).length > 0 ? cleaned : undefined;
  }

  function updateExportOptionsV2(
    updater: (prev: AutoEditV2ExportOptionsConfig) => AutoEditV2ExportOptionsConfig
  ) {
    const next = updater(exportOptionsV2Ref.current);
    exportOptionsV2Ref.current = next;
    setExportOptionsV2(next);
    emitV2Config(
      sceneEffectsV2Ref.current,
      typographyV2Ref.current,
      smartEditingV2Ref.current,
      colorGradingV2Ref.current,
      transitionsV2Ref.current,
      next
    );
  }

  function emitV2Config(
    nextSceneEffects: AutoEditV2SceneEffectConfig[],
    nextTypographyRaw: AutoEditV2TypographyConfig,
    nextSmartEditingRaw: AutoEditV2SmartEditingConfig | undefined,
    nextColorGradingRaw: AutoEditV2ColorGradingConfig = colorGradingV2Ref.current,
    nextTransitionsRaw: AutoEditV2TransitionCutConfig[] = transitionsV2Ref.current,
    nextExportOptsRaw: AutoEditV2ExportOptionsConfig = exportOptionsV2Ref.current
  ) {
    const cleanedTypo = cleanTypographyV2(nextTypographyRaw);
    const cleanedSmart = cleanSmartEditingV2(nextSmartEditingRaw);
    const cleanedColor = cleanColorGradingV2(nextColorGradingRaw);
    const cleanedTransitions = cleanTransitionsV2(nextTransitionsRaw);
    const cleanedExport = cleanExportOptionsV2(nextExportOptsRaw);
    const nextV2: AutoEditV2Config = {
      ...(savedV2ConfigRef.current ?? {}),
      sceneEffects: nextSceneEffects,
      typography: cleanedTypo,
      colorGrading: cleanedColor,
      smartEditing: cleanedSmart,
      transitions: cleanedTransitions,
      exportOptions: cleanedExport,
    };
    if (!cleanedTypo) delete nextV2.typography;
    if (!cleanedColor) delete nextV2.colorGrading;
    if (!cleanedSmart) delete nextV2.smartEditing;
    if (!cleanedTransitions) delete nextV2.transitions;
    if (!cleanedExport) delete nextV2.exportOptions;
    if (nextSceneEffects.length === 0) delete nextV2.sceneEffects;
    onV2ConfigChange?.(Object.keys(nextV2).length > 0 ? nextV2 : undefined);
  }

  function updateTransitionCutV2(
    fromScene: number,
    toScene: number,
    updater: (prev: AutoEditV2TransitionCutConfig) => AutoEditV2TransitionCutConfig
  ) {
    const current = transitionsV2Ref.current;
    const idx = current.findIndex(
      (t) =>
        Array.isArray(t.betweenScenes) &&
        t.betweenScenes[0] === fromScene &&
        t.betweenScenes[1] === toScene
    );
    const base: AutoEditV2TransitionCutConfig =
      idx >= 0 ? current[idx] : { betweenScenes: [fromScene, toScene] };
    const nextItem = updater(base);
    const nextList =
      idx >= 0
        ? current.map((it, i) => (i === idx ? nextItem : it))
        : [...current, nextItem];
    const cleaned = cleanTransitionsV2(nextList) ?? [];
    transitionsV2Ref.current = cleaned;
    setTransitionsV2(cleaned);
    emitV2Config(
      sceneEffectsV2Ref.current,
      typographyV2Ref.current,
      smartEditingV2Ref.current,
      colorGradingV2Ref.current,
      cleaned
    );
  }

  function handleResetTransitionsV2() {
    transitionsV2Ref.current = [];
    setTransitionsV2([]);
    setTrInputDrafts({});
    emitV2Config(
      sceneEffectsV2Ref.current,
      typographyV2Ref.current,
      smartEditingV2Ref.current,
      colorGradingV2Ref.current,
      []
    );
  }

  function updateTypographyV2(
    updater: (prev: AutoEditV2TypographyConfig) => AutoEditV2TypographyConfig
  ) {
    const nextRaw = updater(typographyV2Ref.current);
    typographyV2Ref.current = nextRaw;
    setTypographyV2(nextRaw);
    emitV2Config(
      sceneEffectsV2Ref.current,
      nextRaw,
      smartEditingV2Ref.current,
      colorGradingV2Ref.current
    );
  }

  function handleResetTypographyV2() {
    typographyV2Ref.current = {};
    setTypographyV2({});
    setKeywordInputRaw("");
    setManualCuesRaw("");
    emitV2Config(
      sceneEffectsV2Ref.current,
      {},
      smartEditingV2Ref.current,
      colorGradingV2Ref.current
    );
  }

  function updateColorGradingV2(
    updater: (
      prev: AutoEditV2ColorGradingConfig
    ) => AutoEditV2ColorGradingConfig
  ) {
    const nextRaw = updater(colorGradingV2Ref.current);
    colorGradingV2Ref.current = nextRaw;
    setColorGradingV2(nextRaw);
    emitV2Config(
      sceneEffectsV2Ref.current,
      typographyV2Ref.current,
      smartEditingV2Ref.current,
      nextRaw
    );
  }

  function handleResetColorGradingV2() {
    colorGradingV2Ref.current = {};
    setColorGradingV2({});
    setLutFileText(null);
    setLutError(null);
    emitV2Config(
      sceneEffectsV2Ref.current,
      typographyV2Ref.current,
      smartEditingV2Ref.current,
      {}
    );
  }

  async function handlePickLutFile(file: File) {
    try {
      const text = await file.text();
      const validation = validateCubeLutText(text, file.name);
      if (!validation.valid) {
        setLutError(validation.error || "File .cube không hợp lệ.");
        return;
      }
      setLutError(null);
      setLutFileText(text);
      updateColorGradingV2((prev) => ({
        ...prev,
        lut: {
          enabled: true,
          fileName: file.name,
          cubeSize: validation.cubeSize ?? null,
          intensityPct: prev.lut?.intensityPct ?? 80,
          localSessionOnly: true,
        },
      }));
    } catch {
      setLutError("Không thể đọc file .cube từ máy của bạn.");
    }
  }

  function handleGenerateWarmTestLut() {
    const text = generateWarmTestCube(4);
    const validation = validateCubeLutText(text, "warm-test-4x4x4.cube");
    if (!validation.valid) {
      setLutError(validation.error || "Không tạo được LUT mẫu.");
      return;
    }
    setLutError(null);
    setLutFileText(text);
    updateColorGradingV2((prev) => ({
      ...prev,
      lut: {
        enabled: true,
        fileName: "warm-test-4x4x4.cube",
        cubeSize: validation.cubeSize ?? 4,
        intensityPct: prev.lut?.intensityPct ?? 80,
        localSessionOnly: true,
      },
    }));
  }

  function handleSaveCustomColorPreset() {
    const trimmed = customColorPresetNameInput.trim();
    if (!trimmed) return;
    const nextColorWithName: AutoEditV2ColorGradingConfig = {
      ...colorGradingV2Ref.current,
      customPresetName: trimmed,
    };
    const updated = saveCustomColorPresetToStorage({
      name: trimmed,
      basePreset: colorPreset,
      colorV2: nextColorWithName,
    });
    setSavedCustomColorPresets(updated);
    setCustomColorPresetNameInput("");
    updateColorGradingV2(() => nextColorWithName);
  }

  function handleApplyCustomColorPreset(preset: SavedCustomColorPreset) {
    setColorPreset(preset.basePreset);
    updateColorGradingV2(() => ({
      ...preset.colorV2,
      customPresetName: preset.name,
    }));
  }

  function handleDeleteCustomColorPreset(name: string) {
    const updated = deleteCustomColorPresetFromStorage(name);
    setSavedCustomColorPresets(updated);
    if (
      colorGradingV2Ref.current.customPresetName?.trim().toLowerCase() ===
      name.trim().toLowerCase()
    ) {
      updateColorGradingV2((prev) => ({
        ...prev,
        customPresetName: null,
      }));
    }
  }

  function updateSmartEditingV2(
    updater: (
      prev: AutoEditV2SmartEditingConfig | undefined
    ) => AutoEditV2SmartEditingConfig | undefined
  ) {
    const nextRaw = updater(smartEditingV2Ref.current);
    smartEditingV2Ref.current = nextRaw;
    setSmartEditingV2(nextRaw);
    emitV2Config(
      sceneEffectsV2Ref.current,
      typographyV2Ref.current,
      nextRaw,
      colorGradingV2Ref.current
    );
  }

  function getSceneV2(sceneNumber: number): AutoEditV2SceneEffectConfig | undefined {
    return sceneEffectsV2.find((se) => se.sceneNumber === sceneNumber);
  }

  function sceneNeedsSilenceIntervals(se: AutoEditV2SceneEffectConfig): boolean {
    return Boolean(
      se.freezeFrame?.enabled ||
        se.silenceRemoval?.enabled ||
        se.smartJumpCut?.enabled
    );
  }

  function hasActiveSceneEffect(it: AutoEditV2SceneEffectConfig): boolean {
    return Boolean(
      (it.transform?.rotateDeg ?? 0) !== 0 ||
        it.transform?.flipHorizontal ||
        it.transform?.flipVertical ||
        it.punchIn?.enabled ||
        it.smoothZoom?.enabled ||
        it.pan?.enabled ||
        it.tilt?.enabled ||
        it.kenBurns?.enabled ||
        (it.keyframes?.enabled && (it.keyframes?.points?.length ?? 0) > 0) ||
        it.reverse?.enabled ||
        it.boomerang?.enabled ||
        it.freezeFrame?.enabled ||
        it.timeLapse?.enabled ||
        it.speedCurve?.enabled ||
        (it.jCutLeadSec ?? 0) > 0 ||
        (it.lCutTailSec ?? 0) > 0 ||
        it.silenceRemoval?.enabled ||
        it.smartJumpCut?.enabled ||
        it.matchCut?.enabled ||
        hasActiveCameraP23(it) ||
        hasActiveSceneCompositing(it.compositing) ||
        Boolean(it.compositing?.subjectMask?.enabled) ||
        Boolean(it.compositing?.regionalBlur?.enabled) ||
        (it.compositing?.layers?.length ?? 0) > 0
    );
  }

  function updateSceneCompositingV2(
    sceneNumber: number,
    updater: (prev: SceneCompositingV2Config) => SceneCompositingV2Config | undefined
  ) {
    updateSceneV2(sceneNumber, (prev) => {
      const nextComp = updater(prev.compositing ?? {});
      const hasAnyComp = Boolean(
        nextComp &&
          (hasActiveSceneCompositing(nextComp) ||
            nextComp.subjectMask?.enabled ||
            nextComp.regionalBlur?.enabled ||
            (nextComp.layers?.length ?? 0) > 0)
      );
      return {
        ...prev,
        compositing: hasAnyComp ? nextComp : undefined,
      };
    });
  }

  function handleResetCompositingV2() {
    const cleanedScenes = sceneEffectsV2Ref.current
      .map((it) => ({
        ...it,
        compositing: undefined,
      }))
      .filter(hasActiveSceneEffect);
    sceneEffectsV2Ref.current = cleanedScenes;
    setSceneEffectsV2(cleanedScenes);
    emitV2Config(
      cleanedScenes,
      typographyV2Ref.current,
      smartEditingV2Ref.current,
      colorGradingV2Ref.current,
      transitionsV2Ref.current
    );
  }

  function updateSceneV2(
    sceneNumber: number,
    updater: (prev: AutoEditV2SceneEffectConfig) => AutoEditV2SceneEffectConfig
  ) {
    const currentList = sceneEffectsV2Ref.current;
    const idx = currentList.findIndex((se) => se.sceneNumber === sceneNumber);
    const base: AutoEditV2SceneEffectConfig =
      idx >= 0 ? currentList[idx] : { sceneNumber };
    const rawNextItem = updater(base);
    const nextItem: AutoEditV2SceneEffectConfig = sceneNeedsSilenceIntervals(
      rawNextItem
    )
      ? rawNextItem
      : { ...rawNextItem, verifiedSilenceIntervals: undefined };
    const nextList =
      idx >= 0
        ? currentList.map((it, i) => (i === idx ? nextItem : it))
        : [...currentList, nextItem];
    const cleaned = nextList
      .map((it) =>
        sceneNeedsSilenceIntervals(it)
          ? it
          : { ...it, verifiedSilenceIntervals: undefined }
      )
      .filter(hasActiveSceneEffect);
    sceneEffectsV2Ref.current = cleaned;
    setSceneEffectsV2(cleaned);
    emitV2Config(cleaned, typographyV2Ref.current, smartEditingV2Ref.current);
  }

  function handleResetSmartEditingP14() {
    const cleanedScenes = sceneEffectsV2Ref.current
      .map((it) => {
        const stripped: AutoEditV2SceneEffectConfig = {
          ...it,
          jCutLeadSec: undefined,
          lCutTailSec: undefined,
          silenceRemoval: undefined,
          smartJumpCut: undefined,
          matchCut: undefined,
        };
        return sceneNeedsSilenceIntervals(stripped)
          ? stripped
          : { ...stripped, verifiedSilenceIntervals: undefined };
      })
      .filter(hasActiveSceneEffect);
    sceneEffectsV2Ref.current = cleanedScenes;
    setSceneEffectsV2(cleanedScenes);
    smartEditingV2Ref.current = undefined;
    setSmartEditingV2(undefined);
    emitV2Config(cleanedScenes, typographyV2Ref.current, undefined);
  }

  async function handleScanSceneSilence(clip: PipelineSceneInput) {
    if (scanningSilenceMap[clip.sceneNumber]) return;
    setScanningSilenceMap((prev) => ({ ...prev, [clip.sceneNumber]: true }));
    try {
      const intervals = await detectSilenceIntervalsFromMediaUrl(clip.videoUrl);
      updateSceneV2(clip.sceneNumber, (prev) => ({
        ...prev,
        verifiedSilenceIntervals: intervals,
      }));
      setSilenceScannedMap((prev) => ({ ...prev, [clip.sceneNumber]: true }));
    } finally {
      setScanningSilenceMap((prev) => ({ ...prev, [clip.sceneNumber]: false }));
    }
  }

  // Render & Upload state
  const [stitching, setStitching] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [progressText, setProgressText] = useState("");
  const [stageProgress, setStageProgress] = useState<RenderStageProgress | null>(
    null
  );
  const activeJobRef = useRef<ActiveRenderJobHandle | null>(null);
  const [localOutputUrl, setLocalOutputUrl] = useState<string | null>(null);
  const [localOutputBlob, setLocalOutputBlob] = useState<Blob | null>(null);
  const [localOutputTag, setLocalOutputTag] = useState<string>("normal-720p");
  const [uploadingBlob, setUploadingBlob] = useState(false);
  const [deletingFinal, setDeletingFinal] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setOrdered((prev) => {
      const nextSceneMap = new Map(scenes.map((s) => [s.sceneNumber, s]));
      const kept: PipelineSceneInput[] = [];
      const seen = new Set<number>();

      // Preserve existing order in `prev` for all scenes that still exist
      for (const old of prev) {
        const fresh = nextSceneMap.get(old.sceneNumber);
        if (!fresh) continue;
        seen.add(old.sceneNumber);
        kept.push({
          ...old,
          videoUrl: fresh.videoUrl,
          title: fresh.title,
          voiceText: fresh.voiceText ?? old.voiceText,
          speakingMode: fresh.speakingMode ?? old.speakingMode,
        });
      }

      // Append any newly added scenes at the end (hydrating from savedVisualConfig if present)
      const savedMap = new Map(
        (savedVisualConfig?.orderedScenes ?? []).map((sc) => [sc.sceneNumber, sc])
      );
      for (const s of scenes) {
        if (seen.has(s.sceneNumber)) continue;
        const saved = savedMap.get(s.sceneNumber);
        kept.push({
          sceneNumber: s.sceneNumber,
          title: s.title,
          videoUrl: s.videoUrl,
          overlayText: saved?.overlayText ?? s.defaultText ?? "",
          voiceText: s.voiceText || "",
          speakingMode: s.speakingMode,
          trimStartSec: saved?.trimStartSec ?? "",
          trimDurationSec: saved?.trimDurationSec ?? "",
          speed: saved?.speed ?? 1,
          speedProfile: (saved?.speedProfile ?? "normal") as AutoEditSpeedProfile,
          manualTrim: Boolean(saved?.manualTrim),
          intentionalRepeat: Boolean(saved?.intentionalRepeat),
        });
      }

      return kept;
    });
  }, [scenes, savedVisualConfig]);

  useEffect(() => {
    onVisualConfigChange?.({
      orderedScenes: ordered.map((s) => ({
        sceneNumber: s.sceneNumber,
        overlayText: s.overlayText,
        trimStartSec: s.trimStartSec,
        trimDurationSec: s.trimDurationSec,
        speed: s.speed,
        speedProfile: s.speedProfile,
        ...(s.manualTrim ? { manualTrim: true } : {}),
        ...(s.intentionalRepeat ? { intentionalRepeat: true } : {}),
      })),
      textTimingMode,
      enableTextFadeIn,
      textPreset,
      textPosition,
      enableWatermark,
      watermarkText,
      enableBrandLogo,
      enableLookBadge,
      enableAutoCaption,
      transitionMode,
      exportQuality,
      colorPreset,
      enableSplitScreen,
      splitLeftIdx,
      splitRightIdx,
      splitLeftLabel,
      splitRightLabel,
      enablePip,
      pipBadgeText,
    });
  }, [
    ordered,
    textTimingMode,
    enableTextFadeIn,
    textPreset,
    textPosition,
    enableWatermark,
    watermarkText,
    enableBrandLogo,
    enableLookBadge,
    enableAutoCaption,
    transitionMode,
    exportQuality,
    colorPreset,
    enableSplitScreen,
    splitLeftIdx,
    splitRightIdx,
    splitLeftLabel,
    splitRightLabel,
    enablePip,
    pipBadgeText,
    onVisualConfigChange,
  ]);

  function handleApplySmartPresetAll() {
    onApplySmartAudioPreset();
    setTextTimingMode(smartPreset.textTimingMode);
    setTextPreset(smartPreset.textPreset);
    setTextPosition(smartPreset.textPosition);
    setEnableWatermark(smartPreset.enableWatermark);
    setEnableLookBadge(smartPreset.enableLookBadge);
    setEnableAutoCaption(smartPreset.enableAutoCaption);
    setTransitionMode(smartPreset.transitionMode);
    setColorPreset(smartPreset.colorPreset);
    setOrdered((prev) =>
      prev.map((clip) => {
        const isTalking =
          clip.speakingMode === "veo_lip_sync" ||
          briefDeliveryMode === "veo_talking_head";
        return {
          ...clip,
          speed: isTalking ? 1 : smartPreset.recommendedSpeed,
          speedProfile: isTalking
            ? "normal"
            : smartPreset.recommendedSpeedProfile,
        };
      })
    );
  }

  function handleApplyBeatDropCuts() {
    const bm = audioConfig.audioBeatMap;
    if (!bm || ordered.length === 0) return;
    const cuts = bm.recommendedCutsSec;
    setOrdered((prev) =>
      prev.map((clip, idx) => {
        if (idx === 0) {
          return {
            ...clip,
            trimStartSec: "0",
            trimDurationSec: String(Math.min(8, Math.max(2, bm.beatDropSec))),
          };
        }
        const prevCut = cuts[idx - 1] ?? bm.beatDropSec;
        const nextCut = cuts[idx];
        const segDur = nextCut
          ? Math.max(1.5, Math.min(8, Number((nextCut - prevCut).toFixed(1))))
          : 4.0;
        return {
          ...clip,
          trimStartSec: "0",
          trimDurationSec: String(segDur),
        };
      })
    );
  }

  function moveScene(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= ordered.length) return;
    const next = [...ordered];
    [next[index], next[target]] = [next[target], next[index]];
    setOrdered(next);
  }

  function updateClip(index: number, patch: Partial<PipelineSceneInput>) {
    setOrdered((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item))
    );
  }

  const sceneSourceDurations = useMemo(() => {
    const map: Record<number, number> = {};
    for (const clip of ordered) {
      map[clip.sceneNumber] = computeSceneSourceDur(clip);
    }
    return map;
  }, [ordered]);

  const hasVeoLipSyncScene = useMemo(
    () => ordered.some((c) => c.speakingMode === "veo_lip_sync"),
    [ordered]
  );

  const preflight = useMemo(
    () =>
      runRenderPreflight({
        sceneCount: ordered.length,
        exportQuality,
        transitionMode,
        briefDeliveryMode,
        hasVeoLipSyncScene,
        v2: {
          sceneEffects: sceneEffectsV2,
          smartEditing: cleanSmartEditingV2(smartEditingV2),
        },
        sceneSourceDurations,
        device: deviceCap,
      }),
    [
      ordered.length,
      exportQuality,
      transitionMode,
      briefDeliveryMode,
      hasVeoLipSyncScene,
      sceneEffectsV2,
      smartEditingV2,
      sceneSourceDurations,
      deviceCap,
    ]
  );

  const preflightBlockers = useMemo(
    () => preflight.messages.filter((m) => m.severity === "blocker"),
    [preflight.messages]
  );

  function handlePreflightShortenSegment(sceneNumber: number, capSec: number) {
    setOrdered((prev) =>
      prev.map((item) =>
        item.sceneNumber === sceneNumber
          ? { ...item, trimDurationSec: String(capSec) }
          : item
      )
    );
    setError(null);
  }

  function handlePreflightSwitch720p() {
    setExportQuality("720p");
    setError(null);
  }

  function handlePreflightDisableEffect(
    sceneNumber: number,
    effect?: "reverse" | "boomerang"
  ) {
    updateSceneV2(sceneNumber, (prev) => ({
      ...prev,
      reverse: effect === "boomerang" ? prev.reverse : undefined,
      boomerang: effect === "reverse" ? prev.boomerang : undefined,
    }));
    setError(null);
  }

  function renderPreflightBlockerActions(msg: PreflightMessage) {
    if (!msg.choices || msg.choices.length === 0) return null;
    return (
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        {msg.choices.map((choice) => {
          if (
            choice === "shorten_segment" &&
            msg.sceneNumber !== undefined &&
            msg.maxCapSec !== undefined
          ) {
            return (
              <button
                key={choice}
                type="button"
                onClick={() =>
                  handlePreflightShortenSegment(
                    msg.sceneNumber!,
                    msg.maxCapSec!
                  )
                }
                className="rounded-lg border border-amber-300/60 bg-amber-500/25 px-2.5 py-1 text-[11px] font-semibold text-amber-50 hover:bg-amber-500/35"
              >
                Cắt ngắn SC-0{msg.sceneNumber} về {msg.maxCapSec}s
              </button>
            );
          }
          if (choice === "switch_720p" && exportQuality === "1080p") {
            return (
              <button
                key={choice}
                type="button"
                onClick={handlePreflightSwitch720p}
                className="rounded-lg border border-violet-300/60 bg-violet-500/25 px-2.5 py-1 text-[11px] font-semibold text-violet-50 hover:bg-violet-500/35"
              >
                Hạ xuống 720p Nhanh
              </button>
            );
          }
          if (choice === "disable_effect" && msg.sceneNumber !== undefined) {
            const effectLabel =
              msg.effect === "boomerang" ? "Boomerang" : "Reverse";
            return (
              <button
                key={choice}
                type="button"
                onClick={() =>
                  handlePreflightDisableEffect(msg.sceneNumber!, msg.effect)
                }
                className="rounded-lg border border-rose-300/60 bg-rose-500/25 px-2.5 py-1 text-[11px] font-semibold text-rose-50 hover:bg-rose-500/35"
              >
                Tắt {effectLabel} SC-0{msg.sceneNumber}
              </button>
            );
          }
          return null;
        })}
      </div>
    );
  }

  const estimatedSceneDurations = ordered.map((s) => {
    const se = getSceneV2(s.sceneNumber);
    const isVeo =
      s.speakingMode === "veo_lip_sync" ||
      briefDeliveryMode === "veo_talking_head";
    let dur = computeSceneBaseOutDur(s, se, isVeo, exportQuality);
    if (!se?.kenBurns?.enabled && se?.freezeFrame?.enabled) {
      const rawHold = Number(se.freezeFrame.holdSec);
      const clampedHold = Number.isFinite(rawHold)
        ? Math.max(0.3, Math.min(3.0, rawHold))
        : 1.0;
      let freezeAllowed = true;
      if (isVeo) {
        const atSec = Number.isFinite(Number(se.freezeFrame.atSec))
          ? Number(se.freezeFrame.atSec)
          : dur;
        const isAtEnd = atSec >= dur - 0.15;
        const trimStart = Number.isFinite(Number(s.trimStartSec)) && Number(s.trimStartSec) > 0
          ? Number(s.trimStartSec)
          : 0;
        const srcDur = computeSceneSourceDur(s);
        const postTrimSilence = remapSilenceIntervalsAfterTrim(
          se.verifiedSilenceIntervals ?? [],
          { trimStartSec: trimStart, effectiveRawDurSec: srcDur, speedFactor: 1 }
        );
        const inVerifiedSilence = postTrimSilence.some(
          (iv) => atSec >= iv.startSec + 0.05 && atSec <= iv.endSec - 0.05
        );
        freezeAllowed = isAtEnd || inVerifiedSilence;
      }
      if (freezeAllowed) {
        dur += clampedHold;
      }
    }
    return dur;
  });
  const perCutTransitionsPlan = resolvePerCutTransitionsPlan({
    sceneNumbers: ordered.map((s) => s.sceneNumber),
    sceneDurations: estimatedSceneDurations,
    transitionMode: preflight.effectiveTransition,
    transitionsV2,
  });
  const totalTransitionOverlapSec =
    preflight.effectiveTransition !== "cut" && ordered.length >= 2
      ? perCutTransitionsPlan.cuts.reduce((acc, c) => acc + c.videoOverlapSec, 0)
      : 0;
  const estimatedVideoDurationSec =
    ordered.length === 0
      ? 0
      : Math.max(
          0.4,
          estimatedSceneDurations.reduce((sum, d) => sum + d, 0) -
            totalTransitionOverlapSec
        );
  const estimatedInsertAddedSec = (smartEditingV2?.insertShots ?? [])
    .filter((ins) => ins.enabled && Boolean(ins.sourceUrl?.trim()))
    .slice(0, 3)
    .reduce(
      (acc, ins) => acc + Math.max(0.5, Math.min(5.0, Number(ins.durationSec) || 1.5)),
      0
    );
  const preLoopEstimatedSec = estimatedVideoDurationSec + estimatedInsertAddedSec;
  const estimatedLoopCount =
    smartEditingV2?.loopEnding?.enabled && (smartEditingV2.loopEnding.loopCount ?? 0) >= 2
      ? smartEditingV2.loopEnding.loopCount
      : 1;
  const estimatedLoopSeamSec =
    estimatedLoopCount > 1
      ? Math.max(0, Math.min(0.5, Number(smartEditingV2?.loopEnding?.seamCrossfadeSec) || 0))
      : 0;
  const finalEstimatedVideoDurationSec =
    estimatedLoopCount > 1
      ? preLoopEstimatedSec * estimatedLoopCount -
        (estimatedLoopCount - 1) * estimatedLoopSeamSec
      : preLoopEstimatedSec;

  function buildEffectiveRenderParams(overrides?: {
    exportQuality?: "720p" | "1080p";
    exportOptionsOverride?: Partial<AutoEditV2ExportOptionsConfig>;
    onProgress?: (msg: string) => void;
    onStageProgress?: (progress: RenderStageProgress) => void;
  }) {
    const curSceneEffects = sceneEffectsV2Ref.current;
    const curTypo = typographyV2Ref.current;
    const curColor = colorGradingV2Ref.current;
    const curSmart = smartEditingV2Ref.current;
    const curTransitions = transitionsV2Ref.current;
    const curExportBase = exportOptionsV2Ref.current;
    const curSavedV2 = savedV2ConfigRef.current;

    const mergedExportRaw: AutoEditV2ExportOptionsConfig = {
      ...curExportBase,
      ...(overrides?.exportOptionsOverride ?? {}),
    };
    const cleanedTypo = cleanTypographyV2(curTypo);
    const cleanedColor = cleanColorGradingV2(curColor);
    const cleanedSmart = cleanSmartEditingV2(curSmart);
    const cleanedTransitions = cleanTransitionsV2(curTransitions);
    const cleanedExportBase = cleanExportOptionsV2(mergedExportRaw);
    const effectiveExportOpts: AutoEditV2ExportOptionsConfig | undefined =
      mergedExportRaw.proxyPreview
        ? { ...(cleanedExportBase ?? {}), proxyPreview: true }
        : cleanedExportBase;

    const hasActiveTypo = Boolean(cleanedTypo);
    const hasActiveColor = Boolean(cleanedColor);
    const hasActiveSmart = Boolean(cleanedSmart);
    const hasActiveTransitions = Boolean(
      cleanedTransitions && cleanedTransitions.length > 0
    );
    const hasActiveExport = Boolean(effectiveExportOpts);

    let effectiveV2: AutoEditV2Config | undefined;
    if (
      curSceneEffects.length > 0 ||
      hasActiveTypo ||
      hasActiveColor ||
      hasActiveSmart ||
      hasActiveTransitions ||
      hasActiveExport
    ) {
      effectiveV2 = {
        ...(curSavedV2 ?? {}),
        sceneEffects: curSceneEffects,
        ...(hasActiveTypo ? { typography: cleanedTypo } : { typography: undefined }),
        ...(hasActiveColor ? { colorGrading: cleanedColor } : { colorGrading: undefined }),
        ...(hasActiveSmart ? { smartEditing: cleanedSmart } : { smartEditing: undefined }),
        ...(hasActiveTransitions
          ? { transitions: cleanedTransitions }
          : { transitions: undefined }),
        ...(hasActiveExport
          ? { exportOptions: effectiveExportOpts }
          : { exportOptions: undefined }),
      };
    } else if (curSavedV2) {
      effectiveV2 = {
        ...curSavedV2,
        sceneEffects: curSceneEffects,
        typography: undefined,
        colorGrading: undefined,
        smartEditing: undefined,
        transitions: undefined,
        exportOptions: undefined,
      };
    }

    return {
      scenes: ordered.map((sc) => ({ ...sc })),
      exportQuality: overrides?.exportQuality ?? exportQuality,
      briefDeliveryMode,
      transitionMode,
      textTimingMode,
      enableTextFadeIn,
      textPreset,
      textPosition,
      enableWatermark,
      watermarkText,
      enableBrandLogo,
      enableLookBadge,
      enableAutoCaption,
      colorPreset,
      splitScreen: enableSplitScreen
        ? {
            enabled: true,
            leftIdx: splitLeftIdx,
            rightIdx: splitRightIdx,
            leftLabel: splitLeftLabel,
            rightLabel: splitRightLabel,
          }
        : undefined,
      pipCard: enablePip
        ? {
            enabled: true,
            imageUrl: productThumbnailUrl,
            badgeText: pipBadgeText,
          }
        : undefined,
      audioConfig,
      v2Config: effectiveV2,
      lutFileText: curColor.lut?.enabled ? lutFileText : null,
      productInfo,
      ...(overrides?.onProgress ? { onProgress: overrides.onProgress } : {}),
      ...(overrides?.onStageProgress
        ? { onStageProgress: overrides.onStageProgress }
        : {}),
    };
  }

  async function handleExport() {
    if (ordered.length === 0 || stitching) return;
    if (!preflight.canProceed) {
      const firstBlocker = preflightBlockers[0];
      setError(
        firstBlocker?.message ??
          "Không thể xuất MP4: có cảnh vượt giới hạn an toàn Preflight. Hãy chọn cách xử lý trong bảng Preflight bên dưới."
      );
      return;
    }
    for (const clip of ordered) {
      const se = getSceneV2(clip.sceneNumber);
      if (se?.kenBurns?.enabled) {
        if (!se.kenBurns.imageUrl?.trim() || kbImageErrors[clip.sceneNumber]) {
          setError(
            `Cảnh SC-0${clip.sceneNumber} (Ken Burns): Thiếu ảnh nguồn hoặc không tải được ảnh! Hãy chọn ảnh khác trước khi xuất MP4.`
          );
          return;
        }
      }
    }
    setError(null);
    setStitching(true);
    setCancelling(false);
    setStageProgress(null);
    setProgressText("Đang khởi tạo Agent 06B (FFmpeg.wasm)...");
    try {
      await onBeforeExport?.();
      const job = startAutoEditMp4Job(
        buildEffectiveRenderParams({
          onProgress: setProgressText,
          onStageProgress: setStageProgress,
        })
      );
      activeJobRef.current = job;
      const blob = await job.promise;

      if (localOutputUrl) URL.revokeObjectURL(localOutputUrl);
      const objectUrl = URL.createObjectURL(blob);
      setLocalOutputBlob(blob);
      setLocalOutputTag(`normal-${exportQuality}`);
      setLocalOutputUrl(objectUrl);

      if (autoSaveToCloudAfterExport) {
        setProgressText("Đã xuất MP4 xong! Đang tự động lưu lên Cloud R2...");
        await uploadRenderedBlobToCloud(blob);
        setProgressText("Hoàn tất! Video 9:16 đã xuất & tự động lưu lên Cloud R2.");
      } else {
        setProgressText("Hoàn tất! Video 9:16 sẵn sàng tải xuống hoặc lưu R2.");
      }
    } catch (e) {
      if (e instanceof FFmpegJobCancelledError) {
        setProgressText("Đã hủy render. Bạn có thể chỉnh lại và bấm Xuất MP4.");
        setError(null);
      } else {
        setError(
          e instanceof Error
            ? e.message
            : "Ghép video bằng FFmpeg.wasm thất bại. Hãy thử lại."
        );
      }
    } finally {
      activeJobRef.current = null;
      setStitching(false);
      setCancelling(false);
    }
  }

  async function handleCancelExport() {
    if (!activeJobRef.current || cancelling) return;
    setCancelling(true);
    setProgressText("Đang hủy tác vụ & làm sạch worker FFmpeg.wasm...");
    await activeJobRef.current.cancel();
  }

  async function uploadRenderedBlobToCloud(blob: Blob) {
    setUploadingBlob(true);
    setError(null);
    try {
      const file = new File([blob], `final-tiktok-${briefId}.mp4`, {
        type: "video/mp4",
      });
      const url = await uploadFileToServer(file, "final");
      const res = await fetch("/api/producer/final", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ briefId, finalMp4Url: url }),
      });
      if (!res.ok) throw new Error("Lưu đường dẫn MP4 vào Neon thất bại.");
      onFinalSaved(url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lưu cloud thất bại.");
    } finally {
      setUploadingBlob(false);
    }
  }

  async function handleSaveToCloud() {
    if (!localOutputBlob) return;
    await uploadRenderedBlobToCloud(localOutputBlob);
  }

  const lastHandledAutoExportRef = useRef<number>(0);
  useEffect(() => {
    if (
      autoExportTrigger > 0 &&
      autoExportTrigger !== lastHandledAutoExportRef.current
    ) {
      lastHandledAutoExportRef.current = autoExportTrigger;
      const timer = setTimeout(() => {
        void handleExport();
      }, 220);
      return () => clearTimeout(timer);
    }
  }, [autoExportTrigger]);

  async function handleDeleteSavedFinal() {
    setDeletingFinal(true);
    setError(null);
    try {
      const res = await fetch("/api/producer/final", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ briefId }),
      });
      if (!res.ok) throw new Error("Xóa MP4 thất bại.");
      onFinalSaved(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi xóa video.");
    } finally {
      setDeletingFinal(false);
    }
  }

  const previewUrl = localOutputUrl || savedFinalMp4Url;

  if (ordered.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-white/15 bg-black/20 p-6 text-center text-xs text-purple-200/70">
        Chưa có clip phân cảnh nào ở Bước 4. Hãy tải clip MP4 từ Google Flow/Veo 3 lên trước để Agent 06B bắt đầu dựng video.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="rounded-md bg-violet-500/25 px-2 py-0.5 text-[10px] font-bold text-violet-200 border border-violet-400/30">
            AGENT 06B · 0 TOKEN
          </span>
          <span className="text-xs font-bold text-white">
            Agent 06B · Đạo diễn Dựng Hình, Chữ 2 Lớp, Màu Sắc &amp; Xuất MP4
          </span>
        </div>
        {audioConfig.audioBeatMap && (
          <button
            type="button"
            onClick={handleApplyBeatDropCuts}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-400/40 bg-rose-500/20 px-3 py-1.5 text-xs font-semibold text-rose-100 hover:bg-rose-500/30"
          >
            <Scissors className="h-3.5 w-3.5" />
            <span>
              Khớp Mốc Cắt theo Beat-Drop ({audioConfig.audioBeatMap.beatDropSec}s)
            </span>
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-400/30 bg-rose-500/15 p-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* 1-Click Smart Preset Banner (Skill 06 v3 syncing both 06A & 06B) */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-violet-400/30 bg-violet-500/15 px-4 py-3 text-xs">
        <div className="space-y-0.5">
          <div className="flex items-center gap-1.5 font-bold text-violet-100">
            <Sparkles className="h-3.5 w-3.5 text-amber-300" />
            <span>Smart Preset (Skill 06 v3): {smartPreset.label}</span>
          </div>
          <p className="text-[11px] text-purple-200/80">{smartPreset.reason}</p>
        </div>
        <button
          type="button"
          onClick={handleApplySmartPresetAll}
          className="rounded-xl bg-violet-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs hover:bg-violet-500"
        >
          Áp dụng Smart Preset (06A + 06B)
        </button>
      </div>

      <div className="grid gap-5 lg:grid-cols-5">
        {/* Left 3 cols: Visual Controls + Timeline */}
        <div className="space-y-4 lg:col-span-3">
          {/* Text Timing + 2 Layers + Auto-Caption + Transition */}
          <div className="studio-dark-subcard space-y-3 p-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-bold text-white">
                <Type className="h-4 w-4 text-violet-400" />
                Text Timing (3.5s) · Lớp 2 Watermark/Look · Auto-Caption
              </span>
              <select
                value={transitionMode}
                onChange={(e) =>
                  setTransitionMode(e.target.value as AutoEditTransitionMode)
                }
                className="rounded-lg border border-white/15 bg-[#1b1633] px-2.5 py-1 text-xs text-purple-100"
              >
                <optgroup label="Cơ bản">
                  <option value="cut">Chuyển cảnh: Cut thẳng (Chuẩn Talking-Head)</option>
                  <option value="warm_flash">Chuyển cảnh: Flash Vàng Cam (Warm Leak)</option>
                  <option value="flash_white">Chuyển cảnh: Flash Trắng (Biến hình)</option>
                  <option value="dissolve">Chuyển cảnh: Dissolve mượt (0.35s)</option>
                  <option value="slide_left">Chuyển cảnh: Slide ngang mượt</option>
                  <option value="zoom_in">Chuyển cảnh: Zoom-in cận cảnh</option>
                </optgroup>
                <optgroup label="TR01 — Slide dọc">
                  <option value="slide_up">Chuyển cảnh: Slide dọc lên (TR01)</option>
                  <option value="slide_down">Chuyển cảnh: Slide dọc xuống (TR01)</option>
                </optgroup>
                <optgroup label="TR02 — Wipe ngang / dọc">
                  <option value="wipe_left">Chuyển cảnh: Wipe sang trái (TR02)</option>
                  <option value="wipe_right">Chuyển cảnh: Wipe sang phải (TR02)</option>
                  <option value="wipe_up">Chuyển cảnh: Wipe dọc lên (TR02)</option>
                  <option value="wipe_down">Chuyển cảnh: Wipe dọc xuống (TR02)</option>
                </optgroup>
                <optgroup label="TR03 — Diagonal Wipe">
                  <option value="diag_tl">Chuyển cảnh: Diagonal Wipe Trên-Trái (TR03)</option>
                  <option value="diag_tr">Chuyển cảnh: Diagonal Wipe Trên-Phải (TR03)</option>
                  <option value="diag_bl">Chuyển cảnh: Diagonal Wipe Dưới-Trái (TR03)</option>
                  <option value="diag_br">Chuyển cảnh: Diagonal Wipe Dưới-Phải (TR03)</option>
                  {P23_TRANSITION_DEFS.map((tr) => (
                    <option key={tr.id} value={tr.id}>
                      Chuyển cảnh: {tr.label} ({tr.code})
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>

            {/* V2 TR08/TR09: Per-cut xfade duration & audio crossfade (collapsible, OFF by default) */}
            {ordered.length >= 2 && (
              <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
                <button
                  type="button"
                  onClick={() => setShowTransitionsV2((v) => !v)}
                  className="flex w-full items-center justify-between gap-2 text-left"
                >
                  <span className="inline-flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-purple-100">
                    <Sparkles className="h-3.5 w-3.5 text-cyan-300" />
                    Chuyển cảnh từng điểm nối V2 (TR08 · TR09)
                    {transitionsV2.length > 0 && (
                      <span className="rounded-full border border-cyan-400/40 bg-cyan-500/20 px-2 py-0.5 text-[10px] font-bold text-cyan-200">
                        Đang chỉnh {transitionsV2.length} điểm nối
                      </span>
                    )}
                  </span>
                  {showTransitionsV2 ? (
                    <ChevronUp className="h-3.5 w-3.5 text-purple-300" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5 text-purple-300" />
                  )}
                </button>

                {showTransitionsV2 && (
                  <div className="mt-2.5 space-y-2.5 border-t border-white/10 pt-2.5">
                    {transitionMode === "cut" ||
                    hasVeoLipSyncScene ||
                    (exportQuality === "1080p" && ordered.length >= 5) ||
                    preflight.effectiveTransition === "cut" ? (
                      <div className="rounded-lg border border-amber-400/30 bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-100">
                        {hasVeoLipSyncScene
                          ? "Khóa Cut trên cảnh thoại Veo — dự án có cảnh veo_lip_sync nên FFmpeg tự động khóa về Cut thẳng để giữ khớp môi 100%. TR08/TR09 không áp dụng."
                          : exportQuality === "1080p" && ordered.length >= 5
                            ? "Guard 1080p ≥ 5 cảnh → Cut — tự động chuyển về Cut thẳng để tránh tràn RAM WASM ở 1080p. Hãy hạ xuống 720p nếu muốn chỉnh TR08/TR09."
                            : "Đang chọn Cut thẳng — chọn hiệu ứng chuyển cảnh xfade (Dissolve, Warm Flash, Slide, Wipe...) ở menu trên để chỉnh TR08/TR09."}
                      </div>
                    ) : (
                      <>
                        <div className="space-y-2">
                          {ordered.slice(1).map((nextClip, cutIdx) => {
                            const prevClip = ordered[cutIdx];
                            const fromSc = prevClip.sceneNumber;
                            const toSc = nextClip.sceneNumber;
                            const defaultDur =
                              transitionMode === "warm_flash" ? 0.3 : 0.35;
                            const custom = transitionsV2.find(
                              (t) =>
                                Array.isArray(t.betweenScenes) &&
                                t.betweenScenes[0] === fromSc &&
                                t.betweenScenes[1] === toSc
                            );
                            const resolvedCut = perCutTransitionsPlan.cuts[cutIdx];
                            const durVal = custom?.durationSec ?? defaultDur;
                            const audioEnabled =
                              custom?.audioCrossfadeEnabled !== false;
                            const audioFadeVal = custom?.audioFadeSec ?? durVal;
                            const audioCurve: TransitionAudioCurve =
                              custom?.audioCurve ?? "tri";
                            const effectiveOverlap =
                              resolvedCut?.videoOverlapSec ?? durVal;
                            const audioExceedsVideo =
                              audioEnabled &&
                              audioFadeVal > effectiveOverlap + 0.001;

                            return (
                              <div
                                key={`${fromSc}-${toSc}`}
                                className="rounded-lg border border-white/10 bg-[#15112a]/80 p-2.5 space-y-2"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="font-bold text-purple-100 text-[11px]">
                                    SC-0{fromSc} → SC-0{toSc}
                                    {resolvedCut && (
                                      <span className="ml-1.5 font-normal text-purple-300/75">
                                        (@{resolvedCut.videoOffsetSec.toFixed(2)}s)
                                      </span>
                                    )}
                                  </span>

                                  {/* TR08: Video overlap duration */}
                                  <label className="inline-flex items-center gap-1.5 text-[11px] text-purple-200/90">
                                    <span>TR08 Chuyển hình (s):</span>
                                    {(() => {
                                      const tr08Key = `tr08_${fromSc}_${toSc}`;
                                      const commitTr08 = (rawStr: string | undefined) => {
                                        if (rawStr !== undefined) {
                                          const parsed = Number(
                                            rawStr.trim().replace(",", ".")
                                          );
                                          if (Number.isFinite(parsed)) {
                                            const clamped = Math.max(
                                              TR08_MIN_DURATION_SEC,
                                              Math.min(
                                                TR08_MAX_DURATION_SEC,
                                                Number(parsed.toFixed(2))
                                              )
                                            );
                                            updateTransitionCutV2(
                                              fromSc,
                                              toSc,
                                              (prev) => ({
                                                ...prev,
                                                durationSec: clamped,
                                              })
                                            );
                                          }
                                        }
                                        setTrInputDrafts((prev) => {
                                          if (!(tr08Key in prev)) return prev;
                                          const next = { ...prev };
                                          delete next[tr08Key];
                                          return next;
                                        });
                                      };
                                      return (
                                        <input
                                          type="text"
                                          inputMode="decimal"
                                          value={
                                            trInputDrafts[tr08Key] ??
                                            durVal.toFixed(2)
                                          }
                                          onChange={(e) => {
                                            const raw = e.target.value;
                                            setTrInputDrafts((prev) => ({
                                              ...prev,
                                              [tr08Key]: raw,
                                            }));
                                            const normalized = raw
                                              .trim()
                                              .replace(",", ".");
                                            if (
                                              normalized !== "" &&
                                              !normalized.endsWith(".")
                                            ) {
                                              const parsed = Number(normalized);
                                              if (
                                                Number.isFinite(parsed) &&
                                                parsed >= TR08_MIN_DURATION_SEC &&
                                                parsed <= TR08_MAX_DURATION_SEC
                                              ) {
                                                updateTransitionCutV2(
                                                  fromSc,
                                                  toSc,
                                                  (prev) => ({
                                                    ...prev,
                                                    durationSec: Number(
                                                      parsed.toFixed(2)
                                                    ),
                                                  })
                                                );
                                              }
                                            }
                                          }}
                                          onBlur={() =>
                                            commitTr08(trInputDrafts[tr08Key])
                                          }
                                          onKeyDown={(e) => {
                                            if (e.key === "Enter") {
                                              e.preventDefault();
                                              commitTr08(
                                                trInputDrafts[tr08Key] ??
                                                  e.currentTarget.value
                                              );
                                              e.currentTarget.blur();
                                            }
                                          }}
                                          className="w-16 rounded border border-white/15 bg-[#1b1633] px-1.5 py-0.5 text-center text-[11px] font-semibold text-white"
                                        />
                                      );
                                    })()}
                                  </label>
                                </div>

                                {/* TR09: Audio Crossfade */}
                                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                                  <span className="text-purple-200/80">
                                    TR09 Audio Crossfade:
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateTransitionCutV2(
                                        fromSc,
                                        toSc,
                                        (prev) => ({
                                          ...prev,
                                          audioCrossfadeEnabled: !audioEnabled,
                                        })
                                      )
                                    }
                                    className={`rounded-md border px-2 py-0.5 text-[10px] font-bold transition-colors ${
                                      audioEnabled
                                        ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-200"
                                        : "border-white/15 bg-white/5 text-purple-300/70"
                                    }`}
                                  >
                                    {audioEnabled ? "Bật" : "Tắt"}
                                  </button>

                                  {audioEnabled && (
                                    <>
                                      <label className="inline-flex items-center gap-1 text-purple-200/85">
                                        <span>Fade (s):</span>
                                        {(() => {
                                          const tr09Key = `tr09_${fromSc}_${toSc}`;
                                          const commitTr09 = (
                                            rawStr: string | undefined
                                          ) => {
                                            if (rawStr !== undefined) {
                                              const parsed = Number(
                                                rawStr.trim().replace(",", ".")
                                              );
                                              if (Number.isFinite(parsed)) {
                                                const clamped = Math.max(
                                                  TR09_MIN_AUDIO_FADE_SEC,
                                                  Math.min(
                                                    TR08_MAX_DURATION_SEC,
                                                    Number(parsed.toFixed(2))
                                                  )
                                                );
                                                updateTransitionCutV2(
                                                  fromSc,
                                                  toSc,
                                                  (prev) => ({
                                                    ...prev,
                                                    audioCrossfadeEnabled: true,
                                                    audioFadeSec: clamped,
                                                  })
                                                );
                                              }
                                            }
                                            setTrInputDrafts((prev) => {
                                              if (!(tr09Key in prev)) return prev;
                                              const next = { ...prev };
                                              delete next[tr09Key];
                                              return next;
                                            });
                                          };
                                          return (
                                            <input
                                              type="text"
                                              inputMode="decimal"
                                              value={
                                                trInputDrafts[tr09Key] ??
                                                audioFadeVal.toFixed(2)
                                              }
                                              onChange={(e) => {
                                                const raw = e.target.value;
                                                setTrInputDrafts((prev) => ({
                                                  ...prev,
                                                  [tr09Key]: raw,
                                                }));
                                                const normalized = raw
                                                  .trim()
                                                  .replace(",", ".");
                                                if (
                                                  normalized !== "" &&
                                                  !normalized.endsWith(".")
                                                ) {
                                                  const parsed =
                                                    Number(normalized);
                                                  if (
                                                    Number.isFinite(parsed) &&
                                                    parsed >=
                                                      TR09_MIN_AUDIO_FADE_SEC &&
                                                    parsed <=
                                                      TR08_MAX_DURATION_SEC
                                                  ) {
                                                    updateTransitionCutV2(
                                                      fromSc,
                                                      toSc,
                                                      (prev) => ({
                                                        ...prev,
                                                        audioCrossfadeEnabled: true,
                                                        audioFadeSec: Number(
                                                          parsed.toFixed(2)
                                                        ),
                                                      })
                                                    );
                                                  }
                                                }
                                              }}
                                              onBlur={() =>
                                                commitTr09(
                                                  trInputDrafts[tr09Key]
                                                )
                                              }
                                              onKeyDown={(e) => {
                                                if (e.key === "Enter") {
                                                  e.preventDefault();
                                                  commitTr09(
                                                    trInputDrafts[tr09Key] ??
                                                      e.currentTarget.value
                                                  );
                                                  e.currentTarget.blur();
                                                }
                                              }}
                                              className="w-16 rounded border border-white/15 bg-[#1b1633] px-1.5 py-0.5 text-center text-[11px] font-semibold text-white"
                                            />
                                          );
                                        })()}
                                      </label>

                                      <div className="flex flex-wrap items-center gap-1">
                                        {TRANSITION_AUDIO_CURVE_OPTIONS.map(
                                          (opt) => (
                                            <button
                                              key={opt.id}
                                              type="button"
                                              onClick={() =>
                                                updateTransitionCutV2(
                                                  fromSc,
                                                  toSc,
                                                  (prev) => ({
                                                    ...prev,
                                                    audioCrossfadeEnabled: true,
                                                    audioCurve: opt.id,
                                                  })
                                                )
                                              }
                                              className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                                                audioCurve === opt.id
                                                  ? "border-violet-400 bg-violet-600/35 text-white"
                                                  : "border-white/15 bg-white/5 text-purple-200/75 hover:bg-white/10"
                                              }`}
                                            >
                                              {opt.label}
                                            </button>
                                          )
                                        )}
                                      </div>
                                    </>
                                  )}
                                </div>

                                {audioExceedsVideo && (
                                  <p className="text-[10px] text-amber-300">
                                    Sẽ tự giới hạn bằng khoảng chồng hình (
                                    {effectiveOverlap.toFixed(2)}s)
                                  </p>
                                )}
                              </div>
                            );
                          })}
                        </div>

                        {/* Live summary of computed cut offsets & total overlap */}
                        <div className="rounded-lg border border-cyan-400/20 bg-cyan-500/5 px-2.5 py-2 text-[10px] text-cyan-100/90 space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-cyan-200">
                              Tổng khoảng chồng: -{totalTransitionOverlapSec.toFixed(2)}s
                              {" · "}
                              Dự kiến: {perCutTransitionsPlan.totalDurationSec.toFixed(2)}s
                            </span>
                            <button
                              type="button"
                              onClick={handleResetTransitionsV2}
                              disabled={transitionsV2.length === 0}
                              className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] font-semibold text-purple-200 hover:bg-white/10 disabled:opacity-40"
                            >
                              <RotateCcw className="h-3 w-3" />
                              Đặt lại TR08/TR09
                            </button>
                          </div>
                          {perCutTransitionsPlan.cuts.length > 0 && (
                            <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-purple-200/80">
                              {perCutTransitionsPlan.cuts.map((c) => (
                                <span key={c.cutIndex}>
                                  SC-0{c.betweenScenes[0]}→SC-0{c.betweenScenes[1]}: @
                                  {c.videoOffsetSec.toFixed(2)}s (chồng{" "}
                                  {c.videoOverlapSec.toFixed(2)}s · audio{" "}
                                  {c.audioCrossfadeEnabled
                                    ? `${c.effectiveAudioFadeSec.toFixed(2)}s ${c.audioCurve}`
                                    : "Tắt"}
                                  )
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Text Timing selector */}
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "hook_3_5s", label: "Text Hook: Hiện 3.5s đầu (Sạch khung)" },
                  { id: "full_scene", label: "Hiện cả cảnh" },
                  { id: "hidden", label: "Ẩn Text Hook" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTextTimingMode(opt.id)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    textTimingMode === opt.id
                      ? "border-violet-400 bg-violet-600/35 text-white"
                      : "border-white/15 bg-white/5 text-purple-200/80 hover:bg-white/10"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
              {textTimingMode !== "hidden" && (
                <button
                  type="button"
                  onClick={() => setEnableTextFadeIn((v) => !v)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                    enableTextFadeIn
                      ? "border-cyan-400 bg-cyan-500/20 text-cyan-200"
                      : "border-white/15 bg-white/5 text-purple-200/60"
                  }`}
                >
                  {enableTextFadeIn ? "✓ Fade-in 0.25s" : "Tắt Fade-in"}
                </button>
              )}
            </div>

            {textTimingMode !== "hidden" && (
              <div className="grid gap-2 sm:grid-cols-2">
                <select
                  value={textPreset}
                  onChange={(e) =>
                    setTextPreset(e.target.value as AutoEditTextPreset)
                  }
                  className="rounded-lg border border-white/15 bg-[#1b1633] px-2.5 py-1.5 text-xs text-purple-100"
                >
                  <option value="glass_blur">Style 1: Glass Blur (Nền kính mờ)</option>
                  <option value="fashion_serif">Style 2: Fashion Serif (Tạp chí)</option>
                  <option value="pastel_sticker">Style 3: Pastel Sticker (Kem/Hồng)</option>
                  <option value="bold_pop">Style 4: Bold Pop (Viền tím nổi bật)</option>
                  <option value="tiktok_pill">Style 5: TikTok Pill (Nền tối)</option>
                  <option value="viral_yellow">Style 6: Viral Yellow (Vàng viền đen)</option>
                  <option value="minimal_editorial">Style 7: Minimal Editorial</option>
                </select>

                <select
                  value={enableAutoCaption ? "top" : textPosition}
                  disabled={enableAutoCaption}
                  onChange={(e) =>
                    setTextPosition(e.target.value as AutoEditTextPosition)
                  }
                  className="rounded-lg border border-white/15 bg-[#1b1633] px-2.5 py-1.5 text-xs text-purple-100 disabled:opacity-60"
                >
                  <option value="top">
                    {enableAutoCaption
                      ? "Vị trí Hook: Khóa Trên (An toàn 8.5% · Tránh Caption)"
                      : "Vị trí chữ: Trên (An toàn 8.5%)"}
                  </option>
                  <option value="center">Vị trí chữ: Giữa</option>
                  <option value="bottom">Vị trí chữ: Dưới (An toàn 70%)</option>
                </select>
              </div>
            )}

            {/* Layer 2 toggles: Watermark + Brand Logo Xu + Look Badge + Auto-Caption */}
            <div className="grid gap-2 border-t border-white/10 pt-2.5 sm:grid-cols-4">
              <button
                type="button"
                onClick={() => setEnableWatermark((v) => !v)}
                className={`rounded-lg border px-2.5 py-1.5 text-left text-[11px] font-semibold ${
                  enableWatermark
                    ? "border-emerald-400 bg-emerald-500/20 text-emerald-100"
                    : "border-white/15 bg-white/5 text-purple-200/70"
                }`}
              >
                {enableWatermark ? "✓ Watermark Giỏ hàng ↓" : "Tắt Watermark"}
              </button>
              <button
                type="button"
                onClick={() => setEnableBrandLogo((v) => !v)}
                className={`rounded-lg border px-2.5 py-1.5 text-left text-[11px] font-semibold ${
                  enableBrandLogo
                    ? "border-pink-400 bg-pink-500/20 text-pink-100"
                    : "border-white/15 bg-white/5 text-purple-200/70"
                }`}
              >
                {enableBrandLogo ? "✓ Hiện logo Xu" : "Hiện logo Xu (Tắt)"}
              </button>
              <button
                type="button"
                onClick={() => setEnableLookBadge((v) => !v)}
                className={`rounded-lg border px-2.5 py-1.5 text-left text-[11px] font-semibold ${
                  enableLookBadge
                    ? "border-amber-400 bg-amber-500/20 text-amber-100"
                    : "border-white/15 bg-white/5 text-purple-200/70"
                }`}
              >
                {enableLookBadge ? "✓ Nhãn OOTD LOOK 1..N" : "Tắt Nhãn Look"}
              </button>
              <button
                type="button"
                onClick={() => setEnableAutoCaption((v) => !v)}
                className={`rounded-lg border px-2.5 py-1.5 text-left text-[11px] font-semibold ${
                  enableAutoCaption
                    ? "border-cyan-400 bg-cyan-500/20 text-cyan-100"
                    : "border-white/15 bg-white/5 text-purple-200/70"
                }`}
              >
                {enableAutoCaption
                  ? "✓ Auto-Caption 3 nhịp (Đáy)"
                  : "Tắt Auto-Caption"}
              </button>
            </div>

            {enableWatermark && (
              <input
                type="text"
                value={watermarkText}
                onChange={(e) => setWatermarkText(e.target.value)}
                placeholder="Chữ ký trỏ giỏ hàng góc dưới trái (VD: Xu 1m67 Phối Đồ ↓)"
                className="w-full rounded-lg border border-white/15 bg-black/30 px-2.5 py-1 text-[11px] text-purple-50"
              />
            )}

            {/* Compact Typography V2 Panel (TXT02 · TXT09 · TXT16 — default OFF) */}
            {(() => {
              const kwEnabled = Boolean(typographyV2.keywordHighlight?.enabled);
              const kwColor = typographyV2.keywordHighlight?.color ?? "#fde047";
              const fadeOutEnabled = Boolean(typographyV2.fadeOut?.enabled);
              const fadeOutDur =
                typeof typographyV2.fadeOut?.durationSec === "number" &&
                Number.isFinite(typographyV2.fadeOut.durationSec)
                  ? typographyV2.fadeOut.durationSec
                  : 0.25;
              const safeAreaEnabled = Boolean(typographyV2.safeArea?.enabled);
              const showSafeGuide = Boolean(
                typographyV2.safeArea?.showGuideInEditor
              );
              const wordCapEnabled = Boolean(
                typographyV2.wordCaptions?.enabled
              );
              const wordCapMode =
                typographyV2.wordCaptions?.mode ?? "word_by_word";
              const wordCapSteps =
                typographyV2.wordCaptions?.wordsPerStep ?? 2;
              const wordCapColor =
                typographyV2.wordCaptions?.highlightColor ?? "#fde047";
              const parsedManualCueCount =
                typographyV2.wordCaptions?.manualCuesByScene?.[manualCueSceneNumber]
                  ?.length ??
                (!typographyV2.wordCaptions?.manualCuesByScene &&
                manualCueSceneNumber === (ordered[0]?.sceneNumber ?? 1)
                  ? (typographyV2.wordCaptions?.manualCues?.length ?? 0)
                  : 0);

              const animEnabled = Boolean(
                typographyV2.animation?.enabled &&
                  typographyV2.animation.mode !== "none"
              );
              const animMode =
                typographyV2.animation?.mode &&
                typographyV2.animation.mode !== "none"
                  ? typographyV2.animation.mode
                  : "slide_in_out";
              const animDir = typographyV2.animation?.direction ?? "left";
              const animDur = typographyV2.animation?.durationSec ?? 0.3;
              const animScaleFrom = typographyV2.animation?.scaleFrom ?? 0.85;
              const animScaleTo = typographyV2.animation?.scaleTo ?? 1.0;

              const gradEnabled = Boolean(typographyV2.gradient?.enabled);
              const gradFrom = typographyV2.gradient?.fromColor ?? "#fde047";
              const gradTo = typographyV2.gradient?.toColor ?? "#f472b6";
              const gradDir = typographyV2.gradient?.direction ?? "horizontal";

              const styleOvEnabled = Boolean(
                typographyV2.styleOverrides?.enabled
              );
              const ovStrokeColor =
                typographyV2.styleOverrides?.strokeColor ?? "#000000";
              const ovStrokeWidth =
                typographyV2.styleOverrides?.strokeWidth ?? 4;
              const ovShadowBlur =
                typographyV2.styleOverrides?.shadowBlur ?? 8;
              const ovFontScale =
                typographyV2.styleOverrides?.fontScale ?? 1.0;

              const ctaEnabled = Boolean(typographyV2.animatedCta?.enabled);
              const ctaText =
                typographyV2.animatedCta?.text ?? "Chốt ngay giỏ hàng ↓";
              const ctaDur = typographyV2.animatedCta?.durationSec ?? 3.0;
              const ctaBouncePx = typographyV2.animatedCta?.bouncePx ?? 8;

              const cardEnabled = Boolean(typographyV2.productCard?.enabled);
              const cardShowPrice =
                typographyV2.productCard?.showPrice ?? true;
              const cardShowMaterial =
                typographyV2.productCard?.showMaterial ?? true;
              const cardShowDimensions =
                typographyV2.productCard?.showDimensions ?? true;
              const cardShowColors =
                typographyV2.productCard?.showColors ?? true;
              const cardStartSec = typographyV2.productCard?.startSec ?? 0.4;
              const cardDurSec = typographyV2.productCard?.durationSec ?? 3.6;

              const realCardRows: Array<{ label: string; value: string }> = [];
              if (cardShowPrice && productInfo?.priceSegment?.trim()) {
                realCardRows.push({
                  label: "Giá",
                  value: productInfo.priceSegment.trim(),
                });
              }
              if (cardShowMaterial && productInfo?.materialEstimate?.trim()) {
                realCardRows.push({
                  label: "Chất liệu",
                  value: productInfo.materialEstimate.trim(),
                });
              }
              if (cardShowDimensions && productInfo?.exactDimensions?.trim()) {
                realCardRows.push({
                  label: "Kích thước",
                  value: productInfo.exactDimensions.trim(),
                });
              }
              if (
                cardShowColors &&
                Array.isArray(productInfo?.availableColors) &&
                productInfo.availableColors.filter((c) => c.trim()).length > 0
              ) {
                realCardRows.push({
                  label: "Màu",
                  value: productInfo.availableColors
                    .map((c) => c.trim())
                    .filter(Boolean)
                    .join(", "),
                });
              }

              const activeTypoCount =
                (kwEnabled ? 1 : 0) +
                (fadeOutEnabled ? 1 : 0) +
                (safeAreaEnabled ? 1 : 0) +
                (wordCapEnabled ? 1 : 0) +
                (animEnabled ? 1 : 0) +
                (gradEnabled ? 1 : 0) +
                (styleOvEnabled ? 1 : 0) +
                (ctaEnabled ? 1 : 0) +
                (cardEnabled ? 1 : 0);

              const effectiveHookPos: AutoEditTextPosition = enableAutoCaption
                ? "top"
                : textPosition;
              const safeTopPct = TIKTOK_9_16_SAFE_RECT.topPct * 100;
              const safeBottomPct = TIKTOK_9_16_SAFE_RECT.bottomPct * 100;
              const safeLeftPct = TIKTOK_9_16_SAFE_RECT.leftPct * 100;
              const safeRightPct = TIKTOK_9_16_SAFE_RECT.rightPct * 100;
              const safeWidthPct = safeRightPct - safeLeftPct;
              const safeHeightPct = safeBottomPct - safeTopPct;
              const rightRailPct = (1 - TIKTOK_9_16_SAFE_RECT.rightPct) * 100;
              const bottomDangerPct =
                (1 - TIKTOK_9_16_SAFE_RECT.bottomPct) * 100;
              const captionBottomOffsetPct =
                (1 - TIKTOK_9_16_SAFE_RECT.captionBottomPct) * 100;
              const watermarkTopPct =
                TIKTOK_9_16_SAFE_RECT.watermarkTopPct * 100;
              const hookGuideTopPct =
                effectiveHookPos === "top"
                  ? safeTopPct + 2.5
                  : effectiveHookPos === "center"
                    ? 43
                    : 64;

              return (
                <div className="space-y-2 border-t border-white/10 pt-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="text-[11px] font-bold text-purple-100">
                      Chữ &amp; Vùng an toàn V2 (TXT01–16)
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                          activeTypoCount > 0
                            ? "border-violet-400/50 bg-violet-500/20 text-violet-100"
                            : "border-white/15 bg-white/5 text-purple-200/65"
                        }`}
                      >
                        {activeTypoCount > 0
                          ? `Đang bật ${activeTypoCount}/9`
                          : "Mặc định Tắt"}
                      </span>
                      {activeTypoCount > 0 && (
                        <button
                          type="button"
                          onClick={handleResetTypographyV2}
                          className="inline-flex items-center gap-1 rounded-md border border-rose-400/35 bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold text-rose-100 hover:bg-rose-500/25"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>Đặt lại Chữ V2</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* TXT02 — Keyword Highlight */}
                  <div className="space-y-2 rounded-lg border border-white/10 bg-black/20 p-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-purple-100">
                        TXT02 · Highlight từ khóa (Keyword Highlight)
                      </span>
                      <button
                        type="button"
                        aria-pressed={kwEnabled}
                        onClick={() =>
                          updateTypographyV2((prev) => ({
                            ...prev,
                            keywordHighlight: kwEnabled
                              ? {
                                  ...(prev.keywordHighlight ?? {
                                    keywords: [],
                                  }),
                                  enabled: false,
                                }
                              : {
                                  enabled: true,
                                  keywords:
                                    prev.keywordHighlight?.keywords?.length
                                      ? prev.keywordHighlight.keywords
                                      : parseKeywordListInput(keywordInputRaw),
                                  color:
                                    prev.keywordHighlight?.color ?? "#fde047",
                                },
                          }))
                        }
                        className={`rounded-md border px-2.5 py-0.5 text-[10px] font-bold transition-colors ${
                          kwEnabled
                            ? "border-amber-400 bg-amber-500/25 text-amber-100"
                            : "border-white/15 bg-white/5 text-purple-200/70 hover:bg-white/10"
                        }`}
                      >
                        {kwEnabled ? "Bật" : "Tắt"}
                      </button>
                    </div>

                    {kwEnabled && (
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={keywordInputRaw}
                          onChange={(e) => {
                            const raw = e.target.value;
                            setKeywordInputRaw(raw);
                            const parsed = parseKeywordListInput(raw);
                            updateTypographyV2((prev) => ({
                              ...prev,
                              keywordHighlight: {
                                enabled: true,
                                keywords: parsed,
                                color:
                                  prev.keywordHighlight?.color ?? "#fde047",
                              },
                            }));
                          }}
                          placeholder="vd: croptop, kaki hai lớp, đỉnh cao (hoặc dùng *từ*)"
                          className="w-full rounded-lg border border-white/15 bg-black/35 px-2.5 py-1 text-[11px] text-purple-50 placeholder:text-purple-200/45"
                        />
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[10px] text-purple-200/75">
                            Màu nhấn:
                          </span>
                          {TYPO_HIGHLIGHT_COLORS.map((c) => (
                            <button
                              key={c.hex}
                              type="button"
                              aria-pressed={kwColor === c.hex}
                              onClick={() =>
                                updateTypographyV2((prev) => ({
                                  ...prev,
                                  keywordHighlight: {
                                    enabled: true,
                                    keywords:
                                      prev.keywordHighlight?.keywords ??
                                      parseKeywordListInput(keywordInputRaw),
                                    color: c.hex,
                                  },
                                }))
                              }
                              className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                                kwColor === c.hex
                                  ? "border-white/60 bg-white/15 text-white"
                                  : "border-white/15 bg-white/5 text-purple-200/75 hover:bg-white/10"
                              }`}
                            >
                              <span
                                className="inline-block h-2.5 w-2.5 rounded-full border border-black/40"
                                style={{ backgroundColor: c.hex }}
                              />
                              <span>{c.label}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* TXT09 — Text Fade-out */}
                  <div className="space-y-2 rounded-lg border border-white/10 bg-black/20 p-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-purple-100">
                        TXT09 · Text Fade-out (Chữ mờ dần khi ẩn)
                      </span>
                      <button
                        type="button"
                        aria-pressed={fadeOutEnabled}
                        onClick={() =>
                          updateTypographyV2((prev) => ({
                            ...prev,
                            fadeOut: fadeOutEnabled
                              ? {
                                  ...(prev.fadeOut ?? {}),
                                  enabled: false,
                                }
                              : {
                                  enabled: true,
                                  durationSec:
                                    prev.fadeOut?.durationSec ?? 0.25,
                                },
                          }))
                        }
                        className={`rounded-md border px-2.5 py-0.5 text-[10px] font-bold transition-colors ${
                          fadeOutEnabled
                            ? "border-cyan-400 bg-cyan-500/25 text-cyan-100"
                            : "border-white/15 bg-white/5 text-purple-200/70 hover:bg-white/10"
                        }`}
                      >
                        {fadeOutEnabled ? "Bật" : "Tắt"}
                      </button>
                    </div>

                    {fadeOutEnabled && (
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="inline-flex items-center gap-1.5 text-[10px] text-purple-200/80">
                            <span>Thời lượng mờ dần (0.15s – 1.0s):</span>
                            <input
                              type="number"
                              min={0.15}
                              max={1.0}
                              step={0.05}
                              value={fadeOutDur}
                              onChange={(e) => {
                                const val = Number(e.target.value);
                                if (!Number.isFinite(val)) return;
                                const clamped = Math.max(
                                  0.15,
                                  Math.min(1.0, Number(val.toFixed(2)))
                                );
                                updateTypographyV2((prev) => ({
                                  ...prev,
                                  fadeOut: {
                                    enabled: true,
                                    durationSec: clamped,
                                  },
                                }));
                              }}
                              className="w-16 rounded border border-white/15 bg-[#1b1633] px-1.5 py-0.5 text-center text-[11px] font-semibold text-white"
                            />
                            <span>giây</span>
                          </label>
                          <div className="flex items-center gap-1">
                            {[0.2, 0.25, 0.4, 0.6].map((presetSec) => (
                              <button
                                key={presetSec}
                                type="button"
                                onClick={() =>
                                  updateTypographyV2((prev) => ({
                                    ...prev,
                                    fadeOut: {
                                      enabled: true,
                                      durationSec: presetSec,
                                    },
                                  }))
                                }
                                className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                                  Math.abs(fadeOutDur - presetSec) < 0.001
                                    ? "border-cyan-400 bg-cyan-500/25 text-cyan-100"
                                    : "border-white/15 bg-white/5 text-purple-200/75 hover:bg-white/10"
                                }`}
                              >
                                {presetSec}s
                              </button>
                            ))}
                          </div>
                        </div>
                        <p className="text-[10px] text-purple-200/65">
                          Tự động giới hạn theo thời lượng hiển thị thực tế của
                          chữ.
                        </p>
                      </div>
                    )}
                  </div>

                  {/* TXT16 — Safe Area 9:16 (TikTok) */}
                  <div className="space-y-2 rounded-lg border border-white/10 bg-black/20 p-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-purple-100">
                        TXT16 · Safe Area 9:16 (TikTok)
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-[10px] text-purple-200/85">
                          <input
                            type="checkbox"
                            checked={showSafeGuide}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              updateTypographyV2((prev) => ({
                                ...prev,
                                safeArea: {
                                  enabled: Boolean(prev.safeArea?.enabled),
                                  preset:
                                    prev.safeArea?.preset ?? "tiktok_9_16",
                                  showGuideInEditor: checked,
                                },
                              }));
                            }}
                            className="accent-emerald-400"
                          />
                          <span>Hiện khung vùng an toàn trong Editor</span>
                        </label>
                        <button
                          type="button"
                          aria-pressed={safeAreaEnabled}
                          onClick={() =>
                            updateTypographyV2((prev) => ({
                              ...prev,
                              safeArea: safeAreaEnabled
                                ? {
                                    enabled: false,
                                    preset:
                                      prev.safeArea?.preset ?? "tiktok_9_16",
                                    showGuideInEditor: Boolean(
                                      prev.safeArea?.showGuideInEditor
                                    ),
                                  }
                                : {
                                    enabled: true,
                                    preset: "tiktok_9_16",
                                    showGuideInEditor:
                                      prev.safeArea?.showGuideInEditor ?? true,
                                  },
                            }))
                          }
                          className={`rounded-md border px-2.5 py-0.5 text-[10px] font-bold transition-colors ${
                            safeAreaEnabled
                              ? "border-emerald-400 bg-emerald-500/25 text-emerald-100"
                              : "border-white/15 bg-white/5 text-purple-200/70 hover:bg-white/10"
                          }`}
                        >
                          {safeAreaEnabled ? "Bật" : "Tắt"}
                        </button>
                      </div>
                    </div>

                    {(safeAreaEnabled || showSafeGuide) && (
                      <div className="flex flex-wrap items-start gap-3 rounded-lg border border-emerald-400/25 bg-[#120e24] p-2.5">
                        {/* Compact 9:16 Safe-Area Visual Guide Preview Card */}
                        <div
                          aria-label="Khung vùng an toàn TikTok 9:16"
                          className="relative w-[132px] shrink-0 overflow-hidden rounded-lg border border-white/20 bg-gradient-to-b from-[#231d42] via-[#181330] to-[#100d22] shadow-inner"
                          style={{ aspectRatio: "9 / 16" }}
                        >
                          {/* Top status bar danger zone (8.5%) */}
                          <div
                            className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-center bg-rose-500/25 text-[8px] font-semibold text-rose-200/90"
                            style={{ height: `${safeTopPct}%` }}
                          >
                            Status {safeTopPct}%
                          </div>

                          {/* Right TikTok icon rail danger zone (15%) */}
                          <div
                            className="pointer-events-none absolute right-0 flex flex-col items-center justify-center gap-1.5 bg-amber-500/20 text-[7px] font-semibold text-amber-200/90"
                            style={{
                              top: `${safeTopPct}%`,
                              bottom: `${bottomDangerPct}%`,
                              width: `${rightRailPct}%`,
                            }}
                          >
                            <span className="h-2 w-2 rounded-full bg-amber-300/60" />
                            <span className="h-2 w-2 rounded-full bg-amber-300/60" />
                            <span className="h-2 w-2 rounded-full bg-amber-300/60" />
                            <span>{Math.round(rightRailPct)}%</span>
                          </div>

                          {/* Bottom TikTok description / watermark zone (20%) */}
                          <div
                            className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-end bg-rose-500/25 px-1.5 pb-1 text-[7px] font-semibold text-rose-200/90"
                            style={{ height: `${bottomDangerPct}%` }}
                          >
                            Mô tả / UI {Math.round(bottomDangerPct)}%
                          </div>

                          {/* Green dashed Safe Box [left 6%..85%, top 8.5%..80%] */}
                          <div
                            className="pointer-events-none absolute rounded-sm border border-dashed border-emerald-400/90 bg-emerald-400/[0.04]"
                            style={{
                              left: `${safeLeftPct}%`,
                              top: `${safeTopPct}%`,
                              width: `${safeWidthPct}%`,
                              height: `${safeHeightPct}%`,
                            }}
                          />

                          {/* Live Badge: Hook */}
                          {textTimingMode !== "hidden" && (
                            <div
                              className="pointer-events-none absolute flex justify-center px-1"
                              style={{
                                left: `${safeLeftPct}%`,
                                width: `${safeWidthPct}%`,
                                top: `${hookGuideTopPct}%`,
                              }}
                            >
                              <span className="truncate rounded border border-violet-300/70 bg-violet-600/80 px-1.5 py-0.5 text-[8px] font-bold text-white shadow-xs">
                                Hook ({effectiveHookPos})
                              </span>
                            </div>
                          )}

                          {/* Live Badge: Auto-Caption (if ON) */}
                          {enableAutoCaption && (
                            <div
                              className="pointer-events-none absolute flex justify-center px-1"
                              style={{
                                left: `${safeLeftPct}%`,
                                width: `${safeWidthPct}%`,
                                bottom: `${captionBottomOffsetPct}%`,
                              }}
                            >
                              <span className="truncate rounded border border-cyan-300/70 bg-cyan-600/80 px-1.5 py-0.5 text-[8px] font-bold text-white shadow-xs">
                                Auto-Caption
                              </span>
                            </div>
                          )}

                          {/* Live Badge: Watermark (if ON) */}
                          {enableWatermark && (
                            <div
                              className="pointer-events-none absolute"
                              style={{
                                left: `${safeLeftPct}%`,
                                top: `${watermarkTopPct}%`,
                              }}
                            >
                              <span className="inline-block max-w-[92px] truncate rounded border border-emerald-300/70 bg-emerald-600/85 px-1 py-0.5 text-[7px] font-bold text-white">
                                Watermark ↓
                              </span>
                            </div>
                          )}
                        </div>

                        {/* Safe-Area Legend & Live Overlap Verification */}
                        <div className="min-w-[170px] flex-1 space-y-1.5 text-[10px] text-purple-200/85">
                          <div className="font-semibold text-emerald-200">
                            {safeAreaEnabled
                              ? "✓ Đang khóa khung an toàn TikTok 9:16"
                              : "Chỉ xem khung hướng dẫn (chưa khóa khi xuất)"}
                          </div>
                          <ul className="space-y-1 text-purple-200/75">
                            <li>
                              • Khung xanh nét đứt: vùng chữ an toàn (trái{" "}
                              {safeLeftPct}%–{safeRightPct}%, trên{" "}
                              {safeTopPct}%–{safeBottomPct}%).
                            </li>
                            <li>
                              • Tránh thanh trạng thái trên ({safeTopPct}%), dãy
                              icon phải ({Math.round(rightRailPct)}%), và vùng
                              mô tả đáy ({Math.round(bottomDangerPct)}%).
                            </li>
                            <li>
                              • Hiển thị hiện tại:{" "}
                              <span className="text-violet-200 font-semibold">
                                {textTimingMode !== "hidden"
                                  ? `Hook (${effectiveHookPos})`
                                  : "Ẩn Hook"}
                              </span>
                              {enableAutoCaption && (
                                <>
                                  {" · "}
                                  <span className="text-cyan-200 font-semibold">
                                    Auto-Caption (đáy{" "}
                                    {Math.round(
                                      TIKTOK_9_16_SAFE_RECT.captionBottomPct *
                                        100
                                    )}
                                    %)
                                  </span>
                                </>
                              )}
                              {enableWatermark && (
                                <>
                                  {" · "}
                                  <span className="text-emerald-200 font-semibold">
                                    Watermark (
                                    {(
                                      TIKTOK_9_16_SAFE_RECT.watermarkTopPct *
                                      100
                                    ).toFixed(1)}
                                    %)
                                  </span>
                                </>
                              )}
                            </li>
                          </ul>
                          <p className="text-[9.5px] text-purple-200/55">
                            Khung hướng dẫn chỉ hiển thị trong Editor, không bao
                            giờ in vào video MP4.
                          </p>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* TXT01 / TXT03 — Word-by-word & Karaoke Captions */}
                  <div className="space-y-2 rounded-lg border border-white/10 bg-black/20 p-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-[11px] font-semibold text-purple-100">
                          TXT01 / TXT03 · Phụ đề từng từ &amp; Karaoke
                        </span>
                        <span className="ml-2 text-[10px] text-amber-200/80">
                          Ước lượng theo tỷ lệ từ — có thể chỉnh tay
                        </span>
                      </div>
                      <button
                        type="button"
                        aria-pressed={wordCapEnabled}
                        onClick={() =>
                          updateTypographyV2((prev) => ({
                            ...prev,
                            wordCaptions: wordCapEnabled
                              ? {
                                  ...(prev.wordCaptions ?? {
                                    mode: "word_by_word",
                                  }),
                                  enabled: false,
                                }
                              : {
                                  enabled: true,
                                  mode: prev.wordCaptions?.mode ?? "word_by_word",
                                  wordsPerStep:
                                    prev.wordCaptions?.wordsPerStep ?? 2,
                                  highlightColor:
                                    prev.wordCaptions?.highlightColor ??
                                    "#fde047",
                                  manualCuesByScene:
                                    prev.wordCaptions?.manualCuesByScene,
                                  manualCues: prev.wordCaptions?.manualCues,
                                },
                          }))
                        }
                        className={`rounded-md border px-2.5 py-0.5 text-[10px] font-bold transition-colors ${
                          wordCapEnabled
                            ? "border-amber-400 bg-amber-500/25 text-amber-100"
                            : "border-white/15 bg-white/5 text-purple-200/70 hover:bg-white/10"
                        }`}
                      >
                        {wordCapEnabled ? "Bật" : "Tắt"}
                      </button>
                    </div>

                    {wordCapEnabled && (
                      <div className="space-y-2 text-[10px]">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              updateTypographyV2((prev) => ({
                                ...prev,
                                wordCaptions: {
                                  enabled: true,
                                  mode: "word_by_word",
                                  wordsPerStep:
                                    prev.wordCaptions?.wordsPerStep ?? 2,
                                  highlightColor:
                                    prev.wordCaptions?.highlightColor ??
                                    "#fde047",
                                  manualCuesByScene:
                                    prev.wordCaptions?.manualCuesByScene,
                                  manualCues: prev.wordCaptions?.manualCues,
                                },
                              }))
                            }
                            className={`rounded border px-2 py-0.5 font-semibold ${
                              wordCapMode === "word_by_word"
                                ? "border-amber-400 bg-amber-500/25 text-amber-100"
                                : "border-white/15 bg-white/5 text-purple-200/75"
                            }`}
                          >
                            TXT01 · Từng cụm từ
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateTypographyV2((prev) => ({
                                ...prev,
                                wordCaptions: {
                                  enabled: true,
                                  mode: "karaoke",
                                  wordsPerStep:
                                    prev.wordCaptions?.wordsPerStep ?? 2,
                                  highlightColor:
                                    prev.wordCaptions?.highlightColor ??
                                    "#fde047",
                                  manualCuesByScene:
                                    prev.wordCaptions?.manualCuesByScene,
                                  manualCues: prev.wordCaptions?.manualCues,
                                },
                              }))
                            }
                            className={`rounded border px-2 py-0.5 font-semibold ${
                              wordCapMode === "karaoke"
                                ? "border-amber-400 bg-amber-500/25 text-amber-100"
                                : "border-white/15 bg-white/5 text-purple-200/75"
                            }`}
                          >
                            TXT03 · Karaoke tô sáng
                          </button>
                          <label className="inline-flex items-center gap-1 text-purple-200/80">
                            <span>Từ / nhịp (1–4):</span>
                            <input
                              type="number"
                              min={1}
                              max={4}
                              step={1}
                              value={wordCapSteps}
                              onChange={(e) => {
                                const v = Number(e.target.value);
                                const clamped = Number.isFinite(v)
                                  ? Math.max(1, Math.min(4, Math.round(v)))
                                  : 2;
                                updateTypographyV2((prev) => ({
                                  ...prev,
                                  wordCaptions: {
                                    enabled: true,
                                    mode:
                                      prev.wordCaptions?.mode ?? "word_by_word",
                                    wordsPerStep: clamped,
                                    highlightColor:
                                      prev.wordCaptions?.highlightColor ??
                                      "#fde047",
                                    manualCues: prev.wordCaptions?.manualCues,
                                  },
                                }));
                              }}
                              className="w-12 rounded border border-white/15 bg-[#1b1633] px-1 py-0.5 text-center text-[11px] text-white"
                            />
                          </label>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-purple-200/75">Màu tô:</span>
                          {TYPO_HIGHLIGHT_COLORS.map((c) => (
                            <button
                              key={`wc-col-${c.hex}`}
                              type="button"
                              onClick={() =>
                                updateTypographyV2((prev) => ({
                                  ...prev,
                                  wordCaptions: {
                                    enabled: true,
                                    mode:
                                      prev.wordCaptions?.mode ?? "word_by_word",
                                    wordsPerStep:
                                      prev.wordCaptions?.wordsPerStep ?? 2,
                                    highlightColor: c.hex,
                                    manualCuesByScene:
                                      prev.wordCaptions?.manualCuesByScene,
                                    manualCues: prev.wordCaptions?.manualCues,
                                  },
                                }))
                              }
                              className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-semibold ${
                                wordCapColor === c.hex
                                  ? "border-white/60 bg-white/15 text-white"
                                  : "border-white/15 bg-white/5 text-purple-200/75"
                              }`}
                            >
                              <span
                                className="inline-block h-2 w-2 rounded-full"
                                style={{ backgroundColor: c.hex }}
                              />
                              <span>{c.label}</span>
                            </button>
                          ))}
                        </div>

                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-purple-200/75">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span>
                                Chỉnh tay mốc theo cảnh (<code>start - end | nội dung</code>):
                              </span>
                              <select
                                aria-label="Chọn cảnh chỉnh mốc thủ công"
                                value={manualCueSceneNumber}
                                onChange={(e) => {
                                  const nextSc = Number(e.target.value);
                                  setManualCueSceneNumber(nextSc);
                                  const wc = typographyV2.wordCaptions;
                                  const existing =
                                    wc?.manualCuesByScene?.[nextSc] ??
                                    (!wc?.manualCuesByScene && nextSc === (ordered[0]?.sceneNumber ?? 1)
                                      ? wc?.manualCues
                                      : undefined);
                                  setManualCuesRaw(formatManualCuesInput(existing));
                                }}
                                className="rounded border border-white/15 bg-[#1b1633] px-1.5 py-0.5 text-[10px] font-semibold text-amber-200"
                              >
                                {ordered.map((sc) => (
                                  <option key={`mc-sc-${sc.sceneNumber}`} value={sc.sceneNumber}>
                                    SC-0{sc.sceneNumber}
                                  </option>
                                ))}
                              </select>
                            </div>
                            {parsedManualCueCount > 0 && (
                              <span className="font-semibold text-emerald-300">
                                SC-0{manualCueSceneNumber}: {parsedManualCueCount} mốc thủ công
                              </span>
                            )}
                          </div>
                          <textarea
                            rows={2}
                            value={manualCuesRaw}
                            onChange={(e) => {
                              const raw = e.target.value;
                              setManualCuesRaw(raw);
                              const cues = parseManualCuesInput(raw);
                              updateTypographyV2((prev) => {
                                const prevMap: Record<number, WordCaptionManualCue[]> = {
                                  ...(prev.wordCaptions?.manualCuesByScene ?? {}),
                                };
                                // Backward-compat migration if legacy manualCues existed on Scene 1
                                if (
                                  Object.keys(prevMap).length === 0 &&
                                  prev.wordCaptions?.manualCues?.length
                                ) {
                                  prevMap[ordered[0]?.sceneNumber ?? 1] =
                                    prev.wordCaptions.manualCues;
                                }
                                if (cues.length > 0) {
                                  prevMap[manualCueSceneNumber] = cues;
                                } else {
                                  delete prevMap[manualCueSceneNumber];
                                }
                                const hasAny = Object.keys(prevMap).length > 0;
                                return {
                                  ...prev,
                                  wordCaptions: {
                                    enabled: true,
                                    mode:
                                      prev.wordCaptions?.mode ?? "word_by_word",
                                    wordsPerStep:
                                      prev.wordCaptions?.wordsPerStep ?? 2,
                                    highlightColor:
                                      prev.wordCaptions?.highlightColor ??
                                      "#fde047",
                                    manualCuesByScene: hasAny ? prevMap : undefined,
                                    manualCues: undefined,
                                  },
                                };
                              });
                            }}
                            placeholder={"0.0 - 1.5 | Form áo cực gọn eo\n1.5 - 3.0 | Chất vải đứng dáng lắm"}
                            className="w-full rounded-lg border border-white/15 bg-black/35 px-2 py-1 font-mono text-[10px] text-purple-50 placeholder:text-purple-200/40"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* TXT04–08 — Text Animation */}
                  <div className="space-y-2 rounded-lg border border-white/10 bg-black/20 p-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-purple-100">
                        TXT04–08 · Hiệu ứng chữ (Animation)
                      </span>
                      <button
                        type="button"
                        aria-pressed={animEnabled}
                        onClick={() =>
                          updateTypographyV2((prev) => ({
                            ...prev,
                            animation: animEnabled
                              ? {
                                  ...(prev.animation ?? {
                                    mode: "slide_in_out",
                                  }),
                                  enabled: false,
                                }
                              : {
                                  enabled: true,
                                  mode:
                                    prev.animation?.mode &&
                                    prev.animation.mode !== "none"
                                      ? prev.animation.mode
                                      : "slide_in_out",
                                  direction:
                                    prev.animation?.direction ?? "left",
                                  durationSec:
                                    prev.animation?.durationSec ?? 0.3,
                                  scaleFrom: prev.animation?.scaleFrom ?? 0.85,
                                  scaleTo: prev.animation?.scaleTo ?? 1.0,
                                },
                          }))
                        }
                        className={`rounded-md border px-2.5 py-0.5 text-[10px] font-bold transition-colors ${
                          animEnabled
                            ? "border-violet-400 bg-violet-500/25 text-violet-100"
                            : "border-white/15 bg-white/5 text-purple-200/70 hover:bg-white/10"
                        }`}
                      >
                        {animEnabled ? "Bật" : "Tắt"}
                      </button>
                    </div>

                    {animEnabled && (
                      <div className="space-y-2 text-[10px]">
                        <div className="flex flex-wrap gap-1.5">
                          {TEXT_ANIMATION_OPTIONS.map((opt) => (
                            <button
                              key={opt.mode}
                              type="button"
                              onClick={() =>
                                updateTypographyV2((prev) => ({
                                  ...prev,
                                  animation: {
                                    enabled: true,
                                    mode: opt.mode,
                                    direction:
                                      prev.animation?.direction ?? "left",
                                    durationSec:
                                      prev.animation?.durationSec ?? 0.3,
                                    scaleFrom:
                                      prev.animation?.scaleFrom ?? 0.85,
                                    scaleTo: prev.animation?.scaleTo ?? 1.0,
                                  },
                                }))
                              }
                              className={`rounded border px-2 py-0.5 font-semibold ${
                                animMode === opt.mode
                                  ? "border-violet-400 bg-violet-500/25 text-violet-100"
                                  : "border-white/15 bg-white/5 text-purple-200/75"
                              }`}
                            >
                              {opt.code} · {opt.label}
                            </button>
                          ))}
                        </div>

                        <div className="flex flex-wrap items-center gap-3">
                          {animMode === "slide_in_out" && (
                            <div className="flex items-center gap-1">
                              <span className="text-purple-200/75">Hướng:</span>
                              {(
                                [
                                  { id: "left", label: "Trái" },
                                  { id: "right", label: "Phải" },
                                  { id: "top", label: "Trên" },
                                  { id: "bottom", label: "Dưới" },
                                ] as const
                              ).map((d) => (
                                <button
                                  key={`anim-dir-${d.id}`}
                                  type="button"
                                  onClick={() =>
                                    updateTypographyV2((prev) => ({
                                      ...prev,
                                      animation: {
                                        ...(prev.animation ?? {
                                          enabled: true,
                                          mode: "slide_in_out",
                                        }),
                                        enabled: true,
                                        direction: d.id,
                                      },
                                    }))
                                  }
                                  className={`rounded border px-1.5 py-0.5 font-semibold ${
                                    animDir === d.id
                                      ? "border-violet-400 bg-violet-500/25 text-violet-100"
                                      : "border-white/15 bg-white/5 text-purple-200/75"
                                  }`}
                                >
                                  {d.label}
                                </button>
                              ))}
                            </div>
                          )}

                          <label className="inline-flex items-center gap-1 text-purple-200/80">
                            <span>Thời lượng (0.15–1.0s):</span>
                            <input
                              type="number"
                              min={0.15}
                              max={1.0}
                              step={0.05}
                              value={animDur}
                              onChange={(e) => {
                                const v = Number(e.target.value);
                                if (!Number.isFinite(v)) return;
                                updateTypographyV2((prev) => ({
                                  ...prev,
                                  animation: {
                                    ...(prev.animation ?? {
                                      enabled: true,
                                      mode: animMode,
                                    }),
                                    enabled: true,
                                    durationSec: Math.max(
                                      0.15,
                                      Math.min(1.0, Number(v.toFixed(2)))
                                    ),
                                  },
                                }));
                              }}
                              className="w-14 rounded border border-white/15 bg-[#1b1633] px-1 py-0.5 text-center text-[11px] text-white"
                            />
                            <span>s</span>
                          </label>

                          {(animMode === "scale" || animMode === "pop_up") && (
                            <>
                              <label className="inline-flex items-center gap-1 text-purple-200/80">
                                <span>Từ:</span>
                                <input
                                  type="number"
                                  min={0.5}
                                  max={1.2}
                                  step={0.05}
                                  value={animScaleFrom}
                                  onChange={(e) => {
                                    const v = Number(e.target.value);
                                    if (!Number.isFinite(v)) return;
                                    updateTypographyV2((prev) => ({
                                      ...prev,
                                      animation: {
                                        ...(prev.animation ?? {
                                          enabled: true,
                                          mode: animMode,
                                        }),
                                        enabled: true,
                                        scaleFrom: Math.max(
                                          0.5,
                                          Math.min(1.2, Number(v.toFixed(2)))
                                        ),
                                      },
                                    }));
                                  }}
                                  className="w-14 rounded border border-white/15 bg-[#1b1633] px-1 py-0.5 text-center text-[11px] text-white"
                                />
                              </label>
                              <label className="inline-flex items-center gap-1 text-purple-200/80">
                                <span>Đến:</span>
                                <input
                                  type="number"
                                  min={0.8}
                                  max={1.4}
                                  step={0.05}
                                  value={animScaleTo}
                                  onChange={(e) => {
                                    const v = Number(e.target.value);
                                    if (!Number.isFinite(v)) return;
                                    updateTypographyV2((prev) => ({
                                      ...prev,
                                      animation: {
                                        ...(prev.animation ?? {
                                          enabled: true,
                                          mode: animMode,
                                        }),
                                        enabled: true,
                                        scaleTo: Math.max(
                                          0.8,
                                          Math.min(1.4, Number(v.toFixed(2)))
                                        ),
                                      },
                                    }));
                                  }}
                                  className="w-14 rounded border border-white/15 bg-[#1b1633] px-1 py-0.5 text-center text-[11px] text-white"
                                />
                              </label>
                            </>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* TXT10 — Text Gradient */}
                  <div className="space-y-2 rounded-lg border border-white/10 bg-black/20 p-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-purple-100">
                        TXT10 · Màu chữ Gradient
                      </span>
                      <button
                        type="button"
                        aria-pressed={gradEnabled}
                        onClick={() =>
                          updateTypographyV2((prev) => ({
                            ...prev,
                            gradient: gradEnabled
                              ? {
                                  ...(prev.gradient ?? {
                                    fromColor: "#fde047",
                                    toColor: "#f472b6",
                                  }),
                                  enabled: false,
                                }
                              : {
                                  enabled: true,
                                  fromColor:
                                    prev.gradient?.fromColor ?? "#fde047",
                                  toColor: prev.gradient?.toColor ?? "#f472b6",
                                  direction:
                                    prev.gradient?.direction ?? "horizontal",
                                },
                          }))
                        }
                        className={`rounded-md border px-2.5 py-0.5 text-[10px] font-bold transition-colors ${
                          gradEnabled
                            ? "border-pink-400 bg-pink-500/25 text-pink-100"
                            : "border-white/15 bg-white/5 text-purple-200/70 hover:bg-white/10"
                        }`}
                      >
                        {gradEnabled ? "Bật" : "Tắt"}
                      </button>
                    </div>

                    {gradEnabled && (
                      <div className="flex flex-wrap items-center gap-3 text-[10px]">
                        <label className="inline-flex items-center gap-1.5 text-purple-200/80">
                          <span>Từ màu:</span>
                          <input
                            type="color"
                            value={gradFrom}
                            onChange={(e) =>
                              updateTypographyV2((prev) => ({
                                ...prev,
                                gradient: {
                                  enabled: true,
                                  fromColor: e.target.value,
                                  toColor: prev.gradient?.toColor ?? "#f472b6",
                                  direction:
                                    prev.gradient?.direction ?? "horizontal",
                                },
                              }))
                            }
                            className="h-5 w-7 cursor-pointer rounded border border-white/20 bg-transparent"
                          />
                        </label>
                        <label className="inline-flex items-center gap-1.5 text-purple-200/80">
                          <span>Đến màu:</span>
                          <input
                            type="color"
                            value={gradTo}
                            onChange={(e) =>
                              updateTypographyV2((prev) => ({
                                ...prev,
                                gradient: {
                                  enabled: true,
                                  fromColor:
                                    prev.gradient?.fromColor ?? "#fde047",
                                  toColor: e.target.value,
                                  direction:
                                    prev.gradient?.direction ?? "horizontal",
                                },
                              }))
                            }
                            className="h-5 w-7 cursor-pointer rounded border border-white/20 bg-transparent"
                          />
                        </label>
                        <div className="flex items-center gap-1">
                          {(
                            [
                              { id: "horizontal", label: "Ngang" },
                              { id: "vertical", label: "Dọc" },
                              { id: "diagonal", label: "Chéo" },
                            ] as const
                          ).map((dir) => (
                            <button
                              key={`grad-dir-${dir.id}`}
                              type="button"
                              onClick={() =>
                                updateTypographyV2((prev) => ({
                                  ...prev,
                                  gradient: {
                                    enabled: true,
                                    fromColor:
                                      prev.gradient?.fromColor ?? "#fde047",
                                    toColor:
                                      prev.gradient?.toColor ?? "#f472b6",
                                    direction: dir.id,
                                  },
                                }))
                              }
                              className={`rounded border px-2 py-0.5 font-semibold ${
                                gradDir === dir.id
                                  ? "border-pink-400 bg-pink-500/25 text-pink-100"
                                  : "border-white/15 bg-white/5 text-purple-200/75"
                              }`}
                            >
                              {dir.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* TXT11 — Custom Outline & Shadow */}
                  <div className="space-y-2 rounded-lg border border-white/10 bg-black/20 p-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-purple-100">
                        TXT11 · Viền chữ &amp; Đổ bóng tùy chỉnh
                      </span>
                      <button
                        type="button"
                        aria-pressed={styleOvEnabled}
                        onClick={() =>
                          updateTypographyV2((prev) => ({
                            ...prev,
                            styleOverrides: styleOvEnabled
                              ? { ...(prev.styleOverrides ?? {}), enabled: false }
                              : {
                                  enabled: true,
                                  strokeColor:
                                    prev.styleOverrides?.strokeColor ??
                                    "#000000",
                                  strokeWidth:
                                    prev.styleOverrides?.strokeWidth ?? 4,
                                  shadowBlur:
                                    prev.styleOverrides?.shadowBlur ?? 8,
                                  fontScale:
                                    prev.styleOverrides?.fontScale ?? 1.0,
                                },
                          }))
                        }
                        className={`rounded-md border px-2.5 py-0.5 text-[10px] font-bold transition-colors ${
                          styleOvEnabled
                            ? "border-cyan-400 bg-cyan-500/25 text-cyan-100"
                            : "border-white/15 bg-white/5 text-purple-200/70 hover:bg-white/10"
                        }`}
                      >
                        {styleOvEnabled ? "Bật" : "Tắt"}
                      </button>
                    </div>

                    {styleOvEnabled && (
                      <div className="grid gap-2 text-[10px] sm:grid-cols-2">
                        <label className="flex items-center justify-between gap-2 text-purple-200/80">
                          <span>Màu viền:</span>
                          <input
                            type="color"
                            value={ovStrokeColor}
                            onChange={(e) =>
                              updateTypographyV2((prev) => ({
                                ...prev,
                                styleOverrides: {
                                  ...(prev.styleOverrides ?? { enabled: true }),
                                  enabled: true,
                                  strokeColor: e.target.value,
                                },
                              }))
                            }
                            className="h-5 w-8 cursor-pointer rounded border border-white/20 bg-transparent"
                          />
                        </label>
                        <label className="space-y-0.5 text-purple-200/80">
                          <div className="flex justify-between">
                            <span>Độ dày viền</span>
                            <span className="font-semibold text-white">
                              {ovStrokeWidth}px
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={10}
                            step={1}
                            value={ovStrokeWidth}
                            onChange={(e) =>
                              updateTypographyV2((prev) => ({
                                ...prev,
                                styleOverrides: {
                                  ...(prev.styleOverrides ?? { enabled: true }),
                                  enabled: true,
                                  strokeWidth: Number(e.target.value),
                                },
                              }))
                            }
                            className="w-full accent-cyan-400"
                          />
                        </label>
                        <label className="space-y-0.5 text-purple-200/80">
                          <div className="flex justify-between">
                            <span>Độ mờ bóng (Shadow Blur)</span>
                            <span className="font-semibold text-white">
                              {ovShadowBlur}px
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={24}
                            step={1}
                            value={ovShadowBlur}
                            onChange={(e) =>
                              updateTypographyV2((prev) => ({
                                ...prev,
                                styleOverrides: {
                                  ...(prev.styleOverrides ?? { enabled: true }),
                                  enabled: true,
                                  shadowBlur: Number(e.target.value),
                                },
                              }))
                            }
                            className="w-full accent-cyan-400"
                          />
                        </label>
                        <label className="space-y-0.5 text-purple-200/80">
                          <div className="flex justify-between">
                            <span>Cỡ chữ (Font Scale)</span>
                            <span className="font-semibold text-white">
                              {ovFontScale.toFixed(2)}×
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.75}
                            max={1.35}
                            step={0.05}
                            value={ovFontScale}
                            onChange={(e) =>
                              updateTypographyV2((prev) => ({
                                ...prev,
                                styleOverrides: {
                                  ...(prev.styleOverrides ?? { enabled: true }),
                                  enabled: true,
                                  fontScale: Number(e.target.value),
                                },
                              }))
                            }
                            className="w-full accent-cyan-400"
                          />
                        </label>
                      </div>
                    )}
                  </div>

                  {/* TXT13 — Animated CTA */}
                  <div className="space-y-2 rounded-lg border border-white/10 bg-black/20 p-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-purple-100">
                        TXT13 · Nút CTA Giỏ hàng động (cuối video)
                      </span>
                      <button
                        type="button"
                        aria-pressed={ctaEnabled}
                        onClick={() =>
                          updateTypographyV2((prev) => ({
                            ...prev,
                            animatedCta: ctaEnabled
                              ? { ...(prev.animatedCta ?? {}), enabled: false }
                              : {
                                  enabled: true,
                                  text:
                                    prev.animatedCta?.text ??
                                    "Chốt ngay giỏ hàng ↓",
                                  durationSec:
                                    prev.animatedCta?.durationSec ?? 3.0,
                                  bouncePx: prev.animatedCta?.bouncePx ?? 8,
                                },
                          }))
                        }
                        className={`rounded-md border px-2.5 py-0.5 text-[10px] font-bold transition-colors ${
                          ctaEnabled
                            ? "border-emerald-400 bg-emerald-500/25 text-emerald-100"
                            : "border-white/15 bg-white/5 text-purple-200/70 hover:bg-white/10"
                        }`}
                      >
                        {ctaEnabled ? "Bật" : "Tắt"}
                      </button>
                    </div>

                    {ctaEnabled && (
                      <div className="grid gap-2 text-[10px] sm:grid-cols-3">
                        <label className="text-purple-200/80 sm:col-span-3">
                          Nội dung CTA
                          <input
                            type="text"
                            value={ctaText}
                            onChange={(e) =>
                              updateTypographyV2((prev) => ({
                                ...prev,
                                animatedCta: {
                                  ...(prev.animatedCta ?? { enabled: true }),
                                  enabled: true,
                                  text: e.target.value,
                                },
                              }))
                            }
                            placeholder="Chốt ngay giỏ hàng ↓"
                            className="mt-0.5 w-full rounded border border-white/15 bg-black/35 px-2 py-1 text-[11px] text-white"
                          />
                        </label>
                        <label className="text-purple-200/80">
                          Thời lượng cuối (1.5–5.0s)
                          <input
                            type="number"
                            min={1.5}
                            max={5.0}
                            step={0.5}
                            value={ctaDur}
                            onChange={(e) => {
                              const v = Number(e.target.value);
                              if (!Number.isFinite(v)) return;
                              updateTypographyV2((prev) => ({
                                ...prev,
                                animatedCta: {
                                  ...(prev.animatedCta ?? { enabled: true }),
                                  enabled: true,
                                  durationSec: Math.max(
                                    1.5,
                                    Math.min(5.0, Number(v.toFixed(1)))
                                  ),
                                },
                              }));
                            }}
                            className="mt-0.5 w-full rounded border border-white/15 bg-[#1b1633] px-1.5 py-0.5 text-[11px] text-white"
                          />
                        </label>
                        <label className="text-purple-200/80">
                          Biên độ nhún (0–18px)
                          <input
                            type="number"
                            min={0}
                            max={18}
                            step={1}
                            value={ctaBouncePx}
                            onChange={(e) => {
                              const v = Number(e.target.value);
                              if (!Number.isFinite(v)) return;
                              updateTypographyV2((prev) => ({
                                ...prev,
                                animatedCta: {
                                  ...(prev.animatedCta ?? { enabled: true }),
                                  enabled: true,
                                  bouncePx: Math.max(
                                    0,
                                    Math.min(18, Math.round(v))
                                  ),
                                },
                              }));
                            }}
                            className="mt-0.5 w-full rounded border border-white/15 bg-[#1b1633] px-1.5 py-0.5 text-[11px] text-white"
                          />
                        </label>
                      </div>
                    )}
                  </div>

                  {/* TXT14 — Product Info Card (Real DB fields only) */}
                  <div className="space-y-2 rounded-lg border border-white/10 bg-black/20 p-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-purple-100">
                        TXT14 · Thẻ thông tin sản phẩm (DB thật)
                      </span>
                      <button
                        type="button"
                        aria-pressed={cardEnabled}
                        onClick={() =>
                          updateTypographyV2((prev) => ({
                            ...prev,
                            productCard: cardEnabled
                              ? { ...(prev.productCard ?? {}), enabled: false }
                              : {
                                  enabled: true,
                                  showPrice: prev.productCard?.showPrice ?? true,
                                  showMaterial:
                                    prev.productCard?.showMaterial ?? true,
                                  showDimensions:
                                    prev.productCard?.showDimensions ?? true,
                                  showColors:
                                    prev.productCard?.showColors ?? true,
                                  startSec: prev.productCard?.startSec ?? 0.4,
                                  durationSec:
                                    prev.productCard?.durationSec ?? 3.6,
                                },
                          }))
                        }
                        className={`rounded-md border px-2.5 py-0.5 text-[10px] font-bold transition-colors ${
                          cardEnabled
                            ? "border-violet-400 bg-violet-500/25 text-violet-100"
                            : "border-white/15 bg-white/5 text-purple-200/70 hover:bg-white/10"
                        }`}
                      >
                        {cardEnabled ? "Bật" : "Tắt"}
                      </button>
                    </div>

                    {cardEnabled && (
                      <div className="space-y-2 text-[10px]">
                        <div className="flex flex-wrap gap-3">
                          {(
                            [
                              {
                                key: "showPrice",
                                label: "Giá / Phân khúc",
                                checked: cardShowPrice,
                              },
                              {
                                key: "showMaterial",
                                label: "Chất liệu",
                                checked: cardShowMaterial,
                              },
                              {
                                key: "showDimensions",
                                label: "Kích thước",
                                checked: cardShowDimensions,
                              },
                              {
                                key: "showColors",
                                label: "Màu sắc",
                                checked: cardShowColors,
                              },
                            ] as const
                          ).map((field) => (
                            <label
                              key={field.key}
                              className="inline-flex cursor-pointer items-center gap-1 text-purple-200/85"
                            >
                              <input
                                type="checkbox"
                                checked={field.checked}
                                onChange={(e) =>
                                  updateTypographyV2((prev) => ({
                                    ...prev,
                                    productCard: {
                                      ...(prev.productCard ?? { enabled: true }),
                                      enabled: true,
                                      [field.key]: e.target.checked,
                                    },
                                  }))
                                }
                                className="accent-violet-400"
                              />
                              <span>{field.label}</span>
                            </label>
                          ))}
                        </div>

                        <div className="flex flex-wrap items-center gap-3">
                          <label className="inline-flex items-center gap-1 text-purple-200/80">
                            <span>Hiện từ (s):</span>
                            <input
                              type="number"
                              min={0}
                              max={6}
                              step={0.2}
                              value={cardStartSec}
                              onChange={(e) => {
                                const v = Number(e.target.value);
                                if (!Number.isFinite(v)) return;
                                updateTypographyV2((prev) => ({
                                  ...prev,
                                  productCard: {
                                    ...(prev.productCard ?? { enabled: true }),
                                    enabled: true,
                                    startSec: Math.max(
                                      0,
                                      Math.min(6, Number(v.toFixed(1)))
                                    ),
                                  },
                                }));
                              }}
                              className="w-14 rounded border border-white/15 bg-[#1b1633] px-1 py-0.5 text-center text-[11px] text-white"
                            />
                          </label>
                          <label className="inline-flex items-center gap-1 text-purple-200/80">
                            <span>Giữ trong (s):</span>
                            <input
                              type="number"
                              min={1.5}
                              max={8}
                              step={0.2}
                              value={cardDurSec}
                              onChange={(e) => {
                                const v = Number(e.target.value);
                                if (!Number.isFinite(v)) return;
                                updateTypographyV2((prev) => ({
                                  ...prev,
                                  productCard: {
                                    ...(prev.productCard ?? { enabled: true }),
                                    enabled: true,
                                    durationSec: Math.max(
                                      1.5,
                                      Math.min(8, Number(v.toFixed(1)))
                                    ),
                                  },
                                }));
                              }}
                              className="w-14 rounded border border-white/15 bg-[#1b1633] px-1 py-0.5 text-center text-[11px] text-white"
                            />
                          </label>
                        </div>

                        {/* Live Preview Summary of REAL DB fields (empty fields strictly hidden) */}
                        <div className="rounded-lg border border-violet-400/25 bg-[#120e24] p-2">
                          <div className="font-semibold text-violet-200">
                            Xem trước dữ liệu thật từ DB:{" "}
                            <span className="text-white">
                              {productInfo?.name || productName}
                            </span>
                          </div>
                          {realCardRows.length > 0 ? (
                            <ul className="mt-1 space-y-0.5 text-purple-200/85">
                              {realCardRows.map((row) => (
                                <li key={row.label}>
                                  • <span className="text-purple-300/80">{row.label}:</span>{" "}
                                  <span className="text-white">{row.value}</span>
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="mt-1 text-purple-200/55">
                              Các trường chi tiết đang trống sẽ tự động ẩn (chỉ hiển thị tên sản phẩm).
                            </p>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* P2.3 TXT12 Dynamic Stickers & TXT15 Horizontal Text Marquee */}
                  <div className="space-y-2 rounded-lg border border-cyan-400/20 bg-cyan-950/15 p-2.5 text-[10px]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-cyan-200">
                        TXT12 · Sticker động (tối đa {MAX_STICKERS_PER_SCENE}/cảnh)
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const existing = typographyV2.stickers ?? [];
                          const nextItem: AnimatedStickerConfig = {
                            id: `stk_${Date.now().toString(36)}`,
                            enabled: true,
                            presetId: "hot_fire",
                            sceneNumber: ordered[0]?.sceneNumber ?? 1,
                            xPct: 68,
                            yPct: 22,
                            sizePx: 140,
                            startSec: 0.3,
                            endSec: 3.0,
                            motion: "bounce",
                          };
                          updateTypographyV2((prev) => ({
                            ...prev,
                            stickers: [...existing, nextItem].slice(0, MAX_STICKERS_PER_SCENE * 4),
                          }));
                        }}
                        className="inline-flex items-center gap-1 rounded border border-cyan-400/40 bg-cyan-500/20 px-2 py-0.5 text-[10px] font-semibold text-cyan-100 hover:bg-cyan-500/30"
                      >
                        <Plus className="h-3 w-3" />
                        <span>Thêm Sticker</span>
                      </button>
                    </div>
                    {(typographyV2.stickers ?? []).length > 0 && (
                      <div className="space-y-1.5">
                        {(typographyV2.stickers ?? []).map((st) => (
                          <div
                            key={st.id}
                            className="flex flex-wrap items-center gap-1.5 rounded border border-white/10 bg-black/25 p-1.5 text-purple-100"
                          >
                            <input
                              type="checkbox"
                              checked={st.enabled}
                              onChange={(e) =>
                                updateTypographyV2((prev) => ({
                                  ...prev,
                                  stickers: (prev.stickers ?? []).map((x) =>
                                    x.id === st.id ? { ...x, enabled: e.target.checked } : x
                                  ),
                                }))
                              }
                              className="h-3.5 w-3.5 accent-cyan-400"
                            />
                            <select
                              value={st.presetId}
                              onChange={(e) =>
                                updateTypographyV2((prev) => ({
                                  ...prev,
                                  stickers: (prev.stickers ?? []).map((x) =>
                                    x.id === st.id
                                      ? { ...x, presetId: e.target.value as StickerPresetId }
                                      : x
                                  ),
                                }))
                              }
                              className="rounded border border-white/15 bg-black/40 px-1.5 py-0.5 text-white"
                            >
                              {Object.values(STICKER_PRESET_DEFS).map((def) => (
                                <option key={def.id} value={def.id}>
                                  {def.label}
                                </option>
                              ))}
                            </select>
                            <select
                              value={st.sceneNumber ?? ordered[0]?.sceneNumber ?? 1}
                              onChange={(e) =>
                                updateTypographyV2((prev) => ({
                                  ...prev,
                                  stickers: (prev.stickers ?? []).map((x) =>
                                    x.id === st.id
                                      ? { ...x, sceneNumber: Number(e.target.value) }
                                      : x
                                  ),
                                }))
                              }
                              className="rounded border border-white/15 bg-black/40 px-1.5 py-0.5 text-white"
                            >
                              {ordered.map((sc) => (
                                <option key={sc.sceneNumber} value={sc.sceneNumber}>
                                  SC-0{sc.sceneNumber}
                                </option>
                              ))}
                            </select>
                            <select
                              value={st.motion ?? "bounce"}
                              onChange={(e) =>
                                updateTypographyV2((prev) => ({
                                  ...prev,
                                  stickers: (prev.stickers ?? []).map((x) =>
                                    x.id === st.id
                                      ? { ...x, motion: e.target.value as "bounce" | "float" | "none" }
                                      : x
                                  ),
                                }))
                              }
                              className="rounded border border-white/15 bg-black/40 px-1.5 py-0.5 text-white"
                            >
                              <option value="bounce">Nảy (Bounce)</option>
                              <option value="float">Lơ lửng (Float)</option>
                              <option value="none">Tĩnh</option>
                            </select>
                            <button
                              type="button"
                              onClick={() =>
                                updateTypographyV2((prev) => ({
                                  ...prev,
                                  stickers: (prev.stickers ?? []).filter((x) => x.id !== st.id),
                                }))
                              }
                              className="ml-auto rounded border border-rose-400/30 bg-rose-500/15 px-1.5 py-0.5 text-rose-200 hover:bg-rose-500/25"
                            >
                              Xóa
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* TXT15 Marquee */}
                    <div className="space-y-1.5 border-t border-white/10 pt-2">
                      <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-cyan-200">
                        <input
                          type="checkbox"
                          checked={Boolean(typographyV2.marquee?.enabled)}
                          onChange={(e) =>
                            updateTypographyV2((prev) => ({
                              ...prev,
                              marquee: {
                                ...(prev.marquee ?? DEFAULT_TEXT_MARQUEE),
                                enabled: e.target.checked,
                              },
                            }))
                          }
                          className="h-3.5 w-3.5 accent-cyan-400"
                        />
                        <span>TXT15 · Chữ chạy ngang (Text Marquee)</span>
                      </label>
                      {typographyV2.marquee?.enabled && (
                        <div className="space-y-1.5 text-purple-100">
                          <input
                            type="text"
                            value={typographyV2.marquee.text}
                            onChange={(e) =>
                              updateTypographyV2((prev) => ({
                                ...prev,
                                marquee: {
                                  ...(prev.marquee ?? DEFAULT_TEXT_MARQUEE),
                                  enabled: true,
                                  text: e.target.value,
                                },
                              }))
                            }
                            placeholder="Nhập nội dung chữ chạy..."
                            className="w-full rounded border border-white/15 bg-black/35 px-2 py-1 text-[11px] text-white"
                          />
                          <div className="flex flex-wrap items-center gap-2">
                            <select
                              value={typographyV2.marquee.position ?? "top_safe"}
                              onChange={(e) =>
                                updateTypographyV2((prev) => ({
                                  ...prev,
                                  marquee: {
                                    ...(prev.marquee ?? DEFAULT_TEXT_MARQUEE),
                                    enabled: true,
                                    position: e.target.value as "top_safe" | "bottom_safe",
                                  },
                                }))
                              }
                              className="rounded border border-white/15 bg-black/40 px-1.5 py-0.5 text-white"
                            >
                              <option value="top_safe">Vùng trên an toàn</option>
                              <option value="bottom_safe">Vùng dưới (trên caption)</option>
                            </select>
                            <select
                              value={typographyV2.marquee.direction ?? "rtl"}
                              onChange={(e) =>
                                updateTypographyV2((prev) => ({
                                  ...prev,
                                  marquee: {
                                    ...(prev.marquee ?? DEFAULT_TEXT_MARQUEE),
                                    enabled: true,
                                    direction: e.target.value as "rtl" | "ltr",
                                  },
                                }))
                              }
                              className="rounded border border-white/15 bg-black/40 px-1.5 py-0.5 text-white"
                            >
                              <option value="rtl">Phải → Trái</option>
                              <option value="ltr">Trái → Phải</option>
                            </select>
                            <label className="inline-flex items-center gap-1">
                              <span>Tốc độ ({typographyV2.marquee.speedPxPerSec ?? 130}px/s):</span>
                              <input
                                type="range"
                                min={60}
                                max={280}
                                step={10}
                                value={typographyV2.marquee.speedPxPerSec ?? 130}
                                onChange={(e) =>
                                  updateTypographyV2((prev) => ({
                                    ...prev,
                                    marquee: {
                                      ...(prev.marquee ?? DEFAULT_TEXT_MARQUEE),
                                      enabled: true,
                                      speedPxPerSec: Number(e.target.value),
                                    },
                                  }))
                                }
                                className="w-20 accent-cyan-400"
                              />
                            </label>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Collapsible Color Grading V2 Panel (COL01–11 · COL16 — default collapsed/OFF) */}
          {(() => {
            const activeColorV2Count = countActiveColorGradingV2(colorGradingV2);
            const lutEnabled = Boolean(colorGradingV2.lut?.enabled);
            const lutIntensity = colorGradingV2.lut?.intensityPct ?? 80;
            const brightnessVal = colorGradingV2.brightness ?? 0;
            const contrastVal = colorGradingV2.contrast ?? 1.0;
            const saturationVal = colorGradingV2.saturation ?? 1.0;
            const exposureVal = colorGradingV2.exposure ?? 0;
            const tempKVal = colorGradingV2.temperatureK ?? 6500;
            const sharpenVal = colorGradingV2.sharpen ?? 0;
            const curvesEnabled = Boolean(colorGradingV2.curves?.enabled);
            const curvesPreset: ColorCurvesPreset =
              colorGradingV2.curves?.preset ?? "none";
            const cbEnabled = Boolean(colorGradingV2.colorBalance?.enabled);
            const vigEnabled = Boolean(colorGradingV2.vignette?.enabled);
            const vigIntensity = colorGradingV2.vignette?.intensityPct ?? 35;

            return (
              <div className="studio-dark-subcard p-3.5 text-xs">
                <button
                  type="button"
                  onClick={() => setShowColorGradingV2((v) => !v)}
                  className="flex w-full items-center justify-between gap-2 font-bold text-purple-100"
                >
                  <span className="inline-flex flex-wrap items-center gap-1.5 text-left">
                    <Palette className="h-4 w-4 text-pink-400" />
                    <span>Chỉnh màu nâng cao V2 (COL01–16)</span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                        activeColorV2Count > 0
                          ? "border-pink-400/50 bg-pink-500/20 text-pink-100"
                          : "border-white/15 bg-white/5 text-purple-200/65"
                      }`}
                    >
                      {activeColorV2Count > 0
                        ? `Đang bật ${activeColorV2Count} mục`
                        : "Mặc định Tắt"}
                    </span>
                    {colorGradingV2.customPresetName && (
                      <span className="rounded-full border border-violet-400/40 bg-violet-500/20 px-2 py-0.5 text-[10px] font-semibold text-violet-100">
                        Preset: {colorGradingV2.customPresetName}
                      </span>
                    )}
                  </span>
                  {showColorGradingV2 ? (
                    <ChevronUp className="h-4 w-4 shrink-0 text-purple-300" />
                  ) : (
                    <ChevronDown className="h-4 w-4 shrink-0 text-purple-300" />
                  )}
                </button>

                {showColorGradingV2 && (
                  <div className="mt-3 space-y-3 border-t border-white/10 pt-3">
                    {/* COL01 — 3D LUT (.cube) */}
                    <div className="space-y-2 rounded-lg border border-white/10 bg-black/20 p-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-purple-100">
                          COL01 · LUT 3D (.cube — cục bộ, 0 KB R2)
                        </span>
                        <button
                          type="button"
                          aria-pressed={lutEnabled}
                          onClick={() =>
                            updateColorGradingV2((prev) => ({
                              ...prev,
                              lut: lutEnabled
                                ? {
                                    ...(prev.lut ?? { intensityPct: 80 }),
                                    enabled: false,
                                  }
                                : {
                                    enabled: true,
                                    fileName: prev.lut?.fileName ?? null,
                                    cubeSize: prev.lut?.cubeSize ?? null,
                                    intensityPct: prev.lut?.intensityPct ?? 80,
                                    localSessionOnly: true,
                                  },
                            }))
                          }
                          className={`rounded-md border px-2.5 py-0.5 text-[10px] font-bold transition-colors ${
                            lutEnabled
                              ? "border-pink-400 bg-pink-500/25 text-pink-100"
                              : "border-white/15 bg-white/5 text-purple-200/70 hover:bg-white/10"
                          }`}
                        >
                          {lutEnabled ? "Bật" : "Tắt"}
                        </button>
                      </div>

                      {lutEnabled && (
                        <div className="space-y-2 text-[10px]">
                          <div className="flex flex-wrap items-center gap-2">
                            <label className="cursor-pointer rounded-md border border-pink-400/40 bg-pink-500/20 px-2.5 py-1 font-semibold text-pink-100 hover:bg-pink-500/30">
                              Chọn file .cube từ máy
                              <input
                                type="file"
                                accept=".cube,.CUBE,text/plain"
                                className="hidden"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (f) void handlePickLutFile(f);
                                  e.target.value = "";
                                }}
                              />
                            </label>
                            <button
                              type="button"
                              onClick={handleGenerateWarmTestLut}
                              className="rounded-md border border-amber-400/40 bg-amber-500/20 px-2.5 py-1 font-semibold text-amber-100 hover:bg-amber-500/30"
                            >
                              Tạo LUT ấm mẫu (4³)
                            </button>
                            {lutFileText && colorGradingV2.lut?.fileName && (
                              <span className="rounded-full border border-emerald-400/45 bg-emerald-500/20 px-2 py-0.5 font-semibold text-emerald-100">
                                ✓ {colorGradingV2.lut.fileName}
                                {colorGradingV2.lut.cubeSize
                                  ? ` (${colorGradingV2.lut.cubeSize}³)`
                                  : ""}
                              </span>
                            )}
                          </div>

                          {lutError && (
                            <div
                              role="alert"
                              className="rounded-lg border border-rose-400/50 bg-rose-500/20 px-2.5 py-1.5 text-[10px] font-medium text-rose-100"
                            >
                              {lutError}
                            </div>
                          )}

                          {!lutFileText && !lutError && (
                            <p className="rounded-lg border border-amber-400/35 bg-amber-500/15 px-2.5 py-1 text-amber-200">
                              Chưa có dữ liệu LUT trong phiên hiện tại (file .cube chỉ lưu trên máy, không tải lên R2). Hãy chọn file .cube hoặc bấm &ldquo;Tạo LUT ấm mẫu (4³)&rdquo;.
                            </p>
                          )}

                          <label className="block space-y-0.5 text-purple-200/80">
                            <div className="flex justify-between">
                              <span>Cường độ LUT (Intensity)</span>
                              <span className="font-semibold text-white">
                                {lutIntensity}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              step={5}
                              value={lutIntensity}
                              onChange={(e) =>
                                updateColorGradingV2((prev) => ({
                                  ...prev,
                                  lut: {
                                    ...(prev.lut ?? { enabled: true }),
                                    enabled: true,
                                    intensityPct: Number(e.target.value),
                                    localSessionOnly: true,
                                  },
                                }))
                              }
                              className="w-full accent-pink-400"
                            />
                          </label>
                        </div>
                      )}
                    </div>

                    {/* COL02–06, COL11 — Core Sliders */}
                    <div className="grid gap-2.5 rounded-lg border border-white/10 bg-black/20 p-2.5 text-[10px] sm:grid-cols-2 lg:grid-cols-3">
                      <label className="space-y-0.5 text-purple-200/80">
                        <div className="flex justify-between">
                          <span>COL02 · Độ sáng (Brightness)</span>
                          <span className="font-semibold text-white">
                            {brightnessVal >= 0 ? "+" : ""}
                            {brightnessVal.toFixed(2)}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={-0.2}
                          max={0.2}
                          step={0.01}
                          value={brightnessVal}
                          onChange={(e) =>
                            updateColorGradingV2((prev) => ({
                              ...prev,
                              brightness: Number(e.target.value),
                            }))
                          }
                          className="w-full accent-pink-400"
                        />
                      </label>

                      <label className="space-y-0.5 text-purple-200/80">
                        <div className="flex justify-between">
                          <span>COL03 · Tương phản (Contrast)</span>
                          <span className="font-semibold text-white">
                            {contrastVal.toFixed(2)}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.8}
                          max={1.3}
                          step={0.01}
                          value={contrastVal}
                          onChange={(e) =>
                            updateColorGradingV2((prev) => ({
                              ...prev,
                              contrast: Number(e.target.value),
                            }))
                          }
                          className="w-full accent-pink-400"
                        />
                      </label>

                      <label className="space-y-0.5 text-purple-200/80">
                        <div className="flex justify-between">
                          <span>COL04 · Độ bão hòa (Saturation)</span>
                          <span className="font-semibold text-white">
                            {saturationVal.toFixed(2)}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.6}
                          max={1.4}
                          step={0.01}
                          value={saturationVal}
                          onChange={(e) =>
                            updateColorGradingV2((prev) => ({
                              ...prev,
                              saturation: Number(e.target.value),
                            }))
                          }
                          className="w-full accent-pink-400"
                        />
                      </label>

                      <label className="space-y-0.5 text-purple-200/80">
                        <div className="flex justify-between">
                          <span>COL05 · Phơi sáng (Exposure)</span>
                          <span className="font-semibold text-white">
                            {exposureVal >= 0 ? "+" : ""}
                            {exposureVal.toFixed(2)} EV
                          </span>
                        </div>
                        <input
                          type="range"
                          min={-1.0}
                          max={1.0}
                          step={0.05}
                          value={exposureVal}
                          onChange={(e) =>
                            updateColorGradingV2((prev) => ({
                              ...prev,
                              exposure: Number(e.target.value),
                            }))
                          }
                          className="w-full accent-pink-400"
                        />
                      </label>

                      <label className="space-y-0.5 text-purple-200/80">
                        <div className="flex justify-between">
                          <span>COL06 · Nhiệt độ màu (Temp)</span>
                          <span className="font-semibold text-white">
                            {Math.round(tempKVal)}K
                          </span>
                        </div>
                        <input
                          type="range"
                          min={4000}
                          max={9000}
                          step={50}
                          value={tempKVal}
                          onChange={(e) =>
                            updateColorGradingV2((prev) => ({
                              ...prev,
                              temperatureK: Number(e.target.value),
                            }))
                          }
                          className="w-full accent-amber-400"
                        />
                      </label>

                      <label className="space-y-0.5 text-purple-200/80">
                        <div className="flex justify-between">
                          <span>COL11 · Độ sắc nét (Sharpen)</span>
                          <span className="font-semibold text-white">
                            {sharpenVal.toFixed(2)}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1.2}
                          step={0.05}
                          value={sharpenVal}
                          onChange={(e) =>
                            updateColorGradingV2((prev) => ({
                              ...prev,
                              sharpen: Number(e.target.value),
                            }))
                          }
                          className="w-full accent-cyan-400"
                        />
                      </label>
                    </div>

                    {/* COL07 — RGB Curves */}
                    <div className="space-y-2 rounded-lg border border-white/10 bg-black/20 p-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-purple-100">
                          COL07 · Đường cong ánh sáng (RGB Curves)
                        </span>
                        <button
                          type="button"
                          aria-pressed={curvesEnabled}
                          onClick={() =>
                            updateColorGradingV2((prev) => ({
                              ...prev,
                              curves: curvesEnabled
                                ? {
                                    ...(prev.curves ?? { preset: "soft_s" }),
                                    enabled: false,
                                  }
                                : {
                                    enabled: true,
                                    preset:
                                      prev.curves?.preset &&
                                      prev.curves.preset !== "none"
                                        ? prev.curves.preset
                                        : "soft_s",
                                    shadowY: prev.curves?.shadowY ?? 0.25,
                                    midY: prev.curves?.midY ?? 0.5,
                                    highlightY: prev.curves?.highlightY ?? 0.75,
                                  },
                            }))
                          }
                          className={`rounded-md border px-2.5 py-0.5 text-[10px] font-bold transition-colors ${
                            curvesEnabled
                              ? "border-violet-400 bg-violet-500/25 text-violet-100"
                              : "border-white/15 bg-white/5 text-purple-200/70 hover:bg-white/10"
                          }`}
                        >
                          {curvesEnabled ? "Bật" : "Tắt"}
                        </button>
                      </div>

                      {curvesEnabled && (
                        <div className="space-y-2 text-[10px]">
                          <div className="flex flex-wrap gap-1.5">
                            {COLOR_CURVES_OPTIONS.map((opt) => (
                              <button
                                key={`curve-${opt.id}`}
                                type="button"
                                onClick={() =>
                                  updateColorGradingV2((prev) => ({
                                    ...prev,
                                    curves: {
                                      enabled: true,
                                      preset: opt.id,
                                      shadowY: prev.curves?.shadowY ?? 0.25,
                                      midY: prev.curves?.midY ?? 0.5,
                                      highlightY:
                                        prev.curves?.highlightY ?? 0.75,
                                    },
                                  }))
                                }
                                className={`rounded border px-2 py-0.5 font-semibold ${
                                  curvesPreset === opt.id
                                    ? "border-violet-400 bg-violet-500/25 text-violet-100"
                                    : "border-white/15 bg-white/5 text-purple-200/75"
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>

                          {curvesPreset === "custom" && (
                            <div className="grid gap-2 sm:grid-cols-3">
                              <label className="space-y-0.5 text-purple-200/80">
                                <div className="flex justify-between">
                                  <span>Vùng tối (Shadow)</span>
                                  <span className="font-semibold text-white">
                                    {(
                                      colorGradingV2.curves?.shadowY ?? 0.25
                                    ).toFixed(2)}
                                  </span>
                                </div>
                                <input
                                  type="range"
                                  min={0.05}
                                  max={0.4}
                                  step={0.01}
                                  value={colorGradingV2.curves?.shadowY ?? 0.25}
                                  onChange={(e) =>
                                    updateColorGradingV2((prev) => ({
                                      ...prev,
                                      curves: {
                                        ...(prev.curves ?? {
                                          enabled: true,
                                          preset: "custom",
                                        }),
                                        enabled: true,
                                        preset: "custom",
                                        shadowY: Number(e.target.value),
                                      },
                                    }))
                                  }
                                  className="w-full accent-violet-400"
                                />
                              </label>
                              <label className="space-y-0.5 text-purple-200/80">
                                <div className="flex justify-between">
                                  <span>Vùng trung (Mid)</span>
                                  <span className="font-semibold text-white">
                                    {(
                                      colorGradingV2.curves?.midY ?? 0.5
                                    ).toFixed(2)}
                                  </span>
                                </div>
                                <input
                                  type="range"
                                  min={0.35}
                                  max={0.65}
                                  step={0.01}
                                  value={colorGradingV2.curves?.midY ?? 0.5}
                                  onChange={(e) =>
                                    updateColorGradingV2((prev) => ({
                                      ...prev,
                                      curves: {
                                        ...(prev.curves ?? {
                                          enabled: true,
                                          preset: "custom",
                                        }),
                                        enabled: true,
                                        preset: "custom",
                                        midY: Number(e.target.value),
                                      },
                                    }))
                                  }
                                  className="w-full accent-violet-400"
                                />
                              </label>
                              <label className="space-y-0.5 text-purple-200/80">
                                <div className="flex justify-between">
                                  <span>Vùng sáng (Highlight)</span>
                                  <span className="font-semibold text-white">
                                    {(
                                      colorGradingV2.curves?.highlightY ?? 0.75
                                    ).toFixed(2)}
                                  </span>
                                </div>
                                <input
                                  type="range"
                                  min={0.6}
                                  max={0.95}
                                  step={0.01}
                                  value={
                                    colorGradingV2.curves?.highlightY ?? 0.75
                                  }
                                  onChange={(e) =>
                                    updateColorGradingV2((prev) => ({
                                      ...prev,
                                      curves: {
                                        ...(prev.curves ?? {
                                          enabled: true,
                                          preset: "custom",
                                        }),
                                        enabled: true,
                                        preset: "custom",
                                        highlightY: Number(e.target.value),
                                      },
                                    }))
                                  }
                                  className="w-full accent-violet-400"
                                />
                              </label>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* COL08 — Color Balance (Shadows / Midtones / Highlights RGB) */}
                    <div className="space-y-2 rounded-lg border border-white/10 bg-black/20 p-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-purple-100">
                          COL08 · Cân bằng màu (Color Balance RGB)
                        </span>
                        <button
                          type="button"
                          aria-pressed={cbEnabled}
                          onClick={() =>
                            updateColorGradingV2((prev) => ({
                              ...prev,
                              colorBalance: cbEnabled
                                ? { ...(prev.colorBalance ?? {}), enabled: false }
                                : {
                                    ...(prev.colorBalance ?? {}),
                                    enabled: true,
                                  },
                            }))
                          }
                          className={`rounded-md border px-2.5 py-0.5 text-[10px] font-bold transition-colors ${
                            cbEnabled
                              ? "border-cyan-400 bg-cyan-500/25 text-cyan-100"
                              : "border-white/15 bg-white/5 text-purple-200/70 hover:bg-white/10"
                          }`}
                        >
                          {cbEnabled ? "Bật" : "Tắt"}
                        </button>
                      </div>

                      {cbEnabled && (
                        <div className="grid gap-2 text-[10px] sm:grid-cols-3">
                          {(
                            [
                              {
                                title: "Vùng tối (Shadows)",
                                keys: ["rs", "gs", "bs"] as const,
                              },
                              {
                                title: "Vùng trung (Midtones)",
                                keys: ["rm", "gm", "bm"] as const,
                              },
                              {
                                title: "Vùng sáng (Highlights)",
                                keys: ["rh", "gh", "bh"] as const,
                              },
                            ] as const
                          ).map((group) => (
                            <div
                              key={group.title}
                              className="space-y-1 rounded border border-white/10 bg-black/25 p-2"
                            >
                              <div className="font-semibold text-purple-100">
                                {group.title}
                              </div>
                              {group.keys.map((k, idx) => {
                                const chLabel = idx === 0 ? "R" : idx === 1 ? "G" : "B";
                                const val = colorGradingV2.colorBalance?.[k] ?? 0;
                                return (
                                  <label
                                    key={k}
                                    className="flex items-center gap-1.5 text-purple-200/80"
                                  >
                                    <span className="w-3 font-bold text-white">
                                      {chLabel}
                                    </span>
                                    <input
                                      type="range"
                                      min={-0.25}
                                      max={0.25}
                                      step={0.01}
                                      value={val}
                                      onChange={(e) =>
                                        updateColorGradingV2((prev) => ({
                                          ...prev,
                                          colorBalance: {
                                            ...(prev.colorBalance ?? {
                                              enabled: true,
                                            }),
                                            enabled: true,
                                            [k]: Number(e.target.value),
                                          },
                                        }))
                                      }
                                      className="flex-1 accent-cyan-400"
                                    />
                                    <span className="w-9 text-right font-mono text-[9px] text-white">
                                      {val >= 0 ? "+" : ""}
                                      {val.toFixed(2)}
                                    </span>
                                  </label>
                                );
                              })}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* COL10 — Vignette */}
                    <div className="space-y-2 rounded-lg border border-white/10 bg-black/20 p-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-purple-100">
                          COL10 · Tối góc nghệ thuật (Vignette)
                        </span>
                        <button
                          type="button"
                          aria-pressed={vigEnabled}
                          onClick={() =>
                            updateColorGradingV2((prev) => ({
                              ...prev,
                              vignette: vigEnabled
                                ? {
                                    ...(prev.vignette ?? { intensityPct: 35 }),
                                    enabled: false,
                                  }
                                : {
                                    enabled: true,
                                    intensityPct:
                                      prev.vignette?.intensityPct ?? 35,
                                  },
                            }))
                          }
                          className={`rounded-md border px-2.5 py-0.5 text-[10px] font-bold transition-colors ${
                            vigEnabled
                              ? "border-amber-400 bg-amber-500/25 text-amber-100"
                              : "border-white/15 bg-white/5 text-purple-200/70 hover:bg-white/10"
                          }`}
                        >
                          {vigEnabled ? "Bật" : "Tắt"}
                        </button>
                      </div>
                      {vigEnabled && (
                        <label className="block space-y-0.5 text-[10px] text-purple-200/80">
                          <div className="flex justify-between">
                            <span>Cường độ tối góc (10–80%)</span>
                            <span className="font-semibold text-white">
                              {vigIntensity}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={10}
                            max={80}
                            step={5}
                            value={vigIntensity}
                            onChange={(e) =>
                              updateColorGradingV2((prev) => ({
                                ...prev,
                                vignette: {
                                  enabled: true,
                                  intensityPct: Number(e.target.value),
                                },
                              }))
                            }
                            className="w-full accent-amber-400"
                          />
                        </label>
                      )}
                    </div>

                    {/* P2.2 Advanced Color Effects: COL09 Film Grain · COL12 Denoise · COL13 Glow · COL14 HDR->SDR · COL15 Color Match */}
                    <div className="space-y-2.5 rounded-lg border border-cyan-400/20 bg-cyan-950/15 p-2.5 text-[10px]">
                      <div className="text-[11px] font-semibold text-cyan-200">
                        Hiệu ứng &amp; Chuẩn hóa Màu Nâng Cao (COL09 · COL12–15)
                      </div>

                      <div className="grid gap-2 md:grid-cols-3">
                        {/* COL12 Image Denoise (hqdn3d) */}
                        <div className="space-y-1.5 rounded border border-white/10 bg-black/25 p-2">
                          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-purple-100">
                            <input
                              type="checkbox"
                              checked={Boolean(colorGradingV2.denoise?.enabled)}
                              onChange={(e) => {
                                const enabled = e.target.checked;
                                updateColorGradingV2((prev) => ({
                                  ...prev,
                                  denoise: {
                                    ...(prev.denoise ?? DEFAULT_COLOR_DENOISE),
                                    enabled,
                                  },
                                }));
                              }}
                              className="h-3.5 w-3.5 accent-cyan-400"
                            />
                            <span>COL12 · Khử nhiễu (hqdn3d)</span>
                          </label>
                          {colorGradingV2.denoise?.enabled && (
                            <div className="flex gap-1">
                              {(["light", "medium", "strong"] as ColorDenoiseStrength[]).map((st) => {
                                const active = (colorGradingV2.denoise?.strength ?? "light") === st;
                                return (
                                  <button
                                    key={st}
                                    type="button"
                                    onClick={() =>
                                      updateColorGradingV2((prev) => ({
                                        ...prev,
                                        denoise: { enabled: true, strength: st },
                                      }))
                                    }
                                    className={`flex-1 rounded py-0.5 font-semibold ${
                                      active
                                        ? "bg-cyan-500 text-slate-950"
                                        : "border border-white/15 bg-white/5 text-purple-100"
                                    }`}
                                  >
                                    {st === "light" ? "Nhẹ" : st === "medium" ? "Vừa" : "Mạnh"}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        {/* COL13 Dreamy Highlight Glow */}
                        <div className="space-y-1.5 rounded border border-white/10 bg-black/25 p-2">
                          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-purple-100">
                            <input
                              type="checkbox"
                              checked={Boolean(colorGradingV2.glow?.enabled)}
                              onChange={(e) => {
                                const enabled = e.target.checked;
                                updateColorGradingV2((prev) => ({
                                  ...prev,
                                  glow: {
                                    ...(prev.glow ?? DEFAULT_COLOR_GLOW),
                                    enabled,
                                  },
                                }));
                              }}
                              className="h-3.5 w-3.5 accent-cyan-400"
                            />
                            <span>COL13 · Glow (Sáng mờ)</span>
                          </label>
                          {colorGradingV2.glow?.enabled && (
                            <div className="space-y-1 text-purple-200">
                              <label className="flex items-center justify-between gap-2">
                                <span>Độ mờ ({colorGradingV2.glow.intensityPct ?? 20}%)</span>
                                <input
                                  type="range"
                                  min={10}
                                  max={40}
                                  step={2}
                                  value={colorGradingV2.glow.intensityPct ?? 20}
                                  onChange={(e) =>
                                    updateColorGradingV2((prev) => ({
                                      ...prev,
                                      glow: {
                                        ...(prev.glow ?? DEFAULT_COLOR_GLOW),
                                        enabled: true,
                                        intensityPct: Number(e.target.value),
                                      },
                                    }))
                                  }
                                  className="w-20 accent-cyan-400"
                                />
                              </label>
                              <label className="flex items-center justify-between gap-2">
                                <span>Bán kính ({colorGradingV2.glow.radiusSigma ?? 10})</span>
                                <input
                                  type="range"
                                  min={4}
                                  max={20}
                                  step={1}
                                  value={colorGradingV2.glow.radiusSigma ?? 10}
                                  onChange={(e) =>
                                    updateColorGradingV2((prev) => ({
                                      ...prev,
                                      glow: {
                                        ...(prev.glow ?? DEFAULT_COLOR_GLOW),
                                        enabled: true,
                                        radiusSigma: Number(e.target.value),
                                      },
                                    }))
                                  }
                                  className="w-20 accent-cyan-400"
                                />
                              </label>
                            </div>
                          )}
                        </div>

                        {/* COL09 Film Grain */}
                        <div className="space-y-1.5 rounded border border-white/10 bg-black/25 p-2">
                          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-purple-100">
                            <input
                              type="checkbox"
                              checked={Boolean(colorGradingV2.filmGrain?.enabled)}
                              onChange={(e) => {
                                const enabled = e.target.checked;
                                updateColorGradingV2((prev) => ({
                                  ...prev,
                                  filmGrain: {
                                    ...(prev.filmGrain ?? DEFAULT_COLOR_FILM_GRAIN),
                                    enabled,
                                  },
                                }));
                              }}
                              className="h-3.5 w-3.5 accent-cyan-400"
                            />
                            <span>COL09 · Film Grain</span>
                          </label>
                          {colorGradingV2.filmGrain?.enabled && (
                            <label className="flex items-center justify-between gap-2 text-purple-200">
                              <span>Hạt ({colorGradingV2.filmGrain.strength ?? 6})</span>
                              <input
                                type="range"
                                min={2}
                                max={14}
                                step={1}
                                value={colorGradingV2.filmGrain.strength ?? 6}
                                onChange={(e) =>
                                  updateColorGradingV2((prev) => ({
                                    ...prev,
                                    filmGrain: {
                                      ...(prev.filmGrain ?? DEFAULT_COLOR_FILM_GRAIN),
                                      enabled: true,
                                      strength: Number(e.target.value),
                                    },
                                  }))
                                }
                                className="w-20 accent-cyan-400"
                              />
                            </label>
                          )}
                        </div>
                      </div>

                      {/* COL14 HDR -> SDR Tone Mapping */}
                      <div className="space-y-1.5 rounded border border-white/10 bg-black/25 p-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-amber-200">
                            <input
                              type="checkbox"
                              checked={Boolean(colorGradingV2.hdrToSdr?.enabled)}
                              onChange={(e) => {
                                const enabled = e.target.checked;
                                updateColorGradingV2((prev) => ({
                                  ...prev,
                                  hdrToSdr: {
                                    ...(prev.hdrToSdr ?? DEFAULT_COLOR_HDR_TO_SDR),
                                    enabled,
                                  },
                                }));
                              }}
                              className="h-3.5 w-3.5 accent-amber-400"
                            />
                            <span>COL14 · Chuyển HDR → SDR (iPhone HLG/PQ)</span>
                          </label>
                          <button
                            type="button"
                            disabled={isProbingHdr || ordered.length === 0}
                            onClick={async () => {
                              const firstUrl = ordered[0]?.videoUrl;
                              if (!firstUrl) return;
                              setIsProbingHdr(true);
                              setHdrProbeStatus("Đang đọc metadata HDR...");
                              try {
                                const meta = await probeMediaViaFFmpeg(firstUrl);
                                const lbl =
                                  meta.hdrInfo?.label ??
                                  (meta.isHdr ? "HDR (BT.2020)" : "SDR (BT.709)");
                                setHdrProbeStatus(
                                  `SC-0${ordered[0].sceneNumber}: ${lbl}${meta.isHdr ? " — khuyến nghị bật HDR→SDR" : " — đã là SDR"}`
                                );
                              } catch {
                                setHdrProbeStatus("Không đọc được metadata clip.");
                              } finally {
                                setIsProbingHdr(false);
                              }
                            }}
                            className="rounded border border-amber-400/35 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-100 hover:bg-amber-500/25 disabled:opacity-50"
                          >
                            {isProbingHdr ? "Đang kiểm..." : "Kiểm tra HDR"}
                          </button>
                        </div>
                        {hdrProbeStatus && (
                          <div className="text-[10px] text-amber-200/90">{hdrProbeStatus}</div>
                        )}
                        {colorGradingV2.hdrToSdr?.enabled && (
                          <div className="flex flex-wrap items-center gap-2 text-purple-200">
                            <label className="inline-flex items-center gap-1">
                              <span>Thuật toán:</span>
                              <select
                                value={colorGradingV2.hdrToSdr.algorithm ?? "hable"}
                                onChange={(e) =>
                                  updateColorGradingV2((prev) => ({
                                    ...prev,
                                    hdrToSdr: {
                                      ...(prev.hdrToSdr ?? DEFAULT_COLOR_HDR_TO_SDR),
                                      enabled: true,
                                      algorithm: e.target.value as HdrTonemapAlgorithm,
                                    },
                                  }))
                                }
                                className="rounded border border-white/15 bg-black/40 px-1.5 py-0.5 text-white"
                              >
                                <option value="hable">Hable (Filmic)</option>
                                <option value="mobius">Mobius</option>
                                <option value="reinhard">Reinhard</option>
                              </select>
                            </label>
                            <label className="inline-flex items-center gap-1">
                              <span>Nguồn:</span>
                              <select
                                value={colorGradingV2.hdrToSdr.sourceTransfer ?? "auto"}
                                onChange={(e) =>
                                  updateColorGradingV2((prev) => ({
                                    ...prev,
                                    hdrToSdr: {
                                      ...(prev.hdrToSdr ?? DEFAULT_COLOR_HDR_TO_SDR),
                                      enabled: true,
                                      sourceTransfer: e.target.value as HdrSourceTransfer,
                                    },
                                  }))
                                }
                                className="rounded border border-white/15 bg-black/40 px-1.5 py-0.5 text-white"
                              >
                                <option value="auto">Tự nhận diện</option>
                                <option value="arib-std-b67">HLG (iPhone)</option>
                                <option value="smpte2084">PQ / HDR10</option>
                              </select>
                            </label>
                            <label className="inline-flex cursor-pointer items-center gap-1">
                              <input
                                type="checkbox"
                                checked={Boolean(colorGradingV2.hdrToSdr.forceApply)}
                                onChange={(e) =>
                                  updateColorGradingV2((prev) => ({
                                    ...prev,
                                    hdrToSdr: {
                                      ...(prev.hdrToSdr ?? DEFAULT_COLOR_HDR_TO_SDR),
                                      enabled: true,
                                      forceApply: e.target.checked,
                                    },
                                  }))
                                }
                                className="h-3 w-3 accent-amber-400"
                              />
                              <span>Ép áp dụng kể cả thiếu tag</span>
                            </label>
                          </div>
                        )}
                      </div>

                      {/* COL15 Color Match to Reference */}
                      <div className="space-y-1.5 rounded border border-white/10 bg-black/25 p-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-emerald-200">
                            <input
                              type="checkbox"
                              checked={Boolean(colorGradingV2.colorMatch?.enabled)}
                              onChange={(e) => {
                                const enabled = e.target.checked;
                                updateColorGradingV2((prev) => ({
                                  ...prev,
                                  colorMatch: {
                                    ...(prev.colorMatch ?? DEFAULT_COLOR_MATCH),
                                    enabled,
                                  },
                                }));
                              }}
                              className="h-3.5 w-3.5 accent-emerald-400"
                            />
                            <span>COL15 · Khớp màu theo ảnh/cảnh tham chiếu (Color Match)</span>
                          </label>
                          {colorGradingV2.colorMatch?.enabled && (
                            <span className="text-[10px] text-emerald-300/90">
                              Cường độ: {colorGradingV2.colorMatch.strengthPct ?? 75}%
                            </span>
                          )}
                        </div>
                        {colorGradingV2.colorMatch?.enabled && (
                          <div className="space-y-1.5 text-purple-200">
                            <div className="flex flex-wrap items-center gap-2">
                              <select
                                value={colorGradingV2.colorMatch.referenceUrl ?? ""}
                                onChange={(e) => {
                                  const url = e.target.value;
                                  const foundImg = availableStaticImages?.find((img) => img.url === url);
                                  const foundScene = ordered.find((sc) => sc.videoUrl === url);
                                  const label =
                                    foundImg?.label ??
                                    (foundScene ? `Cảnh SC-0${foundScene.sceneNumber}` : url ? "Ảnh tham chiếu" : null);
                                  updateColorGradingV2((prev) => ({
                                    ...prev,
                                    colorMatch: {
                                      ...(prev.colorMatch ?? DEFAULT_COLOR_MATCH),
                                      enabled: true,
                                      referenceUrl: url || null,
                                      referenceLabel: label,
                                      localSessionOnly: false,
                                    },
                                  }));
                                }}
                                className="min-w-[160px] flex-1 rounded border border-white/15 bg-black/40 px-2 py-1 text-[10px] text-white"
                              >
                                <option value="">-- Chọn ảnh hoặc cảnh tham chiếu --</option>
                                {ordered.map((sc) => (
                                  <option key={`sc_${sc.sceneNumber}`} value={sc.videoUrl}>
                                    Cảnh SC-0{sc.sceneNumber} (Video)
                                  </option>
                                ))}
                                {(availableStaticImages ?? []).map((img, idx) => (
                                  <option key={`img_${idx}`} value={img.url}>
                                    Ảnh: {img.label}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                disabled={isMatchingColor || !colorGradingV2.colorMatch.referenceUrl}
                                onClick={async () => {
                                  const refUrl = colorGradingV2.colorMatch?.referenceUrl;
                                  if (!refUrl) return;
                                  setIsMatchingColor(true);
                                  setColorMatchStatus("Đang lấy mẫu màu tham chiếu & các cảnh (Canvas 160px)...");
                                  try {
                                    const isVideoRef = ordered.some((s) => s.videoUrl === refUrl);
                                    const refStats = isVideoRef
                                      ? await sampleVideoColorStatsFromUrl(refUrl)
                                      : await sampleImageColorStatsFromUrl(refUrl);
                                    const strengthPct = colorGradingV2.colorMatch?.strengthPct ?? 75;
                                    const perScene: Record<number, ColorMatchAdjustment> = {};
                                    let firstAdj: ColorMatchAdjustment | null = null;
                                    for (const sc of ordered) {
                                      const scStats = await sampleVideoColorStatsFromUrl(sc.videoUrl);
                                      const adj = computeColorMatchAdjustment({
                                        target: scStats,
                                        reference: refStats,
                                        strengthPct,
                                      });
                                      perScene[sc.sceneNumber] = adj;
                                      if (!firstAdj) firstAdj = adj;
                                    }
                                    updateColorGradingV2((prev) => ({
                                      ...prev,
                                      colorMatch: {
                                        ...(prev.colorMatch ?? DEFAULT_COLOR_MATCH),
                                        enabled: true,
                                        referenceStats: refStats,
                                        perSceneAdjustments: perScene,
                                        globalAdjustment: firstAdj,
                                      },
                                    }));
                                    setColorMatchStatus(
                                      `Đã khớp màu ${ordered.length} cảnh (Luma ref ${(refStats.meanLuma * 100).toFixed(0)}%, giới hạn ±10% bảo vệ màu sản phẩm).`
                                    );
                                  } catch {
                                    setColorMatchStatus("Không lấy mẫu được màu từ nguồn tham chiếu.");
                                  } finally {
                                    setIsMatchingColor(false);
                                  }
                                }}
                                className="rounded border border-emerald-400/40 bg-emerald-500/20 px-2.5 py-1 text-[10px] font-semibold text-emerald-100 hover:bg-emerald-500/30 disabled:opacity-50"
                              >
                                {isMatchingColor ? "Đang phân tích..." : "Phân tích & Khớp màu"}
                              </button>
                            </div>
                            <label className="flex items-center justify-between gap-2">
                              <span>Cường độ khớp (0–100%):</span>
                              <input
                                type="range"
                                min={0}
                                max={100}
                                step={5}
                                value={colorGradingV2.colorMatch.strengthPct ?? 75}
                                onChange={(e) =>
                                  updateColorGradingV2((prev) => ({
                                    ...prev,
                                    colorMatch: {
                                      ...(prev.colorMatch ?? DEFAULT_COLOR_MATCH),
                                      enabled: true,
                                      strengthPct: Number(e.target.value),
                                    },
                                  }))
                                }
                                className="w-32 accent-emerald-400"
                              />
                            </label>
                            {colorMatchStatus && (
                              <div className="text-[10px] text-emerald-200/90">{colorMatchStatus}</div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* COL16 — Custom Color Preset Save/Apply/Delete */}
                    <div className="space-y-2 rounded-lg border border-white/10 bg-black/20 p-2.5 text-[10px]">
                      <div className="text-[11px] font-semibold text-purple-100">
                        COL16 · Lưu &amp; áp dụng Preset màu cá nhân
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={customColorPresetNameInput}
                          onChange={(e) =>
                            setCustomColorPresetNameInput(e.target.value)
                          }
                          placeholder="Đặt tên preset (VD: Tone Cafe Sáng)..."
                          className="min-w-[180px] flex-1 rounded-lg border border-white/15 bg-black/35 px-2.5 py-1 text-[11px] text-white placeholder:text-purple-200/45"
                        />
                        <button
                          type="button"
                          disabled={!customColorPresetNameInput.trim()}
                          onClick={handleSaveCustomColorPreset}
                          className="rounded-lg border border-violet-400/45 bg-violet-500/25 px-3 py-1 text-[11px] font-semibold text-violet-100 hover:bg-violet-500/35 disabled:opacity-40"
                        >
                          Lưu Preset màu
                        </button>
                      </div>

                      {savedCustomColorPresets.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {savedCustomColorPresets.map((sp) => (
                            <div
                              key={sp.name}
                              className="inline-flex items-center gap-1 rounded-md border border-violet-400/35 bg-violet-500/15 px-2 py-0.5 text-[10px] text-violet-100"
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  handleApplyCustomColorPreset(sp)
                                }
                                className="font-semibold hover:underline"
                                title={`Áp dụng preset "${sp.name}"`}
                              >
                                {sp.name}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleDeleteCustomColorPreset(sp.name)
                                }
                                className="ml-0.5 rounded px-1 text-rose-200 hover:bg-rose-500/25"
                                title={`Xóa preset "${sp.name}"`}
                              >
                                ×
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Reset Color V2 */}
                    <div className="flex justify-end border-t border-white/10 pt-2">
                      <button
                        type="button"
                        onClick={handleResetColorGradingV2}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/40 bg-rose-500/15 px-3 py-1.5 text-[11px] font-semibold text-rose-100 hover:bg-rose-500/25"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Đặt lại Màu V2</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Collapsible Advanced Panel (Đợt 2: Color Matching, Split-Screen 50/50, PiP) */}
          <div className="studio-dark-subcard p-3.5 text-xs">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="flex w-full items-center justify-between font-bold text-purple-100"
            >
              <span className="inline-flex items-center gap-1.5">
                <Palette className="h-4 w-4 text-pink-400" />
                Nâng cao (Đợt 2): 8 Bộ lọc màu · Split-Screen 50/50 · PiP Sản phẩm
              </span>
              {showAdvanced ? (
                <ChevronUp className="h-4 w-4 text-purple-300" />
              ) : (
                <ChevronDown className="h-4 w-4 text-purple-300" />
              )}
            </button>

            {showAdvanced && (
              <div className="mt-3 space-y-3.5 border-t border-white/10 pt-3">
                {/* 8 Color Presets (COL17 + COL18–21) */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-purple-200/80">
                    8 Bộ lọc màu &amp; độ nét vi mô (COL17 · COL18–21 — không làm sai màu vải)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {COLOR_PRESET_OPTIONS.map((cp) => (
                      <button
                        key={cp.id}
                        type="button"
                        title={cp.description}
                        onClick={() => setColorPreset(cp.id)}
                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                          colorPreset === cp.id
                            ? "border-pink-400 bg-pink-500/25 text-pink-100"
                            : "border-white/15 bg-white/5 text-purple-200/80 hover:bg-white/10"
                        }`}
                      >
                        {cp.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Split-Screen 50/50 (ref-09) */}
                {ordered.length >= 2 && (
                  <div className="space-y-2 rounded-lg border border-white/10 bg-black/20 p-2.5">
                    <label className="flex cursor-pointer items-center gap-2 font-semibold text-white">
                      <input
                        type="checkbox"
                        checked={enableSplitScreen}
                        onChange={(e) => setEnableSplitScreen(e.target.checked)}
                        className="accent-violet-500"
                      />
                      <span>Bật chế độ Split-Screen 50/50 (So sánh 2 Look song song · ref-09)</span>
                    </label>
                    {enableSplitScreen && (
                      <div className="grid gap-2 sm:grid-cols-2">
                        <div className="space-y-1">
                          <select
                            value={splitLeftIdx}
                            onChange={(e) => setSplitLeftIdx(Number(e.target.value))}
                            className="w-full rounded border border-white/15 bg-[#1b1633] px-2 py-1 text-[11px] text-white"
                          >
                            {ordered.map((c, idx) => (
                              <option key={c.sceneNumber} value={idx}>
                                Trái: Cảnh SC-0{c.sceneNumber} ({c.title})
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            value={splitLeftLabel}
                            onChange={(e) => setSplitLeftLabel(e.target.value)}
                            placeholder="Nhãn cột trái (VD: ĐI HỌC)"
                            className="w-full rounded border border-white/15 bg-black/30 px-2 py-1 text-[11px] text-white"
                          />
                        </div>
                        <div className="space-y-1">
                          <select
                            value={splitRightIdx}
                            onChange={(e) => setSplitRightIdx(Number(e.target.value))}
                            className="w-full rounded border border-white/15 bg-[#1b1633] px-2 py-1 text-[11px] text-white"
                          >
                            {ordered.map((c, idx) => (
                              <option key={c.sceneNumber} value={idx}>
                                Phải: Cảnh SC-0{c.sceneNumber} ({c.title})
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            value={splitRightLabel}
                            onChange={(e) => setSplitRightLabel(e.target.value)}
                            placeholder="Nhãn cột phải (VD: ĐI CHƠI)"
                            className="w-full rounded border border-white/15 bg-black/30 px-2 py-1 text-[11px] text-white"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Top-Left PiP Card (ref-30, 34) */}
                <div className="space-y-2 rounded-lg border border-white/10 bg-black/20 p-2.5">
                  <label className="flex cursor-pointer items-center gap-2 font-semibold text-white">
                    <input
                      type="checkbox"
                      checked={enablePip}
                      onChange={(e) => setEnablePip(e.target.checked)}
                      className="accent-amber-400"
                    />
                    <span>Ghim PiP ảnh sản phẩm / Thẻ điểm Anti-Hype góc trên trái (3.8s đầu · ref-30)</span>
                  </label>
                  {enablePip && (
                    <input
                      type="text"
                      value={pipBadgeText}
                      onChange={(e) => setPipBadgeText(e.target.value)}
                      placeholder="VD: 9,25/10 · Gọn eo hoặc Mã 87"
                      className="w-full rounded border border-white/15 bg-black/30 px-2 py-1 text-[11px] text-white"
                    />
                  )}
                </div>

                {/* V2 P1.1: Camera Motion, Keyframe & Transform per scene (CAM01..CAM05, CAM07..CAM09, CAM12 — OFF by default) */}
                <div className="space-y-2 rounded-lg border border-cyan-400/25 bg-cyan-950/20 p-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="font-semibold text-cyan-100">
                      Camera &amp; Time V2: Punch-in · Zoom · Pan · Tilt · Ken Burns · Keyframe · Xoay/Lật · Freeze Frame · Reverse · Boomerang · Time-lapse · Speed Curve (Mặc định tắt)
                    </span>
                    <span className="text-[10px] text-cyan-200/75">
                      Gom cùng 1 pass normalize · 0 token
                    </span>
                  </div>
                  <div className="space-y-2">
                    {ordered.map((clip) => {
                      const se = getSceneV2(clip.sceneNumber);
                      const isVeo =
                        clip.speakingMode === "veo_lip_sync" ||
                        briefDeliveryMode === "veo_talking_head";
                      const maxZoom = isVeo ? 1.2 : 1.3;
                      const maxPan = isVeo ? 1.15 : 1.25;
                      const maxTilt = isVeo ? 1.15 : 1.28;
                      const maxKeyframeZoom = isVeo ? 1.25 : 1.6;
                      const sceneOutDur = computeSceneBaseOutDur(
                        clip,
                        se,
                        isVeo,
                        exportQuality
                      );
                      const mode:
                        | "none"
                        | "punch_in"
                        | "zoom_in"
                        | "zoom_out"
                        | "pan"
                        | "tilt"
                        | "ken_burns"
                        | "keyframes" = se?.punchIn?.enabled
                        ? "punch_in"
                        : se?.smoothZoom?.enabled
                          ? se.smoothZoom.direction === "out"
                            ? "zoom_out"
                            : "zoom_in"
                          : se?.pan?.enabled
                            ? "pan"
                            : se?.tilt?.enabled
                              ? "tilt"
                              : se?.kenBurns?.enabled
                                ? "ken_burns"
                                : se?.keyframes?.enabled &&
                                    se.keyframes.points.length > 0
                                  ? "keyframes"
                                  : "none";

                      return (
                        <div
                          key={clip.sceneNumber}
                          className="space-y-1.5 rounded-lg border border-white/10 bg-black/25 p-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold text-white">
                              SC-0{clip.sceneNumber}: {clip.title}
                              {isVeo && (
                                <span className="ml-1.5 rounded bg-indigo-500/30 px-1 py-0.5 text-[9px] text-indigo-200">
                                  Veo ≤
                                  {mode === "pan" || mode === "tilt"
                                    ? "1.15x"
                                    : mode === "keyframes"
                                      ? "1.25x"
                                      : "1.20x"}
                                </span>
                              )}
                            </span>
                            <select
                              aria-label={`Camera V2 SC-0${clip.sceneNumber}`}
                              value={mode}
                              onChange={(e) => {
                                const val = e.target.value as typeof mode;
                                if (val === "ken_burns") {
                                  setKbImageErrors((p) => ({
                                    ...p,
                                    [clip.sceneNumber]: false,
                                  }));
                                }
                                updateSceneV2(clip.sceneNumber, (prev) => {
                                  if (val === "none") {
                                    return {
                                      ...prev,
                                      punchIn: undefined,
                                      smoothZoom: undefined,
                                      pan: undefined,
                                      tilt: undefined,
                                      kenBurns: undefined,
                                      keyframes: undefined,
                                    };
                                  }
                                  if (val === "punch_in") {
                                    return {
                                      ...prev,
                                      punchIn: {
                                        enabled: true,
                                        startSec: prev.punchIn?.startSec ?? 1.2,
                                        durationSec: prev.punchIn?.durationSec ?? 0.4,
                                        scale: Math.min(maxZoom, prev.punchIn?.scale ?? 1.15),
                                        anchor: prev.punchIn?.anchor ?? "face_upper",
                                      },
                                      smoothZoom: undefined,
                                      pan: undefined,
                                      tilt: undefined,
                                      kenBurns: undefined,
                                      keyframes: undefined,
                                    };
                                  }
                                  if (val === "pan") {
                                    return {
                                      ...prev,
                                      punchIn: undefined,
                                      smoothZoom: undefined,
                                      tilt: undefined,
                                      kenBurns: undefined,
                                      keyframes: undefined,
                                      pan: {
                                        enabled: true,
                                        direction: "left_to_right",
                                        oversampleScale: Math.min(
                                          isVeo ? 1.15 : 1.25,
                                          prev.pan?.oversampleScale ?? 1.14
                                        ),
                                      },
                                    };
                                  }
                                  if (val === "tilt") {
                                    return {
                                      ...prev,
                                      punchIn: undefined,
                                      smoothZoom: undefined,
                                      pan: undefined,
                                      kenBurns: undefined,
                                      keyframes: undefined,
                                      tilt: {
                                        enabled: true,
                                        direction: "top_to_bottom",
                                        oversampleScale: Math.min(
                                          isVeo ? 1.15 : 1.28,
                                          prev.tilt?.oversampleScale ?? 1.16
                                        ),
                                      },
                                    };
                                  }
                                  if (val === "ken_burns") {
                                    return {
                                      ...prev,
                                      punchIn: undefined,
                                      smoothZoom: undefined,
                                      pan: undefined,
                                      tilt: undefined,
                                      keyframes: undefined,
                                      kenBurns: {
                                        enabled: true,
                                        imageUrl:
                                          prev.kenBurns?.imageUrl ||
                                          availableStaticImages[0]?.url ||
                                          productThumbnailUrl ||
                                          "",
                                        imageLabel:
                                          prev.kenBurns?.imageLabel ||
                                          availableStaticImages[0]?.label ||
                                          "",
                                        preset: prev.kenBurns?.preset ?? "zoom_in_center",
                                        durationSec: prev.kenBurns?.durationSec ?? 4.0,
                                        scale: prev.kenBurns?.scale ?? 1.12,
                                      },
                                    };
                                  }
                                  if (val === "keyframes") {
                                    const seededPoints: CameraKeyframePoint[] =
                                      prev.keyframes?.points &&
                                      prev.keyframes.points.length > 0
                                        ? prev.keyframes.points
                                        : [
                                            {
                                              timeSec: 0,
                                              zoom: 1.0,
                                              x: 0.5,
                                              y: 0.5,
                                              rotationDeg: 0,
                                              opacity: 1,
                                              easing: "ease_in_out",
                                            },
                                            {
                                              timeSec: Number(
                                                Math.max(
                                                  0.5,
                                                  sceneOutDur * 0.85
                                                ).toFixed(2)
                                              ),
                                              zoom: isVeo ? 1.18 : 1.25,
                                              x: 0.35,
                                              y: 0.35,
                                              rotationDeg: 0,
                                              opacity: 1,
                                              easing: "ease_in_out",
                                            },
                                          ];
                                    return {
                                      ...prev,
                                      punchIn: undefined,
                                      smoothZoom: undefined,
                                      pan: undefined,
                                      tilt: undefined,
                                      kenBurns: undefined,
                                      keyframes: {
                                        enabled: true,
                                        enablePositionZoom:
                                          prev.keyframes?.enablePositionZoom ?? true,
                                        enableRotation: isVeo
                                          ? false
                                          : (prev.keyframes?.enableRotation ?? false),
                                        enableOpacity:
                                          prev.keyframes?.enableOpacity ?? false,
                                        points: seededPoints,
                                      },
                                    };
                                  }
                                  return {
                                    ...prev,
                                    punchIn: undefined,
                                    pan: undefined,
                                    tilt: undefined,
                                    kenBurns: undefined,
                                    keyframes: undefined,
                                    smoothZoom: {
                                      enabled: true,
                                      direction: val === "zoom_out" ? "out" : "in",
                                      scale: Math.min(maxZoom, prev.smoothZoom?.scale ?? 1.12),
                                      anchor: prev.smoothZoom?.anchor ?? "face_upper",
                                    },
                                  };
                                });
                              }}
                              className="rounded border border-white/15 bg-[#1b1633] px-2 py-1 text-[11px] text-white"
                            >
                              <option value="none">Tắt (Mặc định)</option>
                              <option value="punch_in">CAM01: Punch-in (Nhấn câu)</option>
                              <option value="zoom_in">CAM02: Smooth Zoom In</option>
                              <option value="zoom_out">CAM02: Smooth Zoom Out</option>
                              <option value="pan">CAM03: Pan ngang/dọc</option>
                              <option value="tilt">CAM04: Tilt 2D (giả lập)</option>
                              <option value="ken_burns" disabled={isVeo}>
                                CAM05: Ken Burns (Ảnh tĩnh)
                                {isVeo ? " — khóa trên cảnh thoại Veo" : ""}
                              </option>
                              <option value="keyframes">
                                CAM12: Keyframe (Vị trí · Zoom · Xoay · Độ mờ)
                              </option>
                            </select>
                          </div>

                          {mode === "punch_in" && se?.punchIn && (
                            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                              <label className="text-[10px] text-purple-200/75">
                                Mốc (giây)
                                <input
                                  type="number"
                                  min={0}
                                  max={15}
                                  step={0.1}
                                  value={se.punchIn.startSec}
                                  onChange={(e) =>
                                    updateSceneV2(clip.sceneNumber, (prev) => ({
                                      ...prev,
                                      punchIn: {
                                        ...(prev.punchIn ?? {
                                          enabled: true,
                                          startSec: 1.2,
                                          durationSec: 0.4,
                                          scale: 1.15,
                                        }),
                                        startSec: Math.max(0, Number(e.target.value) || 0),
                                      },
                                    }))
                                  }
                                  className="mt-0.5 w-full rounded border border-white/15 bg-black/40 px-1.5 py-0.5 text-[11px] text-white"
                                />
                              </label>
                              <label className="text-[10px] text-purple-200/75">
                                Thời lượng (s)
                                <input
                                  type="number"
                                  min={0.15}
                                  max={1.5}
                                  step={0.05}
                                  value={se.punchIn.durationSec}
                                  onChange={(e) =>
                                    updateSceneV2(clip.sceneNumber, (prev) => ({
                                      ...prev,
                                      punchIn: {
                                        ...(prev.punchIn ?? {
                                          enabled: true,
                                          startSec: 1.2,
                                          durationSec: 0.4,
                                          scale: 1.15,
                                        }),
                                        durationSec: Math.max(
                                          0.15,
                                          Math.min(1.5, Number(e.target.value) || 0.4)
                                        ),
                                      },
                                    }))
                                  }
                                  className="mt-0.5 w-full rounded border border-white/15 bg-black/40 px-1.5 py-0.5 text-[11px] text-white"
                                />
                              </label>
                              <label className="text-[10px] text-purple-200/75">
                                Zoom (1.05–{maxZoom}x)
                                <input
                                  type="number"
                                  min={1.05}
                                  max={maxZoom}
                                  step={0.02}
                                  value={se.punchIn.scale}
                                  onChange={(e) =>
                                    updateSceneV2(clip.sceneNumber, (prev) => ({
                                      ...prev,
                                      punchIn: {
                                        ...(prev.punchIn ?? {
                                          enabled: true,
                                          startSec: 1.2,
                                          durationSec: 0.4,
                                          scale: 1.15,
                                        }),
                                        scale: Math.max(
                                          1.05,
                                          Math.min(maxZoom, Number(e.target.value) || 1.15)
                                        ),
                                      },
                                    }))
                                  }
                                  className="mt-0.5 w-full rounded border border-white/15 bg-black/40 px-1.5 py-0.5 text-[11px] text-white"
                                />
                              </label>
                              <label className="text-[10px] text-purple-200/75">
                                Neo khung
                                <select
                                  value={se.punchIn.anchor ?? "face_upper"}
                                  onChange={(e) =>
                                    updateSceneV2(clip.sceneNumber, (prev) => ({
                                      ...prev,
                                      punchIn: {
                                        ...(prev.punchIn ?? {
                                          enabled: true,
                                          startSec: 1.2,
                                          durationSec: 0.4,
                                          scale: 1.15,
                                        }),
                                        anchor: e.target.value as CameraAnchorPreset,
                                      },
                                    }))
                                  }
                                  className="mt-0.5 w-full rounded border border-white/15 bg-[#1b1633] px-1.5 py-0.5 text-[11px] text-white"
                                >
                                  <option value="face_upper">Khuôn mặt</option>
                                  <option value="center">Chính giữa</option>
                                  {!isVeo && <option value="product_lower">Sản phẩm</option>}
                                </select>
                              </label>
                            </div>
                          )}

                          {(mode === "zoom_in" || mode === "zoom_out") && se?.smoothZoom && (
                            <div className="grid grid-cols-2 gap-1.5">
                              <label className="text-[10px] text-purple-200/75">
                                Mức Zoom (1.04–{maxZoom}x)
                                <input
                                  type="number"
                                  min={1.04}
                                  max={maxZoom}
                                  step={0.02}
                                  value={se.smoothZoom.scale}
                                  onChange={(e) =>
                                    updateSceneV2(clip.sceneNumber, (prev) => ({
                                      ...prev,
                                      smoothZoom: {
                                        ...(prev.smoothZoom ?? {
                                          enabled: true,
                                          direction: mode === "zoom_out" ? "out" : "in",
                                          scale: 1.12,
                                        }),
                                        scale: Math.max(
                                          1.04,
                                          Math.min(maxZoom, Number(e.target.value) || 1.12)
                                        ),
                                      },
                                    }))
                                  }
                                  className="mt-0.5 w-full rounded border border-white/15 bg-black/40 px-1.5 py-0.5 text-[11px] text-white"
                                />
                              </label>
                              <label className="text-[10px] text-purple-200/75">
                                Neo khung
                                <select
                                  value={se.smoothZoom.anchor ?? "face_upper"}
                                  onChange={(e) =>
                                    updateSceneV2(clip.sceneNumber, (prev) => ({
                                      ...prev,
                                      smoothZoom: {
                                        ...(prev.smoothZoom ?? {
                                          enabled: true,
                                          direction: mode === "zoom_out" ? "out" : "in",
                                          scale: 1.12,
                                        }),
                                        anchor: e.target.value as CameraAnchorPreset,
                                      },
                                    }))
                                  }
                                  className="mt-0.5 w-full rounded border border-white/15 bg-[#1b1633] px-1.5 py-0.5 text-[11px] text-white"
                                >
                                  <option value="face_upper">Khuôn mặt</option>
                                  <option value="center">Chính giữa</option>
                                  {!isVeo && <option value="product_lower">Sản phẩm</option>}
                                </select>
                              </label>
                            </div>
                          )}

                          {mode === "pan" && se?.pan && (
                            <div className="grid grid-cols-2 gap-1.5">
                              <label className="text-[10px] text-purple-200/75">
                                Hướng Pan
                                <select
                                  value={se.pan.direction}
                                  onChange={(e) =>
                                    updateSceneV2(clip.sceneNumber, (prev) => ({
                                      ...prev,
                                      pan: {
                                        ...(prev.pan ?? {
                                          enabled: true,
                                          direction: "left_to_right",
                                          oversampleScale: Math.min(maxPan, 1.14),
                                        }),
                                        direction: e.target.value as CameraPanDirection,
                                      },
                                    }))
                                  }
                                  className="mt-0.5 w-full rounded border border-white/15 bg-[#1b1633] px-1.5 py-0.5 text-[11px] text-white"
                                >
                                  <option value="left_to_right">Trái → Phải</option>
                                  <option value="right_to_left">Phải → Trái</option>
                                  <option value="top_to_bottom">Trên → Dưới</option>
                                  <option value="bottom_to_top">Dưới → Trên</option>
                                </select>
                              </label>
                              <label className="text-[10px] text-purple-200/75">
                                Biên độ oversample (1.06–{maxPan}x)
                                <input
                                  type="number"
                                  min={1.06}
                                  max={maxPan}
                                  step={0.01}
                                  value={se.pan.oversampleScale}
                                  onChange={(e) =>
                                    updateSceneV2(clip.sceneNumber, (prev) => ({
                                      ...prev,
                                      pan: {
                                        ...(prev.pan ?? {
                                          enabled: true,
                                          direction: "left_to_right",
                                          oversampleScale: Math.min(maxPan, 1.14),
                                        }),
                                        oversampleScale: Math.max(
                                          1.06,
                                          Math.min(maxPan, Number(e.target.value) || 1.14)
                                        ),
                                      },
                                    }))
                                  }
                                  className="mt-0.5 w-full rounded border border-white/15 bg-black/40 px-1.5 py-0.5 text-[11px] text-white"
                                />
                              </label>
                            </div>
                          )}

                          {mode === "tilt" && se?.tilt && (
                            <div className="space-y-1">
                              <div className="grid grid-cols-2 gap-1.5">
                                <label className="text-[10px] text-purple-200/75">
                                  Hướng Tilt 2D
                                  <select
                                    value={se.tilt.direction}
                                    onChange={(e) =>
                                      updateSceneV2(clip.sceneNumber, (prev) => ({
                                        ...prev,
                                        tilt: {
                                          ...(prev.tilt ?? {
                                            enabled: true,
                                            direction: "top_to_bottom",
                                            oversampleScale: Math.min(maxTilt, 1.16),
                                          }),
                                          direction: e.target.value as CameraTiltDirection,
                                        },
                                      }))
                                    }
                                    className="mt-0.5 w-full rounded border border-white/15 bg-[#1b1633] px-1.5 py-0.5 text-[11px] text-white"
                                  >
                                    <option value="top_to_bottom">
                                      Từ trên xuống (Mặt → Đồ)
                                    </option>
                                    <option value="bottom_to_top">
                                      Từ dưới lên (Đồ → Mặt)
                                    </option>
                                  </select>
                                </label>
                                <label className="text-[10px] text-purple-200/75">
                                  Biên độ oversample (1.08–{maxTilt}x)
                                  <input
                                    type="number"
                                    min={1.08}
                                    max={maxTilt}
                                    step={0.01}
                                    value={se.tilt.oversampleScale}
                                    onChange={(e) =>
                                      updateSceneV2(clip.sceneNumber, (prev) => ({
                                        ...prev,
                                        tilt: {
                                          ...(prev.tilt ?? {
                                            enabled: true,
                                            direction: "top_to_bottom",
                                            oversampleScale: Math.min(maxTilt, 1.16),
                                          }),
                                          oversampleScale: Math.max(
                                            1.08,
                                            Math.min(maxTilt, Number(e.target.value) || 1.16)
                                          ),
                                        },
                                      }))
                                    }
                                    className="mt-0.5 w-full rounded border border-white/15 bg-black/40 px-1.5 py-0.5 text-[11px] text-white"
                                  />
                                </label>
                              </div>
                              <p className="text-[10px] text-purple-200/60">
                                Tilt 2D giả lập bằng crop dọc, không đổi góc máy thật.
                              </p>
                            </div>
                          )}

                          {mode === "ken_burns" && se?.kenBurns && (() => {
                            const kb = se.kenBurns;
                            const matchedOpt = availableStaticImages.find(
                              (opt) => opt.url === kb.imageUrl
                            );
                            const sourceSelectValue = matchedOpt
                              ? matchedOpt.url
                              : "__custom__";
                            const isLocalBlobActive = kb.imageUrl
                              .trim()
                              .toLowerCase()
                              .startsWith("blob:");
                            const needsLocalRePick =
                              !kb.imageUrl.trim() && Boolean(kb.localSessionOnly);
                            const hasKbError =
                              !kb.imageUrl.trim() ||
                              Boolean(kbImageErrors[clip.sceneNumber]);

                            return (
                              <div className="space-y-1.5">
                                <div className="flex items-start gap-2">
                                  {kb.imageUrl.trim() ? (
                                    <img
                                      src={kb.imageUrl}
                                      alt={kb.imageLabel || `SC-0${clip.sceneNumber}`}
                                      onLoad={() =>
                                        setKbImageErrors((p) => ({
                                          ...p,
                                          [clip.sceneNumber]: false,
                                        }))
                                      }
                                      onError={() =>
                                        setKbImageErrors((p) => ({
                                          ...p,
                                          [clip.sceneNumber]: true,
                                        }))
                                      }
                                      className="h-12 w-9 shrink-0 rounded border border-white/20 bg-black/40 object-cover"
                                    />
                                  ) : (
                                    <div className="flex h-12 w-9 shrink-0 items-center justify-center rounded border border-rose-400/40 bg-rose-950/30 text-[9px] text-rose-200">
                                      Trống
                                    </div>
                                  )}

                                  <div className="min-w-0 flex-1 space-y-1">
                                    <label className="block text-[10px] text-purple-200/75">
                                      Nguồn ảnh tĩnh
                                      <select
                                        aria-label={`Nguồn ảnh Ken Burns SC-0${clip.sceneNumber}`}
                                        value={sourceSelectValue}
                                        onChange={(e) => {
                                          const val = e.target.value;
                                          setKbImageErrors((p) => ({
                                            ...p,
                                            [clip.sceneNumber]: false,
                                          }));
                                          if (val === "__custom__") {
                                            updateSceneV2(clip.sceneNumber, (prev) => ({
                                              ...prev,
                                              kenBurns: {
                                                ...(prev.kenBurns ?? kb),
                                                imageUrl: "",
                                                imageLabel: "",
                                                localSessionOnly: false,
                                              },
                                            }));
                                          } else {
                                            const chosen = availableStaticImages.find(
                                              (opt) => opt.url === val
                                            );
                                            updateSceneV2(clip.sceneNumber, (prev) => ({
                                              ...prev,
                                              kenBurns: {
                                                ...(prev.kenBurns ?? kb),
                                                imageUrl: val,
                                                imageLabel: chosen?.label ?? "",
                                                localSessionOnly: false,
                                              },
                                            }));
                                          }
                                        }}
                                        className="mt-0.5 w-full rounded border border-white/15 bg-[#1b1633] px-1.5 py-0.5 text-[11px] text-white"
                                      >
                                        {availableStaticImages.map((opt) => (
                                          <option key={opt.url} value={opt.url}>
                                            {opt.label}
                                          </option>
                                        ))}
                                        <option value="__custom__">
                                          Ảnh từ máy / URL tùy chỉnh
                                        </option>
                                      </select>
                                    </label>

                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <label className="inline-flex cursor-pointer items-center rounded border border-white/15 bg-white/5 px-1.5 py-0.5 text-[10px] text-cyan-200 hover:bg-white/10">
                                        <span>Chọn ảnh máy (local)</span>
                                        <input
                                          type="file"
                                          accept="image/*"
                                          className="hidden"
                                          onChange={(e) => {
                                            const file = e.target.files?.[0];
                                            if (!file) return;
                                            const objUrl = URL.createObjectURL(file);
                                            kbObjectUrlsRef.current.push(objUrl);
                                            setKbImageErrors((p) => ({
                                              ...p,
                                              [clip.sceneNumber]: false,
                                            }));
                                              updateSceneV2(clip.sceneNumber, (prev) => ({
                                                ...prev,
                                                kenBurns: {
                                                  ...(prev.kenBurns ?? kb),
                                                  imageUrl: objUrl,
                                                  imageLabel: file.name,
                                                  localSessionOnly: true,
                                                },
                                              }));
                                              e.target.value = "";
                                            }}
                                          />
                                        </label>
                                        <input
                                          type="text"
                                          aria-label={`URL ảnh Ken Burns SC-0${clip.sceneNumber}`}
                                          value={isLocalBlobActive ? "" : kb.imageUrl}
                                          onChange={(e) => {
                                            const nextUrl = e.target.value;
                                            setKbImageErrors((p) => ({
                                              ...p,
                                              [clip.sceneNumber]: false,
                                            }));
                                            updateSceneV2(clip.sceneNumber, (prev) => ({
                                              ...prev,
                                              kenBurns: {
                                                ...(prev.kenBurns ?? kb),
                                                imageUrl: nextUrl,
                                                imageLabel: nextUrl ? "URL tùy chỉnh" : "",
                                                localSessionOnly: false,
                                              },
                                            }));
                                          }}
                                          placeholder={
                                            isLocalBlobActive
                                              ? `Ảnh local trong phiên: ${kb.imageLabel || "local"}`
                                              : "Hoặc dán URL ảnh..."
                                          }
                                          className="min-w-0 flex-1 rounded border border-white/15 bg-black/40 px-1.5 py-0.5 text-[10px] text-white"
                                        />
                                      </div>
                                    </div>
                                  </div>

                                  {isLocalBlobActive && !hasKbError && (
                                    <div className="rounded border border-amber-400/35 bg-amber-500/15 px-2 py-1 text-[10px] text-amber-100">
                                      Ảnh chọn từ máy ({kb.imageLabel || "local"}) chỉ dùng trong phiên hiện tại (0 upload R2). Sau khi tải lại trang, cần chọn lại ảnh cho Cảnh SC-0{clip.sceneNumber}.
                                    </div>
                                  )}

                                  {hasKbError && (
                                    <div
                                      role="alert"
                                      className="rounded border border-rose-400/40 bg-rose-500/15 px-2 py-1 text-[10px] font-medium text-rose-200"
                                    >
                                      {needsLocalRePick
                                        ? `Cảnh SC-0${clip.sceneNumber}: Ảnh từ máy ở phiên trước chỉ dùng trong phiên đó — vui lòng chọn lại ảnh nguồn trước khi xuất MP4.`
                                        : `Cảnh SC-0${clip.sceneNumber}: Thiếu ảnh nguồn hoặc không tải được ảnh! Hãy chọn ảnh khác trước khi xuất MP4.`}
                                    </div>
                                  )}

                                <div className="grid grid-cols-3 gap-1.5">
                                  <label className="text-[10px] text-purple-200/75">
                                    Chuyển động
                                    <select
                                      aria-label={`Preset Ken Burns SC-0${clip.sceneNumber}`}
                                      value={kb.preset}
                                      onChange={(e) =>
                                        updateSceneV2(clip.sceneNumber, (prev) => ({
                                          ...prev,
                                          kenBurns: {
                                            ...(prev.kenBurns ?? kb),
                                            preset: e.target.value as CameraKenBurnsPreset,
                                          },
                                        }))
                                      }
                                      className="mt-0.5 w-full rounded border border-white/15 bg-[#1b1633] px-1.5 py-0.5 text-[11px] text-white"
                                    >
                                      <option value="zoom_in_center">Zoom In nhẹ</option>
                                      <option value="zoom_out_center">Zoom Out nhẹ</option>
                                      <option value="pan_left_to_right">Pan Trái → Phải</option>
                                      <option value="pan_right_to_left">Pan Phải → Trái</option>
                                      <option value="tilt_top_to_bottom">Tilt Trên → Dưới</option>
                                    </select>
                                  </label>
                                  <label className="text-[10px] text-purple-200/75">
                                    Thời lượng (1.5–12s)
                                    <input
                                      type="number"
                                      min={1.5}
                                      max={12.0}
                                      step={0.5}
                                      value={kb.durationSec}
                                      onChange={(e) =>
                                        updateSceneV2(clip.sceneNumber, (prev) => ({
                                          ...prev,
                                          kenBurns: {
                                            ...(prev.kenBurns ?? kb),
                                            durationSec: Math.max(
                                              1.5,
                                              Math.min(12.0, Number(e.target.value) || 4.0)
                                            ),
                                          },
                                        }))
                                      }
                                      className="mt-0.5 w-full rounded border border-white/15 bg-black/40 px-1.5 py-0.5 text-[11px] text-white"
                                    />
                                  </label>
                                  <label className="text-[10px] text-purple-200/75">
                                    Tỉ lệ (1.05–1.25x)
                                    <input
                                      type="number"
                                      min={1.05}
                                      max={1.25}
                                      step={0.02}
                                      value={kb.scale}
                                      onChange={(e) =>
                                        updateSceneV2(clip.sceneNumber, (prev) => ({
                                          ...prev,
                                          kenBurns: {
                                            ...(prev.kenBurns ?? kb),
                                            scale: Math.max(
                                              1.05,
                                              Math.min(1.25, Number(e.target.value) || 1.12)
                                            ),
                                          },
                                        }))
                                      }
                                      className="mt-0.5 w-full rounded border border-white/15 bg-black/40 px-1.5 py-0.5 text-[11px] text-white"
                                    />
                                  </label>
                                </div>
                              </div>
                            );
                          })()}

                          {mode === "keyframes" && se?.keyframes && (() => {
                            const kf = se.keyframes;
                            const points = kf.points;
                            const enablePositionZoom =
                              kf.enablePositionZoom !== false;
                            const rawEnableRotation =
                              kf.enableRotation ??
                              points.some((p) => (p.rotationDeg ?? 0) !== 0);
                            const enableRotation = !isVeo && rawEnableRotation;
                            const enableOpacity =
                              kf.enableOpacity ??
                              points.some((p) => (p.opacity ?? 1) < 0.999);
                            const minOpacityPct = isVeo ? 50 : 0;

                            const activeColCount =
                              3 +
                              (enablePositionZoom ? 3 : 0) +
                              (enableRotation ? 1 : 0) +
                              (enableOpacity ? 1 : 0);
                            const rowGridColsClass =
                              activeColCount === 5
                                ? "sm:grid-cols-5"
                                : activeColCount === 6
                                  ? "sm:grid-cols-6"
                                  : "sm:grid-cols-4";

                            const hasDuplicateTimestamps = (() => {
                              for (let i = 0; i < points.length; i++) {
                                for (let j = i + 1; j < points.length; j++) {
                                  if (
                                    Math.abs(
                                      points[i].timeSec - points[j].timeSec
                                    ) < 0.05
                                  ) {
                                    return true;
                                  }
                                }
                              }
                              return false;
                            })();
                            const hasOutOfRangeTimestamp = points.some(
                              (pt) => pt.timeSec > sceneOutDur + 0.01
                            );

                            const toggleChannel = (
                              channel: "positionZoom" | "rotation" | "opacity"
                            ) => {
                              if (channel === "rotation" && isVeo) return;
                              updateSceneV2(clip.sceneNumber, (prev) => {
                                const curKf = prev.keyframes;
                                if (!curKf) return prev;
                                const curPts = curKf.points ?? [];
                                const curPosZoom =
                                  curKf.enablePositionZoom !== false;
                                const curRot =
                                  !isVeo &&
                                  (curKf.enableRotation ??
                                    curPts.some(
                                      (p) => (p.rotationDeg ?? 0) !== 0
                                    ));
                                const curOpa =
                                  curKf.enableOpacity ??
                                  curPts.some((p) => (p.opacity ?? 1) < 0.999);

                                const nextPosZoom =
                                  channel === "positionZoom"
                                    ? !curPosZoom
                                    : curPosZoom;
                                const nextRot =
                                  channel === "rotation" ? !curRot : curRot;
                                const nextOpa =
                                  channel === "opacity" ? !curOpa : curOpa;

                                if (!nextPosZoom && !nextRot && !nextOpa) {
                                  return {
                                    ...prev,
                                    keyframes: undefined,
                                  };
                                }

                                return {
                                  ...prev,
                                  keyframes: {
                                    ...curKf,
                                    enabled: true,
                                    enablePositionZoom: nextPosZoom,
                                    enableRotation: nextRot,
                                    enableOpacity: nextOpa,
                                    points: curPts,
                                  },
                                };
                              });
                            };

                            const updatePoint = (
                              ptIdx: number,
                              patch: Partial<CameraKeyframePoint>
                            ) => {
                              updateSceneV2(clip.sceneNumber, (prev) => {
                                const curKf = prev.keyframes;
                                const curPts = curKf?.points ?? [];
                                const nextPts = curPts.map((pt, i) =>
                                  i === ptIdx ? { ...pt, ...patch } : pt
                                );
                                return {
                                  ...prev,
                                  keyframes: {
                                    ...(curKf ?? {}),
                                    enabled: true,
                                    points: nextPts,
                                  },
                                };
                              });
                            };

                            const addPoint = () => {
                              updateSceneV2(clip.sceneNumber, (prev) => {
                                const curKf = prev.keyframes;
                                const curPts = curKf?.points ?? [];
                                if (curPts.length >= 8) return prev;
                                const last = curPts[curPts.length - 1];
                                const nextTime = last
                                  ? Number(
                                      Math.min(
                                        sceneOutDur,
                                        Math.max(0, last.timeSec + 1.0)
                                      ).toFixed(2)
                                    )
                                  : 0;
                                const lastOpacity = last?.opacity ?? 1;
                                const clampedOpacity = Math.max(
                                  minOpacityPct / 100,
                                  Math.min(1, lastOpacity)
                                );
                                const nextPt: CameraKeyframePoint = {
                                  timeSec: nextTime,
                                  zoom: last
                                    ? Math.min(maxKeyframeZoom, last.zoom)
                                    : 1.0,
                                  x: last ? last.x : 0.5,
                                  y: last ? last.y : 0.5,
                                  rotationDeg: isVeo
                                    ? 0
                                    : (last?.rotationDeg ?? 0),
                                  opacity: clampedOpacity,
                                  easing: "ease_in_out",
                                };
                                return {
                                  ...prev,
                                  keyframes: {
                                    ...(curKf ?? {}),
                                    enabled: true,
                                    points: [...curPts, nextPt],
                                  },
                                };
                              });
                            };

                            const removePoint = (ptIdx: number) => {
                              updateSceneV2(clip.sceneNumber, (prev) => {
                                const curKf = prev.keyframes;
                                const curPts = curKf?.points ?? [];
                                const nextPts = curPts.filter(
                                  (_, i) => i !== ptIdx
                                );
                                if (nextPts.length === 0) {
                                  return {
                                    ...prev,
                                    keyframes: undefined,
                                  };
                                }
                                return {
                                  ...prev,
                                  keyframes: {
                                    ...(curKf ?? {}),
                                    enabled: true,
                                    points: nextPts,
                                  },
                                };
                              });
                            };

                            return (
                              <div className="space-y-1.5">
                                <div className="flex flex-wrap items-center justify-between gap-1.5">
                                  <p className="text-[10px] text-purple-200/70">
                                    Tác động lên lớp video cảnh (trước Hook/Caption/Watermark); giảm độ trong suốt lộ nền đen #000000; chạy sau Xoay/Lật tĩnh (CAM07–09). Mốc tính theo thời lượng đầu ra (~{sceneOutDur.toFixed(1)}s).
                                  </p>
                                  <button
                                    type="button"
                                    disabled={points.length >= 8}
                                    onClick={addPoint}
                                    className="shrink-0 rounded border border-cyan-400/40 bg-cyan-500/20 px-2 py-0.5 text-[10px] font-semibold text-cyan-100 hover:bg-cyan-500/30 disabled:opacity-40"
                                  >
                                    + Thêm mốc ({points.length}/8)
                                  </button>
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    aria-pressed={enablePositionZoom}
                                    onClick={() => toggleChannel("positionZoom")}
                                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold transition ${
                                      enablePositionZoom
                                        ? "border-cyan-400/50 bg-cyan-500/20 text-cyan-100"
                                        : "border-white/15 bg-black/30 text-purple-200/60 hover:bg-white/10"
                                    }`}
                                  >
                                    Vị trí X/Y + Zoom
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isVeo}
                                    aria-pressed={enableRotation}
                                    title={isVeo ? "Veo khóa 0°" : undefined}
                                    onClick={() => toggleChannel("rotation")}
                                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold transition ${
                                      enableRotation
                                        ? "border-cyan-400/50 bg-cyan-500/20 text-cyan-100"
                                        : "border-white/15 bg-black/30 text-purple-200/60 hover:bg-white/10"
                                    } disabled:cursor-not-allowed disabled:opacity-45`}
                                  >
                                    Góc xoay (°)
                                    {isVeo ? " · Veo khóa 0°" : ""}
                                  </button>
                                  <button
                                    type="button"
                                    aria-pressed={enableOpacity}
                                    onClick={() => toggleChannel("opacity")}
                                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold transition ${
                                      enableOpacity
                                        ? "border-cyan-400/50 bg-cyan-500/20 text-cyan-100"
                                        : "border-white/15 bg-black/30 text-purple-200/60 hover:bg-white/10"
                                    }`}
                                  >
                                    Độ trong suốt (%)
                                  </button>
                                </div>

                                <div className="space-y-1.5">
                                  {points.map((pt, ptIdx) => (
                                    <div
                                      key={ptIdx}
                                      className={`grid grid-cols-2 items-end gap-1.5 rounded border border-white/10 bg-black/30 p-1.5 ${rowGridColsClass}`}
                                    >
                                      <label className="text-[10px] text-purple-200/75">
                                        Mốc (s)
                                        <input
                                          type="number"
                                          step="0.1"
                                          min={0}
                                          max={Math.max(
                                            1,
                                            Number((sceneOutDur + 2).toFixed(1))
                                          )}
                                          value={pt.timeSec}
                                          onChange={(e) => {
                                            const raw = Number(e.target.value);
                                            updatePoint(ptIdx, {
                                              timeSec: Number.isFinite(raw)
                                                ? Math.max(0, raw)
                                                : 0,
                                            });
                                          }}
                                          className="mt-0.5 w-full rounded border border-white/15 bg-black/40 px-1.5 py-0.5 text-[11px] text-white"
                                        />
                                      </label>
                                      {enablePositionZoom && (
                                        <>
                                          <label className="text-[10px] text-purple-200/75">
                                            Zoom (×)
                                            <input
                                              type="number"
                                              step="0.05"
                                              min={1}
                                              max={maxKeyframeZoom}
                                              value={pt.zoom}
                                              onChange={(e) => {
                                                const raw = Number(
                                                  e.target.value
                                                );
                                                updatePoint(ptIdx, {
                                                  zoom: Number.isFinite(raw)
                                                    ? Math.max(
                                                        1,
                                                        Math.min(
                                                          maxKeyframeZoom,
                                                          raw
                                                        )
                                                      )
                                                    : 1,
                                                });
                                              }}
                                              className="mt-0.5 w-full rounded border border-white/15 bg-black/40 px-1.5 py-0.5 text-[11px] text-white"
                                            />
                                          </label>
                                          <label className="text-[10px] text-purple-200/75">
                                            X (%)
                                            <input
                                              type="number"
                                              step="5"
                                              min={0}
                                              max={100}
                                              value={Math.round(pt.x * 100)}
                                              onChange={(e) => {
                                                const raw = Number(
                                                  e.target.value
                                                );
                                                const pct = Number.isFinite(raw)
                                                  ? Math.max(
                                                      0,
                                                      Math.min(100, raw)
                                                    )
                                                  : 50;
                                                updatePoint(ptIdx, {
                                                  x: Number(
                                                    (pct / 100).toFixed(4)
                                                  ),
                                                });
                                              }}
                                              className="mt-0.5 w-full rounded border border-white/15 bg-black/40 px-1.5 py-0.5 text-[11px] text-white"
                                            />
                                          </label>
                                          <label className="text-[10px] text-purple-200/75">
                                            Y (%)
                                            <input
                                              type="number"
                                              step="5"
                                              min={0}
                                              max={100}
                                              value={Math.round(pt.y * 100)}
                                              onChange={(e) => {
                                                const raw = Number(
                                                  e.target.value
                                                );
                                                const pct = Number.isFinite(raw)
                                                  ? Math.max(
                                                      0,
                                                      Math.min(100, raw)
                                                    )
                                                  : 50;
                                                updatePoint(ptIdx, {
                                                  y: Number(
                                                    (pct / 100).toFixed(4)
                                                  ),
                                                });
                                              }}
                                              className="mt-0.5 w-full rounded border border-white/15 bg-black/40 px-1.5 py-0.5 text-[11px] text-white"
                                            />
                                          </label>
                                        </>
                                      )}
                                      {enableRotation && (
                                        <label className="text-[10px] text-purple-200/75">
                                          Xoay (°)
                                          <input
                                            type="number"
                                            step="1"
                                            min={-45}
                                            max={45}
                                            value={pt.rotationDeg ?? 0}
                                            onChange={(e) => {
                                              const raw = Number(
                                                e.target.value
                                              );
                                              updatePoint(ptIdx, {
                                                rotationDeg: Number.isFinite(
                                                  raw
                                                )
                                                  ? Math.max(
                                                      -45,
                                                      Math.min(45, raw)
                                                    )
                                                  : 0,
                                              });
                                            }}
                                            className="mt-0.5 w-full rounded border border-white/15 bg-black/40 px-1.5 py-0.5 text-[11px] text-white"
                                          />
                                        </label>
                                      )}
                                      {enableOpacity && (
                                        <label className="text-[10px] text-purple-200/75">
                                          Mờ (%)
                                          <input
                                            type="number"
                                            step="5"
                                            min={minOpacityPct}
                                            max={100}
                                            value={Math.round(
                                              (pt.opacity ?? 1) * 100
                                            )}
                                            onChange={(e) => {
                                              const raw = Number(
                                                e.target.value
                                              );
                                              const pct = Number.isFinite(raw)
                                                ? Math.max(
                                                    minOpacityPct,
                                                    Math.min(100, raw)
                                                  )
                                                : 100;
                                              updatePoint(ptIdx, {
                                                opacity: Number(
                                                  (pct / 100).toFixed(4)
                                                ),
                                              });
                                            }}
                                            className="mt-0.5 w-full rounded border border-white/15 bg-black/40 px-1.5 py-0.5 text-[11px] text-white"
                                          />
                                        </label>
                                      )}
                                      <label className="text-[10px] text-purple-200/75">
                                        Easing
                                        <select
                                          value={pt.easing ?? "ease_in_out"}
                                          onChange={(e) =>
                                            updatePoint(ptIdx, {
                                              easing: e.target
                                                .value as CameraKeyframeEasing,
                                            })
                                          }
                                          className="mt-0.5 w-full rounded border border-white/15 bg-[#1b1633] px-1 py-0.5 text-[11px] text-white"
                                        >
                                          <option value="linear">Tuyến tính</option>
                                          <option value="ease_in_out">
                                            Mượt đầu/cuối
                                          </option>
                                          <option value="ease_out">
                                            Chậm dần cuối
                                          </option>
                                        </select>
                                      </label>
                                      <div className="flex justify-end">
                                        <button
                                          type="button"
                                          onClick={() => removePoint(ptIdx)}
                                          className="w-full rounded border border-rose-400/35 bg-rose-500/15 px-1.5 py-1 text-[10px] font-semibold text-rose-200 hover:bg-rose-500/25"
                                        >
                                          Xóa
                                        </button>
                                      </div>
                                    </div>
                                  ))}
                                </div>

                                {points.length === 1 && (
                                  <p className="rounded border border-cyan-400/35 bg-cyan-500/15 px-2 py-1 text-[10px] text-cyan-200">
                                    Cần ít nhất 2 mốc keyframe để tạo chuyển động (1 mốc sẽ giữ nguyên khung).
                                  </p>
                                )}

                                {hasDuplicateTimestamps && (
                                  <p className="rounded border border-amber-400/35 bg-amber-500/15 px-2 py-1 text-[10px] text-amber-200">
                                    Có mốc keyframe trùng nhau (cách nhau &lt; 0,05s) — khi render sẽ tự gộp mốc sau.
                                  </p>
                                )}

                                {hasOutOfRangeTimestamp && (
                                  <p className="rounded border border-amber-400/35 bg-amber-500/15 px-2 py-1 text-[10px] text-amber-200">
                                    Có mốc vượt quá thời lượng đầu ra của cảnh (~{sceneOutDur.toFixed(1)}s) — khi render sẽ kẹp về cuối cảnh.
                                  </p>
                                )}
                              </div>
                            );
                          })()}

                          {/* CAM07–CAM09: Rotate & Flip (independent of motion dropdown, default OFF) */}
                          {(() => {
                            const rotateDeg: CameraRotateDeg =
                              se?.transform?.rotateDeg ?? 0;
                            const flipHorizontal = Boolean(
                              se?.transform?.flipHorizontal
                            );
                            const flipVertical = Boolean(
                              se?.transform?.flipVertical
                            );
                            const hasActiveTransform =
                              rotateDeg !== 0 || flipHorizontal || flipVertical;

                            const applyTransform = (patch: {
                              rotateDeg?: CameraRotateDeg;
                              flipHorizontal?: boolean;
                              flipVertical?: boolean;
                            }) => {
                              updateSceneV2(clip.sceneNumber, (prev) => {
                                const nextRotate: CameraRotateDeg =
                                  patch.rotateDeg ??
                                  prev.transform?.rotateDeg ??
                                  0;
                                const nextFlipH =
                                  patch.flipHorizontal ??
                                  Boolean(prev.transform?.flipHorizontal);
                                const nextFlipV =
                                  patch.flipVertical ??
                                  Boolean(prev.transform?.flipVertical);
                                const anyActive =
                                  nextRotate !== 0 || nextFlipH || nextFlipV;
                                return {
                                  ...prev,
                                  transform: anyActive
                                    ? {
                                        rotateDeg: nextRotate,
                                        flipHorizontal: nextFlipH,
                                        flipVertical: nextFlipV,
                                      }
                                    : undefined,
                                };
                              });
                            };

                            return (
                              <div className="space-y-1 border-t border-white/10 pt-1.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-[10px] font-medium text-purple-200/75">
                                    Xoay &amp; Lật:
                                  </span>
                                  <select
                                    aria-label={`Xoay khung hình SC-0${clip.sceneNumber}`}
                                    value={rotateDeg}
                                    onChange={(e) =>
                                      applyTransform({
                                        rotateDeg: Number(
                                          e.target.value
                                        ) as CameraRotateDeg,
                                      })
                                    }
                                    className="rounded border border-white/15 bg-[#1b1633] px-1.5 py-0.5 text-[10px] text-white"
                                  >
                                    <option value={0}>Xoay: 0° (Tắt)</option>
                                    <option value={90}>Xoay 90° (Phải)</option>
                                    <option value={180}>Xoay 180°</option>
                                    <option value={270}>Xoay 270° (Trái)</option>
                                  </select>
                                  <button
                                    type="button"
                                    aria-pressed={flipHorizontal}
                                    onClick={() =>
                                      applyTransform({
                                        flipHorizontal: !flipHorizontal,
                                      })
                                    }
                                    className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                                      flipHorizontal
                                        ? "border-amber-400 bg-amber-500/25 text-amber-100"
                                        : "border-white/15 bg-white/5 text-purple-200/80 hover:bg-white/10"
                                    }`}
                                  >
                                    Lật ngang
                                  </button>
                                  <button
                                    type="button"
                                    aria-pressed={flipVertical}
                                    onClick={() =>
                                      applyTransform({
                                        flipVertical: !flipVertical,
                                      })
                                    }
                                    className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                                      flipVertical
                                        ? "border-cyan-400 bg-cyan-500/25 text-cyan-100"
                                        : "border-white/15 bg-white/5 text-purple-200/80 hover:bg-white/10"
                                    }`}
                                  >
                                    Lật dọc
                                  </button>
                                  {hasActiveTransform && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateSceneV2(clip.sceneNumber, (prev) => ({
                                          ...prev,
                                          transform: undefined,
                                        }))
                                      }
                                      className="ml-auto rounded border border-white/15 bg-white/5 px-1.5 py-0.5 text-[10px] text-purple-200/80 hover:bg-white/10 hover:text-white"
                                    >
                                      Reset
                                    </button>
                                  )}
                                </div>

                                {flipHorizontal && (
                                  <p className="rounded border border-amber-400/35 bg-amber-500/15 px-2 py-1 text-[10px] text-amber-200">
                                    Lưu ý: Lật ngang sẽ làm đảo ngược chữ hoặc logo trên sản phẩm.
                                  </p>
                                )}

                                {rotateDeg !== 0 &&
                                  (flipHorizontal || flipVertical) && (
                                    <p className="text-[10px] text-purple-200/60">
                                      Thứ tự áp dụng: Xoay → Lật ngang → Lật dọc → Cắt khung 9:16.
                                    </p>
                                  )}
                              </div>
                            );
                          })()}

                          {/* P2.3 CAM06 Handheld Shake · CAM10 Stabilization (deshake) · CAM11 Anchor Reframe */}
                          <div className="mt-2 space-y-1.5 rounded-lg border border-cyan-400/20 bg-cyan-950/15 p-2 text-[10px]">
                            <div className="font-semibold text-cyan-200">
                              Camera Nâng Cao P2.3 (CAM06 · CAM10 · CAM11)
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <label className="inline-flex cursor-pointer items-center gap-1 text-purple-100">
                                <input
                                  type="checkbox"
                                  checked={Boolean(se?.reframe?.enabled)}
                                  onChange={(e) =>
                                    updateSceneV2(clip.sceneNumber, (prev) => ({
                                      ...prev,
                                      reframe: e.target.checked
                                        ? {
                                            ...(prev.reframe ?? DEFAULT_CAMERA_REFRAME),
                                            enabled: true,
                                          }
                                        : undefined,
                                    }))
                                  }
                                  className="h-3 w-3 accent-cyan-400"
                                />
                                <span>CAM11 · Điểm neo khung</span>
                              </label>
                              <label className="inline-flex cursor-pointer items-center gap-1 text-purple-100">
                                <input
                                  type="checkbox"
                                  checked={Boolean(se?.shake?.enabled)}
                                  onChange={(e) =>
                                    updateSceneV2(clip.sceneNumber, (prev) => ({
                                      ...prev,
                                      shake: e.target.checked
                                        ? {
                                            ...(prev.shake ?? DEFAULT_CAMERA_SHAKE),
                                            enabled: true,
                                          }
                                        : undefined,
                                    }))
                                  }
                                  className="h-3 w-3 accent-cyan-400"
                                />
                                <span>CAM06 · Rung máy nhẹ</span>
                              </label>
                              <label className="inline-flex cursor-pointer items-center gap-1 text-purple-100">
                                <input
                                  type="checkbox"
                                  checked={Boolean(se?.stabilize?.enabled)}
                                  onChange={(e) =>
                                    updateSceneV2(clip.sceneNumber, (prev) => ({
                                      ...prev,
                                      stabilize: e.target.checked
                                        ? {
                                            ...(prev.stabilize ?? DEFAULT_CAMERA_STABILIZE),
                                            enabled: true,
                                          }
                                        : undefined,
                                    }))
                                  }
                                  className="h-3 w-3 accent-amber-400"
                                />
                                <span>CAM10 · Chống rung (deshake)</span>
                              </label>
                            </div>
                            {se?.reframe?.enabled && (
                              <div className="grid grid-cols-2 gap-2 text-purple-200">
                                <label className="flex items-center justify-between gap-1">
                                  <span>Neo ngang X ({se.reframe.anchorXPct}%)</span>
                                  <input
                                    type="range"
                                    min={0}
                                    max={100}
                                    step={5}
                                    value={se.reframe.anchorXPct}
                                    onChange={(e) =>
                                      updateSceneV2(clip.sceneNumber, (prev) => ({
                                        ...prev,
                                        reframe: {
                                          ...(prev.reframe ?? DEFAULT_CAMERA_REFRAME),
                                          enabled: true,
                                          anchorXPct: Number(e.target.value),
                                        },
                                      }))
                                    }
                                    className="w-20 accent-cyan-400"
                                  />
                                </label>
                                <label className="flex items-center justify-between gap-1">
                                  <span>Neo dọc Y ({se.reframe.anchorYPct}%)</span>
                                  <input
                                    type="range"
                                    min={0}
                                    max={100}
                                    step={5}
                                    value={se.reframe.anchorYPct}
                                    onChange={(e) =>
                                      updateSceneV2(clip.sceneNumber, (prev) => ({
                                        ...prev,
                                        reframe: {
                                          ...(prev.reframe ?? DEFAULT_CAMERA_REFRAME),
                                          enabled: true,
                                          anchorYPct: Number(e.target.value),
                                        },
                                      }))
                                    }
                                    className="w-20 accent-cyan-400"
                                  />
                                </label>
                              </div>
                            )}
                            {se?.shake?.enabled && (
                              <div className="flex items-center gap-3 text-purple-200">
                                <label className="inline-flex items-center gap-1">
                                  <span>Biên độ ({Math.round((se.shake.intensity ?? 0.35) * 100)}%)</span>
                                  <input
                                    type="range"
                                    min={0.1}
                                    max={1.0}
                                    step={0.05}
                                    value={se.shake.intensity ?? 0.35}
                                    onChange={(e) =>
                                      updateSceneV2(clip.sceneNumber, (prev) => ({
                                        ...prev,
                                        shake: {
                                          ...(prev.shake ?? DEFAULT_CAMERA_SHAKE),
                                          enabled: true,
                                          intensity: Number(e.target.value),
                                        },
                                      }))
                                    }
                                    className="w-20 accent-cyan-400"
                                  />
                                </label>
                              </div>
                            )}
                            {se?.stabilize?.enabled && (
                              <div className="flex items-center gap-2 text-amber-200/90">
                                <span>Mức chống rung:</span>
                                {(["light", "medium"] as CameraStabilizeStrength[]).map((st) => (
                                  <button
                                    key={st}
                                    type="button"
                                    onClick={() =>
                                      updateSceneV2(clip.sceneNumber, (prev) => ({
                                        ...prev,
                                        stabilize: { enabled: true, strength: st },
                                      }))
                                    }
                                    className={`rounded px-1.5 py-0.5 font-semibold ${
                                      (se.stabilize?.strength ?? "light") === st
                                        ? "bg-amber-400 text-slate-950"
                                        : "border border-white/15 bg-white/5 text-purple-100"
                                    }`}
                                  >
                                    {st === "light" ? "Nhẹ" : "Vừa"}
                                  </button>
                                ))}
                                <span className="text-[9px] opacity-75">(1-pass deshake WASM)</span>
                              </div>
                            )}
                          </div>

                          {/* TIME01: Freeze Frame (independent of Camera Motion & Rotate/Flip, default OFF) */}
                          {(() => {
                            const isKenBurns = Boolean(se?.kenBurns?.enabled);
                            const ff = se?.freezeFrame;
                            const freezeEnabled = Boolean(ff?.enabled) && !isKenBurns;
                            const sceneBaseOutDur = sceneOutDur;
                            const defaultAtSec = isVeo
                              ? Number(sceneBaseOutDur.toFixed(1))
                              : Number(
                                  Math.max(0.5, sceneBaseOutDur * 0.5).toFixed(1)
                                );
                            const defaultHoldSec = isVeo ? 1.0 : 1.2;

                            const rawHold = ff?.holdSec ?? defaultHoldSec;
                            const clampedHold = Number.isFinite(rawHold)
                              ? Math.max(0.3, Math.min(3.0, rawHold))
                              : defaultHoldSec;
                            const currentAtSec = ff?.atSec ?? defaultAtSec;

                            const rawTrimStart = Number(clip.trimStartSec);
                            const trimStart =
                              Number.isFinite(rawTrimStart) && rawTrimStart > 0
                                ? rawTrimStart
                                : 0;
                            const srcDur = computeSceneSourceDur(clip);
                            const postTrimSilenceIntervals = freezeEnabled
                              ? remapSilenceIntervalsAfterTrim(
                                  se?.verifiedSilenceIntervals ?? [],
                                  {
                                    trimStartSec: trimStart,
                                    effectiveRawDurSec: srcDur,
                                    speedFactor: isVeo ? 1 : clip.speed || 1,
                                  }
                                )
                              : [];
                            const isScanningSilence = Boolean(
                              scanningSilenceMap[clip.sceneNumber]
                            );
                            const hasScannedSilence = Boolean(
                              silenceScannedMap[clip.sceneNumber]
                            );
                            const inVerifiedSilence =
                              freezeEnabled &&
                              postTrimSilenceIntervals.some(
                                (iv) =>
                                  currentAtSec >= iv.startSec + 0.05 &&
                                  currentAtSec <= iv.endSec - 0.05
                              );

                            const isAtOutOfRange =
                              freezeEnabled &&
                              currentAtSec > sceneBaseOutDur + 0.01;
                            const isHoldOutOfRange =
                              freezeEnabled &&
                              (rawHold < 0.3 || rawHold > 3.0);
                            const isVeoMidSpeech =
                              freezeEnabled &&
                              isVeo &&
                              !inVerifiedSilence &&
                              currentAtSec < sceneBaseOutDur - 0.15;

                            return (
                              <div className="space-y-1.5 border-t border-white/10 pt-1.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-[10px] font-medium text-purple-200/75">
                                    TIME01: Đóng băng khung hình (Freeze Frame)
                                  </span>
                                  <button
                                    type="button"
                                    disabled={isKenBurns}
                                    aria-pressed={freezeEnabled}
                                    aria-label={`Freeze Frame SC-0${clip.sceneNumber}`}
                                    onClick={() => {
                                      if (isKenBurns) return;
                                      const turningOff = Boolean(
                                        se?.freezeFrame?.enabled
                                      );
                                      updateSceneV2(clip.sceneNumber, (prev) => {
                                        if (prev.freezeFrame?.enabled) {
                                          return {
                                            ...prev,
                                            freezeFrame: undefined,
                                            verifiedSilenceIntervals: undefined,
                                          };
                                        }
                                        return {
                                          ...prev,
                                          freezeFrame: {
                                            enabled: true,
                                            atSec: defaultAtSec,
                                            holdSec: defaultHoldSec,
                                          },
                                        };
                                      });
                                      if (turningOff) {
                                        setSilenceScannedMap((prev) => ({
                                          ...prev,
                                          [clip.sceneNumber]: false,
                                        }));
                                      }
                                    }}
                                    className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                                      freezeEnabled
                                        ? "border-cyan-400 bg-cyan-500/25 text-cyan-100"
                                        : "border-white/15 bg-white/5 text-purple-200/80 hover:bg-white/10"
                                    }`}
                                  >
                                    {freezeEnabled ? "Bật" : "Tắt"}
                                  </button>
                                  {freezeEnabled && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        updateSceneV2(clip.sceneNumber, (prev) => ({
                                          ...prev,
                                          freezeFrame: undefined,
                                          verifiedSilenceIntervals: undefined,
                                        }));
                                        setSilenceScannedMap((prev) => ({
                                          ...prev,
                                          [clip.sceneNumber]: false,
                                        }));
                                      }}
                                      className="ml-auto rounded border border-white/15 bg-white/5 px-1.5 py-0.5 text-[10px] text-purple-200/80 hover:bg-white/10 hover:text-white"
                                    >
                                      Reset
                                    </button>
                                  )}
                                </div>

                                {isKenBurns && (
                                  <p className="text-[10px] text-purple-200/55">
                                    Ảnh tĩnh Ken Burns không cần Freeze Frame
                                  </p>
                                )}

                                {freezeEnabled && ff && (
                                  <div className="space-y-1.5">
                                    <div className="grid grid-cols-2 gap-1.5">
                                      <label className="text-[10px] text-purple-200/75">
                                        Mốc đóng băng (s)
                                        <input
                                          type="number"
                                          step="0.1"
                                          min="0"
                                          aria-label={`Mốc đóng băng SC-0${clip.sceneNumber}`}
                                          value={ff.atSec}
                                          onChange={(e) => {
                                            const raw = Number(e.target.value);
                                            updateSceneV2(
                                              clip.sceneNumber,
                                              (prev) => ({
                                                ...prev,
                                                freezeFrame: {
                                                  enabled: true,
                                                  atSec: Number.isFinite(raw)
                                                    ? Math.max(0, raw)
                                                    : 0,
                                                  holdSec:
                                                    prev.freezeFrame?.holdSec ??
                                                    defaultHoldSec,
                                                },
                                              })
                                            );
                                          }}
                                          className="mt-0.5 w-full rounded border border-white/15 bg-black/40 px-1.5 py-0.5 text-[11px] text-white"
                                        />
                                      </label>
                                      <label className="text-[10px] text-purple-200/75">
                                        Thời lượng giữ (s)
                                        <input
                                          type="number"
                                          step="0.1"
                                          min="0.3"
                                          max="3.0"
                                          aria-label={`Thời lượng giữ SC-0${clip.sceneNumber}`}
                                          value={ff.holdSec}
                                          onChange={(e) => {
                                            const raw = Number(e.target.value);
                                            updateSceneV2(
                                              clip.sceneNumber,
                                              (prev) => ({
                                                ...prev,
                                                freezeFrame: {
                                                  enabled: true,
                                                  atSec:
                                                    prev.freezeFrame?.atSec ??
                                                    defaultAtSec,
                                                  holdSec: Number.isFinite(raw)
                                                    ? Math.max(0, raw)
                                                    : 0,
                                                },
                                              })
                                            );
                                          }}
                                          className="mt-0.5 w-full rounded border border-white/15 bg-black/40 px-1.5 py-0.5 text-[11px] text-white"
                                        />
                                      </label>
                                    </div>

                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <button
                                        type="button"
                                        disabled={isScanningSilence}
                                        onClick={() =>
                                          void handleScanSceneSilence(clip)
                                        }
                                        className="rounded border border-cyan-400/45 bg-cyan-500/15 px-2 py-0.5 text-[10px] font-semibold text-cyan-100 hover:bg-cyan-500/25 disabled:cursor-wait disabled:opacity-60"
                                      >
                                        {isScanningSilence
                                          ? "Đang quét..."
                                          : "Quét khoảng lặng (AUD12)"}
                                      </button>
                                      {postTrimSilenceIntervals.length > 0 && (
                                        <>
                                          <span className="text-[10px] text-purple-200/75">
                                            AUD12 khoảng lặng sau trim:
                                          </span>
                                          {postTrimSilenceIntervals.map(
                                            (iv, ivIdx) => {
                                              const midSec = Number(
                                                (
                                                  (iv.startSec + iv.endSec) /
                                                  2
                                                ).toFixed(2)
                                              );
                                              return (
                                                <button
                                                  key={`${iv.startSec}-${iv.endSec}-${ivIdx}`}
                                                  type="button"
                                                  onClick={() =>
                                                    updateSceneV2(
                                                      clip.sceneNumber,
                                                      (prev) => ({
                                                        ...prev,
                                                        freezeFrame: {
                                                          enabled: true,
                                                          atSec: midSec,
                                                          holdSec:
                                                            prev.freezeFrame
                                                              ?.holdSec ??
                                                            defaultHoldSec,
                                                        },
                                                      })
                                                    )
                                                  }
                                                  className="rounded border border-emerald-400/40 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-100 hover:bg-emerald-500/25"
                                                >
                                                  {iv.startSec.toFixed(2)}s –{" "}
                                                  {iv.endSec.toFixed(2)}s
                                                </button>
                                              );
                                            }
                                          )}
                                        </>
                                      )}
                                      {postTrimSilenceIntervals.length === 0 &&
                                        hasScannedSilence && (
                                          <span className="text-[10px] text-purple-200/55">
                                            AUD12: Không phát hiện khoảng lặng ≥
                                            0,25s trong đoạn sau trim.
                                          </span>
                                        )}
                                    </div>

                                    <p className="text-[10px] text-cyan-200/80">
                                      {isVeoMidSpeech ? (
                                        <>
                                          Thời lượng cảnh sau Freeze: ~
                                          {sceneBaseOutDur.toFixed(1)}s (+0.0s —
                                          mốc giữa câu đang bị chặn khi render).
                                        </>
                                      ) : (
                                        <>
                                          Thời lượng cảnh sau Freeze: ~
                                          {(sceneBaseOutDur + clampedHold).toFixed(1)}
                                          s (+{clampedHold.toFixed(1)}s, các mốc cắt
                                          &amp; caption sau {ff.atSec}s sẽ tự dịch
                                          theo).
                                        </>
                                      )}
                                    </p>

                                    {isAtOutOfRange && (
                                      <p className="rounded border border-amber-400/35 bg-amber-500/15 px-2 py-1 text-[10px] text-amber-200">
                                        Mốc đóng băng vượt thời lượng cảnh sau
                                        trim/tốc độ (~{sceneBaseOutDur.toFixed(1)}
                                        s) — khi render sẽ đóng băng ở khung cuối
                                        cảnh.
                                      </p>
                                    )}

                                    {isHoldOutOfRange && (
                                      <p className="rounded border border-amber-400/35 bg-amber-500/15 px-2 py-1 text-[10px] text-amber-200">
                                        Thời lượng giữ được giới hạn trong khoảng
                                        0,3s – 3,0s khi render.
                                      </p>
                                    )}

                                    {isVeo && inVerifiedSilence && (
                                      <p className="rounded border border-emerald-400/40 bg-emerald-500/15 px-2 py-1 text-[10px] text-emerald-200">
                                        ✓ Mốc đóng băng nằm trong khoảng lặng
                                        AUD12 đã xác minh — được phép Freeze trên
                                        cảnh thoại Veo.
                                      </p>
                                    )}

                                    {isVeoMidSpeech && (
                                      <div className="flex flex-wrap items-center justify-between gap-1.5 rounded border border-amber-400/35 bg-amber-500/15 px-2 py-1 text-[10px] text-amber-200">
                                        <span>
                                          Cảnh thoại Veo 3 giữ 1.0x + Cut: chỉ cho
                                          phép Freeze Frame sau khi nói xong (cuối
                                          cảnh) hoặc trong khoảng lặng đã xác minh
                                          — mốc giữa câu sẽ bị bỏ qua khi render.
                                        </span>
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          <button
                                            type="button"
                                            disabled={isScanningSilence}
                                            onClick={() =>
                                              void handleScanSceneSilence(clip)
                                            }
                                            className="shrink-0 rounded border border-cyan-300/50 bg-cyan-500/20 px-2 py-0.5 text-[10px] font-semibold text-cyan-100 hover:bg-cyan-500/30 disabled:cursor-wait disabled:opacity-60"
                                          >
                                            {isScanningSilence
                                              ? "Đang quét..."
                                              : "Quét khoảng lặng (AUD12)"}
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              updateSceneV2(
                                                clip.sceneNumber,
                                                (prev) => ({
                                                  ...prev,
                                                  freezeFrame: {
                                                    enabled: true,
                                                    atSec: Number(
                                                      sceneBaseOutDur.toFixed(1)
                                                    ),
                                                    holdSec:
                                                      prev.freezeFrame
                                                        ?.holdSec ??
                                                      defaultHoldSec,
                                                  },
                                                })
                                              )
                                            }
                                            className="shrink-0 rounded border border-amber-300/50 bg-amber-500/25 px-2 py-0.5 text-[10px] font-semibold text-amber-100 hover:bg-amber-500/35"
                                          >
                                            Đặt về cuối cảnh
                                          </button>
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })()}

                          {/* TIME02, TIME03, TIME05 & TIME06: Speed / Time V2 (Reverse, Boomerang, Time-lapse 2x-8x & Custom Speed Curve 2-5 segments, default OFF) */}
                          {(() => {
                            const isKenBurns = mode === "ken_burns";
                            const speedV2Locked = isVeo || isKenBurns;
                            const speedV2Mode:
                              | "none"
                              | "reverse"
                              | "boomerang"
                              | "time_lapse"
                              | "speed_curve" = speedV2Locked
                              ? "none"
                              : se?.reverse?.enabled
                                ? "reverse"
                                : se?.boomerang?.enabled
                                  ? "boomerang"
                                  : se?.timeLapse?.enabled
                                    ? "time_lapse"
                                    : se?.speedCurve?.enabled
                                      ? "speed_curve"
                                      : "none";

                            const activeTimeLapse = se?.timeLapse;
                            const activeSpeedCurve = se?.speedCurve;
                            const srcDur = computeSceneSourceDur(clip);
                            const qualityLabel =
                              exportQuality === "1080p" ? "1080p30" : "720p24";
                            const targetFps = exportQuality === "1080p" ? 30 : 24;
                            const reverseOrBoomerangCap =
                              speedV2Mode === "reverse" ||
                              speedV2Mode === "boomerang"
                                ? getReverseBoomerangSourceCapSec({
                                    effect: speedV2Mode,
                                    exportQuality,
                                    deviceProfile: deviceCap.recommendedProfile,
                                  })
                                : null;
                            const boomOutDur = Number(
                              Math.max(0.4, srcDur * 2 - 1 / targetFps).toFixed(2)
                            );
                            const scenePreflightBlockers = preflightBlockers.filter(
                              (m) => m.sceneNumber === clip.sceneNumber
                            );

                            return (
                              <div className="space-y-1.5 border-t border-white/10 pt-1.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-[10px] font-medium text-purple-200/75">
                                    Speed / Time V2 (TIME02 / TIME03 / TIME05 / TIME06):
                                  </span>
                                  <select
                                    aria-label={`Speed V2 SC-0${clip.sceneNumber}`}
                                    disabled={speedV2Locked}
                                    value={speedV2Mode}
                                    onChange={(e) => {
                                      if (speedV2Locked) return;
                                      const val = e.target.value as
                                        | "none"
                                        | "reverse"
                                        | "boomerang"
                                        | "time_lapse"
                                        | "speed_curve";
                                      if (
                                        (val === "reverse" ||
                                          val === "boomerang") &&
                                        isMobileOrLite
                                      ) {
                                        return;
                                      }
                                      updateSceneV2(clip.sceneNumber, (prev) => {
                                        if (val === "none") {
                                          return {
                                            ...prev,
                                            reverse: undefined,
                                            boomerang: undefined,
                                            timeLapse: undefined,
                                            speedCurve: undefined,
                                          };
                                        }
                                        if (val === "reverse") {
                                          return {
                                            ...prev,
                                            boomerang: undefined,
                                            timeLapse: undefined,
                                            speedCurve: undefined,
                                            reverse: {
                                              enabled: true,
                                              muteAudio:
                                                prev.reverse?.muteAudio ?? true,
                                            },
                                          };
                                        }
                                        if (val === "boomerang") {
                                          return {
                                            ...prev,
                                            reverse: undefined,
                                            timeLapse: undefined,
                                            speedCurve: undefined,
                                            boomerang: {
                                              enabled: true,
                                              muteAudio:
                                                prev.boomerang?.muteAudio ?? true,
                                            },
                                          };
                                        }
                                        if (val === "time_lapse") {
                                          return {
                                            ...prev,
                                            reverse: undefined,
                                            boomerang: undefined,
                                            speedCurve: undefined,
                                            timeLapse: {
                                              enabled: true,
                                              factor: prev.timeLapse?.factor ?? 4,
                                              muteAudio:
                                                prev.timeLapse?.muteAudio ?? true,
                                            },
                                          };
                                        }
                                        const existingSegs =
                                          prev.speedCurve?.segments;
                                        const seededSegments: SpeedCurveSegment[] =
                                          existingSegs &&
                                          existingSegs.length >= 2 &&
                                          existingSegs.length <= 5
                                            ? existingSegs
                                            : SPEED_CURVE_PRESETS[1].segments.map(
                                                (seg) => ({ ...seg })
                                              );
                                        return {
                                          ...prev,
                                          reverse: undefined,
                                          boomerang: undefined,
                                          timeLapse: undefined,
                                          speedCurve: {
                                            enabled: true,
                                            preset:
                                              prev.speedCurve?.preset ??
                                              "editorial_3",
                                            segments: seededSegments,
                                            muteAudio:
                                              prev.speedCurve?.muteAudio ?? true,
                                          },
                                        };
                                      });
                                    }}
                                    className="rounded border border-white/15 bg-[#1b1633] px-1.5 py-0.5 text-[10px] text-white disabled:cursor-not-allowed disabled:opacity-45"
                                  >
                                    <option value="none">
                                      Tắt (Dùng tốc độ cơ bản)
                                    </option>
                                    <option
                                      value="reverse"
                                      disabled={
                                        isVeo ||
                                        mode === "ken_burns" ||
                                        isMobileOrLite
                                      }
                                    >
                                      TIME02: Đảo ngược (Reverse · Desktop)
                                    </option>
                                    <option
                                      value="boomerang"
                                      disabled={
                                        isVeo ||
                                        mode === "ken_burns" ||
                                        isMobileOrLite
                                      }
                                    >
                                      TIME03: Boomerang (Thuận + Ngược · Desktop)
                                    </option>
                                    <option
                                      value="time_lapse"
                                      disabled={speedV2Locked}
                                    >
                                      TIME05: Time-lapse (2× – 8×)
                                    </option>
                                    <option
                                      value="speed_curve"
                                      disabled={speedV2Locked}
                                    >
                                      TIME06: Custom Speed Curve (2 – 5 đoạn)
                                    </option>
                                  </select>

                                  {speedV2Mode === "reverse" && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateSceneV2(clip.sceneNumber, (prev) => ({
                                          ...prev,
                                          reverse: undefined,
                                        }))
                                      }
                                      className="ml-auto rounded border border-white/15 bg-white/5 px-1.5 py-0.5 text-[10px] text-purple-200/80 hover:bg-white/10 hover:text-white"
                                    >
                                      Reset
                                    </button>
                                  )}

                                  {speedV2Mode === "boomerang" && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateSceneV2(clip.sceneNumber, (prev) => ({
                                          ...prev,
                                          boomerang: undefined,
                                        }))
                                      }
                                      className="ml-auto rounded border border-white/15 bg-white/5 px-1.5 py-0.5 text-[10px] text-purple-200/80 hover:bg-white/10 hover:text-white"
                                    >
                                      Reset
                                    </button>
                                  )}

                                  {speedV2Mode === "time_lapse" && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateSceneV2(clip.sceneNumber, (prev) => ({
                                          ...prev,
                                          timeLapse: undefined,
                                        }))
                                      }
                                      className="ml-auto rounded border border-white/15 bg-white/5 px-1.5 py-0.5 text-[10px] text-purple-200/80 hover:bg-white/10 hover:text-white"
                                    >
                                      Reset
                                    </button>
                                  )}

                                  {speedV2Mode === "speed_curve" && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateSceneV2(clip.sceneNumber, (prev) => ({
                                          ...prev,
                                          speedCurve: undefined,
                                        }))
                                      }
                                      className="ml-auto rounded border border-white/15 bg-white/5 px-1.5 py-0.5 text-[10px] text-purple-200/80 hover:bg-white/10 hover:text-white"
                                    >
                                      Reset
                                    </button>
                                  )}
                                </div>

                                {isVeo && (
                                  <p className="rounded border border-indigo-400/30 bg-indigo-500/15 px-2 py-1 text-[10px] text-indigo-200">
                                    Cảnh thoại Veo 3 khóa 1.0× + Cut (chặn Reverse,
                                    Boomerang, Time-lapse &amp; Speed Curve để bảo
                                    toàn khẩu hình).
                                  </p>
                                )}

                                {!isVeo && isKenBurns && (
                                  <p className="text-[10px] text-purple-200/55">
                                    Ảnh tĩnh Ken Burns không dùng Speed V2
                                  </p>
                                )}

                                {isMobileOrLite && (
                                  <p className="text-[10px] text-purple-200/60">
                                    Reverse &amp; Boomerang tạm tắt trên Mobile/Lite (ngưỡng ứng viên 720p: Reverse 2,5s / Boomerang 2,0s chờ thử trên Safari iOS &amp; Chrome Android thật).
                                  </p>
                                )}

                                {speedV2Mode === "reverse" &&
                                  reverseOrBoomerangCap !== null && (
                                    <p className="text-[10px] text-cyan-200/85">
                                      Đoạn nguồn sau trim: ~{srcDur.toFixed(1)}s / giới hạn {reverseOrBoomerangCap}s ({qualityLabel}). Thời lượng đầu ra: ~{srcDur.toFixed(1)}s (tắt tiếng gốc mặc định).
                                    </p>
                                  )}

                                {speedV2Mode === "boomerang" &&
                                  reverseOrBoomerangCap !== null && (
                                    <p className="text-[10px] text-cyan-200/85">
                                      Đoạn nguồn sau trim: ~{srcDur.toFixed(1)}s / giới hạn {reverseOrBoomerangCap}s ({qualityLabel}). Thời lượng đầu ra Boomerang ước tính: ~{boomOutDur.toFixed(2)}s (2× nguồn − 1 frame, tắt tiếng gốc mặc định).
                                    </p>
                                  )}

                                {scenePreflightBlockers.length > 0 && (
                                  <div
                                    role="alert"
                                    className="space-y-1.5 rounded-lg border border-rose-400/45 bg-rose-500/15 p-2 text-[10px] text-rose-100"
                                  >
                                    {scenePreflightBlockers.map((msg, mIdx) => (
                                      <div key={`${msg.code}-${mIdx}`}>
                                        <p className="font-medium">{msg.message}</p>
                                        {renderPreflightBlockerActions(msg)}
                                      </div>
                                    ))}
                                  </div>
                                )}

                                {speedV2Mode === "time_lapse" &&
                                  activeTimeLapse && (
                                    <div className="space-y-1.5">
                                      <div className="flex flex-wrap items-center gap-1">
                                        {TIME_LAPSE_FACTORS.map((fac) => (
                                          <button
                                            key={fac}
                                            type="button"
                                            aria-pressed={
                                              activeTimeLapse.factor === fac
                                            }
                                            onClick={() =>
                                              updateSceneV2(
                                                clip.sceneNumber,
                                                (prev) => ({
                                                  ...prev,
                                                  timeLapse: {
                                                    enabled: true,
                                                    factor: fac,
                                                    muteAudio:
                                                      prev.timeLapse?.muteAudio ??
                                                      true,
                                                  },
                                                })
                                              )
                                            }
                                            className={`rounded border px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                                              activeTimeLapse.factor === fac
                                                ? "border-cyan-400 bg-cyan-500/25 text-cyan-100"
                                                : "border-white/15 bg-white/5 text-purple-200/80 hover:bg-white/10"
                                            }`}
                                          >
                                            {fac}×
                                          </button>
                                        ))}
                                      </div>
                                      <p className="text-[10px] text-purple-200/70">
                                        Tự động tắt tiếng gốc khi tua nhanh 2×–8×.
                                        Thời lượng sau tua: ~
                                        {sceneOutDur.toFixed(1)}s.
                                      </p>
                                    </div>
                                  )}

                                {speedV2Mode === "speed_curve" &&
                                  activeSpeedCurve &&
                                  (() => {
                                    const segments = activeSpeedCurve.segments;

                                    const hasInvalidEndRatio = segments.some(
                                      (seg, i) => {
                                        if (
                                          !Number.isFinite(seg.endRatio) ||
                                          seg.endRatio <= 0 ||
                                          seg.endRatio > 1
                                        ) {
                                          return true;
                                        }
                                        if (
                                          i > 0 &&
                                          seg.endRatio <=
                                            segments[i - 1].endRatio
                                        ) {
                                          return true;
                                        }
                                        if (
                                          i === segments.length - 1 &&
                                          Math.abs(seg.endRatio - 1.0) > 0.001
                                        ) {
                                          return true;
                                        }
                                        return false;
                                      }
                                    );

                                    const hasOutOfRangeSpeed = segments.some(
                                      (seg) =>
                                        !Number.isFinite(seg.speed) ||
                                        seg.speed < 0.5 ||
                                        seg.speed > 4.0
                                    );

                                    const updateSegment = (
                                      segIdx: number,
                                      patch: Partial<SpeedCurveSegment>
                                    ) => {
                                      updateSceneV2(clip.sceneNumber, (prev) => {
                                        const cur =
                                          prev.speedCurve?.segments ?? [];
                                        const nextSegs = cur.map((seg, i) =>
                                          i === segIdx
                                            ? { ...seg, ...patch }
                                            : seg
                                        );
                                        return {
                                          ...prev,
                                          speedCurve: {
                                            enabled: true,
                                            preset: "custom",
                                            segments: nextSegs,
                                            muteAudio:
                                              prev.speedCurve?.muteAudio ?? true,
                                          },
                                        };
                                      });
                                    };

                                    const addSegment = () => {
                                      updateSceneV2(clip.sceneNumber, (prev) => {
                                        const cur =
                                          prev.speedCurve?.segments ?? [];
                                        if (cur.length >= 5) return prev;
                                        const prevBeforeLastEnd =
                                          cur.length >= 2
                                            ? cur[cur.length - 2].endRatio
                                            : 0;
                                        const mid = Number(
                                          (
                                            (prevBeforeLastEnd + 1.0) /
                                            2
                                          ).toFixed(2)
                                        );
                                        const safeMid =
                                          mid > prevBeforeLastEnd && mid < 1.0
                                            ? mid
                                            : Number(
                                                Math.min(
                                                  0.95,
                                                  prevBeforeLastEnd + 0.05
                                                ).toFixed(2)
                                              );
                                        const nextSegs: SpeedCurveSegment[] = [
                                          ...cur.slice(0, -1),
                                          {
                                            ...cur[cur.length - 1],
                                            endRatio: safeMid,
                                          },
                                          { endRatio: 1.0, speed: 1.0 },
                                        ];
                                        return {
                                          ...prev,
                                          speedCurve: {
                                            enabled: true,
                                            preset: "custom",
                                            segments: nextSegs,
                                            muteAudio:
                                              prev.speedCurve?.muteAudio ?? true,
                                          },
                                        };
                                      });
                                    };

                                    const removeSegment = (segIdx: number) => {
                                      updateSceneV2(clip.sceneNumber, (prev) => {
                                        const cur =
                                          prev.speedCurve?.segments ?? [];
                                        if (cur.length <= 2) return prev;
                                        const filtered = cur.filter(
                                          (_, i) => i !== segIdx
                                        );
                                        const nextSegs = filtered.map(
                                          (seg, i) =>
                                            i === filtered.length - 1
                                              ? { ...seg, endRatio: 1.0 }
                                              : seg
                                        );
                                        return {
                                          ...prev,
                                          speedCurve: {
                                            enabled: true,
                                            preset: "custom",
                                            segments: nextSegs,
                                            muteAudio:
                                              prev.speedCurve?.muteAudio ?? true,
                                          },
                                        };
                                      });
                                    };

                                    return (
                                      <div className="space-y-1.5">
                                        <div className="flex flex-wrap items-center gap-1">
                                          {SPEED_CURVE_PRESETS.map((preset) => (
                                            <button
                                              key={preset.id}
                                              type="button"
                                              onClick={() =>
                                                updateSceneV2(
                                                  clip.sceneNumber,
                                                  (prev) => ({
                                                    ...prev,
                                                    speedCurve: {
                                                      enabled: true,
                                                      preset: preset.id,
                                                      segments:
                                                        preset.segments.map(
                                                          (seg) => ({ ...seg })
                                                        ),
                                                      muteAudio:
                                                        prev.speedCurve
                                                          ?.muteAudio ?? true,
                                                    },
                                                  })
                                                )
                                              }
                                              className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                                                activeSpeedCurve.preset ===
                                                preset.id
                                                  ? "border-cyan-400 bg-cyan-500/25 text-cyan-100"
                                                  : "border-white/15 bg-white/5 text-purple-200/80 hover:bg-white/10"
                                              }`}
                                            >
                                              {preset.label}
                                            </button>
                                          ))}
                                          <button
                                            type="button"
                                            disabled={segments.length >= 5}
                                            onClick={addSegment}
                                            className="ml-auto rounded border border-cyan-400/40 bg-cyan-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-100 hover:bg-cyan-500/30 disabled:opacity-40"
                                          >
                                            + Thêm đoạn ({segments.length}/5)
                                          </button>
                                        </div>

                                        <div className="space-y-1">
                                          {segments.map((seg, segIdx) => {
                                            const isLast =
                                              segIdx === segments.length - 1;
                                            const startPct =
                                              segIdx === 0
                                                ? 0
                                                : Math.round(
                                                    segments[segIdx - 1]
                                                      .endRatio * 100
                                                  );
                                            const endPct = isLast
                                              ? 100
                                              : Math.round(seg.endRatio * 100);

                                            return (
                                              <div
                                                key={segIdx}
                                                className="grid grid-cols-2 items-end gap-1.5 rounded border border-white/10 bg-black/30 p-1.5 sm:grid-cols-4"
                                              >
                                                <div className="text-[10px] font-medium text-purple-100">
                                                  Đoạn {segIdx + 1}: {startPct}% →{" "}
                                                  {endPct}%
                                                </div>
                                                <label className="text-[10px] text-purple-200/75">
                                                  Kết thúc (%)
                                                  <input
                                                    type="number"
                                                    min={1}
                                                    max={100}
                                                    step={1}
                                                    disabled={isLast}
                                                    aria-label={`Kết thúc đoạn ${segIdx + 1} SC-0${clip.sceneNumber}`}
                                                    value={endPct}
                                                    onChange={(e) => {
                                                      const raw = Number(
                                                        e.target.value
                                                      );
                                                      updateSegment(segIdx, {
                                                        endRatio: Number.isFinite(
                                                          raw
                                                        )
                                                          ? Number(
                                                              (
                                                                raw / 100
                                                              ).toFixed(4)
                                                            )
                                                          : 0,
                                                      });
                                                    }}
                                                    className="mt-0.5 w-full rounded border border-white/15 bg-black/40 px-1.5 py-0.5 text-[11px] text-white disabled:opacity-50"
                                                  />
                                                </label>
                                                <label className="text-[10px] text-purple-200/75">
                                                  Tốc độ (×)
                                                  <input
                                                    type="number"
                                                    min={0.5}
                                                    max={4.0}
                                                    step={0.1}
                                                    aria-label={`Tốc độ đoạn ${segIdx + 1} SC-0${clip.sceneNumber}`}
                                                    value={seg.speed}
                                                    onChange={(e) => {
                                                      const raw = Number(
                                                        e.target.value
                                                      );
                                                      updateSegment(segIdx, {
                                                        speed: Number.isFinite(
                                                          raw
                                                        )
                                                          ? raw
                                                          : 1,
                                                      });
                                                    }}
                                                    className="mt-0.5 w-full rounded border border-white/15 bg-black/40 px-1.5 py-0.5 text-[11px] text-white"
                                                  />
                                                </label>
                                                <div className="flex justify-end">
                                                  <button
                                                    type="button"
                                                    disabled={
                                                      segments.length <= 2
                                                    }
                                                    onClick={() =>
                                                      removeSegment(segIdx)
                                                    }
                                                    className="w-full rounded border border-rose-400/35 bg-rose-500/15 px-1.5 py-1 text-[10px] font-semibold text-rose-200 hover:bg-rose-500/25 disabled:opacity-35"
                                                  >
                                                    Xóa
                                                  </button>
                                                </div>
                                              </div>
                                            );
                                          })}
                                        </div>

                                        <p className="text-[10px] text-cyan-200/80">
                                          Thời lượng sau Speed Curve: ~
                                          {sceneOutDur.toFixed(1)}s (tắt tiếng gốc
                                          mặc định).
                                        </p>

                                        {hasInvalidEndRatio && (
                                          <p className="rounded border border-amber-400/35 bg-amber-500/15 px-2 py-1 text-[10px] text-amber-200">
                                            Mốc Kết thúc (%) của các đoạn phải
                                            tăng dần chặt (0% &lt; đoạn 1 &lt; ...
                                            &lt; 100%).
                                          </p>
                                        )}

                                        {hasOutOfRangeSpeed && (
                                          <p className="rounded border border-amber-400/35 bg-amber-500/15 px-2 py-1 text-[10px] text-amber-200">
                                            Tốc độ mỗi đoạn phải nằm trong khoảng
                                            0.5× – 4.0× (sẽ tự kẹp khi render).
                                          </p>
                                        )}
                                      </div>
                                    );
                                  })()}
                              </div>
                            );
                          })()}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Collapsible V2 P1.4 Smart Editing Panel (CUT01..CUT10 + AUD13) */}
          {(() => {
            const perSceneP14Count = sceneEffectsV2.reduce((acc, se) => {
              let c = 0;
              if ((se.jCutLeadSec ?? 0) > 0) c += 1;
              if ((se.lCutTailSec ?? 0) > 0) c += 1;
              if (se.silenceRemoval?.enabled) c += 1;
              if (se.smartJumpCut?.enabled) c += 1;
              if (se.matchCut?.enabled) c += 1;
              return acc + c;
            }, 0);
            const cutawaysList = smartEditingV2?.cutaways ?? [];
            const brollList = smartEditingV2?.brollOverlays ?? [];
            const insertList = smartEditingV2?.insertShots ?? [];
            const montageCfg = smartEditingV2?.montage;
            const loopCfg = smartEditingV2?.loopEnding;

            const activeCutawaysCount = cutawaysList.filter((c) => c.enabled).length;
            const activeBrollCount = brollList.filter((b) => b.enabled).length;
            const activeInsertsList = insertList.filter((ins) => ins.enabled);
            const totalInsertAddedSec = activeInsertsList.reduce(
              (sum, ins) =>
                sum +
                (Number.isFinite(Number(ins.durationSec))
                  ? Math.max(0.5, Math.min(5.0, Number(ins.durationSec)))
                  : 1.5),
              0
            );
            const activeP14Count =
              perSceneP14Count +
              activeCutawaysCount +
              activeBrollCount +
              activeInsertsList.length +
              (montageCfg?.enabled ? 1 : 0) +
              (loopCfg?.enabled ? 1 : 0);

            const projectVideoClips = ordered.filter((s) => Boolean(s.videoUrl));
            const defaultClipUrl = projectVideoClips[0]?.videoUrl ?? "";
            const defaultClipLabel = projectVideoClips[0]
              ? `SC-0${projectVideoClips[0].sceneNumber} · ${projectVideoClips[0].title}`
              : "";

            const createLocalVideoUrl = (file: File): string => {
              const url = URL.createObjectURL(file);
              kbObjectUrlsRef.current.push(url);
              return url;
            };

            const effectiveMontageOrder =
              montageCfg?.sceneOrder && montageCfg.sceneOrder.length > 0
                ? montageCfg.sceneOrder
                : ordered.map((s) => s.sceneNumber);

            return (
              <div className="studio-dark-subcard p-3.5 text-xs">
                <button
                  type="button"
                  onClick={() => setShowSmartEditing((v) => !v)}
                  className="flex w-full items-center justify-between gap-2 font-bold text-purple-100"
                >
                  <span className="inline-flex flex-wrap items-center gap-1.5 text-left">
                    <Film className="h-4 w-4 text-cyan-400" />
                    <span>
                      Dựng cảnh thông minh V2 (J/L-Cut · B-roll · Jump Cut · Montage · Loop)
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                        activeP14Count > 0
                          ? "border-cyan-400/50 bg-cyan-500/20 text-cyan-100"
                          : "border-white/15 bg-white/5 text-purple-200/65"
                      }`}
                    >
                      {activeP14Count > 0
                        ? `Đang bật ${activeP14Count} mục`
                        : "Mặc định Tắt"}
                    </span>
                  </span>
                  {showSmartEditing ? (
                    <ChevronUp className="h-4 w-4 shrink-0 text-purple-300" />
                  ) : (
                    <ChevronDown className="h-4 w-4 shrink-0 text-purple-300" />
                  )}
                </button>

                {showSmartEditing && (
                  <div className="mt-3 space-y-4 border-t border-white/10 pt-3">
                    {/* 1. Per-Scene Smart Cuts (CUT03, CUT04, AUD13, CUT01, CUT02) */}
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-cyan-200">
                          1. Cắt thông minh theo từng cảnh (CUT03 J-Cut · CUT04 L-Cut · AUD13 · CUT01 · CUT02)
                        </span>
                        <span className="text-[10px] text-purple-200/65">
                          AUD13 &amp; CUT01 dùng khoảng lặng AUD12 · giữ 0.12s nhịp thở &amp; 0.80s đuôi câu
                        </span>
                      </div>

                      <div className="space-y-2">
                        {ordered.map((clip, idx) => {
                          const se = getSceneV2(clip.sceneNumber);
                          const jCutVal = se?.jCutLeadSec ?? 0;
                          const lCutVal = se?.lCutTailSec ?? 0;
                          const trimStartNum = Number(clip.trimStartSec);
                          const hasLeadingHandle =
                            Number.isFinite(trimStartNum) && trimStartNum > 0;
                          const silenceRem = se?.silenceRemoval;
                          const jumpCut = se?.smartJumpCut;
                          const matchCut = se?.matchCut;
                          const verifiedIntervals =
                            se?.verifiedSilenceIntervals ?? [];
                          const isScanning = Boolean(
                            scanningSilenceMap[clip.sceneNumber]
                          );
                          const wasScanned = Boolean(
                            silenceScannedMap[clip.sceneNumber] ||
                              verifiedIntervals.length > 0
                          );

                          return (
                            <div
                              key={`p14-scene-${clip.sceneNumber}`}
                              className="space-y-2 rounded-xl border border-white/10 bg-black/25 p-2.5"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-[11px] font-bold text-white">
                                  #{idx + 1} · SC-0{clip.sceneNumber}: {clip.title}
                                </span>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    aria-pressed={Boolean(silenceRem?.enabled)}
                                    onClick={() =>
                                      updateSceneV2(clip.sceneNumber, (prev) => ({
                                        ...prev,
                                        silenceRemoval: prev.silenceRemoval?.enabled
                                          ? { ...prev.silenceRemoval, enabled: false }
                                          : {
                                              enabled: true,
                                              minSilenceSec:
                                                prev.silenceRemoval?.minSilenceSec ?? 0.6,
                                              breathBufferSec:
                                                prev.silenceRemoval?.breathBufferSec ?? 0.12,
                                              preserveTailSec:
                                                prev.silenceRemoval?.preserveTailSec ?? 0.8,
                                            },
                                      }))
                                    }
                                    className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                                      silenceRem?.enabled
                                        ? "border-emerald-400 bg-emerald-500/25 text-emerald-100"
                                        : "border-white/15 bg-white/5 text-purple-200/75 hover:bg-white/10"
                                    }`}
                                  >
                                    AUD13 Cắt lặng: {silenceRem?.enabled ? "Bật" : "Tắt"}
                                  </button>
                                  <button
                                    type="button"
                                    aria-pressed={Boolean(jumpCut?.enabled)}
                                    onClick={() =>
                                      updateSceneV2(clip.sceneNumber, (prev) => ({
                                        ...prev,
                                        smartJumpCut: prev.smartJumpCut?.enabled
                                          ? { ...prev.smartJumpCut, enabled: false }
                                          : {
                                              enabled: true,
                                              minSilenceSec:
                                                prev.smartJumpCut?.minSilenceSec ?? 0.6,
                                              punchInScale:
                                                prev.smartJumpCut?.punchInScale ?? 1.06,
                                              breathBufferSec:
                                                prev.smartJumpCut?.breathBufferSec ?? 0.12,
                                              preserveTailSec:
                                                prev.smartJumpCut?.preserveTailSec ?? 0.8,
                                            },
                                      }))
                                    }
                                    className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                                      jumpCut?.enabled
                                        ? "border-cyan-400 bg-cyan-500/25 text-cyan-100"
                                        : "border-white/15 bg-white/5 text-purple-200/75 hover:bg-white/10"
                                    }`}
                                  >
                                    CUT01 Jump Cut: {jumpCut?.enabled ? "Bật" : "Tắt"}
                                  </button>
                                  <button
                                    type="button"
                                    aria-pressed={Boolean(matchCut?.enabled)}
                                    onClick={() =>
                                      updateSceneV2(clip.sceneNumber, (prev) => ({
                                        ...prev,
                                        matchCut: prev.matchCut?.enabled
                                          ? { ...prev.matchCut, enabled: false }
                                          : {
                                              enabled: true,
                                              anchorSec: prev.matchCut?.anchorSec ?? 0,
                                              cueLabel: prev.matchCut?.cueLabel ?? "",
                                              targetSceneNumber:
                                                prev.matchCut?.targetSceneNumber ??
                                                ordered[idx + 1]?.sceneNumber,
                                            },
                                      }))
                                    }
                                    className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                                      matchCut?.enabled
                                        ? "border-violet-400 bg-violet-500/25 text-violet-100"
                                        : "border-white/15 bg-white/5 text-purple-200/75 hover:bg-white/10"
                                    }`}
                                  >
                                    CUT02 Match Cut: {matchCut?.enabled ? "Bật" : "Tắt"}
                                  </button>
                                </div>
                              </div>

                              {/* CUT03 J-Cut & CUT04 L-Cut sliders */}
                              <div className="grid gap-2 sm:grid-cols-2">
                                <div className="rounded-lg border border-white/10 bg-black/20 p-2">
                                  <div className="flex items-center justify-between text-[10px] text-purple-200/80">
                                    <span>CUT03 · J-Cut (tiếng vào trước)</span>
                                    <span className="font-semibold text-cyan-200">
                                      {jCutVal.toFixed(1)}s
                                    </span>
                                  </div>
                                  <div className="mt-1 flex items-center gap-2">
                                    <input
                                      type="range"
                                      min={0}
                                      max={2}
                                      step={0.1}
                                      value={jCutVal}
                                      onChange={(e) => {
                                        const val = Math.max(
                                          0,
                                          Math.min(2, Number(e.target.value) || 0)
                                        );
                                        updateSceneV2(clip.sceneNumber, (prev) => ({
                                          ...prev,
                                          jCutLeadSec: val > 0 ? Number(val.toFixed(2)) : undefined,
                                        }));
                                      }}
                                      className="flex-1 accent-cyan-400"
                                    />
                                    <input
                                      type="number"
                                      min={0}
                                      max={2}
                                      step={0.1}
                                      value={jCutVal}
                                      onChange={(e) => {
                                        const raw = Number(e.target.value);
                                        const val = Number.isFinite(raw)
                                          ? Math.max(0, Math.min(2, raw))
                                          : 0;
                                        updateSceneV2(clip.sceneNumber, (prev) => ({
                                          ...prev,
                                          jCutLeadSec: val > 0 ? Number(val.toFixed(2)) : undefined,
                                        }));
                                      }}
                                      className="w-14 rounded border border-white/15 bg-black/40 px-1.5 py-0.5 text-center text-[11px] text-white"
                                    />
                                  </div>
                                  {jCutVal > 0 && !hasLeadingHandle && (
                                    <p className="mt-1 rounded border border-amber-400/40 bg-amber-500/15 px-1.5 py-1 text-[10px] text-amber-200">
                                      Thiếu đoạn dư đầu clip (trimStart=0s) — J-Cut sẽ tự giới hạn về 0.00s
                                    </p>
                                  )}
                                </div>

                                <div className="rounded-lg border border-white/10 bg-black/20 p-2">
                                  <div className="flex items-center justify-between text-[10px] text-purple-200/80">
                                    <span>CUT04 · L-Cut (tiếng kéo sang cảnh sau)</span>
                                    <span className="font-semibold text-cyan-200">
                                      {lCutVal.toFixed(1)}s
                                    </span>
                                  </div>
                                  <div className="mt-1 flex items-center gap-2">
                                    <input
                                      type="range"
                                      min={0}
                                      max={2}
                                      step={0.1}
                                      value={lCutVal}
                                      onChange={(e) => {
                                        const val = Math.max(
                                          0,
                                          Math.min(2, Number(e.target.value) || 0)
                                        );
                                        updateSceneV2(clip.sceneNumber, (prev) => ({
                                          ...prev,
                                          lCutTailSec: val > 0 ? Number(val.toFixed(2)) : undefined,
                                        }));
                                      }}
                                      className="flex-1 accent-cyan-400"
                                    />
                                    <input
                                      type="number"
                                      min={0}
                                      max={2}
                                      step={0.1}
                                      value={lCutVal}
                                      onChange={(e) => {
                                        const raw = Number(e.target.value);
                                        const val = Number.isFinite(raw)
                                          ? Math.max(0, Math.min(2, raw))
                                          : 0;
                                        updateSceneV2(clip.sceneNumber, (prev) => ({
                                          ...prev,
                                          lCutTailSec: val > 0 ? Number(val.toFixed(2)) : undefined,
                                        }));
                                      }}
                                      className="w-14 rounded border border-white/15 bg-black/40 px-1.5 py-0.5 text-center text-[11px] text-white"
                                    />
                                  </div>
                                  {lCutVal > 0 && idx === ordered.length - 1 && (
                                    <p className="mt-1 text-[10px] text-amber-200/90">
                                      Cảnh cuối không có cảnh kế tiếp để nối L-Cut.
                                    </p>
                                  )}
                                </div>
                              </div>

                              {/* AUD13 & CUT01 details */}
                              {(silenceRem?.enabled || jumpCut?.enabled) && (
                                <div className="space-y-2 rounded-lg border border-emerald-400/25 bg-emerald-500/10 p-2 text-[10px]">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="text-emerald-100">
                                      Dùng khoảng lặng đã xác minh (AUD12), luôn giữ{" "}
                                      <strong>0.12s</strong> nhịp thở &amp;{" "}
                                      <strong>0.80s</strong> đuôi câu.
                                    </span>
                                    <button
                                      type="button"
                                      disabled={isScanning}
                                      onClick={() => void handleScanSceneSilence(clip)}
                                      className="rounded border border-emerald-400/50 bg-emerald-500/25 px-2 py-0.5 text-[10px] font-semibold text-emerald-50 hover:bg-emerald-500/35 disabled:opacity-50"
                                    >
                                      {isScanning
                                        ? "Đang quét AUD12..."
                                        : wasScanned
                                          ? `Quét lại (${verifiedIntervals.length} khoảng lặng)`
                                          : "Quét khoảng lặng AUD12"}
                                    </button>
                                  </div>
                                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                                    <label className="text-purple-200/80">
                                      Lặng tối thiểu (s)
                                      <input
                                        type="number"
                                        min={0.4}
                                        max={2.0}
                                        step={0.1}
                                        value={
                                          jumpCut?.enabled
                                            ? (jumpCut.minSilenceSec ?? 0.6)
                                            : (silenceRem?.minSilenceSec ?? 0.6)
                                        }
                                        onChange={(e) => {
                                          const raw = Number(e.target.value);
                                          const clamped = Number.isFinite(raw)
                                            ? Math.max(0.4, Math.min(2.0, Number(raw.toFixed(2))))
                                            : 0.6;
                                          updateSceneV2(clip.sceneNumber, (prev) => ({
                                            ...prev,
                                            ...(prev.silenceRemoval?.enabled
                                              ? {
                                                  silenceRemoval: {
                                                    ...prev.silenceRemoval,
                                                    minSilenceSec: clamped,
                                                  },
                                                }
                                              : {}),
                                            ...(prev.smartJumpCut?.enabled
                                              ? {
                                                  smartJumpCut: {
                                                    ...prev.smartJumpCut,
                                                    minSilenceSec: clamped,
                                                  },
                                                }
                                              : {}),
                                          }));
                                        }}
                                        className="mt-0.5 w-full rounded border border-white/15 bg-black/40 px-1.5 py-0.5 text-[11px] text-white"
                                      />
                                    </label>
                                    <label className="text-purple-200/80">
                                      Đệm nhịp thở (s)
                                      <input
                                        type="number"
                                        min={0.08}
                                        max={0.3}
                                        step={0.02}
                                        value={
                                          jumpCut?.enabled
                                            ? (jumpCut.breathBufferSec ?? 0.12)
                                            : (silenceRem?.breathBufferSec ?? 0.12)
                                        }
                                        onChange={(e) => {
                                          const raw = Number(e.target.value);
                                          const clamped = Number.isFinite(raw)
                                            ? Math.max(0.08, Math.min(0.3, Number(raw.toFixed(2))))
                                            : 0.12;
                                          updateSceneV2(clip.sceneNumber, (prev) => ({
                                            ...prev,
                                            ...(prev.silenceRemoval?.enabled
                                              ? {
                                                  silenceRemoval: {
                                                    ...prev.silenceRemoval,
                                                    breathBufferSec: clamped,
                                                  },
                                                }
                                              : {}),
                                            ...(prev.smartJumpCut?.enabled
                                              ? {
                                                  smartJumpCut: {
                                                    ...prev.smartJumpCut,
                                                    breathBufferSec: clamped,
                                                  },
                                                }
                                              : {}),
                                          }));
                                        }}
                                        className="mt-0.5 w-full rounded border border-white/15 bg-black/40 px-1.5 py-0.5 text-[11px] text-white"
                                      />
                                    </label>
                                    <label className="text-purple-200/80">
                                      Giữ đuôi clip (s)
                                      <input
                                        type="number"
                                        min={0.5}
                                        max={1.5}
                                        step={0.05}
                                        value={
                                          jumpCut?.enabled
                                            ? (jumpCut.preserveTailSec ?? 0.8)
                                            : (silenceRem?.preserveTailSec ?? 0.8)
                                        }
                                        onChange={(e) => {
                                          const raw = Number(e.target.value);
                                          const clamped = Number.isFinite(raw)
                                            ? Math.max(0.5, Math.min(1.5, Number(raw.toFixed(2))))
                                            : 0.8;
                                          updateSceneV2(clip.sceneNumber, (prev) => ({
                                            ...prev,
                                            ...(prev.silenceRemoval?.enabled
                                              ? {
                                                  silenceRemoval: {
                                                    ...prev.silenceRemoval,
                                                    preserveTailSec: clamped,
                                                  },
                                                }
                                              : {}),
                                            ...(prev.smartJumpCut?.enabled
                                              ? {
                                                  smartJumpCut: {
                                                    ...prev.smartJumpCut,
                                                    preserveTailSec: clamped,
                                                  },
                                                }
                                              : {}),
                                          }));
                                        }}
                                        className="mt-0.5 w-full rounded border border-white/15 bg-black/40 px-1.5 py-0.5 text-[11px] text-white"
                                      />
                                    </label>
                                    {jumpCut?.enabled && (
                                      <label className="text-cyan-200/90">
                                        Punch-in Jump Cut (×)
                                        <input
                                          type="number"
                                          min={1.03}
                                          max={1.12}
                                          step={0.01}
                                          value={jumpCut.punchInScale ?? 1.06}
                                          onChange={(e) => {
                                            const raw = Number(e.target.value);
                                            const clamped = Number.isFinite(raw)
                                              ? Math.max(1.03, Math.min(1.12, Number(raw.toFixed(2))))
                                              : 1.06;
                                            updateSceneV2(clip.sceneNumber, (prev) => ({
                                              ...prev,
                                              smartJumpCut: {
                                                enabled: true,
                                                minSilenceSec:
                                                  prev.smartJumpCut?.minSilenceSec ?? 0.6,
                                                breathBufferSec:
                                                  prev.smartJumpCut?.breathBufferSec ?? 0.12,
                                                preserveTailSec:
                                                  prev.smartJumpCut?.preserveTailSec ?? 0.8,
                                                punchInScale: clamped,
                                              },
                                            }));
                                          }}
                                          className="mt-0.5 w-full rounded border border-cyan-400/35 bg-black/40 px-1.5 py-0.5 text-[11px] text-white"
                                        />
                                      </label>
                                    )}
                                  </div>
                                </div>
                              )}

                              {/* CUT02 Match Cut Metadata */}
                              {matchCut?.enabled && (
                                <div className="grid gap-2 rounded-lg border border-violet-400/25 bg-violet-500/10 p-2 text-[10px] sm:grid-cols-3">
                                  <label className="text-purple-200/80">
                                    Mốc khớp (giây)
                                    <input
                                      type="number"
                                      min={0}
                                      step={0.1}
                                      value={matchCut.anchorSec ?? 0}
                                      onChange={(e) => {
                                        const raw = Number(e.target.value);
                                        updateSceneV2(clip.sceneNumber, (prev) => ({
                                          ...prev,
                                          matchCut: {
                                            enabled: true,
                                            anchorSec:
                                              Number.isFinite(raw) && raw >= 0 ? raw : 0,
                                            cueLabel: prev.matchCut?.cueLabel ?? "",
                                            targetSceneNumber:
                                              prev.matchCut?.targetSceneNumber,
                                          },
                                        }));
                                      }}
                                      className="mt-0.5 w-full rounded border border-white/15 bg-black/40 px-1.5 py-1 text-[11px] text-white"
                                    />
                                  </label>
                                  <label className="text-purple-200/80">
                                    Nhãn động tác / Cue
                                    <input
                                      type="text"
                                      value={matchCut.cueLabel ?? ""}
                                      placeholder="vd: xoay hông, chạm cổ áo..."
                                      onChange={(e) =>
                                        updateSceneV2(clip.sceneNumber, (prev) => ({
                                          ...prev,
                                          matchCut: {
                                            enabled: true,
                                            anchorSec: prev.matchCut?.anchorSec ?? 0,
                                            cueLabel: e.target.value,
                                            targetSceneNumber:
                                              prev.matchCut?.targetSceneNumber,
                                          },
                                        }))
                                      }
                                      className="mt-0.5 w-full rounded border border-white/15 bg-black/40 px-1.5 py-1 text-[11px] text-white"
                                    />
                                  </label>
                                  <label className="text-purple-200/80">
                                    Nối sang cảnh
                                    <select
                                      value={matchCut.targetSceneNumber ?? ""}
                                      onChange={(e) => {
                                        const val = e.target.value
                                          ? Number(e.target.value)
                                          : undefined;
                                        updateSceneV2(clip.sceneNumber, (prev) => ({
                                          ...prev,
                                          matchCut: {
                                            enabled: true,
                                            anchorSec: prev.matchCut?.anchorSec ?? 0,
                                            cueLabel: prev.matchCut?.cueLabel ?? "",
                                            targetSceneNumber: val,
                                          },
                                        }));
                                      }}
                                      className="mt-0.5 w-full rounded border border-white/15 bg-[#1b1633] px-1.5 py-1 text-[11px] text-white"
                                    >
                                      <option value="">— Chưa chọn —</option>
                                      {ordered.map((opt) => (
                                        <option
                                          key={`mc-opt-${opt.sceneNumber}`}
                                          value={opt.sceneNumber}
                                        >
                                          SC-0{opt.sceneNumber} · {opt.title}
                                        </option>
                                      ))}
                                    </select>
                                  </label>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* 2. Timeline Visual Inserts & Overlays (CUT05, CUT06, CUT07, CUT09) */}
                    <div className="space-y-3 border-t border-white/10 pt-3">
                      <div className="text-[11px] font-bold text-cyan-200">
                        2. Chèn hình &amp; lớp phủ trên Timeline (CUT05 Cutaway · CUT06 B-roll · CUT07 Reaction · CUT09 Insert Shot)
                      </div>

                      {/* CUT05 Cutaway & CUT07 Reaction */}
                      <div className="space-y-2 rounded-xl border border-white/10 bg-black/20 p-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-purple-100">
                            CUT05 Cutaway &amp; CUT07 Reaction ({activeCutawaysCount}/{cutawaysList.length})
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const nextItem: CutawayClipConfig = {
                                id: makeSmartEditId("cut"),
                                enabled: true,
                                kind: "cutaway",
                                sourceUrl: defaultClipUrl,
                                sourceLabel: defaultClipLabel,
                                atProjectSec: 2,
                                durationSec: 1.5,
                                audioMode: "mute",
                                reactionGainPct: 60,
                              };
                              updateSmartEditingV2((prev) => ({
                                ...(prev ?? {}),
                                cutaways: [...(prev?.cutaways ?? []), nextItem],
                              }));
                            }}
                            className="inline-flex items-center gap-1 rounded-md border border-cyan-400/40 bg-cyan-500/20 px-2 py-0.5 text-[10px] font-semibold text-cyan-100 hover:bg-cyan-500/30"
                          >
                            <Plus className="h-3 w-3" />
                            <span>Thêm Cutaway / Reaction</span>
                          </button>
                        </div>

                        {cutawaysList.length === 0 ? (
                          <p className="text-[10px] text-purple-200/55">
                            Chưa có Cutaway / Reaction nào. Chèn cảnh cắt hình hoặc biểu cảm trong khi tiếng A-roll vẫn chạy liên tục.
                          </p>
                        ) : (
                          <div className="space-y-2">
                            {cutawaysList.map((item) => {
                              const updateItem = (patch: Partial<CutawayClipConfig>) => {
                                updateSmartEditingV2((prev) => ({
                                  ...(prev ?? {}),
                                  cutaways: (prev?.cutaways ?? []).map((c) =>
                                    c.id === item.id ? { ...c, ...patch } : c
                                  ),
                                }));
                              };
                              const isProjectUrl = projectVideoClips.some(
                                (p) => p.videoUrl === item.sourceUrl
                              );
                              return (
                                <div
                                  key={item.id}
                                  className="space-y-1.5 rounded-lg border border-white/10 bg-black/30 p-2 text-[10px]"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                      <label className="inline-flex cursor-pointer items-center gap-1 font-semibold text-white">
                                        <input
                                          type="checkbox"
                                          checked={item.enabled}
                                          onChange={(e) =>
                                            updateItem({ enabled: e.target.checked })
                                          }
                                          className="accent-cyan-400"
                                        />
                                        <span>Bật</span>
                                      </label>
                                      <select
                                        value={item.kind}
                                        onChange={(e) => {
                                          const nextKind = e.target.value as CutawayKind;
                                          updateItem({
                                            kind: nextKind,
                                            audioMode:
                                              nextKind === "cutaway"
                                                ? "mute"
                                                : (item.audioMode ?? "mute"),
                                          });
                                        }}
                                        className="rounded border border-white/15 bg-[#1b1633] px-1.5 py-0.5 text-[10px] text-white"
                                      >
                                        <option value="cutaway">CUT05 · Cutaway</option>
                                        <option value="reaction">CUT07 · Reaction</option>
                                      </select>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateSmartEditingV2((prev) => ({
                                          ...(prev ?? {}),
                                          cutaways: (prev?.cutaways ?? []).filter(
                                            (c) => c.id !== item.id
                                          ),
                                        }))
                                      }
                                      className="rounded border border-rose-400/35 bg-rose-500/15 px-1.5 py-0.5 text-[10px] text-rose-200 hover:bg-rose-500/25"
                                    >
                                      Xóa
                                    </button>
                                  </div>

                                  <div className="grid gap-1.5 sm:grid-cols-4">
                                    <div className="sm:col-span-2">
                                      <span className="text-purple-200/75">Clip nguồn</span>
                                      <div className="mt-0.5 flex items-center gap-1">
                                        <select
                                          value={isProjectUrl ? item.sourceUrl : ""}
                                          onChange={(e) => {
                                            const chosen = projectVideoClips.find(
                                              (p) => p.videoUrl === e.target.value
                                            );
                                            updateItem({
                                              sourceUrl: e.target.value,
                                              sourceLabel: chosen
                                                ? `SC-0${chosen.sceneNumber} · ${chosen.title}`
                                                : "",
                                              localSessionOnly: false,
                                            });
                                          }}
                                          className="min-w-0 flex-1 rounded border border-white/15 bg-[#1b1633] px-1.5 py-1 text-[10px] text-white"
                                        >
                                          <option value="">
                                            {item.localSessionOnly && item.sourceUrl
                                              ? `File máy: ${item.sourceLabel || "Clip nội bộ"}`
                                              : "— Chọn clip dự án —"}
                                          </option>
                                          {projectVideoClips.map((p) => (
                                            <option
                                              key={`cw-src-${p.sceneNumber}`}
                                              value={p.videoUrl}
                                            >
                                              SC-0{p.sceneNumber} · {p.title}
                                            </option>
                                          ))}
                                        </select>
                                        <label className="cursor-pointer rounded border border-white/15 bg-white/10 px-1.5 py-1 text-[10px] text-purple-100 hover:bg-white/15">
                                          File máy
                                          <input
                                            type="file"
                                            accept="video/*"
                                            className="hidden"
                                            onChange={(e) => {
                                              const f = e.target.files?.[0];
                                              if (!f) return;
                                              const blobUrl = createLocalVideoUrl(f);
                                              updateItem({
                                                sourceUrl: blobUrl,
                                                sourceLabel: f.name,
                                                localSessionOnly: true,
                                              });
                                              e.target.value = "";
                                            }}
                                          />
                                        </label>
                                      </div>
                                    </div>
                                    <label className="text-purple-200/75">
                                      Tại giây (s)
                                      <input
                                        type="number"
                                        min={0}
                                        step={0.1}
                                        value={item.atProjectSec}
                                        onChange={(e) => {
                                          const v = Number(e.target.value);
                                          updateItem({
                                            atProjectSec:
                                              Number.isFinite(v) && v >= 0 ? v : 0,
                                          });
                                        }}
                                        className="mt-0.5 w-full rounded border border-white/15 bg-black/40 px-1.5 py-1 text-[11px] text-white"
                                      />
                                    </label>
                                    <label className="text-purple-200/75">
                                      Thời lượng (0.4–6s)
                                      <input
                                        type="number"
                                        min={0.4}
                                        max={6}
                                        step={0.1}
                                        value={item.durationSec}
                                        onChange={(e) => {
                                          const v = Number(e.target.value);
                                          updateItem({
                                            durationSec: Number.isFinite(v)
                                              ? Math.max(0.4, Math.min(6, v))
                                              : 1.5,
                                          });
                                        }}
                                        className="mt-0.5 w-full rounded border border-white/15 bg-black/40 px-1.5 py-1 text-[11px] text-white"
                                      />
                                    </label>
                                  </div>

                                  {item.kind === "reaction" && (
                                    <div className="flex flex-wrap items-center gap-3 pt-0.5">
                                      <span className="text-purple-200/75">Âm thanh Reaction:</span>
                                      <button
                                        type="button"
                                        onClick={() => updateItem({ audioMode: "mute" })}
                                        className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${
                                          (item.audioMode ?? "mute") === "mute"
                                            ? "border-cyan-400 bg-cyan-500/25 text-cyan-100"
                                            : "border-white/15 bg-white/5 text-purple-200/75"
                                        }`}
                                      >
                                        Tắt tiếng (Mute)
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => updateItem({ audioMode: "mix" })}
                                        className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${
                                          item.audioMode === "mix"
                                            ? "border-amber-400 bg-amber-500/25 text-amber-100"
                                            : "border-white/15 bg-white/5 text-purple-200/75"
                                        }`}
                                      >
                                        Trộn tiếng (Mix)
                                      </button>
                                      {item.audioMode === "mix" && (
                                        <label className="inline-flex items-center gap-1 text-purple-200/80">
                                          <span>Âm lượng (%):</span>
                                          <input
                                            type="number"
                                            min={10}
                                            max={150}
                                            step={5}
                                            value={item.reactionGainPct ?? 60}
                                            onChange={(e) => {
                                              const v = Number(e.target.value);
                                              updateItem({
                                                reactionGainPct: Number.isFinite(v)
                                                  ? Math.max(10, Math.min(150, v))
                                                  : 60,
                                              });
                                            }}
                                            className="w-14 rounded border border-white/15 bg-black/40 px-1 py-0.5 text-center text-[11px] text-white"
                                          />
                                        </label>
                                      )}
                                    </div>
                                  )}

                                  {!item.sourceUrl?.trim() && (
                                    <p className="rounded border border-amber-400/40 bg-amber-500/15 px-2 py-1 text-[10px] text-amber-200">
                                      Thiếu video nguồn — hãy chọn clip từ dự án hoặc chọn lại file nội bộ (chỉ dùng trong phiên, không tải lên R2).
                                    </p>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* CUT06 B-roll Overlay */}
                      <div className="space-y-2 rounded-xl border border-white/10 bg-black/20 p-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-purple-100">
                            CUT06 · B-roll Overlay đa khoảng ({activeBrollCount}/{brollList.length})
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                const res = suggestRuleBasedBrollOverlays({
                                  scenes: ordered.map((sc) => ({
                                    sceneNumber: sc.sceneNumber,
                                    videoUrl: sc.videoUrl,
                                    durationSec:
                                      Number(sc.trimDurationSec) > 0.5
                                        ? Number(sc.trimDurationSec)
                                        : 4,
                                    speakingMode: sc.speakingMode ?? null,
                                    voiceText: sc.voiceText ?? null,
                                    overlayText: sc.overlayText ?? null,
                                  })),
                                  beatGridSec: audioConfig.audioBeatMap?.beatGridSec,
                                  maxSuggestions: 3,
                                });
                                if (res.suggestions.length > 0) {
                                  updateSmartEditingV2((prev) => ({
                                    ...(prev ?? {}),
                                    brollOverlays: res.suggestions,
                                  }));
                                }
                              }}
                              className="inline-flex items-center gap-1 rounded-md border border-emerald-400/40 bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-100 hover:bg-emerald-500/30"
                            >
                              <Sparkles className="h-3 w-3" />
                              <span>CUT12 · Gợi ý theo Beat (CUT11)</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const nextItem: BrollOverlayConfig = {
                                  id: makeSmartEditId("broll"),
                                  enabled: true,
                                  sourceUrl: defaultClipUrl,
                                  sourceLabel: defaultClipLabel,
                                  startProjectSec: 1,
                                  endProjectSec: 3,
                                };
                                updateSmartEditingV2((prev) => ({
                                  ...(prev ?? {}),
                                  brollOverlays: [...(prev?.brollOverlays ?? []), nextItem],
                                }));
                              }}
                              className="inline-flex items-center gap-1 rounded-md border border-cyan-400/40 bg-cyan-500/20 px-2 py-0.5 text-[10px] font-semibold text-cyan-100 hover:bg-cyan-500/30"
                            >
                              <Plus className="h-3 w-3" />
                              <span>Thêm B-roll Overlay</span>
                            </button>
                          </div>
                        </div>

                        {brollList.length === 0 ? (
                          <p className="text-[10px] text-purple-200/55">
                            Phủ hình B-roll lên nhiều khoảng thời gian độc lập trong khi giọng nói A-roll giữ nguyên.
                          </p>
                        ) : (
                          <div className="space-y-2">
                            {brollList.map((item) => {
                              const updateItem = (patch: Partial<BrollOverlayConfig>) => {
                                updateSmartEditingV2((prev) => ({
                                  ...(prev ?? {}),
                                  brollOverlays: (prev?.brollOverlays ?? []).map((b) =>
                                    b.id === item.id ? { ...b, ...patch } : b
                                  ),
                                }));
                              };
                              const isProjectUrl = projectVideoClips.some(
                                (p) => p.videoUrl === item.sourceUrl
                              );
                              return (
                                <div
                                  key={item.id}
                                  className="space-y-1.5 rounded-lg border border-white/10 bg-black/30 p-2 text-[10px]"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <label className="inline-flex cursor-pointer items-center gap-1 font-semibold text-white">
                                      <input
                                        type="checkbox"
                                        checked={item.enabled}
                                        onChange={(e) =>
                                          updateItem({ enabled: e.target.checked })
                                        }
                                        className="accent-cyan-400"
                                      />
                                      <span>Bật khoảng B-roll</span>
                                    </label>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateSmartEditingV2((prev) => ({
                                          ...(prev ?? {}),
                                          brollOverlays: (prev?.brollOverlays ?? []).filter(
                                            (b) => b.id !== item.id
                                          ),
                                        }))
                                      }
                                      className="rounded border border-rose-400/35 bg-rose-500/15 px-1.5 py-0.5 text-[10px] text-rose-200 hover:bg-rose-500/25"
                                    >
                                      Xóa
                                    </button>
                                  </div>
                                  <div className="grid gap-1.5 sm:grid-cols-4">
                                    <div className="sm:col-span-2">
                                      <span className="text-purple-200/75">Clip B-roll</span>
                                      <div className="mt-0.5 flex items-center gap-1">
                                        <select
                                          value={isProjectUrl ? item.sourceUrl : ""}
                                          onChange={(e) => {
                                            const chosen = projectVideoClips.find(
                                              (p) => p.videoUrl === e.target.value
                                            );
                                            updateItem({
                                              sourceUrl: e.target.value,
                                              sourceLabel: chosen
                                                ? `SC-0${chosen.sceneNumber} · ${chosen.title}`
                                                : "",
                                              localSessionOnly: false,
                                            });
                                          }}
                                          className="min-w-0 flex-1 rounded border border-white/15 bg-[#1b1633] px-1.5 py-1 text-[10px] text-white"
                                        >
                                          <option value="">
                                            {item.localSessionOnly && item.sourceUrl
                                              ? `File máy: ${item.sourceLabel || "Clip nội bộ"}`
                                              : "— Chọn clip dự án —"}
                                          </option>
                                          {projectVideoClips.map((p) => (
                                            <option
                                              key={`br-src-${p.sceneNumber}`}
                                              value={p.videoUrl}
                                            >
                                              SC-0{p.sceneNumber} · {p.title}
                                            </option>
                                          ))}
                                        </select>
                                        <label className="cursor-pointer rounded border border-white/15 bg-white/10 px-1.5 py-1 text-[10px] text-purple-100 hover:bg-white/15">
                                          File máy
                                          <input
                                            type="file"
                                            accept="video/*"
                                            className="hidden"
                                            onChange={(e) => {
                                              const f = e.target.files?.[0];
                                              if (!f) return;
                                              const blobUrl = createLocalVideoUrl(f);
                                              updateItem({
                                                sourceUrl: blobUrl,
                                                sourceLabel: f.name,
                                                localSessionOnly: true,
                                              });
                                              e.target.value = "";
                                            }}
                                          />
                                        </label>
                                      </div>
                                    </div>
                                    <label className="text-purple-200/75">
                                      Bắt đầu (s)
                                      <input
                                        type="number"
                                        min={0}
                                        step={0.1}
                                        value={item.startProjectSec}
                                        onChange={(e) => {
                                          const v = Number(e.target.value);
                                          updateItem({
                                            startProjectSec:
                                              Number.isFinite(v) && v >= 0 ? v : 0,
                                          });
                                        }}
                                        className="mt-0.5 w-full rounded border border-white/15 bg-black/40 px-1.5 py-1 text-[11px] text-white"
                                      />
                                    </label>
                                    <label className="text-purple-200/75">
                                      Kết thúc (s)
                                      <input
                                        type="number"
                                        min={0.2}
                                        step={0.1}
                                        value={item.endProjectSec}
                                        onChange={(e) => {
                                          const v = Number(e.target.value);
                                          updateItem({
                                            endProjectSec:
                                              Number.isFinite(v) && v >= 0.2 ? v : 0.2,
                                          });
                                        }}
                                        className="mt-0.5 w-full rounded border border-white/15 bg-black/40 px-1.5 py-1 text-[11px] text-white"
                                      />
                                    </label>
                                  </div>
                                  {!item.sourceUrl?.trim() && (
                                    <p className="rounded border border-amber-400/40 bg-amber-500/15 px-2 py-1 text-[10px] text-amber-200">
                                      Thiếu video nguồn — hãy chọn clip từ dự án hoặc chọn lại file nội bộ (không lưu lên R2).
                                    </p>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* CUT09 Insert Shot */}
                      <div className="space-y-2 rounded-xl border border-white/10 bg-black/20 p-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[11px] font-semibold text-purple-100">
                              CUT09 · Insert Shot ({activeInsertsList.length}/{insertList.length})
                            </span>
                            {totalInsertAddedSec > 0 && (
                              <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-200">
                                +{totalInsertAddedSec.toFixed(1)}s (dịch mốc phía sau)
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const nextItem: InsertShotConfig = {
                                id: makeSmartEditId("ins"),
                                enabled: true,
                                sourceUrl: defaultClipUrl,
                                sourceLabel: defaultClipLabel,
                                atProjectSec: 3,
                                durationSec: 1.5,
                                keepInsertAudio: false,
                              };
                              updateSmartEditingV2((prev) => ({
                                ...(prev ?? {}),
                                insertShots: [...(prev?.insertShots ?? []), nextItem],
                              }));
                            }}
                            className="inline-flex items-center gap-1 rounded-md border border-cyan-400/40 bg-cyan-500/20 px-2 py-0.5 text-[10px] font-semibold text-cyan-100 hover:bg-cyan-500/30"
                          >
                            <Plus className="h-3 w-3" />
                            <span>Thêm Insert Shot</span>
                          </button>
                        </div>

                        {insertList.length === 0 ? (
                          <p className="text-[10px] text-purple-200/55">
                            Chèn xen 1 cú máy mới vào giữa timeline, tự động kéo dài tổng thời lượng video và dịch các mốc phía sau.
                          </p>
                        ) : (
                          <div className="space-y-2">
                            {insertList.map((item) => {
                              const updateItem = (patch: Partial<InsertShotConfig>) => {
                                updateSmartEditingV2((prev) => ({
                                  ...(prev ?? {}),
                                  insertShots: (prev?.insertShots ?? []).map((ins) =>
                                    ins.id === item.id ? { ...ins, ...patch } : ins
                                  ),
                                }));
                              };
                              const isProjectUrl = projectVideoClips.some(
                                (p) => p.videoUrl === item.sourceUrl
                              );
                              return (
                                <div
                                  key={item.id}
                                  className="space-y-1.5 rounded-lg border border-white/10 bg-black/30 p-2 text-[10px]"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex flex-wrap items-center gap-3">
                                      <label className="inline-flex cursor-pointer items-center gap-1 font-semibold text-white">
                                        <input
                                          type="checkbox"
                                          checked={item.enabled}
                                          onChange={(e) =>
                                            updateItem({ enabled: e.target.checked })
                                          }
                                          className="accent-cyan-400"
                                        />
                                        <span>Bật Insert Shot</span>
                                      </label>
                                      <label className="inline-flex cursor-pointer items-center gap-1 text-purple-200/80">
                                        <input
                                          type="checkbox"
                                          checked={Boolean(item.keepInsertAudio)}
                                          onChange={(e) =>
                                            updateItem({
                                              keepInsertAudio: e.target.checked,
                                            })
                                          }
                                          className="accent-cyan-400"
                                        />
                                        <span>Giữ tiếng gốc clip chèn</span>
                                      </label>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateSmartEditingV2((prev) => ({
                                          ...(prev ?? {}),
                                          insertShots: (prev?.insertShots ?? []).filter(
                                            (ins) => ins.id !== item.id
                                          ),
                                        }))
                                      }
                                      className="rounded border border-rose-400/35 bg-rose-500/15 px-1.5 py-0.5 text-[10px] text-rose-200 hover:bg-rose-500/25"
                                    >
                                      Xóa
                                    </button>
                                  </div>
                                  <div className="grid gap-1.5 sm:grid-cols-4">
                                    <div className="sm:col-span-2">
                                      <span className="text-purple-200/75">Clip chèn</span>
                                      <div className="mt-0.5 flex items-center gap-1">
                                        <select
                                          value={isProjectUrl ? item.sourceUrl : ""}
                                          onChange={(e) => {
                                            const chosen = projectVideoClips.find(
                                              (p) => p.videoUrl === e.target.value
                                            );
                                            updateItem({
                                              sourceUrl: e.target.value,
                                              sourceLabel: chosen
                                                ? `SC-0${chosen.sceneNumber} · ${chosen.title}`
                                                : "",
                                              localSessionOnly: false,
                                            });
                                          }}
                                          className="min-w-0 flex-1 rounded border border-white/15 bg-[#1b1633] px-1.5 py-1 text-[10px] text-white"
                                        >
                                          <option value="">
                                            {item.localSessionOnly && item.sourceUrl
                                              ? `File máy: ${item.sourceLabel || "Clip nội bộ"}`
                                              : "— Chọn clip dự án —"}
                                          </option>
                                          {projectVideoClips.map((p) => (
                                            <option
                                              key={`ins-src-${p.sceneNumber}`}
                                              value={p.videoUrl}
                                            >
                                              SC-0{p.sceneNumber} · {p.title}
                                            </option>
                                          ))}
                                        </select>
                                        <label className="cursor-pointer rounded border border-white/15 bg-white/10 px-1.5 py-1 text-[10px] text-purple-100 hover:bg-white/15">
                                          File máy
                                          <input
                                            type="file"
                                            accept="video/*"
                                            className="hidden"
                                            onChange={(e) => {
                                              const f = e.target.files?.[0];
                                              if (!f) return;
                                              const blobUrl = createLocalVideoUrl(f);
                                              updateItem({
                                                sourceUrl: blobUrl,
                                                sourceLabel: f.name,
                                                localSessionOnly: true,
                                              });
                                              e.target.value = "";
                                            }}
                                          />
                                        </label>
                                      </div>
                                    </div>
                                    <label className="text-purple-200/75">
                                      Chèn tại giây (s)
                                      <input
                                        type="number"
                                        min={0}
                                        step={0.1}
                                        value={item.atProjectSec}
                                        onChange={(e) => {
                                          const v = Number(e.target.value);
                                          updateItem({
                                            atProjectSec:
                                              Number.isFinite(v) && v >= 0 ? v : 0,
                                          });
                                        }}
                                        className="mt-0.5 w-full rounded border border-white/15 bg-black/40 px-1.5 py-1 text-[11px] text-white"
                                      />
                                    </label>
                                    <label className="text-purple-200/75">
                                      Thời lượng (0.5–5s)
                                      <input
                                        type="number"
                                        min={0.5}
                                        max={5}
                                        step={0.1}
                                        value={item.durationSec}
                                        onChange={(e) => {
                                          const v = Number(e.target.value);
                                          updateItem({
                                            durationSec: Number.isFinite(v)
                                              ? Math.max(0.5, Math.min(5, v))
                                              : 1.5,
                                          });
                                        }}
                                        className="mt-0.5 w-full rounded border border-white/15 bg-black/40 px-1.5 py-1 text-[11px] text-white"
                                      />
                                    </label>
                                  </div>
                                  {!item.sourceUrl?.trim() && (
                                    <p className="rounded border border-amber-400/40 bg-amber-500/15 px-2 py-1 text-[10px] text-amber-200">
                                      Thiếu video nguồn — hãy chọn clip từ dự án hoặc chọn lại file nội bộ (không lưu lên R2).
                                    </p>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* 3. Project Rhythm & Loop (CUT08 Montage & CUT10 Loop Ending) */}
                    <div className="space-y-2.5 border-t border-white/10 pt-3">
                      <div className="text-[11px] font-bold text-cyan-200">
                        3. Nhịp dựng toàn bài &amp; Vòng lặp (CUT08 Montage · CUT10 Loop Ending)
                      </div>

                      {/* CUT08 Montage */}
                      <div className="space-y-2 rounded-xl border border-white/10 bg-black/20 p-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-purple-100">
                            CUT08 · Montage nhịp nhanh (0.6–2.5s / cú máy)
                          </span>
                          <button
                            type="button"
                            aria-pressed={Boolean(montageCfg?.enabled)}
                            onClick={() =>
                              updateSmartEditingV2((prev) => ({
                                ...(prev ?? {}),
                                montage: prev?.montage?.enabled
                                  ? { ...prev.montage, enabled: false }
                                  : {
                                      enabled: true,
                                      shotDurationSec:
                                        prev?.montage?.shotDurationSec ?? 1.2,
                                      sceneOrder:
                                        prev?.montage?.sceneOrder &&
                                        prev.montage.sceneOrder.length > 0
                                          ? prev.montage.sceneOrder
                                          : ordered.map((s) => s.sceneNumber),
                                      syncToBeatMap:
                                        prev?.montage?.syncToBeatMap ?? false,
                                    },
                              }))
                            }
                            className={`rounded-md border px-2.5 py-0.5 text-[10px] font-bold transition-colors ${
                              montageCfg?.enabled
                                ? "border-cyan-400 bg-cyan-500/25 text-cyan-100"
                                : "border-white/15 bg-white/5 text-purple-200/70 hover:bg-white/10"
                            }`}
                          >
                            {montageCfg?.enabled ? "Bật" : "Tắt"}
                          </button>
                        </div>

                        {montageCfg?.enabled && (
                          <div className="space-y-2 text-[10px]">
                            {(hasVeoLipSyncScene ||
                              briefDeliveryMode === "veo_talking_head") && (
                              <p className="rounded border border-amber-400/40 bg-amber-500/15 px-2 py-1 text-amber-200">
                                Khóa Veo Lip-Sync: Cảnh nói Veo 3 sẽ tự động giữ nguyên nhịp/tốc độ gốc để không lệch khẩu hình.
                              </p>
                            )}
                            <div className="flex flex-wrap items-center gap-3">
                              <label className="inline-flex items-center gap-1.5 text-purple-200/80">
                                <span>Thời lượng mỗi cú (0.6–2.5s):</span>
                                <input
                                  type="number"
                                  min={0.6}
                                  max={2.5}
                                  step={0.1}
                                  value={montageCfg.shotDurationSec ?? 1.2}
                                  onChange={(e) => {
                                    const v = Number(e.target.value);
                                    const clamped = Number.isFinite(v)
                                      ? Math.max(0.6, Math.min(2.5, Number(v.toFixed(2))))
                                      : 1.2;
                                    updateSmartEditingV2((prev) => ({
                                      ...(prev ?? {}),
                                      montage: {
                                        ...(prev?.montage ?? {
                                          enabled: true,
                                          shotDurationSec: 1.2,
                                        }),
                                        enabled: true,
                                        shotDurationSec: clamped,
                                      },
                                    }));
                                  }}
                                  className="w-16 rounded border border-white/15 bg-black/40 px-1.5 py-0.5 text-center text-[11px] text-white"
                                />
                                <span>giây</span>
                              </label>

                              <label className="inline-flex cursor-pointer items-center gap-1.5 text-purple-200/85">
                                <input
                                  type="checkbox"
                                  checked={Boolean(montageCfg.syncToBeatMap)}
                                  onChange={(e) =>
                                    updateSmartEditingV2((prev) => ({
                                      ...(prev ?? {}),
                                      montage: {
                                        ...(prev?.montage ?? {
                                          enabled: true,
                                          shotDurationSec: 1.2,
                                        }),
                                        enabled: true,
                                        syncToBeatMap: e.target.checked,
                                      },
                                    }))
                                  }
                                  className="accent-cyan-400"
                                />
                                <span>Khớp nhịp Beat-Map (nếu có)</span>
                              </label>
                            </div>

                            {/* Custom Scene Order quick-move / toggle */}
                            <div className="space-y-1">
                              <span className="text-purple-200/75">
                                Thứ tự cảnh Montage (bấm lên/xuống hoặc bật/tắt):
                              </span>
                              <div className="flex flex-wrap gap-1.5">
                                {effectiveMontageOrder.map((scNum, orderIdx) => (
                                  <div
                                    key={`mtg-ord-${scNum}`}
                                    className="inline-flex items-center gap-1 rounded-md border border-cyan-400/35 bg-cyan-500/15 px-1.5 py-0.5 text-[10px] text-cyan-100"
                                  >
                                    <span className="font-semibold">
                                      SC-0{scNum}
                                    </span>
                                    <button
                                      type="button"
                                      disabled={orderIdx === 0}
                                      onClick={() => {
                                        const nextOrd = [...effectiveMontageOrder];
                                        [nextOrd[orderIdx - 1], nextOrd[orderIdx]] = [
                                          nextOrd[orderIdx],
                                          nextOrd[orderIdx - 1],
                                        ];
                                        updateSmartEditingV2((prev) => ({
                                          ...(prev ?? {}),
                                          montage: {
                                            ...(prev?.montage ?? {
                                              enabled: true,
                                              shotDurationSec: 1.2,
                                            }),
                                            enabled: true,
                                            sceneOrder: nextOrd,
                                          },
                                        }));
                                      }}
                                      className="rounded px-0.5 hover:bg-white/15 disabled:opacity-30"
                                      title="Đưa lên trước"
                                    >
                                      ←
                                    </button>
                                    <button
                                      type="button"
                                      disabled={orderIdx === effectiveMontageOrder.length - 1}
                                      onClick={() => {
                                        const nextOrd = [...effectiveMontageOrder];
                                        [nextOrd[orderIdx + 1], nextOrd[orderIdx]] = [
                                          nextOrd[orderIdx],
                                          nextOrd[orderIdx + 1],
                                        ];
                                        updateSmartEditingV2((prev) => ({
                                          ...(prev ?? {}),
                                          montage: {
                                            ...(prev?.montage ?? {
                                              enabled: true,
                                              shotDurationSec: 1.2,
                                            }),
                                            enabled: true,
                                            sceneOrder: nextOrd,
                                          },
                                        }));
                                      }}
                                      className="rounded px-0.5 hover:bg-white/15 disabled:opacity-30"
                                      title="Đưa ra sau"
                                    >
                                      →
                                    </button>
                                    {effectiveMontageOrder.length > 1 && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const nextOrd = effectiveMontageOrder.filter(
                                            (n) => n !== scNum
                                          );
                                          updateSmartEditingV2((prev) => ({
                                            ...(prev ?? {}),
                                            montage: {
                                              ...(prev?.montage ?? {
                                                enabled: true,
                                                shotDurationSec: 1.2,
                                              }),
                                              enabled: true,
                                              sceneOrder: nextOrd,
                                            },
                                          }));
                                        }}
                                        className="rounded px-0.5 text-rose-200 hover:bg-rose-500/25"
                                        title="Bỏ khỏi Montage"
                                      >
                                        ×
                                      </button>
                                    )}
                                  </div>
                                ))}
                                {ordered
                                  .filter(
                                    (s) => !effectiveMontageOrder.includes(s.sceneNumber)
                                  )
                                  .map((s) => (
                                    <button
                                      key={`mtg-add-${s.sceneNumber}`}
                                      type="button"
                                      onClick={() =>
                                        updateSmartEditingV2((prev) => ({
                                          ...(prev ?? {}),
                                          montage: {
                                            ...(prev?.montage ?? {
                                              enabled: true,
                                              shotDurationSec: 1.2,
                                            }),
                                            enabled: true,
                                            sceneOrder: [
                                              ...effectiveMontageOrder,
                                              s.sceneNumber,
                                            ],
                                          },
                                        }))
                                      }
                                      className="rounded-md border border-dashed border-white/25 bg-white/5 px-1.5 py-0.5 text-[10px] text-purple-200/75 hover:bg-white/10"
                                    >
                                      + SC-0{s.sceneNumber}
                                    </button>
                                  ))}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* CUT10 Loop Ending */}
                      <div className="space-y-2 rounded-xl border border-white/10 bg-black/20 p-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-purple-100">
                            CUT10 · Loop Ending (Lặp liền mạch 2× / 3×)
                          </span>
                          <button
                            type="button"
                            aria-pressed={Boolean(loopCfg?.enabled)}
                            onClick={() =>
                              updateSmartEditingV2((prev) => ({
                                ...(prev ?? {}),
                                loopEnding: prev?.loopEnding?.enabled
                                  ? { ...prev.loopEnding, enabled: false }
                                  : {
                                      enabled: true,
                                      loopCount: prev?.loopEnding?.loopCount ?? 2,
                                      seamCrossfadeSec:
                                        prev?.loopEnding?.seamCrossfadeSec ?? 0,
                                    },
                              }))
                            }
                            className={`rounded-md border px-2.5 py-0.5 text-[10px] font-bold transition-colors ${
                              loopCfg?.enabled
                                ? "border-violet-400 bg-violet-500/25 text-violet-100"
                                : "border-white/15 bg-white/5 text-purple-200/70 hover:bg-white/10"
                            }`}
                          >
                            {loopCfg?.enabled ? "Bật" : "Tắt"}
                          </button>
                        </div>

                        {loopCfg?.enabled && (
                          <div className="flex flex-wrap items-center gap-3 text-[10px]">
                            <div className="flex items-center gap-1.5">
                              <span className="text-purple-200/80">Số vòng lặp:</span>
                              {([2, 3] as const).map((cnt) => (
                                <button
                                  key={`loop-${cnt}`}
                                  type="button"
                                  onClick={() =>
                                    updateSmartEditingV2((prev) => ({
                                      ...(prev ?? {}),
                                      loopEnding: {
                                        enabled: true,
                                        loopCount: cnt,
                                        seamCrossfadeSec:
                                          prev?.loopEnding?.seamCrossfadeSec ?? 0,
                                      },
                                    }))
                                  }
                                  className={`rounded border px-2 py-0.5 font-semibold ${
                                    loopCfg.loopCount === cnt
                                      ? "border-violet-400 bg-violet-500/25 text-violet-100"
                                      : "border-white/15 bg-white/5 text-purple-200/75"
                                  }`}
                                >
                                  {cnt}×
                                </button>
                              ))}
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-purple-200/80">
                                Mối nối (Crossfade):
                              </span>
                              {[0, 0.2, 0.35, 0.5].map((sec) => (
                                <button
                                  key={`seam-${sec}`}
                                  type="button"
                                  onClick={() =>
                                    updateSmartEditingV2((prev) => ({
                                      ...(prev ?? {}),
                                      loopEnding: {
                                        enabled: true,
                                        loopCount: prev?.loopEnding?.loopCount ?? 2,
                                        seamCrossfadeSec: sec,
                                      },
                                    }))
                                  }
                                  className={`rounded border px-1.5 py-0.5 font-semibold ${
                                    Math.abs((loopCfg.seamCrossfadeSec ?? 0) - sec) < 0.01
                                      ? "border-violet-400 bg-violet-500/25 text-violet-100"
                                      : "border-white/15 bg-white/5 text-purple-200/75"
                                  }`}
                                >
                                  {sec === 0 ? "0s (Cắt thẳng)" : `${sec}s`}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* 4. Reset all P1.4 settings */}
                    <div className="flex justify-end border-t border-white/10 pt-2.5">
                      <button
                        type="button"
                        onClick={handleResetSmartEditingP14}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/40 bg-rose-500/15 px-3 py-1.5 text-[11px] font-semibold text-rose-100 hover:bg-rose-500/25"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Đặt lại P1.4 (Tắt tất cả)</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* V2 P2.1: Masking & Multi-Layer Compositing (MASK01–08 · MASK10–13) — collapsed & OFF by default */}
          {(() => {
            const targetW = exportQuality === "1080p" ? 1080 : 720;
            const targetH = exportQuality === "1080p" ? 1920 : 1280;
            const totalActiveCompositingLayers = ordered.reduce((sum, clip) => {
              const se = getSceneV2(clip.sceneNumber);
              if (!se?.compositing) return sum;
              const isVeo =
                clip.speakingMode === "veo_lip_sync" ||
                briefDeliveryMode === "veo_talking_head";
              const durSec = computeSceneBaseOutDur(
                clip,
                se,
                isVeo,
                exportQuality
              );
              const plan = resolveSceneCompositingPlan({
                config: se.compositing,
                targetW,
                targetH,
                sceneDurSec: durSec,
              });
              return sum + plan.totalLayerCount;
            }, 0);

            const selectedClip =
              ordered.find((c) => c.sceneNumber === compositingSceneNum) ??
              ordered[0];
            const activeScNum = selectedClip?.sceneNumber ?? 1;
            const selectedSe = getSceneV2(activeScNum);
            const selectedComp: SceneCompositingV2Config =
              selectedSe?.compositing ?? {};
            const isSelectedVeo =
              selectedClip?.speakingMode === "veo_lip_sync" ||
              briefDeliveryMode === "veo_talking_head";
            const selectedSceneDurSec = selectedClip
              ? computeSceneBaseOutDur(
                  selectedClip,
                  selectedSe,
                  isSelectedVeo,
                  exportQuality
                )
              : 4;
            const selectedPlan = resolveSceneCompositingPlan({
              config: selectedComp,
              targetW,
              targetH,
              sceneDurSec: selectedSceneDurSec,
            });

            const subjectMask = selectedComp.subjectMask;
            const smEnabled = Boolean(subjectMask?.enabled);
            const smMode = subjectMask?.mode ?? "bg_blur";
            const regionalBlur = selectedComp.regionalBlur;
            const rbEnabled = Boolean(regionalBlur?.enabled);
            const rbBounds = regionalBlur?.bounds ?? {
              xPct: 60,
              yPct: 12,
              widthPct: 30,
              heightPct: 16,
            };
            const compLayers = selectedComp.layers ?? [];

            const mediaSourceOptions: Array<{
              url: string;
              label: string;
              mediaType: "image" | "video";
            }> = [];
            const seenUrls = new Set<string>();
            for (const opt of availableStaticImages) {
              if (!opt.url || seenUrls.has(opt.url)) continue;
              seenUrls.add(opt.url);
              mediaSourceOptions.push({
                url: opt.url,
                label: `[Ảnh] ${opt.label}`,
                mediaType: "image",
              });
            }
            if (productThumbnailUrl && !seenUrls.has(productThumbnailUrl)) {
              seenUrls.add(productThumbnailUrl);
              mediaSourceOptions.push({
                url: productThumbnailUrl,
                label: "[Ảnh] Ảnh sản phẩm",
                mediaType: "image",
              });
            }
            for (const sc of ordered) {
              if (!sc.videoUrl || seenUrls.has(sc.videoUrl)) continue;
              seenUrls.add(sc.videoUrl);
              mediaSourceOptions.push({
                url: sc.videoUrl,
                label: `[Video] SC-0${sc.sceneNumber}: ${sc.title}`,
                mediaType: "video",
              });
            }

            const defaultSourceOpt = mediaSourceOptions[0];

            const handleAddCompositingLayer = (
              kind: CompositingLayerConfig["kind"]
            ) => {
              updateSceneCompositingV2(activeScNum, (prev) => {
                const prevLayers = prev.layers ?? [];
                const nextZ =
                  prevLayers.length > 0
                    ? Math.max(...prevLayers.map((l) => l.zIndex)) + 1
                    : 1;
                const baseLayer: CompositingLayerConfig = {
                  id: makeSmartEditId("mask"),
                  enabled: true,
                  kind,
                  zIndex: nextZ,
                  sourceUrl: defaultSourceOpt?.url ?? "",
                  sourceLabel: defaultSourceOpt?.label ?? "",
                  sourceMediaType: defaultSourceOpt?.mediaType ?? "image",
                  startSec: 0,
                  endSec: Number(selectedSceneDurSec.toFixed(2)),
                  opacity:
                    kind === "blend"
                      ? 0.35
                      : kind === "double_exposure"
                        ? 0.4
                        : 1.0,
                };
                if (kind === "pip") {
                  baseLayer.bounds = {
                    xPct: 58,
                    yPct: 10,
                    widthPct: 36,
                    heightPct: 24,
                  };
                  baseLayer.maskShape = "rounded_rect";
                  baseLayer.cornerRadiusPct = 16;
                  baseLayer.featherPx = 0;
                } else if (kind === "chroma_key") {
                  baseLayer.bounds = {
                    xPct: 10,
                    yPct: 10,
                    widthPct: 80,
                    heightPct: 80,
                  };
                  baseLayer.chromaColor = "#00ff00";
                  baseLayer.chromaSimilarity = 0.22;
                  baseLayer.chromaBlend = 0.08;
                } else if (kind === "blend") {
                  baseLayer.blendMode = "screen";
                } else if (kind === "double_exposure") {
                  baseLayer.blendMode = "overlay";
                }
                return {
                  ...prev,
                  layers: [...prevLayers, baseLayer],
                };
              });
            };

            const updateLayerById = (
              layerId: string,
              updater: (prev: CompositingLayerConfig) => CompositingLayerConfig
            ) => {
              updateSceneCompositingV2(activeScNum, (prev) => ({
                ...prev,
                layers: (prev.layers ?? []).map((l) =>
                  l.id === layerId ? updater(l) : l
                ),
              }));
            };

            const removeLayerById = (layerId: string) => {
              updateSceneCompositingV2(activeScNum, (prev) => ({
                ...prev,
                layers: (prev.layers ?? []).filter((l) => l.id !== layerId),
              }));
            };

            const hasAnyCompositingInAnyScene = sceneEffectsV2.some(
              (se) =>
                hasActiveSceneCompositing(se.compositing) ||
                Boolean(se.compositing?.subjectMask?.enabled) ||
                Boolean(se.compositing?.regionalBlur?.enabled) ||
                (se.compositing?.layers?.length ?? 0) > 0
            );

            return (
              <div className="studio-dark-subcard p-3.5 text-xs">
                <button
                  type="button"
                  onClick={() => setShowCompositingV2((v) => !v)}
                  className="flex w-full items-center justify-between gap-2 font-bold text-purple-100"
                >
                  <span className="inline-flex flex-wrap items-center gap-1.5 text-left">
                    <Layers className="h-4 w-4 text-fuchsia-400" />
                    <span>
                      Masking &amp; Ghép lớp V2 (MASK01–08 · MASK10–13)
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                        totalActiveCompositingLayers > 0
                          ? "border-fuchsia-400/50 bg-fuchsia-500/20 text-fuchsia-100"
                          : "border-white/15 bg-white/5 text-purple-200/65"
                      }`}
                    >
                      {totalActiveCompositingLayers > 0
                        ? `Đang bật ${totalActiveCompositingLayers} lớp`
                        : "Mặc định Tắt"}
                    </span>
                  </span>
                  {showCompositingV2 ? (
                    <ChevronUp className="h-4 w-4 shrink-0 text-purple-300" />
                  ) : (
                    <ChevronDown className="h-4 w-4 shrink-0 text-purple-300" />
                  )}
                </button>

                {showCompositingV2 && (
                  <div className="mt-3 space-y-4 border-t border-white/10 pt-3">
                    {/* Scene selector + live layer budget badge */}
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/25 px-3 py-2">
                      <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-purple-100">
                        <span>Cảnh đang chỉnh:</span>
                        <select
                          value={activeScNum}
                          onChange={(e) =>
                            setCompositingSceneNum(Number(e.target.value))
                          }
                          className="rounded-lg border border-white/15 bg-[#1b1633] px-2 py-1 text-[11px] font-semibold text-white"
                        >
                          {ordered.map((sc) => (
                            <option
                              key={`comp-sc-${sc.sceneNumber}`}
                              value={sc.sceneNumber}
                            >
                              SC-0{sc.sceneNumber}: {sc.title}
                            </option>
                          ))}
                        </select>
                      </label>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                            selectedPlan.droppedLayerCount > 0
                              ? "border-amber-400/60 bg-amber-500/20 text-amber-100"
                              : selectedPlan.totalLayerCount > 0
                                ? "border-fuchsia-400/50 bg-fuchsia-500/20 text-fuchsia-100"
                                : "border-white/15 bg-white/5 text-purple-200/70"
                          }`}
                        >
                          {selectedPlan.totalLayerCount} /{" "}
                          {MAX_COMPOSITING_LAYERS_PER_SCENE} lớp
                        </span>
                        {selectedPlan.appliedMaskIds.map((id) => (
                          <span
                            key={`mask-badge-${id}`}
                            className="rounded border border-violet-400/35 bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-violet-200"
                          >
                            {id}
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* Amber warning banner when plan.warnings.length > 0 */}
                    {selectedPlan.warnings.length > 0 && (
                      <div className="space-y-1 rounded-xl border border-amber-400/45 bg-amber-500/15 px-3 py-2 text-[11px] text-amber-100">
                        <div className="font-bold text-amber-200">
                          Cảnh báo Compositing SC-0{activeScNum}:
                        </div>
                        <ul className="list-disc space-y-0.5 pl-4">
                          {selectedPlan.warnings.map((w, wIdx) => (
                            <li key={`comp-warn-${wIdx}`}>{w}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Section 1: MASK11–13 Subject Mask */}
                    <div className="space-y-2.5 rounded-xl border border-white/10 bg-black/20 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-[11px] font-bold text-fuchsia-200">
                            1. MASK11–13 · Subject Mask (dùng mask có sẵn — Segmentation tự động để P3)
                          </div>
                          <div className="text-[10px] text-purple-200/65">
                            Dùng ảnh mask xám/alpha cục bộ (0 KB R2) hoặc mask KOC mẫu để làm mờ nền, thay nền hoặc đặt chữ sau chủ thể.
                          </div>
                        </div>
                        <button
                          type="button"
                          aria-pressed={smEnabled}
                          onClick={() =>
                            updateSceneCompositingV2(activeScNum, (prev) => ({
                              ...prev,
                              subjectMask: smEnabled
                                ? {
                                    ...(prev.subjectMask ?? {
                                      mode: "bg_blur",
                                      maskUrl: "__procedural_koc__",
                                    }),
                                    enabled: false,
                                  }
                                : {
                                    enabled: true,
                                    mode: prev.subjectMask?.mode ?? "bg_blur",
                                    maskUrl:
                                      prev.subjectMask?.maskUrl ||
                                      "__procedural_koc__",
                                    maskLabel:
                                      prev.subjectMask?.maskLabel ||
                                      "Mask KOC mẫu (Procedural)",
                                    localSessionOnly:
                                      prev.subjectMask?.localSessionOnly ??
                                      false,
                                    bgBlurSigma:
                                      prev.subjectMask?.bgBlurSigma ?? 14,
                                    replacementBgUrl:
                                      prev.subjectMask?.replacementBgUrl ||
                                      "__solid_studio__",
                                    replacementBgLabel:
                                      prev.subjectMask?.replacementBgLabel ||
                                      "Nền studio mẫu",
                                    behindText:
                                      prev.subjectMask?.behindText || "OOTD",
                                    behindTextColor:
                                      prev.subjectMask?.behindTextColor ||
                                      "#ffffff",
                                    behindTextYPct:
                                      prev.subjectMask?.behindTextYPct ?? 36,
                                  },
                            }))
                          }
                          className={`rounded-md border px-2.5 py-1 text-[10px] font-bold transition-colors ${
                            smEnabled
                              ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-200"
                              : "border-white/15 bg-white/5 text-purple-200/75"
                          }`}
                        >
                          {smEnabled ? "Đang bật" : "Đang tắt"}
                        </button>
                      </div>

                      {smEnabled && (
                        <div className="space-y-2.5 border-t border-white/10 pt-2.5">
                          {/* Mode buttons */}
                          <div className="flex flex-wrap gap-1.5">
                            {(
                              [
                                {
                                  id: "bg_blur",
                                  label: "MASK11 · Blur nền",
                                },
                                {
                                  id: "bg_replace",
                                  label: "MASK12 · Thay nền",
                                },
                                {
                                  id: "text_behind",
                                  label: "MASK13 · Chữ sau chủ thể",
                                },
                              ] as Array<{
                                id: SubjectMaskCompositingConfig["mode"];
                                label: string;
                              }>
                            ).map((m) => (
                              <button
                                key={`sm-mode-${m.id}`}
                                type="button"
                                onClick={() =>
                                  updateSceneCompositingV2(
                                    activeScNum,
                                    (prev) => ({
                                      ...prev,
                                      subjectMask: {
                                        ...(prev.subjectMask ?? {
                                          enabled: true,
                                          maskUrl: "__procedural_koc__",
                                        }),
                                        enabled: true,
                                        mode: m.id,
                                        replacementBgUrl:
                                          m.id === "bg_replace"
                                            ? prev.subjectMask
                                                ?.replacementBgUrl ||
                                              "__solid_studio__"
                                            : prev.subjectMask
                                                ?.replacementBgUrl,
                                        replacementBgLabel:
                                          m.id === "bg_replace"
                                            ? prev.subjectMask
                                                ?.replacementBgLabel ||
                                              "Nền studio mẫu"
                                            : prev.subjectMask
                                                ?.replacementBgLabel,
                                        behindText:
                                          m.id === "text_behind"
                                            ? prev.subjectMask?.behindText ||
                                              "OOTD"
                                            : prev.subjectMask?.behindText,
                                      },
                                    })
                                  )
                                }
                                className={`rounded-lg border px-2.5 py-1 text-[10px] font-semibold transition-colors ${
                                  smMode === m.id
                                    ? "border-fuchsia-400 bg-fuchsia-600/30 text-white"
                                    : "border-white/15 bg-white/5 text-purple-200/80 hover:bg-white/10"
                                }`}
                              >
                                {m.label}
                              </button>
                            ))}
                          </div>

                          {/* Mask source controls */}
                          <div className="flex flex-wrap items-center gap-2 text-[11px]">
                            <button
                              type="button"
                              onClick={() =>
                                updateSceneCompositingV2(
                                  activeScNum,
                                  (prev) => ({
                                    ...prev,
                                    subjectMask: {
                                      ...(prev.subjectMask ?? {
                                        enabled: true,
                                        mode: smMode,
                                      }),
                                      enabled: true,
                                      maskUrl: "__procedural_koc__",
                                      maskLabel: "Mask KOC mẫu (Procedural)",
                                      localSessionOnly: false,
                                    },
                                  })
                                )
                              }
                              className={`rounded-lg border px-2.5 py-1 text-[10px] font-semibold transition-colors ${
                                subjectMask?.maskUrl === "__procedural_koc__"
                                  ? "border-cyan-400 bg-cyan-500/25 text-cyan-100"
                                  : "border-white/15 bg-white/5 text-purple-200 hover:bg-white/10"
                              }`}
                            >
                              Dùng mask KOC mẫu
                            </button>

                            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[10px] font-semibold text-purple-100 hover:bg-white/10">
                              <span>Chọn file mask PNG cục bộ</span>
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  e.target.value = "";
                                  if (!file) return;
                                  const objUrl = URL.createObjectURL(file);
                                  kbObjectUrlsRef.current.push(objUrl);
                                  updateSceneCompositingV2(
                                    activeScNum,
                                    (prev) => ({
                                      ...prev,
                                      subjectMask: {
                                        ...(prev.subjectMask ?? {
                                          enabled: true,
                                          mode: smMode,
                                        }),
                                        enabled: true,
                                        maskUrl: objUrl,
                                        maskLabel: file.name,
                                        localSessionOnly: true,
                                      },
                                    })
                                  );
                                }}
                              />
                            </label>

                            <span className="text-[10px] text-purple-200/75">
                              Mask:{" "}
                              <strong className="text-purple-100">
                                {subjectMask?.maskLabel ||
                                  (subjectMask?.maskUrl === "__procedural_koc__"
                                    ? "Mask KOC mẫu"
                                    : subjectMask?.maskUrl
                                      ? "Ảnh mask tùy chỉnh"
                                      : "Chưa chọn")}
                              </strong>
                            </span>
                          </div>

                          {/* Mode-specific controls */}
                          {smMode === "bg_blur" && (
                            <div className="flex flex-wrap items-center gap-2 text-[11px]">
                              <span className="text-purple-200/85">
                                Độ mờ nền (sigma):{" "}
                                <strong className="text-white">
                                  {subjectMask?.bgBlurSigma ?? 14}
                                </strong>
                              </span>
                              <input
                                type="range"
                                min={4}
                                max={30}
                                step={1}
                                value={subjectMask?.bgBlurSigma ?? 14}
                                onChange={(e) => {
                                  const val = Number(e.target.value);
                                  updateSceneCompositingV2(
                                    activeScNum,
                                    (prev) => ({
                                      ...prev,
                                      subjectMask: {
                                        ...(prev.subjectMask ?? {
                                          enabled: true,
                                          mode: "bg_blur",
                                          maskUrl: "__procedural_koc__",
                                        }),
                                        enabled: true,
                                        bgBlurSigma: val,
                                      },
                                    })
                                  );
                                }}
                                className="w-40 accent-fuchsia-400"
                              />
                            </div>
                          )}

                          {smMode === "bg_replace" && (
                            <div className="flex flex-wrap items-center gap-2 text-[11px]">
                              <button
                                type="button"
                                onClick={() =>
                                  updateSceneCompositingV2(
                                    activeScNum,
                                    (prev) => ({
                                      ...prev,
                                      subjectMask: {
                                        ...(prev.subjectMask ?? {
                                          enabled: true,
                                          mode: "bg_replace",
                                          maskUrl: "__procedural_koc__",
                                        }),
                                        enabled: true,
                                        replacementBgUrl: "__solid_studio__",
                                        replacementBgLabel: "Nền studio mẫu",
                                      },
                                    })
                                  )
                                }
                                className={`rounded-lg border px-2.5 py-1 text-[10px] font-semibold transition-colors ${
                                  subjectMask?.replacementBgUrl ===
                                  "__solid_studio__"
                                    ? "border-cyan-400 bg-cyan-500/25 text-cyan-100"
                                    : "border-white/15 bg-white/5 text-purple-200 hover:bg-white/10"
                                }`}
                              >
                                Nền studio mẫu
                              </button>

                              <select
                                value={
                                  mediaSourceOptions.some(
                                    (o) =>
                                      o.url === subjectMask?.replacementBgUrl
                                  )
                                    ? subjectMask?.replacementBgUrl
                                    : ""
                                }
                                onChange={(e) => {
                                  const url = e.target.value;
                                  if (!url) return;
                                  const found = mediaSourceOptions.find(
                                    (o) => o.url === url
                                  );
                                  updateSceneCompositingV2(
                                    activeScNum,
                                    (prev) => ({
                                      ...prev,
                                      subjectMask: {
                                        ...(prev.subjectMask ?? {
                                          enabled: true,
                                          mode: "bg_replace",
                                          maskUrl: "__procedural_koc__",
                                        }),
                                        enabled: true,
                                        replacementBgUrl: url,
                                        replacementBgLabel:
                                          found?.label || "Nguồn có sẵn",
                                      },
                                    })
                                  );
                                }}
                                className="max-w-[200px] rounded-lg border border-white/15 bg-[#1b1633] px-2 py-1 text-[10px] text-white"
                              >
                                <option value="">
                                  -- Chọn ảnh / cảnh làm nền --
                                </option>
                                {mediaSourceOptions.map((opt) => (
                                  <option
                                    key={`sm-bg-${opt.url}`}
                                    value={opt.url}
                                  >
                                    {opt.label}
                                  </option>
                                ))}
                              </select>

                              <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[10px] font-semibold text-purple-100 hover:bg-white/10">
                                <span>File nền cục bộ</span>
                                <input
                                  type="file"
                                  accept="image/*,video/*"
                                  className="hidden"
                                  onChange={(e) => {
                                    const file = e.target.files?.[0];
                                    e.target.value = "";
                                    if (!file) return;
                                    const objUrl = URL.createObjectURL(file);
                                    kbObjectUrlsRef.current.push(objUrl);
                                    updateSceneCompositingV2(
                                      activeScNum,
                                      (prev) => ({
                                        ...prev,
                                        subjectMask: {
                                          ...(prev.subjectMask ?? {
                                            enabled: true,
                                            mode: "bg_replace",
                                            maskUrl: "__procedural_koc__",
                                          }),
                                          enabled: true,
                                          replacementBgUrl: objUrl,
                                          replacementBgLabel: file.name,
                                        },
                                      })
                                    );
                                  }}
                                />
                              </label>

                              {subjectMask?.replacementBgLabel && (
                                <span className="text-[10px] text-purple-200/75">
                                  Nền:{" "}
                                  <strong className="text-purple-100">
                                    {subjectMask.replacementBgLabel}
                                  </strong>
                                </span>
                              )}
                            </div>
                          )}

                          {smMode === "text_behind" && (
                            <div className="flex flex-wrap items-center gap-2.5 text-[11px]">
                              <label className="inline-flex items-center gap-1.5">
                                <span className="text-purple-200/85">Chữ:</span>
                                <input
                                  type="text"
                                  value={subjectMask?.behindText ?? "OOTD"}
                                  onChange={(e) =>
                                    updateSceneCompositingV2(
                                      activeScNum,
                                      (prev) => ({
                                        ...prev,
                                        subjectMask: {
                                          ...(prev.subjectMask ?? {
                                            enabled: true,
                                            mode: "text_behind",
                                            maskUrl: "__procedural_koc__",
                                          }),
                                          enabled: true,
                                          behindText: e.target.value,
                                        },
                                      })
                                    )
                                  }
                                  placeholder="OOTD"
                                  className="w-32 rounded-lg border border-white/15 bg-[#1b1633] px-2 py-1 text-[11px] font-semibold text-white"
                                />
                              </label>

                              <label className="inline-flex items-center gap-1.5">
                                <span className="text-purple-200/85">Màu:</span>
                                <input
                                  type="color"
                                  value={
                                    subjectMask?.behindTextColor ?? "#ffffff"
                                  }
                                  onChange={(e) =>
                                    updateSceneCompositingV2(
                                      activeScNum,
                                      (prev) => ({
                                        ...prev,
                                        subjectMask: {
                                          ...(prev.subjectMask ?? {
                                            enabled: true,
                                            mode: "text_behind",
                                            maskUrl: "__procedural_koc__",
                                          }),
                                          enabled: true,
                                          behindTextColor: e.target.value,
                                        },
                                      })
                                    )
                                  }
                                  className="h-6 w-8 cursor-pointer rounded border border-white/15 bg-transparent"
                                />
                              </label>

                              <label className="inline-flex items-center gap-1.5">
                                <span className="text-purple-200/85">
                                  Vị trí Y:{" "}
                                  <strong className="text-white">
                                    {subjectMask?.behindTextYPct ?? 36}%
                                  </strong>
                                </span>
                                <input
                                  type="range"
                                  min={15}
                                  max={70}
                                  step={1}
                                  value={subjectMask?.behindTextYPct ?? 36}
                                  onChange={(e) =>
                                    updateSceneCompositingV2(
                                      activeScNum,
                                      (prev) => ({
                                        ...prev,
                                        subjectMask: {
                                          ...(prev.subjectMask ?? {
                                            enabled: true,
                                            mode: "text_behind",
                                            maskUrl: "__procedural_koc__",
                                          }),
                                          enabled: true,
                                          behindTextYPct: Number(e.target.value),
                                        },
                                      })
                                    )
                                  }
                                  className="w-28 accent-fuchsia-400"
                                />
                              </label>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Section 2: MASK05 Regional Blur */}
                    <div className="space-y-2.5 rounded-xl border border-white/10 bg-black/20 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-[11px] font-bold text-cyan-200">
                            2. MASK05 · Regional Blur (làm mờ vùng chọn)
                          </div>
                          <div className="text-[10px] text-purple-200/65">
                            Che logo, biển hiệu hoặc chi tiết nền trong vùng khung hình tùy chọn theo thời gian.
                          </div>
                        </div>
                        <button
                          type="button"
                          aria-pressed={rbEnabled}
                          onClick={() =>
                            updateSceneCompositingV2(activeScNum, (prev) => ({
                              ...prev,
                              regionalBlur: rbEnabled
                                ? {
                                    ...(prev.regionalBlur ?? {
                                      bounds: rbBounds,
                                      sigma: 14,
                                    }),
                                    enabled: false,
                                  }
                                : {
                                    enabled: true,
                                    bounds: prev.regionalBlur?.bounds ?? {
                                      xPct: 60,
                                      yPct: 12,
                                      widthPct: 30,
                                      heightPct: 16,
                                    },
                                    sigma: prev.regionalBlur?.sigma ?? 14,
                                    startSec: prev.regionalBlur?.startSec ?? 0,
                                    endSec:
                                      prev.regionalBlur?.endSec ??
                                      Number(selectedSceneDurSec.toFixed(2)),
                                  },
                            }))
                          }
                          className={`rounded-md border px-2.5 py-1 text-[10px] font-bold transition-colors ${
                            rbEnabled
                              ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-200"
                              : "border-white/15 bg-white/5 text-purple-200/75"
                          }`}
                        >
                          {rbEnabled ? "Đang bật" : "Đang tắt"}
                        </button>
                      </div>

                      {rbEnabled && (
                        <div className="space-y-2 border-t border-white/10 pt-2.5 text-[11px]">
                          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                            {(
                              [
                                { key: "xPct", label: "X (%)", min: 0, max: 95 },
                                { key: "yPct", label: "Y (%)", min: 0, max: 95 },
                                {
                                  key: "widthPct",
                                  label: "Rộng (%)",
                                  min: 5,
                                  max: 100,
                                },
                                {
                                  key: "heightPct",
                                  label: "Cao (%)",
                                  min: 5,
                                  max: 100,
                                },
                              ] as const
                            ).map((field) => (
                              <label
                                key={`rb-${field.key}`}
                                className="flex flex-col gap-0.5 text-[10px] text-purple-200/80"
                              >
                                <span>{field.label}</span>
                                <input
                                  type="number"
                                  min={field.min}
                                  max={field.max}
                                  step={1}
                                  value={rbBounds[field.key]}
                                  onChange={(e) => {
                                    const parsed = Number(e.target.value);
                                    if (!Number.isFinite(parsed)) return;
                                    const clamped = Math.max(
                                      field.min,
                                      Math.min(field.max, Math.round(parsed))
                                    );
                                    updateSceneCompositingV2(
                                      activeScNum,
                                      (prev) => {
                                        const curRb: RegionalBlurConfig =
                                          prev.regionalBlur ?? {
                                            enabled: true,
                                            bounds: rbBounds,
                                            sigma: 14,
                                          };
                                        return {
                                          ...prev,
                                          regionalBlur: {
                                            ...curRb,
                                            enabled: true,
                                            bounds: {
                                              ...curRb.bounds,
                                              [field.key]: clamped,
                                            },
                                          },
                                        };
                                      }
                                    );
                                  }}
                                  className="rounded border border-white/15 bg-[#1b1633] px-2 py-1 text-[11px] font-semibold text-white"
                                />
                              </label>
                            ))}
                          </div>

                          <div className="flex flex-wrap items-center gap-3">
                            <label className="inline-flex items-center gap-1.5 text-[10px] text-purple-200/85">
                              <span>
                                Sigma:{" "}
                                <strong className="text-white">
                                  {regionalBlur?.sigma ?? 14}
                                </strong>
                              </span>
                              <input
                                type="range"
                                min={2}
                                max={30}
                                step={1}
                                value={regionalBlur?.sigma ?? 14}
                                onChange={(e) => {
                                  const val = Number(e.target.value);
                                  updateSceneCompositingV2(
                                    activeScNum,
                                    (prev) => ({
                                      ...prev,
                                      regionalBlur: {
                                        ...(prev.regionalBlur ?? {
                                          enabled: true,
                                          bounds: rbBounds,
                                        }),
                                        enabled: true,
                                        sigma: val,
                                      },
                                    })
                                  );
                                }}
                                className="w-28 accent-cyan-400"
                              />
                            </label>

                            <label className="inline-flex items-center gap-1 text-[10px] text-purple-200/85">
                              <span>Từ (s):</span>
                              <input
                                type="number"
                                min={0}
                                max={selectedSceneDurSec}
                                step={0.1}
                                value={regionalBlur?.startSec ?? 0}
                                onChange={(e) => {
                                  const val = Number(e.target.value);
                                  if (!Number.isFinite(val)) return;
                                  updateSceneCompositingV2(
                                    activeScNum,
                                    (prev) => ({
                                      ...prev,
                                      regionalBlur: {
                                        ...(prev.regionalBlur ?? {
                                          enabled: true,
                                          bounds: rbBounds,
                                        }),
                                        enabled: true,
                                        startSec: Math.max(0, val),
                                      },
                                    })
                                  );
                                }}
                                className="w-16 rounded border border-white/15 bg-[#1b1633] px-1.5 py-0.5 text-center text-[11px] text-white"
                              />
                            </label>

                            <label className="inline-flex items-center gap-1 text-[10px] text-purple-200/85">
                              <span>Đến (s):</span>
                              <input
                                type="number"
                                min={0}
                                max={selectedSceneDurSec}
                                step={0.1}
                                value={
                                  regionalBlur?.endSec ??
                                  Number(selectedSceneDurSec.toFixed(2))
                                }
                                onChange={(e) => {
                                  const val = Number(e.target.value);
                                  if (!Number.isFinite(val)) return;
                                  updateSceneCompositingV2(
                                    activeScNum,
                                    (prev) => ({
                                      ...prev,
                                      regionalBlur: {
                                        ...(prev.regionalBlur ?? {
                                          enabled: true,
                                          bounds: rbBounds,
                                        }),
                                        enabled: true,
                                        endSec: Math.max(0.1, val),
                                      },
                                    })
                                  );
                                }}
                                className="w-16 rounded border border-white/15 bg-[#1b1633] px-1.5 py-0.5 text-center text-[11px] text-white"
                              />
                            </label>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Section 3: MASK01–04, MASK06, MASK07, MASK08, MASK10 Multi-Layer Stack */}
                    <div className="space-y-2.5 rounded-xl border border-white/10 bg-black/20 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-[11px] font-bold text-violet-200">
                            3. MASK01–04 · MASK06 · MASK07 · MASK08 · MASK10 · Multi-Layer Stack (tối đa {MAX_COMPOSITING_LAYERS_PER_SCENE} lớp/cảnh)
                          </div>
                          <div className="text-[10px] text-purple-200/65">
                            Chồng thêm lớp PiP tạo hình + feather, tách nền xanh Chroma Key, Blend mode hoặc Double Exposure.
                          </div>
                        </div>
                      </div>

                      {/* Quick add buttons */}
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleAddCompositingLayer("pip")}
                          className="inline-flex items-center gap-1 rounded-lg border border-violet-400/40 bg-violet-500/15 px-2.5 py-1 text-[10px] font-semibold text-violet-100 hover:bg-violet-500/25"
                        >
                          <Plus className="h-3 w-3" />
                          <span>PiP (MASK01–04)</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleAddCompositingLayer("chroma_key")
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1 text-[10px] font-semibold text-emerald-100 hover:bg-emerald-500/25"
                        >
                          <Plus className="h-3 w-3" />
                          <span>Chroma Key (MASK06)</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAddCompositingLayer("blend")}
                          className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-2.5 py-1 text-[10px] font-semibold text-cyan-100 hover:bg-cyan-500/25"
                        >
                          <Plus className="h-3 w-3" />
                          <span>Blend (MASK08)</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleAddCompositingLayer("double_exposure")
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-pink-400/40 bg-pink-500/15 px-2.5 py-1 text-[10px] font-semibold text-pink-100 hover:bg-pink-500/25"
                        >
                          <Plus className="h-3 w-3" />
                          <span>Double Exposure (MASK10)</span>
                        </button>
                      </div>

                      {compLayers.length === 0 ? (
                        <div className="rounded-lg border border-dashed border-white/10 px-3 py-2 text-[10px] text-purple-200/55">
                          Chưa có lớp ghép nào trên SC-0{activeScNum}. Bấm các nút + ở trên để thêm lớp.
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {compLayers.map((layer, layerIdx) => {
                            const kindLabel =
                              layer.kind === "pip"
                                ? "PiP · MASK01–04"
                                : layer.kind === "chroma_key"
                                  ? "Chroma Key · MASK06"
                                  : layer.kind === "blend"
                                    ? "Blend · MASK08"
                                    : "Double Exposure · MASK10";
                            const layerBounds = layer.bounds ?? {
                              xPct: 58,
                              yPct: 10,
                              widthPct: 36,
                              heightPct: 24,
                            };
                            const layerOpacity =
                              layer.opacity ??
                              (layer.kind === "blend" ||
                              layer.kind === "double_exposure"
                                ? 0.35
                                : 1.0);

                            return (
                              <div
                                key={layer.id}
                                className="space-y-2 rounded-lg border border-white/10 bg-[#15112a]/85 p-2.5"
                              >
                                {/* Layer header: toggle, kind, zIndex up/down, delete */}
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateLayerById(layer.id, (prev) => ({
                                          ...prev,
                                          enabled: !prev.enabled,
                                        }))
                                      }
                                      className={`rounded border px-2 py-0.5 text-[10px] font-bold ${
                                        layer.enabled
                                          ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-200"
                                          : "border-white/15 bg-white/5 text-purple-300/65"
                                      }`}
                                    >
                                      {layer.enabled ? "Bật" : "Tắt"}
                                    </button>
                                    <span className="text-[11px] font-bold text-white">
                                      #{layerIdx + 1} · {kindLabel}
                                    </span>
                                  </div>

                                  <div className="flex items-center gap-1.5">
                                    <label className="inline-flex items-center gap-1 text-[10px] text-purple-200/80">
                                      <span>zIndex:</span>
                                      <input
                                        type="number"
                                        min={0}
                                        max={99}
                                        value={layer.zIndex}
                                        onChange={(e) => {
                                          const val = Number(e.target.value);
                                          if (!Number.isFinite(val)) return;
                                          updateLayerById(layer.id, (prev) => ({
                                            ...prev,
                                            zIndex: Math.max(
                                              0,
                                              Math.min(99, Math.round(val))
                                            ),
                                          }));
                                        }}
                                        className="w-12 rounded border border-white/15 bg-[#1b1633] px-1 py-0.5 text-center text-[10px] font-semibold text-white"
                                      />
                                    </label>
                                    <button
                                      type="button"
                                      title="Giảm zIndex (đưa xuống dưới)"
                                      onClick={() =>
                                        updateLayerById(layer.id, (prev) => ({
                                          ...prev,
                                          zIndex: Math.max(0, prev.zIndex - 1),
                                        }))
                                      }
                                      className="rounded border border-white/15 bg-white/5 p-1 text-purple-200 hover:bg-white/10"
                                    >
                                      <ArrowDown className="h-3 w-3" />
                                    </button>
                                    <button
                                      type="button"
                                      title="Tăng zIndex (đưa lên trên)"
                                      onClick={() =>
                                        updateLayerById(layer.id, (prev) => ({
                                          ...prev,
                                          zIndex: Math.min(99, prev.zIndex + 1),
                                        }))
                                      }
                                      className="rounded border border-white/15 bg-white/5 p-1 text-purple-200 hover:bg-white/10"
                                    >
                                      <ArrowUp className="h-3 w-3" />
                                    </button>
                                    <button
                                      type="button"
                                      title="Xóa lớp"
                                      onClick={() => removeLayerById(layer.id)}
                                      className="rounded border border-rose-400/35 bg-rose-500/15 p-1 text-rose-200 hover:bg-rose-500/25"
                                    >
                                      <Trash2 className="h-3 w-3" />
                                    </button>
                                  </div>
                                </div>

                                {/* Source selector + local file picker */}
                                <div className="flex flex-wrap items-center gap-2 text-[10px]">
                                  <select
                                    value={
                                      mediaSourceOptions.some(
                                        (o) => o.url === layer.sourceUrl
                                      )
                                        ? layer.sourceUrl
                                        : ""
                                    }
                                    onChange={(e) => {
                                      const url = e.target.value;
                                      const found = mediaSourceOptions.find(
                                        (o) => o.url === url
                                      );
                                      updateLayerById(layer.id, (prev) => ({
                                        ...prev,
                                        sourceUrl: url,
                                        sourceLabel: found?.label ?? "",
                                        sourceMediaType:
                                          found?.mediaType ?? "image",
                                        localSessionOnly: false,
                                      }));
                                    }}
                                    className="max-w-[220px] flex-1 rounded-lg border border-white/15 bg-[#1b1633] px-2 py-1 text-[10px] text-white"
                                  >
                                    <option value="">
                                      -- Chọn ảnh / video nguồn --
                                    </option>
                                    {mediaSourceOptions.map((opt) => (
                                      <option
                                        key={`layer-src-${layer.id}-${opt.url}`}
                                        value={opt.url}
                                      >
                                        {opt.label}
                                      </option>
                                    ))}
                                  </select>

                                  <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2 py-1 font-semibold text-purple-100 hover:bg-white/10">
                                    <span>File cục bộ (0 KB R2)</span>
                                    <input
                                      type="file"
                                      accept="image/*,video/*"
                                      className="hidden"
                                      onChange={(e) => {
                                        const file = e.target.files?.[0];
                                        e.target.value = "";
                                        if (!file) return;
                                        const objUrl =
                                          URL.createObjectURL(file);
                                        kbObjectUrlsRef.current.push(objUrl);
                                        updateLayerById(layer.id, (prev) => ({
                                          ...prev,
                                          sourceUrl: objUrl,
                                          sourceLabel: file.name,
                                          sourceMediaType: file.type.startsWith(
                                            "video/"
                                          )
                                            ? "video"
                                            : "image",
                                          localSessionOnly: true,
                                        }));
                                      }}
                                    />
                                  </label>

                                  {layer.localSessionOnly &&
                                    layer.sourceLabel && (
                                      <span className="text-cyan-200">
                                        Cục bộ: {layer.sourceLabel}
                                      </span>
                                    )}
                                </div>

                                {/* Opacity + Time window */}
                                <div className="flex flex-wrap items-center gap-3 text-[10px]">
                                  <label className="inline-flex items-center gap-1.5 text-purple-200/85">
                                    <span>
                                      Độ mờ (Opacity):{" "}
                                      <strong className="text-white">
                                        {Math.round(layerOpacity * 100)}%
                                      </strong>
                                    </span>
                                    <input
                                      type="range"
                                      min={0.1}
                                      max={1}
                                      step={0.05}
                                      value={layerOpacity}
                                      onChange={(e) =>
                                        updateLayerById(layer.id, (prev) => ({
                                          ...prev,
                                          opacity: Number(e.target.value),
                                        }))
                                      }
                                      className="w-24 accent-violet-400"
                                    />
                                  </label>

                                  <label className="inline-flex items-center gap-1 text-purple-200/85">
                                    <span>Từ (s):</span>
                                    <input
                                      type="number"
                                      min={0}
                                      max={selectedSceneDurSec}
                                      step={0.1}
                                      value={layer.startSec ?? 0}
                                      onChange={(e) => {
                                        const val = Number(e.target.value);
                                        if (!Number.isFinite(val)) return;
                                        updateLayerById(layer.id, (prev) => ({
                                          ...prev,
                                          startSec: Math.max(0, val),
                                        }));
                                      }}
                                      className="w-14 rounded border border-white/15 bg-[#1b1633] px-1 py-0.5 text-center text-[10px] text-white"
                                    />
                                  </label>

                                  <label className="inline-flex items-center gap-1 text-purple-200/85">
                                    <span>Đến (s):</span>
                                    <input
                                      type="number"
                                      min={0}
                                      max={selectedSceneDurSec}
                                      step={0.1}
                                      value={
                                        layer.endSec ??
                                        Number(selectedSceneDurSec.toFixed(2))
                                      }
                                      onChange={(e) => {
                                        const val = Number(e.target.value);
                                        if (!Number.isFinite(val)) return;
                                        updateLayerById(layer.id, (prev) => ({
                                          ...prev,
                                          endSec: Math.max(0.1, val),
                                        }));
                                      }}
                                      className="w-14 rounded border border-white/15 bg-[#1b1633] px-1 py-0.5 text-center text-[10px] text-white"
                                    />
                                  </label>
                                </div>

                                {/* Bounds for pip & chroma_key */}
                                {(layer.kind === "pip" ||
                                  layer.kind === "chroma_key") && (
                                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                                    {(
                                      [
                                        {
                                          key: "xPct",
                                          label: "X (%)",
                                          min: 0,
                                          max: 95,
                                        },
                                        {
                                          key: "yPct",
                                          label: "Y (%)",
                                          min: 0,
                                          max: 95,
                                        },
                                        {
                                          key: "widthPct",
                                          label: "Rộng (%)",
                                          min: 10,
                                          max: 100,
                                        },
                                        {
                                          key: "heightPct",
                                          label: "Cao (%)",
                                          min: 10,
                                          max: 100,
                                        },
                                      ] as const
                                    ).map((field) => (
                                      <label
                                        key={`lb-${layer.id}-${field.key}`}
                                        className="flex flex-col gap-0.5 text-[10px] text-purple-200/75"
                                      >
                                        <span>{field.label}</span>
                                        <input
                                          type="number"
                                          min={field.min}
                                          max={field.max}
                                          step={1}
                                          value={layerBounds[field.key]}
                                          onChange={(e) => {
                                            const val = Number(e.target.value);
                                            if (!Number.isFinite(val)) return;
                                            const clamped = Math.max(
                                              field.min,
                                              Math.min(
                                                field.max,
                                                Math.round(val)
                                              )
                                            );
                                            updateLayerById(
                                              layer.id,
                                              (prev) => ({
                                                ...prev,
                                                bounds: {
                                                  ...(prev.bounds ??
                                                    layerBounds),
                                                  [field.key]: clamped,
                                                },
                                              })
                                            );
                                          }}
                                          className="rounded border border-white/15 bg-[#1b1633] px-1.5 py-0.5 text-[10px] font-semibold text-white"
                                        />
                                      </label>
                                    ))}
                                  </div>
                                )}

                                {/* PiP shape & feather (MASK01-04) */}
                                {layer.kind === "pip" && (
                                  <div className="flex flex-wrap items-center gap-2.5 text-[10px]">
                                    <label className="inline-flex items-center gap-1.5 text-purple-200/85">
                                      <span>Hình dáng:</span>
                                      <select
                                        value={
                                          layer.maskShape ?? "rounded_rect"
                                        }
                                        onChange={(e) =>
                                          updateLayerById(layer.id, (prev) => ({
                                            ...prev,
                                            maskShape: e.target
                                              .value as MaskShapeKind,
                                          }))
                                        }
                                        className="rounded border border-white/15 bg-[#1b1633] px-1.5 py-0.5 text-[10px] text-white"
                                      >
                                        {MASK_SHAPE_OPTIONS.map((sh) => (
                                          <option key={sh.id} value={sh.id}>
                                            {sh.label}
                                          </option>
                                        ))}
                                      </select>
                                    </label>

                                    <label className="inline-flex items-center gap-1.5 text-purple-200/85">
                                      <span>
                                        Làm mềm viền (MASK04):{" "}
                                        <strong className="text-white">
                                          {layer.featherPx ?? 0}px
                                        </strong>
                                      </span>
                                      <input
                                        type="range"
                                        min={0}
                                        max={40}
                                        step={1}
                                        value={layer.featherPx ?? 0}
                                        onChange={(e) =>
                                          updateLayerById(layer.id, (prev) => ({
                                            ...prev,
                                            featherPx: Number(e.target.value),
                                          }))
                                        }
                                        className="w-24 accent-fuchsia-400"
                                      />
                                    </label>
                                  </div>
                                )}

                                {/* Chroma Key controls (MASK06) */}
                                {layer.kind === "chroma_key" && (
                                  <div className="flex flex-wrap items-center gap-2.5 text-[10px]">
                                    <label className="inline-flex items-center gap-1 text-purple-200/85">
                                      <span>Màu tách:</span>
                                      <input
                                        type="color"
                                        value={layer.chromaColor ?? "#00ff00"}
                                        onChange={(e) =>
                                          updateLayerById(layer.id, (prev) => ({
                                            ...prev,
                                            chromaColor: e.target.value,
                                          }))
                                        }
                                        className="h-5 w-7 cursor-pointer rounded border border-white/15 bg-transparent"
                                      />
                                    </label>

                                    <label className="inline-flex items-center gap-1 text-purple-200/85">
                                      <span>
                                        Similarity:{" "}
                                        <strong className="text-white">
                                          {(
                                            layer.chromaSimilarity ?? 0.22
                                          ).toFixed(2)}
                                        </strong>
                                      </span>
                                      <input
                                        type="range"
                                        min={0.05}
                                        max={0.5}
                                        step={0.01}
                                        value={layer.chromaSimilarity ?? 0.22}
                                        onChange={(e) =>
                                          updateLayerById(layer.id, (prev) => ({
                                            ...prev,
                                            chromaSimilarity: Number(
                                              e.target.value
                                            ),
                                          }))
                                        }
                                        className="w-24 accent-emerald-400"
                                      />
                                    </label>

                                    <label className="inline-flex items-center gap-1 text-purple-200/85">
                                      <span>
                                        Blend:{" "}
                                        <strong className="text-white">
                                          {(layer.chromaBlend ?? 0.08).toFixed(
                                            2
                                          )}
                                        </strong>
                                      </span>
                                      <input
                                        type="range"
                                        min={0}
                                        max={0.3}
                                        step={0.01}
                                        value={layer.chromaBlend ?? 0.08}
                                        onChange={(e) =>
                                          updateLayerById(layer.id, (prev) => ({
                                            ...prev,
                                            chromaBlend: Number(e.target.value),
                                          }))
                                        }
                                        className="w-20 accent-emerald-400"
                                      />
                                    </label>
                                  </div>
                                )}

                                {/* Blend / Double Exposure mode (MASK08 / MASK10) */}
                                {(layer.kind === "blend" ||
                                  layer.kind === "double_exposure") && (
                                  <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                                    <span className="text-purple-200/85">
                                      Chế độ hòa trộn:
                                    </span>
                                    {COMPOSITING_BLEND_MODE_OPTIONS.map(
                                      (bm) => (
                                        <button
                                          key={`bm-${layer.id}-${bm.id}`}
                                          type="button"
                                          onClick={() =>
                                            updateLayerById(
                                              layer.id,
                                              (prev) => ({
                                                ...prev,
                                                blendMode: bm.id,
                                              })
                                            )
                                          }
                                          className={`rounded border px-2 py-0.5 font-semibold transition-colors ${
                                            (layer.blendMode ?? "screen") ===
                                            bm.id
                                              ? "border-cyan-400 bg-cyan-500/25 text-cyan-100"
                                              : "border-white/15 bg-white/5 text-purple-200/75 hover:bg-white/10"
                                          }`}
                                        >
                                          {bm.label}
                                        </button>
                                      )
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Section 4: Reset all Masking V2 */}
                    <div className="flex justify-end border-t border-white/10 pt-2.5">
                      <button
                        type="button"
                        disabled={!hasAnyCompositingInAnyScene}
                        onClick={handleResetCompositingV2}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/40 bg-rose-500/15 px-3 py-1.5 text-[11px] font-semibold text-rose-100 hover:bg-rose-500/25 disabled:opacity-40"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Đặt lại Masking V2</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Per-Scene Timeline Cards */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-purple-200/70">
              <span>Timeline từng cảnh ({ordered.length} clip · ~{Math.round(finalEstimatedVideoDurationSec)}s)</span>
              {ordered.length >= 5 && exportQuality === "1080p" && transitionMode !== "cut" && (
                <span className="text-[10px] normal-case text-amber-300">
                  ≥ 5 cảnh 1080p: tự dùng Cut để chống tràn RAM tab (chọn 720p nếu cần xfade)
                </span>
              )}
            </div>

            {ordered.map((s, idx) => (
              <div
                key={s.sceneNumber}
                className="studio-dark-subcard space-y-2 p-3 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 font-bold text-white">
                    <span>
                      #{idx + 1} · Cảnh {s.sceneNumber}: {s.title}
                    </span>
                    {s.speakingMode === "veo_lip_sync" && (
                      <span className="rounded bg-indigo-500/30 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-200">
                        Cảnh nói Veo 3 (khóa 1.0x)
                      </span>
                    )}
                    {enableLookBadge && (
                      <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
                        OOTD LOOK {idx + 1}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveScene(idx, -1)}
                      className="rounded-md border border-white/15 bg-white/5 p-1 text-purple-200 hover:bg-white/15 disabled:opacity-30"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === ordered.length - 1}
                      onClick={() => moveScene(idx, 1)}
                      className="rounded-md border border-white/15 bg-white/5 p-1 text-purple-200 hover:bg-white/15 disabled:opacity-30"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {textTimingMode !== "hidden" && (
                  <input
                    type="text"
                    value={s.overlayText}
                    onChange={(e) =>
                      updateClip(idx, { overlayText: e.target.value })
                    }
                    placeholder="Text Hook hiện trên cảnh này (bỏ trống nếu không hiện)..."
                    className="w-full rounded-lg border border-white/15 bg-black/30 px-2.5 py-1.5 text-xs text-purple-50"
                  />
                )}

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="mb-0.5 block text-[10px] text-purple-200/60">
                      Cắt từ giây
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.1"
                      value={s.trimStartSec}
                      onChange={(e) =>
                        updateClip(idx, { trimStartSec: e.target.value, manualTrim: true })
                      }
                      placeholder="Auto"
                      className="w-full rounded-lg border border-white/15 bg-black/30 px-2 py-1 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[10px] text-purple-200/60">
                      Lấy (giây)
                    </label>
                    <input
                      type="number"
                      min="1"
                      step="0.1"
                      value={s.trimDurationSec}
                      onChange={(e) =>
                        updateClip(idx, { trimDurationSec: e.target.value, manualTrim: true })
                      }
                      placeholder="Hết clip"
                      className="w-full rounded-lg border border-white/15 bg-black/30 px-2 py-1 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[10px] text-purple-200/60">
                      Tốc độ
                    </label>
                    <select
                      value={
                        s.speedProfile === "ramp_editorial"
                          ? "ramp"
                          : String(s.speed)
                      }
                      onChange={(e) => {
                        if (e.target.value === "ramp") {
                          updateClip(idx, {
                            speedProfile: "ramp_editorial",
                            speed: 1,
                          });
                        } else {
                          updateClip(idx, {
                            speedProfile: "normal",
                            speed: Number(e.target.value),
                          });
                        }
                      }}
                      className="w-full rounded-lg border border-white/15 bg-[#1b1633] px-2 py-1 text-xs text-white"
                    >
                      <option value="1">1.0x (Chuẩn 8s)</option>
                      <option value="ramp">Speed Ramp</option>
                      <option value="0.8">0.8x (Chậm mượt)</option>
                      <option value="1.25">1.25x (Nhanh)</option>
                      <option value="1.5">1.5x (TikTok nhanh)</option>
                    </select>
                  </div>
                </div>

                {preflightBlockers
                  .filter((m) => m.sceneNumber === s.sceneNumber)
                  .map((msg, mIdx) => (
                    <div
                      key={`tl-${msg.code}-${mIdx}`}
                      role="alert"
                      className="rounded-lg border border-amber-400/45 bg-rose-500/15 px-2.5 py-2 text-[11px] text-amber-100"
                    >
                      <p className="font-medium text-rose-100">{msg.message}</p>
                      {renderPreflightBlockerActions(msg)}
                    </div>
                  ))}
              </div>
            ))}
          </div>

          {/* Quality + Export Button */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setExportQuality("720p")}
              className={`rounded-xl border px-3 py-2 text-left text-xs ${
                exportQuality === "720p"
                  ? "border-violet-400 bg-violet-600/30 text-white"
                  : "border-white/15 bg-white/5 text-purple-200"
              }`}
            >
              <div className="font-semibold">720p Nhanh (Khuyên dùng)</div>
              <div className="text-[10px] opacity-70">24fps · Nhanh 2–3× &amp; nhẹ RAM</div>
            </button>
            <button
              type="button"
              onClick={() => setExportQuality("1080p")}
              className={`rounded-xl border px-3 py-2 text-left text-xs ${
                exportQuality === "1080p"
                  ? "border-violet-400 bg-violet-600/30 text-white"
                  : "border-white/15 bg-white/5 text-purple-200"
              }`}
            >
              <div className="font-semibold">1080p Full HD</div>
              <div className="text-[10px] opacity-70">30fps · Chuẩn nét cao TikTok/Reels</div>
            </button>
          </div>

          {voiceDurationSec !== null &&
            voiceDurationSec > finalEstimatedVideoDurationSec + 1.5 && (
              <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                <strong>Cảnh báo lệch thời lượng:</strong> Voiceover dài{" "}
                <strong>{voiceDurationSec.toFixed(1)}s</strong> &gt; Video ước tính{" "}
                <strong>{finalEstimatedVideoDurationSec.toFixed(1)}s</strong>.
              </div>
            )}

          {!preflight.canProceed && preflightBlockers.length > 0 && (
            <div
              role="alert"
              className="space-y-2 rounded-xl border border-rose-400/50 bg-gradient-to-br from-amber-500/15 to-rose-500/20 p-3.5 text-xs text-rose-100"
            >
              <div className="font-bold text-amber-200">
                Preflight Gate · Chặn xuất MP4 ({preflightBlockers.length} mục cần xử lý)
              </div>
              <div className="space-y-2">
                {preflightBlockers.map((msg, idx) => (
                  <div
                    key={`gate-${msg.code}-${msg.sceneNumber ?? idx}`}
                    className="rounded-lg border border-white/10 bg-black/25 p-2.5"
                  >
                    <p className="text-[11px] leading-relaxed text-rose-100">
                      {msg.message}
                    </p>
                    {renderPreflightBlockerActions(msg)}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={stitching}
                onClick={handleExport}
                className="btn-ai-magic inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold disabled:opacity-50"
              >
                {stitching ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>{progressText || "Đang dựng video..."}</span>
                  </>
                ) : (
                  <>
                    <Wand2 className="h-4 w-4" />
                    <span>
                      Agent 06B · Xuất MP4 9:16 ({exportQuality})
                      {audioConfig.keepNativeAudio ? " + Tiếng gốc" : ""}
                      {audioConfig.autoSfxMode !== "none" ? ` + SFX` : ""}
                    </span>
                  </>
                )}
              </button>
              {stitching && (
                <button
                  type="button"
                  disabled={cancelling}
                  onClick={handleCancelExport}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-400/40 bg-rose-500/20 px-3.5 py-3 text-xs font-bold text-rose-100 hover:bg-rose-500/30 disabled:opacity-50"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                  <span>{cancelling ? "Đang hủy..." : "Hủy"}</span>
                </button>
              )}
            </div>

            {stitching && stageProgress && (
              <div className="space-y-1 rounded-xl border border-white/10 bg-black/25 px-3 py-2 text-[11px]">
                <div className="flex items-center justify-between text-purple-200/85">
                  <span>
                    {stageProgress.stage} ({stageProgress.stageIndex + 1}/
                    {stageProgress.totalStages})
                  </span>
                  <span className="font-semibold text-violet-300">
                    ~{Math.round(stageProgress.overallProgress * 100)}% (ước lượng)
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-violet-500 to-cyan-400 transition-all duration-200"
                    style={{
                      width: `${Math.max(4, Math.round(stageProgress.overallProgress * 100))}%`,
                    }}
                  />
                </div>
              </div>
            )}

            {!stitching && progressText && !error && (
              <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-[11px] text-purple-100/90">
                {progressText}
              </div>
            )}
          </div>
        </div>

        {/* Right 2 cols: Final MP4 Preview & Cloud Actions */}
        <div className="space-y-3 lg:col-span-2">
          <div className="aspect-[9/16] overflow-hidden rounded-2xl border border-white/15 bg-black/50">
            {previewUrl ? (
              <video
                src={previewUrl}
                controls
                playsInline
                className="h-full w-full object-contain"
              />
            ) : (
              <div className="flex h-full flex-col items-center justify-center p-6 text-center text-xs text-purple-200/50">
                <Wand2 className="mb-2 h-8 w-8 text-violet-400/50" />
                <span>Video thành phẩm 9:16 sẽ hiển thị tại đây sau khi bấm Xuất MP4</span>
              </div>
            )}
          </div>

          {previewUrl && (
            <div className="space-y-2">
              {localOutputBlob ? (
                <button
                  type="button"
                  onClick={() =>
                    void shareOrDownloadVideoBlob(
                      localOutputBlob,
                      `${productName.slice(0, 26)}-${localOutputTag}.mp4`
                    )
                  }
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-500"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Tải / Lưu MP4 về máy</span>
                </button>
              ) : (
                <a
                  href={buildMediaDownloadUrl(
                    previewUrl,
                    `${productName.slice(0, 30)}-9x16.mp4`
                  )}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-500"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Tải MP4 về máy</span>
                </a>
              )}

              {localOutputBlob && (
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={async () => {
                      setExportToolStatus("Đang chụp ảnh bìa JPG (REN08)...");
                      const res = await extractThumbnailFromVideo({
                        source: localOutputBlob,
                        atSec: 1.0,
                        format: "image/jpeg",
                      });
                      if (res) {
                        await shareOrDownloadVideoBlob(
                          res.blob,
                          `${productName.slice(0, 24)}-thumb.jpg`
                        );
                        setExportToolStatus(`Đã tải ảnh bìa ${res.width}×${res.height} JPG.`);
                      } else {
                        setExportToolStatus("Không trích được ảnh bìa.");
                      }
                    }}
                    className="rounded-lg border border-cyan-400/35 bg-cyan-500/15 px-2 py-1.5 text-[10px] font-semibold text-cyan-100 hover:bg-cyan-500/25"
                  >
                    Ảnh bìa (REN08)
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      setExportToolStatus("Đang xuất GIF 3s 360px (REN09)...");
                      try {
                        const job = exportShortGifViaQueue({
                          source: localOutputBlob,
                          startSec: 0,
                          durationSec: 3,
                          widthPx: 360,
                          fps: 10,
                        });
                        const gifBlob = await job.promise;
                        await shareOrDownloadVideoBlob(
                          gifBlob,
                          `${productName.slice(0, 24)}-preview.gif`
                        );
                        setExportToolStatus(
                          `Đã tải GIF 3s (${(gifBlob.size / 1024).toFixed(0)} KB).`
                        );
                      } catch {
                        setExportToolStatus("Xuất GIF thất bại.");
                      }
                    }}
                    className="rounded-lg border border-fuchsia-400/35 bg-fuchsia-500/15 px-2 py-1.5 text-[10px] font-semibold text-fuchsia-100 hover:bg-fuchsia-500/25"
                  >
                    GIF 3s (REN09)
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      setExportToolStatus("Đang tách Audio MP3 (REN10)...");
                      try {
                        const mp3File = await extractMp3FromVideoBlob(
                          localOutputBlob,
                          `${productName.slice(0, 24)}.mp3`
                        );
                        await shareOrDownloadVideoBlob(mp3File, mp3File.name);
                        setExportToolStatus(
                          `Đã tải MP3 (${(mp3File.size / 1024).toFixed(0)} KB).`
                        );
                      } catch {
                        setExportToolStatus("Video không có luồng âm thanh để tách MP3.");
                      }
                    }}
                    className="rounded-lg border border-amber-400/35 bg-amber-500/15 px-2 py-1.5 text-[10px] font-semibold text-amber-100 hover:bg-amber-500/25"
                  >
                    Audio MP3 (REN10)
                  </button>
                </div>
              )}

              {exportToolStatus && (
                <div className="text-[10px] text-cyan-200/90">{exportToolStatus}</div>
              )}

              {localOutputBlob && (
                <button
                  type="button"
                  disabled={uploadingBlob}
                  onClick={handleSaveToCloud}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-violet-400/40 bg-violet-500/20 px-3 py-2 text-xs font-semibold text-violet-100 hover:bg-violet-500/30 disabled:opacity-50"
                >
                  {uploadingBlob ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CloudUpload className="h-3.5 w-3.5" />
                  )}
                  <span>Lưu thành phẩm lên Cloud R2</span>
                </button>
              )}

              {savedFinalMp4Url && (
                <button
                  type="button"
                  disabled={deletingFinal}
                  onClick={handleDeleteSavedFinal}
                  className="inline-flex w-full items-center justify-center gap-1 rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-1.5 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/20 disabled:opacity-50"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>Xóa bản lưu R2 (giải phóng dung lượng)</span>
                </button>
              )}
            </div>
          )}

          {/* P2.4 Accordion 1: Export Nâng Cao & Local Cache (REN01-05 · REN11 — Default OFF) */}
          <div className="rounded-xl border border-white/10 bg-black/25 p-2.5 text-[10px]">
            <button
              type="button"
              onClick={async () => {
                const next = !showExportP24;
                setShowExportP24(next);
                if (next) {
                  const st = await localMediaCache.getStats();
                  setCacheStatsText(
                    `${st.entryCount} mục · ${(st.totalBytes / (1024 * 1024)).toFixed(1)} / 250 MB (${st.backend})`
                  );
                }
              }}
              className="flex w-full items-center justify-between gap-2 text-left font-semibold text-cyan-200"
            >
              <span>Xuất bản nâng cao &amp; Cache (REN01–05 · REN11)</span>
              {showExportP24 ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
            {showExportP24 && (
              <div className="mt-2 space-y-2 border-t border-white/10 pt-2 text-purple-100">
                <div className="grid grid-cols-2 gap-1.5">
                  <label className="flex flex-col gap-0.5">
                    <span>REN03 · Tỷ lệ khung</span>
                    <select
                      value={exportOptionsV2.aspectRatio ?? "9:16"}
                      onChange={(e) =>
                        updateExportOptionsV2((prev) => ({
                          ...prev,
                          aspectRatio: e.target.value as ExportAspectRatio,
                        }))
                      }
                      className="rounded border border-white/15 bg-black/40 px-1.5 py-1 text-white"
                    >
                      {EXPORT_ASPECT_RATIO_DEFS.map((ar) => (
                        <option key={ar.id} value={ar.id}>
                          {ar.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-0.5">
                    <span>REN03 · Chế độ khung</span>
                    <select
                      value={exportOptionsV2.fitMode ?? "fill"}
                      onChange={(e) =>
                        updateExportOptionsV2((prev) => ({
                          ...prev,
                          fitMode: e.target.value as ExportFitMode,
                        }))
                      }
                      className="rounded border border-white/15 bg-black/40 px-1.5 py-1 text-white"
                    >
                      <option value="fill">Fill (Crop kín)</option>
                      <option value="fit_black">Fit (Viền đen)</option>
                      <option value="fit_blur">Fit (Nền mờ)</option>
                    </select>
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <label className="flex flex-col gap-0.5">
                    <span>REN04 · Mức nén CRF</span>
                    <select
                      value={exportOptionsV2.compressionPreset ?? "standard"}
                      onChange={(e) =>
                        updateExportOptionsV2((prev) => ({
                          ...prev,
                          compressionPreset: e.target.value as ExportCompressionPreset,
                        }))
                      }
                      className="rounded border border-white/15 bg-black/40 px-1.5 py-1 text-white"
                    >
                      <option value="standard">Chuẩn (CRF 24/21)</option>
                      <option value="light">Nhẹ (CRF 27)</option>
                      <option value="high">Cao (CRF 19)</option>
                      <option value="custom">Tùy chỉnh (18–28)</option>
                    </select>
                  </label>
                  {exportOptionsV2.compressionPreset === "custom" && (
                    <label className="flex flex-col gap-0.5">
                      <span>CRF ({exportOptionsV2.customCrf ?? 23})</span>
                      <input
                        type="range"
                        min={18}
                        max={28}
                        step={1}
                        value={exportOptionsV2.customCrf ?? 23}
                        onChange={(e) =>
                          updateExportOptionsV2((prev) => ({
                            ...prev,
                            customCrf: Number(e.target.value),
                          }))
                        }
                        className="accent-cyan-400"
                      />
                    </label>
                  )}
                </div>
                <div className="space-y-1">
                  <label className="inline-flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={Boolean(exportOptionsV2.muteOutput)}
                      onChange={(e) =>
                        updateExportOptionsV2((prev) => ({
                          ...prev,
                          muteOutput: e.target.checked,
                        }))
                      }
                      className="h-3.5 w-3.5 accent-amber-400"
                    />
                    <span>REN11 · Xuất video không tiếng (Mute -an)</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={Boolean(exportOptionsV2.enableLocalCache)}
                      onChange={(e) =>
                        updateExportOptionsV2((prev) => ({
                          ...prev,
                          enableLocalCache: e.target.checked,
                        }))
                      }
                      className="h-3.5 w-3.5 accent-emerald-400"
                    />
                    <span>REN02 · Cache local từng cảnh (IndexedDB ≤250MB)</span>
                  </label>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-white/10 pt-1.5">
                  <span className="text-[9px] text-purple-200/75">
                    Cache: {cacheStatsText ?? "Sẵn sàng"}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      await localMediaCache.clear();
                      const st = await localMediaCache.getStats();
                      setCacheStatsText(
                        `${st.entryCount} mục · 0.0 / 250 MB (${st.backend})`
                      );
                    }}
                    className="rounded border border-white/15 bg-white/5 px-2 py-0.5 text-[9px] text-purple-100 hover:bg-white/15"
                  >
                    Xóa Cache
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    disabled={stitching || batchRunning || ordered.length === 0}
                    onClick={async () => {
                      setExportToolStatus("Đang tạo Proxy Preview 360p/15fps (REN01, local)...");
                      try {
                        const job = startAutoEditMp4Job(
                          buildEffectiveRenderParams({
                            exportQuality: "720p",
                            exportOptionsOverride: { proxyPreview: true },
                          })
                        );
                        const proxyBlob = await job.promise;
                        const proxyUrl = URL.createObjectURL(proxyBlob);
                        setLocalOutputBlob(proxyBlob);
                        setLocalOutputTag("proxy-360p");
                        setLocalOutputUrl(proxyUrl);
                        setExportToolStatus(
                          `Xong Proxy 360p (${(proxyBlob.size / 1024).toFixed(0)} KB · chỉ lưu local).`
                        );
                      } catch {
                        setExportToolStatus("Tạo Proxy 360p thất bại.");
                      }
                    }}
                    className="flex-1 rounded-lg border border-cyan-400/35 bg-cyan-500/15 px-2 py-1.5 font-semibold text-cyan-100 hover:bg-cyan-500/25 disabled:opacity-50"
                  >
                    Proxy 360p (REN01)
                  </button>
                  {!batchRunning ? (
                    <button
                      type="button"
                      disabled={stitching || ordered.length === 0}
                      onClick={async () => {
                        setBatchRunning(true);
                        setBatchResults([]);
                        // Capture ONE immutable snapshot at click time for the entire batch run
                        const batchSnapshot = buildEffectiveRenderParams({
                          exportOptionsOverride: { proxyPreview: false },
                        });
                        const runner = runSequentialBatchExports({
                          variants: [
                            { id: "v_916", label: "720p 9:16", quality: "720p", aspectRatio: "9:16" },
                            { id: "v_45", label: "720p 4:5", quality: "720p", aspectRatio: "4:5" },
                          ],
                          onProgress: (p) =>
                            setExportToolStatus(
                              `Batch REN05 (${p.currentIndex + 1}/${p.total}): ${p.variantLabel}...`
                            ),
                          runVariant: async (variant, _idx, _tot, sig) => {
                            const variantExportOpts: AutoEditV2ExportOptionsConfig = {
                              ...(batchSnapshot.v2Config?.exportOptions ?? {}),
                              aspectRatio: variant.aspectRatio,
                              proxyPreview: false,
                            };
                            const job = startAutoEditMp4Job({
                              ...batchSnapshot,
                              exportQuality: variant.quality,
                              v2Config: {
                                ...(batchSnapshot.v2Config ?? {}),
                                exportOptions: variantExportOpts,
                              },
                            });
                            sig.registerCancel(() => {
                              void job.cancel();
                            });
                            return job.promise;
                          },
                        });
                        batchCancelRef.current = runner.cancel;
                        const results = await runner.promise;
                        batchCancelRef.current = null;
                        setBatchResults(results);
                        setBatchRunning(false);
                        setExportToolStatus(
                          `Batch xong: ${results.filter((r) => r.status === "done").length}/${results.length} biến thể.`
                        );
                      }}
                      className="flex-1 rounded-lg border border-violet-400/35 bg-violet-500/15 px-2 py-1.5 font-semibold text-violet-100 hover:bg-violet-500/25 disabled:opacity-50"
                    >
                      Batch 9:16+4:5 (REN05)
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => batchCancelRef.current?.()}
                      className="flex-1 rounded-lg border border-rose-400/40 bg-rose-500/20 px-2 py-1.5 font-semibold text-rose-100"
                    >
                      Hủy Batch
                    </button>
                  )}
                </div>
                {batchResults.length > 0 && (
                  <div className="space-y-1">
                    {batchResults.map((r) => (
                      <div key={r.variant.id} className="flex items-center justify-between text-[9px]">
                        <span>
                          {r.variant.label}: {r.status}
                        </span>
                        {r.blob && (
                          <button
                            type="button"
                            onClick={() =>
                              void shareOrDownloadVideoBlob(
                                r.blob!,
                                `${productName.slice(0, 20)}-${r.variant.id}.mp4`
                              )
                            }
                            className="text-emerald-300 underline"
                          >
                            Tải ({(r.blob.size / 1024).toFixed(0)} KB)
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* P2.4 Accordion 2: Opt-in Video QC (QC01-11 · QC13) */}
          <div className="rounded-xl border border-white/10 bg-black/25 p-2.5 text-[10px]">
            <button
              type="button"
              onClick={() => setShowQcPanel((p) => !p)}
              className="flex w-full items-center justify-between gap-2 text-left font-semibold text-emerald-200"
            >
              <span>Kiểm tra chất lượng QC (Opt-in · QC01–13)</span>
              {showQcPanel ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
            {showQcPanel && (
              <div className="mt-2 space-y-2 border-t border-white/10 pt-2">
                <button
                  type="button"
                  disabled={runningQc || (!localOutputBlob && ordered.length === 0)}
                  onClick={async () => {
                    const targetSrc = localOutputBlob ?? ordered[0]?.videoUrl;
                    if (!targetSrc) return;
                    setRunningQc(true);
                    try {
                      const rep = await runOptInVideoQc({
                        source: targetSrc,
                        deliveryMode: briefDeliveryMode,
                        checks: {
                          visual: true,
                          audio: true,
                          blur: true,
                          duplicateFrames: true,
                          filmstrip: true,
                        },
                      });
                      setQcReport(rep);
                    } finally {
                      setRunningQc(false);
                    }
                  }}
                  className="w-full rounded-lg border border-emerald-400/40 bg-emerald-500/20 px-2.5 py-1.5 font-semibold text-emerald-100 hover:bg-emerald-500/30 disabled:opacity-50"
                >
                  {runningQc
                    ? "Đang chạy QC (Metadata · Hình · Tiếng · Filmstrip)..."
                    : localOutputBlob
                      ? "Chạy QC trên MP4 vừa xuất"
                      : "Chạy QC trên Cảnh SC-01"}
                </button>
                {qcReport && (
                  <div className="space-y-1.5">
                    <div className="max-h-40 space-y-1 overflow-y-auto pr-1">
                      {qcReport.checks.map((c) => (
                        <div
                          key={c.id}
                          className="flex items-start justify-between gap-1.5 rounded border border-white/10 bg-black/30 px-1.5 py-1"
                        >
                          <span className="font-semibold text-purple-100">{c.id}</span>
                          <span className="flex-1 text-purple-200/85">{c.summary}</span>
                          <span
                            className={`rounded px-1 text-[9px] font-bold uppercase ${
                              c.status === "pass"
                                ? "bg-emerald-500/25 text-emerald-200"
                                : c.status === "warn"
                                  ? "bg-amber-500/25 text-amber-200"
                                  : c.status === "fail"
                                    ? "bg-rose-500/25 text-rose-200"
                                    : "bg-white/10 text-purple-200/60"
                            }`}
                          >
                            {c.status}
                          </span>
                        </div>
                      ))}
                    </div>
                    {qcReport.filmstripDataUrls && qcReport.filmstripDataUrls.length > 0 && (
                      <div className="grid grid-cols-5 gap-1">
                        {qcReport.filmstripDataUrls.map((url, idx) => (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            key={idx}
                            src={url}
                            alt={`QC frame ${idx + 1}`}
                            className="aspect-[9/16] w-full rounded border border-white/15 object-cover"
                          />
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* P2.2–P2.3 / HK03 Final Edit QA & Metadata Duplicate Footage Panel (0 token · read-only) */}
          {(() => {
            // HK03: Always build QA timeline from the exact effective render snapshot
            const effectiveParams = buildEffectiveRenderParams();
            const sceneMetaMap = new Map(scenes.map((sc) => [sc.sceneNumber, sc]));
            const effectsByScene = new Map(
              (effectiveParams.v2Config?.sceneEffects ?? []).map((se) => [se.sceneNumber, se])
            );
            const timelineSpecs = effectiveParams.scenes.map((sc) => {
              const meta = sceneMetaMap.get(sc.sceneNumber);
              const eff = effectsByScene.get(sc.sceneNumber);
              const probedDur = measuredClipDurations[sc.videoUrl];
              let rawDurationSec = 8;
              let durationSource:
                | "measured_media"
                | "motion_qa_measured"
                | "motion_qa_estimated"
                | "fallback_estimated" = "fallback_estimated";
              let durationEstimated = true;

              if (typeof probedDur === "number" && probedDur > 0.2) {
                rawDurationSec = probedDur;
                durationSource = "measured_media";
                durationEstimated = false;
              } else if (
                typeof meta?.motionQa?.measuredDurationSec === "number" &&
                meta.motionQa.measuredDurationSec > 0.2
              ) {
                rawDurationSec = meta.motionQa.measuredDurationSec;
                durationSource = "motion_qa_measured";
                durationEstimated = false;
              } else if (
                typeof meta?.motionQa?.estimatedDurationSec === "number" &&
                meta.motionQa.estimatedDurationSec > 0.2
              ) {
                rawDurationSec = meta.motionQa.estimatedDurationSec;
                durationSource = "motion_qa_estimated";
                durationEstimated = true;
              }

              const trimStart = Number.parseFloat(sc.trimStartSec || "0");
              const trimDur = Number.parseFloat(sc.trimDurationSec || "");
              return {
                sceneNumber: sc.sceneNumber,
                sourceClipId: sc.videoUrl,
                rawDurationSec,
                durationSource,
                durationEstimated,
                trimStartSec: Number.isFinite(trimStart) && trimStart > 0 ? trimStart : 0,
                trimDurationSec: Number.isFinite(trimDur) && trimDur > 0 ? trimDur : null,
                speed: sc.speed || 1,
                speedProfile: sc.speedProfile || "normal",
                speakingMode: sc.speakingMode,
                freezeFrame: eff?.freezeFrame,
                reverse: eff?.reverse,
                boomerang: eff?.boomerang,
                timeLapse: eff?.timeLapse,
                speedCurve: eff?.speedCurve,
              };
            });

            // HK03: Share exact stitch transition decision with FFmpeg renderer
            // (Veo Lip-Sync Cut lock, 1080p >= 5 scenes Cut guard, and Loop Ending / post-stitch Cut lock)
            const loopCfg = effectiveParams.v2Config?.smartEditing?.loopEnding;
            const postStitchActive = hasPostStitchSmartEditConfig({
              v2Config: effectiveParams.v2Config,
              keepNativeAudio: Boolean(effectiveParams.audioConfig?.keepNativeAudio),
              sceneCount: timelineSpecs.length,
            });
            const stitchDecision = resolveEffectiveStitchTransition({
              requestedTransition: effectiveParams.transitionMode,
              sceneCount: timelineSpecs.length,
              exportQuality: effectiveParams.exportQuality,
              hasVeoLipSync:
                effectiveParams.briefDeliveryMode === "veo_talking_head" ||
                timelineSpecs.some((ts) => ts.speakingMode === "veo_lip_sync"),
              hasPostStitchSmartEdit: postStitchActive,
              loopEndingEnabled: Boolean(
                loopCfg?.enabled && (loopCfg.loopCount ?? 0) >= 2
              ),
            });

            // HK03: Resolve per-cut transition overlaps using effective post-speed/freeze output durations
            const preTransitionMap = buildProjectTimelineMap({
              scenes: timelineSpecs,
              transitionMode: "cut",
              exportQuality: effectiveParams.exportQuality,
              briefDeliveryMode: effectiveParams.briefDeliveryMode,
              keepNativeAudio: Boolean(effectiveParams.audioConfig?.keepNativeAudio),
            });
            const effectiveSceneOutputDurations = preTransitionMap.scenes.map(
              (s) => s.sceneOutputDurSec
            );
            const perCutPlan = resolvePerCutTransitionsPlan({
              sceneNumbers: timelineSpecs.map((ts) => ts.sceneNumber),
              sceneDurations: effectiveSceneOutputDurations,
              transitionMode: stitchDecision.effectiveTransitionMode,
              transitionsV2: effectiveParams.v2Config?.transitions,
            });
            const timelineMap = buildProjectTimelineMap({
              scenes: timelineSpecs,
              transitionMode: effectiveParams.transitionMode,
              exportQuality: effectiveParams.exportQuality,
              briefDeliveryMode: effectiveParams.briefDeliveryMode,
              keepNativeAudio: Boolean(effectiveParams.audioConfig?.keepNativeAudio),
              hasPostStitchSmartEdit: postStitchActive,
              perCutOverlapSec: perCutPlan.cuts.map((c) => c.videoOverlapSec),
              perCutAudioFadeSec: perCutPlan.cuts.map((c) => c.effectiveAudioFadeSec),
              loopEnding: loopCfg?.enabled
                ? {
                    enabled: true,
                    loopCount: loopCfg.loopCount,
                    seamCrossfadeSec: loopCfg.seamCrossfadeSec,
                  }
                : undefined,
            });
            const finalQa = buildFinalEditQaReport({
              timeline: timelineMap,
              scenesMeta: effectiveParams.scenes.map((sc) => {
                const meta = sceneMetaMap.get(sc.sceneNumber);
                return {
                  sceneNumber: sc.sceneNumber,
                  clipId: sc.videoUrl,
                  videoUrl: sc.videoUrl,
                  intentionalRepeat: Boolean(sc.intentionalRepeat),
                  motionQa: meta?.motionQa ?? null,
                };
              }),
              montageEnabled: Boolean(effectiveParams.v2Config?.smartEditing?.montage?.enabled),
            });
            const hasAlerts =
              finalQa.activeErrorCount > 0 || finalQa.unintentionalDuplicateCount > 0;
            return (
              <div
                className={`rounded-xl border p-2.5 text-[10px] space-y-1.5 ${
                  hasAlerts
                    ? "border-amber-400/45 bg-amber-500/10"
                    : "border-white/10 bg-black/25"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="font-semibold text-cyan-200">
                    QA Bản dựng &amp; Lặp footage (0 token)
                  </span>
                  <div className="flex flex-wrap items-center gap-1">
                    {finalQa.timestampsEstimated && (
                      <span
                        className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-amber-200"
                        title="Một số cảnh chưa đo được thời lượng media thực tế nên đang dùng mốc ước lượng"
                      >
                        Mốc ước lượng
                      </span>
                    )}
                    {finalQa.xfadeGuarded1080p && (
                      <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-cyan-200">
                        Guard 1080p ≥5 cảnh → Cut
                      </span>
                    )}
                    <span className="rounded bg-white/10 px-1.5 py-0.5 text-[9px] text-purple-100">
                      Tổng {finalQa.timestampsEstimated ? "~" : ""}
                      {finalQa.totalFinalDurationSec}s
                      {finalQa.loopCount > 1 ? ` (×${finalQa.loopCount} loop)` : ""}
                    </span>
                  </div>
                </div>

                {finalQa.unintentionalDuplicateCount > 0 ? (
                  <div className="space-y-1">
                    {finalQa.duplicatePairs
                      .filter((p) => !p.intentional)
                      .map((p) => (
                        <div
                          key={p.id}
                          className="rounded border border-amber-400/40 bg-amber-500/15 px-2 py-1 text-amber-100"
                        >
                          ⚠️ {p.reasonVi}
                        </div>
                      ))}
                  </div>
                ) : (
                  <div className="text-emerald-200/90">
                    ✓ Không phát hiện footage lặp ngoài ý muốn trên timeline.
                  </div>
                )}

                {finalQa.duplicatePairs
                  .filter((p) => p.intentional)
                  .map((p) => (
                    <div
                      key={p.id}
                      className="rounded border border-cyan-400/25 bg-cyan-500/10 px-2 py-1 text-cyan-100"
                    >
                      ℹ️ {p.reasonVi}
                    </div>
                  ))}

                {finalQa.mappedFindings.length > 0 && (
                  <div className="space-y-1 border-t border-white/10 pt-1.5">
                    <div className="text-[9px] font-semibold text-purple-200/80">
                      Ánh xạ lỗi Motion QA lên mốc bản dựng ({finalQa.activeErrorCount} lỗi còn giữ · {finalQa.trimmedOutFindingCount} lỗi đã cắt bỏ):
                    </div>
                    <div className="max-h-32 space-y-1 overflow-y-auto pr-1">
                      {finalQa.mappedFindings.map((mf, i) => (
                        <div
                          key={`${mf.sceneNumber}-${mf.code}-${i}`}
                          className={`rounded border px-1.5 py-1 ${
                            mf.trimmedOut
                              ? "border-emerald-400/25 bg-emerald-500/10 text-emerald-200/80 line-through"
                              : mf.severity === "error"
                                ? "border-rose-400/35 bg-rose-500/15 text-rose-100"
                                : "border-amber-400/30 bg-amber-500/10 text-amber-100"
                          }`}
                        >
                          <strong>SC-0{mf.sceneNumber}</strong>{" "}
                          {mf.trimmedOut
                            ? `(đã cắt bỏ đoạn nguồn ${mf.sourceStartSec}–${mf.sourceEndSec}s)`
                            : `→ bản dựng ${mf.finalOccurrences
                                .map((o) => `${o.finalStartSec}–${o.finalEndSec}s`)
                                .join(", ")}`}{" "}
                          · {mf.labelVi}
                          {mf.timestampEstimated ? " (mốc ước lượng)" : ""}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="text-[9px] text-purple-200/60">
                  Chỉ cảnh báo tham khảo — không tự xóa cảnh hay đổi timeline, bạn tự quyết định trước khi xuất MP4.
                </div>
              </div>
            );
          })()}
        </div>
      </div>
    </div>
  );
}

