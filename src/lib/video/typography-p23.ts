import type {
  AnimatedStickerConfig,
  StickerPresetId,
  TextMarqueeConfig,
} from "@/types/agent";

export const MAX_STICKERS_PER_SCENE = 3;

export interface StickerPresetDef {
  id: StickerPresetId;
  label: string;
  bgFrom: string;
  bgTo: string;
  borderColor: string;
  textColor: string;
  shadowColor: string;
}

export const STICKER_PRESET_DEFS: Record<StickerPresetId, StickerPresetDef> = {
  hot_fire: {
    id: "hot_fire",
    label: "🔥 HOT",
    bgFrom: "#ff416c",
    bgTo: "#ff4b2b",
    borderColor: "#ffffff",
    textColor: "#ffffff",
    shadowColor: "rgba(255, 65, 108, 0.45)",
  },
  sparkle_new: {
    id: "sparkle_new",
    label: "✨ NEW",
    bgFrom: "#7c3aed",
    bgTo: "#ec4899",
    borderColor: "#ffffff",
    textColor: "#ffffff",
    shadowColor: "rgba(124, 58, 237, 0.45)",
  },
  perfect_100: {
    id: "perfect_100",
    label: "💯 XỊN",
    bgFrom: "#0f172a",
    bgTo: "#312e81",
    borderColor: "#ffffff",
    textColor: "#fde047",
    shadowColor: "rgba(15, 23, 42, 0.50)",
  },
  shop_bag: {
    id: "shop_bag",
    label: "🛍️ CHỐT",
    bgFrom: "#f59e0b",
    bgTo: "#ea580c",
    borderColor: "#ffffff",
    textColor: "#ffffff",
    shadowColor: "rgba(234, 88, 12, 0.45)",
  },
  five_star: {
    id: "five_star",
    label: "⭐ 5 SAO",
    bgFrom: "#059669",
    bgTo: "#0d9488",
    borderColor: "#ffffff",
    textColor: "#ffffff",
    shadowColor: "rgba(5, 150, 105, 0.45)",
  },
  heart_love: {
    id: "heart_love",
    label: "💖 YÊU",
    bgFrom: "#f43f5e",
    bgTo: "#db2777",
    borderColor: "#ffffff",
    textColor: "#ffffff",
    shadowColor: "rgba(244, 63, 94, 0.45)",
  },
};

export const DEFAULT_TEXT_MARQUEE: TextMarqueeConfig = {
  enabled: false,
  text: "✨ Freeship đơn hôm nay · Bấm giỏ hàng góc trái ↓ ✨",
  position: "top_safe",
  direction: "rtl",
  speedPxPerSec: 130,
  textColor: "#ffffff",
  bgColor: "rgba(15, 23, 42, 0.72)",
};

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

function fmt(val: number): string {
  const rounded = Number(val.toFixed(3));
  return Object.is(rounded, -0) ? "0" : String(rounded);
}

function sanitizeDimension(val: number, fallback: number): number {
  return Number.isFinite(val) && val > 0 ? Math.round(val) : fallback;
}

async function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Xuất PNG overlay thất bại."))),
      "image/png"
    );
  });
  return new Uint8Array(await blob.arrayBuffer());
}

/**
 * TXT12: Clamps sticker dimensions (80..220px) and top-left coordinates strictly
 * inside the TikTok 9:16 safe area (left >= 4%W, right <= 85%W, top >= 8%H, bottom <= 78%H).
 */
export function clampStickerToSafeArea(params: {
  xPct: number;
  yPct: number;
  sizePx: number;
  targetW: number;
  targetH: number;
}): { xPx: number; yPx: number; sizePx: number } {
  const targetW = sanitizeDimension(params.targetW, 720);
  const targetH = sanitizeDimension(params.targetH, 1280);

  const rawSize = Number.isFinite(params.sizePx) ? params.sizePx : 140;
  const sizePx = Math.round(clamp(rawSize, 80, 220));

  const minX = Math.ceil(targetW * 0.04);
  const maxX = Math.max(minX, Math.floor(targetW * 0.85) - sizePx);
  const minY = Math.ceil(targetH * 0.08);
  const maxY = Math.max(minY, Math.floor(targetH * 0.78) - sizePx);

  const safeXPct = clamp(Number.isFinite(params.xPct) ? params.xPct : 10, 0, 100);
  const safeYPct = clamp(Number.isFinite(params.yPct) ? params.yPct : 18, 0, 100);

  const desiredX = Math.round((targetW * safeXPct) / 100);
  const desiredY = Math.round((targetH * safeYPct) / 100);

  return {
    xPx: Math.round(clamp(desiredX, minX, maxX)),
    yPx: Math.round(clamp(desiredY, minY, maxY)),
    sizePx,
  };
}

/**
 * TXT12: Renders a built-in Vietnamese fashion KOC die-cut sticker badge (<= 220x220px)
 * onto an offscreen Canvas with zero external asset/license risk.
 */
export async function renderAnimatedStickerPng(params: {
  presetId: StickerPresetId;
  customLabel?: string;
  sizePx?: number;
}): Promise<Uint8Array> {
  const rawSize =
    typeof params.sizePx === "number" && Number.isFinite(params.sizePx)
      ? params.sizePx
      : 140;
  const sizePx = Math.round(clamp(rawSize, 80, 220));

  const canvas = document.createElement("canvas");
  canvas.width = sizePx;
  canvas.height = sizePx;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D không khả dụng.");

  ctx.clearRect(0, 0, sizePx, sizePx);

  const preset =
    STICKER_PRESET_DEFS[params.presetId] ?? STICKER_PRESET_DEFS.hot_fire;

  const customClean = (params.customLabel || "").normalize("NFC").trim();
  const label = customClean
    ? Array.from(customClean).slice(0, 10).join("")
    : preset.label;

  const margin = Math.max(8, Math.round(sizePx * 0.08));
  const badgeW = sizePx - margin * 2;
  const badgeH = Math.round(badgeW * 0.54);
  const badgeX = margin;
  const badgeY = Math.round((sizePx - badgeH) / 2);
  const radius = Math.round(badgeH / 2);
  const dieCutStroke = Math.max(4, Math.round(sizePx * 0.05));

  // 1. Soft drop shadow + white die-cut outer sticker border
  ctx.save();
  ctx.shadowColor = preset.shadowColor;
  ctx.shadowBlur = Math.max(6, Math.round(sizePx * 0.08));
  ctx.shadowOffsetY = Math.max(2, Math.round(sizePx * 0.03));

  ctx.lineJoin = "round";
  ctx.lineWidth = dieCutStroke * 2;
  ctx.strokeStyle = preset.borderColor;
  ctx.beginPath();
  ctx.roundRect(badgeX, badgeY, badgeW, badgeH, radius);
  ctx.stroke();
  ctx.restore();

  // 2. Vibrant gradient badge fill
  const grad = ctx.createLinearGradient(
    badgeX,
    badgeY,
    badgeX + badgeW,
    badgeY + badgeH
  );
  grad.addColorStop(0, preset.bgFrom);
  grad.addColorStop(1, preset.bgTo);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect(badgeX, badgeY, badgeW, badgeH, radius);
  ctx.fill();

  // 3. Subtle inner highlight rim for crisp sticker depth
  ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(
    badgeX + 2,
    badgeY + 2,
    Math.max(4, badgeW - 4),
    Math.max(4, badgeH - 4),
    Math.max(2, radius - 2)
  );
  ctx.stroke();

  // 4. Bold auto-fitted emoji + Vietnamese label
  const padX = Math.max(8, Math.round(badgeW * 0.1));
  const maxTextW = Math.max(20, badgeW - padX * 2);
  let fontSize = Math.round(badgeH * 0.44);
  const minFontSize = 11;

  const setStickerFont = (size: number) => {
    ctx.font = `800 ${size}px "Be Vietnam Pro", system-ui, -apple-system, sans-serif`;
  };
  setStickerFont(fontSize);

  while (ctx.measureText(label).width > maxTextW && fontSize > minFontSize) {
    fontSize -= 1;
    setStickerFont(fontSize);
  }

  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = preset.textColor;
  ctx.shadowColor = "rgba(15, 23, 42, 0.32)";
  ctx.shadowBlur = 3;
  ctx.shadowOffsetY = 1;
  ctx.fillText(label, sizePx / 2, sizePx / 2 + 1, maxTextW);
  ctx.restore();

  return canvasToPngBytes(canvas);
}

/**
 * TXT12: Builds a 100% FFmpeg 5.1.4 WASM-safe sticker overlay filter with
 * bounce/float/none Y-axis motion clamped inside the TikTok 9:16 safe area.
 */
export function buildStickerOverlayFilter(params: {
  config: AnimatedStickerConfig;
  baseLabel: string;
  stickerInputIdx: number;
  outputLabel: string;
  targetW: number;
  targetH: number;
  sceneDurSec: number;
}): {
  filter: string;
  startSec: number;
  endSec: number;
  xPx: number;
  yPx: number;
  sizePx: number;
} {
  const maxDur =
    Number.isFinite(params.sceneDurSec) && params.sceneDurSec > 0
      ? params.sceneDurSec
      : 0;
  const startSec = Number(
    clamp(params.config.startSec ?? 0, 0, maxDur).toFixed(3)
  );
  const endSec = Number(
    clamp(params.config.endSec ?? maxDur, startSec, maxDur).toFixed(3)
  );

  const { xPx, yPx, sizePx } = clampStickerToSafeArea({
    xPct: params.config.xPct,
    yPct: params.config.yPct,
    sizePx: params.config.sizePx ?? 140,
    targetW: params.targetW,
    targetH: params.targetH,
  });

  const s = fmt(startSec);
  const e = fmt(endSec);
  const motion = params.config.motion ?? "bounce";

  let yExpr: string;
  if (motion === "float") {
    yExpr = `${yPx}+round(sin((t-${s})*3.2)*8)`;
  } else if (motion === "none") {
    yExpr = `${yPx}`;
  } else {
    yExpr = `${yPx}-round(abs(sin((t-${s})*5.5))*12)`;
  }

  const filter =
    `${params.baseLabel}[${params.stickerInputIdx}:v]` +
    `overlay=x=${xPx}:y='${yExpr}':enable='between(t,${s},${e})':shortest=1` +
    `${params.outputLabel}`;

  return {
    filter,
    startSec,
    endSec,
    xPx,
    yPx,
    sizePx,
  };
}

/**
 * TXT15: Renders a horizontal marquee ticker strip sized by actual measured
 * Vietnamese text width + 48px padding per side (capped at 2400px with font auto-shrink)
 * so text is never clipped at 720p or 1080p.
 */
export async function renderMarqueeStripPng(params: {
  text: string;
  targetW: number;
  targetH: number;
  textColor?: string;
  bgColor?: string;
}): Promise<{ png: Uint8Array; stripWidth: number; stripHeight: number }> {
  const targetW = sanitizeDimension(params.targetW, 720);
  sanitizeDimension(params.targetH, 1280);

  const label =
    (params.text || "").normalize("NFC").replace(/\s+/g, " ").trim() ||
    DEFAULT_TEXT_MARQUEE.text;

  const padX = 48;
  const maxStripW = 2400;
  const maxTextW = maxStripW - padX * 2;

  // Measure on a scratch 1x1 canvas first so final strip uses exact measured width
  const measureCanvas = document.createElement("canvas");
  measureCanvas.width = 1;
  measureCanvas.height = 1;
  const measureCtx = measureCanvas.getContext("2d");
  if (!measureCtx) throw new Error("Canvas 2D không khả dụng.");

  let fontSize = Math.max(18, Math.round(targetW * 0.036));
  const minFontSize = Math.max(12, Math.round(targetW * 0.02));
  const setMarqueeFont = (c: CanvasRenderingContext2D, size: number) => {
    c.font = `700 ${size}px "Be Vietnam Pro", system-ui, -apple-system, sans-serif`;
  };

  setMarqueeFont(measureCtx, fontSize);
  let measuredW = measureCtx.measureText(label).width;

  while (measuredW > maxTextW && fontSize > minFontSize) {
    fontSize -= 2;
    setMarqueeFont(measureCtx, fontSize);
    measuredW = measureCtx.measureText(label).width;
  }

  const rawStripW = Math.ceil(measuredW) + padX * 2;
  const evenStripW = Math.ceil(rawStripW / 2) * 2;
  const stripWidth = Math.min(maxStripW, Math.max(240, evenStripW));
  const stripHeight = Math.max(40, Math.ceil((fontSize * 1.9) / 2) * 2);

  const canvas = document.createElement("canvas");
  canvas.width = stripWidth;
  canvas.height = stripHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D không khả dụng.");

  ctx.clearRect(0, 0, stripWidth, stripHeight);

  const inset = 2;
  const pillW = stripWidth - inset * 2;
  const pillH = stripHeight - inset * 2;
  const radius = Math.round(pillH / 2);

  ctx.fillStyle =
    params.bgColor?.trim() ||
    DEFAULT_TEXT_MARQUEE.bgColor ||
    "rgba(15, 23, 42, 0.72)";
  ctx.beginPath();
  ctx.roundRect(inset, inset, pillW, pillH, radius);
  ctx.fill();

  ctx.strokeStyle = "rgba(255, 255, 255, 0.24)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(inset, inset, pillW, pillH, radius);
  ctx.stroke();

  setMarqueeFont(ctx, fontSize);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle =
    params.textColor?.trim() || DEFAULT_TEXT_MARQUEE.textColor || "#ffffff";
  ctx.shadowColor = "rgba(0, 0, 0, 0.35)";
  ctx.shadowBlur = 3;
  ctx.shadowOffsetY = 1;
  ctx.fillText(label, stripWidth / 2, stripHeight / 2 + 1, stripWidth - padX * 2);

  const png = await canvasToPngBytes(canvas);
  return { png, stripWidth, stripHeight };
}

/**
 * TXT15: Builds an FFmpeg 5.1.4 WASM-safe horizontal scrolling marquee overlay filter
 * positioned at TikTok 9:16 safe top (`0.085*H`) or bottom (`0.68*H`) coordinates.
 */
export function buildMarqueeOverlayFilter(params: {
  config: TextMarqueeConfig;
  stripWidth: number;
  stripHeight: number;
  baseLabel: string;
  marqueeInputIdx: number;
  outputLabel: string;
  targetW: number;
  targetH: number;
  sceneDurSec: number;
}): { filter: string; yPx: number; startSec: number; endSec: number } {
  sanitizeDimension(params.targetW, 720);
  const targetH = sanitizeDimension(params.targetH, 1280);

  const maxDur =
    Number.isFinite(params.sceneDurSec) && params.sceneDurSec > 0
      ? params.sceneDurSec
      : 0;
  const startSec = Number(
    clamp(params.config.startSec ?? 0, 0, maxDur).toFixed(3)
  );
  const endSec = Number(
    clamp(params.config.endSec ?? maxDur, startSec, maxDur).toFixed(3)
  );

  const position = params.config.position ?? "top_safe";
  const yPx =
    position === "bottom_safe"
      ? Math.round(targetH * 0.68)
      : Math.round(targetH * 0.085);

  const rawSpeed =
    typeof params.config.speedPxPerSec === "number" &&
    Number.isFinite(params.config.speedPxPerSec)
      ? params.config.speedPxPerSec
      : 130;
  const speed = Math.round(clamp(rawSpeed, 60, 280));

  const sw = Math.max(
    2,
    Math.min(2400, Math.round(params.stripWidth || 240))
  );
  // Keep stripHeight referenced cleanly for sanity/future clamping if needed
  void params.stripHeight;

  const s = fmt(startSec);
  const e = fmt(endSec);
  const direction = params.config.direction ?? "rtl";

  const xExpr =
    direction === "ltr"
      ? `-${sw}+mod((t-${s})*${speed},W+${sw})`
      : `W-mod((t-${s})*${speed},W+${sw})`;

  const filter =
    `${params.baseLabel}[${params.marqueeInputIdx}:v]` +
    `overlay=x='${xExpr}':y=${yPx}:enable='between(t,${s},${e})':shortest=1` +
    `${params.outputLabel}`;

  return {
    filter,
    yPx,
    startSec,
    endSec,
  };
}
