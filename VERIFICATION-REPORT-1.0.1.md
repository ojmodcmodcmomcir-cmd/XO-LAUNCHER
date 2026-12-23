# XO Launcher 1.0.2 — Fix and verification notes

## Changes
- Added backward-compatible defaults to every `Game` field. Older `games.json` records that do not contain `source` (or newer optional fields such as `isFavorite`) can now deserialize instead of blocking the entire library.
- Added a Rust regression test for legacy game records missing `source`.
- Added a persistent Arabic/English language preference to Settings and made the root layout switch direction (RTL/LTR). The Settings page and emulator guidance include English translations; some legacy home/modal copy remains Arabic and should be completed in a subsequent localization pass.
- Added step-by-step emulator guidance and quick presets for common emulator names/platforms without assuming version-specific command-line flags.
- Improved scanned-game import feedback: empty selection is rejected, successful imports are reported, and zero-import cases explain duplicates/missing files instead of claiming success.
- Kept the existing application identifier to preserve the installed app's local-data location during upgrade.

## Important compatibility note
The screenshot error `missing field 'source'` was caused by deserializing older local game records using a newer strict Rust struct. This release fixes that migration issue without deleting or resetting the user's local library.

## Verification status
- Source-level inspection: completed for the migration path, import command/return type, language settings serialization, and emulator profile flow.
- ZIP integrity and required-file checks: run when packaging.
- Rust tests and Windows NSIS build: must be run on the user's Windows build environment; this environment cannot certify the final EXE. Do not treat source review as proof of a successful Windows build.
