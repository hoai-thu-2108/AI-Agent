import { buildIntroBundlePromptDirective } from "@/lib/lookbook-blueprints";
import {
  DEFAULT_MAKEUP_PRESETS,
  KOC_HAIR_PRESETS,
  filterCleanMakeupPresets,
  resolveKocFaceRef,
  resolveNailPresetDirective,
  type KocMakeupPreset,
  type LookbookBackgroundType,
  type LookbookCampaignConfig,
  type LookbookOutdoorCameraMode,
  type StylingAccessoryItem,
  type TryOnQaReport,
  type VideoBriefScene,
} from "@/types/agent";

/**
 * Strip collage grid position tags like "[ROW1-COL1 outfit] " or "[SET 1 outfit] "
 * once the outfit is already isolated as a single cropped reference image.
 */
export function stripWardrobePositionTag(text?: string | null): string {
  return (text ?? "")
    .replace(
      /^\s*\[(?:ROW\d+-COL\d+|TOP-LEFT|TOP-RIGHT|BOTTOM-LEFT|BOTTOM-RIGHT|SET\s*\d+|SINGLE\s+FULL)[^\]]*\]\s*/i,
      ""
    )
    .trim();
}

/**
 * Softens "luminous glass skin" keywords in makeup presets so image/video models
 * preserve realistic pores & warm skin undertone instead of triggering bleached
 * porcelain/Douyin beauty-filter whitewash.
 */
export function softenGlassSkinDirective(directive?: string | null): string {
  const raw = (directive ?? "").trim();
  if (!raw) return "";
  return raw
    .replace(
      /\bluminous\s+glass[- ]skin\s+base\b/gi,
      "healthy natural dewy skin finish with visible micro-texture (never overexposed, bleached, or porcelain-plastic)"
    )
    .replace(
      /\bglass[- ]skin\b/gi,
      "healthy natural dewy skin with realistic pores and warm undertone"
    );
}

export function buildConciseQaFixDirectives(
  qaReport?: TryOnQaReport | null
): string[] {
  if (!qaReport) return [];
  const lines: string[] = [];
  const details = qaReport.criteriaDetails;
  if (details) {
    const entries: Array<
      [string, { score: number; reason?: string; fixPrompt: string } | undefined]
    > = [
      ["Face / Identity", details.kocIdentity],
      ["Pattern / Details", details.patternAndPrint],
      ["Silhouette / Cut", details.silhouetteAndCut],
      ["Color Accuracy", details.colorAccuracy],
      ["Styling / Accessories", details.stylingAndAccessories],
    ];
    for (const [label, item] of entries) {
      if (!item || item.score >= 95) continue;
      const rawDirective = item.fixPrompt?.trim() || item.reason?.trim();
      if (!rawDirective) continue;
      // Sanitize any accidental QA-internal "Image 1/2/3" references to index-neutral role labels
      const cleaned = rawDirective
        .replace(/\bImage\s*2\b/gi, "KOC Face Lock Reference")
        .replace(/\bImage\s*3\b/gi, "Original Outfit Reference");
      lines.push(`- [${label} · ${item.score}%] ${cleaned}`);
    }
  }
  if (lines.length === 0 && qaReport.issues?.length) {
    for (const iss of qaReport.issues) {
      if (iss.trim()) lines.push(`- Fix defect: ${iss.trim()}`);
    }
  }
  return lines;
}

export function findAssignedWardrobeItemForScene(
  scene: VideoBriefScene,
  scenes: VideoBriefScene[],
  stylingItems: StylingAccessoryItem[]
): { item: StylingAccessoryItem | null; index: number } {
  if (scene.sceneRole === "intro_bundle") {
    return { item: null, index: -1 };
  }
  if (typeof scene.assignedWardrobeItemId === "number") {
    const idx = stylingItems.findIndex(
      (s) => s.wardrobeItemId === scene.assignedWardrobeItemId
    );
    if (idx !== -1) {
      return { item: stylingItems[idx], index: idx };
    }
  }
  const lookScenes = scenes.filter((s) => s.sceneRole !== "intro_bundle");
  const lookIdx = lookScenes.findIndex(
    (s) => s.sceneNumber === scene.sceneNumber
  );
  if (lookIdx >= 0 && stylingItems[lookIdx]) {
    return { item: stylingItems[lookIdx], index: lookIdx };
  }
  return { item: null, index: -1 };
}

export interface BuildLookbookFlowImagePromptParams {
  scene: VideoBriefScene;
  scenes: VideoBriefScene[];
  assignedItem: StylingAccessoryItem | null;
  stylingItems: StylingAccessoryItem[];
  lookbookConfig: LookbookCampaignConfig;
  kocName?: string | null;
  kocHeightCm?: number | null;
  kocWeightKg?: number | null;
  characterDna?: string | null;
  makeupPresets?: KocMakeupPreset[] | null;
  campaignMakeupPresetId?: string | null;
  campaignHairPresetId?: string | null;
  campaignNailPresetId?: string | null;
  backgroundLabel?: string | null;
  roomAnchorUrl?: string | null;
  qaReport?: TryOnQaReport | null;
}

/**
 * Single Source of Truth for the 6-block 4-reference Lookbook Image Prompt.
 * Used by BOTH Step 3 Web ("Copy Prompt (4 ref)") and Extension Side Panel payload.
 */
export function buildLookbookFlowImagePrompt(
  params: BuildLookbookFlowImagePromptParams
): string {
  const {
    scene,
    scenes,
    assignedItem,
    stylingItems,
    lookbookConfig,
    kocName,
    kocHeightCm,
    kocWeightKg,
    characterDna,
    makeupPresets,
    campaignMakeupPresetId,
    campaignHairPresetId,
    campaignNailPresetId,
    backgroundLabel,
    roomAnchorUrl,
    qaReport,
  } = params;

  const isIntro = scene.sceneRole === "intro_bundle";
  const look1Scene =
    scenes.find((s) => s.sceneRole !== "intro_bundle") ?? scenes[0];
  const isLook1 = scene.sceneNumber === look1Scene?.sceneNumber;

  const rawMakeups = filterCleanMakeupPresets(makeupPresets);
  const availableMakeups = rawMakeups.some((m) => m.id === "bare_face")
    ? rawMakeups
    : [DEFAULT_MAKEUP_PRESETS[0], ...rawMakeups];

  const effHairId = scene.hairPresetId || campaignHairPresetId || "straight_wispy";
  const effMakeupId =
    scene.makeupPresetId ||
    (isIntro ? "bare_face" : campaignMakeupPresetId || "daily_clean");
  const effNailId =
    scene.nailPresetId ||
    campaignNailPresetId ||
    lookbookConfig.nailPresetId ||
    "natural_clean";

  const hairMeta =
    KOC_HAIR_PRESETS.find((h) => h.id === effHairId) ?? KOC_HAIR_PRESETS[0];
  const makeupMeta =
    availableMakeups.find((m) => m.id === effMakeupId) ??
    availableMakeups.find((m) => m.id === "daily_clean") ??
    availableMakeups[0];
  const nailDirective = resolveNailPresetDirective(effNailId);

  const heightCm = kocHeightCm || 167;
  const weightKg = kocWeightKg || 48;
  const resolvedName = kocName || "Xu";
  const isOutdoorCustom = lookbookConfig.backgroundType === "outdoor_custom";
  const isDynamicOutdoorAngle =
    isOutdoorCustom && lookbookConfig.outdoorCameraMode === "dynamic_travel_angle";
  const resolvedBg =
    backgroundLabel || (isOutdoorCustom ? "Outdoor / Custom location" : "Locked room");

  const faceRef = resolveKocFaceRef({
    kocFaceUrl: "koc-face",
    makeupPreset: makeupMeta,
  });

  const refChecklist = isIntro
    ? [
        `1. KOC Face Lock photo (${resolvedName} front portrait${faceRef.isMakeupRef ? ` — "${faceRef.label}" makeup ref` : " — bare face"})`,
        `2. KOC Full-Body photo (${heightCm}cm / ${weightKg}kg)`,
        roomAnchorUrl
          ? isOutdoorCustom
            ? `3. Look 1 Scene Anchor photo (LOCKS 100% identical outdoor/custom environment, ground surface, natural ambient lighting & camera distance)`
            : `3. Look 1 Room Anchor photo (LOCKS 100% identical room lighting, walls, walnut floor & camera distance)`
          : isOutdoorCustom
            ? `3. Outdoor / Custom Background photo ("${resolvedBg}")`
            : `3. Fixed Room Background photo ("${resolvedBg}")`,
      ]
    : [
        `1. KOC Face Lock photo (${resolvedName} front portrait${faceRef.isMakeupRef ? ` — ALREADY wearing "${faceRef.label}" makeup; lock BOTH exact facial structure & makeup tone` : " — 100% facial identity lock"})`,
        `2. KOC Full-Body photo (${heightCm}cm / ${weightKg}kg proportions)`,
        !isLook1 && roomAnchorUrl
          ? isDynamicOutdoorAngle
            ? `3. Look 1 Scene Anchor photo (LOCKS SAME outdoor location, sky color, scenery & ambient daylight — shift camera angle/perspective naturally by 15–25° for "${scene.shotType}")`
            : isOutdoorCustom
              ? `3. Look 1 Scene Anchor photo (LOCKS 100% identical outdoor/custom environment, camera distance, ground line & ambient daylight)`
              : `3. Look 1 Room Anchor photo (LOCKS 100% identical room architecture, camera distance, floor line & daylight)`
          : isOutdoorCustom
            ? `3. Outdoor / Custom Background photo ("${resolvedBg}")`
            : `3. Fixed Room Background photo ("${resolvedBg}")`,
        `4. Approved cropped outfit photo for ONLY this Look ("${assignedItem?.name || scene.title}")`,
      ];

  const introBlock = isIntro
    ? buildIntroBundlePromptDirective({
        introStyle: lookbookConfig.introStyle,
        setCount: stylingItems.length,
        colorSummary: stylingItems
          .map((s) => s.name)
          .slice(0, 4)
          .join(", "),
      })
    : null;

  const cleanVisualLock =
    stripWardrobePositionTag(assignedItem?.englishVisualLock) ||
    stripWardrobePositionTag(scene.imagePrompt);
  const qaFixLines = buildConciseQaFixDirectives(qaReport);

  return [
    `=== GOOGLE FLOW 4-IMAGE REFERENCE CHECKLIST (SC-0${scene.sceneNumber} · ${scene.title}) ===`,
    ...refChecklist,
    ``,
    `=== NON-NEGOTIABLE 100% EXACT KOC FACE IDENTITY, PROPORTIONS, SKIN, HAIR, MAKEUP & NAILS LOCK (HIGHEST PRIORITY) ===`,
    `- EXACT FACE LOCK (ZERO DRIFT — ANTI-DOUYIN / ANTI-DOLL FACE): The woman in the output MUST be a 100% IDENTICAL, unmistakable match to Reference 1 (KOC Face Lock) and Reference 2 (${heightCm}cm / ${weightKg}kg). Preserve verbatim her EXACT natural almond eye shape (do NOT enlarge into round doll/anime/Douyin eyes), eyelid fold, eyebrow arch, natural nose bridge & soft tip, lip shape & fullness, softer natural jawline & chin (do NOT sharpen into an artificial pointy V-line chin), and hairline. Even when wearing a hat or standing at a full-body outdoor distance, keep her face 100% faithful to Reference 1 (never let hat brim shadows or Reference 4's model face alter her features).`,
    `- EXACT HEAD-TO-BODY & TALL SLENDER 1m67/48kg PROPORTION LOCK (~7.5–8 HEAD RATIO): Render her with unmistakable tall, lean fashion-model proportions matching ${heightCm}cm / ${weightKg}kg: a SMALL, delicate head (~12% of total standing height, ~7.5–8 head-to-body ratio — NEVER oversized/bobblehead even when wearing a wide-brim hat or copying from the close-up face reference), narrow delicate shoulders, slender arms, slim cinched waist, and LONG, lean, straight legs accounting for ~52–54% of total body height. Shoot from a flattering chest/waist-to-eye-level 35mm–50mm perspective (NEVER high-angle top-down camera that enlarges the head and shortens the legs, and NEVER thicken or shorten her legs under boots, skirts, or ruffled/tiered outfits).`,
    `- NATURAL REALISTIC SKIN TONE & TEXTURE LOCK: Preserve 100% of Xu's authentic warm-rosy natural skin tone from Reference 1 & Reference 2 UNIFORMLY matched across face, neck, arms, knees, and legs — realistic fine skin micro-texture, natural joint creases, and true ${isOutdoorCustom ? "natural outdoor ambient" : "room"} shadows. STRICTLY FORBIDDEN: bleached/overexposed pale whitewash, porcelain/plastic/airbrushed doll skin, Douyin whitening/smoothing filter, or copying the overly whitened skin tone of any model in Reference 4 (Outfit photo).`,
    `- STRICTLY FORBIDDEN (ZERO FACE-BLENDING OR ANCHOR FACE COPY): Do NOT generate a generic AI Vietnamese/Douyin face, do NOT alter or beauty-filter her facial bone structure, and STRICTLY IGNORE & DISCARD the head, face, identity, hairstyle, skin tone, and body of any model shown in Reference 4 (Outfit photo)${!isLook1 && roomAnchorUrl ? " AND strictly IGNORE the small full-body face in Reference 3 (Look 1 Anchor) — Reference 3 locks ONLY the environment & lighting; ALWAYS draw 100% of Xu's facial features directly from Reference 1 (close-up Face Lock) to prevent multi-generation face drift" : " or Reference 3 (Background Anchor)"}. Transfer ONLY the garments, footwear, bags, hats, AND every visible hair accessory (hair clips, bows, floral pins, headbands) & jewelry (rings, necklaces, earrings, bracelets) from Reference 4 onto Xu's exact face, hairstyle & tall slender body from Reference 1 & 2.`,
    characterDna
      ? `- Character DNA (facial bone structure & body proportions ONLY): ${characterDna}`
      : null,
    faceRef.isMakeupRef
      ? `- MAKEUP & HAIR LOCK (MATCH REFERENCE 1 MAKEUP + APPLY REQUIRED HAIRSTYLE):`
      : `- REQUIRED MAKEUP & HAIR OVERRIDE (SUPERSEDES ANY BARE-FACE / NO-MAKEUP LOOK IN REFERENCE 1 OR CHARACTER DNA):`,
    `  * Makeup (${makeupMeta?.name}): ${softenGlassSkinDirective(makeupMeta?.englishDirective)}`,
    `  * Hairstyle (${hairMeta?.name}): ${hairMeta?.englishDirective}`,
    `  * Nails: ${nailDirective}`,
    ``,
    isIntro
      ? `=== INTRO SCENE DIRECTION (ZERO FLOATING HANGERS) ===\n${introBlock}`
      : `=== SINGLE-LOOK OUTFIT & ACCESSORIES LOCK (100% ISOLATED — ZERO BLEED FROM OTHER LOOKS) ===\n- Dress KOC Xu ONLY in Reference 4 ("${assignedItem?.name || scene.title}"):\n- Visual Lock: ${cleanVisualLock}\n- STRICT DETAIL PRESERVATION: Reproduce EVERY exact dress/garment structure (neckline, straps/sleeves, bodice/corset/3D floral appliqués, ruffle tier count, lace texture, hemline length), exact sock ruffles/bows, exact shoe silhouette/hardware, bag, AND all visible hair accessories (clips/bows/floral pins/headbands) and jewelry (rings/necklaces/earrings/bracelets) shown in Reference 4.`,
    qaFixLines.length > 0
      ? `\n=== PRIORITY QA CORRECTIONS (MUST FIX EVERY ITEM BELOW FROM ORIGINAL 4 REFS) ===\n${qaFixLines.join("\n")}`
      : null,
    ``,
    `=== FRAMING, CAMERA DISTANCE, POSE & ${isOutdoorCustom ? "SCENE ANCHOR" : "ROOM ANCHOR"} LOCK ===`,
    `- Shot / Framing: ${scene.shotType} (${scene.framingEnum || "full_body_centered"})${isDynamicOutdoorAngle && scene.cameraMovement ? ` · Camera Move Intent: ${scene.cameraMovement}` : ""}`,
    isIntro && scene.framingEnum === "medium_closeup_intro"
      ? `- CAMERA DISTANCE & FRAME SCALE LOCK (CRITICAL — DO NOT ZOOM TOO CLOSE): Place KOC at a relaxed natural 35mm medium/3-4 tripod distance leaving generous ~18–20% clean open ${isOutdoorCustom ? "background" : "empty wall"} headroom above her head and comfortable breathing room on both sides — NEVER crop or zoom tightly onto her face.`
      : isDynamicOutdoorAngle
        ? `- OUTDOOR TRAVEL VLOG CAMERA ANGLE & FRAME SCALE LOCK: Compose this Look using its assigned angle ("${scene.shotType}" / "${scene.cameraMovement}") within the SAME outdoor location ("${resolvedBg}"). Step KOC far enough back so her full head-to-toe figure (including any hat and boots) occupies ~52–60% of the vertical 9:16 frame height with generous open sky/scenery headroom and visible ground margin — even on a subtle high-angle or 3/4 side shot, keep her head small (~12% height) and her 167cm legs long and proportional.`
        : isOutdoorCustom
          ? `- OUTDOOR CAMERA DISTANCE & WIDE-MEDIUM FRAME SCALE LOCK (CRITICAL — STEP FURTHER BACK, DO NOT FILL FRAME): Place KOC clearly further back from the camera in a breathable outdoor editorial wide-medium 35mm–50mm shot (slight chest/waist-level perspective to elongate legs naturally) so her full head-to-toe figure (including any hat and boots) occupies ONLY ~52–58% of the vertical 9:16 frame height, leaving expansive ~24–28% open sky/scenery headroom above her head and ~16–20% visible ground/meadow/pathway below her shoes — NEVER place her too large or too close (>65% frame height) so the outdoor landscape breathes and her tall slender ${heightCm}cm / ${weightKg}kg silhouette reads effortlessly.`
          : `- CAMERA DISTANCE & FRAME SCALE LOCK (CRITICAL — DO NOT ZOOM TOO CLOSE): Place KOC slightly stepped back at a natural 35mm eye-level tripod distance so her full head-to-toe figure occupies ~65–68% of the vertical 9:16 frame height, leaving generous ~18–20% clean empty wall headroom above her head and ~12–15% visible floor margin below her shoes — NEVER crop/zoom so tightly that her shoes touch the bottom edge or her body fills >75% of frame height.`,
    `- Action & Pose: ${scene.actionDescription}`,
    scene.expressionAndGaze
      ? `- Expression & Eye Gaze: ${scene.expressionAndGaze}`
      : `- Expression & Eye Gaze: Bright lively eyes, warm relaxed closed-lip smile, gentle natural ±5° head tilt (NEVER blank deadpan expression).`,
    !isIntro
      ? `- ANTI-STIFFNESS & NATURAL CANDID POSE (CRITICAL — DO NOT CLONE PASSPORT/MANNEQUIN STANCE): Keep Xu's exact facial identity and centered ${isOutdoorCustom ? "standing spot" : "floor spot"}, but DO NOT copy a stiff straight-on standing pose or blank neutral face. Pose her NATURALLY like a real candid fashion KOC: relaxed contrapposto weight shift (one foot slightly forward, soft shoulder line), natural asymmetric hand placement (one hand lightly resting on hip/pocket/bag strap/skirt hem or gently tucking hair), ${scene.expressionAndGaze?.trim() ? "and express THIS scene's exact Expression & Eye Gaze above (NEVER force a generic identical smile across all Looks)" : "bright lively eyes, and a warm effortless smile"}.${isLook1 ? ` Look 1 ${isOutdoorCustom ? "Scene Anchor locks ONLY the outdoor/custom environment" : "Room Anchor locks ONLY the room architecture"}, camera tripod distance & lighting — NEVER a stiff frozen body.` : ""}`
      : null,
    !isLook1 && roomAnchorUrl
      ? isDynamicOutdoorAngle
        ? `- TRAVEL VLOG SCENE CONTINUITY LOCK (SAME LOCATION, FRESH CAMERA ANGLE): Keep the SAME outdoor location ("${resolvedBg}"), identical sky color, foliage/mountain/street scenery palette, and natural ambient daylight from Reference 3 (Look 1 Scene Anchor), while naturally shifting the camera angle & framing by 15–25° to match THIS Look's assigned shot ("${scene.shotType}") — like filming multiple natural angles on the same trip. Do NOT change weather, time of day, or replace with an indoor room.`
        : isOutdoorCustom
          ? `- SCENE ANCHOR LOCK (CRITICAL): Preserve 100% IDENTICAL outdoor/custom location, ground surface, background scenery, camera distance, and natural ambient daylight from Reference 3 (Look 1 Scene Anchor) so outfit match-cuts seamlessly. Do NOT replace with an indoor room or walnut floor.`
          : `- ROOM ANCHOR LOCK (CRITICAL): Preserve 100% IDENTICAL walls, dark walnut floor, door/furniture, camera distance, and directional daylight from Reference 3 (Look 1 Room Anchor) so outfit match-cuts seamlessly.`
      : isOutdoorCustom
        ? `- OUTDOOR / CUSTOM BACKGROUND LOCK (CRITICAL): Place KOC naturally inside the EXACT environment from Reference 3 ("${resolvedBg}"), preserving identical scenery, ground surface, depth of field, and natural ambient daylight with grounded contact shadows. Do NOT generate indoor apartment walls or dark walnut wood flooring.`
        : `- ROOM BACKGROUND LOCK (CRITICAL): Place KOC inside the EXACT room from Reference 3 ("${resolvedBg}"), identical walls, walnut flooring, and natural daylight.`,
    ``,
    `Photorealistic 9:16 vertical 4K fashion photograph, natural skin micro-texture, realistic fabric creases, grounded ${isOutdoorCustom ? "ground" : "floor"} contact shadows, ZERO text or watermarks.`,
  ]
    .filter((l) => l !== null)
    .join("\n");
}

export interface BuildRef40IngredientsVeoPromptParams {
  outfitSummary?: string | null;
  kocHeightCm?: number | null;
  kocWeightKg?: number | null;
  hairDirective?: string | null;
  roomLabel?: string | null;
  backgroundType?: LookbookBackgroundType;
  outdoorCameraMode?: LookbookOutdoorCameraMode;
  cameraAngleDirective?: string | null;
}

/**
 * Deterministic ~130–145 word cinematic Veo 3 prompt exclusively for
 * Template 2 (`doorway_walk_editorial` / `ref-40`) using Google Flow's
 * `Ingredients to Video` mode (6s clip, 2 mandatory + 1 optional reference images).
 * Zero percentage math, zero "petite", zero long negative rules.
 */
export function buildRef40IngredientsVeoPrompt(
  params: BuildRef40IngredientsVeoPromptParams
): string {
  const heightCm = params.kocHeightCm || 167;
  const weightKg = params.kocWeightKg || 48;
  const isOutdoor = params.backgroundType === "outdoor_custom";
  const outfitLine = params.outfitSummary?.trim()
    ? `wearing the exact full outfit from Ingredient 1 (${params.outfitSummary.trim().slice(0, 140)})`
    : "wearing the exact full outfit, bag, and shoes from Ingredient 1";

  if (isOutdoor) {
    const isDynamic = params.outdoorCameraMode === "dynamic_travel_angle";
    const locationLine = params.roomLabel?.trim()
      ? `in a natural outdoor/custom fashion setting (${params.roomLabel.trim()}) matching the background reference with authentic ambient daylight and natural depth of field`
      : "in a natural outdoor fashion location matching the background reference with authentic ambient daylight and natural depth of field";
    const cameraLine = isDynamic
      ? params.cameraAngleDirective?.trim()
        ? `Vertical 9:16 candid travel fashion lookbook shot ${locationLine}; ${params.cameraAngleDirective.trim()}`
        : `Vertical 9:16 candid travel fashion lookbook shot with smooth subtle handheld/gimbal camera drift ${locationLine}, true-to-life 35mm perspective.`
      : `Vertical 9:16 candid fashion lookbook shot on a locked eye-level static tripod ${locationLine}, true-to-life 35mm perspective.`;

    return [
      cameraLine,
      `A tall, slender young Vietnamese woman (${heightCm}cm, ${weightKg}kg, long proportional legs) with the exact face from Ingredient 2 and ${outfitLine}.`,
      `0.0-1.5s: She steps smoothly into frame from the left side along the pathway toward center frame with an effortless natural stride, eyes glancing briefly toward her step before lifting warmly to camera.`,
      `1.5-3.5s: She pauses facing forward in center frame to showcase the outfit silhouette, shifting weight gracefully onto one hip, fingers lightly touching her bag strap or garment hem with a relaxed closed-lip smile and gentle shoulder angle.`,
      `3.5-5.5s: She pivots smoothly to her left, revealing the back drape and natural fabric movement as she walks calmly out toward the left side of the frame.`,
      `Quiet natural ambient outdoor atmosphere and soft footsteps only, closed lips, zero speech, zero music.`,
    ].join(" ");
  }

  const roomLine = params.roomLabel?.trim()
    ? `in a bright minimalist apartment hallway (${params.roomLabel.trim()}) with warm off-white walls, dark walnut wood flooring, and an open doorway on the left`
    : "in a bright minimalist apartment hallway with warm off-white walls, dark walnut wood flooring, and an open doorway on the left";

  return [
    `Vertical 9:16 candid fashion lookbook shot on a locked eye-level static tripod ${roomLine}, soft natural morning daylight, true-to-life 35mm perspective.`,
    `A tall, slender young Vietnamese woman (${heightCm}cm, ${weightKg}kg, long proportional legs) with the exact face from Ingredient 2 and ${outfitLine}.`,
    `0.0-1.5s: She steps smoothly out from the open left doorway into center hallway with an effortless natural stride, eyes glancing briefly toward her step before lifting warmly to camera.`,
    `1.5-3.5s: She pauses facing forward in center frame to showcase the outfit silhouette, shifting weight gracefully onto one hip, fingers lightly touching her bag strap or garment hem with a relaxed closed-lip smile and gentle shoulder angle.`,
    `3.5-5.5s: She pivots smoothly to her left, revealing the back drape and natural fabric movement as she walks calmly back through the left doorway.`,
    `Quiet natural room tone and soft footsteps only, closed lips, zero speech, zero music.`,
  ].join(" ");
}
