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
  sceneNumber?: number;
  effect?: "reverse" | "boomerang";
  maxCapSec?: number;
  choices?: Array<"shorten_segment" | "switch_720p" | "disable_effect">;
}

export interface RenderPreflightResult {
  canProceed: boolean;
  effectiveTransition: AutoEditTransitionMode;
  messages: PreflightMessage[];
}

/**
 * Desktop release caps for Reverse (TIME02) & Boomerang (TIME03) locked after Benchmark B05.
 * Caps apply strictly to the post-trim SOURCE segment duration (Boomerang output is ~2x - 1 frame).
 */
export const TIME02_TIME03_DESKTOP_CAPS = {
  "720p": { reverseMaxSourceSec: 4.0, boomerangMaxSourceSec: 3.0 },
  "1080p": { reverseMaxSourceSec: 3.0, boomerangMaxSourceSec: 3.0 },
} as const;

/** Candidate mobile/lite caps for future real Safari iOS / Chrome Android testing (currently disabled on mobile/lite). */
export const TIME02_TIME03_MOBILE_CANDIDATE_CAPS = {
  "720p": { reverseMaxSourceSec: 2.5, boomerangMaxSourceSec: 2.0 },
} as const;

export const REVERSE_INITIAL_TEST_CAP_SEC = TIME02_TIME03_DESKTOP_CAPS["720p"].reverseMaxSourceSec;
export const BOOMERANG_INITIAL_TEST_CAP_SEC = TIME02_TIME03_DESKTOP_CAPS["720p"].boomerangMaxSourceSec;

/**
 * Returns max allowed post-trim source duration in seconds for TIME02/TIME03,
 * or `null` when disabled on mobile/lite devices.
 */
export function getReverseBoomerangSourceCapSec(params: {
  effect: "reverse" | "boomerang";
  exportQuality: "720p" | "1080p";
  deviceProfile?: DeviceProfileId;
}): number | null {
  if (params.deviceProfile === "lite") {
    return null;
  }
  const caps = TIME02_TIME03_DESKTOP_CAPS[params.exportQuality];
  return params.effect === "reverse"
    ? caps.reverseMaxSourceSec
    : caps.boomerangMaxSourceSec;
}

export function runRenderPreflight(params: {
  sceneCount: number;
  exportQuality: "720p" | "1080p";
  transitionMode: AutoEditTransitionMode;
  briefDeliveryMode?: DeliveryMode | null;
  hasVeoLipSyncScene?: boolean;
  v2?: AutoEditV2Config | null;
  /** Optional map of sceneNumber -> post-trim source duration in seconds */
  sceneSourceDurations?: Record<number, number>;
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

  // Check Reverse (TIME02) / Boomerang (TIME03) caps against post-trim source duration
  const sceneEffects = params.v2?.sceneEffects ?? [];
  const qualityLabel = params.exportQuality === "1080p" ? "1080p30" : "720p24";
  for (const se of sceneEffects) {
    if (se.kenBurns?.enabled) continue;
    const checks: Array<{ effect: "reverse" | "boomerang"; label: string; cfg?: { enabled: boolean; durationSec?: number } }> = [
      { effect: "reverse", label: "Reverse (TIME02)", cfg: se.reverse },
      { effect: "boomerang", label: "Boomerang (TIME03)", cfg: se.boomerang },
    ];
    for (const chk of checks) {
      if (!chk.cfg?.enabled) continue;
      const cap = getReverseBoomerangSourceCapSec({
        effect: chk.effect,
        exportQuality: params.exportQuality,
        deviceProfile: dev.recommendedProfile,
      });
      if (cap === null) {
        messages.push({
          code: "REVERSE_BOOMERANG_MOBILE_DISABLED",
          severity: "blocker",
          sceneNumber: se.sceneNumber,
          effect: chk.effect,
          message: `Cảnh SC-0${se.sceneNumber}: ${chk.label} tạm tắt trên thiết bị Mobile/Lite (ngưỡng ứng viên 720p: Reverse 2,5s / Boomerang 2,0s chờ kiểm thử Safari iOS & Chrome Android thật).`,
          choices: ["disable_effect"],
        });
        continue;
      }
      const segDur =
        params.sceneSourceDurations?.[se.sceneNumber] ??
        chk.cfg.durationSec ??
        8;
      if (segDur > cap + 0.01) {
        const cap720 = TIME02_TIME03_DESKTOP_CAPS["720p"][
          chk.effect === "reverse" ? "reverseMaxSourceSec" : "boomerangMaxSourceSec"
        ];
        const choices: Array<"shorten_segment" | "switch_720p" | "disable_effect"> = [
          "shorten_segment",
        ];
        if (params.exportQuality === "1080p" && segDur <= cap720 + 0.01) {
          choices.push("switch_720p");
        }
        choices.push("disable_effect");
        messages.push({
          code:
            chk.effect === "reverse"
              ? "REVERSE_EXCEEDS_CAP"
              : "BOOMERANG_EXCEEDS_CAP",
          severity: "blocker",
          sceneNumber: se.sceneNumber,
          effect: chk.effect,
          maxCapSec: cap,
          message: `Cảnh SC-0${se.sceneNumber}: đoạn nguồn sau trim (${segDur.toFixed(1)}s) vượt giới hạn an toàn ${cap.toFixed(1)}s của ${chk.label} ở ${qualityLabel}. Hãy chọn cắt ngắn đoạn nguồn, hạ xuống 720p (nếu hợp lệ) hoặc tắt hiệu ứng.`,
          choices,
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

