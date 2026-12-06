import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { bgmTracks } from "@/db/schema";
import { deleteMediaUrl } from "@/lib/storage";
import type { AudioBeatMap } from "@/types/agent";

export async function GET() {
  try {
    const db = getDb();
    const tracks = await db
      .select()
      .from(bgmTracks)
      .orderBy(desc(bgmTracks.createdAt));
    return NextResponse.json({ tracks });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Tải Kho Nhạc R2 thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      title?: string;
      audioUrl?: string;
      moodTag?: string;
      bpm?: number | null;
      beatMapJson?: AudioBeatMap | null;
    };

    const title = (body.title || "").trim();
    const audioUrl = (body.audioUrl || "").trim();
    if (!title || !audioUrl) {
      return NextResponse.json(
        { error: "Thiếu tên bài nhạc hoặc đường dẫn audioUrl." },
        { status: 400 }
      );
    }

    const db = getDb();
    const [track] = await db
      .insert(bgmTracks)
      .values({
        title: title.slice(0, 120),
        audioUrl,
        moodTag: (body.moodTag || "Beat-Drop OOTD").trim().slice(0, 60),
        bpm:
          typeof body.bpm === "number" && Number.isFinite(body.bpm)
            ? Math.round(body.bpm)
            : null,
        beatMapJson: body.beatMapJson || null,
      })
      .returning();

    return NextResponse.json({ track }, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Lưu bài nhạc thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = Number(searchParams.get("id"));
    if (!Number.isFinite(id) || id <= 0) {
      return NextResponse.json({ error: "Thiếu id bài nhạc." }, { status: 400 });
    }

    const db = getDb();
    const [existing] = await db
      .select()
      .from(bgmTracks)
      .where(eq(bgmTracks.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: "Không tìm thấy bài nhạc." }, { status: 404 });
    }

    await db.delete(bgmTracks).where(eq(bgmTracks.id, id));
    await deleteMediaUrl(existing.audioUrl).catch(() => {});

    return NextResponse.json({ ok: true, id });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Xóa bài nhạc thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

