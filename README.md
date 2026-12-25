[CREDITS.txt](https://github.com/user-attachments/files/36353167/CREDITS.txt)
RatOS changes: rewritten as a browser overlay (HTML/CSS/JS) using selected images and sounds.
Original project: Ixar, https://github.com/Ixars/ransomdoors
DOORS and RANSOM/A-90: LSPLASH. Unofficial, non-commercial fan prank.

## Desktop, themes and files

- `shell/` holds the desktop: `os.js` (windows, taskbar, Start, notifications, files), `os.css` and `themes.css` (the look of the six desktop themes; the list is `TH` in `os.js`), `icons.js` (one icon set per theme), `apps.js` (Files and Settings), `browser-themes.js` (RatOS, Chrome, Opera GX, Firefox and Zen looks for OPSEC).
- `shell/panic.js` is the panic button, panic key and tab cloak (Settings > Panic and tab cloak, and the same section in OPSEC). Its settings stay in the browser.
- New wallpapers go at the end of `BGS` in `index.html`, because saved wallpapers are numbers. GIFs are kept whole in the browser, up to 40 MB.
- Desktop themes and browser themes are separate. Change them in **Settings**, or press the palette button in OPSEC.
- Looks are saved with the signed-in account. Files, pictures and typed text stay in the browser they were made in.
- `chat.html` is RatChat (channels, direct messages, groups, profiles, GIFs, calls) and `chat.js` is its server part. Calls go through the server, so people never see each other's IP address. Messages and profiles are saved encrypted next to the accounts file, which needs `SESSION_SECRET`; without it they last until the server restarts. GIPHY search needs a free key: the owner pastes it in RatChat's settings (or set `GIPHY_API_KEY`).
- `terminal.html` is the owner's Terminal, with its live backgrounds in `shell/termbg.js`. Python is Pyodide, loaded from cdn.jsdelivr.net, and runs in the browser, never on the server. The hands are cut from Michelangelo's Creation of Adam (public domain, Wikimedia Commons).
- `remote.js` and `shell/remote.js` are the owner's desktop view (`/view` and `/control` in the Terminal). It starts only after the person clicks Allow, and a bar with a Stop button stays on their screen. Passwords, typed text, RatChat, the Assistant and embedded pages are never sent, and nothing is saved.
- `statics.js` serves these files compressed and cached. After a deploy, browsers load the new version by themselves.
