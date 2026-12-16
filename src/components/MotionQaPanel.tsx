"use client";

import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ClipboardCopy,
  Loader2,
  Play,
  RefreshCw,
} from "lucide-react";
import { cn, copyToClipboard } from "@/lib/utils";
import { isMotionQaStale } from "@/lib/ai/video-motion-qa-shared";
import type { MotionQaAttribution, SceneMotionQaReport } from "@/types/agent";

const ATTRIBUTION_LABELS: Record<
  MotionQaAttribution,
  { label: string; cls: string }
> = {
  source_image: {
    label: "Nguồn gốc: Ảnh đầu (Bước 03)",
    cls: "bg-amber-100 text-amber-900",
  },
  motion_model: {
    label: "Nguồn gốc: Chuyển động Veo",
    cls: "bg-violet-100 text-violet-900",
  },
  lip_sync: {
    label: "Nguồn gốc: Khẩu hình / Thoại",
    cls: "bg-fuchsia-100 text-fuchsia-900",
  },
  uncertain: {
    label: "Cần đối chiếu clip nguồn",
    cls: "bg-stone-200 text-stone-800",
  },
};

export function MotionQaPanel({
  sceneNumber,
  videoUrl,
  currentPromptFingerprint,
  currentImageQaFingerprint,
  motionQa,
  isLoading,
  onRunMotionQa,
  onJumpToSec,
  onShowToast,
}: {
  sceneNumber: number;
  videoUrl: string;
  currentPromptFingerprint: string;
  currentImageQaFingerprint?: string | null;
  motionQa?: SceneMotionQaReport | null;
  isLoading: boolean;
  onRunMotionQa: (forceRefresh?: boolean) => void;
  onJumpToSec: (sec: number) => void;
  onShowToast?: (msg: string) => void;
}) {
  const { clipStale, promptDrifted, imageQaDrifted, suggestionsStale } =
    isMotionQaStale(
      motionQa,
      videoUrl,
      currentPromptFingerprint,
      currentImageQaFingerprint
    );
  const hasReport = Boolean(motionQa);
  const isFreshComplete = Boolean(
    motionQa && !clipStale && motionQa.status === "complete"
  );
  const errorCount =
    motionQa?.findings.filter((f) => f.severity === "error").length ?? 0;
  const warningCount =
    motionQa?.findings.filter((f) => f.severity === "warning").length ?? 0;

  return (
    <div className="space-y-2 rounded-xl border border-stone-200 bg-stone-50/80 p-2.5 text-[11px]">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5 font-semibold text-zinc-800">
          <Activity className="h-3.5 w-3.5 text-violet-600" />
          <span>QA Chuyển động clip nguồn</span>
        </div>

        <button
          type="button"
          disabled={isLoading}
          onClick={() => onRunMotionQa(Boolean(motionQa && !clipStale))}
          className="inline-flex items-center gap-1 rounded-lg border border-violet-300 bg-white px-2 py-1 text-[10px] font-semibold text-violet-800 hover:bg-violet-50 disabled:opacity-50"
        >
          {isLoading ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : hasReport ? (
            <RefreshCw className="h-3 w-3" />
          ) : (
            <Activity className="h-3 w-3" />
          )}
          <span>
            {isLoading
              ? "Đang kiểm tra..."
              : motionQa?.status === "unavailable"
                ? "Thử lại"
                : hasReport && !clipStale
                  ? "Chấm lại"
                  : "Kiểm tra chuyển động"}
          </span>
        </button>
      </div>

      {hasReport && motionQa && (
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-1">
            {clipStale ? (
              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                Cần chấm lại (clip đã đổi)
              </span>
            ) : motionQa.status === "unavailable" ? (
              <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-800">
                Chưa hoàn tất
              </span>
            ) : motionQa.status === "partial" ? (
              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                Đánh giá một phần
              </span>
            ) : errorCount > 0 ? (
              <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-800">
                {errorCount} lỗi chuyển động
              </span>
            ) : warningCount > 0 ? (
              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                {warningCount} cảnh báo nhẹ
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                <CheckCircle2 className="h-3 w-3" />
                Chuyển động ổn
              </span>
            )}

            {!clipStale && motionQa.fromCache && (
              <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold text-sky-900">
                Từ cache (0 Vision)
              </span>
            )}

            {suggestionsStale && (
              <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-800">
                {promptDrifted && imageQaDrifted
                  ? "Quan sát clip còn hiệu lực · Prompt & QA ảnh đã đổi"
                  : imageQaDrifted
                    ? "Quan sát clip còn hiệu lực · QA ảnh đã đổi"
                    : "Quan sát clip còn hiệu lực · Prompt đã đổi"}
              </span>
            )}

            {motionQa.measuredDurationSec ? (
              <span className="rounded bg-stone-200/80 px-1.5 py-0.5 text-[10px] text-stone-700">
                {motionQa.measuredDurationSec.toFixed(1)}s nguồn
              </span>
            ) : motionQa.timestampEstimated && motionQa.estimatedDurationSec ? (
              <span className="rounded bg-amber-100/90 px-1.5 py-0.5 text-[10px] font-medium text-amber-900">
                ~{motionQa.estimatedDurationSec.toFixed(1)}s (mốc ước lượng)
              </span>
            ) : null}

            {isFreshComplete && (
              <span
                className={cn(
                  "rounded px-1.5 py-0.5 text-[10px] font-semibold",
                  ATTRIBUTION_LABELS[motionQa.attribution].cls
                )}
              >
                {ATTRIBUTION_LABELS[motionQa.attribution].label}
              </span>
            )}
          </div>

          <p className="text-[11px] leading-snug text-zinc-700">
            {clipStale
              ? motionQa.staleReasonVi ||
                "Clip nguồn đã thay đổi — báo cáo cũ không áp dụng cho clip mới, hãy bấm Kiểm tra chuyển động lại."
              : motionQa.summaryVi}
          </p>
          {!clipStale &&
            motionQa.attributionNoteVi &&
            motionQa.status !== "unavailable" && (
              <p className="text-[10px] text-stone-600">
                {motionQa.attributionNoteVi}
              </p>
            )}
          {!clipStale && motionQa.suggestionNoteVi && (
            <p className="text-[10px] font-medium text-indigo-800">
              {motionQa.suggestionNoteVi}
            </p>
          )}

          {!clipStale && motionQa.findings.length > 0 && (
            <ul className="space-y-1 pt-0.5">
              {motionQa.findings.map((f, idx) => (
                <li
                  key={`${f.code}-${idx}`}
                  className={cn(
                    "space-y-0.5 rounded-lg border p-2 text-[10px]",
                    f.severity === "error"
                      ? "border-rose-200 bg-rose-50 text-rose-950"
                      : "border-amber-200 bg-amber-50 text-amber-950"
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <div className="flex flex-wrap items-center gap-1 font-bold">
                      <AlertTriangle className="h-3 w-3 shrink-0" />
                      <span>[{f.code}]</span>
                      {typeof f.startSec === "number" && (
                        <span className="rounded bg-white/80 px-1 py-0.2 font-mono text-[10px]">
                          {motionQa.timestampEstimated ? "~" : ""}
                          {f.startSec.toFixed(1)}
                          {typeof f.endSec === "number"
                            ? `–${f.endSec.toFixed(1)}s`
                            : "s"}
                          {motionQa.timestampEstimated ? " (ước lượng)" : ""}
                        </span>
                      )}
                      {f.confidence && (
                        <span className="opacity-75">({f.confidence})</span>
                      )}
                    </div>
                    {typeof f.startSec === "number" && (
                      <button
                        type="button"
                        onClick={() => onJumpToSec(f.startSec!)}
                        className="inline-flex items-center gap-0.5 rounded bg-zinc-900 px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-zinc-700"
                      >
                        <Play className="h-2.5 w-2.5" />
                        <span>Xem đoạn</span>
                      </button>
                    )}
                  </div>
                  <div>{f.evidence}</div>
                  <div className="opacity-90">Gợi ý: {f.suggestionVi}</div>
                </li>
              ))}
            </ul>
          )}

          {!clipStale && motionQa.suggestedFixPrompt && (
            <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-violet-200 bg-violet-50/80 px-2 py-1.5">
              <span className="text-[10px] font-medium text-violet-900">
                {suggestionsStale
                  ? "Gợi ý prompt từ bản trước (bấm Chấm lại để cập nhật)"
                  : "Gợi ý prompt cho lần sinh sau"}
                {typeof motionQa.suggestedFixCriticScore === "number"
                  ? ` (Critic: ${motionQa.suggestedFixCriticScore.toFixed(0)}/100)`
                  : ""}
              </span>
              <button
                type="button"
                onClick={async () => {
                  await copyToClipboard(motionQa.suggestedFixPrompt!);
                  onShowToast?.(
                    `Đã copy prompt sửa (đã kiểm duyệt Critic) cho SC-0${sceneNumber}!`
                  );
                }}
                className="inline-flex items-center gap-1 rounded bg-violet-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-violet-700"
              >
                <ClipboardCopy className="h-3 w-3" />
                <span>Copy prompt sửa</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
