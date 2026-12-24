import type {
  DanceCampaignPlan,
  DanceLookPlan,
  DanceRenderClip,
  PlannedChoreographySlice,
} from "./choreography-planner";
import {
  resolveMotionAnchorAt,
  type ResolvedMotionAnchor,
} from "./motion-anchor-resolver";
import {
  DANCE_TREND_CHOREOGRAPHY_PRIORITY_RULE,
  buildEffectiveDanceOutfitLock,
} from "./skills/tiktok-dance-trends.skill";

// ============================================================================
// Phase 2C — Deterministic Choreography-Aware Video Prompt Compiler & Validator
// Compiles ONE dedicated Veo 3 Image-to-Video prompt per DanceRenderClip using
// DanceCampaignPlan + Shared MotionAnchors as the single source of truth.
// Zero hardcoded 4-beat / 6s / legacy bag-hand / fashion-pose directives.
// ============================================================================

export interface DanceClipPromptCompileInput {
  plan: DanceCampaignPlan;
  look: DanceLookPlan;
  clip: DanceRenderClip;
  kocName: string;
  /** Original outfit lock (bags/handheld props are stripped deterministically without mutating source) */
  outfitLock: string;
  backgroundLock: string;
  /** Optional real Step 3 photo observation from Gemini Vision (lighting, lamp state, exact outfit texture) */
  observedStartFrameNotes?: string | null;
  /** Optional pre-resolved start/end motion anchors (otherwise resolved automatically from cache) */
  startMotionAnchor?: ResolvedMotionAnchor | null;
  endMotionAnchor?: ResolvedMotionAnchor | null;
  /** Optional cache root directory for MotionAnchorResolver */
  motionCacheRootDir?: string;
}

export interface DancePromptValidationResult {
  ok: boolean;
  errors: readonly string[];
  warnings: readonly string[];
}

export interface CompiledDanceClipPrompt {
  clipId: string;
  lookId: string;
  outfitId: string;
  trendId: string;
  renderDurationSec: number;
  usedDurationSec: number;
  renderStartSec: number;
  renderEndSec: number;
  trimInSec: number;
  trimOutSec: number;
  paddingPolicy: string;
  /** Deterministic compiled prompt ready for Veo 3 or Gemini Vision visual-polishing pass */
  compiledPrompt: string;
  /** Compact structured payload for Gemini Vision (only current render window — never full trend!) */
  visionPolishSystemContext: string;
  validation: DancePromptValidationResult;
  approxInputTokens: number;
}

const FORBIDDEN_LEGACY_PATTERNS: ReadonlyArray<{ label: string; re: RegExp }> = [
  { label: "legacy HARD BAG-HAND LOCK", re: /HARD\s+BAG-HAND\s+LOCK/i },
  { label: "legacy single-hand bag clamp", re: /stays?\s+(?:strictly\s+)?(?:locked|anchored)\s+on\s+the\s+bag/i },
  { label: "fabricated hair sweep", re: /sweeps?\s+(?:her\s+)?hair\s+(?:smoothly\s+)?off\s+her\s+shoulder/i },
  { label: "unrelated chic fashion ending pose", re: /chic\s+fashion\s+stance/i },
  { label: "in-clip outfit morph/change", re: /(?:change|transform|morph|switch)\s+(?:her\s+)?outfit\s+mid-clip/i },
  { label: "slow-motion / speed ramp", re: /\b(?:slow[\s-]?motion|speed\s+ramp)\b/i },
];

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Converts any embedded global timestamps inside Stage 1 DanceSegment prose
 * (e.g. `(10.28-10.55s)` or `(7.05s)`) to local clip timestamps `t - renderStartSec`,
 * stripping out-of-window parenthetical timestamps so zero global timestamps leak.
 */
function localizeEmbeddedTimestamps(
  text: string,
  renderStartSec: number,
  renderDurationSec: number
): string {
  if (!text) return "";
  // Single-pass replacement so already-localized timestamps are NEVER re-processed!
  const out = text.replace(
    /(\()(\d+(?:\.\d+)?)\s*[-–]\s*(\d+(?:\.\d+)?)s(\))|(\bat\s+)?\b(\d+(?:\.\d+)?)\s*[-–]\s*(\d+(?:\.\d+)?)s\b|(\()(\d+(?:\.\d+)?)s(\))|\b(\d+\.\d{1,3})s\b/gi,
    (
      _m,
      pOpen1: string | undefined,
      r1a: string | undefined,
      r1b: string | undefined,
      pClose1: string | undefined,
      atPrefix: string | undefined,
      r2a: string | undefined,
      r2b: string | undefined,
      pOpen3: string | undefined,
      s3: string | undefined,
      pClose3: string | undefined,
      s4: string | undefined
    ) => {
      if (r1a !== undefined && r1b !== undefined) {
        const a = parseFloat(r1a) - renderStartSec;
        const b = parseFloat(r1b) - renderStartSec;
        if (b <= 0.01 || a >= renderDurationSec - 0.01) return "";
        const la = Math.max(0, Math.min(renderDurationSec, a));
        const lb = Math.max(la, Math.min(renderDurationSec, b));
        return `${pOpen1}${la.toFixed(2)}-${lb.toFixed(2)}s${pClose1}`;
      }
      if (r2a !== undefined && r2b !== undefined) {
        const a = parseFloat(r2a) - renderStartSec;
        const b = parseFloat(r2b) - renderStartSec;
        if (b <= 0.01 || a >= renderDurationSec - 0.01) return "";
        const la = Math.max(0, Math.min(renderDurationSec, a));
        const lb = Math.max(la, Math.min(renderDurationSec, b));
        return `${atPrefix ?? ""}${la.toFixed(2)}-${lb.toFixed(2)}s`;
      }
      if (s3 !== undefined) {
        const lt = parseFloat(s3) - renderStartSec;
        if (lt < -0.02 || lt > renderDurationSec + 0.02) return "";
        return `${pOpen3}${Math.max(0, Math.min(renderDurationSec, lt)).toFixed(2)}s${pClose3}`;
      }
      if (s4 !== undefined) {
        const raw = parseFloat(s4);
        const lt = raw - renderStartSec;
        if (lt < -0.02 || lt > renderDurationSec + 0.02) {
          return raw <= renderDurationSec && renderStartSec === 0
            ? `${raw.toFixed(2)}s`
            : "";
        }
        return `${Math.max(0, Math.min(renderDurationSec, lt)).toFixed(2)}s`;
      }
      return "";
    }
  );
  return out
    .replace(/,\s*\)/g, ")")
    .replace(/\(\s*\)/g, "")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,.;:])/g, "$1")
    .trim();
}

function formatSliceForClip(
  slice: PlannedChoreographySlice,
  framing: "full_body" | "medium_upper_body",
  renderStartSec: number,
  renderDurationSec: number
): string {
  const seg = slice.segment;
  const loc = (s: string) =>
    localizeEmbeddedTimestamps(s, renderStartSec, renderDurationSec);
  const t0 = Math.max(0, slice.localStartSec).toFixed(2);
  const t1 = Math.max(0, slice.localEndSec).toFixed(2);

  if (slice.role === "transition_context") {
    return `[${t0}s-${t1}s · ${slice.segmentId} transition_context]: Seamless incoming carry-over from ${loc(seg.transition)} (do NOT restart ${slice.segmentId} from its beginning).`;
  }

  const partialTag =
    slice.isPartialStart && slice.isPartialEnd
      ? "mid-segment continuation"
      : slice.isPartialStart
        ? "continuing mid-segment into its finish (do NOT replay earlier actions of this segment)"
        : slice.isPartialEnd
          ? "opening portion of segment leading cleanly into clip end"
          : "full segment";

  const bodyLines = [
    `Hands: right=${loc(seg.rightHand)} | left=${loc(seg.leftHand)}`,
    `Fingers & Wrists: ${loc(seg.fingerGesture)}; ${loc(seg.wristMotion)}`,
    `Upper Body: shoulders=${loc(seg.shoulders)}; torso=${loc(seg.torso)}; hips=${loc(seg.hips)}`,
    framing === "full_body"
      ? `Lower Body: knees=${loc(seg.knees)}; footwork=${loc(seg.footwork)}`
      : `Lower Body: out_of_frame (medium upper-body framing — do NOT invent lower-leg motion)`,
    `Head & Expression: ${loc(seg.headMovement)}; ${loc(seg.facialExpression)}`,
  ];

  return `[${t0}s-${t1}s · ${slice.segmentId} (${partialTag})]: ${bodyLines.join(" | ")}`;
}

/**
 * Validates a compiled or Vision-polished Veo 3 prompt against Phase 2C invariants.
 */
export function validateCompiledDancePrompt(params: {
  prompt: string;
  clip: DanceRenderClip;
  framing: "full_body" | "medium_upper_body";
}): DancePromptValidationResult {
  const { prompt, clip, framing } = params;
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!prompt || prompt.trim().length < 80) {
    errors.push("Compiled prompt is empty or too short.");
  }

  // 1) Check forbidden legacy / fashion / morph directives
  for (const rule of FORBIDDEN_LEGACY_PATTERNS) {
    if (rule.re.test(prompt)) {
      errors.push(`Forbidden directive detected: ${rule.label}.`);
    }
  }

  // 2) Check local timestamps (both endpoints of X-Ys ranges AND standalone Xs) do not exceed renderDurationSec (+0.05s tolerance)
  const rangeMatches = [
    ...prompt.matchAll(/\b(\d+(?:\.\d+)?)\s*[-–]\s*(\d+(?:\.\d+)?)s\b/gi),
  ];
  for (const m of rangeMatches) {
    const startVal = parseFloat(m[1]);
    const endVal = parseFloat(m[2]);
    if (Number.isFinite(startVal) && startVal > clip.renderDurationSec + 0.05) {
      errors.push(
        `Range start timestamp ${startVal}s in "${m[0]}" exceeds clip renderDurationSec (${clip.renderDurationSec}s) — possible global timestamp leak.`
      );
    }
    if (Number.isFinite(endVal) && endVal > clip.renderDurationSec + 0.05) {
      errors.push(
        `Range end timestamp ${endVal}s in "${m[0]}" exceeds clip renderDurationSec (${clip.renderDurationSec}s) — possible global timestamp leak.`
      );
    }
    if (
      Number.isFinite(startVal) &&
      Number.isFinite(endVal) &&
      startVal > endVal + 0.01
    ) {
      errors.push(
        `Inverted timestamp range "${m[0]}" (start ${startVal}s > end ${endVal}s) — possible partial global timestamp leak.`
      );
    }
  }
  const tsMatches = [...prompt.matchAll(/\b(\d+\.\d{1,2})s\b/g)];
  for (const m of tsMatches) {
    const val = parseFloat(m[1]);
    if (Number.isFinite(val) && val > clip.renderDurationSec + 0.05) {
      errors.push(
        `Timestamp ${val}s exceeds clip renderDurationSec (${clip.renderDurationSec}s) — possible global timestamp leak.`
      );
    }
  }

  // 3) Medium upper body framing must not prompt footwork/ankle kicks
  if (
    framing === "medium_upper_body" &&
    /\b(?:step\s+wide|high[- ]knee\s+lift|boot\s+heel|ankle\s+step)\b/i.test(prompt)
  ) {
    errors.push(
      "Medium upper-body framing prompt contains out-of-frame leg/footwork instructions."
    );
  }

  // 4) Audio silence lock required (master audio is added in Phase 2D)
  if (!/no\s+(?:generated\s+)?music|zero\s+music|no\s+bgm/i.test(prompt)) {
    warnings.push("Prompt should explicitly state zero generated music / audio silence.");
  }

  // 5) Check every active choreography segment ID is referenced
  const activeSlices = clip.choreographySlice.filter(
    (s) => s.role === "active_choreography"
  );
  for (const sl of activeSlices) {
    if (!prompt.includes(sl.segmentId)) {
      errors.push(`Missing active choreography segment ${sl.segmentId} in prompt.`);
    }
  }

  return {
    ok: errors.length === 0,
    errors: Object.freeze(errors),
    warnings: Object.freeze(warnings),
  };
}

/**
 * Deterministic Choreography-Aware Video Prompt Compiler (Phase 2C).
 * Owns 100% of timeline slicing, local timestamps, motion continuity, and padding policy.
 */
export function compileDanceRenderClipPrompt(
  input: DanceClipPromptCompileInput
): CompiledDanceClipPrompt {
  const { plan, look, clip, kocName, backgroundLock } = input;
  const effectiveOutfitLock = buildEffectiveDanceOutfitLock(input.outfitLock);

  const startAnchor =
    input.startMotionAnchor ??
    resolveMotionAnchorAt(plan.trendId, clip.renderStartSec, {
      cacheRootDir: input.motionCacheRootDir,
    });
  const endAnchor =
    input.endMotionAnchor ??
    resolveMotionAnchorAt(plan.trendId, clip.sourceEndSec, {
      cacheRootDir: input.motionCacheRootDir,
    });

  const isMidSongStart = clip.renderStartSec > 0.05;
  const locClip = (s: string | null | undefined) =>
    s ? localizeEmbeddedTimestamps(s, clip.renderStartSec, clip.renderDurationSec) : "";
  const openingDirective = isMidSongStart
    ? `CONTINUOUS MID-DANCE OPENING (0.00s): Start IMMEDIATELY in active motion matching the exact Step 3 photo (${locClip(clip.startPoseRef.staticPose || startAnchor.staticPose) || "mid-dance pose"}) and carry forward the incoming motion (${startAnchor.incomingMotion.summary}). DO NOT freeze, DO NOT pause 0.5s, DO NOT stand straight to reset posture, and DO NOT re-center to X=50%.`
    : `SEAMLESS START-OF-DANCE OPENING (0.00s): Begin smoothly from the exact Step 3 photo (${locClip(clip.startPoseRef.staticPose || startAnchor.staticPose) || "opening stance"}) at real-time 1.0x speed without teleportation.`;

  const timelineLines = clip.choreographySlice.map((sl) =>
    formatSliceForClip(sl, plan.framing, clip.renderStartSec, clip.renderDurationSec)
  );

  const localBeatsStr =
    clip.localBeatTimestampsSec.length > 0
      ? clip.localBeatTimestampsSec.map((b) => `${round2(b).toFixed(2)}s`).join(", ")
      : "steady original tempo";

  const paddingDirective =
    clip.paddingWindow.policy === "natural_ending_hold"
      ? `POST-CHOREOGRAPHY PADDING (${clip.trimOutSec.toFixed(2)}s-${clip.renderDurationSec.toFixed(2)}s): Source choreography finishes at ${clip.trimOutSec.toFixed(2)}s. Hold the natural ending expression and gentle breathing/hair settle until ${clip.renderDurationSec.toFixed(2)}s — STRICTLY ZERO fabricated extra moves and ZERO time-stretching (Phase 2D trims at ${clip.trimOutSec.toFixed(2)}s).`
      : clip.paddingWindow.policy === "source_overlap_within_bounds"
        ? `POST-DISPLAY CONTINUATION (${clip.trimOutSec.toFixed(2)}s-${clip.renderDurationSec.toFixed(2)}s): Continue natural outgoing motion (${endAnchor.outgoingMotion.summary}) smoothly past ${clip.trimOutSec.toFixed(2)}s without stopping or resetting posture so Phase 2D can hard-cut cleanly at ${clip.trimOutSec.toFixed(2)}s.`
        : `EXACT WINDOW END (${clip.trimOutSec.toFixed(2)}s): Maintain continuous outgoing motion (${endAnchor.outgoingMotion.summary}) right through the final frame.`;

  const framingLock =
    plan.framing === "full_body"
      ? "Vertical 9:16 full-body framing inside stationary tripod room; preserve floor contact and relative horizontal movement trajectory."
      : "Vertical 9:16 medium upper-body framing (mid-thigh up to above head) on stationary tripod; keep hands cleanly within shoulder-width.";

  const observedBlock = input.observedStartFrameNotes?.trim()
    ? `STEP-3 PHOTO OBSERVATION: ${input.observedStartFrameNotes.trim()}`
    : "";

  const promptSections = [
    `Vertical 9:16 candid indoor TikTok dance clip (${clip.renderDurationSec.toFixed(1)}s render, ${clip.usedDurationSec.toFixed(2)}s active display window, real-time 1.0x speed).`,
    DANCE_TREND_CHOREOGRAPHY_PRIORITY_RULE,
    openingDirective,
    `LOCAL CHOREOGRAPHY TIMELINE (strictly local clip time 0.00s-${clip.renderDurationSec.toFixed(2)}s · ${plan.sourceBpm} BPM rhythmic context · local beats: ${localBeatsStr}):`,
    ...timelineLines,
    `OUTGOING MOTION & ENDING CONTINUITY: End state at ${clip.trimOutSec.toFixed(2)}s -> ${locClip(clip.endPoseRef.staticPose || endAnchor.staticPose) || "continuous active dance state"} | Outgoing direction: ${endAnchor.outgoingMotion.summary}.`,
    paddingDirective,
    `IDENTITY, OUTFIT & ENVIRONMENT CONTINUITY: Performer is KOC ${kocName} (100% locked face, hair, and 1m67/48kg proportions). Wear ONE single outfit continuously throughout this entire clip: ${effectiveOutfitLock}. Both hands remain 100% empty of bags or props. ${framingLock} Background & lighting locked constant: ${backgroundLock}. Completely stationary tripod-locked smartphone camera (ZERO zoom, ZERO pan, ZERO shake).`,
    observedBlock,
    `PHYSICS & AUDIO LOCK: Authentic weight transfer, knee bounce, natural hair & fabric inertia, crisp 5-finger anatomy, realistic blinking and original expression timing. Quiet natural room ambience only — STRICTLY NO generated music, NO BGM, NO talking, NO added sound effects (master audio track is synced in Phase 2D).`,
  ].filter(Boolean);

  const compiledPrompt = promptSections.join("\n\n");

  const validation = validateCompiledDancePrompt({
    prompt: compiledPrompt,
    clip,
    framing: plan.framing,
  });

  // Compact system context if Gemini Vision is invoked only to describe Step-3 photo lighting/fabric
  const visionPolishSystemContext = [
    `[PHASE 2C DETERMINISTIC COMPILER CONTRACT — DO NOT ALTER TIMESTAMPS OR CHOREOGRAPHY]`,
    `Clip: ${clip.clipId} (${look.lookId}, render=${clip.renderDurationSec}s, display=${clip.usedDurationSec}s, trim=${clip.trimInSec}-${clip.trimOutSec}s).`,
    `You may ONLY inspect the attached Step 3 photo to verify lamp state (ON/OFF), fabric texture, and exact starting hand/foot visibility, then weave those real visual observations into the locked deterministic choreography below without changing any local timestamp, gesture order, or padding policy.`,
    compiledPrompt,
  ].join("\n\n");

  return {
    clipId: clip.clipId,
    lookId: look.lookId,
    outfitId: clip.outfitId,
    trendId: plan.trendId,
    renderDurationSec: clip.renderDurationSec,
    usedDurationSec: clip.usedDurationSec,
    renderStartSec: clip.renderStartSec,
    renderEndSec: clip.renderEndSec,
    trimInSec: clip.trimInSec,
    trimOutSec: clip.trimOutSec,
    paddingPolicy: clip.paddingWindow.policy,
    compiledPrompt,
    visionPolishSystemContext,
    validation,
    approxInputTokens: Math.round(visionPolishSystemContext.length / 4),
  };
}
