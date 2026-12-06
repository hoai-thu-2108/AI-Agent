import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { videoAssets } from "@/db/schema";
import type { AutoEditSavedConfig } from "@/types/agent";

export async function PATCH(request: Request) {
  try {
    const body = (await request.json()) as {
      briefId?: number;
      autoEditConfig?: AutoEditSavedConfig | null;
    };

    if (!body.briefId || !body.autoEditConfig) {
      return NextResponse.json(
        { error: "Thiếu briefId hoặc autoEditConfig." },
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
      return NextResponse.json(
        { error: "Không tìm thấy video asset cho brief này." },
        { status: 404 }
      );
    }

    const configToSave: AutoEditSavedConfig = {
      ...body.autoEditConfig,
      updatedAt: new Date().toISOString(),
    };

    const [updated] = await db
      .update(videoAssets)
      .set({
        autoEditConfig: configToSave,
        updatedAt: new Date(),
      })
      .where(eq(videoAssets.id, existing.id))
      .returning();

    return NextResponse.json({ videoAsset: updated });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Lưu cấu hình Auto-Edit thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
