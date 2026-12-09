import type { AutoEditTransitionMode } from "@/types/agent";

export type P23CustomTransitionMode =
  | "custom_iris"
  | "custom_curtain"
  | "custom_diag_soft";

export interface P23TransitionDef {
  id: AutoEditTransitionMode;
  code: "TR04" | "TR05" | "TR06" | "TR07";
  label: string;
  description: string;
  isCustomExpr: boolean;
}

/**
 * P2.3 Advanced Transitions (TR04-TR07) supported by FFmpeg 5.1.4 WASM (`@ffmpeg/core@0.12.6`).
 */
export const P23_TRANSITION_DEFS: P23TransitionDef[] = [
  {
    id: "circle_open",
    code: "TR04",
    label: "Mở vòng tròn",
    description: "Chuyển cảnh mở rộng hình tròn từ tâm khung hình (circleopen).",
    isCustomExpr: false,
  },
  {
    id: "circle_close",
    code: "TR04",
    label: "Đóng vòng tròn",
    description: "Chuyển cảnh thu gọn hình tròn vào tâm khung hình (circleclose).",
    isCustomExpr: false,
  },
  {
    id: "pixelize",
    code: "TR05",
    label: "Chuyển điểm ảnh",
    description: "Hiệu ứng phân rã điểm ảnh retro giữa hai cảnh (pixelize).",
    isCustomExpr: false,
  },
  {
    id: "hblur",
    code: "TR06",
    label: "Chuyển mờ ngang",
    description: "Hiệu ứng làm mờ chuyển động ngang giữa hai cảnh (hblur).",
    isCustomExpr: false,
  },
  {
    id: "custom_iris",
    code: "TR07",
    label: "Iris Zoom (Custom)",
    description:
      "Mở ống kính tròn mượt từ tâm ra góc bằng biểu thức custom xfade whitelisted.",
    isCustomExpr: true,
  },
  {
    id: "custom_curtain",
    code: "TR07",
    label: "Mở rèm đôi (Custom)",
    description:
      "Tách rèm đối xứng từ trục dọc giữa ra hai biên bằng biểu thức custom xfade whitelisted.",
    isCustomExpr: true,
  },
  {
    id: "custom_diag_soft",
    code: "TR07",
    label: "Chéo mềm (Custom)",
    description:
      "Quét chéo có dải chuyển mềm mượt giữa hai cảnh bằng biểu thức custom xfade whitelisted.",
    isCustomExpr: true,
  },
];

/**
 * Whitelisted custom FFmpeg 5.1.4 `xfade=transition=custom:expr='...'` expressions.
 * Note: In FFmpeg 5.1.4 `vf_xfade`, `P` decreases from `1` (start, 100% A) to `0` (end, 100% B),
 * so `(1-P)` represents forward transition progress `0 -> 1`.
 * Commas are backslash-escaped (`\,`) so filtergraph parsers never split inside `expr`.
 */
export const WHITELISTED_CUSTOM_XFADE_EXPRS: Record<
  P23CustomTransitionMode,
  string
> = {
  custom_iris:
    "if(lt(hypot(X-W/2\\,Y-H/2)\\,(1-P)*(hypot(W/2\\,H/2)+1))\\,B\\,A)",
  custom_curtain: "if(lt(abs(X-W/2)\\,(1-P)*(W/2+1))\\,B\\,A)",
  custom_diag_soft:
    "A*(1-clip(((X/W+Y/H)/2+(1-P)*1.25-1)/0.25\\,0\\,1))+B*clip(((X/W+Y/H)/2+(1-P)*1.25-1)/0.25\\,0\\,1)",
};

export type StandardXfadeTransitionMode = Exclude<
  AutoEditTransitionMode,
  "cut" | P23CustomTransitionMode
>;

export const STANDARD_XFADE_TRANSITION_MAP: Record<
  StandardXfadeTransitionMode,
  string
> = {
  dissolve: "dissolve",
  flash_white: "fadewhite",
  warm_flash: "fadewhite",
  slide_left: "smoothleft",
  zoom_in: "zoomin",
  slide_up: "smoothup",
  slide_down: "smoothdown",
  wipe_left: "wipeleft",
  wipe_right: "wiperight",
  wipe_up: "wipeup",
  wipe_down: "wipedown",
  diag_tl: "diagtl",
  diag_tr: "diagtr",
  diag_bl: "diagbl",
  diag_br: "diagbr",
  circle_open: "circleopen",
  circle_close: "circleclose",
  pixelize: "pixelize",
  hblur: "hblur",
};

/**
 * Type guard checking whether a transition mode uses a whitelisted TR07 custom xfade expression.
 */
export function isCustomTransitionMode(
  mode: AutoEditTransitionMode
): mode is P23CustomTransitionMode {
  return (
    mode === "custom_iris" ||
    mode === "custom_curtain" ||
    mode === "custom_diag_soft"
  );
}

/**
 * Builds the `xfade=...` filter segment for standard, TR01-TR06, and whitelisted TR07 custom modes.
 * Returns `null` for `"cut"`.
 */
export function buildXfadeFilterSegment(params: {
  mode: AutoEditTransitionMode;
  durationSec: number;
  offsetSec: number;
}): string | null {
  const { mode, durationSec, offsetSec } = params;
  if (mode === "cut") {
    return null;
  }

  const safeDur = Number.isFinite(durationSec)
    ? Math.max(0.01, durationSec)
    : 0.35;
  const safeOffset = Number.isFinite(offsetSec) ? Math.max(0, offsetSec) : 0;
  const d = safeDur.toFixed(3);
  const off = safeOffset.toFixed(3);

  if (isCustomTransitionMode(mode)) {
    const expr = WHITELISTED_CUSTOM_XFADE_EXPRS[mode];
    return `xfade=transition=custom:expr='${expr}':duration=${d}:offset=${off}`;
  }

  const name = STANDARD_XFADE_TRANSITION_MAP[mode] ?? "dissolve";
  return `xfade=transition=${name}:duration=${d}:offset=${off}`;
}
