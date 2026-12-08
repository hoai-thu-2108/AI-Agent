import { NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { videoAssets } from "@/db/schema";
import type { AutoEditSavedConfig } from "@/types/agent";

export async function PATCH(request: Request) {
  try {
    const body = (await request.json()) as {
      briefId?: number;
      autoEditConfig?: AutoEditSavedConfig | null;
      expectedRevision?: number;
      resetV2?: boolean;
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

    const currentRevision =
      typeof existing.autoEditConfig?.revision === "number" &&
      Number.isFinite(existing.autoEditConfig.revision)
        ? existing.autoEditConfig.revision
        : 0;

    // If caller provides expectedRevision, enforce atomic conditional DB update.
    // Legacy v1 clients omitting expectedRevision default to currentRevision (still atomic against concurrent writes).
    const expectedRevision =
      typeof body.expectedRevision === "number" &&
      Number.isFinite(body.expectedRevision)
        ? body.expectedRevision
        : typeof body.autoEditConfig.revision === "number" &&
            Number.isFinite(body.autoEditConfig.revision)
          ? body.autoEditConfig.revision
          : currentRevision;

    // Fast-fail conflict check before write (real atomicity is enforced by the WHERE clause below)
    if (expectedRevision !== currentRevision) {
      return NextResponse.json(
        {
          conflict: true,
          error:
            "Cấu hình Auto-Edit đã được cập nhật ở tab hoặc phiên khác. Vui lòng tải bản mới nhất hoặc xác nhận ghi đè.",
          latestRevision: currentRevision,
          latestConfig: existing.autoEditConfig ?? null,
        },
        { status: 409 }
      );
    }

    // Preserve existing `v2` branch if a v1 client / rolled-back UI sends a payload without `v2`.
    // When a v2 client explicitly sends `v2` (e.g. `{ sceneEffects: [] }` when disabling the last effect),
    // merge with existing `v2` fields so other v2 keys are preserved while `sceneEffects: []` is persisted.
    // Defense-in-depth: strip any ephemeral `blob:` URLs from Ken Burns before writing to DB.
    const incomingHasV2Key = Object.prototype.hasOwnProperty.call(
      body.autoEditConfig,
      "v2"
    );
    const mergedV2 = body.resetV2
      ? undefined
      : incomingHasV2Key
        ? body.autoEditConfig.v2
          ? {
              ...(existing.autoEditConfig?.v2 ?? {}),
              ...body.autoEditConfig.v2,
            }
          : existing.autoEditConfig?.v2
        : existing.autoEditConfig?.v2;

    const preservedV2 = mergedV2?.sceneEffects
      ? {
          ...mergedV2,
          sceneEffects: mergedV2.sceneEffects.map((se) =>
            se.kenBurns?.imageUrl?.trim().toLowerCase().startsWith("blob:")
              ? {
                  ...se,
                  kenBurns: {
                    ...se.kenBurns,
                    imageUrl: "",
                    localSessionOnly: true,
                  },
                }
              : se
          ),
        }
      : mergedV2;

    const nextRevision = expectedRevision + 1;
    const configToSave: AutoEditSavedConfig = {
      ...body.autoEditConfig,
      schemaVersion: preservedV2 !== undefined || body.autoEditConfig.schemaVersion === 2 ? 2 : 1,
      revision: nextRevision,
      ...(preservedV2 !== undefined ? { v2: preservedV2 } : {}),
      updatedAt: new Date().toISOString(),
    };

    // Atomic conditional update in Postgres: succeeds ONLY if stored revision still equals expectedRevision
    const [updated] = await db
      .update(videoAssets)
      .set({
        autoEditConfig: configToSave,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(videoAssets.id, existing.id),
          sql`COALESCE((${videoAssets.autoEditConfig}->>'revision')::int, 0) = ${expectedRevision}`
        )
      )
      .returning();

    if (!updated) {
      // Another concurrent PATCH won the race between SELECT and UPDATE -> return 409 Conflict with latest state
      const [latest] = await db
        .select()
        .from(videoAssets)
        .where(eq(videoAssets.id, existing.id))
        .limit(1);
      const latestRevision =
        typeof latest?.autoEditConfig?.revision === "number"
          ? latest.autoEditConfig.revision
          : 0;
      return NextResponse.json(
        {
          conflict: true,
          error:
            "Xung đột lưu đồng thời: cấu hình vừa được cập nhật ở tab/request khác.",
          latestRevision,
          latestConfig: latest?.autoEditConfig ?? null,
        },
        { status: 409 }
      );
    }

    return NextResponse.json({
      videoAsset: updated,
      revision: nextRevision,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Lưu cấu hình Auto-Edit thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
