import type { AudioBeatMap, DeliveryMode } from "@/types/agent";

export interface SceneBeatSlice {
  sceneNumber: number;
  recommendedClipSec: 4 | 6 | 8;
  startSec: number;
  endSec: number;
  beatSyncCue: string;
  englishChoreographyDirective: string;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function isLikelyLipSyncScene(
  sceneNumber: number,
  sceneCount: number,
  deliveryMode: DeliveryMode
): boolean {
  if (deliveryMode !== "veo_talking_head") return false;
  if (sceneNumber === 1) return true;
  if (sceneCount >= 3 && sceneNumber === sceneCount) return true;
  return false;
}

/**
 * Computes per-scene beat windows, recommended Veo 3 clip durations (4s or 8s),
 * Vietnamese UI cues, and English Veo 3 choreography directives from `audioBeatMap`.
 * Runs deterministically with 0 AI tokens.
 */
export function buildSceneBeatSlices(params: {
  audioBeatMap?: AudioBeatMap | null;
  sceneCount: number;
  deliveryMode: DeliveryMode;
}): SceneBeatSlice[] {
  const sceneCount = Math.max(1, Math.min(6, Math.round(params.sceneCount || 3)));
  const { audioBeatMap, deliveryMode } = params;

  // Fallback when no AudioBeatMap is attached: still provide clean 4s/8s pacing cues
  if (!audioBeatMap || !Number.isFinite(audioBeatMap.durationSec) || audioBeatMap.durationSec <= 0) {
    let cursor = 0;
    const slices: SceneBeatSlice[] = [];
    for (let i = 0; i < sceneCount; i++) {
      const sceneNumber = i + 1;
      const lipSync = isLikelyLipSyncScene(sceneNumber, sceneCount, deliveryMode);
      const isMiddleBroll = sceneCount >= 3 && sceneNumber > 1 && sceneNumber < sceneCount;
      const recommendedClipSec: 4 | 8 = lipSync
        ? 8
        : isMiddleBroll && (deliveryMode === "visual_music_only" || sceneCount >= 4)
          ? 4
          : 8;

      const startSec = round1(cursor);
      const endSec = round1(cursor + recommendedClipSec);
      cursor = endSec;

      const beatSyncCue = lipSync
        ? `${startSec.toFixed(1)}–${endSec.toFixed(1)}s: Thoại khớp miệng 8s · 0.8s cuối khép môi cười`
        : recommendedClipSec === 4
          ? `${startSec.toFixed(1)}–${endSec.toFixed(1)}s: Nhịp chuyển cận nhanh 4s · 1 động tác gọn`
          : sceneNumber === 1
            ? `${startSec.toFixed(1)}–${endSec.toFixed(1)}s: Mở cảnh tạo đà 8s · 3 nhịp rõ ràng`
            : `${startSec.toFixed(1)}–${endSec.toFixed(1)}s: Kết cảnh 8s · Giữ dáng chốt mượt`;

      const englishChoreographyDirective = lipSync
        ? `TIMELINE (${recommendedClipSec}s lip-sync clip): 0-2s natural eye-level opening line & gentle head tilt; 2-4s relaxed hand gesture toward garment detail while speaking; 4-6s warm conversational emphasis with subtle eyebrow raise & weight shift; 6-8s finish line by 7.2s then hold a warm closed-lip smile 7.2-8.0s.`
        : recommendedClipSec === 4
          ? `TIMELINE (4s snappy B-roll clip): 0-1.5s initiate tactile detail/pose shift from Frame 1; 1.5-3.0s peak garment reveal with natural micro-action; 3.0-4.0s clean poised smile & hold for cut.`
          : `TIMELINE (8s detailed 4-beat clip): 0-2s establish Frame 1 pose, weight shift & initial eye gaze; 2-4s primary fashion motion (step / controlled 40° turn / tactile fabric touch with locked hemline); 4-6s secondary angle reveal + authentic micro-action (hair tuck / strap adjust / self-zoom) & eye contact shift; 6-8s poised recovery & warm relaxed smile hold.`;

      slices.push({
        sceneNumber,
        recommendedClipSec,
        startSec,
        endSec,
        beatSyncCue,
        englishChoreographyDirective,
      });
    }
    return slices;
  }

  const bpm = Math.max(60, Math.min(200, Math.round(audioBeatMap.bpm || 110)));
  const totalTrackSec = Math.max(4, audioBeatMap.durationSec);
  const beatDropSec =
    typeof audioBeatMap.beatDropSec === "number" &&
    Number.isFinite(audioBeatMap.beatDropSec) &&
    audioBeatMap.beatDropSec > 0.3 &&
    audioBeatMap.beatDropSec < totalTrackSec
      ? round1(audioBeatMap.beatDropSec)
      : null;

  // Build sorted, deduplicated cut candidates from recommendedCutsSec (plus beatDropSec)
  const rawCuts = (audioBeatMap.recommendedCutsSec ?? [])
    .filter((t) => typeof t === "number" && Number.isFinite(t) && t > 0.8 && t < totalTrackSec - 0.4)
    .map((t) => round1(t))
    .sort((a, b) => a - b);

  const uniqueCuts: number[] = [];
  for (const cut of rawCuts) {
    if (uniqueCuts.length === 0 || cut - uniqueCuts[uniqueCuts.length - 1] >= 1.5) {
      uniqueCuts.push(cut);
    }
  }

  // Choose sceneCount - 1 internal boundaries
  const internalBoundaries: number[] = [];
  if (sceneCount > 1) {
    if (uniqueCuts.length >= sceneCount - 1) {
      // Prioritize beatDropSec as boundary 1 (between Scene 1 & Scene 2) for slow_build_then_drop
      if (
        audioBeatMap.energyCurve === "slow_build_then_drop" &&
        beatDropSec !== null &&
        beatDropSec >= 2.0 &&
        beatDropSec <= 8.5
      ) {
        internalBoundaries.push(beatDropSec);
        const remaining = uniqueCuts.filter((c) => c > beatDropSec + 1.5);
        for (const c of remaining) {
          if (internalBoundaries.length < sceneCount - 1) {
            internalBoundaries.push(c);
          }
        }
      } else {
        for (let i = 0; i < sceneCount - 1; i++) {
          internalBoundaries.push(uniqueCuts[i]);
        }
      }
    } else {
      internalBoundaries.push(...uniqueCuts);
    }

    // Pad any remaining boundaries evenly if track has fewer cuts than scenes - 1
    while (internalBoundaries.length < sceneCount - 1) {
      const prev = internalBoundaries.length > 0 ? internalBoundaries[internalBoundaries.length - 1] : 0;
      const remainingSlots = sceneCount - internalBoundaries.length;
      const remainingDur = Math.max(4 * remainingSlots, totalTrackSec - prev);
      const step = round1(Math.min(8, Math.max(3.5, remainingDur / remainingSlots)));
      internalBoundaries.push(round1(prev + step));
    }
    internalBoundaries.sort((a, b) => a - b);
  }

  const slices: SceneBeatSlice[] = [];
  for (let i = 0; i < sceneCount; i++) {
    const sceneNumber = i + 1;
    const startSec = i === 0 ? 0 : internalBoundaries[i - 1];
    const nextBoundary =
      i < internalBoundaries.length
        ? internalBoundaries[i]
        : round1(Math.min(totalTrackSec, startSec + 8));
    const endSec = round1(Math.max(startSec + 2.5, nextBoundary));
    const windowDur = round1(endSec - startSec);

    const lipSync = isLikelyLipSyncScene(sceneNumber, sceneCount, deliveryMode);
    const isMiddleScene = sceneCount >= 3 && sceneNumber > 1 && sceneNumber < sceneCount;
    const isSlowBuildOpening =
      sceneNumber === 1 && audioBeatMap.energyCurve === "slow_build_then_drop";
    const isClosingScene = sceneCount > 1 && sceneNumber === sceneCount;

    let recommendedClipSec: 4 | 8 = 8;
    if (lipSync) {
      recommendedClipSec = 8;
    } else if (isSlowBuildOpening || isClosingScene) {
      recommendedClipSec = 8;
    } else if (windowDur <= 4.5 || (isMiddleScene && bpm >= 118)) {
      recommendedClipSec = 4;
    } else {
      recommendedClipSec = 8;
    }

    // Check relationship with beatDropSec
    const dropInsideWindow =
      beatDropSec !== null &&
      beatDropSec > startSec + 0.4 &&
      beatDropSec < endSec - 0.4;
    const startsOnDrop =
      beatDropSec !== null && Math.abs(startSec - beatDropSec) <= 0.5;
    const endsAtDrop =
      beatDropSec !== null && Math.abs(endSec - beatDropSec) <= 0.5;

    let beatSyncCue: string;
    let englishChoreographyDirective: string;

    // Separate beat cut windows from mechanical pose snapping:
    // only suggest a beat-drop pose hit for slow_build_then_drop or upbeat visual_music_only.
    const allowBeatPoseSnap =
      deliveryMode === "visual_music_only" && bpm >= 108;

    if (lipSync) {
      beatSyncCue = `${startSec.toFixed(1)}–${endSec.toFixed(1)}s: Thoại khớp miệng 8s · Giữ nhịp ${bpm} BPM (0% BGM trong Veo)`;
      englishChoreographyDirective = `AUDIO BEAT TIMELINE (${bpm} BPM, 8s lip-sync clip — 0% BGM): 0-2s eye-level opening Hanoi Vietnamese delivery & gentle head tilt; 2-4s one-hand tactile gesture toward collar/fabric while speaking; 4-6s conversational emphasis & subtle shoulder shift; 6-8s finish line by 7.2s, 7.2-8.0s silent warm closed-lip smile hold.`;
    } else if (dropInsideWindow && beatDropSec !== null && (audioBeatMap.energyCurve === "slow_build_then_drop" || allowBeatPoseSnap)) {
      const localDrop = round1(Math.min(recommendedClipSec - 1.0, Math.max(1.2, beatDropSec - startSec)));
      beatSyncCue = `${startSec.toFixed(1)}–${beatDropSec.toFixed(1)}s: Tạo đà · ${beatDropSec.toFixed(1)}s BEAT DROP: Đổi dáng rõ nhịp`;
      englishChoreographyDirective = `MUSIC TIMELINE (${bpm} BPM, ${recommendedClipSec}s clip — 0% BGM): 0-${Math.min(2, localDrop).toFixed(1)}s calm poised build-up & weight shift; ${Math.min(2, localDrop).toFixed(1)}-${localDrop.toFixed(1)}s anticipation glance; at ${localDrop.toFixed(1)}s BEAT DROP execute the primary pose transition/turn (keeping garment hemline locked); ${Math.min(recommendedClipSec - 2, localDrop + 1.5).toFixed(1)}-${recommendedClipSec}.0s natural settle & clean hold.`;
    } else if (startsOnDrop && beatDropSec !== null && allowBeatPoseSnap) {
      const settleAt = round1(recommendedClipSec * 0.65);
      beatSyncCue = `${startSec.toFixed(1)}s BEAT DROP: Bùng dáng ngay 0.0s · Khớp nhịp ${bpm} BPM`;
      englishChoreographyDirective = `MUSIC TIMELINE (${bpm} BPM, ${recommendedClipSec}s clip — 0% BGM): 0-2s opens on beat with immediate confident step/turn & natural fabric inertia (locked hemline); 2-4s secondary detail reveal & gaze shift; 4-${Math.max(4.5, settleAt).toFixed(1)}s natural settle; ${Math.max(4.5, settleAt).toFixed(1)}-${recommendedClipSec}.0s poised hold.`;
    } else if (endsAtDrop && beatDropSec !== null && allowBeatPoseSnap) {
      const triggerAt = round1(Math.max(1.5, recommendedClipSec - 1.5));
      beatSyncCue = `${startSec.toFixed(1)}–${endSec.toFixed(1)}s: Tạo đà · Kết cảnh chuyển nhịp ${beatDropSec.toFixed(1)}s`;
      englishChoreographyDirective = `MUSIC TIMELINE (${bpm} BPM, ${recommendedClipSec}s clip — 0% BGM): 0-2s poised opening & weight shift; 2-${triggerAt.toFixed(1)}s tactile garment showcase & motivated eye gaze; ${triggerAt.toFixed(1)}-${recommendedClipSec}.0s clean settle leading into the beat-drop cut.`;
    } else if (recommendedClipSec === 4) {
      beatSyncCue = `${startSec.toFixed(1)}–${endSec.toFixed(1)}s: Nhịp chuyển gọn 4s (${bpm} BPM) · 1 hành động chính`;
      englishChoreographyDirective = `PACING TIMELINE (${bpm} BPM, 4s clip — 0% BGM): 0-1.5s initiate primary pose/detail from Frame 1; 1.5-3.0s clear garment reveal with motivated gaze; 3.0-4.0s natural settle & hold for cut.`;
    } else {
      beatSyncCue = `${startSec.toFixed(1)}–${endSec.toFixed(1)}s: Nhịp mượt 8s (${bpm} BPM) · 1 ý định chính rõ ràng`;
      englishChoreographyDirective = `PACING TIMELINE (${bpm} BPM, 8s clip — 0% BGM): 0-2s establish Frame 1 pose & weight transfer; 2-4.5s primary fashion motion (step / controlled turn / tactile fabric touch with locked hemline); 4.5-6.5s motivated gaze & detail reveal; 6.5-8s natural settle & clean hold.`;
    }

    slices.push({
      sceneNumber,
      recommendedClipSec,
      startSec,
      endSec,
      beatSyncCue,
      englishChoreographyDirective,
    });
  }

  return slices;
}

/**
 * Formats beat slices into a compact prompt block for Agent 03 Creative Director.
 */
export function formatBeatChoreographyPromptBlock(
  slices: SceneBeatSlice[],
  audioBeatMap?: AudioBeatMap | null
): string {
  const header = audioBeatMap
    ? `=== 3C. NHỊP NHẠC MUSIC-FIRST & BIÊN ĐẠO BEAT CHOREOGRAPHY (TỪ AGENT 06A) ===
- Nhịp nhạc: ${audioBeatMap.bpm} BPM | Energy: ${audioBeatMap.energyCurve} | Tổng dài: ${audioBeatMap.durationSec}s
- Điểm Beat-Drop mạnh nhất: **${audioBeatMap.beatDropSec}s** | Các mốc cắt đề xuất: ${audioBeatMap.recommendedCutsSec.join("s, ")}s
- BẮT BUỘC gán đúng \`recommendedClipSec\` (4 hoặc 8), \`durationSec\` (khớp 4 hoặc 8), \`beatSyncCue\`, và nhúng chỉ dẫn mốc giây bắt beat vào \`veoVideoPrompt\` của từng cảnh (KHÔNG ép Veo 3 tạo nhạc nền — luôn giữ 0% BGM trong Veo 3):`
    : `=== 3C. PHÂN BỔ THỜI LƯỢNG CLIP VEO 3 (4s / 8s) & NHỊP CHUYỂN CẢNH ===
- Gán đúng \`recommendedClipSec\` (4 hoặc 8), \`durationSec\`, \`beatSyncCue\` cho từng cảnh để tối ưu nhịp cắt TikTok:`;

  const lines = slices.map(
    (s) =>
      `  * Cảnh ${s.sceneNumber} [recommendedClipSec=${s.recommendedClipSec}s | ${s.startSec.toFixed(1)}–${s.endSec.toFixed(1)}s]:
    - beatSyncCue (UI tiếng Việt): "${s.beatSyncCue}"
    - Veo 3 Choreography Directive (nhúng vào veoVideoPrompt): "${s.englishChoreographyDirective}"`
  );

  return `${header}\n${lines.join("\n")}`;
}
