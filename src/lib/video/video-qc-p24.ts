import type { DeliveryMode } from "@/types/agent";
import { detectSilenceIntervalsFromMediaUrl } from "./audio-analyzer";
import { sharedFFmpegQueue, type FFmpegJobContext } from "./ffmpeg-queue";
import { parseFFmpegProbeLogs, type ProbedMediaMetadata } from "./video-qc";

// ---------------------------------------------------------------------------
// Types (P2.4 Opt-in Video QC: QC01–QC11, QC13)
// ---------------------------------------------------------------------------

export interface ScdetCutEvent {
  timeSec: number;
  score: number;
}

export interface BlackDetectInterval {
  startSec: number;
  endSec: number;
  durationSec: number;
}

export interface FreezeDetectInterval {
  startSec: number;
  endSec: number;
  durationSec: number;
  isIntentional: boolean;
}

export interface BlurDetectSummary {
  meanBlur: number | null;
  maxBlur: number | null;
  sampleCount: number;
}

export interface CropDetectSummary {
  detectedCrop: string | null;
  w: number | null;
  h: number | null;
  x: number | null;
  y: number | null;
  hasLetterboxOrPillarbox: boolean;
}

export interface MpDecimateSummary {
  keptFrames: number;
  droppedFrames: number;
  duplicateRatioPct: number;
}

export interface VolumeDetectSummary {
  meanVolumeDb: number | null;
  maxVolumeDb: number | null;
  integratedLufs: number | null;
  isClipping: boolean;
  isTooQuiet: boolean;
}

export interface SsimSummary {
  allSsim: number | null;
  db: number | null;
}

export interface PsnrSummary {
  averageDb: number | null;
}

export type QcCheckStatus = "pass" | "warn" | "fail" | "skipped";

export interface QcCheckItem {
  id: string;
  label: string;
  status: QcCheckStatus;
  summary: string;
  details?: Record<string, unknown>;
}

export interface VideoQcReport {
  generatedAt: string;
  metadata: ProbedMediaMetadata;
  checks: QcCheckItem[];
  filmstripDataUrls?: string[];
}

export interface OptInVideoQcOptions {
  visual?: boolean;
  audio?: boolean;
  duplicateFrames?: boolean;
  blur?: boolean;
  filmstrip?: boolean;
}

export interface RunOptInVideoQcParams {
  source: string | Blob | File;
  checks?: OptInVideoQcOptions;
  deliveryMode?: DeliveryMode | null;
  intentionalFreezeWindows?: Array<{ startSec: number; endSec: number }>;
}

export interface RunCompareSsimPsnrParams {
  reference: string | Blob | File;
  encoded: string | Blob | File;
}

// ---------------------------------------------------------------------------
// Internal Math & Line Helpers
// ---------------------------------------------------------------------------

const FREEZE_INTENTIONAL_TOLERANCE_SEC = 0.35;
const MEDIA_LOAD_TIMEOUT_MS = 20_000;

function round3(value: number): number {
  const r = Math.round(value * 1000) / 1000;
  return Object.is(r, -0) ? 0 : r;
}

function round6(value: number): number {
  const r = Math.round(value * 1_000_000) / 1_000_000;
  return Object.is(r, -0) ? 0 : r;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function splitLogLines(logs: string[]): string[] {
  if (!Array.isArray(logs) || logs.length === 0) return [];
  const lines: string[] = [];
  for (const entry of logs) {
    if (typeof entry !== "string" || !entry) continue;
    for (const line of entry.split(/\r?\n/)) {
      if (line) lines.push(line);
    }
  }
  return lines;
}

// ---------------------------------------------------------------------------
// 1. Pure Log Parsers (Browser + Node QA Safe)
// ---------------------------------------------------------------------------

/**
 * QC01: Parses FFmpeg `-vf scdet` logs (`lavfi.scd.score` / `lavfi.scd.time` / `pts_time`).
 */
export function parseScdetLogs(logs: string[]): ScdetCutEvent[] {
  const lines = splitLogLines(logs);
  if (lines.length === 0) return [];

  const events: ScdetCutEvent[] = [];
  let lastPtsTime: number | null = null;
  let pendingScore: number | null = null;

  for (const line of lines) {
    const scoreM = line.match(/lavfi\.scd\.score\s*[:=]\s*([+-]?\d+(?:\.\d+)?)/i);
    const scdTimeM = line.match(/lavfi\.scd\.time\s*[:=]\s*([+-]?\d+(?:\.\d+)?)/i);
    const ptsTimeM = line.match(/\bpts_time\s*[:=]\s*([+-]?\d+(?:\.\d+)?)/i);

    const scoreVal = scoreM ? Number(scoreM[1]) : null;
    const scdTimeVal = scdTimeM ? Number(scdTimeM[1]) : null;
    const ptsTimeVal = ptsTimeM ? Number(ptsTimeM[1]) : null;

    const validScore = scoreVal !== null && Number.isFinite(scoreVal) && scoreVal >= 0 ? scoreVal : null;
    const validScdTime = scdTimeVal !== null && Number.isFinite(scdTimeVal) && scdTimeVal >= 0 ? scdTimeVal : null;
    const validPtsTime = ptsTimeVal !== null && Number.isFinite(ptsTimeVal) && ptsTimeVal >= 0 ? ptsTimeVal : null;

    if (validScore !== null) {
      const inlineTime = validScdTime ?? validPtsTime;
      if (inlineTime !== null) {
        events.push({ timeSec: round3(inlineTime), score: round3(validScore) });
        pendingScore = null;
      } else {
        if (pendingScore !== null && lastPtsTime !== null) {
          events.push({ timeSec: round3(lastPtsTime), score: round3(pendingScore) });
        }
        pendingScore = validScore;
      }
    } else if (validScdTime !== null && pendingScore !== null) {
      events.push({ timeSec: round3(validScdTime), score: round3(pendingScore) });
      pendingScore = null;
    } else if (validPtsTime !== null) {
      if (pendingScore !== null && lastPtsTime !== null) {
        events.push({ timeSec: round3(lastPtsTime), score: round3(pendingScore) });
        pendingScore = null;
      }
      lastPtsTime = validPtsTime;
    }
  }

  if (pendingScore !== null && lastPtsTime !== null) {
    events.push({ timeSec: round3(lastPtsTime), score: round3(pendingScore) });
  }

  return events;
}

/**
 * QC02: Parses FFmpeg `-vf blackdetect` logs (`black_start`, `black_end`, `black_duration`).
 */
export function parseBlackDetectLogs(logs: string[]): BlackDetectInterval[] {
  const lines = splitLogLines(logs);
  if (lines.length === 0) return [];

  const intervals: BlackDetectInterval[] = [];
  for (const line of lines) {
    const startM = line.match(/black_start\s*[:=]\s*([+-]?\d+(?:\.\d+)?)/i);
    const endM = line.match(/black_end\s*[:=]\s*([+-]?\d+(?:\.\d+)?)/i);
    const durM = line.match(/black_duration\s*[:=]\s*([+-]?\d+(?:\.\d+)?)/i);

    if (!startM || !endM) continue;
    const startSec = Number(startM[1]);
    const endSec = Number(endM[1]);
    if (!Number.isFinite(startSec) || !Number.isFinite(endSec) || endSec <= startSec) {
      continue;
    }
    const rawDur = durM ? Number(durM[1]) : endSec - startSec;
    const durationSec = Number.isFinite(rawDur) && rawDur > 0 ? rawDur : endSec - startSec;

    intervals.push({
      startSec: round3(startSec),
      endSec: round3(endSec),
      durationSec: round3(durationSec),
    });
  }

  return intervals;
}

/**
 * QC03: Parses FFmpeg `-vf freezedetect` logs and tags intervals overlapping any
 * `TIME01` intentional freeze window within ±0.35s as `isIntentional: true`.
 */
export function parseFreezeDetectLogs(
  logs: string[],
  intentionalFreezeWindows?: Array<{ startSec: number; endSec: number }>
): FreezeDetectInterval[] {
  const lines = splitLogLines(logs);
  if (lines.length === 0) return [];

  const raw: Array<{ startSec: number; endSec: number; durationSec: number }> = [];
  let openStart: number | null = null;
  let pendingDur: number | null = null;

  for (const line of lines) {
    const startM = line.match(/freeze_start\s*[:=]\s*([+-]?\d+(?:\.\d+)?)/i);
    const durM = line.match(/freeze_duration\s*[:=]\s*([+-]?\d+(?:\.\d+)?)/i);
    const endM = line.match(/freeze_end\s*[:=]\s*([+-]?\d+(?:\.\d+)?)/i);

    if (startM) {
      const val = Number(startM[1]);
      if (Number.isFinite(val) && val >= 0) {
        if (openStart !== null && pendingDur !== null && pendingDur > 0) {
          raw.push({
            startSec: round3(openStart),
            endSec: round3(openStart + pendingDur),
            durationSec: round3(pendingDur),
          });
        }
        openStart = val;
        pendingDur = null;
      }
    }

    if (durM) {
      const val = Number(durM[1]);
      if (Number.isFinite(val) && val >= 0) {
        pendingDur = val;
      }
    }

    if (endM && openStart !== null) {
      const endVal = Number(endM[1]);
      if (Number.isFinite(endVal) && endVal > openStart) {
        const dur =
          pendingDur !== null && pendingDur > 0 ? pendingDur : endVal - openStart;
        raw.push({
          startSec: round3(openStart),
          endSec: round3(endVal),
          durationSec: round3(dur),
        });
      }
      openStart = null;
      pendingDur = null;
    }
  }

  if (openStart !== null && pendingDur !== null && pendingDur > 0) {
    raw.push({
      startSec: round3(openStart),
      endSec: round3(openStart + pendingDur),
      durationSec: round3(pendingDur),
    });
  }

  const validWindows = (intentionalFreezeWindows ?? []).filter(
    (w) =>
      w &&
      Number.isFinite(w.startSec) &&
      Number.isFinite(w.endSec) &&
      w.endSec >= w.startSec
  );

  return raw.map((item) => {
    const isIntentional = validWindows.some(
      (w) =>
        item.startSec <= w.endSec + FREEZE_INTENTIONAL_TOLERANCE_SEC &&
        item.endSec >= w.startSec - FREEZE_INTENTIONAL_TOLERANCE_SEC
    );
    return { ...item, isIntentional };
  });
}

/**
 * QC04: Parses `blur:` metrics from FFmpeg `blurdetect` logs.
 */
export function parseBlurDetectLogs(logs: string[]): BlurDetectSummary {
  const lines = splitLogLines(logs);
  if (lines.length === 0) {
    return { meanBlur: null, maxBlur: null, sampleCount: 0 };
  }

  const values: number[] = [];
  for (const line of lines) {
    const re = /\b(?:lavfi\.)?blur\s*[:=]\s*([+-]?\d+(?:\.\d+)?)/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(line)) !== null) {
      const v = Number(m[1]);
      if (Number.isFinite(v) && v >= 0) {
        values.push(v);
      }
    }
  }

  if (values.length === 0) {
    return { meanBlur: null, maxBlur: null, sampleCount: 0 };
  }

  const sum = values.reduce((acc, v) => acc + v, 0);
  return {
    meanBlur: round3(sum / values.length),
    maxBlur: round3(Math.max(...values)),
    sampleCount: values.length,
  };
}

/**
 * QC04 fallback: Computes discrete 4-neighbor Laplacian variance on an RGBA buffer.
 * Higher variance = sharper edges; near-zero variance = blurry or flat frame.
 */
export function computeLaplacianVarianceFromRgba(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number
): number {
  const w = Math.floor(width);
  const h = Math.floor(height);
  if (!rgba || w < 3 || h < 3 || rgba.length < w * h * 4) {
    return 0;
  }

  const totalPixels = w * h;
  const luma = new Float32Array(totalPixels);
  for (let i = 0; i < totalPixels; i++) {
    const off = i * 4;
    luma[i] =
      0.2126 * rgba[off] + 0.7152 * rgba[off + 1] + 0.0722 * rgba[off + 2];
  }

  let sum = 0;
  let sumSq = 0;
  let count = 0;

  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const idx = row + x;
      const lap =
        luma[idx - 1] +
        luma[idx + 1] +
        luma[idx - w] +
        luma[idx + w] -
        4 * luma[idx];
      sum += lap;
      sumSq += lap * lap;
      count += 1;
    }
  }

  if (count === 0) return 0;
  const mean = sum / count;
  const variance = Math.max(0, sumSq / count - mean * mean);
  return round3(variance);
}

/**
 * QC05: Parses FFmpeg `-vf cropdetect` logs (`crop=W:H:X:Y`) and flags
 * letterbox/pillarbox when cropped width or height loses > 4% vs expected dimensions.
 */
export function parseCropDetectLogs(
  logs: string[],
  expectedW?: number | null,
  expectedH?: number | null
): CropDetectSummary {
  const lines = splitLogLines(logs);
  let lastMatch: { w: number; h: number; x: number; y: number } | null = null;

  for (const line of lines) {
    const re = /\bcrop=(\d+):(\d+):(\d+):(\d+)\b/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(line)) !== null) {
      const w = Number(m[1]);
      const h = Number(m[2]);
      const x = Number(m[3]);
      const y = Number(m[4]);
      if (
        Number.isFinite(w) &&
        Number.isFinite(h) &&
        Number.isFinite(x) &&
        Number.isFinite(y) &&
        w > 0 &&
        h > 0
      ) {
        lastMatch = { w, h, x, y };
      }
    }
  }

  if (!lastMatch) {
    return {
      detectedCrop: null,
      w: null,
      h: null,
      x: null,
      y: null,
      hasLetterboxOrPillarbox: false,
    };
  }

  const lossW =
    typeof expectedW === "number" && Number.isFinite(expectedW) && expectedW > 0
      ? lastMatch.w < expectedW * 0.96
      : false;
  const lossH =
    typeof expectedH === "number" && Number.isFinite(expectedH) && expectedH > 0
      ? lastMatch.h < expectedH * 0.96
      : false;

  return {
    detectedCrop: `${lastMatch.w}:${lastMatch.h}:${lastMatch.x}:${lastMatch.y}`,
    w: lastMatch.w,
    h: lastMatch.h,
    x: lastMatch.x,
    y: lastMatch.y,
    hasLetterboxOrPillarbox: lossW || lossH,
  };
}

/**
 * QC06: Parses FFmpeg `-vf mpdecimate` debug logs (`keep` / `drop_count`) — report-only.
 */
export function parseMpDecimateLogs(logs: string[]): MpDecimateSummary {
  const lines = splitLogLines(logs);
  let keptFrames = 0;
  let droppedFrames = 0;

  for (const line of lines) {
    if (/\bkeep\b/i.test(line) || /\bkeep_count\s*[:=]/i.test(line)) {
      keptFrames += 1;
      continue;
    }
    const dropCountM = line.match(/\bdrop_count\s*[:=]\s*([+-]?\d+)/i);
    if (/\bdrop\b/i.test(line) || (dropCountM && Number(dropCountM[1]) > 0)) {
      droppedFrames += 1;
    }
  }

  const total = keptFrames + droppedFrames;
  const duplicateRatioPct =
    total > 0 ? Number(((droppedFrames / total) * 100).toFixed(2)) : 0;

  return { keptFrames, droppedFrames, duplicateRatioPct };
}

/**
 * QC07: Parses FFmpeg `volumedetect` & `ebur128` logs (`mean_volume`, `max_volume`, `I: ... LUFS`).
 */
export function parseVolumeDetectLogs(logs: string[]): VolumeDetectSummary {
  const lines = splitLogLines(logs);
  let meanVolumeDb: number | null = null;
  let maxVolumeDb: number | null = null;
  let integratedLufs: number | null = null;

  for (const line of lines) {
    const meanM = line.match(/\bmean_volume\s*:\s*([+-]?\d+(?:\.\d+)?)\s*dB/i);
    if (meanM) {
      const v = Number(meanM[1]);
      if (Number.isFinite(v)) meanVolumeDb = round3(v);
    }

    const maxM = line.match(/\bmax_volume\s*:\s*([+-]?\d+(?:\.\d+)?)\s*dB/i);
    if (maxM) {
      const v = Number(maxM[1]);
      if (Number.isFinite(v)) maxVolumeDb = round3(v);
    }

    const lufsM = line.match(/\bI\s*:\s*([+-]?\d+(?:\.\d+)?)\s*LUFS\b/i);
    if (lufsM) {
      const v = Number(lufsM[1]);
      if (Number.isFinite(v)) integratedLufs = round3(v);
    }
  }

  return {
    meanVolumeDb,
    maxVolumeDb,
    integratedLufs,
    isClipping: maxVolumeDb !== null && maxVolumeDb > -0.5,
    isTooQuiet: meanVolumeDb !== null && meanVolumeDb < -28,
  };
}

/**
 * QC10: Parses FFmpeg `-lavfi ssim` logs (`All:0.98... (18.2...)`).
 */
export function parseSsimLogs(logs: string[]): SsimSummary {
  const lines = splitLogLines(logs);
  let allSsim: number | null = null;
  let db: number | null = null;

  for (const line of lines) {
    const m = line.match(/\bAll\s*:\s*([+-]?\d+(?:\.\d+)?)\s*\(([^)]+)\)/i);
    if (!m) continue;
    const rawAll = Number(m[1]);
    if (Number.isFinite(rawAll)) {
      allSsim = round6(rawAll);
    }
    const rawDb = Number(m[2].trim());
    db = Number.isFinite(rawDb) ? round3(rawDb) : null;
  }

  return { allSsim, db };
}

/**
 * QC11: Parses FFmpeg `-lavfi psnr` logs (`average:38.5...`).
 */
export function parsePsnrLogs(logs: string[]): PsnrSummary {
  const lines = splitLogLines(logs);
  let averageDb: number | null = null;

  for (const line of lines) {
    const m = line.match(/\baverage\s*:\s*([+-]?\d+(?:\.\d+)?)/i);
    if (!m) continue;
    const v = Number(m[1]);
    if (Number.isFinite(v)) {
      averageDb = round3(v);
    }
  }

  return { averageDb };
}

// ---------------------------------------------------------------------------
// 2. Pure Severity & Report Builder
// ---------------------------------------------------------------------------

export interface BuildVideoQcReportInput {
  metadata: ProbedMediaMetadata;
  deliveryMode?: DeliveryMode | null;
  visualRan: boolean;
  scdetCuts?: ScdetCutEvent[];
  blackIntervals?: BlackDetectInterval[];
  freezeIntervals?: FreezeDetectInterval[];
  cropSummary?: CropDetectSummary;
  blurRan: boolean;
  blurSummary?: BlurDetectSummary;
  laplacianVariance?: number | null;
  duplicateFramesRan: boolean;
  mpDecimateSummary?: MpDecimateSummary;
  audioRan: boolean;
  volumeSummary?: VolumeDetectSummary;
  silenceRan: boolean;
  silenceIntervals?: Array<{ startSec: number; endSec: number }>;
  filmstripRan: boolean;
  filmstripDataUrls?: string[];
}

export function buildVideoQcReport(input: BuildVideoQcReportInput): VideoQcReport {
  const { metadata } = input;
  const checks: QcCheckItem[] = [];

  // QC09 — Metadata
  const hasDims = Boolean(metadata.width && metadata.height);
  const hasDur = typeof metadata.durationSec === "number" && metadata.durationSec > 0;
  checks.push({
    id: "QC09",
    label: "Thông số kỹ thuật media",
    status: !hasDims ? "fail" : !hasDur ? "warn" : "pass",
    summary: hasDims
      ? `${metadata.width}×${metadata.height}${metadata.fps ? ` · ${metadata.fps}fps` : ""}${hasDur ? ` · ${metadata.durationSec}s` : ""}${metadata.hasAudio ? ` · ${metadata.audioCodec ?? "audio"}` : " · Không có audio"}`
      : "Không đọc được kích thước khung hình video.",
    details: { ...metadata },
  });

  // QC01, QC02, QC03, QC05 — Visual Checks
  if (!input.visualRan) {
    checks.push(
      { id: "QC01", label: "Phát hiện điểm chuyển cảnh", status: "skipped", summary: "Đã bỏ qua kiểm tra hình ảnh." },
      { id: "QC02", label: "Khung hình đen (Black frames)", status: "skipped", summary: "Đã bỏ qua kiểm tra hình ảnh." },
      { id: "QC03", label: "Khung hình đứng (Freeze)", status: "skipped", summary: "Đã bỏ qua kiểm tra hình ảnh." },
      { id: "QC05", label: "Viền đen Letterbox / Pillarbox", status: "skipped", summary: "Đã bỏ qua kiểm tra hình ảnh." }
    );
  } else {
    const cuts = input.scdetCuts ?? [];
    checks.push({
      id: "QC01",
      label: "Phát hiện điểm chuyển cảnh",
      status: "pass",
      summary:
        cuts.length > 0
          ? `Phát hiện ${cuts.length} điểm chuyển cảnh (${cuts.map((c) => `${c.timeSec}s`).slice(0, 5).join(", ")}${cuts.length > 5 ? "…" : ""}).`
          : "Không phát hiện cú cắt đột ngột (1 cảnh liên tục).",
      details: { cutCount: cuts.length, cuts },
    });

    const blacks = input.blackIntervals ?? [];
    const maxBlackDur = blacks.reduce((m, b) => Math.max(m, b.durationSec), 0);
    checks.push({
      id: "QC02",
      label: "Khung hình đen (Black frames)",
      status: maxBlackDur >= 0.4 ? "fail" : blacks.length > 0 ? "warn" : "pass",
      summary:
        blacks.length > 0
          ? `Phát hiện ${blacks.length} đoạn đen (dài nhất ${maxBlackDur}s).`
          : "Không có khung hình đen bất thường.",
      details: { count: blacks.length, maxDurationSec: maxBlackDur, intervals: blacks },
    });

    const freezes = input.freezeIntervals ?? [];
    const unintentional = freezes.filter((f) => !f.isIntentional);
    const intentionalCount = freezes.length - unintentional.length;
    const maxFreezeDur = unintentional.reduce((m, f) => Math.max(m, f.durationSec), 0);
    checks.push({
      id: "QC03",
      label: "Khung hình đứng (Freeze)",
      status: maxFreezeDur >= 1.0 ? "fail" : unintentional.length > 0 ? "warn" : "pass",
      summary:
        unintentional.length > 0
          ? `Phát hiện ${unintentional.length} đoạn đứng hình ngoài ý muốn (dài nhất ${maxFreezeDur}s)${intentionalCount > 0 ? ` · ${intentionalCount} đoạn chủ đích` : ""}.`
          : intentionalCount > 0
            ? `Không có lỗi đứng hình (${intentionalCount} đoạn giữ khung hình chủ đích hợp lệ).`
            : "Chuyển động liên tục, không có đoạn đứng hình.",
      details: {
        unintentionalCount: unintentional.length,
        intentionalCount,
        intervals: freezes,
      },
    });

    const crop = input.cropSummary ?? {
      detectedCrop: null,
      w: null,
      h: null,
      x: null,
      y: null,
      hasLetterboxOrPillarbox: false,
    };
    checks.push({
      id: "QC05",
      label: "Viền đen Letterbox / Pillarbox",
      status: crop.hasLetterboxOrPillarbox ? "warn" : "pass",
      summary: crop.hasLetterboxOrPillarbox
        ? `Phát hiện viền đen thừa (vùng nội dung ${crop.w}×${crop.h} so với ${metadata.width ?? "?"}×${metadata.height ?? "?"}).`
        : crop.detectedCrop
          ? `Khung hình đầy đặn (${crop.w}×${crop.h}), không bị viền đen.`
          : "Không phát hiện viền đen.",
      details: { ...crop },
    });
  }

  // QC04 — Blur / Sharpness (Opt-in)
  if (!input.blurRan) {
    checks.push({
      id: "QC04",
      label: "Độ nét & mờ nhòe (Blur)",
      status: "skipped",
      summary: "Tùy chọn kiểm tra độ nét đang tắt.",
    });
  } else if (input.blurSummary && input.blurSummary.sampleCount > 0 && input.blurSummary.meanBlur !== null) {
    const mean = input.blurSummary.meanBlur;
    const status: QcCheckStatus = mean > 10 ? "fail" : mean > 6 ? "warn" : "pass";
    checks.push({
      id: "QC04",
      label: "Độ nét & mờ nhòe (Blur)",
      status,
      summary: `Chỉ số blur trung bình ${mean} (tối đa ${input.blurSummary.maxBlur ?? mean} trên ${input.blurSummary.sampleCount} khung).`,
      details: { method: "ffmpeg_blurdetect", ...input.blurSummary },
    });
  } else if (typeof input.laplacianVariance === "number") {
    const lv = input.laplacianVariance;
    const status: QcCheckStatus = lv < 30 ? "fail" : lv < 80 ? "warn" : "pass";
    checks.push({
      id: "QC04",
      label: "Độ nét & mờ nhòe (Blur)",
      status,
      summary: `Độ nét Laplacian trung bình ${lv} (${status === "pass" ? "rõ nét" : status === "warn" ? "hơi mềm" : "khá mờ"}).`,
      details: { method: "canvas_laplacian_variance", laplacianVariance: lv },
    });
  } else {
    checks.push({
      id: "QC04",
      label: "Độ nét & mờ nhòe (Blur)",
      status: "skipped",
      summary: "Không thu được mẫu đánh giá độ nét trên môi trường hiện tại.",
    });
  }

  // QC06 — Duplicate frames (Opt-in, report-only)
  if (!input.duplicateFramesRan) {
    checks.push({
      id: "QC06",
      label: "Khung hình trùng lặp (mpdecimate)",
      status: "skipped",
      summary: "Tùy chọn kiểm tra khung trùng đang tắt.",
    });
  } else {
    const mp = input.mpDecimateSummary ?? {
      keptFrames: 0,
      droppedFrames: 0,
      duplicateRatioPct: 0,
    };
    const total = mp.keptFrames + mp.droppedFrames;
    checks.push({
      id: "QC06",
      label: "Khung hình trùng lặp (mpdecimate)",
      status: "pass",
      summary:
        total > 0
          ? `Tỷ lệ khung trùng ${mp.duplicateRatioPct}% (${mp.droppedFrames}/${total} khung, chỉ báo cáo).`
          : "Không có dữ liệu khung trùng từ bộ giải mã.",
      details: { ...mp, reportOnly: true },
    });
  }

  // QC07 — Audio Loudness & Clipping
  if (!input.audioRan) {
    checks.push({
      id: "QC07",
      label: "Âm lượng & Clipping",
      status: "skipped",
      summary: "Đã bỏ qua kiểm tra âm thanh.",
    });
  } else if (!metadata.hasAudio) {
    checks.push({
      id: "QC07",
      label: "Âm lượng & Clipping",
      status: "skipped",
      summary: "Video không có track audio.",
    });
  } else {
    const vol = input.volumeSummary ?? {
      meanVolumeDb: null,
      maxVolumeDb: null,
      integratedLufs: null,
      isClipping: false,
      isTooQuiet: false,
    };
    const status: QcCheckStatus = vol.isClipping
      ? "fail"
      : vol.isTooQuiet
        ? "warn"
        : "pass";
    const parts: string[] = [];
    if (vol.meanVolumeDb !== null) parts.push(`TB ${vol.meanVolumeDb} dB`);
    if (vol.maxVolumeDb !== null) parts.push(`Đỉnh ${vol.maxVolumeDb} dB`);
    if (vol.integratedLufs !== null) parts.push(`${vol.integratedLufs} LUFS`);
    const metricsStr = parts.length > 0 ? parts.join(" · ") : "Không đọc được dB";

    checks.push({
      id: "QC07",
      label: "Âm lượng & Clipping",
      status,
      summary: vol.isClipping
        ? `Cảnh báo rè/clipping (${metricsStr}).`
        : vol.isTooQuiet
          ? `Âm lượng hơi nhỏ (${metricsStr}).`
          : `Mức âm lượng đạt chuẩn (${metricsStr}).`,
      details: { ...vol },
    });
  }

  // QC08 — Audio Silence Intervals (AUD12)
  if (!input.audioRan) {
    checks.push({
      id: "QC08",
      label: "Khoảng lặng âm thanh",
      status: "skipped",
      summary: "Đã bỏ qua kiểm tra âm thanh.",
    });
  } else if (input.deliveryMode === "visual_music_only") {
    checks.push({
      id: "QC08",
      label: "Khoảng lặng âm thanh",
      status: "pass",
      summary: "Bỏ qua cảnh báo khoảng lặng (chế độ Visual + Nhạc / 0% thoại).",
      details: { skippedWarningForMode: input.deliveryMode },
    });
  } else if (!metadata.hasAudio || !input.silenceRan) {
    checks.push({
      id: "QC08",
      label: "Khoảng lặng âm thanh",
      status: "skipped",
      summary: !metadata.hasAudio
        ? "Video không có track audio."
        : "Không thể giải mã Web Audio để quét khoảng lặng.",
    });
  } else {
    const silences = input.silenceIntervals ?? [];
    const longSilences = silences.filter((s) => s.endSec - s.startSec >= 1.5);
    const totalSilenceSec = round3(
      silences.reduce((acc, s) => acc + Math.max(0, s.endSec - s.startSec), 0)
    );
    const dur = metadata.durationSec ?? 0;
    const highRatio = dur > 0 && totalSilenceSec / dur > 0.35;
    const status: QcCheckStatus = longSilences.length > 0 || highRatio ? "warn" : "pass";
    checks.push({
      id: "QC08",
      label: "Khoảng lặng âm thanh",
      status,
      summary:
        silences.length > 0
          ? `Phát hiện ${silences.length} khoảng lặng (tổng ${totalSilenceSec}s${longSilences.length > 0 ? `, ${longSilences.length} đoạn ≥ 1.5s` : ""}).`
          : "Âm thanh liền mạch, không có khoảng lặng đáng kể.",
      details: { count: silences.length, totalSilenceSec, intervals: silences },
    });
  }

  // QC13 — Filmstrip
  if (!input.filmstripRan) {
    checks.push({
      id: "QC13",
      label: "Dải ảnh kiểm tra (Filmstrip)",
      status: "skipped",
      summary: "Đã bỏ qua tạo filmstrip.",
    });
  } else {
    const frames = input.filmstripDataUrls ?? [];
    checks.push({
      id: "QC13",
      label: "Dải ảnh kiểm tra (Filmstrip)",
      status: frames.length > 0 ? "pass" : "skipped",
      summary:
        frames.length > 0
          ? `Đã trích xuất ${frames.length} khung hình xem nhanh (0 WASM RAM).`
          : "Không trích xuất được khung hình xem nhanh.",
      details: { frameCount: frames.length },
    });
  }

  return {
    generatedAt: new Date().toISOString(),
    metadata,
    checks,
    filmstripDataUrls: input.filmstripDataUrls,
  };
}

// ---------------------------------------------------------------------------
// 3. Browser Helpers (QC13 Filmstrip & QC04 Canvas Laplacian Fallback)
// ---------------------------------------------------------------------------

function shouldUseAnonymousCors(url: string): boolean {
  const lower = url.trim().toLowerCase();
  return !lower.startsWith("blob:") && !lower.startsWith("data:");
}

function resolveBrowserMediaUrl(source: string | Blob | File): {
  url: string;
  revoke: () => void;
} | null {
  if (typeof source === "string") {
    return source ? { url: source, revoke: () => {} } : null;
  }
  if (typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
    const url = URL.createObjectURL(source);
    return { url, revoke: () => URL.revokeObjectURL(url) };
  }
  return null;
}

async function sampleVideoFramesOnCanvas<T>(
  source: string | Blob | File,
  fractions: number[],
  maxWidth: number,
  onFrame: (ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement) => T
): Promise<T[]> {
  if (typeof document === "undefined") return [];
  const resolved = resolveBrowserMediaUrl(source);
  if (!resolved) return [];

  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  if (shouldUseAnonymousCors(resolved.url)) {
    video.crossOrigin = "anonymous";
  }

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        cleanup();
        reject(new Error("Quá thời gian đọc video để lấy mẫu QC."));
      }, MEDIA_LOAD_TIMEOUT_MS);

      const onLoaded = () => {
        cleanup();
        resolve();
      };
      const onError = () => {
        cleanup();
        reject(new Error("Không thể tải video để lấy mẫu QC."));
      };
      const cleanup = () => {
        window.clearTimeout(timer);
        video.removeEventListener("loadeddata", onLoaded);
        video.removeEventListener("error", onError);
      };

      video.addEventListener("loadeddata", onLoaded);
      video.addEventListener("error", onError);
      video.src = resolved.url;
    });

    const vw = video.videoWidth || 270;
    const vh = video.videoHeight || 480;
    const scale = vw > maxWidth ? maxWidth / vw : 1;
    const cw = Math.max(16, Math.round(vw * scale));
    const ch = Math.max(16, Math.round(vh * scale));

    const canvas = document.createElement("canvas");
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return [];

    const duration =
      Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1;
    const results: T[] = [];

    for (const frac of fractions) {
      const targetTime = clamp(duration * frac, 0, Math.max(0, duration - 0.03));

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
          reject(new Error("Lỗi tua video khi lấy mẫu QC."));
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

      ctx.drawImage(video, 0, 0, cw, ch);
      results.push(onFrame(ctx, canvas));
    }

    return results;
  } catch {
    return [];
  } finally {
    video.pause();
    video.removeAttribute("src");
    video.load();
    resolved.revoke();
  }
}

/**
 * QC13: Captures 4–6 (default 5) JPEG data URL frames via `<video>` + Canvas (0 WASM RAM).
 * Safe in SSR / Node (returns `[]`).
 */
export async function captureVideoFilmstrip(
  source: string | Blob | File,
  frameCount = 5
): Promise<string[]> {
  if (typeof document === "undefined") return [];
  const count = Math.max(1, Math.min(12, Math.round(frameCount)));
  const fractions: number[] = [];
  for (let i = 0; i < count; i++) {
    // Spread across 8%..92% so first/last black fade edges don't dominate
    fractions.push(count === 1 ? 0.5 : 0.08 + (i / (count - 1)) * 0.84);
  }
  return sampleVideoFramesOnCanvas(source, fractions, 180, (_ctx, canvas) =>
    canvas.toDataURL("image/jpeg", 0.72)
  );
}

async function computeCanvasLaplacianFallback(
  source: string | Blob | File
): Promise<number | null> {
  if (typeof document === "undefined") return null;
  const scores = await sampleVideoFramesOnCanvas(
    source,
    [0.2, 0.5, 0.8],
    240,
    (ctx, canvas) => {
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      return computeLaplacianVarianceFromRgba(
        imgData.data,
        canvas.width,
        canvas.height
      );
    }
  );
  if (scores.length === 0) return null;
  const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
  return round3(avg);
}

// ---------------------------------------------------------------------------
// 4. Opt-in Queue Runners (`sharedFFmpegQueue`, `owner: "qc"`, zero R2 upload)
// ---------------------------------------------------------------------------

async function execCaptured(
  ctx: FFmpegJobContext,
  args: string[]
): Promise<{ code: number; logs: string[] }> {
  const logs: string[] = [];
  ctx.setLogHandler((e) => logs.push(e.message));
  try {
    const code = await ctx.ffmpeg.exec(args).catch(() => 1);
    return { code, logs };
  } finally {
    ctx.setLogHandler(null);
  }
}

/**
 * Runs P2.4 opt-in Video QC (`QC01`–`QC09`, `QC13`) via `sharedFFmpegQueue` (`owner: "qc"`).
 * Zero R2 uploads; all MEMFS temp files are scoped & cleaned in `finally`.
 */
export async function runOptInVideoQc(
  params: RunOptInVideoQcParams
): Promise<VideoQcReport> {
  const {
    source,
    checks: opts,
    deliveryMode = null,
    intentionalFreezeWindows,
  } = params;

  const runVisual = opts?.visual !== false;
  const runAudio = opts?.audio !== false;
  const runDuplicateFrames = opts?.duplicateFrames === true;
  const runBlur = opts?.blur === true;
  const runFilmstrip = opts?.filmstrip !== false;

  const { fetchFile } = await import("@ffmpeg/util");

  const job = sharedFFmpegQueue.enqueue({
    owner: "qc",
    label: "Kiểm tra chất lượng video (P2.4 QC)",
    run: async (ctx) => {
      const inName = ctx.scopedPath("qc_in.mp4");
      ctx.trackTempFile(inName);
      await ctx.ffmpeg.writeFile(inName, await fetchFile(source));
      ctx.throwIfCancelled();

      // 1. QC09: Metadata probe (`-i` exits 1 after dumping stream info)
      const probeRes = await execCaptured(ctx, ["-i", inName]);
      const metadata = parseFFmpegProbeLogs(probeRes.logs);
      ctx.throwIfCancelled();

      // 2. QC01 + QC02 + QC03 + QC05: Combined visual pass
      let scdetCuts: ScdetCutEvent[] = [];
      let blackIntervals: BlackDetectInterval[] = [];
      let freezeIntervals: FreezeDetectInterval[] = [];
      let cropSummary: CropDetectSummary = {
        detectedCrop: null,
        w: null,
        h: null,
        x: null,
        y: null,
        hasLetterboxOrPillarbox: false,
      };

      if (runVisual) {
        const visualFilter =
          "scdet=t=12,blackdetect=d=0.1:pix_th=0.10,freezedetect=n=0.002:d=0.4,cropdetect=limit=24:round=2:reset=0";
        const visRes = await execCaptured(ctx, [
          "-i",
          inName,
          "-an",
          "-vf",
          visualFilter,
          "-f",
          "null",
          "-",
        ]);
        ctx.throwIfCancelled();

        if (visRes.code === 0) {
          scdetCuts = parseScdetLogs(visRes.logs);
          blackIntervals = parseBlackDetectLogs(visRes.logs);
          freezeIntervals = parseFreezeDetectLogs(
            visRes.logs,
            intentionalFreezeWindows
          );
          cropSummary = parseCropDetectLogs(
            visRes.logs,
            metadata.width,
            metadata.height
          );
        } else {
          // Fallback without `scdet` in case an older WASM build rejects it
          const fallbackFilter =
            "blackdetect=d=0.1:pix_th=0.10,freezedetect=n=0.002:d=0.4,cropdetect=limit=24:round=2:reset=0";
          const fbRes = await execCaptured(ctx, [
            "-i",
            inName,
            "-an",
            "-vf",
            fallbackFilter,
            "-f",
            "null",
            "-",
          ]);
          ctx.throwIfCancelled();
          blackIntervals = parseBlackDetectLogs(fbRes.logs);
          freezeIntervals = parseFreezeDetectLogs(
            fbRes.logs,
            intentionalFreezeWindows
          );
          cropSummary = parseCropDetectLogs(
            fbRes.logs,
            metadata.width,
            metadata.height
          );
        }
      }

      // 3. QC04: Blur detection (opt-in)
      let blurSummary: BlurDetectSummary = {
        meanBlur: null,
        maxBlur: null,
        sampleCount: 0,
      };
      if (runBlur) {
        const blurRes = await execCaptured(ctx, [
          "-i",
          inName,
          "-an",
          "-vf",
          "blurdetect,metadata=mode=print",
          "-f",
          "null",
          "-",
        ]);
        ctx.throwIfCancelled();
        blurSummary = parseBlurDetectLogs(blurRes.logs);
        if (blurSummary.sampleCount === 0) {
          const blurAlt = await execCaptured(ctx, [
            "-i",
            inName,
            "-an",
            "-vf",
            "blurdetect",
            "-f",
            "null",
            "-",
          ]);
          ctx.throwIfCancelled();
          blurSummary = parseBlurDetectLogs(blurAlt.logs);
        }
      }

      // 4. QC06: Duplicate frames (opt-in, report-only)
      let mpDecimateSummary: MpDecimateSummary = {
        keptFrames: 0,
        droppedFrames: 0,
        duplicateRatioPct: 0,
      };
      if (runDuplicateFrames) {
        const mpRes = await execCaptured(ctx, [
          "-v",
          "debug",
          "-i",
          inName,
          "-an",
          "-vf",
          "mpdecimate",
          "-f",
          "null",
          "-",
        ]);
        ctx.throwIfCancelled();
        mpDecimateSummary = parseMpDecimateLogs(mpRes.logs);
      }

      // 5. QC07: Audio volume & loudness
      let volumeSummary: VolumeDetectSummary = {
        meanVolumeDb: null,
        maxVolumeDb: null,
        integratedLufs: null,
        isClipping: false,
        isTooQuiet: false,
      };
      if (runAudio && metadata.hasAudio) {
        const volRes = await execCaptured(ctx, [
          "-i",
          inName,
          "-vn",
          "-af",
          "volumedetect,ebur128=metadata=0",
          "-f",
          "null",
          "-",
        ]);
        ctx.throwIfCancelled();
        if (volRes.code === 0) {
          volumeSummary = parseVolumeDetectLogs(volRes.logs);
        } else {
          const volOnly = await execCaptured(ctx, [
            "-i",
            inName,
            "-vn",
            "-af",
            "volumedetect",
            "-f",
            "null",
            "-",
          ]);
          ctx.throwIfCancelled();
          volumeSummary = parseVolumeDetectLogs(volOnly.logs);
        }
      }

      return {
        metadata,
        scdetCuts,
        blackIntervals,
        freezeIntervals,
        cropSummary,
        blurSummary,
        mpDecimateSummary,
        volumeSummary,
      };
    },
  });

  const ffmpegRes = await job.promise;

  // Browser-side zero-WASM-RAM checks (QC04 Laplacian fallback, QC08 AUD12, QC13 Filmstrip)
  let laplacianVariance: number | null = null;
  if (runBlur && ffmpegRes.blurSummary.sampleCount === 0) {
    laplacianVariance = await computeCanvasLaplacianFallback(source);
  }

  let silenceRan = false;
  let silenceIntervals: Array<{ startSec: number; endSec: number }> = [];
  if (
    runAudio &&
    ffmpegRes.metadata.hasAudio &&
    deliveryMode !== "visual_music_only"
  ) {
    const resolved = resolveBrowserMediaUrl(source);
    if (resolved) {
      try {
        silenceIntervals = await detectSilenceIntervalsFromMediaUrl(resolved.url);
        silenceRan = true;
      } finally {
        resolved.revoke();
      }
    }
  }

  const filmstripDataUrls = runFilmstrip
    ? await captureVideoFilmstrip(source, 5)
    : undefined;

  return buildVideoQcReport({
    metadata: ffmpegRes.metadata,
    deliveryMode,
    visualRan: runVisual,
    scdetCuts: ffmpegRes.scdetCuts,
    blackIntervals: ffmpegRes.blackIntervals,
    freezeIntervals: ffmpegRes.freezeIntervals,
    cropSummary: ffmpegRes.cropSummary,
    blurRan: runBlur,
    blurSummary: ffmpegRes.blurSummary,
    laplacianVariance,
    duplicateFramesRan: runDuplicateFrames,
    mpDecimateSummary: ffmpegRes.mpDecimateSummary,
    audioRan: runAudio,
    volumeSummary: ffmpegRes.volumeSummary,
    silenceRan,
    silenceIntervals,
    filmstripRan: runFilmstrip,
    filmstripDataUrls,
  });
}

/**
 * QC10 + QC11: Opt-in reference vs encoded video comparison using FFmpeg `ssim` & `psnr`.
 */
export async function runCompareSsimPsnr(
  params: RunCompareSsimPsnrParams
): Promise<{ ssim: SsimSummary; psnr: PsnrSummary }> {
  const { reference, encoded } = params;
  const { fetchFile } = await import("@ffmpeg/util");

  const job = sharedFFmpegQueue.enqueue({
    owner: "qc",
    label: "So sánh SSIM & PSNR (QC10/QC11)",
    run: async (ctx) => {
      const refName = ctx.scopedPath("qc_ref.mp4");
      const encName = ctx.scopedPath("qc_enc.mp4");
      ctx.trackTempFile(refName);
      ctx.trackTempFile(encName);

      await ctx.ffmpeg.writeFile(refName, await fetchFile(reference));
      ctx.throwIfCancelled();
      await ctx.ffmpeg.writeFile(encName, await fetchFile(encoded));
      ctx.throwIfCancelled();

      const combinedGraph =
        "[1:v][0:v]scale2ref[e][r];[e]split[e1][e2];[r]split[r1][r2];[e1][r1]ssim;[e2][r2]psnr";
      const combinedRes = await execCaptured(ctx, [
        "-i",
        refName,
        "-i",
        encName,
        "-an",
        "-lavfi",
        combinedGraph,
        "-f",
        "null",
        "-",
      ]);
      ctx.throwIfCancelled();

      if (combinedRes.code === 0) {
        return {
          ssim: parseSsimLogs(combinedRes.logs),
          psnr: parsePsnrLogs(combinedRes.logs),
        };
      }

      // Fallback to sequential ssim & psnr passes
      const ssimRes = await execCaptured(ctx, [
        "-i",
        encName,
        "-i",
        refName,
        "-an",
        "-lavfi",
        "[0:v][1:v]ssim",
        "-f",
        "null",
        "-",
      ]);
      ctx.throwIfCancelled();

      const psnrRes = await execCaptured(ctx, [
        "-i",
        encName,
        "-i",
        refName,
        "-an",
        "-lavfi",
        "[0:v][1:v]psnr",
        "-f",
        "null",
        "-",
      ]);
      ctx.throwIfCancelled();

      return {
        ssim: parseSsimLogs(ssimRes.logs),
        psnr: parsePsnrLogs(psnrRes.logs),
      };
    },
  });

  return job.promise;
}
