import type {
  CompositingBlendMode,
  CompositingLayerConfig,
  NormalizedLayerBounds,
  RegionalBlurConfig,
  SceneCompositingV2Config,
  SubjectMaskCompositingConfig,
} from "@/types/agent";

export const MAX_COMPOSITING_LAYERS_PER_SCENE = 5;

export interface PixelBounds {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ResolvedRegionalBlurConfig extends RegionalBlurConfig {
  pixelBounds: PixelBounds;
  effectiveSigma: number;
  startSec: number;
  endSec: number;
}

export interface ResolvedCompositingLayerConfig extends CompositingLayerConfig {
  pixelBounds: PixelBounds;
  startSec: number;
  endSec: number;
  effectiveOpacity: number;
}

export interface ResolvedCompositingPlan {
  active: boolean;
  totalLayerCount: number;
  droppedLayerCount: number;
  subjectMask: SubjectMaskCompositingConfig | null;
  regionalBlur: ResolvedRegionalBlurConfig | null;
  layers: ResolvedCompositingLayerConfig[];
  appliedMaskIds: string[];
  warnings: string[];
}

export interface CompositingLayerInputIndices {
  mediaIdx: number;
  maskIdx?: number;
}

export interface CompositingFilterInputMap {
  subjectMaskIdx?: number;
  replacementBgIdx?: number;
  textBehindIdx?: number;
  layerInputs: Record<string, CompositingLayerInputIndices>;
}

export interface BuildSceneCompositingFilterGraphParams {
  plan: ResolvedCompositingPlan;
  baseVideoLabel: string;
  outputLabel: string;
  targetW: number;
  targetH: number;
  targetFps: number;
  inputMap: CompositingFilterInputMap;
}

export interface BuiltCompositingFilterGraph {
  filterParts: string[];
  outputLabel: string;
}

const VALID_BLEND_MODES: ReadonlySet<CompositingBlendMode> = new Set([
  "screen",
  "overlay",
  "softlight",
  "multiply",
]);

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function finiteOr(value: number | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function toEvenDimension(value: number, minEven: number, maxEven: number): number {
  const clamped = clamp(Math.round(value), minEven, maxEven);
  const even = Math.floor(clamped / 2) * 2;
  return Math.max(minEven, Math.min(maxEven, even));
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function normalizeStreamLabel(label: string): string {
  const trimmed = label.trim();
  if (trimmed.startsWith("[") && trimmed.endsWith("]")) return trimmed;
  return `[${trimmed.replace(/^\[|\]$/g, "")}]`;
}

function resolveTimeWindow(
  startSec: number | undefined,
  endSec: number | undefined,
  sceneDurSec: number
): { startSec: number; endSec: number } {
  const safeDur = Math.max(0.1, finiteOr(sceneDurSec, 4));
  const minWindow = Math.min(0.05, safeDur);
  const start = clamp(finiteOr(startSec, 0), 0, Math.max(0, safeDur - minWindow));
  const end = clamp(finiteOr(endSec, safeDur), start + minWindow, safeDur);
  return {
    startSec: round3(start),
    endSec: round3(end),
  };
}

function sanitizeBlendMode(mode?: CompositingBlendMode): CompositingBlendMode {
  if (mode && VALID_BLEND_MODES.has(mode)) {
    return mode;
  }
  return "screen";
}

export function normalizeChromaHex(color?: string): string {
  const raw = (color ?? "").trim().replace(/^#/i, "").replace(/^0x/i, "");
  if (/^[0-9a-f]{6}$/i.test(raw)) {
    return `0x${raw.toLowerCase()}`;
  }
  if (/^[0-9a-f]{3}$/i.test(raw)) {
    const expanded = raw
      .split("")
      .map((ch) => ch + ch)
      .join("")
      .toLowerCase();
    return `0x${expanded}`;
  }
  return "0x00ff00";
}

/**
 * Converts normalized percentage bounds `[xPct, yPct, widthPct, heightPct]`
 * into even-dimension pixel bounds (`w, h >= 16`, multiples of 2) clamped
 * strictly inside `[0, targetW]` and `[0, targetH]`.
 */
export function resolveNormalizedBounds(
  bounds: NormalizedLayerBounds | undefined,
  targetW: number,
  targetH: number
): PixelBounds {
  const safeW = Math.max(16, Math.floor(finiteOr(targetW, 720) / 2) * 2);
  const safeH = Math.max(16, Math.floor(finiteOr(targetH, 1280) / 2) * 2);

  const xPct = clamp(finiteOr(bounds?.xPct, 58), 0, 95);
  const yPct = clamp(finiteOr(bounds?.yPct, 10), 0, 95);
  const widthPct = clamp(finiteOr(bounds?.widthPct, 36), 5, 100);
  const heightPct = clamp(finiteOr(bounds?.heightPct, 24), 5, 100);

  const w = toEvenDimension((widthPct / 100) * safeW, 16, safeW);
  const h = toEvenDimension((heightPct / 100) * safeH, 16, safeH);

  const maxX = Math.max(0, safeW - w);
  const maxY = Math.max(0, safeH - h);

  const x = Math.floor(clamp(Math.round((xPct / 100) * safeW), 0, maxX) / 2) * 2;
  const y = Math.floor(clamp(Math.round((yPct / 100) * safeH), 0, maxY) / 2) * 2;

  return { x, y, w, h };
}

function isSubjectMaskReady(sm?: SubjectMaskCompositingConfig): boolean {
  if (!sm?.enabled) return false;
  if (!sm.maskUrl?.trim()) return false;
  if (sm.mode === "bg_replace" && !sm.replacementBgUrl?.trim()) return false;
  if (sm.mode === "text_behind" && !sm.behindText?.trim()) return false;
  return true;
}

export function hasActiveSceneCompositing(
  cfg?: SceneCompositingV2Config
): boolean {
  if (!cfg) return false;
  if (isSubjectMaskReady(cfg.subjectMask)) return true;
  if (cfg.regionalBlur?.enabled) return true;
  if (
    Array.isArray(cfg.layers) &&
    cfg.layers.some((layer) => layer.enabled && Boolean(layer.sourceUrl?.trim()))
  ) {
    return true;
  }
  return false;
}

function addUniqueMaskId(list: string[], id: string): void {
  if (!list.includes(id)) {
    list.push(id);
  }
}

export function resolveSceneCompositingPlan(params: {
  config?: SceneCompositingV2Config;
  targetW: number;
  targetH: number;
  sceneDurSec: number;
}): ResolvedCompositingPlan {
  const { config, targetW, targetH, sceneDurSec } = params;
  const warnings: string[] = [];
  const appliedMaskIds: string[] = [];

  if (!config) {
    return {
      active: false,
      totalLayerCount: 0,
      droppedLayerCount: 0,
      subjectMask: null,
      regionalBlur: null,
      layers: [],
      appliedMaskIds,
      warnings,
    };
  }

  let usedSlots = 0;

  // 1. Subject Mask (MASK11 / MASK12 / MASK13)
  let resolvedSubjectMask: SubjectMaskCompositingConfig | null = null;
  if (config.subjectMask?.enabled) {
    const sm = config.subjectMask;
    if (!sm.maskUrl?.trim()) {
      warnings.push(
        "Tách chủ thể (Subject Mask) bị bỏ qua vì thiếu URL ảnh mask."
      );
    } else if (sm.mode === "bg_replace" && !sm.replacementBgUrl?.trim()) {
      warnings.push(
        "Thay nền sau chủ thể (MASK12) bị bỏ qua vì thiếu URL ảnh/video nền thay thế."
      );
    } else if (sm.mode === "text_behind" && !sm.behindText?.trim()) {
      warnings.push(
        "Chữ sau chủ thể (MASK13) bị bỏ qua vì chưa nhập nội dung chữ."
      );
    } else {
      resolvedSubjectMask = {
        ...sm,
        maskUrl: sm.maskUrl.trim(),
        bgBlurSigma: clamp(finiteOr(sm.bgBlurSigma, 14), 4, 30),
        behindTextYPct: clamp(finiteOr(sm.behindTextYPct, 32), 10, 90),
      };
      usedSlots += 1;
      if (sm.mode === "bg_blur") addUniqueMaskId(appliedMaskIds, "MASK11");
      else if (sm.mode === "bg_replace")
        addUniqueMaskId(appliedMaskIds, "MASK12");
      else if (sm.mode === "text_behind")
        addUniqueMaskId(appliedMaskIds, "MASK13");
    }
  }

  // 2. Regional Blur (MASK05)
  let resolvedRegionalBlur: ResolvedRegionalBlurConfig | null = null;
  if (config.regionalBlur?.enabled) {
    if (usedSlots < MAX_COMPOSITING_LAYERS_PER_SCENE) {
      const rb = config.regionalBlur;
      const { startSec, endSec } = resolveTimeWindow(
        rb.startSec,
        rb.endSec,
        sceneDurSec
      );
      resolvedRegionalBlur = {
        ...rb,
        pixelBounds: resolveNormalizedBounds(rb.bounds, targetW, targetH),
        effectiveSigma: round3(clamp(finiteOr(rb.sigma, 12), 2, 30)),
        startSec,
        endSec,
      };
      usedSlots += 1;
      addUniqueMaskId(appliedMaskIds, "MASK05");
    }
  }

  // 3. Multi-Layer Stack (MASK01-04, MASK06, MASK07, MASK08, MASK10)
  const rawLayers = Array.isArray(config.layers) ? config.layers : [];
  const validEnabledLayers: Array<{
    layer: CompositingLayerConfig;
    originalIdx: number;
  }> = [];

  for (let i = 0; i < rawLayers.length; i += 1) {
    const layer = rawLayers[i];
    if (!layer?.enabled) continue;
    if (!layer.sourceUrl?.trim()) {
      const label = layer.sourceLabel?.trim() || layer.id || `#${i + 1}`;
      warnings.push(
        `Lớp compositing "${label}" bị bỏ qua vì thiếu đường dẫn nguồn (sourceUrl).`
      );
      continue;
    }
    validEnabledLayers.push({ layer, originalIdx: i });
  }

  // Deterministic ascending sort by zIndex
  validEnabledLayers.sort((a, b) => {
    const za = finiteOr(a.layer.zIndex, 0);
    const zb = finiteOr(b.layer.zIndex, 0);
    if (za !== zb) return za - zb;
    return a.originalIdx - b.originalIdx;
  });

  const remainingSlots = Math.max(
    0,
    MAX_COMPOSITING_LAYERS_PER_SCENE - usedSlots
  );
  const droppedLayerCount = Math.max(
    0,
    validEnabledLayers.length - remainingSlots
  );

  if (droppedLayerCount > 0) {
    warnings.push(
      `Cảnh vượt giới hạn tối đa ${MAX_COMPOSITING_LAYERS_PER_SCENE} lớp compositing (MASK07): đã tự động bỏ qua ${droppedLayerCount} lớp có thứ tự zIndex cao nhất để tránh quá tải WASM.`
    );
  }

  const keptEntries = validEnabledLayers.slice(0, remainingSlots);
  const resolvedLayers: ResolvedCompositingLayerConfig[] = keptEntries.map(
    ({ layer }) => {
      const { startSec, endSec } = resolveTimeWindow(
        layer.startSec,
        layer.endSec,
        sceneDurSec
      );
      const defaultOpacity =
        layer.kind === "blend" || layer.kind === "double_exposure" ? 0.35 : 1.0;
      const effectiveOpacity = round3(
        clamp(finiteOr(layer.opacity, defaultOpacity), 0.1, 1.0)
      );

      if (layer.kind === "pip") {
        const shape = layer.maskShape ?? "rounded_rect";
        if (shape === "circle") addUniqueMaskId(appliedMaskIds, "MASK01");
        else if (shape === "rounded_rect")
          addUniqueMaskId(appliedMaskIds, "MASK02");
        else addUniqueMaskId(appliedMaskIds, "MASK03");

        if (finiteOr(layer.featherPx, 0) > 0) {
          addUniqueMaskId(appliedMaskIds, "MASK04");
        }
      } else if (layer.kind === "chroma_key") {
        addUniqueMaskId(appliedMaskIds, "MASK06");
      } else if (layer.kind === "blend") {
        addUniqueMaskId(appliedMaskIds, "MASK08");
      } else if (layer.kind === "double_exposure") {
        addUniqueMaskId(appliedMaskIds, "MASK10");
      }

      return {
        ...layer,
        sourceUrl: layer.sourceUrl.trim(),
        pixelBounds: resolveNormalizedBounds(layer.bounds, targetW, targetH),
        startSec,
        endSec,
        effectiveOpacity,
      };
    }
  );

  const totalLayerCount =
    (resolvedSubjectMask ? 1 : 0) +
    (resolvedRegionalBlur ? 1 : 0) +
    resolvedLayers.length;

  if (totalLayerCount > 1 || droppedLayerCount > 0) {
    addUniqueMaskId(appliedMaskIds, "MASK07");
  }

  return {
    active: totalLayerCount > 0,
    totalLayerCount,
    droppedLayerCount,
    subjectMask: resolvedSubjectMask,
    regionalBlur: resolvedRegionalBlur,
    layers: resolvedLayers,
    appliedMaskIds,
    warnings,
  };
}

/**
 * Builds canonical FFmpeg 5.1.4 WASM filter graph parts for a resolved scene
 * compositing plan. Always aligns pixel formats (`yuv420p` for `blend` and
 * `maskedmerge`; `rgba` for `alphamerge` and `chromakey`).
 */
export function buildSceneCompositingFilterGraph(
  params: BuildSceneCompositingFilterGraphParams
): BuiltCompositingFilterGraph {
  const { plan, baseVideoLabel, outputLabel, targetW, targetH, targetFps, inputMap } =
    params;

  const startLabel = normalizeStreamLabel(baseVideoLabel);
  const finalLabel = normalizeStreamLabel(outputLabel);

  if (!plan.active) {
    return { filterParts: [], outputLabel: startLabel };
  }

  const W = Math.max(16, Math.floor(finiteOr(targetW, 720) / 2) * 2);
  const H = Math.max(16, Math.floor(finiteOr(targetH, 1280) / 2) * 2);
  const fps = Math.max(1, Math.round(finiteOr(targetFps, 30)));

  const filterParts: string[] = [];
  let cur = startLabel;

  // Step 1 — Subject Mask (MASK11 / MASK12 / MASK13)
  // CRITICAL: Use format=gray + alphamerge + overlay (NOT yuv420p maskedmerge, which smears U=128/V=128 chroma 50/50!).
  if (plan.subjectMask && inputMap.subjectMaskIdx != null) {
    const sm = plan.subjectMask;
    const maskIdx = inputMap.subjectMaskIdx;

    if (sm.mode === "bg_blur") {
      const sigma = clamp(finiteOr(sm.bgBlurSigma, 14), 4, 30).toFixed(2);
      filterParts.push(
        `[${maskIdx}:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1,format=gray[sm_mask]`
      );
      filterParts.push(
        `${cur}split=2[sm_fg_src][sm_bg_src];[sm_bg_src]gblur=sigma=${sigma}[sm_bg];[sm_fg_src]format=rgba[sm_fg_rgba];[sm_fg_rgba][sm_mask]alphamerge[sm_fg_cut];[sm_bg][sm_fg_cut]overlay=0:0:shortest=1,format=yuv420p[comp_sm]`
      );
      cur = "[comp_sm]";
    } else if (sm.mode === "bg_replace" && inputMap.replacementBgIdx != null) {
      const bgIdx = inputMap.replacementBgIdx;
      filterParts.push(
        `[${maskIdx}:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1,format=gray[sm_mask]`
      );
      filterParts.push(
        `[${bgIdx}:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1,format=yuv420p[sm_newbg];${cur}format=rgba[sm_fg_rgba];[sm_fg_rgba][sm_mask]alphamerge[sm_fg_cut];[sm_newbg][sm_fg_cut]overlay=0:0:shortest=1,format=yuv420p[comp_sm]`
      );
      cur = "[comp_sm]";
    } else if (sm.mode === "text_behind" && inputMap.textBehindIdx != null) {
      const txtIdx = inputMap.textBehindIdx;
      filterParts.push(
        `[${maskIdx}:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1,format=gray[sm_mask]`
      );
      filterParts.push(
        `${cur}split=2[sm_fg_src][sm_bg_src];[sm_bg_src][${txtIdx}:v]overlay=0:0[sm_with_txt];[sm_fg_src]format=rgba[sm_fg_rgba];[sm_fg_rgba][sm_mask]alphamerge[sm_fg_cut];[sm_with_txt][sm_fg_cut]overlay=0:0:shortest=1,format=yuv420p[comp_sm]`
      );
      cur = "[comp_sm]";
    }
  }

  // Step 2 — Regional Blur (MASK05)
  if (plan.regionalBlur) {
    const rb = plan.regionalBlur;
    const b = rb.pixelBounds;
    const sigma = rb.effectiveSigma.toFixed(2);
    const s = rb.startSec.toFixed(3);
    const e = rb.endSec.toFixed(3);

    filterParts.push(
      `${cur}split=2[rb_base][rb_src];[rb_src]crop=${b.w}:${b.h}:${b.x}:${b.y},gblur=sigma=${sigma}[rb_blur];[rb_base][rb_blur]overlay=x=${b.x}:y=${b.y}:enable='between(t,${s},${e})'[comp_rb]`
    );
    cur = "[comp_rb]";
  }

  // Step 3 — Multi-Layer Stack (MASK07, sorted ascending by zIndex)
  for (let k = 0; k < plan.layers.length; k += 1) {
    const layer = plan.layers[k];
    const layerInput = inputMap.layerInputs[layer.id];
    if (!layerInput || layerInput.mediaIdx == null) continue;

    const mIdx = layerInput.mediaIdx;
    const mkIdx = layerInput.maskIdx;
    const b = layer.pixelBounds;
    const s = layer.startSec.toFixed(3);
    const e = layer.endSec.toFixed(3);
    const op = layer.effectiveOpacity;
    const opFilter =
      op < 0.99 ? `,colorchannelmixer=aa=${op.toFixed(3)}` : "";
    const outTag = `[comp_l_${k}]`;

    if (layer.kind === "pip") {
      filterParts.push(
        `[${mIdx}:v]scale=${b.w}:${b.h}:force_original_aspect_ratio=increase,crop=${b.w}:${b.h},setsar=1,format=rgba[pl_m_${k}]`
      );
      if (mkIdx != null) {
        filterParts.push(
          `[${mkIdx}:v]scale=${b.w}:${b.h},setsar=1,format=gray[pl_k_${k}]`
        );
        filterParts.push(
          `[pl_m_${k}][pl_k_${k}]alphamerge${opFilter}[pl_a_${k}]`
        );
        filterParts.push(
          `${cur}[pl_a_${k}]overlay=x=${b.x}:y=${b.y}:enable='between(t,${s},${e})':eof_action=pass${outTag}`
        );
      } else if (op < 0.99) {
        filterParts.push(
          `[pl_m_${k}]colorchannelmixer=aa=${op.toFixed(3)}[pl_a_${k}]`
        );
        filterParts.push(
          `${cur}[pl_a_${k}]overlay=x=${b.x}:y=${b.y}:enable='between(t,${s},${e})':eof_action=pass${outTag}`
        );
      } else {
        filterParts.push(
          `${cur}[pl_m_${k}]overlay=x=${b.x}:y=${b.y}:enable='between(t,${s},${e})':eof_action=pass${outTag}`
        );
      }
      cur = outTag;
    } else if (layer.kind === "chroma_key") {
      const hex = normalizeChromaHex(layer.chromaColor);
      const sim = clamp(finiteOr(layer.chromaSimilarity, 0.22), 0.05, 0.5).toFixed(3);
      const bld = clamp(finiteOr(layer.chromaBlend, 0.08), 0, 0.3).toFixed(3);

      filterParts.push(
        `[${mIdx}:v]scale=${b.w}:${b.h}:force_original_aspect_ratio=increase,crop=${b.w}:${b.h},setsar=1,format=rgba,chromakey=color=${hex}:similarity=${sim}:blend=${bld}${opFilter}[pl_ck_${k}]`
      );
      filterParts.push(
        `${cur}[pl_ck_${k}]overlay=x=${b.x}:y=${b.y}:enable='between(t,${s},${e})':eof_action=pass${outTag}`
      );
      cur = outTag;
    } else if (layer.kind === "blend" || layer.kind === "double_exposure") {
      const mode = sanitizeBlendMode(layer.blendMode);
      filterParts.push(
        `[${mIdx}:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1,fps=${fps},format=yuv420p[pl_bl_${k}];${cur}format=yuv420p[pl_base_${k}];[pl_base_${k}][pl_bl_${k}]blend=all_mode=${mode}:all_opacity=${op.toFixed(3)}:shortest=1${outTag}`
      );
      cur = outTag;
    }
  }

  if (filterParts.length === 0) {
    return { filterParts: [], outputLabel: startLabel };
  }

  // Rewrite the final produced stream label directly to the requested outputLabel
  if (cur !== finalLabel) {
    const lastIdx = filterParts.length - 1;
    if (filterParts[lastIdx].endsWith(cur)) {
      filterParts[lastIdx] =
        filterParts[lastIdx].slice(0, -cur.length) + finalLabel;
      cur = finalLabel;
    }
  }

  return {
    filterParts,
    outputLabel: cur,
  };
}
