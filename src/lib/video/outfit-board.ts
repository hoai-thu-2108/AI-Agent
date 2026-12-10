import type { StylingAccessoryItem, StylingSlot } from "@/types/agent";

export interface OutfitBoardResult {
  blob: Blob;
  dataUrl: string;
  includedCount: number;
}

const SLOT_LABELS: Record<StylingSlot, string> = {
  full_set: "Nguyên Set",
  inner_top: "Áo trong",
  bottom: "Quần / Váy",
  shoes: "Giày dép",
  bag: "Túi xách",
  accessory: "Phụ kiện",
  other: "Đồ phối",
};

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) {
        const rest = [current, ...words.slice(i + 1)].join(" ");
        let trimmed = rest;
        while (
          trimmed.length > 3 &&
          ctx.measureText(`${trimmed}…`).width > maxWidth
        ) {
          trimmed = trimmed.slice(0, -1).trimEnd();
        }
        lines.push(trimmed === rest ? trimmed : `${trimmed}…`);
        return lines;
      }
    }
  }
  lines.push(current);
  return lines.slice(0, maxLines);
}

async function loadImageCorsSafe(url: string): Promise<HTMLImageElement | null> {
  // Attempt 1: direct Image load with crossOrigin = "anonymous"
  const direct = await new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const timer = window.setTimeout(() => resolve(null), 10000);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
  if (direct) return direct;

  // Attempt 2: fetch blob -> objectURL (helps when CDN needs explicit CORS fetch)
  try {
    const res = await fetch(url, { mode: "cors" });
    if (!res.ok) return null;
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    try {
      const img = await new Promise<HTMLImageElement | null>((resolve) => {
        const el = new Image();
        const timer = window.setTimeout(() => resolve(null), 8000);
        el.onload = () => {
          window.clearTimeout(timer);
          resolve(el);
        };
        el.onerror = () => {
          window.clearTimeout(timer);
          resolve(null);
        };
        el.src = objUrl;
      });
      return img;
    } finally {
      URL.revokeObjectURL(objUrl);
    }
  } catch {
    return null;
  }
}

export async function renderOutfitBoard(
  items: StylingAccessoryItem[]
): Promise<OutfitBoardResult> {
  const validItems = items
    .filter((it) => Boolean(it.imageUrl?.trim()))
    .slice(0, 6);

  if (validItems.length === 0) {
    throw new Error("Chưa có ảnh đồ phối nào để ghép Outfit Board.");
  }

  const count = validItems.length;
  const cols = count === 1 ? 1 : count <= 4 ? 2 : 3;
  const rows = count <= 2 ? 1 : 2;
  const canvasWidth = 1200;
  const canvasHeight = count <= 4 ? 1200 : 900;

  const canvas = document.createElement("canvas");
  canvas.width = canvasWidth;
  canvas.height = canvasHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Trình duyệt không hỗ trợ Canvas 2D.");
  }

  // Clean white background
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  // Header bar
  const headerHeight = 76;
  ctx.fillStyle = "#141418";
  ctx.fillRect(0, 0, canvasWidth, headerHeight);

  ctx.fillStyle = "#ffffff";
  ctx.font = "700 26px system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText("OUTFIT STYLING BOARD — MATCH 100%", 36, headerHeight / 2);

  ctx.fillStyle = "#c4b5fd";
  ctx.font = "600 18px system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
  ctx.textAlign = "right";
  ctx.fillText(
    `${count} ITEM${count > 1 ? "S" : ""} LOCKED FOR FLOW`,
    canvasWidth - 36,
    headerHeight / 2
  );

  // Grid geometry
  const pad = 28;
  const gap = 22;
  const gridTop = headerHeight + pad;
  const gridWidth = canvasWidth - pad * 2;
  const gridHeight = canvasHeight - gridTop - pad;
  const cellW = (gridWidth - gap * (cols - 1)) / cols;
  const cellH = (gridHeight - gap * (rows - 1)) / rows;
  const labelBoxH = count <= 4 ? 104 : 88;

  // Load all images in parallel
  const loadedImages = await Promise.all(
    validItems.map((it) => loadImageCorsSafe(it.imageUrl!.trim()))
  );

  for (let i = 0; i < count; i++) {
    const item = validItems[i];
    const img = loadedImages[i];
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = pad + col * (cellW + gap);
    const y = gridTop + row * (cellH + gap);

    // Card background + soft border
    ctx.save();
    drawRoundedRect(ctx, x, y, cellW, cellH, 18);
    ctx.fillStyle = "#fafaf9";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#e7e5e4";
    ctx.stroke();
    ctx.clip();

    const imgAreaPad = 16;
    const imgAreaX = x + imgAreaPad;
    const imgAreaY = y + imgAreaPad;
    const imgAreaW = cellW - imgAreaPad * 2;
    const imgAreaH = cellH - labelBoxH - imgAreaPad * 1.5;

    // White photo backdrop
    drawRoundedRect(ctx, imgAreaX, imgAreaY, imgAreaW, imgAreaH, 12);
    ctx.fillStyle = "#ffffff";
    ctx.fill();

    if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
      // Object-fit: contain (preserve exact product proportions)
      const scale = Math.min(
        imgAreaW / img.naturalWidth,
        imgAreaH / img.naturalHeight
      );
      const drawW = img.naturalWidth * scale;
      const drawH = img.naturalHeight * scale;
      const drawX = imgAreaX + (imgAreaW - drawW) / 2;
      const drawY = imgAreaY + (imgAreaH - drawH) / 2;
      ctx.drawImage(img, drawX, drawY, drawW, drawH);
    } else {
      // Safe CORS fallback placeholder tile
      ctx.fillStyle = "#f5f3ff";
      ctx.fillRect(imgAreaX, imgAreaY, imgAreaW, imgAreaH);
      ctx.fillStyle = "#5b21b6";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font =
        "700 20px system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
      const fallbackLines = wrapTextLines(
        ctx,
        item.name || SLOT_LABELS[item.slot] || "Styling Item",
        imgAreaW - 36,
        3
      );
      const lineStep = 28;
      const startY =
        imgAreaY + imgAreaH / 2 - ((fallbackLines.length - 1) * lineStep) / 2;
      fallbackLines.forEach((line, idx) => {
        ctx.fillText(line, imgAreaX + imgAreaW / 2, startY + idx * lineStep);
      });
    }

    // Top-left item index + slot badge
    const badgeText = `#${i + 1} · ${SLOT_LABELS[item.slot] || "Đồ phối"}`;
    ctx.font =
      "700 15px system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
    const badgeW = ctx.measureText(badgeText).width + 22;
    const badgeH = 30;
    drawRoundedRect(ctx, imgAreaX + 10, imgAreaY + 10, badgeW, badgeH, 8);
    ctx.fillStyle = "rgba(20, 20, 24, 0.85)";
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(badgeText, imgAreaX + 21, imgAreaY + 10 + badgeH / 2);

    // Bottom label strip
    const labelY = y + cellH - labelBoxH;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(x, labelY, cellW, labelBoxH);
    ctx.beginPath();
    ctx.moveTo(x, labelY);
    ctx.lineTo(x + cellW, labelY);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "#e7e5e4";
    ctx.stroke();

    const textPadX = 18;
    const maxTextW = cellW - textPadX * 2;

    // Item Vietnamese name
    ctx.fillStyle = "#18181b";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.font =
      count <= 4
        ? "700 20px system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
        : "700 17px system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
    const titleLines = wrapTextLines(
      ctx,
      item.name || SLOT_LABELS[item.slot] || `Item #${i + 1}`,
      maxTextW,
      1
    );
    ctx.fillText(titleLines[0] || "", x + textPadX, labelY + 14);

    // English visual lock keywords
    const lockText = (item.englishVisualLock || "").trim();
    if (lockText) {
      ctx.fillStyle = "#57534e";
      ctx.font =
        count <= 4
          ? "500 15px system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
          : "500 13px system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
      const lockLines = wrapTextLines(ctx, lockText, maxTextW, 2);
      const lockStartY = labelY + (count <= 4 ? 44 : 38);
      const lockLineH = count <= 4 ? 21 : 18;
      lockLines.forEach((line, lIdx) => {
        ctx.fillText(line, x + textPadX, lockStartY + lIdx * lockLineH);
      });
    }

    ctx.restore();
  }

  const dataUrl = canvas.toDataURL("image/png");
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error("Không xuất được file PNG Outfit Board."));
    }, "image/png");
  });

  return {
    blob,
    dataUrl,
    includedCount: count,
  };
}
