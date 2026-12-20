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
    `narrow shoulders, slim elongated waist, slender arms, and long lean thighs & calves (legs visibly >52% of total standing height, accurate knee and ankle placement). ` +
    `Render hair volume, hats, bags, and ruffled/layered outfits strictly as outer layers over this exact tall slender ${heightCm}cm frame.`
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

  if (params.isOutdoorCustom) {
    const angleNote = params.isDynamicOutdoorAngle
      ? `Compose "${params.shotType || "Full-body"}"${params.cameraMovement ? ` (${params.cameraMovement})` : ""} within the SAME outdoor location ("${bg}"). `
      : `Shoot at a natural waist-to-chest height with a level 45mm–50mm portrait perspective in "${bg}". `;
    return (
      `OUTDOOR FULL-BODY COMPOSITION & FRAME SCALE (65–68% HEAD-TO-SHOE-SOLE — DECOUPLED FROM BODY LOCK): ` +
      `${angleNote}` +
      `Frame Xu's full figure from top of head to bottom of shoe soles at ~65–68% of the vertical 9:16 frame height, ` +
      `leaving breathable open sky/scenery headroom above and visible ground/pathway margin below her shoes so the outdoor landscape breathes while her ${heightCm}cm/${weightKg}kg tall slender proportions from her original full-body reference stay 100% intact.`
    );
  }

  return (
    `INDOOR / CAFE CAMERA HEIGHT, DISTANCE & FULL-BODY SCALE LOCK (68–72% FRAME HEIGHT — TRUE ${heightCm}cm PROPORTIONS): ` +
    `Shoot from a natural full-body tripod distance (~3.2–3.5 meters away) with the camera positioned at WAIST-TO-HIP HEIGHT (~105–115cm off the floor) using a completely level 50mm portrait perspective in "${bg}". ` +
    `Frame "${params.shotType || "Full-body"}" so Xu's entire figure from top of head to bottom of shoe soles occupies ~68–72% of the vertical 9:16 frame height, ` +
    `leaving generous natural headroom (~20–23% of frame height above her head so she sits naturally in true room scale) and clean floor margin (~6–8%) below her uncropped shoes, with comfortable open space on both sides, ` +
    `keeping her tall slender ${heightCm}cm/${weightKg}kg ~7.5-head-tall silhouette and long lean legs from Reference 2 100% intact.`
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
      /\s*(?:\btransitioning\s+(?:in)?to\b|\bshifting\s+(?:in)?to\b|\bturning\s+(?:in)?to\b|\bmoving\s+(?:in)?to\b|\bfollowed\s+by\b|,?\s*\bthen\b|\bbefore\s+snapping\s+into\b|\bbefore\s+shifting\s+into\b|\bwhile\s+transitioning\b)/i
    )[0]
    .replace(/[,;:\-–—]+$/g, "")
    .trim();

  const chosen = singleMoment.length >= 6 ? singleMoment : cleaned;
  return `${chosen} (SINGLE static candid expression captured cleanly at shutter moment — do NOT blend two sequential expressions)`;
}
