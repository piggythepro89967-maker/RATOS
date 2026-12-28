// RatOS desktop shell: settings, OS themes, windows, taskbar, Start, tray, notifications, menus and dialogs.
// Loaded after icons.js and before the page's own script; osStart() runs once the apps are known.
const $ = s => document.querySelector(s), LS = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (_) { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (_) { notify("Browser storage is full", "Something could not be saved. Remove apps or files you no longer need.", { id: "full", ico: "s-disk" }); return false; } },
};
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const osEl = html => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const plain = html => { const t = document.createElement("template"); t.innerHTML = html; return t.content.textContent; }; // "&amp;" to "&", never runs anything
const V = (document.currentScript.src.split("?v=")[1] || ""); // version of the shell files, part of their address so browsers can keep them

/* ---- parts of RatOS that load the first time they are needed ---- */
const LAZY = {};
function need(src) { return LAZY[src] = LAZY[src] || new Promise((ok, no) => { const s = document.createElement("script"); s.src = src + (V ? "?v=" + V : ""); s.onload = ok; s.onerror = () => { delete LAZY[src]; s.remove(); no(new Error("Could not load " + src)); }; document.head.appendChild(s); }); }
const lazily = (srcs, fn) => async (...a) => { try { for (const s of srcs) await need(s); return fn()(...a); } catch (e) { notify("This app didn't open", navigator.onLine ? e.message : "You're offline. Try again when you're connected.", { ico: "s-wifix" }); } };
const APPJS = ["/shell/apps.js"], WEBJS = ["/shell/browser-themes.js", "/browser.js"];
const openSettings = lazily(APPJS, () => settingsApp), openFiles = lazily(APPJS, () => filesApp), openFile = lazily(APPJS, () => fileOpen), openTerm = null;
const openOpsec = lazily(WEBJS, () => v => { if (wins.proxy) { showWin("proxy"); if (v) wins.proxy.go(v); } else { openProxyWeb(v); addSwitch("proxy", "Classic", classicToggle); } });
const openGames = lazily(["/shell/games.js"], () => gamesApp);
const EXJS = ["/shell/extras.js"], openClock = lazily(EXJS, () => clockApp), openCal = lazily(EXJS, () => calApp), openCam = lazily(EXJS, () => camApp), openRec = lazily(EXJS, () => recApp), openTasks = lazily(EXJS, () => tasksApp), openSnip = lazily(EXJS, () => snipApp);
const openUno = lazily(["/shell/unocore.js", "/shell/uno.js"], () => unoApp);
const callApp = lazily(["/shell/call.js"], () => callScreen);
const openMovies = lazily(["/shell/movies.js"], () => moviesApp);
const openMusic = lazily(["/shell/music.js"], () => musicApp);
const ratPlay = async id => { await openMusic(); if (wins.music && wins.music.play) wins.music.play(id); }; // "Play" on somebody's RatChat profile
/* a small button at the right of a title bar */
function addSwitch(id, label, fn) { const s = wins[id].el.querySelector(".tb>span:last-child"); if (s.firstChild) return; s.innerHTML = `<button title="Switch browser">${label}</button>`; s.firstChild.onpointerdown = e => e.stopPropagation(); s.firstChild.onclick = fn; }

/* ---- settings: one object, saved in this browser and (looks only) with the account ---- */
const PAL = [["#4fd1a5", "#7fd6ff"], ["#b48cff", "#ff7ad9"], ["#ff6b6b", "#ffb454"], ["#ffd166", "#7dd87d"], ["#1a7fe0", "#58b4ff"], ["#e0559a", "#ff9ec7"], ["#2fa84f", "#8ed35f"], ["#7d8b99", "#b8c4cf"], ["#4fd1a5", "#7fd6ff"]]; // the last one is "your own colour"
const MINE = PAL.length - 1;
/* what each OS theme starts with, and where it keeps things (see os.css) */
const TH = {
  ratos: { name: "RatOS", about: "Glossy tiles, a dock and a menu bar at the top.", bar: "dock", top: true, btn: "left", look: { mode: "dark", acc: 0, own: "#4fd1a5", wall: "bg:0" } },
  win11: { name: "Windows 11", about: "Flat Windows icons, a full-width taskbar and square title bar buttons.", bar: "task", btn: "right", look: { mode: "light", acc: 4, own: "#1a7fe0", wall: "bloom" } },
  mac: { name: "Mac", about: "Soft square icons, a glassy dock and a menu bar at the top.", bar: "dock", top: true, btn: "left", look: { mode: "light", acc: MINE, own: "#0a7aff", wall: "ridge" } },
  mint: { name: "Linux Mint", about: "Green folders, a dark panel and a menu in the corner.", bar: "task", btn: "right", align: "left", look: { mode: "light", acc: MINE, own: "#3a8f42", wall: "leaf" } },
  chromeos: { name: "ChromeOS", about: "Round icons, a shelf and a launcher button on the left.", bar: "task", btn: "right", look: { mode: "light", acc: MINE, own: "#1a73e8", wall: "hills" } },
  ubuntu: { name: "Ubuntu", about: "Orange and purple, a black top bar and a dock down the left side.", bar: "side", top: true, btn: "right", look: { mode: "dark", acc: MINE, own: "#e95420", wall: "dusk" } },
  boxy: { name: "Boxy", about: "Raised square buttons and a chunky bar, like computers from the 90s.", bar: "task", btn: "right", align: "left", look: { mode: "light", acc: MINE, own: "#2c5f94", wall: "tiles" } },
  neon: { name: "Neon Nights", about: "Glowing outlines on black, with a lit-up dock.", bar: "dock", top: true, btn: "right", look: { mode: "dark", acc: MINE, own: "#ff6bd6", wall: "grid" } },
  sketch: { name: "Sketchbook", about: "Ink drawings on paper, with the apps down the left side.", bar: "side", top: true, btn: "left", look: { mode: "light", acc: MINE, own: "#b5522f", wall: "ink" } },
  bubble: { name: "Bubblegum", about: "Soft pastels, puffy icons and very round corners.", bar: "dock", top: true, btn: "left", look: { mode: "light", acc: MINE, own: "#c93f88", wall: "cotton" } },
};
const THEMES = Object.fromEntries(Object.entries(TH).map(([k, t]) => [k, t.name])), themeOk = t => Object.hasOwn(TH, t) ? t : "ratos";
const OSDEF = () => ({ theme: "ratos", look: Object.fromEntries(Object.entries(TH).map(([k, t]) => [k, { ...t.look }])), align: "center", one: false, hidebar: true, glass: false, motion: true, santa: true, fps: 60, dnd: false, prof: { n: "", say: "", c1: "", c2: "", av: "" }, vol: 100, mute: false, bright: 100, warm: 0, h24: false, sec: false, at: 0, who: "" });
const OS = (() => {
  const d = OSDEF(), o = LS.get("os", null);
  if (o && typeof o === "object") return { ...d, ...o, theme: themeOk(o.theme), look: Object.fromEntries(Object.keys(TH).map(k => [k, { ...d.look[k], ...(o.look || {})[k] }])) };
  d.theme = themeOk(LS.get("theme", "ratos")); d.look.ratos.acc = Math.min(3, Number(LS.get("pal", 0)) || 0); d.look.ratos.wall = "bg:" + (Number(LS.get("bgm", 0)) || 0); // first run after the update: keep what was picked before
  return d;
})();
const lookNow = () => OS.look[OS.theme];
let pi = lookNow().acc, osT = 0;
function osSave(sync) { LS.set("os", OS); LS.set("theme", OS.theme); if (sync) { OS.at = Date.now(); LS.set("os", OS); clearTimeout(osT); osT = setTimeout(prefPush, 2500); } }
/* looks follow the account: whoever signs in gets their own theme back, on any computer. Files, shortcuts and pictures stay in this browser. */
const prefPack = () => ({ at: OS.at, theme: OS.theme, look: Object.fromEntries(Object.entries(OS.look).map(([k, l]) => [k, { ...l, wall: l.wall.startsWith("img:") ? "" : l.wall }])), align: OS.align, one: OS.one, glass: OS.glass, motion: OS.motion, fps: OS.fps, h24: OS.h24, prof: OS.prof, web: webPack() });
const webPack = () => { const w = LS.get("btheme", null); return w && { skin: w.skin, over: JSON.parse(JSON.stringify(w.over || {}, (k, v) => k === "title" || k === "img" ? undefined : v)) }; };
async function prefPush() { clearTimeout(osT); osT = 0; if (!ME) return; try { await authApi("prefs", prefPack()); } catch (_) {} }
async function prefPull(user) {
  try {
    const { prefs: p } = await authApi("prefs"); if (!ME || ME.username !== user) return;
    if (OS.who && OS.who !== user) { OS.prof = OSDEF().prof; } // somebody else signed in here: their own profile, not the last person's
    if (!p || (OS.who === user && OS.at > p.at)) { OS.who = user; if (!OS.at) OS.at = Date.now(); osSave(); profDraw(); return prefPush(); }
    if (OS.who === user && OS.at === p.at) return profDraw();
    const d = OSDEF(); if (p.prof && typeof p.prof === "object") OS.prof = { ...d.prof, ...p.prof };
    for (const k of ["align", "one", "glass", "motion", "fps", "h24"]) if (typeof p[k] === typeof d[k]) OS[k] = p[k];
    OS.theme = themeOk(p.theme);
    for (const k in TH) { const l = (p.look || {})[k] || {}, own = OS.look[k].wall; OS.look[k] = { mode: /^(light|dark)$/.test(l.mode) ? l.mode : d.look[k].mode, acc: PAL[l.acc] ? l.acc : d.look[k].acc, own: /^#[\da-f]{6}$/i.test(l.own) ? l.own : d.look[k].own, wall: (Object.hasOwn(WALLS, l.wall) || /^(bg:\d{1,3}|color:#[\da-f]{6})$/i.test(l.wall)) ? l.wall : own.startsWith("img:") ? own : d.look[k].wall }; }
    if (p.web && p.web.skin) { const w = LS.get("btheme", {}) || {}; const over = p.web.over || {}, mine = w.over || {}; for (const k in mine) { const h = (mine[k] || {}).home || {}; for (const f of ["title", "img"]) if (h[f] !== undefined) { over[k] = over[k] || {}; over[k].home = { ...over[k].home, [f]: h[f] }; } } LS.set("btheme", { ...w, skin: String(p.web.skin), over }); /* the heading you typed and your picture never leave this browser */ dispatchEvent(new Event("btheme")); }
    OS.at = p.at; OS.who = user; osSave(); applyLook(); profDraw();
  } catch (_) {} // offline: this browser's own settings are already in use
}

/* ---- your RatOS profile: Start, the lock screen, Settings and Games show it. Name, status, colors and a built-in picture follow the account; your own photo stays in this browser. ---- */
const AVS = ["🐀", "🐭", "🧀", "🐱", "🐶", "🦊", "🐸", "🐼", "🦄", "🐙", "🐲", "🤖", "👾", "👻", "🚀", "🎮", "🎧", "⚡", "🔥", "🌙", "🌈", "🍕", "⚽", "💎"];
let profPicU = "", profPicB = null;
const profNow = () => { const p = OS.prof || {}; return { n: p.n || LS.get("name", "") || "Rat", say: p.say || "", c1: p.c1 || "", c2: p.c2 || "", av: p.av || "", pic: profPicU }; };
const avaFill = e => { const p = profNow(), a = p.av && AVS[+p.av.slice(1)]; e.style.background = p.pic ? `#222 url(${p.pic}) center/cover` : p.c1 || p.c2 ? `linear-gradient(135deg,${p.c1 || "var(--acc)"},${p.c2 || p.c1 || "var(--acc2)"})` : ""; e.style.color = !p.pic && p.c1 ? lum(p.c1) > .26 ? "#06201a" : "#fff" : ""; e.textContent = p.pic ? "" : a || p.n[0].toUpperCase(); };
async function profDraw() {
  try { const x = await FS.kv("profpic"), b = x && x.u === OS.who ? x.b : null; if (b !== profPicB) { if (profPicU) URL.revokeObjectURL(profPicU); profPicB = b; profPicU = b ? URL.createObjectURL(b) : ""; } } catch (_) {}
  const p = profNow(); document.querySelectorAll(".lnm,#stu b").forEach(e => e.textContent = p.n); document.querySelectorAll(".lav").forEach(avaFill); const s = $("#lsay"); if (s) { s.textContent = p.say; s.hidden = !p.say; } dispatchEvent(new Event("osprof"));
}
async function profPic() { // the picture as a file, for RatChat
  if (profPicB) return profPicB; const p = profNow(), a = p.av && AVS[+p.av.slice(1)]; if (!a) return null; const c = document.createElement("canvas"); c.width = c.height = 320; const g = c.getContext("2d"), l = g.createLinearGradient(0, 0, 320, 320); l.addColorStop(0, p.c1 || PAL[pi][0]); l.addColorStop(1, p.c2 || p.c1 || PAL[pi][1]); g.fillStyle = l; g.fillRect(0, 0, 320, 320); g.font = "170px system-ui"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(a, 160, 172); return new Promise(r => c.toBlob(r, "image/png"));
}
async function profSetPic(file) { if (!file) await FS.kv("profpic", null); else { const im = await createImageBitmap(file), n = Math.min(im.width, im.height), c = document.createElement("canvas"); c.width = c.height = 320; c.getContext("2d").drawImage(im, (im.width - n) / 2, (im.height - n) / 2, n, n, 0, 0, 320, 320); im.close(); await FS.kv("profpic", { u: OS.who, b: await new Promise(r => c.toBlob(r, "image/webp", .9)) }); } return profDraw(); }

/* ---- OS themes ---- */
const lum = c => { const [r, g, b] = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
const tint = (c, f) => "#" + [1, 3, 5].map(i => { const v = parseInt(c.slice(i, i + 2), 16); return Math.max(0, Math.min(255, Math.round(f > 0 ? v + (255 - v) * f : v * (1 + f)))).toString(16).padStart(2, "0"); }).join("");
/* the theme pictures: Bloom is a photo, the others are small drawings */
const drawn = (bg, x) => `${bg} url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice">${x}</svg>`)}") center/cover`;
const grad = (id, a, b, v = 'x1="0" y1="0" x2="0" y2="1"') => `<linearGradient id="${id}" ${v}><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`, slant = 'x1="0" y1="0" x2="1" y2="1"';
const WALLS = {
  bloom: ["Bloom", "#b8d9f0 url(/shell/bloom.webp) center/cover"],
  ridge: ["Ridge", drawn("#3b4fb8", `<defs>${grad("a", "#2a3fa8", "#f3a6b4")}${grad("b", "#7d5bd6", "#e0607e", slant)}${grad("c", "#e8557a", "#f79a4b", slant)}${grad("d", "#5a35b0", "#b13a8c", slant)}${grad("e", "#1d2f8f", "#5b2f9e", slant)}${grad("f", "#0f1d63", "#26307f", slant)}</defs><path fill="url(#a)" d="M0 0h1600v1000H0z"/><path fill="url(#b)" opacity=".8" d="M0 520C220 380 430 330 700 450s560 60 900-130v680H0z"/><path fill="url(#c)" d="M0 660c260-190 520-130 800-20s560 20 800-150v510H0z"/><path fill="url(#d)" d="M0 720c300-60 480 60 760 100s560-60 840-210v390H0z"/><path fill="url(#e)" d="M0 850c240-130 560-80 820 10s520 0 780-110v250H0z"/><path fill="url(#f)" d="M0 930c320-70 620 20 900 30s480-40 700-100v140H0z"/>`)],
  leaf: ["Mint Leaf", drawn("#2c4a34", `<defs>${grad("a", "#1d2b26", "#4f8a4a", slant)}${grad("b", "#8cc768", "#3f8a48", slant)}${grad("c", "#5fa552", "#26583a", slant)}</defs><path fill="url(#a)" d="M0 0h1600v1000H0z"/><g opacity=".9"><path fill="url(#c)" opacity=".55" d="M1620 330C1320 260 1080 420 960 760c250 60 520-40 660-250z"/><path fill="url(#b)" d="M1640 560c-330-90-600 60-760 440 290 40 580-60 760-280z"/><path d="M880 1000c190-190 420-310 760-360M1080 850l-10-130M1200 770l0-140M1320 710l20-130M1120 820l160 60M1270 736l170 60" fill="none" stroke="#d6f0c0" stroke-opacity=".45" stroke-width="5" stroke-linecap="round"/></g><path fill="url(#c)" opacity=".35" d="M-40 60c220-40 400 60 470 300-200 30-380-60-470-200z"/>`)],
  hills: ["Paper Hills", drawn("#5f8fd3", `<defs>${grad("a", "#3f74c4", "#c79bb8")}</defs><path fill="url(#a)" d="M0 0h1600v1000H0z"/><circle cx="1180" cy="330" r="130" fill="#fbbc04" opacity=".85"/><path fill="#6f9fe6" d="M0 600c200-140 420-150 640-30s520 90 960-110v540H0z"/><path fill="#4a7fd4" d="M0 720c260-120 460-60 700 20s560 40 900-130v390H0z"/><path fill="#3f9b63" d="M0 830c220-110 520-90 800-10s520 20 800-90v270H0z"/><path fill="#c9604f" d="M0 940c260-70 520-70 760-20s560 10 840-70v150H0z"/>`)],
  dusk: ["Aubergine", drawn("#5e2750", `<defs>${grad("a", "#2c001e", "#e95420", slant)}${grad("b", "#ff9a6b", "#e95420", slant)}</defs><path fill="url(#a)" d="M0 0h1600v1000H0z"/><g fill="#fff"><path opacity=".04" d="M0 1000L620 0h420L420 1000z"/><path opacity=".05" d="M700 1000l900-820v820z"/></g><g fill="none" stroke="#fff"><circle cx="1130" cy="540" r="190" stroke-opacity=".16" stroke-width="46"/><circle cx="1130" cy="540" r="330" stroke-opacity=".08" stroke-width="26"/><circle cx="1130" cy="540" r="470" stroke-opacity=".05" stroke-width="14"/></g>`)],
  tiles: ["Mosaic", (() => { let p = ""; const C = ["#2f7f83", "#2a7377", "#358a8c", "#256a70", "#3d9592"]; for (let y = 0; y < 13; y++) for (let x = 0; x < 20; x++) { const k = (x * 7 + y * 11 + x * y * 3) % 5; p += `<path fill="${C[k]}" d="M${x * 80} ${y * 80}h80v80h-80z"/>`; if ((x + y * 3) % 7 === 0) p += `<path fill="#f0c65a" opacity=".55" d="M${x * 80 + 40} ${y * 80 + 14}l26 26-26 26-26-26z"/>`; } return drawn("#2f7f83", p); })()],
  grid: ["Night Grid", (() => { let p = ""; for (let i = -14; i <= 14; i++) p += `M${800 + i * 34} 610L${800 + i * 260} 1000`; for (let i = 0; i < 9; i++) p += `M0 ${(610 + 390 * (i / 8) ** 2.200).toFixed(0)}h1600`; let c = ""; const H = [90, 150, 70, 210, 120, 260, 100, 180, 60, 230, 140, 80, 190, 110, 240, 70, 160, 130, 200, 90]; H.forEach((h, i) => { c += `<path fill="#0a0820" d="M${i * 80} ${610 - h}h72v${h}h-72z"/>`; for (let r = 0; r < Math.floor(h / 26); r++) for (let k = 0; k < 3; k++) if ((i * 5 + r * 3 + k * 7) % 4 === 0) c += `<path fill="${["#4fe3ff", "#ff6bd6", "#ffe066"][(i + r + k) % 3]}" opacity=".75" d="M${i * 80 + 12 + k * 19} ${622 - h + r * 26}h9v11h-9z"/>`; }); return drawn("#0b0a1c", `<defs>${grad("a", "#080618", "#4a1a6b")}${grad("b", "#2a0f4d", "#080618")}</defs><path fill="url(#a)" d="M0 0h1600v612H0z"/><path fill="url(#b)" d="M0 610h1600v390H0z"/>${c}<path d="${p}" fill="none" stroke="#ff6bd6" stroke-opacity=".5" stroke-width="2"/><path d="M0 610h1600" stroke="#ffb3ea" stroke-width="4"/>`); })()],
  ink: ["Ink Hills", drawn("#f3ead8", `<path fill="#f3ead8" d="M0 0h1600v1000H0z"/><circle cx="1150" cy="300" r="105" fill="#f3ab93" opacity=".75"/><path d="M1062 270c40-90 160-90 190 10s-60 150-130 120-70-80-60-130z" fill="none" stroke="#2f2a26" stroke-width="4"/><path fill="#a8dce8" opacity=".6" d="M0 640c200-150 420-170 640-60s560 60 960-90v510H0z"/><path fill="#b9da94" opacity=".7" d="M0 780c260-120 520-80 780-10s520 40 820-90v320H0z"/><g fill="none" stroke="#2f2a26" stroke-width="4" stroke-linecap="round"><path d="M0 632c200-150 420-170 640-60s560 60 960-90M0 772c260-120 520-80 780-10s520 40 820-90M0 905c300-70 620-60 900-30s480 0 700-50"/><path stroke-width="3" d="M250 690v-70m-26 30c4-46 48-46 52 0-10 16-42 16-52 0M330 700v-55m-20 24c3-36 37-36 40 0-8 12-32 12-40 0M1240 720v-90m-32 38c5-58 59-58 64 0-12 20-52 20-64 0M420 250c14-16 26-16 34 0 10-16 22-16 34 0M520 190c10-12 20-12 26 0 8-12 18-12 26 0"/><path stroke-width="2.500" opacity=".55" d="M120 830l40 26M190 812l40 26M560 830l36 24M640 836l36 24M980 850l40 22M1330 800l36 26M1410 780l36 26"/></g>`)],
  cotton: ["Cotton Sky", drawn("#ffd0e6", `<defs>${grad("a", "#a9c8ff", "#ffc4e1")}</defs><path fill="url(#a)" d="M0 0h1600v1000H0z"/><circle cx="1210" cy="270" r="95" fill="#fff3c9"/><g fill="#fff"><g opacity=".5"><circle cx="300" cy="330" r="70"/><circle cx="390" cy="300" r="95"/><circle cx="490" cy="335" r="65"/><path d="M300 335h190v65H300z"/></g><g opacity=".6"><circle cx="1010" cy="480" r="60"/><circle cx="1095" cy="450" r="85"/><circle cx="1190" cy="485" r="60"/><path d="M1010 485h180v60h-180z"/></g></g><g fill="#ffb3d6"><circle cx="80" cy="900" r="190"/><circle cx="360" cy="930" r="170"/><circle cx="640" cy="900" r="200"/><circle cx="960" cy="940" r="180"/><circle cx="1260" cy="900" r="200"/><circle cx="1540" cy="920" r="180"/></g><g fill="#fff0f8"><circle cx="0" cy="1010" r="170"/><circle cx="230" cy="1040" r="170"/><circle cx="500" cy="1030" r="180"/><circle cx="800" cy="1050" r="190"/><circle cx="1100" cy="1040" r="180"/><circle cx="1400" cy="1030" r="180"/><circle cx="1620" cy="1010" r="150"/></g>`)],
};
const wallCss = w => Object.hasOwn(WALLS, w) ? WALLS[w][1] : w.startsWith("color:") ? w.slice(6) : "";
let wallUrl = "", wallAt = "";
function applyLook() {
  const L = lookNow(), H = document.documentElement; H.dataset.os = OS.theme; H.dataset.mode = L.mode; const t = TH[OS.theme]; H.dataset.bar = t.bar; H.dataset.top = t.top ? "on" : "off"; H.dataset.btn = t.btn; H.dataset.align = t.align || OS.align; H.dataset.motion = OS.motion ? "on" : "off"; H.dataset.glass = OS.glass ? "on" : "off";
  PAL[MINE] = [L.own, tint(L.own, .35)]; pi = L.acc; const [a, b] = PAL[pi]; H.style.setProperty("--acc", a); H.style.setProperty("--acc2", b); H.style.setProperty("--acct", lum(a) > .26 ? "#06201a" : "#fff");
  // the tray and search button exist once and move to where the theme keeps them
  if (!t.top) { $("#sbtn").after($("#osearch")); $("#task").append($("#tray")); } else $(".mr").append($("#osearch"), $("#tray"));
  if (icoTheme !== OS.theme) repaintIcons(OS.theme);
  applyWall(); clockTick(); if (typeof layoutIcons === "function") layoutIcons(); applyScreen(); dispatchEvent(new Event("oslook"));
}
async function applyWall() {
  const w = lookNow().wall, el = $("#wall"), isBg = w.startsWith("bg:"); $("#bg").hidden = !isBg; el.hidden = isBg; wallAt = w;
  if (isBg) { const i = +w.slice(3) || 0; if (typeof bgi !== "undefined" && bgi !== i) setBg(i, 0, true); return; }
  if (w.startsWith("img:")) { let f = await FS.kv(w); if (f && OS.fps < 1 && await movingPic(f)) f = await shrinkPic(f, 2560).catch(() => f); /* "Don't move" shows a GIF's first frame */ if (wallAt !== w) return; if (!f) { lookNow().wall = OSDEF().look[OS.theme].wall; return applyWall(); } if (wallUrl) URL.revokeObjectURL(wallUrl); wallUrl = URL.createObjectURL(f); el.style.background = `#111 url(${wallUrl}) center/cover`; } else el.style.background = wallCss(w);
}
function setWall(w) { lookNow().wall = w; osSave(true); applyWall(); }
function setMode(m) { lookNow().mode = m; osSave(true); applyLook(); }
function setAccent(i, own) { const L = lookNow(); L.acc = i; if (own) L.own = own; osSave(true); applyLook(); }
function setPal() { setAccent(pi); }
function applyDesktopTheme(name, say) { const t = themeOk(name); if (t !== OS.theme) { OS.theme = t; osSave(true); applyLook(); if (say) notify(THEMES[t] + " theme applied", "Icons, windows and the taskbar changed with it. Browser themes are separate.", { ico: "bgs", id: "theme" }); } }
const osCovered = () => { const w = wins[activeId]; return !!(w && w.snap === "max" && !w.el.classList.contains("min")); }; // the wallpaper can't be seen, so it doesn't need to move
function applyScreen() { for (const [id, v] of [["dim", (100 - OS.bright) / 100 * .75], ["warm", OS.warm / 100 * .32]]) { let e = $("#" + id); if (!v) { if (e) e.remove(); continue; } if (!e) { e = document.createElement("div"); e.id = id; document.body.append(e); } e.style.opacity = v; } }

/* ---- windows ---- */
let z = 10, activeId = null; const wins = {};
const deskBox = () => { const d = $("#desk"); return { w: d.clientWidth, h: d.clientHeight, x: d.offsetLeft, y: d.offsetTop }; };
function openWin(id, title, w, h, build) {
  if (isLocked(id)) return lockSay();
  if (wins[id]) return showWin(id);
  document.querySelectorAll(".win.closing").forEach(e => e.remove());
  const D = deskBox(), n = Object.keys(wins).length, old = LS.get("winpos", {})[id], el = document.createElement("div");
  let g = old && !old.max ? old : { w: old ? old.w : w, h: old ? old.h : h }; g = { ...g, w: Math.min(g.w, D.w), h: Math.min(g.h, D.h) };
  if (g.x === undefined || Object.values(wins).some(o => Math.abs(o.el.offsetLeft - g.x) < 8 && Math.abs(o.el.offsetTop - g.y) < 8)) { g.x = Math.max(0, (D.w - g.w) / 2 + (n % 6 - 2) * 28); g.y = Math.max(0, (D.h - g.h) / 2.6 + (n % 6 - 2) * 24); }
  g.x = Math.min(Math.max(0, g.x), D.w - g.w); g.y = Math.min(Math.max(0, g.y), Math.max(0, D.h - g.h));
  el.className = "win opening"; el.style.cssText = `width:${g.w}px;height:${g.h}px;left:${g.x}px;top:${g.y}px`; el.dataset.id = id; el.setAttribute("role", "dialog");
  el.innerHTML = `<div class="tb"><div class="dots"><button data-a="m" title="Minimize" aria-label="Minimize">${si("min")}</button><button data-a="z" title="Maximize" aria-label="Maximize">${si("max")}</button><button data-a="x" title="Close" aria-label="Close">${si("close")}</button></div>${ico(icoOf(id))}<b></b><span class="tbx"></span></div><div class="body"></div>` + ["n", "s", "e", "w", "ne", "nw", "se", "sw"].map(d => `<i class="rz ${d}" data-d="${d}"></i>`).join("");
  const name = plain(title); el.querySelector(".tb b").textContent = name; el.setAttribute("aria-label", name || appName(id));
  $("#desk").appendChild(el); const W = wins[id] = { el, title: name, snap: null, rest: null };
  setTimeout(() => el.classList.remove("opening"), 220);
  el.addEventListener("pointerdown", () => focus(id), true);
  el.querySelector(".dots").onclick = e => { const a = e.target.closest("[data-a]")?.dataset.a; if (a === "x") closeW(id); if (a === "m") minWin(id); if (a === "z") snapWin(id, W.snap === "max" ? null : "max"); };
  const zb = el.querySelector('[data-a="z"]'); let zt; zb.onpointerenter = e => { if (e.pointerType === "mouse") zt = setTimeout(() => snapMenu(id, zb), 550); }; zb.onpointerleave = () => clearTimeout(zt); zb.addEventListener("click", () => { clearTimeout(zt); $("#snaps")?.remove(); });
  const tb = el.querySelector(".tb"); tb.ondblclick = e => { if (!e.target.closest("button")) snapWin(id, W.snap === "max" ? null : "max"); }; tb.onpointerdown = e => dragWin(e, id); tb.oncontextmenu = e => { e.preventDefault(); ctxMenu(e.clientX, e.clientY, winMenu(id)); };
  el.querySelectorAll(".rz").forEach(r => r.onpointerdown = e => sizeWin(e, id, r.dataset.d));
  build(el.querySelector(".body"), el);
  if (old && old.max) { W.rest = null; snapWin(id, "max", true); }
  usedApp(id); focus(id, true);
}
function showWin(id) { const w = wins[id]; if (!w) return; w.el.classList.remove("min"); focus(id); }
function focus(id, force) {
  const w = wins[id]; if (!w) return; if (!force && activeId === id && !w.el.classList.contains("min") && w.el.dataset.f === "1") return;
  for (const k in wins) if (k !== id && wins[k].el.dataset.f) wins[k].el.dataset.f = "";
  w.el.style.zIndex = ++z; w.el.dataset.f = "1"; dock();
}
function minWin(id) { const w = wins[id]; if (!w) return; w.el.classList.add("min"); w.el.dataset.f = ""; topWin(); }
function topWin() { const l = Object.entries(wins).filter(([, w]) => !w.el.classList.contains("min")).sort((a, b) => b[1].el.style.zIndex - a[1].el.style.zIndex); l.length ? focus(l[0][0], true) : dock(); }
function closeW(id) {
  const w = wins[id]; if (!w) return; if (w.guard && !w.guard()) return; // an app can hold on to unsaved work
  if (!/^(play|cat):/.test(id)) { const p = LS.get("winpos", {}), g = w.snap ? w.rest : winBox(w.el); if (g) { p[id] = { x: Math.round(g.x), y: Math.round(g.y), w: Math.round(g.w), h: Math.round(g.h), ...(w.snap === "max" ? { max: 1 } : {}) }; const ks = Object.keys(p); if (ks.length > 80) delete p[ks[0]]; LS.set("winpos", p); } }
  delete wins[id]; w.el.dataset.f = ""; w.el.classList.add("closing"); w.el.querySelectorAll("video,audio").forEach(m => m.pause()); setTimeout(() => w.el.remove(), 150); topWin();
}
const winBox = el => ({ x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight });
const ZONES = { max: [0, 0, 1, 1], l: [0, 0, .5, 1], r: [.5, 0, .5, 1], t: [0, 0, 1, .5], b: [0, .5, 1, .5], tl: [0, 0, .5, .5], tr: [.5, 0, .5, .5], bl: [0, .5, .5, .5], br: [.5, .5, .5, .5], l3: [0, 0, 1 / 3, 1], c3: [1 / 3, 0, 1 / 3, 1], r3: [2 / 3, 0, 1 / 3, 1], l6: [0, 0, .6, 1], r4: [.6, 0, .4, 1] };
function snapWin(id, zone, quick) {
  const w = wins[id]; if (!w) return; const el = w.el; if (!w.snap) w.rest = winBox(el);
  if (!quick) { el.classList.add("glide"); setTimeout(() => el.classList.remove("glide"), 230); }
  w.snap = zone; el.classList.toggle("max", zone === "max"); fullDraw(); el.classList.toggle("snapd", !!zone && zone !== "max");
  const px = v => v + "px", pc = v => +(v * 100).toFixed(3) + "%";
  if (zone) { const [x, y, a, b] = ZONES[zone]; Object.assign(el.style, { left: pc(x), top: pc(y), width: pc(a), height: pc(b) }); } else if (w.rest) { const D = deskBox(), r = w.rest; Object.assign(el.style, { left: px(Math.min(r.x, D.w - 80)), top: px(Math.max(0, Math.min(r.y, D.h - 40))), width: px(Math.min(r.w, D.w)), height: px(Math.min(r.h, D.h)) }); }
  const b = el.querySelector('[data-a="z"]'); b.innerHTML = si(zone === "max" ? "rest" : "max"); b.title = zone === "max" ? "Restore" : "Maximize"; b.setAttribute("aria-label", b.title);
}
function pointerDrag(e, move, up) { // follows one pointer even over embedded pages
  document.body.classList.add("busy"); let last = null, raf = 0; const id = e.pointerId;
  const mv = m => { if (m.pointerId !== id) return; last = m; if (!raf) raf = requestAnimationFrame(() => { raf = 0; move(last); }); };
  const end = m => { if (m.pointerId !== undefined && m.pointerId !== id) return; removeEventListener("pointermove", mv); removeEventListener("pointerup", end); removeEventListener("pointercancel", end); cancelAnimationFrame(raf); document.body.classList.remove("busy"); if (m.type === "pointerup") move(m); up && up(m); };
  addEventListener("pointermove", mv); addEventListener("pointerup", end); addEventListener("pointercancel", end);
}
function dragWin(e, id) {
  if (e.button || e.target.closest("button")) return; const w = wins[id], el = w.el, sx = e.clientX, sy = e.clientY; let D = deskBox(), o = winBox(el), on = false, zone = null; const sn = $("#snap");
  pointerDrag(e, m => {
    if (!on) { if (Math.hypot(m.clientX - sx, m.clientY - sy) < 5) return; on = true; if (w.snap) { const r = w.rest || o, k = (sx - D.x - o.x) / o.w; snapWin(id, null, true); D = deskBox(); /* the taskbar is back */ o = { x: sx - D.x - r.w * k, y: sy - D.y - 18, w: r.w, h: r.h }; } }
    el.style.left = Math.min(D.w - 60, Math.max(60 - o.w, o.x + m.clientX - sx)) + "px"; el.style.top = Math.min(D.h - 30, Math.max(0, o.y + m.clientY - sy)) + "px";
    const L = m.clientX < 8, R = m.clientX > innerWidth - 8, T = m.clientY < D.y + 6, hi = m.clientY < D.y + D.h * .22, lo = m.clientY > D.y + D.h * .78;
    const nz = L ? hi ? "tl" : lo ? "bl" : "l" : R ? hi ? "tr" : lo ? "br" : "r" : T ? "max" : null;
    if (nz !== zone) { zone = nz; sn.classList.toggle("on", !!nz); if (nz) { const [x, y, a, b] = ZONES[nz]; Object.assign(sn.style, { left: D.x + x * D.w + 4 + "px", top: D.y + y * D.h + 4 + "px", width: a * D.w - 8 + "px", height: b * D.h - 8 + "px" }); } }
  }, () => { sn.classList.remove("on"); if (zone) snapWin(id, zone); });
}
function sizeWin(e, id, d) {
  if (e.button) return; e.preventDefault(); const el = wins[id].el, o = winBox(el), sx = e.clientX, sy = e.clientY, MW = 280, MH = 160;
  pointerDrag(e, m => {
    const dx = m.clientX - sx, dy = m.clientY - sy, s = el.style;
    if (d.includes("e")) s.width = Math.max(MW, o.w + dx) + "px"; if (d.includes("s")) s.height = Math.max(MH, o.h + dy) + "px";
    if (d.includes("w")) { const w = Math.max(MW, o.w - dx); s.width = w + "px"; s.left = o.x + o.w - w + "px"; } if (d.includes("n")) { const h = Math.max(MH, Math.min(o.h - dy, o.y + o.h)); s.height = h + "px"; s.top = o.y + o.h - h + "px"; }
  });
}
function snapMenu(id, at) {
  $("#snaps")?.remove(); if (!wins[id]) return; const r = at.getBoundingClientRect(), e = osEl(`<div id="snaps">${[["l", "r"], ["l6", "r4"], ["l3", "c3", "r3"], ["tl", "tr", "bl", "br"], ["t", "b"], ["max"]].map(g => `<div style="grid-template-columns:${g.length === 4 || g.length === 2 && g[0] !== "t" ? g[0] === "l6" ? "3fr 2fr" : "1fr 1fr" : g.length === 3 ? "1fr 1fr 1fr" : "1fr"}">${g.map(k => `<button data-z="${k}" aria-label="Snap ${k}"></button>`).join("")}</div>`).join("")}</div>`);
  document.body.append(e); e.style.left = Math.max(6, Math.min(r.left - 90, innerWidth - 244)) + "px"; e.style.top = r.bottom + 6 + "px";
  e.onclick = x => { const k = x.target.dataset.z; if (k) { snapWin(id, k); focus(id); e.remove(); } }; let t; e.onpointerleave = () => t = setTimeout(() => e.remove(), 350); e.onpointerenter = () => clearTimeout(t); at.addEventListener("pointerleave", () => t = setTimeout(() => e.remove(), 500), { once: true });
}
const winMenu = id => { const w = wins[id]; return [["Restore", () => { showWin(id); if (w.snap) snapWin(id, null); }, { ico: "rest", dis: !w.snap && !w.el.classList.contains("min") }], ["Minimize", () => minWin(id), { ico: "min" }], ["Maximize", () => { showWin(id); snapWin(id, "max"); }, { ico: "max", dis: w.snap === "max" }], ["Full screen", () => { showWin(id); fullScreen(id); }, { ico: "full", key: "Ctrl+Alt+F" }], 0, ["Snap left", () => { showWin(id); snapWin(id, "l"); }, { ico: "snapl", key: "Ctrl+Alt+←" }], ["Snap right", () => { showWin(id); snapWin(id, "r"); }, { ico: "snapr", key: "Ctrl+Alt+→" }], 0, ["Close", () => closeW(id), { ico: "close" }]]; };
/* full screen: while the window in front is maximized, the taskbar and menu bar slide away. Pushing the pointer against their edge brings them back. */
let peekT = 0, peekS = "";
const isFull = () => { const w = wins[activeId]; return !!(OS.hidebar && w && w.snap === "max" && w.el.dataset.f === "1" && !w.el.classList.contains("min")); };
function fullDraw() {
  const H = document.documentElement, on = isFull() ? "1" : ""; if ((H.dataset.full || "") === on) return; if (on) H.dataset.full = "1"; else delete H.dataset.full; if (!on) peek(""); if (on && !LS.get("fullTip", false)) { LS.set("fullTip", true); notify("The taskbar is hidden", `Push the pointer against the ${TH[OS.theme].bar === "side" ? "left" : "bottom"} edge to bring it back. Settings, Desktop and taskbar, can turn this off.`, { ico: "s-full", id: "full0" }); }
}
function peek(s) { clearTimeout(peekT); if (peekS === s) return; peekS = s; const H = document.documentElement; if (s) H.dataset.peek = s; else delete H.dataset.peek; }
const peekBusy = () => menuEls.length || dkDrag || !$("#start").hidden || $(".fly") || $("#task").matches(":hover") || $("#menubar").matches(":hover") || $("#edgeb").matches(":hover") || $("#edget").matches(":hover");
const peekOff = () => { clearTimeout(peekT); peekT = setTimeout(() => peekBusy() ? peekOff() : peek(""), 450); };
function fullInit() {
  for (const [i, s, ms] of [["edgeb", "b", 60], ["edget", "t", 320]]) { const e = osEl(`<div id="${i}"></div>`); let t = 0; document.body.append(e); e.onpointerenter = p => { if (p.pointerType !== "mouse") return; t = setTimeout(() => { peek(s); peekOff(); }, ms); }; e.onpointerleave = () => clearTimeout(t); e.onpointerdown = () => { clearTimeout(t); peek(s); peekOff(); }; }
}
function fullScreen(id) { if (document.fullscreenElement) { document.exitFullscreen(); if (wins[id]) snapWin(id, null); return; } if (wins[id]) snapWin(id, "max"); document.documentElement.requestFullscreen?.().catch(() => notify("Full screen isn't available", "This browser didn't allow it.", { ico: "s-full" })); }
const showDesk = () => { const l = Object.keys(wins).filter(k => !wins[k].el.classList.contains("min")); if (l.length) { showDesk.was = l; l.forEach(k => wins[k].el.classList.add("min")); topWin(); } else { (showDesk.was || []).forEach(k => wins[k] && wins[k].el.classList.remove("min")); topWin(); } };
/* clicking inside an embedded page also brings its window forward and closes open menus */
addEventListener("blur", () => setTimeout(() => { const f = document.activeElement; if (f && f.tagName === "IFRAME") { const w = f.closest(".win"); if (w) focus(w.dataset.id); closeFlys(); closeMenus(); } }, 0));
addEventListener("resize", () => { const D = deskBox(); for (const { el, snap } of Object.values(wins)) if (!snap) { const b = winBox(el); if (b.x > D.w - 60) el.style.left = Math.max(0, D.w - b.w) + "px"; if (b.y > D.h - 30) el.style.top = Math.max(0, D.h - b.h) + "px"; } });

/* ---- taskbar: pinned apps, then whatever else is running ---- */
const appOf = id => APPS.find(a => a[0] === id), appName = id => (appOf(id) || [])[2] || (wins[id] && (wins[id].el.querySelector(".tb b").textContent || wins[id].title)) || "App";
const runApp = id => { const a = appOf(id); if (a) isLocked(id) ? lockSay() : a[3](); };
let PINS = LS.get("pins", null), SPINS = LS.get("spins", null), RECENT = LS.get("recent", []);
const isPin = id => PINS.includes(id);
function togglePin(id) { PINS = isPin(id) ? PINS.filter(x => x !== id) : [...PINS, id]; LS.set("pins", PINS); dock(); }
function toggleSpin(id) { SPINS = SPINS.includes(id) ? SPINS.filter(x => x !== id) : [...SPINS, id]; LS.set("spins", SPINS); startDraw(); }
function usedApp(id) { if (/^f:/.test(id) || !appOf(id)) return; RECENT = [id, ...RECENT.filter(x => x !== id)].slice(0, 12); LS.set("recent", RECENT); }
let dockKey = "";
function dock() {
  const act = wins[activeId] && wins[activeId].el.dataset.f === "1" ? activeId : null; activeId = Object.keys(wins).find(k => wins[k].el.dataset.f === "1" && !wins[k].el.classList.contains("min")) || null;
  if (!PINS) return; $("#mbapp").textContent = activeId ? appName(activeId) : "Desktop";
  const ids = [...PINS.filter(appOf), ...Object.keys(wins).filter(k => !isPin(k))], key = ids.join("|") + "|" + APPS.length, box = $("#tbtn");
  if (key !== dockKey) { dockKey = key; box.innerHTML = ids.map(id => `<button class="ti" data-i="${esc(id)}">${ico(icoOf(id))}</button>`).join(""); } // only rebuilt when the list itself changed
  for (const b of box.children) { const id = b.dataset.i, w = wins[id]; b.classList.toggle("on", !!w); b.classList.toggle("act", id === activeId); const n = appName(id); if (b.title !== n) { b.title = n; b.setAttribute("aria-label", n); } }
  fullDraw(); if (act !== activeId) dispatchEvent(new Event("osfocus"));
}
let dkMoved = 0, dkDrag = null;
function taskbarInit() {
  const box = $("#tbtn"), bar = $("#task");
  box.onclick = e => { const b = e.target.closest(".ti"); if (!b || performance.now() - dkMoved < 350) return; const id = b.dataset.i, w = wins[id]; if (!w) return runApp(id); id === activeId ? minWin(id) : showWin(id); };
  box.addEventListener("auxclick", e => { const b = e.target.closest(".ti"); if (e.button === 1 && b) { e.preventDefault(); if (wins[b.dataset.i]) closeW(b.dataset.i); } });
  box.addEventListener("pointerdown", e => {
    const b = e.target.closest(".ti"); if (e.button || !b || !isPin(b.dataset.i)) return; const side = TH[OS.theme].bar === "side" ? 1 : 0, sx = side ? e.clientY : e.clientX; let on = false;
    pointerDrag(e, m => { const dx = (side ? m.clientY : m.clientX) - sx; if (!on && Math.abs(dx) < 8) return; on = true; dkDrag = b; b.style.transition = "none"; b.style.zIndex = 5; b.style.transform = `translate${side ? "Y" : "X"}(${dx}px) scale(1.12)`; }, m => {
      dkDrag = null; b.style.cssText = ""; if (!on) return; dkMoved = performance.now(); const oth = [...box.children].filter(x => x !== b && isPin(x.dataset.i)); let i = 0; oth.forEach(x => { const r = x.getBoundingClientRect(); if (side ? m.clientY > r.top + r.height / 2 : m.clientX > r.left + r.width / 2) i++; });
      const ids = oth.map(x => x.dataset.i); ids.splice(i, 0, b.dataset.i); PINS = [...ids, ...PINS.filter(x => !ids.includes(x))]; LS.set("pins", PINS); dock();
    });
  });
  // a dock (RatOS, Mac) grows under the pointer
  let mx0 = 0, raf = 0; bar.addEventListener("pointermove", e => { if (TH[OS.theme].bar !== "dock" || dkDrag || !OS.motion || e.pointerType !== "mouse") return; mx0 = e.clientX; if (!raf) raf = requestAnimationFrame(() => { raf = 0; const bs = [...bar.querySelectorAll(".ti")], c = bs.map(b => b.offsetLeft + (b.offsetParent === bar ? bar.offsetLeft - bar.offsetWidth / 2 : 0) + b.offsetWidth / 2); const base = bar.getBoundingClientRect().left; bs.forEach((b, i) => { const x = b.offsetParent === bar ? base + b.offsetLeft + b.offsetWidth / 2 : c[i]; b.style.transform = `scale(${(1 + .28 * Math.max(0, 1 - Math.abs(mx0 - x) / 110)).toFixed(3)})`; }); }); });
  bar.addEventListener("pointerleave", () => { cancelAnimationFrame(raf); raf = 0; bar.querySelectorAll(".ti").forEach(b => b.style.transform = ""); });
  bar.addEventListener("contextmenu", e => {
    e.preventDefault(); const b = e.target.closest("#tbtn .ti"); if (e.target.closest("#tray")) return;
    if (e.target.closest("#sbtn")) return ctxMenu(e.clientX, e.clientY, [["Settings", () => openSettings(), { ico: "gear" }], ["File Explorer", () => openFiles(), { ico: "fold" }], ["Search", openSpot, { ico: "search", key: "Ctrl+Space" }], ["App Store", () => openStore("discover"), { ico: "grid" }], ["Task Manager", () => openTasks(), { ico: "list", key: "Ctrl+Alt+T" }], ["Take a screenshot", () => withApp("snip", openSnip), { ico: "full", key: "Ctrl+Alt+P" }], 0, ["Show desktop", showDesk, { ico: "desk" }], 0, ...powerItems()]);
    if (!b) return ctxMenu(e.clientX, e.clientY, [["Show desktop", showDesk, { ico: "desk", key: "Ctrl+Alt+D" }], ["Close all windows", () => Object.keys(wins).forEach(closeW), { ico: "close", dis: !Object.keys(wins).length }], ["Task Manager", () => openTasks(), { ico: "list", key: "Ctrl+Alt+T" }], 0, ["Taskbar settings", () => openSettings("taskbar"), { ico: "gear" }]]);
    const id = b.dataset.i; ctxMenu(e.clientX, e.clientY, [[appName(id), () => wins[id] ? showWin(id) : runApp(id), { ico: "open" }], ...(appOf(id) ? [[isPin(id) ? "Unpin from taskbar" : "Pin to taskbar", () => togglePin(id), { ico: isPin(id) ? "unpin" : "pin" }]] : []), ...(wins[id] ? [0, ...winMenu(id)] : [])]);
  });
  $("#sbtn").innerHTML = ico("start"); $("#sbtn").onclick = () => startToggle(); $("#osearch").innerHTML = si("search"); $("#osearch").onclick = () => { closeFlys(); openSpot(); };
}

/* ---- menus ---- */
let menuEls = [], menuFrom = null;
const closeMenus = (from = 0) => { menuEls.splice(from).forEach(e => e.remove()); if (!from) document.querySelectorAll("#menubar .open").forEach(b => b.classList.remove("open")); };
/* items: [label, action, {ico, key, dis, chk, red, sub:[...]}], 0 for a line, or a plain string for a note */
function ctxMenu(x, y, items, level = 0) {
  closeMenus(level); if (!level) menuFrom = document.activeElement; items = items.filter((m, i, a) => m !== 0 || i && a[i - 1] !== 0 && i < a.length - 1);
  const m = document.createElement("div"); m.className = "cmn"; m.setAttribute("role", "menu"); const has = items.some(i => i[2] && (i[2].ico || i[2].chk !== undefined));
  m.innerHTML = items.map((it, i) => { if (!it) return "<hr>"; if (typeof it === "string") return `<div class="dead">${esc(it)}</div>`; const [t, , o = {}] = it; return `<button role="menuitem" data-n="${i}"${o.dis ? " disabled" : ""}${o.red ? ' class="red"' : ""}>${has ? `<span class="ci">${o.chk ? si("check") : o.ico ? si(o.ico) : ""}</span>` : ""}<span class="cl0">${esc(t)}</span>${o.key ? `<kbd>${esc(o.key)}</kbd>` : o.sub ? si("right") : ""}</button>`; }).join("");
  document.body.append(m); menuEls.push(m); const r = m.getBoundingClientRect(), p = level && menuEls[level - 1].getBoundingClientRect();
  m.style.left = Math.max(6, x + r.width > innerWidth - 6 ? level ? p.left - r.width + 4 : innerWidth - r.width - 6 : x) + "px"; m.style.top = Math.max(6, y + r.height > innerHeight - 6 ? level ? innerHeight - r.height - 6 : Math.max(6, y - r.height > 0 && y > innerHeight / 2 ? y - r.height : innerHeight - r.height - 6) : y) + "px";
  const sub = b => { const it = items[b.dataset.n], q = b.getBoundingClientRect(); m.querySelectorAll(".open").forEach(o => o.classList.remove("open")); if (it[2] && it[2].sub) { b.classList.add("open"); ctxMenu(q.right - 3, q.top - 5, it[2].sub, level + 1); } else closeMenus(level + 1); };
  m.onpointerover = e => { const b = e.target.closest("button"); if (b && !b.disabled && !b.classList.contains("open") && e.pointerType === "mouse") sub(b); };
  m.onclick = e => { const b = e.target.closest("button"); if (!b) return; const it = items[b.dataset.n]; if (it[2] && it[2].sub) return sub(b); closeMenus(); it[1](); };
  m.onkeydown = e => { const bs = [...m.querySelectorAll("button:not(:disabled)")], i = bs.indexOf(document.activeElement); if (e.key === "ArrowDown") bs[(i + 1) % bs.length].focus(); else if (e.key === "ArrowUp") bs[(i - 1 + bs.length) % bs.length].focus(); else if (e.key === "ArrowRight" && i >= 0) { sub(bs[i]); menuEls[level + 1]?.querySelector("button")?.focus(); } else if (e.key === "ArrowLeft" && level) { closeMenus(level); menuEls[level - 1].querySelector(".open")?.focus(); } else if (e.key === "Escape") { closeMenus(); menuFrom?.focus?.(); } else return; e.preventDefault(); e.stopPropagation(); };
  if (!level) m.querySelector("button:not(:disabled)")?.focus({ preventScroll: true });
  return m;
}
addEventListener("pointerdown", e => { const t = e.target; if (!t.closest) return; if (!t.closest(".cmn,#menubar [data-m]")) closeMenus(); if (!t.closest(".fly,#start,#sbtn,#tray,.cmn,.sysd,#toasts")) closeFlys(); if (!t.closest("#snaps")) $("#snaps")?.remove(); }, true);
/* text fields get a real cut/copy/paste menu that matches the theme */
document.addEventListener("contextmenu", e => {
  const t = e.target.closest?.("input,textarea"); if (!t || /checkbox|radio|range|color|file/.test(t.type)) return; e.preventDefault(); const a = t.selectionStart, b = t.selectionEnd, sel = a !== b && a !== null, pw = t.type === "password";
  const put = x => { t.focus(); t.setRangeText(x, a ?? t.value.length, b ?? t.value.length, "end"); t.dispatchEvent(new Event("input", { bubbles: true })); };
  ctxMenu(e.clientX, e.clientY, [["Cut", () => navigator.clipboard.writeText(t.value.slice(a, b)).then(() => put("")).catch(() => {}), { ico: "cut", key: "Ctrl+X", dis: !sel || pw || t.readOnly }], ["Copy", () => navigator.clipboard.writeText(t.value.slice(a, b)).catch(() => {}), { ico: "copy", key: "Ctrl+C", dis: !sel || pw }], ["Paste", () => navigator.clipboard.readText().then(put).catch(() => notify("Paste with Ctrl+V", "The browser didn't let RatOS read the clipboard.", { ico: "s-paste" })), { ico: "paste", key: "Ctrl+V", dis: t.readOnly }], 0, ["Select all", () => { t.focus(); t.select(); }, { key: "Ctrl+A" }]]);
});

/* ---- system dialogs ---- */
function sysDlg({ title, text = "", ok = "OK", cancel = "Cancel", value, danger, ico: ic = "s-info" }) {
  return new Promise(done => {
    const from = document.activeElement, d = osEl(`<div class="sysd"><form role="alertdialog" aria-label="${esc(title)}"><div class="bd0">${ico(ic)}<div><h3>${esc(title)}</h3><p>${esc(text)}</p>${value !== undefined ? `<input value="${esc(value)}" maxlength="200" autocomplete="off">` : ""}</div></div><footer>${cancel ? `<button type="button" class="no">${esc(cancel)}</button>` : ""}<button class="${danger ? "danger" : "go"}">${esc(ok)}</button></footer></form></div>`);
    const i = d.querySelector("input"), end = v => { d.remove(); from?.focus?.({ preventScroll: true }); done(v); };
    d.querySelector("form").onsubmit = e => { e.preventDefault(); end(i ? i.value : true); }; const no = d.querySelector(".no"); if (no) no.onclick = () => end(i ? null : false);
    d.onkeydown = e => { e.stopPropagation(); if (e.key === "Escape") end(i ? null : false); if (e.key === "Tab") { const f = [...d.querySelectorAll("input,button")], k = f.indexOf(document.activeElement); e.preventDefault(); f[(k + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus(); } };
    document.body.append(d); if (i) { i.focus(); const n = i.value.lastIndexOf("."); i.setSelectionRange(0, n > 0 ? n : i.value.length); } else d.querySelector(danger && no ? ".no" : ".go,.danger").focus();
  });
}
const osAlert = (title, text) => sysDlg({ title, text, cancel: "" }), osConfirm = (title, text, ok, danger) => sysDlg({ title, text, ok, danger, ico: danger ? "s-bin" : "s-info" }), osPrompt = (title, value = "", text, ok) => sysDlg({ title, text, value, ok, ico: "s-edit" });

/* ---- notifications ---- */
let NOTES = LS.get("notifs", []); const noteAct = {};
/* o: {ico, id (replaces an older one with the same id), act: function, actName, quiet} */
function notify(title, body = "", o = {}) {
  const n = { k: o.id || Date.now().toString(36) + Math.random().toString(36).slice(2, 6), t: String(title).slice(0, 120), b: String(body || "").slice(0, 400), i: o.ico || "s-info", at: Date.now() }; if (o.act) noteAct[n.k] = [o.act, o.actName];
  NOTES = [n, ...NOTES.filter(x => x.k !== n.k)].slice(0, 40); try { localStorage.setItem("notifs", JSON.stringify(NOTES)); } catch (_) {}
  notify.new = (notify.new || 0) + 1; badge(); if ($("#flyn")) return noteDraw(); if (OS.dnd || o.quiet) return;
  const box = $("#toasts"); if (!box) return; box.querySelector(`[data-k="${CSS.escape(n.k)}"]`)?.remove(); while (box.children.length > 3) box.firstChild.remove();
  const e = osEl(noteHtml(n, true)); box.append(e); const bye = () => { e.classList.add("bye"); setTimeout(() => e.remove(), 200); }; let t = setTimeout(bye, 5000); e.onpointerenter = () => clearTimeout(t); e.onpointerleave = () => t = setTimeout(bye, 2500); e.onclick = x => { if (!x.target.closest(".nx")) noteRun(n.k); bye(); };
}
const noteHtml = (n, toast) => `<div class="nt1${noteAct[n.k] ? " act" : ""}" data-k="${esc(n.k)}" role="${toast ? "status" : "listitem"}">${ico(n.i)}<div><b>${esc(n.t)}</b>${n.b ? `<p>${esc(n.b)}</p>` : ""}${noteAct[n.k] && noteAct[n.k][1] ? `<button class="na">${esc(noteAct[n.k][1])}</button>` : ""}${toast ? "" : `<small>${esc(new Date(n.at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }))}</small>`}</div><button class="nx" aria-label="Dismiss">${si("close")}</button></div>`;
const noteRun = k => { const a = noteAct[k]; if (a) { delete noteAct[k]; a[0](); } };
const badge = () => { const b = $("#tbadge"); if (!b) return; b.hidden = !notify.new; b.textContent = Math.min(99, notify.new || 0); const s = $('#tray [data-t="bell"]'); s.querySelector(".ico").outerHTML = si(OS.dnd ? "belloff" : "bell"); };
const bgToast = n => notify("Background: " + n, "", { id: "bg", ico: "bgs" });

/* ---- flyouts ---- */
const closeFlys = keep => { document.querySelectorAll(".fly").forEach(e => { if (e.id !== keep) e.remove(); }); if (keep !== "start") $("#start").hidden = true; document.querySelectorAll("#tray .open").forEach(b => b.classList.remove("open")); };
function fly(id, btn, html) { const was = $("#" + id); closeFlys(); closeMenus(); if (was) return null; const e = osEl(`<div class="fly" id="${id}">${html}</div>`); document.body.append(e); btn.classList.add("open"); return e; }
let calM = 0;
function noteDraw() {
  const e = $("#flyn"); if (!e) return; notify.new = 0; badge(); const now = new Date(), m = new Date(now.getFullYear(), now.getMonth() + calM, 1), s = new Date(m); s.setDate(1 - m.getDay()); let g = "";
  for (let i = 0; i < 42; i++) { const d = new Date(s); d.setDate(s.getDate() + i); g += `<span class="${d.getMonth() !== m.getMonth() ? "off" : ""}${d.toDateString() === now.toDateString() ? " now" : ""}" data-n="d" data-day="${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}">${d.getDate()}</span>`; }
  e.innerHTML = `<div class="nch">Notifications<button data-n="dnd" title="Do not disturb">${OS.dnd ? "Turn sound and pop-ups on" : "Do not disturb"}</button><button data-n="clr"${NOTES.length ? "" : " disabled"}>Clear all</button></div><div class="ncl" role="list">${NOTES.map(n => noteHtml(n)).join("") || "<p>No new notifications</p>"}</div><div class="cal"><header><span>${m.toLocaleDateString([], { month: "long", year: "numeric" })}</span><button data-n="-" aria-label="Previous month">${si("up")}</button><button data-n="+" aria-label="Next month">${si("down")}</button></header><div class="calg">${["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map(d => `<i>${d}</i>`).join("")}${g}</div></div>`;
  e.querySelector('[data-n="dnd"]').textContent = OS.dnd ? "Allow pop-ups" : "Do not disturb";
  e.onclick = x => { const b = x.target.closest("[data-n]"), k = x.target.closest(".nt1")?.dataset.k; if (b && b.dataset.day) { closeFlys(); const k = b.dataset.day; return withApp("cal", () => openCal(k)); } if (b) { const a = b.dataset.n; if (a === "dnd") { OS.dnd = !OS.dnd; osSave(); } else if (a === "clr") NOTES = []; else calM += a === "+" ? 1 : -1; } else if (k) { if (!x.target.closest(".nx")) { if (!noteAct[k]) return; noteRun(k); closeFlys(); } NOTES = NOTES.filter(n => n.k !== k); } else return; LS.set("notifs", NOTES); noteDraw(); };
}
const openNotes0 = () => { calM = 0; if (fly("flyn", $("#tclock"), "")) noteDraw(); };

/* ---- alarms, timers and event reminders: checked here every second, so they ring while the Clock and Calendar windows are closed ---- */
const ALARMS = LS.get("alarms", []), EVENTS = LS.get("events", []); let TIMER = LS.get("timer", null), ringAt = Date.now(), ringN = 0;
const eventsOn = k => { const d = new Date(k + "T12:00"); return EVENTS.filter(v => { if (v.d === k) return true; if (!v.rep || k < v.d) return false; const o = new Date(v.d + "T12:00"); return v.rep === "w" ? o.getDay() === d.getDay() : o.getDate() === d.getDate() && (v.rep === "m" || o.getMonth() === d.getMonth()); }).sort((a, b) => (a.t || "").localeCompare(b.t || "")); };
function ringTick(now = Date.now()) {
  const from = Math.max(ringAt, now - 6e5); ringAt = now; const due = (h, m) => { const d = new Date(now); d.setHours(h, m, 0, 0); return d > from && d <= now; };
  const has = INST.has("clock"); // no app, no ringing
  if (has && TIMER && TIMER.end && now >= TIMER.end) { TIMER = null; LS.set("timer", null); ringUp("Time's up", "Your timer is done."); }
  if (has) for (const a of ALARMS) if (a.on && due(a.h, a.m) && (!a.days.length || a.days.includes(new Date(now).getDay()))) { if (!a.days.length) { a.on = false; LS.set("alarms", ALARMS); if (wins.clock) wins.clock.go(); } ringUp(a.label || "Alarm", new Date(now).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", hour12: !OS.h24 }), true); }
  if (EVENTS.length && INST.has("cal")) { const d = new Date(now), k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; for (const v of eventsOn(k)) if (v.t && due(...v.t.split(":").map(Number))) { notify(v.x, "Happening now.", { ico: "cal", id: "ev" + v.id, act: () => openCal(k) }); chime(1); } }
}
let ringAc = null; function chime(times) { const v = volNow(); if (!v) return () => {}; try { ringAc = ringAc || new AudioContext(); if (ringAc.state === "suspended") ringAc.resume(); const g = ringAc.createGain(); g.gain.value = v; g.connect(ringAc.destination); let t = ringAc.currentTime + .05; for (let i = 0; i < times; i++, t += 1.1) for (const [f, s] of [[880, 0], [1109, .16], [1319, .32]]) { const o = ringAc.createOscillator(), e = ringAc.createGain(); o.type = "triangle"; o.frequency.value = f; e.gain.setValueAtTime(0, t + s); e.gain.linearRampToValueAtTime(.22, t + s + .015); e.gain.exponentialRampToValueAtTime(.0005, t + s + .5); o.connect(e).connect(g); o.start(t + s); o.stop(t + s + .52); } return () => g.disconnect(); } catch (_) { return () => {}; } }
async function ringUp(title, text, snooze) { ringN++; const off = chime(40); notify(title, text, { ico: "clock", id: "ring", quiet: true }); const ok = await sysDlg({ title, text, ok: "Stop", cancel: snooze ? "Snooze 5 min" : "", ico: "clock" }); off(); if (snooze && !ok) setTimeout(() => ringUp(title, text, true), 3e5); }
setInterval(() => ringTick(), 1000);

/* ---- app switcher: hold Ctrl and tap the key left of 1 ---- */
let swL = null, swI = 0;
function switchApp(back) { if (!swL) { swL = Object.keys(wins).sort((a, b) => wins[b].el.style.zIndex - wins[a].el.style.zIndex); if (!swL.length) { swL = null; return; } swI = 0; document.body.append(osEl('<div id="swapp" role="listbox" aria-label="Open apps"></div>')); } swI = (swI + (back ? -1 : 1) + swL.length) % swL.length; $("#swapp").innerHTML = swL.map((id, i) => `<div role="option" aria-selected="${i === swI}" class="${i === swI ? "on" : ""}">${ico(icoOf(id))}<span>${esc(appName(id))}</span></div>`).join(""); }
function switchEnd(go) { if (!swL) return; const id = swL[swI]; swL = null; $("#swapp")?.remove(); if (go && wins[id]) showWin(id); }
addEventListener("keyup", e => { if (e.key === "Control") switchEnd(true); }); addEventListener("blur", () => switchEnd(false));

/* apps from the App Store that menus, keys and the calendar also open: offer to install them when they aren't there */
async function withApp(id, go) { if (!INST.has(id)) { const o = OPT.find(x => x.id === id); if (!await osConfirm(`Get ${o.name}?`, `${o.name} isn't installed. It's free in the App Store.`, "Install")) return; installApp(id); renderStoreSoon(); } go(); }

/* sound: one volume for RatOS, multiplied into every player it can reach */
const volNow = () => OS.mute ? 0 : OS.vol / 100, volWins = new Set();
function volHook(w) {
  try {
    if (!w || w.__vol) return; panicHook(w); const P = w.HTMLMediaElement.prototype, v = Object.getOwnPropertyDescriptor(P, "volume"), play = P.play, all = new Set(); w.__vol = true;
    const set = m => v.set.call(m, (m.__v ?? 1) * volNow());
    Object.defineProperty(P, "volume", { configurable: true, get() { return this.__v ?? v.get.call(this); }, set(x) { v.set.call(this, x); this.__v = +x; set(this); } });
    P.play = function () { all.add(new w.WeakRef(this)); set(this); return play.apply(this, arguments); };
    w.document.addEventListener("play", e => { all.add(new w.WeakRef(e.target)); set(e.target); }, true); w.document.querySelectorAll("video,audio").forEach(m => { all.add(new w.WeakRef(m)); set(m); });
    volWins.add({ w, go: () => all.forEach(r => { const m = r.deref(); m ? set(m) : all.delete(r); }) }); w.document.addEventListener("load", e => frameVol(e.target), true); w.document.querySelectorAll("iframe").forEach(frameVol);
  } catch (_) {} // a page RatOS isn't allowed to look into keeps its own volume
}
function frameVol(f) { if (!f || f.tagName !== "IFRAME") return; if (/^https:\/\/www\.youtube(-nocookie)?\.com\/embed\//.test(f.src)) return ytVol(f), void setTimeout(() => ytVol(f), 1500); try { if (f.contentDocument) volHook(f.contentWindow); } catch (_) {} }
const ytVol = f => { try { const t = new URL(f.src).origin, c = (func, args) => f.contentWindow.postMessage(JSON.stringify({ event: "command", func, args }), t); const own = f.__own ?? 1; /* RatMusic has its own slider too */ if (OS.vol < 100 || own < 1 || f.__q) { f.__q = 1; c("setVolume", [Math.round(OS.vol * own)]); } if (OS.mute) { f.__m = 1; c("mute", []); } else if (f.__m) { f.__m = 0; c("unMute", []); } } catch (_) {} };
function applyVol() { const each = d => d.querySelectorAll("iframe").forEach(f => { if (/youtube/.test(f.src)) ytVol(f); else try { if (f.contentDocument) each(f.contentDocument); } catch (_) {} }); volWins.forEach(x => { try { if (x.w.closed || !x.w.document) return volWins.delete(x); x.go(); } catch (_) { volWins.delete(x); } }); each(document); $('#tray [data-t="quick"] [data-ico^="s-vol"],#tray [data-t="quick"] [data-ico="s-mute"]')?.replaceWith(osEl(si(volNow() ? "vol" : "mute"))); }

/* network, battery, clock */
let netMs = null, batt = null;
async function netCheck() { const t = performance.now(); try { const r = await fetch("/healthz", { cache: "no-store" }); netMs = r.ok ? Math.round(performance.now() - t) : null; } catch (_) { netMs = null; } netDraw(); }
const netText = () => !navigator.onLine ? "Offline" : netMs === null ? "Can't reach RatOS" : `Connected, ${netMs} ms`;
const netDraw = () => { const on = navigator.onLine && netMs !== null, t = $('#tray [data-t="quick"]'); t.querySelector('[data-ico^="s-wifi"]').replaceWith(osEl(si(on ? "wifi" : "wifix"))); t.title = `${netText()}\nVolume ${OS.mute ? "muted" : OS.vol + "%"}${batt ? `\nBattery ${Math.round(batt.level * 100)}%${batt.charging ? ", charging" : ""}` : ""}`; const q = $("#qnet"); if (q) q.textContent = netText(); };
addEventListener("offline", () => { netMs = null; netDraw(); notify("You're offline", "Files, Notes and other apps in this browser still work.", { id: "net", ico: "s-wifix" }); });
addEventListener("online", async () => { await netCheck(); if (netMs !== null) notify("You're back online", "", { id: "net", ico: "s-wifi" }); });
const clockTick = () => {
  const d = new Date(), o = { hour: "numeric", minute: "2-digit", hour12: !OS.h24 }, T = d.toLocaleTimeString([], o), put = (s, v) => { const e = $(s); if (e && e.textContent !== v) e.textContent = v; };
  put("#lt", T.replace(/\s?[AP]M$/i, "")); put("#ld", d.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" })); put("#wclock", OS.sec ? d.toLocaleTimeString([], { ...o, second: "2-digit" }) : T); put("#wdate", OS.theme === "win11" ? d.toLocaleDateString([], { month: "numeric", day: "numeric", year: "numeric" }) : d.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" }));
};
const clockLoop = () => { clockTick(); setTimeout(clockLoop, OS.sec ? 1000 - Date.now() % 1000 : Math.min(15e3, 60000 - Date.now() % 60000 + 30)); };

function quickDraw() {
  const e = $("#flyq"); if (!e) return; const L = lookNow(), tile = (k, on, i, t) => `<div class="qkt"><button data-q="${k}" class="${on ? "on" : ""}" aria-pressed="${!!on}" aria-label="${plain(t) || "Network"}">${si(i)}</button>${t}</div>`;
  e.innerHTML = `<div class="qkg">${tile("net", navigator.onLine && netMs !== null, navigator.onLine && netMs !== null ? "wifi" : "wifix", '<span id="qnet"></span>')}${tile("dark", L.mode === "dark", "moon", "Dark mode")}${tile("dnd", OS.dnd, "belloff", "Do not disturb")}${tile("warm", OS.warm > 0, "night", "Night light")}${tile("full", !!document.fullscreenElement, "full", "Full screen")}${tile("theme", false, "palette", THEMES[OS.theme] + " theme")}</div>
  <div class="qksl"><button data-q="mute" aria-label="Mute">${si(volNow() ? "vol" : "mute")}</button><input type="range" min="0" max="100" value="${OS.mute ? 0 : OS.vol}" data-r="vol" aria-label="Volume"><output>${OS.mute ? 0 : OS.vol}</output></div><div class="qksl"><button data-q="bri" aria-label="Full brightness">${si("sun")}</button><input type="range" min="20" max="100" value="${OS.bright}" data-r="bright" aria-label="Brightness"><output>${OS.bright}</output></div>
  <div class="qkf">${batt ? si("batt") + `<span>${Math.round(batt.level * 100)}%${batt.charging ? ", charging" : ""}</span>` : "<span>Volume covers RatOS, music and most OPSEC pages. Games keep their own.</span>"}<button data-q="set" title="All settings" aria-label="All settings">${si("gear")}</button></div>`; netDraw();
  e.oninput = x => { const r = x.target.dataset.r; if (!r) return; OS[r] = +x.target.value; x.target.nextElementSibling.value = OS[r]; if (r === "vol") { OS.mute = false; applyVol(); } else applyScreen(); clearTimeout(quickDraw.t); quickDraw.t = setTimeout(osSave, 300); };
  e.onclick = x => { const b = x.target.closest("[data-q]"); if (!b) return; const q = b.dataset.q; if (q === "set") { closeFlys(); return openSettings(); } if (q === "net") return void netCheck().then(quickDraw); if (q === "dark") setMode(L.mode === "dark" ? "light" : "dark"); if (q === "dnd") { OS.dnd = !OS.dnd; badge(); } if (q === "warm") { OS.warm = OS.warm ? 0 : 55; applyScreen(); } if (q === "mute") { OS.mute = !OS.mute; applyVol(); } if (q === "bri") { OS.bright = 100; applyScreen(); }
    if (q === "full") { const p = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); return void p.then(quickDraw, () => notify("Full screen isn't available", "This browser didn't allow it.", { ico: "s-full" })); } if (q === "theme") { const r = b.getBoundingClientRect(); return ctxMenu(r.left, r.bottom + 4, Object.keys(TH).map(k => [THEMES[k], () => { applyDesktopTheme(k); quickDraw(); }, { chk: k === OS.theme }])); } osSave(); quickDraw(); };
}
function trayInit() {
  $("#tray").innerHTML = `<button data-t="quick" aria-label="Quick settings">${si("wifix")}${si("vol")}</button><button data-t="bell" aria-label="Notifications" title="Notifications">${si("bell")}<span id="tbadge" hidden></span></button><button id="tclock" data-t="clock" aria-label="Clock and calendar"><span id="wclock"></span><span id="wdate"></span></button><button id="deskpeek" title="Show desktop" aria-label="Show desktop"></button>`;
  $("#tray").onclick = e => { const b = e.target.closest("button"); if (!b) return; if (b.id === "deskpeek") return showDesk(); if (b.dataset.t === "quick") { if (fly("flyq", b, "")) { quickDraw(); netCheck(); } } else openNotes0(); };
  if (navigator.getBattery) navigator.getBattery().then(b => { batt = b; const up = () => { document.documentElement.style.setProperty("--batt", b.level); const q = $('#tray [data-t="quick"]'); if (!q.querySelector('[data-ico="s-batt"]')) q.append(osEl(si("batt"))); netDraw(); }; if (b.level === 1 && b.charging && b.chargingTime === 0) return void (batt = null); up(); b.onlevelchange = b.onchargingchange = up; }).catch(() => {});
}

/* ---- Start ---- */
let stView = "home", stSel = 0, stHits = [];
const powerItems = () => [["Lock", lockNow, { ico: "lock", key: "Ctrl+Alt+L" }], ...(ME ? [["Sign out", signOut, { ico: "out" }]] : []), ["Restart", () => location.reload(), { ico: "restart" }]];
async function signOut() { await prefPush(); AUTH.tok = ""; setMe(null); closeW("acct"); lockNow(); }
function startToggle(on = $("#start").hidden) { closeMenus(); if (!on) return void ($("#start").hidden = true); closeFlys("start"); stView = "home"; $("#sq").value = ""; $("#start").hidden = false; startDraw(); $("#sq").focus(); }
const stTile = a => `<button data-i="${esc(a[0])}">${ico(icoOf(a[0]))}<span>${esc(deskName(a[0]))}</span></button>`, stRow = (i, x) => `<button class="strow${i === stSel ? " on" : ""}" data-h="${i}">${ico(x.ico)}<span><b>${esc(x.name)}</b>${x.sub ? `<small>${esc(x.sub)}</small>` : ""}</span></button>`;
function startDraw() {
  if ($("#start").hidden) return; const q = $("#sq").value.trim(), b = $("#stbd");
  if (q) { stHits = osFind(q); stSel = Math.min(stSel, stHits.length - 1); b.innerHTML = `<div class="sthd">Best matches</div>` + stHits.map((x, i) => stRow(i, x)).join(""); return; }
  const by = (a, c) => deskName(a[0]).localeCompare(deskName(c[0]));
  if (stView === "all") { let l = ""; b.innerHTML = `<div class="sthd">All apps<button data-v="home">Back</button></div>` + [...APPS].sort(by).map(a => { const n = deskName(a[0]), k = /[a-z]/i.test(n[0]) ? n[0].toUpperCase() : "#", hd = k !== l ? `<div class="stlt">${esc(l = k)}</div>` : ""; return hd + `<button class="strow" data-i="${esc(a[0])}">${ico(icoOf(a[0]))}<span><b>${esc(n)}</b></span></button>`; }).join(""); return; }
  const rec = RECENT.filter(appOf).slice(0, 4).map(id => ({ i: id, ico: icoOf(id), name: deskName(id), sub: wins[id] ? "Open now" : "Opened recently" })), fl = FS.recent(6 - Math.min(4, rec.length)).map(f => ({ f: f.id, ico: FS.ico(f), name: f.name, sub: FS.where(f) }));
  b.innerHTML = `<div class="sthd">Pinned<button data-v="all">All apps</button></div><div class="stpn">${SPINS.map(appOf).filter(Boolean).map(stTile).join("") || "Right-click an app under All apps to pin it."}</div>${rec.length + fl.length ? `<div class="sthd">Recent</div><div class="strc">${[...rec, ...fl].map(x => `<button class="strow" ${x.i ? `data-i="${esc(x.i)}"` : `data-f="${esc(x.f)}"`}>${ico(x.ico)}<span><b>${esc(x.name)}</b><small>${esc(x.sub)}</small></span></button>`).join("")}</div>` : ""}`;
}
/* everything search can find: apps, settings pages, files, then the web */
const SETPAGES = [["system", "Display and sound", "brightness night light volume clock"], ["personal", "Personalization", "theme wallpaper accent colour color dark light mode background windows ratos"], ["taskbar", "Desktop and taskbar", "icons pins start dock double click hide full screen fullscreen"], ["browser", "Browser themes", "chrome firefox opera gx zen opsec tabs"], ["apps", "Apps", "install uninstall remove"], ["account", "Profile and account", "sign out password user picture name status avatar photo"], ["notifs", "Notifications", "do not disturb"], ["speed", "Performance", "animation effects frame rate cache santa sleigh"], ["storage", "Storage", "files space clear"], ["privacy", "Panic and tab cloak", "panic button key hide escape exit link tab cloak cloaker disguise title icon about:blank blank"], ["about", "About RatOS", "version shortcuts keyboard help"]];
function osFind(q) {
  const l = q.toLowerCase(), score = n => { n = n.toLowerCase(); return n === l ? 4 : n.startsWith(l) ? 3 : n.split(/[\s._-]+/).some(w => w.startsWith(l)) ? 2 : n.includes(l) ? 1 : 0; }, best = (a, n) => a.filter(x => x.s).sort((x, y) => y.s - x.s).slice(0, n);
  return [...best(APPS.map(a => ({ s: Math.max(score(a[2]), score(deskName(a[0]))), ico: icoOf(a[0]), id: a[0], name: deskName(a[0]), sub: "App", run: () => runApp(a[0]) })), 7), ...best(SETPAGES.map(([k, n, w]) => ({ s: Math.max(score(n), Math.min(2, score(w))), ico: "settings", name: n, sub: "Settings", run: () => openSettings(k) })), 3), ...best(FS.all().map(f => ({ s: score(f.name), ico: FS.ico(f), name: f.name, sub: FS.where(f), run: () => openFile(f.id) })), 6), { ico: "web", name: `Search the web for "${q}"`, sub: "OPSEC", run: () => openOpsec(q) }];
}
const appMenu = (id, from) => {
  const a = appOf(id), u = UAPPS.find(x => x.id === id), o = OPT.find(x => x.id === id); if (!a) return [];
  return [["Open", () => { closeFlys(); runApp(id); }, { ico: "open" }], 0, from === "start" ? [SPINS.includes(id) ? "Unpin from Start" : "Pin to Start", () => toggleSpin(id), { ico: SPINS.includes(id) ? "unpin" : "pin" }] : 0, [isPin(id) ? "Unpin from taskbar" : "Pin to taskbar", () => togglePin(id), { ico: isPin(id) ? "unpin" : "pin" }], ...(from === "desk" ? [["Rename", () => icRename(id), { ico: "edit", key: "F2" }], ["Remove shortcut", () => icHide(id), { ico: "close", key: "Del" }]] : [[HIDE.has(id) ? "Add to desktop" : "Remove from desktop", () => icHide(id, !HIDE.has(id)), { ico: "desk" }]]), ...(from !== "start" ? [[SPINS.includes(id) ? "Unpin from Start" : "Pin to Start", () => toggleSpin(id), { ico: "grid" }]] : []), 0, ...(u ? [["Edit app", () => openStore("create", u), { ico: "gear" }], ["Delete app", () => askDeleteApp(u), { ico: "bin", red: 1 }]] : o ? [["Uninstall", () => removeApp(id), { ico: "bin", red: 1 }]] : [])];
};
const askDeleteApp = async u => { if (await osConfirm(`Delete "${u.name}"?`, "The app is removed from this browser. This can't be undone.", "Delete", true)) deleteUserApp(u.id); };
function startInit() {
  const s = $("#start"); s.innerHTML = `<label class="stsr">${si("search")}<input id="sq" placeholder="Search apps, settings, files and the web" aria-label="Search" autocomplete="off" spellcheck="false"></label><div class="stbd" id="stbd"></div><div class="stft"><button id="stu"><span class="lav sm">R</span><b>Rat</b></button><button id="stp" title="Power" aria-label="Power">${si("power")}</button></div>`;
  $("#sq").oninput = () => { stSel = 0; startDraw(); }; $("#sq").onkeydown = e => { if (!$("#sq").value.trim()) return; if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); stSel = Math.max(0, Math.min(stHits.length - 1, stSel + (e.key === "ArrowDown" ? 1 : -1))); startDraw(); s.querySelector(".strow.on")?.scrollIntoView({ block: "nearest" }); } if (e.key === "Enter" && stHits[stSel]) { startToggle(false); stHits[stSel].run(); } };
  s.addEventListener("click", e => { const b = e.target.closest("[data-i],[data-f],[data-h],[data-v]"); if (!b) return; const d = b.dataset; if (d.v) { stView = d.v; startDraw(); $("#stbd").scrollTop = 0; return; } startToggle(false); if (d.i) wins[d.i] ? showWin(d.i) : runApp(d.i); else if (d.f) openFile(d.f); else stHits[d.h].run(); });
  s.addEventListener("contextmenu", e => { const b = e.target.closest("[data-i]"), h = e.target.closest("[data-h]"), id = b ? b.dataset.i : h && stHits[h.dataset.h].id; if (id) { e.preventDefault(); ctxMenu(e.clientX, e.clientY, appMenu(id, "start")); } });
  const up = (b, items) => { const r = b.getBoundingClientRect(); ctxMenu(r.left, r.top - 6 - items.length * 33, items); };
  $("#stu").onclick = e => up(e.currentTarget, [["Edit my profile", () => { closeFlys(); openSettings("account"); }, { ico: "edit" }], ["Account", () => { closeFlys(); openAccount(); }, { ico: "user" }], ["Settings", () => { closeFlys(); openSettings(); }, { ico: "gear" }], ["Lock", () => { closeFlys(); lockNow(); }, { ico: "lock" }], ...(ME ? [["Sign out", () => { closeFlys(); signOut(); }, { ico: "out" }]] : [])]);
  $("#stp").onclick = e => up(e.currentTarget, powerItems());
}

/* ---- search box in the middle of the screen (Ctrl+Space) ---- */
let spl = [], spN = 0;
function spR() { const q = $("#spi").value.trim(); spl = q ? osFind(q) : RECENT.filter(appOf).slice(0, 6).map(id => ({ ico: icoOf(id), name: deskName(id), sub: "Opened recently", run: () => runApp(id) })); spN = Math.min(spN, Math.max(0, spl.length - 1)); $("#spr").innerHTML = spl.map((x, i) => stRow(i, x).replace("strow on", "strow").replace('class="strow"', `class="strow${i === spN ? " on" : ""}"`)).join(""); $("#spr .on")?.scrollIntoView({ block: "nearest" }); }
function openSpot() { closeMenus(); $("#spot").hidden = false; $("#spi").value = ""; spN = 0; spR(); $("#spi").focus(); }
const runSp = i => { const x = spl[i]; $("#spot").hidden = true; if (x) x.run(); };
function spotInit() {
  $("#spi").oninput = () => { spN = 0; spR(); }; $("#spr").onclick = e => { const d = e.target.closest("[data-h]"); if (d) runSp(+d.dataset.h); }; $("#spot").onclick = e => { if (e.target.id === "spot") $("#spot").hidden = true; };
  $("#spi").onkeydown = e => { if (e.key === "ArrowDown" || e.key === "ArrowUp") { spN = Math.max(0, Math.min(spl.length - 1, spN + (e.key === "ArrowDown" ? 1 : -1))); spR(); e.preventDefault(); } if (e.key === "Enter") runSp(spN); };
}

/* ---- menu bar (themes with one) ---- */
const MENU = {
  rat: () => [["About RatOS", () => openSettings("about"), { ico: "info" }], ["Settings", () => openSettings(), { ico: "gear" }], ["App Store", () => openStore("discover"), { ico: "grid" }], 0, ...powerItems(), 0, ["Run setup again", () => { LS.set("setupDone", false); location.reload(); }, { ico: "spark" }]],
  File: () => [["New folder on desktop", () => FS.mkdir("desktop").then(f => icRename("f:" + f.id)), { ico: "fold" }], ["Open Files", () => openFiles(), { ico: "doc" }], 0, ["Close window", () => activeId && closeW(activeId), { ico: "close", dis: !activeId }]],
  View: () => [["Maximize or restore", () => activeId && snapWin(activeId, wins[activeId].snap === "max" ? null : "max"), { ico: "max", dis: !activeId }], ["Search", openSpot, { ico: "search", key: "Ctrl+Space" }], ["Next accent color", () => { setAccent((pi + 1) % MINE); }, { ico: "palette" }], 0, ["Backgrounds", () => openBgPicker(), { ico: "image" }], ["Next background", () => setBg(bgi + 1, 1), { ico: "restart" }]],
  Window: () => [["Minimize", () => activeId && minWin(activeId), { ico: "min", dis: !activeId }], ["Full screen", () => activeId && fullScreen(activeId), { ico: "full", dis: !activeId, key: "Ctrl+Alt+F" }], ["Snap left", () => activeId && snapWin(activeId, "l"), { ico: "snapl", dis: !activeId, key: "Ctrl+Alt+←" }], ["Snap right", () => activeId && snapWin(activeId, "r"), { ico: "snapr", dis: !activeId, key: "Ctrl+Alt+→" }], ["Show desktop", showDesk, { ico: "desk", key: "Ctrl+Alt+D" }], 0, ...Object.keys(wins).map(id => [appName(id), () => showWin(id), { chk: id === activeId }]), 0, ["Close all windows", () => Object.keys(wins).forEach(closeW), { ico: "close", dis: !Object.keys(wins).length }]],
  Help: () => [["Keyboard shortcuts", () => openSettings("about"), { ico: "key" }], ["Ask the assistant", () => openQB(), { ico: "spark", key: ";" }]],
};
function menubarInit() {
  const mb = $("#menubar"), open = b => { closeMenus(); closeFlys(); const r = b.getBoundingClientRect(); ctxMenu(r.left, 31, MENU[b.dataset.m]()); b.classList.add("open"); };
  mb.addEventListener("click", e => { const b = e.target.closest("[data-m]"); if (b) b.classList.contains("open") ? closeMenus() : open(b); });
  mb.addEventListener("pointerover", e => { const b = e.target.closest("[data-m]"); if (b && e.pointerType === "mouse" && menuEls.length && !b.classList.contains("open") && mb.querySelector(".open[data-m]")) open(b); });
}

/* ---- keyboard ---- */
addEventListener("keydown", e => {
  if (e.key === "Escape") { closeMenus(); closeFlys(); $("#spot").hidden = true; $("#snaps")?.remove(); return; }
  if (e.ctrlKey && e.code === "Space" && !e.altKey) { e.preventDefault(); $("#spot").hidden ? openSpot() : $("#spot").hidden = true; return; }
  if (e.ctrlKey && e.code === "Backquote" && !e.altKey && $("#lock").style.display === "none") { e.preventDefault(); return switchApp(e.shiftKey); }
  if (!e.ctrlKey || !e.altKey || $("#lock").style.display !== "none") return; const w = wins[activeId], k = { ArrowLeft: "l", ArrowRight: "r", ArrowUp: "max", ArrowDown: "down" }[e.key];
  if (k && w) { e.preventDefault(); k === "down" ? w.snap ? snapWin(activeId, null) : minWin(activeId) : snapWin(activeId, w.snap === k && k === "max" ? null : k); } else if (e.code === "KeyD") { e.preventDefault(); showDesk(); } else if (e.code === "KeyF" && w) { e.preventDefault(); fullScreen(activeId); } else if (e.code === "KeyP") { e.preventDefault(); withApp("snip", openSnip); } else if (e.code === "KeyT") { e.preventDefault(); openTasks(); } else if (e.code === "KeyL") { e.preventDefault(); lockNow(); } else if (e.code === "KeyS") { e.preventDefault(); startToggle(); } else if (e.code === "KeyW" && w) { e.preventDefault(); closeW(activeId); }
});

/* ---- files: kept in this browser (IndexedDB). Names and folders stay in memory, contents load when opened ---- */
const FS = (() => {
  const ROOT = [["desktop", "Desktop"], ["documents", "Documents"], ["pictures", "Pictures"], ["music", "Music"], ["videos", "Videos"], ["downloads", "Downloads"]], N = new Map(ROOT.map(([id, name]) => [id, { id, name, dir: true, parent: "", root: true, at: 0, size: 0 }]));
  let clip = null; const rq = q => new Promise((ok, no) => { q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
  const db = new Promise((ok, no) => { const q = indexedDB.open("ratosfs", 1); q.onupgradeneeded = () => { for (const s of ["n", "b", "kv"]) q.result.createObjectStore(s); }; q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
  const tx = async (stores, fn) => { const d = await db; return new Promise((ok, no) => { const t = d.transaction(stores, "readwrite"); let r; t.oncomplete = () => ok(r); t.onerror = t.onabort = () => no(t.error || new Error("Storage is full")); r = fn(...stores.map(s => t.objectStore(s))); }); };
  const ready = db.then(async d => { const s = d.transaction("n").objectStore("n"); for (const n of await rq(s.getAll())) N.set(n.id, n); }).catch(e => console.warn("files:", e)).then(() => ping());
  const ping = () => dispatchEvent(new Event("fschange"));
  const kids = p => [...N.values()].filter(n => n.parent === p), under = id => { const o = []; const go = i => kids(i).forEach(k => { o.push(k); if (k.dir) go(k.id); }); go(id); return o; };
  const uniq = (p, name, not) => { const has = new Set(kids(p).filter(k => k.id !== not).map(k => k.name.toLowerCase())); if (!has.has(name.toLowerCase())) return name; const i = name.lastIndexOf("."), a = i > 0 ? name.slice(0, i) : name, b = i > 0 ? name.slice(i) : ""; for (let k = 2; ; k++) if (!has.has(`${a} (${k})${b}`.toLowerCase())) return `${a} (${k})${b}`; };
  const tidyName = s => String(s || "").replace(/[\\/:*?"<>|\x00-\x1f]/g, "").trim().slice(0, 120), nid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7), save = ns => tx(["n"], s => { ns.forEach(n => s.put(n, n.id)); });
  const kind = n => { if (n.dir) return "folder"; const e = (n.name.split(".").pop() || "").toLowerCase(), t = n.type || ""; if (/^(html?|xhtml)$/.test(e)) return "html"; if (t.startsWith("image/") || /^(png|jpe?g|gif|webp|svg|bmp|avif|ico)$/.test(e)) return "image"; if (t.startsWith("audio/") || /^(mp3|wav|ogg|m4a|flac)$/.test(e)) return "audio"; if (t.startsWith("video/") || /^(mp4|webm|mov|mkv)$/.test(e)) return "video"; if (t.startsWith("text/") || /^(txt|md|js|css|json|csv|log|xml|py|ini|ts)$/.test(e)) return "text"; return "file"; };
  const api = {
    ready, ROOT, kind, uniq, tidyName, get: id => N.get(id), kids: p => kids(p).sort((a, b) => !!b.dir - !!a.dir || a.name.localeCompare(b.name, undefined, { numeric: true })), under, ico: n => kind(n),
    inTrash: n => { while (n) { if (n.parent === "trash") return true; n = N.get(n.parent); } return false; },
    all: () => [...N.values()].filter(n => !n.root && !api.inTrash(n)), recent: k => api.all().filter(n => !n.dir).sort((a, b) => (b.used || b.at) - (a.used || a.at)).slice(0, k),
    path: id => { const o = []; let n = N.get(id); while (n) { o.unshift(n); n = N.get(n.parent); } return o; }, where: n => api.path(n.parent).map(x => x.name).join(" › ") || "Recycle Bin",
    async mkdir(p, name = "New folder") { const n = { id: nid(), parent: p, name: uniq(p, tidyName(name) || "New folder"), dir: true, size: 0, at: Date.now() }; await save([n]); N.set(n.id, n); ping(); return n; },
    async write(p, name, blob, id) { const o = id && N.get(id), n = o ? { ...o, size: blob.size, type: blob.type || o.type, at: Date.now() } : { id: nid(), parent: p, name: uniq(p, tidyName(name) || "Untitled"), type: blob.type, size: blob.size, at: Date.now() }; await tx(["n", "b"], (a, b) => { a.put(n, n.id); b.put(blob, n.id); }); N.set(n.id, n); ping(); return n; },
    async read(id) { const d = await db; return rq(d.transaction("b").objectStore("b").get(id)); },
    async touch(id) { const n = N.get(id); if (n) { n.used = Date.now(); await save([n]); } },
    async rename(id, name) { const n = N.get(id), t = tidyName(name); if (!n || n.root || !t || t === n.name) return; n.name = uniq(n.parent, t, id); n.at = Date.now(); await save([n]); ping(); },
    async move(ids, p) { const l = ids.map(i => N.get(i)).filter(n => n && !n.root && n.parent !== p && n.id !== p && !under(n.id).some(k => k.id === p)); for (const n of l) { n.name = uniq(p, n.name, n.id); n.parent = p; delete n.from; } if (l.length) { await save(l); ping(); } return l.length; },
    async copy(ids, p) { for (const id of ids) { const go = async (n, to) => { if (n.dir) { const inside = kids(n.id), d = await api.mkdir(to, n.name); for (const k of inside) await go(k, d.id); } else { const b = await api.read(n.id); if (b) await api.write(to, n.name, b); } }; const n = N.get(id); if (n && p !== id && !under(id).some(k => k.id === p)) await go(n, p); } },
    async trash(ids) { const l = ids.map(i => N.get(i)).filter(n => n && !n.root && !api.inTrash(n)); for (const n of l) { n.from = n.parent; n.parent = "trash"; n.binned = Date.now(); } if (l.length) { await save(l); ping(); } return l.length; },
    async restore(ids) { const l = ids.map(i => N.get(i)).filter(n => n && n.parent === "trash"); for (const n of l) { const to = N.get(n.from) && !api.inTrash(N.get(n.from)) ? n.from : "documents"; n.name = uniq(to, n.name, n.id); n.parent = to; delete n.from; delete n.binned; } if (l.length) { await save(l); ping(); } },
    async purge(ids) { const l = ids.flatMap(i => [N.get(i), ...under(i)]).filter(n => n && !n.root); await tx(["n", "b"], (a, b) => { l.forEach(n => { a.delete(n.id); b.delete(n.id); }); }); l.forEach(n => N.delete(n.id)); ping(); },
    async kv(k, v) { const d = await db; if (v === undefined) return rq(d.transaction("kv").objectStore("kv").get(k)); return tx(["kv"], s => { v === null ? s.delete(k) : s.put(v, k); }); },
    async add(files, p) { let n = 0; for (const f of files) { if (f.size > 500e6) { notify("File is too big", `"${f.name}" is over 500 MB.`, { ico: "s-disk" }); continue; } try { await api.write(p, f.name, f.slice(0, f.size, f.type)); n++; } catch (e) { notify("Couldn't add " + f.name, e.message || "This browser's storage may be full.", { ico: "s-disk" }); break; } } if (n) notify(n === 1 ? "File added" : n + " files added", "Saved in " + (N.get(p) || {}).name + ", in this browser.", { ico: "folder", act: () => openFiles(p) }); return n; },
    async save(id) { const n = N.get(id), b = await api.read(id); if (b) dlBlob(b, n.name); }, clip: v => v === undefined ? clip : (clip = v, ping()),
    async paste(p) { const c = clip; if (!c) return; if (c.cut) { clip = null; if (!await api.move(c.ids, p)) ping(); } else await api.copy(c.ids, p); },
  };
  return api;
})();
const dlBlob = (b, name) => { const a = document.createElement("a"), u = URL.createObjectURL(b); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 2e4); };
const fmtSize = b => b < 1024 ? b + " B" : b < 1048576 ? (b / 1024).toFixed(b < 10240 ? 1 : 0) + " KB" : b < 1073741824 ? (b / 1048576).toFixed(1) + " MB" : (b / 1073741824).toFixed(2) + " GB";
/* pictures are shrunk in a Web Worker, so a huge photo never freezes the desktop */
let picW = null, picN = 0; const picQ = new Map();
function shrinkPic(blob, max, type = "image/webp") {
  if (!picW) { try { picW = new Worker("/shell/worker.js" + (V ? "?v=" + V : "")); picW.onmessage = e => { const q = picQ.get(e.data.n); picQ.delete(e.data.n); q && (e.data.blob ? q[0](e.data.blob) : q[1](new Error(e.data.error))); }; picW.onerror = () => { picQ.forEach(q => q[1](new Error("Picture tool failed"))); picQ.clear(); }; } catch (e) { return Promise.reject(e); } }
  return new Promise((ok, no) => { const n = ++picN; picQ.set(n, [ok, no]); picW.postMessage({ n, blob, max, type }); });
}
/* GIFs and moving WebPs are kept as they are: shrinking would leave only the first frame */
async function movingPic(f) { if (f.type === "image/gif") return true; return f.type === "image/webp" && new TextDecoder("latin1").decode(await f.slice(0, 256).arrayBuffer()).includes("ANIM"); }
async function keepPic(f, max) { if (!await movingPic(f)) return shrinkPic(f, max); if (f.size > 40e6) throw new Error("That GIF is over 40 MB. Try a smaller one."); (await createImageBitmap(f)).close(); return f; }
async function setWallLink(v) {
  try { let u = new URL(/^https?:\/\//i.test(v = v.trim()) ? v : "https://" + v); const g = /(^|\.)giphy\.com$/.test(u.hostname) && /^\/gifs\/(?:.*-)?(\w+)\/?$/.exec(u.pathname); if (g) u = new URL(`https://media.giphy.com/media/${g[1]}/giphy.gif`);
    const r = await fetch(u, { referrerPolicy: "no-referrer", credentials: "omit" }), b = await r.blob(); if (!r.ok || !/^image\//.test(b.type)) throw 0; await setWallFile(b);
  } catch (_) { notify("That link didn't work", "It must lead straight to a GIF or picture, and some sites don't allow it. You can save the GIF to this computer and choose it here.", { ico: "bgs", id: "bg" }); }
}
async function setWallFile(blob) { try { const b = await keepPic(blob, 2560), k = "img:" + Date.now().toString(36), old = lookNow().wall; await FS.kv(k, b); setWall(k); if (old.startsWith("img:") && !Object.values(OS.look).some(l => l.wall === old)) FS.kv(old, null); notify("Wallpaper changed", "This picture stays in this browser.", { ico: "bgs", id: "bg" }); } catch (e) { notify("That picture didn't work", /MB/.test(e.message) ? e.message : "Try a GIF, PNG, JPG or WebP picture.", { ico: "bgs" }); } }

/* ---- desktop shortcuts ---- */
const CW = 92, CH = 100, HIDE = new Set(LS.get("deskhide", [])), NAMES = LS.get("deskname", {}); let icMoved = 0; const SEL = new Set();
const deskName = id => id.startsWith("f:") ? (FS.get(id.slice(2)) || {}).name || "" : NAMES[id] || appName(id);
const deskIds = () => [...APPS.map(a => a[0]).filter(id => !HIDE.has(id)), ...FS.kids("desktop").map(f => "f:" + f.id)];
const icOpen = id => id.startsWith("f:") ? openFile(id.slice(2)) : wins[id] ? showWin(id) : runApp(id);
function icHide(id, on = true) { on ? HIDE.add(id) : HIDE.delete(id); SEL.delete(id); LS.set("deskhide", [...HIDE]); renderIcons(); }
function icDims() { const e = $("#icons"); return { cols: Math.max(1, Math.floor((e.clientWidth - 16) / CW)), rows: Math.max(1, Math.floor((e.clientHeight - 8) / CH)) }; }
let icKey = "";
function renderIcons() {
  const c = FS.clip(), cut = c && c.cut ? c.ids.map(i => "f:" + i) : [], ids = deskIds(), key = ids.map(i => i + deskName(i) + (i.startsWith("f:") ? FS.ico(FS.get(i.slice(2))) : "")).join("|");
  if (key !== icKey) { icKey = key; $("#icons").innerHTML = ids.map(id => `<div class="ic" role="button" data-i="${esc(id)}">${ico(id.startsWith("f:") ? FS.ico(FS.get(id.slice(2))) : icoOf(id))}<span class="nm">${esc(deskName(id))}</span></div>`).join(""); }
  for (const s of [...SEL]) if (!ids.includes(s)) SEL.delete(s); for (const e of $("#icons").children) { e.classList.toggle("sel", SEL.has(e.dataset.i)); e.classList.toggle("cutx", cut.includes(e.dataset.i)); } layoutIcons();
}
function layoutIcons() {
  const { cols, rows } = icDims(), occ = new Set(), pos = {}, els = [...$("#icons").children], key = (c, r) => c + "," + r;
  els.forEach(e => { const p = ICP[e.dataset.i]; if (p) { const c = Math.min(Math.max(0, p[0]), cols - 1), r = Math.min(Math.max(0, p[1]), rows - 1); if (!occ.has(key(c, r))) { occ.add(key(c, r)); pos[e.dataset.i] = [c, r]; } } });
  let c = 0, r = 0; els.forEach(e => { const id = e.dataset.i; if (pos[id]) return; while (occ.has(key(c, r))) { r++; if (r >= rows) { r = 0; c++; } } occ.add(key(c, r)); pos[id] = [c, r]; });
  els.forEach(e => { const [a, b] = pos[e.dataset.i]; e.style.left = 10 + a * CW + "px"; e.style.top = 8 + b * CH + "px"; }); return pos;
}
function icSort(by) { const l = deskIds(), t = id => id.startsWith("f:") ? "1" + FS.ico(FS.get(id.slice(2))) : "0"; for (const k in ICP) delete ICP[k]; const { rows } = icDims(); if (by) l.sort((a, b) => (by === "type" ? t(a).localeCompare(t(b)) : 0) || deskName(a).localeCompare(deskName(b), undefined, { numeric: true })).forEach((id, i) => ICP[id] = [Math.floor(i / rows), i % rows]); LS.set("icpos", ICP); layoutIcons(); }
function dropIcon(id, x, y) {
  const el = document.elementsFromPoint(x, y).map(e => e.closest && e.closest(".ic")).find(e => e && e.dataset.i !== id), to = el && el.dataset.i, f = id.startsWith("f:") && id.slice(2), tf = to && to.startsWith("f:") && FS.get(to.slice(2)), ids = SEL.has(id) ? [...SEL] : [id];
  if (to === "trash" && id !== "trash") { const fl = ids.filter(i => i.startsWith("f:")).map(i => i.slice(2)); ids.filter(i => !i.startsWith("f:") && i !== "trash").forEach(i => icHide(i)); return void FS.trash(fl).then(renderIcons); }
  if (f && tf && tf.dir) return void FS.move(ids.filter(i => i.startsWith("f:")).map(i => i.slice(2)), tf.id).then(renderIcons);
  if (f && to === "files") return void FS.move([f], "documents").then(renderIcons);
  const fw = document.elementsFromPoint(x, y).find(e => e.closest && e.closest(".win")); if (fw) { const z0 = fw.closest("[data-drop]"); if (f && z0) return void FS.move(ids.filter(i => i.startsWith("f:")).map(i => i.slice(2)), z0.dataset.drop).then(renderIcons); return void layoutIcons(); }
  const box = $("#icons").getBoundingClientRect(), { cols, rows } = icDims(), c = Math.min(cols - 1, Math.max(0, Math.floor((x - box.left - 10) / CW))), r = Math.min(rows - 1, Math.max(0, Math.floor((y - box.top - 8) / CH)));
  const pos = layoutIcons(), oth = Object.keys(pos).find(k => k !== id && pos[k][0] === c && pos[k][1] === r), was = pos[id]; Object.assign(ICP, pos); ICP[id] = [c, r]; if (oth) ICP[oth] = was; LS.set("icpos", ICP); layoutIcons();
}
function icRename(id) {
  const e = $(`#icons .ic[data-i="${CSS.escape(id)}"]`); if (!e) return; const s = e.querySelector(".nm"), i = document.createElement("input"), old = deskName(id); i.value = old; i.maxLength = 60; s.replaceWith(i); i.focus(); const d = old.lastIndexOf("."); i.setSelectionRange(0, id.startsWith("f:") && d > 0 ? d : old.length); let done = false;
  const end = async ok => { if (done) return; done = true; const v = i.value.trim(); icKey = ""; if (ok && v !== old) { if (id.startsWith("f:")) await FS.rename(id.slice(2), v); else { if (v && v !== appName(id)) NAMES[id] = v; else delete NAMES[id]; LS.set("deskname", NAMES); } } renderIcons(); };
  i.onkeydown = x => { x.stopPropagation(); if (x.key === "Enter") end(true); if (x.key === "Escape") end(false); }; i.onblur = () => end(true); i.onpointerdown = i.ondblclick = x => x.stopPropagation();
}
const newItems = p => [["Folder", async () => { const f = await FS.mkdir(p); dispatchEvent(new CustomEvent("fsnew", { detail: f.id })); }, { ico: "fold" }], ["Text document", async () => { const f = await FS.write(p, "New text document.txt", new Blob([""], { type: "text/plain" })); dispatchEvent(new CustomEvent("fsnew", { detail: f.id })); }, { ico: "doc" }], ["App", () => openStore("create"), { ico: "grid" }]];
const pickFiles = (p, accept, one) => { const i = document.createElement("input"); i.type = "file"; i.multiple = !one; if (accept) i.accept = accept; i.onchange = () => typeof p === "function" ? p(i.files) : FS.add(i.files, p); i.click(); };
const fileMenu = (ids, ren) => { const n = FS.get(ids[0]), one = ids.length === 1; return [["Open", () => ids.forEach(i => openFile(i)), { ico: "open" }], ...(one && !n.dir ? [["Open with", 0, { ico: "grid", sub: [["Text editor", () => openFile(n.id, "text")], ["HTML app window", () => openFile(n.id, "html")], ["Picture viewer", () => openFile(n.id, "image")], ["Media player", () => openFile(n.id, "video")]] }]] : []), 0, ["Cut", () => FS.clip({ cut: true, ids }), { ico: "cut", key: "Ctrl+X" }], ["Copy", () => FS.clip({ ids }), { ico: "copy", key: "Ctrl+C" }], ...(one && n.dir && FS.clip() ? [["Paste into folder", () => FS.paste(n.id), { ico: "paste" }]] : []), 0, ...(one ? [["Rename", ren, { ico: "edit", key: "F2" }]] : []), ...(n.dir ? [] : [["Save to this computer", () => ids.forEach(i => FS.save(i)), { ico: "down2" }]]), ...(one && FS.kind(n) === "image" ? [["Set as wallpaper", async () => setWallFile(await FS.read(n.id)), { ico: "image" }]] : []), 0, ["Delete", () => FS.trash(ids), { ico: "bin", red: 1, key: "Del" }]]; };
function desktopInit() {
  const box = $("#icons"), pick = ids => { SEL.clear(); ids.forEach(i => SEL.add(i)); for (const e of box.children) e.classList.toggle("sel", SEL.has(e.dataset.i)); }; box.tabIndex = 0;
  box.addEventListener("pointerdown", e => {
    if (e.button) return; const ic = e.target.closest(".ic"); box.focus({ preventScroll: true }); if (activeId) { wins[activeId].el.dataset.f = ""; dock(); }
    if (!ic) { // drag on empty desktop: select a group
      const b = box.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY; let m = null; pick([]); pointerDrag(e, p => { if (!m) { if (Math.hypot(p.clientX - x0, p.clientY - y0) < 5) return; m = document.createElement("div"); m.id = "marq"; box.append(m); } const l = Math.min(x0, p.clientX), t = Math.min(y0, p.clientY), r = Math.max(x0, p.clientX), d = Math.max(y0, p.clientY); Object.assign(m.style, { left: l - b.left + "px", top: t - b.top + "px", width: r - l + "px", height: d - t + "px" }); pick([...box.querySelectorAll(".ic")].filter(i => { const q = i.getBoundingClientRect(); return q.left < r && q.right > l && q.top < d && q.bottom > t; }).map(i => i.dataset.i)); }, () => m && m.remove()); return; }
    const id = ic.dataset.i; if (e.ctrlKey || e.metaKey) return pick(SEL.has(id) ? [...SEL].filter(i => i !== id) : [...SEL, id]); if (!SEL.has(id)) pick([id]);
    const sx = e.clientX, sy = e.clientY, L = parseFloat(ic.style.left), T = parseFloat(ic.style.top); let on = false, over = null;
    pointerDrag(e, m => { const dx = m.clientX - sx, dy = m.clientY - sy; if (!on && Math.hypot(dx, dy) < 6) return; on = true; ic.classList.add("drag"); ic.style.left = L + dx + "px"; ic.style.top = T + dy + "px"; const o = document.elementsFromPoint(m.clientX, m.clientY).map(x => x.closest && x.closest(".ic")).find(x => x && x !== ic); if (o !== over) { over && over.classList.remove("into"); over = o; if (o && (o.dataset.i === "trash" || id.startsWith("f:") && FS.get(o.dataset.i.slice(2))?.dir)) o.classList.add("into"); } }, m => { over && over.classList.remove("into"); ic.classList.remove("drag"); if (on) { icMoved = performance.now(); dropIcon(id, m.clientX, m.clientY); } });
  });
  let tapped = ""; box.addEventListener("pointerup", e => { tapped = e.pointerType; });
  box.onclick = e => { const i = e.target.closest(".ic"); if (i && !e.target.closest("input") && performance.now() - icMoved > 350 && !e.ctrlKey && !e.metaKey) { if (OS.one || tapped === "touch") icOpen(i.dataset.i); else pick([i.dataset.i]); } }; box.ondblclick = e => { const i = e.target.closest(".ic"); if (i && !OS.one && tapped !== "touch" && performance.now() - icMoved > 350) icOpen(i.dataset.i); };
  const files = () => [...SEL].filter(i => i.startsWith("f:")).map(i => i.slice(2)), del = () => { FS.trash(files()); [...SEL].filter(i => !i.startsWith("f:")).forEach(i => icHide(i)); };
  box.addEventListener("keydown", e => {
    if (e.target !== box) return; const k = e.key, ids = [...SEL], c = e.ctrlKey || e.metaKey;
    if (k === "Enter") ids.forEach(icOpen); else if (k === "F2" && ids.length === 1) icRename(ids[0]); else if (k === "Delete" && ids.length) del(); else if (c && k === "a") pick(deskIds()); else if (c && k === "c" && files().length) FS.clip({ ids: files() }); else if (c && k === "x" && files().length) FS.clip({ cut: true, ids: files() }); else if (c && k === "v" && FS.clip()) FS.paste("desktop");
    else if (/^Arrow/.test(k)) { const p = layoutIcons(), a = p[ids[0]], d = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[k]; if (!a) return pick(deskIds().slice(0, 1)); let b = null, bs = 1e9; for (const i in p) { const dx = p[i][0] - a[0], dy = p[i][1] - a[1], f = dx * d[0] + dy * d[1], s = Math.abs(dx * d[1]) + Math.abs(dy * d[0]); if (f > 0 && f + s * 3 < bs) { bs = f + s * 3; b = i; } } if (b) pick([b]); } else return; e.preventDefault();
  });
  box.addEventListener("contextmenu", e => {
    if (e.target.closest("input")) return; e.preventDefault(); const ic = e.target.closest(".ic");
    if (ic) { const id = ic.dataset.i; if (!SEL.has(id)) pick([id]); if (SEL.size > 1) return ctxMenu(e.clientX, e.clientY, [["Open all", () => [...SEL].forEach(icOpen), { ico: "open" }], ...(files().length ? [["Cut", () => FS.clip({ cut: true, ids: files() }), { ico: "cut" }], ["Copy", () => FS.clip({ ids: files() }), { ico: "copy" }]] : []), 0, ["Remove from desktop", del, { ico: "bin", red: 1 }]]); return ctxMenu(e.clientX, e.clientY, id.startsWith("f:") ? fileMenu([id.slice(2)], () => icRename(id)) : id === "trash" ? [["Open", () => openFiles("trash"), { ico: "open" }], ["Empty Recycle Bin", emptyTrash, { ico: "bin", dis: !FS.kids("trash").length }], 0, ["Remove shortcut", () => icHide(id), { ico: "close" }]] : appMenu(id, "desk")); }
    const hid = [...HIDE].filter(appOf);
    ctxMenu(e.clientX, e.clientY, [["Sort by", 0, { ico: "sort", sub: [["Name", () => icSort("name")], ["Type", () => icSort("type")], ["Default order", () => icSort()]] }], ["Refresh", () => { icKey = ""; renderIcons(); }, { ico: "restart" }], 0, ["New", 0, { ico: "plus", sub: newItems("desktop") }], ["Add files", () => pickFiles("desktop"), { ico: "upl" }], ["Paste", () => FS.paste("desktop"), { ico: "paste", dis: !FS.clip() }], ...(hid.length ? [["Add shortcut", 0, { ico: "desk", sub: [...hid.map(id => [deskName(id), () => icHide(id, false)]), 0, ["Add all", () => { HIDE.clear(); LS.set("deskhide", []); renderIcons(); }]] }]] : []), 0, ["Next background", () => setBg(bgi + 1, 1), { ico: "image" }], ["Personalize", () => openSettings("personal"), { ico: "palette" }]]);
  });
  const dk = $("#desk"); let over = 0; dk.addEventListener("dragover", e => { if (![...e.dataTransfer.types].includes("Files") || e.target.closest(".win")) return; e.preventDefault(); dk.classList.add("drop"); clearTimeout(over); over = setTimeout(() => dk.classList.remove("drop"), 160); }); dk.addEventListener("drop", e => { if (e.target.closest(".win") || !e.dataTransfer.files.length) return; e.preventDefault(); FS.add(e.dataTransfer.files, "desktop"); });
  addEventListener("fschange", renderIcons); addEventListener("fsnew", e => { const n = FS.get(e.detail); if (n && n.parent === "desktop" && !(activeId === "files")) icRename("f:" + n.id); }); addEventListener("resize", layoutIcons);
}
async function emptyTrash() { const l = FS.kids("trash"); if (l.length && await osConfirm("Empty the Recycle Bin?", `${l.length} item${l.length > 1 ? "s" : ""} will be deleted for good.`, "Delete", true)) await FS.purge(l.map(n => n.id)); }

/* ---- launch video: plays once per browser, before setup or sign-in ---- */
function launchVideo() {
  if (LS.get("launchSeen", false)) return;
  const d = osEl(`<dialog id="launch" aria-label="RatOS launch video"><video src="/launch.mp4" playsinline preload="auto"></video><button class="lgo" hidden>Start RatOS</button><button class="lskip">Skip</button></dialog>`), v = d.querySelector("video"), go = d.querySelector(".lgo");
  let over = false;
  const seen = () => LS.set("launchSeen", true), end = () => { if (over) return; over = true; v.pause(); d.classList.add("bye"); setTimeout(() => { d.close(); v.removeAttribute("src"); v.load(); d.remove(); if ($("#setup").hidden && $("#lock").style.display !== "none") focusLock(); }, 400); };
  const ask = () => { go.hidden = false; go.focus(); };
  const play = () => v.play().then(() => { go.hidden = true; seen(); }, () => { if (!over) ask(); }); // browsers block sound until the first click, so offer a button
  go.onclick = play; d.querySelector(".lskip").onclick = () => { seen(); end(); }; d.addEventListener("cancel", e => { e.preventDefault(); seen(); end(); });
  v.onended = end; v.onerror = end; // a missing or broken video never blocks RatOS
  document.body.append(d); d.showModal(); if (matchMedia("(prefers-reduced-motion:reduce)").matches) ask(); else play();
}

/* ---- start everything (called by the page once the apps are known) ---- */
function osStart() {
  if (!PINS) { PINS = APPS.slice(0, 7).map(a => a[0]); for (const p of ["files", "settings"]) if (!PINS.includes(p)) PINS.push(p); LS.set("pins", PINS); }
  if (!SPINS) { SPINS = ["proxy", "ai", "files", "settings", "store", "games", "music", "tiktok", "yt", "canvas", "ps", "bgs", "acct"]; LS.set("spins", SPINS); }
  if (LS.get("appsv", 1) < 2) { LS.set("appsv", 2); for (const i of ["uno", "clock", "cal", "cam", "tasks"]) if (!SPINS.includes(i)) SPINS.push(i); LS.set("spins", SPINS); } // pinned once; the ones from the App Store show up after installing
  if (LS.get("appsv", 1) < 3) { LS.set("appsv", 3); if (ALARMS.length || TIMER) INST.add("clock"); if (EVENTS.length) INST.add("cal"); LS.set("installed", [...INST]); rebuildApps(); } // these used to be built in: whoever has alarms or events keeps them
  document.body.append(osEl('<div id="toasts" aria-live="polite"></div>')); startInit(); trayInit(); panicButton(); fullInit(); taskbarInit(); menubarInit(); spotInit(); desktopInit(); icoTheme = "ratos"; applyLook(); renderShell(); clockLoop(); netCheck(); setInterval(() => document.hidden || netCheck(), 60e3); volHook(window); badge(); applyVol();
}
