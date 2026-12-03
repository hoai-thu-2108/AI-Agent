"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Download,
  Film,
  Image as ImageIcon,
  Loader2,
  Lock,
  Megaphone,
  Play,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  AlertTriangle,
  Wand2,
} from "lucide-react";
import {
  cn,
  copyToClipboard,
  triggerDownload,
  uploadFileToServer,
} from "@/lib/utils";
import {
  CREATIVE_STYLES,
  VIDEO_SCENARIOS,
  VIRAL_PLAYBOOKS,
  getCreativeStyleMeta,
  getScenarioMeta,
  type CreativeStyleId,
  type VideoScenario,
  type ViralPlaybookId,
  type ViralPlaybookMeta,
} from "@/lib/concept-library";
import {
  VIDEO_FORMATS,
  type RecommendedConcept,
  type SceneAsset,
  type VideoBriefScene,
  type VideoFormat,
} from "@/types/agent";
import type {
  KocProfile,
  Product,
  SocialPost,
  VideoAsset,
  VideoBrief,
} from "@/db/schema";
import { VideoStitcher } from "./VideoStitcher";

interface StudioPayload {
  product: Product;
  koc: KocProfile | null;
  briefs: VideoBrief[];
  videoAssets: VideoAsset[];
  socialPosts: SocialPost[];
}

type StudioTab = "analyst" | "director" | "images" | "video" | "social";

function ScoreRing({
  score,
  label,
  sub,
  color,
}: {
  score: number;
  label: string;
  sub: string;
  color: string;
}) {
  const radius = 20;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (Math.min(100, Math.max(0, score)) / 100) * circumference;

  return (
    <div className="studio-dark-subcard flex items-center justify-between px-3.5 py-2.5">
      <div>
        <div className="text-xs font-semibold text-white">{label}</div>
        <div className="text-[10px] text-purple-200/60">{sub}</div>
      </div>
      <div className="relative flex h-12 w-12 shrink-0 items-center justify-center">
        <svg className="h-12 w-12 -rotate-90" viewBox="0 0 48 48">
          <circle
            cx="24"
            cy="24"
            r={radius}
            fill="none"
            stroke="rgba(255,255,255,0.1)"
            strokeWidth="4"
          />
          <circle
            cx="24"
            cy="24"
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth="4"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
          />
        </svg>
        <span className="absolute text-[11px] font-bold tabular-nums text-white">
          {score}%
        </span>
      </div>
    </div>
  );
}

export function StudioClient({ productId }: { productId: number }) {
  const [data, setData] = useState<StudioPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<StudioTab>("analyst");
  const [selectedBriefId, setSelectedBriefId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Stage 01: Product Spec
  const [analyzing, setAnalyzing] = useState(false);
  const [savingSpec, setSavingSpec] = useState(false);
  const [editPatternLock, setEditPatternLock] = useState("");
  const [editEnglishLock, setEditEnglishLock] = useState("");

  // Stage 02: Creative Studio (3-axis Composable Concept + Background Lock)
  const [format, setFormat] = useState<VideoFormat>("fashion_try_on");
  const [scenario, setScenario] = useState<VideoScenario>("koc_home");
  const [backgroundImageUrl, setBackgroundImageUrl] = useState<string | null>(
    null
  );
  const [backgroundLabel, setBackgroundLabel] = useState<string | null>(null);
  const [uploadingBg, setUploadingBg] = useState(false);
  const [creativeStyleId, setCreativeStyleId] =
    useState<CreativeStyleId>("korean_minimalist");
  const [playbookId, setPlaybookId] = useState<ViralPlaybookId | null>(null);
  const [customNotes, setCustomNotes] = useState("");
  const [generatingBrief, setGeneratingBrief] = useState(false);
  const [savingBrief, setSavingBrief] = useState(false);

  const [editBrief, setEditBrief] = useState<{
    aestheticStyle: string;
    targetAudience: string;
    conceptSummary: string;
    hook3s: string;
    cta: string;
    voiceoverScript: string;
    scenes: VideoBriefScene[];
  } | null>(null);

  // Stage 03 & 04: Image Studio & Video Studio
  const [tryOnLoading, setTryOnLoading] = useState(false);
  const [tryOnFeedbackNote, setTryOnFeedbackNote] = useState("");
  const [angleLoadingScene, setAngleLoadingScene] = useState<number | null>(null);
  const [veoStartingScene, setVeoStartingScene] = useState<number | null>(null);
  const [uploadingScene, setUploadingScene] = useState<number | null>(null);

  // Stage 05: Social Content
  const [generatingSocial, setGeneratingSocial] = useState(false);

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  }

  const fetchWorkspace = useCallback(async () => {
    try {
      const res = await fetch(`/api/products/${productId}`);
      const payload = (await res.json()) as StudioPayload & { error?: string };
      if (!res.ok || payload.error) {
        throw new Error(payload.error || "Không tải được Studio.");
      }
      setData(payload);
      if (payload.briefs.length > 0) {
        setSelectedBriefId((prev) => prev ?? payload.briefs[0].id);
      } else if (payload.koc?.homeBackgrounds?.length) {
        // Auto-select KOC's first fixed home room by default for brand-new campaigns
        const firstRoom = payload.koc.homeBackgrounds[0];
        setBackgroundImageUrl((prev) => prev ?? firstRoom.imageUrl);
        setBackgroundLabel((prev) => prev ?? firstRoom.name);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi tải Studio.");
    } finally {
      setLoading(false);
    }
  }, [productId]);

  useEffect(() => {
    fetchWorkspace();
  }, [fetchWorkspace]);

  const activeBrief =
    data?.briefs.find((b) => b.id === selectedBriefId) ?? data?.briefs[0] ?? null;

  const activeAsset =
    data?.videoAssets.find((a) => a.briefId === activeBrief?.id) ?? null;

  useEffect(() => {
    if (data?.product.analysis) {
      setEditPatternLock(
        data.product.analysis.patternAndDesignLock.join("\n")
      );
      setEditEnglishLock(data.product.analysis.englishProductLockPrompt);
      const topRec = data.product.analysis.recommendedConcepts?.[0];
      if (topRec) {
        setFormat(topRec.format);
        setScenario(topRec.scenario);
        setCreativeStyleId(topRec.creativeStyle);
      }
    }
  }, [data?.product.analysis]);

  useEffect(() => {
    if (activeBrief) {
      setEditBrief({
        aestheticStyle: activeBrief.aestheticStyle,
        targetAudience: activeBrief.targetAudience,
        conceptSummary: activeBrief.conceptSummary,
        hook3s: activeBrief.hook3s,
        cta: activeBrief.cta,
        voiceoverScript: activeBrief.voiceoverScript || "",
        scenes: activeBrief.scenes,
      });
    } else {
      setEditBrief(null);
    }
  }, [activeBrief]);

  // Poll any scene currently rendering with Veo 3 API
  useEffect(() => {
    if (!activeBrief || !activeAsset) return;
    const renderingScenes = activeAsset.sceneAssets.filter(
      (s) => s.status === "rendering_video" && s.veoOperationName
    );
    if (renderingScenes.length === 0) return;

    const timer = setInterval(async () => {
      for (const s of renderingScenes) {
        try {
          const res = await fetch(
            `/api/producer/veo?briefId=${activeBrief.id}&sceneNumber=${s.sceneNumber}`
          );
          const result = (await res.json()) as {
            done?: boolean;
            videoAsset?: VideoAsset;
          };
          if (result.done && result.videoAsset) {
            setData((prev) =>
              prev
                ? {
                    ...prev,
                    videoAssets: prev.videoAssets.map((a) =>
                      a.id === result.videoAsset!.id ? result.videoAsset! : a
                    ),
                  }
                : prev
            );
            showToast(`Cảnh ${s.sceneNumber} đã render Veo 3 xong!`);
          }
        } catch {
          // Keep polling on transient errors
        }
      }
    }, 5000);

    return () => clearInterval(timer);
  }, [activeBrief, activeAsset]);

  function upsertAssetInState(updated: VideoAsset) {
    setData((prev) => {
      if (!prev) return prev;
      const exists = prev.videoAssets.some((a) => a.id === updated.id);
      return {
        ...prev,
        videoAssets: exists
          ? prev.videoAssets.map((a) => (a.id === updated.id ? updated : a))
          : [updated, ...prev.videoAssets],
      };
    });
  }

  // --- Stage 01: Product Spec ---
  async function handleReanalyze() {
    setError(null);
    setAnalyzing(true);
    try {
      const res = await fetch(`/api/products/${productId}/analyze`, {
        method: "POST",
      });
      const json = (await res.json()) as { product?: Product; error?: string };
      if (!res.ok || !json.product) {
        throw new Error(json.error || "Phân tích thất bại.");
      }
      setData((prev) => (prev ? { ...prev, product: json.product! } : prev));
      showToast("Đã phân tích lại sản phẩm!");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi Agent 02.");
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleSaveProductSpec(approveSpec?: boolean) {
    setError(null);
    setSavingSpec(true);
    try {
      const patternAndDesignLock = editPatternLock
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await fetch(`/api/products/${productId}/analyze`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patternAndDesignLock,
          englishProductLockPrompt: editEnglishLock,
          ...(typeof approveSpec === "boolean"
            ? { specApproved: approveSpec }
            : {}),
        }),
      });
      const json = (await res.json()) as { product?: Product; error?: string };
      if (!res.ok || !json.product) {
        throw new Error(json.error || "Lưu Product Spec thất bại.");
      }
      setData((prev) => (prev ? { ...prev, product: json.product! } : prev));
      showToast(
        approveSpec
          ? "Đã xác nhận Product Spec! Chuyển sang Creative Studio được rồi."
          : "Đã lưu chỉnh sửa Product Spec!"
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi lưu Product Spec.");
    } finally {
      setSavingSpec(false);
    }
  }

  // --- Stage 02: Creative Studio ---
  function applyRecommendedConcept(rec: RecommendedConcept) {
    setFormat(rec.format);
    setScenario(rec.scenario);
    setCreativeStyleId(rec.creativeStyle);
    if (rec.scenario === "koc_home" && data?.koc?.homeBackgrounds?.length) {
      setBackgroundImageUrl(data.koc.homeBackgrounds[0].imageUrl);
      setBackgroundLabel(data.koc.homeBackgrounds[0].name);
    } else if (rec.scenario !== "koc_home") {
      // Clear home room photo when switching to outdoor/cafe scenario unless user uploads a custom one
      setBackgroundImageUrl(null);
      setBackgroundLabel(null);
    }
    showToast(`Đã áp dụng Concept: ${rec.title}`);
  }

  async function handleCustomBackgroundUpload(
    file: File,
    updateActiveBriefImmediately = false
  ) {
    setError(null);
    setUploadingBg(true);
    try {
      const url = await uploadFileToServer(file, "koc");
      const label = `Bối cảnh riêng (${getScenarioMeta(scenario).label})`;
      if (updateActiveBriefImmediately && activeBrief) {
        await handleUpdateBriefBackground(url, label);
      } else {
        setBackgroundImageUrl(url);
        setBackgroundLabel(label);
        showToast("Đã tải ảnh bối cảnh riêng thành công!");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload ảnh bối cảnh thất bại.");
    } finally {
      setUploadingBg(false);
    }
  }

  async function handleUpdateBriefBackground(
    nextUrl: string | null,
    nextLabel: string | null
  ) {
    if (!activeBrief) return;
    setError(null);
    try {
      const res = await fetch(`/api/products/${productId}/brief`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          briefId: activeBrief.id,
          backgroundImageUrl: nextUrl,
          backgroundLabel: nextLabel,
        }),
      });
      const json = (await res.json()) as { brief?: VideoBrief; error?: string };
      if (!res.ok || !json.brief) {
        throw new Error(json.error || "Cập nhật ảnh nền thất bại.");
      }
      setData((prev) =>
        prev
          ? {
              ...prev,
              briefs: prev.briefs.map((b) =>
                b.id === json.brief!.id ? json.brief! : b
              ),
            }
          : prev
      );
      showToast(
        nextUrl
          ? `Đã khóa ảnh nền: ${nextLabel || "Ảnh nền tùy chỉnh"}`
          : "Đã chuyển sang chế độ AI tự dựng bối cảnh!"
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi đổi ảnh nền.");
    }
  }

  function applyViralPlaybook(pb: ViralPlaybookMeta) {
    if (playbookId === pb.id) {
      setPlaybookId(null);
      showToast("Đã bỏ chọn Viral Playbook (tự do theo 3 trục).");
      return;
    }
    setPlaybookId(pb.id);
    setFormat(pb.defaultFormat);
    setScenario(pb.defaultScenario);
    setCreativeStyleId(pb.defaultStyle);
    if (pb.defaultScenario === "koc_home" && data?.koc?.homeBackgrounds?.length) {
      setBackgroundImageUrl(data.koc.homeBackgrounds[0].imageUrl);
      setBackgroundLabel(data.koc.homeBackgrounds[0].name);
    } else if (pb.defaultScenario !== "koc_home") {
      setBackgroundImageUrl(null);
      setBackgroundLabel(null);
    }
    showToast(`Đã áp dụng Playbook: ${pb.label}`);
  }

  async function handleGenerateBrief() {
    setError(null);
    setGeneratingBrief(true);
    try {
      const res = await fetch(`/api/products/${productId}/brief`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          format,
          scenario,
          backgroundImageUrl,
          backgroundLabel,
          creativeStyleId,
          playbookId,
          customNotes,
        }),
      });
      const json = (await res.json()) as {
        brief?: VideoBrief;
        videoAsset?: VideoAsset;
        error?: string;
      };
      if (!res.ok || !json.brief) {
        throw new Error(json.error || "Tạo Video Brief thất bại.");
      }
      setData((prev) =>
        prev
          ? {
              ...prev,
              briefs: [json.brief!, ...prev.briefs],
              videoAssets: json.videoAsset
                ? [json.videoAsset, ...prev.videoAssets]
                : prev.videoAssets,
            }
          : prev
      );
      setSelectedBriefId(json.brief.id);
      showToast("Creative Director đã tạo Video Brief & Storyboard!");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi Agent 03.");
    } finally {
      setGeneratingBrief(false);
    }
  }

  async function handleSaveBriefEdits(nextStatus?: "draft" | "approved") {
    if (!activeBrief || !editBrief) return;
    setSavingBrief(true);
    setError(null);
    try {
      const res = await fetch(`/api/products/${productId}/brief`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          briefId: activeBrief.id,
          ...editBrief,
          ...(nextStatus ? { status: nextStatus } : {}),
        }),
      });
      const json = (await res.json()) as { brief?: VideoBrief; error?: string };
      if (!res.ok || !json.brief) {
        throw new Error(json.error || "Lưu Brief thất bại.");
      }
      setData((prev) =>
        prev
          ? {
              ...prev,
              briefs: prev.briefs.map((b) =>
                b.id === json.brief!.id ? json.brief! : b
              ),
            }
          : prev
      );
      showToast(
        nextStatus === "approved"
          ? "Đã duyệt Kịch bản & Storyboard!"
          : "Đã lưu chỉnh sửa Video Brief!"
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi lưu Brief.");
    } finally {
      setSavingBrief(false);
    }
  }

  function handleSyncSceneVoicesToScript() {
    if (!editBrief) return;
    const joined = editBrief.scenes
      .map((s) => (s.voice || "").trim())
      .filter(Boolean)
      .join(" ");
    if (!joined) {
      showToast("Các phân cảnh chưa có lời thoại riêng để ghép.");
      return;
    }
    setEditBrief({ ...editBrief, voiceoverScript: joined });
    showToast("Đã đồng bộ lời thoại từ các phân cảnh vào Voiceover tổng!");
  }

  // --- Stage 03: Image Studio ---
  async function handleMasterTryOn(
    action: "generate" | "manual" | "qa" | "select_history" | "approve_images",
    payload?: File | string | boolean
  ) {
    if (!activeBrief) return;
    setError(null);
    setTryOnLoading(true);
    try {
      let imageUrl: string | undefined;
      let approved: boolean | undefined;

      if (action === "manual" && payload instanceof File) {
        imageUrl = await uploadFileToServer(payload, "tryon");
      } else if (action === "select_history" && typeof payload === "string") {
        imageUrl = payload;
      } else if (action === "approve_images") {
        approved = typeof payload === "boolean" ? payload : true;
      }

      const res = await fetch("/api/producer/tryon", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          briefId: activeBrief.id,
          action,
          imageUrl,
          approved,
          ...(action === "generate" && tryOnFeedbackNote.trim()
            ? { regenerationNotes: tryOnFeedbackNote.trim() }
            : {}),
        }),
      });
      const json = (await res.json()) as {
        videoAsset?: VideoAsset;
        error?: string;
      };
      if (!res.ok || !json.videoAsset) {
        throw new Error(json.error || "Thao tác Try-on thất bại.");
      }
      upsertAssetInState(json.videoAsset);

      if (action === "generate" || action === "manual") {
        if (action === "generate") setTryOnFeedbackNote("");
        showToast("Đã lưu ảnh Try-on! Đang chạy AI Vision QA chấm điểm...");
        // Step 2: Independent QA request to avoid 60s Vercel Hobby timeout
        try {
          const qaRes = await fetch("/api/producer/tryon", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              briefId: activeBrief.id,
              action: "qa",
            }),
          });
          const qaJson = (await qaRes.json()) as {
            videoAsset?: VideoAsset;
            error?: string;
          };
          if (qaRes.ok && qaJson.videoAsset) {
            upsertAssetInState(qaJson.videoAsset);
            showToast("Đã hoàn tất ảnh Master Try-on & chấm điểm AI QA!");
          } else {
            showToast(
              "Đã lưu ảnh Try-on (bạn có thể bấm Chấm lại QA nếu cần)."
            );
          }
        } catch {
          showToast(
            "Đã lưu ảnh Try-on (AI QA đang bận, bạn có thể bấm Chấm lại QA)."
          );
        }
      } else {
        showToast(
          action === "qa"
            ? "Đã chấm điểm QA độ khớp sản phẩm!"
            : action === "select_history"
              ? "Đã khôi phục phiên bản ảnh Try-on trước đó!"
              : approved
                ? "Đã duyệt Bộ Ảnh! Video Studio (Bước 04) đã mở khóa."
                : "Đã bỏ duyệt ảnh để chỉnh sửa lại."
        );
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi Image Studio.");
    } finally {
      setTryOnLoading(false);
    }
  }

  async function handleGenerateAngle(sceneNumber: number, manualFile?: File) {
    if (!activeBrief) return;
    setError(null);
    setAngleLoadingScene(sceneNumber);
    try {
      let manualImageUrl: string | undefined;
      if (manualFile) {
        manualImageUrl = await uploadFileToServer(manualFile, "angles");
      }
      const res = await fetch("/api/producer/angle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          briefId: activeBrief.id,
          sceneNumber,
          manualImageUrl,
        }),
      });
      const json = (await res.json()) as {
        videoAsset?: VideoAsset;
        error?: string;
      };
      if (!res.ok || !json.videoAsset) {
        throw new Error(json.error || "Tạo góc quay thất bại.");
      }
      upsertAssetInState(json.videoAsset);
      showToast(`Đã có ảnh góc quay cho Cảnh ${sceneNumber}!`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi tạo ảnh góc quay.");
    } finally {
      setAngleLoadingScene(null);
    }
  }

  // --- Stage 04: Video Studio ---
  async function handleStartVeo(sceneNumber: number) {
    if (!activeBrief) return;
    setError(null);
    setVeoStartingScene(sceneNumber);
    try {
      const res = await fetch("/api/producer/veo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          briefId: activeBrief.id,
          sceneNumber,
          action: "start",
        }),
      });
      const json = (await res.json()) as {
        videoAsset?: VideoAsset;
        error?: string;
      };
      if (!res.ok || !json.videoAsset) {
        throw new Error(json.error || "Gọi Veo 3 API thất bại.");
      }
      upsertAssetInState(json.videoAsset);
      showToast(
        `Đã gửi Cảnh ${sceneNumber} lên Veo 3! Hệ thống đang tự kiểm tra tiến độ...`
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi gọi Veo 3 API.");
    } finally {
      setVeoStartingScene(null);
    }
  }

  async function handleUploadProVideo(sceneNumber: number, file: File) {
    if (!activeBrief) return;
    setError(null);
    setUploadingScene(sceneNumber);
    try {
      const videoUrl = await uploadFileToServer(file, "videos");
      const res = await fetch("/api/producer/veo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          briefId: activeBrief.id,
          sceneNumber,
          action: "upload_pro",
          videoUrl,
        }),
      });
      const json = (await res.json()) as {
        videoAsset?: VideoAsset;
        error?: string;
      };
      if (!res.ok || !json.videoAsset) {
        throw new Error(json.error || "Lưu video thất bại.");
      }
      upsertAssetInState(json.videoAsset);
      showToast(`Đã lưu clip Google Pro cho Cảnh ${sceneNumber}!`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi upload video Pro.");
    } finally {
      setUploadingScene(null);
    }
  }

  async function handleDeleteSceneVideo(sceneNumber: number) {
    if (!activeBrief) return;
    setError(null);
    try {
      const res = await fetch("/api/producer/veo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          briefId: activeBrief.id,
          sceneNumber,
          action: "delete_video",
        }),
      });
      const json = (await res.json()) as {
        videoAsset?: VideoAsset;
        error?: string;
      };
      if (!res.ok || !json.videoAsset) {
        throw new Error(json.error || "Xóa clip thất bại.");
      }
      upsertAssetInState(json.videoAsset);
      showToast(`Đã xóa video Cảnh ${sceneNumber} khỏi lưu trữ.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi xóa video.");
    }
  }

  // --- Stage 05: Social Content ---
  async function handleGenerateSocial() {
    setError(null);
    setGeneratingSocial(true);
    try {
      const res = await fetch(`/api/products/${productId}/social`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ briefId: activeBrief?.id }),
      });
      const json = (await res.json()) as {
        socialPost?: SocialPost;
        error?: string;
      };
      if (!res.ok || !json.socialPost) {
        throw new Error(json.error || "Tạo content thất bại.");
      }
      setData((prev) =>
        prev
          ? { ...prev, socialPosts: [json.socialPost!, ...prev.socialPosts] }
          : prev
      );
      showToast("Social Writer đã tạo xong content TikTok & Facebook!");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi Agent 05.");
    } finally {
      setGeneratingSocial(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24 text-sm text-zinc-500">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Đang mở Production Studio...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
        {error || "Không tìm thấy sản phẩm."}
      </div>
    );
  }

  const { product, koc, briefs, socialPosts } = data;
  const readyStitchScenes =
    activeBrief && activeAsset
      ? activeBrief.scenes
          .map((scene, idx) => {
            const sa = activeAsset.sceneAssets.find(
              (a) => a.sceneNumber === scene.sceneNumber
            );
            if (!sa?.videoUrl) return null;
            return {
              sceneNumber: scene.sceneNumber,
              title: scene.title,
              videoUrl: sa.videoUrl,
              defaultText:
                scene.onScreenText ||
                (idx === 0 ? activeBrief.hook3s : ""),
            };
          })
          .filter(
            (
              x
            ): x is {
              sceneNumber: number;
              title: string;
              videoUrl: string;
              defaultText: string;
            } => Boolean(x)
          )
      : [];

  return (
    <div className="space-y-6">
      {toast && (
        <div className="fixed right-5 bottom-5 z-50 flex items-center gap-2 rounded-xl bg-zinc-900 px-4 py-3 text-xs font-medium text-white shadow-lg">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          <span>{toast}</span>
        </div>
      )}

      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="rounded-xl border border-stone-200 bg-white p-2 text-zinc-600 hover:bg-stone-100"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-zinc-900">
              {product.name}
            </h1>
            <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500">
              <span>
                {product.category === "dress"
                  ? "Váy / Đầm"
                  : product.category === "footwear"
                    ? "Giày dép"
                    : "Quần áo"}
              </span>
              {product.price && (
                <>
                  <span>·</span>
                  <span className="font-semibold text-zinc-800">
                    {product.price}
                  </span>
                </>
              )}
              {koc ? (
                <>
                  <span>·</span>
                  <span className="font-medium text-emerald-700">
                    KOC khóa: {koc.name}
                  </span>
                </>
              ) : (
                <>
                  <span>·</span>
                  <Link href="/koc" className="text-amber-600 underline">
                    Chưa khóa KOC cố định
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* 5-Stage Visual Production Pipeline Stepper */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
        {[
          {
            id: "analyst" as const,
            step: "01",
            label: "Product Spec",
            sub: product.specApproved ? "Đã xác nhận Spec" : "Chờ xác nhận Spec",
            done: Boolean(product.specApproved),
            icon: ShieldCheck,
          },
          {
            id: "director" as const,
            step: "02",
            label: "Creative Studio",
            sub:
              activeBrief?.status === "approved"
                ? "Kịch bản đã duyệt"
                : briefs.length > 0
                  ? "Kịch bản nháp"
                  : "Chưa tạo Brief",
            done: activeBrief?.status === "approved",
            icon: Sparkles,
          },
          {
            id: "images" as const,
            step: "03",
            label: "Image Studio",
            sub: activeAsset?.imagesApproved
              ? "Bộ ảnh đã duyệt"
              : activeAsset?.masterTryOnImageUrl
                ? "Chờ duyệt ảnh"
                : "Try-on & Góc quay",
            done: Boolean(activeAsset?.imagesApproved),
            icon: ImageIcon,
          },
          {
            id: "video" as const,
            step: "04",
            label: "Video Studio",
            sub: activeAsset?.finalMp4Url
              ? "MP4 9:16 xong"
              : `${readyStitchScenes.length} clip sẵn sàng`,
            done: Boolean(activeAsset?.finalMp4Url),
            icon: Film,
          },
          {
            id: "social" as const,
            step: "05",
            label: "Social & Export",
            sub:
              socialPosts.length > 0
                ? `${socialPosts.length} bộ bài đăng`
                : "TikTok & Facebook",
            done: socialPosts.length > 0,
            icon: Megaphone,
          },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "flex items-center gap-2.5 rounded-2xl border px-3 py-3 text-left transition-all",
                active
                  ? "border-zinc-900 bg-[#141418] text-white shadow-md shadow-zinc-900/10"
                  : "border-stone-200/90 bg-white text-zinc-700 hover:border-stone-300 hover:bg-stone-50"
              )}
            >
              <div
                className={cn(
                  "flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-xs font-bold",
                  active
                    ? "bg-gradient-to-br from-rose-500 to-violet-600 text-white"
                    : tab.done
                      ? "border border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "bg-stone-100 text-stone-500"
                )}
              >
                {tab.done && !active ? (
                  <Check className="h-4 w-4" />
                ) : (
                  <Icon className="h-4 w-4" />
                )}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1 text-xs font-bold truncate">
                  <span className={active ? "text-rose-300" : "text-stone-400"}>
                    {tab.step}
                  </span>
                  <span className="truncate">{tab.label}</span>
                </div>
                <div
                  className={cn(
                    "truncate text-[10px]",
                    active ? "text-zinc-400" : "text-stone-500"
                  )}
                >
                  {tab.sub}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* ================= STAGE 01: PRODUCT SPEC (AGENT 02) ================= */}
      {activeTab === "analyst" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-4">
            <div className="studio-card p-4">
              <div className="mb-3 text-xs font-semibold uppercase tracking-wide text-stone-500">
                Ảnh sản phẩm gốc ({product.imageUrls.length})
              </div>
              <div className="grid grid-cols-2 gap-2">
                {product.imageUrls.map((url, idx) => (
                  <img
                    key={url}
                    src={url}
                    alt={`Original ${idx + 1}`}
                    className={cn(
                      "w-full rounded-xl border border-stone-100 object-cover",
                      idx === 0 ? "col-span-2 aspect-[4/5]" : "aspect-square"
                    )}
                  />
                ))}
              </div>
              <button
                type="button"
                disabled={analyzing}
                onClick={handleReanalyze}
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 hover:bg-stone-50"
              >
                {analyzing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                <span>Phân tích lại bằng Gemini Vision</span>
              </button>
            </div>
          </div>

          <div className="space-y-5 lg:col-span-2">
            {product.analysis ? (
              <>
                <div className="studio-card space-y-4 p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <h2 className="text-base font-bold text-zinc-900">
                        Product Specification &amp; Fidelity Lock
                      </h2>
                      <span
                        className={cn(
                          "rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                          product.specApproved
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-amber-100 text-amber-800"
                        )}
                      >
                        {product.specApproved ? "Đã xác nhận Spec" : "Chờ xác nhận"}
                      </span>
                    </div>
                    <span className="rounded-full bg-stone-100 px-2.5 py-1 text-xs font-semibold text-zinc-700">
                      {product.analysis.garmentType}
                    </span>
                  </div>
                  <p className="text-sm leading-relaxed text-zinc-700">
                    {product.analysis.summary}
                  </p>

                  <div className="grid gap-4 pt-2 sm:grid-cols-2">
                    <div className="rounded-xl bg-stone-50 p-3.5">
                      <div className="text-[11px] font-semibold uppercase text-stone-500">
                        Chất liệu &amp; Phom dáng
                      </div>
                      <p className="mt-1 text-xs text-zinc-800">
                        <strong>Chất liệu:</strong> {product.analysis.materialEstimate}
                      </p>
                      <p className="mt-1 text-xs text-zinc-800">
                        <strong>Phom dáng:</strong> {product.analysis.silhouetteAndFit}
                      </p>
                      {product.analysis.colorPalette.length > 0 && (
                        <p className="mt-1 text-xs text-zinc-800">
                          <strong>Bảng màu:</strong>{" "}
                          {product.analysis.colorPalette.join(", ")}
                        </p>
                      )}
                    </div>
                    <div className="rounded-xl bg-stone-50 p-3.5">
                      <div className="text-[11px] font-semibold uppercase text-stone-500">
                        Phân khúc giá &amp; Khách hàng
                      </div>
                      <p className="mt-1 text-xs text-zinc-800">
                        <strong>Giá:</strong> {product.analysis.priceSegment}
                      </p>
                      <p className="mt-1 text-xs text-zinc-800">
                        <strong>Tệp khách:</strong> {product.analysis.targetAudience}
                      </p>
                    </div>
                  </div>

                  {/* Editable Pattern & Design Lock */}
                  <div className="space-y-2.5 rounded-xl border border-amber-200 bg-amber-50/70 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-amber-950">
                        <ShieldCheck className="h-4 w-4 text-amber-600" />
                        Thuộc tính BẮT BUỘC KHÓA (mỗi dòng 1 chi tiết: màu, họa tiết, cổ/tay, đường may, logo...)
                      </div>
                      <button
                        type="button"
                        disabled={savingSpec}
                        onClick={() => handleSaveProductSpec()}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-50 disabled:opacity-50"
                      >
                        <Save className="h-3 w-3" />
                        <span>Lưu nháp</span>
                      </button>
                    </div>
                    <textarea
                      rows={4}
                      value={editPatternLock}
                      onChange={(e) => setEditPatternLock(e.target.value)}
                      className="w-full rounded-lg border border-amber-200 bg-white p-2.5 text-xs leading-relaxed text-zinc-800 focus:border-amber-500 focus:outline-none"
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <div className="text-xs font-semibold text-zinc-900">
                        USP nổi bật
                      </div>
                      <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-zinc-700">
                        {product.analysis.usp.map((u, i) => (
                          <li key={i}>{u}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-zinc-900">
                        Phong cách đề xuất
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {product.analysis.recommendedAesthetics.map((a) => (
                          <span
                            key={a}
                            className="rounded-lg bg-violet-50 px-2.5 py-1 text-xs font-medium text-violet-700"
                          >
                            {a}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5 rounded-xl border border-stone-200 bg-stone-50 p-3.5">
                    <div className="text-[11px] font-semibold uppercase text-stone-500">
                      English Product Lock Prompt (Chèn cứng vào mọi prompt ảnh &amp; Veo 3)
                    </div>
                    <textarea
                      rows={3}
                      value={editEnglishLock}
                      onChange={(e) => setEditEnglishLock(e.target.value)}
                      className="w-full rounded-lg border border-stone-200 bg-white p-2 font-mono text-xs leading-relaxed text-zinc-700"
                    />
                  </div>

                  {/* Approval Gate 1 */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 pt-4">
                    <span className="text-xs text-stone-500">
                      Kiểm tra kỹ thuộc tính khóa trước khi xác nhận sang Creative Studio.
                    </span>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={savingSpec}
                        onClick={async () => {
                          await handleSaveProductSpec(true);
                          setActiveTab("director");
                        }}
                        className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        <span>
                          {product.specApproved
                            ? "Đã xác nhận Spec → Sang Creative Studio"
                            : "Xác nhận Product Spec & Tiếp tục"}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <div className="studio-card border-dashed p-12 text-center text-sm text-stone-500">
                Sản phẩm chưa được phân tích. Hãy bấm nút &ldquo;Phân tích lại bằng Gemini Vision&rdquo;.
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================= STAGE 02: CREATIVE STUDIO (AGENT 03) ================= */}
      {activeTab === "director" && (
        <div className="space-y-6">
          {/* ZONE 1: AI Recommended Concept Combos */}
          <div className="studio-card space-y-4 p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-zinc-900">
                  Khu vực 1 — AI đề xuất Concept phù hợp nhất cho sản phẩm này
                </h2>
                <p className="mt-0.5 text-xs text-stone-500">
                  Bấm 1 click vào thẻ gợi ý để điền nhanh cả 3 trục (Format × Bối cảnh × Phong cách) bên dưới.
                </p>
              </div>
              {(!product.analysis?.recommendedConcepts ||
                product.analysis.recommendedConcepts.length === 0) && (
                <button
                  type="button"
                  disabled={analyzing}
                  onClick={handleReanalyze}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-stone-50"
                >
                  {analyzing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  <span>Chạy lại Agent 02 để nhận 3 gợi ý AI</span>
                </button>
              )}
            </div>

            {product.analysis?.recommendedConcepts &&
            product.analysis.recommendedConcepts.length > 0 ? (
              <div className="grid gap-3.5 md:grid-cols-3">
                {product.analysis.recommendedConcepts.map((rec, idx) => {
                  const isSelected =
                    format === rec.format &&
                    scenario === rec.scenario &&
                    creativeStyleId === rec.creativeStyle;
                  const fLabel =
                    VIDEO_FORMATS.find((f) => f.id === rec.format)?.label ||
                    rec.format;
                  const sLabel = getScenarioMeta(rec.scenario).label;
                  const stLabel = getCreativeStyleMeta(rec.creativeStyle).label;

                  return (
                    <button
                      key={`${rec.format}-${rec.scenario}-${rec.creativeStyle}-${idx}`}
                      type="button"
                      onClick={() => applyRecommendedConcept(rec)}
                      className={cn(
                        "flex flex-col justify-between rounded-2xl border p-4 text-left transition-all",
                        isSelected
                          ? "border-rose-500 bg-rose-50/40 ring-2 ring-rose-200/80 shadow-xs"
                          : "border-stone-200 bg-stone-50/50 hover:border-stone-400 hover:bg-white"
                      )}
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={cn(
                              "rounded-full px-2 py-0.5 text-[10px] font-bold",
                              idx === 0
                                ? "bg-rose-600 text-white"
                                : "bg-zinc-900 text-white"
                            )}
                          >
                            {idx === 0
                              ? `Đề xuất #1 · ${rec.matchScore}%`
                              : `Gợi ý #${idx + 1} · ${rec.matchScore}%`}
                          </span>
                          {isSelected && (
                            <span className="text-[11px] font-bold text-rose-600">
                              Đang chọn
                            </span>
                          )}
                        </div>

                        <div className="text-sm font-bold text-zinc-900">
                          {rec.title}
                        </div>

                        <div className="flex flex-wrap gap-1 text-[10px] font-semibold">
                          <span className="rounded bg-white px-2 py-0.5 border border-stone-200 text-zinc-700">
                            {fLabel}
                          </span>
                          <span className="rounded bg-amber-50 px-2 py-0.5 border border-amber-200 text-amber-800">
                            {sLabel}
                          </span>
                          <span className="rounded bg-violet-50 px-2 py-0.5 border border-violet-200 text-violet-700">
                            {stLabel}
                          </span>
                        </div>

                        <p className="text-xs leading-relaxed text-stone-600">
                          {rec.reason}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-stone-200 bg-stone-50 p-4 text-xs text-stone-500">
                Sản phẩm này được phân tích trước khi có tính năng AI đề xuất 3 Concept. Bạn có thể bấm nút bên trên để lấy 3 gợi ý AI, hoặc tự phối 3 trục bên dưới ngay.
              </div>
            )}
          </div>

          {/* ZONE 1B: 6 Battle-Tested Viral Playbook Templates */}
          <div className="studio-card space-y-4 p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-zinc-900">
                  Khuôn mẫu Viral Playbook (6 công thức thực chiến từ video mẫu)
                </h2>
                <p className="mt-0.5 text-xs text-stone-500">
                  Chọn 1 công thức để Agent 03 bám sát đúng cấu trúc Hook, nhịp cắt cảnh và góc máy từ bộ video viral của bạn (bấm lại để bỏ chọn).
                </p>
              </div>
              {playbookId && (
                <button
                  type="button"
                  onClick={() => setPlaybookId(null)}
                  className="text-xs font-medium text-stone-500 underline hover:text-zinc-900"
                >
                  Bỏ chọn Playbook
                </button>
              )}
            </div>

            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {VIRAL_PLAYBOOKS.map((pb) => {
                const active = playbookId === pb.id;
                return (
                  <button
                    key={pb.id}
                    type="button"
                    onClick={() => applyViralPlaybook(pb)}
                    className={cn(
                      "flex flex-col justify-between rounded-2xl border p-4 text-left transition-all",
                      active
                        ? "border-rose-500 bg-rose-50/50 ring-2 ring-rose-200 shadow-xs"
                        : "border-stone-200 bg-stone-50/40 hover:border-stone-400 hover:bg-white"
                    )}
                  >
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="rounded-md bg-zinc-900 px-2 py-0.5 text-[10px] font-bold text-white">
                          {pb.targetTag}
                        </span>
                        <span
                          className={cn(
                            "rounded-md px-2 py-0.5 text-[10px] font-semibold",
                            pb.audioType === "voiceover"
                              ? "bg-violet-100 text-violet-800"
                              : pb.audioType === "pure_visual"
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-amber-100 text-amber-800"
                          )}
                        >
                          {pb.audioType === "voiceover"
                            ? `Voiceover · ${pb.durationSec}s`
                            : pb.audioType === "pure_visual"
                              ? `Thuần Visual · ${pb.durationSec}s`
                              : `Nhạc + Text · ${pb.durationSec}s`}
                        </span>
                      </div>
                      <div className="text-sm font-bold text-zinc-900">
                        {pb.label}
                      </div>
                      <p className="text-xs leading-relaxed text-stone-600">
                        {pb.summary}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* ZONE 2: Composable 3-Axis Selector (Format x Scenario x Creative Style) */}
          <div className="studio-card space-y-5 p-6">
            <div>
              <h2 className="text-base font-bold text-zinc-900">
                Khu vực 2 — Tự cấu hình 3 trục độc lập (Format × Bối cảnh × Phong cách)
              </h2>
              <p className="mt-0.5 text-xs text-stone-500">
                Bối cảnh bạn chọn sẽ được khóa cứng ánh sáng &amp; phông nền nhất quán cho cả ảnh Master Try-on, góc quay và Veo 3 (tránh lệch màu sản phẩm).
              </p>
            </div>

            {/* Axis A: Content Format */}
            <div className="space-y-2">
              <div className="text-xs font-bold uppercase tracking-wide text-stone-500">
                Nhóm A · Hình thức nội dung (Content Format)
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {VIDEO_FORMATS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFormat(f.id)}
                    className={cn(
                      "flex flex-col rounded-xl border p-3.5 text-left transition-all",
                      format === f.id
                        ? "border-zinc-900 bg-[#141418] text-white shadow-xs"
                        : "border-stone-200 bg-stone-50/70 text-zinc-800 hover:border-stone-400"
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold">{f.label}</span>
                      <span
                        className={cn(
                          "rounded-md px-1.5 py-0.5 text-[10px] font-medium",
                          format === f.id
                            ? "bg-white/20 text-white"
                            : "bg-stone-200 text-zinc-700"
                        )}
                      >
                        {f.durationRange}
                      </span>
                    </div>
                    <p
                      className={cn(
                        "mt-2 text-xs leading-relaxed",
                        format === f.id ? "text-zinc-300" : "text-stone-500"
                      )}
                    >
                      {f.description}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            {/* Axis B: Lifestyle Scenario */}
            <div className="space-y-3">
              <div className="text-xs font-bold uppercase tracking-wide text-stone-500">
                Nhóm B · Bối cảnh sử dụng (Lifestyle Scenario — Khóa ánh sáng nhất quán)
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
                {VIDEO_SCENARIOS.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setScenario(s.id);
                      if (
                        s.id === "koc_home" &&
                        !backgroundImageUrl &&
                        koc?.homeBackgrounds?.length
                      ) {
                        setBackgroundImageUrl(koc.homeBackgrounds[0].imageUrl);
                        setBackgroundLabel(koc.homeBackgrounds[0].name);
                      }
                    }}
                    className={cn(
                      "rounded-xl border p-3 text-left transition-all",
                      scenario === s.id
                        ? "border-amber-500 bg-amber-50 text-amber-950 ring-1 ring-amber-400"
                        : "border-stone-200 bg-white text-zinc-800 hover:border-stone-400"
                    )}
                  >
                    <div className="text-xs font-bold">{s.label}</div>
                    <div className="mt-0.5 text-[10px] text-stone-500">
                      {s.subtitle}
                    </div>
                  </button>
                ))}
              </div>

              {/* Background Reference Photo Picker (KOC Fixed Rooms + Custom Cafe/Outdoor Upload) */}
              <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-zinc-800">
                    Ảnh nền khóa Background (Khuyên dùng phòng cố định của KOC hoặc upload ảnh quán cafe / phố riêng)
                  </div>
                  {backgroundImageUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setBackgroundImageUrl(null);
                        setBackgroundLabel(null);
                      }}
                      className="text-[11px] font-medium text-stone-500 hover:text-zinc-900 underline"
                    >
                      Bỏ ảnh nền (để AI tự vẽ)
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  {/* Fixed KOC Home Rooms */}
                  {(koc?.homeBackgrounds ?? []).map((bg) => {
                    const selected = backgroundImageUrl === bg.imageUrl;
                    return (
                      <button
                        key={bg.id}
                        type="button"
                        onClick={() => {
                          setScenario("koc_home");
                          setBackgroundImageUrl(bg.imageUrl);
                          setBackgroundLabel(bg.name);
                        }}
                        className={cn(
                          "flex items-center gap-2 rounded-xl border p-1.5 pr-3 text-left transition-all",
                          selected
                            ? "border-rose-500 bg-rose-50 ring-1 ring-rose-300"
                            : "border-stone-200 bg-white hover:border-stone-400"
                        )}
                      >
                        <img
                          src={bg.imageUrl}
                          alt={bg.name}
                          className="h-11 w-8 rounded-lg object-cover"
                        />
                        <div>
                          <div className="text-[11px] font-bold text-zinc-900">
                            {bg.name}
                          </div>
                          <div className="text-[10px] text-stone-500">
                            Phòng cố định KOC
                          </div>
                        </div>
                      </button>
                    );
                  })}

                  {/* Show custom uploaded background preview if not one of KOC home backgrounds */}
                  {backgroundImageUrl &&
                    !(koc?.homeBackgrounds ?? []).some(
                      (b) => b.imageUrl === backgroundImageUrl
                    ) && (
                      <div className="flex items-center gap-2 rounded-xl border border-rose-500 bg-rose-50 p-1.5 pr-3 ring-1 ring-rose-300">
                        <img
                          src={backgroundImageUrl}
                          alt="Custom Background"
                          className="h-11 w-8 rounded-lg object-cover"
                        />
                        <div>
                          <div className="text-[11px] font-bold text-zinc-900">
                            {backgroundLabel || "Ảnh bối cảnh riêng"}
                          </div>
                          <div className="text-[10px] text-rose-700">
                            Đang khóa nền riêng
                          </div>
                        </div>
                      </div>
                    )}

                  {/* Upload custom background for Cafe / Street / Travel */}
                  <label className="inline-flex h-14 cursor-pointer items-center gap-1.5 rounded-xl border border-dashed border-stone-300 bg-white px-3.5 text-xs font-medium text-zinc-700 hover:border-stone-500 hover:bg-stone-50">
                    {uploadingBg ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Upload className="h-4 w-4 text-stone-400" />
                    )}
                    <span>+ Upload ảnh nền riêng (Cafe / Phố...)</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleCustomBackgroundUpload(f, false);
                      }}
                    />
                  </label>

                  {(koc?.homeBackgrounds?.length ?? 0) === 0 && (
                    <Link
                      href="/koc"
                      className="text-[11px] font-medium text-violet-700 underline"
                    >
                      Chưa có ảnh phòng KOC? Thêm trong mục KOC Cố định →
                    </Link>
                  )}
                </div>
              </div>
            </div>

            {/* Axis C: Creative Style */}
            <div className="space-y-2">
              <div className="text-xs font-bold uppercase tracking-wide text-stone-500">
                Nhóm C · Phong cách thể hiện (Creative Style · Motion an toàn mức LOW)
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {CREATIVE_STYLES.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setCreativeStyleId(st.id)}
                    className={cn(
                      "rounded-xl border p-3 text-left transition-all",
                      creativeStyleId === st.id
                        ? "border-violet-600 bg-violet-50 text-violet-950 ring-1 ring-violet-400"
                        : "border-stone-200 bg-white text-zinc-800 hover:border-stone-400"
                    )}
                  >
                    <div className="text-xs font-bold">{st.label}</div>
                    <div className="mt-0.5 text-[11px] text-stone-500">
                      {st.description}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-700">
                Ghi chú thêm cho Creative Director (tùy chọn)
              </label>
              <input
                type="text"
                value={customNotes}
                onChange={(e) => setCustomNotes(e.target.value)}
                placeholder="VD: Nhấn mạnh độ rủ của tà váy và chi tiết cổ vuông, không cần quá nhiều text..."
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs focus:border-zinc-900 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 pt-4">
              {briefs.length > 0 ? (
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-stone-500">Brief đã tạo:</span>
                  <select
                    value={activeBrief?.id ?? ""}
                    onChange={(e) => setSelectedBriefId(Number(e.target.value))}
                    className="rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-medium"
                  >
                    {briefs.map((b) => (
                      <option key={b.id} value={b.id}>
                        #{b.id} · {b.format} · {getScenarioMeta(b.scenario).label} ·{" "}
                        {b.aestheticStyle} (
                        {b.status === "approved" ? "Đã duyệt" : "Nháp"})
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="text-xs text-stone-500">
                  Đang chọn:{" "}
                  <strong className="text-zinc-900">
                    {VIDEO_FORMATS.find((f) => f.id === format)?.label} +{" "}
                    {getScenarioMeta(scenario).label} +{" "}
                    {getCreativeStyleMeta(creativeStyleId).label}
                  </strong>
                </div>
              )}

              <button
                type="button"
                disabled={generatingBrief || !koc}
                onClick={handleGenerateBrief}
                className="btn-ai-magic ml-auto inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold disabled:opacity-50"
              >
                {generatingBrief ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Đang sinh Brief &amp; Storyboard...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    <span>Chọn Concept này &amp; Tạo Kịch bản</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {activeBrief && editBrief && (
            <div className="studio-card space-y-5 p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 pb-4">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-bold text-zinc-900">
                    Brief #{activeBrief.id} ·{" "}
                    {VIDEO_FORMATS.find((f) => f.id === activeBrief.format)?.label}
                  </h3>
                  <span
                    className={cn(
                      "rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                      activeBrief.status === "approved"
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-amber-100 text-amber-800"
                    )}
                  >
                    {activeBrief.status === "approved"
                      ? "Đã duyệt Kịch bản"
                      : "Bản nháp"}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={savingBrief}
                    onClick={() => handleSaveBriefEdits()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-800 hover:bg-stone-50"
                  >
                    {savingBrief ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    <span>Lưu nháp</span>
                  </button>
                  <button
                    type="button"
                    disabled={savingBrief}
                    onClick={async () => {
                      await handleSaveBriefEdits("approved");
                      setActiveTab("images");
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>
                      {activeBrief.status === "approved"
                        ? "Đã duyệt → Sang Image Studio"
                        : "Duyệt Kịch bản & Sang Image Studio"}
                    </span>
                  </button>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-stone-600">
                    1. Phong cách video (Aesthetic)
                  </label>
                  <input
                    type="text"
                    value={editBrief.aestheticStyle}
                    onChange={(e) =>
                      setEditBrief({
                        ...editBrief,
                        aestheticStyle: e.target.value,
                      })
                    }
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-stone-600">
                    2. Đối tượng khách hàng mục tiêu
                  </label>
                  <input
                    type="text"
                    value={editBrief.targetAudience}
                    onChange={(e) =>
                      setEditBrief({
                        ...editBrief,
                        targetAudience: e.target.value,
                      })
                    }
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-600">
                  3. Concept video tổng thể
                </label>
                <textarea
                  rows={2}
                  value={editBrief.conceptSummary}
                  onChange={(e) =>
                    setEditBrief({
                      ...editBrief,
                      conceptSummary: e.target.value,
                    })
                  }
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-stone-600">
                    4. Hook 3 giây đầu
                  </label>
                  <input
                    type="text"
                    value={editBrief.hook3s}
                    onChange={(e) =>
                      setEditBrief({ ...editBrief, hook3s: e.target.value })
                    }
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-stone-600">
                    8. CTA dẫn về sản phẩm
                  </label>
                  <input
                    type="text"
                    value={editBrief.cta}
                    onChange={(e) =>
                      setEditBrief({ ...editBrief, cta: e.target.value })
                    }
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              {/* Voiceover Script */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-violet-700">
                    Lời thoại Voiceover tổng (dùng tạo giọng KOC ở Bước 04)
                  </label>
                  <button
                    type="button"
                    onClick={handleSyncSceneVoicesToScript}
                    className="text-[11px] font-semibold text-violet-600 hover:underline"
                  >
                    Ghép tự động từ lời thoại các cảnh bên dưới
                  </button>
                </div>
                <textarea
                  rows={3}
                  value={editBrief.voiceoverScript}
                  onChange={(e) =>
                    setEditBrief({
                      ...editBrief,
                      voiceoverScript: e.target.value,
                    })
                  }
                  placeholder="Lời thoại review tự nhiên ~45–75 chữ khớp 15–25 giây video..."
                  className="w-full rounded-lg border border-violet-200 bg-violet-50/30 px-3 py-2 text-sm leading-relaxed"
                />
              </div>

              {/* Storyboard Scenes (Mục 6 schema: purpose, voice, productFocus, prompts) */}
              <div className="space-y-4 pt-2">
                <div className="text-xs font-bold uppercase tracking-wide text-stone-500">
                  5–6–7. Storyboard từng phân cảnh ({editBrief.scenes.length} cảnh)
                </div>

                {editBrief.scenes.map((scene, idx) => (
                  <div
                    key={scene.sceneNumber}
                    className="space-y-3 rounded-xl border border-stone-200 bg-stone-50/70 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-zinc-900 px-2 py-0.5 text-[11px] font-bold text-white">
                          SC-0{scene.sceneNumber}
                        </span>
                        <span className="text-sm font-bold text-zinc-900">
                          {scene.title} ({scene.durationSec}s)
                        </span>
                        {scene.purpose && (
                          <span className="rounded-md bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                            {scene.purpose}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1.5 text-[11px]">
                        <span className="rounded-md border border-stone-200 bg-white px-2 py-0.5 text-zinc-700">
                          Góc: {scene.shotType}
                        </span>
                        <span className="rounded-md border border-stone-200 bg-white px-2 py-0.5 text-zinc-700">
                          Camera: {scene.cameraMovement}
                        </span>
                      </div>
                    </div>

                    <p className="text-xs text-zinc-700">
                      <strong>Hành động KOC:</strong> {scene.actionDescription}{" "}
                      {scene.onScreenText && (
                        <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-900">
                          Text: &ldquo;{scene.onScreenText}&rdquo;
                        </span>
                      )}
                    </p>

                    {scene.productFocus && scene.productFocus.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="font-semibold text-stone-500">
                          Điểm sản phẩm nhấn mạnh:
                        </span>
                        {scene.productFocus.map((pf, pIdx) => (
                          <span
                            key={pIdx}
                            className="rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 font-medium text-amber-900"
                          >
                            {pf}
                          </span>
                        ))}
                      </div>
                    )}

                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-violet-700">
                        Lời thoại riêng cảnh SC-0{scene.sceneNumber}
                      </label>
                      <input
                        type="text"
                        value={scene.voice || ""}
                        onChange={(e) => {
                          const next = [...editBrief.scenes];
                          next[idx] = { ...scene, voice: e.target.value };
                          setEditBrief({ ...editBrief, scenes: next });
                        }}
                        placeholder="Lời thoại ngắn khớp riêng với phân cảnh này..."
                        className="w-full rounded-lg border border-violet-200 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>

                    <div className="grid gap-3 lg:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-stone-600">
                          Prompt Ảnh góc quay (Image Prompt)
                        </label>
                        <textarea
                          rows={3}
                          value={scene.imagePrompt}
                          onChange={(e) => {
                            const next = [...editBrief.scenes];
                            next[idx] = { ...scene, imagePrompt: e.target.value };
                            setEditBrief({ ...editBrief, scenes: next });
                          }}
                          className="w-full rounded-lg border border-stone-200 bg-white p-2 font-mono text-[11px] leading-relaxed"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-stone-600">
                          Prompt Video Veo 3 (Image-to-Video 9:16)
                        </label>
                        <textarea
                          rows={3}
                          value={scene.veoVideoPrompt}
                          onChange={(e) => {
                            const next = [...editBrief.scenes];
                            next[idx] = {
                              ...scene,
                              veoVideoPrompt: e.target.value,
                            };
                            setEditBrief({ ...editBrief, scenes: next });
                          }}
                          className="w-full rounded-lg border border-stone-200 bg-white p-2 font-mono text-[11px] leading-relaxed"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================= STAGE 03: IMAGE STUDIO (TRY-ON, MULTI-ANGLE, QA & APPROVAL) ================= */}
      {activeTab === "images" && (
        <div className="space-y-6">
          {!activeBrief ? (
            <div className="studio-card border-dashed p-12 text-center text-sm text-stone-500">
              Hãy tạo Video Brief ở <strong>02 · Creative Studio</strong> trước khi vào Image Studio.
            </div>
          ) : (
            <>
              {/* Master Try-on + Side-by-Side QA — Cosmic Dark Studio (Ref Image 2: Deena Studio) */}
              <div className="studio-dark-panel space-y-5 p-6">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-bold text-white">
                        1. Character Lock &amp; Master Try-on Studio
                      </h2>
                      <span
                        className={cn(
                          "rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                          activeAsset?.imagesApproved
                            ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/30"
                            : "bg-amber-500/20 text-amber-300 border border-amber-400/30"
                        )}
                      >
                        {activeAsset?.imagesApproved
                          ? "Đã duyệt bộ ảnh"
                          : "Chờ duyệt"}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-purple-200/70">
                      Soi kỹ độ khớp KOC &amp; họa tiết sản phẩm bằng Consistency Score trước khi bấm Duyệt mở khóa Veo 3.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={tryOnLoading}
                      onClick={() => handleMasterTryOn("generate")}
                      className="btn-ai-magic inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50"
                    >
                      {tryOnLoading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Wand2 className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {activeAsset?.masterTryOnImageUrl
                          ? "Tạo lại Master Try-on"
                          : "Tạo Master Try-on (Gemini)"}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={async () => {
                        const scenarioLock = activeBrief.backgroundImageUrl
                          ? `Use the EXACT room/background from the attached locked background photo (${activeBrief.backgroundLabel || "KOC fixed room"}) — keep identical walls, floor, furniture, and natural daylight.`
                          : getScenarioMeta(activeBrief.scenario).englishEnvironmentLock;
                        const qaIssues = activeAsset?.qaReport?.issues?.length
                          ? `\nFIX THESE PREVIOUS ISSUES:\n- ${activeAsset.qaReport.issues.join("\n- ")}`
                          : "";
                        const customFix = tryOnFeedbackNote.trim()
                          ? `\nUSER ADJUSTMENT NOTE: ${tryOnFeedbackNote.trim()}`
                          : "";
                        const prompt = [
                          `Create a hyper-realistic 9:16 vertical fashion try-on photograph.`,
                          ``,
                          `ATTACHED REFERENCES (attach in Gemini Web / Google AI Pro):`,
                          `1. KOC face + full-body reference photos (${koc?.name || "KOC"})`,
                          `2. Product photo: ${product.name}`,
                          activeBrief.backgroundImageUrl
                            ? `3. Locked background photo: ${activeBrief.backgroundLabel || "KOC room"}`
                            : null,
                          ``,
                          `CHARACTER LOCK (100% IDENTICAL KOC):`,
                          koc?.characterDna || "Keep the exact face, hair, skin tone, and body proportions of the attached KOC.",
                          ``,
                          `PRODUCT LOCK (100% EXACT DESIGN & COLOR):`,
                          product.analysis?.englishProductLockPrompt || product.name,
                          product.analysis?.patternAndDesignLock?.length
                            ? `Mandatory details to preserve: ${product.analysis.patternAndDesignLock.join("; ")}.`
                            : null,
                          ``,
                          `SETTING & LIGHTING:`,
                          `${scenarioLock}`,
                          `Aesthetic style: ${activeBrief.aestheticStyle}. Natural camera photography (iPhone/DSLR look), realistic fabric folds and texture, natural skin texture, NO extra text or watermark, full-body 9:16 portrait framing.${qaIssues}${customFix}`,
                        ]
                          .filter((line) => line !== null)
                          .join("\n");
                        await copyToClipboard(prompt);
                        showToast(
                          "Đã copy Prompt Master Try-on! Dán vào Gemini Web / Google AI Pro kèm ảnh KOC + Sản phẩm + Phòng rồi upload kết quả lại đây."
                        );
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-violet-400/35 bg-violet-500/15 px-3.5 py-2 text-xs font-semibold text-violet-200 hover:bg-violet-500/25"
                    >
                      <ClipboardCopy className="h-3.5 w-3.5" />
                      <span>Copy Prompt Try-on</span>
                    </button>

                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium text-purple-100 hover:bg-white/10">
                      <Upload className="h-3.5 w-3.5" />
                      <span>Upload ảnh Try-on ngoài</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleMasterTryOn("manual", f);
                        }}
                      />
                    </label>
                  </div>
                </div>

                {/* Quick Regeneration Feedback Note (auto-combines with previous QA issues) */}
                {activeAsset?.masterTryOnImageUrl && (
                  <div className="flex flex-wrap items-center gap-2 rounded-xl border border-violet-500/20 bg-white/[0.03] px-3.5 py-2">
                    <span className="text-[11px] font-semibold text-violet-300">
                      Ghi chú sửa khi tạo lại:
                    </span>
                    <input
                      type="text"
                      value={tryOnFeedbackNote}
                      onChange={(e) => setTryOnFeedbackNote(e.target.value)}
                      placeholder="VD: làm váy dài qua gối, giữ đúng hàng cúc gỗ, ánh sáng ấm hơn..."
                      className="min-w-[220px] flex-1 bg-transparent text-xs text-white placeholder:text-purple-200/40 focus:outline-none"
                    />
                    {activeAsset.qaReport?.issues?.length ? (
                      <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                        + Tự động đính kèm {activeAsset.qaReport.issues.length} lỗi QA
                      </span>
                    ) : null}
                  </div>
                )}

                {/* Active Locked Background Strip inside Image Studio */}
                <div className="studio-dark-subcard flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs">
                  <div className="flex items-center gap-2.5">
                    {activeBrief.backgroundImageUrl ? (
                      <img
                        src={activeBrief.backgroundImageUrl}
                        alt="Locked Background"
                        className="h-10 w-8 rounded-md border border-white/15 object-cover"
                      />
                    ) : null}
                    <div>
                      <div className="font-semibold text-white">
                        Bối cảnh đang khóa:{" "}
                        <span className="text-violet-300">
                          {activeBrief.backgroundImageUrl
                            ? activeBrief.backgroundLabel || "Ảnh nền cố định"
                            : `AI tự dựng (${getScenarioMeta(activeBrief.scenario).label})`}
                        </span>
                      </div>
                      <div className="text-[11px] text-purple-200/60">
                        Đổi nhanh phòng KOC hoặc upload ảnh quán cafe / phố riêng trước khi tạo Master Try-on.
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(koc?.homeBackgrounds ?? []).map((bg) => (
                      <button
                        key={bg.id}
                        type="button"
                        onClick={() =>
                          handleUpdateBriefBackground(bg.imageUrl, bg.name)
                        }
                        className={cn(
                          "rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors",
                          activeBrief.backgroundImageUrl === bg.imageUrl
                            ? "border-violet-400 bg-violet-600 text-white"
                            : "border-white/15 bg-white/5 text-purple-100 hover:bg-white/10"
                        )}
                      >
                        {bg.name}
                      </button>
                    ))}
                    <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-purple-100 hover:bg-white/10">
                      {uploadingBg ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Upload className="h-3 w-3" />
                      )}
                      <span>Upload nền riêng</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleCustomBackgroundUpload(f, true);
                        }}
                      />
                    </label>
                    {activeBrief.backgroundImageUrl && (
                      <button
                        type="button"
                        onClick={() => handleUpdateBriefBackground(null, null)}
                        className="rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[11px] text-purple-200/70 hover:bg-white/10"
                      >
                        Bỏ ảnh nền
                      </button>
                    )}
                  </div>
                </div>

                {/* 3-Column Deena Studio Comparison */}
                <div className="grid gap-5 md:grid-cols-3">
                  {/* Col 1: Original Product Reference */}
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-purple-200/80">
                      Original Product (Chuẩn họa tiết)
                    </div>
                    <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-white/5">
                      <img
                        src={product.imageUrls[0]}
                        alt="Original Product"
                        className="aspect-[3/4] w-full object-cover"
                      />
                      <span className="absolute top-2.5 left-2.5 rounded-full bg-black/65 px-2.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-xs">
                        Original
                      </span>
                    </div>
                  </div>

                  {/* Col 2: Master Try-on Preview */}
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-purple-200/80">
                      KOC Master Try-on Candidate
                    </div>
                    {activeAsset?.masterTryOnImageUrl ? (
                      <div className="relative overflow-hidden rounded-2xl border border-violet-400/35 bg-black/30 shadow-lg shadow-violet-950/50">
                        <img
                          src={activeAsset.masterTryOnImageUrl}
                          alt="Master Try-on"
                          className="aspect-[3/4] w-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            triggerDownload(
                              activeAsset.masterTryOnImageUrl!,
                              `master-tryon-${product.id}.png`
                            )
                          }
                          className="absolute right-2.5 bottom-2.5 rounded-lg bg-black/75 px-2.5 py-1.5 text-[11px] font-medium text-white backdrop-blur-xs hover:bg-black"
                        >
                          <Download className="mr-1 inline h-3 w-3" />
                          Tải ảnh
                        </button>
                      </div>
                    ) : (
                      <div className="flex aspect-[3/4] items-center justify-center rounded-2xl border-2 border-dashed border-white/15 bg-white/[0.03] p-4 text-center text-xs text-purple-200/60">
                        Bấm &ldquo;Tạo Master Try-on&rdquo; hoặc upload ảnh Try-on bên trên.
                      </div>
                    )}
                  </div>

                  {/* Col 3: Consistency Score Rings (Ref Image 2) */}
                  <div className="flex flex-col justify-between space-y-3">
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-purple-200/80">
                          Consistency Score (AI QA)
                        </span>
                        {activeAsset?.masterTryOnImageUrl && (
                          <button
                            type="button"
                            disabled={tryOnLoading}
                            onClick={() => handleMasterTryOn("qa")}
                            className="text-[11px] font-medium text-violet-300 hover:underline"
                          >
                            Chấm lại
                          </button>
                        )}
                      </div>

                      {activeAsset?.qaReport ? (
                        <div className="space-y-2">
                          <ScoreRing
                            score={activeAsset.qaReport.kocIdentityMatch}
                            label="Core KOC Identity"
                            sub="Khuôn mặt, tóc, vóc dáng"
                            color="#a855f7"
                          />
                          <ScoreRing
                            score={activeAsset.qaReport.patternAndPrintMatch}
                            label="Pattern & Print Lock"
                            sub="Họa tiết, đường may, logo"
                            color="#ec4899"
                          />
                          <ScoreRing
                            score={activeAsset.qaReport.silhouetteAndCutMatch}
                            label="Silhouette & Fit"
                            sub="Phom dáng, cổ & chiều dài"
                            color="#f59e0b"
                          />
                          <ScoreRing
                            score={activeAsset.qaReport.colorAccuracy}
                            label="Color Accuracy"
                            sub="Độ chuẩn màu sắc thật"
                            color="#10b981"
                          />

                          <div
                            className={cn(
                              "rounded-xl border p-3 text-xs",
                              activeAsset.qaReport.passed
                                ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-200"
                                : "border-amber-400/30 bg-amber-500/10 text-amber-200"
                            )}
                          >
                            <div className="font-bold">
                              Tổng điểm: {activeAsset.qaReport.overallScore}/100 ·{" "}
                              {activeAsset.qaReport.passed
                                ? "Đạt chuẩn duyệt"
                                : "Cần kiểm tra lại"}
                            </div>
                            <p className="mt-1 text-[11px] opacity-90">
                              {activeAsset.qaReport.verdict}
                            </p>
                            {activeAsset.qaReport.issues.length > 0 && (
                              <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[10px] text-amber-200/90">
                                {activeAsset.qaReport.issues.map((iss, i) => (
                                  <li key={i}>{iss}</li>
                                ))}
                              </ul>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="flex aspect-[3/4] items-center justify-center rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-center text-xs text-purple-200/60">
                          Chỉ số Consistency Score sẽ tự động chấm ngay khi có ảnh Master Try-on.
                        </div>
                      )}
                    </div>

                    {activeAsset?.masterTryOnImageUrl && (
                      <button
                        type="button"
                        disabled={tryOnLoading}
                        onClick={async () => {
                          await handleMasterTryOn("approve_images", true);
                          setActiveTab("video");
                        }}
                        className="btn-approve-glow inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        <span>
                          {activeAsset.imagesApproved
                            ? "Đã duyệt → Mở Video Studio"
                            : "Approve · Duyệt Bộ Ảnh"}
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Try-on Candidate Version Strip */}
                {activeAsset && (activeAsset.tryOnHistory?.length ?? 0) > 1 && (
                  <div className="border-t border-white/10 pt-4">
                    <div className="mb-2 text-xs font-semibold text-purple-200/75">
                      Lịch sử các phiên bản Candidate (bấm để chọn lại bản đẹp nhất)
                    </div>
                    <div className="flex flex-wrap gap-2.5">
                      {activeAsset.tryOnHistory.map((h, i) => {
                        const selected =
                          h.imageUrl === activeAsset.masterTryOnImageUrl;
                        return (
                          <button
                            key={h.imageUrl}
                            type="button"
                            disabled={tryOnLoading || selected}
                            onClick={() =>
                              handleMasterTryOn("select_history", h.imageUrl)
                            }
                            className={cn(
                              "relative h-24 w-18 overflow-hidden rounded-xl border-2 transition-all",
                              selected
                                ? "border-fuchsia-400 ring-2 ring-fuchsia-500/40"
                                : "border-white/15 opacity-70 hover:opacity-100"
                            )}
                          >
                            <img
                              src={h.imageUrl}
                              alt={`Candidate ${i + 1}`}
                              className="h-full w-full object-cover"
                            />
                            {typeof h.qaScore === "number" && (
                              <span className="absolute bottom-1 left-1 rounded bg-black/80 px-1 py-0.5 text-[10px] font-bold text-white">
                                {h.qaScore}%
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Multi-angle Scene Keyframes */}
              <div className="studio-card space-y-4 p-6">
                <div>
                  <h2 className="text-base font-bold text-zinc-900">
                    2. Tạo các Góc hình theo Storyboard (Multi-angle Keyframes)
                  </h2>
                  <p className="mt-0.5 text-xs text-stone-500">
                    Tạo khung hình đầu (First Frame) riêng cho từng phân cảnh từ ảnh Master Try-on &amp; bộ ảnh góc nghiêng KOC.
                  </p>
                </div>

                <div className="grid gap-4 md:grid-cols-3">
                  {activeBrief.scenes.map((scene) => {
                    const sa: SceneAsset = activeAsset?.sceneAssets.find(
                      (x) => x.sceneNumber === scene.sceneNumber
                    ) ?? { sceneNumber: scene.sceneNumber, status: "idle" };
                    const previewImg =
                      sa.angleImageUrl || activeAsset?.masterTryOnImageUrl || null;

                    return (
                      <div
                        key={scene.sceneNumber}
                        className="flex flex-col space-y-3 rounded-2xl border border-stone-200 bg-stone-50/60 p-4"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-zinc-900">
                              SC-0{scene.sceneNumber}: {scene.title}
                            </span>
                            {sa.angleImageUrl && (
                              <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                                Đã có góc riêng
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 text-[11px] text-stone-500">
                            {scene.shotType}
                          </div>
                        </div>

                        <div className="aspect-[9/16] overflow-hidden rounded-xl border border-stone-200 bg-white">
                          {previewImg ? (
                            <img
                              src={previewImg}
                              alt={`Scene ${scene.sceneNumber} Angle`}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full items-center justify-center p-4 text-center text-xs text-stone-400">
                              Cần tạo Master Try-on trước
                            </div>
                          )}
                        </div>

                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={
                              angleLoadingScene === scene.sceneNumber ||
                              !activeAsset?.masterTryOnImageUrl
                            }
                            onClick={() => handleGenerateAngle(scene.sceneNumber)}
                            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-stone-300 bg-white px-2.5 py-2 text-xs font-semibold text-zinc-800 hover:bg-stone-100 disabled:opacity-40"
                          >
                            {angleLoadingScene === scene.sceneNumber ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <ImageIcon className="h-3.5 w-3.5" />
                            )}
                            <span>
                              {sa.angleImageUrl ? "Tạo lại góc" : "Tạo ảnh góc"}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={async () => {
                              const anglePrompt = [
                                `Using the attached Master Try-on photo as the exact reference for the KOC, outfit, and room lighting, generate a new 9:16 vertical camera angle for Scene ${scene.sceneNumber} (${scene.shotType}):`,
                                ``,
                                `SCENE DIRECTION:`,
                                scene.imagePrompt,
                                ``,
                                `STRICT LOCKS:`,
                                `- Keep 100% identical KOC face, hair, body, and exact product details (${product.analysis?.englishProductLockPrompt || product.name}).`,
                                `- Keep identical room background and natural daylight. Photorealistic 9:16 vertical photo, no text/watermark.`,
                              ].join("\n");
                              await copyToClipboard(anglePrompt);
                              showToast(
                                `Đã copy Prompt góc quay Cảnh ${scene.sceneNumber}! Dán vào Gemini Web kèm ảnh Master Try-on rồi upload lên.`
                              );
                            }}
                            title="Copy Prompt tạo ảnh góc quay miễn phí (Gemini Web / Pro)"
                            className="inline-flex items-center justify-center rounded-lg border border-violet-200 bg-violet-50 px-2.5 py-2 text-xs text-violet-700 hover:bg-violet-100"
                          >
                            <ClipboardCopy className="h-3.5 w-3.5" />
                          </button>

                          <label
                            title="Upload ảnh góc quay tự tạo"
                            className="inline-flex cursor-pointer items-center justify-center rounded-lg border border-stone-300 bg-white px-2.5 py-2 text-xs text-zinc-700 hover:bg-stone-100"
                          >
                            <Upload className="h-3.5 w-3.5" />
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) handleGenerateAngle(scene.sceneNumber, f);
                              }}
                            />
                          </label>

                          {previewImg && (
                            <button
                              type="button"
                              onClick={() =>
                                triggerDownload(
                                  previewImg,
                                  `scene-${scene.sceneNumber}-frame.png`
                                )
                              }
                              title="Tải ảnh góc quay này"
                              className="rounded-lg border border-stone-300 bg-white px-2.5 py-2 text-xs text-zinc-700 hover:bg-stone-100"
                            >
                              <Download className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Approval Gate 3: Approve Images to unlock Video Studio */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 pt-4">
                  <span className="text-xs text-stone-500">
                    Xác nhận bộ ảnh chuẩn KOC &amp; họa tiết sản phẩm để mở khóa Render Veo 3.
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {activeAsset?.imagesApproved && (
                      <button
                        type="button"
                        disabled={tryOnLoading}
                        onClick={() => handleMasterTryOn("approve_images", false)}
                        className="rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-stone-50"
                      >
                        Bỏ duyệt để sửa lại
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={tryOnLoading || !activeAsset?.masterTryOnImageUrl}
                      onClick={async () => {
                        await handleMasterTryOn("approve_images", true);
                        setActiveTab("video");
                      }}
                      className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>
                        {activeAsset?.imagesApproved
                          ? "Đã duyệt ảnh → Sang Video Studio"
                          : "Duyệt Bộ Ảnh & Mở khóa Video Studio"}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* ================= STAGE 04: VIDEO STUDIO (VEO 3 + VOICEOVER + FFMPEG 1080P) ================= */}
      {activeTab === "video" && (
        <div className="space-y-6">
          {!activeBrief ? (
            <div className="studio-card border-dashed p-12 text-center text-sm text-stone-500">
              Hãy tạo Video Brief (Bước 02) và duyệt ảnh (Bước 03) trước khi vào Video Studio.
            </div>
          ) : (
            <>
              {/* Approval Gate Warning Banner */}
              {!activeAsset?.imagesApproved && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-5 py-4">
                  <div className="flex items-start gap-2.5 text-xs text-amber-950">
                    <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <div>
                      <div className="font-bold">
                        Cổng phê duyệt: Bộ ảnh Try-on chưa được duyệt
                      </div>
                      <p className="mt-0.5 text-amber-800">
                        Nút <strong>Render Veo 3 (Auto API)</strong> đang tạm khóa để tránh đốt quota khi bạn chưa duyệt ảnh. Bạn vẫn có thể Copy Prompt chạy Google Pro hoặc quay lại Bước 03 bấm Duyệt Bộ Ảnh.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab("images")}
                    className="rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-700"
                  >
                    Về 03 · Image Studio duyệt ảnh
                  </button>
                </div>
              )}

              {/* Per-Scene Veo 3 Studio */}
              <div className="space-y-4">
                <div>
                  <h2 className="text-base font-bold text-zinc-900">
                    1. Tạo Video Chuyển động từng phân cảnh (Veo 3 API / Google Pro)
                  </h2>
                  <p className="text-xs text-stone-500">
                    Chạy song song 2 chế độ: gọi <strong>Veo 3 API tự động</strong> (đã bật Async Polling) hoặc <strong>Copy Prompt Pro + Upload MP4</strong>.
                  </p>
                </div>

                <div className="grid gap-5 lg:grid-cols-3">
                  {activeBrief.scenes.map((scene) => {
                    const sa: SceneAsset = activeAsset?.sceneAssets.find(
                      (x) => x.sceneNumber === scene.sceneNumber
                    ) ?? { sceneNumber: scene.sceneNumber, status: "idle" };

                    const effectiveImage =
                      sa.angleImageUrl || activeAsset?.masterTryOnImageUrl || null;

                    return (
                      <div
                        key={scene.sceneNumber}
                        className="studio-card flex flex-col space-y-3 p-4"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-sm font-bold text-zinc-900">
                              SC-0{scene.sceneNumber}: {scene.title}
                            </div>
                            <div className="text-[11px] text-stone-500">
                              {scene.cameraMovement} · {scene.durationSec}s
                            </div>
                          </div>
                          <span
                            className={cn(
                              "rounded-full px-2 py-0.5 text-[10px] font-semibold",
                              sa.status === "done"
                                ? "bg-emerald-100 text-emerald-800"
                                : sa.status === "rendering_video"
                                  ? "bg-violet-100 text-violet-800"
                                  : sa.status === "failed"
                                    ? "bg-rose-100 text-rose-700"
                                    : "bg-stone-100 text-stone-600"
                            )}
                          >
                            {sa.status === "done"
                              ? "Đã có video"
                              : sa.status === "rendering_video"
                                ? "Veo 3 đang render..."
                                : sa.status === "failed"
                                  ? "Lỗi"
                                  : "Sẵn sàng"}
                          </span>
                        </div>

                        <div className="relative aspect-[9/16] overflow-hidden rounded-xl border border-stone-200 bg-stone-100">
                          {sa.videoUrl ? (
                            <video
                              src={sa.videoUrl}
                              controls
                              playsInline
                              className="h-full w-full object-cover"
                            />
                          ) : effectiveImage ? (
                            <img
                              src={effectiveImage}
                              alt={`Scene ${scene.sceneNumber}`}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full items-center justify-center p-4 text-center text-xs text-stone-400">
                              Chưa có ảnh từ Bước 03
                            </div>
                          )}
                        </div>

                        {sa.errorMessage && (
                          <div className="rounded-lg bg-rose-50 p-2 text-[11px] text-rose-700">
                            {sa.errorMessage}
                          </div>
                        )}

                        <div className="space-y-2 border-t border-stone-100 pt-2.5">
                          <button
                            type="button"
                            disabled={
                              veoStartingScene === scene.sceneNumber ||
                              sa.status === "rendering_video" ||
                              !effectiveImage ||
                              !activeAsset?.imagesApproved
                            }
                            onClick={() => handleStartVeo(scene.sceneNumber)}
                            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#141418] px-3 py-2 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-40"
                          >
                            {veoStartingScene === scene.sceneNumber ||
                            sa.status === "rendering_video" ? (
                              <>
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                <span>Đang render Veo 3 API...</span>
                              </>
                            ) : (
                              <>
                                <Play className="h-3.5 w-3.5" />
                                <span>Render Veo 3 (Auto API)</span>
                              </>
                            )}
                          </button>

                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={async () => {
                                await copyToClipboard(scene.veoVideoPrompt);
                                showToast(
                                  `Đã copy Prompt Veo 3 Cảnh ${scene.sceneNumber} cho Google Pro!`
                                );
                              }}
                              className="inline-flex items-center justify-center gap-1 rounded-lg border border-violet-200 bg-violet-50 px-2 py-1.5 text-[11px] font-semibold text-violet-700 hover:bg-violet-100"
                            >
                              <ClipboardCopy className="h-3 w-3" />
                              <span>Copy Prompt Pro</span>
                            </button>

                            <label className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-[11px] font-medium text-zinc-700 hover:bg-stone-50">
                              {uploadingScene === scene.sceneNumber ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Upload className="h-3 w-3" />
                              )}
                              <span>Upload MP4 Pro</span>
                              <input
                                type="file"
                                accept="video/mp4,video/*"
                                className="hidden"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (f) handleUploadProVideo(scene.sceneNumber, f);
                                }}
                              />
                            </label>
                          </div>

                          {sa.videoUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                handleDeleteSceneVideo(scene.sceneNumber)
                              }
                              className="inline-flex w-full items-center justify-center gap-1 rounded-lg py-1 text-[11px] font-medium text-rose-600 hover:bg-rose-50"
                            >
                              <Trash2 className="h-3 w-3" />
                              <span>Xóa clip cảnh này (tiết kiệm R2)</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Voiceover KOC + FFmpeg.wasm 720p/1080p Stitcher */}
              <VideoStitcher
                briefId={activeBrief.id}
                productName={product.name}
                briefFormat={activeBrief.format}
                briefScenario={activeBrief.scenario}
                briefAestheticStyle={activeBrief.aestheticStyle}
                defaultVoiceModel={koc?.defaultTtsVoice}
                defaultVoiceRate={koc?.defaultTtsRate}
                initialVoiceoverScript={activeBrief.voiceoverScript}
                savedVoiceoverAudioUrl={activeAsset?.voiceoverAudioUrl}
                scenes={readyStitchScenes}
                savedFinalMp4Url={activeAsset?.finalMp4Url}
                onAssetUpdated={upsertAssetInState}
                onFinalSaved={(url) => {
                  if (activeAsset) {
                    upsertAssetInState({ ...activeAsset, finalMp4Url: url });
                  }
                }}
              />
            </>
          )}
        </div>
      )}

      {/* ================= STAGE 05: SOCIAL & EXPORT (AGENT 05) ================= */}
      {activeTab === "social" && (
        <div className="space-y-6">
          <div className="studio-card flex flex-wrap items-center justify-between gap-3 p-5">
            <div>
              <h2 className="text-base font-bold text-zinc-900">
                Social &amp; Export — Viết Content Đăng TikTok &amp; Facebook
              </h2>
              <p className="text-xs text-stone-500">
                Tự động lấy Product Spec &amp; Video Brief để viết caption tự nhiên, hashtag ngách và mẫu comment gắn link affiliate.
              </p>
            </div>
            <button
              type="button"
              disabled={generatingSocial}
              onClick={handleGenerateSocial}
              className="btn-ai-magic inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-50"
            >
              {generatingSocial ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              <span>
                {socialPosts.length > 0
                  ? "Tạo thêm phương án mới"
                  : "Tạo Content MXH"}
              </span>
            </button>
          </div>

          {socialPosts.length === 0 ? (
            <div className="studio-card border-dashed p-12 text-center text-sm text-stone-500">
              Chưa có bài đăng nào. Bấm &ldquo;Tạo Content MXH&rdquo; để Agent 05 viết ngay.
            </div>
          ) : (
            socialPosts.map((post) => {
              const fullTiktok = `${post.tiktokHook}\n\n${post.tiktokCaption}\n\n${post.tiktokCta}\n\n${post.tiktokHashtags.join(" ")}`;
              return (
                <div key={post.id} className="grid gap-5 lg:grid-cols-2">
                  <div className="studio-card space-y-3 p-5">
                    <div className="flex items-center justify-between">
                      <span className="rounded-lg bg-zinc-900 px-2.5 py-1 text-xs font-bold text-white">
                        TikTok
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          await copyToClipboard(fullTiktok);
                          showToast("Đã copy trọn bộ caption TikTok!");
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-stone-50"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>Copy tất cả</span>
                      </button>
                    </div>
                    <div className="text-sm font-bold text-zinc-900">
                      {post.tiktokHook}
                    </div>
                    <p className="whitespace-pre-line text-sm text-zinc-700">
                      {post.tiktokCaption}
                    </p>
                    <p className="text-xs font-semibold text-violet-700">
                      {post.tiktokCta}
                    </p>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {post.tiktokHashtags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-md bg-stone-100 px-2 py-0.5 text-xs text-zinc-700"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="studio-card space-y-3 p-5">
                    <div className="flex items-center justify-between">
                      <span className="rounded-lg bg-blue-600 px-2.5 py-1 text-xs font-bold text-white">
                        Facebook Reels / Post
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          await copyToClipboard(post.facebookPost);
                          showToast("Đã copy bài đăng Facebook!");
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-stone-50"
                      >
                        <ClipboardCopy className="h-3.5 w-3.5" />
                        <span>Copy bài viết</span>
                      </button>
                    </div>
                    <p className="whitespace-pre-line text-sm text-zinc-700">
                      {post.facebookPost}
                    </p>
                    <div className="space-y-1.5 rounded-xl border border-blue-100 bg-blue-50/70 p-3">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-blue-900">
                          Mẫu Comment đầu gắn link
                        </span>
                        <button
                          type="button"
                          onClick={async () => {
                            await copyToClipboard(post.facebookFirstComment);
                            showToast("Đã copy comment gắn link!");
                          }}
                          className="text-[11px] font-semibold text-blue-700 hover:underline"
                        >
                          Copy comment
                        </button>
                      </div>
                      <p className="text-xs text-blue-950">
                        {post.facebookFirstComment}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
