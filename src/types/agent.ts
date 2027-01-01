import type { CreativeStyleId, VideoScenario } from "@/lib/concept-library";

export type ProductCategory = "clothing" | "dress" | "footwear" | "home_decor";

export type MarketplacePlatform = "tiktok_shop" | "shopee" | "other";

export interface KocMakeupPreset {
  id: string;
  name: string;
  englishDirective: string;
  imageUrl?: string | null;
}

export interface KocHairPreset {
  id: string;
  name: string;
  englishDirective: string;
}

export interface KocNailPreset {
  id: string;
  name: string;
  englishDirective: string;
}

export const KOC_NAIL_DEFAULT_MARKER_ID = "__default_nail__";

export const KOC_NAIL_PRESETS: KocNailPreset[] = [
  {
    id: "auto_ai",
    name: "AI tự phối theo set đồ",
    englishDirective:
      "Clean salon-manicured short almond nails in a harmonious neutral or muted tone that complements the outfit colorway",
  },
  {
    id: "natural_clean",
    name: "Móng ngắn sạch tự nhiên",
    englishDirective:
      "Short natural clean bare nails with healthy translucent sheen, neat cuticles, zero nail polish",
  },
  {
    id: "sheer_nude_jelly",
    name: "Nude thạch trong Hàn Quốc",
    englishDirective:
      "Short-medium oval nails with sheer Korean milky-pink jelly gel polish, glossy healthy translucent finish",
  },
  {
    id: "almond_french",
    name: "Hạnh nhân French tip sữa",
    englishDirective:
      "Medium almond-shaped nails with sheer rosy nude base and delicate thin milky-white French tips, glossy gel finish",
  },
  {
    id: "milk_tea_cateye",
    name: "Mắt mèo trà sữa / nâu tây",
    englishDirective:
      "Medium almond nails with soft milk-tea caramel velvet cat-eye gel shimmer, subtle warm magnetic glow",
  },
  {
    id: "cherry_red_short",
    name: "Đỏ cherry ngắn vuông sang",
    englishDirective:
      "Short squoval nails painted in glossy deep cherry-wine red gel polish, high-fashion editorial contrast",
  },
  {
    id: "pearl_glazed",
    name: "Tráng gương ngọc trai",
    englishDirective:
      "Short-medium almond nails with sheer glazed donut pearl chrome sheen over milky ivory base",
  },
  {
    id: "mocha_brown_gloss",
    name: "Nâu mocha bóng thu đông",
    englishDirective:
      "Short-medium oval nails in glossy warm espresso-mocha brown gel polish, chic autumn Korean look",
  },
];

export function resolveNailPresetDirective(
  nailPresetId?: string | null
): string {
  const found = KOC_NAIL_PRESETS.find((n) => n.id === nailPresetId);
  return found?.englishDirective ?? KOC_NAIL_PRESETS[1].englishDirective;
}

export function filterCleanMakeupPresets(
  makeupPresets?: KocMakeupPreset[] | null
): KocMakeupPreset[] {
  const cleaned = (makeupPresets ?? []).filter(
    (m) => m && m.id !== KOC_NAIL_DEFAULT_MARKER_ID
  );
  return cleaned.length > 0 ? cleaned : DEFAULT_MAKEUP_PRESETS;
}

/**
 * Resolve the best KOC Face reference URL for the active makeup preset.
 * When the user selected a non-bare-face makeup preset that has its own reference
 * portrait (`makeupPreset.imageUrl`), use it as Face Ref #1 so image generation,
 * Chrome Extension, and Vision QA lock both facial bone structure AND target makeup.
 */
export function resolveKocFaceRef(params: {
  kocFaceUrl?: string | null;
  makeupPreset?: { id?: string; name?: string; imageUrl?: string | null } | null;
}): {
  url: string;
  isMakeupRef: boolean;
  label: string;
} {
  const makeupImg = params.makeupPreset?.imageUrl?.trim();
  const isBareFace = params.makeupPreset?.id === "bare_face";
  if (makeupImg && !isBareFace) {
    return {
      url: makeupImg,
      isMakeupRef: true,
      label: params.makeupPreset?.name || "Makeup Preset",
    };
  }
  return {
    url: params.kocFaceUrl || "",
    isMakeupRef: false,
    label: "Face KOC gốc",
  };
}

export function getKocDefaultNailPresetId(
  makeupPresets?: KocMakeupPreset[] | null,
  defaultNailPresetId?: string | null
): string {
  if (
    defaultNailPresetId &&
    KOC_NAIL_PRESETS.some((n) => n.id === defaultNailPresetId)
  ) {
    return defaultNailPresetId;
  }
  const marker = (makeupPresets ?? []).find(
    (m) => m.id === KOC_NAIL_DEFAULT_MARKER_ID
  );
  if (marker && KOC_NAIL_PRESETS.some((n) => n.id === marker.name)) {
    return marker.name;
  }
  return "natural_clean";
}

export function withKocDefaultNailPreset(
  makeupPresets: KocMakeupPreset[],
  nailPresetId: string
): KocMakeupPreset[] {
  const filtered = makeupPresets.filter(
    (m) => m.id !== KOC_NAIL_DEFAULT_MARKER_ID
  );
  const validId = KOC_NAIL_PRESETS.some((n) => n.id === nailPresetId)
    ? nailPresetId
    : "natural_clean";
  return [
    ...filtered,
    {
      id: KOC_NAIL_DEFAULT_MARKER_ID,
      name: validId,
      englishDirective: resolveNailPresetDirective(validId),
      imageUrl: null,
    },
  ];
}

export const KOC_HAIR_PRESETS: KocHairPreset[] = [
  {
    id: "straight_wispy",
    name: "Thẳng xõa mái thưa",
    englishDirective:
      "Long straight silky jet-black hair reaching lower chest with light wispy Korean see-through bangs",
  },
  {
    id: "soft_waves",
    name: "Uốn sóng lơi Hàn Quốc",
    englishDirective:
      "Long jet-black hair styled in soft loose Korean S-waves reaching lower chest with airy wispy see-through bangs",
  },
  {
    id: "half_up",
    name: "Buộc nửa đầu dịu dàng",
    englishDirective:
      "Long jet-black hair styled half-up half-down with a minimalist claw clip or thin ribbon, soft face-framing strands and wispy see-through bangs",
  },
  {
    id: "low_bun",
    name: "Búi thấp gọn thanh lịch",
    englishDirective:
      "Effortless chic Korean low bun with jet-black hair, soft loose wispy strands framing cheekbones and light see-through bangs",
  },
  {
    id: "sleek_ponytail",
    name: "Buộc đuôi ngựa năng động",
    englishDirective:
      "Clean medium-high sleek jet-black ponytail with subtle volume at the crown and airy wispy see-through bangs",
  },
];

export const DEFAULT_MAKEUP_PRESET_ID = "korean_bold";

export const DEFAULT_MAKEUP_PRESETS: KocMakeupPreset[] = [
  {
    id: "bare_face",
    name: "Mặt mộc tự nhiên (chưa try-on)",
    englishDirective:
      "Completely bare fresh natural face with zero visible makeup, real clean fair-rosy skin texture, natural unlined eyes, natural softly hydrated bare lips (authentic before-transformation look)",
    imageUrl: null,
  },
  {
    id: "daily_clean",
    name: "Tự nhiên hằng ngày",
    englishDirective:
      "Minimal fresh no-makeup makeup look, natural luminous fair-rosy skin with real micro-texture, softly groomed brows, sheer rosy MLBB lip balm",
    imageUrl: null,
  },
  {
    id: "korean_bold",
    name: "Tone Hàn đậm",
    englishDirective:
      "Defined Korean editorial makeup with authentic natural fair-rosy skin texture (visible fine pores, never bleached or porcelain-plastic). Softly filled straight dark-brown brows, muted peach-brown eyeshadow with crisp thin dark-brown eyeliner flick, well-defined curled wispy lashes, and subtle aegyo-sal definition. Richer peach-rose blush draped cleanly across upper cheeks, finishing with a vivid rosy-berry red gradient lip tint in a soft velvet-satin finish.",
    imageUrl: null,
  },
  {
    id: "korean_cafe",
    name: "Tone Hàn đi cafe",
    englishDirective:
      "Korean dewy peach-pink cafe makeup, luminous glass skin, soft peachy-pink watercolor blush, subtle champagne aegyo-sal shimmer, thin brown puppy eyeliner, glossy coral-rose gradient tint lips",
    imageUrl: null,
  },
  {
    id: "soft_glam",
    name: "Đi tiệc nhẹ / Hẹn hò",
    englishDirective:
      "Elegant soft-glam evening makeup, satin-matte luminous skin, rosewood-mauve eyeshadow with delicate pearl center shimmer, sleek dark-brown winged liner, defined lashes, velvety rosy-berry MLBB lipstick",
    imageUrl: null,
  },
  {
    id: "chic_street",
    name: "Cá tính dạo phố",
    englishDirective:
      "Chic Korean street-editorial makeup, velvet-matte natural skin, feathered brows, crisp subtle espresso cat-eye flick, muted apricot-nude blush, blurred matte muted-terracotta nude lips",
    imageUrl: null,
  },
];

export type StylingSlot =
  | "full_set"
  | "inner_top"
  | "bottom"
  | "shoes"
  | "bag"
  | "accessory"
  | "other";

/** Normalized 0–1000 bounding box on EXIF-normalized source image */
export interface WardrobeCropBox {
  x: number; // 0..1000 left
  y: number; // 0..1000 top
  w: number; // 1..1000 width
  h: number; // 1..1000 height
}

export interface StylingAccessoryItem {
  id: string;
  slot: StylingSlot;
  name: string;
  englishVisualLock: string;
  searchKeyword: string;
  platform: MarketplacePlatform;
  affiliateUrl?: string | null;
  imageUrl?: string | null;
  priceNote?: string | null;
  wardrobeItemId?: number | null;
  /** Source collage image URL when split from multi-outfit image */
  sourceImageUrl?: string | null;
  /** True when item comes from a multi-set collage image */
  isCollage?: boolean;
  /** EXIF-normalized 0–1000 crop box for this exact set */
  cropBox?: WardrobeCropBox | null;
  /** Must be true before Flow/QA/Angle may use a collage item */
  cropApproved?: boolean;
}

export function detectMarketplacePlatform(url?: string | null): MarketplacePlatform {
  const lower = (url || "").toLowerCase();
  if (lower.includes("tiktok.com") || lower.includes("vt.tiktok")) {
    return "tiktok_shop";
  }
  if (lower.includes("shopee.vn") || lower.includes("shp.ee") || lower.includes("s.shopee")) {
    return "shopee";
  }
  return "other";
}

export function buildPlatformSearchUrl(
  platform: MarketplacePlatform,
  keyword: string
): string {
  const q = encodeURIComponent(keyword.trim());
  if (platform === "shopee") {
    return `https://shopee.vn/search?keyword=${q}`;
  }
  if (platform === "tiktok_shop") {
    return `https://www.tiktok.com/search?q=${q}`;
  }
  return `https://www.google.com/search?q=${q}`;
}

export type VideoFormat =
  | "fashion_try_on"
  | "product_review"
  | "outfit_transformation"
  | "product_showcase";

export type DeliveryMode =
  | "veo_talking_head"
  | "voiceover_broll"
  | "visual_music_only";

export type AsmrPreset =
  | "none"
  | "fabric_room"
  | "unboxing_paper"
  | "zipper_hardware"
  | "cafe_lifestyle"
  | "footwear_floor";

export type SceneSpeakingMode = "veo_lip_sync" | "silent_broll";

export type SceneTransitionHint =
  | "hard_cut"
  | "match_cut"
  | "beat_drop"
  | "dissolve"
  | "one_take";

export interface DeliveryModeMeta {
  id: DeliveryMode;
  label: string;
  shortLabel: string;
  description: string;
}

export const DELIVERY_MODES: DeliveryModeMeta[] = [
  {
    id: "veo_talking_head",
    label: "Talking-Head (Veo 3 nói khớp miệng)",
    shortLabel: "Veo 3 Nói khớp miệng",
    description:
      "Cảnh trung-cận (chest-up) Xu nói tiếng Việt Hà Nội trực tiếp trên Veo 3, xen kẽ cảnh toàn thân/cận vải im môi. Tự nhiên hơn Edge TTS.",
  },
  {
    id: "voiceover_broll",
    label: "Voiceover Nền + B-roll (Edge TTS)",
    shortLabel: "Voiceover nền",
    description:
      "KOC diễn B-roll im môi (mỉm cười tự nhiên), ghép giọng đọc Edge TTS hoặc file thu âm ngoài ở Auto-Edit.",
  },
  {
    id: "visual_music_only",
    label: "Visual + Nhạc + Text Hook (0% Thoại)",
    shortLabel: "Visual + Nhạc nền",
    description:
      "Giống 30/34 video refs viral: 0% lời thoại, tập trung 100% thần thái, nhịp cắt beat-sync, nhạc nền và Text Hook 2 vai gọn sạch.",
  },
];

export interface AsmrPresetMeta {
  id: AsmrPreset;
  label: string;
  description: string;
}

export const ASMR_PRESETS: AsmrPresetMeta[] = [
  {
    id: "none",
    label: "Tắt ASMR",
    description: "Chỉ giọng nói / phòng yên tĩnh cơ bản",
  },
  {
    id: "fabric_room",
    label: "Vải & Phòng mộc",
    description: "Tiếng vải voan/lụa/cotton sột soạt nhẹ + room tone căn hộ (ref-37)",
  },
  {
    id: "unboxing_paper",
    label: "Unboxing Giấy/Hộp",
    description: "Tiếng mở nắp hộp, rút giấy nến, chạm tag giấy (ref-07)",
  },
  {
    id: "zipper_hardware",
    label: "Khóa kéo & Cúc",
    description: "Tiếng tách khóa túi xách, kéo khóa ẩn, chạm cúc/móc gỗ (ref-18)",
  },
  {
    id: "cafe_lifestyle",
    label: "Quán Cafe & Đá",
    description: "Tiếng đá lách tách trong ly + không khí cafe ấm dịu (ref-24)",
  },
  {
    id: "footwear_floor",
    label: "Bước Giày Sàn Gỗ",
    description: "Tiếng gót/đế giày chạm sàn gỗ óc chó rõ gọn (ref-06, 08, 37)",
  },
];

export interface RecommendedConcept {
  title: string;
  format: VideoFormat;
  scenario: VideoScenario;
  creativeStyle: CreativeStyleId;
  matchScore: number; // 70-99 relative semantic fit score
  reason: string; // Concrete Vietnamese explanation
}

export interface VideoFormatMeta {
  id: VideoFormat;
  label: string;
  durationRange: string;
  description: string;
  defaultSceneCount: number;
}

export const VIDEO_FORMATS: VideoFormatMeta[] = [
  {
    id: "fashion_try_on",
    label: "Fashion Try-on",
    durationRange: "15–30 giây",
    description:
      "KOC cố định mặc sản phẩm, quay toàn thân, cận cảnh họa tiết, xoay người thể hiện form dáng.",
    defaultSceneCount: 3,
  },
  {
    id: "product_review",
    label: "Product Review",
    durationRange: "20–40 giây",
    description:
      "Review thiết kế, chất liệu xác thực từ ảnh, ưu nhược điểm và đối tượng mặc đẹp nhất.",
    defaultSceneCount: 3,
  },
  {
    id: "outfit_transformation",
    label: "Outfit Transformation",
    durationRange: "10–20 giây",
    description:
      "Trước và sau khi phối đồ, thay đổi phong cách rõ rệt với chuyển cảnh bắt mắt.",
    defaultSceneCount: 2,
  },
  {
    id: "product_showcase",
    label: "Product Showcase",
    durationRange: "10–20 giây",
    description:
      "Tập trung tuyệt đối vào sản phẩm, cận cảnh đường nét nổi bật, thẩm mỹ cao và mượt mà.",
    defaultSceneCount: 3,
  },
];

export type LookbookTemplateId =
  | "paper_doll_match_cut"
  | "doorway_walk_editorial"
  | "indoor_haul_detail";

export type LookbookHookTheme =
  | "color_pairing"
  | "tryon_haul_rating"
  | "occasion_styling"
  | "clean_no_text";

export type LookbookIntroStyle = "arm_bundle" | "rack_touch";

export type LookbookBackgroundType = "indoor_home" | "outdoor_custom";

export type LookbookOutdoorCameraMode =
  | "locked_match_cut"
  | "dynamic_travel_angle";

export type LookbookOutputMode = "video" | "photo_carousel";

export type PhotoLookbookVibe = "natural_pretty" | "cool_editorial";

export type ActingMode = "template_clone" | "expressive_anti_ai";

export type MotionMode = "pose_default" | "tiktok_dance";

export type TikTokTrendPresetId =
  | "beat_point_cheek_tap"
  | "skirt_sway_joyful_bounce"
  | "one_hand_bag_groove"
  | "closeup_hand_heart_dance";

export type TrendSelectionMode = "auto_by_accessories" | TikTokTrendPresetId;

export type VeoPromptSource = "draft" | "vision_from_image" | "user_edited";

export type SceneRole = "intro_bundle" | "look_tryon";

export type SceneFramingEnum =
  | "full_body_centered"
  | "full_body_hallway"
  | "full_body_to_closeup"
  | "medium_upper_body"
  | "medium_closeup_intro"
  | "closeup_detail";

export type SceneCameraAxisEnum =
  | "static_tripod_locked"
  | "static_tripod_step_in"
  | "gentle_handheld";

export interface SceneActionBeat {
  startSec: number;
  endSec: number;
  beatType: string;
  description?: string;
}

export interface LookbookCampaignConfig {
  isLookbook: true;
  /** Output format: standard video lookbook (default) vs TikTok Photo Carousel still-image lookbook */
  outputMode?: LookbookOutputMode;
  /** Still-photo pose & expression vibe (used only when outputMode === "photo_carousel") */
  photoVibe?: PhotoLookbookVibe;
  templateId: LookbookTemplateId;
  blueprintVersion: string;
  hookTheme: LookbookHookTheme;
  /** Optional user-provided main concept/theme steering both AI suggestion and full storyboard */
  mainIdea?: string | null;
  customHookHint?: string | null;
  /** Background source mode: fixed KOC home room vs outdoor/custom environment */
  backgroundType?: LookbookBackgroundType;
  /** Outdoor camera strategy: locked 100% for match-cut vs dynamic Travel Vlog angles */
  outdoorCameraMode?: LookbookOutdoorCameraMode;
  includeIntroBundle: boolean;
  introStyle: LookbookIntroStyle;
  actingMode: ActingMode;
  /** Campaign-level Motion Mode: natural pose/acting vs TikTok trend dance */
  motionMode?: MotionMode;
  /** When motionMode === "tiktok_dance": auto-filter per look by bag/skirt or lock 1 preset for Match-Cut sync */
  trendSelectionMode?: TrendSelectionMode;
  nailPresetId?: string | null;
  wardrobeItemIds: number[];
}

export type DecorSubNiche =
  | "flower_vase"
  | "tet_table_tray"
  | "tet_tower_diy"
  | "wall_room_makeover"
  | "kitchen_desk_cafe";

export type DecorFlowerStyleMode =
  | "auto_from_vase"
  | "transfer_from_ref"
  | "tet_altar_pair";

export type DecorRoomStyleId =
  | "neoclassic_sage"
  | "modern_cream_marble"
  | "indochine_walnut"
  | "sunlit_sheer_curtain"
  | "tet_truong_ky_kham_trai"
  | "tet_living_warm"
  | "tet_indochine_sunlit"
  | "tet_altar_vn"
  | "home_cafe_wood"
  | "custom_room";

export type DecorActorMode =
  | "faceless_hands"
  | "couple_back_view"
  | "single_back_view";

export type DecorVideoEngine =
  | "gemini_10s"
  | "veo_1x8s"
  | "veo_2x8s"
  | "veo_4_storyboard"
  | "grok_15s";

export interface DecorQaReport {
  overallScore: number; // 0-100
  passed: boolean;
  productLockScore: number; // 0-100
  tripodLockScore: number; // 0-100
  realismMouthScore: number; // 0-100
  textSafetyScore: number; // 0-100
  issues: string[];
  verdict: string;
  fixPrompt?: string | null;
  checkedAt: string;
}

export interface DecorKeyframeSlot {
  /** 1-indexed timeline order: Gemini 10s = [1..2], Veo 2x8s = [1..3], Veo 4-scene Storyboard = [1..5] */
  slotNumber: 1 | 2 | 3 | 4 | 5;
  role: "before" | "mid" | "mid2" | "mid3" | "after";
  labelVi: string;
  /** Prompt to generate or reverse-edit this slot in Gemini / Whisk / Flow */
  promptVi: string;
  promptEn: string;
  imageUrl?: string | null;
}

export interface DecorCampaignConfig {
  isDecor: true;
  subNiche: DecorSubNiche;
  /** Flower arrangement image-creation mode (only used when subNiche === "flower_vase") */
  flowerStyleMode?: DecorFlowerStyleMode;
  /** Optional 2nd reference photo showing desired flower arrangement shape (for transfer_from_ref) */
  flowerRefImageUrl?: string | null;
  roomStyleId: DecorRoomStyleId;
  customRoomImageUrl?: string | null;
  actorMode: DecorActorMode;
  videoEngine: DecorVideoEngine;
  /** Optional user note describing desired flowers/decor items (e.g. "Cành đào đông đỏ 60cm + lá bạch đàn") */
  decorThemeNote?: string | null;
  /** 2 slots for grok_15s or 3 slots for veo_2x8s; auto-mapped to SC-01/SC-02 in sceneAssets */
  keyframeSlots?: DecorKeyframeSlot[];
  /** Latest Decor Vision QA report */
  decorQaReport?: DecorQaReport | null;
}

export interface ProductAnalysis {
  summary: string;
  garmentType: string;
  colorPalette: string[];
  availableColors?: string[]; // Exact marketplace color variants (TikTok-style picker)
  exactDimensions?: string; // Strictly from marketplace spec/size chart; never fabricated
  materialEstimate: string;
  silhouetteAndFit: string;
  patternAndDesignLock: string[]; // Crucial immutable details (patterns, seams, buttons, neckline, logos, soles)
  priceSegment: string;
  targetAudience: string;
  usp: string[];
  painPointsSolved: string[];
  recommendedAesthetics: string[]; // Korean, Minimalist, Vintage, Y2K, Streetwear...
  recommendedConcepts?: RecommendedConcept[]; // Top 3 AI-recommended Format x Scenario x CreativeStyle combos
  recommendedStyling?: Array<{
    slot: StylingSlot;
    name: string;
    englishVisualLock: string;
    searchKeyword: string;
  }>;
  reviewAngles: string[];
  englishProductLockPrompt: string; // Concise English visual spec used to lock garment fidelity
  /** Dedicated Lookbook campaign metadata (absent on standard single-product Review campaigns) */
  lookbookConfig?: LookbookCampaignConfig | null;
  /** Dedicated Faceless Decor & Flower Arrangement campaign metadata */
  decorConfig?: DecorCampaignConfig | null;
}

export type VeoInputMode = "first_frame" | "ingredients";

export type MotionPlanStartEvidence =
  | "planned"
  | "image_qa"
  | "user_confirmed"
  | "unknown";

export interface MotionPlanPhase {
  startSec: number;
  endSec: number;
  action: string;
}

export interface MotionPlanV4 {
  version: 4;
  intent: string;
  primaryAction: string;
  startingPose: string;
  startEvidence: MotionPlanStartEvidence;
  gazeTarget?: string;
  expressionTrigger?: string;
  expressionRelease?: string;
  weightTransfer?: string;
  secondaryMotion?: string[];
  settleState: string;
  cameraBehavior?: string;
  phases: MotionPlanPhase[];
}

export interface RealismFinding {
  code: string;
  severity: "error" | "warning" | "info";
  evidence: string;
  suggestionVi: string;
  source: "plan" | "image" | "prompt" | "clip" | "edit";
  startSec?: number;
  endSec?: number;
  confidence?: "low" | "medium" | "high";
}

export interface SceneActingPlan {
  expressionId?: string;
  peakExpressionId?: string;
  movementId?: string;
  secondaryMovementId?: string | null;
  emotionalIntent?: string;
  initialExpression?: string;
  trigger?: string;
  reaction?: string;
  peakExpression?: string;
  release?: string;
  gazeTarget?: string;
  gazeProgression?: string;
  primaryAction?: string;
  supportingAction?: string;
  handOccupancy?: string;
  bodyWeightShift?: string;
  physicalContinuity?: string;
  startFrameState?: string;
  endingState?: string;
}

export interface VideoBriefScene {
  sceneNumber: number;
  title: string;
  durationSec: number;
  purpose?: string; // e.g., "Hook", "Khoe form dáng", "Cận họa tiết & chất vải", "CTA"
  shotType: string; // e.g., "Full-body front", "Medium close-up (chest-up)", "Close-up fabric & pattern"
  cameraMovement: string; // e.g., "Slow push-in", "Gentle handheld pan", "Static locked tripod"
  actionDescription: string; // Vietnamese action script
  expressionAndGaze?: string; // Facial expression & eye-gaze transitions
  microActions?: string[]; // 1-3 authentic human micro-actions
  speakingMode?: SceneSpeakingMode; // "veo_lip_sync" (chest-up speaking) | "silent_broll" (closed-lip B-roll)
  asmrPreset?: AsmrPreset; // Optional scene-level ASMR foley preset
  voice?: string; // Vietnamese line for this specific scene (18-24 words for veo_lip_sync, "" for silent/visual-only)
  productFocus?: string[]; // Key product attributes highlighted in this scene
  onScreenText: string; // Optional short text overlay suggestion
  /** Per-scene look overrides (inherit campaign default when omitted) */
  hairPresetId?: string | null;
  makeupPresetId?: string | null;
  nailPresetId?: string | null;
  /** Structured Lookbook storyboard fields for >98/100 Blueprint Fidelity evaluation */
  assignedWardrobeItemId?: number | null;
  sceneRole?: SceneRole;
  framingEnum?: SceneFramingEnum;
  cameraAxisEnum?: SceneCameraAxisEnum;
  actionBeats?: SceneActionBeat[];
  /** Acting mode override */
  actingMode?: ActingMode;
  /** Motion mode & trend routine assignment (persisted per scene so re-rolls keep the same routine) */
  motionMode?: MotionMode;
  trendSelectionMode?: TrendSelectionMode;
  trendPresetId?: TikTokTrendPresetId | null;
  /** Tracks whether veoVideoPrompt is still a draft, compiled from real Step 3 image via Vision, or manually edited */
  veoPromptSource?: VeoPromptSource;
  /** Deterministic fingerprint of Step 3 image + motion/preset/voice/BPM inputs used when Vision compiled veoVideoPrompt */
  veoPromptInputFingerprint?: string | null;
  /** Deterministic fingerprint of Step 2 config (motionMode/trendPresetId/framing/makeup/hair/nail/background) used when Agent 03b compiled imagePrompt */
  imagePromptConfigFingerprint?: string | null;
  transitionHint?: SceneTransitionHint; // Recommended edit transition for Auto-Edit Studio
  recommendedClipSec?: 4 | 6 | 8; // Recommended Veo 3 clip duration (4s, 6s, or 8s)
  beatSyncCue?: string; // Concise Vietnamese beat choreography cue for UI
  /** Human Realism V4 structured motion plan (optional for legacy campaigns) */
  motionPlan?: MotionPlanV4 | null;
  /** Checkpoint flag for Lookbook 2-stage storyboard: false after 3A, true after 3B Motion finishes (undefined on legacy briefs) */
  motionEnriched?: boolean;
  /** Creative Director V3 structured acting & choreography plan (optional for legacy campaigns) */
  actingPlan?: SceneActingPlan | null;
  /** Distinguish AI-generated vs manually edited scene text so system never silently overwrites manual copy */
  promptSource?: "ai" | "user_edited";
  /** Optional Pose Ref image + Camera Angle + 0-token Pose Preset overrides (Step 3 opt-in) */
  poseRefImageUrl?: string | null;
  poseRefId?: number | null;
  poseRefAssetType?: PoseAssetType | null;
  cameraAngle?: PoseCameraAngle | null;
  photoPosePresetId?: string | null;
  imagePrompt: string; // English prompt for generating this scene's angle image from Master Try-on
  veoVideoPrompt: string; // English prompt for Veo 3 Image-to-Video (locked KOC + garment fidelity)
}

export type PoseCategory =
  | "standing"
  | "walking"
  | "sitting"
  | "leaning_twist"
  | "upper_body";

export type PoseCameraAngle =
  | "default"
  | "front"
  | "three_quarter"
  | "low_angle"
  | "high_angle"
  | "side";

export type PoseAssetType = "mannequin" | "depth" | "photo";

export type PoseOutfitTag =
  | "skirt_dress"
  | "pants_shorts"
  | "bag"
  | "outdoor"
  | "casual"
  | "office";

export interface ScenePoseControl {
  poseRefImageUrl?: string | null;
  poseRefId?: number | null;
  poseRefAssetType?: PoseAssetType | null;
  cameraAngle?: PoseCameraAngle | null;
  photoPosePresetId?: string | null;
}

export interface QaCriterionDetail {
  score: number;
  reason: string; // Lý do tiếng Việt nếu < 100%, "" nếu 100%
  fixPrompt: string; // Đoạn English prompt sửa lỗi nếu < 100%, "" nếu 100%
}

export interface TryOnQaCriteriaDetails {
  kocIdentity?: QaCriterionDetail;
  patternAndPrint?: QaCriterionDetail;
  silhouetteAndCut?: QaCriterionDetail;
  colorAccuracy?: QaCriterionDetail;
  stylingAndAccessories?: QaCriterionDetail;
}

export type ImageReadinessStatus =
  | "pass"
  | "suspect"
  | "fail"
  | "occluded"
  | "not_applicable";

export interface ImageMotionReadinessCheck {
  status: ImageReadinessStatus;
  evidence: string;
}

export interface ImageMotionReadinessReport {
  readyForVideo: boolean;
  summaryVi: string;
  observedPose: string;
  observedGaze?: string | null;
  observedHands?: string | null;
  observedFeet?: string | null;
  checks: {
    skinToneAndTexture?: ImageMotionReadinessCheck;
    lightingAndBackground?: ImageMotionReadinessCheck;
    footGroundContact?: ImageMotionReadinessCheck;
    posePlausibility?: ImageMotionReadinessCheck;
    expressionNaturalness?: ImageMotionReadinessCheck;
    handObjectInteraction?: ImageMotionReadinessCheck;
    openingMotionFit?: ImageMotionReadinessCheck;
    /** Dance Mode QA: verifies both hands are empty & no bags/handheld props remain */
    handsFreeForDance?: ImageMotionReadinessCheck;
  };
  suggestedMotionAdjustmentVi?: string | null;
}

export interface BodyProportionQaReport {
  /** 0–100 score strictly for measurable visible body proportion match against Xu's original Full-Body photo */
  score: number;
  /** Target strictly > 95% on measurable body ratios (95% is NOT passing; >= 96% passes) */
  passed: boolean;
  /** How comparison was performed (e.g. height-normalized full-body vs visible segments only for seated/cropped poses) */
  measurementMethodVi: string;
  /** Clearly separates verified measurements vs Vision estimates */
  verifiedMeasurementsVi?: string | null;
  visionEstimateNoteVi?: string | null;
  /** Explicit note when key landmarks are occluded or pose/angle is non-comparable */
  unevaluatedReasonVi?: string | null;
  /** Landmarks clearly visible and measured in this frame (e.g. head-to-body, shoulder-to-head, waist, thighs, calves, knees, ankles) */
  visibleLandmarks: string[];
  /** Landmarks occluded by pose, clothing, or framing (NOT guessed or penalized) */
  occludedLandmarks: string[];
  /** Specific proportion deviations detected (empty when passed cleanly) */
  issues: string[];
  /** Concise English correction directive for regeneration */
  fixPrompt: string;
}

export interface TryOnQaReport {
  overallScore: number; // 0-100
  passed: boolean;
  kocIdentityMatch: number; // 0-100 (face identity only — reported separately from bodyProportionQa)
  patternAndPrintMatch: number; // 0-100
  silhouetteAndCutMatch: number; // 0-100
  colorAccuracy: number; // 0-100
  stylingAndAccessoriesMatch?: number; // 0-100
  /** Dedicated Body Proportion QA vs Xu's original Full-Body reference photo (target > 95% on measurable ratios) */
  bodyProportionQa?: BodyProportionQaReport | null;
  criteriaDetails?: TryOnQaCriteriaDetails;
  issues: string[];
  verdict: string;
  fullFixedPrompt?: string | null;
  /** P1.2: Optional Human Realism & Motion Readiness evaluation (merged into existing Vision QA call) */
  motionReadiness?: ImageMotionReadinessReport | null;
  /** R01: Media URL that was actually evaluated so stale QA never attaches to a replaced image */
  evaluatedImageUrl?: string | null;
  /** R01: Marked true in response if image changed mid-Vision */
  stale?: boolean;
  staleReasonVi?: string | null;
}

export type SceneVideoStatus =
  | "idle"
  | "generating_image"
  | "image_ready"
  | "rendering_video"
  | "done"
  | "failed";

export type MotionQaStatus = "complete" | "partial" | "unavailable" | "stale";

export type MotionQaAttribution =
  | "source_image"
  | "motion_model"
  | "lip_sync"
  | "uncertain";

export interface SceneMotionQaReport {
  rubricVersion: string; // e.g. "motion-qa-v4.1"
  clipVersion: string; // deterministic fingerprint of videoUrl
  promptFingerprint?: string | null;
  /** R05: Fingerprint of Step 03 image QA / motionReadiness at evaluation time */
  imageQaFingerprint?: string | null;
  status: MotionQaStatus;
  /** Actual measured clip duration from media metadata (null when unmeasured) */
  measuredDurationSec: number | null;
  /** R05: Fallback planned duration used for timestamp clamping when measuredDurationSec is null */
  estimatedDurationSec?: number | null;
  /** R05: True when clip duration was not measured and finding timestamps are estimated */
  timestampEstimated?: boolean;
  summaryVi: string;
  attribution: MotionQaAttribution;
  attributionNoteVi: string;
  findings: RealismFinding[];
  /** Suggested prompt fix (already sanitized & checked by P1 local critic) */
  suggestedFixPrompt?: string | null;
  suggestedFixCriticScore?: number | null;
  /** R05: True when clip observations are still valid, but suggestions depend on an older prompt or image QA */
  suggestionsStale?: boolean;
  /** R05: True when served from clip-observation cache (0 Vision calls) */
  fromCache?: boolean;
  /** R05: Context note for cache-refreshed suggestions returned in `results` */
  suggestionNoteVi?: string | null;
  /** R01: True in API response when the source clip changed mid-Vision */
  stale?: boolean;
  staleReasonVi?: string | null;
  /** Stored passively for future P2.2 Auto-Director reuse; NOT applied to trim in P2.1 */
  recommendedWindow?: { startSec: number; endSec: number } | null;
  /** R05: Timestamp of the most recent response (including cache refresh) for out-of-order UI reconciliation */
  respondedAt?: string | null;
  checkedAt: string;
  errorMessage?: string | null;
}

export interface SceneAsset {
  sceneNumber: number;
  angleImageUrl?: string | null;
  /** Optional End Frame URL for Start->End video generation (used by Decor & Cắm Hoa Studio) */
  endImageUrl?: string | null;
  veoOperationName?: string | null;
  status: SceneVideoStatus;
  videoUrl?: string | null;
  mode?: "api" | "manual_pro" | null;
  errorMessage?: string | null;
  /** Per-Look / Per-Scene AI Vision QA report (persisted in video_assets.sceneAssets JSONB) */
  qaReport?: TryOnQaReport | null;
  /** P2.1: On-demand source clip Video Motion QA report (invalidated when clip changes) */
  motionQa?: SceneMotionQaReport | null;
}

export interface SocialPostData {
  tiktokHook: string;
  tiktokCaption: string;
  tiktokHashtags: string[];
  tiktokCta: string;
  facebookPost: string;
  facebookFirstComment: string;
}

export interface AudioBeatMap {
  bpm: number;
  durationSec: number;
  energyCurve: "slow_build_then_drop" | "steady_upbeat" | "calm_chill";
  introEndSec: number;
  beatDropSec: number;
  recommendedCutsSec: number[];
  waveformPeaks?: number[]; // 48-60 normalized bars (0..1) for mini waveform UI
  trackTitle?: string | null;
  /** CUT11: Full 20ms onset/flux beat grid timestamps (seconds). Optional for 100% backward compat. */
  beatGridSec?: number[];
  /** CUT11: Estimated downbeat (bar start) timestamps (seconds). */
  downbeatSec?: number[];
  /** Semantic audio profile extracted once on upload for Agent 06 smart matching */
  genre?: string;
  vibe?: string;
  recommendedPlaybooks?: string[];
  aiSummaryVi?: string;
}

export type AutoEditTextPreset =
  | "tiktok_pill"
  | "viral_yellow"
  | "minimal_editorial"
  | "glass_blur"
  | "fashion_serif"
  | "pastel_sticker"
  | "bold_pop";
export type AutoEditTextPosition = "top" | "center" | "bottom";
export type AutoEditTransitionMode =
  | "cut"
  | "dissolve"
  | "flash_white"
  | "warm_flash"
  | "slide_left"
  | "zoom_in"
  // TR01: Vertical slide
  | "slide_up"
  | "slide_down"
  // TR02: Horizontal & vertical wipe
  | "wipe_left"
  | "wipe_right"
  | "wipe_up"
  | "wipe_down"
  // TR03: Diagonal wipe (4 corners)
  | "diag_tl"
  | "diag_tr"
  | "diag_bl"
  | "diag_br"
  // TR04: Circle open/close
  | "circle_open"
  | "circle_close"
  // TR05: Pixelize
  | "pixelize"
  // TR06: Horizontal blur transition
  | "hblur"
  // TR07: Whitelisted custom xfade expressions (never free-form user strings)
  | "custom_iris"
  | "custom_curtain"
  | "custom_diag_soft";
export type AutoEditSpeedProfile =
  | "normal"
  | "slow_mo"
  | "fast"
  | "ramp_editorial";

export type AutoEditTextTimingMode = "hook_3_5s" | "full_scene" | "hidden";
export type AutoEditSfxMode = "none" | "shutter" | "whoosh" | "ting" | "pop";
export type AutoEditColorPreset =
  | "raw"
  | "clean_seoul"
  | "warm_cafe"
  | "crisp_fabric"
  // P1.5 COL18-COL21
  | "moody_street"
  | "vintage_film"
  | "soft_pastel"
  | "luxury_fashion";

export interface AutoEditSavedSceneConfig {
  sceneNumber: number;
  overlayText: string;
  trimStartSec: string;
  trimDurationSec: string;
  speed: number;
  speedProfile: AutoEditSpeedProfile;
  /** P2.2: True when user manually adjusted trimStartSec/trimDurationSec so Auto-Director protects it */
  manualTrim?: boolean;
  /** P2.3: Explicit user/preset flag marking intentional replay/repeat of a clip (never auto-inferred) */
  intentionalRepeat?: boolean;
}

export type CameraAnchorPreset = "face_upper" | "center" | "product_lower";

export interface CameraPunchInConfig {
  enabled: boolean;
  /** Seconds from start of scene output where punch-in begins (default 1.2s) */
  startSec: number;
  /** Transition duration in seconds (default 0.4s, clamped 0.15..1.5s) */
  durationSec: number;
  /** Target zoom scale (default 1.15, clamped 1.05..1.35; <= 1.20 on veo_lip_sync) */
  scale: number;
  anchor?: CameraAnchorPreset;
}

export interface CameraSmoothZoomConfig {
  enabled: boolean;
  direction: "in" | "out";
  /** Peak zoom scale (default 1.12, clamped 1.04..1.30; <= 1.20 on veo_lip_sync) */
  scale: number;
  anchor?: CameraAnchorPreset;
}

export type CameraPanDirection =
  | "left_to_right"
  | "right_to_left"
  | "top_to_bottom"
  | "bottom_to_top";

export type CameraTiltDirection = "top_to_bottom" | "bottom_to_top";

export interface CameraPanConfig {
  enabled: boolean;
  direction: CameraPanDirection;
  /** Static oversample scale creating safe pan margin (default 1.14, clamped 1.06..1.25; <= 1.15 on veo_lip_sync) */
  oversampleScale: number;
}

export interface CameraTiltConfig {
  enabled: boolean;
  direction: CameraTiltDirection;
  /** Static oversample scale creating safe 2D vertical tilt margin (default 1.16, clamped 1.08..1.28; <= 1.15 on veo_lip_sync) */
  oversampleScale: number;
}

export type CameraKenBurnsPreset =
  | "zoom_in_center"
  | "zoom_out_center"
  | "pan_left_to_right"
  | "pan_right_to_left"
  | "tilt_top_to_bottom";

export interface CameraKenBurnsConfig {
  enabled: boolean;
  /** Source static image URL (persistent project/remote URL; session-only blob: URLs are never persisted to DB) */
  imageUrl: string;
  imageLabel?: string;
  /** True when user picked a local file (session-only, never auto-uploaded to R2; requires re-pick after reload) */
  localSessionOnly?: boolean;
  preset: CameraKenBurnsPreset;
  /** Output clip duration in seconds (default 4.0s, clamped 1.5..12.0s) */
  durationSec: number;
  /** Subtle zoom/oversample intensity (default 1.12, clamped 1.05..1.25) */
  scale: number;
}

export interface AvailableStaticImageOption {
  label: string;
  url: string;
}

export type CameraRotateDeg = 0 | 90 | 180 | 270;

export interface CameraTransformConfig {
  /** CAM07: Clockwise rotation in degrees (0 = off, 90, 180, 270). Applied BEFORE flip and BEFORE 9:16 scale/crop. */
  rotateDeg?: CameraRotateDeg;
  /** CAM08: Horizontal flip (mirrors text/logos on product). Applied AFTER rotate. */
  flipHorizontal?: boolean;
  /** CAM09: Vertical flip. Applied AFTER rotate & hflip. */
  flipVertical?: boolean;
}

export type CameraKeyframeEasing = "linear" | "ease_in_out" | "ease_out";

export interface CameraKeyframePoint {
  /** Output-time timestamp in seconds within the scene (post-trim, post-speed). Clamped to [0, outDur]. */
  timeSec: number;
  /** Zoom scale at this keyframe (1.00 = full 9:16 frame, clamped 1.00..1.60; <= 1.25 on veo_lip_sync). */
  zoom: number;
  /** Normalized horizontal focal anchor in [0, 1] (0 = left edge, 0.5 = center, 1 = right edge). */
  x: number;
  /** Normalized vertical focal anchor in [0, 1] (0 = top edge, 0.5 = center, 1 = bottom edge; face-safe clamped on veo_lip_sync). */
  y: number;
  /** CAM12 Part 2: Optional keyframe rotation angle in degrees (default 0, clamped -45..+45; locked 0° on veo_lip_sync). */
  rotationDeg?: number;
  /** CAM12 Part 2: Optional keyframe opacity in [0, 1] (default 1.0 = opaque; 0 = solid black #000000; clamped [0.5..1.0] on veo_lip_sync). */
  opacity?: number;
  /** Interpolation curve from this keyframe to the next keyframe (default "ease_in_out"). */
  easing?: CameraKeyframeEasing;
}

export interface CameraKeyframeConfig {
  /** CAM12 (Position X/Y + Zoom + Rotation + Opacity on scene video layer, before overlays). */
  enabled: boolean;
  /** Independent toggle for Position X/Y + Zoom channel (default true for backward compatibility with saved X/Y+Zoom configs). */
  enablePositionZoom?: boolean;
  /** Independent toggle for Rotation channel (default false unless omitted and points contain non-zero rotationDeg). */
  enableRotation?: boolean;
  /** Independent toggle for Opacity channel (default false unless omitted and points contain opacity < 1). */
  enableOpacity?: boolean;
  /** Keyframe points (2..8 active points; 0..1 points compiles as no-op). */
  points: CameraKeyframePoint[];
}

export interface TimeFreezeFrameConfig {
  /** TIME01: Freeze 1 frame at `atSec` (post-trim, post-speed scene output time) for `holdSec` (0.3..3.0s). */
  enabled: boolean;
  atSec: number;
  holdSec: number;
}

export interface AudioSilenceInterval {
  /** Start timestamp in seconds (source clip time when cached on scene config; remapped after trim before TIME01). */
  startSec: number;
  endSec: number;
}

export type TimeLapseFactor = 2 | 3 | 4 | 6 | 8;

export interface TimeLapseConfig {
  /** TIME05: High-speed time-lapse (2x / 3x / 4x / 6x / 8x). Blocked on Veo lip-sync scenes; mutes native audio by default. */
  enabled: boolean;
  factor: TimeLapseFactor;
  /** Mutes native clip audio during time-lapse (default true). */
  muteAudio?: boolean;
}

export interface SpeedCurveSegment {
  /** Normalized source end position in (0, 1] (strictly increasing; final segment ends at 1.0). Adapts automatically to trim. */
  endRatio: number;
  /** Segment playback speed (clamped 0.5..4.0x). */
  speed: number;
}

export interface TimeSpeedCurveConfig {
  /** TIME06: Custom multi-segment speed curve (2..5 segments). Blocked on Veo lip-sync scenes. */
  enabled: boolean;
  /** Optional preset identifier (e.g., "editorial_3", "hero_slow", "fast_in_out", "pulse_5", "custom"). */
  preset?: string;
  /** 2..5 contiguous segments covering source [0..1]. */
  segments: SpeedCurveSegment[];
  /** Mutes native clip audio during custom speed curve (default true). */
  muteAudio?: boolean;
}

export interface TimeReverseConfig {
  /** TIME02: Reverse source segment (desktop-only after B05; blocked on Veo lip-sync & mobile/lite). */
  enabled: boolean;
  startSec?: number;
  durationSec?: number;
  muteAudio?: boolean;
}

export interface TimeBoomerangConfig {
  /** TIME03: Forward + reverse seamless boomerang (desktop-only after B05; cap on source duration, output ~2x - 1 frame). */
  enabled: boolean;
  startSec?: number;
  durationSec?: number;
  muteAudio?: boolean;
}

export interface AudioSilenceRemovalConfig {
  /** AUD13: Remove verified silence intervals (AUD12) synchronously on video + audio. Default false. */
  enabled: boolean;
  /** Minimum silence gap to remove in seconds (default 0.6s, clamped 0.4..2.0s). */
  minSilenceSec?: number;
  /** Breath buffer kept around speech in seconds (default 0.12s, clamped 0.08..0.30s). */
  breathBufferSec?: number;
  /** Protected tail window at end of clip in seconds (default 0.80s, clamped 0.50..1.50s). */
  preserveTailSec?: number;
}

export interface SmartJumpCutConfig {
  /** CUT01: Smart Jump Cut — removes silence gaps + applies alternating subtle punch-in at jump cuts. Default false. */
  enabled: boolean;
  /** Minimum silence gap to jump-cut in seconds (default 0.6s). */
  minSilenceSec?: number;
  /** Alternating subtle punch-in scale on odd segments (default 1.06, clamped 1.03..1.12). */
  punchInScale?: number;
  /** Breath buffer kept around speech (default 0.12s). */
  breathBufferSec?: number;
  /** Protected tail window at end of clip (default 0.80s). */
  preserveTailSec?: number;
}

export interface MatchCutMetadataConfig {
  /** CUT02: Match Cut metadata for aligning motion/outfit cut points. Default false. */
  enabled: boolean;
  /** Anchor cut timestamp in seconds inside scene. */
  anchorSec?: number;
  /** Descriptive match-cut cue label (e.g., from brief beatSyncCue or user note). */
  cueLabel?: string;
  /** Paired target sceneNumber for the match cut. */
  targetSceneNumber?: number;
}

export type MaskShapeKind =
  | "circle"
  | "rounded_rect"
  | "pill"
  | "arch"
  | "heart"
  | "diagonal";

export type CompositingBlendMode =
  | "screen"
  | "overlay"
  | "softlight"
  | "multiply";

export interface NormalizedLayerBounds {
  /** Left offset in % of frame width (0..95) */
  xPct: number;
  /** Top offset in % of frame height (0..95) */
  yPct: number;
  /** Width in % of frame width (10..100) */
  widthPct: number;
  /** Height in % of frame height (10..100) */
  heightPct: number;
}

export interface CompositingLayerConfig {
  id: string;
  enabled: boolean;
  /** Layer type: MASK01-04 (pip), MASK06 (chroma_key), MASK08 (blend), MASK10 (double_exposure) */
  kind: "pip" | "chroma_key" | "blend" | "double_exposure";
  /** Ascending paint order (lower draws first). Max 5 total compositing layers per scene. */
  zIndex: number;
  /** Source media URL (image or video; blob: stripped on DB save). */
  sourceUrl: string;
  sourceLabel?: string;
  sourceMediaType?: "image" | "video";
  localSessionOnly?: boolean;
  startSec?: number;
  endSec?: number;
  /** Opacity 0.1..1.0 (default 1.0 for pip/chroma_key, 0.35 for blend/double_exposure). */
  opacity?: number;
  bounds?: NormalizedLayerBounds;
  /** MASK01-03: Shape mask for PiP */
  maskShape?: MaskShapeKind;
  /** MASK02: Corner radius % for rounded_rect (default 16) */
  cornerRadiusPct?: number;
  /** MASK04: Edge feather softness in px on Canvas mask (0..40, default 0) */
  featherPx?: number;
  /** MASK06: Chroma key hex color (default "#00ff00"), similarity (0.05..0.5), blend (0..0.3) */
  chromaColor?: string;
  chromaSimilarity?: number;
  chromaBlend?: number;
  /** MASK08 / MASK10: Blend mode */
  blendMode?: CompositingBlendMode;
}

export interface RegionalBlurConfig {
  /** MASK05: Blur a bounded rectangular region (privacy/background logo) without affecting rest of frame. */
  enabled: boolean;
  bounds: NormalizedLayerBounds;
  /** Gaussian blur sigma (2..30, default 12). */
  sigma?: number;
  startSec?: number;
  endSec?: number;
}

export interface SubjectMaskCompositingConfig {
  /** MASK11 (bg_blur), MASK12 (bg_replace), MASK13 (text_behind) using a pre-supplied mask PNG (auto segmentation is P3). */
  enabled: boolean;
  mode: "bg_blur" | "bg_replace" | "text_behind";
  /** Pre-supplied grayscale/alpha mask PNG URL, or "__procedural_koc__" for built-in test silhouette mask. */
  maskUrl: string;
  maskLabel?: string;
  localSessionOnly?: boolean;
  /** MASK11: Background blur sigma (default 14, clamped 4..30). */
  bgBlurSigma?: number;
  /** MASK12: Replacement background image/video URL (or "__solid_studio__" built-in clean studio gradient). */
  replacementBgUrl?: string;
  replacementBgLabel?: string;
  /** MASK13: Text placed behind subject foreground. */
  behindText?: string;
  behindTextColor?: string;
  behindTextYPct?: number;
}

export interface SceneCompositingV2Config {
  /** MASK05: Regional blur */
  regionalBlur?: RegionalBlurConfig;
  /** MASK11-13: Subject-mask compositing (pre-supplied mask) */
  subjectMask?: SubjectMaskCompositingConfig;
  /** MASK01-04, MASK06, MASK07, MASK08, MASK10: Multi-layer stack (max 5 total layers per scene) */
  layers?: CompositingLayerConfig[];
}

export interface CameraShakeConfig {
  /** CAM06: Subtle handheld camera shake via bounded oversample + sin/cos crop (no black edges). Default false. */
  enabled: boolean;
  /** Shake intensity 0.1..1.0 (default 0.35; capped <= 0.35 on veo_lip_sync). */
  intensity?: number;
  /** Shake frequency in Hz (1.5..6.0, default 3.0). */
  frequencyHz?: number;
}

export type CameraStabilizeStrength = "light" | "medium";

export interface CameraStabilizeConfig {
  /** CAM10: Basic 1-pass stabilization via FFmpeg `deshake` (libvidstab is absent in WASM core 0.12.6). Default false. */
  enabled: boolean;
  /** Preset strength ("light" rx/ry=8, "medium" rx/ry=16). Default "light". */
  strength?: CameraStabilizeStrength;
}

export interface CameraReframeConfig {
  /** CAM11: Manual anchor point reframe (e.g. 16:9 -> 9:16 without cropping KOC). Default false (centered 50/50). */
  enabled: boolean;
  /** Horizontal anchor in % (0=left, 50=center, 100=right). */
  anchorXPct: number;
  /** Vertical anchor in % (0=top, 50=center, 100=bottom). */
  anchorYPct: number;
}

export interface AutoEditV2SceneEffectConfig {
  sceneNumber: number;
  transform?: CameraTransformConfig;
  punchIn?: CameraPunchInConfig;
  smoothZoom?: CameraSmoothZoomConfig;
  pan?: CameraPanConfig;
  tilt?: CameraTiltDirection extends string ? CameraTiltConfig : never;
  kenBurns?: CameraKenBurnsConfig;
  keyframes?: CameraKeyframeConfig;
  /** CAM06: Handheld camera shake */
  shake?: CameraShakeConfig;
  /** CAM10: Basic 1-pass deshake stabilization */
  stabilize?: CameraStabilizeConfig;
  /** CAM11: Manual anchor point reframe */
  reframe?: CameraReframeConfig;
  reverse?: TimeReverseConfig;
  boomerang?: TimeBoomerangConfig;
  freezeFrame?: TimeFreezeFrameConfig;
  /** AUD12: Cached raw-source silence intervals detected for this scene (remapped after trim/speed before TIME01/AUD13). */
  verifiedSilenceIntervals?: AudioSilenceInterval[];
  /** AUD13: Conditional silence removal (video + audio synced). */
  silenceRemoval?: AudioSilenceRemovalConfig;
  /** CUT01: Smart Jump Cut (silence removal + alternating subtle punch-in). */
  smartJumpCut?: SmartJumpCutConfig;
  /** CUT02: Match Cut metadata cue & anchor. */
  matchCut?: MatchCutMetadataConfig;
  /** P2.1 (MASK01-08, MASK10-13): Per-scene masking & multi-layer compositing (max 5 layers/scene). */
  compositing?: SceneCompositingV2Config;
  timeLapse?: TimeLapseConfig;
  speedCurve?: TimeSpeedCurveConfig;
  jCutLeadSec?: number;
  lCutTailSec?: number;
}

export interface TextKeywordHighlightConfig {
  /** TXT02: Highlight matching Vietnamese keywords (or `*keyword*` inline syntax) on Hook & Auto-Caption. Default false. */
  enabled: boolean;
  /** Keywords to highlight (case-insensitive Unicode NFC match, supports repeated occurrences). */
  keywords: string[];
  /** Accent hex color (default "#fde047"; auto-contrasts on viral_yellow preset). */
  color?: string;
}

export interface TextFadeOutConfig {
  /** TXT09: Smooth alpha fade-out at end of text overlay display, bounded by actual overlay duration. Default false. */
  enabled: boolean;
  /** Fade-out duration in seconds (default 0.25s, clamped 0.15..1.0s & bounded by overlay duration). */
  durationSec?: number;
}

export type TextSafeAreaPreset = "tiktok_9_16";

export interface TextSafeAreaConfig {
  /** TXT16: Clamp text bounding box + auto-shrink inside TikTok 9:16 safe rect (avoids 8% top, 15% right, 20% bottom). Default false. */
  enabled: boolean;
  preset?: TextSafeAreaPreset;
  /** Editor-only visual safe-area guide toggle (never burned into exported MP4). */
  showGuideInEditor?: boolean;
}

export interface ProductCardRealData {
  name: string;
  priceSegment?: string | null;
  materialEstimate?: string | null;
  exactDimensions?: string | null;
  availableColors?: string[] | null;
}

export interface WordCaptionManualCue {
  text: string;
  startSec: number;
  endSec: number;
}

export interface TextWordCaptionConfig {
  /** TXT01 (word_by_word) & TXT03 (karaoke): Estimated timing from script + optional manual timing override. Default false. */
  enabled: boolean;
  mode: "word_by_word" | "karaoke";
  /** Group N words per step (default 2, clamped 1..4 to stay <= 8 PNGs/scene in MEMFS). */
  wordsPerStep?: number;
  /** Highlight accent color for karaoke active word (default "#fde047"). */
  highlightColor?: string;
  /** Scene-scoped manual cues (`{ [sceneNumber]: cues[] }`) so editing 1 scene never overwrites other scenes' captions. */
  manualCuesByScene?: Record<number, WordCaptionManualCue[]>;
  /** Legacy manual cues (auto-scoped to Scene 1 for backward compatibility with older saved configs). */
  manualCues?: WordCaptionManualCue[];
}

export type TextAnimationMode =
  | "none"
  | "typewriter"
  | "slide_in_out"
  | "pop_up"
  | "bounce"
  | "scale";

export interface TextAnimationConfig {
  /** TXT04 (typewriter), TXT05 (slide_in_out), TXT06 (pop_up), TXT07 (bounce), TXT08 (scale). Default false. */
  enabled: boolean;
  mode: TextAnimationMode;
  /** Slide direction for TXT05 (default "left"). */
  direction?: "left" | "right" | "top" | "bottom";
  /** Entrance/exit animation duration in seconds (default 0.3s, clamped 0.15..1.0s). */
  durationSec?: number;
  /** Scale start/end for TXT08 / TXT06 (default 0.85 -> 1.0). */
  scaleFrom?: number;
  scaleTo?: number;
}

export interface TextGradientConfig {
  /** TXT10: Linear gradient text fill on Canvas. Default false. */
  enabled: boolean;
  fromColor: string;
  toColor: string;
  /** Direction: "horizontal" | "vertical" | "diagonal" (default "horizontal"). */
  direction?: "horizontal" | "vertical" | "diagonal";
}

export interface TextStyleOverridesConfig {
  /** TXT11: Custom outline/shadow/font-scale overrides (preserves 7 presets when disabled). Default false. */
  enabled: boolean;
  strokeColor?: string;
  strokeWidth?: number; // 0..10 px
  shadowBlur?: number; // 0..24 px
  shadowColor?: string;
  fontScale?: number; // 0.75..1.35
}

export interface AnimatedCtaConfig {
  /** TXT13: Animated cart CTA pill in the final 2.5-3.0s of the video. Default false. */
  enabled: boolean;
  text?: string;
  /** Duration at end of video (default 3.0s, clamped 1.5..5.0s). */
  durationSec?: number;
  /** Vertical bounce amplitude in px (default 8, clamped 0..18). */
  bouncePx?: number;
}

export interface ProductInfoCardConfig {
  /** TXT14: Product information card strictly sourced from real DB `products` fields (hides empty fields). Default false. */
  enabled: boolean;
  showPrice?: boolean;
  showMaterial?: boolean;
  showDimensions?: boolean;
  showColors?: boolean;
  /** Display window on Scene 1 (default 0.4s..4.0s). */
  startSec?: number;
  durationSec?: number;
}

export type StickerPresetId =
  | "hot_fire"
  | "sparkle_new"
  | "perfect_100"
  | "shop_bag"
  | "five_star"
  | "heart_love";

export interface AnimatedStickerConfig {
  id: string;
  /** TXT12: Built-in Canvas-rendered animated sticker (<= 240px, 0 external license risk, max 3/scene). Default false. */
  enabled: boolean;
  presetId: StickerPresetId;
  /** Optional short label override (max 10 chars). */
  customLabel?: string;
  /** Target sceneNumber (or 0 = Scene 1). */
  sceneNumber?: number;
  /** Position inside safe area (% of W/H). */
  xPct: number;
  yPct: number;
  /** Size in px (80..220, default 140). */
  sizePx?: number;
  startSec?: number;
  endSec?: number;
  /** Motion style: "bounce" | "float" | "none" (default "bounce"). */
  motion?: "bounce" | "float" | "none";
}

export interface TextMarqueeConfig {
  /** TXT15: Horizontal scrolling marquee text strip (0 text clipping, safe-area aware). Default false. */
  enabled: boolean;
  text: string;
  /** Position preset: "top_safe" (~10%H) or "bottom_safe" (~70%H, above watermark). Default "top_safe". */
  position?: "top_safe" | "bottom_safe";
  /** Scroll direction ("rtl" = right-to-left standard ticker, "ltr" = left-to-right). Default "rtl". */
  direction?: "rtl" | "ltr";
  /** Scroll speed in px/sec (60..280, default 130). */
  speedPxPerSec?: number;
  /** Text & background pill colors. */
  textColor?: string;
  bgColor?: string;
  startSec?: number;
  endSec?: number;
}

export interface AutoEditV2TypographyConfig {
  keywordHighlight?: TextKeywordHighlightConfig;
  fadeOut?: TextFadeOutConfig;
  safeArea?: TextSafeAreaConfig;
  wordCaptions?: TextWordCaptionConfig;
  animation?: TextAnimationConfig;
  gradient?: TextGradientConfig;
  styleOverrides?: TextStyleOverridesConfig;
  animatedCta?: AnimatedCtaConfig;
  productCard?: ProductInfoCardConfig;
  /** TXT12: Dynamic animated stickers (max 3 per scene) */
  stickers?: AnimatedStickerConfig[];
  /** TXT15: Horizontal scrolling text marquee */
  marquee?: TextMarqueeConfig;
}

export interface ColorLutConfig {
  /** COL01: 3D LUT `.cube` (session-only local file, validated <= 33^3, never auto-uploaded to R2). Default false. */
  enabled: boolean;
  fileName?: string | null;
  cubeSize?: number | null;
  /** Blend intensity 0..100% (default 80%). */
  intensityPct: number;
  localSessionOnly?: boolean;
}

export type ColorCurvesPreset = "none" | "soft_s" | "warm_fade" | "crisp_lift" | "custom";

export interface ColorCurvesConfig {
  /** COL07: Whitelisted RGB master curve or 3-point shadow/mid/highlight. Default false. */
  enabled: boolean;
  preset: ColorCurvesPreset;
  shadowY?: number; // 0.05..0.40 (at x=0.25)
  midY?: number; // 0.35..0.65 (at x=0.50)
  highlightY?: number; // 0.60..0.95 (at x=0.75)
}

export interface ColorBalanceConfig {
  /** COL08: Custom RGB Shadows/Midtones/Highlights balance (-0.25..+0.25). Default false. */
  enabled: boolean;
  rs?: number;
  gs?: number;
  bs?: number;
  rm?: number;
  gm?: number;
  bm?: number;
  rh?: number;
  gh?: number;
  bh?: number;
}

export interface ColorVignetteConfig {
  /** COL10: Subtle corner vignette. Default false. */
  enabled: boolean;
  /** Intensity 10..80% (default 35%). */
  intensityPct: number;
}

export interface ColorFilmGrainConfig {
  /** COL09: Subtle analog film grain via FFmpeg `noise` at end of color chain. Default false. */
  enabled: boolean;
  /** Grain strength `alls` (2..14, default 6). */
  strength: number;
  /** Temporal grain variation (`t+u` vs `u`, default true). */
  temporal?: boolean;
}

export type ColorDenoiseStrength = "light" | "medium" | "strong";

export interface ColorDenoiseConfig {
  /** COL12: Lightweight video denoise via `hqdn3d` (never `nlmeans`). Default false. */
  enabled: boolean;
  /** Preset intensity ("light" | "medium" | "strong", default "light"). */
  strength: ColorDenoiseStrength;
}

export interface ColorGlowConfig {
  /** COL13: Subtle highlight glow via `split + gblur + blend=screen`. Default false. */
  enabled: boolean;
  /** Glow blend intensity 10..40% (default 20%). */
  intensityPct: number;
  /** Gaussian blur radius sigma (4..20, default 10). */
  radiusSigma?: number;
}

export type HdrTonemapAlgorithm = "hable" | "mobius" | "reinhard";
export type HdrSourceTransfer = "auto" | "arib-std-b67" | "smpte2084";

export interface ColorHdrToSdrConfig {
  /** COL14: HDR -> SDR tone mapping via `zscale + tonemap`. Default false. */
  enabled: boolean;
  /** Only apply when source metadata reports HDR (HLG/PQ/BT.2020), unless forceApply is true. Default true. */
  autoDetect?: boolean;
  /** Force tone mapping even if metadata is missing (uses sourceTransfer hint). Default false. */
  forceApply?: boolean;
  /** Tone mapping operator (default "hable"). */
  algorithm?: HdrTonemapAlgorithm;
  /** Highlight desaturation strength (0..1, default 0.2). */
  desat?: number;
  /** Nominal peak luminance in nits for zscale (100..1000, default 100). */
  peakNits?: number;
  /** Source transfer hint when metadata is missing or overridden (default "auto"). */
  sourceTransfer?: HdrSourceTransfer;
}

export interface ColorMatchStats {
  meanLuma: number;
  stdLuma: number;
  meanR: number;
  meanG: number;
  meanB: number;
}

export interface ColorMatchAdjustment {
  brightness: number; // clamped [-0.10, +0.10]
  contrast: number; // clamped [0.90, 1.12]
  saturation: number; // clamped [0.90, 1.10]
  rm: number; // clamped [-0.08, +0.08]
  gm: number; // clamped [-0.08, +0.08]
  bm: number; // clamped [-0.08, +0.08]
}

export interface ColorMatchConfig {
  /** COL15: Match clip brightness/contrast/white-balance to a reference image or scene. Default false. */
  enabled: boolean;
  /** Reference label (e.g. filename or "Cảnh SC-01"). */
  referenceLabel?: string | null;
  /** Persistent reference URL if picked from project assets (blob: URLs are stripped on DB save). */
  referenceUrl?: string | null;
  localSessionOnly?: boolean;
  /** Match strength 0..100% (default 75%). */
  strengthPct: number;
  /** Sampled reference statistics (persisted so reload/export stays 100% deterministic without uploading reference). */
  referenceStats?: ColorMatchStats | null;
  /** Per-scene computed safe adjustments keyed by sceneNumber (or global fallback). */
  perSceneAdjustments?: Record<number, ColorMatchAdjustment>;
  /** Global computed safe adjustment when matching against a single target. */
  globalAdjustment?: ColorMatchAdjustment | null;
}

export interface AutoEditV2ColorGradingConfig {
  /** COL01: 3D LUT `.cube` + intensity */
  lut?: ColorLutConfig;
  /** COL02: Brightness (-0.20..+0.20, default 0) */
  brightness?: number;
  /** COL03: Contrast (0.80..1.30, default 1.0) */
  contrast?: number;
  /** COL04: Saturation (0.60..1.40, default 1.0) */
  saturation?: number;
  /** COL05: Exposure EV (-1.0..+1.0, default 0) */
  exposure?: number;
  /** COL06: Color Temperature Kelvin (4000..9000, default 6500) */
  temperatureK?: number;
  /** COL07: RGB Curves */
  curves?: ColorCurvesConfig;
  /** COL08: Custom Color Balance */
  colorBalance?: ColorBalanceConfig;
  /** COL09: Film Grain (default OFF) */
  filmGrain?: ColorFilmGrainConfig;
  /** COL10: Vignette */
  vignette?: ColorVignetteConfig;
  /** COL11: Custom Sharpen (0..1.2, default 0) */
  sharpen?: number;
  /** COL12: Image Denoise via hqdn3d (default OFF) */
  denoise?: ColorDenoiseConfig;
  /** COL13: Dreamy Highlight Glow (default OFF) */
  glow?: ColorGlowConfig;
  /** COL14: HDR -> SDR Tone Mapping (default OFF) */
  hdrToSdr?: ColorHdrToSdrConfig;
  /** COL15: Color Match to Reference (default OFF) */
  colorMatch?: ColorMatchConfig;
  /** COL16: Active custom color preset label */
  customPresetName?: string | null;
}

export type AudioMixerTrackId = "native" | "voice" | "bgm" | "ambience" | "sfx";

export interface AudioTrackMixConfig {
  /** AUD02: Track gain in percentage (0..200, default 100 = 1.0x relative to track base level). */
  gainPct: number;
  /** AUD02: Mute this track in both Web Audio preview and FFmpeg export. Default false. */
  muted?: boolean;
  /** AUD02: Solo this track (when any track has solo=true, only soloed & non-muted tracks play). Default false. */
  solo?: boolean;
  /** AUD10: Track fade-in duration in seconds (0..3.0, default 0). */
  fadeInSec?: number;
  /** AUD10: Track fade-out duration in seconds (0..3.0, default 0). */
  fadeOutSec?: number;
  /** AUD14: Track start delay offset in milliseconds (0..5000, default 0; locked 0ms on Veo lip-sync native). */
  delayMs?: number;
  /** AUD15: Pitch-preserving time stretch factor via atempo (0.75..1.50, default 1.0; locked 1.0x on Veo lip-sync). */
  timeStretch?: number;
}

export interface AudioAmbienceSourceConfig {
  /** AUD01: Enable dedicated Ambience / ASMR bed track. Default false. */
  enabled: boolean;
  /** Persistent URL (or empty for local session-only file; blob: URLs are never persisted to DB). */
  url?: string | null;
  label?: string | null;
  /** True when user picked a local file (session-only, never auto-uploaded to R2). */
  localSessionOnly?: boolean;
}

export interface AudioDuckingV2Config {
  /** AUD03: Enable custom smooth-ramp attack/release ducking (overrides v1 hard step). Default false. */
  enabled: boolean;
  /** BGM/Ambience gain during speaking windows (5..40%, default 12%). */
  duckGainPct: number;
  /** BGM/Ambience gain during silent B-roll windows (15..80%, default 38%). */
  brollGainPct: number;
  /** Smooth ramp-down duration entering speech (0.05..1.0s, default 0.25s). */
  attackSec: number;
  /** Smooth ramp-up duration exiting speech (0.05..1.0s, default 0.35s). */
  releaseSec: number;
  /** Also duck Ambience track during speech (default true). */
  duckAmbience?: boolean;
}

export interface AudioLoudnessNormConfig {
  /** AUD05: Master bus loudness normalization (1-pass loudnorm). Default false (opt-in). */
  enabled: boolean;
  /** Integrated loudness target in LUFS (default -16, clamped -24..-12). */
  targetLufs?: number;
  /** True peak ceiling in dBTP (default -1.5, clamped -3.0..-1.0). */
  truePeakDb?: number;
  /** Loudness range target in LU (default 11, clamped 5..18). */
  lra?: number;
}

export type AudioVoiceFxTarget = "both" | "voice" | "native";

export interface AudioNoiseReductionConfig {
  /** AUD04: FFT noise reduction (`afftdn`) for room/fan hum. Default false. */
  enabled: boolean;
  /** Noise floor in dB (-40..-15, default -25). */
  noiseFloorDb?: number;
  /** Noise reduction amount in dB (6..24, default 12). */
  reductionDb?: number;
}

export interface AudioHighPassConfig {
  /** AUD08: High-pass rumble/wind filter (`highpass`). Default false. */
  enabled: boolean;
  /** Cutoff frequency in Hz (60..160, default 80). */
  cutoffHz?: number;
}

export interface AudioDeEsserConfig {
  /** AUD09: Sibilance reducer (`deesser`) for harsh "s/ch" sounds. Default false. */
  enabled: boolean;
  /** De-esser intensity (0.1..0.8, default 0.4). */
  intensity?: number;
}

export interface AudioCompressorConfig {
  /** AUD06: Voice dynamic compressor (`acompressor`). Default false. */
  enabled: boolean;
  /** Threshold in dB (-30..-6, default -18). */
  thresholdDb?: number;
  /** Compression ratio (1.5..8, default 3). */
  ratio?: number;
  /** Attack in ms (5..50, default 10). */
  attackMs?: number;
  /** Release in ms (50..300, default 120). */
  releaseMs?: number;
  /** Makeup gain in dB (0..6, default 2) to prevent speech level drop. */
  makeupDb?: number;
}

export type AudioVoiceEqPreset = "warm" | "crisp" | "broadcast" | "custom";

export interface AudioVoiceEqConfig {
  /** AUD07: Voice EQ (`equalizer`) presets or gentle 2-band custom. Default false. */
  enabled: boolean;
  preset: AudioVoiceEqPreset;
  /** Custom low warmth gain at 200 Hz (-6..+6 dB, default 0). */
  lowGainDb?: number;
  /** Custom presence gain at 3500 Hz (-6..+6 dB, default 0). */
  presenceGainDb?: number;
}

export interface AudioVoiceProcessingConfig {
  /** Which vocal track(s) receive AUD04/AUD06-09 (default "both": voice + native). */
  target?: AudioVoiceFxTarget;
  /** AUD08: High-pass rumble filter */
  highPass?: AudioHighPassConfig;
  /** AUD04: Noise reduction */
  noiseReduction?: AudioNoiseReductionConfig;
  /** AUD09: De-esser */
  deEsser?: AudioDeEsserConfig;
  /** AUD06: Voice compressor */
  compressor?: AudioCompressorConfig;
  /** AUD07: Voice EQ */
  eq?: AudioVoiceEqConfig;
}

export interface AudioLimiterConfig {
  /** AUD11: Parameterized master peak limiter (`alimiter`). Default false (uses v1 default limit=0.95). */
  enabled: boolean;
  /** Ceiling in dBFS (-3.0..-0.1, default -0.5 -> linear ~0.944). */
  ceilingDb?: number;
  /** Attack in ms (1..20, default 5). */
  attackMs?: number;
  /** Release in ms (20..200, default 50). */
  releaseMs?: number;
}

export interface AutoEditV2AudioMixerConfig {
  /** AUD01: Ambience/ASMR 5th track source */
  ambience?: AudioAmbienceSourceConfig;
  /** AUD02 / AUD10 / AUD14 / AUD15: Per-track gain, mute, solo, fade, delay, time stretch */
  tracks?: Partial<Record<AudioMixerTrackId, AudioTrackMixConfig>>;
  /** AUD03: Smooth attack/release ducking parameters */
  ducking?: AudioDuckingV2Config;
  /** AUD05: Master bus loudness normalization (default OFF) */
  loudness?: AudioLoudnessNormConfig;
  /** AUD04 / AUD06–09: Voice cleanup, compressor & EQ chain (default OFF) */
  voiceProcessing?: AudioVoiceProcessingConfig;
  /** AUD11: Parameterized master peak limiter ceiling (default OFF -> v1 0.95) */
  limiter?: AudioLimiterConfig;
}

export type CutawayKind = "cutaway" | "reaction";

export interface CutawayClipConfig {
  id: string;
  enabled: boolean;
  /** CUT05 ("cutaway") vs CUT07 ("reaction") */
  kind: CutawayKind;
  /** Source clip URL (project scene URL or local session file; blob: URLs are stripped on DB save). */
  sourceUrl: string;
  sourceLabel?: string;
  localSessionOnly?: boolean;
  /** Start timestamp on project timeline (seconds) where cutaway/reaction replaces video while main audio continues. */
  atProjectSec: number;
  /** Duration of cutaway/reaction video in seconds (clamped 0.4..6.0s). */
  durationSec: number;
  /** Optional trim start inside cutaway source clip (default 0). */
  sourceStartSec?: number;
  /** Audio policy: "mute" keeps main A-roll audio continuous (default for CUT05); "mix" mixes reaction audio (optional for CUT07). */
  audioMode?: "mute" | "mix";
  /** Gain percentage when audioMode === "mix" (default 60%). */
  reactionGainPct?: number;
}

export interface BrollOverlayConfig {
  id: string;
  enabled: boolean;
  sourceUrl: string;
  sourceLabel?: string;
  localSessionOnly?: boolean;
  /** Project timeline start/end window [startProjectSec, endProjectSec] */
  startProjectSec: number;
  endProjectSec: number;
  sourceStartSec?: number;
}

export interface InsertShotConfig {
  id: string;
  enabled: boolean;
  sourceUrl: string;
  sourceLabel?: string;
  localSessionOnly?: boolean;
  /** Project timeline insertion point (seconds). Extends total duration by +durationSec and shifts downstream markers. */
  atProjectSec: number;
  /** Duration of inserted shot in seconds (clamped 0.5..5.0s). */
  durationSec: number;
  sourceStartSec?: number;
  /** Keep insert clip's native audio (default false = muted). */
  keepInsertAudio?: boolean;
}

export interface MontageConfig {
  /** CUT08: Quick multi-shot montage rhythm (0.6..2.5s/shot) with custom shot order. Default false. */
  enabled: boolean;
  /** Duration per shot in seconds (default 1.2s, clamped 0.6..2.5s). */
  shotDurationSec: number;
  /** Ordered list of sceneNumbers to assemble (defaults to current order). */
  sceneOrder?: number[];
  /** Sync shot cuts to audioBeatMap.recommendedCutsSec when available. */
  syncToBeatMap?: boolean;
}

export interface LoopEndingConfig {
  /** CUT10: Seamless loop ending repeating assembled video 2x or 3x. Default false. */
  enabled: boolean;
  /** Number of playback cycles (2 or 3). */
  loopCount: 2 | 3;
  /** Optional seam crossfade duration in seconds (0 = hard seamless loop, 0.15..0.5s = crossfade). */
  seamCrossfadeSec?: number;
}

export interface AutoEditV2SmartEditingConfig {
  /** CUT05 Cutaway & CUT07 Reaction clips */
  cutaways?: CutawayClipConfig[];
  /** CUT06 Multi-interval B-roll overlays over continuous A-roll audio */
  brollOverlays?: BrollOverlayConfig[];
  /** CUT09 Insert shots that splice into timeline and extend duration */
  insertShots?: InsertShotConfig[];
  /** CUT08 Montage shot-order & rhythm config */
  montage?: MontageConfig;
  /** CUT10 Loop ending config */
  loopEnding?: LoopEndingConfig;
}

export type TransitionAudioCurve = "tri" | "qsin" | "log";

export interface AutoEditV2TransitionCutConfig {
  betweenScenes: [number, number];
  /** TR08: Per-cut xfade video overlap duration in seconds (0.15..1.0s). */
  durationSec?: number;
  /** TR09: Enable or disable audio crossfade on this cut (default true). */
  audioCrossfadeEnabled?: boolean;
  /** TR09: Audio crossfade duration in seconds (clamped <= videoOverlapSec to prevent A/V drift). */
  audioFadeSec?: number;
  /** TR09: Audio crossfade curve ("tri" | "qsin" | "log", default "tri"). */
  audioCurve?: TransitionAudioCurve;
}

export type ExportAspectRatio = "9:16" | "4:5" | "1:1" | "16:9";
export type ExportFitMode = "fill" | "fit_blur" | "fit_black";
export type ExportCompressionPreset = "standard" | "light" | "high" | "custom";

export interface AutoEditV2ExportOptionsConfig {
  /** REN03: Output aspect ratio (default "9:16"). */
  aspectRatio?: ExportAspectRatio;
  /** REN03: Fill (crop) vs Fit (blur bg / black pad). Default "fill". */
  fitMode?: ExportFitMode;
  /** REN04: Compression preset ("standard" = v1 CRF 24/21). */
  compressionPreset?: ExportCompressionPreset;
  /** REN04: Custom CRF when compressionPreset === "custom" (18..28). */
  customCrf?: number;
  /** REN04: Optional max video bitrate cap in kbps (800..12000). */
  maxrateKbps?: number;
  /** REN01: Fast local 360p/15fps proxy preview (never uploaded to R2). Default false. */
  proxyPreview?: boolean;
  /** REN02: Reuse local IndexedDB scene cache when scene EDL hash matches. Default false (opt-in). */
  enableLocalCache?: boolean;
  /** REN11: Export silent MP4 (`-an`, 0 audio streams). Default false. */
  muteOutput?: boolean;
}

/**
 * Official single V2 configuration branch (`autoEditConfig.v2`).
 * All fields are optional and default to disabled so v1 projects stay 100% unchanged.
 */
export interface AutoEditV2Config {
  deviceProfile?: "lite" | "standard" | "performance";
  sceneEffects?: AutoEditV2SceneEffectConfig[];
  typography?: AutoEditV2TypographyConfig;
  colorGrading?: AutoEditV2ColorGradingConfig;
  audioMixer?: AutoEditV2AudioMixerConfig;
  smartEditing?: AutoEditV2SmartEditingConfig;
  transitions?: AutoEditV2TransitionCutConfig[];
  exportOptions?: AutoEditV2ExportOptionsConfig;
}

export interface AutoEditSavedConfig {
  schemaVersion?: 1 | 2;
  /** Per-record monotonic revision for atomic conditional DB updates & 409 conflict detection */
  revision?: number;
  audio?: {
    bgmTrackUrl?: string | null;
    bgmTrackTitle?: string | null;
    bgmVolumePct?: number;
    audioBeatMap?: AudioBeatMap | null;
    keepNativeAudio?: boolean;
    autoSfxMode?: AutoEditSfxMode;
    enableDynamicDucking?: boolean;
    trimLeadingSilence?: boolean;
    voiceModel?: string;
    voiceRate?: string;
    chorusStartSec?: string;
  };
  visual?: {
    orderedScenes?: AutoEditSavedSceneConfig[];
    textTimingMode?: AutoEditTextTimingMode;
    enableTextFadeIn?: boolean;
    textPreset?: AutoEditTextPreset;
    textPosition?: AutoEditTextPosition;
    enableWatermark?: boolean;
    watermarkText?: string;
    /** Static "Xu 1m67 Phối Đồ" brand logo sticker placed on final output frame (default true). */
    enableBrandLogo?: boolean;
    enableLookBadge?: boolean;
    enableAutoCaption?: boolean;
    transitionMode?: AutoEditTransitionMode;
    exportQuality?: "720p" | "1080p";
    colorPreset?: AutoEditColorPreset;
    enableSplitScreen?: boolean;
    splitLeftIdx?: number;
    splitRightIdx?: number;
    splitLeftLabel?: string;
    splitRightLabel?: string;
    enablePip?: boolean;
    pipBadgeText?: string;
  };
  /** Official V2 namespace — preserved by server even if a v1 client sends a payload without `v2` */
  v2?: AutoEditV2Config;
  updatedAt?: string;
}

export interface BgmTrackItem {
  id: number;
  title: string;
  audioUrl: string;
  moodTag: string;
  bpm: number | null;
  beatMapJson: AudioBeatMap | null;
  createdAt: string;
}

export interface AudioMasterConfig {
  musicFile: File | null;
  ambienceFile?: File | null;
  bgmTrackUrl: string | null;
  bgmTrackTitle: string | null;
  bgmVolumePct: number; // 0..100
  audioBeatMap: AudioBeatMap | null;
  keepNativeAudio: boolean;
  voiceoverAudioUrl: string | null;
  autoSfxMode: AutoEditSfxMode;
  enableDynamicDucking: boolean;
  trimLeadingSilence: boolean;
}

// ---------------------------------------------------------------------------
// Human Realism V4 — P2.2 (Auto-Director Trim & Timeline Mapping) & P2.3 (Duplicate Footage & Final Edit QA)
// ---------------------------------------------------------------------------

export type AutoDirectorTrimSource =
  | "motion_qa"
  | "vision"
  | "quick"
  | "quick_rule"
  | "manual_preserved"
  | "veo_lipsync_locked";

export interface TimelineOccurrenceMapping {
  sceneNumber: number;
  tSourceSec: number;
  tFinalSec: number;
  loopIteration: number;
  pass: "forward" | "reverse";
  withinKeptRange: boolean;
}

export interface MappedFinalInterval {
  sceneNumber: number;
  sourceStartSec: number;
  sourceEndSec: number;
  finalStartSec: number;
  finalEndSec: number;
  loopIteration: number;
  pass: "forward" | "reverse";
  trimmedOut: boolean;
}

export interface ReverseMappedSourceTime {
  sceneNumber: number;
  tSourceSec: number;
  loopIteration: number;
  inTransitionOverlap: boolean;
}

export type DuplicateFootageSource = "timeline_metadata" | "local_visual_scan";

export interface DuplicateFootagePair {
  id: string;
  source: DuplicateFootageSource;
  /** First occurrence on final edit / viewed file timeline */
  rangeA: { startSec: number; endSec: number; sceneNumber?: number; clipId?: string };
  /** Second occurrence on final edit / viewed file timeline */
  rangeB: { startSec: number; endSec: number; sceneNumber?: number; clipId?: string };
  /** Overlapping source clip interval (only present for timeline_metadata) */
  sourceOverlapSec?: { startSec: number; endSec: number; overlapDurationSec: number } | null;
  /** Visual similarity score 0..1 (only present for local_visual_scan) */
  similarityScore?: number | null;
  /** True ONLY when explicitly configured via loopEnding, boomerang, montage repeat, or intentionalRepeat */
  intentional: boolean;
  intentionalReasonVi?: string | null;
  /** True when pair is mapped back to source scene/clip metadata; false for Tab 4.3 pre-edited local files */
  mappedToSource: boolean;
  severity: "warning" | "info";
  reasonVi: string;
}

export interface FinalEditMappedMotionFinding {
  sceneNumber: number;
  code: string;
  severity: "info" | "warning" | "error";
  labelVi: string;
  sourceStartSec: number;
  sourceEndSec: number;
  finalOccurrences: MappedFinalInterval[];
  trimmedOut: boolean;
  timestampEstimated?: boolean;
}

export interface FinalEditQaReport {
  totalFinalDurationSec: number;
  preLoopDurationSec: number;
  loopCount: number;
  mappedFindings: FinalEditMappedMotionFinding[];
  activeErrorCount: number;
  activeWarningCount: number;
  trimmedOutFindingCount: number;
  duplicatePairs: DuplicateFootagePair[];
  unintentionalDuplicateCount: number;
  compilerWarnings: string[];
  /** HK03: True when any scene lacked measured media duration and used an estimated/fallback duration */
  timestampsEstimated?: boolean;
  estimatedSceneNumbers?: number[];
  /** HK03: True when 1080p >= 5 scenes guard forced Cut instead of xfade */
  xfadeGuarded1080p?: boolean;
  /** Always true in P2.3: never auto-deletes or mutates user timeline */
  readOnlyRecommendation: true;
}

export interface LocalVideoDuplicateScanReport {
  fileFingerprint: string;
  fileName: string;
  durationSec: number;
  sampledFrames: number;
  fps: number;
  status: "complete" | "cancelled" | "error";
  mappedToSource: false;
  mappingNoticeVi: string;
  duplicatePairs: DuplicateFootagePair[];
  ignoredFlashFrames: number;
  ignoredFadeFrames: number;
  errorMessage?: string | null;
  scannedAt: string;
}

