import type { TikTokTrendPresetId } from "@/types/agent";

export type DownbeatInferenceMethod =
  | "inferred_4beat_onset_phase"
  | "verified_manual";

export type DownbeatSourceKind = DownbeatInferenceMethod;

export type MeasurementConfidence = "measured_exact" | "inferred_heuristic";

export interface SlicedDanceSegment {
  readonly segment: DanceSegment;
  readonly clippedStartSec: number;
  readonly clippedEndSec: number;
  readonly overlapDurationSec: number;
  readonly isPartialStart: boolean;
  readonly isPartialEnd: boolean;
}

export interface SlicedDanceWindow {
  readonly trendId: TikTokTrendPresetId;
  readonly windowStartSec: number;
  readonly windowEndSec: number;
  readonly segments: readonly SlicedDanceSegment[];
  readonly beatTimestampsSec: readonly number[];
}

export interface DanceAudioBeatMap {
  /** Measured via ffmpeg (44.1kHz mono WAV) + librosa 1.1.0 (exact match with median IBI) */
  readonly sourceBpm: number;
  /** First frame where audio RMS crosses -35 dB relative to peak */
  readonly musicStartSec: number;
  /** All directly measured beat timestamps across the full source video */
  readonly beatTimestampsSec: readonly number[];
  /** Strong 4/4 bar downbeats */
  readonly downbeatTimestampsSec: readonly number[];
  /** Distinguishes inferred 4-beat phase heuristic from manually verified meter */
  readonly downbeatMethod: DownbeatInferenceMethod;
  /** Confidence score [0..1] for downbeatTimestampsSec (0.78 for onset-phase heuristic) */
  readonly downbeatConfidence: number;
  /** High-energy accent beats (top 25% onset strength, directly measured) */
  readonly strongAccentBeatsSec: readonly number[];
}

export interface DanceSegment {
  readonly segmentId: string;
  /** Real observed movement start timestamp in seconds (not force-snapped to audio beat) */
  readonly startSec: number;
  /** Real observed movement end timestamp in seconds (not force-snapped to audio beat) */
  readonly endSec: number;
  /** Anatomical left hand (viewer's right side of 9:16 frame) */
  readonly leftHand: string;
  /** Anatomical right hand (viewer's left side of 9:16 frame) */
  readonly rightHand: string;
  readonly fingerGesture: string;
  readonly wristMotion: string;
  readonly shoulders: string;
  readonly torso: string;
  readonly hips: string;
  readonly knees: string;
  readonly footwork: string;
  readonly headMovement: string;
  readonly facialExpression: string;
  readonly transition: string;
  readonly isSignatureMove: boolean;
  /** True when cutting mid-segment disrupts an indivisible pose/motion (e.g. mid-air knee lift, heart, spin, mouth cover) */
  readonly avoidCutDuringMove?: boolean;
  /** Human-readable reason when avoidCutDuringMove is true */
  readonly cutSafetyNote?: string;
}

export interface DanceTrendSource {
  readonly id: TikTokTrendPresetId;
  readonly labelVi: string;
  readonly sourceUrl: string;
  readonly sourceCreator: string;
  /** Exact video stream duration from MP4 header (seconds) */
  readonly sourceDurationSec: number;
  /** Exact video stream FPS from MP4 header */
  readonly sourceFps: number;
  /** Exact measured BPM via ffmpeg + librosa 1.1.0 */
  readonly sourceBpm: number;
  readonly audioBeatMap: DanceAudioBeatMap;
  readonly framing: "full_body" | "medium_upper_body";
  readonly signatureMoves: readonly string[];
  readonly movementStyle: string;
  readonly facialExpressionStyle: string;
  /** Full 100% source choreography timeline from 0.00s to sourceDurationSec (uncompressed) */
  readonly choreographyTimeline: readonly DanceSegment[];
  readonly verified: boolean;
  readonly deprecated: boolean;
}

function deepFreeze<T>(obj: T): Readonly<T> {
  if (obj && typeof obj === "object" && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    for (const value of Object.values(obj as Record<string, unknown>)) {
      deepFreeze(value);
    }
  }
  return obj;
}

const RAW_TIKTOK_DANCE_SOURCE_DATA: DanceTrendSource[] = [
  {
    id: "beat_point_cheek_tap",
    labelVi: "Bài #1 · Hạt Mưa Vương Vấn (@monbecon)",
    sourceUrl: "https://vt.tiktok.com/ZSGHFycPB/",
    sourceCreator: "@monbecon",
    sourceDurationSec: 13.133,
    sourceFps: 60,
    sourceBpm: 139.67,
    audioBeatMap: {
      sourceBpm: 139.67,
      musicStartSec: 0.035,
      beatTimestampsSec: [
        0.07, 0.476, 0.848, 1.219, 1.579, 2.02, 2.45, 2.891, 3.32, 3.75, 4.18,
        4.632, 5.05, 5.492, 5.921, 6.362, 6.792, 7.233, 7.663, 8.104, 8.533,
        8.975, 9.404, 9.845, 10.275, 10.716, 11.134, 11.505, 11.877, 12.249,
        12.678, 13.119,
      ],
      downbeatTimestampsSec: [
        0.07, 1.579, 3.32, 5.05, 6.792, 8.533, 10.275, 11.877,
      ],
      downbeatMethod: "inferred_4beat_onset_phase",
      downbeatConfidence: 0.78,
      strongAccentBeatsSec: [
        0.07, 2.02, 2.891, 7.233, 8.975, 9.845, 10.716, 12.678,
      ],
    },
    framing: "full_body",
    signatureMoves: [
      "Single-hand high wave beside head/shoulder with opposite hand on hip (0.62-3.00s)",
      "Wide-stance cross-wrist belly sweep & horizontal push (3.00-5.50s)",
      "Direct forward right index-finger camera point at 7.05s -> right sweep & open palm (6.92-7.67s)",
      "Double high-knee right leg lift with forward open-palm accent (7.67-9.33s)",
      "Double downward-flexed wrist roll across chest pushing down toward waist (9.33-10.87s)",
      "Double index+pinky extended cute gesture beside cheeks -> shoulder bounce -> lower toward waist (10.87-13.13s)",
    ],
    movementStyle:
      "Upbeat energetic full-body V-pop remix groove with crisp knee bounce, wide-stance hip shifts, clean single-leg high-knee accents, and sharp wrist/finger articulation.",
    facialExpressionStyle:
      "Bright open-mouth radiant smile with continuous direct eye contact into the camera lens throughout the entire routine.",
    verified: true,
    deprecated: false,
    choreographyTimeline: [
      {
        segmentId: "S1",
        startSec: 0.0,
        endSec: 0.62,
        rightHand: "Relaxed down beside right thigh (viewer's left).",
        leftHand: "Resting cleanly on left hip (viewer's right).",
        fingerGesture: "Relaxed natural 5 fingers.",
        wristMotion: "Neutral.",
        shoulders: "Level and open facing lens.",
        torso: "Upright front-facing.",
        hips: "Centered neutral stance.",
        knees: "Soft slight micro-bend ready to bounce.",
        footwork: "Feet close together, right foot slightly ahead of left.",
        headMovement: "Steady facing directly into camera.",
        facialExpression: "Bright open-mouth smile looking directly at lens.",
        transition: "Begins lifting right arm upward on the opening beat.",
        isSignatureMove: false,
      },
      {
        segmentId: "S2",
        startSec: 0.62,
        endSec: 3.0,
        rightHand:
          "Raises high beside head (1.00s), then settles at cheek/shoulder height waving side-to-side continuously.",
        leftHand: "Stays anchored on left hip.",
        fingerGesture: "All 5 fingers extended open, palm facing camera.",
        wristMotion: "Fluid rhythmic left-right wrist wave on the beat.",
        shoulders: "Right shoulder slightly elevated with rhythmic micro-bounce.",
        torso: "Upright, swaying gently with hip groove.",
        hips: "Steady alternating left-right hip push.",
        knees: "Continuous soft rhythmic knee bounce in place.",
        footwork: "Grounded in place with light weight shift.",
        headMovement: "Subtle rhythmic tilt following the wave.",
        facialExpression: "Radiant open smile maintaining steady eye contact.",
        transition: "Drops right hand down to prepare wide-stance step.",
        isSignatureMove: true,
      },
      {
        segmentId: "S3",
        startSec: 3.0,
        endSec: 5.5,
        rightHand:
          "Crosses front of belly (3.38s) -> pushes open right (3.62s) -> crosses again (4.00s) -> extends diagonally down-right (4.75-5.38s).",
        leftHand:
          "Crosses front of belly -> pushes open right -> lifts cleanly to upper chest/left shoulder height (4.75-5.38s).",
        fingerGesture: "Flat open palms with 5 extended fingers.",
        wristMotion: "Crisp flexed-wrist stops at each lateral push.",
        shoulders: "Dropping into groove and rotating slightly with arm sweeps.",
        torso: "Lowered center of gravity with counter-balance lean.",
        hips: "Wide rhythmic right-to-left hip sway.",
        knees: "Deep stable bent knees pulsing on bass hits.",
        footwork: "Steps wide past shoulder-width, toes slightly turned out.",
        headMovement: "Tilts playfully toward the hip direction.",
        facialExpression: "Confident bright open smile.",
        transition: "Draws both hands inward across upper chest.",
        isSignatureMove: true,
      },
      {
        segmentId: "S4",
        startSec: 5.5,
        endSec: 6.92,
        rightHand:
          "Crosses chest toward left shoulder with index finger pointing upward (6.50-6.92s).",
        leftHand:
          "Moves from relaxed side across chest then anchors on left hip.",
        fingerGesture: "Right index finger extended upward, other 4 fingers curled.",
        wristMotion: "Tight wrist pivot preparing forward camera point.",
        shoulders: "Right shoulder rotates slightly forward.",
        torso: "Rises slightly taller while keeping wide stance.",
        hips: "Subtle rhythmic sway.",
        knees: "Light bounce in wide stance.",
        footwork: "Maintains wide planted stance.",
        headMovement: "Centered facing camera.",
        facialExpression: "Bright smiling gaze locked on camera.",
        transition: "Extends right arm straight toward camera lens.",
        isSignatureMove: false,
      },
      {
        segmentId: "S5",
        startSec: 6.92,
        endSec: 7.67,
        rightHand:
          "Extends straight forward pointing directly at camera at 7.05s -> sweeps slightly right at 7.15s -> opens palm outward at 7.25s and draws back toward chest (7.35-7.67s).",
        leftHand: "Anchored cleanly on left hip.",
        fingerGesture:
          "Sharp single right index-finger point at 7.05-7.15s -> transitions to spread 5-finger open palm at 7.25s.",
        wristMotion: "Snappy extension into point, then wrist opens outward.",
        shoulders: "Right shoulder reaches forward on the 7.05s point.",
        torso: "Slight forward accent on the point.",
        hips: "Shifts weight left onto standing leg.",
        knees: "Left knee stabilizes firmly to prepare right-leg lift.",
        footwork: "Transfers full weight to left foot.",
        headMovement: "Steady direct lens lock.",
        facialExpression: "Confident bright smile.",
        transition: "Flows directly into first high-knee lift.",
        isSignatureMove: true,
        avoidCutDuringMove: true,
        cutSafetyNote: "Direct forward camera index-finger point at 7.05s",
      },
      {
        segmentId: "S6",
        startSec: 7.67,
        endSec: 8.58,
        rightHand:
          "Draws near chest on knee lift (7.75-8.17s) -> pushes open palm forward in front of face (8.25-8.58s).",
        leftHand: "Holds near waist/side for natural balance.",
        fingerGesture: "Curled near chest -> opens wide 5-finger palm forward.",
        wristMotion: "Flexes wrist upright pushing palm toward lens.",
        shoulders: "Balanced level over standing leg.",
        torso: "Slight leftward counterbalance lean.",
        hips: "Right hip elevates with high knee lift.",
        knees: "First high right-knee lift to hip level (7.83-8.25s); left standing knee soft.",
        footwork: "Right foot lifts fully off floor, lightly taps down at 8.50s.",
        headMovement: "Stable facing lens.",
        facialExpression: "Energetic open smile.",
        transition: "Pulls right hand back in for second high-knee lift.",
        isSignatureMove: true,
        avoidCutDuringMove: true,
        cutSafetyNote: "Mid-air high-knee lift #1 + palm in front of face",
      },
      {
        segmentId: "S7",
        startSec: 8.58,
        endSec: 9.33,
        rightHand: "Draws near face then sweeps smoothly down toward hip.",
        leftHand: "Rests lightly across upper abdomen/chest.",
        fingerGesture: "Softly closed natural fingers while sweeping down.",
        wristMotion: "Smooth downward wrist drop.",
        shoulders: "Relaxes downward as leg lowers.",
        torso: "Upright vertical alignment over left leg.",
        hips: "Right hip elevates on second lift then centers.",
        knees: "Second high right-knee lift to hip level (8.75-9.17s), then lowers.",
        footwork: "Right foot plants back near left foot (9.33s).",
        headMovement: "Centered facing lens.",
        facialExpression: "Continuous bright smile.",
        transition: "Opens both hands low beside thighs.",
        isSignatureMove: true,
        avoidCutDuringMove: true,
        cutSafetyNote: "Mid-air high-knee lift #2 before landing at 9.33s",
      },
      {
        segmentId: "S8",
        startSec: 9.33,
        endSec: 10.87,
        rightHand:
          "Opens low beside thigh (9.67s) -> lifts to shoulder height (10.15s) -> folds wrist sharply downward pointing fingers toward center chest (10.28-10.55s) -> glides straight down toward waist/belly (10.70-10.87s).",
        leftHand:
          "Mirrors right hand: lifts to shoulder height -> folds wrist sharply downward meeting near center chest -> glides straight down toward waist/belly.",
        fingerGesture:
          "Closed elongated fingers pointing downward meeting near center chest (double downward wrist-roll, NOT a rounded heart shape).",
        wristMotion:
          "Pronounced 90-degree downward wrist flexion rolling inward across chest then smoothing downward.",
        shoulders: "Elbows flare slightly outward at chest height then drop.",
        torso: "Rotates slightly 3/4 toward right.",
        hips: "Subtle curved hip pop to the side.",
        knees: "Soft rhythmic micro-bend.",
        footwork: "Feet close together, right foot slightly forward.",
        headMovement: "Steady facing camera.",
        facialExpression: "Radiant open-mouth smile.",
        transition: "Lifts both hands briskly up beside both cheeks.",
        isSignatureMove: true,
        avoidCutDuringMove: true,
        cutSafetyNote: "Symmetric downward-flexed chest wrist roll (10.28-10.70s)",
      },
      {
        segmentId: "S9",
        startSec: 10.87,
        endSec: 11.83,
        rightHand:
          "Rises cleanly beside outer right cheek/temple (11.30-11.83s).",
        leftHand:
          "Mirrors beside outer left cheek/temple (11.30-11.83s).",
        fingerGesture:
          "Verified 12 FPS high-res: BOTH index finger (pointing up near temple) and pinky finger (angled outward) are extended while middle & ring fingers fold inward (cute horns / index+pinky gesture, NOT an L-shape).",
        wristMotion: "Wrists held upright framing outer cheeks without blocking face.",
        shoulders: "Compact and lifted cleanly.",
        torso: "Subtle 3/4 angle, tall upright posture.",
        hips: "Light chic hip shift.",
        knees: "Soft balanced stance.",
        footwork: "Feet planted neatly near center axis.",
        headMovement: "Slight playful tilt.",
        facialExpression: "Eye-crinkling joyful open smile.",
        transition: "Lowers both hands from cheeks down to shoulder height.",
        isSignatureMove: true,
        avoidCutDuringMove: true,
        cutSafetyNote: "Complex index+pinky finger shape beside cheeks",
      },
      {
        segmentId: "S10",
        startSec: 11.83,
        endSec: 13.133,
        rightHand:
          "Lowers to shoulder height bouncing rhythmically (11.83-12.55s), then lowers further down near waist/lower ribs with elbow tucked in (12.75-13.13s).",
        leftHand:
          "Mirrors right hand: shoulder-level bounce (11.83-12.55s), then lowers near waist/lower ribs (12.75-13.13s).",
        fingerGesture:
          "Maintains cute index+pinky extended shape through shoulder bounce, softening slightly as hands drop near waist at 12.75-13.10s.",
        wristMotion: "Light rhythmic pulse matching shoulder bounces, then relaxes down.",
        shoulders: "4 crisp rhythmic shoulder bounces.",
        torso: "Compact 3/4 angle.",
        hips: "Subtle groovy pulse.",
        knees: "Light rhythmic knee bounce in place.",
        footwork: "Grounded steadily on center axis.",
        headMovement: "Gentle rhythmic nod.",
        facialExpression: "Radiant beaming smile held to final frame 13.133s.",
        transition: "Clean natural finish.",
        isSignatureMove: true,
      },
    ],
  },
  {
    id: "skirt_sway_joyful_bounce",
    labelVi: "Bài #2 · Nhún Nhảy Năng Động (Tứ Cô Nương)",
    sourceUrl: "https://vt.tiktok.com/ZSGH2TLFA/",
    sourceCreator: "@_sinhpeu_",
    sourceDurationSec: 11.92,
    sourceFps: 50,
    sourceBpm: 126.05,
    audioBeatMap: {
      sourceBpm: 126.05,
      musicStartSec: 0.0,
      beatTimestampsSec: [
        0.046, 0.441, 0.848, 1.312, 1.788, 2.276, 2.752, 3.228, 3.704, 4.18,
        4.667, 5.143, 5.619, 6.095, 6.571, 7.059, 7.535, 8.011, 8.487, 8.963,
        9.439, 9.915, 10.403, 10.879, 11.355, 11.831,
      ],
      downbeatTimestampsSec: [
        0.046, 1.788, 3.704, 5.619, 7.535, 9.439, 11.355,
      ],
      downbeatMethod: "inferred_4beat_onset_phase",
      downbeatConfidence: 0.82,
      strongAccentBeatsSec: [
        0.046, 2.276, 5.619, 6.571, 8.011, 8.963, 10.879,
      ],
    },
    framing: "full_body",
    signatureMoves: [
      "180-degree counter-clockwise spin reveal from back-turned stance (0.88-1.62s)",
      "Wide-open 5-finger palms framing both cheeks #1 (1.62-2.25s)",
      "Fast inside-to-outside chest-level arm roll (2.25-2.75s)",
      "Upward palms present -> wide horizontal wing spread with strong hip sway (2.75-3.62s)",
      "Side-step knee bounce with downward flexed-wrist hip pushes (3.62-5.12s, 6.12-7.25s, 8.16-9.25s)",
      "Chest-level double soft-fist shoulder bounce (5.12-6.12s)",
      "Right-hand forehead salute/wipe sweeping right while left hand tucks behind waist (7.25-8.16s)",
      "Wide-open 5-finger palms framing both cheeks #2 (9.25-10.08s)",
      "Both soft fists held beside temples with 3 playful head tilts: right -> deep left -> right (10.08-11.92s)",
    ],
    movementStyle:
      "Joyful, bouncy full-body disco-pop dance with continuous knee bounce, lively side-steps and weight transfers, crisp downward wrist-flex pulses, and outfit-agnostic choreography (zero garment gripping; works identically in trousers, jeans, or skirts).",
    facialExpressionStyle:
      "Beaming ear-to-ear smile, eye-crinkling joy, and playful alternating head tilts.",
    verified: true,
    deprecated: false,
    choreographyTimeline: [
      {
        segmentId: "S1",
        startSec: 0.0,
        endSec: 0.88,
        rightHand: "Relaxed straight down beside body.",
        leftHand: "Relaxed straight down beside body.",
        fingerGesture: "Natural relaxed fingers.",
        wristMotion: "Neutral.",
        shoulders: "Level, facing away from camera.",
        torso: "Standing 100% back-turned to camera.",
        hips: "Neutral straight stance.",
        knees: "Straight natural stance.",
        footwork: "Feet planted neatly together facing away.",
        headMovement: "Facing forward away from lens.",
        facialExpression: "Not visible (back-turned).",
        transition: "Pivots feet to initiate 180-degree spin.",
        isSignatureMove: false,
      },
      {
        segmentId: "S2",
        startSec: 0.88,
        endSec: 1.62,
        rightHand: "Swings low and wide outward with spin momentum.",
        leftHand: "Mirrors swinging low and wide outward.",
        fingerGesture: "Open relaxed 5 fingers.",
        wristMotion: "Soft trailing inertia from spin.",
        shoulders: "Rotates full 180 degrees counter-clockwise.",
        torso: "Full 180-degree counter-clockwise spin to face lens.",
        hips: "Follows spin axis smoothly.",
        knees: "Soft bend on landing.",
        footwork: "Smooth pivot step landing shoulder-width apart.",
        headMovement: "Turns cleanly to face camera.",
        facialExpression: "Bursts into a beaming open smile on reveal.",
        transition: "Lifts both hands briskly up beside cheeks.",
        isSignatureMove: true,
        avoidCutDuringMove: true,
        cutSafetyNote: "Mid-180-degree spin angle hard to match across outfits",
      },
      {
        segmentId: "S3",
        startSec: 1.62,
        endSec: 2.25,
        rightHand: "Lifts open beside right cheek facing camera.",
        leftHand: "Lifts open beside left cheek facing camera.",
        fingerGesture: "Wide-open 5 fingers facing lens (face 100% unobstructed).",
        wristMotion: "Upright open palms.",
        shoulders: "Slightly lifted.",
        torso: "Upright front-facing.",
        hips: "Centered and stable.",
        knees: "Soft grounded stance.",
        footwork: "Planted firmly after spin.",
        headMovement: "Straight with subtle cute tilt.",
        facialExpression: "Radiant wide smile looking directly at camera.",
        transition: "Draws elbows inward to center chest.",
        isSignatureMove: true,
      },
      {
        segmentId: "S4",
        startSec: 2.25,
        endSec: 2.75,
        rightHand: "Rolls rapidly in a circular inside-to-outside motion in front of chest.",
        leftHand: "Rolls alternatingly inside-to-outside in front of chest.",
        fingerGesture: "Softly curled loose fists.",
        wristMotion: "Crisp circular inside-to-outside forearm/wrist roll.",
        shoulders: "Light energetic bobbing.",
        torso: "Compact upright groove.",
        hips: "Light in-place bounce.",
        knees: "2 quick rhythmic micro-bounces.",
        footwork: "Grounded bouncing in place.",
        headMovement: "Light playful tilt to right.",
        facialExpression: "Eye-crinkling joyful smile.",
        transition: "Opens both palms forward then wide.",
        isSignatureMove: true,
        avoidCutDuringMove: true,
        cutSafetyNote: "Fast 0.5s circular chest roll",
      },
      {
        segmentId: "S5",
        startSec: 2.75,
        endSec: 3.62,
        rightHand:
          "Pushes upward-facing palm forward (2.88s) -> extends arm wide horizontally at shoulder height (3.12-3.50s).",
        leftHand:
          "Mirrors upward-facing palm forward -> extends wide horizontally at shoulder height.",
        fingerGesture: "Extended open 5 fingers, palms facing up/outward.",
        wristMotion: "Crisp outward opening extension.",
        shoulders: "Broad and open.",
        torso: "Slight lean counterbalancing wide hip push.",
        hips: "Strong wide hip swing right then left.",
        knees: "Bouncy wide bend.",
        footwork: "Wide side-to-side weight-shift step.",
        headMovement: "Facing straight into lens.",
        facialExpression: "Beaming full-energy smile.",
        transition: "Lowers both hands to hip height.",
        isSignatureMove: true,
      },
      {
        segmentId: "S6",
        startSec: 3.62,
        endSec: 5.12,
        rightHand: "Held at right hip level pulsing downward on each beat.",
        leftHand: "Mirrors at left hip level pulsing downward.",
        fingerGesture: "Open 5 fingers angling slightly downward.",
        wristMotion: "Repeated crisp downward wrist-flex pulses.",
        shoulders: "Soft rhythmic left-right sway.",
        torso: "Fluid rhythmic sway.",
        hips: "Pushes opposite each stepping foot.",
        knees: "Continuous bouncy bend on every beat.",
        footwork: "Rhythmic side-steps left -> right -> left.",
        headMovement: "Tilts playfully with shoulder sway.",
        facialExpression: "Joyful radiant smile.",
        transition: "Folds both forearms up to chest height.",
        isSignatureMove: true,
      },
      {
        segmentId: "S7",
        startSec: 5.12,
        endSec: 6.12,
        rightHand: "Soft fist folded at right chest/shoulder height bouncing twice.",
        leftHand: "Soft fist folded at left chest/shoulder height bouncing twice.",
        fingerGesture: "Relaxed soft fists (not clenched).",
        wristMotion: "Compact bounce driven by elbows/shoulders.",
        shoulders: "Crisp double shoulder bounce.",
        torso: "Upbeat rhythmic bounce.",
        hips: "Double left-right hip sway.",
        knees: "Steady 2-beat bounce.",
        footwork: "Shoulder-width grounded stance.",
        headMovement: "Light playful sway.",
        facialExpression: "Eye-crinkling grin.",
        transition: "Opens hands and drops back to hip height.",
        isSignatureMove: true,
      },
      {
        segmentId: "S8",
        startSec: 6.12,
        endSec: 7.25,
        rightHand: "Open hand at right hip flexing downward on the beat.",
        leftHand: "Open hand at left hip flexing downward on the beat.",
        fingerGesture: "Open 5 fingers pointing down/outward.",
        wristMotion: "Crisp rhythmic downward wrist-flex pushes.",
        shoulders: "Fluid sway matching weight shifts.",
        torso: "Shifts weight smoothly from center toward right-front.",
        hips: "Pops cleanly with each step.",
        knees: "Continuous springy knee bounce.",
        footwork:
          "Verified footwork zoom: starts anchored back-left (6.15s) -> steps left foot forward toward center (6.40s) -> shifts weight right lifting left heel (6.65s) -> places left toe forward-left (viewer's right, 6.90-7.15s) transferring weight forward.",
        headMovement: "Slight chin lift smiling brightly.",
        facialExpression: "Bright open-mouth joyful smile.",
        transition: "Raises right hand toward forehead while tucking left hand behind waist.",
        isSignatureMove: true,
      },
      {
        segmentId: "S9",
        startSec: 7.25,
        endSec: 8.16,
        rightHand:
          "Raises across forehead in a playful salute/wipe gesture (7.50-7.75s) -> sweeps open outward to the right (7.83-8.08s).",
        leftHand: "Tucks neatly behind left waist/hip.",
        fingerGesture: "Softly joined fingers opening smoothly on the sweep.",
        wristMotion: "Turns palm outward while sweeping right.",
        shoulders: "Right shoulder lifts cleanly for the salute.",
        torso: "Slight playful lean to the left.",
        hips: "Off-center chic stance.",
        knees: "Soft bent supporting stance.",
        footwork: "Wide grounded stance holding position.",
        headMovement: "Subtle playful tilt following hand.",
        facialExpression: "Cheeky playful smile with lively eye contact.",
        transition: "Brings both hands back to hip level.",
        isSignatureMove: true,
        avoidCutDuringMove: true,
        cutSafetyNote: "Right hand crossing forehead in front of face (7.50-7.75s)",
      },
      {
        segmentId: "S10",
        startSec: 8.16,
        endSec: 9.25,
        rightHand: "Open palm flexing downward at right hip for 2 beats.",
        leftHand: "Mirrors open palm flexing downward at left hip.",
        fingerGesture: "Open relaxed 5 fingers.",
        wristMotion: "2 crisp downward wrist-flex pulses.",
        shoulders: "Fluid rhythmic sway.",
        torso: "Rebounds smoothly back toward center axis.",
        hips: "Strong hip push right then left.",
        knees: "Springy knee bounce.",
        footwork:
          "Verified footwork zoom: starts wide on right foot (viewer's left, 8.20s) -> draws right foot inward and steps left foot forward-center (8.45-8.70s) -> steps right foot wide left (viewer's left) into wide stance (8.95s) -> plants weight firmly onto right foot while drawing left foot inward (9.20s).",
        headMovement: "Straight facing camera.",
        facialExpression: "Radiant bright smile.",
        transition: "Lifts both open palms briskly beside cheeks.",
        isSignatureMove: true,
      },
      {
        segmentId: "S11",
        startSec: 9.25,
        endSec: 10.08,
        rightHand: "Wide-open palm held cleanly beside right cheek facing camera (9.42-9.92s).",
        leftHand: "Mirrors wide-open palm beside left cheek facing camera.",
        fingerGesture: "5 fingers spread wide facing lens (face unobstructed).",
        wristMotion: "Upright open palms framing face.",
        shoulders: "Slightly lifted.",
        torso: "Slight playful lean left.",
        hips: "Light hip pop right.",
        knees: "Soft bounce settling inward.",
        footwork: "Feet gather neatly near center axis.",
        headMovement: "Tilts playfully left.",
        facialExpression: "Peak wide beaming laugh/smile.",
        transition: "Curls hands gently up beside temples.",
        isSignatureMove: true,
      },
      {
        segmentId: "S12",
        startSec: 10.08,
        endSec: 11.92,
        rightHand:
          "Softly curled hand lifts to rest lightly beside right temple (maintain exact temple-side trajectory even when outfit has no hat/beanie).",
        leftHand:
          "Mirrors resting lightly beside left temple (identical temple-side trajectory regardless of headwear).",
        fingerGesture: "Softly curled cute fingers, elbows tucked neatly in front of chest.",
        wristMotion: "Held steadily beside temples throughout head tilts.",
        shoulders: "Tucked compactly in cute pose.",
        torso: "Compact upright stance swaying subtly with head tilts.",
        hips: "Centered still stance.",
        knees: "Feet and knees gathered neatly together.",
        footwork: "Feet planted close together at center axis.",
        headMovement:
          "3 distinct cute head tilts: right (10.83-11.17s) -> deep left tilt (11.25-11.58s) -> rebound right tilt (11.67-11.83s).",
        facialExpression: "Beaming eye-crinkling cute smile held through final frame 11.920s.",
        transition: "Natural cute finish.",
        isSignatureMove: true,
      },
    ],
  },
  {
    id: "closeup_hand_heart_dance",
    labelVi: "Bài #4 · Múa Tay Ghép Tim Trung Cận (@ndp_2002)",
    sourceUrl: "https://vt.tiktok.com/ZSGHFymP2/",
    sourceCreator: "@ndp_2002",
    sourceDurationSec: 21.867,
    sourceFps: 30,
    sourceBpm: 136.0,
    audioBeatMap: {
      sourceBpm: 136.0,
      musicStartSec: 0.081,
      beatTimestampsSec: [
        0.116, 0.662, 1.103, 1.544, 1.974, 2.415, 2.833, 3.309, 3.738, 4.191,
        4.598, 5.062, 5.503, 5.956, 6.385, 6.838, 7.268, 7.721, 8.127, 8.603,
        9.033, 9.485, 9.915, 10.368, 10.797, 11.25, 11.656, 12.132, 12.574,
        13.015, 13.421, 13.897, 14.35, 14.791, 15.221, 15.662, 16.103, 16.544,
        16.985, 17.415, 17.856, 18.309, 18.715, 19.191, 19.621, 20.074, 20.503,
        20.956, 21.386, 21.838,
      ],
      downbeatTimestampsSec: [
        1.544, 3.309, 5.062, 6.838, 8.603, 10.368, 12.132, 13.897, 15.662,
        17.415, 19.191, 20.956,
      ],
      downbeatMethod: "inferred_4beat_onset_phase",
      downbeatConfidence: 0.8,
      strongAccentBeatsSec: [
        0.116, 2.833, 3.309, 4.191, 5.956, 6.838, 7.721, 8.127, 8.603, 9.485,
        10.368, 12.132, 19.191,
      ],
    },
    framing: "medium_upper_body",
    signatureMoves: [
      "Shy two-hand mouth cover -> double open-palm cheek/shoulder frame (1.38-2.75s)",
      "Alternating thumb-point to self: left hand -> right hand -> left hand (2.75-4.38s)",
      "Upward open-palm present -> hands layered over heart (4.38-6.38s)",
      "Double-fist cheer wrist-wave beside head for 4 beats (6.38-8.12s)",
      "Right-hand horizontal face-swipe -> parallel double open-palm push (8.12-9.75s)",
      "Clear two-hand heart shape centered in front of chest (9.75-11.67s)",
      "Two-finger joined temple salute (left then right) -> wide outward sweep (11.67-14.58s)",
      "Crisp right-eye wink (viewer's left) + expanding two-hand L-frame camera push (14.58-16.83s)",
      "Parallel double index-finger sway (right-left-right-left) -> direct forward double-index point at 19.45s (16.83-20.12s)",
      "Temple index pop -> direct two-index cheek touch at 21.35-21.55s -> shoulder release (20.12-21.87s)",
    ],
    movementStyle:
      "Crisp medium upper-body hand-dance choreography kept cleanly within shoulder-width, featuring expressive wrist rotations, clean finger shapes, and gentle rhythmic shoulder/torso sway.",
    facialExpressionStyle:
      "Sweet, dynamic, and engaging: shy surprise -> soft smile -> warm gaze -> crisp right-eye wink -> playful mischief with natural eye contact.",
    verified: true,
    deprecated: false,
    choreographyTimeline: [
      {
        segmentId: "S1",
        startSec: 0.0,
        endSec: 1.38,
        rightHand:
          "Starts close to left hand in front of lower torso/right hip (0.00s), then separates outward beside right hip as body squares to camera (0.25-1.38s).",
        leftHand:
          "Starts close to right hand in front of lower torso (0.00s), then opens out beside left hip (0.25-1.38s).",
        fingerGesture: "Relaxed natural fingers.",
        wristMotion: "Soft natural release.",
        shoulders:
          "Starts with right shoulder (viewer's left) noticeably elevated while torso is angled (0.00s), then levels both shoulders into gentle left-right groove (0.25-1.38s).",
        torso:
          "Starts subtly angled 3/4 to viewer's right (0.00s), then turns squarely front-facing (0.25-1.38s).",
        hips: "Subtle natural micro-sway.",
        knees: "out_of_frame",
        footwork: "out_of_frame",
        headMovement: "Faces lens smoothly as body squares forward.",
        facialExpression: "Warm sweet smile looking directly at camera.",
        transition: "Lifts both hands briskly up to cover mouth.",
        isSignatureMove: false,
      },
      {
        segmentId: "S2",
        startSec: 1.38,
        endSec: 2.75,
        rightHand:
          "Lifts to cover mouth (1.62-1.88s) -> opens outward beside right cheek/shoulder facing lens (2.25-2.62s).",
        leftHand:
          "Mirrors covering mouth -> opening outward beside left cheek/shoulder.",
        fingerGesture: "5 neatly closed fingers; palms inward at mouth, then flat facing lens.",
        wristMotion: "Crisp flip from inward-facing to outward-facing palms.",
        shoulders: "Level with light rhythmic lift on palm reveal.",
        torso: "Front-facing upright.",
        hips: "Minimal gentle sway.",
        knees: "out_of_frame",
        footwork: "out_of_frame",
        headMovement: "Subtle cute tilt.",
        facialExpression: "Shy surprised eyes -> sweet smile.",
        transition: "Curls hands into thumb-points at chest level.",
        isSignatureMove: true,
        avoidCutDuringMove: true,
        cutSafetyNote: "Hands covering mouth at 1.62-1.88s",
      },
      {
        segmentId: "S3",
        startSec: 2.75,
        endSec: 4.38,
        rightHand:
          "Holds near right shoulder while left hand leads (2.90-3.25s) -> rises prominently to upper chest/chin on 2nd beat (3.60s) -> tucks near right chest as left hand returns (3.95-4.25s).",
        leftHand:
          "Leads 1st beat pointing thumb inward at center chest (2.90-3.25s) -> dips mid-chest on 2nd beat (3.60s) -> leads 3rd beat pointing thumb clearly at left chest/shoulder (3.95-4.25s).",
        fingerGesture: "Extended thumbs pointing inward/sideward, other 4 fingers curled.",
        wristMotion: "Alternating rhythmic wrist flicks: left -> right -> left.",
        shoulders: "Alternating left-right rhythmic shoulder bounce.",
        torso: "Gentle sway matching shoulder rhythm.",
        hips: "Minimal gentle sway.",
        knees: "out_of_frame",
        footwork: "out_of_frame",
        headMovement: "Light rhythmic nod/tilt.",
        facialExpression: "Sweet smiling expression with natural lip movement.",
        transition: "Drops both hands down to waist/abdomen height.",
        isSignatureMove: true,
      },
      {
        segmentId: "S4",
        startSec: 4.38,
        endSec: 6.38,
        rightHand:
          "Extends upward-facing palm forward at abdomen height (5.00-5.50s) -> draws inward placing palm softly over center chest (5.88-6.25s).",
        leftHand:
          "Mirrors upward-facing palm -> layers softly over center chest (holding heart).",
        fingerGesture: "Softly joined 5 fingers.",
        wristMotion: "Turns palms flat upward then flips softly onto chest.",
        shoulders: "Relaxed and soft.",
        torso: "Steady front-facing.",
        hips: "Still.",
        knees: "out_of_frame",
        footwork: "out_of_frame",
        headMovement: "Slight gentle dip then back to lens.",
        facialExpression: "Warm gentle closed-lip smile.",
        transition: "Raises both fists briskly up beside head.",
        isSignatureMove: true,
      },
      {
        segmentId: "S5",
        startSec: 6.38,
        endSec: 8.12,
        rightHand: "Closed soft fist raised beside right head/shoulder waving side-to-side for 4 beats.",
        leftHand: "Mirrors closed soft fist beside left head/shoulder waving in sync.",
        fingerGesture: "Compact soft fists (thumb tucked outside).",
        wristMotion: "4 crisp alternating left-right cheer wrist-waves.",
        shoulders: "Light rhythmic bounce on all 4 beats.",
        torso: "Upright gentle groove.",
        hips: "Subtle pulse.",
        knees: "out_of_frame",
        footwork: "out_of_frame",
        headMovement: "Light rhythmic micro-sway.",
        facialExpression: "Bright cheerful expression.",
        transition: "Drops right hand to sweep across face.",
        isSignatureMove: true,
      },
      {
        segmentId: "S6",
        startSec: 8.12,
        endSec: 9.75,
        rightHand:
          "Raises from below (8.20s) -> sweeps forearm horizontally across nose/mouth level with open 5-finger palm (8.40-8.60s) -> drops elbow to push open palm forward at chest level (8.85-9.50s).",
        leftHand:
          "Opens 5 fingers to viewer's right during right-hand face swipe (8.40-8.60s) -> aligns parallel at chest pushing open palm forward toward camera (8.85-9.50s).",
        fingerGesture: "Open straight 5 fingers, thumbs facing inward toward each other.",
        wristMotion: "Horizontal swipe across face -> crisp upright forward palm push.",
        shoulders: "Level and steady.",
        torso: "Upright centered.",
        hips: "Still.",
        knees: "out_of_frame",
        footwork: "out_of_frame",
        headMovement: "Centered facing lens.",
        facialExpression: "Focused sweet expression.",
        transition: "Rotates wrists inward to form chest heart.",
        isSignatureMove: true,
        avoidCutDuringMove: true,
        cutSafetyNote: "Forearm crossing in front of nose/mouth at 8.40-8.60s",
      },
      {
        segmentId: "S7",
        startSec: 9.75,
        endSec: 11.67,
        rightHand: "Curves wrist inward forming the right half of a clear heart centered in front of chest.",
        leftHand: "Mirrors forming the left half of the chest heart.",
        fingerGesture: "Smoothly curved fingers meeting cleanly at top and bottom of heart.",
        wristMotion: "Rounded inward wrist lock holding heart shape.",
        shoulders: "Gentle rhythmic side-to-side sway.",
        torso: "Front-facing with soft sway.",
        hips: "Subtle sway.",
        knees: "out_of_frame",
        footwork: "out_of_frame",
        headMovement: "Slight sweet tilt.",
        facialExpression: "Warm radiant smile directly into lens.",
        transition: "Releases heart; drops right hand to thigh and lifts left hand to temple.",
        isSignatureMove: true,
        avoidCutDuringMove: true,
        cutSafetyNote: "Signature two-hand heart shape must stay intact",
      },
      {
        segmentId: "S8",
        startSec: 11.67,
        endSec: 14.58,
        rightHand:
          "Rests lightly near right thigh (12.00-12.67s) -> rises to right temple in matching two-finger salute (13.35-13.60s) -> sweeps outward beside head (13.83-14.50s).",
        leftHand:
          "Lifts first to left temple forming two-finger salute (12.55-13.60s) -> sweeps outward beside head in sync with right hand (13.83-14.50s).",
        fingerGesture:
          "Verified high-res zoom: index + middle fingers extended closely together (tight salute / narrow V, NOT wide cheek peace-sign), other 3 fingers curled.",
        wristMotion: "Crisp temple touch then smooth outward sweep.",
        shoulders: "Opens smoothly outward with sweep.",
        torso: "Subtle natural lean.",
        hips: "Still.",
        knees: "out_of_frame",
        footwork: "out_of_frame",
        headMovement: "Straight facing camera.",
        facialExpression: "Bright open-eyed expression softening into smile on sweep.",
        transition: "Drops both hands down to prepare wink and L-frame.",
        isSignatureMove: true,
        avoidCutDuringMove: true,
        cutSafetyNote: "Sequential two-finger temple salute & outward sweep",
      },
      {
        segmentId: "S9",
        startSec: 14.58,
        endSec: 16.83,
        rightHand:
          "Lowers then lifts meeting left hand near mouth (15.42s) -> opens into right half of rectangular L-frame pushing straight toward camera (15.92-16.75s).",
        leftHand:
          "Mirrors meeting near mouth -> opens into left half of rectangular L-frame pushing toward camera.",
        fingerGesture:
          "Horizontal thumb + 4 vertical joined fingers forming a clean open L-frame rectangle.",
        wristMotion: "Crisp 90-degree wrist lock pushing frame smoothly forward.",
        shoulders: "Slight forward lean following frame push.",
        torso: "Subtle forward engagement toward lens.",
        hips: "Still.",
        knees: "out_of_frame",
        footwork: "out_of_frame",
        headMovement: "Subtle cute tilt.",
        facialExpression:
          "Distinct crisp right-eye wink (viewer's left) at 15.17-15.67s, then opens both eyes with a bright smile.",
        transition: "Draws hands back raising both index fingers.",
        isSignatureMove: true,
        avoidCutDuringMove: true,
        cutSafetyNote: "Right-eye wink + expanding two-hand L-frame toward lens",
      },
      {
        segmentId: "S10",
        startSec: 16.83,
        endSec: 20.12,
        rightHand:
          "Points index finger in parallel sway with left hand: right (17.38s) -> left (17.75s) -> right (18.25s) -> left (18.75s) -> points straight forward at camera lens (19.45s) -> sways left/right (19.75-20.00s).",
        leftHand:
          "Mirrors parallel index-finger sway -> points straight forward at camera lens alongside right index finger at 19.45s -> sways left/right.",
        fingerGesture: "Crisp single extended index finger on each hand, remaining 4 fingers curled.",
        wristMotion: "Snappy rhythmic directional pivots on each beat.",
        shoulders: "Alternating rhythmic left-right sway matching finger direction.",
        torso: "Gentle lively sway.",
        hips: "Subtle groove.",
        knees: "out_of_frame",
        footwork: "out_of_frame",
        headMovement: "Tilts rhythmically with finger sway.",
        facialExpression: "Playful mischievous smile locked on camera.",
        transition: "Drops palms upward then pops index fingers up to temples.",
        isSignatureMove: true,
      },
      {
        segmentId: "S11",
        startSec: 20.12,
        endSec: 21.867,
        rightHand:
          "Dips open upward palm low (20.33s) -> pops index finger up beside right temple (20.90s) -> draws index fingertip directly onto center of right cheek (21.35-21.55s) -> releases gently outward beside right shoulder (21.75s).",
        leftHand:
          "Mirrors: dips open palm -> pops index finger beside left temple -> touches left fingertip directly onto center of left cheek (21.35-21.55s) -> releases beside left shoulder (21.75s).",
        fingerGesture:
          "Verified high-res zoom: single extended index fingertips gently touching both cheeks at 21.35-21.55s (thumbs relaxed slightly outward, other 3 fingers curled).",
        wristMotion: "Upward palm dip -> crisp temple pop -> inward cheek touch -> soft release.",
        shoulders: "Light lift on cheek touch then relaxes.",
        torso: "Upright centered.",
        hips: "Still.",
        knees: "out_of_frame",
        footwork: "out_of_frame",
        headMovement: "Cute slight tilt.",
        facialExpression: "Bright wide-eyed sweet smile held through final frame 21.867s.",
        transition: "Clean natural finish.",
        isSignatureMove: true,
        avoidCutDuringMove: true,
        cutSafetyNote: "Signature two-index cheek touch ending (21.35-21.55s)",
      },
    ],
  },
];

export const TIKTOK_DANCE_SOURCE_DATA: readonly DanceTrendSource[] = deepFreeze(
  RAW_TIKTOK_DANCE_SOURCE_DATA
);

const RAW_SOURCE_MAP: Partial<Record<TikTokTrendPresetId, DanceTrendSource>> = {};
for (const item of TIKTOK_DANCE_SOURCE_DATA) {
  RAW_SOURCE_MAP[item.id] = item;
}

export const TIKTOK_DANCE_SOURCE_MAP: Readonly<
  Partial<Record<TikTokTrendPresetId, DanceTrendSource>>
> = Object.freeze(RAW_SOURCE_MAP);

/** Pure lookup for an immutable DanceTrendSource by preset ID */
export function getDanceSourceById(
  trendId: TikTokTrendPresetId | null | undefined
): DanceTrendSource | null {
  if (!trendId) return null;
  return TIKTOK_DANCE_SOURCE_MAP[trendId] ?? null;
}

/**
 * Pure timestamp query helper (Phase 1.5 / Phase 2A):
 * Returns the exact DanceSegment active at `timestampSec` (clamped safely within [0, sourceDurationSec]).
 * Never mutates source data.
 */
export function getDanceSegmentAt(
  trendId: TikTokTrendPresetId,
  timestampSec: number
): DanceSegment | null {
  const source = getDanceSourceById(trendId);
  if (!source || source.choreographyTimeline.length === 0) return null;
  const clamped = Math.max(0, Math.min(source.sourceDurationSec, timestampSec));
  for (let i = 0; i < source.choreographyTimeline.length; i++) {
    const seg = source.choreographyTimeline[i];
    const isLast = i === source.choreographyTimeline.length - 1;
    if (
      clamped >= seg.startSec &&
      (isLast ? clamped <= seg.endSec : clamped < seg.endSec)
    ) {
      return seg;
    }
  }
  return source.choreographyTimeline[source.choreographyTimeline.length - 1] ?? null;
}

/**
 * Pure window query helper (Phase 1.5 / Phase 2A):
 * Returns all DanceSegments intersecting `[startSec, endSec]` in chronological order.
 * Never mutates source data.
 */
export function sliceDanceSegments(
  trendId: TikTokTrendPresetId,
  startSec: number,
  endSec: number
): readonly DanceSegment[] {
  const source = getDanceSourceById(trendId);
  if (!source || endSec <= startSec) return [];
  const lo = Math.max(0, startSec);
  const hi = Math.min(source.sourceDurationSec, endSec);
  if (hi <= lo) return [];
  return source.choreographyTimeline.filter(
    (seg) => seg.endSec > lo + 1e-6 && seg.startSec < hi - 1e-6
  );
}
