"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Film, Loader2 } from "lucide-react";
import { getAutoEditPresetForBrief } from "@/lib/ai/skills/auto-edit-pacing.skill";
import { AudioDirectorStudio } from "./AudioDirectorStudio";
import { VisualEditorStudio, type VisualSceneInput } from "./VisualEditorStudio";
import type { VideoAsset } from "@/db/schema";
import type {
  AsmrPreset,
  AudioBeatMap,
  AudioMasterConfig,
  AutoEditSavedConfig,
  DeliveryMode,
  VideoFormat,
} from "@/types/agent";

export type StitchSceneInput = VisualSceneInput;

interface VideoStitcherProps {
  briefId: number;
  productName: string;
  productThumbnailUrl?: string | null;
  briefFormat?: VideoFormat | null;
  briefScenario?: string | null;
  briefAestheticStyle?: string | null;
  briefDeliveryMode?: DeliveryMode | null;
  briefAsmrPreset?: AsmrPreset | null;
  initialBgmTrackUrl?: string | null;
  initialAudioBeatMap?: AudioBeatMap | null;
  defaultVoiceModel?: string | null;
  defaultVoiceRate?: string | null;
  initialVoiceoverScript?: string | null;
  savedVoiceoverAudioUrl?: string | null;
  savedAutoEditConfig?: AutoEditSavedConfig | null;
  scenes: StitchSceneInput[];
  savedFinalMp4Url?: string | null;
  onAssetUpdated: (asset: VideoAsset) => void;
  onAutoEditConfigSaved?: (cfg: AutoEditSavedConfig) => void;
  onFinalSaved: (finalMp4Url: string | null) => void;
}

function buildNormalizedPayload(
  audioConfig: AudioMasterConfig,
  extraMeta: { voiceModel: string; voiceRate: string; chorusStartSec: string },
  visualConfig: NonNullable<AutoEditSavedConfig["visual"]> | null
): AutoEditSavedConfig {
  return {
    audio: {
      bgmTrackUrl: audioConfig.bgmTrackUrl ?? null,
      bgmTrackTitle: audioConfig.bgmTrackTitle ?? null,
      bgmVolumePct: audioConfig.bgmVolumePct,
      audioBeatMap: audioConfig.audioBeatMap ?? null,
      keepNativeAudio: audioConfig.keepNativeAudio,
      autoSfxMode: audioConfig.autoSfxMode,
      enableDynamicDucking: audioConfig.enableDynamicDucking,
      trimLeadingSilence: audioConfig.trimLeadingSilence,
      voiceModel: extraMeta.voiceModel,
      voiceRate: extraMeta.voiceRate,
      chorusStartSec: extraMeta.chorusStartSec,
    },
    ...(visualConfig ? { visual: visualConfig } : {}),
  };
}

/**
 * Thin Bridge Container orchestrating the 2 independent 0-token Post-Production Agents:
 * - Agent 06A (AudioDirectorStudio.tsx): Music R2, Beat-Drop, Native Audio, Edge TTS, SFX & Ducking
 * - Agent 06B (VisualEditorStudio.tsx): Timeline, Text Timing, Layer 2 Badges, Auto-Caption, Color, Split/PiP & Render
 * Also handles debounced auto-save (800ms) + immediate save before Export MP4 to Neon Postgres.
 */
export function VideoStitcher({
  briefId,
  productName,
  productThumbnailUrl,
  briefFormat,
  briefScenario,
  briefAestheticStyle,
  briefDeliveryMode,
  briefAsmrPreset,
  initialBgmTrackUrl,
  initialAudioBeatMap,
  defaultVoiceModel,
  defaultVoiceRate,
  initialVoiceoverScript,
  savedVoiceoverAudioUrl,
  savedAutoEditConfig,
  scenes,
  savedFinalMp4Url,
  onAssetUpdated,
  onAutoEditConfigSaved,
  onFinalSaved,
}: VideoStitcherProps) {
  const smartPreset = getAutoEditPresetForBrief({
    format: briefFormat,
    scenario: briefScenario,
    aestheticStyle: briefAestheticStyle,
    deliveryMode: briefDeliveryMode,
    asmrPreset: briefAsmrPreset,
  });

  const savedAudio = savedAutoEditConfig?.audio;

  const [audioConfig, setAudioConfig] = useState<AudioMasterConfig>(() => ({
    musicFile: null,
    bgmTrackUrl:
      savedAudio?.bgmTrackUrl !== undefined
        ? savedAudio.bgmTrackUrl
        : initialBgmTrackUrl || null,
    bgmTrackTitle:
      savedAudio?.bgmTrackTitle !== undefined
        ? savedAudio.bgmTrackTitle
        : initialAudioBeatMap?.trackTitle ||
          (initialBgmTrackUrl ? "Nhạc đã chọn từ Bước 02" : null),
    bgmVolumePct:
      savedAudio?.bgmVolumePct !== undefined
        ? savedAudio.bgmVolumePct
        : Math.round(smartPreset.recommendedBgmVolume * 100),
    audioBeatMap:
      savedAudio?.audioBeatMap !== undefined
        ? savedAudio.audioBeatMap
        : initialAudioBeatMap || null,
    keepNativeAudio:
      savedAudio?.keepNativeAudio !== undefined
        ? savedAudio.keepNativeAudio
        : smartPreset.keepNativeAudio,
    voiceoverAudioUrl: savedVoiceoverAudioUrl || null,
    autoSfxMode: savedAudio?.autoSfxMode ?? smartPreset.autoSfxMode,
    enableDynamicDucking:
      savedAudio?.enableDynamicDucking !== undefined
        ? savedAudio.enableDynamicDucking
        : smartPreset.enableDynamicDucking,
    trimLeadingSilence:
      savedAudio?.trimLeadingSilence !== undefined
        ? savedAudio.trimLeadingSilence
        : true,
  }));

  const [extraAudioMeta, setExtraAudioMeta] = useState(() => ({
    voiceModel:
      savedAudio?.voiceModel || defaultVoiceModel || "vi-VN-HoaiMyNeural",
    voiceRate: savedAudio?.voiceRate || defaultVoiceRate || "+5%",
    chorusStartSec: savedAudio?.chorusStartSec || "0",
  }));

  const [visualConfig, setVisualConfig] = useState<
    NonNullable<AutoEditSavedConfig["visual"]> | null
  >(() => savedAutoEditConfig?.visual ?? null);

  const [voiceDurationSec, setVoiceDurationSec] = useState<number | null>(null);
  const [saveStatus, setSaveStatus] = useState<
    "idle" | "saving" | "saved" | "error"
  >(() => (savedAutoEditConfig?.updatedAt ? "saved" : "idle"));

  // StrictMode-safe baseline ref: prevents spurious PATCH on initial mount
  const baselineCapturedRef = useRef(false);
  const lastSavedJsonRef = useRef<string>(
    savedAutoEditConfig
      ? JSON.stringify({
          audio: savedAutoEditConfig.audio,
          ...(savedAutoEditConfig.visual
            ? { visual: savedAutoEditConfig.visual }
            : {}),
        })
      : ""
  );
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onAutoEditConfigSavedRef = useRef(onAutoEditConfigSaved);
  onAutoEditConfigSavedRef.current = onAutoEditConfigSaved;

  useEffect(() => {
    setAudioConfig((prev) => ({
      ...prev,
      voiceoverAudioUrl: savedVoiceoverAudioUrl || null,
      ...(initialBgmTrackUrl && !prev.musicFile && !prev.bgmTrackUrl
        ? {
            bgmTrackUrl: initialBgmTrackUrl,
            bgmTrackTitle:
              initialAudioBeatMap?.trackTitle || "Nhạc đã chọn từ Bước 02",
          }
        : {}),
      ...(initialAudioBeatMap && !prev.audioBeatMap
        ? { audioBeatMap: initialAudioBeatMap }
        : {}),
    }));
  }, [savedVoiceoverAudioUrl, initialBgmTrackUrl, initialAudioBeatMap]);

  const handleVisualConfigChange = useCallback(
    (nextVisual: NonNullable<AutoEditSavedConfig["visual"]>) => {
      setVisualConfig(nextVisual);
    },
    []
  );

  const persistConfig = useCallback(
    async (payload: AutoEditSavedConfig, normalizedJson: string) => {
      setSaveStatus("saving");
      try {
        const res = await fetch("/api/producer/auto-edit", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            briefId,
            autoEditConfig: payload,
          }),
        });
        if (!res.ok) {
          setSaveStatus("error");
          return;
        }
        const json = (await res.json()) as { videoAsset?: VideoAsset };
        lastSavedJsonRef.current = normalizedJson;
        setSaveStatus("saved");
        if (json.videoAsset?.autoEditConfig) {
          onAutoEditConfigSavedRef.current?.(json.videoAsset.autoEditConfig);
        } else {
          onAutoEditConfigSavedRef.current?.({
            ...payload,
            updatedAt: new Date().toISOString(),
          });
        }
      } catch {
        setSaveStatus("error");
      }
    },
    [briefId]
  );

  // Debounced auto-save (800ms) whenever Audio or Visual config changes after baseline capture
  useEffect(() => {
    const payload = buildNormalizedPayload(
      audioConfig,
      extraAudioMeta,
      visualConfig
    );
    const nextJson = JSON.stringify(payload);

    // Wait for VisualEditorStudio's first snapshot if scenes exist, then lock initial baseline
    if (!baselineCapturedRef.current) {
      if (scenes.length > 0 && visualConfig === null) {
        return;
      }
      baselineCapturedRef.current = true;
      lastSavedJsonRef.current = nextJson;
      return;
    }

    if (nextJson === lastSavedJsonRef.current) {
      return;
    }

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = setTimeout(() => {
      void persistConfig(payload, nextJson);
    }, 800);

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, [audioConfig, extraAudioMeta, visualConfig, scenes.length, persistConfig]);

  const saveConfigNow = useCallback(async () => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    const payload = buildNormalizedPayload(
      audioConfig,
      extraAudioMeta,
      visualConfig
    );
    const nextJson = JSON.stringify(payload);
    if (nextJson === lastSavedJsonRef.current && savedAutoEditConfig?.updatedAt) {
      return;
    }
    await persistConfig(payload, nextJson);
  }, [
    audioConfig,
    extraAudioMeta,
    visualConfig,
    savedAutoEditConfig?.updatedAt,
    persistConfig,
  ]);

  function handleApplySmartAudioPreset() {
    setAudioConfig((prev) => ({
      ...prev,
      keepNativeAudio: smartPreset.keepNativeAudio,
      bgmVolumePct: Math.round(smartPreset.recommendedBgmVolume * 100),
      autoSfxMode: smartPreset.autoSfxMode,
      enableDynamicDucking: smartPreset.enableDynamicDucking,
    }));
  }

  return (
    <div className="studio-dark-panel space-y-5 p-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 text-base font-bold text-white">
            <Film className="h-4 w-4 text-violet-400" />
            Bước 5–6: Auto-Edit Video Studio (2 Agent Hậu Kỳ Độc Lập · 0 Token AI)
          </h3>
          <p className="mt-0.5 text-xs text-purple-200/70">
            Agent 06A xử lý Âm thanh, Kho Nhạc R2, Beat-Drop, SFX &amp; Dynamic Ducking → bàn giao cho Agent 06B dựng hình, Text 2 lớp, Auto-Caption &amp; xuất MP4 9:16 ngay trên trình duyệt.
          </p>
        </div>

        {saveStatus !== "idle" && (
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium ${
              saveStatus === "saving"
                ? "border-violet-400/30 bg-violet-500/15 text-violet-200"
                : saveStatus === "saved"
                  ? "border-emerald-400/30 bg-emerald-500/15 text-emerald-200"
                  : "border-rose-400/30 bg-rose-500/15 text-rose-200"
            }`}
          >
            {saveStatus === "saving" && (
              <>
                <Loader2 className="h-3 w-3 animate-spin" />
                <span>Đang lưu...</span>
              </>
            )}
            {saveStatus === "saved" && (
              <>
                <Check className="h-3 w-3 text-emerald-400" />
                <span>Đã lưu cấu hình</span>
              </>
            )}
            {saveStatus === "error" && <span>Chưa lưu được cấu hình</span>}
          </span>
        )}
      </div>

      {/* Agent 06A: Audio & Beat Director */}
      <AudioDirectorStudio
        mode="full"
        briefId={briefId}
        defaultVoiceModel={defaultVoiceModel}
        defaultVoiceRate={defaultVoiceRate}
        initialVoiceModel={extraAudioMeta.voiceModel}
        initialVoiceRate={extraAudioMeta.voiceRate}
        initialChorusStartSec={extraAudioMeta.chorusStartSec}
        initialVoiceoverScript={initialVoiceoverScript}
        recommendedBgmGenre={smartPreset.recommendedBgmGenre}
        audioConfig={audioConfig}
        onAudioConfigChange={setAudioConfig}
        onExtraAudioMetaChange={setExtraAudioMeta}
        onAssetUpdated={onAssetUpdated}
        onVoiceDurationChange={setVoiceDurationSec}
      />

      {/* Agent 06B: Visual Editor & MP4 Renderer */}
      <VisualEditorStudio
        briefId={briefId}
        productName={productName}
        productThumbnailUrl={productThumbnailUrl}
        briefDeliveryMode={briefDeliveryMode}
        smartPreset={smartPreset}
        scenes={scenes}
        audioConfig={audioConfig}
        voiceDurationSec={voiceDurationSec}
        savedFinalMp4Url={savedFinalMp4Url}
        savedVisualConfig={savedAutoEditConfig?.visual ?? null}
        onVisualConfigChange={handleVisualConfigChange}
        onBeforeExport={saveConfigNow}
        onApplySmartAudioPreset={handleApplySmartAudioPreset}
        onFinalSaved={onFinalSaved}
      />
    </div>
  );
}
