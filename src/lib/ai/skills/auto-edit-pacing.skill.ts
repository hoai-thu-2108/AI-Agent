import type { VideoScenario } from "@/lib/concept-library";
import type { VideoFormat } from "@/types/agent";

export type AutoEditTextPreset =
  | "tiktok_pill"
  | "viral_yellow"
  | "minimal_editorial";
export type AutoEditTextPosition = "top" | "center" | "bottom";
export type AutoEditTransitionMode = "cut" | "fade";

export interface AutoEditPacingPreset {
  label: string;
  reason: string;
  transitionMode: AutoEditTransitionMode;
  textPreset: AutoEditTextPreset;
  textPosition: AutoEditTextPosition;
  recommendedSpeed: number;
}

/**
 * Skill 06 — Auto-Edit Pacing & Visual Preset Skill (0 LLM tokens!)
 * Deterministically picks the optimal TikTok/Reels editing preset based on
 * the active Video Brief's format, scenario, and aesthetic style.
 */
export function getAutoEditPresetForBrief(params: {
  format?: VideoFormat | null;
  scenario?: VideoScenario | string | null;
  aestheticStyle?: string | null;
}): AutoEditPacingPreset {
  const style = (params.aestheticStyle || "").toLowerCase();
  const format = params.format || "fashion_try_on";
  const scenario = params.scenario || "koc_home";

  // 1. Outfit Transformation / Pijama Transform -> Punchy Hard Cut + Viral Yellow
  if (format === "outfit_transformation") {
    return {
      label: "Biến Hình Nhịp Nhanh",
      reason: "Hard Cut + Speed 1.15x + Chữ Viral Yellow để bật nhịp biến hình mạnh",
      transitionMode: "cut",
      textPreset: "viral_yellow",
      textPosition: "top",
      recommendedSpeed: 1.15,
    };
  }

  // 2. Luxury Editorial / Cinematic / Date Night / Street Vibe -> Smooth Fade + Minimal Editorial
  if (
    style.includes("luxury") ||
    style.includes("editorial") ||
    style.includes("cinematic") ||
    scenario === "date_night"
  ) {
    return {
      label: "Editorial Mượt Mà",
      reason: "Smooth Fade 0.25s + Chữ Minimal Editorial vị trí Bottom giữ khung hình sang trọng",
      transitionMode: "fade",
      textPreset: "minimal_editorial",
      textPosition: "bottom",
      recommendedSpeed: 1.0,
    };
  }

  // 3. Product Showcase / Footwear / Streetwear -> Snappy Cut + TikTok Pill
  if (
    format === "product_showcase" ||
    style.includes("streetwear") ||
    style.includes("y2k")
  ) {
    return {
      label: "Showcase Cận Cảnh Nhịp Gọn",
      reason: "Hard Cut + Speed 1.25x + TikTok Pill giúp xem chi tiết sản phẩm dứt khoát",
      transitionMode: "cut",
      textPreset: "tiktok_pill",
      textPosition: "top",
      recommendedSpeed: 1.25,
    };
  }

  // 4. Default: Product Review & Fashion Try-on (KOC Home / Cafe / Office)
  return {
    label: "Review KOC Tự Nhiên",
    reason: "Smooth Fade + Speed 1.0x + TikTok Pill dễ đọc trên màn hình điện thoại",
    transitionMode: "fade",
    textPreset: "tiktok_pill",
    textPosition: "top",
    recommendedSpeed: 1.0,
  };
}

