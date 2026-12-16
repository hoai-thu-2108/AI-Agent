import { getScenarioMeta } from "@/lib/concept-library";
import {
  REF40_USER_MANUAL_MARKER,
  buildRef40IngredientsVeoPrompt,
  extractManualContentFromRef40Ingredients,
  softenGlassSkinDirective,
} from "@/lib/lookbook-prompt";
import {
  ASMR_FOLEY_PROMPTS,
  VIETNAMESE_LIP_SYNC_DIRECTIVE,
  XU_VOICE_DNA_LOCK,
  getActingModeVeoDirective,
} from "@/lib/ai/skills/veo-prompt-craft.skill";
import {
  getHumanRealismDirective,
  resolveEffectiveClipSec,
  resolveHumanRealismEnvironment,
  sanitizeRealismCliches,
} from "@/lib/ai/skills/human-realism.skill";
import { buildKocBodyProportionLockDirective } from "@/lib/ai/body-proportion-lock";
import {
  DEFAULT_MAKEUP_PRESETS,
  KOC_HAIR_PRESETS,
  KOC_NAIL_DEFAULT_MARKER_ID,
  resolveNailPresetDirective,
  type ActingMode,
  type AsmrPreset,
  type DeliveryMode,
  type KocMakeupPreset,
  type MotionPlanV4,
  type ProductAnalysis,
  type ProductCategory,
  type StylingAccessoryItem,
  type VeoInputMode,
  type VideoBriefScene,
} from "@/types/agent";

export interface BuildVeoScenePromptParams {
  scene: VideoBriefScene;
  productName: string;
  productCategory: ProductCategory;
  selectedColor?: string | null;
  productAnalysis?: ProductAnalysis | null;
  stylingItems?: StylingAccessoryItem[];
  kocName?: string | null;
  kocHeightCm?: number | null;
  kocWeightKg?: number | null;
  characterDna?: string | null;
  makeupPresetId?: string | null;
  makeupPresets?: KocMakeupPreset[];
  hairPresetId?: string | null;
  nailPresetId?: string | null;
  actingMode?: ActingMode | null;
  scenario?: string | null;
  backgroundLabel?: string | null;
  backgroundImageUrl?: string | null;
  aestheticStyle?: string | null;
  deliveryMode?: DeliveryMode | null;
  briefAsmrPreset?: AsmrPreset | null;
  inputMode?: VeoInputMode;
  hasAngleImage?: boolean;
}

function hasExplicitSecondBySecondTimeline(prompt: string): boolean {
  const hasStart = /\b0(?:\.0)?\s*[-–]\s*[12](?:\.\d)?s\b/i.test(prompt);
  const hasNext = /\b[1234](?:\.\d)?\s*[-–]\s*[3456](?:\.\d)?s\b/i.test(prompt);
  return hasStart && hasNext;
}

function isPhraseAlreadyCovered(haystack: string, needle: string): boolean {
  const cleanNeedle = needle
    .toLowerCase()
    .replace(/[^a-z0-9\u00c0-\u024f\s]/g, " ")
    .trim();
  if (!cleanNeedle) return true;
  const cleanHaystack = haystack
    .toLowerCase()
    .replace(/[^a-z0-9\u00c0-\u024f\s]/g, " ");
  if (cleanHaystack.includes(cleanNeedle)) return true;
  const tokens = cleanNeedle.split(/\s+/).filter((t) => t.length >= 4);
  if (tokens.length === 0) return false;
  const hits = tokens.filter((t) => cleanHaystack.includes(t)).length;
  return hits / tokens.length >= 0.6;
}

function buildCategoryAntiDriftLock(
  category: ProductCategory,
  clipSec: number
): string {
  if (category === "dress") {
    return `- HEMLINE & SKIRT TAIL LENGTH LOCK (CRITICAL — ZERO LENGTH DRIFT): Keep the EXACT dress/skirt hemline position and tail length 100% identical to Frame 1 throughout all ${clipSec} seconds (same exact vertical landmark relative to knees/calves/ankles/floor). Strictly ZERO hemline lengthening, ZERO shortening, ZERO phantom trailing skirt tail growth, ZERO slit-height shift, and ZERO skirt volume inflation during steps, weight shifts, or turns. Fabric sways ONLY with realistic gravity/inertia matching the exact existing length in Frame 1.`;
  }
  if (category === "footwear") {
    return `- FOOTWEAR PROPORTION LOCK (CRITICAL): Keep EXACT heel height, toe-box silhouette, strap/buckle/lace geometry, and sole thickness 100% identical to Frame 1 throughout all ${clipSec} seconds — ZERO sole morphing or disappearing straps during movement.`;
  }
  return `- GARMENT LENGTH & FIT LOCK (CRITICAL): Keep EXACT garment hem length, waistline position, sleeve cuff length, collar/lapel cut, buttons/zippers, and trouser/skirt length 100% identical to Frame 1 throughout all ${clipSec} seconds — ZERO shortening into croptop, ZERO stretching, and ZERO silhouette morphing.`;
}

const TIMELINE_SMILE_RE =
  /\b(?:smil(?:e|ing|ed)|grin(?:ning)?|open-tooth|toothy|eye-smile|crescent\s+eye|beam(?:ing)?)\b/i;

const TIMELINE_SMILE_BOUNDED_RE =
  /\b(?:brief\s+(?:(?:~?\d+(?:\.\d+)?s|natural)\s+){0,2}(?:smile|grin)|quickly\s+soften|that\s+softens)\b/i;

const TIMELINE_SMILE_RELEASE_RE =
  /\b(?:release\s+(?:the\s+)?(?:brief\s+)?(?:smile|grin)|relax(?:es|ing)?\s+(?:her\s+)?lips(?:\s+and\s+cheeks)?|soften(?:s|ing)?\s+(?:back\s+)?(?:into|to)\s+(?:a\s+)?(?:calm|relaxed|neutral)|return(?:s|ing)?\s+to\s+(?:a\s+)?(?:calm|relaxed|neutral)|ease\s+(?:gently\s+)?out\s+of\s+(?:the\s+)?(?:smile|grin))\b/i;

/**
 * Synchronizes the Section 3/4 `Target scene expression & gaze` cue with the final
 * normalized Section 5 timeline so legacy cues like `radiant open-tooth smile`
 * NEVER contradict the brief-smile + natural-release direction.
 */
export function syncSceneExpressionForVeo(params: {
  rawExpression?: string | null;
  clipSec: 4 | 6 | 8;
  isLipSync: boolean;
  isClosedLipMode: boolean;
  startFrameSmiling?: boolean;
}): string | undefined {
  const raw = params.rawExpression?.trim();
  if (!raw || params.isLipSync) return raw || undefined;
  if (!TIMELINE_SMILE_RE.test(raw) && !params.startFrameSmiling) return raw;

  if (params.startFrameSmiling) {
    return params.isClosedLipMode
      ? "Match Frame 1's smile, release lips and cheeks early (~0.8-1.4s) into a calm closed-lip gaze"
      : "Match Frame 1's smile, release lips and cheeks early (~0.8-1.4s) into a relaxed gaze; at most one brief ~0.9s smile then soften to calm neutral lips";
  }

  const synced = raw
    .replace(
      /\b(?:radiant(?:\s+carefree)?\s+open-tooth|soft\s+open-tooth|open-tooth|warm\s+genuine|bright\s+genuine|playful|wide|big)\s*(?:smile|grin)\b/gi,
      "brief ~0.9s smile that releases to neutral lips"
    )
    .replace(/\bgrin\b/gi, "brief ~0.9s smile that releases to neutral lips");
  return TIMELINE_SMILE_RELEASE_RE.test(synced)
    ? synced
    : `${synced} (brief ~0.9s, then relax lips and cheeks to neutral)`;
}

/**
 * Campaign 22 Issue 3 Fix (Shared across BOTH existing timelines & MotionPlan/synthesized timelines):
 * 1. Bounds a single prolonged smile/grin cue inside its beat (e.g. "playful grin" spanning an entire 1.7s beat).
 * 2. Prevents stacked consecutive smiles across adjacent beats in short clips (e.g. Look 2: 0-1.7s warm smile + 1.7-3.5s radiant open-tooth smile).
 * 3. Guarantees an explicit timestamped smile-release cue relaxing lips and cheeks back to calm neutral poise.
 * 4. Handles already-smiling Start Frame naturally (open matching Frame 1, release early, optional brief ~0.9s mid-clip smile + release)
 *    and preserves primary action, lip-sync, and `user_edited` prose (100% idempotent).
 */
export function normalizeTimelineSmileArc(
  timelineText: string,
  opts: {
    clipSec: 4 | 6 | 8;
    isLipSync: boolean;
    isClosedLipMode: boolean;
    isUserEdited?: boolean;
    startFrameSmiling?: boolean;
  }
): string {
  const raw = timelineText.trim();
  if (!raw || opts.isLipSync) return raw;

  let working = raw;

  // Normalize AI-generated timelines (never mutate user_edited prose)
  if (!opts.isUserEdited) {
    const segRe = /(\d+(?:\.\d+)?\s*[-–]\s*\d+(?:\.\d+)?s\s*:)/gi;
    const parts = working.split(segRe);
    if (parts.length >= 3) {
      const smileSegIndices: number[] = [];
      for (let i = 2; i < parts.length; i += 2) {
        if (TIMELINE_SMILE_RE.test(parts[i])) {
          smileSegIndices.push(i);
        }
      }
      if (smileSegIndices.length >= 2) {
        // Deduplicate stacked consecutive smiles:
        // If Frame 1 starts smiling, open matching Frame 1's smile then release lips & cheeks early;
        // otherwise soften earlier beat(s) to calm relaxed lips.
        for (let k = 0; k < smileSegIndices.length - 1; k++) {
          const idx = smileSegIndices[k];
          const earlyReplacement =
            k === 0 && opts.startFrameSmiling
              ? "opening from Frame 1's smile then releasing lips and cheeks early into a relaxed gaze"
              : "with calm relaxed lips";
          parts[idx] = parts[idx]
            .replace(
              /\b(?:in|with)\s+a\s+(?:warm\s+genuine|radiant(?:\s+carefree)?\s+open-tooth|soft\s+open-tooth|bright\s+genuine|gentle\s+pursed|playful|wide|big)?\s*(?:smile|grin)\b/gi,
              earlyReplacement
            )
            .replace(
              /\b(?:warm\s+genuine|radiant(?:\s+carefree)?\s+open-tooth|soft\s+open-tooth|bright\s+genuine|playful)\s+(?:smile|grin)\b/gi,
              k === 0 && opts.startFrameSmiling
                ? "Frame 1's initial smile releasing early into a relaxed gaze"
                : "composed relaxed expression"
            );
        }
        const peakIdx = smileSegIndices[smileSegIndices.length - 1];
        if (!TIMELINE_SMILE_BOUNDED_RE.test(parts[peakIdx])) {
          parts[peakIdx] = parts[peakIdx].replace(
            /\b(?:radiant(?:\s+carefree)?\s+open-tooth|soft\s+open-tooth|playful|wide|big|warm\s+genuine|bright\s+genuine)?\s*(?:smile|grin)\b/i,
            "brief ~0.9s natural smile (starting ~1.9s, releasing ~2.8s) that quickly softens"
          );
        }
        working = parts.join("");
      } else if (smileSegIndices.length === 1) {
        // Bound a single prolonged smile/grin cue inside its beat (e.g. "playful grin")
        const onlyIdx = smileSegIndices[0];
        if (!TIMELINE_SMILE_BOUNDED_RE.test(parts[onlyIdx])) {
          parts[onlyIdx] = parts[onlyIdx].replace(
            /\b((?:playful|radiant(?:\s+carefree)?\s+open-tooth|soft\s+open-tooth|warm\s+genuine|bright\s+genuine|wide|big)\s+(?:smile|grin)|\bgrin\b)/i,
            "brief ~0.9s natural smile that softens"
          );
          working = parts.join("");
        }
      }
    } else if (
      TIMELINE_SMILE_RE.test(working) &&
      !TIMELINE_SMILE_BOUNDED_RE.test(working)
    ) {
      working = working.replace(
        /\b((?:playful|radiant(?:\s+carefree)?\s+open-tooth|soft\s+open-tooth|warm\s+genuine|bright\s+genuine|wide|big)\s+(?:smile|grin)|\bgrin\b)/i,
        "brief ~0.9s natural smile that softens"
      );
    }
  }

  // Ensure an explicit smile-release beat exists whenever any smile appears in the timeline OR Start Frame starts smiling
  const needsRelease =
    (TIMELINE_SMILE_RE.test(working) || Boolean(opts.startFrameSmiling)) &&
    !TIMELINE_SMILE_RELEASE_RE.test(working);
  if (needsRelease) {
    const releaseWindow =
      opts.clipSec === 4
        ? "2.8-4.0s"
        : opts.clipSec === 6
          ? "4.8-6.0s"
          : "6.6-8.0s";
    const startNote = opts.startFrameSmiling
      ? "Match Frame 1's smile, release lips and cheeks early (~0.8-1.4s) into a relaxed gaze, and release any mid-clip smile"
      : "Release the brief smile";
    const releaseLine = opts.isClosedLipMode
      ? `- Expression Release (${releaseWindow}): ${startNote}, relaxing lips and cheeks to calm closed-lip neutral poise.`
      : `- Expression Release (${releaseWindow}): ${startNote}, relaxing lips and cheeks to calm neutral poise.`;
    working = `${working}\n${releaseLine}`;
  }

  return working;
}

function buildTimelineFromMotionPlan(params: {
  plan: MotionPlanV4;
  clipSec: 4 | 6 | 8;
  isLipSync: boolean;
  isClosedLipMode: boolean;
}): string {
  const { plan, clipSec, isLipSync, isClosedLipMode } = params;
  const lines: string[] = [];
  if (plan.startingPose) {
    lines.push(
      `- Opening State: ${plan.startingPose}${plan.weightTransfer ? ` (${plan.weightTransfer})` : ""}.`
    );
  }
  for (const phase of plan.phases) {
    const startLabel = Number.isInteger(phase.startSec)
      ? `${phase.startSec}`
      : phase.startSec.toFixed(1);
    const endLabel = Number.isInteger(phase.endSec)
      ? `${phase.endSec}`
      : phase.endSec.toFixed(1);
    lines.push(`- ${startLabel}-${endLabel}s: ${phase.action}`);
  }
  if (plan.gazeTarget || plan.expressionTrigger || plan.expressionRelease) {
    const gazeParts = [
      plan.gazeTarget ? `Gaze: ${plan.gazeTarget}` : null,
      plan.expressionTrigger ? `Reaction: ${plan.expressionTrigger}` : null,
      plan.expressionRelease
        ? `Release: ${plan.expressionRelease}`
        : isClosedLipMode
          ? "Release: settle into relaxed closed-lip poise"
          : null,
    ].filter(Boolean);
    if (gazeParts.length > 0) {
      lines.push(`- ${gazeParts.join(" | ")}`);
    }
  }
  if (plan.secondaryMotion?.length) {
    lines.push(`- Secondary Inertia: ${plan.secondaryMotion.join("; ")}`);
  }
  if (isLipSync && clipSec === 8 && !lines.some((l) => /7\.2/.test(l))) {
    lines.push(
      `- Finish the Vietnamese line cleanly by 7.2s, then soften into a relaxed closed-lip smile 7.2-8.0s.`
    );
  }
  return lines.join("\n");
}

function extractCompiledVeoPromptMeta(rawPrompt: string): {
  isCompiled: boolean;
  compiledClipSec: number | null;
  compiledAudioMode: "lip_sync" | "closed_lip" | "silent" | null;
  section5Body: string;
} {
  if (!/^VERTICAL 9:16 IMAGE-TO-VIDEO PRODUCTION PROMPT\b/i.test(rawPrompt)) {
    return {
      isCompiled: false,
      compiledClipSec: null,
      compiledAudioMode: null,
      section5Body: rawPrompt,
    };
  }
  const clipMatch = rawPrompt.match(
    /^VERTICAL 9:16 IMAGE-TO-VIDEO PRODUCTION PROMPT\s*\((\d+)s\s+CLIP/i
  );
  const compiledClipSec = clipMatch ? Number(clipMatch[1]) : null;
  const audioHeaderMatch = rawPrompt.match(
    /===\s*6\.\s*AUDIO,\s*(VIETNAMESE LIP-SYNC|CLOSED-LIP|SILENT PERFORMANCE)/i
  );
  const compiledAudioMode = audioHeaderMatch
    ? /VIETNAMESE LIP-SYNC/i.test(audioHeaderMatch[1])
      ? "lip_sync"
      : /CLOSED-LIP/i.test(audioHeaderMatch[1])
        ? "closed_lip"
        : "silent"
    : null;

  const sec5Match = rawPrompt.match(
    /===\s*5\.\s*SECOND-BY-SECOND ACTION & MICRO-ACTION TIMELINE[^\n]*===\s*\n([\s\S]*?)(?=\n\s*===\s*6\.|$)/i
  );
  const sec5Raw = (sec5Match?.[1] || "").trim();
  // Strip builder-injected helper trailer lines so recompilation with the same snapshot is 100% idempotent
  const cleanedLines = sec5Raw
    .split("\n")
    .filter((line) => {
      const t = line.trim();
      if (!t) return false;
      if (/^-\s*Supporting Micro-Actions:/i.test(t)) return false;
      if (/^-\s*Gaze & Expression Cue:/i.test(t)) return false;
      if (/^-\s*Expression Release\s*\(/i.test(t)) return false;
      return true;
    });
  return {
    isCompiled: true,
    compiledClipSec,
    compiledAudioMode,
    section5Body: cleanedLines.join("\n").trim(),
  };
}

function timelineExceedsClipDuration(timeline: string, clipSec: number): boolean {
  const matches = timeline.matchAll(/\b\d+(?:\.\d+)?\s*[-–]\s*(\d+(?:\.\d+)?)s\b/gi);
  for (const m of matches) {
    const end = Number(m[1]);
    if (Number.isFinite(end) && end > clipSec + 0.1) {
      return true;
    }
  }
  return false;
}

function buildRef40FirstFrameTimeline(params: {
  scene: VideoBriefScene;
  isOutdoorCustom: boolean;
  clipSec?: 4 | 6 | 8;
}): string {
  const clipSec = params.clipSec ?? 6;
  const focus = params.scene.productFocus?.length
    ? params.scene.productFocus.join(", ")
    : "garment drape, fit, and footwear";
  const exitTarget = params.isOutdoorCustom
    ? "walk calmly out toward the left side of the frame"
    : "walk calmly toward the left doorway exit";
  const t =
    clipSec === 4
      ? { p1: "0.0-1.2s", p2: "1.2-2.6s", p3: "2.6-3.6s", p4: "3.6-4.0s" }
      : clipSec === 8
        ? { p1: "0.0-2.0s", p2: "2.0-4.8s", p3: "4.8-7.2s", p4: "7.2-8.0s" }
        : { p1: "0.0-1.5s", p2: "1.5-3.5s", p3: "3.5-5.5s", p4: "5.5-6.0s" };
  return [
    `- ${t.p1}: Begin physically from the attached Frame 1 standing stance (zero off-screen teleport), shift weight onto the supporting leg with natural eye contact toward camera.`,
    `- ${t.p2}: Pause in center frame to showcase ${focus}, fingers lightly touching bag strap or garment edge with a brief natural smile that softens.`,
    `- ${t.p3}: Pivot smoothly left, revealing back drape and natural fabric movement as she starts to ${exitTarget}.`,
    `- ${t.p4}: Natural exit momentum clearing the frame calmly without inventing a new pose.`,
  ].join("\n");
}

function synthesizeSecondBySecondTimeline(params: {
  scene: VideoBriefScene;
  clipSec: 4 | 6 | 8;
  isLipSync: boolean;
  isClosedLipMode: boolean;
  category: ProductCategory;
  isOutdoorCustom?: boolean;
}): string {
  const { scene, clipSec, isLipSync, isClosedLipMode, category } = params;
  if (scene.motionPlan?.version === 4 && scene.motionPlan.phases?.length) {
    return buildTimelineFromMotionPlan({
      plan: scene.motionPlan,
      clipSec,
      isLipSync,
      isClosedLipMode,
    });
  }

  const microList = (scene.microActions ?? []).map((m) => m.trim()).filter(Boolean);
  const micro1 = microList[0] || "natural weight shift onto supporting leg";
  const micro2 =
    microList[1] ||
    (category === "dress"
      ? "fingertips lightly grazing fabric drape with natural gravity inertia"
      : "one hand lightly adjusting collar/sleeve or bag strap");
  const gaze =
    scene.expressionAndGaze?.trim() ||
    "glance toward garment detail then meet camera naturally";
  const focus =
    scene.productFocus?.length
      ? scene.productFocus.join(", ")
      : "garment texture, exact fit, and silhouette";
  const settleSmile = isClosedLipMode
    ? "relaxed closed-lip poise"
    : "soft natural expression settling cleanly";

  if (clipSec === 4) {
    return [
      `- 0-1.5s: Start from Frame 1 (${scene.shotType}) with weight transfer onto supporting leg (${micro1}) and camera/garment gaze (${gaze}).`,
      `- 1.5-3.0s: Execute primary action (${scene.actionDescription}) showcasing ${focus} with ${micro2} and locked hemline.`,
      `- 3.0-4.0s: Settle into balanced posture with ${settleSmile} for clean cut.`,
    ].join("\n");
  }

  if (clipSec === 6) {
    return [
      `- 0.0-1.5s: Begin physically from Frame 1 (${scene.shotType}) with weight shift (${micro1}) and motivated gaze (${gaze}).`,
      `- 1.5-3.5s: Execute primary reveal (${scene.actionDescription}) highlighting ${focus} with ${micro2} and locked garment fit.`,
      `- 3.5-5.5s: Follow-through transition revealing secondary silhouette/back drape while keeping hemline 100% locked.`,
      `- 5.5-6.0s: Natural momentum settle into ${settleSmile} for cut.`,
    ].join("\n");
  }

  if (isLipSync) {
    return [
      `- 0-2s: Start cleanly from Frame 1 chest-up medium close-up; speak opening Vietnamese words naturally with subtle head tilt and ${micro1}.`,
      `- 2-4s: Continue conversational Hanoi pacing (~3 words/sec); one hand gestures lightly toward ${focus} (${micro2}) while the other hand rests naturally.`,
      `- 4-6s: Deliver key phrase with natural expression (${gaze}) and organic eye blinking.`,
      `- 6-8s: Finish final Vietnamese words cleanly by 7.2s; 7.2-8.0s relax lips into a warm closed-lip smile holding eye contact.`,
    ].join("\n");
  }

  return [
    `- 0-2s: Start cleanly from Frame 1 (${scene.shotType}) with weight transfer onto supporting leg (${micro1}) and natural gaze (${gaze}).`,
    `- 2-4.5s: Execute primary fashion action (${scene.actionDescription}) showcasing ${focus} with ${micro2} and locked hemline/silhouette.`,
    `- 4.5-6.5s: Motivated detail reveal with natural fabric/hair inertia and gaze shift.`,
    `- 6.5-8s: Poised recovery into balanced stance with ${settleSmile} for clean cut.`,
  ].join("\n");
}

/**
 * Deterministic 0-token Veo 3 Production Prompt Assembler.
 * Used by both Step 04 "Copy Prompt Pro" (Google Flow) and Step 04 Auto Veo 3 API
 * so EVERY scene — including existing briefs — carries full Product Lock, Hemline/Length Anti-Drift Lock,
 * Paired Styling Lock, KOC/Environment Lock, and an explicit Second-by-Second Action & Micro-Action Timeline.
 */
export function buildFullVeoScenePrompt(params: BuildVeoScenePromptParams): string {
  const { scene } = params;
  const lookbookConfig = params.productAnalysis?.lookbookConfig ?? null;
  const isLookbookScene = Boolean(lookbookConfig?.isLookbook);
  const isOutdoorCustom =
    isLookbookScene && lookbookConfig?.backgroundType === "outdoor_custom";
  const isDynamicOutdoorAngle =
    isOutdoorCustom && lookbookConfig?.outdoorCameraMode === "dynamic_travel_angle";
  const effectiveDeliveryMode: DeliveryMode =
    params.deliveryMode || (isLookbookScene ? "visual_music_only" : "voiceover_broll");
  const clipSec = resolveEffectiveClipSec({
    scene,
    deliveryMode: effectiveDeliveryMode,
    templateId: lookbookConfig?.templateId ?? null,
  });
  const isLipSync =
    effectiveDeliveryMode === "veo_talking_head" &&
    scene.speakingMode === "veo_lip_sync";
  const isClosedLipMode = !isLipSync && effectiveDeliveryMode !== "visual_music_only";
  const effectiveAsmr: AsmrPreset =
    scene.asmrPreset || params.briefAsmrPreset || "none";
  const isRef40Look =
    isLookbookScene &&
    lookbookConfig?.templateId === "doorway_walk_editorial" &&
    scene.sceneRole !== "intro_bundle";
  const effectiveInputMode: VeoInputMode =
    params.inputMode ?? (isRef40Look ? "ingredients" : "first_frame");
  const effectiveEnvironment = resolveHumanRealismEnvironment({
    isOutdoorCustom,
    backgroundType: lookbookConfig?.backgroundType ?? null,
    outdoorCameraMode: lookbookConfig?.outdoorCameraMode ?? null,
    hasLockedBackground: Boolean(params.backgroundImageUrl || isLookbookScene),
  });
  const sanitizeOpts = {
    allowHandheld: effectiveEnvironment === "outdoor_dynamic",
    allowOutdoorWind: isOutdoorCustom,
    closedLipOnly: isClosedLipMode,
  };
  const isUserEdited = scene.promptSource === "user_edited";

  const heightCm = params.kocHeightCm || 167;
  const weightKg = params.kocWeightKg || 48;
  const rawAvailableMakeups = (
    params.makeupPresets?.length ? params.makeupPresets : DEFAULT_MAKEUP_PRESETS
  ).filter((m) => m.id !== KOC_NAIL_DEFAULT_MARKER_ID);
  const availableMakeups = rawAvailableMakeups.some((m) => m.id === "bare_face")
    ? rawAvailableMakeups
    : [DEFAULT_MAKEUP_PRESETS[0], ...rawAvailableMakeups];
  const resolvedMakeupId = scene.makeupPresetId || params.makeupPresetId;
  const resolvedHairId = scene.hairPresetId || params.hairPresetId;
  const resolvedNailId =
    scene.nailPresetId ||
    params.nailPresetId ||
    params.productAnalysis?.lookbookConfig?.nailPresetId ||
    "natural_clean";
  const activeMakeup =
    availableMakeups.find((m) => m.id === resolvedMakeupId) ??
    availableMakeups.find((m) => m.id === "daily_clean") ??
    availableMakeups[0];
  const activeHair =
    KOC_HAIR_PRESETS.find((h) => h.id === resolvedHairId) ??
    KOC_HAIR_PRESETS[0];
  const nailDirective = resolveNailPresetDirective(resolvedNailId);

  const scenarioMeta = getScenarioMeta(params.scenario);
  const environmentLock = isDynamicOutdoorAngle
    ? `KEEP the SAME outdoor location, sky color, scenery, and natural ambient daylight from Frame 1 ("${params.backgroundLabel || "Outdoor / Custom location"}") with real-time handheld smartphone movement (${scene.cameraMovement || "natural pan/step-in"}) — ZERO location jump, lighting flicker, or indoor room replacement.`
    : isOutdoorCustom
      ? `LOCK 100% of the exact outdoor/custom environment from Frame 1 ("${params.backgroundLabel || "Outdoor / Custom location"}") — stationary locked tripod (ZERO handheld shake), identical scenery, ground surface, natural daylight, and unified gentle outdoor breeze. ZERO indoor room replacement.`
      : params.backgroundImageUrl
        ? `LOCK 100% of the exact room/location from Frame 1 ("${params.backgroundLabel || "Locked background"}") — stationary locked tripod (ZERO handheld shake, ZERO outdoor wind), identical walls, walnut flooring, furniture, and directional daylight.`
        : `LOCK 100% of the exact environment and lighting from Frame 1 (${scenarioMeta.englishEnvironmentLock}). ZERO background shift, handheld shake (when static), or lighting flicker.`;

  // For Lookbook scenes, isolate strictly to the assigned Look's outfit item (never leak other Looks)
  const validStyling = (params.stylingItems ?? [])
    .filter((s) => s.name?.trim() || s.englishVisualLock?.trim())
    .filter((s) => {
      if (!isLookbookScene) return true;
      if (scene.sceneRole === "intro_bundle") return false;
      if (typeof scene.assignedWardrobeItemId === "number") {
        return s.wardrobeItemId === scene.assignedWardrobeItemId;
      }
      return true;
    });

  const activeLookItem =
    isLookbookScene && typeof scene.assignedWardrobeItemId === "number"
      ? validStyling[0] ?? null
      : null;

  const effectiveActingMode: ActingMode =
    scene.actingMode ||
    params.actingMode ||
    lookbookConfig?.actingMode ||
    (isLookbookScene ? "template_clone" : "expressive_anti_ai");

  const rawPrompt = (scene.veoVideoPrompt || "").trim();

  // R04: Unpack already-compiled prompts instead of returning early so changing
  // inputMode (Ingredients <-> First Frame), deliveryMode, clipSec, or presets
  // always recompiles from the current snapshot while keeping identical configs
  // byte-for-byte stable and preserving user_edited content.
  const compiledMeta = extractCompiledVeoPromptMeta(rawPrompt);
  const unpackedRaw = compiledMeta.isCompiled
    ? compiledMeta.section5Body
    : rawPrompt;

  // Dual-path handling for Template 2 (doorway_walk_editorial / ref-40) Look scenes:
  // - Ingredients mode (Google Flow / Extension): ALWAYS recompile system framing/duration/preset/audio
  //   with Ingredient 1 (outfit) -> Ingredient 2 (face) order, while preserving 100% of untruncated
  //   user manual instructions (no early return, no 260-char slice).
  // - First-frame mode (API single-image): continue through standard Frame-1 assembly without Ingredient 1/2
  //   or doorway teleport, preserving 100% of untruncated manual content.
  if (isRef40Look && effectiveInputMode === "ingredients") {
    let customUserDirection: string | null = null;
    if (isUserEdited && unpackedRaw) {
      const markerIdx = unpackedRaw.indexOf(REF40_USER_MANUAL_MARKER);
      if (markerIdx !== -1) {
        customUserDirection = unpackedRaw
          .slice(markerIdx + REF40_USER_MANUAL_MARKER.length)
          .trim();
      } else if (/Ingredient\s*[12]/i.test(unpackedRaw)) {
        customUserDirection = extractManualContentFromRef40Ingredients(unpackedRaw);
      } else {
        customUserDirection = unpackedRaw.trim();
      }
      if (!customUserDirection) customUserDirection = null;
    }

    return buildRef40IngredientsVeoPrompt({
      outfitSummary: activeLookItem?.englishVisualLock || activeLookItem?.name || scene.title,
      kocHeightCm: heightCm,
      kocWeightKg: weightKg,
      hairDirective: activeHair?.englishDirective,
      makeupDirective: activeMakeup?.englishDirective,
      roomLabel: params.backgroundLabel,
      backgroundType: lookbookConfig?.backgroundType,
      outdoorCameraMode: lookbookConfig?.outdoorCameraMode,
      cameraAngleDirective: scene.cameraMovement,
      clipSec,
      closedLipOnly: isClosedLipMode,
      customUserDirection,
    });
  }

  const hasIngredientsOrTeleportInRaw =
    isRef40Look &&
    effectiveInputMode === "first_frame" &&
    (/Ingredient\s*[12]/i.test(unpackedRaw) ||
      /\b0(?:\.0)?\s*[-–]\s*1\.[25]s:[^\n]*steps?\s+(?:smoothly\s+)?(?:out\s+from|into\s+frame)/i.test(
        unpackedRaw
      ));

  const currentAudioMode: "lip_sync" | "closed_lip" | "silent" = isLipSync
    ? "lip_sync"
    : isClosedLipMode
      ? "closed_lip"
      : "silent";
  const shouldResynthesizeCompiledTimeline =
    compiledMeta.isCompiled &&
    !isUserEdited &&
    ((compiledMeta.compiledClipSec !== null &&
      compiledMeta.compiledClipSec !== clipSec) ||
      (compiledMeta.compiledAudioMode !== null &&
        compiledMeta.compiledAudioMode !== currentAudioMode) ||
      timelineExceedsClipDuration(unpackedRaw, clipSec));

  const effectiveSourceForTimeline = shouldResynthesizeCompiledTimeline
    ? ""
    : unpackedRaw;

  const customNoteFromUserIngredients =
    isUserEdited && hasIngredientsOrTeleportInRaw
      ? (() => {
          const extracted = extractManualContentFromRef40Ingredients(unpackedRaw);
          if (!extracted) return null;
          // Strip only system Ingredient 1/2 references if any remained, preserving 100% of user text
          return extracted
            .replace(/\bfrom\s+Ingredient\s*[12]\b/gi, "from Frame 1")
            .replace(/\bIngredient\s*[12]\b/gi, "Frame 1")
            .trim();
        })()
      : null;

  const cleanRawForTimeline = hasIngredientsOrTeleportInRaw
    ? ""
    : isUserEdited
      ? effectiveSourceForTimeline
      : sanitizeRealismCliches(effectiveSourceForTimeline, sanitizeOpts);

  const hasTimeline = hasExplicitSecondBySecondTimeline(cleanRawForTimeline);
  const uncoveredMicroActions = (scene.microActions ?? [])
    .map((m) => m.trim())
    .filter((m) => m && !isPhraseAlreadyCovered(cleanRawForTimeline, m));
  const startFrameSmiling =
    (TIMELINE_SMILE_RE.test(scene.imagePrompt || "") &&
      !/\b(?:no\s+smile|neutral|deadpan|relaxed\s+lips)\b/i.test(scene.imagePrompt || "")) ||
    /0(?:\.0)?\s*[-–]\s*1\.\d+s\s*:[^\n]*(?:smil|grin)/i.test(cleanRawForTimeline);

  const syncedSceneExpression = syncSceneExpressionForVeo({
    rawExpression: scene.expressionAndGaze,
    clipSec,
    isLipSync,
    isClosedLipMode,
    startFrameSmiling,
  });

  const normalizedRawTimeline = hasTimeline
    ? normalizeTimelineSmileArc(cleanRawForTimeline, {
        clipSec,
        isLipSync,
        isClosedLipMode,
        isUserEdited,
        startFrameSmiling,
      })
    : cleanRawForTimeline;

  const needsGazeLine =
    Boolean(scene.expressionAndGaze?.trim()) &&
    !isPhraseAlreadyCovered(cleanRawForTimeline, scene.expressionAndGaze!) &&
    !TIMELINE_SMILE_RE.test(normalizedRawTimeline);

  const synthesizedTimeline = !hasTimeline
    ? normalizeTimelineSmileArc(
        synthesizeSecondBySecondTimeline({
          scene,
          clipSec,
          isLipSync,
          isClosedLipMode,
          category: params.productCategory,
          isOutdoorCustom,
        }),
        {
          clipSec,
          isLipSync,
          isClosedLipMode,
          isUserEdited: false,
          startFrameSmiling,
        }
      )
    : "";

  const timelineSection = hasIngredientsOrTeleportInRaw
    ? [
        `=== 5. SECOND-BY-SECOND ACTION & MICRO-ACTION TIMELINE (${clipSec}s) ===`,
        buildRef40FirstFrameTimeline({ scene, isOutdoorCustom, clipSec }),
        customNoteFromUserIngredients
          ? `- ${REF40_USER_MANUAL_MARKER} ${customNoteFromUserIngredients}`
          : null,
      ]
        .filter(Boolean)
        .join("\n")
    : hasTimeline
      ? [
          `=== 5. SECOND-BY-SECOND ACTION & MICRO-ACTION TIMELINE (${clipSec}s) ===`,
          normalizedRawTimeline,
          uncoveredMicroActions.length > 0
            ? `- Supporting Micro-Actions: ${uncoveredMicroActions.join("; ")}`
            : null,
          needsGazeLine
            ? `- Gaze & Expression Cue: ${sanitizeRealismCliches(scene.expressionAndGaze!.trim(), sanitizeOpts)}`
            : null,
        ]
          .filter(Boolean)
          .join("\n")
      : [
          `=== 5. SECOND-BY-SECOND ACTION & MICRO-ACTION TIMELINE (${clipSec}s) ===`,
          synthesizedTimeline,
          cleanRawForTimeline &&
          !isPhraseAlreadyCovered(cleanRawForTimeline, scene.actionDescription || "")
            ? `- Additional Motion Direction: ${cleanRawForTimeline}`
            : null,
        ]
          .filter(Boolean)
          .join("\n");

  const asmrText =
    effectiveAsmr !== "none" ? ASMR_FOLEY_PROMPTS[effectiveAsmr] : null;

  const audioSectionLines: string[] = [
    `=== 6. AUDIO, ${isLipSync ? "VIETNAMESE LIP-SYNC" : isClosedLipMode ? "CLOSED-LIP" : "SILENT PERFORMANCE"} & ANTI-AI QUALITY LOCK ===`,
  ];

  if (isLipSync) {
    if (!cleanRawForTimeline.includes("Northern Vietnamese (Hanoi)")) {
      audioSectionLines.push(`- Voice DNA: ${XU_VOICE_DNA_LOCK}`);
    }
    if (!cleanRawForTimeline.includes("Authentic Vietnamese lip-sync")) {
      audioSectionLines.push(`- Lip-Sync Articulation: ${VIETNAMESE_LIP_SYNC_DIRECTIVE}`);
    }
    if (scene.voice?.trim() && !cleanRawForTimeline.includes(scene.voice.trim())) {
      audioSectionLines.push(`- Dialogue (Vietnamese): "${scene.voice.trim()}"`);
    }
    audioSectionLines.push(
      asmrText
        ? `- Subtle ASMR Foley: ${asmrText} Keep ambient/fabric foley very low (10-15%) strictly underneath her voice.`
        : `- Room Acoustics: Clean intimate quiet apartment acoustics, zero studio reverb.`
    );
  } else if (isClosedLipMode) {
    audioSectionLines.push(
      `- STRICT CLOSED-LIP LOCK (0% SPEECH): Lips stay naturally closed and relaxed throughout the clip — strictly NO talking, NO mouth opening, NO open-tooth grin, NO singing, zero spoken dialogue.`
    );
    audioSectionLines.push(
      asmrText
        ? `- Natural ASMR Foley (40-60%): ${asmrText}`
        : `- Ambient Audio: Quiet subtle natural room tone only, zero speech, zero artificial SFX.`
    );
  } else {
    audioSectionLines.push(
      `- SILENT PERFORMANCE LOCK (0% SPEECH, NATURAL EXPRESSION): Strictly NO talking, NO speaking, NO singing, zero spoken dialogue — allow Section 5's calm poise or brief motivated smile with natural release freely (zero frozen grin).`
    );
    audioSectionLines.push(
      asmrText
        ? `- Natural ASMR Foley (40-60%): ${asmrText}`
        : `- Ambient Audio: Quiet subtle natural room tone only, zero speech, zero artificial SFX.`
    );
  }

  const realismBlock = getHumanRealismDirective({
    stage: "video",
    category: params.productCategory,
    sceneRole: scene.sceneRole,
    inputMode: effectiveInputMode,
    deliveryMode: effectiveDeliveryMode,
    speakingMode: scene.speakingMode,
    framing: scene.shotType,
    environment: effectiveEnvironment,
    templateId: lookbookConfig?.templateId ?? null,
    actingMode: effectiveActingMode,
    clipSec,
    motionPlan: scene.motionPlan ?? null,
  });

  audioSectionLines.push(
    `- STRICT AUDIO RULE: 0% background music (BGM) — post-production adds music separately.`,
    effectiveEnvironment === "outdoor_dynamic"
      ? `- REAL-TIME HANDHELD LOOK: Real-time 1.0x everyday walking/moving pace (NO slow-motion), raw handheld 30fps smartphone look, unified outdoor wind on hair/fabric, realistic skin pores/micro-texture matching Frame 1, grounded contact shadows, ZERO garment/hemline drift, ZERO text/watermarks.`
      : effectiveEnvironment === "outdoor_locked"
        ? `- REAL-TIME LOCKED OUTDOOR LOOK: Real-time 1.0x everyday pace (NO slow-motion), stationary locked tripod (ZERO handheld camera shake), natural outdoor daylight & subtle ambient breeze, realistic skin micro-texture matching Frame 1, grounded contact shadows, ZERO garment/hemline drift, ZERO text/watermarks.`
        : `- REAL-TIME LOCKED INDOOR LOOK: Real-time 1.0x everyday pace (NO slow-motion), stationary locked framing (ZERO handheld shake when tripod-locked, ZERO outdoor wind), realistic skin micro-texture matching Frame 1, grounded floor contact shadows, ZERO garment/hemline drift, ZERO text/watermarks.`,
    realismBlock
  );

  return [
    `VERTICAL 9:16 IMAGE-TO-VIDEO PRODUCTION PROMPT (${clipSec}s CLIP · SCENE ${scene.sceneNumber}: ${scene.title})`,
    `Animate seamlessly FROM the exact attached Frame 1 keyframe image. Preserve 100% visual continuity of the person, hero garment, hemline/silhouette, paired styling items, and room environment across every frame.`,
    ``,
    `=== 1. STRICT HERO PRODUCT & HEMLINE/SILHOUETTE LOCK (100% FIDELITY — ZERO DRIFT) ===`,
    `- Hero Product: ${activeLookItem ? activeLookItem.name : params.productName}${!isLookbookScene && params.selectedColor ? ` (EXACT Colorway: ${params.selectedColor})` : ""}`,
    `- Exact Visual Spec: ${
      scene.sceneRole === "intro_bundle"
        ? "Cozy home pajama set (soft pastel cotton/modal pajama top + matching comfy pajama shorts, bare face) while showcasing the Lookbook outfits cleanly — ZERO outfit morphing."
        : activeLookItem?.englishVisualLock ||
          params.productAnalysis?.englishProductLockPrompt ||
          params.productName
    }`,
    !isLookbookScene && (params.productAnalysis?.exactDimensions || params.productAnalysis?.silhouetteAndFit)
      ? `- True Dimensions & Fit: ${[params.productAnalysis?.exactDimensions, params.productAnalysis?.silhouetteAndFit].filter(Boolean).join(" | ")}`
      : null,
    !isLookbookScene && params.productAnalysis?.patternAndDesignLock?.length
      ? `- Immutable Details (Preserve 100%): ${params.productAnalysis.patternAndDesignLock.join("; ")}.`
      : null,
    buildCategoryAntiDriftLock(params.productCategory, clipSec),
    scene.productFocus?.length
      ? `- Scene Highlighted Focus: ${scene.productFocus.join(", ")}`
      : null,
    ``,
    validStyling.length > 0 && !activeLookItem
      ? [
          `=== 2. PAIRED STYLING & ACCESSORIES LOCK (100% CONTINUITY — ZERO SUBSTITUTION) ===`,
          ...validStyling.map(
            (s, idx) =>
              `${idx + 1}. [${s.slot.toUpperCase()}] ${s.name}: ${s.englishVisualLock || s.name}`
          ),
          `- STRICT RULE: Keep every paired bag, shoe, inner top, bottom, and accessory 100% identical to Frame 1 (ZERO color swap, ZERO disappearing items, ZERO invented items).`,
        ].join("\n")
      : null,
    validStyling.length > 0 && !activeLookItem ? `` : null,
    `=== 3. KOC IDENTITY, BODY PROPORTIONS, MAKEUP, HAIR & NAILS LOCK ===`,
    `- Subject: The exact 21-year-old Vietnamese woman from Frame 1 (${heightCm}cm / ${weightKg}kg, slender natural proportions, 100% identical face and body).`,
    `- ${buildKocBodyProportionLockDirective({ heightCm, weightKg, context: "video" })}`,
    params.characterDna?.trim() ? `- Character DNA: ${params.characterDna.trim()}` : null,
    `- Makeup (${activeMakeup?.name || "Natural"}): ${softenGlassSkinDirective(activeMakeup?.englishDirective) || "Minimal fresh natural makeup"}`,
    `- Hairstyle (${activeHair?.name || "Straight"}): ${activeHair?.englishDirective || "Long straight jet-black hair with wispy see-through bangs"}`,
    `- Nails: ${nailDirective}`,
    ``,
    getActingModeVeoDirective(
      scene.sceneRole === "intro_bundle" ||
        (lookbookConfig?.templateId === "doorway_walk_editorial" &&
          effectiveInputMode === "first_frame")
        ? "expressive_anti_ai"
        : effectiveActingMode,
      scene.sceneRole === "intro_bundle" ||
        (lookbookConfig?.templateId === "doorway_walk_editorial" &&
          effectiveInputMode === "first_frame")
        ? null
        : (lookbookConfig?.templateId ?? null),
      scene.sceneRole === "intro_bundle" ||
        (lookbookConfig?.templateId === "doorway_walk_editorial" &&
          effectiveInputMode === "first_frame") ||
        (isLookbookScene && effectiveActingMode === "expressive_anti_ai")
        ? { compactForScene: true, sceneExpression: syncedSceneExpression }
        : undefined
    ),
    ``,
    `=== 4. ENVIRONMENT, LIGHTING & CAMERA LOCK ===`,
    `- Environment: ${environmentLock}`,
    `- Shot Type / Framing: ${scene.shotType}`,
    `- Camera Movement: ${scene.cameraMovement}`,
    params.aestheticStyle ? `- Visual Aesthetic: ${params.aestheticStyle}` : null,
    scene.beatSyncCue ? `- Rhythm / Beat Cue (motion only, 0% BGM): ${scene.beatSyncCue}` : null,
    ``,
    timelineSection,
    ``,
    audioSectionLines.join("\n"),
  ]
    .filter((line) => line !== null)
    .join("\n");
}

