import type {
  ExportAspectRatio,
  ExportCompressionPreset,
  ExportFitMode,
} from "@/types/agent";

// ---------------------------------------------------------------------------
// REN03 — Aspect Ratios, Dimensions, Fit/Fill Filters & Safe Area Rects
// ---------------------------------------------------------------------------

export interface ExportAspectRatioDef {
  id: ExportAspectRatio;
  label: string;
  shortLabel: string;
}

export const EXPORT_ASPECT_RATIO_DEFS: ExportAspectRatioDef[] = [
  {
    id: "9:16",
    label: "9:16 Dọc (TikTok / Reels / Shorts)",
    shortLabel: "9:16",
  },
  {
    id: "4:5",
    label: "4:5 Chân dung (Facebook / IG Feed)",
    shortLabel: "4:5",
  },
  {
    id: "1:1",
    label: "1:1 Vuông (Shopee / Feed)",
    shortLabel: "1:1",
  },
  {
    id: "16:9",
    label: "16:9 Ngang (YouTube / Landscape)",
    shortLabel: "16:9",
  },
];

export interface ResolvedExportDimensions {
  width: number;
  height: number;
  fps: number;
}

const PROXY_DIMENSION_MAP: Record<
  ExportAspectRatio,
  { width: number; height: number }
> = {
  "9:16": { width: 360, height: 640 },
  "4:5": { width: 360, height: 450 },
  "1:1": { width: 360, height: 360 },
  "16:9": { width: 640, height: 360 },
};

const HD_720_DIMENSION_MAP: Record<
  ExportAspectRatio,
  { width: number; height: number }
> = {
  "9:16": { width: 720, height: 1280 },
  "4:5": { width: 720, height: 900 },
  "1:1": { width: 720, height: 720 },
  "16:9": { width: 1280, height: 720 },
};

const FHD_1080_DIMENSION_MAP: Record<
  ExportAspectRatio,
  { width: number; height: number }
> = {
  "9:16": { width: 1080, height: 1920 },
  "4:5": { width: 1080, height: 1350 },
  "1:1": { width: 1080, height: 1080 },
  "16:9": { width: 1920, height: 1080 },
};

function normalizeAspectRatio(
  aspectRatio?: ExportAspectRatio
): ExportAspectRatio {
  if (
    aspectRatio === "9:16" ||
    aspectRatio === "4:5" ||
    aspectRatio === "1:1" ||
    aspectRatio === "16:9"
  ) {
    return aspectRatio;
  }
  return "9:16";
}

function toPositiveEvenInt(value: number, fallback: number): number {
  const safe = Number.isFinite(value) && value > 0 ? value : fallback;
  const rounded = Math.max(2, Math.round(safe));
  return rounded % 2 === 0 ? rounded : rounded + 1;
}

function stripStreamBrackets(label: string): string {
  return label.replace(/^\[+|\]+$/g, "").trim();
}

/**
 * REN03: Resolve output width, height, and fps from aspect ratio, quality,
 * and optional proxy preview mode. Preserves 100% v1 9:16 parity.
 */
export function resolveExportDimensions(params: {
  aspectRatio?: ExportAspectRatio;
  quality: "720p" | "1080p";
  proxyPreview?: boolean;
}): ResolvedExportDimensions {
  const ratio = normalizeAspectRatio(params.aspectRatio);

  if (params.proxyPreview === true) {
    const dims = PROXY_DIMENSION_MAP[ratio];
    return { width: dims.width, height: dims.height, fps: 15 };
  }

  if (params.quality === "1080p") {
    const dims = FHD_1080_DIMENSION_MAP[ratio];
    return { width: dims.width, height: dims.height, fps: 30 };
  }

  const dims = HD_720_DIMENSION_MAP[ratio];
  return { width: dims.width, height: dims.height, fps: 24 };
}

/**
 * REN03: Single-stream FFmpeg scale/crop/pad filter for the requested aspect
 * dimensions and fit mode. Defaults to `"fill"` (100% v1 parity).
 */
export function buildAspectScaleFilter(params: {
  targetW: number;
  targetH: number;
  fitMode?: ExportFitMode;
}): string {
  const targetW = toPositiveEvenInt(params.targetW, 720);
  const targetH = toPositiveEvenInt(params.targetH, 1280);
  const fitMode: ExportFitMode = params.fitMode ?? "fill";

  if (fitMode === "fit_black" || fitMode === "fit_blur") {
    // For single-stream contexts, fit_blur falls back safely to padded fit;
    // multi-stream filter_complex graphs should use buildFitBlurAspectGraph().
    return `scale=${targetW}:${targetH}:force_original_aspect_ratio=decrease,pad=${targetW}:${targetH}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1`;
  }

  return `scale=${targetW}:${targetH}:force_original_aspect_ratio=increase,crop=${targetW}:${targetH},setsar=1`;
}

/**
 * REN03: Multi-stream FFmpeg filter_complex segment for `"fit_blur"` —
 * scales & crops a blurred background behind the centered uncropped foreground.
 */
export function buildFitBlurAspectGraph(
  inLabel: string,
  outLabel: string,
  targetW: number,
  targetH: number,
  suffix = ""
): string {
  const w = toPositiveEvenInt(targetW, 720);
  const h = toPositiveEvenInt(targetH, 1280);
  const inClean = stripStreamBrackets(inLabel) || "0:v";
  const outClean = stripStreamBrackets(outLabel) || "vfit";
  const safeSuffix = suffix.replace(/[^a-zA-Z0-9_]/g, "");

  const bg = `fb_bg${safeSuffix}`;
  const fg = `fb_fg${safeSuffix}`;
  const blur = `fb_b${safeSuffix}`;
  const fore = `fb_f${safeSuffix}`;

  return `[${inClean}]split[${bg}][${fg}];[${bg}]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},gblur=sigma=18:steps=2[${blur}];[${fg}]scale=${w}:${h}:force_original_aspect_ratio=decrease[${fore}];[${blur}][${fore}]overlay=(W-w)/2:(H-h)/2,setsar=1[${outClean}]`;
}

export interface SafeAreaRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
}

/**
 * REN03: Pixel-space safe area rectangle for overlays/captions per aspect ratio.
 * 9:16 uses TikTok UI safe margins; 4:5 / 1:1 / 16:9 use clean side/top/bottom margins.
 */
export function getSafeRectForAspectRatio(
  aspectRatio: ExportAspectRatio,
  width: number,
  height: number
): SafeAreaRect {
  const safeW = Number.isFinite(width) && width > 0 ? width : 720;
  const safeH = Number.isFinite(height) && height > 0 ? height : 1280;
  const ratio = normalizeAspectRatio(aspectRatio);

  const margins =
    ratio === "9:16"
      ? { leftPct: 0.04, rightPct: 0.85, topPct: 0.08, bottomPct: 0.8 }
      : { leftPct: 0.05, rightPct: 0.95, topPct: 0.06, bottomPct: 0.9 };

  const left = Math.round(safeW * margins.leftPct);
  const right = Math.round(safeW * margins.rightPct);
  const top = Math.round(safeH * margins.topPct);
  const bottom = Math.round(safeH * margins.bottomPct);

  return {
    left,
    right,
    top,
    bottom,
    width: Math.max(0, right - left),
    height: Math.max(0, bottom - top),
  };
}

// ---------------------------------------------------------------------------
// REN04 — Compression / CRF / Maxrate Resolver
// ---------------------------------------------------------------------------

export interface ResolvedCompressionEncodeArgs {
  crf: string;
  extraArgs: string[];
  label: string;
}

/**
 * REN04: Resolve libx264 CRF and optional VBV maxrate/bufsize arguments.
 * `"standard"` preserves 100% v1 parity (720p -> CRF 24, 1080p -> CRF 21).
 */
export function resolveCompressionEncodeArgs(params: {
  quality: "720p" | "1080p";
  compressionPreset?: ExportCompressionPreset;
  customCrf?: number;
  maxrateKbps?: number;
  proxyPreview?: boolean;
}): ResolvedCompressionEncodeArgs {
  if (params.proxyPreview === true) {
    return {
      crf: "30",
      extraArgs: [],
      label: "Proxy 360p (CRF 30)",
    };
  }

  const preset: ExportCompressionPreset = params.compressionPreset ?? "standard";
  const standardCrf = params.quality === "1080p" ? 21 : 24;

  let crfNum: number;
  let label: string;

  switch (preset) {
    case "light":
      crfNum = 27;
      label = "Nhẹ dung lượng (CRF 27)";
      break;
    case "high":
      crfNum = 19;
      label = "Chất lượng cao (CRF 19)";
      break;
    case "custom": {
      const raw =
        typeof params.customCrf === "number" && Number.isFinite(params.customCrf)
          ? Math.round(params.customCrf)
          : standardCrf;
      crfNum = Math.min(28, Math.max(18, raw));
      label = `Tùy chỉnh (CRF ${crfNum})`;
      break;
    }
    case "standard":
    default:
      crfNum = standardCrf;
      label = `Tiêu chuẩn (CRF ${crfNum})`;
      break;
  }

  const extraArgs: string[] = [];
  if (
    typeof params.maxrateKbps === "number" &&
    Number.isFinite(params.maxrateKbps) &&
    params.maxrateKbps >= 800 &&
    params.maxrateKbps <= 12000
  ) {
    const kbps = Math.round(params.maxrateKbps);
    extraArgs.push("-maxrate", `${kbps}k`, "-bufsize", `${kbps * 2}k`);
    label = `${label} · ≤ ${kbps} kbps`;
  }

  return {
    crf: String(crfNum),
    extraArgs,
    label,
  };
}

// ---------------------------------------------------------------------------
// REN05 — Sequential Batch Render Coordinator
// ---------------------------------------------------------------------------

export const MAX_BATCH_VARIANTS = 4;

export interface BatchVariantSpec {
  id: string;
  label: string;
  quality: "720p" | "1080p";
  aspectRatio: ExportAspectRatio;
  fitMode?: ExportFitMode;
  compressionPreset?: ExportCompressionPreset;
  muteOutput?: boolean;
}

export interface BatchVariantResult {
  variant: BatchVariantSpec;
  status: "done" | "cancelled" | "error";
  blob?: Blob;
  error?: string;
  durationMs: number;
}

export interface BatchVariantSignal {
  isCancelled: () => boolean;
  registerCancel: (fn: () => void) => void;
}

export interface BatchExportProgressInfo {
  currentIndex: number;
  total: number;
  variantLabel: string;
  completedCount: number;
}

function isAbortOrCancelError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return (
    err.name === "FFmpegJobCancelledError" || err.name === "AbortError"
  );
}

/**
 * REN05: Run up to `MAX_BATCH_VARIANTS` (4) export variants strictly
 * sequentially so FFmpeg.wasm never contends on parallel renders.
 * `cancel()` aborts the active variant immediately via its registered callback
 * and marks all remaining variants as `"cancelled"`.
 */
export function runSequentialBatchExports(params: {
  variants: BatchVariantSpec[];
  runVariant: (
    variant: BatchVariantSpec,
    index: number,
    total: number,
    signal: BatchVariantSignal
  ) => Promise<Blob>;
  onProgress?: (info: BatchExportProgressInfo) => void;
}): { promise: Promise<BatchVariantResult[]>; cancel: () => void } {
  const capped = params.variants.slice(0, MAX_BATCH_VARIANTS);
  const total = capped.length;

  let cancelled = false;
  let activeCancelFn: (() => void) | null = null;

  const cancel = () => {
    if (cancelled) return;
    cancelled = true;
    const fn = activeCancelFn;
    activeCancelFn = null;
    if (fn) {
      try {
        fn();
      } catch {
        // Ignore errors thrown while cancelling an active job handle.
      }
    }
  };

  const promise = (async (): Promise<BatchVariantResult[]> => {
    const results: BatchVariantResult[] = [];
    let completedCount = 0;

    for (let index = 0; index < total; index += 1) {
      const variant = capped[index];

      if (cancelled) {
        results.push({
          variant,
          status: "cancelled",
          durationMs: 0,
        });
        completedCount += 1;
        continue;
      }

      params.onProgress?.({
        currentIndex: index,
        total,
        variantLabel: variant.label,
        completedCount,
      });

      const startedAt = Date.now();
      activeCancelFn = null;

      const signal: BatchVariantSignal = {
        isCancelled: () => cancelled,
        registerCancel: (fn: () => void) => {
          activeCancelFn = fn;
          if (cancelled) {
            activeCancelFn = null;
            try {
              fn();
            } catch {
              // Ignore errors thrown while cancelling an active job handle.
            }
          }
        },
      };

      try {
        const blob = await params.runVariant(variant, index, total, signal);
        const durationMs = Math.max(0, Date.now() - startedAt);
        if (cancelled) {
          results.push({
            variant,
            status: "cancelled",
            durationMs,
          });
        } else {
          results.push({
            variant,
            status: "done",
            blob,
            durationMs,
          });
        }
      } catch (err) {
        const durationMs = Math.max(0, Date.now() - startedAt);
        if (cancelled || isAbortOrCancelError(err)) {
          results.push({
            variant,
            status: "cancelled",
            durationMs,
          });
        } else {
          results.push({
            variant,
            status: "error",
            error: err instanceof Error ? err.message : String(err),
            durationMs,
          });
        }
      } finally {
        activeCancelFn = null;
        completedCount += 1;
      }
    }

    return results;
  })();

  return { promise, cancel };
}
