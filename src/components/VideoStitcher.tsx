"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, Check, Film, Loader2, Sparkles } from "lucide-react";
import { getAutoEditPresetForBrief } from "@/lib/ai/skills/auto-edit-pacing.skill";
import { mergeAutoDirectorPreviewWithLiveTrims } from "@/lib/ai/auto-director";
import { AudioDirectorStudio } from "./AudioDirectorStudio";
import { VisualEditorStudio, type VisualSceneInput } from "./VisualEditorStudio";
import type { VideoAsset } from "@/db/schema";
import type {
  AsmrPreset,
  AudioBeatMap,
  AudioMasterConfig,
  AutoDirectorTrimSource,
  AutoEditSavedConfig,
  AutoEditV2AudioMixerConfig,
  AutoEditV2Config,
  AvailableStaticImageOption,
  DeliveryMode,
  ProductCardRealData,
  VideoFormat,
} from "@/types/agent";

export type StitchSceneInput = VisualSceneInput;

interface VideoStitcherProps {
  briefId: number;
  productName: string;
  productInfo?: ProductCardRealData | null;
  productThumbnailUrl?: string | null;
  availableStaticImages?: AvailableStaticImageOption[];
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
  getMeasuredSceneDurations?: () => Record<number, number>;
  savedFinalMp4Url?: string | null;
  onAssetUpdated: (asset: VideoAsset) => void;
  onAutoEditConfigSaved?: (cfg: AutoEditSavedConfig) => void;
  onFinalSaved: (finalMp4Url: string | null) => void;
}

function sanitizeV2ForPersistence(
  v2Config?: AutoEditV2Config
): AutoEditV2Config | undefined {
  if (!v2Config) return undefined;
  let next: AutoEditV2Config = v2Config;
  if (next.sceneEffects) {
    next = {
      ...next,
      sceneEffects: next.sceneEffects.map((se) => {
        let nextSe = se;
        if (se.kenBurns?.imageUrl?.trim().toLowerCase().startsWith("blob:")) {
          nextSe = {
            ...nextSe,
            kenBurns: {
              ...se.kenBurns,
              imageUrl: "",
              localSessionOnly: true,
            },
          };
        }
        if (nextSe.compositing) {
          const comp = nextSe.compositing;
          const nextSubject = comp.subjectMask
            ? {
                ...comp.subjectMask,
                ...(comp.subjectMask.maskUrl?.trim().toLowerCase().startsWith("blob:")
                  ? { maskUrl: "", localSessionOnly: true }
                  : {}),
                ...(comp.subjectMask.replacementBgUrl?.trim().toLowerCase().startsWith("blob:")
                  ? { replacementBgUrl: "", localSessionOnly: true }
                  : {}),
              }
            : undefined;
          const nextLayers = comp.layers?.map((layer) =>
            layer.sourceUrl?.trim().toLowerCase().startsWith("blob:")
              ? { ...layer, sourceUrl: "", localSessionOnly: true }
              : layer
          );
          nextSe = {
            ...nextSe,
            compositing: {
              ...comp,
              ...(nextSubject ? { subjectMask: nextSubject } : {}),
              ...(nextLayers ? { layers: nextLayers } : {}),
            },
          };
        }
        return nextSe;
      }),
    };
  }
  if (next.colorGrading?.colorMatch?.referenceUrl?.trim().toLowerCase().startsWith("blob:")) {
    next = {
      ...next,
      colorGrading: {
        ...next.colorGrading,
        colorMatch: {
          ...next.colorGrading.colorMatch,
          referenceUrl: null,
          localSessionOnly: true,
        },
      },
    };
  }
  if (next.audioMixer?.ambience?.url?.trim().toLowerCase().startsWith("blob:")) {
    next = {
      ...next,
      audioMixer: {
        ...next.audioMixer,
        ambience: {
          ...next.audioMixer.ambience,
          url: "",
          localSessionOnly: true,
        },
      },
    };
  }
  if (next.smartEditing) {
    const se = next.smartEditing;
    let changed = false;
    const stripBlob = <T extends { sourceUrl: string; localSessionOnly?: boolean }>(
      list?: T[]
    ): T[] | undefined => {
      if (!list) return undefined;
      let listChanged = false;
      const mapped = list.map((item) => {
        if (item.sourceUrl?.trim().toLowerCase().startsWith("blob:")) {
          listChanged = true;
          return {
            ...item,
            sourceUrl: "",
            localSessionOnly: true,
          };
        }
        return item;
      });
      if (listChanged) changed = true;
      return listChanged ? mapped : list;
    };
    const nextCutaways = stripBlob(se.cutaways);
    const nextBroll = stripBlob(se.brollOverlays);
    const nextInserts = stripBlob(se.insertShots);
    if (changed) {
      next = {
        ...next,
        smartEditing: {
          ...se,
          ...(nextCutaways !== undefined ? { cutaways: nextCutaways } : {}),
          ...(nextBroll !== undefined ? { brollOverlays: nextBroll } : {}),
          ...(nextInserts !== undefined ? { insertShots: nextInserts } : {}),
        },
      };
    }
  }
  return next;
}

function buildNormalizedPayload(
  audioConfig: AudioMasterConfig,
  extraMeta: { voiceModel: string; voiceRate: string; chorusStartSec: string },
  visualConfig: NonNullable<AutoEditSavedConfig["visual"]> | null,
  v2Config?: AutoEditV2Config
): AutoEditSavedConfig {
  const safeV2 = sanitizeV2ForPersistence(v2Config);
  return {
    schemaVersion: safeV2 !== undefined ? 2 : 1,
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
    ...(safeV2 !== undefined ? { v2: safeV2 } : {}),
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
  productInfo,
  productThumbnailUrl,
  availableStaticImages,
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
  getMeasuredSceneDurations,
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
    ambienceFile: null,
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
  const [v2Config, setV2Config] = useState<AutoEditV2Config | undefined>(
    () => savedAutoEditConfig?.v2
  );
  const hadV2Ref = useRef<boolean>(Boolean(savedAutoEditConfig?.v2));

  const [voiceDurationSec, setVoiceDurationSec] = useState<number | null>(null);
  const [saveStatus, setSaveStatus] = useState<
    "idle" | "saving" | "saved" | "conflict" | "error"
  >(() => (savedAutoEditConfig?.updatedAt ? "saved" : "idle"));
  const [autoDirectorBusy, setAutoDirectorBusy] = useState(false);
  const [autoDirectorError, setAutoDirectorError] = useState<string | null>(null);
  const [autoDirectorVersion, setAutoDirectorVersion] = useState(0);
  const [autoDirectorVisualOverride, setAutoDirectorVisualOverride] = useState<
    NonNullable<AutoEditSavedConfig["visual"]> | null
  >(null);
  const [autoDirectorReport, setAutoDirectorReport] = useState<{
    summaryVi: string;
    usedMotionQaCount?: number;
    sceneNotes: Array<{
      sceneNumber: number;
      trimStartSec: string;
      trimDurationSec: string;
      reasonVi: string;
      trimSource?: AutoDirectorTrimSource;
      needsReview?: boolean;
      manualPreserved?: boolean;
    }>;
  } | null>(null);
  const [preserveManualTrims, setPreserveManualTrims] = useState(true);
  const [applyingPreview, setApplyingPreview] = useState(false);
  const [autoDirectorPreview, setAutoDirectorPreview] = useState<{
    baseRevision: number;
    config: AutoEditSavedConfig;
    summaryVi: string;
    usedMotionQaCount?: number;
    sceneNotes: Array<{
      sceneNumber: number;
      trimStartSec: string;
      trimDurationSec: string;
      reasonVi: string;
      trimSource?: AutoDirectorTrimSource;
      needsReview?: boolean;
      manualPreserved?: boolean;
    }>;
  } | null>(null);
  const [conflictInfo, setConflictInfo] = useState<{
    message: string;
    latestRevision: number;
    latestConfig: AutoEditSavedConfig | null;
  } | null>(null);

  // Monotonic per-record revision + out-of-order protection refs
  const revisionRef = useRef<number>(
    typeof savedAutoEditConfig?.revision === "number"
      ? savedAutoEditConfig.revision
      : 0
  );
  const requestSeqRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);

  // StrictMode-safe baseline ref: prevents spurious PATCH on initial mount
  const baselineCapturedRef = useRef(false);
  const lastSavedJsonRef = useRef<string>(
    savedAutoEditConfig
      ? JSON.stringify({
          schemaVersion: savedAutoEditConfig.v2 !== undefined ? 2 : 1,
          audio: savedAutoEditConfig.audio,
          ...(savedAutoEditConfig.visual
            ? { visual: savedAutoEditConfig.visual }
            : {}),
          ...(savedAutoEditConfig.v2 !== undefined
            ? { v2: savedAutoEditConfig.v2 }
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

  const handleVisualV2ConfigChange = useCallback(
    (nextFromVisual: AutoEditV2Config | undefined) => {
      hadV2Ref.current = true;
      setV2Config((prev) => {
        const merged: AutoEditV2Config = {
          ...(nextFromVisual ?? {}),
        };
        if (prev?.audioMixer) {
          merged.audioMixer = prev.audioMixer;
        } else {
          delete merged.audioMixer;
        }
        if (!merged.smartEditing) {
          delete merged.smartEditing;
        }
        if (!merged.typography) {
          delete merged.typography;
        }
        if (!merged.colorGrading) {
          delete merged.colorGrading;
        }
        if (!merged.transitions || merged.transitions.length === 0) {
          delete merged.transitions;
        }
        if (merged.sceneEffects && merged.sceneEffects.length === 0) {
          delete merged.sceneEffects;
        }
        if (Object.keys(merged).length > 0) {
          return merged;
        }
        // Keep an explicit empty V2 sentinel so PATCH sends `v2: { sceneEffects: [] }`
        // and the server clears stale V2 branches instead of treating it as a legacy v1 client!
        return hadV2Ref.current ? { sceneEffects: [] } : undefined;
      });
    },
    []
  );

  const handleAudioMixerV2Change = useCallback(
    (nextAudioMixer: AutoEditV2AudioMixerConfig | undefined) => {
      hadV2Ref.current = true;
      setV2Config((prev) => {
        const merged: AutoEditV2Config = { ...(prev ?? {}) };
        if (nextAudioMixer) {
          merged.audioMixer = nextAudioMixer;
        } else {
          delete merged.audioMixer;
        }
        if (merged.sceneEffects && merged.sceneEffects.length === 0) {
          delete merged.sceneEffects;
        }
        if (Object.keys(merged).length > 0) {
          return merged;
        }
        return hadV2Ref.current ? { sceneEffects: [] } : undefined;
      });
    },
    []
  );

  const persistConfig = useCallback(
    async (
      payload: AutoEditSavedConfig,
      normalizedJson: string,
      overrideExpectedRevision?: number
    ): Promise<
      | {
          ok: true;
          savedConfig: AutoEditSavedConfig;
          revision: number;
          asset?: VideoAsset;
        }
      | {
          ok: false;
          status: "conflict" | "error" | "aborted";
          error?: string;
        }
    > => {
      const seq = ++requestSeqRef.current;
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setSaveStatus("saving");
      try {
        const expectedRevision =
          typeof overrideExpectedRevision === "number"
            ? overrideExpectedRevision
            : revisionRef.current;
        const res = await fetch("/api/producer/auto-edit", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            briefId,
            expectedRevision,
            autoEditConfig: payload,
          }),
        });

        // Ignore stale out-of-order responses
        if (seq !== requestSeqRef.current) {
          return { ok: false, status: "aborted" };
        }

        if (res.status === 409) {
          const conflictJson = (await res.json().catch(() => ({}))) as {
            error?: string;
            latestRevision?: number;
            latestConfig?: AutoEditSavedConfig | null;
          };
          const msg =
            conflictJson.error ||
            "Cấu hình vừa thay đổi ở tab/phiên khác.";
          setSaveStatus("conflict");
          setConflictInfo({
            message: msg,
            latestRevision:
              typeof conflictJson.latestRevision === "number"
                ? conflictJson.latestRevision
                : revisionRef.current,
            latestConfig: conflictJson.latestConfig ?? null,
          });
          return { ok: false, status: "conflict", error: msg };
        }

        if (!res.ok) {
          const errJson = (await res.json().catch(() => ({}))) as {
            error?: string;
          };
          const msg =
            errJson.error || `Lưu cấu hình thất bại (HTTP ${res.status}).`;
          setSaveStatus("error");
          return { ok: false, status: "error", error: msg };
        }

        const json = (await res.json()) as {
          videoAsset?: VideoAsset;
          revision?: number;
        };
        if (seq !== requestSeqRef.current) {
          return { ok: false, status: "aborted" };
        }

        if (typeof json.revision === "number") {
          revisionRef.current = json.revision;
        } else if (typeof json.videoAsset?.autoEditConfig?.revision === "number") {
          revisionRef.current = json.videoAsset.autoEditConfig.revision;
        } else {
          revisionRef.current = expectedRevision + 1;
        }

        const savedConfig: AutoEditSavedConfig = json.videoAsset?.autoEditConfig ?? {
          ...payload,
          revision: revisionRef.current,
          updatedAt: new Date().toISOString(),
        };

        setConflictInfo(null);
        lastSavedJsonRef.current = normalizedJson;
        setSaveStatus("saved");
        onAutoEditConfigSavedRef.current?.(savedConfig);
        return {
          ok: true,
          savedConfig,
          revision: revisionRef.current,
          asset: json.videoAsset,
        };
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return { ok: false, status: "aborted" };
        }
        if (seq !== requestSeqRef.current) {
          return { ok: false, status: "aborted" };
        }
        setSaveStatus("error");
        return {
          ok: false,
          status: "error",
          error:
            err instanceof Error
              ? err.message
              : "Lỗi mạng khi lưu cấu hình.",
        };
      }
    },
    [briefId]
  );

  // Debounced auto-save (800ms) whenever Audio, Visual or V2 config changes after baseline capture
  useEffect(() => {
    const payload = buildNormalizedPayload(
      audioConfig,
      extraAudioMeta,
      visualConfig,
      v2Config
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
  }, [audioConfig, extraAudioMeta, visualConfig, v2Config, scenes.length, persistConfig]);

  const saveConfigNow = useCallback(async () => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    const payload = buildNormalizedPayload(
      audioConfig,
      extraAudioMeta,
      visualConfig,
      v2Config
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
    v2Config,
    savedAutoEditConfig?.updatedAt,
    persistConfig,
  ]);

  function handleForceOverwriteConflict() {
    if (!conflictInfo) return;
    const payload = buildNormalizedPayload(
      audioConfig,
      extraAudioMeta,
      visualConfig,
      v2Config
    );
    void persistConfig(payload, JSON.stringify(payload), conflictInfo.latestRevision);
  }

  function handleReloadLatestConflict() {
    if (!conflictInfo?.latestConfig) {
      window.location.reload();
      return;
    }
    const latest = conflictInfo.latestConfig;
    revisionRef.current = conflictInfo.latestRevision;
    setV2Config(latest.v2);
    if (latest.audio) {
      setAudioConfig((prev) => ({
        ...prev,
        bgmTrackUrl: latest.audio?.bgmTrackUrl ?? prev.bgmTrackUrl,
        bgmTrackTitle: latest.audio?.bgmTrackTitle ?? prev.bgmTrackTitle,
        bgmVolumePct: latest.audio?.bgmVolumePct ?? prev.bgmVolumePct,
        audioBeatMap: latest.audio?.audioBeatMap ?? prev.audioBeatMap,
        keepNativeAudio: latest.audio?.keepNativeAudio ?? prev.keepNativeAudio,
        autoSfxMode: latest.audio?.autoSfxMode ?? prev.autoSfxMode,
        enableDynamicDucking:
          latest.audio?.enableDynamicDucking ?? prev.enableDynamicDucking,
        trimLeadingSilence:
          latest.audio?.trimLeadingSilence ?? prev.trimLeadingSilence,
      }));
    }
    if (latest.visual) {
      setVisualConfig(latest.visual);
    }
    setConflictInfo(null);
    setSaveStatus("saved");
    onAutoEditConfigSavedRef.current?.(latest);
  }

  function handleApplySmartAudioPreset() {
    setAudioConfig((prev) => ({
      ...prev,
      keepNativeAudio: smartPreset.keepNativeAudio,
      bgmVolumePct: Math.round(smartPreset.recommendedBgmVolume * 100),
      autoSfxMode: smartPreset.autoSfxMode,
      enableDynamicDucking: smartPreset.enableDynamicDucking,
    }));
  }

  const [autoDirectorMode, setAutoDirectorMode] = useState<"vision" | "quick">(
    "vision"
  );
  const [trimPace, setTrimPace] = useState<"fast" | "balanced" | "full">(
    "balanced"
  );
  const [autoSaveR2AfterExport, setAutoSaveR2AfterExport] = useState(false);
  const [autoExportTrigger, setAutoExportTrigger] = useState(0);
  const [fullPipelineBusy, setFullPipelineBusy] = useState(false);
  const [fullPipelineStatus, setFullPipelineStatus] = useState<string | null>(
    null
  );

  function applyAutoDirectorConfigToState(
    nextCfg: AutoEditSavedConfig,
    summaryVi: string,
    sceneNotes: Array<{
      sceneNumber: number;
      trimStartSec: string;
      trimDurationSec: string;
      reasonVi: string;
      trimSource?: AutoDirectorTrimSource;
      needsReview?: boolean;
      manualPreserved?: boolean;
    }>,
    usedMotionQaCount?: number,
    alreadyPersisted?: boolean
  ) {
    if (typeof nextCfg.revision === "number") {
      revisionRef.current = nextCfg.revision;
    }
    const nextAudio: AudioMasterConfig = nextCfg.audio
      ? {
          ...audioConfig,
          bgmTrackUrl: nextCfg.audio.bgmTrackUrl ?? audioConfig.bgmTrackUrl,
          bgmTrackTitle: nextCfg.audio.bgmTrackTitle ?? audioConfig.bgmTrackTitle,
          bgmVolumePct: nextCfg.audio.bgmVolumePct ?? audioConfig.bgmVolumePct,
          audioBeatMap: nextCfg.audio.audioBeatMap ?? audioConfig.audioBeatMap,
          keepNativeAudio:
            nextCfg.audio.keepNativeAudio ?? audioConfig.keepNativeAudio,
          autoSfxMode: nextCfg.audio.autoSfxMode ?? audioConfig.autoSfxMode,
          enableDynamicDucking:
            nextCfg.audio.enableDynamicDucking ?? audioConfig.enableDynamicDucking,
          trimLeadingSilence:
            nextCfg.audio.trimLeadingSilence ?? audioConfig.trimLeadingSilence,
        }
      : audioConfig;
    const nextExtra = nextCfg.audio
      ? {
          ...extraAudioMeta,
          chorusStartSec:
            nextCfg.audio.chorusStartSec ?? extraAudioMeta.chorusStartSec,
        }
      : extraAudioMeta;
    const nextVisual = nextCfg.visual ?? visualConfig;
    const nextV2 = nextCfg.v2 !== undefined ? nextCfg.v2 : v2Config;

    if (nextCfg.audio) {
      setAudioConfig(nextAudio);
      setExtraAudioMeta(nextExtra);
    }
    if (nextCfg.visual) {
      setVisualConfig(nextCfg.visual);
      setAutoDirectorVisualOverride(nextCfg.visual);
      setAutoDirectorVersion((v) => v + 1);
    }
    if (nextCfg.v2 !== undefined) {
      setV2Config(nextCfg.v2);
    }
    if (alreadyPersisted) {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      // HK02: Normalize using buildNormalizedPayload (without revision/updatedAt)
      // so the debounced auto-save useEffect does not fire a redundant N+1 -> N+2 PATCH.
      lastSavedJsonRef.current = JSON.stringify(
        buildNormalizedPayload(nextAudio, nextExtra, nextVisual, nextV2)
      );
      setSaveStatus("saved");
    }
    setConflictInfo(null);
    setAutoDirectorReport({
      summaryVi: summaryVi || "Đã tự cấu hình xong hậu kỳ 6A + 6B.",
      usedMotionQaCount,
      sceneNotes: Array.isArray(sceneNotes) ? sceneNotes : [],
    });
    onAutoEditConfigSavedRef.current?.(nextCfg);
  }

  async function handleApplyAutoDirectorPreview() {
    if (!autoDirectorPreview || applyingPreview) return;
    const preview = autoDirectorPreview;
    setApplyingPreview(true);
    setAutoDirectorError(null);
    try {
      // HK02: Preserve any manual trim edits made while the preview panel was open
      const merged = mergeAutoDirectorPreviewWithLiveTrims({
        previewConfig: preview.config,
        liveVisual: visualConfig,
        preserveManualTrims,
        previewSceneNotes: preview.sceneNotes,
      });

      const payload: AutoEditSavedConfig = {
        ...merged.config,
        schemaVersion: merged.config.v2 !== undefined ? 2 : 1,
      };

      // HK02: Persist conditionally using preview.baseRevision (N -> N+1).
      // Never mutate UI state or report "applied" until PATCH succeeds.
      const saveRes = await persistConfig(
        payload,
        JSON.stringify(payload),
        preview.baseRevision
      );
      if (!saveRes.ok) {
        if (saveRes.status === "conflict") {
          setAutoDirectorError(
            saveRes.error ||
              "Phát hiện xung đột phiên bản (HTTP 409): cấu hình đã thay đổi sau khi mở xem trước. Bản chỉnh hiện tại vẫn được giữ nguyên."
          );
        } else if (saveRes.status === "error") {
          setAutoDirectorError(
            saveRes.error ||
              "Không thể lưu đề xuất Auto-Director. Bản chỉnh hiện tại vẫn được giữ nguyên."
          );
        }
        return;
      }

      setAutoDirectorPreview(null);
      applyAutoDirectorConfigToState(
        saveRes.savedConfig,
        preview.summaryVi,
        merged.sceneNotes,
        preview.usedMotionQaCount,
        true
      );
      if (saveRes.asset) {
        onAssetUpdated(saveRes.asset);
      }
    } finally {
      setApplyingPreview(false);
    }
  }

  async function handleRunAiAutoDirector(options?: {
    skipVision?: boolean;
    triggerExportAfter?: boolean;
    previewOnly?: boolean;
  }) {
    if (autoDirectorBusy || fullPipelineBusy) return;
    const useQuickMode =
      typeof options?.skipVision === "boolean"
        ? options.skipVision
        : autoDirectorMode === "quick";
    const triggerExportAfter = Boolean(options?.triggerExportAfter);
    const previewOnly = Boolean(options?.previewOnly) && !triggerExportAfter;
    const manualTrimSceneNumbers = (visualConfig?.orderedScenes ?? [])
      .filter((sc) => sc.manualTrim)
      .map((sc) => sc.sceneNumber);

    setAutoDirectorBusy(true);
    if (triggerExportAfter) {
      setFullPipelineBusy(true);
    }
    setAutoDirectorError(null);
    try {
      // 1. Auto-generate Edge TTS (0 token) if voiceover_broll is missing audio
      if (
        triggerExportAfter &&
        briefDeliveryMode === "voiceover_broll" &&
        !audioConfig.voiceoverAudioUrl &&
        initialVoiceoverScript?.trim()
      ) {
        setFullPipelineStatus("1/3 Đang tạo giọng đọc Edge TTS (0 token)...");
        const ttsRes = await fetch("/api/producer/voice", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            briefId,
            script: initialVoiceoverScript.trim(),
            voice: defaultVoiceModel || "vi-VN-HoaiMyNeural",
            rate: defaultVoiceRate || "+5%",
          }),
        });
        const ttsJson = (await ttsRes.json().catch(() => ({}))) as {
          audioUrl?: string;
          videoAsset?: VideoAsset;
        };
        if (ttsRes.ok && ttsJson.audioUrl) {
          setAudioConfig((prev) => ({
            ...prev,
            voiceoverAudioUrl: ttsJson.audioUrl!,
          }));
          if (ttsJson.videoAsset) {
            onAssetUpdated(ttsJson.videoAsset);
          }
        }
      }

      if (triggerExportAfter) {
        setFullPipelineStatus(
          useQuickMode
            ? "2/3 Đang cấu hình nhanh 6A + 6B (0 token)..."
            : "2/3 AI Vision đang soi 5–6 clip & căn beat..."
        );
      }

      const measuredDurationsByScene = getMeasuredSceneDurations?.() ?? undefined;
      const requestBody = {
        briefId,
        skipVision: useQuickMode,
        trimPace,
        previewOnly,
        preserveManualTrims,
        manualTrimSceneNumbers,
        ...(measuredDurationsByScene &&
        Object.keys(measuredDurationsByScene).length > 0
          ? { measuredDurationsByScene }
          : {}),
      };

      let res = await fetch("/api/producer/auto-director", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestBody),
      });

      // Resilience fallback: if Vision timed out (504/502/503), seamlessly retry in 0-token Quick mode
      if (!res.ok && !useQuickMode && [502, 503, 504].includes(res.status)) {
        if (triggerExportAfter) {
          setFullPipelineStatus(
            "AI Vision tạm quá tải (504) → Tự chuyển cấu hình Nhanh (0 token)..."
          );
        }
        res = await fetch("/api/producer/auto-director", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...requestBody, skipVision: true }),
        });
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.config) {
        throw new Error(data?.error || `Lỗi tự cấu hình hậu kỳ (HTTP ${res.status})`);
      }
      const nextCfg = data.config as AutoEditSavedConfig;
      const notes = Array.isArray(data.sceneNotes) ? data.sceneNotes : [];

      if (previewOnly) {
        const baseRevision =
          typeof data.baseRevision === "number"
            ? data.baseRevision
            : revisionRef.current;
        setAutoDirectorPreview({
          baseRevision,
          config: nextCfg,
          summaryVi: data.summaryVi || "Đã tạo đề xuất cắt ghép 6A + 6B (chưa áp dụng).",
          usedMotionQaCount: typeof data.usedMotionQaCount === "number" ? data.usedMotionQaCount : undefined,
          sceneNotes: notes,
        });
        return;
      }

      setAutoDirectorPreview(null);
      applyAutoDirectorConfigToState(
        nextCfg,
        data.summaryVi || "Đã tự cấu hình xong hậu kỳ 6A + 6B.",
        notes,
        typeof data.usedMotionQaCount === "number" ? data.usedMotionQaCount : undefined,
        true
      );
      if (data.asset) {
        onAssetUpdated(data.asset as VideoAsset);
      }

      if (triggerExportAfter) {
        setFullPipelineStatus("3/3 Đang khởi chạy FFmpeg.wasm xuất MP4 9:16...");
        setAutoExportTrigger((t) => t + 1);
      }
    } catch (err) {
      setAutoDirectorError(
        err instanceof Error ? err.message : "Không thể chạy AI Tự Cấu Hình Hậu Kỳ."
      );
    } finally {
      setAutoDirectorBusy(false);
      setFullPipelineBusy(false);
      setTimeout(() => setFullPipelineStatus(null), 2000);
    }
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

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-xl border border-white/15 bg-white/5 p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setAutoDirectorMode("vision")}
              className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                autoDirectorMode === "vision"
                  ? "bg-violet-500 text-white"
                  : "text-purple-200/75 hover:text-white"
              }`}
              title="Gemini Vision xem đủ 5–6 clip để chọn đoạn cắt mượt nhất"
            >
              AI Vision (5–6 clip)
            </button>
            <button
              type="button"
              onClick={() => setAutoDirectorMode("quick")}
              className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                autoDirectorMode === "quick"
                  ? "bg-emerald-500 text-white"
                  : "text-purple-200/75 hover:text-white"
              }`}
              title="Dùng Smart Preset + Beat Map BGM (0 token)"
            >
              Nhanh (0 token)
            </button>
          </div>

          <div
            className="inline-flex items-center rounded-xl border border-white/15 bg-white/5 p-0.5 text-[11px]"
            title="Chọn nhịp cắt thời lượng mỗi Look cho Auto-Director"
          >
            {(
              [
                { id: "fast", label: "Nhanh", title: "Cắt gắt bắt beat (1.4–2.5s/Look)" },
                { id: "balanced", label: "Vừa (~85%)", title: "Khuyên dùng: giữ ~85% clip theo từng Template (ref-39: 1.4–1.8s · ref-40: 5.0–5.8s · ref-41/4s: 3.2–3.6s)" },
                { id: "full", label: "Gần trọn (~95%)", title: "Giữ gần trọn clip (~95%), chỉ tỉa 0.2s mép đơ" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTrimPace(opt.id)}
                title={opt.title}
                className={`rounded-lg px-2 py-1 font-semibold transition ${
                  trimPace === opt.id
                    ? "bg-fuchsia-500 text-white"
                    : "text-purple-200/75 hover:text-white"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <label
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] font-medium text-purple-100"
            title="Giữ nguyên các cảnh bạn đã tự chỉnh trim tay khi Auto-Director đề xuất đoạn cắt"
          >
            <input
              type="checkbox"
              checked={preserveManualTrims}
              onChange={(e) => setPreserveManualTrims(e.target.checked)}
              className="h-3.5 w-3.5 rounded accent-emerald-500"
            />
            <span>Giữ trim tay</span>
          </label>

          <label
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] font-medium text-purple-100"
            title="Nếu tích, video MP4 xuất xong sẽ tự upload lên Cloud R2 (ghi đè xóa bản cũ của brief này)"
          >
            <input
              type="checkbox"
              checked={autoSaveR2AfterExport}
              onChange={(e) => setAutoSaveR2AfterExport(e.target.checked)}
              className="h-3.5 w-3.5 rounded accent-violet-500"
            />
            <span>Tự lưu R2</span>
          </label>

          <button
            type="button"
            onClick={() => handleRunAiAutoDirector({ previewOnly: true })}
            disabled={autoDirectorBusy || fullPipelineBusy}
            title="Xem trước đề xuất cắt ghép (tận dụng Motion QA hợp lệ · chưa ghi đè timeline)"
            className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-100 transition hover:bg-cyan-500/25 disabled:opacity-60"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Xem trước đề xuất</span>
          </button>

          <button
            type="button"
            onClick={() => handleRunAiAutoDirector()}
            disabled={autoDirectorBusy || fullPipelineBusy}
            className="inline-flex items-center gap-1.5 rounded-xl border border-violet-400/40 bg-violet-500/20 px-3 py-1.5 text-xs font-semibold text-violet-100 transition hover:bg-violet-500/30 disabled:opacity-60"
          >
            {autoDirectorBusy && !fullPipelineBusy ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Đang cấu hình...</span>
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5" />
                <span>Chỉ cấu hình 6A+6B</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() =>
              handleRunAiAutoDirector({ triggerExportAfter: true })
            }
            disabled={
              autoDirectorBusy ||
              fullPipelineBusy ||
              scenes.filter((s) => Boolean(s.videoUrl)).length === 0
            }
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-500 to-fuchsia-500 px-3.5 py-1.5 text-xs font-semibold text-white shadow-md shadow-violet-950/40 transition hover:brightness-110 disabled:opacity-60"
          >
            {fullPipelineBusy ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>{fullPipelineStatus || "Đang dựng & xuất..."}</span>
              </>
            ) : (
              <>
                <Film className="h-3.5 w-3.5" />
                <span>AI Dựng &amp; Xuất trọn gói</span>
              </>
            )}
          </button>

          {saveStatus !== "idle" && (
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium ${
              saveStatus === "saving"
                ? "border-violet-400/30 bg-violet-500/15 text-violet-200"
                : saveStatus === "saved"
                  ? "border-emerald-400/30 bg-emerald-500/15 text-emerald-200"
                  : saveStatus === "conflict"
                    ? "border-amber-400/40 bg-amber-500/15 text-amber-200"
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
            {saveStatus === "conflict" && (
              <>
                <AlertTriangle className="h-3 w-3 text-amber-300" />
                <span>Xung đột phiên bản</span>
              </>
            )}
            {saveStatus === "error" && <span>Chưa lưu được cấu hình</span>}
          </span>
          )}
        </div>
      </div>

      {autoDirectorError && (
        <div className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-3.5 py-2.5 text-xs text-rose-100">
          <strong>AI Tự Cấu Hình 6A + 6B:</strong> {autoDirectorError}
        </div>
      )}

      {autoDirectorPreview && (
        <div className="rounded-xl border border-cyan-400/40 bg-cyan-500/10 px-3.5 py-3 text-xs text-cyan-50 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-semibold text-cyan-200">
              👀 Xem trước đề xuất Auto-Director (chưa áp dụng): {autoDirectorPreview.summaryVi}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleApplyAutoDirectorPreview}
                disabled={applyingPreview}
                className="rounded-lg bg-emerald-500 px-3 py-1 text-[11px] font-semibold text-white hover:bg-emerald-400 disabled:opacity-60"
              >
                {applyingPreview ? "Đang lưu..." : "Áp dụng đề xuất"}
              </button>
              <button
                type="button"
                onClick={() => setAutoDirectorPreview(null)}
                className="rounded-lg border border-white/20 px-2.5 py-1 text-[11px] font-semibold text-cyan-100 hover:bg-white/10"
              >
                Hủy
              </button>
            </div>
          </div>
          {autoDirectorPreview.sceneNotes.length > 0 && (
            <ul className="space-y-1 text-[11px] text-cyan-100/90">
              {autoDirectorPreview.sceneNotes.map((n) => (
                <li key={n.sceneNumber} className="flex flex-wrap items-center gap-1.5">
                  <span>
                    • <strong>SC-0{n.sceneNumber}</strong> ({n.trimStartSec}s →{" "}
                    {Math.round(
                      (parseFloat(n.trimStartSec || "0") + parseFloat(n.trimDurationSec || "0")) * 10
                    ) / 10}
                    s · {n.trimDurationSec || "full"}s): {n.reasonVi}
                  </span>
                  {n.trimSource && (
                    <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-200">
                      {n.trimSource === "motion_qa"
                        ? "Motion QA"
                        : n.trimSource === "manual_preserved"
                          ? "Giữ trim tay"
                          : n.trimSource === "veo_lipsync_locked"
                            ? "Khóa Veo nói"
                            : n.trimSource === "vision"
                              ? "AI Vision"
                              : "Quick"}
                    </span>
                  )}
                  {n.needsReview && (
                    <span className="rounded bg-amber-500/25 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
                      Cần xem lại
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {autoDirectorReport && (
        <div className="rounded-xl border border-violet-400/35 bg-violet-500/15 px-3.5 py-3 text-xs text-purple-100 space-y-1.5">
          <div className="font-semibold text-violet-200">
            ✨ {autoDirectorReport.summaryVi}
          </div>
          {autoDirectorReport.sceneNotes.length > 0 && (
            <ul className="space-y-0.5 text-[11px] text-purple-100/85">
              {autoDirectorReport.sceneNotes.map((n) => (
                <li key={n.sceneNumber} className="flex flex-wrap items-center gap-1.5">
                  <span>
                    • <strong>SC-0{n.sceneNumber}</strong> ({n.trimStartSec}s →{" "}
                    {Math.round(
                      (parseFloat(n.trimStartSec || "0") + parseFloat(n.trimDurationSec || "0")) * 10
                    ) / 10}
                    s · {n.trimDurationSec || "full"}s): {n.reasonVi}
                  </span>
                  {n.trimSource && (
                    <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-violet-200">
                      {n.trimSource === "motion_qa"
                        ? "Motion QA"
                        : n.trimSource === "manual_preserved"
                          ? "Giữ trim tay"
                          : n.trimSource === "veo_lipsync_locked"
                            ? "Khóa Veo nói"
                            : n.trimSource === "vision"
                              ? "AI Vision"
                              : "Quick"}
                    </span>
                  )}
                  {n.needsReview && (
                    <span className="rounded bg-amber-500/25 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
                      Cần xem lại
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {conflictInfo && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3.5 py-2.5 text-xs text-amber-100">
          <span>
            <strong>Xung đột lưu cấu hình (HTTP 409):</strong> {conflictInfo.message}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleReloadLatestConflict}
              className="rounded-lg bg-amber-500/30 px-2.5 py-1 text-[11px] font-semibold text-amber-50 hover:bg-amber-500/40"
            >
              Tải bản mới nhất
            </button>
            <button
              type="button"
              onClick={handleForceOverwriteConflict}
              className="rounded-lg border border-amber-300/40 px-2.5 py-1 text-[11px] font-semibold text-amber-100 hover:bg-white/10"
            >
              Ghi đè bằng bản này
            </button>
          </div>
        </div>
      )}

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
        audioMixerV2={v2Config?.audioMixer}
        hasVeoLipSyncScene={scenes.some((s) => s.speakingMode === "veo_lip_sync")}
        briefDeliveryMode={briefDeliveryMode}
        previewNativeUrl={scenes.find((s) => s.videoUrl)?.videoUrl ?? null}
        onAudioConfigChange={setAudioConfig}
        onAudioMixerV2Change={handleAudioMixerV2Change}
        onExtraAudioMetaChange={setExtraAudioMeta}
        onAssetUpdated={onAssetUpdated}
        onVoiceDurationChange={setVoiceDurationSec}
      />

      {/* Agent 06B: Visual Editor & MP4 Renderer */}
      <VisualEditorStudio
        key={autoDirectorVersion}
        briefId={briefId}
        productName={productName}
        productInfo={productInfo}
        productThumbnailUrl={productThumbnailUrl}
        availableStaticImages={availableStaticImages}
        briefDeliveryMode={briefDeliveryMode}
        smartPreset={smartPreset}
        scenes={scenes}
        audioConfig={audioConfig}
        voiceDurationSec={voiceDurationSec}
        savedFinalMp4Url={savedFinalMp4Url}
        savedVisualConfig={autoDirectorVisualOverride ?? savedAutoEditConfig?.visual ?? null}
        savedV2Config={v2Config}
        onVisualConfigChange={handleVisualConfigChange}
        onV2ConfigChange={handleVisualV2ConfigChange}
        onBeforeExport={saveConfigNow}
        onApplySmartAudioPreset={handleApplySmartAudioPreset}
        onFinalSaved={onFinalSaved}
        autoExportTrigger={autoExportTrigger}
        autoSaveToCloudAfterExport={autoSaveR2AfterExport}
      />
    </div>
  );
}
