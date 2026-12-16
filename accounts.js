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
async function ghWrite(db, sha, msg) {
  const body = { message: msg, content: Buffer.from(JSON.stringify(db, null, 2)).toString("base64") };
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
        const { db, sha } = await ghRead(); const out = await fn(db);
        try { await ghWrite(db, sha, msg); cache = db; cacheAt = Date.now(); return out; } catch (e) { if (!e.conflict) throw e; }
      } else {
        const db = await load(true); const out = await fn(db);
        fs.mkdirSync(path.dirname(LOCAL), { recursive: true }); fs.writeFileSync(LOCAL, JSON.stringify(db, null, 2)); cache = db; cacheAt = Date.now(); return out;
      }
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
const pub = (key, u) => ({ username: u.name, role: roleOf(key, u), created: u.created, banned: u.banned ? { reason: u.banned.reason } : null });

// ---- device / network identity (used for bans) ----
// Behind a proxy (Render etc.) the real visitor IP is in X-Forwarded-For. TRUST_PROXY_HOPS = how many proxies sit in front of the server (default 1).
const HOPS = Math.max(0, Number(process.env.TRUST_PROXY_HOPS ?? 1));
function clientIp(req) {
  const f = String(req.headers["x-forwarded-for"] || "").split(",").map(x => x.trim()).filter(Boolean);
  return (HOPS && f.length ? f[Math.max(0, f.length - HOPS)] : req.socket.remoteAddress) || "?";
}
const ipHash = req => crypto.createHmac("sha256", SECRET).update("ip:" + clientIp(req)).digest("hex").slice(0, 24); // we never store raw IPs
const devId = req => { const d = String(req.headers["x-device"] || ""); return /^[a-f0-9]{16,64}$/.test(d) ? d : ""; };
const bansOf = db => db.bans || (db.bans = { devices: {}, ips: {} });
function banHit(db, req) { const bn = bansOf(db), d = devId(req), x = (d && bn.devices[d]) || bn.ips[ipHash(req)]; return x ? x.reason || "No reason given" : null; }
function remember(u, req) { // note which devices / networks an account has used, so a ban can follow them
  const d = devId(req), h = ipHash(req); u.devices = u.devices || []; u.ips = u.ips || []; let ch = false;
  if (d && !u.devices.includes(d)) { u.devices = [...u.devices, d].slice(-10); ch = true; }
  if (!u.ips.includes(h)) { u.ips = [...u.ips, h].slice(-10); ch = true; }
  return ch;
}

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

// prank queue + "who is online" live in memory only (never saved to GitHub)
const pending = new Map(), seen = new Map(), PRANKS = ["jumpscare", "virus", "ransom", "idiot"];
const fail = (msg, code) => Object.assign(new Error(msg), { code });
const st = e => typeof e.code === "number" ? e.code : 500;

async function route(req, res, url) {
  const act = url.pathname.slice("/api/auth/".length), GET = req.method === "GET";
  if (!GET && req.method !== "POST") return send(res, 405, { error: "Use GET or POST" });
  if (GET && !["status", "me", "users", "check", "poll", "online"].includes(act)) return send(res, 404, { error: "Not found" });
  if (GET && act === "status") return send(res, 200, { storage: useGH ? "github" : "local", ownerReset: resetState });
  const banned = why => send(res, 403, { banned: true, reason: why });

  if (GET && act === "check") { // called when the page opens: is this device (or signed-in account) banned?
    const db = await load(), hit = banHit(db, req); if (hit !== null) return banned(hit);
    const k = who(req), u = k && db.users[k]; if (u && u.banned) return banned(u.banned.reason);
    return send(res, 200, { banned: false });
  }
  if (GET && act === "me") {
    const k = who(req); if (!k) return send(res, 401, { error: "Not signed in" });
    const db = await load(), u = db.users[k]; if (!u) return send(res, 401, { error: "Account no longer exists" });
    const why = u.banned ? u.banned.reason : banHit(db, req); if (why != null) return banned(why);
    return send(res, 200, pub(k, u));
  }
  if (GET && act === "poll") { // signed-in pages call this every few seconds: marks them online + hands over pending pranks
    const k = who(req), db = await load(), u = k && db.users[k]; if (!u) return send(res, 401, { error: "Not signed in" });
    const why = u.banned ? u.banned.reason : banHit(db, req); if (why != null) return banned(why);
    seen.set(k, { name: u.name, at: Date.now() }); const q = pending.get(k) || []; pending.delete(k);
    return send(res, 200, { pranks: q.filter(p => Date.now() - p.at < 12e4).map(p => p.type) });
  }

  if (act === "register" || act === "login") {
    if (act === "register" && limited(req, 30)) return send(res, 429, { error: "Too many tries, wait a minute" });
    const b = await readBody(req), name = String(b.username || "").trim(), pw = String(b.password || ""), key = name.toLowerCase();
    if (act === "login" && tooManyFails(req, key)) return send(res, 429, { error: "Too many wrong tries, wait a minute" });
    const db0 = await load(true), hit = banHit(db0, req); if (hit !== null) return banned(hit); // banned device/network: ban screen, no new accounts
    if (act === "register") {
      if (!NAME.test(name)) return send(res, 400, { error: "Username: 3-20 letters, numbers, . _ -" });
      if (pw.length < 8 || pw.length > 200) return send(res, 400, { error: "Password must be at least 8 characters" });
      if (PUBLIC_PW.has(pw.trim().toLowerCase())) return send(res, 400, { error: "That password was public (it used to be in the website's code). Pick a different one." });
      const salt = crypto.randomBytes(16).toString("hex"), hash = await hashPw(pw, salt);
      try {
        const role = await update("new account", db => {
          if (db.users[key]) throw fail("That username is taken", 409);
          const first = !Object.keys(db.users).length && !OWNER;
          const u = db.users[key] = { name, salt, hash, role: first ? "owner" : "user", created: new Date().toISOString() };
          remember(u, req); return roleOf(key, u);
        });
        return send(res, 200, { token: mint(key), username: name, role });
      } catch (e) { return send(res, st(e), { error: e.message }); }
    }
    const u = db0.users[key];
    const hash = await hashPw(pw, u ? u.salt : "0".repeat(32)); // same work whether or not the user exists
    if (!u || !same(hash, u.hash)) { noteFail(req, key); return send(res, 401, { error: "Wrong username or password" }); }
    if (u.banned) return banned(u.banned.reason);
    if (remember(u, req)) update("device seen", d => { const x = d.users[key]; if (x) remember(x, req); }).catch(() => {});
    return send(res, 200, { token: mint(key), username: u.name, role: roleOf(key, u) });
  }

  // everything below needs a signed-in admin
  const me = who(req), db = await load(), mu = me && db.users[me], mr = mu ? roleOf(me, mu) : null;
  if (!mr) return send(res, 401, { error: "Not signed in" });
  if (mu.banned) return banned(mu.banned.reason);
  if (mr === "user") return send(res, 403, { error: "Admins only" });
  if (GET && act === "users") return send(res, 200, { users: Object.entries(db.users).map(([k, u]) => pub(k, u)).sort((a, b) => a.created < b.created ? -1 : 1) });
  if (GET && act === "online") {
    if (mr !== "owner") return send(res, 403, { error: "Owner only" });
    return send(res, 200, { users: [...seen].filter(([k, v]) => k !== me && Date.now() - v.at < 25e3).map(([, v]) => v.name) });
  }

  const b = await readBody(req), key = String(b.username || "").toLowerCase();
  const guard = async fn => { try { await fn(); send(res, 200, { ok: true }); } catch (e) { send(res, st(e), { error: e.message }); } };
  if (act === "role") {
    if (mr !== "owner") return send(res, 403, { error: "Only the owner can change roles" });
    if (!["admin", "user"].includes(b.role)) return send(res, 400, { error: "Role must be admin or user" });
    return guard(() => update("role change", d => { const u = d.users[key]; if (!u) throw fail("No such user", 404); if (roleOf(key, u) === "owner") throw fail("The owner's role can't be changed", 400); u.role = b.role; }));
  }
  if (act === "delete") return guard(() => update("delete account", d => { // bans stay in place after a delete, so a banned person can't just come back
    const u = d.users[key]; if (!u) throw fail("No such user", 404);
    const r = roleOf(key, u); if (r === "owner") throw fail("The owner can't be deleted", 400);
    if (r === "admin" && mr !== "owner") throw fail("Only the owner can delete an admin", 403);
    delete d.users[key];
  }));
  if (act === "ban") {
    const reason = String(b.reason || "").trim().slice(0, 200) || "No reason given";
    return guard(() => update("ban", d => {
      const u = d.users[key]; if (!u) throw fail("No such user", 404);
      const r = roleOf(key, u); if (r === "owner") throw fail("The owner can't be banned", 400);
      if (r === "admin" && mr !== "owner") throw fail("Only the owner can ban an admin", 403);
      const bn = bansOf(d), at = new Date().toISOString();
      u.banned = { reason, at, by: me, ip: !!b.ip };
      for (const x of u.devices || []) bn.devices[x] = { user: key, reason, at };
      if (b.ip) for (const x of u.ips || []) bn.ips[x] = { user: key, reason, at };
    }));
  }
  if (act === "unban") return guard(() => update("unban", d => {
    const u = d.users[key]; if (u) delete u.banned; const bn = bansOf(d);
    for (const t of ["devices", "ips"]) for (const [h, x] of Object.entries(bn[t])) if (x.user === key) delete bn[t][h];
  }));
  if (act === "prank") { // owner only: queue a prank for one online user, or everyone online
    if (mr !== "owner") return send(res, 403, { error: "Owner only" });
    if (!PRANKS.includes(b.type)) return send(res, 400, { error: "Unknown prank" });
    const live = k => seen.has(k) && Date.now() - seen.get(k).at < 25e3, targets = key === "*" ? [...seen.keys()].filter(k => k !== me && live(k)) : [key];
    if (key !== "*" && !db.users[key]) return send(res, 404, { error: "No such user" });
    if (key !== "*" && !live(key)) return send(res, 404, { error: "That person isn't online right now" });
    if (!targets.length) return send(res, 404, { error: "Nobody is online" });
    for (const k of targets) pending.set(k, [...(pending.get(k) || []).slice(-4), { type: b.type, at: Date.now() }]);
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
  await update("owner password reset", db => {
    const u = db.users[key] || (db.users[key] = { name: OWNER_NAME, created: new Date().toISOString() });
    Object.assign(u, { salt, hash, role: "owner" }); delete u.banned;
    for (const [k, x] of Object.entries(db.users)) if (k !== key && x.role === "owner") x.role = "admin"; // only one owner
  });
  resetState = `done: "${OWNER_NAME}" is the owner with the password you set`;
  console.log(`accounts: owner "${OWNER_NAME}" password was reset. Remove RESET_OWNER_PASSWORD from your settings now.`);
})().catch(e => { resetState = "FAILED: " + e.message; console.error("accounts: owner reset failed:", e.message); });
if (!useGH) console.log("accounts: no GITHUB_TOKEN/GITHUB_REPO set, saving accounts to ./data/accounts.json");
// ---- used by ai.js (the shared Assistant key) ----
const aiKey = crypto.createHash("sha256").update("ai:" + SECRET).digest();
function seal(text) { const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", aiKey, iv), d = Buffer.concat([c.update(text, "utf8"), c.final()]); return [iv, c.getAuthTag(), d].map(x => x.toString("base64")).join("."); }
function unseal(box) { try { const [iv, tag, d] = box.split(".").map(x => Buffer.from(x, "base64")), c = crypto.createDecipheriv("aes-256-gcm", aiKey, iv); c.setAuthTag(tag); return Buffer.concat([c.update(d), c.final()]).toString("utf8"); } catch (_) { return null; } }
async function session(req) { const k = who(req); if (!k) return null; const db = await load(), u = db.users[k]; if (!u || u.banned || banHit(db, req) != null) return null; return { key: k, role: roleOf(k, u) }; }
const getAI = async () => (await load()).ai || null;
const setAI = v => update("assistant settings", db => { if (v) db.ai = v; else delete db.ai; });
const getConf = async n => ((await load()).conf || {})[n] || null; // small named settings (Mittens' voice)
const setConf = (n, v) => update("settings: " + n, db => { db.conf = db.conf || {}; if (v) db.conf[n] = v; else delete db.conf[n]; });
const nameOf = async k => { const u = (await load()).users[k]; return u ? u.name : k; }; // display name for a username key
module.exports = { handle, session, nameOf, getConf, setConf, getAI, setAI, seal, unseal, persistent: !!(process.env.SESSION_SECRET && useGH) };
