import type {
  AutoEditTransitionMode,
  AutoEditV2Config,
  DeliveryMode,
} from "@/types/agent";

export type DeviceProfileId = "lite" | "standard" | "performance";

export interface CapabilityEntry {
  name: string;
  buildPresent: boolean;
  browserVerified: boolean;
  notes?: string;
}

/**
 * Capability Manifest for the pinned baseline core:
 * @ffmpeg/core@0.12.6 (UMD single-thread) -> FFmpeg 5.1.4 (emcc 3.1.40, -msimd128, --disable-pthreads).
 * Explicitly separates build-level presence from browser-verified runtime rendering.
 */
export const FFMPEG_WASM_CAPABILITY_MANIFEST = {
  corePackage: "@ffmpeg/core@0.12.6",
  wrapperPackage: "@ffmpeg/ffmpeg@0.12.15",
  ffmpegVersion: "5.1.4",
  threadMode: "single_thread_umd" as const,
  totalFiltersInBuild: 465,
  missingFromBuild: [
    "vidstabdetect",
    "vidstabtransform",
    "libvmaf",
    "h264_nvenc",
    "h264_qsv",
    "h264_amf",
    "ffprobe",
  ] as const,
  /** Filters verified in production pipeline on browser */
  prodVerifiedFilters: [
    "scale",
    "crop",
    "fps",
    "setpts",
    "split",
    "trim",
    "concat",
    "eq",
    "colorbalance",
    "unsharp",
    "overlay",
    "fade",
    "format",
    "hstack",
    "xfade",
    "acrossfade",
    "volume",
    "amix",
    "alimiter",
    "adelay",
    "atempo",
    "anullsrc",
    "aformat",
    "apad",
  ] as const,
  /** Additional filters confirmed present in @ffmpeg/core@0.12.6 WASM build, awaiting browser slice test */
  buildConfirmedCandidateFilters: [
    "gblur",
    "zoompan",
    "rotate",
    "hflip",
    "vflip",
    "deshake",
    "tpad",
    "reverse",
    "areverse",
    "minterpolate",
    "drawtext",
    "ass",
    "subtitles",
    "lut3d",
    "exposure",
    "colortemperature",
    "curves",
    "noise",
    "vignette",
    "hqdn3d",
    "nlmeans",
    "blend",
    "zscale",
    "tonemap",
    "sidechaincompress",
    "asplit",
    "afftdn",
    "arnndn",
    "loudnorm",
    "ebur128",
    "acompressor",
    "equalizer",
    "highpass",
    "deesser",
    "afade",
    "silencedetect",
    "alphamerge",
    "geq",
    "maskedmerge",
    "chromakey",
    "scdet",
    "select",
    "blackdetect",
    "freezedetect",
    "blurdetect",
    "cropdetect",
    "mpdecimate",
    "volumedetect",
    "ssim",
    "psnr",
    "thumbnail",
    "palettegen",
    "paletteuse",
  ] as const,
} as const;

export interface DeviceCapabilityReport {
  recommendedProfile: DeviceProfileId;
  hardwareConcurrency: number | null;
  deviceMemoryGb: number | null;
  isIOS: boolean;
  isMobile: boolean;
  crossOriginIsolated: boolean;
  hasSharedArrayBuffer: boolean;
  hasWebCodecs: boolean;
  notes: string[];
}

/**
 * Privacy-safe feature detection (no fingerprinting, no extra permissions).
 * Suggests a device profile without silently overriding the user's chosen quality.
 */
export function detectDeviceCapability(): DeviceCapabilityReport {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return {
      recommendedProfile: "standard",
      hardwareConcurrency: null,
      deviceMemoryGb: null,
      isIOS: false,
      isMobile: false,
      crossOriginIsolated: false,
      hasSharedArrayBuffer: false,
      hasWebCodecs: false,
      notes: ["Chạy ngoài trình duyệt — mặc định profile Standard."],
    };
  }

  const ua = navigator.userAgent || "";
  const isIOS =
    /iPhone|iPad|iPod/i.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isMobile = isIOS || /Android|Mobile/i.test(ua);
  const hardwareConcurrency =
    typeof navigator.hardwareConcurrency === "number"
      ? navigator.hardwareConcurrency
      : null;
  const deviceMemoryGb =
    typeof (navigator as unknown as { deviceMemory?: number }).deviceMemory ===
    "number"
      ? (navigator as unknown as { deviceMemory: number }).deviceMemory
      : null;
  const crossOriginIsolated = Boolean(window.crossOriginIsolated);
  const hasSharedArrayBuffer = typeof SharedArrayBuffer !== "undefined";
  const hasWebCodecs =
    typeof (window as unknown as { VideoEncoder?: unknown }).VideoEncoder ===
    "function";

  const notes: string[] = [];
  let recommendedProfile: DeviceProfileId = "standard";

  if (
    isIOS ||
    isMobile ||
    (deviceMemoryGb !== null && deviceMemoryGb <= 4) ||
    (hardwareConcurrency !== null && hardwareConcurrency <= 2)
  ) {
    recommendedProfile = "lite";
    notes.push(
      isIOS
        ? "Phát hiện Safari iOS: khuyến nghị ưu tiên 720p và giới hạn hiệu ứng nặng để tránh OOM tab."
        : "Thiết bị di động hoặc RAM/CPU hạn chế: khuyến nghị profile Lite (720p)."
    );
  } else {
    recommendedProfile = "standard";
    notes.push(
      "Single-thread WASM (@ffmpeg/core@0.12.6): profile Standard hỗ trợ đầy đủ 720p và 1080p với guard an toàn."
    );
  }

  return {
    recommendedProfile,
    hardwareConcurrency,
    deviceMemoryGb,
    isIOS,
    isMobile,
    crossOriginIsolated,
    hasSharedArrayBuffer,
    hasWebCodecs,
    notes,
  };
}

export interface PreflightMessage {
  code: string;
  severity: "info" | "warning" | "blocker";
  message: string;
  choices?: Array<"shorten_segment" | "switch_720p" | "disable_effect">;
}

export interface RenderPreflightResult {
  canProceed: boolean;
  effectiveTransition: AutoEditTransitionMode;
  messages: PreflightMessage[];
}

/**
 * Initial test caps for Reverse/Boomerang (prototype harness only; release caps locked after B05).
 */
export const REVERSE_INITIAL_TEST_CAP_SEC = 4.0;
export const BOOMERANG_INITIAL_TEST_CAP_SEC = 3.0;

export function runRenderPreflight(params: {
  sceneCount: number;
  exportQuality: "720p" | "1080p";
  transitionMode: AutoEditTransitionMode;
  briefDeliveryMode?: DeliveryMode | null;
  hasVeoLipSyncScene?: boolean;
  v2?: AutoEditV2Config | null;
  device?: DeviceCapabilityReport;
}): RenderPreflightResult {
  const messages: PreflightMessage[] = [];
  let effectiveTransition = params.transitionMode;

  // Baseline guard: >=5 scenes at 1080p falls back xfade -> cut with explicit notice
  if (
    params.sceneCount >= 5 &&
    params.exportQuality === "1080p" &&
    params.transitionMode !== "cut"
  ) {
    effectiveTransition = "cut";
    messages.push({
      code: "GUARD_1080P_XFADE_CAP",
      severity: "warning",
      message:
        "≥ 5 cảnh ở 1080p: hệ thống tự chuyển sang ghép Cut thẳng để chống tràn RAM tab (chọn 720p nếu cần giữ xfade).",
    });
  }

  // Compiler-level Veo Lip-Sync guard
  if (
    (params.briefDeliveryMode === "veo_talking_head" ||
      params.hasVeoLipSyncScene) &&
    effectiveTransition !== "cut"
  ) {
    effectiveTransition = "cut";
    messages.push({
      code: "VEO_LIP_SYNC_CUT_LOCK",
      severity: "info",
      message:
        "Cảnh thoại Veo 3 được khóa tốc độ 1.0x và chuyển cảnh Cut ở mức compiler để bảo toàn khẩu hình.",
    });
  }

  // Mobile / iOS advisory (never silently downgrades user's selected quality)
  const dev = params.device ?? detectDeviceCapability();
  if (dev.isIOS && params.exportQuality === "1080p" && params.sceneCount >= 3) {
    messages.push({
      code: "IOS_1080P_ADVISORY",
      severity: "warning",
      message:
        "Safari iOS có giới hạn RAM tab chặt. Nếu xuất 1080p bị đứng, hãy chọn 720p Nhanh để đảm bảo ổn định.",
    });
  }

  // Check Reverse / Boomerang caps if enabled (blocked from UI until B05 completes)
  const sceneEffects = params.v2?.sceneEffects ?? [];
  for (const se of sceneEffects) {
    if (se.reverse?.enabled) {
      const segDur = se.reverse.durationSec ?? 0;
      if (segDur > REVERSE_INITIAL_TEST_CAP_SEC) {
        messages.push({
          code: "REVERSE_EXCEEDS_CAP",
          severity: "blocker",
          message: `Đoạn Reverse cảnh SC-0${se.sceneNumber} (${segDur.toFixed(1)}s) vượt mốc an toàn ${REVERSE_INITIAL_TEST_CAP_SEC}s.`,
          choices: ["shorten_segment", "switch_720p", "disable_effect"],
        });
      }
    }
    if (se.boomerang?.enabled) {
      const segDur = se.boomerang.durationSec ?? 0;
      if (segDur > BOOMERANG_INITIAL_TEST_CAP_SEC) {
        messages.push({
          code: "BOOMERANG_EXCEEDS_CAP",
          severity: "blocker",
          message: `Đoạn Boomerang cảnh SC-0${se.sceneNumber} (${segDur.toFixed(1)}s) vượt mốc an toàn ${BOOMERANG_INITIAL_TEST_CAP_SEC}s.`,
          choices: ["shorten_segment", "switch_720p", "disable_effect"],
        });
      }
    }
  }

  const canProceed = !messages.some((m) => m.severity === "blocker");
  return {
    canProceed,
    effectiveTransition,
    messages,
  };
}

