"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  CloudUpload,
  Download,
  Film,
  Loader2,
  Mic,
  Music,
  Scissors,
  Sparkles,
  Trash2,
  Type,
  Upload,
  Wand2,
} from "lucide-react";
import { uploadFileToServer } from "@/lib/utils";
import { getAutoEditPresetForBrief } from "@/lib/ai/skills/auto-edit-pacing.skill";
import type { VideoAsset } from "@/db/schema";
import type { VideoFormat } from "@/types/agent";

export interface StitchSceneInput {
  sceneNumber: number;
  title: string;
  videoUrl: string;
  defaultText?: string;
}

interface EditableSceneClip extends StitchSceneInput {
  overlayText: string;
  trimStartSec: string; // "" or number string
  trimDurationSec: string; // "" = full clip
  speed: number; // 0.8 | 1 | 1.25 | 1.5
}

type TextStylePreset = "tiktok_pill" | "viral_yellow" | "minimal_editorial";
type TextPosition = "top" | "center" | "bottom";

interface VideoStitcherProps {
  briefId: number;
  productName: string;
  briefFormat?: VideoFormat | null;
  briefScenario?: string | null;
  briefAestheticStyle?: string | null;
  defaultVoiceModel?: string | null;
  defaultVoiceRate?: string | null;
  initialVoiceoverScript?: string | null;
  savedVoiceoverAudioUrl?: string | null;
  scenes: StitchSceneInput[];
  savedFinalMp4Url?: string | null;
  onAssetUpdated: (asset: VideoAsset) => void;
  onFinalSaved: (finalMp4Url: string | null) => void;
}

/**
 * Renders crisp Vietnamese Unicode text onto a transparent PNG using HTML5 Canvas
 * so FFmpeg.wasm can overlay it cleanly without missing-font/diacritic issues.
 */
async function renderVietnameseOverlayPng(params: {
  text: string;
  width: number;
  height: number;
  preset: TextStylePreset;
  position: TextPosition;
}): Promise<Uint8Array> {
  const canvas = document.createElement("canvas");
  canvas.width = params.width;
  canvas.height = params.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D không khả dụng.");

  ctx.clearRect(0, 0, params.width, params.height);

  const fontSize = Math.round(params.width * 0.048);
  const lineHeight = Math.round(fontSize * 1.38);
  const maxTextWidth = Math.round(params.width * 0.82);
  ctx.font = `700 ${fontSize}px "Be Vietnam Pro", system-ui, -apple-system, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  // Word-wrap Vietnamese text cleanly
  const paragraphs = params.text.trim().split("\n");
  const lines: string[] = [];
  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width > maxTextWidth && current) {
        lines.push(current);
        current = word;
      } else {
        current = candidate;
      }
    }
    if (current) lines.push(current);
  }

  const totalHeight = lines.length * lineHeight;
  const startY =
    params.position === "top"
      ? Math.round(params.height * 0.16)
      : params.position === "bottom"
        ? Math.round(params.height * 0.76) - totalHeight / 2
        : Math.round(params.height * 0.48) - totalHeight / 2;

  const centerX = Math.round(params.width / 2);
  const padX = Math.round(fontSize * 0.65);
  const padY = Math.round(fontSize * 0.35);

  lines.forEach((line, idx) => {
    const y = startY + idx * lineHeight;
    const textW = ctx.measureText(line).width;

    if (params.preset === "tiktok_pill") {
      const boxW = textW + padX * 2;
      const boxH = fontSize + padY * 1.6;
      const boxX = centerX - boxW / 2;
      const boxY = y - boxH / 2;
      const r = Math.round(fontSize * 0.35);

      ctx.fillStyle = "rgba(18, 15, 36, 0.78)";
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, boxW, boxH, r);
      ctx.fill();

      ctx.fillStyle = "#ffffff";
      ctx.fillText(line, centerX, y + 1);
    } else if (params.preset === "viral_yellow") {
      ctx.lineWidth = Math.max(4, Math.round(fontSize * 0.16));
      ctx.strokeStyle = "rgba(15, 10, 28, 0.95)";
      ctx.lineJoin = "round";
      ctx.strokeText(line, centerX, y);

      ctx.fillStyle = "#fde047";
      ctx.fillText(line, centerX, y);
    } else {
      ctx.shadowColor = "rgba(0, 0, 0, 0.75)";
      ctx.shadowBlur = Math.round(fontSize * 0.35);
      ctx.shadowOffsetY = 2;
      ctx.fillStyle = "#ffffff";
      ctx.fillText(line, centerX, y);
      ctx.shadowColor = "transparent";
      ctx.shadowBlur = 0;
    }
  });

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Xuất PNG text thất bại."))),
      "image/png"
    );
  });
  return new Uint8Array(await blob.arrayBuffer());
}

export function VideoStitcher({
  briefId,
  productName,
  briefFormat,
  briefScenario,
  briefAestheticStyle,
  defaultVoiceModel,
  defaultVoiceRate,
  initialVoiceoverScript,
  savedVoiceoverAudioUrl,
  scenes,
  savedFinalMp4Url,
  onAssetUpdated,
  onFinalSaved,
}: VideoStitcherProps) {
  const smartPreset = getAutoEditPresetForBrief({
    format: briefFormat,
    scenario: briefScenario,
    aestheticStyle: briefAestheticStyle,
  });

  const [ordered, setOrdered] = useState<EditableSceneClip[]>(() =>
    scenes.map((s) => ({
      ...s,
      overlayText: s.defaultText || "",
      trimStartSec: "",
      trimDurationSec: "",
      speed: 1,
    }))
  );

  // Auto-Edit Text & Transition Config (initialized from Skill 06)
  const [enableTextOverlay, setEnableTextOverlay] = useState(true);
  const [textPreset, setTextPreset] = useState<TextStylePreset>(
    smartPreset.textPreset
  );
  const [textPosition, setTextPosition] = useState<TextPosition>(
    smartPreset.textPosition
  );
  const [transitionMode, setTransitionMode] = useState<"cut" | "fade">(
    smartPreset.transitionMode
  );

  function handleApplySmartPreset() {
    setEnableTextOverlay(true);
    setTextPreset(smartPreset.textPreset);
    setTextPosition(smartPreset.textPosition);
    setTransitionMode(smartPreset.transitionMode);
    setOrdered((prev) =>
      prev.map((clip) => ({
        ...clip,
        speed: smartPreset.recommendedSpeed,
        overlayText: clip.overlayText || clip.defaultText || "",
      }))
    );
  }

  // Voiceover Config
  const [voiceScript, setVoiceScript] = useState(initialVoiceoverScript || "");
  const [voiceModel, setVoiceModel] = useState(
    defaultVoiceModel || "vi-VN-HoaiMyNeural"
  );
  const [voiceRate, setVoiceRate] = useState(defaultVoiceRate || "+5%");
  const [exportQuality, setExportQuality] = useState<"720p" | "1080p">("1080p");
  const [generatingVoice, setGeneratingVoice] = useState(false);
  const [uploadingVoice, setUploadingVoice] = useState(false);

  const [musicFile, setMusicFile] = useState<File | null>(null);
  const [voiceDurationSec, setVoiceDurationSec] = useState<number | null>(null);
  const [stitching, setStitching] = useState(false);
  const [progressText, setProgressText] = useState("");
  const [localOutputUrl, setLocalOutputUrl] = useState<string | null>(null);
  const [localOutputBlob, setLocalOutputBlob] = useState<Blob | null>(null);
  const [uploadingBlob, setUploadingBlob] = useState(false);
  const [deletingFinal, setDeletingFinal] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ffmpegRef = useRef<unknown>(null);

  useEffect(() => {
    setVoiceScript(initialVoiceoverScript || "");
  }, [initialVoiceoverScript]);

  useEffect(() => {
    if (!savedVoiceoverAudioUrl) {
      setVoiceDurationSec(null);
      return;
    }
    let cancelled = false;
    const audio = new Audio(savedVoiceoverAudioUrl);
    const onLoaded = () => {
      if (!cancelled && Number.isFinite(audio.duration)) {
        setVoiceDurationSec(Math.round(audio.duration * 10) / 10);
      }
    };
    audio.addEventListener("loadedmetadata", onLoaded);
    return () => {
      cancelled = true;
      audio.removeEventListener("loadedmetadata", onLoaded);
    };
  }, [savedVoiceoverAudioUrl]);

  const estimatedVideoDurationSec = ordered.reduce((sum, clip) => {
    const dur = Number(clip.trimDurationSec);
    const baseSec = Number.isFinite(dur) && dur > 0.5 ? dur : 5;
    const speedFactor = clip.speed && clip.speed > 0 ? clip.speed : 1;
    return sum + baseSec / speedFactor;
  }, 0);

  useEffect(() => {
    setOrdered((prev) => {
      const existingMap = new Map(scenes.map((s) => [s.sceneNumber, s]));
      const kept = prev
        .filter((p) => existingMap.has(p.sceneNumber))
        .map((p) => {
          const latest = existingMap.get(p.sceneNumber)!;
          return {
            ...p,
            title: latest.title,
            videoUrl: latest.videoUrl,
            defaultText: latest.defaultText,
          };
        });
      const existingNums = new Set(kept.map((k) => k.sceneNumber));
      const added: EditableSceneClip[] = scenes
        .filter((s) => !existingNums.has(s.sceneNumber))
        .map((s) => ({
          ...s,
          overlayText: s.defaultText || "",
          trimStartSec: "",
          trimDurationSec: "",
          speed: 1,
        }));
      return [...kept, ...added];
    });
  }, [scenes]);

  function moveScene(index: number, delta: -1 | 1) {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= ordered.length) return;
    const copy = [...ordered];
    const [item] = copy.splice(index, 1);
    copy.splice(nextIdx, 0, item);
    setOrdered(copy);
  }

  function updateClip(index: number, patch: Partial<EditableSceneClip>) {
    setOrdered((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item))
    );
  }

  function handleAutoFillFromBrief() {
    setEnableTextOverlay(true);
    setOrdered((prev) =>
      prev.map((item) => ({
        ...item,
        overlayText: item.defaultText || item.overlayText,
      }))
    );
  }

  async function handleGenerateVoice() {
    if (!voiceScript.trim()) {
      setError("Hãy nhập lời thoại tiếng Việt trước khi tạo giọng đọc KOC.");
      return;
    }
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
      const json = (await res.json()) as { videoAsset?: VideoAsset; error?: string };
      if (!res.ok || !json.videoAsset) {
        throw new Error(json.error || "Tạo giọng đọc KOC thất bại.");
      }
      onAssetUpdated(json.videoAsset);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi tạo giọng đọc.");
    } finally {
      setGeneratingVoice(false);
    }
  }

  async function handleUploadCustomVoice(file: File) {
    setError(null);
    setUploadingVoice(true);
    try {
      const audioUrl = await uploadFileToServer(file, "videos");
      const res = await fetch("/api/producer/voice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          briefId,
          action: "upload",
          audioUrl,
        }),
      });
      const json = (await res.json()) as { videoAsset?: VideoAsset; error?: string };
      if (!res.ok || !json.videoAsset) {
        throw new Error(json.error || "Lưu file giọng đọc thất bại.");
      }
      onAssetUpdated(json.videoAsset);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi upload giọng đọc.");
    } finally {
      setUploadingVoice(false);
    }
  }

  async function handleDeleteVoice() {
    setError(null);
    try {
      const res = await fetch("/api/producer/voice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ briefId, action: "delete" }),
      });
      const json = (await res.json()) as { videoAsset?: VideoAsset; error?: string };
      if (!res.ok || !json.videoAsset) {
        throw new Error(json.error || "Xóa giọng đọc thất bại.");
      }
      onAssetUpdated(json.videoAsset);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi xóa giọng đọc.");
    }
  }

  async function handleStitch() {
    if (ordered.length === 0) return;
    setError(null);
    setStitching(true);
    setProgressText("Đang khởi tạo FFmpeg.wasm Auto-Editor trên trình duyệt...");

    try {
      const { FFmpeg } = await import("@ffmpeg/ffmpeg");
      const { fetchFile, toBlobURL } = await import("@ffmpeg/util");

      let ffmpeg = ffmpegRef.current as InstanceType<typeof FFmpeg> | null;
      if (!ffmpeg) {
        ffmpeg = new FFmpeg();
        const baseURL = "https://unpkg.com/@ffmpeg/core@0.12.6/dist/umd";
        await ffmpeg.load({
          coreURL: await toBlobURL(
            `${baseURL}/ffmpeg-core.js`,
            "text/javascript"
          ),
          wasmURL: await toBlobURL(
            `${baseURL}/ffmpeg-core.wasm`,
            "application/wasm"
          ),
        });
        ffmpegRef.current = ffmpeg;
      }

      const targetW = exportQuality === "1080p" ? 1080 : 720;
      const targetH = exportQuality === "1080p" ? 1920 : 1280;
      const normalizedFiles: string[] = [];
      const tempFiles = new Set<string>(["concat.txt", "voice.mp3", "bgm.mp3", "output.mp4"]);

      try {
      for (let i = 0; i < ordered.length; i++) {
        const scene = ordered[i];
        setProgressText(
          `Đang dựng Cảnh ${scene.sceneNumber} (${i + 1}/${ordered.length}) · Trim, Speed, Text...`
        );
        const rawName = `raw_${i}.mp4`;
        const normName = `norm_${i}.mp4`;
        const overlayName = `overlay_${i}.png`;
        tempFiles.add(rawName);
        tempFiles.add(normName);
        await ffmpeg.writeFile(rawName, await fetchFile(scene.videoUrl));

        const trimStart = Number(scene.trimStartSec);
        const trimDur = Number(scene.trimDurationSec);
        const inputArgs: string[] = [];
        if (Number.isFinite(trimStart) && trimStart > 0) {
          inputArgs.push("-ss", String(trimStart));
        }
        inputArgs.push("-i", rawName);
        if (Number.isFinite(trimDur) && trimDur > 0.5) {
          inputArgs.push("-t", String(trimDur));
        }

        const speedFactor =
          scene.speed && scene.speed !== 1 ? Number(scene.speed) : 1;
        const baseFilters: string[] = [
          `scale=${targetW}:${targetH}:force_original_aspect_ratio=increase`,
          `crop=${targetW}:${targetH}`,
        ];
        if (speedFactor !== 1) {
          baseFilters.push(`setpts=PTS/${speedFactor.toFixed(2)}`);
        }
        baseFilters.push("fps=30");
        if (transitionMode === "fade" && i > 0) {
          baseFilters.push("fade=t=in:st=0:d=0.25");
        }

        const overlayStr = enableTextOverlay ? scene.overlayText.trim() : "";

        if (overlayStr) {
          const pngBytes = await renderVietnameseOverlayPng({
            text: overlayStr,
            width: targetW,
            height: targetH,
            preset: textPreset,
            position: textPosition,
          });
          tempFiles.add(overlayName);
          await ffmpeg.writeFile(overlayName, pngBytes);

          await ffmpeg.exec([
            ...inputArgs,
            "-i",
            overlayName,
            "-filter_complex",
            `[0:v]${baseFilters.join(",")}[bg];[bg][1:v]overlay=0:0,format=yuv420p[vout]`,
            "-map",
            "[vout]",
            "-c:v",
            "libx264",
            "-preset",
            "ultrafast",
            "-crf",
            exportQuality === "1080p" ? "21" : "23",
            "-an",
            normName,
          ]);
          await ffmpeg.deleteFile(overlayName).catch(() => {});
        } else {
          baseFilters.push("format=yuv420p");
          await ffmpeg.exec([
            ...inputArgs,
            "-vf",
            baseFilters.join(","),
            "-c:v",
            "libx264",
            "-preset",
            "ultrafast",
            "-crf",
            exportQuality === "1080p" ? "21" : "23",
            "-an",
            normName,
          ]);
        }

        // Free raw scene immediately to keep browser virtual RAM low
        await ffmpeg.deleteFile(rawName).catch(() => {});
        normalizedFiles.push(normName);
      }

      setProgressText("Đang ghép Timeline hoàn chỉnh...");
      const concatList = normalizedFiles.map((f) => `file '${f}'`).join("\n");
      await ffmpeg.writeFile(
        "concat.txt",
        new TextEncoder().encode(concatList)
      );

      const hasVoice = Boolean(savedVoiceoverAudioUrl);
      const hasMusic = Boolean(musicFile);

      if (hasVoice && savedVoiceoverAudioUrl) {
        setProgressText("Đang tải giọng đọc KOC...");
        await ffmpeg.writeFile("voice.mp3", await fetchFile(savedVoiceoverAudioUrl));
      }
      if (hasMusic && musicFile) {
        setProgressText("Đang tải nhạc nền MP3...");
        await ffmpeg.writeFile("bgm.mp3", await fetchFile(musicFile));
      }

      if (hasVoice && hasMusic) {
        setProgressText("Đang mix Giọng KOC (100%) + Nhạc nền (18%) & xuất MP4...");
        await ffmpeg.exec([
          "-f",
          "concat",
          "-safe",
          "0",
          "-i",
          "concat.txt",
          "-i",
          "voice.mp3",
          "-i",
          "bgm.mp3",
          "-filter_complex",
          "[1:a]volume=1.0[v];[2:a]volume=0.18[m];[v][m]amix=inputs=2:duration=longest:dropout_transition=2[aout]",
          "-map",
          "0:v:0",
          "-map",
          "[aout]",
          "-c:v",
          "copy",
          "-c:a",
          "aac",
          "-b:a",
          "128k",
          "-shortest",
          "-movflags",
          "+faststart",
          "output.mp4",
        ]);
      } else if (hasVoice) {
        setProgressText("Đang lồng giọng đọc KOC & xuất MP4...");
        await ffmpeg.exec([
          "-f",
          "concat",
          "-safe",
          "0",
          "-i",
          "concat.txt",
          "-i",
          "voice.mp3",
          "-map",
          "0:v:0",
          "-map",
          "1:a:0",
          "-c:v",
          "copy",
          "-c:a",
          "aac",
          "-b:a",
          "128k",
          "-shortest",
          "-movflags",
          "+faststart",
          "output.mp4",
        ]);
      } else if (hasMusic) {
        setProgressText("Đang ghép nhạc nền MP3 & xuất MP4...");
        await ffmpeg.exec([
          "-f",
          "concat",
          "-safe",
          "0",
          "-i",
          "concat.txt",
          "-i",
          "bgm.mp3",
          "-c:v",
          "copy",
          "-c:a",
          "aac",
          "-b:a",
          "128k",
          "-shortest",
          "-movflags",
          "+faststart",
          "output.mp4",
        ]);
      } else {
        await ffmpeg.exec([
          "-f",
          "concat",
          "-safe",
          "0",
          "-i",
          "concat.txt",
          "-c:v",
          "copy",
          "-movflags",
          "+faststart",
          "output.mp4",
        ]);
      }

      const data = await ffmpeg.readFile("output.mp4");
      const bytes =
        data instanceof Uint8Array
          ? new Uint8Array(data)
          : new TextEncoder().encode(String(data));
      const blob = new Blob([bytes], { type: "video/mp4" });
      if (localOutputUrl) URL.revokeObjectURL(localOutputUrl);
      const objectUrl = URL.createObjectURL(blob);

      setLocalOutputBlob(blob);
      setLocalOutputUrl(objectUrl);
      setProgressText("Hoàn tất! Sẵn sàng tải MP4 chuẩn 9:16.");
      } finally {
        // Always clean FFmpeg virtual filesystem to prevent browser RAM leak across multiple exports
        for (const f of tempFiles) {
          await ffmpeg.deleteFile(f).catch(() => {});
        }
      }
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Ghép video bằng FFmpeg.wasm thất bại. Hãy thử lại."
      );
    } finally {
      setStitching(false);
    }
  }

  async function handleSaveToCloud() {
    if (!localOutputBlob) return;
    setUploadingBlob(true);
    setError(null);
    try {
      const file = new File(
        [localOutputBlob],
        `final-tiktok-${briefId}.mp4`,
        { type: "video/mp4" }
      );
      const url = await uploadFileToServer(file, "final");
      const res = await fetch("/api/producer/final", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ briefId, finalMp4Url: url }),
      });
      if (!res.ok) throw new Error("Lưu đường dẫn MP4 vào Neon thất bại.");
      onFinalSaved(url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lưu cloud thất bại.");
    } finally {
      setUploadingBlob(false);
    }
  }

  async function handleDeleteSavedFinal() {
    setDeletingFinal(true);
    setError(null);
    try {
      const res = await fetch("/api/producer/final", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ briefId }),
      });
      if (!res.ok) throw new Error("Xóa MP4 thất bại.");
      onFinalSaved(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi xóa video.");
    } finally {
      setDeletingFinal(false);
    }
  }

  const previewUrl = localOutputUrl || savedFinalMp4Url;

  return (
    <div className="studio-dark-panel space-y-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-base font-bold text-white">
            <Film className="h-4 w-4 text-violet-400" />
            Bước 5–6: Auto-Edit Video Studio (Text Hook tiếng Việt, Trim, Speed, Voiceover &amp; Export 9:16)
          </h3>
          <p className="mt-0.5 text-xs text-purple-200/70">
            Tự động đốt chữ Text Hook tiếng Việt nét căng bằng Canvas, cắt tỉa &amp; chỉnh tốc độ từng cảnh, chuyển cảnh Fade và mix Giọng KOC (100%) + Nhạc nền (18%) ngay trên trình duyệt.
          </p>
        </div>
        {ordered.length > 0 && (
          <button
            type="button"
            onClick={handleAutoFillFromBrief}
            className="inline-flex items-center gap-1.5 rounded-xl border border-violet-400/30 bg-violet-500/15 px-3 py-1.5 text-xs font-semibold text-violet-200 hover:bg-violet-500/25"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Auto-Fill Text từ Brief</span>
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-400/30 bg-rose-500/15 p-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* KOC Voiceover Studio */}
      <div className="studio-dark-subcard space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-violet-300">
            <Mic className="h-4 w-4 text-violet-400" />
            <span>Giọng đọc KOC (Voiceover tiếng Việt)</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={voiceModel}
              onChange={(e) => setVoiceModel(e.target.value)}
              className="rounded-lg border border-white/15 bg-[#1b1633] px-2.5 py-1 text-xs text-purple-100"
            >
              <option value="vi-VN-HoaiMyNeural">Nữ · Hoài My (Neural)</option>
              <option value="vi-VN-NamMinhNeural">Nam · Nam Minh (Neural)</option>
            </select>
            <select
              value={voiceRate}
              onChange={(e) => setVoiceRate(e.target.value)}
              className="rounded-lg border border-white/15 bg-[#1b1633] px-2.5 py-1 text-xs text-purple-100"
            >
              <option value="-5%">Tốc độ -5% (chậm rãi)</option>
              <option value="+0%">Tốc độ chuẩn</option>
              <option value="+5%">Tốc độ +5% (TikTok)</option>
              <option value="+12%">Tốc độ +12% (nhanh)</option>
            </select>
          </div>
        </div>

        <textarea
          rows={2}
          value={voiceScript}
          onChange={(e) => setVoiceScript(e.target.value)}
          placeholder="Nhập hoặc chỉnh sửa lời thoại review tiếng Việt (~45–75 chữ cho video 15–25s)..."
          className="w-full rounded-xl border border-white/15 bg-black/30 p-3 text-xs leading-relaxed text-purple-50 placeholder:text-purple-200/40 focus:border-violet-400 focus:outline-none"
        />

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={generatingVoice || !voiceScript.trim()}
            onClick={handleGenerateVoice}
            className="btn-ai-magic inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold disabled:opacity-50"
          >
            {generatingVoice ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Mic className="h-3.5 w-3.5" />
            )}
            <span>
              {savedVoiceoverAudioUrl
                ? "Tạo lại giọng KOC (Edge TTS)"
                : "Tạo giọng KOC (Edge TTS miễn phí)"}
            </span>
          </button>

          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-medium text-purple-100 hover:bg-white/10">
            {uploadingVoice ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Upload className="h-3.5 w-3.5" />
            )}
            <span>Upload giọng riêng (.mp3/.wav)</span>
            <input
              type="file"
              accept="audio/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleUploadCustomVoice(f);
              }}
            />
          </label>

          {savedVoiceoverAudioUrl && (
            <button
              type="button"
              onClick={handleDeleteVoice}
              className="inline-flex items-center gap-1 rounded-xl border border-rose-400/30 bg-rose-500/10 px-2.5 py-2 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Xóa giọng</span>
            </button>
          )}
        </div>

        {savedVoiceoverAudioUrl && (
          <div className="pt-1">
            <audio
              src={savedVoiceoverAudioUrl}
              controls
              className="h-9 w-full"
            />
          </div>
        )}
      </div>

      {/* Stitch & Auto-Edit Controls + Preview */}
      {ordered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/15 bg-white/[0.03] p-6 text-center text-xs text-purple-200/60">
          Chưa có clip scene nào hoàn tất ở Bước 4. Hãy render bằng Veo 3 API hoặc upload clip từ Google Pro trước.
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            {/* Global Text & Transition Settings */}
            <div className="studio-dark-subcard space-y-3 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-violet-400/20 bg-violet-500/10 px-2.5 py-2 text-[11px]">
                <div className="text-purple-100">
                  <span className="font-semibold text-violet-300">
                    Skill Auto-Edit gợi ý:
                  </span>{" "}
                  <strong>{smartPreset.label}</strong> — {smartPreset.reason}
                </div>
                <button
                  type="button"
                  onClick={handleApplySmartPreset}
                  className="shrink-0 rounded-md bg-violet-600 px-2.5 py-1 font-semibold text-white hover:bg-violet-500"
                >
                  Áp dụng 1-click
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-white">
                  <input
                    type="checkbox"
                    checked={enableTextOverlay}
                    onChange={(e) => setEnableTextOverlay(e.target.checked)}
                    className="h-4 w-4 rounded accent-violet-500"
                  />
                  <Type className="h-3.5 w-3.5 text-cyan-300" />
                  <span>Đốt Text Hook tiếng Việt lên video</span>
                </label>

                <div className="flex items-center gap-1.5 text-[11px]">
                  <span className="text-purple-200/60">Chuyển cảnh:</span>
                  <button
                    type="button"
                    onClick={() => setTransitionMode("cut")}
                    className={`rounded-md px-2 py-0.5 font-medium ${
                      transitionMode === "cut"
                        ? "bg-violet-600 text-white"
                        : "bg-white/5 text-purple-200"
                    }`}
                  >
                    Cắt nhanh
                  </button>
                  <button
                    type="button"
                    onClick={() => setTransitionMode("fade")}
                    className={`rounded-md px-2 py-0.5 font-medium ${
                      transitionMode === "fade"
                        ? "bg-violet-600 text-white"
                        : "bg-white/5 text-purple-200"
                    }`}
                  >
                    Fade mượt
                  </button>
                </div>
              </div>

              {enableTextOverlay && (
                <div className="grid gap-2 sm:grid-cols-2">
                  <select
                    value={textPreset}
                    onChange={(e) =>
                      setTextPreset(e.target.value as TextStylePreset)
                    }
                    className="rounded-lg border border-white/15 bg-[#1b1633] px-2.5 py-1.5 text-xs text-purple-100"
                  >
                    <option value="tiktok_pill">
                      Style chữ: Nền Pill tối chữ trắng (TikTok)
                    </option>
                    <option value="viral_yellow">
                      Style chữ: Chữ vàng viền đen (Viral Hook)
                    </option>
                    <option value="minimal_editorial">
                      Style chữ: Chữ trắng đổ bóng nhẹ (Editorial)
                    </option>
                  </select>

                  <select
                    value={textPosition}
                    onChange={(e) =>
                      setTextPosition(e.target.value as TextPosition)
                    }
                    className="rounded-lg border border-white/15 bg-[#1b1633] px-2.5 py-1.5 text-xs text-purple-100"
                  >
                    <option value="top">Vị trí chữ: Phía trên (Chuẩn Reels)</option>
                    <option value="center">Vị trí chữ: Giữa khung hình</option>
                    <option value="bottom">Vị trí chữ: Phía dưới</option>
                  </select>
                </div>
              )}
            </div>

            {/* Per-Scene Timeline Cards (Order + Text + Trim + Speed) */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-purple-200/70">
                <span>Timeline từng cảnh ({ordered.length} clip)</span>
                <span className="flex items-center gap-1 text-[10px] normal-case text-purple-300/70">
                  <Scissors className="h-3 w-3" />
                  Bỏ trống Trim để giữ nguyên cả clip
                </span>
              </div>

              {ordered.map((s, idx) => (
                <div
                  key={s.sceneNumber}
                  className="studio-dark-subcard space-y-2.5 p-3.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-bold text-white">
                      #{idx + 1} · Cảnh {s.sceneNumber}: {s.title}
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveScene(idx, -1)}
                        className="rounded-md border border-white/15 bg-white/5 p-1 text-purple-200 hover:bg-white/15 disabled:opacity-30"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === ordered.length - 1}
                        onClick={() => moveScene(idx, 1)}
                        className="rounded-md border border-white/15 bg-white/5 p-1 text-purple-200 hover:bg-white/15 disabled:opacity-30"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {enableTextOverlay && (
                    <input
                      type="text"
                      value={s.overlayText}
                      onChange={(e) =>
                        updateClip(idx, { overlayText: e.target.value })
                      }
                      placeholder="Chữ hiện trên cảnh này (bỏ trống nếu không hiện chữ)..."
                      className="w-full rounded-lg border border-white/15 bg-black/30 px-2.5 py-1.5 text-xs text-purple-50 placeholder:text-purple-200/35 focus:border-violet-400 focus:outline-none"
                    />
                  )}

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="mb-0.5 block text-[10px] text-purple-200/60">
                        Cắt từ giây
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.5"
                        value={s.trimStartSec}
                        onChange={(e) =>
                          updateClip(idx, { trimStartSec: e.target.value })
                        }
                        placeholder="0"
                        className="w-full rounded-lg border border-white/15 bg-black/30 px-2 py-1 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="mb-0.5 block text-[10px] text-purple-200/60">
                        Lấy (giây)
                      </label>
                      <input
                        type="number"
                        min="1"
                        step="0.5"
                        value={s.trimDurationSec}
                        onChange={(e) =>
                          updateClip(idx, { trimDurationSec: e.target.value })
                        }
                        placeholder="Hết clip"
                        className="w-full rounded-lg border border-white/15 bg-black/30 px-2 py-1 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="mb-0.5 block text-[10px] text-purple-200/60">
                        Tốc độ
                      </label>
                      <select
                        value={s.speed}
                        onChange={(e) =>
                          updateClip(idx, { speed: Number(e.target.value) })
                        }
                        className="w-full rounded-lg border border-white/15 bg-[#1b1633] px-2 py-1 text-xs text-white"
                      >
                        <option value={0.8}>0.8x (Chậm)</option>
                        <option value={1}>1.0x (Chuẩn)</option>
                        <option value={1.25}>1.25x (Nhịp nhanh)</option>
                        <option value={1.5}>1.5x (TikTok nhanh)</option>
                      </select>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Quality + BGM */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-purple-200/80">
                  Quy cách xuất MP4 (9:16 · H.264)
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setExportQuality("1080p")}
                    className={`rounded-xl border px-2.5 py-2 text-left text-xs transition-colors ${
                      exportQuality === "1080p"
                        ? "border-violet-400 bg-violet-600/30 text-white"
                        : "border-white/15 bg-white/5 text-purple-200 hover:bg-white/10"
                    }`}
                  >
                    <div className="font-semibold">1080p HD</div>
                    <div className="text-[10px] text-purple-200/70">Chuẩn nét</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setExportQuality("720p")}
                    className={`rounded-xl border px-2.5 py-2 text-left text-xs transition-colors ${
                      exportQuality === "720p"
                        ? "border-violet-400 bg-violet-600/30 text-white"
                        : "border-white/15 bg-white/5 text-purple-200 hover:bg-white/10"
                    }`}
                  >
                    <div className="font-semibold">720p</div>
                    <div className="text-[10px] text-purple-200/70">Xuất nhanh</div>
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-purple-200/80">
                  Nhạc nền MP3 (hạ 18% nếu có giọng)
                </label>
                <label className="flex h-[54px] cursor-pointer items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3 text-xs text-purple-100 hover:bg-white/10">
                  <Music className="h-4 w-4 shrink-0 text-cyan-300" />
                  <span className="truncate">
                    {musicFile ? musicFile.name : "Chọn file .mp3 / .m4a"}
                  </span>
                  <input
                    type="file"
                    accept="audio/*"
                    className="hidden"
                    onChange={(e) => setMusicFile(e.target.files?.[0] || null)}
                  />
                </label>
              </div>
            </div>

            {voiceDurationSec !== null &&
              voiceDurationSec > estimatedVideoDurationSec + 1.5 && (
                <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                  <strong>Cảnh báo lệch thời lượng:</strong> Giọng đọc KOC dài{" "}
                  <strong>{voiceDurationSec.toFixed(1)}s</strong> trong khi tổng video ước tính khoảng{" "}
                  <strong>{estimatedVideoDurationSec.toFixed(1)}s</strong> — cuối giọng đọc có thể bị cắt. Hãy tăng tốc độ đọc, rút gọn lời thoại hoặc giảm Speed clip xuống `0.8x`.
                </div>
              )}

            <button
              type="button"
              disabled={stitching}
              onClick={handleStitch}
              className="btn-ai-magic inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold disabled:opacity-50"
            >
              {stitching ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{progressText || "Đang xử lý..."}</span>
                </>
              ) : (
                <>
                  <Wand2 className="h-4 w-4" />
                  <span>
                    Auto-Edit &amp; Export MP4 9:16
                    {enableTextOverlay ? " + Text" : ""}
                    {savedVoiceoverAudioUrl ? " + Voice" : ""}
                  </span>
                </>
              )}
            </button>
          </div>

          {/* Right 5 Cols: Centered 9:16 Video Preview */}
          <div className="space-y-3 lg:col-span-5">
            {previewUrl ? (
              <>
                <div className="mx-auto aspect-[9/16] max-w-[270px] overflow-hidden rounded-2xl border border-violet-400/30 bg-black shadow-lg shadow-violet-950/60">
                  <video
                    src={previewUrl}
                    controls
                    playsInline
                    className="h-full w-full object-contain"
                  />
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  <a
                    href={previewUrl}
                    download={`${productName.slice(0, 30)}-tiktok-9x16.mp4`}
                    className="btn-ai-magic inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Tải MP4 về máy</span>
                  </a>

                  {localOutputBlob && (
                    <button
                      type="button"
                      disabled={uploadingBlob}
                      onClick={handleSaveToCloud}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium text-purple-100 hover:bg-white/10"
                    >
                      {uploadingBlob ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <CloudUpload className="h-3.5 w-3.5" />
                      )}
                      <span>Lưu lên Cloud (R2)</span>
                    </button>
                  )}

                  {savedFinalMp4Url && (
                    <button
                      type="button"
                      disabled={deletingFinal}
                      onClick={handleDeleteSavedFinal}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-400/30 bg-rose-500/15 px-3 py-2 text-xs font-medium text-rose-200 hover:bg-rose-500/25"
                    >
                      {deletingFinal ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                      <span>Xóa MP4 trên Cloud</span>
                    </button>
                  )}
                </div>
              </>
            ) : (
              <div className="flex h-full min-h-[300px] flex-col items-center justify-center rounded-2xl border border-dashed border-white/15 bg-white/[0.03] p-6 text-center text-xs text-purple-200/60">
                <Film className="mb-2 h-6 w-6 text-violet-400" />
                Video MP4 9:16 hoàn chỉnh (đã đốt Text Hook, Voiceover &amp; Nhạc nền) sẽ hiển thị ở đây sau khi Export.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
