// RatOS icons. Every icon on the desktop comes from here, so the OS theme alone decides which set is drawn.
//   ICOS.ratos  the RatOS set: glossy rounded tiles, soft line glyphs
//   ICOS.win11  the Windows set: flat, layered, square-edged glyphs
//   ICOS.mac, .mint, .chromeos, .ubuntu  drawn for RatOS in the style of those systems
//   ICOS.boxy, .neon, .sketch, .bubble  RatOS's own designs
//   OWN        pictures of the user's own apps and games (they look the same in every theme)
// IC[id] gives the markup for the current theme, wrapped in <span data-ico="id">, and repaintIcons() redraws every
// one of those spans when the theme changes. Nothing else in RatOS may hold on to a finished icon.
const ICOS = { ratos: {}, win11: {} }, OWN = {};
let icoTheme = "ratos", icoN = 0;

(() => {
  // ---- colours shared by both sets ----
  const GR = {
    blue: ["#4aa3ff", "#1b5fd1"], sky: ["#6fd3ff", "#1f8fe0"], teal: ["#35d6ae", "#12806f"], green: ["#8ed35f", "#3d8a2e"], orange: ["#ffb14a", "#ef6c1a"],
    coral: ["#f0926b", "#c25b3a"], red: ["#ff5d5d", "#c2132f"], pink: ["#ff7ab8", "#c02a86"], violet: ["#a78bfa", "#5b3fd6"], slate: ["#7e8ea3", "#3b4a5e"],
    ink: ["#17303f", "#071017"], night: ["#3a1420", "#0c0508"], gold: ["#ffd76a", "#e8a112"], navy: ["#3f7fd8", "#1a3f75"],
  };
  const defs = Object.entries(GR).map(([k, [a, b]]) => `<linearGradient id="r-${k}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient><linearGradient id="w-${k}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`).join("");
  const d = document.createElement("div");
  d.innerHTML = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${defs}</defs></svg>`;
  document.body.prepend(d.firstChild);

  const L = 'fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"';
  const spark = w => { let p = ""; for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6, r = [27, 19, 24, 16, 28, 18][i % 6], c = Math.cos(a), n = Math.sin(a); p += `M${(32 + c * 8).toFixed(1)} ${(32 + n * 8).toFixed(1)}L${(32 + c * r).toFixed(1)} ${(32 + n * r).toFixed(1)}`; } return `<path transform="translate(10 10) scale(.4375)" d="${p}" fill="none" stroke="#fff" stroke-width="${w}" stroke-linecap="round"/>`; };
  const gear = (cx, cy, r, fill, hole) => { let p = ""; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, at = (x, q) => `${(cx + Math.cos(a + x) * q).toFixed(1)} ${(cy + Math.sin(a + x) * q).toFixed(1)}`; p += `${i ? "L" : "M"}${at(-.3, r * .76)}L${at(-.2, r)}L${at(.2, r)}L${at(.3, r * .76)}`; } return `<path d="${p}Z" fill="${fill}" stroke="${fill}" stroke-width="1.6" stroke-linejoin="round"/><circle cx="${cx}" cy="${cy}" r="${r * .38}" fill="${hole}"/>`; };
  const svg = x => `<svg viewBox="0 0 48 48" aria-hidden="true">${x}</svg>`;

  // ---- glyphs used on both kinds of tile: [colour, drawing] ----
  const APP = {
    tiktok: ["ink", `<rect x="14.500" y="8" width="19" height="32" rx="5" ${L}/><path d="M21 18l9 6-9 6z" fill="#5cf0e4"/>`],
    music: ["coral", `<path d="M19 34V14l17-4v20" ${L}/><circle cx="14.500" cy="34" r="4.800" fill="#fff"/><circle cx="31.500" cy="30" r="4.800" fill="#fff"/>`],
    movies: ["gold", `<path d="M10 20.500h28v13a4 4 0 01-4 4H14a4 4 0 01-4-4z" ${L}/><path d="M10 20.500l1.500-7.500 26-3.500 1 6-28.500 5M19.500 12l3.500 6.200M28.500 10.800l3.500 6" ${L}/><path d="M21 25.500v7.500l6.500-3.700z" fill="#fff"/>`],
    ai: ["coral", spark(6.500)],
    yt: ["red", `<rect x="9" y="14" width="30" height="21" rx="6.500" fill="#fff"/><path fill="#d3183a" d="M21 19.500l9 5-9 5z"/>`],
    canvas: ["red", `<g fill="#fff"><circle cx="24" cy="11" r="3.200"/><circle cx="24" cy="37" r="3.200"/><circle cx="11" cy="24" r="3.200"/><circle cx="37" cy="24" r="3.200"/><circle cx="14.800" cy="14.800" r="2.600"/><circle cx="33.200" cy="14.800" r="2.600"/><circle cx="14.800" cy="33.200" r="2.600"/><circle cx="33.200" cy="33.200" r="2.600"/><circle cx="24" cy="24" r="4.500"/></g>`],
    ps: ["navy", `<path ${L} d="M15 36V12M19.500 36V12M23.500 12H27a7 7 0 010 14h-7.500"/>`],
    ratdos: ["night", `<g transform="translate(6 7) scale(.3)" fill="none" stroke="#ff4b4b" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"><circle cx="30" cy="36" r="17"/><circle cx="90" cy="36" r="17"/><path d="M28 62C28 44 42 34 60 34s32 10 32 28c0 16-10 28-24 34l-8 5-8-5C38 90 28 78 28 62z"/><path d="M66 50l-12 18h14l-10 18" stroke="#39ff7a"/></g>`],
    games: ["orange", `<path fill="#fff" d="M15 17h18c4.500 0 6.500 3.500 7.500 9.500.8 5-1 8.500-4 8.500-2.500 0-3.500-2-6-5h-13c-2.500 3-3.500 5-6 5-3 0-4.800-3.500-4-8.500C8.500 20.500 10.500 17 15 17z"/><path stroke="#c2410c" stroke-width="2.600" stroke-linecap="round" d="M16 21.500v6M13 24.500h6"/><circle cx="30.500" cy="22.800" r="1.900" fill="#c2410c"/><circle cx="34.500" cy="26.800" r="1.900" fill="#c2410c"/>`],
    acct: ["violet", `<circle cx="24" cy="18" r="6.500" ${L}/><path d="M11.500 37.500c1.500-7 6-10.500 12.500-10.500s11 3.500 12.500 10.500" ${L}/>`],
    bgs: ["teal", `<rect x="9.500" y="12" width="29" height="24" rx="4" ${L}/><circle cx="18" cy="20" r="2.600" fill="#fff"/><path d="M11 33l8.500-8 5.500 5 5-5 8 7.500" ${L}/>`],
    store: ["blue", `<path d="M12.500 17.500h23l-1.800 18a3 3 0 01-3 2.500H17.300a3 3 0 01-3-2.500z" ${L}/><path d="M18 21v-6a6 6 0 0112 0v6" ${L}/>`],
    notes: ["gold", `<rect x="13" y="9.500" width="22" height="29" rx="3.500" ${L}/><path d="M18.500 18h11M18.500 24h11M18.500 30h6.500" ${L}/>`],
    calc: ["slate", `<rect x="13" y="8.500" width="22" height="31" rx="4" ${L}/><path d="M18 15.500h12" ${L}/><g fill="#fff"><circle cx="18.800" cy="23.500" r="1.900"/><circle cx="24" cy="23.500" r="1.900"/><circle cx="29.200" cy="23.500" r="1.900"/><circle cx="18.800" cy="31" r="1.900"/><circle cx="24" cy="31" r="1.900"/><circle cx="29.200" cy="31" r="1.900"/></g>`],
    paint: ["pink", `<path d="M24 10c-8.500 0-14.500 6-14.500 13.500S15.500 38 23 38c2.500 0 3.500-1.500 3-3.500-.7-2.700.8-4.500 3.500-4.500H33c3.500 0 5.500-2.500 5.500-6.500C38.500 15.500 32 10 24 10z" ${L}/><g fill="#fff"><circle cx="17" cy="21.500" r="2.300"/><circle cx="23.500" cy="17" r="2.300"/><circle cx="31" cy="20" r="2.300"/></g>`],
    snake: ["green", `<path d="M11 34h15a5 5 0 000-10h-5a5 5 0 010-10h12" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="35.500" cy="14" r="3.600" fill="#fff"/><circle cx="36.300" cy="13" r="1.100" fill="#2c6b20"/>`],
    runner: ["ink", `<path d="M17.500 16L9.500 24l8 8M30.500 16l8 8-8 8M27 12.500l-6 23" ${L}/>`],
    chat: ["violet", `<path d="M10 14.500a4 4 0 014-4h20a4 4 0 014 4v13a4 4 0 01-4 4H22l-7.500 6.500V31.500H14a4 4 0 01-4-4z" fill="#fff"/><g fill="#7a4fe0"><circle cx="17.500" cy="21" r="2.300"/><circle cx="24" cy="21" r="2.300"/><circle cx="30.500" cy="21" r="2.300"/></g>`],
    chess: ["green", `<path fill="#fff" d="M15 38h19v-3.500c-2-1.500-2.800-4-2.500-7 .5-5.500.5-9.500-2-12.500-2-2.500-5-3.700-8-3.700l-.8-3-3.200 3.500c-2 2-3 4-3.700 6.500l-2.300 5c-.6 1.500.8 3.500 3 3l5-2.300c0 3.500-4 5.500-4.500 10.500z"/><circle cx="21" cy="17.300" r="1.300" fill="#3d8a2e"/>`],
    uno: ["red", `<g transform="rotate(-14 20 26)"><rect x="11" y="12" width="17" height="25" rx="3" fill="#fff" opacity=".55"/></g><g transform="rotate(10 28 25)"><rect x="19" y="11" width="18" height="26" rx="3.200" fill="#fff"/><circle cx="28" cy="24" r="6.500" fill="#f0ae12"/><path d="M26.200 21.500l2.300-1.500v8" fill="none" stroke="#7a1a14" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></g>`],
    clock: ["ink", `<circle cx="24" cy="24" r="14" ${L}/><path d="M24 15.500V24l6 3.500" ${L}/>`],
    cal: ["coral", `<rect x="10.500" y="12" width="27" height="25" rx="4" ${L}/><path d="M10.500 19.500h27M17.500 8.500v6M30.500 8.500v6" ${L}/><g fill="#fff"><circle cx="17.500" cy="25.500" r="1.900"/><circle cx="24" cy="25.500" r="1.900"/><circle cx="30.500" cy="25.500" r="1.900"/><circle cx="17.500" cy="31.500" r="1.900"/><circle cx="24" cy="31.500" r="1.900"/></g>`],
    cam: ["slate", `<path d="M12.500 16h5l2.500-4h8l2.500 4h5a3 3 0 013 3v14a3 3 0 01-3 3h-23a3 3 0 01-3-3V19a3 3 0 013-3z" ${L}/><circle cx="24" cy="25.500" r="6" ${L}/>`],
    rec: ["red", `<rect x="19" y="8.500" width="10" height="19" rx="5" fill="#fff"/><path d="M13.500 23a10.500 10.500 0 0021 0M24 33.500V39" ${L}/>`],
    tasks: ["teal", `<path d="M8.500 26h7l4-12 7 21 4.500-13 2 4h6.500" ${L}/>`],
    snip: ["blue", `<path d="M11 18v-4a3 3 0 013-3h4M30 11h4a3 3 0 013 3v4M37 30v4a3 3 0 01-3 3h-4M18 37h-4a3 3 0 01-3-3v-4" ${L}/><circle cx="24" cy="24" r="4.500" fill="#fff"/>`],
    prank: ["violet", `<circle cx="24" cy="25.500" r="12.500" ${L}/><path d="M13.500 17l-2-7.500 7 3.500M34.500 17l2-7.500-7 3.500M17.500 28c1.500 4 11.500 4 13 0" ${L}/><circle cx="19.500" cy="22.500" r="1.900" fill="#fff"/><circle cx="28.500" cy="22.500" r="1.900" fill="#fff"/>`],
    oterm: ["night", `<path d="M12 16l9 8-9 8" ${L}/><path d="M25 33h11" ${L} style="stroke:#ff5243"/>`],
    gimp: ["sky", `<path d="M24 9.500v17M17 20l7 7 7-7" ${L}/><path d="M11 28v5.500a4 4 0 004 4h18a4 4 0 004-4V28" ${L}/>`],
    app: ["slate", `<rect x="11" y="13" width="26" height="22" rx="4" ${L}/><path d="M11 20h26" ${L}/>`],
  };

  // ---- the RatOS set ----
  const rat = (c, x) => svg(`<rect width="48" height="48" rx="13" fill="url(#r-${c})"/><path d="M13 0h22a13 13 0 0113 13v7C36 25 12 25 0 20v-7A13 13 0 0113 0z" fill="#fff" opacity=".11"/><rect x=".6" y=".6" width="46.800" height="46.800" rx="12.400" fill="none" stroke="#fff" stroke-opacity=".16" stroke-width="1.200"/>${x}`);
  const R = ICOS.ratos;
  for (const [k, [c, x]] of Object.entries(APP)) R[k] = rat(c, x);
  const ACC = "style=\"fill:none;stroke:var(--acc);stroke-width:2.800;stroke-linejoin:round;stroke-linecap:round\"", AC2 = ACC.replace("--acc", "--acc2");
  R.proxy = R.web = rat("ink", `<path ${ACC} d="M24 9l13 5v9c0 8-5.500 13.500-13 16-7.500-2.500-13-8-13-16v-9z"/><path ${AC2} d="M18 20.500l5 4-5 4M26 29.500h5"/>`);
  R.start = rat("ink", `<g transform="translate(7.500 7.500) scale(.275)" ${ACC.replace("2.800", "10")}><circle cx="30" cy="36" r="17"/><circle cx="90" cy="36" r="17"/><path d="M28 62C28 44 42 34 60 34s32 10 32 28c0 16-10 28-24 34l-8 5-8-5C38 90 28 78 28 62z"/></g>`);
  R.settings = rat("slate", gear(24, 24, 13, "#fff", "#5a6b80"));
  R.files = rat("teal", `<path d="M9.500 17a4 4 0 014-4h6l4 4.500h11a4 4 0 014 4V32a4 4 0 01-4 4h-21a4 4 0 01-4-4z" ${L}/><path d="M10 23.500h28" ${L}/>`);
  R.trash = rat("slate", `<path d="M13 15h22M20 15v-3.500h8V15M15.500 15l1.500 22h14l1.500-22M21.500 21v10M26.500 21v10" ${L}/>`);
  R.term = rat("ink", `<path d="M13 17l7 7-7 7M24 32h11" ${ACC}/>`);
  const ratDoc = (c, x) => svg(`<path d="M12 5h16l10 10v24a5 5 0 01-5 5H12a5 5 0 01-5-5V10a5 5 0 015-5z" transform="translate(1.500 0)" fill="#16303e" style="stroke:var(--acc)" stroke-width="2"/><path d="M29.500 5v10h10" fill="none" style="stroke:var(--acc)" stroke-width="2" stroke-linejoin="round"/>${x.replace(/COL/g, c)}`);
  R.folder = svg(`<path d="M4 13a5 5 0 015-5h9l5 5h16a5 5 0 015 5v18a5 5 0 01-5 5H9a5 5 0 01-5-5z" fill="url(#r-teal)"/><path d="M4 20h40v16a5 5 0 01-5 5H9a5 5 0 01-5-5z" fill="#fff" opacity=".2"/>`);
  const DOC = {
    file: ["#9fb6c6", ""], text: ["#cfe3ee", `<path d="M15 24h17M15 30h17M15 36h10" stroke="COL" stroke-width="2.400" stroke-linecap="round"/>`],
    image: ["#7fd6ff", `<circle cx="18" cy="24" r="2.500" fill="COL"/><path d="M13 38l7-8 5 5 4-4 6 7z" fill="COL"/>`], audio: ["#ffb14a", `<path d="M20 36V24l10-2v12" fill="none" stroke="COL" stroke-width="2.400"/><circle cx="17.800" cy="36" r="2.800" fill="COL"/><circle cx="27.800" cy="34" r="2.800" fill="COL"/>`],
    video: ["#ff7ab8", `<path d="M19 23l12 7-12 7z" fill="COL"/>`], html: ["#4fd1a5", `<path d="M20 24l-6 6 6 6M28 24l6 6-6 6" fill="none" stroke="COL" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round"/>`],
  };
  for (const [k, [c, x]] of Object.entries(DOC)) R[k] = ratDoc(c, x);

  // ---- the Windows set ----
  const W = ICOS.win11, win = (c, x) => svg(`<rect x="3" y="3" width="42" height="42" rx="7" fill="url(#w-${c})"/><path d="M10 3h28a7 7 0 017 7v1H3v-1a7 7 0 017-7z" fill="#fff" opacity=".16"/>${x}`);
  const sq = x => x.replace(/stroke-linecap="round" stroke-linejoin="round"/g, 'stroke-linecap="butt" stroke-linejoin="miter"').replace(/stroke-width="3"/g, 'stroke-width="2.600"');
  for (const [k, [c, x]] of Object.entries(APP)) W[k] = win(c, sq(x));
  W.proxy = W.web = svg(`<circle cx="24" cy="24" r="19" fill="url(#w-sky)"/><path d="M5.500 24h37M8.500 14.500h31M8.500 33.500h31" stroke="#fff" stroke-width="1.800" opacity=".8"/><ellipse cx="24" cy="24" rx="8.500" ry="19" fill="none" stroke="#fff" stroke-width="1.800" opacity=".8"/><path d="M34 26l9.500 3.500v6c0 5-4 8.300-9.500 10-5.500-1.700-9.500-5-9.500-10v-6z" fill="#0f5bb5" stroke="#fff" stroke-width="1.800"/><path d="M30 35.500l3 3 5.500-6" fill="none" stroke="#fff" stroke-width="2.200"/>`);
  W.start = svg(`<g fill="url(#w-blue)"><path d="M5 5h18v18H5zM25 5h18v18H25zM5 25h18v18H5zM25 25h18v18H25z"/></g>`);
  W.settings = svg(gear(24, 24, 19, "url(#w-slate)", "#eaf2fb") + `<circle cx="24" cy="24" r="4" fill="url(#w-blue)"/>`);
  W.folder = svg(`<path d="M4 12a3 3 0 013-3h11l4 4h19a3 3 0 013 3v21a3 3 0 01-3 3H7a3 3 0 01-3-3z" fill="#e8a112"/><path d="M4 20l1-2h38l1 2v17a3 3 0 01-3 3H7a3 3 0 01-3-3z" fill="url(#w-gold)"/>`);
  W.files = svg(`<path d="M4 11a3 3 0 013-3h11l4 4h19a3 3 0 013 3v20H4z" fill="#e8a112"/><path d="M4 18h40v16a3 3 0 01-3 3H7a3 3 0 01-3-3z" fill="url(#w-gold)"/><path d="M12 40v-8a4 4 0 014-4h16a4 4 0 014 4v8h-6v-5H18v5z" fill="url(#w-blue)"/>`);
  W.trash = svg(`<path d="M10 13h28l-3 28a3 3 0 01-3 3H16a3 3 0 01-3-3z" fill="#e6f0fa" stroke="#7f98b3" stroke-width="1.600"/><path d="M8 11h32v3.500H8zM18 7h12v4H18z" fill="#9db4cb"/><path d="M24 20l5 8h-3.500v5h-3v-5H19z" fill="url(#w-blue)"/>`);
  W.store = svg(`<path d="M6 16h36v23a4 4 0 01-4 4H10a4 4 0 01-4-4z" fill="url(#w-blue)"/><path d="M16 16v-4a4 4 0 014-4h8a4 4 0 014 4v4" fill="none" stroke="#1b5fd1" stroke-width="3"/><path d="M16 22h7v7h-7zM25 22h7v7h-7zM16 31h7v7h-7zM25 31h7v7h-7z" fill="#fff"/>`);
  W.notes = svg(`<path d="M9 6h30v32a5 5 0 01-5 5H14a5 5 0 01-5-5z" fill="#f4f9ff" stroke="#8fb3d9" stroke-width="1.400"/><path d="M9 6h30v7H9z" fill="url(#w-sky)"/><path d="M15 20h18M15 26h18M15 32h11" stroke="#6f8fb0" stroke-width="2"/>`);
  W.calc = svg(`<rect x="8" y="4" width="32" height="40" rx="4" fill="url(#w-slate)"/><rect x="12" y="8" width="24" height="8" fill="#dcecfb"/><g fill="#fff"><path d="M12 20h6v5h-6zM21 20h6v5h-6zM12 27.500h6v5h-6zM21 27.500h6v5h-6zM12 35h6v5h-6zM21 35h6v5h-6z"/></g><path d="M30 20h6v5h-6zM30 27.500h6V40h-6z" fill="#4aa3ff"/>`);
  W.paint = svg(`<path d="M24 5C12 5 4 13 4 23.500S12.500 43 22 43c4 0 5-2.500 4-5.500-1.200-3.500 1-5.500 4.500-5.500H36c5 0 8-3.500 8-9C44 12.500 35 5 24 5z" fill="#f3e7d8" stroke="#c9a77f" stroke-width="1.400"/><circle cx="14" cy="20" r="3.800" fill="#e23b3b"/><circle cx="22" cy="13" r="3.800" fill="#f2b01e"/><circle cx="32" cy="15" r="3.800" fill="#3aa757"/><circle cx="13.500" cy="29.500" r="3.800" fill="#2f7fe0"/>`);
  W.bgs = svg(`<rect x="4" y="8" width="40" height="32" rx="3" fill="url(#w-sky)"/><circle cx="33" cy="17" r="4" fill="#fff3b8"/><path d="M4 34l12-12 9 9 7-6 12 11v1a3 3 0 01-3 3H7a3 3 0 01-3-3z" fill="#1b5fd1"/>`);
  W.acct = svg(`<circle cx="24" cy="24" r="20" fill="url(#w-sky)"/><circle cx="24" cy="18.500" r="7" fill="#fff"/><path d="M10.500 37.500C12 30.500 17 27.500 24 27.500s12 3 13.500 10A19 19 0 0124 44a19 19 0 01-13.500-6.500z" fill="#fff"/>`);
  W.term = svg(`<rect x="4" y="7" width="40" height="34" rx="3" fill="#1d2733"/><path d="M4 7h40v6H4z" fill="#3b4a5e"/><path d="M11 20l6 5-6 5M20 32h10" fill="none" stroke="#fff" stroke-width="2.400"/>`);
  const winDoc = (c, x) => svg(`<path d="M10 4h19l10 10v28a2 2 0 01-2 2H11a2 2 0 01-2-2V5a1 1 0 011-1z" fill="#fff" stroke="#9db4cb" stroke-width="1.400"/><path d="M29 4l10 10H29z" fill="#cfdeed"/>${x.replace(/COL/g, c)}`);
  const WC = { file: "#7f98b3", text: "#5f7f9f", image: "#1f8fe0", audio: "#ef6c1a", video: "#c02a86", html: "#1b5fd1" };
  for (const k in DOC) W[k] = winDoc(WC[k], sq(DOC[k][1]));

  // ---- small line icons for menus, the tray and title bars (24 x 24). RatOS: soft 2px lines. Windows: thin, square 1.4px lines ----
  const S = {
    wifi: ["M2.500 9a14 14 0 0119 0M6 12.800a9 9 0 0112 0M9.200 16.300a4.300 4.300 0 015.600 0M12 19.500v.01", "M2 9.500C8 4 16 4 22 9.500M5.500 13c4-3.500 9-3.500 13 0M9 16.500c2-1.700 4-1.700 6 0M11.500 19.500h1"],
    wifix: ["M2.500 9a14 14 0 015-3M12 5.200A14 14 0 0121.500 9M9.200 16.300a4.300 4.300 0 015.600 0M12 19.500v.01M4 4l16 16"],
    vol: ["M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4.500 4.500 0 010 6M18.300 6.500a8 8 0 010 11", "M3 9h4l5-4.500v15L7 15H3zM15 9.500c1.500 1.500 1.500 3.500 0 5M17.500 7c3 3 3 7 0 10"],
    mute: ["M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM16 9.500l5 5M21 9.500l-5 5"],
    bell: ["M6 10a6 6 0 0112 0c0 5 2 6.500 2 6.500H4S6 15 6 10zM10 20a2.200 2.200 0 004 0", "M5 17h14l-1.500-2.500V10a5.500 5.500 0 00-11 0v4.500zM10 17v1.500h4V17"],
    belloff: ["M8 5.400A6 6 0 0118 10c0 2 .3 3.500.8 4.600M6.200 9C6 15 4 16.500 4 16.500h12.500M10 20a2.200 2.200 0 004 0M4 3l16 18"],
    search: ["M10.800 4a6.800 6.800 0 110 13.600 6.800 6.800 0 010-13.600zM16 16l4.500 4.500", "M14 3a7 7 0 110 14 7 7 0 010-14zM9 15l-6 6"],
    power: ["M12 3.500v8M7 6.500a8 8 0 1010 0"], lock: ["M7 11V8a5 5 0 0110 0v3M6.500 11h11a1.500 1.500 0 011.500 1.500v6a1.500 1.500 0 01-1.500 1.500h-11A1.500 1.500 0 015 18.500v-6A1.500 1.500 0 016.500 11z", "M8 11V7.500a4 4 0 018 0V11M5 11h14v9H5z"],
    user: ["M12 4a4 4 0 110 8 4 4 0 010-8zM4.500 20c.8-4 3.500-6 7.500-6s6.700 2 7.500 6"], out: ["M14 4H7a2 2 0 00-2 2v12a2 2 0 002 2h7M10 12h11M17.500 8.500L21 12l-3.500 3.500"], restart: ["M19.500 12a7.500 7.500 0 11-2.200-5.300M18 3v4.500h-4.500"],
    sun: ["M12 8a4 4 0 110 8 4 4 0 010-8zM12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M5.300 18.700l1.400-1.400M17.300 6.700l1.400-1.400"], moon: ["M20 14.500A8.500 8.500 0 019.500 4a8.500 8.500 0 1010.500 10.500z"], night: ["M12 3a9 9 0 100 18 9 9 0 000-18zM12 3v18M12 7.500h7.500M12 12h9M12 16.500h7.500"],
    full: ["M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"], palette: ["M12 3.500a8.500 8.500 0 000 17c1.700 0 2-1.200 1.600-2.300-.5-1.500.3-2.700 2-2.700h1.900c2 0 3-1.500 3-3.800C20.500 7 16.500 3.500 12 3.500zM8 10.500v.01M12 7.500v.01M16 10v.01"], spark: ["M12 3l1.800 6.200L20 11l-6.200 1.800L12 19l-1.800-6.200L4 11l6.200-1.800z"],
    panic: ["M11 4.500H6.500a2 2 0 00-2 2v11a2 2 0 002 2H11M9.500 12H20M16 8l4 4-4 4M12 9.500v5"], close: ["M6 6l12 12M18 6L6 18"], min: ["M5 12h14"], max: ["M7 5h10a2 2 0 012 2v10a2 2 0 01-2 2H7a2 2 0 01-2-2V7a2 2 0 012-2z", "M5.500 5.500h13v13h-13z"], rest: ["M8.500 8.500V7a2 2 0 012-2H17a2 2 0 012 2v6.500a2 2 0 01-2 2h-1.500M7 8.500h6.500a2 2 0 012 2V17a2 2 0 01-2 2H7a2 2 0 01-2-2v-6.500a2 2 0 012-2z", "M8.500 8.500v-3h10v10h-3M5.500 8.500h10v10h-10z"],
    left: ["M14.500 5.500L8 12l6.500 6.500"], right: ["M9.500 5.500L16 12l-6.500 6.500"], up: ["M5.500 14.500L12 8l6.500 6.500"], down: ["M5.500 9.500L12 16l6.500-6.500"], check: ["M5 12.500l4.500 4.500L19 7.500"], plus: ["M12 5v14M5 12h14"], minus: ["M5 12h14"], more: ["M5 12v.01M12 12v.01M19 12v.01"],
    pin: ["M9 3.500h6l-.8 6 3.300 3.500h-11l3.300-3.500zM12 13v7.500"], unpin: ["M9 3.500h6l-.8 6 3.300 3.500h-11l3.300-3.500zM12 13v7.500M4 4l16 16"], edit: ["M4.500 19.500l1-4.500L16 4.500l3.500 3.500L9 18.500zM14 6.500l3.500 3.500"], bin: ["M4.500 6.500h15M9 6.500V4h6v2.500M6.500 6.500l1 13.500h9l1-13.500M10 10.500v6M14 10.500v6"], copy: ["M9 9h9.500a1 1 0 011 1v9.500a1 1 0 01-1 1H9a1 1 0 01-1-1V10a1 1 0 011-1zM5.500 15H4.500a1 1 0 01-1-1V4.500a1 1 0 011-1H14a1 1 0 011 1v1"], cut: ["M6.500 15.500a2.500 2.500 0 110 5 2.500 2.500 0 010-5zM17.500 15.500a2.500 2.500 0 110 5 2.500 2.500 0 010-5zM8 16L16.500 4M16 16L7.500 4"], paste: ["M9 4.500H6a1 1 0 00-1 1V20a1 1 0 001 1h12a1 1 0 001-1V5.500a1 1 0 00-1-1h-3M9 3h6v3.500H9z"],
    fold: ["M3.500 7a2 2 0 012-2H9l2.500 2.500h7a2 2 0 012 2V17a2 2 0 01-2 2h-13a2 2 0 01-2-2z"], doc: ["M7 3.500h7l4.500 4.500v11a1.500 1.500 0 01-1.500 1.500H7A1.500 1.500 0 015.500 19V5A1.500 1.500 0 017 3.500zM14 3.500V8h4.500"], upl: ["M12 16V4.500M7 9l5-5 5 5M4.500 15.500V18a2 2 0 002 2h11a2 2 0 002-2v-2.500"], down2: ["M12 4v11.500M7 11l5 5 5-5M4.500 15.500V18a2 2 0 002 2h11a2 2 0 002-2v-2.500"], grid: ["M4.500 4.500h6v6h-6zM13.500 4.500h6v6h-6zM4.500 13.500h6v6h-6zM13.500 13.500h6v6h-6z"], list: ["M8.500 6h12M8.500 12h12M8.500 18h12M4 6v.01M4 12v.01M4 18v.01"], sort: ["M7 5v14M3.500 15.500L7 19l3.500-3.500M13 7h8M13 12h6M13 17h4"], image: ["M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.500 9v.01"], gear: ["M12 8.700a3.300 3.300 0 110 6.600 3.300 3.300 0 010-6.600zM12 3v2.500M12 18.500V21M3 12h2.500M18.500 12H21M5.600 5.600l1.800 1.800M16.600 16.600l1.800 1.800M5.600 18.400l1.800-1.800M16.600 7.400l1.800-1.800"], info: ["M12 3.500a8.500 8.500 0 110 17 8.500 8.500 0 010-17zM12 11v5M12 8v.01"], desk: ["M3.500 5h17v11h-17zM9 20h6M12 16v4"], key: ["M3.500 7h17v10h-17zM7 10.500v.01M10.500 10.500v.01M14 10.500v.01M17 10.500v.01M8 14h8"], globe: ["M12 3.500a8.500 8.500 0 110 17 8.500 8.500 0 010-17zM3.500 12h17M12 3.500c5 5 5 12 0 17M12 3.500c-5 5-5 12 0 17"], disk: ["M4 7c0-4 16-4 16 0v10c0 4-16 4-16 0zM4 7c0 4 16 4 16 0M4 12c0 4 16 4 16 0"], open: ["M13 4.500h6.500V11M19.500 4.500L11 13M17 14v5H5V7h5"],
    snapl: ["M4 5h16v14H4zM12 5v14M6.500 8.500h3M6.500 12h3"], snapr: ["M4 5h16v14H4zM12 5v14M14.500 8.500h3M14.500 12h3"],
  };
  for (const [k, [a, b]] of Object.entries(S)) {
    const dot = k === "more" || k === "list" ? 1.4 : 1;
    R["s-" + k] = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="${2 * dot}" stroke-linecap="round" stroke-linejoin="round"><path d="${a}"/></svg>`;
    W["s-" + k] = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="${1.4 * dot}" stroke-linecap="${/v\.01/.test(b || a) ? "round" : "butt"}" stroke-linejoin="miter"><path d="${b || a}"/></svg>`;
  }
  // ---- four more sets, drawn for RatOS in the style of each system ----
  //   mac: soft squares, white on colour   mint: green folders, tiles with a darker lower edge   chromeos: flat circles   ubuntu: squircles, orange and aubergine
  const flip = (h, x) => `<g transform="translate(24 24) scale(${h}) translate(-24 -24)">${x}</g>`, person = `<circle cx="24" cy="18.500" r="7" fill="#fff"/><path d="M10.500 37c1.500-7 6.500-10 13.500-10s12 3 13.500 10z" fill="#fff"/>`;
  const FOLD = (back, front, x = "") => svg(`<path d="M4 13a4 4 0 014-4h10l4.500 4.500H40a4 4 0 014 4V36a4 4 0 01-4 4H8a4 4 0 01-4-4z" fill="${back}"/><path d="M4 20a3 3 0 013-3h34a3 3 0 013 3v16a4 4 0 01-4 4H8a4 4 0 01-4-4z" fill="${front}"/><path d="M4 20a3 3 0 013-3h34a3 3 0 013 3v1.200a3 3 0 00-3-3H7a3 3 0 00-3 3z" fill="#fff" opacity=".4"/>${x}`);
  const page = (edge, fold, rx) => (c, x) => svg(`<path d="M${9 + rx} 4H29l10 10v${30 - rx}a${rx} ${rx} 0 01-${rx} ${rx}H${9 + rx}a${rx} ${rx} 0 01-${rx}-${rx}V${4 + rx}a${rx} ${rx} 0 01${rx}-${rx}z" fill="#fff" stroke="${edge}" stroke-width="1.300"/><path d="M29 4l10 10H${29 + rx}a${rx} ${rx} 0 01-${rx}-${rx}z" fill="${fold}"/>${x.replace(/COL/g, c)}`);
  const bin = (body, edge, x = "") => svg(`<path d="M10.500 14h27l-2.700 26a4 4 0 01-4 3.600H17.200a4 4 0 01-4-3.600z" fill="${body}" stroke="${edge}" stroke-width="1.500"/><path d="M18.500 19.500l1 18.500M24 19.500V38M29.500 19.500l-1 18.500" stroke="${edge}" stroke-width="1.500" stroke-linecap="round"/><rect x="7.500" y="9.500" width="33" height="4.500" rx="2.200" fill="${edge}"/><path d="M19 9.500V7a1.500 1.500 0 011.500-1.500h7A1.500 1.500 0 0129 7v2.500" fill="none" stroke="${edge}" stroke-width="2"/>${x}`);
  const keys = (n, op) => { let p = ""; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) p += `<circle cx="${13.500 + c * 7}" cy="${22.500 + r * 7}" r="2.700" fill="${c === 3 ? op : n}"/>`; return p; };
  const set = (name, tile, glyph, own, docs, colours, line) => {
    const T = ICOS[name] = {}; for (const [k, [c, x]] of Object.entries(APP)) T[k] = tile(c, glyph(x)); Object.assign(T, own);
    for (const k in DOC) T[k] = docs(colours[k] || "#7f98b3", DOC[k][1]);
    for (const [k, [a, b]] of Object.entries(S)) T["s-" + k] = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="${(line * (k === "more" || k === "list" ? 1.4 : 1)).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"><path d="${a}"/></svg>`;
  };
  const same = x => x;

  const mac = (f, x) => svg(`<rect x="3" y="3" width="42" height="42" rx="10.500" fill="${GR[f] ? `url(#w-${f})` : f}"/><rect x="3.500" y="3.500" width="41" height="41" rx="10" fill="none" stroke="#fff" stroke-opacity=".28"/>${x}`), macG = x => flip(.88, x);
  const launch = ["#ff5f57", "#febc2e", "#34c759", "#ff9f0a", "#0a84ff", "#bf5af2", "#30b0c7", "#ff375f", "#8e8e93"].map((c, i) => `<rect x="${11.500 + i % 3 * 9}" y="${11.500 + Math.floor(i / 3) * 9}" width="7" height="7" rx="2" fill="${c}"/>`).join("");
  let ticks = ""; for (let i = 0; i < 36; i++) { const a = i * Math.PI / 18, r = i % 3 ? 14.800 : 13.600; ticks += `M${(24 + Math.cos(a) * r).toFixed(1)} ${(24 + Math.sin(a) * r).toFixed(1)}L${(24 + Math.cos(a) * 16.500).toFixed(1)} ${(24 + Math.sin(a) * 16.500).toFixed(1)}`; }
  const compass = mac("#f4f6f8", `<circle cx="24" cy="24" r="18" fill="url(#w-sky)"/><path d="${ticks}" stroke="#fff" stroke-width=".9"/><path d="M36 12L26.500 26.500l-5-5z" fill="#ff4539"/><path d="M12 36l9.500-14.500 5 5z" fill="#fff"/>`);
  set("mac", mac, macG, {
    start: mac("#e9ecf0", launch), web: compass, proxy: compass,
    files: svg(`<defs><clipPath id="mf%U%"><rect x="3" y="3" width="42" height="42" rx="10.500"/></clipPath></defs><g clip-path="url(#mf%U%)"><path d="M3 3h42v42H3z" fill="url(#w-sky)"/><path d="M27 3c-3.500 7-5 14-5.200 22.500H27c-.2 7 .4 13 2 19.500h16V3z" fill="#eaf4ff"/></g><path d="M27 3c-3.500 7-5 14-5.200 22.500H27c-.2 7 .4 13 2 19.500" fill="none" stroke="#12395f" stroke-width="1.700"/><path d="M14 15.500v4M34 15.500v4M11.500 30.500c6.500 6.300 18.500 6.300 25 0" fill="none" stroke="#12395f" stroke-width="2.300" stroke-linecap="round"/>`),
    settings: mac("#c9ced6", gear(24, 24, 17, "#5d646f", "#c9ced6") + `<circle cx="24" cy="24" r="10.500" fill="none" stroke="#c9ced6" stroke-width="1.800"/><path d="M24 24V13M24 24l9.500 5.500M24 24l-9.500 5.500" stroke="#5d646f" stroke-width="2.200"/>`),
    store: mac("sky", `<path d="M26.200 12L15.500 32M21.800 12l10.700 20M11.500 27.500h14M31 27.500h5.500" fill="none" stroke="#fff" stroke-width="3.300" stroke-linecap="round"/>`),
    notes: mac("#fdfcf7", `<path d="M3 17V13.500A10.500 10.500 0 0113.500 3h21A10.500 10.500 0 0145 13.500V17z" fill="url(#w-gold)"/><path d="M3 18.500h42" stroke="#c9bfa0" stroke-width="1.200" stroke-dasharray="1.500 1.800"/><path d="M10 25.500h28M10 31h28M10 36.500h18" stroke="#cfccc2" stroke-width="1.700"/>`),
    calc: mac("#2c2c2e", `<rect x="10.500" y="9" width="27" height="8" rx="2" fill="#8e8e93"/>${keys("#d1d1d6", "#ff9f0a")}`),
    term: mac("#1c1c1e", `<rect x="5" y="5" width="38" height="38" rx="8.500" fill="none" stroke="#8e8e93" stroke-width="1.200"/><path d="M11.500 14l6 5-6 5M20.500 25.500h9" fill="none" stroke="#fff" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round"/>`),
    oterm: mac("#1c1c1e", `<rect x="5" y="5" width="38" height="38" rx="8.500" fill="none" stroke="#ff453a" stroke-width="1.200"/><path d="M11.500 14l6 5-6 5M20.500 25.500h9" fill="none" stroke="#ff453a" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round"/>`),
    acct: mac("#a4aab4", flip(.92, person)), chat: mac("green", `<path d="M24 11.500c-8.300 0-14.500 5-14.500 11.500 0 4 2.400 7.400 6 9.400-.2 1.900-1.200 3.600-2.600 4.800 3 0 5.700-1 7.600-2.900 1.100.2 2.300.3 3.500.3 8.300 0 14.500-5 14.500-11.600S32.300 11.500 24 11.500z" fill="#fff"/>`),
    bgs: mac("#fff", Object.entries({ "#ff9f0a": 0, "#ffd60a": 1, "#34c759": 2, "#30b0c7": 3, "#0a84ff": 4, "#8e5af2": 5, "#ff375f": 6, "#ff6b35": 7 }).map(([c, i]) => `<rect x="19.800" y="8" width="8.400" height="14.500" rx="4.200" fill="${c}" opacity=".82" transform="rotate(${i * 45} 24 24)"/>`).join("")),
    folder: FOLD("#2f95dc", "#6cc0f5"), trash: bin("#f1f4f7", "#98a3af"),
  }, page("#c3cad2", "#dfe4e9", 2.500), { file: "#98a3af", text: "#8b95a1", image: "#0a84ff", audio: "#ff375f", video: "#8e5af2", html: "#0a84ff" }, 1.7);

  const mint = (c, x) => svg(`<rect x="3" y="4" width="42" height="42" rx="8" fill="#000" opacity=".22"/><rect x="3" y="3" width="42" height="42" rx="8" fill="${GR[c] ? `url(#w-${c})` : c}"/><path d="M3 36v1a8 8 0 008 8h26a8 8 0 008-8v-1a8 8 0 01-8 8H11a8 8 0 01-8-8z" fill="#000" opacity=".2"/><path d="M3 12v-1a8 8 0 018-8h26a8 8 0 018 8v1a8 8 0 00-8-8H11a8 8 0 00-8 8z" fill="#fff" opacity=".4"/>${x}`), mintG = x => flip(.92, x);
  const LEAF = `<path d="M12 12v15.500A7.500 7.500 0 0019.500 35h10a7 7 0 007-7v-6.500a4.300 4.300 0 00-8.600 0V28m0-6.500a4.300 4.300 0 00-8.600 0V28" fill="none" stroke="#fff" stroke-width="3.600" stroke-linecap="round" stroke-linejoin="round"/>`, MF = ["#5b9a38", "#92c65a"];
  const mweb = svg(`<circle cx="24" cy="24" r="20.500" fill="url(#w-blue)"/><path d="M11 13c4-3.500 9-3 11 0s-1 5-3.500 6-2 5-5.500 5-6.500-1-8.500-2c.5-3.500 3-6.700 6.500-9zM27 21c4-3 10-2 13 1s3.500 5 3 7-5 9-9 9-3-5-5-8-5-6-2-9zM16 30c4-1 7 2 6 5s-3 5-5 5-4-9-1-10z" fill="#92c65a"/><circle cx="24" cy="24" r="20" fill="none" stroke="#fff" stroke-opacity=".35"/>`);
  set("mint", mint, mintG, {
    start: svg(`<circle cx="24" cy="24" r="21" fill="url(#w-green)"/><circle cx="24" cy="24" r="20.300" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="1.400"/>${LEAF}`), web: mweb, proxy: mweb,
    files: FOLD(MF[0], MF[1], `<path d="M15 34v-6.500l9-6.500 9 6.500V34h-6v-5h-6v5z" fill="#fff" opacity=".92"/>`), folder: FOLD(...MF),
    settings: mint("#4a4f55", `<path d="M11 15.500h26M11 24h26M11 32.500h26" stroke="#fff" stroke-opacity=".45" stroke-width="2.600" stroke-linecap="round"/><g fill="#92c65a" stroke="#fff" stroke-width="1.400"><circle cx="30" cy="15.500" r="4"/><circle cx="18" cy="24" r="4"/><circle cx="27" cy="32.500" r="4"/></g>`),
    store: mint("green", `<g fill="#fff"><rect x="11" y="11" width="11" height="11" rx="2.500"/><rect x="26" y="11" width="11" height="11" rx="2.500"/><rect x="11" y="26" width="11" height="11" rx="2.500"/></g><path d="M31.500 26v11M26.500 32.500l5 5 5-5" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`),
    term: mint("#33383d", `<path d="M11 15l6.500 6-6.500 6M21 28.500h10" fill="none" stroke="#92c65a" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`), oterm: mint("#33383d", `<path d="M11 15l6.500 6-6.500 6M21 28.500h10" fill="none" stroke="#ff5a4d" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`),
    notes: mint("gold", `<path d="M12 14h24M12 20.500h24M12 27h24M12 33.500h13" stroke="#6b4a00" stroke-opacity=".55" stroke-width="2.200" stroke-linecap="round"/>`), calc: mint("#e8ebe6", `<rect x="10.500" y="8.500" width="27" height="8.500" rx="2" fill="#5b9a38"/>${keys("#7b8288", "#5b9a38")}`),
    acct: mint("teal", flip(.9, person)), trash: bin("#dfe3de", "#6d756c", `<path d="M24 21c5 3 5 9 0 13-5-4-5-10 0-13z" fill="#5b9a38"/>`),
  }, page("#a9b3a4", "#d8e4cf", 2), { file: "#8c9688", text: "#6d756c", image: "#3f8f3a", audio: "#e07b1a", video: "#b8417f", html: "#2f7fd0" }, 1.8);

  const flat = { blue: "#1a73e8", sky: "#4285f4", teal: "#129eaf", green: "#1e8e3e", orange: "#e8710a", coral: "#d9654a", red: "#d93025", pink: "#d01884", violet: "#8430ce", slate: "#5f6368", ink: "#202124", night: "#3c1518", gold: "#f9ab00", navy: "#185abc" };
  const cr = (c, x) => svg(`<circle cx="24" cy="24" r="21.500" fill="${flat[c] || c}"/>${x}`), crG = x => flip(.82, x);
  const ball = (() => { const a = 10, R1 = 21.500, q = Math.sqrt(R1 * R1 - a * a), at = t => { const s = Math.sin(t * Math.PI / 180), c = Math.cos(t * Math.PI / 180); return [[24 + a * c, 24 + a * s], [24 + a * c - s * q, 24 + a * s + c * q]].map(p => p.map(v => v.toFixed(2)).join(" ")); };
    const P = [at(150), at(-90), at(30)], seg = (i, c) => { const [p, t] = P[i], [p2, t2] = P[(i + 1) % 3]; return `<path d="M${p}L${t}A${R1} ${R1} 0 0 1 ${t2}L${p2}L24 24z" fill="${c}"/>`; };
    return svg(seg(0, "#ea4335") + seg(1, "#fbbc04") + seg(2, "#34a853") + `<circle cx="24" cy="24" r="10.200" fill="#fff"/><circle cx="24" cy="24" r="8" fill="#4285f4"/>`); })();
  set("chromeos", cr, crG, {
    start: svg(`<circle cx="24" cy="24" r="14" fill="none" stroke="currentColor" stroke-width="5.500"/>`), web: ball, proxy: ball,
    files: cr("blue", `<path d="M12 17a2.500 2.500 0 012.500-2.500h6.200l3 3h9.800A2.500 2.500 0 0136 20v11.500a2.500 2.500 0 01-2.500 2.500h-19a2.500 2.500 0 01-2.500-2.500z" fill="#fff"/>`), folder: FOLD("#5f6368", "#8b9197"),
    settings: cr("#5f6368", gear(24, 24, 13, "#fff", "#5f6368")), store: cr("#fff", `<path d="M16 11.500v25l12.500-12.500z" fill="#4285f4"/><path d="M16 11.500L28.500 24l4.500-4.300z" fill="#34a853"/><path d="M16 36.500L28.500 24l4.500 4.300z" fill="#ea4335"/><path d="M28.500 24l4.500-4.300 5 3a1.500 1.500 0 010 2.600l-5 3z" fill="#fbbc04"/><circle cx="24" cy="24" r="21" fill="none" stroke="#0000001f"/>`),
    notes: cr("gold", `<path d="M24 11.500a8.500 8.500 0 00-5 15.400V30h10v-3.100a8.500 8.500 0 00-5-15.400zM19.500 32.500h9v2a2 2 0 01-2 2h-5a2 2 0 01-2-2z" fill="#fff"/>`), calc: cr("#1a73e8", `<g stroke="#fff" stroke-width="2.700" stroke-linecap="round"><path d="M13.500 17.500h7M17 14v7M27.500 17.500h7M14.500 28.500l5 5M19.500 28.500l-5 5M27.500 29h7M27.500 33h7"/></g>`),
    term: cr("ink", `<path d="M14 17l6.500 6.500L14 30M24 31h10" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`), oterm: cr("ink", `<path d="M14 17l6.500 6.500L14 30M24 31h10" fill="none" stroke="#ff6b5e" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`),
    acct: cr("#8430ce", flip(.78, person)), chat: cr("green", `<path d="M13 15.500a2.500 2.500 0 012.500-2.500h17a2.500 2.500 0 012.500 2.500v12a2.500 2.500 0 01-2.500 2.500H19l-6 6z" fill="#fff"/>`), trash: bin("#fff", "#5f6368"),
  }, page("#bdc1c6", "#dadce0", 3), { file: "#80868b", text: "#1a73e8", image: "#d93025", audio: "#e8710a", video: "#d93025", html: "#1e8e3e" }, 2);

  const ub = (c, x) => svg(`<path d="M24 3c16 0 21 5 21 21s-5 21-21 21S3 40 3 24 8 3 24 3z" fill="${GR[c] ? `url(#w-${c})` : c}"/><path d="M24 3.700c15.500 0 20.300 4.800 20.300 20.300S39.500 44.300 24 44.300 3.700 39.500 3.700 24 8.500 3.700 24 3.700z" fill="none" stroke="#fff" stroke-opacity=".2" stroke-width="1.400"/>${x}`), ubG = x => flip(.86, x);
  const pals = [90, 210, 330].map(t => { const c = Math.cos(t * Math.PI / 180), s = Math.sin(t * Math.PI / 180); return `<circle cx="${(24 + c * 13.500).toFixed(1)}" cy="${(24 + s * 13.500).toFixed(1)}" r="4.600" fill="#fff" stroke="#e95420" stroke-width="2"/>`; }).join("");
  const uweb = ub("#2b2b2b", `<circle cx="24" cy="24" r="14.500" fill="url(#w-orange)"/><path d="M9.500 24h29M24 9.500c8 8 8 21 0 29M24 9.500c-8 8-8 21 0 29M12 16.500h24M12 31.500h24" fill="none" stroke="#fff" stroke-width="1.700" opacity=".9"/>`);
  set("ubuntu", ub, ubG, {
    start: svg(`<circle cx="24" cy="24" r="21" fill="#e95420"/><circle cx="24" cy="24" r="10.500" fill="none" stroke="#fff" stroke-width="4.200"/>${pals}`), web: uweb, proxy: uweb,
    files: ub("#4a4a4a", `<path d="M10.500 17a3 3 0 013-3h7l3 3h11a3 3 0 013 3v12a3 3 0 01-3 3h-21a3 3 0 01-3-3z" fill="#c7411a"/><path d="M10.500 21.500h27V32a3 3 0 01-3 3h-21a3 3 0 01-3-3z" fill="#f0764a"/>`), folder: FOLD("#77216f", "#e95420"),
    settings: ub("#5e5c64", gear(24, 24, 14.500, "#fff", "#5e5c64")), store: ub("#e95420", `<path d="M13 18h22l-1.500 17a2.500 2.500 0 01-2.500 2.200H17a2.500 2.500 0 01-2.500-2.200z" fill="#fff"/><path d="M18.500 20v-4.500a5.500 5.500 0 0111 0V20" fill="none" stroke="#fff" stroke-width="2.600"/><path d="M20 33l4-9.500 4 9.500M21.500 30h5" fill="none" stroke="#e95420" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/>`),
    term: ub("#300a24", `<path d="M12 15.500l6.500 6-6.500 6M21.500 29h10" fill="none" stroke="#fff" stroke-width="2.900" stroke-linecap="round" stroke-linejoin="round"/>`), oterm: ub("#300a24", `<path d="M12 15.500l6.500 6-6.500 6M21.500 29h10" fill="none" stroke="#ff6b4a" stroke-width="2.900" stroke-linecap="round" stroke-linejoin="round"/>`),
    notes: ub("#f6f5f4", `<path d="M13 15h22M13 21h22M13 27h22M13 33h12" stroke="#a9a5a1" stroke-width="2"/><path d="M27 34.500l1-4 9-9 3 3-9 9z" fill="#e95420"/>`), calc: ub("#3d3846", `<rect x="10.500" y="9.500" width="27" height="7.500" rx="2" fill="#deddda"/>${keys("#c0bfbc", "#e95420")}`),
    acct: ub("#77216f", flip(.88, person)), trash: bin("#deddda", "#5e5c64"),
  }, page("#b5b0ab", "#e4dfda", 2.500), { file: "#8a8580", text: "#77216f", image: "#1f8fe0", audio: "#e95420", video: "#a5247a", html: "#e95420" }, 1.8);

  // ---- four sets that belong to RatOS alone ----
  //   boxy: bevelled squares, flat colour   neon: glowing outlines on black   sketch: ink on paper with a splash of colour   bubble: scalloped sweets
  const ratHead = (c, w = 9) => `<g transform="translate(9 8.500) scale(.25)" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"><circle cx="30" cy="36" r="17"/><circle cx="90" cy="36" r="17"/><path d="M28 62C28 44 42 34 60 34s32 10 32 28c0 16-10 28-24 34l-8 5-8-5C38 90 28 78 28 62z"/></g>`;
  const GL = { web: `<circle cx="24" cy="24" r="13.500" ${L}/><path d="M10.500 24h27M24 10.500c7.500 8 7.500 19 0 27M24 10.500c-7.500 8-7.500 19 0 27" ${L}/>`, files: `<path d="M10 16a3 3 0 013-3h7l3.500 4H35a3 3 0 013 3v12a3 3 0 01-3 3H13a3 3 0 01-3-3z" ${L}/><path d="M10 22.500h28" ${L}/>`, set: `<path d="M11 16h26M11 24h26M11 32h26" ${L}/><g fill="#fff"><circle cx="30" cy="16" r="4.300"/><circle cx="18" cy="24" r="4.300"/><circle cx="28" cy="32" r="4.300"/></g>`, term: `<path d="M12 16l8 8-8 8M24 33h11" ${L}/>` };
  // line sets draw every glyph in one colour and cut its details out of it, apart from the few accents that carry meaning
  const line1 = (x, c, cut) => x.includes("#fff") ? x.replace(/#(?!fff|5cf0e4|ff5243)[0-9a-f]{6}/g, cut).replace(/#fff/g, c) : x;
  const four = (tile, glyph) => ({ start: tile("start", ratHead("#fff", 10)), web: tile("sky", glyph(GL.web)), proxy: tile("sky", glyph(GL.web)), files: tile("gold", glyph(GL.files)), settings: tile("slate", glyph(GL.set)), term: tile("ink", glyph(GL.term)) });

  const BX = { blue: "#2f62b5", sky: "#2787b0", teal: "#1f8577", green: "#3f8a3a", orange: "#c8651b", coral: "#bd5a42", red: "#b8322f", pink: "#b0427f", violet: "#6a4fa8", slate: "#65707b", ink: "#2b3238", night: "#3b1c20", gold: "#b98a12", navy: "#2c4a80", start: "#3f8a3a" };
  const bx = (c, x) => svg(`<path d="M3 3h42v42H3z" fill="${BX[c] || c}"/><path d="M3 45V3h42l-3 3H6v36z" fill="#fff" opacity=".5"/><path d="M45 3v42H3l3-3h36V6z" fill="#000" opacity=".38"/><path d="M2.500 2.500h43v43h-43z" fill="none" stroke="#14181b"/>${x}`), bxG = x => flip(.86, x.replace(/stroke-linecap="round" stroke-linejoin="round"/g, 'stroke-linecap="square" stroke-linejoin="miter"'));
  const boxFold = `<path d="M4 10h15l4 4.500h21V41H4z" fill="#e3b341"/><path d="M4 18h40v23H4z" fill="#f6d36b"/><path d="M4 41V18h40l-1.500 1.500h-37v20z" fill="#fff" opacity=".6"/><path d="M4 10h15l4 4.500h21V41H4z" fill="none" stroke="#4d3a08" stroke-width="1.400"/>`;
  set("boxy", bx, bxG, { ...four(bx, bxG), folder: svg(boxFold), files: svg(boxFold + `<path d="M14 25h20v11H14z" fill="#fff" stroke="#4d3a08" stroke-width="1.400"/><path d="M17 29h14M17 32.500h9" stroke="#65707b" stroke-width="1.600"/>`), trash: bin("#d3d7da", "#3f474e") }, page("#4a5259", "#c9ced2", 0), { file: "#65707b", text: "#2f62b5", image: "#1f8577", audio: "#c8651b", video: "#b0427f", html: "#3f8a3a" }, 2);

  const NE = { blue: "#5aa2ff", sky: "#4fe3ff", teal: "#3dffc8", green: "#8dff5c", orange: "#ffae42", coral: "#ff8a6b", red: "#ff5470", pink: "#ff6bd6", violet: "#b98bff", slate: "#a9bbdd", ink: "#4fe3ff", night: "#ff5470", gold: "#ffe066", navy: "#7f9dff", start: "#ff6bd6" };
  const ne = (c, x) => { const k = NE[c] || c; return svg(`<rect x="4" y="4" width="40" height="40" rx="11" fill="#0b0a1c"/><rect x="4" y="4" width="40" height="40" rx="11" fill="${k}" opacity=".13"/><rect x="4" y="4" width="40" height="40" rx="11" fill="none" stroke="${k}" stroke-opacity=".28" stroke-width="5"/><rect x="4" y="4" width="40" height="40" rx="11" fill="none" stroke="${k}" stroke-width="1.700"/>${line1(x, k, "#0b0a1c")}`); }, neG = x => flip(.84, x);
  const neFold = c => svg(`<path d="M5 14a4 4 0 014-4h9l4.500 4.500H39a4 4 0 014 4V35a4 4 0 01-4 4H9a4 4 0 01-4-4z" fill="#0b0a1c" stroke="${c}" stroke-opacity=".28" stroke-width="5"/><path d="M5 14a4 4 0 014-4h9l4.500 4.500H39a4 4 0 014 4V35a4 4 0 01-4 4H9a4 4 0 01-4-4z" fill="${c}" fill-opacity=".16" stroke="${c}" stroke-width="1.800"/><path d="M5 21h38" stroke="${c}" stroke-width="1.800"/>`);
  set("neon", ne, neG, { ...four(ne, neG), folder: neFold("#b98bff"), trash: bin("#15132e", "#a9bbdd") }, (c, x) => svg(`<path d="M12 4h17l10 10v27a3 3 0 01-3 3H12a3 3 0 01-3-3V7a3 3 0 013-3z" fill="#100e26" stroke="${c}" stroke-width="1.800"/><path d="M29 4v10h10" fill="none" stroke="${c}" stroke-width="1.800"/>${x.replace(/COL/g, c)}`), { file: "#a9bbdd", text: "#5aa2ff", image: "#3dffc8", audio: "#ffae42", video: "#ff6bd6", html: "#8dff5c" }, 1.7);

  const INK = "#2f2a26", PA = { blue: "#9fc3e8", sky: "#a8dce8", teal: "#9ed8c4", green: "#b9da94", orange: "#f8c07c", coral: "#f3ab93", red: "#f09a91", pink: "#f0b0cc", violet: "#c9b8ec", slate: "#c8ccd0", ink: "#d9d2c4", night: "#e8b9ae", gold: "#f7da7c", navy: "#a9b8e0", start: "#b9da94" };
  const EDGE = "M7 6.500C16 4.800 31 5.600 41 5.400c2 .1 2.600 1.300 2.700 3 .6 10 .2 22-.4 32-.2 1.900-1.300 2.700-3 2.800-10 .7-22 .5-32.500-.1-2-.2-2.900-1.300-3-3C4.200 30 4.400 18 5 9c.1-1.500.8-2.300 2-2.500z";
  const pa = (c, x) => svg(`<path d="${EDGE}" fill="#fffaf0"/><path d="M10 13c8-5 24-4 28 3s3 18-4 22-22 3-25-5-5-16 1-20z" fill="${PA[c] || c}"/><path d="${EDGE}" fill="none" stroke="${INK}" stroke-width="1.900"/>${line1(x, INK, "#fffaf0")}`), paG = x => flip(.84, x.replace(/stroke-width="3"/g, 'stroke-width="2.700"'));
  const paFold = c => svg(`<path d="M5 12.500c0-2 1-3 3-3.100 4-.2 7-.1 10 .1 2 1.500 3 3 5 4.600 6 .1 12-.2 18 .2 2 .1 2.700 1.200 2.800 3 .3 7 .2 14-.2 20.500-.1 2-1.200 3-3 3.100-11 .4-22 .4-32.500-.1-2-.1-3-1.200-3.100-3C4.600 29 4.700 21 5 12.500z" fill="${c}" stroke="${INK}" stroke-width="1.900" stroke-linejoin="round"/><path d="M5 20.500c13-.8 26-.3 38.700-.4" fill="none" stroke="${INK}" stroke-width="1.900"/>`);
  set("sketch", pa, paG, { ...four(pa, paG), folder: paFold("#f7da7c"), trash: bin("#fffaf0", INK) }, page(INK, "#e9dfca", 1), { file: "#6b6259", text: "#3b6ea5", image: "#2f7d66", audio: "#b8611a", video: "#a8437a", html: "#4f7f2a" }, 1.6);

  const BU = { blue: ["#8fc4ff", "#4a86ea"], sky: ["#8fe3ff", "#3aa3dc"], teal: ["#86e8cd", "#2aa587"], green: ["#b6e88a", "#5aa83f"], orange: ["#ffc98a", "#ee8536"], coral: ["#ffb8a3", "#e8745a"], red: ["#ff9ea6", "#e14c62"], pink: ["#ffb0da", "#e0579f"], violet: ["#d0b8ff", "#8b65e0"], slate: ["#bac6da", "#75849f"], ink: ["#8d8fb8", "#4b4d7a"], night: ["#8a5a78", "#4a2844"], gold: ["#ffe08a", "#e5a01f"], navy: ["#a3b5f5", "#5468c8"], start: ["#ffb0da", "#e0579f"] };
  const SCAL = (() => { let p = ""; for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, at = q => `${(24 + Math.cos(q) * 18.500).toFixed(2)} ${(24 + Math.sin(q) * 18.500).toFixed(2)}`; p += (i ? "" : "M" + at(a - Math.PI / 10)) + `A6 6 0 01${at(a + Math.PI / 10)}`; } return p + "z"; })();
  const bu = (c, x) => { const [a, b] = BU[c] || [c, c]; return svg(`<defs><linearGradient id="bu%U%" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><path d="${SCAL}" fill="url(#bu%U%)"/><ellipse cx="17" cy="10.500" rx="7" ry="3" fill="#fff" opacity=".55" transform="rotate(-24 17 10.500)"/>${x}`); }, buG = x => flip(.76, x.replace(/stroke-width="3"/g, 'stroke-width="3.700"'));
  set("bubble", bu, buG, { ...four(bu, buG), folder: FOLD("#e0579f", "#ff9fce"), trash: bin("#fff", "#b87aa0") }, page("#e3b7d0", "#ffd9ec", 5), { file: "#a287a0", text: "#8b65e0", image: "#2aa587", audio: "#ee8536", video: "#e0579f", html: "#4a86ea" }, 2.3);

  for (const t in ICOS) { // battery fills up with the real charge
    ICOS[t]["s-batt"] = `<svg viewBox="0 0 26 24" aria-hidden="true"><rect x="1.500" y="7" width="20" height="10" rx="${t === "win11" ? 1.500 : 3.200}" fill="none" stroke="currentColor" stroke-width="${t === "win11" ? 1.300 : 1.700}"/><rect x="3.500" y="9" width="16" height="6" rx="1" fill="currentColor" style="transform:scaleX(var(--batt,1));transform-origin:3.500px 0"/><rect x="23" y="10" width="1.800" height="4" rx=".8" fill="currentColor"/></svg>`;
    ICOS[t].gta6 = svg(`<defs><clipPath id="g6%U%">${{ ratos: '<rect width="48" height="48" rx="13"/>', win11: '<rect x="3" y="3" width="42" height="42" rx="7"/>', mac: '<rect x="3" y="3" width="42" height="42" rx="10.500"/>', mint: '<rect x="3" y="3" width="42" height="42" rx="8"/>', chromeos: '<circle cx="24" cy="24" r="21.500"/>', ubuntu: '<path d="M24 3c16 0 21 5 21 21s-5 21-21 21S3 40 3 24 8 3 24 3z"/>', boxy: '<path d="M3 3h42v42H3z"/>', neon: '<rect x="4" y="4" width="40" height="40" rx="11"/>', sketch: `<path d="${EDGE}"/>`, bubble: `<path d="${SCAL}"/>` }[t]}</clipPath></defs><image href="/shell/gta6.png" width="48" height="48" preserveAspectRatio="xMidYMid slice" clip-path="url(#g6%U%)"/>`);
  }
})();

const hasIcon = id => id in OWN || id in ICOS.ratos;
// the bare drawing for one icon in the current theme. %U% makes ids inside a picture unique, so two copies never share a gradient
const iconArt = id => { icoN++; return (OWN[id] || ICOS[icoTheme][id] || ICOS[icoTheme].app).replace(/%U%/g, icoN); };
const icFill = s => { icoN++; return s.replace(/%U%/g, icoN); }; // for a picture that is shown once, like the preview in the app maker
const ICX = { yt2: "yt" };
const icoOf = id => hasIcon(id) ? id : ICX[id] || (/^(play|cat):/.test(id) ? "games" : "app");
const ico = id => `<span class="ico" data-ico="${String(id).replace(/[^\w:. -]/g, "")}">${iconArt(id)}</span>`;
const si = n => ico("s-" + n);
const IC = new Proxy(OWN, { get: (t, k) => typeof k === "string" ? ico(k) : undefined });
function repaintIcons(theme) {
  icoTheme = ICOS[theme] ? theme : "ratos";
  document.querySelectorAll("[data-ico]").forEach(e => { e.innerHTML = iconArt(e.dataset.ico); });
}
