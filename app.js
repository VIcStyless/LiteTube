const STORAGE = {
  key: "litetube-api-key",
  remember: "litetube-remember-key",
  later: "litetube-watch-later",
  history: "litetube-history"
};

const $ = (selector) => document.querySelector(selector);

const results = $("#results");
const message = $("#message");
const searchInput = $("#search-input");

let currentVideo = null;
let activeView = "home";
let videos = [];

function readList(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function getApiKey() {
  return sessionStorage.getItem(STORAGE.key)
    || localStorage.getItem(STORAGE.key)
    || "";
}

function setMessage(text) {
  message.textContent = text;
  message.hidden = !text;
}

function videoIdFromText(text) {
  const value = text.trim();

  if (/^[\w-]{11}$/.test(value)) {
    return value;
  }

  try {
    const url = new URL(value);
    let id = "";

    if (url.hostname === "youtu.be" || url.hostname.endsWith(".youtu.be")) {
      id = url.pathname.split("/").filter(Boolean)[0] || "";
    } else if (
      url.hostname.endsWith("youtube.com")
      || url.hostname.endsWith("youtube-nocookie.com")
    ) {
      id = url.searchParams.get("v")
        || url.pathname.match(/\/(?:embed|shorts|live)\/([\w-]{11})/)?.[1]
        || "";
    }

    return /^[\w-]{11}$/.test(id) ? id : "";
  } catch {
    return "";
  }
}

function formatDate(value) {
  if (!value) return "";

  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric"
      });
}

function makeCard(video, showRemove = false) {
  const card = document.createElement("article");
  card.className = "video-card";

  const thumbnail = document.createElement("button");
  thumbnail.type = "button";
  thumbnail.className = "thumbnail";
  thumbnail.setAttribute("aria-label", `Play ${video.title}`);

  const image = document.createElement("img");
  image.loading = "lazy";
  image.decoding = "async";
  image.src = `https://i.ytimg.com/vi/${encodeURIComponent(video.id)}/mqdefault.jpg`;
  image.alt = "";

  image.onerror = () => {
    image.src = `https://i.ytimg.com/vi/${encodeURIComponent(video.id)}/hqdefault.jpg`;
    image.onerror = null;
  };

  thumbnail.append(image);
  thumbnail.addEventListener("click", () => playVideo(video));

  const details = document.createElement("div");
  details.className = "card-details";

  const avatar = document.createElement("div");
  avatar.className = "channel-avatar";
  avatar.setAttribute("aria-hidden", "true");
  avatar.textContent = (video.channel || "Y").slice(0, 1).toUpperCase();

  const copy = document.createElement("div");
  copy.className = "card-copy";

  const title = document.createElement("p");
  title.className = "card-title";
  title.textContent = video.title || "Untitled video";

  const channel = document.createElement("div");
  channel.className = "card-channel";
  channel.textContent = video.channel || "YouTube";

  const date = document.createElement("div");
  date.className = "card-date";
  date.textContent = formatDate(video.publishedAt);

  copy.append(title, channel, date);
  details.append(avatar, copy);

  const actions = document.createElement("div");
  actions.className = "card-actions";

  const action = document.createElement("button");
  action.type = "button";
  action.className = "small-action";

  action.textContent = showRemove
    ? "Remove"
    : readList(STORAGE.later).some((item) => item.id === video.id)
      ? "Saved"
      : "+ Watch later";

  action.addEventListener("click", () => {
    if (showRemove) {
      removeSaved(video.id);
    } else {
      toggleSaved(video);
    }
  });

  actions.append(action);
  card.append(thumbnail, details, actions);

  return card;
}

function renderVideos(items, {
  heading = "Search results",
  empty = "No videos found."
} = {}) {
  results.replaceChildren();
  videos = items;

  $("#results-heading").textContent = heading;
  $("#result-count").textContent = items.length
    ? `${items.length} ${items.length === 1 ? "video" : "videos"}`
    : "";

  if (!items.length) {
    setMessage(empty);
    return;
  }

  setMessage("");

  const fragment = document.createDocumentFragment();

  for (const video of items) {
    fragment.append(makeCard(video, activeView === "watch-later"));
  }

  results.append(fragment);
}

function playVideo(video) {
  currentVideo = video;

  const iframe = document.createElement("iframe");
  iframe.src =
    `https://www.youtube-nocookie.com/embed/${encodeURIComponent(video.id)}`
    + "?autoplay=1&rel=0";
  iframe.title = `YouTube video player: ${video.title || "YouTube video"}`;
  iframe.allow =
    "accelerometer; autoplay; clipboard-write; encrypted-media; "
    + "gyroscope; picture-in-picture; web-share";
  iframe.allowFullscreen = true;
  iframe.referrerPolicy = "strict-origin-when-cross-origin";

  $("#player-wrap").replaceChildren(iframe);
  $("#video-title").textContent = video.title || "YouTube video";
  $("#video-meta").textContent = video.channel || "Playing on YouTube";
  $("#save-current").disabled = false;

  updateSaveButton();

  const history = readList(STORAGE.history)
    .filter((item) => item.id !== video.id);

  history.unshift(video);
  localStorage.setItem(
    STORAGE.history,
    JSON.stringify(history.slice(0, 100))
  );

  if (activeView === "history") {
    renderVideos(
      readList(STORAGE.history),
      {
        heading: "Watch history",
        empty: "Videos you play will appear here."
      }
    );
  }

  document.title = `${video.title || "YouTube video"} — LiteTube`;
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function updateSaveButton() {
  const saved = currentVideo
    && readList(STORAGE.later).some((item) => item.id === currentVideo.id);

  $("#save-current").textContent = saved
    ? "✓ Saved"
    : "＋ Watch later";
}

function toggleSaved(video) {
  let saved = readList(STORAGE.later);
  const exists = saved.some((item) => item.id === video.id);

  saved = exists
    ? saved.filter((item) => item.id !== video.id)
    : [video, ...saved];

  localStorage.setItem(STORAGE.later, JSON.stringify(saved));
  updateSaveButton();

  if (activeView === "watch-later") {
    renderVideos(
      readList(STORAGE.later),
      {
        heading: "Watch later",
        empty: "Your Watch later list is empty."
      }
    );
  } else {
    renderVideos(videos, {
      heading: $("#results-heading").textContent
    });
  }
}

function removeSaved(id) {
  localStorage.setItem(
    STORAGE.later,
    JSON.stringify(readList(STORAGE.later).filter((item) => item.id !== id))
  );

  renderVideos(
    readList(STORAGE.later),
    {
      heading: "Watch later",
      empty: "Your Watch later list is empty."
    }
  );

  updateSaveButton();
}

async function searchYouTube(query) {
  const key = getApiKey();

  if (!key) {
    setMessage(
      "Add a YouTube Data API v3 key in Settings to search. "
      + "You can still paste a YouTube video link or ID to play it."
    );
    $("#settings-dialog").showModal();
    return;
  }

  setMessage("Searching…");
  results.replaceChildren();

  $("#results-heading").textContent = `Results for “${query}”`;

  try {
    const url = new URL("https://www.googleapis.com/youtube/v3/search");

    url.search = new URLSearchParams({
      part: "snippet",
      type: "video",
      maxResults: "18",
      q: query,
      key
    });

    const response = await fetch(url);
    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        data.error?.message || `Search failed (${response.status}).`
      );
    }

    const items = (data.items || [])
      .map((item) => ({
        id: item.id?.videoId,
        title: item.snippet?.title || "Untitled video",
        channel: item.snippet?.channelTitle || "YouTube",
        publishedAt: item.snippet?.publishedAt || ""
      }))
      .filter((item) => item.id);

    activeView = "home";

    document.querySelectorAll(".nav-item").forEach((button) => {
      button.classList.toggle("active", button.dataset.view === "home");
    });

    renderVideos(items, {
      heading: `Results for “${query}”`,
      empty: "No matching videos. Try another search."
    });
  } catch (error) {
    setMessage(
      `${error.message} Check your API key, quota, and YouTube Data API access in Settings.`
    );
    $("#result-count").textContent = "";
  }
}

$("#search-form").addEventListener("submit", (event) => {
  event.preventDefault();

  const query = searchInput.value.trim();
  if (!query) return;

  const id = videoIdFromText(query);

  if (id) {
    playVideo({
      id,
      title: "YouTube video",
      channel: "Playing on YouTube"
    });
    return;
  }

  activeView = "home";
  searchYouTube(query);
});

$("#save-current").addEventListener("click", () => {
  if (currentVideo) {
    toggleSaved(currentVideo);
  }
});

document.querySelectorAll(".nav-item").forEach((button) => {
  button.addEventListener("click", () => {
    activeView = button.dataset.view;

    document.querySelectorAll(".nav-item").forEach((item) => {
      item.classList.toggle("active", item === button);
    });

    if (activeView === "watch-later") {
      renderVideos(
        readList(STORAGE.later),
        {
          heading: "Watch later",
          empty: "Your Watch later list is empty. Save videos to find them here."
        }
      );
    } else if (activeView === "history") {
      renderVideos(
        readList(STORAGE.history),
        {
          heading: "Watch history",
          empty: "Videos you play will appear here."
        }
      );
    } else {
      renderVideos(videos, {
        heading: videos.length ? "Search results" : "Get started",
        empty: "Search YouTube, or paste a video URL into the search box."
      });
    }
  });
});

$("#settings-button").addEventListener("click", () => {
  $("#api-key").value = getApiKey();
  $("#remember-key").checked =
    localStorage.getItem(STORAGE.remember) === "true";
  $("#settings-dialog").showModal();
});

$("#settings-form").addEventListener("submit", (event) => {
  if (event.submitter?.id === "clear-key") return;

  const key = $("#api-key").value.trim();
  const remember = $("#remember-key").checked;

  sessionStorage.removeItem(STORAGE.key);
  localStorage.removeItem(STORAGE.key);
  localStorage.setItem(STORAGE.remember, String(remember));

  if (key) {
    (remember ? localStorage : sessionStorage).setItem(STORAGE.key, key);
  }
});

$("#clear-key").addEventListener("click", () => {
  sessionStorage.removeItem(STORAGE.key);
  localStorage.removeItem(STORAGE.key);
  $("#api-key").value = "";
  setMessage("API key cleared.");
});

if (getApiKey()) {
  $("#message").textContent =
    "Search YouTube, or paste a video URL into the search box.";
}
