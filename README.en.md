<p align="center">
  <img src="assets/icon.png" width="128" alt="Mori Logo">
</p>

<h1 align="center">Mori</h1>
<p align="center"><em><strong>Save anything, from anywhere.</strong></em></p>
<p align="center"><a href="README.md">简体中文</a> · <strong>English</strong></p>

<p align="center">
  <img src="https://img.shields.io/badge/Version-v4.9.0-brown?style=flat-square" alt="Version">
  <img src="https://img.shields.io/badge/Scraper%20Core-v22-teal?style=flat-square" alt="Scraper Core">
  <img src="https://img.shields.io/badge/iOS-16%2B%20Native%20Swift-0A84FF?style=flat-square&logo=swift&logoColor=white" alt="iOS Native Swift">
  <a href="https://github.com/uclort/Mori/releases"><img src="https://img.shields.io/github/downloads/uclort/Mori/total?style=flat-square&color=blue" alt="Downloads"></a>
  <img src="https://img.shields.io/badge/License-GPL--3.0-blue?style=flat-square" alt="License">
</p>

<div align="center">

Native Swift iOS fork of [coflyn/Mori](https://github.com/coflyn/Mori) — save videos, photos, and music from **18 platforms** without watermarks, accounts, or tracking.

> **Branch & Release Note:** This repository's default branch is **`custom/features`**. Both this README and all **`Mori-Swift`** releases are built directly from `custom/features`, while `main` remains untouched to track upstream. App version numbers stay aligned with upstream (`v4.9.0`), and the `Mori-Swift` name is used solely for Release packaging (`Mori-Swift-v<version>-iOS-Unsigned.ipa`); the installed iOS app keeps its name **`Mori`**.

</div>

---

## Table of Contents

1. [Overview & Native Architecture](#overview--native-architecture)
2. [Features & Tech Stack](#features--tech-stack)
3. [Supported Platforms](#supported-platforms)
4. [Download & Installation](#download--installation)
5. [Building from Source](#building-from-source)
6. [Upstream Sync & OTA Engine](#upstream-sync--ota-engine)
7. [Disclaimer & License](#disclaimer--license)

---

## Overview & Native Architecture

Instead of wrapping the upstream Capacitor + WebView interface, this branch rewrites the entire iOS application natively in **Swift** (SwiftUI + UIKit + Apple system frameworks) while keeping full compatibility with upstream's shared scraper core:

- **Shared Scraper Core (OTA-ready)**: All 18 platform scrapers and the unified link resolver remain in `public/js/scrapers/bundle.js` (currently **Core v22**, synced with upstream `coflyn/Mori`).
- **Hidden JS Runtime, Native Networking**: The bundle runs inside a 1×1 invisible `WKWebView` purely as a JavaScript runtime (`DOMParser`, `URL`, timers). Every HTTP request is bridged through a `CapacitorHttp`-compatible layer to native `URLSession` (`ios/Mori/Engine/EngineHTTP.swift`), so upstream scraper updates work out of the box without modification.
- **Native Everything Else**: UI, downloads, HLS audio merging, photo browsing, video playback, PDF export, Photos/Files storage, Face ID / passcode lock, and localization are all native Swift.

---

## Features & Tech Stack

| Area | Implementation |
| :--- | :--- |
| **UI & Navigation** | SwiftUI (`Home`, `Gallery`, `History`, `Settings` tabs), system light/dark appearance |
| **Networking** | `URLSession` with shared cookies, redirect cookie collection, configurable timeout & User-Agent, header spoofing, optional SSL bypass |
| **Download Manager** | Native `URLSession` downloads with live progress/speed, concurrency limit (1–20), cancel/retry, duplicate link skip, background completion notifications, and native HLS (`.m3u8`) segment merging |
| **Storage** | Save to **Files** (`On My iPhone › Mori`), **Photos** (PhotoKit, auto-converts WebP to JPEG), or both; platform subfolders, filename templates, and clean filename mode |
| **Image Loading** | [Kingfisher](https://github.com/onevcat/Kingfisher) with CDN Referer/Origin headers, downsampling, memory + disk cache, weserv fallback, and one-tap cache cleanup |
| **Photo Browser** | [JXPhotoBrowser](https://github.com/JiongXing/PhotoBrowser) with custom UIKit zoom-in / zoom-out transitions anchored to the tapped grid thumbnail, pinch-zoom, pull-to-dismiss, and in-viewer download |
| **Video & File Preview** | Native `AVPlayerViewController` (with CDN headers for streaming previews) and `QLPreviewController` (audio / PDF) |
| **Gallery & History** | Built-in Gallery with filter, search, and multi-select batch save/share/delete; History with search, re-analyze, title rename, copy caption, and multi-delete |
| **PDF Export** | Native `UIGraphicsPDFRenderer` for exporting multi-photo posts as PDF |
| **Batch Mode** | Paste or enter one URL per line to auto-enter batch mode with per-item selection, automatic Server 2 fallback, and retry failed |
| **Clipboard & Deep Link** | System `PasteButton` (no permission nag), clipboard URL detection, and `mori://analyze?url=<link>` URL scheme |
| **Privacy** | Incognito mode (no history recorded) and Face ID / device passcode lock (`LocalAuthentication`) |
| **Scraper Engine** | View active core version, check & install OTA updates from upstream, or reset to the bundled core |
| **Localization** | Simplified Chinese & English (`zh-Hans`, `en`) |

> **Storage layout compatibility**: Downloads are saved under `Documents/Download/Mori/<Platform>` and `Documents/Music/Mori/<Platform>`, matching the legacy Capacitor build so existing files remain visible in Gallery and the Files app.

---

## Supported Platforms

18 platforms powered by upstream **Scraper Core v22**:

| Platform | Highlights |
| :--- | :--- |
| **TikTok** | No-watermark video (HD / 1080p), MP3, photo slideshows & live photos (Server 1: TikTokIO / Server 2: TikDownloader) |
| **Douyin** | Short-link resolving (`v.douyin.com`), watermark-free videos & photo slides |
| **Instagram** | Reels, posts, carousels, photos (Server 1: InDown / Server 2: FastDL) + direct proxy links (`kkinstagram`, etc.) |
| **YouTube** | Multi-resolution MP4, MP3, Shorts & playlists (Server 1: YTMP3.gg / Server 2: YTMP3.gl) |
| **X / Twitter** | HD videos, GIFs & photos (Server 1: TVD / Server 2: SaveTWT) + direct proxy links (`fxtwitter`, `vxtwitter`, `fixupx`, `fixvx`) |
| **Spotify** | Tracks, albums & playlists (Server 1: SpotiDown / Server 2: SoundLoaders) + `spoti.fi` |
| **Apple Music** | Single tracks & albums with padded track numbering |
| **Pinterest** | Videos, GIFs & high-resolution pins (`pinterest.com`, `pin.it`) |
| **Facebook** | Reels, videos up to 1080p (via SnapSave render) & posts (`facebook.com`, `fb.watch`, `fb.com`) |
| **RedNote (Xiaohongshu)** | Videos & multi-photo notes (`xiaohongshu.com`, `rednote.com`, `xhslink.com`) |
| **Bilibili** | Videos & multi-part episodes (`?p=`), `b23.tv` / `bili.im` / `bilibili.tv` |
| **Threads** | Videos & image posts (`threads.net`, `threads.com`) |
| **Bandcamp** | Direct track & album audio extraction |
| **Pixiv** | Original-resolution illustrations & multi-page artworks |
| **Reddit** | Direct Reddit embed extraction up to 1080p & galleries (RapidSave fallback) |
| **TeraBox** | Shared files & folders across TeraBox mirror domains |
| **SoundCloud** | Short links (`on.soundcloud.com`), progressive MP3 & native HLS audio merge |
| **Weibo** | Posts, multi-photo galleries, retweets & Weibo TV videos |

---

## Download & Installation

Pre-built unsigned IPAs are published on [**GitHub Releases**](https://github.com/uclort/Mori/releases) from the `custom/features` branch:

- **Release tag**: Pure version number `<version>` without a `v` prefix (e.g. `4.9.0`, avoiding collisions with upstream `v<version>` tags)
- **Artifact naming**: `Mori-Swift-v<version>-iOS-Unsigned.ipa` (e.g. `Mori-Swift-v4.9.0-iOS-Unsigned.ipa`)
- **Minimum requirement**: iOS 16.0+
- **Installation**: Sideload with [AltStore](https://altstore.io/), [SideStore](https://sidestore.io/), [TrollStore](https://github.com/opa334/TrollStore), or any signing tool of your choice.

---

## Building from Source

Requirements: macOS with Xcode (iOS 16+ SDK). Optional: [XcodeGen](https://github.com/yonaskolb/XcodeGen) if you modify `ios/project.yml`.

```bash
# Clone the custom/features branch (default branch of this fork)
git clone https://github.com/uclort/Mori.git
cd Mori

# Optional: regenerate Mori.xcodeproj after editing ios/project.yml
brew install xcodegen
cd ios && xcodegen generate && cd ..

# Open in Xcode to run on a simulator or device
open ios/Mori.xcodeproj

# Build an unsigned IPA → dist/Mori-Swift-v<version>-iOS-Unsigned.ipa
npm run build:ios:ipa
# Equivalent to: bash ios/build-ipa.sh
```

GitHub Actions (`.github/workflows/build-mobile.yml`) automatically builds and attaches `Mori-Swift-v<version>-iOS-Unsigned.ipa` when a `<version>` tag (e.g. `4.9.0`) is pushed on this repository.

---

## Upstream Sync & OTA Engine

- **Version policy**: App version (`MARKETING_VERSION` in `ios/project.yml` and `package.json`) mirrors upstream `coflyn/Mori` (currently `4.9.0`).
- **OTA updates**: In **Settings → Engine → Check for engine update**, the app fetches the latest `public/scrapers-version.json` and `public/js/scrapers/bundle.js` directly from upstream `coflyn/Mori` so scraper fixes apply immediately without reinstalling.
- **Branch layout**:
  - `custom/features` *(default)*: Native Swift iOS app, README, and `Mori-Swift` Releases.
  - `main`: Kept untouched to track upstream.

---

## Disclaimer & License

- **Credits**: Original project and shared scraper engines by [coflyn](https://github.com/coflyn/Mori) and contributors.
- **Disclaimer**: Mori is intended for personal and lawful use only. Please respect copyright laws and the terms of service of each platform, and only download content you have the right to save.
- **License**: Free software licensed under the [GNU General Public License v3.0](LICENSE).
