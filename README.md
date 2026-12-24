<div align="center">
  <img src="./assets/icon.png" alt="ReelFlow logo" width="112" height="112" />

  <h1>ReelFlow</h1>
  <p><strong>Your Reels. Your Flow.</strong></p>
  <p>A private, offline Android vertical video player for watching locally downloaded Reels with a seamless swipe-up experience.</p>

  <p>
    <a href="https://github.com/Afnanshaik12/reelflow/releases/latest">
      <img alt="Download APK" src="https://img.shields.io/badge/Download-Android%20APK%20v1.0.0-7C3AED?style=for-the-badge&logo=android&logoColor=white" />
    </a>
  </p>

  <p>
    <img alt="Platform Android" src="https://img.shields.io/badge/Platform-Android-8B5CF6?style=flat-square&logo=android&logoColor=white" />
    <img alt="Expo SDK 58" src="https://img.shields.io/badge/Expo-SDK%2058-080808?style=flat-square&logo=expo&logoColor=white" />
    <img alt="React Native" src="https://img.shields.io/badge/React%20Native-0.88-6D28D9?style=flat-square&logo=react&logoColor=white" />
    <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-6.0-3178C6?style=flat-square&logo=typescript&logoColor=white" />
    <img alt="Offline First" src="https://img.shields.io/badge/100%25%20Offline-Private-34D399?style=flat-square" />
  </p>
</div>

---

## Overview

**ReelFlow** turns any folder of downloaded videos on your Android phone into a clean, distraction-free, full-screen vertical video feed.

### The Problem It Solves

Standard phone gallery apps and file managers are built for browsing static grids—not watching saved Reels. Jumping between clips means constantly opening videos, backing out, finding the next file, and dealing with cluttered controls.

ReelFlow solves that cleanly: pick the local folder where your downloaded videos live, and immediately swipe through them in a smooth vertical flow—**completely offline, with zero accounts, zero uploads, and zero social distractions.**

---

## Features

- **Native Android Folder Selection (SAF)** — Uses a custom native Expo module (`modules/reelflow-saf`) built directly on Android’s `Intent.ACTION_OPEN_DOCUMENT_TREE` and `DocumentsContract` APIs to access local device folders and nested subfolders accurately. No broad storage permissions requested, and no forced cloud storage.
- **Persistent Read-Only Permissions & Diagnostics** — Explicitly acquires persistable `FLAG_GRANT_READ_URI_PERMISSION` access via `takePersistableUriPermission()`, verifies status against `persistedUriPermissions`, and gracefully recovers if access is revoked or a folder is moved. Empty folders show concise scan diagnostics (items scanned, folders checked, permission state, and skipped-file summary).
- **MIME + Extension Video Discovery** — Detects videos using both Android `COLUMN_MIME_TYPE` (`video/*`, `application/mp4`, etc.) and filename/URI extensions, so extensionless or opaque `content://` URIs (e.g., `msf:` Downloads URIs) are discovered reliably.
- **Full-Screen Vertical Reels Feed** — Edge-to-edge portrait playback with `contentFit="cover"`, smooth vertical paging/snapping, auto-play on focus, automatic pause on switch or backgrounding, and seamless looping.
- **Minimal, Distraction-Free Controls** — Tap anywhere to pause or resume with a subtle animated indicator, razor-thin bottom progress bar, tiny corner mute/back/settings buttons, and zero likes, comments, feeds, or social clutter.
- **Performance-Engineered for Large Collections** — Strictly caps live native ExoPlayer decoders to **at most 2** (`activeIndex` playing + `activeIndex + 1` preloading paused). Uses Android `TextureView` with `useExoShutter={false}` for smooth transitions without black shutter flashes, and bounded BFS scanning with natural sorting for large folders.
- **Shuffle & Resume** — Optional Fisher-Yates shuffle (preserving the current video when toggled) and automatic resume from your last watched position.
- **Animated Brand Intro** — Polished ~1.8s ReelFlow launch reveal featuring the geometric Play + flowing ribbon logo and *“Your Reels. Your Flow.”* tagline, coordinated cleanly with the native Android splash screen and played once per cold start.
- **100% Offline & Private** — No accounts, no login, no analytics or tracking, no cloud syncing, and no copying, modifying, or deleting of your original video files.

### Supported Video Formats

`.mp4`, `.mov`, `.mkv`, `.webm`, `.m4v`, `.3gp`, `.3gpp`, `.avi`, `.ts`, `.mts`, `.m2ts`, `.wmv`, `.flv`, `.mpeg`, `.mpg`, `.ogv` (plus any file reporting a `video/*` MIME type; playback depends on the Android device’s built-in hardware/software codecs, and unsupported files display a graceful fallback card instead of crashing).

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Framework | React Native `0.88.2` · Expo SDK `58` |
| Language | TypeScript `6.0` (strict mode) |
| Video Playback | `expo-video` (Media3 / ExoPlayer on Android) |
| File & Folder Access | Native `modules/reelflow-saf` (`DocumentsContract` SAF) + `expo-file-system` fallback |
| Animations | `react-native-reanimated` `4` · `react-native-worklets` |
| Gestures & Lists | `react-native-gesture-handler` · Virtualized `FlatList` |
| Navigation | `@react-navigation/native` · `@react-navigation/native-stack` |
| Graphics & UI | `react-native-svg` · `expo-linear-gradient` · `@expo/vector-icons` |
| Local Persistence | `@react-native-async-storage/async-storage` |
| System Integration | `expo-splash-screen` · `expo-navigation-bar` · `expo-system-ui` · `expo-haptics` |
| Builds & Signing | EAS Build (Android APK & AAB) |

---

## Project Structure

```text
reelflow/
├── App.tsx                         # App entry, navigation stack, SplashIntro coordination
├── app.json                        # Expo config, Android package ID, permissions & plugins
├── eas.json                        # EAS Build profiles (development, preview APK, production AAB)
├── modules/
│   └── reelflow-saf/               # Native Android SAF module (DocumentsContract BFS & read-only persistable permissions)
├── assets/
│   ├── icon.png                    # App icon (1024×1024, geometric Play + flow ribbon)
│   ├── android-icon-foreground.png # Adaptive icon foreground
│   ├── android-icon-background.png # Adaptive icon background (#080808)
│   ├── android-icon-monochrome.png # Android themed monochrome icon
│   ├── splash-icon.png             # Native splash screen logo
│   └── favicon.png                 # Web favicon
└── src/
    ├── components/
    │   ├── ReelFlowLogo.tsx        # Scalable vector logo component
    │   ├── ReelPlayer.tsx          # Isolated ExoPlayer surface (max 2 live decoders)
    │   ├── SplashIntro.tsx         # 1.8s animated launch reveal
    │   ├── VideoProgressBar.tsx    # Reanimated minimal playback progress bar
    │   └── WelcomeScreen.tsx       # First-launch onboarding screen
    ├── context/
    │   └── VideoFeedContext.tsx    # Shared feed state provider
    ├── hooks/
    │   └── useVideoFeed.ts         # Folder lifecycle, scanning, shuffle, resume state
    ├── screens/
    │   ├── HomeScreen.tsx          # Welcome or Collection hub
    │   ├── ReelsScreen.tsx         # Full-screen vertical paging video feed
    │   └── SettingsScreen.tsx      # Change folder, rescan, shuffle, about & version
    ├── services/
    │   ├── StorageService.ts       # Local AsyncStorage persistence (with legacy key fallback)
    │   └── VideoScanner.ts         # Android SAF picker & bounded recursive folder scanner
    ├── theme/
    │   └── colors.ts               # Deep black & electric violet design tokens
    ├── types/
    │   └── video.ts                # TypeScript domain & navigation types
    └── utils/
        └── videoUtils.ts           # URI decoding, filtering, sorting, shuffling helpers
```

---

## Installation (Android APK)

1. Download **`ReelFlow-v1.0.0.apk`** from [GitHub Releases (Latest)](https://github.com/Afnanshaik12/reelflow/releases/latest).
2. On your Android device, open the `.apk` file and allow installation from your browser/file manager if prompted.
3. Launch **ReelFlow**, tap **Select Video Folder**, and choose the folder containing your downloaded Reels.
4. Swipe **up** for the next video, swipe **down** for the previous video, and **tap** to pause or resume.

---

## Development Setup

### Prerequisites

- **Node.js** 20+ (tested on Node 24)
- **npm** 10+
- **Expo CLI** (via `npx expo`)
- **EAS CLI** (`npm install -g eas-cli`) for cloud Android APK builds
- An Android device (or emulator) with a development build — note that native modules like `expo-video` and SAF folder picking work best on a real Android device.

### Setup

```bash
git clone https://github.com/Afnanshaik12/reelflow.git
cd reelflow
npm install
```

### Verification Commands

```bash
# TypeScript typecheck
npx tsc --noEmit

# Expo dependency & config health check
npx expo-doctor

# Verify Android Hermes bundle export
npx expo export --platform android --output-dir /tmp/reelflow-export

# Start Metro dev server
npx expo start
```

> **Note:** If you need to test native Android modules directly on your machine without Expo Go, generate a development build with `eas build --platform android --profile development` (or `npx expo run:android` if you have a local JDK + Android SDK configured).

---

## Building an Android APK

ReelFlow uses **EAS Build** (`eas.json`) with three profiles:

- `development`: Internal development client APK.
- `preview`: Standalone, installable release **APK** (`:app:assembleRelease`) for direct installation on Android devices.
- `production`: Android App Bundle (`.aab`) for Play Store distribution.

To build an installable APK:

```bash
eas login
eas build --platform android --profile preview
```

When the build completes, EAS outputs a direct `.apk` download URL you can install on your phone.

---

## Privacy & Offline Architecture

- **No network calls at runtime:** Once installed, ReelFlow operates entirely offline.
- **No accounts or tracking:** Zero login screens, zero analytics SDKs, zero cloud services.
- **Zero file mutation:** ReelFlow reads videos directly from their original `content://` URIs granted by Android SAF. It never uploads, duplicates, modifies, or deletes your files.
- **Minimal Android permissions:** Broad legacy/media storage permissions (`READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE`, `READ_MEDIA_VIDEO`, `READ_MEDIA_IMAGES`, `READ_MEDIA_AUDIO`, `CAMERA`, `RECORD_AUDIO`) are explicitly blocked in `app.json`.
- **Clean security hygiene:** Signing keystores (`*.jks`, `*.keystore`), `.env*` files, `credentials.json`, build artifacts (`*.apk`, `*.aab`), and `node_modules/` are excluded via `.gitignore`.

---

## Future Development & Updates

### Important: Preserving Update Compatibility

ReelFlow keeps the following identifiers intentionally unchanged so future APKs can install **directly over** existing versions without losing saved folder settings or forcing an uninstall:

- **Android package ID:** `com.saveflow.app` (in `app.json`)
- **EAS project slug & ID:** `saveflow` / `2a867e25-e3c0-4446-a77a-e6850bef856a`
- **EAS remote Android signing keystore:** Managed on Expo’s servers under the project owner account
- **Storage migration:** `StorageService.ts` writes to `@reelflow/*` keys and transparently reads legacy `@saveflow/*` keys if present

> Do **not** change `android.package`, `slug`, or `extra.eas.projectId` unless you intentionally want a brand-new, separate app install.

### Working on ReelFlow in Antigravity

1. Clone this repository locally:
   ```bash
   git clone https://github.com/Afnanshaik12/reelflow.git
   ```
2. Open the cloned `reelflow` folder in **Antigravity**.
3. Run `npm install` to restore dependencies.
4. Make your edits (UI, playback behavior, settings, or new features).
5. Run verification checks before building:
   ```bash
   npx tsc --noEmit && npx expo-doctor
   ```
6. Bump `expo.version` and increment `android.versionCode` in `app.json` (e.g., `1.1.0` and `versionCode: 2`).
7. Build the updated APK:
   ```bash
   eas build --platform android --profile preview
   ```
8. Commit your changes, tag the release (`git tag v1.1.0 && git push origin main --tags`), and attach the downloaded APK to a new **GitHub Release**.

### OTA Updates vs. New APK Builds

**OTA updates (`expo-updates`) are not currently configured** in this repository—there is no update server attached, keeping the app 100% offline-focused with zero background network checks.

If you ever choose to enable Expo EAS Update in the future (`npx expo install expo-updates` + `eas update:configure`), here is what applies:

- **Can ship via OTA update:** Pure JavaScript/TypeScript changes, UI layout/styling tweaks, text/branding copy updates, bug fixes inside existing components, and JS-only asset swaps.
- **Always requires a new APK build:** Adding, removing, or upgrading native libraries (`expo-video`, `expo-file-system`, `react-native-reanimated`, etc.), changing `app.json` native config (permissions, app name, launcher icon, splash screen, package ID), upgrading the Expo SDK, or modifying Android build settings.

---

## License

MIT License — see [LICENSE](./LICENSE) for details.
