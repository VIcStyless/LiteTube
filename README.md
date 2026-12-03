# LiteTube

<p align="center">
  <img src="assets/litetube-logo.svg" width="360" alt="LiteTube — YouTube, lighter">
</p>

<p align="center"><strong>A lighter, low-overhead way to browse and play YouTube videos.</strong></p>

<p align="center">
  <a href="https://vicstyless.github.io/LiteTube/">Open LiteTube</a> ·
  <a href="https://github.com/VIcStyless/LiteTube/issues">Report a bug</a>
</p>

LiteTube is a lightweight YouTube video browser built with plain HTML, CSS, and JavaScript.

> LiteTube is independent and is not affiliated with YouTube or Google.

## Features

- Fast, framework-free interface
- YouTube Data API search
- Embedded YouTube playback
- Direct playback from video URLs or 11-character IDs
- Browser-local watch later and history
- Lazy-loaded thumbnails
- Responsive desktop and mobile layout
- No analytics or third-party UI dependencies

## Try LiteTube

Visit <https://vicstyless.github.io/LiteTube/>.

Without an API key, you can still paste a YouTube video URL or video ID into the search box and play it.

## API key setup

1. Create a Google Cloud project.
2. Enable **YouTube Data API v3**.
3. Create and restrict an API key.
4. Open LiteTube and select the gear icon.
5. Paste the key and save it.

Restrict browser keys to the YouTube Data API and your approved domains. Never commit a private or unrestricted key. API search is subject to Google quota limits.

## Run locally

```sh
python3 -m http.server 8000
```

Open <http://localhost:8000>.

## GitHub Pages

Enable Pages in **Settings → Pages**:

1. Set **Build and deployment → Source** to **GitHub Actions**.
2. Commit `.github/workflows/pages.yml`.
3. Open the **Actions** tab and run **Deploy LiteTube to GitHub Pages**.
4. Your site will be available at:
   `https://vicstyless.github.io/LiteTube/`

## Releases

Push a version tag to create a release:

```sh
git tag v1.0.0
git push origin v1.0.0
```

This is handled automatically by `.github/workflows/release.yml`.

## Project files

- `index.html` — page layout
- `styles.css` — responsive styles
- `app.js` — search, playback, and local lists
- `assets/litetube-logo.svg` — logo and favicon
- `.github/workflows/pages.yml` — Pages deployment
- `.github/workflows/release.yml` — release automation
