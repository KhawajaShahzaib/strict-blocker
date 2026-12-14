const $ = (id) => document.getElementById(id);
let state = null;
let tab = null;
let host = "";

const send = (msg) => chrome.runtime.sendMessage(msg);

function siteAllowed() {
  return !!host && state.allowlist.some((h) => host === h || host.endsWith("." + h));
}

function render() {
  document.body.classList.toggle("disabled", !state.enabled);
  for (const k of ["enabled", "adult", "safesearch", "stealth"]) $(k).checked = !!state[k];

  $("host").textContent = host || "This page can't be filtered";
  const st = $("status");
  const btn = $("siteToggle");
  if (!host) {
    st.textContent = ""; btn.disabled = true;
  } else if (!state.enabled) {
    st.textContent = "Protection is off everywhere"; st.className = "status off"; btn.disabled = true;
  } else if (siteAllowed()) {
    st.textContent = "Paused on this site"; st.className = "status off";
    btn.textContent = "Resume blocking here"; btn.disabled = false;
  } else {
    st.textContent = "Blocking ads, trackers & popups"; st.className = "status on";
    btn.textContent = "Pause on this site"; btn.disabled = false;
  }

  $("count").textContent = state.allowlist.length;
  const ul = $("list");
  ul.textContent = "";
  for (const h of state.allowlist) {
    const li = document.createElement("li");
    const span = document.createElement("span");
    span.textContent = h;
    const rm = document.createElement("button");
    rm.textContent = "Remove";
    rm.onclick = async () => { state = await send({ type: "setAllowed", host: h, allowed: false }); render(); };
    li.append(span, rm);
    ul.append(li);
  }
}

async function reloadTab() {
  if (tab && tab.id != null && /^https?:/.test(tab.url || "")) chrome.tabs.reload(tab.id);
}

async function init() {
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  try {
    const u = new URL(tab.url);
    if (u.protocol === "http:" || u.protocol === "https:") host = u.hostname.replace(/^www\./, "");
  } catch (_) {}
  state = await send({ type: "getState" });
  render();

  for (const k of ["enabled", "adult", "safesearch", "stealth"]) {
    $(k).addEventListener("change", async (e) => {
      state = await send({ type: "setOption", key: k, value: e.target.checked });
      render();
      reloadTab();
    });
  }

  $("siteToggle").addEventListener("click", async () => {
    // If paused via a parent domain, remove that entry; else add this host.
    const match = state.allowlist.find((h) => host === h || host.endsWith("." + h));
    state = await send({ type: "setAllowed", host: match || host, allowed: !match });
    render();
    reloadTab();
  });

  $("addForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    let v = $("addHost").value.trim();
    try { if (v.includes("/")) v = new URL(v.includes("://") ? v : "https://" + v).hostname; } catch (_) {}
    if (!v) return;
    state = await send({ type: "setAllowed", host: v, allowed: true });
    $("addHost").value = "";
    render();
  });
}

init();
