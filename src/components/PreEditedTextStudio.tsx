"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  CloudUpload,
  Download,
  Film,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Scissors,
  Sparkles,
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
  detectVideoSceneCuts,
  extractVideoThumbnailAtTime,
  type SceneCutSensitivity,
} from "@/lib/video/scene-cut-detector";
import {
  createLocalScanRaceGuard,
  scanLocalVideoForDuplicates,
} from "@/lib/video/local-duplicate-scanner";
import {
  renderStaticBadgeLayerPng,
  renderVietnameseOverlayPng,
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
import type { LocalVideoDuplicateScanReport, VideoFormat } from "@/types/agent";

interface PreEditedSegmentItem extends PreEditedTextSegmentInput {
  thumbnailDataUrl: string;
  reasonVi: string;
}

function TimeSecInput({
  value,
  min,
  onCommit,
  ariaLabel,
}: {
  value: number;
  min: number;
  onCommit: (nextVal: number) => void;
  ariaLabel: string;
}) {
  const [draft, setDraft] = useState<string>(String(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(String(value));
    }
  }, [value, focused]);

  const commitDraft = (raw: string) => {
    const normalized = raw.trim().replace(",", ".");
    if (!normalized) {
      setDraft(String(value));
      return;
    }
    const parsed = Number(normalized);
    if (!Number.isFinite(parsed)) {
      setDraft(String(value));
      return;
    }
    const clamped = Math.round(Math.max(min, parsed) * 100) / 100;
    onCommit(clamped);
    setDraft(String(clamped));
  };

  return (
    <input
      type="text"
      inputMode="decimal"
      aria-label={ariaLabel}
      value={draft}
      onFocus={(e) => {
        setFocused(true);
        e.currentTarget.select();
      }}
      onChange={(e) => {
        const next = e.target.value;
        // Allow completely empty string "" or partial decimal like "3." / "3," while typing
        if (/^[0-9]*[.,]?[0-9]*$/.test(next)) {
          setDraft(next);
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
          setDraft(String(value));
          setFocused(false);
          e.currentTarget.blur();
        }
      }}
      className="w-16 rounded-md border border-white/15 bg-black/35 px-1.5 py-0.5 text-[11px] text-white focus:border-fuchsia-400 focus:outline-none"
    />
  );
}

export interface PreEditedTextStudioProps {
  briefId: number;
  productName: string;
  briefFormat?: VideoFormat | null;
  briefScenario?: string | null;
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

export function PreEditedTextStudio({
  briefId,
  productName,
  briefFormat,
  briefScenario,
  existingSceneTitles = [],
  savedFinalMp4Url,
  onFinalSaved,
}: PreEditedTextStudioProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const outputVideoRef = useRef<HTMLVideoElement | null>(null);
  const activeJobRef = useRef<ActiveRenderJobHandle | null>(null);

  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoObjectUrl, setVideoObjectUrl] = useState<string | null>(null);
  const [videoDurationSec, setVideoDurationSec] = useState<number>(0);
  const [videoDimensions, setVideoDimensions] = useState<{
    w: number;
    h: number;
  } | null>(null);
  const [currentTimeSec, setCurrentTimeSec] = useState<number>(0);

  const [sensitivity, setSensitivity] = useState<SceneCutSensitivity>("medium");
  const [customInstruction, setCustomInstruction] = useState<string>("");
  const [segments, setSegments] = useState<PreEditedSegmentItem[]>([]);

  // Exact same toggles as Agent 06B VisualEditorStudio
  const [enableWatermark, setEnableWatermark] = useState<boolean>(true);
  const [watermarkText, setWatermarkText] = useState<string>("Xu 1m67 Phối Đồ ↓");
  const [enableBrandLogo, setEnableBrandLogo] = useState<boolean>(true);
  const [enableLookBadge, setEnableLookBadge] = useState<boolean>(true);
  const [textPreset, setTextPreset] = useState<AutoEditTextPreset>("tiktok_pill");
  const [resolution, setResolution] = useState<"720p" | "1080p">("1080p");
  const [safeAreaEnabled, setSafeAreaEnabled] = useState<boolean>(true);

  const [analyzing, setAnalyzing] = useState<boolean>(false);
  const [analyzeStatus, setAnalyzeStatus] = useState<string | null>(null);
  const [analyzePct, setAnalyzePct] = useState<number>(0);
  const [aiSummary, setAiSummary] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // P2.3 / HK04: Local 0-token duplicate footage scan state (race-safe across file switches & cancellations)
  const dupScanAbortRef = useRef<AbortController | null>(null);
  const dupScanGuardRef = useRef(createLocalScanRaceGuard(""));
  const fileSelectionSeqRef = useRef<number>(0);
  const [activeVideoSessionKey, setActiveVideoSessionKey] = useState<string>("");
  const [outputSessionKey, setOutputSessionKey] = useState<string>("");
  const [dupScanning, setDupScanning] = useState<boolean>(false);
  const [dupScanPct, setDupScanPct] = useState<number>(0);
  const [dupScanReport, setDupScanReport] = useState<
    (LocalVideoDuplicateScanReport & {
      sessionKey: string;
      target: "input" | "output";
    }) | null
  >(null);

  // Render state
  const [rendering, setRendering] = useState<boolean>(false);
  const [renderProgress, setRenderProgress] = useState<RenderStageProgress | null>(
    null
  );
  const [outputBlob, setOutputBlob] = useState<Blob | null>(null);
  const [outputUrl, setOutputUrl] = useState<string | null>(null);
  const [uploadingCloud, setUploadingCloud] = useState<boolean>(false);
  const [cloudSavedOk, setCloudSavedOk] = useState<boolean>(false);

  // Live pixel-accurate PNG overlay preview for active segment
  const [previewOverlayDataUrl, setPreviewOverlayDataUrl] = useState<string | null>(
    null
  );

  // Cleanup object URLs on unmount
  useEffect(() => {
    return () => {
      if (videoObjectUrl) URL.revokeObjectURL(videoObjectUrl);
    };
  }, [videoObjectUrl]);

  useEffect(() => {
    const guard = dupScanGuardRef.current;
    return () => {
      guard.invalidateActiveScan();
      dupScanAbortRef.current?.abort();
      if (outputUrl) URL.revokeObjectURL(outputUrl);
    };
  }, [outputUrl]);

  const activeSegment = useMemo(() => {
    return (
      segments.find(
        (s) =>
          s.enabled &&
          currentTimeSec >= s.startSec - 0.02 &&
          currentTimeSec < s.endSec
      ) ?? null
    );
  }, [segments, currentTimeSec]);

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
        if (activeSegment?.text.trim()) {
          const textPng = await renderVietnameseOverlayPng({
            text: activeSegment.text.trim(),
            width: w,
            height: h,
            preset: textPreset,
            position: activeSegment.position,
            compactCaption: false,
            safeArea: { enabled: safeAreaEnabled },
            hasWatermark: enableWatermark,
            highlight: { enabled: true, keywords: [], color: "#fde047" },
          });
          await drawBytes(textPng);
        }

        const badgePng = await renderStaticBadgeLayerPng({
          width: w,
          height: h,
          watermarkText: enableWatermark ? watermarkText.trim() : null,
          lookBadgeText:
            enableLookBadge && activeSegment?.lookBadge.trim()
              ? activeSegment.lookBadge.trim()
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
    activeSegment?.id,
    activeSegment?.text,
    activeSegment?.position,
    activeSegment?.lookBadge,
    textPreset,
    safeAreaEnabled,
    enableWatermark,
    watermarkText,
    enableLookBadge,
  ]);

  function handleSelectVideoFile(file: File | null) {
    if (!file) return;
    const selSeq = ++fileSelectionSeqRef.current;
    const nextSessionKey = `file:${selSeq}:${file.name}:${file.size}:${file.lastModified}`;
    dupScanGuardRef.current.setSessionKey(nextSessionKey);
    dupScanAbortRef.current?.abort();
    dupScanAbortRef.current = null;
    setActiveVideoSessionKey(nextSessionKey);
    setDupScanning(false);
    setDupScanPct(0);
    setDupScanReport(null);
    setError(null);
    setAiSummary(null);
    setCloudSavedOk(false);
    setSegments([]);
    setOutputBlob(null);
    setOutputUrl(null);
    const nextUrl = URL.createObjectURL(file);
    setVideoFile(file);
    setVideoObjectUrl(nextUrl);
    setCurrentTimeSec(0);
    setVideoDurationSec(0);
    setVideoDimensions(null);
  }

  async function handleScanLocalDuplicates(target: "input" | "output" = "input") {
    const scanTargetSource =
      target === "output"
        ? outputBlob && outputUrl
          ? {
              url: outputUrl,
              fileName: `rendered-brief-${briefId}.mp4`,
              sizeBytes: outputBlob.size,
              lastModified: Date.now(),
            }
          : null
        : videoFile;
    if (!scanTargetSource) return;

    const boundSessionKey =
      target === "output" ? outputSessionKey : activeVideoSessionKey;
    dupScanGuardRef.current.setSessionKey(boundSessionKey);
    dupScanAbortRef.current?.abort();
    const ac = new AbortController();
    dupScanAbortRef.current = ac;
    const { token, sessionKey } = dupScanGuardRef.current.beginScan();
    setDupScanning(true);
    setDupScanPct(2);
    setDupScanReport(null);
    try {
      const report = await scanLocalVideoForDuplicates(scanTargetSource, {
        fps: 4,
        signal: ac.signal,
        onProgress: (pct) => {
          if (!dupScanGuardRef.current.isCurrent(token, sessionKey)) return;
          setDupScanPct(pct);
        },
      });
      if (!dupScanGuardRef.current.isCurrent(token, sessionKey)) return;
      setDupScanReport({ ...report, sessionKey, target });
    } finally {
      if (dupScanGuardRef.current.isCurrent(token, sessionKey)) {
        if (dupScanAbortRef.current === ac) {
          dupScanAbortRef.current = null;
        }
        setDupScanning(false);
      }
    }
  }

  function handleCancelLocalDuplicateScan() {
    dupScanGuardRef.current.invalidateActiveScan();
    dupScanAbortRef.current?.abort();
    dupScanAbortRef.current = null;
    setDupScanning(false);
    setDupScanPct(0);
  }

  async function handleDetectAndSuggestText(onlyDetectCuts = false) {
    if (!videoFile) return;
    setError(null);
    setAnalyzing(true);
    setAnalyzePct(5);
    setAnalyzeStatus("Đang quét mốc chuyển cảnh trên video...");

    try {
      const detected = await detectVideoSceneCuts({
        videoFile,
        sensitivity,
        onProgress: (pct, msg) => {
          setAnalyzePct(onlyDetectCuts ? pct : Math.round(pct * 0.6));
          setAnalyzeStatus(msg);
        },
      });

      setVideoDurationSec(detected.durationSec);
      setVideoDimensions({ w: detected.width, h: detected.height });

      // Build immediate fallback segments (reusing existingSceneTitles from Step 2 when available)
      // and save them BEFORE calling AI so a Gemini timeout NEVER discards detected scene cuts.
      const fallbackSegments: PreEditedSegmentItem[] = detected.segments.map((seg, idx) => {
        const presetTitle = existingSceneTitles[idx]?.trim();
        return {
          id: makeSegId(),
          startSec: seg.startSec,
          endSec: seg.endSec,
          text:
            presetTitle || (idx === 0 ? "OOTD 1m67 48kg" : `Look ${idx}`),
          position: "top",
          lookBadge: idx === 0 ? "" : `OOTD | LOOK ${idx}`,
          enabled: true,
          thumbnailDataUrl: seg.thumbnailDataUrl,
          reasonVi: presetTitle
            ? "Đã tách cảnh tự động & điền sẵn tiêu đề từ Bước 2."
            : "Đã bắt mốc chuyển cảnh tự động.",
        };
      });
      setSegments(fallbackSegments);

      if (onlyDetectCuts) {
        setAiSummary(
          `Đã tách ${detected.segments.length} phân cảnh theo nhịp cắt (${formatSec(detected.durationSec)}).`
        );
        return;
      }

      setAnalyzePct(68);
      setAnalyzeStatus(
        `AI Vision đang xem ${detected.segments.length} phân cảnh để viết chữ khớp từng outfit...`
      );

      const res = await fetch("/api/producer/text-overlay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productName,
          briefFormat,
          briefScenario,
          existingSceneTitles,
          customInstruction: customInstruction.trim() || undefined,
          segments: detected.segments.map((s) => ({
            index: s.index,
            startSec: s.startSec,
            endSec: s.endSec,
            thumbnailDataUrl: s.thumbnailDataUrl,
          })),
        }),
      });

      const rawText = await res.text();
      let data: {
        error?: string;
        summaryVi?: string;
        recommendedTextPreset?: AutoEditTextPreset;
        recommendedWatermarkText?: string;
        segments?: Array<{
          index: number;
          text: string;
          position: AutoEditTextPosition;
          lookBadge: string;
          reasonVi: string;
        }>;
      } = {};
      try {
        data = JSON.parse(rawText);
      } catch {
        throw new Error(
          res.status === 504
            ? `Đã giữ nguyên ${detected.segments.length} phân cảnh vừa tách — AI phản hồi quá thời gian (HTTP 504), hãy bấm "AI viết lại chữ" để thử lại.`
            : `Đã giữ nguyên ${detected.segments.length} phân cảnh vừa tách — lỗi máy chủ (HTTP ${res.status}), hãy bấm "AI viết lại chữ".`
        );
      }

      if (!res.ok) {
        throw new Error(
          `Đã giữ nguyên ${detected.segments.length} phân cảnh vừa tách — ${data.error || `AI đang bận (HTTP ${res.status})`}. Bạn có thể sửa trực tiếp hoặc bấm "AI viết lại chữ".`
        );
      }

      if (data.recommendedTextPreset) {
        setTextPreset(data.recommendedTextPreset);
      }
      if (data.recommendedWatermarkText?.trim()) {
        setWatermarkText(data.recommendedWatermarkText.trim());
      }

      const aiMap = new Map(
        (data.segments || []).map((item) => [item.index, item])
      );

      setSegments(
        fallbackSegments.map((seg, idx) => {
          const origSeg = detected.segments[idx];
          const ai = aiMap.get(origSeg.index) ?? data.segments?.[idx];
          return {
            ...seg,
            text: ai?.text || seg.text,
            position: ai?.position || seg.position,
            lookBadge: ai?.lookBadge ?? seg.lookBadge,
            reasonVi: ai?.reasonVi || seg.reasonVi,
          };
        })
      );

      setAiSummary(
        data.summaryVi ||
          `AI đã viết chữ cho ${detected.segments.length} phân cảnh.`
      );
      setAnalyzePct(100);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không thể phân tích cảnh và viết chữ."
      );
    } finally {
      setAnalyzing(false);
      setAnalyzeStatus(null);
    }
  }

  async function handleRegenerateAiTextsOnly() {
    if (segments.length === 0) return;
    setError(null);
    setAnalyzing(true);
    setAnalyzePct(40);
    setAnalyzeStatus(
      `AI Vision đang viết lại chữ cho ${segments.length} phân cảnh hiện có...`
    );

    try {
      const res = await fetch("/api/producer/text-overlay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productName,
          briefFormat,
          briefScenario,
          existingSceneTitles,
          customInstruction: customInstruction.trim() || undefined,
          segments: segments.map((s, idx) => ({
            index: idx + 1,
            startSec: s.startSec,
            endSec: s.endSec,
            thumbnailDataUrl: s.thumbnailDataUrl,
          })),
        }),
      });

      const rawText = await res.text();
      let data: {
        error?: string;
        summaryVi?: string;
        recommendedTextPreset?: AutoEditTextPreset;
        recommendedWatermarkText?: string;
        segments?: Array<{
          index: number;
          text: string;
          position: AutoEditTextPosition;
          lookBadge: string;
          reasonVi: string;
        }>;
      } = {};
      try {
        data = JSON.parse(rawText);
      } catch {
        throw new Error(
          res.status === 504
            ? "AI phản hồi quá thời gian (HTTP 504). Hãy bấm thử lại."
            : `Lỗi máy chủ (HTTP ${res.status}).`
        );
      }

      if (!res.ok) {
        throw new Error(data.error || `Lỗi viết lại chữ (HTTP ${res.status}).`);
      }

      if (data.recommendedWatermarkText?.trim()) {
        setWatermarkText(data.recommendedWatermarkText.trim());
      }

      const aiMap = new Map(
        (data.segments || []).map((item) => [item.index, item])
      );
      setSegments((prev) =>
        prev.map((seg, idx) => {
          const ai = aiMap.get(idx + 1) ?? data.segments?.[idx];
          return {
            ...seg,
            text: ai?.text ?? seg.text,
            position: ai?.position ?? seg.position,
            lookBadge: ai?.lookBadge ?? seg.lookBadge,
            reasonVi: ai?.reasonVi ?? seg.reasonVi,
          };
        })
      );
      setAiSummary(data.summaryVi || "Đã cập nhật lại gợi ý chữ theo yêu cầu mới.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi gọi AI viết lại chữ.");
    } finally {
      setAnalyzing(false);
      setAnalyzeStatus(null);
    }
  }

  function updateSegment(
    id: string,
    patch: Partial<PreEditedSegmentItem>
  ) {
    setSegments((prev) =>
      prev.map((s) => (s.id === id ? { ...s, ...patch } : s))
    );
  }

  async function handleSplitAtCurrentTime() {
    if (!videoFile || videoDurationSec <= 0) return;
    const t = round2(currentTimeSec);
    const targetIdx = segments.findIndex(
      (s) => t > s.startSec + 0.35 && t < s.endSec - 0.35
    );
    if (targetIdx === -1) {
      setError("Hãy tua video vào giữa một phân cảnh (cách mép ít nhất 0.35s) để tách.");
      return;
    }
    setError(null);
    const seg = segments[targetIdx];
    const thumbA = await extractVideoThumbnailAtTime(
      videoFile,
      (seg.startSec + t) / 2
    ).catch(() => seg.thumbnailDataUrl);
    const thumbB = await extractVideoThumbnailAtTime(
      videoFile,
      (t + seg.endSec) / 2
    ).catch(() => seg.thumbnailDataUrl);

    const firstHalf: PreEditedSegmentItem = {
      ...seg,
      endSec: t,
      thumbnailDataUrl: thumbA,
    };
    const secondHalf: PreEditedSegmentItem = {
      id: makeSegId(),
      startSec: t,
      endSec: seg.endSec,
      text: "",
      position: seg.position,
      lookBadge: "",
      enabled: true,
      thumbnailDataUrl: thumbB,
      reasonVi: "Phân cảnh mới tách thủ công.",
    };

    setSegments((prev) => [
      ...prev.slice(0, targetIdx),
      firstHalf,
      secondHalf,
      ...prev.slice(targetIdx + 1),
    ]);
  }

  async function handleAddManualSegment() {
    if (!videoFile) return;
    const dur = Math.max(2, videoDurationSec || 10);
    const lastEnd = segments.length > 0 ? segments[segments.length - 1].endSec : 0;
    const startSec = round2(Math.min(Math.max(0, lastEnd), Math.max(0, dur - 1)));
    const endSec = round2(Math.min(dur, startSec + 3));
    const thumb = await extractVideoThumbnailAtTime(
      videoFile,
      (startSec + endSec) / 2
    ).catch(() => "");

    setSegments((prev) => [
      ...prev,
      {
        id: makeSegId(),
        startSec,
        endSec: Math.max(startSec + 0.5, endSec),
        text: "Phối đồ mới",
        position: "top",
        lookBadge: "",
        enabled: true,
        thumbnailDataUrl: thumb,
        reasonVi: "Thêm thủ công.",
      },
    ]);
  }

  function handleJumpTo(sec: number) {
    if (!videoRef.current) return;
    videoRef.current.currentTime = Math.max(0, sec + 0.05);
    setCurrentTimeSec(Math.max(0, sec + 0.05));
  }

  async function handleExportMp4() {
    if (!videoFile) return;
    setError(null);
    setCloudSavedOk(false);
    setRendering(true);
    setRenderProgress({
      jobId: "init",
      stage: "Khởi tạo",
      stageIndex: 0,
      totalStages: segments.length + 3,
      stageProgress: 0.1,
      overallProgress: 0.02,
      message: "Đang chuẩn bị FFmpeg.wasm...",
      isEstimate: true,
    });

    try {
      const handle = startPreEditedTextOverlayJob({
        videoFile,
        segments,
        textPreset,
        resolution,
        enableWatermark,
        watermarkText,
        enableBrandLogo,
        enableLookBadge,
        safeAreaEnabled,
        enableKeywordHighlight: true,
        onProgress: (p) => setRenderProgress(p),
      });
      activeJobRef.current = handle;
      const blob = await handle.promise;
      setOutputBlob(blob);
      setOutputUrl(URL.createObjectURL(blob));
      const outSeq = ++fileSelectionSeqRef.current;
      const nextOutKey = `output:${outSeq}:${blob.size}:${Date.now()}`;
      setOutputSessionKey(nextOutKey);
      if (dupScanReport?.target === "output") {
        dupScanGuardRef.current.invalidateActiveScan();
        dupScanAbortRef.current?.abort();
        setDupScanReport(null);
        setDupScanning(false);
      }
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
            4.3 · AI Chèn Chữ &amp; Logo cho Video đã cắt ghép sẵn
          </h3>
          <p className="mt-0.5 text-xs text-purple-200/75">
            Upload 1 video MP4 đã chỉnh nhịp cắt ghép (chưa có text) → AI tự bắt mốc chuyển cảnh, nhìn trang phục từng phân cảnh để viết chữ (OOTD, Đi học thanh lịch, Đi hẹn hò cuối tuần...) + phủ nguyên bộ Watermark Giỏ hàng &amp; Logo Xu che dấu sao → xuất MP4 giữ nguyên âm thanh gốc.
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
          disabled={analyzing || rendering}
          className="inline-flex items-center gap-1.5 rounded-xl border border-fuchsia-400/40 bg-fuchsia-500/20 px-3.5 py-2 text-xs font-semibold text-fuchsia-100 transition hover:bg-fuchsia-500/30 disabled:opacity-60"
        >
          <Upload className="h-3.5 w-3.5" />
          <span>{videoFile ? "Đổi video MP4 khác" : "Upload video MP4 đã cắt sẵn"}</span>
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
            Video được xử lý trực tiếp trên trình duyệt (không tốn dung lượng R2). Sau khi chọn, bấm 1 nút để AI tự tách cảnh và viết chữ phù hợp cho từng đoạn.
          </p>
        </div>
      )}

      {/* Main Studio Workspace when video is loaded */}
      {videoFile && videoObjectUrl && (
        <>
          {/* AI Analyze Controls */}
          <div className="space-y-3 rounded-2xl border border-white/10 bg-white/5 p-4">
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

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] text-purple-200/70">Độ nhạy tách cảnh:</span>
                <div className="inline-flex rounded-xl border border-white/15 bg-black/25 p-0.5 text-[11px]">
                  {(
                    [
                      { id: "low", label: "Ít cảnh" },
                      { id: "medium", label: "Cân bằng" },
                      { id: "high", label: "Nhạy cảnh" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSensitivity(opt.id)}
                      className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                        sensitivity === opt.id
                          ? "bg-violet-500 text-white"
                          : "text-purple-200/70 hover:text-white"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={customInstruction}
                onChange={(e) => setCustomInstruction(e.target.value)}
                placeholder="Gợi ý thêm cho AI (tuỳ chọn) — VD: Cảnh 1 ghi OOTD, các cảnh sau ghi theo dịp: đi học thanh lịch, đi hẹn hò cuối tuần, đi cafe..."
                className="flex-1 rounded-xl border border-white/15 bg-black/30 px-3 py-2 text-xs text-white placeholder:text-purple-200/45 focus:border-fuchsia-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => handleDetectAndSuggestText(false)}
                disabled={analyzing || rendering}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-500 to-fuchsia-500 px-4 py-2 text-xs font-bold text-white shadow-md shadow-violet-950/40 transition hover:brightness-110 disabled:opacity-60"
              >
                {analyzing ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Đang phân tích ({analyzePct}%)...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>AI Tách cảnh &amp; Viết chữ tự động</span>
                  </>
                )}
              </button>
              {segments.length > 0 && (
                <button
                  type="button"
                  onClick={handleRegenerateAiTextsOnly}
                  disabled={analyzing || rendering}
                  title="Giữ nguyên mốc giây bạn đã chỉnh, chỉ nhờ AI viết lại chữ mới"
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-violet-400/40 bg-violet-500/20 px-3 py-2 text-xs font-semibold text-violet-100 transition hover:bg-violet-500/30 disabled:opacity-60"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Viết lại chữ</span>
                </button>
              )}
              {!dupScanning ? (
                <button
                  type="button"
                  onClick={() => void handleScanLocalDuplicates("input")}
                  disabled={analyzing || rendering}
                  title="Quét lặp footage cục bộ trên file đang xem (0 token · không upload lên server)"
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-3 py-2 text-xs font-semibold text-cyan-100 transition hover:bg-cyan-500/25 disabled:opacity-60"
                >
                  <Scissors className="h-3.5 w-3.5" />
                  <span>Kiểm tra lặp footage</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleCancelLocalDuplicateScan}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-rose-400/40 bg-rose-500/20 px-3 py-2 text-xs font-semibold text-rose-100 hover:bg-rose-500/30"
                >
                  <Square className="h-3 w-3" />
                  <span>Hủy quét ({dupScanPct}%)</span>
                </button>
              )}
            </div>

            {dupScanReport &&
              !dupScanning &&
              ((dupScanReport.target === "input" &&
                dupScanReport.sessionKey === activeVideoSessionKey) ||
                (dupScanReport.target === "output" &&
                  dupScanReport.sessionKey === outputSessionKey)) && (
              <div
                className={`rounded-xl border px-3 py-2.5 text-xs space-y-1.5 ${
                  dupScanReport.status === "error"
                    ? "border-rose-400/40 bg-rose-500/15 text-rose-100"
                    : dupScanReport.duplicatePairs.length > 0
                      ? "border-amber-400/40 bg-amber-500/15 text-amber-100"
                      : "border-emerald-400/35 bg-emerald-500/15 text-emerald-100"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">
                    {dupScanReport.status === "error"
                      ? `Không quét được lặp footage: ${dupScanReport.errorMessage || "Lỗi video"}`
                      : dupScanReport.status === "cancelled"
                        ? "Đã hủy quét lặp footage."
                        : dupScanReport.duplicatePairs.length > 0
                          ? `⚠️ Phát hiện ${dupScanReport.duplicatePairs.length} cặp đoạn nghi lặp trên file đang xem`
                          : `✓ Không phát hiện đoạn footage lặp (đã quét ${dupScanReport.sampledFrames} khung @ ${dupScanReport.fps}fps)`}
                  </span>
                  <span className="text-[10px] opacity-80">
                    {dupScanReport.fileFingerprint.slice(0, 42)}
                  </span>
                </div>
                <p className="text-[11px] opacity-85">
                  {dupScanReport.mappingNoticeVi}
                  {(dupScanReport.ignoredFlashFrames > 0 || dupScanReport.ignoredFadeFrames > 0) &&
                    ` (Đã bỏ qua ${dupScanReport.ignoredFlashFrames} khung flash & ${dupScanReport.ignoredFadeFrames} khung fade tối).`}
                </p>
                {dupScanReport.duplicatePairs.length > 0 && (
                  <div className="space-y-1 pt-1">
                    {dupScanReport.duplicatePairs.map((pair) => (
                      <div
                        key={pair.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300/30 bg-black/25 px-2.5 py-1.5 text-[11px]"
                      >
                        <span>{pair.reasonVi}</span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              const expectedKey =
                                dupScanReport.target === "output"
                                  ? outputSessionKey
                                  : activeVideoSessionKey;
                              const targetEl =
                                dupScanReport.target === "output"
                                  ? outputVideoRef.current
                                  : videoRef.current;
                              if (dupScanReport.sessionKey !== expectedKey || !targetEl) {
                                return;
                              }
                              const dur = targetEl.duration;
                              const targetSec =
                                Number.isFinite(dur) && dur > 0
                                  ? Math.min(dur - 0.05, Math.max(0, pair.rangeA.startSec))
                                  : Math.max(0, pair.rangeA.startSec);
                              targetEl.currentTime = targetSec;
                              if (dupScanReport.target === "input") {
                                setCurrentTimeSec(targetSec);
                              }
                            }}
                            className="rounded bg-amber-500/25 px-2 py-0.5 font-semibold text-amber-100 hover:bg-amber-500/40"
                          >
                            Xem đoạn A ({pair.rangeA.startSec}–{pair.rangeA.endSec}s)
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const expectedKey =
                                dupScanReport.target === "output"
                                  ? outputSessionKey
                                  : activeVideoSessionKey;
                              const targetEl =
                                dupScanReport.target === "output"
                                  ? outputVideoRef.current
                                  : videoRef.current;
                              if (dupScanReport.sessionKey !== expectedKey || !targetEl) {
                                return;
                              }
                              const dur = targetEl.duration;
                              const targetSec =
                                Number.isFinite(dur) && dur > 0
                                  ? Math.min(dur - 0.05, Math.max(0, pair.rangeB.startSec))
                                  : Math.max(0, pair.rangeB.startSec);
                              targetEl.currentTime = targetSec;
                              if (dupScanReport.target === "input") {
                                setCurrentTimeSec(targetSec);
                              }
                            }}
                            className="rounded bg-amber-500/25 px-2 py-0.5 font-semibold text-amber-100 hover:bg-amber-500/40"
                          >
                            Xem đoạn B ({pair.rangeB.startSec}–{pair.rangeB.endSec}s)
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {analyzing && analyzeStatus && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-purple-200">
                  <span>{analyzeStatus}</span>
                  <span>{analyzePct}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-violet-400 to-fuchsia-400 transition-all duration-300"
                    style={{ width: `${Math.max(5, analyzePct)}%` }}
                  />
                </div>
              </div>
            )}

            {aiSummary && !analyzing && (
              <div className="rounded-xl border border-violet-400/30 bg-violet-500/15 px-3 py-2 text-xs text-purple-100">
                ✨ {aiSummary}
              </div>
            )}

            {videoDimensions && videoDimensions.w > videoDimensions.h && (
              <div className="rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-2 text-xs text-amber-100">
                ⚠️ Video đang có tỷ lệ ngang ({videoDimensions.w}×{videoDimensions.h}). Khi xuất, hệ thống sẽ tự động crop giữa về khung dọc 9:16 cho TikTok.
              </div>
            )}
          </div>

          {/* Exact Logo & Watermark Toggle Bar matching Agent 06B */}
          <div className="space-y-3 rounded-2xl border border-white/10 bg-white/5 p-4">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <button
                type="button"
                onClick={() => setEnableWatermark((v) => !v)}
                className={`rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition ${
                  enableWatermark
                    ? "border-emerald-400/70 bg-emerald-950/60 text-emerald-100"
                    : "border-white/15 bg-white/5 text-purple-200/65 hover:text-white"
                }`}
              >
                {enableWatermark ? "✓ Watermark Giỏ hàng ↓" : "Tắt Watermark Giỏ hàng"}
              </button>

              <button
                type="button"
                onClick={() => setEnableBrandLogo((v) => !v)}
                className={`rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition ${
                  enableBrandLogo
                    ? "border-fuchsia-400/70 bg-fuchsia-950/60 text-fuchsia-100"
                    : "border-white/15 bg-white/5 text-purple-200/65 hover:text-white"
                }`}
              >
                {enableBrandLogo ? "✓ Hiện logo Xu" : "Tắt logo Xu"}
              </button>

              <button
                type="button"
                onClick={() => setEnableLookBadge((v) => !v)}
                className={`rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition ${
                  enableLookBadge
                    ? "border-amber-400/70 bg-amber-950/60 text-amber-100"
                    : "border-white/15 bg-white/5 text-purple-200/65 hover:text-white"
                }`}
              >
                {enableLookBadge ? "✓ Nhãn OOTD LOOK 1..N" : "Tắt Nhãn OOTD LOOK"}
              </button>

              <button
                type="button"
                onClick={() => setSafeAreaEnabled((v) => !v)}
                className={`rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition ${
                  safeAreaEnabled
                    ? "border-sky-400/60 bg-sky-950/50 text-sky-100"
                    : "border-white/15 bg-white/5 text-purple-200/65 hover:text-white"
                }`}
              >
                {safeAreaEnabled ? "✓ Safe Area TikTok" : "Tắt Safe Area"}
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              {enableWatermark && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-purple-200/80">
                    <span>Chữ Watermark góc dưới trái</span>
                    <button
                      type="button"
                      onClick={() =>
                        setWatermarkText((cur) =>
                          cur.includes("Tủ đồ")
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
                      {resOpt === "1080p" ? "1080p HD (Đẹp nhất)" : "720p (Xuất nhanh)"}
                    </button>
                  ))}
                </div>
              </div>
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
              <div className="relative mx-auto w-full max-w-[290px] overflow-hidden rounded-2xl border border-white/15 bg-black aspect-[9/16] shadow-xl">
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
                  className="h-full w-full object-cover"
                />

                {/* Pixel-exact Canvas PNG Overlay (Text + Look Badge + Watermark) */}
                {previewOverlayDataUrl && (
                  <img
                    src={previewOverlayDataUrl}
                    alt="Text overlay preview"
                    className="pointer-events-none absolute inset-0 h-full w-full object-fill"
                  />
                )}

                {/* Exact Xu Brand Logo overlay at calibrated 1080x1920 ratio (842/1080, 1706/1920, 124/1080) */}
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
                  Đang xem: <strong className="text-white">{formatSec(currentTimeSec)}</strong>
                </span>
                <button
                  type="button"
                  onClick={handleSplitAtCurrentTime}
                  disabled={segments.length === 0}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-2 py-1 text-[11px] font-semibold text-purple-100 hover:bg-white/20 disabled:opacity-40"
                  title="Tách phân cảnh ngay tại mốc giây đang phát"
                >
                  <Scissors className="h-3 w-3" />
                  <span>Tách cảnh tại đây</span>
                </button>
              </div>
            </div>

            {/* Right: Segment Timeline Editor */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-white">
                  Danh sách phân cảnh &amp; chữ hiển thị ({segments.length} cảnh)
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleDetectAndSuggestText(true)}
                    disabled={analyzing || rendering}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-purple-100 hover:bg-white/15 disabled:opacity-50"
                  >
                    <Scissors className="h-3 w-3" />
                    <span>Chỉ tách cảnh (0 token)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleAddManualSegment}
                    disabled={analyzing || rendering}
                    className="inline-flex items-center gap-1 rounded-lg border border-violet-400/40 bg-violet-500/20 px-2.5 py-1 text-[11px] font-semibold text-violet-100 hover:bg-violet-500/30 disabled:opacity-50"
                  >
                    <Plus className="h-3 w-3" />
                    <span>Thêm cảnh</span>
                  </button>
                </div>
              </div>

              {segments.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/15 bg-white/5 p-8 text-center text-xs text-purple-200/70">
                  Bấm nút <strong className="text-fuchsia-300">“AI Tách cảnh &amp; Viết chữ tự động”</strong> ở trên để Agent tự bắt mốc chuyển cảnh và điền sẵn chữ cho từng phân cảnh nhé.
                </div>
              ) : (
                <div className="max-h-[540px] space-y-2.5 overflow-y-auto pr-1">
                  {segments.map((seg, idx) => {
                    const isCurrent = activeSegment?.id === seg.id;
                    return (
                      <div
                        key={seg.id}
                        className={`rounded-xl border p-3 transition ${
                          isCurrent
                            ? "border-fuchsia-400/70 bg-fuchsia-500/15"
                            : "border-white/10 bg-white/5 hover:border-white/20"
                        } ${!seg.enabled ? "opacity-55" : ""}`}
                      >
                        <div className="flex items-start gap-3">
                          {/* Thumbnail clickable to seek */}
                          <button
                            type="button"
                            onClick={() => handleJumpTo(seg.startSec)}
                            className="group relative h-20 w-12 shrink-0 overflow-hidden rounded-lg border border-white/15 bg-black"
                            title="Bấm để nhảy tới phân cảnh này"
                          >
                            {seg.thumbnailDataUrl ? (
                              <img
                                src={seg.thumbnailDataUrl}
                                alt={`Cảnh ${idx + 1}`}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-[10px] text-purple-200/60">
                                #{idx + 1}
                              </div>
                            )}
                            <span className="absolute inset-0 flex items-center justify-center bg-black/35 opacity-0 transition group-hover:opacity-100">
                              <Play className="h-4 w-4 text-white" />
                            </span>
                          </button>

                          <div className="min-w-0 flex-1 space-y-2">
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
                                  Cảnh #{idx + 1}
                                </span>
                                <TimeSecInput
                                  ariaLabel={`Giây bắt đầu cảnh ${idx + 1}`}
                                  value={seg.startSec}
                                  min={0}
                                  onCommit={(nextStart) =>
                                    updateSegment(seg.id, {
                                      startSec: nextStart,
                                      ...(nextStart >= seg.endSec - 0.15
                                        ? { endSec: Math.round((nextStart + 0.5) * 100) / 100 }
                                        : {}),
                                    })
                                  }
                                />
                                <span className="text-purple-200/60">→</span>
                                <TimeSecInput
                                  ariaLabel={`Giây kết thúc cảnh ${idx + 1}`}
                                  value={seg.endSec}
                                  min={Math.round((seg.startSec + 0.2) * 100) / 100}
                                  onCommit={(nextEnd) =>
                                    updateSegment(seg.id, {
                                      endSec: nextEnd,
                                    })
                                  }
                                />
                                <span className="text-[10px] text-purple-200/60">
                                  ({Math.max(0.1, seg.endSec - seg.startSec).toFixed(1)}s)
                                </span>
                              </div>

                              <button
                                type="button"
                                onClick={() =>
                                  setSegments((prev) =>
                                    prev.filter((item) => item.id !== seg.id)
                                  )
                                }
                                className="rounded-md p-1 text-purple-200/60 hover:bg-rose-500/20 hover:text-rose-200"
                                title="Xóa phân cảnh này"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>

                            <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_110px_140px]">
                              <input
                                type="text"
                                value={seg.text}
                                onChange={(e) =>
                                  updateSegment(seg.id, { text: e.target.value })
                                }
                                placeholder="Chữ hiển thị trên cảnh (bọc *từ khóa* để tô vàng)"
                                className="rounded-lg border border-white/15 bg-black/35 px-2.5 py-1.5 text-xs font-medium text-white placeholder:text-purple-200/40 focus:border-fuchsia-400 focus:outline-none"
                              />
                              <select
                                value={seg.position}
                                onChange={(e) =>
                                  updateSegment(seg.id, {
                                    position: e.target
                                      .value as AutoEditTextPosition,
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
                                placeholder="VD: OOTD | LOOK 1"
                                disabled={!enableLookBadge}
                                className="rounded-lg border border-white/15 bg-black/35 px-2 py-1.5 text-[11px] text-amber-200 placeholder:text-purple-200/35 disabled:opacity-40"
                              />
                            </div>

                            {seg.reasonVi && (
                              <div className="text-[10px] text-purple-200/65">
                                👁️ {seg.reasonVi}
                              </div>
                            )}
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
                <strong>{segments.filter((s) => s.enabled && s.text.trim()).length}</strong>{" "}
                lớp chữ
                {enableLookBadge ? " + Nhãn OOTD LOOK" : ""}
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
                    disabled={analyzing}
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
                    ref={outputVideoRef}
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
                    onClick={() => void handleScanLocalDuplicates("output")}
                    disabled={dupScanning || rendering}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-3 py-2 text-xs font-semibold text-cyan-100 hover:bg-cyan-500/25 disabled:opacity-50"
                  >
                    <Scissors className="h-3.5 w-3.5" />
                    <span>Quét lặp MP4 vừa xuất</span>
                  </button>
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
