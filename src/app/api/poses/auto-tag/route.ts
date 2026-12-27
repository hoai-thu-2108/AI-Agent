import { NextResponse } from "next/server";
import { generateObject } from "ai";
import { z } from "zod";
import {
  AI_MODELS,
  formatFriendlyAiError,
  runWithModelFallback,
} from "@/lib/ai/clients";
import { fetchMediaAsBase64 } from "@/lib/storage";
import type {
  PoseAssetType,
  PoseCameraAngle,
  PoseCategory,
  PoseOutfitTag,
} from "@/types/agent";

export const maxDuration = 60;

const AutoTagSchema = z.object({
  nameVi: z
    .string()
    .optional()
    .default("")
    .describe("Tên ngắn gọn tiếng Việt 4-8 từ mô tả dáng pose"),
  category: z
    .string()
    .optional()
    .default("standing")
    .describe("One of: standing | walking | sitting | leaning_twist | upper_body"),
  cameraAngle: z
    .string()
    .optional()
    .default("front")
    .describe("One of: front | three_quarter | low_angle | high_angle | side"),
  assetType: z
    .string()
    .optional()
    .default("mannequin")
    .describe("One of: mannequin | depth | photo"),
  outfitTags: z
    .array(z.string())
    .optional()
    .default([])
    .describe("Subset of: skirt_dress | pants_shorts | bag | outdoor | casual | office"),
  noteEn: z
    .string()
    .optional()
    .default("")
    .describe("Concise 1-sentence English description of posture only (no clothing/face)"),
});

const VALID_CATEGORIES = new Set<PoseCategory>([
  "standing",
  "walking",
  "sitting",
  "leaning_twist",
  "upper_body",
]);

const VALID_ANGLES = new Set<Exclude<PoseCameraAngle, "default">>([
  "front",
  "three_quarter",
  "low_angle",
  "high_angle",
  "side",
]);

const VALID_ASSET_TYPES = new Set<PoseAssetType>([
  "mannequin",
  "depth",
  "photo",
]);

const VALID_OUTFIT_TAGS = new Set<PoseOutfitTag>([
  "skirt_dress",
  "pants_shorts",
  "bag",
  "outdoor",
  "casual",
  "office",
]);

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { imageUrl?: string };
    const imageUrl = (body.imageUrl || "").trim();
    if (!imageUrl) {
      return NextResponse.json(
        { error: "Thiếu imageUrl để phân tích." },
        { status: 400 }
      );
    }

    const media = await fetchMediaAsBase64(imageUrl);

    const { object } = await runWithModelFallback(
      AI_MODELS.standard,
      async (modelId, signal, googleProvider) => {
        return generateObject({
          model: googleProvider(modelId),
          schema: AutoTagSchema,
          maxRetries: 0,
          abortSignal: signal,
          messages: [
            {
              role: "user",
              content: [
                {
                  type: "image",
                  image: `data:${media.mimeType};base64,${media.data}`,
                },
                {
                  type: "text",
                  text:
                    "Analyze this fashion pose reference image (could be a 3D grey/line-art mannequin, a grayscale depth map, or a real fashion photo). " +
                    "Return structured tags:\n" +
                    "- nameVi: concise 4–8 word Vietnamese label describing the pose (e.g. 'Đứng chống hông chữ S nghiêng vai').\n" +
                    "- category: standing | walking | sitting | leaning_twist | upper_body\n" +
                    "- cameraAngle: front | three_quarter | low_angle | high_angle | side\n" +
                    "- assetType: mannequin (3D grey or line-art mannequin) | depth (grayscale depth map) | photo (real human photo)\n" +
                    "- outfitTags: pick 1–3 best-fit tags from [skirt_dress, pants_shorts, bag, outdoor, casual, office]\n" +
                    "- noteEn: concise 1-sentence English posture-only summary.",
                },
              ],
            },
          ],
        });
      },
      {
        priority: "P2",
        perModelTimeoutMs: 18_000,
        totalBudgetMs: 36_000,
        label: "PoseAutoTag",
      }
    );

    const category = VALID_CATEGORIES.has(object.category as PoseCategory)
      ? (object.category as PoseCategory)
      : "standing";
    const cameraAngle = VALID_ANGLES.has(
      object.cameraAngle as Exclude<PoseCameraAngle, "default">
    )
      ? (object.cameraAngle as Exclude<PoseCameraAngle, "default">)
      : "front";
    const assetType = VALID_ASSET_TYPES.has(object.assetType as PoseAssetType)
      ? (object.assetType as PoseAssetType)
      : "mannequin";
    const outfitTags = Array.from(
      new Set(
        (object.outfitTags || []).filter((t: string): t is PoseOutfitTag =>
          VALID_OUTFIT_TAGS.has(t as PoseOutfitTag)
        )
      )
    );

    return NextResponse.json({
      name: object.nameVi?.trim() || "Dáng thời trang mới",
      category,
      cameraAngle,
      assetType,
      outfitTags,
      noteEn: object.noteEn?.trim() || "",
    });
  } catch (error) {
    const formatted = formatFriendlyAiError(
      error,
      "AI tự điền tên & tag dáng pose thất bại.",
      "text"
    );
    return NextResponse.json(
      { error: formatted.message },
      { status: formatted.status }
    );
  }
}
