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
    `Match Xu's exact tall, lean, long-legged physique from Reference 2 (KOC Full-Body photo) across EVERY environment and pose: ` +
    `keep her head SMALL and refined (~1/7.5 to 1/8 of her total standing height — STRICTLY NEVER enlarge her head to match Reference 1's close-up portrait crop, ZERO bobblehead / big-head / 1m50 compressed proportions), ` +
    `narrow shoulders, slim elongated waist, slender arms, and LONG LEAN THIGHS & CALVES (legs visibly >52% of total standing height, accurate knee and ankle placement). ` +
    `Interpret hair volume, hats, bags, and ruffled/layered outfits strictly as outer layers over this exact tall slender 167cm frame — NEVER thicken, shorten, or compress her torso or legs.`
  );
}

/**
 * Decoupled camera framing & subject-to-frame scale directive.
 * - Outdoor full-body (both static & dynamic travel angle): unified 65–68% head-to-shoe-sole height
 *   so outdoor scenery breathes WITHOUT compressing Xu's proportions.
 * - Indoor & cafe: composition and action decide camera distance naturally (NO forced 65–68% default).
 */
export function buildCameraFramingDirective(params: {
  isOutdoorCustom: boolean;
  isDynamicOutdoorAngle?: boolean;
  isIntroCloseup?: boolean;
  isMediumUpperBody?: boolean;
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
      ? `Compose "${params.shotType || "Full-body"}"${params.cameraMovement ? ` (${params.cameraMovement})` : ""} within the SAME outdoor location ("${bg}"). `
      : `Shoot at a natural chest/waist-to-eye-level 35mm–50mm perspective in "${bg}" (NEVER high-angle top-down camera that enlarges head and shortens legs). `;
    return (
      `OUTDOOR FULL-BODY COMPOSITION & FRAME SCALE (65–68% HEAD-TO-SHOE-SOLE — DECOUPLED FROM BODY LOCK): ` +
      `${angleNote}` +
      `Frame Xu's full figure from top of head to bottom of shoe soles at ~65–68% of the vertical 9:16 frame height, ` +
      `leaving breathable open sky/scenery headroom above and visible ground/pathway margin below her shoes so the outdoor landscape breathes while her ${heightCm}cm/${weightKg}kg tall slender proportions from her original full-body reference stay 100% intact.`
    );
  }

  return (
    `INDOOR / CAFE CAMERA HEIGHT & LENS LOCK (CRITICAL FOR TRUE 1m67 PROPORTIONS — ZERO HIGH-ANGLE BOBBLEHEAD): ` +
    `Position the tripod/camera at WAIST-TO-CHEST HEIGHT (~115–125cm off the floor) with a level 45mm–50mm portrait perspective (STRICTLY FORBID high-angle downward camera tilt or wide-angle 24mm lens distortion, which enlarges the head and shrinks the legs into 1m50 proportions). ` +
    `Frame "${params.shotType || "Full-body"}" cleanly from head to uncropped shoes with moderate headroom (NOT excessive empty ceiling above her head), keeping her tall slender ${heightCm}cm/${weightKg}kg ~7.5-head-tall silhouette and long lean legs from Reference 2 100% intact.`
  );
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
      /\s*(?:\btransitioning\s+(?:in)?to\b|\bshifting\s+(?:in)?to\b|\bturning\s+(?:in)?to\b|\bmoving\s+(?:in)?to\b|,?\s*\bthen\b|\bbefore\s+snapping\s+into\b|\bbefore\s+shifting\s+into\b|\bwhile\s+transitioning\b)/i
    )[0]
    .replace(/[,;:\-–—]+$/g, "")
    .trim();

  const chosen = singleMoment.length >= 6 ? singleMoment : cleaned;
  return `${chosen} (SINGLE static candid expression captured cleanly at shutter moment — do NOT blend two sequential expressions)`;
}
