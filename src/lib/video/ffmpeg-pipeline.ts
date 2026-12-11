import type {
  AudioMasterConfig,
  AutoEditColorPreset,
  AutoEditTextTimingMode,
  AutoEditV2Config,
  DeliveryMode,
  ProductCardRealData,
  SceneSpeakingMode,
} from "@/types/agent";
import type {
  AutoEditSpeedProfile,
  AutoEditTextPosition,
  AutoEditTextPreset,
  AutoEditTransitionMode,
} from "@/lib/ai/skills/auto-edit-pacing.skill";
import {
  detectLeadingSilenceSec,
  detectSilenceIntervalsFromMediaUrl,
  remapSilenceIntervalsAfterTrim,
} from "./audio-analyzer";
import {
  renderAnimatedCtaPng,
  renderPipCardPng,
  renderProceduralSubjectMaskPng,
  renderProductInfoCardPng,
  renderShapeMaskPng,
  renderSolidStudioBackgroundPng,
  renderSplitScreenLabelsPng,
  renderStaticBadgeLayerPng,
  renderTextBehindSubjectPng,
  renderVietnameseOverlayPng,
  renderWarmLightLeakPng,
  splitVietnameseCaptions,
} from "./canvas-overlays";
import {
  buildSceneCompositingFilterGraph,
  resolveSceneCompositingPlan,
  type CompositingFilterInputMap,
} from "./compositing-v2";
import {
  buildColorGradingFilterChain,
  validateCubeLutText,
} from "./color-grading";
import {
  detectHdrMetadataFromLogs,
  type HdrProbeInfo,
} from "./color-match-hdr";
import {
  buildAnimatedCtaOverlayExpr,
  buildTextAnimationOverlayExpr,
  buildTypewriterStepTexts,
  buildWordCaptionSteps,
} from "./typography-v2";
import {
  MAX_STICKERS_PER_SCENE,
  buildMarqueeOverlayFilter,
  buildStickerOverlayFilter,
  renderAnimatedStickerPng,
  renderMarqueeStripPng,
} from "./typography-p23";
import {
  buildCameraReframeFilter,
  buildCameraShakeFilter,
  buildCameraStabilizeFilter,
} from "./camera-p23";
import { buildXfadeFilterSegment } from "./transitions-p23";
import {
  buildAspectScaleFilter,
  resolveCompressionEncodeArgs,
  resolveExportDimensions,
} from "./export-p24";
import {
  computeSceneCacheKey,
  localMediaCache,
} from "./local-cache";
import { isMuteOutputEnabled } from "./media-exports-p24";
import {
  FFmpegJobCancelledError,
  sharedFFmpegQueue,
  type FFmpegJobContext,
  type RenderStageProgress,
} from "./ffmpeg-queue";
import { runRenderPreflight } from "./capability-manifest";
import {
  buildCameraTransformFilterExpr,
  buildCameraZoomFilterExpr,
  buildFreezeFrameAudioGraph,
  buildFreezeFrameVideoGraph,
  buildKenBurnsFilterExpr,
  buildReverseBoomerangVideoGraph,
  buildSpeedCurveVideoGraph,
  buildTextOverlayFadeFilter,
  resolveFreezeFramePlan,
  resolveSceneSpeedPlan,
  resolveXfadeTransitionName,
  type FreezeFramePlan,
} from "./effect-registry";
import {
  buildProjectTimelineMap,
  mapSceneTimeWithFreeze,
} from "./timeline-mapper";
import {
  buildUnifiedAudioMixGraph,
  resolveEffectiveTrackStates,
} from "./audio-mixer";
import {
  buildJLCutAudioGraph,
  buildSilenceCutFilterGraph,
  computeSilenceRemovalPlan,
  type JLCutSceneAudioSpec,
} from "./audio-timeline-cuts";
import {
  buildAnchoredTransitionAudioGraph,
  resolvePerCutTransitionsPlan,
} from "./transitions-v2";
import {
  buildInsertSpliceFilterGraph,
  buildLoopEndingFilterGraph,
  buildVisualOverlayFilterGraph,
  buildVisualOverlayLayersPlan,
  mapProjectTimeWithInserts,
  resolveInsertShotsPlan,
  resolveMontagePlan,
} from "./visual-inserts";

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
  /** Static "Xu 1m67 Phối Đồ" brand logo sticker placed on final output frame (default true). */
  enableBrandLogo?: boolean;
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
  /** COL01: Local session `.cube` 3D LUT text (never uploaded to R2). */
  lutFileText?: string | null;
  /** TXT14: Real verified product DB fields (empty fields are automatically hidden). */
  productInfo?: ProductCardRealData | null;
  onProgress?: (msg: string) => void;
  onStageProgress?: (progress: RenderStageProgress) => void;
}

export const BRAND_LOGO_URL = "/brand/xu-logo.png";

/**
 * Calibrated fixed placement for the "Xu 1m67 Phối Đồ" brand logo sticker on final output frames
 * (after crop/reframe and transition stitching). Covers bottom-right sparkle on both 4K ref and 9:16 MP4:
 * - 1080×1920 -> center (904, 1768), size 124px, top-left (842, 1706)
 * - 720×1280  -> center (603, 1179), size 83px,  top-left (562, 1138)
 */
export const BRAND_LOGO_REF_1080 = {
  centerX: 904,
  centerY: 1768,
  size: 124,
} as const;

export function resolveBrandLogoPlacement(
  targetW: number,
  targetH: number
): { size: number; x: number; y: number; centerX: number; centerY: number } {
  const size = Math.max(
    24,
    Math.round((BRAND_LOGO_REF_1080.size / 1080) * targetW)
  );
  const centerX = Math.round((BRAND_LOGO_REF_1080.centerX / 1080) * targetW);
  const centerY = Math.round((BRAND_LOGO_REF_1080.centerY / 1920) * targetH);
  const x = Math.max(0, Math.min(targetW - size, Math.round(centerX - size / 2)));
  const y = Math.max(0, Math.min(targetH - size, Math.round(centerY - size / 2)));
  return { size, x, y, centerX, centerY };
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
  const { fetchFile: rawFetchFile } = await import("@ffmpeg/util");
  // Prevent Chrome ERR_CACHE_OPERATION_NOT_SUPPORTED when <video> 206 partial-range cache collides with full fetch()
  const fetchFile = async (
    input: string | File | Blob | Uint8Array
  ): Promise<Uint8Array> => {
    if (typeof input === "string" && /^https?:\/\//i.test(input)) {
      try {
        const res = await fetch(input, { cache: "no-store", mode: "cors" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return new Uint8Array(await res.arrayBuffer());
      } catch {
        const proxyRes = await fetch(
          `/api/media/download?url=${encodeURIComponent(input)}`,
          { cache: "no-store" }
        );
        if (!proxyRes.ok) {
          throw new Error(`Không thể tải media từ ${input} (HTTP ${proxyRes.status})`);
        }
        return new Uint8Array(await proxyRes.arrayBuffer());
      }
    }
    return rawFetchFile(input);
  };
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

  const exportOpts = params.v2Config?.exportOptions;
  const isProxyPreview = Boolean(exportOpts?.proxyPreview);
  const muteOutput = isMuteOutputEnabled(exportOpts);
  const enableLocalCache = Boolean(exportOpts?.enableLocalCache);

  const dims = resolveExportDimensions({
    aspectRatio: exportOpts?.aspectRatio,
    quality: params.exportQuality,
    proxyPreview: isProxyPreview,
  });
  const targetW = dims.width;
  const targetH = dims.height;
  const targetFps = dims.fps;
  const compArgs = resolveCompressionEncodeArgs({
    quality: params.exportQuality,
    compressionPreset: exportOpts?.compressionPreset,
    customCrf: exportOpts?.customCrf,
    maxrateKbps: exportOpts?.maxrateKbps,
    proxyPreview: isProxyPreview,
  });
  const crf = compArgs.crf;
  const rateExtraArgs = compArgs.extraArgs;

  const { audioConfig } = params;
  const keepNativeAudio = muteOutput ? false : audioConfig.keepNativeAudio;
  const smartEditingV2 = params.v2Config?.smartEditing;

  // CUT08: Optional Montage shot ordering & duration overrides (default OFF -> identical to params.scenes)
  const montagePlan = resolveMontagePlan({
    scenes: params.scenes.map((s) => ({
      sceneNumber: s.sceneNumber,
      speakingMode: s.speakingMode,
    })),
    montage: smartEditingV2?.montage,
    beatMapRecommendedCutsSec: audioConfig.audioBeatMap?.recommendedCutsSec,
    briefDeliveryMode: params.briefDeliveryMode,
  });

  const effectiveScenes = montagePlan.active
    ? montagePlan.orderedSceneNumbers
      .map((num) => params.scenes.find((s) => s.sceneNumber === num))
      .filter((s): s is (typeof params.scenes)[number] => Boolean(s))
      .map((s) => {
        const overrideDur = montagePlan.perSceneDurationSec[s.sceneNumber];
        return typeof overrideDur === "number" && overrideDur > 0
          ? { ...s, trimDurationSec: String(overrideDur) }
          : s;
      })
    : params.scenes;

  const hasAnyJLCutRequest = Boolean(
    keepNativeAudio &&
    effectiveScenes.length >= 2 &&
    params.v2Config?.sceneEffects?.some(
      (se) => (se.jCutLeadSec ?? 0) > 0.01 || (se.lCutTailSec ?? 0) > 0.01
    )
  );
  const hasAnyPostStitchSmartEdit = Boolean(
    smartEditingV2?.insertShots?.some((ins) => ins.enabled && ins.sourceUrl.trim()) ||
    smartEditingV2?.cutaways?.some((c) => c.enabled && c.sourceUrl.trim()) ||
    smartEditingV2?.brollOverlays?.some((b) => b.enabled && b.sourceUrl.trim()) ||
    (smartEditingV2?.loopEnding?.enabled &&
      (smartEditingV2.loopEnding.loopCount ?? 0) >= 2) ||
    hasAnyJLCutRequest
  );

  const normalizedFiles: string[] = [];
  const normalizedDurations: number[] = [];
  const sceneSpeakingFlags: boolean[] = [];
  const sceneRawMetas: Array<{
    sceneNumber: number;
    rawName: string | null;
    rawDurationSec: number;
    sourceStartSec: number;
    sourceEndSec: number;
    hasAudio: boolean;
    isVeoLipSync: boolean;
    effectiveSpeed: number;
    jCutLeadSec: number;
    lCutTailSec: number;
  }> = [];

  const sc = (name: string) => {
    const p = ctx.scopedPath(name);
    ctx.trackTempFile(p);
    return p;
  };

  const concatTxtName = sc("concat.txt");
  const warmLeakPngName = sc("warm_leak.png");
  const brandLogoPngName = sc("xu_brand_logo.png");
  const splitOutName = sc("split_out.mp4");
  const splitLabelsPngName = sc("split_labels.png");
  const voiceMp3Name = sc("voice.mp3");
  const bgmMp3Name = sc("bgm.mp3");
  const ambienceMp3Name = sc("ambience.mp3");
  const sfxMp3Name = sc("sfx.mp3");
  const jlNativeName = sc("jl_native.m4a");
  const reactionAudioName = sc("reaction_mix.m4a");
  const preLoopMp4Name = sc("preloop.mp4");
  const lutCubeName = sc("lut.cube");
  const outputMp4Name = sc("output.mp4");

  const useBrandLogo = params.enableBrandLogo ?? true;
  const brandLogoPlacement = resolveBrandLogoPlacement(targetW, targetH);
  let brandLogoLoaded = false;
  const ensureBrandLogoLoaded = async () => {
    if (!useBrandLogo || brandLogoLoaded) return;
    await ffmpeg.writeFile(brandLogoPngName, await fetchFile(BRAND_LOGO_URL));
    brandLogoLoaded = true;
  };

  // COL01: Validate and write local session `.cube` LUT into MEMFS once (never uploaded to R2)
  let activeLutPathInMemfs: string | null = null;
  if (params.v2Config?.colorGrading?.lut?.enabled && params.lutFileText?.trim()) {
    const lutCheck = validateCubeLutText(
      params.lutFileText,
      params.v2Config.colorGrading.lut.fileName ?? undefined
    );
    if (!lutCheck.valid) {
      throw new Error(lutCheck.error || "File LUT .cube không hợp lệ.");
    }
    await ffmpeg.writeFile(
      lutCubeName,
      new TextEncoder().encode(params.lutFileText)
    );
    activeLutPathInMemfs = lutCubeName;
  }

  try {
    // 1. Normalize each scene
    for (let i = 0; i < effectiveScenes.length; i++) {
      ctx.throwIfCancelled();
      const scene = effectiveScenes[i];
      report(
        `Đang dựng Cảnh SC-0${scene.sceneNumber} (${i + 1}/${effectiveScenes.length}) · Chữ, Màu & Âm thanh...`,
        i,
        `Chuẩn hóa SC-0${scene.sceneNumber}`
      );
      const normName = sc(`norm_${i}.mp4`);
      const sceneV2 = params.v2Config?.sceneEffects?.find(
        (se) => se.sceneNumber === scene.sceneNumber
      );
      const isSceneSpeaking =
        scene.speakingMode === "veo_lip_sync" ||
        (params.briefDeliveryMode === "voiceover_broll" &&
          Boolean(audioConfig.voiceoverAudioUrl));

      // REN02: Local IndexedDB Scene Cache check (reuses normalized scene MP4 when scene EDL hash matches)
      const sceneCacheKey = enableLocalCache
        ? computeSceneCacheKey({
          url: scene.videoUrl,
          edlFingerprint: {
            sceneNumber: scene.sceneNumber,
            targetW,
            targetH,
            targetFps,
            crf,
            rateExtraArgs,
            fitMode: exportOpts?.fitMode ?? "fill",
            keepNativeAudio,
            trimStartSec: scene.trimStartSec,
            trimDurationSec: scene.trimDurationSec,
            speed: scene.speed,
            speedProfile: scene.speedProfile,
            overlayText: scene.overlayText,
            voiceText: scene.voiceText,
            colorPreset: params.colorPreset,
            colorV2: params.v2Config?.colorGrading ?? null,
            typoV2: params.v2Config?.typography ?? null,
            sceneV2: sceneV2 ?? null,
            textTimingMode: params.textTimingMode,
            textPreset: params.textPreset,
            textPosition: params.textPosition,
            enableAutoCaption: params.enableAutoCaption,
            enableWatermark: params.enableWatermark,
            watermarkText: params.watermarkText,
            enableLookBadge: params.enableLookBadge,
          },
        })
        : null;

      if (sceneCacheKey && !hasAnyJLCutRequest) {
        const cachedNorm = await localMediaCache.get(sceneCacheKey);
        if (cachedNorm && cachedNorm.byteLength > 1024) {
          report(
            `Tái dùng Cache local cho SC-0${scene.sceneNumber} (${i + 1}/${effectiveScenes.length})...`,
            i,
            `Cache hit SC-0${scene.sceneNumber}`
          );
          await ffmpeg.writeFile(normName, cachedNorm);
          const cachedDur = Number(scene.trimDurationSec);
          const estDur =
            Number.isFinite(cachedDur) && cachedDur > 0.5
              ? cachedDur
              : await probeVideoDurationSec(scene.videoUrl);
          normalizedFiles.push(normName);
          normalizedDurations.push(Math.max(0.5, Number(estDur.toFixed(2))));
          sceneSpeakingFlags.push(isSceneSpeaking);
          continue;
        }
      }
      const isTalkingClip =
        keepNativeAudio &&
        (scene.speakingMode === "veo_lip_sync" ||
          params.briefDeliveryMode === "veo_talking_head");
      const useKenBurns = Boolean(sceneV2?.kenBurns?.enabled && !isTalkingClip);
      const cameraTransform = buildCameraTransformFilterExpr(sceneV2?.transform);
      const tfPrefix = cameraTransform.filter
        ? `${cameraTransform.filter},`
        : "";

      let rawName: string | null = null;
      let precutName: string | null = null;
      let kbImgName: string | null = null;
      let rawDuration = 4;
      let safeStart = 0;
      let sourceEndSec = 4;
      let inputArgs: string[] = [];
      let speedFactor = 1;
      let muteSceneNativeAudio = false;
      let baseOutDur = 4;
      let outDur = 4;
      let freezePlan: FreezeFramePlan = {
        active: false,
        mode: "none",
        atSec: 0,
        holdSec: 0,
        outDurSec: 4,
      };
      let videoChain = "";
      let sceneProbedHdrForGrading: HdrProbeInfo | null = null;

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
        baseOutDur = kb.durationSec;
        outDur = kb.durationSec;
        freezePlan = {
          active: false,
          mode: "none",
          atSec: 0,
          holdSec: 0,
          outDurSec: outDur,
        };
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
        videoChain = `[0:v]${tfPrefix}${kb.filter},fps=${targetFps}[bg0]`;
      } else {
        rawName = sc(`raw_${i}.mp4`);

        rawDuration = await probeVideoDurationSec(scene.videoUrl);
        ctx.throwIfCancelled();
        await ffmpeg.writeFile(rawName, await fetchFile(scene.videoUrl));
        ctx.throwIfCancelled();

        // COL14: Probe HDR metadata on raw scene only when HDR -> SDR is enabled (0 extra cost when OFF)
        if (params.v2Config?.colorGrading?.hdrToSdr?.enabled && rawName) {
          const probeLogs: string[] = [];
          ctx.setLogHandler((e) => probeLogs.push(e.message));
          await ffmpeg.exec(["-i", rawName]).catch(() => 1);
          ctx.setLogHandler(null);
          sceneProbedHdrForGrading = detectHdrMetadataFromLogs(probeLogs);
        }

        const manualStart = Number(scene.trimStartSec);
        const manualDur = Number(scene.trimDurationSec);
        safeStart =
          Number.isFinite(manualStart) && manualStart > 0 ? manualStart : 0;

        // Smart Web Audio leading-silence trim (max 0.40s, leaves 0.12s before first syllable, NEVER trims final 0.8s)
        if (safeStart === 0 && audioConfig.trimLeadingSilence && rawDuration > 2.0) {
          const detectedSilence = await detectLeadingSilenceSec(scene.videoUrl);
          if (detectedSilence > 0.05) {
            safeStart = detectedSilence;
          }
        }

        let effectiveRawDur =
          Number.isFinite(manualDur) && manualDur > 0.5
            ? Math.min(manualDur, Math.max(1, rawDuration - safeStart))
            : Math.max(1, rawDuration - safeStart);
        sourceEndSec = Number((safeStart + effectiveRawDur).toFixed(3));

        const isVeoLipSync =
          scene.speakingMode === "veo_lip_sync" ||
          params.briefDeliveryMode === "veo_talking_head";

        // AUD13 (Silence Removal) / CUT01 (Smart Jump Cut): synchronous video+audio cut before speed/camera/freeze/overlays
        if (sceneV2?.silenceRemoval?.enabled || sceneV2?.smartJumpCut?.enabled) {
          const rawSilenceIntervals =
            sceneV2.verifiedSilenceIntervals &&
              sceneV2.verifiedSilenceIntervals.length > 0
              ? sceneV2.verifiedSilenceIntervals
              : await detectSilenceIntervalsFromMediaUrl(scene.videoUrl);
          ctx.throwIfCancelled();
          const postTrimSilences = remapSilenceIntervalsAfterTrim(
            rawSilenceIntervals,
            {
              trimStartSec: safeStart,
              effectiveRawDurSec: effectiveRawDur,
              speedFactor: 1,
            }
          );
          const silencePlan = computeSilenceRemovalPlan({
            postTrimDurSec: effectiveRawDur,
            verifiedSilenceIntervals: postTrimSilences,
            silenceRemoval: sceneV2.silenceRemoval,
            smartJumpCut: sceneV2.smartJumpCut,
            isVeoLipSync,
          });
          if (silencePlan.active) {
            precutName = sc(`precut_${i}.mp4`);
            const preInArgs: string[] = [];
            if (safeStart > 0) preInArgs.push("-ss", String(safeStart));
            if (Number.isFinite(manualDur) && manualDur > 0.5) {
              preInArgs.push("-t", String(manualDur));
            }
            preInArgs.push("-i", rawName);
            const cutGraph = buildSilenceCutFilterGraph({
              plan: silencePlan,
              hasAudio: keepNativeAudio,
              targetW,
              targetH,
              targetFps,
            });
            if (cutGraph.filterGraph) {
              const preCode = await ffmpeg.exec([
                ...preInArgs,
                "-filter_complex",
                cutGraph.filterGraph,
                "-map",
                cutGraph.videoOutLabel,
                ...(cutGraph.audioOutLabel ? ["-map", cutGraph.audioOutLabel] : []),
                "-c:v",
                "libx264",
                "-preset",
                "ultrafast",
                "-crf",
                crf,
                "-pix_fmt",
                "yuv420p",
                ...(cutGraph.audioOutLabel
                  ? ["-c:a", "aac", "-ar", "44100", "-ac", "2", "-b:a", "128k"]
                  : ["-an"]),
                precutName,
              ]);
              if (preCode === 0) {
                effectiveRawDur = silencePlan.outputDurSec;
              } else {
                precutName = null;
              }
            }
          }
        }

        // Pre-export Preflight Gate for TIME02/TIME03 (enforces exact desktop/mobile caps before running WASM)
        if (sceneV2?.reverse?.enabled || sceneV2?.boomerang?.enabled) {
          const scenePreflight = runRenderPreflight({
            sceneCount: effectiveScenes.length,
            exportQuality: params.exportQuality,
            transitionMode: params.transitionMode,
            briefDeliveryMode: params.briefDeliveryMode,
            hasVeoLipSyncScene: isTalkingClip,
            v2: { sceneEffects: [sceneV2] },
            sceneSourceDurations: { [scene.sceneNumber]: effectiveRawDur },
          });
          if (!scenePreflight.canProceed) {
            throw new Error(
              scenePreflight.messages.find((m) => m.severity === "blocker")
                ?.message || "Vượt giới hạn an toàn Reverse/Boomerang."
            );
          }
        }

        if (precutName) {
          inputArgs.push("-i", precutName);
        } else {
          if (safeStart > 0) inputArgs.push("-ss", String(safeStart));
          if (Number.isFinite(manualDur) && manualDur > 0.5) {
            inputArgs.push("-t", String(manualDur));
          }
          inputArgs.push("-i", rawName);
        }
        const speedPlan = resolveSceneSpeedPlan({
          effectiveRawDurSec: effectiveRawDur,
          legacySpeed: scene.speed,
          legacySpeedProfile: scene.speedProfile,
          isVeoLipSync,
          keepNativeAudio,
          reverse: sceneV2?.reverse,
          boomerang: sceneV2?.boomerang,
          timeLapse: sceneV2?.timeLapse,
          speedCurve: sceneV2?.speedCurve,
          targetFps,
        });
        speedFactor = speedPlan.effectiveSpeed;
        baseOutDur = speedPlan.baseOutDurSec;
        muteSceneNativeAudio = speedPlan.muteNativeAudio;

        let postTrimSilenceIntervals:
          | Array<{ startSec: number; endSec: number }>
          | undefined;
        if (sceneV2?.freezeFrame?.enabled && isTalkingClip) {
          const rawSilenceIntervals =
            sceneV2.verifiedSilenceIntervals &&
              sceneV2.verifiedSilenceIntervals.length > 0
              ? sceneV2.verifiedSilenceIntervals
              : await detectSilenceIntervalsFromMediaUrl(scene.videoUrl);
          ctx.throwIfCancelled();
          postTrimSilenceIntervals = remapSilenceIntervalsAfterTrim(
            rawSilenceIntervals,
            {
              trimStartSec: safeStart,
              effectiveRawDurSec: effectiveRawDur,
              speedFactor: speedPlan.effectiveSpeed,
            }
          );
        }

        freezePlan = resolveFreezeFramePlan({
          freezeFrame: sceneV2?.freezeFrame,
          baseOutDurSec: baseOutDur,
          isVeoLipSync: isTalkingClip,
          verifiedSilenceIntervals: postTrimSilenceIntervals,
        });
        outDur = freezePlan.outDurSec;

        const reframeRes = buildCameraReframeFilter({
          cfg: sceneV2?.reframe,
          targetW,
          targetH,
        });
        const scaleCrop = reframeRes.applied && reframeRes.filter
          ? reframeRes.filter
          : exportOpts?.fitMode && exportOpts.fitMode !== "fill"
            ? buildAspectScaleFilter({
              targetW,
              targetH,
              fitMode: exportOpts.fitMode,
            })
            : `scale=${targetW}:${targetH}:force_original_aspect_ratio=increase,crop=${targetW}:${targetH}`;
        const stabilizeRes = buildCameraStabilizeFilter(sceneV2?.stabilize);
        const shakeRes = buildCameraShakeFilter({
          cfg: sceneV2?.shake,
          targetW,
          targetH,
          isVeoLipSync: isTalkingClip,
        });
        const stabPrefix = stabilizeRes.applied && stabilizeRes.filter
          ? `${stabilizeRes.filter},`
          : "";
        const cameraZoom = buildCameraZoomFilterExpr({
          targetW,
          targetH,
          clipDurationSec: baseOutDur,
          isVeoLipSync: isTalkingClip,
          keyframes: sceneV2?.keyframes,
          punchIn: sceneV2?.punchIn,
          smoothZoom: sceneV2?.smoothZoom,
          pan: sceneV2?.pan,
          tilt: sceneV2?.tilt,
        });

        const isReverseOrBoomerang =
          speedPlan.mode === "reverse" || speedPlan.mode === "boomerang";
        const isSegmentedSpeed =
          speedPlan.mode === "speed_curve" ||
          speedPlan.mode === "ramp_editorial";

        if (isReverseOrBoomerang) {
          const rbGraph = buildReverseBoomerangVideoGraph({
            inputLabel: `[pre_rb_${i}]`,
            outputLabel: `[rb_out_${i}]`,
            mode: speedPlan.mode as "reverse" | "boomerang",
            targetFps,
            sceneIndex: i,
          });
          const preRbChain = `[0:v]${tfPrefix}${stabPrefix}${scaleCrop}[pre_rb_${i}]`;
          if (freezePlan.active) {
            const freezeInputLabel = cameraZoom.filter
              ? `[pre_frz_${i}]`
              : `[rb_out_${i}]`;
            const camStage = cameraZoom.filter
              ? `[rb_out_${i}]${cameraZoom.filter}[pre_frz_${i}];`
              : "";
            const freezeGraph = buildFreezeFrameVideoGraph({
              inputLabel: freezeInputLabel,
              outputLabel: `[frz_out_${i}]`,
              plan: freezePlan,
              sceneIndex: i,
            });
            videoChain = `${preRbChain};${rbGraph};${camStage}${freezeGraph};[frz_out_${i}]fps=${targetFps}[bg0]`;
          } else {
            const postParts: string[] = [];
            if (cameraZoom.filter) postParts.push(cameraZoom.filter);
            postParts.push(`fps=${targetFps}`);
            videoChain = `${preRbChain};${rbGraph};[rb_out_${i}]${postParts.join(",")}[bg0]`;
          }
        } else if (isSegmentedSpeed) {
          const speedCurveGraph = buildSpeedCurveVideoGraph({
            inputLabel: `[pre_spd_${i}]`,
            outputLabel: `[spd_out_${i}]`,
            segments: speedPlan.segments,
            sceneIndex: i,
          });
          const preSpeedChain = `[0:v]${tfPrefix}${stabPrefix}${scaleCrop},settb=1/10000,setpts=PTS-STARTPTS[pre_spd_${i}]`;
          if (freezePlan.active) {
            const freezeInputLabel = cameraZoom.filter
              ? `[pre_frz_${i}]`
              : `[spd_out_${i}]`;
            const camStage = cameraZoom.filter
              ? `[spd_out_${i}]${cameraZoom.filter}[pre_frz_${i}];`
              : "";
            const freezeGraph = buildFreezeFrameVideoGraph({
              inputLabel: freezeInputLabel,
              outputLabel: `[frz_out_${i}]`,
              plan: freezePlan,
              sceneIndex: i,
            });
            videoChain = `${preSpeedChain};${speedCurveGraph};${camStage}${freezeGraph};[frz_out_${i}]fps=${targetFps}[bg0]`;
          } else {
            const postParts: string[] = [];
            if (cameraZoom.filter) postParts.push(cameraZoom.filter);
            postParts.push(`fps=${targetFps}`);
            videoChain = `${preSpeedChain};${speedCurveGraph};[spd_out_${i}]${postParts.join(",")}[bg0]`;
          }
        } else {
          const preFilters: string[] = [];
          if (cameraTransform.filter) {
            preFilters.push(cameraTransform.filter);
          }
          if (stabilizeRes.applied && stabilizeRes.filter) {
            preFilters.push(stabilizeRes.filter);
          }
          preFilters.push(scaleCrop);
          if (speedPlan.mode === "time_lapse") {
            preFilters.push(`setpts=(PTS-STARTPTS)/${speedPlan.effectiveSpeed}`);
          } else if (speedFactor !== 1) {
            preFilters.push(`setpts=(PTS-STARTPTS)/${speedFactor.toFixed(2)}`);
          } else if (
            freezePlan.active ||
            cameraZoom.appliedEffectId === "CAM12" ||
            shakeRes.applied
          ) {
            preFilters.push("setpts=PTS-STARTPTS");
          }
          if (cameraZoom.filter) {
            preFilters.push(cameraZoom.filter);
          }
          if (shakeRes.applied && shakeRes.filter) {
            preFilters.push(shakeRes.filter);
          }

          if (freezePlan.active) {
            const freezeGraph = buildFreezeFrameVideoGraph({
              inputLabel: `[pre_frz_${i}]`,
              outputLabel: `[frz_out_${i}]`,
              plan: freezePlan,
              sceneIndex: i,
            });
            videoChain = `[0:v]${preFilters.join(",")}[pre_frz_${i}];${freezeGraph};[frz_out_${i}]fps=${targetFps}[bg0]`;
          } else {
            preFilters.push(`fps=${targetFps}`);
            videoChain = `[0:v]${preFilters.join(",")}[bg0]`;
          }
        }
      }

      // Unified Color Grading stage ([bg0] -> [bgc]): COL01-21 (incl. P2.2 COL09, COL12-15)
      let curVideoLabel = "[bg0]";
      const colorGradingResult = buildColorGradingFilterChain({
        preset: params.colorPreset,
        colorV2: params.v2Config?.colorGrading,
        lutFilePathInMemfs: activeLutPathInMemfs,
        probedHdr: sceneProbedHdrForGrading,
        sceneNumber: scene.sceneNumber,
        inputLabel: "[bg0]",
        outputLabel: "[bgc]",
      });
      if (colorGradingResult.filterGraph) {
        videoChain = `${videoChain};${colorGradingResult.filterGraph}`;
        curVideoLabel = "[bgc]";
      }

      // Prepare overlay inputs & chains cleanly
      const extraInputArgs: string[] = [];
      const overlayChains: string[] = [];
      let nextInputIdx = 1;
      const sceneTempPngs: string[] = [];

      // P2.1 Masking & Multi-Layer Compositing (MASK01-08, MASK10-13; max 5 layers/scene)
      if (sceneV2?.compositing) {
        const compPlan = resolveSceneCompositingPlan({
          config: sceneV2.compositing,
          targetW,
          targetH,
          sceneDurSec: outDur,
        });
        if (compPlan.active) {
          const inputMap: CompositingFilterInputMap = { layerInputs: {} };

          const isLikelyImageUrl = (url: string, hint?: "image" | "video"): boolean => {
            if (hint === "image") return true;
            if (hint === "video") return false;
            return /\.(png|jpe?g|webp|gif)(\?.*)?$/i.test(url) || url.startsWith("__");
          };

          // 1. Subject Mask inputs (MASK11 / MASK12 / MASK13)
          if (compPlan.subjectMask) {
            const sm = compPlan.subjectMask;
            const smMaskName = sc(`sm_mask_${i}.png`);
            if (sm.maskUrl === "__procedural_koc__") {
              const maskBytes = await renderProceduralSubjectMaskPng({
                width: targetW,
                height: targetH,
              });
              await ffmpeg.writeFile(smMaskName, maskBytes);
            } else {
              await ffmpeg.writeFile(smMaskName, await fetchFile(sm.maskUrl));
            }
            sceneTempPngs.push(smMaskName);
            extraInputArgs.push("-loop", "1", "-t", outDur.toFixed(2), "-i", smMaskName);
            inputMap.subjectMaskIdx = nextInputIdx++;

            if (sm.mode === "bg_replace" && sm.replacementBgUrl) {
              const bgName = sc(`sm_bg_${i}.dat`);
              if (sm.replacementBgUrl === "__solid_studio__") {
                const bgBytes = await renderSolidStudioBackgroundPng({
                  width: targetW,
                  height: targetH,
                });
                await ffmpeg.writeFile(bgName, bgBytes);
                extraInputArgs.push("-loop", "1", "-t", outDur.toFixed(2), "-i", bgName);
              } else {
                await ffmpeg.writeFile(bgName, await fetchFile(sm.replacementBgUrl));
                if (isLikelyImageUrl(sm.replacementBgUrl)) {
                  extraInputArgs.push("-loop", "1", "-t", outDur.toFixed(2), "-i", bgName);
                } else {
                  extraInputArgs.push("-stream_loop", "-1", "-t", outDur.toFixed(2), "-i", bgName);
                }
              }
              sceneTempPngs.push(bgName);
              inputMap.replacementBgIdx = nextInputIdx++;
            } else if (sm.mode === "text_behind" && sm.behindText?.trim()) {
              const txtName = sc(`sm_txt_${i}.png`);
              const txtBytes = await renderTextBehindSubjectPng({
                width: targetW,
                height: targetH,
                text: sm.behindText,
                color: sm.behindTextColor,
                yPct: sm.behindTextYPct,
              });
              await ffmpeg.writeFile(txtName, txtBytes);
              sceneTempPngs.push(txtName);
              extraInputArgs.push("-loop", "1", "-t", outDur.toFixed(2), "-i", txtName);
              inputMap.textBehindIdx = nextInputIdx++;
            }
          }

          // 2. Multi-Layer Stack inputs (MASK01-04 PiP, MASK06 Chroma Key, MASK08 Blend, MASK10 Double Exposure)
          for (let lIdx = 0; lIdx < compPlan.layers.length; lIdx++) {
            const layer = compPlan.layers[lIdx];
            const mediaName = sc(`comp_m_${i}_${lIdx}.dat`);
            await ffmpeg.writeFile(mediaName, await fetchFile(layer.sourceUrl));
            sceneTempPngs.push(mediaName);

            const isImg = isLikelyImageUrl(layer.sourceUrl, layer.sourceMediaType);
            if (isImg) {
              extraInputArgs.push("-loop", "1", "-t", outDur.toFixed(2), "-i", mediaName);
            } else {
              extraInputArgs.push("-stream_loop", "-1", "-t", outDur.toFixed(2), "-i", mediaName);
            }
            const mediaIdx = nextInputIdx++;
            let maskIdx: number | undefined;

            if (layer.kind === "pip") {
              const maskName = sc(`comp_k_${i}_${lIdx}.png`);
              const maskBytes = await renderShapeMaskPng({
                width: layer.pixelBounds.w,
                height: layer.pixelBounds.h,
                shape: layer.maskShape ?? "rounded_rect",
                cornerRadiusPct: layer.cornerRadiusPct,
                featherPx: layer.featherPx,
              });
              await ffmpeg.writeFile(maskName, maskBytes);
              sceneTempPngs.push(maskName);
              extraInputArgs.push("-loop", "1", "-t", outDur.toFixed(2), "-i", maskName);
              maskIdx = nextInputIdx++;
            }

            inputMap.layerInputs[layer.id] = { mediaIdx, maskIdx };
          }

          const compGraph = buildSceneCompositingFilterGraph({
            plan: compPlan,
            baseVideoLabel: curVideoLabel,
            outputLabel: `[bg_comp_${i}]`,
            targetW,
            targetH,
            targetFps,
            inputMap,
          });
          if (compGraph.filterParts.length > 0) {
            overlayChains.push(...compGraph.filterParts);
            curVideoLabel = compGraph.outputLabel;
          }
        }
      }

      const typoV2 = params.v2Config?.typography;
      const hasWatermark = Boolean(
        params.enableWatermark && params.watermarkText?.trim()
      );

      // (a) Text Hook / Scene Overlay with Timing (locked to TOP ~16% when Auto-Caption is ON to prevent overlap!)
      const hookStr =
        params.textTimingMode !== "hidden" ? scene.overlayText.trim() : "";

      // TXT01 (Word-by-word) / TXT03 (Karaoke) vs legacy 3-chunk Auto-Caption
      const useWordCaptions = Boolean(
        typoV2?.wordCaptions?.enabled && params.enableAutoCaption && scene.voiceText?.trim()
      );
      const wordCaptionSteps = useWordCaptions
        ? buildWordCaptionSteps({
          text: scene.voiceText!,
          sceneDurSec: baseOutDur,
          config: typoV2!.wordCaptions!,
          sceneNumber: scene.sceneNumber,
          isFirstScene: i === 0,
        })
        : [];
      const rawCaptionChunks =
        !useWordCaptions && params.enableAutoCaption && scene.voiceText?.trim()
          ? splitVietnameseCaptions(scene.voiceText, baseOutDur)
          : [];
      const captionChunks = freezePlan.active
        ? rawCaptionChunks.map((c) => ({
          ...c,
          startSec: mapSceneTimeWithFreeze(c.startSec, freezePlan),
          endSec: mapSceneTimeWithFreeze(c.endSec, freezePlan),
        }))
        : rawCaptionChunks;
      const mappedWordSteps = freezePlan.active
        ? wordCaptionSteps.map((s) => ({
          ...s,
          startSec: mapSceneTimeWithFreeze(s.startSec, freezePlan),
          endSec: mapSceneTimeWithFreeze(s.endSec, freezePlan),
        }))
        : wordCaptionSteps;
      const hasAnyCaption = captionChunks.length > 0 || mappedWordSteps.length > 0;
      const effectiveHookPos: AutoEditTextPosition =
        hasAnyCaption ? "top" : params.textPosition;

      if (hookStr) {
        const hookEnd =
          params.textTimingMode === "hook_3_5s"
            ? Number(Math.min(3.5, outDur).toFixed(2))
            : Number(outDur.toFixed(2));
        const animCfg = typoV2?.animation;
        const isTypewriter = Boolean(
          animCfg?.enabled && animCfg.mode === "typewriter"
        );

        if (isTypewriter) {
          // TXT04: 4-6 progressive word-step PNGs (zero per-pixel geq overhead, 100% FFmpeg 5.1.4 WASM safe)
          const steps = buildTypewriterStepTexts(hookStr, 5);
          const revealDur = Math.min(1.5, hookEnd * 0.65);
          const stepDur = steps.length > 1 ? revealDur / (steps.length - 1) : hookEnd;
          for (let sIdx = 0; sIdx < steps.length; sIdx++) {
            const st = Number((sIdx * stepDur).toFixed(3));
            const en =
              sIdx === steps.length - 1
                ? hookEnd
                : Number(((sIdx + 1) * stepDur).toFixed(3));
            const twName = sc(`hook_tw_${i}_${sIdx}.png`);
            const twPng = await renderVietnameseOverlayPng({
              text: steps[sIdx],
              width: targetW,
              height: targetH,
              preset: params.textPreset,
              position: effectiveHookPos,
              highlight: typoV2?.keywordHighlight,
              safeArea: typoV2?.safeArea,
              gradient: typoV2?.gradient,
              styleOverrides: typoV2?.styleOverrides,
              hasWatermark,
              hasAutoCaption: hasAnyCaption,
            });
            await ffmpeg.writeFile(twName, twPng);
            sceneTempPngs.push(twName);
            const inIdx = nextInputIdx++;
            const outLbl = `[ov_htw_${i}_${sIdx}]`;
            extraInputArgs.push("-i", twName);
            overlayChains.push(
              `${curVideoLabel}[${inIdx}:v]overlay=0:0:enable='between(t,${st},${en})'${outLbl}`
            );
            curVideoLabel = outLbl;
          }
        } else {
          const hookName = sc(`hook_${i}.png`);
          const hookPng = await renderVietnameseOverlayPng({
            text: hookStr,
            width: targetW,
            height: targetH,
            preset: params.textPreset,
            position: effectiveHookPos,
            highlight: typoV2?.keywordHighlight,
            safeArea: typoV2?.safeArea,
            gradient: typoV2?.gradient,
            styleOverrides: typoV2?.styleOverrides,
            hasWatermark,
            hasAutoCaption: hasAnyCaption,
          });
          await ffmpeg.writeFile(hookName, hookPng);
          sceneTempPngs.push(hookName);

          const inIdx = nextInputIdx++;
          const outLbl = `[ov_h_${i}]`;

          const fadePlan = buildTextOverlayFadeFilter({
            durationSec: hookEnd,
            enableFadeIn: params.enableTextFadeIn,
            enableFadeOut: Boolean(typoV2?.fadeOut?.enabled),
            fadeOutDurSec: typoV2?.fadeOut?.durationSec,
          });
          const animExpr = buildTextAnimationOverlayExpr({
            config: animCfg,
            startSec: 0,
            endSec: hookEnd,
            targetW,
            targetH,
          });

          const needsLoop = fadePlan.needsLoopInput || animExpr.needsLoop;
          if (needsLoop) {
            extraInputArgs.push("-loop", "1", "-t", String(hookEnd), "-i", hookName);
            const preParts: string[] = [];
            if (animExpr.preOverlayFilter) preParts.push(animExpr.preOverlayFilter);
            if (fadePlan.filter && !animExpr.preOverlayFilter?.includes("fade=")) {
              preParts.push(fadePlan.filter);
            }
            const ovX = animExpr.overlayX;
            const ovY = animExpr.overlayY;
            if (preParts.length > 0) {
              const fadeLbl = `[hf_${i}]`;
              overlayChains.push(
                `[${inIdx}:v]${preParts.join(",")}${fadeLbl};${curVideoLabel}${fadeLbl}overlay=x='${ovX}':y='${ovY}':enable='between(t,0,${hookEnd})':eof_action=pass${outLbl}`
              );
            } else {
              overlayChains.push(
                `${curVideoLabel}[${inIdx}:v]overlay=x='${ovX}':y='${ovY}':enable='between(t,0,${hookEnd})':eof_action=pass${outLbl}`
              );
            }
          } else {
            extraInputArgs.push("-i", hookName);
            overlayChains.push(
              `${curVideoLabel}[${inIdx}:v]overlay=0:0:enable='between(t,0,${hookEnd})'${outLbl}`
            );
          }
          curVideoLabel = outLbl;
        }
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

      // (c) Auto-Caption: either TXT01/TXT03 Word-by-Word/Karaoke OR legacy 2-3 chunks strictly locked to BOTTOM (~76%)
      if (mappedWordSteps.length > 0) {
        const isKaraoke = typoV2?.wordCaptions?.mode === "karaoke";
        const karaokeColor = typoV2?.wordCaptions?.highlightColor || "#fde047";
        for (let wIdx = 0; wIdx < mappedWordSteps.length; wIdx++) {
          const step = mappedWordSteps[wIdx];
          const wName = sc(`wcap_${i}_${wIdx}.png`);
          const wPng = await renderVietnameseOverlayPng({
            text: step.displayText,
            width: targetW,
            height: targetH,
            preset: params.textPreset === "fashion_serif" ? "tiktok_pill" : params.textPreset,
            position: "bottom",
            compactCaption: true,
            highlight: isKaraoke ? undefined : typoV2?.keywordHighlight,
            karaokeActiveWordCount: isKaraoke ? step.activeWordIndexEnd : undefined,
            karaokeColor: isKaraoke ? karaokeColor : undefined,
            safeArea: typoV2?.safeArea,
            gradient: typoV2?.gradient,
            styleOverrides: typoV2?.styleOverrides,
            hasWatermark,
            hasAutoCaption: true,
          });
          await ffmpeg.writeFile(wName, wPng);
          sceneTempPngs.push(wName);
          const inIdx = nextInputIdx++;
          const outLbl = `[ov_wc_${i}_${wIdx}]`;
          extraInputArgs.push("-i", wName);
          overlayChains.push(
            `${curVideoLabel}[${inIdx}:v]overlay=0:0:enable='between(t,${step.startSec},${step.endSec})'${outLbl}`
          );
          curVideoLabel = outLbl;
        }
      } else {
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
            highlight: typoV2?.keywordHighlight,
            safeArea: typoV2?.safeArea,
            gradient: typoV2?.gradient,
            styleOverrides: typoV2?.styleOverrides,
            hasWatermark,
            hasAutoCaption: captionChunks.length > 0,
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
      }

      // (c2) TXT14: Product Information Card strictly from real DB `products` fields on Scene 1
      if (i === 0 && typoV2?.productCard?.enabled && params.productInfo) {
        const cardPng = await renderProductInfoCardPng({
          width: targetW,
          height: targetH,
          product: params.productInfo,
          config: typoV2.productCard,
          safeAreaEnabled: Boolean(typoV2.safeArea?.enabled),
          hasTopHook: Boolean(hookStr && effectiveHookPos === "top"),
          hasAutoCaption: hasAnyCaption,
        });
        if (cardPng) {
          const cardName = sc(`prodcard_${i}.png`);
          await ffmpeg.writeFile(cardName, cardPng);
          sceneTempPngs.push(cardName);
          const cardStart = Math.max(0, Math.min(outDur - 0.3, typoV2.productCard.startSec ?? 0.4));
          const cardEnd = Math.min(
            outDur,
            cardStart + Math.max(1.0, Math.min(6.0, typoV2.productCard.durationSec ?? 3.6))
          );
          const inIdx = nextInputIdx++;
          const outLbl = `[ov_pcard_${i}]`;
          extraInputArgs.push("-i", cardName);
          overlayChains.push(
            `${curVideoLabel}[${inIdx}:v]overlay=0:0:enable='between(t,${cardStart.toFixed(2)},${cardEnd.toFixed(2)})'${outLbl}`
          );
          curVideoLabel = outLbl;
        }
      }

      // (c3) TXT13: Animated CTA cart pill in final 2.5-3.0s on the last scene
      if (i === effectiveScenes.length - 1 && typoV2?.animatedCta?.enabled) {
        const ctaExpr = buildAnimatedCtaOverlayExpr({
          totalDurSec: outDur,
          config: typoV2.animatedCta,
        });
        if (ctaExpr.active) {
          const ctaPng = await renderAnimatedCtaPng({
            width: targetW,
            height: targetH,
            text: typoV2.animatedCta.text?.trim() || "Chốt ngay giỏ hàng ↓",
            safeAreaEnabled: Boolean(typoV2.safeArea?.enabled),
            hasAutoCaption: hasAnyCaption,
            hasWatermark,
          });
          const ctaName = sc(`cta_${i}.png`);
          await ffmpeg.writeFile(ctaName, ctaPng);
          sceneTempPngs.push(ctaName);
          const inIdx = nextInputIdx++;
          const outLbl = `[ov_cta_${i}]`;
          extraInputArgs.push("-i", ctaName);
          overlayChains.push(
            `${curVideoLabel}[${inIdx}:v]overlay=x=0:y='${ctaExpr.overlayY}':enable='between(t,${ctaExpr.startSec},${ctaExpr.endSec})'${outLbl}`
          );
          curVideoLabel = outLbl;
        }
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

      // (e) TXT12: Built-in Canvas Animated Stickers (max 3/scene, safe-area clamped)
      const sceneStickers = (typoV2?.stickers ?? [])
        .filter(
          (st) =>
            st.enabled &&
            ((st.sceneNumber ?? effectiveScenes[0]?.sceneNumber ?? 1) ===
              scene.sceneNumber ||
              (st.sceneNumber === 0 && i === 0))
        )
        .slice(0, MAX_STICKERS_PER_SCENE);
      for (let sIdx = 0; sIdx < sceneStickers.length; sIdx++) {
        const st = sceneStickers[sIdx];
        const stPng = await renderAnimatedStickerPng({
          presetId: st.presetId,
          customLabel: st.customLabel,
          sizePx: st.sizePx,
        });
        const stName = sc(`stk_${i}_${sIdx}.png`);
        await ffmpeg.writeFile(stName, stPng);
        sceneTempPngs.push(stName);
        const inIdx = nextInputIdx++;
        const outLbl = `[ov_stk_${i}_${sIdx}]`;
        extraInputArgs.push("-loop", "1", "-t", outDur.toFixed(2), "-i", stName);
        const stFilter = buildStickerOverlayFilter({
          config: st,
          baseLabel: curVideoLabel,
          stickerInputIdx: inIdx,
          outputLabel: outLbl,
          targetW,
          targetH,
          sceneDurSec: outDur,
        });
        overlayChains.push(stFilter.filter);
        curVideoLabel = outLbl;
      }

      // (f) TXT15: Horizontal Scrolling Text Marquee (safe-area aware, 0 text clipping)
      if (typoV2?.marquee?.enabled && typoV2.marquee.text?.trim()) {
        const marq = await renderMarqueeStripPng({
          text: typoV2.marquee.text,
          targetW,
          targetH,
          textColor: typoV2.marquee.textColor,
          bgColor: typoV2.marquee.bgColor,
        });
        const marqName = sc(`marq_${i}.png`);
        await ffmpeg.writeFile(marqName, marq.png);
        sceneTempPngs.push(marqName);
        const inIdx = nextInputIdx++;
        const outLbl = `[ov_marq_${i}]`;
        extraInputArgs.push("-loop", "1", "-t", outDur.toFixed(2), "-i", marqName);
        const marqFilter = buildMarqueeOverlayFilter({
          config: typoV2.marquee,
          stripWidth: marq.stripWidth,
          stripHeight: marq.stripHeight,
          baseLabel: curVideoLabel,
          marqueeInputIdx: inIdx,
          outputLabel: outLbl,
          targetW,
          targetH,
          sceneDurSec: outDur,
        });
        overlayChains.push(marqFilter.filter);
        curVideoLabel = outLbl;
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
        ...rateExtraArgs,
        "-metadata:s:v:0",
        "rotate=0",
      ];

      if (keepNativeAudio) {
        if (useKenBurns || muteSceneNativeAudio) {
          // Static image or muted TIME05/TIME06 clip: synthesize exact-length silent AAC via anullsrc directly
          const nullIdx = nextInputIdx;
          const silentAudioCode = await ffmpeg.exec([
            ...inputArgs,
            ...extraInputArgs,
            "-f",
            "lavfi",
            "-t",
            Math.max(0.4, outDur).toFixed(2),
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
          if (silentAudioCode !== 0) {
            throw new Error(
              `Chuẩn hóa cảnh SC-0${scene.sceneNumber}${useKenBurns ? " (Ken Burns)" : ""} thất bại (mã FFmpeg ${silentAudioCode}).`
            );
          }
        } else {
          const tempoFilter =
            speedFactor !== 1 && speedFactor >= 0.5 && speedFactor <= 2.0
              ? `atempo=${speedFactor.toFixed(2)},`
              : "";
          const audioGraph = buildFreezeFrameAudioGraph({
            inputStream: "[0:a]",
            outputLabel: "[aout]",
            tempoFilter,
            plan: freezePlan,
            sceneIndex: i,
          });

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
              Math.max(0.4, outDur).toFixed(2),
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

      // Immediately release raw clip / precut / Ken Burns source image & temporary PNGs from WASM RAM
      // (Keep rawName until J/L-Cut audio build ONLY when J/L-Cut is requested)
      if (rawName && !hasAnyJLCutRequest) {
        await ffmpeg.deleteFile(rawName).catch(() => { });
      }
      if (precutName) {
        await ffmpeg.deleteFile(precutName).catch(() => { });
      }
      if (kbImgName) {
        await ffmpeg.deleteFile(kbImgName).catch(() => { });
      }
      for (const p of sceneTempPngs) {
        await ffmpeg.deleteFile(p).catch(() => { });
      }

      // REN02: Store normalized scene MP4 into local IndexedDB cache (0 R2 upload)
      if (sceneCacheKey && !hasAnyJLCutRequest) {
        try {
          const normRaw = await ffmpeg.readFile(normName);
          const normBytes =
            typeof normRaw === "string"
              ? new TextEncoder().encode(normRaw)
              : new Uint8Array(normRaw);
          await localMediaCache.set(sceneCacheKey, normBytes, "norm_scene");
        } catch {
          // Non-fatal: cache storage failure never blocks render
        }
      }

      normalizedFiles.push(normName);
      normalizedDurations.push(Math.max(0.4, outDur));
      sceneRawMetas.push({
        sceneNumber: scene.sceneNumber,
        rawName: hasAnyJLCutRequest ? rawName : null,
        rawDurationSec: rawDuration,
        sourceStartSec: safeStart,
        sourceEndSec,
        hasAudio: Boolean(keepNativeAudio && !muteSceneNativeAudio && !useKenBurns),
        isVeoLipSync: Boolean(
          scene.speakingMode === "veo_lip_sync" ||
          params.briefDeliveryMode === "veo_talking_head"
        ),
        effectiveSpeed: speedFactor,
        jCutLeadSec: sceneV2?.jCutLeadSec ?? 0,
        lCutTailSec: sceneV2?.lCutTailSec ?? 0,
      });
      sceneSpeakingFlags.push(isSceneSpeaking);
    }

    // Audio assets & Unified 5-Track Mixer helpers (shared between Unified xfade pass & Pass 3 fallback/cut)
    const audioMixerV2 = params.v2Config?.audioMixer;
    const ambienceCfg = audioMixerV2?.ambience;
    const hasVoice = muteOutput ? false : Boolean(audioConfig.voiceoverAudioUrl);
    const hasMusic = muteOutput ? false : Boolean(audioConfig.musicFile || audioConfig.bgmTrackUrl);
    const hasAmbienceSource = muteOutput
      ? false
      : Boolean(
        ambienceCfg?.enabled &&
        (audioConfig.ambienceFile ||
          (ambienceCfg.url && ambienceCfg.url.trim().length > 0))
      );
    const bgmBaseVol = Math.max(0, Math.min(1, audioConfig.bgmVolumePct / 100));
    const trackStates = resolveEffectiveTrackStates({
      tracks: audioMixerV2?.tracks,
      hasVoice,
      bgmVolumePct: audioConfig.bgmVolumePct,
    });
    const useVoice = hasVoice && trackStates.voice.audible;
    const useMusic =
      hasMusic &&
      (bgmBaseVol > 0.01 || Boolean(audioMixerV2?.ducking?.enabled)) &&
      trackStates.bgm.audible;
    const useAmbience = hasAmbienceSource && trackStates.ambience.audible;
    let voiceLoaded = false;
    let bgmLoaded = false;
    let ambienceLoaded = false;
    let sfxLoaded = false;

    const ensureAudioFiles = async (needSfx: boolean) => {
      ctx.throwIfCancelled();
      if (useVoice && audioConfig.voiceoverAudioUrl && !voiceLoaded) {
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
      if (useAmbience && !ambienceLoaded) {
        report("Đang tải âm nền Ambience/ASMR...", params.scenes.length, "Nạp âm thanh");
        const ambBytes = audioConfig.ambienceFile
          ? await fetchFile(audioConfig.ambienceFile)
          : await fetchFile(ambienceCfg!.url!);
        await ffmpeg.writeFile(ambienceMp3Name, ambBytes);
        ambienceLoaded = true;
      }
      if (needSfx && trackStates.sfx.audible && !sfxLoaded) {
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
        scenes: effectiveScenes.map((s, idx) => ({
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

      if (
        effectiveTransition !== "cut" &&
        normalizedFiles.length >= 2 &&
        !hasAnyPostStitchSmartEdit
      ) {
        report(
          `Đang ghép chuyển cảnh mượt (${effectiveTransition}) + trộn âm thanh 1 pass (~${Math.round(normalizedDurations.reduce((a, b) => a + b, 0))}s)...`,
          params.scenes.length,
          `Ghép ${effectiveTransition}`
        );
        // Technical Safeguard #2: warm_flash maps to fadewhite (NEVER nonexistent fadeorange!) + warm gradient PNG
        const xfadeName = resolveXfadeTransitionName(effectiveTransition) || "dissolve";
        const perCutPlan = resolvePerCutTransitionsPlan({
          sceneNumbers: effectiveScenes.map((s) => s.sceneNumber),
          sceneDurations: normalizedDurations,
          transitionMode: effectiveTransition,
          transitionsV2: params.v2Config?.transitions,
        });
        const xfadeInputs: string[] = [];
        for (const f of normalizedFiles) xfadeInputs.push("-i", f);

        const videoFilterParts: string[] = [];
        let prevVLabel = "[0:v]";
        cutOffsetsSec.length = 0;

        for (let i = 1; i < normalizedFiles.length; i++) {
          const cut = perCutPlan.cuts[i - 1];
          const cutDur = cut?.videoOverlapSec ?? (effectiveTransition === "warm_flash" ? 0.3 : 0.35);
          const offset = cut?.videoOffsetSec ?? 0.1;
          cutOffsetsSec.push(offset);
          const outVLabel =
            i === normalizedFiles.length - 1 ? "[vxfade]" : `[vx${i}]`;
          const xfadeSegment =
            buildXfadeFilterSegment({
              mode: effectiveTransition,
              durationSec: cutDur,
              offsetSec: offset,
            }) || `xfade=transition=${xfadeName}:duration=${cutDur.toFixed(3)}:offset=${offset.toFixed(3)}`;
          videoFilterParts.push(
            `${prevVLabel}[${i}:v]${xfadeSegment}${outVLabel}`
          );
          prevVLabel = outVLabel;
        }

        const audioTransitionGraph = keepNativeAudio
          ? buildAnchoredTransitionAudioGraph({
            plan: perCutPlan,
            sceneCount: normalizedFiles.length,
            outputLabel: "[anat_xf]",
          })
          : { filterParts: [], outputLabel: "[anat_xf]" };
        const audioFilterParts = audioTransitionGraph.filterParts;

        const useXfadeSfx =
          !muteOutput &&
          audioConfig.autoSfxMode !== "none" &&
          cutOffsetsSec.length > 0 &&
          trackStates.sfx.audible;
        await ensureAudioFiles(useXfadeSfx);

        let xfadeCode = 1;
        try {
          const hasWarmLeak =
            effectiveTransition === "warm_flash" && cutOffsetsSec.length > 0;
          const filterParts: string[] = [...videoFilterParts];
          let nextXfadeInputIdx = normalizedFiles.length;
          let curXfadeVideoLabel = "[vxfade]";

          if (hasWarmLeak) {
            const leakPng = await renderWarmLightLeakPng(targetW, targetH);
            await ffmpeg.writeFile(warmLeakPngName, leakPng);
            const leakInputIdx = nextXfadeInputIdx++;
            xfadeInputs.push("-i", warmLeakPngName);
            const enableExpr = cutOffsetsSec
              .map(
                (o) =>
                  `between(t,${Math.max(0, o - 0.12).toFixed(2)},${(o + 0.28).toFixed(2)})`
              )
              .join("+");
            filterParts.push(
              `${curXfadeVideoLabel}[${leakInputIdx}:v]overlay=0:0:enable='${enableExpr}'[vx_leak]`
            );
            curXfadeVideoLabel = "[vx_leak]";
          }

          // Static "Xu 1m67 Phối Đồ" brand logo overlay AFTER xfade & warm_flash (stays fixed through transitions!)
          if (useBrandLogo) {
            await ensureBrandLogoLoaded();
            const logoInputIdx = nextXfadeInputIdx++;
            xfadeInputs.push("-i", brandLogoPngName);
            filterParts.push(
              `[${logoInputIdx}:v]scale=${brandLogoPlacement.size}:${brandLogoPlacement.size}:flags=lanczos[xu_lg]`,
              `${curXfadeVideoLabel}[xu_lg]overlay=${brandLogoPlacement.x}:${brandLogoPlacement.y}:format=auto,format=yuv420p[vfinal]`
            );
          } else {
            filterParts.push(`${curXfadeVideoLabel}format=yuv420p[vfinal]`);
          }

          // Unified 5-track audio mix inside the exact same xfade pass (zero extra re-encode or mux pass!)
          const estXfadeDur = Math.max(1, perCutPlan.totalDurationSec);
          const xfadeSpeakingWindows: Array<[number, number]> = [];
          for (let i = 0; i < normalizedDurations.length; i++) {
            if (sceneSpeakingFlags[i]) {
              xfadeSpeakingWindows.push([
                perCutPlan.sceneProjectStartsSec[i] ?? 0,
                perCutPlan.sceneProjectEndsSec[i] ?? estXfadeDur,
              ]);
            }
          }

          const nativeXfadeActive = keepNativeAudio && trackStates.native.audible;
          if (nativeXfadeActive) {
            filterParts.push(...audioFilterParts);
          }

          const xfadeMix = buildUnifiedAudioMixGraph({
            startInputIdx: nextXfadeInputIdx,
            timelineDurationSec: estXfadeDur,
            totalScenes: normalizedDurations.length,
            speakingWindows: xfadeSpeakingWindows,
            cutOffsetsSec: useXfadeSfx ? cutOffsetsSec : [],
            nativeInputLabel: nativeXfadeActive ? audioTransitionGraph.outputLabel : null,
            voiceFileName: useVoice && voiceLoaded ? voiceMp3Name : null,
            bgmFileName: useMusic && bgmLoaded ? bgmMp3Name : null,
            bgmVolumePct: audioConfig.bgmVolumePct,
            ambienceFileName:
              useAmbience && ambienceLoaded ? ambienceMp3Name : null,
            sfxFileName: useXfadeSfx && sfxLoaded ? sfxMp3Name : null,
            enableDynamicDucking: audioConfig.enableDynamicDucking,
            audioMixerV2,
            hasVeoLipSyncScene,
            briefDeliveryMode: params.briefDeliveryMode,
          });
          xfadeInputs.push(...xfadeMix.extraInputs);
          filterParts.push(...xfadeMix.filterChains);
          const unifiedAudioMapLabel = xfadeMix.outputLabel;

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

    // 3. Post-Stitch Smart Editing (CUT03/04 J/L-Cut, CUT09 Insert, CUT05/06/07 Cutaway/B-roll/Reaction) + Final Audio Mixing + CUT10 Loop
    if (!xfadeUnifiedDone) {
      let currentTimelineDur = Math.max(
        1,
        Number(normalizedDurations.reduce((a, b) => a + b, 0).toFixed(2))
      );
      let currentSpeakingWindows = buildSpeakingWindows(0);
      let currentCutOffsets = [...cutOffsetsSec];

      // 3a. CUT03 (J-Cut) & CUT04 (L-Cut): Build handle-clamped extended native audio track if active
      let hasJlNativeAudio = false;
      if (hasAnyJLCutRequest && trackStates.native.audible) {
        const jlTimelineMap = buildProjectTimelineMap({
          scenes: sceneRawMetas.map((m) => ({
            sceneNumber: m.sceneNumber,
            rawDurationSec: m.rawDurationSec,
            trimStartSec: m.sourceStartSec,
            trimDurationSec: Math.max(0.5, m.sourceEndSec - m.sourceStartSec),
            speed: m.effectiveSpeed,
            speedProfile: "normal",
            speakingMode: m.isVeoLipSync ? "veo_lip_sync" : "silent_broll",
            hasAudioStream: m.hasAudio,
            jCutLeadSec: m.jCutLeadSec,
            lCutTailSec: m.lCutTailSec,
          })),
          briefDeliveryMode: params.briefDeliveryMode,
          transitionMode: "cut",
          keepNativeAudio,
        });

        const jlInputs: string[] = [];
        const jlSpecs: JLCutSceneAudioSpec[] = [];
        let jlIdx = 0;
        let projCursor = 0;
        for (let idx = 0; idx < sceneRawMetas.length; idx++) {
          const m = sceneRawMetas[idx];
          const dur = normalizedDurations[idx] ?? 4;
          const mapped = jlTimelineMap.scenes[idx];
          if (m.rawName && m.hasAudio) {
            jlInputs.push("-i", m.rawName);
            jlSpecs.push({
              sceneNumber: m.sceneNumber,
              inputIdx: jlIdx,
              sourceStartSec: m.sourceStartSec,
              sourceEndSec: m.sourceEndSec,
              rawDurationSec: m.rawDurationSec,
              projectStartSec: Number(projCursor.toFixed(3)),
              projectEndSec: Number((projCursor + dur).toFixed(3)),
              effectiveJCutLeadSec: mapped?.effectiveJCutLeadSec ?? 0,
              effectiveLCutTailSec: mapped?.effectiveLCutTailSec ?? 0,
              hasAudio: m.hasAudio,
              isVeoLipSync: m.isVeoLipSync,
              effectiveSpeed: m.effectiveSpeed,
            });
            jlIdx++;
          }
          projCursor += dur;
        }

        const jlGraph = buildJLCutAudioGraph({
          scenes: jlSpecs,
          totalProjectDurationSec: currentTimelineDur,
          outputLabel: "[ajl_out]",
        });
        if (jlGraph.active && jlGraph.outputLabel) {
          report(
            "Đang dựng audio J/L-Cut (khóa handle nguồn & đồng bộ khẩu hình)...",
            effectiveScenes.length,
            "J/L-Cut Audio"
          );
          const jlCode = await ffmpeg.exec([
            ...jlInputs,
            "-filter_complex",
            jlGraph.filterChains.join(";"),
            "-map",
            jlGraph.outputLabel,
            "-c:a",
            "aac",
            "-ar",
            "44100",
            "-ac",
            "2",
            "-b:a",
            "128k",
            jlNativeName,
          ]);
          if (jlCode === 0) {
            hasJlNativeAudio = true;
          }
        }
        // Release raw files kept for J/L-Cut immediately
        for (const m of sceneRawMetas) {
          if (m.rawName) {
            await ffmpeg.deleteFile(m.rawName).catch(() => { });
          }
        }
      }

      // Materialize stitched base file when CUT09 inserts or CUT05/06/07 overlays are active
      const insertPlan = resolveInsertShotsPlan({
        insertShots: smartEditingV2?.insertShots,
        baseTimelineDurSec: currentTimelineDur,
      });
      const prelimOverlayPlan = buildVisualOverlayLayersPlan({
        cutaways: smartEditingV2?.cutaways,
        brollOverlays: smartEditingV2?.brollOverlays,
        timelineDurationSec: insertPlan.newTotalDurSec,
      });

      const needsVideoMaterialize =
        insertPlan.inserts.length > 0 || prelimOverlayPlan.layers.length > 0;
      let currentVideoInputArgs = [...stitchedInputArgs];
      let reactionAudioReady = false;

      if (needsVideoMaterialize) {
        const stitchedBaseName = sc("stitched_base.mp4");
        const matCode = await ffmpeg.exec([
          ...stitchedInputArgs,
          "-c",
          "copy",
          stitchedBaseName,
        ]);
        if (matCode !== 0) {
          throw new Error(`Chuẩn bị timeline ghép thất bại (mã FFmpeg ${matCode}).`);
        }
        currentVideoInputArgs = ["-i", stitchedBaseName];

        // 3b. CUT09 (Insert Shot): Splice inserts into timeline, extending duration & shifting downstream markers
        if (insertPlan.inserts.length > 0) {
          report(
            `Đang chèn ${insertPlan.inserts.length} Insert Shot (CUT09)...`,
            effectiveScenes.length,
            "Chèn Insert Shot"
          );
          const insInputs: string[] = [...currentVideoInputArgs];
          const insTempFiles: string[] = [];
          for (let k = 0; k < insertPlan.inserts.length; k++) {
            const ins = insertPlan.inserts[k];
            const insFile = sc(`insert_${k}.mp4`);
            insTempFiles.push(insFile);
            await ffmpeg.writeFile(insFile, await fetchFile(ins.sourceUrl));
            if (ins.sourceStartSec > 0) {
              insInputs.push("-ss", String(ins.sourceStartSec));
            }
            insInputs.push("-t", String(ins.durationSec), "-i", insFile);
          }
          const spliceGraph = buildInsertSpliceFilterGraph({
            inserts: insertPlan.inserts,
            baseTimelineDurSec: currentTimelineDur,
            baseHasAudio: keepNativeAudio,
            firstInsertInputIdx: 1,
            targetW,
            targetH,
            targetFps,
          });
          if (spliceGraph.filterGraph) {
            const stitchedInsName = sc("stitched_ins.mp4");
            const insCode = await ffmpeg.exec([
              ...insInputs,
              "-filter_complex",
              spliceGraph.filterGraph,
              "-map",
              spliceGraph.videoOutLabel,
              ...(spliceGraph.audioOutLabel ? ["-map", spliceGraph.audioOutLabel] : []),
              "-c:v",
              "libx264",
              "-preset",
              "ultrafast",
              "-crf",
              crf,
              "-pix_fmt",
              "yuv420p",
              ...(spliceGraph.audioOutLabel
                ? ["-c:a", "aac", "-ar", "44100", "-ac", "2", "-b:a", "128k"]
                : ["-an"]),
              stitchedInsName,
            ]);
            if (insCode === 0) {
              currentVideoInputArgs = ["-i", stitchedInsName];
              currentTimelineDur = insertPlan.newTotalDurSec;
              currentCutOffsets = currentCutOffsets.map((c) =>
                mapProjectTimeWithInserts(c, insertPlan.inserts)
              );
              currentSpeakingWindows = currentSpeakingWindows.map(([s, e]) => [
                mapProjectTimeWithInserts(s, insertPlan.inserts),
                mapProjectTimeWithInserts(e, insertPlan.inserts),
              ]);
            }
          }
          for (const f of insTempFiles) {
            await ffmpeg.deleteFile(f).catch(() => { });
          }
        }

        // 3c. CUT05 (Cutaway), CUT06 (B-roll Overlay), CUT07 (Reaction): Full-frame overlays preserving A-roll audio
        const overlayPlan = buildVisualOverlayLayersPlan({
          cutaways: smartEditingV2?.cutaways,
          brollOverlays: smartEditingV2?.brollOverlays,
          timelineDurationSec: currentTimelineDur,
        });
        if (overlayPlan.layers.length > 0) {
          report(
            `Đang ghép ${overlayPlan.layers.length} lớp B-roll / Cutaway / Reaction...`,
            effectiveScenes.length,
            "Chèn B-roll & Cutaway"
          );
          const ovInputs: string[] = [...currentVideoInputArgs];
          const ovTempFiles: string[] = [];
          for (let k = 0; k < overlayPlan.layers.length; k++) {
            const layer = overlayPlan.layers[k];
            const ovFile = sc(`ov_clip_${k}.mp4`);
            ovTempFiles.push(ovFile);
            await ffmpeg.writeFile(ovFile, await fetchFile(layer.sourceUrl));
            if (layer.sourceStartSec > 0) {
              ovInputs.push("-ss", String(layer.sourceStartSec));
            }
            ovInputs.push("-t", String(layer.durationSec), "-i", ovFile);
          }

          const ovGraph = buildVisualOverlayFilterGraph({
            layers: overlayPlan.layers,
            baseVideoLabel: "[0:v]",
            firstLayerInputIdx: 1,
            targetW,
            targetH,
            targetFps,
            videoOutLabel: "[vov_final]",
          });

          const stitchedOvName = sc("stitched_ov.mp4");
          const ovCode = await ffmpeg.exec([
            ...ovInputs,
            "-filter_complex",
            ovGraph.filterParts.join(";"),
            "-map",
            ovGraph.videoOutLabel,
            ...(keepNativeAudio ? ["-map", "0:a:0?"] : []),
            "-c:v",
            "libx264",
            "-preset",
            "ultrafast",
            "-crf",
            crf,
            "-pix_fmt",
            "yuv420p",
            ...(keepNativeAudio ? ["-c:a", "copy"] : ["-an"]),
            stitchedOvName,
          ]);
          if (ovCode === 0) {
            currentVideoInputArgs = ["-i", stitchedOvName];
          }

          // Optional CUT07 Reaction audio mix track (only for reaction layers with audioMode === "mix")
          if (ovGraph.reactionAudioChains.length > 0) {
            const reactChains = ovGraph.reactionAudioChains.map((r) => r.chain);
            const reactLabels = ovGraph.reactionAudioChains.map((r) => r.label);
            let reactOut = reactLabels[0];
            if (reactLabels.length > 1) {
              reactChains.push(
                `${reactLabels.join("")}amix=inputs=${reactLabels.length}:duration=longest:dropout_transition=0:normalize=0[areact_all]`
              );
              reactOut = "[areact_all]";
            }
            const reactCode = await ffmpeg.exec([
              ...ovInputs,
              "-filter_complex",
              reactChains.join(";"),
              "-map",
              reactOut,
              "-t",
              currentTimelineDur.toFixed(3),
              "-c:a",
              "aac",
              "-ar",
              "44100",
              "-ac",
              "2",
              "-b:a",
              "128k",
              reactionAudioName,
            ]);
            if (reactCode === 0) {
              reactionAudioReady = true;
            }
          }

          for (const f of ovTempFiles) {
            await ffmpeg.deleteFile(f).catch(() => { });
          }
        }
      }

      const useSfx =
        !muteOutput &&
        audioConfig.autoSfxMode !== "none" &&
        currentCutOffsets.length > 0 &&
        trackStates.sfx.audible;
      await ensureAudioFiles(useSfx);

      // Build extra audio inputs before Audio Mixer if J/L-cut native audio or Reaction audio is present
      const preMixerInputs: string[] = [...currentVideoInputArgs];
      const preMixerChains: string[] = [];
      let nextAudioIdx = 1;
      let effectiveNativeInputLabel: string | null =
        keepNativeAudio && trackStates.native.audible ? "[0:a]" : null;

      if (hasJlNativeAudio && trackStates.native.audible) {
        preMixerInputs.push("-i", jlNativeName);
        // Pad J/L-cut native audio to exact post-CUT09 currentTimelineDur (bounded by atrim — never unbounded apad!)
        // so amix=duration=first + -shortest never truncates a CUT09-extended video!
        preMixerChains.push(
          `[${nextAudioIdx}:a]apad,atrim=0:${currentTimelineDur.toFixed(3)},asetpts=PTS-STARTPTS[ajl_pad]`
        );
        effectiveNativeInputLabel = "[ajl_pad]";
        nextAudioIdx++;
      }

      let reactionInputIdx: number | null = null;
      if (reactionAudioReady) {
        preMixerInputs.push("-i", reactionAudioName);
        reactionInputIdx = nextAudioIdx;
        nextAudioIdx++;
      }

      const concatMix = buildUnifiedAudioMixGraph({
        startInputIdx: nextAudioIdx,
        timelineDurationSec: currentTimelineDur,
        totalScenes: normalizedDurations.length,
        speakingWindows: currentSpeakingWindows,
        cutOffsetsSec: useSfx ? currentCutOffsets : [],
        nativeInputLabel: effectiveNativeInputLabel,
        voiceFileName: useVoice && voiceLoaded ? voiceMp3Name : null,
        bgmFileName: useMusic && bgmLoaded ? bgmMp3Name : null,
        bgmVolumePct: audioConfig.bgmVolumePct,
        ambienceFileName:
          useAmbience && ambienceLoaded ? ambienceMp3Name : null,
        sfxFileName: useSfx && sfxLoaded ? sfxMp3Name : null,
        enableDynamicDucking: audioConfig.enableDynamicDucking,
        audioMixerV2,
        hasVeoLipSyncScene,
        briefDeliveryMode: params.briefDeliveryMode,
      });

      const mixInputs: string[] = [
        ...preMixerInputs,
        ...concatMix.extraInputs,
      ];
      const finalMixChains = [...preMixerChains, ...concatMix.filterChains];
      let finalAudioMapLabel = concatMix.outputLabel;

      if (reactionInputIdx !== null) {
        if (finalAudioMapLabel) {
          finalMixChains.push(
            `${finalAudioMapLabel}[${reactionInputIdx}:a]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0.95[aout_react]`
          );
          finalAudioMapLabel = "[aout_react]";
        } else {
          finalAudioMapLabel = `${reactionInputIdx}:a:0`;
        }
      }

      const loopPlan = buildLoopEndingFilterGraph({
        loopEnding: smartEditingV2?.loopEnding,
        baseDurSec: currentTimelineDur,
        hasAudio: Boolean(finalAudioMapLabel),
        targetFps,
      });
      const mixTargetMp4 = loopPlan.active ? preLoopMp4Name : outputMp4Name;

      let finalCode = 0;
      ctx.throwIfCancelled();
      if (useBrandLogo) {
        await ensureBrandLogoLoaded();
      }
      const logoFinalInputArgs = useBrandLogo ? ["-i", brandLogoPngName] : [];
      const finalVideoEncodeArgs = [
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-crf",
        crf,
        ...rateExtraArgs,
      ];

      if (!finalAudioMapLabel) {
        report("Đang xuất MP4 9:16...", effectiveScenes.length + 1, "Đóng gói MP4");
        if (useBrandLogo) {
          const logoFilter = `[1:v]scale=${brandLogoPlacement.size}:${brandLogoPlacement.size}:flags=lanczos[xu_lg];[0:v][xu_lg]overlay=${brandLogoPlacement.x}:${brandLogoPlacement.y}:format=auto,format=yuv420p[vlogo]`;
          finalCode = await ffmpeg.exec([
            ...currentVideoInputArgs,
            ...logoFinalInputArgs,
            "-filter_complex",
            logoFilter,
            "-map",
            "[vlogo]",
            ...finalVideoEncodeArgs,
            "-an",
            "-movflags",
            "+faststart",
            mixTargetMp4,
          ]);
        } else {
          finalCode = await ffmpeg.exec([
            ...currentVideoInputArgs,
            "-map",
            "0:v:0",
            "-c:v",
            "copy",
            "-an",
            "-movflags",
            "+faststart",
            mixTargetMp4,
          ]);
        }
      } else if (finalMixChains.length === 0) {
        if (useBrandLogo) {
          const logoIdx = mixInputs.filter((a) => a === "-i").length;
          const logoFilter = `[${logoIdx}:v]scale=${brandLogoPlacement.size}:${brandLogoPlacement.size}:flags=lanczos[xu_lg];[0:v][xu_lg]overlay=${brandLogoPlacement.x}:${brandLogoPlacement.y}:format=auto,format=yuv420p[vlogo]`;
          finalCode = await ffmpeg.exec([
            ...mixInputs,
            ...logoFinalInputArgs,
            "-filter_complex",
            logoFilter,
            "-map",
            "[vlogo]",
            "-map",
            finalAudioMapLabel,
            ...finalVideoEncodeArgs,
            "-c:a",
            "aac",
            "-ar",
            "44100",
            "-ac",
            "2",
            "-b:a",
            "128k",
            "-shortest",
            "-movflags",
            "+faststart",
            mixTargetMp4,
          ]);
        } else {
          finalCode = await ffmpeg.exec([
            ...mixInputs,
            "-map",
            "0:v:0",
            "-map",
            finalAudioMapLabel,
            "-c:v",
            "copy",
            "-c:a",
            "aac",
            "-ar",
            "44100",
            "-ac",
            "2",
            "-b:a",
            "128k",
            "-shortest",
            "-movflags",
            "+faststart",
            mixTargetMp4,
          ]);
        }
      } else {
        report(
          concatMix.activeTracks.length > 1
            ? `Đang mix ${concatMix.activeTracks.length} lớp âm thanh (normalize=0${concatMix.loudnessApplied ? " · loudnorm" : ""})...`
            : "Đang hoàn thiện âm thanh & đóng gói MP4 9:16...",
          effectiveScenes.length + 1,
          concatMix.activeTracks.length > 1
            ? "Mix âm thanh & Đóng gói"
            : "Đóng gói MP4"
        );
        if (useBrandLogo) {
          const logoIdx = mixInputs.filter((a) => a === "-i").length;
          const combinedChains = [
            ...finalMixChains,
            `[${logoIdx}:v]scale=${brandLogoPlacement.size}:${brandLogoPlacement.size}:flags=lanczos[xu_lg]`,
            `[0:v][xu_lg]overlay=${brandLogoPlacement.x}:${brandLogoPlacement.y}:format=auto,format=yuv420p[vlogo]`,
          ];
          finalCode = await ffmpeg.exec([
            ...mixInputs,
            ...logoFinalInputArgs,
            "-filter_complex",
            combinedChains.join(";"),
            "-map",
            "[vlogo]",
            "-map",
            finalAudioMapLabel,
            ...finalVideoEncodeArgs,
            "-c:a",
            "aac",
            "-ar",
            "44100",
            "-ac",
            "2",
            "-b:a",
            "128k",
            "-shortest",
            "-movflags",
            "+faststart",
            mixTargetMp4,
          ]);
        } else {
          finalCode = await ffmpeg.exec([
            ...mixInputs,
            "-filter_complex",
            finalMixChains.join(";"),
            "-map",
            "0:v:0",
            "-map",
            finalAudioMapLabel,
            "-c:v",
            "copy",
            "-c:a",
            "aac",
            "-ar",
            "44100",
            "-ac",
            "2",
            "-b:a",
            "128k",
            "-shortest",
            "-movflags",
            "+faststart",
            mixTargetMp4,
          ]);
        }
      }

      if (finalCode !== 0) {
        throw new Error(
          `Xuất MP4 cuối thất bại (mã FFmpeg ${finalCode}). Hãy thử chuyển sang chế độ ghép Cut thẳng.`
        );
      }

      // 3d. CUT10 (Loop Ending): Repeat assembled video 2x or 3x with optional seamless crossfade
      if (loopPlan.active && loopPlan.filterGraph) {
        report(
          `Đang tạo Loop Ending ${loopPlan.loopCount}× (CUT10)...`,
          effectiveScenes.length + 1,
          "Loop Ending"
        );
        const loopCode = await ffmpeg.exec([
          "-i",
          preLoopMp4Name,
          "-filter_complex",
          loopPlan.filterGraph,
          "-map",
          loopPlan.videoOutLabel,
          ...(loopPlan.audioOutLabel ? ["-map", loopPlan.audioOutLabel] : []),
          "-c:v",
          "libx264",
          "-preset",
          "ultrafast",
          "-crf",
          crf,
          "-pix_fmt",
          "yuv420p",
          ...(loopPlan.audioOutLabel
            ? ["-c:a", "aac", "-ar", "44100", "-ac", "2", "-b:a", "128k"]
            : ["-an"]),
          "-movflags",
          "+faststart",
          outputMp4Name,
        ]);
        if (loopCode !== 0) {
          throw new Error(`Tạo Loop Ending (CUT10) thất bại (mã FFmpeg ${loopCode}).`);
        }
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
  const { fetchFile: rawFetchFile } = await import("@ffmpeg/util");
  // Prevent Chrome ERR_CACHE_OPERATION_NOT_SUPPORTED when <video> 206 partial-range cache collides with full fetch()
  const fetchFile = async (
    input: string | File | Blob | Uint8Array
  ): Promise<Uint8Array> => {
    if (typeof input === "string" && /^https?:\/\//i.test(input)) {
      try {
        const res = await fetch(input, { cache: "no-store", mode: "cors" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return new Uint8Array(await res.arrayBuffer());
      } catch {
        const proxyRes = await fetch(
          `/api/media/download?url=${encodeURIComponent(input)}`,
          { cache: "no-store" }
        );
        if (!proxyRes.ok) {
          throw new Error(`Không thể tải media từ ${input} (HTTP ${proxyRes.status})`);
        }
        return new Uint8Array(await proxyRes.arrayBuffer());
      }
    }
    return rawFetchFile(input);
  };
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
  const { fetchFile: rawFetchFile } = await import("@ffmpeg/util");
  // Prevent Chrome ERR_CACHE_OPERATION_NOT_SUPPORTED when <video> 206 partial-range cache collides with full fetch()
  const fetchFile = async (
    input: string | File | Blob | Uint8Array
  ): Promise<Uint8Array> => {
    if (typeof input === "string" && /^https?:\/\//i.test(input)) {
      try {
        const res = await fetch(input, { cache: "no-store", mode: "cors" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return new Uint8Array(await res.arrayBuffer());
      } catch {
        const proxyRes = await fetch(
          `/api/media/download?url=${encodeURIComponent(input)}`,
          { cache: "no-store" }
        );
        if (!proxyRes.ok) {
          throw new Error(`Không thể tải media từ ${input} (HTTP ${proxyRes.status})`);
        }
        return new Uint8Array(await proxyRes.arrayBuffer());
      }
    }
    return rawFetchFile(input);
  };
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

