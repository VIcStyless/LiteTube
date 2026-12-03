const STORAGE = {
  later: "litetube-watch-later",
  favorites: "litetube-favorites",
  history: "litetube-history",
  queue: "litetube-queue",
  theme: "litetube-theme",
  region: "litetube-region"
};

// Public community instances: no API key, but availability and CORS vary.
const INSTANCES = ["https://inv.nadeko.net", "https://yewtu.be", "https://invidious.nerdvpn.de"];
const $ = (selector) => document.querySelector(selector);
const results = $("#results");
const message = $("#message");
const searchInput = $("#search-input");
let currentVideo = null;
let activeView = "home";
let videos = [];
let queryState = "";
let nextPage = 1;
let busy = false;
let requestToken = 0;
let toastTimer;

function readList(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(value) ? value.filter((item) => item && typeof item.id === "string") : [];
  } catch { return []; }
}
function writeList(key, list) { localStorage.setItem(key, JSON.stringify(list)); updateCounts(); }
function setMessage(text, kind = "") { message.textContent = text; message.className = `message ${kind}`.trim(); message.hidden = !text; }
function toast(text) {
  const node = $("#toast"); node.textContent = text; node.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => node.classList.remove("show"), 2300);
}
function safeText(value) { return String(value || "").replace(/[<>]/g, ""); }
function videoIdFromText(text) {
  const value = text.trim();
  if (/^[\w-]{11}$/.test(value)) return value;
  try {
    const url = new URL(value); let id = "";
    if (url.hostname === "youtu.be" || url.hostname.endsWith(".youtu.be")) id = url.pathname.split("/").filter(Boolean)[0] || "";
    else if (url.hostname === "youtube.com" || url.hostname.endsWith(".youtube.com") || url.hostname === "youtube-nocookie.com" || url.hostname.endsWith(".youtube-nocookie.com")) {
      id = url.searchParams.get("v") || url.pathname.match(/\/(?:embed|shorts|live)\/([\w-]{11})/)?.[1] || "";
    }
    return /^[\w-]{11}$/.test(id) ? id : "";
  } catch { return ""; }
}
function normalizeVideo(item) {
  const id = item.videoId || item.video_id || item.id;
  if (!id || !/^[\w-]{11}$/.test(id)) return null;
  const thumbnails = item.videoThumbnails || item.thumbnails || [];
  const thumb = thumbnails.find((image) => image.quality === "medium")?.url || thumbnails.at?.(-1)?.url;
  return {
    id,
    title: item.title || "Vídeo de YouTube",
    channel: item.author || item.channelTitle || item.authorId || "YouTube",
    publishedAt: item.published || item.publishedAt || "",
    publishedText: item.publishedText || "",
    views: Number(item.viewCount || item.views || 0),
    duration: Number(item.lengthSeconds || item.duration || 0),
    thumbnail: thumb || `https://i.ytimg.com/vi/${encodeURIComponent(id)}/mqdefault.jpg`
  };
}
function formatDate(value) {
  if (!value) return "";
  const date = typeof value === "number" ? new Date(value * 1000) : new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}
function formatViews(value) {
  if (!value) return "";
  return new Intl.NumberFormat(undefined, { notation: value > 999999 ? "compact" : "standard", maximumFractionDigits: 1 }).format(value) + " visualizaciones";
}
function formatDuration(seconds) {
  if (!seconds) return "";
  const h = Math.floor(seconds / 3600); const m = Math.floor((seconds % 3600) / 60); const s = seconds % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}
function escapeAttr(value) { return String(value || "").replace(/[&"<>']/g, (char) => ({ "&": "&amp;", '"': "&quot;", "<": "&lt;", ">": "&gt;", "'": "&#39;" })[char]); }

function makeCard(video, index = 0) {
  const card = document.createElement("article"); card.className = "video-card"; card.style.setProperty("--card-index", Math.min(index, 12));
  const thumbButton = document.createElement("button"); thumbButton.type = "button"; thumbButton.className = "thumbnail"; thumbButton.setAttribute("aria-label", `Reproducir ${video.title}`);
  const image = document.createElement("img"); image.loading = "lazy"; image.decoding = "async"; image.src = video.thumbnail || `https://i.ytimg.com/vi/${encodeURIComponent(video.id)}/mqdefault.jpg`; image.alt = "";
  image.onerror = () => { image.onerror = null; image.src = `https://i.ytimg.com/vi/${encodeURIComponent(video.id)}/hqdefault.jpg`; };
  thumbButton.append(image);
  const overlay = document.createElement("span"); overlay.className = "thumbnail-play"; overlay.textContent = "▶"; overlay.setAttribute("aria-hidden", "true"); thumbButton.append(overlay);
  if (video.duration) { const duration = document.createElement("span"); duration.className = "duration"; duration.textContent = formatDuration(video.duration); thumbButton.append(duration); }
  thumbButton.addEventListener("click", () => playVideo(video));
  const details = document.createElement("div"); details.className = "card-details";
  const avatar = document.createElement("div"); avatar.className = "channel-avatar"; avatar.setAttribute("aria-hidden", "true"); avatar.textContent = (video.channel || "Y").slice(0, 1).toUpperCase();
  const copy = document.createElement("div"); copy.className = "card-copy";
  const title = document.createElement("p"); title.className = "card-title"; title.textContent = video.title || "Vídeo sin título"; title.title = title.textContent;
  const channel = document.createElement("div"); channel.className = "card-channel"; channel.textContent = video.channel || "YouTube";
  const meta = document.createElement("div"); meta.className = "card-date"; meta.textContent = [formatViews(video.views), video.publishedText || formatDate(video.publishedAt)].filter(Boolean).join(" · ");
  copy.append(title, channel, meta); details.append(avatar, copy);
  const actions = document.createElement("div"); actions.className = "card-actions";
  const save = document.createElement("button"); save.type = "button"; save.className = "small-action"; save.textContent = readList(STORAGE.later).some((item) => item.id === video.id) ? "✓ Guardado" : "+ Ver más tarde";
  save.addEventListener("click", () => toggleList(STORAGE.later, video, "Guardado para más tarde", "Eliminado de Ver más tarde"));
  const favorite = document.createElement("button"); favorite.type = "button"; favorite.className = "small-action favorite-action"; favorite.textContent = readList(STORAGE.favorites).some((item) => item.id === video.id) ? "♥" : "♡"; favorite.title = "Alternar favorito"; favorite.setAttribute("aria-label", "Alternar favorito");
  favorite.addEventListener("click", () => toggleList(STORAGE.favorites, video, "Añadido a favoritos", "Quitado de favoritos"));
  const queue = document.createElement("button"); queue.type = "button"; queue.className = "small-action"; queue.textContent = "＋ Cola"; queue.title = "Añadir a la cola"; queue.addEventListener("click", () => addToQueue(video));
  actions.append(save, favorite, queue); card.append(thumbButton, details, actions); return card;
}
function sortVideos(items) {
  const mode = $("#sort-select").value; const copy = [...items];
  if (mode === "recent") copy.sort((a, b) => Number(b.publishedAt) - Number(a.publishedAt));
  if (mode === "oldest") copy.sort((a, b) => Number(a.publishedAt) - Number(b.publishedAt));
  if (mode === "title") copy.sort((a, b) => a.title.localeCompare(b.title));
  return copy;
}
function renderVideos(items, { heading = "Resultados", empty = "No hay vídeos para mostrar.", append = false } = {}) {
  if (!append) results.replaceChildren();
  videos = items; $("#results-heading").textContent = heading;
  $("#result-count").textContent = items.length ? `${items.length} ${items.length === 1 ? "vídeo" : "vídeos"}` : "";
  if (!items.length && !append) { setMessage(empty); return; }
  setMessage("");
  const visible = sortVideos(items);
  const fragment = document.createDocumentFragment();
  visible.slice(append ? Math.max(0, visible.length - 18) : 0).forEach((video, index) => fragment.append(makeCard(video, index)));
  results.append(fragment);
}
function playVideo(video) {
  currentVideo = video;
  const iframe = document.createElement("iframe");
  iframe.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(video.id)}?autoplay=1&rel=0&modestbranding=1`;
  iframe.title = `Reproductor de YouTube: ${video.title || "Vídeo"}`;
  iframe.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"; iframe.allowFullscreen = true; iframe.referrerPolicy = "strict-origin-when-cross-origin";
  $("#player-wrap").replaceChildren(iframe); $("#video-title").textContent = video.title || "Vídeo de YouTube"; $("#video-meta").textContent = [video.channel || "Reproduciendo en YouTube", formatViews(video.views)].filter(Boolean).join(" · ");
  ["#save-current", "#favorite-current", "#queue-current", "#share-current"].forEach((selector) => { $(selector).disabled = false; });
  updatePlayerButtons();
  const history = readList(STORAGE.history).filter((item) => item.id !== video.id); history.unshift(video); writeList(STORAGE.history, history.slice(0, 100));
  if (activeView === "history") renderVideos(readList(STORAGE.history), { heading: "Historial", empty: "Los vídeos que reproduzcas aparecerán aquí." });
  document.title = `${video.title || "YouTube"} — LiteTube`; window.scrollTo({ top: 0, behavior: "smooth" });
}
function updatePlayerButtons() {
  if (!currentVideo) return;
  const saved = readList(STORAGE.later).some((item) => item.id === currentVideo.id);
  const favorite = readList(STORAGE.favorites).some((item) => item.id === currentVideo.id);
  const queued = readList(STORAGE.queue).some((item) => item.id === currentVideo.id);
  $("#save-current").textContent = saved ? "✓ Guardado" : "＋ Ver más tarde";
  $("#favorite-current").textContent = favorite ? "♥ Favorito" : "♡ Favorito";
  $("#queue-current").textContent = queued ? "✓ En cola" : "☷ Cola";
}
function toggleList(key, video, added, removed) {
  const list = readList(key); const exists = list.some((item) => item.id === video.id);
  writeList(key, exists ? list.filter((item) => item.id !== video.id) : [video, ...list]);
  toast(exists ? removed : added); updatePlayerButtons();
  if ((activeView === "watch-later" && key === STORAGE.later) || (activeView === "favorites" && key === STORAGE.favorites)) renderVideos(readList(key), { heading: activeView === "favorites" ? "Favoritos" : "Ver más tarde", empty: "Todavía no has guardado vídeos aquí." });
  else if (videos.length) renderVideos(videos, { heading: $("#results-heading").textContent });
}
function addToQueue(video) {
  const queue = readList(STORAGE.queue);
  if (queue.some((item) => item.id === video.id)) { toast("Ese vídeo ya está en la cola"); return; }
  queue.push(video); writeList(STORAGE.queue, queue); renderQueue(); toast("Añadido a la cola"); updatePlayerButtons();
}
function renderQueue() {
  const queue = readList(STORAGE.queue); const panel = $("#queue-panel"); panel.hidden = !queue.length;
  $("#queue-count").textContent = queue.length ? `· ${queue.length}` : ""; const list = $("#queue-list"); list.replaceChildren();
  queue.forEach((video, index) => {
    const item = document.createElement("div"); item.className = "queue-item";
    const play = document.createElement("button"); play.type = "button"; play.className = "queue-play"; play.textContent = `${index + 1}. ${video.title}`; play.addEventListener("click", () => playVideo(video));
    const remove = document.createElement("button"); remove.type = "button"; remove.className = "queue-remove"; remove.textContent = "×"; remove.setAttribute("aria-label", `Quitar ${video.title} de la cola`); remove.addEventListener("click", () => { writeList(STORAGE.queue, readList(STORAGE.queue).filter((entry) => entry.id !== video.id)); renderQueue(); updatePlayerButtons(); });
    item.append(play, remove); list.append(item);
  });
}
function setActiveNav(view) { document.querySelectorAll(".nav-item").forEach((button) => button.classList.toggle("active", button.dataset.view === view)); }
function showView(view) {
  activeView = view; setActiveNav(view); $("#chips").hidden = view !== "home";
  if (view === "watch-later") renderVideos(readList(STORAGE.later), { heading: "Ver más tarde", empty: "Tu lista está vacía. Guarda vídeos para encontrarlos aquí." });
  else if (view === "favorites") renderVideos(readList(STORAGE.favorites), { heading: "Favoritos", empty: "Aún no tienes favoritos. Marca vídeos con ♡ para guardarlos." });
  else if (view === "history") renderVideos(readList(STORAGE.history), { heading: "Historial", empty: "Los vídeos que reproduzcas aparecerán aquí." });
  else if (view === "trending") loadTrending();
  else if (videos.length) renderVideos(videos, { heading: queryState ? `Resultados para «${queryState}»` : "Descubre algo nuevo" });
  else { $("#results-heading").textContent = "Descubre algo nuevo"; setMessage("Busca vídeos sin API key o explora las tendencias."); }
}
async function fetchFromInstances(path, token) {
  let lastError;
  for (const host of INSTANCES) {
    if (token !== requestToken) throw new DOMException("Search superseded", "AbortError");
    try {
      const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), 6500);
      const response = await fetch(`${host}${path}`, { signal: controller.signal, headers: { Accept: "application/json" } }); clearTimeout(timer);
      if (!response.ok) throw new Error(`Instancia respondió ${response.status}`);
      return await response.json();
    } catch (error) { lastError = error; }
  }
  throw lastError || new Error("No hay instancias disponibles");
}
async function searchYouTube(query, { append = false } = {}) {
  if (busy) return;
  busy = true; const token = ++requestToken; queryState = query; activeView = "home"; setActiveNav("home"); $("#chips").hidden = true;
  if (!append) { nextPage = 1; videos = []; results.replaceChildren(); $("#results-heading").textContent = `Resultados para «${query}»`; setMessage("Buscando en la red…", "loading"); }
  else { $("#load-more").disabled = true; $("#load-more").textContent = "Cargando…"; }
  try {
    const params = new URLSearchParams({ q: query, type: "video", page: String(nextPage) });
    const data = await fetchFromInstances(`/api/v1/search?${params}`, token);
    if (token !== requestToken) return;
    const found = (Array.isArray(data) ? data : []).map(normalizeVideo).filter(Boolean);
    const merged = append ? [...videos, ...found.filter((item) => !videos.some((old) => old.id === item.id))] : found;
    nextPage += 1; renderVideos(merged, { heading: `Resultados para «${query}»`, empty: "No se encontraron vídeos. Prueba otra búsqueda." });
    $("#load-more").hidden = found.length < 20;
  } catch (error) {
    if (error.name !== "AbortError") {
      setMessage("No se pudo conectar con las instancias públicas. Inténtalo de nuevo más tarde o pega directamente un enlace de YouTube.", "error");
      $("#result-count").textContent = ""; $("#load-more").hidden = true;
    }
  } finally { if (token === requestToken) { busy = false; $("#load-more").disabled = false; $("#load-more").textContent = "Cargar más vídeos"; } }
}
async function loadTrending() {
  busy = false; const token = ++requestToken; activeView = "trending"; setActiveNav("trending"); $("#chips").hidden = true; results.replaceChildren(); $("#results-heading").textContent = "Tendencias"; setMessage("Cargando tendencias…", "loading"); $("#load-more").hidden = true;
  const region = localStorage.getItem(STORAGE.region) || "US";
  try {
    const data = await fetchFromInstances(`/api/v1/trending?region=${encodeURIComponent(region)}`, token);
    if (token !== requestToken) return;
    const items = (Array.isArray(data) ? data : []).map(normalizeVideo).filter(Boolean); videos = items;
    renderVideos(items, { heading: `Tendencias · ${region}`, empty: "No hay tendencias disponibles en esta instancia." });
  } catch (error) { if (error.name !== "AbortError") setMessage("Las tendencias no están disponibles en este momento. Prueba a buscar un tema.", "error"); }
}
$("#search-form").addEventListener("submit", (event) => {
  event.preventDefault(); const query = searchInput.value.trim(); if (!query) return;
  $("#clear-search").hidden = false;
  const id = videoIdFromText(query);
  if (id) { playVideo({ id, title: "Vídeo de YouTube", channel: "Reproduciendo en YouTube", thumbnail: `https://i.ytimg.com/vi/${id}/mqdefault.jpg` }); return; }
  searchYouTube(query);
});
searchInput.addEventListener("input", () => { $("#clear-search").hidden = !searchInput.value; });
$("#clear-search").addEventListener("click", () => { searchInput.value = ""; searchInput.focus(); $("#clear-search").hidden = true; });
$("#chips").addEventListener("click", (event) => { const button = event.target.closest("[data-query]"); if (button) { searchInput.value = button.dataset.query; $("#search-form").requestSubmit(); } });
$("#load-more").addEventListener("click", () => searchYouTube(queryState, { append: true }));
$("#sort-select").addEventListener("change", () => { if (videos.length) renderVideos(videos, { heading: $("#results-heading").textContent }); });
$("#save-current").addEventListener("click", () => currentVideo && toggleList(STORAGE.later, currentVideo, "Guardado para más tarde", "Eliminado de Ver más tarde"));
$("#favorite-current").addEventListener("click", () => currentVideo && toggleList(STORAGE.favorites, currentVideo, "Añadido a favoritos", "Quitado de favoritos"));
$("#queue-current").addEventListener("click", () => currentVideo && addToQueue(currentVideo));
$("#share-current").addEventListener("click", async () => { if (!currentVideo) return; const url = `https://youtu.be/${currentVideo.id}`; try { await navigator.clipboard.writeText(url); toast("Enlace copiado"); } catch { window.prompt("Copia este enlace:", url); } });
$("#clear-queue").addEventListener("click", () => { writeList(STORAGE.queue, []); renderQueue(); updatePlayerButtons(); toast("Cola vaciada"); });
document.querySelectorAll(".nav-item").forEach((button) => button.addEventListener("click", () => showView(button.dataset.view)));

function applyTheme(theme) {
  const resolved = theme === "system" ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : theme;
  document.documentElement.dataset.theme = resolved; $("#theme-select").value = theme;
  $("#theme-button").textContent = resolved === "dark" ? "☾" : "☼";
}
$("#theme-button").addEventListener("click", () => { const theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark"; localStorage.setItem(STORAGE.theme, theme); applyTheme(theme); });
$("#settings-button").addEventListener("click", () => { $("#theme-select").value = localStorage.getItem(STORAGE.theme) || "system"; $("#region-select").value = localStorage.getItem(STORAGE.region) || "US"; $("#settings-dialog").showModal(); });
$("#settings-form").addEventListener("submit", () => { localStorage.setItem(STORAGE.theme, $("#theme-select").value); localStorage.setItem(STORAGE.region, $("#region-select").value); applyTheme($("#theme-select").value); });
$("#clear-history").addEventListener("click", () => { writeList(STORAGE.history, []); toast("Historial borrado"); if (activeView === "history") renderVideos([], { heading: "Historial", empty: "Los vídeos que reproduzcas aparecerán aquí." }); });
document.addEventListener("keydown", (event) => {
  if (event.key === "/" && !["INPUT", "TEXTAREA"].includes(document.activeElement.tagName)) { event.preventDefault(); searchInput.focus(); }
  if (event.key === "Escape" && document.activeElement === searchInput) { searchInput.value = ""; $("#clear-search").hidden = true; }
  if (event.key.toLowerCase() === "f" && !["INPUT", "TEXTAREA"].includes(document.activeElement.tagName)) { $("#search-form").requestSubmit(); }
});
window.addEventListener("storage", updateCounts);
function updateCounts() { $("#saved-count").textContent = readList(STORAGE.later).length || ""; $("#favorite-count").textContent = readList(STORAGE.favorites).length || ""; }
matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", () => { if ((localStorage.getItem(STORAGE.theme) || "system") === "system") applyTheme("system"); });
applyTheme(localStorage.getItem(STORAGE.theme) || "system"); updateCounts(); renderQueue();
