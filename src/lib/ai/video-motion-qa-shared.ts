import { resolveHumanRealismEnvironment, sanitizeRealismCliches } from "@/lib/ai/skills/human-realism.skill";
import {
  buildLocalRealismPatch,
  evaluateSceneRealism,
  type EvaluateSceneRealismContext,
} from "@/lib/ai/skills/human-realism-critic.skill";
import type {
  ProductCategory,
  RealismFinding,
  SceneAsset,
  SceneMotionQaReport,
  SceneRole,
  VideoBriefScene,
} from "@/types/agent";

export const MOTION_QA_RUBRIC_VERSION = "motion-qa-v4.1";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Deterministic FNV-1a fingerprint over normalized clip URL so swapping/re-rendering
 * a clip immediately invalidates prior Motion QA reports.
 */
export function computeClipVersion(videoUrl?: string | null): string {
  const clean = (videoUrl || "").trim();
  if (!clean) return "";
  let h = 2166136261;
  for (let i = 0; i < clean.length; i++) {
    h ^= clean.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

export function isMotionQaStale(
  report: SceneMotionQaReport | null | undefined,
  currentVideoUrl?: string | null,
  currentPromptFingerprint?: string | null,
  currentImageQaFingerprint?: string | null
): {
  clipStale: boolean;
  promptDrifted: boolean;
  imageQaDrifted: boolean;
  suggestionsStale: boolean;
} {
  if (!report || !currentVideoUrl?.trim()) {
    return {
      clipStale: true,
      promptDrifted: false,
      imageQaDrifted: false,
      suggestionsStale: false,
    };
  }
  const clipStale =
    Boolean(report.stale) ||
    report.status === "stale" ||
    report.rubricVersion !== MOTION_QA_RUBRIC_VERSION ||
    report.clipVersion !== computeClipVersion(currentVideoUrl);
  const promptDrifted = Boolean(
    !clipStale &&
      report.promptFingerprint &&
      currentPromptFingerprint &&
      report.promptFingerprint !== currentPromptFingerprint
  );
  const imageQaDrifted = Boolean(
    !clipStale &&
      typeof currentImageQaFingerprint === "string" &&
      (report.imageQaFingerprint ?? "") !== currentImageQaFingerprint
  );
  const suggestionsStale = Boolean(
    !clipStale && (promptDrifted || imageQaDrifted || report.suggestionsStale)
  );
  return { clipStale, promptDrifted, imageQaDrifted, suggestionsStale };
}

/**
 * R05: Reuses valid clip observations from cache while separating prompt/image-QA-dependent
 * suggestions: if prompt or Step 03 Image QA changed while the clip stayed identical,
 * clip findings remain intact (0 Vision calls) and `suggestionsStale` is flagged clearly.
 */
export function refreshCachedMotionQaForContext(
  report: SceneMotionQaReport,
  params: {
    scene: VideoBriefScene;
    currentVideoUrl: string;
    currentPromptFingerprint: string;
    currentImageQaFingerprint: string;
    criticContext?: EvaluateSceneRealismContext;
  }
): {
  report: SceneMotionQaReport;
  promptDrifted: boolean;
  imageQaDrifted: boolean;
  suggestionsStale: boolean;
} {
  const { promptDrifted, imageQaDrifted, suggestionsStale } = isMotionQaStale(
    report,
    params.currentVideoUrl,
    params.currentPromptFingerprint,
    params.currentImageQaFingerprint
  );

  const nowIso = new Date().toISOString();

  if (!suggestionsStale) {
    return {
      report: {
        ...report,
        fromCache: true,
        suggestionsStale: false,
        respondedAt: nowIso,
        suggestionNoteVi: "Tái dùng kết quả quan sát clip từ cache (0 lượt Vision).",
      },
      promptDrifted: false,
      imageQaDrifted: false,
      suggestionsStale: false,
    };
  }

  let updatedFixPrompt = report.suggestedFixPrompt ?? null;
  let updatedCriticScore = report.suggestedFixCriticScore ?? null;
  if (updatedFixPrompt?.trim()) {
    const revalidated = validateSuggestedMotionFixPrompt(
      updatedFixPrompt,
      params.scene,
      params.criticContext ?? {}
    );
    updatedFixPrompt = revalidated.prompt;
    updatedCriticScore = revalidated.criticScore ?? updatedCriticScore;
  }

  const driftSource =
    promptDrifted && imageQaDrifted
      ? "prompt và QA ảnh"
      : imageQaDrifted
        ? "QA ảnh Bước 03"
        : "prompt cảnh";

  const suggestionNoteVi = updatedFixPrompt
    ? `Quan sát clip tái dùng từ cache (0 lượt Vision); đã kiểm duyệt lại gợi ý sửa theo ${driftSource} mới nhất (bấm Chấm lại nếu muốn Vision sinh gợi ý mới).`
    : `Quan sát clip tái dùng từ cache (0 lượt Vision); ${driftSource} đã thay đổi sau lần chấm trước.`;

  return {
    report: {
      ...report,
      fromCache: true,
      suggestionsStale: true,
      respondedAt: nowIso,
      suggestedFixPrompt: updatedFixPrompt,
      suggestedFixCriticScore: updatedCriticScore,
      suggestionNoteVi,
    },
    promptDrifted,
    imageQaDrifted,
    suggestionsStale: true,
  };
}

export interface MotionQaBatchSummary {
  completedScenes: number[];
  cachedScenes: number[];
  partialScenes: number[];
  unavailableScenes: number[];
  staleScenes: number[];
  ignoredOlderScenes: number[];
  toastMessageVi: string;
}

function getMotionQaFreshnessMs(report?: SceneMotionQaReport | null): number {
  if (!report) return 0;
  const respondedMs = report.respondedAt ? Date.parse(report.respondedAt) : NaN;
  const checkedMs = report.checkedAt ? Date.parse(report.checkedAt) : NaN;
  if (Number.isFinite(respondedMs) && Number.isFinite(checkedMs)) {
    return Math.max(respondedMs, checkedMs);
  }
  if (Number.isFinite(respondedMs)) return respondedMs;
  if (Number.isFinite(checkedMs)) return checkedMs;
  return 0;
}

/**
 * R05: Reconciles `/api/producer/motion-qa` per-scene `results` against the LATEST UI state.
 * - Merges ONLY scenes belonging to the current response (never clobbers unrelated scenes from concurrent requests)
 * - Protects newer reports from being overwritten by late/out-of-order older responses
 * - Guards against late responses arriving after the scene's clip was already replaced or deleted
 */
export function reconcileMotionQaBatchResponse(params: {
  prevOverrides: Record<number, SceneMotionQaReport>;
  requestedScenes: number[];
  currentSceneAssets?: SceneAsset[] | null;
  videoAsset?: { sceneAssets?: SceneAsset[] | null } | null;
  results?: Record<string | number, SceneMotionQaReport> | null;
  staleScenes?: number[] | null;
}): {
  nextOverrides: Record<number, SceneMotionQaReport>;
  updatedEntries: Record<number, SceneMotionQaReport>;
  summary: MotionQaBatchSummary;
} {
  const nextOverrides: Record<number, SceneMotionQaReport> = {
    ...params.prevOverrides,
  };
  const updatedEntries: Record<number, SceneMotionQaReport> = {};
  const staleSet = new Set<number>(params.staleScenes ?? []);
  const resultsMap = params.results ?? {};

  const sceneNums = Array.from(
    new Set<number>([
      ...params.requestedScenes,
      ...Object.keys(resultsMap)
        .map((k) => Number(k))
        .filter((n) => Number.isInteger(n) && n > 0),
      ...staleSet,
    ])
  ).sort((a, b) => a - b);

  const completedScenes: number[] = [];
  const cachedScenes: number[] = [];
  const partialScenes: number[] = [];
  const unavailableScenes: number[] = [];
  const staleScenes: number[] = [];
  const ignoredOlderScenes: number[] = [];

  for (const sceneNum of sceneNums) {
    const rawResult =
      resultsMap[sceneNum] ?? resultsMap[String(sceneNum)] ?? null;
    const currentSceneAsset =
      params.currentSceneAssets?.find((s) => s.sceneNumber === sceneNum) ??
      params.videoAsset?.sceneAssets?.find((s) => s.sceneNumber === sceneNum) ??
      null;
    const persisted =
      params.videoAsset?.sceneAssets?.find((s) => s.sceneNumber === sceneNum)
        ?.motionQa ?? null;
    const existing = params.prevOverrides[sceneNum] ?? currentSceneAsset?.motionQa ?? null;
    const currentClipUrl = currentSceneAsset?.videoUrl ?? null;
    const currentClipVer = computeClipVersion(currentClipUrl);

    // Guard 1: If clip was deleted while request was in flight, never resurrect an old report
    if (params.currentSceneAssets && !currentClipUrl) {
      staleScenes.push(sceneNum);
      continue;
    }

    const incomingIsStale =
      staleSet.has(sceneNum) ||
      Boolean(rawResult?.stale) ||
      rawResult?.status === "stale";

    const candidate = rawResult ?? persisted;

    // Guard 2: Late response whose clipVersion doesn't match the scene's CURRENT clip
    const incomingClipMismatch = Boolean(
      currentClipVer &&
        candidate?.clipVersion &&
        candidate.clipVersion !== currentClipVer
    );

    if (incomingIsStale || incomingClipMismatch) {
      // If UI ALREADY holds a valid fresh report for the NEW current clip, never clobber it with a late stale response!
      if (
        existing &&
        !existing.stale &&
        existing.status !== "stale" &&
        currentClipVer &&
        existing.clipVersion === currentClipVer
      ) {
        ignoredOlderScenes.push(sceneNum);
        continue;
      }

      staleScenes.push(sceneNum);
      const staleReport: SceneMotionQaReport = candidate
        ? {
            ...candidate,
            status: "stale",
            stale: true,
            staleReasonVi:
              candidate.staleReasonVi ||
              "Clip nguồn đã đổi trong lúc AI Vision phân tích — kết quả cũ đã bị bỏ qua.",
          }
        : {
            rubricVersion: MOTION_QA_RUBRIC_VERSION,
            clipVersion: "",
            status: "stale",
            stale: true,
            staleReasonVi:
              "Clip nguồn đã đổi trong lúc AI Vision phân tích — kết quả cũ đã bị bỏ qua.",
            measuredDurationSec: null,
            summaryVi: "Clip nguồn đã đổi trong lúc chấm — cần chấm lại clip mới.",
            attribution: "uncertain",
            attributionNoteVi: "",
            findings: [],
            checkedAt: new Date().toISOString(),
          };
      nextOverrides[sceneNum] = staleReport;
      updatedEntries[sceneNum] = staleReport;
      continue;
    }

    if (!candidate) continue;

    // Guard 3: Out-of-order freshness protection — never let an older response overwrite a newer report for the same clip
    const existingForSameClip = Boolean(
      existing &&
        !existing.stale &&
        existing.status !== "stale" &&
        (!currentClipVer || existing.clipVersion === currentClipVer)
    );
    if (existingForSameClip && existing) {
      const existingMs = getMotionQaFreshnessMs(existing);
      const incomingMs = getMotionQaFreshnessMs(candidate);
      if (existingMs > 0 && incomingMs > 0 && incomingMs < existingMs) {
        ignoredOlderScenes.push(sceneNum);
        continue;
      }
    }

    nextOverrides[sceneNum] = candidate;
    updatedEntries[sceneNum] = candidate;

    if (candidate.status === "unavailable") {
      unavailableScenes.push(sceneNum);
    } else if (candidate.status === "partial") {
      partialScenes.push(sceneNum);
    } else if (candidate.fromCache) {
      cachedScenes.push(sceneNum);
    } else {
      completedScenes.push(sceneNum);
    }
  }

  const fmt = (nums: number[]) => nums.map((n) => `SC-0${n}`).join(", ");
  const parts: string[] = [];
  if (completedScenes.length > 0) parts.push(`Hoàn tất ${fmt(completedScenes)}`);
  if (cachedScenes.length > 0)
    parts.push(`Dùng cache (0 Vision) ${fmt(cachedScenes)}`);
  if (partialScenes.length > 0)
    parts.push(`Đánh giá một phần ${fmt(partialScenes)}`);
  if (unavailableScenes.length > 0)
    parts.push(`Chưa chấm xong/hết ngân sách ${fmt(unavailableScenes)}`);
  if (staleScenes.length > 0)
    parts.push(`Clip đã đổi (stale) ${fmt(staleScenes)}`);
  if (ignoredOlderScenes.length > 0)
    parts.push(`Giữ bản mới hơn cho ${fmt(ignoredOlderScenes)}`);

  const toastMessageVi =
    parts.length > 0
      ? `QA chuyển động: ${parts.join(" · ")}.`
      : "Đã cập nhật trạng thái kiểm tra chuyển động.";

  return {
    nextOverrides,
    updatedEntries,
    summary: {
      completedScenes,
      cachedScenes,
      partialScenes,
      unavailableScenes,
      staleScenes,
      ignoredOlderScenes,
      toastMessageVi,
    },
  };
}

/**
 * R05: Safely merges ONLY the scenes returned in a Motion QA response into the latest
 * `videoAsset.sceneAssets` state without clobbering concurrent updates on other scenes
 * or overwriting newer clips / newer Motion QA reports.
 */
export function mergeSceneAssetsMotionQa(params: {
  latestSceneAssets: SceneAsset[];
  incomingSceneAssets?: SceneAsset[] | null;
  requestedScenes: number[];
}): SceneAsset[] {
  const incomingList = params.incomingSceneAssets ?? [];
  if (incomingList.length === 0) return params.latestSceneAssets;
  const scoped = new Set<number>(params.requestedScenes);

  return params.latestSceneAssets.map((existing) => {
    if (!scoped.has(existing.sceneNumber)) return existing;
    const incoming = incomingList.find(
      (item) => item.sceneNumber === existing.sceneNumber
    );
    if (!incoming?.motionQa) return existing;
    // Never attach motionQa onto a different/newer clip URL
    if (existing.videoUrl !== incoming.videoUrl) return existing;
    // Never overwrite a strictly newer persisted motionQa with an older late response
    if (
      existing.motionQa &&
      existing.motionQa.clipVersion === incoming.motionQa.clipVersion &&
      getMotionQaFreshnessMs(existing.motionQa) >
        getMotionQaFreshnessMs(incoming.motionQa)
    ) {
      return existing;
    }
    return {
      ...existing,
      motionQa: incoming.motionQa,
    };
  });
}

const VALID_SEVERITIES = new Set<RealismFinding["severity"]>([
  "error",
  "warning",
  "info",
]);
const VALID_CONFIDENCES = new Set<NonNullable<RealismFinding["confidence"]>>([
  "low",
  "medium",
  "high",
]);

function severityRank(s: RealismFinding["severity"]): number {
  return s === "error" ? 3 : s === "warning" ? 2 : 1;
}

function confidenceRank(c?: RealismFinding["confidence"]): number {
  return c === "high" ? 3 : c === "medium" ? 2 : 1;
}

/**
 * Normalizes Vision motion QA findings:
 * - Clamps [startSec, endSec] strictly into [0, durationSec]
 * - Drops inverted (endSec < startSec) or near-empty (<0.05s) intervals
 * - Merges overlapping findings with identical `code`
 */
export function normalizeMotionQaFindings(
  rawFindings: unknown,
  durationSec: number
): RealismFinding[] {
  if (!Array.isArray(rawFindings)) return [];
  const maxDur =
    Number.isFinite(durationSec) && durationSec > 0 ? round2(durationSec) : 8;

  const cleaned: RealismFinding[] = [];
  for (const item of rawFindings) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const code =
      typeof obj.code === "string" && obj.code.trim()
        ? obj.code.trim().toUpperCase()
        : "MQ_MOTION";
    const evidence =
      typeof obj.evidence === "string" ? obj.evidence.trim() : "";
    const suggestionVi =
      typeof obj.suggestionVi === "string" ? obj.suggestionVi.trim() : "";
    if (!evidence) continue;

    const rawSeverity =
      typeof obj.severity === "string" ? obj.severity.trim().toLowerCase() : "";
    const severity: RealismFinding["severity"] = VALID_SEVERITIES.has(
      rawSeverity as RealismFinding["severity"]
    )
      ? (rawSeverity as RealismFinding["severity"])
      : "warning";

    const rawConf =
      typeof obj.confidence === "string" ? obj.confidence.trim().toLowerCase() : "";
    const confidence: NonNullable<RealismFinding["confidence"]> =
      VALID_CONFIDENCES.has(rawConf as NonNullable<RealismFinding["confidence"]>)
        ? (rawConf as NonNullable<RealismFinding["confidence"]>)
        : "medium";

    const hasStart =
      typeof obj.startSec === "number" && Number.isFinite(obj.startSec);
    const hasEnd =
      typeof obj.endSec === "number" && Number.isFinite(obj.endSec);

    let startSec: number | undefined;
    let endSec: number | undefined;

    if (hasStart && hasEnd) {
      const rawS = Number(obj.startSec);
      const rawE = Number(obj.endSec);
      if (rawE < rawS) continue; // inverted interval -> drop
      startSec = round2(Math.max(0, Math.min(maxDur, rawS)));
      endSec = round2(Math.max(0, Math.min(maxDur, rawE)));
      if (endSec - startSec < 0.05) continue; // empty / out-of-range after clamp -> drop
    } else if (hasStart) {
      const s = round2(Math.max(0, Math.min(maxDur - 0.1, Number(obj.startSec))));
      startSec = s;
      endSec = round2(Math.min(maxDur, s + 0.5));
    }

    cleaned.push({
      code,
      severity,
      evidence,
      suggestionVi:
        suggestionVi || "Kiểm tra lại mô tả chuyển động và tư thế ảnh nguồn ở đoạn này.",
      source: "clip",
      ...(startSec !== undefined ? { startSec } : {}),
      ...(endSec !== undefined ? { endSec } : {}),
      confidence,
    });
  }

  // Merge overlapping findings sharing the same code
  cleaned.sort(
    (a, b) =>
      a.code.localeCompare(b.code) ||
      (a.startSec ?? 0) - (b.startSec ?? 0)
  );

  const merged: RealismFinding[] = [];
  for (const f of cleaned) {
    const prev = merged[merged.length - 1];
    if (
      prev &&
      prev.code === f.code &&
      prev.startSec !== undefined &&
      prev.endSec !== undefined &&
      f.startSec !== undefined &&
      f.endSec !== undefined &&
      f.startSec <= prev.endSec + 0.25
    ) {
      prev.endSec = round2(Math.max(prev.endSec, f.endSec));
      if (severityRank(f.severity) > severityRank(prev.severity)) {
        prev.severity = f.severity;
      }
      if (confidenceRank(f.confidence) > confidenceRank(prev.confidence)) {
        prev.confidence = f.confidence;
      }
      if (!prev.evidence.includes(f.evidence)) {
        prev.evidence = `${prev.evidence}; ${f.evidence}`;
      }
      continue;
    }
    merged.push({ ...f });
  }

  return merged;
}

/**
 * Validates & sanitizes a Vision-suggested fix prompt using P1's deterministic critic
 * so "Copy prompt sửa" never introduces HR01-HR12 conflicts.
 */
export function validateSuggestedMotionFixPrompt(
  rawFix: string | null | undefined,
  scene: VideoBriefScene,
  ctx: EvaluateSceneRealismContext = {}
): { prompt: string | null; criticScore: number | null } {
  const trimmed = (rawFix || "").trim();
  if (!trimmed) return { prompt: null, criticScore: null };

  const lookbookCfg = ctx.lookbookConfig ?? ctx.productAnalysis?.lookbookConfig ?? null;
  const effectiveDelivery =
    ctx.deliveryMode || (lookbookCfg?.isLookbook ? "visual_music_only" : "voiceover_broll");
  const isLipSync =
    effectiveDelivery === "veo_talking_head" &&
    scene.speakingMode === "veo_lip_sync";
  const env = resolveHumanRealismEnvironment({
    backgroundType: lookbookCfg?.backgroundType ?? null,
    outdoorCameraMode: lookbookCfg?.outdoorCameraMode ?? null,
    hasLockedBackground: Boolean(ctx.backgroundImageUrl || ctx.backgroundLabel || lookbookCfg?.isLookbook),
  });

  const sanitized = sanitizeRealismCliches(trimmed, {
    allowHandheld: env === "outdoor_dynamic",
    allowOutdoorWind: env === "outdoor_locked" || env === "outdoor_dynamic",
    closedLipOnly: !isLipSync && effectiveDelivery !== "visual_music_only",
  });

  const candidateScene: VideoBriefScene = {
    ...scene,
    veoVideoPrompt: sanitized,
  };
  const patchResult = buildLocalRealismPatch(candidateScene, {
    ...ctx,
    useRawScenePromptOnly: true,
  });
  const finalPrompt = patchResult.hasChanges
    ? patchResult.after.veoVideoPrompt
    : sanitized;

  const evalRes = evaluateSceneRealism(
    { ...candidateScene, veoVideoPrompt: finalPrompt },
    { ...ctx, useRawScenePromptOnly: true }
  );

  return {
    prompt: finalPrompt,
    criticScore: evalRes.score !== null ? round2(evalRes.score) : null,
  };
}

export interface AnonymousFeedbackExample {
  sceneRole: SceneRole | "review";
  category: ProductCategory;
  primaryAction: string;
  suspectedCue: string;
  visualSymptom: string;
  fixDirection: string;
  confidence: "low" | "medium" | "high";
}

/**
 * Builds an anonymized feedback record (0 personal URLs, 0 KOC names/DNA, 0 secrets)
 * for manual post-review curation. Never auto-mutates banks or repo files.
 */
export function buildAnonymousFeedbackExample(params: {
  scene: VideoBriefScene;
  category: ProductCategory;
  finding: RealismFinding;
  fixDirection?: string | null;
}): AnonymousFeedbackExample {
  const scrub = (s: string) =>
    s
      .replace(/https?:\/\/\S+/gi, "[url]")
      .replace(/\b(?:Xu|Tà\s*Xùa)\b/gi, "[subject]")
      .trim();

  return {
    sceneRole: params.scene.sceneRole ?? "review",
    category: params.category,
    primaryAction: scrub(
      params.scene.motionPlan?.primaryAction || params.scene.actionDescription || ""
    ).slice(0, 140),
    suspectedCue: scrub(params.scene.veoVideoPrompt || "").slice(0, 180),
    visualSymptom: `[${params.finding.code}] ${scrub(params.finding.evidence)}`,
    fixDirection: scrub(
      params.fixDirection || params.finding.suggestionVi
    ).slice(0, 180),
    confidence: params.finding.confidence ?? "medium",
  };
}
