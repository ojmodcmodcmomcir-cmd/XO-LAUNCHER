use serde::{Deserialize, Serialize};
use std::{
    fs,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::{Mutex, MutexGuard},
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use sysinfo::{CpuRefreshKind, System};
use tauri::{Manager, State};
use uuid::Uuid;

// Serialize local JSON access so parallel IPC commands cannot overwrite one another.
static DATA_ACCESS_LOCK: Mutex<()> = Mutex::new(());
fn lock_data() -> Result<MutexGuard<'static, ()>, String> {
    DATA_ACCESS_LOCK.lock().map_err(|_| "Local data is temporarily unavailable.".to_string())
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default, rename_all = "camelCase")]
struct Game {
    id: String,
    name: String,
    source: String,
    launch_kind: String,
    executable: String,
    launch_args: String,
    game_file: String,
    artwork: String,
    #[serde(default)]
    website_url: String,
    added_at: String,
    emulator_id: String,
    app_id: String,
    notes: String,
    #[serde(default)]
    is_favorite: bool,
    #[serde(default)]
    genre: String,
    #[serde(default)]
    background_artwork: String,
    #[serde(default)]
    play_time_seconds: u64,
    #[serde(default)]
    last_played_at: u64,
    #[serde(default)]
    launch_count: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Emulator {
    id: String,
    name: String,
    executable: String,
    args_template: String,
    platform: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct Settings {
    steamgriddb_key: String,
    auto_artwork: bool,
    monitor_hotkey: String,
    language: String,
    animations_enabled: bool,
    animation_intensity: String,
    launch_on_startup: bool,
}
impl Default for Settings {
    fn default() -> Self {
        Self {
            steamgriddb_key: String::new(),
            auto_artwork: true,
            monitor_hotkey: "F9".into(),
            language: "en".into(),
            animations_enabled: true,
            animation_intensity: "Balanced".into(),
            launch_on_startup: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct GameCandidate {
    name: String,
    executable: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SystemInfo {
    os: String,
    architecture: String,
    cpu_name: String,
    cpu_usage_percent: Option<f32>,
    total_ram_gb: f64,
    used_ram_gb: f64,
    available_ram_gb: f64,
    ram_usage_percent: f32,
    nvidia_gpu: Option<String>,
    gpu_usage_percent: Option<f32>,
    gpu_memory_used_mb: Option<u64>,
    gpu_memory_total_mb: Option<u64>,
    gpu_temperature_c: Option<u32>,
    telemetry_note: String,
}

#[derive(Default)]
struct SystemMonitor {
    system: Option<System>,
    has_cpu_sample: bool,
}

fn data_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}
fn read_json<T: for<'de> Deserialize<'de> + Default>(path: PathBuf) -> Result<T, String> {
    let backup = path.with_extension("json.bak");
    if !path.exists() && backup.exists() {
        fs::rename(&backup, &path).map_err(|e| format!("Could not restore local data backup: {e}"))?;
    }
    if !path.exists() { return Ok(T::default()); }
    let content = fs::read_to_string(&path).map_err(|e| e.to_string())?;
    serde_json::from_str(&content).map_err(|e| format!("Could not read local data: {e}"))
}
fn write_json<T: Serialize + ?Sized>(path: PathBuf, value: &T) -> Result<(), String> {
    if let Some(parent) = path.parent() { fs::create_dir_all(parent).map_err(|e| e.to_string())?; }
    let temp = path.with_extension("json.tmp");
    fs::write(&temp, serde_json::to_vec_pretty(value).map_err(|e| e.to_string())?)
        .map_err(|e| e.to_string())?;
    let backup = path.with_extension("json.bak");
    if backup.exists() { fs::remove_file(&backup).map_err(|e| e.to_string())?; }
    let had_original = path.exists();
    if had_original { fs::rename(&path, &backup).map_err(|e| e.to_string())?; }
    match fs::rename(&temp, &path) {
        Ok(()) => {
            if had_original { let _ = fs::remove_file(backup); }
            Ok(())
        }
        Err(error) => {
            if had_original { let _ = fs::rename(&backup, &path); }
            let _ = fs::remove_file(temp);
            Err(format!("Could not safely replace local data: {error}"))
        }
    }
}
fn games_path(app: &tauri::AppHandle) -> Result<PathBuf, String> { Ok(data_dir(app)?.join("games.json")) }
fn emus_path(app: &tauri::AppHandle) -> Result<PathBuf, String> { Ok(data_dir(app)?.join("emulators.json")) }
fn settings_path(app: &tauri::AppHandle) -> Result<PathBuf, String> { Ok(data_dir(app)?.join("settings.json")) }
fn read_games(app: &tauri::AppHandle) -> Result<Vec<Game>, String> { read_json(games_path(app)?) }
fn write_games(app: &tauri::AppHandle, games: &[Game]) -> Result<(), String> { write_json(games_path(app)?, games) }
fn read_emulators(app: &tauri::AppHandle) -> Result<Vec<Emulator>, String> { read_json(emus_path(app)?) }
fn read_settings(app: &tauri::AppHandle) -> Result<Settings, String> { read_json(settings_path(app)?) }

#[tauri::command]
fn get_games(app: tauri::AppHandle) -> Result<Vec<Game>, String> { let _guard = lock_data()?; read_games(&app) }
#[tauri::command]
fn get_emulators(app: tauri::AppHandle) -> Result<Vec<Emulator>, String> { let _guard = lock_data()?; read_emulators(&app) }
#[tauri::command]
fn get_settings(app: tauri::AppHandle) -> Result<Settings, String> { let _guard = lock_data()?; read_settings(&app) }
#[tauri::command]
fn save_settings(app: tauri::AppHandle, settings: Settings) -> Result<(), String> {
    set_windows_startup(settings.launch_on_startup)?;
    let _guard = lock_data()?;
    write_json(settings_path(&app)?, &settings)
}

#[cfg(target_os = "windows")]
fn set_windows_startup(enabled: bool) -> Result<(), String> {
    const RUN_KEY: &str = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run";
    const VALUE_NAME: &str = "XO Launcher";
    if enabled {
        let executable = std::env::current_exe().map_err(|e| format!("Could not locate XO Launcher executable: {e}"))?;
        let command_value = format!("\"{}\"", executable.display());
        let output = Command::new("reg.exe")
            .args(["add", RUN_KEY, "/v", VALUE_NAME, "/t", "REG_SZ", "/d", &command_value, "/f"])
            .output().map_err(|e| format!("Could not enable Windows startup: {e}"))?;
        if !output.status.success() {
            return Err(format!("Windows could not enable startup: {}", String::from_utf8_lossy(&output.stderr).trim()));
        }
        Ok(())
    } else {
        let query = Command::new("reg.exe").args(["query", RUN_KEY, "/v", VALUE_NAME]).output()
            .map_err(|e| format!("Could not check Windows startup setting: {e}"))?;
        if !query.status.success() { return Ok(()); }
        let output = Command::new("reg.exe").args(["delete", RUN_KEY, "/v", VALUE_NAME, "/f"]).output()
            .map_err(|e| format!("Could not disable Windows startup: {e}"))?;
        if !output.status.success() {
            return Err(format!("Windows could not disable startup: {}", String::from_utf8_lossy(&output.stderr).trim()));
        }
        Ok(())
    }
}

#[cfg(not(target_os = "windows"))]
fn set_windows_startup(enabled: bool) -> Result<(), String> {
    if enabled { Err("Launch on startup is currently supported on Windows only.".into()) } else { Ok(()) }
}
#[tauri::command]
fn pick_executable() -> Result<Option<String>, String> {
    Ok(rfd::FileDialog::new()
        .add_filter("Executable or launcher", &["exe", "bat", "cmd", "sh", "AppImage", "desktop"])
        .pick_file().map(|p| p.to_string_lossy().to_string()))
}
#[tauri::command]
fn pick_game_file() -> Result<Option<String>, String> {
    Ok(rfd::FileDialog::new()
        .add_filter("Game files and ROMs", &["exe", "iso", "chd", "cso", "elf", "pkg", "rom", "zip", "7z", "cue", "bin", "pbp", "gcm", "wbfs", "nsp", "xci", "n64", "z64", "gba", "gbc", "gb", "nds", "3ds", "cia", "wud", "wua", "rvz", "wad", "dol", "gci"])
        .pick_file().map(|p| p.to_string_lossy().to_string()))
}
#[tauri::command]
fn pick_image() -> Result<Option<String>, String> {
    Ok(rfd::FileDialog::new().add_filter("Images", &["png", "jpg", "jpeg", "webp"]).pick_file().map(|p| p.to_string_lossy().to_string()))
}
#[tauri::command]
fn read_artwork_data(path: String) -> Result<String, String> {
    let p = PathBuf::from(&path);
    let ext = p.extension().and_then(|x| x.to_str()).unwrap_or("png").to_ascii_lowercase();
    let mime = match ext.as_str() { "jpg" | "jpeg" => "image/jpeg", "webp" => "image/webp", _ => "image/png" };
    let bytes = fs::read(p).map_err(|e| e.to_string())?;
    if bytes.len() > 12 * 1024 * 1024 { return Err("Artwork image is larger than 12 MB.".into()); }
    use base64::Engine;
    Ok(format!("data:{};base64,{}", mime, base64::engine::general_purpose::STANDARD.encode(bytes)))
}

#[tauri::command]
fn add_game(
    app: tauri::AppHandle, name: String, source: String, launch_kind: String,
    executable: String, launch_args: String, game_file: String, artwork: String, website_url: String,
    emulator_id: String, app_id: String, genre: String,
) -> Result<Game, String> {
    let _data_guard = lock_data()?;
    if name.trim().is_empty() { return Err("Enter a game name.".into()); }
    validate_website_url(&website_url)?;
    validate_image_reference(&artwork, 16 * 1024 * 1024, "Game artwork")?;
    if !matches!(launch_kind.as_str(), "local" | "external" | "steam" | "epic" | "emulator") {
        return Err("Unsupported game launch type.".into());
    }
    match launch_kind.as_str() {
        "local" | "external" if executable.trim().is_empty() => return Err("Select the game's launcher or executable.".into()),
        "steam" | "epic" if app_id.trim().is_empty() => return Err("Enter the store's game/product ID.".into()),
        "emulator" if emulator_id.trim().is_empty() => return Err("Choose an emulator profile.".into()),
        "emulator" if game_file.trim().is_empty() => return Err("Choose the ROM or game file to run in the emulator.".into()),
        _ => {}
    }
    if matches!(launch_kind.as_str(), "local" | "external") && !Path::new(&executable).is_file() {
        return Err("The selected executable does not exist or is not a file.".into());
    }
    if launch_kind == "emulator" && !Path::new(&game_file).is_file() {
        return Err("The selected game file does not exist or is not a file.".into());
    }
    if launch_kind == "steam" && !app_id.chars().all(|c| c.is_ascii_digit()) {
        return Err("Steam App ID must contain digits only.".into());
    }
    if launch_kind == "epic" && !app_id.chars().all(|c| c.is_ascii_alphanumeric() || "-_.".contains(c)) {
        return Err("Epic product ID contains unsupported characters.".into());
    }
    let mut games = read_games(&app)?;
    let duplicate = games.iter().any(|g| {
        g.name.eq_ignore_ascii_case(name.trim()) && g.launch_kind == launch_kind &&
        g.executable == executable && g.game_file == game_file && g.app_id == app_id
    });
    if duplicate { return Err("This game is already in your library.".into()); }
    let resolved_artwork = if artwork.trim().is_empty() && matches!(launch_kind.as_str(), "local" | "external") {
        extract_exe_icon_data(&executable).ok().flatten().unwrap_or_default()
    } else { artwork };
    let game = Game {
        id: Uuid::new_v4().to_string(), name: name.trim().into(), source, launch_kind,
        executable, launch_args, game_file, artwork: resolved_artwork, website_url: website_url.trim().to_string(),
        added_at: SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs().to_string(),
        emulator_id, app_id, notes: String::new(), is_favorite: false,
        genre: genre.trim().to_string(), background_artwork: String::new(),
        play_time_seconds: 0, last_played_at: 0, launch_count: 0,
    };
    games.push(game.clone());
    write_games(&app, &games)?;
    Ok(game)
}
#[tauri::command]
fn remove_game(app: tauri::AppHandle, id: String) -> Result<(), String> {
    let _data_guard = lock_data()?;
    let mut games = read_games(&app)?;
    let before = games.len(); games.retain(|g| g.id != id);
    if before == games.len() { return Err("Game not found.".into()); }
    write_games(&app, &games)
}
fn validate_website_url(value: &str) -> Result<(), String> {
    let url = value.trim();
    if url.is_empty() { return Ok(()); }
    if url.len() > 2048 { return Err("The game website URL is too long (maximum 2048 characters).".into()); }
    if url.chars().any(|ch| ch.is_control() || ch.is_whitespace()) {
        return Err("The game website URL must not contain spaces or control characters.".into());
    }
    let lower = url.to_ascii_lowercase();
    let rest = lower.strip_prefix("https://").or_else(|| lower.strip_prefix("http://"))
        .ok_or("Game website must start with https:// or http://.")?;
    let host = rest.split(|ch| ch == '/' || ch == '?' || ch == '#').next().unwrap_or("");
    if host.is_empty() || host.starts_with('.') || host.ends_with('.') {
        return Err("Enter a valid website address, including its domain.".into());
    }
    Ok(())
}

fn validate_image_reference(value: &str, max_bytes: usize, label: &str) -> Result<(), String> {
    if value.is_empty() { return Ok(()); }
    if value.len() > max_bytes { return Err(format!("{label} is too large.")); }
    let lower = value.to_ascii_lowercase();
    let is_web = lower.starts_with("https://") || lower.starts_with("http://");
    let is_data_image = lower.starts_with("data:image/png;base64,")
        || lower.starts_with("data:image/jpeg;base64,")
        || lower.starts_with("data:image/webp;base64,");
    if !is_web && !is_data_image {
        return Err(format!("{label} must be an HTTP/HTTPS image URL or a PNG, JPEG, or WEBP image."));
    }
    Ok(())
}

#[tauri::command]
fn update_game_details(
    app: tauri::AppHandle,
    id: String,
    name: String,
    genre: String,
    executable: String,
    game_file: String,
    website_url: String,
    artwork: String,
    background_artwork: String,
) -> Result<(), String> {
    if name.trim().is_empty() { return Err("Game name cannot be empty.".into()); }
    validate_website_url(&website_url)?;
    validate_image_reference(&artwork, 16 * 1024 * 1024, "Game artwork")?;
    validate_image_reference(&background_artwork, 24 * 1024 * 1024, "Game background")?;
    let _data_guard = lock_data()?;
    let mut games = read_games(&app)?;
    let game = games.iter_mut().find(|game| game.id == id).ok_or("Game not found.")?;
    match game.launch_kind.as_str() {
        "local" | "external" if executable.trim().is_empty() || !Path::new(&executable).is_file() => {
            return Err("The updated game executable does not exist or is not a file.".into());
        }
        "emulator" if game_file.trim().is_empty() || !Path::new(&game_file).is_file() => {
            return Err("The updated ROM or game file does not exist or is not a file.".into());
        }
        _ => {}
    }
    game.name = name.trim().to_string();
    game.genre = genre.trim().to_string();
    game.executable = executable;
    game.game_file = game_file;
    game.website_url = website_url.trim().to_string();
    game.artwork = artwork;
    game.background_artwork = background_artwork;
    write_games(&app, &games)
}

#[tauri::command]
fn open_game_website(url: String) -> Result<(), String> {
    validate_website_url(&url)?;
    if url.trim().is_empty() { return Err("This game does not have a website address yet.".into()); }
    open_uri(url.trim())
}

#[tauri::command]
fn update_game_artwork(app: tauri::AppHandle, id: String, artwork: String) -> Result<(), String> {
    let _data_guard = lock_data()?;
    let mut games = read_games(&app)?;
    let game = games.iter_mut().find(|g| g.id == id).ok_or("Game not found.")?;
    game.artwork = artwork;
    write_games(&app, &games)
}
#[tauri::command]
fn update_game_background(app: tauri::AppHandle, id: String, background_artwork: String) -> Result<(), String> {
    if background_artwork.len() > 18 * 1024 * 1024 { return Err("The selected background is larger than 18 MB.".into()); }
    let _data_guard = lock_data()?;
    let mut games = read_games(&app)?;
    let game = games.iter_mut().find(|g| g.id == id).ok_or("Game not found.")?;
    game.background_artwork = background_artwork;
    write_games(&app, &games)
}
#[tauri::command]
fn add_emulator(app: tauri::AppHandle, name: String, executable: String, args_template: String, platform: String) -> Result<Emulator, String> {
    let _data_guard = lock_data()?;
    if name.trim().is_empty() || executable.trim().is_empty() { return Err("Emulator name and executable are required.".into()); }
    if !Path::new(&executable).is_file() { return Err("The emulator executable path does not point to a file. Check the path and try again.".into()); }
    let mut emulators = read_emulators(&app)?;
    if emulators.iter().any(|e| e.executable.eq_ignore_ascii_case(&executable) || e.name.eq_ignore_ascii_case(name.trim())) {
        return Err("An emulator with the same name or executable is already configured.".into());
    }
    let emulator = Emulator { id: Uuid::new_v4().to_string(), name: name.trim().into(), executable, args_template, platform };
    emulators.push(emulator.clone());
    write_json(emus_path(&app)?, &emulators)?;
    Ok(emulator)
}
#[tauri::command]
fn remove_emulator(app: tauri::AppHandle, id: String) -> Result<(), String> {
    let _data_guard = lock_data()?;
    let games = read_games(&app)?;
    if games.iter().any(|game| game.launch_kind == "emulator" && game.emulator_id == id) {
        return Err("One or more games use this emulator. Remove or reassign those games first.".into());
    }
    let mut emulators = read_emulators(&app)?;
    let before = emulators.len();
    emulators.retain(|e| e.id != id);
    if before == emulators.len() { return Err("Emulator profile not found.".into()); }
    write_json(emus_path(&app)?, &emulators)
}

// Split a command template while preserving quoted paths (including paths containing spaces).
fn split_command_line(input: &str) -> Result<Vec<String>, String> {
    let mut args = Vec::new();
    let mut current = String::new();
    let mut quote: Option<char> = None;
    let mut chars = input.chars().peekable();
    while let Some(ch) = chars.next() {
        // Preserve Windows path separators. Only treat a backslash as an escape
        // when it explicitly escapes a double quote inside a double-quoted value.
        if ch == '\\' && quote == Some('"') && chars.peek() == Some(&'"') {
            chars.next();
            current.push('"');
            continue;
        }
        if ch == '\'' || ch == '"' {
            if quote == Some(ch) {
                quote = None;
            } else if quote.is_none() {
                quote = Some(ch);
            } else {
                current.push(ch);
            }
            continue;
        }
        if ch.is_whitespace() && quote.is_none() {
            if !current.is_empty() {
                args.push(std::mem::take(&mut current));
            }
        } else {
            current.push(ch);
        }
    }
    if quote.is_some() {
        return Err("Launch arguments contain an unmatched quote.".into());
    }
    if !current.is_empty() {
        args.push(current);
    }
    Ok(args)
}
fn replace_tokens(template: &str, game: &Game) -> Result<Vec<String>, String> {
    let game_dir = Path::new(&game.game_file).parent().unwrap_or(Path::new("" )).to_string_lossy().to_string();
    split_command_line(template).map(|tokens| tokens.into_iter().map(|t| {
        t.replace("{game}", &game.game_file).replace("{game_dir}", &game_dir).replace("{exe}", &game.executable)
    }).collect())
}
fn open_uri(uri: &str) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    { Command::new("explorer.exe").arg(uri).spawn().map_err(|e| format!("Could not open store URI: {e}"))?; }
    #[cfg(target_os = "linux")]
    { Command::new("xdg-open").arg(uri).spawn().map_err(|e| format!("Could not open store URI: {e}"))?; }
    #[cfg(target_os = "macos")]
    { Command::new("open").arg(uri).spawn().map_err(|e| format!("Could not open store URI: {e}"))?; }
    Ok(())
}

#[cfg(target_os = "windows")]
fn quote_windows_argument(value: &str) -> String {
    if !value.is_empty() && !value.chars().any(|c| c.is_whitespace() || c == '"') {
        return value.to_string();
    }
    let mut out = String::from("\"");
    let mut slashes = 0usize;
    for ch in value.chars() {
        if ch == '\\' { slashes += 1; continue; }
        if ch == '"' {
            out.push_str(&"\\".repeat(slashes * 2 + 1));
            out.push('"');
            slashes = 0;
        } else {
            out.push_str(&"\\".repeat(slashes));
            slashes = 0;
            out.push(ch);
        }
    }
    out.push_str(&"\\".repeat(slashes * 2));
    out.push('"');
    out
}

#[cfg(target_os = "windows")]
fn launch_elevated(program: &str, args: &[String], working_dir: Option<&Path>) -> Result<(), String> {
    use std::{ffi::OsStr, os::windows::ffi::OsStrExt};
    use windows_sys::Win32::UI::Shell::ShellExecuteW;
    use windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;
    let ext = Path::new(program).extension().and_then(|v| v.to_str()).unwrap_or("").to_ascii_lowercase();
    let (file, parameters) = if ext == "bat" || ext == "cmd" {
        let mut values = vec!["/C".to_string(), quote_windows_argument(program)];
        values.extend(args.iter().map(|a| quote_windows_argument(a)));
        ("cmd.exe".to_string(), values.join(" "))
    } else {
        (program.to_string(), args.iter().map(|a| quote_windows_argument(a)).collect::<Vec<_>>().join(" "))
    };
    let wide = |value: &OsStr| value.encode_wide().chain(std::iter::once(0)).collect::<Vec<u16>>();
    let verb = wide(OsStr::new("runas"));
    let file_w = wide(OsStr::new(&file));
    let params_w = wide(OsStr::new(&parameters));
    let dir_w = working_dir.map(|p| wide(p.as_os_str()));
    let dir_ptr = dir_w.as_ref().map_or(std::ptr::null(), |v| v.as_ptr());
    let result = unsafe { ShellExecuteW(std::ptr::null_mut(), verb.as_ptr(), file_w.as_ptr(), params_w.as_ptr(), dir_ptr, SW_SHOWNORMAL) };
    if (result as isize) <= 32 {
        return Err(format!("Windows could not request administrator permission (ShellExecute code {}). Check the executable path and Windows security policy.", result as isize));
    }
    Ok(())
}

#[cfg(target_os = "windows")]
fn extract_exe_icon_data(path: &str) -> Result<Option<String>, String> {
    use std::process::Stdio;
    use base64::Engine;
    let path_b64 = base64::engine::general_purpose::STANDARD.encode(path.as_bytes());
    let script = format!(r#"$p=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('{}')); try {{ Add-Type -AssemblyName System.Drawing; $i=[Drawing.Icon]::ExtractAssociatedIcon($p); if ($null -eq $i) {{ exit 3 }}; $b=$i.ToBitmap(); $m=New-Object IO.MemoryStream; $b.Save($m,[Drawing.Imaging.ImageFormat]::Png); [Convert]::ToBase64String($m.ToArray()) }} catch {{ exit 4 }}"#, path_b64);
    let encoded = base64::engine::general_purpose::STANDARD.encode(script.encode_utf16().flat_map(|u| u.to_le_bytes()).collect::<Vec<u8>>());
    use std::os::windows::process::CommandExt;
    let output = Command::new("powershell.exe").creation_flags(0x08000000).args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", &encoded]).stdin(Stdio::null()).stderr(Stdio::null()).output().map_err(|e| format!("Could not read the executable icon: {e}"))?;
    if !output.status.success() { return Ok(None); }
    let data = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if data.is_empty() || data.len() > 2_000_000 { return Ok(None); }
    Ok(Some(format!("data:image/png;base64,{}", data)))
}

#[cfg(not(target_os = "windows"))]
fn extract_exe_icon_data(_path: &str) -> Result<Option<String>, String> { Ok(None) }

#[tauri::command]
fn get_executable_artwork(path: String) -> Result<Option<String>, String> {
    if !Path::new(&path).is_file() { return Err("The selected executable does not exist.".into()); }
    extract_exe_icon_data(&path)
}

fn record_game_launch(app: &tauri::AppHandle, id: &str) -> Result<(), String> {
    let _guard = lock_data()?;
    let mut games = read_games(app)?;
    let game = games.iter_mut().find(|g| g.id == id).ok_or("Game not found.")?;
    game.last_played_at = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs();
    game.launch_count = game.launch_count.saturating_add(1);
    write_games(app, &games)
}

fn record_game_playtime(app: &tauri::AppHandle, id: &str, seconds: u64) -> Result<(), String> {
    if seconds == 0 { return Ok(()); }
    let _guard = lock_data()?;
    let mut games = read_games(app)?;
    let game = games.iter_mut().find(|g| g.id == id).ok_or("Game not found.")?;
    game.play_time_seconds = game.play_time_seconds.saturating_add(seconds);
    write_games(app, &games)
}

#[tauri::command]
fn launch_game(app: tauri::AppHandle, id: String) -> Result<String, String> {
    let game = {
        let _data_guard = lock_data()?;
        let games = read_games(&app)?;
        games.into_iter().find(|g| g.id == id).ok_or("Game not found.")?
    };
    match game.launch_kind.as_str() {
        "steam" => {
            if !game.app_id.chars().all(|c| c.is_ascii_digit()) { return Err("Steam App ID must contain digits only.".into()); }
            open_uri(&format!("steam://rungameid/{}", game.app_id))?;
            let _ = record_game_launch(&app, &game.id);
            return Ok(format!("Sent launch request to Steam for {}. Playtime tracking depends on Steam telemetry and is not available here.", game.name));
        }
        "epic" => {
            if game.app_id.trim().is_empty() || !game.app_id.chars().all(|c| c.is_ascii_alphanumeric() || "-_.".contains(c)) { return Err("Epic product ID contains unsupported characters or is missing.".into()); }
            open_uri(&format!("com.epicgames.launcher://apps/{}?action=launch&silent=true", game.app_id))?;
            let _ = record_game_launch(&app, &game.id);
            return Ok(format!("Sent launch request to Epic Games for {}. Playtime tracking depends on Epic telemetry and is not available here.", game.name));
        }
        _ => {}
    }
    if !game.game_file.trim().is_empty() && !Path::new(&game.game_file).is_file() {
        return Err(format!("The selected game file does not exist or is not a file: {}", game.game_file));
    }
    let (program, template, append_game) = if game.launch_kind == "emulator" {
        let emulator = read_emulators(&app)?.into_iter().find(|e| e.id == game.emulator_id).ok_or("The selected emulator profile was not found.")?;
        (emulator.executable, emulator.args_template, false)
    } else {
        (game.executable.clone(), game.launch_args.clone(), true)
    };
    let program_path = PathBuf::from(&program);
    if !program_path.is_file() { return Err(format!("The launch program was not found or is not a file: {}", program)); }
    let mut args = replace_tokens(&template, &game)?;
    let template_has_game = template.contains("{game}");
    if append_game && !game.game_file.trim().is_empty() && !template_has_game { args.push(game.game_file.clone()); }
    if game.launch_kind == "emulator" && !game.game_file.trim().is_empty() && template.trim().is_empty() { args.push(game.game_file.clone()); }
    let working_dir = if !game.game_file.trim().is_empty() { Path::new(&game.game_file).parent() } else { program_path.parent() };
    let extension = program_path.extension().and_then(|x| x.to_str()).unwrap_or("").to_ascii_lowercase();
    let mut command = if cfg!(target_os = "windows") && (extension == "bat" || extension == "cmd") {
        let mut cmd = Command::new("cmd"); cmd.arg("/C").arg(&program); cmd
    } else if cfg!(target_os = "linux") && extension == "sh" {
        let mut cmd = Command::new("sh"); cmd.arg(&program); cmd
    } else {
        Command::new(&program)
    };
    command.args(&args).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    if let Some(dir) = working_dir { if dir.exists() { command.current_dir(dir); } }
    #[cfg(target_os = "windows")]
    if extension == "bat" || extension == "cmd" {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000);
    }
    match command.spawn() {
        Ok(mut child) => {
            let process_id = child.id();
            let _ = record_game_launch(&app, &game.id);
            let app_for_tracker = app.clone();
            let game_id_for_tracker = game.id.clone();
            std::thread::spawn(move || {
                let started = std::time::Instant::now();
                let _ = child.wait();
                let seconds = started.elapsed().as_secs();
                let _ = record_game_playtime(&app_for_tracker, &game_id_for_tracker, seconds);
            });
            Ok(format!("Started {} successfully (process ID {}).", game.name, process_id))
        },
        Err(error) => {
            #[cfg(target_os = "windows")]
            if error.raw_os_error() == Some(740) {
                launch_elevated(&program, &args, working_dir)?;
                let _ = record_game_launch(&app, &game.id);
                return Ok(format!("Windows requested administrator permission for {}. Approve the UAC prompt if you trust this game. Playtime cannot be measured for this elevated launch.", game.name));
            }
            Err(format!("Could not start '{}'. Windows error: {} (code {:?}). Verify that this is the actual game executable, that its files are installed, and that your account has access. If the game is managed by Steam/Epic, add it through its store instead of selecting a helper EXE.", game.name, error, error.raw_os_error()))
        }
    }
}

#[tauri::command]
fn get_system_info(system_state: State<'_, Mutex<SystemMonitor>>) -> Result<SystemInfo, String> {
    // Create the sampler only after the user explicitly enables monitoring.
    let (cpu_name, cpu_usage, total_gb, used_gb, available_gb, ram_percent) = {
        let mut guard = system_state.lock().map_err(|_| "System monitor is unavailable.")?;
        if guard.system.is_none() {
            // Load only CPU and memory telemetry; do not enumerate every process.
            let mut system = System::new();
            system.refresh_cpu_specifics(CpuRefreshKind::everything());
            system.refresh_memory();
            guard.system = Some(system);
            guard.has_cpu_sample = false;
        }
        let cpu_sample_ready = guard.has_cpu_sample;
        guard.has_cpu_sample = true;
        let system = guard.system.as_mut().ok_or("System monitor could not be initialized.")?;
        system.refresh_cpu_usage();
        system.refresh_memory();
        let cpu_name = system.cpus().first().map(|cpu| cpu.brand().trim().to_string()).filter(|s| !s.is_empty()).unwrap_or_else(|| "Unknown processor".into());
        let cpu_usage = if cpu_sample_ready { Some(system.global_cpu_usage().clamp(0.0, 100.0)) } else { None };
        let total_bytes = system.total_memory();
        let used_bytes = system.used_memory();
        let available_bytes = system.available_memory();
        let gb = |bytes: u64| bytes as f64 / 1_073_741_824.0;
        let total_gb = gb(total_bytes);
        let used_gb = gb(used_bytes);
        let available_gb = gb(available_bytes);
        let ram_percent = if total_bytes > 0 { (used_bytes as f64 / total_bytes as f64 * 100.0) as f32 } else { 0.0 };
        (cpu_name, cpu_usage, total_gb, used_gb, available_gb, ram_percent)
    };

    let mut gpu_name = None; let mut gpu_util = None; let mut gpu_mem_used = None; let mut gpu_mem_total = None; let mut gpu_temp = None;
    let mut nvidia_command = Command::new("nvidia-smi");
    nvidia_command.args(["--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu", "--format=csv,noheader,nounits"]);
    #[cfg(target_os = "windows")]
    { use std::os::windows::process::CommandExt; nvidia_command.creation_flags(0x08000000); }
    let nvidia = nvidia_command.output().ok().filter(|o| o.status.success()).and_then(|o| String::from_utf8(o.stdout).ok());
    if let Some(output) = nvidia {
        if let Some(line) = output.lines().next() {
            let values: Vec<&str> = line.split(',').map(str::trim).collect();
            if values.len() >= 5 {
                gpu_name = Some(values[0].to_string());
                gpu_util = values[1].parse::<f32>().ok();
                gpu_mem_used = values[2].parse::<u64>().ok();
                gpu_mem_total = values[3].parse::<u64>().ok();
                gpu_temp = values[4].parse::<u32>().ok();
            }
        }
    }
    let telemetry_note = if gpu_name.is_some() { "CPU and RAM from sysinfo; NVIDIA data from nvidia-smi." } else { "CPU and RAM available. NVIDIA telemetry is unavailable on this system or the NVIDIA driver query failed." }.to_string();
    Ok(SystemInfo {
        os: std::env::consts::OS.into(), architecture: std::env::consts::ARCH.into(), cpu_name,
        cpu_usage_percent: cpu_usage, total_ram_gb: total_gb, used_ram_gb: used_gb,
        available_ram_gb: available_gb, ram_usage_percent: ram_percent,
        nvidia_gpu: gpu_name, gpu_usage_percent: gpu_util, gpu_memory_used_mb: gpu_mem_used,
        gpu_memory_total_mb: gpu_mem_total, gpu_temperature_c: gpu_temp, telemetry_note,
    })
}

#[tauri::command]
fn stop_system_info(system_state: State<'_, Mutex<SystemMonitor>>) -> Result<(), String> {
    let mut guard = system_state.lock().map_err(|_| "System monitor is unavailable.")?;
    guard.system = None;
    guard.has_cpu_sample = false;
    Ok(())
}

fn value_after(line: &str, key: &str) -> Option<String> {
    let trimmed = line.trim();
    let rest = trimmed.strip_prefix('\"')?;
    let (found_key, after_key) = rest.split_once('\"')?;
    if found_key != key { return None; }
    let value_part = after_key.trim().strip_prefix('\"')?;
    let (value, _) = value_part.split_once('\"')?;
    Some(value.to_string())
}
fn steam_roots() -> Vec<PathBuf> {
    let mut roots = Vec::new();
    #[cfg(target_os = "windows")]
    {
        for var in ["ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"] {
            if let Ok(base) = std::env::var(var) {
                for candidate in [PathBuf::from(&base).join("Steam"), PathBuf::from(&base).join("Programs/Steam")] {
                    if candidate.join("steamapps").exists() { roots.push(candidate); }
                }
            }
        }
        if let Ok(home) = std::env::var("USERPROFILE") { let p = PathBuf::from(home).join("Games/Steam"); if p.join("steamapps").exists() { roots.push(p); } }
    }
    #[cfg(target_os = "linux")]
    { if let Ok(home) = std::env::var("HOME") { for p in [PathBuf::from(&home).join(".steam/steam"), PathBuf::from(&home).join(".local/share/Steam")] { if p.join("steamapps").exists() { roots.push(p); } } } }
    roots.sort(); roots.dedup();
    // Discover additional Steam library roots from libraryfolders.vdf.
    let mut extra = Vec::new();
    for root in &roots {
        let file = root.join("steamapps/libraryfolders.vdf");
        if let Ok(text) = fs::read_to_string(file) {
            for line in text.lines() {
                if line.contains("\"path\"") {
                    if let Some(path) = value_after(line, "path") {
                        let p = PathBuf::from(path.replace("\\\\", "\\"));
                        if p.join("steamapps").exists() { extra.push(p); }
                    }
                }
            }
        }
    }
    roots.extend(extra); roots.sort(); roots.dedup(); roots
}
#[tauri::command]
fn scan_installed_games(app: tauri::AppHandle) -> Result<Vec<Game>, String> {
    let _data_guard = lock_data()?;
    let mut library = read_games(&app)?;
    let mut imported = Vec::new();
    for root in steam_roots() {
        let manifests = root.join("steamapps");
        if let Ok(entries) = fs::read_dir(manifests) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.extension().and_then(|x| x.to_str()) != Some("acf") { continue; }
                let Ok(text) = fs::read_to_string(&path) else { continue; };
                let mut app_id = String::new(); let mut name = String::new();
                for line in text.lines() {
                    if app_id.is_empty() { app_id = value_after(line, "appid").unwrap_or_default(); }
                    if name.is_empty() { name = value_after(line, "name").unwrap_or_default(); }
                }
                if app_id.is_empty() || name.is_empty() || name.starts_with("Proton") { continue; }
                if library.iter().any(|g| g.launch_kind == "steam" && g.app_id == app_id) { continue; }
                let game = Game { id: Uuid::new_v4().to_string(), name, source: "Steam".into(), launch_kind: "steam".into(), executable: String::new(), launch_args: String::new(), game_file: String::new(), artwork: String::new(), website_url: String::new(), added_at: SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs().to_string(), emulator_id: String::new(), app_id, notes: "Imported from a local Steam app manifest.".into(), is_favorite: false, genre: String::new(), background_artwork: String::new(), play_time_seconds: 0, last_played_at: 0, launch_count: 0 };
                library.push(game.clone()); imported.push(game);
            }
        }
    }
    #[cfg(target_os = "windows")]
    {
        let manifest_dir = PathBuf::from(std::env::var("ProgramData").unwrap_or_else(|_| "C:\\ProgramData".into())).join("Epic/EpicGamesLauncher/Data/Manifests");
        if let Ok(entries) = fs::read_dir(manifest_dir) {
            for entry in entries.flatten() {
                let path = entry.path(); if path.extension().and_then(|x| x.to_str()) != Some("item") { continue; }
                let Ok(text) = fs::read_to_string(path) else { continue; };
                let Ok(json) = serde_json::from_str::<serde_json::Value>(&text) else { continue; };
                let name = json["DisplayName"].as_str().unwrap_or("").trim();
                let app_name = json["AppName"].as_str().unwrap_or("").trim();
                if name.is_empty() || app_name.is_empty() || library.iter().any(|g| g.launch_kind == "epic" && g.app_id == app_name) { continue; }
                let game = Game { id: Uuid::new_v4().to_string(), name: name.into(), source: "Epic Games".into(), launch_kind: "epic".into(), executable: String::new(), launch_args: String::new(), game_file: String::new(), artwork: String::new(), website_url: String::new(), added_at: SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs().to_string(), emulator_id: String::new(), app_id: app_name.into(), notes: "Imported from a local Epic Games manifest.".into(), is_favorite: false, genre: String::new(), background_artwork: String::new(), play_time_seconds: 0, last_played_at: 0, launch_count: 0 };
                library.push(game.clone()); imported.push(game);
            }
        }
    }
    if !imported.is_empty() { write_games(&app, &library)?; }
    Ok(imported)
}

#[tauri::command]
fn pick_folder() -> Result<Option<String>, String> {
    Ok(rfd::FileDialog::new().pick_folder().map(|p| p.to_string_lossy().to_string()))
}

#[tauri::command]
fn set_game_favorite(app: tauri::AppHandle, id: String, favorite: bool) -> Result<(), String> {
    let _data_guard = lock_data()?;
    let mut games = read_games(&app)?;
    let game = games.iter_mut().find(|g| g.id == id).ok_or("Game not found.")?;
    game.is_favorite = favorite;
    write_games(&app, &games)
}

fn should_skip_scan_dir(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    ["windows", "windowsapps", "$recycle.bin", "programdata", "node_modules", "redist", "_commonredist", "support", "directx", "easyanticheat", "battleye", "__installer", "installers"]
        .iter().any(|part| lower == *part)
}
fn likely_game_exe(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    let excluded = ["setup", "installer", "uninstaller", "uninstall", "redist", "vcredist", "dxsetup", "crashreporter", "crashhandler", "easyanticheat", "battleye", "vc_redist", "dotnet"];
    !excluded.iter().any(|part| lower.contains(part))
}
fn scan_game_folder_impl(folder: String) -> Result<Vec<GameCandidate>, String> {
    let root = PathBuf::from(&folder);
    if !root.is_dir() { return Err("Choose an existing folder to scan.".into()); }
    let mut stack = vec![(root, 0usize)];
    let mut found = Vec::new();
    let mut visited = 0usize;
    while let Some((dir, depth)) = stack.pop() {
        if depth > 6 || visited >= 20_000 || found.len() >= 400 { continue; }
        let entries = match fs::read_dir(&dir) { Ok(e) => e, Err(_) => continue };
        for entry in entries.flatten() {
            visited += 1;
            if visited >= 20_000 { break; }
            let path = entry.path();
            let Ok(kind) = entry.file_type() else { continue; };
            if kind.is_symlink() { continue; }
            if kind.is_dir() {
                let name = entry.file_name().to_string_lossy().to_string();
                if !should_skip_scan_dir(&name) { stack.push((path, depth + 1)); }
            } else if kind.is_file() && path.extension().and_then(|x| x.to_str()).map(|x| x.eq_ignore_ascii_case("exe")).unwrap_or(false) {
                let file_name = path.file_stem().and_then(|x| x.to_str()).unwrap_or("Unknown game");
                if likely_game_exe(file_name) {
                    found.push(GameCandidate { name: file_name.replace('_', " ").replace('.', " "), executable: path.to_string_lossy().to_string() });
                }
            }
        }
    }
    found.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    found.dedup_by(|a, b| a.executable.eq_ignore_ascii_case(&b.executable));
    Ok(found)
}

#[tauri::command]
async fn scan_game_folder(folder: String) -> Result<Vec<GameCandidate>, String> {
    tauri::async_runtime::spawn_blocking(move || scan_game_folder_impl(folder))
        .await.map_err(|error| error.to_string())?
}

#[tauri::command]
fn import_scanned_games(app: tauri::AppHandle, candidates: Vec<GameCandidate>) -> Result<Vec<Game>, String> {
    let _data_guard = lock_data()?;
    let mut library = read_games(&app)?;
    let mut imported = Vec::new();
    for candidate in candidates.into_iter().take(400) {
        let path = PathBuf::from(&candidate.executable);
        if !path.is_file() || path.extension().and_then(|x| x.to_str()).map(|x| x.eq_ignore_ascii_case("exe")) != Some(true) { continue; }
        if library.iter().any(|g| g.executable.eq_ignore_ascii_case(&candidate.executable)) { continue; }
        let detected_name = if candidate.name.trim().is_empty() {
            path.file_stem().and_then(|name| name.to_str()).unwrap_or("Unknown game").to_string()
        } else {
            candidate.name.trim().to_string()
        };
        let game = Game {
            id: Uuid::new_v4().to_string(), name: detected_name, source: "Local PC".into(), launch_kind: "local".into(),
            executable: candidate.executable.clone(), launch_args: String::new(), game_file: String::new(),
            artwork: extract_exe_icon_data(&candidate.executable).ok().flatten().unwrap_or_default(), website_url: String::new(),
            added_at: SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs().to_string(), emulator_id: String::new(), app_id: String::new(),
            notes: "Discovered in a user-selected folder. Verify the executable before launching.".into(), is_favorite: false,
            genre: String::new(), background_artwork: String::new(), play_time_seconds: 0, last_played_at: 0, launch_count: 0,
        };
        library.push(game.clone()); imported.push(game);
    }
    if !imported.is_empty() { write_games(&app, &library)?; }
    Ok(imported)
}

#[tauri::command]
fn search_artwork(app: tauri::AppHandle, query: String) -> Result<Vec<String>, String> {
    if query.trim().is_empty() { return Err("Enter a game title to search.".into()); }
    let key = { let _guard = lock_data()?; read_settings(&app)?.steamgriddb_key };
    if key.trim().is_empty() { return Err("Add your SteamGridDB API key in Settings to search for artwork. Only the game title is sent; game files are never uploaded.".into()); }
    let client = reqwest::blocking::Client::builder().timeout(Duration::from_secs(15)).build().map_err(|e| e.to_string())?;
    let search_url = format!("https://www.steamgriddb.com/api/v2/search/autocomplete/{}", urlencoding(query.trim()));
    let response = client.get(search_url).header("Authorization", format!("Bearer {}", key)).send().map_err(|e| format!("Artwork search failed: {e}"))?;
    if !response.status().is_success() { return Err(format!("SteamGridDB returned HTTP {}. Check the API key.", response.status())); }
    let json: serde_json::Value = response.json().map_err(|e| e.to_string())?;
    let ids = json["data"].as_array().ok_or("No matching game was found.")?;
    let mut urls = Vec::new();
    for item in ids.iter().take(4) {
        let Some(id) = item["id"].as_u64() else { continue; };
        let result = client.get(format!("https://www.steamgriddb.com/api/v2/grids/game/{id}?dimensions=600x900"))
            .header("Authorization", format!("Bearer {}", key)).send().map_err(|e| e.to_string())?;
        if !result.status().is_success() { continue; }
        let data: serde_json::Value = result.json().map_err(|e| e.to_string())?;
        if let Some(items) = data["data"].as_array() {
            for item in items.iter().take(6) { if let Some(url) = item["url"].as_str() { urls.push(url.to_string()); } }
        }
        if urls.len() >= 12 { break; }
    }
    urls.dedup();
    if urls.is_empty() { return Err("No artwork images were returned for this game.".into()); }
    Ok(urls)
}
fn urlencoding(input: &str) -> String {
    input.bytes().map(|b| if b.is_ascii_alphanumeric() || b"-_.~".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") }).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn replace_tokens_substitutes_game_paths_without_taking_game_ownership() {
        let game = Game {
            game_file: r#"C:\Games Folder\Sample.iso"#.into(),
            executable: r#"C:\Emulators\pcsx2.exe"#.into(),
            ..Game::default()
        };
        let args = replace_tokens(r#"--fullscreen "{game}" --working-dir "{game_dir}" {exe}"#, &game).unwrap();
        assert_eq!(args[0], "--fullscreen");
        assert_eq!(args[1], r#"C:\Games Folder\Sample.iso"#);
        assert_eq!(args[2], "--working-dir");
        assert_eq!(args[3], r#"C:\Games Folder"#);
        assert_eq!(args[4], r#"C:\Emulators\pcsx2.exe"#);
    }

    #[test]
    fn command_line_keeps_quoted_paths_as_one_argument() {
        let args = split_command_line(r#"--fullscreen "C:\Games Folder\My Game.iso" --fastboot"#).unwrap();
        assert_eq!(args, vec!["--fullscreen".to_string(), r#"C:\Games Folder\My Game.iso"#.to_string(), "--fastboot".to_string()]);
    }

    #[test]
    fn command_line_rejects_unmatched_quotes() {
        assert!(split_command_line(r#"--game "C:\Games\broken.iso"#).is_err());
    }

    #[test]
    fn command_line_preserves_windows_backslashes_and_escaped_quotes() {
        let args = split_command_line(r#"--path "C:\Games Folder\My Game.iso" --label "The \"Best\" Game""#).unwrap();
        assert_eq!(args[1], r#"C:\Games Folder\My Game.iso"#);
        assert_eq!(args[3], r#"The "Best" Game"#);
    }

    #[test]
    fn steam_manifest_values_are_parsed() {
        assert_eq!(value_after(r#"    "appid" "12345""#, "appid"), Some("12345".into()));
        assert_eq!(value_after(r#"    "name" "Sample Game""#, "name"), Some("Sample Game".into()));
    }

    #[test]
    fn legacy_game_records_without_source_load_with_safe_defaults() {
        let legacy = r#"[{"id":"old-1","name":"Legacy Game","launchKind":"local","executable":"C:\\Games\\game.exe","launchArgs":"","gameFile":"","artwork":"","addedAt":"123","emulatorId":"","appId":"","notes":""}]"#;
        let games: Vec<Game> = serde_json::from_str(legacy).unwrap();
        assert_eq!(games.len(), 1);
        assert_eq!(games[0].name, "Legacy Game");
        assert_eq!(games[0].source, "");
        assert_eq!(games[0].website_url, "");
        assert!(!games[0].is_favorite);
    }

    #[test]
    fn settings_without_language_defaults_to_english() {
        let settings: Settings = serde_json::from_str(r#"{"steamgriddbKey":"","autoArtwork":true,"monitorHotkey":"F9"}"#).unwrap();
        assert_eq!(settings.language, "en");
        assert!(settings.animations_enabled);
        assert_eq!(settings.animation_intensity, "Balanced");
        assert!(!settings.launch_on_startup);
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn windows_argument_quoting_preserves_paths_with_spaces_and_quotes() {
        assert_eq!(quote_windows_argument(r#"C:\Games Folder\My Game.exe"#), r#""C:\Games Folder\My Game.exe""#);
        assert_eq!(quote_windows_argument("a\"b"), r#""a\"b""#);
    }


    #[test]
    fn game_website_validation_accepts_http_and_https_and_rejects_other_schemes() {
        assert!(validate_website_url("https://example.com/game").is_ok());
        assert!(validate_website_url("HTTPS://EXAMPLE.COM/game").is_ok());
        assert!(validate_website_url("http://localhost:8080/game").is_ok());
        assert!(validate_website_url("").is_ok());
        assert!(validate_website_url("javascript:alert(1)").is_err());
        assert!(validate_website_url("https://bad host.example").is_err());
    }

    #[test]
    fn image_references_allow_http_and_supported_data_images_only() {
        assert!(validate_image_reference("https://cdn.example/game.png", 1024, "Artwork").is_ok());
        assert!(validate_image_reference("data:image/png;base64,AAAA", 1024, "Artwork").is_ok());
        assert!(validate_image_reference("data:image/jpeg;base64,AAAA", 1024, "Artwork").is_ok());
        assert!(validate_image_reference("file:///C:/secret.txt", 1024, "Artwork").is_err());
        assert!(validate_image_reference("javascript:alert(1)", 1024, "Artwork").is_err());
    }

    #[test]
    fn game_slice_can_be_written_and_read_back() {
        let path = std::env::temp_dir().join(format!("xo-launcher-test-{}.json", Uuid::new_v4()));
        let values = vec!["one".to_string(), "two".to_string()];
        write_json(path.clone(), values.as_slice()).unwrap();
        let restored: Vec<String> = read_json(path.clone()).unwrap();
        assert_eq!(restored, values);
        let _ = fs::remove_file(path);
    }

    #[test]
    fn scan_filters_common_installers_and_support_folders() {
        assert!(!likely_game_exe("uninstall_game"));
        assert!(!likely_game_exe("VC_redist.x64"));
        assert!(likely_game_exe("TheGame-Win64-Shipping"));
        assert!(should_skip_scan_dir("Redist"));
        assert!(!should_skip_scan_dir("GameData"));
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            get_games, get_emulators, get_settings, save_settings, pick_executable, pick_game_file, pick_image,
            read_artwork_data, get_executable_artwork, add_game, remove_game, update_game_artwork, update_game_background, update_game_details, open_game_website, add_emulator,
            remove_emulator, launch_game, get_system_info, scan_installed_games, search_artwork,
            pick_folder, scan_game_folder, import_scanned_games, set_game_favorite, stop_system_info
        ])
        .manage(Mutex::new(SystemMonitor::default()))
        .run(tauri::generate_context!())
        .expect("error while running XO Launcher");
}
