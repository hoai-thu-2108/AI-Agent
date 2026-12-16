import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { videoBriefs } from "@/db/schema";
import {
  AI_MODELS,
  buildGenAiThinkingConfig,
  getRecommendedMaxOutputTokens,
  runCloudflareStructuredObject,
  runWithKeyAndModelFallback,
} from "@/lib/ai/clients";

const BulkMatchCfResponseSchema = z.object({
  matches: z
    .array(
      z.object({
        fileIndex: z.number(),
        matchedSceneNumber: z.number(),
        confidence: z.number().optional(),
        reasonVi: z.string().optional(),
      })
    )
    .min(1),
});

export const maxDuration = 60;

export interface BulkMatchItemInput {
  fileIndex: number;
  fileName: string;
  frameBase64: string; // raw base64 or data URL (image/jpeg)
}

export interface BulkMatchResultRow {
  fileIndex: number;
  matchedSceneNumber: number;
  confidence: number;
  reasonVi: string;
  warningVi: string | null;
}

function stripDataUrl(raw: string): string {
  const idx = raw.indexOf("base64,");
  return idx >= 0 ? raw.slice(idx + 7) : raw;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      briefId?: number;
      items?: BulkMatchItemInput[];
    };

    if (!body.briefId || !Array.isArray(body.items) || body.items.length === 0) {
      return NextResponse.json(
        { error: "Thiếu briefId hoặc danh sách clip cần khớp cảnh." },
        { status: 400 }
      );
    }

    const items = body.items.slice(0, 6);
    const db = getDb();
    const [brief] = await db
      .select()
      .from(videoBriefs)
      .where(eq(videoBriefs.id, body.briefId))
      .limit(1);

    if (!brief) {
      return NextResponse.json(
        { error: "Không tìm thấy Video Brief." },
        { status: 404 }
      );
    }

    const scenesSummary = brief.scenes
      .map(
        (s) =>
          `- SC-0${s.sceneNumber} (${s.title}): framing="${s.shotType}", action="${s.actionDescription}", speakingMode="${s.speakingMode || "silent_broll"}"`
      )
      .join("\n");

    const parts: Array<
      { text: string } | { inlineData: { mimeType: string; data: string } }
    > = [
      {
        text: `You are an AI Video Scene Matcher & Quick Visual QA Inspector for a vertical 9:16 fashion video.
Below are ${items.length} representative frames extracted from uploaded MP4 clips, plus the storyboard scenes (SC-01..SC-0${brief.scenes.length}).

=== STORYBOARD SCENES ===
${scenesSummary}

=== TASK ===
1. Match each uploaded clip (by fileIndex) to the most likely unique storyboard sceneNumber (1..${brief.scenes.length}). Prefer 1-to-1 mapping whenever possible.
2. Inspect each frame for obvious AI video defects (distorted face/hands, wrong outfit/garment, completely frozen/blank frame). If clean, set "warningVi": null. If suspicious, write a short Vietnamese warning in "warningVi".
3. Reply ONLY with a valid JSON array (no markdown fences):
[{"fileIndex":0,"matchedSceneNumber":1,"confidence":92,"reasonVi":"Góc bán thân nói chuyện khớp SC-01","warningVi":null}]`,
      },
    ];

    for (const item of items) {
      parts.push({
        text: `Frame for fileIndex=${item.fileIndex} (fileName="${item.fileName}"):`,
      });
      parts.push({
        inlineData: {
          mimeType: "image/jpeg",
          data: stripDataUrl(item.frameBase64),
        },
      });
    }

    const cfBulkPrompt = parts
      .filter((p): p is { text: string } => "text" in p)
      .map((p) => p.text)
      .join("\n");
    const cfBulkImages = parts
      .filter(
        (p): p is { inlineData: { mimeType: string; data: string } } =>
          "inlineData" in p
      )
      .map((p) => ({
        mimeType: p.inlineData.mimeType,
        base64: p.inlineData.data,
      }));

    const rawText = await runWithKeyAndModelFallback(
      "editor",
      AI_MODELS.standard,
      async (client, modelId, signal) => {
        const thinkingConfig = buildGenAiThinkingConfig(modelId, "standard");
        const res = await client.models.generateContent({
          model: modelId,
          contents: [{ role: "user", parts }],
          config: {
            temperature: 0.1,
            responseMimeType: "application/json",
            maxOutputTokens: getRecommendedMaxOutputTokens("standard"),
            ...(thinkingConfig ? { thinkingConfig } : {}),
            abortSignal: signal,
          },
        });
        return res.text || "";
      },
      {
        label: "Agent04-BulkSceneMatch",
        agentId: "bulk_match",
        tier: "standard",
        perModelTimeoutMs: 18_000,
        modalities: ["text", "image"],
        imageCount: cfBulkImages.length,
        cloudflareFallback: async (cfModelId, signal) => {
          const cfWrappedPrompt = `${cfBulkPrompt}\n\nIMPORTANT JSON OBJECT WRAPPER: Return ONE JSON object with key "matches" containing the array, e.g. {"matches":[{"fileIndex":0,"matchedSceneNumber":1,"confidence":90,"reasonVi":"..."}]}.`;
          const { object } = await runCloudflareStructuredObject({
            modelId: cfModelId,
            schema: BulkMatchCfResponseSchema,
            prompt: cfWrappedPrompt,
            images: cfBulkImages,
            maxOutputTokens: getRecommendedMaxOutputTokens("standard"),
            temperature: 0.1,
            signal,
            label: "Agent04-BulkSceneMatch",
          });
          return JSON.stringify(object.matches);
        },
      }
    );

    const cleaned = rawText
      .replace(/^```json\s*/i, "")
      .replace(/```\s*$/, "")
      .trim();
    const parsed = JSON.parse(cleaned) as unknown;

    const validSceneNumbers = brief.scenes.map((s) => s.sceneNumber);
    const matches: BulkMatchResultRow[] = [];

    if (Array.isArray(parsed)) {
      for (const row of parsed) {
        if (!row || typeof row.fileIndex !== "number") continue;
        const candidateScene = Number(row.matchedSceneNumber);
        const matchedSceneNumber = validSceneNumbers.includes(candidateScene)
          ? candidateScene
          : validSceneNumbers[Math.min(row.fileIndex, validSceneNumbers.length - 1)] ?? 1;

        matches.push({
          fileIndex: row.fileIndex,
          matchedSceneNumber,
          confidence:
            typeof row.confidence === "number"
              ? Math.max(0, Math.min(100, Math.round(row.confidence)))
              : 75,
          reasonVi:
            typeof row.reasonVi === "string" && row.reasonVi.trim()
              ? row.reasonVi.trim()
              : `Khớp với SC-0${matchedSceneNumber}`,
          warningVi:
            typeof row.warningVi === "string" && row.warningVi.trim()
              ? row.warningVi.trim()
              : null,
        });
      }
    }

    return NextResponse.json({ matches });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "AI tự khớp cảnh cho video hàng loạt thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

