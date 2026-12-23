# XO Launcher 1.1.2 — Cinematic Gold & Deep Red

> Windows-first source package for XO Launcher. This ZIP contains the source code and Windows build script; it is not a prebuilt installer.

## Design

- Full-width cinematic interface with no left or right sidebar.
- XO Launcher brand at the upper-left; search and navigation actions at the upper-right.
- The selected game's artwork is shown prominently in the center. Its background artwork fills the app with a dark, blurred cinematic treatment.
- Game selection is deliberate: right-click a game card (or focus it and press Enter/Space). Hovering alone does not select or enlarge a game.
- A horizontal game shelf remains available for browsing.
- Performance Monitoring is fixed to the bottom edge of the window; nothing is placed below it.
- Deep-red and gold visual identity, with subtle/balanced animations, an animation on/off option, and reduced-motion support.

## Features

- New installations default to English; Arabic is available in Settings. Existing saved language preferences are preserved.
- Search across game title, source, launch type, notes, store ID, genre and linked emulator metadata. `Ctrl+K` focuses search.
- Library, favorites, source filters, sort by newest/name/source/last played, genre labels, and per-game custom background artwork.
- Last-played date and launch count for supported launch paths. Playtime is measured for directly spawned processes while XO Launcher remains running; Steam/Epic URI launches and UAC-elevated launches cannot be timed accurately by this implementation.
- Local EXE artwork extraction on Windows when an executable contains an associated icon; otherwise the game can use downloaded or manually selected artwork.
- Edit existing games at any time: change display name, genre, executable path or ROM path, official website, cover artwork, and cinematic background without removing and re-adding the game.
- Optional game website links are restricted to HTTP/HTTPS before opening in the system browser. Image artwork accepts HTTP/HTTPS image URLs or local PNG/JPEG/WEBP image data.
- Add games manually, scan a user-selected folder for candidate EXE files, or discover games from standard Steam/Epic manifest locations. Folder scan asks for review before import and does not execute or move files.
- Launch local executables, Steam/Epic URI entries, external launchers, and user-configured emulator profiles.
- Emulator help and starter profiles for PCSX2, RPCS3, Dolphin, PPSSPP and DuckStation. Command-line options can vary by version; verify any emulator-specific arguments against the installed emulator's documentation.
- Performance monitoring is opt-in. When stopped, the UI stops polling system telemetry. CPU/RAM values are provided by `sysinfo`; NVIDIA GPU/VRAM/temperature values appear only when `nvidia-smi` returns them. Unavailable telemetry remains unavailable.
- Optional Windows startup at user sign-in, disabled by default. It writes the current executable path to the current user's `Run` registry key; no administrator permission is required for this per-user setting.
- Existing local game/settings JSON data remains compatible through Serde defaults. The application identifier is intentionally unchanged so upgrades continue using the same local app-data directory.

## Windows release build

The file to share with friends is the generated NSIS setup `.exe`, not this source ZIP. Once installed, friends launch XO Launcher from the Start Menu/desktop shortcut; they do not need Node.js, Rust, CMD or PowerShell to run the installed application.

On Windows 10/11:

1. Install Node.js (Node 22 LTS is recommended; the project `.nvmrc` specifies 22).
2. Install Rust with the MSVC toolchain using <https://rustup.rs/>.
3. Install Microsoft C++ Build Tools and a Windows SDK.
4. Ensure Microsoft Edge WebView2 Runtime is available (Windows 11 normally includes it).
5. Extract this ZIP to a writable folder.
6. Double-click `build-windows.bat`.

The build script performs metadata checks, static source-integration checks, installs npm dependencies, runs the frontend build, runs Rust regression tests, then creates the NSIS installer. It stops on the first failure and checks that an installer EXE actually exists before printing `BUILD COMPLETED`.

Expected installer location:

`src-tauri\target\release\bundle\nsis\`

The NSIS package uses the WebView2 download bootstrapper, so internet access may be required on a PC where WebView2 is not already installed.

## Known limitations to understand before release

- This package has not been compiled with Rust or built as a Windows installer in the current authoring environment. The included Windows script will run those checks on the target PC; do not treat static checks as a completed Windows build.
- Folder scanning is heuristic and may list helper EXEs as candidates. Review the list before importing.
- Store discovery covers standard local Steam/Epic manifest paths; other stores can be represented manually but have no dedicated auto-discovery in this release.
- Emulator integration uses external executables and argument templates. There is no bundled emulator and no automatic guarantee for third-party launchers.
- Steam/Epic launch count/last-played is recorded after dispatching their URI, but their playtime is not measured. Playtime for directly spawned processes is approximate process lifetime and is written when the process exits while XO Launcher is still running.
- The UAC-elevated process path records a launch but does not measure its playtime.
- NVIDIA telemetry requires a working driver and accessible `nvidia-smi`; other GPU vendors and FPS remain unavailable in this version.
- The monitoring shortcut works while the XO Launcher window is focused; it is not a global operating-system hotkey.
- SteamGridDB artwork lookup requires the user's own API key. Only the game title is sent; game files are never uploaded.

## Development

```powershell
npm.cmd install
npm.cmd run tauri:dev
```
