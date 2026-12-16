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
    `EXACT KOC BODY PROPORTION LOCK (${heightCm}cm / ${weightKg}kg — ANCHORED DIRECTLY TO XU'S ORIGINAL FULL-BODY PHOTO, INDEPENDENT OF CAMERA DISTANCE): ` +
    `Match Xu's exact tall, lean, balanced physique from the Original Full-Body KOC Reference across EVERY environment (outdoor, indoor, cafe), EVERY pose (standing, sitting, walking, turning, bent-leg), and EVERY camera distance (close, medium, far): ` +
    `preserve her exact head-to-body and head-to-shoulder proportions (NEVER oversized head even with a wide-brim hat or close-up Face Reference), ` +
    `narrow shoulders, slim waist placement and balanced hip width, upper torso length, slender arm length, and long lean thighs & calves with accurate elbow, wrist, knee, and ankle joint placement. ` +
    `When pose or camera angle changes (sitting, turning, walking, bending legs), allow natural perspective foreshortening while keeping all inter-segment body ratios invariant at any subject scale in frame. ` +
    `Interpret hair volume, hats, scarves, bags, and oversized/ruffled/layered outfits strictly as outer styling layers over this exact same slender body — NEVER thicken, shorten, or compress her torso or legs.`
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
    `INDOOR / CAFE COMPOSITION & CAMERA DISTANCE (DECOUPLED FROM BODY LOCK): ` +
    `Let the indoor/cafe composition and scene action ("${params.shotType || "Full-body"}") decide the natural 35mm–50mm camera distance — ` +
    `Xu may stand slightly further back or sit/move naturally as fits the room or cafe framing, with comfortable headroom and uncropped shoes for full-body shots, ` +
    `while preserving her exact ${heightCm}cm/${weightKg}kg body proportions from her original full-body reference at any subject size in frame.`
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
