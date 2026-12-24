import {
  AI_MODELS,
  buildGenAiThinkingConfig,
  getRecommendedMaxOutputTokens,
  runWithKeyAndModelFallback,
} from "./clients";
import type { AudioBeatMap } from "@/types/agent";

export interface AnalyzedBgmProfile {
  moodTag: string;
  bpm: number;
  beatMap: AudioBeatMap;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function buildFallbackCuts(durationSec: number, beatDropSec: number, bpm: number): number[] {
  const step = bpm >= 112 ? 2.0 : 2.5;
  const cuts: number[] = [];
  let t = beatDropSec > 1.0 ? beatDropSec : step;
  while (t < Math.min(durationSec, 26)) {
    cuts.push(round1(t));
    t += step;
  }
  return cuts.slice(0, 10);
}

/**
 * Analyzes an uploaded BGM audio track ONCE on upload using Gemini 3.5 Flash
 * (via the dedicated editor key pool) and extracts reusable musical metadata
 * for Agent 06 Auto-Director to match in <50ms later without re-analyzing.
 */
export async function analyzeBgmAudioOnce(params: {
  audioBuffer: Buffer;
  mimeType: string;
  title: string;
  durationSecHint?: number | null;
}): Promise<AnalyzedBgmProfile> {
  const { audioBuffer, mimeType, title, durationSecHint } = params;
  const base64 = audioBuffer.toString("base64");

  const prompt = `You are a professional TikTok fashion music supervisor.
Listen to this short BGM audio track ("${title}") ONCE and extract its structured profile so an automated video editor can pick the best song later without re-listening.

Choose "recommendedPlaybooks" from this exact list of IDs (pick 1 to 3 best matches):
- "pijama_transform" (Before/After biến hình OOTD cần beat drop rõ)
- "multi_ootd" (1 món đồ phối 3-4 look cắt nhanh theo beat vui tươi)
- "street_visual_vibe" (dạo phố cool chic, R&B/Pop US-UK/aesthetic)
- "voice_review_detail" (nhạc nền nhẹ/lo-fi/ballad dịu không lấn giọng nói)
- "anti_hype_scoring" (chấm điểm váy công chúa/đầm tiệc sang chảnh)
- "shoe_cafe_pov" (nhạc pop Hàn/lo-fi cafe dịu dàng cho giày dép)

Reply ONLY with valid JSON (no markdown fences):
{
  "moodTag": "Short Vietnamese label (2-4 words, e.g. 'Beat-Drop OOTD', 'K-pop Tươi Vui', 'Lo-fi Cafe', 'R&B Cool Chic', 'Ballad Nàng Thơ', 'Remix Biến Hình')",
  "bpm": 120,
  "durationSec": 18.0,
  "energyCurve": "slow_build_then_drop" | "steady_upbeat" | "calm_chill",
  "introEndSec": 3.6,
  "beatDropSec": 3.6,
  "recommendedCutsSec": [3.6, 5.6, 7.6, 9.6, 11.6],
  "genre": "e.g. K-pop Dance-Pop / V-pop Remix / US-UK R&B / Lo-fi Acoustic",
  "vibe": "Short Vietnamese vibe description (3-6 words)",
  "recommendedPlaybooks": ["pijama_transform", "multi_ootd"],
  "aiSummaryVi": "1 short Vietnamese sentence explaining when to use this track"
}`;

  const rawText = await runWithKeyAndModelFallback(
    "editor",
    AI_MODELS.standard,
    async (client, modelId, signal) => {
      const thinkingConfig = buildGenAiThinkingConfig(modelId, "standard");
      const res = await client.models.generateContent({
        model: modelId,
        contents: [
          {
            role: "user",
            parts: [
              { text: prompt },
              {
                inlineData: {
                  mimeType: mimeType || "audio/mpeg",
                  data: base64,
                },
              },
            ],
          },
        ],
        config: {
          temperature: 0.2,
          responseMimeType: "application/json",
          maxOutputTokens: getRecommendedMaxOutputTokens("standard"),
          ...(thinkingConfig ? { thinkingConfig } : {}),
          abortSignal: signal,
        },
      });
      return res.text || "";
    },
    {
      label: "BGM-Analyzer",
      agentId: "bgm_analyzer",
      tier: "standard",
      perModelTimeoutMs: 18_000,
    }
  );

  const cleaned = rawText.replace(/^```json\s*/i, "").replace(/```\s*$/, "").trim();
  const parsed = JSON.parse(cleaned) as Record<string, unknown>;

  const bpm =
    typeof parsed.bpm === "number" && parsed.bpm >= 60 && parsed.bpm <= 200
      ? Math.round(parsed.bpm)
      : 118;
  const durationSec =
    typeof parsed.durationSec === "number" && parsed.durationSec > 3
      ? round1(parsed.durationSec)
      : round1(durationSecHint || 16);
  const energyCurve: AudioBeatMap["energyCurve"] =
    parsed.energyCurve === "slow_build_then_drop" ||
    parsed.energyCurve === "steady_upbeat" ||
    parsed.energyCurve === "calm_chill"
      ? parsed.energyCurve
      : "steady_upbeat";
  const beatDropSec =
    typeof parsed.beatDropSec === "number" && parsed.beatDropSec >= 0 && parsed.beatDropSec < durationSec
      ? round1(parsed.beatDropSec)
      : energyCurve === "slow_build_then_drop"
        ? round1(Math.min(4.0, durationSec * 0.3))
        : 0;
  const introEndSec =
    typeof parsed.introEndSec === "number" && parsed.introEndSec >= 0
      ? round1(parsed.introEndSec)
      : beatDropSec;
  const recommendedCutsSec =
    Array.isArray(parsed.recommendedCutsSec) && parsed.recommendedCutsSec.length > 0
      ? parsed.recommendedCutsSec
          .filter((x): x is number => typeof x === "number" && x > 0)
          .map(round1)
          .slice(0, 10)
      : buildFallbackCuts(durationSec, beatDropSec, bpm);

  const moodTag =
    typeof parsed.moodTag === "string" && parsed.moodTag.trim()
      ? parsed.moodTag.trim().slice(0, 40)
      : "Upbeat OOTD";

  const recommendedPlaybooks = Array.isArray(parsed.recommendedPlaybooks)
    ? parsed.recommendedPlaybooks.filter((x): x is string => typeof x === "string").slice(0, 4)
    : [];

  return {
    moodTag,
    bpm,
    beatMap: {
      bpm,
      durationSec,
      energyCurve,
      introEndSec,
      beatDropSec,
      recommendedCutsSec,
      trackTitle: title,
      genre: typeof parsed.genre === "string" ? parsed.genre.trim() : undefined,
      vibe: typeof parsed.vibe === "string" ? parsed.vibe.trim() : undefined,
      recommendedPlaybooks,
      aiSummaryVi: typeof parsed.aiSummaryVi === "string" ? parsed.aiSummaryVi.trim() : undefined,
    },
  };
}

