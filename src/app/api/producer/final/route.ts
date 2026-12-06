import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { videoAssets } from "@/db/schema";
import { deleteMediaUrl } from "@/lib/storage";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      briefId?: number;
      finalMp4Url?: string;
    };

    if (!body.briefId || !body.finalMp4Url) {
      return NextResponse.json(
        { error: "Thiếu briefId hoặc finalMp4Url." },
        { status: 400 }
      );
    }

    const db = getDb();
    const [existing] = await db
      .select()
      .from(videoAssets)
      .where(eq(videoAssets.briefId, body.briefId))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: "Không tìm thấy video asset." }, { status: 404 });
    }

    if (existing.finalMp4Url && existing.finalMp4Url !== body.finalMp4Url) {
      await deleteMediaUrl(existing.finalMp4Url).catch(() => {});
    }

    const [updated] = await db
      .update(videoAssets)
      .set({ finalMp4Url: body.finalMp4Url, updatedAt: new Date() })
      .where(eq(videoAssets.id, existing.id))
      .returning();

    return NextResponse.json({ videoAsset: updated });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Lưu video MP4 hoàn chỉnh thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const body = (await request.json()) as { briefId?: number };
    if (!body.briefId) {
      return NextResponse.json({ error: "Thiếu briefId." }, { status: 400 });
    }

    const db = getDb();
    const [existing] = await db
      .select()
      .from(videoAssets)
      .where(eq(videoAssets.briefId, body.briefId))
      .limit(1);

    if (existing?.finalMp4Url) {
      await deleteMediaUrl(existing.finalMp4Url);
      const [updated] = await db
        .update(videoAssets)
        .set({ finalMp4Url: null, updatedAt: new Date() })
        .where(eq(videoAssets.id, existing.id))
        .returning();
      return NextResponse.json({ videoAsset: updated });
    }

    return NextResponse.json({ videoAsset: existing ?? null });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Xóa video MP4 thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

