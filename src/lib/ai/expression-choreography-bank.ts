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
    id: "EXP_EYES_CLOSED_BREEZE_BLISS",
    labelVi: "Mắt nhắm nhẹ hưởng thụ nắng/gió, mỉm cười an yên",
    enDirective:
      "gently closes both eyes for a serene second soaking in the breeze and sunlight with a soft peaceful smile, then opens eyes warmly",
    mouthTone: "shy_pursed",
    vibes: ["coquette", "editorial_chic", "school_active"],
    allowedTemplates: ALL_LOOKBOOK_TEMPLATES,
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  {
    id: "EXP_SCENIC_GAZE_TURN_SMILE",
    labelVi: "Mắt nhìn về phía khung cảnh rồi quay sang cười tươi",
    enDirective:
      "gazes admiringly out toward the surrounding scenery with relaxed lips, then turns smoothly back to camera with a bright genuine smile",
    mouthTone: "open_smile",
    vibes: ["coquette", "editorial_chic", "school_active"],
    allowedTemplates: ALL_LOOKBOOK_TEMPLATES,
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  {
    id: "EXP_JOYFUL_OVER_SHOULDER_SMILE",
    labelVi: "Ngoảnh mặt lại nhìn camera bật cười tươi rạng rỡ",
    enDirective:
      "glances back brightly over her shoulder straight into the lens with a radiant carefree open-tooth smile and sparkling eyes",
    mouthTone: "open_smile",
    vibes: ["coquette", "school_active", "editorial_chic"],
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
  // --- TRENDING DYNAMIC LOOKBOOK & TRAVEL VLOG ACTIONS ---
  {
    id: "ACT_WALK_BAG_SWING_SCENIC",
    labelVi: "Bước đi tự nhiên, 1 tay cầm túi đung đưa + 1 tay đánh tự do nhìn cảnh",
    enDirective:
      "walks forward with an effortless natural stride, one hand swinging her handbag gently in rhythm while the free arm swings naturally at her side, eyes taking in the scenery",
    axis: "body_legs",
    vibes: ["coquette", "editorial_chic", "school_active"],
    categories: ALL_CATEGORIES,
    allowedTemplates: ["indoor_haul_detail", "doorway_walk_editorial"],
    allowedDeliveryModes: NON_TALKING_MODES,
    requiredPropRegex: /túi|bag|tote|satchel|crossbody|clutch|ví|purse/i,
  },
  {
    id: "ACT_WALK_FREE_STRIDE_SCENIC",
    labelVi: "Bước đi tự nhiên thả lỏng tay theo nhịp, mắt nhìn về phía cảnh",
    enDirective:
      "walks smoothly along the path with relaxed rhythmic arm swing and natural tall stride, glancing out toward the scenery before shifting weight into a poised stop",
    axis: "body_legs",
    vibes: ["coquette", "editorial_chic", "school_active"],
    categories: ALL_CATEGORIES,
    allowedTemplates: ["indoor_haul_detail", "doorway_walk_editorial"],
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  {
    id: "ACT_SKIRT_HEM_LIGHT_RUN_GLANCE",
    labelVi: "Tay cầm góc váy chạy nhẹ một đoạn rồi ngoảnh mặt lại cười tươi",
    enDirective:
      "pinches the flowing skirt hem lightly with one hand and jogs playfully a few light steps forward, then slows and turns her head back over her shoulder with a bright carefree smile",
    axis: "body_legs",
    vibes: ["coquette", "school_active"],
    categories: ["dress", "clothing"],
    allowedTemplates: ["indoor_haul_detail", "doorway_walk_editorial"],
    allowedDeliveryModes: NON_TALKING_MODES,
    requiredPropRegex: /váy|đầm|skirt|dress|boho|maxi|voan|ruffle|tầng/i,
  },
  {
    id: "ACT_BACK_SILHOUETTE_WALK_TURN",
    labelVi: "Bóng lưng bước đi khoe phom sau rồi ngoái đầu lại cười chốt",
    enDirective:
      "walks calmly away for 2–3 steps showing the full back silhouette and flowing fabric movement, then pivots her torso half-back looking warmly over her shoulder at the camera",
    axis: "body_legs",
    vibes: ["coquette", "editorial_chic", "school_active"],
    categories: ALL_CATEGORIES,
    allowedTemplates: ["indoor_haul_detail", "doorway_walk_editorial"],
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  {
    id: "ACT_SIDE_STEP_BOOT_SHOWCASE",
    labelVi: "Chân bước sang ngang (sidestep) nhún nhẹ khoe form quần & giày/bốt",
    enDirective:
      "takes a crisp stylish side-step laterally and pops one toe/heel slightly forward in rhythm to clearly showcase the trousers/skirt drape and boots/shoes",
    axis: "body_legs",
    vibes: ["school_active", "editorial_chic", "coquette"],
    categories: ALL_CATEGORIES,
    allowedTemplates: ALL_LOOKBOOK_TEMPLATES,
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  {
    id: "ACT_ARMS_WIDE_OPEN_BREEZE",
    labelVi: "Dang ngang 2 tay hai bên đón gió & hưởng thụ không khí",
    enDirective:
      "opens both arms gracefully out to the sides with relaxed palms welcoming the fresh breeze, leaning slightly back in carefree joy as her hair and clothes catch the wind",
    axis: "hands_props",
    vibes: ["coquette", "school_active", "editorial_chic"],
    categories: ALL_CATEGORIES,
    allowedTemplates: ["indoor_haul_detail", "paper_doll_match_cut"],
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  {
    id: "ACT_HEAD_TILT_HAND_TO_SKY",
    labelVi: "Đầu nghiêng nhẹ, 1 tay giơ lên phía bầu trời tự nhiên",
    enDirective:
      "tilts her head gently to one side and lifts one slender arm naturally upward toward the sky/sunlight with soft open fingers as if shading her eyes or catching the sun",
    axis: "hands_props",
    vibes: ["coquette", "editorial_chic", "school_active"],
    categories: ALL_CATEGORIES,
    allowedTemplates: ALL_LOOKBOOK_TEMPLATES,
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  {
    id: "ACT_GROOVE_HIP_HEAD_BEAT",
    labelVi: "Lắc hông, lắc đầu & nhịp tay kiểu nhảy nhẹ theo beat nhạc",
    enDirective:
      "grooves playfully in rhythm to the beat with a light rhythmic hip sway, subtle head-bob, and bouncy relaxed hand/wrist accents like a candid TikTok mini-dance",
    axis: "body_legs",
    vibes: ["school_active", "coquette"],
    categories: ALL_CATEGORIES,
    allowedTemplates: ALL_LOOKBOOK_TEMPLATES,
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  {
    id: "ACT_HAND_ON_HIP_POWER_POSE",
    labelVi: "Tay chống hông tự tin đánh hông rõ khoe eo",
    enDirective:
      "places one hand firmly yet gracefully on her hip with a clear confident hip-pop and relaxed asymmetric shoulder line highlighting her slim waist",
    axis: "hands_props",
    vibes: ["editorial_chic", "school_active", "coquette"],
    categories: ALL_CATEGORIES,
    allowedTemplates: ALL_LOOKBOOK_TEMPLATES,
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  {
    id: "ACT_ARMS_CROSSED_CHIC_POSE",
    labelVi: "Khoanh tay trước ngực tạo dáng cá tính editorial",
    enDirective:
      "folds her arms naturally across her midriff/chest in an effortless chic editorial stance, shifting weight onto one leg with a poised chin-up angle",
    axis: "hands_props",
    vibes: ["editorial_chic", "school_active"],
    categories: ALL_CATEGORIES,
    allowedTemplates: ALL_LOOKBOOK_TEMPLATES,
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  {
    id: "ACT_HANDS_BEHIND_BACK_SWAY",
    labelVi: "Chắp tay sau lưng nghiêng người dịu dàng e ấp",
    enDirective:
      "clasps both hands lightly behind her lower back, leaning slightly forward with a gentle playful heel bounce and soft shoulder sway",
    axis: "hands_props",
    vibes: ["coquette", "school_active"],
    categories: ALL_CATEGORIES,
    allowedTemplates: ALL_LOOKBOOK_TEMPLATES,
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  {
    id: "ACT_HOLD_SUNGLASSES_STYLISH",
    labelVi: "1 tay cầm/chỉnh kính mát tự nhiên sành điệu",
    enDirective:
      "raises one hand with relaxed thumb and index finger to lightly hold or adjust her sunglasses rim/temple with effortless fashion-editorial flair",
    axis: "hands_props",
    vibes: ["editorial_chic", "school_active", "coquette"],
    categories: ALL_CATEGORIES,
    allowedTemplates: ALL_LOOKBOOK_TEMPLATES,
    allowedDeliveryModes: NON_TALKING_MODES,
    requiredPropRegex: /kính|glass|sunglass|shade/i,
  },
  {
    id: "ACT_BRUSH_WIND_HAIR_STRANDS",
    labelVi: "Tay vuốt nhẹ những lọn tóc đang bay trong gió",
    enDirective:
      "gently sweeps wind-blown strands of long black hair back behind her ear with soft fingertips while keeping her face completely unobstructed",
    axis: "hands_props",
    vibes: ["coquette", "editorial_chic", "school_active"],
    categories: ALL_CATEGORIES,
    allowedTemplates: ALL_LOOKBOOK_TEMPLATES,
    allowedDeliveryModes: NON_TALKING_MODES,
  },
  {
    id: "ACT_TWIRL_FLOWING_HAIR_SKIRT",
    labelVi: "Xoay người mượt mà để tóc dài & vạt váy xoay bồng bềnh",
    enDirective:
      "executes a smooth graceful twirl so her long jet-black hair and flowing garment/skirt billow naturally in the air with realistic momentum before settling toward camera",
    axis: "body_legs",
    vibes: ["coquette", "editorial_chic", "school_active"],
    categories: ALL_CATEGORIES,
    allowedTemplates: ["indoor_haul_detail", "paper_doll_match_cut"],
    allowedDeliveryModes: NON_TALKING_MODES,
  },
];

export interface AssignedSceneChoreography {
  sceneNumber: number;
  isIntro?: boolean;
  openingExpression: ExpressionBankItem;
  peakExpression: ExpressionBankItem;
  primaryAction: ActionBankItem;
  secondaryAction: ActionBankItem | null;
  /** Third distinct closing action for 8s 3-beat clips (keeping pacing brisk & lively) */
  closingAction?: ActionBankItem | null;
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
  /** True when outdoor full-body Lookbook (avoids eye-distorting wink on distant faces) */
  isOutdoor?: boolean;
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

  const OUTDOOR_UNNATURAL_EXP_IDS = new Set([
    "EXP_PLAYFUL_WINK",
    "EXP_SINGLE_CHEEK_PUFF",
    "EXP_TINY_LIP_POUT",
    "EXP_SHARP_SQUINT_CHIN_TILT",
  ]);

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
        (opts.allowMicroFace || !e.isMicroFace) &&
        !(params.isOutdoor && OUTDOOR_UNNATURAL_EXP_IDS.has(e.id))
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

    // Outdoor full-body shots MUST disable robotic anatomical micro-face cues so expressions stay natural & candid
    const allowMicroFace = params.isOutdoor
      ? false
      : Boolean(sc.isIntro) ||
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

    // 8s clips (indoor_haul_detail) get a 3rd distinct closing action so all 3 beats (~2.6s each) feel lively and never slow
    const closingAct =
      !sc.isIntro && scope === "indoor_haul_detail"
        ? pickAction({
            deliveryMode: effectiveMode,
            vibe,
            outfitText,
            preferredAxis:
              secondaryAct?.axis === "body_legs" ? "hands_props" : "body_legs",
            avoidIds: new Set(
              [primaryAct.id, secondaryAct?.id].filter((x): x is string =>
                Boolean(x)
              )
            ),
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
      closingAction: closingAct,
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
      // 8s clip = 3 crisp, real-time lively beats (~2.6s each) with natural candid expression progression (NO slow-motion)
      const beat2Action = a.secondaryAction
        ? `${a.secondaryAction.enDirective} (${a.secondaryAction.id})`
        : "natural brisk twirl with wind-blown hair and flowing fabric momentum";
      const beat3Action = a.closingAction
        ? `${a.closingAction.enDirective} (${a.closingAction.id})`
        : "confident hand-on-hip pose with a bright genuine smile at the camera";
      return `- SC-0${a.sceneNumber} [8s · 3 REAL-TIME LIVELY BEATS — NO SLOW-MOTION]: [0.0-2.6s Beat 1 Opening — matches Start Frame] ${a.openingExpression.enDirective} + ${a.primaryAction.enDirective} (${a.primaryAction.id}) -> [2.6-5.4s Beat 2 Mid-Peak Motion at brisk everyday pace] ${beat2Action} -> [5.4-8.0s Beat 3 Closing Pose & Natural Reaction] ${a.peakExpression.enDirective} + ${beat3Action}.`;
    }
    return `- SC-0${a.sceneNumber}: Opening Expression (${a.openingExpression.id}): ${a.openingExpression.enDirective} -> Peak Expression (${a.peakExpression.id}): ${a.peakExpression.enDirective} | Primary Action (${a.primaryAction.id}): ${a.primaryAction.enDirective}${secStr}.`;
  });

  return `=== ASSIGNED RANDOMIZED NON-REPEATING EXPRESSION & ACTION PLAN (100% REAL-TIME CANDID IPHONE REALISM) ===
PRIORITY RULE: Every movement and expression MUST run at crisp real-time 1.0x everyday human speed (STRICTLY NO slow-motion, NO floaty "graceful/delicate" AI gliding, NO robotic anatomical face micro-scripting like "lip corners lift first"). Keep expressions genuinely candid as if filmed by a friend on an iPhone (2–3 natural reactions that flow logically from her movement and surroundings).
Reflect each scene's distinct starting pose & opening expression directly in BOTH its \`imagePrompt\` (so Start Frames are already varied!) AND its \`veoVideoPrompt\`. NEVER repeat the same movement or expression across scenes:
${rows.join("\n")}`;
}
