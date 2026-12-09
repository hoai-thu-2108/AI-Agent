import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { bgmTracks } from "@/db/schema";
import { analyzeBgmAudioOnce } from "@/lib/ai/bgm-analyzer";

export const maxDuration = 60;

/**
 * POST /api/bgm/analyze
 * Analyzes an uploaded BGM track (by id) ONCE using Gemini 3.5 Flash (editor key pool)
 * and persists moodTag, bpm, and rich semantic beatMapJson into bgm_tracks.
 */
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { id?: number };
    const id = Number(body?.id);
    if (!Number.isFinite(id) || id <= 0) {
      return NextResponse.json({ error: "Thiếu id bài nhạc hợp lệ." }, { status: 400 });
    }

    const db = getDb();
    const [track] = await db
      .select()
      .from(bgmTracks)
      .where(eq(bgmTracks.id, id))
      .limit(1);

    if (!track) {
      return NextResponse.json({ error: "Không tìm thấy bài nhạc trong thư viện." }, { status: 404 });
    }

    const audioRes = await fetch(track.audioUrl, { signal: AbortSignal.timeout(15_000) });
    if (!audioRes.ok) {
      return NextResponse.json(
        { error: `Không tải được file nhạc từ R2 (HTTP ${audioRes.status}).` },
        { status: 502 }
      );
    }

    const arrayBuf = await audioRes.arrayBuffer();
    if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > 12 * 1024 * 1024) {
      return NextResponse.json(
        { error: "File nhạc trống hoặc vượt quá 12MB." },
        { status: 400 }
      );
    }

    const contentType = audioRes.headers.get("content-type") || "audio/mpeg";
    const analyzed = await analyzeBgmAudioOnce({
      audioBuffer: Buffer.from(arrayBuf),
      mimeType: contentType,
      title: track.title,
      durationSecHint: track.beatMapJson?.durationSec ?? null,
    });

    // Preserve existing waveformPeaks / beatGridSec if already measured by Web Audio
    const mergedBeatMap = {
      ...(track.beatMapJson || {}),
      ...analyzed.beatMap,
      waveformPeaks: track.beatMapJson?.waveformPeaks ?? analyzed.beatMap.waveformPeaks,
      beatGridSec: track.beatMapJson?.beatGridSec ?? analyzed.beatMap.beatGridSec,
      downbeatSec: track.beatMapJson?.downbeatSec ?? analyzed.beatMap.downbeatSec,
    };

    const [updated] = await db
      .update(bgmTracks)
      .set({
        moodTag: analyzed.moodTag,
        bpm: analyzed.bpm,
        beatMapJson: mergedBeatMap,
      })
      .where(eq(bgmTracks.id, id))
      .returning();

    return NextResponse.json({ ok: true, track: updated });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Không thể phân tích đặc trưng bài nhạc.";
    console.error("[POST /api/bgm/analyze]", error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

