const STORAGE_KEY = "xuSidekickCampaign";
const DONE_KEY_PREFIX = "xuSidekickDone:";

const root = document.getElementById("root");
const toastEl = document.getElementById("toast");
let toastTimer = null;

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

async function render() {
  const data = await chrome.storage.local.get(STORAGE_KEY);
  const campaign = data[STORAGE_KEY];

  if (!campaign || !Array.isArray(campaign.scenes)) {
    root.innerHTML = `
      <div class="empty">
        <div style="font-weight:700;color:#fff;margin-bottom:6px">Chưa có chiến dịch nào được gửi</div>
        <div>Mở trang <strong>Studio → Bước 4 (Video Veo 3)</strong> rồi bấm nút <strong>"Gửi sang Extension Side Panel"</strong> để đồng bộ SC-01..06 tại đây.</div>
      </div>
    `;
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
      render();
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
    render();
  }
});

render();

