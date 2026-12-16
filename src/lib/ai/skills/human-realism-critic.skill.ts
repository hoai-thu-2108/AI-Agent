import {
  buildFullVeoScenePrompt,
  type BuildVeoScenePromptParams,
} from "@/lib/ai/veo-prompt-builder";
import {
  normalizeMotionPlanV4,
  resolveEffectiveClipSec,
  resolveHumanRealismEnvironment,
  sanitizeRealismCliches,
  type HumanRealismEnvironment,
} from "@/lib/ai/skills/human-realism.skill";
import { countVietnameseWords } from "@/lib/ai/skills/script-critic.skill";
import type {
  ActingMode,
  AsmrPreset,
  DeliveryMode,
  ImageMotionReadinessReport,
  KocMakeupPreset,
  LookbookCampaignConfig,
  ProductAnalysis,
  ProductCategory,
  RealismFinding,
  StylingAccessoryItem,
  VeoInputMode,
  VideoBriefScene,
} from "@/types/agent";

export type RealismGroupKey =
  | "startingPose"
  | "physics"
  | "expression"
  | "gaze"
  | "density"
  | "inertia"
  | "environment"
  | "camera"
  | "consistency";

export const REALISM_GROUP_WEIGHTS: Record<RealismGroupKey, number> = {
  startingPose: 15,
  physics: 20,
  expression: 15,
  gaze: 10,
  density: 15,
  inertia: 10,
  environment: 5,
  camera: 5,
  consistency: 5,
};

export type RealismScoreBand =
  | "good"
  | "review"
  | "fix"
  | "insufficient_data";

export interface RealismGroupResult {
  key: RealismGroupKey;
  labelVi: string;
  weight: number;
  status: "evaluated" | "not_applicable" | "unevaluated";
  severity?: "error" | "warning" | "info" | "pass";
  earnedPoints: number;
  findingCodes: string[];
}

export interface SceneRealismEvaluation {
  sceneNumber: number;
  status: "scored" | "insufficient_data";
  score: number | null;
  band: RealismScoreBand;
  evaluatedWeight: number;
  applicableWeight: number;
  missingCriteriaCount: number;
  findings: RealismFinding[];
  hardErrors: RealismFinding[];
  groups: RealismGroupResult[];
  compiledPromptPreview: string;
  summaryVi: string;
}

export interface BriefRealismEvaluation {
  status: "scored" | "insufficient_data";
  score: number | null;
  band: RealismScoreBand;
  hardErrorCount: number;
  warningCount: number;
  scenes: SceneRealismEvaluation[];
  summaryVi: string;
}

export interface EvaluateSceneRealismContext {
  productName?: string;
  productCategory?: ProductCategory;
  selectedColor?: string | null;
  productAnalysis?: ProductAnalysis | null;
  stylingItems?: StylingAccessoryItem[];
  kocName?: string | null;
  kocHeightCm?: number | null;
  kocWeightKg?: number | null;
  characterDna?: string | null;
  makeupPresetId?: string | null;
  makeupPresets?: KocMakeupPreset[];
  hairPresetId?: string | null;
  nailPresetId?: string | null;
  actingMode?: ActingMode | null;
  scenario?: string | null;
  backgroundLabel?: string | null;
  backgroundImageUrl?: string | null;
  aestheticStyle?: string | null;
  deliveryMode?: DeliveryMode | null;
  briefAsmrPreset?: AsmrPreset | null;
  inputMode?: VeoInputMode;
  hasAngleImage?: boolean;
  lookbookConfig?: LookbookCampaignConfig | null;
  imageMotionReadiness?: ImageMotionReadinessReport | null;
  adjacentScene?: VideoBriefScene | null;
  /** Skip full Veo prompt re-compilation when testing raw scene strings directly */
  useRawScenePromptOnly?: boolean;
}

const GROUP_LABELS_VI: Record<RealismGroupKey, string> = {
  startingPose: "Tư thế mở",
  physics: "Vật lý",
  expression: "Biểu cảm",
  gaze: "Hướng nhìn",
  density: "Mật độ hành động",
  inertia: "Quán tính",
  environment: "Môi trường",
  camera: "Camera",
  consistency: "Nhất quán",
};

const ALL_GROUPS: RealismGroupKey[] = [
  "startingPose",
  "physics",
  "expression",
  "gaze",
  "density",
  "inertia",
  "environment",
  "camera",
  "consistency",
];

/**
 * Deterministic FNV-1a fingerprint over editable scene fields for optimistic concurrency.
 */
export function computeSceneFingerprint(scene: VideoBriefScene): string {
  const payload = JSON.stringify({
    sceneNumber: scene.sceneNumber,
    title: scene.title ?? "",
    durationSec: scene.durationSec ?? 0,
    recommendedClipSec: scene.recommendedClipSec ?? null,
    shotType: scene.shotType ?? "",
    cameraMovement: scene.cameraMovement ?? "",
    actionDescription: scene.actionDescription ?? "",
    expressionAndGaze: scene.expressionAndGaze ?? "",
    microActions: scene.microActions ?? [],
    speakingMode: scene.speakingMode ?? null,
    asmrPreset: scene.asmrPreset ?? null,
    actingMode: scene.actingMode ?? null,
    makeupPresetId: scene.makeupPresetId ?? null,
    hairPresetId: scene.hairPresetId ?? null,
    nailPresetId: scene.nailPresetId ?? null,
    voice: scene.voice ?? "",
    onScreenText: scene.onScreenText ?? "",
    imagePrompt: scene.imagePrompt ?? "",
    veoVideoPrompt: scene.veoVideoPrompt ?? "",
    motionPlan: scene.motionPlan ?? null,
    actingPlan: scene.actingPlan ?? null,
    promptSource: scene.promptSource ?? null,
  });
  let h = 2166136261;
  for (let i = 0; i < payload.length; i++) {
    h ^= payload.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

/**
 * R02: Deterministic FNV-1a version token across the editable brief payload + all scene fingerprints.
 * Used to detect stale whole-brief saves (autosave, manual Save, AI repair) across browser tabs.
 */
export function computeBriefVersion(brief: {
  hook3s?: string | null;
  cta?: string | null;
  voiceoverScript?: string | null;
  deliveryMode?: string | null;
  asmrPreset?: string | null;
  backgroundImageUrl?: string | null;
  makeupPresetId?: string | null;
  hairPresetId?: string | null;
  status?: string | null;
  scenes?: VideoBriefScene[] | null;
}): string {
  const payload = JSON.stringify({
    hook3s: brief.hook3s ?? "",
    cta: brief.cta ?? "",
    voiceoverScript: brief.voiceoverScript ?? "",
    deliveryMode: brief.deliveryMode ?? "",
    asmrPreset: brief.asmrPreset ?? "",
    backgroundImageUrl: brief.backgroundImageUrl ?? "",
    makeupPresetId: brief.makeupPresetId ?? "",
    hairPresetId: brief.hairPresetId ?? "",
    status: brief.status ?? "",
    sceneFingerprints: (brief.scenes ?? []).map((s) => computeSceneFingerprint(s)),
  });
  let h = 2166136261;
  for (let i = 0; i < payload.length; i++) {
    h ^= payload.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

/**
 * R05: Deterministic fingerprint over Step 03 image QA & motionReadiness so Motion QA
 * knows when prompt/image-QA suggestions went stale without invalidating clip observations.
 */
export function computeImageQaFingerprint(
  qaReport?: {
    evaluatedImageUrl?: string | null;
    overallScore?: number;
    passed?: boolean;
    motionReadiness?: ImageMotionReadinessReport | null;
  } | null
): string {
  if (!qaReport) return "";
  const payload = JSON.stringify({
    evaluatedImageUrl: qaReport.evaluatedImageUrl ?? "",
    overallScore: qaReport.overallScore ?? null,
    passed: qaReport.passed ?? null,
    motionReadiness: qaReport.motionReadiness ?? null,
  });
  let h = 2166136261;
  for (let i = 0; i < payload.length; i++) {
    h ^= payload.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

/**
 * Removes quoted spoken dialogue, parenthetical negations, and negated clauses
 * so rules like "NO open-tooth grin", "never hold a frozen smile", or "ZERO lip corners lift first"
 * do not trigger false positives.
 */
export function stripNegatedAndQuotedSegments(text: string): string {
  if (!text) return "";
  return text
    .replace(/Dialogue\s*\([^)]*\)\s*:\s*"[^"]*"/gi, " ")
    .replace(/\([^)]*\b(?:ZERO|NO|NEVER|NOT|AVOID|STRICTLY)\b[^)]*\)/gi, " ")
    .replace(
      /\b(?:strictly\s+no|strictly\s+forbid(?:den)?|no|zero|never|avoid|without|forbid|not)\s+(?:any\s+)?[^.,;\n]{1,75}/gi,
      " "
    )
    .replace(/[ \t]{2,}/g, " ");
}

function getBandFromScore(score: number | null): RealismScoreBand {
  if (score === null || !Number.isFinite(score)) return "insufficient_data";
  if (score >= 90) return "good";
  if (score >= 75) return "review";
  return "fix";
}

function mapCodeToGroup(finding: RealismFinding): RealismGroupKey {
  switch (finding.code) {
    case "HR04":
      return "startingPose";
    case "HR05":
      return "physics";
    case "HR01":
    case "HR07":
      return "expression";
    case "HR06":
      return /gaze|look|nhìn|ánh mắt/i.test(finding.evidence)
        ? "gaze"
        : "expression";
    case "HR03":
    case "HR09":
    case "HR11":
      return "density";
    case "HR10":
      return /facial|expression|smile|biểu cảm|mặt/i.test(finding.evidence)
        ? "expression"
        : "inertia";
    case "HR08":
      return "camera";
    case "HR02":
    case "HR12":
      return "consistency";
    case "GAZE":
      return "gaze";
    case "INERTIA":
      return "inertia";
    case "LIGHT":
      return "environment";
    default:
      return "consistency";
  }
}

export function computeRealismScoreFromGroups(
  groups: RealismGroupResult[],
  hardErrors: RealismFinding[] = []
): {
  status: "scored" | "insufficient_data";
  score: number | null;
  band: RealismScoreBand;
  evaluatedWeight: number;
  applicableWeight: number;
  missingCriteriaCount: number;
  hardErrors: RealismFinding[];
} {
  const applicableWeight = groups
    .filter((g) => g.status !== "not_applicable")
    .reduce((sum, g) => sum + g.weight, 0);
  const evaluatedGroups = groups.filter((g) => g.status === "evaluated");
  const evaluatedWeight = evaluatedGroups.reduce((sum, g) => sum + g.weight, 0);
  const missingCriteriaCount = groups.filter(
    (g) => g.status === "unevaluated"
  ).length;

  if (applicableWeight <= 0 || evaluatedWeight <= applicableWeight * 0.5) {
    return {
      status: "insufficient_data",
      score: null,
      band: "insufficient_data",
      evaluatedWeight,
      applicableWeight,
      missingCriteriaCount,
      hardErrors,
    };
  }

  const earned = evaluatedGroups.reduce((sum, g) => sum + g.earnedPoints, 0);
  const score = (100 * earned) / evaluatedWeight;
  return {
    status: "scored",
    score,
    band: getBandFromScore(score),
    evaluatedWeight,
    applicableWeight,
    missingCriteriaCount,
    hardErrors,
  };
}

function resolveCompiledPrompt(
  scene: VideoBriefScene,
  ctx: EvaluateSceneRealismContext
): string {
  if (ctx.useRawScenePromptOnly || !ctx.productName) {
    return (scene.veoVideoPrompt || "").trim();
  }
  const params: BuildVeoScenePromptParams = {
    scene,
    productName: ctx.productName,
    productCategory: ctx.productCategory ?? "clothing",
    selectedColor: ctx.selectedColor,
    productAnalysis: ctx.productAnalysis,
    stylingItems: ctx.stylingItems,
    kocName: ctx.kocName,
    kocHeightCm: ctx.kocHeightCm,
    kocWeightKg: ctx.kocWeightKg,
    characterDna: ctx.characterDna,
    makeupPresetId: scene.makeupPresetId || ctx.makeupPresetId,
    makeupPresets: ctx.makeupPresets,
    hairPresetId: scene.hairPresetId || ctx.hairPresetId,
    nailPresetId: scene.nailPresetId || ctx.nailPresetId,
    actingMode:
      scene.actingMode || ctx.actingMode || ctx.lookbookConfig?.actingMode,
    scenario: ctx.scenario,
    backgroundLabel: ctx.backgroundLabel,
    backgroundImageUrl: ctx.backgroundImageUrl,
    aestheticStyle: ctx.aestheticStyle,
    deliveryMode: ctx.deliveryMode,
    briefAsmrPreset: ctx.briefAsmrPreset,
    inputMode: ctx.inputMode,
    hasAngleImage: ctx.hasAngleImage,
  };
  return buildFullVeoScenePrompt(params);
}

function isChestOrCloseupFraming(scene: VideoBriefScene): boolean {
  const hay = `${scene.shotType || ""} ${scene.framingEnum || ""} ${scene.imagePrompt || ""}`;
  return (
    /chest[\s-]?up|medium[\s-]?close|close[\s-]?up|closeup_detail|cận\s*mặt|trung[\s-]?cận|bán\s*thân|seated/i.test(
      hay
    ) && !/full[\s-]?body|toàn\s*thân|head[\s-]?to[\s-]?toe/i.test(hay)
  );
}

function extractTimelineSliceWindows(text: string): Array<{
  startSec: number;
  endSec: number;
  body: string;
}> {
  const windows: Array<{ startSec: number; endSec: number; body: string }> = [];
  const regex = /(\d+(?:\.\d+)?)\s*[-–]\s*(\d+(?:\.\d+)?)\s*s\b[:\s]*([^\n]+)/gi;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(text)) !== null) {
    const startSec = Number(m[1]);
    const endSec = Number(m[2]);
    const body = (m[3] || "").trim();
    if (Number.isFinite(startSec) && Number.isFinite(endSec) && body) {
      windows.push({ startSec, endSec, body });
    }
  }
  return windows;
}

function isPassiveMotionCue(cue: string): boolean {
  return /\b(?:blink|breathe|breathing|hair\s+(?:sway|follow|inertia|breeze)|fabric\s+(?:sway|drape|inertia|settle)|fringe\s+settle|bag\s+(?:follow|sway))\b/i.test(
    cue
  );
}

function isDanceOrMandatoryTemplate(
  scene: VideoBriefScene,
  ctx: EvaluateSceneRealismContext
): boolean {
  const tid = ctx.lookbookConfig?.templateId;
  if (
    tid === "paper_doll_match_cut" ||
    tid === "doorway_walk_editorial" ||
    tid === "indoor_haul_detail"
  ) {
    return true;
  }
  if (scene.sceneRole === "intro_bundle") return true;
  const hay = `${scene.actionDescription || ""} ${ctx.aestheticStyle || ""}`;
  return /\b(?:dance|groove|nhún|nhảy|choreography|match[\s-]?cut)\b/i.test(hay);
}

/**
 * Deterministic 0-token Local Critic (P1.1) implementing HR01–HR12 + GAZE/INERTIA/LIGHT
 * and strict weighted scoring (applicable > 50% evaluated, unrounded threshold bands).
 */
export function evaluateSceneRealism(
  scene: VideoBriefScene,
  ctx: EvaluateSceneRealismContext = {}
): SceneRealismEvaluation {
  const compiledPrompt = resolveCompiledPrompt(scene, ctx);
  const rawSceneVeo = (scene.veoVideoPrompt || "").trim();
  const hasPrompt = compiledPrompt.length > 0 || rawSceneVeo.length > 0;
  const hasPlan = Boolean(scene.motionPlan && scene.motionPlan.phases?.length);
  const lookbookCfg = ctx.lookbookConfig ?? ctx.productAnalysis?.lookbookConfig ?? null;
  const effectiveDelivery: DeliveryMode =
    ctx.deliveryMode || (lookbookCfg?.isLookbook ? "visual_music_only" : "voiceover_broll");
  const clipSec = resolveEffectiveClipSec({
    scene,
    deliveryMode: effectiveDelivery,
    templateId: lookbookCfg?.templateId ?? null,
  });

  if ((!hasPrompt && !hasPlan) || !Number.isFinite(scene.durationSec) || scene.durationSec <= 0) {
    const emptyGroups: RealismGroupResult[] = ALL_GROUPS.map((key) => ({
      key,
      labelVi: GROUP_LABELS_VI[key],
      weight: REALISM_GROUP_WEIGHTS[key],
      status: "unevaluated",
      earnedPoints: 0,
      findingCodes: [],
    }));
    return {
      sceneNumber: scene.sceneNumber,
      status: "insufficient_data",
      score: null,
      band: "insufficient_data",
      evaluatedWeight: 0,
      applicableWeight: 100,
      missingCriteriaCount: ALL_GROUPS.length,
      findings: [],
      hardErrors: [],
      groups: emptyGroups,
      compiledPromptPreview: compiledPrompt,
      summaryVi: "Chưa đủ dữ liệu (thiếu prompt hoặc thời lượng cảnh).",
    };
  }

  const findings: RealismFinding[] = [];
  const textToInspect = compiledPrompt || rawSceneVeo;
  const positiveText = stripNegatedAndQuotedSegments(textToInspect);
  const positiveRawVeo = stripNegatedAndQuotedSegments(rawSceneVeo || compiledPrompt);
  const windows = extractTimelineSliceWindows(textToInspect);
  const chestOrClose = isChestOrCloseupFraming(scene);
  const env: HumanRealismEnvironment = resolveHumanRealismEnvironment({
    backgroundType: lookbookCfg?.backgroundType ?? null,
    outdoorCameraMode: lookbookCfg?.outdoorCameraMode ?? null,
    hasLockedBackground: Boolean(ctx.backgroundImageUrl || ctx.backgroundLabel || lookbookCfg?.isLookbook),
  });
  const effectiveInputMode: VeoInputMode =
    ctx.inputMode ??
    (lookbookCfg?.templateId === "doorway_walk_editorial" &&
    scene.sceneRole !== "intro_bundle"
      ? "ingredients"
      : "first_frame");

  // --- HR01: Forced constant smile throughout clip ---
  if (
    /\b(?:constant\s+smile|keeps?\s+smiling\s+(?:continuously|throughout|all\s+clip)|holds?\s+(?:an?\s+)?identical\s+smile|smiling\s+non-?stop)\b/i.test(
      positiveText
    ) ||
    (windows.length >= 3 &&
      windows.every((w) => /\bsmile|smiling|grin\b/i.test(stripNegatedAndQuotedSegments(w.body))) &&
      !/soften|relax|neutral|calm/i.test(positiveText))
  ) {
    findings.push({
      code: "HR01",
      severity: "warning",
      evidence: "Ép giữ nụ cười liên tục suốt clip không có nhịp thả lỏng.",
      suggestionVi:
        "Thêm khoảnh khắc quan sát đồ hoặc để nụ cười dịu tự nhiên về trạng thái thư giãn ở cuối nhịp.",
      source: "prompt",
    });
  }

  // --- HR02: Mouth lock contradiction (closed lips vs open smile / parted lips / speech) ---
  const isLipSync =
    effectiveDelivery === "veo_talking_head" &&
    scene.speakingMode === "veo_lip_sync";
  const isClosedLipMode =
    !isLipSync && effectiveDelivery !== "visual_music_only";

  const hasOpenMouthInPositive =
    /\b(?:open[- ]?tooth\s+smile|parted[- ]?lips|mouth\s+open(?:s|ing)?|wide\s+grin)\b/i.test(
      positiveText
    );
  const hasClosedLipInPositive =
    /\b(?:lips\s+(?:remain|stay|keep)\s+(?:naturally\s+)?closed|closed[- ]?lip(?:s)?)\b/i.test(
      positiveText
    );

  const sameWindowConflict = windows.some((w) => {
    const posW = stripNegatedAndQuotedSegments(w.body);
    return (
      /\bclosed[- ]?lip(?:s)?\b/i.test(posW) &&
      /\b(?:open[- ]?tooth|parted[- ]?lips|speaking|talking)\b/i.test(posW)
    );
  });

  if (
    sameWindowConflict ||
    (isClosedLipMode && hasOpenMouthInPositive) ||
    (isClosedLipMode &&
      hasClosedLipInPositive &&
      /\bDialogue\s*\(Vietnamese\)/i.test(textToInspect))
  ) {
    findings.push({
      code: "HR02",
      severity: "error",
      evidence: sameWindowConflict
        ? "Cùng một khoảng thời gian vừa yêu cầu khép môi vừa yêu cầu mở miệng/cười lộ răng."
        : "Chế độ B-roll im môi (voiceover_broll/silent) nhưng prompt lại gọi open-tooth smile / parted lips / thoại.",
      suggestionVi:
        "Đổi các mô tả cười lộ răng/hé môi sang mỉm cười khép môi thư giãn hoặc bỏ câu thoại khỏi cảnh im môi.",
      source: "prompt",
    });
  }

  // --- HR03: Voluntary action density exceeds budget ---
  const voluntaryMicros = (scene.microActions ?? []).filter(
    (m) => m.trim() && !isPassiveMotionCue(m)
  );
  const activeActionTokens = [
    ...(scene.motionPlan?.secondaryMotion ?? []).filter((m) => !isPassiveMotionCue(m)),
    ...voluntaryMicros,
  ];
  const actionPhraseCount =
    (scene.actionDescription
      ? scene.actionDescription.split(/\s*(?:→|->|rồi|,|và|then)\s*/i).filter((x) => x.trim().length > 4).length
      : 0) + activeActionTokens.length;
  const maxActionsAllowed = clipSec <= 6 ? 3 : 4; // 1 primary + 1-2 voluntary + phrasing buffer
  if (!isDanceOrMandatoryTemplate(scene, ctx) && actionPhraseCount > maxActionsAllowed) {
    findings.push({
      code: "HR03",
      severity: "warning",
      evidence: `Phát hiện ~${actionPhraseCount} nhịp hành động chủ động trong clip ${clipSec}s (vượt ngân sách).`,
      suggestionVi:
        "Giữ 1 hành động chính và tối đa 1–2 hành động phụ chủ động; bỏ bớt cử chỉ phụ ít liên quan.",
      source: scene.motionPlan ? "plan" : "prompt",
    });
  }

  // --- HR04: Start-frame physics vs verified image state ---
  const readiness = ctx.imageMotionReadiness;
  const startEvidence = readiness
    ? "image_qa"
    : scene.motionPlan?.startEvidence ?? "unknown";
  const openingWindow = windows[0]?.body || scene.motionPlan?.startingPose || positiveRawVeo;
  const posOpening = stripNegatedAndQuotedSegments(openingWindow);

  if (readiness) {
    const feetObs = (readiness.observedFeet || readiness.observedPose || "").toLowerCase();
    const handsObs = (readiness.observedHands || readiness.observedPose || "").toLowerCase();
    if (
      /(lift|raised|nhấc\s*chân|tiptoe|kiễng)/i.test(feetObs) &&
      /\b(?:both\s+(?:feet|boots)\s+grounded|stand(?:s|ing)?\s+with\s+both\s+feet)\b/i.test(posOpening)
    ) {
      findings.push({
        code: "HR04",
        severity: "error",
        evidence: `Ảnh QA ghi nhận "${readiness.observedFeet || readiness.observedPose}" nhưng giây 0 yêu cầu cả hai chân chạm đất.`,
        suggestionVi:
          "Sửa nhịp mở đầu thành hạ chân đang nhấc xuống đất trước khi chuyển trọng tâm, hoặc tạo lại ảnh đứng vững.",
        source: "image",
      });
    }
    if (
      /(holding\s+bundle|carrying|ôm\s*đồ|cầm\s*túi)/i.test(handsObs) &&
      /\b(?:waves?\s+both\s+hands|both\s+arms\s+open\s+wide|hands\s+in\s+pockets?)\b/i.test(posOpening)
    ) {
      findings.push({
        code: "HR04",
        severity: "error",
        evidence: `Tay trong ảnh đang giữ đồ ("${readiness.observedHands || readiness.observedPose}") nhưng giây 0 yêu cầu vẫy cả hai tay / đút túi.`,
        suggestionVi:
          "Giữ tay cầm đồ đúng vật thể thật trong ảnh, chỉ dùng tay rảnh còn lại để cử động.",
        source: "image",
      });
    }
  } else if (
    effectiveInputMode === "first_frame" &&
    /\b0(?:\.0)?\s*[-–]\s*1(?:\.\d)?s:[^\n]*steps?\s+(?:smoothly\s+)?(?:out\s+from\s+the\s+open\s+left\s+doorway|into\s+frame\s+from\s+the\s+left)/i.test(
      posOpening
    ) &&
    /center|standing/i.test(`${scene.imagePrompt} ${scene.motionPlan?.startingPose || ""}`)
  ) {
    findings.push({
      code: "HR04",
      severity: "error",
      evidence: "Ảnh đầu (First Frame) đứng ở trung tâm nhưng giây 0.0s lại bắt bước từ cửa ngoài khung hình vào.",
      suggestionVi:
        "Bắt đầu chuyển động ngay từ tư thế đứng hiện có trong ảnh, hoặc dùng Flow Ingredients mode cho cảnh bước từ cửa.",
      source: "prompt",
    });
  } else if (startEvidence === "unknown" && !scene.motionPlan?.startingPose) {
    findings.push({
      code: "HR04",
      severity: "info",
      evidence: "Chưa có xác minh tư thế mở từ QA ảnh hoặc kế hoạch motionPlan.",
      suggestionVi:
        "Chạy QA ảnh ở Bước 03 hoặc bổ sung startingPose để đối chiếu tư thế mở cảnh.",
      source: "plan",
    });
  }

  // --- HR05: Grounded weight transfer on full-body walking/stepping/foot-lift ---
  const hasLowerBodyStep =
    /\b(?:walk(?:s|ing)?|stride|step(?:s|ping)?\s+(?:forward|in|into|side|out)|pivot|heel[- ]?lift|shift\s+onto\s+one\s+leg)\b/i.test(
      positiveText
    );
  const hasWeightSupportCue =
    /\b(?:weight\s+(?:transfer|shift|moves?|onto)|supporting\s+(?:leg|foot)|grounded|standing\s+leg|knee\s+(?:yields?|softens?|bends?)|chuyển\s*trọng\s*tâm|chân\s*trụ)\b/i.test(
      positiveText
    );
  if (!chestOrClose && hasLowerBodyStep && !hasWeightSupportCue) {
    findings.push({
      code: "HR05",
      severity: "warning",
      evidence: "Có chuyển động bước chân/xoay người nhưng thiếu mô tả chân trụ, chuyển trọng tâm hoặc phản ứng gối-hông.",
      suggestionVi:
        "Bổ sung chân trụ chịu lực, gối mềm và hông đi theo trước khi bước hoặc xoay.",
      source: "prompt",
    });
  }

  // --- HR06: Adjacent scene repetitive gaze+pose+smile+ending ---
  if (
    ctx.adjacentScene &&
    ctx.actingMode !== "template_clone" &&
    scene.transitionHint !== "match_cut"
  ) {
    const sig = (s: VideoBriefScene) =>
      `${(s.expressionAndGaze || "").trim().toLowerCase()}|${(s.actionDescription || "").trim().toLowerCase()}`;
    const curSig = sig(scene);
    const adjSig = sig(ctx.adjacentScene);
    if (
      curSig.length > 16 &&
      curSig === adjSig
    ) {
      findings.push({
        code: "HR06",
        severity: "warning",
        evidence: `Cảnh SC-0${scene.sceneNumber} lặp nguyên chuỗi biểu cảm, ánh mắt và hành động của cảnh liền kề SC-0${ctx.adjacentScene.sceneNumber}.`,
        suggestionVi:
          "Đổi hướng nhìn, nhịp chuyển trọng tâm hoặc cách kết cảnh khác với cảnh liền kề.",
        source: "plan",
      });
    }
  }

  // --- HR07: Anatomical muscle micro-scripting / blink counting ---
  const muscleMatch = positiveText.match(
    /\b(?:lip\s+corners?\s+lift\s+first|blink\s+\d+\s+times|contract\s+(?:cheek|facial|zygomaticus)\s+muscles?)\b/i
  );
  if (muscleMatch) {
    findings.push({
      code: "HR07",
      severity: "error",
      evidence: `Phát hiện lập lịch co cơ/đếm chớp mắt nhân tạo: "${muscleMatch[0]}".`,
      suggestionVi:
        "Thay bằng mục tiêu ánh mắt và phản ứng tự nhiên theo ngữ cảnh (không ra lệnh từng nhóm cơ).",
      source: "prompt",
    });
  }

  // --- HR08: Camera contradiction or over-complex simultaneous movement ---
  const isLockedCamera =
    scene.cameraAxisEnum === "static_tripod_locked" ||
    /static\s*(?:locked\s*)?tripod/i.test(scene.cameraMovement || "");
  const handheldMoveMatch = positiveRawVeo.match(
    /\b(?:handheld\s+(?:micro-?shake|pan|follow)|orbit\s+around|dolly\s+zoom|sweeping\s+tracking\s+pan)\b/i
  );
  if (isLockedCamera && handheldMoveMatch) {
    findings.push({
      code: "HR08",
      severity: "error",
      evidence: `Camera khóa tĩnh (static tripod) nhưng mô tả lại yêu cầu "${handheldMoveMatch[0]}".`,
      suggestionVi:
        "Giữ camera đứng yên tuyệt đối hoặc đổi cameraMovement sang handheld nếu là cảnh Travel Vlog.",
      source: "prompt",
    });
  } else {
    const camLower = `${scene.cameraMovement || ""} ${positiveRawVeo}`.toLowerCase();
    const moveTypes = [
      /\bpan\b/.test(camLower),
      /\bzoom\b/.test(camLower),
      /\borbit\b/.test(camLower),
      /\btilt\b/.test(camLower),
    ].filter(Boolean).length;
    if (moveTypes >= 3) {
      findings.push({
        code: "HR08",
        severity: "warning",
        evidence: "Camera có quá nhiều chuyển động đồng thời (pan + zoom + orbit/tilt).",
        suggestionVi:
          "Chỉ giữ một chuyển động máy hỗ trợ hành động chính để tránh trôi mặt và méo nền.",
        source: "prompt",
      });
    }
  }

  // --- HR09: Continuous rapid pose-switching without settle/hold ---
  const isIntentionalCutOnAction =
    scene.transitionHint === "beat_drop" ||
    lookbookCfg?.templateId === "doorway_walk_editorial" ||
    lookbookCfg?.templateId === "indoor_haul_detail";
  if (
    !isIntentionalCutOnAction &&
    windows.length >= 3 &&
    !/\b(?:settle|hold|pause|stop|rest|recover|balanced\s+stance)\b/i.test(
      `${positiveText} ${scene.motionPlan?.settleState || ""}`
    )
  ) {
    findings.push({
      code: "HR09",
      severity: "warning",
      evidence: "Nhiều nhịp đổi tư thế liên tiếp mà thiếu điểm dừng hoặc trạng thái ổn định (settle).",
      suggestionVi:
        "Thêm trạng thái dừng/ổn định nhẹ cuối cảnh để người xem kịp nhìn dáng đồ.",
      source: "prompt",
    });
  }

  // --- HR10: Over-rigid freezing of fabric, hair, or facial expression ---
  const freezeMatch = positiveText.match(
    /\b(?:freeze\s+(?:every\s+)?hair\s+strand|completely\s+frozen\s+expression|rigid\s+motionless\s+fabric|zero\s+fabric\s+movement)\b/i
  );
  if (freezeMatch) {
    findings.push({
      code: "HR10",
      severity: "warning",
      evidence: `Khóa cứng vật liệu/biểu cảm quá mức: "${freezeMatch[0]}".`,
      suggestionVi:
        "Chỉ khóa thiết kế và độ dài gấu váy, vẫn cho phép vải và tóc phản ứng tự nhiên theo quán tính.",
      source: "prompt",
    });
  }

  // --- HR11: Impossible single-hand dual task ---
  const isArmBundle =
    scene.sceneRole === "intro_bundle" &&
    lookbookCfg?.introStyle !== "rack_touch" &&
    !/rack_touch|giá treo/i.test(scene.title);
  if (
    (isArmBundle &&
      /\b(?:carrying\s+(?:arm|forearm|hand)\s+also|both\s+hands?\s+(?:sweep|free|tuck)|bundle[^\n.]{0,40}tuck(?:s|ing)?\s+hair)\b/i.test(
        positiveText
      )) ||
    /\b(?:(?:same|carrying)\s+(?:hand|arm|forearm)\s+(?:holding|carrying)?[^\n.]{0,35}also|while\s+both\s+hands\s+(?:behind\s+back|in\s+pockets)[^\n.]{0,40}(?:touch|adjust|hold\s+bag))\b/i.test(
      positiveText
    )
  ) {
    findings.push({
      code: "HR11",
      severity: "error",
      evidence: "Gán hai nhiệm vụ xung đột cho cùng một tay hoặc khi cả hai tay đang bận.",
      suggestionVi:
        "Giữ tay ôm đồ/cầm túi chuyên trách một việc và chỉ rõ tay rảnh còn lại thực hiện thao tác phụ.",
      source: "prompt",
    });
  }

  // --- HR12: Timeline exceeds clipSec, conflicting speed, or lip-sync violation ---
  const maxTimestamp = windows.reduce((m, w) => Math.max(m, w.endSec), 0);
  const speedConflict =
    /\bslow[- ]?motion\b/i.test(positiveText) &&
    /\breal[- ]?time\s+1\.0x\b/i.test(positiveText);
  const lipWords = countVietnameseWords(scene.voice);
  const lipSyncViolation =
    isLipSync &&
    (lipWords === 0 ||
      lipWords > 26 ||
      (/full[\s-]?body|toàn\s*thân/i.test(`${scene.shotType} ${scene.imagePrompt}`) &&
        !/chest[\s-]?up|medium[\s-]?close/i.test(`${scene.shotType} ${scene.imagePrompt}`)));

  if (maxTimestamp > clipSec + 0.2 || speedConflict || lipSyncViolation) {
    const reasons: string[] = [];
    if (maxTimestamp > clipSec + 0.2) {
      reasons.push(`mốc timeline tới ${maxTimestamp}s vượt thời lượng clip ${clipSec}s`);
    }
    if (speedConflict) {
      reasons.push("vừa yêu cầu slow-motion vừa yêu cầu real-time 1.0x");
    }
    if (lipSyncViolation) {
      reasons.push(`vi phạm khóa lip-sync (${lipWords} từ hoặc thiếu khung chest-up)`);
    }
    findings.push({
      code: "HR12",
      severity: "error",
      evidence: reasons.join("; "),
      suggestionVi:
        "Chuẩn hóa mốc timeline về đúng 4/6/8s, giữ tốc độ 1.0x và bảo đảm khóa chest-up + 18–24 từ thuần Việt cho cảnh nói.",
      source: "prompt",
    });
  }

  // --- Auxiliary GAZE / INERTIA / LIGHT ---
  if (
    /\b(?:stare\s+unblinkingly\s+into\s+the\s+camera\s+the\s+entire|never\s+look\s+away\s+from\s+lens)\b/i.test(
      positiveText
    )
  ) {
    findings.push({
      code: "GAZE",
      severity: "warning",
      evidence: "Ép nhìn chằm chằm vào ống kính không rời suốt cả clip.",
      suggestionVi:
        "Cho phép ánh mắt nhìn xuống chi tiết sản phẩm hoặc lướt nhẹ tự nhiên rồi mới quay lại nhìn cam.",
      source: "prompt",
    });
  }

  if (
    env === "indoor_locked" &&
    /\b(?:outdoor\s+wind\s+blowing|wind-blown\s+(?:hair|skirt|grass))\b/i.test(positiveText)
  ) {
    findings.push({
      code: "LIGHT",
      severity: "error",
      evidence: "Cảnh trong nhà khóa phòng nhưng prompt lại có gió ngoài trời thổi tóc/cỏ.",
      suggestionVi:
        "Bỏ mô tả gió ngoài trời khỏi cảnh phòng kín indoor.",
      source: "prompt",
    });
  } else if (
    (env === "outdoor_locked" || env === "outdoor_dynamic") &&
    /\b(?:walnut\s+(?:wood\s+)?floor|indoor\s+apartment\s+walls)\b/i.test(positiveRawVeo)
  ) {
    findings.push({
      code: "LIGHT",
      severity: "error",
      evidence: "Cảnh ngoài trời (outdoor) nhưng prompt còn sót mô tả sàn gỗ óc chó / tường căn hộ.",
      suggestionVi:
        "Thay bằng nền đất/đường đi thực tế của bối cảnh ngoài trời.",
      source: "prompt",
    });
  }

  // Build group scores
  const findingsByGroup = new Map<RealismGroupKey, RealismFinding[]>();
  for (const f of findings) {
    const g = mapCodeToGroup(f);
    const list = findingsByGroup.get(g) ?? [];
    list.push(f);
    findingsByGroup.set(g, list);
  }

  const groups: RealismGroupResult[] = ALL_GROUPS.map((key) => {
    const weight = REALISM_GROUP_WEIGHTS[key];
    // Chest-up / close-up shots do not evaluate full-body foot/weight physics
    if (key === "physics" && chestOrClose) {
      return {
        key,
        labelVi: GROUP_LABELS_VI[key],
        weight,
        status: "not_applicable",
        earnedPoints: 0,
        findingCodes: [],
      };
    }
    if (key === "startingPose" && startEvidence === "unknown" && !scene.motionPlan?.startingPose) {
      return {
        key,
        labelVi: GROUP_LABELS_VI[key],
        weight,
        status: "unevaluated",
        severity: "info",
        earnedPoints: 0,
        findingCodes: ["HR04"],
      };
    }

    const groupFindings = findingsByGroup.get(key) ?? [];
    const hasError = groupFindings.some((f) => f.severity === "error");
    const hasWarning = groupFindings.some((f) => f.severity === "warning");
    const severity = hasError
      ? "error"
      : hasWarning
        ? "warning"
        : groupFindings.length > 0
          ? "info"
          : "pass";
    const earnedPoints = hasError ? 0 : hasWarning ? weight * 0.5 : weight;

    return {
      key,
      labelVi: GROUP_LABELS_VI[key],
      weight,
      status: "evaluated",
      severity,
      earnedPoints,
      findingCodes: Array.from(new Set(groupFindings.map((f) => f.code))),
    };
  });

  const hardErrors = findings.filter((f) => f.severity === "error");
  const computed = computeRealismScoreFromGroups(groups, hardErrors);

  const summaryVi =
    computed.status === "insufficient_data"
      ? "Chưa đủ dữ liệu"
      : computed.band === "good"
        ? `Tự nhiên tốt (${Math.round(computed.score!)}/100)`
        : computed.band === "review"
          ? `Cần xem lại (${computed.score!.toFixed(1)}/100)`
          : `Ưu tiên sửa (${computed.score!.toFixed(1)}/100)`;

  return {
    sceneNumber: scene.sceneNumber,
    status: computed.status,
    score: computed.score,
    band: computed.band,
    evaluatedWeight: computed.evaluatedWeight,
    applicableWeight: computed.applicableWeight,
    missingCriteriaCount: computed.missingCriteriaCount,
    findings,
    hardErrors,
    groups,
    compiledPromptPreview: compiledPrompt,
    summaryVi,
  };
}

export function evaluateBriefRealism(
  scenes: VideoBriefScene[],
  ctx: Omit<EvaluateSceneRealismContext, "adjacentScene"> & {
    perSceneImageReadiness?: Record<number, ImageMotionReadinessReport | null | undefined>;
  } = {}
): BriefRealismEvaluation {
  if (!Array.isArray(scenes) || scenes.length === 0) {
    return {
      status: "insufficient_data",
      score: null,
      band: "insufficient_data",
      hardErrorCount: 0,
      warningCount: 0,
      scenes: [],
      summaryVi: "Chưa đủ dữ liệu cảnh",
    };
  }

  const evals = scenes.map((sc, idx) =>
    evaluateSceneRealism(sc, {
      ...ctx,
      adjacentScene: idx > 0 ? scenes[idx - 1] : null,
      imageMotionReadiness:
        ctx.perSceneImageReadiness?.[sc.sceneNumber] ?? ctx.imageMotionReadiness,
    })
  );

  const scored = evals.filter((e) => e.status === "scored" && e.score !== null);
  const hardErrorCount = evals.reduce((sum, e) => sum + e.hardErrors.length, 0);
  const warningCount = evals.reduce(
    (sum, e) => sum + e.findings.filter((f) => f.severity === "warning").length,
    0
  );

  if (scored.length === 0) {
    return {
      status: "insufficient_data",
      score: null,
      band: "insufficient_data",
      hardErrorCount,
      warningCount,
      scenes: evals,
      summaryVi: "Chưa đủ dữ liệu",
    };
  }

  const avgScore =
    scored.reduce((sum, e) => sum + (e.score ?? 0), 0) / scored.length;
  const band = getBandFromScore(avgScore);
  const summaryVi =
    hardErrorCount > 0
      ? `${avgScore.toFixed(1)}/100 · ${hardErrorCount} lỗi cứng cần xử lý`
      : band === "good"
        ? `Tốt (${Math.round(avgScore)}/100)`
        : band === "review"
          ? `Cần xem (${avgScore.toFixed(1)}/100)`
          : `Ưu tiên sửa (${avgScore.toFixed(1)}/100)`;

  return {
    status: "scored",
    score: avgScore,
    band,
    hardErrorCount,
    warningCount,
    scenes: evals,
    summaryVi,
  };
}

export interface LocalRealismPatchResult {
  hasChanges: boolean;
  before: {
    veoVideoPrompt: string;
    expressionAndGaze: string;
    cameraMovement: string;
    motionPlan?: VideoBriefScene["motionPlan"];
  };
  after: {
    veoVideoPrompt: string;
    expressionAndGaze: string;
    cameraMovement: string;
    motionPlan?: VideoBriefScene["motionPlan"];
  };
  patch: Partial<VideoBriefScene>;
  changedFields: string[];
  fixedCodes: string[];
  summaryVi: string;
}

/**
 * Pure 0-token local deterministic patch builder for P1.3 "Xem bản sửa" preview diff.
 * Never calls AI or mutates input objects.
 */
export function buildLocalRealismPatch(
  scene: VideoBriefScene,
  ctx: EvaluateSceneRealismContext = {}
): LocalRealismPatchResult {
  const evalResult = evaluateSceneRealism(scene, ctx);
  const lookbookCfg = ctx.lookbookConfig ?? ctx.productAnalysis?.lookbookConfig ?? null;
  const effectiveDelivery: DeliveryMode =
    ctx.deliveryMode || (lookbookCfg?.isLookbook ? "visual_music_only" : "voiceover_broll");
  const clipSec = resolveEffectiveClipSec({
    scene,
    deliveryMode: effectiveDelivery,
    templateId: lookbookCfg?.templateId ?? null,
  });
  const env = resolveHumanRealismEnvironment({
    backgroundType: lookbookCfg?.backgroundType ?? null,
    outdoorCameraMode: lookbookCfg?.outdoorCameraMode ?? null,
    hasLockedBackground: Boolean(ctx.backgroundImageUrl || ctx.backgroundLabel || lookbookCfg?.isLookbook),
  });
  const isLipSync =
    effectiveDelivery === "veo_talking_head" &&
    scene.speakingMode === "veo_lip_sync";
  const isClosedLipMode = !isLipSync && effectiveDelivery !== "visual_music_only";

  const sanitizeOpts = {
    allowHandheld: env === "outdoor_dynamic",
    allowOutdoorWind: env === "outdoor_locked" || env === "outdoor_dynamic",
    closedLipOnly: isClosedLipMode,
  };

  const before = {
    veoVideoPrompt: scene.veoVideoPrompt || "",
    expressionAndGaze: scene.expressionAndGaze || "",
    cameraMovement: scene.cameraMovement || "",
    motionPlan: scene.motionPlan ?? null,
  };

  let nextVeo = sanitizeRealismCliches(before.veoVideoPrompt, sanitizeOpts);
  if (env === "outdoor_locked" || env === "outdoor_dynamic") {
    nextVeo = nextVeo.replace(/\bwalnut\s+(?:wood\s+)?floor\b/gi, "natural outdoor ground");
  }
  if (/\bslow[- ]?motion\b/i.test(stripNegatedAndQuotedSegments(nextVeo))) {
    nextVeo = nextVeo.replace(/\bslow[- ]?motion\b/gi, "real-time 1.0x");
  }

  let nextExpr = sanitizeRealismCliches(before.expressionAndGaze, sanitizeOpts);
  if (evalResult.findings.some((f) => f.code === "HR01") && nextExpr) {
    nextExpr = `${nextExpr.replace(/\.$/, "")}, then softens naturally`;
  }

  let nextCam = before.cameraMovement;
  if (
    scene.cameraAxisEnum === "static_tripod_locked" &&
    /handheld/i.test(nextCam)
  ) {
    nextCam = "Static locked tripod";
  }

  const nextPlan = scene.motionPlan
    ? normalizeMotionPlanV4(scene.motionPlan, clipSec, {
        templateId: lookbookCfg?.templateId ?? null,
        sceneRole: scene.sceneRole,
      })
    : scene.motionPlan;

  const patch: Partial<VideoBriefScene> = {};
  const changedFields: string[] = [];

  if (nextVeo !== before.veoVideoPrompt) {
    patch.veoVideoPrompt = nextVeo;
    changedFields.push("veoVideoPrompt");
  }
  if (nextExpr !== before.expressionAndGaze) {
    patch.expressionAndGaze = nextExpr;
    changedFields.push("expressionAndGaze");
  }
  if (nextCam !== before.cameraMovement) {
    patch.cameraMovement = nextCam;
    changedFields.push("cameraMovement");
  }
  if (
    nextPlan &&
    JSON.stringify(nextPlan) !== JSON.stringify(before.motionPlan)
  ) {
    patch.motionPlan = nextPlan;
    changedFields.push("motionPlan");
  }

  const fixedCodes = evalResult.findings
    .filter((f) => ["HR01", "HR02", "HR07", "HR08", "HR12", "LIGHT"].includes(f.code))
    .map((f) => f.code);

  return {
    hasChanges: changedFields.length > 0,
    before,
    after: {
      veoVideoPrompt: nextVeo,
      expressionAndGaze: nextExpr,
      cameraMovement: nextCam,
      motionPlan: nextPlan ?? null,
    },
    patch,
    changedFields,
    fixedCodes: Array.from(new Set(fixedCodes)),
    summaryVi:
      changedFields.length > 0
        ? `Sửa cục bộ ${changedFields.join(", ")} (0 token · giữ nguyên các cảnh khác)`
        : "Không có lỗi tự động sửa cục bộ ở cảnh này.",
  };
}
