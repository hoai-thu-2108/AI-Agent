"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  CloudUpload,
  Download,
  Loader2,
  Palette,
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
import type {
  AutoEditPacingPreset,
  AutoEditSpeedProfile,
  AutoEditTextPosition,
  AutoEditTextPreset,
  AutoEditTransitionMode,
} from "@/lib/ai/skills/auto-edit-pacing.skill";
import type {
  AudioMasterConfig,
  AutoEditColorPreset,
  AutoEditSavedConfig,
  AutoEditTextTimingMode,
  AutoEditV2Config,
  AutoEditV2SceneEffectConfig,
  AvailableStaticImageOption,
  CameraAnchorPreset,
  CameraKenBurnsPreset,
  CameraPanDirection,
  CameraTiltDirection,
  DeliveryMode,
  SceneSpeakingMode,
} from "@/types/agent";

export interface VisualSceneInput {
  sceneNumber: number;
  title: string;
  videoUrl: string;
  defaultText?: string;
  voiceText?: string;
  speakingMode?: SceneSpeakingMode;
}

export interface VisualEditorStudioProps {
  briefId: number;
  productName: string;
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
}

const COLOR_PRESETS: Array<{ id: AutoEditColorPreset; label: string }> = [
  { id: "raw", label: "Raw (Nguyên bản 100%)" },
  { id: "clean_seoul", label: "Clean Seoul Daylight" },
  { id: "warm_cafe", label: "Warm Cafe Film" },
  { id: "crisp_fabric", label: "Crisp Fabric Detail" },
];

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
  const [sceneEffectsV2, setSceneEffectsV2] = useState<
    AutoEditV2SceneEffectConfig[]
  >(() => savedV2Config?.sceneEffects ?? []);
  const [kbImageErrors, setKbImageErrors] = useState<Record<number, boolean>>(
    {}
  );
  const kbObjectUrlsRef = useRef<string[]>([]);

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

  function getSceneV2(sceneNumber: number): AutoEditV2SceneEffectConfig | undefined {
    return sceneEffectsV2.find((se) => se.sceneNumber === sceneNumber);
  }

  function updateSceneV2(
    sceneNumber: number,
    updater: (prev: AutoEditV2SceneEffectConfig) => AutoEditV2SceneEffectConfig
  ) {
    const idx = sceneEffectsV2.findIndex((se) => se.sceneNumber === sceneNumber);
    const base: AutoEditV2SceneEffectConfig =
      idx >= 0 ? sceneEffectsV2[idx] : { sceneNumber };
    const nextItem = updater(base);
    const nextList =
      idx >= 0
        ? sceneEffectsV2.map((it, i) => (i === idx ? nextItem : it))
        : [...sceneEffectsV2, nextItem];
    const cleaned = nextList.filter(
      (it) =>
        it.punchIn?.enabled ||
        it.smoothZoom?.enabled ||
        it.pan?.enabled ||
        it.tilt?.enabled ||
        it.kenBurns?.enabled ||
        it.reverse?.enabled ||
        it.boomerang?.enabled ||
        it.freezeFrame?.enabled ||
        (it.jCutLeadSec ?? 0) > 0 ||
        (it.lCutTailSec ?? 0) > 0
    );
    const nextV2: AutoEditV2Config = {
      ...(savedV2Config ?? {}),
      sceneEffects: cleaned,
    };
    setSceneEffectsV2(cleaned);
    onV2ConfigChange?.(nextV2);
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
      })),
      textTimingMode,
      enableTextFadeIn,
      textPreset,
      textPosition,
      enableWatermark,
      watermarkText,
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

  const estimatedVideoDurationSec = ordered.reduce((sum, s) => {
    const se = getSceneV2(s.sceneNumber);
    if (se?.kenBurns?.enabled) {
      const kbDur = Number(se.kenBurns.durationSec);
      return sum + (Number.isFinite(kbDur) && kbDur > 0 ? kbDur : 4.0);
    }
    const rawDur = Number(s.trimDurationSec);
    const clipDur = Number.isFinite(rawDur) && rawDur > 0.5 ? rawDur : 8;
    const spd = s.speed && s.speed > 0 ? s.speed : 1;
    return sum + clipDur / spd;
  }, 0);

  async function handleExport() {
    if (ordered.length === 0 || stitching) return;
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
      const job = startAutoEditMp4Job({
        scenes: ordered,
        exportQuality,
        briefDeliveryMode,
        transitionMode,
        textTimingMode,
        enableTextFadeIn,
        textPreset,
        textPosition,
        enableWatermark,
        watermarkText,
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
        v2Config:
          sceneEffectsV2.length > 0
            ? { ...(savedV2Config ?? {}), sceneEffects: sceneEffectsV2 }
            : savedV2Config,
        onProgress: setProgressText,
        onStageProgress: setStageProgress,
      });
      activeJobRef.current = job;
      const blob = await job.promise;

      if (localOutputUrl) URL.revokeObjectURL(localOutputUrl);
      const objectUrl = URL.createObjectURL(blob);
      setLocalOutputBlob(blob);
      setLocalOutputUrl(objectUrl);
      setProgressText("Hoàn tất! Video 9:16 sẵn sàng tải xuống hoặc lưu R2.");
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

  async function handleSaveToCloud() {
    if (!localOutputBlob) return;
    setUploadingBlob(true);
    setError(null);
    try {
      const file = new File(
        [localOutputBlob],
        `final-tiktok-${briefId}.mp4`,
        { type: "video/mp4" }
      );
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
                <option value="cut">Chuyển cảnh: Cut thẳng (Chuẩn Talking-Head)</option>
                <option value="warm_flash">Chuyển cảnh: Flash Vàng Cam (Warm Leak)</option>
                <option value="flash_white">Chuyển cảnh: Flash Trắng (Biến hình)</option>
                <option value="dissolve">Chuyển cảnh: Dissolve mượt (0.35s)</option>
                <option value="slide_left">Chuyển cảnh: Slide ngang mượt</option>
                <option value="zoom_in">Chuyển cảnh: Zoom-in cận cảnh</option>
              </select>
            </div>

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

            {/* Layer 2 toggles: Watermark + Look Badge + Auto-Caption */}
            <div className="grid gap-2 border-t border-white/10 pt-2.5 sm:grid-cols-3">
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
          </div>

          {/* Collapsible Advanced Panel (Đợt 2: Color Matching, Split-Screen 50/50, PiP) */}
          <div className="studio-dark-subcard p-3.5 text-xs">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="flex w-full items-center justify-between font-bold text-purple-100"
            >
              <span className="inline-flex items-center gap-1.5">
                <Palette className="h-4 w-4 text-pink-400" />
                Nâng cao (Đợt 2): Bộ lọc màu · Split-Screen 50/50 · PiP Sản phẩm
              </span>
              {showAdvanced ? (
                <ChevronUp className="h-4 w-4 text-purple-300" />
              ) : (
                <ChevronDown className="h-4 w-4 text-purple-300" />
              )}
            </button>

            {showAdvanced && (
              <div className="mt-3 space-y-3.5 border-t border-white/10 pt-3">
                {/* 4 Color Presets */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-purple-200/80">
                    Bộ lọc màu &amp; độ nét vi mô (không làm sai màu vải)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {COLOR_PRESETS.map((cp) => (
                      <button
                        key={cp.id}
                        type="button"
                        onClick={() => setColorPreset(cp.id)}
                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                          colorPreset === cp.id
                            ? "border-pink-400 bg-pink-500/25 text-pink-100"
                            : "border-white/15 bg-white/5 text-purple-200/80"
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

                {/* V2 P1.1: Camera Motion per scene (CAM01..CAM05 — OFF by default) */}
                <div className="space-y-2 rounded-lg border border-cyan-400/25 bg-cyan-950/20 p-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="font-semibold text-cyan-100">
                      Camera V2 (P1.1): Punch-in · Smooth Zoom · Pan · Tilt 2D · Ken Burns (Mặc định tắt)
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
                      const mode:
                        | "none"
                        | "punch_in"
                        | "zoom_in"
                        | "zoom_out"
                        | "pan"
                        | "tilt"
                        | "ken_burns" = se?.punchIn?.enabled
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
                                  Veo ≤{mode === "pan" || mode === "tilt" ? "1.15x" : "1.20x"}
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
                                    };
                                  }
                                  if (val === "pan") {
                                    return {
                                      ...prev,
                                      punchIn: undefined,
                                      smoothZoom: undefined,
                                      tilt: undefined,
                                      kenBurns: undefined,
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
                                  return {
                                    ...prev,
                                    punchIn: undefined,
                                    pan: undefined,
                                    tilt: undefined,
                                    kenBurns: undefined,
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
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Per-Scene Timeline Cards */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-purple-200/70">
              <span>Timeline từng cảnh ({ordered.length} clip · ~{Math.round(estimatedVideoDurationSec)}s)</span>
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
                        updateClip(idx, { trimStartSec: e.target.value })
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
                        updateClip(idx, { trimDurationSec: e.target.value })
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
            voiceDurationSec > estimatedVideoDurationSec + 1.5 && (
              <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                <strong>Cảnh báo lệch thời lượng:</strong> Voiceover dài{" "}
                <strong>{voiceDurationSec.toFixed(1)}s</strong> &gt; Video ước tính{" "}
                <strong>{estimatedVideoDurationSec.toFixed(1)}s</strong>.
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
                      `${productName.slice(0, 30)}-9x16.mp4`,
                      savedFinalMp4Url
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
        </div>
      </div>
    </div>
  );
}

