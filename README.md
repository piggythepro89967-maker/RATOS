[CREDITS.txt](https://github.com/user-attachments/files/36353167/CREDITS.txt)
RatOS changes: rewritten as a browser overlay (HTML/CSS/JS) using selected images and sounds.
Original project: Ixar, https://github.com/Ixars/ransomdoors
DOORS and RANSOM/A-90: LSPLASH. Unofficial, non-commercial fan prank.

## Desktop, themes and files

- `shell/` holds the desktop: `os.js` (windows, taskbar, Start, notifications, files), `os.css` (the look of both themes), `icons.js` (one icon set per theme), `apps.js` (Files and Settings), `browser-themes.js` (RatOS, Chrome, Opera GX, Firefox and Zen looks for OPSEC).
- Desktop themes and browser themes are separate. Change them in **Settings**, or press the palette button in OPSEC.
- Looks are saved with the signed-in account. Files, pictures and typed text stay in the browser they were made in.
- `statics.js` serves these files compressed and cached. After a deploy, browsers load the new version by themselves.
