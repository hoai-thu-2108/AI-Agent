"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  CloudUpload,
  Download,
  Film,
  Loader2,
  Play,
  Plus,
  RotateCcw,
  Square,
  Trash2,
  Type,
  Upload,
} from "lucide-react";
import {
  shareOrDownloadVideoBlob,
  uploadFileToServer,
} from "@/lib/utils";
import {
  renderStaticBadgeLayerPng,
  renderVietnameseOverlayPng,
  type OverlayFontFamilyId,
} from "@/lib/video/canvas-overlays";
import {
  BRAND_LOGO_URL,
  type ActiveRenderJobHandle,
} from "@/lib/video/ffmpeg-pipeline";
import {
  FFmpegJobCancelledError,
  type RenderStageProgress,
} from "@/lib/video/ffmpeg-queue";
import {
  startPreEditedTextOverlayJob,
  type PreEditedTextSegmentInput,
} from "@/lib/video/text-overlay-pipeline";
import type {
  AutoEditTextPosition,
  AutoEditTextPreset,
} from "@/lib/ai/skills/auto-edit-pacing.skill";
import type { VideoBriefScene, VideoFormat } from "@/types/agent";

interface ManualSegmentItem {
  id: string;
  sceneNumber: number | null;
  sceneTitle: string;
  startSec: number | null;
  endSec: number | null;
  text: string;
  position: AutoEditTextPosition;
  lookBadge: string;
  enabled: boolean;
}

function NullableTimeSecInput({
  value,
  placeholder,
  onCommit,
  ariaLabel,
}: {
  value: number | null;
  placeholder: string;
  onCommit: (nextVal: number | null) => void;
  ariaLabel: string;
}) {
  const [draft, setDraft] = useState<string>(value === null ? "" : String(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(value === null ? "" : String(value));
    }
  }, [value, focused]);

  const commitDraft = (raw: string) => {
    const normalized = raw.trim().replace(",", ".");
    if (!normalized) {
      onCommit(null);
      setDraft("");
      return;
    }
    const parsed = Number(normalized);
    if (!Number.isFinite(parsed) || parsed < 0) {
      setDraft(value === null ? "" : String(value));
      return;
    }
    const clamped = Math.round(Math.max(0, parsed) * 100) / 100;
    onCommit(clamped);
    setDraft(String(clamped));
  };

  return (
    <input
      type="text"
      inputMode="decimal"
      aria-label={ariaLabel}
      placeholder={placeholder}
      value={draft}
      onFocus={(e) => {
        setFocused(true);
        e.currentTarget.select();
      }}
      onChange={(e) => {
        const next = e.target.value;
        if (/^[0-9]*[.,]?[0-9]*$/.test(next)) {
          setDraft(next);
          const normalized = next.trim().replace(",", ".");
          if (!normalized) {
            onCommit(null);
          } else if (!normalized.endsWith(".")) {
            const parsed = Number(normalized);
            if (Number.isFinite(parsed) && parsed >= 0) {
              onCommit(Math.round(parsed * 100) / 100);
            }
          }
        }
      }}
      onBlur={() => {
        setFocused(false);
        commitDraft(draft);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.currentTarget.blur();
        } else if (e.key === "Escape") {
          setDraft(value === null ? "" : String(value));
          setFocused(false);
          e.currentTarget.blur();
        }
      }}
      className="w-16 rounded-md border border-white/15 bg-black/35 px-1.5 py-0.5 text-[11px] text-white placeholder:text-purple-200/35 focus:border-fuchsia-400 focus:outline-none"
    />
  );
}

export interface PreEditedTextStudioProps {
  briefId: number;
  productName: string;
  briefFormat?: VideoFormat | null;
  briefScenario?: string | null;
  briefScenes?: VideoBriefScene[];
  existingSceneTitles?: string[];
  savedFinalMp4Url?: string | null;
  onFinalSaved: (finalMp4Url: string | null) => void;
}

const TEXT_PRESET_OPTIONS: Array<{ id: AutoEditTextPreset; label: string }> = [
  { id: "tiktok_pill", label: "TikTok Pill (Sắc nét)" },
  { id: "minimal_editorial", label: "Minimal Editorial" },
  { id: "viral_yellow", label: "Viral Yellow (Nổi bật)" },
  { id: "glass_blur", label: "Glass Blur (Mịn)" },
  { id: "fashion_serif", label: "Fashion Serif" },
  { id: "pastel_sticker", label: "Pastel Sticker" },
  { id: "bold_pop", label: "Bold Pop (Cực nổi)" },
];

const FONT_FAMILY_OPTIONS: Array<{ id: OverlayFontFamilyId; label: string }> = [
  { id: "auto", label: "Theo kiểu chữ (Mặc định)" },
  { id: "be_vietnam", label: "Be Vietnam Pro (Hiện đại)" },
  { id: "serif_editorial", label: "Editorial Serif (Sang trọng)" },
  { id: "modern_bold", label: "Bold Impact (Đậm nổi bật)" },
  { id: "clean_rounded", label: "Rounded Clean (Mềm mại)" },
];

const TYPO_HIGHLIGHT_COLORS: Array<{ hex: string; label: string }> = [
  { hex: "#fde047", label: "Vàng Viral" },
  { hex: "#38bdf8", label: "Xanh Cyan" },
  { hex: "#f472b6", label: "Hồng Pastel" },
  { hex: "#4ade80", label: "Xanh Neon" },
];

function makeSegId() {
  return `seg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function formatSec(sec: number): string {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const rem = s - mins * 60;
  return mins > 0 ? `${mins}:${rem.toFixed(1).padStart(4, "0")}` : `${rem.toFixed(1)}s`;
}

function parseKeywordListInput(raw: string): string[] {
  return raw
    .split(/[,;\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function buildSegmentsFromStep2Scenes(
  briefScenes: VideoBriefScene[]
): ManualSegmentItem[] {
  let lookCounter = 0;
  return briefScenes.map((sc, idx) => {
    const isIntro = sc.sceneRole === "intro_bundle";
    if (!isIntro) lookCounter += 1;
    const defaultBadge = isIntro ? "" : `LOOK ${lookCounter}`;
    return {
      id: `step2_sc_${sc.sceneNumber}_${idx}`,
      sceneNumber: sc.sceneNumber,
      sceneTitle: sc.title || `Cảnh ${sc.sceneNumber}`,
      startSec: null,
      endSec: null,
      text: (sc.onScreenText || "").trim(),
      position: "top",
      lookBadge: defaultBadge,
      enabled: true,
    };
  });
}

export function PreEditedTextStudio({
  briefId,
  productName,
  briefScenes = [],
  savedFinalMp4Url,
  onFinalSaved,
}: PreEditedTextStudioProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const activeJobRef = useRef<ActiveRenderJobHandle | null>(null);

  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoObjectUrl, setVideoObjectUrl] = useState<string | null>(null);
  const [videoDurationSec, setVideoDurationSec] = useState<number>(0);
  const [videoDimensions, setVideoDimensions] = useState<{
    w: number;
    h: number;
  } | null>(null);
  const [currentTimeSec, setCurrentTimeSec] = useState<number>(0);

  const [segments, setSegments] = useState<ManualSegmentItem[]>(() =>
    buildSegmentsFromStep2Scenes(briefScenes)
  );
  const segmentsRef = useRef<ManualSegmentItem[]>(segments);
  segmentsRef.current = segments;
  const [previewSelectedSegId, setPreviewSelectedSegId] = useState<string | null>(
    null
  );
  const [isVideoPlaying, setIsVideoPlaying] = useState<boolean>(false);

  // Toggles & Styling (synced with Step 4.2 VisualEditorStudio)
  const [enableWatermark, setEnableWatermark] = useState<boolean>(true);
  const [watermarkText, setWatermarkText] = useState<string>("Xu 1m67 Phối Đồ ↓");
  const [enableBrandLogo, setEnableBrandLogo] = useState<boolean>(true);
  const [enableLookBadge, setEnableLookBadge] = useState<boolean>(true);
  const [safeAreaEnabled, setSafeAreaEnabled] = useState<boolean>(true);
  const [textPreset, setTextPreset] = useState<AutoEditTextPreset>("tiktok_pill");
  const [fontFamily, setFontFamily] = useState<OverlayFontFamilyId>("auto");
  const [highlightColor, setHighlightColor] = useState<string>("#fde047");
  const [highlightKeywordsRaw, setHighlightKeywordsRaw] = useState<string>("");
  const [resolution, setResolution] = useState<"720p" | "1080p">("1080p");

  const [error, setError] = useState<string | null>(null);

  // Render state
  const [rendering, setRendering] = useState<boolean>(false);
  const [renderProgress, setRenderProgress] = useState<RenderStageProgress | null>(
    null
  );
  const [outputBlob, setOutputBlob] = useState<Blob | null>(null);
  const [outputUrl, setOutputUrl] = useState<string | null>(null);
  const [uploadingCloud, setUploadingCloud] = useState<boolean>(false);
  const [cloudSavedOk, setCloudSavedOk] = useState<boolean>(false);

  const [previewOverlayDataUrl, setPreviewOverlayDataUrl] = useState<string | null>(
    null
  );

  const highlightKeywords = useMemo(
    () => parseKeywordListInput(highlightKeywordsRaw),
    [highlightKeywordsRaw]
  );

  // Cleanup object URLs on unmount
  useEffect(() => {
    return () => {
      if (videoObjectUrl) URL.revokeObjectURL(videoObjectUrl);
    };
  }, [videoObjectUrl]);

  useEffect(() => {
    return () => {
      if (outputUrl) URL.revokeObjectURL(outputUrl);
    };
  }, [outputUrl]);

  // Active segment by playhead (only segments with valid startSec & endSec),
  // falling back to manually preview-selected segment so users can test font/color before entering times.
  const playheadSegment = useMemo(() => {
    return (
      segments.find(
        (s) =>
          s.enabled &&
          s.startSec !== null &&
          s.endSec !== null &&
          s.endSec > s.startSec &&
          currentTimeSec >= s.startSec - 0.02 &&
          currentTimeSec < s.endSec
      ) ?? null
    );
  }, [segments, currentTimeSec]);

  const previewSegment = useMemo(() => {
    // While playing, strictly obey [startSec, endSec] so preview matches exported MP4 1:1
    if (isVideoPlaying) return playheadSegment;
    if (playheadSegment) return playheadSegment;
    if (previewSelectedSegId) {
      return (
        segments.find((s) => s.id === previewSelectedSegId && s.enabled) ?? null
      );
    }
    return null;
  }, [isVideoPlaying, playheadSegment, previewSelectedSegId, segments]);

  const validExportSegments = useMemo<PreEditedTextSegmentInput[]>(() => {
    return segments
      .filter(
        (s): s is ManualSegmentItem & { startSec: number; endSec: number } =>
          s.enabled &&
          s.startSec !== null &&
          s.endSec !== null &&
          s.endSec > s.startSec
      )
      .map((s) => ({
        id: s.id,
        startSec: s.startSec,
        endSec: s.endSec,
        text: s.text,
        position: s.position,
        lookBadge: s.lookBadge,
        enabled: s.enabled,
      }));
  }, [segments]);

  // Render pixel-exact PNG preview whenever active segment or text style changes
  useEffect(() => {
    let cancelled = false;
    async function renderPreview() {
      if (!videoFile) {
        setPreviewOverlayDataUrl(null);
        return;
      }
      const w = 360;
      const h = 640;
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, w, h);

      const drawBytes = async (bytes: Uint8Array | null) => {
        if (!bytes) return;
        const ab = bytes.buffer.slice(
          bytes.byteOffset,
          bytes.byteOffset + bytes.byteLength
        ) as ArrayBuffer;
        const bmp = await createImageBitmap(new Blob([ab], { type: "image/png" }));
        try {
          ctx.drawImage(bmp, 0, 0, w, h);
        } finally {
          bmp.close();
        }
      };

      try {
        if (previewSegment?.text.trim()) {
          const textPng = await renderVietnameseOverlayPng({
            text: previewSegment.text.trim(),
            width: w,
            height: h,
            preset: textPreset,
            fontFamily,
            position: previewSegment.position,
            compactCaption: false,
            safeArea: { enabled: safeAreaEnabled },
            hasWatermark: enableWatermark,
            highlight: {
              enabled: true,
              keywords: highlightKeywords,
              color: highlightColor,
            },
          });
          await drawBytes(textPng);
        }

        const badgePng = await renderStaticBadgeLayerPng({
          width: w,
          height: h,
          watermarkText: enableWatermark ? watermarkText.trim() : null,
          lookBadgeText:
            enableLookBadge && previewSegment?.lookBadge.trim()
              ? previewSegment.lookBadge.trim()
              : null,
        });
        await drawBytes(badgePng);

        if (!cancelled) {
          setPreviewOverlayDataUrl(canvas.toDataURL("image/png"));
        }
      } catch {
        // ignore preview draw error
      }
    }
    void renderPreview();
    return () => {
      cancelled = true;
    };
  }, [
    videoFile,
    previewSegment?.id,
    previewSegment?.text,
    previewSegment?.position,
    previewSegment?.lookBadge,
    textPreset,
    fontFamily,
    highlightColor,
    highlightKeywords,
    safeAreaEnabled,
    enableWatermark,
    watermarkText,
    enableLookBadge,
  ]);

  function handleSelectVideoFile(file: File | null) {
    if (!file) return;
    setError(null);
    setCloudSavedOk(false);
    setOutputBlob(null);
    setOutputUrl(null);
    setVideoDurationSec(0);
    setVideoDimensions(null);
    setCurrentTimeSec(0);
    // Keep existing edited segments if user already typed timings, otherwise seed from Step 2
    setSegments((prev) =>
      prev.length > 0 ? prev : buildSegmentsFromStep2Scenes(briefScenes)
    );
    const nextUrl = URL.createObjectURL(file);
    setVideoFile(file);
    setVideoObjectUrl(nextUrl);
  }

  function updateSegment(id: string, patch: Partial<ManualSegmentItem>) {
    setSegments((prev) => {
      const next = prev.map((seg) =>
        seg.id === id ? { ...seg, ...patch } : seg
      );
      segmentsRef.current = next;
      return next;
    });
  }

  function seekPreviewTo(sec: number | null) {
    if (!videoRef.current || sec === null || !Number.isFinite(sec)) return;
    const maxT = videoDurationSec > 0 ? Math.max(0, videoDurationSec - 0.05) : sec;
    const clamped = Math.max(0, Math.min(maxT, sec));
    videoRef.current.currentTime = clamped;
    setCurrentTimeSec(round2(clamped));
  }

  function handleResetFromStep2() {
    setSegments(buildSegmentsFromStep2Scenes(briefScenes));
    setPreviewSelectedSegId(null);
  }

  function handleAddManualSegment() {
    setSegments((prev) => [
      ...prev,
      {
        id: makeSegId(),
        sceneNumber: null,
        sceneTitle: `Phân cảnh #${prev.length + 1}`,
        startSec: null,
        endSec: null,
        text: "",
        position: "top",
        lookBadge: "",
        enabled: true,
      },
    ]);
  }

  function handleJumpTo(sec: number | null) {
    if (!videoRef.current || sec === null) return;
    const t = Math.max(0, sec + 0.05);
    videoRef.current.currentTime = t;
    setCurrentTimeSec(t);
  }

  async function handleExportMp4() {
    if (!videoFile) return;
    // Blur active input so any pending decimal edit is flushed cleanly
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setError(null);
    setCloudSavedOk(false);

    const latestSegments = segmentsRef.current;
    const exportList: PreEditedTextSegmentInput[] = latestSegments
      .filter(
        (s): s is ManualSegmentItem & { startSec: number; endSec: number } =>
          s.enabled &&
          s.startSec !== null &&
          s.endSec !== null &&
          s.endSec > s.startSec
      )
      .map((s) => ({
        id: s.id,
        startSec: s.startSec,
        endSec: s.endSec,
        text: s.text,
        position: s.position,
        lookBadge: s.lookBadge,
        enabled: s.enabled,
      }));

    const incompleteCount = latestSegments.filter(
      (s) =>
        s.enabled &&
        s.text.trim() &&
        (s.startSec === null || s.endSec === null || s.endSec <= s.startSec)
    ).length;

    if (
      exportList.length === 0 &&
      !enableWatermark &&
      !enableBrandLogo
    ) {
      setError(
        "Chưa có lớp chữ nào có mốc giây hợp lệ (và bạn đang tắt cả Watermark & Logo). Hãy điền mốc giây bắt đầu → kết thúc cho ít nhất 1 cảnh."
      );
      return;
    }

    setRendering(true);
    setRenderProgress({
      jobId: "init",
      stage: "Khởi tạo",
      stageIndex: 0,
      totalStages: exportList.length + 3,
      stageProgress: 0.1,
      overallProgress: 0.02,
      message:
        incompleteCount > 0
          ? `Đang chuẩn bị FFmpeg.wasm (bỏ qua ${incompleteCount} cảnh chưa điền mốc giây)...`
          : "Đang chuẩn bị FFmpeg.wasm...",
      isEstimate: true,
    });

    try {
      const handle = startPreEditedTextOverlayJob({
        videoFile,
        segments: exportList,
        textPreset,
        fontFamily,
        resolution,
        enableWatermark,
        watermarkText,
        enableBrandLogo,
        enableLookBadge,
        safeAreaEnabled,
        enableKeywordHighlight: true,
        highlightColor,
        highlightKeywords,
        onProgress: (p) => setRenderProgress(p),
      });
      activeJobRef.current = handle;
      const blob = await handle.promise;
      setOutputBlob(blob);
      setOutputUrl(URL.createObjectURL(blob));
    } catch (err) {
      if (err instanceof FFmpegJobCancelledError) {
        setError("Đã hủy xuất video.");
      } else {
        setError(err instanceof Error ? err.message : "Xuất video MP4 thất bại.");
      }
    } finally {
      activeJobRef.current = null;
      setRendering(false);
    }
  }

  async function handleCancelExport() {
    if (activeJobRef.current) {
      await activeJobRef.current.cancel();
    }
  }

  async function handleDownloadFinal() {
    if (!outputBlob) return;
    const safeSlug = productName
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 32);
    await shareOrDownloadVideoBlob(
      outputBlob,
      `${safeSlug || "xu-video"}-text-overlay.mp4`
    );
  }

  async function handleSaveToCloud() {
    if (!outputBlob) return;
    setUploadingCloud(true);
    setError(null);
    try {
      const file = new File([outputBlob], `brief-${briefId}-text-overlay.mp4`, {
        type: "video/mp4",
      });
      const url = await uploadFileToServer(file, "final");
      const res = await fetch("/api/producer/final", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ briefId, finalMp4Url: url }),
      });
      if (!res.ok) {
        throw new Error("Lưu đường dẫn MP4 vào Neon thất bại.");
      }
      onFinalSaved(url);
      setCloudSavedOk(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lưu lên Cloud R2 thất bại.");
    } finally {
      setUploadingCloud(false);
    }
  }

  return (
    <div className="studio-dark-panel space-y-5 p-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-base font-bold text-white">
            <Type className="h-4 w-4 text-fuchsia-400" />
            4.3 · Chèn Chữ &amp; Logo cho Video đã dựng sẵn (0 Token)
          </h3>
          <p className="mt-0.5 text-xs text-purple-200/75">
            Upload 1 video MP4 9:16 đã cắt ghép sẵn → chữ từng cảnh tự lấy từ Bước 2, bạn chỉ cần điền mốc giây bắt đầu → kết thúc, chọn kiểu chữ/font/màu nhấn + Watermark &amp; Logo Xu → xuất MP4 giữ nguyên âm thanh gốc.
          </p>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="video/mp4,video/quicktime,video/webm"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0] ?? null;
            handleSelectVideoFile(f);
            e.target.value = "";
          }}
        />

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={rendering}
          className="inline-flex items-center gap-1.5 rounded-xl border border-fuchsia-400/40 bg-fuchsia-500/20 px-3.5 py-2 text-xs font-semibold text-fuchsia-100 transition hover:bg-fuchsia-500/30 disabled:opacity-60"
        >
          <Upload className="h-3.5 w-3.5" />
          <span>{videoFile ? "Đổi video MP4 khác" : "Upload video MP4 đã dựng sẵn"}</span>
        </button>
      </div>

      {/* Empty Upload Dropzone */}
      {!videoFile && (
        <div
          onClick={() => fileInputRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const f = e.dataTransfer.files?.[0] ?? null;
            if (f && f.type.startsWith("video/")) {
              handleSelectVideoFile(f);
            }
          }}
          className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-purple-400/35 bg-white/5 px-6 py-12 text-center transition hover:border-fuchsia-400/60 hover:bg-white/10"
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-fuchsia-500/20 text-fuchsia-300">
            <Film className="h-6 w-6" />
          </div>
          <p className="mt-3 text-sm font-bold text-white">
            Kéo thả hoặc bấm để chọn video MP4 9:16 đã cắt ghép nhịp
          </p>
          <p className="mt-1 max-w-md text-xs text-purple-200/70">
            Video được xử lý trực tiếp trên trình duyệt (0 token · không tốn dung lượng R2). Nội dung chữ từng cảnh đã được nạp sẵn từ Bước 2.
          </p>
        </div>
      )}

      {/* Main Studio Workspace when video is loaded */}
      {videoFile && videoObjectUrl && (
        <>
          {/* Video info + Branding / Typography / Resolution Controls */}
          <div className="space-y-4 rounded-2xl border border-white/10 bg-white/5 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2 text-purple-100">
                <span className="rounded-lg bg-violet-500/25 px-2.5 py-1 font-semibold text-violet-100">
                  🎬 {videoFile.name}
                </span>
                <span className="text-purple-200/75">
                  {(videoFile.size / (1024 * 1024)).toFixed(1)} MB
                  {videoDurationSec > 0 ? ` · ${formatSec(videoDurationSec)}` : ""}
                  {videoDimensions ? ` · ${videoDimensions.w}×${videoDimensions.h}` : ""}
                </span>
              </div>
            </div>

            {/* Watermark / Logo / Look Badge / Safe Area Toggles */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => setEnableWatermark((v) => !v)}
                className={`rounded-xl border px-3 py-1.5 font-semibold transition ${
                  enableWatermark
                    ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-100"
                    : "border-white/15 bg-white/5 text-purple-200/60"
                }`}
              >
                {enableWatermark ? "✓ " : ""}Watermark Giỏ hàng ↓
              </button>

              <button
                type="button"
                onClick={() => setEnableBrandLogo((v) => !v)}
                className={`rounded-xl border px-3 py-1.5 font-semibold transition ${
                  enableBrandLogo
                    ? "border-fuchsia-400/50 bg-fuchsia-500/20 text-fuchsia-100"
                    : "border-white/15 bg-white/5 text-purple-200/60"
                }`}
              >
                {enableBrandLogo ? "✓ " : ""}Logo Xu (Góc phải dưới)
              </button>

              <button
                type="button"
                onClick={() => setEnableLookBadge((v) => !v)}
                className={`rounded-xl border px-3 py-1.5 font-semibold transition ${
                  enableLookBadge
                    ? "border-amber-400/50 bg-amber-500/20 text-amber-100"
                    : "border-white/15 bg-white/5 text-purple-200/60"
                }`}
              >
                {enableLookBadge ? "✓ " : ""}Nhãn LOOK
              </button>

              <button
                type="button"
                onClick={() => setSafeAreaEnabled((v) => !v)}
                className={`rounded-xl border px-3 py-1.5 font-semibold transition ${
                  safeAreaEnabled
                    ? "border-violet-400/50 bg-violet-500/20 text-violet-100"
                    : "border-white/15 bg-white/5 text-purple-200/60"
                }`}
              >
                {safeAreaEnabled ? "✓ " : ""}Safe Area TikTok
              </button>
            </div>

            {/* Watermark Text + Text Style + Font Family + Resolution */}
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
              {enableWatermark && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-purple-200/80">
                    <span>Chữ Watermark Giỏ hàng</span>
                    <button
                      type="button"
                      onClick={() =>
                        setWatermarkText((prev) =>
                          prev.includes("Tủ đồ")
                            ? "Xu 1m67 Phối Đồ ↓"
                            : "Tủ đồ của Xu ↓"
                        )
                      }
                      className="text-[10px] font-semibold text-emerald-300 hover:underline"
                    >
                      Đổi nhanh: {watermarkText.includes("Tủ đồ") ? "Xu 1m67..." : "Tủ đồ của Xu ↓"}
                    </button>
                  </div>
                  <input
                    type="text"
                    value={watermarkText}
                    onChange={(e) => setWatermarkText(e.target.value)}
                    className="w-full rounded-xl border border-white/15 bg-black/30 px-3 py-1.5 text-xs text-white focus:border-emerald-400 focus:outline-none"
                  />
                </div>
              )}

              <div className="space-y-1">
                <label className="block text-[11px] text-purple-200/80">
                  Kiểu chữ (Text Style)
                </label>
                <select
                  value={textPreset}
                  onChange={(e) =>
                    setTextPreset(e.target.value as AutoEditTextPreset)
                  }
                  className="w-full rounded-xl border border-white/15 bg-slate-900 px-3 py-1.5 text-xs text-white focus:border-violet-400 focus:outline-none"
                >
                  {TEXT_PRESET_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] text-purple-200/80">
                  Font chữ
                </label>
                <select
                  value={fontFamily}
                  onChange={(e) =>
                    setFontFamily(e.target.value as OverlayFontFamilyId)
                  }
                  className="w-full rounded-xl border border-white/15 bg-slate-900 px-3 py-1.5 text-xs text-white focus:border-violet-400 focus:outline-none"
                >
                  {FONT_FAMILY_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] text-purple-200/80">
                  Độ phân giải xuất MP4
                </label>
                <div className="inline-flex w-full rounded-xl border border-white/15 bg-black/25 p-0.5 text-xs">
                  {(["1080p", "720p"] as const).map((resOpt) => (
                    <button
                      key={resOpt}
                      type="button"
                      onClick={() => setResolution(resOpt)}
                      className={`flex-1 rounded-lg py-1 font-semibold transition ${
                        resolution === resOpt
                          ? "bg-violet-500 text-white"
                          : "text-purple-200/70 hover:text-white"
                      }`}
                    >
                      {resOpt === "1080p" ? "1080p HD" : "720p Nhanh"}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Accent Color & Keyword Highlight (synced with Step 4.2) */}
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-black/20 px-3 py-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-purple-200/80">
                  Màu nhấn:
                </span>
                {TYPO_HIGHLIGHT_COLORS.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    aria-pressed={highlightColor === c.hex}
                    onClick={() => setHighlightColor(c.hex)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      highlightColor === c.hex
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

              <input
                type="text"
                value={highlightKeywordsRaw}
                onChange={(e) => setHighlightKeywordsRaw(e.target.value)}
                placeholder="Từ khóa tô màu nhấn (vd: 1m67, chân ái — hoặc bọc *từ* trong chữ)"
                className="min-w-[220px] flex-1 rounded-lg border border-white/15 bg-black/35 px-2.5 py-1 text-[11px] text-purple-50 placeholder:text-purple-200/45 focus:border-fuchsia-400 focus:outline-none"
              />
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-3.5 py-2.5 text-xs text-rose-100">
              {error}
            </div>
          )}

          {/* Split Workspace: 9:16 Live Preview + Per-Segment Text Editor */}
          <div className="grid gap-5 lg:grid-cols-[290px_minmax(0,1fr)]">
            {/* Left: Live 9:16 Preview Player */}
            <div className="space-y-2.5">
              <div className="relative mx-auto aspect-[9/16] w-full max-w-[290px] overflow-hidden rounded-2xl border border-white/15 bg-black shadow-xl">
                <video
                  ref={videoRef}
                  src={videoObjectUrl}
                  controls
                  playsInline
                  onLoadedMetadata={(e) => {
                    const v = e.currentTarget;
                    if (v.duration && Number.isFinite(v.duration)) {
                      setVideoDurationSec(round2(v.duration));
                    }
                    if (v.videoWidth && v.videoHeight) {
                      setVideoDimensions({ w: v.videoWidth, h: v.videoHeight });
                    }
                  }}
                  onTimeUpdate={(e) => {
                    setCurrentTimeSec(round2(e.currentTarget.currentTime));
                  }}
                  onPlay={() => setIsVideoPlaying(true)}
                  onPause={() => setIsVideoPlaying(false)}
                  onEnded={() => setIsVideoPlaying(false)}
                  className="h-full w-full object-cover"
                />

                {previewOverlayDataUrl && (
                  <img
                    src={previewOverlayDataUrl}
                    alt="Text overlay preview"
                    className="pointer-events-none absolute inset-0 h-full w-full object-fill"
                  />
                )}

                {enableBrandLogo && (
                  <img
                    src={BRAND_LOGO_URL}
                    alt="Logo Xu"
                    className="pointer-events-none absolute"
                    style={{
                      left: "77.96%",
                      top: "88.85%",
                      width: "11.48%",
                      height: "auto",
                    }}
                  />
                )}
              </div>

              <div className="flex items-center justify-between gap-2 text-[11px] text-purple-200/80">
                <span>
                  Đang xem:{" "}
                  <strong className="text-white">{formatSec(currentTimeSec)}</strong>
                </span>
                {videoDurationSec > 0 && (
                  <span className="text-purple-200/60">
                    Tổng: {formatSec(videoDurationSec)}
                  </span>
                )}
              </div>
            </div>

            {/* Right: Segment Timeline Editor (Pre-filled from Step 2, empty start/end times) */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-white">
                  Danh sách phân cảnh &amp; chữ hiển thị ({segments.length} cảnh ·{" "}
                  <span className="text-emerald-300">
                    {validExportSegments.length} đã có mốc giây
                  </span>
                  )
                </div>
                <div className="flex items-center gap-2">
                  {briefScenes.length > 0 && (
                    <button
                      type="button"
                      onClick={handleResetFromStep2}
                      disabled={rendering}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-purple-100 hover:bg-white/15 disabled:opacity-50"
                      title="Nạp lại chữ gốc của từng cảnh từ Bước 2"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Nạp lại từ Bước 2</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleAddManualSegment}
                    disabled={rendering}
                    className="inline-flex items-center gap-1 rounded-lg border border-violet-400/40 bg-violet-500/20 px-2.5 py-1 text-[11px] font-semibold text-violet-100 hover:bg-violet-500/30 disabled:opacity-50"
                  >
                    <Plus className="h-3 w-3" />
                    <span>Thêm cảnh</span>
                  </button>
                </div>
              </div>

              {segments.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/15 bg-white/5 p-8 text-center text-xs text-purple-200/70">
                  Chưa có phân cảnh nào. Bấm{" "}
                  <strong className="text-violet-300">“Thêm cảnh”</strong> hoặc{" "}
                  <strong className="text-violet-300">“Nạp lại từ Bước 2”</strong> để bắt đầu.
                </div>
              ) : (
                <div className="max-h-[540px] space-y-2.5 overflow-y-auto pr-1">
                  {segments.map((seg, idx) => {
                    const isCurrent = previewSegment?.id === seg.id;
                    const hasValidRange =
                      seg.startSec !== null &&
                      seg.endSec !== null &&
                      seg.endSec > seg.startSec;

                    return (
                      <div
                        key={seg.id}
                        onClick={() => setPreviewSelectedSegId(seg.id)}
                        className={`rounded-xl border p-3 transition ${
                          isCurrent
                            ? "border-fuchsia-400/70 bg-fuchsia-500/15"
                            : "border-white/10 bg-white/5 hover:border-white/20"
                        } ${!seg.enabled ? "opacity-55" : ""}`}
                      >
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                              <input
                                type="checkbox"
                                checked={seg.enabled}
                                onChange={(e) =>
                                  updateSegment(seg.id, {
                                    enabled: e.target.checked,
                                  })
                                }
                                className="h-3.5 w-3.5 rounded accent-fuchsia-500"
                              />
                              <span className="font-bold text-white">
                                {seg.sceneNumber !== null
                                  ? `SC-0${seg.sceneNumber}`
                                  : `Cảnh #${idx + 1}`}
                              </span>
                              <span className="max-w-[160px] truncate text-[10px] text-purple-200/65">
                                {seg.sceneTitle}
                              </span>

                              <span className="ml-1 text-[10px] text-purple-200/60">
                                Từ (s):
                              </span>
                              <NullableTimeSecInput
                                ariaLabel={`Giây bắt đầu cảnh ${idx + 1}`}
                                placeholder="vd: 0"
                                value={seg.startSec}
                                onCommit={(nextStart) => {
                                  updateSegment(seg.id, { startSec: nextStart });
                                  setPreviewSelectedSegId(seg.id);
                                  if (nextStart !== null) {
                                    seekPreviewTo(nextStart + 0.05);
                                  }
                                }}
                              />
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const t = round2(currentTimeSec);
                                  updateSegment(seg.id, { startSec: t });
                                  setPreviewSelectedSegId(seg.id);
                                }}
                                title="Lấy mốc giây đang phát làm giây bắt đầu"
                                className="rounded border border-white/15 bg-white/5 px-1.5 py-0.5 text-[10px] text-purple-200 hover:bg-white/15"
                              >
                                Đặt
                              </button>

                              <span className="text-purple-200/60">→ Đến (s):</span>
                              <NullableTimeSecInput
                                ariaLabel={`Giây kết thúc cảnh ${idx + 1}`}
                                placeholder="vd: 3.5"
                                value={seg.endSec}
                                onCommit={(nextEnd) => {
                                  updateSegment(seg.id, { endSec: nextEnd });
                                  setPreviewSelectedSegId(seg.id);
                                  if (nextEnd !== null) {
                                    const targetT =
                                      seg.startSec !== null && nextEnd > seg.startSec
                                        ? Math.max(seg.startSec + 0.05, nextEnd - 0.15)
                                        : nextEnd;
                                    seekPreviewTo(targetT);
                                  }
                                }}
                              />
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const t = round2(currentTimeSec);
                                  updateSegment(seg.id, { endSec: t });
                                  setPreviewSelectedSegId(seg.id);
                                }}
                                title="Lấy mốc giây đang phát làm giây kết thúc"
                                className="rounded border border-white/15 bg-white/5 px-1.5 py-0.5 text-[10px] text-purple-200 hover:bg-white/15"
                              >
                                Đặt
                              </button>

                              {hasValidRange ? (
                                <span className="text-[10px] text-emerald-300">
                                  ({(seg.endSec! - seg.startSec!).toFixed(1)}s)
                                </span>
                              ) : (
                                <span className="text-[10px] text-amber-300/80">
                                  (chưa điền giây)
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-1">
                              {seg.startSec !== null && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleJumpTo(seg.startSec);
                                  }}
                                  className="rounded-md p-1 text-purple-200/70 hover:bg-white/15 hover:text-white"
                                  title="Nhảy tới mốc giây bắt đầu"
                                >
                                  <Play className="h-3.5 w-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSegments((prev) =>
                                    prev.filter((item) => item.id !== seg.id)
                                  );
                                }}
                                className="rounded-md p-1 text-purple-200/60 hover:bg-rose-500/20 hover:text-rose-200"
                                title="Xóa phân cảnh này"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_110px_130px]">
                            <input
                              type="text"
                              value={seg.text}
                              onChange={(e) =>
                                updateSegment(seg.id, { text: e.target.value })
                              }
                              placeholder="Chữ hiển thị trên cảnh (bọc *từ khóa* để tô màu nhấn)"
                              className="rounded-lg border border-white/15 bg-black/35 px-2.5 py-1.5 text-xs font-medium text-white placeholder:text-purple-200/40 focus:border-fuchsia-400 focus:outline-none"
                            />
                            <select
                              value={seg.position}
                              onChange={(e) =>
                                updateSegment(seg.id, {
                                  position: e.target.value as AutoEditTextPosition,
                                })
                              }
                              className="rounded-lg border border-white/15 bg-slate-900 px-2 py-1.5 text-[11px] text-white"
                            >
                              <option value="top">Trên (Đầu)</option>
                              <option value="center">Giữa màn</option>
                              <option value="bottom">Dưới (Safe)</option>
                            </select>
                            <input
                              type="text"
                              value={seg.lookBadge}
                              onChange={(e) =>
                                updateSegment(seg.id, {
                                  lookBadge: e.target.value,
                                })
                              }
                              placeholder="VD: LOOK 1"
                              disabled={!enableLookBadge}
                              className="rounded-lg border border-white/15 bg-black/35 px-2.5 py-1.5 text-[11px] text-amber-200 placeholder:text-purple-200/35 disabled:opacity-40"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Export Action Bar */}
          <div className="space-y-3 rounded-2xl border border-white/10 bg-black/25 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-purple-100">
                Sẵn sàng phủ{" "}
                <strong>
                  {validExportSegments.filter((s) => s.text.trim()).length}
                </strong>{" "}
                lớp chữ hợp lệ
                {enableLookBadge ? " + Nhãn LOOK" : ""}
                {enableWatermark ? " + Watermark Giỏ hàng" : ""}
                {enableBrandLogo ? " + Logo Xu" : ""} · Giữ nguyên âm thanh gốc.
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {rendering ? (
                  <button
                    type="button"
                    onClick={handleCancelExport}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-400/50 bg-rose-500/20 px-4 py-2 text-xs font-bold text-rose-100 hover:bg-rose-500/30"
                  >
                    <Square className="h-3.5 w-3.5" />
                    <span>Hủy xuất</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleExportMp4}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-4 py-2 text-xs font-bold text-white shadow-md shadow-emerald-950/40 transition hover:brightness-110 disabled:opacity-60"
                  >
                    <Film className="h-3.5 w-3.5" />
                    <span>Xuất Video MP4 ({resolution})</span>
                  </button>
                )}
              </div>
            </div>

            {rendering && renderProgress && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-emerald-200">
                  <span>
                    [{renderProgress.stage}] {renderProgress.message}
                  </span>
                  <span>{Math.round(renderProgress.overallProgress * 100)}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-teal-400 transition-all duration-300"
                    style={{
                      width: `${Math.max(4, Math.round(renderProgress.overallProgress * 100))}%`,
                    }}
                  />
                </div>
              </div>
            )}

            {outputUrl && outputBlob && !rendering && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-400/35 bg-emerald-500/15 p-3">
                <div className="flex items-center gap-3">
                  <video
                    key={outputUrl}
                    src={outputUrl}
                    controls
                    playsInline
                    className="h-28 w-16 rounded-lg border border-white/15 bg-black object-cover"
                  />
                  <div className="space-y-1 text-xs">
                    <div className="font-bold text-emerald-200">
                      ✅ Đã xuất xong MP4 có chữ &amp; logo!
                    </div>
                    <div className="text-[11px] text-emerald-100/80">
                      Dung lượng: {(outputBlob.size / (1024 * 1024)).toFixed(1)} MB · {resolution}
                    </div>
                    {cloudSavedOk && (
                      <div className="text-[11px] font-semibold text-emerald-300">
                        ☁️ Đã lưu bản này lên Cloud R2 làm video thành phẩm của chiến dịch.
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadFinal}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-bold text-slate-900 shadow-xs hover:bg-emerald-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Tải MP4 về máy</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveToCloud}
                    disabled={uploadingCloud}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300/40 bg-emerald-600/30 px-3.5 py-2 text-xs font-semibold text-emerald-50 hover:bg-emerald-600/45 disabled:opacity-60"
                  >
                    {uploadingCloud ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Đang lưu R2...</span>
                      </>
                    ) : (
                      <>
                        <CloudUpload className="h-3.5 w-3.5" />
                        <span>
                          {savedFinalMp4Url ? "Cập nhật lên Cloud R2" : "Lưu lên Cloud R2"}
                        </span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
