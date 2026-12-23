# XO Launcher 1.0.2

- English is the default language for new installations; the user's saved language choice remains respected.
- Game carousel selection no longer changes on hover or ordinary left-click. Right-click a poster to select and enlarge it; keyboard Enter/Space remains supported.
- Added a Windows elevation fallback: if Windows returns ERROR_ELEVATION_REQUIRED (740), XO Launcher asks Windows Shell to relaunch the selected game with the standard UAC consent prompt. XO Launcher itself does not run permanently as administrator.
- Improved launch failure details, including the Windows error code and path troubleshooting hints.
- Added optional extraction of the embedded executable icon through Windows PowerShell/System.Drawing. Used for manually added local executables and scanned EXE imports; failure to extract an icon does not block adding a game.
- Existing game records and app data identifiers are preserved.

## Verification limitations

This source archive was statically reviewed, but Windows Rust compilation, frontend dependency installation, end-to-end UAC behavior, and actual icon extraction must be verified on a Windows machine. No claim of a fully tested EXE is made.
