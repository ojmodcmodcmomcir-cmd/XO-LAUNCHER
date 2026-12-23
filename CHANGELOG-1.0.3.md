# XO Launcher 1.0.3

## Build-system correction
- Replaced the invalid four-component version `1.0.2.2` with valid semantic version `1.0.3` in npm, Cargo, and Tauri metadata.
- Synchronized the displayed application version.
- Added a preflight script that rejects invalid or mismatched package versions before dependency installation and compilation.
- Retained the borrowed argument list (`command.args(&args)`) in the process-launch path to avoid moving the argument vector before the elevation fallback.

## Verification limits
- JSON and TOML metadata were parsed successfully.
- The preflight script was executed with Node.js.
- A full frontend install/build and Rust compilation were not completed in this environment; the Windows build must still be verified on the target machine.
