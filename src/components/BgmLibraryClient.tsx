"use client";

import { useEffect, useRef, useState } from "react";
import {
  Loader2,
  Music2,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Zap,
} from "lucide-react";
import type { BgmTrackItem } from "@/types/agent";

const PLAYBOOK_LABELS: Record<string, string> = {
  pijama_transform: "Biến hình Pijama",
  multi_ootd: "1 Món × Nhiều Look",
  street_visual_vibe: "Street / Cool Chic",
  voice_review_detail: "Review Voiceover",
  anti_hype_scoring: "Chấm điểm Váy Tiệc",
  shoe_cafe_pov: "Giày Cafe POV",
};

export function BgmLibraryClient() {
  const [tracks, setTracks] = useState<BgmTrackItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filterPlaybook, setFilterPlaybook] = useState<string>("all");
  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [analyzingId, setAnalyzingId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  async function loadTracks() {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/bgm");
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Không tải được kho nhạc BGM.");
      setTracks(Array.isArray(data.tracks) ? data.tracks : []);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Lỗi tải kho nhạc BGM.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadTracks();
  }, []);

  async function handleUploadFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    setUploading(true);
    setErrorMsg(null);
    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const baseName = file.name.replace(/\.[^.]+$/, "").trim() || `Track ${Date.now()}`;
        setUploadStatus(`(${i + 1}/${files.length}) Đang tải "${baseName}" lên R2...`);

        const fd = new FormData();
        fd.append("file", file);
        fd.append("folder", "bgm");
        const upRes = await fetch("/api/upload", { method: "POST", body: fd });
        const upData = await upRes.json();
        if (!upRes.ok || !upData?.url) {
          throw new Error(upData?.error || `Upload thất bại: ${file.name}`);
        }

        const createRes = await fetch("/api/bgm", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: baseName,
            audioUrl: upData.url,
            moodTag: "Đang phân tích...",
          }),
        });
        const createData = await createRes.json();
        if (!createRes.ok || !createData?.track?.id) {
          throw new Error(createData?.error || "Không lưu được bài nhạc vào DB.");
        }

        setUploadStatus(
          `(${i + 1}/${files.length}) AI đang nghe & phân tích 1 lần "${baseName}"...`
        );
        await fetch("/api/bgm/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: createData.track.id }),
        }).catch(() => {});
      }
      setUploadStatus("Đã tải lên & phân tích xong!");
      await loadTracks();
      setTimeout(() => setUploadStatus(null), 3000);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Upload nhạc thất bại.");
      setUploadStatus(null);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleAnalyzeTrack(id: number) {
    setAnalyzingId(id);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/bgm/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      const data = await res.json();
      if (!res.ok || !data?.track) {
        throw new Error(data?.error || "Phân tích thất bại.");
      }
      setTracks((prev) => prev.map((t) => (t.id === id ? data.track : t)));
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Lỗi phân tích AI.");
    } finally {
      setAnalyzingId(null);
    }
  }

  async function handleDeleteTrack(id: number, title: string) {
    if (!window.confirm(`Xóa bài nhạc "${title}" khỏi Kho R2?`)) return;
    setDeletingId(id);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/bgm?id=${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Xóa thất bại.");
      setTracks((prev) => prev.filter((t) => t.id !== id));
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Không xóa được bài nhạc.");
    } finally {
      setDeletingId(null);
    }
  }

  const filtered = tracks.filter((t) => {
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      t.title.toLowerCase().includes(q) ||
      (t.moodTag || "").toLowerCase().includes(q) ||
      (t.beatMapJson?.genre || "").toLowerCase().includes(q) ||
      (t.beatMapJson?.aiSummaryVi || "").toLowerCase().includes(q);
    const matchesPlaybook =
      filterPlaybook === "all" ||
      (t.beatMapJson?.recommendedPlaybooks || []).includes(filterPlaybook);
    return matchesSearch && matchesPlaybook;
  });

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header + Upload */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-purple-200/70 bg-white/90 p-5 shadow-sm">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <Music2 className="h-5 w-5 text-violet-600" />
            Thư viện Nhạc BGM (Cloudflare R2)
          </h1>
          <p className="mt-1 text-xs text-slate-600">
            Mỗi bài nhạc tải lên được AI phân tích <strong>đúng 1 lần</strong> (BPM, Beat-Drop, Mood, Playbook phù hợp) để Agent 06 tự chọn bài khớp nhất trong &lt;50ms.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/mpeg,audio/mp3,audio/wav,audio/mp4,.mp3,.m4a,.wav"
            multiple
            className="hidden"
            onChange={(e) => void handleUploadFiles(e.target.files)}
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:brightness-110 disabled:opacity-60"
          >
            {uploading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{uploadStatus || "Đang xử lý..."}</span>
              </>
            ) : (
              <>
                <Upload className="h-4 w-4" />
                <span>Tải lên .mp3 (+ AI Phân tích)</span>
              </>
            )}
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          {errorMsg}
        </div>
      )}

      {/* Filter bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm theo tên bài, mood, thể loại..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs text-slate-800 outline-none focus:border-violet-400"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setFilterPlaybook("all")}
            className={`rounded-full px-3 py-1 text-[11px] font-medium transition ${
              filterPlaybook === "all"
                ? "bg-violet-600 text-white"
                : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
            }`}
          >
            Tất cả ({tracks.length})
          </button>
          {Object.entries(PLAYBOOK_LABELS).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilterPlaybook(id)}
              className={`rounded-full px-3 py-1 text-[11px] font-medium transition ${
                filterPlaybook === id
                  ? "bg-violet-600 text-white"
                  : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Track List */}
      {loading ? (
        <div className="flex items-center justify-center py-16 text-sm text-slate-500">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-violet-500" />
          Đang tải thư viện nhạc BGM...
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white/70 p-12 text-center text-xs text-slate-500">
          Chưa có bài nhạc phù hợp. Hãy bấm <strong>Tải lên .mp3</strong> để bổ sung kho nhạc cho Agent 06!
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((t) => {
            const bm = t.beatMapJson;
            const playbooks = bm?.recommendedPlaybooks || [];
            return (
              <div
                key={t.id}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-purple-100 bg-white p-4 shadow-sm"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-slate-900">{t.title}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="rounded-full bg-violet-100 px-2 py-0.5 font-semibold text-violet-700">
                          {t.moodTag}
                        </span>
                        {t.bpm && (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                            {t.bpm} BPM
                          </span>
                        )}
                        {bm?.beatDropSec ? (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-800">
                            <Zap className="h-3 w-3" />
                            Drop {bm.beatDropSec}s
                          </span>
                        ) : null}
                        {bm?.genre && (
                          <span className="rounded-full bg-fuchsia-50 px-2 py-0.5 text-fuchsia-700">
                            {bm.genre}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        title="AI phân tích lại đặc trưng âm thanh"
                        disabled={analyzingId === t.id}
                        onClick={() => void handleAnalyzeTrack(t.id)}
                        className="rounded-lg border border-violet-200 bg-violet-50 px-2 py-1 text-[11px] font-medium text-violet-700 hover:bg-violet-100 disabled:opacity-50"
                      >
                        {analyzingId === t.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <span className="inline-flex items-center gap-1">
                            <Sparkles className="h-3 w-3" />
                            AI Tag
                          </span>
                        )}
                      </button>
                      <button
                        type="button"
                        title="Xóa bài nhạc"
                        disabled={deletingId === t.id}
                        onClick={() => void handleDeleteTrack(t.id, t.title)}
                        className="rounded-lg border border-rose-200 bg-rose-50 p-1.5 text-rose-600 hover:bg-rose-100 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {bm?.aiSummaryVi && (
                    <p className="text-[11px] leading-relaxed text-slate-600">
                      {bm.aiSummaryVi}
                    </p>
                  )}

                  {playbooks.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {playbooks.map((pb) => (
                        <span
                          key={pb}
                          className="rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700"
                        >
                          ✓ {PLAYBOOK_LABELS[pb] || pb}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <audio controls preload="none" src={t.audioUrl} className="h-9 w-full" />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

