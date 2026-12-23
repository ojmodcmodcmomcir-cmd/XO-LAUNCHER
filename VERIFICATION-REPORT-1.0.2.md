# XO Launcher 1.0.2 — Verification Report

## Changes reviewed
- Default settings language changed to English for new profiles; persisted language preference is retained.
- Carousel selection uses the right mouse button (`contextmenu`) rather than hover. Keyboard activation is retained.
- Windows-only UAC fallback is gated on OS error 740 and uses `ShellExecuteW` with the `runas` verb, allowing Windows to display its normal consent prompt. The launcher is not configured to require elevation.
- Executable icon extraction is optional and returns no artwork rather than blocking import if PowerShell/System.Drawing cannot extract an icon.
- Scanned executable imports attempt to store the extracted icon as data URI.
- Version metadata and build script title updated to 1.0.2.

## Not verified in this environment
- Rust/Cargo are unavailable here, so `cargo test` and Windows-target compilation were not run.
- npm dependencies are not installed and network access to the package registry is unavailable, so `npm run build` was not run.
- UAC consent, Windows ShellExecute behavior, PowerShell icon extraction, and actual game launch must be tested on Windows 11.

## Important behavior
- Only Windows error 740 triggers the UAC fallback. Other launch errors are reported with the OS error code rather than silently elevating.
- Some games may still refuse to start because of anti-cheat, missing redistributables, launcher dependencies, invalid EXE selection, or their own licensing/runtime requirements.
