import type {
  ColorHdrToSdrConfig,
  ColorMatchAdjustment,
  ColorMatchConfig,
  ColorMatchStats,
  HdrSourceTransfer,
  HdrTonemapAlgorithm,
} from "@/types/agent";

// ---------------------------------------------------------------------------
// COL14 (HDR -> SDR) & COL15 (Color Match) Defaults
// ---------------------------------------------------------------------------

export const DEFAULT_COLOR_HDR_TO_SDR: ColorHdrToSdrConfig = {
  enabled: false,
  autoDetect: true,
  forceApply: false,
  algorithm: "hable",
  desat: 0.2,
  peakNits: 100,
  sourceTransfer: "auto",
};

export const DEFAULT_COLOR_MATCH: ColorMatchConfig = {
  enabled: false,
  strengthPct: 75,
  referenceLabel: null,
  referenceUrl: null,
  referenceStats: null,
  perSceneAdjustments: {},
  globalAdjustment: null,
};

// ---------------------------------------------------------------------------
// Internal Math Helpers
// ---------------------------------------------------------------------------

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function round3(value: number): number {
  const rounded = Math.round(value * 1000) / 1000;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function shouldUseAnonymousCors(url: string): boolean {
  const trimmed = url.trim().toLowerCase();
  return !trimmed.startsWith("blob:") && !trimmed.startsWith("data:");
}

// ---------------------------------------------------------------------------
// COL14 — HDR Metadata Detection & Tone Mapping
// ---------------------------------------------------------------------------

export interface HdrProbeInfo {
  isHdr: boolean;
  transfer: "arib-std-b67" | "smpte2084" | null;
  primaries: string | null;
  colorSpace: string | null;
  label: string;
}

const VALID_ALGORITHMS: ReadonlySet<HdrTonemapAlgorithm> = new Set([
  "hable",
  "mobius",
  "reinhard",
]);

const VALID_TRANSFERS: ReadonlySet<HdrSourceTransfer> = new Set([
  "auto",
  "arib-std-b67",
  "smpte2084",
]);

/**
 * Inspect `Stream #... Video:` lines from `ffmpeg -i` stderr logs to detect
 * HDR transfer characteristics (HLG / PQ) and BT.2020 color space/primaries.
 */
export function detectHdrMetadataFromLogs(logs: string[]): HdrProbeInfo {
  const videoLines = logs.filter((line) => /Stream\s+#[^\n]*Video:/i.test(line));
  const combined = videoLines.join("\n").toLowerCase();

  const hasPq = /\bsmpte2084\b/.test(combined);
  const hasHlg = /\barib-std-b67\b/.test(combined);
  const hasBt2020Nc = /\bbt2020nc\b/.test(combined);
  const hasBt2020C = /\bbt2020c\b/.test(combined);
  const hasBt2020 = /\bbt2020(?:nc|c)?\b/.test(combined);
  const hasBt709 = /\bbt709\b/.test(combined);

  const transfer: HdrProbeInfo["transfer"] = hasPq
    ? "smpte2084"
    : hasHlg
      ? "arib-std-b67"
      : null;

  const primaries: string | null = hasBt2020
    ? "bt2020"
    : hasBt709
      ? "bt709"
      : null;

  const colorSpace: string | null = hasBt2020Nc
    ? "bt2020nc"
    : hasBt2020C
      ? "bt2020c"
      : hasBt2020
        ? "bt2020"
        : hasBt709
          ? "bt709"
          : null;

  const isHdr = Boolean(hasPq || hasHlg || hasBt2020);

  let label = "SDR (BT.709)";
  if (transfer === "smpte2084") {
    label =
      primaries === "bt2020"
        ? "HDR10 / PQ (smpte2084 · BT.2020)"
        : "HDR10 / PQ (smpte2084)";
  } else if (transfer === "arib-std-b67") {
    label =
      primaries === "bt2020"
        ? "HLG (arib-std-b67 · BT.2020)"
        : "HLG (arib-std-b67)";
  } else if (isHdr) {
    label = "HDR / Wide Gamut (BT.2020)";
  }

  return {
    isHdr,
    transfer,
    primaries,
    colorSpace,
    label,
  };
}

/**
 * Build an FFmpeg 5.1.4 WASM-safe `zscale + tonemap` filter chain for HDR -> SDR.
 * Explicitly specifies `pin=bt2020:tin=${tin}:min=bt2020nc` so `zscale` never
 * fails on clips with missing or partial container color metadata.
 */
export function buildHdrToSdrFilter(params: {
  cfg?: ColorHdrToSdrConfig;
  probedHdr?: HdrProbeInfo | null;
}): { filter: string | null; applied: boolean; reason?: string } {
  const { cfg, probedHdr } = params;
  if (!cfg?.enabled) {
    return { filter: null, applied: false };
  }

  const autoDetect = cfg.autoDetect !== false;
  const forceApply = Boolean(cfg.forceApply);

  if (autoDetect && !forceApply && probedHdr?.isHdr !== true) {
    return {
      filter: null,
      applied: false,
      reason: "Nguồn là SDR — tự động bỏ qua HDR -> SDR.",
    };
  }

  const requestedTransfer: HdrSourceTransfer =
    cfg.sourceTransfer && VALID_TRANSFERS.has(cfg.sourceTransfer)
      ? cfg.sourceTransfer
      : "auto";

  const tin: "arib-std-b67" | "smpte2084" =
    requestedTransfer !== "auto"
      ? requestedTransfer
      : probedHdr?.transfer ?? "arib-std-b67";

  const algo: HdrTonemapAlgorithm =
    cfg.algorithm && VALID_ALGORITHMS.has(cfg.algorithm)
      ? cfg.algorithm
      : "hable";

  const desat = clamp(
    typeof cfg.desat === "number" && Number.isFinite(cfg.desat)
      ? cfg.desat
      : DEFAULT_COLOR_HDR_TO_SDR.desat ?? 0.2,
    0,
    1,
  );

  const peakNits = Math.round(
    clamp(
      typeof cfg.peakNits === "number" && Number.isFinite(cfg.peakNits)
        ? cfg.peakNits
        : DEFAULT_COLOR_HDR_TO_SDR.peakNits ?? 100,
      100,
      1000,
    ),
  );

  const filter = `zscale=pin=bt2020:tin=${tin}:min=bt2020nc:t=linear:npl=${peakNits},format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=${algo}:desat=${desat.toFixed(2)},zscale=t=bt709:m=bt709:r=tv,format=yuv420p`;

  return {
    filter,
    applied: true,
  };
}

// ---------------------------------------------------------------------------
// COL15 — Color Match (Pure Stats, Product-Safe Clamps & Canvas Samplers)
// ---------------------------------------------------------------------------

/**
 * Pure RGBA pixel statistics extractor (safe in both Node tests and Browser).
 * Filters out clipped shadows (luma < 12) and blown highlights (luma > 243)
 * when at least 15% of pixels remain; otherwise falls back to all pixels.
 */
export function computeImageColorStatsFromRgba(
  rgba: Uint8ClampedArray | Uint8Array,
): ColorMatchStats {
  const totalPixels = Math.floor(rgba.length / 4);
  if (totalPixels === 0) {
    return {
      meanLuma: 0,
      stdLuma: 0,
      meanR: 0,
      meanG: 0,
      meanB: 0,
    };
  }

  let allSumL = 0;
  let allSumL2 = 0;
  let allSumR = 0;
  let allSumG = 0;
  let allSumB = 0;

  let midCount = 0;
  let midSumL = 0;
  let midSumL2 = 0;
  let midSumR = 0;
  let midSumG = 0;
  let midSumB = 0;

  for (let i = 0; i < totalPixels * 4; i += 4) {
    const r = rgba[i];
    const g = rgba[i + 1];
    const b = rgba[i + 2];
    const luma255 = 0.2126 * r + 0.7152 * g + 0.0722 * b;

    const r01 = r / 255;
    const g01 = g / 255;
    const b01 = b / 255;
    const l01 = luma255 / 255;

    allSumL += l01;
    allSumL2 += l01 * l01;
    allSumR += r01;
    allSumG += g01;
    allSumB += b01;

    if (luma255 >= 12 && luma255 <= 243) {
      midCount += 1;
      midSumL += l01;
      midSumL2 += l01 * l01;
      midSumR += r01;
      midSumG += g01;
      midSumB += b01;
    }
  }

  const useMid = midCount > 0 && midCount >= totalPixels * 0.15;
  const count = useMid ? midCount : totalPixels;
  const sumL = useMid ? midSumL : allSumL;
  const sumL2 = useMid ? midSumL2 : allSumL2;
  const sumR = useMid ? midSumR : allSumR;
  const sumG = useMid ? midSumG : allSumG;
  const sumB = useMid ? midSumB : allSumB;

  const meanLuma = sumL / count;
  const variance = Math.max(0, sumL2 / count - meanLuma * meanLuma);

  return {
    meanLuma: clamp(meanLuma, 0, 1),
    stdLuma: clamp(Math.sqrt(variance), 0, 1),
    meanR: clamp(sumR / count, 0, 1),
    meanG: clamp(sumG / count, 0, 1),
    meanB: clamp(sumB / count, 0, 1),
  };
}

/**
 * Compute conservative, product- and skin-tone-preserving Color Match deltas
 * from target and reference color statistics.
 */
export function computeColorMatchAdjustment(params: {
  target: ColorMatchStats;
  reference: ColorMatchStats;
  strengthPct?: number;
}): ColorMatchAdjustment {
  const { target: tgt, reference: ref, strengthPct } = params;
  const s = clamp((strengthPct ?? DEFAULT_COLOR_MATCH.strengthPct) / 100, 0, 1);

  const lumaShift = ref.meanLuma - tgt.meanLuma;
  const brightness = clamp(lumaShift * 0.55 * s, -0.1, 0.1);

  const contrastRatio = ref.stdLuma / Math.max(0.05, tgt.stdLuma);
  const contrast = clamp(1 + (contrastRatio - 1) * 0.45 * s, 0.9, 1.12);

  const refChroma =
    Math.max(ref.meanR, ref.meanG, ref.meanB) -
    Math.min(ref.meanR, ref.meanG, ref.meanB);
  const tgtChroma =
    Math.max(tgt.meanR, tgt.meanG, tgt.meanB) -
    Math.min(tgt.meanR, tgt.meanG, tgt.meanB);
  const chromaRatio = (refChroma + 0.04) / (tgtChroma + 0.04);
  const saturation = clamp(1 + (chromaRatio - 1) * 0.35 * s, 0.9, 1.1);

  const rm = clamp(((ref.meanR - tgt.meanR) - lumaShift) * 0.45 * s, -0.08, 0.08);
  const gm = clamp(((ref.meanG - tgt.meanG) - lumaShift) * 0.45 * s, -0.08, 0.08);
  const bm = clamp(((ref.meanB - tgt.meanB) - lumaShift) * 0.45 * s, -0.08, 0.08);

  return {
    brightness: round3(brightness),
    contrast: round3(contrast),
    saturation: round3(saturation),
    rm: round3(rm),
    gm: round3(gm),
    bm: round3(bm),
  };
}

function isNearNeutralAdjustment(adj: ColorMatchAdjustment): boolean {
  return (
    Math.abs(adj.brightness) < 0.002 &&
    Math.abs(adj.contrast - 1) < 0.002 &&
    Math.abs(adj.saturation - 1) < 0.002 &&
    Math.abs(adj.rm) < 0.002 &&
    Math.abs(adj.gm) < 0.002 &&
    Math.abs(adj.bm) < 0.002
  );
}

/**
 * Build FFmpeg `eq` and `colorbalance` filter strings for a scene or global target.
 */
export function buildColorMatchFilters(params: {
  cfg?: ColorMatchConfig;
  sceneNumber?: number;
}): { filters: string[]; applied: boolean; adjustment: ColorMatchAdjustment | null } {
  const { cfg, sceneNumber } = params;
  if (!cfg?.enabled) {
    return { filters: [], applied: false, adjustment: null };
  }

  const rawAdj =
    sceneNumber !== undefined && cfg.perSceneAdjustments?.[sceneNumber]
      ? cfg.perSceneAdjustments[sceneNumber]
      : cfg.globalAdjustment ?? null;

  if (!rawAdj) {
    return { filters: [], applied: false, adjustment: null };
  }

  const safeAdj: ColorMatchAdjustment = {
    brightness: round3(clamp(rawAdj.brightness, -0.1, 0.1)),
    contrast: round3(clamp(rawAdj.contrast, 0.9, 1.12)),
    saturation: round3(clamp(rawAdj.saturation, 0.9, 1.1)),
    rm: round3(clamp(rawAdj.rm, -0.08, 0.08)),
    gm: round3(clamp(rawAdj.gm, -0.08, 0.08)),
    bm: round3(clamp(rawAdj.bm, -0.08, 0.08)),
  };

  if (isNearNeutralAdjustment(safeAdj)) {
    return { filters: [], applied: false, adjustment: safeAdj };
  }

  const filters: string[] = [];

  const hasEqDelta =
    Math.abs(safeAdj.brightness) >= 0.002 ||
    Math.abs(safeAdj.contrast - 1) >= 0.002 ||
    Math.abs(safeAdj.saturation - 1) >= 0.002;

  if (hasEqDelta) {
    filters.push(
      `eq=brightness=${safeAdj.brightness.toFixed(3)}:contrast=${safeAdj.contrast.toFixed(3)}:saturation=${safeAdj.saturation.toFixed(3)}`,
    );
  }

  const hasWbDelta =
    Math.abs(safeAdj.rm) >= 0.002 ||
    Math.abs(safeAdj.gm) >= 0.002 ||
    Math.abs(safeAdj.bm) >= 0.002;

  if (hasWbDelta) {
    filters.push(
      `colorbalance=rm=${safeAdj.rm.toFixed(3)}:gm=${safeAdj.gm.toFixed(3)}:bm=${safeAdj.bm.toFixed(3)}`,
    );
  }

  return {
    filters,
    applied: filters.length > 0,
    adjustment: safeAdj,
  };
}

// ---------------------------------------------------------------------------
// Browser Offscreen Canvas Samplers (160x160)
// ---------------------------------------------------------------------------

const SAMPLE_CANVAS_SIZE = 160;
const MEDIA_LOAD_TIMEOUT_MS = 20_000;

function createSampleCanvas(): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  if (typeof document === "undefined") {
    throw new Error("Canvas color sampling chỉ khả dụng trên trình duyệt.");
  }
  const canvas = document.createElement("canvas");
  canvas.width = SAMPLE_CANVAS_SIZE;
  canvas.height = SAMPLE_CANVAS_SIZE;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    throw new Error("Không khởi tạo được Canvas 2D context để phân tích màu.");
  }
  return { canvas, ctx };
}

/**
 * Sample an image URL onto an offscreen 160x160 Canvas and compute ColorMatchStats.
 */
export async function sampleImageColorStatsFromUrl(
  url: string,
): Promise<ColorMatchStats> {
  if (typeof document === "undefined") {
    throw new Error("sampleImageColorStatsFromUrl chỉ hỗ trợ trên trình duyệt.");
  }

  const img = new Image();
  if (shouldUseAnonymousCors(url)) {
    img.crossOrigin = "anonymous";
  }

  await new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error("Quá thời gian tải ảnh tham chiếu để khớp màu."));
    }, MEDIA_LOAD_TIMEOUT_MS);

    const onLoad = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error("Không thể tải ảnh tham chiếu (kiểm tra CORS hoặc URL)."));
    };
    const cleanup = () => {
      window.clearTimeout(timer);
      img.removeEventListener("load", onLoad);
      img.removeEventListener("error", onError);
    };

    img.addEventListener("load", onLoad);
    img.addEventListener("error", onError);
    img.src = url;
  });

  const { ctx } = createSampleCanvas();
  ctx.drawImage(img, 0, 0, SAMPLE_CANVAS_SIZE, SAMPLE_CANVAS_SIZE);
  const imageData = ctx.getImageData(
    0,
    0,
    SAMPLE_CANVAS_SIZE,
    SAMPLE_CANVAS_SIZE,
  );
  return computeImageColorStatsFromRgba(imageData.data);
}

/**
 * Sample a video URL at 20%, 50%, and 80% timestamps on an offscreen 160x160 Canvas
 * and return the averaged ColorMatchStats.
 */
export async function sampleVideoColorStatsFromUrl(
  url: string,
): Promise<ColorMatchStats> {
  if (typeof document === "undefined") {
    throw new Error("sampleVideoColorStatsFromUrl chỉ hỗ trợ trên trình duyệt.");
  }

  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  if (shouldUseAnonymousCors(url)) {
    video.crossOrigin = "anonymous";
  }

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        cleanup();
        reject(new Error("Quá thời gian đọc metadata video để khớp màu."));
      }, MEDIA_LOAD_TIMEOUT_MS);

      const onLoaded = () => {
        cleanup();
        resolve();
      };
      const onError = () => {
        cleanup();
        reject(new Error("Không thể tải video để lấy mẫu màu (kiểm tra CORS hoặc URL)."));
      };
      const cleanup = () => {
        window.clearTimeout(timer);
        video.removeEventListener("loadeddata", onLoaded);
        video.removeEventListener("error", onError);
      };

      video.addEventListener("loadeddata", onLoaded);
      video.addEventListener("error", onError);
      video.src = url;
    });

    const duration =
      Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1;
    const fractions = [0.2, 0.5, 0.8];
    const { ctx } = createSampleCanvas();
    const samples: ColorMatchStats[] = [];

    for (const frac of fractions) {
      const targetTime = clamp(
        duration * frac,
        0,
        Math.max(0, duration - 0.02),
      );

      await new Promise<void>((resolve, reject) => {
        if (Math.abs(video.currentTime - targetTime) < 0.02 && video.readyState >= 2) {
          resolve();
          return;
        }
        const timer = window.setTimeout(() => {
          cleanup();
          resolve();
        }, 5000);
        const onSeeked = () => {
          cleanup();
          resolve();
        };
        const onError = () => {
          cleanup();
          reject(new Error("Lỗi tua video khi lấy mẫu màu."));
        };
        const cleanup = () => {
          window.clearTimeout(timer);
          video.removeEventListener("seeked", onSeeked);
          video.removeEventListener("error", onError);
        };

        video.addEventListener("seeked", onSeeked);
        video.addEventListener("error", onError);
        video.currentTime = targetTime;
      });

      ctx.drawImage(video, 0, 0, SAMPLE_CANVAS_SIZE, SAMPLE_CANVAS_SIZE);
      const imageData = ctx.getImageData(
        0,
        0,
        SAMPLE_CANVAS_SIZE,
        SAMPLE_CANVAS_SIZE,
      );
      samples.push(computeImageColorStatsFromRgba(imageData.data));
    }

    const count = samples.length || 1;
    const sum = samples.reduce(
      (acc, cur) => ({
        meanLuma: acc.meanLuma + cur.meanLuma,
        stdLuma: acc.stdLuma + cur.stdLuma,
        meanR: acc.meanR + cur.meanR,
        meanG: acc.meanG + cur.meanG,
        meanB: acc.meanB + cur.meanB,
      }),
      { meanLuma: 0, stdLuma: 0, meanR: 0, meanG: 0, meanB: 0 },
    );

    return {
      meanLuma: clamp(sum.meanLuma / count, 0, 1),
      stdLuma: clamp(sum.stdLuma / count, 0, 1),
      meanR: clamp(sum.meanR / count, 0, 1),
      meanG: clamp(sum.meanG / count, 0, 1),
      meanB: clamp(sum.meanB / count, 0, 1),
    };
  } finally {
    video.pause();
    video.removeAttribute("src");
    video.load();
  }
}
