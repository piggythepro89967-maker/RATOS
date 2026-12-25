// RatOS accounts: sign up / sign in, owner + admin roles, stored as JSON in a private GitHub repo.
// Plain module (never listens on a port). server.js calls handle() before the proxy.
//
// Environment variables (set them on your host, NEVER put them in the code or in the repo):
//   GITHUB_TOKEN   fine-grained token, only the data repo, permission "Contents: Read and write"
//   GITHUB_REPO    "your-name/ratos-data"  (a PRIVATE repo used only for this file)
//   GITHUB_BRANCH  optional, branch to write to (must allow direct commits from the token)
//   GITHUB_PATH    optional, file path in the repo (default accounts.json)
//   SESSION_SECRET long random string used to sign login sessions (logins reset on restart without it)
//   OWNER_USERNAME optional, this username becomes the owner; if unset the first account created is the owner
// Without GITHUB_TOKEN + GITHUB_REPO, accounts are saved to ./data/accounts.json (lost if the host wipes its disk).
const crypto = require("crypto"), fs = require("fs"), path = require("path");

const GH = { token: process.env.GITHUB_TOKEN, repo: process.env.GITHUB_REPO, branch: process.env.GITHUB_BRANCH, file: process.env.GITHUB_PATH || "accounts.json", api: process.env.GITHUB_API || "https://api.github.com" };
const useGH = !!(GH.token && GH.repo);
const LOCAL = path.join(__dirname, "data", "accounts.json");
const SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex");
const OWNER = (process.env.OWNER_USERNAME || "").toLowerCase();
const DAY = 864e5, SESSION_DAYS = 14;

// ---- storage (read-modify-write, one at a time) ----
let cache = null, cacheAt = 0, queue = Promise.resolve();
const ghUrl = () => `${GH.api}/repos/${GH.repo}/contents/${encodeURI(GH.file)}`;
const ghHead = () => ({ authorization: "Bearer " + GH.token, accept: "application/vnd.github+json", "user-agent": "ratos-accounts", "x-github-api-version": "2022-11-28" });
async function ghRead() {
  const r = await fetch(ghUrl() + (GH.branch ? "?ref=" + encodeURIComponent(GH.branch) : ""), { headers: ghHead() });
  if (r.status === 404) return { db: { users: {} }, sha: null };
  if (!r.ok) throw new Error("GitHub read failed (" + r.status + ")");
  const j = await r.json();
  return { db: JSON.parse(Buffer.from(j.content, "base64").toString("utf8")), sha: j.sha };
}
// "[skip render]": when the data lives in the same repo as the site, saving must not redeploy (and restart) the server
async function ghWrite(db, sha, msg) {
  const body = { message: msg + " [skip render]", content: Buffer.from(JSON.stringify(db, null, 2)).toString("base64") };
  if (sha) body.sha = sha; if (GH.branch) body.branch = GH.branch;
  const r = await fetch(ghUrl(), { method: "PUT", headers: { ...ghHead(), "content-type": "application/json" }, body: JSON.stringify(body) });
  if (r.status === 409 || r.status === 422) { const e = new Error("conflict"); e.conflict = true; throw e; }
  if (!r.ok) throw new Error("GitHub write failed (" + r.status + ")");
}
async function load(fresh) {
  if (!fresh && cache && Date.now() - cacheAt < 20000) return cache;
  if (useGH) cache = (await ghRead()).db;
  else { try { cache = JSON.parse(fs.readFileSync(LOCAL, "utf8")); } catch (_) { cache = { users: {} }; } }
  cacheAt = Date.now(); return cache;
}
// fn(db) mutates the data and may return a value or throw; the change is committed only if fn succeeds
function update(msg, fn) {
  const run = async () => {
    for (let i = 0; i < 4; i++) {
      if (useGH) {
        const { db, sha } = await ghRead(); tidy(db); const out = await fn(db);
        try { await ghWrite(db, sha, msg); cache = db; cacheAt = Date.now(); return out; } catch (e) { if (!e.conflict) throw e; }
      } else {
        const db = structuredClone(await load(true)); tidy(db); const out = await fn(db); // a copy, so a refused change leaves nothing behind
        fs.mkdirSync(path.dirname(LOCAL), { recursive: true }); fs.writeFileSync(LOCAL, JSON.stringify(db, null, 2)); cache = db; cacheAt = Date.now(); return out;
      }
    }
    throw new Error("Could not save, try again");
  };
  const p = queue.then(run, run); queue = p.catch(() => {}); return p;
}

// ---- other saved files (RatChat): next to the accounts file, or in ./data. Saves wait in the same line as account saves, so they never clash. ----
const beside = n => { const d = path.posix.dirname(GH.file); return (d === "." ? "" : d + "/") + n; };
const fileUrl = n => `${GH.api}/repos/${GH.repo}/contents/${encodeURI(beside(n))}`, refQ = GH.branch ? "?ref=" + encodeURIComponent(GH.branch) : "";
const canStore = !useGH || !!process.env.SESSION_SECRET; // on GitHub only encrypted, and that needs a secret that stays the same
async function fileMeta(n) { const r = await fetch(fileUrl(n) + refQ, { headers: ghHead() }); if (r.status === 404) return null; if (!r.ok) throw new Error("GitHub read failed (" + r.status + ")"); return r.json(); }
async function fileRead(n) {
  if (!useGH) { try { return fs.readFileSync(path.join(__dirname, "data", n), "utf8"); } catch (_) { return null; } }
  const j = await fileMeta(n); return j ? Buffer.from(j.content || "", "base64").toString("utf8") : null;
}
function fileWrite(n, text, msg) {
  const run = async () => {
    if (!useGH) { const f = path.join(__dirname, "data", n); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + ".new", text, { mode: 0o600 }); fs.renameSync(f + ".new", f); return; }
    for (let i = 0; i < 4; i++) {
      const m = await fileMeta(n), body = { message: msg + " [skip render]", content: Buffer.from(text).toString("base64") }; if (m) body.sha = m.sha; if (GH.branch) body.branch = GH.branch;
      const r = await fetch(fileUrl(n), { method: "PUT", headers: { ...ghHead(), "content-type": "application/json" }, body: JSON.stringify(body) }); if (r.ok) return; if (r.status !== 409 && r.status !== 422) throw new Error("GitHub write failed (" + r.status + ")");
    }
    throw new Error("Could not save, try again");
  };
  const p = queue.then(run, run); queue = p.catch(() => {}); return p;
}

// ---- passwords + sessions ----
const hashPw = (pw, salt) => new Promise((ok, no) => crypto.scrypt(pw, salt, 64, { N: 16384 }, (e, k) => e ? no(e) : ok(k.toString("hex"))));
const same = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const b64 = s => Buffer.from(s).toString("base64url");
const sign = s => crypto.createHmac("sha256", SECRET).update(s).digest("base64url");
const mint = u => { const p = b64(JSON.stringify({ u, exp: Date.now() + SESSION_DAYS * DAY })); return p + "." + sign(p); };
function who(req) {
  const t = (req.headers.authorization || "").replace(/^Bearer /, ""), [p, s] = t.split(".");
  if (!p || !s || !same(sign(p), s)) return null;
  try { const d = JSON.parse(Buffer.from(p, "base64url").toString()); return d.exp > Date.now() ? d.u : null; } catch (_) { return null; }
}
const roleOf = (key, u) => (OWNER && key === OWNER) || u.role === "owner" ? "owner" : u.role === "admin" ? "admin" : "user";
// Moderation rights. The owner always has them; an admin only has what the owner switched on for them.
const canDo = (key, u, what) => { const r = roleOf(key, u); return r === "owner" || (r === "admin" && !!(u.perms && u.perms[what])); };
const rights = (key, u) => ({ ban: canDo(key, u, "ban"), prank: canDo(key, u, "prank") });
const pub = (key, u) => { const b = liveBan(u.banned); return { username: u.name, role: roleOf(key, u), can: rights(key, u), created: u.created, banned: b ? { reason: b.reason, until: b.until || null } : null }; };

// ---- visitor address (only used to slow down password guessing, never saved and never used for bans) ----
// Behind a proxy (Render etc.) the real visitor IP is in X-Forwarded-For. TRUST_PROXY_HOPS = how many proxies sit in front of the server (default 1).
const HOPS = Math.max(0, Number(process.env.TRUST_PROXY_HOPS ?? 1));
function clientIp(req) {
  const f = String(req.headers["x-forwarded-for"] || "").split(",").map(x => x.trim()).filter(Boolean);
  return (HOPS && f.length ? f[Math.max(0, f.length - HOPS)] : req.socket.remoteAddress) || "?";
}

// ---- bans: always tied to an account ----
// u.banned = { reason, at, by, until }. until = null means permanent; a temporary ban ends by itself when the time passes.
// A ban also covers the browsers that account signed in on, so a banned person can't just make a new account.
// db.gone[key] keeps the ban of an account that was deleted while banned, so the name can't be taken again.
const liveBan = b => b && (!b.until || Date.parse(b.until) > Date.now()) ? b : null;
const cookieDev = req => (/(?:^|;\s*)rdev=([a-f0-9]{32})(?:;|$)/.exec(req.headers.cookie || "") || [])[1] || "";
const devId = req => { const d = String(req.headers["x-device"] || ""); return /^[a-f0-9]{16,64}$/.test(d) ? d : cookieDev(req); };
const devBans = db => { const b = db.bans || (db.bans = {}); return b.devices || (b.devices = {}); };
const banHit = (db, req) => { const d = devId(req), all = (db.bans && db.bans.devices) || {}; return d && Object.hasOwn(all, d) ? liveBan(all[d]) : null; };
const remember = (u, req) => { const d = devId(req); u.devices = u.devices || []; if (!d || u.devices.includes(d)) return false; u.devices = [...u.devices, d].slice(-10); return true; };
function tidy(db) { // runs before every save: drops bans that ran out and everything the old network (IP) bans stored
  db.users = db.users || {};
  if (db.bans) delete db.bans.ips;
  for (const u of Object.values(db.users)) { delete u.ips; if (u.banned) { delete u.banned.ip; if (!liveBan(u.banned)) delete u.banned; } if (u.locked && !liveBan(u.locked)) delete u.locked; }
  const dv = devBans(db); for (const [d, b] of Object.entries(dv)) if (!liveBan(b)) delete dv[d];
  if (db.gone) for (const [k, b] of Object.entries(db.gone)) if (!liveBan(b)) delete db.gone[k];
}
// ---- timeouts: some or all apps are locked for a while. u.locked = { until, apps, by, reason, at }; apps ["*"] = every app ----
// It also covers the browsers that account used, so a new account doesn't get around it. Admins and the owner only get their own.
const lockOf = (db, k, req) => { const u = db.users[k]; let l = u && liveBan(u.locked); if (!l && u && roleOf(k, u) === "user") { const d = devId(req); if (d) for (const x of Object.values(db.users)) if (x.locked && liveBan(x.locked) && (x.devices || []).includes(d)) l = x.locked; } return l ? { left: Date.parse(l.until) - Date.now(), apps: l.apps, reason: l.reason, by: (db.users[l.by] || {}).name || "the owner" } : null; };
// ---- things the owner sends to a signed-in page; handed over with its next poll ----
const orders = new Map(), ORDERS = new Set(["say", "open", "close", "signout"]);
function banList(db) {
  const out = new Map(), nm = k => (Object.hasOwn(db.users, k) ? db.users[k].name : k);
  const add = (k, b, name) => { if (liveBan(b) && !out.has(k)) out.set(k, { username: name || nm(k), reason: b.reason, at: b.at, until: b.until || null, by: b.by ? nm(b.by) : "", deleted: !Object.hasOwn(db.users, k) }); };
  for (const [k, u] of Object.entries(db.users)) add(k, u.banned);
  for (const [k, b] of Object.entries(db.gone || {})) add(k, b, b.name);
  for (const b of Object.values((db.bans && db.bans.devices) || {})) if (b.user) add(b.user, b);
  return [...out.values()].sort((a, b) => (a.at < b.at ? 1 : -1));
}
const log = (db, by, act, target, detail) => { db.audit = [...(db.audit || []), { at: new Date().toISOString(), by: (db.users[by] || {}).name || by, act, target: target || "", detail: detail || "" }].slice(-300); };

// ---- admin PIN ----
// There is no default PIN: until the owner makes one, moderation is switched off. Only a salted scrypt hash is saved. With SESSION_SECRET
// set, the PIN is also mixed with that secret first, so the saved hash can't be guessed by somebody who only has the data file.
const PEPPER = !!process.env.SESSION_SECRET;
const pinHash = (pin, salt, pep) => hashPw(pep ? crypto.createHmac("sha256", SECRET).update("pin:" + pin).digest("hex") : pin, salt);
const pinOf = db => (db.security && db.security.pin) || null;
const badPin = p => !/^\d{6,12}$/.test(p) ? "The PIN must be 6 to 12 digits" : /^(\d)\1+$/.test(p) || "01234567890123".includes(p) || "98765432109876".includes(p) ? "That PIN is too easy to guess" : "";
const UNLOCK = 10 * 6e4, unlocked = new Map(), pinTries = new Map(); // unlocks belong to one sign-in and live in memory only
const sessKey = req => (req.headers.authorization || "").replace(/^Bearer /, "").split(".")[1] || "";
const unlockLeft = req => { const k = sessKey(req), t = unlocked.get(k); if (!t) return 0; const left = t - Date.now(); if (left <= 0) { unlocked.delete(k); return 0; } return left; };
function pinWait(me) { const t = pinTries.get(me); return t && t.until > Date.now() ? Math.ceil((t.until - Date.now()) / 6e4) : 0; }
function pinTry(me) { const t = pinTries.get(me) || { n: 0, until: 0 }; if (t.until && t.until <= Date.now()) { t.n = 0; t.until = 0; } if (++t.n >= 5) t.until = Date.now() + 15 * 6e4; pinTries.set(me, t); } // counted before checking, so parallel guesses don't help

// ---- tiny rate limit (per IP) ----
const bad = new Map();
function failCount(k) { const a = (bad.get(k) || []).filter(t => Date.now() - t < 6e4); bad.set(k, a); return a.length; }
const tooManyFails = (req, key) => failCount(clientIp(req) + "|" + key) >= 8 || failCount(clientIp(req)) >= 60;
function noteFail(req, key) { for (const k of [clientIp(req) + "|" + key, clientIp(req)]) { failCount(k); bad.get(k).push(Date.now()); } if (bad.size > 8000) bad.clear(); }
const hits = new Map();
function limited(req, max) {
  const ip = clientIp(req), now = Date.now(), a = (hits.get(ip) || []).filter(t => now - t < 6e4);
  a.push(now); hits.set(ip, a); if (hits.size > 5000) hits.clear(); return a.length > max;
}

const send = (res, code, obj) => { res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store" }); res.end(JSON.stringify(obj)); };
const readBody = req => new Promise((ok, no) => { let b = ""; req.on("data", c => { b += c; if (b.length > 8192) { no(new Error("too big")); req.destroy(); } }); req.on("end", () => { try { ok(JSON.parse(b || "{}")); } catch (_) { no(new Error("bad json")); } }); req.on("error", no); });
const NAME = /^[A-Za-z0-9_.-]{3,20}$/;
const PUBLIC_PW = new Set(["rat is the best"]); // the old lock-screen password, readable by anyone who viewed the page source

// ---- pranks: harmless screen effects. Running ones live in memory; a short history is saved ----
const seen = new Map(), active = new Map(), PRANKS = { message: 1, notify: 1, rainbow: 1, confetti: 1, tilt: 1, comic: 1, rats: 1, loose: 1, jumpscare: 1, virus: 1, ransom: 1, idiot: 1 };
let hist = null, histT = 0, histDirty = false; // [{ id, type, msg, target, by, at, secs, ended, how }]
const history = db => hist || (hist = [...(db.prankLog || [])]);
const isLive = k => seen.has(k) && Date.now() - seen.get(k).at < 25e3;
function saveHist(now) { // saved in batches, so a burst of pranks is one save
  histDirty = true; if (histT && !now) return; clearTimeout(histT); histT = 0;
  const go = () => { histT = 0; if (!histDirty) return; histDirty = false; return update("prank history", d => { d.prankLog = hist.slice(-200); }).catch(e => { histDirty = true; console.error("accounts:", e.message); }); };
  if (now) return go(); histT = setTimeout(go, 15e3); histT.unref();
}
function endPrank(p, how) { active.delete(p.id); const h = hist && hist.find(x => x.id === p.id); if (h && !h.ended) { h.ended = new Date().toISOString(); h.how = how; saveHist(); } }
function sweep() { for (const p of active.values()) if (p.ends <= Date.now()) endPrank(p, "time ran out"); }
setInterval(sweep, 1000).unref();
// ---- looks: each account's theme, colours and browser theme, so they come back on any computer ----
// Only plain settings are kept (no pictures, no typed text). Saved in batches, because every save is a commit.
const looks = new Map(); let looksT = 0;
const LOOK_KEYS = ["at", "theme", "look", "align", "one", "glass", "motion", "fps", "h24", "web"];
// the RatOS profile: a name and a status line in the person's own words, two colours and a built-in picture. Only they get it back.
function cleanProf(v) { if (!v || typeof v !== "object") return undefined; const t = (s, n) => typeof s === "string" ? s.replace(/[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u2028-\u202e\u2066-\u2069]/g, "").trim().slice(0, n) : "", c = x => /^#[\da-f]{6}$/i.test(x) ? x : ""; return { n: t(v.n, 24), say: t(v.say, 80), c1: c(v.c1), c2: c(v.c2), av: /^a\d{1,2}$/.test(v.av) ? v.av : "" }; }
function cleanLook(v, depth = 0) { // copies only small numbers, switches and short code words; everything else is dropped
  if (typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v))) return v;
  if (typeof v === "string") return /^[\w#:.-]{0,40}$/.test(v) ? v : undefined;
  if (!v || typeof v !== "object" || Array.isArray(v) || depth > 5) return undefined;
  const out = {}; for (const [k, x] of Object.entries(v).slice(0, 40)) { if (!/^[a-z]\w{0,20}$/i.test(k) || k === "constructor" || k === "title" || k === "img") continue; const y = cleanLook(x, depth + 1); if (y !== undefined) out[k] = y; }
  return out;
}
function saveLooks(now) {
  if (looksT && !now) return; clearTimeout(looksT); looksT = 0;
  const go = () => { looksT = 0; if (!looks.size) return; const batch = [...looks]; return update("saved looks", d => { for (const [k, v] of batch) if (Object.hasOwn(d.users, k)) d.users[k].prefs = v; }).then(() => { for (const [k, v] of batch) if (looks.get(k) === v) looks.delete(k); }).catch(e => { console.error("accounts:", e.message); saveLooks(); }); };
  if (now) return go(); looksT = setTimeout(go, 60e3); looksT.unref();
}
let askHook = null; // remote.js: is the owner asking to see this desktop?
let pollHook = null; // RatChat adds unread messages and ringing calls to the poll
const take = k => { const l = orders.get(k); orders.delete(k); return l ? l.filter(o => Date.now() - o.at < 6e4) : undefined; };
const fail = (msg, code) => Object.assign(new Error(msg), { code });
const st = e => typeof e.code === "number" ? e.code : 500;

async function route(req, res, url) {
  const act = url.pathname.slice("/api/auth/".length), GET = req.method === "GET";
  if (!GET && req.method !== "POST") return send(res, 405, { error: "Use GET or POST" });
  if (GET && !["status", "me", "users", "check", "poll", "online", "bans", "audit", "timeouts", "security", "pranks", "prefs"].includes(act)) return send(res, 404, { error: "Not found" });
  if (GET && act === "status") return send(res, 200, { storage: useGH ? "github" : "local", ownerReset: resetState });
  const banned = b => send(res, 403, { banned: true, reason: b.reason || "No reason given", until: b.until || null });
  const banOf = (db, u) => (u && liveBan(u.banned)) || banHit(db, req);

  if (GET && act === "check") { // called when the page opens: is this device (or signed-in account) banned?
    const db = await load(), k = who(req), hit = banOf(db, k && db.users[k]); if (hit) return banned(hit);
    return send(res, 200, { banned: false });
  }
  if (GET && act === "me") {
    const k = who(req); if (!k) return send(res, 401, { error: "Not signed in" });
    const db = await load(), u = db.users[k]; if (!u) return send(res, 401, { error: "Account no longer exists" });
    const hit = banOf(db, u); if (hit) return banned(hit);
    return send(res, 200, { ...pub(k, u), lock: lockOf(db, k, req) });
  }
  if (GET && act === "poll") { // signed-in pages call this every few seconds: marks them online + hands over pending pranks
    const k = who(req), db = await load(), u = k && db.users[k]; if (!u) return send(res, 401, { error: "Not signed in" });
    const hit = banOf(db, u); if (hit) return banned(hit);
    seen.set(k, { name: u.name, at: Date.now() }); sweep();
    return send(res, 200, { role: roleOf(k, u), can: rights(k, u), pranks: [...active.values()].filter(p => p.key === k).map(p => ({ id: p.id, type: p.type, msg: p.msg, by: p.by, secs: p.secs, left: p.ends - Date.now() })), chat: pollHook ? pollHook(k) : undefined, lock: lockOf(db, k, req), ask: askHook ? askHook(k) : undefined, orders: take(k) });
  }

  if (act === "register" || act === "login") {
    if (act === "register" && limited(req, 30)) return send(res, 429, { error: "Too many tries, wait a minute" });
    const b = await readBody(req), name = String(b.username || "").trim(), pw = String(b.password || ""), key = name.toLowerCase();
    if (act === "login" && tooManyFails(req, key)) return send(res, 429, { error: "Too many wrong tries, wait a minute" });
    const db0 = await load(true), hit = banHit(db0, req); if (hit) return banned(hit); // a banned account's browser: ban screen, no new accounts
    if (act === "register") {
      if (!NAME.test(name)) return send(res, 400, { error: "Username: 3-20 letters, numbers, . _ -" });
      if (pw.length < 8 || pw.length > 200) return send(res, 400, { error: "Password must be at least 8 characters" });
      if (PUBLIC_PW.has(pw.trim().toLowerCase())) return send(res, 400, { error: "That password was public (it used to be in the website's code). Pick a different one." });
      const salt = crypto.randomBytes(16).toString("hex"), hash = await hashPw(pw, salt);
      try {
        const role = await update("new account", db => {
          if (Object.hasOwn(db.users, key) || (db.gone && Object.hasOwn(db.gone, key))) throw fail("That username is taken", 409);
          const first = !Object.keys(db.users).length && !OWNER;
          const u = db.users[key] = { name, salt, hash, role: first ? "owner" : "user", created: new Date().toISOString() };
          remember(u, req); return roleOf(key, u);
        });
        return send(res, 200, { token: mint(key), username: name, role, can: { ban: role === "owner", prank: role === "owner" } });
      } catch (e) { return send(res, st(e), { error: e.message }); }
    }
    const u = Object.hasOwn(db0.users, key) ? db0.users[key] : null;
    const hash = await hashPw(pw, u ? u.salt : "0".repeat(32)); // same work whether or not the user exists
    if (!u || !same(hash, u.hash)) { noteFail(req, key); return send(res, 401, { error: "Wrong username or password" }); }
    if (liveBan(u.banned)) return banned(u.banned);
    if (remember(u, req)) update("device seen", d => { const x = d.users[key]; if (x) remember(x, req); }).catch(() => {});
    return send(res, 200, { token: mint(key), username: u.name, role: roleOf(key, u), can: rights(key, u) });
  }

  // everything below needs a signed-in account that isn't banned
  const me = who(req), db = await load(), mu = me && Object.hasOwn(db.users, me) ? db.users[me] : null, mr = mu ? roleOf(me, mu) : null;
  if (!mr) return send(res, 401, { error: "Not signed in" });
  const hit = banOf(db, mu); if (hit) return banned(hit);

  if (act === "prank-done" && !GET) { // the person who got pranked closed it themselves
    const b = await readBody(req), p = active.get(String(b.id)); if (p && p.key === me) endPrank(p, b.finished === true ? "finished" : "closed by them");
    return send(res, 200, { ok: true });
  }
  if (act === "prefs") { // your own looks, nobody else's
    if (GET) return send(res, 200, { prefs: looks.get(me) || mu.prefs || null });
    const b = await readBody(req), p = cleanLook(Object.fromEntries(LOOK_KEYS.filter(k => Object.hasOwn(b, k)).map(k => [k, b[k]]))), pf = cleanProf(b.prof); if (pf) p.prof = pf;
    if (JSON.stringify(p).length > 6000) return send(res, 413, { error: "Those settings are too big to save" });
    p.at = Math.min(Number(p.at) || 0, Date.now()); if (JSON.stringify(p) !== JSON.stringify(looks.get(me) || mu.prefs)) { looks.set(me, p); saveLooks(); }
    return send(res, 200, { ok: true, at: p.at });
  }
  if (mr === "user") return send(res, 403, { error: "Admins only" });
  const can = rights(me, mu), owner = mr === "owner", pin = pinOf(db);

  if (GET && act === "users") return send(res, 200, { users: Object.entries(db.users).map(([k, u]) => pub(k, u)).sort((a, b) => a.created < b.created ? -1 : 1) });
  if (GET && act === "security") return send(res, 200, { pinSet: !!pin, pinAt: pin ? pin.at : null, unlockedFor: unlockLeft(req), can, owner });
  if (GET && (act === "bans" || act === "audit" || act === "timeouts")) {
    if (!can.ban) return send(res, 403, { error: "The owner hasn't given you moderation rights" });
    if (act === "timeouts") return send(res, 200, { timeouts: Object.values(db.users).filter(u => liveBan(u.locked)).map(u => ({ username: u.name, until: u.locked.until, apps: u.locked.apps, reason: u.locked.reason, by: (db.users[u.locked.by] || {}).name || u.locked.by })) });
    return send(res, 200, act === "bans" ? { bans: banList(db) } : { audit: [...(db.audit || [])].reverse() });
  }
  if (GET && (act === "online" || act === "pranks")) {
    if (!can.prank) return send(res, 403, { error: "The owner hasn't given you prank rights" });
    sweep();
    if (act === "online") return send(res, 200, { users: [...seen].filter(([k]) => k !== me && isLive(k) && db.users[k] && (owner || roleOf(k, db.users[k]) === "user")).map(([, v]) => v.name) });
    return send(res, 200, { active: [...active.values()].map(p => ({ id: p.id, type: p.type, msg: p.msg, target: p.target, by: p.by, left: p.ends - Date.now() })), history: [...history(db)].reverse().slice(0, 100) });
  }
  if (GET) return send(res, 404, { error: "Not found" });

  const b = await readBody(req), key = String(b.username || "").trim().toLowerCase();
  const guard = async fn => { try { await fn(); send(res, 200, { ok: true }); } catch (e) { send(res, st(e), { error: e.message }); } };

  // -- PIN --
  if (act === "pin") { // owner makes or changes the PIN; the account password is needed so an open, unattended screen isn't enough
    if (!owner) return send(res, 403, { error: "Only the owner can set the PIN" });
    if (tooManyFails(req, me)) return send(res, 429, { error: "Too many wrong tries, wait a minute" });
    const p = String(b.pin || ""), why = badPin(p); if (why) return send(res, 400, { error: why });
    noteFail(req, me);
    if (!same(await hashPw(String(b.password || ""), mu.salt), mu.hash)) return send(res, 403, { error: "Wrong account password" });
    const salt = crypto.randomBytes(16).toString("hex"), hash = await pinHash(p, salt, PEPPER);
    return guard(async () => { await update("admin PIN", d => { const had = !!pinOf(d); d.security = { ...(d.security || {}), pin: { salt, hash, pep: PEPPER, at: new Date().toISOString() } }; log(d, me, had ? "changed the PIN" : "created the PIN"); }); unlocked.clear(); pinTries.clear(); });
  }
  if (act === "lock") { unlocked.delete(sessKey(req)); return send(res, 200, { ok: true }); }
  if (act === "unlock") {
    if (!can.ban) return send(res, 403, { error: "The owner hasn't given you moderation rights" });
    if (!pin) return send(res, 423, { pin: "setup", error: "The owner has to create an admin PIN first" });
    const w = pinWait(me); if (w) return send(res, 429, { error: `Too many wrong PINs. Try again in ${w} minute${w > 1 ? "s" : ""}.` });
    pinTry(me);
    if (!same(await pinHash(String(b.pin || ""), pin.salt, pin.pep), pin.hash)) return send(res, 403, { error: "Wrong PIN" });
    pinTries.delete(me); if (unlocked.size > 1000) unlocked.clear(); unlocked.set(sessKey(req), Date.now() + UNLOCK);
    return send(res, 200, { ok: true, unlockedFor: UNLOCK });
  }
  if (["ban", "unban", "timeout", "untimeout", "delete", "role", "perms"].includes(act)) { // the sensitive ones: rights first, then the PIN
    if ((act === "role" || act === "perms") && !owner) return send(res, 403, { error: "Only the owner can change roles and rights" });
    if (!can.ban) return send(res, 403, { error: "The owner hasn't given you moderation rights" });
    if (!pin) return send(res, 423, { pin: "setup", error: owner ? "Create an admin PIN first (Admin Security)" : "The owner has to create an admin PIN first" });
    if (!unlockLeft(req)) return send(res, 423, { pin: "locked", error: "Enter the admin PIN first" });
  }
  // re-checked on the newest data right before saving
  const stillOk = d => { const u = d.users[me]; if (!u || liveBan(u.banned) || !canDo(me, u, "ban")) throw fail("You no longer have moderation rights", 403); };
  const pick = (d, verb) => {
    const u = Object.hasOwn(d.users, key) ? d.users[key] : null; if (!u) throw fail("No such user", 404);
    const r = roleOf(key, u); if (r === "owner") throw fail(`The owner can't be ${verb}`, 400);
    if (r === "admin" && !owner) throw fail(`Only the owner can do that to an admin`, 403);
    return u;
  };
  if (act === "role") {
    if (!["admin", "user"].includes(b.role)) return send(res, 400, { error: "Role must be admin or user" });
    return guard(() => update("role change", d => { stillOk(d); const u = pick(d, "changed"); u.role = b.role; if (b.role === "user") delete u.perms; log(d, me, "role", u.name, b.role); }));
  }
  if (act === "perms") {
    return guard(() => update("admin rights", d => { stillOk(d); const u = pick(d, "changed"); if (roleOf(key, u) !== "admin") throw fail("Make them an admin first", 400); u.perms = { ban: b.ban === true, prank: b.prank === true }; log(d, me, "rights", u.name, `moderation ${u.perms.ban ? "on" : "off"}, pranks ${u.perms.prank ? "on" : "off"}`); }));
  }
  if (act === "delete") return guard(() => update("delete account", d => { // a ban stays in place after a delete, so a banned person can't just come back
    stillOk(d); const u = pick(d, "deleted"), bn = liveBan(u.banned);
    if (bn) { d.gone = d.gone || {}; d.gone[key] = { ...bn, name: u.name }; }
    delete d.users[key]; log(d, me, "deleted the account", u.name);
  }));
  if (act === "ban") {
    const reason = String(b.reason || "").trim().slice(0, 200) || "No reason given";
    const mins = b.minutes === undefined || b.minutes === null ? 0 : Number(b.minutes); // nothing = permanent
    if (!Number.isFinite(mins) || mins < 0 || mins > 5 * 366 * 1440 || (b.minutes != null && mins < 1)) return send(res, 400, { error: "Pick how long the ban lasts (at least 1 minute), or permanent" });
    return guard(async () => {
      await update("ban", d => {
        stillOk(d); const u = pick(d, "banned"), at = new Date().toISOString(), until = mins ? new Date(Date.now() + mins * 6e4).toISOString() : null, dv = devBans(d);
        for (const [x, o] of Object.entries(dv)) if (o.user === key) delete dv[x]; // a new ban replaces the old one
        u.banned = { reason, at, by: me, until };
        const staff = new Set(Object.entries(d.users).filter(([k, x]) => k !== key && roleOf(k, x) !== "user").flatMap(([, x]) => x.devices || [])); // never lock the owner or an admin out of their own browser
        for (const x of u.devices || []) if (!staff.has(x)) dv[x] = { user: key, reason, at, by: me, until };
        log(d, me, "banned", u.name, `${until ? "until " + until : "permanently"}: ${reason}`);
      });
      for (const p of active.values()) if (p.key === key) endPrank(p, "account banned");
      seen.delete(key);
    });
  }
  if (act === "timeout") {
    const mins = Number(b.minutes), apps = Array.isArray(b.apps) && b.apps.length ? [...new Set(b.apps.map(String))].slice(0, 30) : ["*"], reason = String(b.reason || "").trim().slice(0, 200);
    if (!Number.isFinite(mins) || mins < 1 || mins > 30 * 1440) return send(res, 400, { error: "A timeout lasts 1 minute to 30 days" });
    if (apps.some(a => a !== "*" && !/^[\w-]{1,40}$/.test(a))) return send(res, 400, { error: "Unknown app" });
    return guard(() => update("timeout", d => { stillOk(d); const u = pick(d, "timed out"), until = new Date(Date.now() + mins * 6e4).toISOString(); u.locked = { until, apps, by: me, reason, at: new Date().toISOString() }; log(d, me, "timed out", u.name, `until ${until}: ${apps[0] === "*" ? "all apps" : apps.join(", ")}${reason ? ", " + reason : ""}`); }));
  }
  if (act === "untimeout") return guard(() => update("end timeout", d => { stillOk(d); const u = pick(d, "changed"); if (!liveBan(u.locked)) throw fail("That account isn't timed out", 404); delete u.locked; log(d, me, "ended the timeout of", u.name); }));
  if (act === "order") { // owner only: a message, open or close an app, or sign out, on somebody's RatOS
    if (!owner) return send(res, 403, { error: "Only the owner can do that" });
    const type = String(b.type || ""), text = String(b.text || "").replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, " ").trim().slice(0, 300), app = String(b.app || "");
    if (!ORDERS.has(type) || (type === "say" && !text) || (app && !/^[\w-]{1,40}$/.test(app)) || (type === "open" && !app)) return send(res, 400, { error: "That command isn't complete" });
    if (key === "*" && type !== "say") return send(res, 400, { error: "Pick one person" });
    if (key !== "*" && !Object.hasOwn(db.users, key)) return send(res, 404, { error: "No such user" });
    const to = (key === "*" ? [...seen.keys()] : [key]).filter(k => k !== me && isLive(k)); if (!to.length) return send(res, 404, { error: key === "*" ? "Nobody else is online" : "That person isn't online right now" });
    for (const k of to) orders.set(k, [...(orders.get(k) || []), { type, text, app, by: mu.name, at: Date.now() }].slice(-10));
    return send(res, 200, { ok: true, sent: to.length });
  }
  if (act === "unban") return guard(() => update("unban", d => {
    stillOk(d); const u = Object.hasOwn(d.users, key) ? d.users[key] : null, dv = devBans(d), mine = Object.entries(dv).filter(([, x]) => x.user === key), g = d.gone && Object.hasOwn(d.gone, key) ? d.gone[key] : null;
    if (!(u && u.banned) && !mine.length && !g) throw fail("That account isn't banned", 404);
    if (u && roleOf(key, u) === "admin" && !owner) throw fail("Only the owner can do that to an admin", 403);
    if (u) delete u.banned; for (const [x] of mine) delete dv[x]; if (g) delete d.gone[key];
    log(d, me, "unbanned", u ? u.name : (g && g.name) || key);
  }));

  // -- pranks --
  if (act === "prank" || act === "prank-stop") {
    if (!can.prank) return send(res, 403, { error: "The owner hasn't given you prank rights" });
    history(db); sweep();
    if (act === "prank-stop") { // anyone with prank rights can stop any prank; no id = all of them
      const list = b.id ? [active.get(String(b.id))].filter(Boolean) : [...active.values()];
      for (const p of list) endPrank(p, "stopped by " + mu.name);
      return send(res, 200, { ok: true, stopped: list.length });
    }
    const type = String(b.type || ""), secs = Math.round(Number(b.seconds) || 15), msg = String(b.message || "").replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, " ").trim().slice(0, 200);
    if (!Object.hasOwn(PRANKS, type)) return send(res, 400, { error: "Unknown prank" });
    if (b.confirm !== true) return send(res, 400, { error: "Confirm the prank first" });
    if (secs < 3 || secs > 120) return send(res, 400, { error: "A prank lasts 3 to 120 seconds" });
    const okFor = k => k !== me && db.users[k] && isLive(k) && (owner || roleOf(k, db.users[k]) === "user");
    if (key !== "*") {
      if (!Object.hasOwn(db.users, key)) return send(res, 404, { error: "No such user" });
      if (!owner && roleOf(key, db.users[key]) !== "user") return send(res, 403, { error: "Only the owner can prank an admin" });
      if (!okFor(key)) return send(res, 404, { error: "That person isn't online right now" });
    }
    const targets = key === "*" ? [...seen.keys()].filter(okFor) : [key];
    if (!targets.length) return send(res, 404, { error: "Nobody is online" });
    for (const k of targets) {
      for (const p of active.values()) if (p.key === k) endPrank(p, "replaced by a new prank"); // one at a time
      const p = { id: crypto.randomBytes(8).toString("hex"), key: k, target: db.users[k].name, type, msg, secs, by: mu.name, ends: Date.now() + (secs + 10) * 1000 }; // +10 s: the time it can take their screen to pick it up
      active.set(p.id, p); hist.push({ id: p.id, type, msg, target: p.target, by: p.by, at: new Date().toISOString(), secs });
    }
    hist = hist.slice(-200); saveHist();
    return send(res, 200, { ok: true, sent: targets.length });
  }
  send(res, 404, { error: "Not found" });
}

function handle(req, res) {
  const url = new URL(req.url, "http://x");
  if (!url.pathname.startsWith("/api/auth/")) return false;
  route(req, res, url).catch(e => { if (!res.headersSent) send(res, 500, { error: /GitHub/.test(e.message) ? "Account storage is unavailable right now" : e.message }); console.error("accounts:", e.message); });
  return true;
}
// ---- locked out? one-time owner reset ----
// On your host set OWNER_USERNAME (the name to use) and RESET_OWNER_PASSWORD (the new password), then redeploy.
// That account is created (or fixed) as the owner with that password. REMOVE RESET_OWNER_PASSWORD afterwards,
// otherwise the password is reset again on every restart.
let resetState = process.env.RESET_OWNER_PASSWORD ? "starting" : "off"; // shown on /api/auth/status
const RESET_PW = (process.env.RESET_OWNER_PASSWORD || "").trim(), OWNER_NAME = (process.env.OWNER_USERNAME || "").trim();
if (process.env.RESET_OWNER_PASSWORD) (async () => {
  if (!NAME.test(OWNER_NAME)) throw new Error("set OWNER_USERNAME (3-20 letters, numbers, . _ -) to use RESET_OWNER_PASSWORD");
  if (RESET_PW.length < 8) throw new Error("RESET_OWNER_PASSWORD must be at least 8 characters");
  const salt = crypto.randomBytes(16).toString("hex"), hash = await hashPw(RESET_PW, salt), key = OWNER_NAME.toLowerCase();
  const db0 = await load(true), u0 = db0.users[key]; // already done on an earlier start? then there's nothing to save
  if (u0 && u0.salt && u0.role === "owner" && !u0.banned && !Object.entries(db0.users).some(([k, x]) => k !== key && x.role === "owner") && same(await hashPw(RESET_PW, u0.salt), u0.hash)) { resetState = "done earlier: remove RESET_OWNER_PASSWORD"; return; }
  await update("owner password reset", db => {
    const u = db.users[key] || (db.users[key] = { name: OWNER_NAME, created: new Date().toISOString() });
    Object.assign(u, { salt, hash, role: "owner" }); delete u.banned;
    for (const [k, x] of Object.entries(db.users)) if (k !== key && x.role === "owner") x.role = "admin"; // only one owner
  });
  resetState = `done: "${OWNER_NAME}" is the owner with the password you set`;
  console.log(`accounts: owner "${OWNER_NAME}" password was reset. Remove RESET_OWNER_PASSWORD from your settings now.`);
})().catch(e => { resetState = "FAILED: " + e.message; console.error("accounts: owner reset failed:", e.message); });
// one-time clean-up: remove what the old network (IP) bans saved
load().then(db => { if ((db.bans && db.bans.ips) || Object.values(db.users || {}).some(u => u.ips)) return update("remove old network ban data", () => {}); }).catch(e => console.error("accounts: clean-up:", e.message));
process.once("SIGTERM", () => { if (histDirty) saveHist(true); if (looks.size) saveLooks(true); }); // server.js gives us a few seconds before it exits
if (!useGH) console.log("accounts: no GITHUB_TOKEN/GITHUB_REPO set, saving accounts to ./data/accounts.json");
// ---- used by ai.js (the shared Assistant key) ----
const aiKey = crypto.createHash("sha256").update("ai:" + SECRET).digest();
function seal(text) { const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", aiKey, iv), d = Buffer.concat([c.update(text, "utf8"), c.final()]); return [iv, c.getAuthTag(), d].map(x => x.toString("base64")).join("."); }
function unseal(box) { try { const [iv, tag, d] = box.split(".").map(x => Buffer.from(x, "base64")), c = crypto.createDecipheriv("aes-256-gcm", aiKey, iv); c.setAuthTag(tag); return Buffer.concat([c.update(d), c.final()]).toString("utf8"); } catch (_) { return null; } }
async function session(req) { const k = who(req); if (!k) return null; const db = await load(), u = db.users[k]; if (!u || liveBan(u.banned) || banHit(db, req)) return null; return { key: k, role: roleOf(k, u) }; }
// server.js asks this before every other API call: a banned account (or a browser it used) gets nothing, not even the web browser app
async function bannedNow(req) { try { const db = await load(), k = who(req); return (k && Object.hasOwn(db.users, k) && liveBan(db.users[k].banned)) || banHit(db, req) || null; } catch (_) { return null; } }
const getAI = async () => (await load()).ai || null;
const setAI = v => update("assistant settings", db => { if (v) db.ai = v; else delete db.ai; });
const getConf = async n => ((await load()).conf || {})[n] || null; // small named settings (Mittens' voice)
const setConf = (n, v) => update("settings: " + n, db => { db.conf = db.conf || {}; if (v) db.conf[n] = v; else delete db.conf[n]; });
const nameOf = async k => { const u = (await load()).users[k]; return u ? u.name : k; }; // display name for a username key
// ---- used by chat.js ----
const sealBytes = b => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", chatKey, iv), d = Buffer.concat([c.update(b), c.final()]); return Buffer.concat([iv, c.getAuthTag(), d]).toString("base64"); };
const chatKey = crypto.createHash("sha256").update("chat:" + SECRET).digest();
const pack = b => process.env.SESSION_SECRET ? sealBytes(b) : "plain:" + b.toString("base64"); // plain only ever happens in ./data on your own computer
function unpack(t) { try { if (!t) return null; if (t.startsWith("plain:")) return useGH ? null : Buffer.from(t.slice(6), "base64"); const x = Buffer.from(t, "base64"), c = crypto.createDecipheriv("aes-256-gcm", chatKey, x.subarray(0, 12)); c.setAuthTag(x.subarray(12, 28)); return Buffer.concat([c.update(x.subarray(28)), c.final()]); } catch (_) { return null; } }
async function chatUser({ token, device, cookie }) { // same checks as every other signed-in request
  const req = { headers: { authorization: "Bearer " + String(token || ""), "x-device": String(device || ""), cookie: cookie || "" } }, s = await session(req); if (!s) return null;
  const u = (await load()).users[s.key]; return { key: s.key, name: u.name, role: s.role, ban: canDo(s.key, u, "ban"), created: u.created };
}
const people = async () => Object.fromEntries(Object.entries((await load()).users).map(([k, u]) => [k, { name: u.name, role: roleOf(k, u), created: u.created, banned: !!liveBan(u.banned) }]));
const note = (by, act, target) => update("audit", d => log(d, by, act, target)).catch(e => console.error("accounts:", e.message)); // used by remote.js
module.exports = { note, onAsk: f => { askHook = f; }, chatUser, people, pack, unpack, fileRead, fileWrite, canStore, online: isLive, idle: () => queue, onPoll: f => { pollHook = f; }, handle, session, bannedNow, nameOf, getConf, setConf, getAI, setAI, seal, unseal, persistent: !!(process.env.SESSION_SECRET && useGH) };
