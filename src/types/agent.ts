import type { CreativeStyleId, VideoScenario } from "@/lib/concept-library";

export type ProductCategory = "clothing" | "dress" | "footwear";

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

export const DEFAULT_MAKEUP_PRESETS: KocMakeupPreset[] = [
  {
    id: "daily_clean",
    name: "Tự nhiên hằng ngày",
    englishDirective:
      "Minimal fresh no-makeup makeup look, natural luminous fair-rosy skin with real micro-texture, softly groomed brows, sheer rosy MLBB lip balm",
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
  | "inner_top"
  | "bottom"
  | "shoes"
  | "bag"
  | "accessory"
  | "other";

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
  transitionHint?: SceneTransitionHint; // Recommended edit transition for Auto-Edit Studio
  recommendedClipSec?: 4 | 8; // Recommended Veo 3 clip duration (4s or 8s)
  beatSyncCue?: string; // Concise Vietnamese beat choreography cue for UI
  imagePrompt: string; // English prompt for generating this scene's angle image from Master Try-on
  veoVideoPrompt: string; // English prompt for Veo 3 Image-to-Video (locked KOC + garment fidelity)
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

export interface TryOnQaReport {
  overallScore: number; // 0-100
  passed: boolean;
  kocIdentityMatch: number; // 0-100
  patternAndPrintMatch: number; // 0-100
  silhouetteAndCutMatch: number; // 0-100
  colorAccuracy: number; // 0-100
  stylingAndAccessoriesMatch?: number; // 0-100
  criteriaDetails?: TryOnQaCriteriaDetails;
  issues: string[];
  verdict: string;
}

export type SceneVideoStatus =
  | "idle"
  | "generating_image"
  | "image_ready"
  | "rendering_video"
  | "done"
  | "failed";

export interface SceneAsset {
  sceneNumber: number;
  angleImageUrl?: string | null;
  veoOperationName?: string | null;
  status: SceneVideoStatus;
  videoUrl?: string | null;
  mode?: "api" | "manual_pro" | null;
  errorMessage?: string | null;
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
  | "zoom_in";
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
  | "crisp_fabric";

export interface AutoEditSavedSceneConfig {
  sceneNumber: number;
  overlayText: string;
  trimStartSec: string;
  trimDurationSec: string;
  speed: number;
  speedProfile: AutoEditSpeedProfile;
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

export interface AutoEditV2SceneEffectConfig {
  sceneNumber: number;
  punchIn?: CameraPunchInConfig;
  smoothZoom?: CameraSmoothZoomConfig;
  pan?: CameraPanConfig;
  tilt?: CameraTiltConfig;
  kenBurns?: CameraKenBurnsConfig;
  reverse?: { enabled: boolean; startSec?: number; durationSec?: number };
  boomerang?: { enabled: boolean; startSec?: number; durationSec?: number };
  freezeFrame?: { enabled: boolean; atSec: number; holdSec: number };
  jCutLeadSec?: number;
  lCutTailSec?: number;
}

/**
 * Official single V2 configuration branch (`autoEditConfig.v2`).
 * All fields are optional and default to disabled so v1 projects stay 100% unchanged.
 */
export interface AutoEditV2Config {
  deviceProfile?: "lite" | "standard" | "performance";
  sceneEffects?: AutoEditV2SceneEffectConfig[];
  transitions?: Array<{
    betweenScenes: [number, number];
    durationSec?: number;
    audioFadeSec?: number;
    audioCurve?: "tri" | "qsin" | "log";
  }>;
  exportOptions?: {
    aspectRatio?: "9:16" | "4:5" | "1:1" | "16:9";
    muteOutput?: boolean;
  };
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

