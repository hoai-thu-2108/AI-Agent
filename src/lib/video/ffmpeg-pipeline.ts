import type {
  AudioMasterConfig,
  AutoEditColorPreset,
  AutoEditTextTimingMode,
  AutoEditV2Config,
  DeliveryMode,
  SceneSpeakingMode,
} from "@/types/agent";
import type {
  AutoEditSpeedProfile,
  AutoEditTextPosition,
  AutoEditTextPreset,
  AutoEditTransitionMode,
} from "@/lib/ai/skills/auto-edit-pacing.skill";
import { detectLeadingSilenceSec } from "./audio-analyzer";
import {
  renderPipCardPng,
  renderSplitScreenLabelsPng,
  renderStaticBadgeLayerPng,
  renderVietnameseOverlayPng,
  renderWarmLightLeakPng,
  splitVietnameseCaptions,
} from "./canvas-overlays";
import {
  FFmpegJobCancelledError,
  sharedFFmpegQueue,
  type FFmpegJobContext,
  type RenderStageProgress,
} from "./ffmpeg-queue";
import { runRenderPreflight } from "./capability-manifest";
import {
  buildCameraZoomFilterExpr,
  buildKenBurnsFilterExpr,
} from "./effect-registry";
import { buildProjectTimelineMap } from "./timeline-mapper";

export { FFmpegJobCancelledError, type RenderStageProgress };

export async function probeVideoDurationSec(url: string): Promise<number> {
  return new Promise((resolve) => {
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.crossOrigin = "anonymous";
    const done = (val: number) => {
      video.src = "";
      resolve(Number.isFinite(val) && val > 0.5 ? val : 8);
    };
    video.onloadedmetadata = () => done(video.duration);
    video.onerror = () => done(8);
    video.src = url;
    setTimeout(() => done(8), 4000);
  });
}

function getColorFilterExpr(preset: AutoEditColorPreset): string {
  switch (preset) {
    case "clean_seoul":
      return "eq=brightness=0.03:contrast=1.04:saturation=1.03";
    case "warm_cafe":
      return "eq=brightness=0.01:contrast=1.03:saturation=1.04,colorbalance=rs=0.04:gs=0.01:bs=-0.04";
    case "crisp_fabric":
      return "unsharp=5:5:0.45:5:5:0.0,eq=contrast=1.03";
    default:
      return "";
  }
}

export interface PipelineSceneInput {
  sceneNumber: number;
  title: string;
  videoUrl: string;
  overlayText: string;
  voiceText?: string;
  speakingMode?: SceneSpeakingMode;
  trimStartSec: string;
  trimDurationSec: string;
  speed: number;
  speedProfile: AutoEditSpeedProfile;
}

export interface RenderAutoEditParams {
  scenes: PipelineSceneInput[];
  exportQuality: "720p" | "1080p";
  briefDeliveryMode?: DeliveryMode | null;
  transitionMode: AutoEditTransitionMode;
  textTimingMode: AutoEditTextTimingMode;
  enableTextFadeIn: boolean;
  textPreset: AutoEditTextPreset;
  textPosition: AutoEditTextPosition;
  enableWatermark: boolean;
  watermarkText: string;
  enableLookBadge: boolean;
  enableAutoCaption: boolean;
  colorPreset: AutoEditColorPreset;
  // Advanced layout options (Đợt 2)
  splitScreen?: {
    enabled: boolean;
    leftIdx: number;
    rightIdx: number;
    leftLabel: string;
    rightLabel: string;
  };
  pipCard?: {
    enabled: boolean;
    imageUrl?: string | null;
    badgeText?: string | null;
  };
  audioConfig: AudioMasterConfig;
  v2Config?: AutoEditV2Config;
  onProgress?: (msg: string) => void;
  onStageProgress?: (progress: RenderStageProgress) => void;
}

export interface ActiveRenderJobHandle {
  jobId: string;
  promise: Promise<Blob>;
  cancel: () => Promise<boolean>;
}

/**
 * Enqueues a full 0-token client-side Auto-Edit FFmpeg.wasm render job on the shared
 * singleton queue (Agent 06A + 06B), returning a cancellable handle with real progress.
 */
export function startAutoEditMp4Job(
  params: RenderAutoEditParams
): ActiveRenderJobHandle {
  return sharedFFmpegQueue.enqueue<Blob>({
    owner: "agent_06b",
    label: `Xuất MP4 9:16 (${params.exportQuality})`,
    run: (ctx) => executeAutoEditRender(params, ctx),
  });
}

/**
 * Backward-compatible wrapper awaiting the queued Auto-Edit MP4 render.
 */
export async function renderAutoEditMp4(
  params: RenderAutoEditParams
): Promise<Blob> {
  return startAutoEditMp4Job(params).promise;
}

async function executeAutoEditRender(
  params: RenderAutoEditParams,
  ctx: FFmpegJobContext
): Promise<Blob> {
  const { fetchFile } = await import("@ffmpeg/util");
  const ffmpeg = ctx.ffmpeg;
  const totalStages = params.scenes.length + 2; // N normalize stages + stitch/mix + finalize
  let currentStageIndex = 0;
  let currentStageLabel = "Khởi tạo";
  let currentMessage = "Đang khởi tạo lõi FFmpeg.wasm (singleton)...";

  const emitStageProgress = (stageProg: number, msg?: string) => {
    const clampedStage = Math.max(0, Math.min(1, Number.isFinite(stageProg) ? stageProg : 0));
    if (msg) currentMessage = msg;
    const overall = Math.max(
      0,
      Math.min(1, (currentStageIndex + clampedStage) / Math.max(1, totalStages))
    );
    params.onStageProgress?.({
      jobId: ctx.jobId,
      stage: currentStageLabel,
      stageIndex: currentStageIndex,
      totalStages,
      stageProgress: clampedStage,
      overallProgress: overall,
      message: currentMessage,
      isEstimate: true,
    });
  };

  const report = (msg: string, stageIdx?: number, stageLabel?: string) => {
    if (typeof stageIdx === "number") currentStageIndex = stageIdx;
    if (stageLabel) currentStageLabel = stageLabel;
    params.onProgress?.(msg);
    emitStageProgress(0, msg);
  };

  ctx.setProgressHandler((e) => {
    emitStageProgress(e.progress);
  });

  report("Đang khởi tạo lõi FFmpeg.wasm (singleton)...", 0, "Khởi tạo");
  ctx.throwIfCancelled();

  const hasVeoLipSyncScene = params.scenes.some(
    (s) => s.speakingMode === "veo_lip_sync"
  );
  const preflight = runRenderPreflight({
    sceneCount: params.scenes.length,
    exportQuality: params.exportQuality,
    transitionMode: params.transitionMode,
    briefDeliveryMode: params.briefDeliveryMode,
    hasVeoLipSyncScene,
  });
  if (!preflight.canProceed) {
    const blockerMsg =
      preflight.messages.find((m) => m.severity === "blocker")?.message ||
      "Cấu hình vượt giới hạn an toàn bộ nhớ.";
    throw new Error(blockerMsg);
  }

  const targetW = params.exportQuality === "1080p" ? 1080 : 720;
  const targetH = params.exportQuality === "1080p" ? 1920 : 1280;
  const targetFps = params.exportQuality === "1080p" ? 30 : 24;
  const crf = params.exportQuality === "1080p" ? "21" : "24";

  const { audioConfig } = params;
  const keepNativeAudio = audioConfig.keepNativeAudio;
  const normalizedFiles: string[] = [];
  const normalizedDurations: number[] = [];
  const sceneSpeakingFlags: boolean[] = [];

  const sc = (name: string) => {
    const p = ctx.scopedPath(name);
    ctx.trackTempFile(p);
    return p;
  };

  const concatTxtName = sc("concat.txt");
  const warmLeakPngName = sc("warm_leak.png");
  const splitOutName = sc("split_out.mp4");
  const splitLabelsPngName = sc("split_labels.png");
  const voiceMp3Name = sc("voice.mp3");
  const bgmMp3Name = sc("bgm.mp3");
  const sfxMp3Name = sc("sfx.mp3");
  const outputMp4Name = sc("output.mp4");

  try {
    // 1. Normalize each scene
    for (let i = 0; i < params.scenes.length; i++) {
      ctx.throwIfCancelled();
      const scene = params.scenes[i];
      report(
        `Đang dựng Cảnh SC-0${scene.sceneNumber} (${i + 1}/${params.scenes.length}) · Chữ, Màu & Âm thanh...`,
        i,
        `Chuẩn hóa SC-0${scene.sceneNumber}`
      );
      const normName = sc(`norm_${i}.mp4`);
      const sceneV2 = params.v2Config?.sceneEffects?.find(
        (se) => se.sceneNumber === scene.sceneNumber
      );
      const isTalkingClip =
        keepNativeAudio &&
        (scene.speakingMode === "veo_lip_sync" ||
          params.briefDeliveryMode === "veo_talking_head");
      const useKenBurns = Boolean(sceneV2?.kenBurns?.enabled && !isTalkingClip);
      const colorFilter = getColorFilterExpr(params.colorPreset);

      let rawName: string | null = null;
      let kbImgName: string | null = null;
      let inputArgs: string[] = [];
      let speedFactor = 1;
      let outDur = 4;
      let videoChain = "";

      if (useKenBurns) {
        const imgUrl = sceneV2!.kenBurns!.imageUrl?.trim();
        if (!imgUrl) {
          throw new Error(
            `Cảnh SC-0${scene.sceneNumber} (Ken Burns): Chưa chọn ảnh nguồn.`
          );
        }
        let imgBytes: Uint8Array;
        try {
          imgBytes = await fetchFile(imgUrl);
        } catch {
          throw new Error(
            `Cảnh SC-0${scene.sceneNumber} (Ken Burns): Không tải được ảnh nguồn. Vui lòng chọn ảnh khác hoặc kiểm tra đường dẫn.`
          );
        }
        ctx.throwIfCancelled();
        kbImgName = sc(`kb_${i}.img`);
        await ffmpeg.writeFile(kbImgName, imgBytes);
        ctx.throwIfCancelled();

        const kb = buildKenBurnsFilterExpr({
          targetW,
          targetH,
          config: sceneV2!.kenBurns!,
        });
        outDur = kb.durationSec;
        inputArgs = [
          "-loop",
          "1",
          "-framerate",
          String(targetFps),
          "-t",
          String(outDur),
          "-i",
          kbImgName,
        ];
        videoChain = `[0:v]${kb.filter}${colorFilter ? `,${colorFilter}` : ""},fps=${targetFps}[bg0]`;
      } else {
        rawName = sc(`raw_${i}.mp4`);

        const rawDuration = await probeVideoDurationSec(scene.videoUrl);
        ctx.throwIfCancelled();
        await ffmpeg.writeFile(rawName, await fetchFile(scene.videoUrl));
        ctx.throwIfCancelled();

        const manualStart = Number(scene.trimStartSec);
        const manualDur = Number(scene.trimDurationSec);
        let safeStart =
          Number.isFinite(manualStart) && manualStart > 0 ? manualStart : 0;

        // Smart Web Audio leading-silence trim (max 0.40s, leaves 0.12s before first syllable, NEVER trims final 0.8s)
        if (safeStart === 0 && audioConfig.trimLeadingSilence && rawDuration > 2.0) {
          const detectedSilence = await detectLeadingSilenceSec(scene.videoUrl);
          if (detectedSilence > 0.05) {
            safeStart = detectedSilence;
          }
        }

        const effectiveRawDur =
          Number.isFinite(manualDur) && manualDur > 0.5
            ? Math.min(manualDur, Math.max(1, rawDuration - safeStart))
            : Math.max(1, rawDuration - safeStart);

        if (safeStart > 0) inputArgs.push("-ss", String(safeStart));
        inputArgs.push("-i", rawName);
        if (Number.isFinite(manualDur) && manualDur > 0.5) {
          inputArgs.push("-t", String(manualDur));
        }

        const useRamp =
          !isTalkingClip &&
          !keepNativeAudio &&
          scene.speedProfile === "ramp_editorial" &&
          effectiveRawDur >= 3;
        speedFactor = useRamp
          ? 1
          : isTalkingClip
            ? 1
            : scene.speed && scene.speed !== 1
              ? Number(scene.speed)
              : 1;

        outDur = effectiveRawDur / speedFactor;
        const scaleCrop = `scale=${targetW}:${targetH}:force_original_aspect_ratio=increase,crop=${targetW}:${targetH}`;
        const cameraZoom = buildCameraZoomFilterExpr({
          targetW,
          targetH,
          clipDurationSec: outDur,
          isVeoLipSync: isTalkingClip,
          punchIn: sceneV2?.punchIn,
          smoothZoom: sceneV2?.smoothZoom,
          pan: sceneV2?.pan,
          tilt: sceneV2?.tilt,
        });

        if (useRamp) {
          const t1 = Number((effectiveRawDur * 0.22).toFixed(2));
          const t2 = Number((effectiveRawDur * 0.78).toFixed(2));
          const d1 = t1 / 1.35;
          const d2 = (t2 - t1) / 0.85;
          const d3 = Math.max(0.4, effectiveRawDur - t2) / 1.3;
          outDur = d1 + d2 + d3;
          const colorSuffix = colorFilter ? `,${colorFilter}` : "";
          const camSuffix = cameraZoom.filter ? `,${cameraZoom.filter}` : "";
          videoChain = `[0:v]${scaleCrop}${colorSuffix},fps=${targetFps},split=3[s1][s2][s3];[s1]trim=0:${t1},setpts=(PTS-STARTPTS)/1.35[v1];[s2]trim=${t1}:${t2},setpts=(PTS-STARTPTS)/0.85[v2];[s3]trim=${t2},setpts=(PTS-STARTPTS)/1.30[v3];[v1][v2][v3]concat=n=3:v=1:a=0${camSuffix},fps=${targetFps}[bg0]`;
        } else {
          const baseFilters: string[] = [scaleCrop];
          if (speedFactor !== 1) {
            baseFilters.push(`setpts=PTS/${speedFactor.toFixed(2)}`);
          }
          if (cameraZoom.filter) {
            baseFilters.push(cameraZoom.filter);
          }
          if (colorFilter) baseFilters.push(colorFilter);
          baseFilters.push(`fps=${targetFps}`);
          videoChain = `[0:v]${baseFilters.join(",")}[bg0]`;
        }
      }

      // Prepare overlay inputs & chains cleanly
      const extraInputArgs: string[] = [];
      const overlayChains: string[] = [];
      let nextInputIdx = 1;
      let curVideoLabel = "[bg0]";
      const sceneTempPngs: string[] = [];

      // (a) Text Hook / Scene Overlay with Timing (locked to TOP ~16% when Auto-Caption is ON to prevent overlap!)
      const hookStr =
        params.textTimingMode !== "hidden" ? scene.overlayText.trim() : "";
      const captionChunks =
        params.enableAutoCaption && scene.voiceText?.trim()
          ? splitVietnameseCaptions(scene.voiceText, outDur)
          : [];
      const effectiveHookPos: AutoEditTextPosition =
        captionChunks.length > 0 ? "top" : params.textPosition;

      if (hookStr) {
        const hookName = sc(`hook_${i}.png`);
        const hookPng = await renderVietnameseOverlayPng({
          text: hookStr,
          width: targetW,
          height: targetH,
          preset: params.textPreset,
          position: effectiveHookPos,
        });
        await ffmpeg.writeFile(hookName, hookPng);
        sceneTempPngs.push(hookName);

        const hookEnd =
          params.textTimingMode === "hook_3_5s"
            ? Number(Math.min(3.5, outDur).toFixed(2))
            : Number(outDur.toFixed(2));
        const inIdx = nextInputIdx++;
        const outLbl = `[ov_h_${i}]`;

        if (params.enableTextFadeIn && hookEnd >= 0.6) {
          // Technical Safeguard #2: -loop 1 -t <dur> required so fade=t=in:alpha=1 works on static PNG!
          extraInputArgs.push("-loop", "1", "-t", String(hookEnd), "-i", hookName);
          const fadeLbl = `[hf_${i}]`;
          overlayChains.push(
            `[${inIdx}:v]format=rgba,fade=t=in:st=0:d=0.25:alpha=1${fadeLbl};${curVideoLabel}${fadeLbl}overlay=0:0:enable='between(t,0,${hookEnd})':eof_action=pass${outLbl}`
          );
        } else {
          extraInputArgs.push("-i", hookName);
          overlayChains.push(
            `${curVideoLabel}[${inIdx}:v]overlay=0:0:enable='between(t,0,${hookEnd})'${outLbl}`
          );
        }
        curVideoLabel = outLbl;
      }

      // (b) Layer 2 Static Badge PNG (Cart-Pointer Watermark + Left-Mid OOTD LOOK N combined into 1 PNG)
      const lookBadgeText = params.enableLookBadge
        ? `OOTD|LOOK ${i + 1}`
        : null;
      const staticBadgePng = await renderStaticBadgeLayerPng({
        width: targetW,
        height: targetH,
        watermarkText: params.enableWatermark ? params.watermarkText : null,
        lookBadgeText,
      });
      if (staticBadgePng) {
        const badgeName = sc(`badge_${i}.png`);
        await ffmpeg.writeFile(badgeName, staticBadgePng);
        sceneTempPngs.push(badgeName);
        const inIdx = nextInputIdx++;
        const outLbl = `[ov_b_${i}]`;
        extraInputArgs.push("-i", badgeName);
        overlayChains.push(`${curVideoLabel}[${inIdx}:v]overlay=0:0${outLbl}`);
        curVideoLabel = outLbl;
      }

      // (c) Auto-Caption 2–3 short chunks strictly locked to BOTTOM (~76%) so zero overlap with TOP Hook!
      for (let cIdx = 0; cIdx < captionChunks.length; cIdx++) {
        const chunk = captionChunks[cIdx];
        const capName = sc(`cap_${i}_${cIdx}.png`);
        const capPng = await renderVietnameseOverlayPng({
          text: chunk.text,
          width: targetW,
          height: targetH,
          preset: params.textPreset === "fashion_serif" ? "tiktok_pill" : params.textPreset,
          position: "bottom",
          compactCaption: true,
        });
        await ffmpeg.writeFile(capName, capPng);
        sceneTempPngs.push(capName);
        const inIdx = nextInputIdx++;
        const outLbl = `[ov_c_${i}_${cIdx}]`;
        extraInputArgs.push("-i", capName);
        overlayChains.push(
          `${curVideoLabel}[${inIdx}:v]overlay=0:0:enable='between(t,${chunk.startSec},${chunk.endSec})'${outLbl}`
        );
        curVideoLabel = outLbl;
      }

      // (d) Top-Left PiP Product / Anti-Hype Score Card on Scene 1 (first 3.8s)
      if (i === 0 && params.pipCard?.enabled) {
        const pipPng = await renderPipCardPng({
          width: targetW,
          height: targetH,
          imageUrl: params.pipCard.imageUrl,
          badgeText: params.pipCard.badgeText,
        });
        if (pipPng) {
          const pipName = sc(`pip_${i}.png`);
          await ffmpeg.writeFile(pipName, pipPng);
          sceneTempPngs.push(pipName);
          const inIdx = nextInputIdx++;
          const outLbl = `[ov_pip_${i}]`;
          const pipEnd = Number(Math.min(3.8, outDur).toFixed(2));
          extraInputArgs.push("-i", pipName);
          overlayChains.push(
            `${curVideoLabel}[${inIdx}:v]overlay=0:0:enable='between(t,0,${pipEnd})'${outLbl}`
          );
          curVideoLabel = outLbl;
        }
      }

      const fullVideoGraph = [
        videoChain,
        ...overlayChains,
        `${curVideoLabel}format=yuv420p[vout]`,
      ].join(";");

      const videoEncodeArgs = [
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-crf",
        crf,
      ];

      if (keepNativeAudio) {
        if (useKenBurns) {
          // Static image has no audio stream: synthesize silent AAC via anullsrc directly
          const nullIdx = nextInputIdx;
          const kbAudioCode = await ffmpeg.exec([
            ...inputArgs,
            ...extraInputArgs,
            "-f",
            "lavfi",
            "-t",
            Math.max(1, outDur).toFixed(2),
            "-i",
            "anullsrc=channel_layout=stereo:sample_rate=44100",
            "-filter_complex",
            fullVideoGraph,
            "-map",
            "[vout]",
            "-map",
            `${nullIdx}:a:0`,
            ...videoEncodeArgs,
            "-c:a",
            "aac",
            "-ar",
            "44100",
            "-ac",
            "2",
            "-b:a",
            "128k",
            "-shortest",
            normName,
          ]);
          if (kbAudioCode !== 0) {
            throw new Error(
              `Chuẩn hóa cảnh SC-0${scene.sceneNumber} (Ken Burns) thất bại (mã FFmpeg ${kbAudioCode}).`
            );
          }
        } else {
          const tempoFilter =
            speedFactor !== 1 && speedFactor >= 0.5 && speedFactor <= 2.0
              ? `atempo=${speedFactor.toFixed(2)},`
              : "";
          const audioGraph = `[0:a]${tempoFilter}aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo[aout]`;

          const normCode = await ffmpeg.exec([
            ...inputArgs,
            ...extraInputArgs,
            "-filter_complex",
            `${fullVideoGraph};${audioGraph}`,
            "-map",
            "[vout]",
            "-map",
            "[aout]",
            ...videoEncodeArgs,
            "-c:a",
            "aac",
            "-ar",
            "44100",
            "-ac",
            "2",
            "-b:a",
            "128k",
            "-shortest",
            normName,
          ]);

          // Always inspect exitCode !== 0: if raw clip has no audio stream, synthesize silent AAC via anullsrc
          if (normCode !== 0) {
            const nullIdx = nextInputIdx;
            const fallbackCode = await ffmpeg.exec([
              ...inputArgs,
              ...extraInputArgs,
              "-f",
              "lavfi",
              "-t",
              Math.max(1, outDur).toFixed(2),
              "-i",
              "anullsrc=channel_layout=stereo:sample_rate=44100",
              "-filter_complex",
              fullVideoGraph,
              "-map",
              "[vout]",
              "-map",
              `${nullIdx}:a:0`,
              ...videoEncodeArgs,
              "-c:a",
              "aac",
              "-ar",
              "44100",
              "-ac",
              "2",
              "-b:a",
              "128k",
              "-shortest",
              normName,
            ]);
            if (fallbackCode !== 0) {
              throw new Error(
                `Chuẩn hóa cảnh SC-0${scene.sceneNumber} thất bại (mã FFmpeg ${fallbackCode}).`
              );
            }
          }
        }
      } else {
        const silentCode = await ffmpeg.exec([
          ...inputArgs,
          ...extraInputArgs,
          "-filter_complex",
          fullVideoGraph,
          "-map",
          "[vout]",
          ...videoEncodeArgs,
          "-an",
          normName,
        ]);
        if (silentCode !== 0) {
          throw new Error(
            `Chuẩn hóa cảnh SC-0${scene.sceneNumber} thất bại (mã FFmpeg ${silentCode}).`
          );
        }
      }

      // Immediately release raw clip / Ken Burns source image & temporary PNGs from WASM RAM
      if (rawName) {
        await ffmpeg.deleteFile(rawName).catch(() => {});
      }
      if (kbImgName) {
        await ffmpeg.deleteFile(kbImgName).catch(() => {});
      }
      for (const p of sceneTempPngs) {
        await ffmpeg.deleteFile(p).catch(() => {});
      }

      normalizedFiles.push(normName);
      normalizedDurations.push(Math.max(1, outDur));
      sceneSpeakingFlags.push(
        scene.speakingMode === "veo_lip_sync" ||
          (params.briefDeliveryMode === "voiceover_broll" &&
            Boolean(audioConfig.voiceoverAudioUrl))
      );
    }

    // Audio assets & Dynamic Ducking helpers (shared between Unified xfade pass & Pass 3 fallback/cut)
    const hasVoice = Boolean(audioConfig.voiceoverAudioUrl);
    const hasMusic = Boolean(audioConfig.musicFile || audioConfig.bgmTrackUrl);
    const bgmBaseVol = Math.max(0, Math.min(1, audioConfig.bgmVolumePct / 100));
    const useMusic = hasMusic && bgmBaseVol > 0.01;
    let voiceLoaded = false;
    let bgmLoaded = false;
    let sfxLoaded = false;

    const ensureAudioFiles = async (needSfx: boolean) => {
      ctx.throwIfCancelled();
      if (hasVoice && audioConfig.voiceoverAudioUrl && !voiceLoaded) {
        report("Đang tải giọng đọc KOC...", params.scenes.length, "Nạp âm thanh");
        await ffmpeg.writeFile(
          voiceMp3Name,
          await fetchFile(audioConfig.voiceoverAudioUrl)
        );
        voiceLoaded = true;
      }
      if (useMusic && !bgmLoaded) {
        report("Đang tải nhạc nền MP3...", params.scenes.length, "Nạp âm thanh");
        const bgmBytes = audioConfig.musicFile
          ? await fetchFile(audioConfig.musicFile)
          : await fetchFile(audioConfig.bgmTrackUrl!);
        await ffmpeg.writeFile(bgmMp3Name, bgmBytes);
        bgmLoaded = true;
      }
      if (needSfx && !sfxLoaded) {
        report(
          `Đang nạp SFX chuyển cảnh (${audioConfig.autoSfxMode})...`,
          params.scenes.length,
          "Nạp SFX"
        );
        await ffmpeg.writeFile(
          sfxMp3Name,
          await fetchFile(`/sfx/${audioConfig.autoSfxMode}.mp3`)
        );
        sfxLoaded = true;
      }
    };

    const buildSpeakingWindows = (
      transDurOverlap: number
    ): Array<[number, number]> => {
      const windows: Array<[number, number]> = [];
      let tCursor = 0;
      for (let i = 0; i < normalizedDurations.length; i++) {
        const start = Number(tCursor.toFixed(2));
        const end = Number((tCursor + normalizedDurations[i]).toFixed(2));
        if (sceneSpeakingFlags[i]) {
          windows.push([start, end]);
        }
        tCursor =
          i < normalizedDurations.length - 1
            ? Math.max(0, end - transDurOverlap)
            : end;
      }
      return windows;
    };

    const buildBgmVolumeFilter = (
      speakingWindows: Array<[number, number]>
    ): string => {
      if (
        audioConfig.enableDynamicDucking &&
        speakingWindows.length > 0 &&
        speakingWindows.length < normalizedDurations.length
      ) {
        // BGM ducks to 10-12% on talking scenes, breathes up to 38% on silent B-roll!
        const duckVol = Math.min(0.12, Math.max(0.08, bgmBaseVol));
        const brollVol = Math.max(0.35, Math.min(0.45, bgmBaseVol * 2.5));
        const cond = speakingWindows
          .map(([s, e]) => `between(t,${s},${e})`)
          .join("+");
        return `volume='if(${cond},${duckVol.toFixed(2)},${brollVol.toFixed(2)})':eval=frame`;
      }
      return `volume=${bgmBaseVol.toFixed(2)}`;
    };

    // 2. Optional 50/50 Split-Screen mode (ref-09: hstack 2 selected clips) OR Timeline Stitching
    let stitchedInputArgs: string[] = [];
    const cutOffsetsSec: number[] = [];
    let xfadeUnifiedDone = false;

    if (
      params.splitScreen?.enabled &&
      normalizedFiles.length >= 2 &&
      params.splitScreen.leftIdx !== params.splitScreen.rightIdx &&
      normalizedFiles[params.splitScreen.leftIdx] &&
      normalizedFiles[params.splitScreen.rightIdx]
    ) {
      report("Đang ghép bố cục Split-Screen 50/50 (hstack)...");
      const halfW = Math.floor(targetW / 2);
      const splitLabelsPng = await renderSplitScreenLabelsPng({
        width: targetW,
        height: targetH,
        leftLabel: params.splitScreen.leftLabel || "ĐI HỌC",
        rightLabel: params.splitScreen.rightLabel || "ĐI CHƠI",
      });
      await ffmpeg.writeFile(splitLabelsPngName, splitLabelsPng);

      const leftFile = normalizedFiles[params.splitScreen.leftIdx];
      const rightFile = normalizedFiles[params.splitScreen.rightIdx];
      const splitGraph = `[0:v]scale=${halfW}:${targetH}:force_original_aspect_ratio=increase,crop=${halfW}:${targetH}[lv];[1:v]scale=${halfW}:${targetH}:force_original_aspect_ratio=increase,crop=${halfW}:${targetH}[rv];[lv][rv]hstack=inputs=2[hs];[hs][2:v]overlay=0:0,format=yuv420p[vfinal]`;

      const splitCode = await ffmpeg.exec([
        "-i",
        leftFile,
        "-i",
        rightFile,
        "-i",
        splitLabelsPngName,
        "-filter_complex",
        splitGraph,
        "-map",
        "[vfinal]",
        ...(keepNativeAudio ? ["-map", "0:a:0"] : []),
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-crf",
        crf,
        ...(keepNativeAudio
          ? ["-c:a", "aac", "-ar", "44100", "-ac", "2", "-b:a", "128k"]
          : ["-an"]),
        "-shortest",
        splitOutName,
      ]);

      if (splitCode !== 0) {
        throw new Error(`Ghép Split-Screen 50/50 thất bại (mã FFmpeg ${splitCode}).`);
      }
      stitchedInputArgs = ["-i", splitOutName];
    } else {
      // Standard timeline stitching (Cut / Dissolve / Flash White / Warm Light Leak / Slide / Zoom)
      const writeConcatFallback = async () => {
        cutOffsetsSec.length = 0;
        let acc = 0;
        for (let i = 0; i < normalizedDurations.length - 1; i++) {
          acc += normalizedDurations[i];
          cutOffsetsSec.push(Number(acc.toFixed(2)));
        }
        const concatList = normalizedFiles.map((f) => `file '${f}'`).join("\n");
        await ffmpeg.writeFile(concatTxtName, new TextEncoder().encode(concatList));
        stitchedInputArgs = ["-f", "concat", "-safe", "0", "-i", concatTxtName];
      };

      // Compiler-level Timeline Map enforces Veo Lip-Sync cut lock + 1080p >=5 scene guard
      const timelineMap = buildProjectTimelineMap({
        scenes: params.scenes.map((s, idx) => ({
          sceneNumber: s.sceneNumber,
          rawDurationSec: normalizedDurations[idx] ?? 8,
          trimStartSec: 0,
          speed: 1,
          speedProfile: "normal",
          speakingMode: s.speakingMode,
        })),
        briefDeliveryMode: params.briefDeliveryMode,
        transitionMode: preflight.effectiveTransition,
      });
      const effectiveTransition = timelineMap.effectiveTransitionMode;

      if (effectiveTransition !== "cut" && normalizedFiles.length >= 2) {
        report(
          `Đang ghép chuyển cảnh mượt (${effectiveTransition}) + trộn âm thanh 1 pass (~${Math.round(normalizedDurations.reduce((a, b) => a + b, 0))}s)...`,
          params.scenes.length,
          `Ghép ${effectiveTransition}`
        );
        // Technical Safeguard #2: warm_flash maps to fadewhite (NEVER nonexistent fadeorange!) + warm gradient PNG
        const xfadeMap: Record<Exclude<AutoEditTransitionMode, "cut">, string> = {
          dissolve: "dissolve",
          flash_white: "fadewhite",
          warm_flash: "fadewhite",
          slide_left: "smoothleft",
          zoom_in: "zoomin",
        };
        const xfadeName = xfadeMap[effectiveTransition] || "dissolve";
        const transDur = effectiveTransition === "warm_flash" ? 0.3 : 0.35;
        const xfadeInputs: string[] = [];
        for (const f of normalizedFiles) xfadeInputs.push("-i", f);

        const videoFilterParts: string[] = [];
        const audioFilterParts: string[] = [];
        let prevVLabel = "[0:v]";
        let prevALabel = "[0:a]";
        let accDuration = normalizedDurations[0];
        cutOffsetsSec.length = 0;

        for (let i = 1; i < normalizedFiles.length; i++) {
          const offset = Math.max(0.5, Number((accDuration - transDur).toFixed(2)));
          cutOffsetsSec.push(offset);
          const outVLabel =
            i === normalizedFiles.length - 1 ? "[vxfade]" : `[vx${i}]`;
          videoFilterParts.push(
            `${prevVLabel}[${i}:v]xfade=transition=${xfadeName}:duration=${transDur}:offset=${offset}${outVLabel}`
          );
          prevVLabel = outVLabel;

          if (keepNativeAudio) {
            const outALabel =
              i === normalizedFiles.length - 1 ? "[anat_xf]" : `[ax${i}]`;
            audioFilterParts.push(
              `${prevALabel}[${i}:a]acrossfade=d=${transDur}:c1=tri:c2=tri${outALabel}`
            );
            prevALabel = outALabel;
          }
          accDuration = accDuration + normalizedDurations[i] - transDur;
        }

        const useXfadeSfx =
          audioConfig.autoSfxMode !== "none" && cutOffsetsSec.length > 0;
        await ensureAudioFiles(useXfadeSfx);

        let xfadeCode = 1;
        try {
          const hasWarmLeak =
            effectiveTransition === "warm_flash" && cutOffsetsSec.length > 0;
          const filterParts: string[] = [...videoFilterParts];

          if (hasWarmLeak) {
            const leakPng = await renderWarmLightLeakPng(targetW, targetH);
            await ffmpeg.writeFile(warmLeakPngName, leakPng);
            const leakInputIdx = normalizedFiles.length;
            xfadeInputs.push("-i", warmLeakPngName);
            const enableExpr = cutOffsetsSec
              .map(
                (o) =>
                  `between(t,${Math.max(0, o - 0.12).toFixed(2)},${(o + 0.28).toFixed(2)})`
              )
              .join("+");
            filterParts.push(
              `[vxfade][${leakInputIdx}:v]overlay=0:0:enable='${enableExpr}',format=yuv420p[vfinal]`
            );
          } else {
            filterParts.push(`[vxfade]format=yuv420p[vfinal]`);
          }

          // Unified audio mix inside the exact same xfade pass (zero extra re-encode or mux pass!)
          // CRITICAL (Real-Browser P0 finding): NEVER attach unbounded `apad` to `amix=duration=first`
          // inputs — an infinite first input causes FFmpeg 5.1.4 WASM to stall at EOF (~80%)!
          // `amix=duration=first` natively pads shorter SFX streams until the finite first input ends.
          const estXfadeDur = Math.max(
            1,
            Number(
              (
                normalizedDurations.reduce((a, b) => a + b, 0) -
                transDur * Math.max(0, normalizedFiles.length - 1)
              ).toFixed(2)
            )
          );

          let aInputIdx = normalizedFiles.length + (hasWarmLeak ? 1 : 0);
          const unifiedMixLabels: string[] = [];

          if (keepNativeAudio) {
            filterParts.push(...audioFilterParts);
            const natVol = hasVoice ? "0.20" : "1.0";
            filterParts.push(`[anat_xf]volume=${natVol}[anat]`);
            unifiedMixLabels.push("[anat]");
          }

          if (hasVoice) {
            xfadeInputs.push("-i", voiceMp3Name);
            filterParts.push(`[${aInputIdx}:a]volume=1.0[avoice]`);
            unifiedMixLabels.push("[avoice]");
            aInputIdx++;
          }

          if (useMusic) {
            xfadeInputs.push("-stream_loop", "-1", "-i", bgmMp3Name);
            const xfadeSpeakingWindows = buildSpeakingWindows(transDur);
            filterParts.push(
              `[${aInputIdx}:a]atrim=0:${estXfadeDur},asetpts=PTS-STARTPTS,${buildBgmVolumeFilter(xfadeSpeakingWindows)}[abgm]`
            );
            unifiedMixLabels.push("[abgm]");
            aInputIdx++;
          }

          if (useXfadeSfx) {
            const cappedCuts = cutOffsetsSec.slice(0, 5);
            for (let k = 0; k < cappedCuts.length; k++) {
              xfadeInputs.push("-i", sfxMp3Name);
              const delayMs = Math.max(
                0,
                Math.round((cappedCuts[k] - 0.08) * 1000)
              );
              filterParts.push(
                `[${aInputIdx}:a]adelay=${delayMs}|${delayMs},volume=0.45[asfx${k}]`
              );
              unifiedMixLabels.push(`[asfx${k}]`);
              aInputIdx++;
            }
          }

          let unifiedAudioMapLabel: string | null = null;
          if (unifiedMixLabels.length === 1) {
            unifiedAudioMapLabel = unifiedMixLabels[0];
          } else if (unifiedMixLabels.length > 1) {
            // CRITICAL: normalize=0 prevents FFmpeg amix from dividing Xu's voice volume by N!
            filterParts.push(
              `${unifiedMixLabels.join("")}amix=inputs=${unifiedMixLabels.length}:duration=first:dropout_transition=2:normalize=0,alimiter=limit=0.95[aout]`
            );
            unifiedAudioMapLabel = "[aout]";
          }

          ctx.throwIfCancelled();
          xfadeCode = await ffmpeg.exec([
            ...xfadeInputs,
            "-filter_complex",
            filterParts.join(";"),
            "-map",
            "[vfinal]",
            ...(unifiedAudioMapLabel ? ["-map", unifiedAudioMapLabel] : []),
            "-c:v",
            "libx264",
            "-preset",
            "ultrafast",
            "-crf",
            crf,
            ...(unifiedAudioMapLabel
              ? ["-c:a", "aac", "-ar", "44100", "-ac", "2", "-b:a", "128k"]
              : ["-an"]),
            "-shortest",
            "-movflags",
            "+faststart",
            outputMp4Name,
          ]);
        } catch {
          xfadeCode = 1;
        }

        if (xfadeCode === 0) {
          xfadeUnifiedDone = true;
        } else {
          await writeConcatFallback();
        }
      } else {
        report("Đang ghép Timeline hoàn chỉnh...");
        await writeConcatFallback();
      }
    }

    // 3. Final Audio Mixing (for Cut / Split-Screen / xfade Fallback — uses -c:v copy, 0 video re-encode!)
    if (!xfadeUnifiedDone) {
      const useSfx =
        audioConfig.autoSfxMode !== "none" && cutOffsetsSec.length > 0;
      await ensureAudioFiles(useSfx);

      const speakingWindows = buildSpeakingWindows(0);
      const mixInputs: string[] = [...stitchedInputArgs];
      const mixChains: string[] = [];
      const mixStreamLabels: string[] = [];
      let aInputIdx = 1; // 0 is stitched video (+ optional native audio)

      const estConcatDur = Math.max(
        1,
        Number(normalizedDurations.reduce((a, b) => a + b, 0).toFixed(2))
      );

      if (keepNativeAudio) {
        const natVol = hasVoice ? "0.20" : "1.0";
        mixChains.push(`[0:a]volume=${natVol}[anat]`);
        mixStreamLabels.push("[anat]");
      }

      if (hasVoice) {
        mixInputs.push("-i", voiceMp3Name);
        mixChains.push(`[${aInputIdx}:a]volume=1.0[avoice]`);
        mixStreamLabels.push("[avoice]");
        aInputIdx++;
      }

      if (useMusic) {
        mixInputs.push("-stream_loop", "-1", "-i", bgmMp3Name);
        mixChains.push(
          `[${aInputIdx}:a]atrim=0:${estConcatDur},asetpts=PTS-STARTPTS,${buildBgmVolumeFilter(speakingWindows)}[abgm]`
        );
        mixStreamLabels.push("[abgm]");
        aInputIdx++;
      }

      if (useSfx) {
        const cappedCuts = cutOffsetsSec.slice(0, 5);
        for (let k = 0; k < cappedCuts.length; k++) {
          mixInputs.push("-i", sfxMp3Name);
          const delayMs = Math.max(0, Math.round((cappedCuts[k] - 0.08) * 1000));
          mixChains.push(
            `[${aInputIdx}:a]adelay=${delayMs}|${delayMs},volume=0.45[asfx${k}]`
          );
          mixStreamLabels.push(`[asfx${k}]`);
          aInputIdx++;
        }
      }

      let finalCode = 0;
      ctx.throwIfCancelled();
      if (mixStreamLabels.length === 0) {
        report("Đang xuất MP4 9:16...", params.scenes.length + 1, "Đóng gói MP4");
        finalCode = await ffmpeg.exec([
          ...stitchedInputArgs,
          "-c:v",
          "copy",
          "-movflags",
          "+faststart",
          outputMp4Name,
        ]);
      } else if (mixStreamLabels.length === 1) {
        report(
          "Đang hoàn thiện âm thanh & đóng gói MP4 9:16...",
          params.scenes.length + 1,
          "Đóng gói MP4"
        );
        finalCode = await ffmpeg.exec([
          ...mixInputs,
          "-filter_complex",
          mixChains.join(";"),
          "-map",
          "0:v:0",
          "-map",
          mixStreamLabels[0],
          "-c:v",
          "copy",
          "-c:a",
          "aac",
          "-b:a",
          "128k",
          "-shortest",
          "-movflags",
          "+faststart",
          outputMp4Name,
        ]);
      } else {
        report(
          `Đang mix ${mixStreamLabels.length} lớp âm thanh (normalize=0 bảo toàn giọng Xu)...`,
          params.scenes.length + 1,
          "Mix âm thanh & Đóng gói"
        );
        // CRITICAL: normalize=0 prevents FFmpeg amix from dividing Xu's voice volume by N when SFX/BGM are added!
        mixChains.push(
          `${mixStreamLabels.join("")}amix=inputs=${mixStreamLabels.length}:duration=first:dropout_transition=2:normalize=0,alimiter=limit=0.95[aout]`
        );
        finalCode = await ffmpeg.exec([
          ...mixInputs,
          "-filter_complex",
          mixChains.join(";"),
          "-map",
          "0:v:0",
          "-map",
          "[aout]",
          "-c:v",
          "copy",
          "-c:a",
          "aac",
          "-b:a",
          "128k",
          "-shortest",
          "-movflags",
          "+faststart",
          outputMp4Name,
        ]);
      }

      if (finalCode !== 0) {
        throw new Error(
          `Xuất MP4 cuối thất bại (mã FFmpeg ${finalCode}). Hãy thử chuyển sang chế độ ghép Cut thẳng.`
        );
      }
    }

    ctx.throwIfCancelled();
    const outData = await ffmpeg.readFile(outputMp4Name);
    emitStageProgress(1, "Hoàn tất!");
    const bytes =
      outData instanceof Uint8Array
        ? new Uint8Array(outData)
        : new TextEncoder().encode(String(outData));
    return new Blob([bytes], { type: "video/mp4" });
  } finally {
    // Shared queue also guarantees deletion of all tracked scoped files before lock release
  }
}

/**
 * Extracts clean MP3 audio from a dropped TikTok/Reels .mp4 reference video in ~1s client-side.
 * Runs through sharedFFmpegQueue (owner: agent_06a) so it never races with Agent 06B renders.
 */
export async function extractAudioFromVideoFile(mp4File: File): Promise<File> {
  const { fetchFile } = await import("@ffmpeg/util");
  const job = sharedFFmpegQueue.enqueue<File>({
    owner: "agent_06a",
    label: "Tách âm thanh MP3 từ video",
    run: async (ctx) => {
      const inName = ctx.scopedPath("extract_in.mp4");
      const outName = ctx.scopedPath("extract_out.mp3");
      ctx.trackTempFile(inName);
      ctx.trackTempFile(outName);
      await ctx.ffmpeg.writeFile(inName, await fetchFile(mp4File));
      ctx.throwIfCancelled();
      const code = await ctx.ffmpeg.exec([
        "-i",
        inName,
        "-vn",
        "-c:a",
        "libmp3lame",
        "-b:a",
        "128k",
        outName,
      ]);
      ctx.throwIfCancelled();
      if (code !== 0) {
        throw new Error(`Tách audio từ video MP4 thất bại (mã FFmpeg ${code}).`);
      }
      const data = await ctx.ffmpeg.readFile(outName);
      const bytes =
        data instanceof Uint8Array
          ? new Uint8Array(data)
          : new TextEncoder().encode(String(data));
      const nextName = mp4File.name.replace(/\.[^.]+$/, "") + ".mp3";
      return new File([bytes], nextName, { type: "audio/mpeg" });
    },
  });
  return job.promise;
}

/**
 * Cuts an exact 8s or 15s chorus snippet (MP3) from a trending track for external
 * Audio-Driven Lip-Sync tools (Mục 8: Kling Lip-Sync / Sync.so / LatentSync).
 * Runs through sharedFFmpegQueue (owner: agent_06a) so it never races with Agent 06B renders.
 */
export async function trimAudioChorus(
  source: File | string,
  startSec: number,
  durationSec: 8 | 15
): Promise<Blob> {
  const { fetchFile } = await import("@ffmpeg/util");
  const job = sharedFFmpegQueue.enqueue<Blob>({
    owner: "agent_06a",
    label: `Cắt điệp khúc ${durationSec}s`,
    run: async (ctx) => {
      const inName = ctx.scopedPath("chorus_in.mp3");
      const outName = ctx.scopedPath("chorus_out.mp3");
      ctx.trackTempFile(inName);
      ctx.trackTempFile(outName);
      await ctx.ffmpeg.writeFile(inName, await fetchFile(source));
      ctx.throwIfCancelled();
      const code = await ctx.ffmpeg.exec([
        "-ss",
        String(Math.max(0, startSec)),
        "-i",
        inName,
        "-t",
        String(durationSec),
        "-c:a",
        "libmp3lame",
        "-b:a",
        "128k",
        outName,
      ]);
      ctx.throwIfCancelled();
      if (code !== 0) {
        throw new Error(`Cắt đoạn điệp khúc ${durationSec}s thất bại (mã FFmpeg ${code}).`);
      }
      const data = await ctx.ffmpeg.readFile(outName);
      const bytes =
        data instanceof Uint8Array
          ? new Uint8Array(data)
          : new TextEncoder().encode(String(data));
      return new Blob([bytes], { type: "audio/mpeg" });
    },
  });
  return job.promise;
}

