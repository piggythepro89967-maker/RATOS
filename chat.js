// RatChat: global channels, direct messages, group chats, profiles, GIFs and calls. Plain module (never listens on a port);
// server.js calls handle() and upgrade(). Everything runs over one WebSocket (/chat/ws) that signs in with the RatOS account.
//   - calls are relayed by this server (no direct connection between people), so nobody learns anybody's IP address
//     and calls also work on networks that block peer-to-peer traffic. Sound and picture are never saved.
//   - pictures can only come from the GIF sites below or from a profile picture this server checked, so a message can't
//     load something from a stranger's server.
//   - photos and files people send are only handed to signed-in people who can see that message (GET /chatfile/<id>).
//     Small ones are saved like the chat itself, big ones wait encrypted on this server's disk for a day at most.
//   - saved data (messages, profiles) is encrypted with SESSION_SECRET before it leaves this server. Without that secret
//     nothing is written to GitHub and chat lasts until the server restarts.
const crypto = require("crypto"), zlib = require("zlib"), fs = require("fs"), os = require("os"), path = require("path"), accounts = require("./accounts");

const CHANNELS = [["general", "Talk about anything"], ["gaming", "Games, clips and finding people to play with"], ["memes", "GIFs and jokes"]];
const KEEP = 300, KEEP_G = 200, MAXLEN = 2000, MAX_GROUP = 25, MAX_CALL = 8, DAY = 864e5, SAVE_MS = +process.env.CHAT_SAVE_MS || 5 * 6e4;
const fail = (m, code) => Object.assign(new Error(m), { code: code || 400, shown: true });
const rid = n => crypto.randomBytes(n || 6).toString("hex");
const own = (o, k) => Object.hasOwn(o, k);
const clean = (s, n) => String(s ?? "").replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200b\u200e\u200f\u2028-\u202e\u2066-\u2069]/g, "").trim().slice(0, n);
const line = (s, n) => clean(String(s ?? "").replace(/\s+/g, " "), n);

// ---- data ----
const blank = () => ({ v: 1, n: 1, conv: {}, prof: {}, block: {}, read: {}, mute: {}, reports: [], made: {}, files: {} });
let db = blank(), ready = null, dirty = false, saveT = 0;
const channels = () => { for (const [n, about] of CHANNELS) { const id = "c:" + n; db.conv[id] = { msgs: [], ...(db.conv[id] || {}), id, t: "ch", name: n, about }; } };
const FILE = "chat.dat", pics = new Map(); // id -> {type, buf}; loaded again from storage when needed
async function boot() {
  const box = await accounts.fileRead(FILE);
  if (box) {
    const raw = accounts.unpack(box);
    if (!raw) console.error("chat: the saved chat can't be read (was SESSION_SECRET changed?), starting empty");
    else db = { ...blank(), ...JSON.parse(zlib.inflateRawSync(raw)) };
  }
  channels();
}
const start = () => ready || (ready = boot().catch(e => { ready = null; console.error("chat:", e.message); throw fail("Chat storage is unavailable right now, try again", 503); }));
function touch() { dirty = true; if (!saveT) { saveT = setTimeout(save, SAVE_MS); saveT.unref(); } }
async function save() {
  clearTimeout(saveT); saveT = 0; if (!dirty || !accounts.canStore) return; dirty = false;
  try {
    let text, k = 1; do { text = accounts.pack(zlib.deflateRawSync(JSON.stringify({ ...db, conv: Object.fromEntries(Object.entries(db.conv).map(([i, c]) => [i, { ...c, msgs: c.msgs.slice(-Math.ceil((c.t === "ch" ? KEEP : KEEP_G) * k)) }])) }))); k /= 2; } while (text.length > 9e5 && k > .02);
    await accounts.fileWrite(FILE, text, "saved chat");
  } catch (e) { console.error("chat:", e.message); touch(); }
}
process.once("SIGTERM", save);

// ---- a small WebSocket server (RFC 6455): text for messages, binary for call sound and picture ----
const MAXFRAME = 400e3;
class Sock {
  constructor(s) { this.s = s; this.buf = Buffer.alloc(0); this.part = null; this.open = true; this.seen = Date.now(); s.setNoDelay(true); s.on("data", d => this.data(d)); s.on("close", () => this.gone()); s.on("error", () => this.gone()); }
  gone() { if (!this.open) return; this.open = false; this.s.destroy(); this.onclose && this.onclose(); }
  data(d) {
    this.buf = this.buf.length ? Buffer.concat([this.buf, d]) : d; this.seen = Date.now();
    while (this.open && this.buf.length >= 2) {
      const b = this.buf, fin = b[0] & 128, op = b[0] & 15; let n = b[1] & 127, p = 2;
      if (!(b[1] & 128) || b[0] & 112) return this.gone(); // browsers always mask, and we agreed on no extensions
      if (n === 126) { if (b.length < 4) return; n = b.readUInt16BE(2); p = 4; } else if (n === 127) { if (b.length < 10) return; if (b.readUInt32BE(2)) return this.gone(); n = b.readUInt32BE(6); p = 10; }
      if (n > MAXFRAME || (op > 7 && (n > 125 || !fin))) return this.gone(); if (b.length < p + 4 + n) return;
      const m = b.subarray(p, p + 4), out = Buffer.allocUnsafe(n); for (let i = 0; i < n; i++) out[i] = b[p + 4 + i] ^ m[i & 3];
      this.buf = b.subarray(p + 4 + n);
      if (op === 8) { this.raw(8, out.subarray(0, 2)); return this.gone(); } if (op === 9) { this.raw(10, out); continue; } if (op === 10) { this.onpong && this.onpong(); continue; }
      if (op === 0) { if (!this.part) return this.gone(); this.part.d.push(out); this.part.n += n; } else if (op === 1 || op === 2) { if (this.part) return this.gone(); this.part = { op, d: [out], n }; } else return this.gone();
      if (this.part.n > MAXFRAME) return this.gone();
      if (fin) { const x = this.part; this.part = null; const all = x.d.length > 1 ? Buffer.concat(x.d) : x.d[0]; try { x.op === 1 ? this.ontext(all.toString("utf8")) : this.onbin(all); } catch (e) { console.error("chat:", e.message); } }
    }
  }
  raw(op, d) { if (!this.open) return; const n = d.length, h = n < 126 ? Buffer.from([128 | op, n]) : n < 65536 ? Buffer.from([128 | op, 126, n >> 8, n & 255]) : Buffer.from([128 | op, 127, 0, 0, 0, 0, n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255]); this.s.cork(); this.s.write(h); this.s.write(d); this.s.uncork(); }
  json(o) { this.raw(1, Buffer.from(typeof o === "string" ? o : JSON.stringify(o))); }
  busy() { return this.s.writableLength; }
}

// ---- who is here ----
const conns = new Map(); // account key -> Set of connections
const each = (keys, o, not) => { const t = JSON.stringify(o); for (const k of keys) for (const c of conns.get(k) || []) if (c !== not) c.ws.json(t); };
const everyone = (o, not) => each(conns.keys(), o, not);
const isOn = k => conns.has(k) && (db.prof[k] || {}).st !== "off";
let dir = {}; const refresh = async () => { dir = await accounts.people(); };
/* what somebody is playing in RatMusic. Only kept in memory, gone when the music stops, and never shown for people set to Invisible */
const playing = new Map(), LS_MS = +process.env.CHAT_LISTEN_MS || 1e5; // key -> { t, a, al, i, art, d, at, till }
const isLs = k => { const x = playing.get(k); return x && (db.prof[k] || {}).st !== "off" && Date.now() < x.till ? { t: x.t, a: x.a, al: x.al, i: x.i, art: x.art, d: x.d, p: Math.round((Date.now() - x.at) / 1000) } : undefined; };
function setPlaying(k, b) {
  const old = playing.get(k), t = line(b.t, 150), i = String(b.i || ""); if (!t || !/^[\w-]{11}$/.test(i)) { if (playing.delete(k)) showCard(k); return; }
  const num = v => Math.max(0, Math.min(36000, Math.round(+v) || 0)), d = num(b.d), x = { t, a: line(b.a, 100), al: line(b.al, 120) || undefined, i, art: /^https:\/\/(images|assets)\.(rapgenius|genius)\.com\/[\w./%?=&:-]{1,300}$/.test(b.art || "") ? b.art : undefined, d, at: Date.now() - (d ? Math.min(num(b.p), d) : num(b.p)) * 1000, till: Date.now() + LS_MS };
  playing.set(k, x); if (!old || Date.now() > old.till || old.i !== i || old.al !== x.al || old.art !== x.art || old.d !== d || Math.abs(old.at - x.at) > 2500) showCard(k); // the regular "still playing" isn't news
}
setInterval(() => { for (const [k, x] of playing) if (Date.now() > x.till) { playing.delete(k); showCard(k); } }, Math.min(1e4, LS_MS / 2)).unref();
async function api(req, res, act) {
  const out = (code, o) => { if (res.headersSent) return; res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store" }); res.end(JSON.stringify(o)); };
  try {
    if (req.method !== "POST") throw fail("Use POST", 405); const me = await accounts.chatUser({ token: (req.headers.authorization || "").replace(/^Bearer /, ""), device: req.headers["x-device"], cookie: req.headers.cookie }); if (!me) throw fail("Sign in first", 401);
    let s = ""; for await (const d of req) { s += d; if (s.length > 4096) throw fail("too big", 413); } let b; try { b = JSON.parse(s || "{}"); } catch (_) { throw fail("bad json"); } if (!b || typeof b !== "object") throw fail("bad json"); await start();
    if (act === "decline") ops.decline({ key: me.key }, b); else { limit(me.key, "playing", 40, 6e4); if (!own(dir, me.key)) await refresh(); setPlaying(me.key, b); } out(200, { ok: true });
  } catch (e) { if (!e.shown) console.error("chat:", e.message); out(e.shown ? e.code : 500, { error: e.shown ? e.message : "Something went wrong" }); }
}
const card = k => { const u = own(dir, k) ? dir[k] : null, p = db.prof[k] || {}; return u ? { k, n: u.name, role: u.role, made: u.created, on: isOn(k), st: isOn(k) ? p.st || "on" : "off", dn: p.dn, pro: p.pro, bio: p.bio, say: p.say, c1: p.c1, c2: p.c2, fr: p.fr, av: p.av, bn: p.bn, ls: isLs(k) } : { k, n: "Deleted user", gone: true, on: false, st: "off" }; };
const showCard = k => everyone({ e: "card", u: card(k) });

// ---- chats ----
const members = c => c.t === "ch" ? [...conns.keys()] : c.m;
const seat = (c, k) => !c ? null : c.t === "ch" ? "in" : c.m.includes(k) ? "in" : c.p.includes(k) ? "ask" : null; // "ask" = invited, hasn't said yes
const get = (id, k, must) => { const c = own(db.conv, String(id)) ? db.conv[id] : null, s = seat(c, k); if (!s || (must && s !== "in")) throw fail(s ? "Accept the invite first" : "That chat doesn't exist", 404); return c; };
const lastId = c => c.msgs.length ? c.msgs[c.msgs.length - 1].i : 0;
const blocked = (a, b) => (db.block[a] || []).includes(b);
function view(c, k) { const r = (db.read[k] || {})[c.id] || 0; return { id: c.id, t: c.t, name: c.name, about: c.about, own: c.own, m: c.m, p: c.p, ask: seat(c, k) === "ask" || undefined, by: c.by, at: c.at, last: lastId(c), un: c.t === "ch" ? undefined : c.msgs.filter(m => m.i > r && m.k !== k).length, new: c.t === "ch" && r ? lastId(c) > r || undefined : undefined, call: callView(c.id) }; }
const visible = (c, k) => c.t === "ch" || (!(c.hid || []).includes(k) && seat(c, k) && (c.t === "gr" || c.m.includes(k) || c.msgs.length)); // an empty new DM isn't shown to the other person
const pushConv = c => { for (const k of [...c.m, ...c.p]) if (visible(c, k)) each([k], { e: "conv", c: view(c, k) }); };
function add(c, m) { if (c.hid) { delete c.hid; pushConv(c); } m.i = db.n++; m.t = Date.now(); c.msgs.push(m); const cap = c.t === "ch" ? KEEP : KEEP_G; if (c.msgs.length > cap) c.msgs.splice(0, c.msgs.length - cap); c.at = m.t; touch(); each(c.t === "ch" ? conns.keys() : [...c.m, ...c.p], { e: "msg", c: c.id, m }); return m; }
const note = (c, x) => add(c, { k: "", x });
const nm = k => (db.prof[k] || {}).dn || (dir[k] || {}).name || k;
function dropConv(c) { delete db.conv[c.id]; for (const r of Object.values(db.read)) delete r[c.id]; touch(); }
function forget(k) { // the account was deleted and somebody took the name again: nothing old may belong to them
  for (const c of Object.values(db.conv)) { if (c.t === "ch") { c.msgs = c.msgs.filter(m => m.k !== k); continue; } if (c.t === "dm" && (c.m.includes(k) || c.p.includes(k))) dropConv(c); else { c.m = c.m.filter(x => x !== k); c.p = c.p.filter(x => x !== k); c.msgs = c.msgs.filter(m => m.k !== k); if (c.own === k) c.own = c.m[0]; if (!c.m.length) dropConv(c); } }
  for (const o of ["prof", "block", "read", "mute"]) delete db[o][k]; for (const b in db.block) db.block[b] = db.block[b].filter(x => x !== k);
}

// ---- limits ----
const rates = new Map();
function limit(k, what, max, ms, msg) { const id = k + "|" + what, now = Date.now(), a = (rates.get(id) || []).filter(t => now - t < ms); if (a.length >= max) throw fail(msg || "Slow down a little", 429); a.push(now); rates.set(id, a); if (rates.size > 5000) rates.clear(); }
// somebody who posts one of these hands their account to whoever reads it, usually because they were tricked into it
const SECRETS = /_\|WARNING:-DO-NOT-SHARE|\.ROBLOSECURITY|\bmfa\.[\w-]{60,}|\b[MNO][\w-]{23,27}\.[\w-]{6}\.[\w-]{27,}/i;

// ---- GIFs: only these sites can be shown inside a message ----
const GIFHOST = /^(media\d*\.giphy\.com|i\.giphy\.com|media1?\.tenor\.com|c\.tenor\.com|static\.klipy\.com)$/, MINE = /^\/chatgif\/([a-z]+)\/([0-9a-f-]{36})\.gif$/;
function gifUrl(v) { if (MINE.test(String(v))) return String(v); try { const u = new URL(String(v)); return u.protocol === "https:" && GIFHOST.test(u.hostname) && !u.port && !u.username && u.href.length < 500 ? u.href : null; } catch (_) { return null; } }
const size = v => Math.max(20, Math.min(1000, Math.round(+v) || 200));
const REACT = ["wave", "hug", "laugh", "dance", "happy", "cry", "clap", "thumbsup", "highfive", "shrug", "facepalm", "angry", "think", "confused", "shocked", "bored", "sleep", "yawn", "run", "nod", "nope", "salute", "tableflip", "bonk", "spin", "smug", "smile", "wink", "sip", "nom", "yeet", "handshake"];
const gifs = new Map(), GIPHY = process.env.GIPHY_API || "https://api.giphy.com", NEKO = process.env.NEKO_API || "https://nekos.best";
let gKey = null, gKeyAt = 0;
async function giphyKey() { if (process.env.GIPHY_API_KEY) return process.env.GIPHY_API_KEY.trim(); if (Date.now() - gKeyAt > 6e4) { const c = await accounts.getConf("giphy"); gKey = c && accounts.unseal(c.key); gKeyAt = Date.now(); } return gKey; }
async function getJson(url) { const r = await fetch(url, { headers: { "user-agent": "RatChat/1.0" }, signal: AbortSignal.timeout(8000) }); if (!r.ok) throw Object.assign(new Error("http " + r.status), { status: r.status }); return r.json(); }
async function findGifs(src, q, pos) {
  const id = [src, q.toLowerCase(), pos].join("|"), hit = gifs.get(id); if (hit && Date.now() - hit.at < (src === "react" ? 10 * 6e4 : 36e5)) return hit.v;
  let v;
  try {
    if (src === "react") { const c = REACT.includes(q) ? q : "wave", j = await getJson(`${NEKO}/api/v2/${c}?amount=12`); v = { list: (j.results || []).map(g => ({ u: gifUrl(String(g.url).replace(/^https:\/\/nekos\.best\/api\/v2\//, "/chatgif/")), w: size((g.dimensions || {}).width), h: size((g.dimensions || {}).height), a: c })).filter(g => g.u) }; }
    else {
      const key = await giphyKey(); if (!key) throw fail("GIF search isn't set up yet");
      const j = await getJson(`${GIPHY}/v1/gifs/${q ? "search" : "trending"}?${new URLSearchParams({ api_key: key, ...(q ? { q } : {}), limit: 24, offset: pos, rating: "pg" })}`);
      v = { list: (j.data || []).map(g => { const f = (g.images || {}).fixed_height || {}, s = (g.images || {}).fixed_width || f; return { u: gifUrl(f.url), s: gifUrl(s.url), w: size(f.width), h: size(f.height), a: line(g.title, 80) }; }).filter(g => g.u), next: pos + 24 < Math.min(4900, (j.pagination || {}).total_count || 0) ? pos + 24 : null };
    }
  } catch (e) { if (e.shown) throw e; throw fail(e.status === 429 ? "GIF search hit its hourly limit. Try the Reactions tab." : e.status === 401 || e.status === 403 ? "The GIF site refused the key. The owner needs to check it." : "The GIF site didn't answer. Try again.", 502); }
  gifs.set(id, { at: Date.now(), v }); if (gifs.size > 400) gifs.delete(gifs.keys().next().value); return v;
}

// ---- profile pictures: small, checked by their first bytes, stored encrypted one by one ----
const kind = b => b.subarray(0, 8).toString("hex") === "89504e470d0a1a0a" ? "image/png" : b.subarray(0, 3).toString("hex") === "ffd8ff" ? "image/jpeg" : b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP" ? "image/webp" : null;
async function keepPic(v, max) {
  const m = /^data:image\/(?:webp|png|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(String(v || "")), buf = m && Buffer.from(m[1], "base64"), type = buf && kind(buf);
  if (!type) throw fail("That picture can't be used"); if (buf.length > max) throw fail("That picture is too big");
  const id = rid(10); pics.set(id, { type, buf }); if (accounts.canStore) accounts.fileWrite("chatpics/" + id + ".dat", accounts.pack(Buffer.concat([Buffer.from([type.length]), Buffer.from(type), buf])), "saved chat picture").catch(e => console.error("chat:", e.message));
  return "/chatpic/" + id;
}
async function loadPic(id) { let p = pics.get(id); if (p) return p; const inUse = Object.values(db.prof).some(x => (x.av || "").endsWith(id) || (x.bn || "").endsWith(id)); if (!inUse) return null; const raw = accounts.unpack(await accounts.fileRead("chatpics/" + id + ".dat")); if (!raw) return null; p = { type: raw.subarray(1, 1 + raw[0]).toString(), buf: raw.subarray(1 + raw[0]) }; pics.set(id, p); return p; }

// ---- photos and files in messages ----
const FILE_SMALL = 7e5, FILE_MAX = 8e6, FILE_DAY = 4e7, TMP_MAX = 3e8, held = new Map(); let heldSize = 0, savedDay = "", savedN = 0, tmpDir = "";
const tmpFile = id => { if (!tmpDir) { tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ratchat-")); process.once("exit", () => { try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {} }); } return path.join(tmpDir, id); };
const picKind = b => kind(b) || (/^GIF8[79]a/.test(b.subarray(0, 6).toString("latin1")) ? "image/gif" : null);
const fileName = s => line(String(s || "").replace(/[\\/:*?"<>|]/g, "_"), 100).replace(/^\.+/, "") || "file";
function hold(id, buf) { if (held.has(id)) return; held.set(id, buf); heldSize += buf.length; for (const [o, b] of held) { if (heldSize < 4e7 || o === id) break; held.delete(o); heldSize -= b.length; } }
const drop = id => { const b = held.get(id); if (b) { held.delete(id); heldSize -= b.length; } };
const fileUsed = () => { const s = new Set(); for (const c of Object.values(db.conv)) for (const m of c.msgs) for (const f of m.f || []) s.add(f.i); for (const r of db.reports) for (const f of r.f || []) s.add(f.i); return s; };
function tidyFiles() { // attachments whose message is gone, uploads nobody sent, and big files after a day
  const used = fileUsed(), now = Date.now();
  for (const [id, f] of Object.entries(db.files)) { if (used.has(id) ? !(f.tmp && now > f.tmp) : now - f.at < 36e5) continue; delete db.files[id]; drop(id); touch(); if (f.tmp) fs.rm(tmpFile(id), { force: true }, () => {}); else if (accounts.canStore) accounts.fileWrite("chatfiles/" + id + ".dat", "", "removed chat file").catch(e => console.error("chat:", e.message)); }
}
let tidyT = 0; const tidySoon = () => { clearTimeout(tidyT); tidyT = setTimeout(tidyFiles, 4000); tidyT.unref(); }; setInterval(() => { if (ready) tidyFiles(); }, 6e5).unref();
const mayPost = (c, v) => { // who can add photos and files here
  if (v.t === "ch") { const u = db.mute[c.key]; if (u > Date.now()) throw fail(`You're timed out from the channels for ${Math.ceil((u - Date.now()) / 6e4)} more min`, 403); }
  if (v.t === "dm") { const o = [...v.m, ...v.p].find(k => k !== c.key); if (!own(dir, o) || blocked(o, c.key) || blocked(c.key, o)) throw fail("You can't message this person", 403); if (v.p.length) throw fail("Photos and files work once they accept your message", 403); }
};
async function takeFile(req, me, conv, name) {
  await start(); await refresh(); const c = { key: me.key }, v = get(conv, me.key, true); mayPost(c, v); const len = +req.headers["content-length"] || 0; if (len > FILE_MAX) throw fail("Files can be up to 8 MB", 413);
  limit(me.key, "file", 15, 6e5, "You sent a lot of files. Wait a few minutes."); const parts = []; let n = 0;
  for await (const d of req) { n += d.length; if (n > FILE_MAX) throw fail("Files can be up to 8 MB", 413); parts.push(d); } if (!n) throw fail("That file is empty");
  const buf = Buffer.concat(parts), pic = picKind(buf), id = rid(12), f = { k: me.key, c: v.id, n: fileName(name), s: n, at: Date.now() }; if (pic) f.p = pic;
  const today = new Date().toISOString().slice(0, 10); if (savedDay !== today) { savedDay = today; savedN = 0; }
  if (n <= FILE_SMALL && savedN + n < FILE_DAY && accounts.canStore) { savedN += n; accounts.fileWrite("chatfiles/" + id + ".dat", accounts.pack(buf), "saved chat file").catch(e => console.error("chat:", e.message)); }
  else { if (Object.values(db.files).reduce((a, x) => a + (x.tmp ? x.s : 0), 0) + n > TMP_MAX) throw fail("RatChat's space for big files is full right now. Try a smaller one.", 507); f.tmp = f.at + DAY; await fs.promises.writeFile(tmpFile(id), accounts.pack(buf), { mode: 0o600 }); }
  db.files[id] = f; hold(id, buf); touch(); return { i: id, n: f.n, s: n, p: pic ? 1 : undefined, x: f.tmp };
}
async function giveFile(id, me) {
  await start(); const f = own(db.files, id) ? db.files[id] : null, has = m => (m.f || []).some(x => x.i === id); if (!f || (f.tmp && Date.now() > f.tmp)) return null;
  const v = db.conv[f.c], sees = v && seat(v, me.key) && v.msgs.some(has), mod = me.ban && db.reports.some(has), mine = f.k === me.key && v && seat(v, me.key); if (!sees && !mod && !mine) return null;
  let buf = held.get(id); if (!buf) { buf = accounts.unpack(f.tmp ? await fs.promises.readFile(tmpFile(id), "utf8").catch(() => null) : await accounts.fileRead("chatfiles/" + id + ".dat")); if (!buf) return null; hold(id, buf); } return { f, buf };
}
async function fileRoute(req, res, id) {
  const out = (code, o) => { if (res.headersSent) return; res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store", ...(code >= 400 && req.method === "POST" ? { connection: "close" } : {}) }); res.end(JSON.stringify(o)); };
  try {
    const me = await accounts.chatUser({ token: (req.headers.authorization || "").replace(/^Bearer /, ""), device: req.headers["x-device"], cookie: req.headers.cookie }); if (!me) return out(401, { error: "Sign in first" });
    if (!id) { if (req.method !== "POST") return out(405, { error: "Use POST" }); let n = ""; try { n = decodeURIComponent(req.headers["x-name"] || ""); } catch (_) {} return out(200, await takeFile(req, me, req.headers["x-chat"], n)); }
    if (req.method !== "GET") return out(405, { error: "Use GET" }); const g = await giveFile(id, me); if (!g) return out(404, { error: "This file isn't here anymore" });
    res.writeHead(200, { "content-type": g.f.p || "application/octet-stream", "content-length": g.buf.length, "content-disposition": "attachment; filename*=UTF-8''" + encodeURIComponent(g.f.n).replace(/['()*]/g, x => "%" + x.charCodeAt(0).toString(16)), "cache-control": "private, no-store", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox" }); res.end(g.buf);
  } catch (e) { if (!e.shown) console.error("chat:", e.message); out(e.shown ? e.code : 500, { error: e.shown ? e.message : "Something went wrong, try again" }); }
}

// reaction GIFs come through this server: that site only answers apps that say who they are, and this way it never sees who is chatting
const reacts = new Map(); let reactSize = 0;
async function reactGif(cat, id) {
  const k = cat + "/" + id, hit = reacts.get(k); if (hit) return hit; if (!REACT.includes(cat)) return null;
  const job = (async () => { const r = await fetch(`${NEKO}/api/v2/${k}.gif`, { headers: { "user-agent": "RatChat/1.0" }, redirect: "error", signal: AbortSignal.timeout(12e3) }); if (!r.ok || !/^image\/gif/.test(r.headers.get("content-type") || "") || +r.headers.get("content-length") > 6e6) return null; const b = Buffer.from(await r.arrayBuffer()); return b.length < 6e6 && b.subarray(0, 4).toString() === "GIF8" ? b : null; })();
  reacts.set(k, job); let b = null; try { b = await job; } finally { if (!b) reacts.delete(k); } if (b) { reactSize += b.length; for (const [o, j] of reacts) { if (reactSize < 5e7 || o === k) break; reacts.delete(o); reactSize -= ((await j) || "").length; } } return b;
}

// ---- calls ----
const calls = new Map(); // chat id -> { at, by, video, peers: Map(number -> connection), rung: Set(keys still ringing), n }
const callView = id => { const c = calls.get(id); return c ? { age: Date.now() - c.at, peers: [...c.peers].map(([n, x]) => ({ n, k: x.key, mic: !!x.cs.mic, cam: !!x.cs.cam, scr: !!x.cs.scr })) } : undefined; };
const RING = +process.env.CHAT_RING_MS || 35e3, ringView = (id, x) => { const c = db.conv[id] || {}, u = card(x.by); return { c: id, at: x.at, by: x.by, video: x.video, u: { n: u.dn || u.n, av: u.av, c1: u.c1, c2: u.c2 }, g: c.t === "gr" ? c.name : undefined, left: Math.max(0, RING - (Date.now() - x.at)) }; };
const tellCall = id => { const c = db.conv[id]; if (c) each(c.m, { e: "call", c: id, call: callView(id) || null }); };
function leaveCall(c, why) {
  const id = c.call; if (!id) return; c.call = null; const x = calls.get(id); if (!x) return; x.peers.delete(c.peer); c.ws.json({ e: "callend", c: id, why }); for (const o of x.peers.values()) o.need.delete(c.peer);
  const conv = db.conv[id]; if (!x.peers.size || (conv && conv.t === "dm")) endCall(id); else tellCall(id);
}
function endCall(id) {
  const x = calls.get(id); if (!x) return; calls.delete(id); clearTimeout(x.t); for (const o of x.peers.values()) { o.call = null; o.ws.json({ e: "callend", c: id }); } if (x.rung.size) each(x.rung, { e: "unring", c: id });
  const c = db.conv[id]; if (c) { const s = Math.round((Date.now() - x.at) / 1000); note(c, x.met ? `Call ended after ${s < 60 ? s + " seconds" : Math.round(s / 60) + " min"}` : `Missed call from ${nm(x.by)}`); } tellCall(id);
}
function joinCall(c, id, video) {
  const conv = get(id, c.key, true); if (conv.t === "ch") throw fail("Calls work in direct messages and groups");
  if (conv.t === "dm") { const o = conv.m.find(k => k !== c.key); if (!o) throw fail("They need to accept your message first"); if (blocked(o, c.key) || blocked(c.key, o)) throw fail("You can't call this person"); if (!calls.has(id) && !conns.has(o) && !accounts.online(o)) throw fail(nm(o) + " isn't online"); }
  if (c.call === id) return callView(id); limit(c.key, "call", 12, 6e4, "Too many calls, wait a minute");
  for (const o of conns.get(c.key)) leaveCall(o, "You joined from another place"); let x = calls.get(id);
  if (x && x.peers.size >= MAX_CALL) throw fail(`This call is full (${MAX_CALL} people)`);
  if (!x) {
    x = { at: Date.now(), by: c.key, video: !!video, peers: new Map(), rung: new Set(conv.m.filter(k => k !== c.key && !blocked(k, c.key))), n: 1 }; calls.set(id, x);
    each(x.rung, { e: "ring", ...ringView(id, x) });
    x.t = setTimeout(() => { if (x.rung.size) { each(x.rung, { e: "unring", c: id }); x.rung.clear(); } if (conv.t === "dm" && x.peers.size < 2) endCall(id); }, RING);
  } else { x.met = true; if (x.rung.delete(c.key)) each([c.key], { e: "unring", c: id }); }
  while (x.peers.has(x.n)) x.n = x.n % 250 + 1; c.peer = x.n; x.n = x.n % 250 + 1; c.call = id; c.cs = { mic: true, cam: false, scr: false }; c.need = new Map(); x.peers.set(c.peer, c);
  for (const [n, o] of x.peers) if (o !== c) { c.need.set(n, 1); o.need.set(c.peer, 1); if (o.cs.cam || o.cs.scr) o.ws.json({ e: "key" }); }
  tellCall(id); return { ...callView(id), you: c.peer };
}
const BOARD = new Set(["horn", "trombone", "rimshot", "tada", "drum", "crickets", "quack", "boing", "laser", "fart", "squeak", "drop", "right", "wrong", "clap", "dun"]); // the built-in soundboard; the browsers make these sounds themselves
// a media frame is [kind, time x4, data]; kind 1 = sound, 2 = full picture, 3 = change to the last picture, 4 = somebody's own soundboard sound (at most 5 seconds). The receiver gets the sender's number in front.
function media(c, d) {
  const x = c.call && calls.get(c.call); if (!x || d.length < 6) return; const t = d[0], now = Date.now();
  if (now - c.mAt > 1000) { c.mAt = now; c.mN = 0; } c.mN += d.length; if (c.mN > 260e3) return; // about 2 Mbit/s for one person
  if (t === 4) { if (d.length > 82e3 || now - (c.sbAt || 0) < 1500) return; c.sbAt = now; const o4 = Buffer.concat([Buffer.from([c.peer]), d]); for (const o of x.peers.values()) if (o !== c && o.ws.busy() < 5e5) o.ws.raw(2, o4); return; }
  if (t === 1 ? !c.cs.mic || d.length > 2000 : (t !== 2 && t !== 3) || !(c.cs.cam || c.cs.scr)) return;
  const out = Buffer.concat([Buffer.from([c.peer]), d]);
  for (const o of x.peers.values()) {
    if (o === c) continue; const busy = o.ws.busy();
    if (t === 1) { if (busy < 5e5) o.ws.raw(2, out); continue; }
    if (busy > 3e5) { o.need.set(c.peer, 1); continue; } // too slow right now: skip pictures until the next full one
    if (o.need.has(c.peer)) { if (t !== 2) { if (now - (c.asked || 0) > 1000) { c.asked = now; c.ws.json({ e: "key" }); } continue; } o.need.delete(c.peer); }
    o.ws.raw(2, out);
  }
}

// ---- what a browser can ask for ----
const staffOnly = c => { if (!c.ban) throw fail("Moderators only", 403); };
const HEX = v => /^#[0-9a-f]{6}$/i.test(v) ? v : undefined, FRAMES = ["", "ring", "glow", "rainbow", "ears"];
const userKey = (v, c) => { const k = String(v || "").trim().toLowerCase().replace(/^@/, ""); if (!own(dir, k) || dir[k].banned) throw fail("Nobody has that username", 404); if (c && k === c.key) throw fail("That's you"); return k; };
function invite(c, conv, list) {
  const got = []; for (const v of list) { const k = userKey(v, c); if (seat(conv, k)) continue; if (blocked(k, c.key) || (db.prof[k] || {}).nodm) throw fail(nm(k) + " isn't taking invites"); if (conv.m.length + conv.p.length >= MAX_GROUP) throw fail(`A group can have ${MAX_GROUP} people`); conv.p.push(k); got.push(k); }
  return got;
}
const ops = {
  who: (c, b) => ({ u: (Array.isArray(b.k) ? b.k : []).slice(0, 60).map(k => card(String(k))) }),
  async find(c, b) { limit(c.key, "find", 20, 6e4); await refresh(); return { u: card(userKey(b.n)) }; },
  hist(c, b) { const v = get(b.c, c.key), end = +b.before || Infinity, l = v.msgs.filter(m => m.i < end), out = l.slice(-50); return { m: out, more: l.length > out.length }; },
  send(c, b) {
    const v = get(b.c, c.key), x = clean(b.x, MAXLEN), g = b.g ? gifUrl(b.g.u) : null; if (b.g && !g) throw fail("GIFs can only come from GIPHY, Tenor or KLIPY"); const f = [...new Set(Array.isArray(b.f) ? b.f.map(String) : [])].slice(0, 4); if (!x && !g && !f.length) throw fail("Nothing to send");
    for (const i of f) if (!own(db.files, i) || db.files[i].k !== c.key || db.files[i].c !== v.id || db.files[i].sent) throw fail("That file didn't upload. Try again."); if (f.length) mayPost(c, v);
    if (SECRETS.test(x)) throw fail("Not sent: that contains a login token. Anyone who has it can take over your account, so never share it.");
    if (v.t === "ch") { const u = db.mute[c.key]; if (u > Date.now()) throw fail(`You're timed out from the channels for ${Math.ceil((u - Date.now()) / 6e4)} more min`, 403); }
    if (v.t === "dm") { const o = [...v.m, ...v.p].find(k => k !== c.key); if (!own(dir, o)) throw fail("That account doesn't exist anymore"); if (blocked(o, c.key)) throw fail("You can't message this person"); if (blocked(c.key, o)) throw fail("You blocked this person"); if (v.p.includes(o)) { if (!v.msgs.length && (db.prof[o] || {}).nodm) throw fail(nm(o) + " isn't taking messages from new people"); if (v.msgs.length >= 5) throw fail("Wait until they accept your message"); if (!v.msgs.length) limit(c.key, "newdm", 10, 36e5, "You've messaged a lot of new people. Try again later."); } }
    limit(c.key, "send", 7, 8000, "You're sending messages too fast");
    if (v.p && v.p.includes(c.key)) ops.accept(c, b);
    const m = { k: c.key }; if (x) m.x = x; if (f.length) m.f = f.map((i, n) => { const q = db.files[i], z = (Array.isArray(b.fs) && b.fs[n]) || []; q.sent = 1; return { i, n: q.n, s: q.s, p: q.p ? 1 : undefined, x: q.tmp, w: q.p ? size(z[0]) : undefined, h: q.p ? size(z[1]) : undefined }; }); if (g) m.g = { u: g, w: size(b.g.w), h: size(b.g.h), a: line(b.g.a, 80) }; const r = +b.r && v.msgs.find(y => y.i === +b.r); if (r && r.k) m.r = r.i;
    const first = v.t === "dm" && !v.msgs.length; if (first) { v.msgs.push(m); m.i = 0; pushConv(v); v.msgs.pop(); } add(v, m); (db.read[c.key] = db.read[c.key] || {})[v.id] = m.i; return { i: m.i };
  },
  edit(c, b) { const v = get(b.c, c.key, true), m = v.msgs.find(y => y.i === +b.i), x = clean(b.x, MAXLEN); if (!m || m.k !== c.key) throw fail("You can only edit your own messages", 403); if (!x || SECRETS.test(x)) throw fail("That can't be sent"); limit(c.key, "edit", 10, 2e4); m.x = x; m.e = 1; touch(); each(members(v), { e: "upd", c: v.id, m }); },
  del(c, b) {
    const v = own(db.conv, String(b.c)) ? db.conv[b.c] : null, n = v ? v.msgs.findIndex(y => y.i === +b.i) : -1; if (n < 0) throw fail("That message is already gone", 404); const m = v.msgs[n], rep = db.reports.some(r => r.c === v.id && r.i === m.i);
    if (!(m.k === c.key && seat(v, c.key)) && !(c.ban && (v.t === "ch" || rep))) throw fail("You can't delete that", 403);
    if (m.k !== c.key && (dir[m.k] || {}).role === "owner") throw fail("The owner's messages can't be deleted", 403);
    v.msgs.splice(n, 1); touch(); if (m.f) tidySoon(); each(v.t === "ch" ? conns.keys() : [...v.m, ...v.p], { e: "del", c: v.id, i: m.i });
  },
  react(c, b) { const v = get(b.c, c.key, true), m = v.msgs.find(y => y.i === +b.i), e = String(b.x || ""); if (!m || !m.k || e.length > 16 || !/^(\p{Extended_Pictographic}|\p{Regional_Indicator}{2})[\p{Extended_Pictographic}\p{Emoji_Modifier}\u200d\ufe0f\u20e3]*$/u.test(e)) throw fail("That reaction doesn't work"); limit(c.key, "react", 20, 1e4); m.re = m.re || {}; const l = m.re[e] || (Object.keys(m.re).length < 12 ? m.re[e] = [] : null); if (!l) throw fail("That message has enough reactions"); const at = l.indexOf(c.key); at < 0 ? l.push(c.key) : l.splice(at, 1); if (!l.length) delete m.re[e]; if (!Object.keys(m.re).length) delete m.re; touch(); each(members(v), { e: "upd", c: v.id, m }); },
  typing(c, b) { const v = get(b.c, c.key, true); if (Date.now() - (c.ty || 0) < 2000) return; c.ty = Date.now(); each(members(v), { e: "typing", c: v.id, k: c.key }, c); },
  read(c, b) { const v = get(b.c, c.key), r = db.read[c.key] = db.read[c.key] || {}, i = Math.min(+b.i || 0, lastId(v)); if (i > (r[v.id] || 0)) { r[v.id] = i; touch(); each([c.key], { e: "read", c: v.id, i }, c); } },
  async dm(c, b) { await refresh(); const o = userKey(b.u, c), id = "d:" + [c.key, o].sort().join(":"); if (blocked(c.key, o)) throw fail("You blocked this person"); limit(c.key, "dm", 30, 6e4); let v = db.conv[id]; if (!v) { v = db.conv[id] = { id, t: "dm", by: c.key, m: [c.key], p: [o], msgs: [], at: Date.now() }; } if (v.hid) v.hid = v.hid.filter(k => k !== c.key); return { c: view(v, c.key) }; },
  async group(c, b) { await refresh(); limit(c.key, "group", 5, 6e5, "You made a lot of groups. Wait a few minutes."); const v = { id: "g:" + rid(), t: "gr", name: line(b.name, 40) || nm(c.key) + "'s group", own: c.key, by: c.key, m: [c.key], p: [], msgs: [], at: Date.now() }; const list = (Array.isArray(b.us) ? b.us : []).slice(0, MAX_GROUP - 1); invite(c, v, list); db.conv[v.id] = v; note(v, `${nm(c.key)} made this group`); pushConv(v); return { c: view(v, c.key) }; },
  async invite(c, b) { await refresh(); const v = get(b.c, c.key, true); if (v.t !== "gr") throw fail("Only groups can have more people"); limit(c.key, "invite", 20, 6e5); if (!invite(c, v, [b.u]).length) throw fail("They're already in this group"); touch(); pushConv(v); },
  accept(c, b) { const v = get(b.c, c.key); if (seat(v, c.key) !== "ask") return; v.p = v.p.filter(k => k !== c.key); v.m.push(c.key); touch(); pushConv(v); if (v.t === "gr") note(v, `${nm(c.key)} joined`); },
  leave(c, b) {
    const v = get(b.c, c.key); if (v.t === "ch") throw fail("You can't leave a channel"); for (const o of conns.get(c.key)) if (o.call === v.id) leaveCall(o); const ask = seat(v, c.key) === "ask", all = [...v.m, ...v.p];
    if (v.t === "dm") { if (!ask && v.m.length + v.p.length > 1 && v.msgs.length) { v.hid = [...new Set([...(v.hid || []), c.key])]; touch(); each([c.key], { e: "gone", c: v.id }); return; } endCall(v.id); dropConv(v); each(all, { e: "gone", c: v.id }); return; }
    v.m = v.m.filter(k => k !== c.key); v.p = v.p.filter(k => k !== c.key); each([c.key], { e: "gone", c: v.id });
    if (!v.m.length) { dropConv(v); each(all, { e: "gone", c: v.id }); return; } if (v.own === c.key) v.own = v.m[0]; touch(); if (!ask) note(v, `${nm(c.key)} left`); pushConv(v);
  },
  rename(c, b) { const v = get(b.c, c.key, true), n = line(b.name, 40); if (v.t !== "gr" || !n) throw fail("Type a name for the group"); limit(c.key, "rename", 5, 6e4); v.name = n; note(v, `${nm(c.key)} named the group "${n}"`); pushConv(v); },
  kick(c, b) { const v = get(b.c, c.key, true), k = String(b.u); if (v.t !== "gr" || v.own !== c.key || k === c.key) throw fail("Only the group's owner can remove people", 403); if (!seat(v, k)) throw fail("They're not in this group"); const was = v.m.includes(k); v.m = v.m.filter(x => x !== k); v.p = v.p.filter(x => x !== k); for (const o of conns.get(k) || []) if (o.call === v.id) leaveCall(o, "You were removed from the group"); each([k], { e: "gone", c: v.id }); if (was) note(v, `${nm(c.key)} removed ${nm(k)}`); touch(); pushConv(v); },
  async prof(c, b) {
    limit(c.key, "prof", 12, 6e4, "Wait a moment before saving again"); const p = { ...(db.prof[c.key] || {}) }, put = (k, v) => { if (v) p[k] = v; else delete p[k]; };
    if (own(b, "dn")) { const d = line(b.dn, 24), low = d.toLowerCase(); if (d && low !== c.key && own(dir, low)) throw fail("That's somebody else's username"); put("dn", d); }
    if (own(b, "pro")) put("pro", line(b.pro, 30)); if (own(b, "bio")) put("bio", clean(b.bio, 300)); if (own(b, "say")) put("say", line(b.say, 80));
    for (const k of ["c1", "c2"]) if (own(b, k)) put(k, HEX(b[k])); if (own(b, "fr")) put("fr", FRAMES.includes(b.fr) ? b.fr : ""); if (own(b, "st")) put("st", ["idle", "dnd", "off"].includes(b.st) ? b.st : ""); if (own(b, "nodm")) put("nodm", b.nodm === true);
    for (const [k, max] of [["av", 40e3], ["bn", 90e3]]) if (own(b, k)) { if (b[k]) limit(c.key, "pic", 10, 36e5, "You changed your pictures a lot. Try again later."); put(k, !b[k] ? "" : String(b[k]).startsWith("data:") ? await keepPic(b[k], max) : gifUrl(b[k]) || p[k]); }
    if (SECRETS.test(JSON.stringify([p.dn, p.bio, p.say]))) throw fail("That contains a login token. Never share it."); db.prof[c.key] = p; touch(); showCard(c.key); return { u: card(c.key), nodm: !!p.nodm };
  },
  block(c, b) { const k = userKey(b.u, c), l = (db.block[c.key] || []).filter(x => x !== k); if (b.on) { l.push(k); const id = "d:" + [c.key, k].sort().join(":"); endCall(id); } db.block[c.key] = l; touch(); each([c.key], { e: "blocks", l }); },
  report(c, b) { limit(c.key, "report", 10, 36e5, "You've sent a lot of reports. Try again later."); const v = get(b.c, c.key), m = v.msgs.find(y => y.i === +b.i); if (!m || !m.k || m.k === c.key) throw fail("You can't report that"); if (!db.reports.some(r => r.i === m.i && r.by === c.key)) db.reports = [...db.reports, { id: rid(), at: Date.now(), by: c.key, c: v.id, i: m.i, k: m.k, x: m.x || "", g: m.g, f: m.f, why: line(b.why, 200) }].slice(-100); touch(); for (const [, s] of conns) for (const o of s) if (o.ban) o.ws.json({ e: "reports", n: db.reports.length }); },
  reports(c, b) { staffOnly(c); if (b.done) { db.reports = db.reports.filter(r => r.id !== b.done); touch(); tidySoon(); } return { l: [...db.reports].reverse() }; },
  timeout(c, b) { staffOnly(c); const k = userKey(b.u, c), r = dir[k].role; if (r === "owner" || (r === "admin" && c.role !== "owner")) throw fail("You can't time out that person", 403); const min = Math.max(0, Math.min(10080, Math.round(+b.min) || 0)); if (min) db.mute[k] = Date.now() + min * 6e4; else delete db.mute[k]; touch(); each([k], { e: "toast", x: min ? `A moderator timed you out from the channels for ${min} min` : "Your timeout is over" }); },
  async gif(c, b) { limit(c.key, "gif", 40, 6e4); return findGifs(b.src === "react" ? "react" : "giphy", line(b.s, 50), Math.max(0, Math.min(4900, +b.pos || 0))); },
  async gifkey(c, b) { if (c.role !== "owner") throw fail("Only the owner can do that", 403); const k = String(b.key || "").trim(); if (k && !/^[A-Za-z0-9]{16,64}$/.test(k)) throw fail("That doesn't look like a GIPHY API key"); if (k) try { await getJson(`${GIPHY}/v1/gifs/trending?${new URLSearchParams({ api_key: k, limit: 1 })}`); } catch (e) { throw fail(e.status === 401 || e.status === 403 ? "GIPHY says that key isn't valid" : "Couldn't reach GIPHY to check the key"); } await accounts.setConf("giphy", k ? { key: accounts.seal(k) } : null); gKeyAt = 0; everyone({ e: "giphy", on: !!(await giphyKey()) }); },
  call: (c, b) => joinCall(c, String(b.c), b.video === true),
  hang(c) { leaveCall(c); },
  decline(c, b) { const x = calls.get(String(b.c)); if (!x || !x.rung.delete(c.key)) return; each([c.key], { e: "unring", c: b.c }); const v = db.conv[b.c]; if (v && v.t === "dm" && x.peers.size < 2) endCall(v.id); },
  state(c, b) { if (!c.call) return; c.cs = { mic: b.mic === true, cam: b.cam === true, scr: b.scr === true }; tellCall(c.call); },
  sb(c, b) { const x = c.call && calls.get(c.call), s = String(b.s); if (!x || !BOARD.has(s)) throw fail("The soundboard works during a call"); limit(c.key, "sb", 6, 1e4, "Give the soundboard a second"); for (const o of x.peers.values()) if (o !== c) o.ws.json({ e: "sb", n: c.peer, s }); },
  need(c, b) { const x = c.call && calls.get(c.call), o = x && x.peers.get(+b.n); if (!o || o === c) return; c.need.set(+b.n, 1); if (Date.now() - (o.asked || 0) > 500) { o.asked = Date.now(); o.ws.json({ e: "key" }); } },
};

async function hello(c, b, req) {
  const s = await accounts.chatUser({ token: b.token, device: b.device, cookie: req.headers.cookie }); if (!s) { c.ws.json({ e: "out" }); return c.ws.gone(); }
  await start(); await refresh(); if (!c.ws.open) return;
  if (db.made[s.key] && db.made[s.key] !== s.created) forget(s.key); db.made[s.key] = s.created;
  if ((conns.get(s.key) || new Set()).size >= 6) { c.ws.json({ e: "toast", x: "RatChat is open in too many places" }); return c.ws.gone(); }
  Object.assign(c, { key: s.key, role: s.role, ban: s.ban, auth: { token: b.token, device: b.device, cookie: req.headers.cookie } });
  const was = conns.has(c.key); if (!was) conns.set(c.key, new Set()); conns.get(c.key).add(c); if (!was) showCard(c.key);
  const list = Object.values(db.conv).filter(v => visible(v, c.key));
  c.ws.json({ e: "ready", me: card(c.key), ban: c.ban, nodm: !!(db.prof[c.key] || {}).nodm, st: (db.prof[c.key] || {}).st || "on", convs: list.map(v => view(v, c.key)), users: [...new Set([...[...conns.keys()].filter(isOn), ...list.flatMap(v => v.t === "ch" ? [] : [...v.m, ...v.p])])].slice(0, 400).map(card), blocks: db.block[c.key] || [], giphy: !!(await giphyKey()), react: REACT, saved: accounts.canStore, reports: c.ban ? db.reports.length : 0 });
  for (const [id, x] of calls) if (x.rung.has(c.key)) c.ws.json({ e: "ring", ...ringView(id, x) });
}
function bye(c) { if (!c.key) return; leaveCall(c); const s = conns.get(c.key); if (!s) return; s.delete(c); if (!s.size) { conns.delete(c.key); showCard(c.key); } }

let total = 0;
function upgrade(req, socket) {
  if (req.url !== "/chat/ws") return false;
  let from = ""; try { from = new URL(req.headers.origin).host; } catch (_) {}
  const key = req.headers["sec-websocket-key"], ours = from && (from === req.headers.host || from === req.headers["x-forwarded-host"]);
  if (!ours || !key || total >= 600) { socket.destroy(); return true; }
  socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + crypto.createHash("sha1").update(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64") + "\r\n\r\n");
  const ws = new Sock(socket), c = { ws, key: null, call: null, need: new Map(), cs: {}, mAt: 0, mN: 0, n: 0, nAt: 0 }; total++;
  const late = setTimeout(() => { if (!c.key) ws.gone(); }, 15e3); late.unref();
  ws.onclose = () => { total--; clearTimeout(late); clearInterval(c.beat); bye(c); };
  c.beat = setInterval(async () => { // still there, still allowed in?
    if (Date.now() - ws.seen > 70e3) return ws.gone(); ws.raw(9, Buffer.alloc(0));
    if (c.auth) try { const s = await accounts.chatUser(c.auth); if (!s) { ws.json({ e: "out" }); return ws.gone(); } c.role = s.role; c.ban = s.ban; } catch (_) {}
  }, +process.env.CHAT_BEAT_MS || 25e3); c.beat.unref();
  ws.onbin = d => { if (c.key) media(c, d); };
  ws.ontext = async t => {
    let b; try { b = JSON.parse(t); } catch (_) { return ws.gone(); } if (!b || typeof b !== "object") return ws.gone();
    if (!c.key) { if (c.busy || b.o !== "hello") return; c.busy = true; try { await hello(c, b, req); } catch (e) { ws.json({ e: "toast", x: e.shown ? e.message : "Chat didn't start, try again" }); ws.gone(); if (!e.shown) console.error("chat:", e); } return; }
    if (Date.now() - c.nAt > 1e4) { c.nAt = Date.now(); c.n = 0; } if (++c.n > 200) return ws.gone();
    try { if (!own(ops, b.o)) throw fail("Unknown request"); const r = await ops[b.o](c, b); if (b.q) ws.json({ q: b.q, ok: 1, ...(r || {}) }); }
    catch (e) { if (!e.shown) console.error("chat:", e); if (b.q) ws.json({ q: b.q, err: e.shown ? e.message : "Something went wrong, try again" }); }
  };
  return true;
}
function handle(req, res) {
  const g = MINE.exec((req.url || "").split("?")[0]);
  if (g) { reactGif(g[1], g[2]).catch(() => null).then(b => { if (!b) { res.writeHead(404); return res.end(); } res.writeHead(200, { "content-type": "image/gif", "content-length": b.length, "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff" }); res.end(b); }); return true; }
  const q = /^\/api\/chat\/(playing|decline)$/.exec((req.url || "").split("?")[0]); if (q) { api(req, res, q[1]); return true; }
  const f = /^\/chatfile(?:\/([0-9a-f]{24}))?$/.exec((req.url || "").split("?")[0]); if (f) { fileRoute(req, res, f[1]); return true; }
  const m = /^\/chatpic\/([0-9a-f]{20})$/.exec((req.url || "").split("?")[0]); if (!m) return false;
  start().then(() => loadPic(m[1])).then(p => { if (!p) { res.writeHead(404); return res.end(); } res.writeHead(200, { "content-type": p.type, "content-length": p.buf.length, "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'" }); res.end(p.buf); }).catch(() => { if (!res.headersSent) res.writeHead(503); res.end(); });
  return true;
}
// the desktop asks this with its normal check, so messages and calls are noticed while RatChat is closed
accounts.onPoll(k => { if (!ready || conns.has(k)) return null; let n = 0, ring = null; for (const c of Object.values(db.conv)) if (c.t !== "ch" && visible(c, k)) { const r = (db.read[k] || {})[c.id] || 0; n += c.msgs.filter(m => m.k && m.i > r && m.k !== k && !blocked(k, m.k)).length; } for (const [id, x] of calls) if (x.rung.has(k) && (db.prof[k] || {}).st !== "dnd") ring = { ...ringView(id, x), by: nm(x.by) }; return n || ring ? { n, ring } : null; });
start().catch(() => {});
const closeAll = () => { for (const s of [...conns.values()]) for (const c of [...s]) c.ws.gone(); };
module.exports = { handle, upgrade, closeAll, Sock, hidden: k => !!db && !!db.prof && (db.prof[k] || {}).st === "off" };
