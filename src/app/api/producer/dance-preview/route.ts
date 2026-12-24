import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";

const ALLOWED_PREVIEW_FILES = new Set<string>([
  "bai1_body_skeleton_overlay.jpg",
  "bai2_body_skeleton_overlay.jpg",
  "bai4_body_skeleton_overlay.jpg",
  "bai1_hand_landmarks.jpg",
  "bai2_hand_landmarks.jpg",
  "bai4_hand_landmarks.jpg",
  "bai1_3looks_anchors.jpg",
  "bai2_6looks_anchors.jpg",
  "bai4_3looks_anchors.jpg",
  "xu_retargeting_preview.jpg",
]);

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const file = (searchParams.get("file") || "").trim();

  if (!file || !ALLOWED_PREVIEW_FILES.has(file)) {
    return NextResponse.json(
      { error: "Preview asset not found or not whitelisted." },
      { status: 404 }
    );
  }

  const fullPath = path.join(
    process.cwd(),
    "docs",
    "refs",
    "phase2b-review",
    file
  );

  if (!fs.existsSync(fullPath)) {
    return NextResponse.json(
      { error: "Preview file not available on this environment." },
      { status: 404 }
    );
  }

  const buffer = fs.readFileSync(fullPath);
  return new NextResponse(buffer, {
    status: 200,
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "public, max-age=3600",
    },
  });
}

