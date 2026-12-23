# XO Launcher 1.1.2

- Fixed the `replace_tokens` call to borrow `Game` (`&game`), resolving E0308 in the 1.1.0 source line.
- Added editable per-game details: display name, genre, executable / ROM path, official website URL, artwork and cinematic background.
- Changes can be saved repeatedly; the game does not need to be removed and re-added.
- Added an optional website action which opens only validated HTTP/HTTPS URLs in the system browser.
- Older game records remain compatible because `websiteUrl` defaults to an empty string.
