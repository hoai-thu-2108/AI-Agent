import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { kocProfiles, type KocBackgroundItem } from "@/db/schema";

export async function GET() {
  try {
    const db = getDb();
    const rows = await db.select().from(kocProfiles).limit(1);
    return NextResponse.json({ koc: rows[0] ?? null });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Không thể tải hồ sơ KOC.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      name?: string;
      fullBodyImageUrl?: string;
      faceImageUrl?: string;
      extraImageUrls?: string[];
      homeBackgrounds?: KocBackgroundItem[];
      characterDna?: string;
      styleNotes?: string;
      voiceStyle?: string;
      defaultTtsVoice?: string;
      defaultTtsRate?: string;
    };

    if (!body.fullBodyImageUrl || !body.faceImageUrl || !body.characterDna) {
      return NextResponse.json(
        {
          error:
            "Vui lòng cung cấp đủ ảnh toàn thân, ảnh chân dung rõ mặt và Character DNA.",
        },
        { status: 400 }
      );
    }

    const cleanHomeBackgrounds: KocBackgroundItem[] | undefined = Array.isArray(
      body.homeBackgrounds
    )
      ? body.homeBackgrounds
          .filter((b) => b && typeof b.imageUrl === "string" && b.imageUrl)
          .slice(0, 4)
          .map((b, idx) => ({
            id: b.id || `bg-${idx + 1}`,
            name: (b.name || `Góc phòng ${idx + 1}`).trim(),
            imageUrl: b.imageUrl,
          }))
      : undefined;

    const db = getDb();
    const existing = await db.select().from(kocProfiles).limit(1);

    if (existing[0]) {
      const [updated] = await db
        .update(kocProfiles)
        .set({
          name: body.name?.trim() || "KOC Chính",
          fullBodyImageUrl: body.fullBodyImageUrl,
          faceImageUrl: body.faceImageUrl,
          extraImageUrls: Array.isArray(body.extraImageUrls)
            ? body.extraImageUrls.slice(0, 2)
            : existing[0].extraImageUrls,
          ...(cleanHomeBackgrounds !== undefined
            ? { homeBackgrounds: cleanHomeBackgrounds }
            : {}),
          characterDna: body.characterDna.trim(),
          styleNotes: body.styleNotes?.trim() || null,
          voiceStyle: body.voiceStyle?.trim() || null,
          defaultTtsVoice:
            body.defaultTtsVoice?.trim() || existing[0].defaultTtsVoice,
          defaultTtsRate:
            body.defaultTtsRate?.trim() || existing[0].defaultTtsRate,
          updatedAt: new Date(),
        })
        .where(eq(kocProfiles.id, existing[0].id))
        .returning();

      return NextResponse.json({ koc: updated });
    }

    const [created] = await db
      .insert(kocProfiles)
      .values({
        name: body.name?.trim() || "KOC Chính",
        fullBodyImageUrl: body.fullBodyImageUrl,
        faceImageUrl: body.faceImageUrl,
        extraImageUrls: Array.isArray(body.extraImageUrls)
          ? body.extraImageUrls.slice(0, 2)
          : [],
        homeBackgrounds: cleanHomeBackgrounds ?? [],
        characterDna: body.characterDna.trim(),
        styleNotes: body.styleNotes?.trim() || null,
        voiceStyle: body.voiceStyle?.trim() || null,
        defaultTtsVoice: body.defaultTtsVoice?.trim() || "vi-VN-HoaiMyNeural",
        defaultTtsRate: body.defaultTtsRate?.trim() || "+5%",
      })
      .returning();

    return NextResponse.json({ koc: created }, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Không thể lưu hồ sơ KOC.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

