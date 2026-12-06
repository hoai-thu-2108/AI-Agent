import type {
  AutoEditTextPosition,
  AutoEditTextPreset,
} from "@/lib/ai/skills/auto-edit-pacing.skill";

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
 * Splits a Vietnamese sentence (e.g. 18-24 words) into 2-3 short CapCut-style
 * caption chunks (6-8 words each) aligned along natural commas/clauses.
 */
export function splitVietnameseCaptions(
  text: string,
  sceneDurationSec: number
): Array<{ text: string; startSec: number; endSec: number }> {
  const cleaned = (text || "").trim().replace(/\s+/g, " ");
  if (!cleaned) return [];

  const totalWords = cleaned.split(" ").length;
  const safeDur = Math.max(2, sceneDurationSec || 8);

  if (totalWords <= 9) {
    return [{ text: cleaned, startSec: 0.1, endSec: Math.max(1.5, safeDur - 0.5) }];
  }

  // First split by punctuation (, . ! ? ;)
  const rawClauses = cleaned
    .split(/(?<=[,.!?;])\s+/)
    .map((c) => c.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  for (const clause of rawClauses) {
    const words = clause.split(" ");
    if (words.length <= 9) {
      if (chunks.length > 0 && chunks[chunks.length - 1].split(" ").length + words.length <= 9) {
        chunks[chunks.length - 1] = `${chunks[chunks.length - 1]} ${clause}`;
      } else {
        chunks.push(clause);
      }
    } else {
      // Split long clause evenly into ~7-word slices
      const parts = Math.min(3, Math.ceil(words.length / 7));
      const perPart = Math.ceil(words.length / parts);
      for (let i = 0; i < words.length; i += perPart) {
        chunks.push(words.slice(i, i + perPart).join(" "));
      }
    }
  }

  // Cap at 3 crisp chunks per 8s scene for fast readability & low WASM overhead
  while (chunks.length > 3) {
    const last = chunks.pop()!;
    chunks[chunks.length - 1] = `${chunks[chunks.length - 1]} ${last}`;
  }

  const usableDur = Math.max(1.8, safeDur - 0.65);
  const weightSum = chunks.reduce((acc, c) => acc + Math.max(3, c.split(" ").length), 0);
  let cursor = 0.1;

  return chunks.map((chunk, idx) => {
    const w = Math.max(3, chunk.split(" ").length);
    const sliceDur =
      idx === chunks.length - 1
        ? Math.max(0.8, usableDur - (cursor - 0.1))
        : Math.max(0.9, (usableDur * w) / weightSum);
    const startSec = Number(cursor.toFixed(2));
    const endSec = Number(Math.min(safeDur - 0.35, cursor + sliceDur).toFixed(2));
    cursor = endSec;
    return { text: chunk, startSec, endSec };
  });
}

/**
 * Renders crisp Vietnamese Unicode text onto a transparent PNG using HTML5 Canvas.
 * Note: `top` is placed at 8.5% (safely above KOC head/sunglasses, below TikTok status bar).
 * `bottom` uses 70% for Hook/Scene text (!compactCaption) and 76% for Auto-Caption (compactCaption).
 */
export async function renderVietnameseOverlayPng(params: {
  text: string;
  width: number;
  height: number;
  preset: AutoEditTextPreset;
  position: AutoEditTextPosition;
  compactCaption?: boolean;
}): Promise<Uint8Array> {
  const canvas = document.createElement("canvas");
  canvas.width = params.width;
  canvas.height = params.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D không khả dụng.");

  ctx.clearRect(0, 0, params.width, params.height);

  const fontScale = params.compactCaption ? 0.041 : 0.048;
  const fontSize = Math.round(params.width * fontScale);
  const lineHeight = Math.round(fontSize * 1.42);
  const maxTextWidth = Math.round(params.width * 0.82);

  if (params.preset === "fashion_serif") {
    ctx.font = `italic 600 ${Math.round(fontSize * 1.06)}px Georgia, "Times New Roman", serif`;
  } else if (params.preset === "bold_pop") {
    ctx.font = `800 ${Math.round(fontSize * 1.04)}px "Be Vietnam Pro", system-ui, -apple-system, sans-serif`;
  } else {
    ctx.font = `700 ${fontSize}px "Be Vietnam Pro", system-ui, -apple-system, sans-serif`;
  }
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const paragraphs = params.text.trim().split("\n");
  const lines: string[] = [];
  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width > maxTextWidth && current) {
        lines.push(current);
        current = word;
      } else {
        current = candidate;
      }
    }
    if (current) lines.push(current);
  }

  const totalHeight = lines.length * lineHeight;
  const startY =
    params.position === "top"
      ? Math.round(params.height * 0.085)
      : params.position === "bottom"
        ? Math.round(params.height * (params.compactCaption ? 0.76 : 0.70)) -
          totalHeight / 2
        : Math.round(params.height * 0.48) - totalHeight / 2;

  const centerX = Math.round(params.width / 2);
  const padX = Math.round(fontSize * 0.65);
  const padY = Math.round(fontSize * 0.35);

  lines.forEach((line, idx) => {
    const y = startY + idx * lineHeight;
    const textW = ctx.measureText(line).width;

    if (params.preset === "tiktok_pill") {
      const boxW = textW + padX * 2;
      const boxH = fontSize + padY * 1.6;
      ctx.fillStyle = "rgba(18, 15, 36, 0.78)";
      ctx.beginPath();
      ctx.roundRect(centerX - boxW / 2, y - boxH / 2, boxW, boxH, Math.round(fontSize * 0.35));
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.fillText(line, centerX, y + 1);
    } else if (params.preset === "viral_yellow") {
      ctx.lineWidth = Math.max(4, Math.round(fontSize * 0.16));
      ctx.strokeStyle = "rgba(15, 10, 28, 0.95)";
      ctx.lineJoin = "round";
      ctx.strokeText(line, centerX, y);
      ctx.fillStyle = "#fde047";
      ctx.fillText(line, centerX, y);
    } else if (params.preset === "glass_blur") {
      const boxW = textW + padX * 2.1;
      const boxH = fontSize + padY * 1.7;
      ctx.fillStyle = "rgba(255, 255, 255, 0.24)";
      ctx.beginPath();
      ctx.roundRect(centerX - boxW / 2, y - boxH / 2, boxW, boxH, Math.round(fontSize * 0.42));
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
      ctx.stroke();
      ctx.shadowColor = "rgba(18, 12, 36, 0.55)";
      ctx.shadowBlur = Math.round(fontSize * 0.22);
      ctx.shadowOffsetY = 2;
      ctx.fillStyle = "#ffffff";
      ctx.fillText(line, centerX, y + 1);
      ctx.shadowColor = "transparent";
      ctx.shadowBlur = 0;
    } else if (params.preset === "fashion_serif") {
      ctx.shadowColor = "rgba(0, 0, 0, 0.72)";
      ctx.shadowBlur = Math.round(fontSize * 0.4);
      ctx.shadowOffsetY = 3;
      ctx.fillStyle = "#fffaf0";
      ctx.fillText(line, centerX, y);
      ctx.shadowColor = "transparent";
      ctx.shadowBlur = 0;
    } else if (params.preset === "pastel_sticker") {
      const boxW = textW + padX * 2.1;
      const boxH = fontSize + padY * 1.7;
      ctx.fillStyle = "rgba(255, 241, 245, 0.94)";
      ctx.beginPath();
      ctx.roundRect(centerX - boxW / 2, y - boxH / 2, boxW, boxH, Math.round(fontSize * 0.5));
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = "#f472b6";
      ctx.stroke();
      ctx.fillStyle = "#3b1544";
      ctx.fillText(line, centerX, y + 1);
    } else if (params.preset === "bold_pop") {
      ctx.lineWidth = Math.max(5, Math.round(fontSize * 0.2));
      ctx.strokeStyle = "#6d28d9";
      ctx.lineJoin = "round";
      ctx.strokeText(line, centerX, y);
      ctx.shadowColor = "rgba(244, 63, 94, 0.65)";
      ctx.shadowBlur = Math.round(fontSize * 0.35);
      ctx.fillStyle = "#ffffff";
      ctx.fillText(line, centerX, y);
      ctx.shadowColor = "transparent";
      ctx.shadowBlur = 0;
    } else {
      ctx.shadowColor = "rgba(0, 0, 0, 0.75)";
      ctx.shadowBlur = Math.round(fontSize * 0.35);
      ctx.shadowOffsetY = 2;
      ctx.fillStyle = "#ffffff";
      ctx.fillText(line, centerX, y);
      ctx.shadowColor = "transparent";
      ctx.shadowBlur = 0;
    }
  });

  return canvasToPngBytes(canvas);
}

/**
 * Layer 2 Static Overlay (combines Cart-Pointer Watermark + Left-Mid Look Badge into 1 single PNG
 * to minimize FFmpeg input count and maximize render speed!).
 * Inspired by ref-16 ("Tủ đồ của Bun ↓") and ref-02/14/17 ("OOTD LOOK 1..4").
 */
export async function renderStaticBadgeLayerPng(params: {
  width: number;
  height: number;
  watermarkText?: string | null;
  lookBadgeText?: string | null;
}): Promise<Uint8Array | null> {
  const hasWm = Boolean(params.watermarkText?.trim());
  const hasLook = Boolean(params.lookBadgeText?.trim());
  if (!hasWm && !hasLook) return null;

  const canvas = document.createElement("canvas");
  canvas.width = params.width;
  canvas.height = params.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D không khả dụng.");

  ctx.clearRect(0, 0, params.width, params.height);

  // 1. Left-Mid Look Badge (ref-02, 14, 17): "OOTD" bold + "LOOK 1" slim at left-waist height (~46%)
  if (hasLook && params.lookBadgeText) {
    const leftX = Math.round(params.width * 0.065);
    const midY = Math.round(params.height * 0.46);
    const parts = params.lookBadgeText.trim().split("|");
    const topWord = (parts[0] || "OOTD").trim();
    const subWord = (parts[1] || "").trim();

    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.shadowColor = "rgba(0,0,0,0.65)";
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 2;

    const bigSize = Math.round(params.width * 0.046);
    ctx.font = `800 ${bigSize}px "Be Vietnam Pro", system-ui, sans-serif`;
    ctx.fillStyle = "rgba(255, 255, 255, 0.96)";
    ctx.fillText(topWord, leftX, midY);

    if (subWord) {
      const smallSize = Math.round(params.width * 0.032);
      ctx.font = `600 ${smallSize}px "Be Vietnam Pro", system-ui, sans-serif`;
      ctx.fillStyle = "rgba(255, 250, 220, 0.92)";
      ctx.fillText(subWord, leftX, midY + Math.round(bigSize * 0.95));
    }
    ctx.shadowColor = "transparent";
    ctx.shadowBlur = 0;
  }

  // 2. Bottom-Left Cart-Pointer Watermark (ref-16): above TikTok Shop yellow cart (~84% height)
  if (hasWm && params.watermarkText) {
    const wmSize = Math.round(params.width * 0.033);
    const leftX = Math.round(params.width * 0.055);
    const bottomY = Math.round(params.height * 0.845);

    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.font = `italic 600 ${wmSize}px Georgia, "Be Vietnam Pro", serif`;
    ctx.shadowColor = "rgba(0, 0, 0, 0.72)";
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 2;
    ctx.fillStyle = "rgba(255, 255, 255, 0.70)";
    ctx.fillText(params.watermarkText.trim(), leftX, bottomY);
    ctx.shadowColor = "transparent";
    ctx.shadowBlur = 0;
  }

  return canvasToPngBytes(canvas);
}

/**
 * Generates a warm orange-amber light leak PNG overlay used around cut points
 * together with xfade=fadewhite to create the ref-36 Warm Flash transition cleanly.
 */
export async function renderWarmLightLeakPng(
  width: number,
  height: number
): Promise<Uint8Array> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D không khả dụng.");

  const grad = ctx.createRadialGradient(
    width * 0.78,
    height * 0.35,
    width * 0.05,
    width * 0.5,
    height * 0.5,
    height * 0.75
  );
  grad.addColorStop(0, "rgba(255, 220, 145, 0.82)");
  grad.addColorStop(0.45, "rgba(255, 145, 55, 0.55)");
  grad.addColorStop(1, "rgba(235, 85, 25, 0.20)");

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
  return canvasToPngBytes(canvas);
}

/**
 * Renders a top-left Picture-in-Picture (PiP) card (product thumbnail + optional anti-hype score badge)
 * inspired by ref-30 & ref-34.
 */
export async function renderPipCardPng(params: {
  width: number;
  height: number;
  imageUrl?: string | null;
  badgeText?: string | null;
}): Promise<Uint8Array | null> {
  if (!params.imageUrl && !params.badgeText?.trim()) return null;

  const canvas = document.createElement("canvas");
  canvas.width = params.width;
  canvas.height = params.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D không khả dụng.");

  ctx.clearRect(0, 0, params.width, params.height);

  const cardW = Math.round(params.width * 0.28);
  const cardH = Math.round(cardW * 1.25);
  const x = Math.round(params.width * 0.05);
  const y = Math.round(params.height * 0.055);
  const radius = Math.round(cardW * 0.1);

  if (params.imageUrl) {
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.crossOrigin = "anonymous";
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Không tải được ảnh PiP"));
        el.src = params.imageUrl!;
      });

      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.45)";
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 6;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.roundRect(x - 4, y - 4, cardW + 8, cardH + 8, radius + 4);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, y, cardW, cardH, radius);
      ctx.clip();
      const scale = Math.max(cardW / img.naturalWidth, cardH / img.naturalHeight);
      const dw = img.naturalWidth * scale;
      const dh = img.naturalHeight * scale;
      ctx.drawImage(img, x + (cardW - dw) / 2, y + (cardH - dh) / 2, dw, dh);
      ctx.restore();
    } catch {
      // If CORS blocks thumbnail, still render the score pill cleanly
    }
  }

  if (params.badgeText?.trim()) {
    const label = params.badgeText.trim();
    const fontSize = Math.round(params.width * 0.032);
    ctx.font = `800 ${fontSize}px "Be Vietnam Pro", system-ui, sans-serif`;
    const tw = ctx.measureText(label).width;
    const pillW = Math.max(cardW, tw + 26);
    const pillH = Math.round(fontSize * 1.8);
    const pillY = params.imageUrl ? y + cardH + 10 : y;

    ctx.fillStyle = "rgba(18, 14, 34, 0.86)";
    ctx.beginPath();
    ctx.roundRect(x, pillY, pillW, pillH, Math.round(pillH / 2));
    ctx.fill();
    ctx.strokeStyle = "rgba(250, 204, 21, 0.85)";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = "#fde047";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, x + pillW / 2, pillY + pillH / 2 + 1);
  }

  return canvasToPngBytes(canvas);
}

/**
 * Renders top dual labels for 50/50 Split-Screen mode (ref-09: "ĐI HỌC" | "ĐI CHƠI").
 */
export async function renderSplitScreenLabelsPng(params: {
  width: number;
  height: number;
  leftLabel: string;
  rightLabel: string;
}): Promise<Uint8Array> {
  const canvas = document.createElement("canvas");
  canvas.width = params.width;
  canvas.height = params.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D không khả dụng.");

  ctx.clearRect(0, 0, params.width, params.height);
  const fontSize = Math.round(params.width * 0.044);
  ctx.font = `800 ${fontSize}px "Be Vietnam Pro", system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  // Subtle center divider line
  ctx.fillStyle = "rgba(255,255,255,0.65)";
  ctx.fillRect(Math.round(params.width / 2) - 2, 0, 4, params.height);

  const y = Math.round(params.height * 0.12);
  const drawPill = (label: string, cx: number) => {
    if (!label.trim()) return;
    const w = ctx.measureText(label).width + 36;
    const h = Math.round(fontSize * 1.75);
    ctx.fillStyle = "rgba(15, 12, 30, 0.82)";
    ctx.beginPath();
    ctx.roundRect(cx - w / 2, y - h / 2, w, h, Math.round(h / 2));
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.fillText(label, cx, y + 1);
  };

  drawPill(params.leftLabel, Math.round(params.width * 0.25));
  drawPill(params.rightLabel, Math.round(params.width * 0.75));
  return canvasToPngBytes(canvas);
}

