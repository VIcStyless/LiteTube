# LiteTube

<p align="center">
  <img src="assets/litetube-logo.svg" width="360" alt="LiteTube — YouTube, lighter">
</p>

<p align="center"><strong>A lighter, private way to browse and watch YouTube. No account. No API key. No tracking.</strong></p>

<p align="center">
  <a href="https://vicstyless.github.io/LiteTube/">Open LiteTube</a> ·
  <a href="https://github.com/VIcStyless/LiteTube/issues">Report a bug</a>
</p>

LiteTube is a fast YouTube front end built with plain HTML, CSS and JavaScript: no framework, no build step, no dependencies.

> LiteTube is independent and is not affiliated with YouTube or Google.

## Features

- **Works without an API key.** Search, trending, channels, related videos and comments come from public [Invidious](https://invidious.io) and [Piped](https://github.com/TeamPiped/Piped) servers.
- **Automatic failover.** LiteTube discovers healthy servers, switches when one fails, tracks health per feature and remembers the fastest one.
- **Search** with live suggestions, sorting (relevance, date, views, rating) and infinite scroll.
- **Trending** for your region, which you can change in Settings.
- **Watch page** with description, clickable timestamps, likes, views, related videos and comments.
- **Channels** with their latest videos, plus **local subscriptions** and a private subscription feed.
- **Watch later** and **history**, with resume-where-you-left-off progress bars.
- **Autoplay** of the next related video (optional).
- **Paste any YouTube link** (`watch`, `youtu.be`, `shorts`, `live`, `embed`, `?t=` timestamps, channel URLs) to open it directly.
- **Shareable URLs** (`#/watch?v=…`, `#/search?q=…`, `#/channel/…`) and a working back button.
- **Dark mode** that follows your system, with a manual toggle.
- **Installable PWA** with an offline app shell. It also works as a share target, so you can share a YouTube link from your phone to LiteTube.
- **Keyboard shortcuts**: `/` search, `Shift+N` next video, `W` watch later, `T` theme, `?` help.
- **Backup and restore** of your saved videos, history and subscriptions as JSON.
- Privacy-friendly playback through `youtube-nocookie.com`, and a strict Content Security Policy.
- Responsive layout with skeleton loading, built with accessibility in mind.

All your data (saved videos, history, subscriptions, settings) stays in your browser's `localStorage`.

## Try LiteTube

Visit <https://vicstyless.github.io/LiteTube/>.

## Optional: YouTube Data API key

You don't need one. If every public server is unreachable, LiteTube can fall back to the official YouTube Data API v3 for search and trending. Add a key under **Settings → Advanced**. Restrict the key to the YouTube Data API and your domain.

## Preferred server

LiteTube picks servers automatically. To pin your own (or a self-hosted) Invidious or Piped API instance, open **Settings → Server**, paste its URL and press **Test**. The instance must allow CORS.

## Run locally

```sh
python3 -m http.server 8000
```

Open <http://localhost:8000>.

## GitHub Pages

Enable Pages in **Settings → Pages**, set **Source** to **GitHub Actions**, then push to `main`. The site is deployed by `.github/workflows/pages.yml`.

## Releases

```sh
git tag v2.0.0
git push origin v2.0.0
```

`.github/workflows/release.yml` creates the GitHub release.

## Project files

- `index.html`: page layout
- `styles.css`: responsive light/dark styles
- `js/app.js`: UI, routing, player, lists and settings
- `js/api.js`: keyless data layer (Invidious and Piped with failover)
- `js/theme.js`: applies the saved theme before first paint
- `sw.js`, `manifest.webmanifest`: PWA support
- `assets/`: logo and app icons
