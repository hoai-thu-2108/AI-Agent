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
  Trash2,
  Upload,
  Wand2,
} from "lucide-react";
import { uploadFileToServer } from "@/lib/utils";
import type { VideoAsset } from "@/db/schema";

export interface StitchSceneInput {
  sceneNumber: number;
  title: string;
  videoUrl: string;
}

interface VideoStitcherProps {
  briefId: number;
  productName: string;
  defaultVoiceModel?: string | null;
  defaultVoiceRate?: string | null;
  initialVoiceoverScript?: string | null;
  savedVoiceoverAudioUrl?: string | null;
  scenes: StitchSceneInput[];
  savedFinalMp4Url?: string | null;
  onAssetUpdated: (asset: VideoAsset) => void;
  onFinalSaved: (finalMp4Url: string | null) => void;
}

export function VideoStitcher({
  briefId,
  productName,
  defaultVoiceModel,
  defaultVoiceRate,
  initialVoiceoverScript,
  savedVoiceoverAudioUrl,
  scenes,
  savedFinalMp4Url,
  onAssetUpdated,
  onFinalSaved,
}: VideoStitcherProps) {
  const [ordered, setOrdered] = useState<StitchSceneInput[]>(scenes);
  const [voiceScript, setVoiceScript] = useState(initialVoiceoverScript || "");
  const [voiceModel, setVoiceModel] = useState(
    defaultVoiceModel || "vi-VN-HoaiMyNeural"
  );
  const [voiceRate, setVoiceRate] = useState(defaultVoiceRate || "+5%");
  const [exportQuality, setExportQuality] = useState<"720p" | "1080p">("1080p");
  const [generatingVoice, setGeneratingVoice] = useState(false);
  const [uploadingVoice, setUploadingVoice] = useState(false);

  const [musicFile, setMusicFile] = useState<File | null>(null);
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
    setOrdered((prev) => {
      const existingMap = new Map(scenes.map((s) => [s.sceneNumber, s]));
      const kept = prev
        .filter((p) => existingMap.has(p.sceneNumber))
        .map((p) => existingMap.get(p.sceneNumber)!);
      const existingNums = new Set(kept.map((k) => k.sceneNumber));
      const added = scenes.filter((s) => !existingNums.has(s.sceneNumber));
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
    setProgressText("Đang khởi tạo FFmpeg.wasm trên trình duyệt...");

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

      const normalizedFiles: string[] = [];

      for (let i = 0; i < ordered.length; i++) {
        const scene = ordered[i];
        setProgressText(
          `Đang chuẩn hóa Cảnh ${scene.sceneNumber} (${i + 1}/${ordered.length}) về 9:16...`
        );
        const rawName = `raw_${i}.mp4`;
        const normName = `norm_${i}.mp4`;
        await ffmpeg.writeFile(rawName, await fetchFile(scene.videoUrl));

        const targetW = exportQuality === "1080p" ? 1080 : 720;
        const targetH = exportQuality === "1080p" ? 1920 : 1280;

        await ffmpeg.exec([
          "-i",
          rawName,
          "-vf",
          `scale=${targetW}:${targetH}:force_original_aspect_ratio=increase,crop=${targetW}:${targetH},fps=30,format=yuv420p`,
          "-c:v",
          "libx264",
          "-preset",
          "ultrafast",
          "-crf",
          exportQuality === "1080p" ? "21" : "23",
          "-an",
          normName,
        ]);
        normalizedFiles.push(normName);
      }

      setProgressText("Đang ghép các cảnh thành video 9:16...");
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
    <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs space-y-6">
      <div>
        <h3 className="flex items-center gap-2 text-base font-semibold text-zinc-900">
          <Film className="h-4 w-4 text-violet-600" />
          Bước 5–6: Giọng đọc KOC (Voiceover), Ghép Scene &amp; Xuất MP4 9:16
        </h3>
        <p className="mt-0.5 text-xs text-zinc-500">
          Tạo giọng đọc KOC tiếng Việt miễn phí (Edge Neural TTS) hoặc upload file giọng riêng, sau đó FFmpeg.wasm tự mix Giọng KOC (100%) + Nhạc nền (18%) ngay trên trình duyệt.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          {error}
        </div>
      )}

      {/* KOC Voiceover Studio */}
      <div className="rounded-xl border border-violet-200/80 bg-violet-50/40 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-violet-950">
            <Mic className="h-4 w-4 text-violet-600" />
            <span>Giọng đọc KOC (Voiceover tiếng Việt)</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={voiceModel}
              onChange={(e) => setVoiceModel(e.target.value)}
              className="rounded-lg border border-violet-200 bg-white px-2 py-1 text-xs text-zinc-700"
            >
              <option value="vi-VN-HoaiMyNeural">Nữ · Hoài My (Neural)</option>
              <option value="vi-VN-NamMinhNeural">Nam · Nam Minh (Neural)</option>
            </select>
            <select
              value={voiceRate}
              onChange={(e) => setVoiceRate(e.target.value)}
              className="rounded-lg border border-violet-200 bg-white px-2 py-1 text-xs text-zinc-700"
            >
              <option value="-5%">Tốc độ -5% (chậm rãi)</option>
              <option value="+0%">Tốc độ chuẩn</option>
              <option value="+5%">Tốc độ +5% (TikTok)</option>
              <option value="+12%">Tốc độ +12% (nhanh)</option>
            </select>
          </div>
        </div>

        <textarea
          rows={3}
          value={voiceScript}
          onChange={(e) => setVoiceScript(e.target.value)}
          placeholder="Nhập hoặc chỉnh sửa lời thoại review tiếng Việt (~45–75 chữ cho video 15–25s)..."
          className="w-full rounded-lg border border-violet-200 bg-white p-2.5 text-xs leading-relaxed text-zinc-800 focus:border-violet-500 focus:outline-none"
        />

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={generatingVoice || !voiceScript.trim()}
            onClick={handleGenerateVoice}
            className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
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

          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50">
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
              className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-2 text-xs font-medium text-red-600 hover:bg-red-50"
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

      {/* Stitch Controls & Preview */}
      {ordered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-200 bg-zinc-50 p-6 text-center text-xs text-zinc-500">
          Chưa có clip scene nào hoàn tất ở Bước 4. Hãy render bằng Veo 3 API hoặc upload clip từ Google Pro trước.
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-4">
            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
                Thứ tự ghép ({ordered.length} clip sẵn sàng)
              </div>
              {ordered.map((s, idx) => (
                <div
                  key={s.sceneNumber}
                  className="flex items-center justify-between rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2.5 text-xs"
                >
                  <div className="font-medium text-zinc-800">
                    #{idx + 1} · Cảnh {s.sceneNumber}: {s.title}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveScene(idx, -1)}
                      className="rounded-md border border-zinc-200 bg-white p-1 text-zinc-600 hover:bg-zinc-100 disabled:opacity-30"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === ordered.length - 1}
                      onClick={() => moveScene(idx, 1)}
                      className="rounded-md border border-zinc-200 bg-white p-1 text-zinc-600 hover:bg-zinc-100 disabled:opacity-30"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-700">
                Quy cách xuất MP4 (tỷ lệ dọc 9:16, H.264, 30 fps)
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setExportQuality("1080p")}
                  className={`rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
                    exportQuality === "1080p"
                      ? "border-zinc-900 bg-zinc-900 text-white"
                      : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
                  }`}
                >
                  <div className="font-semibold">1080 × 1920 (Full HD)</div>
                  <div
                    className={`text-[10px] ${
                      exportQuality === "1080p" ? "text-zinc-300" : "text-zinc-500"
                    }`}
                  >
                    Chuẩn sắc nét TikTok / Reels
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setExportQuality("720p")}
                  className={`rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
                    exportQuality === "720p"
                      ? "border-zinc-900 bg-zinc-900 text-white"
                      : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
                  }`}
                >
                  <div className="font-semibold">720 × 1280 (HD Nhanh)</div>
                  <div
                    className={`text-[10px] ${
                      exportQuality === "720p" ? "text-zinc-300" : "text-zinc-500"
                    }`}
                  >
                    Ghép nhanh hơn ~2x, nhẹ dung lượng
                  </div>
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-700">
                Nhạc nền MP3 (tùy chọn — tự hạ âm lượng còn 18% nếu có giọng KOC)
              </label>
              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-700 hover:bg-zinc-50">
                <Music className="h-4 w-4 text-zinc-400" />
                <span className="truncate">
                  {musicFile ? musicFile.name : "Chọn file nhạc nền (.mp3 / .m4a)"}
                </span>
                <input
                  type="file"
                  accept="audio/*"
                  className="hidden"
                  onChange={(e) => setMusicFile(e.target.files?.[0] || null)}
                />
              </label>
            </div>

            <button
              type="button"
              disabled={stitching}
              onClick={handleStitch}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-zinc-800 disabled:opacity-50"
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
                    Ghép Video{savedVoiceoverAudioUrl ? " + Giọng KOC" : ""}
                    {musicFile ? " + Nhạc nền" : ""} → MP4 9:16
                  </span>
                </>
              )}
            </button>
          </div>

          <div className="space-y-3">
            {previewUrl ? (
              <>
                <div className="mx-auto aspect-[9/16] max-w-[260px] overflow-hidden rounded-2xl border border-zinc-200 bg-black">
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
                    className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Tải MP4 về máy</span>
                  </a>

                  {localOutputBlob && (
                    <button
                      type="button"
                      disabled={uploadingBlob}
                      onClick={handleSaveToCloud}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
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
                      className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-100"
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
              <div className="flex h-full min-h-[240px] flex-col items-center justify-center rounded-2xl border border-dashed border-zinc-200 bg-zinc-50 p-6 text-center text-xs text-zinc-500">
                <Film className="mb-2 h-6 w-6 text-zinc-400" />
                Video MP4 9:16 hoàn chỉnh sẽ hiển thị ở đây sau khi ghép.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
