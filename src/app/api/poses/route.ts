import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { kocPoses } from "@/db/schema";
import { deleteMediaUrl } from "@/lib/storage";
import type {
  PoseAssetType,
  PoseCameraAngle,
  PoseCategory,
  PoseOutfitTag,
} from "@/types/agent";

export const maxDuration = 60;

const VALID_CATEGORIES: PoseCategory[] = [
  "standing",
  "walking",
  "sitting",
  "leaning_twist",
  "upper_body",
];

const VALID_ANGLES: Array<Exclude<PoseCameraAngle, "default">> = [
  "front",
  "three_quarter",
  "low_angle",
  "high_angle",
  "side",
];

const VALID_ASSET_TYPES: PoseAssetType[] = ["mannequin", "depth", "photo"];

const VALID_OUTFIT_TAGS: PoseOutfitTag[] = [
  "skirt_dress",
  "pants_shorts",
  "bag",
  "outdoor",
  "casual",
  "office",
];

function sanitizeCategory(v?: string): PoseCategory {
  return v && VALID_CATEGORIES.includes(v as PoseCategory)
    ? (v as PoseCategory)
    : "standing";
}

function sanitizeAngle(v?: string): Exclude<PoseCameraAngle, "default"> {
  return v && VALID_ANGLES.includes(v as Exclude<PoseCameraAngle, "default">)
    ? (v as Exclude<PoseCameraAngle, "default">)
    : "front";
}

function sanitizeAssetType(v?: string): PoseAssetType {
  return v && VALID_ASSET_TYPES.includes(v as PoseAssetType)
    ? (v as PoseAssetType)
    : "mannequin";
}

function sanitizeOutfitTags(v?: unknown): PoseOutfitTag[] {
  if (!Array.isArray(v)) return [];
  return Array.from(
    new Set(
      v.filter(
        (tag): tag is PoseOutfitTag =>
          typeof tag === "string" &&
          VALID_OUTFIT_TAGS.includes(tag as PoseOutfitTag)
      )
    )
  );
}

export async function GET() {
  try {
    const db = getDb();
    const items = await db
      .select()
      .from(kocPoses)
      .orderBy(desc(kocPoses.createdAt));
    return NextResponse.json({ items });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Không thể tải Kho Dáng Pose.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      name?: string;
      category?: PoseCategory;
      cameraAngle?: Exclude<PoseCameraAngle, "default">;
      assetType?: PoseAssetType;
      outfitTags?: PoseOutfitTag[];
      noteEn?: string | null;
      imageUrl?: string;
    };

    const imageUrl = (body.imageUrl || "").trim();
    if (!imageUrl) {
      return NextResponse.json(
        { error: "Thiếu ảnh dáng (imageUrl)." },
        { status: 400 }
      );
    }

    const db = getDb();
    const existing = await db
      .select({ id: kocPoses.id })
      .from(kocPoses);
    const defaultName = `Pose #${existing.length + 1}`;
    const name = (body.name || "").trim() || defaultName;

    const [created] = await db
      .insert(kocPoses)
      .values({
        name,
        category: sanitizeCategory(body.category),
        cameraAngle: sanitizeAngle(body.cameraAngle),
        assetType: sanitizeAssetType(body.assetType),
        outfitTags: sanitizeOutfitTags(body.outfitTags),
        noteEn: body.noteEn?.trim() || null,
        imageUrl,
      })
      .returning();

    return NextResponse.json({ item: created }, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Không thể lưu dáng pose mới.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const body = (await request.json()) as {
      id?: number;
      name?: string;
      category?: PoseCategory;
      cameraAngle?: Exclude<PoseCameraAngle, "default">;
      assetType?: PoseAssetType;
      outfitTags?: PoseOutfitTag[];
      noteEn?: string | null;
    };

    if (!body.id || !Number.isFinite(body.id)) {
      return NextResponse.json({ error: "Thiếu id dáng pose." }, { status: 400 });
    }

    const db = getDb();
    const [existing] = await db
      .select()
      .from(kocPoses)
      .where(eq(kocPoses.id, body.id))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: "Không tìm thấy dáng pose." },
        { status: 404 }
      );
    }

    const [updated] = await db
      .update(kocPoses)
      .set({
        name:
          body.name !== undefined && body.name.trim()
            ? body.name.trim()
            : existing.name,
        category:
          body.category !== undefined
            ? sanitizeCategory(body.category)
            : existing.category,
        cameraAngle:
          body.cameraAngle !== undefined
            ? sanitizeAngle(body.cameraAngle)
            : existing.cameraAngle,
        assetType:
          body.assetType !== undefined
            ? sanitizeAssetType(body.assetType)
            : existing.assetType,
        outfitTags:
          body.outfitTags !== undefined
            ? sanitizeOutfitTags(body.outfitTags)
            : existing.outfitTags,
        noteEn:
          body.noteEn !== undefined
            ? body.noteEn?.trim() || null
            : existing.noteEn,
        updatedAt: new Date(),
      })
      .where(eq(kocPoses.id, body.id))
      .returning();

    return NextResponse.json({ item: updated });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Không thể cập nhật dáng pose.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const idParam = searchParams.get("id");
    const id = Number(idParam);
    if (!id || !Number.isFinite(id)) {
      return NextResponse.json({ error: "Thiếu id để xóa." }, { status: 400 });
    }

    const db = getDb();
    const [existing] = await db
      .select()
      .from(kocPoses)
      .where(eq(kocPoses.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: "Không tìm thấy dáng pose." },
        { status: 404 }
      );
    }

    await db.delete(kocPoses).where(eq(kocPoses.id, id));
    if (existing.imageUrl) {
      await deleteMediaUrl(existing.imageUrl).catch(() => {});
    }

    return NextResponse.json({ deletedId: id });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Không thể xóa dáng pose.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
