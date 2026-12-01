import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
import { getDb } from "@/db";
import { videoAssets, videoBriefs } from "@/db/schema";
import { deleteMediaUrl, uploadMediaBuffer } from "@/lib/storage";

export const maxDuration = 60;

const ALLOWED_VOICES = new Set([
  "vi-VN-HoaiMyNeural",
  "vi-VN-NamMinhNeural",
]);

async function synthesizeEdgeTtsMp3(params: {
  text: string;
  voice: string;
  rate: string;
}): Promise<Buffer> {
  const tts = new MsEdgeTTS();
  await tts.setMetadata(
    params.voice,
    OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3
  );

  const { audioStream } = tts.toStream(params.text, {
    rate: params.rate,
  });

  const chunks: Buffer[] = [];
  await new Promise<void>((resolve, reject) => {
    audioStream.on("data", (chunk: Buffer) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });
    audioStream.on("end", () => resolve());
    audioStream.on("error", (err: Error) => reject(err));
  });

  return Buffer.concat(chunks);
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      briefId?: number;
      action?: "generate" | "upload" | "delete";
      text?: string;
      voice?: string;
      rate?: string;
      audioUrl?: string;
    };

    if (!body.briefId) {
      return NextResponse.json({ error: "Thiếu briefId." }, { status: 400 });
    }

    const db = getDb();
    const [brief] = await db
      .select()
      .from(videoBriefs)
      .where(eq(videoBriefs.id, body.briefId))
      .limit(1);

    const [asset] = await db
      .select()
      .from(videoAssets)
      .where(eq(videoAssets.briefId, body.briefId))
      .limit(1);

    if (!brief || !asset) {
      return NextResponse.json(
        { error: "Không tìm thấy Video Brief hoặc Asset." },
        { status: 404 }
      );
    }

    if (body.action === "delete") {
      if (asset.voiceoverAudioUrl) {
        await deleteMediaUrl(asset.voiceoverAudioUrl);
      }
      const [updated] = await db
        .update(videoAssets)
        .set({ voiceoverAudioUrl: null, updatedAt: new Date() })
        .where(eq(videoAssets.id, asset.id))
        .returning();
      return NextResponse.json({ videoAsset: updated });
    }

    let nextAudioUrl: string;

    if (body.action === "upload") {
      if (!body.audioUrl) {
        return NextResponse.json(
          { error: "Thiếu đường dẫn file giọng đọc đã upload." },
          { status: 400 }
        );
      }
      nextAudioUrl = body.audioUrl;
    } else {
      const scriptText = (body.text || brief.voiceoverScript || "").trim();
      if (!scriptText) {
        return NextResponse.json(
          { error: "Chưa có lời thoại Voiceover tiếng Việt để tạo giọng đọc." },
          { status: 400 }
        );
      }

      const voice =
        body.voice && ALLOWED_VOICES.has(body.voice)
          ? body.voice
          : "vi-VN-HoaiMyNeural";
      const rate =
        body.rate && /^[+-]?\d+%$/.test(body.rate) ? body.rate : "+5%";

      const mp3Buffer = await synthesizeEdgeTtsMp3({
        text: scriptText,
        voice,
        rate,
      });

      if (mp3Buffer.byteLength < 100) {
        throw new Error("Edge TTS không tạo được dữ liệu âm thanh hợp lệ.");
      }

      nextAudioUrl = await uploadMediaBuffer({
        buffer: mp3Buffer,
        filename: `voiceover-brief-${brief.id}.mp3`,
        folder: "videos",
        contentType: "audio/mpeg",
      });

      // Also persist edited voiceover script if provided
      if (body.text && body.text.trim() !== brief.voiceoverScript) {
        await db
          .update(videoBriefs)
          .set({ voiceoverScript: scriptText })
          .where(eq(videoBriefs.id, brief.id));
      }
    }

    if (asset.voiceoverAudioUrl && asset.voiceoverAudioUrl !== nextAudioUrl) {
      await deleteMediaUrl(asset.voiceoverAudioUrl);
    }

    const [updated] = await db
      .update(videoAssets)
      .set({ voiceoverAudioUrl: nextAudioUrl, updatedAt: new Date() })
      .where(eq(videoAssets.id, asset.id))
      .returning();

    return NextResponse.json({ videoAsset: updated });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Tạo giọng đọc KOC thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

