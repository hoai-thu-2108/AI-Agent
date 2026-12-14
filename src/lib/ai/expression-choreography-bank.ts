import type {
  DeliveryMode,
  LookbookTemplateId,
  ProductCategory,
} from "@/types/agent";

export type ChoreographyAxis = "hands_props" | "body_legs" | "face_head";
export type MouthTone =
  | "open_smile"
  | "editorial_cool"
  | "shy_pursed"
  | "playful_pout_wink"
  | "smirk";
export type OutfitVibe =
  | "coquette"
  | "school_active"
  | "editorial_chic"
  | "ugc_review";

export interface ExpressionBankItem {
  id: string;
  labelVi: string;
  enDirective: string;
  mouthTone: MouthTone;
  vibes: OutfitVibe[];
  /** True for subtle close-up/medium psychological reactions (avoid standalone on distant full-body Paper-Doll) */
  isMicroFace?: boolean;
  allowedTemplates: Array<LookbookTemplateId | "review">;
  allowedDeliveryModes: DeliveryMode[];
}

export interface ActionBankItem {
  id: string;
  labelVi: string;
  enDirective: string;
  axis: ChoreographyAxis;
  vibes: OutfitVibe[];
  categories: ProductCategory[];
  allowedTemplates: Array<LookbookTemplateId | "review">;
  allowedDeliveryModes: DeliveryMode[];
  /** Optional regex matched against outfit name/visual lock; when set, only drawn if prop/garment exists */
  requiredPropRegex?: RegExp;
}

const ALL_LOOKBOOK_TEMPLATES: Array<LookbookTemplateId | "review"> = [
  "paper_doll_match_cut",
  "doorway_walk_editorial",
  "indoor_haul_detail",
  "review",
];

const ALL_DELIVERY_MODES: DeliveryMode[] = [
  "visual_music_only",
  "voiceover_broll",
  "veo_talking_head",
];

const NON_TALKING_MODES: DeliveryMode[] = [
  "visual_music_only",
  "voiceover_broll",
];

const ALL_CATEGORIES: ProductCategory[] = ["dress", "clothing", "footwear"];

/**
 * Unified KOC Expression Bank (>20 items):
 * Merges Kho A (ANTI_AI_EXPRESSIVE_BANK) + 7 Situational Psychological Reactions + Kho B (39 Refs) + Part 9 Extensions.
 */
export const UNIFIED_EXPRESSION_BANK: ExpressionBankItem[] = [
  {
    id: "EXP_MIRROR_GLANCE_OPEN_SMILE",
    labelVi: "Liếc ngắm gương tưởng tượng rồi cười hé răng tự nhiên",
    enDirective:
      "glances ~25° sideways as if checking herself in a fitting mirror, then turns eyes warmly to camera with a soft effortless open-tooth smile",
    mouthTone: "open_smile",
    vibes: ["coquette", "school_active", "ugc_review"],
    allowedTemplates: ALL_LOOKBOOK_TEMPLATES,
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  {
    id: "EXP_EDITORIAL_PARTED_LIPS",
    labelVi: "Thần thái lạnh sang editorial, môi hơi hé thả lỏng",
    enDirective:
      "poised cool chic editorial gaze with relaxed slightly parted lips and calm natural blink, zero forced grin",
    mouthTone: "editorial_cool",
    vibes: ["editorial_chic", "coquette"],
    allowedTemplates: ALL_LOOKBOOK_TEMPLATES,
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  {
    id: "EXP_PLAYFUL_WINK",
    labelVi: "Nháy 1 mắt tinh nghịch kèm nghiêng đầu",
    enDirective:
      "playful quick single-eye wink paired with a lively 7-degree head tilt and bright mischievous smile",
    mouthTone: "playful_pout_wink",
    vibes: ["coquette", "school_active"],
    allowedTemplates: ALL_LOOKBOOK_TEMPLATES,
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  {
    id: "EXP_TINY_LIP_POUT",
    labelVi: "Bĩu môi / chu mỏ nhẹ tinh nghịch",
    enDirective:
      "cute playful tiny lip-pout (chu-mo) with bright eyes and a slight sideways head tilt",
    mouthTone: "playful_pout_wink",
    vibes: ["coquette", "school_active"],
    allowedTemplates: ALL_LOOKBOOK_TEMPLATES,
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  {
    id: "EXP_SHY_LOWER_LIP_PRESS",
    labelVi: "Cắn nhẹ môi dưới thoáng qua / mím môi e ấp",
    enDirective:
      "bashful soft lower-lip press with gentle crescent eye-smile warmth, feminine coquette charm",
    mouthTone: "shy_pursed",
    vibes: ["coquette"],
    allowedTemplates: ALL_LOOKBOOK_TEMPLATES,
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  {
    id: "EXP_CONFIDENT_CHIN_UP_SMIRK",
    labelVi: "Hếch nhẹ cằm 6° cười nhếch mép tự tin",
    enDirective:
      "confident 6-degree chin-up tilt looking slightly down toward lens with a sleek half-smirk",
    mouthTone: "smirk",
    vibes: ["editorial_chic", "school_active"],
    allowedTemplates: ALL_LOOKBOOK_TEMPLATES,
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  {
    id: "EXP_SIDE_EYE_BRIGHT_SMILE",
    labelVi: "Liếc chéo tinh nghịch rồi bật cười tươi",
    enDirective:
      "playful side-eye glance to the right followed by a bright radiant open-tooth smile directly at camera",
    mouthTone: "open_smile",
    vibes: ["school_active", "coquette"],
    allowedTemplates: ALL_LOOKBOOK_TEMPLATES,
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  {
    id: "EXP_SINGLE_CHEEK_PUFF",
    labelVi: "Phồng nhẹ 1 bên má tinh nghịch",
    enDirective:
      "tiny playful single-cheek puff with sparkling eyes and a cute rhythmic chin-nod",
    mouthTone: "playful_pout_wink",
    vibes: ["coquette", "school_active"],
    allowedTemplates: ALL_LOOKBOOK_TEMPLATES,
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  {
    id: "EXP_NOSE_SCRUNCH_SMILE",
    labelVi: "Nhăn nhẹ sống mũi cười tinh nghịch (ref-16)",
    enDirective:
      "cute bunny nose-scrunch smile with crinkling eye corners and a slight brow lift",
    mouthTone: "open_smile",
    vibes: ["coquette", "school_active", "ugc_review"],
    allowedTemplates: ALL_LOOKBOOK_TEMPLATES,
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  {
    id: "EXP_DREAMY_OFF_CAMERA_LOCK",
    labelVi: "Ánh mắt mơ màng nhìn xa rồi khóa mắt cười chốt (ref-04, 23)",
    enDirective:
      "serene dreamy off-camera gaze with relaxed lips, then smoothly locking eyes with the lens in a warm genuine smile",
    mouthTone: "shy_pursed",
    vibes: ["coquette", "editorial_chic"],
    allowedTemplates: ALL_LOOKBOOK_TEMPLATES,
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  {
    id: "EXP_TWO_EXTREMES_SHIFT",
    labelVi: "2 thái cực thần thái: lạnh sang ↔ cười tít mắt (ref-37)",
    enDirective:
      "distinct two-contrast shift from sleek high-fashion cool neutrality into a warm crescent eye-smile",
    mouthTone: "editorial_cool",
    vibes: ["editorial_chic", "school_active"],
    allowedTemplates: ALL_LOOKBOOK_TEMPLATES,
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  {
    id: "EXP_THINKING_GLANCE_CONFIDENT",
    labelVi: "Đảo mắt nhẹ lên góc trên suy tư rồi chốt ánh mắt tự tin",
    enDirective:
      "brief upward thinking glance with natural double-blink before snapping into a bright confident camera gaze",
    mouthTone: "smirk",
    vibes: ["school_active", "ugc_review"],
    allowedTemplates: ALL_LOOKBOOK_TEMPLATES,
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  {
    id: "EXP_EYE_CLOSE_ENJOY",
    labelVi: "Nhắm mắt thư giãn thoáng qua tận hưởng khoảnh khắc",
    enDirective:
      "brief serene eye-close savoring the outfit sway, then opening bright lively eyes with a gentle pursed smile",
    mouthTone: "shy_pursed",
    vibes: ["coquette", "editorial_chic"],
    allowedTemplates: ALL_LOOKBOOK_TEMPLATES,
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  {
    id: "EXP_SHARP_SQUINT_CHIN_TILT",
    labelVi: "Nhíu mắt sắc sảo + nghiêng cằm bắt nhịp (ref-11, 18)",
    enDirective:
      "subtle sharp focus squint with angled chin tilt and poised editorial half-smirk on the beat",
    mouthTone: "smirk",
    vibes: ["editorial_chic", "school_active"],
    allowedTemplates: ALL_LOOKBOOK_TEMPLATES,
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  // --- 7 Situational Psychological Reactions (best on close-up / medium / Review / ref-41 / Intro) ---
  {
    id: "EXP_PSY_CONSIDERING",
    labelVi: "Đang cân nhắc phom/chi tiết trước gương",
    enDirective:
      "lowers gaze to garment detail, draws inner eyebrows slightly together with a gentle head tilt, then relaxes brows while holding focus",
    mouthTone: "editorial_cool",
    vibes: ["ugc_review", "editorial_chic"],
    isMicroFace: true,
    allowedTemplates: ["indoor_haul_detail", "review"],
    allowedDeliveryModes: ALL_DELIVERY_MODES,
  },
  {
    id: "EXP_PSY_DISCOVERED_DETAIL",
    labelVi: "Vừa phát hiện chi tiết hay (cúc/túi/đường may)",
    enDirective:
      "eyes pause on a garment detail, eyebrows lift subtly with lips slightly parting in pleasant surprise, then looks up at camera with a brightened expression",
    mouthTone: "open_smile",
    vibes: ["ugc_review", "coquette", "school_active"],
    isMicroFace: true,
    allowedTemplates: ["indoor_haul_detail", "review"],
    allowedDeliveryModes: ALL_DELIVERY_MODES,
  },
  {
    id: "EXP_PSY_QUIET_SATISFACTION",
    labelVi: "Hài lòng nhẹ sau khi chỉnh đồ",
    enDirective:
      "softly exhales, drops shoulders comfortably with a tiny satisfied nod and relaxed gentle smile",
    mouthTone: "shy_pursed",
    vibes: ["ugc_review", "coquette", "editorial_chic"],
    isMicroFace: true,
    allowedTemplates: ["doorway_walk_editorial", "indoor_haul_detail", "review"],
    allowedDeliveryModes: ALL_DELIVERY_MODES,
  },
  {
    id: "EXP_PSY_SMILE_THEN_SOFTEN",
    labelVi: "Cười bắt mắt cam rồi tự dịu xuống",
    enDirective:
      "lip corners lift first followed by cheeks catching the camera's eye, then the smile gently softens as her gaze shifts back to the outfit",
    mouthTone: "shy_pursed",
    vibes: ["ugc_review", "coquette", "editorial_chic"],
    isMicroFace: true,
    allowedTemplates: ["doorway_walk_editorial", "indoor_haul_detail", "review"],
    allowedDeliveryModes: ALL_DELIVERY_MODES,
  },
  {
    id: "EXP_PSY_HESITANT_HONEST",
    labelVi: "Chưa ưng / còn phân vân (anti-hype review thật)",
    enDirective:
      "brief thoughtful lip press while tilting head to re-examine the fit honestly, then releases lips to neutral calm gaze",
    mouthTone: "editorial_cool",
    vibes: ["ugc_review"],
    isMicroFace: true,
    allowedTemplates: ["review"],
    allowedDeliveryModes: ALL_DELIVERY_MODES,
  },
  {
    id: "EXP_PSY_BRIEF_DISTRACTION",
    labelVi: "Thoáng mất tập trung ngoài khung rồi quay lại",
    enDirective:
      "eyes flick briefly off-camera first with head turning slightly after, then smoothly returns relaxed eye contact to lens",
    mouthTone: "open_smile",
    vibes: ["ugc_review", "school_active", "coquette"],
    isMicroFace: true,
    allowedTemplates: ["indoor_haul_detail", "review"],
    allowedDeliveryModes: ALL_DELIVERY_MODES,
  },
  {
    id: "EXP_PSY_NOSE_SCRUNCH_PONDER",
    labelVi: "Nhăn mũi nhẹ khi phân vân cách phối",
    enDirective:
      "tiny thoughtful nose-scrunch with slight head tilt and relaxed neutral mouth while considering styling, then eases back to the outfit",
    mouthTone: "playful_pout_wink",
    vibes: ["ugc_review", "coquette"],
    isMicroFace: true,
    allowedTemplates: ["indoor_haul_detail", "review"],
    allowedDeliveryModes: ALL_DELIVERY_MODES,
  },
];

/**
 * Unified KOC Action & Micro-Action Bank (>25 items):
 * Merges Kho A + Kho B (39 Refs) + 8 Natural Transition Movements + Part 9 Full-Body Dynamics.
 */
export const UNIFIED_ACTION_BANK: ActionBankItem[] = [
  // --- Full-body & Legs/Hips (High-visibility on 9:16 Paper-Doll & Lookbook) ---
  {
    id: "ACT_SKIRT_HEM_LIFT_FLOAT",
    labelVi: "Nâng nhẹ 2 bên mép váy xòe/bèo rồi thả rơi tự nhiên",
    enDirective:
      "thumb and index fingers lightly pinch both outer edges of the ruffled/pleated skirt hem, lifting slightly and letting the fabric float down with natural gravity (keeping exact hemline length locked)",
    axis: "body_legs",
    vibes: ["coquette", "school_active"],
    categories: ["dress", "clothing"],
    allowedTemplates: ALL_LOOKBOOK_TEMPLATES,
    allowedDeliveryModes: NON_TALKING_MODES,
    requiredPropRegex: /dress|skirt|váy|ruffle|pleated|tiered|bèo|xếp ly/i,
  },
  {
    id: "ACT_GENTLE_HIP_SWAY",
    labelVi: "Lắc nhẹ hông trái–phải 1 nhịp mềm làm tung tà váy",
    enDirective:
      "gentle rhythmic left-to-right hip sway staying centered on the floor axis so the skirt layers sway naturally with soft inertia",
    axis: "body_legs",
    vibes: ["coquette", "school_active", "editorial_chic"],
    categories: ALL_CATEGORIES,
    allowedTemplates: ALL_LOOKBOOK_TEMPLATES,
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  {
    id: "ACT_TOE_POINT_HEEL_TAP",
    labelVi: "Đưa nhẹ mũi chân ra trước / gõ gót giày khoe tất & giày",
    enDirective:
      "extends one foot slightly forward with a crisp playful toe-point and soft heel-tap on the walnut floor to spotlight the socks and footwear",
    axis: "body_legs",
    vibes: ["school_active", "coquette", "editorial_chic"],
    categories: ALL_CATEGORIES,
    allowedTemplates: ALL_LOOKBOOK_TEMPLATES,
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  {
    id: "ACT_PLAYFUL_FORWARD_LEAN",
    labelVi: "Nghiêng nhẹ thân trên về phía ống kính ~10° rồi thu về",
    enDirective:
      "playful ~10-degree forward lean from the waist toward the lens creating lively 3D depth, then easing smoothly upright",
    axis: "body_legs",
    vibes: ["coquette", "school_active"],
    categories: ALL_CATEGORIES,
    allowedTemplates: ALL_LOOKBOOK_TEMPLATES,
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  {
    id: "ACT_COQUETTE_INWARD_KNEE_TILT",
    labelVi: "Co nhẹ 1 gối xoay nhẹ mũi chân vào trong kiểu coquette",
    enDirective:
      "softly shifts weight onto one leg while tilting the opposite knee slightly inward with a cute poised toe-angle",
    axis: "body_legs",
    vibes: ["coquette", "school_active"],
    categories: ALL_CATEGORIES,
    allowedTemplates: ["paper_doll_match_cut", "indoor_haul_detail", "review"],
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  {
    id: "ACT_PIVOT_CROSS_STEP",
    labelVi: "Bước chéo 1 chân lên trước kiểu pivot tôn chân dài 1m67",
    enDirective:
      "graceful in-place catwalk cross-step putting one foot neatly ahead of the other to elongate her 167cm leg line",
    axis: "body_legs",
    vibes: ["editorial_chic", "coquette"],
    categories: ALL_CATEGORIES,
    allowedTemplates: ALL_LOOKBOOK_TEMPLATES,
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  {
    id: "ACT_SIDE_HEEL_LIFT_BACK",
    labelVi: "Nhấc co nhẹ 1 gót chân ra sau khoe đế giày (ref-07, 21)",
    enDirective:
      "playful slight single-heel lift backward revealing the shoe silhouette and chunky sole while balancing effortlessly",
    axis: "body_legs",
    vibes: ["coquette", "school_active"],
    categories: ALL_CATEGORIES,
    allowedTemplates: ["paper_doll_match_cut", "indoor_haul_detail", "review"],
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  {
    id: "ACT_TURN_35_OVER_SHOULDER",
    labelVi: "Xoay góc 3/4 (35–50°) ngoái đầu cười qua vai (ref-04, 12)",
    enDirective:
      "smooth controlled 40-degree 3/4 body turn keeping hemline 100% locked while glancing playfully back over her shoulder toward camera",
    axis: "body_legs",
    vibes: ["editorial_chic", "coquette"],
    categories: ALL_CATEGORIES,
    allowedTemplates: ALL_LOOKBOOK_TEMPLATES,
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  {
    id: "ACT_SHOULDER_BEAT_GROOVE",
    labelVi: "Nhún vai luân phiên nhẹ bắt beat + gật cằm (ref-09, 29)",
    enDirective:
      "subtle alternating shoulder bounce paired with a crisp micro chin-nod on the beat, relaxed and slightly asymmetric",
    axis: "body_legs",
    vibes: ["school_active", "coquette"],
    categories: ALL_CATEGORIES,
    allowedTemplates: ["paper_doll_match_cut", "indoor_haul_detail", "review"],
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  {
    id: "ACT_ARMS_OPEN_30_SILHOUETTE",
    labelVi: "Dang nhẹ 2 tay 30° tạo khoảng hở eo khoe phom (ref-02, 15)",
    enDirective:
      "gently opens both arms ~30 degrees away from her slender waist to clearly reveal the bodice cinch and outfit silhouette",
    axis: "body_legs",
    vibes: ["editorial_chic", "school_active", "coquette"],
    categories: ["dress", "clothing"],
    allowedTemplates: ALL_LOOKBOOK_TEMPLATES,
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  {
    id: "ACT_STEP_AND_SETTLE",
    labelVi: "Bước xong đặt chân trụ mới ổn định dáng",
    enDirective:
      "plants her leading foot smoothly, transfers weight onto the standing leg as the trailing foot adjusts half a step, settling with soft knees and relaxed arms",
    axis: "body_legs",
    vibes: ["editorial_chic", "coquette", "school_active", "ugc_review"],
    categories: ALL_CATEGORIES,
    allowedTemplates: ["doorway_walk_editorial", "indoor_haul_detail", "review"],
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  {
    id: "ACT_TURN_WHEN_CALLED",
    labelVi: "Quay lại khi được gọi (mắt liếc → đầu quay → vai xoay)",
    enDirective:
      "eyes glance toward camera first, head follows smoothly, then shoulders rotate into a poised 3/4 stance",
    axis: "face_head",
    vibes: ["editorial_chic", "coquette", "ugc_review"],
    categories: ALL_CATEGORIES,
    allowedTemplates: ["doorway_walk_editorial", "indoor_haul_detail", "review"],
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  // --- Hands, Hair & Props ---
  {
    id: "ACT_ADJUST_THEN_RELEASE",
    labelVi: "Chỉnh nhẹ cổ áo/quai túi/vạt váy rồi buông tay tự nhiên",
    enDirective:
      "lightly adjusts her collar, strap, or garment edge once with flexible curved fingers, glances briefly to check, then lets her hand drop naturally to her side",
    axis: "hands_props",
    vibes: ["coquette", "school_active", "editorial_chic", "ugc_review"],
    categories: ["dress", "clothing"],
    allowedTemplates: ALL_LOOKBOOK_TEMPLATES,
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  {
    id: "ACT_SWEEP_HAIR_ONE_SHOULDER",
    labelVi: "Vén hết tóc dài sang 1 bên vai khoe cổ áo/xương quai xanh (ref-23)",
    enDirective:
      "gracefully sweeps her long jet-black hair over one shoulder with flexible fingers to reveal the neckline and collarbones",
    axis: "hands_props",
    vibes: ["coquette", "editorial_chic"],
    categories: ["dress", "clothing"],
    allowedTemplates: ALL_LOOKBOOK_TEMPLATES,
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  {
    id: "ACT_TUCK_HAIR_BEHIND_EAR",
    labelVi: "Vén lọn tóc mai qua tai kèm nghiêng đầu nhẹ (ref-04, 05, 20)",
    enDirective:
      "delicately tucks a loose strand of hair behind her ear with soft curved fingers while tilting her head slightly",
    axis: "hands_props",
    vibes: ["coquette", "ugc_review", "editorial_chic"],
    categories: ALL_CATEGORIES,
    allowedTemplates: ALL_LOOKBOOK_TEMPLATES,
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  {
    id: "ACT_TOUCH_HAIR_OR_JEWELRY",
    labelVi: "Đầu ngón tay chạm nhẹ phụ kiện tóc / dây chuyền / khuyên tai",
    enDirective:
      "fingertips lightly brush her hair clip, floral hairpin, or necklace pendant, drawing subtle viewer attention to the accessories",
    axis: "hands_props",
    vibes: ["coquette", "editorial_chic"],
    categories: ["dress", "clothing"],
    allowedTemplates: ALL_LOOKBOOK_TEMPLATES,
    allowedDeliveryModes: NON_TALKING_MODES,
    requiredPropRegex: /hair|flower|floral|clip|bow|ribbon|necklace|choker|earring|hoa|kẹp|nơ|vòng cổ/i,
  },
  {
    id: "ACT_HANDS_BEHIND_BACK_LEAN",
    labelVi: "Vòng 2 tay nhẹ ra sau lưng kèm hơi nghiêng người ngây thơ",
    enDirective:
      "loosely clasps both hands behind her back while leaning slightly forward with youthful schoolgirl charm",
    axis: "hands_props",
    vibes: ["school_active", "coquette"],
    categories: ["dress", "clothing"],
    allowedTemplates: ["paper_doll_match_cut", "indoor_haul_detail", "review"],
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  {
    id: "ACT_HIP_HAND_WAIST_GAP",
    labelVi: "Chống nhẹ 1 tay lên hông tạo khoảng hở eo (ref-02, 15)",
    enDirective:
      "rests one hand lightly on her slim hip with relaxed fingers creating a flattering waist gap while the other arm hangs softly",
    axis: "hands_props",
    vibes: ["editorial_chic", "school_active"],
    categories: ALL_CATEGORIES,
    allowedTemplates: ALL_LOOKBOOK_TEMPLATES,
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  {
    id: "ACT_BAG_FOREARM_SWAY",
    labelVi: "Kẹp quai túi khuỷu tay / cầm dây túi đung đưa nhẹ",
    enDirective:
      "lightly holds or hooks the bag strap over her forearm/hand with relaxed fingers, letting the bag sway subtly with her weight shift",
    axis: "hands_props",
    vibes: ["editorial_chic", "coquette", "school_active"],
    categories: ALL_CATEGORIES,
    allowedTemplates: ALL_LOOKBOOK_TEMPLATES,
    allowedDeliveryModes: NON_TALKING_MODES,
    requiredPropRegex: /bag|handbag|backpack|crossbody|plush|túi|balo|gấu/i,
  },
  {
    id: "ACT_INDEX_TAP_CHIN_FLOWER",
    labelVi: "Đặt nhẹ ngón trỏ dưới cằm hoặc pose hoa nở chạm má (ref-16)",
    enDirective:
      "lightly taps her index fingertip near her cheek/chin in a cute relaxed framing gesture with soft curved fingers",
    axis: "hands_props",
    vibes: ["coquette", "school_active"],
    categories: ALL_CATEGORIES,
    allowedTemplates: ["paper_doll_match_cut", "indoor_haul_detail", "review"],
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  {
    id: "ACT_POINT_UP_TEXT_CUE",
    labelVi: "Giơ ngón trỏ chỉ nhẹ lên vị trí chữ dịp mặc (ref-02, 17)",
    enDirective:
      "raises one hand smoothly to point lightly upward toward the top-frame occasion text with relaxed natural fingers, then lowers smoothly",
    axis: "hands_props",
    vibes: ["school_active", "ugc_review"],
    categories: ALL_CATEGORIES,
    allowedTemplates: ["paper_doll_match_cut", "review"],
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  {
    id: "ACT_ADJUST_SUNGLASSES",
    labelVi: "Đẩy nhẹ gọng kính mát (ref-04, 05)",
    enDirective:
      "thumb and index finger lightly touch and adjust her sunglasses temple with poised effortless style",
    axis: "hands_props",
    vibes: ["editorial_chic", "school_active"],
    categories: ALL_CATEGORIES,
    allowedTemplates: ALL_LOOKBOOK_TEMPLATES,
    allowedDeliveryModes: NON_TALKING_MODES,
    requiredPropRegex: /sunglass|eyewear|glasses|kính/i,
  },
  {
    id: "ACT_WARM_WAVE_OR_AIRKISS",
    labelVi: "Vẫy tay chào nhẹ hoặc hôn gió chốt clip (ref-04, 07)",
    enDirective:
      "offers a warm gentle mini-wave near shoulder height with soft flexible fingers to close the look warmly",
    axis: "hands_props",
    vibes: ["coquette", "school_active", "ugc_review"],
    categories: ALL_CATEGORIES,
    allowedTemplates: ALL_LOOKBOOK_TEMPLATES,
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  // --- Review / Seated / Longer-Clip Specialized Transitions ---
  {
    id: "ACT_SWAP_HAND_HOLDING_BAG",
    labelVi: "Đổi tay khi cầm túi để tay kia rảnh chỉnh tóc/vạt áo",
    enDirective:
      "smoothly transfers the handbag strap securely to her receiving hand before freeing the other hand to lightly smooth her hair or hem",
    axis: "hands_props",
    vibes: ["editorial_chic", "ugc_review"],
    categories: ALL_CATEGORIES,
    allowedTemplates: ["indoor_haul_detail", "review"],
    allowedDeliveryModes: NON_TALKING_MODES,
    requiredPropRegex: /bag|handbag|crossbody|túi/i,
  },
  {
    id: "ACT_PAUSE_INSPECT_SEAM",
    labelVi: "Dừng giữa chừng khi vuốt vải để nhìn kỹ đường may/ren",
    enDirective:
      "glides fingertips along the fabric, pauses right on a seam or lace detail to inspect closely, touches once more, then releases gently",
    axis: "hands_props",
    vibes: ["ugc_review", "editorial_chic", "coquette"],
    categories: ["dress", "clothing"],
    allowedTemplates: ["indoor_haul_detail", "review"],
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  {
    id: "ACT_SEATED_HEM_SETTLE",
    labelVi: "Tự chỉnh tư thế & vuốt gấu váy khi ngồi thử phom (ref-24)",
    enDirective:
      "shifts slightly into a comfortable seated posture, settles both feet naturally, and lightly smooths the skirt/trouser fabric over her lap",
    axis: "body_legs",
    vibes: ["ugc_review", "coquette", "editorial_chic"],
    categories: ALL_CATEGORIES,
    allowedTemplates: ["review"],
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  {
    id: "ACT_TALKING_HAND_BELOW_CHIN",
    labelVi: "Cử chỉ tay mở nhẹ dưới cằm khi nói (khóa lip-sync)",
    enDirective:
      "opens one relaxed palm gently below chin height near the lower frame edge to emphasize her point while speaking, never crossing in front of her mouth, then lowers cleanly at sentence end",
    axis: "hands_props",
    vibes: ["ugc_review"],
    categories: ALL_CATEGORIES,
    allowedTemplates: ["review"],
    allowedDeliveryModes: ["veo_talking_head"],
  },
];

export interface AssignedSceneChoreography {
  sceneNumber: number;
  isIntro?: boolean;
  openingExpression: ExpressionBankItem;
  peakExpression: ExpressionBankItem;
  primaryAction: ActionBankItem;
  secondaryAction: ActionBankItem | null;
}

function inferVibeFromText(text: string): OutfitVibe {
  const lower = text.toLowerCase();
  if (/corset|blazer|sang|tiệc|editorial|chic|tối|off-the-shoulder|trễ vai|coat|trench/.test(lower)) {
    return "editorial_chic";
  }
  if (/học|school|polo|thun|t-shirt|năng động|sporty|balo|backpack|sneaker|pleated|xếp ly/.test(lower)) {
    return "school_active";
  }
  return "coquette";
}

function seededOrRandomRng(seed?: number): () => number {
  if (typeof seed !== "number") {
    return () => Math.random();
  }
  // Simple deterministic LCG when a test passes an explicit seed
  let state = (Math.abs(Math.floor(seed)) || 1) % 2147483647;
  return () => {
    state = (state * 48271) % 2147483647;
    return (state - 1) / 2147483646;
  };
}

function shuffleWithRng<T>(items: T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Deterministic-when-seeded, truly randomized-in-production "draw-without-replacement"
 * choreography planner (Part 10.2 & 10.3).
 * Uses Fisher-Yates shuffle on every new campaign so consecutive campaigns with the same
 * Look count never repeat the same sequence of poses or expressions, while keeping every
 * movement natural, unhurried, and 100% human (zero theatrical/robotic AI feel).
 */
export function assignCampaignChoreographyPlan(params: {
  templateId?: LookbookTemplateId | null;
  deliveryMode: DeliveryMode;
  category: ProductCategory;
  scenes: Array<{
    sceneNumber: number;
    isIntro?: boolean;
    speakingMode?: "veo_lip_sync" | "silent_broll";
    outfitText?: string;
    isCloseOrMedium?: boolean;
  }>;
  seed?: number;
}): AssignedSceneChoreography[] {
  const scope: LookbookTemplateId | "review" = params.templateId ?? "review";
  const rng = seededOrRandomRng(params.seed);
  const shuffledExpressions = shuffleWithRng(UNIFIED_EXPRESSION_BANK, rng);
  const shuffledActions = shuffleWithRng(UNIFIED_ACTION_BANK, rng);

  const usedOpeningExpIds = new Set<string>();
  const usedPeakExpIds = new Set<string>();
  const usedActIds = new Set<string>();
  const assignments: AssignedSceneChoreography[] = [];

  let prevAxis: ChoreographyAxis | null = null;
  let prevPeakMouth: MouthTone | null = null;

  const pickExpression = (opts: {
    role: "opening" | "peak";
    deliveryMode: DeliveryMode;
    vibe: OutfitVibe;
    allowMicroFace: boolean;
    avoidMouthTones: MouthTone[];
    avoidIds?: Set<string>;
  }): ExpressionBankItem => {
    const basePool = shuffledExpressions.filter(
      (e) =>
        e.allowedTemplates.includes(scope) &&
        e.allowedDeliveryModes.includes(opts.deliveryMode) &&
        (opts.allowMicroFace || !e.isMicroFace)
    );
    const safePool =
      basePool.length > 0
        ? basePool
        : shuffledExpressions.filter((e) => !e.isMicroFace);

    const roleUsedSet = opts.role === "peak" ? usedPeakExpIds : usedOpeningExpIds;
    const isFreshForBoth = (e: ExpressionBankItem) =>
      !usedPeakExpIds.has(e.id) &&
      !usedOpeningExpIds.has(e.id) &&
      !(opts.avoidIds && opts.avoidIds.has(e.id));
    const isFreshForRole = (e: ExpressionBankItem) =>
      !roleUsedSet.has(e.id) && !(opts.avoidIds && opts.avoidIds.has(e.id));

    const tier1 = safePool.filter(
      (e) =>
        isFreshForBoth(e) &&
        e.vibes.includes(opts.vibe) &&
        !opts.avoidMouthTones.includes(e.mouthTone)
    );
    const tier2 = safePool.filter(
      (e) => isFreshForBoth(e) && !opts.avoidMouthTones.includes(e.mouthTone)
    );
    const tier3 = safePool.filter(
      (e) => isFreshForRole(e) && !opts.avoidMouthTones.includes(e.mouthTone)
    );
    const tier4 = safePool.filter((e) => isFreshForRole(e));
    const tier5 = safePool.filter(
      (e) =>
        !opts.avoidMouthTones.includes(e.mouthTone) &&
        !(opts.avoidIds && opts.avoidIds.has(e.id))
    );

    const chosenPool =
      tier1.length > 0
        ? tier1
        : tier2.length > 0
          ? tier2
          : tier3.length > 0
            ? tier3
            : tier4.length > 0
              ? tier4
              : tier5.length > 0
                ? tier5
                : safePool;

    const picked = chosenPool[0] ?? safePool[0];
    roleUsedSet.add(picked.id);
    return picked;
  };

  const pickAction = (opts: {
    deliveryMode: DeliveryMode;
    vibe: OutfitVibe;
    outfitText: string;
    preferredAxis: ChoreographyAxis | null;
    avoidIds?: Set<string>;
  }): ActionBankItem => {
    const basePool = shuffledActions.filter(
      (a) =>
        a.allowedTemplates.includes(scope) &&
        a.allowedDeliveryModes.includes(opts.deliveryMode) &&
        a.categories.includes(params.category) &&
        (!a.requiredPropRegex || a.requiredPropRegex.test(opts.outfitText))
    );
    const safePool =
      basePool.length > 0
        ? basePool
        : shuffledActions.filter(
            (a) =>
              a.allowedDeliveryModes.includes(opts.deliveryMode) &&
              !a.requiredPropRegex
          );

    const unused = safePool.filter(
      (a) => !usedActIds.has(a.id) && !(opts.avoidIds && opts.avoidIds.has(a.id))
    );

    const tier1 = unused.filter(
      (a) =>
        (!opts.preferredAxis || a.axis === opts.preferredAxis) &&
        a.vibes.includes(opts.vibe)
    );
    const tier2 = unused.filter(
      (a) => !opts.preferredAxis || a.axis === opts.preferredAxis
    );
    const tier3 = unused;
    const tier4 = safePool.filter(
      (a) => !(opts.avoidIds && opts.avoidIds.has(a.id))
    );

    const chosenPool =
      tier1.length > 0
        ? tier1
        : tier2.length > 0
          ? tier2
          : tier3.length > 0
            ? tier3
            : tier4.length > 0
              ? tier4
              : safePool;

    const picked = chosenPool[0] ?? safePool[0];
    usedActIds.add(picked.id);
    return picked;
  };

  params.scenes.forEach((sc, idx) => {
    const outfitText = sc.outfitText || "";
    const effectiveMode: DeliveryMode =
      params.deliveryMode === "veo_talking_head" && sc.speakingMode === "veo_lip_sync"
        ? "veo_talking_head"
        : params.deliveryMode === "veo_talking_head"
          ? "voiceover_broll"
          : params.deliveryMode;

    const vibe: OutfitVibe =
      scope === "review" ? "ugc_review" : inferVibeFromText(outfitText);

    const allowMicroFace =
      Boolean(sc.isIntro) ||
      Boolean(sc.isCloseOrMedium) ||
      scope === "review" ||
      scope === "indoor_haul_detail" ||
      effectiveMode === "veo_talking_head";

    // Alternate primary action axis between consecutive Looks
    const preferredAxis: ChoreographyAxis | null =
      effectiveMode === "veo_talking_head"
        ? "hands_props"
        : prevAxis === "hands_props"
          ? "body_legs"
          : prevAxis === "body_legs"
            ? "hands_props"
            : idx % 2 === 0
              ? "body_legs"
              : "hands_props";

    const openingExp = pickExpression({
      role: "opening",
      deliveryMode: effectiveMode,
      vibe,
      allowMicroFace,
      avoidMouthTones: prevPeakMouth ? [prevPeakMouth] : [],
    });

    const peakExp = pickExpression({
      role: "peak",
      deliveryMode: effectiveMode,
      vibe,
      allowMicroFace,
      avoidMouthTones: prevPeakMouth
        ? [openingExp.mouthTone, prevPeakMouth]
        : [openingExp.mouthTone],
      avoidIds: new Set([openingExp.id]),
    });

    const primaryAct = pickAction({
      deliveryMode: effectiveMode,
      vibe,
      outfitText,
      preferredAxis,
    });

    const needsSecondary =
      !sc.isIntro &&
      (scope === "doorway_walk_editorial" ||
        scope === "indoor_haul_detail" ||
        scope === "paper_doll_match_cut");

    const secondaryAct = needsSecondary
      ? pickAction({
          deliveryMode: effectiveMode,
          vibe,
          outfitText,
          preferredAxis:
            primaryAct.axis === "body_legs" ? "hands_props" : "body_legs",
          avoidIds: new Set([primaryAct.id]),
        })
      : null;

    prevAxis = primaryAct.axis;
    prevPeakMouth = peakExp.mouthTone;

    assignments.push({
      sceneNumber: sc.sceneNumber,
      isIntro: sc.isIntro,
      openingExpression: openingExp,
      peakExpression: peakExp,
      primaryAction: primaryAct,
      secondaryAction: secondaryAct,
    });
  });

  return assignments;
}

/**
 * Formats the pre-assigned non-repeating choreography table into a compact directive block
 * for Agent 03 (`lookbook/route.ts` and `creative-director.ts`).
 */
export function formatAssignedChoreographyPromptBlock(
  assignments: AssignedSceneChoreography[],
  templateId?: LookbookTemplateId | null,
  introStyle?: "arm_bundle" | "rack_touch" | null
): string {
  if (assignments.length === 0) return "";
  const isPaperDoll = templateId === "paper_doll_match_cut";
  const isHaulDetail = templateId === "indoor_haul_detail";
  let lookCounter = 0;

  const rows = assignments.map((a) => {
    if (a.isIntro) {
      const introMotion =
        introStyle === "rack_touch"
          ? "Wearing cozy home pajamas (bare face), one hand rests lightly along the hanging garments on the A-frame rack while the free arm bends smoothly up to waist/chest level and sweeps gracefully outward to the side with soft relaxed fingers presenting the outfits"
          : "Wearing cozy home pajamas (bare face), one forearm carries the draped outfit bundle while the free arm starts relaxed, bends smoothly up to align horizontally with the draped clothes, then sweeps gracefully outward in a soft arc to the side with relaxed fingers presenting the outfits";
      return `- SC-0${a.sceneNumber} [INTRO — PAJAMA HOME LOOK + ARM-SWEEP REVEAL]: ${introMotion} | Opening (${a.openingExpression.id}): ${a.openingExpression.enDirective} -> Closing (${a.peakExpression.id}): ${a.peakExpression.enDirective}.`;
    }
    lookCounter += 1;
    const secStr = a.secondaryAction
      ? ` | Supporting Action (${a.secondaryAction.id}): ${a.secondaryAction.enDirective}`
      : "";
    if (isPaperDoll) {
      return `- SC-0${a.sceneNumber}: [0.0-1.7s Opening] ${a.openingExpression.enDirective}${a.secondaryAction ? ` + ${a.secondaryAction.enDirective}` : ""} -> [1.7-3.5s Contrast Peak] ${a.peakExpression.enDirective} + PRIMARY FULL-BODY ACTION (${a.primaryAction.id}): ${a.primaryAction.enDirective} -> [3.5-4.0s] Smooth settle for cut.`;
    }
    if (isHaulDetail) {
      // 3 distinct variations (% 3) so up to 3 Looks in ref-41 NEVER repeat identical 360-spin + step-in
      const variantIdx = (lookCounter - 1) % 3;
      const midVariation =
        variantIdx === 0
          ? "fluid 360-degree turn with soft natural hair movement"
          : variantIdx === 1
            ? "poised 3/4 side-angle silhouette turn glancing playfully back over shoulder (NO full 360 spin)"
            : "gentle hip sway sweeping long hair over one shoulder to reveal neckline/collarbones (NO 360 spin)";
      const closeVariation =
        variantIdx === 0
          ? "relaxed 1-step Self-Zoom closer to lens lightly grazing sleeve/fabric texture"
          : variantIdx === 1
            ? "slight playful forward lean + natural toe-point/skirt drape reveal showcasing full outfit & footwear"
            : "subtle confident step-in pausing fingertips on waistline/accessory detail with warm eye contact";
      return `- SC-0${a.sceneNumber}: [0.0-2.8s] ${a.openingExpression.enDirective} + ${a.primaryAction.enDirective} -> [2.8-5.5s] ${midVariation} -> [5.5-8.0s] ${a.peakExpression.enDirective} + ${closeVariation}${secStr}.`;
    }
    return `- SC-0${a.sceneNumber}: Opening Expression (${a.openingExpression.id}): ${a.openingExpression.enDirective} -> Peak Expression (${a.peakExpression.id}): ${a.peakExpression.enDirective} | Primary Action (${a.primaryAction.id}): ${a.primaryAction.enDirective}${secStr}.`;
  });

  return `=== ASSIGNED RANDOMIZED NON-REPEATING EXPRESSION & ACTION PLAN (100% NATURAL HUMAN REALISM FIRST) ===
PRIORITY RULE: Every pose, gaze transition, and hand motion MUST look genuinely candid, unhurried, and 100% real-human (slight natural asymmetry, relaxed wrists/shoulders, eyes moving slightly before head turns — NEVER stiff, theatrical, or robotic AI acting).
Reflect each scene's distinct starting pose & opening expression directly in BOTH its \`imagePrompt\` (so Start Frames are already varied!) AND its \`veoVideoPrompt\`. NEVER repeat the same movement or expression across scenes:
${rows.join("\n")}`;
}
