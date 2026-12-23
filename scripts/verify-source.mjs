import fs from 'node:fs';

const app = fs.readFileSync('src/App.tsx', 'utf8');
const styles = fs.readFileSync('src/styles.css', 'utf8');
const rust = fs.readFileSync('src-tauri/src/lib.rs', 'utf8');
const tauri = JSON.parse(fs.readFileSync('src-tauri/tauri.conf.json', 'utf8'));
const cargo = fs.readFileSync('src-tauri/Cargo.toml', 'utf8');
const build = fs.readFileSync('build-windows.bat', 'utf8');
const failures = [];

function check(condition, message) {
  if (!condition) failures.push(message);
  else console.log(`[OK] ${message}`);
}

const cargoVersion = cargo.match(/^version\s*=\s*"([^"]+)"/m)?.[1];
const packageVersion = JSON.parse(fs.readFileSync('package.json', 'utf8')).version;
check(packageVersion === tauri.version && packageVersion === cargoVersion, 'Package, Tauri and Cargo versions are synchronized');
check(/language:\s*"en"/.test(fs.readFileSync('src/App.tsx', 'utf8')), 'English is the new-install default language');
check(rust.includes('fn set_windows_startup') && rust.includes('launch_on_startup'), 'Windows startup preference has a Rust implementation');
check(app.includes('onContextMenu={(event)') && app.includes('selectGame(game)'), 'Game selection is wired to right-click');
check(app.includes('className="hero-artwork-wrap"') && styles.includes('.cinematic-backdrop'), 'Selected game artwork and cinematic backdrop are present');
check(app.includes('className="monitor-panel monitor-dock"') && /\.monitor-panel\.monitor-dock\{[^}]*position:fixed;[^}]*bottom:/s.test(styles), 'Performance monitoring is fixed to the bottom edge');
check(app.includes('animationsEnabled') && app.includes('animationIntensity'), 'Animation enable/disable and intensity settings are present');
check(app.includes('playTimeSeconds') && app.includes('lastPlayedAt') && app.includes('launchCount') && app.includes('sortBy === \"lastPlayed\"'), 'Playtime, last-played and launch statistics are surfaced');
check(app.includes('backgroundArtwork') && app.includes('update_game_background') && app.includes('genre'), 'Per-game backgrounds and simple genre labels are wired');
check(app.includes('addEventListener(\"focus\"') && app.includes('refreshLibrary()'), 'Library stats refresh when the app regains focus');
check(!/sidebar|side-bar|left-nav|right-nav/i.test(app + '\n' + styles), 'No side navigation is present');
check(/replace_tokens\(&template,\s*&game\)/.test(rust), 'Game token replacement borrows Game instead of moving it');
check(/websiteUrl:\s*string/.test(app) && /website_url:\s*String/.test(rust), 'Website URL is stored in each game with backward-compatible Rust defaults');
check(app.includes('modal === \"editGame\"') && app.includes('update_game_details') && app.includes('Save Changes'), 'Game details can be edited and saved repeatedly');
check(app.includes('setEditExecutable') && app.includes('setEditGameFile') && app.includes('browseEditedExecutable'), 'Game executable and ROM locations can be edited');
check(app.includes('open_game_website') && rust.includes('fn validate_website_url'), 'Game website links are validated before opening');
check(rust.includes('fn validate_image_reference') && rust.includes('image_references_allow_http_and_supported_data_images_only'), 'Game artwork and background image references are restricted to supported safe formats');
check(/websiteUrl,\s*emulatorId/.test(app), 'Manual game creation persists the optional website URL');
check(/website_url:\s*String/.test(rust) && /#\[serde\(default\)\][\s\S]{0,40}website_url/.test(rust), 'Old library entries receive a safe empty website URL default');
check(/game\.executable = executable/.test(rust) && /game\.game_file = game_file/.test(rust), 'Game executable and ROM paths are updated in persistent storage');
check(app.includes('chooseEditImage') && app.includes('setEditArtwork("")') && app.includes('setEditBackgroundArtwork("")'), 'Artwork and background can be replaced or cleared multiple times');
check(!/optimizer|game_optim/i.test(app + '\n' + rust), 'Optimizer features remain removed');
check(fs.existsSync('src-tauri/icons/icon.ico'), 'Windows installer icon exists');
check(/call\s+npm\.cmd\s+install/i.test(build) && /call\s+npm\.cmd\s+run\s+build/i.test(build), 'Windows builder uses CALL for npm batch invocations');

const invokeNames = new Set([...app.matchAll(/\binvoke(?:<[^>]+>)?\(\s*["']([^"']+)["']/g)].map((match) => match[1]));
const handler = rust.match(/tauri::generate_handler!\s*\[([\s\S]*?)\]\)/);
const registered = new Set((handler?.[1] ?? '').split(',').map((name) => name.trim()).filter(Boolean));
const missing = [...invokeNames].filter((name) => !registered.has(name));
check(Boolean(handler) && missing.length === 0, missing.length ? `Frontend command registration missing: ${missing.join(', ')}` : 'Every frontend invoke command is registered in Tauri');

if (failures.length) {
  console.error('\nSource verification failed:');
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log('\nSource verification passed. This is a static pre-build check, not a substitute for Rust/Windows compilation.');
