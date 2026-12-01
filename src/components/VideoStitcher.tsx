"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  CloudUpload,
  Download,
  Film,
  Loader2,
  Music,
  Trash2,
  Wand2,
} from "lucide-react";
import { uploadFileToServer } from "@/lib/utils";

export interface StitchSceneInput {
  sceneNumber: number;
  title: string;
  videoUrl: string;
}

interface VideoStitcherProps {
  briefId: number;
  productName: string;
  scenes: StitchSceneInput[];
  savedFinalMp4Url?: string | null;
  onFinalSaved: (finalMp4Url: string | null) => void;
}

export function VideoStitcher({
  briefId,
  productName,
  scenes,
  savedFinalMp4Url,
  onFinalSaved,
}: VideoStitcherProps) {
  const [ordered, setOrdered] = useState<StitchSceneInput[]>(scenes);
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

        // Normalize every clip to 720x1280 9:16 30fps H.264 so concat never fails
        await ffmpeg.exec([
          "-i",
          rawName,
          "-vf",
          "scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280,fps=30,format=yuv420p",
          "-c:v",
          "libx264",
          "-preset",
          "ultrafast",
          "-crf",
          "23",
          "-an",
          normName,
        ]);
        normalizedFiles.push(normName);
      }

      setProgressText("Đang ghép các cảnh thành video hoàn chỉnh...");
      const concatList = normalizedFiles.map((f) => `file '${f}'`).join("\n");
      await ffmpeg.writeFile(
        "concat.txt",
        new TextEncoder().encode(concatList)
      );

      if (musicFile) {
        setProgressText("Đang ghép nhạc nền MP3 & xuất MP4 chuẩn TikTok/Reels...");
        await ffmpeg.writeFile("bgm.mp3", await fetchFile(musicFile));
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
    <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 text-base font-semibold text-zinc-900">
            <Film className="h-4 w-4 text-violet-600" />
            Bước 5–6: Ghép các Scene &amp; Xuất MP4 chuẩn TikTok/Reels (9:16)
          </h3>
          <p className="mt-0.5 text-xs text-zinc-500">
            Chạy trực tiếp trên trình duyệt bằng FFmpeg.wasm — miễn phí 100%, không bị giới hạn timeout trên Vercel.
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          {error}
        </div>
      )}

      {ordered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-200 bg-zinc-50 p-6 text-center text-xs text-zinc-500">
          Chưa có clip scene nào hoàn tất ở Bước 4. Hãy render bằng Veo 3 API hoặc upload clip từ Google Pro trước.
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Controls */}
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
                Nhạc nền MP3 (tùy chọn — bỏ trống nếu muốn tự ghép nhạc trend trên TikTok)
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
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
            >
              {stitching ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{progressText || "Đang xử lý..."}</span>
                </>
              ) : (
                <>
                  <Wand2 className="h-4 w-4" />
                  <span>Ghép &amp; Xuất MP4 chuẩn 9:16</span>
                </>
              )}
            </button>
          </div>

          {/* Output preview */}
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
                      <span>Lưu lên Vercel Blob</span>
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
                      <span>Xóa MP4 trên Blob</span>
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

