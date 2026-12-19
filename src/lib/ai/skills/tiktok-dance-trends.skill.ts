import type {
  AudioBeatMap,
  MotionMode,
  ProductCategory,
  TikTokTrendPresetId,
  TrendSelectionMode,
  VideoBriefScene,
} from "@/types/agent";

export type TrendHandRequirement = "two_hands_free" | "one_hand_bag_ok";
export type TrendFramingKind = "full_body" | "medium_upper_body";
export type TrendValidationStatus = "verified" | "experimental";

export interface TikTokTrendPreset {
  id: TikTokTrendPresetId;
  labelVi: string;
  shortTagVi: string;
  descriptionVi: string;
  validationStatus: TrendValidationStatus;
  validationBadgeVi: string;
  validationNoteVi: string;
  framing: TrendFramingKind;
  handRequirement: TrendHandRequirement;
  /** True when the routine specifically showcases flared/pleated skirt movement */
  requiresSkirtMovement?: boolean;
  recommendedClipSec: 6 | 8;
  targetBpm: number;
  biomechanicsDirective: string;
  openingRule: string;
  /** Raw 4 beat action descriptions (without hardcoded timestamps so BPM sync can align cleanly) */
  coreBeatActions: [string, string, string, string];
  /** Default 4 beat windows for 8.0s when no AudioBeatMap is provided */
  defaultBeatWindows: [string, string, string, string];
  /** Back-compat combined strings (default windows + actions) */
  coreBeats: [string, string, string, string];
  endingPose: string;
  imageStartFrameDirective: string;
}

export const TIKTOK_TREND_PRESETS: TikTokTrendPreset[] = [
  {
    id: "beat_point_cheek_tap",
    labelVi: "Bài #1 · Chỉ tay & Chạm má Cute",
    shortTagVi: "Toàn thân · 2 tay rảnh",
    descriptionVi:
      "Điệu nhảy Gen-Z năng động (đã render thực tế Veo 3 9.8/10): nhún vai → chỉ tay đôi → vẫy cổ tay → chạm má → vuốt tóc.",
    validationStatus: "verified",
    validationBadgeVi: "Đã kiểm chứng",
    validationNoteVi: "Đã xác nhận bằng clip Veo 3 thực tế (9.8/10)",
    framing: "full_body",
    handRequirement: "two_hands_free",
    recommendedClipSec: 6,
    targetBpm: 125,
    biomechanicsDirective:
      "Feet planted shoulder-width apart with soft bouncy knees; crisp opposite hip-hand counterpoint (S-curve); strictly 4 snappy, continuous beats across 6 seconds (~1.3s each) at upbeat tempo with ZERO dead idle standing/smiling tail at the end.",
    openingRule:
      "Unlock smoothly from the exact reference Start Frame in 0.0-0.6s—if legs or arms are crossed/posed, uncross cleanly into a shoulder-width groovy stance, snap eyes straight to the lens with a bright playful grin, and catch the beat immediately.",
    defaultBeatWindows: ["0.6-2.0s", "2.0-3.4s", "3.4-4.7s", "4.7-6.0s"],
    coreBeatActions: [
      "Crisp left-right shoulder pop with light step-touch knee bounce, transferring weight left-to-right so her outfit/hem moves naturally on the beat.",
      "Cute double index-finger beat-point directly toward the camera lens, flowing smoothly into an alternating wrist-wave near shoulder height with 5 clear natural fingers.",
      "Playful single-finger tap gently beside her cheek paired with a crinkling eye-smile and slight brow lift (hand kept cleanly to the side, never blocking her face).",
      "Confident hip-sway finish with one hand resting lightly on her hip while the opposite hand sweeps her hair smoothly off her shoulder, settling briskly onto X=50% in the final 0.3s (5.7-6.0s).",
    ],
    coreBeats: [
      "0.6-2.0s: Crisp left-right shoulder pop with light step-touch knee bounce, transferring weight left-to-right so her outfit/hem moves naturally on the beat.",
      "2.0-3.4s: Cute double index-finger beat-point directly toward the camera lens, flowing smoothly into an alternating wrist-wave near shoulder height with 5 clear natural fingers.",
      "3.4-4.7s: Playful single-finger tap gently beside her cheek paired with a crinkling eye-smile and slight brow lift (hand kept cleanly to the side, never blocking her face).",
      "4.7-6.0s: Confident hip-sway finish with one hand resting lightly on her hip while the opposite hand sweeps her hair smoothly off her shoulder, settling briskly onto X=50% in the final 0.3s (5.7-6.0s).",
    ],
    endingPose:
      "Centered X=50% relaxed hip-sway stance facing the lens with a warm radiant smile and natural lingering hair inertia.",
    imageStartFrameDirective:
      "Full-body vertical 9:16 framing centered on X=50% with generous floor space below shoes and open elbow room on both sides so she can step and dance freely. Keep both hands unobstructed (crossbody bag or no hand-held bag preferred).",
  },
  {
    id: "skirt_sway_joyful_bounce",
    labelVi: "Bài #2 · Nhún nhảy khoe váy Nàng thơ",
    shortTagVi: "Toàn thân · Hợp váy xòe/dài",
    descriptionVi:
      "4 tổ hợp có lực (cuộn tay trong-ra-ngoài → đánh hông ngược chiều tay tung váy → ngửa 2 lòng bàn tay → 2 tay áp má cười).",
    validationStatus: "experimental",
    validationBadgeVi: "Thử nghiệm",
    validationNoteVi: "Đang thử nghiệm — đã rút gọn 4 tổ hợp cơ thể học, chờ render xác nhận lại",
    framing: "full_body",
    handRequirement: "two_hands_free",
    requiresSkirtMovement: true,
    recommendedClipSec: 6,
    targetBpm: 128,
    biomechanicsDirective:
      "Feet planted shoulder-width apart with active bouncy bent knees; chest arm-roll rotates strictly INSIDE-TO-OUTSIDE; hips pop OPPOSITE to extending arms for strong S-curve momentum that whips flared/pleated skirts wide; strictly 4 bold continuous beats across 6 seconds (~1.3s each) at snappy tempo with ZERO dead idle standing tail.",
    openingRule:
      "Unlock immediately in 0.0-0.6s from the exact Start Frame pose, light up with a beaming smile, and bounce straight into the upbeat rhythm.",
    defaultBeatWindows: ["0.6-2.0s", "2.0-3.4s", "3.4-4.7s", "4.7-6.0s"],
    coreBeatActions: [
      "Feet shoulder-width apart with bouncy knees; execute a crisp chest-level alternating circular hand-roll rotating INSIDE-TO-OUTSIDE in front of her chest while bobbing her shoulders energetically.",
      "Wide energetic side-step popping hips sharply LEFT while extending both arms outward horizontally with flexed open palms, whipping her skirt hem dramatically wide; rebound hips RIGHT so the skirt swings back cleanly.",
      "Snap both forearms forward at waist level with both open palms facing flat UPWARD in a bouncy beat-presenting groove, knees bouncing briskly so the skirt flares on every beat.",
      "Snap both wide-open palms up beside both cheeks facing forward in a joyful beaming laugh (face 100% unobstructed) with one crisp final hip-pop, settling briskly onto X=50% in the final 0.3s (5.7-6.0s).",
    ],
    coreBeats: [
      "0.6-2.0s: Feet shoulder-width apart with bouncy knees; execute a crisp chest-level alternating circular hand-roll rotating INSIDE-TO-OUTSIDE in front of her chest while bobbing her shoulders energetically.",
      "2.0-3.4s: Wide energetic side-step popping hips sharply LEFT while extending both arms outward horizontally with flexed open palms, whipping her skirt hem dramatically wide; rebound hips RIGHT so the skirt swings back cleanly.",
      "3.4-4.7s: Snap both forearms forward at waist level with both open palms facing flat UPWARD in a bouncy beat-presenting groove, knees bouncing briskly so the skirt flares on every beat.",
      "4.7-6.0s: Snap both wide-open palms up beside both cheeks facing forward in a joyful beaming laugh (face 100% unobstructed) with one crisp final hip-pop, settling briskly onto X=50% in the final 0.3s (5.7-6.0s).",
    ],
    endingPose:
      "Centered X=50% upright radiant stance, hands lowering naturally toward waist, skirt and hair carrying authentic lingering sway.",
    imageStartFrameDirective:
      "Full-body vertical 9:16 framing centered on X=50% with wide side clearance so a flared/pleated skirt can billow outward cleanly and boots/shoes remain fully visible on the floor.",
  },
  {
    id: "one_hand_bag_groove",
    labelVi: "Bài #3 · Nhún nhịp 1 tay giữ túi",
    shortTagVi: "Toàn thân · Hợp túi vai/cầm tay",
    descriptionVi:
      "Tối ưu riêng khi 1 tay đang móc quai túi vai: 4 động tác rõ khối bằng tay rảnh + bước ngang nhún gót khoe giày/boots.",
    validationStatus: "experimental",
    validationBadgeVi: "Thử nghiệm",
    validationNoteVi: "Đang thử nghiệm — đã thiết kế lại 4 nhịp rõ khối 1 tay, chờ render xác nhận",
    framing: "full_body",
    handRequirement: "one_hand_bag_ok",
    recommendedClipSec: 6,
    targetBpm: 126,
    biomechanicsDirective:
      "STRICT ONE-HAND BAG LOCK: Keep the bag-holding arm lowered and steadily gripping the exact bag handle/strap on its exact observed side of her body AND exact side of the frame (viewer's left or viewer's right) for ALL 6 seconds — NEVER switch hands, NEVER lift the bag hand for two-hand gestures. Feet step briskly shoulder-width apart with bouncy knees and opposite hip-pop; ONLY her opposite free arm executes 4 bold, unmistakable single-hand gestures across 6 seconds (~1.3s each) with ZERO idle standing tail.",
    openingRule:
      "Unlock smoothly in 0.0-0.6s from the exact Start Frame—lock eyes straight into the lens with a sleek confident smile, keep the bag-holding hand steadily anchored down by her hip on its exact observed side, and free ONLY the opposite arm to catch the beat.",
    defaultBeatWindows: ["0.6-2.0s", "2.0-3.4s", "3.4-4.7s", "4.7-6.0s"],
    coreBeatActions: [
      "Brisk lateral side-step outward popping her front shoe/boot heel cleanly forward with a bold hip-pop opposite her free arm, clearly showcasing footwear and garment drape while the bag stays lowered and steady in its exact observed hand.",
      "Her single free hand snaps into a crisp ONE-HAND single index-finger beat-point directly toward the camera lens while her shoulders pop left-right in snappy rhythm (bag-holding arm remains lowered by her hip — NEVER lift both hands).",
      "Her single free hand rises cleanly beside her cheek forming a cheeky single-hand peace-sign V gesture paired with a playful wink and angled chin tilt (hand kept cleanly beside cheek, never covering face; bag stays anchored in the opposite hand).",
      "Her single free hand sweeps smoothly up to brush her hair off her shoulder as she steps cleanly back to the centered X=50% axis, finishing briskly in the final 0.3s (5.7-6.0s) with the bag still firmly in its exact starting hand.",
    ],
    coreBeats: [
      "0.6-2.0s: Brisk lateral side-step outward popping her front shoe/boot heel cleanly forward with a bold hip-pop opposite her free arm, clearly showcasing footwear and garment drape while the bag stays lowered and steady in its exact observed hand.",
      "2.0-3.4s: Her single free hand snaps into a crisp ONE-HAND single index-finger beat-point directly toward the camera lens while her shoulders pop left-right in snappy rhythm (bag-holding arm remains lowered by her hip — NEVER lift both hands).",
      "3.4-4.7s: Her single free hand rises cleanly beside her cheek forming a cheeky single-hand peace-sign V gesture paired with a playful wink and angled chin tilt (hand kept cleanly beside cheek, never covering face; bag stays anchored in the opposite hand).",
      "4.7-6.0s: Her single free hand sweeps smoothly up to brush her hair off her shoulder as she steps cleanly back to the centered X=50% axis, finishing briskly in the final 0.3s (5.7-6.0s) with the bag still firmly in its exact starting hand.",
    ],
    endingPose:
      "Centered X=50% chic fashion stance, bag safely anchored on the exact same shoulder, free arm relaxing naturally, confident eye contact.",
    imageStartFrameDirective:
      "Full-body vertical 9:16 framing centered on X=50% with full footwear visibility and comfortable elbow room. One hand may naturally hook/hold the shoulder bag strap while the opposite hand remains free.",
  },
  {
    id: "closeup_hand_heart_dance",
    labelVi: "Bài #4 · Múa tay ghép tim Trung cận",
    shortTagVi: "Trung cận đùi lên · 2 tay rảnh",
    descriptionVi:
      "Góc cam trung cận từ đùi lên (đã render thực tế Veo 3 9.5/10): vẫy vai → ghép tim trước ngực → chữ V nháy mắt → chỉ tay đôi.",
    validationStatus: "verified",
    validationBadgeVi: "Đã kiểm chứng",
    validationNoteVi: "Đã xác nhận bằng clip Veo 3 thực tế (9.5/10)",
    framing: "medium_upper_body",
    handRequirement: "two_hands_free",
    recommendedClipSec: 6,
    targetBpm: 120,
    biomechanicsDirective:
      "Medium upper-body framing (mid-thigh up to just above head); keep both hands cleanly within shoulder-width and NEVER close to the camera lens or blocking her face; snappy upbeat tempo with 4 crystal-clear hand shapes across 6 seconds (~1.3s each) and lively shoulder/head tilt with ZERO idle standing tail.",
    openingRule:
      "Start seamlessly in 0.0-0.6s from the exact medium upper-body Start Frame, break into a bright sweet smile directly into the lens, and lift both hands briskly to shoulder height to catch the beat.",
    defaultBeatWindows: ["0.6-2.0s", "2.0-3.4s", "3.4-4.7s", "4.7-6.0s"],
    coreBeatActions: [
      "Crisp double open-palm wave beside both shoulders with a playful head tilt and upbeat rhythmic shoulder bob.",
      "Bring both hands smoothly together in front of her chest to form a clean, unmistakable two-hand heart shape while smiling warmly and bouncing her shoulders.",
      "Lift both hands cleanly beside both cheeks forming cute double peace-sign V fingers paired with a playful one-eye wink (face 100% unobstructed).",
      "Crisp double index-finger point upward on the beat, then lower both hands briskly toward waist level in the final 0.3s (5.7-6.0s) returning to X=50% with a radiant smile.",
    ],
    coreBeats: [
      "0.6-2.0s: Crisp double open-palm wave beside both shoulders with a playful head tilt and upbeat rhythmic shoulder bob.",
      "2.0-3.4s: Bring both hands smoothly together in front of her chest to form a clean, unmistakable two-hand heart shape while smiling warmly and bouncing her shoulders.",
      "3.4-4.7s: Lift both hands cleanly beside both cheeks forming cute double peace-sign V fingers paired with a playful one-eye wink (face 100% unobstructed).",
      "4.7-6.0s: Crisp double index-finger point upward on the beat, then lower both hands briskly toward waist level in the final 0.3s (5.7-6.0s) returning to X=50% with a radiant smile.",
    ],
    endingPose:
      "Centered X=50% medium upper-body framing, hands lowered cleanly near waist, bright genuine eye-smile into the camera.",
    imageStartFrameDirective:
      "Medium upper-body vertical 9:16 framing (framed strictly from mid-thigh up to just above the head, matching an indoor TikTok tripod distance). Both hands completely free (NO hand-held bag or bulky shoulder strap blocking elbows), arms relaxed near sides facing the lens.",
  },
];

export const TIKTOK_TREND_PRESET_MAP: Record<TikTokTrendPresetId, TikTokTrendPreset> =
  TIKTOK_TREND_PRESETS.reduce(
    (acc, preset) => {
      acc[preset.id] = preset;
      return acc;
    },
    {} as Record<TikTokTrendPresetId, TikTokTrendPreset>
  );

export function isValidTikTokTrendPresetId(
  value: unknown
): value is TikTokTrendPresetId {
  return (
    typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(TIKTOK_TREND_PRESET_MAP, value)
  );
}

export function normalizeMotionMode(value: unknown): MotionMode {
  return value === "tiktok_dance" ? "tiktok_dance" : "pose_default";
}

export function normalizeTrendSelectionMode(value: unknown): TrendSelectionMode {
  if (isValidTikTokTrendPresetId(value)) return value;
  return "auto_by_accessories";
}

/**
 * True when a scene is actively configured as a TikTok trend dance clip
 * (used by Auto-Edit, Storyboard scorer, and Vision Director to keep full 8s choreography).
 */
export function isDanceScene(
  scene: Pick<VideoBriefScene, "motionMode" | "trendPresetId" | "speakingMode" | "sceneRole">
): boolean {
  return (
    scene.motionMode === "tiktok_dance" &&
    Boolean(scene.trendPresetId && isValidTikTokTrendPresetId(scene.trendPresetId)) &&
    scene.speakingMode !== "veo_lip_sync" &&
    scene.sceneRole !== "intro_bundle"
  );
}

/**
 * Strips negated bag clauses (English & Vietnamese) BEFORE bag detection so
 * phrases like "no handbag", "without a shoulder bag", "no handbag or shoulder bag",
 * or "không túi xách tay" are never misclassified as carrying a bag.
 */
export function stripNegatedBagClauses(text: string): string {
  const input = text || "";
  const bagModifier =
    "(?:hand[\\s-]?held|shoulder|hobo|tote|clutch|top[\\s-]?handle|cross[\\s-]?body|leather|suede|small|mini|large|bulky|visible)";
  const bagNoun = "(?:handbags?|bags?|purses?|totes?|clutches?|straps?|pouches?)";
  const enNegatedBag = new RegExp(
    `\\b(?:no|without|zero|free\\s+of|not\\s+(?:carrying|holding|wearing))\\s+(?:a\\s+|an\\s+|any\\s+)?(?:${bagModifier}\\s+){0,3}${bagNoun}(?:\\s*(?:or|/|and)\\s+(?:a\\s+|an\\s+|any\\s+)?(?:${bagModifier}\\s+){0,3}${bagNoun})*\\b`,
    "gi"
  );
  const viNegatedBag =
    /\b(?:không|ko|0|chưa)\s+(?:có\s+|mang\s+|cầm\s+|đeo\s+|xách\s+|kèm\s+)?(?:túi(?:\s+(?:xách\s+tay|xách|vai|cầm\s+tay|kẹp\s+nách|đeo\s+chéo|đeo\s+vai))?|quai\s+túi)(?:\s*(?:hay|hoặc|\/|và)\s*(?:túi(?:\s+(?:xách\s+tay|xách|vai|cầm\s+tay|kẹp\s+nách|đeo\s+chéo|đeo\s+vai))?|quai\s+túi))*/gi;

  return input.replace(enNegatedBag, " ").replace(viNegatedBag, " ");
}

/**
 * Detects whether an outfit description includes a shoulder/hobo/handheld bag
 * that occupies one hand/shoulder (as opposed to hands-free crossbody or no bag).
 * Handles negations (e.g. "no handbag", "không cầm túi") and handheld forms ("túi cầm tay", "handheld bag").
 */
export function hasShoulderOrHandBag(outfitText: string): boolean {
  const cleaned = stripNegatedBagClauses(outfitText).toLowerCase();
  const occupiedBagRegex =
    /(?:\b(?:shoulder\s+bag|hobo\s+bag|tote\s+bag|tote|handbag|hand[\s-]?held\s+bag|clutch|top[\s-]?handle(?:\s+bag)?)\b|túi\s+vai|túi\s+kẹp\s+nách|túi\s+xách\s+tay|túi\s+xách|túi\s+cầm\s+tay|cầm\s+túi|xách\s+tay|quai\s+túi|quai\s+đeo\s+vai)/i;
  const mentionsCrossbodyOnly =
    /(?:\bcross[\s-]?body\b|đeo\s+chéo)/i.test(cleaned) &&
    !occupiedBagRegex.test(cleaned);
  if (mentionsCrossbodyOnly) return false;
  return occupiedBagRegex.test(cleaned);
}

/**
 * Detects flared/pleated/midi/tiered skirts or dresses that showcase skirt sway well.
 */
export function hasFlaredOrLongSkirt(outfitText: string): boolean {
  const lower = (outfitText || "").toLowerCase();
  return /\b(midi skirt|maxi skirt|mini skirt|pleated skirt|flared|tiered|ruffle|a-line|skirt|váy xòe|váy tầng|váy dài|chân váy|đầm xòe|đầm|dress)\b/i.test(
    lower
  );
}

/**
 * Detects long pants / trousers / jeans where a skirt-sway routine is incompatible.
 */
export function hasLongPantsOrTrousers(outfitText: string): boolean {
  const lower = (outfitText || "").toLowerCase();
  return /\b(trousers|pants|jeans|slacks|wide-leg|wide leg|culottes|cargo pants|denim pants|quần dài|quần tây|quần jean|quần jeans|quần ống rộng|quần suông|quần âu|quần ống đứng|quần baggy)\b/i.test(
    lower
  );
}

/**
 * Issue #5: Hard outfit compatibility check BEFORE selecting a dance preset in auto mode.
 * - Long trousers/jeans (without skirt/dress) NEVER get skirt-sway preset.
 * - Shoulder/hand-held bags ONLY get `one_hand_bag_ok` presets.
 * - Footwear campaigns MUST stay full-body so shoes remain 100% visible.
 */
export function isPresetCompatibleWithOutfit(
  preset: TikTokTrendPreset,
  params: {
    outfitText: string;
    productCategory?: ProductCategory;
  }
): boolean {
  const outfit = params.outfitText || "";
  const hasBag = hasShoulderOrHandBag(outfit);
  const hasPants = hasLongPantsOrTrousers(outfit);
  const hasSkirt = hasFlaredOrLongSkirt(outfit);

  if (hasBag && preset.handRequirement !== "one_hand_bag_ok") {
    return false;
  }

  if (params.productCategory === "footwear" && preset.framing !== "full_body") {
    return false;
  }

  if (preset.requiresSkirtMovement) {
    if (hasPants && !hasSkirt) return false;
    if (!hasSkirt && params.productCategory !== "dress") return false;
  }

  return true;
}

/**
 * Deterministic 0-token trend preset assignment for a scene (Issues #4, #5, #7):
 * - Manual preset lock (`selectionMode !== "auto_by_accessories"`) is ALWAYS preserved verbatim (Match-Cut safe).
 * - In `auto_by_accessories`:
 *   1. Filter by hard outfit compatibility (`isPresetCompatibleWithOutfit`).
 *   2. Prioritize `"verified"` presets within the compatible pool (Issue #7).
 *   3. If `audioBeatMap?.bpm` is present, prefer presets whose `targetBpm` best matches the track BPM (Issue #4).
 *   4. Rotate deterministically by `sceneIndex` across top matching candidates.
 */
export function resolveTrendPresetForScene(params: {
  selectionMode: TrendSelectionMode;
  outfitText: string;
  sceneIndex: number;
  productCategory?: ProductCategory;
  audioBeatMap?: AudioBeatMap | null;
  existingPresetId?: TikTokTrendPresetId | null;
  forceReassign?: boolean;
}): TikTokTrendPresetId {
  // Always honor explicit manual preset lock (Match-Cut sync)
  if (params.selectionMode !== "auto_by_accessories") {
    return params.selectionMode;
  }
  if (
    !params.forceReassign &&
    params.existingPresetId &&
    isValidTikTokTrendPresetId(params.existingPresetId)
  ) {
    return params.existingPresetId;
  }

  const compatible = TIKTOK_TREND_PRESETS.filter((preset) =>
    isPresetCompatibleWithOutfit(preset, {
      outfitText: params.outfitText,
      productCategory: params.productCategory,
    })
  );

  const pool =
    compatible.length > 0
      ? compatible
      : [TIKTOK_TREND_PRESET_MAP.one_hand_bag_groove];

  // Issue #7: Strictly prefer verified presets inside the outfit-compatible pool
  const verifiedPool = pool.filter((p) => p.validationStatus === "verified");
  const candidatePool = verifiedPool.length > 0 ? verifiedPool : pool;

  // Issue #4: Factor in AudioBeatMap BPM if available (0 extra AI calls)
  const rawBpm = params.audioBeatMap?.bpm;
  const validBpm =
    typeof rawBpm === "number" && Number.isFinite(rawBpm) && rawBpm >= 60 && rawBpm <= 200
      ? rawBpm
      : null;

  if (validBpm !== null && candidatePool.length > 1) {
    const scored = candidatePool
      .map((preset) => ({
        preset,
        bpmDiff: Math.abs(preset.targetBpm - validBpm),
      }))
      .sort((a, b) => a.bpmDiff - b.bpmDiff);

    const bestDiff = scored[0].bpmDiff;
    // Keep presets within 4 BPM of the closest match so multi-scene lookbooks still vary cleanly
    const bestBpmPool = scored
      .filter((item) => item.bpmDiff <= bestDiff + 4)
      .map((item) => item.preset);

    return bestBpmPool[Math.abs(params.sceneIndex) % bestBpmPool.length].id;
  }

  return candidatePool[Math.abs(params.sceneIndex) % candidatePool.length].id;
}

/**
 * Checks whether a specific scene is eligible for TikTok dance choreography.
 * Review lip-sync talking scenes and intro bundle scenes ALWAYS stay in natural acting mode.
 */
export function isSceneDanceEligible(
  scene: Pick<VideoBriefScene, "speakingMode" | "sceneRole" | "shotType">,
  motionMode: MotionMode
): boolean {
  if (motionMode !== "tiktok_dance") return false;
  if (scene.speakingMode === "veo_lip_sync") return false;
  if (scene.sceneRole === "intro_bundle") return false;
  const shotLower = (scene.shotType || "").toLowerCase();
  if (/\b(macro|extreme close-up|product-only|flatlay|shoe close-up)\b/.test(shotLower)) {
    return false;
  }
  return true;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/**
 * Issue #4: Deterministic BPM & AudioBeatMap timing alignment for the 4 core dance beats (0 LLM tokens).
 * Falls back cleanly to the preset's verified default timing when no music data is present.
 */
export function computeDanceBeatTimings(
  preset: TikTokTrendPreset,
  audioBeatMap?: AudioBeatMap | null
): {
  effectiveBpm: number;
  openingEndSec: number;
  beatWindows: [string, string, string, string];
  syncedFromMusic: boolean;
  syncSummary: string;
} {
  const rawBpm = audioBeatMap?.bpm;
  const validBpm =
    typeof rawBpm === "number" && Number.isFinite(rawBpm) && rawBpm >= 60 && rawBpm <= 200
      ? Math.round(rawBpm)
      : null;

  if (!validBpm) {
    const defaultStart = parseFloat(preset.defaultBeatWindows[0].split("-")[0]) || 1.0;
    return {
      effectiveBpm: preset.targetBpm,
      openingEndSec: defaultStart,
      beatWindows: preset.defaultBeatWindows,
      syncedFromMusic: false,
      syncSummary: `Default ${preset.targetBpm} BPM preset timing (no BGM beat map)`,
    };
  }

  const clipLen = preset.recommendedClipSec; // 6.0s (or 8.0s if overridden)
  // Scale phrase duration cleanly to clipLen so all 4 beats stay snappy with zero 2s dead tail
  const rawBarSec = (60 / validBpm) * (validBpm < 95 ? 2 : 4);
  const phraseSec =
    clipLen <= 6
      ? Math.max(1.15, Math.min(1.4, rawBarSec * 0.72))
      : Math.max(1.4, Math.min(1.85, rawBarSec));
  const minOpening = clipLen <= 6 ? 0.4 : 0.6;
  const maxOpening = clipLen <= 6 ? 0.8 : 1.3;
  const rawOpeningEnd = Math.max(
    minOpening,
    Math.min(maxOpening, round1(clipLen - 4 * phraseSec))
  );

  // Optional snap to actual detected downbeat/beat-grid timestamps inside [0.4, clipLen - 0.3]
  const rawBeats =
    audioBeatMap?.downbeatSec && audioBeatMap.downbeatSec.length > 0
      ? audioBeatMap.downbeatSec
      : audioBeatMap?.beatGridSec && audioBeatMap.beatGridSec.length > 0
        ? audioBeatMap.beatGridSec
        : audioBeatMap?.recommendedCutsSec ?? [];
  const beats = rawBeats
    .filter(
      (t): t is number =>
        typeof t === "number" && Number.isFinite(t) && t >= 0.4 && t <= clipLen - 0.3
    )
    .sort((a, b) => a - b);

  const snapToBeat = (target: number, minBound: number, maxBound: number): number => {
    if (beats.length === 0) return round1(Math.max(minBound, Math.min(maxBound, target)));
    let best = target;
    let bestDist = Infinity;
    for (const b of beats) {
      if (b < minBound || b > maxBound) continue;
      const dist = Math.abs(b - target);
      if (dist < bestDist && dist <= 0.35) {
        bestDist = dist;
        best = b;
      }
    }
    return round1(Math.max(minBound, Math.min(maxBound, best)));
  };

  const minStep = clipLen <= 6 ? 1.0 : 1.3;
  const t0 = snapToBeat(rawOpeningEnd, minOpening, maxOpening);
  const t1 = snapToBeat(t0 + phraseSec, t0 + minStep, round1(clipLen * 0.4));
  const t2 = snapToBeat(t1 + phraseSec, t1 + minStep, round1(clipLen * 0.64));
  const t3 = snapToBeat(t2 + phraseSec, t2 + minStep, round1(clipLen * 0.85));

  const beatWindows: [string, string, string, string] = [
    `${t0.toFixed(1)}-${t1.toFixed(1)}s`,
    `${t1.toFixed(1)}-${t2.toFixed(1)}s`,
    `${t2.toFixed(1)}-${t3.toFixed(1)}s`,
    `${t3.toFixed(1)}-${clipLen.toFixed(1)}s`,
  ];

  return {
    effectiveBpm: validBpm,
    openingEndSec: t0,
    beatWindows,
    syncedFromMusic: true,
    syncSummary: `Synced to BGM ${validBpm} BPM (${beatWindows.join(" · ")})`,
  };
}

export function formatTrendActionDescriptionVi(
  presetId: TikTokTrendPresetId
): string {
  const preset = TIKTOK_TREND_PRESET_MAP[presetId];
  return `Nhảy trend (${preset.labelVi}): ${preset.descriptionVi}`;
}

export function looksLikeDanceActionVi(text: string | null | undefined): boolean {
  const normalized = (text || "").trim().toLowerCase();
  if (!normalized) return false;
  return /(nhảy|nhún|bắt beat|múa tay|đánh hông|ghép tim|chạm má|chỉ tay đôi|cuộn tay|vẫy cổ tay|vẫy vai|nhịp nhạc|bài #[1-4])/i.test(
    normalized
  );
}

export function buildTrendStoryboardDirective(
  presetId: TikTokTrendPresetId,
  audioBeatMap?: AudioBeatMap | null
): string {
  const preset = TIKTOK_TREND_PRESET_MAP[presetId];
  const timing = computeDanceBeatTimings(preset, audioBeatMap);
  return [
    `[TIKTOK TREND DANCE OVERRIDE — ${preset.id} · ${preset.labelVi} · ${timing.effectiveBpm} BPM · ${preset.recommendedClipSec}s]`,
    `CRITICAL: This scene is a TikTok Trend Dance clip (NOT a static editorial standing/turning pose).`,
    `Write Vietnamese \`actionDescription\` describing Xu performing "${preset.labelVi}" (${preset.descriptionVi}) while wearing this outfit.`,
    `4 Dance Beats (${timing.syncSummary}):`,
    ...preset.coreBeatActions.map(
      (action, i) => `  - Beat ${i + 1} (${timing.beatWindows[i]}): ${action}`
    ),
    `Start-Frame Stance Rule: ${preset.imageStartFrameDirective}`,
  ].join("\n");
}

export function buildTrendImageFramingDirective(
  presetId: TikTokTrendPresetId
): string {
  const preset = TIKTOK_TREND_PRESET_MAP[presetId];
  return [
    `[TREND DANCE START-FRAME LOCK — ${preset.id}]`,
    `Target routine: ${preset.labelVi} (${preset.shortTagVi}).`,
    preset.imageStartFrameDirective,
  ].join("\n");
}

export function buildTrendVisionDirective(
  presetId: TikTokTrendPresetId,
  audioBeatMap?: AudioBeatMap | null
): string {
  const preset = TIKTOK_TREND_PRESET_MAP[presetId];
  const timing = computeDanceBeatTimings(preset, audioBeatMap);
  return [
    `[LOCKED TIKTOK TREND CHOREOGRAPHY — ${preset.id} · ${timing.effectiveBpm} BPM · ${preset.recommendedClipSec}s]`,
    `Music Timing Alignment: ${timing.syncSummary}`,
    `Hand requirement: ${preset.handRequirement} | Framing: ${preset.framing}.`,
    `BIOMECHANICS & TEMPO RULE (${timing.effectiveBpm} BPM): ${preset.biomechanicsDirective}`,
    `ADAPTABLE OPENING (0.0-${timing.openingEndSec.toFixed(1)}s — match exact Step 3 photo): ${preset.openingRule}`,
    `LOCKED 4 CORE BEATS (MUST preserve sequence, landmarks, and beat timestamps for editing):`,
    ...preset.coreBeatActions.map(
      (action, i) => `  Beat ${i + 1} (${timing.beatWindows[i]}): ${action}`
    ),
    `LOCKED ENDING POSE (brisk final 0.3s settle — ZERO 1.5-2s idle standing/smiling tail): ${preset.endingPose}`,
    `HARD BAG-HAND LOCK (HIGHEST PRIORITY OVERRIDE — ZERO BAG TELEPORTING / HAND-SWITCHING):
  - First inspect the attached Step 3 photo:
    (A) If she is NOT holding a hand-held/top-handle/wrist/forearm/shoulder bag (or only wears a hands-free crossbody bag): perform the full two-hand choreography above normally.
    (B) If the attached Step 3 photo shows ANY hand-held bag, top-handle bag, forearm bag, clutch, or shoulder bag occupying one hand/arm — EVEN IF a two-hand preset was selected above — you MUST AUTOMATICALLY switch to ONE-HAND CHOREOGRAPHY:
        1. STRICTLY FORBIDDEN phrases: NEVER write "both hands", "both arms", "both forearms", "both open palms", "double index-finger", "double peace-sign", or "two-hand heart".
        2. EXPLICIT BODY + SCREEN-SPACE LOCK: Name BOTH her exact anatomical hand AND its side of the 9:16 frame (e.g., "her right hand, on the viewer's left side of the frame, stays lowered beside her right hip firmly gripping the bag handle for all ${preset.recommendedClipSec} seconds"). The bag MUST NEVER switch hands, cross her body, float, or detach.
        3. SINGLE FREE-ARM BEATS: Adapt all 4 beats so ONLY her opposite free arm performs crisp single-hand gestures (single-hand beat-point, single-arm hip-pop skirt flare, single-hand peace-sign V or cheek tap, single-hand hair sweep) while her bag-holding arm remains naturally lowered and grounded beside her hip.`,
  ].join("\n");
}

/**
 * Deterministic safety net for Agent 04v:
 * If the compiled Veo prompt or Vision observation clearly states that KOC is holding a bag
 * in one hand/forearm, scrub any contradictory two-hand choreography phrases ("both hands",
 * "both arms", "double index-finger", etc.) so Veo 3 never teleports/switches the bag across hands.
 */
export function enforceBagHandConsistencyInVeoPrompt(
  prompt: string,
  observedStartFrameVi?: string | null
): { prompt: string; patched: boolean; bagHandSide: "right" | "left" | null } {
  const combined = `${prompt}\n${observedStartFrameVi || ""}`;
  const cleaned = stripNegatedBagClauses(combined);

  const rightHandBagRe =
    /\b(?:right\s+(?:hand|forearm|wrist|arm)[^.\n]{0,55}(?:holding|gripping|carrying|securing|resting\s+on)[^.\n]{0,45}(?:bag|handbag|purse|tote|clutch|strap|handle)|(?:bag|handbag|purse|tote|clutch)[^.\n]{0,45}(?:in|on)\s+her\s+right\s+(?:hand|forearm|wrist|arm))|tay\s+phải[^.\n]{0,35}(?:cầm|xách|giữ|đeo)[^.\n]{0,25}túi/i;
  const leftHandBagRe =
    /\b(?:left\s+(?:hand|forearm|wrist|arm)[^.\n]{0,55}(?:holding|gripping|carrying|securing|resting\s+on)[^.\n]{0,45}(?:bag|handbag|purse|tote|clutch|strap|handle)|(?:bag|handbag|purse|tote|clutch)[^.\n]{0,45}(?:in|on)\s+her\s+left\s+(?:hand|forearm|wrist|arm))|tay\s+trái[^.\n]{0,35}(?:cầm|xách|giữ|đeo)[^.\n]{0,25}túi/i;

  const bagHandSide: "right" | "left" | null = rightHandBagRe.test(cleaned)
    ? "right"
    : leftHandBagRe.test(cleaned)
      ? "left"
      : null;

  if (!bagHandSide) {
    return { prompt, patched: false, bagHandSide: null };
  }

  const freeSide = bagHandSide === "right" ? "left" : "right";
  const bagViewerSide = bagHandSide === "right" ? "viewer's left" : "viewer's right";

  let out = prompt;
  let patched = false;

  const replacements: Array<[RegExp, string]> = [
    [/\bdouble\s+index-finger\b/gi, "single index-finger"],
    [/\bdouble\s+peace-sign\b/gi, "single-hand peace-sign"],
    [/\bdouble\s+open-palm\b/gi, "single open-palm"],
    [/\btwo-hand\s+heart\s+shape\b/gi, "playful single-hand cheek heart gesture"],
    [/\bextending\s+both\s+arms\b/gi, `extending her free ${freeSide} arm`],
    [/\bsnaps\s+both\s+forearms\b/gi, `snaps her free ${freeSide} forearm`],
    [/\bbrings\s+both\s+(?:wide-)?open\s+palms\s+beside\s+her\s+cheeks\b/gi, `brings her free ${freeSide} open palm beside her cheek`],
    [/\bsnaps\s+both\s+(?:wide-)?open\s+palms\s+up\s+beside\s+(?:both\s+)?cheeks\b/gi, `brings her free ${freeSide} open palm beside her cheek`],
    [/\blift\s+both\s+hands\b/gi, `lift her free ${freeSide} hand`],
    [/\blower\s+both\s+hands\b/gi, `lower her free ${freeSide} hand`],
    [/\bbrings\s+her\s+hands\s+together\b/gi, `raises her free ${freeSide} hand`],
    [/\bwith\s+both\s+open\s+palms\b/gi, `with her free ${freeSide} open palm`],
    [/\balternating\s+circular\s+hand-roll\b/gi, `single-arm circular groove roll with her free ${freeSide} hand`],
  ];

  for (const [re, rep] of replacements) {
    if (re.test(out)) {
      out = out.replace(re, rep);
      patched = true;
    }
  }

  // Ensure explicit screen-space anchor is present so Veo 3 never mirrors/swaps bag hand
  if (!/viewer's\s+(?:left|right)/i.test(out)) {
    out = `${out.trim()} Her ${bagHandSide} hand (on the ${bagViewerSide} side of the frame) stays lowered beside her ${bagHandSide} hip gripping the bag throughout the entire clip, with zero hand-switching.`;
    patched = true;
  }

  return { prompt: out, patched, bagHandSide };
}

function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

/**
 * Deterministic fingerprint of Step 2 config that governs Agent 03b's compiled imagePrompt.
 * Used to ensure stale imagePrompts from a previous preset/motionMode cannot bypass server approval.
 */
export function computeImagePromptConfigFingerprint(params: {
  motionMode?: MotionMode | null;
  trendSelectionMode?: TrendSelectionMode | null;
  trendPresetId?: TikTokTrendPresetId | null;
  makeupPresetId?: string | null;
  hairPresetId?: string | null;
  nailPresetId?: string | null;
  backgroundLabel?: string | null;
  speakingMode?: string | null;
}): string {
  const normalized = [
    `ipc1`,
    `mm=${normalizeMotionMode(params.motionMode)}`,
    `tsm=${normalizeTrendSelectionMode(params.trendSelectionMode)}`,
    `tp=${params.trendPresetId || ""}`,
    `mk=${(params.makeupPresetId || "").trim()}`,
    `hr=${(params.hairPresetId || "").trim()}`,
    `nl=${(params.nailPresetId || "").trim()}`,
    `bg=${(params.backgroundLabel || "").trim()}`,
    `sm=${params.speakingMode || "silent_broll"}`,
  ].join("|");
  return `ipc_${fnv1aHex(normalized)}`;
}

/**
 * Issue #2: Deterministic browser+server FNV-1a fingerprint of all Vision Video Director inputs,
 * including effective beat timings (opening + 4 beat windows + downbeat/cut grids) so two tracks
 * with the exact same BPM but different beat phase/timings produce distinct fingerprints.
 */
export function computeVisionVideoInputFingerprint(params: {
  imageUrl?: string | null;
  motionMode?: MotionMode | null;
  trendSelectionMode?: TrendSelectionMode | null;
  trendPresetId?: TikTokTrendPresetId | null;
  speakingMode?: string | null;
  voice?: string | null;
  asmrPreset?: string | null;
  actionDescription?: string | null;
  recommendedClipSec?: number | null;
  audioBeatMap?: AudioBeatMap | null;
}): string {
  const danceTiming =
    params.trendPresetId && isValidTikTokTrendPresetId(params.trendPresetId)
      ? computeDanceBeatTimings(
          TIKTOK_TREND_PRESET_MAP[params.trendPresetId],
          params.audioBeatMap
        )
      : null;
  const effectiveBeatSignature = danceTiming
    ? `${danceTiming.effectiveBpm}:${danceTiming.openingEndSec.toFixed(1)}:${danceTiming.beatWindows.join(",")}`
    : [
        typeof params.audioBeatMap?.bpm === "number"
          ? Math.round(params.audioBeatMap.bpm)
          : "",
        (params.audioBeatMap?.downbeatSec ?? params.audioBeatMap?.beatGridSec ?? [])
          .slice(0, 8)
          .map((t) => round1(t).toFixed(1))
          .join(","),
        (params.audioBeatMap?.recommendedCutsSec ?? [])
          .slice(0, 8)
          .map((t) => round1(t).toFixed(1))
          .join(","),
      ].join(":");

  const normalized = [
    `v2`,
    `img=${(params.imageUrl || "").trim()}`,
    `mm=${normalizeMotionMode(params.motionMode)}`,
    `tsm=${normalizeTrendSelectionMode(params.trendSelectionMode)}`,
    `tp=${params.trendPresetId || ""}`,
    `sm=${params.speakingMode || "silent_broll"}`,
    `vo=${(params.voice || "").trim().replace(/\s+/g, " ")}`,
    `asmr=${params.asmrPreset || "none"}`,
    `act=${(params.actionDescription || "").trim().replace(/\s+/g, " ").slice(0, 180)}`,
    `sec=${params.recommendedClipSec ?? ""}`,
    `bpm=${typeof params.audioBeatMap?.bpm === "number" ? Math.round(params.audioBeatMap.bpm) : ""}`,
    `drop=${typeof params.audioBeatMap?.beatDropSec === "number" ? round1(params.audioBeatMap.beatDropSec) : ""}`,
    `beats=${effectiveBeatSignature}`,
  ].join("|");

  return `vvp_${fnv1aHex(normalized)}`;
}
