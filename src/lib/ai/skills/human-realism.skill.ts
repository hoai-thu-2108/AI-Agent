import type {
  ActingMode,
  DeliveryMode,
  LookbookBackgroundType,
  LookbookOutdoorCameraMode,
  LookbookTemplateId,
  MotionPlanPhase,
  MotionPlanStartEvidence,
  MotionPlanV4,
  ProductCategory,
  SceneRole,
  SceneSpeakingMode,
  VeoInputMode,
  VideoBriefScene,
} from "@/types/agent";

export type HumanRealismStage =
  | "storyboard"
  | "image"
  | "video"
  | "repair"
  | "recompile";

export type HumanRealismEnvironment =
  | "indoor_locked"
  | "outdoor_locked"
  | "outdoor_dynamic"
  | "review_general";

export interface HumanRealismContext {
  stage: HumanRealismStage;
  category: ProductCategory;
  sceneRole?: SceneRole | null;
  inputMode?: VeoInputMode;
  deliveryMode?: DeliveryMode | null;
  speakingMode?: SceneSpeakingMode | null;
  framing?: string | null;
  environment?: HumanRealismEnvironment;
  templateId?: LookbookTemplateId | null;
  actingMode?: ActingMode | null;
  clipSec?: 4 | 6 | 8;
  motionPlan?: MotionPlanV4 | null;
}

const VALID_START_EVIDENCE = new Set<MotionPlanStartEvidence>([
  "planned",
  "image_qa",
  "user_confirmed",
  "unknown",
]);

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Single Source of Truth for resolving a scene's effective Veo clip duration (4 | 6 | 8).
 * Preserves 6s for ref-40 without rounding up to 8s.
 */
export function resolveEffectiveClipSec(params: {
  scene: Pick<
    VideoBriefScene,
    "speakingMode" | "sceneRole" | "recommendedClipSec" | "durationSec"
  >;
  deliveryMode?: DeliveryMode | null;
  templateId?: LookbookTemplateId | null;
}): 4 | 6 | 8 {
  const { scene, deliveryMode, templateId } = params;
  if (
    deliveryMode === "veo_talking_head" &&
    scene.speakingMode === "veo_lip_sync"
  ) {
    return 8;
  }
  if (scene.sceneRole === "intro_bundle") {
    return 4;
  }
  if (
    scene.recommendedClipSec === 4 ||
    scene.recommendedClipSec === 6 ||
    scene.recommendedClipSec === 8
  ) {
    return scene.recommendedClipSec;
  }
  if (templateId === "doorway_walk_editorial") {
    return 6;
  }
  const dur = Number(scene.durationSec);
  if (Number.isFinite(dur) && dur > 0) {
    if (dur <= 4.5) return 4;
    if (dur <= 6.5) return 6;
    return 8;
  }
  return 8;
}

export function resolveHumanRealismEnvironment(params: {
  isOutdoorCustom?: boolean;
  backgroundType?: LookbookBackgroundType | null;
  outdoorCameraMode?: LookbookOutdoorCameraMode | null;
  hasLockedBackground?: boolean;
}): HumanRealismEnvironment {
  const isOutdoor =
    params.isOutdoorCustom || params.backgroundType === "outdoor_custom";
  if (isOutdoor) {
    return params.outdoorCameraMode === "dynamic_travel_angle"
      ? "outdoor_dynamic"
      : "outdoor_locked";
  }
  if (params.hasLockedBackground || params.backgroundType === "indoor_home") {
    return "indoor_locked";
  }
  return "review_general";
}

export interface NormalizeMotionPlanFallback {
  intent?: string;
  primaryAction?: string;
  startingPose?: string;
  gazeTarget?: string;
  expressionTrigger?: string;
  expressionRelease?: string;
  weightTransfer?: string;
  secondaryMotion?: string[];
  settleState?: string;
  cameraBehavior?: string;
  templateId?: LookbookTemplateId | null;
  sceneRole?: SceneRole | null;
  phases?: Array<Partial<MotionPlanPhase>>;
}

export type RawMotionPlanInput = Partial<Omit<MotionPlanV4, "phases">> & {
  phases?: Array<Partial<MotionPlanPhase>> | null;
};

/**
 * Deterministic TypeScript normalizer for MotionPlanV4.
 * Accepts partial/unvalidated LLM output, clamps phases into [0, clipSec],
 * eliminates overlaps, and preserves ref-40's 0.5s exit momentum buffer (5.5-6.0s).
 */
export function normalizeMotionPlanV4(
  raw: RawMotionPlanInput | null | undefined,
  clipSec: 4 | 6 | 8,
  fallback?: NormalizeMotionPlanFallback
): MotionPlanV4 {
  const cleanStr = (v: unknown): string =>
    typeof v === "string" ? v.trim() : "";

  const intent =
    cleanStr(raw?.intent) ||
    cleanStr(fallback?.intent) ||
    "Showcase garment fit, silhouette, and natural everyday wearability";

  const primaryAction =
    cleanStr(raw?.primaryAction) ||
    cleanStr(fallback?.primaryAction) ||
    "Shift weight naturally and reveal garment silhouette";

  const startingPose =
    cleanStr(raw?.startingPose) ||
    cleanStr(fallback?.startingPose) ||
    "Grounded contrapposto stance in center frame with relaxed shoulders";

  const startEvidence: MotionPlanStartEvidence =
    raw?.startEvidence && VALID_START_EVIDENCE.has(raw.startEvidence)
      ? raw.startEvidence
      : "planned";

  const settleState =
    cleanStr(raw?.settleState) ||
    cleanStr(fallback?.settleState) ||
    "Relaxed balanced stance with soft natural expression for a clean cut";

  const gazeTarget =
    cleanStr(raw?.gazeTarget) || cleanStr(fallback?.gazeTarget) || undefined;
  const expressionTrigger =
    cleanStr(raw?.expressionTrigger) ||
    cleanStr(fallback?.expressionTrigger) ||
    undefined;
  const expressionRelease =
    cleanStr(raw?.expressionRelease) ||
    cleanStr(fallback?.expressionRelease) ||
    undefined;
  const weightTransfer =
    cleanStr(raw?.weightTransfer) ||
    cleanStr(fallback?.weightTransfer) ||
    undefined;
  const cameraBehavior =
    cleanStr(raw?.cameraBehavior) ||
    cleanStr(fallback?.cameraBehavior) ||
    undefined;

  const secondaryRaw = Array.isArray(raw?.secondaryMotion)
    ? raw!.secondaryMotion
    : Array.isArray(fallback?.secondaryMotion)
      ? fallback!.secondaryMotion
      : [];
  const secondaryMotion = secondaryRaw
    .map((x) => (typeof x === "string" ? x.trim() : ""))
    .filter(Boolean)
    .slice(0, 3);

  // Normalize phases strictly inside [0, clipSec] with zero overlaps
  const candidatePhases = Array.isArray(raw?.phases) && raw!.phases.length > 0
    ? raw!.phases
    : Array.isArray(fallback?.phases)
      ? fallback!.phases
      : [];

  const sanitized: MotionPlanPhase[] = [];
  for (const p of candidatePhases) {
    if (!p || typeof p !== "object") continue;
    const rawStart = Number(p.startSec);
    const rawEnd = Number(p.endSec);
    const action = cleanStr(p.action);
    if (!Number.isFinite(rawStart) || !Number.isFinite(rawEnd) || !action) {
      continue;
    }
    const startSec = round2(Math.max(0, Math.min(clipSec, rawStart)));
    const endSec = round2(Math.max(0, Math.min(clipSec, rawEnd)));
    if (endSec <= startSec) continue;
    sanitized.push({ startSec, endSec, action });
  }

  sanitized.sort((a, b) => a.startSec - b.startSec || a.endSec - b.endSec);

  const nonOverlapping: MotionPlanPhase[] = [];
  let cursor = 0;
  for (const p of sanitized) {
    const startSec = round2(Math.max(cursor, p.startSec));
    const endSec = round2(p.endSec);
    if (endSec - startSec < 0.2) continue;
    nonOverlapping.push({ startSec, endSec, action: p.action });
    cursor = endSec;
  }

  let phases: MotionPlanPhase[];
  if (nonOverlapping.length > 0) {
    // Ensure contiguous opening from 0 if slightly offset
    if (nonOverlapping[0].startSec > 0 && nonOverlapping[0].startSec <= 0.4) {
      nonOverlapping[0].startSec = 0;
    }
    const last = nonOverlapping[nonOverlapping.length - 1];
    if (last.endSec < clipSec) {
      const gap = round2(clipSec - last.endSec);
      const isRef40ExitBuffer =
        fallback?.templateId === "doorway_walk_editorial" &&
        fallback?.sceneRole !== "intro_bundle" &&
        clipSec === 6 &&
        last.endSec >= 5.2;
      if (isRef40ExitBuffer || gap >= 0.4) {
        nonOverlapping.push({
          startSec: last.endSec,
          endSec: clipSec,
          action: isRef40ExitBuffer
            ? "Natural exit momentum clearing frame calmly without inventing a new pose"
            : settleState,
        });
      } else {
        last.endSec = clipSec;
      }
    }
    phases = nonOverlapping;
  } else {
    // Synthesize clean default phases from clipSec
    if (clipSec === 4) {
      phases = [
        {
          startSec: 0,
          endSec: 1.7,
          action: `${startingPose}; ${gazeTarget ? `gaze toward ${gazeTarget}` : "natural eye contact"}`,
        },
        {
          startSec: 1.7,
          endSec: 3.5,
          action: primaryAction,
        },
        {
          startSec: 3.5,
          endSec: 4,
          action: settleState,
        },
      ];
    } else if (clipSec === 6) {
      phases = [
        { startSec: 0, endSec: 1.5, action: startingPose },
        { startSec: 1.5, endSec: 3.5, action: primaryAction },
        { startSec: 3.5, endSec: 5.5, action: settleState },
        {
          startSec: 5.5,
          endSec: 6,
          action:
            fallback?.templateId === "doorway_walk_editorial"
              ? "Natural exit momentum clearing frame calmly"
              : "Hold clean settled posture for edit cut",
        },
      ];
    } else {
      phases = [
        { startSec: 0, endSec: 2.6, action: startingPose },
        { startSec: 2.6, endSec: 5.4, action: primaryAction },
        { startSec: 5.4, endSec: 8, action: settleState },
      ];
    }
  }

  return {
    version: 4,
    intent,
    primaryAction,
    startingPose,
    startEvidence,
    ...(gazeTarget ? { gazeTarget } : {}),
    ...(expressionTrigger ? { expressionTrigger } : {}),
    ...(expressionRelease ? { expressionRelease } : {}),
    ...(weightTransfer ? { weightTransfer } : {}),
    ...(secondaryMotion.length > 0 ? { secondaryMotion } : {}),
    settleState,
    ...(cameraBehavior ? { cameraBehavior } : {}),
    phases,
  };
}

/**
 * Selective, stage-aware Human Realism V4 rules (0 tokens, pure client/server function).
 * Injects ONLY rules relevant to the active stage, category, environment, mode, and inputMode.
 */
export function getHumanRealismDirective(ctx: HumanRealismContext): string {
  const clipSec = ctx.clipSec ?? 8;
  const maxSecondary = clipSec <= 6 ? 1 : 2;
  const env = ctx.environment ?? "review_general";
  const inputMode: VeoInputMode = ctx.inputMode ?? "first_frame";

  const categoryPhysics =
    ctx.category === "footwear"
      ? "Footwear physics: specify weight-bearing foot vs lifted/tilted foot matching heel height and sole type; in close-ups describe only visible feet/ankles and ground contact."
      : ctx.category === "dress"
        ? "Dress physics: transfer weight onto supporting leg before stepping or turning, let hips/torso follow, keep exact hemline length locked while letting skirt fabric settle via gravity."
        : "Garment physics: shift weight onto supporting leg before moving, keep shoulders relaxed, show hands approaching -> touching fabric -> releasing naturally.";

  const mouthRule =
    ctx.deliveryMode === "veo_talking_head" && ctx.speakingMode === "veo_lip_sync"
      ? "Mouth & Speech: chest-up framing, 18-24 pure Vietnamese words (max 26), natural Hanoi articulation with zero facial cues blocking speech."
      : ctx.deliveryMode === "visual_music_only"
        ? "Mouth & Expression: 0% speech/singing/fake lip-sync; allow calm poise, observing gaze, or a brief motivated smile that softens naturally (never frozen open grin)."
        : "Mouth & Expression: lips stay naturally closed and relaxed throughout (0% speech, no open-tooth grin or mouth opening).";

  const envRule =
    env === "indoor_locked"
      ? "Environment & Camera: static locked tripod indoors (zero handheld shake, zero outdoor wind), consistent interior daylight and grounded floor shadows."
      : env === "outdoor_locked"
        ? "Environment & Camera: static locked tripod outdoors (zero handheld shake), consistent outdoor daylight, contact shadows, and subtle unified ambient breeze."
        : env === "outdoor_dynamic"
          ? "Environment & Camera: single purposeful real-time handheld move supporting the action (avoid simultaneous pan+zoom+orbit), unified outdoor wind direction and daylight."
          : "Environment & Camera: match active scene framing and consistent directional lighting with grounded contact shadows.";

  const inputRule =
    inputMode === "ingredients"
      ? "InputMode (Ingredients): reference Ingredient 1 (outfit) and Ingredient 2 (KOC face) directly with expected opening state; avoid 'Frame 1' boilerplate."
      : "InputMode (First Frame): continue physically from Frame 1's actual pose, foot placement, and held props (never teleport from off-screen at 0.0s).";

  if (ctx.stage === "image") {
    return [
      `HUMAN REALISM V4 (MOTION-READY KEYFRAME):`,
      `- ${categoryPhysics}`,
      `- Pose Readiness: clear weight-bearing leg, grounded contact shadows, hands interacting only with real visible props, and natural framing margin for the planned opening movement.`,
      `- Face & Skin: preserve Xu's exact facial proportions and authentic fair-rosy skin tone with natural micro-texture (zero plastic smoothing, zero added blemishes/freckles).`,
    ].join("\n");
  }

  if (ctx.stage === "video") {
    return [
      `HUMAN REALISM V4 (${clipSec}s PHYSICS & BUDGET):`,
      `- Budget: 1 primary action + <=${maxSecondary} voluntary secondary action (hair/fabric inertia is passive).`,
      `- ${categoryPhysics}`,
      `- Gaze: target -> motivated reaction -> natural release; ZERO robotic muscle micro-scripting.`,
    ].join("\n");
  }

  // storyboard / repair / recompile
  return [
    `[HUMAN REALISM V4 RULES — ${ctx.stage.toUpperCase()}]`,
    `- Give each scene 1 clear intent and populate \`motionPlan\` (startingPose, primaryAction, weightTransfer, gazeTarget, expressionTrigger/Release, settleState, phases within ${clipSec}s).`,
    `- Action budget per ${clipSec}s clip: 1 primary action + max ${maxSecondary} voluntary secondary action (passive hair/fabric sway doesn't count). No impossible dual-task on one hand (e.g., arm carrying bundle cannot tuck hair).`,
    `- ${categoryPhysics}`,
    `- Face & Gaze: allow resting/observing/non-smiling moments; vary gaze and settle naturally; NEVER script muscle anatomy ('lip corners lift first') or add props not in the scene.`,
    `- ${mouthRule}`,
    `- ${envRule}`,
  ].join("\n");
}

/**
 * Deterministic cleanup of proven self-contradictions & robotic clichés on final Veo prompts.
 * Respects user-edited prose when callers only pass system-generated sections.
 */
export function sanitizeRealismCliches(
  prompt: string,
  opts?: {
    allowHandheld?: boolean;
    allowOutdoorWind?: boolean;
    closedLipOnly?: boolean;
  }
): string {
  let out = (prompt || "").trim();
  if (!out) return out;

  // Strip robotic anatomical muscle scripting
  out = out
    .replace(
      /\blip\s+corners?\s+lift\s+first\b[^.,;\n]*/gi,
      "natural relaxed smile"
    )
    .replace(
      /\bfollowed\s+by\s+cheeks?\s+catching\b[^.,;\n]*/gi,
      ""
    );

  // If camera is locked, strip stray generic handheld shake phrases
  if (opts?.allowHandheld === false) {
    out = out
      .replace(
        /,?\s*subtle\s+natural\s+hand(?:held)?\s+micro[- ]?shake/gi,
        ""
      )
      .replace(
        /\bwith\s+subtle\s+real\s+handheld\s+camera\s+motion/gi,
        "on a steady locked tripod"
      )
      .replace(
        /\bcandid\s+handheld\s+iPhone\s+30fps\s+TikTok\s+footage/gi,
        "locked tripod 9:16 30fps smartphone footage"
      );
  }

  // If indoor, strip stray outdoor wind directives
  if (opts?.allowOutdoorWind === false) {
    out = out
      .replace(
        /,?\s*authentic\s+(?:outdoor\s+)?wind\s+blowing\s+hair\/?(?:skirt\/?)?(?:fabric|grass)?/gi,
        ""
      )
      .replace(/,?\s*authentic\s+outdoor\s+wind\s+moving[^.,;\n]*/gi, "");
  }

  // If strict closed-lip mode (voiceover_broll / silent_broll in talking head), soften open-smile / parted-lips cues
  if (opts?.closedLipOnly) {
    out = out
      .replace(/\bopen[- ]?tooth\s+smile\b/gi, "relaxed closed-lip smile")
      .replace(/\bparted[- ]?lips\b/gi, "relaxed closed lips")
      .replace(/\bwith\s+lips\s+slightly\s+parting\b/gi, "with relaxed closed lips");
  }

  return out.replace(/([^\n \t])[ \t]{2,}/g, "$1 ").replace(/\n{3,}/g, "\n\n").trim();
}

export interface SceneOpeningMotionContext {
  plannedStartingPose: string | null;
  plannedOpeningAction: string | null;
  sceneFraming: string | null;
  expectsVisibleFeet: boolean;
}

/**
 * Returns true when shot framing intentionally crops out lower legs / feet
 * (close-up, chest-up, bust, waist-up, medium close-up, hand/fabric detail).
 */
export function isUpperBodyOnlyFraming(framing?: string | null): boolean {
  const f = (framing || "").trim();
  if (!f) return false;
  if (/\b(?:full[- ]?body|toàn\s*thân|head[- ]?to[- ]?toe|footwear|shoes?\s*close[- ]?up|feet|chân|giày)\b/i.test(f)) {
    return false;
  }
  return /\b(?:chest[- ]?up|medium\s+close[- ]?up|close[- ]?up|bust|waist[- ]?up|upper[- ]?body|portrait\s+shoulders|cận\s*cảnh|nửa\s*người|từ\s*ngực|từ\s*eo|tay\s*&\s*vải|chất\s*vải)\b/i.test(
    f
  );
}

/**
 * R03: Extracts SEPARATE starting pose, 0s timeline opening action, and framing
 * so Image QA evaluates both pose fidelity AND physical start-frame continuity
 * (never conflating `startingPose` with the actual 0s opening timeline motion).
 */
export function extractSceneOpeningMotionContext(
  scene?: Pick<
    VideoBriefScene,
    "shotType" | "actionDescription" | "veoVideoPrompt" | "motionPlan" | "framingEnum"
  > | null
): SceneOpeningMotionContext {
  if (!scene) {
    return {
      plannedStartingPose: null,
      plannedOpeningAction: null,
      sceneFraming: null,
      expectsVisibleFeet: true,
    };
  }

  const plannedStartingPose = scene.motionPlan?.startingPose?.trim() || null;

  // 1) Look for an explicit 0s opening timeline line in veoVideoPrompt (e.g. "0-1.5s: ...", "0.0-2.0s: ...")
  let openingFromPrompt: string | null = null;
  const rawPrompt = (scene.veoVideoPrompt || "").trim();
  if (rawPrompt) {
    const timelineMatch = rawPrompt.match(
      /(?:^|\n)\s*[-•*]?\s*0(?:\.0)?\s*[-–]\s*\d+(?:\.\d+)?s\s*:\s*([^\n]+)/i
    );
    if (timelineMatch?.[1]?.trim()) {
      openingFromPrompt = timelineMatch[1].trim();
    } else if (/^[\s\S]*?\b(?:walks?|steps?)\s+(?:into\s+frame|in\s+from|from\s+(?:the\s+)?(?:left|right|off[- ]?screen|doorway))/i.test(rawPrompt)) {
      const sentence = rawPrompt
        .split(/(?<=[.!?])\s+|\n+/)
        .find((line) =>
          /\b(?:walks?|steps?)\s+(?:into\s+frame|in\s+from|from\s+(?:the\s+)?(?:left|right|off[- ]?screen|doorway))/i.test(
            line
          )
        );
      if (sentence?.trim()) {
        openingFromPrompt = sentence.trim().slice(0, 220);
      }
    }
  }

  // 2) First phase from motionPlan if available
  const firstPhaseAction =
    scene.motionPlan?.phases?.length && scene.motionPlan.phases[0]?.action?.trim()
      ? scene.motionPlan.phases[0].action.trim()
      : null;

  // 3) Fallback to scene.actionDescription
  const fallbackAction = scene.actionDescription?.trim() || null;

  // Combine distinct cues if prompt opening differs from firstPhaseAction so Vision QA never misses a contradiction
  let plannedOpeningAction: string | null = null;
  if (openingFromPrompt) {
    plannedOpeningAction = openingFromPrompt;
  } else if (firstPhaseAction && firstPhaseAction !== plannedStartingPose) {
    plannedOpeningAction = firstPhaseAction;
  } else if (fallbackAction) {
    plannedOpeningAction = fallbackAction;
  } else {
    plannedOpeningAction = firstPhaseAction;
  }

  const sceneFraming = scene.shotType?.trim() || null;
  const expectsVisibleFeet =
    scene.framingEnum === "full_body_centered" ||
    scene.framingEnum === "full_body_hallway" ||
    scene.framingEnum === "full_body_to_closeup"
      ? true
      : scene.framingEnum === "medium_closeup_intro" ||
          scene.framingEnum === "closeup_detail"
        ? false
        : !isUpperBodyOnlyFraming(sceneFraming);

  return {
    plannedStartingPose,
    plannedOpeningAction,
    sceneFraming,
    expectsVisibleFeet,
  };
}
