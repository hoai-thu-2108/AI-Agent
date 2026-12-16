"use client";

import type { LocalVideoDuplicateScanReport } from "@/types/agent";
import {
  detectDuplicateSegmentsFromSamples,
  type VisualFrameSample,
} from "./duplicate-footage-detector";

export interface LocalFileFingerprintInput {
  fileName: string;
  sizeBytes?: number | null;
  lastModified?: number | null;
  durationSec?: number | null;
}

/**
 * HK04: Pure race-safe controller for local duplicate scans across file switches,
 * output switches, cancellations, and out-of-order late completions.
 */
export interface LocalScanRaceGuard {
  /** Current active video/file session key */
  getSessionKey: () => string;
  /** Current active scan token */
  getActiveToken: () => number;
  /** Switch active file/output session and invalidate all prior in-flight scans */
  setSessionKey: (nextSessionKey: string) => number;
  /** Start a new scan for the current session and return its bound `{ token, sessionKey }` */
  beginScan: () => { token: number; sessionKey: string };
  /** Invalidate current scan (e.g. Cancel button) */
  invalidateActiveScan: () => number;
  /** True ONLY if this scan token AND session key are still the active ones */
  isCurrent: (token: number, sessionKey: string) => boolean;
}

export function createLocalScanRaceGuard(initialSessionKey = ""): LocalScanRaceGuard {
  let sessionKey = initialSessionKey;
  let activeToken = 0;

  return {
    getSessionKey: () => sessionKey,
    getActiveToken: () => activeToken,
    setSessionKey: (nextSessionKey: string) => {
      sessionKey = nextSessionKey;
      activeToken += 1;
      return activeToken;
    },
    beginScan: () => {
      activeToken += 1;
      return { token: activeToken, sessionKey };
    },
    invalidateActiveScan: () => {
      activeToken += 1;
      return activeToken;
    },
    isCurrent: (token: number, boundSessionKey: string) =>
      token === activeToken && boundSessionKey === sessionKey,
  };
}

/**
 * Deterministic local file fingerprint so multiple exports of the same brief
 * never collide in Tab 4.3 duplicate scan state.
 */
export function computeLocalFileFingerprint(input: LocalFileFingerprintInput): string {
  const name = (input.fileName || "local-video.mp4").trim();
  const size = typeof input.sizeBytes === "number" && input.sizeBytes >= 0 ? input.sizeBytes : 0;
  const mod = typeof input.lastModified === "number" && input.lastModified >= 0 ? input.lastModified : 0;
  const dur =
    typeof input.durationSec === "number" && Number.isFinite(input.durationSec)
      ? Math.round(input.durationSec * 100)
      : 0;
  return `local:${name}|${size}|${mod}|${dur}`;
}

function extractDescriptorsFromImageData(
  data: Uint8ClampedArray,
  width: number,
  height: number
): { meanLuma: number; fullDesc: number[]; centerDesc: number[] } {
  // 8x8 full-frame grid + 8x8 center-subject grid (x: 25%..75%, y: 15%..80%)
  const grid = 8;
  const fullDesc = new Array<number>(grid * grid).fill(0);
  const fullCounts = new Array<number>(grid * grid).fill(0);
  const centerDesc = new Array<number>(grid * grid).fill(0);
  const centerCounts = new Array<number>(grid * grid).fill(0);

  let totalLuma = 0;
  const totalPixels = Math.max(1, width * height);

  const cx0 = Math.floor(width * 0.25);
  const cx1 = Math.max(cx0 + 1, Math.floor(width * 0.75));
  const cy0 = Math.floor(height * 0.15);
  const cy1 = Math.max(cy0 + 1, Math.floor(height * 0.80));
  const cw = cx1 - cx0;
  const ch = cy1 - cy0;

  for (let y = 0; y < height; y++) {
    const fy = Math.min(grid - 1, Math.floor((y / height) * grid));
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const luma = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      totalLuma += luma;

      const fx = Math.min(grid - 1, Math.floor((x / width) * grid));
      const fCell = fy * grid + fx;
      fullDesc[fCell] += luma / 255;
      fullCounts[fCell] += 1;

      if (x >= cx0 && x < cx1 && y >= cy0 && y < cy1) {
        const cy = Math.min(grid - 1, Math.floor(((y - cy0) / ch) * grid));
        const cx = Math.min(grid - 1, Math.floor(((x - cx0) / cw) * grid));
        const cCell = cy * grid + cx;
        centerDesc[cCell] += luma / 255;
        centerCounts[cCell] += 1;
      }
    }
  }

  for (let i = 0; i < grid * grid; i++) {
    fullDesc[i] = fullCounts[i] > 0 ? fullDesc[i] / fullCounts[i] : 0;
    centerDesc[i] = centerCounts[i] > 0 ? centerDesc[i] / centerCounts[i] : 0;
  }

  return {
    meanLuma: totalLuma / totalPixels,
    fullDesc,
    centerDesc,
  };
}

function waitForEvent(
  target: EventTarget,
  eventName: string,
  signal?: AbortSignal,
  timeoutMs = 8000
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error(`Quá thời gian chờ sự kiện ${eventName} của video.`));
    }, timeoutMs);
    const onDone = () => {
      cleanup();
      resolve();
    };
    const onErr = () => {
      cleanup();
      reject(new Error("Không đọc được frame video (codec hoặc CORS bị chặn)."));
    };
    const onAbort = () => {
      cleanup();
      reject(new DOMException("Aborted", "AbortError"));
    };
    const cleanup = () => {
      window.clearTimeout(timer);
      target.removeEventListener(eventName, onDone);
      target.removeEventListener("error", onErr);
      signal?.removeEventListener("abort", onAbort);
    };
    target.addEventListener(eventName, onDone, { once: true });
    target.addEventListener("error", onErr, { once: true });
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * P2.3: Browser-local 0-token duplicate footage scanner for Tab 4.3 pre-edited videos.
 * - Never uploads the video to any server.
 * - Never mutates `finalMp4Url` or DB state.
 * - Releases objectUrl + canvas memory in `finally`.
 */
export async function scanLocalVideoForDuplicates(
  source:
    | File
    | {
        url: string;
        fileName: string;
        sizeBytes?: number | null;
        lastModified?: number | null;
      },
  opts?: {
    fps?: number;
    signal?: AbortSignal;
    onProgress?: (pct: number) => void;
  }
): Promise<LocalVideoDuplicateScanReport> {
  const fps = Math.max(2, Math.min(6, opts?.fps ?? 4));
  const isRemoteSource = "url" in source;
  const fileName = isRemoteSource ? source.fileName : source.name;
  const sizeBytes = isRemoteSource ? (source.sizeBytes ?? null) : source.size;
  const lastModified = isRemoteSource ? (source.lastModified ?? null) : source.lastModified;

  let objectUrl: string | null = null;
  let video: HTMLVideoElement | null = null;
  let canvas: HTMLCanvasElement | null = null;

  const baseMappingNotice =
    "Mốc thời gian tính theo file video đang xem tại máy (chưa có mapping về clip nguồn SC-01..06). File local không được upload lên server.";

  try {
    if (opts?.signal?.aborted) {
      return {
        fileFingerprint: computeLocalFileFingerprint({ fileName, sizeBytes, lastModified }),
        fileName,
        durationSec: 0,
        sampledFrames: 0,
        fps,
        status: "cancelled",
        mappedToSource: false,
        mappingNoticeVi: baseMappingNotice,
        duplicatePairs: [],
        ignoredFlashFrames: 0,
        ignoredFadeFrames: 0,
        errorMessage: "Đã hủy quét lặp footage.",
        scannedAt: new Date().toISOString(),
      };
    }

    objectUrl = isRemoteSource ? null : URL.createObjectURL(source);
    const videoSrc = isRemoteSource ? source.url : (objectUrl ?? "");

    video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    if (isRemoteSource && !videoSrc.startsWith("blob:")) {
      video.crossOrigin = "anonymous";
    }
    video.src = videoSrc;
    video.load();

    await waitForEvent(video, "loadeddata", opts?.signal, 12000);

    const durationSec = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
    const fingerprint = computeLocalFileFingerprint({
      fileName,
      sizeBytes,
      lastModified,
      durationSec,
    });

    if (durationSec < 2.2) {
      return {
        fileFingerprint: fingerprint,
        fileName,
        durationSec: Number(durationSec.toFixed(2)),
        sampledFrames: 0,
        fps,
        status: "complete",
        mappedToSource: false,
        mappingNoticeVi: baseMappingNotice,
        duplicatePairs: [],
        ignoredFlashFrames: 0,
        ignoredFadeFrames: 0,
        scannedAt: new Date().toISOString(),
      };
    }

    canvas = document.createElement("canvas");
    const sampleW = 32;
    const sampleH = 56;
    canvas.width = sampleW;
    canvas.height = sampleH;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) {
      throw new Error("Trình duyệt không khởi tạo được Canvas 2D để quét frame.");
    }

    // Cap scan at 90s to keep browser responsive while keeping full 4 fps on normal TikTok videos
    const maxScanSec = Math.min(durationSec, 90);
    const totalSteps = Math.max(1, Math.floor(maxScanSec * fps));
    const samples: VisualFrameSample[] = [];
    let prevCenter: number[] | null = null;

    for (let step = 0; step < totalSteps; step++) {
      if (opts?.signal?.aborted) {
        return {
          fileFingerprint: fingerprint,
          fileName,
          durationSec: Number(durationSec.toFixed(2)),
          sampledFrames: samples.length,
          fps,
          status: "cancelled",
          mappedToSource: false,
          mappingNoticeVi: baseMappingNotice,
          duplicatePairs: [],
          ignoredFlashFrames: 0,
          ignoredFadeFrames: 0,
          errorMessage: "Đã hủy quét lặp footage.",
          scannedAt: new Date().toISOString(),
        };
      }

      const t = Math.min(durationSec - 0.04, step / fps);
      if (Math.abs(video.currentTime - t) > 0.01) {
        video.currentTime = t;
        await waitForEvent(video, "seeked", opts?.signal, 6000);
      }

      ctx.drawImage(video, 0, 0, sampleW, sampleH);
      let imgData: ImageData;
      try {
        imgData = ctx.getImageData(0, 0, sampleW, sampleH);
      } catch {
        throw new Error(
          "Không thể đọc pixel của video (lỗi CORS từ nguồn từ xa). Hãy chọn file MP4 trực tiếp từ máy tính."
        );
      }

      const { meanLuma, fullDesc, centerDesc } = extractDescriptorsFromImageData(
        imgData.data,
        sampleW,
        sampleH
      );

      let motionEnergy = 0;
      if (prevCenter) {
        let diff = 0;
        for (let k = 0; k < centerDesc.length; k++) {
          diff += Math.abs(centerDesc[k] - prevCenter[k]);
        }
        motionEnergy = centerDesc.length > 0 ? diff / centerDesc.length : 0;
      }
      prevCenter = centerDesc;

      samples.push({
        timeSec: Number(t.toFixed(3)),
        meanLuma,
        fullDesc,
        centerDesc,
        motionEnergy,
      });

      if (opts?.onProgress) {
        opts.onProgress(Math.min(99, Math.round(((step + 1) / totalSteps) * 100)));
      }
    }

    const result = detectDuplicateSegmentsFromSamples(samples, { fps });
    opts?.onProgress?.(100);

    return {
      fileFingerprint: fingerprint,
      fileName,
      durationSec: Number(durationSec.toFixed(2)),
      sampledFrames: samples.length,
      fps,
      status: "complete",
      mappedToSource: false,
      mappingNoticeVi: baseMappingNotice,
      duplicatePairs: result.duplicatePairs,
      ignoredFlashFrames: result.ignoredFlashFrames,
      ignoredFadeFrames: result.ignoredFadeFrames,
      scannedAt: new Date().toISOString(),
    };
  } catch (err) {
    const aborted =
      opts?.signal?.aborted ||
      (err instanceof DOMException && err.name === "AbortError");
    return {
      fileFingerprint: computeLocalFileFingerprint({ fileName, sizeBytes, lastModified }),
      fileName,
      durationSec: 0,
      sampledFrames: 0,
      fps,
      status: aborted ? "cancelled" : "error",
      mappedToSource: false,
      mappingNoticeVi: baseMappingNotice,
      duplicatePairs: [],
      ignoredFlashFrames: 0,
      ignoredFadeFrames: 0,
      errorMessage: aborted
        ? "Đã hủy quét lặp footage."
        : err instanceof Error
        ? err.message
        : "Lỗi không xác định khi quét video local.",
      scannedAt: new Date().toISOString(),
    };
  } finally {
    if (video) {
      video.pause();
      video.removeAttribute("src");
      video.load();
    }
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}
