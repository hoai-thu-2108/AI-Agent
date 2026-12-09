"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Plus,
  Upload,
  Trash2,
  ArrowRight,
  Loader2,
  Sparkles,
  UserCheck,
  AlertTriangle,
  Film,
  CheckCircle2,
  X,
  HardDrive,
  ShieldAlert,
} from "lucide-react";
import { cn, uploadFileToServer } from "@/lib/utils";
import {
  inferProductCategory,
  matchProductCapture,
  productCaptureKey,
  productCaptureSchema,
  type ProductCapture,
} from "@/lib/product-capture";
import type { KocProfile, Product } from "@/db/schema";
import type { ProductCategory } from "@/types/agent";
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
  const [loading, setLoading] = useState(true);
  const [products, setProducts] = useState<DashboardProduct[]>([]);
  const [koc, setKoc] = useState<KocProfile | null>(null);
  const [storageUsage, setStorageUsage] = useState<StorageUsageReport | null>(
    null
  );
  const [error, setError] = useState<string | null>(null);

  // Create form state
  const [showForm, setShowForm] = useState(false);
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
  const [capture, setCapture] = useState<ProductCapture | null>(null);
  const [importing, setImporting] = useState(false);
  const [importMessage, setImportMessage] = useState("");
  const [deletingId, setDeletingId] = useState<number | null>(null);

  async function loadDashboard() {
    setLoading(true);
    setError(null);
    try {
      const [pRes, kRes, uRes] = await Promise.all([
        fetch("/api/products"),
        fetch("/api/koc"),
        fetch("/api/storage/usage"),
      ]);
      const pData = (await pRes.json()) as {
        products?: DashboardProduct[];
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
      setProducts(pData.products ?? []);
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

  useEffect(() => {
    loadDashboard();
  }, []);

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
      const urls = imported.flatMap((result) => result.status === "fulfilled" ? [result.value] : []);
      const failed = imported.find((result) => result.status === "rejected");
      setImageUrls((previous) => [...previous, ...urls]);
      setName(listing.name);
      if (listing.price) setPrice(listing.price);
      if (listing.description) setSourceSpecText(listing.description);
      const inferred = inferProductCategory(listing.name);
      if (inferred) setCategory(inferred);
      if (!sourceUrl.trim()) setSourceUrl(listing.url);
      setCapture(null);
      setImportMessage(failed
        ? `Đã điền thông tin. Có ảnh tải lên thất bại: ${failed.reason instanceof Error ? failed.reason.message : "hãy tải ảnh thủ công."}`
        : imageUrls.length + urls.length > 0
          ? "Đã điền thông tin sản phẩm. Kiểm tra lại trước khi lưu."
          : "Đã điền thông tin sản phẩm. Hãy tải lên ít nhất một ảnh để phân tích.");
    } finally {
      setImporting(false);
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
      fetch("/api/storage/usage")
        .then((r) => r.json())
        .then((u: { usage?: StorageUsageReport | null }) =>
          setStorageUsage(u.usage ?? null)
        )
        .catch(() => {});
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi xóa sản phẩm.");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Cloudflare R2 10GB Free-Tier Quota Alert (Sidebar always shows live meter; main banner expands on warning/block) */}
      {!loading &&
        storageUsage?.provider === "r2" &&
        storageUsage.status !== "ok" && (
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
                : "GẦN ĐẦY (>= 8GB)"}
            </span>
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
                onClick={() => setShowForm((v) => !v)}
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
                {products.length}
              </div>
            </div>
            <div className="rounded-2xl border border-amber-100 bg-amber-50/50 p-3.5">
              <div className="text-[11px] font-medium text-amber-800">
                Chờ phê duyệt
              </div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-amber-600">
                {products.filter((p) => p.needsApproval).length}
              </div>
            </div>
            <div className="rounded-2xl border border-rose-100 bg-rose-50/50 p-3.5">
              <div className="text-[11px] font-medium text-rose-800">
                Đang render / Lỗi
              </div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-rose-600">
                {products.reduce(
                  (acc, p) =>
                    acc + (p.renderingCount ?? 0) + (p.failedCount ?? 0),
                  0
                )}
              </div>
            </div>
            <div className="rounded-2xl border border-emerald-100 bg-emerald-50/60 p-3.5">
              <div className="text-[11px] font-medium text-emerald-800">
                MP4 9:16 hoàn tất
              </div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-emerald-600">
                {products.filter((p) => p.hasFinalMp4).length}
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

      {/* New Product Form */}
      {showForm && (
        <form
          onSubmit={handleCreateProduct}
          className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm space-y-5"
        >
          <div className="flex items-center gap-2 text-base font-semibold text-zinc-900">
            <Sparkles className="h-4 w-4 text-violet-600" />
            <span>Tạo sản phẩm &amp; Chạy Agent 02 (Phân tích Vision tự động)</span>
          </div>

          <fieldset disabled={importing || submitting} className="space-y-5">
          <section className="space-y-2 rounded-xl border border-violet-200 bg-violet-50/40 p-4">
            <label htmlFor="campaign-source-url" className="block text-sm font-semibold text-violet-950">
              Link sản phẩm gốc (tùy chọn)
            </label>
            <input
              id="campaign-source-url"
              type="url"
              value={sourceUrl}
              onChange={(e) => {
                setSourceUrl(e.target.value);
                setCapture(null);
                setImportMessage("");
              }}
              placeholder="Link Shopee, TikTok Shop hoặc Facebook Marketplace"
              className="w-full rounded-lg border border-violet-200 bg-white px-3 py-2 text-sm"
            />
            <p className="text-xs text-violet-950">
              Trên tab sản phẩm đã mở, bấm tiện ích Xu Studio để gửi dữ liệu về Dashboard.
            </p>
            <button type="button" onClick={readProductCapture} className="rounded-lg border border-violet-300 bg-white px-3 py-2 text-xs font-semibold text-violet-950">
              {importing ? "Đang nhập sản phẩm…" : "Đọc dữ liệu đã gửi"}
            </button>
            {capture && (
              <div className="space-y-1 text-sm text-zinc-800">
                <p>{capture.name}{capture.price ? ` · ${capture.price}` : ""} · {capture.images.length} ảnh</p>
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
                  Điền vào form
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
                      <span>Upload ảnh</span>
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
          </div>

          <div className="flex justify-end gap-2 pt-2">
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
              className="btn-ai-magic inline-flex items-center gap-2 rounded-xl px-5 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Đang chạy Agent 02 phân tích...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  <span>Lưu &amp; Phân tích ngay</span>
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
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {products.map((p) => (
            <div
              key={p.id}
              className="group flex flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-xs transition-shadow hover:shadow-md"
            >
              <div className="relative aspect-[4/3] overflow-hidden bg-zinc-100">
                {p.imageUrls[0] && (
                  <img
                    src={p.imageUrls[0]}
                    alt={p.name}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                )}
                <span className="absolute top-2.5 left-2.5 rounded-full bg-zinc-900/80 px-2.5 py-0.5 text-[11px] font-medium text-white">
                  {p.category === "dress"
                    ? "Váy / Đầm"
                    : p.category === "footwear"
                      ? "Giày dép"
                      : "Quần áo"}
                </span>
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
                    href={`/studio/${p.id}`}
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
      )}
    </div>
  );
}

