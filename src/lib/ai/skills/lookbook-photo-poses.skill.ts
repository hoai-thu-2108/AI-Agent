import type { PhotoLookbookVibe } from "@/types/agent";

export interface PhotoLookbookPosePreset {
  id: string;
  labelVi: string;
  /** Reference provenance from docs/pose-lookbook (for easy future curation) */
  sourceRef: string;
  /** Preferred vibe affinity (still usable across vibes if needed, just ranked higher) */
  vibeAffinity?: PhotoLookbookVibe;
  /** Strict accessory/garment gates so AI never hallucinates unlisted items */
  requiresBag?: boolean;
  requiresHat?: boolean;
  requiresGlasses?: boolean;
  requiresJacketOrCardigan?: boolean;
  requiresSkirtOrDress?: boolean;
  prefersPantsOrShorts?: boolean;
  prefersOutdoor?: boolean;
  /** Vietnamese pose description shown in Step 2 Storyboard */
  poseVi: string;
  /** English still-photo editorial pose direction for ChatGPT / Google Flow */
  poseEn: string;
}

export interface PhotoLookbookExpressionPreset {
  id: string;
  vibe: PhotoLookbookVibe;
  labelVi: string;
  expressionVi: string;
  expressionEn: string;
}

export const PHOTO_LOOKBOOK_VIBES: Array<{
  id: PhotoLookbookVibe;
  labelVi: string;
  shortDescVi: string;
}> = [
  {
    id: "natural_pretty",
    labelVi: "Tự nhiên xinh xắn",
    shortDescVi:
      "Cười mỉm ấm áp, cười tươi nhẹ, nghiêng đầu ngọt ngào, chạm má/tóc & candid đầy sức sống",
  },
  {
    id: "cool_editorial",
    labelVi: "Cool / Chic Editorial",
    shortDescVi:
      "Thần thái tạp chí Seoul, nâng cằm nhẹ, góc mặt ¾ sắc sảo, duỗi chân chữ A & bước street-style ngầu",
  },
];

/**
 * Curated 0-token Still-Photo Pose Bank for KOC Xu (1m67 / 48kg),
 * distilled from 56 individual sub-poses across 10 real Lookbook reference sheets
 * (`docs/pose-lookbook/Image.jfif` .. `Image (9).jfif`), deduplicated into 28 distinct poses.
 */
export const PHOTO_POSE_PRESETS: PhotoLookbookPosePreset[] = [
  // === GROUP A: STUDIO PREPPY / CLEAN KOREAN (Image.jfif & Image (9).jfif) ===
  {
    id: "hands_back_waist_hourglass",
    labelVi: "Hai tay chống sau eo khoe dáng đồng hồ cát",
    sourceRef: "Image.jfif #3 & #6",
    vibeAffinity: "natural_pretty",
    poseVi:
      "Đứng chính diện hơi chùng nhẹ một gối tạo hõm đùi tự nhiên, hai tay đặt nhẹ phía sau eo với khuỷu tay mở sang hai bên tạo khung tôn vòng eo thon gọn.",
    poseEn:
      "Front-facing Korean lookbook stance with both hands resting lightly on the back of her waist and elbows gently angled outward to frame her narrow waistline; one knee subtly softened to show natural inner-thigh taper and realistic leg contour.",
  },
  {
    id: "one_hand_hip_v_stance",
    labelVi: "1 tay chống hông sau + chân tách chữ V nhẹ",
    sourceRef: "Image.jfif #2",
    vibeAffinity: "natural_pretty",
    poseVi:
      "Thân hơi xoay nhẹ 10°, một tay chống hờ sau hông/eo, tay kia buông thẳng tự nhiên dọc đùi, hai chân đứng tách nhẹ ngang vai tạo dáng khỏe khoắn tôn chân dài.",
    poseEn:
      "Relaxed preppy stance with torso angled ~10 degrees, one hand resting casually behind her hip while the opposite arm drops naturally along her thigh; feet comfortably spaced in a light V-stance that elongates her 167cm legs.",
  },
  {
    id: "collar_touch_side_step",
    labelVi: "1 tay chạm cổ/cúc áo + chân bước chéo sang bên",
    sourceRef: "Image.jfif #7",
    vibeAffinity: "natural_pretty",
    poseVi:
      "Một tay đưa nhẹ chạm gần cổ áo hoặc hàng cúc ngực, tay kia thả tự nhiên dọc thân; một chân trụ, chân kia bước nhẹ chéo sang ngang mũi chân hơi xoay ngoài tôn đôi chân mảnh.",
    poseEn:
      "Charming preppy standing pose: one hand lifts lightly to graze her collar or top button while the other arm hangs naturally; weight on the supporting leg with the opposite foot stepped slightly out to the side to showcase natural slender leg lines.",
  },
  {
    id: "playful_heel_pop_wide_arms",
    labelVi: "Bước nhấc gót năng động + 2 tay mở nhẹ",
    sourceRef: "Image.jfif #5",
    vibeAffinity: "natural_pretty",
    prefersPantsOrShorts: true,
    poseVi:
      "Dáng đứng trẻ trung năng động: một chân trụ thẳng, chân kia nhón nhẹ gót hơi cong gối hướng vào trong, hai cánh tay mở nhẹ tự nhiên sang hai bên tạo cảm giác sống động.",
    poseEn:
      "Youthful energetic lookbook stance: weight on one straight leg while the other heel pops lightly off the ground with a soft inward knee bend; both arms swing slightly away from the torso in a relaxed, candid mid-motion balance.",
  },
  {
    id: "side_hip_lean_closed_feet",
    labelVi: "Nghiêng hông nhẹ + 1 tay giữ eo + 2 chân khép tự nhiên",
    sourceRef: "Image.jfif #1",
    vibeAffinity: "natural_pretty",
    poseVi:
      "Thân hơi nghiêng nhẹ sang một bên, một tay đặt hờ ngang eo/thắt lưng, tay kia thả lỏng tự nhiên, hai chân khép sát đặt song song mềm mại.",
    poseEn:
      "Soft feminine standing pose with a gentle lateral hip lean, one hand resting lightly near her waistband and the other arm relaxed at her side, legs neatly together with relaxed knees.",
  },
  {
    id: "off_axis_relaxed_arms",
    labelVi: "Đứng thả lỏng 2 tay xuôi + xoay mặt nhìn lệch",
    sourceRef: "Image.jfif #8",
    vibeAffinity: "cool_editorial",
    poseVi:
      "Đứng thư giãn hơi nghiêng vai 10°, hai tay buông xuôi tự nhiên dọc vạt áo/túi, đầu quay nhẹ nhìn sang bên tạo cảm giác khoảnh khắc candid tự nhiên không diễn.",
    poseEn:
      "Unforced candid editorial stance with shoulders angled ~10 degrees, both arms hanging naturally along her outfit silhouette, and her head turned slightly off-axis looking softly to the side rather than directly at the lens.",
  },
  {
    id: "crossed_ankle_minimal_winter",
    labelVi: "Vắt chéo cổ chân chữ X nhẹ + vai thả mềm",
    sourceRef: "Image (9).jfif #1 & #4",
    vibeAffinity: "cool_editorial",
    poseVi:
      "Đứng thẳng thanh thoát với một cổ chân đặt vắt chéo nhẹ trước chân trụ tạo đường chân thon dài chữ X mềm mại, hai tay buông tự nhiên hoặc giữ nhẹ quai túi bên hông.",
    poseEn:
      "Minimalist Korean lookbook stance with one ankle lightly crossed in front of the supporting foot for a slender, elongated silhouette; shoulders relaxed and arms hanging naturally (or holding a bag lightly at hip height if present).",
  },
  {
    id: "staggered_toe_pop_stride",
    labelVi: "Bước chân so le nhón nhẹ mũi chân sau",
    sourceRef: "Image (9).jfif #5 & #8",
    vibeAffinity: "natural_pretty",
    poseVi:
      "Hai chân đặt so le một trước một sau, gót chân sau nhón nhẹ tạo cảm giác chuẩn bị bước tới cực tự nhiên, một gối hơi chùng mềm giúp đùi và cẳng chân cong tự nhiên.",
    poseEn:
      "Natural staggered-foot stance with the front foot grounded and the back heel subtly lifted as if mid-step, softening the knee to emphasize realistic thigh-to-calf taper and effortless everyday movement.",
  },

  // === GROUP B: STUDIO CHIC / Y2K / DARK-BALLET (Image (1), (2), (3).jfif) ===
  {
    id: "a_line_long_leg_bag_drop",
    labelVi: "Duỗi 1 chân chữ A sang bên + xách túi buông thấp",
    sourceRef: "Image (1).jfif #3",
    vibeAffinity: "cool_editorial",
    requiresBag: true,
    poseVi:
      "Đẩy trọng tâm lên chân trụ, chân còn lại duỗi thẳng chéo sang một bên tạo góc chữ A kéo dài chân tối đa, một tay xách túi buông thấp ngang đùi, tay kia thả nhẹ dọc hông.",
    poseEn:
      "High-fashion leg-elongating pose: weight anchored on one leg while the other leg extends diagonally out to the side in a sleek A-line angle; one hand holds the handbag low beside her thigh while the opposite arm stays poised along her hip.",
  },
  {
    id: "s_curve_hip_crossed_knee",
    labelVi: "1 tay chống eo chữ S + chân bắt chéo gối",
    sourceRef: "Image (1).jfif #2",
    vibeAffinity: "cool_editorial",
    requiresSkirtOrDress: true,
    poseVi:
      "Một tay chống chắc lên eo đẩy hông tạo đường cong chữ S mềm mại, tay kia buông thẳng dọc đùi; một chân trụ, chân kia vắt chéo nhẹ ngang đầu gối tạo dáng sang chảnh.",
    poseEn:
      "Chic S-curve editorial pose: one hand planted lightly on her waist to accentuate hip contour while the other arm relaxes straight down; front leg crosses softly at the knee over the supporting leg for a sculpted, feminine silhouette.",
  },
  {
    id: "wide_hip_tilt_bag_flare",
    labelVi: "Nghiêng hông mạnh + 1 tay chống hông + xách túi thấp",
    sourceRef: "Image (1).jfif #1",
    vibeAffinity: "cool_editorial",
    requiresBag: true,
    prefersPantsOrShorts: true,
    poseVi:
      "Đứng chân tách chữ A rộng tự tin tôn phom quần, hông đẩy nhẹ sang một bên, một tay chống hông đầy khí chất, tay kia cầm túi xách buông phía trước đùi.",
    poseEn:
      "Confident Y2K chic stance with feet set in a clean wide A-frame (flattering trousers or shorts), hip tilted slightly to one side, one hand resting assertively on her hip while the other hand holds her bag low in front of her thigh.",
  },
  {
    id: "hair_lift_crossed_ankle_bag",
    labelVi: "1 tay nâng nhẹ lọn tóc vai + 1 tay cầm túi + chân bắt chéo",
    sourceRef: "Image (1).jfif #4",
    vibeAffinity: "natural_pretty",
    requiresBag: true,
    poseVi:
      "Một tay đưa lên khẽ nâng/vuốt nhẹ lọn tóc ngang vai, tay kia cầm túi xách thả tự nhiên bên hông; hai chân vắt chéo nhẹ cổ chân tạo dáng tiểu thư duyên dáng.",
    poseEn:
      "Graceful lookbook pose: one hand lifts gently to touch or hold a loose lock of hair at shoulder level while the other hand holds her bag naturally at her side; ankles lightly crossed for an elegant, slender leg line.",
  },
  {
    id: "glasses_temple_touch_bag",
    labelVi: "1 tay chạm nhẹ gọng kính/thái dương + tay kia cầm túi",
    sourceRef: "Image (1).jfif #5 & Image (2).jfif #2",
    vibeAffinity: "cool_editorial",
    requiresGlasses: true,
    requiresBag: true,
    poseVi:
      "Một tay đưa lên đầu ngón tay chạm nhẹ gọng kính gần thái dương, tay kia cầm túi xách buông bên hông; hai gối khép hơi chùng nhẹ tạo nét thanh lịch bí ẩn.",
    poseEn:
      "Smart-chic editorial pose: fingertips of one hand lightly touch the frame of her glasses near her temple while the other hand holds her handbag low at her side; knees gently softened and aligned.",
  },
  {
    id: "pocket_thumb_tuck_bag_low",
    labelVi: "1 tay đặt hờ túi quần trước + tay kia cầm túi buông sau hông",
    sourceRef: "Image (1).jfif #6",
    vibeAffinity: "natural_pretty",
    requiresBag: true,
    prefersPantsOrShorts: true,
    poseVi:
      "Một tay xỏ hờ đầu ngón tay vào mép túi quần trước, tay kia cầm túi xách buông nhẹ phía sau hông; một chân bước nhích nhẹ lên trước tạo dáng tự nhiên phóng khoáng.",
    poseEn:
      "Effortless casual-chic stance: one hand tucks lightly into the front trouser/short pocket edge while the opposite hand holds her handbag casually near the back of her hip; one foot stepped slightly forward.",
  },
  {
    id: "crossed_arms_cool_chic",
    labelVi: "Khoanh tay trước ngực + nghiêng thân nhẹ",
    sourceRef: "Image (2).jfif #1",
    vibeAffinity: "cool_editorial",
    poseVi:
      "Khoanh tay gọn nhẹ trước ngực tôn bờ vai mảnh và phom áo, thân hơi xoay 15°, hai chân đứng khép so le tự nhiên đầy khí chất cool girl.",
    poseEn:
      "Cool minimalist editorial pose with arms folded lightly across the chest, torso turned ~15 degrees to highlight shoulder and waist proportions, legs neatly staggered with natural knee contour.",
  },
  {
    id: "flamingo_back_kick_bag",
    labelVi: "Co gập 1 chân ra sau (flamingo kick) + 1 tay chống eo, 1 tay cầm túi",
    sourceRef: "Image (2).jfif #4",
    vibeAffinity: "natural_pretty",
    requiresBag: true,
    requiresSkirtOrDress: true,
    poseVi:
      "Một chân trụ vững, chân còn lại co gập gối nhẹ nhấc gót lên phía sau cực năng động; một tay chống nhẹ vào eo, tay kia xách túi nhỏ trước đùi.",
    poseEn:
      "Playful dynamic lookbook pose: balanced cleanly on one leg while the other knee bends with the foot kicked playfully up behind her; one hand rests on her waist while the other holds her handbag near her thigh.",
  },
  {
    id: "chain_bag_skirt_pinch_soft_knee",
    labelVi: "Chùng 1 gối nghiêng nhẹ + 1 tay cầm túi, tay kia khẽ nắm vạt váy",
    sourceRef: "Image (2).jfif #6",
    vibeAffinity: "natural_pretty",
    requiresBag: true,
    requiresSkirtOrDress: true,
    poseVi:
      "Đứng nghiêng nhẹ dồn trọng tâm sang một bên, gối trước hơi chùng mềm, một tay xách túi dây buông thấp, đầu ngón tay kia khẽ chạm nâng nhẹ vạt váy.",
    poseEn:
      "Delicate balletcore-inspired pose: gentle weight shift with the front knee softly bent, one hand holding her bag low while the opposite fingertips lightly pinch the outer edge of her skirt hem.",
  },
  {
    id: "front_center_bag_a_stance",
    labelVi: "Hai tay cầm túi nhỏ trước bụng + chân đứng tách chữ A nhẹ",
    sourceRef: "Image (2).jfif #7",
    vibeAffinity: "cool_editorial",
    requiresBag: true,
    poseVi:
      "Hai bàn tay cầm gọn chiếc túi nhỏ đặt ngay phía trước bụng dưới, vai mở thẳng thanh lịch, hai chân đứng tách nhẹ chữ A tạo dáng sang chảnh.",
    poseEn:
      "Refined quiet-luxury stance: both hands neatly hold her small handbag centered in front of her lower waist, shoulders poised, feet set in a subtle balanced A-stance.",
  },
  {
    id: "blazer_hand_waist_bag_step",
    labelVi: "1 tay chống eo khoe phom áo khoác + 1 tay xách túi + bước chân sang bên",
    sourceRef: "Image (2).jfif #8",
    vibeAffinity: "cool_editorial",
    requiresBag: true,
    requiresJacketOrCardigan: true,
    poseVi:
      "Một tay chống eo vén nhẹ phom áo khoác/blazer lộ đường chiết eo, tay kia xách túi buông dọc đùi, một chân bước nhẹ sang ngang đầy khí chất tạp chí.",
    poseEn:
      "Tailored editorial pose: one hand rests on her waist slightly shaping the jacket/blazer silhouette while the other hand carries her bag low; one leg steps slightly out to the side with poised model posture.",
  },
  {
    id: "profile_back_heel_lift_editorial",
    labelVi: "Xoay nghiêng ¾ + nhấc gót chân sau 45° kiểu tạp chí",
    sourceRef: "Image (3).jfif #2 & #9",
    vibeAffinity: "cool_editorial",
    requiresSkirtOrDress: true,
    poseVi:
      "Thân xoay nghiêng ¾ khoe đường cong lưng eo và phom váy, một chân trụ thẳng, chân sau nhấc nhẹ gót lên tạo nét bay bổng high-fashion, mặt quay về ống kính.",
    poseEn:
      "High-fashion three-quarter profile stance: torso angled to showcase waist and skirt silhouette, weight on the front leg while the back foot lifts gracefully behind at a subtle angle, head turning cleanly toward the camera.",
  },
  {
    id: "hair_toss_back_neck_editorial",
    labelVi: "1 tay vén tóc cao sau gáy + đẩy hông nhẹ",
    sourceRef: "Image (3).jfif #7",
    vibeAffinity: "cool_editorial",
    poseVi:
      "Một tay đưa lên vén nhẹ mái tóc dài phía sau gáy tôn đường cổ và xương quai xanh, tay kia thả tự nhiên, hông đẩy nhẹ sang một bên tôn chân dài.",
    poseEn:
      "Alluring editorial pose: one hand reaches up to lightly lift/tousle her hair near the nape of her neck showcasing her collarbone and slim waist, opposite arm relaxed, with a natural hip shift.",
  },

  // === GROUP C: STUDIO SWEET / TIỂU THƯ (Image (8).jfif) ===
  {
    id: "cheek_touch_crossed_back_knee",
    labelVi: "1 tay chạm nhẹ má/cằm + co 1 chân vắt chéo sau gối",
    sourceRef: "Image (8).jfif #3",
    vibeAffinity: "natural_pretty",
    poseVi:
      "Một tay đưa lên khẽ áp/chạm nhẹ vào má hoặc cằm cực dễ thương, tay kia thả mềm tự nhiên; một chân trụ, chân kia hơi co vắt chéo nhẹ phía sau gối.",
    poseEn:
      "Adorable feminine lookbook pose: one hand lifts softly to graze her cheek or chin while the other arm relaxes naturally; standing on one leg with the other foot tucked lightly behind the calf in a sweet playful cross.",
  },
  {
    id: "open_jacket_hem_reveal",
    labelVi: "1 tay vén nhẹ vạt áo khoác khoe lớp áo trong",
    sourceRef: "Image (8).jfif #4",
    vibeAffinity: "natural_pretty",
    requiresJacketOrCardigan: true,
    poseVi:
      "Một tay khẽ nắm vạt áo khoác/cardigan mở nhẹ sang bên để khoe trọn lớp áo mặc trong và vòng eo, tay kia thả lỏng tự nhiên, hai chân đứng so le mảnh mai.",
    poseEn:
      "Charming layering-showcase pose: fingertips of one hand lightly pull open the front edge of her cardigan/jacket to reveal the inner top and waistline, opposite arm relaxed, legs neatly staggered.",
  },
  {
    id: "soft_skirt_flare_both_hands",
    labelVi: "Hai tay mở nhẹ nâng/xòe vạt váy tiểu thư",
    sourceRef: "Image (8).jfif #1 & #2",
    vibeAffinity: "natural_pretty",
    requiresSkirtOrDress: true,
    poseVi:
      "Hai tay thả nhẹ sang hai bên khẽ chạm hoặc nâng nhẹ mép váy xòe tạo độ bồng bềnh mềm mại, hai chân chụm so le hơi nghiêng đầu duyên dáng.",
    poseEn:
      "Sweet princess-style lookbook pose: both hands rest lightly at the outer edges of her flared skirt/dress hem to highlight soft volume, feet neatly placed slightly staggered with graceful poise.",
  },
  {
    id: "hair_clip_crown_touch_sweet",
    labelVi: "1 tay chạm nhẹ kẹp tóc/nơ trên đầu + đứng chụm gối mềm",
    sourceRef: "Image (8).jfif #8",
    vibeAffinity: "natural_pretty",
    poseVi:
      "Một tay đưa lên chạm nhẹ gần mái tóc/kẹp tóc bên thái dương, tay kia buông thả tự nhiên dọc thân; hai chân chụm nhẹ hơi chùng một gối tôn dáng mảnh mai.",
    poseEn:
      "Fresh sweet lookbook pose: one hand lifts gently to touch near her hair/clip at temple height while the other arm hangs softly along her side; legs neatly together with one knee subtly relaxed.",
  },

  // === GROUP D: OUTDOOR / STREET-STYLE CANDID (Image (4), (6), (7).jfif) ===
  {
    id: "outdoor_cap_brim_touch_step",
    labelVi: "1 tay chạm nhẹ vành mũ + 1 tay cầm túi + bước chân street-style",
    sourceRef: "Image (4).jfif",
    vibeAffinity: "cool_editorial",
    requiresHat: true,
    prefersOutdoor: true,
    poseVi:
      "Đứng hơi nghiêng thân trên lối đi ngoài trời, một chân bước nhẹ về trước tôn dáng 1m67; một tay giơ lên chạm nhẹ vành mũ đầy phong cách, tay kia thả thẳng cầm túi xách (nếu có), đầu hơi cúi nhẹ candid.",
    poseEn:
      "Trendy outdoor street-style pose: body slightly angled on the pathway with one foot stepped naturally forward; one hand lifts to lightly touch the brim of her hat/cap while the other arm drops naturally (holding her bag if present), head tilted slightly down in effortless cool candid energy.",
  },
  {
    id: "outdoor_mid_stride_crown_hair_touch",
    labelVi: "Đang bước đi tự nhiên + 1 tay vuốt tóc đỉnh đầu + nhìn lệch candid",
    sourceRef: "Image (6).jfif",
    vibeAffinity: "cool_editorial",
    prefersOutdoor: true,
    poseVi:
      "Bắt khoảnh khắc đang bước đi tự nhiên (chân trước chạm đất, chân sau nhấc nhẹ gót), một tay đưa lên vuốt nhẹ phần tóc đỉnh đầu, tay kia buông tự nhiên cầm túi, ánh mắt nhìn lệch sang bên đầy tự nhiên.",
    poseEn:
      "Candid mid-stride street fashion shot: front foot grounded and back heel lifting naturally in mid-walk, one hand lifted casually to tousle/adjust her hair near the crown while the opposite hand hangs naturally (carrying her bag if present), gazing effortlessly off to the side.",
  },
  {
    id: "outdoor_peace_wave_crossed_leg",
    labelVi: "Giơ 1 tay vẫy/chữ V trẻ trung + chân vắt chéo nghiêng đầu",
    sourceRef: "Image (7).jfif #4",
    vibeAffinity: "natural_pretty",
    prefersOutdoor: true,
    poseVi:
      "Tạo dáng Gen-Z trẻ trung ngoài trời: một tay giơ cao nhẹ vẫy/tạo dáng chữ V đầy sức sống, tay kia cầm túi hoặc thả lỏng bên hông, một chân vắt chéo nhẹ trước chân trụ và nghiêng đầu cười rạng rỡ.",
    poseEn:
      "Lively Gen-Z outdoor lookbook pose: one arm raised playfully in a casual wave or soft peace sign, the other hand relaxed at her side (or holding her bag if present), front leg crossed lightly over the supporting leg with an upbeat tilted head.",
  },
];

export const PHOTO_EXPRESSION_PRESETS: PhotoLookbookExpressionPreset[] = [
  // === Vibe 1: natural_pretty (7 distinct expressions) ===
  {
    id: "nat_warm_closed_smile",
    vibe: "natural_pretty",
    labelVi: "Cười mỉm ấm áp",
    expressionVi:
      "Ánh mắt trong trẻo nhìn thẳng ống kính, nở nụ cười mỉm môi khép dịu dàng đầy sức sống, đầu hơi nghiêng nhẹ 5°.",
    expressionEn:
      "Warm, genuine closed-lip smile with bright friendly eyes looking into the camera and a subtle 5-degree natural head tilt.",
  },
  {
    id: "nat_bright_soft_teeth_smile",
    vibe: "natural_pretty",
    labelVi: "Cười tươi rạng rỡ nhẹ",
    expressionVi:
      "Nụ cười tươi rạng rỡ tự nhiên (hé nhẹ hàm răng duyên dáng, mắt hơi cong biết cười), cảm giác thân thiện như chụp cùng bạn thân.",
    expressionEn:
      "Radiant, natural friendly smile showing a soft hint of teeth with gently crinkling happy eyes — authentic candid warmth, never exaggerated.",
  },
  {
    id: "nat_sweet_head_tilt",
    vibe: "natural_pretty",
    labelVi: "Nghiêng đầu ngọt ngào",
    expressionVi:
      "Đầu nghiêng nhẹ sang một bên 6–8°, môi khép cong nhẹ tự nhiên, ánh mắt long lanh thân thiện nhìn thẳng ống kính.",
    expressionEn:
      "Sweet, natural gaze into the lens with a soft 6–8 degree head tilt and relaxed upturned lips, radiating effortless charm.",
  },
  {
    id: "nat_candid_off_axis_smile",
    vibe: "natural_pretty",
    labelVi: "Candid nhìn lệch mỉm cười",
    expressionVi:
      "Ánh mắt hơi nhìn lệch tự nhiên sang một bên khung hình kèm nụ cười mỉm thư giãn, tạo cảm giác khoảnh khắc đời thực không gượng.",
    expressionEn:
      "Authentic candid lookbook moment: eyes glancing gently off-axis to the side with a relaxed, understated smile and soft expression.",
  },
  {
    id: "nat_soft_parted_lips",
    vibe: "natural_pretty",
    labelVi: "Môi hé nhẹ trong trẻo",
    expressionVi:
      "Gương mặt thả lỏng trong trẻo, đôi mắt mở sáng nhìn thẳng camera, môi hơi hé nhẹ tự nhiên đầy nữ tính kiểu ảnh Hàn Quốc.",
    expressionEn:
      "Fresh, innocent Korean lookbook expression with bright clear eyes looking directly into the camera and softly relaxed, slightly parted lips.",
  },
  {
    id: "nat_dreamy_three_quarter",
    vibe: "natural_pretty",
    labelVi: "Góc mặt ¾ mơ màng dịu dàng",
    expressionVi:
      "Gương mặt hơi xoay ¾ nhìn mơ màng dịu dàng sang góc sáng, khóe môi cong nhẹ thanh thoát đầy nữ tính.",
    expressionEn:
      "Soft three-quarter profile gaze looking gently toward natural daylight with a delicate hint of a smile and serene feminine poise.",
  },
  {
    id: "nat_confident_warm_gaze",
    vibe: "natural_pretty",
    labelVi: "Tự tin dịu dàng",
    expressionVi:
      "Ánh mắt tự tin dịu dàng nhìn thẳng camera, gương mặt thả lỏng tự nhiên với nét cười nhẹ nơi khóe môi.",
    expressionEn:
      "Calm, approachable confidence with direct soft eye contact and a hint of warmth at the corners of her mouth.",
  },

  // === Vibe 2: cool_editorial (7 distinct expressions) ===
  {
    id: "cool_seoul_calm",
    vibe: "cool_editorial",
    labelVi: "Điềm tĩnh kiểu Seoul",
    expressionVi:
      "Thần thái tạp chí Seoul điềm tĩnh, ánh mắt sắc nét nhìn thẳng ống kính, môi thư giãn khép hờ tự nhiên đầy khí chất.",
    expressionEn:
      "Poised Seoul-editorial gaze directly into the camera, calm confident eyes, and relaxed closed lips with refined minimalist chic.",
  },
  {
    id: "cool_slight_chin_lift",
    vibe: "cool_editorial",
    labelVi: "Nâng cằm nhẹ sang chảnh",
    expressionVi:
      "Cằm hơi nâng nhẹ 3–5°, ánh mắt nhìn thẳng đầy cuốn hút và tự tin, biểu cảm lạnh nhẹ sang chảnh.",
    expressionEn:
      "Subtle 3–5 degree chin lift with steady, magnetic eye contact and a cool, effortless high-fashion expression.",
  },
  {
    id: "cool_chin_down_upward_gaze",
    vibe: "cool_editorial",
    labelVi: "Cúi đầu nhẹ mắt liếc lên sắc sảo",
    expressionVi:
      "Đầu hơi cúi nhẹ 5°, ánh mắt liếc thẳng lên ống kính đầy sắc sảo và bí ẩn, môi khép thư giãn đậm chất Y2K chic.",
    expressionEn:
      "Subtle 5-degree downward chin tilt with intense, poised eyes gazing up into the lens and relaxed neutral lips — sleek Y2K editorial allure.",
  },
  {
    id: "cool_three_quarter_glance",
    vibe: "cool_editorial",
    labelVi: "Góc mặt ¾ liếc lạnh nhẹ",
    expressionVi:
      "Gương mặt hơi nghiêng nhẹ ¾ rồi liếc mắt về phía ống kính đầy chiều sâu, môi thư giãn tự nhiên kiểu lookbook Hàn.",
    expressionEn:
      "Three-quarter facial angle with eyes turning coolly back toward the lens, soft relaxed lips, effortless Korean magazine allure.",
  },
  {
    id: "cool_off_axis_candid",
    vibe: "cool_editorial",
    labelVi: "Nhìn lệch lạnh tự nhiên (Street Candid)",
    expressionVi:
      "Ánh mắt nhìn lệch tự nhiên sang bên (không nhìn thẳng camera), gương mặt điềm tĩnh lạnh nhẹ kiểu ảnh street-style chụp vội.",
    expressionEn:
      "Effortless street-style candid expression: looking calmly off to the side away from the lens with a cool, unbothered jawline and natural poise.",
  },
  {
    id: "cool_effortless_aloof",
    vibe: "cool_editorial",
    labelVi: "Lạnh mơ màng không đơ",
    expressionVi:
      "Biểu cảm điềm đạm tự nhiên, ánh mắt hơi thả mơ màng sang chảnh nhìn thẳng camera, thần thái high-fashion nhưng vẫn rất mềm mại.",
    expressionEn:
      "Understated, slightly dreamy cool-girl editorial expression with soft focused eyes and relaxed jawline — chic and natural, never stiff or blank.",
  },
  {
    id: "cool_subtle_smirk",
    vibe: "cool_editorial",
    labelVi: "Khóe môi nhếch nhẹ tự tin",
    expressionVi:
      "Ánh mắt sắc sảo nhìn thẳng ống kính kèm nét tự tin cực nhẹ nơi khóe môi, tạo điểm nhấn thu hút cho ảnh lướt TikTok.",
    expressionEn:
      "Sharp, poised eye contact with a barely-there confident curve at the lips — modern, chic, and magnetic for still fashion photography.",
  },
];

const HAS_BAG_RE =
  /\b(bag|handbag|tote|crossbody|clutch|purse|satchel|backpack|túi|balo)\b/i;
const NO_BAG_RE =
  /\b(no\s+(?:hand)?bag|without\s+(?:a\s+)?bag|không\s+(?:có\s+)?túi)\b/i;
const HAS_HAT_RE =
  /\b(hat|cap|beret|beanie|bucket\s*hat|fedora|mũ|nón)\b/i;
const HAS_GLASSES_RE =
  /\b(glasses|eyeglasses|sunglasses|eyewear|shades|kính)\b/i;
const HAS_JACKET_RE =
  /\b(jacket|blazer|cardigan|coat|trench|outerwear|áo\s*khoác|khoác\s*ngoài)\b/i;
const HAS_SKIRT_DRESS_RE =
  /\b(skirt|dress|mini\s*skirt|midi\s*skirt|váy|đầm|chân\s*váy)\b/i;
const HAS_PANTS_SHORTS_RE =
  /\b(shorts?|pants?|trousers?|jeans?|denim|slacks|quần)\b/i;

export interface AssignedPhotoLookDirection {
  pose: PhotoLookbookPosePreset;
  expression: PhotoLookbookExpressionPreset;
}

/**
 * Deterministically assigns distinct, outfit-compatible still-photo poses & expressions
 * across all Looks in a Photo Carousel campaign (0 tokens, zero duplicate poses, zero hallucinated accessories).
 */
export function assignPhotoDirectionForLook(params: {
  lookIndex: number;
  outfitText: string;
  vibe: PhotoLookbookVibe;
  isOutdoor: boolean;
  usedPoseIds?: Set<string>;
}): AssignedPhotoLookDirection {
  const text = params.outfitText || "";
  const hasBag = HAS_BAG_RE.test(text) && !NO_BAG_RE.test(text);
  const hasHat = HAS_HAT_RE.test(text);
  const hasGlasses = HAS_GLASSES_RE.test(text);
  const hasJacket = HAS_JACKET_RE.test(text);
  const isSkirtOrDress = HAS_SKIRT_DRESS_RE.test(text);
  const isPantsOrShorts = HAS_PANTS_SHORTS_RE.test(text);

  const eligiblePoses = PHOTO_POSE_PRESETS.filter((p) => {
    if (p.requiresBag && !hasBag) return false;
    if (p.requiresHat && !hasHat) return false;
    if (p.requiresGlasses && !hasGlasses) return false;
    if (p.requiresJacketOrCardigan && !hasJacket) return false;
    if (p.requiresSkirtOrDress && !isSkirtOrDress) return false;
    return true;
  });

  // Score poses by vibe + outfit/accessory + indoor/outdoor affinity
  const scored = eligiblePoses
    .map((p, idx) => {
      let score = 0;
      if (p.vibeAffinity === params.vibe) score += 4;
      if (p.requiresHat && hasHat) score += 4;
      if (p.requiresGlasses && hasGlasses) score += 3;
      if (p.requiresJacketOrCardigan && hasJacket) score += 3;
      if (p.requiresBag && hasBag) score += 2;
      if (p.requiresSkirtOrDress && isSkirtOrDress) score += 2;
      if (p.prefersPantsOrShorts && isPantsOrShorts) score += 2;
      if (p.prefersOutdoor && params.isOutdoor) score += 4;
      if (p.prefersOutdoor && !params.isOutdoor) score -= 5;
      if (params.usedPoseIds?.has(p.id)) score -= 30;
      return { pose: p, score, idx };
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return (
        ((a.idx + params.lookIndex * 3) % eligiblePoses.length) -
        ((b.idx + params.lookIndex * 3) % eligiblePoses.length)
      );
    });

  const chosenPose =
    scored[0]?.pose ??
    PHOTO_POSE_PRESETS[params.lookIndex % PHOTO_POSE_PRESETS.length];
  params.usedPoseIds?.add(chosenPose.id);

  const vibeExpressions = PHOTO_EXPRESSION_PRESETS.filter(
    (e) => e.vibe === params.vibe
  );
  const chosenExpr =
    vibeExpressions[params.lookIndex % vibeExpressions.length] ??
    PHOTO_EXPRESSION_PRESETS[0];

  return { pose: chosenPose, expression: chosenExpr };
}

export function buildPhotoLookbookPromptDirective(params: {
  vibe: PhotoLookbookVibe;
  poseEn: string;
  expressionEn: string;
}): string {
  const vibeLabel =
    params.vibe === "cool_editorial"
      ? "Cool / Chic Seoul Editorial"
      : "Natural Pretty Candid KOC";
  return [
    `STILL PHOTO LOOKBOOK MODE (TIKTOK PHOTO CAROUSEL — NOT A VIDEO START-FRAME · VIBE: ${vibeLabel}):`,
    `- Editorial Pose (Flattering & Natural): ${params.poseEn}`,
    `- Expression & Eye Gaze: ${params.expressionEn}`,
    `- Still-Photo Polish: Prioritize flattering, natural human body language, graceful weight distribution, natural inner-thigh taper & realistic knee/calf contours, realistic fabric drape, and lively eye contact suitable for a standalone swipeable TikTok fashion photo (do NOT freeze into a stiff symmetrical passport/mannequin stance).`,
  ].join("\n");
}
