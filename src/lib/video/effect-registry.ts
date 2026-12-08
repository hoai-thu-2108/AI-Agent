import { FFMPEG_WASM_CAPABILITY_MANIFEST } from "./capability-manifest";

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
    uiEnabled: false,
    requiredFilters: ["scale", "crop"],
    veoLipSyncPolicy: "restricted",
    resourceClass: "medium",
  },
  CAM02: {
    id: "CAM02",
    label: "Smooth Zoom",
    group: "camera",
    phase: "P1",
    defaultEnabled: false,
    uiEnabled: false,
    requiredFilters: ["scale", "crop"],
    veoLipSyncPolicy: "restricted",
    resourceClass: "medium",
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

