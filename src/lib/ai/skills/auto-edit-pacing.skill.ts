import type { VideoScenario } from "@/lib/concept-library";
import type {
  AsmrPreset,
  AutoEditColorPreset,
  AutoEditSfxMode,
  AutoEditTextTimingMode,
  DeliveryMode,
  VideoFormat,
} from "@/types/agent";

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

export interface AutoEditPacingPreset {
  label: string;
  reason: string;
  transitionMode: AutoEditTransitionMode;
  textPreset: AutoEditTextPreset;
  textPosition: AutoEditTextPosition;
  textTimingMode: AutoEditTextTimingMode;
  enableWatermark: boolean;
  enableLookBadge: boolean;
  enableAutoCaption: boolean;
  autoSfxMode: AutoEditSfxMode;
  enableDynamicDucking: boolean;
  colorPreset: AutoEditColorPreset;
  recommendedSpeed: number;
  recommendedSpeedProfile: AutoEditSpeedProfile;
  keepNativeAudio: boolean;
  recommendedBgmVolume: number; // 0 to 1
  recommendedBgmGenre: string;
  defaultEnableTextOverlay: boolean;
}

/**
 * Skill 06 (v3) — Auto-Edit Pacing, Native Audio, SFX, Ducking & BGM Mapping Skill (0 LLM tokens!)
 * Synchronizes both Agent 06A (AudioDirectorStudio) and Agent 06B (VisualEditorStudio) in 1 click.
 */
export function getAutoEditPresetForBrief(params: {
  format?: VideoFormat | null;
  scenario?: VideoScenario | string | null;
  aestheticStyle?: string | null;
  deliveryMode?: DeliveryMode | null;
  asmrPreset?: AsmrPreset | null;
}): AutoEditPacingPreset {
  const style = (params.aestheticStyle || "").toLowerCase();
  const format = params.format || "fashion_try_on";
  const scenario = params.scenario || "koc_home";
  const deliveryMode: DeliveryMode = params.deliveryMode || "voiceover_broll";
  const asmrPreset: AsmrPreset = params.asmrPreset || "none";
  const hasAsmr = asmrPreset !== "none";

  // Priority 1: Veo 3 Native Talking-Head -> Hard Cut + 1.0x speed + Native Audio + Ducking + Auto-Caption
  if (deliveryMode === "veo_talking_head") {
    return {
      label: "Talking-Head Veo 3 (Giữ Tiếng Gốc · Ducking & Caption)",
      reason:
        "Giữ 100% giọng Xu nói khớp miệng · Hard Cut 1.0x · Text Hook 3.5s đầu + Auto-Caption dưới đáy · Watermark giỏ hàng mờ · BGM tự hạ 10–12% lúc nói.",
      transitionMode: "cut",
      textPreset: "glass_blur",
      textPosition: "top",
      textTimingMode: "hook_3_5s",
      enableWatermark: true,
      enableLookBadge: false,
      enableAutoCaption: true,
      autoSfxMode: "none",
      enableDynamicDucking: true,
      colorPreset: "raw",
      recommendedSpeed: 1.0,
      recommendedSpeedProfile: "normal",
      keepNativeAudio: true,
      recommendedBgmVolume: 0.12,
      recommendedBgmGenre:
        "0% BGM âm thanh mộc hoàn toàn (ref-37) hoặc Lo-fi / Pop acoustic nhẹ ≤ 12% (ref-30, 36)",
      defaultEnableTextOverlay: true,
    };
  }

  // Priority 2: Outfit Transformation -> Warm Flash + Speed Ramp + Look Badge + Shutter SFX
  if (format === "outfit_transformation") {
    return {
      label: "Biến Hình Warm Flash + Nhãn Look + Shutter SFX",
      reason:
        "Chuyển cảnh Flash Vàng Cam (ref-36) + SFX tiếng bấm máy + Text Hook 3.5s đầu + Nhãn OOTD LOOK bên trái + Watermark giỏ hàng.",
      transitionMode: "warm_flash",
      textPreset: "bold_pop",
      textPosition: "top",
      textTimingMode: "hook_3_5s",
      enableWatermark: true,
      enableLookBadge: true,
      enableAutoCaption: false,
      autoSfxMode: "shutter",
      enableDynamicDucking: deliveryMode === "voiceover_broll",
      colorPreset: "clean_seoul",
      recommendedSpeed: 1.0,
      recommendedSpeedProfile: "ramp_editorial",
      keepNativeAudio: hasAsmr,
      recommendedBgmVolume: deliveryMode === "visual_music_only" ? 0.85 : 0.18,
      recommendedBgmGenre:
        "Synth-bass / K-pop / V-pop EDM remix có beat-drop rõ (ref-02, 09, 14, 17, 31)",
      defaultEnableTextOverlay: true,
    };
  }

  // Priority 3: Luxury Editorial / Cinematic / Date Night -> Smooth Dissolve + Fashion Serif
  if (
    style.includes("luxury") ||
    style.includes("editorial") ||
    style.includes("cinematic") ||
    scenario === "date_night"
  ) {
    return {
      label: "Editorial Sang Trọng (Dissolve + Sạch Khung Hình)",
      reason:
        "Chuyển cảnh Dissolve mượt + Text Hook ẩn sau 3.5s (ref-03, 12) + Watermark giỏ hàng tinh tế + Nét vải Crisp.",
      transitionMode: "dissolve",
      textPreset: "fashion_serif",
      textPosition: "top",
      textTimingMode: deliveryMode === "visual_music_only" ? "hook_3_5s" : "hook_3_5s",
      enableWatermark: true,
      enableLookBadge: false,
      enableAutoCaption: deliveryMode === "voiceover_broll",
      autoSfxMode: "whoosh",
      enableDynamicDucking: deliveryMode === "voiceover_broll",
      colorPreset: "crisp_fabric",
      recommendedSpeed: 1.0,
      recommendedSpeedProfile: "ramp_editorial",
      keepNativeAudio: hasAsmr,
      recommendedBgmVolume: deliveryMode === "visual_music_only" ? 0.85 : 0.18,
      recommendedBgmGenre:
        "Ballad / Epic có cao trào (ref-03, 12) hoặc Nhạc Pháp giao hưởng (ref-34)",
      defaultEnableTextOverlay: true,
    };
  }

  // Priority 4: Cute Girly / Cafe Korean Minimalist -> Slide + Warm Cafe Film + Lo-fi
  if (style.includes("cute") || style.includes("girly") || scenario === "cafe") {
    return {
      label: "Cafe Hàn Mượt Mà (Warm Cafe + Glass Blur)",
      reason:
        "Chuyển cảnh Slide mượt + Tông Warm Cafe nhẹ + Text Hook 3.5s đầu + SFX Ting nhẹ nhàng.",
      transitionMode: "slide_left",
      textPreset: "glass_blur",
      textPosition: "top",
      textTimingMode: "hook_3_5s",
      enableWatermark: true,
      enableLookBadge: false,
      enableAutoCaption: deliveryMode === "voiceover_broll",
      autoSfxMode: "ting",
      enableDynamicDucking: deliveryMode === "voiceover_broll",
      colorPreset: "warm_cafe",
      recommendedSpeed: 1.0,
      recommendedSpeedProfile: "ramp_editorial",
      keepNativeAudio: hasAsmr,
      recommendedBgmVolume: deliveryMode === "visual_music_only" ? 0.8 : 0.18,
      recommendedBgmGenre:
        "Lo-fi / Piano Indie chill (ref-22 — My Love Mine All Mine, ref-06, 08, 24)",
      defaultEnableTextOverlay: true,
    };
  }

  // Priority 5: Product Showcase / Streetwear / Y2K -> Zoom-in + Crisp Fabric + Whoosh SFX
  if (
    format === "product_showcase" ||
    style.includes("streetwear") ||
    style.includes("y2k")
  ) {
    return {
      label: "Showcase Cận Cảnh (Zoom + Nét Vải Crisp)",
      reason:
        "Chuyển cảnh Zoom mượt + Tăng nét vi mô chất vải/giày + SFX Whoosh + Text Hook 3.5s đầu.",
      transitionMode: "zoom_in",
      textPreset: "tiktok_pill",
      textPosition: "top",
      textTimingMode: "hook_3_5s",
      enableWatermark: true,
      enableLookBadge: false,
      enableAutoCaption: deliveryMode === "voiceover_broll",
      autoSfxMode: "whoosh",
      enableDynamicDucking: deliveryMode === "voiceover_broll",
      colorPreset: "crisp_fabric",
      recommendedSpeed: 1.0,
      recommendedSpeedProfile: "normal",
      keepNativeAudio: hasAsmr,
      recommendedBgmVolume: deliveryMode === "visual_music_only" ? 0.85 : 0.18,
      recommendedBgmGenre:
        "Hip-hop / Trap bass trầm (ref-18, 23) hoặc US-UK Pop-R&B mượt (ref-04, 07, 19)",
      defaultEnableTextOverlay: true,
    };
  }

  // Default: Fashion Try-on / Product Review
  return {
    label:
      deliveryMode === "visual_music_only"
        ? "Lookbook OOTD (Nhãn Look + Beat-Drop + Shutter)"
        : "Voiceover Review (Ducking + Auto-Caption + Ting)",
    reason:
      deliveryMode === "visual_music_only"
        ? "Text Hook 3.5s đầu + Nhãn OOTD LOOK + SFX bấm máy + Watermark giỏ hàng"
        : "Giữ trọn source + Dynamic Ducking (12% khi nói ↔ 38% B-roll) + Auto-Caption dưới đáy + Watermark giỏ hàng",
    transitionMode: deliveryMode === "visual_music_only" ? "warm_flash" : "dissolve",
    textPreset: "glass_blur",
    textPosition: "top",
    textTimingMode: "hook_3_5s",
    enableWatermark: true,
    enableLookBadge: deliveryMode === "visual_music_only",
    enableAutoCaption: deliveryMode === "voiceover_broll",
    autoSfxMode: deliveryMode === "visual_music_only" ? "shutter" : "ting",
    enableDynamicDucking: deliveryMode === "voiceover_broll",
    colorPreset: "raw",
    recommendedSpeed: 1.0,
    recommendedSpeedProfile: "normal",
    keepNativeAudio: hasAsmr,
    recommendedBgmVolume: deliveryMode === "visual_music_only" ? 0.85 : 0.18,
    recommendedBgmGenre:
      deliveryMode === "visual_music_only"
        ? "V-pop EDM / K-pop remix tiết tấu nhanh (ref-11, 13, 15, 16)"
        : "Lo-fi / Pop nhẹ nhàng 15–18% dưới giọng nói (ref-05, 30, 36)",
    defaultEnableTextOverlay: true,
  };
}
