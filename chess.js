// RatChess online play. Plain module (never listens on a port); server.js calls handle() before the proxy.
// Games live in memory. Each player's browser also keeps a sealed copy (save) that only this server can read or make,
// so a game goes on after the server restarts. The server checks every move with chesscore.js,
// keeps the clocks, and hands the browsers the position. Only signed-in, un-banned RatOS accounts can play.
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const RC = require("./chesscore"), accounts = require("./accounts");

const games = new Map(), seeks = new Map(), waiters = new Map(), opened = new Map(); // opened: user -> game their seek just turned into
const BASES = [0, 60, 180, 300, 600, 900, 1800].concat(process.env.CHESS_TEST ? [1] : []), INCS = [0, 2, 3, 5, 10];
const rid = () => crypto.randomBytes(5).toString("hex");
const send = (res, code, obj) => { res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store" }); res.end(JSON.stringify(obj)); };
const fail = (msg, code) => Object.assign(new Error(msg), { code });
const st = e => typeof e.code === "number" ? e.code : 500;
const readBody = req => new Promise((ok, no) => { let b = ""; req.on("data", c => { b += c; if (b.length > 65536) { no(fail("too big", 413)); req.destroy(); } }); req.on("end", () => { try { ok(JSON.parse(b || "{}")); } catch (_) { no(fail("bad json", 400)); } }); req.on("error", no); });

// ---- clocks ----
const running = g => g.result || !g.base || g.since === null ? null : g.st.t;
const remaining = (g, c, now) => Math.max(0, g.clock[c] - (running(g) === c ? now - g.since : 0));
function wake(g) { g.v++; for (const f of [...(waiters.get(g.id) || [])]) f(); }
function end(g, res, why) { g.result = { res, why }; g.since = null; g.draw = null; clearTimeout(g.timer); g.endedAt = Date.now(); wake(g); }
function tick(g) { // has the side to move run out of time?
  const c = running(g); if (!c || remaining(g, c, Date.now()) > 0) return;
  const other = c === "w" ? "b" : "w"; g.clock[c] = 0;
  RC.canMate(g.st.b, other) ? end(g, other === "w" ? "1-0" : "0-1", "timeout") : end(g, "1/2-1/2", "timeout vs insufficient material");
}
function schedule(g) { clearTimeout(g.timer); const c = running(g); if (c) g.timer = setTimeout(() => tick(g), remaining(g, c, Date.now()) + 40); }

// ---- games ----
function newGame(a, b, base, inc, aWhite) {
  const [w, k] = (aWhite === undefined ? Math.random() < .5 : aWhite) ? [a, b] : [b, a];
  const g = { id: rid(), w: { key: w.key, name: w.name }, b: { key: k.key, name: k.name }, base, inc, clock: { w: base * 1000, b: base * 1000 }, since: null, st: RC.load(RC.START), moves: [], last: null, v: 1, result: null, draw: null, chat: [], rematch: null, at: Date.now(), lastChat: {} };
  games.set(g.id, g); return g;
}
// ---- the sealed copy: everything needed to put a game back. Browsers can't read or change it ----
const gone = new Map(), KEEP = 2592e5; // gone: finished games that were tidied away, so an old copy can't bring them back
const pack = (g, now) => accounts.seal(JSON.stringify({ t: "chess", id: g.id, w: g.w, b: g.b, base: g.base, inc: g.inc, clock: { w: remaining(g, "w", now), b: remaining(g, "b", now) }, u: g.moves.map(m => m.u), v: g.v, result: g.result, draw: g.draw, chat: g.chat.slice(-40), rematch: g.rematch, at: g.at }));
function restore(save, key) {
  let d; try { d = JSON.parse(accounts.unseal(String(save || ""))); } catch (_) {}
  if (!d || d.t !== "chess" || (d.w.key !== key && d.b.key !== key) || gone.has(d.id) || Date.now() - d.at > KEEP) return null;
  const old = games.get(d.id); if (old && (old.result || old.moves.length > d.u.length || (old.moves.length === d.u.length && !d.result))) return old; // the server's own copy is at least as new
  const g = { id: d.id, w: d.w, b: d.b, base: d.base, inc: d.inc, clock: d.clock, since: null, st: RC.load(RC.START), moves: [], last: null, v: Math.max(d.v, old ? old.v : 0) + 1000, result: d.result, draw: d.draw, chat: d.chat, rematch: d.rematch, at: d.at, lastChat: {} };
  for (const u of d.u) { const m = RC.find(g.st, RC.sqIdx(u.slice(0, 2)), RC.sqIdx(u.slice(2, 4)), u[4] || "q"); if (!m) return null; g.moves.push({ s: RC.san(g.st, m), u }); g.st = RC.make(g.st, m, true); g.last = { f: RC.sqName(m.f), t: RC.sqName(m.t) }; }
  if (g.result) g.endedAt = Date.now(); else if (g.base && g.moves.length >= 2) g.since = Date.now(); // the time the server was away isn't counted
  if (old) clearTimeout(old.timer); games.set(g.id, g); schedule(g); wake(g); return g;
}
const sideOf = (g, key) => g.w.key === key ? "w" : g.b.key === key ? "b" : null;
function view(g, key) {
  tick(g); const now = Date.now();
  return { id: g.id, v: g.v, fen: RC.fen(g.st), turn: g.st.t, you: sideOf(g, key), w: g.w.name, b: g.b.name, moves: g.moves, last: g.last, base: g.base, inc: g.inc,
    clock: { w: remaining(g, "w", now), b: remaining(g, "b", now), run: running(g), at: now }, result: g.result, draw: g.draw, chat: g.chat.slice(-40), rematch: g.rematch, save: pack(g, now) };
}
const SQ = /^[a-h][1-8]$/;
function doMove(g, side, b) {
  if (g.result) throw fail("This game is over", 409); tick(g); if (g.result) throw fail("You ran out of time", 409);
  if (g.st.t !== side) throw fail("It's not your turn", 409);
  if (!SQ.test(String(b.from)) || !SQ.test(String(b.to))) throw fail("Bad move", 400);
  const m = RC.find(g.st, RC.sqIdx(b.from), RC.sqIdx(b.to), "qrbn".includes(b.promo) ? b.promo : "q"); if (!m) throw fail("That move isn't legal", 400);
  const now = Date.now(); if (g.base && g.moves.length >= 2) g.clock[side] += g.inc * 1000 - (now - g.since);
  const text = RC.san(g.st, m); g.st = RC.make(g.st, m, true);
  g.moves.push({ s: text, u: RC.uci(m) }); g.last = { f: RC.sqName(m.f), t: RC.sqName(m.t) }; g.since = g.base && g.moves.length >= 2 ? now : null; g.draw = null;
  const s = RC.status(g.st); if (s.over) end(g, s.res, s.why); else { schedule(g); wake(g); }
}

// ---- Mittens' voice (Fish Audio). The key is stored encrypted on the server and never sent to a browser. ----
const FISH = (process.env.FISH_API || "https://api.fish.audio").replace(/\/+$/, ""), DAILY = +process.env.FISH_DAILY_LIMIT || 1500, PER_USER = 40;
const ttsCache = new Map(), spoke = new Map(); let dayKey = "", dayCount = 0;
async function voiceCfg() { const c = await accounts.getConf("fish"), key = c && accounts.unseal(c.key); return key ? { key, voiceId: c.voiceId || "", model: c.model || "s3-pro", voices: c.voices || [] } : null; }
async function speak(res, s, text, pick) {
  const cfg = await voiceCfg(); if (!cfg) throw fail("Mittens' voice isn't set up", 503);
  text = String(text || "").replace(/[\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 240); if (!text) throw fail("Nothing to say", 400);
  const out = buf => { res.writeHead(200, { "content-type": "audio/mpeg", "cache-control": "private, max-age=3600", "content-length": buf.length }); res.end(buf); };
  const v = cfg.voices.find(x => x.id === pick) || cfg; // only voices the owner saved
  const ck = v.voiceId + "|" + v.model + "|" + text, hit = ttsCache.get(ck); if (hit) return out(hit);
  const now = Date.now(), recent = (spoke.get(s.key) || []).filter(t => now - t < 6e5); if (recent.length >= PER_USER) throw fail("Mittens needs a little rest. Try again in a few minutes.", 429);
  const today = new Date().toISOString().slice(0, 10); if (dayKey !== today) { dayKey = today; dayCount = 0; } if (dayCount >= DAILY) throw fail("Mittens has talked enough for today", 429);
  recent.push(now); spoke.set(s.key, recent); dayCount++;
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 20000);
  try {
    const r = await fetch(FISH + "/v1/tts", { method: "POST", signal: ctl.signal, headers: { authorization: "Bearer " + cfg.key, "content-type": "application/json", model: v.model },
      body: JSON.stringify({ text, reference_id: v.voiceId || undefined, format: "mp3", mp3_bitrate: 128, latency: "balanced", normalize: true }) });
    if (!r.ok) { const d = (await r.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 180); throw fail(s.role === "owner" ? `Fish Audio said ${r.status}: ${d || "no details"}` : "Mittens' voice isn't working right now", 502); }
    const buf = Buffer.from(await r.arrayBuffer()); if (!buf.length) throw fail("Mittens' voice sent nothing back", 502);
    ttsCache.set(ck, buf); if (ttsCache.size > 150) ttsCache.delete(ttsCache.keys().next().value); out(buf);
  } catch (e) { if (e.name === "AbortError") throw fail("Mittens' voice took too long", 504); throw e; } finally { clearTimeout(timer); }
}

// ---- web routes ----
const PAGES = { "/chess.html": ["chess.html", "text/html; charset=utf-8"], "/chesscore.js": ["chesscore.js", "text/javascript; charset=utf-8"] };
const mine = key => [...games.values()].filter(g => !g.result && sideOf(g, key));
async function route(req, res, act, url) {
  const s = await accounts.session(req); if (!s) return send(res, 401, { error: "Sign in to RatOS first (Account app) to play online" });
  const key = s.key, name = await accounts.nameOf(key), me = { key, name }, GET = req.method === "GET";
  const g = id => { const x = games.get(String(id || "")); if (!x || !sideOf(x, key)) throw fail("This game isn't here anymore", 404); return x; };
  if (GET && act === "lobby") {
    const now = Date.now(); for (const [k, v] of seeks) if (now - v.at > 60000) seeks.delete(k);
    const mineSeek = seeks.get(key); if (mineSeek) mineSeek.at = now; // being here keeps your game offer alive
    const o = opened.get(key), og = games.get(o); opened.delete(key); // skip a game that ended or was tidied away meanwhile
    return send(res, 200, { me: name, open: og && !og.result ? o : null, mine: mineSeek ? { id: mineSeek.id, base: mineSeek.base, inc: mineSeek.inc, to: mineSeek.toName || null } : null,
      seeks: [...seeks.values()].filter(x => x.key !== key && now - x.at < 12000 && (!x.to || x.to === key)).map(x => ({ id: x.id, name: x.name, base: x.base, inc: x.inc, private: !!x.to })),
      games: mine(key).map(x => ({ id: x.id, opp: x.w.key === key ? x.b.name : x.w.name, you: sideOf(x, key), turn: x.st.t, base: x.base, inc: x.inc })) });
  }
  if (GET && act === "game") {
    const x = g(url.searchParams.get("id")), v = +url.searchParams.get("v") || 0; tick(x);
    if (x.v > v) return send(res, 200, view(x, key));
    let done = false; const set = waiters.get(x.id) || waiters.set(x.id, new Set()).get(x.id);
    const finish = () => { if (done) return; done = true; clearTimeout(t); set.delete(finish); send(res, 200, view(x, key)); }, t = setTimeout(finish, 20000);
    set.add(finish); req.on("close", () => { done = true; clearTimeout(t); set.delete(finish); }); return;
  }
  if (GET && act === "voice") {
    const cfg = await voiceCfg(), owner = s.role === "owner";
    return send(res, 200, { enabled: !!cfg, owner, voices: cfg ? cfg.voices.map(v => owner ? v : { id: v.id, name: v.name }) : [], ...(owner ? { persistent: accounts.persistent, voiceId: cfg ? cfg.voiceId : "", model: cfg ? cfg.model : "s3-pro" } : {}) });
  }
  if (GET || req.method !== "POST") return send(res, 405, { error: "Use POST" });
  const b = await readBody(req);
  if (act === "speak") return speak(res, s, b.text, b.voice);
  if (act === "voice") { // owner only: save or remove the Fish Audio key
    if (s.role !== "owner") throw fail("Only the owner can change Mittens' voice", 403);
    if (b.clear) { await accounts.setConf("fish", null); ttsCache.clear(); return send(res, 200, { ok: true }); }
    const old = await accounts.getConf("fish");
    if (b.add || b.remove) { // extra voices that coaches can use
      if (!old) throw fail("Save your Fish Audio key first", 400);
      let voices = old.voices || [];
      if (b.remove) voices = voices.filter(v => v.id !== String(b.remove));
      else {
        const name = String(b.add.name || "").trim().slice(0, 24), voiceId = String(b.add.voiceId || "").trim(), model = String(b.add.model || "").trim() || "s3-pro";
        if (!name || !/^[A-Za-z0-9_-]{1,64}$/.test(voiceId)) throw fail("Give the voice a name and a voice ID", 400);
        if (!/^[A-Za-z0-9._-]{1,40}$/.test(model)) throw fail("That model name looks wrong", 400);
        if (voices.length >= 20) throw fail("That's the most voices you can save (20)", 400);
        voices = voices.concat({ id: rid(), name, voiceId, model });
      }
      await accounts.setConf("fish", { ...old, voices }); return send(res, 200, { ok: true });
    }
    const k = String(b.key || "").trim(), voiceId = String(b.voiceId || "").trim(), model = String(b.model || "").trim() || "s3-pro";
    if (!/^[A-Za-z0-9_-]{0,64}$/.test(voiceId)) throw fail("The voice ID should only have letters, numbers, - and _", 400);
    if (!/^[A-Za-z0-9._-]{1,40}$/.test(model)) throw fail("That model name looks wrong", 400);
    if (k.length > 300) throw fail("That key looks too long", 400);
    const sealed = k ? accounts.seal(k) : old && old.key; if (!sealed) throw fail("Paste your Fish Audio API key first", 400);
    await accounts.setConf("fish", { key: sealed, voiceId, model, voices: (old && old.voices) || [] }); ttsCache.clear(); return send(res, 200, { ok: true });
  }
  if (act === "seek") {
    const base = +b.base || 0, inc = +b.inc || 0; if (!BASES.includes(base) || !INCS.includes(inc) || (!base && inc)) throw fail("Pick one of the listed time controls", 400);
    if (mine(key).length >= 5) throw fail("You already have 5 games going. Finish one first.", 400);
    const to = String(b.to || "").trim().toLowerCase(); if (to && to === key) throw fail("You can't challenge yourself", 400);
    const x = { id: rid(), key, name, base, inc, to: to || null, toName: to ? String(b.to).trim().slice(0, 20) : null, at: Date.now() }; seeks.set(key, x); return send(res, 200, { ok: true, id: x.id });
  }
  if (act === "restore") { const x = restore(b.save, key); if (!x) throw fail("This game isn't here anymore", 404); return send(res, 200, view(x, key)); }
  if (act === "cancel") { seeks.delete(key); return send(res, 200, { ok: true }); }
  if (act === "join") {
    const x = [...seeks.values()].find(v => v.id === String(b.id)); if (!x || Date.now() - x.at > 12000) throw fail("That game offer is gone", 404);
    if (x.key === key) throw fail("That's your own offer", 400); if (x.to && x.to !== key) throw fail("That challenge isn't for you", 403);
    if (mine(key).length >= 5) throw fail("You already have 5 games going. Finish one first.", 400);
    seeks.delete(x.key); const game = newGame({ key: x.key, name: x.name }, me, x.base, x.inc); opened.set(x.key, game.id); return send(res, 200, { id: game.id, save: pack(game, Date.now()) });
  }
  const x = g(b.id), side = sideOf(x, key), other = side === "w" ? "b" : "w";
  if (act === "move") { doMove(x, side, b); return send(res, 200, view(x, key)); }
  if (act === "resign") { if (x.result) throw fail("This game is over", 409); end(x, side === "w" ? "0-1" : "1-0", "resignation"); return send(res, 200, view(x, key)); }
  if (act === "abort") { if (x.result || x.moves.length >= 2) throw fail("It's too late to abort", 409); end(x, "*", "game aborted"); return send(res, 200, view(x, key)); }
  if (act === "draw") {
    if (x.result) throw fail("This game is over", 409);
    if (b.do === "offer") { if (x.moves.length < 2) throw fail("Make a few moves first", 400); x.draw = side; wake(x); }
    else if (b.do === "accept") { if (x.draw !== other) throw fail("There's no draw offer", 400); end(x, "1/2-1/2", "agreement"); }
    else if (b.do === "decline") { if (x.draw === other) { x.draw = null; wake(x); } }
    return send(res, 200, view(x, key));
  }
  if (act === "chat") {
    const text = String(b.text || "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 200), now = Date.now();
    if (!text) throw fail("Empty message", 400); if (now - (x.lastChat[key] || 0) < 800) throw fail("Slow down a little", 429);
    x.lastChat[key] = now; x.chat.push({ n: name, t: text, at: now }); if (x.chat.length > 100) x.chat.shift(); wake(x); return send(res, 200, { ok: true });
  }
  if (act === "rematch") {
    if (!x.result) throw fail("The game isn't over yet", 409);
    if (x.rematch && x.rematch.id) return send(res, 200, { id: x.rematch.id });
    if (x.rematch && x.rematch.by !== side) { // they asked first: start it with the colours swapped
      const game = newGame({ key: x.w.key, name: x.w.name }, { key: x.b.key, name: x.b.name }, x.base, x.inc, false); x.rematch = { by: x.rematch.by, id: game.id }; wake(x); return send(res, 200, { id: game.id });
    }
    x.rematch = { by: side }; wake(x); return send(res, 200, { ok: true });
  }
  send(res, 404, { error: "Not found" });
}
function handle(req, res) {
  const url = new URL(req.url, "http://x"), p = url.pathname;
  if (PAGES[p] && req.method === "GET") { fs.readFile(path.join(__dirname, PAGES[p][0]), (e, buf) => { if (e) { res.writeHead(404); return res.end("missing"); } res.writeHead(200, { "content-type": PAGES[p][1], "cache-control": "no-cache" }); res.end(buf); }); return true; }
  if (!p.startsWith("/api/chess/")) return false;
  route(req, res, p.slice("/api/chess/".length), url).catch(e => { if (!res.headersSent) send(res, st(e), { error: e.message }); if (st(e) === 500) console.error("chess:", e.message); });
  return true;
}
setInterval(() => { // tidy up: stale offers, finished games after an hour, abandoned games after a day
  const now = Date.now(); for (const [k, v] of seeks) if (now - v.at > 60000) seeks.delete(k);
  for (const [id, g] of games) if ((g.result && now - g.endedAt > 36e5) || (!g.result && now - g.at > 864e5 && !g.moves.length) || now - g.at > KEEP) { clearTimeout(g.timer); games.delete(id); waiters.delete(id); gone.set(id, now); }
  for (const [id, t] of gone) if (now - t > KEEP) gone.delete(id);
}, 60000).unref();
module.exports = { handle };
