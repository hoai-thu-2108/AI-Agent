import { extractAudioFromVideoFile } from "./ffmpeg-pipeline";
import { sharedFFmpegQueue } from "./ffmpeg-queue";

export interface ThumbnailExtractParams {
  source: string | Blob | File;
  atSec?: number;
  format?: "image/jpeg" | "image/png";
  quality?: number;
  overlayHookText?: string;
}

export interface ThumbnailExtractResult {
  blob: Blob;
  dataUrl: string;
  width: number;
  height: number;
}

export const GIF_EXPORT_LIMITS = {
  maxDurationSec: 5.0,
  maxWidthPx: 480,
  maxFps: 12,
} as const;

export interface GifExportParamsInput {
  startSec?: number;
  durationSec?: number;
  widthPx?: number;
  fps?: number;
}

export interface ClampedGifExportParams {
  startSec: number;
  durationSec: number;
  widthPx: number;
  fps: number;
}

export interface ExportShortGifParams extends GifExportParamsInput {
  source: string | Blob | File;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 3
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];

  const lines: string[] = [];
  let current = "";

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
      if (lines.length >= maxLines - 1) {
        current = words.slice(i).join(" ");
        break;
      }
    }
  }

  if (current) {
    let finalLine = current;
    if (ctx.measureText(finalLine).width > maxWidth) {
      while (
        finalLine.length > 1 &&
        ctx.measureText(`${finalLine}…`).width > maxWidth
      ) {
        finalLine = finalLine.slice(0, -1).trimEnd();
      }
      finalLine = `${finalLine}…`;
    }
    lines.push(finalLine);
  }

  return lines.slice(0, maxLines);
}

function drawThumbnailHookPill(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  hookText: string
): void {
  const cleanText = hookText.trim();
  if (!cleanText) return;

  const fontSize = Math.round(Math.max(18, Math.min(52, width * 0.05)));
  const lineHeight = Math.round(fontSize * 1.28);
  const padX = Math.round(fontSize * 0.9);
  const padY = Math.round(fontSize * 0.45);
  const maxContentWidth = Math.max(120, width * 0.82);

  ctx.save();
  ctx.font = `700 ${fontSize}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const lines = wrapTextLines(ctx, cleanText, maxContentWidth, 3);
  if (lines.length === 0) {
    ctx.restore();
    return;
  }

  const maxLineWidth = Math.max(...lines.map((line) => ctx.measureText(line).width));
  const pillWidth = Math.min(width * 0.92, Math.round(maxLineWidth + padX * 2));
  const pillHeight = Math.round(lines.length * lineHeight + padY * 2);
  const pillX = Math.round((width - pillWidth) / 2);
  const targetCenterY = Math.round(height * 0.82);
  const pillY = Math.min(
    Math.max(16, targetCenterY - Math.round(pillHeight / 2)),
    Math.max(16, height - pillHeight - 16)
  );
  const radius = Math.min(Math.round(fontSize * 0.7), Math.round(pillHeight / 2));

  ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
  ctx.shadowBlur = Math.round(fontSize * 0.6);
  ctx.shadowOffsetY = Math.round(fontSize * 0.16);
  ctx.fillStyle = "rgba(15, 23, 42, 0.84)";
  drawRoundedRectPath(ctx, pillX, pillY, pillWidth, pillHeight, radius);
  ctx.fill();

  ctx.shadowColor = "transparent";
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.lineWidth = Math.max(1.5, Math.round(fontSize * 0.06));
  ctx.strokeStyle = "rgba(255, 255, 255, 0.28)";
  ctx.stroke();

  ctx.fillStyle = "#ffffff";
  const firstLineCenterY = pillY + padY + lineHeight / 2;
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], width / 2, firstLineCenterY + i * lineHeight, pillWidth - padX);
  }

  ctx.restore();
}

/**
 * REN08 — Instant browser-native thumbnail extraction via `<video>` seek + Canvas 2D (0 WASM RAM).
 * Returns `null` when invoked outside a browser or if the video fails to load/draw.
 */
export async function extractThumbnailFromVideo(
  params: ThumbnailExtractParams
): Promise<ThumbnailExtractResult | null> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return null;
  }

  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";

  let objectUrl: string | null = null;
  const src =
    typeof params.source === "string"
      ? params.source
      : (objectUrl = URL.createObjectURL(params.source));

  if (
    typeof params.source === "string" &&
    !params.source.startsWith("blob:") &&
    !params.source.startsWith("data:")
  ) {
    video.crossOrigin = "anonymous";
  }

  const format = params.format ?? "image/jpeg";
  const quality =
    format === "image/jpeg"
      ? Math.min(1, Math.max(0.1, params.quality ?? 0.92))
      : undefined;

  try {
    const ready = await new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        video.onloadedmetadata = null;
        video.onloadeddata = null;
        video.onseeked = null;
        video.onerror = null;
        resolve(ok);
      };

      const timer = window.setTimeout(() => finish(false), 12_000);

      const triggerSeekOrReady = () => {
        const duration =
          Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
        const requested =
          typeof params.atSec === "number" && Number.isFinite(params.atSec)
            ? params.atSec
            : 0;
        const clamped = Math.min(Math.max(0, requested), duration);

        if (Math.abs(video.currentTime - clamped) < 0.001) {
          if (video.readyState >= 2) {
            finish(true);
          } else {
            video.onloadeddata = () => finish(true);
          }
          return;
        }

        video.onseeked = () => finish(true);
        video.currentTime = clamped;
      };

      video.onerror = () => finish(false);
      video.onloadedmetadata = triggerSeekOrReady;
      video.src = src;
    });

    if (!ready || video.videoWidth <= 0 || video.videoHeight <= 0) {
      return null;
    }

    const width = video.videoWidth;
    const height = video.videoHeight;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return null;
    }

    ctx.drawImage(video, 0, 0, width, height);
    if (params.overlayHookText?.trim()) {
      drawThumbnailHookPill(ctx, width, height, params.overlayHookText);
    }

    const dataUrl = canvas.toDataURL(format, quality);
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((result) => resolve(result), format, quality);
    });

    if (!blob) {
      return null;
    }

    return { blob, dataUrl, width, height };
  } catch {
    return null;
  } finally {
    video.src = "";
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

/**
 * REN09 — Clamp short GIF export parameters within safe browser WASM memory & file-size limits.
 */
export function clampGifExportParams(
  params: GifExportParamsInput = {}
): ClampedGifExportParams {
  const startSec =
    typeof params.startSec === "number" && Number.isFinite(params.startSec)
      ? Math.max(0, params.startSec)
      : 0;

  const rawDuration =
    typeof params.durationSec === "number" && Number.isFinite(params.durationSec)
      ? params.durationSec
      : 3.0;
  const durationSec = Math.min(
    GIF_EXPORT_LIMITS.maxDurationSec,
    Math.max(0.5, rawDuration)
  );

  const rawWidth =
    typeof params.widthPx === "number" && Number.isFinite(params.widthPx)
      ? params.widthPx
      : 360;
  const evenWidth = Math.round(rawWidth / 2) * 2;
  const widthPx = Math.min(
    GIF_EXPORT_LIMITS.maxWidthPx,
    Math.max(240, evenWidth)
  );

  const rawFps =
    typeof params.fps === "number" && Number.isFinite(params.fps) ? params.fps : 10;
  const fps = Math.min(
    GIF_EXPORT_LIMITS.maxFps,
    Math.max(6, Math.round(rawFps))
  );

  return { startSec, durationSec, widthPx, fps };
}

/**
 * REN09 — Pure filter builder for 2-pass Lanczos palettegen/paletteuse GIF encoding.
 */
export function buildGifPaletteFilterStrings(params: {
  widthPx: number;
  fps: number;
}): { paletteGenFilter: string; paletteUseFilter: string } {
  const { widthPx, fps } = params;
  return {
    paletteGenFilter: `fps=${fps},scale=${widthPx}:-1:flags=lanczos,palettegen=stats_mode=diff`,
    paletteUseFilter: `[0:v]fps=${fps},scale=${widthPx}:-1:flags=lanczos[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=3`,
  };
}

/**
 * REN09 — Export a short looping GIF (<=5s, <=480px, <=12fps) via sharedFFmpegQueue (owner: agent_06b).
 */
export function exportShortGifViaQueue(params: ExportShortGifParams): {
  promise: Promise<Blob>;
  cancel: () => void;
} {
  const { startSec, durationSec, widthPx, fps } = clampGifExportParams(params);
  const { paletteGenFilter, paletteUseFilter } = buildGifPaletteFilterStrings({
    widthPx,
    fps,
  });

  const job = sharedFFmpegQueue.enqueue<Blob>({
    owner: "agent_06b",
    label: `Xuất GIF ngắn (${durationSec.toFixed(1)}s · ${widthPx}px)`,
    run: async (ctx) => {
      const { fetchFile } = await import("@ffmpeg/util");
      const inName = ctx.scopedPath("gif_in.mp4");
      const paletteName = ctx.scopedPath("gif_palette.png");
      const outName = ctx.scopedPath("gif_out.gif");

      ctx.trackTempFile(inName);
      ctx.trackTempFile(paletteName);
      ctx.trackTempFile(outName);

      await ctx.ffmpeg.writeFile(inName, await fetchFile(params.source));
      ctx.throwIfCancelled();

      const genCode = await ctx.ffmpeg.exec([
        "-ss",
        String(startSec),
        "-t",
        String(durationSec),
        "-i",
        inName,
        "-vf",
        paletteGenFilter,
        "-y",
        paletteName,
      ]);
      ctx.throwIfCancelled();
      if (genCode !== 0) {
        throw new Error(`Tạo bảng màu GIF thất bại (mã FFmpeg ${genCode}).`);
      }

      const useCode = await ctx.ffmpeg.exec([
        "-ss",
        String(startSec),
        "-t",
        String(durationSec),
        "-i",
        inName,
        "-i",
        paletteName,
        "-filter_complex",
        paletteUseFilter,
        "-loop",
        "0",
        "-y",
        outName,
      ]);
      ctx.throwIfCancelled();
      if (useCode !== 0) {
        throw new Error(`Xuất GIF ngắn thất bại (mã FFmpeg ${useCode}).`);
      }

      const data = await ctx.ffmpeg.readFile(outName);
      const bytes =
        data instanceof Uint8Array
          ? new Uint8Array(data)
          : new TextEncoder().encode(String(data));
      return new Blob([bytes], { type: "image/gif" });
    },
  });

  return {
    promise: job.promise,
    cancel: () => {
      void job.cancel();
    },
  };
}

/**
 * REN10 — Extract clean MP3 audio from a video Blob or File via sharedFFmpegQueue (`extractAudioFromVideoFile`).
 */
export async function extractMp3FromVideoBlob(
  source: Blob | File,
  fileName?: string
): Promise<File> {
  if (source instanceof File && !fileName?.trim()) {
    return extractAudioFromVideoFile(source);
  }

  const rawName =
    fileName?.trim() || (source instanceof File ? source.name : "extracted-audio.mp4");
  const baseName = rawName.replace(/\.[^.]+$/, "") || "extracted-audio";
  const inputFile = new File([source], `${baseName}.mp4`, {
    type: source.type || "video/mp4",
  });
  return extractAudioFromVideoFile(inputFile);
}

/**
 * REN11 — Pure guard helper determining whether rendered video output should be muted.
 */
export function isMuteOutputEnabled(
  exportOptions?: { muteOutput?: boolean } | null
): boolean {
  return Boolean(exportOptions?.muteOutput);
}
