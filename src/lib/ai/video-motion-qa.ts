import {
  AI_MODELS,
  buildGenAiThinkingConfig,
  getRecommendedMaxOutputTokens,
  runWithKeyAndModelFallback,
} from "./clients";
import {
  computeSceneFingerprint,
  type EvaluateSceneRealismContext,
} from "./skills/human-realism-critic.skill";
import {
  MOTION_QA_RUBRIC_VERSION,
  computeClipVersion,
  normalizeMotionQaFindings,
  validateSuggestedMotionFixPrompt,
} from "./video-motion-qa-shared";
import type {
  DeliveryMode,
  ImageMotionReadinessReport,
  LookbookCampaignConfig,
  MotionQaAttribution,
  ProductCategory,
  SceneMotionQaReport,
  VideoBriefScene,
} from "@/types/agent";

export * from "./video-motion-qa-shared";

export const MOTION_QA_MAX_VIDEO_BYTES = 15 * 1024 * 1024;
export const MOTION_QA_TOTAL_BUDGET_MS = 28_000;
const MIN_VISION_REMAINING_MS = 1_500;

export interface FetchSourceClipResult {
  base64: string;
  mimeType: string;
  byteLength: number;
}

export interface FetchSourceClipError {
  errorVi: string;
  exceededBytes?: boolean;
  timedOut?: boolean;
}

/**
 * R05: Fetches a source clip strictly inside the shared `deadlineAt` budget
 * and enforces `maxBytes` while streaming chunks (even when `Content-Length` is missing).
 */
export async function fetchSourceClipForMotionQa(
  url: string,
  opts?: {
    deadlineAt?: number;
    maxBytes?: number;
    fetchImpl?: typeof fetch;
  }
): Promise<FetchSourceClipResult | FetchSourceClipError> {
  const maxBytes = opts?.maxBytes ?? MOTION_QA_MAX_VIDEO_BYTES;
  const deadlineAt = opts?.deadlineAt ?? Date.now() + MOTION_QA_TOTAL_BUDGET_MS;
  const fetchFn = opts?.fetchImpl ?? fetch;

  const remainingBeforeFetch = deadlineAt - Date.now();
  if (remainingBeforeFetch <= 250) {
    return {
      errorVi: "Hết ngân sách thời gian (28s) trước khi tải clip nguồn.",
      timedOut: true,
    };
  }

  const controller = new AbortController();
  const timeoutHandle = setTimeout(() => {
    controller.abort();
  }, remainingBeforeFetch);

  try {
    const res = await fetchFn(url, { signal: controller.signal });
    if (!res.ok) {
      return { errorVi: `Không tải được clip nguồn (HTTP ${res.status}).` };
    }

    const ct = (res.headers.get("content-type") || "").toLowerCase();
    const isVideoMime =
      ct.startsWith("video/") ||
      ct === "application/octet-stream" ||
      /\.(mp4|mov|webm)(?:\?|$)/i.test(url);
    if (!isVideoMime) {
      controller.abort();
      return { errorVi: "Định dạng file không phải video hợp lệ để kiểm tra." };
    }

    const contentLen = Number(res.headers.get("content-length") || 0);
    if (Number.isFinite(contentLen) && contentLen > maxBytes) {
      controller.abort();
      return {
        errorVi: `Clip lớn hơn ${Math.round(maxBytes / (1024 * 1024))}MB — vượt giới hạn đọc nhanh trên Vercel Hobby.`,
        exceededBytes: true,
      };
    }

    const mimeType = ct.startsWith("video/") ? ct.split(";")[0] : "video/mp4";

    if (res.body && typeof res.body.getReader === "function") {
      const reader = res.body.getReader();
      const chunks: Uint8Array[] = [];
      let totalBytes = 0;

      try {
        while (true) {
          if (Date.now() >= deadlineAt) {
            await reader.cancel().catch(() => {});
            controller.abort();
            return {
              errorVi: "Tải clip nguồn vượt quá ngân sách thời gian chung (28s).",
              timedOut: true,
            };
          }
          const { done, value } = await reader.read();
          if (done) break;
          if (!value || value.byteLength === 0) continue;

          totalBytes += value.byteLength;
          if (totalBytes > maxBytes) {
            await reader.cancel().catch(() => {});
            controller.abort();
            return {
              errorVi: `Clip vượt giới hạn ${Math.round(maxBytes / (1024 * 1024))}MB khi đọc stream (đã ngắt sớm để bảo vệ bộ nhớ).`,
              exceededBytes: true,
            };
          }
          chunks.push(value);
        }
      } finally {
        reader.releaseLock();
      }

      if (totalBytes === 0) {
        return { errorVi: "Clip nguồn rỗng (0 byte)." };
      }
      const merged = Buffer.concat(chunks.map((c) => Buffer.from(c)), totalBytes);
      return {
        base64: merged.toString("base64"),
        mimeType,
        byteLength: totalBytes,
      };
    }

    // Fallback when Response.body stream is unavailable
    const arr = await res.arrayBuffer();
    if (arr.byteLength === 0) {
      return { errorVi: "Clip nguồn rỗng (0 byte)." };
    }
    if (arr.byteLength > maxBytes) {
      return {
        errorVi: `Clip lớn hơn ${Math.round(maxBytes / (1024 * 1024))}MB — vượt giới hạn đọc nhanh trên Vercel Hobby.`,
        exceededBytes: true,
      };
    }
    return {
      base64: Buffer.from(arr).toString("base64"),
      mimeType,
      byteLength: arr.byteLength,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const isAbort = controller.signal.aborted || /abort|timeout/i.test(msg);
    return {
      errorVi: isAbort
        ? "Tải clip nguồn vượt quá ngân sách thời gian chung (28s)."
        : "Không thể truy cập clip nguồn.",
      timedOut: isAbort,
    };
  } finally {
    clearTimeout(timeoutHandle);
  }
}

function parseJsonSafe(rawText: string): Record<string, unknown> | null {
  const cleaned = rawText
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```$/i, "")
    .trim();
  if (!cleaned) return null;
  try {
    const parsed = JSON.parse(cleaned);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export interface InspectSourceClipParams {
  videoUrl: string;
  scene: VideoBriefScene;
  measuredDurationSec?: number | null;
  deliveryMode: DeliveryMode;
  category: ProductCategory;
  lookbookConfig?: LookbookCampaignConfig | null;
  imageMotionReadiness?: ImageMotionReadinessReport | null;
  imageQaFingerprint?: string | null;
  criticContext?: EvaluateSceneRealismContext;
  /** R05: Shared absolute deadline epoch ms covering fetch + prepare + Vision */
  deadlineAt?: number;
  /** Optional overrides for deterministic testing */
  maxBytes?: number;
  fetchImpl?: typeof fetch;
  /** Optional Vision runner override for deterministic unit tests */
  visionRunner?: (args: {
    promptText: string;
    mimeType: string;
    base64: string;
    signal: AbortSignal;
    remainingMs: number;
  }) => Promise<string>;
}

/**
 * Agent 04e — On-Demand Source Clip Video Motion QA (P2.1 + R05).
 * Enforces ONE shared deadline (`<= 28s`) across download, streaming preparation,
 * and Gemini Vision inspection; marks estimated timestamps when duration is unmeasured.
 * Never invents Quick-mode fake Vision results; returns status "unavailable" on failure.
 */
export async function inspectSourceClipMotion(
  params: InspectSourceClipParams
): Promise<SceneMotionQaReport> {
  const {
    videoUrl,
    scene,
    measuredDurationSec,
    deliveryMode,
    category,
    lookbookConfig,
    imageMotionReadiness,
    imageQaFingerprint,
    criticContext,
  } = params;

  const deadlineAt = params.deadlineAt ?? Date.now() + MOTION_QA_TOTAL_BUDGET_MS;
  const clipVersion = computeClipVersion(videoUrl);
  const promptFingerprint = computeSceneFingerprint(scene);
  const normalizedImageQaFp = imageQaFingerprint ?? "";

  const hasMeasuredDuration =
    typeof measuredDurationSec === "number" &&
    Number.isFinite(measuredDurationSec) &&
    measuredDurationSec > 0;
  const measuredSecRounded = hasMeasuredDuration
    ? Math.round(measuredDurationSec! * 100) / 100
    : null;
  const plannedFallbackSec =
    scene.recommendedClipSec || scene.durationSec || 6;
  const effectiveDurationSec = measuredSecRounded ?? plannedFallbackSec;
  const timestampEstimated = !hasMeasuredDuration;

  const makeUnavailable = (errorVi: string): SceneMotionQaReport => ({
    rubricVersion: MOTION_QA_RUBRIC_VERSION,
    clipVersion,
    promptFingerprint,
    imageQaFingerprint: normalizedImageQaFp,
    status: "unavailable",
    measuredDurationSec: measuredSecRounded,
    estimatedDurationSec: timestampEstimated ? plannedFallbackSec : null,
    timestampEstimated,
    summaryVi: errorVi,
    attribution: "uncertain",
    attributionNoteVi: "Cần đối chiếu clip nguồn hoặc thử lại khi ổn định.",
    findings: [],
    suggestedFixPrompt: null,
    suggestedFixCriticScore: null,
    suggestionsStale: false,
    recommendedWindow: null,
    checkedAt: new Date().toISOString(),
    errorMessage: errorVi,
  });

  if (deadlineAt - Date.now() < MIN_VISION_REMAINING_MS) {
    return makeUnavailable(
      "Hết ngân sách thời gian (28s) cho lượt kiểm tra chuyển động — hãy thử lại riêng cảnh này."
    );
  }

  const media = await fetchSourceClipForMotionQa(videoUrl, {
    deadlineAt,
    maxBytes: params.maxBytes,
    fetchImpl: params.fetchImpl,
  });
  if ("errorVi" in media) {
    return makeUnavailable(media.errorVi);
  }

  const remainingForVision = deadlineAt - Date.now();
  if (remainingForVision < MIN_VISION_REMAINING_MS) {
    return makeUnavailable(
      "Tải clip nguồn xong thì hết ngân sách thời gian chung (28s) cho AI Vision — hãy bấm Thử lại."
    );
  }

  const isLipSync =
    deliveryMode === "veo_talking_head" &&
    scene.speakingMode === "veo_lip_sync";

  const promptText = `You are Agent 04e — Video Motion QA Inspector for a vertical 9:16 fashion video clip.
Inspect ONLY what is actually visible in this source clip (${timestampEstimated ? `estimated ~${effectiveDurationSec}s` : `${effectiveDurationSec}s measured`}, category="${category}", framing="${scene.shotType}", deliveryMode="${deliveryMode}", speakingMode="${scene.speakingMode || "silent_broll"}").

Planned Scene Context:
- Action Intent: ${scene.motionPlan?.intent || scene.actionDescription}
- Planned Starting Pose: ${scene.motionPlan?.startingPose || scene.shotType}
${imageMotionReadiness ? `- Source Image QA Pose Observation: ${imageMotionReadiness.observedPose}${imageMotionReadiness.observedFeet ? ` | Feet: ${imageMotionReadiness.observedFeet}` : ""}` : ""}
- Camera Movement: ${scene.cameraMovement}

Inspection Rules:
1. Check ONLY visible motion & continuity defects:
   - MQ_EXPRESSION: Frozen identical grin, forced unnatural mouth shape, or dead stare without natural shift.
   - MQ_DENSITY: Rapid disconnected pose jumping or jittery limb switching without settle.
   - MQ_PHYSICS: Foot sliding against floor/ground (account for camera movement!), missing weight transfer before stepping/lifting, or stiff torso.
   - MQ_HANDS: Hand clipping through garment/bag, hovering prop, or anatomically stiff/warped fingers.
   - MQ_INERTIA: Hair, skirt, or bag strap completely stiff during body motion, or contradicting wind direction.
   - MQ_IDENTITY: Face drift/warping across frames.
   - MQ_GARMENT: Garment morphing, hemline lengthening/shortening, or disappearing straps/buttons.
   - MQ_BG_FLICKER: Background warping, wall/floor texture shimmer, or lighting flicker.
   ${isLipSync ? `- MQ_LIPSYNC: Desynced Vietnamese lip movement or audio/mouth cut off mid-sentence.` : ""}
2. Distinguish genuine persistent defects from brief occlusion, normal motion blur, or intentional cuts.
3. NEVER estimate or output an "AI probability" percentage.
4. If frames are too blurry, dark, or occluded to judge clearly, set status="partial" or "unavailable" and report ONLY clear findings.
5. For every finding, report clip-local timestamps [startSec, endSec] strictly within [0, ${effectiveDurationSec}], concrete evidence, Vietnamese suggestionVi, and confidence ("low"|"medium"|"high").
6. Root-cause attribution ("source_image" if wrong from frame 0.0s, "motion_model" if frame 0.0s is clean and defect begins later, "lip_sync" if speech issue, or "uncertain").
7. If defects exist, provide a concise English "suggestedFixPrompt" rewriting the scene motion cleanly (no slow-motion triggers, no anatomical muscle scripting, preserve mode mouth lock). If clean, leave suggestedFixPrompt="".
8. Also optionally provide "recommendedWindow": {"startSec": number, "endSec": number} for the cleanest continuous segment.

Reply ONLY with valid JSON (no markdown fences):
{
  "status": "complete" | "partial" | "unavailable",
  "summaryVi": "Tóm tắt ngắn gọn tiếng Việt",
  "attribution": "source_image" | "motion_model" | "lip_sync" | "uncertain",
  "attributionNoteVi": "Giải thích ngắn gọn nguồn gốc lỗi bằng tiếng Việt",
  "findings": [
    {
      "code": "MQ_PHYSICS",
      "severity": "warning",
      "startSec": 1.2,
      "endSec": 2.4,
      "confidence": "medium",
      "evidence": "Mô tả bằng chứng cụ thể quan sát được",
      "suggestionVi": "Gợi ý sửa cụ thể"
    }
  ],
  "suggestedFixPrompt": "",
  "recommendedWindow": { "startSec": 0.2, "endSec": 3.6 }
}`;

  const budgetController = new AbortController();
  let timer: ReturnType<typeof setTimeout> | null = null;

  try {
    const visionPromise: Promise<string> = params.visionRunner
      ? params.visionRunner({
          promptText,
          mimeType: media.mimeType,
          base64: media.base64,
          signal: budgetController.signal,
          remainingMs: remainingForVision,
        })
      : runWithKeyAndModelFallback<string>(
          "editor",
          "gemini-3-flash-preview",
          async (client, modelId, signal) => {
            const combinedSignal = AbortSignal.any([
              signal,
              budgetController.signal,
            ]);
            const thinkingConfig = buildGenAiThinkingConfig(modelId, "vision_fast");
            const response = await client.models.generateContent({
              model: modelId,
              contents: [
                {
                  role: "user",
                  parts: [
                    { text: promptText },
                    {
                      inlineData: {
                        mimeType: media.mimeType,
                        data: media.base64,
                      },
                    },
                  ],
                },
              ],
              config: {
                temperature: 0.2,
                responseMimeType: "application/json",
                maxOutputTokens: getRecommendedMaxOutputTokens("deep"),
                ...(thinkingConfig ? { thinkingConfig } : {}),
                abortSignal: combinedSignal,
              },
            });
            return response.text || "";
          },
          {
            label: "Agent04e-MotionQA",
            agentId: "motion_qa",
            tier: "deep",
            // Prioritize fast multimodal Gemini 3 Flash first and allow gemini-3.5-flash-lite
            // as last-resort safety net inside the 28s video-QA budget during Google 503 spikes.
            strictQuality: false,
            fallbacks: ["gemini-3.8-flash", "gemini-3.5-flash-lite"],
            perModelTimeoutMs: Math.min(11_000, remainingForVision),
          }
        );

    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        budgetController.abort();
        reject(
          new Error("Quá ngân sách thời gian chung (28s) kiểm tra chuyển động clip nguồn.")
        );
      }, remainingForVision);
    });

    const rawText = await Promise.race([visionPromise, timeoutPromise]);
    const parsed = parseJsonSafe(rawText);
    if (!parsed) {
      return makeUnavailable(
        "AI Vision trả về kết quả không hợp lệ. Vui lòng thử lại."
      );
    }

    const rawStatus =
      typeof parsed.status === "string" ? parsed.status.trim().toLowerCase() : "";
    const status: SceneMotionQaReport["status"] =
      rawStatus === "partial" || rawStatus === "unavailable"
        ? rawStatus
        : "complete";

    const rawAttr =
      typeof parsed.attribution === "string"
        ? parsed.attribution.trim().toLowerCase()
        : "";
    const attribution: MotionQaAttribution =
      rawAttr === "source_image" ||
      rawAttr === "motion_model" ||
      rawAttr === "lip_sync"
        ? rawAttr
        : "uncertain";

    const findings = normalizeMotionQaFindings(
      parsed.findings,
      effectiveDurationSec
    );

    const validatedFix = validateSuggestedMotionFixPrompt(
      typeof parsed.suggestedFixPrompt === "string"
        ? parsed.suggestedFixPrompt
        : null,
      scene,
      {
        ...(criticContext ?? {}),
        deliveryMode,
        productCategory: category,
        lookbookConfig,
      }
    );

    let recommendedWindow: { startSec: number; endSec: number } | null = null;
    if (
      parsed.recommendedWindow &&
      typeof parsed.recommendedWindow === "object"
    ) {
      const rw = parsed.recommendedWindow as {
        startSec?: unknown;
        endSec?: unknown;
      };
      const rs = Number(rw.startSec);
      const re = Number(rw.endSec);
      if (
        Number.isFinite(rs) &&
        Number.isFinite(re) &&
        re > rs &&
        rs >= 0 &&
        re <= effectiveDurationSec + 0.1
      ) {
        recommendedWindow = {
          startSec: Math.round(Math.max(0, rs) * 100) / 100,
          endSec: Math.round(Math.min(effectiveDurationSec, re) * 100) / 100,
        };
      }
    }

    return {
      rubricVersion: MOTION_QA_RUBRIC_VERSION,
      clipVersion,
      promptFingerprint,
      imageQaFingerprint: normalizedImageQaFp,
      status,
      measuredDurationSec: measuredSecRounded,
      estimatedDurationSec: timestampEstimated ? plannedFallbackSec : null,
      timestampEstimated,
      summaryVi:
        typeof parsed.summaryVi === "string" && parsed.summaryVi.trim()
          ? parsed.summaryVi.trim()
          : findings.length === 0
            ? "Chuyển động clip nguồn ổn định, chưa thấy lỗi rõ rệt."
            : `Phát hiện ${findings.length} điểm cần lưu ý trên clip nguồn.`,
      attribution,
      attributionNoteVi:
        typeof parsed.attributionNoteVi === "string" &&
        parsed.attributionNoteVi.trim()
          ? parsed.attributionNoteVi.trim()
          : attribution === "source_image"
            ? "Sai lệch xuất hiện ngay từ khung hình đầu — kiểm tra lại ảnh Bước 03."
            : attribution === "motion_model"
              ? "Khung hình đầu ổn, lỗi phát sinh trong quá trình sinh chuyển động."
              : attribution === "lip_sync"
                ? "Lỗi khớp khẩu hình hoặc điểm cắt câu thoại."
                : "Cần đối chiếu clip nguồn.",
      findings,
      suggestedFixPrompt: validatedFix.prompt,
      suggestedFixCriticScore: validatedFix.criticScore,
      suggestionsStale: false,
      recommendedWindow,
      checkedAt: new Date().toISOString(),
      errorMessage: null,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return makeUnavailable(
      /quá|timeout|abort/i.test(msg)
        ? "Kiểm tra chuyển động vượt ngân sách chung (28s) — bấm Thử lại sau."
        : `Không thể phân tích clip: ${msg.slice(0, 120)}`
    );
  } finally {
    if (timer) clearTimeout(timer);
  }
}
