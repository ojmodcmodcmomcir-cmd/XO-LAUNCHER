# XO Launcher 1.0.3

- Fixed Rust ownership error E0382 in game launch flow: command arguments are now borrowed when attached to `Command`, preserving them for the Windows elevation fallback.
- No UI, library data format, or visual design changes.
