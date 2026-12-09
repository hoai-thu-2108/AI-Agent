import type {
  AnimatedCtaConfig,
  TextAnimationConfig,
  TextWordCaptionConfig,
} from "@/types/agent";

export interface WordCaptionStep {
  displayText: string;
  /** For TXT03 karaoke mode: number of leading words highlighted (words 0..activeWordIndexEnd-1). */
  activeWordIndexEnd?: number;
  startSec: number;
  endSec: number;
  isEstimated: boolean;
}

export interface TextAnimationOverlayExpr {
  preOverlayFilter: string | null;
  overlayX: string;
  overlayY: string;
  needsLoop: boolean;
}

export interface AnimatedCtaOverlayExpr {
  active: boolean;
  startSec: number;
  endSec: number;
  overlayY: string;
}

const MAX_WORD_CAPTION_STEPS = 8;

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

function clampInt(val: number, min: number, max: number): number {
  return Math.round(clamp(val, min, max));
}

function fmt(val: number): string {
  const rounded = Number(val.toFixed(3));
  return Object.is(rounded, -0) ? "0" : String(rounded);
}

/**
 * TXT01 (word_by_word) & TXT03 (karaoke):
 * Builds deterministic caption timing steps capped at <= 8 PNGs per scene to keep FFmpeg WASM MEMFS light.
 * - Uses `config.manualCues` when provided (`isEstimated: false`).
 * - Otherwise distributes Vietnamese words proportionally by character length (`isEstimated: true`).
 */
export function buildWordCaptionSteps(params: {
  text: string;
  sceneDurSec: number;
  config: TextWordCaptionConfig;
  sceneNumber?: number;
  isFirstScene?: boolean;
}): WordCaptionStep[] {
  const { config } = params;
  if (!config?.enabled) return [];

  const safeDur = Math.max(
    0.5,
    Number.isFinite(params.sceneDurSec) ? params.sceneDurSec : 4
  );

  // 1. Scene-scoped manual cues (`manualCuesByScene[sceneNumber]`), with backward compatibility for legacy `manualCues` (Scene 1 only)
  const byScene = config.manualCuesByScene;
  const hasScopedMap = Boolean(byScene && Object.keys(byScene).length > 0);
  const resolvedManualCues =
    params.sceneNumber != null && byScene && Array.isArray(byScene[params.sceneNumber])
      ? byScene[params.sceneNumber]
      : !hasScopedMap &&
          params.isFirstScene !== false &&
          Array.isArray(config.manualCues) &&
          config.manualCues.length > 0
        ? config.manualCues
        : null;

  if (resolvedManualCues && resolvedManualCues.length > 0) {
    const validCues = resolvedManualCues
      .map((cue) => {
        const displayText = (cue.text || "").normalize("NFC").trim();
        const startSec = Number(clamp(cue.startSec, 0, safeDur).toFixed(2));
        const endSec = Number(clamp(cue.endSec, 0, safeDur).toFixed(2));
        return { displayText, startSec, endSec };
      })
      .filter((c) => c.displayText.length > 0 && c.endSec - c.startSec >= 0.05)
      .sort((a, b) => a.startSec - b.startSec)
      .slice(0, MAX_WORD_CAPTION_STEPS);

    return validCues.map((cue) => {
      if (config.mode === "karaoke") {
        const wordCount = cue.displayText.split(/\s+/).filter(Boolean).length;
        return {
          displayText: cue.displayText,
          activeWordIndexEnd: wordCount,
          startSec: cue.startSec,
          endSec: cue.endSec,
          isEstimated: false,
        };
      }
      return {
        displayText: cue.displayText,
        startSec: cue.startSec,
        endSec: cue.endSec,
        isEstimated: false,
      };
    });
  }

  // 2. Estimated timing from Vietnamese script text
  const cleaned = (params.text || "")
    .normalize("NFC")
    .trim()
    .replace(/\s+/g, " ");
  if (!cleaned) return [];

  const words = cleaned.split(" ").filter(Boolean);
  if (words.length === 0) return [];

  const requestedPerStep = clampInt(config.wordsPerStep ?? 2, 1, 4);
  const effectivePerStep = Math.max(
    requestedPerStep,
    Math.ceil(words.length / MAX_WORD_CAPTION_STEPS)
  );

  const groups: Array<{ words: string[]; endWordCount: number }> = [];
  for (let i = 0; i < words.length; i += effectivePerStep) {
    const slice = words.slice(i, i + effectivePerStep);
    groups.push({
      words: slice,
      endWordCount: Math.min(words.length, i + slice.length),
    });
  }

  const leadIn = safeDur >= 1.2 ? Math.min(0.1, safeDur * 0.04) : 0;
  const tailOut = safeDur >= 1.2 ? Math.min(0.2, safeDur * 0.06) : 0;
  const usableDur = Math.max(0.2, safeDur - leadIn - tailOut);

  const weights = groups.map((g) => Math.max(2, g.words.join("").length));
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);

  let cursor = leadIn;
  const steps: WordCaptionStep[] = [];

  for (let idx = 0; idx < groups.length; idx++) {
    const group = groups[idx];
    const isLast = idx === groups.length - 1;
    const sliceDur = isLast
      ? Math.max(0.08, leadIn + usableDur - cursor)
      : Math.max(0.08, (usableDur * weights[idx]) / totalWeight);

    const startSec = Number(cursor.toFixed(2));
    const endSec = Number(
      Math.min(safeDur, isLast ? leadIn + usableDur : cursor + sliceDur).toFixed(2)
    );
    cursor = endSec;

    if (endSec <= startSec) continue;

    if (config.mode === "karaoke") {
      steps.push({
        displayText: cleaned,
        activeWordIndexEnd: group.endWordCount,
        startSec,
        endSec,
        isEstimated: true,
      });
    } else {
      steps.push({
        displayText: group.words.join(" "),
        startSec,
        endSec,
        isEstimated: true,
      });
    }
  }

  return steps;
}

/**
 * TXT04 (Typewriter):
 * Splits text into 4–6 progressive word-step strings so FFmpeg 5.1.4 WASM can render
 * crisp typewriter reveals using static Canvas PNGs with zero per-pixel `geq` overhead.
 */
export function buildTypewriterStepTexts(text: string, maxSteps = 5): string[] {
  const normalized = (text || "").normalize("NFC").trim();
  if (!normalized) return [];

  const cappedSteps = clampInt(maxSteps, 1, 6);
  const tokens: Array<{ sep: string; word: string }> = [];
  const regex = /(\s*)(\S+)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(normalized)) !== null) {
    tokens.push({ sep: match[1], word: match[2] });
  }

  if (tokens.length === 0) return [];

  // Single-word fallback: progressive Unicode-safe character slices (up to 4 steps)
  if (tokens.length === 1) {
    const chars = Array.from(normalized);
    if (chars.length < 4 || cappedSteps === 1) {
      return [normalized];
    }
    const charSteps = Math.min(cappedSteps, Math.min(4, chars.length));
    const out: string[] = [];
    for (let i = 1; i <= charSteps; i++) {
      const count = Math.ceil((chars.length * i) / charSteps);
      const slice = chars.slice(0, count).join("");
      if (out[out.length - 1] !== slice) {
        out.push(slice);
      }
    }
    return out;
  }

  const stepCount = Math.min(cappedSteps, tokens.length);
  const results: string[] = [];
  for (let i = 1; i <= stepCount; i++) {
    const count = Math.ceil((tokens.length * i) / stepCount);
    const built = tokens
      .slice(0, count)
      .map((t, idx) => (idx === 0 ? t.word : `${t.sep}${t.word}`))
      .join("");
    if (results[results.length - 1] !== built) {
      results.push(built);
    }
  }

  return results;
}

/**
 * TXT04, TXT05, TXT06, TXT07, TXT08:
 * Compiles pure FFmpeg 5.1.4 WASM-safe overlay expressions and pre-overlay filters
 * for animated text layers.
 */
export function buildTextAnimationOverlayExpr(params: {
  config?: TextAnimationConfig;
  startSec: number;
  endSec: number;
  targetW: number;
  targetH: number;
}): TextAnimationOverlayExpr {
  const { config } = params;
  if (!config?.enabled || !config.mode || config.mode === "none") {
    return {
      preOverlayFilter: null,
      overlayX: "0",
      overlayY: "0",
      needsLoop: false,
    };
  }

  // TXT04 typewriter uses progressive step PNGs via buildTypewriterStepTexts (zero geq overhead)
  if (config.mode === "typewriter") {
    return {
      preOverlayFilter: null,
      overlayX: "0",
      overlayY: "0",
      needsLoop: false,
    };
  }

  const s = Math.max(0, Number.isFinite(params.startSec) ? params.startSec : 0);
  const e = Math.max(
    s + 0.1,
    Number.isFinite(params.endSec) ? params.endSec : s + 3
  );
  const dur = e - s;
  const maxAllowedD = Math.max(0.05, Math.min(1.0, dur * 0.4));
  const d = clamp(config.durationSec ?? 0.3, Math.min(0.15, maxAllowedD), maxAllowedD);

  const sStr = fmt(s);
  const dStr = fmt(d);
  const sPlusD = fmt(s + d);
  const eMinusD = fmt(Math.max(s + d, e - d));

  const W = Math.max(2, Math.trunc((params.targetW || 720) / 2) * 2);
  const H = Math.max(2, Math.trunc((params.targetH || 1280) / 2) * 2);

  // TXT05: Smooth ease-out slide-in over [s, s+d] and ease-in slide-out over [e-d, e]
  if (config.mode === "slide_in_out") {
    const dir = config.direction ?? "left";
    const sign = dir === "left" || dir === "top" ? -1 : 1;
    const dist = dir === "left" || dir === "right" ? W : H;
    const signedDist = sign < 0 ? `-${dist}` : `${dist}`;

    const expr =
      `if(lt(t,${sStr}),${signedDist},` +
      `if(lt(t,${sPlusD}),round(${signedDist}*(1-(t-${sStr})/${dStr})*(1-(t-${sStr})/${dStr})),` +
      `if(gt(t,${eMinusD}),round(${signedDist}*((t-${eMinusD})/${dStr})*((t-${eMinusD})/${dStr})),0)))`;

    if (dir === "left" || dir === "right") {
      return {
        preOverlayFilter: null,
        overlayX: expr,
        overlayY: "0",
        needsLoop: true,
      };
    }
    return {
      preOverlayFilter: null,
      overlayX: "0",
      overlayY: expr,
      needsLoop: true,
    };
  }

  // TXT06: Pop-up (alpha fade-in + upward ease-out lift)
  if (config.mode === "pop_up") {
    return {
      preOverlayFilter: `format=rgba,fade=t=in:st=${sStr}:d=${dStr}:alpha=1`,
      overlayX: "0",
      overlayY: `if(between(t,${sStr},${sPlusD}),round(42*(1-(t-${sStr})/${dStr})*(1-(t-${sStr})/${dStr})),0)`,
      needsLoop: true,
    };
  }

  // TXT07: Damped sine bounce on entrance
  if (config.mode === "bounce") {
    const bounceEnd = fmt(Math.min(e, s + 0.45));
    return {
      preOverlayFilter: null,
      overlayX: "0",
      overlayY: `if(between(t,${sStr},${bounceEnd}),round(-26*exp(-6*(t-${sStr}))*abs(sin(18*(t-${sStr})))),0)`,
      needsLoop: true,
    };
  }

  // TXT08: Smooth scale entrance clamped to [0.75, 1.0] so pad always holds constant WxH RGBA frames
  if (config.mode === "scale") {
    const sf = clamp(config.scaleFrom ?? 0.85, 0.75, 1.0);
    const st = clamp(config.scaleTo ?? 1.0, 0.75, 1.0);
    const delta = st - sf;
    const scaleExpr = `(${fmt(sf)}+(${fmt(delta)})*min(1,max(0,(t-${sStr})/${dStr})))`;

    return {
      preOverlayFilter:
        `format=rgba,` +
        `scale=w='max(2,min(${W},trunc(iw*${scaleExpr}/2)*2))':` +
        `h='max(2,min(${H},trunc(ih*${scaleExpr}/2)*2))':eval=frame,` +
        `pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=black@0`,
      overlayX: "0",
      overlayY: "0",
      needsLoop: true,
    };
  }

  return {
    preOverlayFilter: null,
    overlayX: "0",
    overlayY: "0",
    needsLoop: false,
  };
}

/**
 * TXT13 (Animated Cart CTA):
 * Computes active window in the final 1.5–5.0s of the video and gentle vertical bounce expression.
 */
export function buildAnimatedCtaOverlayExpr(params: {
  totalDurSec: number;
  config?: AnimatedCtaConfig;
}): AnimatedCtaOverlayExpr {
  const { config, totalDurSec } = params;
  if (!config?.enabled || !Number.isFinite(totalDurSec) || totalDurSec <= 0.2) {
    return {
      active: false,
      startSec: 0,
      endSec: 0,
      overlayY: "0",
    };
  }

  const dur = clamp(config.durationSec ?? 3.0, 1.5, 5.0);
  const endSec = Number(totalDurSec.toFixed(3));
  const startSec = Number(Math.max(0, endSec - dur).toFixed(3));
  const bouncePx = Math.round(clamp(config.bouncePx ?? 8, 0, 18));

  const overlayY =
    bouncePx > 0
      ? `round(-${bouncePx}*abs(sin(4.5*(t-${fmt(startSec)}))))`
      : "0";

  return {
    active: true,
    startSec,
    endSec,
    overlayY,
  };
}
