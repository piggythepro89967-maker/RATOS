// UNO tables online. Plain module (never listens on a port); server.js calls handle() before the proxy.
// Tables live in memory. The server deals, checks every move with shell/unocore.js and sends each browser only its own cards.
const crypto = require("crypto"), U = require("./shell/unocore"), accounts = require("./accounts");
const tables = new Map(), TURN = +process.env.UNO_TURN_MS || 30e3, BOT = +process.env.UNO_BOT_MS || 1300, GONE = +process.env.UNO_GONE_MS || 45e3, NAMES = ["Biscuit", "Pepper", "Waffles", "Gizmo", "Mochi", "Noodle"], EMO = ["😂", "😎", "😭", "😡", "👏", "🐀"];
const send = (res, code, o) => { res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store" }); res.end(JSON.stringify(o)); };
const fail = (m, code) => Object.assign(new Error(m), { code: code || 400 });
const body = req => new Promise((ok, no) => { let b = ""; req.on("data", d => { b += d; if (b.length > 2048) { no(fail("too big", 413)); req.destroy(); } }); req.on("end", () => { try { const j = JSON.parse(b || "{}"); ok(j && typeof j === "object" ? j : {}); } catch (_) { no(fail("bad json")); } }); req.on("error", no); });
const code = () => { const A = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; let c; do c = Array.from(crypto.randomBytes(5), x => A[x % A.length]).join(""); while ([...tables.values()].some(t => t.code === c)); return c; };
const rnd = () => crypto.randomInt(2 ** 32) / 2 ** 32, seatOf = (t, k) => t.seats.findIndex(s => s.key === k), people = t => t.seats.filter(s => s.key);
function wake(t) { t.v++; for (const f of [...t.wait]) f(); }
function close(t) { clearTimeout(t.timer); tables.delete(t.id); wake(t); }
const show = (t, k) => { const i = seatOf(t, k); return { id: t.id, v: t.v, code: t.code, pub: t.pub, size: t.size, stack: t.stack, host: seatOf(t, t.host) === i, you: i, seats: t.seats.map(s => ({ n: s.name, bot: !s.key, away: !!s.key && s.miss > 1, wins: s.wins })), emo: t.emo.filter(e => Date.now() - e.at < 4000), left: t.g && t.g.win === null ? Math.max(0, t.due - Date.now()) : 0, turn: TURN, g: t.g ? U.view(t.g, i) : null }; };
function plan(t) { // who moves next, and what happens if they don't
  clearTimeout(t.timer); const g = t.g; if (!g || g.win !== null) return; const s = t.seats[g.t], auto = !s.key || s.miss > 1, ms = auto ? BOT * (.7 + Math.random() * .7) : TURN; t.due = Date.now() + ms;
  t.timer = setTimeout(() => { try {
    const i = g.t; if (g.risk !== null && g.risk !== i && !s.key && Math.random() < .55) { U.act(g, i, "catch"); wake(t); return plan(t); }
    if (auto) { const m = U.bot(g, i, .8); if (m[0] === "play" && g.hands[i].length === 2 && Math.random() < .85) U.act(g, i, "uno"); U.act(g, i, ...m); }
    else { s.miss++; if (g.drew === null) U.act(g, i, "draw"); if (g.win === null && g.t === i && g.drew !== null) U.act(g, i, "pass"); }
    done(t); } catch (e) { console.error("uno:", e.message); } }, ms); t.timer.unref();
}
function done(t) { if (t.g.win !== null && !t.g.counted) { t.g.counted = true; t.seats[t.g.win].wins++; t.at = Date.now(); } wake(t); plan(t); }
function deal(t) { while (t.seats.length < 2) addBot(t); t.g = U.start(t.seats.length, { stack: t.stack, rnd }); t.at = Date.now(); wake(t); plan(t); }
function addBot(t) { const n = NAMES.find(x => !t.seats.some(s => s.name === x + " (bot)")) || "Rat"; t.seats.push({ key: null, name: n + " (bot)", wins: 0, miss: 0, seen: 0 }); }
function leave(t, k) { // during a round a bot takes the chair, so nobody else's game is spoiled
  const i = seatOf(t, k); if (i < 0) return; if (t.g && t.g.win === null) { t.seats[i].key = null; t.seats[i].name += " (bot)"; } else { t.seats.splice(i, 1); t.g = null; } if (!people(t).length) return close(t); if (t.host === k) t.host = people(t)[0].key; wake(t); plan(t);
}
async function route(req, res, act, url) {
  const s = await accounts.session(req); if (!s) return send(res, 401, { error: "Sign in to RatOS first (Account app) to play online" }); const key = s.key, GET = req.method === "GET", now = Date.now(), mine = [...tables.values()].find(t => seatOf(t, key) >= 0);
  if (GET && act === "lobby") return send(res, 200, { mine: mine ? mine.id : null, open: [...tables.values()].filter(t => t.pub && !(t.g && t.g.win === null) && t.seats.length < t.size).slice(0, 30).map(t => ({ id: t.id, host: (t.seats[seatOf(t, t.host)] || {}).name, n: t.seats.length, size: t.size, stack: t.stack })) });
  const table = id => { const t = tables.get(String(id || "")); if (!t || seatOf(t, key) < 0) throw fail("That table is closed", 404); const p = t.seats[seatOf(t, key)]; p.seen = now; return t; };
  if (GET && act === "table") {
    const t = table(url.searchParams.get("id")), v = +url.searchParams.get("v") || 0; if (t.v > v) return send(res, 200, show(t, key)); let over = false; const end = () => { if (over) return; over = true; clearTimeout(h); t.wait.delete(end); if (seatOf(t, key) < 0 || !tables.has(t.id)) return send(res, 404, { error: "That table is closed" }); t.seats[seatOf(t, key)].seen = Date.now(); send(res, 200, show(t, key)); }, h = setTimeout(end, 15e3); t.wait.add(end); req.on("close", () => { over = true; clearTimeout(h); t.wait.delete(end); }); return;
  }
  if (GET || req.method !== "POST") return send(res, 405, { error: "Use POST" }); const b = await body(req);
  if (act === "make" || act === "join") {
    if (mine) leave(mine, key); const me = { key, name: await accounts.nameOf(key), wins: 0, miss: 0, seen: now }; let t;
    if (act === "make") { if (tables.size >= 200) throw fail("All tables are taken, try again soon", 503); t = { id: crypto.randomBytes(8).toString("hex"), code: code(), pub: b.pub === true, size: Math.max(2, Math.min(6, Math.round(+b.size) || 4)), stack: b.stack === true, host: key, seats: [me], g: null, v: 1, wait: new Set(), emo: [], at: now, timer: 0, due: 0 }; tables.set(t.id, t); }
    else { const c = String(b.code || "").trim().toUpperCase(); if (c) { me.tries = (tries.get(key) || []).filter(x => now - x < 6e4); if (me.tries.length > 12) throw fail("Too many tries, wait a minute", 429); tries.set(key, [...me.tries, now]); delete me.tries; } t = c ? [...tables.values()].find(x => x.code === c) : tables.get(String(b.id || "")); if (!t || !c && !t.pub) throw fail("There's no table with that code", 404); if (t.g && t.g.win === null) throw fail("That round already started. Try again when it's over."); if (t.seats.length >= t.size) { const i = t.seats.findIndex(x => !x.key); if (i < 0) throw fail("That table is full"); t.seats.splice(i, 1); } t.g = null; t.seats.push(me); wake(t); }
    return send(res, 200, show(t, key));
  }
  const t = table(b.id), i = seatOf(t, key);
  if (act === "leave") { leave(t, key); return send(res, 200, { ok: true }); }
  if (act === "bot" || act === "unbot" || act === "start") { if (t.host !== key) throw fail("Only the person who made the table can do that", 403); if (t.g && t.g.win === null) throw fail("The round already started", 409); t.g = act === "start" ? t.g : null; if (act === "bot") { if (t.seats.length >= t.size) throw fail("The table is full"); addBot(t); wake(t); } else if (act === "unbot") { const n = t.seats.map(x => !x.key).lastIndexOf(true); if (n >= 0) t.seats.splice(n, 1); wake(t); } else deal(t); return send(res, 200, show(t, key)); }
  if (act === "emo") { if (!EMO.includes(b.x)) throw fail("Unknown"); if (t.emo.some(e => e.i === i && now - e.at < 1500)) throw fail("Slow down a little", 429); t.emo = [...t.emo.filter(e => now - e.at < 4000), { i, x: b.x, at: now }]; wake(t); return send(res, 200, { ok: true }); }
  if (act === "move") { if (!t.g) throw fail("The round hasn't started", 409); const was = t.g.t, r = t.g.risk; try { U.act(t.g, i, String(b.a), { c: b.c, col: b.col }); } catch (e) { throw e.rule ? fail(e.message, 409) : e; } t.seats[i].miss = 0; if (t.g.win === null && t.g.t === was && t.g.drew === null && (b.a === "uno" || b.a === "catch")) wake(t); else done(t); return send(res, 200, show(t, key)); }
  send(res, 404, { error: "Not found" });
}
const tries = new Map();
function handle(req, res) { const url = new URL(req.url, "http://x"); if (!url.pathname.startsWith("/api/uno/")) return false; route(req, res, url.pathname.slice(9), url).catch(e => { const c = typeof e.code === "number" ? e.code : 500; if (c === 500) console.error("uno:", e.message); if (!res.headersSent) send(res, c, { error: c === 500 ? "Something went wrong, try again" : e.message }); }); return true; }
setInterval(() => { const now = Date.now(); if (tries.size > 2000) tries.clear(); for (const t of [...tables.values()]) { for (const s of people(t)) if (now - s.seen > GONE) leave(t, s.key); if (tables.has(t.id) && now - t.at > 36e5) close(t); } }, Math.min(GONE / 2, 15e3)).unref();
module.exports = { handle };
