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
          showToast(`Đã đồng bộ Brief #${newest.briefId} (${newest.scenes.length} cảnh)!`);
        }
        return newest;
      }
    }
    if (showFeedback) {
      showToast("Chưa thấy dữ liệu mới — hãy bấm 'Gửi sang Extension' ở Bước 4 trong Studio.");
    }
    return null;
  } catch {
    if (showFeedback) showToast("Không thể đọc tab Studio — hãy refresh tab Studio rồi thử lại.");
    return null;
  }
}

function showToast(message) {
  toastEl.textContent = message;
  toastEl.style.display = "block";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.style.display = "none";
  }, 2000);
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
  chrome.downloads.download({ url, filename }, () => {
    showToast(`Đang tải ${filename}...`);
  });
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
        <div>Mở trang <strong>Studio → Bước 4 (Video Veo 3)</strong> rồi bấm nút <strong>"Gửi sang Extension Side Panel"</strong> để đồng bộ SC-01..06 tại đây.</div>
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

  const doneKey = `${DONE_KEY_PREFIX}${campaign.briefId}`;
  const doneStore = await chrome.storage.local.get(doneKey);
  const doneMap = doneStore[doneKey] || {};

  const doneCount = campaign.scenes.filter((s) => doneMap[s.sceneNumber]).length;

  root.innerHTML = "";

  // Campaign Header Card
  const headerCard = document.createElement("div");
  headerCard.className = "card";
  headerCard.innerHTML = `
    <div style="font-weight:700;color:#fff;font-size:13px">${campaign.productName || "Chiến dịch Xu Studio"}</div>
    <div class="sub" style="margin-top:2px">Brief #${campaign.briefId} · Tiến độ: <strong>${doneCount}/${campaign.scenes.length}</strong> cảnh xong</div>
    <div class="btn-row" id="global-assets"></div>
  `;
  const globalAssetsRow = headerCard.querySelector("#global-assets");
  if (campaign.masterTryOnImageUrl) {
    const btn = document.createElement("button");
    btn.className = "secondary";
    btn.textContent = "Tải Master Try-on";
    btn.addEventListener("click", () =>
      downloadImage(campaign.masterTryOnImageUrl, `brief-${campaign.briefId}-master.jpg`)
    );
    globalAssetsRow.appendChild(btn);
  }
  if (campaign.backgroundImageUrl) {
    const btn = document.createElement("button");
    btn.className = "secondary";
    btn.textContent = `Tải Nền (${campaign.backgroundLabel || "Cố định"})`;
    btn.addEventListener("click", () =>
      downloadImage(campaign.backgroundImageUrl, `brief-${campaign.briefId}-bg.jpg`)
    );
    globalAssetsRow.appendChild(btn);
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
    meta.innerHTML = `<span class="badge">${sc.durationSec || 8}s</span> <span class="badge">${sc.speakingMode === "veo_lip_sync" ? "Nói Lip-Sync" : "B-roll"}</span>`;

    left.appendChild(label);
    left.appendChild(meta);
    topRow.appendChild(left);

    if (sc.angleImageUrl) {
      const img = document.createElement("img");
      img.src = sc.angleImageUrl;
      img.className = "thumb";
      img.alt = `SC-0${sc.sceneNumber}`;
      topRow.appendChild(img);
    }

    const actions = document.createElement("div");
    actions.className = "btn-row";

    if (sc.imagePrompt) {
      const btnImgPrompt = document.createElement("button");
      btnImgPrompt.className = "secondary";
      btnImgPrompt.textContent = "Copy Image Prompt";
      btnImgPrompt.addEventListener("click", () =>
        copyText(sc.imagePrompt, `Image Prompt SC-0${sc.sceneNumber}`)
      );
      actions.appendChild(btnImgPrompt);
    }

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
      btnDl.textContent = "Tải ảnh Keyframe";
      btnDl.addEventListener("click", () =>
        downloadImage(sc.angleImageUrl, `SC-0${sc.sceneNumber}-frame.jpg`)
      );
      actions.appendChild(btnDl);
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

