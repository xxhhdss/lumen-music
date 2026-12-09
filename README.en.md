<div align="center">

<img src="public/icon.png" alt="Lumen Music Logo" width="120" height="120" />

# Lumen Music

**An Apple Music–inspired local lossless desktop music player · Word-by-Word Bilingual Lyrics · Real-Time Spatial Audio DSP · Dynamic Flowing Light & Starfield UI**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Electron](https://img.shields.io/badge/Electron-36-47848F?logo=electron&logoColor=white)](https://www.electronjs.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![CI](https://github.com/xxhhdss/lumen-music/actions/workflows/ci.yml/badge.svg)](https://github.com/xxhhdss/lumen-music/actions/workflows/ci.yml)

[简体中文](README.md) | **English**

</div>

---

## About

**Lumen Music** is a desktop local lossless music player focused on refined visual craft, millisecond-accurate word-by-word bilingual lyrics, real-time spatial sound effects, and ultra-low resource overhead while gaming or multitasking.

---

## Key Features

### 1. Local Lossless Library & Magic-Byte Container Sniffing
- **Multi-Folder Scanning & Live Watching**: Add any number of local music directories with live filesystem watching. Supports `.flac`, `.mp3`, `.wav`, `.m4a`, `.aac`, `.ogg`, `.opus`, and `.aiff`.
- **True Format Sniffing**: Inspects magic bytes in file headers to detect the real audio container (handling mismatched file extensions cleanly) and automatically skips encrypted or corrupted files.
- **Multi-Source Cover Art Enrichment**: Prefers embedded artwork; automatically fetches and caches high-resolution covers from QQ Music, NetEase Cloud Music, and iTunes when missing.
- **Persistent Playback Queue**: Remembers the last played track, full queue order, and exact index across restarts.

### 2. Millisecond Word-by-Word Lyrics & Translation Engine
- **Multi-Source Matching with 4-Layer Guards**: Reads local `.lrc` / `.zh.lrc` and multi-block embedded lyrics (original, Chinese translation, romaji) first; falls back to parallel online matching across **NetEase YRC, native Kugou KRC, QQ Music, and LRCLIB** with title, edition tag (`Live` / `Remix` / `TV Size` / `Inst`), and duration verification.
- **Apple Music Sing–Style Word Reveal**: Smoothly sweeps and reveals lyrics using true millisecond word-level timestamps (`YRC` / `KRC`), with natural vocal-pacing simulation for line-level LRC files.
- **Translations & Romaji**: Preserves human translations and romaji, bridges NetEase `LRC → YRC` translation timelines, and auto-translates missing foreign lyrics with permanent local caching.
- **Latency Compensation & Fine Controls**: Automatically compensates for Web Audio & audio-device output latency (`baseLatency + outputLatency`), and provides per-track offset (`±0.1s / ±0.5s`), global Bluetooth/DAC offset (`±0.05s`), live lyrics font sizing (`16px–44px`), candidate switching, and `.lrc` export.
- **Floating Desktop Lyrics Overlay**: Independent always-on-top transparent lyrics bar with word-by-word karaoke sweep, two-line / single-line layouts, translations & romaji, 6 color presets, drag & edge resize, and **click-through lock mode** that stays smoothly synced even when the main window is minimized to the tray.

### 3. Real-Time Web Audio Spatial DSP & 10-Band EQ
- **9 Built-In Sound Presets**: Lossless Bypass, Dolby Atmos–style Spatial, 360° Surround, 3D Flowing Orbit (8D), Live Concert Hall, Deep Bass+, Clear Vocals, Hi-Fi Reference, and Ethereal Cosmos.
- **Convolution Reverb & Mid/Side Matrix**: 4 synthetic acoustic impulse responses (Cinema Studio, Golden Hall, Livehouse, Cosmic Dome) with smooth 25ms parameter transitions and a dynamic anti-clipping limiter.
- **10-Band Graphic Equalizer**: `32Hz – 16kHz` (`±12 dB`), adjustable live from both the player bar popover and the Settings studio.

### 4. Playlists & Order-Preserving QQ Music Import
- **Custom Multi-Playlists**: Create, rename, and delete playlists; assign tracks to multiple playlists; search within playlists; reorder tracks via full-row drag-and-drop or up/down buttons.
- **QQ Music Playlist Import**: Paste a public QQ Music share link or playlist ID to match against your local library while strictly preserving the original track order.

### 5. Visual Aesthetics, Fullscreen Scaling & Game-Safe Performance
- **Per-Module Glass Material Engine**: Independently customize 5 UI regions (Sidebar, Content Area, Player Bar, Lyrics Panel, Overlays) across Acrylic, Mica, Liquid Glass, Frosted, and Solid styles with opacity, blur radius, saturation, and edge shimmer controls.
- **Album-Reactive Flowing Light & Parallax Starfield**: Extracts dominant album colors to drive Apple Mesh / Aurora / Prism Halo flowing light canvases and a high-DPI starfield with shooting stars, audio reactivity, and custom background image support.
- **Game-Safe Low-Overhead Mode**: Automatically sleeps background canvases and CSS loop animations when the window loses focus (eliminating GPU/DWM contention during gaming). Includes a dedicated Low-Overhead Game Mode, configurable canvas FPS cap (`24 / 30 / 60 FPS`), and an optional "Keep Lyrics Scrolling When Unfocused" mode for dual-monitor setups.
- **Proportional Fullscreen Scaling & Global Zoom**: Automatically scales the entire interface proportionally in fullscreen (`F11`) or maximized windows, plus a global **75%–150%** UI zoom slider (`Ctrl + +` / `Ctrl + -` / `Ctrl + 0`).
- **System Tray & Global Shortcuts**: Minimize-to-tray background playback and fully customizable global media hotkeys.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Desktop Shell | [Electron 36](https://www.electronjs.org/) (custom `lumen-media://` streaming protocol, transparent floating lyrics overlay, single-instance lock, native tray & global shortcuts) |
| Frontend | [React 19](https://react.dev/) + [TypeScript 5.8](https://www.typescriptlang.org/) + [Vite 6](https://vite.dev/) + [Lucide Icons](https://lucide.dev/) |
| Main Process Bundler | [esbuild](https://esbuild.github.io/) |
| Audio Engine | Web Audio API (Mid/Side spatial matrix, ConvolverNode reverb, 3D Panner, 10-band BiquadFilter EQ, DynamicsCompressor limiter) |
| Metadata & Sniffing | [music-metadata](https://github.com/Borewit/music-metadata) + custom magic-byte container sniffer |

---

## Quick Start

### Download Prebuilt Binaries (Recommended)
Download the latest Windows release from [GitHub Releases](https://github.com/xxhhdss/lumen-music/releases/latest) (no Node.js required):
- **`Lumen-Music-*-win-x64-Setup.exe`**: Windows installer (custom install path & desktop shortcut)
- **`Lumen-Music-*-win-x64-portable.zip`**: Portable edition (extract and run `Lumen Music.exe`)

### Build from Source

#### Prerequisites
- [Node.js](https://nodejs.org/) `>= 20` (with `npm`)
- Windows 10 / 11 recommended (full support for window materials, system tray, and standalone `.exe` launcher; the Electron core also runs on macOS / Linux via `npm start`)

#### Installation & Run

```bash
# 1. Clone the repository
git clone https://github.com/xxhhdss/lumen-music.git
cd lumen-music

# 2. Install dependencies
npm install

# 3. Build and launch
npm start
```

#### Development Scripts

```bash
# Development mode with hot reload (Vite + Electron)
npm run dev

# TypeScript type-checking
npm run typecheck

# Build renderer and Electron main process bundles
npm run build

# Package Windows installer (.exe) and portable archive (.zip) into release/
npm run dist:win

# Windows: compile lightweight launcher Lumen Music.exe (uses built-in .NET Framework csc.exe)
npm run build:exe
```

On Windows, after building, you can also launch the player directly via `Lumen Music.exe` or `start.bat` in the project root.

---

## Default Shortcuts

All global shortcuts can be re-recorded or disabled in **Appearance & Settings → Shortcuts & Tray**:

| Action | Default Shortcut |
|---|---|
| Play / Pause | `Ctrl + Alt + Space` |
| Previous Track | `Ctrl + Alt + Left` |
| Next Track | `Ctrl + Alt + Right` |
| Volume Up | `Ctrl + Alt + Up` |
| Volume Down | `Ctrl + Alt + Down` |
| Toggle Mute | `Ctrl + Alt + S` |
| Show / Hide Window | `Ctrl + Alt + B` |
| Toggle Floating Desktop Lyrics | `Ctrl + Alt + D` |
| Lock / Unlock Floating Lyrics Click-Through | `Ctrl + Alt + L` |
| Toggle Fullscreen (In-App) | `F11` / `Esc` |
| UI Zoom (In-App) | `Ctrl + +` / `Ctrl + -` / `Ctrl + 0` |

---

## Project Structure

```text
lumen-music/
├── electron/                    # Electron main process & preload bridge
│   ├── main.ts                  # Window lifecycle, IPC handlers, zoom & fullscreen scaling
│   ├── preload.ts               # Safe contextBridge API exposure
│   └── services/
│       ├── audioSniff.ts           # Magic-byte audio container sniffer & raw embedded lyrics extractor
│       ├── desktopLyricsWindow.ts  # Transparent floating desktop lyrics overlay, drag/resize & click-through
│       ├── enrichmentService.ts    # Background silent cover & lyrics enrichment queue
│       ├── libraryService.ts    # Multi-folder scanner, metadata cache & folder watcher
│       ├── lyricsService.ts     # Multi-source lyrics (YRC/KRC/QQ/LRCLIB) matcher & translator
│       ├── mediaProtocol.ts     # Custom lumen-media:// streaming audio & cover protocol
│       ├── playlistService.ts   # Multi-playlist persistence & order-preserving QQ Music importer
│       ├── settingsStore.ts     # Settings persistence & schema defaults
│       └── trayAndShortcuts.ts  # System tray menu & global shortcut manager
├── src/                         # React renderer process
│   ├── components/              # Player bar, sidebar, flowing-light/starfield canvases, DSP & lyrics popovers
│   ├── context/                 # AppContext / AudioContext(+Time) / LyricsContext
│   ├── styles/                  # Global layout & per-module glass material stylesheets
│   ├── types/                   # Shared TypeScript interfaces
│   ├── utils/                   # Web Audio DSP, color extractor, word-by-word tokenizer, theme presets
│   └── views/                   # Library, Albums, Artists, Playlists, Lyrics Stage, Settings
├── scripts/                     # Build scripts, icon generator & Windows launcher source
├── build/                       # App icon source assets (.ico / .png / master)
└── public/                      # Static renderer assets
```

---

## Disclaimer

- **Lumen Music** is strictly a **local music player**. It does not bundle, host, or download copyrighted audio files.
- Online cover art lookup, lyrics matching, and public playlist metadata parsing are provided solely as convenience utilities for organizing your personal local music library. Please respect the terms of service and copyright laws of all respective platforms.

## License

Released under the [MIT License](LICENSE).

## AI-Generated Notice

> This software—including its architecture, frontend and Electron main-process code, real-time Web Audio DSP pipeline, multi-source lyrics parser, visual shader/canvas effects, and application icon—was **generated by AI** and iteratively refined through human–AI collaboration.
