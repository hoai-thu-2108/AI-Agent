import type {
  AutoEditTextPosition,
  AutoEditTextPreset,
} from "@/lib/ai/skills/auto-edit-pacing.skill";
import type {
  MaskShapeKind,
  ProductCardRealData,
  ProductInfoCardConfig,
  TextGradientConfig,
  TextKeywordHighlightConfig,
  TextSafeAreaConfig,
  TextStyleOverridesConfig,
} from "@/types/agent";

/**
 * TXT16 Single Source of Truth: TikTok 9:16 safe area rectangle
 * Avoids top status bar (~8.5%), right action icon rail (~15%), bottom caption/CTA (~20%),
 * and keeps dedicated bands for Auto-Caption (<= 77%) and Cart-Pointer Watermark (>= 81.5%).
 */
export const TIKTOK_9_16_SAFE_RECT = {
  topPct: 0.085,
  bottomPct: 0.80,
  leftPct: 0.06,
  rightPct: 0.85,
  captionBottomPct: 0.77,
  watermarkTopPct: 0.815,
} as const;

export interface HighlightedTextToken {
  text: string;
  highlighted: boolean;
}

export interface SafeTextLayoutResult {
  centerX: number;
  startY: number;
  fontSize: number;
  lineHeight: number;
  maxTextWidth: number;
  boxLeft: number;
  boxRight: number;
  boxTop: number;
  boxBottom: number;
}

const WORD_START_RE = /^[\p{L}\p{N}]/u;
const WORD_END_RE = /[\p{L}\p{N}]$/u;

/**
 * TXT02 Vietnamese Tokenizer:
 * - Normalizes Unicode NFC.
 * - Supports BOTH inline `*keyword*` syntax (strips `*` markers cleanly) AND `keywords: string[]`
 *   (trimmed, deduped, sorted longest-first so multi-word phrases match before single words).
 * - Case-insensitive Vietnamese match (`toLocaleLowerCase("vi")`) with Unicode letter/number
 *   boundary checks so `"áo"` matches every `"áo"` / `"Áo"` without matching inside `"bảo"`,
 *   preserving exact original casing and diacritics.
 */
export function tokenizeHighlightedVietnameseLine(
  line: string,
  keywords: string[]
): Array<{ text: string; highlighted: boolean }> {
  const normalizedLine = (line || "").normalize("NFC");
  if (!normalizedLine) return [];

  // 1. Parse inline *keyword* spans first (strip * markers cleanly)
  const rawSegments: Array<{ text: string; inlineHighlighted: boolean }> = [];
  const inlineRegex = /\*([^*\n]+)\*/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  while ((match = inlineRegex.exec(normalizedLine)) !== null) {
    const inner = match[1];
    if (!inner.trim()) continue;
    if (match.index > lastIdx) {
      rawSegments.push({
        text: normalizedLine.slice(lastIdx, match.index),
        inlineHighlighted: false,
      });
    }
    rawSegments.push({ text: inner, inlineHighlighted: true });
    lastIdx = match.index + match[0].length;
  }
  if (lastIdx < normalizedLine.length) {
    rawSegments.push({
      text: normalizedLine.slice(lastIdx),
      inlineHighlighted: false,
    });
  }

  // 2. Normalize, deduplicate, and sort keywords longest-first
  const seenLower = new Set<string>();
  const preparedKeywords: Array<{
    lower: string;
    startsWord: boolean;
    endsWord: boolean;
  }> = [];
  for (const rawKw of keywords || []) {
    const cleaned = (rawKw || "").normalize("NFC").trim();
    if (!cleaned) continue;
    const lower = cleaned.toLocaleLowerCase("vi");
    if (seenLower.has(lower)) continue;
    seenLower.add(lower);
    preparedKeywords.push({
      lower,
      startsWord: WORD_START_RE.test(lower),
      endsWord: WORD_END_RE.test(lower),
    });
  }
  preparedKeywords.sort((a, b) => b.lower.length - a.lower.length);

  // 3. Scan plain segments for keyword matches with Unicode word-boundary guards
  const rawTokens: HighlightedTextToken[] = [];
  for (const seg of rawSegments) {
    if (seg.inlineHighlighted || preparedKeywords.length === 0) {
      rawTokens.push({ text: seg.text, highlighted: seg.inlineHighlighted });
      continue;
    }

    const segText = seg.text;
    const segLower = segText.toLocaleLowerCase("vi");
    // Guard against any exotic locale case-folding length shift
    if (segLower.length !== segText.length) {
      rawTokens.push({ text: segText, highlighted: false });
      continue;
    }

    let cursor = 0;
    let plainStart = 0;
    while (cursor < segLower.length) {
      let matchedLen = 0;
      for (const kw of preparedKeywords) {
        const len = kw.lower.length;
        if (cursor + len > segLower.length) continue;
        if (!segLower.startsWith(kw.lower, cursor)) continue;

        const endPos = cursor + len;
        const leftOk =
          !kw.startsWord ||
          cursor === 0 ||
          !WORD_END_RE.test(segLower.slice(Math.max(0, cursor - 2), cursor));
        if (!leftOk) continue;

        const rightOk =
          !kw.endsWord ||
          endPos >= segLower.length ||
          !WORD_START_RE.test(segLower.slice(endPos, endPos + 2));
        if (!rightOk) continue;

        matchedLen = len;
        break;
      }

      if (matchedLen > 0) {
        if (cursor > plainStart) {
          rawTokens.push({
            text: segText.slice(plainStart, cursor),
            highlighted: false,
          });
        }
        rawTokens.push({
          text: segText.slice(cursor, cursor + matchedLen),
          highlighted: true,
        });
        cursor += matchedLen;
        plainStart = cursor;
      } else {
        cursor += 1;
      }
    }

    if (plainStart < segText.length) {
      rawTokens.push({
        text: segText.slice(plainStart),
        highlighted: false,
      });
    }
  }

  // 4. Merge adjacent tokens with identical highlighted state
  const merged: HighlightedTextToken[] = [];
  for (const tok of rawTokens) {
    if (!tok.text) continue;
    const prev = merged[merged.length - 1];
    if (prev && prev.highlighted === tok.highlighted) {
      prev.text += tok.text;
    } else {
      merged.push({ text: tok.text, highlighted: tok.highlighted });
    }
  }
  return merged;
}

/**
 * TXT16 Pure Layout Helper:
 * Computes text positioning, auto-shrunk fontSize, and clamped bounding box.
 * - When `safeAreaEnabled === true`: clamps strictly inside `TIKTOK_9_16_SAFE_RECT`
 *   (left >= 6%W, right <= 85%W, top >= 8.5%H, bottom <= 80%H / 77%H for Auto-Caption,
 *   reserving space above Auto-Caption & Watermark so layers never overlap).
 * - When `safeAreaEnabled` is falsy: preserves exact legacy positioning.
 */
export function computeSafeTextLayout(params: {
  width: number;
  height: number;
  position: AutoEditTextPosition;
  compactCaption?: boolean;
  safeAreaEnabled?: boolean;
  hasWatermark?: boolean;
  hasAutoCaption?: boolean;
  lineCount: number;
  baseFontSize: number;
  maxLineWidth: number;
}): SafeTextLayoutResult {
  const safeLineCount = Math.max(1, Math.round(params.lineCount || 1));

  if (!params.safeAreaEnabled) {
    const fontSize = Math.round(params.baseFontSize);
    const lineHeight = Math.round(fontSize * 1.42);
    const maxTextWidth = Math.round(params.width * 0.82);
    const centerX = Math.round(params.width / 2);
    const totalHeight = safeLineCount * lineHeight;
    const startY =
      params.position === "top"
        ? Math.round(params.height * 0.085)
        : params.position === "bottom"
          ? Math.round(params.height * (params.compactCaption ? 0.76 : 0.70)) -
            totalHeight / 2
          : Math.round(params.height * 0.48) - totalHeight / 2;

    const padX = Math.round(fontSize * 0.65);
    const padY = Math.round(fontSize * 0.35);
    const boxW = Math.max(0, params.maxLineWidth) + padX * 2.1;
    const boxH = fontSize + padY * 1.7;

    return {
      centerX,
      startY,
      fontSize,
      lineHeight,
      maxTextWidth,
      boxLeft: Math.round(centerX - boxW / 2),
      boxRight: Math.round(centerX + boxW / 2),
      boxTop: Math.round(startY - boxH / 2),
      boxBottom: Math.round(startY + (safeLineCount - 1) * lineHeight + boxH / 2),
    };
  }

  const safeLeft = Math.round(params.width * TIKTOK_9_16_SAFE_RECT.leftPct);
  const safeRight = Math.round(params.width * TIKTOK_9_16_SAFE_RECT.rightPct);
  const safeUsableW = Math.max(1, safeRight - safeLeft);
  const safeCenterX = Math.round((safeLeft + safeRight) / 2);

  const maxIdealLines = params.compactCaption ? 2 : 3;
  const lineShrinkFactor =
    safeLineCount > maxIdealLines
      ? Math.max(0.68, maxIdealLines / safeLineCount)
      : 1;
  const fontSize = Math.max(12, Math.round(params.baseFontSize * lineShrinkFactor));
  const lineHeight = Math.round(fontSize * 1.42);
  const padX = Math.round(fontSize * 0.65);
  const padY = Math.round(fontSize * 0.35);
  const pillPadX = Math.round(padX * 2.1);
  const maxTextWidth = Math.max(60, safeUsableW - pillPadX);

  const boxW = Math.min(safeUsableW, Math.max(0, params.maxLineWidth) + pillPadX);
  const halfBoxW = boxW / 2;
  const centerX = Math.round(
    Math.max(safeLeft + halfBoxW, Math.min(safeRight - halfBoxW, safeCenterX))
  );
  const boxLeft = Math.max(safeLeft, Math.round(centerX - halfBoxW));
  const boxRight = Math.min(safeRight, Math.round(centerX + halfBoxW));

  const safeTop = Math.round(params.height * TIKTOK_9_16_SAFE_RECT.topPct);
  let maxSafeBottom = Math.round(params.height * TIKTOK_9_16_SAFE_RECT.bottomPct);
  if (params.hasWatermark) {
    maxSafeBottom = Math.min(
      maxSafeBottom,
      Math.round(params.height * (TIKTOK_9_16_SAFE_RECT.watermarkTopPct - 0.015))
    );
  }
  if (params.compactCaption) {
    maxSafeBottom = Math.min(
      maxSafeBottom,
      Math.round(params.height * TIKTOK_9_16_SAFE_RECT.captionBottomPct)
    );
  } else if (params.hasAutoCaption) {
    // Reserve lower band for Auto-Caption so Hook/Scene text never collides with Caption
    maxSafeBottom = Math.min(maxSafeBottom, Math.round(params.height * 0.62));
  }

  const boxH = fontSize + padY * 1.7;
  const halfBoxH = boxH / 2;
  const blockHeightAfterFirst = (safeLineCount - 1) * lineHeight;
  const minStartY = safeTop + halfBoxH;
  const maxStartY = Math.max(minStartY, maxSafeBottom - blockHeightAfterFirst - halfBoxH);

  let desiredStartY: number;
  if (params.position === "top") {
    desiredStartY = minStartY;
  } else if (params.position === "bottom") {
    desiredStartY = maxStartY;
  } else {
    desiredStartY =
      Math.round(params.height * 0.48) - blockHeightAfterFirst / 2;
  }

  const startY = Math.round(Math.max(minStartY, Math.min(maxStartY, desiredStartY)));
  const boxTop = Math.max(safeTop, Math.round(startY - halfBoxH));
  const boxBottom = Math.min(
    maxSafeBottom,
    Math.round(startY + blockHeightAfterFirst + halfBoxH)
  );

  return {
    centerX,
    startY,
    fontSize,
    lineHeight,
    maxTextWidth,
    boxLeft,
    boxRight,
    boxTop,
    boxBottom,
  };
}

export type OverlayFontFamilyId =
  | "auto"
  | "be_vietnam"
  | "serif_editorial"
  | "modern_bold"
  | "clean_rounded";

function applyOverlayFont(
  ctx: CanvasRenderingContext2D,
  preset: AutoEditTextPreset,
  fontSize: number,
  fontFamily?: OverlayFontFamilyId | null
): void {
  if (fontFamily && fontFamily !== "auto") {
    switch (fontFamily) {
      case "serif_editorial":
        ctx.font = `italic 600 ${Math.round(fontSize * 1.06)}px Georgia, "Times New Roman", serif`;
        return;
      case "modern_bold":
        ctx.font = `800 ${Math.round(fontSize * 1.04)}px "Be Vietnam Pro", system-ui, -apple-system, sans-serif`;
        return;
      case "clean_rounded":
        ctx.font = `700 ${fontSize}px ui-rounded, "Segoe UI", system-ui, -apple-system, sans-serif`;
        return;
      case "be_vietnam":
      default:
        ctx.font = `700 ${fontSize}px "Be Vietnam Pro", system-ui, -apple-system, sans-serif`;
        return;
    }
  }
  if (preset === "fashion_serif") {
    ctx.font = `italic 600 ${Math.round(fontSize * 1.06)}px Georgia, "Times New Roman", serif`;
  } else if (preset === "bold_pop") {
    ctx.font = `800 ${Math.round(fontSize * 1.04)}px "Be Vietnam Pro", system-ui, -apple-system, sans-serif`;
  } else {
    ctx.font = `700 ${fontSize}px "Be Vietnam Pro", system-ui, -apple-system, sans-serif`;
  }
}

function resolveHighlightColor(
  preset: AutoEditTextPreset,
  requestedColor?: string
): string {
  const trimmed = requestedColor?.trim() || "#fde047";
  const isDefaultYellow = trimmed.toLowerCase() === "#fde047";
  if (preset === "viral_yellow" && isDefaultYellow) {
    return "#ff3b81";
  }
  if (preset === "pastel_sticker" && isDefaultYellow) {
    return "#7c3aed";
  }
  return trimmed;
}

interface WrappedOverlayLine {
  plainText: string;
  tokens: HighlightedTextToken[];
}

function wrapOverlayLines(
  ctx: CanvasRenderingContext2D,
  rawText: string,
  maxTextWidth: number,
  highlight?: TextKeywordHighlightConfig | null
): WrappedOverlayLine[] {
  const paragraphs = rawText.trim().split("\n");
  const lines: WrappedOverlayLine[] = [];

  if (!highlight?.enabled) {
    for (const para of paragraphs) {
      const words = para.trim().split(/\s+/).filter(Boolean);
      let current = "";
      for (const word of words) {
        const candidate = current ? `${current} ${word}` : word;
        if (ctx.measureText(candidate).width > maxTextWidth && current) {
          lines.push({
            plainText: current,
            tokens: [{ text: current, highlighted: false }],
          });
          current = word;
        } else {
          current = candidate;
        }
      }
      if (current) {
        lines.push({
          plainText: current,
          tokens: [{ text: current, highlighted: false }],
        });
      }
    }
    return lines;
  }

  // Highlight-aware wrapping: tokenize each paragraph first so inline *...* markers
  // are stripped before width measurement and multi-word keywords stay highlighted across line breaks.
  const keywords = highlight.keywords || [];
  for (const para of paragraphs) {
    const trimmedPara = para.trim();
    if (!trimmedPara) continue;
    const paraTokens = tokenizeHighlightedVietnameseLine(trimmedPara, keywords);

    const words: Array<{ word: string; highlighted: boolean }> = [];
    for (const tok of paraTokens) {
      const parts = tok.text.split(/\s+/).filter(Boolean);
      for (const p of parts) {
        words.push({ word: p, highlighted: tok.highlighted });
      }
    }

    let currentWords: Array<{ word: string; highlighted: boolean }> = [];
    let currentPlain = "";

    const flushLine = () => {
      if (currentWords.length === 0) return;
      const mergedTokens: HighlightedTextToken[] = [];
      for (let wIdx = 0; wIdx < currentWords.length; wIdx++) {
        const w = currentWords[wIdx];
        const prefix = wIdx > 0 ? " " : "";
        const piece = `${prefix}${w.word}`;
        const prev = mergedTokens[mergedTokens.length - 1];
        if (prev && prev.highlighted === w.highlighted) {
          prev.text += piece;
        } else {
          mergedTokens.push({ text: piece, highlighted: w.highlighted });
        }
      }
      lines.push({ plainText: currentPlain, tokens: mergedTokens });
      currentWords = [];
      currentPlain = "";
    };

    for (const item of words) {
      const candidate = currentPlain ? `${currentPlain} ${item.word}` : item.word;
      if (ctx.measureText(candidate).width > maxTextWidth && currentPlain) {
        flushLine();
        currentWords = [item];
        currentPlain = item.word;
      } else {
        currentWords.push(item);
        currentPlain = candidate;
      }
    }
    flushLine();
  }

  return lines;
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

function createTextFillGradient(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  textWidth: number,
  yPos: number,
  fontSize: number,
  gradient: TextGradientConfig
): CanvasGradient {
  const halfW = Math.max(1, textWidth / 2);
  const halfH = Math.max(1, fontSize * 0.58);
  const dir = gradient.direction ?? "horizontal";
  let grad: CanvasGradient;
  if (dir === "vertical") {
    grad = ctx.createLinearGradient(centerX, yPos - halfH, centerX, yPos + halfH);
  } else if (dir === "diagonal") {
    grad = ctx.createLinearGradient(
      centerX - halfW,
      yPos - halfH,
      centerX + halfW,
      yPos + halfH
    );
  } else {
    grad = ctx.createLinearGradient(centerX - halfW, yPos, centerX + halfW, yPos);
  }
  grad.addColorStop(0, gradient.fromColor?.trim() || "#ffffff");
  grad.addColorStop(1, gradient.toColor?.trim() || "#fde047");
  return grad;
}

function applyKaraokeWordHighlight(
  lines: WrappedOverlayLine[],
  activeWordCount: number
): WrappedOverlayLine[] {
  const limit = Math.max(0, Math.floor(activeWordCount));
  let wordIndex = 0;
  return lines.map((line) => {
    const parts = line.plainText.match(/(\S+|\s+)/g) || [];
    const tokens: HighlightedTextToken[] = [];
    for (const part of parts) {
      const isSpace = /^\s+$/.test(part);
      const highlighted = isSpace ? false : wordIndex < limit;
      if (!isSpace) wordIndex += 1;
      const prev = tokens[tokens.length - 1];
      if (prev && prev.highlighted === highlighted) {
        prev.text += part;
      } else {
        tokens.push({ text: part, highlighted });
      }
    }
    return { plainText: line.plainText, tokens };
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
  fontFamily?: OverlayFontFamilyId | null;
  position: AutoEditTextPosition;
  compactCaption?: boolean;
  highlight?: TextKeywordHighlightConfig | null;
  safeArea?: TextSafeAreaConfig | null;
  hasWatermark?: boolean;
  hasAutoCaption?: boolean;
  gradient?: TextGradientConfig | null;
  styleOverrides?: TextStyleOverridesConfig | null;
  karaokeActiveWordCount?: number;
  karaokeColor?: string;
}): Promise<Uint8Array> {
  const canvas = document.createElement("canvas");
  canvas.width = params.width;
  canvas.height = params.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D không khả dụng.");

  ctx.clearRect(0, 0, params.width, params.height);

  const fontScale = params.compactCaption ? 0.041 : 0.048;
  const hasStyleOverrides = Boolean(params.styleOverrides?.enabled);
  const overrideFontScale = hasStyleOverrides
    ? Math.max(0.75, Math.min(1.35, params.styleOverrides?.fontScale ?? 1))
    : 1;
  const baseFontSize = Math.round(params.width * fontScale * overrideFontScale);
  const safeAreaEnabled = Boolean(params.safeArea?.enabled);
  const highlightEnabled = Boolean(params.highlight?.enabled);
  const hasKaraoke =
    typeof params.karaokeActiveWordCount === "number" &&
    Number.isFinite(params.karaokeActiveWordCount) &&
    params.karaokeActiveWordCount >= 0;
  const hasGradient = Boolean(
    params.gradient?.enabled &&
      params.gradient.fromColor?.trim() &&
      params.gradient.toColor?.trim()
  );
  const useTokenDraw = highlightEnabled || hasKaraoke;

  let fontSize = baseFontSize;
  let maxTextWidth = Math.round(params.width * 0.82);

  if (safeAreaEnabled) {
    const safeUsableW = Math.round(
      params.width * (TIKTOK_9_16_SAFE_RECT.rightPct - TIKTOK_9_16_SAFE_RECT.leftPct)
    );
    const pillPadX = Math.round(Math.round(fontSize * 0.65) * 2.1);
    maxTextWidth = Math.max(60, safeUsableW - pillPadX);
  }

  applyOverlayFont(ctx, params.preset, fontSize, params.fontFamily);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  let wrappedLines = wrapOverlayLines(ctx, params.text, maxTextWidth, params.highlight);
  let maxLineWidth = wrappedLines.reduce(
    (maxW, l) => Math.max(maxW, ctx.measureText(l.plainText).width),
    0
  );

  // TXT16 Safe Area auto-shrink & re-wrap loop (clamped down to 68% of baseFontSize)
  if (safeAreaEnabled) {
    const minFontSize = Math.max(12, Math.round(baseFontSize * 0.68));
    const safeUsableW = Math.round(
      params.width * (TIKTOK_9_16_SAFE_RECT.rightPct - TIKTOK_9_16_SAFE_RECT.leftPct)
    );
    const initialLayout = computeSafeTextLayout({
      width: params.width,
      height: params.height,
      position: params.position,
      compactCaption: params.compactCaption,
      safeAreaEnabled: true,
      hasWatermark: params.hasWatermark,
      hasAutoCaption: params.hasAutoCaption,
      lineCount: wrappedLines.length,
      baseFontSize,
      maxLineWidth,
    });

    let targetFontSize = initialLayout.fontSize;
    if (maxLineWidth > initialLayout.maxTextWidth && maxLineWidth > 0) {
      const widthFitted = Math.floor(
        targetFontSize * (initialLayout.maxTextWidth / maxLineWidth)
      );
      targetFontSize = Math.max(minFontSize, Math.min(targetFontSize, widthFitted));
    }

    if (targetFontSize !== fontSize) {
      fontSize = targetFontSize;
      applyOverlayFont(ctx, params.preset, fontSize, params.fontFamily);
      const pillPadX = Math.round(Math.round(fontSize * 0.65) * 2.1);
      maxTextWidth = Math.max(60, safeUsableW - pillPadX);
      wrappedLines = wrapOverlayLines(ctx, params.text, maxTextWidth, params.highlight);
      maxLineWidth = wrappedLines.reduce(
        (maxW, l) => Math.max(maxW, ctx.measureText(l.plainText).width),
        0
      );
    }
  }

  // Final layout using current fontSize (pass baseFontSize when legacy, or fontSize without re-shrinking when safeArea already converged)
  const layout = computeSafeTextLayout({
    width: params.width,
    height: params.height,
    position: params.position,
    compactCaption: params.compactCaption,
    safeAreaEnabled,
    hasWatermark: params.hasWatermark,
    hasAutoCaption: params.hasAutoCaption,
    lineCount: safeAreaEnabled
      ? Math.min(wrappedLines.length, params.compactCaption ? 2 : 3)
      : wrappedLines.length,
    baseFontSize: fontSize,
    maxLineWidth,
  });

  // If safeArea has more lines than ideal, compute vertical bounds using actual line count with our already-converged fontSize
  const lineHeight = Math.round(fontSize * 1.42);
  let startY = layout.startY;
  const centerX = layout.centerX;
  if (safeAreaEnabled && wrappedLines.length > (params.compactCaption ? 2 : 3)) {
    const safeTop = Math.round(params.height * TIKTOK_9_16_SAFE_RECT.topPct);
    let maxSafeBottom = Math.round(params.height * TIKTOK_9_16_SAFE_RECT.bottomPct);
    if (params.hasWatermark) {
      maxSafeBottom = Math.min(
        maxSafeBottom,
        Math.round(params.height * (TIKTOK_9_16_SAFE_RECT.watermarkTopPct - 0.015))
      );
    }
    if (params.compactCaption) {
      maxSafeBottom = Math.min(
        maxSafeBottom,
        Math.round(params.height * TIKTOK_9_16_SAFE_RECT.captionBottomPct)
      );
    } else if (params.hasAutoCaption) {
      maxSafeBottom = Math.min(maxSafeBottom, Math.round(params.height * 0.62));
    }
    const padYLocal = Math.round(fontSize * 0.35);
    const halfBoxH = (fontSize + padYLocal * 1.7) / 2;
    const blockSpan = (wrappedLines.length - 1) * lineHeight;
    const minStartY = safeTop + halfBoxH;
    const maxStartY = Math.max(minStartY, maxSafeBottom - blockSpan - halfBoxH);
    const desiredStartY =
      params.position === "top"
        ? minStartY
        : params.position === "bottom"
          ? maxStartY
          : Math.round(params.height * 0.48) - blockSpan / 2;
    startY = Math.round(Math.max(minStartY, Math.min(maxStartY, desiredStartY)));
  }

  const padX = Math.round(fontSize * 0.65);
  const padY = Math.round(fontSize * 0.35);
  const highlightColor = resolveHighlightColor(
    params.preset,
    hasKaraoke
      ? (params.karaokeColor ?? params.highlight?.color)
      : params.highlight?.color
  );
  const safeLeftPx = safeAreaEnabled
    ? Math.round(params.width * TIKTOK_9_16_SAFE_RECT.leftPct)
    : 0;
  const safeRightPx = safeAreaEnabled
    ? Math.round(params.width * TIKTOK_9_16_SAFE_RECT.rightPct)
    : params.width;
  const maxAllowedBoxW = safeAreaEnabled
    ? Math.max(1, safeRightPx - safeLeftPx)
    : Number.POSITIVE_INFINITY;

  if (hasKaraoke) {
    wrappedLines = applyKaraokeWordHighlight(
      wrappedLines,
      params.karaokeActiveWordCount!
    );
  }

  const drawTokensLine = (
    tokens: HighlightedTextToken[],
    yPos: number,
    baseFill: string | CanvasGradient,
    withStroke: boolean
  ) => {
    const totalW = tokens.reduce((sum, tok) => sum + ctx.measureText(tok.text).width, 0);
    let cursorX = centerX - totalW / 2;
    ctx.textAlign = "left";
    for (const tok of tokens) {
      if (!tok.text) continue;
      if (withStroke) {
        ctx.strokeText(tok.text, cursorX, yPos);
      }
      ctx.fillStyle = tok.highlighted ? highlightColor : baseFill;
      ctx.fillText(tok.text, cursorX, yPos);
      cursorX += ctx.measureText(tok.text).width;
    }
    ctx.textAlign = "center";
  };

  const drawStyledTextLine = (opts: {
    wrapped: WrappedOverlayLine;
    yPos: number;
    textW: number;
    baseColor: string;
    defaultStroke?: { width: number; color: string } | null;
    defaultShadow?: { color: string; blur: number; offsetY: number } | null;
    strokeBeforeShadow?: boolean;
  }) => {
    const overrides = hasStyleOverrides ? params.styleOverrides : null;

    // Resolve TXT11 stroke override vs preset default
    let strokeWidth = opts.defaultStroke?.width ?? 0;
    let strokeColor = opts.defaultStroke?.color ?? "rgba(15, 10, 28, 0.95)";
    if (overrides) {
      if (typeof overrides.strokeWidth === "number" && Number.isFinite(overrides.strokeWidth)) {
        strokeWidth = Math.max(0, Math.min(10, overrides.strokeWidth));
      }
      if (overrides.strokeColor?.trim()) {
        strokeColor = overrides.strokeColor.trim();
      }
    }
    const withStroke = strokeWidth > 0;

    // Resolve TXT11 shadow override vs preset default
    let shadowBlur = opts.defaultShadow?.blur ?? 0;
    let shadowColor = opts.defaultShadow?.color ?? "rgba(0, 0, 0, 0.72)";
    let shadowOffsetY = opts.defaultShadow?.offsetY ?? 0;
    if (overrides) {
      if (typeof overrides.shadowBlur === "number" && Number.isFinite(overrides.shadowBlur)) {
        shadowBlur = Math.max(0, Math.min(24, overrides.shadowBlur));
        shadowOffsetY = shadowBlur > 0 ? (opts.defaultShadow?.offsetY ?? 2) : 0;
      }
      if (overrides.shadowColor?.trim()) {
        shadowColor = overrides.shadowColor.trim();
      }
    }
    const hasShadow = shadowBlur > 0;

    // Resolve TXT10 gradient fill vs preset base color
    const baseFill: string | CanvasGradient = hasGradient
      ? createTextFillGradient(
          ctx,
          centerX,
          opts.textW,
          opts.yPos,
          fontSize,
          params.gradient!
        )
      : opts.baseColor;

    if (withStroke) {
      ctx.lineWidth = strokeWidth;
      ctx.strokeStyle = strokeColor;
      ctx.lineJoin = "round";
    }

    if (opts.strokeBeforeShadow && withStroke && !useTokenDraw) {
      ctx.shadowColor = "transparent";
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      ctx.strokeText(opts.wrapped.plainText, centerX, opts.yPos);
    }

    if (hasShadow) {
      ctx.shadowColor = shadowColor;
      ctx.shadowBlur = shadowBlur;
      ctx.shadowOffsetY = shadowOffsetY;
    } else {
      ctx.shadowColor = "transparent";
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
    }

    if (useTokenDraw) {
      drawTokensLine(opts.wrapped.tokens, opts.yPos, baseFill, withStroke);
    } else {
      if (withStroke && !opts.strokeBeforeShadow) {
        ctx.strokeText(opts.wrapped.plainText, centerX, opts.yPos);
      }
      ctx.fillStyle = baseFill;
      ctx.fillText(opts.wrapped.plainText, centerX, opts.yPos);
    }

    ctx.shadowColor = "transparent";
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
  };

  wrappedLines.forEach((wrapped, idx) => {
    const line = wrapped.plainText;
    const y = startY + idx * lineHeight;
    const textW = useTokenDraw
      ? wrapped.tokens.reduce((sum, tok) => sum + ctx.measureText(tok.text).width, 0)
      : ctx.measureText(line).width;

    if (params.preset === "tiktok_pill") {
      const boxW = Math.min(maxAllowedBoxW, textW + padX * 2);
      const boxH = fontSize + padY * 1.6;
      const pillLeft = safeAreaEnabled
        ? Math.max(safeLeftPx, Math.min(safeRightPx - boxW, centerX - boxW / 2))
        : centerX - boxW / 2;
      ctx.fillStyle = "rgba(18, 15, 36, 0.78)";
      ctx.beginPath();
      ctx.roundRect(pillLeft, y - boxH / 2, boxW, boxH, Math.round(fontSize * 0.35));
      ctx.fill();
      drawStyledTextLine({
        wrapped,
        yPos: y + 1,
        textW,
        baseColor: "#ffffff",
      });
    } else if (params.preset === "viral_yellow") {
      drawStyledTextLine({
        wrapped,
        yPos: y,
        textW,
        baseColor: "#fde047",
        defaultStroke: {
          width: Math.max(4, Math.round(fontSize * 0.16)),
          color: "rgba(15, 10, 28, 0.95)",
        },
      });
    } else if (params.preset === "glass_blur") {
      const boxW = Math.min(maxAllowedBoxW, textW + padX * 2.1);
      const boxH = fontSize + padY * 1.7;
      const pillLeft = safeAreaEnabled
        ? Math.max(safeLeftPx, Math.min(safeRightPx - boxW, centerX - boxW / 2))
        : centerX - boxW / 2;
      ctx.fillStyle = "rgba(255, 255, 255, 0.24)";
      ctx.beginPath();
      ctx.roundRect(pillLeft, y - boxH / 2, boxW, boxH, Math.round(fontSize * 0.42));
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
      ctx.stroke();
      drawStyledTextLine({
        wrapped,
        yPos: y + 1,
        textW,
        baseColor: "#ffffff",
        defaultShadow: {
          color: "rgba(18, 12, 36, 0.55)",
          blur: Math.round(fontSize * 0.22),
          offsetY: 2,
        },
      });
    } else if (params.preset === "fashion_serif") {
      drawStyledTextLine({
        wrapped,
        yPos: y,
        textW,
        baseColor: "#fffaf0",
        defaultShadow: {
          color: "rgba(0, 0, 0, 0.72)",
          blur: Math.round(fontSize * 0.4),
          offsetY: 3,
        },
      });
    } else if (params.preset === "pastel_sticker") {
      const boxW = Math.min(maxAllowedBoxW, textW + padX * 2.1);
      const boxH = fontSize + padY * 1.7;
      const pillLeft = safeAreaEnabled
        ? Math.max(safeLeftPx, Math.min(safeRightPx - boxW, centerX - boxW / 2))
        : centerX - boxW / 2;
      ctx.fillStyle = "rgba(255, 241, 245, 0.94)";
      ctx.beginPath();
      ctx.roundRect(pillLeft, y - boxH / 2, boxW, boxH, Math.round(fontSize * 0.5));
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = "#f472b6";
      ctx.stroke();
      drawStyledTextLine({
        wrapped,
        yPos: y + 1,
        textW,
        baseColor: "#3b1544",
      });
    } else if (params.preset === "bold_pop") {
      drawStyledTextLine({
        wrapped,
        yPos: y,
        textW,
        baseColor: "#ffffff",
        defaultStroke: {
          width: Math.max(5, Math.round(fontSize * 0.2)),
          color: "#6d28d9",
        },
        defaultShadow: {
          color: "rgba(244, 63, 94, 0.65)",
          blur: Math.round(fontSize * 0.35),
          offsetY: 0,
        },
        strokeBeforeShadow: true,
      });
    } else {
      drawStyledTextLine({
        wrapped,
        yPos: y,
        textW,
        baseColor: "#ffffff",
        defaultShadow: {
          color: "rgba(0, 0, 0, 0.75)",
          blur: Math.round(fontSize * 0.35),
          offsetY: 2,
        },
      });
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

/**
 * TXT13: Renders a crisp TikTok Shop cart CTA pill positioned safely above the bottom bar
 * and strictly left of the TikTok right-hand action icon rail.
 */
export async function renderAnimatedCtaPng(params: {
  width: number;
  height: number;
  text: string;
  safeAreaEnabled?: boolean;
  hasAutoCaption?: boolean;
  hasWatermark?: boolean;
}): Promise<Uint8Array> {
  const canvas = document.createElement("canvas");
  canvas.width = params.width;
  canvas.height = params.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D không khả dụng.");

  ctx.clearRect(0, 0, params.width, params.height);

  const label = (params.text || "").normalize("NFC").trim() || "Bấm giỏ hàng góc trái ↓";
  const safeLeft = Math.round(params.width * TIKTOK_9_16_SAFE_RECT.leftPct);
  const safeRight = Math.round(params.width * TIKTOK_9_16_SAFE_RECT.rightPct);
  const maxPillW = Math.max(120, safeRight - safeLeft);

  let fontSize = Math.round(params.width * 0.036);
  const minFontSize = Math.max(12, Math.round(params.width * 0.025));
  ctx.font = `800 ${fontSize}px "Be Vietnam Pro", system-ui, -apple-system, sans-serif`;

  const iconBoxSize = Math.round(fontSize * 1.25);
  const iconGap = Math.round(fontSize * 0.42);
  const padX = Math.round(fontSize * 0.72);

  let textW = ctx.measureText(label).width;
  let pillW = padX * 2 + iconBoxSize + iconGap + textW;
  while (pillW > maxPillW && fontSize > minFontSize) {
    fontSize -= 2;
    ctx.font = `800 ${fontSize}px "Be Vietnam Pro", system-ui, -apple-system, sans-serif`;
    textW = ctx.measureText(label).width;
    pillW = padX * 2 + iconBoxSize + iconGap + textW;
  }

  pillW = Math.min(maxPillW, Math.round(pillW));
  const pillH = Math.round(fontSize * 2.15);
  const pillX = safeLeft;
  // Keep CTA strictly inside 9:16 safe rect AND cleanly above Bottom Caption (which occupies ~71..77%H)
  const targetBottomPct = params.hasAutoCaption
    ? 0.675
    : params.hasWatermark
      ? 0.77
      : params.safeAreaEnabled
        ? TIKTOK_9_16_SAFE_RECT.bottomPct - 0.02
        : 0.79;
  const pillBottomY = Math.round(params.height * targetBottomPct);
  const pillY = Math.max(
    Math.round(params.height * TIKTOK_9_16_SAFE_RECT.topPct),
    pillBottomY - pillH
  );
  const radius = Math.round(pillH / 2);

  // Pill background with warm TikTok Shop gold accent border
  ctx.save();
  ctx.shadowColor = "rgba(12, 8, 24, 0.55)";
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 5;

  const bgGrad = ctx.createLinearGradient(pillX, pillY, pillX + pillW, pillY + pillH);
  bgGrad.addColorStop(0, "rgba(24, 18, 48, 0.92)");
  bgGrad.addColorStop(1, "rgba(49, 26, 78, 0.92)");
  ctx.fillStyle = bgGrad;
  ctx.beginPath();
  ctx.roundRect(pillX, pillY, pillW, pillH, radius);
  ctx.fill();
  ctx.restore();

  ctx.lineWidth = Math.max(2, Math.round(params.width * 0.0032));
  ctx.strokeStyle = "#facc15";
  ctx.beginPath();
  ctx.roundRect(pillX, pillY, pillW, pillH, radius);
  ctx.stroke();

  // Vector shopping-bag icon badge on left of pill
  const bagCx = pillX + padX + iconBoxSize / 2;
  const bagCy = pillY + pillH / 2;
  const bagR = Math.round(iconBoxSize * 0.5);
  ctx.fillStyle = "#facc15";
  ctx.beginPath();
  ctx.arc(bagCx, bagCy, bagR, 0, Math.PI * 2);
  ctx.fill();

  // Mini shopping bag silhouette inside yellow circle
  const bw = Math.round(bagR * 0.95);
  const bh = Math.round(bagR * 0.85);
  ctx.fillStyle = "#181230";
  ctx.beginPath();
  ctx.roundRect(bagCx - bw / 2, bagCy - bh / 2 + 2, bw, bh, 2);
  ctx.fill();
  ctx.strokeStyle = "#181230";
  ctx.lineWidth = Math.max(1.5, Math.round(bagR * 0.16));
  ctx.beginPath();
  ctx.arc(bagCx, bagCy - bh / 2 + 2, bw * 0.28, Math.PI, 0);
  ctx.stroke();

  // Bold Vietnamese CTA label
  const textX = pillX + padX + iconBoxSize + iconGap;
  const maxLabelW = Math.max(20, pillX + pillW - padX - textX);
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(label, textX, pillY + pillH / 2 + 1, maxLabelW);

  return canvasToPngBytes(canvas);
}

/**
 * TXT14: Renders a frosted-glass Product Info Card in the top-left safe zone.
 * Strictly renders ONLY non-empty real DB fields from `ProductCardRealData`;
 * never fabricates placeholder text.
 */
export async function renderProductInfoCardPng(params: {
  width: number;
  height: number;
  product: ProductCardRealData;
  config: ProductInfoCardConfig;
  safeAreaEnabled?: boolean;
  hasTopHook?: boolean;
  hasAutoCaption?: boolean;
}): Promise<Uint8Array | null> {
  const title = (params.product?.name || "").normalize("NFC").trim();
  const rows: Array<{ label: string; value: string }> = [];

  if (params.config.showPrice !== false) {
    const val = (params.product?.priceSegment || "").normalize("NFC").trim();
    if (val) rows.push({ label: "Phân khúc", value: val });
  }
  if (params.config.showMaterial !== false) {
    const val = (params.product?.materialEstimate || "").normalize("NFC").trim();
    if (val) rows.push({ label: "Chất liệu", value: val });
  }
  if (params.config.showDimensions !== false) {
    const val = (params.product?.exactDimensions || "").normalize("NFC").trim();
    if (val) rows.push({ label: "Kích thước", value: val });
  }
  if (params.config.showColors !== false && Array.isArray(params.product?.availableColors)) {
    const colors = params.product.availableColors
      .map((c) => (c || "").normalize("NFC").trim())
      .filter(Boolean);
    if (colors.length > 0) {
      const displayColors =
        colors.length > 4
          ? `${colors.slice(0, 4).join(", ")} +${colors.length - 4}`
          : colors.join(", ");
      rows.push({ label: "Màu sắc", value: displayColors });
    }
  }

  if (!title && rows.length === 0) return null;

  const canvas = document.createElement("canvas");
  canvas.width = params.width;
  canvas.height = params.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D không khả dụng.");

  ctx.clearRect(0, 0, params.width, params.height);

  const safeLeft = Math.round(params.width * TIKTOK_9_16_SAFE_RECT.leftPct);
  const safeRight = Math.round(params.width * TIKTOK_9_16_SAFE_RECT.rightPct);
  const maxCardW = Math.min(
    Math.round(params.width * (params.hasTopHook ? 0.56 : 0.66)),
    Math.max(160, safeRight - safeLeft)
  );
  const cardX = safeLeft;

  const padX = Math.round(params.width * 0.032);
  const padY = Math.round(params.width * 0.028);
  const innerW = Math.max(80, maxCardW - padX * 2);

  const titleFontSize = Math.round(params.width * 0.033);
  const titleLineH = Math.round(titleFontSize * 1.32);
  const rowFontSize = Math.round(params.width * 0.026);
  const rowLineH = Math.round(rowFontSize * 1.36);

  const wrapPlain = (text: string, maxW: number, maxLines: number): string[] => {
    const words = text.split(/\s+/).filter(Boolean);
    const out: string[] = [];
    let current = "";
    for (const w of words) {
      const cand = current ? `${current} ${w}` : w;
      if (ctx.measureText(cand).width > maxW && current) {
        out.push(current);
        current = w;
        if (out.length >= maxLines) break;
      } else {
        current = cand;
      }
    }
    if (current && out.length < maxLines) {
      out.push(current);
    } else if (out.length === maxLines && words.length > 0) {
      const lastIdx = out.length - 1;
      if (ctx.measureText(out[lastIdx]).width > maxW) {
        out[lastIdx] = `${out[lastIdx].slice(0, Math.max(1, out[lastIdx].length - 1))}…`;
      }
    }
    return out;
  };

  ctx.font = `800 ${titleFontSize}px "Be Vietnam Pro", system-ui, -apple-system, sans-serif`;
  const titleLines = title ? wrapPlain(title, innerW, 2) : [];

  ctx.font = `500 ${rowFontSize}px "Be Vietnam Pro", system-ui, -apple-system, sans-serif`;
  const wrappedRows = rows.map((row) => {
    const fullLine = `${row.label}: ${row.value}`;
    return {
      label: row.label,
      lines: wrapPlain(fullLine, innerW, 2),
    };
  });

  const dividerGap = titleLines.length > 0 && wrappedRows.length > 0 ? Math.round(padY * 0.65) : 0;
  const totalTitleH = titleLines.length * titleLineH;
  const totalRowsH = wrappedRows.reduce(
    (sum, r) => sum + r.lines.length * rowLineH + Math.round(rowFontSize * 0.22),
    0
  );
  const cardH = Math.round(padY * 2 + totalTitleH + dividerGap + totalRowsH);
  // Position card cleanly inside 9:16 safe area:
  // - If Top Hook is active, place in lower-mid left (~47%H) so it NEVER overlaps Top Hook (8.5..17%H), KOC face (18..38%H), or Bottom Caption (71..77%H)!
  const minSafeTop = Math.round(
    params.height *
      (params.hasTopHook
        ? 0.24
        : params.safeAreaEnabled
          ? TIKTOK_9_16_SAFE_RECT.topPct + 0.01
          : 0.095)
  );
  const maxSafeBottom = Math.round(
    params.height *
      (params.hasAutoCaption
        ? 0.675
        : params.safeAreaEnabled
          ? TIKTOK_9_16_SAFE_RECT.bottomPct - 0.02
          : 0.78)
  );
  const desiredCardY = params.hasTopHook
    ? Math.round(params.height * 0.47)
    : minSafeTop;
  const cardY = Math.max(
    minSafeTop,
    Math.min(Math.max(minSafeTop, maxSafeBottom - cardH), desiredCardY)
  );
  const radius = Math.round(params.width * 0.028);

  // Frosted glass card shell
  ctx.save();
  ctx.shadowColor = "rgba(8, 6, 20, 0.48)";
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = "rgba(18, 16, 36, 0.78)";
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, maxCardW, cardH, radius);
  ctx.fill();
  ctx.restore();

  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.30)";
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, maxCardW, cardH, radius);
  ctx.stroke();

  // Subtle top accent bar
  ctx.fillStyle = "rgba(250, 204, 21, 0.9)";
  ctx.beginPath();
  ctx.roundRect(cardX + padX, cardY + padY * 0.42, Math.round(params.width * 0.08), 3, 2);
  ctx.fill();

  let cursorY = cardY + padY + titleLineH * 0.55;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";

  // Draw real product name
  if (titleLines.length > 0) {
    ctx.font = `800 ${titleFontSize}px "Be Vietnam Pro", system-ui, -apple-system, sans-serif`;
    ctx.fillStyle = "#ffffff";
    for (const line of titleLines) {
      ctx.fillText(line, cardX + padX, cursorY, innerW);
      cursorY += titleLineH;
    }
  }

  // Divider line
  if (dividerGap > 0) {
    const divY = Math.round(cursorY - titleLineH * 0.35 + dividerGap * 0.35);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cardX + padX, divY);
    ctx.lineTo(cardX + maxCardW - padX, divY);
    ctx.stroke();
    cursorY = divY + Math.round(rowLineH * 0.65);
  } else if (titleLines.length === 0) {
    cursorY = cardY + padY + rowLineH * 0.5;
  }

  // Draw real metadata rows
  for (const row of wrappedRows) {
    for (let i = 0; i < row.lines.length; i++) {
      const lineText = row.lines[i];
      if (i === 0 && lineText.startsWith(`${row.label}:`)) {
        const prefix = `${row.label}: `;
        const rest = lineText.slice(prefix.length);
        ctx.font = `700 ${rowFontSize}px "Be Vietnam Pro", system-ui, -apple-system, sans-serif`;
        ctx.fillStyle = "#fde047";
        ctx.fillText(prefix, cardX + padX, cursorY);
        const prefixW = ctx.measureText(prefix).width;
        ctx.font = `500 ${rowFontSize}px "Be Vietnam Pro", system-ui, -apple-system, sans-serif`;
        ctx.fillStyle = "rgba(245, 243, 255, 0.94)";
        ctx.fillText(rest, cardX + padX + prefixW, cursorY, Math.max(20, innerW - prefixW));
      } else {
        ctx.font = `500 ${rowFontSize}px "Be Vietnam Pro", system-ui, -apple-system, sans-serif`;
        ctx.fillStyle = "rgba(245, 243, 255, 0.94)";
        ctx.fillText(lineText, cardX + padX, cursorY, innerW);
      }
      cursorY += rowLineH;
    }
    cursorY += Math.round(rowFontSize * 0.22);
  }

  return canvasToPngBytes(canvas);
}

/**
 * MASK01–04: Pure Canvas 2D grayscale/luminance shape mask generator (`#000000` transparent, `#ffffff` opaque).
 * Directly compatible with FFmpeg `alphamerge` without per-frame `geq` or `gblur`.
 */
export async function renderShapeMaskPng(params: {
  width: number;
  height: number;
  shape: MaskShapeKind;
  cornerRadiusPct?: number;
  featherPx?: number;
}): Promise<Uint8Array> {
  const width = Math.max(2, Math.round(params.width));
  const height = Math.max(2, Math.round(params.height));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D không khả dụng.");

  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, width, height);

  const feather = Math.max(0, Math.min(40, Math.round(params.featherPx ?? 0)));
  const inset = Math.min(Math.floor(Math.min(width, height) * 0.2), feather);
  const innerW = Math.max(2, width - inset * 2);
  const innerH = Math.max(2, height - inset * 2);
  const minInner = Math.min(innerW, innerH);

  ctx.save();
  if (feather > 0) {
    ctx.filter = `blur(${Math.max(1, Math.round(feather * 0.65))}px)`;
  }
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();

  switch (params.shape) {
    case "circle": {
      const r = minInner / 2;
      ctx.arc(width / 2, height / 2, r, 0, Math.PI * 2);
      ctx.closePath();
      break;
    }
    case "rounded_rect": {
      const pct = Math.max(0, Math.min(50, params.cornerRadiusPct ?? 16));
      const radius = (minInner * pct) / 100;
      ctx.roundRect(inset, inset, innerW, innerH, radius);
      break;
    }
    case "pill": {
      const radius = minInner / 2;
      ctx.roundRect(inset, inset, innerW, innerH, radius);
      break;
    }
    case "arch": {
      const topR = Math.min(innerW / 2, innerH);
      ctx.moveTo(inset, inset + innerH);
      ctx.lineTo(inset, inset + topR);
      ctx.arc(inset + topR, inset + topR, topR, Math.PI, Math.PI * 1.5, false);
      ctx.lineTo(inset + innerW - topR, inset);
      ctx.arc(inset + innerW - topR, inset + topR, topR, Math.PI * 1.5, 0, false);
      ctx.lineTo(inset + innerW, inset + innerH);
      ctx.closePath();
      break;
    }
    case "heart": {
      const cx = inset + innerW / 2;
      const topY = inset + innerH * 0.28;
      const bottomY = inset + innerH * 0.96;
      const leftX = inset + innerW * 0.04;
      const rightX = inset + innerW * 0.96;
      ctx.moveTo(cx, topY);
      ctx.bezierCurveTo(
        cx - innerW * 0.14,
        inset + innerH * 0.02,
        leftX,
        inset + innerH * 0.06,
        leftX,
        inset + innerH * 0.36
      );
      ctx.bezierCurveTo(
        leftX,
        inset + innerH * 0.64,
        cx - innerW * 0.22,
        inset + innerH * 0.80,
        cx,
        bottomY
      );
      ctx.bezierCurveTo(
        cx + innerW * 0.22,
        inset + innerH * 0.80,
        rightX,
        inset + innerH * 0.64,
        rightX,
        inset + innerH * 0.36
      );
      ctx.bezierCurveTo(
        rightX,
        inset + innerH * 0.06,
        cx + innerW * 0.14,
        inset + innerH * 0.02,
        cx,
        topY
      );
      ctx.closePath();
      break;
    }
    case "diagonal": {
      const slash = innerW * 0.18;
      ctx.moveTo(inset + slash, inset);
      ctx.lineTo(inset + innerW, inset);
      ctx.lineTo(inset + innerW - slash, inset + innerH);
      ctx.lineTo(inset, inset + innerH);
      ctx.closePath();
      break;
    }
  }

  ctx.fill();
  ctx.filter = "none";
  ctx.restore();

  return canvasToPngBytes(canvas);
}

/**
 * MASK11–13: Built-in centered KOC portrait silhouette grayscale mask (`__procedural_koc__`)
 * spanning `x = 26%..74%W, y = 16%..98%H` with subtle edge feather for 1-click testing.
 */
export async function renderProceduralSubjectMaskPng(params: {
  width: number;
  height: number;
  featherPx?: number;
}): Promise<Uint8Array> {
  const width = Math.max(2, Math.round(params.width));
  const height = Math.max(2, Math.round(params.height));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D không khả dụng.");

  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, width, height);

  const feather = Math.max(0, Math.min(24, Math.round(params.featherPx ?? 4)));
  const cx = width * 0.5;

  ctx.save();
  if (feather > 0) {
    ctx.filter = `blur(${feather}px)`;
  }
  ctx.fillStyle = "#ffffff";

  // Head oval (top at 16%H, center at 27%H)
  ctx.beginPath();
  ctx.ellipse(cx, height * 0.27, width * 0.105, height * 0.11, 0, 0, Math.PI * 2);
  ctx.fill();

  // Neck bridge
  ctx.beginPath();
  ctx.roundRect(width * 0.45, height * 0.35, width * 0.10, height * 0.085, width * 0.02);
  ctx.fill();

  // Shoulders & torso silhouette (x = 26%..74%W, y = 40%..98%H)
  ctx.beginPath();
  ctx.moveTo(width * 0.44, height * 0.405);
  ctx.bezierCurveTo(
    width * 0.34,
    height * 0.415,
    width * 0.275,
    height * 0.455,
    width * 0.265,
    height * 0.56
  );
  ctx.bezierCurveTo(
    width * 0.258,
    height * 0.70,
    width * 0.262,
    height * 0.84,
    width * 0.275,
    height * 0.98
  );
  ctx.lineTo(width * 0.725, height * 0.98);
  ctx.bezierCurveTo(
    width * 0.738,
    height * 0.84,
    width * 0.742,
    height * 0.70,
    width * 0.735,
    height * 0.56
  );
  ctx.bezierCurveTo(
    width * 0.725,
    height * 0.455,
    width * 0.66,
    height * 0.415,
    width * 0.56,
    height * 0.405
  );
  ctx.closePath();
  ctx.fill();

  ctx.filter = "none";
  ctx.restore();

  return canvasToPngBytes(canvas);
}

/**
 * MASK12: Built-in warm-lavender/cream editorial fashion studio backdrop (`__solid_studio__`).
 */
export async function renderSolidStudioBackgroundPng(params: {
  width: number;
  height: number;
}): Promise<Uint8Array> {
  const width = Math.max(2, Math.round(params.width));
  const height = Math.max(2, Math.round(params.height));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D không khả dụng.");

  const baseGrad = ctx.createLinearGradient(0, 0, width * 0.25, height);
  baseGrad.addColorStop(0, "#f5effc");
  baseGrad.addColorStop(0.52, "#f3ebe6");
  baseGrad.addColorStop(1, "#dfd4e8");
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, width, height);

  // Subtle soft studio spotlight
  const spotCx = width * 0.5;
  const spotCy = height * 0.36;
  const spotRadius = Math.max(width, height) * 0.56;
  const spotGrad = ctx.createRadialGradient(
    spotCx,
    spotCy,
    spotRadius * 0.04,
    spotCx,
    spotCy,
    spotRadius
  );
  spotGrad.addColorStop(0, "rgba(255, 253, 249, 0.72)");
  spotGrad.addColorStop(0.55, "rgba(255, 250, 245, 0.22)");
  spotGrad.addColorStop(1, "rgba(255, 250, 245, 0)");
  ctx.fillStyle = spotGrad;
  ctx.fillRect(0, 0, width, height);

  // Gentle editorial edge vignette
  const vigGrad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.48,
    Math.min(width, height) * 0.32,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.72
  );
  vigGrad.addColorStop(0, "rgba(56, 42, 84, 0)");
  vigGrad.addColorStop(1, "rgba(56, 42, 84, 0.14)");
  ctx.fillStyle = vigGrad;
  ctx.fillRect(0, 0, width, height);

  return canvasToPngBytes(canvas);
}

/**
 * MASK13: Large bold editorial display text on transparent canvas for Text-Behind-Subject compositing.
 */
export async function renderTextBehindSubjectPng(params: {
  width: number;
  height: number;
  text: string;
  color?: string;
  yPct?: number;
}): Promise<Uint8Array> {
  const width = Math.max(2, Math.round(params.width));
  const height = Math.max(2, Math.round(params.height));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D không khả dụng.");

  ctx.clearRect(0, 0, width, height);

  const normalizedText = (params.text || "").trim().toLocaleUpperCase("vi");
  if (!normalizedText) {
    return canvasToPngBytes(canvas);
  }

  let fontSize = Math.max(24, Math.round(width * 0.14));
  const maxTextW = width * 0.92;
  const setDisplayFont = (size: number) => {
    ctx.font = `900 ${size}px "Be Vietnam Pro", system-ui, -apple-system, sans-serif`;
  };

  setDisplayFont(fontSize);

  const wrapLines = (text: string, maxW: number): string[] => {
    const paragraphs = text.split("\n").map((p) => p.trim()).filter(Boolean);
    const out: string[] = [];
    for (const para of paragraphs) {
      const words = para.split(/\s+/).filter(Boolean);
      let current = "";
      for (const word of words) {
        const candidate = current ? `${current} ${word}` : word;
        if (ctx.measureText(candidate).width > maxW && current) {
          out.push(current);
          current = word;
        } else {
          current = candidate;
        }
      }
      if (current) out.push(current);
    }
    return out.slice(0, 2);
  };

  let lines = wrapLines(normalizedText, maxTextW);
  const widestLine = lines.reduce(
    (maxW, line) => Math.max(maxW, ctx.measureText(line).width),
    0
  );
  if (widestLine > maxTextW && widestLine > 0) {
    fontSize = Math.max(20, Math.floor(fontSize * (maxTextW / widestLine)));
    setDisplayFont(fontSize);
    lines = wrapLines(normalizedText, maxTextW);
  }

  const clampedYPct = Math.max(12, Math.min(82, params.yPct ?? 36));
  const centerY = (height * clampedYPct) / 100;
  const lineHeight = Math.round(fontSize * 1.06);
  const startY = centerY - ((lines.length - 1) * lineHeight) / 2;

  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = params.color?.trim() || "#ffffff";
  ctx.shadowColor = "rgba(15, 10, 28, 0.28)";
  ctx.shadowBlur = Math.max(6, Math.round(fontSize * 0.12));
  ctx.shadowOffsetY = Math.max(2, Math.round(fontSize * 0.04));

  lines.forEach((line, idx) => {
    ctx.fillText(line, width / 2, startY + idx * lineHeight, maxTextW);
  });
  ctx.restore();

  return canvasToPngBytes(canvas);
}

