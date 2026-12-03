// LiteTube data layer.
// Talks to public, keyless backends (Invidious and Piped) and fails over
// between instances automatically. An optional YouTube Data API key is
// used only as a last resort for search and trending.

const LS = {
  instances: "litetube-instances-v2",
  preferred: "litetube-preferred-instance",
  apiKey: "litetube-api-key",
};

const TIMEOUT_MS = 8000;
const DISCOVERY_TTL = 6 * 60 * 60 * 1000;
const CACHE_TTL = 10 * 60 * 1000;

// Seed list, used until (and alongside) live discovery.
const SEED = [
  { type: "invidious", url: "https://yt.chocolatemoo53.com" },
  { type: "piped", url: "https://api.piped.private.coffee" },
  { type: "invidious", url: "https://invidious.materialio.us" },
  { type: "piped", url: "https://pipedapi.kavin.rocks" },
];

const memo = new Map();
const health = new Map(); // url -> { fails, until }

function safeGet(store, key) {
  try { return store.getItem(key); } catch { return null; }
}
function safeSet(store, key, value) {
  try { store.setItem(key, value); } catch { /* storage unavailable */ }
}

export function getApiKey() {
  return safeGet(sessionStorage, LS.apiKey) || safeGet(localStorage, LS.apiKey) || "";
}

export function getPreferredInstance() {
  return safeGet(localStorage, LS.preferred) || "";
}

export function setPreferredInstance(url) {
  if (url) safeSet(localStorage, LS.preferred, url.replace(/\/+$/, ""));
  else try { localStorage.removeItem(LS.preferred); } catch { /* ignore */ }
}

async function fetchJSON(url, { timeout = TIMEOUT_MS, signal } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  const onAbort = () => ctrl.abort();
  signal?.addEventListener("abort", onAbort);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    const text = await res.text();
    let data;
    try { data = JSON.parse(text); } catch { throw new Error(`Bad response (${res.status})`); }
    if (!res.ok || (data && typeof data === "object" && !Array.isArray(data) && data.error && !data.items)) {
      throw new Error(data?.error?.message || data?.error || data?.message || `HTTP ${res.status}`);
    }
    return data;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}

// ---------- instance discovery ----------

let discovery = null;

async function discover() {
  const cached = (() => {
    try { return JSON.parse(safeGet(localStorage, LS.instances) || "null"); } catch { return null; }
  })();
  if (cached && Date.now() - cached.at < DISCOVERY_TTL && cached.list?.length) return cached.list;

  const found = [];
  const jobs = [
    fetchJSON("https://api.invidious.io/instances.json?sort_by=health", { timeout: 6000 })
      .then((rows) => {
        for (const [, info] of rows) {
          if (info?.type === "https" && info.api && info.cors && info.uri) {
            found.push({ type: "invidious", url: info.uri.replace(/\/+$/, "") });
          }
        }
      }),
    fetchJSON("https://piped-instances.kavin.rocks/", { timeout: 6000 })
      .then((rows) => {
        for (const row of rows) {
          if (row?.api_url && (row.uptime_24h ?? 100) > 80) {
            found.push({ type: "piped", url: row.api_url.replace(/\/+$/, "") });
          }
        }
      }),
  ];
  await Promise.allSettled(jobs);
  if (found.length) {
    safeSet(localStorage, LS.instances, JSON.stringify({ at: Date.now(), list: found }));
  }
  return found;
}

async function instanceList(kind = "") {
  discovery ??= discover().catch(() => []);
  // Don't wait long for discovery on first use: seeds are good enough.
  const discovered = await Promise.race([
    discovery,
    new Promise((r) => setTimeout(() => r(null), 1500)),
  ]) || [];

  const seen = new Set();
  const list = [];
  const push = (inst) => {
    if (!inst?.url || seen.has(inst.url)) return;
    seen.add(inst.url);
    list.push(inst);
  };

  const preferred = getPreferredInstance();
  if (preferred) {
    const known = [...SEED, ...discovered].find((i) => i.url === preferred);
    push(known || { type: /piped/i.test(preferred) ? "piped" : "invidious", url: preferred });
  }
  const lastGood = safeGet(localStorage, "litetube-last-good");
  if (lastGood) {
    const known = [...SEED, ...discovered].find((i) => i.url === lastGood);
    if (known) push(known);
  }
  // Interleave so one dead family doesn't stall everything.
  for (const inst of [...SEED, ...discovered]) push(inst);

  const now = Date.now();
  return list.sort((a, b) => {
    const ha = (health.get(`${kind}|${a.url}`)?.until || 0) > now ? 1 : 0;
    const hb = (health.get(`${kind}|${b.url}`)?.until || 0) > now ? 1 : 0;
    return ha - hb;
  });
}

// Health is tracked per operation: an instance with broken comments can
// still be the best choice for search.
function markBad(kind, url) {
  const key = `${kind}|${url}`;
  const h = health.get(key) || { fails: 0 };
  h.fails += 1;
  h.until = Date.now() + Math.min(30, 2 ** h.fails) * 60 * 1000;
  health.set(key, h);
}

function markGood(kind, url) {
  health.delete(`${kind}|${url}`);
  if (["s", "t", "v"].includes(kind)) safeSet(localStorage, "litetube-last-good", url);
}

export let activeInstance = "";

// Runs `op[type](instance)` across instances until one succeeds.
async function run(op, { cacheKey, signal, maxTries = 6, cursor = null } = {}) {
  const kind = cacheKey?.split(":")[0] || "";
  if (cacheKey) {
    const hit = memo.get(cacheKey);
    if (hit && Date.now() - hit.at < CACHE_TTL) return hit.value;
  }
  let list = (await instanceList(kind)).filter((i) => op[i.type]);
  // Pagination cursors only make sense on the server that issued them.
  if (cursor?.via) list = list.filter((i) => i.url === cursor.via);
  let lastError = new Error("No servers available");
  let tries = 0;
  for (const inst of list) {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    if (tries++ >= maxTries) break;
    try {
      const value = await op[inst.type](inst.url, signal);
      if (value?.next) value.next.via = inst.url;
      markGood(kind, inst.url);
      activeInstance = inst.url;
      if (cacheKey) memo.set(cacheKey, { at: Date.now(), value });
      return value;
    } catch (err) {
      if (err?.name === "AbortError" && signal?.aborted) throw err;
      lastError = err;
      markBad(kind, inst.url);
    }
  }
  if (op.youtube && getApiKey()) {
    const value = await op.youtube(getApiKey(), signal);
    if (cacheKey) memo.set(cacheKey, { at: Date.now(), value });
    return value;
  }
  throw lastError;
}

// ---------- normalizers ----------

const idFromUrl = (u = "") => u.match(/[?&]v=([\w-]{11})/)?.[1] || u.match(/\/([\w-]{11})(?:$|[?#])/)?.[1] || "";
const channelFromUrl = (u = "") => u.match(/\/channel\/([\w-]+)/)?.[1] || "";

function bestThumb(list = []) {
  if (!Array.isArray(list) || !list.length) return "";
  const sorted = [...list].sort((a, b) => (b.width || 0) - (a.width || 0));
  const url = (sorted.find((t) => (t.width || 0) <= 200) || sorted[sorted.length - 1]).url || "";
  return url.startsWith("//") ? `https:${url}` : url;
}

function invVideo(v) {
  // Some instances return placeholder dates ("0 seconds ago") for trending.
  const bogusDate = /^0 seconds/.test(v.publishedText || "");
  return {
    id: v.videoId,
    title: v.title || "Untitled video",
    channel: v.author || "",
    channelId: v.authorId || channelFromUrl(v.authorUrl),
    duration: v.lengthSeconds || 0,
    views: v.viewCount ?? parseCount(v.viewCountText),
    published: v.published && !bogusDate ? v.published * 1000 : 0,
    publishedText: bogusDate ? "" : v.publishedText || "",
    live: !!v.liveNow,
    upcoming: !!v.isUpcoming,
  };
}

function pipedVideo(v) {
  return {
    id: idFromUrl(v.url),
    title: v.title || "Untitled video",
    channel: v.uploaderName || v.uploader || "",
    channelId: channelFromUrl(v.uploaderUrl),
    channelAvatar: v.uploaderAvatar || "",
    duration: v.duration > 0 ? v.duration : 0,
    views: v.views ?? 0,
    published: v.uploaded > 0 ? v.uploaded : 0,
    publishedText: v.uploadedDate || "",
    live: v.duration === -1,
    short: !!v.isShort,
  };
}

function parseCount(text = "") {
  const m = String(text).replace(/,/g, "").match(/([\d.]+)\s*([KMB])?/i);
  if (!m) return 0;
  const mult = { K: 1e3, M: 1e6, B: 1e9 }[m[2]?.toUpperCase()] || 1;
  return Math.round(parseFloat(m[1]) * mult);
}

function isoDuration(iso = "") {
  const m = iso.match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return 0;
  return (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0);
}

const onlyVideos = (items) => items.filter((v) => v.id);

// ---------- public operations ----------

const SORTS = { relevance: "relevance", date: "upload_date", views: "view_count", rating: "rating" };

export function search(query, { page = 1, cursor = null, sort = "relevance", signal } = {}) {
  return run({
    invidious: async (base, sig) => {
      const url = new URL(`${base}/api/v1/search`);
      url.search = new URLSearchParams({ q: query, type: "video", page: String(page), sort: SORTS[sort] || "relevance" });
      const data = await fetchJSON(url, { signal: sig });
      if (!Array.isArray(data)) throw new Error("Bad search response");
      return { items: onlyVideos(data.filter((v) => v.type === "video").map(invVideo)), next: data.length ? { page: page + 1 } : null };
    },
    piped: async (base, sig) => {
      const filter = "videos";
      const data = cursor?.nextpage
        ? await fetchJSON(`${base}/nextpage/search?${new URLSearchParams({ nextpage: cursor.nextpage, q: query, filter })}`, { signal: sig })
        : await fetchJSON(`${base}/search?${new URLSearchParams({ q: query, filter })}`, { signal: sig });
      let items = onlyVideos((data.items || []).filter((v) => v.type === "stream").map(pipedVideo));
      if (sort === "date") items.sort((a, b) => b.published - a.published);
      if (sort === "views") items.sort((a, b) => b.views - a.views);
      return { items, next: data.nextpage ? { page: page + 1, nextpage: data.nextpage } : null };
    },
    youtube: async (key, sig) => {
      const url = new URL("https://www.googleapis.com/youtube/v3/search");
      url.search = new URLSearchParams({
        part: "snippet", type: "video", maxResults: "24", q: query, key,
        order: { date: "date", views: "viewCount", rating: "rating" }[sort] || "relevance",
        ...(cursor?.pageToken ? { pageToken: cursor.pageToken } : {}),
      });
      const data = await fetchJSON(url, { signal: sig });
      return {
        items: onlyVideos((data.items || []).map((i) => ({
          id: i.id?.videoId, title: decodeEntities(i.snippet?.title), channel: i.snippet?.channelTitle,
          channelId: i.snippet?.channelId, published: Date.parse(i.snippet?.publishedAt) || 0,
        }))),
        next: data.nextPageToken ? { page: page + 1, pageToken: data.nextPageToken } : null,
      };
    },
  }, { cacheKey: `s:${query}:${sort}:${page}`, signal, cursor });
}

export function suggestions(query, { signal } = {}) {
  return run({
    invidious: async (base, sig) => (await fetchJSON(`${base}/api/v1/search/suggestions?q=${encodeURIComponent(query)}`, { signal: sig, timeout: 3000 })).suggestions || [],
    piped: async (base, sig) => {
      const data = await fetchJSON(`${base}/suggestions?query=${encodeURIComponent(query)}`, { signal: sig, timeout: 3000 });
      return Array.isArray(data) ? data : [];
    },
  }, { cacheKey: `q:${query}`, signal, maxTries: 2 });
}

export function trending(region = "US", { signal } = {}) {
  return run({
    invidious: async (base, sig) => {
      let data = await fetchJSON(`${base}/api/v1/trending?region=${region}`, { signal: sig }).catch(() => null);
      if (!Array.isArray(data) || !data.length) data = await fetchJSON(`${base}/api/v1/popular`, { signal: sig });
      const items = onlyVideos(data.map(invVideo));
      if (!items.length) throw new Error("Empty trending");
      return items;
    },
    piped: async (base, sig) => {
      const data = await fetchJSON(`${base}/trending?region=${region}`, { signal: sig });
      const items = onlyVideos((Array.isArray(data) ? data : []).map(pipedVideo));
      if (!items.length) throw new Error("Empty trending");
      return items;
    },
    youtube: async (key, sig) => {
      const data = await fetchJSON(`https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,statistics&chart=mostPopular&maxResults=24&regionCode=${region}&key=${encodeURIComponent(key)}`, { signal: sig });
      return (data.items || []).map((i) => ({
        id: i.id, title: i.snippet?.title, channel: i.snippet?.channelTitle, channelId: i.snippet?.channelId,
        duration: isoDuration(i.contentDetails?.duration), views: +i.statistics?.viewCount || 0,
        published: Date.parse(i.snippet?.publishedAt) || 0,
      }));
    },
  }, { cacheKey: `t:${region}`, signal });
}

export function video(id, { signal } = {}) {
  return run({
    invidious: async (base, sig) => {
      const v = await fetchJSON(`${base}/api/v1/videos/${id}`, { signal: sig });
      return {
        ...invVideo(v),
        description: v.description || "",
        likes: v.likeCount || 0,
        channelAvatar: bestThumb(v.authorThumbnails),
        subscribers: v.subCountText || "",
        related: onlyVideos((v.recommendedVideos || []).map(invVideo)),
      };
    },
    piped: async (base, sig) => {
      const v = await fetchJSON(`${base}/streams/${id}`, { signal: sig });
      return {
        id,
        title: v.title,
        channel: v.uploader,
        channelId: channelFromUrl(v.uploaderUrl),
        channelAvatar: v.uploaderAvatar || "",
        duration: v.duration || 0,
        views: v.views || 0,
        likes: v.likes > 0 ? v.likes : 0,
        published: Date.parse(v.uploadDate) || 0,
        description: htmlToText(v.description || ""),
        subscribers: v.uploaderSubscriberCount > 0 ? `${compact(v.uploaderSubscriberCount)} subscribers` : "",
        live: !!v.livestream,
        related: onlyVideos((v.relatedStreams || []).filter((r) => r.type === "stream").map(pipedVideo)),
      };
    },
  }, { cacheKey: `v:${id}`, signal, maxTries: 4 });
}

export async function oembed(id) {
  // Minimal title/channel fallback when every video backend is down.
  const data = await fetchJSON(`https://noembed.com/embed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`, { timeout: 5000 });
  if (data.error) throw new Error(data.error);
  return { id, title: data.title, channel: data.author_name, channelId: channelFromUrl(data.author_url) };
}

export function comments(id, { cursor = null, signal } = {}) {
  return run({
    invidious: async (base, sig) => {
      const url = `${base}/api/v1/comments/${id}${cursor?.continuation ? `?continuation=${encodeURIComponent(cursor.continuation)}` : ""}`;
      const data = await fetchJSON(url, { signal: sig });
      return {
        items: (data.comments || []).map((c) => ({
          author: c.author, text: c.content || "", likes: c.likeCount || 0, when: c.publishedText || "",
          avatar: bestThumb(c.authorThumbnails), pinned: !!c.isPinned,
        })),
        next: data.continuation ? { continuation: data.continuation } : null,
      };
    },
    piped: async (base, sig) => {
      const data = cursor?.nextpage
        ? await fetchJSON(`${base}/nextpage/comments/${id}?nextpage=${encodeURIComponent(cursor.nextpage)}`, { signal: sig })
        : await fetchJSON(`${base}/comments/${id}`, { signal: sig });
      if (data.disabled) return { items: [], next: null, disabled: true };
      return {
        items: (data.comments || []).map((c) => ({
          author: c.author, text: htmlToText(c.commentText || ""), likes: c.likeCount || 0,
          when: c.commentedTime || "", avatar: c.thumbnail || "", pinned: !!c.pinned,
        })),
        next: data.nextpage ? { nextpage: data.nextpage } : null,
      };
    },
  }, { cacheKey: `c:${id}:${JSON.stringify(cursor)}`, signal, maxTries: 4, cursor });
}

export function channel(id, { cursor = null, signal } = {}) {
  return run({
    invidious: async (base, sig) => {
      const [vids, info] = await Promise.all([
        fetchJSON(`${base}/api/v1/channels/${id}/videos${cursor?.continuation ? `?continuation=${encodeURIComponent(cursor.continuation)}` : ""}`, { signal: sig }),
        cursor ? {} : fetchJSON(`${base}/api/v1/channels/${id}`, { signal: sig }).catch(() => ({})),
      ]);
      const items = onlyVideos((vids.videos || []).map(invVideo));
      if (!cursor && !items.length) throw new Error("Empty channel");
      return {
        name: info.author || items[0]?.channel || "",
        avatar: bestThumb(info.authorThumbnails),
        subscribers: info.subCount ? `${compact(info.subCount)} subscribers` : "",
        description: info.description || "",
        items,
        next: vids.continuation ? { continuation: vids.continuation } : null,
      };
    },
    piped: async (base, sig) => {
      const data = cursor?.nextpage
        ? await fetchJSON(`${base}/nextpage/channel/${id}?nextpage=${encodeURIComponent(cursor.nextpage)}`, { signal: sig })
        : await fetchJSON(`${base}/channel/${id}`, { signal: sig });
      return {
        name: data.name || "",
        avatar: data.avatarUrl || "",
        subscribers: data.subscriberCount > 0 ? `${compact(data.subscriberCount)} subscribers` : "",
        description: data.description || "",
        items: (() => {
          const items = onlyVideos((data.relatedStreams || []).map(pipedVideo));
          if (!cursor && !items.length) throw new Error("Empty channel");
          return items;
        })(),
        next: data.nextpage ? { nextpage: data.nextpage } : null,
      };
    },
  }, { cacheKey: `ch:${id}:${JSON.stringify(cursor)}`, signal, cursor });
}

// Quick health check of one instance, used by Settings.
export async function testInstance(url) {
  const base = url.replace(/\/+$/, "");
  const started = performance.now();
  try {
    await fetchJSON(`${base}/api/v1/search/suggestions?q=test`, { timeout: 6000 });
    return { ok: true, type: "invidious", ms: Math.round(performance.now() - started) };
  } catch { /* try piped */ }
  try {
    await fetchJSON(`${base}/suggestions?query=test`, { timeout: 6000 });
    return { ok: true, type: "piped", ms: Math.round(performance.now() - started) };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

export async function knownInstances() {
  return instanceList();
}

// ---------- small helpers shared with the UI ----------

export function compact(n) {
  if (!n) return "0";
  return new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(n);
}

function htmlToText(html) {
  const doc = new DOMParser().parseFromString(html.replace(/<br\s*\/?>/gi, "\n"), "text/html");
  return doc.body.textContent || "";
}

function decodeEntities(text = "") {
  return htmlToText(text);
}
