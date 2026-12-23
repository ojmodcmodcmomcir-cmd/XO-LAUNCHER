# XO Launcher 1.1.0 — Cinematic Gold & Deep Red

## Interface redesign
- Replaced the sidebar layout with a full-width interface: XO brand upper-left and all navigation/search actions upper-right.
- Added a large centered selected-game artwork panel and a full-window blurred artwork backdrop.
- Kept a horizontal game shelf; game selection occurs on right-click (or keyboard Enter/Space), not hover.
- Fixed Performance Monitoring to the bottom edge of the application window.
- Switched the visual palette to deep red and gold.

## Experience features
- Added animation enable/disable and Subtle/Balanced intensity controls; respects OS reduced-motion preferences.
- Added per-game genre labels, playtime/last-played/launch counts, custom game backgrounds, and sort by last played.
- Refreshes library statistics when the launcher regains focus after a game session.
- Added optional Windows startup using the current user's Run registry key, disabled by default.
- Preserved English as the default for new settings, with Arabic as an option and legacy settings merged with safe defaults.

## Compatibility and safeguards
- Added default values for new game metadata fields so older `games.json` records remain readable.
- Preserved the existing Tauri application identifier to retain the user's current local data folder during upgrades.
- Increased the background data URI limit to align with base64 expansion of images read under the existing 12 MiB source-file limit.
- Added `scripts/verify-source.mjs` and wired it into `build-windows.bat` before dependency installation.
- Kept performance collection opt-in and did not add Game Optimizer, notifications, or library export/import.

## Measurement limitations
- Playtime is measured as the lifetime of a directly spawned process, and stored when that process exits while XO Launcher remains running. Steam/Epic URI launches and UAC-elevated launches cannot be timed accurately here.
