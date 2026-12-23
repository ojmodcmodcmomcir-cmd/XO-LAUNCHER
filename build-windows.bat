@echo off
setlocal
cd /d "%~dp0"
title XO Launcher - Windows Release Builder

echo ============================================
echo   XO Launcher 1.1.2 - Windows Build
echo ============================================
echo.

where node >nul 2>nul || (echo [ERROR] Node.js is not installed. Install Node.js LTS first.& pause & exit /b 1)
where npm.cmd >nul 2>nul || (echo [ERROR] npm.cmd is not available. Repair the Node.js installation or PATH.& pause & exit /b 1)
where rustc >nul 2>nul || (echo [ERROR] Rust is not installed. Install Rust via https://rustup.rs/& pause & exit /b 1)
where cargo >nul 2>nul || (echo [ERROR] Cargo is not available.& pause & exit /b 1)

node --version
call npm.cmd --version
rustc --version
cargo --version
echo.
echo [0/5] Validating project version metadata...
node scripts\check-project.mjs
if errorlevel 1 (echo [ERROR] Project metadata validation failed.& pause & exit /b 1)
node scripts\verify-source.mjs
if errorlevel 1 (echo [ERROR] Source integration validation failed.& pause & exit /b 1)

echo [1/5] Installing JavaScript dependencies...
call npm.cmd install
if errorlevel 1 (echo [ERROR] npm install failed.& pause & exit /b 1)

echo.
echo [2/5] Checking frontend build...
call npm.cmd run build
if errorlevel 1 (echo [ERROR] Frontend build failed. See the messages above.& pause & exit /b 1)

echo.
echo [3/5] Running Rust regression tests...
call cargo test --manifest-path "src-tauri\Cargo.toml"
if errorlevel 1 (echo [ERROR] Rust regression tests failed. See the messages above.& pause & exit /b 1)

echo.
echo [4/5] Building XO Launcher Windows installer...
call npm.cmd run tauri:build
if errorlevel 1 (echo [ERROR] Tauri Windows build failed. See the messages above.& pause & exit /b 1)

echo.
echo ============================================
echo   BUILD COMPLETED
echo ============================================
echo Installer output:
echo src-tauri\target\release\bundle\nsis\
if not exist "src-tauri\target\release\bundle\nsis\" (
  echo [ERROR] NSIS output folder was not created.
  pause
  exit /b 1
)
dir /b "src-tauri\target\release\bundle\nsis\*.exe" >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Build returned success but no installer EXE was found.
  pause
  exit /b 1
)
echo.
echo Installer files:
dir /b "src-tauri\target\release\bundle\nsis\*.exe"
explorer "src-tauri\target\release\bundle\nsis"
pause
endlocal
