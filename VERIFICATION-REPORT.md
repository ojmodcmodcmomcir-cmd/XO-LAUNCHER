# XO Launcher 1.1.0 — Verification Report

This report distinguishes checks actually performed from platform tests that remain outstanding.

## Five consecutive static QA passes

Five full static verification cycles were run after the final source edits. Every cycle passed the same checks below:

1. `scripts/check-project.mjs`: all three version declarations are valid and synchronized at `1.1.0`.
2. `scripts/verify-source.mjs`: verifies the version contract, English default, startup implementation, right-click game selection, full-screen game artwork, bottom-fixed monitoring, absence of sidebars/Optimizer remnants, presence of the Windows icon, `call npm.cmd` usage, and frontend-to-Tauri command registration.
3. TypeScript compiler API transpilation of `src/App.tsx`: zero TSX syntax/transpilation diagnostics.
4. A shim-assisted TypeScript nullability/structural check of `src/App.tsx`: passed with temporary local declarations because the real React/Tauri npm packages could not be installed here. It is not equivalent to a full type-check against the actual installed package declarations.
5. CSS parsed successfully with PostCSS (310 rules and 5 media queries at the time of review).
6. `package.json` and `tauri.conf.json` parsed as JSON; `Cargo.toml` parsed as TOML.
7. Static Rust/frontend contract inspection: all 24 frontend `invoke` command names were found in the Tauri command handler; all `Game` constructors initialize the new fields; Serde defaults support older game/settings records.
8. Confirmed no sidebar selectors and no Optimizer remnants in the relevant frontend/backend source.

The five loops completed successfully after one false-positive in the verification script itself was corrected. That was a checker-pattern correction; it was not a product-code failure.

## Checks not completed in this environment

- `npm install` did not finish within the available time, so `npm run build` was not run against the real installed React/Tauri dependencies.
- Rust tooling (`cargo`, `rustc`, `rustfmt`) is not installed here. Rust compilation and the included Rust unit tests were not run.
- The project was not built as a Windows NSIS installer here.
- Runtime verification was not performed on Windows: startup registry behavior, UAC, actual game launches, emulator-specific arguments, icon extraction, NVIDIA telemetry and visual layout on the target display all still need a Windows run.

## Windows validation procedure

Run `build-windows.bat` on the Windows development PC with Node.js, Rust/MSVC, Windows SDK and WebView2 prerequisites. The script runs both static scripts, `npm install`, `npm run build`, `cargo test`, and `npm run tauri:build`; it stops on any failing step and verifies an NSIS `.exe` exists before reporting completion.

Expected output:

`src-tauri\target\release\bundle\nsis\XO-Launcher_1.1.0_x64-setup.exe`

After building, manually verify on the target PC:
- no sidebar; header actions remain in the upper-right and XO brand in upper-left;
- right-click selects a game; hovering alone does not change selection;
- selected-game art is shown clearly in the center and blurred full-screen behind it;
- Performance Monitoring stays at the bottom edge and remains stopped until enabled;
- animation settings, English/Arabic switch, favorites, last-played/playtime, custom background and Windows startup setting;
- launch representative local, Steam/Epic and emulator games (using valid installed clients and documented emulator arguments).

## Important data/telemetry limitations

- Existing `games.json` records are compatible because newly introduced fields have Serde defaults.
- Steam/Epic playtime is not available from URI dispatch in this implementation. UAC-elevated launches record launch count/last-played but do not measure playtime. Direct process tracking measures the lifetime of the spawned process, and only writes the accumulated time when XO Launcher remains running until that process exits.
- FPS and non-NVIDIA GPU telemetry are not fabricated; they remain unavailable where no provider exists.
