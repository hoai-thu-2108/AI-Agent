"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Plus,
  Upload,
  Trash2,
  ArrowRight,
  ArrowUpDown,
  Loader2,
  Sparkles,
  UserCheck,
  AlertTriangle,
  Film,
  Flower2,
  CheckCircle2,
  X,
  ZoomIn,
  HardDrive,
  ShieldAlert,
} from "lucide-react";
import { cn, sortWardrobeItemsByRecency, uploadFileToServer } from "@/lib/utils";
import {
  inferProductCategory,
  matchProductCapture,
  productCaptureKey,
  productCaptureSchema,
  type ProductCapture,
} from "@/lib/product-capture";
import type { KocProfile, KocWardrobeItem, Product } from "@/db/schema";
import {
  KOC_NAIL_PRESETS,
  getKocDefaultNailPresetId,
  type ActingMode,
  type AudioBeatMap,
  type LookbookBackgroundType,
  type LookbookHookTheme,
  type LookbookIntroStyle,
  type LookbookOutdoorCameraMode,
  type LookbookOutputMode,
  type LookbookTemplateId,
  type MotionMode,
  type PhotoLookbookVibe,
  type ProductCategory,
  type TrendSelectionMode,
} from "@/types/agent";
import {
  ACTIVE_TIKTOK_TREND_PRESETS,
  TIKTOK_TREND_PRESETS,
  isDeprecatedTrendPresetId,
} from "@/lib/ai/skills/tiktok-dance-trends.skill";
import { PHOTO_LOOKBOOK_VIBES } from "@/lib/ai/skills/lookbook-photo-poses.skill";
import {
  LOOKBOOK_BLUEPRINTS,
  pickTemplateMatchedBgm,
  rankTemplatesForSetCount,
} from "@/lib/lookbook-blueprints";
import { DecorBuilderModal } from "@/components/DecorBuilderModal";
import type { StorageUsageReport } from "@/lib/storage";

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024)
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

interface DashboardProduct extends Product {
  briefCount: number;
  briefStatus?: "draft" | "approved" | null;
  hasMasterTryOn: boolean;
  imagesApproved?: boolean;
  doneSceneVideos: number;
  renderingCount?: number;
  failedCount?: number;
  needsApproval?: boolean;
  hasFinalMp4: boolean;
}

export function DashboardClient() {
  const router = useRouter();
  const DASHBOARD_INITIAL_LIMIT = 9;
  const [loading, setLoading] = useState(true);
  const [products, setProducts] = useState<DashboardProduct[]>([]);
  const [totalProductsCount, setTotalProductsCount] = useState<number>(0);
  const [dashboardStats, setDashboardStats] = useState<{
    totalCampaigns: number;
    needsApprovalCount: number;
    renderingOrFailedCount: number;
    completedMp4Count: number;
    incompleteCount: number;
  }>({
    totalCampaigns: 0,
    needsApprovalCount: 0,
    renderingOrFailedCount: 0,
    completedMp4Count: 0,
    incompleteCount: 0,
  });
  const [showingAllProducts, setShowingAllProducts] = useState(false);
  const [loadingAllProducts, setLoadingAllProducts] = useState(false);
  const [koc, setKoc] = useState<KocProfile | null>(null);
  const [storageUsage, setStorageUsage] = useState<StorageUsageReport | null>(
    null
  );
  const [error, setError] = useState<string | null>(null);

  // Create form state
  const [showForm, setShowForm] = useState(false);
  const [showLookbookForm, setShowLookbookForm] = useState(false);
  const [showDecorModal, setShowDecorModal] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<{
    url: string;
    title: string;
  } | null>(null);
  const [wardrobeItems, setWardrobeItems] = useState<
    Array<
      KocWardrobeItem & {
        usedCampaignCount?: number;
        usedCampaigns?: Array<{ id: number; name: string }>;
      }
    >
  >([]);
  const [lookbookUsageFilter, setLookbookUsageFilter] = useState<
    "all" | "unused" | "used"
  >("all");
  const [bgmTracks, setBgmTracks] = useState<
    Array<{
      id: number;
      title: string;
      audioUrl: string;
      moodTag?: string | null;
      bpm?: number | null;
      beatMapJson?: AudioBeatMap | null;
    }>
  >([]);
  const [loadingLookbookAssets, setLoadingLookbookAssets] = useState(false);
  const [selectedWardrobeIds, setSelectedWardrobeIds] = useState<number[]>([]);
  const [lookbookWardrobeSortOrder, setLookbookWardrobeSortOrder] = useState<
    "newest" | "oldest"
  >("newest");
  const [lookbookTitle, setLookbookTitle] = useState("");
  const [lookbookMainIdea, setLookbookMainIdea] = useState("");
  const [lookbookOutputMode, setLookbookOutputMode] =
    useState<LookbookOutputMode>("video");
  const [lookbookPhotoVibe, setLookbookPhotoVibe] =
    useState<PhotoLookbookVibe>("natural_pretty");
  const [lookbookTemplateId, setLookbookTemplateId] =
    useState<LookbookTemplateId>("indoor_haul_detail");
  const [templateManuallyPicked, setTemplateManuallyPicked] = useState(false);
  const [lookbookHookTheme, setLookbookHookTheme] =
    useState<LookbookHookTheme>("color_pairing");
  const [lookbookHookHint, setLookbookHookHint] = useState("");
  const [lookbookBgType, setLookbookBgType] =
    useState<LookbookBackgroundType>("indoor_home");
  const [lookbookOutdoorCameraMode, setLookbookOutdoorCameraMode] =
    useState<LookbookOutdoorCameraMode>("dynamic_travel_angle");
  const [lookbookBgUrl, setLookbookBgUrl] = useState<string>("");
  const [lookbookCustomBgUrl, setLookbookCustomBgUrl] = useState<string>("");
  const [lookbookCustomBgLabel, setLookbookCustomBgLabel] = useState<string>(
    "Quán cafe sân vườn nắng nhẹ"
  );
  const [uploadingLookbookBg, setUploadingLookbookBg] = useState(false);
  const [lookbookBgmUrl, setLookbookBgmUrl] = useState<string>("");
  const [lookbookBgmTier, setLookbookBgmTier] = useState<
    "template_exact" | "vibe_match" | "none"
  >("none");
  const [lookbookIncludeIntro, setLookbookIncludeIntro] = useState(false);
  const [lookbookIntroStyle, setLookbookIntroStyle] =
    useState<LookbookIntroStyle>("arm_bundle");
  const [lookbookActingMode, setLookbookActingMode] =
    useState<ActingMode>("template_clone");
  const [lookbookMotionMode, setLookbookMotionMode] =
    useState<MotionMode>("pose_default");
  const [lookbookTrendSelectionMode, setLookbookTrendSelectionMode] =
    useState<TrendSelectionMode>("auto_by_accessories");
  const [lookbookNailPresetId, setLookbookNailPresetId] =
    useState<string>("auto_ai");
  const [suggestingLookbookMeta, setSuggestingLookbookMeta] = useState(false);
  const [creatingLookbook, setCreatingLookbook] = useState(false);
  const [creatingLookbookStage, setCreatingLookbookStage] = useState<string | null>(
    null
  );
  const [splittingWardrobeId, setSplittingWardrobeId] = useState<number | null>(
    null
  );
  const [name, setName] = useState("");
  const [category, setCategory] = useState<ProductCategory>("dress");
  const [price, setPrice] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [sourceSpecText, setSourceSpecText] = useState("");
  const [specImageUrls, setSpecImageUrls] = useState<string[]>([]);
  const [notes, setNotes] = useState("");
  const [imageUrls, setImageUrls] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadingSpec, setUploadingSpec] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [autopilotStep, setAutopilotStep] = useState<string | null>(null);
  const [ingestingUrl, setIngestingUrl] = useState(false);
  const [productImageUrlInput, setProductImageUrlInput] = useState("");
  const [specImageUrlInput, setSpecImageUrlInput] = useState("");
  const [pullingUrlTarget, setPullingUrlTarget] = useState<
    "product" | "spec" | null
  >(null);
  const [pasteTarget, setPasteTarget] = useState<"product" | "spec">("product");
  const [toast, setToast] = useState<{
    message: string;
    tone: "success" | "warning";
  } | null>(null);
  const [capture, setCapture] = useState<ProductCapture | null>(null);

  function showToast(message: string, tone: "success" | "warning" = "success") {
    setToast({ message, tone });
    setTimeout(() => {
      setToast((curr) => (curr?.message === message ? null : curr));
    }, 5200);
  }
  const [importing, setImporting] = useState(false);
  const [importMessage, setImportMessage] = useState("");
  const [deletingId, setDeletingId] = useState<number | null>(null);

  async function loadDashboard(options?: { loadAll?: boolean }) {
    setLoading(true);
    setError(null);
    const shouldLoadAll = options?.loadAll ?? showingAllProducts;
    try {
      const [pRes, kRes, uRes] = await Promise.all([
        fetch(
          shouldLoadAll
            ? "/api/products?incompleteOnly=true"
            : `/api/products?limit=${DASHBOARD_INITIAL_LIMIT}&incompleteOnly=true`
        ),
        fetch("/api/koc"),
        fetch("/api/storage/usage"),
      ]);
      const pData = (await pRes.json()) as {
        products?: DashboardProduct[];
        totalCount?: number;
        filteredCount?: number;
        stats?: {
          totalCampaigns: number;
          needsApprovalCount: number;
          renderingOrFailedCount: number;
          completedMp4Count: number;
          incompleteCount: number;
        };
        error?: string;
      };
      const kData = (await kRes.json()) as {
        koc?: KocProfile | null;
        error?: string;
      };
      const uData = (await uRes.json()) as {
        usage?: StorageUsageReport | null;
      };
      if (pData.error) throw new Error(pData.error);
      const list = pData.products ?? [];
      setProducts(list);
      const nextFilteredCount =
        typeof pData.filteredCount === "number"
          ? pData.filteredCount
          : typeof pData.stats?.incompleteCount === "number"
            ? pData.stats.incompleteCount
            : list.length;
      setTotalProductsCount(nextFilteredCount);
      if (pData.stats) {
        setDashboardStats(pData.stats);
      } else {
        setDashboardStats({
          totalCampaigns: pData.totalCount ?? list.length,
          needsApprovalCount: list.filter((p) => p.needsApproval).length,
          renderingOrFailedCount: list.reduce(
            (acc, p) => acc + (p.renderingCount ?? 0) + (p.failedCount ?? 0),
            0
          ),
          completedMp4Count: list.filter((p) => p.hasFinalMp4).length,
          incompleteCount: nextFilteredCount,
        });
      }
      setKoc(kData.koc ?? null);
      setStorageUsage(uData.usage ?? null);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Không thể kết nối Database. Hãy kiểm tra biến DATABASE_URL (Neon Postgres)."
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleToggleShowAllProducts() {
    if (showingAllProducts) {
      setProducts((prev) => prev.slice(0, DASHBOARD_INITIAL_LIMIT));
      setShowingAllProducts(false);
      return;
    }
    setLoadingAllProducts(true);
    setError(null);
    try {
      const res = await fetch("/api/products?incompleteOnly=true");
      const data = (await res.json()) as {
        products?: DashboardProduct[];
        filteredCount?: number;
        stats?: {
          totalCampaigns: number;
          needsApprovalCount: number;
          renderingOrFailedCount: number;
          completedMp4Count: number;
          incompleteCount: number;
        };
        error?: string;
      };
      if (!res.ok || data.error) {
        throw new Error(data.error || "Không thể tải toàn bộ chiến dịch.");
      }
      const list = data.products ?? [];
      setProducts(list);
      setTotalProductsCount(
        typeof data.filteredCount === "number" ? data.filteredCount : list.length
      );
      if (data.stats) setDashboardStats(data.stats);
      setShowingAllProducts(true);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Không thể tải toàn bộ chiến dịch."
      );
    } finally {
      setLoadingAllProducts(false);
    }
  }

  useEffect(() => {
    loadDashboard();
  }, []);

  useEffect(() => {
    if (!lightboxImage) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightboxImage(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [lightboxImage]);

  async function handleProductImages(files: FileList) {
    setError(null);
    setUploading(true);
    try {
      const remaining = Math.max(0, 3 - imageUrls.length);
      const selected = Array.from(files).slice(0, remaining);
      const uploaded = await Promise.all(
        selected.map((f) => uploadFileToServer(f, "products"))
      );
      setImageUrls((prev) => [...prev, ...uploaded]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload ảnh sản phẩm thất bại.");
    } finally {
      setUploading(false);
    }
  }

  async function handleSpecImages(files: FileList) {
    setError(null);
    setUploadingSpec(true);
    try {
      const remaining = Math.max(0, 2 - specImageUrls.length);
      const selected = Array.from(files).slice(0, remaining);
      const uploaded = await Promise.all(
        selected.map((f) => uploadFileToServer(f, "products"))
      );
      setSpecImageUrls((prev) => [...prev, ...uploaded]);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Upload ảnh bảng size/màu thất bại."
      );
    } finally {
      setUploadingSpec(false);
    }
  }

  function readProductCapture() {
    setCapture(null);
    setImportMessage("");
    try {
      const raw = sessionStorage.getItem(productCaptureKey);
      const result = productCaptureSchema.safeParse(raw ? JSON.parse(raw) : null);
      if (!result.success || Date.now() - result.data.capturedAt > 30 * 60_000) {
        setImportMessage("Hãy gửi lại dữ liệu từ tiện ích trên tab chi tiết sản phẩm.");
        return;
      }
      if (!matchProductCapture(sourceUrl || result.data.url, result.data.url)) {
        setImportMessage("Link trong form và trang đã gửi khác sản phẩm hoặc khác nền tảng.");
        return;
      }
      setCapture(result.data);
    } catch {
      setImportMessage("Dữ liệu trang sản phẩm bị lỗi. Hãy gửi lại từ tiện ích.");
    }
  }

  async function applyProductCapture(listing: ProductCapture) {
    if (importing || submitting || uploading || uploadingSpec) return;
    setImporting(true);
    setImportMessage("");
    try {
      const imported = await Promise.allSettled(listing.images.slice(0, 3 - imageUrls.length).map(
        async (image, index) => {
          const blob = await (await fetch(image)).blob();
          return uploadFileToServer(new File([blob], `listing-${index + 1}.${blob.type.split("/")[1]}`, {
            type: blob.type,
          }), "products");
        }
      ));
      const importedSpecs = await Promise.allSettled(
        (listing.specImages ?? []).slice(0, 2 - specImageUrls.length).map(
          async (image, index) => {
            const blob = await (await fetch(image)).blob();
            return uploadFileToServer(
              new File([blob], `listing-spec-${index + 1}.${blob.type.split("/")[1]}`, {
                type: blob.type,
              }),
              "products"
            );
          }
        )
      );
      const urls = imported.flatMap((result) => result.status === "fulfilled" ? [result.value] : []);
      const specUrls = importedSpecs.flatMap((result) => result.status === "fulfilled" ? [result.value] : []);
      const failed = imported.find((result) => result.status === "rejected");
      setImageUrls((previous) => [...previous, ...urls]);
      if (specUrls.length > 0) {
        setSpecImageUrls((previous) => [...previous, ...specUrls]);
      }
      setName(listing.name);
      if (listing.price) setPrice(listing.price);
      if (listing.description) setSourceSpecText(listing.description);
      const inferred = inferProductCategory(listing.name);
      if (inferred) setCategory(inferred);
      if (!sourceUrl.trim()) setSourceUrl(listing.url);
      setCapture(null);

      // Auto-draft private notes from the exact captured text (no outside search)
      if (!notes.trim() && (listing.name || listing.description)) {
        try {
          const noteRes = await fetch("/api/products/ingest-url", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              mode: "notes_only",
              name: listing.name,
              price: listing.price,
              description: listing.description,
            }),
          });
          const noteData = (await noteRes.json().catch(() => ({}))) as {
            notes?: string;
            category?: ProductCategory;
          };
          if (noteRes.ok && noteData.notes) {
            setNotes(noteData.notes);
          }
          if (noteRes.ok && noteData.category && !inferred) {
            setCategory(noteData.category);
          }
        } catch {
          // Optional notes
        }
      }

      setImportMessage(failed
        ? `Đã điền thông tin. Có ảnh tải lên thất bại: ${failed.reason instanceof Error ? failed.reason.message : "hãy tải ảnh thủ công."}`
        : imageUrls.length + urls.length > 0
          ? `Đã điền đủ thông tin${specUrls.length > 0 ? ` + ${specUrls.length} ảnh bảng size` : ""} & ghi chú riêng!`
          : "Đã điền thông tin sản phẩm. Hãy dán link ảnh hoặc Ctrl+V ít nhất một ảnh để phân tích.");
    } finally {
      setImporting(false);
    }
  }

  async function handleIngestFromUrl() {
    const trimmed = sourceUrl.trim();
    if (!trimmed) {
      showToast("Vui lòng dán link sản phẩm trước khi chạy AI đọc link.", "warning");
      return;
    }
    setError(null);
    setIngestingUrl(true);
    setImportMessage("");
    try {
      const res = await fetch("/api/products/ingest-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: trimmed }),
      });
      const data = (await res.json()) as {
        blocked?: boolean;
        message?: string;
        error?: string;
        name?: string;
        category?: ProductCategory;
        price?: string;
        sourceSpecText?: string;
        notes?: string;
        imageUrls?: string[];
        specImageUrls?: string[];
      };

      if (data.blocked) {
        showToast(
          data.message ||
          "Trang sàn yêu cầu đăng nhập / xác minh (login/verify). Hãy dùng Extension trên tab đã đăng nhập hoặc dán ảnh trực tiếp vào form.",
          "warning"
        );
        setImportMessage(data.message || "Trang yêu cầu đăng nhập / xác minh (login/verify).");
        return;
      }

      if (!res.ok) {
        throw new Error(data.error || "Không đọc được link sản phẩm.");
      }

      if (data.name) setName(data.name);
      if (data.category) setCategory(data.category);
      if (data.price) setPrice(data.price);
      if (data.sourceSpecText) setSourceSpecText(data.sourceSpecText);
      if (data.notes) setNotes(data.notes);
      if (Array.isArray(data.imageUrls) && data.imageUrls.length > 0) {
        setImageUrls((prev) => [...prev, ...data.imageUrls!].slice(0, 3));
      }
      if (Array.isArray(data.specImageUrls) && data.specImageUrls.length > 0) {
        setSpecImageUrls((prev) => [...prev, ...data.specImageUrls!].slice(0, 2));
      }
      showToast(
        `AI đã tự điền đầy đủ thông tin, ghi chú & kéo ${(data.imageUrls?.length ?? 0) + (data.specImageUrls?.length ?? 0)} ảnh lên R2!`
      );
    } catch (e) {
      showToast(
        e instanceof Error ? e.message : "Agent đọc link sản phẩm thất bại.",
        "warning"
      );
    } finally {
      setIngestingUrl(false);
    }
  }

  async function handlePullImageFromUrl(target: "product" | "spec") {
    const raw = (target === "product" ? productImageUrlInput : specImageUrlInput).trim();
    if (!raw) return;
    const limit = target === "product" ? 3 - imageUrls.length : 2 - specImageUrls.length;
    if (limit <= 0) {
      showToast(
        target === "product"
          ? "Đã đủ tối đa 3 ảnh sản phẩm."
          : "Đã đủ tối đa 2 ảnh bảng size/màu.",
        "warning"
      );
      return;
    }
    setPullingUrlTarget(target);
    setError(null);
    try {
      const urlsInput = raw
        .split(/[\s,]+/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, limit);
      const res = await fetch("/api/upload/from-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageUrls: urlsInput, folder: "products" }),
      });
      const data = (await res.json()) as { urls?: string[]; error?: string };
      if (!res.ok || !data.urls?.length) {
        throw new Error(data.error || "Không thể kéo ảnh từ link này.");
      }
      if (target === "product") {
        setImageUrls((prev) => [...prev, ...data.urls!].slice(0, 3));
        setProductImageUrlInput("");
      } else {
        setSpecImageUrls((prev) => [...prev, ...data.urls!].slice(0, 2));
        setSpecImageUrlInput("");
      }
      showToast(`Đã tự kéo ${data.urls.length} ảnh từ link lên R2!`);
    } catch (e) {
      showToast(
        e instanceof Error ? e.message : "Kéo ảnh từ link thất bại.",
        "warning"
      );
    } finally {
      setPullingUrlTarget(null);
    }
  }

  async function handleFormPaste(e: React.ClipboardEvent) {
    const items = Array.from(e.clipboardData?.items ?? []);
    const imageFiles = items
      .filter((it) => it.type.startsWith("image/"))
      .map((it) => it.getAsFile())
      .filter((f): f is File => Boolean(f));
    if (imageFiles.length === 0) return;

    e.preventDefault();
    const dt = new DataTransfer();
    imageFiles.forEach((f) => dt.items.add(f));
    if (pasteTarget === "spec" && specImageUrls.length < 2) {
      await handleSpecImages(dt.files);
      showToast(`Đã dán ${imageFiles.length} ảnh bảng size/màu lên R2 (Ctrl+V)!`);
    } else if (imageUrls.length < 3) {
      await handleProductImages(dt.files);
      showToast(`Đã dán ${imageFiles.length} ảnh sản phẩm lên R2 (Ctrl+V)!`);
    } else if (specImageUrls.length < 2) {
      await handleSpecImages(dt.files);
      showToast(`Ảnh SP đã đủ 3 — đã tự dán vào ô bảng size/màu!`);
    }
  }

  async function openLookbookBuilder() {
    const nextOpen = !showLookbookForm;
    setShowLookbookForm(nextOpen);
    if (nextOpen) {
      setShowForm(false);
      setLoadingLookbookAssets(true);
      try {
        const [wRes, bRes] = await Promise.all([
          fetch("/api/wardrobe"),
          fetch("/api/bgm"),
        ]);
        const wData = (await wRes.json().catch(() => ({}))) as {
          items?: KocWardrobeItem[];
        };
        const bData = (await bRes.json().catch(() => ({}))) as {
          tracks?: Array<{
            id: number;
            title: string;
            audioUrl: string;
            moodTag?: string | null;
            bpm?: number | null;
            beatMapJson?: AudioBeatMap | null;
          }>;
        };
        setWardrobeItems(wData.items ?? []);
        const tracks = bData.tracks ?? [];
        setBgmTracks(tracks);
        if (koc?.makeupPresets) {
          setLookbookNailPresetId(getKocDefaultNailPresetId(koc.makeupPresets));
        }
        applyTemplateRoomAndBgm(lookbookTemplateId, tracks, false);
      } finally {
        setLoadingLookbookAssets(false);
      }
    }
  }

  function applyTemplateRoomAndBgm(
    tplId: LookbookTemplateId,
    tracksSource = bgmTracks,
    cycleVibe = false
  ) {
    const bp = LOOKBOOK_BLUEPRINTS[tplId];
    const homeBgs = koc?.homeBackgrounds ?? [];
    const matchedBg =
      homeBgs.find((b) => bp.recommendedRoomRegex.test(b.name)) ?? homeBgs[0];
    if (matchedBg?.imageUrl && !cycleVibe) {
      setLookbookBgUrl(matchedBg.imageUrl);
    }

    const normalizedTracks = tracksSource.map((t) => ({
      id: t.id,
      title: t.title,
      audioUrl: t.audioUrl,
      moodTag: t.moodTag || "",
      bpm: t.bpm ?? null,
      beatMapJson: t.beatMapJson ?? null,
    }));
    const picked = pickTemplateMatchedBgm(
      normalizedTracks,
      tplId,
      cycleVibe ? lookbookBgmUrl : null
    );
    if (picked.track) {
      setLookbookBgmUrl(picked.track.audioUrl);
      setLookbookBgmTier(picked.tier);
    }
  }

  function toggleWardrobeSelection(id: number) {
    const maxCount = lookbookIncludeIntro ? 9 : 10;
    setSelectedWardrobeIds((prev) => {
      const next = prev.includes(id)
        ? prev.filter((x) => x !== id)
        : prev.length >= maxCount
          ? prev
          : [...prev, id];
      if (!prev.includes(id) && prev.length >= maxCount) {
        showToast(
          lookbookIncludeIntro
            ? `Đang bật cảnh Intro nên chọn tối đa ${maxCount} set đồ (tổng 10 cảnh). Tắt Intro để chọn tối đa 10 set.`
            : `Mỗi video Lookbook chọn tối đa ${maxCount} set đồ.`,
          "warning"
        );
        return prev;
      }
      if (next.length >= 2 && !templateManuallyPicked) {
        const topRanked = rankTemplatesForSetCount(next.length)[0];
        if (topRanked) {
          setLookbookTemplateId(topRanked.templateId);
          applyTemplateRoomAndBgm(topRanked.templateId);
        }
      }
      return next;
    });
  }

  async function handleSuggestLookbookMeta() {
    if (selectedWardrobeIds.length < 2) {
      showToast("Hãy chọn ít nhất 2 set đồ trước khi bấm AI gợi ý.", "warning");
      return;
    }
    setSuggestingLookbookMeta(true);
    try {
      const res = await fetch("/api/products/lookbook/suggest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          wardrobeItemIds: selectedWardrobeIds,
          templateId: lookbookTemplateId,
          mainIdea: lookbookMainIdea.trim() || undefined,
        }),
      });
      const text = await res.text();
      let data: {
        campaignTitle?: string;
        hookTheme?: LookbookHookTheme;
        customHookHint?: string;
        reasonVi?: string;
        error?: string;
      } = {};
      try {
        data = JSON.parse(text);
      } catch {
        throw new Error(`Lỗi phản hồi server (${res.status}).`);
      }
      if (!res.ok) throw new Error(data.error || "AI gợi ý thất bại.");
      if (data.campaignTitle) setLookbookTitle(data.campaignTitle);
      if (data.hookTheme) setLookbookHookTheme(data.hookTheme);
      if (data.customHookHint) setLookbookHookHint(data.customHookHint);
      showToast(
        data.reasonVi
          ? `AI đã điền Hook & Tên chiến dịch: ${data.reasonVi}`
          : "AI đã tự động gợi ý Hook & Tên chiến dịch!"
      );
    } catch (e) {
      showToast(
        e instanceof Error ? e.message : "AI gợi ý thất bại.",
        "warning"
      );
    } finally {
      setSuggestingLookbookMeta(false);
    }
  }

  async function handleSplitWardrobeSetInDashboard(id: number) {
    setSplittingWardrobeId(id);
    try {
      const res = await fetch("/api/wardrobe/analyze-sets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ wardrobeItemId: id }),
      });
      const data = (await res.json().catch(() => {
        throw new Error(`AI tách set trả phản hồi không hợp lệ (HTTP ${res.status}). Vui lòng thử lại.`);
      })) as {
        totalSetsDetected?: number;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Tách set thất bại.");
      const wRes = await fetch("/api/wardrobe");
      const wData = (await wRes.json()) as { items?: KocWardrobeItem[] };
      setWardrobeItems(wData.items ?? []);
      showToast(
        (data.totalSetsDetected ?? 1) > 1
          ? `AI đã tách ảnh thành ${data.totalSetsDetected} Look riêng biệt!`
          : "AI đã khóa lại mô tả Nguyên Set từ đầu đến chân!"
      );
    } catch (e) {
      showToast(
        e instanceof Error ? e.message : "AI tách set thất bại.",
        "warning"
      );
    } finally {
      setSplittingWardrobeId(null);
    }
  }

  async function handleUploadLookbookCustomBg(file: File) {
    setUploadingLookbookBg(true);
    try {
      const url = await uploadFileToServer(file, "products");
      setLookbookCustomBgUrl(url);
      showToast("Đã tải ảnh bối cảnh ngoài trời/tùy chỉnh lên R2!");
    } catch (e) {
      showToast(
        e instanceof Error ? e.message : "Upload ảnh bối cảnh thất bại.",
        "warning"
      );
    } finally {
      setUploadingLookbookBg(false);
    }
  }

  async function handleCreateLookbook(e: React.FormEvent) {
    e.preventDefault();
    if (creatingLookbook) return;
    if (selectedWardrobeIds.length < 2) {
      showToast("Hãy tick chọn ít nhất 2 set đồ để tạo Video Lookbook.", "warning");
      return;
    }
    setCreatingLookbook(true);
    setCreatingLookbookStage("Đang tạo chiến dịch Lookbook...");
    setError(null);
    try {
      const pickedBg = (koc?.homeBackgrounds ?? []).find(
        (b) => b.imageUrl === lookbookBgUrl
      );
      const pickedBgm = bgmTracks.find((t) => t.audioUrl === lookbookBgmUrl);
      const isOutdoorCustom = lookbookBgType === "outdoor_custom";
      const res = await fetch("/api/products/lookbook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(30_000),
        body: JSON.stringify({
          wardrobeItemIds: selectedWardrobeIds,
          title: lookbookTitle.trim() || undefined,
          outputMode: lookbookOutputMode,
          photoVibe:
            lookbookOutputMode === "photo_carousel"
              ? lookbookPhotoVibe
              : undefined,
          templateId: lookbookTemplateId,
          hookTheme: lookbookHookTheme,
          mainIdea: lookbookMainIdea.trim() || undefined,
          customHookHint: lookbookHookHint.trim() || undefined,
          backgroundType: lookbookBgType,
          outdoorCameraMode: isOutdoorCustom
            ? lookbookOutdoorCameraMode
            : undefined,
          backgroundImageUrl: isOutdoorCustom
            ? lookbookCustomBgUrl.trim() || null
            : pickedBg?.imageUrl || null,
          backgroundLabel: isOutdoorCustom
            ? lookbookCustomBgLabel.trim() || "Bối cảnh ngoài trời / Tùy chỉnh"
            : pickedBg?.name || null,
          bgmTrackUrl: pickedBgm?.audioUrl || null,
          audioBeatMap: pickedBgm?.beatMapJson ?? null,
          includeIntroBundle: lookbookIncludeIntro,
          introStyle: lookbookIntroStyle,
          actingMode: lookbookActingMode,
          motionMode: lookbookMotionMode,
          trendSelectionMode: lookbookTrendSelectionMode,
          nailPresetId: lookbookNailPresetId,
          deferStoryboard: true,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        product?: Product;
        brief?: { id: number; scenes?: Array<{ sceneNumber: number }> };
        error?: string;
      };
      if (!res.ok || !data.product) {
        throw new Error(data.error || "Tạo Video Lookbook thất bại.");
      }

      // Chuyển thẳng sang Bước 2.1 để rà soát cấu hình trước khi bấm Sinh Storyboard cho Bước 2.2
      router.push(`/studio/${data.product.id}?tab=director&sub=concept`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Tạo Video Lookbook thất bại.");
      setCreatingLookbook(false);
      setCreatingLookbookStage(null);
    }
  }

  async function handleCreateProductAutopilot() {
    if (importing || submitting || uploading || uploadingSpec) return;
    if (!name.trim() || imageUrls.length === 0) {
      setError("Vui lòng nhập tên sản phẩm và upload ít nhất 1 ảnh sản phẩm.");
      return;
    }
    if (!koc) {
      setError("Cần thiết lập KOC AI cố định (/koc) trước khi chạy Autopilot.");
      return;
    }
    setError(null);
    setSubmitting(true);
    setAutopilotStep("1/3 Đang phân tích sản phẩm (Agent 02) & khớp Tủ đồ Xu...");
    try {
      const createRes = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          category,
          price,
          sourceUrl,
          sourceSpecText,
          specImageUrls,
          notes,
          imageUrls,
          autoAnalyze: true,
        }),
      });
      const createJson = (await createRes.json()) as {
        product?: Product;
        error?: string;
      };
      if (!createRes.ok || !createJson.product) {
        throw new Error(createJson.error || "Tạo sản phẩm thất bại.");
      }
      const createdProduct = createJson.product;

      setAutopilotStep("2/3 Đang xác nhận Spec & chọn Background + BGM phù hợp...");
      await fetch(`/api/products/${createdProduct.id}/analyze`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ specApproved: true }),
      }).catch(() => { });

      const topConcept = createdProduct.analysis?.recommendedConcepts?.[0];
      const homeBgs = koc.homeBackgrounds ?? [];
      const pickedBg =
        category === "footwear"
          ? homeBgs.find((bg) => /cửa|giày|lối|ootd/i.test(bg.name)) ||
          homeBgs[1] ||
          homeBgs[0] ||
          null
          : homeBgs.find((bg) => /phòng khách|toàn thân/i.test(bg.name)) ||
          homeBgs[0] ||
          null;

      let pickedBgmUrl: string | null = null;
      let pickedBeatMap: unknown = null;
      try {
        const bgmRes = await fetch("/api/bgm");
        const bgmData = (await bgmRes.json()) as {
          tracks?: Array<{
            audioUrl: string;
            moodTag?: string | null;
            beatMapJson?: unknown;
          }>;
        };
        const tracks = bgmData.tracks ?? [];
        if (tracks.length > 0) {
          const bestTrack =
            tracks.find((t) =>
              /lo-fi|lofi|chill|cafe|nhẹ/i.test(t.moodTag || "")
            ) || tracks[0];
          pickedBgmUrl = bestTrack.audioUrl;
          pickedBeatMap = bestTrack.beatMapJson ?? null;
        }
      } catch {
        // Optional BGM
      }

      setAutopilotStep("3/3 Đang viết Kịch bản & Storyboard (Agent 03)...");
      const briefRes = await fetch(`/api/products/${createdProduct.id}/brief`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          format: topConcept?.format || "fashion_try_on",
          scenario: topConcept?.scenario || "koc_home",
          creativeStyleId: topConcept?.creativeStyle || "korean_minimalist",
          deliveryMode: "veo_talking_head",
          asmrPreset: "none",
          backgroundImageUrl: pickedBg?.imageUrl || null,
          backgroundLabel: pickedBg?.name || null,
          bgmTrackUrl: pickedBgmUrl,
          audioBeatMap: pickedBeatMap,
        }),
      });

      if (briefRes.ok) {
        router.push(`/studio/${createdProduct.id}?tab=director&sub=storyboard`);
      } else {
        router.push(`/studio/${createdProduct.id}`);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi chạy Autopilot.");
      setSubmitting(false);
      setAutopilotStep(null);
    }
  }

  async function handleCreateProduct(e: React.FormEvent) {
    e.preventDefault();
    if (importing || submitting || uploading || uploadingSpec) return;
    if (!name.trim() || imageUrls.length === 0) {
      setError("Vui lòng nhập tên sản phẩm và upload ít nhất 1 ảnh sản phẩm.");
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          category,
          price,
          sourceUrl,
          sourceSpecText,
          specImageUrls,
          notes,
          imageUrls,
          autoAnalyze: true,
        }),
      });
      const data = (await res.json()) as { product?: Product; error?: string };
      if (!res.ok || !data.product) {
        throw new Error(data.error || "Tạo sản phẩm thất bại.");
      }
      router.push(`/studio/${data.product.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi tạo sản phẩm.");
      setSubmitting(false);
    }
  }

  async function handleDeleteProduct(id: number) {
    if (
      !confirm(
        "Xóa sản phẩm này sẽ xóa toàn bộ ảnh Try-on và video liên quan trên Vercel Blob để giải phóng dung lượng. Tiếp tục?"
      )
    ) {
      return;
    }
    setDeletingId(id);
    try {
      const res = await fetch(`/api/products/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Xóa sản phẩm thất bại.");
      setProducts((prev) => prev.filter((p) => p.id !== id));
      setTotalProductsCount((prev) => Math.max(0, prev - 1));
      fetch("/api/storage/usage")
        .then((r) => r.json())
        .then((u: { usage?: StorageUsageReport | null }) =>
          setStorageUsage(u.usage ?? null)
        )
        .catch(() => { });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi xóa sản phẩm.");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-6">
      {toast && (
        <div
          role="status"
          className={cn(
            "fixed right-5 bottom-5 z-50 flex max-w-md items-start gap-2.5 rounded-xl px-4 py-3 text-xs font-medium shadow-xl",
            toast.tone === "warning"
              ? "border border-amber-300 bg-amber-50 text-amber-950"
              : "bg-zinc-900 text-white"
          )}
        >
          {toast.tone === "warning" ? (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      {/* Cloudflare R2 10GB Free-Tier Quota Alert (Sidebar always shows live meter; main banner expands >= 7.5GB) */}
      {!loading &&
        storageUsage?.provider === "r2" &&
        (storageUsage.status !== "ok" ||
          storageUsage.usedBytes >= 7.5 * 1024 * 1024 * 1024) && (
          <div
            className={cn(
              "rounded-2xl border px-5 py-3.5",
              storageUsage.status === "blocked"
                ? "border-rose-300 bg-rose-50"
                : "border-amber-300 bg-amber-50"
            )}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 font-semibold text-zinc-900">
                {storageUsage.status === "blocked" ? (
                  <ShieldAlert className="h-4 w-4 text-rose-600" />
                ) : (
                  <HardDrive className="h-4 w-4 text-amber-600" />
                )}
                <span>
                  Cloudflare R2 Free Guard:{" "}
                  <strong>{formatBytes(storageUsage.usedBytes)}</strong> / 9.00 GB
                  trần khóa (Free 10 GB · {storageUsage.objectCount} file)
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Link
                  href="/library"
                  className="inline-flex items-center gap-1 rounded-full border border-amber-400 bg-white px-3 py-0.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
                >
                  <span>Dọn file thô R2</span>
                  <ArrowRight className="h-3 w-3" />
                </Link>
                <span
                  className={cn(
                    "rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                    storageUsage.status === "blocked"
                      ? "bg-rose-600 text-white"
                      : "bg-amber-600 text-white"
                  )}
                >
                  {storageUsage.status === "blocked"
                    ? "ĐÃ CHẶN UPLOAD (>= 9GB)"
                    : storageUsage.status === "warning"
                      ? "GẦN ĐẦY (>= 8GB)"
                      : "GỢI Ý DỌN (>= 7.5GB)"}
                </span>
              </div>
            </div>
            {storageUsage.status === "blocked" ? (
              <p className="mt-2 text-xs font-medium text-rose-700">
                Hệ thống đã tự động khóa upload/tạo media mới để đảm bảo không bao giờ vượt 10 GB Free và không phát sinh phí. Hãy xóa bớt sản phẩm/video cũ bên dưới để tiếp tục!
              </p>
            ) : (
              <p className="mt-2 text-xs text-amber-800">
                Cảnh báo: Bạn đã dùng trên 8 GB / 10 GB miễn phí. Nên xóa bớt clip cũ không dùng nữa (hệ thống sẽ tự động chặn cứng ở mốc 9.0 GB).
              </p>
            )}
          </div>
        )}

      {/* Hero Banner + Production Overview (Ref Image 1) */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Dreamy Lavender Welcome Hero */}
        <div className="hero-lavender-banner relative flex flex-col justify-between overflow-hidden rounded-3xl p-6 lg:col-span-7 sm:flex-row sm:items-center">
          <div className="relative z-10 max-w-md space-y-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/75 px-3 py-1 text-[11px] font-bold text-violet-800 backdrop-blur-xs">
              <Sparkles className="h-3 w-3 text-violet-600" />
              AI Fashion Creative Studio
            </span>
            <h1 className="text-2xl font-bold tracking-tight text-[#1e1242]">
              Xin chào! Sẵn sàng tạo video viral hôm nay?
            </h1>
            <p className="text-xs leading-relaxed text-[#4c3f78]">
              Khóa KOC cố định · Bảo toàn họa tiết sản phẩm · 6 Viral Playbook · Veo 3 &amp; Voiceover KOC.
            </p>
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                onClick={() => {
                  setShowForm((v) => !v);
                  setShowLookbookForm(false);
                }}
                className="btn-ai-magic inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-bold"
              >
                {showForm ? (
                  <>
                    <X className="h-3.5 w-3.5" />
                    <span>Đóng form tạo mới</span>
                  </>
                ) : (
                  <>
                    <Plus className="h-3.5 w-3.5" />
                    <span>Tạo chiến dịch mới</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={openLookbookBuilder}
                className="inline-flex items-center gap-2 rounded-full border border-fuchsia-300 bg-fuchsia-50 px-5 py-2.5 text-xs font-bold text-fuchsia-800 transition hover:bg-fuchsia-100"
              >
                {showLookbookForm ? (
                  <>
                    <X className="h-3.5 w-3.5" />
                    <span>Đóng Lookbook</span>
                  </>
                ) : (
                  <>
                    <Film className="h-3.5 w-3.5" />
                    <span>Tạo Video Lookbook</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setShowDecorModal(true)}
                className="inline-flex items-center gap-2 rounded-full border border-emerald-300 bg-emerald-50 px-5 py-2.5 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100"
              >
                <Flower2 className="h-3.5 w-3.5" />
                <span>Cắm Hoa / Decor</span>
              </button>
              <Link
                href="/koc"
                className="inline-flex items-center gap-1.5 rounded-full border border-violet-200 bg-white/80 px-4 py-2.5 text-xs font-semibold text-violet-900 hover:bg-white"
              >
                <UserCheck className="h-3.5 w-3.5 text-violet-600" />
                <span>{koc ? `KOC: ${koc.name}` : "Khóa KOC ngay"}</span>
              </Link>
            </div>
          </div>

          {koc?.faceImageUrl && (
            <div className="relative mt-4 hidden shrink-0 sm:mt-0 sm:block">
              <div className="relative h-36 w-32 overflow-hidden rounded-2xl border-2 border-white/80 shadow-lg shadow-violet-900/15">
                <img
                  src={koc.faceImageUrl}
                  alt={koc.name}
                  className="h-full w-full object-cover"
                />
                <span className="absolute right-1.5 bottom-1.5 rounded-full bg-emerald-500 px-2 py-0.5 text-[9px] font-bold text-white shadow">
                  KOC Lock
                </span>
              </div>
            </div>
          )}
        </div>

        {/* 2x2 Production Overview Card */}
        <div className="studio-card flex flex-col justify-between p-5 lg:col-span-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#18142b]">
              Tổng quan sản xuất
            </h2>
            <span className="rounded-full bg-[#f3eeff] px-2.5 py-0.5 text-[10px] font-semibold text-violet-700">
              Live Neon DB
            </span>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <div className="rounded-2xl border border-purple-100/80 bg-[#faf8ff] p-3.5">
              <div className="text-[11px] font-medium text-[#6c6784]">
                Tổng chiến dịch
              </div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-[#18142b]">
                {dashboardStats.totalCampaigns}
              </div>
            </div>
            <div className="rounded-2xl border border-amber-100 bg-amber-50/50 p-3.5">
              <div className="text-[11px] font-medium text-amber-800">
                Chờ phê duyệt
              </div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-amber-600">
                {dashboardStats.needsApprovalCount}
              </div>
            </div>
            <div className="rounded-2xl border border-rose-100 bg-rose-50/50 p-3.5">
              <div className="text-[11px] font-medium text-rose-800">
                Đang render / Lỗi
              </div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-rose-600">
                {dashboardStats.renderingOrFailedCount}
              </div>
            </div>
            <div className="rounded-2xl border border-emerald-100 bg-emerald-50/60 p-3.5">
              <div className="text-[11px] font-medium text-emerald-800">
                MP4 9:16 hoàn tất
              </div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-emerald-600">
                {dashboardStats.completedMp4Count}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* KOC Warning Banner if not locked yet */}
      {!loading && !koc && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div>
              <div className="text-sm font-semibold text-amber-950">
                Bạn chưa khóa nhân vật KOC cố định
              </div>
              <p className="text-xs text-amber-800">
                Hãy upload ảnh toàn thân, chân dung &amp; phòng cố định KOC 1 lần duy nhất để mọi video giữ nguyên nhân vật.
              </p>
            </div>
          </div>
          <Link
            href="/koc"
            className="inline-flex items-center gap-1.5 rounded-full bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700"
          >
            <span>Thiết lập KOC ngay</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Multi-Set Lookbook Video Builder (from /wardrobe) */}
      {showLookbookForm && (
        <form
          onSubmit={handleCreateLookbook}
          className="space-y-5 rounded-2xl border border-fuchsia-200 bg-white p-6 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 text-base font-bold text-zinc-900">
                <Film className="h-4 w-4 text-fuchsia-600" />
                <span>Tạo Video Lookbook (Try-on Nhiều Set + Nhạc Trend · 0% Thoại)</span>
              </div>
              <p className="mt-0.5 text-xs text-zinc-500">
                Chọn 2–10 set đồ từ Tủ đồ của Xu (mặc định mới nhất lên trên) để dựng video biến hình / phối màu kéo view &amp; tương tác mà chưa cần review bán hàng.
              </p>
            </div>
            <Link
              href="/wardrobe"
              className="inline-flex items-center gap-1 rounded-lg border border-violet-200 bg-violet-50 px-3 py-1.5 text-xs font-semibold text-violet-800 hover:bg-violet-100"
            >
              <span>Quản lý Tủ đồ</span>
              <ArrowRight className="h-3 w-3" />
            </Link>
          </div>

          {/* BƯỚC 1: CHỌN SET ĐỒ TRƯỚC (Tự động xếp hạng Template, Góc phòng & Nhạc theo số set) */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-zinc-900">
                1. Chọn 2–{lookbookIncludeIntro ? 7 : 8} set đồ trong Tủ đồ của Xu (Đã chọn:{" "}
                <strong className="text-fuchsia-700">{selectedWardrobeIds.length}</strong>)
              </span>
              <span className="text-[11px] text-zinc-500">
                Mẹo: Ảnh chứa 2–12 bộ hãy bấm <em>AI Tách / Khóa Set</em> trước khi chọn. Chọn đủ ≥ 2 set hệ thống sẽ tự xếp hạng Template &amp; chọn nhạc khớp.
              </span>
            </div>

            {loadingLookbookAssets ? (
              <div className="flex items-center justify-center py-10 text-xs text-zinc-500">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Đang tải Tủ đồ của Xu...
              </div>
            ) : wardrobeItems.length === 0 ? (
              <div className="rounded-xl border border-dashed border-zinc-300 py-8 text-center text-xs text-zinc-500">
                Tủ đồ chưa có ảnh nào. Hãy vào{" "}
                <Link href="/wardrobe" className="font-semibold text-violet-700 underline">
                  /wardrobe
                </Link>{" "}
                để tải ảnh set đồ lên trước.
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-zinc-500">
                    Lọc trạng thái:
                  </span>
                  {(
                    [
                      { id: "all", label: `Tất cả (${wardrobeItems.length})` },
                      {
                        id: "unused",
                        label: `Chưa dùng (${wardrobeItems.filter((w) => (w.usedCampaignCount ?? 0) === 0).length})`,
                      },
                      {
                        id: "used",
                        label: `Đã dùng (${wardrobeItems.filter((w) => (w.usedCampaignCount ?? 0) > 0).length})`,
                      },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setLookbookUsageFilter(opt.id)}
                      className={cn(
                        "rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition",
                        lookbookUsageFilter === opt.id
                          ? opt.id === "used"
                            ? "bg-emerald-600 text-white"
                            : opt.id === "unused"
                              ? "bg-amber-500 text-white"
                              : "bg-zinc-900 text-white"
                          : "border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      setLookbookWardrobeSortOrder((prev) =>
                        prev === "newest" ? "oldest" : "newest"
                      )
                    }
                    title="Đổi thứ tự hiển thị giữa Mới nhất và Cũ nhất"
                    className="ml-auto inline-flex items-center gap-1 rounded-full border border-zinc-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-zinc-700 transition hover:bg-zinc-50"
                  >
                    <ArrowUpDown className="h-3 w-3 text-fuchsia-600" />
                    <span>
                      {lookbookWardrobeSortOrder === "newest"
                        ? "Mới nhất"
                        : "Cũ nhất"}
                    </span>
                  </button>
                </div>
                <div className="grid max-h-[360px] gap-3 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
                  {sortWardrobeItemsByRecency(
                    wardrobeItems.filter((item) => {
                      const isUsed = (item.usedCampaignCount ?? 0) > 0;
                      if (lookbookUsageFilter === "used") return isUsed;
                      if (lookbookUsageFilter === "unused") return !isUsed;
                      return true;
                    }),
                    lookbookWardrobeSortOrder
                  ).map((item) => {
                      const orderIndex = selectedWardrobeIds.indexOf(item.id);
                      const isSelected = orderIndex !== -1;
                      return (
                        <div
                          key={item.id}
                          onClick={() => toggleWardrobeSelection(item.id)}
                          className={cn(
                            "cursor-pointer rounded-xl border p-2.5 transition",
                            isSelected
                              ? "border-fuchsia-500 bg-fuchsia-50/70 ring-1 ring-fuchsia-400"
                              : "border-zinc-200 bg-white hover:border-zinc-300"
                          )}
                        >
                          <div className="flex items-start gap-2.5">
                            {item.imageUrl ? (
                              <img
                                src={item.imageUrl}
                                alt={item.name}
                                className="h-16 w-14 shrink-0 rounded-lg border border-zinc-200 object-cover"
                              />
                            ) : (
                              <div className="flex h-16 w-14 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-400">
                                <Film className="h-4 w-4" />
                              </div>
                            )}
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center justify-between gap-1">
                                <span
                                  className={cn(
                                    "rounded px-1.5 py-0.5 text-[10px] font-bold",
                                    item.slot === "full_set"
                                      ? "bg-emerald-100 text-emerald-800"
                                      : "bg-amber-100 text-amber-800"
                                  )}
                                >
                                  {item.slot === "full_set" ? "Nguyên Set" : item.slot}
                                </span>
                                <div className="flex items-center gap-1">
                                  {(item.usedCampaignCount ?? 0) > 0 && (
                                    <span
                                      title={
                                        item.usedCampaigns?.length
                                          ? `Đã dùng trong: ${item.usedCampaigns.map((c) => c.name).join(" • ")}`
                                          : "Đã được dùng làm video"
                                      }
                                      className="rounded-full border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700"
                                    >
                                      Đã dùng
                                      {(item.usedCampaignCount ?? 0) > 1
                                        ? ` (${item.usedCampaignCount})`
                                        : ""}
                                    </span>
                                  )}
                                  {isSelected && (
                                    <span className="rounded-full bg-fuchsia-600 px-2 py-0.5 text-[10px] font-bold text-white">
                                      Look {orderIndex + 1}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <div className="line-clamp-2 text-xs font-bold text-zinc-900">
                                {item.name}
                              </div>
                              {item.imageUrl && (
                                <button
                                  type="button"
                                  disabled={splittingWardrobeId !== null}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void handleSplitWardrobeSetInDashboard(item.id);
                                  }}
                                  className="inline-flex items-center gap-1 rounded border border-violet-200 bg-violet-50 px-2 py-0.5 text-[10px] font-semibold text-violet-800 hover:bg-violet-100 disabled:opacity-60"
                                >
                                  {splittingWardrobeId === item.id ? (
                                    <Loader2 className="h-2.5 w-2.5 animate-spin" />
                                  ) : (
                                    <Sparkles className="h-2.5 w-2.5" />
                                  )}
                                  <span>
                                    {splittingWardrobeId === item.id
                                      ? "Đang tách..."
                                      : "AI Tách / Khóa Set"}
                                  </span>
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>
            )}
          </div>

          {/* BƯỚC 2: CÔNG TẮC ĐẦU RA (VIDEO LOOKBOOK vs ẢNH LOOKBOOK TIKTOK PHOTO) */}
          <div className="space-y-3 border-t border-zinc-100 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="block text-xs font-bold text-zinc-900">
                2. Chọn định dạng đầu ra Lookbook
              </label>
              <div className="inline-flex rounded-xl border border-zinc-200 bg-zinc-100/80 p-0.5 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setLookbookOutputMode("video")}
                  className={cn(
                    "rounded-lg px-3 py-1.5 transition",
                    lookbookOutputMode === "video"
                      ? "bg-zinc-900 text-white shadow-sm"
                      : "text-zinc-600 hover:text-zinc-900"
                  )}
                >
                  🎬 Video Lookbook
                </button>
                <button
                  type="button"
                  onClick={() => setLookbookOutputMode("photo_carousel")}
                  className={cn(
                    "rounded-lg px-3 py-1.5 transition",
                    lookbookOutputMode === "photo_carousel"
                      ? "bg-fuchsia-600 text-white shadow-sm"
                      : "text-zinc-600 hover:text-zinc-900"
                  )}
                >
                  📸 Ảnh Lookbook (TikTok Photo)
                </button>
              </div>
            </div>

            {lookbookOutputMode === "photo_carousel" ? (
              <div className="space-y-2 rounded-xl border border-fuchsia-200/80 bg-fuchsia-50/40 p-3">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <span className="text-xs font-bold text-fuchsia-950">
                    Chọn Vibe Biểu cảm &amp; Pose Ảnh Tĩnh (bỏ ràng buộc Start-Frame video)
                  </span>
                  <span className="rounded-full bg-fuchsia-100 px-2 py-0.5 text-[10px] font-semibold text-fuchsia-800">
                    4 bước gọn · Không Veo 3 · Dùng Extension + ChatGPT
                  </span>
                </div>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {PHOTO_LOOKBOOK_VIBES.map((v) => {
                    const active = lookbookPhotoVibe === v.id;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => setLookbookPhotoVibe(v.id)}
                        className={cn(
                          "rounded-xl border p-3 text-left transition",
                          active
                            ? "border-fuchsia-500 bg-white ring-1 ring-fuchsia-400"
                            : "border-zinc-200 bg-white/75 hover:border-zinc-300"
                        )}
                      >
                        <div className="text-xs font-bold text-zinc-900">
                          {v.labelVi}
                        </div>
                        <p className="mt-1 text-[11px] leading-snug text-zinc-600">
                          {v.shortDescVi}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-zinc-700">
                    Gợi ý &amp; Xếp hạng Template Video (đo chuẩn từ 3 video ref-39/40/41)
                  </span>
                  {selectedWardrobeIds.length >= 2 && (
                    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                      Đã tự xếp hạng cho {selectedWardrobeIds.length} set
                    </span>
                  )}
                </div>
                <div className="grid gap-2.5 md:grid-cols-3">
                  {rankTemplatesForSetCount(Math.max(2, selectedWardrobeIds.length)).map(
                    (rec) => {
                      const active = lookbookTemplateId === rec.templateId;
                      return (
                        <button
                          key={rec.templateId}
                          type="button"
                          onClick={() => {
                            setTemplateManuallyPicked(true);
                            setLookbookTemplateId(rec.templateId);
                            applyTemplateRoomAndBgm(rec.templateId);
                          }}
                          className={cn(
                            "rounded-xl border p-3 text-left transition",
                            active
                              ? "border-fuchsia-500 bg-fuchsia-50/80 ring-1 ring-fuchsia-400"
                              : "border-zinc-200 bg-white hover:border-zinc-300"
                          )}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="text-xs font-bold text-zinc-900">
                              {rec.blueprint.titleVi}
                            </span>
                            <span
                              className={cn(
                                "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold",
                                rec.rank === 1
                                  ? "bg-emerald-600 text-white"
                                  : rec.rank === 2
                                    ? "bg-violet-100 text-violet-800"
                                    : "bg-zinc-100 text-zinc-600"
                              )}
                            >
                              {rec.badgeVi}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[10px] font-semibold text-fuchsia-700">
                            {rec.blueprint.subtitleVi}
                          </div>
                          <p className="mt-1 text-[11px] leading-snug text-zinc-600">
                            {selectedWardrobeIds.length >= 2
                              ? rec.reasonVi
                              : rec.blueprint.descriptionVi}
                          </p>
                        </button>
                      );
                    }
                  )}
                </div>
              </div>
            )}
          </div>

          {/* BƯỚC 3: AGENT HYBRID TỰ ĐIỀN HOOK, TÊN, BỐI CẢNH, NHẠC, INTRO & BIỂU CẢM */}
          <div className="space-y-3 border-t border-zinc-100 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-zinc-900">
                3. Cấu hình Ý tưởng, Hook, Bối cảnh, Nhạc Trend &amp; Diễn xuất
              </span>
            </div>

            {/* Tầng 1 (Input cho AI): Ý tưởng chủ đạo + Nút AI gợi ý */}
            <div className="rounded-xl border border-fuchsia-200/80 bg-fuchsia-50/40 p-3 space-y-2">
              <label className="block text-xs font-semibold text-fuchsia-950">
                Ý tưởng chủ đạo / Chủ đề video{" "}
                <span className="font-normal text-fuchsia-700">
                  (để trống = AI tự gợi ý hoàn toàn · nhập ý tưởng = AI gợi ý &amp; viết Storyboard bám sát)
                </span>
              </label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  value={lookbookMainIdea}
                  onChange={(e) => setLookbookMainIdea(e.target.value)}
                  placeholder="VD: Mặc đi Đà Lạt 3 ngày 2 đêm / Outfit đi làm không bị già cho 1m67 / Phối đồ hẹn hò cuối tuần..."
                  className="min-w-0 flex-1 rounded-xl border border-fuchsia-200 bg-white px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  disabled={suggestingLookbookMeta || selectedWardrobeIds.length < 2}
                  onClick={handleSuggestLookbookMeta}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-fuchsia-300 bg-fuchsia-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-fuchsia-700 disabled:opacity-50"
                >
                  {suggestingLookbookMeta ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {lookbookMainIdea.trim()
                      ? "AI Gợi ý theo ý tưởng này"
                      : "AI Gợi ý Hook & Tên (Tự động)"}
                  </span>
                </button>
              </div>
            </div>

            {/* Tầng 2 (Output có thể sửa tay): Kiểu Hook, Câu Hook 3s, Tên chiến dịch */}
            <div className="grid gap-3 md:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-zinc-700">
                  Kiểu Hook kéo tương tác
                </label>
                <select
                  value={lookbookHookTheme}
                  onChange={(e) =>
                    setLookbookHookTheme(e.target.value as LookbookHookTheme)
                  }
                  className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs font-medium"
                >
                  <option value="color_pairing">
                    Phối màu (VD: Màu gì kết hợp màu gì ra vibe gì?)
                  </option>
                  <option value="tryon_haul_rating">
                    Try-on Haul chấm điểm (1m67 48kg thử N set — chấm set nào?)
                  </option>
                  <option value="occasion_styling">
                    Phối theo hoàn cảnh (Đi cafe / đi học / hẹn hò mặc set nào?)
                  </option>
                  <option value="clean_no_text">
                    Clean Aesthetic (Không chữ trên video, chỉ nhạc trend + hình)
                  </option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-zinc-700">
                  Câu Hook 3s / Gợi ý Hook (có thể sửa tay)
                </label>
                <input
                  type="text"
                  value={lookbookHookHint}
                  onChange={(e) => setLookbookHookHint(e.target.value)}
                  placeholder="AI sẽ tự điền hoặc bạn tự chỉnh câu Hook..."
                  className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-zinc-700">
                  Tên chiến dịch Lookbook (tùy chọn)
                </label>
                <input
                  type="text"
                  value={lookbookTitle}
                  onChange={(e) => setLookbookTitle(e.target.value)}
                  placeholder="Để trống hoặc bấm AI gợi ý"
                  className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              {/* Bối cảnh: Phòng cố định vs Ngoài trời / Tùy chỉnh */}
              <div className="space-y-2 rounded-xl border border-zinc-200 bg-zinc-50/70 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-zinc-800">
                    Bối cảnh (Background)
                  </label>
                  <div className="inline-flex rounded-lg border border-zinc-200 bg-white p-0.5 text-[11px] font-semibold">
                    <button
                      type="button"
                      onClick={() => setLookbookBgType("indoor_home")}
                      className={cn(
                        "rounded-md px-2.5 py-1 transition",
                        lookbookBgType === "indoor_home"
                          ? "bg-violet-600 text-white"
                          : "text-zinc-600 hover:text-zinc-900"
                      )}
                    >
                      Phòng cố định
                    </button>
                    <button
                      type="button"
                      onClick={() => setLookbookBgType("outdoor_custom")}
                      className={cn(
                        "rounded-md px-2.5 py-1 transition",
                        lookbookBgType === "outdoor_custom"
                          ? "bg-fuchsia-600 text-white"
                          : "text-zinc-600 hover:text-zinc-900"
                      )}
                    >
                      Ngoài trời / Khác
                    </button>
                  </div>
                </div>

                {lookbookBgType === "indoor_home" ? (
                  <select
                    value={lookbookBgUrl}
                    onChange={(e) => setLookbookBgUrl(e.target.value)}
                    className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs"
                  >
                    {(koc?.homeBackgrounds ?? []).map((bg) => (
                      <option key={bg.id} value={bg.imageUrl}>
                        {bg.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="space-y-2">
                    <div className="flex flex-wrap gap-1">
                      {[
                        "Quán cafe sân vườn nắng nhẹ",
                        "Đường phố Hà Nội buổi sáng",
                        "Công viên cây xanh",
                        "Bãi biển nắng chiều",
                        "Studio phong cách khác",
                      ].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setLookbookCustomBgLabel(preset)}
                          className={cn(
                            "rounded-full px-2 py-0.5 text-[10px] font-medium transition",
                            lookbookCustomBgLabel === preset
                              ? "bg-fuchsia-600 text-white"
                              : "border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-100"
                          )}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      value={lookbookCustomBgLabel}
                      onChange={(e) => setLookbookCustomBgLabel(e.target.value)}
                      placeholder="Mô tả ngắn bối cảnh ngoài trời / địa điểm..."
                      className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-1.5 text-xs"
                    />
                    <div className="space-y-1">
                      <div className="text-[11px] font-semibold text-zinc-700">
                        Góc máy ngoài trời giữa các Look
                      </div>
                      <div className="grid gap-1.5 sm:grid-cols-2">
                        <button
                          type="button"
                          onClick={() =>
                            setLookbookOutdoorCameraMode("dynamic_travel_angle")
                          }
                          className={cn(
                            "rounded-lg border px-2.5 py-1.5 text-left text-[11px] transition",
                            lookbookOutdoorCameraMode === "dynamic_travel_angle"
                              ? "border-fuchsia-500 bg-fuchsia-50 font-semibold text-fuchsia-950 ring-1 ring-fuchsia-300"
                              : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"
                          )}
                        >
                          <div>Dịch góc đa dạng (Travel Vlog)</div>
                          <div className="mt-0.5 text-[10px] font-normal text-zinc-500">
                            Cùng địa điểm &amp; ánh sáng, đa dạng góc ngang theo người, thấp/cao, trái/phải, zoom-in/out.
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setLookbookOutdoorCameraMode("locked_match_cut")
                          }
                          className={cn(
                            "rounded-lg border px-2.5 py-1.5 text-left text-[11px] transition",
                            lookbookOutdoorCameraMode === "locked_match_cut"
                              ? "border-violet-500 bg-violet-50 font-semibold text-violet-950 ring-1 ring-violet-300"
                              : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"
                          )}
                        >
                          <div>Khóa 1 góc 100% (Match-Cut)</div>
                          <div className="mt-0.5 text-[10px] font-normal text-zinc-500">
                            Đứng cố định 1 trục máy để biến hình khớp beat nhạc.
                          </div>
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-dashed border-fuchsia-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-fuchsia-800 hover:bg-fuchsia-50">
                        {uploadingLookbookBg ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Upload className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {lookbookCustomBgUrl
                            ? "Đổi ảnh bối cảnh"
                            : "Tải ảnh bối cảnh ngay (tùy chọn)"}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          disabled={uploadingLookbookBg}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handleUploadLookbookCustomBg(f);
                            e.target.value = "";
                          }}
                        />
                      </label>
                      {lookbookCustomBgUrl ? (
                        <div className="flex items-center gap-1.5">
                          <img
                            src={lookbookCustomBgUrl}
                            alt="Custom Background"
                            className="h-9 w-7 rounded border border-zinc-200 object-cover"
                          />
                          <button
                            type="button"
                            onClick={() => setLookbookCustomBgUrl("")}
                            className="text-[11px] font-semibold text-rose-600 hover:underline"
                          >
                            Bỏ ảnh
                          </button>
                        </div>
                      ) : (
                        <span className="text-[10px] text-zinc-500">
                          Chưa có ảnh? Để trống rồi tải lên sau ở Bước 3.
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {lookbookOutputMode === "video" && (
              <div>
                <div className="mb-1 flex items-center justify-between gap-1">
                  <label className="block text-xs font-semibold text-zinc-700">
                    Nhạc Trend BGM{" "}
                    {lookbookBgmTier === "template_exact" && (
                      <span className="ml-1 rounded bg-emerald-100 px-1 py-0.5 text-[9px] font-bold text-emerald-800">
                        Khớp Template
                      </span>
                    )}
                  </label>
                  {bgmTracks.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        applyTemplateRoomAndBgm(lookbookTemplateId, bgmTracks, true)
                      }
                      className="text-[10px] font-semibold text-fuchsia-700 hover:underline"
                    >
                      Đổi bài cùng vibe
                    </button>
                  )}
                </div>
                <select
                  value={lookbookBgmUrl}
                  onChange={(e) => setLookbookBgmUrl(e.target.value)}
                  className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs"
                >
                  <option value="">Chọn sau ở Bước 4</option>
                  {bgmTracks.map((t) => (
                    <option key={t.id} value={t.audioUrl}>
                      {t.title} {t.bpm ? `(${t.bpm} BPM)` : ""}
                    </option>
                  ))}
                </select>
              </div>
              )}
            </div>

            <div className={cn("grid gap-3", lookbookOutputMode === "video" ? "md:grid-cols-2" : "md:grid-cols-1")}>
              {lookbookOutputMode === "video" && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-zinc-700">
                  Chế độ Biểu cảm &amp; Động tác Veo 3
                </label>
                <select
                  value={lookbookActingMode}
                  onChange={(e) =>
                    setLookbookActingMode(e.target.value as ActingMode)
                  }
                  className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs"
                >
                  <option value="template_clone">
                    Sao chép 1:1 biểu cảm &amp; thao tác Video Template (Mặc định)
                  </option>
                  <option value="expressive_anti_ai">
                    Diễn xuất Sống động Anti-AI (Kho mắt/miệng/dáng/ngón tay đa dạng)
                  </option>
                </select>
              </div>
              )}
              <div>
                <label className="mb-1 block text-xs font-semibold text-zinc-700">
                  Móng tay (Nails — Phương án A)
                </label>
                <select
                  value={lookbookNailPresetId}
                  onChange={(e) => setLookbookNailPresetId(e.target.value)}
                  className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs"
                >
                  {KOC_NAIL_PRESETS.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {lookbookOutputMode === "video" && (
            <>
            {/* Motion Mode (Pose dáng vs Nhảy bắt trend TikTok) */}
            <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-3">
              <div className="grid gap-3 md:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-indigo-950">
                    Chế độ Chuyển động (Motion Mode)
                  </label>
                  <select
                    value={lookbookMotionMode}
                    onChange={(e) =>
                      setLookbookMotionMode(e.target.value as MotionMode)
                    }
                    className="w-full rounded-xl border border-indigo-300 bg-white px-3 py-2 text-xs font-medium text-zinc-900"
                  >
                    <option value="pose_default">
                      Pose dáng / Tự nhiên (Mặc định · 3.5–4s đa dạng)
                    </option>
                    <option value="tiktok_dance">
                      Nhảy bắt trend TikTok (6s · Chuẩn Veo 3 · 4 tổ hợp)
                    </option>
                  </select>
                </div>

                {lookbookMotionMode === "tiktok_dance" ? (
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-indigo-950">
                      Bài nhảy Trend
                    </label>
                    <select
                      value={lookbookTrendSelectionMode}
                      onChange={(e) =>
                        setLookbookTrendSelectionMode(
                          e.target.value as TrendSelectionMode
                        )
                      }
                      className="w-full rounded-xl border border-indigo-300 bg-white px-3 py-2 text-xs font-medium text-zinc-900"
                    >
                      <option value="auto_by_accessories">
                        Tự chọn theo nhạc (BPM) &amp; khung hình (ưu tiên bài Đã kiểm chứng)
                      </option>
                      {ACTIVE_TIKTOK_TREND_PRESETS.map((preset) => (
                        <option key={preset.id} value={preset.id}>
                          [{preset.validationBadgeVi}] {preset.labelVi} ({preset.shortTagVi})
                        </option>
                      ))}
                      {isDeprecatedTrendPresetId(lookbookTrendSelectionMode) && (
                        <option value={lookbookTrendSelectionMode} disabled>
                          [Ngừng dùng - Legacy]{" "}
                          {TIKTOK_TREND_PRESETS.find((p) => p.id === lookbookTrendSelectionMode)?.labelVi}
                        </option>
                      )}
                    </select>
                    {(() => {
                      const chosen = TIKTOK_TREND_PRESETS.find(
                        (p) => p.id === lookbookTrendSelectionMode
                      );
                      if (!chosen) {
                        return (
                          <p className="mt-1 text-[10px] text-indigo-800/80">
                            Chế độ Dance tự động loại bỏ túi xách/đạo cụ cầm tay ở Bước 3 để 2 tay tự do nhảy chuẩn (hợp cả quần dài lẫn váy) và ưu tiên bài khớp BPM &amp; khung hình.
                          </p>
                        );
                      }
                      return (
                        <p className="mt-1 text-[10px] text-indigo-800/80">
                          <strong>{chosen.validationBadgeVi}:</strong> {chosen.descriptionVi}
                        </p>
                      );
                    })()}
                  </div>
                ) : (
                  <div className="flex items-center text-[11px] text-indigo-900/75">
                    Chọn <strong>Nhảy bắt trend TikTok</strong> nếu muốn kịch bản &amp; Hành động KOC khớp ngay điệu nhảy trend ngay từ lúc tạo campaign.
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-2 rounded-xl border border-fuchsia-100 bg-fuchsia-50/40 p-3">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-zinc-800">
                <input
                  type="checkbox"
                  checked={lookbookIncludeIntro}
                  disabled={!lookbookIncludeIntro && selectedWardrobeIds.length >= 10}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setLookbookIncludeIntro(checked);
                    if (checked && selectedWardrobeIds.length > 9) {
                      setSelectedWardrobeIds((prev) => prev.slice(0, 9));
                      showToast("Đã giữ 9 set đầu để chừa 1 cảnh cho SC-01 Intro (tổng 10 cảnh).", "warning");
                    }
                  }}
                  className="h-3.5 w-3.5 rounded accent-fuchsia-600 disabled:opacity-50"
                />
                <span>
                  Thêm cảnh SC-01 Intro nhá hàng (mặt mộc, tối đa 9 set + 1 Intro = 10 cảnh)
                </span>
              </label>
              {lookbookIncludeIntro && (
                <div className="grid gap-2 pt-1 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setLookbookIntroStyle("arm_bundle")}
                    className={cn(
                      "rounded-lg border p-2 text-left text-[11px] transition",
                      lookbookIntroStyle === "arm_bundle"
                        ? "border-fuchsia-500 bg-white font-semibold text-fuchsia-900 ring-1 ring-fuchsia-400"
                        : "border-zinc-200 bg-white/70 text-zinc-600"
                    )}
                  >
                    <div>Kiểu A · Ôm chồng đồ trên 2 cẳng tay (Mặc định)</div>
                    <div className="mt-0.5 text-[10px] font-normal text-zinc-500">
                      0 móc treo kim loại, giải phẫu bàn tay tự nhiên &gt;90% ngay lần 1.
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLookbookIntroStyle("rack_touch")}
                    className={cn(
                      "rounded-lg border p-2 text-left text-[11px] transition",
                      lookbookIntroStyle === "rack_touch"
                        ? "border-fuchsia-500 bg-white font-semibold text-fuchsia-900 ring-1 ring-fuchsia-400"
                        : "border-zinc-200 bg-white/70 text-zinc-600"
                    )}
                  >
                    <div>Kiểu B · Treo sẵn trên giá chữ A + lướt tay chạm nhẹ</div>
                    <div className="mt-0.5 text-[10px] font-normal text-zinc-500">
                      Móc gỗ nằm cố định trên thanh giá, tay chỉ chạm nhẹ vào vạt áo.
                    </div>
                  </button>
                </div>
              )}
            </div>
            </>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowLookbookForm(false)}
              className="rounded-xl border border-zinc-300 px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={creatingLookbook || selectedWardrobeIds.length < 2 || !koc}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-fuchsia-600 to-violet-600 px-5 py-2 text-xs font-bold text-white shadow-sm hover:brightness-110 disabled:opacity-50"
            >
              {creatingLookbook ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>
                    {creatingLookbookStage || "AI đang tạo Storyboard Lookbook..."}
                  </span>
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>
                    Tạo Video Lookbook ({selectedWardrobeIds.length} set)
                  </span>
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {/* New Product Form */}
      {showForm && (
        <form
          onSubmit={handleCreateProduct}
          onPaste={handleFormPaste}
          className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-base font-semibold text-zinc-900">
              <Sparkles className="h-4 w-4 text-violet-600" />
              <span>Tạo sản phẩm &amp; Chạy Agent 02 (Phân tích Vision tự động)</span>
            </div>
            <div className="flex items-center gap-1.5 rounded-lg border border-violet-200 bg-violet-50/70 px-2.5 py-1 text-[11px] text-violet-900">
              <span>Ctrl+V dán ảnh vào:</span>
              <button
                type="button"
                onClick={() => setPasteTarget("product")}
                className={cn(
                  "rounded px-1.5 py-0.5 font-semibold",
                  pasteTarget === "product"
                    ? "bg-violet-600 text-white"
                    : "text-violet-700 hover:bg-violet-100"
                )}
              >
                Ảnh SP
              </button>
              <button
                type="button"
                onClick={() => setPasteTarget("spec")}
                className={cn(
                  "rounded px-1.5 py-0.5 font-semibold",
                  pasteTarget === "spec"
                    ? "bg-violet-600 text-white"
                    : "text-violet-700 hover:bg-violet-100"
                )}
              >
                Ảnh bảng size
              </button>
            </div>
          </div>

          <fieldset disabled={importing || submitting || ingestingUrl} className="space-y-5">
            <section className="space-y-2.5 rounded-xl border border-violet-200 bg-violet-50/40 p-4">
              <label htmlFor="campaign-source-url" className="block text-sm font-semibold text-violet-950">
                Link sản phẩm gốc (Agent tự đọc trực tiếp hoặc dùng Extension)
              </label>
              <div className="flex flex-wrap gap-2">
                <input
                  id="campaign-source-url"
                  type="url"
                  value={sourceUrl}
                  onChange={(e) => {
                    setSourceUrl(e.target.value);
                    setCapture(null);
                    setImportMessage("");
                  }}
                  placeholder="Dán link sản phẩm (web shop, Shopee, TikTok Shop, Facebook Marketplace...)"
                  className="min-w-[240px] flex-1 rounded-lg border border-violet-200 bg-white px-3 py-2 text-sm"
                />
                <button
                  type="button"
                  disabled={ingestingUrl || !sourceUrl.trim()}
                  onClick={handleIngestFromUrl}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-violet-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-violet-800 disabled:opacity-50"
                  title="Đọc trực tiếp trang link gốc (KHÔNG tra nguồn ngoài; nếu sàn yêu cầu login/verify sẽ báo toast)"
                >
                  {ingestingUrl ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {ingestingUrl
                      ? "Agent đang đọc link..."
                      : "AI Tự đọc link & Điền full form"}
                  </span>
                </button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-violet-950">
                <span>
                  Với sàn yêu cầu đăng nhập (Shopee/TikTok), mở tab đã đăng nhập → bấm Extension rồi chọn nút bên cạnh:
                </span>
                <button type="button" onClick={readProductCapture} className="rounded-lg border border-violet-300 bg-white px-3 py-1.5 text-xs font-semibold text-violet-950 hover:bg-violet-100">
                  {importing ? "Đang nhập sản phẩm…" : "Đọc dữ liệu từ Extension"}
                </button>
              </div>
              {capture && (
                <div className="space-y-1 text-sm text-zinc-800">
                  <p>
                    {capture.name}
                    {capture.price ? ` · ${capture.price}` : ""} · {capture.images.length} ảnh SP
                    {(capture.specImages?.length ?? 0) > 0
                      ? ` + ${capture.specImages!.length} ảnh bảng size`
                      : ""}
                  </p>
                  <a href={capture.url} target="_blank" rel="noreferrer" className="block break-all text-xs text-violet-700 underline">
                    {capture.url}
                  </a>
                  {matchProductCapture(sourceUrl, capture.url) === "short" && (
                    <p className="text-xs">Link rút gọn sẽ được giữ nguyên. Hãy xác nhận trang đã đọc là đúng sản phẩm.</p>
                  )}
                  <button
                    type="button"
                    disabled={uploading || uploadingSpec}
                    onClick={() => void applyProductCapture(capture)}
                    className="rounded-lg bg-violet-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    Điền toàn bộ vào form (kèm ảnh bảng size &amp; ghi chú AI)
                  </button>
                </div>
              )}
              {importMessage && <p role="status" className="text-xs text-violet-950">{importMessage}</p>}
            </section>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-sm font-medium text-zinc-700">
                  Tên sản phẩm *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="VD: Váy midi hoa nhí cổ vuông tay bồng dáng xòe"
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-zinc-700">
                  Nhóm hàng *
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ProductCategory)}
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                >
                  <option value="dress">Váy / Đầm</option>
                  <option value="clothing">Quần áo (Áo / Quần / Set)</option>
                  <option value="footwear">Giày dép</option>
                </select>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-zinc-700">
                  Giá bán (Shopee / TikTok)
                </label>
                <input
                  type="text"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  placeholder="VD: 249.000đ"
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                />
              </div>
            </div>

            <div className="rounded-xl border border-violet-200 bg-violet-50/40 p-4 space-y-3">
              <div>
                <label className="mb-1 block text-sm font-semibold text-violet-950">
                  Thông số &amp; Mô tả gốc từ sàn (Source of Truth — Cấm AI suy diễn)
                </label>
                <p className="mb-2 text-xs text-violet-800/80">
                  Dán mô tả sản phẩm / số đo chiều dài–ngực–vai / danh sách phân loại màu từ TikTok Shop hoặc Shopee (và/hoặc upload ảnh chụp bảng size/bảng màu bên dưới).
                </p>
                <textarea
                  rows={3}
                  value={sourceSpecText}
                  onChange={(e) => setSourceSpecText(e.target.value)}
                  placeholder="VD: Màu: Nâu, Be Sáng, Đen, Vàng Bơ | Dài áo 58cm, Ngực 104cm, Kaki 2 lớp có lót, dáng regular vừa người (không phải croptop)..."
                  className="w-full rounded-lg border border-violet-200 bg-white px-3 py-2 text-sm focus:border-violet-600 focus:outline-none"
                />
              </div>

              <div>
                <div className="mb-1.5 text-xs font-semibold text-violet-900">
                  Ảnh chụp bảng size / bảng phân loại màu từ sàn (tùy chọn, tối đa 2 ảnh)
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  {specImageUrls.map((url, idx) => (
                    <div
                      key={url}
                      className="relative h-20 w-20 overflow-hidden rounded-lg border border-violet-200 bg-white"
                    >
                      <img
                        src={url}
                        alt={`Spec ${idx + 1}`}
                        className="h-full w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setSpecImageUrls((prev) =>
                            prev.filter((_, i) => i !== idx)
                          )
                        }
                        className="absolute top-1 right-1 rounded-full bg-zinc-900/75 p-0.5 text-white hover:bg-red-600"
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    </div>
                  ))}
                  {specImageUrls.length < 2 && (
                    <label className="flex h-20 w-36 cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-violet-300 bg-white/80 text-[11px] font-medium text-violet-700 hover:bg-white">
                      {uploadingSpec ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <>
                          <Upload className="mb-1 h-4 w-4" />
                          <span>Upload ảnh bảng size/màu</span>
                        </>
                      )}
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        className="hidden"
                        onChange={(e) => {
                          if (e.target.files?.length)
                            handleSpecImages(e.target.files);
                        }}
                      />
                    </label>
                  )}
                </div>
                {specImageUrls.length < 2 && (
                  <div className="mt-2 flex gap-1.5">
                    <input
                      type="url"
                      value={specImageUrlInput}
                      onChange={(e) => setSpecImageUrlInput(e.target.value)}
                      placeholder="Hoặc dán link ảnh bảng size (https://...) — không cần tải về máy"
                      className="flex-1 rounded-lg border border-violet-200 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      disabled={pullingUrlTarget !== null || !specImageUrlInput.trim()}
                      onClick={() => handlePullImageFromUrl("spec")}
                      className="rounded-lg border border-violet-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-violet-800 hover:bg-violet-50 disabled:opacity-50"
                    >
                      {pullingUrlTarget === "spec" ? "Đang kéo..." : "Lấy ảnh từ link"}
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-zinc-700">
                Ghi chú riêng cho chiến dịch (tùy chọn)
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="VD: Nhấn mạnh phần lót trong mềm, phối style đi cafe mùa thu..."
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-zinc-700">
                Ảnh sản phẩm gốc (tối đa 3 ảnh — nên có mặt trước &amp; cận họa tiết) *
              </label>
              <div className="flex flex-wrap items-center gap-3">
                {imageUrls.map((url, idx) => (
                  <div
                    key={url}
                    className="relative h-28 w-24 overflow-hidden rounded-xl border border-zinc-200"
                  >
                    <img
                      src={url}
                      alt={`Product ${idx + 1}`}
                      className="h-full w-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setImageUrls((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="absolute top-1 right-1 rounded-full bg-zinc-900/75 p-1 text-white hover:bg-red-600"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}

                {imageUrls.length < 3 && (
                  <label className="flex h-28 w-32 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-zinc-300 bg-zinc-50 text-xs text-zinc-600 hover:border-zinc-400 hover:bg-zinc-100">
                    {uploading ? (
                      <Loader2 className="h-5 w-5 animate-spin text-zinc-500" />
                    ) : (
                      <>
                        <Upload className="mb-1 h-5 w-5 text-zinc-400" />
                        <span>Upload / Ctrl+V</span>
                      </>
                    )}
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      className="hidden"
                      onChange={(e) => {
                        if (e.target.files?.length) {
                          handleProductImages(e.target.files);
                        }
                      }}
                    />
                  </label>
                )}
              </div>
              {imageUrls.length < 3 && (
                <div className="mt-2.5 flex gap-2">
                  <input
                    type="url"
                    value={productImageUrlInput}
                    onChange={(e) => setProductImageUrlInput(e.target.value)}
                    placeholder="Hoặc dán link ảnh sản phẩm (https://..., nhiều link cách nhau bằng dấu cách) — tự kéo lên R2"
                    className="flex-1 rounded-lg border border-zinc-300 px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    disabled={pullingUrlTarget !== null || !productImageUrlInput.trim()}
                    onClick={() => handlePullImageFromUrl("product")}
                    className="rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-1.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-100 disabled:opacity-50"
                  >
                    {pullingUrlTarget === "product" ? "Đang kéo..." : "Lấy ảnh từ link"}
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="rounded-xl border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={submitting || importing || uploading || uploadingSpec || imageUrls.length === 0}
                className="inline-flex items-center gap-2 rounded-xl border border-violet-300 bg-white px-4 py-2 text-sm font-semibold text-violet-700 hover:bg-violet-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting && !autopilotStep ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Đang phân tích (Agent 02)...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    <span>Lưu &amp; Phân tích (Thường)</span>
                  </>
                )}
              </button>
              <button
                type="button"
                disabled={submitting || importing || uploading || uploadingSpec || imageUrls.length === 0 || !koc}
                onClick={handleCreateProductAutopilot}
                title="Tự phân tích SP + duyệt Spec + chọn Concept #1, Background & BGM → sinh sẵn Brief nháp tại Tab 2 để bạn kiểm tra & duyệt"
                className="btn-ai-magic inline-flex items-center gap-2 rounded-xl px-5 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
              >
                {autopilotStep ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>{autopilotStep}</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    <span>Tạo &amp; Chạy nhanh (Autopilot)</span>
                  </>
                )}
              </button>
            </div>
          </fieldset>
        </form>
      )}

      {/* Product Grid */}
      {loading ? (
        <div className="flex items-center justify-center py-20 text-sm text-zinc-500">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Đang tải thư viện sản phẩm...
        </div>
      ) : products.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-300 bg-white py-16 text-center">
          <Film className="mx-auto mb-3 h-8 w-8 text-zinc-400" />
          <p className="text-sm font-medium text-zinc-800">
            Chưa có sản phẩm nào trong Studio
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Bấm &ldquo;Thêm sản phẩm mới&rdquo; để bắt đầu quy trình tạo video thời trang tự động.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {products.map((p) => (
              <div
                key={p.id}
                className="group flex flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-xs transition-shadow hover:shadow-md"
              >
                <div className="relative aspect-[4/3] overflow-hidden bg-zinc-100">
                  {(p.imageUrls[0] || p.analysis?.decorConfig?.flowerRefImageUrl) && (
                    <button
                      type="button"
                      onClick={() =>
                        setLightboxImage({
                          url:
                            p.imageUrls[0] ||
                            p.analysis?.decorConfig?.flowerRefImageUrl ||
                            "",
                          title: p.name,
                        })
                      }
                      title="Bấm để phóng to ảnh"
                      className="block h-full w-full cursor-zoom-in text-left"
                    >
                      <img
                        src={
                          p.imageUrls[0] ||
                          p.analysis?.decorConfig?.flowerRefImageUrl ||
                          ""
                        }
                        alt={p.name}
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                      <span className="pointer-events-none absolute bottom-2.5 left-2.5 inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-medium text-white opacity-0 transition-opacity group-hover:opacity-100">
                        <ZoomIn className="h-3 w-3" />
                        Phóng to
                      </span>
                    </button>
                  )}
                  <span
                    className={`absolute top-2.5 left-2.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium text-white ${
                      p.category === "home_decor" && !p.specApproved
                        ? "bg-amber-600/90"
                        : "bg-zinc-900/80"
                    }`}
                  >
                    {p.category === "home_decor"
                      ? !p.specApproved
                        ? "Nháp · Decor / Cắm hoa"
                        : "Decor / Cắm hoa"
                      : p.category === "dress"
                        ? "Váy / Đầm"
                        : p.category === "footwear"
                          ? "Giày dép"
                          : "Quần áo"}
                  </span>
                  {p.campaignCompleted && (
                    <span className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 rounded-full bg-emerald-600/95 px-2 py-0.5 text-[10px] font-semibold text-white shadow-xs">
                      <CheckCircle2 className="h-3 w-3" />
                      Hoàn thành
                    </span>
                  )}
                  {p.price && (
                    <span className="absolute right-2.5 bottom-2.5 rounded-lg bg-white/95 px-2.5 py-1 text-xs font-bold text-zinc-900 shadow-xs">
                      {p.price}
                    </span>
                  )}
                </div>

                <div className="flex flex-1 flex-col p-4">
                  <h3 className="line-clamp-2 text-sm font-semibold text-zinc-900">
                    {p.name}
                  </h3>

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {p.analysis && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                        <CheckCircle2 className="h-3 w-3" />
                        Agent 02
                      </span>
                    )}
                    {p.briefCount > 0 && (
                      <span className="rounded-md bg-violet-50 px-2 py-0.5 text-[11px] font-medium text-violet-700">
                        {p.briefCount} Brief
                      </span>
                    )}
                    {p.hasMasterTryOn && (
                      <span className="rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">
                        Try-on
                      </span>
                    )}
                    {p.doneSceneVideos > 0 && (
                      <span className="rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                        {p.doneSceneVideos} clip
                      </span>
                    )}
                    {p.hasFinalMp4 && (
                      <span className="rounded-md bg-zinc-900 px-2 py-0.5 text-[11px] font-medium text-white">
                        MP4 9:16
                      </span>
                    )}
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-zinc-100 pt-3">
                    <Link
                      href={`/studio/${p.id}?from=dashboard`}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-violet-600 px-3 py-2 text-xs font-semibold text-white shadow-xs hover:bg-violet-700"
                    >
                      <span>Mở Studio</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                    <button
                      type="button"
                      disabled={deletingId === p.id}
                      onClick={() => handleDeleteProduct(p.id)}
                      title="Xóa sản phẩm & giải phóng dung lượng Blob"
                      className="rounded-lg border border-zinc-200 p-2 text-zinc-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                    >
                      {deletingId === p.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Trash2 className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {totalProductsCount > DASHBOARD_INITIAL_LIMIT && (
            <button
              type="button"
              disabled={loadingAllProducts}
              onClick={() => void handleToggleShowAllProducts()}
              className="flex w-full items-center justify-between rounded-2xl border border-dashed border-violet-300 bg-violet-50/60 px-5 py-4 text-left transition hover:border-violet-400 hover:bg-violet-100/70 disabled:opacity-60"
            >
              <div>
                <p className="text-sm font-semibold text-violet-950">
                  {showingAllProducts
                    ? `Đang hiển thị tất cả ${products.length} chiến dịch chưa hoàn thành`
                    : `Xem tất cả chiến dịch chưa hoàn thành (${totalProductsCount})`}
                </p>
                <p className="mt-0.5 text-xs text-violet-700/90">
                  {showingAllProducts
                    ? `Bấm để thu gọn lại ${DASHBOARD_INITIAL_LIMIT} chiến dịch chưa hoàn thành gần nhất`
                    : `Đang hiển thị ${products.length} chiến dịch chưa hoàn thành · Còn ${Math.max(0, totalProductsCount - products.length)} chiến dịch đang ẩn (xem chiến dịch đã hoàn tất tại Thư viện nội dung)`}
                </p>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-semibold text-violet-700 shadow-xs ring-1 ring-violet-200">
                {loadingAllProducts ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Đang tải...</span>
                  </>
                ) : showingAllProducts ? (
                  <span>Thu gọn ({DASHBOARD_INITIAL_LIMIT})</span>
                ) : (
                  <>
                    <span>Xem tất cả</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </>
                )}
              </span>
            </button>
          )}
        </div>
      )}

      <DecorBuilderModal
        open={showDecorModal}
        onClose={() => setShowDecorModal(false)}
        onDraftSaved={() => void loadDashboard()}
      />

      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
          onClick={() => setLightboxImage(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxImage(null)}
            aria-label="Đóng ảnh phóng to"
            className="absolute top-4 right-4 rounded-full bg-white/15 p-2 text-white transition hover:bg-white/25"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={lightboxImage.url}
            alt={lightboxImage.title}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[85vh] max-w-[92vw] rounded-2xl object-contain shadow-2xl"
          />
          <p className="mt-3 max-w-xl truncate rounded-full bg-black/60 px-4 py-1.5 text-xs font-medium text-white">
            {lightboxImage.title}
          </p>
        </div>
      )}
    </div>
  );
}

