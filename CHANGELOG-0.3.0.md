# 0.3.0 — Reliability and telemetry correction

## Fixed
- Separated CPU load from RAM usage in the backend data model and UI.
- Added distinct RAM used, available, total and percentage values.
- Added correct CPU sampling interval before reading the CPU usage delta.
- Fixed emulator argument splitting for quoted paths with spaces.
- Added default game-file argument behavior when an emulator template is empty.
- Added validation for emulator executable paths and direct launch targets.
- Added Windows batch/cmd and Linux shell script launch wrappers.
- Improved error messages and made store launch status explicit.
- Added defaults for settings files created by earlier versions.

## Added
- NVIDIA telemetry parsing for GPU utilization, VRAM and temperature when `nvidia-smi` is available.
- Steam app manifest import and Epic Games manifest import from standard locations.
- Artwork image file size limit.

## Not included yet
- Full automatic discovery of every store/custom launcher and every emulator.
- Guaranteed Vodka integration (requires its exact command-line contract).
- FPS/frametime overlay and universal CPU/GPU temperature support.
- Per-game graphics configuration automation and reversible Windows-wide optimization.
- Linux release validation.
