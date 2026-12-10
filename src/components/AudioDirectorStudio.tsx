"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ChevronDown,
  ChevronUp,
  Download,
  Loader2,
  Lock,
  Mic,
  Music,
  Play,
  RotateCcw,
  Scissors,
  Sliders,
  Sparkles,
  Square,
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
  AUDIO_MIXER_TRACK_IDS,
  DEFAULT_AUDIO_TRACK_MIX,
  hasActiveAudioMixerV2,
  resolveEffectiveTrackStates,
} from "@/lib/video/audio-mixer";
import {
  DEFAULT_AUDIO_DUCKING_V2,
  DEFAULT_AUDIO_LOUDNESS_NORM,
} from "@/lib/video/audio-master";
import {
  DEFAULT_AUDIO_DE_ESSER,
  DEFAULT_AUDIO_HIGH_PASS,
  DEFAULT_AUDIO_NOISE_REDUCTION,
} from "@/lib/video/audio-cleanup";
import {
  DEFAULT_AUDIO_COMPRESSOR,
  DEFAULT_AUDIO_LIMITER,
  DEFAULT_AUDIO_VOICE_EQ,
  VOICE_EQ_PRESET_DEFS,
} from "@/lib/video/audio-dynamics";
import { isTrackLockedForVeoLipSync } from "@/lib/video/audio-timing";
import {
  extractAudioFromVideoFile,
  trimAudioChorus,
} from "@/lib/video/ffmpeg-pipeline";
import type { VideoAsset } from "@/db/schema";
import type {
  AudioBeatMap,
  AudioMasterConfig,
  AudioMixerTrackId,
  AudioTrackMixConfig,
  AudioVoiceEqPreset,
  AudioVoiceFxTarget,
  AutoEditSfxMode,
  AutoEditV2AudioMixerConfig,
  BgmTrackItem,
  DeliveryMode,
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

const MIXER_TRACK_META: Record<
  AudioMixerTrackId,
  { label: string; shortLabel: string; accent: string }
> = {
  native: {
    label: "Native (Tiếng gốc Veo 3)",
    shortLabel: "Native",
    accent: "text-teal-300",
  },
  voice: {
    label: "Voice (Giọng đọc nền)",
    shortLabel: "Voice",
    accent: "text-violet-300",
  },
  bgm: {
    label: "BGM (Nhạc nền)",
    shortLabel: "BGM",
    accent: "text-cyan-300",
  },
  ambience: {
    label: "Ambience (Âm nền / ASMR)",
    shortLabel: "Ambience",
    accent: "text-emerald-300",
  },
  sfx: {
    label: "SFX (Hiệu ứng chuyển cảnh)",
    shortLabel: "SFX",
    accent: "text-amber-300",
  },
};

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
  audioMixerV2?: AutoEditV2AudioMixerConfig;
  hasVeoLipSyncScene?: boolean;
  briefDeliveryMode?: DeliveryMode | null;
  previewNativeUrl?: string | null;
  onAudioConfigChange: (next: AudioMasterConfig) => void;
  onAudioMixerV2Change?: (next: AutoEditV2AudioMixerConfig | undefined) => void;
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
  audioMixerV2,
  hasVeoLipSyncScene = false,
  briefDeliveryMode = null,
  previewNativeUrl = null,
  onAudioConfigChange,
  onAudioMixerV2Change,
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

  // P1.3 Audio Mixer V2 state & live Web Audio preview refs
  const [showMixerV2, setShowMixerV2] = useState<boolean>(() =>
    hasActiveAudioMixerV2(audioMixerV2)
  );
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewNote, setPreviewNote] = useState<string | null>(null);
  const previewCtxRef = useRef<AudioContext | null>(null);
  const previewSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const previewGainNodesRef = useRef<
    Partial<Record<AudioMixerTrackId, GainNode>>
  >({});

  const effectiveTrackStates = useMemo(
    () =>
      resolveEffectiveTrackStates({
        tracks: audioMixerV2?.tracks,
        hasVoice: Boolean(audioConfig.voiceoverAudioUrl),
        bgmVolumePct: audioConfig.bgmVolumePct,
      }),
    [
      audioMixerV2?.tracks,
      audioConfig.voiceoverAudioUrl,
      audioConfig.bgmVolumePct,
    ]
  );

  const mixerV2Active = useMemo(
    () => hasActiveAudioMixerV2(audioMixerV2),
    [audioMixerV2]
  );

  const stopMixPreview = useCallback(() => {
    for (const src of previewSourcesRef.current) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    previewSourcesRef.current = [];
    previewGainNodesRef.current = {};
    if (previewCtxRef.current) {
      previewCtxRef.current.close().catch(() => {});
      previewCtxRef.current = null;
    }
    setPreviewPlaying(false);
  }, []);

  // Live real-time Gain/Mute/Solo updates while Web Audio preview is playing
  useEffect(() => {
    const ctx = previewCtxRef.current;
    if (!ctx || !previewPlaying) return;
    for (const id of AUDIO_MIXER_TRACK_IDS) {
      const gainNode = previewGainNodesRef.current[id];
      if (!gainNode) continue;
      const targetVol = effectiveTrackStates[id].effectiveVolume;
      gainNode.gain.setTargetAtTime(targetVol, ctx.currentTime, 0.02);
    }
  }, [effectiveTrackStates, previewPlaying]);

  useEffect(() => {
    return () => {
      stopMixPreview();
    };
  }, [stopMixPreview]);

  function updateMixerV2(
    updater: (prev: AutoEditV2AudioMixerConfig) => AutoEditV2AudioMixerConfig
  ) {
    if (!onAudioMixerV2Change) return;
    const next = updater(audioMixerV2 ?? {});
    onAudioMixerV2Change(hasActiveAudioMixerV2(next) ? next : undefined);
  }

  function patchTrackMix(
    trackId: AudioMixerTrackId,
    partial: Partial<AudioTrackMixConfig>
  ) {
    updateMixerV2((prev) => {
      const current = prev.tracks?.[trackId] ?? DEFAULT_AUDIO_TRACK_MIX;
      return {
        ...prev,
        tracks: {
          ...(prev.tracks ?? {}),
          [trackId]: {
            ...current,
            ...partial,
          },
        },
      };
    });
  }

  function handleResetMixerV2() {
    stopMixPreview();
    setPreviewNote(null);
    if (audioConfig.ambienceFile) {
      patchAudio({ ambienceFile: null });
    }
    onAudioMixerV2Change?.(undefined);
  }

  async function handleToggleMixPreview() {
    if (previewPlaying) {
      stopMixPreview();
      setPreviewNote(null);
      return;
    }

    setPreviewLoading(true);
    setPreviewNote(null);
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const ctx = new AudioCtx();
      previewCtxRef.current = ctx;

      const decodeSource = async (
        src: File | string | null | undefined
      ): Promise<AudioBuffer | null> => {
        if (!src) return null;
        try {
          const buf =
            src instanceof File
              ? await src.arrayBuffer()
              : await (await fetch(src)).arrayBuffer();
          return await ctx.decodeAudioData(buf.slice(0));
        } catch {
          return null;
        }
      };

      const ambSrc: File | string | null = audioMixerV2?.ambience?.enabled
        ? audioConfig.ambienceFile || audioMixerV2.ambience.url || null
        : null;
      const bgmSrc: File | string | null =
        audioConfig.musicFile || audioConfig.bgmTrackUrl || null;
      const sfxSrc: string | null =
        audioConfig.autoSfxMode !== "none"
          ? `/sfx/${audioConfig.autoSfxMode}.mp3`
          : null;

      const entries: Array<{
        id: AudioMixerTrackId;
        src: File | string | null;
        loop: boolean;
      }> = [
        {
          id: "native",
          src: audioConfig.keepNativeAudio ? previewNativeUrl : null,
          loop: false,
        },
        {
          id: "voice",
          src: audioConfig.voiceoverAudioUrl,
          loop: false,
        },
        { id: "bgm", src: bgmSrc, loop: true },
        { id: "ambience", src: ambSrc, loop: true },
        { id: "sfx", src: sfxSrc, loop: false },
      ];

      const decoded = await Promise.all(
        entries.map(async (entry) => ({
          ...entry,
          buffer: await decodeSource(entry.src),
        }))
      );

      // Guard if user cancelled while decoding
      if (previewCtxRef.current !== ctx) return;

      const playable = decoded.filter((d) => d.buffer !== null);
      if (playable.length === 0) {
        await ctx.close().catch(() => {});
        previewCtxRef.current = null;
        setPreviewNote(
          "Chưa có track âm thanh nào sẵn sàng để nghe thử (hãy nạp BGM, Voice, Ambience hoặc bật SFX)."
        );
        return;
      }

      const startedNodes: AudioBufferSourceNode[] = [];
      const gainMap: Partial<Record<AudioMixerTrackId, GainNode>> = {};
      const loadedLabels: string[] = [];

      for (const item of playable) {
        const source = ctx.createBufferSource();
        source.buffer = item.buffer!;
        source.loop = item.loop;

        const gainNode = ctx.createGain();
        gainNode.gain.value = effectiveTrackStates[item.id].effectiveVolume;
        source.connect(gainNode);
        gainNode.connect(ctx.destination);

        const delaySec =
          Math.max(0, audioMixerV2?.tracks?.[item.id]?.delayMs ?? 0) / 1000;
        const locked = isTrackLockedForVeoLipSync(item.id, {
          hasVeoLipSyncScene,
          briefDeliveryMode,
        });
        source.start(ctx.currentTime + (locked ? 0 : delaySec));
        startedNodes.push(source);
        gainMap[item.id] = gainNode;
        loadedLabels.push(MIXER_TRACK_META[item.id].shortLabel);
      }

      previewSourcesRef.current = startedNodes;
      previewGainNodesRef.current = gainMap;
      setPreviewPlaying(true);
      setPreviewNote(
        `Đang nghe thử real-time: ${loadedLabels.join(" + ")} (kéo Gain / nhấn M / S để nghe đổi ngay)`
      );
    } catch {
      stopMixPreview();
      setPreviewNote("Không thể khởi tạo Web Audio Preview trên trình duyệt này.");
    } finally {
      setPreviewLoading(false);
    }
  }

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

        {/* Row: Grouped R2 BGM Dropdown (left) + Upload from Device button (right) */}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex-1 min-w-0">
            <select
              aria-label="Chọn nhạc nền từ kho R2"
              value={audioConfig.bgmTrackUrl || ""}
              disabled={loadingLibrary && bgmLibrary.length === 0}
              onChange={(e) => {
                const url = e.target.value;
                if (!url) {
                  patchAudio({
                    bgmTrackUrl: null,
                    bgmTrackTitle: null,
                    musicFile: null,
                    audioBeatMap: null,
                  });
                  return;
                }
                const picked = bgmLibrary.find((t) => t.audioUrl === url);
                if (picked) handlePickLibraryTrack(picked);
              }}
              className={
                isLightTheme
                  ? "w-full rounded-xl border border-cyan-300 bg-white px-3 py-2.5 text-xs font-medium text-zinc-800 outline-none focus:border-cyan-500"
                  : "w-full rounded-xl border border-white/15 bg-[#1b1633] px-3 py-2.5 text-xs font-medium text-purple-100 outline-none focus:border-cyan-400"
              }
            >
              <option value="">
                {loadingLibrary && bgmLibrary.length === 0
                  ? "Đang tải Kho Nhạc R2..."
                  : `-- Chọn nhạc từ Kho R2 (${bgmLibrary.length} bài) --`}
              </option>
              {(() => {
                const groups = new Map<string, BgmTrackItem[]>();
                for (const track of bgmLibrary) {
                  const groupName = (track.moodTag || "Khác").trim();
                  const list = groups.get(groupName) || [];
                  list.push(track);
                  groups.set(groupName, list);
                }
                return Array.from(groups.entries())
                  .sort(([a], [b]) => a.localeCompare(b, "vi"))
                  .map(([genreLabel, items]) => (
                    <optgroup key={genreLabel} label={genreLabel}>
                      {items.map((track) => (
                        <option key={track.id} value={track.audioUrl}>
                          {track.title} — {track.moodTag}
                        </option>
                      ))}
                    </optgroup>
                  ));
              })()}
            </select>
          </div>

          <label
            className={
              isLightTheme
                ? "inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-dashed border-cyan-400 bg-white px-3.5 py-2.5 text-xs font-semibold text-cyan-800 hover:bg-cyan-50"
                : "inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-dashed border-cyan-400/50 bg-cyan-500/10 px-3.5 py-2.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/20"
            }
          >
            {analyzingBeat ? (
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-cyan-400" />
            ) : (
              <Upload className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
            )}
            <span>
              {analyzingBeat ? "Đang tách & phân tích..." : "Upload nhạc từ thiết bị"}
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
        </div>

        {audioConfig.musicFile && !audioConfig.bgmTrackUrl && audioConfig.bgmTrackTitle && (
          <div
            className={
              isLightTheme
                ? "text-[11px] font-medium text-cyan-700"
                : "text-[11px] font-medium text-cyan-200"
            }
          >
            File nhạc từ thiết bị: <strong>{audioConfig.bgmTrackTitle}</strong>
          </div>
        )}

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

          {/* 5. P1.3 Audio Mixer V2 (Collapsible: AUD01 Ambience · AUD02 5-Track · AUD03 Smooth Ducking · AUD05 Loudnorm · AUD10/14/15) */}
          {onAudioMixerV2Change && (
            <div className="space-y-3 border-t border-white/10 pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowMixerV2((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-cyan-200 hover:text-white"
                >
                  <Sliders className="h-3.5 w-3.5 text-cyan-400" />
                  <span>
                    Audio Mixer V2 (5 Track · Gain/Mute/Solo · Ducking · Loudnorm)
                  </span>
                  {mixerV2Active && (
                    <span className="rounded-full border border-cyan-400/40 bg-cyan-500/20 px-2 py-0.5 text-[10px] font-bold text-cyan-200">
                      Đang bật V2
                    </span>
                  )}
                  {showMixerV2 ? (
                    <ChevronUp className="h-3.5 w-3.5 opacity-75" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5 opacity-75" />
                  )}
                </button>

                {showMixerV2 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={previewLoading}
                      onClick={handleToggleMixPreview}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        previewPlaying
                          ? "border-rose-400 bg-rose-500/25 text-rose-100 hover:bg-rose-500/35"
                          : "border-emerald-400/40 bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/30"
                      }`}
                    >
                      {previewLoading ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : previewPlaying ? (
                        <Square className="h-3 w-3" />
                      ) : (
                        <Play className="h-3 w-3" />
                      )}
                      <span>{previewPlaying ? "Dừng Mix" : "Nghe thử Mix"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleResetMixerV2}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-purple-200 hover:bg-white/10"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Đặt lại Mixer V2</span>
                    </button>
                  </div>
                )}
              </div>

              {showMixerV2 && (
                <div className="space-y-3 rounded-xl border border-cyan-400/20 bg-black/30 p-3">
                  {previewNote && (
                    <div className="rounded-lg border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-200">
                      {previewNote}
                    </div>
                  )}

                  {/* AUD01: Ambience / ASMR Track (Session-only local file or local preset, 0 R2 upload) */}
                  <div className="space-y-2 rounded-lg border border-white/10 bg-white/[0.03] p-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-emerald-200">
                        <input
                          type="checkbox"
                          checked={Boolean(audioMixerV2?.ambience?.enabled)}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            updateMixerV2((prev) => ({
                              ...prev,
                              ambience: {
                                enabled: checked,
                                url: prev.ambience?.url ?? null,
                                label: prev.ambience?.label ?? null,
                                localSessionOnly:
                                  prev.ambience?.localSessionOnly ?? false,
                              },
                            }));
                          }}
                          className="h-3.5 w-3.5 accent-emerald-400"
                        />
                        <span>Track 5 · Ambience / ASMR nền (AUD01 · 0 upload R2)</span>
                      </label>
                      {audioMixerV2?.ambience?.label && (
                        <span className="truncate text-[10px] text-emerald-300/90">
                          Đang chọn: {audioMixerV2.ambience.label}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-dashed border-emerald-400/40 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-100 hover:bg-emerald-500/20">
                        <Upload className="h-3 w-3" />
                        <span>Chọn file Ambience (.mp3/.wav/.m4a)</span>
                        <input
                          type="file"
                          accept="audio/*,.mp3,.wav,.m4a"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            patchAudio({ ambienceFile: f });
                            updateMixerV2((prev) => ({
                              ...prev,
                              ambience: {
                                enabled: true,
                                url: "",
                                label: f.name,
                                localSessionOnly: true,
                              },
                            }));
                            e.target.value = "";
                          }}
                        />
                      </label>

                      <button
                        type="button"
                        onClick={() => {
                          patchAudio({ ambienceFile: null });
                          updateMixerV2((prev) => ({
                            ...prev,
                            ambience: {
                              enabled: true,
                              url: "/sfx/whoosh.mp3",
                              label: "Whoosh mẫu cục bộ (/sfx/whoosh.mp3)",
                              localSessionOnly: false,
                            },
                          }));
                        }}
                        className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-purple-100 hover:bg-white/10"
                      >
                        Dùng mẫu cục bộ (/sfx/whoosh.mp3)
                      </button>

                      {(audioConfig.ambienceFile ||
                        audioMixerV2?.ambience?.url ||
                        audioMixerV2?.ambience?.enabled) && (
                        <button
                          type="button"
                          onClick={() => {
                            patchAudio({ ambienceFile: null });
                            updateMixerV2((prev) => {
                              const next = { ...prev };
                              delete next.ambience;
                              return next;
                            });
                          }}
                          className="rounded-lg border border-rose-400/30 bg-rose-500/15 px-2 py-1 text-[11px] font-medium text-rose-200 hover:bg-rose-500/25"
                        >
                          Xóa Ambience
                        </button>
                      )}
                    </div>

                    {audioMixerV2?.ambience?.enabled &&
                      audioMixerV2.ambience.localSessionOnly &&
                      !audioConfig.ambienceFile && (
                        <div className="text-[10px] text-amber-300">
                          File Ambience cục bộ chỉ lưu theo phiên — hãy chọn lại file trước khi xuất MP4.
                        </div>
                      )}
                  </div>

                  {/* AUD02 / AUD10 / AUD14 / AUD15: 5-Track Mixer Strips */}
                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold text-purple-200/85">
                      Bàn trộn 5 Track (Gain 0–200% · Mute/Solo · Fade · Delay · Time Stretch):
                    </div>
                    <div className="space-y-1.5">
                      {AUDIO_MIXER_TRACK_IDS.map((trackId) => {
                        const meta = MIXER_TRACK_META[trackId];
                        const cfg =
                          audioMixerV2?.tracks?.[trackId] ??
                          DEFAULT_AUDIO_TRACK_MIX;
                        const state = effectiveTrackStates[trackId];
                        const locked = isTrackLockedForVeoLipSync(trackId, {
                          hasVeoLipSyncScene,
                          briefDeliveryMode,
                        });
                        const hasSource =
                          trackId === "native"
                            ? audioConfig.keepNativeAudio
                            : trackId === "voice"
                              ? Boolean(audioConfig.voiceoverAudioUrl)
                              : trackId === "bgm"
                                ? Boolean(
                                    audioConfig.musicFile ||
                                      audioConfig.bgmTrackUrl
                                  )
                                : trackId === "ambience"
                                  ? Boolean(
                                      audioMixerV2?.ambience?.enabled &&
                                        (audioConfig.ambienceFile ||
                                          audioMixerV2.ambience.url)
                                    )
                                  : audioConfig.autoSfxMode !== "none";

                        return (
                          <div
                            key={trackId}
                            className={`space-y-1.5 rounded-lg border p-2 ${
                              state.audible && hasSource
                                ? "border-white/15 bg-white/[0.04]"
                                : "border-white/5 bg-black/20 opacity-65"
                            }`}
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`min-w-[155px] text-[11px] font-bold ${meta.accent}`}
                              >
                                {meta.label}
                              </span>
                              <input
                                type="range"
                                min={0}
                                max={200}
                                step={5}
                                value={cfg.gainPct}
                                onChange={(e) =>
                                  patchTrackMix(trackId, {
                                    gainPct: Number(e.target.value),
                                  })
                                }
                                aria-label={`Gain ${meta.shortLabel}`}
                                className="h-1.5 min-w-[90px] flex-1 cursor-pointer accent-cyan-400"
                              />
                              <span className="w-16 text-right font-mono text-[10px] text-purple-100">
                                {cfg.gainPct}% ({Math.round(state.effectiveVolume * 100)}%)
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  patchTrackMix(trackId, { muted: !cfg.muted })
                                }
                                className={`h-6 w-6 rounded text-[10px] font-bold transition-colors ${
                                  cfg.muted
                                    ? "bg-rose-500 text-white"
                                    : "border border-white/15 bg-white/5 text-purple-200 hover:bg-white/15"
                                }`}
                                title="Mute (Tắt tiếng track)"
                              >
                                M
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  patchTrackMix(trackId, { solo: !cfg.solo })
                                }
                                className={`h-6 w-6 rounded text-[10px] font-bold transition-colors ${
                                  cfg.solo
                                    ? "bg-amber-400 text-black"
                                    : "border border-white/15 bg-white/5 text-purple-200 hover:bg-white/15"
                                }`}
                                title="Solo (Chỉ nghe track này)"
                              >
                                S
                              </button>
                            </div>

                            {/* Compact per-track AUD10 Fade / AUD14 Delay / AUD15 Time Stretch */}
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-purple-200/80">
                              <label className="inline-flex items-center gap-1">
                                <span>Fade-in(s):</span>
                                <input
                                  type="number"
                                  min={0}
                                  max={3}
                                  step={0.1}
                                  value={cfg.fadeInSec ?? 0}
                                  onChange={(e) =>
                                    patchTrackMix(trackId, {
                                      fadeInSec: Math.max(
                                        0,
                                        Math.min(3, Number(e.target.value) || 0)
                                      ),
                                    })
                                  }
                                  className="w-12 rounded border border-white/15 bg-black/30 px-1 py-0.5 text-white"
                                />
                              </label>
                              <label className="inline-flex items-center gap-1">
                                <span>Fade-out(s):</span>
                                <input
                                  type="number"
                                  min={0}
                                  max={3}
                                  step={0.1}
                                  value={cfg.fadeOutSec ?? 0}
                                  onChange={(e) =>
                                    patchTrackMix(trackId, {
                                      fadeOutSec: Math.max(
                                        0,
                                        Math.min(3, Number(e.target.value) || 0)
                                      ),
                                    })
                                  }
                                  className="w-12 rounded border border-white/15 bg-black/30 px-1 py-0.5 text-white"
                                />
                              </label>
                              <label className="inline-flex items-center gap-1">
                                <span>Delay(ms):</span>
                                <input
                                  type="number"
                                  min={0}
                                  max={5000}
                                  step={50}
                                  disabled={locked}
                                  value={locked ? 0 : (cfg.delayMs ?? 0)}
                                  onChange={(e) =>
                                    patchTrackMix(trackId, {
                                      delayMs: Math.max(
                                        0,
                                        Math.min(
                                          5000,
                                          Math.round(Number(e.target.value) || 0)
                                        )
                                      ),
                                    })
                                  }
                                  className="w-14 rounded border border-white/15 bg-black/30 px-1 py-0.5 text-white disabled:cursor-not-allowed disabled:opacity-45"
                                />
                              </label>
                              <label className="inline-flex items-center gap-1">
                                <span>Tốc độ(×):</span>
                                <input
                                  type="number"
                                  min={0.75}
                                  max={1.5}
                                  step={0.05}
                                  disabled={locked}
                                  value={locked ? 1 : (cfg.timeStretch ?? 1)}
                                  onChange={(e) =>
                                    patchTrackMix(trackId, {
                                      timeStretch: Math.max(
                                        0.75,
                                        Math.min(
                                          1.5,
                                          Number(e.target.value) || 1
                                        )
                                      ),
                                    })
                                  }
                                  className="w-14 rounded border border-white/15 bg-black/30 px-1 py-0.5 text-white disabled:cursor-not-allowed disabled:opacity-45"
                                />
                              </label>
                              {locked && (
                                <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-amber-200">
                                  <Lock className="h-2.5 w-2.5" />
                                  Khóa Veo Lip-Sync
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* AUD03 Smooth Ducking + AUD05 Master Loudness Normalization */}
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {/* AUD03 Smooth Ducking */}
                    <div className="space-y-2 rounded-lg border border-white/10 bg-white/[0.03] p-2.5">
                      <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-violet-200">
                        <input
                          type="checkbox"
                          checked={Boolean(audioMixerV2?.ducking?.enabled)}
                          onChange={(e) => {
                            const enabled = e.target.checked;
                            updateMixerV2((prev) => ({
                              ...prev,
                              ducking: {
                                ...(prev.ducking ?? DEFAULT_AUDIO_DUCKING_V2),
                                enabled,
                              },
                            }));
                          }}
                          className="h-3.5 w-3.5 accent-violet-400"
                        />
                        <span>Smooth Ducking V2 (AUD03 · Attack/Release mượt)</span>
                      </label>

                      {audioMixerV2?.ducking?.enabled && (
                        <div className="grid grid-cols-2 gap-2 text-[10px] text-purple-100">
                          <label className="flex flex-col gap-0.5">
                            <span>Duck khi nói (5–40%)</span>
                            <input
                              type="number"
                              min={5}
                              max={40}
                              step={1}
                              value={audioMixerV2.ducking.duckGainPct}
                              onChange={(e) =>
                                updateMixerV2((prev) => ({
                                  ...prev,
                                  ducking: {
                                    ...(prev.ducking ?? DEFAULT_AUDIO_DUCKING_V2),
                                    enabled: true,
                                    duckGainPct: Math.max(
                                      5,
                                      Math.min(40, Number(e.target.value) || 12)
                                    ),
                                  },
                                }))
                              }
                              className="rounded border border-white/15 bg-black/30 px-1.5 py-1 text-white"
                            />
                          </label>
                          <label className="flex flex-col gap-0.5">
                            <span>B-roll im môi (15–80%)</span>
                            <input
                              type="number"
                              min={15}
                              max={80}
                              step={1}
                              value={audioMixerV2.ducking.brollGainPct}
                              onChange={(e) =>
                                updateMixerV2((prev) => ({
                                  ...prev,
                                  ducking: {
                                    ...(prev.ducking ?? DEFAULT_AUDIO_DUCKING_V2),
                                    enabled: true,
                                    brollGainPct: Math.max(
                                      15,
                                      Math.min(80, Number(e.target.value) || 38)
                                    ),
                                  },
                                }))
                              }
                              className="rounded border border-white/15 bg-black/30 px-1.5 py-1 text-white"
                            />
                          </label>
                          <label className="flex flex-col gap-0.5">
                            <span>Attack (0.05–1.0s)</span>
                            <input
                              type="number"
                              min={0.05}
                              max={1}
                              step={0.05}
                              value={audioMixerV2.ducking.attackSec}
                              onChange={(e) =>
                                updateMixerV2((prev) => ({
                                  ...prev,
                                  ducking: {
                                    ...(prev.ducking ?? DEFAULT_AUDIO_DUCKING_V2),
                                    enabled: true,
                                    attackSec: Math.max(
                                      0.05,
                                      Math.min(1, Number(e.target.value) || 0.25)
                                    ),
                                  },
                                }))
                              }
                              className="rounded border border-white/15 bg-black/30 px-1.5 py-1 text-white"
                            />
                          </label>
                          <label className="flex flex-col gap-0.5">
                            <span>Release (0.05–1.0s)</span>
                            <input
                              type="number"
                              min={0.05}
                              max={1}
                              step={0.05}
                              value={audioMixerV2.ducking.releaseSec}
                              onChange={(e) =>
                                updateMixerV2((prev) => ({
                                  ...prev,
                                  ducking: {
                                    ...(prev.ducking ?? DEFAULT_AUDIO_DUCKING_V2),
                                    enabled: true,
                                    releaseSec: Math.max(
                                      0.05,
                                      Math.min(1, Number(e.target.value) || 0.35)
                                    ),
                                  },
                                }))
                              }
                              className="rounded border border-white/15 bg-black/30 px-1.5 py-1 text-white"
                            />
                          </label>
                          <label className="col-span-2 inline-flex cursor-pointer items-center gap-1.5 text-[10px] text-purple-200">
                            <input
                              type="checkbox"
                              checked={
                                audioMixerV2.ducking.duckAmbience !== false
                              }
                              onChange={(e) =>
                                updateMixerV2((prev) => ({
                                  ...prev,
                                  ducking: {
                                    ...(prev.ducking ?? DEFAULT_AUDIO_DUCKING_V2),
                                    enabled: true,
                                    duckAmbience: e.target.checked,
                                  },
                                }))
                              }
                              className="h-3 w-3 accent-violet-400"
                            />
                            <span>Duck cả track Ambience khi có thoại</span>
                          </label>
                        </div>
                      )}
                    </div>

                    {/* AUD05 Master Loudness Normalization (Default OFF) */}
                    <div className="space-y-2 rounded-lg border border-white/10 bg-white/[0.03] p-2.5">
                      <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-amber-200">
                        <input
                          type="checkbox"
                          checked={Boolean(audioMixerV2?.loudness?.enabled)}
                          onChange={(e) => {
                            const enabled = e.target.checked;
                            updateMixerV2((prev) => ({
                              ...prev,
                              loudness: {
                                ...(prev.loudness ??
                                  DEFAULT_AUDIO_LOUDNESS_NORM),
                                enabled,
                              },
                            }));
                          }}
                          className="h-3.5 w-3.5 accent-amber-400"
                        />
                        <span>Loudness Normalization (AUD05 · Chuẩn hóa Master)</span>
                      </label>
                      <div className="text-[10px] text-purple-200/70">
                        Mặc định TẮT (giữ nguyên âm lượng v1). Bật để chuẩn hóa 1-pass `loudnorm` chuẩn TikTok (-16 LUFS).
                      </div>

                      {audioMixerV2?.loudness?.enabled && (
                        <div className="grid grid-cols-2 gap-2 text-[10px] text-purple-100">
                          <label className="flex flex-col gap-0.5">
                            <span>Target LUFS (-24..-12)</span>
                            <input
                              type="number"
                              min={-24}
                              max={-12}
                              step={0.5}
                              value={audioMixerV2.loudness.targetLufs ?? -16}
                              onChange={(e) =>
                                updateMixerV2((prev) => ({
                                  ...prev,
                                  loudness: {
                                    ...(prev.loudness ??
                                      DEFAULT_AUDIO_LOUDNESS_NORM),
                                    enabled: true,
                                    targetLufs: Math.max(
                                      -24,
                                      Math.min(
                                        -12,
                                        Number(e.target.value) || -16
                                      )
                                    ),
                                  },
                                }))
                              }
                              className="rounded border border-white/15 bg-black/30 px-1.5 py-1 text-white"
                            />
                          </label>
                          <label className="flex flex-col gap-0.5">
                            <span>True Peak dBTP (-3.0..-1.0)</span>
                            <input
                              type="number"
                              min={-3}
                              max={-1}
                              step={0.1}
                              value={audioMixerV2.loudness.truePeakDb ?? -1.5}
                              onChange={(e) =>
                                updateMixerV2((prev) => ({
                                  ...prev,
                                  loudness: {
                                    ...(prev.loudness ??
                                      DEFAULT_AUDIO_LOUDNESS_NORM),
                                    enabled: true,
                                    truePeakDb: Math.max(
                                      -3,
                                      Math.min(
                                        -1,
                                        Number(e.target.value) || -1.5
                                      )
                                    ),
                                  },
                                }))
                              }
                              className="rounded border border-white/15 bg-black/30 px-1.5 py-1 text-white"
                            />
                          </label>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* P2.2 Voice Processing Chain (AUD08 -> AUD04 -> AUD09 -> AUD06 -> AUD07) & AUD11 Limiter */}
                  <div className="space-y-2.5 rounded-lg border border-cyan-400/20 bg-cyan-950/15 p-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-semibold text-cyan-200">
                        Xử lý Giọng &amp; Peak Limiter (AUD04 · AUD06–09 · AUD11)
                      </div>
                      <label className="inline-flex items-center gap-1.5 text-[10px] text-purple-200">
                        <span>Áp cho:</span>
                        <select
                          value={audioMixerV2?.voiceProcessing?.target ?? "both"}
                          onChange={(e) => {
                            const target = e.target.value as AudioVoiceFxTarget;
                            updateMixerV2((prev) => ({
                              ...prev,
                              voiceProcessing: {
                                ...(prev.voiceProcessing ?? {}),
                                target,
                              },
                            }));
                          }}
                          className="rounded border border-white/15 bg-black/40 px-1.5 py-0.5 text-[10px] text-white"
                        >
                          <option value="both">Voice + Native</option>
                          <option value="voice">Chỉ Voiceover</option>
                          <option value="native">Chỉ Native</option>
                        </select>
                      </label>
                    </div>
                    <div className="text-[10px] text-purple-200/70">
                      Mặc định TẮT 100%. Thứ tự chuẩn: High-pass → Noise Reduction → De-esser → Compressor → EQ → Limiter.
                    </div>

                    <div className="grid gap-2 md:grid-cols-2">
                      {/* AUD08 High-pass */}
                      <div className="space-y-1.5 rounded border border-white/10 bg-black/25 p-2">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-cyan-100">
                          <input
                            type="checkbox"
                            checked={Boolean(audioMixerV2?.voiceProcessing?.highPass?.enabled)}
                            onChange={(e) => {
                              const enabled = e.target.checked;
                              updateMixerV2((prev) => ({
                                ...prev,
                                voiceProcessing: {
                                  ...(prev.voiceProcessing ?? {}),
                                  highPass: {
                                    ...(prev.voiceProcessing?.highPass ?? DEFAULT_AUDIO_HIGH_PASS),
                                    enabled,
                                  },
                                },
                              }));
                            }}
                            className="h-3.5 w-3.5 accent-cyan-400"
                          />
                          <span>AUD08 · Lọc rumble (&lt;80Hz)</span>
                        </label>
                        {audioMixerV2?.voiceProcessing?.highPass?.enabled && (
                          <label className="flex items-center justify-between gap-2 text-[10px] text-purple-200">
                            <span>Cutoff Hz (60–160): {audioMixerV2.voiceProcessing.highPass.cutoffHz ?? 80}Hz</span>
                            <input
                              type="range"
                              min={60}
                              max={160}
                              step={5}
                              value={audioMixerV2.voiceProcessing.highPass.cutoffHz ?? 80}
                              onChange={(e) =>
                                updateMixerV2((prev) => ({
                                  ...prev,
                                  voiceProcessing: {
                                    ...(prev.voiceProcessing ?? {}),
                                    highPass: {
                                      ...(prev.voiceProcessing?.highPass ?? DEFAULT_AUDIO_HIGH_PASS),
                                      enabled: true,
                                      cutoffHz: Number(e.target.value),
                                    },
                                  },
                                }))
                              }
                              className="w-24 accent-cyan-400"
                            />
                          </label>
                        )}
                      </div>

                      {/* AUD04 Noise Reduction */}
                      <div className="space-y-1.5 rounded border border-white/10 bg-black/25 p-2">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-cyan-100">
                          <input
                            type="checkbox"
                            checked={Boolean(audioMixerV2?.voiceProcessing?.noiseReduction?.enabled)}
                            onChange={(e) => {
                              const enabled = e.target.checked;
                              updateMixerV2((prev) => ({
                                ...prev,
                                voiceProcessing: {
                                  ...(prev.voiceProcessing ?? {}),
                                  noiseReduction: {
                                    ...(prev.voiceProcessing?.noiseReduction ?? DEFAULT_AUDIO_NOISE_REDUCTION),
                                    enabled,
                                  },
                                },
                              }));
                            }}
                            className="h-3.5 w-3.5 accent-cyan-400"
                          />
                          <span>AUD04 · Khử nhiễu nền (afftdn)</span>
                        </label>
                        {audioMixerV2?.voiceProcessing?.noiseReduction?.enabled && (
                          <div className="grid grid-cols-2 gap-1.5 text-[10px] text-purple-200">
                            <label className="flex flex-col gap-0.5">
                              <span>Noise floor ({audioMixerV2.voiceProcessing.noiseReduction.noiseFloorDb ?? -25} dB)</span>
                              <input
                                type="range"
                                min={-40}
                                max={-15}
                                step={1}
                                value={audioMixerV2.voiceProcessing.noiseReduction.noiseFloorDb ?? -25}
                                onChange={(e) =>
                                  updateMixerV2((prev) => ({
                                    ...prev,
                                    voiceProcessing: {
                                      ...(prev.voiceProcessing ?? {}),
                                      noiseReduction: {
                                        ...(prev.voiceProcessing?.noiseReduction ?? DEFAULT_AUDIO_NOISE_REDUCTION),
                                        enabled: true,
                                        noiseFloorDb: Number(e.target.value),
                                      },
                                    },
                                  }))
                                }
                                className="w-full accent-cyan-400"
                              />
                            </label>
                            <label className="flex flex-col gap-0.5">
                              <span>Giảm ({audioMixerV2.voiceProcessing.noiseReduction.reductionDb ?? 12} dB)</span>
                              <input
                                type="range"
                                min={6}
                                max={24}
                                step={1}
                                value={audioMixerV2.voiceProcessing.noiseReduction.reductionDb ?? 12}
                                onChange={(e) =>
                                  updateMixerV2((prev) => ({
                                    ...prev,
                                    voiceProcessing: {
                                      ...(prev.voiceProcessing ?? {}),
                                      noiseReduction: {
                                        ...(prev.voiceProcessing?.noiseReduction ?? DEFAULT_AUDIO_NOISE_REDUCTION),
                                        enabled: true,
                                        reductionDb: Number(e.target.value),
                                      },
                                    },
                                  }))
                                }
                                className="w-full accent-cyan-400"
                              />
                            </label>
                          </div>
                        )}
                      </div>

                      {/* AUD09 De-esser */}
                      <div className="space-y-1.5 rounded border border-white/10 bg-black/25 p-2">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-cyan-100">
                          <input
                            type="checkbox"
                            checked={Boolean(audioMixerV2?.voiceProcessing?.deEsser?.enabled)}
                            onChange={(e) => {
                              const enabled = e.target.checked;
                              updateMixerV2((prev) => ({
                                ...prev,
                                voiceProcessing: {
                                  ...(prev.voiceProcessing ?? {}),
                                  deEsser: {
                                    ...(prev.voiceProcessing?.deEsser ?? DEFAULT_AUDIO_DE_ESSER),
                                    enabled,
                                  },
                                },
                              }));
                            }}
                            className="h-3.5 w-3.5 accent-cyan-400"
                          />
                          <span>AUD09 · De-esser (giảm xì s/ch)</span>
                        </label>
                        {audioMixerV2?.voiceProcessing?.deEsser?.enabled && (
                          <label className="flex items-center justify-between gap-2 text-[10px] text-purple-200">
                            <span>Cường độ ({(audioMixerV2.voiceProcessing.deEsser.intensity ?? 0.4).toFixed(2)})</span>
                            <input
                              type="range"
                              min={0.1}
                              max={0.8}
                              step={0.05}
                              value={audioMixerV2.voiceProcessing.deEsser.intensity ?? 0.4}
                              onChange={(e) =>
                                updateMixerV2((prev) => ({
                                  ...prev,
                                  voiceProcessing: {
                                    ...(prev.voiceProcessing ?? {}),
                                    deEsser: {
                                      ...(prev.voiceProcessing?.deEsser ?? DEFAULT_AUDIO_DE_ESSER),
                                      enabled: true,
                                      intensity: Number(e.target.value),
                                    },
                                  },
                                }))
                              }
                              className="w-24 accent-cyan-400"
                            />
                          </label>
                        )}
                      </div>

                      {/* AUD06 Voice Compressor */}
                      <div className="space-y-1.5 rounded border border-white/10 bg-black/25 p-2">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-cyan-100">
                          <input
                            type="checkbox"
                            checked={Boolean(audioMixerV2?.voiceProcessing?.compressor?.enabled)}
                            onChange={(e) => {
                              const enabled = e.target.checked;
                              updateMixerV2((prev) => ({
                                ...prev,
                                voiceProcessing: {
                                  ...(prev.voiceProcessing ?? {}),
                                  compressor: {
                                    ...(prev.voiceProcessing?.compressor ?? DEFAULT_AUDIO_COMPRESSOR),
                                    enabled,
                                  },
                                },
                              }));
                            }}
                            className="h-3.5 w-3.5 accent-cyan-400"
                          />
                          <span>AUD06 · Voice Compressor</span>
                        </label>
                        {audioMixerV2?.voiceProcessing?.compressor?.enabled && (
                          <div className="grid grid-cols-3 gap-1.5 text-[10px] text-purple-200">
                            <label className="flex flex-col gap-0.5">
                              <span>Ngưỡng ({audioMixerV2.voiceProcessing.compressor.thresholdDb ?? -18}dB)</span>
                              <input
                                type="range"
                                min={-30}
                                max={-6}
                                step={1}
                                value={audioMixerV2.voiceProcessing.compressor.thresholdDb ?? -18}
                                onChange={(e) =>
                                  updateMixerV2((prev) => ({
                                    ...prev,
                                    voiceProcessing: {
                                      ...(prev.voiceProcessing ?? {}),
                                      compressor: {
                                        ...(prev.voiceProcessing?.compressor ?? DEFAULT_AUDIO_COMPRESSOR),
                                        enabled: true,
                                        thresholdDb: Number(e.target.value),
                                      },
                                    },
                                  }))
                                }
                                className="w-full accent-cyan-400"
                              />
                            </label>
                            <label className="flex flex-col gap-0.5">
                              <span>Ratio ({audioMixerV2.voiceProcessing.compressor.ratio ?? 3}:1)</span>
                              <input
                                type="range"
                                min={1.5}
                                max={8}
                                step={0.5}
                                value={audioMixerV2.voiceProcessing.compressor.ratio ?? 3}
                                onChange={(e) =>
                                  updateMixerV2((prev) => ({
                                    ...prev,
                                    voiceProcessing: {
                                      ...(prev.voiceProcessing ?? {}),
                                      compressor: {
                                        ...(prev.voiceProcessing?.compressor ?? DEFAULT_AUDIO_COMPRESSOR),
                                        enabled: true,
                                        ratio: Number(e.target.value),
                                      },
                                    },
                                  }))
                                }
                                className="w-full accent-cyan-400"
                              />
                            </label>
                            <label className="flex flex-col gap-0.5">
                              <span>Makeup (+{audioMixerV2.voiceProcessing.compressor.makeupDb ?? 2}dB)</span>
                              <input
                                type="range"
                                min={0}
                                max={6}
                                step={0.5}
                                value={audioMixerV2.voiceProcessing.compressor.makeupDb ?? 2}
                                onChange={(e) =>
                                  updateMixerV2((prev) => ({
                                    ...prev,
                                    voiceProcessing: {
                                      ...(prev.voiceProcessing ?? {}),
                                      compressor: {
                                        ...(prev.voiceProcessing?.compressor ?? DEFAULT_AUDIO_COMPRESSOR),
                                        enabled: true,
                                        makeupDb: Number(e.target.value),
                                      },
                                    },
                                  }))
                                }
                                className="w-full accent-cyan-400"
                              />
                            </label>
                          </div>
                        )}
                      </div>

                      {/* AUD07 Voice EQ */}
                      <div className="space-y-1.5 rounded border border-white/10 bg-black/25 p-2">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-cyan-100">
                          <input
                            type="checkbox"
                            checked={Boolean(audioMixerV2?.voiceProcessing?.eq?.enabled)}
                            onChange={(e) => {
                              const enabled = e.target.checked;
                              updateMixerV2((prev) => ({
                                ...prev,
                                voiceProcessing: {
                                  ...(prev.voiceProcessing ?? {}),
                                  eq: {
                                    ...(prev.voiceProcessing?.eq ?? DEFAULT_AUDIO_VOICE_EQ),
                                    enabled,
                                  },
                                },
                              }));
                            }}
                            className="h-3.5 w-3.5 accent-cyan-400"
                          />
                          <span>AUD07 · Voice EQ</span>
                        </label>
                        {audioMixerV2?.voiceProcessing?.eq?.enabled && (
                          <div className="space-y-1.5 text-[10px] text-purple-200">
                            <div className="flex flex-wrap gap-1">
                              {VOICE_EQ_PRESET_DEFS.map((p) => {
                                const active = (audioMixerV2.voiceProcessing?.eq?.preset ?? "warm") === p.id;
                                return (
                                  <button
                                    key={p.id}
                                    type="button"
                                    onClick={() =>
                                      updateMixerV2((prev) => ({
                                        ...prev,
                                        voiceProcessing: {
                                          ...(prev.voiceProcessing ?? {}),
                                          eq: {
                                            ...(prev.voiceProcessing?.eq ?? DEFAULT_AUDIO_VOICE_EQ),
                                            enabled: true,
                                            preset: p.id as AudioVoiceEqPreset,
                                          },
                                        },
                                      }))
                                    }
                                    className={`rounded px-2 py-0.5 font-semibold transition-colors ${
                                      active
                                        ? "bg-cyan-500 text-slate-950"
                                        : "border border-white/15 bg-white/5 text-purple-100 hover:bg-white/15"
                                    }`}
                                  >
                                    {p.label}
                                  </button>
                                );
                              })}
                            </div>
                            {audioMixerV2.voiceProcessing.eq.preset === "custom" && (
                              <div className="grid grid-cols-2 gap-1.5">
                                <label className="flex flex-col gap-0.5">
                                  <span>Ấm 200Hz ({audioMixerV2.voiceProcessing.eq.lowGainDb ?? 0}dB)</span>
                                  <input
                                    type="range"
                                    min={-6}
                                    max={6}
                                    step={0.5}
                                    value={audioMixerV2.voiceProcessing.eq.lowGainDb ?? 0}
                                    onChange={(e) =>
                                      updateMixerV2((prev) => ({
                                        ...prev,
                                        voiceProcessing: {
                                          ...(prev.voiceProcessing ?? {}),
                                          eq: {
                                            ...(prev.voiceProcessing?.eq ?? DEFAULT_AUDIO_VOICE_EQ),
                                            enabled: true,
                                            preset: "custom",
                                            lowGainDb: Number(e.target.value),
                                          },
                                        },
                                      }))
                                    }
                                    className="w-full accent-cyan-400"
                                  />
                                </label>
                                <label className="flex flex-col gap-0.5">
                                  <span>Rõ 3.5kHz ({audioMixerV2.voiceProcessing.eq.presenceGainDb ?? 0}dB)</span>
                                  <input
                                    type="range"
                                    min={-6}
                                    max={6}
                                    step={0.5}
                                    value={audioMixerV2.voiceProcessing.eq.presenceGainDb ?? 0}
                                    onChange={(e) =>
                                      updateMixerV2((prev) => ({
                                        ...prev,
                                        voiceProcessing: {
                                          ...(prev.voiceProcessing ?? {}),
                                          eq: {
                                            ...(prev.voiceProcessing?.eq ?? DEFAULT_AUDIO_VOICE_EQ),
                                            enabled: true,
                                            preset: "custom",
                                            presenceGainDb: Number(e.target.value),
                                          },
                                        },
                                      }))
                                    }
                                    className="w-full accent-cyan-400"
                                  />
                                </label>
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      {/* AUD11 Master Peak Limiter */}
                      <div className="space-y-1.5 rounded border border-white/10 bg-black/25 p-2">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-amber-200">
                          <input
                            type="checkbox"
                            checked={Boolean(audioMixerV2?.limiter?.enabled)}
                            onChange={(e) => {
                              const enabled = e.target.checked;
                              updateMixerV2((prev) => ({
                                ...prev,
                                limiter: {
                                  ...(prev.limiter ?? DEFAULT_AUDIO_LIMITER),
                                  enabled,
                                },
                              }));
                            }}
                            className="h-3.5 w-3.5 accent-amber-400"
                          />
                          <span>AUD11 · Peak Limiter tùy chỉnh</span>
                        </label>
                        {audioMixerV2?.limiter?.enabled && (
                          <label className="flex items-center justify-between gap-2 text-[10px] text-purple-200">
                            <span>Trần ceiling ({(audioMixerV2.limiter.ceilingDb ?? -0.5).toFixed(1)} dBFS)</span>
                            <input
                              type="range"
                              min={-3.0}
                              max={-0.1}
                              step={0.1}
                              value={audioMixerV2.limiter.ceilingDb ?? -0.5}
                              onChange={(e) =>
                                updateMixerV2((prev) => ({
                                  ...prev,
                                  limiter: {
                                    ...(prev.limiter ?? DEFAULT_AUDIO_LIMITER),
                                    enabled: true,
                                    ceilingDb: Number(e.target.value),
                                  },
                                }))
                              }
                              className="w-24 accent-amber-400"
                            />
                          </label>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

