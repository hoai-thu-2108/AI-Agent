import { sharedFFmpegQueue } from "./ffmpeg-queue";
import { detectHdrMetadataFromLogs, type HdrProbeInfo } from "./color-match-hdr";

export interface ProbedMediaMetadata {
  durationSec: number | null;
  width: number | null;
  height: number | null;
  fps: number | null;
  videoCodec: string | null;
  audioCodec: string | null;
  audioSampleRate: number | null;
  audioChannels: string | null;
  hasAudio: boolean;
  rotationDeg: number;
  isHdr: boolean;
  hdrInfo?: HdrProbeInfo;
}

/**
 * Pure parser for `ffmpeg -i <file>` stderr output (QC09 — works without ffprobe in WASM!).
 */
export function parseFFmpegProbeLogs(logs: string[]): ProbedMediaMetadata {
  const text = logs.join("\n");

  let durationSec: number | null = null;
  const durMatch = text.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (durMatch) {
    durationSec = Number(
      (
        Number(durMatch[1]) * 3600 +
        Number(durMatch[2]) * 60 +
        Number(durMatch[3])
      ).toFixed(2)
    );
  }

  let width: number | null = null;
  let height: number | null = null;
  let fps: number | null = null;
  let videoCodec: string | null = null;
  let isHdr = false;

  const videoLine = logs.find((l) => /Stream #\d+:\d+.*Video:/i.test(l));
  if (videoLine) {
    const codecM = videoLine.match(/Video:\s*([a-zA-Z0-9_]+)/i);
    if (codecM) videoCodec = codecM[1];
    const dimM = videoLine.match(/,\s*(\d{2,5})x(\d{2,5})(?:[\s,[]|$)/);
    if (dimM) {
      width = Number(dimM[1]);
      height = Number(dimM[2]);
    }
    const fpsM = videoLine.match(/(\d+(?:\.\d+)?)\s*fps/i);
    if (fpsM) fps = Number(fpsM[1]);
    if (/smpte2084|arib-std-b67|bt2020/i.test(videoLine)) {
      isHdr = true;
    }
  }

  let audioCodec: string | null = null;
  let audioSampleRate: number | null = null;
  let audioChannels: string | null = null;
  const audioLine = logs.find((l) => /Stream #\d+:\d+.*Audio:/i.test(l));
  if (audioLine) {
    const acM = audioLine.match(/Audio:\s*([a-zA-Z0-9_]+)/i);
    if (acM) audioCodec = acM[1];
    const srM = audioLine.match(/(\d+)\s*Hz/i);
    if (srM) audioSampleRate = Number(srM[1]);
    const chM = audioLine.match(/Hz,\s*([^,]+)/i);
    if (chM) audioChannels = chM[1].trim();
  }

  let rotationDeg = 0;
  const rotM = text.match(/rotation of\s*(-?\d+(?:\.\d+)?)\s*degrees|rotate\s*:\s*(-?\d+)/i);
  if (rotM) {
    rotationDeg = Math.round(Number(rotM[1] ?? rotM[2] ?? 0));
  }

  const hdrInfo = detectHdrMetadataFromLogs(logs);
  if (hdrInfo.isHdr) {
    isHdr = true;
  }

  return {
    durationSec,
    width,
    height,
    fps,
    videoCodec,
    audioCodec,
    audioSampleRate,
    audioChannels,
    hasAudio: Boolean(audioLine),
    rotationDeg,
    isHdr,
    hdrInfo,
  };
}

/**
 * Inspects a media URL or Blob/File via the shared FFmpeg queue (QC09).
 * Uses `ffmpeg -i <file>` log capture (0 extra dependencies, 0 ffprobe required).
 */
export async function probeMediaViaFFmpeg(
  source: string | Blob | File
): Promise<ProbedMediaMetadata> {
  const { fetchFile } = await import("@ffmpeg/util");
  const job = sharedFFmpegQueue.enqueue({
    owner: "qc",
    label: "Kiểm tra metadata media (QC09)",
    run: async (ctx) => {
      const logs: string[] = [];
      ctx.setLogHandler((e) => logs.push(e.message));
      const inName = ctx.scopedPath("probe_in.mp4");
      ctx.trackTempFile(inName);
      await ctx.ffmpeg.writeFile(inName, await fetchFile(source));
      ctx.throwIfCancelled();
      // `-i` without output exits with code 1 after printing full stream metadata to stderr
      await ctx.ffmpeg.exec(["-i", inName]).catch(() => 1);
      return parseFFmpegProbeLogs(logs);
    },
  });
  return job.promise;
}

