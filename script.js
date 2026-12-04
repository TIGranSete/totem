// ---------- Config ----------
const PAIRS = [
  { code: "USD-BRL", key: "USDBRL", label: "USD/BRL", flag: "US$" },
  { code: "EUR-BRL", key: "EURBRL", label: "EUR/BRL", flag: "€" },
];

const COMMODITIES = [
  { slug: "soja", label: "SOJA" },
  { slug: "milho", label: "MILHO" },
  { slug: "algodao", label: "ALGODÃO" },
];
const COMMODITIES_REFRESH_MS = 30 * 60 * 1000;

const REFRESH_MS = 45000;
const MAX_INTRADAY_POINTS = 80;
const API_LAST = "https://economia.awesomeapi.com.br/last/" + PAIRS.map(p => p.code).join(",");

// per-pair state
const state = {};
PAIRS.forEach(p => {
  state[p.key] = { intraday: [], daily: null, mode: "historico" };
});

// ---------- Clock ----------
const WEEKDAYS = ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SÁB"];
const MONTHS = ["JAN","FEV","MAR","ABR","MAI","JUN","JUL","AGO","SET","OUT","NOV","DEZ"];

function tickClock() {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const ss = String(now.getSeconds()).padStart(2, "0");
  document.getElementById("clock-time").textContent = `${hh}:${mm}:${ss}`;
  document.getElementById("clock-date").textContent =
    `${WEEKDAYS[now.getDay()]}., ${String(now.getDate()).padStart(2,"0")} DE ${MONTHS[now.getMonth()]} DE ${now.getFullYear()}`;
}
tickClock();
setInterval(tickClock, 1000);

// ---------- Card DOM ----------
function buildCardSkeleton(pair) {
  const el = document.createElement("div");
  el.className = "card";
  el.id = `card-${pair.key}`;
  el.innerHTML = `
    <div class="card-stats">
      <div class="stat"><div class="label">COMPRA</div><div class="value stat-bid">--</div></div>
      <div class="stat"><div class="label">VENDA</div><div class="value stat-ask">--</div></div>
      <div class="stat"><div class="label">MÁXIMO</div><div class="value stat-high">--</div></div>
      <div class="stat"><div class="label">MÍNIMO</div><div class="value stat-low">--</div></div>
      <div class="stat variacao"><div class="label">VARIAÇÃO</div><div class="value stat-var">--</div></div>
    </div>
    <div class="card-main">
      <div>
        <div class="pair-name">${pair.label}</div>
        <div class="pair-value stat-price">R$ --</div>
      </div>
    </div>
    <svg class="chart" viewBox="0 0 400 130" preserveAspectRatio="none">
      <defs>
        <linearGradient id="grad-${pair.key}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#4CAF50" stop-opacity="0.6"/>
          <stop offset="100%" stop-color="#4CAF50" stop-opacity="0"/>
        </linearGradient>
      </defs>
      <path class="area" fill="url(#grad-${pair.key})" d=""></path>
      <path class="line" fill="none" stroke="#4CAF50" stroke-width="2" d=""></path>
    </svg>
    <div class="card-foot">
      <div class="mode-toggle">
        <button class="mode-btn" data-mode="intraday">INTRADAY</button>
        <button class="mode-btn active" data-mode="historico">HISTÓRICO</button>
      </div>
      <div class="live-ref"><span class="dot"></span><span class="live-ref-text">LIVE REF: --:--</span></div>
    </div>
  `;
  el.querySelectorAll(".mode-btn").forEach(btn => {
    btn.addEventListener("click", () => setCardMode(pair, btn.dataset.mode));
  });
  return el;
}

function setCardMode(pair, mode) {
  state[pair.key].mode = mode;
  const card = document.getElementById(`card-${pair.key}`);
  card.querySelectorAll(".mode-btn").forEach(b => b.classList.toggle("active", b.dataset.mode === mode));
  if (mode === "historico" && !state[pair.key].daily) {
    fetchDaily(pair);
  } else {
    renderChart(pair);
  }
}

const cardsContainer = document.getElementById("cards");
PAIRS.forEach(p => cardsContainer.appendChild(buildCardSkeleton(p)));

// ---------- Commodity cards ----------
function buildCommodityCardSkeleton(c) {
  const el = document.createElement("div");
  el.className = "commodity-card";
  el.id = `card-${c.slug}`;
  el.innerHTML = `
    <div class="pair-name">${c.label} · --</div>
    <div class="pair-value commodity-value">--</div>
    <div class="commodity-foot">
      <span class="ticker-badge commodity-var">--</span>
      <span class="commodity-date">--</span>
    </div>
  `;
  return el;
}

const commodityCardsContainer = document.getElementById("commodity-cards");
COMMODITIES.forEach(c => commodityCardsContainer.appendChild(buildCommodityCardSkeleton(c)));

// ---------- Ticker ----------
function renderTicker(data) {
  const ticker = document.getElementById("ticker-currencies");
  ticker.innerHTML = "";
  PAIRS.forEach(p => {
    const d = data[p.key];
    if (!d) return;
    const up = parseFloat(d.pctChange) >= 0;
    const item = document.createElement("div");
    item.className = "ticker-item";
    item.innerHTML = `
      <span class="name">${p.label}</span>
      <span class="price">R$ ${formatPrice(d.bid, p.key)}</span>
      <span class="ticker-badge ${up ? "up" : "down"}">${up ? "▲" : "▼"} ${Math.abs(parseFloat(d.pctChange)).toFixed(2)}%</span>
    `;
    ticker.appendChild(item);
  });
}

function renderCommodityTicker(data) {
  const ticker = document.getElementById("ticker-commodities");
  ticker.innerHTML = "";
  COMMODITIES.forEach(c => {
    const d = data[c.slug];
    if (!d) return;
    const up = !d.variation.trim().startsWith("-");
    const item = document.createElement("div");
    item.className = "ticker-item";
    item.innerHTML = `
      <span class="name">${d.label}</span>
      <span class="price">${d.value}</span>
      <span class="ticker-badge ${up ? "up" : "down"}">${up ? "▲" : "▼"} ${d.variation.replace("-", "")}</span>
    `;
    ticker.appendChild(item);
  });
}

// ---------- Formatting ----------
function formatPrice(value, key) {
  const n = parseFloat(value);
  if (isNaN(n)) return "--";
  const digits = n < 1 ? 5 : 2;
  return n.toLocaleString("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

// ---------- Chart rendering ----------
function buildPath(points) {
  if (points.length < 2) return { line: "", area: "" };
  const w = 400, h = 130, pad = 6;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const range = (max - min) || 1;
  const stepX = (w - pad * 2) / (points.length - 1);
  const coords = points.map((v, i) => {
    const x = pad + i * stepX;
    const y = pad + (h - pad * 2) * (1 - (v - min) / range);
    return [x, y];
  });
  const line = coords.map((c, i) => (i === 0 ? "M" : "L") + c[0].toFixed(1) + "," + c[1].toFixed(1)).join(" ");
  const area = line + ` L${coords[coords.length - 1][0].toFixed(1)},${h - pad} L${coords[0][0].toFixed(1)},${h - pad} Z`;
  return { line, area };
}

function renderChart(pair) {
  const card = document.getElementById(`card-${pair.key}`);
  const s = state[pair.key];
  const points = s.mode === "intraday"
    ? s.intraday.map(pt => pt.bid)
    : (s.daily || []).map(pt => parseFloat(pt.bid)).reverse();
  const { line, area } = buildPath(points);
  card.querySelector("path.line").setAttribute("d", line);
  card.querySelector("path.area").setAttribute("d", area);
}

// ---------- Data fetching ----------
async function fetchLast() {
  try {
    const res = await fetch(API_LAST);
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();
    applyLast(data);
  } catch (err) {
    console.error("Erro ao buscar cotações:", err);
  }
}

function applyLast(data) {
  const now = new Date();
  const refTime = `${String(now.getHours()).padStart(2,"0")}:${String(now.getMinutes()).padStart(2,"0")}`;
  document.getElementById("last-update-ref").textContent = `REF: ${refTime}:${String(now.getSeconds()).padStart(2,"0")}`;

  PAIRS.forEach(p => {
    const d = data[p.key];
    if (!d) return;
    const s = state[p.key];
    const bid = parseFloat(d.bid);

    s.intraday.push({ t: now, bid });
    if (s.intraday.length > MAX_INTRADAY_POINTS) s.intraday.shift();

    const card = document.getElementById(`card-${p.key}`);
    const up = parseFloat(d.pctChange) >= 0;
    card.querySelector(".stat-bid").textContent = formatPrice(d.bid, p.key);
    card.querySelector(".stat-ask").textContent = formatPrice(d.ask, p.key);
    card.querySelector(".stat-high").textContent = formatPrice(d.high, p.key);
    card.querySelector(".stat-low").textContent = formatPrice(d.low, p.key);
    const varEl = card.querySelector(".stat-var");
    varEl.textContent = `${up ? "↑" : "↓"} ${Math.abs(parseFloat(d.pctChange)).toFixed(2)}%`;
    varEl.classList.toggle("up", up);
    varEl.classList.toggle("down", !up);
    card.querySelector(".stat-price").textContent = `R$ ${formatPrice(d.bid, p.key)}`;
    card.querySelector(".live-ref-text").textContent = `LIVE REF: ${refTime}`;

    if (s.mode === "intraday") renderChart(p);
  });

  renderTicker(data);
}

async function fetchDaily(pair) {
  try {
    const res = await fetch(`https://economia.awesomeapi.com.br/json/daily/${pair.code}/30`);
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();
    state[pair.key].daily = data;
    if (state[pair.key].mode === "historico") renderChart(pair);
  } catch (err) {
    console.error(`Erro ao buscar histórico de ${pair.code}:`, err);
  }
}

async function fetchCommodities() {
  try {
    const res = await fetch("/api/commodities");
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();
    applyCommodities(data);
  } catch (err) {
    console.error("Erro ao buscar commodities agrícolas:", err);
  }
}

function applyCommodities(data) {
  const now = new Date();
  const refTime = `${String(now.getHours()).padStart(2,"0")}:${String(now.getMinutes()).padStart(2,"0")}`;
  document.getElementById("commodities-update-ref").textContent = `REF: ${refTime}`;

  COMMODITIES.forEach(c => {
    const d = data[c.slug];
    const card = document.getElementById(`card-${c.slug}`);
    if (!d) {
      card.querySelector(".pair-name").textContent = `${c.label} · INDISPONÍVEL`;
      return;
    }
    const up = !d.variation.trim().startsWith("-");
    card.querySelector(".pair-name").textContent = `${c.label} · ${d.unit}`;
    card.querySelector(".commodity-value").textContent = `${d.prefix || ""}${d.value}`;
    const varEl = card.querySelector(".commodity-var");
    varEl.textContent = `${up ? "▲" : "▼"} ${d.variation.replace("-", "")}`;
    varEl.classList.toggle("up", up);
    varEl.classList.toggle("down", !up);
    card.querySelector(".commodity-date").textContent = `${d.source} · ${d.date}`;
  });

  renderCommodityTicker(data);
}

document.getElementById("year").textContent = new Date().getFullYear();

// Temas sazonais (detalhes decorativos). Meses em JS: 0 = janeiro ... 11 = dezembro.
// Outubro Rosa (mês 9) fica desligado; Natal (mês 11) liga sozinho em dezembro.
const THEME_ROSA_ENABLED = false;
const THEME_NATAL_ENABLED = true;
const MASCOTE_NORMAL = "mascote.png";
const MASCOTE_NATAL = "mascote-natal.png";
const LOGO_NORMAL = "logo.png";
const LOGO_NATAL = "logo-natal.png";
const SNOW_FLAKES = 26;

function buildSnow() {
  if (document.getElementById("snow")) return;
  const snow = document.createElement("div");
  snow.id = "snow";
  snow.setAttribute("aria-hidden", "true");
  for (let i = 0; i < SNOW_FLAKES; i++) {
    const f = document.createElement("span");
    const size = 3 + Math.random() * 5;
    f.style.left = (Math.random() * 100) + "vw";
    f.style.width = f.style.height = size + "px";
    f.style.opacity = (0.35 + Math.random() * 0.5).toFixed(2);
    f.style.animationDuration = (12 + Math.random() * 14).toFixed(1) + "s";
    f.style.animationDelay = (-Math.random() * 26).toFixed(1) + "s";
    f.style.setProperty("--sway", (Math.random() * 60 - 30).toFixed(0) + "px");
    snow.appendChild(f);
  }
  document.body.appendChild(snow);
}

function applySeasonalTheme() {
  const month = new Date().getMonth();
  const natal = THEME_NATAL_ENABLED && month === 11;
  document.body.classList.toggle("theme-rosa", THEME_ROSA_ENABLED && month === 9);
  document.body.classList.toggle("theme-natal", natal);
  const mascote = document.querySelector(".mascote");
  const wanted = natal ? MASCOTE_NATAL : MASCOTE_NORMAL;
  if (mascote && !mascote.src.endsWith(wanted)) mascote.src = wanted;
  const logo = document.querySelector(".brand-logo");
  const wantedLogo = natal ? LOGO_NATAL : LOGO_NORMAL;
  if (logo && !logo.src.endsWith(wantedLogo)) logo.src = wantedLogo;
  if (natal) buildSnow();
  else document.getElementById("snow")?.remove();
}
applySeasonalTheme();
setInterval(applySeasonalTheme, 60 * 60 * 1000);

function updateDebugRes() {
  const el = document.getElementById("debug-res");
  if (el) el.textContent = `${window.innerWidth}×${window.innerHeight}`;
}
updateDebugRes();
window.addEventListener("resize", updateDebugRes);

// ---------- Idle video (attract mode) ----------
const IDLE_MS = 1 * 60 * 1000;
// Meses em JS: 0 = janeiro ... 9 = outubro ... 11 = dezembro.
// disabled: true tira o vídeo do rodízio sem apagar o link.
// exceptMonths: não toca nesses meses. onlyMonths: só toca nesses meses.
const IDLE_VIDEOS = [
  { url: "https://github.com/TIGranSete/totem/releases/download/video-4/cultiva7-2026.mp4" },
  { url: "https://github.com/TIGranSete/totem/releases/download/1.0.0/video.mp4", exceptMonths: [9], disabled: true },
  { url: "https://github.com/TIGranSete/totem/releases/download/video-2/convencao-gran7-2026.mp4", disabled: true },
  { url: "https://github.com/TIGranSete/totem/releases/download/video-3/outubro-rosa-2026.mp4", onlyMonths: [9], disabled: true },
];
let idleVideoIndex = 0;

function activeIdleVideos() {
  const month = new Date().getMonth();
  const enabled = IDLE_VIDEOS.filter(v => !v.disabled);
  const active = enabled.filter(v =>
    (!v.onlyMonths || v.onlyMonths.includes(month)) &&
    (!v.exceptMonths || !v.exceptMonths.includes(month))
  );
  return active.length ? active : (enabled.length ? enabled : IDLE_VIDEOS);
}

const idleOverlay = document.getElementById("idle-video");
const idleVideoEl = document.getElementById("idle-video-el");
let idleTimer = null;

function positionIdleOverlay() {
  const tickerBottom = document.querySelector(".ticker-wrap").getBoundingClientRect().bottom;
  idleOverlay.style.top = Math.max(tickerBottom, 0) + "px";
}

async function enterIdleVideo() {
  const playlist = activeIdleVideos();
  idleVideoIndex = idleVideoIndex % playlist.length;
  idleVideoEl.src = playlist[idleVideoIndex].url;
  idleVideoIndex = (idleVideoIndex + 1) % playlist.length;
  idleVideoEl.currentTime = 0;
  idleVideoEl.muted = false;
  try {
    await idleVideoEl.play();
  } catch (err) {
    idleVideoEl.muted = true;
    try {
      await idleVideoEl.play();
    } catch (e) {
      console.error("Não foi possível iniciar o vídeo:", e);
      resetIdleTimer();
      return;
    }
  }
  positionIdleOverlay();
  idleOverlay.classList.add("show");
  document.body.classList.add("video-playing");
}

function exitIdleVideo() {
  document.body.classList.remove("video-playing");
  if (!idleOverlay.classList.contains("show")) return;
  idleOverlay.classList.remove("show");
  idleVideoEl.pause();
}

function resetIdleTimer() {
  exitIdleVideo();
  clearTimeout(idleTimer);
  idleTimer = setTimeout(enterIdleVideo, IDLE_MS);
}

idleVideoEl.addEventListener("ended", resetIdleTimer);
idleVideoEl.addEventListener("error", () => {
  console.warn('Vídeo não encontrado. Coloque o arquivo "video.mp4" na pasta do projeto.');
  resetIdleTimer();
});
window.addEventListener("resize", () => {
  if (idleOverlay.classList.contains("show")) positionIdleOverlay();
});

["click", "touchstart", "mousemove", "keydown"].forEach(evt => {
  document.addEventListener(evt, resetIdleTimer, { passive: true });
});
resetIdleTimer();

// ---------- Keep screen awake (TVs / kiosk browsers) ----------
// Smart TV browsers (LG WebOS etc.) trigger their screensaver/sleep when they
// don't detect "activity" on the page. Two complementary strategies:
// 1) Screen Wake Lock API, where supported.
// 2) A tiny canvas-driven MediaStream kept playing in a hidden <video> at all
//    times — this reads as genuine, continuous video playback to the
//    browser/OS power-management heuristics, without needing any video file.
function keepScreenAwake() {
  if ("wakeLock" in navigator) {
    const requestWakeLock = async () => {
      try {
        await navigator.wakeLock.request("screen");
      } catch (err) {
        console.warn("Wake Lock indisponível:", err.message);
      }
    };
    requestWakeLock();
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") requestWakeLock();
    });
  }

  try {
    const canvas = document.createElement("canvas");
    canvas.width = 2;
    canvas.height = 2;
    const ctx = canvas.getContext("2d");
    ctx.fillRect(0, 0, 2, 2);

    const stream = canvas.captureStream(1);
    const keepAliveVideo = document.createElement("video");
    keepAliveVideo.srcObject = stream;
    keepAliveVideo.muted = true;
    keepAliveVideo.playsInline = true;
    keepAliveVideo.setAttribute("aria-hidden", "true");
    keepAliveVideo.style.cssText = "position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;";
    document.body.appendChild(keepAliveVideo);
    keepAliveVideo.play().catch(err => console.warn("Keep-alive video não iniciou:", err.message));
  } catch (err) {
    console.warn("Keep-alive via canvas indisponível:", err.message);
  }
}
keepScreenAwake();

// ---------- Boot ----------
fetchLast();
setInterval(fetchLast, REFRESH_MS);
PAIRS.forEach(p => fetchDaily(p));

fetchCommodities();
setInterval(fetchCommodities, COMMODITIES_REFRESH_MS);
