import { getScenarioMeta } from "@/lib/concept-library";
import {
  buildRef40IngredientsVeoPrompt,
  softenGlassSkinDirective,
} from "@/lib/lookbook-prompt";
import {
  ASMR_FOLEY_PROMPTS,
  VIETNAMESE_LIP_SYNC_DIRECTIVE,
  XU_VOICE_DNA_LOCK,
  getActingModeVeoDirective,
} from "@/lib/ai/skills/veo-prompt-craft.skill";
import {
  DEFAULT_MAKEUP_PRESETS,
  KOC_HAIR_PRESETS,
  KOC_NAIL_DEFAULT_MARKER_ID,
  resolveNailPresetDirective,
  type ActingMode,
  type AsmrPreset,
  type DeliveryMode,
  type KocMakeupPreset,
  type ProductAnalysis,
  type ProductCategory,
  type StylingAccessoryItem,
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
}

function hasExplicitSecondBySecondTimeline(prompt: string): boolean {
  const hasStart = /\b0(?:\.0)?\s*[-–]\s*[12](?:\.\d)?s\b/i.test(prompt);
  const hasNext = /\b[1234](?:\.\d)?\s*[-–]\s*[3456](?:\.\d)?s\b/i.test(prompt);
  return hasStart && hasNext;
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

function synthesizeSecondBySecondTimeline(params: {
  scene: VideoBriefScene;
  clipSec: 4 | 8;
  isLipSync: boolean;
  category: ProductCategory;
}): string {
  const { scene, clipSec, isLipSync, category } = params;
  const microList = (scene.microActions ?? []).map((m) => m.trim()).filter(Boolean);
  const micro1 = microList[0] || "subtle weight shift onto one leg and natural eye blinking";
  const micro2 =
    microList[1] ||
    (category === "dress"
      ? "fingertips lightly grazing waistline/fabric drape with natural inertia"
      : "one hand lightly smoothing collar/sleeve or holding bag strap");
  const micro3 = microList[2] || "soft hair tuck or relaxed shoulder settle";
  const gaze =
    scene.expressionAndGaze?.trim() ||
    "glance briefly toward the garment detail then return warm, relaxed eye contact to camera";
  const focus =
    scene.productFocus?.length
      ? scene.productFocus.join(", ")
      : "garment texture, exact fit, and silhouette";

  if (clipSec === 4) {
    return [
      `- 0-1.5s: Immediately break stillness within 0.3s from Frame 1 (${scene.shotType}) with a natural eye blink, relaxed shoulder drop, gentle contrapposto weight shift onto one hip, and a warm genuine closed-lip smile brightening her eyes — NEVER hold a frozen mannequin stance or blank deadpan face; initiate (${scene.cameraMovement}) with authentic micro-action (${micro1}).`,
      `- 1.5-3.0s: Execute the primary action smoothly (${scene.actionDescription}), highlighting ${focus} with realistic fabric/hair inertia while keeping exact garment length/hemline locked; lively expressive gaze (${gaze}) and natural micro-action (${micro2}).`,
      `- 3.0-4.0s: Smooth poised recovery with relaxed shoulders, soft natural closed-lip smile, and steady hold for clean cut.`,
    ].join("\n");
  }

  if (isLipSync) {
    return [
      `- 0-2s: Start cleanly from Frame 1 chest-up medium close-up; begin speaking the Vietnamese line naturally with gentle head tilt, relaxed eye contact, and subtle opening micro-action (${micro1}).`,
      `- 2-4s: Continue speaking at calm conversational Hanoi pacing (~3 words/sec); one hand makes a relaxed tactile gesture toward ${focus} (${micro2}) while the other hand stays naturally anchored.`,
      `- 4-6s: Deliver key phrase with warm authentic expression (${gaze}), subtle eyebrow raise on emphasized words, natural irregular blinking, and subtle micro-action (${micro3}).`,
      `- 6-8s: Finish the final Vietnamese words cleanly by 7.2s; from 7.2-8.0s softly close lips into a warm, relaxed smile while holding gentle eye contact for a clean edit cut.`,
    ].join("\n");
  }

  return [
    `- 0-2s: Immediately come alive within 0.3s from Frame 1 (${scene.shotType}) with natural eye blinking, subtle breathing, relaxed shoulder drop, gentle weight shift, and a warm approachable smile brightening her eyes (NEVER stiff mannequin posture or blank deadpan stare); camera begins ${scene.cameraMovement} with opening micro-action (${micro1}).`,
    `- 2-4s: Perform the core fashion action smoothly (${scene.actionDescription}), showcasing ${focus} with authentic micro-action (${micro2}) and realistic fabric drape/inertia — strictly keeping garment silhouette and hemline length 100% locked to Frame 1.`,
    `- 4-6s: Follow through into secondary angle/detail reveal with natural gaze transition (${gaze}) and authentic human micro-action (${micro3}) so neither hand freezes statically.`,
    `- 6-8s: Smooth poised recovery settling into the most flattering silhouette stance with a warm, effortless closed-lip smile and steady hold for clean cut.`,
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
  const clipSec: 4 | 8 =
    scene.speakingMode === "veo_lip_sync" &&
    params.deliveryMode === "veo_talking_head"
      ? 8
      : (scene.recommendedClipSec ?? scene.durationSec ?? 8) <= 5
        ? 4
        : 8;
  const isLipSync =
    params.deliveryMode === "veo_talking_head" &&
    scene.speakingMode === "veo_lip_sync";
  const effectiveAsmr: AsmrPreset =
    scene.asmrPreset || params.briefAsmrPreset || "none";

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

  const lookbookConfig = params.productAnalysis?.lookbookConfig ?? null;
  const isLookbookScene = Boolean(lookbookConfig?.isLookbook);
  const isOutdoorCustom =
    isLookbookScene && lookbookConfig?.backgroundType === "outdoor_custom";
  const isDynamicOutdoorAngle =
    isOutdoorCustom && lookbookConfig?.outdoorCameraMode === "dynamic_travel_angle";
  const effectiveActingMode: ActingMode =
    scene.actingMode ||
    params.actingMode ||
    lookbookConfig?.actingMode ||
    (isLookbookScene ? "template_clone" : "expressive_anti_ai");

  const scenarioMeta = getScenarioMeta(params.scenario);
  const environmentLock = isDynamicOutdoorAngle
    ? `KEEP the SAME outdoor location, sky color, scenery, and natural ambient daylight from Frame 1 ("${params.backgroundLabel || "Outdoor / Custom location"}") with candid real-time handheld smartphone camera movement (${scene.cameraMovement || "natural friend-filmed pan/step-in/pull-back with subtle real hand micro-shake"}) — NEVER slow-motion 3D gimbal glide, ZERO sudden location jump, lighting flicker, or indoor room replacement.`
    : isOutdoorCustom
      ? `LOCK 100% of the exact outdoor/custom environment from Frame 1 ("${params.backgroundLabel || "Outdoor / Custom location"}") — identical scenery, ground surface, natural ambient daylight, and depth of field. ZERO background shift, lighting flicker, or indoor room replacement.`
      : params.backgroundImageUrl
        ? `LOCK 100% of the exact room/location from Frame 1 ("${params.backgroundLabel || "Locked background"}") — identical walls, walnut flooring, furniture, decor, and soft directional daylight. ZERO background shift, lighting change, or warping.`
        : `LOCK 100% of the exact environment and lighting from Frame 1 (${scenarioMeta.englishEnvironmentLock}). ZERO background shift or lighting flicker.`;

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

  const rawPrompt = (scene.veoVideoPrompt || "").trim();

  // Isolated override ONLY for Template 2 (doorway_walk_editorial / ref-40) Look scenes:
  // Google Flow "Ingredients to Video" needs a lean ~135-word cinematic prompt with ZERO Frames-to-Video boilerplate.
  if (
    isLookbookScene &&
    lookbookConfig?.templateId === "doorway_walk_editorial" &&
    scene.sceneRole !== "intro_bundle"
  ) {
    if (rawPrompt && /Ingredient\s*1/i.test(rawPrompt) && rawPrompt.length >= 120) {
      return rawPrompt;
    }
    return buildRef40IngredientsVeoPrompt({
      outfitSummary: activeLookItem?.englishVisualLock || activeLookItem?.name || scene.title,
      kocHeightCm: heightCm,
      kocWeightKg: weightKg,
      hairDirective: activeHair?.englishDirective,
      roomLabel: params.backgroundLabel,
      backgroundType: lookbookConfig?.backgroundType,
      outdoorCameraMode: lookbookConfig?.outdoorCameraMode,
      cameraAngleDirective: scene.cameraMovement,
    });
  }

  const hasTimeline = hasExplicitSecondBySecondTimeline(rawPrompt);

  const timelineSection = hasTimeline
    ? [
        `=== 5. SECOND-BY-SECOND ACTION & MICRO-ACTION TIMELINE (${clipSec}s) ===`,
        rawPrompt,
        scene.microActions?.length
          ? `- Reinforced Micro-Actions (keep hands alive, zero frozen poses): ${scene.microActions.join("; ")}`
          : null,
        scene.expressionAndGaze?.trim()
          ? `- Expression & Eye Gaze Cue: ${scene.expressionAndGaze.trim()}`
          : null,
      ]
        .filter(Boolean)
        .join("\n")
    : [
        `=== 5. SECOND-BY-SECOND ACTION & MICRO-ACTION TIMELINE (${clipSec}s) ===`,
        synthesizeSecondBySecondTimeline({
          scene,
          clipSec,
          isLipSync,
          category: params.productCategory,
        }),
        rawPrompt ? `- Additional Scene Motion Direction: ${rawPrompt}` : null,
      ]
        .filter(Boolean)
        .join("\n");

  const asmrText =
    effectiveAsmr !== "none" ? ASMR_FOLEY_PROMPTS[effectiveAsmr] : null;

  const audioSectionLines: string[] = [
    `=== 6. AUDIO, ${isLipSync ? "VIETNAMESE LIP-SYNC" : "CLOSED-LIP"} & ANTI-AI QUALITY LOCK ===`,
  ];

  if (isLipSync) {
    if (!rawPrompt.includes("Northern Vietnamese (Hanoi)")) {
      audioSectionLines.push(`- Voice DNA: ${XU_VOICE_DNA_LOCK}`);
    }
    if (!rawPrompt.includes("Authentic Vietnamese lip-sync")) {
      audioSectionLines.push(`- Lip-Sync Articulation: ${VIETNAMESE_LIP_SYNC_DIRECTIVE}`);
    }
    if (scene.voice?.trim() && !rawPrompt.includes(scene.voice.trim())) {
      audioSectionLines.push(`- Dialogue (Vietnamese): "${scene.voice.trim()}"`);
    }
    audioSectionLines.push(
      asmrText
        ? `- Subtle ASMR Foley: ${asmrText} Keep ambient/fabric foley very low (10-15%) strictly underneath her voice.`
        : `- Room Acoustics: Clean intimate quiet apartment acoustics, zero studio reverb.`
    );
  } else {
    audioSectionLines.push(
      `- SILENT PERFORMANCE LOCK (0% SPEECH, FULL NATURAL EXPRESSION): Strictly NO talking, NO speaking, NO singing, zero spoken dialogue — while facial expressions (bright open smiles, playful pouts, cool chic neutrality, half-smirks, winks, natural micro-movements) follow Section 5's exact acting cue freely without freezing her mouth into one identical smile.`
    );
    audioSectionLines.push(
      asmrText
        ? `- Natural ASMR Foley (40-60%): ${asmrText}`
        : `- Ambient Audio: Quiet subtle natural room tone only, zero speech, zero artificial SFX.`
    );
  }

  audioSectionLines.push(
    `- STRICT AUDIO RULE: 0% background music (BGM) — post-production adds music separately.`,
    isOutdoorCustom
      ? `- ANTI-AI REALISM, REAL-TIME SPEED & HANDHELD IPHONE LOOK (CRITICAL): Real-time 1.0x brisk everyday human movement speed (STRICTLY NO slow-motion, NO dreamy floating/gliding motion, NO robotic 3D gimbal pan). Raw candid handheld iPhone 30fps TikTok footage filmed by a friend with subtle natural hand micro-shake, authentic outdoor wind moving hair/skirt/grass unevenly, slightly unpolished real daylight exposure, realistic skin micro-texture uniformly matched across face, neck, arms, and legs (ZERO plastic/waxy/porcelain AI sheen), grounded contact shadows, ZERO garment morphing, ZERO hemline/tail length drift, ZERO flickering, ZERO text overlays, ZERO watermarks.`
      : `- ANTI-AI REALISM & REAL-TIME SPEED LOCK: Real-time 1.0x crisp everyday human movement pace (STRICTLY NO slow-motion or floaty dreamy motion). Authentic 9:16 vertical smartphone UGC daylight look, realistic skin micro-texture uniformly matched across face, neck, arms, and legs (ZERO plastic/waxy/porcelain skin, ZERO overexposed bleached whitewash), true fabric creases and grounded floor contact shadows, ZERO garment morphing, ZERO hemline/tail length drift, ZERO flickering, ZERO text overlays, ZERO watermarks.`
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
    `=== 3. KOC IDENTITY, MAKEUP, HAIR & NAILS LOCK ===`,
    `- Subject: The exact 21-year-old Vietnamese woman from Frame 1 (${heightCm}cm / ${weightKg}kg, slender natural proportions, 100% identical face and body).`,
    params.characterDna?.trim() ? `- Character DNA: ${params.characterDna.trim()}` : null,
    `- Makeup (${activeMakeup?.name || "Natural"}): ${softenGlassSkinDirective(activeMakeup?.englishDirective) || "Minimal fresh natural makeup"}`,
    `- Hairstyle (${activeHair?.name || "Straight"}): ${activeHair?.englishDirective || "Long straight jet-black hair with wispy see-through bangs"}`,
    `- Nails: ${nailDirective}`,
    ``,
    getActingModeVeoDirective(
      effectiveActingMode,
      lookbookConfig?.templateId ?? null,
      isLookbookScene && effectiveActingMode === "expressive_anti_ai"
        ? { compactForScene: true, sceneExpression: scene.expressionAndGaze }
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

