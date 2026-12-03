# LiteTube

LiteTube is a lightweight, static YouTube video browser designed to stay responsive on modest computers. It uses plain HTML, CSS, and JavaScript—no framework, build step, or analytics. Video playback is provided by YouTube's embedded player.

## Run locally

Serve this directory over HTTP (the YouTube API may not work from a `file://` URL). For example:

```sh
python3 -m http.server 8000
```

Then open <http://localhost:8000>.

## Search setup

Search uses the YouTube Data API v3 and requires a Google API key with that API enabled. Create a key in Google Cloud Console, then add it under the gear icon in LiteTube. You can choose session-only storage or remember it on this device. A browser app cannot keep an API key secret: restrict the key to the YouTube Data API and your deployed site's HTTP referrers, and monitor quota usage. Do not commit a private or unrestricted key.

Without a key, paste a YouTube video URL or 11-character video ID into the search box to play it. Saved videos and local watch history also work without search credentials.

## Included

- Lightweight responsive interface and lazy-loaded thumbnails
- YouTube Data API video search
- YouTube embedded playback, including direct video links and IDs
- Local Watch later list and recently played history
- No framework, tracking scripts, or external UI dependencies

This independent project is not affiliated with YouTube or Google. YouTube API terms and embedded-player availability apply. It does not provide YouTube account sign-in, subscriptions, comments, playlists, or other account features; those require supported APIs, OAuth consent, and additional implementation.
