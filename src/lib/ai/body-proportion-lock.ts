/**
 * Shared KOC Xu Body Proportion Lock, Camera Framing (decoupled from body proportions),
 * and Single-Moment Static Expression helper.
 *
 * Single source of truth used across:
 * - Google Flow / manual Lookbook image prompts (`src/lib/lookbook-prompt.ts`)
 * - API Master Try-on, Multi-Angle & QA Repair (`src/lib/ai/video-producer.ts`)
 * - Veo 3 Image-to-Video prompt assembly (`src/lib/ai/veo-prompt-builder.ts`)
 */

export interface KocBodyLockParams {
  heightCm?: number | null;
  weightKg?: number | null;
  context?: "image" | "video" | "qa_repair";
}

/**
 * Anatomical proportion lock strictly anchored to KOC Xu's original full-body profile photo
 * (no unverified fixed head-count or leg-percentage guesses — match her real original photo).
 * Completely decoupled from camera distance / subject-to-frame percentage.
 */
export function buildKocBodyProportionLockDirective(
  params: KocBodyLockParams = {}
): string {
  const heightCm = params.heightCm || 167;
  const weightKg = params.weightKg || 48;

  if (params.context === "video") {
    return (
      `BODY LOCK (${heightCm}cm/${weightKg}kg FULL-BODY REF): Keep Xu's exact tall slender proportions ` +
      `(head/shoulders/waist/hips, torso/arms/thighs/calves & elbow/wrist/knee/ankle alignment; natural foreshortening; outfit is outer layer).`
    );
  }

  return (
    `EXACT KOC BODY PROPORTION LOCK (${heightCm}cm / ${weightKg}kg — TALL SLENDER MODEL SILHOUETTE, ~7.5–7.8 HEAD-HEIGHTS TALL, ANCHORED TO REFERENCE 2 FULL-BODY PHOTO): ` +
    `Match Xu's exact tall, lean, long-legged physique from Reference 2 (KOC Full-Body photo) across every environment and pose: ` +
    `keep her head small, delicate, and naturally proportioned (~1/7.5 to 1/8 of her total standing height, matching Reference 2's full-body head-to-shoulder ratio rather than Reference 1's close-up portrait scale), ` +
    `narrow shoulders, slim elongated waist, slender arms, and long naturally tapered lean thighs & calves (legs visibly >52% of total standing height, soft natural inner-thigh taper/hollow above the knee, realistic kneecap definition, gentle organic calf curve, and accurate ankle placement — STRICTLY ZERO ruler-straight, stiff cylindrical, or mannequin/doll-like tube legs). ` +
    `Render hair volume, hats, bags, and ruffled/layered outfits strictly as outer layers over this exact tall slender ${heightCm}cm frame.`
  );
}

/**
 * Returns true when the scene uses an outdoor or custom-uploaded background
 * (either explicitly marked `outdoor_custom` OR using any uploaded background image
 * different from KOC's fixed `homeBackgrounds` room photos).
 */
export function isCustomUploadedBackground(params: {
  backgroundType?: string | null;
  backgroundImageUrl?: string | null;
  homeBackgroundUrls?: Array<string | null | undefined> | null;
}): boolean {
  if (params.backgroundType === "outdoor_custom") return true;
  const bgUrl = (params.backgroundImageUrl || "").trim();
  if (!bgUrl) return false;
  const fixedUrls = (params.homeBackgroundUrls ?? [])
    .map((u) => (u || "").trim())
    .filter(Boolean);
  if (fixedUrls.length === 0) return false;
  return !fixedUrls.includes(bgUrl);
}

/**
 * Decoupled camera framing & subject-to-frame scale directive.
 * - Outdoor / custom uploaded background (any bg other than fixed home rooms):
 *   unified ~70% head-to-shoe-sole height (~22–23% top headroom, ~7–8% bottom ground margin)
 *   so outdoor scenery breathes WITHOUT compressing Xu's proportions.
 * - Indoor fixed room full-body: ~80–82% head-to-shoe-sole height (~10–12% headroom, ~7–8% floor margin).
 */
export function buildCameraFramingDirective(params: {
  isOutdoorCustom: boolean;
  isDynamicOutdoorAngle?: boolean;
  isIntroCloseup?: boolean;
  isMediumUpperBody?: boolean;
  targetBodyHeightPercent?: number;
  shotType?: string | null;
  cameraMovement?: string | null;
  resolvedBg?: string | null;
  heightCm?: number | null;
  weightKg?: number | null;
}): string {
  const heightCm = params.heightCm || 167;
  const weightKg = params.weightKg || 48;
  const bg = params.resolvedBg || (params.isOutdoorCustom ? "outdoor location" : "indoor room");

  if (params.isIntroCloseup) {
    return (
      `CAMERA DISTANCE & COMPOSITION (DECOUPLED FROM BODY LOCK): ` +
      `Place KOC at a relaxed natural 35mm medium/3-4 tripod distance leaving clean open ` +
      `${params.isOutdoorCustom ? "background" : "empty wall"} headroom above her head and comfortable breathing room on both sides — ` +
      `NEVER crop tightly onto her face, and keep exact ${heightCm}cm/${weightKg}kg head-to-shoulder and arm proportions from her original full-body photo.`
    );
  }

  if (params.isMediumUpperBody) {
    return (
      `MEDIUM UPPER-BODY FRAMING LOCK (MID-THIGH UP — NO SHOES): ` +
      `Position the tripod at chest-to-eye level with a clean 45mm–50mm portrait perspective in "${bg}". ` +
      `Frame KOC Xu cleanly from MID-THIGH UP to just above her head (leaving comfortable headroom above her head and generous elbow room on both sides so both hands can dance/gesture cleanly without touching frame edges). ` +
      `Do NOT frame shoes or floor; keep her exact ${heightCm}cm/${weightKg}kg head-to-shoulder and slender waist proportions from Reference 2 100% intact.`
    );
  }

  if (params.isOutdoorCustom) {
    const angleNote = params.isDynamicOutdoorAngle
      ? `Compose "${params.shotType || "Full-body"}"${params.cameraMovement ? ` (${params.cameraMovement})` : ""} within the SAME outdoor/custom location ("${bg}"). `
      : `Shoot at a natural waist-to-chest height with a level 45mm–50mm portrait perspective in "${bg}". `;
    return (
      `OUTDOOR / CUSTOM BACKGROUND FULL-BODY COMPOSITION & FRAME SCALE (~70% HEAD-TO-SHOE-SOLE — DECOUPLED FROM BODY LOCK): ` +
      `${angleNote}` +
      `Frame Xu's full figure from top of head to bottom of shoe soles at ~70% of the vertical 9:16 frame height, ` +
      `leaving ~22–23% breathable open sky/scenery headroom above her head and ~7–8% clean ground/pathway margin below her uncropped shoes so the outdoor/custom scene breathes while her ${heightCm}cm/${weightKg}kg tall slender proportions from her original full-body reference stay 100% intact.`
    );
  }

  if (params.targetBodyHeightPercent && params.targetBodyHeightPercent >= 78) {
    const pct = Math.round(params.targetBodyHeightPercent);
    const headroomPct = Math.max(6, Math.round((100 - pct) * 0.55));
    const floorPct = Math.max(5, 100 - pct - headroomPct);
    return (
      `PAPER-DOLL MATCH-CUT FULL-BODY SCALE LOCK (~${pct}% FRAME HEIGHT — TRUE ${heightCm}cm PROPORTIONS): ` +
      `Shoot from a closer locked full-body tripod distance (~2.5–2.7 meters away) with the camera positioned at WAIST-TO-HIP HEIGHT (~100–110cm off the floor) using a completely level 50mm portrait perspective in "${bg}". ` +
      `Frame "${params.shotType || "Full-body centered"}" so Xu's entire figure from top of head to bottom of shoe soles occupies ~${pct}% of the vertical 9:16 frame height ` +
      `(leaving ~${headroomPct}% clean headroom above the top of her head and ~${floorPct}% floor margin below her uncropped shoes), ` +
      `centered strictly on the X=50% axis across every Look while keeping her tall slender ${heightCm}cm/${weightKg}kg ~7.5-head-tall silhouette and long lean legs from Reference 2 100% intact.`
    );
  }

  return (
    `INDOOR / CAFE CAMERA HEIGHT, DISTANCE & FULL-BODY SCALE LOCK (80–82% FRAME HEIGHT — TRUE ${heightCm}cm PROPORTIONS): ` +
    `Shoot from a closer natural full-body tripod distance (~2.5–2.7 meters away) with the camera positioned at WAIST-TO-HIP HEIGHT (~100–110cm off the floor) using a completely level 50mm portrait perspective in "${bg}". ` +
    `Frame "${params.shotType || "Full-body"}" so Xu's entire figure from top of head to bottom of shoe soles occupies ~80–82% of the vertical 9:16 frame height, ` +
    `leaving clean natural headroom (~10–12% of frame height above her head) and clean floor margin (~7–8%) below her uncropped shoes, with comfortable open space on both sides, ` +
    `keeping her tall slender ${heightCm}cm/${weightKg}kg ~7.5-head-tall silhouette and long lean legs from Reference 2 100% intact.`
  );
}

/**
 * Outfit-aware visible-body guidance for Lookbook ChatGPT image prompts.
 * Uses only existing outfit name + englishVisualLock without inventing hidden anatomy.
 */
export function buildOutfitAwareBodyVisibilityNote(
  outfitText?: string | null,
  options?: { isMediumUpperBody?: boolean }
): string {
  const text = (outfitText || "").trim();
  const isMediumUpperBody = Boolean(options?.isMediumUpperBody);
  if (!text) {
    return isMediumUpperBody
      ? "Let the upper garments drape naturally as outer layers over Xu's true slender frame from image 2."
      : "Let the garments drape naturally as outer layers over Xu's true slender frame from image 2.";
  }

  const notes: string[] = [];

  if (!isMediumUpperBody) {
    const isShortOrMiniBottom =
      /\b(mini\s*(?:skirt|dress)|short\s+(?:skirt|dress)|pleated\s+mini|skorts?|shorts)\b|váy\s*ngắn|chân\s*váy\s*ngắn|quần\s*(?:(?:jean|bò|ống\s*rộng|vải|kaki)\s+)*short(?!\s*[-–]\s*sleeve|\s+sleeve|\s+hair|\s+jacket)\b(?:\s*(?:jean|bò|ống\s*rộng))?/i.test(
        text
      );
    const isCroppedPantBottom =
      /\b(?:cropped|capri|ankle[- ]length|above[- ]ankle)\s+(?:(?:wide[- ]leg|straight[- ]leg|denim|blue|black|white)\s+)*(?:jeans?|pants?|trousers?|denim)\b|\b(?:jeans?|pants?|trousers?)\s+(?:cropped|above\s+ankle)\b|quần\s*(?:(?:jean|bò|vải|kaki|âu|tây|ống\s*rộng)\s+)*(?:lửng|cộc|ngố|trên\s*mắt\s*cá)(?:\s*(?:jean|bò|ống\s*rộng))?/i.test(
        text
      );
    const isLongPantOrLongSkirt =
      /\b((?:floor[- ]length|full[- ]length)\s+(?:wide[- ]leg\s+|straight[- ]leg\s+)?(?:jeans?|trousers?|pants?)|wide[- ]leg\s+(?:jeans?|trousers?|pants?)|palazzo|culottes?|baggy\s+(?:jeans?|trousers?|pants?)|flare\s+(?:jeans?|trousers?|pants?)|maxi\s+(?:skirt|dress)|long\s+(?:skirt|dress))\b|quần\s*(?:dài|jean\s*dài|bò\s*dài|ống\s*rộng|suông\s*dài)|váy\s*dài|đầm\s*dài/i.test(
        text
      );

    if (isShortOrMiniBottom) {
      notes.push(
        "keep natural slender thigh, kneecap, and calf contours with realistic skin texture"
      );
    } else if (!isCroppedPantBottom && isLongPantOrLongSkirt) {
      notes.push(
        "preserve the natural drape and full volume of wide-leg pants or long skirts without forcing exposed knees or calves"
      );
    }
  }

  if (
    /\b(off[- ]?shoulder|strapless|halter|boat[- ]?neck|square[- ]?neck|camisole|spaghetti\s+strap)\b|trễ\s*vai|cúp\s*ngực|hai\s*dây/i.test(
      text
    )
  ) {
    notes.push(
      "keep her delicate shoulders, slender neck, and natural collarbone line clean and proportional"
    );
  }

  if (
    /\b(oversized|boxy|chunky\s+knit|draped\s+(?:over\s+the\s+)?shoulders?|trench|coat|puffer|blazer|hoodie|loose[- ]fit)\b|form\s*rộng|choàng\s*vai|áo\s*khoác/i.test(
      text
    )
  ) {
    notes.push(
      "let looser or layered pieces add natural outer fabric volume only without thickening her underlying frame"
    );
  }

  if (notes.length === 0) {
    return isMediumUpperBody
      ? "Let the upper garments drape naturally as outer layers over Xu's true slender frame from image 2."
      : "Let the garments drape naturally as outer layers over Xu's true slender frame from image 2.";
  }

  const joined = notes.join("; ");
  return `${joined.charAt(0).toUpperCase()}${joined.slice(1)}.`;
}

/**
 * Unified Lookbook Body Lock (isolated for ChatGPT Lookbook image prompts — Photo & Video).
 * Anchors strictly to image 2 without hardcoded 7.5–7.8 head-count or >52% leg-ratio overrides.
 */
export function buildLookbookBodyLockDirective(params: {
  heightCm?: number | null;
  weightKg?: number | null;
  outfitText?: string | null;
  isMediumUpperBody?: boolean;
}): string {
  const heightCm = params.heightCm || 167;
  const weightKg = params.weightKg || 48;
  const visibilityNote = buildOutfitAwareBodyVisibilityNote(params.outfitText, {
    isMediumUpperBody: params.isMediumUpperBody,
  });

  if (params.isMediumUpperBody) {
    return (
      `Match image 2 (${heightCm}cm, ${weightKg}kg) for Xu's slender upper-body proportions (head-to-shoulder ratio, neck, collarbone, torso, waist, and arms) ` +
      `using natural perspective and posture without artificially shrinking her head or altering her frame. ${visibilityNote}`
    );
  }

  return (
    `Match image 2 (${heightCm}cm, ${weightKg}kg) for Xu's natural proportions (head-to-shoulder and head-to-body ratio, upper torso, slim waist, hips, arms, and leg length). ` +
    `Use natural framing, gentle perspective, and posture to avoid an oversized head, enlarged upper body, or compressed legs — without artificially shrinking her head, stretching her legs, or pinching her waist. ${visibilityNote}`
  );
}

const NEGATED_BODY_OUTFIT_EN_RE =
  /\b(?:no|without|zero|not\s+wearing|omit(?:s|ted|ting)?)\s+(?:any\s+|all\s+)?(?:(?:knitted|knit|wool|faux[- ]fur|black|white|long|short|full[- ]length|floor[- ]length|cropped|high[- ]waisted|wide[- ]leg|straight[- ]leg|pleated|flared|denim|leather|chunky|oversized|fitted|maxi|midi|mid[- ]?thigh|above[- ]?(?:the[- ]?)?knee)\s+){0,4}(?:shorts|skorts?|mini[- ]?skirts?|mini[- ]?dress(?:es)?|short\s+skirts?|short\s+dress(?:es)?|skirts?|dress(?:es)?|scarves|scarf|leg\s+warmers?|sweaters?|cardigans?|coats?|jackets?|jeans?|pants?|trousers?|slacks|bags?|handbags?)(?:\s+(?:reaching|ending(?:\s+at)?|hitting|falling(?:\s+at)?|at)\s+(?:mid[- ]?thigh|above[- ]?(?:the[- ]?)?knee))?\b/gi;

const NEGATED_BODY_OUTFIT_VI_RE =
  /(?:^|[\s,;|.(])(?:không(?:\s+(?:mặc|đội|mang|đeo|dùng|có|kèm))?|bỏ|loại\s+bỏ)\s+(?:(?:chiếc|cái|bộ)\s+)?(?:quần\s*(?:(?:jean|bò|vải|kaki|ống\s*rộng)\s+)*(?:short|ngắn|dài|lửng|jean|bò)|chân\s*váy(?:\s+(?:xếp\s*ly|ren|xòe|ôm|dài))*\s*(?:ngắn|dài|midi|maxi|ngang\s*đùi|giữa\s*đùi|trên\s*(?:đầu\s*)?gối)|váy(?:\s+(?:liền|xếp\s*ly|ren|xòe|ôm|dài))*\s*(?:ngắn|dài|midi|maxi|ngang\s*đùi|giữa\s*đùi|trên\s*(?:đầu\s*)?gối)|đầm(?:\s+(?:xếp\s*ly|ren|xòe|ôm|dài))*\s*(?:ngắn|dài|midi|maxi|ngang\s*đùi|giữa\s*đùi|trên\s*(?:đầu\s*)?gối)|khăn(?:\s*(?:len|quàng))?|tất\s*ống|áo\s*(?:len|khoác|cardigan))/gi;

const C_PLUS_SHORT_BOTTOM_RE =
  /\b(?:mini[- ]?skirts?|mini[- ]?dress(?:es)?|short\s+(?:skirt|dress)|pleated\s+mini(?:\s*skirt)?|skorts?|shorts)\b|chân\s*váy(?:\s+(?:xếp\s*ly|ren|jean|bò|chữ\s*a|kaki|dạ|xòe|ôm))*\s+ngắn|váy(?:\s+(?:liền|xếp\s*ly|ren|xòe|ôm|chữ\s*a))*\s+ngắn|đầm(?:\s+(?:xếp\s*ly|ren|xòe|ôm|chữ\s*a))*\s+ngắn|quần\s*(?:(?:jean|bò|vải|kaki|ống\s*rộng|giả\s*váy)\s+)*(?:short(?!\s*[-–]\s*sleeve|\s+sleeve|\s+hair|\s+jacket)\b|ngắn)(?:\s*(?:jean|bò|ống\s*rộng))?|quần\s*giả\s*váy(?:\s*(?:ngắn|dạng\s*short))?/i;

const EXPLICIT_NON_C_PLUS_BOTTOM_RE =
  /\b(?:maxi\s+(?:skirt|dress)|midi\s+(?:skirt|dress)|long\s+(?:skirt|dress|pants?|trousers?|jeans?|slacks)|culottes?|palazzo|(?:floor[- ]length|full[- ]length)\s+(?:(?:wide[- ]leg|straight[- ]leg|baggy|flare|denim|blue|black)\s+)*(?:jeans?|pants?|trousers?|slacks|silhouette|hemline)|(?:cropped|capri|ankle[- ]length)\s+(?:(?:wide[- ]leg|straight[- ]leg|denim|blue|black)\s+)*(?:jeans?|pants?|trousers?))\b|váy\s*(?:dài|midi|maxi)|đầm\s*(?:dài|midi|maxi)|quần\s*(?:(?:jean|bò|vải|kaki|âu|tây|ống\s*rộng)\s+)*(?:dài|lửng|cộc|ngố)/i;

const CROPPED_JEANS_RE =
  /\b(?:cropped|capri|ankle[- ]length|above[- ]ankle)\s+(?:(?:wide[- ]leg|straight[- ]leg|denim|blue|black|white)\s+)*jeans?\b|\bjeans?\s+(?:cropped|above\s+ankle)\b|quần\s*(?:(?:jean|bò)\s+)*(?:lửng|cộc|ngố)/i;

const NON_JEANS_FLOOR_LENGTH_RE =
  /\b(?:floor[- ]length|full[- ]length)\s+(?:[\w-]+\s+){0,4}(?:coat|trench|cardigan|blazer|jacket|dress|skirt|vest|cape|gown|duster|kimono|robe)\b/gi;

const OTHER_GARMENT_NOUN_RE =
  /\b(?:coat|trench|cardigan|blazer|jacket|dress|skirt|vest|cape|gown|duster|kimono|robe|blouse|shirt|sweater|top|tee)\b/i;

const NON_SKIRT_DRESS_GARMENT_EN_RE =
  /\b(?:coat|trench|cardigan|blazer|jacket|vest|cape|duster|kimono|robe|blouse|shirt|sweater|hoodie|top|tee|tunic|jeans?|pants?|trousers?|slacks|shorts|boots?|socks?|stockings?|leg\s+warmers?|tights|shoes?|heels?)\b/i;

const NON_SKIRT_DRESS_GARMENT_VI_RE =
  /(?:áo(?:\s+(?:khoác|len|dạ|cardigan|blazer|sơ\s*mi|phông|thun|kiểu))?|quần|bốt|giày|tất|vớ)/i;

const FRAMING_MID_THIGH_RE =
  /\b(?:framed?|framing|shot|crop(?:ped)?|composition)\s+(?:from\s+)?(?:the\s+)?mid[- ]?thigh(?:\s+up)?\b|\bfrom\s+mid[- ]?thigh\s+up\b|\bmid[- ]?thigh\s+(?:up\s+)?(?:framing|shot|crop|portrait)\b|khung\s*hình\s*(?:từ\s*)?(?:ngang|giữa)\s*đùi|cắt\s*(?:từ\s*)?(?:ngang|giữa)\s*đùi/gi;

const NON_SKIRT_DRESS_SHORT_LENGTH_EN_RE =
  /\b(?:mid[- ]?thigh|above[- ]?(?:the[- ]?)?knee|over[- ]?(?:the[- ]?)?knee)\s+(?:[\w-]+\s+){0,3}(?:coat|trench|cardigan|blazer|jacket|vest|sweater|hoodie|top|shirt|blouse|tunic|boots?|socks?|stockings?|leg\s+warmers?|tights)\b/gi;

const NON_SKIRT_DRESS_SHORT_LENGTH_VI_RE =
  /(?:áo(?:\s+(?:khoác|len|dạ|cardigan|blazer|sơ\s*mi|phông|thun))?|bốt|giày\s*bốt|tất(?:\s*(?:cao|ống|đùi))?|vớ)\s+(?:dài\s+|cao\s+)?(?:ngang\s*đùi|giữa\s*đùi|trên\s*(?:đầu\s*)?gối)/gi;

/**
 * Detects short skirt/dress via explicit length phrases (mid-thigh, above-knee,
 * above-the-knee, ngang đùi, trên gối, etc.) strictly anchored to a skirt/dress/váy/đầm
 * noun in the same clause — never via standalone "hem", framing descriptions, coats,
 * boots, or socks, and never bleeding across garments or field boundaries.
 */
function fieldHasShortLengthSkirtOrDress(field: string): boolean {
  if (!/(?:mid[- ]?thigh|above[- ]?(?:the[- ]?)?knee|ngang\s*đùi|giữa\s*đùi|trên\s*(?:đầu\s*)?gối)/i.test(field)) {
    return false;
  }

  const subClauses = field
    .split(
      /[.;]|\b(?:paired\s+with|layered\s+with|layered\s+over|worn\s+(?:with|over|under)|under\s+(?:a|an|the)|over\s+(?:a|an|the)|while)\b|\band\s+(?:a|an|the)\b|\b(?:kết\s*hợp\s*với|phối\s*(?:với|cùng)|mặc\s*(?:với|cùng|ngoài|trong))\b/i
    )
    .map((s) => s.trim())
    .filter(Boolean);

  for (const rawClause of subClauses) {
    const clause = rawClause
      .replace(FRAMING_MID_THIGH_RE, " ")
      .replace(NON_SKIRT_DRESS_SHORT_LENGTH_EN_RE, " ")
      .replace(NON_SKIRT_DRESS_SHORT_LENGTH_VI_RE, " ")
      .replace(/\s{2,}/g, " ")
      .trim();
    if (!clause) continue;

    // English pre-noun: "mid-thigh pleated skirt", "above-the-knee A-line dress"
    if (
      /\b(?:mid[- ]?thigh|above[- ]?(?:the[- ]?)?knee)\s+(?:(?:a[- ]?line|pleated|flared|fitted|bodycon|pinafore|wrap|tiered|ruffled|coquette|babydoll|denim|tweed|velvet|knit|knitted|cotton|silk|chiffon|plaid|floral|red|black|white|pink|blue|cream|beige|burgundy|deep|dark|light|short|slightly|softly)\s+){0,4}(?:skirts?|dress(?:es)?)\b/i.test(
        clause
      )
    ) {
      return true;
    }

    // English post-noun: "The skirt is slightly flared, reaching mid-thigh", "dress ending above the knee"
    const postEn = clause.match(
      /\b(?:skirts?|dress(?:es)?)\b([^.;]{0,70}?)\b(?:mid[- ]?thigh|above[- ]?(?:the[- ]?)?knee)\b/i
    );
    if (postEn && !NON_SKIRT_DRESS_GARMENT_EN_RE.test(postEn[1])) {
      return true;
    }

    // Vietnamese: "váy dài ngang đùi", "chân váy trên gối", "đầm xòe dài trên đầu gối"
    const postVi = clause.match(
      /(?:chân\s*váy|váy|đầm)([^.;]{0,50}?)(?:ngang\s*đùi|giữa\s*đùi|trên\s*(?:đầu\s*)?gối)/i
    );
    if (postVi && !NON_SKIRT_DRESS_GARMENT_VI_RE.test(postVi[1])) {
      return true;
    }
  }

  return false;
}

function stripNegatedBodyOutfitClauses(field: string): string {
  return field
    .replace(NEGATED_BODY_OUTFIT_EN_RE, " ")
    .replace(NEGATED_BODY_OUTFIT_VI_RE, " ");
}

function fieldHasFloorLengthJeans(field: string): boolean {
  if (CROPPED_JEANS_RE.test(field)) return false;
  const cleaned = field.replace(NON_JEANS_FLOOR_LENGTH_RE, " ");
  if (!/\bjeans?\b/i.test(cleaned)) return false;

  // Split into garment sub-clauses so length belonging to a coat/dress/cardigan never bleeds onto jeans.
  const subClauses = cleaned
    .split(
      /[.;]|\b(?:paired\s+with|layered\s+with|layered\s+over|worn\s+(?:with|over|under)|while)\b|\band\s+(?:a|an|the)\b/i
    )
    .map((s) => s.trim())
    .filter(Boolean);

  for (const clause of subClauses) {
    if (!/\b(?:jeans?|denim)\b/i.test(clause)) continue;
    // Pre-noun floor-length/full-length directly modifying jeans
    if (
      /\b(?:floor[- ]length|full[- ]length)\s+(?:(?:high[- ]waisted|wide[- ]leg|straight[- ]leg|relaxed|baggy|flare|light[- ]wash|light[- ]blue|blue|black|denim)\s+){0,4}jeans?\b/i.test(
        clause
      )
    ) {
      return true;
    }
    // Post-noun floor-length/full-length describing jeans/denim within the same clause without crossing another garment noun
    const postMatch = clause.match(
      /\b(?:jeans?|denim)\b([^.;]*?)\b(?:floor[- ]length|full[- ]length)\b/i
    );
    if (postMatch && !OTHER_GARMENT_NOUN_RE.test(postMatch[1])) {
      return true;
    }
  }
  return false;
}

function fieldHasFittedCardigan(field: string): boolean {
  if (!/\bcardigan\b/i.test(field)) return false;
  // Reject oversized/loose cardigan
  if (
    /\b(?:oversized|loose[- ]fit|boxy|chunky|slouchy)\s+(?:[\w-]+\s+){0,3}cardigan\b/i.test(
      field
    )
  ) {
    return false;
  }
  // Pre-noun fitted/slim-fit before cardigan without crossing another garment noun or preposition
  const preMatch = field.match(
    /\b(?:fitted|slim[- ]?fit)\b([^.;,]{0,45})\bcardigan\b/i
  );
  if (
    preMatch &&
    !/\b(?:blouse|top|tee|t-?shirt|shirt|sweater|vest|dress|skirt|jeans?|pants?|trousers?|coat|jacket|under|over|with|and)\b/i.test(
      preMatch[1]
    )
  ) {
    return true;
  }
  // Post-noun slim-fit/fitted directly modifying cardigan (handles both ", slim fit," and "with a slim fit")
  const postMatch = field.match(
    /\bcardigan\b([^.;]{0,45}?)\b(?:slim[- ]?fit|fitted)\b(?!\s+(?:[\w-]+\s+){0,3}(?:jeans?|pants?|trousers?|skirt|dress|coat|jacket|blouse|sweater))/i
  );
  if (
    postMatch &&
    !/\b(?:jeans?|pants?|trousers?|skirt|dress|coat|jacket|blouse|sweater|paired\s+with)\b/i.test(
      postMatch[1]
    )
  ) {
    return true;
  }
  // Explicit "The top features ... slim fit" sentence when cardigan is the top
  const sentences = field.split(/[.;]|\bwhile\b/i);
  for (const s of sentences) {
    if (
      /\bthe\s+top\s+features\b/i.test(s) &&
      /\b(?:slim[- ]?fit|fitted)\b/i.test(s)
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Approved Body Proportions C (default) and C+ (mini skirt, mini dress, shorts, skort)
 * strictly for ChatGPT Lookbook indoor full-body photographs (Photo & Video, Look 1..N).
 * Preserves field boundaries (" | ") between set name and visual lock.
 */
export function buildLookbookIndoorFullBodyProportionsBlock(params: {
  kocName?: string | null;
  heightCm?: number | null;
  weightKg?: number | null;
  outfitText?: string | null;
}): string {
  const name = (params.kocName || "Xu").trim() || "Xu";
  const heightCm = params.heightCm || 167;
  const weightKg = params.weightKg || 48;
  const raw = (params.outfitText || "").trim();

  // Preserve field boundary between set name and visual lock (joined by " | ")
  // and strip negated item clauses before classification.
  const fields = raw
    .split(/\s*\|\s*/)
    .map((f) => stripNegatedBodyOutfitClauses(f).trim())
    .filter(Boolean);

  const hasCPlusSignal = fields.some(
    (f) => C_PLUS_SHORT_BOTTOM_RE.test(f) || fieldHasShortLengthSkirtOrDress(f)
  );
  const hasExplicitNonCPlusSignal = fields.some((f) =>
    EXPLICIT_NON_C_PLUS_BOTTOM_RE.test(f)
  );
  const hasUnresolvedContradiction = hasCPlusSignal && hasExplicitNonCPlusSignal;
  const useCPlus = hasCPlusSignal && !hasUnresolvedContradiction;

  if (useCPlus) {
    const hasOversizedKnittedSweater = fields.some((f) =>
      /\boversized\s+(?:(?:cable[- ]knit|knitted|knit|chunky|wool|pullover)\s+){0,3}sweater\b|áo\s*len\s*(?:form\s*)?rộng/i.test(
        f
      )
    );
    const hasScarf = fields.some((f) =>
      /\b(?:knitted\s+|knit\s+|wool\s+|cozy\s+)?scarf\b|khăn\s*(?:len|quàng)/i.test(f)
    );
    const hasNonFlaredMiniSkirt =
      fields.some((f) =>
        /\b(?:mini[- ]?skirt|short\s+skirt)\b|chân\s*váy(?:\s+(?:ren|jean|bò|dạ|ôm))*\s+ngắn/i.test(
          f
        )
      ) &&
      !fields.some((f) =>
        /\bflared\s+(?:[\w-]+\s+){0,3}(?:mini[- ]?skirt|short\s+skirt)\b|váy\s*(?:[\wÀ-ỹ-]+\s+){0,3}xòe/i.test(
          f
        )
      );
    const hasLegWarmers = fields.some((f) =>
      /\b(?:knitted\s+|knit\s+|chunky\s+)?leg\s+warmers?\b|tất\s*ống/i.test(f)
    );
    const isLook3SweaterScarfSkirtLegWarmers =
      hasOversizedKnittedSweater &&
      hasScarf &&
      hasNonFlaredMiniSkirt &&
      hasLegWarmers;

    const middleLines = isLook3SweaterScarfSkirtLegWarmers
      ? [
          `- Let the oversized knitted sweater and scarf drape naturally over her slender frame according to their original fit. Keep the knitwear's volume confined to the fabric itself. Preserve her compact underlying torso, natural shoulder width and high hip position beneath the loose clothing. Maintain the original sweater length and relaxed silhouette without artificially tightening, cropping or tucking it.`,
          `- Let the short skirt follow the natural contour of her hips and upper thighs, maintaining its original hem length. Preserve a graceful, uninterrupted visual leg line extending from her natural hip position through the thighs and knees to the ankles. Let the knitted leg warmers gather naturally around the lower calves without visually shortening or thickening the underlying legs.`,
        ]
      : [
          `- Preserve the original fit, layering and fabric volume from image 4 while keeping her natural shoulder width and compact underlying torso.`,
          `- Maintain the original hem length and silhouette from image 4. Preserve a graceful, uninterrupted visual leg line extending from her natural hip position through the thighs and knees to the ankles.`,
        ];

    return [
      `- Use image 2 (${heightCm}cm, ${weightKg}kg) as the anatomical foundation for ${name}'s authentic physique, preserving her recognizable body shape, natural curves, delicate bone structure and slender feminine build. Present her with a naturally tall, graceful, long-legged fashion silhouette through flattering posture and photographic perspective.`,
      `- Maintain a proportionally petite head relative to her full standing height, delicate relaxed shoulders, a slender neck and a visually compact upper torso. Preserve a naturally elevated waistline and high hip position, creating a harmonious upper-to-lower body balance with a visually longer lower body.`,
      `- Give particular attention to the elegant visual length of her legs. Preserve a long, slender upper-thigh line from the hip joint to the knee, balanced with naturally elongated lower legs, softly defined knees and gently tapered calves. Her legs should appear graceful and naturally long while retaining healthy, realistic fullness around the hips and upper thighs.`,
      `- Preserve the natural feminine transition from her defined waist into softly rounded hips and proportionate thighs. Maintain a slender, balanced silhouette with realistic muscle and soft-tissue contours. Keep her body visually light, poised and vertically elongated without making her excessively thin.`,
      ...middleLines,
      `- The overall impression should be a naturally tall and slender ${heightCm}cm fashion model photographed from a flattering waist-level perspective, with a compact upper body and elegant long legs. Achieve this through realistic perspective, posture and anatomical balance while preserving ${name}'s authentic physique.`,
      `- Avoid an oversized head, broad or heavy upper body, excessively long torso, low-set hips, compressed thighs, short-looking legs, bulky calves, oversized feet, unnaturally stretched limbs, exaggerated thigh gaps, artificially tiny heads or unrealistic runway-model anatomy.`,
    ].join("\n");
  }

  // Method C (default for all indoor full-body outfits outside C+)
  const anyCroppedJeans = fields.some((f) => CROPPED_JEANS_RE.test(f));
  const hasFloorLengthJeans =
    !hasUnresolvedContradiction &&
    !anyCroppedJeans &&
    fields.some((f) => fieldHasFloorLengthJeans(f));

  const isLook2StripedSweaterWideJeans =
    hasFloorLengthJeans &&
    fields.some((f) =>
      /\bstriped\s+(?:(?:long[- ]sleeve|short[- ]sleeve|crewneck|knit|cotton|fitted)\s+){0,4}(?:top|tee|t-?shirt|shirt|blouse)\b|áo\s*(?:thun\s*)?sọc/i.test(
        f
      )
    ) &&
    fields.some((f) =>
      /\bburgundy\s+sweater\b/i.test(f) &&
      /\b(?:tied|draped)\s+over\s+(?:the\s+)?shoulders?\b/i.test(f)
    ) &&
    fields.some(
      (f) =>
        fieldHasFloorLengthJeans(f) &&
        /\bwide[- ]leg\s+(?:denim\s+)?jeans?\b/i.test(f)
    ) &&
    !fields.some((f) => /\bcardigan\b/i.test(f));

  const isLook1FittedCardiganLongJeans =
    !isLook2StripedSweaterWideJeans &&
    hasFloorLengthJeans &&
    fields.some((f) => fieldHasFittedCardigan(f));

  const closingLine = isLook2StripedSweaterWideJeans
    ? `- Let the striped top follow her natural torso according to its original fit, with the burgundy sweater draping softly over her shoulders. Allow the layered fabric to add natural garment volume without widening her underlying shoulders or thickening her upper body. Let the wide-leg jeans skim her hips and upper thighs before falling freely to the shoes. Keep a long, continuous leg line through the drape of the denim. Avoid enlarging the upper body, shrinking the head, pinching the waist, narrowing the hips or stretching the legs.`
    : isLook1FittedCardiganLongJeans
      ? `- Let the fitted cardigan follow her waist and the jeans skim her hips and upper thighs before falling freely to the shoes. Keep a long, continuous leg line through the drape of the denim. Avoid enlarging the upper body, shrinking the head, pinching the waist, narrowing the hips or stretching the legs.`
      : `- Let the garments follow their original fit and drape from image 4. Preserve the natural fabric volume without widening her underlying frame. Maintain the original hem lengths and coverage while preserving a naturally elongated silhouette. Avoid enlarging the upper body, shrinking the head, pinching the waist, narrowing the hips or stretching the legs.`;

  return [
    `- Use image 2 (${heightCm}cm, ${weightKg}kg) as the guide for ${name}'s full standing silhouette. Match the size of her head relative to her shoulders and total height, the distance from her shoulders to her natural waist, and the length of her legs relative to her torso.`,
    `- Keep her shoulders relaxed and her collarbone line soft. Let her upper body look compact and softly shaped, with a defined waist flowing gradually into gently rounded hips. Preserve the natural fullness of her hips and upper thighs as seen in image 2.`,
    closingLine,
  ].join("\n");
}

/**
 * Isolated Still-Photo Lookbook Body Lock (TikTok Photo Carousel ONLY — zero impact on Video flows).
 * Delegates to the unified Lookbook Body Lock anchored to image 2.
 */
export function buildPhotoLookbookBodyLockDirective(params: {
  heightCm?: number | null;
  weightKg?: number | null;
  outfitText?: string | null;
}): string {
  return `- ${buildLookbookBodyLockDirective({
    heightCm: params.heightCm,
    weightKg: params.weightKg,
    outfitText: params.outfitText,
  })}`;
}

/**
 * Unified Indoor Full-Body Camera & Framing directive for Lookbook ChatGPT prompts
 * (both Photo Lookbook and standard indoor full-body Video Lookbook).
 * Removes conflicting 50mm / 2.5-2.7m / 100-110cm / iPhone 16 Pro / 76-78% directives.
 */
export function buildLookbookIndoorFullBodyCameraDirective(params: {
  resolvedBg?: string | null;
  useRoomAnchor?: boolean;
  isPaperDollAxis?: boolean;
  isActiveDance?: boolean;
}): string {
  const bg = params.resolvedBg || "the indoor room";
  const axisNote = params.isPaperDollAxis
    ? " Keep Xu centered on the vertical axis across looks."
    : params.isActiveDance
      ? " Keep her natural horizontal dance placement rather than forcing center."
      : "";

  return [
    `- Candid vertical 9:16 iPhone 18 Pro Max 1x rear-camera photograph in "${bg}" (natural room daylight, interior lamps OFF, realistic fabric creases, natural wall and door lines).`,
    `- Full-body framing from head to shoe soles: camera near waist/belly height (~85–95cm reference) with a slight upward tilt (~2–3° reference) and flexible natural distance. Aim for Xu to fill ~80% of frame height (reference balance: ~81% subject, ~11% headroom, ~8% floor margin below uncropped shoes with grounded shadows), prioritizing natural perspective and ${params.useRoomAnchor ? "consistent scale with image 3" : "balanced room composition"} over rigid numbers.${axisNote}`,
  ].join("\n");
}

/**
 * Isolated Still-Photo Lookbook Camera & Framing directive (TikTok Photo Carousel ONLY).
 * - Indoor fixed rooms: unified iPhone 18 Pro Max 1x, ~85-95cm, ~2-3° slight upward tilt, ~80% subject height.
 * - Outdoor / custom uploaded background: preserved ~70% subject height (~22-23% headroom, ~7-8% ground margin).
 */
export function buildPhotoLookbookCameraDirective(params: {
  isOutdoorCustom: boolean;
  isDynamicOutdoorAngle?: boolean;
  shotType?: string | null;
  cameraMovement?: string | null;
  resolvedBg?: string | null;
  useRoomAnchor?: boolean;
}): string {
  const bg =
    params.resolvedBg ||
    (params.isOutdoorCustom ? "Outdoor / Custom location" : "Fixed indoor room");

  if (params.isOutdoorCustom) {
    const angleClause =
      params.isDynamicOutdoorAngle && params.useRoomAnchor
        ? `Keep the same outdoor location ("${bg}"), sky palette, and ambient daylight from image 3 while shifting camera angle naturally by 15–25° for "${params.shotType || "Full-body"}".`
        : `Preserve the original outdoor/custom environment, perspective, depth of field, and ambient daylight of image 3 ("${bg}").`;
    return [
      `- Natural candid vertical 9:16 photograph as if taken on an iPhone 18 Pro Max 1x main rear camera from waist/belly height with a gentle flattering upward tilt (keeping background lines natural, never dramatic low-angle distortion or high-angle top-down).`,
      `- ${angleClause}`,
      `- Frame Xu's full head-to-shoe-sole figure at ~70% of vertical 9:16 frame height, leaving ~22–23% breathable sky/scenery headroom above her head and ~7–8% clean ground margin below her uncropped shoes with grounded contact shadows.`,
    ].join("\n");
  }

  return buildLookbookIndoorFullBodyCameraDirective({
    resolvedBg: bg,
    useRoomAnchor: params.useRoomAnchor,
  });
}

/**
 * Converts a multi-beat video expression description (e.g. "Soft open-tooth smile transitioning to playful cheek puff")
 * into ONE single natural expression at capture time for static still photographs.
 */
export function extractSingleMomentExpressionForStill(
  rawExpression?: string | null
): string {
  const cleaned = (rawExpression || "").trim();
  if (!cleaned) {
    return "Bright lively eyes, soft relaxed closed-lip smile, gentle natural ±5° head tilt (single candid moment at shutter capture)";
  }

  const singleMoment = cleaned
    .split(
      /\s*(?:\btransitioning\s+(?:in)?to\b|\bshifting\s+(?:in)?to\b|\bturning\s+(?:in)?to\b|\bmoving\s+(?:in)?to\b|\bfollowed\s+by\b|,?\s*\bthen\b|\bbefore\s+snapping\s+into\b|\bbefore\s+shifting\s+into\b|\bwhile\s+transitioning\b)/i
    )[0]
    .replace(/[,;:\-–—]+$/g, "")
    .trim();

  const chosen = singleMoment.length >= 6 ? singleMoment : cleaned;
  return `${chosen} (SINGLE static candid expression captured cleanly at shutter moment — do NOT blend two sequential expressions)`;
}
