import * as api from "./api.js";

// ---------- storage ----------

const KEYS = {
  later: "litetube-watch-later",
  history: "litetube-history",
  subs: "litetube-subscriptions",
  progress: "litetube-progress",
  settings: "litetube-settings",
  theme: "litetube-theme",
  apiKey: "litetube-api-key",
  remember: "litetube-remember-key",
};

const store = {
  get(key, fallback) {
    try {
      const v = JSON.parse(localStorage.getItem(key));
      return v ?? fallback;
    } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { toast("Couldn't save: browser storage is full or blocked."); }
  },
  list(key) {
    const v = store.get(key, []);
    return Array.isArray(v) ? v : [];
  },
};

const defaultRegion = (() => {
  const r = (navigator.language || "en-US").split("-")[1];
  return r && /^[A-Z]{2}$/i.test(r) ? r.toUpperCase() : "US";
})();

const settings = {
  autoplay: false,
  hideShorts: false,
  history: true,
  resume: true,
  region: defaultRegion,
  ...store.get(KEYS.settings, {}),
};
const saveSettings = () => store.set(KEYS.settings, settings);

// Keep only what's needed to render a card later.
const slim = (v) => ({
  id: v.id, title: v.title, channel: v.channel, channelId: v.channelId,
  duration: v.duration || 0, views: v.views || 0, published: v.published || 0,
  publishedText: v.publishedText || "",
});

// ---------- DOM helpers ----------

const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];

function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "text") el.textContent = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k in el && typeof v !== "string") el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...children.flat().filter((c) => c != null && c !== false));
  return el;
}

let toastTimer;
function toast(text) {
  const el = $("#toast");
  el.textContent = text;
  el.hidden = false;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.remove("show");
    setTimeout(() => { el.hidden = true; }, 250);
  }, 2600);
}

function showServer() {
  const el = $("#server-status");
  try { el.textContent = api.activeInstance ? `Server: ${new URL(api.activeInstance).hostname}` : ""; } catch { el.textContent = ""; }
}

function setMessage(text, { retry } = {}) {
  const el = $("#message");
  el.replaceChildren();
  if (!text) { el.hidden = true; return; }
  el.hidden = false;
  el.append(text);
  if (retry) el.append(" ", h("button", { class: "text-button link", type: "button", text: "Try again", onclick: retry }));
}

// ---------- formatting ----------

function formatDuration(sec) {
  if (!sec) return "";
  const h_ = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  return h_ ? `${h_}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}

const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
function timeAgo(ms) {
  if (!ms) return "";
  const diff = (ms - Date.now()) / 1000;
  const units = [["year", 31536000], ["month", 2592000], ["week", 604800], ["day", 86400], ["hour", 3600], ["minute", 60]];
  for (const [unit, secs] of units) {
    if (Math.abs(diff) >= secs) return rtf.format(Math.round(diff / secs), unit);
  }
  return rtf.format(0, "minute");
}

function metaLine(v) {
  const parts = [];
  if (v.live) parts.push("● LIVE");
  else if (v.views) parts.push(`${api.compact(v.views)} views`);
  const when = v.published ? timeAgo(v.published) : v.publishedText;
  if (when && !v.live) parts.push(when);
  return parts.join(" · ");
}

const thumb = (id, q = "mqdefault") => `https://i.ytimg.com/vi/${encodeURIComponent(id)}/${q}.jpg`;

function avatar(el, name, url) {
  el.replaceChildren();
  if (url) {
    el.append(h("img", { src: url, alt: "", loading: "lazy", referrerPolicy: "no-referrer", onerror: (e) => { e.target.remove(); el.textContent = (name || "?")[0].toUpperCase(); } }));
  } else {
    el.textContent = (name || "?").slice(0, 1).toUpperCase();
  }
  el.style.setProperty("--hue", [...(name || "")].reduce((a, c) => a + c.charCodeAt(0), 0) % 360);
}

// ---------- lists (watch later, history, subscriptions) ----------

const isSaved = (id) => store.list(KEYS.later).some((v) => v.id === id);

function toggleSaved(video) {
  const list = store.list(KEYS.later);
  const exists = list.some((v) => v.id === video.id);
  store.set(KEYS.later, exists ? list.filter((v) => v.id !== video.id) : [slim(video), ...list]);
  toast(exists ? "Removed from Watch later" : "Saved to Watch later");
  syncSavedUI();
  return !exists;
}

function syncSavedUI() {
  const n = store.list(KEYS.later).length;
  $("#later-count").textContent = n ? String(n) : "";
  for (const btn of $$("[data-save-id]")) {
    const saved = isSaved(btn.dataset.saveId);
    btn.classList.toggle("on", saved);
    btn.setAttribute("aria-pressed", String(saved));
    btn.title = saved ? "Remove from Watch later" : "Save to Watch later";
  }
  if (current) {
    const saved = isSaved(current.id);
    $("#save-current").classList.toggle("on", saved);
    $("#save-current span").textContent = saved ? "Saved" : "Watch later";
  }
}

function addHistory(video) {
  if (!settings.history) return;
  const list = store.list(KEYS.history).filter((v) => v.id !== video.id);
  list.unshift({ ...slim(video), watchedAt: Date.now() });
  store.set(KEYS.history, list.slice(0, 300));
}

const isSubscribed = (id) => store.list(KEYS.subs).some((c) => c.id === id);

function toggleSub(ch) {
  if (!ch?.id) return;
  const list = store.list(KEYS.subs);
  const exists = list.some((c) => c.id === ch.id);
  store.set(KEYS.subs, exists ? list.filter((c) => c.id !== ch.id) : [...list, { id: ch.id, name: ch.name, avatar: ch.avatar || "" }]);
  toast(exists ? `Unsubscribed from ${ch.name}` : `Subscribed to ${ch.name}`);
  renderSubList();
  syncSubButtons();
}

function syncSubButtons() {
  for (const btn of $$("[data-sub-id]")) {
    const on = isSubscribed(btn.dataset.subId);
    btn.classList.toggle("on", on);
    btn.textContent = on ? "Subscribed" : "Subscribe";
    btn.setAttribute("aria-pressed", String(on));
  }
}

function renderSubList() {
  const list = store.list(KEYS.subs).sort((a, b) => a.name.localeCompare(b.name));
  $("#sub-list").replaceChildren(...list.map((c) => {
    const av = h("span", { class: "channel-avatar tiny", "aria-hidden": "true" });
    avatar(av, c.name, c.avatar);
    return h("a", { class: "sub-item", href: `#/channel/${c.id}` }, av, h("span", { text: c.name }));
  }));
}

// ---------- cards ----------

function makeCard(video, { removable = null, compact = false } = {}) {
  const href = `#/watch?v=${video.id}`;
  const progress = store.get(KEYS.progress, {})[video.id];

  const img = h("img", {
    src: thumb(video.id), alt: "", loading: "lazy", decoding: "async",
    onerror: (e) => { if (!e.target.dataset.fb) { e.target.dataset.fb = "1"; e.target.src = thumb(video.id, "hqdefault"); } },
  });

  const badge = video.live ? h("span", { class: "duration live", text: "LIVE" })
    : video.duration ? h("span", { class: "duration", text: formatDuration(video.duration) }) : null;

  const bar = progress && video.duration ? h("span", { class: "progress", style: `--p:${Math.min(100, (progress / video.duration) * 100)}%` }) : null;

  const saveBtn = h("button", {
    class: "card-save", type: "button", "data-save-id": video.id, "aria-label": "Watch later",
    onclick: (e) => { e.preventDefault(); toggleSaved(video); },
  });
  saveBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';

  const channelLink = video.channelId
    ? h("a", { class: "card-channel", href: `#/channel/${video.channelId}`, text: video.channel || "" })
    : h("span", { class: "card-channel", text: video.channel || "" });

  const card = h("article", { class: `video-card${compact ? " compact" : ""}` },
    h("a", { class: "thumbnail", href, "aria-label": video.title }, img, badge, bar),
    h("div", { class: "card-details" },
      h("div", { class: "card-copy" },
        h("a", { class: "card-title", href, text: video.title, title: video.title }),
        channelLink,
        h("div", { class: "card-date", text: metaLine(video) }),
      ),
      removable
        ? h("button", { class: "card-remove", type: "button", "aria-label": "Remove", text: "✕", onclick: () => removable(video) })
        : saveBtn,
    ),
  );
  return card;
}

function skeletons(n = 12) {
  return Array.from({ length: n }, () => h("div", { class: "video-card skeleton" },
    h("div", { class: "thumbnail" }), h("div", { class: "sk-line" }), h("div", { class: "sk-line short" })));
}

// ---------- list view rendering with infinite scroll ----------

let listState = null; // { items, next, load, seen }
let listAbort = null;
let loadingMore = false;

function filterItems(items) {
  return settings.hideShorts ? items.filter((v) => !v.short && !(v.duration > 0 && v.duration <= 60)) : items;
}

function appendItems(items, opts) {
  const fresh = items.filter((v) => !listState.seen.has(v.id));
  fresh.forEach((v) => listState.seen.add(v.id));
  const shown = filterItems(fresh);
  listState.items.push(...shown);
  $("#results").append(...shown.map((v) => makeCard(v, opts)));
  const n = listState.items.length;
  $("#result-count").textContent = n ? `${n} ${n === 1 ? "video" : "videos"}` : "";
  syncSavedUI();
  return shown.length;
}

async function showList({ heading, load, empty, opts = {}, local = null }) {
  listAbort?.abort();
  listAbort = new AbortController();
  const signal = listAbort.signal;
  listState = { items: [], next: null, load, seen: new Set(), opts };

  $("#results-heading").textContent = heading;
  $("#result-count").textContent = "";
  setMessage("");

  if (local) {
    $("#results").replaceChildren();
    if (!local.length) setMessage(empty);
    appendItems(local, opts);
    return;
  }

  $("#results").replaceChildren(...skeletons());
  try {
    const { items, next } = await load(null, signal);
    if (signal.aborted) return;
    $("#results").replaceChildren();
    showServer();
    listState.next = next;
    const n = appendItems(items, opts);
    if (!n && !next) setMessage(empty);
    requestAnimationFrame(maybeLoadMore);
  } catch (err) {
    if (signal.aborted) return;
    $("#results").replaceChildren();
    setMessage(`Couldn't load videos: ${err.message}. Public servers may be busy.`, { retry: () => route() });
  }
}

async function loadMore() {
  if (!listState?.next || loadingMore) return;
  loadingMore = true;
  const state = listState;
  const signal = listAbort?.signal;
  const sk = skeletons(4);
  $("#results").append(...sk);
  try {
    const { items, next } = await state.load(state.next, signal);
    if (state !== listState) return;
    state.next = items.length ? next : null;
    appendItems(items, state.opts);
  } catch {
    if (state === listState) state.next = null;
  } finally {
    sk.forEach((s) => s.remove());
    loadingMore = false;
  }
  if (state === listState) requestAnimationFrame(maybeLoadMore);
}

// The observer only fires on changes, so re-check after each page renders.
function maybeLoadMore() {
  if ($("#list-view").hidden || !listState?.next) return;
  if ($("#sentinel").getBoundingClientRect().top < innerHeight + 800) loadMore();
}

new IntersectionObserver((entries) => {
  if (entries.some((e) => e.isIntersecting) && !$("#list-view").hidden) loadMore();
}, { rootMargin: "800px" }).observe($("#sentinel"));

// ---------- player ----------

let current = null;
let related = [];
let playerTime = 0;
let playerDuration = 0;
let detailAbort = null;
let commentCursor = null;
let commentsLoaded = false;
let commentsBusy = false;

function buildPlayer(id, start = 0) {
  const params = new URLSearchParams({
    autoplay: "1", rel: "0", modestbranding: "1", playsinline: "1", enablejsapi: "1",
    origin: location.origin,
    ...(start > 5 ? { start: String(Math.floor(start)) } : {}),
  });
  const iframe = h("iframe", {
    id: "yt-player",
    src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?${params}`,
    title: "YouTube video player",
    allow: "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen",
    referrerPolicy: "strict-origin-when-cross-origin",
  });
  iframe.addEventListener("load", () => {
    // Subscribe to player state/time updates (YouTube IFrame postMessage protocol).
    iframe.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), "*");
  });
  $("#player-wrap").replaceChildren(iframe);
}

window.addEventListener("message", (e) => {
  if (!/^https:\/\/www\.youtube(-nocookie)?\.com$/.test(e.origin)) return;
  let data;
  try { data = typeof e.data === "string" ? JSON.parse(e.data) : e.data; } catch { return; }
  const info = data?.info;
  if (!info || !current) return;
  if (typeof info.currentTime === "number") playerTime = info.currentTime;
  if (typeof info.duration === "number" && info.duration > 0) playerDuration = info.duration;
  if (info.playerState === 0) onEnded();
  if (info.playerState === 2) saveProgress();
});

function saveProgress() {
  if (!settings.resume || !current) return;
  const all = store.get(KEYS.progress, {});
  const dur = playerDuration || current.duration || 0;
  if (playerTime < 10 || (dur && dur - playerTime < 20)) delete all[current.id];
  else all[current.id] = Math.floor(playerTime);
  const keys = Object.keys(all);
  if (keys.length > 500) keys.slice(0, keys.length - 500).forEach((k) => delete all[k]);
  store.set(KEYS.progress, all);
}
setInterval(saveProgress, 10000);
addEventListener("pagehide", saveProgress);

function onEnded() {
  if (!current) return;
  const all = store.get(KEYS.progress, {});
  delete all[current.id];
  store.set(KEYS.progress, all);
  if (settings.autoplay) playNext();
}

function playNext() {
  const next = related.find((v) => !v.live) || related[0];
  if (next) location.hash = `#/watch?v=${next.id}`;
  else toast("No related video to play next");
}

async function showWatch(id, t) {
  if (current?.id !== id) saveProgress();
  const same = current?.id === id;
  const known = [...(listState?.items || []), ...related, ...store.list(KEYS.later), ...store.list(KEYS.history)].find((v) => v.id === id);
  current = { id, title: known?.title || "Loading…", channel: known?.channel || "", channelId: known?.channelId || "", ...known };
  playerTime = 0;
  playerDuration = 0;

  const resumeAt = t ?? (settings.resume ? store.get(KEYS.progress, {})[id] || 0 : 0);
  if (!same || t != null) buildPlayer(id, resumeAt);
  if (resumeAt > 5 && t == null) toast(`Resuming at ${formatDuration(resumeAt)}`);

  renderWatchInfo(current);
  $("#related").replaceChildren(...skeletons(8).map((s) => { s.classList.add("compact"); return s; }));
  $("#comments-list").replaceChildren();
  $("#comments-more").hidden = false;
  $("#comments-more").textContent = "Load comments";
  commentCursor = null;
  commentsLoaded = false;
  commentsBusy = false;
  window.scrollTo({ top: 0, behavior: "smooth" });

  detailAbort?.abort();
  detailAbort = new AbortController();
  const signal = detailAbort.signal;

  try {
    const v = await api.video(id, { signal });
    if (signal.aborted || current?.id !== id) return;
    current = { ...current, ...v };
    related = filterItems(v.related || []);
    showServer();
    renderWatchInfo(current);
    $("#related").replaceChildren(...related.map((r) => makeCard(r, { compact: true })));
    if (!related.length) $("#related").replaceChildren(h("p", { class: "muted", text: "No related videos." }));
    syncSavedUI();
  } catch (err) {
    if (signal.aborted) return;
    related = [];
    $("#related").replaceChildren(h("p", { class: "muted", text: "Related videos are unavailable right now." }));
    try {
      const o = await api.oembed(id);
      if (current?.id === id) { current = { ...current, ...o }; renderWatchInfo(current); }
    } catch { /* keep whatever we have */ }
  }
  addHistory(current);
  if (commentsNearViewport()) loadComments();
}

function commentsNearViewport() {
  const r = $("#comments-more").getBoundingClientRect();
  return r.top < innerHeight + 400;
}

function renderWatchInfo(v) {
  document.title = `${v.title} — LiteTube`;
  $("#video-title").textContent = v.title;
  $("#video-channel-name").textContent = v.channel || "";
  $("#video-subs").textContent = v.subscribers || "";
  $("#video-channel").href = v.channelId ? `#/channel/${v.channelId}` : `#/search?q=${encodeURIComponent(v.channel || "")}`;
  avatar($("#video-avatar"), v.channel, v.channelAvatar);

  const sub = $("#subscribe-current");
  sub.hidden = !v.channelId;
  sub.dataset.subId = v.channelId || "";
  syncSubButtons();

  const meta = [metaLine(v), v.likes ? `${api.compact(v.likes)} likes` : ""].filter(Boolean).join(" · ");
  $("#video-meta").textContent = meta || "Description";
  $("#video-description-text").replaceChildren(...linkify(v.description || ""));
  $("#video-description").hidden = !meta && !v.description;
  $("#open-youtube").href = `https://www.youtube.com/watch?v=${v.id}`;
  syncSavedUI();

  if ("mediaSession" in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({ title: v.title, artist: v.channel || "", artwork: [{ src: thumb(v.id, "hqdefault"), sizes: "480x360", type: "image/jpeg" }] });
  }
}

// Turns URLs and timestamps in plain text into safe links.
function linkify(text) {
  const out = [];
  const re = /(https?:\/\/[^\s<]+)|(\b(?:\d{1,2}:)?\d{1,2}:\d{2}\b)/g;
  let last = 0;
  for (const m of text.matchAll(re)) {
    out.push(text.slice(last, m.index));
    if (m[1]) {
      const id = videoIdFromText(m[1]);
      out.push(id
        ? h("a", { href: `#/watch?v=${id}`, text: m[1] })
        : h("a", { href: m[1], target: "_blank", rel: "noopener noreferrer nofollow", text: m[1] }));
    } else {
      const secs = m[2].split(":").reduce((a, n) => a * 60 + +n, 0);
      out.push(h("a", { href: `#/watch?v=${current?.id}&t=${secs}`, text: m[2] }));
    }
    last = m.index + m[0].length;
  }
  out.push(text.slice(last));
  return out;
}

async function loadComments() {
  if (!current || commentsBusy || (commentsLoaded && !commentCursor)) return;
  commentsBusy = true;
  const id = current.id;
  const btn = $("#comments-more");
  btn.disabled = true;
  btn.textContent = "Loading…";
  try {
    const res = await api.comments(id, { cursor: commentCursor });
    if (current?.id !== id) return;
    commentsLoaded = true;
    commentCursor = res.next;
    if (res.disabled) $("#comments-list").append(h("p", { class: "muted", text: "Comments are turned off." }));
    $("#comments-list").append(...res.items.map((c) => {
      const av = h("span", { class: "channel-avatar small", "aria-hidden": "true" });
      avatar(av, c.author?.replace(/^@/, ""), c.avatar);
      return h("div", { class: "comment" }, av, h("div", {},
        h("div", { class: "comment-head" }, h("strong", { text: c.author || "" }), h("span", { class: "muted", text: [c.pinned ? "📌" : "", c.when].filter(Boolean).join(" ") })),
        h("p", {}, ...linkify(c.text)),
        c.likes ? h("span", { class: "muted small", text: `👍 ${api.compact(c.likes)}` }) : null,
      ));
    }));
    if (!res.items.length && !res.disabled && !$("#comments-list").children.length) {
      $("#comments-list").append(h("p", { class: "muted", text: "No comments." }));
    }
    btn.hidden = !commentCursor;
    btn.textContent = "More comments";
  } catch {
    if (current?.id !== id) return;
    btn.textContent = "Comments unavailable — retry";
  } finally {
    commentsBusy = false;
    btn.disabled = false;
  }
}

$("#comments-more").addEventListener("click", loadComments);
new IntersectionObserver((entries) => {
  if (entries.some((e) => e.isIntersecting) && !$("#watch-view").hidden && !commentsLoaded && current) loadComments();
}, { rootMargin: "300px" }).observe($("#comments-more"));

// ---------- routing ----------

function videoIdFromText(text) {
  const value = text.trim();
  if (/^[\w-]{11}$/.test(value) && (/[\d_-]/.test(value) || (/[A-Z]/.test(value.slice(1)) && /[a-z]/.test(value)))) return value;
  try {
    const url = new URL(value.startsWith("http") ? value : `https://${value}`);
    const host = url.hostname.replace(/^(www|m|music)\./, "");
    let id = "";
    if (host === "youtu.be") id = url.pathname.split("/")[1] || "";
    else if (/(^|\.)youtube(-nocookie)?\.com$/.test(host)) {
      id = url.searchParams.get("v") || url.pathname.match(/\/(?:embed|shorts|live|v)\/([\w-]{11})/)?.[1] || "";
    }
    return /^[\w-]{11}$/.test(id) ? id : "";
  } catch { return ""; }
}

function timeFromText(text) {
  try {
    const t = new URL(text.trim()).searchParams.get("t");
    if (!t) return null;
    const m = t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
    return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : null;
  } catch { return null; }
}

function channelFromText(text) {
  return text.trim().match(/youtube\.com\/channel\/(UC[\w-]{22})/)?.[1] || "";
}

function parseHash() {
  const raw = location.hash.replace(/^#\/?/, "");
  const [path, query = ""] = raw.split("?");
  return { parts: path.split("/").filter(Boolean), params: new URLSearchParams(query) };
}

function setActiveNav(name) {
  for (const a of $$(".nav-item")) {
    const on = a.dataset.route === name;
    a.classList.toggle("active", on);
    if (on) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
}

function showView(which) {
  $("#watch-view").hidden = which !== "watch";
  $("#list-view").hidden = which !== "list";
  document.body.classList.toggle("watching", which === "watch");
  if (which !== "watch" && current) {
    saveProgress();
    current = null;
    $("#player-wrap").replaceChildren();
  }
}

function listTools({ sort = false, clear = null, exportable = false } = {}) {
  $("#sort-select").hidden = !sort;
  $("#list-clear").hidden = !clear;
  $("#list-clear").onclick = clear;
  $("#list-export").hidden = !exportable;
  $("#channel-header").hidden = true;
}

function route() {
  closeMenu();
  hideSuggestions();
  const { parts, params } = parseHash();
  const [name = "home", arg] = parts;

  if (name === "watch" && /^[\w-]{11}$/.test(params.get("v") || "")) {
    setActiveNav("");
    showView("watch");
    const t = params.get("t");
    showWatch(params.get("v"), t != null ? +t : null);
    return;
  }

  showView("list");
  document.title = "LiteTube — YouTube, lighter";
  if (name !== "search") $("#search-input").value = "";

  if (name === "search" && params.get("q")) {
    const q = params.get("q");
    const sort = params.get("sort") || "relevance";
    setActiveNav("");
    $("#search-input").value = q;
    $("#sort-select").value = sort;
    listTools({ sort: true });
    document.title = `${q} — LiteTube`;
    showList({
      heading: `Results for “${q}”`,
      empty: "No matching videos. Try another search.",
      load: (cursor, signal) => api.search(q, { page: cursor?.page || 1, cursor, sort, signal }),
    });
  } else if (name === "channel" && arg) {
    setActiveNav("");
    listTools();
    showChannel(arg);
  } else if (name === "later") {
    setActiveNav("later");
    listTools({
      exportable: true,
      clear: () => { if (confirm("Clear your Watch later list?")) { store.set(KEYS.later, []); syncSavedUI(); route(); } },
    });
    showList({
      heading: "Watch later", empty: "Nothing saved yet. Use the clock icon on any video.",
      local: store.list(KEYS.later),
      opts: { removable: (v) => { toggleSaved(v); route(); } },
    });
  } else if (name === "history") {
    setActiveNav("history");
    listTools({
      clear: () => { if (confirm("Clear your watch history?")) { store.set(KEYS.history, []); store.set(KEYS.progress, {}); route(); } },
    });
    showList({
      heading: "History",
      empty: settings.history ? "Videos you watch will appear here." : "History is turned off in Settings.",
      local: store.list(KEYS.history),
      opts: { removable: (v) => { store.set(KEYS.history, store.list(KEYS.history).filter((x) => x.id !== v.id)); route(); } },
    });
  } else if (name === "subscriptions") {
    setActiveNav("subscriptions");
    listTools();
    showFeed();
  } else {
    setActiveNav("home");
    listTools();
    $("#search-input").value = "";
    showList({
      heading: `Trending · ${regionName(settings.region)}`,
      empty: "Trending is unavailable right now. Try searching instead.",
      load: async (cursor, signal) => ({ items: await api.trending(settings.region, { signal }), next: null }),
    });
  }
  $("#main-content").focus({ preventScroll: true });
}

function showChannel(id) {
  const header = $("#channel-header");
  header.hidden = false;
  const sub = store.list(KEYS.subs).find((c) => c.id === id);
  $("#channel-name").textContent = sub?.name || "Channel";
  $("#channel-subs").textContent = "";
  avatar($("#channel-avatar"), sub?.name || "?", sub?.avatar);
  const btn = $("#channel-subscribe");
  btn.dataset.subId = id;
  syncSubButtons();
  let info = { id, name: sub?.name || "", avatar: sub?.avatar || "" };
  btn.onclick = () => toggleSub(info);

  showList({
    heading: "Latest videos",
    empty: "This channel has no videos.",
    load: async (cursor, signal) => {
      const res = await api.channel(id, { cursor, signal });
      if (!cursor) {
        info = { id, name: res.name || info.name, avatar: res.avatar || info.avatar };
        $("#channel-name").textContent = info.name;
        $("#channel-subs").textContent = res.subscribers;
        avatar($("#channel-avatar"), info.name, info.avatar);
        document.title = `${info.name} — LiteTube`;
        // Refresh stored name/avatar for subscribed channels.
        if (isSubscribed(id)) {
          store.set(KEYS.subs, store.list(KEYS.subs).map((c) => (c.id === id ? info : c)));
          renderSubList();
        }
      }
      return { items: res.items.map((v) => ({ ...v, channel: v.channel || info.name, channelId: id })), next: res.next };
    },
  });
}

async function showFeed() {
  const subs = store.list(KEYS.subs);
  if (!subs.length) {
    showList({ heading: "Subscriptions", empty: "Subscribe to channels to build a private feed here. Subscriptions stay in this browser.", local: [] });
    return;
  }
  showList({
    heading: "Subscriptions",
    empty: "No recent videos from your subscriptions.",
    load: async (cursor, signal) => {
      const results = [];
      // Fetch a few channels at a time to be gentle with public servers.
      const queue = [...subs];
      const worker = async () => {
        while (queue.length) {
          const c = queue.shift();
          try {
            const res = await api.channel(c.id, { signal });
            results.push(...res.items.slice(0, 10).map((v) => ({ ...v, channel: v.channel || c.name, channelId: c.id })));
          } catch { /* skip this channel */ }
        }
      };
      await Promise.all(Array.from({ length: Math.min(4, subs.length) }, worker));
      results.sort((a, b) => (b.published || 0) - (a.published || 0));
      return { items: results, next: null };
    },
  });
}

const regionNames = (() => {
  try { return new Intl.DisplayNames(undefined, { type: "region" }); } catch { return null; }
})();
const regionName = (code) => regionNames?.of(code) || code;

addEventListener("hashchange", route);

// ---------- search & suggestions ----------

const input = $("#search-input");
const sugBox = $("#suggestions");
let sugAbort = null;
let sugTimer = null;
let sugIndex = -1;

function hideSuggestions() {
  sugBox.hidden = true;
  sugBox.replaceChildren();
  input.setAttribute("aria-expanded", "false");
  sugIndex = -1;
}

function renderSuggestions(items) {
  if (!items.length || document.activeElement !== input) return hideSuggestions();
  sugBox.replaceChildren(...items.slice(0, 8).map((s, i) => h("li", {
    role: "option", id: `sug-${i}`, text: s,
    onmousedown: (e) => { e.preventDefault(); input.value = s; submitSearch(); },
  })));
  sugBox.hidden = false;
  input.setAttribute("aria-expanded", "true");
}

input.addEventListener("input", () => {
  clearTimeout(sugTimer);
  const q = input.value.trim();
  if (!q || videoIdFromText(q) || q.length > 80) return hideSuggestions();
  sugTimer = setTimeout(async () => {
    sugAbort?.abort();
    sugAbort = new AbortController();
    try {
      renderSuggestions(await api.suggestions(q, { signal: sugAbort.signal }));
    } catch { /* suggestions are optional */ }
  }, 180);
});

input.addEventListener("keydown", (e) => {
  const opts = $$("li", sugBox);
  if (!opts.length) return;
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    sugIndex = (sugIndex + (e.key === "ArrowDown" ? 1 : -1) + opts.length) % opts.length;
    opts.forEach((o, i) => o.setAttribute("aria-selected", String(i === sugIndex)));
    input.value = opts[sugIndex].textContent;
    input.setAttribute("aria-activedescendant", opts[sugIndex].id);
  } else if (e.key === "Escape") {
    hideSuggestions();
  }
});
input.addEventListener("blur", () => setTimeout(hideSuggestions, 100));

function submitSearch() {
  const q = input.value.trim();
  hideSuggestions();
  if (!q) return;
  const id = videoIdFromText(q);
  if (id) {
    const t = timeFromText(q);
    location.hash = `#/watch?v=${id}${t ? `&t=${t}` : ""}`;
    return;
  }
  const ch = channelFromText(q);
  if (ch) { location.hash = `#/channel/${ch}`; return; }
  const target = `#/search?q=${encodeURIComponent(q)}`;
  if (location.hash === target) route();
  else location.hash = target;
  input.blur();
}

$("#search-form").addEventListener("submit", (e) => { e.preventDefault(); submitSearch(); });

$("#sort-select").addEventListener("change", (e) => {
  const { params } = parseHash();
  params.set("sort", e.target.value);
  location.hash = `#/search?${params}`;
});

// ---------- watch actions ----------

$("#save-current").addEventListener("click", () => current && toggleSaved(current));
$("#subscribe-current").addEventListener("click", () => current?.channelId && toggleSub({ id: current.channelId, name: current.channel, avatar: current.channelAvatar }));
$("#share-current").addEventListener("click", async () => {
  if (!current) return;
  const t = Math.floor(playerTime);
  const url = `https://youtu.be/${current.id}${t > 5 ? `?t=${t}` : ""}`;
  const liteUrl = `${location.origin}${location.pathname}#/watch?v=${current.id}${t > 5 ? `&t=${t}` : ""}`;
  if (navigator.share) {
    try { await navigator.share({ title: current.title, url: liteUrl }); return; } catch (e) { if (e.name === "AbortError") return; }
  }
  try {
    await navigator.clipboard.writeText(liteUrl);
    toast(t > 5 ? `Link copied (at ${formatDuration(t)})` : "Link copied");
  } catch {
    prompt("Copy this link:", url);
  }
});

const autoplayToggle = $("#autoplay-toggle");
autoplayToggle.checked = settings.autoplay;
$("#queue").hidden = false;
autoplayToggle.addEventListener("change", () => { settings.autoplay = autoplayToggle.checked; saveSettings(); });

// ---------- export / import ----------

function download(name, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const a = h("a", { href: URL.createObjectURL(blob), download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

$("#list-export").addEventListener("click", () => download("litetube-watch-later.json", store.list(KEYS.later)));

$("#export-data").addEventListener("click", () => download(`litetube-backup-${new Date().toISOString().slice(0, 10)}.json`, {
  app: "LiteTube", version: 2,
  watchLater: store.list(KEYS.later),
  history: store.list(KEYS.history),
  subscriptions: store.list(KEYS.subs),
  settings,
}));

$("#import-data").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const merge = (key, incoming, idKey = "id") => {
      if (!Array.isArray(incoming)) return 0;
      const list = store.list(key);
      const ids = new Set(list.map((x) => x[idKey]));
      const add = incoming.filter((x) => x && typeof x[idKey] === "string" && !ids.has(x[idKey]));
      store.set(key, [...list, ...add]);
      return add.length;
    };
    // Accept LiteTube backups, plain arrays, and FreeTube/NewPipe-style subscription lists.
    let n = 0;
    if (Array.isArray(data)) n += merge(KEYS.later, data);
    else {
      n += merge(KEYS.later, data.watchLater);
      n += merge(KEYS.history, data.history);
      n += merge(KEYS.subs, data.subscriptions?.map?.((s) => ({
        id: s.id || s.url?.match(/channel\/([\w-]+)/)?.[1], name: s.name || s.title || "Channel", avatar: s.avatar || "",
      })));
    }
    toast(`Imported ${n} items`);
    syncSavedUI();
    renderSubList();
    route();
  } catch {
    toast("That file isn't a valid LiteTube backup.");
  }
  e.target.value = "";
});

// ---------- settings dialog ----------

const REGIONS = ["AR", "AU", "BR", "CA", "CL", "CO", "DE", "ES", "FR", "GB", "IN", "IT", "JP", "KR", "MX", "NL", "PE", "PL", "PT", "RU", "SE", "TR", "UA", "US", "VE"];

$("#settings-button").addEventListener("click", async () => {
  $("#opt-autoplay").checked = settings.autoplay;
  $("#opt-hide-shorts").checked = settings.hideShorts;
  $("#opt-history").checked = settings.history;
  $("#opt-resume").checked = settings.resume;
  const regions = [...new Set([...REGIONS, settings.region])].sort((a, b) => regionName(a).localeCompare(regionName(b)));
  $("#opt-region").replaceChildren(...regions.map((r) => h("option", { value: r, text: regionName(r), selected: r === settings.region })));
  $("#opt-instance").value = api.getPreferredInstance();
  $("#instance-result").textContent = api.activeInstance ? `Currently using ${new URL(api.activeInstance).hostname}` : "";
  $("#api-key").value = api.getApiKey();
  $("#remember-key").checked = localStorage.getItem(KEYS.remember) === "true";
  $("#settings-dialog").showModal();
  const list = await api.knownInstances();
  $("#instance-list").replaceChildren(...list.map((i) => h("option", { value: i.url, text: i.type })));
});

$("#test-instance").addEventListener("click", async () => {
  const url = $("#opt-instance").value.trim();
  const out = $("#instance-result");
  if (!url) { out.textContent = "Leave empty to pick servers automatically."; return; }
  out.textContent = "Testing…";
  const r = await api.testInstance(url);
  out.textContent = r.ok ? `✓ Works (${r.type}, ${r.ms} ms)` : `✗ Not reachable from this browser: ${r.error}`;
});

$("#settings-form").addEventListener("submit", (e) => {
  if (e.submitter?.value !== "save") return;
  const regionChanged = settings.region !== $("#opt-region").value;
  const shortsChanged = settings.hideShorts !== $("#opt-hide-shorts").checked;
  Object.assign(settings, {
    autoplay: $("#opt-autoplay").checked,
    hideShorts: $("#opt-hide-shorts").checked,
    history: $("#opt-history").checked,
    resume: $("#opt-resume").checked,
    region: $("#opt-region").value || settings.region,
  });
  saveSettings();
  autoplayToggle.checked = settings.autoplay;
  api.setPreferredInstance($("#opt-instance").value.trim());

  const key = $("#api-key").value.trim();
  const remember = $("#remember-key").checked;
  try {
    sessionStorage.removeItem(KEYS.apiKey);
    localStorage.removeItem(KEYS.apiKey);
    localStorage.setItem(KEYS.remember, String(remember));
    if (key) (remember ? localStorage : sessionStorage).setItem(KEYS.apiKey, key);
  } catch { /* ignore */ }

  toast("Settings saved");
  if ((regionChanged || shortsChanged) && $("#watch-view").hidden) route();
});

// ---------- theme ----------

function applyThemeColor() {
  const dark = document.documentElement.dataset.theme === "dark"
    || (!document.documentElement.dataset.theme && matchMedia("(prefers-color-scheme: dark)").matches);
  for (const m of $$('meta[name="theme-color"]')) m.content = dark ? "#0f1012" : "#f7f8fa";
}

function toggleTheme() {
  const root = document.documentElement;
  const dark = root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  root.dataset.theme = dark ? "light" : "dark";
  try { localStorage.setItem(KEYS.theme, root.dataset.theme); } catch { /* ignore */ }
  applyThemeColor();
}
$("#theme-button").addEventListener("click", toggleTheme);

// ---------- mobile menu ----------

function closeMenu() {
  document.body.classList.remove("menu-open");
  $("#scrim").hidden = true;
  $("#menu-button").setAttribute("aria-expanded", "false");
}
$("#menu-button").addEventListener("click", () => {
  const open = !document.body.classList.contains("menu-open");
  document.body.classList.toggle("menu-open", open);
  $("#scrim").hidden = !open;
  $("#menu-button").setAttribute("aria-expanded", String(open));
});
$("#scrim").addEventListener("click", closeMenu);

// ---------- keyboard shortcuts ----------

addEventListener("keydown", (e) => {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
  if (e.key === "Escape") { closeMenu(); hideSuggestions(); if (typing) document.activeElement.blur(); return; }
  if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === "/") { e.preventDefault(); input.focus(); input.select(); }
  else if (e.key === "?") $("#shortcuts-dialog").showModal();
  else if (e.key === "N" && e.shiftKey && current) playNext();
  else if (e.key.toLowerCase() === "w" && current) toggleSaved(current);
  else if (e.key.toLowerCase() === "t") toggleTheme();
});

// ---------- PWA ----------

if ("serviceWorker" in navigator && location.protocol === "https:") {
  addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
}

// Support share-target / ?v= / ?q= style links (e.g. from the installed PWA).
(() => {
  const p = new URLSearchParams(location.search);
  const shared = p.get("v") || p.get("url") || p.get("text") || "";
  const q = p.get("q");
  if (shared || q) {
    history.replaceState(null, "", location.pathname);
    const id = videoIdFromText(shared) || (shared.match(/https?:\/\/\S+/) ? videoIdFromText(shared.match(/https?:\/\/\S+/)[0]) : "");
    if (id) location.hash = `#/watch?v=${id}`;
    else if (q || shared) location.hash = `#/search?q=${encodeURIComponent(q || shared)}`;
  }
})();

// ---------- boot ----------

matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyThemeColor);
applyThemeColor();
renderSubList();
syncSavedUI();
route();
