"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCopy,
  Eye,
  Loader2,
  ShieldAlert,
  Sparkles,
  Wrench,
  X,
} from "lucide-react";
import { cn, copyToClipboard } from "@/lib/utils";
import {
  buildLocalRealismPatch,
  computeSceneFingerprint,
  evaluateBriefRealism,
  type EvaluateSceneRealismContext,
  type LocalRealismPatchResult,
} from "@/lib/ai/skills/human-realism-critic.skill";
import type {
  ImageMotionReadinessReport,
  ImageReadinessStatus,
  SceneAsset,
  VideoBriefScene,
} from "@/types/agent";

interface HumanRealismStep2PanelProps {
  scenes: VideoBriefScene[];
  context: Omit<EvaluateSceneRealismContext, "adjacentScene">;
  sceneAssets?: SceneAsset[];
  imagesApproved?: boolean | null;
  onApplyScenePatch?: (
    sceneNumber: number,
    patch: Partial<VideoBriefScene>,
    expectedFingerprint: string
  ) => Promise<void>;
  onShowToast?: (msg: string) => void;
}

export function HumanRealismStep2Panel({
  scenes,
  context,
  sceneAssets = [],
  imagesApproved,
  onApplyScenePatch,
  onShowToast,
}: HumanRealismStep2PanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [previewPromptScene, setPreviewPromptScene] = useState<number | null>(
    null
  );
  const [diffState, setDiffState] = useState<{
    sceneNumber: number;
    expectedFingerprint: string;
    diff: LocalRealismPatchResult;
    conflictMessage?: string | null;
    conflictLocked?: boolean;
  } | null>(null);
  const [applyingScene, setApplyingScene] = useState<number | null>(null);

  const perSceneImageReadiness = useMemo(() => {
    const map: Record<number, ImageMotionReadinessReport | null> = {};
    for (const sa of sceneAssets) {
      if (sa.qaReport?.motionReadiness) {
        map[sa.sceneNumber] = sa.qaReport.motionReadiness;
      }
    }
    return map;
  }, [sceneAssets]);

  const evaluation = useMemo(
    () =>
      evaluateBriefRealism(scenes, {
        ...context,
        perSceneImageReadiness,
      }),
    [scenes, context, perSceneImageReadiness]
  );

  const bandStyle =
    evaluation.status === "insufficient_data"
      ? "border-stone-200 bg-stone-50 text-stone-700"
      : evaluation.hardErrorCount > 0 || evaluation.band === "fix"
        ? "border-rose-200 bg-rose-50/70 text-rose-950"
        : evaluation.band === "review"
          ? "border-amber-200 bg-amber-50/70 text-amber-950"
          : "border-emerald-200 bg-emerald-50/70 text-emerald-950";

  const badgeStyle =
    evaluation.status === "insufficient_data"
      ? "bg-stone-500 text-white"
      : evaluation.hardErrorCount > 0 || evaluation.band === "fix"
        ? "bg-rose-600 text-white"
        : evaluation.band === "review"
          ? "bg-amber-600 text-white"
          : "bg-emerald-600 text-white";

  return (
    <div className={cn("space-y-2 rounded-xl border p-3.5 text-xs", bandStyle)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Sparkles className="h-4 w-4 shrink-0" />
          <span className="font-bold">
            Độ tự nhiên của prompt (Human Realism V4 · 0 token):{" "}
            {evaluation.score !== null
              ? `${evaluation.score.toFixed(1)}/100`
              : "Chưa đủ dữ liệu"}
          </span>
          <span
            className={cn(
              "rounded-full px-2 py-0.5 text-[10px] font-bold",
              badgeStyle
            )}
          >
            {evaluation.summaryVi}
          </span>
          {evaluation.hardErrorCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-700 px-2 py-0.5 text-[10px] font-bold text-white">
              <ShieldAlert className="h-3 w-3" />
              {evaluation.hardErrorCount} lỗi cứng
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex items-center gap-1 rounded-lg border border-current/20 bg-white/80 px-2.5 py-1 text-[11px] font-semibold hover:bg-white"
        >
          <span>
            {expanded
              ? "Thu gọn chi tiết"
              : `Xem chi tiết (${evaluation.scenes.length} cảnh)`}
          </span>
          {expanded ? (
            <ChevronUp className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" />
          )}
        </button>
      </div>

      {expanded && (
        <div className="space-y-2.5 pt-1">
          {evaluation.scenes.map((scEval, idx) => {
            const scene = scenes[idx];
            if (!scene) return null;
            const sa = sceneAssets.find(
              (item) => item.sceneNumber === scene.sceneNumber
            );
            const hasClipOrApproved = Boolean(
              imagesApproved || sa?.videoUrl || sa?.veoOperationName
            );
            const localDiff = buildLocalRealismPatch(scene, {
              ...context,
              adjacentScene: idx > 0 ? scenes[idx - 1] : null,
              imageMotionReadiness: perSceneImageReadiness[scene.sceneNumber],
            });
            const isPromptOpen = previewPromptScene === scene.sceneNumber;
            const isDiffOpen = diffState?.sceneNumber === scene.sceneNumber;

            return (
              <div
                key={scene.sceneNumber}
                className="space-y-2 rounded-lg border border-stone-200/80 bg-white/90 p-3 text-zinc-800"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded bg-zinc-900 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      SC-0{scene.sceneNumber}
                    </span>
                    <span className="font-semibold text-zinc-900">
                      {scene.title}
                    </span>
                    <span className="text-[11px] font-medium text-zinc-600">
                      ·{" "}
                      {scEval.score !== null
                        ? `${scEval.score.toFixed(1)}/100`
                        : "Chưa đủ dữ liệu"}
                    </span>
                    {scene.promptSource === "user_edited" && scene.motionPlan && (
                      <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-800">
                        Đã sửa tay · cần đối chiếu kế hoạch
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewPromptScene(
                          isPromptOpen ? null : scene.sceneNumber
                        )
                      }
                      className="inline-flex items-center gap-1 rounded border border-stone-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-zinc-700 hover:bg-stone-50"
                    >
                      <Eye className="h-3 w-3" />
                      <span>
                        {isPromptOpen ? "Ẩn prompt cuối" : "Xem prompt cuối"}
                      </span>
                    </button>

                    {localDiff.hasChanges && (
                      <button
                        type="button"
                        onClick={() =>
                          setDiffState(
                            isDiffOpen
                              ? null
                              : {
                                  sceneNumber: scene.sceneNumber,
                                  expectedFingerprint:
                                    computeSceneFingerprint(scene),
                                  diff: localDiff,
                                }
                          )
                        }
                        className="inline-flex items-center gap-1 rounded border border-violet-300 bg-violet-50 px-2 py-0.5 text-[10px] font-semibold text-violet-800 hover:bg-violet-100"
                      >
                        <Wrench className="h-3 w-3" />
                        <span>Xem bản sửa</span>
                      </button>
                    )}
                  </div>
                </div>

                {scEval.findings.length === 0 ? (
                  <p className="flex items-center gap-1 text-[11px] text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Không phát hiện xung đột diễn xuất hay vật lý.</span>
                  </p>
                ) : (
                  <ul className="space-y-1">
                    {scEval.findings.map((f, fIdx) => (
                      <li
                        key={`${f.code}-${fIdx}`}
                        className={cn(
                          "rounded-md border px-2 py-1 text-[11px]",
                          f.severity === "error"
                            ? "border-rose-200 bg-rose-50 text-rose-900"
                            : f.severity === "warning"
                              ? "border-amber-200 bg-amber-50 text-amber-900"
                              : "border-sky-200 bg-sky-50 text-sky-900"
                        )}
                      >
                        <div className="font-semibold">
                          [{f.code}] {f.evidence}
                        </div>
                        <div className="text-[10px] opacity-90">
                          Gợi ý: {f.suggestionVi}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}

                {isPromptOpen && (
                  <div className="space-y-1 rounded-md border border-stone-200 bg-stone-50 p-2">
                    <div className="flex items-center justify-between text-[10px] font-semibold text-stone-600">
                      <span>Prompt cuối biên dịch (0 token · live)</span>
                      <button
                        type="button"
                        onClick={async () => {
                          await copyToClipboard(scEval.compiledPromptPreview);
                          onShowToast?.(
                            `Đã copy prompt cuối SC-0${scene.sceneNumber}`
                          );
                        }}
                        className="inline-flex items-center gap-1 text-violet-700 hover:underline"
                      >
                        <ClipboardCopy className="h-3 w-3" />
                        <span>Copy</span>
                      </button>
                    </div>
                    <pre className="max-h-48 overflow-auto whitespace-pre-wrap font-mono text-[10px] leading-relaxed text-zinc-700">
                      {scEval.compiledPromptPreview || "(Chưa có prompt)"}
                    </pre>
                  </div>
                )}

                {isDiffOpen && diffState && (
                  <div className="space-y-2 rounded-lg border border-violet-200 bg-violet-50/70 p-2.5 text-[11px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-violet-950">
                        Bản xem trước sửa cục bộ SC-0{scene.sceneNumber} (
                        {diffState.diff.summaryVi})
                      </span>
                      <button
                        type="button"
                        onClick={() => setDiffState(null)}
                        className="text-zinc-500 hover:text-zinc-800"
                        aria-label="Đóng bản sửa"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    {diffState.diff.before.veoVideoPrompt !==
                      diffState.diff.after.veoVideoPrompt && (
                      <div className="grid gap-2 md:grid-cols-2">
                        <div className="rounded border border-rose-200 bg-white p-2">
                          <div className="mb-1 text-[10px] font-bold text-rose-700">
                            Trước
                          </div>
                          <pre className="max-h-32 overflow-auto whitespace-pre-wrap font-mono text-[10px] text-zinc-600">
                            {diffState.diff.before.veoVideoPrompt}
                          </pre>
                        </div>
                        <div className="rounded border border-emerald-200 bg-white p-2">
                          <div className="mb-1 text-[10px] font-bold text-emerald-700">
                            Sau
                          </div>
                          <pre className="max-h-32 overflow-auto whitespace-pre-wrap font-mono text-[10px] text-zinc-800">
                            {diffState.diff.after.veoVideoPrompt}
                          </pre>
                        </div>
                      </div>
                    )}
                    {diffState.conflictMessage && (
                      <div className="rounded border border-amber-300 bg-amber-50 px-2.5 py-2 text-[11px] text-amber-950">
                        <div className="font-bold">
                          {diffState.conflictLocked
                            ? "Brief/cảnh đã khóa media sau khi mở bản xem trước"
                            : "Phát hiện xung đột phiên bản (HTTP 409)"}
                        </div>
                        <p className="mt-0.5 leading-snug">
                          {diffState.conflictMessage} Bản nháp sửa này vẫn được giữ nguyên để bạn đối chiếu hoặc Copy dùng ngoài.
                        </p>
                      </div>
                    )}
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setDiffState(null)}
                        className="rounded border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-stone-50"
                      >
                        Hủy
                      </button>
                      {hasClipOrApproved ||
                      diffState.conflictLocked ||
                      !onApplyScenePatch ? (
                        <button
                          type="button"
                          onClick={async () => {
                            await copyToClipboard(
                              diffState.diff.after.veoVideoPrompt
                            );
                            onShowToast?.(
                              "Brief đã khóa media/clip — đã copy prompt sửa để bạn dùng ngoài, không ghi đè DB."
                            );
                          }}
                          className="inline-flex items-center gap-1 rounded bg-violet-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-violet-700"
                        >
                          <ClipboardCopy className="h-3 w-3" />
                          <span>Copy prompt sửa (Brief đang khóa)</span>
                        </button>
                      ) : (
                        <>
                          {diffState.conflictMessage && (
                            <button
                              type="button"
                              onClick={async () => {
                                await copyToClipboard(
                                  diffState.diff.after.veoVideoPrompt
                                );
                                onShowToast?.(
                                  "Đã copy bản nháp prompt sửa!"
                                );
                              }}
                              className="inline-flex items-center gap-1 rounded border border-violet-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-violet-800 hover:bg-violet-50"
                            >
                              <ClipboardCopy className="h-3 w-3" />
                              <span>Copy bản nháp</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={applyingScene === scene.sceneNumber}
                            onClick={async () => {
                              setApplyingScene(scene.sceneNumber);
                              try {
                                await onApplyScenePatch(
                                  scene.sceneNumber,
                                  diffState.diff.patch,
                                  diffState.expectedFingerprint
                                );
                                setDiffState(null);
                              } catch (err) {
                                const msg =
                                  err instanceof Error
                                    ? err.message
                                    : "Xung đột phiên bản khi áp dụng bản sửa.";
                                const isLocked = Boolean(
                                  (err as { locked?: boolean } | null)?.locked
                                );
                                // R02: Keep draft open on 409 conflict/lock
                                setDiffState((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        conflictMessage: msg,
                                        conflictLocked: isLocked,
                                      }
                                    : prev
                                );
                              } finally {
                                setApplyingScene(null);
                              }
                            }}
                            className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                          >
                            {applyingScene === scene.sceneNumber && (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            )}
                            <span>Áp dụng (chỉ cảnh này)</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

const READINESS_STATUS_LABELS: Record<
  ImageReadinessStatus,
  { label: string; cls: string }
> = {
  pass: { label: "Đạt", cls: "bg-emerald-100 text-emerald-800" },
  suspect: { label: "Cần xem", cls: "bg-amber-100 text-amber-800" },
  fail: { label: "Lỗi", cls: "bg-rose-100 text-rose-800" },
  occluded: { label: "Khuất", cls: "bg-stone-200 text-stone-700" },
  not_applicable: { label: "N/A", cls: "bg-stone-100 text-stone-600" },
};

const CHECK_LABELS: Array<{
  key: keyof ImageMotionReadinessReport["checks"];
  label: string;
}> = [
  { key: "skinToneAndTexture", label: "Sắc độ & da" },
  { key: "lightingAndBackground", label: "Ánh sáng & nền" },
  { key: "footGroundContact", label: "Tiếp xúc chân" },
  { key: "posePlausibility", label: "Tư thế" },
  { key: "expressionNaturalness", label: "Biểu cảm" },
  { key: "handObjectInteraction", label: "Tay & đồ vật" },
  { key: "openingMotionFit", label: "Khớp chuyển động 0s" },
];

export function ImageMotionReadinessBadge({
  motionReadiness,
  variant = "light",
  onCopySuggestion,
}: {
  motionReadiness?: ImageMotionReadinessReport | null;
  variant?: "light" | "dark";
  onCopySuggestion?: (text: string) => void;
}) {
  if (!motionReadiness) return null;

  const isDark = variant === "dark";
  const flaggedChecks = CHECK_LABELS.map((item) => ({
    label: item.label,
    check: motionReadiness.checks?.[item.key],
  })).filter(
    (entry) =>
      entry.check &&
      (entry.check.status === "suspect" ||
        entry.check.status === "fail" ||
        entry.check.status === "occluded")
  );

  return (
    <div
      className={cn(
        "space-y-1.5 rounded-lg border p-2 text-[10px]",
        motionReadiness.readyForVideo
          ? isDark
            ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-100"
            : "border-emerald-200 bg-emerald-50/70 text-emerald-950"
          : isDark
            ? "border-amber-400/30 bg-amber-500/10 text-amber-100"
            : "border-amber-200 bg-amber-50/80 text-amber-950"
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <span className="inline-flex items-center gap-1 font-bold">
          {motionReadiness.readyForVideo ? (
            <CheckCircle2 className="h-3 w-3 shrink-0" />
          ) : (
            <AlertTriangle className="h-3 w-3 shrink-0" />
          )}
          <span>
            {motionReadiness.readyForVideo
              ? "Ảnh sẵn sàng quay Veo"
              : "Cần chỉnh tư thế / chỉ dẫn mở cảnh"}
          </span>
        </span>
      </div>

      <p className="leading-snug opacity-90">{motionReadiness.summaryVi}</p>

      <div className="flex flex-wrap gap-1">
        {motionReadiness.observedPose && (
          <span className="rounded bg-black/10 px-1.5 py-0.5">
            Tư thế: {motionReadiness.observedPose}
          </span>
        )}
        {motionReadiness.observedFeet && (
          <span className="rounded bg-black/10 px-1.5 py-0.5">
            Chân: {motionReadiness.observedFeet}
          </span>
        )}
        {motionReadiness.observedHands && (
          <span className="rounded bg-black/10 px-1.5 py-0.5">
            Tay: {motionReadiness.observedHands}
          </span>
        )}
      </div>

      {flaggedChecks.length > 0 && (
        <ul className="space-y-0.5 pt-0.5">
          {flaggedChecks.map(({ label, check }) => {
            if (!check) return null;
            const meta = READINESS_STATUS_LABELS[check.status];
            return (
              <li key={label} className="flex flex-wrap items-center gap-1">
                <span
                  className={cn(
                    "rounded px-1 py-0.2 font-semibold",
                    meta.cls
                  )}
                >
                  {label}: {meta.label}
                </span>
                <span className="opacity-90">{check.evidence}</span>
              </li>
            );
          })}
        </ul>
      )}

      {motionReadiness.suggestedMotionAdjustmentVi && (
        <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
          <span className="font-medium">
            Gợi ý: {motionReadiness.suggestedMotionAdjustmentVi}
          </span>
          <button
            type="button"
            onClick={async () => {
              await copyToClipboard(
                motionReadiness.suggestedMotionAdjustmentVi!
              );
              onCopySuggestion?.(motionReadiness.suggestedMotionAdjustmentVi!);
            }}
            className="inline-flex items-center gap-1 rounded bg-violet-600 px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-violet-700"
          >
            <ClipboardCopy className="h-2.5 w-2.5" />
            <span>Copy gợi ý motion</span>
          </button>
        </div>
      )}
    </div>
  );
}
