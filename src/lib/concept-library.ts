export type VideoScenario =
  | "koc_home"
  | "cafe"
  | "street"
  | "office"
  | "travel"
  | "date_night"
  | "minimal_studio";

export type CreativeStyleId =
  | "korean_minimalist"
  | "natural_ugc"
  | "luxury_editorial"
  | "cinematic_fashion"
  | "cute_girly"
  | "streetwear_y2k";

export interface VideoScenarioMeta {
  id: VideoScenario;
  label: string;
  subtitle: string;
  englishEnvironmentLock: string;
}

export interface CreativeStyleMeta {
  id: CreativeStyleId;
  label: string;
  description: string;
  cameraStyle: string;
  motionLevel: "LOW";
  englishStyleDirective: string;
}

export const VIDEO_SCENARIOS: VideoScenarioMeta[] = [
  {
    id: "koc_home",
    label: "Phòng của KOC",
    subtitle: "Góc nhà cố định (Phòng ngủ / Khách)",
    englishEnvironmentLock:
      "Consistent cozy modern Vietnamese apartment interior belonging to the KOC (bedroom mirror corner or bright living room doorway), warm neutral plaster walls, soft natural window daylight, clean uncluttered home framing with true-to-life garment color accuracy.",
  },
  {
    id: "cafe",
    label: "Đi cà phê",
    subtitle: "Cafe Outfit / Daily Look",
    englishEnvironmentLock:
      "Aesthetic sunlit Korean-style minimalist coffee shop interior with warm beige plaster walls, wooden table accents, soft diffused natural daylight through large windows, uncluttered background with gentle creamy bokeh, color-neutral daylight to keep garment colors 100% true.",
  },
  {
    id: "street",
    label: "Dạo phố",
    subtitle: "Street Style",
    englishEnvironmentLock:
      "Clean quiet urban boutique sidewalk with neutral stone architecture and greenery accents, soft overcast daylight (no harsh shadows), shallow depth of field with blurred background and zero distracting crowd clutter, keeping garment colors accurate.",
  },
  {
    id: "office",
    label: "Đi làm",
    subtitle: "Office Look",
    englishEnvironmentLock:
      "Bright modern minimalist office lobby or glass corridor with clean architectural lines, soft neutral daylight, airy uncluttered background with subtle depth-of-field blur, true-to-life garment color fidelity.",
  },
  {
    id: "travel",
    label: "Du lịch",
    subtitle: "Travel Outfit",
    englishEnvironmentLock:
      "Scenic sunlit resort terrace or coastal European-inspired walkway with bright clean stone tones, gentle natural golden-neutral daylight, soft background bokeh keeping full visual focus on the KOC and garment details.",
  },
  {
    id: "date_night",
    label: "Hẹn hò",
    subtitle: "Date Night",
    englishEnvironmentLock:
      "Upscale softly lit evening restaurant terrace or warm boutique lounge with clean blurred ambient fairy-light bokeh, flattering balanced front key light on the KOC so exact fabric texture and garment colors remain crystal clear.",
  },
  {
    id: "minimal_studio",
    label: "Studio tối giản",
    subtitle: "Minimal Studio / Lookbook",
    englishEnvironmentLock:
      "Clean warm ivory minimalist fashion studio with subtle natural window light shadow play, full-length frameless mirror or clean neutral backdrop, zero clutter, studio-grade color accuracy on fabric and patterns.",
  },
];

export const CREATIVE_STYLES: CreativeStyleMeta[] = [
  {
    id: "korean_minimalist",
    label: "Korean Minimalist",
    description: "Tối giản, thanh lịch, ánh sáng mềm kiểu Seoul",
    cameraStyle: "Clean steady tripod & gentle slow push-in",
    motionLevel: "LOW",
    englishStyleDirective:
      "Korean minimalist fashion lookbook aesthetic, soft clean pastel-neutral color grading, gentle airy lighting, poised elegant slow motion.",
  },
  {
    id: "natural_ugc",
    label: "Natural UGC",
    description: "Chân thật như KOC tự quay điện thoại tại nhà/quán",
    cameraStyle: "Natural iPhone-style handheld framing, subtle authentic movement",
    motionLevel: "LOW",
    englishStyleDirective:
      "Authentic natural UGC TikTok fashion video look, realistic smartphone camera aesthetics, candid natural daylight, relatable effortless KOC vibe.",
  },
  {
    id: "luxury_editorial",
    label: "Luxury Editorial",
    description: "Sang trọng, cao cấp, tôn chất liệu & phom dáng",
    cameraStyle: "Controlled editorial pan & slow detail glide",
    motionLevel: "LOW",
    englishStyleDirective:
      "High-end luxury fashion editorial film look, refined contrast, crisp fabric texture clarity, composed graceful slow movements.",
  },
  {
    id: "cinematic_fashion",
    label: "Cinematic Fashion",
    description: "Điện ảnh, ánh sáng đẹp, chiều sâu bokeh mượt mà",
    cameraStyle: "Smooth cinematic gimbal push-in & shallow depth-of-field",
    motionLevel: "LOW",
    englishStyleDirective:
      "Cinematic fashion film aesthetic, soft filmic depth of field, subtle natural sunlight flare, ultra-smooth slow-motion camera glide.",
  },
  {
    id: "cute_girly",
    label: "Cute & Girly",
    description: "Nữ tính, tươi tắn, trẻ trung dễ thương",
    cameraStyle: "Bright flattering eye-level & gentle sway shots",
    motionLevel: "LOW",
    englishStyleDirective:
      "Bright youthful feminine fashion aesthetic, soft luminous lighting, cheerful gentle smile and light playful fabric movement.",
  },
  {
    id: "streetwear_y2k",
    label: "Streetwear / Y2K",
    description: "Cá tính, năng động, góc máy thấp hack dáng",
    cameraStyle: "Confident low-angle full-body & crisp medium shots",
    motionLevel: "LOW",
    englishStyleDirective:
      "Trendy streetwear Y2K fashion aesthetic, confident editorial stance, flattering subtle low-angle framing to elongate silhouette while keeping garment details sharp.",
  },
];

export function getScenarioMeta(id?: string | null): VideoScenarioMeta {
  return (
    VIDEO_SCENARIOS.find((s) => s.id === id) ||
    VIDEO_SCENARIOS[VIDEO_SCENARIOS.length - 1]
  );
}

export function getCreativeStyleMeta(id?: string | null): CreativeStyleMeta {
  return (
    CREATIVE_STYLES.find(
      (s) => s.id === id || s.label.toLowerCase() === (id || "").toLowerCase()
    ) || CREATIVE_STYLES[0]
  );
}

