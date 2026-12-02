import type { CreativeStyleId, VideoScenario } from "@/lib/concept-library";

export type ProductCategory = "clothing" | "dress" | "footwear";

export type VideoFormat =
  | "fashion_try_on"
  | "product_review"
  | "outfit_transformation"
  | "product_showcase";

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
  materialEstimate: string;
  silhouetteAndFit: string;
  patternAndDesignLock: string[]; // Crucial immutable details (patterns, seams, buttons, neckline, logos, soles)
  priceSegment: string;
  targetAudience: string;
  usp: string[];
  painPointsSolved: string[];
  recommendedAesthetics: string[]; // Korean, Minimalist, Vintage, Y2K, Streetwear...
  recommendedConcepts?: RecommendedConcept[]; // Top 3 AI-recommended Format x Scenario x CreativeStyle combos
  reviewAngles: string[];
  englishProductLockPrompt: string; // Concise English visual spec used to lock garment fidelity
}

export interface VideoBriefScene {
  sceneNumber: number;
  title: string;
  durationSec: number;
  purpose?: string; // e.g., "Hook", "Khoe form dáng", "Cận họa tiết & chất vải", "CTA"
  shotType: string; // e.g., "Full-body front", "Close-up fabric & pattern", "3/4 angle slow turn"
  cameraMovement: string; // e.g., "Slow push-in", "Gentle handheld pan", "Static locked tripod"
  actionDescription: string; // Vietnamese action script
  voice?: string; // Vietnamese voiceover line for this specific scene
  productFocus?: string[]; // Key product attributes highlighted in this scene
  onScreenText: string; // Optional short text overlay suggestion
  imagePrompt: string; // English prompt for generating this scene's angle image from Master Try-on
  veoVideoPrompt: string; // English prompt for Veo 3 Image-to-Video (locked KOC + garment fidelity)
}

export interface TryOnQaReport {
  overallScore: number; // 0-100
  passed: boolean;
  kocIdentityMatch: number; // 0-100
  patternAndPrintMatch: number; // 0-100
  silhouetteAndCutMatch: number; // 0-100
  colorAccuracy: number; // 0-100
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

