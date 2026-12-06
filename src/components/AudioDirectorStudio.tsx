"use client";

import { useEffect, useState } from "react";
import {
  Activity,
  Download,
  Loader2,
  Mic,
  Music,
  Scissors,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
} from "lucide-react";
import { uploadFileToServer } from "@/lib/utils";
import {
  analyzeAudioBeatMap,
  rebuildCutsForBeatDrop,
} from "@/lib/video/audio-analyzer";
import {
  extractAudioFromVideoFile,
  trimAudioChorus,
} from "@/lib/video/ffmpeg-pipeline";
import type { VideoAsset } from "@/db/schema";
import type {
  AudioBeatMap,
  AudioMasterConfig,
  AutoEditSfxMode,
  BgmTrackItem,
} from "@/types/agent";

const MOOD_TAGS = [
  "Beat-Drop OOTD",
  "Ballad Xoay Váy",
  "R&B Street",
  "Lo-fi Cafe",
  "V-Pop Remix",
];

const SFX_OPTIONS: Array<{ id: AutoEditSfxMode; label: string; hint: string }> = [
  { id: "none", label: "Tắt SFX", hint: "Giữ âm thanh mộc tự nhiên" },
  { id: "shutter", label: "Shutter (Bấm máy)", hint: "Đổi mẫu / biến hình (ref-36)" },
  { id: "whoosh", label: "Whoosh (Lướt)", hint: "Chuyển cảnh mượt editorial" },
  { id: "ting", label: "Ting (Chuông)", hint: "Nhấn USP / review (ref-36)" },
  { id: "pop", label: "Pop (Nhẹ)", hint: "Vào chữ Text Hook tinh tế" },
];

export interface AudioDirectorStudioProps {
  mode?: "full" | "music_first";
  briefId?: number;
  defaultVoiceModel?: string | null;
  defaultVoiceRate?: string | null;
  initialVoiceModel?: string | null;
  initialVoiceRate?: string | null;
  initialChorusStartSec?: string | null;
  initialVoiceoverScript?: string | null;
  recommendedBgmGenre?: string;
  audioConfig: AudioMasterConfig;
  onAudioConfigChange: (next: AudioMasterConfig) => void;
  onExtraAudioMetaChange?: (meta: {
    voiceModel: string;
    voiceRate: string;
    chorusStartSec: string;
  }) => void;
  onAssetUpdated?: (asset: VideoAsset) => void;
  onVoiceDurationChange?: (sec: number | null) => void;
}

/**
 * Agent 06A — Audio & Beat Director Studio (0 LLM tokens!)
 * Dedicated agent component managing:
 * - R2 Trending BGM Library (bgm_tracks) + MP3/MP4 audio extraction
 * - Web Audio Beat-Drop Analyzer + interactive waveform scrubber (audioBeatMap)
 * - Native Veo 3 Speech/ASMR vs Edge TTS Voiceover Studio
 * - 4 Acoustic SFX (public/sfx/), Dynamic Audio Ducking, Smart Leading-Silence Trim
 * - 8s / 15s Chorus Trimmer for external Audio-Driven Lip-Sync (Mục 8)
 */
export function AudioDirectorStudio({
  mode = "full",
  briefId,
  defaultVoiceModel,
  defaultVoiceRate,
  initialVoiceModel,
  initialVoiceRate,
  initialChorusStartSec,
  initialVoiceoverScript,
  recommendedBgmGenre,
  audioConfig,
  onAudioConfigChange,
  onExtraAudioMetaChange,
  onAssetUpdated,
  onVoiceDurationChange,
}: AudioDirectorStudioProps) {
  const [voiceScript, setVoiceScript] = useState(initialVoiceoverScript || "");
  const [voiceModel, setVoiceModel] = useState(
    initialVoiceModel || defaultVoiceModel || "vi-VN-HoaiMyNeural"
  );
  const [voiceRate, setVoiceRate] = useState(
    initialVoiceRate || defaultVoiceRate || "+5%"
  );
  const [generatingVoice, setGeneratingVoice] = useState(false);
  const [uploadingVoice, setUploadingVoice] = useState(false);
  const [voiceDurationSec, setVoiceDurationSec] = useState<number | null>(null);

  // R2 BGM Library & Beat Analysis
  const [bgmLibrary, setBgmLibrary] = useState<BgmTrackItem[]>([]);
  const [loadingLibrary, setLoadingLibrary] = useState(false);
  const [analyzingBeat, setAnalyzingBeat] = useState(false);
  const [savingToR2, setSavingToR2] = useState(false);
  const [newTrackTitle, setNewTrackTitle] = useState("");
  const [newTrackMood, setNewTrackMood] = useState(MOOD_TAGS[0]);
  const [deletingTrackId, setDeletingTrackId] = useState<number | null>(null);

  // Mục 8: 8s/15s Chorus Trimmer
  const [showChorusTool, setShowChorusTool] = useState(false);
  const [chorusStartSec, setChorusStartSec] = useState(
    initialChorusStartSec || "0"
  );
  const [cuttingChorus, setCuttingChorus] = useState(false);

  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setVoiceScript(initialVoiceoverScript || "");
  }, [initialVoiceoverScript]);

  useEffect(() => {
    const url = audioConfig.voiceoverAudioUrl;
    if (!url) {
      setVoiceDurationSec(null);
      onVoiceDurationChange?.(null);
      return;
    }
    let cancelled = false;
    const audio = new Audio(url);
    const onLoaded = () => {
      if (!cancelled && Number.isFinite(audio.duration)) {
        const dur = Math.round(audio.duration * 10) / 10;
        setVoiceDurationSec(dur);
        onVoiceDurationChange?.(dur);
      }
    };
    audio.addEventListener("loadedmetadata", onLoaded);
    return () => {
      cancelled = true;
      audio.removeEventListener("loadedmetadata", onLoaded);
    };
  }, [audioConfig.voiceoverAudioUrl, onVoiceDurationChange]);

  async function loadBgmLibrary() {
    setLoadingLibrary(true);
    try {
      const res = await fetch("/api/bgm");
      if (!res.ok) return;
      const json = (await res.json()) as { tracks?: BgmTrackItem[] };
      if (json.tracks) setBgmLibrary(json.tracks);
    } catch {
      // Non-fatal if library endpoint is unavailable
    } finally {
      setLoadingLibrary(false);
    }
  }

  useEffect(() => {
    loadBgmLibrary();
  }, []);

  function patchAudio(partial: Partial<AudioMasterConfig>) {
    onAudioConfigChange({ ...audioConfig, ...partial });
  }

  async function handleGenerateEdgeTts() {
    if (!briefId || !voiceScript.trim()) return;
    setError(null);
    setGeneratingVoice(true);
    try {
      const res = await fetch("/api/producer/voice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          briefId,
          action: "generate",
          text: voiceScript.trim(),
          voice: voiceModel,
          rate: voiceRate,
        }),
      });
      const json = (await res.json()) as {
        videoAsset?: VideoAsset;
        error?: string;
      };
      if (!res.ok || !json.videoAsset) {
        throw new Error(json.error || "Tạo giọng đọc Edge TTS thất bại.");
      }
      onAssetUpdated?.(json.videoAsset);
      patchAudio({ voiceoverAudioUrl: json.videoAsset.voiceoverAudioUrl || null });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi tạo giọng đọc.");
    } finally {
      setGeneratingVoice(false);
    }
  }

  async function handleUploadVoice(file: File) {
    if (!briefId) return;
    setError(null);
    setUploadingVoice(true);
    try {
      const audioUrl = await uploadFileToServer(file, "videos");
      const res = await fetch("/api/producer/voice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ briefId, action: "upload", audioUrl }),
      });
      const json = (await res.json()) as {
        videoAsset?: VideoAsset;
        error?: string;
      };
      if (!res.ok || !json.videoAsset) {
        throw new Error(json.error || "Lưu file giọng đọc thất bại.");
      }
      onAssetUpdated?.(json.videoAsset);
      patchAudio({ voiceoverAudioUrl: json.videoAsset.voiceoverAudioUrl || null });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi upload giọng đọc.");
    } finally {
      setUploadingVoice(false);
    }
  }

  async function handleDeleteVoice() {
    if (!briefId) return;
    setError(null);
    try {
      const res = await fetch("/api/producer/voice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ briefId, action: "delete" }),
      });
      const json = (await res.json()) as {
        videoAsset?: VideoAsset;
        error?: string;
      };
      if (!res.ok || !json.videoAsset) {
        throw new Error(json.error || "Xóa giọng đọc thất bại.");
      }
      onAssetUpdated?.(json.videoAsset);
      patchAudio({ voiceoverAudioUrl: null });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi xóa giọng đọc.");
    }
  }

  async function handleSelectLocalMedia(file: File) {
    setError(null);
    setStatusMsg(null);
    setAnalyzingBeat(true);
    try {
      let audioFile = file;
      const isVideo =
        file.type.startsWith("video/") || /\.(mp4|mov|webm)$/i.test(file.name);
      if (isVideo) {
        setStatusMsg("Đang tách âm thanh MP3 từ video TikTok/Reels bằng FFmpeg...");
        audioFile = await extractAudioFromVideoFile(file);
      }

      setStatusMsg("Đang phân tích BPM & điểm Beat-Drop bằng Web Audio API (<1s)...");
      const beatMap = await analyzeAudioBeatMap(audioFile, audioFile.name);
      const cleanTitle = audioFile.name.replace(/\.[^.]+$/, "");
      setNewTrackTitle(cleanTitle);

      patchAudio({
        musicFile: audioFile,
        bgmTrackUrl: null,
        bgmTrackTitle: cleanTitle,
        audioBeatMap: beatMap,
      });
      setStatusMsg(
        `Đã bắt nhịp xong: ${beatMap.bpm} BPM · Beat-Drop tại ${beatMap.beatDropSec}s!`
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thể đọc/phân tích file nhạc.");
    } finally {
      setAnalyzingBeat(false);
    }
  }

  async function handleSaveCurrentTrackToR2() {
    if (!audioConfig.musicFile) return;
    setError(null);
    setSavingToR2(true);
    try {
      const uploadedUrl = await uploadFileToServer(audioConfig.musicFile, "videos");
      const title =
        newTrackTitle.trim() ||
        audioConfig.musicFile.name.replace(/\.[^.]+$/, "") ||
        "Nhạc Trending";
      const res = await fetch("/api/bgm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          audioUrl: uploadedUrl,
          moodTag: newTrackMood,
          bpm: audioConfig.audioBeatMap?.bpm || null,
          beatMapJson: audioConfig.audioBeatMap || null,
        }),
      });
      const json = (await res.json()) as { track?: BgmTrackItem; error?: string };
      if (!res.ok || !json.track) {
        throw new Error(json.error || "Lưu vào Kho Nhạc R2 thất bại.");
      }
      setBgmLibrary((prev) => [json.track!, ...prev]);
      patchAudio({
        bgmTrackUrl: json.track.audioUrl,
        bgmTrackTitle: json.track.title,
      });
      setStatusMsg(`Đã lưu "${json.track.title}" vào Kho Nhạc Trending R2!`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi lưu nhạc vào R2.");
    } finally {
      setSavingToR2(false);
    }
  }

  async function handlePickLibraryTrack(track: BgmTrackItem) {
    setError(null);
    let beatMap: AudioBeatMap | null = track.beatMapJson;
    if (!beatMap) {
      setAnalyzingBeat(true);
      try {
        beatMap = await analyzeAudioBeatMap(track.audioUrl, track.title);
      } catch {
        beatMap = null;
      } finally {
        setAnalyzingBeat(false);
      }
    }
    patchAudio({
      musicFile: null,
      bgmTrackUrl: track.audioUrl,
      bgmTrackTitle: track.title,
      audioBeatMap: beatMap,
    });
    setStatusMsg(`Đã nạp nhạc R2: ${track.title}${beatMap ? ` (${beatMap.bpm} BPM · Drop ${beatMap.beatDropSec}s)` : ""}`);
  }

  async function handleDeleteLibraryTrack(trackId: number) {
    setDeletingTrackId(trackId);
    setError(null);
    try {
      const res = await fetch(`/api/bgm?id=${trackId}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Xóa track khỏi Kho Nhạc thất bại.");
      setBgmLibrary((prev) => prev.filter((t) => t.id !== trackId));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi xóa track.");
    } finally {
      setDeletingTrackId(null);
    }
  }

  function handleAdjustBeatDrop(nextSec: number) {
    if (!audioConfig.audioBeatMap) return;
    const updated = rebuildCutsForBeatDrop(audioConfig.audioBeatMap, nextSec);
    patchAudio({ audioBeatMap: updated });
  }

  function handlePreviewSfx(sfx: AutoEditSfxMode) {
    if (sfx === "none") return;
    const a = new Audio(`/sfx/${sfx}.mp3`);
    a.volume = 0.65;
    a.play().catch(() => {});
  }

  async function handleDownloadChorus(durationSec: 8 | 15) {
    const src = audioConfig.musicFile || audioConfig.bgmTrackUrl;
    if (!src) return;
    setCuttingChorus(true);
    setError(null);
    try {
      const start = Math.max(0, Number(chorusStartSec) || 0);
      const blob = await trimAudioChorus(src, start, durationSec);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `chorus-${durationSec}s-${start}s.mp3`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      setStatusMsg(`Đã cắt và tải đoạn điệp khúc ${durationSec}s (từ ${start}s)!`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Cắt điệp khúc thất bại.");
    } finally {
      setCuttingChorus(false);
    }
  }

  const isLightTheme = mode === "music_first";
  const cardCls = isLightTheme
    ? "space-y-3.5 rounded-xl border border-cyan-200/90 bg-cyan-50/40 p-4 text-xs text-zinc-800"
    : "studio-dark-subcard space-y-4 p-4 text-xs text-purple-100";

  return (
    <div className={cardCls}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className={
              isLightTheme
                ? "rounded-md bg-cyan-600 px-2 py-0.5 text-[10px] font-bold text-white"
                : "rounded-md bg-cyan-500/25 px-2 py-0.5 text-[10px] font-bold text-cyan-200 border border-cyan-400/30"
            }
          >
            AGENT 06A · 0 TOKEN
          </span>
          <span className={isLightTheme ? "font-bold text-zinc-900" : "font-bold text-white"}>
            {isLightTheme
              ? "Đạo diễn Âm thanh & Nhịp Beat (Music-First · Tùy chọn)"
              : "Agent 06A · Đạo diễn Âm thanh, Nhạc R2, Beat-Drop & SFX"}
          </span>
        </div>
        {audioConfig.audioBeatMap && (
          <span
            className={
              isLightTheme
                ? "rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800"
                : "rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-bold text-emerald-200 border border-emerald-400/30"
            }
          >
            {audioConfig.audioBeatMap.bpm} BPM · Drop {audioConfig.audioBeatMap.beatDropSec}s
          </span>
        )}
      </div>

      {error && (
        <div
          className={
            isLightTheme
              ? "rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] text-rose-700"
              : "rounded-lg border border-rose-400/30 bg-rose-500/15 px-3 py-2 text-[11px] text-rose-200"
          }
        >
          {error}
        </div>
      )}
      {statusMsg && (
        <div
          className={
            isLightTheme
              ? "rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-medium text-emerald-800"
              : "rounded-lg border border-emerald-400/30 bg-emerald-500/15 px-3 py-1.5 text-[11px] font-medium text-emerald-200"
          }
        >
          {statusMsg}
        </div>
      )}

      {/* 1. Music Upload (MP3/MP4 extract) + R2 Trending BGM Library */}
      <div className="space-y-2.5">
        {recommendedBgmGenre && (
          <div
            className={
              isLightTheme
                ? "rounded-lg border border-cyan-200 bg-white px-3 py-2 text-[11px] text-zinc-700"
                : "rounded-lg border border-white/10 bg-black/25 px-3 py-2 text-[11px] text-purple-100/85"
            }
          >
            <strong className={isLightTheme ? "text-cyan-700" : "text-cyan-300"}>
              Gợi ý nhạc nền chuẩn Concept (Skill 06):
            </strong>{" "}
            {recommendedBgmGenre}
          </div>
        )}

        <div className="grid gap-2.5 sm:grid-cols-2">
          <label
            className={
              isLightTheme
                ? "flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-cyan-400 bg-white px-3 py-2.5 text-xs font-medium text-zinc-800 hover:bg-cyan-50"
                : "flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-cyan-400/40 bg-white/5 px-3 py-2.5 text-xs text-purple-100 hover:bg-white/10"
            }
          >
            {analyzingBeat ? (
              <Loader2 className="h-4 w-4 shrink-0 animate-spin text-cyan-400" />
            ) : (
              <Music className="h-4 w-4 shrink-0 text-cyan-400" />
            )}
            <span className="truncate">
              {analyzingBeat
                ? "Đang phân tích nhịp Beat..."
                : audioConfig.bgmTrackTitle
                  ? `Đang chọn: ${audioConfig.bgmTrackTitle}`
                  : "Tải .mp3 / .m4a hoặc kéo thả .mp4 TikTok tách nhạc"}
            </span>
            <input
              type="file"
              accept="audio/*,video/mp4,video/quicktime,.mp3,.m4a,.mp4"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleSelectLocalMedia(f);
                e.target.value = "";
              }}
            />
          </label>

          {mode === "full" && (
            <div className="flex flex-col justify-center gap-1 rounded-xl border border-white/10 bg-black/20 px-3 py-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-purple-200/80">Âm lượng nhạc nền BGM</span>
                <span className="font-bold text-cyan-300">{audioConfig.bgmVolumePct}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={2}
                value={audioConfig.bgmVolumePct}
                onChange={(e) =>
                  patchAudio({ bgmVolumePct: Number(e.target.value) })
                }
                aria-label="Âm lượng nhạc nền BGM"
                className="h-1.5 w-full cursor-pointer accent-cyan-400"
              />
            </div>
          )}
        </div>

        {/* Save local uploaded track to R2 Trending Library */}
        {audioConfig.musicFile && !audioConfig.bgmTrackUrl && (
          <div
            className={
              isLightTheme
                ? "flex flex-wrap items-center gap-2 rounded-lg border border-cyan-200 bg-white p-2.5"
                : "flex flex-wrap items-center gap-2 rounded-lg border border-cyan-400/25 bg-cyan-950/25 p-2.5"
            }
          >
            <input
              type="text"
              value={newTrackTitle}
              onChange={(e) => setNewTrackTitle(e.target.value)}
              placeholder="Tên bài nhạc lưu vào Kho R2..."
              className={
                isLightTheme
                  ? "min-w-[140px] flex-1 rounded-md border border-stone-300 px-2 py-1 text-xs"
                  : "min-w-[140px] flex-1 rounded-md border border-white/15 bg-black/30 px-2 py-1 text-xs text-white"
              }
            />
            <select
              value={newTrackMood}
              onChange={(e) => setNewTrackMood(e.target.value)}
              className={
                isLightTheme
                  ? "rounded-md border border-stone-300 bg-white px-2 py-1 text-xs"
                  : "rounded-md border border-white/15 bg-[#1b1633] px-2 py-1 text-xs text-purple-100"
              }
            >
              {MOOD_TAGS.map((tag) => (
                <option key={tag} value={tag}>
                  {tag}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={savingToR2}
              onClick={handleSaveCurrentTrackToR2}
              className="inline-flex items-center gap-1 rounded-lg bg-cyan-600 px-3 py-1 text-xs font-semibold text-white hover:bg-cyan-700 disabled:opacity-50"
            >
              {savingToR2 ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Upload className="h-3.5 w-3.5" />
              )}
              <span>Lưu vào Kho Nhạc R2</span>
            </button>
          </div>
        )}

        {/* R2 Trending BGM Library Pills */}
        {bgmLibrary.length > 0 && (
          <div className="space-y-1.5">
            <div
              className={
                isLightTheme
                  ? "text-[11px] font-semibold text-stone-600"
                  : "text-[11px] font-semibold text-purple-200/75"
              }
            >
              Kho Nhạc Trending cá nhân trên R2 ({bgmLibrary.length} bài · 1 click dùng lại):
            </div>
            <div className="flex flex-wrap gap-1.5">
              {bgmLibrary.map((track) => {
                const active = audioConfig.bgmTrackUrl === track.audioUrl;
                return (
                  <div
                    key={track.id}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] ${
                      active
                        ? isLightTheme
                          ? "border-cyan-600 bg-cyan-600 text-white"
                          : "border-cyan-400 bg-cyan-500/30 text-white"
                        : isLightTheme
                          ? "border-stone-200 bg-white text-zinc-700"
                          : "border-white/15 bg-white/5 text-purple-100"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handlePickLibraryTrack(track)}
                      className="font-semibold hover:underline"
                    >
                      {track.title}
                      {track.bpm ? ` · ${track.bpm} BPM` : ""}
                    </button>
                    <span className="opacity-70">({track.moodTag})</span>
                    <button
                      type="button"
                      disabled={deletingTrackId === track.id}
                      onClick={() => handleDeleteLibraryTrack(track.id)}
                      title="Xóa khỏi Kho R2"
                      className="ml-0.5 rounded p-0.5 opacity-60 hover:opacity-100"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
        {loadingLibrary && bgmLibrary.length === 0 && (
          <div className="text-[11px] opacity-60">Đang tải Kho Nhạc R2...</div>
        )}

        {/* Interactive Mini Waveform & Manual Beat-Drop Scrubber (±0.1s) */}
        {audioConfig.audioBeatMap && (
          <div
            className={
              isLightTheme
                ? "space-y-2 rounded-xl border border-emerald-200 bg-white p-3"
                : "space-y-2 rounded-xl border border-emerald-400/25 bg-black/30 p-3"
            }
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1 font-bold text-emerald-500">
                <Activity className="h-3.5 w-3.5" />
                Audio Beat Map · {audioConfig.audioBeatMap.bpm} BPM · Drop:{" "}
                {audioConfig.audioBeatMap.beatDropSec}s
              </span>
              <span className="opacity-75">
                Mốc cắt đề xuất: {audioConfig.audioBeatMap.recommendedCutsSec.join("s → ")}s
              </span>
            </div>

            {audioConfig.audioBeatMap.waveformPeaks && (
              <div className="relative flex h-10 items-end gap-[2px] rounded-md bg-black/10 px-1 py-1">
                {audioConfig.audioBeatMap.waveformPeaks.map((p, idx) => {
                  const totalBars = audioConfig.audioBeatMap!.waveformPeaks!.length;
                  const ratio =
                    audioConfig.audioBeatMap!.beatDropSec /
                    Math.max(1, Math.min(45, audioConfig.audioBeatMap!.durationSec));
                  const dropBar = Math.round(ratio * totalBars);
                  const isDrop = Math.abs(idx - dropBar) <= 1;
                  return (
                    <div
                      key={idx}
                      style={{ height: `${Math.max(12, Math.round(p * 100))}%` }}
                      className={`flex-1 rounded-xs ${
                        isDrop
                          ? "bg-rose-500"
                          : isLightTheme
                            ? "bg-cyan-500/70"
                            : "bg-cyan-400/65"
                      }`}
                    />
                  );
                })}
              </div>
            )}

            <div className="flex items-center gap-2 text-[11px]">
              <span className="shrink-0 opacity-80">Chỉnh tay điểm Beat-Drop (±0.1s):</span>
              <input
                type="range"
                min={1}
                max={Math.max(4, Math.min(18, audioConfig.audioBeatMap.durationSec - 1))}
                step={0.1}
                value={audioConfig.audioBeatMap.beatDropSec}
                onChange={(e) => handleAdjustBeatDrop(Number(e.target.value))}
                className="h-1.5 flex-1 cursor-pointer accent-rose-500"
              />
              <button
                type="button"
                onClick={() =>
                  patchAudio({
                    musicFile: null,
                    bgmTrackUrl: null,
                    bgmTrackTitle: null,
                    audioBeatMap: null,
                  })
                }
                className="text-[11px] font-medium text-rose-500 hover:underline"
              >
                Bỏ nhạc
              </button>
            </div>
          </div>
        )}
      </div>

      {/* FULL MODE ONLY (Step 04): Native Audio, Auto SFX, Dynamic Ducking, Edge TTS & Chorus Trimmer */}
      {mode === "full" && (
        <>
          {/* 2. Native Veo 3 Audio + Dynamic Ducking + Leading Silence Trim */}
          <div className="grid gap-2.5 sm:grid-cols-3">
            <button
              type="button"
              onClick={() =>
                patchAudio({ keepNativeAudio: !audioConfig.keepNativeAudio })
              }
              className={`rounded-xl border p-2.5 text-left transition-colors ${
                audioConfig.keepNativeAudio
                  ? "border-teal-400 bg-teal-500/20 text-teal-100"
                  : "border-white/15 bg-white/5 text-purple-200/70 hover:bg-white/10"
              }`}
            >
              <div className="font-bold">
                {audioConfig.keepNativeAudio ? "✓ Giữ tiếng gốc Veo 3" : "Tắt tiếng gốc Veo 3"}
              </div>
              <div className="mt-0.5 text-[10px] opacity-80">
                Giữ giọng Xu nói khớp miệng &amp; ASMR nền (khóa 1.0x cảnh nói)
              </div>
            </button>

            <button
              type="button"
              onClick={() =>
                patchAudio({
                  enableDynamicDucking: !audioConfig.enableDynamicDucking,
                })
              }
              className={`rounded-xl border p-2.5 text-left transition-colors ${
                audioConfig.enableDynamicDucking
                  ? "border-violet-400 bg-violet-500/20 text-violet-100"
                  : "border-white/15 bg-white/5 text-purple-200/70 hover:bg-white/10"
              }`}
            >
              <div className="font-bold">
                {audioConfig.enableDynamicDucking
                  ? "✓ Dynamic Audio Ducking"
                  : "Tắt Dynamic Ducking"}
              </div>
              <div className="mt-0.5 text-[10px] opacity-80">
                BGM tự hạ 12% khi có thoại ↔ nâng 38% ở cảnh B-roll im môi
              </div>
            </button>

            <button
              type="button"
              onClick={() =>
                patchAudio({
                  trimLeadingSilence: !audioConfig.trimLeadingSilence,
                })
              }
              className={`rounded-xl border p-2.5 text-left transition-colors ${
                audioConfig.trimLeadingSilence
                  ? "border-amber-400 bg-amber-500/20 text-amber-100"
                  : "border-white/15 bg-white/5 text-purple-200/70 hover:bg-white/10"
              }`}
            >
              <div className="font-bold">
                {audioConfig.trimLeadingSilence
                  ? "✓ Cắt lặng đầu thông minh"
                  : "Giữ nguyên đầu clip"}
              </div>
              <div className="mt-0.5 text-[10px] opacity-80">
                Đo sóng âm cắt 0–0.4s đầu (bảo toàn 100% 0.8s cười cuối)
              </div>
            </button>
          </div>

          {/* 3. Auto SFX Transition Library (public/sfx/) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-semibold text-purple-200/80">
              <span className="inline-flex items-center gap-1">
                <Volume2 className="h-3.5 w-3.5 text-amber-300" />
                Auto SFX chuyển cảnh (public/sfx/ · amix normalize=0 không hạ giọng Xu)
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {SFX_OPTIONS.map((opt) => {
                const active = audioConfig.autoSfxMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    title={opt.hint}
                    onClick={() => {
                      patchAudio({ autoSfxMode: opt.id });
                      handlePreviewSfx(opt.id);
                    }}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      active
                        ? "border-amber-400 bg-amber-500/25 text-amber-100"
                        : "border-white/15 bg-white/5 text-purple-200/80 hover:bg-white/10"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. Edge TTS Voiceover Studio (for voiceover_broll mode or external dubbing) */}
          <div className="space-y-2.5 border-t border-white/10 pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-violet-300">
                <Mic className="h-4 w-4 text-violet-400" />
                <span>Giọng đọc nền (Edge TTS / File thu ngoài · Tùy chọn)</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={voiceModel}
                  onChange={(e) => {
                    const next = e.target.value;
                    setVoiceModel(next);
                    onExtraAudioMetaChange?.({
                      voiceModel: next,
                      voiceRate,
                      chorusStartSec,
                    });
                  }}
                  className="rounded-lg border border-white/15 bg-[#1b1633] px-2 py-1 text-[11px] text-purple-100"
                >
                  <option value="vi-VN-HoaiMyNeural">Nữ VN · Hoài My (Tự nhiên)</option>
                  <option value="vi-VN-NamMinhNeural">Nam VN · Nam Minh</option>
                </select>
                <select
                  value={voiceRate}
                  onChange={(e) => {
                    const next = e.target.value;
                    setVoiceRate(next);
                    onExtraAudioMetaChange?.({
                      voiceModel,
                      voiceRate: next,
                      chorusStartSec,
                    });
                  }}
                  className="rounded-lg border border-white/15 bg-[#1b1633] px-2 py-1 text-[11px] text-purple-100"
                >
                  <option value="-5%">Chậm (-5%)</option>
                  <option value="+0%">Vừa (0%)</option>
                  <option value="+5%">Nhanh TikTok (+5%)</option>
                  <option value="+12%">Nhanh (+12%)</option>
                </select>
              </div>
            </div>

            <textarea
              rows={2}
              value={voiceScript}
              onChange={(e) => setVoiceScript(e.target.value)}
              placeholder="Lời thoại Edge TTS (bỏ trống nếu đang dùng giọng Xu nói trực tiếp trên Veo 3 hoặc chế độ 0% thoại)..."
              className="w-full rounded-xl border border-white/15 bg-black/30 px-3 py-2 text-xs leading-relaxed text-purple-50 placeholder:text-purple-200/40 focus:border-violet-400 focus:outline-none"
            />

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={generatingVoice || !voiceScript.trim()}
                onClick={handleGenerateEdgeTts}
                className="btn-ai-magic inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
              >
                {generatingVoice ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                <span>Tạo giọng Edge TTS ($0)</span>
              </button>

              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-purple-100 hover:bg-white/10">
                {uploadingVoice ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                <span>Upload Voice .mp3</span>
                <input
                  type="file"
                  accept="audio/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUploadVoice(f);
                  }}
                />
              </label>

              {(audioConfig.musicFile || audioConfig.bgmTrackUrl) && (
                <button
                  type="button"
                  onClick={() => setShowChorusTool((v) => !v)}
                  className="ml-auto inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-cyan-200 hover:bg-white/10"
                >
                  <Scissors className="h-3 w-3" />
                  <span>{showChorusTool ? "Ẩn cắt điệp khúc" : "Cắt điệp khúc 8s/15s (Lip-Sync ngoài)"}</span>
                </button>
              )}
            </div>

            {audioConfig.voiceoverAudioUrl && (
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-emerald-400/25 bg-emerald-500/10 p-2.5">
                <audio
                  controls
                  src={audioConfig.voiceoverAudioUrl}
                  className="h-8 flex-1"
                />
                {voiceDurationSec !== null && (
                  <span className="rounded-md bg-black/30 px-2 py-0.5 text-[11px] font-semibold text-emerald-200">
                    {voiceDurationSec.toFixed(1)}s
                  </span>
                )}
                <button
                  type="button"
                  onClick={handleDeleteVoice}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-400/30 bg-rose-500/15 px-2.5 py-1 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/25"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>Xóa Voice</span>
                </button>
              </div>
            )}

            {/* Mục 8: 8s / 15s Chorus Trimmer for external Audio-Driven Lip-Sync */}
            {showChorusTool && (audioConfig.musicFile || audioConfig.bgmTrackUrl) && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-cyan-400/25 bg-cyan-950/30 p-3 text-[11px]">
                <span className="font-semibold text-cyan-200">
                  Cắt đoạn điệp khúc MP3 (cho Kling / Sync.so / LatentSync):
                </span>
                <label className="inline-flex items-center gap-1">
                  <span>Từ giây:</span>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={chorusStartSec}
                    onChange={(e) => {
                      const next = e.target.value;
                      setChorusStartSec(next);
                      onExtraAudioMetaChange?.({
                        voiceModel,
                        voiceRate,
                        chorusStartSec: next,
                      });
                    }}
                    className="w-16 rounded border border-white/20 bg-black/30 px-1.5 py-0.5 text-white"
                  />
                </label>
                <button
                  type="button"
                  disabled={cuttingChorus}
                  onClick={() => handleDownloadChorus(8)}
                  className="inline-flex items-center gap-1 rounded-lg bg-cyan-600 px-2.5 py-1 font-semibold text-white hover:bg-cyan-700 disabled:opacity-40"
                >
                  {cuttingChorus ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Download className="h-3 w-3" />
                  )}
                  <span>Tải đoạn 8s</span>
                </button>
                <button
                  type="button"
                  disabled={cuttingChorus}
                  onClick={() => handleDownloadChorus(15)}
                  className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-2.5 py-1 font-semibold text-white hover:bg-violet-700 disabled:opacity-40"
                >
                  <Download className="h-3 w-3" />
                  <span>Tải đoạn 15s</span>
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

