import {
  buildCameraFramingDirective,
  buildLookbookBodyLockDirective,
  buildLookbookIndoorFullBodyCameraDirective,
  buildLookbookIndoorFullBodyProportionsBlock,
  buildPhotoLookbookBodyLockDirective,
  buildPhotoLookbookCameraDirective,
  extractSingleMomentExpressionForStill,
  isCustomUploadedBackground,
} from "@/lib/ai/body-proportion-lock";
import {
  TIKTOK_TREND_PRESET_MAP,
  buildEffectiveDanceOutfitLock,
  isDeprecatedTrendPresetId,
} from "@/lib/ai/skills/tiktok-dance-trends.skill";
import {
  buildIntroBundlePromptDirective,
  isLookbookPhotoMode,
} from "@/lib/lookbook-blueprints";
import { assignPhotoDirectionForLook } from "@/lib/ai/skills/lookbook-photo-poses.skill";
import { applyPoseAndAngleToPrompt } from "@/lib/pose-controls";
import {
  DEFAULT_MAKEUP_PRESETS,
  DEFAULT_MAKEUP_PRESET_ID,
  KOC_HAIR_PRESETS,
  filterCleanMakeupPresets,
  resolveKocFaceRef,
  resolveNailPresetDirective,
  type KocMakeupPreset,
  type LookbookBackgroundType,
  type LookbookCampaignConfig,
  type LookbookOutdoorCameraMode,
  type SceneActingPlan,
  type StylingAccessoryItem,
  type TryOnQaReport,
  type VideoBriefScene,
  type ActingMode,
} from "@/types/agent";

const EXPLICIT_NO_FOOTWEAR_RE =
  /\b(no\s+shoes?|without\s+shoes?|barefoot|shoes?\s+not\s+visible|no\s+footwear|không\s+(?:có\s+)?giày|chân\s+trần)\b/i;

const HAS_EXPLICIT_FOOTWEAR_RE =
  /\b(shoes?|heels?|kitten\s*heels?|block\s*heels?|stilettos?|mary\s*janes?|slingbacks?|loafers?|sneakers?|trainers?|boots?|sandals?|mules?|ballet\s*flats?|flats?|clogs?|oxfords?|espadrilles?|platforms?|pumps?|wedges?|slippers?|footwear|giày|cao\s*gót|búp\s*bê|bốt|dép|sandal|sneaker|loafer)\b/i;

/**
 * Deterministic 0-token footwear fallback when a Lookbook outfit photo (Ref 4)
 * is cropped above the ankles or omits shoes — prevents AI image generators from
 * defaulting to barefoot while matching the outfit vibe with 4–7cm heels (or
 * clean sneakers / indoor loungewear socks where appropriate).
 */
export function resolveSmartFootwearFallbackDirective(params: {
  outfitText: string;
  isOutdoorCustom?: boolean;
  isMediumUpperBody?: boolean;
  isIntro?: boolean;
}): string | null {
  if (params.isMediumUpperBody || params.isIntro) return null;
  const text = (params.outfitText || "").trim();
  const hasExplicitShoe =
    HAS_EXPLICIT_FOOTWEAR_RE.test(text) && !EXPLICIT_NO_FOOTWEAR_RE.test(text);
  if (hasExplicitShoe) return null;

  if (
    !params.isOutdoorCustom &&
    /\b(pajamas?|pijama|loungewear|sleepwear|homewear|đồ\s*ngủ|mặc\s*nhà)\b/i.test(text)
  ) {
    return "FOOTWEAR FALLBACK (Reference 4 shows no shoes — STRICTLY NEVER barefoot): Pair naturally with clean soft cream knit ankle socks or minimalist neutral indoor house slippers suitable for an apartment room.";
  }

  if (
    /\b(jeans?|denim|cargo|hoodie|sweatshirt|t-?shirt|tee|tennis\s*skirt|sporty|athleisure|streetwear|quần\s*bò|quần\s*short|năng\s*động|thể\s*thao)\b/i.test(
      text
    )
  ) {
    return "FOOTWEAR FALLBACK (Reference 4 shows no shoes — STRICTLY NEVER barefoot): Pair naturally with clean minimalist off-white low-top leather sneakers with thin low-profile ankle socks (everyday Korean casual proportion, zero bulky soles) harmoniously matching the outfit palette.";
  }

  if (
    /\b(blazer|trousers?|slacks|suit|vest|office|tailored|wide[- ]leg\s*pants?|button[- ]down|sơ\s*mi|quần\s*âu|quần\s*tây|công\s*sở)\b/i.test(
      text
    )
  ) {
    return "FOOTWEAR FALLBACK (Reference 4 shows no shoes — STRICTLY NEVER barefoot): Pair naturally with clean minimalist neutral-beige or black matte leather pointed slingback heels or sleek block-heel Mary Janes (4–7cm heel, refined everyday proportions) matching the outfit tone.";
  }

  if (
    /\b(dress|floral|ruffle|lace|princess|coquette|babydoll|corset|tulle|chiffon|váy|đầm|tiểu\s*thư|bèo|ren|hoa\s*nhí)\b/i.test(
      text
    )
  ) {
    return "FOOTWEAR FALLBACK (Reference 4 shows no shoes — STRICTLY NEVER barefoot): Pair naturally with understated cream-beige or soft white pointed slingback heels or delicate heeled Mary Janes (4–7cm heel, clean matte finish, slender silhouette) harmoniously matching the outfit palette.";
  }

  return "FOOTWEAR FALLBACK (Reference 4 shows no shoes — STRICTLY NEVER barefoot): Pair naturally with understated Korean-minimalist cream or black heeled Mary Janes or pointed slingback heels (4–7cm heel, clean matte finish, slender silhouette) harmoniously matching the outfit's color palette.";
}

/**
 * Strip collage grid position tags like "[ROW1-COL1 outfit] " or "[SET 1 outfit] "
 * once the outfit is already isolated as a single cropped reference image.
 */
export function stripWardrobePositionTag(text?: string | null): string {
  return (text ?? "")
    .replace(
      /^\s*\[(?:ROW\d+-COL\d+|TOP-LEFT|TOP-RIGHT|BOTTOM-LEFT|BOTTOM-RIGHT|SET\s*\d+|SINGLE\s+FULL)[^\]]*\]\s*/i,
      ""
    )
    .trim();
}

/**
 * Softens "luminous glass skin" keywords in makeup presets so image/video models
 * preserve realistic pores & warm skin undertone instead of triggering bleached
 * porcelain/Douyin beauty-filter whitewash.
 */
export function softenGlassSkinDirective(directive?: string | null): string {
  const raw = (directive ?? "").trim();
  if (!raw) return "";
  return raw
    .replace(
      /\bluminous\s+glass[- ]skin\s+base\b/gi,
      "natural authentic skin finish matching Xu's true complexion with visible fine pores and real micro-texture (never overexposed, bleached, or porcelain-plastic)"
    )
    .replace(
      /\bglass[- ]skin\b/gi,
      "natural authentic skin with realistic fine pores and subtle daylight shading"
    )
    .replace(
      /\b(?:satin-matte\s+)?luminous\s+(?:fair-rosy\s+)?skin\b/gi,
      "authentic fair-rosy skin with realistic fine pores and soft natural daylight shading"
    );
}

const FACE_OR_HAIR_DNA_SENTENCE_RE =
  /\b(?:oval\s+face|face\s+structure|cheekbones?|jawline|almond[- ]shaped\s+eyes?|double\s+eyelids?|eyebrows?|nose\s+bridge|rounded\s+tip|full\s+lips?|skin\s+undertone|skin\s+texture|her\s+hair\s+is|see[- ]through\s+bangs?|wispy\s+bangs?|grazing\s+her\s+eyebrows?)\b/i;

const BODY_DNA_SENTENCE_RE =
  /\b(?:\d{3}\s*cm|\d{2,3}\s*kg|build|silhouette|shoulders?|collarbones?|bust|waist|hips?|legs?|thigh|kneecap|calf|posture)\b/i;

/**
 * Strips facial-feature and hair sentences from Character DNA so text descriptions
 * never override the actual KOC face reference (image 1), while preserving body/build cues.
 */
export function extractBodyOnlyFromCharacterDna(
  dna?: string | null
): string | null {
  const raw = (dna ?? "").trim();
  if (!raw) return null;
  const sentences = raw
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const bodySentences = sentences.filter(
    (s) => BODY_DNA_SENTENCE_RE.test(s) && !FACE_OR_HAIR_DNA_SENTENCE_RE.test(s)
  );
  if (bodySentences.length === 0) return null;
  return bodySentences.join(" ");
}

const BENIGN_ACCEPTABLE_QA_RE =
  /\b(within\s+acceptable|acceptable\s+(?:range|tolerance|variation)|natural\s+(?:fabric\s+)?(?:drape|curvature|folds?)|sọc\s+cong\s+nhẹ\s+tự\s+nhiên|trong\s+ngưỡng\s+chấp\s+nhận|không\s+cần\s+sửa|no\s+(?:fix|action|correction)\s+(?:needed|required))\b/i;

const EXPLICIT_ACCEPTABLE_CONCLUSION_RE =
  /(?:(?:nhưng|nhung)\s+)?(?:vẫn\s+)?trong\s+ngưỡng\s+chấp\s+nhận(?:\s+được)?|\b(?:still\s+)?within\s+acceptable\s+(?:range|limits?|tolerance)|\bacceptable\s+(?:range|tolerance|variation)\b|không\s+cần\s+sửa|\bno\s+(?:fix|action|correction)\s+(?:needed|required)\b/i;

const HARD_MISSING_ITEM_DEFECT_RE =
  /\b(missing|absent|omitted|wrong\s+color|extra\s+limb|extra\s+finger)\b|thiếu\s+\S+|sai\s+màu/i;

const REAL_QA_DEFECT_RE =
  /\b(missing|wrong|incorrect|mismatch|extra|blurred|distort\w*|deform\w*|crooked|asymmetr\w*|too\s+(?:big|small|large|long|short|wide|narrow|bright|dark|tight|loose)|off[- ]color|absent|lost|omit\w*|broken|duplicate|merged|fused|swap\w*|wrongly|misaligned|cut\s*off|cropped|thiếu|sai|lệch|méo|biến\s*dạng|mất|thừa|nhầm)\b/i;

const BODY_PROPORTION_ISSUE_RE =
  /\b(head[- ]to[- ]body|head[- ]to[- ]shoulder|head\s+(?:too\s+)?(?:large|big|small)|body\s+proportion\w*|torso\s+(?:too\s+)?(?:long|short|wide|compressed|enlarged)|leg\s+length|legs?\s+(?:too\s+)?(?:short|long|thick|compressed)|waist\s+(?:too\s+)?(?:wide|thick|narrow|pinched|boxy)|shoulder\s+width|tỷ\s*lệ\s*(?:cơ\s*thể|đầu|chân|thân))\b/i;

function isPurelyAcceptableQaNote(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return true;
  if (
    EXPLICIT_ACCEPTABLE_CONCLUSION_RE.test(trimmed) &&
    !HARD_MISSING_ITEM_DEFECT_RE.test(trimmed)
  ) {
    return true;
  }
  if (REAL_QA_DEFECT_RE.test(trimmed)) return false;
  return BENIGN_ACCEPTABLE_QA_RE.test(trimmed);
}

/**
 * Keeps only actionable defect clauses when a QA issue mixes a real defect
 * with a harmless observation (e.g. "Missing a button, natural fabric folds.").
 */
function extractActionableQaIssue(text: string): string {
  const trimmed = text.trim();
  if (!trimmed || isPurelyAcceptableQaNote(trimmed)) return "";
  const clauses = trimmed
    .split(/\s*[,;]\s+/)
    .map((c) => c.replace(/\.+$/, "").trim())
    .filter(Boolean);
  if (clauses.length <= 1) return trimmed;
  const actionable = clauses.filter((c) => !isPurelyAcceptableQaNote(c));
  if (actionable.length === 0) return "";
  if (actionable.length === clauses.length) return trimmed;
  return `${actionable.join(", ")}.`;
}

/**
 * Single-pass replacement of QA-internal Image 2/3/4 labels to unnumbered role labels.
 * Safe for both ChatGPT Lookbook prompts and shared API image generators with different ref orders.
 */
function sanitizeQaImageRefLabels(text: string, isIntro = false): string {
  if (isIntro) return text;
  return text.replace(/\bImage\s*([234])\b/gi, (_, num: string) => {
    if (num === "2") return "KOC Face Lock Reference";
    if (num === "3") return "Outfit Reference";
    return "KOC Full-Body Reference";
  });
}

export function buildConciseQaFixDirectives(
  qaReport?: TryOnQaReport | null,
  options?: { isIntro?: boolean }
): string[] {
  if (!qaReport) return [];
  const isIntro = Boolean(options?.isIntro);
  const lines: string[] = [];
  const details = qaReport.criteriaDetails;
  if (details) {
    const entries: Array<
      [string, { score: number; reason?: string; fixPrompt: string } | undefined]
    > = [
      ["Face / Identity", details.kocIdentity],
      ["Pattern / Details", details.patternAndPrint],
      ["Silhouette / Cut", details.silhouetteAndCut],
      ["Color Accuracy", details.colorAccuracy],
      ["Styling / Accessories", details.stylingAndAccessories],
    ];
    for (const [label, item] of entries) {
      if (!item || item.score >= 95) continue;
      const fix = item.fixPrompt?.trim();
      const reason = item.reason?.trim();
      if (!fix && reason && isPurelyAcceptableQaNote(reason)) continue;
      const rawDirective = fix || reason;
      if (!rawDirective) continue;
      lines.push(
        `- [${label} · ${item.score}%] ${sanitizeQaImageRefLabels(rawDirective, isIntro)}`
      );
    }
  }
  const bodyQa = qaReport.bodyProportionQa;
  const handledBodyIssues = new Set(
    (bodyQa?.issues ?? []).map((s) => s.trim().toLowerCase()).filter(Boolean)
  );
  // Strictly > 95% threshold: score <= 95 triggers body proportion repair; 96+ does not.
  if (bodyQa && bodyQa.score <= 95) {
    const rawBodyFix =
      bodyQa.fixPrompt?.trim() ||
      bodyQa.issues
        .filter((iss) => iss.trim() && !isPurelyAcceptableQaNote(iss))
        .join("; ")
        .trim();
    const finalBodyFix = rawBodyFix
      ? sanitizeQaImageRefLabels(rawBodyFix, isIntro)
      : "Restore Xu's natural head-to-body, shoulder, waist, torso, and leg proportions from KOC Full-Body Reference.";
    lines.push(`- [Body Proportions · ${bodyQa.score}%] ${finalBodyFix}`);
  }
  // Fallback for reports lacking structured criteriaDetails (even if bodyProportionQa exists).
  // Never duplicates handled body issues and never bypasses a passing bodyProportionQa (> 95).
  if (!details && qaReport.issues?.length) {
    for (const iss of qaReport.issues) {
      const trimmed = iss.trim();
      if (!trimmed) continue;
      if (handledBodyIssues.has(trimmed.toLowerCase())) continue;
      if (bodyQa && bodyQa.score > 95 && BODY_PROPORTION_ISSUE_RE.test(trimmed)) {
        continue;
      }
      const actionable = extractActionableQaIssue(trimmed);
      if (!actionable) continue;
      lines.push(`- ${sanitizeQaImageRefLabels(actionable, isIntro)}`);
    }
  }
  return lines;
}

const HAS_EXPRESSION_OR_GAZE_RE =
  /\b(smile|smiling|smirk(?:ing)?|grin(?:ning)?|frown(?:ing)?|pout(?:ing)?|wink(?:ing)?|gaze|gazing|glanc(?:e|es|ing)|look(?:s|ing)?\s+(?:at|into|toward|away|to\s+(?:her|the)|left|right|down|up|straight)|eye\s+contact|eyes?\s+(?:closed|shut|open|soft|bright|lively|looking|gazing|focused)|both\s+eyes|expression|lips?|mouth|chin\s+tilted|head\s+tilted|serene|cheerful|neutral\s+face|cool\s+(?:face|expression)|calm\s+(?:face|expression)|staring)\b/i;

const HAS_MULTI_ACTION_SEQUENCE_RE =
  /\b(?:then|followed\s+by|after\s+that|switches?\s+to|transitions?\s+(?:in)?to|moves?\s+into|before\s+(?:shifting|turning|snapping))\b|\b\d+(?:\.\d+)?\s*[-–]\s*\d+(?:\.\d+)?s\b|\b\d+(?:\.\d+)?\s*BPM\b|(?:(?:\b(?:point(?:s|ing)?|v[- ]?sign|peace\s+sign|hair\s+sweep|sweeping\s+hair|brush(?:es|ing)?\s+(?:her\s+)?hair|hair\s+tuck|cheek\s+tap|heart\s+gesture|waving|flashing\s+a?\s*v)\b|chỉ\s+tay|giơ\s*v|vuốt\s+tóc)[\s\S]{0,60}){2,}/i;

const NEGATED_BAG_PHRASE_RE =
  /\b(?:no|without|zero|omit(?:s|ted|ting)?|free\s+of|empty\s+of)\s+(?:any\s+|all\s+)?(?:(?:black|white|brown|beige|leather|quilted|structured)\s+)*(?:handbags?|shoulder\s*bags?|crossbody\s*bags?|tote\s*bags?|purses?|backpacks?|bags?|bag\s*straps?|handheld\s*props?|props?)\b|\b(?:handbags?|shoulder\s*bags?|crossbody\s*bags?|tote\s*bags?|purses?|backpacks?|bags?|bag\s*straps?)\s+(?:removed|omitted|stripped)\b/gi;

const POSITIVE_BAG_HOLDING_RE =
  /\b(?:grip(?:s|ping)?|grab(?:s|bing)?|hold(?:s|ing)?|carry(?:ing)?|carries|clutch(?:es|ing)?|cradl(?:es?|ing)|rest(?:s|ing)?\s+(?:lightly\s+)?on|touch(?:es|ing)?|adjust(?:s|ing)?|tuck(?:s|ed|ing)?)\b[^.,;]{0,40}\b(?:handbag|shoulder\s*bag|crossbody\s*bag|tote\s*bag|purse|backpack|bag\s*strap|leather\s*bag|bag)\b|\b(?:handbag|shoulder\s*bag|crossbody\s*bag|tote\s*bag|purse|backpack|bag\s*strap|leather\s*bag)\b|giữ\s+quai\s+túi|cầm\s+túi/i;

function hasBagHoldingActionInPose(text: string): boolean {
  const withoutNegations = text.replace(NEGATED_BAG_PHRASE_RE, " ");
  return POSITIVE_BAG_HOLDING_RE.test(withoutNegations);
}

const NON_PANT_DENIM_RE =
  /\b(?:jean|denim)\s+(?:jacket|coat|vest|shirt|top|blouse|skirt|dress|bag|hat|cap)\b|áo\s*(?:khoác\s*)?(?:jean|denim|bò)|chân\s*váy\s*(?:jean|denim|bò)/gi;

const SHORT_OR_CROPPED_PANT_RE =
  /\b(?:skorts?|shorts)\b|\b(?:cropped|capri|ankle[- ]length|above[- ]ankle|midi)\s+(?:(?:wide[- ]leg|straight[- ]leg|denim|blue|black|white)\s+)*(?:jeans?|pants?|trousers?|denim)\b|\b(?:jeans?|pants?|trousers?)\s+(?:cropped|above\s+ankle)\b|quần\s*(?:(?:jean|bò|vải|kaki|âu|tây|ống\s*rộng)\s+)*(?:short(?!\s*[-–]\s*sleeve|\s+sleeve|\s+hair|\s+jacket)\b|lửng|cộc|ngố|trên\s*mắt\s*cá)(?:\s*(?:jean|bò|ống\s*rộng))?/i;

const LONG_PANT_NOUN_RE =
  /\b(?:floor[- ]length|full[- ]length|extra[- ]long|long)\s+(?:(?:wide[- ]leg|straight[- ]leg|baggy|flare|medium[- ]blue|light[- ]blue|dark[- ]blue|classic|relaxed|blue|black|denim)\s+)*(?:jeans?|pants?|trousers?|slacks)\b|\b(?:draping|falling)\s+(?:softly\s+)?over\s+(?:part\s+of\s+)?(?:the\s+)?shoes?\b|\btouching\s+(?:the\s+)?(?:floor|shoes?)\b|quần\s*(?:(?:jean|bò|âu|tây|cargo|suông|ống\s*rộng)\s+)*dài\b|\bjean\s*dài\b|chạm\s*(?:sàn|giày)|phủ\s*giày/i;

const HAS_PANT_NOUN_RE =
  /\b(?:jeans?|pants?|trousers?|slacks|palazzo|culottes?)\b|quần\b/i;

function hasLongPantsForHemRule(outfitText: string): boolean {
  // Specific short/cropped bottom length overrides generic set-name tokens ("quần jean", "quần ống rộng").
  if (SHORT_OR_CROPPED_PANT_RE.test(outfitText)) return false;
  const cleaned = outfitText.replace(NON_PANT_DENIM_RE, " ");
  // Length/drape phrases like "touching the floor" or "draping over the shoes" only trigger the pant-hem rule when pants are actually present.
  if (!HAS_PANT_NOUN_RE.test(cleaned)) return false;
  return LONG_PANT_NOUN_RE.test(cleaned);
}

/**
 * Extracts ONLY the initial static state (t=0) from a DanceSegment field for still-image fallback,
 * discarding subsequent motion ("then ...", "followed by ...", "-> ...") and all timestamps/empty parens.
 */
function extractInitialDanceStateForStill(raw?: string | null): string {
  const trimmed = (raw || "").trim();
  if (!trimmed || /^(?:out_of_frame|none|n\/a)$/i.test(trimmed)) return "";
  const initialClause = trimmed.split(
    /\s*(?:,?\s*\bthen\b|\bfollowed\s+by\b|\btransitioning\s+(?:in)?to\b|\bshifting\s+(?:in)?to\b|\bmoving\s+(?:in)?to\b|->|→)/i
  )[0];
  return initialClause
    .replace(/\(\s*\d+(?:\.\d+)?(?:\s*[-–]\s*\d+(?:\.\d+)?)?s\s*\)/gi, "")
    .replace(/\b\d+(?:\.\d+)?\s*[-–]\s*\d+(?:\.\d+)?s\b:?\s*/gi, "")
    .replace(/\b\d+(?:\.\d+)?s\b/gi, "")
    .replace(/\b\d+(?:\.\d+)?\s*BPM\b/gi, "")
    .replace(/\(\s*\)/g, "")
    .replace(/\s{2,}/g, " ")
    .replace(/[,;:\-–—\s.]+$/g, "")
    .trim();
}

/**
 * Strips video-only metadata (BPM, timeline timestamps, routine tags, technical IDs)
 * from a single-moment still image description without truncating legitimate pose text.
 */
function sanitizeStillPoseDirective(text?: string | null): string {
  const cleaned = (text || "").trim();
  if (!cleaned) return "";
  return cleaned
    .replace(/\[(?:TREND DANCE|PHASE 2B\.4|TEMPLATE CLONE|FOOTWEAR FALLBACK)[^\]]*\]/gi, "")
    .replace(
      /;?\s*captured\s+mid[- ]moment\s+before\s+the\s+peak\s+action(?:\s*\([^)]*\))?(?:,?\s*NOT\s+a\s+finished\s+frozen\s+smile)?/gi,
      ""
    )
    .replace(/,?\s*NOT\s+a\s+finished\s+frozen\s+smile/gi, "")
    .replace(/\bbefore\s+the\s+main\s+gesture\b/gi, "")
    .replace(/\b\d+(?:\.\d+)?\s*[-–]\s*\d+(?:\.\d+)?s\b:?\s*/gi, "")
    .replace(/\b\d+(?:\.\d+)?\s*BPM\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .replace(/[,;:\-–—\s]+$/g, "")
    .trim();
}

function buildConcreteFashionOpeningPose(params: {
  startState: string;
  weightNote: string;
  handNote: string;
  lookIdx: number;
  outfitContextText: string;
  isNonFullBodyFraming: boolean;
}): string {
  const { startState, weightNote, handNote, lookIdx, outfitContextText, isNonFullBodyFraming } =
    params;

  const cleanedStart = sanitizeStillPoseDirective(startState);
  const combinedSource = `${cleanedStart} ${weightNote}`.trim();

  // Detect supporting leg from actingPlan or alternate cleanly by lookIdx
  const weightOnRight =
    /\bright\s+(?:supporting\s+)?leg\b|chân\s+phải/i.test(combinedSource) &&
    !/\bleft\s+(?:supporting\s+)?leg\b|chân\s+trái/i.test(combinedSource);
  const weightOnLeft =
    /\bleft\s+(?:supporting\s+)?leg\b|chân\s+trái/i.test(combinedSource) ||
    (!weightOnRight && lookIdx % 2 === 0);

  const hasConcreteFootKnee =
    /\b(?:knee|knees|foot|feet|ankle|toes?|heel|stepped|stance)\b/i.test(cleanedStart);
  const hasConcreteLeftRightHands =
    /\bleft\s+(?:hand|arm|fingertips?)\b/i.test(`${cleanedStart} ${handNote}`) &&
    /\bright\s+(?:hand|arm|fingertips?)\b/i.test(`${cleanedStart} ${handNote}`);

  const outfitHasVisibleBag =
    /\b(?:handbag|shoulder\s*bag|crossbody\s*bag|tote\s*bag|purse|clutch|mini\s+bag|bag\s*strap)\b|túi\s*(?:xách|đeo|vai|chéo)/i.test(
      outfitContextText.replace(NEGATED_BAG_PHRASE_RE, " ")
    );

  const legsPart = isNonFullBodyFraming
    ? weightOnLeft
      ? "Weight resting naturally toward her left side with torso angled ~8° off-center and shoulders softly relaxed."
      : "Weight resting naturally toward her right side with torso angled ~8° off-center and shoulders softly relaxed."
    : weightOnLeft
      ? "Standing grounded with weight on her straight left supporting leg; right knee softly relaxed with her right foot placed slightly forward and angled gently outward (~12°), both shoes resting flat and naturally on the floor; hips shifted subtly left with torso angled ~8–10° and right shoulder slightly forward."
      : "Standing grounded with weight on her straight right supporting leg; left knee softly relaxed with her left foot placed slightly forward and angled gently outward (~12°), both shoes resting flat and naturally on the floor; hips shifted subtly right with torso angled ~8–10° and left shoulder slightly forward.";

  const handsPart = hasConcreteLeftRightHands
    ? sanitizeStillPoseDirective(handNote)
    : outfitHasVisibleBag
      ? lookIdx % 2 === 0
        ? "Right hand lightly holds the bag strap near her shoulder/hip without covering the garment; left arm hangs relaxed beside her left thigh with softly curved fingers."
        : "Left hand lightly holds the bag strap near her shoulder/hip without covering the garment; right arm hangs relaxed beside her right thigh with softly curved fingers."
      : [
          "Left hand rests lightly near her left waist/hip with relaxed fingers; right arm hangs naturally beside her right thigh with softly curved fingers.",
          "Right hand rests lightly near her right waist/hip with relaxed fingers; left arm hangs naturally beside her left thigh with softly curved fingers.",
          "Left fingertips gently graze the side drape of the outfit near her thigh; right arm hangs relaxed beside her right hip with naturally curved fingers.",
          "Right elbow is softly bent with her right hand relaxed near her waist; left arm hangs loosely beside her left thigh with relaxed fingers.",
        ][Math.abs(lookIdx) % 4];

  if (hasConcreteFootKnee && hasConcreteLeftRightHands) {
    return [cleanedStart, handsPart].filter(Boolean).join(" ").trim();
  }
  return `${legsPart} ${handsPart}`.trim();
}

export function findAssignedWardrobeItemForScene(
  scene: VideoBriefScene,
  scenes: VideoBriefScene[],
  stylingItems: StylingAccessoryItem[]
): { item: StylingAccessoryItem | null; index: number } {
  if (scene.sceneRole === "intro_bundle") {
    return { item: null, index: -1 };
  }
  if (typeof scene.assignedWardrobeItemId === "number") {
    const idx = stylingItems.findIndex(
      (s) => s.wardrobeItemId === scene.assignedWardrobeItemId
    );
    if (idx !== -1) {
      return { item: stylingItems[idx], index: idx };
    }
  }
  const lookScenes = scenes.filter((s) => s.sceneRole !== "intro_bundle");
  const lookIdx = lookScenes.findIndex(
    (s) => s.sceneNumber === scene.sceneNumber
  );
  if (lookIdx >= 0 && stylingItems[lookIdx]) {
    return { item: stylingItems[lookIdx], index: lookIdx };
  }
  return { item: null, index: -1 };
}

export interface BuildLookbookFlowImagePromptParams {
  scene: VideoBriefScene;
  scenes: VideoBriefScene[];
  assignedItem: StylingAccessoryItem | null;
  stylingItems: StylingAccessoryItem[];
  lookbookConfig: LookbookCampaignConfig;
  kocName?: string | null;
  kocHeightCm?: number | null;
  kocWeightKg?: number | null;
  characterDna?: string | null;
  makeupPresets?: KocMakeupPreset[] | null;
  campaignMakeupPresetId?: string | null;
  campaignHairPresetId?: string | null;
  campaignNailPresetId?: string | null;
  backgroundLabel?: string | null;
  backgroundImageUrl?: string | null;
  homeBackgroundUrls?: Array<string | null | undefined> | null;
  roomAnchorUrl?: string | null;
  qaReport?: TryOnQaReport | null;
}

/**
 * Single Source of Truth for the 6-block 4-reference Lookbook Image Prompt.
 * Used by BOTH Step 3 Web ("Copy Prompt (4 ref)") and Extension Side Panel payload.
 */
export function buildLookbookFlowImagePrompt(
  params: BuildLookbookFlowImagePromptParams
): string {
  const {
    scene,
    scenes,
    assignedItem,
    stylingItems,
    lookbookConfig,
    kocName,
    kocHeightCm,
    kocWeightKg,
    characterDna,
    makeupPresets,
    campaignMakeupPresetId,
    campaignHairPresetId,
    campaignNailPresetId,
    backgroundLabel,
    backgroundImageUrl,
    homeBackgroundUrls,
    roomAnchorUrl,
    qaReport,
  } = params;

  const isIntro = scene.sceneRole === "intro_bundle";
  const look1Scene =
    scenes.find((s) => s.sceneRole !== "intro_bundle") ?? scenes[0];
  const isLook1 = scene.sceneNumber === look1Scene?.sceneNumber;

  const rawMakeups = filterCleanMakeupPresets(makeupPresets);
  const availableMakeups = rawMakeups.some((m) => m.id === "bare_face")
    ? rawMakeups
    : [DEFAULT_MAKEUP_PRESETS[0], ...rawMakeups];

  const effHairId = scene.hairPresetId || campaignHairPresetId || "straight_wispy";
  const effMakeupId =
    scene.makeupPresetId ||
    (isIntro ? "bare_face" : campaignMakeupPresetId || DEFAULT_MAKEUP_PRESET_ID);
  const effNailId =
    scene.nailPresetId ||
    campaignNailPresetId ||
    lookbookConfig.nailPresetId ||
    "natural_clean";

  const hairMeta =
    KOC_HAIR_PRESETS.find((h) => h.id === effHairId) ?? KOC_HAIR_PRESETS[0];
  const makeupMeta =
    availableMakeups.find((m) => m.id === effMakeupId) ??
    availableMakeups.find((m) => m.id === DEFAULT_MAKEUP_PRESET_ID) ??
    availableMakeups.find((m) => m.id === "korean_cafe") ??
    availableMakeups[0];
  const nailDirective = resolveNailPresetDirective(effNailId);

  const heightCm = kocHeightCm || 167;
  const weightKg = kocWeightKg || 48;
  const resolvedName = kocName || "Xu";
  const isPhotoMode = isLookbookPhotoMode(lookbookConfig);
  const photoVibe = lookbookConfig.photoVibe ?? "natural_pretty";
  const isOutdoorCustom = isCustomUploadedBackground({
    backgroundType: lookbookConfig.backgroundType,
    backgroundImageUrl,
    homeBackgroundUrls,
  });
  const isDynamicOutdoorAngle =
    isOutdoorCustom && lookbookConfig.outdoorCameraMode === "dynamic_travel_angle";
  const isTemplateCloneLook =
    !isPhotoMode &&
    (lookbookConfig.actingMode ?? "template_clone") === "template_clone" &&
    !isIntro &&
    !scene.trendPresetId;
  const isPaperDollTemplateClone =
    isTemplateCloneLook && lookbookConfig.templateId === "paper_doll_match_cut";
  const resolvedBg =
    backgroundLabel || (isOutdoorCustom ? "Outdoor / Custom location" : "Locked room");

  const faceRef = resolveKocFaceRef({
    kocFaceUrl: "koc-face",
    makeupPreset: makeupMeta,
  });

  const isActiveDance = Boolean(
    !isIntro &&
      !isPhotoMode &&
      scene.trendPresetId &&
      !isDeprecatedTrendPresetId(scene.trendPresetId)
  );
  const useRoomAnchor = Boolean(!isLook1 && roomAnchorUrl);
  // BUG 07: Never fall back to scene.imagePrompt for outfit description or outfit inference.
  const strippedVisualLock = stripWardrobePositionTag(
    assignedItem?.englishVisualLock
  );
  const cleanVisualLock = strippedVisualLock
    ? isActiveDance
      ? buildEffectiveDanceOutfitLock(strippedVisualLock)
      : strippedVisualLock
    : assignedItem?.name?.trim()
      ? `Outfit set "${assignedItem.name.trim()}" — follow the exact garments and details visible in image 4.`
      : `Follow the exact outfit and details visible in image 4.`;
  const compiledImagePromptDir = stripWardrobePositionTag(scene.imagePrompt);
  const hasCompiledImagePrompt = compiledImagePromptDir.length >= 30;
  const isUserEditedPrompt =
    scene.promptSource === "user_edited" && compiledImagePromptDir.length > 0;
  const presetFraming = scene.trendPresetId
    ? TIKTOK_TREND_PRESET_MAP[scene.trendPresetId]?.framing
    : undefined;
  const isMediumUpperBody =
    !isIntro &&
    (scene.framingEnum === "medium_upper_body" ||
      presetFraming === "medium_upper_body" ||
      (!scene.framingEnum &&
        !presetFraming &&
        /medium\s+upper|mid[- ]?thigh|nửa\s*người|từ\s*đùi/i.test(
          scene.shotType || ""
        )));
  const isCloseupDetail =
    !isIntro &&
    (scene.framingEnum === "closeup_detail" ||
      scene.speakingMode === "veo_lip_sync" ||
      (!scene.framingEnum &&
        /close[- ]?up|cận\s*(?:cảnh|chi\s*tiết|mặt)/i.test(
          scene.shotType || ""
        )));
  const isNonFullBodyFraming = isMediumUpperBody || isCloseupDetail;
  const outfitContextText = [
    assignedItem?.name?.trim() || "",
    strippedVisualLock
      ? isActiveDance
        ? buildEffectiveDanceOutfitLock(strippedVisualLock)
        : strippedVisualLock
      : "",
  ]
    .filter(Boolean)
    .join(" | ");
  const footwearFallbackLine = resolveSmartFootwearFallbackDirective({
    outfitText: outfitContextText,
    isOutdoorCustom,
    isMediumUpperBody: isNonFullBodyFraming,
    isIntro,
  });
  const qaFixLines = buildConciseQaFixDirectives(qaReport, { isIntro });

  const image3RoleLine = isIntro
    ? roomAnchorUrl
      ? isOutdoorCustom
        ? `3. Use image 3 for the outdoor/custom setting ("${resolvedBg}"), ground surface, natural ambient daylight, exposure, white balance, color tone, and camera perspective.`
        : `3. Use image 3 for the room ("${resolvedBg}"), natural daylight, exposure, white balance, color tone, dark walnut floor, and camera perspective.`
      : isOutdoorCustom
        ? `3. Use image 3 for the outdoor/custom setting ("${resolvedBg}"), natural ambient daylight, exposure, white balance, color tone, and camera perspective.`
        : `3. Use image 3 for the room ("${resolvedBg}"), architecture, natural daylight, exposure, white balance, color tone, and camera perspective.`
    : useRoomAnchor
      ? isDynamicOutdoorAngle
        ? `3. Keep the same outdoor location ("${resolvedBg}"), sky palette, natural ambient daylight, exposure, white balance, and color tone from image 3 while shifting the camera angle naturally by 15–25° for this shot. Ignore any previous clothing, hair, pose, or expression in image 3.`
        : isMediumUpperBody
          ? `3. Match the ${isOutdoorCustom ? "location, ambient daylight" : "room, daylight"}, exposure, white balance, color tone, and camera perspective in image 3. If ${resolvedName} appears there in a comparable medium upper-body shot, also match her apparent scale and head-to-shoulder balance in the frame; if image 3 is an empty ${isOutdoorCustom ? "scene" : "room"}, inherit only the environment, daylight, color tone, and perspective. Ignore her previous clothing, hair, pose, and expression.`
          : `3. Match the ${isOutdoorCustom ? "location, ground surface, ambient daylight" : "room, daylight"}, exposure, white balance, color tone, and camera perspective in image 3. If ${resolvedName} appears there in a comparable full-body shot, strictly match her apparent height and scale relative to ${isOutdoorCustom ? "the surroundings" : "doors and furniture"}, her head-to-torso-to-waist-to-leg proportions and waistline height in the frame, standing depth, and exact ${isOutdoorCustom ? "ground" : "floor"} contact position where compatible with this look's pose${isActiveDance ? " (without forcing identical joint positions, foot placement, or strict center when the opening dance stance differs)" : ""}. If image 3 is an empty ${isOutdoorCustom ? "scene" : "room"}, inherit only the environment, daylight, color tone, and perspective. Ignore her previous clothing, hair, pose, and expression.`
      : isOutdoorCustom
        ? `3. Use image 3 for the original outdoor/custom setting ("${resolvedBg}"), ground surface, natural ambient daylight, exposure, white balance, color tone, and camera perspective.`
        : `3. Use image 3 for the original room ("${resolvedBg}"), architecture, natural daylight, exposure, white balance, color tone, and camera perspective.`;

  const hasFootwearFallback = Boolean(footwearFallbackLine);
  const image4RoleLine = isActiveDance
    ? hasFootwearFallback
      ? `4. Use image 4 only for this look's garments, jewelry, and wearable accessories (footwear is supplemented below since shoes are not visible in image 4). Omit bags, bag straps and handheld props even if visible in image 4, reconstructing occluded fabric cleanly so both hands stay empty for dancing. Preserve garment straps visible in image 4. Ignore the reference model's face, hair, skin tone, physique, pose, and image 4's lighting or color filter, and do not carry over any outfit from image 3 or earlier looks.`
      : `4. Use image 4 only for this look's garments, footwear, jewelry, and wearable accessories. Omit bags, bag straps and handheld props even if visible in image 4, reconstructing occluded fabric cleanly so both hands stay empty for dancing. Preserve garment straps and footwear straps visible in image 4. Ignore the reference model's face, hair, skin tone, physique, pose, and image 4's lighting or color filter, and do not carry over any outfit from image 3 or earlier looks.`
    : hasFootwearFallback
      ? `4. Use image 4 only for this look's garments and the accessories visible in image 4 (footwear is supplemented below since shoes are not visible in image 4). Ignore the reference model's face, hair, skin tone, physique, pose, and image 4's lighting or color filter, and do not carry over any outfit from image 3 or earlier looks.`
      : `4. Use image 4 only for this look's garments and the accessories visible in image 4. Ignore the reference model's face, hair, skin tone, physique, pose, and image 4's lighting or color filter, and do not carry over any outfit from image 3 or earlier looks.`;

  const hasPoseRefImage = Boolean(scene.poseRefImageUrl?.trim());
  const poseRefNumber = isIntro ? 4 : 5;
  const image5PoseRoleLine = hasPoseRefImage
    ? `${poseRefNumber}. Use image ${poseRefNumber} ONLY as the Pose & Camera-Angle Reference (ignore its mannequin surface, depth shading, or any model's face, hair, body build, outfit, or background — strictly keep ${resolvedName}'s face from image 1, 167cm/48kg proportions from image 2, environment from image 3, and outfit from image 4).`
    : null;

  const openingLines = isIntro
    ? [
        `Create one photorealistic vertical 9:16 fashion photograph of ${resolvedName} for an outfit-haul intro scene. Use only the ${hasPoseRefImage ? "four" : "three"} images attached to this message, in the order listed below. Show one person in a single scene, with no text, watermarks, collage, or alternate views.`,
        ``,
        `1. Use image 1 as the exact reference for ${resolvedName}'s face, natural skin tone${faceRef.isMakeupRef ? `, and light "${faceRef.label}" makeup` : " (apply the selected makeup described below)"}.`,
        `2. Use image 2 for her natural build and body proportions (${heightCm}cm, ${weightKg}kg).`,
        image3RoleLine,
        ...(image5PoseRoleLine ? [image5PoseRoleLine] : []),
      ]
    : [
        `Create one photorealistic vertical 9:16 fashion photograph of ${resolvedName} wearing the outfit in image 4. Use only the ${hasPoseRefImage ? "five" : "four"} images attached to this message, in the order listed below. Show one person in a single scene, with no text, watermarks, collage, split frames, or alternate views.`,
        ``,
        `1. Use image 1 as the exact reference for ${resolvedName}'s face, natural skin tone${faceRef.isMakeupRef ? `, and light "${faceRef.label}" makeup` : " (apply the selected makeup described below)"}.`,
        `2. Use image 2 for her natural build and body proportions (${heightCm}cm, ${weightKg}kg).`,
        image3RoleLine,
        image4RoleLine,
        ...(image5PoseRoleLine ? [image5PoseRoleLine] : []),
      ];

  const introBlock = isIntro
    ? buildIntroBundlePromptDirective({
        introStyle: lookbookConfig.introStyle,
        setCount: stylingItems.length,
        colorSummary: stylingItems
          .map((s) => s.name)
          .slice(0, 4)
          .join(", "),
      })
    : null;

  const bodyOnlyCharacterDna = extractBodyOnlyFromCharacterDna(characterDna);
  const makeupLine = faceRef.isMakeupRef
    ? `- Makeup (${makeupMeta?.name}, matching image 1): Keep the exact "${makeupMeta?.name}" makeup already seen in image 1 (preserving its eye definition, blush, and lip color clearly at full-body distance without washing it out or adding artificial beauty filters).`
    : `- Makeup (${makeupMeta?.name}): ${softenGlassSkinDirective(makeupMeta?.englishDirective)}`;

  const identityAndPresetsBlock = [
    `IDENTITY, SKIN, MAKEUP, HAIR & NAILS:`,
    `- Face & Skin: Keep ${resolvedName}'s exact facial bone structure, natural almond eyes, eyelid fold, nose bridge, lip fullness, and soft natural oval jawline from image 1 (STRICTLY NO doll/Douyin eyes, NO artificial V-line jaw, NO generic AI face drift). Preserve authentic fair-rosy Vietnamese skin tone with unretouched candid iPhone photo texture, subtle natural sensor grain, and fine realistic skin micro-texture matching the exact ${isOutdoorCustom ? "outdoor" : "indoor room"} lighting, exposure, and color temperature of her neck, arms, and image 3 — ZERO beauty-app airbrushing, plastic smoothing, or porcelain whitewash. Never copy any face or skin smoothing from image 3.`,
    bodyOnlyCharacterDna
      ? `- Character Body DNA (build & proportions only; facial identity comes strictly from image 1): ${bodyOnlyCharacterDna}`
      : null,
    makeupLine,
    `- Hairstyle (${hairMeta?.name}): ${(hairMeta?.englishDirective || "").trim().replace(/\.+$/, "")}. Match the natural hair density and soft, natural volume from image 1 and image 2 — neither overly puffy or bulky at the crown or sides nor flattened against the head.`,
    `- Nails: ${nailDirective}`,
  ]
    .filter((l) => l !== null)
    .join("\n");

  const useIndoorFullBodyCOrCPlus =
    !isIntro && !isOutdoorCustom && !isNonFullBodyFraming;
  const bodyBlock = [
    `BODY PROPORTIONS:`,
    useIndoorFullBodyCOrCPlus
      ? buildLookbookIndoorFullBodyProportionsBlock({
          kocName: resolvedName,
          heightCm,
          weightKg,
          outfitText: outfitContextText,
        })
      : isPhotoMode && !isIntro
        ? buildPhotoLookbookBodyLockDirective({
            heightCm,
            weightKg,
            outfitText: outfitContextText,
          })
        : `- ${buildLookbookBodyLockDirective({
            heightCm,
            weightKg,
            outfitText: outfitContextText,
            isMediumUpperBody,
          })}`,
  ].join("\n");

  const hasLongPants = hasLongPantsForHemRule(outfitContextText);
  const outfitBlock = isIntro
    ? `INTRO SCENE DIRECTION:\n${introBlock}`
    : [
        `OUTFIT & ACCESSORIES (IMAGE 4 ONLY):`,
        `- ${cleanVisualLock}`,
        isActiveDance
          ? hasFootwearFallback
            ? `- Match only the garments, jewelry, and wearable accessories visible in image 4 (neckline, sleeves/straps, layering, fit, fabric, color, pattern, hem length). Omit bags, bag straps and handheld props. Preserve garment straps visible in image 4. Sole exception: follow the footwear pairing below because shoes are not shown in image 4.`
            : `- Match only the garments, footwear, jewelry, and wearable accessories visible in image 4 (neckline, sleeves/straps, layering, fit, fabric, color, pattern, hem length). Omit bags, bag straps and handheld props. Preserve garment straps and footwear straps visible in image 4.`
          : hasFootwearFallback
            ? `- Match only the garments and accessories visible in image 4 (neckline, sleeves/straps, layering, fit, fabric, color, pattern, hem length). Do not invent trims or props not shown in image 4 (sole exception: follow the footwear pairing below because shoes are not visible in image 4).`
            : `- Match only the garments, footwear, and accessories visible in image 4 (neckline, sleeves/straps, layering, fit, fabric, color, pattern, hem length). Do not invent trims or props not shown in image 4.`,
        !isNonFullBodyFraming
          ? hasLongPants
            ? `- Feet & hem: Keep both feet and shoe soles inside the frame with ${isOutdoorCustom ? "ground" : "floor"} margin below; let the long pant hem drape naturally over part of the shoes without shortening the pants.`
            : `- Feet framing: Keep both feet and shoe soles cleanly inside the frame with ${isOutdoorCustom ? "ground" : "floor"} margin below.`
          : null,
        footwearFallbackLine ? `- ${footwearFallbackLine}` : null,
      ]
        .filter((l) => l !== null)
        .join("\n");

  const qaBlock =
    qaFixLines.length > 0
      ? `PRIORITY QA CORRECTIONS (APPLY FROM THE 4 ATTACHED IMAGES):\n${qaFixLines.join("\n")}`
      : null;

  // Isolated Still-Photo Lookbook branch (TikTok Photo Carousel)
  if (isPhotoMode && !isIntro) {
    const lookScenes = scenes.filter((s) => s.sceneRole !== "intro_bundle");
    const lookIdx = Math.max(
      0,
      lookScenes.findIndex((s) => s.sceneNumber === scene.sceneNumber)
    );
    const usedPoseIds = new Set<string>();
    let assigned: ReturnType<typeof assignPhotoDirectionForLook> | null = null;
    for (let i = 0; i <= lookIdx; i++) {
      const scAt = lookScenes[i];
      const itemAt = scAt
        ? findAssignedWardrobeItemForScene(scAt, scenes, stylingItems).item
        : assignedItem;
      // BUG 07: Never pull scene.imagePrompt into outfit inference for photo pose selection
      const lockAt = stripWardrobePositionTag(itemAt?.englishVisualLock);
      assigned = assignPhotoDirectionForLook({
        lookIndex: i,
        outfitText: `${itemAt?.name || scAt?.title || ""} ${lockAt}`.trim(),
        vibe: photoVibe,
        isOutdoor: isOutdoorCustom,
        usedPoseIds,
      });
    }

    const poseSection = [
      `SINGLE-MOMENT POSE & EXPRESSION:`,
      isUserEditedPrompt
        ? `- Custom Direction: ${compiledImagePromptDir}`
        : assigned
          ? `- Pose: ${assigned.pose.poseEn}`
          : `- Pose: ${sanitizeStillPoseDirective(scene.actingPlan?.startFrameState) || "Natural relaxed standing pose with weight shifted gently onto one leg."}`,
      isUserEditedPrompt
        ? null
        : assigned
          ? `- Expression & Gaze: ${assigned.expression.expressionEn}`
          : `- Expression & Gaze: ${extractSingleMomentExpressionForStill(scene.actingPlan?.initialExpression || scene.expressionAndGaze)}`,
      `- Capture one single candid still moment (never copy a stiff catalog stance from image 4).`,
    ]
      .filter((l) => l !== null)
      .join("\n");

    const cameraSection = [
      `CAMERA, FRAMING & ENVIRONMENT:`,
      buildPhotoLookbookCameraDirective({
        isOutdoorCustom,
        isDynamicOutdoorAngle,
        shotType: scene.shotType,
        cameraMovement: scene.cameraMovement,
        resolvedBg,
        useRoomAnchor,
      }),
    ].join("\n");

    const assembledPhotoPrompt = [
      ...openingLines,
      ``,
      identityAndPresetsBlock,
      ``,
      bodyBlock,
      ``,
      outfitBlock,
      qaBlock ? `\n${qaBlock}` : null,
      ``,
      poseSection,
      ``,
      cameraSection,
    ]
      .filter((l) => l !== null)
      .join("\n");

    return applyPoseAndAngleToPrompt(assembledPhotoPrompt, scene, {
      refNumber: poseRefNumber,
      isUpperBody: isNonFullBodyFraming,
    });
  }

  // Video Lookbook (Fashion Showcase, Template Clone, Active Dance, or Intro)
  const cameraSection = (() => {
    const isIntroCloseup = isIntro && scene.framingEnum === "medium_closeup_intro";
    if (isCloseupDetail) {
      return [
        `CAMERA, FRAMING & ENVIRONMENT:`,
        `- Candid vertical 9:16 close-up detail shot in "${resolvedBg}" (${isOutdoorCustom ? "natural outdoor ambient daylight" : "natural room daylight, interior lamps OFF"}), focused cleanly on the requested detail area without forcing full-body framing or showing feet.`,
      ].join("\n");
    }
    if (isIntroCloseup || isMediumUpperBody || isOutdoorCustom) {
      return [
        `CAMERA, FRAMING & ENVIRONMENT:`,
        `- ${buildCameraFramingDirective({
          isOutdoorCustom,
          isDynamicOutdoorAngle,
          isIntroCloseup,
          isMediumUpperBody,
          shotType: scene.shotType,
          cameraMovement: scene.cameraMovement,
          resolvedBg,
          heightCm,
          weightKg,
        })}`,
        `- Natural candid 9:16 photograph in authentic daylight, realistic fabric creases, no text or watermarks.`,
      ].join("\n");
    }

    return [
      `CAMERA, FRAMING & ENVIRONMENT:`,
      buildLookbookIndoorFullBodyCameraDirective({
        resolvedBg,
        useRoomAnchor,
        isPaperDollAxis: isPaperDollTemplateClone,
        isActiveDance,
      }),
    ].join("\n");
  })();

  const poseAndExpressionSection = (() => {
    if (isIntro) {
      if (isUserEditedPrompt) {
        return [
          `SINGLE-MOMENT POSE & EXPRESSION:`,
          `- Custom Direction: ${compiledImagePromptDir}`,
        ].join("\n");
      }
      const introPoseLine =
        hasCompiledImagePrompt &&
        !HAS_MULTI_ACTION_SEQUENCE_RE.test(compiledImagePromptDir)
          ? sanitizeStillPoseDirective(compiledImagePromptDir)
          : `Relaxed candid standing stance holding the folded outfit bundle naturally.`;
      const introPoseHasExpr = HAS_EXPRESSION_OR_GAZE_RE.test(introPoseLine);
      return [
        `SINGLE-MOMENT POSE & EXPRESSION:`,
        `- Pose: ${introPoseLine}`,
        introPoseHasExpr
          ? null
          : `- Expression & Gaze: ${extractSingleMomentExpressionForStill(scene.actingPlan?.initialExpression || scene.expressionAndGaze)}`,
      ]
        .filter((l) => l !== null)
        .join("\n");
    }

    if (isActiveDance && scene.trendPresetId) {
      if (isUserEditedPrompt) {
        return [
          `SINGLE-MOMENT OPENING DANCE POSE & EXPRESSION:`,
          `- Custom Direction: ${compiledImagePromptDir}`,
          `- Keep both hands empty while holding this opening dance pose (do not force arms down, a fashion pose, or strict center if the dance stance shifts).`,
        ].join("\n");
      }
      const preset = TIKTOK_TREND_PRESET_MAP[scene.trendPresetId];
      // BUG 02: Reject legacy/corrupted AI dance prompts with positive bag-holding or multi-action sequences,
      // while preserving valid poses that mention negated bag phrases like "no shoulder bag".
      const compiledDanceUsable =
        hasCompiledImagePrompt &&
        !hasBagHoldingActionInPose(compiledImagePromptDir) &&
        !HAS_MULTI_ACTION_SEQUENCE_RE.test(compiledImagePromptDir);
      const firstSeg = preset?.sourceData?.choreographyTimeline?.[0];
      const structuredOpeningFallback = firstSeg
        ? (() => {
            const torsoInit = extractInitialDanceStateForStill(firstSeg.torso);
            const shouldersInit = extractInitialDanceStateForStill(firstSeg.shoulders);
            const rightHandInit = extractInitialDanceStateForStill(firstSeg.rightHand);
            const leftHandInit = extractInitialDanceStateForStill(firstSeg.leftHand);
            const footworkInit = !isMediumUpperBody
              ? extractInitialDanceStateForStill(firstSeg.footwork)
              : "";
            return [
              torsoInit ? `Torso: ${torsoInit}` : "",
              shouldersInit ? `Shoulders: ${shouldersInit}` : "",
              rightHandInit ? `Right hand: ${rightHandInit}` : "",
              leftHandInit ? `Left hand: ${leftHandInit}` : "",
              footworkInit ? `Footwork: ${footworkInit}` : "",
            ]
              .filter(Boolean)
              .join(" | ");
          })()
        : "";
      const dancePoseLine = compiledDanceUsable
        ? sanitizeStillPoseDirective(compiledImagePromptDir)
        : sanitizeStillPoseDirective(
            structuredOpeningFallback || preset?.imageStartFrameDirective
          ) ||
          "Upright front-facing opening dance stance with soft knees and both hands empty and ready for choreography.";
      const dancePoseHasExpr = HAS_EXPRESSION_OR_GAZE_RE.test(dancePoseLine);
      const danceExprLine = extractSingleMomentExpressionForStill(
        firstSeg?.facialExpression ||
          scene.actingPlan?.initialExpression ||
          scene.expressionAndGaze
      );
      return [
        `SINGLE-MOMENT OPENING DANCE POSE & EXPRESSION:`,
        `- Opening Pose: ${dancePoseLine}`,
        `- Keep both hands empty while holding this opening dance pose (do not force arms down, a fashion pose, or strict center if the dance stance shifts).`,
        dancePoseHasExpr ? null : `- Expression & Gaze: ${danceExprLine}`,
      ]
        .filter((l) => l !== null)
        .join("\n");
    }

    if (isTemplateCloneLook) {
      if (isUserEditedPrompt) {
        return [
          `SINGLE-MOMENT POSE & EXPRESSION:`,
          `- Custom Direction: ${compiledImagePromptDir}`,
        ].join("\n");
      }
      const templatePoseLine = isPaperDollTemplateClone
        ? `Stand front-facing centered on the vertical axis with natural grounded poise and subtle garment/bag hand placement only (no 180° turn, no stepping off-axis, no back-turned pose).`
        : hasCompiledImagePrompt &&
            !HAS_MULTI_ACTION_SEQUENCE_RE.test(compiledImagePromptDir)
          ? sanitizeStillPoseDirective(compiledImagePromptDir)
          : `Clean grounded front-facing stance aligned with the template axis (no exaggerated turns or theatrical gestures).`;
      const templatePoseHasExpr = HAS_EXPRESSION_OR_GAZE_RE.test(templatePoseLine);
      return [
        `SINGLE-MOMENT POSE & EXPRESSION:`,
        `- Pose: ${templatePoseLine}`,
        templatePoseHasExpr
          ? null
          : `- Expression & Gaze: Calm, poised minimalist editorial expression with soft lively eyes, gently relaxed lips with a subtle hint of natural warmth (no open-tooth smile, wink, pout, or closed eyes), and a natural 3–5° head tilt.`,
      ]
        .filter((l) => l !== null)
        .join("\n");
    }

    // Standard Video Fashion Showcase — ONE opening pose, ONE hand configuration, ONE initial expression
    if (isUserEditedPrompt) {
      return [
        `SINGLE-MOMENT POSE & EXPRESSION:`,
        `- Custom Direction: ${compiledImagePromptDir}`,
      ].join("\n");
    }

    const startState = (scene.actingPlan?.startFrameState || "").trim();
    const weightNote = (scene.actingPlan?.bodyWeightShift || "").trim();
    const handNote = (scene.actingPlan?.handOccupancy || "").trim();
    const lookScenesForPose = scenes.filter((s) => s.sceneRole !== "intro_bundle");
    const fashionLookIdx = Math.max(
      0,
      lookScenesForPose.findIndex((s) => s.sceneNumber === scene.sceneNumber)
    );

    const concreteOpeningPose = buildConcreteFashionOpeningPose({
      startState:
        startState ||
        (scene.motionPlan?.startingPose
          ? `${scene.motionPlan.startingPose}`
          : ""),
      weightNote,
      handNote,
      lookIdx: fashionLookIdx,
      outfitContextText,
      isNonFullBodyFraming,
    });
    const rawFashionExpr =
      scene.actingPlan?.initialExpression || scene.expressionAndGaze || "";
    const frontSafeFashionExpr =
      /\b(?:over\s+(?:her|the)\s+shoulder|glanc(?:e|es|ing)\s+back|look(?:s|ing)?\s+back\s+over)\b/i.test(
        rawFashionExpr
      )
        ? "warm natural soft closed-lip smile looking directly into the lens with bright relaxed eyes"
        : rawFashionExpr;
    const singleExpr = extractSingleMomentExpressionForStill(
      frontSafeFashionExpr
    );

    return [
      `SINGLE-MOMENT POSE & EXPRESSION:`,
      `- Opening Pose: ${concreteOpeningPose}`,
      `- Expression & Gaze: ${singleExpr}`,
    ].join("\n");
  })();

  const assembledVideoPrompt = [
    ...openingLines,
    ``,
    identityAndPresetsBlock,
    ``,
    bodyBlock,
    ``,
    outfitBlock,
    qaBlock ? `\n${qaBlock}` : null,
    ``,
    poseAndExpressionSection,
    ``,
    cameraSection,
  ]
    .filter((l) => l !== null)
    .join("\n");

  return applyPoseAndAngleToPrompt(assembledVideoPrompt, scene, {
    refNumber: poseRefNumber,
    isUpperBody: isNonFullBodyFraming,
  });
}

export const REF40_USER_MANUAL_MARKER = "User Manual Direction (Preserved):";

const REF40_AUDIO_LINE_RE =
  /Quiet natural (?:outdoor atmosphere|room tone) and soft footsteps only,\s*0%\s*speech,\s*zero talking,\s*zero music\.?/i;

function stripUntouchedRef40SystemSegments(text: string): string {
  let body = text.trim();
  if (!body) return "";
  // Strip known untouched ref-40 camera header (both static tripod & dynamic travel variants)
  body = body.replace(
    /^Vertical 9:16 real-time 1\.0x(?:\s*\(\d+s\))?[^\n]*?(?:35mm perspective\.|(?=\s*A tall, slender young Vietnamese woman))\s*/i,
    ""
  );
  // Strip known untouched ref-40 subject sentence referencing Ingredient 1 & Ingredient 2
  body = body.replace(
    /^A tall, slender young Vietnamese woman \([^)]*\)[^\n]*?(?:Ingredient\s*1[\s\S]*?Ingredient\s*2|Ingredient\s*2[\s\S]*?Ingredient\s*1)[^.\n]*\.\s*/i,
    ""
  );
  // Strip ONLY untouched system 4-beat ref-40 timeline sentences (4s / 6s / 8s, legacy & V3)
  // so any beat whose wording was hand-edited by the user is 100% preserved.
  body = body.replace(
    /\b0\.0-(?:1\.2|1\.5|2\.0)s:\s*At everyday walking speed,\s*she steps (?:into frame from the (?:left|right) side along the pathway toward center frame|out from the open (?:left|right)(?: hallway)? doorway into center (?:hallway|room))[^.\n]*\.\s*/gi,
    ""
  );
  body = body.replace(
    /\b(?:1\.2-2\.6|1\.5-3\.5|2\.0-4\.8)s:\s*She pauses (?:facing forward )?in center frame to (?:show|reveal) the outfit silhouette,[^.\n]*\.\s*/gi,
    ""
  );
  body = body.replace(
    /\b(?:2\.6-3\.6|3\.5-5\.5|4\.8-7\.2)s:\s*She pivots (?:smoothly )?to her (?:left|right)[^.\n]*revealing the back drape and natural fabric movement as she walks (?:out toward the (?:left|right) side of the frame|back toward the (?:left|right)(?: hallway)? doorway)\.\s*/gi,
    ""
  );
  body = body.replace(
    /\b(?:3\.6-4\.0|5\.5-6\.0|7\.2-8\.0)s:\s*Natural exit momentum (?:clearing the left edge of the frame calmly|passing calmly back into the doorway) \(zero new pose\)\.\s*/gi,
    ""
  );
  // Strip any remaining system audio line
  body = body.replace(new RegExp(REF40_AUDIO_LINE_RE.source, "gi"), "");
  return body.replace(/\s{2,}/g, " ").trim();
}

/**
 * R04: Extracts full, untruncated user manual instructions from:
 * 1) A previously compiled ref-40 Ingredients prompt (containing REF40_USER_MANUAL_MARKER or legacy Custom direction:),
 * 2) A copied ref-40 Ingredients prompt where user appended notes directly after the audio line (no marker),
 * 3) A directly hand-edited ref-40 Ingredients prompt (stripping only untouched system header/timeline/audio boilerplate),
 * 4) A First-Frame compiled Section 5 containing `- User Manual Direction (Preserved): ...`, or
 * 5) Plain manual user prose.
 * Never truncates user content (no 260-char slice).
 */
export function extractManualContentFromRef40Ingredients(rawPrompt: string): string {
  const trimmed = (rawPrompt || "").trim();
  if (!trimmed) return "";

  const markerIdx = trimmed.indexOf(REF40_USER_MANUAL_MARKER);
  if (markerIdx !== -1) {
    const afterMarker = trimmed
      .slice(markerIdx + REF40_USER_MANUAL_MARKER.length)
      .trim();
    return afterMarker
      .replace(new RegExp(`\\n*${REF40_AUDIO_LINE_RE.source}\\s*$`, "i"), "")
      .trim();
  }

  const legacyCustomMatch = trimmed.match(
    /Custom direction:\s*([\s\S]*?)(?=\s+Quiet natural (?:outdoor atmosphere|room tone)|$)/i
  );
  if (legacyCustomMatch?.[1]?.trim()) {
    return legacyCustomMatch[1].trim();
  }

  // Case 2: Copied ref-40 Ingredients prompt with direct user note appended after the system audio line
  const audioMatch = trimmed.match(REF40_AUDIO_LINE_RE);
  if (audioMatch && typeof audioMatch.index === "number") {
    const beforeAudio = trimmed.slice(0, audioMatch.index).trim();
    const afterAudio = trimmed
      .slice(audioMatch.index + audioMatch[0].length)
      .trim();
    const customBefore = stripUntouchedRef40SystemSegments(beforeAudio);
    const combined = [customBefore, afterAudio].filter(Boolean).join("\n").trim();
    return combined;
  }

  // Case 3: Directly edited ref-40 Ingredients prompt without audio line
  const stripped = stripUntouchedRef40SystemSegments(trimmed);
  return stripped || trimmed;
}

export interface BuildRef40IngredientsVeoPromptParams {
  outfitSummary?: string | null;
  kocHeightCm?: number | null;
  kocWeightKg?: number | null;
  hairDirective?: string | null;
  makeupDirective?: string | null;
  roomLabel?: string | null;
  backgroundType?: LookbookBackgroundType;
  outdoorCameraMode?: LookbookOutdoorCameraMode;
  cameraAngleDirective?: string | null;
  clipSec?: 4 | 6 | 8;
  closedLipOnly?: boolean;
  actingMode?: ActingMode | null;
  actingPlan?: SceneActingPlan | null;
  expressionAndGaze?: string | null;
  actionDescription?: string | null;
  microActions?: string[] | null;
  hasBag?: boolean;
  customUserDirection?: string | null;
}

function sanitizeRef40Clause(text?: string | null, maxLen = 140): string {
  return (text || "")
    .replace(/\s+/g, " ")
    .replace(/\.+$/g, "")
    .trim()
    .slice(0, maxLen);
}

/**
 * Deterministic cinematic Veo 3 prompt exclusively for
 * Template 2 (`doorway_walk_editorial` / `ref-40`) using Google Flow's
 * `Ingredients to Video` mode (Ingredient 1 = outfit, Ingredient 2 = KOC face).
 * Preserves Ref-40's mandatory doorway/pathway walk-in -> center reveal -> left pivot exit
 * while carrying EACH Look's distinct choreography (`actingPlan`, `expressionAndGaze`,
 * `microActions`, `actingMode`) and 100% of untruncated manual user instructions (R04).
 */
export function buildRef40IngredientsVeoPrompt(
  params: BuildRef40IngredientsVeoPromptParams
): string {
  const heightCm = params.kocHeightCm || 167;
  const weightKg = params.kocWeightKg || 48;
  const clipSec: 4 | 6 | 8 = params.clipSec ?? 6;
  const isOutdoor = params.backgroundType === "outdoor_custom";
  const outfitTextRaw = params.outfitSummary?.trim() || "";
  const hasRealBag =
    params.hasBag ??
    /\b(?:bag|handbag|backpack|crossbody|tote|clutch|satchel|purse|túi|balo)\b/i.test(
      outfitTextRaw
    );
  const outfitLine = outfitTextRaw
    ? `wearing the exact full outfit from Ingredient 1 (${outfitTextRaw.slice(0, 140)})`
    : "wearing the exact full outfit and shoes from Ingredient 1";

  const presetDetails: string[] = [];
  if (params.hairDirective?.trim()) {
    presetDetails.push(`hair: ${params.hairDirective.trim().slice(0, 90)}`);
  }
  if (params.makeupDirective?.trim()) {
    presetDetails.push(
      `makeup: ${softenGlassSkinDirective(params.makeupDirective.trim()).slice(0, 90)}`
    );
  }
  const presetClause =
    presetDetails.length > 0 ? ` (${presetDetails.join("; ")})` : "";

  const plan = params.actingPlan ?? null;
  const entryGaze =
    sanitizeRef40Clause(plan?.initialExpression, 110) ||
    "eyes glancing briefly toward her step before lifting naturally";

  // Pick a Look-specific center gesture without inventing unlisted bags or props
  const rawCenterAction =
    sanitizeRef40Clause(plan?.primaryAction, 130) ||
    sanitizeRef40Clause(params.microActions?.[0], 110) ||
    (hasRealBag
      ? "one hand resting lightly on her bag strap while the free hand smooths the side seam"
      : "her free hand lightly smoothing the side seam or garment edge");
  const safeCenterAction =
    !hasRealBag && /\b(?:bag|handbag|strap|túi)\b/i.test(rawCenterAction)
      ? "her free hand lightly smoothing the garment edge or fabric drape"
      : rawCenterAction;

  const rawPeakExpr =
    sanitizeRef40Clause(plan?.peakExpression || plan?.reaction || params.expressionAndGaze, 120) ||
    "calm poised gaze";
  const expressionClause = params.closedLipOnly
    ? `${rawPeakExpr.replace(/\b(?:open-tooth|parted\s+lips)\b/gi, "closed-lip")} (lips stay naturally closed)`
    : rawPeakExpr;

  const weightClause =
    sanitizeRef40Clause(plan?.bodyWeightShift, 100) ||
    "settling naturally onto her supporting leg with soft shoulders";

  const modePacingHint =
    params.actingMode === "expressive_anti_ai"
      ? "overlapping her gaze, gesture, and expression naturally"
      : "keeping the calm effortless cadence of the reference";

  const exitLead =
    sanitizeRef40Clause(plan?.endingState, 120) ||
    "beginning to turn away smoothly before the expression fades";

  const manualBlock = params.customUserDirection?.trim()
    ? `\n${REF40_USER_MANUAL_MARKER} ${params.customUserDirection.trim()}`
    : "";

  const t =
    clipSec === 4
      ? { p1: "0.0-1.2s", p2: "1.2-2.6s", p3: "2.6-3.6s", p4: "3.6-4.0s" }
      : clipSec === 8
        ? { p1: "0.0-2.0s", p2: "2.0-4.8s", p3: "4.8-7.2s", p4: "7.2-8.0s" }
        : { p1: "0.0-1.5s", p2: "1.5-3.5s", p3: "3.5-5.5s", p4: "5.5-6.0s" };

  // Strict Ingredients role ordering: Ingredient 1 (outfit) BEFORE Ingredient 2 (face)
  const subjectLine = `A tall, slender young Vietnamese woman (${heightCm}cm, ${weightKg}kg, long proportional legs) ${outfitLine}, with the exact face from Ingredient 2${presetClause}.`;

  if (isOutdoor) {
    const isDynamic = params.outdoorCameraMode === "dynamic_travel_angle";
    const locationLine = params.roomLabel?.trim()
      ? `in a natural outdoor/custom fashion setting (${params.roomLabel.trim()}) matching the background reference with authentic ambient daylight and natural depth of field`
      : "in a natural outdoor fashion location matching the background reference with authentic ambient daylight and natural depth of field";
    const cameraLine = isDynamic
      ? params.cameraAngleDirective?.trim()
        ? `Vertical 9:16 real-time 1.0x (${clipSec}s) travel fashion lookbook shot ${locationLine}; ${params.cameraAngleDirective.trim()}`
        : `Vertical 9:16 real-time 1.0x (${clipSec}s) handheld travel fashion lookbook shot ${locationLine}, true-to-life 35mm perspective.`
      : `Vertical 9:16 real-time 1.0x (${clipSec}s) fashion lookbook shot on a locked eye-level static tripod ${locationLine} (zero handheld camera shake), true-to-life 35mm perspective.`;

    const core = [
      cameraLine,
      subjectLine,
      `${t.p1}: At everyday walking speed, she steps into frame from the left side along the pathway toward center frame, ${entryGaze}.`,
      `${t.p2}: She pauses in center frame to reveal the outfit silhouette, ${weightClause}, ${safeCenterAction} while showing ${expressionClause}, ${modePacingHint}.`,
      `${t.p3}: She pivots smoothly to her left (${exitLead}), revealing the back drape and natural fabric movement as she walks out toward the left side of the frame.`,
      `${t.p4}: Natural exit momentum clearing the left edge of the frame calmly (zero new pose).`,
      `Quiet natural outdoor atmosphere and soft footsteps only, 0% speech, zero talking, zero music.`,
    ].join(" ");
    return `${core}${manualBlock}`;
  }

  const roomLine = params.roomLabel?.trim()
    ? `in a bright minimalist apartment living room (${params.roomLabel.trim()}) with warm off-white walls, dark walnut wood flooring, and an open hallway doorway on the right`
    : "in a bright minimalist apartment living room with warm off-white walls, dark walnut wood flooring, and an open hallway doorway on the right";

  const core = [
    `Vertical 9:16 real-time 1.0x (${clipSec}s) fashion lookbook shot on a locked eye-level static tripod ${roomLine} (zero handheld shake, zero outdoor wind), soft natural morning daylight, true-to-life 35mm perspective.`,
    subjectLine,
    `${t.p1}: At everyday walking speed, she steps out from the open right hallway doorway into center room, ${entryGaze}.`,
    `${t.p2}: She pauses in center frame to reveal the outfit silhouette, ${weightClause}, ${safeCenterAction} while showing ${expressionClause}, ${modePacingHint}.`,
    `${t.p3}: She pivots smoothly to her right (${exitLead}), revealing the back drape and natural fabric movement as she walks back toward the right hallway doorway.`,
    `${t.p4}: Natural exit momentum passing calmly back into the doorway (zero new pose).`,
    `Quiet natural room tone and soft footsteps only, 0% speech, zero talking, zero music.`,
  ].join(" ");
  return `${core}${manualBlock}`;
}
