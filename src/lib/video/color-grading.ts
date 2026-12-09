import type {
  AutoEditColorPreset,
  AutoEditV2ColorGradingConfig,
  ColorBalanceConfig,
  ColorCurvesPreset,
} from "@/types/agent";
import {
  buildColorDenoiseFilter,
  buildColorFilmGrainFilter,
  buildColorGlowGraph,
  hasActiveColorEffectsP22,
} from "./color-effects-p22";
import {
  buildColorMatchFilters,
  buildHdrToSdrFilter,
  type HdrProbeInfo,
} from "./color-match-hdr";

// ---------------------------------------------------------------------------
// COL17 (existing) + COL18–COL21 (P1.5) Preset Metadata & Filter Builder
// ---------------------------------------------------------------------------

export interface ColorPresetDef {
  id: AutoEditColorPreset;
  featureId: string;
  label: string;
  shortLabel: string;
  description: string;
  filterExpr: string;
}

export const COLOR_PRESET_DEFS: ColorPresetDef[] = [
  {
    id: "raw",
    featureId: "COL00",
    label: "Gốc (Raw)",
    shortLabel: "Gốc",
    description: "Giữ nguyên màu gốc từ Veo 3 / video nguồn, không xử lý màu.",
    filterExpr: "",
  },
  {
    id: "clean_seoul",
    featureId: "COL17",
    label: "Clean Seoul",
    shortLabel: "Clean Seoul",
    description: "Sáng trong kiểu Hàn Quốc, da hồng hào nhẹ, tương phản dịu.",
    filterExpr: "eq=brightness=0.03:contrast=1.04:saturation=1.03",
  },
  {
    id: "warm_cafe",
    featureId: "COL17_WARM",
    label: "Warm Cafe",
    shortLabel: "Warm Cafe",
    description: "Ánh nắng ấm nhẹ kiểu quán cafe chiều, hợp tone kem/nâu/be.",
    filterExpr:
      "eq=brightness=0.01:contrast=1.03:saturation=1.04,colorbalance=rs=0.04:gs=0.01:bs=-0.04",
  },
  {
    id: "crisp_fabric",
    featureId: "COL17_CRISP",
    label: "Crisp Fabric",
    shortLabel: "Crisp Fabric",
    description: "Tăng độ sắc nét sợi vải và họa tiết, giữ màu trung thực.",
    filterExpr: "unsharp=5:5:0.45:5:5:0.0,eq=contrast=1.03",
  },
  {
    id: "moody_street",
    featureId: "COL18",
    label: "Moody Street",
    shortLabel: "Moody Street",
    description: "Tương phản gọn, ánh lạnh nhẹ ở vùng tối, giữ da và vải tự nhiên.",
    filterExpr:
      "eq=contrast=1.08:saturation=0.92,colorbalance=rs=-0.03:gs=0.01:bs=0.05",
  },
  {
    id: "vintage_film",
    featureId: "COL19",
    label: "Vintage Film",
    shortLabel: "Vintage Film",
    description: "Ám ấm nhẹ vùng trung, nâng nhẹ vùng tối mờ film retro dịu mắt.",
    filterExpr:
      "eq=saturation=0.94,colorbalance=rm=0.04:bm=-0.04,curves=master='0/0.04 0.5/0.51 1/0.96'",
  },
  {
    id: "soft_pastel",
    featureId: "COL20",
    label: "Soft Pastel",
    shortLabel: "Soft Pastel",
    description: "Sáng thoáng nhẹ nhàng, ánh hồng pastel dịu, giữ chi tiết vải trắng.",
    filterExpr:
      "eq=brightness=0.04:contrast=0.95:saturation=0.90,colorbalance=rm=0.02:bm=0.02",
  },
  {
    id: "luxury_fashion",
    featureId: "COL21",
    label: "Luxury Fashion",
    shortLabel: "Luxury",
    description: "Tương phản trung tính sắc nét, vùng sáng sạch và nổi vân chất vải.",
    filterExpr:
      "eq=contrast=1.07:saturation=1.02,colorbalance=rh=0.01:bh=0.01,unsharp=5:5:0.55:5:5:0.0",
  },
];

const COLOR_PRESET_MAP: Record<AutoEditColorPreset, ColorPresetDef> =
  COLOR_PRESET_DEFS.reduce(
    (acc, item) => {
      acc[item.id] = item;
      return acc;
    },
    {} as Record<AutoEditColorPreset, ColorPresetDef>
  );

/**
 * Pure deterministic base color preset filter expression.
 * Preserves 100% parity with existing `raw`, `clean_seoul` (COL17), `warm_cafe`, `crisp_fabric`
 * plus P1.5 presets `moody_street` (COL18), `vintage_film` (COL19), `soft_pastel` (COL20), `luxury_fashion` (COL21).
 */
export function getBaseColorPresetFilter(preset: AutoEditColorPreset): string {
  return COLOR_PRESET_MAP[preset]?.filterExpr ?? "";
}

// ---------------------------------------------------------------------------
// COL01: Strict `.cube` 3D LUT Parser & Validator
// ---------------------------------------------------------------------------

export const MAX_LUT_CUBE_SIZE = 33;
export const MAX_LUT_FILE_BYTES = 2 * 1024 * 1024; // 2 MB

export interface CubeLutValidationResult {
  valid: boolean;
  cubeSize?: number;
  title?: string;
  entryCount?: number;
  error?: string;
}

function measureUtf8Bytes(text: string): number {
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(text).length;
  }
  return text.length;
}

/**
 * Strictly validates an Adobe `.cube` 3D LUT text payload.
 * Never throws uncaught exceptions; returns clear Vietnamese error messages on invalid inputs.
 */
export function validateCubeLutText(
  text: string,
  fileName?: string
): CubeLutValidationResult {
  try {
    if (typeof text !== "string" || text.trim().length === 0) {
      return {
        valid: false,
        error: "File .cube trống hoặc không đọc được nội dung.",
      };
    }

    const byteLen = measureUtf8Bytes(text);
    if (byteLen > MAX_LUT_FILE_BYTES) {
      const mb = (byteLen / (1024 * 1024)).toFixed(2);
      return {
        valid: false,
        error: `File .cube quá lớn (${mb} MB, giới hạn tối đa 2 MB). Vui lòng chọn LUT nhẹ hơn.`,
      };
    }

    const normalized = text.replace(/^\uFEFF/, "");
    const lines = normalized.split(/\r?\n/);

    let title: string | undefined;
    let cubeSize: number | null = null;
    let has1DSize = false;
    let domainMin: [number, number, number] = [0, 0, 0];
    let domainMax: [number, number, number] = [1, 1, 1];
    let entryCount = 0;

    for (let i = 0; i < lines.length; i++) {
      const rawLine = lines[i].trim();
      if (!rawLine || rawLine.startsWith("#")) {
        continue;
      }

      if (/^TITLE\b/i.test(rawLine)) {
        const rest = rawLine.slice(5).trim();
        const unquoted =
          (rest.startsWith('"') && rest.endsWith('"')) ||
          (rest.startsWith("'") && rest.endsWith("'"))
            ? rest.slice(1, -1).trim()
            : rest;
        if (unquoted) {
          title = unquoted;
        }
        continue;
      }

      if (/^DOMAIN_MIN\b/i.test(rawLine)) {
        const parts = rawLine.split(/\s+/).slice(1);
        if (parts.length !== 3) {
          return {
            valid: false,
            error: `Dòng ${i + 1}: Khai báo DOMAIN_MIN không hợp lệ (cần đúng 3 giá trị số).`,
          };
        }
        const vals = parts.map((p) => Number(p));
        if (vals.some((v) => !Number.isFinite(v))) {
          return {
            valid: false,
            error: `Dòng ${i + 1}: Giá trị DOMAIN_MIN không phải số hợp lệ.`,
          };
        }
        domainMin = [vals[0], vals[1], vals[2]];
        continue;
      }

      if (/^DOMAIN_MAX\b/i.test(rawLine)) {
        const parts = rawLine.split(/\s+/).slice(1);
        if (parts.length !== 3) {
          return {
            valid: false,
            error: `Dòng ${i + 1}: Khai báo DOMAIN_MAX không hợp lệ (cần đúng 3 giá trị số).`,
          };
        }
        const vals = parts.map((p) => Number(p));
        if (vals.some((v) => !Number.isFinite(v))) {
          return {
            valid: false,
            error: `Dòng ${i + 1}: Giá trị DOMAIN_MAX không phải số hợp lệ.`,
          };
        }
        domainMax = [vals[0], vals[1], vals[2]];
        continue;
      }

      if (/^LUT_1D_SIZE\b/i.test(rawLine)) {
        has1DSize = true;
        continue;
      }

      if (/^LUT_3D_SIZE\b/i.test(rawLine)) {
        const parts = rawLine.split(/\s+/);
        if (parts.length !== 2 || !/^\d+$/.test(parts[1])) {
          return {
            valid: false,
            error: `Dòng ${i + 1}: Khai báo LUT_3D_SIZE không hợp lệ.`,
          };
        }
        const parsed = Number.parseInt(parts[1], 10);
        if (parsed > MAX_LUT_CUBE_SIZE) {
          return {
            valid: false,
            error: `Kích thước LUT 3D vượt quá 33×33×33 (phát hiện ${parsed}×${parsed}×${parsed}). Vui lòng chọn file .cube nhẹ hơn.`,
          };
        }
        if (parsed < 2) {
          return {
            valid: false,
            error: `Kích thước LUT 3D không hợp lệ (${parsed}). Yêu cầu số nguyên từ 2 đến 33.`,
          };
        }
        cubeSize = parsed;
        continue;
      }

      // Data line: must be exactly 3 finite numbers within [domainMin, domainMax]
      const tokens = rawLine.split(/\s+/);
      if (tokens.length !== 3) {
        return {
          valid: false,
          error: `Dòng ${i + 1}: Dữ liệu RGB không hợp lệ (cần đúng 3 giá trị R G B).`,
        };
      }

      for (let c = 0; c < 3; c++) {
        const v = Number(tokens[c]);
        if (!Number.isFinite(v)) {
          return {
            valid: false,
            error: `Dòng ${i + 1}: Giá trị RGB không phải số hợp lệ ("${tokens[c]}").`,
          };
        }
        if (v < domainMin[c] || v > domainMax[c]) {
          return {
            valid: false,
            error: `Dòng ${i + 1}: Giá trị RGB (${v}) nằm ngoài miền [${domainMin[c]}, ${domainMax[c]}].`,
          };
        }
      }

      entryCount += 1;
    }

    if (
      domainMin[0] >= domainMax[0] ||
      domainMin[1] >= domainMax[1] ||
      domainMin[2] >= domainMax[2]
    ) {
      return {
        valid: false,
        error: "Miền giá trị DOMAIN_MIN / DOMAIN_MAX không hợp lệ.",
      };
    }

    if (cubeSize === null) {
      if (has1DSize) {
        return {
          valid: false,
          error:
            "File .cube chỉ chứa LUT 1D (LUT_1D_SIZE), không hỗ trợ. Vui lòng dùng file LUT 3D có khai báo LUT_3D_SIZE.",
        };
      }
      return {
        valid: false,
        error: "File .cube thiếu khai báo LUT_3D_SIZE hợp lệ.",
      };
    }

    const expectedEntries = cubeSize * cubeSize * cubeSize;
    if (entryCount !== expectedEntries) {
      return {
        valid: false,
        error: `Số dòng dữ liệu RGB không khớp kích thước ${cubeSize}×${cubeSize}×${cubeSize} (cần ${expectedEntries}, phát hiện ${entryCount}).`,
      };
    }

    return {
      valid: true,
      cubeSize,
      title: title || fileName || undefined,
      entryCount,
    };
  } catch {
    return {
      valid: false,
      error: "Không thể phân tích file .cube (định dạng bị lỗi hoặc hỏng).",
    };
  }
}

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

/**
 * Generates a tiny deterministic identity 3D `.cube` LUT string for unit/QA testing.
 */
export function generateNeutralTestCube(size = 2): string {
  const n = Math.round(clamp(size, 2, MAX_LUT_CUBE_SIZE));
  const lines: string[] = [
    `TITLE "Neutral Test ${n}x${n}x${n}"`,
    `LUT_3D_SIZE ${n}`,
    "DOMAIN_MIN 0.0 0.0 0.0",
    "DOMAIN_MAX 1.0 1.0 1.0",
  ];
  const denom = n - 1;
  for (let b = 0; b < n; b++) {
    const bv = b / denom;
    for (let g = 0; g < n; g++) {
      const gv = g / denom;
      for (let r = 0; r < n; r++) {
        const rv = r / denom;
        lines.push(`${rv.toFixed(6)} ${gv.toFixed(6)} ${bv.toFixed(6)}`);
      }
    }
  }
  return `${lines.join("\n")}\n`;
}

/**
 * Generates a tiny deterministic warm-tinted 3D `.cube` LUT string for unit/QA testing.
 */
export function generateWarmTestCube(size = 4): string {
  const n = Math.round(clamp(size, 2, MAX_LUT_CUBE_SIZE));
  const lines: string[] = [
    `TITLE "Warm Test ${n}x${n}x${n}"`,
    `LUT_3D_SIZE ${n}`,
    "DOMAIN_MIN 0.0 0.0 0.0",
    "DOMAIN_MAX 1.0 1.0 1.0",
  ];
  const denom = n - 1;
  for (let b = 0; b < n; b++) {
    const bv = clamp((b / denom) * 0.93, 0, 1);
    for (let g = 0; g < n; g++) {
      const gv = clamp((g / denom) * 1.01, 0, 1);
      for (let r = 0; r < n; r++) {
        const rv = clamp((r / denom) * 1.06 + 0.01, 0, 1);
        lines.push(`${rv.toFixed(6)} ${gv.toFixed(6)} ${bv.toFixed(6)}`);
      }
    }
  }
  return `${lines.join("\n")}\n`;
}

// ---------------------------------------------------------------------------
// COL01–COL08, COL10–COL11, COL18–COL21 Unified Filter Graph Builder
// ---------------------------------------------------------------------------

function normalizePadLabel(label: string): string {
  const trimmed = label.trim();
  if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
    return trimmed;
  }
  return `[${trimmed}]`;
}

function hasNonZeroColorBalance(cb?: ColorBalanceConfig): boolean {
  if (!cb || !cb.enabled) return false;
  const vals = [
    cb.rs,
    cb.gs,
    cb.bs,
    cb.rm,
    cb.gm,
    cb.bm,
    cb.rh,
    cb.gh,
    cb.bh,
  ];
  return vals.some((v) => typeof v === "number" && Number.isFinite(v) && Math.abs(v) >= 0.001);
}

/**
 * Returns true if any V2 color grading control is active and non-neutral.
 */
export function hasActiveColorGradingV2(
  cfg?: AutoEditV2ColorGradingConfig
): boolean {
  if (!cfg) return false;

  if (cfg.lut?.enabled && Number.isFinite(cfg.lut.intensityPct) && cfg.lut.intensityPct > 0) {
    return true;
  }
  if (typeof cfg.brightness === "number" && Number.isFinite(cfg.brightness) && Math.abs(cfg.brightness) >= 0.001) {
    return true;
  }
  if (typeof cfg.contrast === "number" && Number.isFinite(cfg.contrast) && Math.abs(cfg.contrast - 1) >= 0.001) {
    return true;
  }
  if (typeof cfg.saturation === "number" && Number.isFinite(cfg.saturation) && Math.abs(cfg.saturation - 1) >= 0.001) {
    return true;
  }
  if (typeof cfg.exposure === "number" && Number.isFinite(cfg.exposure) && Math.abs(cfg.exposure) >= 0.005) {
    return true;
  }
  if (typeof cfg.temperatureK === "number" && Number.isFinite(cfg.temperatureK) && Math.abs(cfg.temperatureK - 6500) >= 25) {
    return true;
  }
  if (cfg.curves?.enabled && cfg.curves.preset && cfg.curves.preset !== "none") {
    return true;
  }
  if (hasNonZeroColorBalance(cfg.colorBalance)) {
    return true;
  }
  if (cfg.vignette?.enabled && Number.isFinite(cfg.vignette.intensityPct) && cfg.vignette.intensityPct >= 1) {
    return true;
  }
  if (typeof cfg.sharpen === "number" && Number.isFinite(cfg.sharpen) && cfg.sharpen >= 0.01) {
    return true;
  }
  if (hasActiveColorEffectsP22(cfg)) {
    return true;
  }
  if (cfg.hdrToSdr?.enabled) {
    return true;
  }
  if (cfg.colorMatch?.enabled) {
    return true;
  }

  return false;
}

const WHITELISTED_CURVES: Record<Exclude<ColorCurvesPreset, "none" | "custom">, string> = {
  soft_s: "0/0 0.25/0.22 0.5/0.5 0.75/0.79 1/1",
  warm_fade: "0/0.04 0.25/0.26 0.5/0.52 0.75/0.77 1/0.96",
  crisp_lift: "0/0.02 0.25/0.24 0.5/0.52 0.75/0.80 1/1",
};

export interface BuildColorGradingParams {
  preset: AutoEditColorPreset;
  colorV2?: AutoEditV2ColorGradingConfig;
  lutFilePathInMemfs?: string | null;
  probedHdr?: HdrProbeInfo | null;
  sceneNumber?: number;
  inputLabel: string;
  outputLabel: string;
}

export interface BuildColorGradingResult {
  filterGraph: string | null;
  usesSplitBlend: boolean;
  appliedIds: string[];
  notes?: string[];
}

/**
 * Compiles base preset + V2 color grading controls into a single deterministic
 * FFmpeg 5.1.4 WASM filter graph segment (`inputLabel` -> `outputLabel`).
 * Canonical order:
 *   1. COL14 (HDR -> SDR tone mapping)
 *   2. COL12 (hqdn3d image denoise)
 *   3. COL15 (Color Match safe eq + colorbalance)
 *   4. Base preset (COL17-21) + COL02-08 + COL10 + COL11
 *   5. COL01 (3D LUT .cube + intensity split/blend)
 *   6. COL13 (Dreamy Glow split + gblur + blend screen)
 *   7. COL09 (Film Grain noise — last so grain stays crisp)
 */
export function buildColorGradingFilterChain(
  params: BuildColorGradingParams
): BuildColorGradingResult {
  const {
    preset,
    colorV2,
    lutFilePathInMemfs,
    probedHdr,
    sceneNumber,
    inputLabel,
    outputLabel,
  } = params;
  const inPad = normalizePadLabel(inputLabel);
  const outPad = normalizePadLabel(outputLabel);

  const linearFilters: string[] = [];
  const appliedIds: string[] = [];
  const notes: string[] = [];

  // 0a. COL14: HDR -> SDR (must run FIRST before SDR color filters)
  if (colorV2?.hdrToSdr?.enabled) {
    const hdrRes = buildHdrToSdrFilter({
      cfg: colorV2.hdrToSdr,
      probedHdr,
    });
    if (hdrRes.filter && hdrRes.applied) {
      linearFilters.push(hdrRes.filter);
      appliedIds.push("COL14");
    } else if (hdrRes.reason) {
      notes.push(hdrRes.reason);
    }
  }

  // 0b. COL12: Lightweight video denoise (`hqdn3d`, before sharpening & grain)
  if (colorV2?.denoise?.enabled) {
    const denoiseFilter = buildColorDenoiseFilter(colorV2.denoise);
    if (denoiseFilter) {
      linearFilters.push(denoiseFilter);
      appliedIds.push("COL12");
    }
  }

  // 0c. COL15: Color Match to reference (safe product-preserving eq + colorbalance)
  if (colorV2?.colorMatch?.enabled) {
    const matchRes = buildColorMatchFilters({
      cfg: colorV2.colorMatch,
      sceneNumber,
    });
    if (matchRes.applied && matchRes.filters.length > 0) {
      linearFilters.push(...matchRes.filters);
      appliedIds.push("COL15");
    }
  }

  // 1. Base color preset (COL17 / COL18–COL21)
  const baseFilter = getBaseColorPresetFilter(preset);
  if (baseFilter) {
    linearFilters.push(baseFilter);
    const meta = COLOR_PRESET_MAP[preset];
    appliedIds.push(meta ? meta.featureId : preset);
  }

  if (colorV2) {
    // 2. COL02–COL04: Brightness / Contrast / Saturation merged into ONE eq filter
    const brightness =
      typeof colorV2.brightness === "number" && Number.isFinite(colorV2.brightness)
        ? clamp(colorV2.brightness, -0.2, 0.2)
        : 0;
    const contrast =
      typeof colorV2.contrast === "number" && Number.isFinite(colorV2.contrast)
        ? clamp(colorV2.contrast, 0.8, 1.3)
        : 1.0;
    const saturation =
      typeof colorV2.saturation === "number" && Number.isFinite(colorV2.saturation)
        ? clamp(colorV2.saturation, 0.6, 1.4)
        : 1.0;

    const hasBrightness = Math.abs(brightness) >= 0.001;
    const hasContrast = Math.abs(contrast - 1.0) >= 0.001;
    const hasSaturation = Math.abs(saturation - 1.0) >= 0.001;

    if (hasBrightness || hasContrast || hasSaturation) {
      linearFilters.push(
        `eq=brightness=${brightness.toFixed(3)}:contrast=${contrast.toFixed(3)}:saturation=${saturation.toFixed(3)}`
      );
      if (hasBrightness) appliedIds.push("COL02");
      if (hasContrast) appliedIds.push("COL03");
      if (hasSaturation) appliedIds.push("COL04");
    }

    // 3. COL05: Exposure (EV)
    if (typeof colorV2.exposure === "number" && Number.isFinite(colorV2.exposure)) {
      const ev = clamp(colorV2.exposure, -1.0, 1.0);
      if (Math.abs(ev) >= 0.005) {
        linearFilters.push(`exposure=exposure=${ev.toFixed(3)}`);
        appliedIds.push("COL05");
      }
    }

    // 4. COL06: Color Temperature (Kelvin)
    if (
      typeof colorV2.temperatureK === "number" &&
      Number.isFinite(colorV2.temperatureK)
    ) {
      const tempK = Math.round(clamp(colorV2.temperatureK, 4000, 9000));
      if (Math.abs(tempK - 6500) >= 25) {
        linearFilters.push(`colortemperature=temperature=${tempK}`);
        appliedIds.push("COL06");
      }
    }

    // 5. COL07: RGB Master Curves
    if (colorV2.curves?.enabled && colorV2.curves.preset !== "none") {
      const curvePreset = colorV2.curves.preset;
      if (curvePreset === "custom") {
        const s = clamp(colorV2.curves.shadowY ?? 0.25, 0.05, 0.4);
        const mRaw = clamp(colorV2.curves.midY ?? 0.5, 0.35, 0.65);
        const m = Math.min(0.65, Math.max(mRaw, s + 0.02));
        const hRaw = clamp(colorV2.curves.highlightY ?? 0.75, 0.6, 0.95);
        const h = Math.min(0.95, Math.max(hRaw, m + 0.02));
        linearFilters.push(
          `curves=master='0/0 0.25/${s.toFixed(2)} 0.5/${m.toFixed(2)} 0.75/${h.toFixed(2)} 1/1'`
        );
        appliedIds.push("COL07");
      } else if (curvePreset in WHITELISTED_CURVES) {
        linearFilters.push(
          `curves=master='${WHITELISTED_CURVES[curvePreset]}'`
        );
        appliedIds.push("COL07");
      }
    }

    // 6. COL08: Custom Color Balance
    if (hasNonZeroColorBalance(colorV2.colorBalance) && colorV2.colorBalance) {
      const cb = colorV2.colorBalance;
      const rs = clamp(cb.rs ?? 0, -0.25, 0.25);
      const gs = clamp(cb.gs ?? 0, -0.25, 0.25);
      const bs = clamp(cb.bs ?? 0, -0.25, 0.25);
      const rm = clamp(cb.rm ?? 0, -0.25, 0.25);
      const gm = clamp(cb.gm ?? 0, -0.25, 0.25);
      const bm = clamp(cb.bm ?? 0, -0.25, 0.25);
      const rh = clamp(cb.rh ?? 0, -0.25, 0.25);
      const gh = clamp(cb.gh ?? 0, -0.25, 0.25);
      const bh = clamp(cb.bh ?? 0, -0.25, 0.25);
      linearFilters.push(
        `colorbalance=rs=${rs.toFixed(3)}:gs=${gs.toFixed(3)}:bs=${bs.toFixed(3)}:rm=${rm.toFixed(3)}:gm=${gm.toFixed(3)}:bm=${bm.toFixed(3)}:rh=${rh.toFixed(3)}:gh=${gh.toFixed(3)}:bh=${bh.toFixed(3)}`
      );
      appliedIds.push("COL08");
    }

    // 7. COL10: Vignette
    if (colorV2.vignette?.enabled) {
      const pct = clamp(colorV2.vignette.intensityPct ?? 35, 10, 80);
      const angleRad = 0.25 + ((pct - 10) / 70) * (0.85 - 0.25);
      linearFilters.push(`vignette=angle=${angleRad.toFixed(3)}`);
      appliedIds.push("COL10");
    }

    // 8. COL11: Custom Sharpen
    if (typeof colorV2.sharpen === "number" && Number.isFinite(colorV2.sharpen)) {
      const amount = clamp(colorV2.sharpen, 0, 1.2);
      if (amount >= 0.01) {
        linearFilters.push(`unsharp=5:5:${amount.toFixed(2)}:5:5:0.0`);
        appliedIds.push("COL11");
      }
    }
  }

  // 9. COL01: 3D LUT `.cube` + blend intensity
  // 10. COL13: Dreamy Highlight Glow (split + gblur + blend screen)
  // 11. COL09: Film Grain (`noise`, applied LAST)
  const cleanLutPath =
    typeof lutFilePathInMemfs === "string" ? lutFilePathInMemfs.trim() : "";
  const lutIntensityPct =
    colorV2?.lut?.enabled && cleanLutPath.length > 0
      ? clamp(colorV2.lut.intensityPct ?? 80, 0, 100)
      : 0;
  const grainFilter = buildColorFilmGrainFilter(colorV2?.filmGrain);
  const hasGlow = Boolean(
    colorV2?.glow?.enabled && (colorV2.glow.intensityPct ?? 20) >= 1
  );

  const segments: string[] = [];
  let curLabel = inPad;
  let usesSplitBlend = false;

  // Stage A: linear filters + optional 100% LUT
  if (lutIntensityPct >= 99) {
    const escapedPath = cleanLutPath.replace(/'/g, "\\'");
    linearFilters.push(`lut3d=file='${escapedPath}'`);
    appliedIds.push("COL01");
  }

  if (linearFilters.length > 0) {
    const needsNextStage =
      (lutIntensityPct > 0 && lutIntensityPct < 99) ||
      hasGlow ||
      Boolean(grainFilter);
    const targetLbl = needsNextStage ? "[cl_lin]" : outPad;
    segments.push(`${curLabel}${linearFilters.join(",")}${targetLbl}`);
    curLabel = targetLbl;
  }

  // Stage B: fractional LUT split/blend (<99%)
  if (lutIntensityPct > 0 && lutIntensityPct < 99) {
    const escapedPath = cleanLutPath.replace(/'/g, "\\'");
    const opacity = (lutIntensityPct / 100).toFixed(3);
    const needsNextStage = hasGlow || Boolean(grainFilter);
    const targetLbl = needsNextStage ? "[cl_lut_out]" : outPad;
    segments.push(
      `${curLabel}split[cl_orig][cl_lut];[cl_lut]lut3d=file='${escapedPath}'[cl_luted];[cl_orig][cl_luted]blend=all_mode=normal:all_opacity=${opacity}${targetLbl}`
    );
    curLabel = targetLbl;
    usesSplitBlend = true;
    appliedIds.push("COL01");
  }

  // Stage C: COL13 Dreamy Highlight Glow
  if (hasGlow) {
    const needsNextStage = Boolean(grainFilter);
    const targetLbl = needsNextStage ? "[cl_glow_out]" : outPad;
    const glowRes = buildColorGlowGraph({
      cfg: colorV2?.glow,
      inputLabel: curLabel,
      outputLabel: targetLbl,
      tagPrefix: "cl_gl",
    });
    if (glowRes.active && glowRes.filterGraph) {
      segments.push(glowRes.filterGraph);
      curLabel = targetLbl;
      usesSplitBlend = true;
      appliedIds.push("COL13");
    }
  }

  // Stage D: COL09 Film Grain (last)
  if (grainFilter) {
    segments.push(`${curLabel}${grainFilter}${outPad}`);
    curLabel = outPad;
    appliedIds.push("COL09");
  }

  if (segments.length === 0) {
    return {
      filterGraph: null,
      usesSplitBlend: false,
      appliedIds: [],
      notes: notes.length > 0 ? notes : undefined,
    };
  }

  return {
    filterGraph: segments.join(";"),
    usesSplitBlend,
    appliedIds,
    notes: notes.length > 0 ? notes : undefined,
  };
}

// ---------------------------------------------------------------------------
// COL16: Personal Custom Color Presets (localStorage, SSR-safe)
// ---------------------------------------------------------------------------

const CUSTOM_COLOR_PRESETS_STORAGE_KEY =
  "ai_fashion_studio_custom_color_presets_v1";
const MAX_SAVED_CUSTOM_COLOR_PRESETS = 24;

export interface SavedCustomColorPreset {
  name: string;
  basePreset: AutoEditColorPreset;
  colorV2: AutoEditV2ColorGradingConfig;
  updatedAt: string;
}

export function loadCustomColorPresetsFromStorage(): SavedCustomColorPreset[] {
  if (typeof window === "undefined" || !window.localStorage) {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(CUSTOM_COLOR_PRESETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedCustomColorPreset =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof (item as SavedCustomColorPreset).name === "string" &&
        (item as SavedCustomColorPreset).name.trim().length > 0 &&
        typeof (item as SavedCustomColorPreset).basePreset === "string" &&
        typeof (item as SavedCustomColorPreset).colorV2 === "object" &&
        (item as SavedCustomColorPreset).colorV2 !== null
    );
  } catch {
    return [];
  }
}

export function saveCustomColorPresetToStorage(
  preset: Omit<SavedCustomColorPreset, "updatedAt"> & { updatedAt?: string }
): SavedCustomColorPreset[] {
  const trimmedName = preset.name.trim();
  if (!trimmedName) {
    return loadCustomColorPresetsFromStorage();
  }

  const nextItem: SavedCustomColorPreset = {
    name: trimmedName,
    basePreset: preset.basePreset,
    colorV2: {
      ...preset.colorV2,
      customPresetName: trimmedName,
    },
    updatedAt: preset.updatedAt || new Date().toISOString(),
  };

  const existing = loadCustomColorPresetsFromStorage().filter(
    (p) => p.name.trim().toLowerCase() !== trimmedName.toLowerCase()
  );
  const updated = [nextItem, ...existing].slice(
    0,
    MAX_SAVED_CUSTOM_COLOR_PRESETS
  );

  if (typeof window !== "undefined" && window.localStorage) {
    try {
      window.localStorage.setItem(
        CUSTOM_COLOR_PRESETS_STORAGE_KEY,
        JSON.stringify(updated)
      );
    } catch {
      // Ignore quota / private-mode storage errors
    }
  }

  return updated;
}

export function deleteCustomColorPresetFromStorage(
  name: string
): SavedCustomColorPreset[] {
  const target = name.trim().toLowerCase();
  const updated = loadCustomColorPresetsFromStorage().filter(
    (p) => p.name.trim().toLowerCase() !== target
  );

  if (typeof window !== "undefined" && window.localStorage) {
    try {
      window.localStorage.setItem(
        CUSTOM_COLOR_PRESETS_STORAGE_KEY,
        JSON.stringify(updated)
      );
    } catch {
      // Ignore storage errors
    }
  }

  return updated;
}
