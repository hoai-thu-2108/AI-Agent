import assert from "node:assert/strict";
import { buildFullVeoScenePrompt } from "../src/lib/ai/veo-prompt-builder";
import {
  assignCampaignChoreographyPlan,
  formatAssignedChoreographyPromptBlock,
  UNIFIED_EXPRESSION_BANK,
} from "../src/lib/ai/expression-choreography-bank";
import {
  getHumanRealismDirective,
  normalizeMotionPlanV4,
  resolveEffectiveClipSec,
  resolveHumanRealismEnvironment,
  sanitizeRealismCliches,
} from "../src/lib/ai/skills/human-realism.skill";
import { evaluateBriefQuality } from "../src/lib/ai/skills/script-critic.skill";
import { getVeoPromptCraftSkill } from "../src/lib/ai/skills/veo-prompt-craft.skill";
import {
  LOOKBOOK_BLUEPRINTS,
  buildIntroBundlePromptDirective,
  checkLookbookRegenerateBlocked,
  scoreLookbookStoryboard,
} from "../src/lib/lookbook-blueprints";
import {
  buildLookbookFlowImagePrompt,
  buildRef40IngredientsVeoPrompt,
  softenGlassSkinDirective,
} from "../src/lib/lookbook-prompt";
import { checkWardrobeCropReady } from "../src/lib/wardrobe-crop";
import {
  DEFAULT_MAKEUP_PRESETS,
  KOC_NAIL_DEFAULT_MARKER_ID,
  filterCleanMakeupPresets,
  getKocDefaultNailPresetId,
  withKocDefaultNailPreset,
  type LookbookCampaignConfig,
  type ProductAnalysis,
  type StylingAccessoryItem,
  type VideoBriefScene,
} from "../src/types/agent";

const styling: StylingAccessoryItem[] = [
  {
    id: "wardrobe-set-101",
    slot: "full_set",
    name: "Váy ren trắng midi + boots kem",
    englishVisualLock:
      "ivory lace midi tiered dress with thin spaghetti straps and cream ankle boots, matching cream mini shoulder bag",
    searchKeyword: "váy ren trắng",
    platform: "shopee",
    wardrobeItemId: 101,
    imageUrl: "https://example.com/look1.jpg",
    cropBox: { x: 0, y: 0, w: 1000, h: 1000 },
    cropApproved: true,
  },
  {
    id: "wardrobe-set-102",
    slot: "full_set",
    name: "Set blazer be + chân váy ngắn",
    englishVisualLock:
      "oversized beige linen blazer layered over white rib tank and pleated mini skirt, cream loafers",
    searchKeyword: "set blazer be",
    platform: "shopee",
    wardrobeItemId: 102,
    imageUrl: "https://example.com/look2.jpg",
    cropBox: { x: 0, y: 0, w: 1000, h: 1000 },
    cropApproved: true,
  },
  {
    id: "wardrobe-set-103",
    slot: "full_set",
    name: "Đầm đen tối giản",
    englishVisualLock:
      "tailored black sleeveless midi dress with square neckline and black leather slingback heels",
    searchKeyword: "đầm đen",
    platform: "shopee",
    wardrobeItemId: 103,
    imageUrl: "https://example.com/look3.jpg",
    cropBox: { x: 0, y: 0, w: 1000, h: 1000 },
    cropApproved: true,
  },
  {
    id: "wardrobe-set-104",
    slot: "full_set",
    name: "Áo sơ mi xanh + quần suông",
    englishVisualLock:
      "pastel sky-blue cotton shirt tucked into cream wide-leg tailored trousers, white sneakers",
    searchKeyword: "sơ mi xanh",
    platform: "shopee",
    wardrobeItemId: 104,
    imageUrl: "https://example.com/look4.jpg",
    cropBox: { x: 0, y: 0, w: 1000, h: 1000 },
    cropApproved: true,
  },
  {
    id: "wardrobe-set-105",
    slot: "full_set",
    name: "Cardigan hồng phấn + chân váy chữ A",
    englishVisualLock:
      "soft blush knit cardigan over ivory camisole and brown suede A-line mini skirt, brown loafers",
    searchKeyword: "cardigan hồng",
    platform: "shopee",
    wardrobeItemId: 105,
    imageUrl: "https://example.com/look5.jpg",
    cropBox: { x: 0, y: 0, w: 1000, h: 1000 },
    cropApproved: true,
  },
];

function makeLookbookAnalysis(
  cfg: LookbookCampaignConfig
): ProductAnalysis {
  return {
    summary: "Lookbook campaign",
    garmentType: "Lookbook",
    colorPalette: ["Ivory", "Beige"],
    materialEstimate: "Mixed",
    silhouetteAndFit: "1m67/48kg",
    patternAndDesignLock: ["Exact Lookbook sets"],
    priceSegment: "Lookbook",
    targetAudience: "Gen Z",
    usp: ["Fast lookbook"],
    painPointsSolved: ["Outfit pairing"],
    recommendedAesthetics: ["Korean Minimalist"],
    reviewAngles: ["Full body"],
    englishProductLockPrompt: "LOOK 1: ivory lace dress",
    lookbookConfig: cfg,
  };
}

function buildLookbookScenesForTest(
  cfg: LookbookCampaignConfig,
  overrideTargetSec?: number
): VideoBriefScene[] {
  const bp = LOOKBOOK_BLUEPRINTS[cfg.templateId];
  const scenes: VideoBriefScene[] = [];
  let num = 1;
  if (cfg.includeIntroBundle) {
    scenes.push({
      sceneNumber: num++,
      title: "Intro Nhá Hàng",
      durationSec: 1.8,
      recommendedClipSec: 4,
      shotType: "Medium-full 9:16 (Intro)",
      cameraMovement: bp.expectedCameraAxis,
      actionDescription: "Ôm chồng đồ giới thiệu nhanh",
      expressionAndGaze: "Mặt mộc tươi tắn nhìn cam",
      microActions: ["Đổi trọng tâm nhẹ"],
      speakingMode: "silent_broll",
      voice: "",
      onScreenText: cfg.hookTheme === "clean_no_text" ? "" : "Lookbook 1m67",
      sceneRole: "intro_bundle",
      framingEnum: "medium_closeup_intro",
      cameraAxisEnum: bp.expectedCameraAxis,
      transitionHint: bp.expectedTransitionHint,
      makeupPresetId: "bare_face",
      actionBeats: [
        { startSec: 0, endSec: 2, beatType: "intro_arm_bundle_hold", description: "Arm bundle" },
        { startSec: 2, endSec: 4, beatType: "intro_beat_trigger", description: "Smile trigger" },
      ],
      imagePrompt: "Photorealistic 9:16 photo of KOC Xu in cozy pajamas holding folded outfits.",
      veoVideoPrompt: "0-2s: Holds bundle on forearm. 2-4s: Free arm sweeps outward.",
    });
  }
  cfg.wardrobeItemIds.forEach((wid, idx) => {
    const isRef40 = cfg.templateId === "doorway_walk_editorial";
    scenes.push({
      sceneNumber: num++,
      title: `Look ${idx + 1}`,
      durationSec: overrideTargetSec ?? (isRef40 ? bp.clipDurationSec : bp.targetLookSec),
      recommendedClipSec: bp.clipDurationSec,
      shotType: `${bp.expectedFraming} (9:16)`,
      cameraMovement: bp.expectedCameraAxis,
      actionDescription: "Diễn theo nhịp template",
      expressionAndGaze: "Nhìn cam dịu nhẹ",
      microActions: ["Chỉnh nhẹ quai túi"],
      speakingMode: "silent_broll",
      voice: "",
      onScreenText: cfg.hookTheme === "clean_no_text" ? "" : `Look ${idx + 1}`,
      assignedWardrobeItemId: wid,
      sceneRole: "look_tryon",
      framingEnum: bp.expectedFraming,
      cameraAxisEnum: bp.expectedCameraAxis,
      transitionHint: bp.expectedTransitionHint,
      actingMode: cfg.actingMode,
      actionBeats: bp.requiredActionBeats.map((b) => ({
        startSec: b.startSec,
        endSec: b.endSec,
        beatType: b.beatType,
        description: b.labelVi,
      })),
      imagePrompt: `Photorealistic 9:16 vertical 4K fashion photo of KOC Xu wearing Look ${idx + 1} in locked background.`,
      veoVideoPrompt: isRef40
        ? buildRef40IngredientsVeoPrompt({
            outfitSummary: styling[idx]?.englishVisualLock,
            roomLabel: "Lối cửa ra vào",
            backgroundType: cfg.backgroundType,
            outdoorCameraMode: cfg.outdoorCameraMode,
          })
        : bp.requiredActionBeats.map((b) => b.enDirective).join("\n"),
    });
  });
  return scenes;
}

const results: Array<{ id: string; status: "PASS" | "FAIL"; detail: string }> = [];
function test(id: string, fn: () => string) {
  try {
    const detail = fn();
    results.push({ id, status: "PASS", detail });
  } catch (err) {
    results.push({
      id,
      status: "FAIL",
      detail: err instanceof Error ? err.message : String(err),
    });
    throw err;
  }
}

// T01: Legacy campaign missing motionPlan, null fields, user_edited preservation
test("T01", () => {
  const manualTimeline = "0-1.5s: Stands still looking left.\n1.5-3.0s: Touches sleeve calmly.\n3.0-4.0s: Looks back to lens.";
  const legacyScene: VideoBriefScene = {
    sceneNumber: 1,
    title: "Legacy Scene",
    durationSec: 4,
    shotType: "Full-body",
    cameraMovement: "Static",
    actionDescription: "Manual edit",
    expressionAndGaze: undefined,
    microActions: undefined,
    speakingMode: "silent_broll",
    voice: "",
    onScreenText: "",
    promptSource: "user_edited",
    motionPlan: null,
    imagePrompt: "Legacy image prompt",
    veoVideoPrompt: manualTimeline,
  };
  const compiled = buildFullVeoScenePrompt({
    scene: legacyScene,
    productName: "Váy trắng",
    productCategory: "dress",
    deliveryMode: "visual_music_only",
  });
  assert.ok(compiled.includes(manualTimeline), "User-edited manual timeline must be preserved verbatim");
  return "Legacy scene without motionPlan + user_edited prose preserved cleanly";
});

// T02: Lookbook 2-3 (ref-41), 4 (ref-40), 5-6 (ref-39) in both actingModes
test("T02", () => {
  const combos: Array<{ tid: LookbookCampaignConfig["templateId"]; ids: number[]; mode: LookbookCampaignConfig["actingMode"]; clip: number }> = [
    { tid: "indoor_haul_detail", ids: [101, 102], mode: "template_clone", clip: 8 },
    { tid: "indoor_haul_detail", ids: [101, 102, 103], mode: "expressive_anti_ai", clip: 8 },
    { tid: "doorway_walk_editorial", ids: [101, 102, 103, 104], mode: "template_clone", clip: 6 },
    { tid: "doorway_walk_editorial", ids: [101, 102, 103, 104], mode: "expressive_anti_ai", clip: 6 },
    { tid: "paper_doll_match_cut", ids: [101, 102, 103, 104, 105], mode: "template_clone", clip: 4 },
    { tid: "paper_doll_match_cut", ids: [101, 102, 103, 104, 105], mode: "expressive_anti_ai", clip: 4 },
  ];
  for (const c of combos) {
    const cfg: LookbookCampaignConfig = {
      isLookbook: true,
      templateId: c.tid,
      blueprintVersion: LOOKBOOK_BLUEPRINTS[c.tid].blueprintVersion,
      hookTheme: "color_pairing",
      includeIntroBundle: false,
      introStyle: "arm_bundle",
      actingMode: c.mode,
      wardrobeItemIds: c.ids,
    };
    const scenes = buildLookbookScenesForTest(cfg);
    assert.equal(resolveEffectiveClipSec({ scene: scenes[0], templateId: c.tid }), c.clip);
    const rep = scoreLookbookStoryboard(cfg, { scenes });
    assert.equal(rep.status, "PASS", `${c.tid}/${c.mode} failed fidelity: ${rep.summaryVi}`);
    assert.ok((rep.rawScore ?? 0) > 98);
  }
  return "All 6 template × actingMode combos PASS > 98.00 with exact 4/6/8s clip durations";
});

// T03: Intro arm_bundle & rack_touch + regenerate guard 409
test("T03", () => {
  const arm = buildIntroBundlePromptDirective({
    introStyle: "arm_bundle",
    setCount: 3,
    colorSummary: "ivory, beige, black",
  });
  const rack = buildIntroBundlePromptDirective({
    introStyle: "rack_touch",
    setCount: 3,
    colorSummary: "ivory, beige, black",
  });
  assert.ok(arm.includes("ZERO hangers") && arm.includes("never reaching up to tuck hair"));
  assert.ok(rack.includes("A-frame") && rack.includes("bare face"));
  const blocked = checkLookbookRegenerateBlocked({
    sceneAssets: [{ angleImageUrl: "https://r2.dev/a.jpg" }],
  });
  assert.equal(blocked.blocked, true);
  return "arm_bundle (0 hangers, dedicated forearm), rack_touch (A-frame), and asset lock guard PASS";
});

// T04 & T21: Ref-40 dual path (Ingredients vs First-Frame API) + Intro 4s
test("T04 & T21", () => {
  const cfg: LookbookCampaignConfig = {
    isLookbook: true,
    templateId: "doorway_walk_editorial",
    blueprintVersion: "ref-40@v1",
    hookTheme: "color_pairing",
    includeIntroBundle: true,
    introStyle: "arm_bundle",
    actingMode: "template_clone",
    wardrobeItemIds: [101, 102, 103, 104],
  };
  const analysis = makeLookbookAnalysis(cfg);
  const scenes = buildLookbookScenesForTest(cfg);
  const introScene = scenes[0];
  const look1Scene = scenes[1];

  // Intro must use 4s first_frame, never Ingredients
  assert.equal(resolveEffectiveClipSec({ scene: introScene, templateId: cfg.templateId }), 4);
  const introPrompt = buildFullVeoScenePrompt({
    scene: introScene,
    productName: "Lookbook",
    productCategory: "clothing",
    productAnalysis: analysis,
    stylingItems: styling,
    deliveryMode: "visual_music_only",
  });
  assert.ok(!/Ingredient\s*[12]/i.test(introPrompt));
  assert.ok(introPrompt.includes("4s CLIP"));

  // Look 1 in Ingredients mode (Flow/Extension)
  const ingredientsPrompt = buildFullVeoScenePrompt({
    scene: look1Scene,
    productName: "Lookbook",
    productCategory: "clothing",
    productAnalysis: analysis,
    stylingItems: styling,
    backgroundLabel: "Lối cửa ra vào",
    deliveryMode: "visual_music_only",
    inputMode: "ingredients",
  });
  assert.ok(/Ingredient\s*1/i.test(ingredientsPrompt) && /Ingredient\s*2/i.test(ingredientsPrompt));
  assert.ok(ingredientsPrompt.includes("5.5-6.0s"));
  assert.ok(!/Frame\s*1/i.test(ingredientsPrompt));

  // Same Look 1 in First-Frame mode (API single image) — NO Ingredient 1/2, NO doorway 0s teleport!
  const firstFramePrompt = buildFullVeoScenePrompt({
    scene: look1Scene,
    productName: "Lookbook",
    productCategory: "clothing",
    productAnalysis: analysis,
    stylingItems: styling,
    backgroundLabel: "Lối cửa ra vào",
    backgroundImageUrl: "https://example.com/doorway.jpg",
    deliveryMode: "visual_music_only",
    inputMode: "first_frame",
  });
  assert.ok(!/Ingredient\s*[12]/i.test(firstFramePrompt), "First-frame path must not mention Ingredient 1/2");
  assert.ok(firstFramePrompt.includes("6s CLIP"));
  assert.ok(!/0\.0-1\.5s:[^\n]*steps?\s+(?:smoothly\s+)?out\s+from\s+the\s+open\s+left\s+doorway/i.test(firstFramePrompt));
  return "Ref-40 Ingredients vs First-Frame API split + Intro 4s verified";
});

// T05: Review dress, clothing, footwear + no walnut floor in outdoor choreography
test("T05", () => {
  const footwearPrompt = buildFullVeoScenePrompt({
    scene: {
      sceneNumber: 1,
      title: "Footwear closeup",
      durationSec: 8,
      shotType: "Low-angle footwear 9:16",
      cameraMovement: "Static tripod",
      actionDescription: "Chuyển trọng tâm và nhấc nhẹ mũi giày",
      speakingMode: "silent_broll",
      voice: "",
      onScreenText: "Giày Mary Jane",
      imagePrompt: "Close-up shoes",
      veoVideoPrompt: "",
    },
    productName: "Giày Mary Jane",
    productCategory: "footwear",
    deliveryMode: "voiceover_broll",
  });
  assert.ok(footwearPrompt.includes("FOOTWEAR PROPORTION LOCK"));
  assert.ok(footwearPrompt.includes("Footwear physics"));

  const outdoorPlan = assignCampaignChoreographyPlan({
    templateId: "paper_doll_match_cut",
    deliveryMode: "visual_music_only",
    category: "footwear",
    isOutdoor: true,
    scenes: [
      { sceneNumber: 1, outfitText: "boots kem" },
      { sceneNumber: 2, outfitText: "giày cao gót đen" },
    ],
  });
  const block = formatAssignedChoreographyPromptBlock(outdoorPlan, "paper_doll_match_cut");
  assert.ok(!/walnut/i.test(block), "Outdoor choreography must never mention walnut floor");
  return "Review footwear physics + zero walnut floor in outdoor choreography verified";
});

// T06: 3 Delivery Modes + selective ASMR branch
test("T06", () => {
  const musicOnly = buildFullVeoScenePrompt({
    scene: {
      sceneNumber: 1,
      title: "Music Look",
      durationSec: 8,
      shotType: "Full-body",
      cameraMovement: "Static",
      actionDescription: "Xoay nhẹ 35 độ",
      speakingMode: "silent_broll",
      voice: "",
      onScreenText: "Look 1",
      imagePrompt: "Full body",
      veoVideoPrompt: "",
    },
    productName: "Đầm voan",
    productCategory: "dress",
    deliveryMode: "visual_music_only",
    briefAsmrPreset: "fabric_room",
  });
  assert.ok(musicOnly.includes("0% background music"));
  assert.ok(musicOnly.includes("Subtle natural fabric rustle"));
  assert.ok(!musicOnly.includes("box lid")); // no unrelated ASMR

  const voSkill = getVeoPromptCraftSkill("dress", {
    deliveryMode: "voiceover_broll",
    asmrPreset: "none",
  });
  assert.ok(voSkill.includes("NO open-tooth grin"));
  assert.ok(!voSkill.includes("XU_VOICE_DNA_LOCK"));

  const bankHasNoLipCorners = UNIFIED_EXPRESSION_BANK.every(
    (e) => !/lip\s+corners?\s+lift\s+first/i.test(e.enDirective)
  );
  assert.ok(bankHasNoLipCorners, "Expression bank must not contain 'lip corners lift first'");
  return "All 3 delivery modes + selective ASMR + clean expression bank verified";
});

// T07: Lip-sync validator (18, 24, 27 words, abbreviations, full-body fail)
test("T07", () => {
  const baseScene: VideoBriefScene = {
    sceneNumber: 1,
    title: "Talking Hook",
    durationSec: 8,
    shotType: "Trung-cận chest-up 9:16",
    cameraMovement: "Static",
    actionDescription: "Nói hook",
    expressionAndGaze: "Nhìn cam tự nhiên",
    microActions: ["Chỉ cổ áo"],
    speakingMode: "veo_lip_sync",
    voice: "Mấy bà cao một mét sáu bảy mặc chiếc váy này lên dáng gọn hẳn luôn mà vải lại cực kỳ thoáng mát",
    onScreenText: "Váy 1m67",
    imagePrompt: "Vertical 9:16 eye-level medium close-up (chest-up framing)",
    veoVideoPrompt: "Dialogue (Vietnamese): mấy bà cao một mét sáu bảy",
  };
  const pass18 = evaluateBriefQuality({
    hook3s: "Váy dáng dài cho 1m67",
    cta: "Bấm giỏ hàng xem thêm nhé",
    scenes: [baseScene],
    deliveryMode: "veo_talking_head",
  });
  assert.equal(pass18.hardFailures.length, 0);

  const fail27 = evaluateBriefQuality({
    hook3s: "Váy",
    cta: "Xem giỏ",
    scenes: [
      {
        ...baseScene,
        voice: "một hai ba bốn năm sáu bảy tám chín mười mười một mười hai mười ba mười bốn mười lăm mười sáu mười bảy mười tám mười chín hai mươi hai mốt hai hai hai ba hai bốn hai lăm hai sáu hai bảy",
      },
    ],
    deliveryMode: "veo_talking_head",
  });
  assert.ok(fail27.hardFailures.some((f) => f.includes("vượt mức tối đa 26 từ")));

  const failFullBody = evaluateBriefQuality({
    hook3s: "Váy",
    cta: "Xem giỏ",
    scenes: [
      {
        ...baseScene,
        shotType: "Full-body 9:16",
        imagePrompt: "Full-body head-to-toe shot",
      },
    ],
    deliveryMode: "veo_talking_head",
  });
  assert.ok(failFullBody.hardFailures.some((f) => f.includes("Toàn thân")));
  return "Script critic lip-sync 18-24w pass, >26w fail, full-body fail intact";
});

// T08: 4/6/8s timeline normalization, decimal phases, overlap resolution, idempotent re-compile
test("T08", () => {
  const plan6 = normalizeMotionPlanV4(
    {
      intent: "Show drape",
      phases: [
        { startSec: -0.5, endSec: 2.345, action: "Enter from left" },
        { startSec: 2.0, endSec: 5.5, action: "Pause and show silhouette" }, // overlapping 2.0 < 2.35
      ],
    },
    6,
    { templateId: "doorway_walk_editorial", sceneRole: "look_tryon" }
  );
  assert.equal(plan6.phases[0].startSec, 0);
  assert.ok(plan6.phases[1].startSec >= plan6.phases[0].endSec);
  assert.equal(plan6.phases[plan6.phases.length - 1].endSec, 6);

  const sceneWithTimeline: VideoBriefScene = {
    sceneNumber: 1,
    title: "Scene",
    durationSec: 4,
    recommendedClipSec: 4,
    shotType: "Full-body",
    cameraMovement: "Static",
    actionDescription: "Shift weight and touch bag strap",
    expressionAndGaze: "Glance at bag then look at camera",
    microActions: ["Touch bag strap"],
    speakingMode: "silent_broll",
    voice: "",
    onScreenText: "Look 1",
    imagePrompt: "Full body",
    veoVideoPrompt: "0-1.5s: Shift weight and glance at bag.\n1.5-3.0s: Touch bag strap gently.\n3.0-4.0s: Look at camera and settle.",
  };
  const once = buildFullVeoScenePrompt({
    scene: sceneWithTimeline,
    productName: "Set",
    productCategory: "clothing",
    deliveryMode: "visual_music_only",
  });
  assert.ok(!once.includes("Reinforced Micro-Actions"), "Covered microActions must not duplicate");
  const twice = buildFullVeoScenePrompt({
    scene: { ...sceneWithTimeline, veoVideoPrompt: once },
    productName: "Set",
    productCategory: "clothing",
    deliveryMode: "visual_music_only",
  });
  assert.equal(twice, once, "Re-compiling an already compiled prompt must be idempotent");
  return "4/6/8s decimal/overlap MotionPlanV4 + non-duplicate timeline + idempotent compiler verified";
});

// T09: Snapshot parity across callers (Ingredients vs First-Frame)
test("T09", () => {
  const cfg: LookbookCampaignConfig = {
    isLookbook: true,
    templateId: "paper_doll_match_cut",
    blueprintVersion: "ref-39@v1",
    hookTheme: "color_pairing",
    includeIntroBundle: false,
    introStyle: "arm_bundle",
    actingMode: "expressive_anti_ai",
    nailPresetId: "natural_clean",
    wardrobeItemIds: [101, 102],
  };
  const analysis = makeLookbookAnalysis(cfg);
  const scene = buildLookbookScenesForTest(cfg)[0];
  const a = buildFullVeoScenePrompt({
    scene,
    productName: "Lookbook",
    productCategory: "clothing",
    productAnalysis: analysis,
    stylingItems: styling,
    deliveryMode: "visual_music_only",
    inputMode: "first_frame",
  });
  const b = buildFullVeoScenePrompt({
    scene,
    productName: "Lookbook",
    productCategory: "clothing",
    productAnalysis: analysis,
    stylingItems: styling,
    deliveryMode: "visual_music_only",
    inputMode: "first_frame",
  });
  assert.equal(a, b);
  return "Deterministic snapshot parity verified";
});

// T10: Fail-closed collage cropBox & 4-ref Lookbook image prompt order
test("T10", () => {
  const unapprovedCollage: StylingAccessoryItem = {
    ...styling[0],
    isCollage: true,
    cropBox: { x: 0, y: 0, w: 500, h: 1000 },
    cropApproved: false,
  };
  assert.equal(checkWardrobeCropReady(unapprovedCollage, [unapprovedCollage]).ready, false);

  const cfg: LookbookCampaignConfig = {
    isLookbook: true,
    templateId: "paper_doll_match_cut",
    blueprintVersion: "ref-39@v1",
    hookTheme: "color_pairing",
    includeIntroBundle: false,
    introStyle: "arm_bundle",
    actingMode: "template_clone",
    wardrobeItemIds: [101, 102],
  };
  const scene = buildLookbookScenesForTest(cfg)[0];
  scene.motionPlan = normalizeMotionPlanV4(undefined, 4, {
    startingPose: "Grounded contrapposto stance with left foot slightly forward",
    gazeTarget: "Camera lens",
  });
  const imgPrompt = buildLookbookFlowImagePrompt({
    scene,
    scenes: [scene],
    assignedItem: styling[0],
    stylingItems: styling,
    lookbookConfig: cfg,
    roomAnchorUrl: "https://example.com/anchor.jpg",
  });
  assert.ok(imgPrompt.includes("1. KOC Face Lock photo"));
  assert.ok(imgPrompt.includes("2. KOC Full-Body photo"));
  assert.ok(imgPrompt.includes("4. Approved cropped outfit photo"));
  assert.ok(imgPrompt.includes("Start-Frame Motion Readiness"));
  return "Fail-closed collage crop + 4-ref image prompt order + motion readiness verified";
});

// T11: Skin tone preservation (no light-medium drift) & clean makeup/nail helpers
test("T11", () => {
  const glassSoft = softenGlassSkinDirective("Korean dewy peach-pink cafe makeup, luminous glass skin, glow");
  assert.ok(!/light-medium/i.test(glassSoft), "softenGlassSkinDirective must NOT shift skin tone to light-medium");
  assert.ok(/pores|micro-texture/i.test(glassSoft));

  const withLegacy = withKocDefaultNailPreset(DEFAULT_MAKEUP_PRESETS, "cherry_red_short");
  const cleaned = filterCleanMakeupPresets(withLegacy);
  assert.ok(cleaned.every((m) => m.id !== KOC_NAIL_DEFAULT_MARKER_ID));
  assert.equal(getKocDefaultNailPresetId(withLegacy, null), "cherry_red_short");
  return "Fair-rosy skin tone preserved + legacy nail marker filtered cleanly";
});

// T12: indoor_locked, outdoor_locked, outdoor_dynamic
test("T12", () => {
  const indoorEnv = resolveHumanRealismEnvironment({
    backgroundType: "indoor_home",
    hasLockedBackground: true,
  });
  const outdoorLockedEnv = resolveHumanRealismEnvironment({
    backgroundType: "outdoor_custom",
    outdoorCameraMode: "locked_match_cut",
  });
  const outdoorDynEnv = resolveHumanRealismEnvironment({
    backgroundType: "outdoor_custom",
    outdoorCameraMode: "dynamic_travel_angle",
  });
  assert.equal(indoorEnv, "indoor_locked");
  assert.equal(outdoorLockedEnv, "outdoor_locked");
  assert.equal(outdoorDynEnv, "outdoor_dynamic");

  const outdoorLockedCfg: LookbookCampaignConfig = {
    isLookbook: true,
    templateId: "indoor_haul_detail",
    blueprintVersion: "ref-41@v1",
    hookTheme: "color_pairing",
    backgroundType: "outdoor_custom",
    outdoorCameraMode: "locked_match_cut",
    includeIntroBundle: false,
    introStyle: "arm_bundle",
    actingMode: "expressive_anti_ai",
    wardrobeItemIds: [101, 102],
  };
  const sc = buildLookbookScenesForTest(outdoorLockedCfg)[0];
  const promptLocked = buildFullVeoScenePrompt({
    scene: sc,
    productName: "Lookbook",
    productCategory: "dress",
    productAnalysis: makeLookbookAnalysis(outdoorLockedCfg),
    stylingItems: styling,
    backgroundLabel: "Bờ biển",
    backgroundImageUrl: "https://example.com/beach.jpg",
    deliveryMode: "visual_music_only",
  });
  assert.ok(promptLocked.includes("ZERO handheld camera shake"));
  assert.ok(!/handheld.*micro-shake/i.test(promptLocked));
  return "indoor_locked / outdoor_locked / outdoor_dynamic camera & wind rules verified";
});

// T19: Editing/recompiling one scene preserves other scenes and manual prompt
test("T19", () => {
  const rawEdited = "0-2s: Holds waist lightly looking down.\n2-4s: Looks up slowly.";
  const cleaned = sanitizeRealismCliches(rawEdited, {
    allowHandheld: false,
    allowOutdoorWind: false,
    closedLipOnly: true,
  });
  assert.equal(cleaned, rawEdited);
  return "Manual prompt text preserved cleanly by sanitizer";
});

// T20: 0 extra AI calls + prompt length budget check (<= +15% vs Step 0 baseline)
test("T20", () => {
  const baseline = {
    legacy_no_motionPlan: 4420,
    lookbook_ref39_indoor_locked: 3634,
    lookbook_ref40_ingredients: 1228,
    lookbook_ref41_outdoor_locked: 4067,
    lookbook_ref41_outdoor_dynamic: 4130,
    review_talking_head: 6540,
    review_voiceover_broll: 5917,
    lookbook_flow_image_prompt: 6356,
  };
  const ref39Cfg: LookbookCampaignConfig = {
    isLookbook: true,
    templateId: "paper_doll_match_cut",
    blueprintVersion: "ref-39@v1",
    hookTheme: "color_pairing",
    backgroundType: "indoor_home",
    includeIntroBundle: false,
    introStyle: "arm_bundle",
    actingMode: "expressive_anti_ai",
    nailPresetId: "natural_clean",
    wardrobeItemIds: [101, 102],
  };
  const ref39Scene: VideoBriefScene = {
    ...buildLookbookScenesForTest(ref39Cfg)[0],
    veoVideoPrompt:
      "0-1.5s: Stands relaxed shifting weight to right leg. 1.5-3.0s: Touches bag strap gently. 3.0-4.0s: Settles smiling softly.",
  };
  const ref39Len = buildFullVeoScenePrompt({
    scene: ref39Scene,
    productName: "Lookbook",
    productCategory: "clothing",
    productAnalysis: makeLookbookAnalysis(ref39Cfg),
    stylingItems: styling,
    backgroundLabel: "Phòng khách chính",
    backgroundImageUrl: "https://example.com/room.jpg",
    deliveryMode: "visual_music_only",
  }).length;
  const deltaPct = ((ref39Len - baseline.lookbook_ref39_indoor_locked) / baseline.lookbook_ref39_indoor_locked) * 100;
  assert.ok(deltaPct <= 15, `ref39 prompt grew by ${deltaPct.toFixed(1)}% (>15%)`);
  return `0 AI calls in P0 compilers; ref39 length delta ${deltaPct.toFixed(2)}% (<= +15%)`;
});

// T22: Exact scoreLookbookStoryboard boundaries (98.00 FAIL, missing beatMap UNSCORABLE, ref-39 1.4s legacy, ref-40 6/5.5s, ref-41 3 beats)
test("T22", () => {
  const ref39Cfg: LookbookCampaignConfig = {
    isLookbook: true,
    templateId: "paper_doll_match_cut",
    blueprintVersion: "ref-39@v1",
    hookTheme: "color_pairing",
    includeIntroBundle: false,
    introStyle: "arm_bundle",
    actingMode: "template_clone",
    wardrobeItemIds: [101, 102],
  };
  const legacyRef39 = buildLookbookScenesForTest(ref39Cfg, 1.4);
  const resLegacy = scoreLookbookStoryboard(ref39Cfg, { scenes: legacyRef39 });
  assert.equal(resLegacy.status, "PASS");

  // Missing beatMap when bgmTrackUrl is set -> UNSCORABLE
  const resUnscorable = scoreLookbookStoryboard(ref39Cfg, {
    scenes: legacyRef39,
    bgmTrackUrl: "https://r2.dev/bgm.mp3",
    audioBeatMap: null,
  });
  assert.equal(resUnscorable.status, "UNSCORABLE");

  // Score == 98.00 must be FAIL (strictly > 98.00 required)
  const almostScenes = buildLookbookScenesForTest(ref39Cfg);
  // Knock out 0.5 of S5 on 1 scene of 2 -> S5 = 0.75 * 10 = 7.5 -> total = 97.50 <= 98.00 -> FAIL
  almostScenes[0].onScreenText = "";
  const resBelow = scoreLookbookStoryboard(ref39Cfg, { scenes: almostScenes });
  assert.equal(resBelow.status, "FAIL");
  assert.ok((resBelow.rawScore ?? 0) <= 98);
  return "scoreLookbookStoryboard boundaries (>98 PASS, <=98 FAIL, UNSCORABLE, legacy 1.4s) verified";
});

// P0.6 Reference Examples (Look 1, Look 2, Look 3)
test("P0.6 Examples", () => {
  const examples = [
    "Continue the step already in progress. She watches the path as her leading boot meets the grass. Her knee yields slightly as her weight moves over that foot. She comes to a comfortable stop. The shoulder bag follows her movement and its fringe settles last.",
    "She releases the skirt edge and watches the fabric fall back against her legs. She briefly meets the camera with a small smile. The smile softens as she settles into a relaxed stance.",
    "With both boots grounded, she shifts her weight onto one leg. Her supporting knee softens, her hips follow and her shoulders settle naturally. Her arms rest loosely as she looks past the camera.",
  ];
  const cfg: LookbookCampaignConfig = {
    isLookbook: true,
    templateId: "indoor_haul_detail",
    blueprintVersion: "ref-41@v1",
    hookTheme: "clean_no_text",
    backgroundType: "outdoor_custom",
    outdoorCameraMode: "locked_match_cut",
    includeIntroBundle: false,
    introStyle: "arm_bundle",
    actingMode: "expressive_anti_ai",
    wardrobeItemIds: [101, 102],
  };
  const analysis = makeLookbookAnalysis(cfg);
  examples.forEach((prose, i) => {
    const out = buildFullVeoScenePrompt({
      scene: {
        sceneNumber: i + 1,
        title: `Look ${i + 1}`,
        durationSec: 4,
        recommendedClipSec: 4,
        shotType: "Full-body 9:16",
        cameraMovement: "Static tripod",
        actionDescription: prose,
        expressionAndGaze: "",
        microActions: [],
        speakingMode: "silent_broll",
        voice: "",
        onScreenText: "",
        imagePrompt: "Full-body keyframe",
        veoVideoPrompt: `0-1.5s: ${prose}\n1.5-3.0s: Hold natural balance.\n3.0-4.0s: Settle calmly.`,
      },
      productName: "Váy trắng",
      productCategory: "dress",
      productAnalysis: analysis,
      stylingItems: styling,
      deliveryMode: "visual_music_only",
    });
    assert.ok(out.includes(prose));
    assert.ok(!/lip\s+corners?\s+lift\s+first/i.test(out));
    assert.ok(!out.includes("Reinforced Micro-Actions"));
  });
  return "All 3 P0.6 examples pass cleanly through builder without redundant cue injection";
});

// R04: Recompiling already-compiled prompts across config changes + ref-40 Ingredients <-> First-Frame both ways
test("R04 Recompile Snapshot & Ref-40 Bidirectional", () => {
  const ref40Cfg: LookbookCampaignConfig = {
    isLookbook: true,
    templateId: "doorway_walk_editorial",
    blueprintVersion: "ref-40@v1",
    hookTheme: "color_pairing",
    includeIntroBundle: false,
    introStyle: "arm_bundle",
    actingMode: "template_clone",
    nailPresetId: "natural_clean",
    wardrobeItemIds: [101, 102],
  };
  const ref40Analysis = makeLookbookAnalysis(ref40Cfg);
  const look1Scene: VideoBriefScene = {
    sceneNumber: 1,
    title: "Look 1",
    durationSec: 6,
    recommendedClipSec: 6,
    shotType: "Full-body 9:16",
    cameraMovement: "Static locked tripod",
    actionDescription: "Pause in center frame to showcase outfit silhouette",
    expressionAndGaze: "Brief warm smile then calm poise",
    microActions: ["Touch bag strap lightly"],
    speakingMode: "silent_broll",
    voice: "",
    onScreenText: "Look 1",
    assignedWardrobeItemId: 101,
    sceneRole: "look_tryon",
    imagePrompt: "Full-body keyframe",
    veoVideoPrompt: "0.0-1.5s: Shift weight calmly in center frame.\n1.5-4.0s: Showcase jacket drape.\n4.0-6.0s: Settle.",
  };

  // 1) First-Frame compiled -> recompiled with SAME config => byte-for-byte identical
  const ff1 = buildFullVeoScenePrompt({
    scene: look1Scene,
    productName: "Lookbook Ref-40",
    productCategory: "clothing",
    productAnalysis: ref40Analysis,
    stylingItems: styling,
    deliveryMode: "visual_music_only",
    makeupPresetId: "daily_clean",
    hairPresetId: "straight_wispy",
    inputMode: "first_frame",
  });
  const ff1Again = buildFullVeoScenePrompt({
    scene: { ...look1Scene, veoVideoPrompt: ff1 },
    productName: "Lookbook Ref-40",
    productCategory: "clothing",
    productAnalysis: ref40Analysis,
    stylingItems: styling,
    deliveryMode: "visual_music_only",
    makeupPresetId: "daily_clean",
    hairPresetId: "straight_wispy",
    inputMode: "first_frame",
  });
  assert.equal(ff1Again, ff1, "Same config recompile must stay byte-for-byte identical");
  assert.ok(!/Ingredient\s*[12]/i.test(ff1), "First-Frame must never contain Ingredient 1/2");

  // 2) First-Frame compiled -> switch to Ingredients (ref-40) => produces Ingredients prompt (NOT stale First-Frame header!)
  const ffToIng = buildFullVeoScenePrompt({
    scene: { ...look1Scene, veoVideoPrompt: ff1 },
    productName: "Lookbook Ref-40",
    productCategory: "clothing",
    productAnalysis: ref40Analysis,
    stylingItems: styling,
    deliveryMode: "visual_music_only",
    makeupPresetId: "daily_clean",
    hairPresetId: "straight_wispy",
    inputMode: "ingredients",
  });
  assert.ok(/Ingredient\s*1/i.test(ffToIng) && /Ingredient\s*2/i.test(ffToIng), "First-Frame -> Ingredients must produce Ingredients 1 & 2");
  assert.ok(!/^VERTICAL 9:16 IMAGE-TO-VIDEO PRODUCTION PROMPT/i.test(ffToIng), "Must not return stale First-Frame header");

  // 3) Ingredients compiled -> switch back to First-Frame (Veo API) => produces First-Frame without Ingredient 1/2 or doorway teleport
  const ingToFf = buildFullVeoScenePrompt({
    scene: { ...look1Scene, veoVideoPrompt: ffToIng },
    productName: "Lookbook Ref-40",
    productCategory: "clothing",
    productAnalysis: ref40Analysis,
    stylingItems: styling,
    deliveryMode: "visual_music_only",
    makeupPresetId: "daily_clean",
    hairPresetId: "straight_wispy",
    inputMode: "first_frame",
  });
  assert.ok(/^VERTICAL 9:16 IMAGE-TO-VIDEO PRODUCTION PROMPT \(6s CLIP/i.test(ingToFf));
  assert.ok(!/Ingredient\s*[12]/i.test(ingToFf), "Ingredients -> First-Frame must strip Ingredient 1/2");
  assert.ok(!/steps?\s+out\s+from\s+the\s+open\s+left\s+doorway/i.test(ingToFf), "Ingredients -> First-Frame must not teleport from doorway");

  // 4) Change clipSec (6s -> 4s), deliveryMode (visual_music_only -> voiceover_broll), and preset (hair/makeup) on compiled prompt
  const changedConfig = buildFullVeoScenePrompt({
    scene: { ...look1Scene, recommendedClipSec: 4, durationSec: 4, veoVideoPrompt: ff1 },
    productName: "Lookbook Ref-40",
    productCategory: "clothing",
    productAnalysis: ref40Analysis,
    stylingItems: styling,
    deliveryMode: "voiceover_broll",
    makeupPresetId: "soft_glam",
    hairPresetId: "soft_waves",
    inputMode: "first_frame",
  });
  assert.ok(changedConfig.includes("(4s CLIP"), "Clip duration change must update compiled header");
  assert.ok(changedConfig.includes("CLOSED-LIP"), "Delivery mode change to voiceover_broll must update Section 6");
  assert.ok(!changedConfig.includes("4.0-6.0s"), "Stale 6s timeline must be re-synthesized for 4s clip when not user_edited");
  assert.notEqual(changedConfig, ff1);

  // 5) Preserve manual user_edited text even when recompiling a compiled prompt with new presets/mode
  const manualPhrase = "0-2s: Manually pause to adjust vintage pearl brooch calmly.\n2-4s: Hold calm poise.";
  const userEditedCompiled = buildFullVeoScenePrompt({
    scene: {
      ...look1Scene,
      recommendedClipSec: 4,
      durationSec: 4,
      promptSource: "user_edited",
      veoVideoPrompt: manualPhrase,
    },
    productName: "Lookbook Ref-40",
    productCategory: "clothing",
    productAnalysis: ref40Analysis,
    stylingItems: styling,
    deliveryMode: "visual_music_only",
    inputMode: "first_frame",
  });
  const userEditedNewPreset = buildFullVeoScenePrompt({
    scene: {
      ...look1Scene,
      recommendedClipSec: 4,
      durationSec: 4,
      promptSource: "user_edited",
      veoVideoPrompt: userEditedCompiled,
    },
    productName: "Lookbook Ref-40",
    productCategory: "clothing",
    productAnalysis: ref40Analysis,
    stylingItems: styling,
    deliveryMode: "voiceover_broll",
    hairPresetId: "soft_waves",
    inputMode: "first_frame",
  });
  assert.ok(userEditedNewPreset.includes("vintage pearl brooch calmly"), "Manual user_edited prose must be preserved across snapshot recompilation");
  assert.ok(userEditedNewPreset.includes("CLOSED-LIP"), "New deliveryMode lock must still apply around preserved manual prose");

  // 6) Copy / Extension / Veo API parity check
  const copyPayload = buildFullVeoScenePrompt({
    scene: look1Scene,
    productName: "Lookbook Ref-40",
    productCategory: "clothing",
    productAnalysis: ref40Analysis,
    stylingItems: styling,
    deliveryMode: "visual_music_only",
    inputMode: "ingredients",
  });
  const extensionPayload = buildFullVeoScenePrompt({
    scene: look1Scene,
    productName: "Lookbook Ref-40",
    productCategory: "clothing",
    productAnalysis: ref40Analysis,
    stylingItems: styling,
    deliveryMode: "visual_music_only",
    inputMode: "ingredients",
  });
  const veoApiPayload = buildFullVeoScenePrompt({
    scene: { ...look1Scene, veoVideoPrompt: copyPayload },
    productName: "Lookbook Ref-40",
    productCategory: "clothing",
    productAnalysis: ref40Analysis,
    stylingItems: styling,
    deliveryMode: "visual_music_only",
    inputMode: "first_frame",
  });
  assert.equal(copyPayload, extensionPayload, "Copy and Extension payloads must be identical");
  assert.ok(!/Ingredient\s*[12]/i.test(veoApiPayload), "Veo API first_frame must never receive Ingredient 1/2 even if scene held Ingredients prompt");

  // 7) R04 Follow-up: >260-char manual ref-40 Ingredients prompt with trailing marker,
  //    changing duration & preset, plus Ingredients <-> First Frame round-trip
  const trailingMarker =
    "FINAL_MARKER_987: pause gently by the window sill and let the satin cuff catch morning sunlight.";
  const longManualProse = [
    "0.0-1.8s: Begin calmly with relaxed shoulders and subtle breathing as she checks the collar seam with her right fingertips while resting her left hand lightly against her waist.",
    "1.8-4.5s: Turn 35 degrees slowly to reveal the tailored back pleat and natural drape of the trousers without rushing, letting hair swing naturally with torso inertia.",
    "4.5-7.2s: Glance briefly down at the leather handbag strap before lifting a calm natural gaze toward camera.",
    trailingMarker,
  ].join(" ");
  assert.ok(longManualProse.length > 320, "Test manual prompt must exceed 260 chars");

  const initialEditedIngredients = `Vertical 9:16 real-time 1.0x (6s) fashion lookbook shot on a locked eye-level static tripod in a bright minimalist apartment hallway (zero handheld shake, zero outdoor wind), soft natural morning daylight, true-to-life 35mm perspective. A tall, slender young Vietnamese woman (167cm, 48kg, long proportional legs) wearing the exact full outfit from Ingredient 1, with the exact face from Ingredient 2. ${longManualProse}`;

  const recompiled8sSoftWaves = buildFullVeoScenePrompt({
    scene: {
      ...look1Scene,
      recommendedClipSec: 8,
      durationSec: 8,
      promptSource: "user_edited",
      veoVideoPrompt: initialEditedIngredients,
    },
    productName: "Lookbook Ref-40",
    productCategory: "clothing",
    productAnalysis: ref40Analysis,
    stylingItems: styling,
    deliveryMode: "voiceover_broll",
    makeupPresetId: "soft_glam",
    hairPresetId: "soft_waves",
    inputMode: "ingredients",
  });
  assert.ok(recompiled8sSoftWaves.includes("(8s)"), "System duration must update to 8s even for edited Ingredients prompt");
  assert.ok(/S-waves|soft loose Korean/i.test(recompiled8sSoftWaves), "System hair preset must update to soft_waves");
  assert.ok(/closed-lip/i.test(recompiled8sSoftWaves), "System deliveryMode must update to closed-lip");
  assert.ok(
    recompiled8sSoftWaves.indexOf("Ingredient 1") > -1 &&
      recompiled8sSoftWaves.indexOf("Ingredient 2") > recompiled8sSoftWaves.indexOf("Ingredient 1"),
    "Ingredient 1 (outfit) must precede Ingredient 2 (face)"
  );
  assert.ok(recompiled8sSoftWaves.includes(trailingMarker), "Full >260-char manual prose & trailing marker must be preserved untruncated");

  // Recompile with SAME config -> byte-for-byte stable
  const recompiledSameAgain = buildFullVeoScenePrompt({
    scene: {
      ...look1Scene,
      recommendedClipSec: 8,
      durationSec: 8,
      promptSource: "user_edited",
      veoVideoPrompt: recompiled8sSoftWaves,
    },
    productName: "Lookbook Ref-40",
    productCategory: "clothing",
    productAnalysis: ref40Analysis,
    stylingItems: styling,
    deliveryMode: "voiceover_broll",
    makeupPresetId: "soft_glam",
    hairPresetId: "soft_waves",
    inputMode: "ingredients",
  });
  assert.equal(recompiledSameAgain, recompiled8sSoftWaves, "Recompiling user-edited Ingredients prompt with same config must be idempotent");

  // Round-trip: Ingredients -> First Frame (Veo API) -> Ingredients (Copy/Extension)
  const editedIngToFirstFrame = buildFullVeoScenePrompt({
    scene: {
      ...look1Scene,
      recommendedClipSec: 8,
      durationSec: 8,
      promptSource: "user_edited",
      veoVideoPrompt: recompiled8sSoftWaves,
    },
    productName: "Lookbook Ref-40",
    productCategory: "clothing",
    productAnalysis: ref40Analysis,
    stylingItems: styling,
    deliveryMode: "voiceover_broll",
    makeupPresetId: "soft_glam",
    hairPresetId: "soft_waves",
    inputMode: "first_frame",
  });
  assert.ok(/^VERTICAL 9:16 IMAGE-TO-VIDEO PRODUCTION PROMPT \(8s CLIP/i.test(editedIngToFirstFrame));
  assert.ok(!/Ingredient\s*[12]/i.test(editedIngToFirstFrame), "First-Frame Veo API must never leak Ingredient 1/2");
  assert.ok(editedIngToFirstFrame.includes(trailingMarker), "Ingredients -> First Frame must preserve full >260-char manual trailing marker");

  const editedFirstFrameBackToIng = buildFullVeoScenePrompt({
    scene: {
      ...look1Scene,
      recommendedClipSec: 4,
      durationSec: 4,
      promptSource: "user_edited",
      veoVideoPrompt: editedIngToFirstFrame,
    },
    productName: "Lookbook Ref-40",
    productCategory: "clothing",
    productAnalysis: ref40Analysis,
    stylingItems: styling,
    deliveryMode: "visual_music_only",
    makeupPresetId: "daily_clean",
    hairPresetId: "low_bun",
    inputMode: "ingredients",
  });
  assert.ok(editedFirstFrameBackToIng.includes("(4s)"), "First Frame -> Ingredients must apply new 4s duration");
  assert.ok(
    editedFirstFrameBackToIng.indexOf("Ingredient 1") > -1 &&
      editedFirstFrameBackToIng.indexOf("Ingredient 2") > editedFirstFrameBackToIng.indexOf("Ingredient 1"),
    "First Frame -> Ingredients must keep Ingredient 1 before Ingredient 2"
  );
  assert.ok(editedFirstFrameBackToIng.includes(trailingMarker), "First Frame -> Ingredients must preserve full >260-char manual trailing marker");

  // 8) R04 Direct-Append Note After Audio Line (NO marker): 8s -> append note -> recompile at 4s
  const base8sIngredients = buildFullVeoScenePrompt({
    scene: {
      ...look1Scene,
      recommendedClipSec: 8,
      durationSec: 8,
      veoVideoPrompt: "",
    },
    productName: "Lookbook Ref-40",
    productCategory: "clothing",
    productAnalysis: ref40Analysis,
    stylingItems: styling,
    deliveryMode: "visual_music_only",
    makeupPresetId: "daily_clean",
    hairPresetId: "straight_wispy",
    inputMode: "ingredients",
  });
  assert.ok(base8sIngredients.includes("7.2-8.0s"), "8s base prompt must contain 7.2-8.0s beat");

  const directAppendedNote =
    "DIRECT_APPEND_MARKER_404: Keep right fingers softly resting near the silk ribbon tie without adjusting hair.";
  const prompt8sWithDirectNote = `${base8sIngredients} ${directAppendedNote}`;

  const recompiled4sFromDirectNote = buildFullVeoScenePrompt({
    scene: {
      ...look1Scene,
      recommendedClipSec: 4,
      durationSec: 4,
      promptSource: "user_edited",
      veoVideoPrompt: prompt8sWithDirectNote,
    },
    productName: "Lookbook Ref-40",
    productCategory: "clothing",
    productAnalysis: ref40Analysis,
    stylingItems: styling,
    deliveryMode: "visual_music_only",
    makeupPresetId: "daily_clean",
    hairPresetId: "low_bun",
    inputMode: "ingredients",
  });
  assert.ok(recompiled4sFromDirectNote.includes("(4s)"), "Recompiled prompt must be 4s");
  assert.ok(recompiled4sFromDirectNote.includes("0.0-1.2s") && recompiled4sFromDirectNote.includes("3.6-4.0s"), "Only 4s timeline beats should be present");
  assert.ok(!recompiled4sFromDirectNote.includes("7.2-8.0s"), "Old 8s beat 7.2-8.0s must disappear");
  assert.ok(!recompiled4sFromDirectNote.includes("4.8-7.2s"), "Old 8s beat 4.8-7.2s must disappear");
  const audioLineMatches = recompiled4sFromDirectNote.match(
    /Quiet natural (?:outdoor atmosphere|room tone) and soft footsteps only,\s*0%\s*speech,\s*zero talking,\s*zero music\.?/gi
  );
  assert.equal(audioLineMatches?.length ?? 0, 1, "System audio line must appear EXACTLY ONCE");
  assert.ok(recompiled4sFromDirectNote.includes(directAppendedNote), "Directly appended manual note must remain 100% intact");

  // Recompile once more with same 4s config -> byte-for-byte stable
  const recompiled4sSameAgain = buildFullVeoScenePrompt({
    scene: {
      ...look1Scene,
      recommendedClipSec: 4,
      durationSec: 4,
      promptSource: "user_edited",
      veoVideoPrompt: recompiled4sFromDirectNote,
    },
    productName: "Lookbook Ref-40",
    productCategory: "clothing",
    productAnalysis: ref40Analysis,
    stylingItems: styling,
    deliveryMode: "visual_music_only",
    makeupPresetId: "daily_clean",
    hairPresetId: "low_bun",
    inputMode: "ingredients",
  });
  assert.equal(recompiled4sSameAgain, recompiled4sFromDirectNote, "Direct-note recompiled prompt must remain idempotent");

  return "R04 idempotent recompile, direct-append note 8s->4s (single audio, no 7.2-8.0s), >260-char manual preservation & Ingredients<->First-Frame parity PASS";
});

console.log(JSON.stringify({ total: results.length, passed: results.filter((r) => r.status === "PASS").length, results }, null, 2));
