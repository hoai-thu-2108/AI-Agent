"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  Eye,
  Film,
  Image as ImageIcon,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  XCircle,
} from "lucide-react";
import type {
  DancePlanAnchorView,
  DancePlanLookView,
  DancePlanResponsePayload,
} from "@/app/api/producer/dance-plan/route";
import type { Point2D, VelocityVector2D } from "@/lib/ai/motion-anchor-resolver";
import type { MotionMode, TrendSelectionMode } from "@/types/agent";

interface DanceMotionPlanPanelProps {
  briefId: number | null;
  motionMode: MotionMode;
  trendSelectionMode: TrendSelectionMode;
  /** Compact dependency key that changes whenever look count, outfit order, trend preset, or prompts change */
  scenesSignature: string;
  /** Default collapsed state (e.g. expanded on Step 2, collapsed on Step 3/4) */
  defaultExpanded?: boolean;
  /** Optional callback to trigger Vision Video Director for a specific scene + clipIndex */
  onVisionPolishClip?: (sceneNumber: number, clipIndex: number) => void;
  /** Optional toast callback */
  onNotify?: (msg: string) => void;
}

const BONE_PAIRS: ReadonlyArray<{
  a: string;
  b: string;
  color: string;
}> = [
  // Torso (yellow)
  { a: "left_shoulder", b: "right_shoulder", color: "#facc15" },
  { a: "left_hip", b: "right_hip", color: "#facc15" },
  { a: "left_shoulder", b: "left_hip", color: "#facc15" },
  { a: "right_shoulder", b: "right_hip", color: "#facc15" },
  { a: "shoulder_center", b: "nose", color: "#c084fc" },
  // Anatomical Left (cyan)
  { a: "left_shoulder", b: "left_elbow", color: "#22d3ee" },
  { a: "left_elbow", b: "left_wrist", color: "#22d3ee" },
  { a: "left_hip", b: "left_knee", color: "#22d3ee" },
  { a: "left_knee", b: "left_ankle", color: "#22d3ee" },
  // Anatomical Right (orange)
  { a: "right_shoulder", b: "right_elbow", color: "#fb923c" },
  { a: "right_elbow", b: "right_wrist", color: "#fb923c" },
  { a: "right_hip", b: "right_knee", color: "#fb923c" },
  { a: "right_knee", b: "right_ankle", color: "#fb923c" },
];

function isDrawablePoint(pt?: Point2D): pt is Point2D {
  return Boolean(
    pt &&
      Number.isFinite(pt.x) &&
      Number.isFinite(pt.y) &&
      pt.status !== "missing" &&
      pt.status !== "out_of_frame"
  );
}

function SkeletonSvgVisualizer({
  title,
  anchor,
  mode,
}: {
  title: string;
  anchor: DancePlanAnchorView;
  mode: "source" | "xu";
}) {
  const skeleton = mode === "source" ? anchor.sourceSkeleton : anchor.xuTargetSkeleton;
  const W = 160;
  const H = 260;

  const drawMotionArrow = (
    origin: Point2D | undefined,
    vec: VelocityVector2D,
    color: string,
    key: string
  ) => {
    if (!isDrawablePoint(origin) || vec.magnitude < 0.08) return null;
    const scale = 28;
    const x1 = origin.x * W;
    const y1 = origin.y * H;
    const dx = Math.max(-36, Math.min(36, vec.vx * scale));
    const dy = Math.max(-36, Math.min(36, vec.vy * scale));
    const x2 = Math.max(6, Math.min(W - 6, x1 + dx));
    const y2 = Math.max(6, Math.min(H - 6, y1 + dy));
    return (
      <g key={key}>
        <line
          x1={x1}
          y1={y1}
          x2={x2}
          y2={y2}
          stroke={color}
          strokeWidth={2.2}
          strokeLinecap="round"
        />
        <circle cx={x2} cy={y2} r={2.8} fill={color} />
      </g>
    );
  };

  const hasPoints = Object.values(skeleton).some((pt) => isDrawablePoint(pt));

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-950 p-2.5 text-slate-100">
      <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px]">
        <span className="font-semibold text-indigo-200">{title}</span>
        <span className="font-mono text-[10px] text-slate-400">
          {anchor.timestampSec.toFixed(2)}s · {anchor.anchorId}
        </span>
      </div>

      <div className="flex gap-2.5">
        <div className="relative shrink-0 overflow-hidden rounded-lg border border-slate-800 bg-slate-900">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            width={128}
            height={208}
            className="block"
          >
            {/* Safe framing guide */}
            <rect
              x={W * 0.12}
              y={H * 0.06}
              width={W * 0.76}
              height={H * 0.88}
              fill="none"
              stroke="#334155"
              strokeDasharray="3 3"
              strokeWidth={1}
            />
            {/* Center axis X=50% reference */}
            <line
              x1={W / 2}
              y1={0}
              x2={W / 2}
              y2={H}
              stroke="#1e293b"
              strokeWidth={1}
            />
            {/* Floor contact line for Xu retargeted full-body */}
            {mode === "xu" && anchor.xuFloorContactY !== null && (
              <line
                x1={8}
                y1={anchor.xuFloorContactY * H}
                x2={W - 8}
                y2={anchor.xuFloorContactY * H}
                stroke="#34d399"
                strokeDasharray="4 2"
                strokeWidth={1.2}
              />
            )}

            {hasPoints ? (
              <>
                {BONE_PAIRS.map(({ a, b, color }) => {
                  const pa = skeleton[a];
                  const pb = skeleton[b];
                  if (!isDrawablePoint(pa) || !isDrawablePoint(pb)) return null;
                  const lowConf =
                    pa.visibility < 0.5 ||
                    pb.visibility < 0.5 ||
                    pa.status === "occluded" ||
                    pb.status === "occluded";
                  const inferred =
                    pa.status === "inferred" ||
                    pb.status === "inferred" ||
                    pa.status === "interpolated" ||
                    pb.status === "interpolated";
                  return (
                    <line
                      key={`${a}-${b}`}
                      x1={pa.x * W}
                      y1={pa.y * H}
                      x2={pb.x * W}
                      y2={pb.y * H}
                      stroke={lowConf ? "#f87171" : color}
                      strokeWidth={2.4}
                      strokeDasharray={inferred ? "3 2" : undefined}
                      strokeLinecap="round"
                    />
                  );
                })}

                {Object.entries(skeleton).map(([name, pt]) => {
                  if (!isDrawablePoint(pt)) return null;
                  const fill =
                    pt.visibility < 0.5 || pt.status === "occluded"
                      ? "#f87171"
                      : name.startsWith("left_")
                        ? "#22d3ee"
                        : name.startsWith("right_")
                          ? "#fb923c"
                          : name === "nose"
                            ? "#c084fc"
                            : "#facc15";
                  return (
                    <circle
                      key={name}
                      cx={pt.x * W}
                      cy={pt.y * H}
                      r={name === "nose" ? 3.5 : 2.6}
                      fill={fill}
                    />
                  );
                })}

                {/* Motion direction arrows */}
                {drawMotionArrow(
                  skeleton.right_wrist,
                  anchor.incomingRightWrist,
                  "#4ade80",
                  "in-rw"
                )}
                {drawMotionArrow(
                  skeleton.left_wrist,
                  anchor.incomingLeftWrist,
                  "#4ade80",
                  "in-lw"
                )}
                {drawMotionArrow(
                  skeleton.right_wrist,
                  anchor.outgoingRightWrist,
                  "#fbbf24",
                  "out-rw"
                )}
                {drawMotionArrow(
                  skeleton.left_wrist,
                  anchor.outgoingLeftWrist,
                  "#fbbf24",
                  "out-lw"
                )}
              </>
            ) : (
              <text
                x={W / 2}
                y={H / 2}
                textAnchor="middle"
                fill="#94a3b8"
                fontSize={10}
              >
                No 2D landmarks
              </text>
            )}
          </svg>
        </div>

        <div className="min-w-0 flex-1 space-y-1.5 text-[11px] leading-snug">
          <div className="flex flex-wrap gap-1">
            <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-cyan-300">
              Pose {Math.round(anchor.poseConfidence * 100)}%
            </span>
            <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-amber-300">
              Facing: {anchor.bodyFacing}
            </span>
            <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-emerald-300">
              Leg: {anchor.supportingLeg}
            </span>
          </div>

          <p className="text-slate-200">
            <strong className="text-slate-400">Static Pose:</strong>{" "}
            {anchor.staticPose || "Chưa có mô tả pose tĩnh."}
          </p>
          <p className="text-emerald-300/90">
            <strong className="text-emerald-400">Incoming (→T):</strong>{" "}
            {anchor.incomingSummary}
          </p>
          <p className="text-amber-300/90">
            <strong className="text-amber-400">Outgoing (T→):</strong>{" "}
            {anchor.outgoingSummary}
          </p>
          {anchor.requiresManualReview && (
            <p className="rounded bg-amber-950/70 px-1.5 py-1 text-[10px] text-amber-300">
              Cần kiểm tra tay/pose (confidence thấp hoặc bị che khuất).
            </p>
          )}
          <div className="pt-1 text-[10px] text-slate-400">
            <span className="text-cyan-400">■ Trái</span> ·{" "}
            <span className="text-orange-400">■ Phải</span> ·{" "}
            <span className="text-yellow-400">■ Thân</span> ·{" "}
            <span className="text-emerald-400">→ Vào</span> ·{" "}
            <span className="text-amber-400">→ Ra</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function PoseQaBadge({ status }: { status: DancePlanLookView["poseQaStatus"] }) {
  if (status === "PASS") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
        <CheckCircle2 className="h-3 w-3" /> Pose QA: PASS
      </span>
    );
  }
  if (status === "FAIL") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
        <XCircle className="h-3 w-3" /> Pose QA: FAIL
      </span>
    );
  }
  if (status === "WARN") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
        <AlertTriangle className="h-3 w-3" /> Pose QA: WARN
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
      Pose QA: Chưa chấm
    </span>
  );
}

export function DanceMotionPlanPanel({
  briefId,
  motionMode,
  trendSelectionMode,
  scenesSignature,
  defaultExpanded = false,
  onVisionPolishClip,
  onNotify,
}: DanceMotionPlanPanelProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [planData, setPlanData] = useState<DancePlanResponsePayload | null>(null);
  const [openLookIds, setOpenLookIds] = useState<Record<string, boolean>>({});
  const [lookSubTab, setLookSubTab] = useState<
    Record<string, "pose" | "refs" | "image" | "clips">
  >({});
  const [skeletonViewMode, setSkeletonViewMode] = useState<"source" | "xu">("source");

  const isDanceActive = motionMode === "tiktok_dance" && Boolean(briefId);

  const fetchPlan = useCallback(async () => {
    if (!briefId || motionMode !== "tiktok_dance") {
      setPlanData(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/producer/dance-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          briefId,
          motionModeOverride: motionMode,
          trendSelectionModeOverride: trendSelectionMode,
        }),
      });
      const json = (await res.json()) as DancePlanResponsePayload & {
        error?: string;
      };
      if (!res.ok) {
        throw new Error(json.error || `HTTP ${res.status}`);
      }
      setPlanData(json);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Không tải được Dance Choreography Plan."
      );
    } finally {
      setLoading(false);
    }
  }, [briefId, motionMode, trendSelectionMode]);

  // Auto-invalidate & recompute anchors/plan whenever brief, trend, look count, or outfit order changes
  // (0 LLM tokens — reuses cached offline motion-features.json, never re-runs extraction)
  useEffect(() => {
    if (!isDanceActive) {
      setPlanData(null);
      return;
    }
    void fetchPlan();
  }, [isDanceActive, scenesSignature, fetchPlan]);

  const copyText = useCallback(
    async (text: string, label: string) => {
      try {
        await navigator.clipboard.writeText(text);
        onNotify?.(`Đã copy ${label}!`);
      } catch {
        onNotify?.(`Không thể copy ${label}.`);
      }
    },
    [onNotify]
  );

  const { actualWarnings, infoNotes } = useMemo(() => {
    const all = planData?.warnings ?? [];
    const warns: string[] = [];
    const infos: string[] = [];
    for (const w of all) {
      if (/^\[INFO\]/i.test(w.trim())) {
        infos.push(w.replace(/^\[INFO\]\s*/i, ""));
      } else {
        warns.push(w.replace(/^\[WARNING\]\s*/i, ""));
      }
    }
    return { actualWarnings: warns, infoNotes: infos };
  }, [planData]);

  const warningCount = actualWarnings.length;

  // Strictly isolated: NEVER render in Fashion Showcase mode
  if (!isDanceActive) return null;

  return (
    <div className="rounded-2xl border border-indigo-200/90 bg-gradient-to-br from-indigo-50/80 via-white to-violet-50/50 p-4 shadow-xs">
      {/* Compact Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="flex items-center gap-2 text-left"
        >
          {expanded ? (
            <ChevronDown className="h-4 w-4 text-indigo-700" />
          ) : (
            <ChevronRight className="h-4 w-4 text-indigo-700" />
          )}
          <Activity className="h-4 w-4 text-indigo-600" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold text-indigo-950">
                TikTok Dance Choreography Plan (Phase 2B/2C)
              </span>
              {planData?.enabled && (
                <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-800">
                  {planData.trendLabelVi} · {planData.sourceBpm} BPM ·{" "}
                  {planData.sourceDurationSec?.toFixed(2)}s
                </span>
              )}
              {warningCount > 0 ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                  <AlertTriangle className="h-3 w-3" /> {warningCount} cảnh báo
                </span>
              ) : infoNotes.length > 0 ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-semibold text-sky-800">
                  {infoNotes.length} ghi chú
                </span>
              ) : null}
            </div>
            <p className="text-[11px] text-slate-600">
              {planData?.enabled
                ? `${planData.totalLooks} Looks · ${planData.totalRenderClips} Render Clips (${planData.totalRenderDurationSec}s render · dư ${planData.totalSurplusSec?.toFixed(2)}s) · Tự cập nhật 0 token khi đổi Look/Outfit/Trend`
                : loading
                  ? "Đang tính toán timeline vũ đạo & motion anchors..."
                  : "Nhấn mở để xem Timeline vũ đạo, Skeleton Overlay, Xu Target Skeleton và Video Prompt theo từng clip."}
            </p>
          </div>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void fetchPlan()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-xs font-semibold text-indigo-800 hover:bg-indigo-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Tính lại Plan
          </button>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            {expanded ? "Thu gọn" : "Xem chi tiết"}
          </button>
        </div>
      </div>

      {error && (
        <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
          {error}
        </div>
      )}

      {expanded && planData && !planData.enabled && (
        <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
          Chưa kích hoạt Dance Plan ({planData.reason}). Hãy chọn một bài nhảy hoạt động (Bài #1, #2 hoặc #4) ở chế độ TikTok Dance.
        </div>
      )}

      {expanded && planData?.enabled && planData.looks && (
        <div className="mt-4 space-y-3">
          {/* Global campaign continuity warnings (actual warnings only) */}
          {actualWarnings.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-900">
              <div className="mb-1 flex items-center gap-1.5 font-bold">
                <ShieldAlert className="h-3.5 w-3.5 text-amber-700" />
                Cảnh báo Continuity toàn bài
              </div>
              <ul className="list-disc space-y-0.5 pl-4 text-[11px]">
                {actualWarnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Non-blocking technical info notes */}
          {infoNotes.length > 0 && (
            <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-2.5 text-xs text-sky-900">
              <div className="mb-1 font-semibold text-sky-800">
                Ghi chú kỹ thuật ({infoNotes.length}) — không ảnh hưởng luồng tạo ảnh/video
              </div>
              <ul className="list-disc space-y-0.5 pl-4 text-[11px] text-sky-800/90">
                {infoNotes.map((note, i) => (
                  <li key={i}>{note}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Per-Look Accordion List */}
          <div className="space-y-2.5">
            {planData.looks.map((look) => {
              const isOpen = Boolean(openLookIds[look.lookId]);
              const activeSub = lookSubTab[look.lookId] ?? "pose";
              return (
                <div
                  key={look.lookId}
                  className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs"
                >
                  {/* Look Summary Row */}
                  <button
                    type="button"
                    onClick={() =>
                      setOpenLookIds((prev) => ({
                        ...prev,
                        [look.lookId]: !prev[look.lookId],
                      }))
                    }
                    className="flex w-full flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-left hover:bg-slate-50/80"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      {isOpen ? (
                        <ChevronDown className="h-4 w-4 text-slate-500" />
                      ) : (
                        <ChevronRight className="h-4 w-4 text-slate-500" />
                      )}
                      <span className="rounded-md bg-indigo-600 px-2 py-0.5 text-[11px] font-bold text-white">
                        Look {look.lookIndex} · SC-0{look.sceneNumber}
                      </span>
                      <span className="text-xs font-bold text-slate-900">
                        {look.outfitTitle}
                      </span>
                      <span className="font-mono text-[11px] text-indigo-700">
                        {look.sourceStartSec.toFixed(2)}s → {look.sourceEndSec.toFixed(2)}s
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                        Hiển thị: {look.displayDurationSec.toFixed(2)}s
                      </span>
                      <span className="rounded-full bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-700">
                        Render: {look.renderDurationSec}s ({look.renderClipCount} clip)
                      </span>
                      <span className="rounded-full bg-cyan-50 px-2 py-0.5 font-semibold text-cyan-800">
                        Anchor: {Math.round(look.startAnchor.poseConfidence * 100)}% →{" "}
                        {Math.round(look.endAnchor.poseConfidence * 100)}%
                      </span>
                      <PoseQaBadge status={look.poseQaStatus} />
                      {look.warnings.length > 0 && (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 font-bold text-amber-800">
                          {look.warnings.length} cảnh báo
                        </span>
                      )}
                    </div>
                  </button>

                  {/* Expanded Look Details */}
                  {isOpen && (
                    <div className="space-y-3 border-t border-slate-100 bg-slate-50/50 p-3.5">
                      {/* Pose QA & Transition Note */}
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px]">
                        <div>
                          <span className="font-semibold text-slate-700">Pose QA:</span>{" "}
                          <span className="text-slate-600">{look.poseQaSummaryVi}</span>
                        </div>
                        <div className="text-slate-500">
                          Chuyển cảnh: <strong>{look.transitionReason}</strong> (
                          {Math.round(look.transitionConfidence * 100)}%)
                        </div>
                      </div>

                      {look.warnings.length > 0 && (
                        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                          {look.warnings.join(" · ")}
                        </div>
                      )}

                      {/* Sub-tabs */}
                      <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 pb-2">
                        {[
                          { id: "pose" as const, label: "Start/End Pose & Skeleton", icon: Activity },
                          { id: "refs" as const, label: "Ảnh gốc & Reference Sheets", icon: Eye },
                          { id: "image" as const, label: "Image Prompt (Bước 3)", icon: ImageIcon },
                          {
                            id: "clips" as const,
                            label: `Video Prompts (${look.renderClipCount} clip)`,
                            icon: Film,
                          },
                        ].map(({ id, label, icon: Icon }) => (
                          <button
                            key={id}
                            type="button"
                            onClick={() =>
                              setLookSubTab((prev) => ({
                                ...prev,
                                [look.lookId]: id,
                              }))
                            }
                            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                              activeSub === id
                                ? "bg-indigo-600 text-white"
                                : "bg-white text-slate-700 hover:bg-slate-100"
                            }`}
                          >
                            <Icon className="h-3.5 w-3.5" />
                            {label}
                          </button>
                        ))}
                      </div>

                      {/* SUB-TAB 1: Interactive Start/End Skeleton + Motion Vectors */}
                      {activeSub === "pose" && (
                        <div className="space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold text-slate-700">
                              Chế độ hiển thị Skeleton (đồng bộ trực tiếp từ MediaPipe cache + PoseRetargeter):
                            </span>
                            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px]">
                              <button
                                type="button"
                                onClick={() => setSkeletonViewMode("source")}
                                className={`rounded-md px-2.5 py-1 font-semibold ${
                                  skeletonViewMode === "source"
                                    ? "bg-slate-900 text-white"
                                    : "text-slate-600"
                                }`}
                              >
                                Source Skeleton + Motion
                              </button>
                              <button
                                type="button"
                                onClick={() => setSkeletonViewMode("xu")}
                                className={`rounded-md px-2.5 py-1 font-semibold ${
                                  skeletonViewMode === "xu"
                                    ? "bg-indigo-600 text-white"
                                    : "text-slate-600"
                                }`}
                              >
                                Xu Target Skeleton (1m67)
                              </button>
                            </div>
                          </div>

                          <div className="grid gap-3 md:grid-cols-2">
                            <SkeletonSvgVisualizer
                              title="Start Pose Anchor"
                              anchor={look.startAnchor}
                              mode={skeletonViewMode}
                            />
                            <SkeletonSvgVisualizer
                              title="End Pose Anchor"
                              anchor={look.endAnchor}
                              mode={skeletonViewMode}
                            />
                          </div>

                          {look.startAnchor.xuLimitations.length > 0 && (
                            <p className="text-[10px] text-slate-500">
                              Giới hạn kỹ thuật 2D: {look.startAnchor.xuLimitations[0]}
                            </p>
                          )}
                        </div>
                      )}

                      {/* SUB-TAB 2: Original Source Frame & Reference Sheets */}
                      {activeSub === "refs" && planData.previewAssets && (
                        <div className="grid gap-3 sm:grid-cols-2">
                          {[
                            {
                              label: "Body Skeleton Overlay (Toàn bài gốc)",
                              url: planData.previewAssets.bodySkeletonSheetUrl,
                            },
                            {
                              label: "Transition Motion Anchors (T-200ms..T+200ms)",
                              url: planData.previewAssets.transitionAnchorsSheetUrl,
                            },
                            {
                              label: "Hand Landmarks Zoom",
                              url: planData.previewAssets.handLandmarksSheetUrl,
                            },
                            {
                              label: "Xu Retargeting Preview (Original | Source | Xu)",
                              url: planData.previewAssets.xuRetargetingPreviewUrl,
                            },
                          ]
                            .filter((item) => Boolean(item.url))
                            .map((item) => (
                              <div
                                key={item.label}
                                className="overflow-hidden rounded-xl border border-slate-200 bg-white"
                              >
                                <div className="flex items-center justify-between border-b border-slate-100 px-2.5 py-1.5 text-[11px] font-semibold text-slate-800">
                                  <span>{item.label}</span>
                                  <a
                                    href={item.url!}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 text-indigo-600 hover:underline"
                                  >
                                    Mở ảnh lớn <ExternalLink className="h-3 w-3" />
                                  </a>
                                </div>
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={item.url!}
                                  alt={item.label}
                                  className="max-h-56 w-full bg-slate-950 object-contain"
                                  loading="lazy"
                                />
                              </div>
                            ))}
                        </div>
                      )}

                      {/* SUB-TAB 3: Image Prompt (Step 3) */}
                      {activeSub === "image" && (
                        <div className="space-y-2">
                          <div className="rounded-lg border border-slate-200 bg-white p-2.5 text-[11px]">
                            <div className="mb-1 font-semibold text-slate-700">
                              Effective Hands-Free Outfit Lock (đã lược túi/đạo cụ cầm tay):
                            </div>
                            <p className="text-slate-600">{look.outfitLockEffective}</p>
                          </div>
                          <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                            <div className="mb-1.5 flex items-center justify-between">
                              <span className="text-[11px] font-semibold text-slate-700">
                                Image Prompt Bước 3 hiện tại:
                              </span>
                              {look.imagePrompt && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void copyText(
                                      look.imagePrompt,
                                      `Image Prompt Look ${look.lookIndex}`
                                    )
                                  }
                                  className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-200"
                                >
                                  <Copy className="h-3 w-3" /> Copy
                                </button>
                              )}
                            </div>
                            <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded bg-slate-50 p-2 font-mono text-[11px] text-slate-800">
                              {look.imagePrompt ||
                                "Chưa biên soạn Image Prompt — bấm Duyệt Kịch bản ở Bước 2 để Agent 03b tạo prompt chuẩn tư thế Phase 2B.4."}
                            </pre>
                          </div>
                        </div>
                      )}

                      {/* SUB-TAB 4: Per-Render-Clip Video Prompts */}
                      {activeSub === "clips" && (
                        <div className="space-y-2.5">
                          {look.renderClips.map((clip) => (
                            <div
                              key={clip.clipId}
                              className="rounded-xl border border-slate-200 bg-white p-3"
                            >
                              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                  <span className="rounded bg-slate-900 px-2 py-0.5 font-mono font-bold text-white">
                                    {clip.clipId}
                                  </span>
                                  <span className="font-mono text-indigo-700">
                                    Render: {clip.renderStartSec.toFixed(2)}s →{" "}
                                    {clip.renderEndSec.toFixed(2)}s ({clip.renderDurationSec}s)
                                  </span>
                                  <span className="text-slate-500">
                                    Trim: {clip.trimInSec.toFixed(2)}s →{" "}
                                    {clip.trimOutSec.toFixed(2)}s ({clip.usedDurationSec.toFixed(2)}s)
                                  </span>
                                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                                    {clip.paddingPolicy}
                                  </span>
                                  <span
                                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                      clip.validationOk
                                        ? "bg-emerald-100 text-emerald-800"
                                        : "bg-rose-100 text-rose-800"
                                    }`}
                                  >
                                    {clip.validationOk ? "Validated PASS" : "Validation FAIL"}
                                  </span>
                                </div>

                                <div className="flex items-center gap-1.5">
                                  {onVisionPolishClip && look.hasUploadedImage && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onVisionPolishClip(
                                          look.sceneNumber,
                                          clip.clipIndex
                                        )
                                      }
                                      className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2 py-1 text-[10px] font-semibold text-indigo-700 hover:bg-indigo-100"
                                    >
                                      <Sparkles className="h-3 w-3" /> Vision Polish Clip #
                                      {clip.clipIndex + 1}
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void copyText(
                                        clip.compiledPrompt,
                                        `Video Prompt ${clip.clipId}`
                                      )
                                    }
                                    className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2 py-1 text-[10px] font-semibold text-white hover:bg-slate-800"
                                  >
                                    <Copy className="h-3 w-3" /> Copy Prompt
                                  </button>
                                </div>
                              </div>

                              <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-950 p-2.5 font-mono text-[11px] leading-relaxed text-slate-100">
                                {clip.compiledPrompt}
                              </pre>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

