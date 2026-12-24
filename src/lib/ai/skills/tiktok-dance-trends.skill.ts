import type {
  AudioBeatMap,
  MotionMode,
  ProductCategory,
  StylingAccessoryItem,
  TikTokTrendPresetId,
  TrendSelectionMode,
  VideoBriefScene,
} from "@/types/agent";
import {
  TIKTOK_DANCE_SOURCE_DATA,
  TIKTOK_DANCE_SOURCE_MAP,
  getDanceSegmentAt,
  getDanceSourceById,
  sliceDanceSegments,
  type DanceAudioBeatMap,
  type DanceSegment,
  type DanceTrendSource,
  type DownbeatSourceKind,
  type MeasurementConfidence,
  type SlicedDanceSegment,
  type SlicedDanceWindow,
} from "./tiktok-dance-source-data";

export {
  TIKTOK_DANCE_SOURCE_DATA,
  TIKTOK_DANCE_SOURCE_MAP,
  getDanceSegmentAt,
  getDanceSourceById,
  sliceDanceSegments,
  type DanceAudioBeatMap,
  type DanceSegment,
  type DanceTrendSource,
  type DownbeatSourceKind,
  type MeasurementConfidence,
  type SlicedDanceSegment,
  type SlicedDanceWindow,
};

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
  /** True when preset is kept only for legacy DB compatibility (hidden from new selection & auto) */
  deprecated?: boolean;
  /** Full uncompressed Stage 1 source choreography & measured audio beat map (primary source for Stage 2) */
  sourceData?: DanceTrendSource;
  recommendedClipSec: 6 | 8;
  targetBpm: number;
  biomechanicsDirective: string;
  openingRule: string;
  /**
   * @deprecated Transitional 4-beat runtime summary aligned with `sourceData`.
   * Stage 2 Dynamic Choreography Allocation will slice `sourceData.choreographyTimeline` directly.
   */
  coreBeatActions: [string, string, string, string];
  /** Default 4 beat windows when no AudioBeatMap is provided */
  defaultBeatWindows: [string, string, string, string];
  /** @deprecated Back-compat combined strings (default windows + actions) */
  coreBeats: [string, string, string, string];
  endingPose: string;
  imageStartFrameDirective: string;
}

export const DANCE_TREND_ACCESSORY_REMOVAL_RULE = `DANCE TREND — ACCESSORY REMOVAL RULE (MANDATORY HANDS-FREE):
- Preserve the exact clothing, footwear, hairstyle, jewelry (necklaces, earrings, rings, bracelets, watches), belts, headwear, scarves, socks, and eyewear from the outfit reference.
- REMOVE ALL handbags, shoulder bags, crossbody bags, tote bags, backpacks, purses, clutches, bag straps, and handheld props (phones, coffee cups, flowers, books), EVEN WHEN PRESENT in the outfit reference.
- Both hands MUST be completely empty, naturally relaxed, fully visible, and independently available for dancing.
- Reconstruct any clothing areas previously occluded by bags or straps using consistent fabric, color, texture, and garment structure.
- The starting pose MUST support the opening movement of the selected dance choreography.
- NO intentional product presentation or catalog modeling poses.`;

export const DANCE_TREND_CHOREOGRAPHY_PRIORITY_RULE = `DANCE TREND — CHOREOGRAPHY PRIORITY (STRICT SOURCE FIDELITY):
- The primary objective is faithful execution of the selected TikTok dance choreography.
- The performer naturally wears the supplied outfit throughout the dance.
- Preserve the original gesture sequence, hand shapes, wrist rotations, elbow trajectories, shoulder rhythm, hip movement, knee pulses, weight transfers, facial expressions, and rhythmic accents.
- Both hands remain completely free and available for choreography (ZERO bag-holding or single-hand workaround).
- DO NOT introduce fashion modeling gestures, product presentation movements, garment adjustments, skirt grabbing, hair sweeping, or unrelated posing unless explicitly present in the source choreography.
- Maintain continuous dance motion and preserve the characteristic dynamics of the original trend.`;

export const TIKTOK_TREND_PRESETS: TikTokTrendPreset[] = [
  {
    id: "beat_point_cheek_tap",
    labelVi: "Bài #1 · Hạt Mưa Vương Vấn (@monbecon)",
    shortTagVi: "Toàn thân · 2 tay tự do",
    descriptionVi:
      "Vũ đạo năng động từ @monbecon (139.67 BPM): vẫy tay + chống hông → chỉ cam 1 tay + nhấc gối cao → cuộn cổ tay chúc ngực → ngón trỏ+út cạnh má hạ eo.",
    validationStatus: "verified",
    validationBadgeVi: "Đã kiểm chứng",
    validationNoteVi:
      "Đã bóc tách 100% thời lượng 13.133s + đo 139.67 BPM từ video gốc @monbecon",
    framing: "full_body",
    handRequirement: "two_hands_free",
    sourceData: TIKTOK_DANCE_SOURCE_MAP.beat_point_cheek_tap,
    recommendedClipSec: 6,
    targetBpm: 140,
    biomechanicsDirective:
      "Upbeat energetic full-body V-pop remix groove with crisp knee bounce, wide-stance hip shifts, clean single-leg high-knee accents, and sharp wrist/finger articulation. Bright open-mouth radiant smile with continuous direct eye contact. ZERO fabricated hair-sweeping or fashion modeling poses.",
    openingRule:
      "Unlock smoothly from the exact reference Start Frame with both hands empty and free, locking direct bright eye contact into the lens and catching the beat immediately.",
    defaultBeatWindows: ["0.6-2.0s", "2.0-3.4s", "3.4-4.7s", "4.7-6.0s"],
    coreBeatActions: [
      "Anchor left hand cleanly on left hip while right arm raises beside head/shoulder waving an open 5-finger palm side-to-side with rhythmic knee bounce and alternating hip push.",
      "Extend right arm straight forward pointing a sharp single right index finger directly at the camera lens (left hand on hip), then flow directly into crisp high right-knee lifts to hip level with a forward open-palm push.",
      "Gather feet neatly into a subtle 3/4 stance, lift both arms to shoulder height, fold both wrists 90 degrees downward pointing closed fingers toward center chest, and glide both hands smoothly down toward the waist.",
      "Raise both hands beside outer cheeks with BOTH index finger and pinky finger extended (middle & ring fingers curled, cute horns gesture), then bounce shoulders rhythmically before lowering both hands near the waist/lower ribs with elbows tucked in.",
    ],
    coreBeats: [
      "0.6-2.0s: Anchor left hand cleanly on left hip while right arm raises beside head/shoulder waving an open 5-finger palm side-to-side with rhythmic knee bounce and alternating hip push.",
      "2.0-3.4s: Extend right arm straight forward pointing a sharp single right index finger directly at the camera lens (left hand on hip), then flow directly into crisp high right-knee lifts to hip level with a forward open-palm push.",
      "3.4-4.7s: Gather feet neatly into a subtle 3/4 stance, lift both arms to shoulder height, fold both wrists 90 degrees downward pointing closed fingers toward center chest, and glide both hands smoothly down toward the waist.",
      "4.7-6.0s: Raise both hands beside outer cheeks with BOTH index finger and pinky finger extended (middle & ring fingers curled, cute horns gesture), then bounce shoulders rhythmically before lowering both hands near the waist/lower ribs with elbows tucked in.",
    ],
    endingPose:
      "Compact 3/4 centered stance with elbows tucked in, both hands lowered near waist/lower ribs, beaming smile facing camera.",
    imageStartFrameDirective:
      "Full-body vertical 9:16 framing centered on X=50% with generous floor space below shoes and open elbow room on both sides for wide-stance steps and high-knee lifts. Both hands completely empty and free (NO bags or handheld props).",
  },
  {
    id: "skirt_sway_joyful_bounce",
    labelVi: "Bài #2 · Nhún Nhảy Năng Động (Tứ Cô Nương)",
    shortTagVi: "Toàn thân · Hợp mọi outfit",
    descriptionVi:
      "Điệu nhảy vui tươi từ @_sinhpeu_ (126.05 BPM): cuộn tay trong-ra-ngoài → dang cánh tay đánh hông → chào ngang trán → xòe tay áp má → chạm thái dương nghiêng đầu.",
    validationStatus: "verified",
    validationBadgeVi: "Đã kiểm chứng",
    validationNoteVi:
      "Đã bóc tách 100% thời lượng 11.920s + đo 126.05 BPM từ video gốc @_sinhpeu_ (hợp cả quần dài lẫn váy)",
    framing: "full_body",
    handRequirement: "two_hands_free",
    sourceData: TIKTOK_DANCE_SOURCE_MAP.skirt_sway_joyful_bounce,
    recommendedClipSec: 6,
    targetBpm: 126,
    biomechanicsDirective:
      "Joyful, bouncy full-body disco-pop dance with continuous springy knee bounce, lively side-to-side weight transfers, crisp downward wrist-flex hip pulses, and outfit-agnostic choreography (works identically in trousers, jeans, or skirts; ZERO garment/skirt grabbing). Beaming ear-to-ear smile with playful head tilts.",
    openingRule:
      "Unlock smoothly from the exact Start Frame with both hands empty and free, breaking into a beaming joyful smile and bouncing straight into the rhythm.",
    defaultBeatWindows: ["0.6-2.0s", "2.0-3.4s", "3.4-4.7s", "4.7-6.0s"],
    coreBeatActions: [
      "Execute a fast circular inside-to-outside forearm roll with loose fists in front of the chest, then push both upward-facing palms forward and extend both arms wide horizontally at shoulder height with a strong right-then-left hip swing.",
      "Drop both open hands to hip height performing crisp rhythmic downward wrist-flex pulses while stepping side-to-side with bouncy bent knees and lively hip weight shifts.",
      "Tuck left hand neatly behind left waist while right hand rises across the forehead in a playful salute/wipe gesture and sweeps open outward to anatomical right (viewer's left) with a cheeky smile.",
      "Bring wide-open 5-finger palms cleanly beside both cheeks facing the camera with a peak beaming smile, then curl both soft fists lightly beside both temples executing 2 deep symmetric cute head tilts: anatomical left (viewer's right) then anatomical right (viewer's left).",
    ],
    coreBeats: [
      "0.6-2.0s: Execute a fast circular inside-to-outside forearm roll with loose fists in front of the chest, then push both upward-facing palms forward and extend both arms wide horizontally at shoulder height with a strong right-then-left hip swing.",
      "2.0-3.4s: Drop both open hands to hip height performing crisp rhythmic downward wrist-flex pulses while stepping side-to-side with bouncy bent knees and lively hip weight shifts.",
      "3.4-4.7s: Tuck left hand neatly behind left waist while right hand rises across the forehead in a playful salute/wipe gesture and sweeps open outward to anatomical right (viewer's left) with a cheeky smile.",
      "4.7-6.0s: Bring wide-open 5-finger palms cleanly beside both cheeks facing the camera with a peak beaming smile, then curl both soft fists lightly beside both temples executing 2 deep symmetric cute head tilts: anatomical left (viewer's right) then anatomical right (viewer's left).",
    ],
    endingPose:
      "Compact centered stance, feet gathered together, both soft fists held lightly beside temples (identical temple-side trajectory even with no hat), head tilted deeply to anatomical right (viewer's left) with beaming cute smile.",
    imageStartFrameDirective:
      "Full-body vertical 9:16 framing centered on X=50% with wide side clearance for horizontal arm extensions and side-step weight transfers, shoes fully visible on floor. Both hands completely empty and free (NO bags or handheld props).",
  },
  {
    id: "one_hand_bag_groove",
    labelVi: "Bài #3 · Nhún nhịp 1 tay giữ túi (Ngừng dùng)",
    shortTagVi: "Legacy · Đã ngừng dùng",
    descriptionVi:
      "Preset cũ giữ lại chỉ để tương thích các chiến dịch đã tạo trước đây. Không dùng cho chiến dịch mới.",
    validationStatus: "experimental",
    validationBadgeVi: "Ngừng dùng (Legacy)",
    validationNoteVi:
      "Đã ngừng dùng từ Giai đoạn 1.5 — chế độ Dance Trend mới giải phóng 2 tay ngay từ Bước 3.",
    framing: "full_body",
    handRequirement: "one_hand_bag_ok",
    deprecated: true,
    recommendedClipSec: 6,
    targetBpm: 126,
    biomechanicsDirective:
      "Legacy single-hand groove preserved strictly for backward compatibility with older campaigns.",
    openingRule:
      "Unlock smoothly from the exact Start Frame keeping the bag anchored on its observed side.",
    defaultBeatWindows: ["0.6-2.0s", "2.0-3.4s", "3.4-4.7s", "4.7-6.0s"],
    coreBeatActions: [
      "Light lateral step with bouncy knees and opposite hip-pop while keeping the bag anchored.",
      "Free hand snaps a crisp single index-finger point toward the camera lens with rhythmic shoulder bounce.",
      "Free hand rises beside cheek with a playful wink while the bag remains anchored.",
      "Free hand relaxes cleanly returning to centered X=50% axis.",
    ],
    coreBeats: [
      "0.6-2.0s: Light lateral step with bouncy knees and opposite hip-pop while keeping the bag anchored.",
      "2.0-3.4s: Free hand snaps a crisp single index-finger point toward the camera lens with rhythmic shoulder bounce.",
      "3.4-4.7s: Free hand rises beside cheek with a playful wink while the bag remains anchored.",
      "4.7-6.0s: Free hand relaxes cleanly returning to centered X=50% axis.",
    ],
    endingPose: "Centered X=50% stance with confident eye contact.",
    imageStartFrameDirective:
      "Full-body vertical 9:16 framing centered on X=50% with full footwear visibility.",
  },
  {
    id: "closeup_hand_heart_dance",
    labelVi: "Bài #4 · Múa Tay Ghép Tim Trung Cận (@ndp_2002)",
    shortTagVi: "Trung cận đùi lên · 2 tay tự do",
    descriptionVi:
      "Vũ đạo trung cận từ @ndp_2002 (136.00 BPM): ghép tim trước ngực → chào 2 ngón chụm thái dương mở bung → nháy mắt phải + đẩy khung chữ L → 2 ngón trỏ lắc chỉ cam → chạm gò má.",
    validationStatus: "verified",
    validationBadgeVi: "Đã kiểm chứng",
    validationNoteVi:
      "Đã bóc tách 100% thời lượng 21.867s + đo 136.00 BPM từ video gốc @ndp_2002",
    framing: "medium_upper_body",
    handRequirement: "two_hands_free",
    sourceData: TIKTOK_DANCE_SOURCE_MAP.closeup_hand_heart_dance,
    recommendedClipSec: 6,
    targetBpm: 136,
    biomechanicsDirective:
      "Crisp medium upper-body framing (mid-thigh up to just above head); keep both hands cleanly within shoulder-width and NEVER blocking her face; expressive wrist rotations, clean finger shapes, and gentle rhythmic shoulder/torso sway. ZERO inferred lower-leg/footwork motion outside frame.",
    openingRule:
      "Start seamlessly from the exact medium upper-body Start Frame with both hands empty and free, squaring smoothly to the lens with a sweet smile.",
    defaultBeatWindows: ["0.6-2.0s", "2.0-3.4s", "3.4-4.7s", "4.7-6.0s"],
    coreBeatActions: [
      "Rotate both wrists inward in front of the chest to form a clear two-hand heart shape centered at chest level while swaying shoulders gently with a warm radiant smile.",
      "Release the heart and raise left hand then right hand to the temples in a tight two-finger joined salute (index + middle fingers held closely together, NOT a wide cheek peace-sign), then sweep both two-finger hands outward beside the head.",
      "Lower hands while executing a crisp right-eye wink (viewer's left), meet hands briefly near mouth, and push an expanding rectangular two-hand L-frame (horizontal thumbs + 4 vertical joined fingers) smoothly toward the camera with a bright smile.",
      "Point both single index fingers in parallel rhythmic sway (right-left-right-left) then point both index fingers straight at the camera lens, finishing by popping both index fingers to temples and gently touching both index fingertips directly onto the center of both cheeks (pinkies relaxed slightly outward).",
    ],
    coreBeats: [
      "0.6-2.0s: Rotate both wrists inward in front of the chest to form a clear two-hand heart shape centered at chest level while swaying shoulders gently with a warm radiant smile.",
      "2.0-3.4s: Release the heart and raise left hand then right hand to the temples in a tight two-finger joined salute (index + middle fingers held closely together, NOT a wide cheek peace-sign), then sweep both two-finger hands outward beside the head.",
      "3.4-4.7s: Lower hands while executing a crisp right-eye wink (viewer's left), meet hands briefly near mouth, and push an expanding rectangular two-hand L-frame (horizontal thumbs + 4 vertical joined fingers) smoothly toward the camera with a bright smile.",
      "4.7-6.0s: Point both single index fingers in parallel rhythmic sway (right-left-right-left) then point both index fingers straight at the camera lens, finishing by popping both index fingers to temples and gently touching both index fingertips directly onto the center of both cheeks (pinkies relaxed slightly outward).",
    ],
    endingPose:
      "Centered upright medium upper-body stance with both hands releasing softly outward beside shoulders right after the two-index cheek touch, bright sweet smile.",
    imageStartFrameDirective:
      "Medium upper-body vertical 9:16 framing (framed strictly from mid-thigh up to just above the head, matching an indoor TikTok tripod distance). Both hands completely empty and free (NO bags, bag straps, or handheld props; preserve garment straps visible in the outfit reference), arms relaxed ready to dance.",
  },
];

/** Active presets only — excludes deprecated legacy presets from new UI selection & auto-picker */
export const ACTIVE_TIKTOK_TREND_PRESETS: readonly TikTokTrendPreset[] =
  Object.freeze(TIKTOK_TREND_PRESETS.filter((p) => !p.deprecated));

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

export function isDeprecatedTrendPresetId(value: unknown): boolean {
  if (!isValidTikTokTrendPresetId(value)) return false;
  return Boolean(TIKTOK_TREND_PRESET_MAP[value].deprecated);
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
 * (used by Auto-Edit, Storyboard scorer, QA, and Vision Director).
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
 * Strips negated bag clauses (English & Vietnamese) BEFORE bag detection.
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
 * Detects whether an outfit description mentions a bag or handheld prop.
 * Retained for legacy inspection & QA verification.
 */
export function hasShoulderOrHandBag(outfitText: string): boolean {
  const cleaned = stripNegatedBagClauses(outfitText).toLowerCase();
  const occupiedBagRegex =
    /(?:\b(?:shoulder\s+bag|hobo\s+bag|tote\s+bag|tote|handbag|hand[\s-]?held\s+bag|clutch|top[\s-]?handle(?:\s+bag)?|backpack|purse)\b|túi\s+vai|túi\s+kẹp\s+nách|túi\s+xách\s+tay|túi\s+xách|túi\s+cầm\s+tay|cầm\s+túi|xách\s+tay|quai\s+túi|quai\s+đeo\s+vai|ba\s*lô|balo)/i;
  const mentionsCrossbodyOnly =
    /(?:\bcross[\s-]?body\b|đeo\s+chéo)/i.test(cleaned) &&
    !occupiedBagRegex.test(cleaned);
  if (mentionsCrossbodyOnly) return false;
  return occupiedBagRegex.test(cleaned);
}

/**
 * Pure helper (Dance Mode Isolation): derives `effectiveOutfitLock` from an original
 * `outfitLock` string by removing all bags (shoulder, crossbody, tote, handbag, backpack,
 * purse, clutch, straps) and handheld props (phone, coffee cup, flowers, book) WITHOUT
 * mutating the original outfit data.
 */
export function buildEffectiveDanceOutfitLock(originalOutfitLock: string): string {
  const raw = (originalOutfitLock || "").trim();
  if (!raw) return "";

  const bagOrPropPhraseEn =
    /(?:(?:,|\band\b|\bwith\b|\bincluding\b|\bfeaturing\b)?\s*(?:a|an|her|the)?\s*(?:[a-z0-9-]+\s+){0,4}(?:shoulder\s+bag|cross[\s-]?body\s+bag|hobo\s+bag|tote\s+bag|top[\s-]?handle\s+bag|hand[\s-]?held\s+bag|handbag|clutch|backpack|purse|satchel|bucket\s+bag|bag\s+strap|smartphone|phone\s+in\s+hand|coffee\s+cup|iced\s+coffee|bouquet|handheld\s+prop)s?(?:\s+with\s+(?:a\s+)?(?:[a-z0-9-]+\s+){0,3}(?:buckle|chain|hardware|strap|clasp|logo))?)/gi;

  const bagOrPropPhraseVi =
    /(?:(?:,|\bvà\b|\bkèm\b|\bcùng\b|\bphối\b)?\s*(?:một\s+|chiếc\s+)?(?:túi(?:\s+(?:xách\s+tay|xách|đeo\s+vai|đeo\s+chéo|vai|kẹp\s+nách|cầm\s+tay|tote|da|mini|nhỏ|đen|nâu|trắng|đỏ)){1,3}|ba\s*lô|balo|ví\s+cầm\s+tay|cốc\s+cà\s+phê|ly\s+nước|điện\s+thoại\s+cầm\s+tay|bó\s+hoa))/gi;

  const cleaned = raw
    .replace(bagOrPropPhraseEn, "")
    .replace(bagOrPropPhraseVi, "")
    .replace(/\(\s*\)/g, "")
    .replace(/,\s*,+/g, ",")
    .replace(/,\s*\./g, ".")
    .replace(/\b(?:Includes|Accessories include|Paired with)\s*\./gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();

  return cleaned || raw;
}

/**
 * Pure helper (Dance Mode Isolation): filters out `slot === "bag"` and handheld prop
 * styling items without mutating the original `stylingItems` array.
 */
export function filterStylingItemsForDance(
  items: readonly StylingAccessoryItem[] | null | undefined
): StylingAccessoryItem[] {
  if (!items || items.length === 0) return [];
  const handheldPropRe =
    /(?:\b(?:bag|handbag|tote|clutch|backpack|purse|satchel|phone|coffee\s+cup|bouquet)\b|túi\s*(?:xách|vai|chéo|cầm\s+tay|kẹp\s+nách|tote)|ba\s*lô|balo|ví\s+cầm\s+tay|cốc\s+cà\s+phê|bó\s+hoa)/i;
  return items.filter(
    (it) =>
      it.slot !== "bag" &&
      !handheldPropRe.test(`${it.name || ""} ${it.englishVisualLock || ""}`)
  );
}

/**
 * Compatibility check for selecting a dance preset in auto mode (Stage 1.5):
 * - Deprecated presets (`one_hand_bag_groove`) are NEVER compatible for auto selection.
 * - Bag presence NEVER disqualifies two-hand dance presets (Dance Mode removes bags at Agent 03b).
 * - Bài #2 has NO skirt requirement (works equally well in trousers, jeans, or skirts).
 * - Footwear campaigns stay full-body so shoes remain 100% visible.
 */
export function isPresetCompatibleWithOutfit(
  preset: TikTokTrendPreset,
  params: {
    outfitText: string;
    productCategory?: ProductCategory;
  }
): boolean {
  if (preset.deprecated) {
    return false;
  }

  if (params.productCategory === "footwear" && preset.framing !== "full_body") {
    return false;
  }

  return true;
}

/**
 * Deterministic 0-token trend preset assignment for a scene (Stage 1.5):
 * - Manual preset lock (`selectionMode !== "auto_by_accessories"`) is preserved verbatim
 *   (including legacy `one_hand_bag_groove` on old campaigns for DB backward compatibility).
 * - In `auto_by_accessories`:
 *   1. Strictly excludes `deprecated` presets (NEVER picks `one_hand_bag_groove`).
 *   2. Filters by framing/category compatibility (`isPresetCompatibleWithOutfit`).
 *   3. Prioritizes `"verified"` presets.
 *   4. Matches `audioBeatMap?.bpm` to `targetBpm` (using measured `sourceBpm` when available).
 *   5. Falls back safely to `beat_point_cheek_tap` (never `one_hand_bag_groove`).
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
  // Honor explicit manual preset lock (preserves legacy campaigns too)
  if (params.selectionMode !== "auto_by_accessories") {
    return params.selectionMode;
  }
  if (
    !params.forceReassign &&
    params.existingPresetId &&
    isValidTikTokTrendPresetId(params.existingPresetId) &&
    !isDeprecatedTrendPresetId(params.existingPresetId)
  ) {
    return params.existingPresetId;
  }

  const compatible = ACTIVE_TIKTOK_TREND_PRESETS.filter((preset) =>
    isPresetCompatibleWithOutfit(preset, {
      outfitText: params.outfitText,
      productCategory: params.productCategory,
    })
  );

  const pool =
    compatible.length > 0
      ? compatible
      : [TIKTOK_TREND_PRESET_MAP.beat_point_cheek_tap];

  const verifiedPool = pool.filter((p) => p.validationStatus === "verified");
  const candidatePool = verifiedPool.length > 0 ? verifiedPool : pool;

  const rawBpm = params.audioBeatMap?.bpm;
  const validBpm =
    typeof rawBpm === "number" && Number.isFinite(rawBpm) && rawBpm >= 60 && rawBpm <= 200
      ? rawBpm
      : null;

  if (validBpm !== null && candidatePool.length > 1) {
    const scored = candidatePool
      .map((preset) => {
        const refBpm = preset.sourceData?.sourceBpm ?? preset.targetBpm;
        return {
          preset,
          bpmDiff: Math.abs(refBpm - validBpm),
        };
      })
      .sort((a, b) => a.bpmDiff - b.bpmDiff);

    const bestDiff = scored[0].bpmDiff;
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
 * Deterministic BPM & AudioBeatMap timing alignment for transitional 6s clips (0 LLM tokens).
 * Does NOT mutate `sourceData.choreographyTimeline` timestamps.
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
    const defaultStart = parseFloat(preset.defaultBeatWindows[0].split("-")[0]) || 0.6;
    return {
      effectiveBpm: Math.round(preset.sourceData?.sourceBpm ?? preset.targetBpm),
      openingEndSec: defaultStart,
      beatWindows: preset.defaultBeatWindows,
      syncedFromMusic: false,
      syncSummary: `Default ${Math.round(preset.sourceData?.sourceBpm ?? preset.targetBpm)} BPM preset timing (no BGM beat map)`,
    };
  }

  const clipLen = preset.recommendedClipSec;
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
  return /(nhảy|nhún|bắt beat|múa tay|đánh hông|ghép tim|chạm má|chỉ tay|cuộn tay|vẫy cổ tay|vẫy vai|nhịp nhạc|bài #[1-4])/i.test(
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
    `CRITICAL: This scene is a TikTok Trend Dance clip (NOT a Fashion Showcase or static editorial pose).`,
    `Write Vietnamese \`actionDescription\` describing Xu performing "${preset.labelVi}" (${preset.descriptionVi}) with both hands completely free (NO bags or handheld props, NO fabricated product-showcase gestures).`,
    `Choreography Highlights (${timing.syncSummary}):`,
    ...preset.coreBeatActions.map(
      (action, i) => `  - Phase ${i + 1} (${timing.beatWindows[i]}): ${action}`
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
    preset.deprecated ? "" : DANCE_TREND_ACCESSORY_REMOVAL_RULE,
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * Builds the choreography directive for Agent 04v (Vision Video Director).
 * - For all active presets (`!deprecated`): injects `DANCE_TREND_CHOREOGRAPHY_PRIORITY_RULE`,
 *   omits `HARD BAG-HAND LOCK`, and never dumps the entire uncompressed `sourceData.choreographyTimeline`.
 * - Never sends contradictory old vs new directives.
 */
export function buildTrendVisionDirective(
  presetId: TikTokTrendPresetId,
  audioBeatMap?: AudioBeatMap | null
): string {
  const preset = TIKTOK_TREND_PRESET_MAP[presetId];
  const timing = computeDanceBeatTimings(preset, audioBeatMap);
  const sourceRefLine = preset.sourceData
    ? `Verified Source Reference: ${preset.sourceData.sourceCreator} (${preset.sourceData.sourceDurationSec}s · ${preset.sourceData.sourceBpm} BPM · ${preset.sourceData.framing})`
    : "";

  return [
    `[LOCKED TIKTOK TREND CHOREOGRAPHY — ${preset.id} · ${timing.effectiveBpm} BPM · ${preset.recommendedClipSec}s]`,
    sourceRefLine,
    `Music Timing Alignment: ${timing.syncSummary}`,
    `Framing: ${preset.framing} | Hands: ${preset.deprecated ? "legacy single-hand" : "both hands completely free"}.`,
    preset.deprecated ? "" : DANCE_TREND_CHOREOGRAPHY_PRIORITY_RULE,
    `BIOMECHANICS & EXPRESSION STYLE: ${preset.biomechanicsDirective}`,
    `ADAPTABLE OPENING (0.0-${timing.openingEndSec.toFixed(1)}s — match exact Step 3 photo): ${preset.openingRule}`,
    `VERIFIED CHOREOGRAPHY SEQUENCE (preserve exact finger shapes, wrist motion, and dynamics):`,
    ...preset.coreBeatActions.map(
      (action, i) => `  Beat ${i + 1} (${timing.beatWindows[i]}): ${action}`
    ),
    `VERIFIED ENDING STATE: ${preset.endingPose}`,
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * @deprecated Legacy safety net kept ONLY for backward compatibility with deprecated
 * `one_hand_bag_groove` campaigns. Active Dance Mode presets NEVER call this function.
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
    [/\blift\s+both\s+hands\b/gi, `lift her free ${freeSide} hand`],
    [/\blower\s+both\s+hands\b/gi, `lower her free ${freeSide} hand`],
  ];

  for (const [re, rep] of replacements) {
    if (re.test(out)) {
      out = out.replace(re, rep);
      patched = true;
    }
  }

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
    `ipc2`,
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
 * Deterministic browser+server FNV-1a fingerprint of all Vision Video Director inputs.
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
    `v3`,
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
