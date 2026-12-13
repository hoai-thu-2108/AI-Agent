/**
 * Client-side video scene-cut detector and frame thumbnail extractor.
 * Samples an already-edited MP4 in an offscreen <video> + tiny 64x112 <canvas>
 * to detect visual cuts accurately (~0.25s resolution) without uploading the full MP4.
 */

export type SceneCutSensitivity = "low" | "medium" | "high";

export interface DetectedVideoSegment {
  index: number;
  startSec: number;
  endSec: number;
  durationSec: number;
  midpointSec: number;
  thumbnailDataUrl: string;
}

export interface VideoSceneAnalysisResult {
  durationSec: number;
  width: number;
  height: number;
  segments: DetectedVideoSegment[];
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function seekVideoTo(video: HTMLVideoElement, timeSec: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const safeTarget = Math.max(0, Math.min(Math.max(0, video.duration - 0.04), timeSec));
    if (Math.abs(video.currentTime - safeTarget) < 0.015 && video.readyState >= 2) {
      resolve();
      return;
    }
    let settled = false;
    const cleanup = () => {
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("error", onError);
      clearTimeout(timer);
    };
    const onSeeked = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };
    const onError = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error("Không thể tua khung hình video để phân tích."));
    };
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    }, 2500);

    video.addEventListener("seeked", onSeeked, { once: true });
    video.addEventListener("error", onError, { once: true });
    try {
      video.currentTime = safeTarget;
    } catch (err) {
      cleanup();
      reject(err instanceof Error ? err : new Error("Lỗi seek video."));
    }
  });
}

function loadVideoElement(objectUrl: string): Promise<HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.crossOrigin = "anonymous";

    const cleanup = () => {
      video.removeEventListener("loadeddata", onLoaded);
      video.removeEventListener("error", onError);
      clearTimeout(timer);
    };
    const onLoaded = () => {
      cleanup();
      resolve(video);
    };
    const onError = () => {
      cleanup();
      reject(new Error("Trình duyệt không đọc được file video này (hãy dùng MP4 H.264)."));
    };
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error("Quá thời gian đọc metadata video."));
    }, 15000);

    video.addEventListener("loadeddata", onLoaded, { once: true });
    video.addEventListener("error", onError, { once: true });
    video.src = objectUrl;
    video.load();
  });
}

/**
 * Computes a combined pixel-L1 + coarse color-histogram distance (0..1)
 * between two RGBA frames so camera pan/motion scores low while hard cuts score high.
 */
function computeFrameDistance(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;

  let l1Sum = 0;
  const pixelCount = len / 4;
  // 8-bin luminance histogram + 8-bin hue/channel coarse bins
  const histA = new Float32Array(24);
  const histB = new Float32Array(24);

  for (let i = 0; i < len; i += 4) {
    const rA = a[i];
    const gA = a[i + 1];
    const bA = a[i + 2];
    const rB = b[i];
    const gB = b[i + 1];
    const bB = b[i + 2];

    l1Sum += Math.abs(rA - rB) + Math.abs(gA - gB) + Math.abs(bA - bB);

    histA[rA >> 5] += 1;
    histA[8 + (gA >> 5)] += 1;
    histA[16 + (bA >> 5)] += 1;

    histB[rB >> 5] += 1;
    histB[8 + (gB >> 5)] += 1;
    histB[16 + (bB >> 5)] += 1;
  }

  const l1Norm = l1Sum / (pixelCount * 3 * 255);
  let histDiff = 0;
  for (let k = 0; k < 24; k++) {
    histDiff += Math.abs(histA[k] - histB[k]);
  }
  const histNorm = histDiff / (pixelCount * 3 * 2);

  return l1Norm * 0.55 + histNorm * 0.45;
}

function captureThumbnailDataUrl(
  video: HTMLVideoElement,
  thumbCanvas: HTMLCanvasElement,
  thumbCtx: CanvasRenderingContext2D
): string {
  const srcW = Math.max(1, video.videoWidth || 720);
  const srcH = Math.max(1, video.videoHeight || 1280);
  const targetW = 288;
  const targetH = Math.max(162, Math.round((targetW * srcH) / srcW));
  if (thumbCanvas.width !== targetW || thumbCanvas.height !== targetH) {
    thumbCanvas.width = targetW;
    thumbCanvas.height = targetH;
  }
  thumbCtx.drawImage(video, 0, 0, targetW, targetH);
  return thumbCanvas.toDataURL("image/jpeg", 0.72);
}

/**
 * Extracts a single lightweight JPEG thumbnail from a local video File/Blob at `timeSec`.
 */
export async function extractVideoThumbnailAtTime(
  videoFile: File | Blob,
  timeSec: number
): Promise<string> {
  const objectUrl = URL.createObjectURL(videoFile);
  try {
    const video = await loadVideoElement(objectUrl);
    await seekVideoTo(video, timeSec);
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D không khả dụng.");
    return captureThumbnailDataUrl(video, canvas, ctx);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Analyzes a pre-edited MP4 locally in the browser to detect scene cut timestamps
 * and extract 1 representative JPEG thumbnail per segment for Gemini Vision.
 */
export async function detectVideoSceneCuts(params: {
  videoFile: File | Blob;
  sensitivity?: SceneCutSensitivity;
  minSegmentSec?: number;
  maxSegments?: number;
  onProgress?: (pct: number, message: string) => void;
}): Promise<VideoSceneAnalysisResult> {
  const sensitivity = params.sensitivity ?? "medium";
  const minSegmentSec = params.minSegmentSec ?? 1.25;
  const maxSegments = Math.max(2, Math.min(12, params.maxSegments ?? 10));

  const objectUrl = URL.createObjectURL(params.videoFile);
  try {
    params.onProgress?.(5, "Đang đọc thông tin video...");
    const video = await loadVideoElement(objectUrl);
    const durationSec = round2(Math.max(0.5, video.duration || 0));
    const width = video.videoWidth || 1080;
    const height = video.videoHeight || 1920;

    // Adaptive sampling step: ~0.25s for <= 25s, capped at ~115 samples
    const stepSec = Math.max(0.22, Math.min(0.55, durationSec / 100));
    const sampleTimes: number[] = [];
    for (let t = 0.08; t < durationSec - 0.1; t += stepSec) {
      sampleTimes.push(round2(t));
    }
    if (sampleTimes.length === 0) {
      sampleTimes.push(0);
    }

    const diffCanvas = document.createElement("canvas");
    diffCanvas.width = 64;
    diffCanvas.height = 112;
    const diffCtx = diffCanvas.getContext("2d", { willReadFrequently: true });
    if (!diffCtx) throw new Error("Canvas 2D không khả dụng.");

    const diffs: Array<{ timeSec: number; score: number }> = [];
    let prevData: Uint8ClampedArray | null = null;

    for (let i = 0; i < sampleTimes.length; i++) {
      const t = sampleTimes[i];
      await seekVideoTo(video, t);
      diffCtx.drawImage(video, 0, 0, diffCanvas.width, diffCanvas.height);
      const curr = diffCtx.getImageData(0, 0, diffCanvas.width, diffCanvas.height).data;
      if (prevData) {
        const score = computeFrameDistance(prevData, curr);
        diffs.push({ timeSec: t, score });
      }
      // Copy buffer so next getImageData doesn't alias
      prevData = new Uint8ClampedArray(curr);

      if (i % 6 === 0 || i === sampleTimes.length - 1) {
        const pct = 10 + Math.round(((i + 1) / sampleTimes.length) * 65);
        params.onProgress?.(pct, `Đang quét chuyển cảnh (${i + 1}/${sampleTimes.length})...`);
      }
    }

    // Adaptive threshold based on median + sensitivity
    const scores = diffs.map((d) => d.score).sort((a, b) => a - b);
    const median = scores.length > 0 ? scores[Math.floor(scores.length * 0.5)] : 0.08;
    const p85 = scores.length > 0 ? scores[Math.floor(scores.length * 0.85)] : 0.15;

    const baseThreshold =
      sensitivity === "high"
        ? Math.max(0.14, median * 2.1, p85 * 1.15)
        : sensitivity === "low"
          ? Math.max(0.24, median * 3.1, p85 * 1.55)
          : Math.max(0.18, median * 2.55, p85 * 1.32);

    // Pick local peaks above threshold
    const rawPeaks: Array<{ timeSec: number; score: number }> = [];
    for (let i = 0; i < diffs.length; i++) {
      const curr = diffs[i];
      if (curr.score < baseThreshold) continue;
      const prevScore = i > 0 ? diffs[i - 1].score : 0;
      const nextScore = i < diffs.length - 1 ? diffs[i + 1].score : 0;
      if (curr.score >= prevScore && curr.score >= nextScore) {
        rawPeaks.push(curr);
      }
    }

    // Greedy non-maximum suppression by score so strongest cuts win & respect minSegmentSec
    const sortedByScore = [...rawPeaks].sort((a, b) => b.score - a.score);
    const selectedCuts: number[] = [];
    for (const peak of sortedByScore) {
      if (selectedCuts.length >= maxSegments - 1) break;
      if (peak.timeSec < minSegmentSec || durationSec - peak.timeSec < minSegmentSec) {
        continue;
      }
      const tooClose = selectedCuts.some((c) => Math.abs(c - peak.timeSec) < minSegmentSec);
      if (!tooClose) {
        selectedCuts.push(round2(peak.timeSec));
      }
    }
    selectedCuts.sort((a, b) => a - b);

    // Fallback: if video is >= 8s and no cut was detected (e.g. smooth crossfade), split evenly
    if (selectedCuts.length === 0 && durationSec >= 8) {
      const fallbackCount = Math.min(4, Math.max(2, Math.round(durationSec / 4)));
      const segDur = durationSec / fallbackCount;
      for (let k = 1; k < fallbackCount; k++) {
        selectedCuts.push(round2(k * segDur));
      }
    }

    const boundaries = [0, ...selectedCuts, durationSec];
    const thumbCanvas = document.createElement("canvas");
    const thumbCtx = thumbCanvas.getContext("2d");
    if (!thumbCtx) throw new Error("Canvas 2D không khả dụng.");

    const segments: DetectedVideoSegment[] = [];
    for (let i = 0; i < boundaries.length - 1; i++) {
      const startSec = round2(boundaries[i]);
      const endSec = round2(boundaries[i + 1]);
      const segDur = round2(Math.max(0.3, endSec - startSec));
      // Pick 42% into segment to avoid transition blur at edges
      const midpointSec = round2(startSec + segDur * 0.42);
      await seekVideoTo(video, midpointSec);
      const thumbnailDataUrl = captureThumbnailDataUrl(video, thumbCanvas, thumbCtx);

      segments.push({
        index: i + 1,
        startSec,
        endSec,
        durationSec: segDur,
        midpointSec,
        thumbnailDataUrl,
      });
      const pct = 78 + Math.round(((i + 1) / (boundaries.length - 1)) * 20);
      params.onProgress?.(pct, `Đang trích ảnh phân cảnh ${i + 1}/${boundaries.length - 1}...`);
    }

    params.onProgress?.(100, `Đã nhận diện ${segments.length} phân cảnh.`);
    return {
      durationSec,
      width,
      height,
      segments,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

