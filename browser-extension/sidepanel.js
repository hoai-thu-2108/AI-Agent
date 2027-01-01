const STORAGE_KEY = "xuSidekickCampaign";
const LOCAL_KEY = "xu-studio:sidekick-campaign";
const DONE_KEY_PREFIX = "xuSidekickDone:";
const STUDIO_TAB_PATTERNS = [
  "https://ai-agent-aki.vercel.app/*",
  "http://localhost/*",
  "http://127.0.0.1/*",
];

const root = document.getElementById("root");
const toastEl = document.getElementById("toast");
let toastTimer = null;
let currentCampaignId = null;
const croppedThumbCache = new Map();

function withCampaignPrefix(filename) {
  if (!filename) return filename;
  if (currentCampaignId == null || currentCampaignId === "") return filename;
  const prefix = `${currentCampaignId}_`;
  return filename.startsWith(prefix) ? filename : `${prefix}${filename}`;
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Actively pulls the latest campaign payload from any open Studio tab's localStorage.
 * Recovers automatically if the user installed/reloaded the extension without refreshing
 * the Studio tab (so studio-bridge.js wasn't injected yet on that machine).
 */
async function pullFromStudioTabs(showFeedback = false) {
  try {
    const tabs = await chrome.tabs.query({ url: STUDIO_TAB_PATTERNS });
    if (!tabs || tabs.length === 0) {
      if (showFeedback) showToast("Không tìm thấy tab Xu Studio đang mở.");
      return null;
    }
    const sorted = [...tabs].sort(
      (a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0)
    );
    let newest = null;
    for (const tab of sorted) {
      if (!tab.id) continue;
      try {
        const [{ result }] = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          args: [LOCAL_KEY],
          func: (key) => {
            try {
              const raw = localStorage.getItem(key);
              return raw ? JSON.parse(raw) : null;
            } catch {
              return null;
            }
          },
        });
        if (result && Array.isArray(result.scenes)) {
          if (!newest || (result.syncedAt || 0) > (newest.syncedAt || 0)) {
            newest = result;
          }
        }
      } catch {
        // Skip tabs that cannot be scripted
      }
    }
    if (newest) {
      const existing = (await chrome.storage.local.get(STORAGE_KEY))[STORAGE_KEY];
      if (!existing || (newest.syncedAt || 0) >= (existing.syncedAt || 0)) {
        await chrome.storage.local.set({ [STORAGE_KEY]: newest });
        if (showFeedback) {
          const modeLabel = newest.mode === "images" ? "Tạo Ảnh" : "Tạo Video";
          showToast(
            `Đã đồng bộ Brief #${newest.briefId} · ${modeLabel} (${newest.scenes.length} cảnh)!`
          );
        }
        return newest;
      }
    }
    if (showFeedback) {
      showToast(
        "Chưa thấy dữ liệu mới — hãy bấm 'Gửi Extension' ở Bước 3 (Tạo Ảnh) hoặc Bước 4 (Tạo Video) trong Studio."
      );
    }
    return null;
  } catch {
    if (showFeedback) {
      showToast("Không thể đọc tab Studio — hãy refresh tab Studio rồi thử lại.");
    }
    return null;
  }
}

function showToast(message) {
  toastEl.textContent = message;
  toastEl.style.display = "block";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.style.display = "none";
  }, 2400);
}

async function copyText(text, label) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(`Đã copy ${label}!`);
  } catch {
    showToast("Không thể copy — hãy cấp quyền clipboard.");
  }
}

function downloadImage(url, filename) {
  if (!url) return;
  const finalName = withCampaignPrefix(filename);
  chrome.downloads.download({ url, filename: finalName }, () => {
    if (chrome.runtime.lastError) {
      showToast(`Lỗi tải ${finalName}: ${chrome.runtime.lastError.message}`);
      return;
    }
    showToast(`Đang tải ${finalName}...`);
  });
}

/**
 * Crops a collage image using normalized 0..1000 EXIF-oriented coordinates into a JPEG dataURL.
 * Uses dataURL instead of short-lived blob URLs so Chrome "Save As" dialogs never expire.
 */
async function cropImageToDataUrl(url, cropBox, maxDimension = 0) {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const blob = await res.blob();
  const bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" });

  try {
    const sx = Math.max(0, Math.round((cropBox.x / 1000) * bitmap.width));
    const sy = Math.max(0, Math.round((cropBox.y / 1000) * bitmap.height));
    const sw = Math.max(
      1,
      Math.min(bitmap.width - sx, Math.round((cropBox.w / 1000) * bitmap.width))
    );
    const sh = Math.max(
      1,
      Math.min(bitmap.height - sy, Math.round((cropBox.h / 1000) * bitmap.height))
    );

    let outW = sw;
    let outH = sh;
    if (maxDimension > 0 && Math.max(sw, sh) > maxDimension) {
      const scale = maxDimension / Math.max(sw, sh);
      outW = Math.max(1, Math.round(sw * scale));
      outH = Math.max(1, Math.round(sh * scale));
    }

    const canvas = document.createElement("canvas");
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable");
    ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, outW, outH);
    return canvas.toDataURL("image/jpeg", maxDimension > 0 ? 0.85 : 0.92);
  } finally {
    bitmap.close?.();
  }
}

function isValidCropBoxClient(cropBox) {
  return Boolean(
    cropBox &&
      typeof cropBox.x === "number" &&
      typeof cropBox.y === "number" &&
      typeof cropBox.w === "number" &&
      typeof cropBox.h === "number" &&
      cropBox.w >= 40 &&
      cropBox.h >= 40
  );
}

/**
 * Crops a collage outfit image right inside the Side Panel and downloads as a JPEG dataURL.
 */
async function downloadCroppedOutfit(url, cropBox, filename) {
  if (!url) return;
  const finalName = withCampaignPrefix(filename);
  if (!isValidCropBoxClient(cropBox)) {
    showToast("Thiếu tọa độ crop hợp lệ — hãy duyệt vùng cắt trên tab Studio.");
    return;
  }
  try {
    showToast(`Đang cắt & tải ${finalName}...`);
    const dataUrl = await cropImageToDataUrl(url, cropBox, 0);
    chrome.downloads.download({ url: dataUrl, filename: finalName }, () => {
      if (chrome.runtime.lastError) {
        showToast(`Lỗi tải ảnh crop: ${chrome.runtime.lastError.message}`);
        return;
      }
      showToast(`Đã tải ảnh crop ${finalName}!`);
    });
  } catch (err) {
    console.error("Crop download error:", err);
    showToast("Lỗi cắt ảnh tự động — hãy tải ảnh Set ở tab Studio.");
  }
}

async function render(allowAutoPull = true) {
  const data = await chrome.storage.local.get(STORAGE_KEY);
  let campaign = data[STORAGE_KEY];

  if (allowAutoPull) {
    const pulled = await pullFromStudioTabs(false);
    if (pulled && (!campaign || (pulled.syncedAt || 0) > (campaign.syncedAt || 0))) {
      campaign = pulled;
    }
  }

  if (!campaign || !Array.isArray(campaign.scenes)) {
    root.innerHTML = `
      <div class="empty">
        <div style="font-weight:700;color:#fff;margin-bottom:6px">Chưa có chiến dịch nào được gửi</div>
        <div>Mở <strong>Studio → Bước 3 (Tạo Ảnh)</strong> hoặc <strong>Bước 4 (Tạo Video Veo 3)</strong> rồi bấm nút <strong>"Gửi Extension"</strong> để đồng bộ đúng bộ Prompt &amp; Ảnh tham chiếu tại đây.</div>
        <div style="margin-top:10px">
          <button id="pull-now-btn" style="width:100%">🔄 Đồng bộ ngay từ tab Studio đang mở</button>
        </div>
      </div>
    `;
    const pullBtn = document.getElementById("pull-now-btn");
    pullBtn?.addEventListener("click", async () => {
      const synced = await pullFromStudioTabs(true);
      if (synced) render(false);
    });
    return;
  }

  const mode = campaign.mode === "images" ? "images" : "video";
  const isImageMode = mode === "images";
  const isDecor = campaign.campaignType === "decor";
  const isIngredientsVideo = !isImageMode && !isDecor && campaign.flowVideoMode === "ingredients";

  const doneKey = `${DONE_KEY_PREFIX}${campaign.briefId}:${mode}`;
  const doneStore = await chrome.storage.local.get(doneKey);
  const doneMap = doneStore[doneKey] || {};

  currentCampaignId = campaign.productId ?? null;
  const doneCount = campaign.scenes.filter((s) => doneMap[s.sceneNumber]).length;

  root.innerHTML = "";

  // Campaign Header Card (escaped HTML for safe rendering)
  const headerCard = document.createElement("div");
  headerCard.className = "card";
  const pillText = isDecor
    ? isImageMode
      ? "🌸 DECOR · TẠO ẢNH KEYFRAME"
      : campaign.decorVideoEngine === "gemini_10s" || campaign.decorVideoEngine === "grok_15s"
        ? "🎬 DECOR · GEMINI 10S (START + END)"
        : campaign.decorVideoEngine === "veo_1x8s"
          ? "🎬 DECOR · VEO 1×8S (START + END)"
          : campaign.decorVideoEngine === "veo_4_storyboard"
            ? "🎬 DECOR · VEO 4 CẢNH STORYBOARD"
            : "🎬 DECOR · VEO 3.1 (START + END)"
    : isImageMode
      ? "📸 BƯỚC 3 · CHẾ ĐỘ TẠO ẢNH 4-REF"
      : "🎬 BƯỚC 4 · CHẾ ĐỘ TẠO VIDEO VEO 3";

  headerCard.innerHTML = `
    <div class="mode-pill ${mode}">
      ${pillText}
    </div>
    <div style="font-weight:700;color:#fff;font-size:13px">${escapeHtml(campaign.productName || "Chiến dịch Studio")}</div>
    <div class="sub" style="margin-top:2px">Brief #${escapeHtml(campaign.briefId)} · Tiến độ ${isImageMode ? "tạo ảnh" : "tạo video"}: <strong>${doneCount}/${campaign.scenes.length}</strong> ${isDecor && isImageMode ? "ảnh" : "cảnh"} xong</div>
    ${
      isIngredientsVideo
        ? `<div class="notice"><strong>Template ref-40 · Ingredients to Video:</strong> Trên Google Flow chọn chế độ <strong>Ingredients to Video</strong> và nạp 2 ảnh bắt buộc (1. Ảnh Look chính diện từng thẻ + 2. Face KOC gốc bên dưới) + tuỳ chọn 3. Phòng trống.</div>`
        : ""
    }
    <div class="btn-row" id="global-assets"></div>
  `;

  const globalAssetsRow = headerCard.querySelector("#global-assets");

  if (isDecor && isImageMode) {
    if (campaign.productImageUrl) {
      const btn = document.createElement("button");
      btn.className = "emerald";
      btn.textContent = "1. Tải ảnh Bình / SP gốc";
      btn.addEventListener("click", () =>
        downloadImage(campaign.productImageUrl, "01-decor-product-ref.jpg")
      );
      globalAssetsRow.appendChild(btn);
    }
    if (campaign.flowerRefImageUrl) {
      const btn = document.createElement("button");
      btn.className = "amber";
      btn.textContent =
        campaign.decorSubNiche === "tet_table_tray"
          ? "2. Tải ảnh Dáng mâm mẫu"
          : "2. Tải ảnh Dáng hoa mẫu";
      btn.addEventListener("click", () =>
        downloadImage(campaign.flowerRefImageUrl, "02-decor-style-ref.jpg")
      );
      globalAssetsRow.appendChild(btn);
    }
  } else if (isImageMode) {
    if (campaign.kocFaceImageUrl) {
      const btn = document.createElement("button");
      btn.className = "secondary";
      btn.textContent = campaign.kocFaceMakeupLabel
        ? `1. Face KOC (${campaign.kocFaceMakeupLabel})`
        : "1. Face KOC";
      btn.addEventListener("click", () =>
        downloadImage(campaign.kocFaceImageUrl, "01-koc-face-lock.jpg")
      );
      globalAssetsRow.appendChild(btn);
    }
    if (
      campaign.kocFaceMakeupLabel &&
      campaign.kocBareFaceImageUrl &&
      campaign.kocBareFaceImageUrl !== campaign.kocFaceImageUrl
    ) {
      const btn = document.createElement("button");
      btn.className = "secondary";
      btn.textContent = "Face mộc (Intro)";
      btn.addEventListener("click", () =>
        downloadImage(campaign.kocBareFaceImageUrl, "01-koc-face-bare.jpg")
      );
      globalAssetsRow.appendChild(btn);
    }
    if (campaign.kocFullBodyImageUrl) {
      const btn = document.createElement("button");
      btn.className = "secondary";
      btn.textContent = "2. Toàn thân KOC";
      btn.addEventListener("click", () =>
        downloadImage(campaign.kocFullBodyImageUrl, "02-koc-fullbody.jpg")
      );
      globalAssetsRow.appendChild(btn);
    }
    if (campaign.backgroundImageUrl) {
      const btn = document.createElement("button");
      btn.className = "secondary";
      btn.textContent = "3. Phòng cố định";
      btn.addEventListener("click", () =>
        downloadImage(campaign.backgroundImageUrl, "03-room-background.jpg")
      );
      globalAssetsRow.appendChild(btn);
    }
    if (campaign.roomAnchorUrl) {
      const btn = document.createElement("button");
      btn.className = "emerald";
      btn.textContent = "3*. Look 1 Anchor";
      btn.addEventListener("click", () =>
        downloadImage(campaign.roomAnchorUrl, "03-look1-room-anchor.jpg")
      );
      globalAssetsRow.appendChild(btn);
    }
    if (!campaign.isLookbook && campaign.masterTryOnImageUrl) {
      const btn = document.createElement("button");
      btn.className = "emerald";
      btn.textContent = "Tải Master Try-on";
      btn.addEventListener("click", () =>
        downloadImage(campaign.masterTryOnImageUrl, `brief-${campaign.briefId}-master.jpg`)
      );
      globalAssetsRow.appendChild(btn);
    }
  } else {
    if (isIngredientsVideo && campaign.kocFaceImageUrl) {
      const btn = document.createElement("button");
      btn.className = "amber";
      btn.textContent = campaign.kocFaceMakeupLabel
        ? `2. Face KOC (${campaign.kocFaceMakeupLabel})`
        : "2. Face KOC gốc";
      btn.addEventListener("click", () =>
        downloadImage(campaign.kocFaceImageUrl, "02-koc-face-lock.jpg")
      );
      globalAssetsRow.appendChild(btn);
    }
    if (campaign.backgroundImageUrl) {
      const btn = document.createElement("button");
      btn.className = "secondary";
      btn.textContent = isIngredientsVideo
        ? "3. Phòng trống (tuỳ chọn)"
        : `Tải Nền (${campaign.backgroundLabel || "Cố định"})`;
      btn.addEventListener("click", () =>
        downloadImage(campaign.backgroundImageUrl, `brief-${campaign.briefId}-bg.jpg`)
      );
      globalAssetsRow.appendChild(btn);
    }
    if (!campaign.isLookbook && campaign.masterTryOnImageUrl) {
      const btn = document.createElement("button");
      btn.className = "secondary";
      btn.textContent = "Tải Master Try-on";
      btn.addEventListener("click", () =>
        downloadImage(campaign.masterTryOnImageUrl, `brief-${campaign.briefId}-master.jpg`)
      );
      globalAssetsRow.appendChild(btn);
    }
  }

  const syncBtn = document.createElement("button");
  syncBtn.className = "secondary";
  syncBtn.textContent = "🔄 Đồng bộ mới nhất";
  syncBtn.addEventListener("click", async () => {
    const synced = await pullFromStudioTabs(true);
    if (synced) render(false);
  });
  globalAssetsRow.appendChild(syncBtn);
  root.appendChild(headerCard);

  // Per-Scene Cards
  for (const sc of campaign.scenes) {
    const isDone = Boolean(doneMap[sc.sceneNumber]);
    const card = document.createElement("div");
    card.className = `card${isDone ? " done" : ""}`;

    const topRow = document.createElement("div");
    topRow.className = "row";

    const left = document.createElement("div");
    left.style.flex = "1";
    left.style.minWidth = "0";

    const label = document.createElement("label");
    label.className = "check";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = isDone;
    checkbox.addEventListener("change", async () => {
      const nextDone = { ...doneMap, [sc.sceneNumber]: checkbox.checked };
      await chrome.storage.local.set({ [doneKey]: nextDone });
      render(false);
    });
    const titleSpan = document.createElement("span");
    titleSpan.textContent = `SC-0${sc.sceneNumber}: ${sc.title}`;
    label.appendChild(checkbox);
    label.appendChild(titleSpan);

    const meta = document.createElement("div");
    meta.className = "sub";
    meta.style.marginTop = "3px";
    if (isDecor) {
      meta.innerHTML = isImageMode
        ? `<span class="badge">Slot ${escapeHtml(sc.sceneNumber)}</span>`
        : `<span class="badge">${escapeHtml(sc.durationSec || 8)}s</span> <span class="badge">Start → End Frame</span>`;
    } else if (isImageMode) {
      const badges = [];
      if (sc.isLook1) badges.push(`<span class="badge">Room Anchor · Tạo trước</span>`);
      if (sc.isIntro) badges.push(`<span class="badge">Intro · Mặt mộc</span>`);
      if (!sc.isIntro && sc.outfitName) {
        badges.push(
          `<span class="badge">${escapeHtml(String(sc.outfitName).slice(0, 36))}</span>`
        );
      }
      meta.innerHTML = badges.join(" ");
    } else {
      meta.innerHTML = `<span class="badge">${escapeHtml(sc.durationSec || 6)}s</span> <span class="badge">${
        isIngredientsVideo
          ? "Ingredients to Video"
          : sc.speakingMode === "veo_lip_sync"
            ? "Nói Lip-Sync"
            : "Frames to Video"
      }</span>`;
    }

    left.appendChild(label);
    left.appendChild(meta);
    topRow.appendChild(left);

    const shouldCropThumb = Boolean(
      isImageMode &&
        !sc.angleImageUrl &&
        !sc.isIntro &&
        sc.outfitImageUrl &&
        sc.outfitIsCollage &&
        sc.outfitCropApproved &&
        isValidCropBoxClient(sc.outfitCropBox)
    );
    const thumbUrl = isImageMode
      ? sc.angleImageUrl || sc.outfitImageUrl
      : sc.angleImageUrl;
    if (thumbUrl) {
      const img = document.createElement("img");
      img.className = "thumb";
      img.alt = `SC-0${sc.sceneNumber}`;
      if (shouldCropThumb) {
        const cacheKey = `${sc.outfitImageUrl}|${sc.outfitCropBox.x},${sc.outfitCropBox.y},${sc.outfitCropBox.w},${sc.outfitCropBox.h}`;
        const cached = croppedThumbCache.get(cacheKey);
        if (cached) {
          img.src = cached;
        } else {
          img.src = thumbUrl;
          void cropImageToDataUrl(sc.outfitImageUrl, sc.outfitCropBox, 180)
            .then((croppedUrl) => {
              croppedThumbCache.set(cacheKey, croppedUrl);
              if (img.isConnected) img.src = croppedUrl;
            })
            .catch(() => {});
        }
      } else {
        img.src = thumbUrl;
      }
      topRow.appendChild(img);
    }

    const actions = document.createElement("div");
    actions.className = "btn-row";

    if (isDecor && isImageMode) {
      if (sc.imagePromptVi) {
        const btnVi = document.createElement("button");
        btnVi.textContent = "Copy Prompt VN (Gemini)";
        btnVi.addEventListener("click", () =>
          copyText(sc.imagePromptVi, `Prompt VN Ảnh ${sc.sceneNumber}`)
        );
        actions.appendChild(btnVi);
      }
      if (sc.imagePrompt) {
        const btnEn = document.createElement("button");
        btnEn.className = "secondary";
        btnEn.textContent = "Copy Prompt EN";
        btnEn.addEventListener("click", () =>
          copyText(sc.imagePrompt, `Prompt EN Ảnh ${sc.sceneNumber}`)
        );
        actions.appendChild(btnEn);
      }
      if (sc.angleImageUrl) {
        const btnDl = document.createElement("button");
        btnDl.className = "emerald";
        btnDl.textContent = `Tải Ảnh ${sc.sceneNumber}`;
        btnDl.addEventListener("click", () =>
          downloadImage(sc.angleImageUrl, `decor-slot-${sc.sceneNumber}.jpg`)
        );
        actions.appendChild(btnDl);
      }
    } else if (isDecor && !isImageMode) {
      if (sc.veoVideoPrompt) {
        const btnPrompt = document.createElement("button");
        btnPrompt.textContent = `Copy Prompt (${sc.veoVideoPrompt.length} ký tự)`;
        btnPrompt.addEventListener("click", () =>
          copyText(sc.veoVideoPrompt, `Decor Prompt SC-0${sc.sceneNumber}`)
        );
        actions.appendChild(btnPrompt);
      }
      if (sc.angleImageUrl) {
        const btnStart = document.createElement("button");
        btnStart.className = "emerald";
        btnStart.textContent = "1. Tải Start Frame";
        btnStart.addEventListener("click", () =>
          downloadImage(
            sc.angleImageUrl,
            campaign.scenes.length <= 1
              ? "start_frame.jpg"
              : `start_frame_SC0${sc.sceneNumber}.jpg`
          )
        );
        actions.appendChild(btnStart);
      }
      if (sc.endImageUrl) {
        const btnEnd = document.createElement("button");
        btnEnd.className = "amber";
        btnEnd.textContent = "2. Tải End Frame";
        btnEnd.addEventListener("click", () =>
          downloadImage(
            sc.endImageUrl,
            campaign.scenes.length <= 1
              ? "end_frame.jpg"
              : `end_frame_SC0${sc.sceneNumber}.jpg`
          )
        );
        actions.appendChild(btnEnd);
      }
    } else if (isImageMode) {
      const cropBlocked = Boolean(
        !sc.isIntro &&
          sc.outfitIsCollage &&
          (!sc.outfitCropApproved || !isValidCropBoxClient(sc.outfitCropBox))
      );
      if (sc.imagePrompt) {
        const btnImgPrompt = document.createElement("button");
        btnImgPrompt.textContent = sc.poseRefImageUrl
          ? "Copy Prompt Ảnh (5 ref + Pose)"
          : "Copy Prompt Ảnh (4 ref)";
        btnImgPrompt.disabled = cropBlocked;
        btnImgPrompt.addEventListener("click", () =>
          copyText(sc.imagePrompt, `Prompt Ảnh SC-0${sc.sceneNumber}`)
        );
        actions.appendChild(btnImgPrompt);
      }

      if (sc.poseRefImageUrl) {
        const btnPoseDl = document.createElement("button");
        btnPoseDl.className = "secondary";
        btnPoseDl.textContent = sc.isIntro
          ? "4. Tải Pose Ref"
          : "5. Tải Pose Ref";
        btnPoseDl.addEventListener("click", () =>
          downloadImage(
            sc.poseRefImageUrl,
            `05-SC0${sc.sceneNumber}-pose-ref.jpg`
          )
        );
        actions.appendChild(btnPoseDl);
      }

      if (!sc.isIntro && sc.outfitImageUrl) {
        const btnSetDl = document.createElement("button");
        btnSetDl.className = cropBlocked ? "secondary" : "amber";
        btnSetDl.disabled = cropBlocked;
        btnSetDl.textContent = cropBlocked
          ? "⚠ Chưa duyệt crop"
          : "4. Tải Ảnh Set";
        btnSetDl.addEventListener("click", () => {
          if (sc.outfitIsCollage) {
            void downloadCroppedOutfit(
              sc.outfitImageUrl,
              sc.outfitCropBox,
              `04-SC0${sc.sceneNumber}-outfit-crop.jpg`
            );
          } else {
            downloadImage(
              sc.outfitImageUrl,
              `04-SC0${sc.sceneNumber}-outfit.jpg`
            );
          }
        });
        actions.appendChild(btnSetDl);
      }
    } else {
      if (sc.veoVideoPrompt) {
        const btnVeoPrompt = document.createElement("button");
        btnVeoPrompt.textContent = "Copy Veo 3 Prompt";
        btnVeoPrompt.addEventListener("click", () =>
          copyText(sc.veoVideoPrompt, `Veo 3 Prompt SC-0${sc.sceneNumber}`)
        );
        actions.appendChild(btnVeoPrompt);
      }

      if (sc.angleImageUrl) {
        const btnDl = document.createElement("button");
        btnDl.className = "emerald";
        btnDl.textContent = isIngredientsVideo
          ? "1. Tải ảnh Look"
          : "Tải ảnh Keyframe";
        btnDl.addEventListener("click", () =>
          downloadImage(sc.angleImageUrl, `SC-0${sc.sceneNumber}-frame.jpg`)
        );
        actions.appendChild(btnDl);
      }
    }

    card.appendChild(topRow);
    card.appendChild(actions);
    root.appendChild(card);
  }
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes[STORAGE_KEY]) {
    render(false);
  }
});

render(true);
