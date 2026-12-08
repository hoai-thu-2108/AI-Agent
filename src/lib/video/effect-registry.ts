import { FFMPEG_WASM_CAPABILITY_MANIFEST } from "./capability-manifest";
import type {
  CameraAnchorPreset,
  CameraKenBurnsConfig,
  CameraPanConfig,
  CameraPunchInConfig,
  CameraSmoothZoomConfig,
  CameraTiltConfig,
} from "@/types/agent";

export type EffectVeoPolicy = "allowed" | "restricted" | "blocked";
export type EffectResourceClass = "low" | "medium" | "high";

export interface RegisteredEffectDef {
  id: string;
  label: string;
  group:
    | "transition"
    | "camera"
    | "time"
    | "typography"
    | "color"
    | "audio"
    | "mask"
    | "cut"
    | "qc"
    | "render";
  phase: "P0" | "P1" | "P2" | "P3";
  defaultEnabled: false;
  uiEnabled: boolean;
  devHarnessOnly?: boolean;
  requiredFilters: string[];
  veoLipSyncPolicy: EffectVeoPolicy;
  resourceClass: EffectResourceClass;
  notes?: string;
}

const ALL_BUILD_FILTERS = new Set<string>([
  ...FFMPEG_WASM_CAPABILITY_MANIFEST.prodVerifiedFilters,
  ...FFMPEG_WASM_CAPABILITY_MANIFEST.buildConfirmedCandidateFilters,
]);

/**
 * Whitelisted Effect Registry (P0 foundation).
 * Only registered effects with `enabled: true` are ever compiled;
 * arbitrary user/LLM filter strings are strictly rejected.
 */
export const EFFECT_REGISTRY: Record<string, RegisteredEffectDef> = {
  CAM01: {
    id: "CAM01",
    label: "Punch-in nội cảnh",
    group: "camera",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    requiredFilters: ["scale", "crop"],
    veoLipSyncPolicy: "restricted",
    resourceClass: "medium",
    notes: "Cảnh thoại Veo: giới hạn zoom ≤ 1.20x và khóa neo khuôn mặt an toàn.",
  },
  CAM02: {
    id: "CAM02",
    label: "Smooth Zoom",
    group: "camera",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    requiredFilters: ["scale", "crop"],
    veoLipSyncPolicy: "restricted",
    resourceClass: "medium",
    notes: "Cảnh thoại Veo: giới hạn zoom ≤ 1.20x và khóa neo khuôn mặt an toàn.",
  },
  CAM03: {
    id: "CAM03",
    label: "Pan ngang/dọc",
    group: "camera",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    requiredFilters: ["scale", "crop"],
    veoLipSyncPolicy: "restricted",
    resourceClass: "medium",
    notes: "Cảnh thoại Veo: giới hạn oversample ≤ 1.15x và khóa vùng khuôn mặt an toàn.",
  },
  CAM04: {
    id: "CAM04",
    label: "Tilt 2D giả lập",
    group: "camera",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    requiredFilters: ["scale", "crop"],
    veoLipSyncPolicy: "restricted",
    resourceClass: "medium",
    notes: "Cảnh thoại Veo: giới hạn oversample ≤ 1.15x và khóa hành trình dọc trong 55% vùng trên để không cắt mặt.",
  },
  CAM05: {
    id: "CAM05",
    label: "Ken Burns ảnh tĩnh",
    group: "camera",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: true,
    requiredFilters: ["scale", "crop"],
    veoLipSyncPolicy: "blocked",
    resourceClass: "medium",
    notes: "Biến ảnh tĩnh (dọc hoặc ngang) thành clip 9:16 có pan/zoom nhẹ; khóa trên cảnh thoại Veo.",
  },
  TIME01: {
    id: "TIME01",
    label: "Freeze Frame",
    group: "time",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: false,
    requiredFilters: ["tpad", "trim", "concat"],
    veoLipSyncPolicy: "restricted",
    resourceClass: "low",
    notes: "Cảnh thoại Veo: chỉ cho phép sau khi nói xong hoặc trong khoảng im lặng đã xác minh.",
  },
  TIME02: {
    id: "TIME02",
    label: "Reverse Video",
    group: "time",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: false,
    devHarnessOnly: true,
    requiredFilters: ["reverse"],
    veoLipSyncPolicy: "blocked",
    resourceClass: "high",
    notes: "Chỉ prototype trong dev harness để chạy B05; chỉ mở UI sau khi chốt giới hạn theo thiết bị.",
  },
  TIME03: {
    id: "TIME03",
    label: "Boomerang",
    group: "time",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: false,
    devHarnessOnly: true,
    requiredFilters: ["split", "reverse", "concat"],
    veoLipSyncPolicy: "blocked",
    resourceClass: "high",
    notes: "Chỉ prototype trong dev harness để chạy B05; chỉ mở UI sau khi chốt giới hạn theo thiết bị.",
  },
  TIME05: {
    id: "TIME05",
    label: "Time-lapse",
    group: "time",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: false,
    requiredFilters: ["setpts", "fps"],
    veoLipSyncPolicy: "blocked",
    resourceClass: "low",
  },
  TIME06: {
    id: "TIME06",
    label: "Custom Speed Curve",
    group: "time",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: false,
    requiredFilters: ["split", "trim", "setpts", "concat"],
    veoLipSyncPolicy: "blocked",
    resourceClass: "medium",
  },
  TXT02: {
    id: "TXT02",
    label: "Keyword Highlight",
    group: "typography",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: false,
    requiredFilters: ["overlay"],
    veoLipSyncPolicy: "allowed",
    resourceClass: "low",
  },
  CUT03: {
    id: "CUT03",
    label: "J-Cut",
    group: "cut",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: false,
    requiredFilters: ["adelay", "amix"],
    veoLipSyncPolicy: "restricted",
    resourceClass: "low",
  },
  CUT04: {
    id: "CUT04",
    label: "L-Cut",
    group: "cut",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: false,
    requiredFilters: ["adelay", "amix"],
    veoLipSyncPolicy: "restricted",
    resourceClass: "low",
  },
  CUT06: {
    id: "CUT06",
    label: "B-roll Overlay",
    group: "cut",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: false,
    requiredFilters: ["overlay"],
    veoLipSyncPolicy: "allowed",
    resourceClass: "medium",
  },
};

export function validateEffectAllowed(params: {
  effectId: string;
  isVeoLipSync: boolean;
  allowDevHarness?: boolean;
}): { ok: boolean; reason?: string } {
  const def = EFFECT_REGISTRY[params.effectId];
  if (!def) {
    return {
      ok: false,
      reason: `Effect "${params.effectId}" không nằm trong whitelist Effect Registry.`,
    };
  }
  if (def.devHarnessOnly && !params.allowDevHarness) {
    return {
      ok: false,
      reason: `Effect "${def.label}" đang khóa ở chế độ dev harness chờ hoàn tất benchmark B05.`,
    };
  }
  if (params.isVeoLipSync && def.veoLipSyncPolicy === "blocked") {
    return {
      ok: false,
      reason: `Effect "${def.label}" bị khóa ở mức compiler trên cảnh thoại Veo 3 để bảo toàn khẩu hình.`,
    };
  }
  for (const f of def.requiredFilters) {
    if (!ALL_BUILD_FILTERS.has(f)) {
      return {
        ok: false,
        reason: `Filter "${f}" không có trong bản WASM ${FFMPEG_WASM_CAPABILITY_MANIFEST.corePackage}.`,
      };
    }
  }
  return { ok: true };
}

function getAnchorRatios(
  anchor: CameraAnchorPreset | undefined,
  isVeoLipSync: boolean
): { ax: number; ay: number } {
  // On Veo talking-head scenes, keep vertical anchor in upper-face safe zone so face is never cropped
  if (isVeoLipSync) {
    return anchor === "center" ? { ax: 0.5, ay: 0.42 } : { ax: 0.5, ay: 0.30 };
  }
  switch (anchor) {
    case "face_upper":
      return { ax: 0.5, ay: 0.30 };
    case "product_lower":
      return { ax: 0.5, ay: 0.68 };
    default:
      return { ax: 0.5, ay: 0.5 };
  }
}

/**
 * Whitelisted compiler for CAM01 (Punch-in), CAM02 (Smooth Zoom In/Out),
 * CAM03 (Pan horizontal/vertical), and CAM04 (Simulated 2D Tilt).
 * Runs inside the single per-scene normalize pass via `scale + crop`
 * to preserve exact PTS/FPS with zero extra encode passes.
 * Returns empty string when disabled (0 overhead).
 */
export function buildCameraZoomFilterExpr(params: {
  targetW: number;
  targetH: number;
  clipDurationSec: number;
  isVeoLipSync: boolean;
  punchIn?: CameraPunchInConfig;
  smoothZoom?: CameraSmoothZoomConfig;
  pan?: CameraPanConfig;
  tilt?: CameraTiltConfig;
}): {
  filter: string;
  appliedEffectId: "CAM01" | "CAM02" | "CAM03" | "CAM04" | null;
  warning?: string;
} {
  const safeDur = Math.max(0.8, Number.isFinite(params.clipDurationSec) ? params.clipDurationSec : 8);
  const w = Math.max(2, Math.round(params.targetW));
  const h = Math.max(2, Math.round(params.targetH));

  if (params.punchIn?.enabled) {
    const maxScaleAllowed = params.isVeoLipSync ? 1.2 : 1.35;
    const rawScale = Number.isFinite(params.punchIn.scale) ? params.punchIn.scale : 1.15;
    const scale = Number(Math.max(1.04, Math.min(maxScaleAllowed, rawScale)).toFixed(3));
    const startSec = Number(
      Math.max(0, Math.min(safeDur - 0.25, Number.isFinite(params.punchIn.startSec) ? params.punchIn.startSec : 1.2)).toFixed(2)
    );
    const durSec = Number(
      Math.max(0.15, Math.min(1.5, Number.isFinite(params.punchIn.durationSec) ? params.punchIn.durationSec : 0.4)).toFixed(2)
    );
    const delta = Number((scale - 1).toFixed(4));
    const { ax, ay } = getAnchorRatios(params.punchIn.anchor, params.isVeoLipSync);

    // Smoothstep ease-in-out: u = clip((t-start)/dur, 0, 1); z(t) = 1 + delta * u^2 * (3 - 2*u)
    const u = `clip((t-${startSec})/${durSec},0,1)`;
    const zExpr = `(1+${delta}*pow(${u},2)*(3-2*${u}))`;
    const filter = `scale=w='trunc(${w}*${zExpr}/2)*2':h='trunc(${h}*${zExpr}/2)*2':eval=frame,crop=${w}:${h}:x='(iw-${w})*${ax}':y='(ih-${h})*${ay}'`;
    const warning =
      params.isVeoLipSync && rawScale > maxScaleAllowed
        ? `CAM01 Punch-in trên cảnh thoại Veo đã giới hạn về ${maxScaleAllowed}x để bảo toàn khung khuôn mặt.`
        : undefined;
    return { filter, appliedEffectId: "CAM01", warning };
  }

  if (params.smoothZoom?.enabled) {
    const maxScaleAllowed = params.isVeoLipSync ? 1.2 : 1.3;
    const rawScale = Number.isFinite(params.smoothZoom.scale) ? params.smoothZoom.scale : 1.12;
    const scale = Number(Math.max(1.04, Math.min(maxScaleAllowed, rawScale)).toFixed(3));
    const delta = Number((scale - 1).toFixed(4));
    const dir = params.smoothZoom.direction === "out" ? "out" : "in";
    const { ax, ay } = getAnchorRatios(params.smoothZoom.anchor, params.isVeoLipSync);
    const durFixed = Number(safeDur.toFixed(2));

    const zExpr =
      dir === "out"
        ? `(${scale}-${delta}*clip(t/${durFixed},0,1))`
        : `(1+${delta}*clip(t/${durFixed},0,1))`;
    const filter = `scale=w='trunc(${w}*${zExpr}/2)*2':h='trunc(${h}*${zExpr}/2)*2':eval=frame,crop=${w}:${h}:x='(iw-${w})*${ax}':y='(ih-${h})*${ay}'`;
    const warning =
      params.isVeoLipSync && rawScale > maxScaleAllowed
        ? `CAM02 Smooth Zoom trên cảnh thoại Veo đã giới hạn về ${maxScaleAllowed}x để bảo toàn khung khuôn mặt.`
        : undefined;
    return { filter, appliedEffectId: "CAM02", warning };
  }

  if (params.pan?.enabled) {
    const maxScaleAllowed = params.isVeoLipSync ? 1.15 : 1.25;
    const rawScale = Number.isFinite(params.pan.oversampleScale)
      ? params.pan.oversampleScale
      : 1.14;
    const scale = Number(Math.max(1.06, Math.min(maxScaleAllowed, rawScale)).toFixed(3));
    const osW = Math.max(w + 2, Math.floor((w * scale) / 2) * 2);
    const osH = Math.max(h + 2, Math.floor((h * scale) / 2) * 2);
    const durFixed = Number(safeDur.toFixed(2));
    const p = `clip(t/${durFixed},0,1)`;
    const faceSafeY = params.isVeoLipSync ? 0.35 : 0.5;
    const maxY = params.isVeoLipSync ? 0.55 : 1;

    let xExpr: string;
    let yExpr: string;
    switch (params.pan.direction) {
      case "right_to_left":
        xExpr = `clip((iw-${w})*(1-${p}),0,iw-${w})`;
        yExpr = `(ih-${h})*${faceSafeY}`;
        break;
      case "top_to_bottom":
        xExpr = `(iw-${w})*0.5`;
        yExpr = `clip((ih-${h})*(${p}*${maxY}),0,ih-${h})`;
        break;
      case "bottom_to_top":
        xExpr = `(iw-${w})*0.5`;
        yExpr = `clip((ih-${h})*((1-${p})*${maxY}),0,ih-${h})`;
        break;
      case "left_to_right":
      default:
        xExpr = `clip((iw-${w})*${p},0,iw-${w})`;
        yExpr = `(ih-${h})*${faceSafeY}`;
        break;
    }

    const filter = `scale=${osW}:${osH},crop=${w}:${h}:x='${xExpr}':y='${yExpr}'`;
    const warning =
      params.isVeoLipSync && rawScale > maxScaleAllowed
        ? `CAM03 Pan trên cảnh thoại Veo đã giới hạn oversample về ${maxScaleAllowed}x để bảo toàn khung khuôn mặt.`
        : undefined;
    return { filter, appliedEffectId: "CAM03", warning };
  }

  if (params.tilt?.enabled) {
    const maxScaleAllowed = params.isVeoLipSync ? 1.15 : 1.28;
    const rawScale = Number.isFinite(params.tilt.oversampleScale)
      ? params.tilt.oversampleScale
      : 1.16;
    const scale = Number(Math.max(1.08, Math.min(maxScaleAllowed, rawScale)).toFixed(3));
    const osW = Math.max(w + 2, Math.floor((w * scale) / 2) * 2);
    const osH = Math.max(h + 2, Math.floor((h * scale) / 2) * 2);
    const durFixed = Number(safeDur.toFixed(2));
    const p = `clip(t/${durFixed},0,1)`;
    const ease = `(pow(${p},2)*(3-2*${p}))`;
    const maxY = params.isVeoLipSync ? 0.55 : 1;
    const dir = params.tilt.direction === "bottom_to_top" ? "bottom_to_top" : "top_to_bottom";

    const xExpr = `(iw-${w})*0.5`;
    const yExpr =
      dir === "bottom_to_top"
        ? `clip((ih-${h})*((1-${ease})*${maxY}),0,ih-${h})`
        : `clip((ih-${h})*(${ease}*${maxY}),0,ih-${h})`;

    const filter = `scale=${osW}:${osH},crop=${w}:${h}:x='${xExpr}':y='${yExpr}'`;
    const warning =
      params.isVeoLipSync && rawScale > maxScaleAllowed
        ? `CAM04 Tilt 2D trên cảnh thoại Veo đã giới hạn oversample về ${maxScaleAllowed}x và khóa vùng mặt an toàn.`
        : undefined;
    return { filter, appliedEffectId: "CAM04", warning };
  }

  return { filter: "", appliedEffectId: null };
}

/**
 * Whitelisted compiler for CAM05 (Ken Burns on static portrait or landscape images).
 * Cover-scales to target 9:16 (or oversampled) canvas with zero black borders,
 * then applies bounded zoom or pan/tilt strictly inside image edges.
 */
export function buildKenBurnsFilterExpr(params: {
  targetW: number;
  targetH: number;
  config: CameraKenBurnsConfig;
}): { filter: string; durationSec: number; appliedEffectId: "CAM05" } {
  const w = Math.max(2, Math.round(params.targetW));
  const h = Math.max(2, Math.round(params.targetH));
  const rawDur = Number.isFinite(params.config.durationSec)
    ? params.config.durationSec
    : 4.0;
  const durationSec = Number(Math.max(1.5, Math.min(12.0, rawDur)).toFixed(2));
  const rawScale = Number.isFinite(params.config.scale)
    ? params.config.scale
    : 1.12;
  const scale = Number(Math.max(1.05, Math.min(1.25, rawScale)).toFixed(3));
  const delta = Number((scale - 1).toFixed(4));
  const durFixed = durationSec.toFixed(2);
  const preset = params.config.preset ?? "zoom_in_center";

  if (preset === "zoom_in_center" || preset === "zoom_out_center") {
    const zExpr =
      preset === "zoom_out_center"
        ? `(${scale}-${delta}*clip(t/${durFixed},0,1))`
        : `(1+${delta}*clip(t/${durFixed},0,1))`;
    const filter = `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},scale=w='trunc(${w}*${zExpr}/2)*2':h='trunc(${h}*${zExpr}/2)*2':eval=frame,crop=${w}:${h}:x='(iw-${w})*0.5':y='(ih-${h})*0.38'`;
    return { filter, durationSec, appliedEffectId: "CAM05" };
  }

  const osW = Math.max(w + 2, Math.floor((w * scale) / 2) * 2);
  const osH = Math.max(h + 2, Math.floor((h * scale) / 2) * 2);
  const p = `clip(t/${durFixed},0,1)`;

  let xExpr: string;
  let yExpr: string;
  switch (preset) {
    case "pan_right_to_left":
      xExpr = `clip((iw-${w})*(1-${p}),0,iw-${w})`;
      yExpr = `clip((ih-${h})*0.42,0,ih-${h})`;
      break;
    case "tilt_top_to_bottom": {
      const ease = `(pow(${p},2)*(3-2*${p}))`;
      xExpr = `(iw-${w})*0.5`;
      yExpr = `clip((ih-${h})*${ease},0,ih-${h})`;
      break;
    }
    case "pan_left_to_right":
    default:
      xExpr = `clip((iw-${w})*${p},0,iw-${w})`;
      yExpr = `clip((ih-${h})*0.42,0,ih-${h})`;
      break;
  }

  const filter = `scale=${osW}:${osH}:force_original_aspect_ratio=increase,crop=${osW}:${osH},crop=${w}:${h}:x='${xExpr}':y='${yExpr}'`;
  return { filter, durationSec, appliedEffectId: "CAM05" };
}

