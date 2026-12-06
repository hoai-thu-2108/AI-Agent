"use client";

import { useEffect, useState } from "react";
import { Film } from "lucide-react";
import { getAutoEditPresetForBrief } from "@/lib/ai/skills/auto-edit-pacing.skill";
import { AudioDirectorStudio } from "./AudioDirectorStudio";
import { VisualEditorStudio, type VisualSceneInput } from "./VisualEditorStudio";
import type { VideoAsset } from "@/db/schema";
import type {
  AsmrPreset,
  AudioBeatMap,
  AudioMasterConfig,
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
  scenes: StitchSceneInput[];
  savedFinalMp4Url?: string | null;
  onAssetUpdated: (asset: VideoAsset) => void;
  onFinalSaved: (finalMp4Url: string | null) => void;
}

/**
 * Thin Bridge Container (~90 lines) orchestrating the 2 independent 0-token Post-Production Agents:
 * - Agent 06A (AudioDirectorStudio.tsx): Music R2, Beat-Drop, Native Audio, Edge TTS, SFX & Ducking
 * - Agent 06B (VisualEditorStudio.tsx): Timeline, Text Timing, Layer 2 Badges, Auto-Caption, Color, Split/PiP & Render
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
  scenes,
  savedFinalMp4Url,
  onAssetUpdated,
  onFinalSaved,
}: VideoStitcherProps) {
  const smartPreset = getAutoEditPresetForBrief({
    format: briefFormat,
    scenario: briefScenario,
    aestheticStyle: briefAestheticStyle,
    deliveryMode: briefDeliveryMode,
    asmrPreset: briefAsmrPreset,
  });

  const [audioConfig, setAudioConfig] = useState<AudioMasterConfig>(() => ({
    musicFile: null,
    bgmTrackUrl: initialBgmTrackUrl || null,
    bgmTrackTitle: initialAudioBeatMap?.trackTitle || (initialBgmTrackUrl ? "Nhạc đã chọn từ Bước 02" : null),
    bgmVolumePct: Math.round(smartPreset.recommendedBgmVolume * 100),
    audioBeatMap: initialAudioBeatMap || null,
    keepNativeAudio: smartPreset.keepNativeAudio,
    voiceoverAudioUrl: savedVoiceoverAudioUrl || null,
    autoSfxMode: smartPreset.autoSfxMode,
    enableDynamicDucking: smartPreset.enableDynamicDucking,
    trimLeadingSilence: true,
  }));

  const [voiceDurationSec, setVoiceDurationSec] = useState<number | null>(null);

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
      <div>
        <h3 className="flex items-center gap-2 text-base font-bold text-white">
          <Film className="h-4 w-4 text-violet-400" />
          Bước 5–6: Auto-Edit Video Studio (2 Agent Hậu Kỳ Độc Lập · 0 Token AI)
        </h3>
        <p className="mt-0.5 text-xs text-purple-200/70">
          Agent 06A xử lý Âm thanh, Kho Nhạc R2, Beat-Drop, SFX &amp; Dynamic Ducking → bàn giao cho Agent 06B dựng hình, Text 2 lớp, Auto-Caption &amp; xuất MP4 9:16 ngay trên trình duyệt.
        </p>
      </div>

      {/* Agent 06A: Audio & Beat Director */}
      <AudioDirectorStudio
        mode="full"
        briefId={briefId}
        defaultVoiceModel={defaultVoiceModel}
        defaultVoiceRate={defaultVoiceRate}
        initialVoiceoverScript={initialVoiceoverScript}
        recommendedBgmGenre={smartPreset.recommendedBgmGenre}
        audioConfig={audioConfig}
        onAudioConfigChange={setAudioConfig}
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
        onApplySmartAudioPreset={handleApplySmartAudioPreset}
        onFinalSaved={onFinalSaved}
      />
    </div>
  );
}
