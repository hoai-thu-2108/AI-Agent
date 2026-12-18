import {
  renderStaticBadgeLayerPng,
  renderVietnameseOverlayPng,
  type OverlayFontFamilyId,
} from "./canvas-overlays";
import {
  BRAND_LOGO_URL,
  resolveBrandLogoPlacement,
  type ActiveRenderJobHandle,
} from "./ffmpeg-pipeline";
import {
  FFmpegJobCancelledError,
  sharedFFmpegQueue,
  type FFmpegJobContext,
  type RenderStageProgress,
} from "./ffmpeg-queue";
import type {
  AutoEditTextPosition,
  AutoEditTextPreset,
} from "@/lib/ai/skills/auto-edit-pacing.skill";

export interface PreEditedTextSegmentInput {
  id: string;
  startSec: number;
  endSec: number;
  text: string;
  position: AutoEditTextPosition;
  lookBadge: string;
  enabled: boolean;
}

export interface PreEditedTextRenderParams {
  videoFile: File | Blob;
  segments: PreEditedTextSegmentInput[];
  textPreset: AutoEditTextPreset;
  fontFamily?: OverlayFontFamilyId;
  resolution: "720p" | "1080p";
  enableWatermark: boolean;
  watermarkText: string;
  enableBrandLogo: boolean;
  enableLookBadge: boolean;
  safeAreaEnabled?: boolean;
  enableKeywordHighlight?: boolean;
  highlightColor?: string;
  highlightKeywords?: string[];
  onProgress?: (progress: RenderStageProgress) => void;
}

async function compositePngLayersOnCanvas(
  width: number,
  height: number,
  pngList: Uint8Array[]
): Promise<Uint8Array> {
  if (pngList.length === 1) return pngList[0];

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D không khả dụng.");
  ctx.clearRect(0, 0, width, height);

  for (const bytes of pngList) {
    const ab = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength
    ) as ArrayBuffer;
    const blob = new Blob([ab], { type: "image/png" });
    const bmp = await createImageBitmap(blob);
    try {
      ctx.drawImage(bmp, 0, 0, width, height);
    } finally {
      bmp.close();
    }
  }

  return new Promise<Uint8Array>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error("Không thể tạo ảnh PNG overlay."));
        return;
      }
      blob
        .arrayBuffer()
        .then((buf) => resolve(new Uint8Array(buf)))
        .catch(reject);
    }, "image/png");
  });
}

async function fetchBrandLogoBytes(): Promise<Uint8Array> {
  const res = await fetch(BRAND_LOGO_URL, { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Không tải được logo thương hiệu Xu (HTTP ${res.status}).`);
  }
  return new Uint8Array(await res.arrayBuffer());
}

/**
 * Single-video FFmpeg.wasm renderer for pre-edited 9:16 MP4s.
 * Burns per-segment Vietnamese text overlays, optional OOTD LOOK badges,
 * continuous bottom-left Cart-Pointer Watermark, and continuous bottom-right Xu Brand Logo
 * while copying the original audio track losslessly (`-c:a copy`).
 */
export function startPreEditedTextOverlayJob(
  params: PreEditedTextRenderParams
): ActiveRenderJobHandle {
  const enqueued = sharedFFmpegQueue.enqueue<Blob>({
    owner: "agent_06b",
    label: "Pre-Edited Video Text & Logo Overlay",
    run: async (ctx: FFmpegJobContext) => {
      const { ffmpeg } = ctx;
      const targetW = params.resolution === "1080p" ? 1080 : 720;
      const targetH = params.resolution === "1080p" ? 1920 : 1280;
      const safeAreaEnabled = params.safeAreaEnabled ?? true;
      const enableKeywordHighlight = params.enableKeywordHighlight ?? true;

      const tempFiles: string[] = [];
      const safeUnlink = async (name: string) => {
        try {
          await ffmpeg.deleteFile(name);
        } catch {
          // ignore
        }
      };

      const activeSegments = params.segments
        .filter((s) => s.enabled && s.endSec > s.startSec)
        .filter(
          (s) =>
            Boolean(s.text.trim()) ||
            (params.enableLookBadge && Boolean(s.lookBadge.trim()))
        );

      const totalSteps = activeSegments.length + 3;
      const report = (
        message: string,
        stepIndex: number,
        stage: string,
        overallOverride?: number,
        stageProgressOverride?: number
      ) => {
        const defaultPrepProgress = Math.min(
          0.2,
          (stepIndex / Math.max(1, activeSegments.length + 1)) * 0.2
        );
        const overall =
          typeof overallOverride === "number"
            ? Math.max(0, Math.min(0.99, overallOverride))
            : defaultPrepProgress;
        params.onProgress?.({
          jobId: ctx.jobId,
          stage,
          stageIndex: stepIndex,
          totalStages: totalSteps,
          stageProgress: stageProgressOverride ?? 0.5,
          overallProgress: overall,
          message,
          isEstimate: true,
        });
      };

      try {
        ctx.throwIfCancelled();
        report("Đang nạp video MP4 vào bộ dựng...", 0, "Nạp video");

        const srcName = ctx.scopedPath("preedit_src.mp4");
        const outName = ctx.scopedPath("preedit_out.mp4");
        ctx.trackTempFile(srcName);
        ctx.trackTempFile(outName);
        tempFiles.push(srcName, outName);

        const videoBytes = new Uint8Array(await params.videoFile.arrayBuffer());
        await ffmpeg.writeFile(srcName, videoBytes);

        // Build per-segment combined PNG overlays (Text + optional Look Badge)
        const segmentOverlays: Array<{
          fileName: string;
          startSec: number;
          endSec: number;
        }> = [];

        for (let i = 0; i < activeSegments.length; i++) {
          ctx.throwIfCancelled();
          const seg = activeSegments[i];
          report(
            `Đang vẽ chữ phân cảnh ${i + 1}/${activeSegments.length}...`,
            i + 1,
            "Vẽ lớp chữ"
          );

          const layers: Uint8Array[] = [];

          if (seg.text.trim()) {
            const textPng = await renderVietnameseOverlayPng({
              text: seg.text.trim(),
              width: targetW,
              height: targetH,
              preset: params.textPreset,
              fontFamily: params.fontFamily ?? "auto",
              position: seg.position,
              compactCaption: false,
              safeArea: { enabled: safeAreaEnabled },
              hasWatermark: params.enableWatermark,
              highlight: enableKeywordHighlight
                ? {
                    enabled: true,
                    keywords: params.highlightKeywords ?? [],
                    color: params.highlightColor || "#fde047",
                  }
                : null,
            });
            layers.push(textPng);
          }

          if (params.enableLookBadge && seg.lookBadge.trim()) {
            const badgePng = await renderStaticBadgeLayerPng({
              width: targetW,
              height: targetH,
              watermarkText: null,
              lookBadgeText: seg.lookBadge.trim(),
            });
            if (badgePng) layers.push(badgePng);
          }

          if (layers.length > 0) {
            const combined = await compositePngLayersOnCanvas(
              targetW,
              targetH,
              layers
            );
            const fileName = ctx.scopedPath(`preedit_seg_${i}.png`);
            await ffmpeg.writeFile(fileName, combined);
            ctx.trackTempFile(fileName);
            tempFiles.push(fileName);
            segmentOverlays.push({
              fileName,
              startSec: Math.max(0, Number(seg.startSec.toFixed(2))),
              endSec: Math.max(
                Number(seg.startSec.toFixed(2)) + 0.1,
                Number(seg.endSec.toFixed(2))
              ),
            });
          }
        }

        // Static bottom-left Watermark Giỏ hàng ↓
        let watermarkFileName: string | null = null;
        if (params.enableWatermark && params.watermarkText.trim()) {
          const wmPng = await renderStaticBadgeLayerPng({
            width: targetW,
            height: targetH,
            watermarkText: params.watermarkText.trim(),
            lookBadgeText: null,
          });
          if (wmPng) {
            watermarkFileName = ctx.scopedPath("preedit_wm.png");
            await ffmpeg.writeFile(watermarkFileName, wmPng);
            ctx.trackTempFile(watermarkFileName);
            tempFiles.push(watermarkFileName);
          }
        }

        // Static bottom-right Xu Brand Logo (exact same placement as Agent 06B)
        let brandLogoFileName: string | null = null;
        if (params.enableBrandLogo) {
          const logoBytes = await fetchBrandLogoBytes();
          brandLogoFileName = ctx.scopedPath("preedit_xu_logo.png");
          await ffmpeg.writeFile(brandLogoFileName, logoBytes);
          ctx.trackTempFile(brandLogoFileName);
          tempFiles.push(brandLogoFileName);
        }

        ctx.throwIfCancelled();
        report(
          `Đang đóng gói MP4 ${params.resolution} (giữ nguyên âm thanh gốc)...`,
          activeSegments.length + 1,
          "Xuất MP4",
          0.2,
          0
        );

        const inputArgs: string[] = ["-i", srcName];
        const filterChains: string[] = [
          `[0:v]scale=${targetW}:${targetH}:force_original_aspect_ratio=increase,crop=${targetW}:${targetH},setsar=1,format=rgba[v0]`,
        ];

        let currentLabel = "[v0]";
        let nextInputIdx = 1;

        for (let i = 0; i < segmentOverlays.length; i++) {
          const ov = segmentOverlays[i];
          const isLast = i === segmentOverlays.length - 1;
          const enableExpr = isLast
            ? `gte(t,${ov.startSec.toFixed(2)})*lte(t,${(ov.endSec + 0.15).toFixed(2)})`
            : `gte(t,${ov.startSec.toFixed(2)})*lt(t,${ov.endSec.toFixed(2)})`;
          inputArgs.push("-i", ov.fileName);
          const outLabel = `[vseg_${i}]`;
          filterChains.push(
            `${currentLabel}[${nextInputIdx}:v]overlay=0:0:format=auto:enable='${enableExpr}'${outLabel}`
          );
          currentLabel = outLabel;
          nextInputIdx++;
        }

        if (watermarkFileName) {
          inputArgs.push("-i", watermarkFileName);
          filterChains.push(
            `${currentLabel}[${nextInputIdx}:v]overlay=0:0:format=auto[vwm]`
          );
          currentLabel = "[vwm]";
          nextInputIdx++;
        }

        if (brandLogoFileName) {
          const placement = resolveBrandLogoPlacement(targetW, targetH);
          inputArgs.push("-i", brandLogoFileName);
          filterChains.push(
            `[${nextInputIdx}:v]scale=${placement.size}:${placement.size}:flags=lanczos[xu_lg]`
          );
          filterChains.push(
            `${currentLabel}[xu_lg]overlay=${placement.x}:${placement.y}:format=auto[vlogo]`
          );
          currentLabel = "[vlogo]";
          nextInputIdx++;
        }

        filterChains.push(`${currentLabel}format=yuv420p[vout]`);
        const filterComplex = filterChains.join(";");

        const baseVideoEncodeArgs = [
          "-filter_complex",
          filterComplex,
          "-map",
          "[vout]",
          "-c:v",
          "libx264",
          "-preset",
          "ultrafast",
          "-crf",
          params.resolution === "1080p" ? "20" : "21",
          "-movflags",
          "+faststart",
        ];

        // Stream live FFmpeg encode progress smoothly from 20% -> 95%
        ctx.setProgressHandler((e) => {
          const rawP = Number.isFinite(e.progress) ? e.progress : 0;
          const clamped = Math.max(0, Math.min(1, rawP));
          const overall = 0.2 + clamped * 0.75;
          report(
            `Đang encode MP4 ${params.resolution} (${Math.round(clamped * 100)}%)...`,
            activeSegments.length + 1,
            "Xuất MP4",
            overall,
            clamped
          );
        });

        // First attempt: copy original audio track losslessly (`-map 0:a? -c:a copy`)
        let exitCode = await ffmpeg.exec([
          ...inputArgs,
          ...baseVideoEncodeArgs,
          "-map",
          "0:a?",
          "-c:a",
          "copy",
          outName,
        ]);

        // Fallback if source audio codec isn't MP4-copyable: re-encode audio to AAC
        if (exitCode !== 0) {
          ctx.throwIfCancelled();
          await safeUnlink(outName);
          exitCode = await ffmpeg.exec([
            ...inputArgs,
            ...baseVideoEncodeArgs,
            "-map",
            "0:a?",
            "-c:a",
            "aac",
            "-b:a",
            "128k",
            outName,
          ]);
        }

        ctx.setProgressHandler(null);

        if (exitCode !== 0) {
          throw new Error(
            `FFmpeg xuất video thất bại (mã lỗi ${exitCode}). Thử chọn độ phân giải 720p hoặc kiểm tra lại file MP4 gốc.`
          );
        }

        ctx.throwIfCancelled();
        report(
          "Đang hoàn tất file MP4...",
          activeSegments.length + 2,
          "Hoàn tất",
          0.96,
          0.8
        );

        const outData = await ffmpeg.readFile(outName);
        if (!(outData instanceof Uint8Array) || outData.byteLength === 0) {
          throw new Error("Không đọc được file MP4 sau khi xuất.");
        }

        const outBuffer = outData.buffer.slice(
          outData.byteOffset,
          outData.byteOffset + outData.byteLength
        ) as ArrayBuffer;

        params.onProgress?.({
          jobId: ctx.jobId,
          stage: "Hoàn tất",
          stageIndex: totalSteps,
          totalStages: totalSteps,
          stageProgress: 1,
          overallProgress: 1,
          message: "Đã xuất video MP4 có chữ & logo thành công!",
          isEstimate: true,
        });

        return new Blob([outBuffer], { type: "video/mp4" });
      } catch (err) {
        if (err instanceof FFmpegJobCancelledError) throw err;
        throw err instanceof Error
          ? err
          : new Error("Lỗi không xác định khi xuất video.");
      } finally {
        ctx.setProgressHandler(null);
        for (const f of tempFiles) {
          await safeUnlink(f);
        }
      }
    },
  });

  return {
    jobId: enqueued.jobId,
    promise: enqueued.promise,
    cancel: enqueued.cancel,
  };
}
