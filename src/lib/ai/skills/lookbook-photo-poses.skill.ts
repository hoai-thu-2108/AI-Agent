import type { PhotoLookbookVibe } from "@/types/agent";

export interface PhotoLookbookPosePreset {
  id: string;
  labelVi: string;
  /** Requirements/affinity so poses never hallucinate non-existent accessories */
  requiresBag?: boolean;
  requiresSkirtOrDress?: boolean;
  prefersPantsOrShorts?: boolean;
  prefersOutdoor?: boolean;
  /** Vietnamese action description shown in Step 2 Storyboard */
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
      "Cười mỉm ấm áp, ánh mắt trong trẻo, nghiêng đầu nhẹ & candid đầy sức sống",
  },
  {
    id: "cool_editorial",
    labelVi: "Cool / Chic Editorial",
    shortDescVi:
      "Thần thái tạp chí Seoul, ánh mắt sắc nét điềm tĩnh, góc mặt ¾ sang chảnh",
  },
];

/**
 * Curated 0-token Still-Photo Pose Bank for KOC Xu (1m67 / 48kg).
 * Designed to be easily extended/refined with real user reference lookbook photos.
 */
export const PHOTO_POSE_PRESETS: PhotoLookbookPosePreset[] = [
  {
    id: "contrapposto_bag_soft_step",
    labelVi: "Bước chân nhẹ + cầm túi",
    requiresBag: true,
    poseVi:
      "Đứng contrapposto dồn trọng tâm nhẹ sang chân sau, mũi chân trước hơi bước nhẹ hướng về ống kính tôn dáng 1m67, một tay cầm/kẹp quai túi tự nhiên, tay còn lại thả mềm chạm nhẹ vạt áo hoặc hông.",
    poseEn:
      "Natural editorial contrapposto stance: weight relaxed onto the back leg with the front foot stepped slightly forward toward the lens to elongate her 167cm silhouette and show natural inner-thigh taper; one hand effortlessly holds/secures the bag strap while the other arm relaxes naturally near her hip or garment edge.",
  },
  {
    id: "three_quarter_hip_bag",
    labelVi: "Nghiêng hông 15° khoe túi & eo",
    requiresBag: true,
    poseVi:
      "Xoay nhẹ thân người khoảng 15°, hông hơi đẩy nhẹ sang một bên tạo đường cong tự nhiên, một tay giữ túi xách ngang đùi/eo, tay kia đưa nhẹ gần tóc hoặc cổ áo.",
    poseEn:
      "Effortless 15-degree angled editorial stance with a gentle hip shift creating a graceful silhouette; one hand holds the bag naturally at hip/thigh height while the free hand rests lightly near her collarbone, scarf, or loose hair strands, knees softly relaxed.",
  },
  {
    id: "skirt_soft_knee_hair_touch",
    labelVi: "Chùng gối nhẹ + chạm đuôi tóc",
    requiresSkirtOrDress: true,
    poseVi:
      "Đứng thư giãn hơi chùng nhẹ một gối tạo đường cong cẳng chân mảnh tự nhiên, một tay đưa nhẹ vuốt/chạm hờ lọn tóc gần vai, tay kia thả tự nhiên dọc thân tôn phom váy.",
    poseEn:
      "Graceful feminine lookbook pose with one knee softly bent in a relaxed contrapposto to highlight natural leg taper and skirt drape; one hand gently grazes a lock of hair near her shoulder while the opposite arm hangs relaxed along the skirt silhouette.",
  },
  {
    id: "skirt_gentle_hem_pinch",
    labelVi: "Nghiêng vai + chạm nhẹ vạt váy",
    requiresSkirtOrDress: true,
    poseVi:
      "Nghiêng nhẹ bờ vai 10°, hai chân đặt hơi so le tạo dáng thon gọn, đầu ngón tay khẽ chạm nhẹ mép váy/áo tạo cảm giác mềm mại sống động.",
    poseEn:
      "Soft editorial stance with shoulders angled ~10 degrees and feet slightly staggered for a natural long-legged look; fingertips lightly touch the edge of her skirt or hem to accentuate fabric texture and movement without looking staged.",
  },
  {
    id: "v_step_pocket_chic",
    labelVi: "Bước chữ V tôn chân + tay hờ eo/túi",
    prefersPantsOrShorts: true,
    poseVi:
      "Bước chân chữ V nhẹ (một chân nhích lên nửa bước tôn đôi chân dài 1m67), một tay đặt hờ lên eo hoặc mép túi quần/áo khoác, vai thả lỏng tự nhiên.",
    poseEn:
      "Chic full-body fashion pose with one foot stepped half a step forward in a subtle V-angle to elongate her 167cm legs naturally; one hand rests casually at her waist or garment pocket edge while the other arm stays relaxed at her side.",
  },
  {
    id: "relaxed_collar_touch",
    labelVi: "Đứng thả lỏng + chạm nhẹ cổ áo/khăn",
    poseVi:
      "Đứng tự nhiên hơi nghiêng trọng tâm sang chân trái, một tay đưa nhẹ chạm gần cổ áo/khăn/khóa kéo, tay kia thả lỏng tự nhiên, tổng thể nhẹ nhàng như ảnh chụp candid.",
    poseEn:
      "Unforced candid lookbook stance with weight shifted gently onto one leg and a relaxed shoulder line; one hand lightly touches near her neckline, collar, or outer knit layer while the other hand relaxes naturally at her side.",
  },
  {
    id: "outdoor_candid_turn_back",
    labelVi: "Xoay ¾ vai + ngoái nhìn ống kính",
    prefersOutdoor: true,
    poseVi:
      "Thân người hơi xoay ¾ như đang dạo bước tự nhiên rồi quay mặt nhìn về ống kính, bước chân nhẹ nhàng tôn toàn bộ phom trang phục giữa khung cảnh.",
    poseEn:
      "Natural street-style candid pose: body angled three-quarters mid-stroll with one foot gently ahead, torso and head turning smoothly back toward the camera lens so the full outfit silhouette and natural leg contour read cleanly.",
  },
  {
    id: "poised_crossed_ankle_light",
    labelVi: "Chân đặt so le mảnh + hai tay trước eo",
    poseVi:
      "Đứng thanh lịch với một chân đặt hơi chéo nhẹ phía trước mũi chân kia (tạo dáng mảnh mai), hai bàn tay đặt nhẹ tự nhiên phía trước eo hoặc giữ nhẹ quai túi.",
    poseEn:
      "Refined Korean lookbook standing pose with one foot placed lightly ahead and slightly angled to create a slim, natural leg silhouette; hands rest softly near the front of her waist (or lightly holding the bag strap if present) with zero stiffness.",
  },
  {
    id: "casual_lean_relaxed",
    labelVi: "Thả lỏng vai + tay đan nhẹ",
    poseVi:
      "Đứng tự nhiên hai chân hơi tách nhẹ thoải mái, một gối thả mềm, hai tay buông tự nhiên hoặc một tay khẽ chỉnh ống tay áo, tạo cảm giác gần gũi đời thường.",
    poseEn:
      "Effortless everyday OOTD stance with feet comfortably spaced, one knee subtly softened, and one hand casually grazing her opposite wrist or sleeve cuff — authentic raw candid energy rather than a stiff catalog pose.",
  },
  {
    id: "editorial_shoulder_angle",
    labelVi: "Nghiêng vai tạp chí + dồn trọng tâm",
    poseVi:
      "Hơi xoay vai 15–20° về một phía, dồn trọng tâm vào chân sau để chân trước vươn nhẹ tôn tỷ lệ 1m67, hai tay buông lệch bất đối xứng cực tự nhiên.",
    poseEn:
      "Clean Seoul-editorial stance with shoulders turned 15–20 degrees, weight anchored on the back leg while the front leg extends slightly forward for authentic 167cm proportions, and asymmetric relaxed arms.",
  },
];

export const PHOTO_EXPRESSION_PRESETS: PhotoLookbookExpressionPreset[] = [
  // Vibe 1: natural_pretty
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
    id: "nat_soft_parted_smile",
    vibe: "natural_pretty",
    labelVi: "Cười nhẹ tươi tắn",
    expressionVi:
      "Nụ cười nhẹ tươi tắn tự nhiên (hơi hé môi nhẹ đầy thiện cảm, không cười quá đà), ánh mắt rạng rỡ như chụp cùng bạn thân.",
    expressionEn:
      "Fresh, unforced gentle smile with softly parted lips and lively sunlit eyes — feels like a candid photo taken by a close friend, never overly posed.",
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
    id: "nat_candid_off_axis",
    vibe: "natural_pretty",
    labelVi: "Candid hơi nhìn lệch nhẹ",
    expressionVi:
      "Ánh mắt hơi liếc nhẹ sang góc khung hình đầy tự nhiên kèm nụ cười mỉm thư giãn, tạo cảm giác khoảnh khắc đời thực.",
    expressionEn:
      "Authentic candid lookbook moment: eyes glancing gently just past the lens with a relaxed, understated smile and soft expression.",
  },
  {
    id: "nat_confident_soft_gaze",
    vibe: "natural_pretty",
    labelVi: "Tự tin dịu dàng",
    expressionVi:
      "Ánh mắt tự tin dịu dàng nhìn thẳng camera, gương mặt thả lỏng tự nhiên với nét cười nhẹ nơi khóe môi.",
    expressionEn:
      "Calm, approachable confidence with direct soft eye contact and a hint of warmth at the corners of her mouth.",
  },

  // Vibe 2: cool_editorial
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
    id: "cool_three_quarter_glance",
    vibe: "cool_editorial",
    labelVi: "Góc mặt ¾ lạnh nhẹ",
    expressionVi:
      "Gương mặt hơi nghiêng nhẹ ¾ rồi liếc mắt về phía ống kính đầy chiều sâu, môi thư giãn tự nhiên kiểu lookbook Hàn.",
    expressionEn:
      "Three-quarter facial angle with eyes turning coolly back toward the lens, soft parted-or-closed relaxed lips, effortless Korean magazine allure.",
  },
  {
    id: "cool_effortless_aloof",
    vibe: "cool_editorial",
    labelVi: "Lạnh tự nhiên không đơ",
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
 * across all Looks in a Photo Carousel campaign (0 tokens, zero duplicate poses).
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
  const isSkirtOrDress = HAS_SKIRT_DRESS_RE.test(text);
  const isPantsOrShorts = HAS_PANTS_SHORTS_RE.test(text);

  const eligiblePoses = PHOTO_POSE_PRESETS.filter((p) => {
    if (p.requiresBag && !hasBag) return false;
    if (p.requiresSkirtOrDress && !isSkirtOrDress) return false;
    return true;
  });

  // Score poses by affinity so bag/skirt/pants/outdoor outfits get the most flattering match first
  const scored = eligiblePoses
    .map((p, idx) => {
      let score = 0;
      if (p.requiresBag && hasBag) score += 3;
      if (p.requiresSkirtOrDress && isSkirtOrDress) score += 2;
      if (p.prefersPantsOrShorts && isPantsOrShorts) score += 2;
      if (p.prefersOutdoor && params.isOutdoor) score += 3;
      if (params.usedPoseIds?.has(p.id)) score -= 20;
      return { pose: p, score, idx };
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return ((a.idx + params.lookIndex) % eligiblePoses.length) -
        ((b.idx + params.lookIndex) % eligiblePoses.length);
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
    `- Still-Photo Polish: Prioritize flattering, natural human body language, graceful weight distribution, realistic fabric drape, and lively eye contact suitable for a standalone swipeable TikTok fashion photo (do NOT freeze into a stiff symmetrical passport/mannequin stance).`,
  ].join("\n");
}

