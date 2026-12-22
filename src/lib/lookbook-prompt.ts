import {
  buildCameraFramingDirective,
  buildKocBodyProportionLockDirective,
  buildPhotoLookbookBodyLockDirective,
  buildPhotoLookbookCameraDirective,
  extractSingleMomentExpressionForStill,
  isCustomUploadedBackground,
} from "@/lib/ai/body-proportion-lock";
import { buildTrendImageFramingDirective } from "@/lib/ai/skills/tiktok-dance-trends.skill";
import {
  buildIntroBundlePromptDirective,
  isLookbookPhotoMode,
} from "@/lib/lookbook-blueprints";
import {
  assignPhotoDirectionForLook,
  buildPhotoLookbookPromptDirective,
} from "@/lib/ai/skills/lookbook-photo-poses.skill";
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
  type SceneActingPlan,
  type StylingAccessoryItem,
  type TryOnQaReport,
  type VideoBriefScene,
  type ActingMode,
} from "@/types/agent";

const EXPLICIT_NO_FOOTWEAR_RE =
  /\b(no\s+shoes?|without\s+shoes?|barefoot|shoes?\s+not\s+visible|no\s+footwear|không\s+(?:có\s+)?giày|chân\s+trần)\b/i;

const HAS_EXPLICIT_FOOTWEAR_RE =
  /\b(shoes?|heels?|kitten\s*heels?|block\s*heels?|stilettos?|mary\s*janes?|slingbacks?|loafers?|sneakers?|trainers?|boots?|sandals?|mules?|ballet\s*flats?|flats?|clogs?|oxfords?|espadrilles?|platforms?|pumps?|wedges?|slippers?|footwear|giày|cao\s*gót|búp\s*bê|bốt|dép|sandal|sneaker|loafer)\b/i;

/**
 * Deterministic 0-token footwear fallback when a Lookbook outfit photo (Ref 4)
 * is cropped above the ankles or omits shoes — prevents AI image generators from
 * defaulting to barefoot while matching the outfit vibe with 4–7cm heels (or
 * clean sneakers / indoor loungewear socks where appropriate).
 */
export function resolveSmartFootwearFallbackDirective(params: {
  outfitText: string;
  isOutdoorCustom?: boolean;
  isMediumUpperBody?: boolean;
  isIntro?: boolean;
}): string | null {
  if (params.isMediumUpperBody || params.isIntro) return null;
  const text = (params.outfitText || "").trim();
  const hasExplicitShoe =
    HAS_EXPLICIT_FOOTWEAR_RE.test(text) && !EXPLICIT_NO_FOOTWEAR_RE.test(text);
  if (hasExplicitShoe) return null;

  if (
    !params.isOutdoorCustom &&
    /\b(pajamas?|pijama|loungewear|sleepwear|homewear|đồ\s*ngủ|mặc\s*nhà)\b/i.test(text)
  ) {
    return "FOOTWEAR FALLBACK (Reference 4 shows no shoes — STRICTLY NEVER barefoot): Pair naturally with clean soft cream knit ankle socks or minimalist neutral indoor house slippers suitable for an apartment room.";
  }

  if (
    /\b(jeans?|denim|cargo|hoodie|sweatshirt|t-?shirt|tee|tennis\s*skirt|sporty|athleisure|streetwear|quần\s*bò|quần\s*short|năng\s*động|thể\s*thao)\b/i.test(
      text
    )
  ) {
    return "FOOTWEAR FALLBACK (Reference 4 shows no shoes — STRICTLY NEVER barefoot): Pair naturally with clean minimalist off-white low-top leather sneakers with thin low-profile ankle socks (everyday Korean casual proportion, zero bulky soles) harmoniously matching the outfit palette.";
  }

  if (
    /\b(blazer|trousers?|slacks|suit|vest|office|tailored|wide[- ]leg\s*pants?|button[- ]down|sơ\s*mi|quần\s*âu|quần\s*tây|công\s*sở)\b/i.test(
      text
    )
  ) {
    return "FOOTWEAR FALLBACK (Reference 4 shows no shoes — STRICTLY NEVER barefoot): Pair naturally with clean minimalist neutral-beige or black matte leather pointed slingback heels or sleek block-heel Mary Janes (4–7cm heel, refined everyday proportions) matching the outfit tone.";
  }

  if (
    /\b(dress|floral|ruffle|lace|princess|coquette|babydoll|corset|tulle|chiffon|váy|đầm|tiểu\s*thư|bèo|ren|hoa\s*nhí)\b/i.test(
      text
    )
  ) {
    return "FOOTWEAR FALLBACK (Reference 4 shows no shoes — STRICTLY NEVER barefoot): Pair naturally with understated cream-beige or soft white pointed slingback heels or delicate heeled Mary Janes (4–7cm heel, clean matte finish, slender silhouette) harmoniously matching the outfit palette.";
  }

  return "FOOTWEAR FALLBACK (Reference 4 shows no shoes — STRICTLY NEVER barefoot): Pair naturally with understated Korean-minimalist cream or black heeled Mary Janes or pointed slingback heels (4–7cm heel, clean matte finish, slender silhouette) harmoniously matching the outfit's color palette.";
}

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
      "natural authentic skin finish matching Xu's true complexion with visible fine pores and real micro-texture (never overexposed, bleached, or porcelain-plastic)"
    )
    .replace(
      /\bglass[- ]skin\b/gi,
      "natural authentic skin with realistic fine pores and subtle daylight shading"
    )
    .replace(
      /\b(?:satin-matte\s+)?luminous\s+(?:fair-rosy\s+)?skin\b/gi,
      "authentic fair-rosy skin with realistic fine pores and soft natural daylight shading"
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
        .replace(/\bImage\s*3\b/gi, "Original Outfit Reference")
        .replace(/\bImage\s*4\b/gi, "KOC Full-Body Reference");
      lines.push(`- [${label} · ${item.score}%] ${cleaned}`);
    }
  }
  const bodyQa = qaReport.bodyProportionQa;
  // Strictly > 95% threshold: score <= 95 triggers body proportion repair
  if (bodyQa && bodyQa.score <= 95) {
    const bodyFix =
      bodyQa.fixPrompt?.trim() ||
      bodyQa.issues.join("; ").trim() ||
      "Restore Xu's exact 1m67/48kg head-to-body, shoulder, waist, torso, and leg proportions from KOC Full-Body Reference.";
    lines.push(
      `- [Body Proportions · ${bodyQa.score}% (target >95%)] ${bodyFix
        .replace(/\bImage\s*4\b/gi, "KOC Full-Body Reference")
        .replace(/\bImage\s*2\b/gi, "KOC Face Lock Reference")}`
    );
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
  backgroundImageUrl?: string | null;
  homeBackgroundUrls?: Array<string | null | undefined> | null;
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
    backgroundImageUrl,
    homeBackgroundUrls,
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
    (isIntro ? "bare_face" : campaignMakeupPresetId || "korean_cafe");
  const effNailId =
    scene.nailPresetId ||
    campaignNailPresetId ||
    lookbookConfig.nailPresetId ||
    "natural_clean";

  const hairMeta =
    KOC_HAIR_PRESETS.find((h) => h.id === effHairId) ?? KOC_HAIR_PRESETS[0];
  const makeupMeta =
    availableMakeups.find((m) => m.id === effMakeupId) ??
    availableMakeups.find((m) => m.id === "korean_cafe") ??
    availableMakeups[0];
  const nailDirective = resolveNailPresetDirective(effNailId);

  const heightCm = kocHeightCm || 167;
  const weightKg = kocWeightKg || 48;
  const resolvedName = kocName || "Xu";
  const isPhotoMode = isLookbookPhotoMode(lookbookConfig);
  const photoVibe = lookbookConfig.photoVibe ?? "natural_pretty";
  const isOutdoorCustom = isCustomUploadedBackground({
    backgroundType: lookbookConfig.backgroundType,
    backgroundImageUrl,
    homeBackgroundUrls,
  });
  const isDynamicOutdoorAngle =
    isOutdoorCustom && lookbookConfig.outdoorCameraMode === "dynamic_travel_angle";
  const isTemplateCloneLook =
    !isPhotoMode &&
    (lookbookConfig.actingMode ?? "template_clone") === "template_clone" &&
    !isIntro &&
    !scene.trendPresetId;
  const isPaperDollTemplateClone =
    isTemplateCloneLook && lookbookConfig.templateId === "paper_doll_match_cut";
  const resolvedBg =
    backgroundLabel || (isOutdoorCustom ? "Outdoor / Custom location" : "Locked room");

  const faceRef = resolveKocFaceRef({
    kocFaceUrl: "koc-face",
    makeupPreset: makeupMeta,
  });

  const refChecklist = isIntro
    ? [
        `1. KOC Face Lock photo (${resolvedName} front portrait — LOCKS 100% FACIAL IDENTITY${faceRef.isMakeupRef ? ` & "${faceRef.label}" makeup tone` : ""})`,
        `2. KOC Full-Body photo (${heightCm}cm / ${weightKg}kg — LOCKS 100% BODY PROPORTIONS: head-to-body, shoulders, waist, hip, torso, arms, legs & joint positions)`,
        roomAnchorUrl
          ? isOutdoorCustom
            ? `3. Look 1 Scene Anchor photo (LOCKS outdoor/custom environment, ground surface, natural ambient lighting & camera axis)`
            : `3. Look 1 Room Anchor photo (LOCKS room lighting, walls, walnut floor & camera axis)`
          : isOutdoorCustom
            ? `3. Outdoor / Custom Background photo ("${resolvedBg}" — LOCKS environment & ambient daylight)`
            : `3. Fixed Room Background photo ("${resolvedBg}" — LOCKS room architecture & daylight)`,
      ]
    : [
        `1. KOC Face Lock photo (${resolvedName} front portrait — LOCKS 100% FACIAL IDENTITY${faceRef.isMakeupRef ? ` & "${faceRef.label}" makeup tone` : ""})`,
        `2. KOC Full-Body photo (${heightCm}cm / ${weightKg}kg — LOCKS 100% BODY PROPORTIONS: head-to-body, head-to-shoulder, waist, hip, torso, arms, thighs, calves & elbow/wrist/knee/ankle alignment)`,
        !isLook1 && roomAnchorUrl
          ? isDynamicOutdoorAngle
            ? `3. Look 1 Scene Anchor photo (LOCKS SAME outdoor location, sky color, scenery & ambient daylight — shift camera angle/perspective naturally by 15–25° for "${scene.shotType}")`
            : isOutdoorCustom
              ? `3. Look 1 Scene Anchor photo (LOCKS outdoor/custom environment, ground line & ambient daylight)`
              : `3. Look 1 Room Anchor photo (LOCKS room architecture, floor line & daylight)`
          : isOutdoorCustom
            ? `3. Outdoor / Custom Background photo ("${resolvedBg}" — LOCKS environment & ambient daylight)`
            : `3. Fixed Room Background photo ("${resolvedBg}" — LOCKS room architecture & daylight)`,
        `4. Approved cropped outfit photo for ONLY this Look ("${assignedItem?.name || scene.title}" — LOCKS ONLY garments, footwear, bags & accessories; discard any model face/body)`,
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
  const compiledImagePromptDir = stripWardrobePositionTag(scene.imagePrompt);
  const hasCompiledImagePrompt = compiledImagePromptDir.length >= 30;
  const isMediumUpperBody =
    !isIntro &&
    (scene.framingEnum === "medium_upper_body" ||
      scene.trendPresetId === "closeup_hand_heart_dance");
  const footwearFallbackLine = resolveSmartFootwearFallbackDirective({
    outfitText: `${assignedItem?.name || ""} ${cleanVisualLock}`,
    isOutdoorCustom,
    isMediumUpperBody,
    isIntro,
  });
  const qaFixLines = buildConciseQaFixDirectives(qaReport);

  // Isolated clean ~320-400 word Prompt Compiler for TikTok Photo Carousel Lookbook ONLY.
  // Leaves Video Lookbook (outputMode !== "photo_carousel") 100% bit-for-bit untouched below.
  if (isPhotoMode && !isIntro) {
    const lookScenes = scenes.filter((s) => s.sceneRole !== "intro_bundle");
    const lookIdx = Math.max(
      0,
      lookScenes.findIndex((s) => s.sceneNumber === scene.sceneNumber)
    );
    const usedPoseIds = new Set<string>();
    let assigned: ReturnType<typeof assignPhotoDirectionForLook> | null = null;
    for (let i = 0; i <= lookIdx; i++) {
      const scAt = lookScenes[i];
      const itemAt = scAt
        ? findAssignedWardrobeItemForScene(scAt, scenes, stylingItems).item
        : assignedItem;
      const lockAt =
        stripWardrobePositionTag(itemAt?.englishVisualLock) ||
        stripWardrobePositionTag(scAt?.imagePrompt) ||
        cleanVisualLock;
      assigned = assignPhotoDirectionForLook({
        lookIndex: i,
        outfitText: `${itemAt?.name || scAt?.title || ""} ${lockAt}`,
        vibe: photoVibe,
        isOutdoor: isOutdoorCustom,
        usedPoseIds,
      });
    }
    const useRoomAnchor = Boolean(!isLook1 && roomAnchorUrl);
    const photoRefOwnership = [
      `- Reference 1 (KOC Face Lock — ${resolvedName}): Primary authority for facial identity${faceRef.isMakeupRef ? ` and "${faceRef.label}" makeup` : ""}.`,
      `- Reference 2 (KOC Full-Body Lock — ${heightCm}cm / ${weightKg}kg): Primary authority for underlying body geometry and proportions.`,
      useRoomAnchor
        ? `- Reference 3 (Look 1 ${isOutdoorCustom ? "Scene" : "Room"} Anchor — "${resolvedBg}"): Primary authority for environment, perspective, and lighting ONLY (ignore the person/outfit in Reference 3).`
        : `- Reference 3 (${isOutdoorCustom ? "Outdoor / Custom Background" : "Fixed Room Background"} — "${resolvedBg}"): Primary authority for environment, perspective, and lighting.`,
      `- Reference 4 (Cropped Outfit Photo — "${assignedItem?.name || scene.title}"): Primary authority for garments, footwear, bags, hair accessories, and jewelry ONLY (discard any model face, hair, skin tone, pose, and body from Reference 4).`,
    ];

    const makeupHairHeading = faceRef.isMakeupRef
      ? `Makeup (${makeupMeta?.name}, matching Reference 1)`
      : `Makeup (${makeupMeta?.name}, applied over Reference 1)`;

    return [
      `REFERENCE OWNERSHIP (SC-0${scene.sceneNumber} · ${scene.title} — 4 ATTACHED IMAGES):`,
      ...photoRefOwnership,
      ``,
      `FACE, SKIN, HAIR, MAKEUP & NAILS:`,
      `- Preserve Xu's exact facial identity from Reference 1: natural almond eyes, eyelid fold, eyebrows, nose bridge, lip shape, and natural jawline (never doll-like or beauty-filtered).`,
      `- Skin: authentic fair-rosy Vietnamese skin tone matched uniformly across face, neck, arms, hands, and legs with subtle natural pores and realistic ${isOutdoorCustom ? "outdoor" : "indoor"} daylight shading (raw candid iPhone look, no porcelain whitewash or plastic smoothing).`,
      `- ${makeupHairHeading}: ${softenGlassSkinDirective(makeupMeta?.englishDirective)}`,
      `- Hair (${hairMeta?.name}): ${hairMeta?.englishDirective}`,
      `- Nails: ${nailDirective}`,
      ``,
      `BODY PROPORTIONS (PRIMARY AUTHORITY: REFERENCE 2):`,
      buildPhotoLookbookBodyLockDirective({ heightCm, weightKg }),
      ``,
      `OUTFIT & ACCESSORIES (ONLY REFERENCE 4 — ZERO BLEED FROM OTHER LOOKS):`,
      `- ${cleanVisualLock}`,
      `- Reproduce every exact garment cut, fabric texture, color, footwear, bag, hair accessory, and jewelry detail shown in Reference 4.${footwearFallbackLine ? `\n- ${footwearFallbackLine}` : ""}`,
      qaFixLines.length > 0
        ? `\nPRIORITY QA CORRECTIONS (FIX FROM ORIGINAL 4 REFS):\n${qaFixLines.join("\n")}`
        : null,
      ``,
      `POSE & EXPRESSION (STILL PHOTO LOOKBOOK — DO NOT COPY STIFF MODEL STANCE FROM REFERENCE 4):`,
      assigned
        ? `- Pose (${assigned.pose.labelVi}): ${assigned.pose.poseEn}`
        : `- Pose: ${scene.actionDescription}`,
      assigned
        ? `- Expression (${assigned.expression.labelVi}): ${assigned.expression.expressionEn}`
        : `- Expression: ${extractSingleMomentExpressionForStill(scene.expressionAndGaze)}`,
      ``,
      `CAMERA, FRAMING & ENVIRONMENT (PRIMARY AUTHORITY: REFERENCE 3):`,
      buildPhotoLookbookCameraDirective({
        isOutdoorCustom,
        isDynamicOutdoorAngle,
        shotType: scene.shotType,
        cameraMovement: scene.cameraMovement,
        resolvedBg,
        useRoomAnchor,
      }),
      `- Realistic fabric creases, natural daylight, zero text or watermarks.`,
    ]
      .filter((l) => l !== null)
      .join("\n");
  }

  return [
    `=== GOOGLE FLOW 4-IMAGE REFERENCE CHECKLIST (SC-0${scene.sceneNumber} · ${scene.title}) ===`,
    ...refChecklist,
    ``,
    `=== NON-NEGOTIABLE 100% EXACT KOC FACE IDENTITY, PROPORTIONS, SKIN, HAIR, MAKEUP & NAILS LOCK (HIGHEST PRIORITY) ===`,
    `- EXACT FACE LOCK (ZERO DRIFT — ANTI-DOUYIN / ANTI-DOLL FACE): The woman in the output MUST be a 100% IDENTICAL, unmistakable match to Reference 1 (KOC Face Lock) and Reference 2 (${heightCm}cm / ${weightKg}kg). Preserve verbatim her EXACT natural almond eye shape (do NOT enlarge into round doll/anime/Douyin eyes), eyelid fold, eyebrow arch, natural nose bridge & soft tip, lip shape & fullness, softer natural jawline & chin (do NOT sharpen into an artificial pointy V-line chin), and hairline. Even when wearing a hat or standing at a full-body outdoor distance, keep her face 100% faithful to Reference 1 (never let hat brim shadows or Reference 4's model face alter her features).`,
    `- ${buildKocBodyProportionLockDirective({ heightCm, weightKg, context: "image" })}`,
    `- NATURAL REALISTIC SKIN TONE & UNRETOUCHED LIMB TEXTURE LOCK (RAW IPHONE LOOK): Preserve 100% of Xu's authentic natural fair-rosy Vietnamese skin tone from Reference 1 & Reference 2 UNIFORMLY matched across face, neck, collarbones, arms, hands, knees, and legs. Render unretouched real-human skin with visible fine pores, subtle natural skin grain, authentic wrist/knuckle/kneecap/ankle contours, and true ${isOutdoorCustom ? "natural outdoor ambient" : "room"} shading on thighs and arms (looks like a raw candid iPhone camera photo with zero beauty app). STRICTLY FORBIDDEN: bleached/overexposed pale whitewash, waxy/porcelain/plastic/airbrushed doll skin, smooth featureless legs or arms, added freckles/blemishes, Douyin whitening/smoothing filter, or copying the overly whitened skin tone of any model in Reference 4 (Outfit photo).`,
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
      : `=== SINGLE-LOOK OUTFIT & ACCESSORIES LOCK (100% ISOLATED — ZERO BLEED FROM OTHER LOOKS) ===\n- Dress KOC Xu ONLY in Reference 4 ("${assignedItem?.name || scene.title}"):\n- Visual Lock: ${cleanVisualLock}\n- STRICT DETAIL PRESERVATION: Reproduce EVERY exact dress/garment structure (neckline, straps/sleeves, bodice/corset/3D floral appliqués, ruffle tier count, lace texture, hemline length), exact sock ruffles/bows, exact shoe silhouette/hardware, bag, AND all visible hair accessories (clips/bows/floral pins/headbands) and jewelry (rings/necklaces/earrings/bracelets) shown in Reference 4.${footwearFallbackLine ? `\n- ${footwearFallbackLine}` : ""}`,
    qaFixLines.length > 0
      ? `\n=== PRIORITY QA CORRECTIONS (MUST FIX EVERY ITEM BELOW FROM ORIGINAL 4 REFS) ===\n${qaFixLines.join("\n")}`
      : null,
    ``,
    `=== FRAMING, CAMERA DISTANCE, POSE & ${isOutdoorCustom ? "SCENE ANCHOR" : "ROOM ANCHOR"} LOCK ===`,
    `- Shot / Framing: ${scene.shotType} (${scene.framingEnum || "full_body_centered"})${isDynamicOutdoorAngle && scene.cameraMovement ? ` · Camera Move Intent: ${scene.cameraMovement}` : ""}`,
    `- ${buildCameraFramingDirective({
      isOutdoorCustom,
      isDynamicOutdoorAngle,
      isIntroCloseup: isIntro && scene.framingEnum === "medium_closeup_intro",
      isMediumUpperBody,
      targetBodyHeightPercent:
        isPaperDollTemplateClone && !isOutdoorCustom ? 82 : undefined,
      shotType: scene.shotType,
      cameraMovement: scene.cameraMovement,
      resolvedBg,
      heightCm,
      weightKg,
    })}`,
    scene.trendPresetId
      ? `- ${buildTrendImageFramingDirective(scene.trendPresetId)}`
      : null,
    hasCompiledImagePrompt
      ? `- ${isPhotoMode ? "Compiled Editorial Photo Direction (Agent 03b)" : "Compiled Keyframe Start-Frame Direction (Agent 03b)"}: ${compiledImagePromptDir}`
      : null,
    isPhotoMode && !isIntro
      ? (() => {
          const lookScenes = scenes.filter((s) => s.sceneRole !== "intro_bundle");
          const lookIdx = Math.max(
            0,
            lookScenes.findIndex((s) => s.sceneNumber === scene.sceneNumber)
          );
          const usedPoseIds = new Set<string>();
          let assigned = null as ReturnType<
            typeof assignPhotoDirectionForLook
          > | null;
          for (let i = 0; i <= lookIdx; i++) {
            const scAt = lookScenes[i];
            const itemAt = scAt
              ? findAssignedWardrobeItemForScene(scAt, scenes, stylingItems).item
              : assignedItem;
            const lockAt =
              stripWardrobePositionTag(itemAt?.englishVisualLock) ||
              stripWardrobePositionTag(scAt?.imagePrompt) ||
              cleanVisualLock;
            assigned = assignPhotoDirectionForLook({
              lookIndex: i,
              outfitText: `${itemAt?.name || scAt?.title || ""} ${lockAt}`,
              vibe: photoVibe,
              isOutdoor: isOutdoorCustom,
              usedPoseIds,
            });
          }
          if (!assigned) return null;
          return buildPhotoLookbookPromptDirective({
            vibe: photoVibe,
            poseEn: assigned.pose.poseEn,
            expressionEn: assigned.expression.expressionEn,
          });
        })()
      : null,
    isTemplateCloneLook
      ? `- Action & Pose (Template Clone 1:1): ${isPaperDollTemplateClone ? `Stand front-facing centered on the exact X=50% vertical axis (${isOutdoorCustom ? "~70%" : "~80–82%"} frame height) with natural grounded poise and subtle garment/bag hand placement ONLY (ZERO 180° turns, ZERO stepping off-axis, ZERO back-turned poses).` : scene.actionDescription}`
      : `- Action & Pose: ${scene.actionDescription}`,
    !isPhotoMode && !isTemplateCloneLook && scene.actingPlan?.startFrameState
      ? `- Start-Frame Resumable Moment: ${scene.actingPlan.startFrameState}${scene.actingPlan.handOccupancy ? ` | Hands: ${scene.actingPlan.handOccupancy}` : ""} (grounded contact shadows, natural framing space for opening motion, hands holding only visible props).`
      : !isPhotoMode && !isTemplateCloneLook && scene.motionPlan?.startingPose
        ? `- Start-Frame Motion Readiness: ${scene.motionPlan.startingPose}${scene.motionPlan.gazeTarget ? `; gaze: ${scene.motionPlan.gazeTarget}` : ""} (clear weight-bearing foot with grounded contact shadows, natural framing space for opening motion, hands holding only visible props).`
        : null,
    isTemplateCloneLook
      ? `- Expression & Eye Gaze (Template Clone 1:1 Lock): Calm, cool, neutral minimalist editorial expression looking steadily into the lens with relaxed closed lips (STRICTLY ZERO open-tooth smile, ZERO wide grin, ZERO wink, ZERO pout, ZERO closed eyes, ZERO bashful/surprised acting).`
      : `- Expression & Eye Gaze (Single Capture Moment): ${extractSingleMomentExpressionForStill(scene.actingPlan?.initialExpression || scene.expressionAndGaze)}`,
    !isIntro && !isTemplateCloneLook
      ? `- ANTI-STIFFNESS & NATURAL CANDID POSE (CRITICAL — DO NOT CLONE PASSPORT/MANNEQUIN STANCE): Keep Xu's exact facial identity and centered ${isOutdoorCustom ? "standing spot" : "floor spot"}, but DO NOT copy a stiff straight-on standing pose or identical completed smile. Pose her NATURALLY at a resumable candid moment: ${scene.actingPlan?.bodyWeightShift || "relaxed contrapposto weight shift (one foot slightly forward, soft shoulder line)"}, natural asymmetric hand placement (${scene.actingPlan?.handOccupancy || "hands relaxed and asymmetric, touching only real visible garments/accessories"}), ${scene.actingPlan?.initialExpression || scene.expressionAndGaze?.trim() ? "expressing THIS scene's exact initial Expression & Eye Gaze above (never forcing a generic identical smile or camera stare)" : "calm lively eyes and unforced natural poise"}.${isLook1 ? ` Look 1 ${isOutdoorCustom ? "Scene Anchor locks ONLY the outdoor/custom environment" : "Room Anchor locks ONLY the room architecture"}, camera tripod distance & lighting — NEVER a stiff frozen body.` : ""}`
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
    `Raw unretouched candid 9:16 vertical iPhone 16 Pro photograph shot by a friend in natural daylight, authentic skin pores and realistic arm/hand/knee/leg contours (zero beauty-filter retouching, zero glossy magazine airbrushing), realistic fabric creases, grounded ${isOutdoorCustom ? "ground" : "floor"} contact shadows, ZERO text or watermarks.`,
  ]
    .filter((l) => l !== null)
    .join("\n");
}

export const REF40_USER_MANUAL_MARKER = "User Manual Direction (Preserved):";

const REF40_AUDIO_LINE_RE =
  /Quiet natural (?:outdoor atmosphere|room tone) and soft footsteps only,\s*0%\s*speech,\s*zero talking,\s*zero music\.?/i;

function stripUntouchedRef40SystemSegments(text: string): string {
  let body = text.trim();
  if (!body) return "";
  // Strip known untouched ref-40 camera header (both static tripod & dynamic travel variants)
  body = body.replace(
    /^Vertical 9:16 real-time 1\.0x(?:\s*\(\d+s\))?[^\n]*?(?:35mm perspective\.|(?=\s*A tall, slender young Vietnamese woman))\s*/i,
    ""
  );
  // Strip known untouched ref-40 subject sentence referencing Ingredient 1 & Ingredient 2
  body = body.replace(
    /^A tall, slender young Vietnamese woman \([^)]*\)[^\n]*?(?:Ingredient\s*1[\s\S]*?Ingredient\s*2|Ingredient\s*2[\s\S]*?Ingredient\s*1)[^.\n]*\.\s*/i,
    ""
  );
  // Strip ONLY untouched system 4-beat ref-40 timeline sentences (4s / 6s / 8s, legacy & V3)
  // so any beat whose wording was hand-edited by the user is 100% preserved.
  body = body.replace(
    /\b0\.0-(?:1\.2|1\.5|2\.0)s:\s*At everyday walking speed,\s*she steps (?:into frame from the (?:left|right) side along the pathway toward center frame|out from the open (?:left|right)(?: hallway)? doorway into center (?:hallway|room))[^.\n]*\.\s*/gi,
    ""
  );
  body = body.replace(
    /\b(?:1\.2-2\.6|1\.5-3\.5|2\.0-4\.8)s:\s*She pauses (?:facing forward )?in center frame to (?:show|reveal) the outfit silhouette,[^.\n]*\.\s*/gi,
    ""
  );
  body = body.replace(
    /\b(?:2\.6-3\.6|3\.5-5\.5|4\.8-7\.2)s:\s*She pivots (?:smoothly )?to her (?:left|right)[^.\n]*revealing the back drape and natural fabric movement as she walks (?:out toward the (?:left|right) side of the frame|back toward the (?:left|right)(?: hallway)? doorway)\.\s*/gi,
    ""
  );
  body = body.replace(
    /\b(?:3\.6-4\.0|5\.5-6\.0|7\.2-8\.0)s:\s*Natural exit momentum (?:clearing the left edge of the frame calmly|passing calmly back into the doorway) \(zero new pose\)\.\s*/gi,
    ""
  );
  // Strip any remaining system audio line
  body = body.replace(new RegExp(REF40_AUDIO_LINE_RE.source, "gi"), "");
  return body.replace(/\s{2,}/g, " ").trim();
}

/**
 * R04: Extracts full, untruncated user manual instructions from:
 * 1) A previously compiled ref-40 Ingredients prompt (containing REF40_USER_MANUAL_MARKER or legacy Custom direction:),
 * 2) A copied ref-40 Ingredients prompt where user appended notes directly after the audio line (no marker),
 * 3) A directly hand-edited ref-40 Ingredients prompt (stripping only untouched system header/timeline/audio boilerplate),
 * 4) A First-Frame compiled Section 5 containing `- User Manual Direction (Preserved): ...`, or
 * 5) Plain manual user prose.
 * Never truncates user content (no 260-char slice).
 */
export function extractManualContentFromRef40Ingredients(rawPrompt: string): string {
  const trimmed = (rawPrompt || "").trim();
  if (!trimmed) return "";

  const markerIdx = trimmed.indexOf(REF40_USER_MANUAL_MARKER);
  if (markerIdx !== -1) {
    const afterMarker = trimmed
      .slice(markerIdx + REF40_USER_MANUAL_MARKER.length)
      .trim();
    return afterMarker
      .replace(new RegExp(`\\n*${REF40_AUDIO_LINE_RE.source}\\s*$`, "i"), "")
      .trim();
  }

  const legacyCustomMatch = trimmed.match(
    /Custom direction:\s*([\s\S]*?)(?=\s+Quiet natural (?:outdoor atmosphere|room tone)|$)/i
  );
  if (legacyCustomMatch?.[1]?.trim()) {
    return legacyCustomMatch[1].trim();
  }

  // Case 2: Copied ref-40 Ingredients prompt with direct user note appended after the system audio line
  const audioMatch = trimmed.match(REF40_AUDIO_LINE_RE);
  if (audioMatch && typeof audioMatch.index === "number") {
    const beforeAudio = trimmed.slice(0, audioMatch.index).trim();
    const afterAudio = trimmed
      .slice(audioMatch.index + audioMatch[0].length)
      .trim();
    const customBefore = stripUntouchedRef40SystemSegments(beforeAudio);
    const combined = [customBefore, afterAudio].filter(Boolean).join("\n").trim();
    return combined;
  }

  // Case 3: Directly edited ref-40 Ingredients prompt without audio line
  const stripped = stripUntouchedRef40SystemSegments(trimmed);
  return stripped || trimmed;
}

export interface BuildRef40IngredientsVeoPromptParams {
  outfitSummary?: string | null;
  kocHeightCm?: number | null;
  kocWeightKg?: number | null;
  hairDirective?: string | null;
  makeupDirective?: string | null;
  roomLabel?: string | null;
  backgroundType?: LookbookBackgroundType;
  outdoorCameraMode?: LookbookOutdoorCameraMode;
  cameraAngleDirective?: string | null;
  clipSec?: 4 | 6 | 8;
  closedLipOnly?: boolean;
  actingMode?: ActingMode | null;
  actingPlan?: SceneActingPlan | null;
  expressionAndGaze?: string | null;
  actionDescription?: string | null;
  microActions?: string[] | null;
  hasBag?: boolean;
  customUserDirection?: string | null;
}

function sanitizeRef40Clause(text?: string | null, maxLen = 140): string {
  return (text || "")
    .replace(/\s+/g, " ")
    .replace(/\.+$/g, "")
    .trim()
    .slice(0, maxLen);
}

/**
 * Deterministic cinematic Veo 3 prompt exclusively for
 * Template 2 (`doorway_walk_editorial` / `ref-40`) using Google Flow's
 * `Ingredients to Video` mode (Ingredient 1 = outfit, Ingredient 2 = KOC face).
 * Preserves Ref-40's mandatory doorway/pathway walk-in -> center reveal -> left pivot exit
 * while carrying EACH Look's distinct choreography (`actingPlan`, `expressionAndGaze`,
 * `microActions`, `actingMode`) and 100% of untruncated manual user instructions (R04).
 */
export function buildRef40IngredientsVeoPrompt(
  params: BuildRef40IngredientsVeoPromptParams
): string {
  const heightCm = params.kocHeightCm || 167;
  const weightKg = params.kocWeightKg || 48;
  const clipSec: 4 | 6 | 8 = params.clipSec ?? 6;
  const isOutdoor = params.backgroundType === "outdoor_custom";
  const outfitTextRaw = params.outfitSummary?.trim() || "";
  const hasRealBag =
    params.hasBag ??
    /\b(?:bag|handbag|backpack|crossbody|tote|clutch|satchel|purse|túi|balo)\b/i.test(
      outfitTextRaw
    );
  const outfitLine = outfitTextRaw
    ? `wearing the exact full outfit from Ingredient 1 (${outfitTextRaw.slice(0, 140)})`
    : "wearing the exact full outfit and shoes from Ingredient 1";

  const presetDetails: string[] = [];
  if (params.hairDirective?.trim()) {
    presetDetails.push(`hair: ${params.hairDirective.trim().slice(0, 90)}`);
  }
  if (params.makeupDirective?.trim()) {
    presetDetails.push(
      `makeup: ${softenGlassSkinDirective(params.makeupDirective.trim()).slice(0, 90)}`
    );
  }
  const presetClause =
    presetDetails.length > 0 ? ` (${presetDetails.join("; ")})` : "";

  const plan = params.actingPlan ?? null;
  const entryGaze =
    sanitizeRef40Clause(plan?.initialExpression, 110) ||
    "eyes glancing briefly toward her step before lifting naturally";

  // Pick a Look-specific center gesture without inventing unlisted bags or props
  const rawCenterAction =
    sanitizeRef40Clause(plan?.primaryAction, 130) ||
    sanitizeRef40Clause(params.microActions?.[0], 110) ||
    (hasRealBag
      ? "one hand resting lightly on her bag strap while the free hand smooths the side seam"
      : "her free hand lightly smoothing the side seam or garment edge");
  const safeCenterAction =
    !hasRealBag && /\b(?:bag|handbag|strap|túi)\b/i.test(rawCenterAction)
      ? "her free hand lightly smoothing the garment edge or fabric drape"
      : rawCenterAction;

  const rawPeakExpr =
    sanitizeRef40Clause(plan?.peakExpression || plan?.reaction || params.expressionAndGaze, 120) ||
    "calm poised gaze";
  const expressionClause = params.closedLipOnly
    ? `${rawPeakExpr.replace(/\b(?:open-tooth|parted\s+lips)\b/gi, "closed-lip")} (lips stay naturally closed)`
    : rawPeakExpr;

  const weightClause =
    sanitizeRef40Clause(plan?.bodyWeightShift, 100) ||
    "settling naturally onto her supporting leg with soft shoulders";

  const modePacingHint =
    params.actingMode === "expressive_anti_ai"
      ? "overlapping her gaze, gesture, and expression naturally"
      : "keeping the calm effortless cadence of the reference";

  const exitLead =
    sanitizeRef40Clause(plan?.endingState, 120) ||
    "beginning to turn away smoothly before the expression fades";

  const manualBlock = params.customUserDirection?.trim()
    ? `\n${REF40_USER_MANUAL_MARKER} ${params.customUserDirection.trim()}`
    : "";

  const t =
    clipSec === 4
      ? { p1: "0.0-1.2s", p2: "1.2-2.6s", p3: "2.6-3.6s", p4: "3.6-4.0s" }
      : clipSec === 8
        ? { p1: "0.0-2.0s", p2: "2.0-4.8s", p3: "4.8-7.2s", p4: "7.2-8.0s" }
        : { p1: "0.0-1.5s", p2: "1.5-3.5s", p3: "3.5-5.5s", p4: "5.5-6.0s" };

  // Strict Ingredients role ordering: Ingredient 1 (outfit) BEFORE Ingredient 2 (face)
  const subjectLine = `A tall, slender young Vietnamese woman (${heightCm}cm, ${weightKg}kg, long proportional legs) ${outfitLine}, with the exact face from Ingredient 2${presetClause}.`;

  if (isOutdoor) {
    const isDynamic = params.outdoorCameraMode === "dynamic_travel_angle";
    const locationLine = params.roomLabel?.trim()
      ? `in a natural outdoor/custom fashion setting (${params.roomLabel.trim()}) matching the background reference with authentic ambient daylight and natural depth of field`
      : "in a natural outdoor fashion location matching the background reference with authentic ambient daylight and natural depth of field";
    const cameraLine = isDynamic
      ? params.cameraAngleDirective?.trim()
        ? `Vertical 9:16 real-time 1.0x (${clipSec}s) travel fashion lookbook shot ${locationLine}; ${params.cameraAngleDirective.trim()}`
        : `Vertical 9:16 real-time 1.0x (${clipSec}s) handheld travel fashion lookbook shot ${locationLine}, true-to-life 35mm perspective.`
      : `Vertical 9:16 real-time 1.0x (${clipSec}s) fashion lookbook shot on a locked eye-level static tripod ${locationLine} (zero handheld camera shake), true-to-life 35mm perspective.`;

    const core = [
      cameraLine,
      subjectLine,
      `${t.p1}: At everyday walking speed, she steps into frame from the left side along the pathway toward center frame, ${entryGaze}.`,
      `${t.p2}: She pauses in center frame to reveal the outfit silhouette, ${weightClause}, ${safeCenterAction} while showing ${expressionClause}, ${modePacingHint}.`,
      `${t.p3}: She pivots smoothly to her left (${exitLead}), revealing the back drape and natural fabric movement as she walks out toward the left side of the frame.`,
      `${t.p4}: Natural exit momentum clearing the left edge of the frame calmly (zero new pose).`,
      `Quiet natural outdoor atmosphere and soft footsteps only, 0% speech, zero talking, zero music.`,
    ].join(" ");
    return `${core}${manualBlock}`;
  }

  const roomLine = params.roomLabel?.trim()
    ? `in a bright minimalist apartment living room (${params.roomLabel.trim()}) with warm off-white walls, dark walnut wood flooring, and an open hallway doorway on the right`
    : "in a bright minimalist apartment living room with warm off-white walls, dark walnut wood flooring, and an open hallway doorway on the right";

  const core = [
    `Vertical 9:16 real-time 1.0x (${clipSec}s) fashion lookbook shot on a locked eye-level static tripod ${roomLine} (zero handheld shake, zero outdoor wind), soft natural morning daylight, true-to-life 35mm perspective.`,
    subjectLine,
    `${t.p1}: At everyday walking speed, she steps out from the open right hallway doorway into center room, ${entryGaze}.`,
    `${t.p2}: She pauses in center frame to reveal the outfit silhouette, ${weightClause}, ${safeCenterAction} while showing ${expressionClause}, ${modePacingHint}.`,
    `${t.p3}: She pivots smoothly to her right (${exitLead}), revealing the back drape and natural fabric movement as she walks back toward the right hallway doorway.`,
    `${t.p4}: Natural exit momentum passing calmly back into the doorway (zero new pose).`,
    `Quiet natural room tone and soft footsteps only, 0% speech, zero talking, zero music.`,
  ].join(" ");
  return `${core}${manualBlock}`;
}
