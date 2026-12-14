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
const pub = (key, u) => ({ username: u.name, role: roleOf(key, u), created: u.created });

// ---- tiny rate limit (per IP) ----
const hits = new Map();
function limited(req, max) {
  const ip = req.socket.remoteAddress || "?", now = Date.now(), a = (hits.get(ip) || []).filter(t => now - t < 6e4);
  a.push(now); hits.set(ip, a); if (hits.size > 5000) hits.clear(); return a.length > max;
}

const send = (res, code, obj) => { res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store" }); res.end(JSON.stringify(obj)); };
const readBody = req => new Promise((ok, no) => { let b = ""; req.on("data", c => { b += c; if (b.length > 8192) { no(new Error("too big")); req.destroy(); } }); req.on("end", () => { try { ok(JSON.parse(b || "{}")); } catch (_) { no(new Error("bad json")); } }); req.on("error", no); });
const NAME = /^[A-Za-z0-9_.-]{3,20}$/;

async function route(req, res, url) {
  const act = url.pathname.slice("/api/auth/".length);
  if (act === "status" && req.method === "GET") return send(res, 200, { storage: useGH ? "github" : "local" });
  if (req.method === "GET" && act === "me") {
    const k = who(req); if (!k) return send(res, 401, { error: "Not signed in" });
    const u = (await load()).users[k]; return u ? send(res, 200, pub(k, u)) : send(res, 401, { error: "Account no longer exists" });
  }
  if (req.method !== "POST" && !(req.method === "GET" && act === "users")) return send(res, 405, { error: "Use POST" });

  if (act === "register" || act === "login") {
    if (limited(req, 10)) return send(res, 429, { error: "Too many tries, wait a minute" });
    const b = await readBody(req), name = String(b.username || "").trim(), pw = String(b.password || ""), key = name.toLowerCase();
    if (act === "register") {
      if (!NAME.test(name)) return send(res, 400, { error: "Username: 3-20 letters, numbers, . _ -" });
      if (pw.length < 8 || pw.length > 200) return send(res, 400, { error: "Password must be at least 8 characters" });
      const salt = crypto.randomBytes(16).toString("hex"), hash = await hashPw(pw, salt);
      try {
        const role = await update("new account", db => {
          if (db.users[key]) throw Object.assign(new Error("That username is taken"), { code: 409 });
          const first = !Object.keys(db.users).length && !OWNER;
          db.users[key] = { name, salt, hash, role: first ? "owner" : "user", created: new Date().toISOString() };
          return roleOf(key, db.users[key]);
        });
        return send(res, 200, { token: mint(key), username: name, role });
      } catch (e) { return send(res, e.code || 500, { error: e.message }); }
    }
    const u = (await load(true)).users[key];
    const hash = await hashPw(pw, u ? u.salt : "0".repeat(32)); // same work whether or not the user exists
    if (!u || !same(hash, u.hash)) return send(res, 401, { error: "Wrong username or password" });
    return send(res, 200, { token: mint(key), username: u.name, role: roleOf(key, u) });
  }

  // everything below needs a signed-in admin
  const me = who(req), db = await load(), mu = me && db.users[me], mr = mu ? roleOf(me, mu) : null;
  if (!mr) return send(res, 401, { error: "Not signed in" });
  if (mr === "user") return send(res, 403, { error: "Admins only" });
  if (act === "users") return send(res, 200, { users: Object.entries(db.users).map(([k, u]) => pub(k, u)).sort((a, b) => a.created < b.created ? -1 : 1) });

  const b = await readBody(req), key = String(b.username || "").toLowerCase();
  if (act === "role") {
    if (mr !== "owner") return send(res, 403, { error: "Only the owner can change roles" });
    if (!["admin", "user"].includes(b.role)) return send(res, 400, { error: "Role must be admin or user" });
    try {
      await update("role change", d => { const u = d.users[key]; if (!u) throw Object.assign(new Error("No such user"), { code: 404 }); if (roleOf(key, u) === "owner") throw Object.assign(new Error("The owner's role can't be changed"), { code: 400 }); u.role = b.role; });
      return send(res, 200, { ok: true });
    } catch (e) { return send(res, e.code || 500, { error: e.message }); }
  }
  if (act === "delete") {
    try {
      await update("delete account", d => {
        const u = d.users[key]; if (!u) throw Object.assign(new Error("No such user"), { code: 404 });
        const r = roleOf(key, u); if (r === "owner") throw Object.assign(new Error("The owner can't be deleted"), { code: 400 });
        if (r === "admin" && mr !== "owner") throw Object.assign(new Error("Only the owner can delete an admin"), { code: 403 });
        delete d.users[key];
      });
      return send(res, 200, { ok: true });
    } catch (e) { return send(res, e.code || 500, { error: e.message }); }
  }
  send(res, 404, { error: "Not found" });
}

function handle(req, res) {
  const url = new URL(req.url, "http://x");
  if (!url.pathname.startsWith("/api/auth/")) return false;
  route(req, res, url).catch(e => { if (!res.headersSent) send(res, 500, { error: /GitHub/.test(e.message) ? "Account storage is unavailable right now" : e.message }); console.error("accounts:", e.message); });
  return true;
}
if (!useGH) console.log("accounts: no GITHUB_TOKEN/GITHUB_REPO set, saving accounts to ./data/accounts.json");
module.exports = { handle };
