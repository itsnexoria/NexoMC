# NexoMC

A fast Minecraft launcher built with Electron.

## Run
```
npm install
npm start
```
Requires Node.js 20+. Java is downloaded automatically on first launch.

## Build an installer
```
npm run dist
```
Output is written to `dist/`.

| Command | Output |
|---|---|
| `npm run dist:win` | `.exe` installer (NSIS) + portable `.exe` |
| `npm run dist:deb` | `.deb` |
| `npm run dist:linux` | `.deb` + `.AppImage` |
| `npm run dist:all` | everything |

- `.deb`: build on Linux/WSL (`sudo apt install fakeroot dpkg`).
- `.exe`: best built on Windows; on Linux it needs `wine` installed.
- No local setup? Push a `v*` tag, `.github/workflows/build.yml` builds both on GitHub.
- Set your real author email/homepage in `package.json`.

## Adding / importing mods and packs
- Exact duplicates (same hash) and `Name (1).jar` copies are skipped.
- Same mod id, newer version: old one is replaced. Older incoming: skipped.
- After adding or importing a warning list shows known conflicts (OptiFine+Sodium...), `breaks`, missing dependencies and leftover duplicates.

## Layout
```
src/
  main/       Electron main process (window, IPC handlers)
  preload/    contextBridge API exposed to the UI as `window.nexo`
  core/       Launcher logic: accounts, Java, loaders, mods, servers, launch
  renderer/   UI (index.html, styles.css, js/ modules and views)
```

## Shortcuts
Ctrl+K command palette, Ctrl+Enter play/stop, Ctrl+1..8 switch tabs.

## Features
Microsoft + offline accounts, Fabric/Quilt/Vanilla, auto Java, FPS mod preset,
Modrinth browser (mods, resource packs, shaders), server list with ping,
profiles (clone/import/export), playtime stats, crash report shortcut.
Modrinth modpack installer, TLauncher/.minecraft importer, health check, graphics presets,
Minecraft news, themes and animated ember background.
Forge support, manual mod/resource pack/shader install (drag and drop), .mrpack export,
crash analysis.

## v0.8 – Glass UI & menu theme
- Glass-style UI (blur, glow, Lucide icons, Space Grotesk + JetBrains Mono fonts), themed to the NexoMC logo.
- **Menu theme**: a resource pack (`src/assets/menu-pack`) auto-installed and enabled per profile (toggle in Settings → Game window & look). Restyles buttons, title logo, panorama, splashes, and menu text.
  It is a resource pack, not a compiled Java mod; deeper menu changes need a real Fabric mod built with JDK + Gradle.
  `pack_format` is a best guess for 1.21.11; adjust `src/assets/menu-pack/pack.mcmeta` if the game flags it.
- Licenses: Space Grotesk and JetBrains Mono (OFL), Lucide icons (ISC) — see `src/renderer/assets/fonts`.

## nexomod override
If the profile has a mod with id `nexomod` (or any jar named *nexomod*), the launcher's menu theme is disabled so your mod controls the menus. A resource pack named *nexomod* is placed above the launcher theme (higher priority).

## v0.10 features
- **Skins & capes** (offline accounts): 3D preview, upload / copy from a username, classic or slim. Applied via a resource pack (default skins) + CustomSkinLoader (auto-installed on Fabric/Quilt/Forge).
- **Profile bundle**: Settings -> Export bundle -> one `.nexopack` (settings, mods, configs, packs); import via the sidebar import button.
- **Mod update checker** (Content -> Mods -> Check updates), **collections**, **shader switcher** with FPS estimates, **conflict auto-disable** (OptiFine vs Sodium/Iris...), **pre-launch auto-tune** (JVM flags + RAM from your CPU/RAM/mod count).
- **Crash viewer** with one-click fixes; **launch-time and FPS history** (FPS is entered by you: Minecraft can't report it); **server favourites** with MOTD, players and ping history.
- **Screenshot gallery** (copy / save / delete), **console** filter + copy, **light mode + accent presets**, **Discord Rich Presence** (needs your own Discord application ID), **system tray** quick launch, **languages** (en, es, pt, fr, de, af + your own `data/lang/<code>.json`).
- If a mod named `nexomod` (or id `hudedit`) is installed, the launcher menu theme steps aside.

## 0.12.0
- Launcher > Java & versions: see/download/remove Java runtimes and Minecraft versions, with disk use.
- Content: Clean duplicates, Check problems, Install missing dependencies.
- Plain-language error messages, smoother animations, skeleton loaders (respects reduced-motion).

## 0.13.0
- World backups: list, restore (current copy saved first) and delete in the Library tab.
- Optional auto-backup before launch (only changed worlds, keeps the last 5 per world); toggle in profile settings.

## 0.13.1
- Fix: "Failed to start due to TypeError ... reading id". The launcher now downloads the Minecraft version info itself (3 retries) before starting.

## 0.13.2
- Fix: resource packs like "Pack 16x" and "Pack 32x" were treated as the same pack by duplicate detection.
- JSON files are written atomically; incomplete downloads are rejected; corrupt loader files are re-fetched; a corrupt profiles.json is kept as profiles.json.corrupt instead of silently lost.
- Launch errors now show the real reason.

## 0.14.0
- First-run wizard: look, account (offline or Microsoft), first profile, import from TLauncher. Re-run from Launcher > About.

## 0.15.0
- Servers: "Join as" a different offline name per server, and "Make a profile for this server" (picks the server version from its ping).
- Friends list on the Play tab with online status (from the player samples your saved servers report).

## 0.16.0
- Speed: cached API requests (2 min, stale fallback offline), lazy rendering of the Content tab, news loads after startup, Minecraft version list cached on disk.
- Reliability: launch race fix. Look: focus rings, hover states, accent glow, nicer empty states.

## 0.16.1
- Fix: Auto-tune preview crashed (function was not exported to the main process).
- Modpack install retries a failed download once and stops cleanly on failure; imported profiles drop custom Java paths.

## 0.17.0 (bug sweep)
- Updating a mod no longer deletes the old file before the new one is verified, and keeps disabled mods disabled.
- Delete/backup reject names like ".." (could remove a whole instance).
- Backups are written atomically; modpack failures clean up fully; client-overrides win over overrides.
- Conflict detection trusts real mod ids (no more false positives like sodium-extra / ArtCanvas).
- Updates only offer release builds; low-RAM fix never raises RAM; renderClouds written quoted.
- Discord RPC finds Snap/Flatpak sockets; old stats entries no longer crash FPS logging; tray relaunch shows hidden window.

## 0.17.1
- Security: imported profiles/bundles drop custom JVM args and Java path.
- Crash helper no longer reports "graphics problem" for every crash; uses the newest of crash report / latest.log.
- Java is extracted to a temp folder first (no half-installed JRE) and downloads are not duplicated.
- Importing saves never merges into an existing world; .bak files are timestamped; cleanDuplicates never drops the enabled copy; faster bulk imports.
- Tray: close-to-tray only when a tray exists; menu no longer shows stale enabled state. Corrupt lang files are skipped individually.

## 17.18 - audit pass
- **Security**: Java (Adoptium SHA-256) and Forge (SHA-1) downloads are now verified; download size cap; archives are listed and refused if they contain `..` or absolute paths before extraction; settings and profile saves are validated; IPC rejects calls that do not come from the launcher UI.
- **Newly reachable features**: world manager (info, rename, duplicate, export, delete, map), data packs, resource-pack order, mod pinning, support bundle + log upload, profile share codes, skin and cape library (incl. Microsoft account upload).
- **Quality of life**: Cancel during launch, "Load more" in Modrinth search, performance mods installed once per version/loader (no network on every launch), local servers stop cleanly when the launcher quits, auto-update from GitHub releases (Settings key `autoUpdate`).
- **Dev**: `npm test`, `npm run check`, `npm run lint`; CI runs on Linux + Windows; tags build Windows/Linux/macOS and publish a release. Add `CSC_LINK` / `CSC_KEY_PASSWORD` repo secrets to sign builds.
- Known: `minecraft-launcher-core` still pulls the deprecated `request` package; `adm-zip` advisories concern `extractAllTo`, which NexoMC never uses (entries are written manually with path checks).
