"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCopy,
  Download,
  Film,
  Image as ImageIcon,
  LayoutGrid,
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
  ExternalLink,
  Plus,
  Search,
  ShoppingBag,
} from "lucide-react";
import {
  cn,
  copyToClipboard,
  triggerDownload,
  uploadFileToServer,
} from "@/lib/utils";
import { renderOutfitBoard } from "@/lib/video/outfit-board";
import { buildFullVeoScenePrompt } from "@/lib/ai/veo-prompt-builder";
import {
  isLookbookCampaign,
  isLookbookPhotoMode,
  resolveLookbookConfig,
} from "@/lib/lookbook-blueprints";
import {
  buildLookbookFlowImagePrompt,
  findAssignedWardrobeItemForScene,
} from "@/lib/lookbook-prompt";
import { applyPoseAndAngleToPrompt } from "@/lib/pose-controls";
import { PoseControlBar } from "@/components/PoseControlBar";
import { checkWardrobeCropReady } from "@/lib/wardrobe-crop";
import {
  LookbookStep1SetsPanel,
  LookbookStep2ConfigPanel,
  LookbookStep3ImagesPanel,
} from "@/components/LookbookStudioPanels";
import { isDecorCampaign, resolveDecorConfig } from "@/lib/decor-blueprints";
import {
  DecorStep1ProductPanel,
  DecorStep2ConfigPanel,
  DecorStep3KeyframesPanel,
  DecorStep4VideoPanel,
} from "@/components/DecorStudioPanels";
import { DanceMotionPlanPanel } from "@/components/DanceMotionPlanPanel";
import {
  HumanRealismStep2Panel,
  ImageMotionReadinessBadge,
} from "@/components/HumanRealismPanel";
import { MotionQaPanel } from "@/components/MotionQaPanel";
import {
  mergeSceneAssetsMotionQa,
  reconcileMotionQaBatchResponse,
} from "@/lib/ai/video-motion-qa-shared";
import {
  computeBriefVersion,
  computeImageQaFingerprint,
  computeSceneFingerprint,
} from "@/lib/ai/skills/human-realism-critic.skill";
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
  ASMR_PRESETS,
  DEFAULT_MAKEUP_PRESETS,
  DEFAULT_MAKEUP_PRESET_ID,
  DELIVERY_MODES,
  KOC_HAIR_PRESETS,
  KOC_NAIL_DEFAULT_MARKER_ID,
  KOC_NAIL_PRESETS,
  VIDEO_FORMATS,
  buildPlatformSearchUrl,
  detectMarketplacePlatform,
  filterCleanMakeupPresets,
  getKocDefaultNailPresetId,
  resolveKocFaceRef,
  resolveNailPresetDirective,
  type AsmrPreset,
  type AudioMasterConfig,
  type DeliveryMode,
  type LookbookCampaignConfig,
  type MotionMode,
  type RecommendedConcept,
  type SceneAsset,
  type SceneMotionQaReport,
  type SceneSpeakingMode,
  type StylingAccessoryItem,
  type StylingSlot,
  type TrendSelectionMode,
  type TryOnQaReport,
  type VeoInputMode,
  type VideoBriefScene,
  type VideoFormat,
} from "@/types/agent";
import {
  ACTIVE_TIKTOK_TREND_PRESETS,
  TIKTOK_TREND_PRESETS,
  TIKTOK_TREND_PRESET_MAP,
  computeVisionVideoInputFingerprint,
  isDeprecatedTrendPresetId,
  isSceneDanceEligible,
  normalizeMotionMode,
  normalizeTrendSelectionMode,
  resolveTrendPresetForScene,
} from "@/lib/ai/skills/tiktok-dance-trends.skill";
import {
  countVietnameseWords,
  evaluateBriefQuality,
} from "@/lib/ai/skills/script-critic.skill";
import type {
  KocProfile,
  KocWardrobeItem,
  Product,
  SocialPost,
  VideoAsset,
  VideoBrief,
} from "@/db/schema";
import { AudioDirectorStudio } from "./AudioDirectorStudio";
import { VideoStitcher } from "./VideoStitcher";
import { PreEditedTextStudio } from "./PreEditedTextStudio";

interface StudioNavigation {
  source: "dashboard" | "library";
  prev: { id: number; name: string } | null;
  next: { id: number; name: string } | null;
  position: number | null;
  total: number;
}

interface StudioPayload {
  product: Product;
  koc: KocProfile | null;
  wardrobe?: KocWardrobeItem[];
  briefs: VideoBrief[];
  videoAssets: VideoAsset[];
  socialPosts: SocialPost[];
  navigation?: StudioNavigation;
}

type StudioTab = "analyst" | "director" | "images" | "video" | "social";

function syncDialogueIntoVeoPrompt(
  veoPrompt: string,
  prevVoice: string,
  nextVoice: string,
  isLipSync: boolean
): string {
  // Stage 1 progressive brief: keep empty veoVideoPrompt untouched until Agent 04v compiles from real Step 3 photo
  if (!veoPrompt.trim()) return veoPrompt;
  const trimmedNext = nextVoice.trim();
  const trimmedPrev = prevVoice.trim();
  if (!isLipSync && !/Dialogue(?:\s*\([^)]*\))?\s*:/i.test(veoPrompt)) {
    return veoPrompt;
  }
  const dialogueRegex = /(Dialogue(?:\s*\([^)]*\))?\s*:\s*)(["“])([^"”]*)(["”])/i;
  if (dialogueRegex.test(veoPrompt)) {
    return veoPrompt.replace(dialogueRegex, `$1"${trimmedNext}"`);
  }
  if (trimmedPrev && veoPrompt.includes(trimmedPrev)) {
    return veoPrompt.replace(trimmedPrev, trimmedNext);
  }
  if (isLipSync && trimmedNext) {
    return `${veoPrompt.trimEnd()}\nDialogue (Vietnamese): "${trimmedNext}"`;
  }
  return veoPrompt;
}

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

export function StudioClient({
  productId,
  navSource = "dashboard",
}: {
  productId: number;
  navSource?: "dashboard" | "library";
}) {
  const [data, setData] = useState<StudioPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<StudioTab>("analyst");
  const [directorSubTab, setDirectorSubTab] = useState<"concept" | "storyboard">("concept");
  const [imagesSubTab, setImagesSubTab] = useState<"master" | "angles">("master");
  const [videoSubTab, setVideoSubTab] = useState<"veo" | "stitcher" | "text_overlay">("veo");
  const hasMountedScrollRef = useRef(false);
  const [selectedBriefId, setSelectedBriefId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get("tab") as StudioTab | null;
    const subParam = params.get("sub");
    if (
      tabParam &&
      ["analyst", "director", "images", "video", "social"].includes(tabParam)
    ) {
      setActiveTab(tabParam);
    }
    if (subParam === "storyboard" || subParam === "concept") {
      setDirectorSubTab(subParam);
    }
  }, []);

  useEffect(() => {
    if (!hasMountedScrollRef.current) {
      hasMountedScrollRef.current = true;
      return;
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [activeTab, directorSubTab, imagesSubTab, videoSubTab]);

  // Stage 01: Product Spec (Source of Truth, TikTok Color Picker & Stylist Cart)
  const [analyzing, setAnalyzing] = useState(false);
  const [savingSpec, setSavingSpec] = useState(false);
  const [editSourceUrl, setEditSourceUrl] = useState("");
  const [editSourceSpecText, setEditSourceSpecText] = useState("");
  const [editSpecImages, setEditSpecImages] = useState<string[]>([]);
  const [uploadingSpecImg, setUploadingSpecImg] = useState(false);
  const [editGarmentType, setEditGarmentType] = useState("");
  const [editExactDimensions, setEditExactDimensions] = useState("");
  const [editSilhouetteAndFit, setEditSilhouetteAndFit] = useState("");
  const [editAvailableColors, setEditAvailableColors] = useState<string[]>([]);
  const [selectedColor, setSelectedColor] = useState<string | null>(null);
  const [newColorInput, setNewColorInput] = useState("");
  const [editStylingItems, setEditStylingItems] = useState<StylingAccessoryItem[]>([]);
  const [searchingStylingId, setSearchingStylingId] = useState<string | null>(null);
  const [stylingSearchResults, setStylingSearchResults] = useState<
    Record<
      string,
      {
        directSearchUrl: string;
        platformLabel: string;
        candidates: Array<{ title: string; url: string }>;
      }
    >
  >({});
  const [uploadingStylingId, setUploadingStylingId] = useState<string | null>(null);
  const [analyzingStylingId, setAnalyzingStylingId] = useState<string | null>(null);
  const [stylingAnalyzeWarnings, setStylingAnalyzeWarnings] = useState<string[]>([]);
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
  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>("veo_talking_head");
  const [sceneCount, setSceneCount] = useState<number | null>(null);
  const [asmrPreset, setAsmrPreset] = useState<AsmrPreset>("none");
  const [step2AudioConfig, setStep2AudioConfig] = useState<AudioMasterConfig>({
    musicFile: null,
    bgmTrackUrl: null,
    bgmTrackTitle: null,
    bgmVolumePct: 80,
    audioBeatMap: null,
    keepNativeAudio: false,
    voiceoverAudioUrl: null,
    autoSfxMode: "none",
    enableDynamicDucking: false,
    trimLeadingSilence: true,
  });
  const [makeupPresetId, setMakeupPresetId] = useState<string>(DEFAULT_MAKEUP_PRESET_ID);
  const [hairPresetId, setHairPresetId] = useState<string>("straight_wispy");
  const [nailPresetId, setNailPresetId] = useState<string>("natural_clean");
  const [motionMode, setMotionMode] = useState<MotionMode>("pose_default");
  const [trendSelectionMode, setTrendSelectionMode] =
    useState<TrendSelectionMode>("auto_by_accessories");
  const [compilingImagePrompts, setCompilingImagePrompts] = useState(false);
  const [missingImagePromptScenes, setMissingImagePromptScenes] = useState<
    number[]
  >([]);
  const [visionRunningScenes, setVisionRunningScenes] = useState<number[]>([]);
  const [visionFailedScenes, setVisionFailedScenes] = useState<
    Record<number, string>
  >({});
  const [visionProgressText, setVisionProgressText] = useState<string | null>(
    null
  );
  const [showAdvancedAxes, setShowAdvancedAxes] = useState(false);
  const [customNotes, setCustomNotes] = useState("");
  const [generatingBrief, setGeneratingBrief] = useState(false);
  const [regeneratingLookbook, setRegeneratingLookbook] = useState(false);
  const [regeneratingLookbookStage, setRegeneratingLookbookStage] = useState<
    string | null
  >(null);
  const [savingBrief, setSavingBrief] = useState(false);
  const [repairingBrief, setRepairingBrief] = useState(false);
  const [autoSocialOnApprove, setAutoSocialOnApprove] = useState(true);
  const [recompilingSceneNum, setRecompilingSceneNum] = useState<number | null>(
    null
  );
  const hydratedBriefIdRef = useRef<number | null>(null);

  const [editBrief, setEditBrief] = useState<{
    aestheticStyle: string;
    targetAudience: string;
    conceptSummary: string;
    deliveryMode: DeliveryMode;
    asmrPreset: AsmrPreset;
    hook3s: string;
    cta: string;
    voiceoverScript: string;
    scenes: VideoBriefScene[];
  } | null>(null);

  // Stage 03 & 04: Image Studio & Video Studio
  const [tryOnLoading, setTryOnLoading] = useState(false);
  const [autoQaMasterOnUpload, setAutoQaMasterOnUpload] = useState(true);
  const [angleQaLoadingScenes, setAngleQaLoadingScenes] = useState<number[]>(
    []
  );
  const [angleQaQueuedScenes, setAngleQaQueuedScenes] = useState<number[]>([]);
  const [batchQaProgress, setBatchQaProgress] = useState<{
    current: number;
    total: number;
  } | null>(null);
  const angleQaQueueRef = useRef<
    Array<{ sceneNumber: number; croppedOutfitDataUrl?: string | null }>
  >([]);
  const qaQueueRunningRef = useRef(false);
  const cancelBatchQaRef = useRef(false);
  const [storyboardFreshBanner, setStoryboardFreshBanner] = useState<{
    timeLabel: string;
    sceneCount: number;
    briefId: number;
  } | null>(null);
  const [angleQaReports, setAngleQaReports] = useState<
    Record<number, TryOnQaReport>
  >({});
  const [tryOnFeedbackNote, setTryOnFeedbackNote] = useState("");
  const [outfitBoardLoading, setOutfitBoardLoading] = useState(false);
  const [outfitBoardPreviewUrl, setOutfitBoardPreviewUrl] = useState<
    string | null
  >(null);
  const [angleLoadingScene, setAngleLoadingScene] = useState<number | null>(null);
  const [veoStartingScene, setVeoStartingScene] = useState<number | null>(null);
  const [uploadingScene, setUploadingScene] = useState<number | null>(null);
  const [motionQaLoadingScenes, setMotionQaLoadingScenes] = useState<number[]>(
    []
  );
  const [motionQaResultsByKey, setMotionQaResultsByKey] = useState<
    Record<string, SceneMotionQaReport>
  >({});
  const motionQaResultsRef = useRef<Record<string, SceneMotionQaReport>>({});
  const latestSceneAssetsByBriefRef = useRef<Record<number, SceneAsset[]>>({});
  const sceneVideoRefs = useRef<Record<number, HTMLVideoElement | null>>({});
  const sceneVideoDurationsRef = useRef<Record<number, number>>({});

  // Ý 5b: Bulk MP4 upload + preview table state
  const [bulkMatching, setBulkMatching] = useState(false);
  const [bulkUploading, setBulkUploading] = useState(false);
  const [bulkPreviewItems, setBulkPreviewItems] = useState<
    Array<{
      fileIndex: number;
      file: File;
      frameDataUrl: string;
      matchedSceneNumber: number;
      confidence: number;
      reasonVi: string;
      warningVi: string | null;
    }>
  >([]);

  // Stage 05: Social Content
  const [generatingSocial, setGeneratingSocial] = useState(false);
  const [togglingCompleted, setTogglingCompleted] = useState(false);

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  }

  const fetchWorkspace = useCallback(async () => {
    try {
      const res = await fetch(`/api/products/${productId}?nav=${navSource}`);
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
  }, [productId, navSource]);

  useEffect(() => {
    fetchWorkspace();
  }, [fetchWorkspace]);

  const activeBrief =
    data?.briefs.find((b) => b.id === selectedBriefId) ?? data?.briefs[0] ?? null;

  // Codex Round-2 #4: Live ref for latest activeBrief ID so async Vision responses
  // never merge into editBrief after the user switches to a different brief.
  const activeBriefIdRef = useRef<number | null>(null);
  activeBriefIdRef.current = activeBrief?.id ?? null;

  const activeAsset =
    data?.videoAssets.find((a) => a.briefId === activeBrief?.id) ?? null;

  const hasSavedBriefs = (data?.briefs?.length ?? 0) > 0;

  useEffect(() => {
    for (const a of data?.videoAssets ?? []) {
      latestSceneAssetsByBriefRef.current[a.briefId] = a.sceneAssets;
    }
  }, [data?.videoAssets]);

  useEffect(() => {
    if (data?.product) {
      setEditSourceUrl(data.product.sourceUrl || "");
      setEditSourceSpecText(data.product.sourceSpecText || "");
      setEditSpecImages(data.product.specImageUrls ?? []);
      setSelectedColor(data.product.selectedColor ?? null);
      setEditStylingItems(data.product.stylingItems ?? []);
    }
    if (data?.product.analysis) {
      setEditGarmentType(data.product.analysis.garmentType || "");
      setEditExactDimensions(
        data.product.analysis.exactDimensions || "Chưa có thông số đo cụ thể từ sàn"
      );
      setEditSilhouetteAndFit(data.product.analysis.silhouetteAndFit || "");
      const colors =
        data.product.analysis.availableColors &&
        data.product.analysis.availableColors.length > 0
          ? data.product.analysis.availableColors
          : data.product.analysis.colorPalette ?? [];
      setEditAvailableColors(colors);
      if (!data.product.selectedColor && colors.length > 0) {
        setSelectedColor(colors[0]);
      }
      setEditPatternLock(
        data.product.analysis.patternAndDesignLock.join("\n")
      );
      setEditEnglishLock(data.product.analysis.englishProductLockPrompt);
      const topRec = data.product.analysis.recommendedConcepts?.[0];
      if (topRec && !hasSavedBriefs) {
        setFormat(topRec.format);
        setScenario(topRec.scenario);
        setCreativeStyleId(topRec.creativeStyle);
      }
    }
  }, [data?.product, hasSavedBriefs]);

  useEffect(() => {
    if (activeBrief) {
      setEditBrief({
        aestheticStyle: activeBrief.aestheticStyle,
        targetAudience: activeBrief.targetAudience,
        conceptSummary: activeBrief.conceptSummary,
        deliveryMode: activeBrief.deliveryMode || "voiceover_broll",
        asmrPreset: activeBrief.asmrPreset || "none",
        hook3s: activeBrief.hook3s,
        cta: activeBrief.cta,
        voiceoverScript: activeBrief.voiceoverScript || "",
        scenes: activeBrief.scenes,
      });

      if (activeBrief.id !== hydratedBriefIdRef.current) {
        hydratedBriefIdRef.current = activeBrief.id;
        setFormat(activeBrief.format);
        setScenario(activeBrief.scenario);
        setCreativeStyleId(
          getCreativeStyleMeta(activeBrief.aestheticStyle).id
        );
        setPlaybookId((activeBrief.playbookId as ViralPlaybookId) || null);
        setSceneCount(
          activeBrief.sceneCount ?? (activeBrief.scenes?.length || null)
        );
        setCustomNotes(activeBrief.customNotes || "");
        setMakeupPresetId(activeBrief.makeupPresetId || DEFAULT_MAKEUP_PRESET_ID);
        setHairPresetId(activeBrief.hairPresetId || "straight_wispy");
        setDeliveryMode(activeBrief.deliveryMode || "voiceover_broll");
        setAsmrPreset(activeBrief.asmrPreset || "none");
        const firstScene = activeBrief.scenes?.[0];
        const lbCfg = data?.product ? resolveLookbookConfig(data.product) : null;
        setMotionMode(
          normalizeMotionMode(lbCfg?.motionMode ?? firstScene?.motionMode)
        );
        setTrendSelectionMode(
          normalizeTrendSelectionMode(
            lbCfg?.trendSelectionMode ?? firstScene?.trendSelectionMode
          )
        );
        setBackgroundImageUrl(activeBrief.backgroundImageUrl || null);
        setBackgroundLabel(activeBrief.backgroundLabel || null);
        setStep2AudioConfig((prev) => ({
          ...prev,
          bgmTrackUrl: activeBrief.bgmTrackUrl || null,
          bgmTrackTitle:
            activeBrief.audioBeatMap?.trackTitle ||
            (activeBrief.bgmTrackUrl ? "Nhạc đã lưu trong Brief" : null),
          audioBeatMap: activeBrief.audioBeatMap || null,
        }));
      }
    } else {
      hydratedBriefIdRef.current = null;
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
    latestSceneAssetsByBriefRef.current[updated.briefId] = updated.sceneAssets;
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
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceUrl: editSourceUrl,
          sourceSpecText: editSourceSpecText,
          specImageUrls: editSpecImages,
          stylingItems: editStylingItems,
        }),
      });
      const json = (await res.json()) as { product?: Product; error?: string };
      if (!res.ok || !json.product) {
        throw new Error(json.error || "Phân tích thất bại.");
      }
      setData((prev) => (prev ? { ...prev, product: json.product! } : prev));
      setEditStylingItems(json.product.stylingItems ?? []);
      showToast("Đã phân tích lại sản phẩm & đồ phối bám sát Source of Truth!");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi Agent 02.");
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleUploadSpecImage(files: FileList) {
    setError(null);
    setUploadingSpecImg(true);
    try {
      const remaining = Math.max(0, 2 - editSpecImages.length);
      const selected = Array.from(files).slice(0, remaining);
      const uploaded = await Promise.all(
        selected.map((f) => uploadFileToServer(f, "products"))
      );
      setEditSpecImages((prev) => [...prev, ...uploaded].slice(0, 2));
      showToast("Đã tải ảnh bảng size / bảng màu lên!");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload ảnh bảng size thất bại.");
    } finally {
      setUploadingSpecImg(false);
    }
  }

  async function handleSearchStylingItem(item: StylingAccessoryItem) {
    setError(null);
    setSearchingStylingId(item.id);
    try {
      const platform = detectMarketplacePlatform(editSourceUrl);
      const res = await fetch(`/api/products/${productId}/styling-search`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          keyword: item.searchKeyword || item.name,
          platform,
        }),
      });
      const json = (await res.json()) as {
        directSearchUrl?: string;
        platformLabel?: string;
        candidates?: Array<{ title: string; url: string }>;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Tìm kiếm đồ phối thất bại.");
      setStylingSearchResults((prev) => ({
        ...prev,
        [item.id]: {
          directSearchUrl:
            json.directSearchUrl ||
            buildPlatformSearchUrl(platform, item.searchKeyword || item.name),
          platformLabel: json.platformLabel || "Sàn TMĐT",
          candidates: json.candidates ?? [],
        },
      }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi tìm gợi ý đồ phối.");
    } finally {
      setSearchingStylingId(null);
    }
  }

  async function handleAnalyzeStylingItems(
    itemId?: string,
    overrideItems?: StylingAccessoryItem[]
  ) {
    const itemsToSend = overrideItems ?? editStylingItems;
    if (itemsToSend.length === 0) return;
    setError(null);
    setStylingAnalyzeWarnings([]);
    setAnalyzingStylingId(itemId ?? "all");
    try {
      const res = await fetch(`/api/products/${productId}/styling-analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(itemId ? { itemId } : {}),
          stylingItems: itemsToSend,
        }),
      });
      const json = (await res.json()) as {
        product?: Product;
        stylingItems?: StylingAccessoryItem[];
        warnings?: string[];
        error?: string;
      };
      if (!res.ok || !json.stylingItems) {
        throw new Error(json.error || "Phân tích đồ phối thất bại.");
      }
      setEditStylingItems(json.stylingItems);
      if (json.product) {
        setData((prev) => (prev ? { ...prev, product: json.product! } : prev));
      }
      if (json.warnings?.length) {
        setStylingAnalyzeWarnings(json.warnings);
      }
      showToast(
        itemId
          ? "Đã phân tích & khóa spec tiếng Anh cho món đồ phối!"
          : "Đã phân tích & khóa spec cho toàn bộ đồ phối kèm!"
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi phân tích đồ phối.");
    } finally {
      setAnalyzingStylingId(null);
    }
  }

  async function handleUploadStylingImage(file: File, itemId: string) {
    setError(null);
    setUploadingStylingId(itemId);
    try {
      const url = await uploadFileToServer(file, "products");
      const nextItems = editStylingItems.map((it) =>
        it.id === itemId ? { ...it, imageUrl: url } : it
      );
      setEditStylingItems(nextItems);
      showToast("Đã gắn ảnh mẫu — AI đang tự phân tích spec món đồ phối...");
      setUploadingStylingId(null);
      await handleAnalyzeStylingItems(itemId, nextItems);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload ảnh đồ phối thất bại.");
    } finally {
      setUploadingStylingId(null);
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
          sourceUrl: editSourceUrl,
          sourceSpecText: editSourceSpecText,
          specImageUrls: editSpecImages,
          selectedColor,
          availableColors: editAvailableColors,
          garmentType: editGarmentType,
          exactDimensions: editExactDimensions,
          silhouetteAndFit: editSilhouetteAndFit,
          stylingItems: editStylingItems,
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
          ? "Đã xác nhận Product Spec, Màu sắc & Đồ phối! Sang Creative Studio được rồi."
          : "Đã lưu chỉnh sửa Product Spec & Đồ phối!"
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi lưu Product Spec.");
    } finally {
      setSavingSpec(false);
    }
  }

  // --- Stage 02: Creative Studio ---
  function pickSuggestedMakeupForScenario(sc: VideoScenario): string {
    if (sc === "cafe") return DEFAULT_MAKEUP_PRESET_ID;
    if (sc === "date_night") return "soft_glam";
    if (sc === "street" || sc === "travel") return "chic_street";
    return DEFAULT_MAKEUP_PRESET_ID;
  }

  function pickMatchingPlaybook(rec: RecommendedConcept): ViralPlaybookMeta {
    const isFootwear = data?.product?.category === "footwear";
    if (isFootwear) {
      const shoeId = rec.scenario === "cafe" ? "shoe_cafe_pov" : "shoe_unbox_onfeet";
      return VIRAL_PLAYBOOKS.find((pb) => pb.id === shoeId) ?? VIRAL_PLAYBOOKS[0];
    }
    if (
      (rec.scenario === "cafe" ||
        rec.scenario === "street" ||
        rec.scenario === "travel") &&
      rec.format !== "product_review"
    ) {
      return (
        VIRAL_PLAYBOOKS.find((pb) => pb.id === "street_visual_vibe") ??
        VIRAL_PLAYBOOKS[0]
      );
    }
    if (rec.format === "outfit_transformation") {
      return (
        VIRAL_PLAYBOOKS.find((pb) => pb.id === "pijama_transform") ??
        VIRAL_PLAYBOOKS[0]
      );
    }
    if (rec.format === "product_review") {
      return (
        VIRAL_PLAYBOOKS.find((pb) => pb.id === "talking_head_stress_test") ??
        VIRAL_PLAYBOOKS[0]
      );
    }
    return (
      VIRAL_PLAYBOOKS.find((pb) => pb.defaultFormat === rec.format) ??
      VIRAL_PLAYBOOKS[0]
    );
  }

  function applyRecommendedConcept(rec: RecommendedConcept) {
    setFormat(rec.format);
    setScenario(rec.scenario);
    setCreativeStyleId(rec.creativeStyle);
    setMakeupPresetId(pickSuggestedMakeupForScenario(rec.scenario));
    // Auto-match best Viral Playbook structure by category + scenario + format without overwriting scenario
    const matchedPb = pickMatchingPlaybook(rec);
    setPlaybookId(matchedPb.id);
    setDeliveryMode(matchedPb.defaultDeliveryMode);
    setAsmrPreset(matchedPb.defaultAsmrPreset);
    setSceneCount(null);
    if (rec.scenario === "koc_home" && data?.koc?.homeBackgrounds?.length) {
      setBackgroundImageUrl(data.koc.homeBackgrounds[0].imageUrl);
      setBackgroundLabel(data.koc.homeBackgrounds[0].name);
    } else if (rec.scenario !== "koc_home") {
      setBackgroundImageUrl(null);
      setBackgroundLabel(null);
    }
    showToast(
      `Đã đồng bộ trọn bộ Concept + Playbook (${matchedPb.label}) & Makeup phù hợp!`
    );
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
      showToast("Đã bỏ chọn cấu trúc Playbook (tự do theo 3 trục).");
      return;
    }
    // Only apply script structure, delivery mode & ASMR default — NEVER overwrite user's chosen Concept (Format / Scenario / Style)!
    setPlaybookId(pb.id);
    setDeliveryMode(pb.defaultDeliveryMode);
    setAsmrPreset(pb.defaultAsmrPreset);
    setSceneCount(null);
    showToast(
      `Đã chọn cấu trúc kịch bản: ${pb.label} (giữ nguyên bối cảnh "${getScenarioMeta(scenario).label}")`
    );
  }

  async function handleGenerateBrief() {
    setError(null);
    setGeneratingBrief(true);
    try {
      // Ensure Music-First track is persisted to R2 before creating brief so reload NEVER loses it!
      let persistedBgmUrl = step2AudioConfig.bgmTrackUrl;
      if (!persistedBgmUrl && step2AudioConfig.musicFile) {
        persistedBgmUrl = await uploadFileToServer(
          step2AudioConfig.musicFile,
          "videos"
        );
        setStep2AudioConfig((prev) => ({
          ...prev,
          bgmTrackUrl: persistedBgmUrl,
        }));
      }

      const res = await fetch(`/api/products/${productId}/brief`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          format,
          scenario,
          backgroundImageUrl,
          backgroundLabel,
          makeupPresetId,
          hairPresetId,
          creativeStyleId,
          playbookId,
          deliveryMode,
          sceneCount,
          asmrPreset,
          motionMode,
          trendSelectionMode,
          bgmTrackUrl: persistedBgmUrl || null,
          audioBeatMap: step2AudioConfig.audioBeatMap || null,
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
      const now = new Date();
      const timeLabel = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
      setStoryboardFreshBanner({
        timeLabel,
        sceneCount: json.brief.scenes.length,
        briefId: json.brief.id,
      });
      setDirectorSubTab("storyboard");
      showToast("Creative Director đã tạo Video Brief & Storyboard!");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi Agent 03.");
    } finally {
      setGeneratingBrief(false);
    }
  }

  async function handleSaveBriefEdits(
    nextStatus?: "draft" | "approved",
    opts?: {
      silentToast?: boolean;
      overrideScenes?: VideoBriefScene[];
      briefSnapshot?: VideoBrief;
    }
  ): Promise<VideoBrief | null> {
    const baseBrief = opts?.briefSnapshot ?? activeBrief;
    if (!baseBrief || !editBrief) return null;
    setSavingBrief(true);
    setError(null);
    try {
      const saByNum = new Map(
        (activeAsset?.sceneAssets ?? []).map((sa) => [sa.sceneNumber, sa])
      );
      const sourceScenes = opts?.overrideScenes ?? editBrief.scenes;
      const syncedScenes = sourceScenes.map((sc) => {
        const sa = saByNum.get(sc.sceneNumber);
        const isLockedByMedia = Boolean(
          sa?.angleImageUrl || sa?.videoUrl || sa?.veoOperationName
        );
        if (isLockedByMedia) return sc;
        return {
          ...sc,
          motionMode,
          trendSelectionMode,
        };
      });
      const res = await fetch(`/api/products/${productId}/brief`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          briefId: baseBrief.id,
          expectedBriefVersion: computeBriefVersion(baseBrief),
          ...editBrief,
          scenes: syncedScenes,
          makeupPresetId,
          hairPresetId,
          ...(nextStatus ? { status: nextStatus } : {}),
        }),
      });
      const rawText = await res.text();
      let json: {
        brief?: VideoBrief;
        conflict?: boolean;
        incompletePrompts?: boolean;
        missingSceneNumbers?: number[];
        staleSceneNumbers?: number[];
        error?: string;
      } = {};
      try {
        json = JSON.parse(rawText);
      } catch {
        throw new Error(`Lưu Brief gặp lỗi phản hồi (HTTP ${res.status}).`);
      }
      if (!res.ok || !json.brief) {
        if (res.status === 400 && json.incompletePrompts) {
          const combined = Array.from(
            new Set([
              ...(json.missingSceneNumbers ?? []),
              ...(json.staleSceneNumbers ?? []),
            ])
          ).sort((a, b) => a - b);
          if (combined.length > 0) {
            setMissingImagePromptScenes(combined);
          }
          const msg =
            json.error ||
            "Chưa đủ Image Prompt khớp cấu hình hiện tại — hãy biên soạn lại trước khi duyệt.";
          setError(msg);
          showToast(msg);
          return null;
        }
        if (res.status === 409) {
          const msg =
            json.error ||
            "Kịch bản đã được lưu ở tab khác — bản nháp hiện tại của bạn vẫn được giữ nguyên.";
          setError(msg);
          showToast(msg);
          return null;
        }
        throw new Error(json.error || "Lưu Brief thất bại.");
      }
      const savedBrief = json.brief;
      setData((prev) =>
        prev
          ? {
              ...prev,
              briefs: prev.briefs.map((b) =>
                b.id === savedBrief.id ? savedBrief : b
              ),
            }
          : prev
      );
      if (!opts?.silentToast) {
        showToast(
          nextStatus === "approved"
            ? "Đã duyệt Kịch bản & Storyboard!"
            : "Đã lưu chỉnh sửa Video Brief!"
        );
      }

      // Ý 2: Auto-trigger Social Copy ngầm CHỈ KHI Brief đã thực sự chuyển sang approved
      if (nextStatus === "approved" && autoSocialOnApprove) {
        const briefIdToGenerate = savedBrief.id;
        const alreadyHasPost = (data?.socialPosts ?? []).some(
          (sp) => sp.briefId === briefIdToGenerate
        );
        if (!alreadyHasPost && !generatingSocial) {
          setGeneratingSocial(true);
          fetch(`/api/products/${productId}/social`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ briefId: briefIdToGenerate }),
          })
            .then((r) => r.json())
            .then((socialJson: { socialPost?: SocialPost }) => {
              if (socialJson.socialPost) {
                setData((prev) =>
                  prev
                    ? {
                        ...prev,
                        socialPosts: [socialJson.socialPost!, ...prev.socialPosts],
                      }
                    : prev
                );
                showToast("Đã tự động tạo sẵn Social Copy + link đồ phối ở Tab 5!");
              }
            })
            .catch(() => {
              // Silent background fallback — user can still click manually in Tab 5
            })
            .finally(() => {
              setGeneratingSocial(false);
            });
        }
      }
      return savedBrief;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi lưu Brief.");
      return null;
    } finally {
      setSavingBrief(false);
    }
  }

  // Chặng 2 (Issue #3): Lưu nháp trước -> Agent 03b sinh Image Prompt -> CHỈ duyệt & mở Step 3 + trigger Social Copy khi 100% cảnh bắt buộc đã có Image Prompt hợp lệ
  async function handleApproveBriefAndCompileImages(
    retrySceneNumbers?: number[]
  ) {
    if (!activeBrief) return;
    // Step A: Save current edits FIRST without setting approved (never approve or trigger Social Copy before Image Prompts finish!)
    const draftBrief = await handleSaveBriefEdits(undefined, {
      silentToast: true,
    });
    if (!draftBrief) return;

    setCompilingImagePrompts(true);
    setError(null);
    try {
      const effectiveMotion = normalizeMotionMode(motionMode);
      const effectiveTrendSel = normalizeTrendSelectionMode(trendSelectionMode);
      const res = await fetch(
        `/api/products/${productId}/brief/compile-image-prompts`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            briefId: draftBrief.id,
            motionMode: effectiveMotion,
            trendSelectionMode: effectiveTrendSel,
            forceRegenerate: false,
            ...(retrySceneNumbers && retrySceneNumbers.length > 0
              ? { sceneNumbers: retrySceneNumbers }
              : {}),
          }),
        }
      );
      const raw = await res.text();
      let json: {
        brief?: VideoBrief;
        product?: Product;
        compiledSceneNumbers?: number[];
        skippedSceneNumbers?: number[];
        missingSceneNumbers?: number[];
        allRequiredCompiled?: boolean;
        error?: string;
      } = {};
      try {
        json = JSON.parse(raw);
      } catch {
        throw new Error(
          res.status === 504
            ? "Biên soạn Image Prompt quá thời gian (HTTP 504) — các cảnh đã xong vẫn được giữ nguyên, hãy bấm thử lại cảnh thiếu."
            : `Lỗi phản hồi khi biên soạn Image Prompt (HTTP ${res.status}).`
        );
      }
      if (!res.ok || !json.brief) {
        throw new Error(json.error || "Biên soạn Image Prompt thất bại.");
      }

      const compiledBrief = json.brief;
      setData((prev) =>
        prev
          ? {
              ...prev,
              product: json.product ?? prev.product,
              briefs: prev.briefs.map((b) =>
                b.id === compiledBrief.id ? compiledBrief : b
              ),
            }
          : prev
      );
      setEditBrief((prev) =>
        prev ? { ...prev, scenes: compiledBrief.scenes } : prev
      );

      const missing = Array.isArray(json.missingSceneNumbers)
        ? json.missingSceneNumbers
        : [];
      if (missing.length > 0 || json.allRequiredCompiled === false) {
        setMissingImagePromptScenes(missing);
        const missingLabel = missing.map((n) => `SC-0${n}`).join(", ");
        const partialMsg = `Chưa thể duyệt Brief vì còn thiếu Image Prompt ở: ${missingLabel}. Kết quả các cảnh đã xong đã được lưu — hãy bấm "Thử lại cảnh thiếu".`;
        setError(partialMsg);
        showToast(partialMsg);
        return;
      }

      // Step B: All required Image Prompts are valid -> NOW approve brief & trigger Social Copy
      setMissingImagePromptScenes([]);
      const approvedBrief = await handleSaveBriefEdits("approved", {
        silentToast: true,
        overrideScenes: compiledBrief.scenes,
        briefSnapshot: compiledBrief,
      });
      if (!approvedBrief) return;

      const compiledCount = json.compiledSceneNumbers?.length ?? 0;
      showToast(
        compiledCount > 0
          ? `Đã hoàn tất Image Prompt (${compiledCount} cảnh) & duyệt Kịch bản → Sang Image Studio!`
          : "Đã duyệt Kịch bản & mở khóa Image Studio!"
      );
      setActiveTab("images");
    } catch (e) {
      const saByNum = new Map(
        (activeAsset?.sceneAssets ?? []).map((sa) => [sa.sceneNumber, sa])
      );
      const stillMissing = (draftBrief.scenes ?? [])
        .filter(
          (s) =>
            !saByNum.get(s.sceneNumber)?.angleImageUrl &&
            (s.imagePrompt || "").trim().length < 30
        )
        .map((s) => s.sceneNumber);
      if (stillMissing.length > 0) {
        setMissingImagePromptScenes(stillMissing);
      }
      const msg =
        e instanceof Error
          ? e.message
          : "Lỗi biên soạn Image Prompt (Chặng 2).";
      setError(msg);
      showToast(msg);
    } finally {
      setCompilingImagePrompts(false);
    }
  }

  // Chặng 3 (Single Scene, Issue #6): Merge strictly by briefId + sceneNumber (never clobbers sibling scenes)
  async function handleRunVisionVideoPromptForScene(
    sceneNumber: number,
    forceRegenerate = true,
    briefSnapshotOverride?: VideoBrief,
    clipIndex?: number
  ): Promise<{ ok: boolean; skipped?: boolean; error?: string }> {
    const targetBrief = briefSnapshotOverride ?? activeBrief;
    if (!targetBrief) return { ok: false, error: "Chưa có Brief." };
    const targetBriefId = targetBrief.id;
    setVisionRunningScenes((prev) =>
      prev.includes(sceneNumber) ? prev : [...prev, sceneNumber]
    );
    setVisionFailedScenes((prev) => {
      if (!(sceneNumber in prev)) return prev;
      const next = { ...prev };
      delete next[sceneNumber];
      return next;
    });
    try {
      const currentScene = (targetBrief.scenes ?? []).find(
        (s) => s.sceneNumber === sceneNumber
      );
      const uiMotion = normalizeMotionMode(motionMode);
      const uiTrendSel = normalizeTrendSelectionMode(trendSelectionMode);
      const sceneMotion = currentScene?.motionMode;
      const sceneTrendSel = currentScene?.trendSelectionMode;
      const res = await fetch("/api/producer/vision-video-prompt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          briefId: targetBriefId,
          sceneNumber,
          ...(typeof clipIndex === "number" && clipIndex >= 0 ? { clipIndex } : {}),
          forceRegenerate,
          ...(sceneMotion !== uiMotion ? { motionModeOverride: uiMotion } : {}),
          ...(sceneTrendSel !== uiTrendSel
            ? { trendSelectionModeOverride: uiTrendSel }
            : {}),
        }),
      });
      const raw = await res.text();
      let json: {
        briefId?: number;
        brief?: VideoBrief;
        updatedScene?: VideoBriefScene | null;
        observedStartFrameVi?: string;
        skipped?: boolean;
        error?: string;
      } = {};
      try {
        json = JSON.parse(raw);
      } catch {
        throw new Error(
          res.status === 504
            ? `Vision Director quá thời gian (HTTP 504) cho SC-0${sceneNumber}.`
            : `Lỗi phản hồi Vision Director (HTTP ${res.status}).`
        );
      }
      if (!res.ok) {
        throw new Error(
          json.error || `Vision Director thất bại ở SC-0${sceneNumber}.`
        );
      }

      // Issue #6: Merge ONLY the updated scene by briefId + sceneNumber to prevent clobbering concurrent edits
      const mergedScene =
        json.updatedScene ??
        json.brief?.scenes?.find((s) => s.sceneNumber === sceneNumber) ??
        null;
      if (mergedScene && !json.skipped) {
        const respBriefId = json.briefId ?? targetBriefId;
        setData((prev) =>
          prev
            ? {
                ...prev,
                briefs: prev.briefs.map((b) =>
                  b.id !== respBriefId
                    ? b
                    : {
                        ...b,
                        scenes: (b.scenes ?? []).map((s) =>
                          s.sceneNumber === sceneNumber ? mergedScene : s
                        ),
                      }
                ),
              }
            : prev
        );
        setEditBrief((prev) => {
          if (!prev || activeBriefIdRef.current !== respBriefId) return prev;
          return {
            ...prev,
            scenes: prev.scenes.map((s) =>
              s.sceneNumber === sceneNumber ? mergedScene : s
            ),
          };
        });
      }
      if (forceRegenerate && !json.skipped) {
        showToast(
          json.observedStartFrameVi
            ? `SC-0${sceneNumber} đã khớp ảnh thật: ${json.observedStartFrameVi}`
            : `Đã viết lại Prompt Video 4 lớp từ ảnh thật cho SC-0${sceneNumber}!`
        );
      }
      return { ok: true, skipped: Boolean(json.skipped) };
    } catch (e) {
      const errMsg =
        e instanceof Error ? e.message : `Lỗi Vision Director SC-0${sceneNumber}.`;
      setVisionFailedScenes((prev) => ({ ...prev, [sceneNumber]: errMsg }));
      if (forceRegenerate) {
        setError(errMsg);
        showToast(errMsg);
      }
      return { ok: false, error: errMsg };
    } finally {
      setVisionRunningScenes((prev) => prev.filter((n) => n !== sceneNumber));
    }
  }

  // Helper: compute live Vision input fingerprint for a scene (Issue #2)
  function computeExpectedVisionFingerprintForScene(
    briefSnapshot: VideoBrief,
    scene: VideoBriefScene,
    sceneIndex: number,
    imageUrl: string | null | undefined
  ): string | null {
    if (!imageUrl || !data?.product) return null;
    const isLb = isLookbookCampaign(data.product);
    const lbCfg = resolveLookbookConfig(data.product);
    const effMotion = normalizeMotionMode(motionMode);
    const effTrendSel = normalizeTrendSelectionMode(trendSelectionMode);
    const stylingItems = data.product.stylingItems ?? [];
    const assignedStyling = isLb
      ? stylingItems.find(
          (item) =>
            scene.assignedWardrobeItemId != null &&
            item.wardrobeItemId === scene.assignedWardrobeItemId
        )
      : null;
    const outfitLockText = isLb
      ? assignedStyling?.englishVisualLock || assignedStyling?.name || scene.title
      : `${data.product.analysis?.englishProductLockPrompt || ""} ${stylingItems.map((i) => i.englishVisualLock).join(" ")}`;
    const lookIndex = isLb
      ? (briefSnapshot.scenes ?? [])
          .slice(0, sceneIndex)
          .filter((s) => s.sceneRole !== "intro_bundle").length
      : sceneIndex;
    const danceEligible = isSceneDanceEligible(scene, effMotion);
    const shouldForceReassign = effTrendSel !== scene.trendSelectionMode;
    const effTrendId = danceEligible
      ? resolveTrendPresetForScene({
          selectionMode: effTrendSel,
          outfitText: `${scene.title} ${outfitLockText}`,
          sceneIndex: lookIndex,
          productCategory: data.product.category,
          audioBeatMap: briefSnapshot.audioBeatMap ?? null,
          existingPresetId: scene.trendPresetId ?? null,
          forceReassign: shouldForceReassign,
        })
      : null;
    const isLipSync =
      briefSnapshot.deliveryMode === "veo_talking_head" &&
      scene.speakingMode === "veo_lip_sync" &&
      Boolean(scene.voice?.trim());
    const clipSec: 4 | 6 | 8 = effTrendId
      ? (scene.recommendedClipSec ??
          TIKTOK_TREND_PRESET_MAP[effTrendId].recommendedClipSec)
      : isLipSync
        ? 8
        : scene.recommendedClipSec ??
          (lbCfg?.templateId === "doorway_walk_editorial"
            ? 6
            : scene.durationSec <= 5
              ? 4
              : 8);
    return computeVisionVideoInputFingerprint({
      imageUrl,
      motionMode: effMotion,
      trendSelectionMode: effTrendSel,
      trendPresetId: effTrendId,
      speakingMode: scene.speakingMode,
      voice: scene.voice,
      asmrPreset: scene.asmrPreset || briefSnapshot.asmrPreset || "none",
      actionDescription: scene.actionDescription,
      recommendedClipSec: clipSec,
      audioBeatMap: briefSnapshot.audioBeatMap ?? null,
    });
  }

  // Chặng 3 (Batch on Step 3 Approval — Issues #2 & #6): Serialized queue + fingerprint stale check + partial-success friendly
  async function runVisionDirectorBatchForApprovedImages(
    briefSnapshot: VideoBrief,
    assetSnapshot: VideoAsset
  ): Promise<{ total: number; succeeded: number; failed: number }> {
    const isLb = data?.product ? isLookbookCampaign(data.product) : false;
    const saMap = new Map(
      (assetSnapshot.sceneAssets ?? []).map((sa) => [sa.sceneNumber, sa])
    );
    const eligibleNumbers = (briefSnapshot.scenes ?? [])
      .filter((sc, idx) => {
        const sa = saMap.get(sc.sceneNumber);
        const effectiveImg =
          sa?.angleImageUrl || (!isLb ? assetSnapshot.masterTryOnImageUrl : null);
        if (!effectiveImg) return false;
        if (sa?.videoUrl || sa?.veoOperationName) return false;
        const isUserEditedVeo =
          sc.veoPromptSource === "user_edited" ||
          (sc.veoPromptSource === undefined &&
            sc.promptSource === "user_edited" &&
            (sc.veoVideoPrompt || "").trim().length >= 30);
        if (isUserEditedVeo) return false;

        // Issue #2: Only skip if vision_from_image AND input fingerprint still matches exact Step 3 image + preset
        if (sc.veoPromptSource === "vision_from_image") {
          const liveFp = computeExpectedVisionFingerprintForScene(
            briefSnapshot,
            sc,
            idx,
            effectiveImg
          );
          if (
            liveFp &&
            sc.veoPromptInputFingerprint &&
            sc.veoPromptInputFingerprint === liveFp
          ) {
            return false;
          }
        }
        return true;
      })
      .map((sc) => sc.sceneNumber);

    if (eligibleNumbers.length === 0) {
      return { total: 0, succeeded: 0, failed: 0 };
    }

    let completed = 0;
    let succeeded = 0;
    let failed = 0;
    const total = eligibleNumbers.length;
    setVisionProgressText(`Vision Director đang phân tích ảnh thật 0/${total}...`);

    try {
      // Issue #6: Serialized queue eliminates concurrent DB CAS / React state overwrite races
      for (const sceneNum of eligibleNumbers) {
        const r = await handleRunVisionVideoPromptForScene(
          sceneNum,
          false,
          briefSnapshot
        );
        completed += 1;
        setVisionProgressText(
          `Vision Director đang phân tích ảnh thật ${completed}/${total}...`
        );
        if (r.ok && !r.skipped) succeeded += 1;
        else if (!r.ok) failed += 1;
      }

      if (failed > 0 && succeeded > 0) {
        showToast(
          `Vision Director xong ${succeeded}/${total} cảnh (${failed} cảnh lỗi — bấm "Thử lại Vision" ngay ở Bước 4).`
        );
      } else if (failed > 0 && succeeded === 0) {
        showToast(
          `Vision Director gặp lỗi tạm thời (${failed} cảnh) — đã mở Bước 4, hãy bấm "Thử lại Vision" trên từng cảnh.`
        );
      } else if (succeeded > 0) {
        showToast(
          `Vision Director đã viết Prompt Video 4 lớp khớp ảnh thật cho ${succeeded} cảnh!`
        );
      }
      return { total, succeeded, failed };
    } finally {
      setVisionProgressText(null);
    }
  }

  async function handleApplyRealismScenePatch(
    sceneNumber: number,
    patch: Partial<VideoBriefScene>,
    expectedSceneFingerprint: string
  ) {
    if (!activeBrief) return;
    setError(null);
    const res = await fetch(`/api/products/${productId}/brief`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        briefId: activeBrief.id,
        scenePatch: {
          sceneNumber,
          patch,
          expectedSceneFingerprint,
        },
      }),
    });
    const raw = await res.text();
    let json: {
      brief?: VideoBrief;
      scene?: VideoBriefScene;
      conflict?: boolean;
      locked?: boolean;
      error?: string;
    } = {};
    try {
      json = JSON.parse(raw);
    } catch {
      const msg = `Lưu sửa cảnh SC-0${sceneNumber} thất bại (HTTP ${res.status}).`;
      setError(msg);
      throw new Error(msg);
    }
    if (!res.ok || !json.brief || !json.scene) {
      const msg =
        json.error ||
        (res.status === 409
          ? "Cảnh đã thay đổi ở tab khác — bản nháp vẫn được giữ để đối chiếu."
          : `Lưu sửa cảnh SC-0${sceneNumber} thất bại.`);
      setError(msg);
      showToast(msg);
      const conflictErr = new Error(msg) as Error & {
        conflict?: boolean;
        locked?: boolean;
      };
      conflictErr.conflict = Boolean(json.conflict || res.status === 409);
      conflictErr.locked = Boolean(json.locked);
      throw conflictErr;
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
    setEditBrief((prev) =>
      prev
        ? {
            ...prev,
            scenes: prev.scenes.map((s) =>
              s.sceneNumber === sceneNumber ? json.scene! : s
            ),
          }
        : prev
    );
    showToast(`Đã áp dụng sửa cục bộ cho cảnh SC-0${sceneNumber}!`);
  }

  async function handleRepairBrief() {
    if (!activeBrief || !editBrief) return;
    setRepairingBrief(true);
    setError(null);
    try {
      const res = await fetch(`/api/products/${productId}/brief/repair`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          briefId: activeBrief.id,
          expectedBriefVersion: computeBriefVersion(activeBrief),
          hook3s: editBrief.hook3s,
          cta: editBrief.cta,
          voiceoverScript: editBrief.voiceoverScript,
          scenes: editBrief.scenes,
        }),
      });
      const rawText = await res.text();
      let json: {
        brief?: VideoBrief;
        beforeScore?: number;
        afterScore?: number;
        repairSummaryVi?: string;
        conflict?: boolean;
        error?: string;
      } = {};
      try {
        json = JSON.parse(rawText);
      } catch {
        throw new Error(`AI tự sửa lỗi kịch bản lỗi phản hồi (HTTP ${res.status}).`);
      }
      if (!res.ok || !json.brief) {
        if (res.status === 409) {
          const msg =
            json.error ||
            "Kịch bản đã thay đổi hoặc đã khóa media — bản nháp hiện tại vẫn được giữ.";
          setError(msg);
          showToast(msg);
          return;
        }
        throw new Error(json.error || "AI tự sửa lỗi kịch bản thất bại.");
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
      setEditBrief((prev) =>
        prev
          ? {
              ...prev,
              hook3s: json.brief!.hook3s,
              cta: json.brief!.cta,
              voiceoverScript: json.brief!.voiceoverScript ?? "",
              scenes: json.brief!.scenes,
            }
          : prev
      );
      showToast(
        `AI đã sửa lỗi kịch bản (${json.beforeScore ?? "?"} → ${json.afterScore ?? "?"}/100): ${json.repairSummaryVi || "Hoàn tất!"}`
      );
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "AI tự sửa lỗi kịch bản thất bại."
      );
    } finally {
      setRepairingBrief(false);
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

  async function handleRecompileScene(idx: number) {
    if (!activeBrief || !editBrief) return;
    const rawScene = editBrief.scenes[idx];
    if (!rawScene) return;
    const cleanedScene: VideoBriefScene = {
      ...rawScene,
      microActions: (rawScene.microActions ?? [])
        .map((s) => s.trim())
        .filter(Boolean),
      productFocus: (rawScene.productFocus ?? [])
        .map((s) => s.trim())
        .filter(Boolean),
    };
    setError(null);
    setRecompilingSceneNum(cleanedScene.sceneNumber);
    try {
      const savedSceneForFp =
        activeBrief.scenes.find((s) => s.sceneNumber === cleanedScene.sceneNumber) ??
        rawScene;
      const res = await fetch(
        `/api/products/${productId}/brief/scene-recompile`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            briefId: activeBrief.id,
            sceneNumber: cleanedScene.sceneNumber,
            sceneIndex: idx,
            scene: cleanedScene,
            expectedSceneFingerprint: computeSceneFingerprint(savedSceneForFp),
          }),
        }
      );
      const rawText = await res.text();
      let json: {
        brief?: VideoBrief;
        scene?: VideoBriefScene;
        conflict?: boolean;
        error?: string;
      } = {};
      try {
        json = JSON.parse(rawText);
      } catch {
        throw new Error(`Tạo lại Prompt cảnh lỗi phản hồi (HTTP ${res.status}).`);
      }
      if (!res.ok || (!json.brief && !json.scene)) {
        if (res.status === 409) {
          const msg =
            json.error ||
            "Cảnh đã thay đổi hoặc đã khóa media — bản nháp hiện tại vẫn được giữ.";
          setError(msg);
          showToast(msg);
          return;
        }
        throw new Error(json.error || "Tạo lại Prompt cảnh thất bại.");
      }
      if (json.brief) {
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
      }
      if (json.scene) {
        setEditBrief((prev) => {
          if (!prev) return prev;
          const nextScenes = [...prev.scenes];
          nextScenes[idx] = json.scene!;
          return { ...prev, scenes: nextScenes };
        });
      }
      showToast(
        `Đã tạo lại Prompt Ảnh & Veo 3 cho Cảnh SC-0${cleanedScene.sceneNumber} và tự lưu DB!`
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi tạo lại Prompt cảnh.");
    } finally {
      setRecompilingSceneNum(null);
    }
  }

  function appendTryOnFeedback(snippet: string) {
    const clean = snippet.trim();
    if (!clean) return;
    setTryOnFeedbackNote((prev) => {
      const trimmed = prev.trim();
      if (!trimmed) return clean;
      if (trimmed.includes(clean)) return trimmed;
      return `${trimmed}; ${clean}`;
    });
  }

  async function handleGenerateAndDownloadOutfitBoard(
    items: StylingAccessoryItem[]
  ) {
    setError(null);
    setOutfitBoardLoading(true);
    try {
      const result = await renderOutfitBoard(items);
      setOutfitBoardPreviewUrl(result.dataUrl);
      const blobUrl = URL.createObjectURL(result.blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = `outfit-board-campaign-${productId}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 4000);
      showToast(
        `Đã tạo & tải Outfit Board (${result.includedCount} món) — đính kèm 1 ảnh này sang Google Flow!`
      );
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Không thể ghép ảnh Outfit Board."
      );
    } finally {
      setOutfitBoardLoading(false);
    }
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
      const rawText = await res.text();
      let json: { videoAsset?: VideoAsset; error?: string } = {};
      try {
        json = JSON.parse(rawText);
      } catch {
        throw new Error(
          res.status === 504
            ? "Máy chủ AI Vision QA bị quá thời gian phản hồi (HTTP 504). Hãy bấm 'Chấm lại' để thử lại."
            : `Lỗi phản hồi máy chủ (HTTP ${res.status}). Hãy thử lại.`
        );
      }
      if (!res.ok || !json.videoAsset) {
        throw new Error(json.error || "Thao tác Try-on thất bại.");
      }
      upsertAssetInState(json.videoAsset);

      if (action === "generate" || action === "manual") {
        if (action === "generate") setTryOnFeedbackNote("");
        const shouldAutoQa = action === "generate" || autoQaMasterOnUpload;
        if (!shouldAutoQa) {
          showToast("Đã lưu ảnh Master Try-on (tắt tự động QA để tiết kiệm token).");
        } else {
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
            const qaRaw = await qaRes.text();
            let qaJson: { videoAsset?: VideoAsset; error?: string } = {};
            try {
              qaJson = JSON.parse(qaRaw);
            } catch {
              const timeoutMsg =
                qaRes.status === 504
                  ? "Đã lưu ảnh Try-on, nhưng AI Vision QA bị quá thời gian (HTTP 504). Bạn hãy bấm 'Chấm lại' để thử lại."
                  : `Đã lưu ảnh Try-on, nhưng AI Vision QA lỗi phản hồi (HTTP ${qaRes.status}). Hãy bấm 'Chấm lại'.`;
              setError(timeoutMsg);
              showToast(timeoutMsg);
              return;
            }
            if (qaRes.ok && qaJson.videoAsset) {
              upsertAssetInState(qaJson.videoAsset);
              showToast("Đã hoàn tất ảnh Master Try-on & chấm điểm AI QA!");
            } else {
              const errMsg =
                qaJson.error ||
                "Đã lưu ảnh Try-on nhưng chấm QA chưa thành công — bấm 'Chấm lại' để thử lại.";
              setError(errMsg);
              showToast(errMsg);
            }
          } catch {
            const busyMsg =
              "Đã lưu ảnh Try-on (AI QA đang bận hoặc mất kết nối — hãy bấm 'Chấm lại').";
            setError(busyMsg);
            showToast(busyMsg);
          }
        }
      } else {
        let visionSummary = { total: 0, succeeded: 0, failed: 0 };
        const isPhotoOnly = isLookbookPhotoMode(data?.product);
        if (action === "approve_images" && approved !== false) {
          if (isPhotoOnly) {
            setActiveTab("social");
          } else {
            visionSummary = await runVisionDirectorBatchForApprovedImages(
              activeBrief,
              json.videoAsset
            );
            setActiveTab("video");
          }
        }
        if (
          !(action === "approve_images" && approved !== false && visionSummary.total > 0)
        ) {
          showToast(
            action === "qa"
              ? "Đã chấm điểm QA độ khớp sản phẩm!"
              : action === "select_history"
                ? "Đã khôi phục phiên bản ảnh Try-on trước đó!"
                : approved !== false
                  ? isPhotoOnly
                    ? "Đã duyệt Bộ Ảnh & chuyển sang Bước 04 · Caption & Đăng bài!"
                    : "Đã duyệt Bộ Ảnh & mở khóa Bước 04 · Video Studio!"
                  : "Đã bỏ duyệt ảnh để chỉnh sửa lại."
          );
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi Image Studio.");
    } finally {
      setTryOnLoading(false);
    }
  }

  async function handleQaAngle(
    sceneNumber: number,
    croppedOutfitDataUrl?: string | null
  ) {
    if (!activeBrief) return;
    setError(null);
    setAngleQaLoadingScenes((prev) =>
      prev.includes(sceneNumber) ? prev : [...prev, sceneNumber]
    );
    try {
      const res = await fetch("/api/producer/angle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "qa",
          briefId: activeBrief.id,
          sceneNumber,
          croppedOutfitDataUrl: croppedOutfitDataUrl || null,
        }),
      });
      const rawText = await res.text();
      let json: {
        qaReport?: TryOnQaReport;
        stale?: boolean;
        staleReasonVi?: string;
        videoAsset?: VideoAsset;
        brief?: VideoBrief;
        error?: string;
      } = {};
      try {
        json = JSON.parse(rawText);
      } catch {
        throw new Error(
          `QA ảnh SC-0${sceneNumber} gặp lỗi phản hồi máy chủ (HTTP ${res.status}).`
        );
      }
      if (!res.ok || !json.qaReport) {
        throw new Error(json.error || `QA ảnh góc SC-0${sceneNumber} thất bại.`);
      }
      if (json.videoAsset) {
        upsertAssetInState(json.videoAsset);
      }
      if (json.stale || json.qaReport.stale) {
        setAngleQaReports((prev) => {
          const next = { ...prev };
          delete next[sceneNumber];
          return next;
        });
        showToast(
          json.staleReasonVi ||
            `Ảnh SC-0${sceneNumber} đã thay đổi trong lúc chấm QA — kết quả cũ đã bị bỏ qua.`
        );
        return;
      }
      if (json.brief) {
        const updatedBrief = json.brief;
        setData((prev) =>
          prev
            ? {
                ...prev,
                briefs: prev.briefs.map((b) =>
                  b.id === updatedBrief.id ? updatedBrief : b
                ),
              }
            : prev
        );
        setEditBrief((prev) =>
          prev ? { ...prev, scenes: updatedBrief.scenes } : prev
        );
      }
      setAngleQaReports((prev) => ({ ...prev, [sceneNumber]: json.qaReport! }));
      showToast(
        json.brief
          ? `QA ảnh SC-0${sceneNumber}: ${json.qaReport.overallScore}/100 · Đã tự cập nhật Prompt gốc!`
          : `QA ảnh SC-0${sceneNumber}: ${json.qaReport.overallScore}/100`
      );
    } catch (e) {
      const msg =
        e instanceof Error ? e.message : `Lỗi QA ảnh góc SC-0${sceneNumber}.`;
      setError(msg);
      showToast(msg);
    } finally {
      setAngleQaLoadingScenes((prev) => prev.filter((n) => n !== sceneNumber));
    }
  }

  function cancelBatchQa() {
    cancelBatchQaRef.current = true;
    angleQaQueueRef.current = [];
    setAngleQaQueuedScenes([]);
    showToast("Đã dừng hàng đợi chấm QA sau Look hiện tại.");
  }

  async function enqueueAngleQa(
    tasks: Array<{ sceneNumber: number; croppedOutfitDataUrl?: string | null }>,
    trackBatchProgress = false
  ) {
    if (!activeBrief || tasks.length === 0) return;

    // Deduplicate against currently queued or running scenes
    const existingSet = new Set([
      ...angleQaQueueRef.current.map((t) => t.sceneNumber),
      ...angleQaLoadingScenes,
    ]);
    const freshTasks = tasks.filter((t) => !existingSet.has(t.sceneNumber));
    if (freshTasks.length === 0) return;

    angleQaQueueRef.current.push(...freshTasks);
    setAngleQaQueuedScenes(
      angleQaQueueRef.current.map((t) => t.sceneNumber)
    );

    if (qaQueueRunningRef.current) {
      if (trackBatchProgress) {
        setBatchQaProgress((prev) =>
          prev
            ? { ...prev, total: prev.total + freshTasks.length }
            : { current: 1, total: freshTasks.length }
        );
      }
      return;
    }

    qaQueueRunningRef.current = true;
    cancelBatchQaRef.current = false;
    let processed = 0;
    const totalPlanned = trackBatchProgress ? freshTasks.length : 0;
    if (trackBatchProgress) {
      setBatchQaProgress({ current: 1, total: totalPlanned });
    }

    try {
      while (angleQaQueueRef.current.length > 0 && !cancelBatchQaRef.current) {
        const nextTask = angleQaQueueRef.current.shift()!;
        setAngleQaQueuedScenes(
          angleQaQueueRef.current.map((t) => t.sceneNumber)
        );
        processed += 1;
        if (trackBatchProgress) {
          setBatchQaProgress((prev) => ({
            current: processed,
            total: Math.max(prev?.total ?? totalPlanned, processed + angleQaQueueRef.current.length),
          }));
        }
        await handleQaAngle(
          nextTask.sceneNumber,
          nextTask.croppedOutfitDataUrl
        );
      }
    } finally {
      qaQueueRunningRef.current = false;
      cancelBatchQaRef.current = false;
      angleQaQueueRef.current = [];
      setAngleQaQueuedScenes([]);
      setBatchQaProgress(null);
    }
  }

  async function extractVideoFrameDataUrl(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const video = document.createElement("video");
      const objectUrl = URL.createObjectURL(file);
      video.preload = "metadata";
      video.muted = true;
      video.playsInline = true;
      video.src = objectUrl;

      const cleanup = () => URL.revokeObjectURL(objectUrl);

      video.onloadedmetadata = () => {
        const targetTime = Math.min(0.8, Math.max(0.1, (video.duration || 1) * 0.2));
        video.currentTime = targetTime;
      };
      video.onseeked = () => {
        try {
          const maxDim = 480;
          const scale = Math.min(
            1,
            maxDim / Math.max(video.videoWidth || 360, video.videoHeight || 640)
          );
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round((video.videoWidth || 360) * scale));
          canvas.height = Math.max(1, Math.round((video.videoHeight || 640) * scale));
          const ctx = canvas.getContext("2d");
          ctx?.drawImage(video, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL("image/jpeg", 0.72);
          cleanup();
          resolve(dataUrl);
        } catch (err) {
          cleanup();
          reject(err);
        }
      };
      video.onerror = () => {
        cleanup();
        reject(new Error(`Không thể đọc khung hình của file ${file.name}`));
      };
    });
  }

  async function handleBulkSelectMp4Files(fileList: FileList) {
    if (!activeBrief) return;
    const files = Array.from(fileList)
      .filter((f) => f.type.startsWith("video/") || f.name.toLowerCase().endsWith(".mp4"))
      .slice(0, 6);
    if (files.length === 0) {
      setError("Vui lòng chọn các file video MP4.");
      return;
    }
    setError(null);
    setBulkMatching(true);
    try {
      const frames = await Promise.all(
        files.map(async (file, fileIndex) => ({
          fileIndex,
          file,
          frameDataUrl: await extractVideoFrameDataUrl(file),
        }))
      );

      const res = await fetch("/api/producer/bulk-match", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          briefId: activeBrief.id,
          items: frames.map((f) => ({
            fileIndex: f.fileIndex,
            fileName: f.file.name,
            frameBase64: f.frameDataUrl,
          })),
        }),
      });
      const json = (await res.json()) as {
        matches?: Array<{
          fileIndex: number;
          matchedSceneNumber: number;
          confidence: number;
          reasonVi: string;
          warningVi: string | null;
        }>;
        error?: string;
      };
      if (!res.ok || !json.matches) {
        throw new Error(json.error || "AI tự khớp cảnh thất bại.");
      }

      const matchMap = new Map(json.matches.map((m) => [m.fileIndex, m]));
      const fallbackScenes = activeBrief.scenes.map((s) => s.sceneNumber);
      setBulkPreviewItems(
        frames.map((f) => {
          const m = matchMap.get(f.fileIndex);
          return {
            fileIndex: f.fileIndex,
            file: f.file,
            frameDataUrl: f.frameDataUrl,
            matchedSceneNumber:
              m?.matchedSceneNumber ??
              fallbackScenes[Math.min(f.fileIndex, fallbackScenes.length - 1)] ??
              1,
            confidence: m?.confidence ?? 70,
            reasonVi: m?.reasonVi ?? "Tự xếp theo thứ tự",
            warningVi: m?.warningVi ?? null,
          };
        })
      );
      showToast(`AI đã khớp ${frames.length} clip! Hãy kiểm tra bảng xem trước rồi bấm Xác nhận upload.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi phân tích video hàng loạt.");
    } finally {
      setBulkMatching(false);
    }
  }

  async function handleConfirmBulkUpload() {
    if (!activeBrief || bulkPreviewItems.length === 0) return;
    setBulkUploading(true);
    setError(null);
    try {
      for (const item of bulkPreviewItems) {
        await handleUploadProVideo(item.matchedSceneNumber, item.file);
      }
      setBulkPreviewItems([]);
      showToast("Đã upload tất cả clip vào đúng từng cảnh trên R2!");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload hàng loạt thất bại.");
    } finally {
      setBulkUploading(false);
    }
  }

  function compileVeoPromptForScene(
    sc: VideoBriefScene,
    opts?: { inputMode?: VeoInputMode; hasAngleImage?: boolean }
  ): string {
    if (!data?.product || !activeBrief) return sc.veoVideoPrompt || "";
    const lookbookCfg = resolveLookbookConfig(data.product);
    const isLookbook = isLookbookCampaign(data.product);
    const resolvedInputMode: VeoInputMode =
      opts?.inputMode ??
      (isLookbook &&
      lookbookCfg?.templateId === "doorway_walk_editorial" &&
      sc.sceneRole !== "intro_bundle"
        ? "ingredients"
        : "first_frame");

    return buildFullVeoScenePrompt({
      scene: sc,
      productName: data.product.name,
      productCategory: data.product.category,
      selectedColor: data.product.selectedColor,
      productAnalysis: data.product.analysis,
      stylingItems: data.product.stylingItems ?? [],
      kocName: data.koc?.name,
      kocHeightCm: data.koc?.heightCm,
      kocWeightKg: data.koc?.weightKg,
      characterDna: data.koc?.characterDna,
      makeupPresetId:
        sc.makeupPresetId || activeBrief.makeupPresetId || makeupPresetId,
      makeupPresets: data.koc?.makeupPresets ?? [],
      hairPresetId:
        sc.hairPresetId || activeBrief.hairPresetId || hairPresetId,
      nailPresetId:
        sc.nailPresetId ||
        lookbookCfg?.nailPresetId ||
        nailPresetId ||
        getKocDefaultNailPresetId(
          data.koc?.makeupPresets,
          data.koc?.defaultNailPresetId
        ),
      actingMode: sc.actingMode || lookbookCfg?.actingMode || undefined,
      scenario: activeBrief.scenario,
      backgroundLabel: activeBrief.backgroundLabel,
      backgroundImageUrl: activeBrief.backgroundImageUrl,
      aestheticStyle: activeBrief.aestheticStyle,
      deliveryMode: activeBrief.deliveryMode,
      briefAsmrPreset: activeBrief.asmrPreset,
      inputMode: resolvedInputMode,
      hasAngleImage: opts?.hasAngleImage,
    });
  }

  async function handleRunMotionQa(
    sceneNumbers: number[],
    forceRefresh = false
  ) {
    if (!activeBrief) return;
    const targets = sceneNumbers.filter(
      (n) => !motionQaLoadingScenes.includes(n)
    );
    if (targets.length === 0) return;

    const briefIdAtStart = activeBrief.id;
    setMotionQaLoadingScenes((prev) =>
      Array.from(new Set([...prev, ...targets]))
    );
    setError(null);
    try {
      const requestedBatch = targets.slice(0, 3);
      const res = await fetch("/api/producer/motion-qa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          briefId: briefIdAtStart,
          sceneNumbers: requestedBatch,
          measuredDurations: sceneVideoDurationsRef.current,
          forceRefresh,
        }),
      });
      const raw = await res.text();
      let json: {
        videoAsset?: VideoAsset;
        results?: Record<string, SceneMotionQaReport>;
        staleScenes?: number[];
        error?: string;
      } = {};
      try {
        json = JSON.parse(raw);
      } catch {
        throw new Error(
          `Kiểm tra chuyển động lỗi phản hồi (HTTP ${res.status}). Vui lòng thử lại.`
        );
      }
      if (!res.ok || !json.videoAsset) {
        throw new Error(
          json.error || "Kiểm tra chuyển động clip nguồn thất bại."
        );
      }
      setData((prev) => {
        if (!prev) return prev;
        const exists = prev.videoAssets.some((a) => a.id === json.videoAsset!.id);
        const nextVideoAssets = exists
          ? prev.videoAssets.map((a) => {
              if (a.id !== json.videoAsset!.id) return a;
              const mergedSceneAssets = mergeSceneAssetsMotionQa({
                latestSceneAssets: a.sceneAssets,
                incomingSceneAssets: json.videoAsset!.sceneAssets,
                requestedScenes: requestedBatch,
              });
              latestSceneAssetsByBriefRef.current[briefIdAtStart] =
                mergedSceneAssets;
              return { ...a, sceneAssets: mergedSceneAssets };
            })
          : [...prev.videoAssets, json.videoAsset!];
        return {
          ...prev,
          videoAssets: nextVideoAssets,
        };
      });

      const currentSceneAssetsForBrief =
        latestSceneAssetsByBriefRef.current[briefIdAtStart] ??
        json.videoAsset!.sceneAssets;
      const extractForBrief = (
        map: Record<string, SceneMotionQaReport>
      ): Record<number, SceneMotionQaReport> => {
        const prefix = `${briefIdAtStart}:`;
        const out: Record<number, SceneMotionQaReport> = {};
        for (const [k, v] of Object.entries(map)) {
          if (k.startsWith(prefix)) {
            const sn = Number(k.slice(prefix.length));
            if (Number.isInteger(sn) && sn > 0) out[sn] = v;
          }
        }
        return out;
      };
      const toastSummary = reconcileMotionQaBatchResponse({
        prevOverrides: extractForBrief(motionQaResultsRef.current),
        requestedScenes: requestedBatch,
        currentSceneAssets: currentSceneAssetsForBrief,
        videoAsset: json.videoAsset,
        results: json.results,
        staleScenes: json.staleScenes,
      }).summary;
      setMotionQaResultsByKey((prev) => {
        const reconciled = reconcileMotionQaBatchResponse({
          prevOverrides: extractForBrief(prev),
          requestedScenes: requestedBatch,
          currentSceneAssets: currentSceneAssetsForBrief,
          videoAsset: json.videoAsset,
          results: json.results,
          staleScenes: json.staleScenes,
        });
        if (Object.keys(reconciled.updatedEntries).length === 0) {
          return prev;
        }
        const next = { ...prev };
        for (const [snStr, report] of Object.entries(
          reconciled.updatedEntries
        )) {
          next[`${briefIdAtStart}:${snStr}`] = report;
        }
        motionQaResultsRef.current = next;
        return next;
      });
      showToast(toastSummary.toastMessageVi);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Kiểm tra chuyển động clip nguồn thất bại."
      );
    } finally {
      setMotionQaLoadingScenes((prev) =>
        prev.filter((n) => !targets.includes(n))
      );
    }
  }

  function handleJumpToSceneClipSec(sceneNumber: number, sec: number) {
    const el = sceneVideoRefs.current[sceneNumber];
    if (!el) return;
    try {
      el.currentTime = Math.max(0, sec);
      void el.play().catch(() => {});
    } catch {
      // Ignore browser seek restriction before metadata
    }
  }

  function handleSendToExtensionSidePanel(
    mode: "images" | "video" = "video",
    options?: { assetOverride?: VideoAsset | null; silent?: boolean }
  ) {
    if (!activeBrief || !data?.product) return;
    const targetAsset = options?.assetOverride ?? activeAsset;
    const lookbookCfg = resolveLookbookConfig(data.product);
    const isLookbook = Boolean(lookbookCfg?.isLookbook);

    // ── Dedicated Faceless Decor Sidekick Payload (localStorage sync, 0 KOC refs) ──
    if (isDecorCampaign(data.product)) {
      const decorCfg = resolveDecorConfig(data.product.analysis);
      const slots = decorCfg.keyframeSlots ?? [];
      const decorPayload = {
        mode,
        campaignType: "decor",
        decorVideoEngine: decorCfg.videoEngine,
        decorSubNiche: decorCfg.subNiche,
        isLookbook: false,
        flowVideoMode: "frames",
        productId: data.product.id,
        productName: data.product.name,
        briefId: activeBrief.id,
        productImageUrl: data.product.imageUrls?.[0] || null,
        flowerRefImageUrl: decorCfg.flowerRefImageUrl || null,
        syncedAt: Date.now(),
        scenes:
          mode === "images"
            ? slots.map((slot) => ({
                sceneNumber: slot.slotNumber,
                title: slot.labelVi,
                durationSec: decorCfg.videoEngine === "grok_15s" ? 15 : 8,
                imagePrompt: slot.promptEn,
                imagePromptVi: slot.promptVi,
                angleImageUrl: slot.imageUrl || null,
                endImageUrl: null,
                veoVideoPrompt: null,
              }))
            : activeBrief.scenes.map((sc) => {
                const sa = targetAsset?.sceneAssets.find(
                  (x) => x.sceneNumber === sc.sceneNumber
                );
                return {
                  sceneNumber: sc.sceneNumber,
                  title: sc.title,
                  durationSec: sc.durationSec,
                  imagePrompt: null,
                  veoVideoPrompt: sc.veoVideoPrompt || null,
                  angleImageUrl: sa?.angleImageUrl || null,
                  endImageUrl: sa?.endImageUrl || null,
                };
              }),
      };
      try {
        localStorage.setItem(
          "xu-studio:sidekick-campaign",
          JSON.stringify(decorPayload)
        );
        window.postMessage(
          { type: "XU_STUDIO_SYNC_CAMPAIGN", payload: decorPayload },
          window.location.origin
        );
        if (!options?.silent) {
          showToast(
            mode === "images"
              ? `Đã gửi ${slots.length} Prompt Ảnh Decor sang Extension Side Panel!`
              : `Đã gửi cặp ảnh Start+End & Prompt Video (${decorCfg.videoEngine === "gemini_10s" || decorCfg.videoEngine === "grok_15s" ? "Gemini 10s" : decorCfg.videoEngine === "veo_1x8s" ? "Veo 1×8s" : decorCfg.videoEngine === "veo_4_storyboard" ? "Veo 4 cảnh Storyboard" : "Veo 2×8s"}) sang Extension!`
          );
        }
      } catch {
        if (!options?.silent) {
          setError("Không thể đồng bộ sang Extension.");
        }
      }
      return;
    }

    const look1SceneForExt = isLookbook
      ? activeBrief.scenes.find((s) => s.sceneRole !== "intro_bundle") ??
        activeBrief.scenes[0]
      : null;
    const roomAnchorUrlForExt = look1SceneForExt
      ? targetAsset?.sceneAssets.find(
          (x) => x.sceneNumber === look1SceneForExt.sceneNumber
        )?.angleImageUrl ||
        targetAsset?.masterTryOnImageUrl ||
        null
      : null;
    const stylingList = data.product.stylingItems ?? [];
    const flowVideoMode =
      isLookbook && lookbookCfg?.templateId === "doorway_walk_editorial"
        ? "ingredients"
        : "frames";

    const rawExtMakeups = filterCleanMakeupPresets(data.koc?.makeupPresets);
    const availableExtMakeups = rawExtMakeups.some((m) => m.id === "bare_face")
      ? rawExtMakeups
      : [DEFAULT_MAKEUP_PRESETS[0], ...rawExtMakeups];
    const campaignMakeupIdForExt =
      makeupPresetId || activeBrief.makeupPresetId || DEFAULT_MAKEUP_PRESET_ID;
    const campaignMakeupObjForExt =
      availableExtMakeups.find((m) => m.id === campaignMakeupIdForExt) ??
      availableExtMakeups.find((m) => m.id === DEFAULT_MAKEUP_PRESET_ID) ??
      availableExtMakeups.find((m) => m.id === "korean_cafe") ??
      availableExtMakeups[0] ??
      null;
    const resolvedFaceRefForExt = resolveKocFaceRef({
      kocFaceUrl: data.koc?.faceImageUrl,
      makeupPreset: campaignMakeupObjForExt,
    });

    const payload = {
      mode,
      isLookbook,
      flowVideoMode,
      productId: data.product.id,
      productName: data.product.name,
      briefId: activeBrief.id,
      kocFaceImageUrl: resolvedFaceRefForExt.url || data.koc?.faceImageUrl || null,
      kocBareFaceImageUrl: data.koc?.faceImageUrl || null,
      kocFaceMakeupLabel: resolvedFaceRefForExt.isMakeupRef
        ? resolvedFaceRefForExt.label
        : null,
      kocFullBodyImageUrl: data.koc?.fullBodyImageUrl || null,
      roomAnchorUrl: roomAnchorUrlForExt,
      masterTryOnImageUrl: targetAsset?.masterTryOnImageUrl || null,
      backgroundImageUrl: activeBrief.backgroundImageUrl || null,
      backgroundLabel: activeBrief.backgroundLabel || null,
      syncedAt: Date.now(),
      scenes: activeBrief.scenes.map((sc) => {
        const sa = targetAsset?.sceneAssets.find(
          (x) => x.sceneNumber === sc.sceneNumber
        );
        const assignedItemForExt = isLookbook
          ? findAssignedWardrobeItemForScene(
              sc,
              activeBrief.scenes,
              stylingList
            ).item
          : null;
        const isIntro = sc.sceneRole === "intro_bundle";
        const isLook1 = Boolean(
          look1SceneForExt && sc.sceneNumber === look1SceneForExt.sceneNumber
        );
        const outfitImageUrl =
          assignedItemForExt?.sourceImageUrl ||
          assignedItemForExt?.imageUrl ||
          null;
        const outfitCropCheck = assignedItemForExt
          ? checkWardrobeCropReady(assignedItemForExt, stylingList)
          : { ready: true, isCollage: false };
        const resolvedImagePrompt =
          mode === "images"
            ? isLookbook && lookbookCfg
              ? buildLookbookFlowImagePrompt({
                  scene: sc,
                  scenes: activeBrief.scenes,
                  assignedItem: assignedItemForExt,
                  stylingItems: stylingList,
                  lookbookConfig: lookbookCfg,
                  kocName: data.koc?.name,
                  kocHeightCm: data.koc?.heightCm,
                  kocWeightKg: data.koc?.weightKg,
                  characterDna: data.koc?.characterDna,
                  makeupPresets: data.koc?.makeupPresets,
                  campaignMakeupPresetId:
                    makeupPresetId || activeBrief.makeupPresetId || DEFAULT_MAKEUP_PRESET_ID,
                  campaignHairPresetId:
                    hairPresetId || activeBrief.hairPresetId || "straight_wispy",
                  campaignNailPresetId:
                    lookbookCfg.nailPresetId ||
                    nailPresetId ||
                    getKocDefaultNailPresetId(
                      data.koc?.makeupPresets,
                      data.koc?.defaultNailPresetId
                    ),
                  backgroundLabel: activeBrief.backgroundLabel,
                  backgroundImageUrl: activeBrief.backgroundImageUrl,
                  homeBackgroundUrls: (data.koc?.homeBackgrounds ?? []).map(
                    (b) => b.imageUrl
                  ),
                  roomAnchorUrl: roomAnchorUrlForExt,
                  qaReport: angleQaReports[sc.sceneNumber] ?? sa?.qaReport ?? null,
                })
              : applyPoseAndAngleToPrompt(sc.imagePrompt, sc, {
                  isUpperBody: /close[- ]?up|medium|cận|nửa/i.test(
                    sc.shotType || ""
                  ),
                })
            : null;

        const resolvedVeoPrompt =
          mode === "video"
            ? compileVeoPromptForScene(sc, {
                inputMode:
                  isLookbook &&
                  lookbookCfg?.templateId === "doorway_walk_editorial" &&
                  !isIntro
                    ? "ingredients"
                    : "first_frame",
                hasAngleImage: Boolean(sa?.angleImageUrl),
              })
            : null;

        return {
          sceneNumber: sc.sceneNumber,
          title: sc.title,
          shotType: sc.shotType,
          durationSec: sc.durationSec,
          speakingMode: sc.speakingMode || "silent_broll",
          isIntro,
          isLook1,
          outfitName: assignedItemForExt?.name || null,
          outfitImageUrl,
          outfitCropBox:
            outfitCropCheck.isCollage && outfitCropCheck.ready
              ? assignedItemForExt?.cropBox || null
              : null,
          outfitIsCollage: outfitCropCheck.isCollage,
          outfitCropApproved: outfitCropCheck.ready,
          poseRefImageUrl: sc.poseRefImageUrl || null,
          poseRefAssetType: sc.poseRefAssetType || null,
          imagePrompt: resolvedImagePrompt,
          veoVideoPrompt: resolvedVeoPrompt,
          angleImageUrl:
            sa?.angleImageUrl ||
            (mode === "video" ? targetAsset?.masterTryOnImageUrl || null : null),
        };
      }),
    };
    try {
      localStorage.setItem(
        "xu-studio:sidekick-campaign",
        JSON.stringify(payload)
      );
      window.postMessage(
        { type: "XU_STUDIO_SYNC_CAMPAIGN", payload },
        window.location.origin
      );
      if (!options?.silent) {
        showToast(
          mode === "images"
            ? `Đã gửi bộ Prompt Ảnh 4-ref & Ảnh Set SC-01..0${activeBrief.scenes.length} sang Extension Side Panel (Chế độ Tạo Ảnh)!`
            : `Đã gửi bộ Prompt Video Veo 3 & Keyframe SC-01..0${activeBrief.scenes.length} sang Extension Side Panel (Chế độ Tạo Video)!`
        );
      }
    } catch {
      if (!options?.silent) {
        setError("Không thể đồng bộ sang Extension.");
      }
    }
  }

  async function handleSaveMasterPoseConfig(nextPose: {
    poseRefImageUrl?: string | null;
    poseRefId?: number | null;
    poseRefAssetType?: "mannequin" | "depth" | "photo" | null;
    cameraAngle?:
      | "default"
      | "front"
      | "three_quarter"
      | "low_angle"
      | "high_angle"
      | "side"
      | null;
    photoPosePresetId?: string | null;
  }) {
    if (!activeBrief) return;
    try {
      const res = await fetch("/api/producer/tryon", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          briefId: activeBrief.id,
          action: "save_master_pose",
          masterPoseConfig: nextPose,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        videoAsset?: VideoAsset;
        error?: string;
      };
      if (!res.ok || !json.videoAsset) {
        throw new Error(json.error || "Lưu Dáng Pose Master Try-on thất bại.");
      }
      const savedAsset = json.videoAsset;
      setData((prev) => {
        if (!prev) return prev;
        const exists = prev.videoAssets.some((a) => a.id === savedAsset.id);
        return {
          ...prev,
          videoAssets: exists
            ? prev.videoAssets.map((a) => (a.id === savedAsset.id ? savedAsset : a))
            : [...prev.videoAssets, savedAsset],
        };
      });
      showToast("Đã cập nhật Dáng Pose & Góc máy Master Try-on (0 token)!");
    } catch (e) {
      showToast(
        e instanceof Error ? e.message : "Lưu Dáng Pose Master Try-on thất bại."
      );
    }
  }

  async function handleUpdateScenePose(
    sceneNumber: number,
    nextPose: {
      poseRefImageUrl?: string | null;
      poseRefId?: number | null;
      poseRefAssetType?: "mannequin" | "depth" | "photo" | null;
      cameraAngle?:
        | "default"
        | "front"
        | "three_quarter"
        | "low_angle"
        | "high_angle"
        | "side"
        | null;
      photoPosePresetId?: string | null;
    }
  ) {
    if (!activeBrief || !data?.product) return;
    const targetScene = activeBrief.scenes.find(
      (sc) => sc.sceneNumber === sceneNumber
    );
    if (!targetScene) return;
    try {
      const res = await fetch(`/api/products/${data.product.id}/brief`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          briefId: activeBrief.id,
          scenePatch: {
            sceneNumber,
            patch: {
              poseRefImageUrl: nextPose.poseRefImageUrl ?? null,
              poseRefId: nextPose.poseRefId ?? null,
              poseRefAssetType: nextPose.poseRefAssetType ?? null,
              cameraAngle: nextPose.cameraAngle ?? null,
              photoPosePresetId: nextPose.photoPosePresetId ?? null,
            },
            expectedSceneFingerprint: computeSceneFingerprint(targetScene),
          },
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        brief?: VideoBrief;
        error?: string;
      };
      if (!res.ok || !json.brief) {
        throw new Error(json.error || "Lưu Dáng Pose cho cảnh thất bại.");
      }
      const savedBrief = json.brief;
      setData((prev) =>
        prev
          ? {
              ...prev,
              briefs: prev.briefs.map((b) =>
                b.id === savedBrief.id ? savedBrief : b
              ),
            }
          : prev
      );
      showToast(`Đã cập nhật Dáng Pose & Góc máy SC-0${sceneNumber} (0 token)!`);
    } catch (e) {
      showToast(
        e instanceof Error ? e.message : "Lưu Dáng Pose cho cảnh thất bại."
      );
    }
  }

  async function handleGenerateAngle(sceneNumber: number, manualFile?: File, croppedOutfitDataUrl?: string | null) {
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
          croppedOutfitDataUrl,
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
      // Auto-sync Side Panel so Look 2..N immediately receive Look 1 Room Anchor prompts
      handleSendToExtensionSidePanel("images", {
        assetOverride: json.videoAsset,
        silent: true,
      });
      // Reset stale QA report for this scene when a new image is uploaded or regenerated
      setAngleQaReports((prev) => {
        if (!(sceneNumber in prev)) return prev;
        const next = { ...prev };
        delete next[sceneNumber];
        return next;
      });
      showToast(`Đã cập nhật ảnh mới cho Cảnh ${sceneNumber} (đã reset điểm QA cũ)!`);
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
      setMotionQaResultsByKey((prev) => {
        const next = { ...prev };
        delete next[`${activeBrief.id}:${sceneNumber}`];
        motionQaResultsRef.current = next;
        return next;
      });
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
      setMotionQaResultsByKey((prev) => {
        const next = { ...prev };
        delete next[`${activeBrief.id}:${sceneNumber}`];
        motionQaResultsRef.current = next;
        return next;
      });
      showToast(`Đã xóa video Cảnh ${sceneNumber} khỏi lưu trữ.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi xóa video.");
    }
  }

  async function handleToggleCampaignCompleted() {
    if (!data?.product) return;
    const nextCompleted = !Boolean(data.product.campaignCompleted);
    setError(null);
    setTogglingCompleted(true);
    try {
      const res = await fetch(`/api/products/${productId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ campaignCompleted: nextCompleted }),
      });
      const json = (await res.json()) as {
        product?: Product;
        error?: string;
      };
      if (!res.ok || !json.product) {
        throw new Error(json.error || "Không thể cập nhật trạng thái hoàn thành.");
      }
      setData((prev) =>
        prev ? { ...prev, product: json.product! } : prev
      );
      showToast(
        nextCompleted
          ? "Đã đánh dấu hoàn thành chiến dịch!"
          : "Đã bỏ đánh dấu hoàn thành chiến dịch."
      );
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Lỗi cập nhật trạng thái hoàn thành."
      );
    } finally {
      setTogglingCompleted(false);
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
              voiceText: scene.voice || "",
              speakingMode: scene.speakingMode,
              motionQa: sa.motionQa ?? null,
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
              voiceText: string;
              speakingMode: SceneSpeakingMode | undefined;
              motionQa: NonNullable<typeof activeAsset.sceneAssets[number]["motionQa"]> | null;
            } => Boolean(x)
          )
      : [];

  const liveBriefQuality = editBrief
    ? evaluateBriefQuality({
        hook3s: editBrief.hook3s,
        cta: editBrief.cta,
        voiceoverScript: editBrief.voiceoverScript,
        scenes: editBrief.scenes,
        deliveryMode: editBrief.deliveryMode,
        asmrPreset: editBrief.asmrPreset,
        kocHeightCm: koc?.heightCm,
        kocWeightKg: koc?.weightKg,
      })
    : null;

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
            href={navSource === "library" ? "/library" : "/"}
            title={
              navSource === "library"
                ? "Quay lại Thư viện nội dung"
                : "Quay lại Dashboard"
            }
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

        {/* Campaign Prev / Next Navigation */}
        {data.navigation && (
          <div className="flex items-center gap-2">
            <span className="hidden text-[11px] font-medium text-stone-500 sm:inline">
              {navSource === "library" ? "Thư viện" : "Chưa hoàn thành"}
              {data.navigation.total > 0 && (
                <>
                  {" · "}
                  <span className="tabular-nums font-semibold text-zinc-700">
                    {data.navigation.position ?? "—"} / {data.navigation.total}
                  </span>
                </>
              )}
            </span>
            {data.navigation.prev ? (
              <Link
                href={`/studio/${data.navigation.prev.id}?from=${navSource}`}
                title={`Trước: #${data.navigation.prev.id} · ${data.navigation.prev.name}`}
                className="inline-flex items-center gap-1 rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 shadow-2xs transition hover:border-violet-300 hover:bg-violet-50 hover:text-violet-700"
              >
                <ChevronLeft className="h-4 w-4" />
                <span>Trước</span>
              </Link>
            ) : (
              <span
                aria-disabled="true"
                className="inline-flex cursor-not-allowed items-center gap-1 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs font-semibold text-stone-300"
              >
                <ChevronLeft className="h-4 w-4" />
                <span>Trước</span>
              </span>
            )}
            {data.navigation.next ? (
              <Link
                href={`/studio/${data.navigation.next.id}?from=${navSource}`}
                title={`Sau: #${data.navigation.next.id} · ${data.navigation.next.name}`}
                className="inline-flex items-center gap-1 rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 shadow-2xs transition hover:border-violet-300 hover:bg-violet-50 hover:text-violet-700"
              >
                <span>Sau</span>
                <ChevronRight className="h-4 w-4" />
              </Link>
            ) : (
              <span
                aria-disabled="true"
                className="inline-flex cursor-not-allowed items-center gap-1 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs font-semibold text-stone-300"
              >
                <span>Sau</span>
                <ChevronRight className="h-4 w-4" />
              </span>
            )}
          </div>
        )}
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
          ...(!isLookbookPhotoMode(product)
            ? [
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
              ]
            : []),
          {
            id: "social" as const,
            step: isLookbookPhotoMode(product) ? "04" : "05",
            label: "Social & Export",
            sub:
              socialPosts.length > 0
                ? `${socialPosts.length} bộ bài đăng`
                : isLookbookPhotoMode(product)
                  ? "Caption TikTok Photo & FB"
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
      {activeTab === "analyst" && isLookbookCampaign(product) && resolveLookbookConfig(product) && (
        <LookbookStep1SetsPanel
          product={product}
          lookbookConfig={resolveLookbookConfig(product)!}
          stylingItems={product.stylingItems ?? []}
          onUpdateStylingItems={async (nextItems) => {
            const res = await fetch(`/api/products/${product.id}/analyze`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              signal: AbortSignal.timeout(25_000),
              body: JSON.stringify({ stylingItems: nextItems }),
            });
            const raw = await res.text();
            let json: { product?: Product; error?: string } = {};
            try {
              json = JSON.parse(raw);
            } catch {
              throw new Error(
                res.status === 504 || res.status === 502 || res.status === 503
                  ? `Quá thời gian lưu danh sách Set Lookbook trên server (HTTP ${res.status}) — vui lòng thử lại.`
                  : `Lưu danh sách Set Lookbook lỗi phản hồi (HTTP ${res.status}).`
              );
            }
            if (!res.ok || !json.product) {
              throw new Error(json.error || "Lưu danh sách Set Lookbook thất bại.");
            }
            setData((prev) => (prev ? { ...prev, product: json.product! } : prev));
            setEditStylingItems(json.product.stylingItems ?? []);
            showToast("Đã lưu thay đổi danh sách Set Lookbook!");
          }}
          onGoToStep2={() => {
            setActiveTab("director");
            setDirectorSubTab("concept");
          }}
        />
      )}

      {activeTab === "analyst" && isDecorCampaign(product) && (
        <DecorStep1ProductPanel
          product={product}
          onUpdated={(updated) => {
            setData((prev) => {
              if (!prev) return prev;
              const nextProduct = (updated.product as Product | undefined) ?? prev.product;
              const nextBriefs = updated.brief
                ? prev.briefs.map((b) =>
                    b.id === updated.brief!.id ? (updated.brief as VideoBrief) : b
                  )
                : prev.briefs;
              const nextAssets = updated.asset
                ? prev.videoAssets.map((a) =>
                    a.id === updated.asset!.id ? (updated.asset as VideoAsset) : a
                  )
                : prev.videoAssets;
              return {
                ...prev,
                product: nextProduct,
                briefs: nextBriefs,
                videoAssets: nextAssets,
              };
            });
          }}
          onNextStep={() => setActiveTab("director")}
        />
      )}

      {activeTab === "analyst" && !isLookbookCampaign(product) && !isDecorCampaign(product) && (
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
                <span>Phân tích lại từ Source of Truth</span>
              </button>
            </div>

            {/* Source of Truth Panel (Marketplace Specs & Size/Color Screenshots) */}
            <div className="studio-card space-y-3 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wide text-violet-900">
                  Thông số gốc từ sàn (Source of Truth)
                </span>
                <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-800">
                  {detectMarketplacePlatform(editSourceUrl) === "tiktok_shop"
                    ? "TikTok Shop"
                    : detectMarketplacePlatform(editSourceUrl) === "shopee"
                      ? "Shopee"
                      : "Sàn khác"}
                </span>
              </div>
              <input
                type="url"
                value={editSourceUrl}
                onChange={(e) => setEditSourceUrl(e.target.value)}
                placeholder="Dán link TikTok Shop / Shopee sản phẩm chính..."
                className="w-full rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs focus:border-violet-500 focus:bg-white focus:outline-none"
              />
              <textarea
                rows={4}
                value={editSourceSpecText}
                onChange={(e) => setEditSourceSpecText(e.target.value)}
                placeholder="Dán mô tả sản phẩm, chiều dài/ngực/vai, danh sách phân loại màu từ sàn để cấm AI suy diễn sai..."
                className="w-full rounded-lg border border-stone-200 bg-stone-50 p-2 text-xs leading-relaxed focus:border-violet-500 focus:bg-white focus:outline-none"
              />
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-stone-600">
                  Ảnh bảng size / bảng màu ({editSpecImages.length}/2)
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {editSpecImages.map((url, idx) => (
                    <div
                      key={url}
                      className="relative h-16 w-16 overflow-hidden rounded-lg border border-stone-200"
                    >
                      <img
                        src={url}
                        alt={`Spec ${idx + 1}`}
                        className="h-full w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setEditSpecImages((prev) =>
                            prev.filter((_, i) => i !== idx)
                          )
                        }
                        className="absolute top-0.5 right-0.5 rounded-full bg-zinc-900/80 px-1 text-[10px] font-bold text-white hover:bg-red-600"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                  {editSpecImages.length < 2 && (
                    <label className="flex h-16 w-24 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-stone-300 bg-stone-50 text-[10px] font-medium text-stone-600 hover:bg-white">
                      {uploadingSpecImg ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <>
                          <Upload className="mb-0.5 h-3.5 w-3.5" />
                          <span>+ Bảng size/màu</span>
                        </>
                      )}
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        className="hidden"
                        onChange={(e) => {
                          if (e.target.files?.length)
                            handleUploadSpecImage(e.target.files);
                        }}
                      />
                    </label>
                  )}
                </div>
              </div>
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

                  {/* TikTok-style Color Variant Selector */}
                  <div className="space-y-2.5 rounded-xl border border-rose-200/80 bg-rose-50/40 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-bold text-rose-950">
                        Chọn phân loại Màu sắc quay video (Kiểu TikTok Shop)
                      </div>
                      {selectedColor && (
                        <span className="rounded-full bg-rose-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                          Đang khóa màu: {selectedColor}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {editAvailableColors.map((color) => {
                        const active = selectedColor === color;
                        return (
                          <button
                            key={color}
                            type="button"
                            onClick={() => setSelectedColor(color)}
                            className={cn(
                              "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-all",
                              active
                                ? "border-rose-600 bg-rose-600 text-white shadow-xs"
                                : "border-stone-300 bg-white text-zinc-800 hover:border-rose-400"
                            )}
                          >
                            {active && <Check className="h-3 w-3" />}
                            <span>{color}</span>
                          </button>
                        );
                      })}
                      <div className="inline-flex items-center gap-1">
                        <input
                          type="text"
                          value={newColorInput}
                          onChange={(e) => setNewColorInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && newColorInput.trim()) {
                              e.preventDefault();
                              const c = newColorInput.trim();
                              if (!editAvailableColors.includes(c)) {
                                setEditAvailableColors((prev) => [...prev, c]);
                              }
                              setSelectedColor(c);
                              setNewColorInput("");
                            }
                          }}
                          placeholder="+ Thêm màu..."
                          className="w-28 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs focus:border-rose-500 focus:outline-none"
                        />
                        {newColorInput.trim() && (
                          <button
                            type="button"
                            onClick={() => {
                              const c = newColorInput.trim();
                              if (!editAvailableColors.includes(c)) {
                                setEditAvailableColors((prev) => [...prev, c]);
                              }
                              setSelectedColor(c);
                              setNewColorInput("");
                            }}
                            className="rounded-lg bg-zinc-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800"
                          >
                            Thêm
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Editable Exact Specs (Anti-Hallucination Lock) */}
                  <div className="grid gap-3 pt-1 sm:grid-cols-2">
                    <div className="space-y-2 rounded-xl bg-stone-50 p-3.5">
                      <div className="text-[11px] font-semibold uppercase text-stone-500">
                        Loại sản phẩm &amp; Số đo thật (Có thể sửa tay)
                      </div>
                      <div>
                        <label className="text-[11px] font-medium text-stone-600">
                          Tên loại sản phẩm chính xác:
                        </label>
                        <input
                          type="text"
                          value={editGarmentType}
                          onChange={(e) => setEditGarmentType(e.target.value)}
                          className="mt-0.5 w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-900 focus:border-zinc-900 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-medium text-stone-600">
                          Kích thước / Chiều dài / Size gốc:
                        </label>
                        <input
                          type="text"
                          value={editExactDimensions}
                          onChange={(e) => setEditExactDimensions(e.target.value)}
                          className="mt-0.5 w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs text-zinc-800 focus:border-zinc-900 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-medium text-stone-600">
                          Phom dáng (Cấm tự gán croptop nếu không có):
                        </label>
                        <input
                          type="text"
                          value={editSilhouetteAndFit}
                          onChange={(e) => setEditSilhouetteAndFit(e.target.value)}
                          className="mt-0.5 w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs text-zinc-800 focus:border-zinc-900 focus:outline-none"
                        />
                      </div>
                    </div>
                    <div className="space-y-1.5 rounded-xl bg-stone-50 p-3.5">
                      <div className="text-[11px] font-semibold uppercase text-stone-500">
                        Chất liệu, Phân khúc &amp; Khách hàng
                      </div>
                      <p className="text-xs text-zinc-800">
                        <strong>Chất liệu:</strong> {product.analysis.materialEstimate}
                      </p>
                      <p className="text-xs text-zinc-800">
                        <strong>Giá:</strong> {product.analysis.priceSegment}
                      </p>
                      <p className="text-xs text-zinc-800">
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

                  {/* AI Stylist: Outfit Pairing & Affiliate Cart Items (Same Platform) */}
                  <div className="space-y-3 rounded-xl border border-violet-200 bg-violet-50/40 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5 text-xs font-bold text-violet-950">
                          <ShoppingBag className="h-4 w-4 text-violet-600" />
                          <span>
                            Phối đồ &amp; Giỏ hàng Affiliate đi kèm (Cùng sàn:{" "}
                            {detectMarketplacePlatform(editSourceUrl) === "tiktok_shop"
                              ? "TikTok Shop"
                              : detectMarketplacePlatform(editSourceUrl) === "shopee"
                                ? "Shopee"
                                : "Sàn TMĐT"}
                            )
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-violet-800/80">
                          Khóa set đồ phối thời trang vào ảnh Try-on 4K và lưu link Affiliate để gắn thêm vào giỏ hàng tăng hoa hồng.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {editStylingItems.length > 0 && (
                          <button
                            type="button"
                            disabled={analyzingStylingId !== null}
                            onClick={() => handleAnalyzeStylingItems()}
                            className="inline-flex items-center gap-1 rounded-lg bg-violet-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-violet-800 disabled:opacity-50"
                            title="AI đọc ảnh mẫu & link của tất cả món phối để cập nhật English Visual Lock chuẩn 100% cho Try-on"
                          >
                            {analyzingStylingId === "all" ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Sparkles className="h-3 w-3" />
                            )}
                            <span>AI phân tích tất cả đồ phối</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setEditStylingItems((prev) => [
                              ...prev,
                              {
                                id: `style-${Date.now()}`,
                                slot: "accessory" as StylingSlot,
                                name: "",
                                englishVisualLock: "",
                                searchKeyword: "",
                                platform: detectMarketplacePlatform(editSourceUrl),
                                affiliateUrl: "",
                                imageUrl: null,
                              },
                            ])
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-violet-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-violet-900 hover:bg-violet-50"
                        >
                          <Plus className="h-3 w-3" />
                          <span>Thêm món phối</span>
                        </button>
                      </div>
                    </div>

                    {stylingAnalyzeWarnings.length > 0 && (
                      <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900 space-y-1">
                        {stylingAnalyzeWarnings.map((w, wIdx) => (
                          <p key={wIdx} className="flex items-start gap-1.5">
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                            <span>{w}</span>
                          </p>
                        ))}
                      </div>
                    )}

                    {editStylingItems.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-violet-200 bg-white/70 p-3 text-center text-xs text-stone-500">
                        Chưa có món đồ phối kèm. Bấm &ldquo;Phân tích lại từ Source of Truth&rdquo; để AI Stylist tự gợi ý hoặc bấm &ldquo;+ Thêm món phối&rdquo;.
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {editStylingItems.map((item, idx) => {
                          const platform = detectMarketplacePlatform(editSourceUrl);
                          const searchResult = stylingSearchResults[item.id];
                          const slotLabels: Record<StylingSlot, string> = {
                            full_set: "Nguyên Set",
                            inner_top: "Áo trong",
                            bottom: "Quần / Váy",
                            shoes: "Giày dép",
                            bag: "Túi xách",
                            accessory: "Phụ kiện",
                            other: "Khác",
                          };
                          return (
                            <div
                              key={item.id}
                              className="space-y-2 rounded-xl border border-violet-200/80 bg-white p-3"
                            >
                              <div className="flex flex-wrap items-center gap-2">
                                <select
                                  value={item.slot}
                                  onChange={(e) => {
                                    const next = [...editStylingItems];
                                    next[idx] = {
                                      ...item,
                                      slot: e.target.value as StylingSlot,
                                    };
                                    setEditStylingItems(next);
                                  }}
                                  className="rounded-md border border-stone-200 bg-stone-50 px-2 py-1 text-[11px] font-semibold text-zinc-700"
                                >
                                  {Object.entries(slotLabels).map(([k, lbl]) => (
                                    <option key={k} value={k}>
                                      {lbl}
                                    </option>
                                  ))}
                                </select>
                                <input
                                  type="text"
                                  value={item.name}
                                  onChange={(e) => {
                                    const next = [...editStylingItems];
                                    next[idx] = {
                                      ...item,
                                      name: e.target.value,
                                      wardrobeItemId: null,
                                      searchKeyword:
                                        item.searchKeyword || e.target.value,
                                    };
                                    setEditStylingItems(next);
                                  }}
                                  placeholder="Tên món phối (VD: Chân váy chữ A kaki be...)"
                                  className="min-w-[180px] flex-1 rounded-md border border-stone-200 px-2.5 py-1 text-xs font-semibold text-zinc-900 focus:border-violet-500 focus:outline-none"
                                />
                                {item.wardrobeItemId && (
                                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                    Tủ đồ Xu
                                  </span>
                                )}
                                {(data?.wardrobe?.length ?? 0) > 0 && (
                                  <select
                                    value={item.wardrobeItemId ? String(item.wardrobeItemId) : ""}
                                    onChange={(e) => {
                                      const wid = Number(e.target.value);
                                      if (!wid) return;
                                      const picked = (data?.wardrobe ?? []).find(
                                        (w) => w.id === wid
                                      );
                                      if (!picked) return;
                                      const next = [...editStylingItems];
                                      next[idx] = {
                                        ...item,
                                        slot: picked.slot,
                                        name: picked.name,
                                        englishVisualLock: picked.englishVisualLock,
                                        imageUrl: picked.imageUrl || null,
                                        affiliateUrl: picked.affiliateUrl || null,
                                        priceNote: picked.priceNote || null,
                                        platform: picked.platform,
                                        wardrobeItemId: picked.id,
                                      };
                                      setEditStylingItems(next);
                                      showToast(`Đã chọn "${picked.name}" từ Tủ đồ của Xu (0 token)!`);
                                    }}
                                    className="max-w-[170px] rounded-md border border-emerald-200 bg-emerald-50/70 px-2 py-1 text-[11px] font-medium text-emerald-900"
                                    title="Chọn nhanh 1 món có sẵn trong Tủ đồ của Xu hoặc giữ nút tìm mới bên cạnh"
                                  >
                                    <option value="">Tủ đồ Xu ({data?.wardrobe?.length})</option>
                                    {(data?.wardrobe ?? []).map((w) => (
                                      <option key={w.id} value={w.id}>
                                        {w.name}
                                      </option>
                                    ))}
                                  </select>
                                )}
                                <button
                                  type="button"
                                  disabled={
                                    analyzingStylingId !== null ||
                                    (!item.imageUrl?.trim() &&
                                      !item.affiliateUrl?.trim() &&
                                      !item.name?.trim())
                                  }
                                  onClick={() => handleAnalyzeStylingItems(item.id)}
                                  className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-40"
                                  title="AI phân tích lại từ ảnh ref & link để cập nhật English Visual Lock chính xác cho Try-on"
                                >
                                  {analyzingStylingId === item.id ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : (
                                    <Sparkles className="h-3 w-3" />
                                  )}
                                  <span>Phân tích spec</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={searchingStylingId === item.id}
                                  onClick={() => handleSearchStylingItem(item)}
                                  className="inline-flex items-center gap-1 rounded-md bg-violet-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
                                >
                                  {searchingStylingId === item.id ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : (
                                    <Search className="h-3 w-3" />
                                  )}
                                  <span>AI tìm đúng sàn</span>
                                </button>
                                <a
                                  href={buildPlatformSearchUrl(
                                    platform,
                                    item.searchKeyword || item.name
                                  )}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 rounded-md border border-stone-200 px-2 py-1 text-[11px] font-medium text-zinc-700 hover:bg-stone-50"
                                >
                                  <ExternalLink className="h-3 w-3" />
                                  <span>Mở sàn</span>
                                </a>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditStylingItems((prev) =>
                                      prev.filter((it) => it.id !== item.id)
                                    )
                                  }
                                  className="rounded-md p-1 text-stone-400 hover:bg-red-50 hover:text-red-600"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>

                              <div className="grid gap-2 sm:grid-cols-12">
                                <div className="sm:col-span-6">
                                  <input
                                    type="url"
                                    value={item.affiliateUrl || ""}
                                    onChange={(e) => {
                                      const next = [...editStylingItems];
                                      next[idx] = {
                                        ...item,
                                        affiliateUrl: e.target.value,
                                      };
                                      setEditStylingItems(next);
                                    }}
                                    placeholder="Dán Link Affiliate để gắn thêm giỏ hàng..."
                                    className="w-full rounded-md border border-stone-200 bg-stone-50 px-2.5 py-1 text-[11px] text-zinc-800 focus:border-violet-500 focus:bg-white focus:outline-none"
                                  />
                                </div>
                                <div className="sm:col-span-4">
                                  <input
                                    type="text"
                                    value={item.englishVisualLock}
                                    onChange={(e) => {
                                      const next = [...editStylingItems];
                                      next[idx] = {
                                        ...item,
                                        englishVisualLock: e.target.value,
                                      };
                                      setEditStylingItems(next);
                                    }}
                                    placeholder="English prompt lock (cho Try-on 4K)..."
                                    className="w-full rounded-md border border-stone-200 bg-stone-50 px-2 py-1 font-mono text-[10px] text-zinc-600 focus:border-violet-500 focus:bg-white focus:outline-none"
                                  />
                                </div>
                                <div className="flex items-center justify-end gap-1.5 sm:col-span-2">
                                  {item.imageUrl && (
                                    <img
                                      src={item.imageUrl}
                                      alt={item.name}
                                      className="h-7 w-7 rounded border border-stone-200 object-cover"
                                    />
                                  )}
                                  <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-stone-200 bg-white px-2 py-1 text-[10px] font-medium text-zinc-700 hover:bg-stone-50">
                                    {uploadingStylingId === item.id ? (
                                      <Loader2 className="h-3 w-3 animate-spin" />
                                    ) : (
                                      <Upload className="h-3 w-3" />
                                    )}
                                    <span>{item.imageUrl ? "Đổi ảnh" : "Ảnh ref"}</span>
                                    <input
                                      type="file"
                                      accept="image/*"
                                      className="hidden"
                                      onChange={(e) => {
                                        const f = e.target.files?.[0];
                                        if (f) handleUploadStylingImage(f, item.id);
                                      }}
                                    />
                                  </label>
                                </div>
                              </div>

                              {searchResult && (
                                <div className="rounded-lg border border-violet-100 bg-violet-50/50 p-2 text-[11px] space-y-1">
                                  <div className="flex items-center justify-between font-semibold text-violet-900">
                                    <span>
                                      Gợi ý tìm thấy trên {searchResult.platformLabel}:
                                    </span>
                                    <a
                                      href={searchResult.directSearchUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="underline"
                                    >
                                      Xem thêm trên sàn ↗
                                    </a>
                                  </div>
                                  {searchResult.candidates.length > 0 ? (
                                    <div className="space-y-1">
                                      {searchResult.candidates.map((cand) => (
                                        <div
                                          key={cand.url}
                                          className="flex items-center justify-between gap-2 rounded bg-white px-2 py-1"
                                        >
                                          <a
                                            href={cand.url}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="truncate text-violet-700 hover:underline"
                                          >
                                            {cand.title}
                                          </a>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              const next = [...editStylingItems];
                                              next[idx] = {
                                                ...item,
                                                affiliateUrl: cand.url,
                                              };
                                              setEditStylingItems(next);
                                              showToast("Đã điền link sản phẩm phối!");
                                            }}
                                            className="shrink-0 rounded bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-800 hover:bg-violet-200"
                                          >
                                            Chọn link
                                          </button>
                                        </div>
                                      ))}
                                    </div>
                                  ) : (
                                    <div className="text-stone-600">
                                      Sàn đang chặn index công khai — hãy bấm &ldquo;Xem thêm trên sàn&rdquo; hoặc gọi Browser Agent trên Antigravity để tìm trực tiếp trong kho Affiliate đã đăng nhập.
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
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
                          setDirectorSubTab("concept");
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
      {activeTab === "director" && isDecorCampaign(product) && activeBrief && (
        <DecorStep2ConfigPanel
          product={product}
          brief={activeBrief}
          onUpdated={(updated) => {
            setData((prev) => {
              if (!prev) return prev;
              const nextProduct = (updated.product as Product | undefined) ?? prev.product;
              const nextBriefs = updated.brief
                ? prev.briefs.map((b) =>
                    b.id === updated.brief!.id ? (updated.brief as VideoBrief) : b
                  )
                : prev.briefs;
              const nextAssets = updated.asset
                ? prev.videoAssets.map((a) =>
                    a.id === updated.asset!.id ? (updated.asset as VideoAsset) : a
                  )
                : prev.videoAssets;
              return {
                ...prev,
                product: nextProduct,
                briefs: nextBriefs,
                videoAssets: nextAssets,
              };
            });
          }}
          onApproveBrief={async () => {
            if (activeBrief.status === "approved") {
              setActiveTab("images");
              return;
            }
            setSavingBrief(true);
            try {
              const res = await fetch(`/api/products/${product.id}/brief`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  briefId: activeBrief.id,
                  status: "approved",
                }),
              });
              const json = await res.json();
              if (!res.ok) {
                throw new Error(json.error || "Duyệt Brief Decor thất bại.");
              }
              if (json.brief) {
                setData((prev) =>
                  prev
                    ? {
                        ...prev,
                        briefs: prev.briefs.map((b) =>
                          b.id === json.brief.id ? (json.brief as VideoBrief) : b
                        ),
                      }
                    : prev
                );
              }
              showToast("Đã duyệt kịch bản Decor! Đang tạo sẵn Caption FB ở Bước 5...");
              setActiveTab("images");
              // Auto-generate Fanpage Decor Social Copy in background if missing
              if ((data?.socialPosts?.length ?? 0) === 0) {
                void fetch(`/api/products/${product.id}/social`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ briefId: activeBrief.id }),
                })
                  .then((r) => r.json())
                  .then((soc) => {
                    if (soc?.socialPost) {
                      setData((prev) =>
                        prev
                          ? {
                              ...prev,
                              socialPosts: [soc.socialPost, ...prev.socialPosts],
                            }
                          : prev
                      );
                    }
                  })
                  .catch(() => {});
              }
            } catch (err) {
              setError(
                err instanceof Error ? err.message : "Duyệt Brief Decor thất bại."
              );
            } finally {
              setSavingBrief(false);
            }
          }}
          approvingBrief={savingBrief}
        />
      )}

      {activeTab === "director" && !isDecorCampaign(product) && (
        <div className="space-y-6">
          {/* Sub-Tabs for Stage 02 */}
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-purple-200/70 bg-white/90 p-1.5 shadow-xs">
            <button
              type="button"
              onClick={() => setDirectorSubTab("concept")}
              className={cn(
                "flex-1 min-w-[200px] inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition",
                directorSubTab === "concept"
                  ? "bg-violet-600 text-white shadow-sm"
                  : "text-slate-600 hover:bg-purple-50 hover:text-violet-900"
              )}
            >
              <span>2.1 · Thiết lập Concept, Nhạc &amp; Bối cảnh</span>
            </button>
            <button
              type="button"
              onClick={() => setDirectorSubTab("storyboard")}
              className={cn(
                "flex-1 min-w-[200px] inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition",
                directorSubTab === "storyboard"
                  ? "bg-violet-600 text-white shadow-sm"
                  : "text-slate-600 hover:bg-purple-50 hover:text-violet-900"
              )}
            >
              <span>2.2 · Kịch bản &amp; Prompt từng cảnh</span>
              {activeBrief && (
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-[10px] font-semibold",
                    directorSubTab === "storyboard"
                      ? "bg-white/20 text-white"
                      : activeBrief.status === "approved"
                        ? "bg-emerald-100 text-emerald-700"
                        : "bg-amber-100 text-amber-800"
                  )}
                >
                  {activeBrief.status === "approved"
                    ? `Brief #${activeBrief.id} · Đã duyệt`
                    : `Brief #${activeBrief.id}`}
                </span>
              )}
            </button>
          </div>

          {directorSubTab === "concept" && activeBrief && activeBrief.scenes.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-indigo-200 bg-indigo-50/80 px-4 py-3 text-xs text-indigo-950">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex h-2 w-2 rounded-full bg-indigo-600" />
                <span>
                  Đang hiển thị cấu hình đang dùng cho{" "}
                  <strong>Brief #{activeBrief.id}</strong> (
                  {activeBrief.scenes.length} cảnh · Trạng thái:{" "}
                  <strong>
                    {activeBrief.status === "approved"
                      ? "Đã duyệt"
                      : "Bản nháp"}
                  </strong>
                  )
                </span>
              </div>
              <button
                type="button"
                onClick={() => setDirectorSubTab("storyboard")}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-indigo-700"
              >
                <span>Xem Storyboard (2.2) →</span>
              </button>
            </div>
          )}

          {directorSubTab === "concept" && isLookbookCampaign(product) && resolveLookbookConfig(product) && (
            <LookbookStep2ConfigPanel
              lookbookConfig={resolveLookbookConfig(product)!}
              scenes={editBrief?.scenes ?? activeBrief?.scenes ?? []}
              audioBeatMap={activeBrief?.audioBeatMap ?? null}
              bgmTrackUrl={activeBrief?.bgmTrackUrl ?? null}
              koc={koc}
              activeAsset={activeAsset}
              makeupPresetId={makeupPresetId}
              hairPresetId={hairPresetId}
              nailPresetId={
                resolveLookbookConfig(product)?.nailPresetId ||
                nailPresetId ||
                getKocDefaultNailPresetId(koc?.makeupPresets, koc?.defaultNailPresetId)
              }
              backgroundLabel={activeBrief?.backgroundLabel}
              onChangeMakeup={setMakeupPresetId}
              onChangeHair={setHairPresetId}
              hasUnsavedHairMakeup={Boolean(
                activeBrief &&
                  (hairPresetId !== (activeBrief.hairPresetId || "straight_wispy") ||
                    makeupPresetId !== (activeBrief.makeupPresetId || DEFAULT_MAKEUP_PRESET_ID))
              )}
              savingHairMakeup={savingBrief}
              onSaveHairMakeup={async () => {
                if (!activeBrief) return;
                setSavingBrief(true);
                setError(null);
                try {
                  const res = await fetch(`/api/products/${product.id}/brief`, {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      briefId: activeBrief.id,
                      hairPresetId,
                      makeupPresetId,
                    }),
                  });
                  const j = (await res.json().catch(() => ({}))) as {
                    brief?: VideoBrief;
                    error?: string;
                  };
                  if (!res.ok || !j.brief) {
                    throw new Error(j.error || "Lưu Tóc & Makeup thất bại.");
                  }
                  setData((prev) =>
                    prev
                      ? {
                          ...prev,
                          briefs: prev.briefs.map((b) =>
                            b.id === j.brief!.id ? j.brief! : b
                          ),
                        }
                      : prev
                  );
                  showToast("Đã lưu Tóc & Makeup mặc định vào Brief!");
                } catch (e) {
                  setError(
                    e instanceof Error ? e.message : "Lưu Tóc & Makeup thất bại."
                  );
                } finally {
                  setSavingBrief(false);
                }
              }}
              regeneratingStoryboard={regeneratingLookbook}
              regeneratingStoryboardLabel={regeneratingLookbookStage}
              onResumeStoryboardMotion={async () => {
                if (!activeBrief) return;
                const pendingNums = (activeBrief.scenes ?? [])
                  .filter((s) => s.motionEnriched === false)
                  .map((s) => s.sceneNumber);
                if (pendingNums.length === 0) {
                  setDirectorSubTab("storyboard");
                  showToast("Tất cả các cảnh đã hoàn tất Chặng 2/2!");
                  return;
                }
                setRegeneratingLookbook(true);
                setError(null);
                try {
                  let latestBrief: VideoBrief = activeBrief;
                  let failedBatch = false;
                  const batches: number[][] = [];
                  for (let i = 0; i < pendingNums.length; i += 2) {
                    batches.push(pendingNums.slice(i, i + 2));
                  }
                  for (let bIdx = 0; bIdx < batches.length; bIdx++) {
                    setRegeneratingLookbookStage(
                      batches.length > 1
                        ? `Tiếp tục Chặng 2/2 (${bIdx + 1}/${batches.length}): Biên đạo ${batches[bIdx].map((n) => `SC-0${n}`).join(", ")}...`
                        : `Tiếp tục Chặng 2/2: Biên đạo ${batches[bIdx].map((n) => `SC-0${n}`).join(", ")}...`
                    );
                    try {
                      const mRes = await fetch("/api/products/lookbook/motion", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        signal: AbortSignal.timeout(62_000),
                        body: JSON.stringify({
                          productId: product.id,
                          briefId: latestBrief.id,
                          sceneNumbers: batches[bIdx],
                        }),
                      });
                      const mJson = (await mRes.json().catch(() => ({}))) as {
                        brief?: VideoBrief;
                        error?: string;
                      };
                      if (mRes.ok && mJson.brief) {
                        latestBrief = mJson.brief;
                        setData((prev) =>
                          prev
                            ? {
                                ...prev,
                                briefs: prev.briefs.map((b) =>
                                  b.id === latestBrief.id ? latestBrief : b
                                ),
                              }
                            : prev
                        );
                        setEditBrief({
                          aestheticStyle: latestBrief.aestheticStyle,
                          targetAudience: latestBrief.targetAudience,
                          conceptSummary: latestBrief.conceptSummary,
                          deliveryMode: latestBrief.deliveryMode,
                          asmrPreset: latestBrief.asmrPreset,
                          hook3s: latestBrief.hook3s,
                          cta: latestBrief.cta,
                          voiceoverScript: latestBrief.voiceoverScript ?? "",
                          scenes: latestBrief.scenes,
                        });
                      } else {
                        failedBatch = true;
                        setError(
                          mJson.error ||
                            `Chặng 2/2 bị gián đoạn ở lô ${bIdx + 1}/${batches.length} — phần đã xong đã được lưu, bạn có thể bấm Tiếp tục Chặng 2/2.`
                        );
                        break;
                      }
                    } catch {
                      failedBatch = true;
                      setError(
                        `Chặng 2/2 quá thời gian ở lô ${bIdx + 1}/${batches.length} — phần đã xong đã được lưu, bạn có thể bấm Tiếp tục Chặng 2/2.`
                      );
                      break;
                    }
                  }

                  if (!failedBatch) {
                    const now = new Date();
                    const timeLabel = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
                    setStoryboardFreshBanner({
                      timeLabel,
                      sceneCount: latestBrief.scenes.length,
                      briefId: latestBrief.id,
                    });
                    setDirectorSubTab("storyboard");
                    showToast(
                      `Đã hoàn tất Chặng 2/2 cho ${pendingNums.length} cảnh còn thiếu!`
                    );
                  }
                } finally {
                  setRegeneratingLookbook(false);
                  setRegeneratingLookbookStage(null);
                }
              }}
              onRegenerateStoryboard={async () => {
                const cfg = resolveLookbookConfig(product);
                if (!cfg || !activeBrief) return;
                const wasEmptyStoryboard = (activeBrief.scenes ?? []).length === 0;
                setRegeneratingLookbook(true);
                setRegeneratingLookbookStage("Chặng 1/2: Lên Concept & Hook...");
                setError(null);
                try {
                  const res = await fetch("/api/products/lookbook", {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    signal: AbortSignal.timeout(62_000),
                    body: JSON.stringify({
                      productId: product.id,
                      briefId: activeBrief.id,
                      lookbookConfig: cfg,
                      makeupPresetId,
                      hairPresetId,
                    }),
                  });
                  const raw = await res.text();
                  let j: {
                    product?: Product;
                    brief?: VideoBrief;
                    error?: string;
                  } = {};
                  try {
                    j = JSON.parse(raw);
                  } catch {
                    throw new Error(
                      res.status === 504 || res.status === 502 || res.status === 503
                        ? `Quá thời gian xử lý trên server khi sinh lại Storyboard (HTTP ${res.status}) — dữ liệu cũ được giữ nguyên, vui lòng bấm thử lại.`
                        : `Sinh lại Storyboard lỗi phản hồi (HTTP ${res.status}).`
                    );
                  }
                  if (!res.ok || !j.brief) {
                    throw new Error(
                      j.error || "Sinh lại Storyboard Lookbook thất bại."
                    );
                  }

                  let latestBrief: VideoBrief = j.brief;
                  // Immediately persist Stage 1/2 checkpoint to UI state so partial progress is never lost
                  setData((prev) =>
                    prev
                      ? {
                          ...prev,
                          product: j.product ?? prev.product,
                          briefs: prev.briefs.map((b) =>
                            b.id === latestBrief.id ? latestBrief : b
                          ),
                        }
                      : prev
                  );
                  setEditBrief({
                    aestheticStyle: latestBrief.aestheticStyle,
                    targetAudience: latestBrief.targetAudience,
                    conceptSummary: latestBrief.conceptSummary,
                    deliveryMode: latestBrief.deliveryMode,
                    asmrPreset: latestBrief.asmrPreset,
                    hook3s: latestBrief.hook3s,
                    cta: latestBrief.cta,
                    voiceoverScript: latestBrief.voiceoverScript ?? "",
                    scenes: latestBrief.scenes,
                  });

                  let motionFallbackNotice = false;

                  // Sub-Agent 3B: Enrich detailed acting & Human Realism V4 motionPlan (skipped in Photo Lookbook mode)
                  const sceneNums = isLookbookPhotoMode(j.product ?? product)
                    ? []
                    : (latestBrief.scenes ?? []).map((s) => s.sceneNumber);
                  const batches: number[][] = [];
                  for (let i = 0; i < sceneNums.length; i += 2) {
                    batches.push(sceneNums.slice(i, i + 2));
                  }
                  for (let bIdx = 0; bIdx < batches.length; bIdx++) {
                    setRegeneratingLookbookStage(
                      batches.length > 1
                        ? `Chặng 2/2 (${bIdx + 1}/${batches.length}): Biên đạo Motion V4...`
                        : "Chặng 2/2: Biên đạo Motion V4 từng Look..."
                    );
                    try {
                      const mRes = await fetch("/api/products/lookbook/motion", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        signal: AbortSignal.timeout(62_000),
                        body: JSON.stringify({
                          productId: product.id,
                          briefId: latestBrief.id,
                          sceneNumbers: batches[bIdx],
                        }),
                      });
                      const mJson = (await mRes.json().catch(() => ({}))) as {
                        brief?: VideoBrief;
                      };
                      if (mRes.ok && mJson.brief) {
                        latestBrief = mJson.brief;
                        setData((prev) =>
                          prev
                            ? {
                                ...prev,
                                briefs: prev.briefs.map((b) =>
                                  b.id === latestBrief.id ? latestBrief : b
                                ),
                              }
                            : prev
                        );
                        setEditBrief({
                          aestheticStyle: latestBrief.aestheticStyle,
                          targetAudience: latestBrief.targetAudience,
                          conceptSummary: latestBrief.conceptSummary,
                          deliveryMode: latestBrief.deliveryMode,
                          asmrPreset: latestBrief.asmrPreset,
                          hook3s: latestBrief.hook3s,
                          cta: latestBrief.cta,
                          voiceoverScript: latestBrief.voiceoverScript ?? "",
                          scenes: latestBrief.scenes,
                        });
                      } else {
                        motionFallbackNotice = true;
                        break;
                      }
                    } catch {
                      motionFallbackNotice = true;
                      break;
                    }
                  }

                  const now = new Date();
                  const timeLabel = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
                  setStoryboardFreshBanner({
                    timeLabel,
                    sceneCount: latestBrief.scenes.length,
                    briefId: latestBrief.id,
                  });
                  if (!motionFallbackNotice) {
                    setDirectorSubTab("storyboard");
                  }
                  showToast(
                    motionFallbackNotice
                      ? "Đã lưu Chặng 1/2 (Chặng 2/2 bị gián đoạn) — bấm 'Tiếp tục Chặng 2/2' ở Tab 2.1 để chạy nốt phần còn thiếu."
                      : wasEmptyStoryboard
                        ? "Đã sinh Storyboard + Motion V4 cho Bước 2.2!"
                        : "Đã sinh lại Storyboard + Motion V4 chuẩn theo Template mới!"
                  );
                } catch (e) {
                  setError(
                    e instanceof Error
                      ? e.message
                      : "Sinh lại Storyboard thất bại."
                  );
                } finally {
                  setRegeneratingLookbook(false);
                  setRegeneratingLookbookStage(null);
                }
              }}
              onChangeNail={(nextNailId) => {
                setNailPresetId(nextNailId);
                const cfg = resolveLookbookConfig(product);
                if (cfg && product.analysis) {
                  void fetch(`/api/products/${product.id}/analyze`, {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      lookbookConfig: { ...cfg, nailPresetId: nextNailId },
                    }),
                  }).then(async (r) => {
                    const j = (await r.json().catch(() => ({}))) as { product?: Product };
                    if (r.ok && j.product) {
                      setData((prev) => (prev ? { ...prev, product: j.product! } : prev));
                      showToast("Đã lưu tùy chọn Nails!");
                    }
                  });
                }
              }}
              onChangeLookbookConfig={(patch: Partial<LookbookCampaignConfig>) => {
                const cfg = resolveLookbookConfig(product);
                if (!cfg || !product.analysis) return;
                if (patch.motionMode !== undefined) {
                  setMotionMode(normalizeMotionMode(patch.motionMode));
                }
                if (patch.trendSelectionMode !== undefined) {
                  setTrendSelectionMode(
                    normalizeTrendSelectionMode(patch.trendSelectionMode)
                  );
                }
                const nextCfg: LookbookCampaignConfig = { ...cfg, ...patch };
                // Optimistic local update so immediate Step 2 approval never reads stale lookbookConfig
                setData((prev) =>
                  prev && prev.product.analysis
                    ? {
                        ...prev,
                        product: {
                          ...prev.product,
                          analysis: {
                            ...prev.product.analysis,
                            lookbookConfig: nextCfg,
                          },
                        },
                      }
                    : prev
                );
                void fetch(`/api/products/${product.id}/analyze`, {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ lookbookConfig: nextCfg }),
                }).then(async (r) => {
                  const j = (await r.json().catch(() => ({}))) as { product?: Product };
                  if (r.ok && j.product) {
                    setData((prev) => (prev ? { ...prev, product: j.product! } : prev));
                    showToast("Đã lưu cấu hình Lookbook!");
                  }
                });
              }}
            />
          )}

          {directorSubTab === "concept" && !isLookbookCampaign(product) && (
            <>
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

          {/* ZONE 1B: Viral Playbook as Script Structure (Does NOT overwrite Scenario/Background) */}
          <div className="studio-card space-y-4 p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-zinc-900">
                  Cấu trúc Kịch bản (Viral Playbook · Không ghi đè Bối cảnh)
                </h2>
                <p className="mt-0.5 text-xs text-stone-500">
                  Chọn cấu trúc Hook &amp; nhịp cắt cảnh mong muốn. Bối cảnh bạn chọn ở Khu vực 1 luôn được giữ nguyên (tự động đồng bộ khi bấm AI đề xuất).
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
                            pb.audioType === "veo_talking"
                              ? "bg-rose-100 text-rose-800"
                              : pb.audioType === "voiceover"
                                ? "bg-violet-100 text-violet-800"
                                : pb.audioType === "pure_visual"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-amber-100 text-amber-800"
                          )}
                        >
                          {pb.audioType === "veo_talking"
                            ? `Veo 3 Nói · ${pb.defaultSceneCount} cảnh`
                            : pb.audioType === "voiceover"
                              ? `Voiceover · ${pb.defaultSceneCount} cảnh`
                              : pb.audioType === "pure_visual"
                                ? `Thuần Visual · ${pb.defaultSceneCount} cảnh`
                                : `Nhạc + Text · ${pb.defaultSceneCount} cảnh`}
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

          {/* ZONE 2: Live Synced Summary Bar + Makeup/Hair M×N + Collapsible 3-Axis Tuning */}
          <div className="studio-card space-y-5 p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-zinc-900">
                  Khu vực 2 — Tóm tắt Cấu hình đã đồng bộ &amp; Makeup / Kiểu tóc (M×N)
                </h2>
                <p className="mt-0.5 text-xs text-stone-500">
                  Mọi lựa chọn từ Khu vực 1 đã tự động điền sẵn bên dưới. Bạn chỉ cần chọn Makeup &amp; Kiểu tóc (hoặc mở rộng nếu muốn tự chỉnh lại 3 trục).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAdvancedAxes((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-800 hover:bg-stone-50"
              >
                <span>
                  {showAdvancedAxes
                    ? "Thu gọn bảng 3 trục"
                    : "Tinh chỉnh 3 trục & Ảnh nền"}
                </span>
              </button>
            </div>

            {/* Live Synced Pills Summary */}
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-violet-200 bg-violet-50/50 px-3.5 py-2.5 text-xs">
              <span className="font-bold text-violet-950">Đang khóa:</span>
              <span className="rounded-md bg-white px-2.5 py-1 font-semibold text-zinc-800 border border-stone-200">
                Format: {VIDEO_FORMATS.find((f) => f.id === format)?.label || format}
              </span>
              <span className="rounded-md bg-amber-50 px-2.5 py-1 font-semibold text-amber-900 border border-amber-200">
                Bối cảnh: {getScenarioMeta(scenario).label}
                {backgroundLabel ? ` (${backgroundLabel})` : ""}
              </span>
              <span className="rounded-md bg-violet-100 px-2.5 py-1 font-semibold text-violet-900 border border-violet-200">
                Phong cách: {getCreativeStyleMeta(creativeStyleId).label}
              </span>
              {playbookId && (
                <span className="rounded-md bg-rose-100 px-2.5 py-1 font-semibold text-rose-800 border border-rose-200">
                  Playbook:{" "}
                  {VIRAL_PLAYBOOKS.find((p) => p.id === playbookId)?.label}
                </span>
              )}
              {selectedColor && (
                <span className="rounded-md bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-800 border border-emerald-200">
                  Màu SP: {selectedColor}
                </span>
              )}
              <span className="rounded-md bg-indigo-50 px-2.5 py-1 font-semibold text-indigo-800 border border-indigo-200">
                Thể hiện: {DELIVERY_MODES.find((d) => d.id === deliveryMode)?.shortLabel}
              </span>
              <span className="rounded-md bg-zinc-100 px-2.5 py-1 font-semibold text-zinc-800 border border-zinc-200">
                {sceneCount ? `${sceneCount} cảnh (~${sceneCount * 8}s)` : "Số cảnh: Tự động"}
              </span>
              {asmrPreset !== "none" && (
                <span className="rounded-md bg-teal-50 px-2.5 py-1 font-semibold text-teal-800 border border-teal-200">
                  ASMR: {ASMR_PRESETS.find((a) => a.id === asmrPreset)?.label}
                </span>
              )}
            </div>

            {/* Delivery Mode + Flexible Scene Count + Optional ASMR Controls */}
            <div className="space-y-4 rounded-xl border border-indigo-200/70 bg-indigo-50/30 p-4">
              <div className="space-y-2">
                <div className="text-xs font-bold text-zinc-900">
                  Chế độ Thể hiện Âm thanh / Khẩu hình (Delivery Mode)
                </div>
                <div className="grid gap-2.5 md:grid-cols-3">
                  {DELIVERY_MODES.map((dm) => {
                    const active = deliveryMode === dm.id;
                    return (
                      <button
                        key={dm.id}
                        type="button"
                        onClick={() => setDeliveryMode(dm.id)}
                        className={cn(
                          "rounded-xl border p-3 text-left transition-all",
                          active
                            ? "border-indigo-600 bg-indigo-600 text-white shadow-xs"
                            : "border-stone-200 bg-white text-zinc-800 hover:border-indigo-300"
                        )}
                      >
                        <div className="text-xs font-bold">{dm.label}</div>
                        <p
                          className={cn(
                            "mt-1 text-[11px] leading-relaxed",
                            active ? "text-indigo-100" : "text-stone-500"
                          )}
                        >
                          {dm.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <div className="text-xs font-bold text-zinc-800">
                    Số phân cảnh linh hoạt (1–6 cảnh · ~8s/cảnh)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {([null, 1, 2, 3, 4, 5, 6] as Array<number | null>).map((cnt) => {
                      const active = sceneCount === cnt;
                      return (
                        <button
                          key={cnt === null ? "auto" : String(cnt)}
                          type="button"
                          onClick={() => setSceneCount(cnt)}
                          className={cn(
                            "rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-all",
                            active
                              ? "border-zinc-900 bg-zinc-900 text-white"
                              : "border-stone-300 bg-white text-zinc-700 hover:border-zinc-500"
                          )}
                        >
                          {cnt === null ? "Auto (theo Concept)" : `${cnt} cảnh (~${cnt * 8}s)`}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-bold text-zinc-800">
                    Âm thanh ASMR nền cho Veo 3 (Optional · Tắt/Bật tự do)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {ASMR_PRESETS.map((ap) => {
                      const active = asmrPreset === ap.id;
                      return (
                        <button
                          key={ap.id}
                          type="button"
                          title={ap.description}
                          onClick={() => setAsmrPreset(ap.id)}
                          className={cn(
                            "rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-all",
                            active
                              ? "border-teal-600 bg-teal-600 text-white"
                              : "border-stone-300 bg-white text-zinc-700 hover:border-teal-400"
                          )}
                        >
                          {ap.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Music-First Compact Agent 06A: Pick R2 BGM or Drop MP3/MP4 -> Audio Beat Map -> Agent 03 & Step 04 */}
              <AudioDirectorStudio
                mode="music_first"
                recommendedBgmGenre={
                  VIRAL_PLAYBOOKS.find((p) => p.id === playbookId)
                    ?.recommendedBgmNote
                }
                audioConfig={step2AudioConfig}
                onAudioConfigChange={setStep2AudioConfig}
              />
            </div>

            {/* Makeup (Reference Face) × Hair Style (Text Preset) M×N Picker */}
            <div className="space-y-3 rounded-xl border border-stone-200 bg-stone-50/60 p-4">
              {activeBrief &&
                (hairPresetId !== (activeBrief.hairPresetId || "straight_wispy") ||
                  makeupPresetId !== (activeBrief.makeupPresetId || DEFAULT_MAKEUP_PRESET_ID)) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] text-amber-900">
                    <span>
                      <strong>Chưa lưu Tóc/Makeup mới vào Brief #{activeBrief.id}:</strong> bấm <strong>Lưu Tóc &amp; Makeup</strong> hoặc bấm <strong>Lưu Brief</strong> ở Tab 2.2 trước khi F5.
                    </span>
                    <button
                      type="button"
                      disabled={savingBrief}
                      onClick={() => void handleSaveBriefEdits()}
                      className="inline-flex items-center gap-1 rounded-md bg-amber-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-amber-700 disabled:opacity-50"
                    >
                      <Save className="h-3 w-3" />
                      <span>Lưu Tóc &amp; Makeup</span>
                    </button>
                  </div>
                )}
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <div className="text-xs font-bold text-zinc-800">
                  Tone Makeup (Ảnh Mặt Master từ /koc)
                </div>
                <div className="flex flex-wrap gap-2">
                  {filterCleanMakeupPresets(koc?.makeupPresets).map((m) => {
                    const active = makeupPresetId === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setMakeupPresetId(m.id)}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-all",
                          active
                            ? "border-violet-600 bg-violet-600 text-white"
                            : "border-stone-300 bg-white text-zinc-700 hover:border-violet-400"
                        )}
                      >
                        {m.imageUrl && (
                          <img
                            src={m.imageUrl}
                            alt={m.name}
                            className="h-4 w-4 rounded-full object-cover"
                          />
                        )}
                        <span>{m.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-bold text-zinc-800">
                  Kiểu tóc (Phối tự do · Không cần ảnh ref riêng)
                </div>
                <div className="flex flex-wrap gap-2">
                  {KOC_HAIR_PRESETS.map((h) => {
                    const active = hairPresetId === h.id;
                    return (
                      <button
                        key={h.id}
                        type="button"
                        onClick={() => setHairPresetId(h.id)}
                        className={cn(
                          "rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-all",
                          active
                            ? "border-zinc-900 bg-zinc-900 text-white"
                            : "border-stone-300 bg-white text-zinc-700 hover:border-zinc-500"
                        )}
                      >
                        {h.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Nails Preset (Phương án A — áp dụng cả Review cũ & Lookbook) */}
              <div className="space-y-1.5 border-t border-stone-200 pt-2">
                <div className="text-[11px] font-semibold text-stone-600">
                  Móng tay (Nails — Phương án A · 0 tốn R2, không chiếm ảnh ref Flow)
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {KOC_NAIL_PRESETS.map((n) => {
                    const active = nailPresetId === n.id;
                    return (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => setNailPresetId(n.id)}
                        className={cn(
                          "rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-all",
                          active
                            ? "border-violet-700 bg-violet-700 text-white"
                            : "border-stone-300 bg-white text-zinc-700 hover:border-zinc-500"
                        )}
                      >
                        {n.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Motion Mode (Pose dáng vs Nhảy bắt trend TikTok — dùng chung Lookbook & Review) */}
              <div className="space-y-2 border-t border-stone-200 pt-3">
                <div className="grid gap-3 md:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-indigo-950">
                      Chế độ Chuyển động (Motion Mode — áp dụng chung cả video)
                    </label>
                    <select
                      value={motionMode}
                      onChange={(e) =>
                        setMotionMode(e.target.value as MotionMode)
                      }
                      className="w-full rounded-lg border border-indigo-300 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-900"
                    >
                      <option value="pose_default">
                        Pose dáng / Review tự nhiên (Mặc định)
                      </option>
                      <option value="tiktok_dance">
                        Nhảy bắt trend TikTok (Full Choreography · Đồng bộ phách nhạc)
                      </option>
                    </select>
                  </div>

                  {motionMode === "tiktok_dance" ? (
                    <div>
                      <label className="mb-1 block text-xs font-bold text-indigo-950">
                        Bài nhảy Trend (lưu cố định trên từng cảnh khi duyệt)
                      </label>
                      <select
                        value={trendSelectionMode}
                        onChange={(e) =>
                          setTrendSelectionMode(
                            e.target.value as TrendSelectionMode
                          )
                        }
                        className="w-full rounded-lg border border-indigo-300 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-900"
                      >
                        <option value="auto_by_accessories">
                          Tự chọn theo nhạc (BPM) &amp; khung hình (ưu tiên bài Đã kiểm chứng)
                        </option>
                        {ACTIVE_TIKTOK_TREND_PRESETS.map((preset) => (
                          <option key={preset.id} value={preset.id}>
                            [{preset.validationBadgeVi}] {preset.labelVi} ({preset.shortTagVi})
                          </option>
                        ))}
                        {isDeprecatedTrendPresetId(trendSelectionMode) && (
                          <option value={trendSelectionMode} disabled>
                            [Ngừng dùng - Legacy]{" "}
                            {TIKTOK_TREND_PRESETS.find((p) => p.id === trendSelectionMode)?.labelVi}
                          </option>
                        )}
                      </select>
                      {(() => {
                        const chosen = TIKTOK_TREND_PRESETS.find(
                          (p) => p.id === trendSelectionMode
                        );
                        if (!chosen) {
                          return (
                            <p className="mt-1 text-[10px] text-indigo-800/80">
                              Chế độ Dance tự động loại bỏ túi xách/đạo cụ cầm tay ở Bước 3 để 2 tay tự do nhảy chuẩn (hợp cả quần dài lẫn váy, giày giữ toàn thân) và chọn bài khớp BPM &amp; khung hình.
                            </p>
                          );
                        }
                        return (
                          <div className="mt-1 flex items-center gap-1.5 text-[10px]">
                            <span
                              className={cn(
                                "rounded-full px-2 py-0.5 font-semibold",
                                chosen.validationStatus === "verified"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-amber-100 text-amber-800"
                              )}
                            >
                              {chosen.validationBadgeVi}
                            </span>
                            <span className="text-zinc-600">{chosen.validationNoteVi}</span>
                          </div>
                        );
                      })()}
                    </div>
                  ) : (
                    <div className="flex items-center text-[11px] leading-relaxed text-stone-600">
                      Bấm <strong>Duyệt Kịch bản</strong> sẽ biên soạn <strong>Image Prompt</strong> cho Bước 3; bấm <strong>Duyệt ảnh Bước 3</strong> Vision Director sẽ nhìn thẳng ảnh thật viết <strong>Prompt Video 4 lớp</strong>.
                    </div>
                  )}
                </div>
                {motionMode === "tiktok_dance" &&
                  deliveryMode === "veo_talking_head" && (
                    <p className="text-[11px] text-indigo-800">
                      <strong>Bảo vệ Lip-Sync:</strong> Cảnh nói thoại tiếng Việt (<code>veo_lip_sync</code>) vẫn tự động giữ khung ngực-lên nói bình thường; các cảnh B-roll toàn thân/trung cận sẽ chạy Nhảy bắt trend TikTok.
                    </p>
                  )}
              </div>
            </div>
            </div>

            {showAdvancedAxes && (
            <div className="space-y-5 border-t border-stone-200 pt-4">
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
            </div>
            )}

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
            </>
          )}

          {directorSubTab === "storyboard" && (!activeBrief || activeBrief.scenes.length === 0) && (
            <div className="studio-card border-dashed p-10 text-center text-xs text-stone-500 space-y-3">
              <p>Chưa sinh Storyboard cho chiến dịch này. Hãy kiểm tra cấu hình ở <strong>Tab 2.1</strong> rồi bấm <strong>Sinh Storyboard</strong>.</p>
              <button
                type="button"
                onClick={() => setDirectorSubTab("concept")}
                className="rounded-xl bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-700"
              >
                ← Về Tab 2.1 Thiết lập &amp; Sinh Storyboard
              </button>
            </div>
          )}

          {directorSubTab === "storyboard" && activeBrief && activeBrief.scenes.length > 0 && editBrief && (
            <div className="studio-card space-y-5 p-6">
              {storyboardFreshBanner &&
                storyboardFreshBanner.briefId === activeBrief.id && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                      <span>
                        ✓ Vừa sinh Storyboard mới lúc{" "}
                        <strong>{storyboardFreshBanner.timeLabel}</strong> (
                        {storyboardFreshBanner.sceneCount} cảnh)
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setStoryboardFreshBanner(null)}
                      className="rounded-md px-2 py-0.5 text-sm font-bold text-emerald-700 hover:bg-emerald-100"
                      aria-label="Đóng thông báo"
                    >
                      ×
                    </button>
                  </div>
                )}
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
                  <label
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-2 text-[11px] font-medium text-stone-700 hover:bg-stone-100"
                    title="Tự động chạy ngầm Agent 05 tạo caption TikTok + Facebook kèm link đồ phối ngay khi duyệt Brief"
                  >
                    <input
                      type="checkbox"
                      checked={autoSocialOnApprove}
                      onChange={(e) => setAutoSocialOnApprove(e.target.checked)}
                      className="h-3.5 w-3.5 rounded accent-emerald-600"
                    />
                    <span>Tự tạo Social Copy</span>
                  </label>
                  <button
                    type="button"
                    disabled={savingBrief || compilingImagePrompts}
                    onClick={() => void handleApproveBriefAndCompileImages()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {compilingImagePrompts ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {compilingImagePrompts
                        ? "Đang sinh Image Prompt cho Bước 3..."
                        : activeBrief.status === "approved"
                          ? "Đã duyệt → Cập nhật Image Prompt & Sang Bước 3"
                          : "Duyệt Kịch bản → Sinh Image Prompt Bước 3"}
                    </span>
                  </button>
                </div>
              </div>

              {/* Issue #3: Partial Image Prompt compile failure retry banner */}
              {missingImagePromptScenes.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900">
                  <span>
                    <strong>Chưa hoàn tất Image Prompt cho:</strong>{" "}
                    {missingImagePromptScenes.map((n) => `SC-0${n}`).join(", ")}. Brief vẫn đang giữ ở trạng thái{" "}
                    <strong>Nháp</strong> (các cảnh đã biên soạn xong vẫn được lưu nguyên vẹn).
                  </span>
                  <button
                    type="button"
                    disabled={compilingImagePrompts || savingBrief}
                    onClick={() =>
                      void handleApproveBriefAndCompileImages(
                        missingImagePromptScenes
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                  >
                    {compilingImagePrompts ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Wand2 className="h-3 w-3" />
                    )}
                    <span>
                      Thử lại riêng cảnh thiếu ({missingImagePromptScenes.length})
                    </span>
                  </button>
                </div>
              )}

              {/* Live Quality Gate (Skill 07 · 0 token) */}
              {liveBriefQuality && (
                <div
                  className={cn(
                    "space-y-2 rounded-xl border p-3.5 text-xs",
                    liveBriefQuality.grade === "pass"
                      ? "border-emerald-200 bg-emerald-50/70 text-emerald-950"
                      : liveBriefQuality.grade === "revise"
                        ? "border-amber-200 bg-amber-50/70 text-amber-950"
                        : "border-rose-200 bg-rose-50/70 text-rose-950"
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold">
                        Quality Gate (Skill 07 · 0 token): {liveBriefQuality.score}/100
                      </span>
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[10px] font-bold uppercase",
                          liveBriefQuality.grade === "pass"
                            ? "bg-emerald-600 text-white"
                            : liveBriefQuality.grade === "revise"
                              ? "bg-amber-600 text-white"
                              : "bg-rose-600 text-white"
                        )}
                      >
                        {liveBriefQuality.grade === "pass"
                          ? "Đạt chuẩn"
                          : liveBriefQuality.grade === "revise"
                            ? "Nên tinh chỉnh nhẹ"
                            : "Cần sửa Hard Constraint"}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] opacity-80">
                        {liveBriefQuality.stats.sceneCount} cảnh ·{" "}
                        {editBrief.deliveryMode === "veo_talking_head"
                          ? `${liveBriefQuality.stats.speakingSceneCount} cảnh nói Veo 3`
                          : editBrief.deliveryMode === "visual_music_only"
                            ? "0% thoại (Visual + Nhạc)"
                            : `${liveBriefQuality.stats.totalVoiceWords} chữ Voiceover`}
                        {editBrief.asmrPreset !== "none"
                          ? ` · ASMR: ${ASMR_PRESETS.find((a) => a.id === editBrief.asmrPreset)?.label}`
                          : ""}
                      </span>
                      {(liveBriefQuality.hardFailures.length > 0 ||
                        liveBriefQuality.suggestions.length > 0) && (
                        <button
                          type="button"
                          disabled={repairingBrief || savingBrief}
                          onClick={handleRepairBrief}
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-semibold text-white shadow-xs transition-colors disabled:opacity-60",
                            liveBriefQuality.hardFailures.length > 0
                              ? "bg-rose-600 hover:bg-rose-700"
                              : "bg-amber-600 hover:bg-amber-700"
                          )}
                        >
                          {repairingBrief ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Wand2 className="h-3.5 w-3.5" />
                          )}
                          <span>
                            {repairingBrief
                              ? "AI đang sửa lỗi..."
                              : "AI Tự sửa toàn bộ lỗi"}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                  {liveBriefQuality.hardFailures.length > 0 && (
                    <ul className="list-disc space-y-0.5 pl-4 text-[11px] font-medium text-rose-800">
                      {liveBriefQuality.hardFailures.map((err, i) => (
                        <li key={i}>{err}</li>
                      ))}
                    </ul>
                  )}
                  {liveBriefQuality.suggestions.length > 0 && (
                    <ul className="list-disc space-y-0.5 pl-4 text-[11px] text-amber-800">
                      {liveBriefQuality.suggestions.map((sug, i) => (
                        <li key={i}>{sug}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {/* Human Realism V4 Local Critic + Preview Diff (0 token) */}
              {editBrief && activeBrief && (
                <HumanRealismStep2Panel
                  scenes={editBrief.scenes}
                  sceneAssets={activeAsset?.sceneAssets ?? []}
                  imagesApproved={activeAsset?.imagesApproved}
                  onApplyScenePatch={handleApplyRealismScenePatch}
                  onShowToast={showToast}
                  context={{
                    productName: product.name,
                    productCategory: product.category,
                    selectedColor: product.selectedColor,
                    productAnalysis: product.analysis,
                    stylingItems: product.stylingItems ?? [],
                    kocName: koc?.name,
                    kocHeightCm: koc?.heightCm,
                    kocWeightKg: koc?.weightKg,
                    characterDna: koc?.characterDna,
                    makeupPresetId:
                      makeupPresetId || activeBrief.makeupPresetId,
                    makeupPresets: koc?.makeupPresets ?? [],
                    hairPresetId:
                      hairPresetId || activeBrief.hairPresetId,
                    nailPresetId:
                      resolveLookbookConfig(product)?.nailPresetId ||
                      nailPresetId ||
                      getKocDefaultNailPresetId(
                        koc?.makeupPresets,
                        koc?.defaultNailPresetId
                      ),
                    actingMode: resolveLookbookConfig(product)?.actingMode ?? null,
                    scenario: activeBrief.scenario,
                    backgroundLabel: activeBrief.backgroundLabel,
                    backgroundImageUrl: activeBrief.backgroundImageUrl,
                    aestheticStyle: editBrief.aestheticStyle,
                    deliveryMode: editBrief.deliveryMode,
                    briefAsmrPreset: editBrief.asmrPreset,
                    lookbookConfig: resolveLookbookConfig(product),
                  }}
                />
              )}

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

                {editBrief.scenes.map((scene, idx) => {
                  const updateScene = (patch: Partial<VideoBriefScene>) => {
                    const next = [...editBrief.scenes];
                    next[idx] = { ...scene, ...patch };
                    setEditBrief({ ...editBrief, scenes: next });
                  };
                  const activeClipSec: 4 | 6 | 8 =
                    scene.recommendedClipSec ??
                    (scene.durationSec <= 5
                      ? 4
                      : scene.durationSec <= 6.5
                        ? 6
                        : 8);
                  const isRef40LookScene =
                    isLookbookCampaign(product) &&
                    resolveLookbookConfig(product)?.templateId ===
                      "doorway_walk_editorial" &&
                    scene.sceneRole !== "intro_bundle";
                  const clipSecOptions: ReadonlyArray<4 | 6 | 8> =
                    isRef40LookScene ? [4, 6, 8] : [4, 8];

                  return (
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
                          {scene.title}
                        </span>
                        {/* Per-Scene Hair & Makeup Override (#15 — áp dụng cả Lookbook & Review cũ) */}
                        <select
                          value={scene.hairPresetId || ""}
                          onChange={(e) =>
                            updateScene({ hairPresetId: e.target.value || null })
                          }
                          title="Kiểu tóc riêng cho cảnh này (để trống = kế thừa chiến dịch)"
                          className="rounded-md border border-stone-300 bg-white px-2 py-0.5 text-[10px] font-medium text-zinc-700"
                        >
                          <option value="">Tóc: Kế thừa</option>
                          {KOC_HAIR_PRESETS.map((h) => (
                            <option key={h.id} value={h.id}>
                              Tóc: {h.name}
                            </option>
                          ))}
                        </select>
                        <select
                          value={scene.makeupPresetId || ""}
                          onChange={(e) =>
                            updateScene({ makeupPresetId: e.target.value || null })
                          }
                          title="Makeup riêng cho cảnh này (chọn Mặt mộc cho cảnh chưa try-on / Intro)"
                          className="rounded-md border border-stone-300 bg-white px-2 py-0.5 text-[10px] font-medium text-zinc-700"
                        >
                          <option value="">Makeup: Kế thừa</option>
                          {(() => {
                            const list = (
                              koc?.makeupPresets?.length
                                ? koc.makeupPresets
                                : DEFAULT_MAKEUP_PRESETS
                            ).filter((m) => m.id !== KOC_NAIL_DEFAULT_MARKER_ID);
                            const withBare = list.some((m) => m.id === "bare_face")
                              ? list
                              : [DEFAULT_MAKEUP_PRESETS[0], ...list];
                            return withBare.map((m) => (
                              <option key={m.id} value={m.id}>
                                Make: {m.name}
                              </option>
                            ));
                          })()}
                        </select>
                        {/* Editable Duration 4s / 6s / 8s */}
                        <div className="inline-flex items-center overflow-hidden rounded-md border border-stone-300 bg-white text-[10px] font-bold">
                          {clipSecOptions.map((sec) => (
                            <button
                              key={sec}
                              type="button"
                              onClick={() =>
                                updateScene({
                                  durationSec: sec,
                                  recommendedClipSec: sec,
                                })
                              }
                              className={cn(
                                "px-2 py-0.5 transition-colors",
                                activeClipSec === sec
                                  ? "bg-zinc-900 text-white"
                                  : "text-stone-600 hover:bg-stone-100"
                              )}
                            >
                              {sec}s
                            </button>
                          ))}
                        </div>
                        {isRef40LookScene && (
                          <div className="w-full flex flex-wrap items-center gap-1.5 rounded-lg border border-fuchsia-200 bg-fuchsia-50/70 px-2.5 py-1.5 text-[11px] font-medium text-fuchsia-950">
                            <span className="rounded bg-fuchsia-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                              ref-40 · Ingredients to Video (6s)
                            </span>
                            <span>0.0–1.5s Bước ra cửa</span>
                            <span className="text-fuchsia-400">·</span>
                            <span>1.5–3.5s Chính diện khoe phom</span>
                            <span className="text-fuchsia-400">·</span>
                            <span>3.5–5.5s Quay lưng bước vào cửa</span>
                          </div>
                        )}
                        {scene.purpose && (
                          <span className="rounded-md bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                            {scene.purpose}
                          </span>
                        )}
                        <span
                          className={cn(
                            "rounded-md px-2 py-0.5 text-[11px] font-semibold",
                            scene.speakingMode === "veo_lip_sync"
                              ? "bg-indigo-100 text-indigo-800"
                              : "bg-stone-200 text-stone-700"
                          )}
                        >
                          {scene.speakingMode === "veo_lip_sync"
                            ? "Veo 3 Nói khớp miệng (Chest-up)"
                            : "Im môi B-roll"}
                        </span>
                        {scene.transitionHint && (
                          <span className="rounded-md bg-violet-50 px-2 py-0.5 text-[10px] font-semibold text-violet-700">
                            Chuyển cảnh: {scene.transitionHint}
                          </span>
                        )}
                        {scene.asmrPreset && scene.asmrPreset !== "none" && (
                          <span className="rounded-md bg-teal-50 px-2 py-0.5 text-[10px] font-semibold text-teal-700">
                            ASMR: {ASMR_PRESETS.find((a) => a.id === scene.asmrPreset)?.label || scene.asmrPreset}
                          </span>
                        )}
                        {scene.beatSyncCue && (
                          <span className="rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                            Beat: {scene.beatSyncCue}
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={recompilingSceneNum === scene.sceneNumber}
                        onClick={() => handleRecompileScene(idx)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-violet-300 bg-violet-600 px-3 py-1.5 text-[11px] font-semibold text-white shadow-xs hover:bg-violet-700 disabled:opacity-50"
                      >
                        {recompilingSceneNum === scene.sceneNumber ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <RefreshCw className="h-3 w-3" />
                        )}
                        <span>
                          {recompilingSceneNum === scene.sceneNumber
                            ? "Đang tạo lại Prompt..."
                            : "Tạo lại Prompt Ảnh & Veo 3"}
                        </span>
                      </button>
                    </div>

                    {/* Editable Shot Type & Camera Movement */}
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <div>
                        <label className="mb-0.5 block text-[11px] font-semibold text-stone-600">
                          Góc quay / Cỡ cảnh (Shot Type)
                        </label>
                        <input
                          type="text"
                          value={scene.shotType}
                          onChange={(e) =>
                            updateScene({ shotType: e.target.value })
                          }
                          placeholder="VD: Full-body front / Medium close-up chest-up..."
                          className="w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs text-zinc-800 focus:border-violet-500 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[11px] font-semibold text-stone-600">
                          Chuyển động máy (Camera Movement)
                        </label>
                        <input
                          type="text"
                          value={scene.cameraMovement}
                          onChange={(e) =>
                            updateScene({ cameraMovement: e.target.value })
                          }
                          placeholder="VD: Slow push-in / Static locked tripod..."
                          className="w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs text-zinc-800 focus:border-violet-500 focus:outline-none"
                        />
                      </div>
                    </div>

                    {/* Editable Action Description & On-Screen Text */}
                    <div className="grid gap-2.5 lg:grid-cols-3">
                      <div className="lg:col-span-2">
                        <label className="mb-0.5 block text-[11px] font-semibold text-stone-600">
                          Hành động KOC (Action Description)
                        </label>
                        <textarea
                          rows={2}
                          value={scene.actionDescription}
                          onChange={(e) =>
                            updateScene({ actionDescription: e.target.value })
                          }
                          placeholder="Mô tả tư thế, thao tác tay và chuyển động cụ thể của KOC..."
                          className="w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs leading-relaxed text-zinc-800 focus:border-violet-500 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[11px] font-semibold text-amber-800">
                          Text trên màn hình (On-Screen Text)
                        </label>
                        <textarea
                          rows={2}
                          value={scene.onScreenText || ""}
                          onChange={(e) =>
                            updateScene({ onScreenText: e.target.value })
                          }
                          placeholder="Câu hook / chữ ngắn hiển thị ở cảnh này..."
                          className="w-full rounded-lg border border-amber-200 bg-amber-50/40 px-2.5 py-1.5 text-xs text-amber-950 focus:border-amber-500 focus:bg-white focus:outline-none"
                        />
                      </div>
                    </div>

                    {/* Editable Expression & Gaze, Micro-Actions, Product Focus */}
                    <div className="grid gap-2.5 sm:grid-cols-3">
                      <div>
                        <label className="mb-0.5 block text-[11px] font-semibold text-stone-600">
                          Biểu cảm &amp; Ánh mắt (Expression &amp; Gaze)
                        </label>
                        <input
                          type="text"
                          value={scene.expressionAndGaze || ""}
                          onChange={(e) =>
                            updateScene({ expressionAndGaze: e.target.value })
                          }
                          placeholder="VD: Nhìn nghiêng cửa sổ rồi liếc camera cười nhẹ..."
                          className="w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs text-zinc-800 focus:border-violet-500 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[11px] font-semibold text-stone-600">
                          Micro-actions (phân tách dấu phẩy)
                        </label>
                        <input
                          type="text"
                          value={(scene.microActions ?? []).join(", ")}
                          onChange={(e) =>
                            updateScene({
                              microActions: e.target.value
                                .split(",")
                                .map((s) => s.replace(/^\s+/, "")),
                            })
                          }
                          onBlur={(e) =>
                            updateScene({
                              microActions: e.target.value
                                .split(",")
                                .map((s) => s.trim())
                                .filter(Boolean),
                            })
                          }
                          placeholder="VD: vuốt tóc, chạm nhẹ ve áo, nâng ly cafe"
                          className="w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs text-zinc-800 focus:border-violet-500 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[11px] font-semibold text-stone-600">
                          Điểm sản phẩm nhấn mạnh (dấu phẩy)
                        </label>
                        <input
                          type="text"
                          value={(scene.productFocus ?? []).join(", ")}
                          onChange={(e) =>
                            updateScene({
                              productFocus: e.target.value
                                .split(",")
                                .map((s) => s.replace(/^\s+/, "")),
                            })
                          }
                          onBlur={(e) =>
                            updateScene({
                              productFocus: e.target.value
                                .split(",")
                                .map((s) => s.trim())
                                .filter(Boolean),
                            })
                          }
                          placeholder="VD: form eo gọn, chất vải rủ, cúc gỗ"
                          className="w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs text-zinc-800 focus:border-violet-500 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                        <label className="text-[11px] font-semibold text-violet-700">
                          Lời thoại riêng cảnh SC-0{scene.sceneNumber}
                          {scene.speakingMode === "veo_lip_sync"
                            ? " (Tự đồng bộ vào Dialogue của Veo 3 · Chuẩn 18–24 từ)"
                            : ""}
                        </label>
                        <span
                          className={cn(
                            "text-[10px] font-semibold",
                            scene.speakingMode === "veo_lip_sync" &&
                              countVietnameseWords(scene.voice) > 26
                              ? "text-rose-600"
                              : "text-stone-500"
                          )}
                        >
                          {countVietnameseWords(scene.voice)} từ
                        </span>
                      </div>
                      <input
                        type="text"
                        value={scene.voice || ""}
                        onChange={(e) => {
                          const nextVoice = e.target.value;
                          const next = [...editBrief.scenes];
                          const nextVeoPrompt = syncDialogueIntoVeoPrompt(
                            scene.veoVideoPrompt,
                            scene.voice || "",
                            nextVoice,
                            scene.speakingMode === "veo_lip_sync"
                          );
                          next[idx] = {
                            ...scene,
                            voice: nextVoice,
                            veoVideoPrompt: nextVeoPrompt,
                          };
                          const syncedScript =
                            editBrief.deliveryMode === "veo_talking_head"
                              ? next
                                  .filter(
                                    (s) =>
                                      s.speakingMode === "veo_lip_sync" &&
                                      s.voice?.trim()
                                  )
                                  .map((s) => s.voice!.trim())
                                  .join(" ")
                              : editBrief.voiceoverScript;
                          setEditBrief({
                            ...editBrief,
                            voiceoverScript: syncedScript,
                            scenes: next,
                          });
                        }}
                        placeholder={
                          scene.speakingMode === "veo_lip_sync"
                            ? "18–24 từ tiếng Việt có dấu chuẩn, không viết tắt..."
                            : "Lời thoại nền (hoặc để trống nếu là B-roll im môi / 0% thoại)..."
                        }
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
                          onChange={(e) =>
                            updateScene({
                              imagePrompt: e.target.value,
                              promptSource: "user_edited",
                            })
                          }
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
                          onChange={(e) =>
                            updateScene({
                              veoVideoPrompt: e.target.value,
                              veoPromptSource: "user_edited",
                            })
                          }
                          className="w-full rounded-lg border border-stone-200 bg-white p-2 font-mono text-[11px] leading-relaxed"
                        />
                      </div>
                    </div>
                  </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeBrief && motionMode === "tiktok_dance" && (
            <DanceMotionPlanPanel
              briefId={activeBrief.id}
              motionMode={motionMode}
              trendSelectionMode={trendSelectionMode}
              scenesSignature={`${activeBrief.id}:${motionMode}:${trendSelectionMode}:${(activeBrief.scenes ?? []).map((s) => `${s.sceneNumber}:${s.assignedWardrobeItemId ?? ""}:${s.trendPresetId ?? ""}:${(s.imagePrompt || "").length}`).join("|")}:${(activeAsset?.sceneAssets ?? []).map((a) => `${a.sceneNumber}:${a.qaReport?.motionReadiness?.checks?.handsFreeForDance?.status ?? ""}`).join("|")}`}
              defaultExpanded={true}
              onNotify={showToast}
            />
          )}
        </div>
      )}

      {/* ================= STAGE 03: IMAGE STUDIO (TRY-ON, MULTI-ANGLE, QA & APPROVAL) ================= */}
      {activeTab === "images" && (
        <div className="space-y-6">
          {activeBrief && motionMode === "tiktok_dance" && (
            <DanceMotionPlanPanel
              briefId={activeBrief.id}
              motionMode={motionMode}
              trendSelectionMode={trendSelectionMode}
              scenesSignature={`${activeBrief.id}:${motionMode}:${trendSelectionMode}:${(activeBrief.scenes ?? []).map((s) => `${s.sceneNumber}:${s.assignedWardrobeItemId ?? ""}:${s.trendPresetId ?? ""}:${(s.imagePrompt || "").length}`).join("|")}:${(activeAsset?.sceneAssets ?? []).map((a) => `${a.sceneNumber}:${a.qaReport?.motionReadiness?.checks?.handsFreeForDance?.status ?? ""}`).join("|")}`}
              defaultExpanded={false}
              onNotify={showToast}
            />
          )}
          {!activeBrief ? (
            <div className="studio-card border-dashed p-12 text-center text-sm text-stone-500">
              Hãy tạo Video Brief ở <strong>02 · Creative Studio</strong> trước khi vào Image Studio.
            </div>
          ) : isDecorCampaign(product) ? (
            <DecorStep3KeyframesPanel
              product={product}
              brief={activeBrief}
              asset={activeAsset ?? null}
              onUpdated={(updated) => {
                setData((prev) => {
                  if (!prev) return prev;
                  const nextProduct = (updated.product as Product | undefined) ?? prev.product;
                  const nextBriefs = updated.brief
                    ? prev.briefs.map((b) =>
                        b.id === updated.brief!.id ? (updated.brief as VideoBrief) : b
                      )
                    : prev.briefs;
                  const nextAssets = updated.asset
                    ? prev.videoAssets.map((a) =>
                        a.id === updated.asset!.id ? (updated.asset as VideoAsset) : a
                      )
                    : prev.videoAssets;
                  return {
                    ...prev,
                    product: nextProduct,
                    briefs: nextBriefs,
                    videoAssets: nextAssets,
                  };
                });
              }}
              onApproveImages={async () => {
                await handleMasterTryOn("approve_images", true);
                setActiveTab("video");
              }}
              approvingImages={tryOnLoading}
              onSyncExtension={(m) => handleSendToExtensionSidePanel(m)}
            />
          ) : isLookbookCampaign(product) && resolveLookbookConfig(product) ? (
            <LookbookStep3ImagesPanel
              product={product}
              koc={koc}
              activeBrief={activeBrief}
              activeAsset={activeAsset}
              lookbookConfig={resolveLookbookConfig(product)!}
              stylingItems={product.stylingItems ?? []}
              makeupPresetId={makeupPresetId || activeBrief.makeupPresetId || DEFAULT_MAKEUP_PRESET_ID}
              hairPresetId={hairPresetId || activeBrief.hairPresetId || "straight_wispy"}
              nailPresetId={
                resolveLookbookConfig(product)?.nailPresetId ||
                nailPresetId ||
                getKocDefaultNailPresetId(koc?.makeupPresets)
              }
              angleLoadingScene={angleLoadingScene}
              angleQaLoadingScenes={angleQaLoadingScenes}
              angleQaQueuedScenes={angleQaQueuedScenes}
              batchQaProgress={batchQaProgress}
              angleQaReports={angleQaReports}
              onUploadSceneImage={async (sceneNumber, file) => {
                await handleGenerateAngle(sceneNumber, file);
              }}
              onUploadBackgroundImage={async (file) => {
                try {
                  const uploadedUrl = await uploadFileToServer(file, "products");
                  const res = await fetch(`/api/products/${product.id}/brief`, {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      briefId: activeBrief.id,
                      backgroundImageUrl: uploadedUrl,
                    }),
                  });
                  const json = (await res.json().catch(() => ({}))) as {
                    brief?: VideoBrief;
                    error?: string;
                  };
                  if (!res.ok || !json.brief) {
                    throw new Error(json.error || "Lưu ảnh bối cảnh thất bại.");
                  }
                  const savedBrief = json.brief;
                  setData((prev) =>
                    prev
                      ? {
                          ...prev,
                          briefs: prev.briefs.map((b) =>
                            b.id === savedBrief.id ? savedBrief : b
                          ),
                        }
                      : prev
                  );
                  showToast("Đã cập nhật ảnh bối cảnh (Ref 3) cho chiến dịch Lookbook!");
                } catch (e) {
                  const errMsg =
                    e instanceof Error ? e.message : "Upload ảnh bối cảnh thất bại.";
                  setError(errMsg);
                  showToast(errMsg);
                }
              }}
              onGenerateLook={(sceneNumber, crop) => handleGenerateAngle(sceneNumber, undefined, crop)}
              onRunLookQa={async (sceneNumber, croppedDataUrl) => {
                await enqueueAngleQa([
                  { sceneNumber, croppedOutfitDataUrl: croppedDataUrl },
                ]);
              }}
              onRunBatchLookQa={(tasks) => {
                void enqueueAngleQa(tasks, true);
              }}
              onCancelBatchLookQa={cancelBatchQa}
              onUpdateStylingItems={async (nextItems) => {
                const res = await fetch(`/api/products/${product.id}/analyze`, {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ stylingItems: nextItems }),
                });
                const json = (await res.json().catch(() => ({}))) as {
                  product?: Product;
                  error?: string;
                };
                if (!res.ok || !json.product) {
                  throw new Error(json.error || "Lưu vùng cắt (cropBox) thất bại.");
                }
                setData((prev) => (prev ? { ...prev, product: json.product! } : prev));
                setEditStylingItems(json.product.stylingItems ?? []);
                showToast("Đã duyệt & lưu vùng cắt (cropBox)!");
              }}
              onUpdateScenePresets={async (sceneNumber, patch) => {
                const targetScene = activeBrief.scenes.find(
                  (sc) => sc.sceneNumber === sceneNumber
                );
                if (!targetScene) return;
                const res = await fetch(`/api/products/${product.id}/brief`, {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    briefId: activeBrief.id,
                    scenePatch: {
                      sceneNumber,
                      patch,
                      expectedSceneFingerprint: computeSceneFingerprint(targetScene),
                    },
                  }),
                });
                const rawText = await res.text();
                let json: {
                  brief?: VideoBrief;
                  error?: string;
                } = {};
                try {
                  json = JSON.parse(rawText);
                } catch {
                  json = {};
                }
                if (!res.ok || !json.brief) {
                  const errMsg = json.error || "Lưu Tóc/Makeup cho Look thất bại.";
                  setError(errMsg);
                  showToast(errMsg);
                  return;
                }
                const savedBrief = json.brief;
                setData((prev) =>
                  prev
                    ? {
                        ...prev,
                        briefs: prev.briefs.map((b) =>
                          b.id === savedBrief.id ? savedBrief : b
                        ),
                      }
                    : prev
                );
                setEditBrief((prev) =>
                  prev ? { ...prev, scenes: savedBrief.scenes } : prev
                );
                showToast(`Đã lưu Tóc & Makeup cho SC-0${sceneNumber}!`);
              }}
              onApproveImages={async (approved) => {
                await handleMasterTryOn("approve_images", approved);
              }}
              visionProgressText={visionProgressText}
              onCopyText={async (text, msg) => {
                await copyToClipboard(text);
                showToast(msg);
              }}
              onDownloadUrl={(url, filename) =>
                triggerDownload(
                  url,
                  filename.startsWith(`${product.id}_`)
                    ? filename
                    : `${product.id}_${filename}`
                )
              }
              onSendToExtensionImages={() => handleSendToExtensionSidePanel("images")}
              onShowToast={showToast}
            />
          ) : (
            <>
              {/* Sub-Tabs for Stage 03 */}
              <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-purple-200/70 bg-white/90 p-1.5 shadow-xs">
                <button
                  type="button"
                  onClick={() => setImagesSubTab("master")}
                  className={cn(
                    "flex-1 min-w-[200px] inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition",
                    imagesSubTab === "master"
                      ? "bg-violet-600 text-white shadow-sm"
                      : "text-slate-600 hover:bg-purple-50 hover:text-violet-900"
                  )}
                >
                  <span>3.1 · Ảnh Master Try-on &amp; AI QA</span>
                  {activeAsset?.masterTryOnImageUrl && (
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[10px] font-semibold",
                        imagesSubTab === "master"
                          ? "bg-white/20 text-white"
                          : "bg-emerald-100 text-emerald-700"
                      )}
                    >
                      {typeof activeAsset.qaReport?.overallScore === "number"
                        ? `QA ${activeAsset.qaReport.overallScore}%`
                        : "Đã có ảnh"}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setImagesSubTab("angles")}
                  className={cn(
                    "flex-1 min-w-[200px] inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition",
                    imagesSubTab === "angles"
                      ? "bg-violet-600 text-white shadow-sm"
                      : "text-slate-600 hover:bg-purple-50 hover:text-violet-900"
                  )}
                >
                  <span>3.2 · Ảnh Góc Quay từng cảnh &amp; Duyệt</span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[10px] font-semibold",
                      imagesSubTab === "angles"
                        ? "bg-white/20 text-white"
                        : "bg-purple-100 text-purple-800"
                    )}
                  >
                    {(activeAsset?.sceneAssets ?? []).filter((s) => Boolean(s.angleImageUrl)).length}/
                    {activeBrief.scenes.length} cảnh
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSendToExtensionSidePanel("images")}
                  title="Gửi bộ Prompt Ảnh & ảnh tham chiếu sang Chrome Side Panel (Chế độ Tạo Ảnh)"
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-indigo-300 bg-indigo-50 px-3.5 py-2.5 text-xs font-bold text-indigo-800 transition hover:bg-indigo-100"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Gửi Extension (Tạo Ảnh)</span>
                </button>
              </div>

              {imagesSubTab === "master" && (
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
                        const availableMakeups = filterCleanMakeupPresets(
                          koc?.makeupPresets
                        );
                        const activeMakeup =
                          availableMakeups.find(
                            (m) =>
                              m.id === (activeBrief.makeupPresetId || makeupPresetId)
                          ) ?? availableMakeups[0];
                        const activeHair =
                          KOC_HAIR_PRESETS.find(
                            (h) =>
                              h.id === (activeBrief.hairPresetId || hairPresetId)
                          ) ?? KOC_HAIR_PRESETS[0];
                        const effectiveNailId =
                          nailPresetId ||
                          getKocDefaultNailPresetId(
                            koc?.makeupPresets,
                            koc?.defaultNailPresetId
                          );
                        const activeNailDirective =
                          resolveNailPresetDirective(effectiveNailId);
                        const heightCm = koc?.heightCm || 167;
                        const weightKg = koc?.weightKg || 48;
                        const stylingList = (product.stylingItems ?? []).filter(
                          (s) => s.name?.trim() || s.englishVisualLock?.trim()
                        );
                        const stylingRefPhotos = stylingList.filter(
                          (s) => s.imageUrl
                        );
                        const scenarioLock = activeBrief.backgroundImageUrl
                          ? `STRICT UNIFIED BACKGROUND LOCK: Place the KOC inside the EXACT room/location from the attached locked background photo (${activeBrief.backgroundLabel || "Locked background"}) — preserve 100% identical walls, floor, props, depth, and directional daylight.`
                          : `STRICT UNIFIED ENVIRONMENT LOCK: ${getScenarioMeta(activeBrief.scenario).englishEnvironmentLock}`;
                        const qaIssues = activeAsset?.qaReport?.issues?.length
                          ? `\nCRITICAL FIXES FROM PREVIOUS QA:\n- ${activeAsset.qaReport.issues.join("\n- ")}`
                          : "";
                        const customFix = tryOnFeedbackNote.trim()
                          ? `\nUSER ADJUSTMENT NOTE: ${tryOnFeedbackNote.trim()}`
                          : "";

                        const refChecklist: string[] = [
                          `1. KOC Full-Body 4K reference (${koc?.name || "Xu"} — ${heightCm}cm / ${weightKg}kg)`,
                          activeMakeup?.imageUrl
                            ? `2. KOC Master Makeup Face reference ("${activeMakeup.name}") — attach THIS face photo instead of bare face`
                            : `2. KOC Face Front 4K reference (${koc?.name || "Xu"})`,
                          `3. Main Product photo: ${product.name}${product.selectedColor ? ` (EXACT Colorway: ${product.selectedColor})` : ""}`,
                        ];
                        let refIdx = 4;
                        if (stylingRefPhotos.length > 0) {
                          refChecklist.push(
                            `${refIdx++}. Single Outfit Styling Board Collage PNG (${stylingRefPhotos.length} paired items: ${stylingRefPhotos.map((s) => s.name).join(", ")}) — attach THIS 1 combined Outfit Board image instead of separate accessory photos`
                          );
                        }
                        if (activeBrief.backgroundImageUrl) {
                          refChecklist.push(
                            `${refIdx++}. Locked Background Photo: ${activeBrief.backgroundLabel || "Custom Background"}`
                          );
                        }
                        if (activeAsset?.masterPoseConfig?.poseRefImageUrl) {
                          refChecklist.push(
                            `${refIdx++}. POSE REFERENCE ONLY — Replicate ONLY body posture & camera angle; keep KOC Xu identity & outfit 100%.`
                          );
                        }

                        const rawMasterPrompt = [
                          `Ultra-high-resolution 4K candid vertical 9:16 fashion editorial photograph of the exact 21-year-old Vietnamese woman from the attached reference images (100% identical facial identity, eyes, nose, lips, and face shape).`,
                          ``,
                          `=== GOOGLE FLOW ATTACHED REFERENCE CHECKLIST ===`,
                          ...refChecklist,
                          ``,
                          `=== BODY PROPORTIONS & REAL SKIN LOCK (${heightCm}cm / ${weightKg}kg) ===`,
                          koc?.characterDna ||
                            `Tall slender Vietnamese female (${heightCm}cm / ${weightKg}kg), gracefully tapered natural slender thighs and lean legs (zero boxy/straight cylindrical legs), completely uniform fair-rosy skin tone and authentic skin micro-texture across face, neck, arms, hands, and legs.`,
                          ``,
                          `=== MAKEUP, HAIR & NAILS LOCK ===`,
                          `- Makeup (${activeMakeup?.name || "Natural"}): ${activeMakeup?.englishDirective || "Fresh natural luminous makeup with real skin texture"}`,
                          `- Hairstyle (${activeHair?.name || "Straight"}): ${activeHair?.englishDirective || "Long straight jet-black hair with wispy see-through bangs"}`,
                          `- Nails: ${activeNailDirective}`,
                          ``,
                          `=== MAIN PRODUCT LOCK (100% FIDELITY — ZERO ALTERATION) ===`,
                          `- Selected Colorway: ${product.selectedColor || "Exact colorway shown in reference photo"}`,
                          `- Exact Spec: ${product.analysis?.englishProductLockPrompt || product.name}`,
                          product.analysis?.exactDimensions
                            ? `- True Dimensions/Fit: ${product.analysis.exactDimensions} (${product.analysis.silhouetteAndFit})`
                            : null,
                          product.analysis?.patternAndDesignLock?.length
                            ? `- Mandatory Details to Preserve 100%: ${product.analysis.patternAndDesignLock.join("; ")}.`
                            : null,
                          ``,
                          stylingList.length > 0
                            ? `=== PAIRED STYLING OUTFIT & ACCESSORIES LOCK (100% EXACT ITEM-BY-ITEM MATCH — DO NOT INVENT OR SUBSTITUTE) ===\n${
                                stylingRefPhotos.length > 0
                                  ? `Reference the single attached "OUTFIT STYLING BOARD" collage PNG and reproduce EVERY paired item below with 100% identical color, material, silhouette, and hardware (ZERO color swaps, ZERO invented designs, ZERO missing items):\n`
                                  : `Reproduce EVERY paired item below with 100% identical color, material, silhouette, and structural details (ZERO substitution or invention):\n`
                              }${stylingList
                                .map(
                                  (s, sIdx) =>
                                    `${sIdx + 1}. [${s.slot.toUpperCase()}] ${s.name}: ${s.englishVisualLock || s.name}`
                                )
                                .join("\n")}`
                            : null,
                          ``,
                          `=== CHIC NATURAL POSE & EXPRESSION (ZERO STIFF AI LOOK) ===`,
                          `POSE & STANCE: Effortless candid fashion pose with genuine personality—relaxed contrapposto weight shift, one hand casually touching collar/pocket or holding her bag, natural subtle head tilt with warm confident eyes looking toward camera. STRICTLY AVOID stiff passport front standing or repetitive robotic smiles.`,
                          ``,
                          `=== SETTING, LIGHTING & 4K CAMERA QUALITY ===`,
                          scenarioLock,
                          `Aesthetic: ${activeBrief.aestheticStyle}. Shot on Sony A7R V, 50mm f/2.0 lens, crisp 4K sharp focus, true-to-life garment color science, authentic fabric creases and natural body shadows, real photographic grain, ZERO plastic/waxy AI sheen, ZERO text or watermark.${qaIssues}${customFix}`,
                        ]
                          .filter((line) => line !== null)
                          .join("\n");
                        const prompt = applyPoseAndAngleToPrompt(
                          rawMasterPrompt,
                          activeAsset?.masterPoseConfig,
                          { refNumber: refChecklist.length }
                        );
                        await copyToClipboard(prompt);
                        showToast(
                          `Đã copy Prompt Master Try-on 4K chuẩn chuyên gia + Checklist ${refChecklist.length} ảnh ref sang Google Flow!`
                        );
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-violet-400/35 bg-violet-500/15 px-3.5 py-2 text-xs font-semibold text-violet-200 hover:bg-violet-500/25"
                    >
                      <ClipboardCopy className="h-3.5 w-3.5" />
                      <span>Copy Prompt Try-on 4K (Flow)</span>
                    </button>

                    {(product.stylingItems ?? []).some((s) => s.imageUrl) && (
                      <button
                        type="button"
                        disabled={outfitBoardLoading}
                        onClick={() =>
                          handleGenerateAndDownloadOutfitBoard(
                            product.stylingItems ?? []
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-500/15 px-3.5 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
                      >
                        {outfitBoardLoading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <LayoutGrid className="h-3.5 w-3.5" />
                        )}
                        <span>
                          Tạo &amp; Tải Outfit Board (1 ảnh ghép cho Flow)
                        </span>
                      </button>
                    )}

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

                {/* Compact manual reference-image guide for Master Try-on */}
                {(() => {
                  const availableMakeups = koc?.makeupPresets?.length
                    ? koc.makeupPresets
                    : DEFAULT_MAKEUP_PRESETS;
                  const activeMakeup =
                    availableMakeups.find(
                      (m) =>
                        m.id === (activeBrief.makeupPresetId || makeupPresetId)
                    ) ?? availableMakeups[0];
                  const stylingRefPhotos = (product.stylingItems ?? []).filter(
                    (s) => s.imageUrl && (s.name?.trim() || s.englishVisualLock?.trim())
                  );
                  const masterRefs: string[] = [
                    "Ảnh KOC toàn thân",
                    activeMakeup?.imageUrl
                      ? `Ảnh Face Makeup "${activeMakeup.name}"`
                      : "Ảnh Face KOC (chính diện)",
                    `Ảnh sản phẩm gốc${product.selectedColor ? ` (${product.selectedColor})` : ""}`,
                    ...(stylingRefPhotos.length > 0
                      ? [
                          `1 ảnh Outfit Board Collage (${stylingRefPhotos.length} món: ${stylingRefPhotos.map((s) => s.name).join(", ")})`,
                        ]
                      : []),
                    ...(activeBrief.backgroundImageUrl
                      ? [`Ảnh nền "${activeBrief.backgroundLabel || "phòng cố định"}"`]
                      : []),
                    ...(activeAsset?.masterPoseConfig?.poseRefImageUrl
                      ? ["Ảnh Pose Ref (tư thế & góc máy)"]
                      : []),
                  ];
                  return (
                    <div className="space-y-2.5">
                      <PoseControlBar
                        label="Dáng Pose & Góc máy cho Master Try-on (0 token)"
                        value={{
                          poseRefImageUrl:
                            activeAsset?.masterPoseConfig?.poseRefImageUrl ??
                            null,
                          poseRefId:
                            activeAsset?.masterPoseConfig?.poseRefId ?? null,
                          poseRefAssetType:
                            activeAsset?.masterPoseConfig?.poseRefAssetType ??
                            null,
                          cameraAngle:
                            activeAsset?.masterPoseConfig?.cameraAngle ?? null,
                          photoPosePresetId:
                            activeAsset?.masterPoseConfig?.photoPosePresetId ??
                            null,
                        }}
                        outfitText={`${product.name} ${product.analysis?.englishProductLockPrompt || ""} ${(product.stylingItems ?? []).map((s) => s.name).join(" ")}`.trim()}
                        onChange={(nextPose) => {
                          void handleSaveMasterPoseConfig(nextPose);
                        }}
                      />
                      <p className="rounded-xl border border-violet-400/20 bg-violet-500/[0.07] px-3.5 py-2 text-[11px] leading-relaxed text-purple-100/80">
                        <span className="font-semibold text-violet-200">
                          Hướng dẫn tạo thủ công (Gemini / Flow):
                        </span>{" "}
                        Copy prompt trên và đính kèm ảnh tham chiếu:{" "}
                        <span className="font-medium text-white">
                          {masterRefs.join(" / ")}
                        </span>
                        {!activeBrief.backgroundImageUrl && (
                          <span className="text-purple-200/65">
                            {" "}
                            (không cần ảnh nền — AI tự dựng theo concept &ldquo;{getScenarioMeta(activeBrief.scenario).label}&rdquo;)
                          </span>
                        )}
                        .
                      </p>

                      {outfitBoardPreviewUrl && (
                        <div className="studio-dark-subcard flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5">
                          <div className="flex items-center gap-3">
                            <img
                              src={outfitBoardPreviewUrl}
                              alt="Outfit Board Preview"
                              className="h-16 w-16 rounded-lg border border-white/15 bg-white object-contain p-0.5"
                            />
                            <div className="text-xs">
                              <div className="font-semibold text-amber-200">
                                Outfit Board Collage đã sẵn sàng ({stylingRefPhotos.length} món)
                              </div>
                              <div className="text-[11px] text-purple-200/70">
                                Đính kèm đúng 1 ảnh ghép này sang Google Flow thay cho ảnh lẻ từng phụ kiện.
                              </div>
                            </div>
                          </div>
                          <a
                            href={outfitBoardPreviewUrl}
                            download={`outfit-board-campaign-${product.id}.png`}
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-400/35 bg-amber-500/15 px-3 py-1.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/25"
                          >
                            <Download className="h-3 w-3" />
                            <span>Tải lại PNG</span>
                          </a>
                        </div>
                      )}
                    </div>
                  );
                })()}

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
                              `${product.id}_master-tryon.png`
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
                        <div className="flex items-center gap-2.5">
                          <label
                            className="inline-flex cursor-pointer items-center gap-1 text-[10px] font-medium text-purple-200/80"
                            title="Tự động chạy AI Vision QA ngay khi upload ảnh Master Try-on"
                          >
                            <input
                              type="checkbox"
                              checked={autoQaMasterOnUpload}
                              onChange={(e) =>
                                setAutoQaMasterOnUpload(e.target.checked)
                              }
                              className="h-3 w-3 rounded accent-violet-500"
                            />
                            <span>Tự QA khi tải lên</span>
                          </label>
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
                      </div>

                      {activeAsset?.qaReport ? (() => {
                        const qa = activeAsset.qaReport;
                        const details = qa.criteriaDetails;
                        const showStylingRing =
                          qa.stylingAndAccessoriesMatch !== undefined ||
                          (product.stylingItems?.length ?? 0) > 0;
                        const criteriaRows = [
                          {
                            key: "kocIdentity" as const,
                            score: qa.kocIdentityMatch,
                            label: "Core KOC Identity",
                            sub: "Khuôn mặt, tóc, vóc dáng",
                            color: "#a855f7",
                            detail: details?.kocIdentity,
                          },
                          {
                            key: "patternAndPrint" as const,
                            score: qa.patternAndPrintMatch,
                            label: "Pattern & Print Lock",
                            sub: "Họa tiết, đường may, logo",
                            color: "#ec4899",
                            detail: details?.patternAndPrint,
                          },
                          {
                            key: "silhouetteAndCut" as const,
                            score: qa.silhouetteAndCutMatch,
                            label: "Silhouette & Fit",
                            sub: "Phom dáng, cổ & chiều dài",
                            color: "#f59e0b",
                            detail: details?.silhouetteAndCut,
                          },
                          {
                            key: "colorAccuracy" as const,
                            score: qa.colorAccuracy,
                            label: "Color Accuracy",
                            sub: "Độ chuẩn màu sắc thật",
                            color: "#10b981",
                            detail: details?.colorAccuracy,
                          },
                          ...(showStylingRing
                            ? [
                                {
                                  key: "stylingAndAccessories" as const,
                                  score: qa.stylingAndAccessoriesMatch ?? 100,
                                  label: "Đồ phối & Phụ kiện",
                                  sub: "Áo trong, quần/váy, giày, túi, kính",
                                  color: "#38bdf8",
                                  detail: details?.stylingAndAccessories,
                                },
                              ]
                            : []),
                        ];

                        const collectedFixPrompts = criteriaRows
                          .filter((r) => r.score < 100)
                          .map((r) => r.detail?.fixPrompt?.trim() || "")
                          .filter(Boolean);
                        const allFixesToAppend =
                          collectedFixPrompts.length > 0
                            ? collectedFixPrompts
                            : qa.issues;

                        return (
                          <div className="space-y-2">
                            {criteriaRows.map((row) => (
                              <div key={row.key} className="space-y-1">
                                <ScoreRing
                                  score={row.score}
                                  label={row.label}
                                  sub={row.sub}
                                  color={row.color}
                                />
                                {row.score < 100 &&
                                  (row.detail?.reason || row.detail?.fixPrompt) && (
                                    <div className="flex items-start justify-between gap-2 rounded-lg border border-amber-400/25 bg-amber-500/10 px-2.5 py-1.5 text-[10px] leading-snug text-amber-200">
                                      <span className="flex-1">
                                        {row.detail.reason || row.detail.fixPrompt}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          appendTryOnFeedback(
                                            row.detail?.fixPrompt ||
                                              row.detail?.reason ||
                                              ""
                                          );
                                          showToast(
                                            `Đã ghép fix "${row.label}" vào Ghi chú tạo lại!`
                                          );
                                        }}
                                        className="shrink-0 rounded bg-amber-400/20 px-1.5 py-0.5 font-bold text-amber-100 hover:bg-amber-400/35"
                                      >
                                        + Ghép fix
                                      </button>
                                    </div>
                                  )}
                              </div>
                            ))}

                            <div
                              className={cn(
                                "rounded-xl border p-3 text-xs",
                                qa.passed
                                  ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-200"
                                  : "border-amber-400/30 bg-amber-500/10 text-amber-200"
                              )}
                            >
                              <div className="font-bold">
                                Tổng điểm: {qa.overallScore}/100 ·{" "}
                                {qa.passed
                                  ? "Đạt chuẩn duyệt"
                                  : "Cần kiểm tra lại"}
                              </div>
                              <p className="mt-1 text-[11px] opacity-90">
                                {qa.verdict}
                              </p>
                              {qa.issues.length > 0 && (
                                <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[10px] text-amber-200/90">
                                  {qa.issues.map((iss, i) => (
                                    <li key={i}>{iss}</li>
                                  ))}
                                </ul>
                              )}
                              {qa.motionReadiness && (
                                <div className="mt-2">
                                  <ImageMotionReadinessBadge
                                    motionReadiness={qa.motionReadiness}
                                    variant="dark"
                                    onCopySuggestion={() =>
                                      showToast("Đã copy gợi ý chỉnh motion từ QA ảnh!")
                                    }
                                  />
                                </div>
                              )}
                              {allFixesToAppend.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    appendTryOnFeedback(
                                      allFixesToAppend.join("; ")
                                    );
                                    showToast(
                                      `Đã ghép ${allFixesToAppend.length} lỗi QA vào Ghi chú tạo lại!`
                                    );
                                  }}
                                  className="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-amber-300/40 bg-amber-500/20 px-2.5 py-1.5 text-[11px] font-semibold text-amber-100 hover:bg-amber-500/30"
                                >
                                  <Plus className="h-3 w-3" />
                                  <span>
                                    Ghép tất cả lỗi vào Ghi chú tạo lại
                                  </span>
                                </button>
                              )}
                              {qa.fullFixedPrompt && (
                                <div className="mt-2.5 space-y-1.5 rounded-lg border border-fuchsia-400/35 bg-fuchsia-950/40 p-2.5">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[10px] font-bold tracking-wide text-fuchsia-200 uppercase">
                                      Full Fixed Prompt (Dùng lại ảnh KOC + SP gốc)
                                    </span>
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        await copyToClipboard(qa.fullFixedPrompt!);
                                        showToast(
                                          "Đã copy Full Fixed Prompt — dán vào Flow kèm ảnh KOC + SP gốc!"
                                        );
                                      }}
                                      className="inline-flex items-center gap-1 rounded bg-fuchsia-500 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-fuchsia-400"
                                    >
                                      <ClipboardCopy className="h-3 w-3" />
                                      <span>Copy Prompt mới</span>
                                    </button>
                                  </div>
                                  <p className="line-clamp-3 text-[10px] leading-relaxed text-fuchsia-100/85">
                                    {qa.fullFixedPrompt}
                                  </p>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })() : (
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

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
                  <span className="text-xs text-purple-200/75">
                    {activeAsset?.masterTryOnImageUrl
                      ? "Đã có ảnh Master Try-on — bạn có thể chuyển sang Tab 3.2 để tạo/upload ảnh góc quay từng cảnh."
                      : "Hãy tạo hoặc upload ảnh Master Try-on trước khi sang Tab 3.2."}
                  </span>
                  <button
                    type="button"
                    onClick={() => setImagesSubTab("angles")}
                    className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-500 to-fuchsia-500 px-4 py-2 text-xs font-semibold text-white shadow-md hover:brightness-110"
                  >
                    <span>Tiếp tục → 3.2 Ảnh góc quay từng cảnh</span>
                  </button>
                </div>
              </div>
              </>
              )}

              {imagesSubTab === "angles" && (
              /* Multi-angle Scene Keyframes */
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

                        {/* 0-Token Pose Ref + 5 Camera Angles + Shuffle for this scene */}
                        <PoseControlBar
                          compact
                          value={{
                            poseRefImageUrl: scene.poseRefImageUrl ?? null,
                            poseRefId: scene.poseRefId ?? null,
                            poseRefAssetType: scene.poseRefAssetType ?? null,
                            cameraAngle: scene.cameraAngle ?? null,
                            photoPosePresetId: scene.photoPosePresetId ?? null,
                          }}
                          outfitText={`${product.name} ${product.analysis?.englishProductLockPrompt || ""} ${(product.stylingItems ?? []).map((s) => s.name).join(" ")}`.trim()}
                          isLipSync={scene.speakingMode === "veo_lip_sync"}
                          isDance={scene.motionMode === "tiktok_dance"}
                          onChange={(nextPose) => {
                            void handleUpdateScenePose(
                              scene.sceneNumber,
                              nextPose
                            );
                          }}
                        />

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
                              const stylingLockLines = (
                                product.stylingItems ?? []
                              )
                                .filter(
                                  (s) =>
                                    s.name?.trim() ||
                                    s.englishVisualLock?.trim()
                                )
                                .map(
                                  (s) =>
                                    `- ${s.name}: ${s.englishVisualLock || s.name}`
                                );
                              const anglePrompt = applyPoseAndAngleToPrompt(
                                [
                                  `Using the attached Master Try-on photo AND the attached original KOC Face Lock portrait (for 100% facial identity fidelity across difficult angles)${scene.poseRefImageUrl ? " AND the attached Pose Reference image (for posture & camera angle ONLY)" : ""} as exact references, generate a NEW 9:16 vertical camera angle & pose keyframe for Scene ${scene.sceneNumber} (${scene.title}):`,
                                  ``,
                                  `=== MANDATORY POSE & FRAMING CHANGE (CRITICAL) ===`,
                                  `- DO NOT repeat the exact standing pose, framing, or camera distance of the Master Try-on photo. Clearly change KOC's pose, body angle, camera framing, and facial expression to match this scene:`,
                                  `- Shot Type / Framing: ${scene.shotType}`,
                                  `- Camera Movement Context: ${scene.cameraMovement}`,
                                  `- Action & Pose: ${scene.actionDescription}`,
                                  scene.expressionAndGaze
                                    ? `- Expression & Eye Gaze: ${scene.expressionAndGaze}`
                                    : null,
                                  scene.microActions?.length
                                    ? `- Micro-actions: ${scene.microActions.join("; ")}`
                                    : null,
                                  ``,
                                  `=== SCENE DIRECTION ===`,
                                  scene.imagePrompt,
                                  ``,
                                  `=== BACKGROUND LOCK (CRITICAL) ===`,
                                  activeBrief.backgroundImageUrl
                                    ? `- Preserve 100% IDENTICAL walls, flooring, furniture, architectural layout, decor, and directional daylight from the attached Master Try-on AND the Locked Background photo ("${activeBrief.backgroundLabel || "Locked background"}"). ZERO room redesign or lighting shift.`
                                    : `- Preserve 100% IDENTICAL walls, flooring, furniture/props, background architecture, and directional daylight from the attached Master Try-on photo (${getScenarioMeta(activeBrief.scenario).englishEnvironmentLock}). ZERO background drift or lighting shift.`,
                                  ``,
                                  `=== STRICT IDENTITY & MAIN PRODUCT LOCK ===`,
                                  `- Keep 100% identical KOC face, hair, slender body proportions (${koc?.heightCm || 167}cm / ${koc?.weightKg || 48}kg), and exact main product details (${product.analysis?.englishProductLockPrompt || product.name}${product.selectedColor ? `, colorway: ${product.selectedColor}` : ""}).`,
                                  stylingLockLines.length > 0
                                    ? `\n=== PAIRED STYLING LOCK (100% MATCH — ZERO COLOR SWAP) ===\n${stylingLockLines.join("\n")}`
                                    : null,
                                  ``,
                                  `Photorealistic 9:16 vertical 4K fashion photograph, natural fabric creases, real skin texture, ZERO text or watermark.`,
                                ]
                                  .filter((line) => line !== null)
                                  .join("\n"),
                                scene,
                                {
                                  isUpperBody: /close[- ]?up|medium|cận|nửa/i.test(
                                    scene.shotType || ""
                                  ),
                                }
                              );
                              await copyToClipboard(anglePrompt);
                              showToast(
                                `Đã copy Prompt góc quay Cảnh ${scene.sceneNumber} (đổi tư thế + khóa nền 100%) sang Google Flow!`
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
                            <>
                              <button
                                type="button"
                                disabled={
                                  angleQaLoadingScenes.includes(
                                    scene.sceneNumber
                                  ) ||
                                  angleQaQueuedScenes.includes(
                                    scene.sceneNumber
                                  )
                                }
                                onClick={() =>
                                  void enqueueAngleQa([
                                    { sceneNumber: scene.sceneNumber },
                                  ])
                                }
                                title="Chấm QA ảnh góc này + sinh Full Fixed Prompt mới (dùng ảnh KOC + SP gốc) nếu có lỗi"
                                className="inline-flex items-center gap-1 rounded-lg border border-violet-300 bg-violet-50 px-2.5 py-2 text-[11px] font-semibold text-violet-800 hover:bg-violet-100 disabled:opacity-60"
                              >
                                {angleQaLoadingScenes.includes(
                                  scene.sceneNumber
                                ) ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <ShieldCheck className="h-3.5 w-3.5" />
                                )}
                                <span>
                                  {angleQaQueuedScenes.includes(
                                    scene.sceneNumber
                                  )
                                    ? "Chờ..."
                                    : "QA"}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  triggerDownload(
                                    previewImg,
                                    `${product.id}_scene-${scene.sceneNumber}-frame.png`
                                  )
                                }
                                title="Tải ảnh góc quay này"
                                className="rounded-lg border border-stone-300 bg-white px-2.5 py-2 text-xs text-zinc-700 hover:bg-stone-100"
                              >
                                <Download className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                        </div>

                        {(() => {
                          const rawAqa = angleQaReports[scene.sceneNumber] ?? sa.qaReport;
                          if (
                            !rawAqa ||
                            rawAqa.stale ||
                            (rawAqa.evaluatedImageUrl &&
                              sa.angleImageUrl &&
                              rawAqa.evaluatedImageUrl !== sa.angleImageUrl)
                          ) {
                            return null;
                          }
                          const aqa = rawAqa;
                          return (
                            <div
                              className={cn(
                                "space-y-1.5 rounded-lg border p-2.5 text-[11px]",
                                aqa.overallScore >= 80
                                  ? "border-emerald-200 bg-emerald-50 text-emerald-950"
                                  : "border-amber-200 bg-amber-50 text-amber-950"
                              )}
                            >
                              <div className="flex items-center justify-between gap-2 font-bold">
                                <span>QA Ảnh góc: {aqa.overallScore}/100</span>
                                {aqa.fullFixedPrompt && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await copyToClipboard(aqa.fullFixedPrompt!);
                                      showToast(
                                        `Đã copy Full Fixed Prompt cho SC-0${scene.sceneNumber}!`
                                      );
                                    }}
                                    className="inline-flex items-center gap-1 rounded bg-violet-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-violet-700"
                                  >
                                    <ClipboardCopy className="h-3 w-3" />
                                    <span>Copy Prompt vá lỗi</span>
                                  </button>
                                )}
                              </div>
                              <p className="text-[10px] opacity-90">{aqa.verdict}</p>
                              {aqa.motionReadiness && (
                                <ImageMotionReadinessBadge
                                  motionReadiness={aqa.motionReadiness}
                                  variant="light"
                                  onCopySuggestion={() =>
                                    showToast("Đã copy gợi ý chỉnh motion từ QA ảnh!")
                                  }
                                />
                              )}
                            </div>
                          );
                        })()}

                        <p className="rounded-lg border border-violet-100 bg-violet-50/50 px-2.5 py-1.5 text-[11px] leading-snug text-stone-600">
                          <span className="font-semibold text-violet-800">
                            Flow Keyframe:
                          </span>{" "}
                          Đính kèm:{" "}
                          <span className="font-semibold text-zinc-800">
                            Master Try-on
                            {activeBrief.backgroundImageUrl
                              ? ` + Ảnh nền khóa "${activeBrief.backgroundLabel || "phòng cố định"}"`
                              : ""}
                          </span>
                          .
                        </p>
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
                      disabled={
                        tryOnLoading ||
                        Boolean(visionProgressText) ||
                        !activeAsset?.masterTryOnImageUrl
                      }
                      onClick={async () => {
                        await handleMasterTryOn("approve_images", true);
                      }}
                      className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
                    >
                      {visionProgressText ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4" />
                      )}
                      <span>
                        {visionProgressText
                          ? visionProgressText
                          : activeAsset?.imagesApproved
                            ? "Đã duyệt ảnh → Vision viết Prompt Video"
                            : "Duyệt Bộ Ảnh → Vision viết Prompt Video"}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
              )}
            </>
          )}
        </div>
      )}

      {/* ================= STAGE 04: VIDEO STUDIO (VEO 3 + VOICEOVER + FFMPEG 1080P) ================= */}
      {activeTab === "video" && isDecorCampaign(product) && activeBrief && (
        <DecorStep4VideoPanel
          product={product}
          brief={activeBrief}
          asset={activeAsset ?? null}
          onBriefUpdated={(nextBrief) => {
            setData((prev) =>
              prev
                ? {
                    ...prev,
                    briefs: prev.briefs.map((b) =>
                      b.id === nextBrief.id ? (nextBrief as VideoBrief) : b
                    ),
                  }
                : prev
            );
          }}
          onAssetUpdated={(nextAsset) => {
            setData((prev) =>
              prev
                ? {
                    ...prev,
                    videoAssets: prev.videoAssets.map((a) =>
                      a.id === nextAsset.id ? (nextAsset as VideoAsset) : a
                    ),
                  }
                : prev
            );
          }}
          onSyncExtension={(m) => handleSendToExtensionSidePanel(m)}
          onNextStep={() => setActiveTab("social")}
        />
      )}

      {activeTab === "video" && !isDecorCampaign(product) && (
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

              {/* Sub-Tabs for Stage 04 */}
              {motionMode === "tiktok_dance" && (
                <DanceMotionPlanPanel
                  briefId={activeBrief.id}
                  motionMode={motionMode}
                  trendSelectionMode={trendSelectionMode}
                  scenesSignature={`${activeBrief.id}:${motionMode}:${trendSelectionMode}:${(activeBrief.scenes ?? []).map((s) => `${s.sceneNumber}:${s.assignedWardrobeItemId ?? ""}:${s.trendPresetId ?? ""}:${(s.veoVideoPrompt || "").length}`).join("|")}:${(activeAsset?.sceneAssets ?? []).map((a) => `${a.sceneNumber}:${a.qaReport?.motionReadiness?.checks?.handsFreeForDance?.status ?? ""}`).join("|")}`}
                  defaultExpanded={false}
                  onVisionPolishClip={(sceneNum, clipIdx) => {
                    void handleRunVisionVideoPromptForScene(
                      sceneNum,
                      true,
                      undefined,
                      clipIdx
                    );
                  }}
                  onNotify={showToast}
                />
              )}
              <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-purple-200/70 bg-white/90 p-1.5 shadow-xs">
                <button
                  type="button"
                  onClick={() => setVideoSubTab("veo")}
                  className={cn(
                    "flex-1 min-w-[200px] inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition",
                    videoSubTab === "veo"
                      ? "bg-violet-600 text-white shadow-sm"
                      : "text-slate-600 hover:bg-purple-50 hover:text-violet-900"
                  )}
                >
                  <span>4.1 · Tạo / Upload Video từng cảnh (Veo 3)</span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[10px] font-semibold",
                      videoSubTab === "veo"
                        ? "bg-white/20 text-white"
                        : "bg-purple-100 text-purple-800"
                    )}
                  >
                    {readyStitchScenes.length}/{activeBrief.scenes.length} clip
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setVideoSubTab("stitcher")}
                  className={cn(
                    "flex-1 min-w-[200px] inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition",
                    videoSubTab === "stitcher"
                      ? "bg-violet-600 text-white shadow-sm"
                      : "text-slate-600 hover:bg-purple-50 hover:text-violet-900"
                  )}
                >
                  <span>4.2 · Hậu kỳ Auto-Edit (06A + 06B &amp; Xuất MP4)</span>
                  {activeAsset?.finalMp4Url && (
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[10px] font-semibold",
                        videoSubTab === "stitcher"
                          ? "bg-white/20 text-white"
                          : "bg-emerald-100 text-emerald-700"
                      )}
                    >
                      Đã xuất MP4
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setVideoSubTab("text_overlay")}
                  className={cn(
                    "flex-1 min-w-[200px] inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition",
                    videoSubTab === "text_overlay"
                      ? "bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white shadow-sm"
                      : "text-slate-600 hover:bg-purple-50 hover:text-violet-900"
                  )}
                >
                  <span>4.3 · AI Chèn Chữ &amp; Logo (Video cắt sẵn)</span>
                </button>
              </div>

              {videoSubTab === "veo" && (
              /* Per-Scene Veo 3 Studio */
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-zinc-900">
                      1. Tạo Video Chuyển động từng phân cảnh (Veo 3 API / Google Pro)
                    </h2>
                    <p className="text-xs text-stone-500">
                      Chạy song song 2 chế độ: gọi <strong>Veo 3 API tự động</strong> (đã bật Async Polling) hoặc <strong>Copy Prompt Pro + Upload MP4</strong>.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={
                        motionQaLoadingScenes.length > 0 ||
                        !activeAsset?.sceneAssets.some((s) => Boolean(s.videoUrl))
                      }
                      onClick={() => {
                        const candidates = (activeAsset?.sceneAssets ?? [])
                          .filter((s) => Boolean(s.videoUrl))
                          .map((s) => s.sceneNumber)
                          .slice(0, 3);
                        if (candidates.length > 0) {
                          void handleRunMotionQa(candidates, false);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-300 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 disabled:opacity-40"
                      title="Chạy Agent 04e AI Vision kiểm tra chuyển động tối đa 3 clip nguồn mỗi lượt"
                    >
                      {motionQaLoadingScenes.length > 0 ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      <span>Kiểm tra chuyển động (tối đa 3 clip)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSendToExtensionSidePanel("video")}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-violet-300 bg-violet-50 px-3.5 py-2 text-xs font-semibold text-violet-800 hover:bg-violet-100"
                      title="Đồng bộ danh sách Prompt Video Veo 3 & ảnh Keyframe SC-01..08 sang Chrome Side Panel (Chế độ Tạo Video)"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>Gửi Extension (Tạo Video)</span>
                    </button>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-zinc-800">
                      {bulkMatching ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Upload className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {bulkMatching
                          ? "AI đang nhận diện cảnh..."
                          : "Kéo/Chọn hàng loạt MP4 (AI tự xếp cảnh)"}
                      </span>
                      <input
                        type="file"
                        accept="video/mp4,video/*"
                        multiple
                        className="hidden"
                        onChange={(e) => {
                          if (e.target.files?.length) {
                            handleBulkSelectMp4Files(e.target.files);
                            e.target.value = "";
                          }
                        }}
                      />
                    </label>
                  </div>
                </div>

                {/* #18: Isolated Google Flow "Ingredients to Video" banner ONLY for ref-40 (doorway_walk_editorial) */}
                {isLookbookCampaign(product) &&
                  resolveLookbookConfig(product)?.templateId ===
                    "doorway_walk_editorial" && (
                    <div className="space-y-2.5 rounded-2xl border-2 border-fuchsia-300 bg-fuchsia-50/80 p-4 text-xs text-fuchsia-950">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 font-bold">
                          <Sparkles className="h-4 w-4 text-fuchsia-600" />
                          <span>
                            Google Flow: chọn chế độ{" "}
                            <span className="rounded bg-fuchsia-600 px-1.5 py-0.5 text-white">
                              Ingredients to Video
                            </span>{" "}
                            (riêng Template ref-40 · 6s)
                          </span>
                        </div>
                        <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-fuchsia-800">
                          Không dùng Frames to Video
                        </span>
                      </div>
                      <p className="text-[11px] leading-relaxed text-fuchsia-900">
                        Để KOC bước mượt từ cửa bên trái vào giữa phòng (0–1.5s), dừng chính diện khoe phom (1.5–3.5s) rồi quay lưng bước vào cửa trái (3.5–5.5s), hãy chọn <strong>Ingredients to Video</strong> và đính kèm{" "}
                        <strong>2 ảnh bắt buộc</strong> (<em>1. Ảnh Look chính diện</em> trên từng thẻ bên dưới + <em>2. Ảnh Face KOC gốc</em>) và <strong>1 ảnh tùy chọn</strong> (<em>3. Ảnh nền phòng trống</em> — khuyên chọn góc phòng có <strong>cửa mở thoáng ở mép trái</strong>).
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        {(() => {
                          const rawMakeups = filterCleanMakeupPresets(
                            koc?.makeupPresets
                          );
                          const availableMakeups = rawMakeups.some(
                            (m) => m.id === "bare_face"
                          )
                            ? rawMakeups
                            : [DEFAULT_MAKEUP_PRESETS[0], ...rawMakeups];
                          const activeMakeupObj =
                            availableMakeups.find(
                              (m) =>
                                m.id ===
                                (makeupPresetId ||
                                  activeBrief.makeupPresetId ||
                                  DEFAULT_MAKEUP_PRESET_ID)
                            ) ?? null;
                          const faceRef = resolveKocFaceRef({
                            kocFaceUrl: koc?.faceImageUrl,
                            makeupPreset: activeMakeupObj,
                          });
                          if (!faceRef.url) return null;
                          return (
                            <button
                              type="button"
                              onClick={() =>
                                triggerDownload(
                                  faceRef.url,
                                  faceRef.isMakeupRef
                                    ? `${product.id}_02-koc-face-${activeMakeupObj?.id || "makeup"}.jpg`
                                    : `${product.id}_02-koc-face-lock.jpg`
                                )
                              }
                              className="inline-flex items-center gap-1.5 rounded-lg border border-fuchsia-400 bg-white px-3 py-1.5 text-[11px] font-bold text-fuchsia-900 hover:bg-fuchsia-100"
                            >
                              <Download className="h-3.5 w-3.5" />
                              <span>
                                {faceRef.isMakeupRef
                                  ? `2. Tải Ảnh Face KOC (${faceRef.label})`
                                  : "2. Tải Ảnh Face KOC gốc (Bắt buộc)"}
                              </span>
                            </button>
                          );
                        })()}
                        {activeBrief.backgroundImageUrl && (() => {
                          const isOutdoorBg =
                            resolveLookbookConfig(product)?.backgroundType === "outdoor_custom";
                          return (
                            <button
                              type="button"
                              onClick={() =>
                                triggerDownload(
                                  activeBrief.backgroundImageUrl!,
                                  isOutdoorBg
                                    ? `${product.id}_03-outdoor-background.jpg`
                                    : `${product.id}_03-empty-room-doorway-left.jpg`
                                )
                              }
                              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-zinc-800 hover:bg-stone-50"
                            >
                              <Download className="h-3.5 w-3.5" />
                              <span>
                                {isOutdoorBg
                                  ? "3. Tải Ảnh bối cảnh ngoài trời (Tùy chọn)"
                                  : "3. Tải Ảnh nền phòng trống (Tùy chọn)"}
                              </span>
                            </button>
                          );
                        })()}
                      </div>
                    </div>
                  )}

                {/* Ý 5b: Bảng xem trước ghép cặp Bulk MP4 trước khi upload R2 */}
                {bulkPreviewItems.length > 0 && (
                  <div className="space-y-3 rounded-2xl border border-violet-200 bg-violet-50/60 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-violet-950">
                          Xem trước ghép cặp AI ({bulkPreviewItems.length} clip) — kiểm tra nhanh trước khi upload lên R2
                        </div>
                        <p className="text-[11px] text-violet-800/80">
                          Bạn có thể đổi lại cảnh ở dropdown nếu cần hoặc xóa bớt clip lỗi rồi mới bấm Xác nhận upload.
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={bulkUploading}
                          onClick={() => setBulkPreviewItems([])}
                          className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-stone-50"
                        >
                          Hủy
                        </button>
                        <button
                          type="button"
                          disabled={bulkUploading}
                          onClick={handleConfirmBulkUpload}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                        >
                          {bulkUploading ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          )}
                          <span>
                            {bulkUploading
                              ? "Đang upload lên R2..."
                              : `Xác nhận upload tất cả (${bulkPreviewItems.length})`}
                          </span>
                        </button>
                      </div>
                    </div>

                    <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                      {bulkPreviewItems.map((item, idx) => (
                        <div
                          key={`${item.file.name}-${item.fileIndex}`}
                          className="flex items-start gap-2.5 rounded-xl border border-white bg-white p-2.5 shadow-xs"
                        >
                          <img
                            src={item.frameDataUrl}
                            alt={item.file.name}
                            className="h-20 w-12 shrink-0 rounded-lg border border-stone-200 object-cover"
                          />
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="truncate text-[11px] font-semibold text-zinc-900">
                                {item.file.name}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setBulkPreviewItems((prev) =>
                                    prev.filter((_, i) => i !== idx)
                                  )
                                }
                                className="text-stone-400 hover:text-rose-600"
                                title="Bỏ file này"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                            <select
                              value={item.matchedSceneNumber}
                              onChange={(e) => {
                                const nextScene = Number(e.target.value);
                                setBulkPreviewItems((prev) =>
                                  prev.map((row, i) =>
                                    i === idx
                                      ? { ...row, matchedSceneNumber: nextScene }
                                      : row
                                  )
                                );
                              }}
                              className="w-full rounded-md border border-violet-200 bg-violet-50 px-2 py-1 text-[11px] font-semibold text-violet-900"
                            >
                              {activeBrief.scenes.map((sc) => (
                                <option key={sc.sceneNumber} value={sc.sceneNumber}>
                                  SC-0{sc.sceneNumber}: {sc.title}
                                </option>
                              ))}
                            </select>
                            <div className="text-[10px] text-stone-500">
                              Độ khớp {item.confidence}% · {item.reasonVi}
                            </div>
                            {item.warningVi && (
                              <div className="flex items-start gap-1 rounded bg-amber-50 px-1.5 py-1 text-[10px] font-medium text-amber-800">
                                <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                                <span>{item.warningVi}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="grid gap-5 lg:grid-cols-3">
                  {activeBrief.scenes.map((scene) => {
                    const sa: SceneAsset = activeAsset?.sceneAssets.find(
                      (x) => x.sceneNumber === scene.sceneNumber
                    ) ?? { sceneNumber: scene.sceneNumber, status: "idle" };

                    const effectiveImage =
                      sa.angleImageUrl || activeAsset?.masterTryOnImageUrl || null;
                    const recommendedSec: 4 | 6 | 8 =
                      scene.recommendedClipSec ??
                      (scene.durationSec <= 5
                        ? 4
                        : scene.durationSec <= 6.5
                          ? 6
                          : 8);
                    const isRef40IngredientsCard =
                      isLookbookCampaign(product) &&
                      resolveLookbookConfig(product)?.templateId ===
                        "doorway_walk_editorial" &&
                      scene.sceneRole !== "intro_bundle";

                    return (
                      <div
                        key={scene.sceneNumber}
                        className="studio-card flex flex-col space-y-3 p-4"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="space-y-1">
                            <div className="text-sm font-bold text-zinc-900">
                              SC-0{scene.sceneNumber}: {scene.title}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-stone-500">
                              <span>
                                {scene.cameraMovement} · {scene.durationSec}s
                              </span>
                              <span className="rounded-md bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold text-indigo-800">
                                Gợi ý Veo 3: {recommendedSec}s
                              </span>
                            </div>
                            {scene.beatSyncCue && (
                              <div className="inline-block rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-900">
                                Beat: {scene.beatSyncCue}
                              </div>
                            )}
                          </div>
                          <span
                            className={cn(
                              "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold",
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
                              ref={(el) => {
                                sceneVideoRefs.current[scene.sceneNumber] = el;
                              }}
                              src={sa.videoUrl}
                              controls
                              playsInline
                              onLoadedMetadata={(e) => {
                                const d = e.currentTarget.duration;
                                if (Number.isFinite(d) && d > 0) {
                                  sceneVideoDurationsRef.current[
                                    scene.sceneNumber
                                  ] = d;
                                }
                              }}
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

                        {scene.speakingMode === "veo_lip_sync" &&
                          !sa.angleImageUrl &&
                          activeAsset?.masterTryOnImageUrl && (
                            <div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] leading-snug text-amber-900">
                              <strong>Gợi ý sắc nét môi:</strong> Cảnh nói khớp miệng này đang dùng tạm ảnh Master Toàn thân. Bạn nên tạo hoặc tải ảnh góc <strong>Trung-cận (Chest-up)</strong> ở Bước 03 để Veo 3 nhép môi chuẩn nhất.
                            </div>
                          )}

                        {sa.errorMessage && (
                          <div className="rounded-lg bg-rose-50 p-2 text-[11px] text-rose-700">
                            {sa.errorMessage}
                          </div>
                        )}

                        {/* Agent 04v Vision Video Director Status & Per-Scene Retry/Regenerate */}
                        {(() => {
                          const sceneIdxInBrief = (activeBrief?.scenes ?? []).findIndex(
                            (s) => s.sceneNumber === scene.sceneNumber
                          );
                          const liveFp =
                            activeBrief && sceneIdxInBrief >= 0
                              ? computeExpectedVisionFingerprintForScene(
                                  activeBrief,
                                  scene,
                                  sceneIdxInBrief,
                                  effectiveImage
                                )
                              : null;
                          const isVisionStale =
                            scene.veoPromptSource === "vision_from_image" &&
                            Boolean(liveFp) &&
                            Boolean(scene.veoPromptInputFingerprint) &&
                            scene.veoPromptInputFingerprint !== liveFp;
                          const presetMeta = scene.trendPresetId
                            ? TIKTOK_TREND_PRESET_MAP[scene.trendPresetId]
                            : null;
                          return (
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px]">
                            {isVisionStale ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-900">
                                Ảnh/Preset đã đổi · cần viết lại Vision
                              </span>
                            ) : scene.veoPromptSource === "vision_from_image" ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800">
                                <CheckCircle2 className="h-3 w-3" />
                                Đã khớp ảnh thật Bước 3
                              </span>
                            ) : visionFailedScenes[scene.sceneNumber] ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 font-semibold text-rose-800">
                                Vision lỗi · cần thử lại
                              </span>
                            ) : !(scene.veoVideoPrompt || "").trim() ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">
                                Chưa sinh Prompt Video từ ảnh
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-2 py-0.5 font-medium text-stone-600">
                                Prompt nháp / cũ
                              </span>
                            )}
                            {presetMeta && (
                              <span className="inline-flex items-center gap-1">
                                <span className="rounded-full bg-indigo-100 px-2 py-0.5 font-semibold text-indigo-800">
                                  {presetMeta.labelVi}
                                </span>
                                <span
                                  title={presetMeta.validationNoteVi}
                                  className={cn(
                                    "rounded-full px-1.5 py-0.5 font-semibold",
                                    presetMeta.validationStatus === "verified"
                                      ? "bg-emerald-100 text-emerald-800"
                                      : "bg-amber-100 text-amber-800"
                                  )}
                                >
                                  {presetMeta.validationBadgeVi}
                                </span>
                              </span>
                            )}
                          </div>

                          {visionFailedScenes[scene.sceneNumber] && (
                            <div className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-800">
                              {visionFailedScenes[scene.sceneNumber]}
                            </div>
                          )}

                          <button
                            type="button"
                            disabled={
                              !effectiveImage ||
                              visionRunningScenes.includes(scene.sceneNumber) ||
                              Boolean(activeAsset?.finalMp4Url)
                            }
                            onClick={() =>
                              void handleRunVisionVideoPromptForScene(
                                scene.sceneNumber,
                                true
                              )
                            }
                            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-800 hover:bg-indigo-100 disabled:opacity-45"
                          >
                            {visionRunningScenes.includes(scene.sceneNumber) ? (
                              <>
                                <Loader2 className="h-3 w-3 animate-spin" />
                                <span>Vision đang đọc ảnh thật...</span>
                              </>
                            ) : (
                              <>
                                <Wand2 className="h-3 w-3" />
                                <span>
                                  {visionFailedScenes[scene.sceneNumber]
                                    ? "Thử lại Vision cho cảnh này"
                                    : isVisionStale
                                      ? "Cập nhật lại Prompt Video theo ảnh/preset mới"
                                      : scene.veoPromptSource === "vision_from_image"
                                        ? "Viết lại Prompt Video từ ảnh thật"
                                        : "Sinh Prompt Video 4 lớp từ ảnh thật"}
                                </span>
                              </>
                            )}
                          </button>
                        </div>
                          );
                        })()}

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
                                const fullVeoPrompt = compileVeoPromptForScene(
                                  scene,
                                  {
                                    hasAngleImage: Boolean(sa.angleImageUrl),
                                  }
                                );
                                await copyToClipboard(fullVeoPrompt);
                                showToast(
                                  `Đã copy Prompt Veo 3 đầy đủ (Khóa sản phẩm/độ dài + Timeline từng giây) Cảnh ${scene.sceneNumber} cho Google Pro!`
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

                          {isRef40IngredientsCard ? (
                            <div className="space-y-1.5 rounded-lg border border-fuchsia-200 bg-fuchsia-50/70 px-2.5 py-2 text-[11px] leading-snug text-fuchsia-950">
                              <div>
                                <strong>Google Flow (ref-40):</strong> Chọn{" "}
                                <strong>Ingredients to Video</strong> · Đính kèm{" "}
                                <strong>1. Ảnh Look chính diện</strong> +{" "}
                                <strong>2. Ảnh Face KOC gốc</strong> (+ nền phòng trống tùy chọn) · Thời lượng:{" "}
                                <strong>{recommendedSec}s</strong>.
                              </div>
                              {effectiveImage && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    triggerDownload(
                                      effectiveImage,
                                      `${product.id}_01-look-SC0${scene.sceneNumber}-front.jpg`
                                    )
                                  }
                                  className="inline-flex items-center gap-1 rounded-md border border-fuchsia-300 bg-white px-2 py-1 text-[10px] font-bold text-fuchsia-900 hover:bg-fuchsia-100"
                                >
                                  <Download className="h-3 w-3" />
                                  <span>
                                    1. Tải Ảnh Look chính diện SC-0{scene.sceneNumber}
                                  </span>
                                </button>
                              )}
                            </div>
                          ) : (
                            <div className="rounded-lg border border-indigo-100 bg-indigo-50/60 px-2.5 py-2 text-[11px] leading-snug text-indigo-950">
                              <strong>Google Flow (Veo 3):</strong> Chọn{" "}
                              <strong>
                                Frames to Video → First Frame = Ảnh Keyframe Cảnh SC-0
                                {scene.sceneNumber}
                              </strong>{" "}
                              (không cần đính kèm lại ảnh KOC/SP gốc) · Thời lượng gợi ý:{" "}
                              <strong>{recommendedSec}s</strong>.
                            </div>
                          )}

                          {sa.videoUrl && (
                            <MotionQaPanel
                              sceneNumber={scene.sceneNumber}
                              videoUrl={sa.videoUrl}
                              currentPromptFingerprint={computeSceneFingerprint(
                                scene
                              )}
                              currentImageQaFingerprint={computeImageQaFingerprint(
                                sa.qaReport
                              )}
                              motionQa={
                                motionQaResultsByKey[
                                  `${activeBrief.id}:${scene.sceneNumber}`
                                ] ?? sa.motionQa
                              }
                              isLoading={motionQaLoadingScenes.includes(
                                scene.sceneNumber
                              )}
                              onRunMotionQa={(force) =>
                                void handleRunMotionQa(
                                  [scene.sceneNumber],
                                  Boolean(force)
                                )
                              }
                              onJumpToSec={(sec) =>
                                handleJumpToSceneClipSec(scene.sceneNumber, sec)
                              }
                              onShowToast={showToast}
                            />
                          )}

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

                <div className="studio-card flex flex-wrap items-center justify-between gap-3 p-4">
                  <span className="text-xs text-stone-600">
                    Đã sẵn sàng <strong>{readyStitchScenes.length}/{activeBrief.scenes.length}</strong> clip video. Chuyển sang Tab 4.2 để AI tự cấu hình hậu kỳ 6A + 6B và xuất MP4.
                  </span>
                  <button
                    type="button"
                    onClick={() => setVideoSubTab("stitcher")}
                    className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:brightness-110"
                  >
                    <span>Tiếp tục → 4.2 Hậu kỳ Auto-Edit (6A + 6B)</span>
                  </button>
                </div>
              </div>
              )}

              {videoSubTab === "stitcher" && (
              /* Voiceover KOC + FFmpeg.wasm 720p/1080p Stitcher */
              <VideoStitcher
                key={activeBrief.id}
                briefId={activeBrief.id}
                productName={product.name}
                productInfo={{
                  name: product.name,
                  priceSegment: product.analysis?.priceSegment ?? null,
                  materialEstimate: product.analysis?.materialEstimate ?? null,
                  exactDimensions: product.analysis?.exactDimensions ?? null,
                  availableColors: product.analysis?.availableColors ?? null,
                }}
                productThumbnailUrl={product.imageUrls?.[0] || null}
                availableStaticImages={(() => {
                  const seen = new Set<string>();
                  const opts: Array<{ label: string; url: string }> = [];
                  const pushOpt = (label: string, url?: string | null) => {
                    if (!url || seen.has(url)) return;
                    seen.add(url);
                    opts.push({ label, url });
                  };
                  pushOpt("Ảnh Master Try-on KOC", activeAsset?.masterTryOnImageUrl);
                  for (const sa of activeAsset?.sceneAssets ?? []) {
                    pushOpt(`Ảnh góc cảnh SC-0${sa.sceneNumber}`, sa.angleImageUrl);
                  }
                  (product.imageUrls ?? []).forEach((u, idx) => {
                    pushOpt(`Ảnh sản phẩm #${idx + 1}`, u);
                  });
                  return opts;
                })()}
                briefFormat={activeBrief.format}
                briefScenario={activeBrief.scenario}
                briefAestheticStyle={activeBrief.aestheticStyle}
                briefDeliveryMode={activeBrief.deliveryMode}
                briefAsmrPreset={activeBrief.asmrPreset}
                initialBgmTrackUrl={activeBrief.bgmTrackUrl}
                initialAudioBeatMap={activeBrief.audioBeatMap}
                defaultVoiceModel={koc?.defaultTtsVoice}
                defaultVoiceRate={koc?.defaultTtsRate}
                initialVoiceoverScript={activeBrief.voiceoverScript}
                savedVoiceoverAudioUrl={activeAsset?.voiceoverAudioUrl}
                scenes={readyStitchScenes}
                getMeasuredSceneDurations={() => ({
                  ...sceneVideoDurationsRef.current,
                })}
                savedFinalMp4Url={activeAsset?.finalMp4Url}
                savedAutoEditConfig={activeAsset?.autoEditConfig ?? null}
                onAutoEditConfigSaved={(cfg) => {
                  if (activeAsset) {
                    upsertAssetInState({ ...activeAsset, autoEditConfig: cfg });
                  }
                }}
                onAssetUpdated={upsertAssetInState}
                onFinalSaved={(url) => {
                  if (activeAsset) {
                    upsertAssetInState({ ...activeAsset, finalMp4Url: url });
                  }
                }}
              />
              )}

              <div className={videoSubTab === "text_overlay" ? "" : "hidden"}>
                <PreEditedTextStudio
                  key={`text-overlay-${activeBrief.id}`}
                  briefId={activeBrief.id}
                  productName={product.name}
                  briefFormat={activeBrief.format}
                  briefScenario={activeBrief.scenario}
                  briefScenes={activeBrief.scenes}
                  existingSceneTitles={activeBrief.scenes.map((s) => s.title)}
                  savedFinalMp4Url={activeAsset?.finalMp4Url}
                  onFinalSaved={(url) => {
                    if (activeAsset) {
                      upsertAssetInState({ ...activeAsset, finalMp4Url: url });
                    }
                  }}
                />
              </div>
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
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={togglingCompleted}
                onClick={handleToggleCampaignCompleted}
                className={cn(
                  "inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition disabled:opacity-50",
                  product.campaignCompleted
                    ? "border-emerald-600 bg-emerald-600 text-white shadow-xs hover:bg-emerald-700"
                    : "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                )}
              >
                {togglingCompleted ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
                <span>
                  {product.campaignCompleted
                    ? "Đã hoàn thành"
                    : "Đánh dấu hoàn thành"}
                </span>
              </button>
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
