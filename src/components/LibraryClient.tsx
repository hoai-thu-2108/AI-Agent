"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  ClipboardCopy,
  Download,
  Film,
  FolderCheck,
  HardDrive,
  Loader2,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import { buildMediaDownloadUrl, copyToClipboard } from "@/lib/utils";
import type { SocialPost } from "@/db/schema";
import type { StorageUsageReport } from "@/lib/storage";

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024)
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

interface LibraryItem {
  productId: number;
  productName: string;
  category: string;
  price: string | null;
  thumbnailUrl: string | null;
  briefId: number | null;
  aestheticStyle: string | null;
  finalMp4Url: string | null;
  voiceoverAudioUrl: string | null;
  readySceneCount: number;
  rawCleanupCount?: number;
  sceneVideoUrls: Array<{ sceneNumber: number; videoUrl: string }>;
  socialPost: SocialPost | null;
  createdAt: string;
}

interface CleanupSummary {
  usage: StorageUsageReport | null;
  shouldSuggestCleanup: boolean;
  totalRawFiles: number;
  candidateCount: number;
}

export function LibraryClient() {
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "ready_mp4" | "has_social">("all");
  const [toast, setToast] = useState<string | null>(null);
  const [deletingBriefId, setDeletingBriefId] = useState<number | null>(null);
  const [cleaningBriefId, setCleaningBriefId] = useState<number | "all" | null>(
    null
  );
  const [cleanupSummary, setCleanupSummary] = useState<CleanupSummary | null>(
    null
  );

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 2800);
  }

  async function refreshLibraryAndCleanup() {
    try {
      const [libRes, cleanRes] = await Promise.all([
        fetch("/api/library"),
        fetch("/api/storage/cleanup"),
      ]);
      const libData = (await libRes.json()) as { items?: LibraryItem[] };
      setItems(libData.items ?? []);
      if (cleanRes.ok) {
        const cleanData = (await cleanRes.json()) as {
          usage?: StorageUsageReport | null;
          shouldSuggestCleanup?: boolean;
          totalRawFiles?: number;
          candidates?: unknown[];
        };
        setCleanupSummary({
          usage: cleanData.usage ?? null,
          shouldSuggestCleanup: Boolean(cleanData.shouldSuggestCleanup),
          totalRawFiles: cleanData.totalRawFiles ?? 0,
          candidateCount: Array.isArray(cleanData.candidates)
            ? cleanData.candidates.length
            : 0,
        });
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refreshLibraryAndCleanup();
  }, []);

  async function handleCleanRawFiles(briefId?: number) {
    const confirmMsg = briefId
      ? "Dọn các file thô (clip MP4 từng cảnh & lịch sử ảnh try-on cũ) trên R2 cho chiến dịch này? Video MP4 hoàn chỉnh, ảnh sản phẩm & caption vẫn được giữ nguyên."
      : `Dọn toàn bộ ${cleanupSummary?.totalRawFiles ?? 0} file thô của ${cleanupSummary?.candidateCount ?? 0} chiến dịch đã có MP4 hoàn chỉnh? Video MP4 cuối, ảnh sản phẩm & caption vẫn được giữ nguyên.`;
    if (!confirm(confirmMsg)) return;

    setCleaningBriefId(briefId ?? "all");
    try {
      const res = await fetch("/api/storage/cleanup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(briefId ? { briefIds: [briefId] } : {}),
      });
      const data = (await res.json()) as {
        cleanedBriefCount?: number;
        deletedFileCount?: number;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Dọn file thô thất bại.");
      await refreshLibraryAndCleanup();
      showToast(
        `Đã dọn ${data.deletedFileCount ?? 0} file thô (${data.cleanedBriefCount ?? 0} chiến dịch) khỏi R2!`
      );
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Dọn file thô thất bại.");
    } finally {
      setCleaningBriefId(null);
    }
  }

  async function handleDeleteFinalMp4(briefId: number) {
    if (!confirm("Xóa file MP4 hoàn chỉnh trên Cloud R2 để giải phóng dung lượng?")) {
      return;
    }
    setDeletingBriefId(briefId);
    try {
      const res = await fetch("/api/producer/final", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ briefId }),
      });
      if (!res.ok) throw new Error("Xóa MP4 thất bại.");
      setItems((prev) =>
        prev.map((it) =>
          it.briefId === briefId ? { ...it, finalMp4Url: null } : it
        )
      );
      showToast("Đã xóa MP4 khỏi Cloudflare R2!");
    } finally {
      setDeletingBriefId(null);
    }
  }

  const filtered = items.filter((it) => {
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      const matchName = it.productName.toLowerCase().includes(q);
      const matchStyle = (it.aestheticStyle || "").toLowerCase().includes(q);
      if (!matchName && !matchStyle) return false;
    }
    if (filter === "ready_mp4") return Boolean(it.finalMp4Url);
    if (filter === "has_social") return Boolean(it.socialPost);
    return true;
  });

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-sm text-zinc-500">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Đang tải Thư viện xuất bản...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {toast && (
        <div className="fixed right-5 bottom-5 z-50 flex items-center gap-2 rounded-xl bg-zinc-900 px-4 py-3 text-xs font-medium text-white shadow-lg">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          <span>{toast}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-zinc-900">
            <FolderCheck className="h-6 w-6 text-zinc-900" />
            Thư viện Xuất bản (Video MP4 &amp; Content MXH)
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            Gom toàn bộ video MP4 9:16 và caption TikTok/Facebook đã tạo để tải nhanh về đăng bài hoặc dọn dẹp dung lượng R2.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm sản phẩm, phong cách..."
              className="w-56 rounded-xl border border-stone-200 bg-white py-2 pr-3 pl-8 text-xs focus:border-zinc-900 focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white p-1 text-xs">
          {[
            { id: "all" as const, label: `Tất cả (${items.length})` },
            {
              id: "ready_mp4" as const,
              label: `Có MP4 (${items.filter((i) => i.finalMp4Url).length})`,
            },
            {
              id: "has_social" as const,
              label: `Có Caption (${items.filter((i) => i.socialPost).length})`,
            },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${
                filter === tab.id
                  ? "bg-zinc-900 text-white"
                  : "text-zinc-600 hover:bg-zinc-100"
              }`}
            >
              {tab.label}
            </button>
          ))}
          </div>
        </div>
      </div>

      {cleanupSummary &&
        (cleanupSummary.shouldSuggestCleanup ||
          cleanupSummary.totalRawFiles > 0) && (
          <div
            className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border px-5 py-4 ${
              cleanupSummary.shouldSuggestCleanup
                ? "border-amber-300 bg-amber-50"
                : "border-zinc-200 bg-white"
            }`}
          >
            <div className="flex items-start gap-3">
              <HardDrive
                className={`mt-0.5 h-5 w-5 shrink-0 ${
                  cleanupSummary.shouldSuggestCleanup
                    ? "text-amber-600"
                    : "text-violet-600"
                }`}
              />
              <div className="space-y-0.5 text-xs">
                <div className="font-bold text-zinc-900">
                  R2 Cleanup Advisor (0 token)
                  {cleanupSummary.usage && (
                    <span className="ml-2 font-medium text-zinc-600">
                      · Đang dùng {formatBytes(cleanupSummary.usage.usedBytes)} / 9.00 GB
                    </span>
                  )}
                </div>
                <p className="text-zinc-600">
                  {cleanupSummary.totalRawFiles > 0 ? (
                    <>
                      Có <strong>{cleanupSummary.totalRawFiles} file thô</strong>{" "}
                      (clip cảnh MP4 + lịch sử try-on cũ) từ{" "}
                      <strong>{cleanupSummary.candidateCount} chiến dịch</strong>{" "}
                      đã có MP4 hoàn chỉnh. Dọn file thô sẽ giữ nguyên video MP4
                      cuối, ảnh sản phẩm, ảnh góc &amp; caption.
                    </>
                  ) : (
                    "R2 đã vượt 7.5 GB nhưng không còn file thô thừa. Bạn có thể xóa bớt MP4 cuối của các chiến dịch đã đăng xong."
                  )}
                </p>
              </div>
            </div>

            {cleanupSummary.totalRawFiles > 0 && (
              <button
                type="button"
                disabled={cleaningBriefId !== null}
                onClick={() => handleCleanRawFiles()}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white transition-colors disabled:opacity-60 ${
                  cleanupSummary.shouldSuggestCleanup
                    ? "bg-amber-600 hover:bg-amber-700"
                    : "bg-zinc-900 hover:bg-zinc-800"
                }`}
              >
                {cleaningBriefId === "all" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                <span>
                  Dọn tất cả file thô ({cleanupSummary.totalRawFiles} file)
                </span>
              </button>
            )}
          </div>
        )}

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-300 bg-white py-16 text-center text-sm text-zinc-500">
          <Film className="mx-auto mb-2 h-8 w-8 text-zinc-400" />
          Chưa có nội dung phù hợp với bộ lọc này.
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((item) => {
            const fullTiktok = item.socialPost
              ? `${item.socialPost.tiktokHook}\n\n${item.socialPost.tiktokCaption}\n\n${item.socialPost.tiktokCta}\n\n${item.socialPost.tiktokHashtags.join(" ")}`
              : null;

            return (
              <div
                key={item.productId}
                className="grid gap-4 rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs lg:grid-cols-12"
              >
                <div className="flex items-start gap-4 lg:col-span-5">
                  {item.thumbnailUrl ? (
                    <img
                      src={item.thumbnailUrl}
                      alt={item.productName}
                      className="h-24 w-20 shrink-0 rounded-xl border border-zinc-200 object-cover"
                    />
                  ) : (
                    <div className="flex h-24 w-20 shrink-0 items-center justify-center rounded-xl bg-zinc-100 text-zinc-400">
                      <Film className="h-5 w-5" />
                    </div>
                  )}
                  <div className="min-w-0 space-y-1.5">
                    <h3 className="line-clamp-2 text-sm font-bold text-zinc-900">
                      {item.productName}
                    </h3>
                    <div className="flex flex-wrap gap-1.5 text-[11px]">
                      {item.price && (
                        <span className="rounded bg-zinc-100 px-2 py-0.5 font-semibold text-zinc-800">
                          {item.price}
                        </span>
                      )}
                      {item.aestheticStyle && (
                        <span className="rounded bg-violet-50 px-2 py-0.5 font-medium text-violet-700">
                          {item.aestheticStyle}
                        </span>
                      )}
                      <span className="rounded bg-zinc-100 px-2 py-0.5 text-zinc-600">
                        {item.readySceneCount} clip cảnh
                      </span>
                    </div>
                    <Link
                      href={`/studio/${item.productId}?from=library`}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-violet-700 hover:underline"
                    >
                      <span>Mở Studio</span>
                      <ArrowRight className="h-3 w-3" />
                    </Link>
                  </div>
                </div>

                {/* Actions: Video & Captions */}
                <div className="flex flex-wrap items-center gap-2 lg:col-span-7 lg:justify-end">
                  {item.finalMp4Url ? (
                    <>
                      <a
                        href={buildMediaDownloadUrl(
                          item.finalMp4Url,
                          `${item.productName.slice(0, 30)}-9x16.mp4`
                        )}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Tải MP4 9:16</span>
                      </a>
                      {item.briefId && (item.rawCleanupCount ?? 0) > 0 && (
                        <button
                          type="button"
                          disabled={cleaningBriefId !== null}
                          onClick={() => handleCleanRawFiles(item.briefId!)}
                          title="Xóa clip cảnh MP4 thô & lịch sử try-on cũ trên R2, giữ nguyên MP4 cuối & caption"
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-xs font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-60"
                        >
                          {cleaningBriefId === item.briefId ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <HardDrive className="h-3.5 w-3.5" />
                          )}
                          <span>Dọn {item.rawCleanupCount} file thô</span>
                        </button>
                      )}
                      {item.briefId && (
                        <button
                          type="button"
                          disabled={deletingBriefId === item.briefId}
                          onClick={() => handleDeleteFinalMp4(item.briefId!)}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-2 text-xs font-medium text-red-700 hover:bg-red-100"
                        >
                          {deletingBriefId === item.briefId ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                          <span>Xóa MP4</span>
                        </button>
                      )}
                    </>
                  ) : (
                    <span className="rounded-lg border border-dashed border-zinc-200 px-3 py-2 text-xs text-zinc-400">
                      Chưa ghép MP4
                    </span>
                  )}

                  {fullTiktok && (
                    <button
                      type="button"
                      onClick={async () => {
                        await copyToClipboard(fullTiktok);
                        showToast("Đã copy Caption TikTok!");
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50"
                    >
                      <ClipboardCopy className="h-3.5 w-3.5" />
                      <span>Copy TikTok</span>
                    </button>
                  )}

                  {item.socialPost && (
                    <button
                      type="button"
                      onClick={async () => {
                        await copyToClipboard(
                          `${item.socialPost!.facebookPost}\n\n---\nComment gắn link:\n${item.socialPost!.facebookFirstComment}`
                        );
                        showToast("Đã copy Bài viết + Comment Facebook!");
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-medium text-blue-800 hover:bg-blue-100"
                    >
                      <ClipboardCopy className="h-3.5 w-3.5" />
                      <span>Copy Facebook</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

