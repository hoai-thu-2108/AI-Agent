import type { AsmrPreset, DeliveryMode } from "@/types/agent";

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
  | "talking_head_stress_test"
  | "pijama_transform"
  | "multi_ootd"
  | "voice_review_detail"
  | "anti_hype_scoring"
  | "street_visual_vibe"
  | "shoe_unbox_onfeet"
  | "shoe_cafe_pov";

export interface ViralPlaybookMeta {
  id: ViralPlaybookId;
  label: string;
  targetTag: string;
  durationSec: number;
  audioType: "music_text" | "voiceover" | "pure_visual" | "veo_talking";
  defaultDeliveryMode: DeliveryMode;
  defaultSceneCount: number;
  defaultAsmrPreset: AsmrPreset;
  recommendedBgmNote: string;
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
    id: "talking_head_stress_test",
    label: "Talking-Head Hà Nội + Test Form & B-roll",
    targetTag: "Váy tiệc · Áo · Đồ thiết kế",
    durationSec: 24,
    audioType: "veo_talking",
    defaultDeliveryMode: "veo_talking_head",
    defaultSceneCount: 3,
    defaultAsmrPreset: "fabric_room",
    recommendedBgmNote: "0% BGM âm thanh mộc (ref-37) hoặc Lo-fi ≤ 12% (ref-30, 36)",
    summary:
      "Xu nói trực tiếp khớp miệng trên Veo 3 (góc trung-cận chest-up) giọng Hà Nội anti-hype xen kẽ cảnh toàn thân/cận vải im môi cực thật.",
    defaultFormat: "product_review",
    defaultScenario: "koc_home",
    defaultStyle: "natural_ugc",
    hookFormula:
      'Hook đánh thẳng nỗi lo + giọng Hà Nội thật: "Mấy bà cao 1m67 hay sợ mặc dáng này bị cộc hay hở vai thì nhìn form em này nha..."',
    directorBlueprint: `VIRAL PLAYBOOK: HANOI TALKING-HEAD & VISUAL PROOF B-ROLL (from ref-05, ref-30, ref-36, ref-37):
- Scene 1 (8s · Chest-up Talking-Head Hook · veo_lip_sync): Medium close-up (chest-up, eye-level). Xu speaks naturally in Hanoi Vietnamese (18-24 words) addressing the #1 buyer worry (fit/fabric/stay-in-place) while one hand rests near waist and the other lightly touches the neckline/fabric detail.
- Scene 2 (8s · Full-Body / Macro Visual Proof · silent_broll): Closed-lip relaxed smile (NO speech). Full-body to self-zoom step forward showing silhouette, 35-degree turn for fabric drape, or close-up smoothing fabric/hem to prove thickness and tailoring.
- Scene 3 (8s · Chest-up Anti-Hype Closing & Soft CTA · veo_lip_sync): Medium close-up (chest-up). Xu speaks naturally (18-24 words) giving an honest anti-hype takeaway and soft question/CTA ("mấy bà thấy dáng này sao thì bình luận cho mình biết nha"), ending with a warm 0.8s closed-lip smile.`,
  },
  {
    id: "pijama_transform",
    label: "Pijama Biến hình → Lên đồ & Cận chất",
    targetTag: "Váy tiệc · Đầm · Set đồ",
    durationSec: 24,
    audioType: "music_text",
    defaultDeliveryMode: "visual_music_only",
    defaultSceneCount: 3,
    defaultAsmrPreset: "fabric_room",
    recommendedBgmNote: "Ballad / Epic có beat-drop cao trào (ref-03, 12)",
    summary:
      "Mở đầu mặc pijama cầm váy + Text Hook nghịch lý → Beat drop lên full đồ + cận ren/chất vải tại phòng cố định.",
    defaultFormat: "outfit_transformation",
    defaultScenario: "koc_home",
    defaultStyle: "cute_girly",
    hookFormula:
      'Text Hook nghịch lý kiểu: "Đừng chọn mẫu này nếu... bạn không muốn trở thành tâm điểm của bữa tiệc"',
    directorBlueprint: `VIRAL PLAYBOOK: PIJAMA BEFORE/AFTER TRANSFORMATION (from ref-03, ref-15, ref-35):
- Scene 1 (8s · Hook Before · silent_broll): KOC in relaxed casual homewear standing in her fixed apartment corner, holding the real product in front of her body, subtle sway and playful shrug. On-screen paradox text hook ("Đừng chọn [sản phẩm] này nếu..."). Static tripod camera.
- Scene 2 (8s · Beat-Drop After · silent_broll): Same exact locked room & tripod framing! KOC fully dressed in the exact product with polished makeup & shoes, smooth step forward + 45-degree turn letting fabric/skirt sway naturally (high-fashion confidence).
- Scene 3 (8s · Self-Zoom Close-up Detail · silent_broll): KOC steps closer to camera (medium close-up) lightly brushing neckline/embroidery/pleats with fingertips, glancing briefly down at the fabric then back to camera with a warm closed-lip smile.`,
  },
  {
    id: "multi_ootd",
    label: "1 Item Phối Nhiều OOTD",
    targetTag: "Áo khoác · Quần · Chân váy",
    durationSec: 24,
    audioType: "music_text",
    defaultDeliveryMode: "visual_music_only",
    defaultSceneCount: 4,
    defaultAsmrPreset: "none",
    recommendedBgmNote: "Synth-bass / K-pop / V-pop remix có beat-drop rõ (ref-02, 09, 14, 17)",
    summary:
      "Mở đầu đồ ở nhà + Text hội thoại 2 vai (🗣️ / 👧🏻) → Biến hình 3–4 Look OOTD trên cùng trục tripod (thêm phụ kiện thẻ ID/túi).",
    defaultFormat: "fashion_try_on",
    defaultScenario: "koc_home",
    defaultStyle: "korean_minimalist",
    hookFormula:
      'Text Hook 2 vai: "🗣️: Định bỏ qua em này vì sợ khó phối? / 👧🏻: 1 món cân từ đi học, đi làm đến đi cafe"',
    directorBlueprint: `VIRAL PLAYBOOK: 1 ITEM MULTI-OOTD LOOKBOOK (from ref-02, ref-11, ref-14, ref-17):
- Scene 1 (Hook Checklist · silent_broll): Fixed apartment wall corner. KOC in casual outfit with the main product layered on top, relaxed weight shift and friendly finger point toward upper-left text area ("Đi học / Đi làm / Đi chơi").
- Scene 2 (OOTD Look 1 · silent_broll): Same fixed tripod & room. Polished hair/makeup wearing the EXACT same main product (open/casual styling + context prop like shoulder bag/ID lanyard), effortless contrapposto pose.
- Scene 3 (OOTD Look 2 · silent_broll): Same fixed tripod & room. Wearing the EXACT same main product styled buttoned/tucked cleanly for office/cafe vibe, subtle 35-degree turn showing versatility and fit.
- Optional Scene 4 (Detail / Look 3 · silent_broll): Closer medium shot smoothing sleeve/collar texture and smiling warmly at camera.`,
  },
  {
    id: "voice_review_detail",
    label: "Voiceover Nền & Cận Chất Vải (Edge TTS)",
    targetTag: "Áo · Sơ mi · Váy công sở",
    durationSec: 24,
    audioType: "voiceover",
    defaultDeliveryMode: "voiceover_broll",
    defaultSceneCount: 3,
    defaultAsmrPreset: "fabric_room",
    recommendedBgmNote: "Lo-fi / Pop nhẹ 15-18% dưới giọng đọc (ref-05, 30, 36)",
    summary:
      "Voiceover KOC giọng Hà Nội (Edge TTS) đọc nền xuyên suốt 3 cảnh B-roll im môi: Toàn thân → Kéo/vuốt cận chất vải → Phối đi làm.",
    defaultFormat: "product_review",
    defaultScenario: "koc_home",
    defaultStyle: "natural_ugc",
    hookFormula:
      'Hook câu hỏi thực tế anti-hype: "Mấy bà cao 1m67 tìm áo mặc đi làm vừa êm vải vừa không bị cộc tay thì xem form con này nè..."',
    directorBlueprint: `VIRAL PLAYBOOK: VOICEOVER B-ROLL & FABRIC CLOSE-UP (from ref-05, ref-36):
- Scene 1 (8s · Question Hook & Silhouette · silent_broll): KOC standing by her home doorway in medium-full shot wearing the exact product, relaxed asymmetric stance showing shoulder and waist fit. Strictly closed lips (voiceover overlaid via Edge TTS).
- Scene 2 (8s · Tactile Fabric Close-up · silent_broll): Medium close-up focusing on garment fabric/collar/sleeves as KOC gently stretches or smooths the fabric with fingertips to prove weave, softness, and opacity.
- Scene 3 (8s · Everyday Styling & Closing · silent_broll): KOC styled cleanly with glasses/tote bag in the same doorway lighting, gentle 35-degree turn, tucking hair behind ear and warm relaxed closed-lip smile for CTA.`,
  },
  {
    id: "anti_hype_scoring",
    label: "Chấm Điểm Anti-Hype & Khoe Dáng Thật",
    targetTag: "Váy công chúa · Maxi · Đồ tôn dáng",
    durationSec: 24,
    audioType: "music_text",
    defaultDeliveryMode: "visual_music_only",
    defaultSceneCount: 3,
    defaultAsmrPreset: "fabric_room",
    recommendedBgmNote: "Nhạc Pháp giao hưởng / Piano Indie chill (ref-28, 34)",
    summary:
      "Review bằng text chấm điểm lẻ thang 10 cực trung thực (VD: 9,25/10 tôn eo, sáng da — lưu ý nhỏ), đánh mạnh vào sự uy tín tự nhiên.",
    defaultFormat: "product_review",
    defaultScenario: "koc_home",
    defaultStyle: "luxury_editorial",
    hookFormula:
      'Text chấm điểm công tâm: "Chấm điểm thật em váy này (1m67–48kg): 9,25/10 — sáng da, gọn eo, lưu ý nhỏ..."',
    directorBlueprint: `VIRAL PLAYBOOK: ANTI-HYPE SCORING SHOWCASE (from ref-28, ref-34, ref-35):
- Scene 1 (8s · Full-Body Front Verdict · silent_broll): Full-body shot showing exact fit on 1m67-48kg frame. KOC steps smoothly forward, gently holds both sides of the skirt/hem to demonstrate structure. On-screen text displays honest decimal score ("9,25/10 · Gọn eo, sáng da").
- Scene 2 (8s · 3/4 Back & Waistline Proof · silent_broll): Smooth 120-degree turn showing side/back drape and waistline tailoring, avoiding standing too close to large mirrors. On-screen text highlights a real honest tip (e.g. underwear/bra pairing or fabric weight).
- Scene 3 (8s · Close-Up Material & Warm Closing · silent_broll): Medium close-up smoothing neckline/fabric weave with fingertips, relaxed eye gaze shifting from garment to camera with a warm genuine smile.`,
  },
  {
    id: "street_visual_vibe",
    label: "Visual Lookbook Cafe / Dạo Phố (Candid)",
    targetTag: "Váy ren · Streetwear · Đi cafe",
    durationSec: 20,
    audioType: "pure_visual",
    defaultDeliveryMode: "visual_music_only",
    defaultSceneCount: 3,
    defaultAsmrPreset: "cafe_lifestyle",
    recommendedBgmNote: "US-UK Pop-R&B mượt hoặc Lo-fi chill (ref-04, 22, 23, 24)",
    summary:
      "3 cảnh candid cực đời (0% thoại, luân chuyển tư thế rõ rệt): Ngồi bàn cafe vắt chân chạm cốc cafe/chỉnh kính → Cận chất vải & túi xách → Bước đi ngoái đầu cười chốt.",
    defaultFormat: "product_showcase",
    defaultScenario: "cafe",
    defaultStyle: "cinematic_fashion",
    hookFormula:
      "Thuần Visual Candid Aesthetic + nhạc R&B chill (0% text hoặc 1 dòng nhẹ góc dưới kiểu 'góc cafe chill cuối tuần...')",
    directorBlueprint: `VIRAL PLAYBOOK: CANDID CAFE / STREET VISUAL LOOKBOOK (from ref-04, ref-23, ref-24 — 3 DISTINCT REAL-LIFE POSES):
- Scene 1 (8s · Seated Cafe Candid & Prop Interaction · silent_broll): KOC seated naturally at a sunlit minimalist cafe table with legs gracefully crossed, one hand holding or lightly touching an iced coffee cup on the table and the other adjusting her sunglasses frame or tucking hair behind ear. Candid off-camera gaze looking softly toward the sunlit window before glancing briefly toward the lens.
- Scene 2 (4s–8s · Standing/Leaning Tactile Detail · silent_broll): Medium close-up standing or lightly leaning beside the wooden cafe chair/sunlit plaster wall (DIFFERENT pose & framing from Scene 1). One hand gently smooths the collar/lapel/buttons/fabric weave while the other holds the handbag strap; slight head tilt showcasing garment silhouette, texture, and paired accessories.
- Scene 3 (8s · Walking Away & Over-Shoulder Killing Smile · silent_broll): Full-body 3/4 rear-side angle along the sunlit cafe walkway or clean boutique sidewalk (DIFFERENT pose & framing from Scene 2). KOC takes 2–3 relaxed steps forward/away, then turns smoothly back over her shoulder to look straight into the lens with a radiant natural smile and a subtle closing hand wave.`,
  },
  {
    id: "shoe_unbox_onfeet",
    label: "Giày: Unbox & On-Feet Hack Dáng",
    targetTag: "Sneaker · Loafer · Boots",
    durationSec: 24,
    audioType: "music_text",
    defaultDeliveryMode: "visual_music_only",
    defaultSceneCount: 3,
    defaultAsmrPreset: "unboxing_paper",
    recommendedBgmNote: "US-UK R&B bắt tai + ASMR mở hộp/bước giày (ref-07)",
    summary:
      "Tại phòng khách sàn gỗ KOC: Mở hộp giơ giày khoe đế/form → Mang lên chân với tất trắng cổ nhún + co nhẹ chân khoe góc nghiêng đế.",
    defaultFormat: "fashion_try_on",
    defaultScenario: "koc_home",
    defaultStyle: "streetwear_y2k",
    hookFormula:
      'Text thông số 5 chặng: "UNBOX · [Tên giày] đế độn hack dáng siêu đỉnh, form đứng cực êm"',
    directorBlueprint: `VIRAL PLAYBOOK: FOOTWEAR UNBOX & ON-FEET HACK DANG (from ref-07):
- Scene 1 (8s · Unbox & Showcase in Hand · silent_broll): Medium shot of KOC in casual neutral outfit holding both exact shoes up near chest height, turning one shoe gently to show side sole thickness and specular leather sheen.
- Scene 2 (8s · Full-Body On-Feet & Lifted Heel · silent_broll): Full-body shot from head to toe on dark walnut wooden floor. KOC wearing the exact shoes with clean white crew socks to contrast ankles, lifting one foot subtly behind to showcase side silhouette and chunky sole.
- Scene 3 (8s · Low-Angle Step Lock · silent_broll): Low-angle close-up on feet taking two grounded steps forward on the wooden floor with crisp contact shadows, preserving exact buckles/laces/sole 100%.`,
  },
  {
    id: "shoe_cafe_pov",
    label: "Giày: POV Quán Cafe & Cận Tay",
    targetTag: "Giày búp bê · Mary Jane · Cao gót",
    durationSec: 16,
    audioType: "music_text",
    defaultDeliveryMode: "visual_music_only",
    defaultSceneCount: 2,
    defaultAsmrPreset: "footwear_floor",
    recommendedBgmNote: "Pop Hàn / Lo-fi nhẹ + ASMR gót giày (ref-06, 08)",
    summary:
      "2 cảnh tối giản 99% chi tiết giày: Góc POV ngồi quán cafe vắt chân xoay cổ chân + Cảnh cầm tay cận xoay 360° nơ/quai/hoa nổi.",
    defaultFormat: "product_showcase",
    defaultScenario: "cafe",
    defaultStyle: "korean_minimalist",
    hookFormula:
      'Text tôn chân: "Thiết kế lên chân siêu tôn dáng, mix đồ đi học hay đi cafe đều xinh 🎀"',
    directorBlueprint: `VIRAL PLAYBOOK: CAFE POV FOOTWEAR & HAND-HELD MACRO (from ref-06, ref-08 — 2 scenes, maximum 99% shoe detail fidelity):
- Scene 1 (8s · Seated Cafe POV / Crossed-Leg Angle · silent_broll): Aesthetic downward POV or seated side-angle shot of KOC sitting on a wooden cafe chair wearing the exact shoes (with white ruffle socks or bare ankle), gently flexing and tilting her ankles to showcase straps, bow, and flattering toe shape against warm wood/stone cafe floor.
- Scene 2 (8s · Hand-Held Close-up Detail · silent_broll): Close-up shot of KOC's hand holding a single shoe against blurred warm cafe interior, slowly rotating the shoe 30-40 degrees so every strap, stitch, bow, and insole detail stays razor-sharp.`,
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

