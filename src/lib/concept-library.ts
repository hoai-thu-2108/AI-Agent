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

export type ViralPlaybookId =
  | "pijama_transform"
  | "multi_ootd"
  | "voice_review_detail"
  | "street_visual_vibe"
  | "shoe_unbox_onfeet"
  | "shoe_cafe_pov";

export interface ViralPlaybookMeta {
  id: ViralPlaybookId;
  label: string;
  targetTag: string;
  durationSec: number;
  audioType: "music_text" | "voiceover" | "pure_visual";
  summary: string;
  defaultFormat: "fashion_try_on" | "product_review" | "outfit_transformation" | "product_showcase";
  defaultScenario: VideoScenario;
  defaultStyle: CreativeStyleId;
  hookFormula: string;
  directorBlueprint: string;
}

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

export const VIRAL_PLAYBOOKS: ViralPlaybookMeta[] = [
  {
    id: "pijama_transform",
    label: "Pijama Biến hình → Lên đồ & Cận chất",
    targetTag: "Váy tiệc · Đầm · Set đồ",
    durationSec: 18,
    audioType: "music_text",
    summary:
      "Mở đầu mặc pijama cầm váy + Text Hook nghịch lý → Beat drop lên full đồ + cận ren/chất vải tại phòng ngủ cố định.",
    defaultFormat: "outfit_transformation",
    defaultScenario: "koc_home",
    defaultStyle: "cute_girly",
    hookFormula:
      'Text Hook nghịch lý kiểu: "Đừng chọn mẫu này nếu... bạn không muốn trở thành tâm điểm của bữa tiệc"',
    directorBlueprint: `VIRAL PLAYBOOK: PIJAMA BEFORE/AFTER TRANSFORMATION (3 scenes, fixed bedroom tripod):
- Scene 1 (4-5s · Hook Before): KOC in casual silk home pajamas standing in her fixed bedroom, holding the real product in front of her body with relaxed bare-face vibe. On-screen paradox text hook ("Đừng chọn [sản phẩm] này nếu..."). Static tripod camera.
- Scene 2 (6s · Beat-Drop After): Same exact fixed bedroom & tripod framing! KOC now fully dressed in the exact product with polished makeup & matching shoes, gentle slow sway and light hand touch on the skirt/hem to show silhouette and drape.
- Scene 3 (6s · Close-up Detail & Subtle Turn): Medium close-up stepping slightly closer to camera showing exact fabric texture, embroidery/pattern/neckline, then a gentle 30-45 degree side-angle pose and warm closed-lip smile.`,
  },
  {
    id: "multi_ootd",
    label: "1 Item Phối Nhiều OOTD",
    targetTag: "Áo khoác · Quần · Chân váy",
    durationSec: 15,
    audioType: "music_text",
    summary:
      "Mở đầu đồ ở nhà + Text liệt kê nhu cầu (Đi học / Đi làm / Thu Đông) → Cắt nhịp phối 2–3 Look OOTD trên cùng 1 góc gương.",
    defaultFormat: "fashion_try_on",
    defaultScenario: "koc_home",
    defaultStyle: "korean_minimalist",
    hookFormula:
      'Text Hook liệt kê nhu cầu: "Dừng lại vài giây nếu bạn đang tìm 1 chiếc [sản phẩm] để • Đi học • Đi làm • Dạo phố"',
    directorBlueprint: `VIRAL PLAYBOOK: 1 ITEM MULTI-OOTD LOOKBOOK (3 scenes, fixed wall/mirror tripod):
- Scene 1 (5s · Hook Checklist): Fixed mirror/wall corner in KOC's room. KOC wearing casual homewear with the main product layered on top, gently pointing/counting with fingers to match bullet-point on-screen text ("Đi học / Đi làm / Đi chơi").
- Scene 2 (5s · OOTD Look 1): Same fixed tripod & room. Polished hair/makeup, wearing the EXACT same main product styled with clean light-colored trousers/skirt (OOTD Look 1), gentle confident pose.
- Scene 3 (5s · OOTD Look 2): Same fixed tripod & room. Wearing the EXACT same main product styled with dark jeans/midi skirt (OOTD Look 2), subtle 30-degree turn showing versatility and fit.`,
  },
  {
    id: "voice_review_detail",
    label: "Review Có Thoại & Cận Chất Vải",
    targetTag: "Áo · Sơ mi · Váy công sở",
    durationSec: 22,
    audioType: "voiceover",
    summary:
      "Voiceover KOC chân thật (Edge TTS): Hook câu hỏi → Review phom dáng → Đưa tay kéo cận gân vải → Chốt mặc đơn vẫn xinh.",
    defaultFormat: "product_review",
    defaultScenario: "koc_home",
    defaultStyle: "natural_ugc",
    hookFormula:
      'Hook câu hỏi thực tế: "Mặc gì để vừa gọn dáng, êm vải mà đi làm đi học đều xinh?"',
    directorBlueprint: `VIRAL PLAYBOOK: VOICEOVER REVIEW & FABRIC CLOSE-UP (3 scenes, cozy KOC hallway/doorway, designed for Vietnamese Edge TTS voiceover):
- Scene 1 (6s · Question Hook & Silhouette): KOC standing by her home doorway in medium-full shot wearing the exact product, gentle natural posture showing overall fit around shoulders and waist. Remember: NO lip movement in Veo 3 (voiceover is overlaid via Edge TTS).
- Scene 2 (8s · Tactile Fabric Close-up): Close-up shot focusing on the garment fabric/collar/sleeves as KOC gently stretches or smooths the fabric with her hand to reveal texture, weave, and thickness.
- Scene 3 (7s · Everyday Styling & Closing): KOC styled cleanly with glasses/tote bag in the same doorway lighting, gentle 30-degree turn and warm relaxed smile for CTA.`,
  },
  {
    id: "street_visual_vibe",
    label: "Visual Lookbook Ngoài Trời (11s)",
    targetTag: "Váy ren · Streetwear · Dạo phố",
    durationSec: 12,
    audioType: "pure_visual",
    summary:
      "Thuần hình ảnh điện ảnh không cần thoại: 1 góc phố sạch đẹp + phụ kiện (kính/túi) + vuốt tóc, xoay 3/4 nhìn qua vai.",
    defaultFormat: "product_showcase",
    defaultScenario: "street",
    defaultStyle: "cinematic_fashion",
    hookFormula:
      "Thuần Visual Aesthetic + nhạc R&B chill (on-screen text cực tối giản hoặc không cần text)",
    directorBlueprint: `VIRAL PLAYBOOK: 11-SECOND PURE VISUAL STREET LOOKBOOK (2 scenes, clean European-style architectural sidewalk, zero dialogue):
- Scene 1 (6s · Effortless Front Vibe): Medium-full shot on a clean uncluttered architectural sidewalk. KOC wearing the exact product styled with chic sunglasses & small shoulder bag, gently tucking hair behind her ear and adjusting sunglasses while looking calmly toward camera.
- Scene 2 (6s · Over-Shoulder 3/4 & Wave): Subtle 3/4 side turn looking back over her shoulder with a soft natural smile showing garment silhouette and movement, finishing with a light natural wave toward camera.`,
  },
  {
    id: "shoe_unbox_onfeet",
    label: "Giày: Unbox & On-Feet Hack Dáng",
    targetTag: "Sneaker · Loafer · Boots",
    durationSec: 15,
    audioType: "music_text",
    summary:
      "Tại phòng khách sàn gỗ KOC: Mở hộp giơ giày khoe đế/form → Mang lên chân với tất trắng + nhấc nhẹ chân khoe góc nghiêng đế.",
    defaultFormat: "fashion_try_on",
    defaultScenario: "koc_home",
    defaultStyle: "streetwear_y2k",
    hookFormula:
      'Text thông số nổi bật: "UNBOX · [Tên giày] đế độn hack dáng siêu đỉnh, form đứng cực êm"',
    directorBlueprint: `VIRAL PLAYBOOK: FOOTWEAR UNBOX & ON-FEET HACK DANG (3 scenes, KOC's wooden-floor living room, fixed tripod):
- Scene 1 (5s · Unbox & Showcase in Hand): Medium shot of KOC in casual neutral outfit holding both exact shoes up near chest/shoulder height, turning one shoe gently to show side sole height and design details.
- Scene 2 (6s · Full-Body On-Feet & Lifted Heel): Full-body shot from head to toe on wooden floor. KOC wearing the exact shoes with clean white crew socks and simple shorts/skirt to highlight the footwear, lifting one foot slightly to showcase the side silhouette and platform sole.
- Scene 3 (4s · Close-up Pair Lock): Low-angle close-up on feet taking one slow confident step forward, keeping exact shoe logo, buckles/laces, and sole shape 100% sharp.`,
  },
  {
    id: "shoe_cafe_pov",
    label: "Giày: POV Quán Cafe & Cận Tay",
    targetTag: "Giày búp bê · Mary Jane · Cao gót",
    durationSec: 14,
    audioType: "music_text",
    summary:
      "Góc POV ngồi quán cafe vắt chân khoe dáng giày + Cảnh cầm tay cận chi tiết nơ/quai/hoa nổi (giữ 99% chi tiết giày!).",
    defaultFormat: "product_showcase",
    defaultScenario: "cafe",
    defaultStyle: "korean_minimalist",
    hookFormula:
      'Text tôn chân: "Thiết kế lên chân siêu tôn dáng, mix đồ đi học hay đi cafe đều xinh"',
    directorBlueprint: `VIRAL PLAYBOOK: CAFE POV FOOTWEAR & HAND-HELD MACRO (2 scenes, warm wood/tile cafe floor — maximum 99% shoe detail fidelity):
- Scene 1 (7s · Seated Cafe POV / Crossed-Leg Angle): Aesthetic downward POV or seated side-angle shot of KOC sitting on a wooden cafe chair wearing the exact shoes (with white ruffle socks or bare ankle matching the style), gently flexing/tilting her ankles to showcase the straps, bow, and flattering toe shape against the warm cafe floor.
- Scene 2 (7s · Hand-Held Close-up Detail): Close-up shot of KOC's hand holding a single shoe against the blurred warm cafe interior, slowly tilting the shoe 20-30 degrees so every bow, texture, stitch, and insole detail is razor-sharp.`,
  },
];

export function getViralPlaybookMeta(
  id?: string | null
): ViralPlaybookMeta | null {
  if (!id) return null;
  return VIRAL_PLAYBOOKS.find((p) => p.id === id) ?? null;
}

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

