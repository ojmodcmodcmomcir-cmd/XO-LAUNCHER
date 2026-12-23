import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, FormEvent, ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";

type Game = {
  id: string; name: string; source: string; launchKind: string; executable: string;
  launchArgs: string; gameFile: string; artwork: string; websiteUrl: string; addedAt: string;
  emulatorId: string; appId: string; notes: string; isFavorite: boolean;
  genre: string; backgroundArtwork: string; playTimeSeconds: number; lastPlayedAt: number; launchCount: number;
};
type Emulator = { id: string; name: string; executable: string; argsTemplate: string; platform: string };
type Settings = {
  steamgriddbKey: string; autoArtwork: boolean; monitorHotkey: string; language: "ar" | "en";
  animationsEnabled: boolean; animationIntensity: "Subtle" | "Balanced"; launchOnStartup: boolean;
};
type SystemInfo = {
  os: string; architecture: string; cpuName: string; cpuUsagePercent: number | null;
  totalRamGb: number; usedRamGb: number; availableRamGb: number; ramUsagePercent: number;
  nvidiaGpu: string | null; gpuUsagePercent: number | null; gpuMemoryUsedMb: number | null;
  gpuMemoryTotalMb: number | null; gpuTemperatureC: number | null; telemetryNote: string;
};
type Candidate = { name: string; executable: string };
type Page = "home" | "library" | "favorites" | "emulators" | "settings";

const defaultSettings: Settings = {
  steamgriddbKey: "", autoArtwork: true, monitorHotkey: "F9", language: "en",
  animationsEnabled: true, animationIntensity: "Balanced", launchOnStartup: false,
};
const filters = ["All", "Steam", "Epic Games", "Local PC", "GOG / Other Store", "External launcher", "Emulator"];

function App() {
  const [games, setGames] = useState<Game[]>([]);
  const [emulators, setEmulators] = useState<Emulator[]>([]);
  const [settings, setSettings] = useState<Settings>(defaultSettings);
  const isEnglish = settings.language === "en";
  const tx = (ar: string, en: string) => isEnglish ? en : ar;
  const [systemInfo, setSystemInfo] = useState<SystemInfo | null>(null);
  const [monitoring, setMonitoring] = useState(false);
  const [page, setPage] = useState<Page>("home");
  const [selectedId, setSelectedId] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All");
  const [sortBy, setSortBy] = useState<"recent" | "name" | "source" | "lastPlayed">("recent");
  const [message, setMessage] = useState("Welcome to XO Launcher");
  const [busy, setBusy] = useState(false);
  const [modal, setModal] = useState<"" | "add" | "scan" | "manual" | "artwork" | "editGame">("");
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [candidateSelection, setCandidateSelection] = useState<string[]>([]);
  const [artGame, setArtGame] = useState<Game | null>(null);
  const [artResults, setArtResults] = useState<string[]>([]);
  const [editingGame, setEditingGame] = useState<Game | null>(null);
  const [editName, setEditName] = useState("");
  const [editGenre, setEditGenre] = useState("");
  const [editExecutable, setEditExecutable] = useState("");
  const [editGameFile, setEditGameFile] = useState("");
  const [editWebsiteUrl, setEditWebsiteUrl] = useState("");
  const [editArtwork, setEditArtwork] = useState("");
  const [editBackgroundArtwork, setEditBackgroundArtwork] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);

  const [gameName, setGameName] = useState("");
  const [gameGenre, setGameGenre] = useState("");
  const [gameSource, setGameSource] = useState("Local PC");
  const [launchKind, setLaunchKind] = useState("local");
  const [executable, setExecutable] = useState("");
  const [launchArgs, setLaunchArgs] = useState("");
  const [gameFile, setGameFile] = useState("");
  const [appId, setAppId] = useState("");
  const [emulatorId, setEmulatorId] = useState("");
  const [artwork, setArtwork] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");

  const [emuName, setEmuName] = useState("");
  const [emuExe, setEmuExe] = useState("");
  const [emuArgs, setEmuArgs] = useState("{game}");
  const [emuPlatform, setEmuPlatform] = useState("PlayStation 2");

  const refreshLibrary = useCallback(async () => {
    try {
      const [gameData, emulatorData, savedSettings] = await Promise.all([
        invoke<Game[]>("get_games"), invoke<Emulator[]>("get_emulators"), invoke<Settings>("get_settings"),
      ]);
      setGames(gameData);
      setEmulators(emulatorData);
      setSettings({ ...defaultSettings, ...savedSettings });
      setSelectedId((current) => current && gameData.some((g) => g.id === current) ? current : (gameData[gameData.length - 1]?.id ?? ""));
    } catch (error) {
      setMessage(tx(`تعذر تحميل بيانات التطبيق: ${String(error)}`, `Could not load application data: ${String(error)}`));
    }
  }, [isEnglish]);

  useEffect(() => { void refreshLibrary(); }, [refreshLibrary]);

  // Refresh playtime and last-played details when the player returns from a game.
  useEffect(() => {
    let refreshTimer = 0;
    const onWindowFocus = () => {
      window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => { void refreshLibrary(); }, 500);
    };
    window.addEventListener("focus", onWindowFocus);
    return () => {
      window.removeEventListener("focus", onWindowFocus);
      window.clearTimeout(refreshTimer);
    };
  }, [refreshLibrary]);

  // Monitoring is opt-in. No system telemetry command runs while this is false.
  useEffect(() => {
    if (!monitoring) {
      setSystemInfo(null);
      void invoke("stop_system_info").catch(() => undefined);
      return;
    }
    setSystemInfo(null);
    let alive = true;
    let requestPending = false;
    const update = async () => {
      if (requestPending || !alive) return;
      requestPending = true;
      try {
        const info = await invoke<SystemInfo>("get_system_info");
        if (alive) setSystemInfo(info);
      } catch (error) {
        if (alive) setMessage(tx(`تعذرت قراءة الأداء: ${String(error)}`, `Could not read performance data: ${String(error)}`));
      } finally {
        requestPending = false;
      }
    };
    void update();
    const timer = window.setInterval(() => { void update(); }, 2000);
    return () => { alive = false; window.clearInterval(timer); void invoke("stop_system_info").catch(() => undefined); };
  }, [monitoring, isEnglish]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault(); searchRef.current?.focus();
      }
      const hotkey = settings.monitorHotkey.trim().toLowerCase();
      const target = event.target as HTMLElement | null;
      const editing = !!target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
      if (!event.repeat && hotkey && event.key.toLowerCase() === hotkey && (!editing || /^f\d{1,2}$/i.test(hotkey))) {
        event.preventDefault(); setMonitoring((value) => !value);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [settings.monitorHotkey]);

  const filteredGames = useMemo(() => {
    const q = search.trim().toLocaleLowerCase();
    const results = games.filter((game) => {
      const linkedEmulator = emulators.find((item) => item.id === game.emulatorId);
      const searchable = [game.name, game.source, game.launchKind, game.notes, game.appId, game.genre, linkedEmulator?.name ?? "", linkedEmulator?.platform ?? ""].join(" ").toLocaleLowerCase();
      const matchesText = !q || q.split(/\s+/).every((token) => searchable.includes(token));
      const matchesFilter = filter === "All" || game.source === filter || (filter === "Emulator" && game.launchKind === "emulator");
      const matchesPage = page !== "favorites" || game.isFavorite;
      return matchesText && matchesFilter && matchesPage;
    });
    results.sort((a, b) => {
      if (sortBy === "name") return a.name.localeCompare(b.name, isEnglish ? "en" : "ar", { sensitivity: "base" });
      if (sortBy === "source") return a.source.localeCompare(b.source, isEnglish ? "en" : "ar", { sensitivity: "base" }) || a.name.localeCompare(b.name, isEnglish ? "en" : "ar", { sensitivity: "base" });
      if (sortBy === "lastPlayed") return (b.lastPlayedAt || 0) - (a.lastPlayedAt || 0);
      return Number(b.addedAt || 0) - Number(a.addedAt || 0);
    });
    return results;
  }, [games, emulators, search, filter, page, sortBy, isEnglish]);

  const selectedGame = filteredGames.find((game) => game.id === selectedId) ?? filteredGames[0] ?? null;
  const selectGame = (game: Game) => setSelectedId(game.id);
  const goTo = (next: Page) => { setPage(next); setSearch(""); setFilter("All"); };

  async function launchGame(game: Game) {
    try {
      setMessage(await invoke<string>("launch_game", { id: game.id }));
      await refreshLibrary();
    } catch (error) {
      setMessage(tx(`تعذر تشغيل ${game.name}: ${String(error)}`, `Could not launch ${game.name}: ${String(error)}`));
    }
  }

  async function toggleFavorite(game: Game) {
    try { await invoke("set_game_favorite", { id: game.id, favorite: !game.isFavorite }); await refreshLibrary(); }
    catch (error) { setMessage(String(error)); }
  }

  async function scanSelectedFolder() {
    try {
      const folder = await invoke<string | null>("pick_folder");
      if (!folder) return;
      setBusy(true); setMessage(tx("جارٍ فحص المجلد بحثاً عن الألعاب...", "Scanning the selected folder for games…"));
      const found = await invoke<Candidate[]>("scan_game_folder", { folder });
      setCandidates(found);
      setCandidateSelection(found.map((item) => item.executable));
      setModal("scan");
      setMessage(found.length ? tx(`تم العثور على ${found.length} ملفاً مرشحاً. راجع القائمة قبل الإضافة.`, `Found ${found.length} candidate files. Review them before importing.`) : tx("لم يتم العثور على ملفات ألعاب تنفيذية في هذا المجلد.", "No game executables were found in this folder."));
    } catch (error) { setMessage(tx(`فشل فحص المجلد: ${String(error)}`, `Folder scan failed: ${String(error)}`)); }
    finally { setBusy(false); }
  }

  async function scanStores() {
    setBusy(true);
    try {
      const imported = await invoke<Game[]>("scan_installed_games");
      await refreshLibrary();
      setMessage(imported.length ? tx(`تمت إضافة ${imported.length} لعبة من Steam أو Epic.`, `Imported ${imported.length} game(s) from Steam or Epic.`) : tx("لم يتم العثور على ألعاب جديدة في مسارات Steam وEpic القياسية.", "No new games were found in standard Steam and Epic locations."));
      setModal("");
    } catch (error) { setMessage(tx(`تعذر فحص المتاجر: ${String(error)}`, `Could not scan stores: ${String(error)}`)); }
    finally { setBusy(false); }
  }

  async function importCandidates() {
    const selected = candidates.filter((item) => candidateSelection.includes(item.executable));
    if (selected.length === 0) { setMessage(tx("حدد لعبة واحدة على الأقل قبل الإضافة.", "Select at least one game before importing.")); return; }
    setBusy(true);
    try {
      const imported = await invoke<Game[]>("import_scanned_games", { candidates: selected });
      await refreshLibrary(); setModal(""); setPage("library");
      if (imported.length > 0) {
        setMessage(tx(`تمت إضافة ${imported.length} لعبة إلى مكتبتك بنجاح.`, `Successfully added ${imported.length} game(s) to your library.`));
      } else {
        setMessage(tx("لم تُضف ألعاب جديدة. قد تكون الملفات مكررة أو لم تعد موجودة. جرّب فحص مجلد آخر.", "No new games were added. The selected files may already exist or no longer be available. Try scanning another folder."));
      }
    } catch (error) { setMessage(`${tx("تعذرت إضافة الألعاب", "Could not add games")}: ${String(error)}`); }
    finally { setBusy(false); }
  }

  async function browseExecutable() {
    try {
      const path = await invoke<string | null>("pick_executable");
      if (path) {
        setExecutable(path);
        if (!artwork) {
          try { const iconData = await invoke<string | null>("get_executable_artwork", { path }); if (iconData) setArtwork(iconData); }
          catch { /* icon extraction is optional; the game can still be added */ }
        }
      }
    } catch (error) { setMessage(String(error)); }
  }
  async function browseGameFile() {
    try { const path = await invoke<string | null>("pick_game_file"); if (path) setGameFile(path); }
    catch (error) { setMessage(String(error)); }
  }

  async function addManualGame(event: FormEvent) {
    event.preventDefault(); setBusy(true);
    try {
      await invoke("add_game", { name: gameName, source: gameSource, launchKind, executable, launchArgs, gameFile, artwork, websiteUrl, emulatorId, appId, genre: gameGenre });
      setGameName(""); setGameGenre(""); setExecutable(""); setLaunchArgs(""); setGameFile(""); setArtwork(""); setWebsiteUrl(""); setAppId("");
      await refreshLibrary(); setModal(""); setPage("library"); setMessage(tx("تمت إضافة اللعبة إلى مكتبتك.", "Game added to your library."));
    } catch (error) { setMessage(String(error)); }
    finally { setBusy(false); }
  }

  async function addEmulator(event: FormEvent) {
    event.preventDefault(); setBusy(true);
    try {
      await invoke("add_emulator", { name: emuName, executable: emuExe, argsTemplate: emuArgs, platform: emuPlatform });
      setEmuName(""); setEmuExe(""); await refreshLibrary(); setMessage(tx("تم حفظ ملف تعريف المحاكي.", "Emulator profile saved."));
    } catch (error) { setMessage(String(error)); }
    finally { setBusy(false); }
  }

  async function browseEmulator() {
    try { const path = await invoke<string | null>("pick_executable"); if (path) setEmuExe(path); }
    catch (error) { setMessage(String(error)); }
  }

  async function saveSettings() {
    try { await invoke("save_settings", { settings }); setMessage(tx("تم حفظ الإعدادات محلياً.", "Settings saved locally.")); }
    catch (error) { setMessage(String(error)); }
  }

  async function removeGame(game: Game) {
    if (!window.confirm(tx(`إزالة ${game.name} من المكتبة؟ لن يتم حذف ملفات اللعبة.`, `Remove ${game.name} from the library? Its game files will not be deleted.`))) return;
    try { await invoke("remove_game", { id: game.id }); await refreshLibrary(); setMessage(tx("تمت إزالة اللعبة من المكتبة، ولم يتم حذف ملفاتها.", "Game removed from the library. Its files were not deleted.")); }
    catch (error) { setMessage(String(error)); }
  }

  async function searchArtwork(game: Game) {
    setArtGame(game); setArtResults([]); setModal("artwork");
    try { const results = await invoke<string[]>("search_artwork", { query: game.name }); setArtResults(results); }
    catch (error) { setMessage(String(error)); }
  }

  async function applyArtwork(url: string) {
    if (!artGame) return;
    try { await invoke("update_game_artwork", { id: artGame.id, artwork: url }); await refreshLibrary(); setModal(""); setMessage(tx("تم تحديث صورة اللعبة.", "Game artwork updated.")); }
    catch (error) { setMessage(String(error)); }
  }

  async function chooseLocalArtwork() {
    try {
      const path = await invoke<string | null>("pick_image");
      if (path) { const data = await invoke<string>("read_artwork_data", { path }); setArtwork(data); }
    } catch (error) { setMessage(String(error)); }
  }

  async function chooseGameBackground(game: Game) {
    try {
      const path = await invoke<string | null>("pick_image");
      if (!path) return;
      const data = await invoke<string>("read_artwork_data", { path });
      await invoke("update_game_background", { id: game.id, backgroundArtwork: data });
      await refreshLibrary();
      setMessage(tx(`تم تحديث خلفية ${game.name}.`, `${game.name} backdrop updated.`));
    } catch (error) {
      setMessage(tx(`تعذر تحديث الخلفية: ${String(error)}`, `Could not update backdrop: ${String(error)}`));
    }
  }

  function openEditGame(game: Game) {
    setEditingGame(game);
    setEditName(game.name);
    setEditGenre(game.genre || "");
    setEditExecutable(game.executable || "");
    setEditGameFile(game.gameFile || "");
    setEditWebsiteUrl(game.websiteUrl || "");
    setEditArtwork(game.artwork || "");
    setEditBackgroundArtwork(game.backgroundArtwork || "");
    setModal("editGame");
  }

  async function browseEditedExecutable() {
    try {
      const path = await invoke<string | null>("pick_executable");
      if (!path) return;
      setEditExecutable(path);
      try {
        const iconData = await invoke<string | null>("get_executable_artwork", { path });
        if (iconData) setEditArtwork(iconData);
      } catch { /* icon extraction is optional */ }
    } catch (error) { setMessage(String(error)); }
  }

  async function browseEditedGameFile() {
    try {
      const path = await invoke<string | null>("pick_game_file");
      if (path) setEditGameFile(path);
    } catch (error) { setMessage(String(error)); }
  }

  async function chooseEditImage(target: "artwork" | "background") {
    try {
      const path = await invoke<string | null>("pick_image");
      if (!path) return;
      const data = await invoke<string>("read_artwork_data", { path });
      if (target === "artwork") setEditArtwork(data);
      else setEditBackgroundArtwork(data);
    } catch (error) {
      setMessage(tx(`تعذر قراءة الصورة: ${String(error)}`, `Could not read the selected image: ${String(error)}`));
    }
  }

  async function saveGameDetails(event: FormEvent) {
    event.preventDefault();
    if (!editingGame) return;
    setBusy(true);
    try {
      await invoke("update_game_details", {
        id: editingGame.id,
        name: editName,
        genre: editGenre,
        executable: editExecutable,
        gameFile: editGameFile,
        websiteUrl: editWebsiteUrl,
        artwork: editArtwork,
        backgroundArtwork: editBackgroundArtwork,
      });
      await refreshLibrary();
      setModal("");
      setEditingGame(null);
      setMessage(tx("تم حفظ تعديلات اللعبة. يمكنك تعديلها مرة أخرى في أي وقت.", "Game details saved. You can edit them again at any time."));
    } catch (error) {
      setMessage(tx(`تعذر حفظ تعديلات اللعبة: ${String(error)}`, `Could not save game changes: ${String(error)}`));
    } finally { setBusy(false); }
  }

  async function openGameWebsite(game: Game) {
    if (!game.websiteUrl?.trim()) {
      setMessage(tx("أضف رابط موقع اللعبة من نافذة تعديل اللعبة أولاً.", "Add the game's website in Edit Game first."));
      return;
    }
    try { await invoke("open_game_website", { url: game.websiteUrl }); }
    catch (error) { setMessage(tx(`تعذر فتح موقع اللعبة: ${String(error)}`, `Could not open game website: ${String(error)}`)); }
  }

  const carouselItems = useMemo(() => {
    if (!filteredGames.length) return [];
    const activeIndex = Math.max(0, filteredGames.findIndex((game) => game.id === (selectedGame?.id ?? "")));
    const visibleCount = Math.min(5, filteredGames.length);
    const leftCount = Math.floor(visibleCount / 2);
    const startIndex = activeIndex - leftCount;
    return Array.from({ length: visibleCount }, (_, position) => {
      const offset = position - leftCount;
      const index = (startIndex + position + filteredGames.length) % filteredGames.length;
      return { game: filteredGames[index], offset };
    });
  }, [filteredGames, selectedGame?.id]);

  function moveCarousel(direction: number) {
    if (!filteredGames.length || !selectedGame) return;
    const index = filteredGames.findIndex((game) => game.id === selectedGame.id);
    setSelectedId(filteredGames[(index + direction + filteredGames.length) % filteredGames.length].id);
  }

  return (
    <div className={`xo-app ${settings.animationsEnabled ? `motion-${settings.animationIntensity.toLowerCase()}` : "motion-off"}`} dir={isEnglish ? "ltr" : "rtl"}>
      <header className="topbar" dir="ltr">
        <button className="brand" onClick={() => goTo("home")} aria-label="XO Launcher Home">
          <span className="brand-symbol">XO</span>
          <span className="brand-copy"><strong>XO LAUNCHER</strong><small>YOUR GAMES. ONE PLACE.</small></span>
        </button>
        <div className="topbar-controls" dir={isEnglish ? "ltr" : "rtl"}>
          <div className="global-search" role="search">
            <span className="search-symbol">⌕</span>
            <input ref={searchRef} value={search} onChange={(event) => { setSearch(event.target.value); if (page === "home" && event.target.value) setPage("library"); }} placeholder={tx("ابحث عن اسم لعبة أو متجر أو محاكي أو منصة...", "Search games, stores, emulators or platforms...")} aria-label={tx("البحث في مكتبة الألعاب", "Search your game library")} />
            {search ? <button className="global-search-clear" onClick={() => { setSearch(""); searchRef.current?.focus(); }} aria-label={tx("مسح البحث", "Clear search")}>×</button> : <kbd>Ctrl K</kbd>}
          </div>
          <button className={`top-action ${page === "library" ? "active" : ""}`} onClick={() => goTo("library")}><span>▦</span> {tx("المكتبة", "Library")}</button>
          <button className={`top-action ${page === "favorites" ? "active" : ""}`} onClick={() => goTo("favorites")}><span>♡</span> {tx("المفضلة", "Favorites")}</button>
          <button className="top-action" onClick={() => { setModal("add"); }}><span>＋</span> {tx("إضافة ألعاب", "Add Games")}</button>
          <button className={`top-action ${page === "emulators" ? "active" : ""}`} onClick={() => goTo("emulators")}><span>⌘</span> {tx("المحاكيات", "Emulators")}</button>
          <button className={`top-action icon-action ${page === "settings" ? "active" : ""}`} onClick={() => goTo("settings")} title={tx("الإعدادات", "Settings")} aria-label={tx("الإعدادات", "Settings")}>⚙</button>
        </div>
      </header>

      <main className="main-content">
        {page === "home" && <section className="cinematic-home" aria-label={tx("الواجهة الرئيسية", "Home screen")}>
          <div className="cinematic-backdrop" key={selectedGame?.id ?? "empty"} style={(selectedGame?.backgroundArtwork || selectedGame?.artwork) ? { backgroundImage: `url("${selectedGame.backgroundArtwork || selectedGame.artwork}")` } : undefined} />
          <div className="cinematic-scrim" />
          <div className="cinematic-grain" />
          <div className="hero-content" key={selectedGame?.id ?? "empty-content"}>
            {selectedGame?.artwork && <div className="hero-artwork-wrap"><img className="hero-artwork" src={selectedGame.artwork} alt={tx(`غلاف ${selectedGame.name}`, `${selectedGame.name} artwork`)} /></div>}
            <div className="hero-overline"><span className="gold-line" />{selectedGame ? tx("اللعبة المحددة", "NOW SELECTED") : tx("تجربة ألعابك", "YOUR GAMING SPACE")}</div>
            <div className="hero-tags">
              {selectedGame && <><span className="hero-tag">{selectedGame.source}</span><span className="hero-tag hero-genre">{selectedGame.genre || tx("التصنيف غير محدد", "GENRE NOT SET")}</span></>}
              <span className="hero-tag hero-xo">XO COLLECTION</span>
            </div>
            <h1>{selectedGame?.name ?? tx("مكتبتك تبدأ من هنا", "Your library starts here")}</h1>
            <p className="hero-subtitle">{selectedGame ? tx("لعبتك، مساحتك، وتجربتك الخاصة.", "Your game. Your space. Your experience.") : tx("أضف ألعابك لتبدأ رحلتك.", "Add your games to begin your journey.")}</p>
            {selectedGame && <div className="hero-game-stats">
              <span><b>{formatPlayTime(selectedGame.playTimeSeconds, isEnglish)}</b><small>{tx("وقت اللعب", "PLAY TIME")}</small></span>
              <span><b>{formatLastPlayed(selectedGame.lastPlayedAt, isEnglish, tx)}</b><small>{tx("آخر تشغيل", "LAST PLAYED")}</small></span>
              <span><b>{selectedGame.launchCount.toLocaleString()}</b><small>{tx("مرات التشغيل", "LAUNCHES")}</small></span>
            </div>}
            <div className="hero-actions">
              {selectedGame && <button className="hero-play" onClick={() => void launchGame(selectedGame)}><span>▶</span>{tx("تشغيل اللعبة", "PLAY GAME")}</button>}
              {selectedGame && <button className={`hero-icon-action ${selectedGame.isFavorite ? "favorite-on" : ""}`} onClick={() => void toggleFavorite(selectedGame)} title={tx("تبديل المفضلة", "Toggle favorite")}>{selectedGame.isFavorite ? "♥" : "♡"}</button>}
              {selectedGame && <button className="hero-secondary" onClick={() => void chooseGameBackground(selectedGame)}>{tx("تغيير الخلفية", "CHANGE BACKDROP")}</button>}
              {!selectedGame && <button className="hero-play" onClick={() => setModal("add")}><span>＋</span>{tx("إضافة أول لعبة", "ADD YOUR FIRST GAME")}</button>}
            </div>
          </div>
          <div className="game-shelf">
            <div className="shelf-heading"><div><span className="eyebrow">{tx("مجموعتك", "YOUR COLLECTION")}</span><h2>{tx("الألعاب", "GAMES")} <small>{filteredGames.length.toLocaleString()}</small></h2></div><div className="shelf-controls"><button onClick={() => moveCarousel(-1)} disabled={filteredGames.length < 2} aria-label={tx("السابق", "Previous")}>‹</button><button onClick={() => moveCarousel(1)} disabled={filteredGames.length < 2} aria-label={tx("التالي", "Next")}>›</button></div></div>
            {carouselItems.length ? <div className="cinematic-selector" role="list">
              {carouselItems.map(({ game, offset }) => <article key={game.id} className={`shelf-game ${offset === 0 ? "shelf-game-active" : ""}`} style={{ "--distance": Math.abs(offset) } as CSSProperties & { "--distance": number }} onContextMenu={(event) => { event.preventDefault(); selectGame(game); }} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); selectGame(game); } }} tabIndex={0} role="button" aria-label={tx(`انقر بزر الفأرة الأيمن لاختيار ${game.name}`, `Right-click to select ${game.name}`)} title={tx("انقر بزر الفأرة الأيمن لاختيار اللعبة", "Right-click to select this game")}>
                <div className="shelf-art" style={game.artwork ? { backgroundImage: `url("${game.artwork}")` } : undefined}>{!game.artwork && <div className="shelf-placeholder">XO</div>}<button className={`shelf-favorite ${game.isFavorite ? "favorite-on" : ""}`} onClick={(event) => { event.stopPropagation(); void toggleFavorite(game); }} aria-label={tx("تبديل المفضلة", "Toggle favorite")}>{game.isFavorite ? "♥" : "♡"}</button><div className="shelf-caption"><b>{game.name}</b><small>{game.genre || game.source}</small></div></div>
              </article>)}
            </div> : <div className="shelf-empty">{tx("لم تتم إضافة ألعاب بعد. ابدأ بإضافة مجلد أو متجر.", "No games have been added yet. Add a folder or a store library to get started.")}</div>}
            <p className="shelf-hint">{tx("انقر بزر الفأرة الأيمن على بطاقة لعبة لتحديدها وعرض خلفيتها السينمائية.", "Right-click a game card to select it and show its cinematic backdrop.")}</p>
          </div>
        </section>}

        {page === "library" && <section className="page-panel"><div className="page-heading"><div><span className="eyebrow">{tx("كل ألعابك في مكان واحد", "All your games in one place")}</span><h1>{tx("مكتبة الألعاب", "Game Library")} <small>{filteredGames.length}</small></h1></div><button className="primary-button" onClick={() => setModal("add")}>＋ {tx("إضافة ألعاب", "Add Games")}</button></div><div className="filter-row">{filters.map((item) => <button key={item} className={filter === item ? "filter-pill selected" : "filter-pill"} onClick={() => setFilter(item)}>{item === "All" ? tx("الكل", "All") : item}</button>)}<span className="filter-spacer"/><label className="sort-control">{tx("ترتيب حسب", "Sort by")} <select value={sortBy} onChange={(event) => setSortBy(event.target.value as "recent" | "name" | "source" | "lastPlayed")}><option value="recent">{tx("الأحدث إضافة", "Recently added")}</option><option value="lastPlayed">{tx("آخر تشغيل", "Last played")}</option><option value="name">{tx("اسم اللعبة", "Game name")}</option><option value="source">{tx("المصدر", "Source")}</option></select></label><span className="result-count">{filteredGames.length} {tx("نتيجة", "results")}</span></div><div className="library-grid">{filteredGames.map((game) => <GameTile key={game.id} game={game} isEnglish={isEnglish} artworkEnabled={settings.autoArtwork} onLaunch={() => void launchGame(game)} onFavorite={() => void toggleFavorite(game)} onArtwork={() => void searchArtwork(game)} onBackground={() => void chooseGameBackground(game)} onEdit={() => openEditGame(game)} onWebsite={() => void openGameWebsite(game)} onRemove={() => void removeGame(game)} />)}</div>{!filteredGames.length && <div className="empty-state"><h2>{tx("لا توجد ألعاب هنا", "No games here")}</h2><p>{tx("أضف الألعاب أو غيّر عوامل التصفية.", "Add games or change the filters.")}</p></div>}</section>}

        {page === "favorites" && <section className="page-panel"><div className="page-heading"><div><span className="eyebrow">{tx("ألعابك المختارة", "Your selected games")}</span><h1>{tx("المفضلة", "Favorites")}</h1></div></div><div className="library-grid">{filteredGames.map((game) => <GameTile key={game.id} game={game} isEnglish={isEnglish} artworkEnabled={settings.autoArtwork} onLaunch={() => void launchGame(game)} onFavorite={() => void toggleFavorite(game)} onArtwork={() => void searchArtwork(game)} onBackground={() => void chooseGameBackground(game)} onEdit={() => openEditGame(game)} onWebsite={() => void openGameWebsite(game)} onRemove={() => void removeGame(game)} />)}</div>{!filteredGames.length && <div className="empty-state"><h2>{tx("لم تضف ألعاباً للمفضلة بعد", "No favorites yet")}</h2><p>{tx("استخدم رمز القلب على أي بطاقة لعبة لإضافتها هنا.", "Use the heart on any game card to add it here.")}</p></div>}</section>}

        {page === "emulators" && <section className="page-panel"><div className="page-heading"><div><span className="eyebrow">{tx("تشغيل البرامج الموجودة لديك", "Run your installed software")}</span><h1>{tx("إدارة المحاكيات", "Emulator Manager")}</h1></div></div><div className="info-banner">{tx("المحاكي برنامج مستقل يشغّل ألعاب منصة أخرى. XO Launcher لا يثبّت المحاكي ولا يوفّر ملفات الألعاب؛ بل يربط اللعبة بالبرنامج المثبّت لديك.", "An emulator is a separate application that runs games from another platform. XO Launcher does not install emulators or provide game files; it links your games to an emulator already installed on your PC.")} <details className="emulator-help"><summary>ⓘ {tx("شرح الاستخدام خطوة بخطوة", "How to use emulators — step by step")}</summary><ol><li>{tx("ثبّت المحاكي من موقعه الرسمي وافتحه مرة واحدة لإكمال الإعداد الأولي.", "Install the emulator from its official website and open it once to complete first-time setup.")}</li><li>{tx("في هذه الصفحة أدخل اسماً، ثم اضغط استعراض واختر ملف تشغيل المحاكي بصيغة EXE.", "On this page, enter a name, then click Browse and select the emulator's EXE file.")}</li><li>{tx("اختر المنصة التي يشغّلها المحاكي، واترك قالب المعاملات {game} كما هو كبداية.", "Choose the platform it emulates, and keep the {game} argument template as the starting point.")}</li><li>{tx("احفظ ملف التعريف. بعد ذلك افتح إضافة ألعاب ثم الإضافة اليدوية، واختر طريقة التشغيل: محاكي.", "Save the profile. Then open Add Games → Manual Add and choose Emulator as the launch method.")}</li><li>{tx("اختر ملف تعريف المحاكي وحدد ملف اللعبة المدعوم مثل ISO أو CHD أو ROM، ثم احفظ اللعبة.", "Select the emulator profile and choose a supported game file such as ISO, CHD or ROM, then save the game.")}</li><li>{tx("اضغط تشغيل من بطاقة اللعبة. إذا لم تبدأ، تحقق من صيغة الملف ومعاملات إصدار المحاكي لديك.", "Press Play on the game card. If it does not start, verify the file format and command-line options for your emulator version.")}</li></ol><p>{tx("مهم: تختلف معاملات التشغيل بين المحاكيات والإصدارات. لا تغيّر القالب إلا إذا كان توثيق المحاكي يطلب ذلك.", "Important: launch arguments vary by emulator and version. Change the template only when the emulator's documentation requires it.")}</p></details></div><form className="settings-card form-grid" onSubmit={addEmulator}><label className="wide-label">{tx("مساعد إعداد سريع", "Quick setup helper")}<select defaultValue="" onChange={(event) => { const presets: Record<string, {name:string; platform:string}> = { pcsx2:{name:"PCSX2",platform:"PlayStation 2"}, rpcs3:{name:"RPCS3",platform:"PlayStation 3"}, dolphin:{name:"Dolphin",platform:"GameCube / Wii"}, ppsspp:{name:"PPSSPP",platform:"PSP"}, duckstation:{name:"DuckStation",platform:"PlayStation 1"} }; const selected = presets[event.target.value]; if (selected) { setEmuName(selected.name); setEmuPlatform(selected.platform); setEmuArgs("{game}"); } }}><option value="">{tx("اختر محاكياً لتعبئة الاسم والمنصة", "Choose an emulator to fill name and platform")}</option><option value="pcsx2">PCSX2 — PlayStation 2</option><option value="rpcs3">RPCS3 — PlayStation 3</option><option value="dolphin">Dolphin — GameCube / Wii</option><option value="ppsspp">PPSSPP — PSP</option><option value="duckstation">DuckStation — PlayStation 1</option></select><small>{tx("هذا مساعد للأسماء والمنصات فقط؛ لا يفترض معاملات خاصة قد تختلف حسب إصدار المحاكي.", "This helper fills only the name and platform; it does not assume command-line flags that may differ by emulator version.")}</small></label><label>{tx("اسم المحاكي", "Emulator name")}<input required value={emuName} onChange={(event) => setEmuName(event.target.value)} placeholder="PCSX2 / RPCS3 / Dolphin / PPSSPP" /></label><label>{tx("المنصة", "Platform")}<input value={emuPlatform} onChange={(event) => setEmuPlatform(event.target.value)} placeholder="PlayStation 2" /></label><label className="wide-label">{tx("ملف تشغيل المحاكي", "Emulator executable")}<div className="browse-line"><input required value={emuExe} onChange={(event) => setEmuExe(event.target.value)} placeholder={tx("مسار ملف EXE", "Emulator EXE path")}/><button type="button" className="secondary-button" onClick={() => void browseEmulator()}>{tx("استعراض", "Browse")}</button></div></label><label className="wide-label">{tx("قالب المعاملات", "Argument template")}<input value={emuArgs} onChange={(event) => setEmuArgs(event.target.value)} placeholder="{game}"/><small>{tx("المتغيرات المدعومة: {game} و{game_dir} و{exe}. تحقق من معاملات المحاكي في توثيقه.", "Supported tokens: {game}, {game_dir}, and {exe}. Check your emulator documentation for its arguments.")}</small></label><div className="form-actions"><button className="primary-button" disabled={busy}>{tx("حفظ المحاكي", "Save Emulator")}</button></div></form><div className="section-title"><div><span className="eyebrow">{tx("ملفات التعريف المحفوظة", "Saved profiles")}</span><h2>{tx("المحاكيات", "Emulators")} ({emulators.length})</h2></div></div>{emulators.map((emu) => <div className="emulator-row" key={emu.id}><span className="emulator-icon">⌘</span><div className="emulator-details"><b>{emu.name}</b><small>{emu.platform} · {emu.executable}</small><small>{tx("المعاملات:", "Arguments:")} {emu.argsTemplate || tx("لا يوجد", "None")}</small></div><button className="danger-button" onClick={async () => { if (!window.confirm(tx(`حذف ملف تعريف ${emu.name}؟`, `Delete the ${emu.name} profile?`))) return; try { await invoke("remove_emulator", { id: emu.id }); await refreshLibrary(); setMessage(tx("تم حذف ملف تعريف المحاكي.", "Emulator profile removed.")); } catch (error) { setMessage(String(error)); } }}>{tx("إزالة", "Remove")}</button></div>)}</section>}

        {page === "settings" && <section className="page-panel settings-page"><div className="page-heading"><div><span className="eyebrow">{tx("تخصيص التجربة", "Customize your experience")}</span><h1>{tx("الإعدادات", "Settings")}</h1></div></div>
          <div className="settings-card"><h2>{tx("اللغة", "Language")}</h2><p>{tx("اختر لغة واجهة التطبيق.", "Choose the application interface language.")}</p><label>{tx("لغة التطبيق", "Application language")}<select value={settings.language} onChange={(event) => setSettings({ ...settings, language: event.target.value as "ar" | "en" })}><option value="ar">العربية</option><option value="en">English</option></select></label></div>
          <div className="settings-card"><h2>{tx("المظهر والحركة", "Appearance & Motion")}</h2><p>{tx("ثيم XO الذهبي والأحمر الداكن مع حركة هادئة قابلة للتخصيص.", "XO's gold and deep-red theme with customizable, lightweight motion.")}</p><label className="check-option"><input type="checkbox" checked={settings.animationsEnabled} onChange={(event) => setSettings({ ...settings, animationsEnabled: event.target.checked })}/> {tx("تفعيل الأنيميشن", "Enable animations")}</label><label>{tx("قوة الحركة", "Animation intensity")}<select value={settings.animationIntensity} onChange={(event) => setSettings({ ...settings, animationIntensity: event.target.value as "Subtle" | "Balanced" })}><option value="Subtle">Subtle</option><option value="Balanced">Balanced</option></select></label></div>
          <div className="settings-card"><h2>{tx("بدء التشغيل", "Startup")}</h2><p>{tx("يمكن تشغيل XO Launcher تلقائياً عند تسجيل الدخول إلى Windows. هذا الخيار لا يحتاج تشغيل التطبيق كمسؤول.", "Start XO Launcher automatically when you sign in to Windows. This option does not require running the app as administrator.")}</p><label className="check-option"><input type="checkbox" checked={settings.launchOnStartup} onChange={(event) => setSettings({ ...settings, launchOnStartup: event.target.checked })}/> {tx("تشغيل XO Launcher عند بدء Windows", "Launch XO Launcher on Windows startup")}</label></div>
          <div className="settings-card"><h2>{tx("مراقبة الأداء", "Performance monitoring")}</h2><p>{tx("لن يجمع XO Launcher بيانات الأداء في الخلفية إلا عند تشغيل المراقبة. يعمل الاختصار عندما تكون نافذة التطبيق في حالة التركيز.", "XO Launcher collects no performance data in the background unless monitoring is enabled. The shortcut works while the app is focused.")}</p><label>{tx("اختصار تشغيل / إيقاف المراقبة", "Monitoring toggle shortcut")}<select value={settings.monitorHotkey} onChange={(event) => setSettings({ ...settings, monitorHotkey: event.target.value })}><option value="">{tx("بدون اختصار", "No shortcut")}</option>{Array.from({ length: 12 }, (_, index) => `F${index + 1}`).map((key) => <option value={key} key={key}>{key}</option>)}</select></label><small>{tx("الافتراضي F9. اختر أي مفتاح من F1 إلى F12.", "Default: F9. Choose a key from F1 to F12.")}</small></div>
          <div className="settings-card"><h2>{tx("صور الألعاب", "Game artwork")}</h2><p>{tx("يمكن البحث عن أغلفة عبر SteamGridDB باستخدام مفتاح API الخاص بك. يتم إرسال اسم اللعبة فقط، ولا يتم رفع ملفات الألعاب.", "Search for artwork through SteamGridDB using your API key. Only the game title is sent; game files are never uploaded.")}</p><label>SteamGridDB API Key<input type="password" value={settings.steamgriddbKey} onChange={(event) => setSettings({ ...settings, steamgriddbKey: event.target.value })} placeholder={tx("أدخل مفتاح API", "Enter API key")} /></label><label className="check-option"><input type="checkbox" checked={settings.autoArtwork} onChange={(event) => setSettings({ ...settings, autoArtwork: event.target.checked })}/> {tx("إتاحة البحث عن أغلفة الألعاب", "Enable artwork search")}</label></div>
          <div className="settings-card"><h2>{tx("حول XO Launcher", "About XO Launcher")}</h2><p>Version 1.1.2 · Cinematic Gold & Deep Red · Your library is stored locally on this device.</p><p className="muted-copy">{tx("المراقبة تعرض فقط البيانات التي توفرها أنظمة التشغيل أو أداة NVIDIA nvidia-smi. لا يتم اختلاق بيانات غير متاحة.", "Monitoring displays only data provided by the operating system or NVIDIA nvidia-smi. Unavailable data is never fabricated.")}</p><button className="primary-button" onClick={() => void saveSettings()}>{tx("حفظ جميع الإعدادات", "Save all settings")}</button></div>
        </section>}
      </main>

      <section className="monitor-panel monitor-dock" aria-label="Performance Monitoring">
        <div className="monitor-heading"><div className="monitor-title"><span className={`live-dot ${monitoring ? "live" : ""}`} /><div><h2>Performance Monitoring</h2><small>{monitoring ? tx("المراقبة تعمل وتتحدث كل ثانيتين", "Live · updates every 2 seconds") : tx("متوقفة لتوفير موارد الجهاز", "Off to save system resources")}</small></div></div><div className="monitor-controls"><span className="dock-message" title={message}>{message}</span><span className="hotkey-hint">{tx("الاختصار:", "Hotkey:")} {settings.monitorHotkey || tx("غير محدد", "Not set")}</span><button className={monitoring ? "monitor-toggle is-on" : "monitor-toggle"} onClick={() => setMonitoring((value) => !value)}>{monitoring ? tx("إيقاف", "Stop") : tx("بدء المراقبة", "Start Monitoring")}<span>{monitoring ? "Ⅱ" : "▶"}</span></button></div></div>
        <div className="metric-grid"><Metric title="CPU" value={monitoring && systemInfo?.cpuUsagePercent != null ? `${systemInfo.cpuUsagePercent.toFixed(0)}%` : "—"} detail={monitoring ? systemInfo?.cpuUsagePercent != null ? systemInfo.cpuName : tx("جارٍ أخذ عينة للمعالج", "Sampling CPU…") : tx("المراقبة متوقفة", "Monitoring is off")} tone="cpu" percent={monitoring ? systemInfo?.cpuUsagePercent ?? null : null}/><Metric title="RAM" value={monitoring && systemInfo ? `${systemInfo.usedRamGb.toFixed(1)} GB` : "—"} detail={monitoring && systemInfo ? tx(`${systemInfo.availableRamGb.toFixed(1)} GB متاحة من ${systemInfo.totalRamGb.toFixed(1)} GB`, `${systemInfo.availableRamGb.toFixed(1)} GB available of ${systemInfo.totalRamGb.toFixed(1)} GB`) : tx("المراقبة متوقفة", "Monitoring is off")} tone="ram" percent={monitoring ? systemInfo?.ramUsagePercent ?? null : null}/><Metric title="GPU" value={monitoring && systemInfo?.gpuUsagePercent != null ? `${systemInfo.gpuUsagePercent.toFixed(0)}%` : "—"} detail={monitoring ? systemInfo?.nvidiaGpu ?? tx("بيانات GPU غير متاحة", "GPU data unavailable") : tx("المراقبة متوقفة", "Monitoring is off")} tone="gpu" percent={monitoring ? systemInfo?.gpuUsagePercent ?? null : null}/><Metric title="GPU TEMP" value={monitoring && systemInfo?.gpuTemperatureC != null ? `${systemInfo.gpuTemperatureC}°C` : "—"} detail={monitoring && systemInfo?.gpuMemoryUsedMb != null && systemInfo.gpuMemoryTotalMb != null ? `VRAM ${systemInfo.gpuMemoryUsedMb}/${systemInfo.gpuMemoryTotalMb} MB` : monitoring ? tx("بيانات الحرارة غير متاحة", "Temperature data unavailable") : tx("المراقبة متوقفة", "Monitoring is off")} tone="temp" percent={null}/></div>
        {monitoring && systemInfo && <p className="telemetry-note">{systemInfo.telemetryNote}</p>}
      </section>

      {modal === "add" && <Modal title={tx("إضافة ألعاب إلى مكتبتك", "Add Games to Your Library")} onClose={() => setModal("")}><div className="add-choice-grid"><button onClick={() => void scanSelectedFolder()} disabled={busy}><b>📁</b><strong>{tx("فحص مجلد الألعاب", "Scan Games Folder")}</strong><small>{tx("اختر مجلداً وسيبحث XO عن ملفات EXE في المجلدات الفرعية.", "Choose a folder and XO will search for game EXE files in its subfolders.")}</small></button><button onClick={() => void scanStores()} disabled={busy}><b>◈</b><strong>{tx("فحص Steam وEpic", "Scan Steam and Epic")}</strong><small>{tx("اكتشاف الألعاب من ملفات المكتبات المثبتة محلياً.", "Detect games from locally installed store manifests.")}</small></button><button onClick={() => setModal("manual")}><b>＋</b><strong>{tx("إضافة يدوية", "Manual Add")}</strong><small>{tx("أدخل بيانات اللعبة أو ملف تشغيلها بنفسك.", "Enter game details or select its executable manually.")}</small></button></div><p className="modal-note">{tx("الفحص لا يضيف أي لعبة قبل عرض النتائج عليك. لن يتم تعديل أو نقل ملفات ألعابك.", "Scanning never adds games before you review the results. Your game files are never moved or modified.")}</p></Modal>}

      {modal === "scan" && <Modal title={tx("نتائج فحص المجلد", "Folder Scan Results")} onClose={() => setModal("")} wide><div className="scan-summary"><b>{tx(`تم العثور على ${candidates.length} ملفاً مرشحاً`, `Found ${candidates.length} candidate files`)}</b><span>{tx("راجع القائمة وألغِ تحديد أي ملف ليس لعبة.", "Review the list and uncheck anything that is not a game.")}</span></div>{candidates.length ? <><div className="scan-toolbar"><button className="text-link" onClick={() => setCandidateSelection(candidates.map((item) => item.executable))}>{tx("تحديد الكل", "Select All")}</button><button className="text-link" onClick={() => setCandidateSelection([])}>{tx("إلغاء التحديد", "Clear Selection")}</button><span>{candidateSelection.length} {tx("محدد", "selected")}</span></div><div className="candidate-list">{candidates.map((candidate) => <label key={candidate.executable} className="candidate-row"><input type="checkbox" checked={candidateSelection.includes(candidate.executable)} onChange={(event) => setCandidateSelection((current) => event.target.checked ? [...current, candidate.executable] : current.filter((value) => value !== candidate.executable))}/><span className="candidate-title"><b>{candidate.name}</b><small>{candidate.executable}</small></span></label>)}</div><div className="modal-actions"><button className="secondary-button" onClick={() => setModal("")}>{tx("إلغاء", "Cancel")}</button><button className="primary-button" disabled={!candidateSelection.length || busy} onClick={() => void importCandidates()}>{tx(`إضافة المحدد إلى مكتبتي (${candidateSelection.length})`, `Add Selected to Library (${candidateSelection.length})`)}</button></div></> : <div className="empty-state"><p>{tx("لم يتم العثور على ملفات EXE مرشحة. جرّب مجلداً آخر أو أضف اللعبة يدوياً.", "No candidate EXE files were found. Try another folder or add a game manually.")}</p></div>}</Modal>}

      {modal === "manual" && <Modal title={tx("إضافة لعبة يدوياً", "Add Game Manually")} onClose={() => setModal("")} wide><form className="form-grid manual-form" onSubmit={addManualGame}><label>{tx("اسم اللعبة", "Game name")}<input required value={gameName} onChange={(event) => setGameName(event.target.value)} placeholder={tx("اسم اللعبة", "Game name")} /></label><label>{tx("التصنيف (اختياري)", "Genre label (optional)")}<input value={gameGenre} onChange={(event) => setGameGenre(event.target.value)} placeholder={tx("مثل Action أو RPG", "e.g. Action or RPG")} /></label><label>{tx("المصدر", "Source")}<select value={gameSource} onChange={(event) => { setGameSource(event.target.value); setLaunchKind(event.target.value === "Steam" ? "steam" : event.target.value === "Epic Games" ? "epic" : event.target.value === "Emulator" ? "emulator" : "local"); }}><option>Local PC</option><option>Steam</option><option>Epic Games</option><option>GOG / Other Store</option><option>Emulator</option><option>External launcher</option></select></label><label>{tx("طريقة التشغيل", "Launch method")}<select value={launchKind} onChange={(event) => setLaunchKind(event.target.value)}><option value="local">{tx("ملف EXE مباشر", "Direct EXE")}</option><option value="steam">Steam App ID</option><option value="epic">Epic Product ID</option><option value="emulator">{tx("ملف تعريف محاكي", "Emulator profile")}</option><option value="external">{tx("مشغل خارجي", "External launcher")}</option></select></label>{(launchKind === "local" || launchKind === "external") && <label className="wide-label">{tx("ملف التشغيل", "Executable")}<div className="browse-line"><input value={executable} onChange={(event) => setExecutable(event.target.value)} placeholder={tx("مسار EXE", "EXE path")}/><button className="secondary-button" type="button" onClick={() => void browseExecutable()}>{tx("استعراض", "Browse")}</button></div></label>}{(launchKind === "emulator" || launchKind === "external") && <label className="wide-label">{tx("ملف اللعبة", "Game file")}<div className="browse-line"><input value={gameFile} onChange={(event) => setGameFile(event.target.value)} placeholder={tx("ISO / ROM / ملف اللعبة", "ISO / ROM / game file")}/><button className="secondary-button" type="button" onClick={() => void browseGameFile()}>{tx("استعراض", "Browse")}</button></div></label>}{launchKind === "emulator" && <label>{tx("المحاكي", "Emulator")}<select value={emulatorId} onChange={(event) => setEmulatorId(event.target.value)}><option value="">{tx("اختر محاكياً", "Choose an emulator")}</option>{emulators.map((emu) => <option value={emu.id} key={emu.id}>{emu.name} · {emu.platform}</option>)}</select></label>}{(launchKind === "steam" || launchKind === "epic") && <label>{tx("معرّف اللعبة", "Game ID")}<input value={appId} onChange={(event) => setAppId(event.target.value)} placeholder="App ID / Product ID" /></label>}<label className="wide-label">{tx("معاملات إضافية", "Additional arguments")}<input value={launchArgs} onChange={(event) => setLaunchArgs(event.target.value)} placeholder={tx("اختياري", "Optional")} /></label><label className="wide-label">{tx("موقع اللعبة (اختياري)", "Game website (optional)")}<input type="url" value={websiteUrl} onChange={(event) => setWebsiteUrl(event.target.value)} placeholder="https://example.com/game" /></label><label className="wide-label">{tx("صورة الغلاف", "Artwork")}<div className="browse-line"><input value={artwork} onChange={(event) => setArtwork(event.target.value)} placeholder={tx("رابط صورة أو بيانات صورة", "Image URL or image data")}/><button className="secondary-button" type="button" onClick={() => void chooseLocalArtwork()}>{tx("اختيار صورة", "Choose image")}</button></div></label><div className="form-actions"><button className="secondary-button" type="button" onClick={() => setModal("")}>{tx("إلغاء", "Cancel")}</button><button className="primary-button" disabled={busy}>{tx("إضافة اللعبة", "Add Game")}</button></div></form></Modal>}

      {modal === "editGame" && editingGame && <Modal title={tx(`تعديل اللعبة · ${editingGame.name}`, `Edit Game · ${editingGame.name}`)} onClose={() => { setModal(""); setEditingGame(null); }} wide><form className="form-grid manual-form" onSubmit={saveGameDetails}>
        <label>{tx("اسم اللعبة", "Game name")}<input required maxLength={120} value={editName} onChange={(event) => setEditName(event.target.value)} /></label>
        <label>{tx("التصنيف", "Genre")}<input maxLength={40} value={editGenre} onChange={(event) => setEditGenre(event.target.value)} placeholder="Action / RPG / Racing" /></label>
        {(editingGame.launchKind === "local" || editingGame.launchKind === "external") && <label className="wide-label">{tx("مسار ملف تشغيل اللعبة", "Game executable path")}<div className="browse-line"><input value={editExecutable} onChange={(event) => setEditExecutable(event.target.value)} /><button type="button" className="secondary-button" onClick={() => void browseEditedExecutable()}>{tx("استعراض", "Browse")}</button></div></label>}
        {(editingGame.launchKind === "emulator" || editingGame.launchKind === "external") && <label className="wide-label">{tx("مسار ملف اللعبة / ROM", "Game file / ROM path")}<div className="browse-line"><input value={editGameFile} onChange={(event) => setEditGameFile(event.target.value)} /><button type="button" className="secondary-button" onClick={() => void browseEditedGameFile()}>{tx("استعراض", "Browse")}</button></div></label>}
        <label className="wide-label">{tx("الموقع الرسمي للعبة", "Official game website")}<input type="url" maxLength={2048} value={editWebsiteUrl} onChange={(event) => setEditWebsiteUrl(event.target.value)} placeholder="https://example.com/game" /><small>{tx("يمكنك تغيير الرابط أو حذفه في أي وقت. يجب أن يبدأ بـ http:// أو https://", "You can change or clear this link at any time. It must start with http:// or https://")}</small></label>
        <label className="wide-label">{tx("صورة الغلاف", "Game artwork")}<div className="browse-line"><input value={editArtwork.startsWith("data:") ? tx("صورة محلية محددة", "Local image selected") : editArtwork} onChange={(event) => setEditArtwork(event.target.value)} placeholder="https://..."/><button type="button" className="secondary-button" onClick={() => void chooseEditImage("artwork")}>{tx("اختيار صورة", "Choose image")}</button><button type="button" className="secondary-button" onClick={() => setEditArtwork("")}>{tx("مسح", "Clear")}</button></div></label>
        <label className="wide-label">{tx("خلفية اللعبة", "Game backdrop")}<div className="browse-line"><input value={editBackgroundArtwork.startsWith("data:") ? tx("خلفية محلية محددة", "Local background selected") : editBackgroundArtwork} onChange={(event) => setEditBackgroundArtwork(event.target.value)} placeholder="https://..."/><button type="button" className="secondary-button" onClick={() => void chooseEditImage("background")}>{tx("اختيار خلفية", "Choose backdrop")}</button><button type="button" className="secondary-button" onClick={() => setEditBackgroundArtwork("")}>{tx("مسح", "Clear")}</button></div></label>
        <div className="form-actions"><button type="button" className="secondary-button" onClick={() => { setModal(""); setEditingGame(null); }}>{tx("إلغاء", "Cancel")}</button><button className="primary-button" disabled={busy || !editName.trim()}>{tx("حفظ التعديلات", "Save Changes")}</button></div>
      </form></Modal>}

      {modal === "artwork" && <Modal title={tx(`اختيار غلاف · ${artGame?.name ?? ""}`, `Choose Artwork · ${artGame?.name ?? ""}`)} onClose={() => setModal("")} wide><p className="modal-note">{tx("تعرض النتائج صوراً من SteamGridDB. اختر الصورة التي تناسب لعبتك.", "Results from SteamGridDB are shown here. Choose the artwork you want.")}</p>{artResults.length ? <div className="artwork-grid">{artResults.map((url) => <button key={url} onClick={() => void applyArtwork(url)}><img src={url} alt={tx("غلاف اللعبة", "Game artwork")}/><span>{tx("استخدام هذا الغلاف", "Use this artwork")}</span></button>)}</div> : <div className="empty-state"><p>{tx("لم تظهر نتائج. تحقق من مفتاح SteamGridDB API في الإعدادات أو حاول لاحقاً.", "No results. Check your SteamGridDB API key in Settings or try again later.")}</p></div>}</Modal>}
    </div>
  );
}

function Metric({ title, value, detail, tone, percent }: { title: string; value: string; detail: string; tone: string; percent: number | null }) {
  const safePercent = percent == null || !Number.isFinite(percent) ? 0 : Math.max(0, Math.min(100, percent));
  return <div className={`metric-card metric-${tone}`}><div className="metric-top"><span>{title}</span><b>{value}</b></div><div className={`meter-track ${percent == null || !Number.isFinite(percent) ? "meter-unavailable" : ""}`}><i style={{ width: `${safePercent}%` }}/></div><small>{detail}</small></div>;
}

function formatPlayTime(seconds: number, isEnglish: boolean): string {
  const safe = Math.max(0, Math.floor(seconds || 0));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  if (isEnglish) return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
  return hours > 0 ? `${hours} س ${minutes} د` : `${minutes} د`;
}

function formatLastPlayed(timestamp: number, isEnglish: boolean, tx: (ar: string, en: string) => string): string {
  if (!timestamp) return tx("لم تُشغّل بعد", "Not played yet");
  const date = new Date(timestamp * 1000);
  return Number.isNaN(date.getTime()) ? tx("غير معروف", "Unknown") : date.toLocaleDateString(isEnglish ? "en-US" : "ar", { year: "numeric", month: "short", day: "numeric" });
}

function GameTile({ game, isEnglish, artworkEnabled, onLaunch, onFavorite, onArtwork, onBackground, onEdit, onWebsite, onRemove }: { game: Game; isEnglish: boolean; artworkEnabled: boolean; onLaunch: () => void; onFavorite: () => void; onArtwork: () => void; onBackground: () => void; onEdit: () => void; onWebsite: () => void; onRemove: () => void }) {
  const txLocal = (ar: string, en: string) => isEnglish ? en : ar;
  return <article className="library-tile"><div className="tile-art" style={game.artwork ? { backgroundImage: `linear-gradient(0deg,#100907e8 0%,transparent 78%),url("${game.artwork}")` } : undefined}>{!game.artwork && <div className="tile-fallback">XO<span>{game.name.slice(0, 1)}</span></div>}<button className={`favorite-chip ${game.isFavorite ? "is-favorite" : ""}`} onClick={onFavorite}>{game.isFavorite ? "♥" : "♡"}</button><span className="source-chip">{game.source}</span></div><div className="tile-info"><b>{game.name}</b><small><span className="genre-label">{game.genre || txLocal("بدون تصنيف", "Uncategorized")}</span> · {game.launchKind}</small><small>{txLocal("وقت اللعب", "Play time")}: {formatPlayTime(game.playTimeSeconds, isEnglish)} · {txLocal("آخر تشغيل", "Last played")}: {formatLastPlayed(game.lastPlayedAt, isEnglish, txLocal)}</small><button className="tile-play" onClick={onLaunch}>▶ {isEnglish ? "Play" : "تشغيل"}</button></div><div className="tile-tools"><button onClick={onEdit}>{isEnglish ? "Edit" : "تعديل"}</button>{game.websiteUrl && <button onClick={onWebsite}>{isEnglish ? "Website" : "الموقع"}</button>}{artworkEnabled && <button onClick={onArtwork}>{isEnglish ? "Search art" : "بحث عن غلاف"}</button>}<button onClick={onBackground}>{isEnglish ? "Backdrop" : "الخلفية"}</button><button onClick={onRemove}>{isEnglish ? "Remove" : "إزالة"}</button></div></article>;
}

function Modal({ title, onClose, wide = false, children }: { title: string; onClose: () => void; wide?: boolean; children: ReactNode }) {
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className={`modal-dialog ${wide ? "modal-wide" : ""}`} role="dialog" aria-modal="true"><header className="modal-header"><h2>{title}</h2><button onClick={onClose} aria-label="Close">×</button></header>{children}</section></div>;
}

export default App;
