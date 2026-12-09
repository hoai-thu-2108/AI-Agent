import type {
  CameraReframeConfig,
  CameraShakeConfig,
  CameraStabilizeConfig,
  CameraStabilizeStrength,
} from "@/types/agent";

// ---------------------------------------------------------------------------
// P2.3 Advanced Camera Controls (CAM06, CAM10, CAM11) — Defaults
// ---------------------------------------------------------------------------

export const DEFAULT_CAMERA_SHAKE: CameraShakeConfig = {
  enabled: false,
  intensity: 0.35,
  frequencyHz: 3.0,
};

export const DEFAULT_CAMERA_STABILIZE: CameraStabilizeConfig = {
  enabled: false,
  strength: "light",
};

export const DEFAULT_CAMERA_REFRAME: CameraReframeConfig = {
  enabled: false,
  anchorXPct: 50,
  anchorYPct: 50,
};

// ---------------------------------------------------------------------------
// Internal Helpers
// ---------------------------------------------------------------------------

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function finiteOr(value: number | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function toPositiveEvenInt(value: number, fallback: number): number {
  const safe = finiteOr(value, fallback);
  const rounded = Math.max(2, Math.round(safe));
  return rounded % 2 === 0 ? rounded : rounded + 1;
}

// FFmpeg 5.1.4 `deshake` requires rx & ry to be multiples of 16 (16..64).
const STABILIZE_FILTER_MAP: Record<CameraStabilizeStrength, string> = {
  light: "deshake=x=-1:y=-1:w=-1:h=-1:rx=16:ry=16:edge=mirror",
  medium: "deshake=x=-1:y=-1:w=-1:h=-1:rx=32:ry=32:edge=mirror",
};

const STABILIZE_VIETNAMESE_NOTE =
  "Ổn định khung hình 1-pass bằng bộ lọc `deshake` (FFmpeg 5.1.4 WASM không hỗ trợ `libvidstab` 2-pass nên chỉ làm mượt rung nhẹ/vừa).";

// ---------------------------------------------------------------------------
// Presence Check
// ---------------------------------------------------------------------------

export function hasActiveCameraP23(sceneV2?: {
  shake?: CameraShakeConfig;
  stabilize?: CameraStabilizeConfig;
  reframe?: CameraReframeConfig;
}): boolean {
  if (!sceneV2) return false;
  return Boolean(
    sceneV2.shake?.enabled ||
      sceneV2.stabilize?.enabled ||
      sceneV2.reframe?.enabled
  );
}

// ---------------------------------------------------------------------------
// CAM10 — Basic 1-Pass Deshake Stabilization
// ---------------------------------------------------------------------------

export interface CameraStabilizeFilterResult {
  filter: string | null;
  applied: boolean;
  note?: string;
}

/**
 * CAM10: Basic 1-pass camera stabilization via FFmpeg `deshake` (`libvidstab` is
 * unavailable in `@ffmpeg/core@0.12.6`).
 */
export function buildCameraStabilizeFilter(
  cfg?: CameraStabilizeConfig
): CameraStabilizeFilterResult {
  if (!cfg || !cfg.enabled) {
    return { filter: null, applied: false };
  }

  const strength: CameraStabilizeStrength =
    cfg.strength && cfg.strength in STABILIZE_FILTER_MAP
      ? cfg.strength
      : DEFAULT_CAMERA_STABILIZE.strength ?? "light";

  return {
    filter: STABILIZE_FILTER_MAP[strength],
    applied: true,
    note: STABILIZE_VIETNAMESE_NOTE,
  };
}

// ---------------------------------------------------------------------------
// CAM11 — Manual Anchor Point Reframe
// ---------------------------------------------------------------------------

export interface BuildCameraReframeParams {
  cfg?: CameraReframeConfig;
  targetW: number;
  targetH: number;
}

export interface CameraReframeFilterResult {
  filter: string | null;
  applied: boolean;
  anchorX: number;
  anchorY: number;
}

/**
 * CAM11: Anchor-based scale+crop reframe without cutting off the subject.
 */
export function buildCameraReframeFilter(
  params: BuildCameraReframeParams
): CameraReframeFilterResult {
  const { cfg } = params;
  if (!cfg || !cfg.enabled) {
    return { filter: null, applied: false, anchorX: 0.5, anchorY: 0.5 };
  }

  const targetW = toPositiveEvenInt(params.targetW, 720);
  const targetH = toPositiveEvenInt(params.targetH, 1280);

  const anchorXPct = clamp(
    finiteOr(cfg.anchorXPct, DEFAULT_CAMERA_REFRAME.anchorXPct),
    0,
    100
  );
  const anchorYPct = clamp(
    finiteOr(cfg.anchorYPct, DEFAULT_CAMERA_REFRAME.anchorYPct),
    0,
    100
  );

  const ax = anchorXPct / 100;
  const ay = anchorYPct / 100;

  const filter = `scale=${targetW}:${targetH}:force_original_aspect_ratio=increase,crop=${targetW}:${targetH}:x='(in_w-out_w)*${ax.toFixed(
    4
  )}':y='(in_h-out_h)*${ay.toFixed(4)}',setsar=1`;

  return {
    filter,
    applied: true,
    anchorX: ax,
    anchorY: ay,
  };
}

// ---------------------------------------------------------------------------
// CAM06 — Handheld Camera Shake (Zero Black Edges)
// ---------------------------------------------------------------------------

export interface BuildCameraShakeParams {
  cfg?: CameraShakeConfig;
  targetW: number;
  targetH: number;
  isVeoLipSync?: boolean;
}

export interface CameraShakeFilterResult {
  filter: string | null;
  applied: boolean;
  warnings: string[];
}

/**
 * CAM06: Subtle handheld camera shake via bounded oversample + `sin`/`cos` crop.
 * Guarantees crop coordinates stay strictly within `[0, osW - targetW]` and
 * `[0, osH - targetH]` so zero black borders ever appear.
 */
export function buildCameraShakeFilter(
  params: BuildCameraShakeParams
): CameraShakeFilterResult {
  const { cfg, isVeoLipSync = false } = params;
  if (!cfg || !cfg.enabled) {
    return { filter: null, applied: false, warnings: [] };
  }

  const warnings: string[] = [];
  const targetW = toPositiveEvenInt(params.targetW, 720);
  const targetH = toPositiveEvenInt(params.targetH, 1280);

  let intensity = clamp(
    finiteOr(cfg.intensity, DEFAULT_CAMERA_SHAKE.intensity ?? 0.35),
    0.1,
    1.0
  );

  if (isVeoLipSync) {
    if (intensity > 0.35) {
      intensity = 0.35;
      warnings.push(
        "Veo lip-sync: đã tự động giới hạn intensity về 0.35 để tránh méo khẩu hình."
      );
    } else {
      warnings.push(
        "Veo lip-sync: cường độ rung được giới hạn tối đa 0.35 để giữ ổn định khẩu hình."
      );
    }
  }

  const freq = Number(
    clamp(
      finiteOr(cfg.frequencyHz, DEFAULT_CAMERA_SHAKE.frequencyHz ?? 3.0),
      1.5,
      6.0
    ).toFixed(2)
  );

  const oversampleFactor = 1.06 + intensity * 0.04;
  const osW = Math.max(
    targetW + 4,
    Math.round((targetW * oversampleFactor) / 2) * 2
  );
  const osH = Math.max(
    targetH + 4,
    Math.round((targetH * oversampleFactor) / 2) * 2
  );

  const maxDx = Math.floor((osW - targetW) / 2);
  const maxDy = Math.floor((osH - targetH) / 2);

  const ampX = Math.max(1, Math.floor(maxDx * 0.85));
  const ampY = Math.max(1, Math.floor(maxDy * 0.85));
  const ampX2 = Math.max(1, Math.floor(ampX * 0.3));

  const filter = `scale=${osW}:${osH}:force_original_aspect_ratio=increase,crop=${osW}:${osH},crop=${targetW}:${targetH}:x='${maxDx}+${ampX}*sin(2*PI*${freq}*t)*0.7+${ampX2}*cos(2*PI*${(
    freq * 1.73
  ).toFixed(2)}*t)':y='${maxDy}+${ampY}*cos(2*PI*${(freq * 0.87).toFixed(
    2
  )}*t)',setsar=1`;

  return {
    filter,
    applied: true,
    warnings,
  };
}
