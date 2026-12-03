import { generateText } from "ai";
import { AI_MODELS, getGoogleProvider, runWithModelFallback } from "./clients";
import { fetchMediaAsBase64 } from "@/lib/storage";

export async function extractKocCharacterDna(params: {
  name: string;
  fullBodyImageUrl: string;
  faceImageUrl: string;
  styleNotes?: string | null;
}): Promise<string> {
  const google = getGoogleProvider();
  const [fullBody, face] = await Promise.all([
    fetchMediaAsBase64(params.fullBodyImageUrl),
    fetchMediaAsBase64(params.faceImageUrl),
  ]);

  const { text } = await runWithModelFallback(
    AI_MODELS.text,
    (modelId, signal) =>
      generateText({
        model: google(modelId),
        maxRetries: 0,
        abortSignal: signal,
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text: `You are an expert AI character consistency director.
Analyze these two reference photos of our fixed fashion KOC ("${params.name}"):
1. Full-body reference photo
2. Close-up face reference photo
${params.styleNotes ? `Additional user notes: ${params.styleNotes}` : ""}

Write a concise, hyper-consistent English "Character DNA" paragraph (80-120 words) that locks:
- Exact ethnicity, apparent age range, face shape, eyes, eyebrows, nose, lips, skin tone, and makeup style
- Exact hair color, length, texture, bangs/parting
- Exact body proportions, posture, and overall visual vibe

Do NOT describe the temporary outfit she/he is currently wearing in the reference photo (because the KOC will wear different products).
Output ONLY the English Character DNA paragraph, ready to be injected verbatim into image and Veo 3 video prompts.`,
              },
              {
                type: "image",
                image: `data:${fullBody.mimeType};base64,${fullBody.data}`,
              },
              {
                type: "image",
                image: `data:${face.mimeType};base64,${face.data}`,
              },
            ],
          },
        ],
      }),
    { label: "Agent01-KocDNA", perModelTimeoutMs: 18_000 }
  );

  return text.trim();
}

