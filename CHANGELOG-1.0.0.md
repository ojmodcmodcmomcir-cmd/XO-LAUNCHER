# XO Launcher 1.0.2

- Rebranded the product as XO Launcher.
- Replaced the previous multi-theme dashboard with a single dark-purple cinematic interface.
- Added a hover/select game carousel and visible launch action for the selected game.
- Added a redesigned search bar and Ctrl+K focus shortcut.
- Added library filtering and favorites.
- Moved performance monitoring below the game carousel and made it opt-in.
- Reworked CPU/RAM telemetry to reuse a persistent `sysinfo::System` instance without a per-request 250ms sleep.
- Added a selected-folder `.exe` scanner with a user review/selection step before importing.
- Added Steam/Epic manifest discovery, manual import, emulator profile management, cover selection, and local JSON storage in the new interface.
- Removed Game Optimizer, process-priority changes, and style switching.
- Updated app metadata and generated the XO purple application icon.

- Preserved Windows backslashes in quoted emulator command arguments and added a regression test for escaped quotes.
- Added live search clear, result count, and sorting by most recently added, name, or source.
- Waits for a second CPU sample before showing a CPU percentage, avoiding a misleading initial zero.
- Restricted monitor shortcut choices to F1-F12 or disabled.
- Added serialized access to the local JSON stores and safer temporary/backup writes.
- Tightened launch-target validation and robustly handles empty scanned game names.
