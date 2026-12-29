// RatOS game library: the owner bulk-imports single-file HTML games (with icon images); everyone installs them from the App Store.
// Plain module (never listens on a port). server.js calls handle() before the proxy.
//
// Where games live:
//   data/games/   what the server just received (instant, but wiped when a host like Render restarts)
//   games/        committed to your GitHub repo by the "Publish" button (one commit per import), so games ship with every deploy
// Uses the same GITHUB_TOKEN / GITHUB_REPO / GITHUB_BRANCH settings as accounts.js (the token needs "Contents: Read and write").
// GAMES_PATH (optional) renames the repo folder, default "games". Tip: set GITHUB_BRANCH to a separate branch (like "data")
// if every commit to your main branch redeploys the site.
const fs = require("fs"), path = require("path"), accounts = require("./accounts");

const GH = { token: process.env.GITHUB_TOKEN, repo: process.env.GITHUB_REPO, branch: process.env.GITHUB_BRANCH, api: process.env.GITHUB_API || "https://api.github.com" };
const useGH = !!(GH.token && GH.repo), DIR = (process.env.GAMES_PATH || "games").replace(/^\/+|\/+$/g, "");
const LOCAL = path.join(__dirname, "data", "games"), DEPLOYED = path.join(__dirname, DIR);
const MAX_HTML = 12e6, MAX_ICON = 4e5, MAX_GAMES = 300;

const send = (res, code, obj) => { res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store" }); res.end(JSON.stringify(obj)); };
const readBody = req => new Promise((ok, no) => {
  const parts = []; let n = 0;
  req.on("data", c => { n += c.length; if (n > 14e6) { no(Object.assign(new Error("That game file is too big (12 MB max)"), { code: 413 })); req.destroy(); } else parts.push(c); });
  req.on("end", () => { try { ok(JSON.parse(Buffer.concat(parts).toString() || "{}")); } catch (_) { no(Object.assign(new Error("bad json"), { code: 400 })); } });
  req.on("error", no);
});
const fail = (msg, code) => Object.assign(new Error(msg), { code });
const st = e => typeof e.code === "number" ? e.code : 500;

// ---- GitHub helpers ----
const ghHead = () => ({ authorization: "Bearer " + GH.token, accept: "application/vnd.github+json", "user-agent": "ratos-games", "x-github-api-version": "2022-11-28" });
async function gh(method, p, body) {
  const r = await fetch(`${GH.api}/repos/${GH.repo}${p}`, { method, headers: { ...ghHead(), "content-type": "application/json" }, body: body && JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error((j.message || "error") + " (" + r.status + ")"), { status: r.status });
  return j;
}
async function ghRaw(rel) { // one file from the repo, or null
  const r = await fetch(`${GH.api}/repos/${GH.repo}/contents/${encodeURI(DIR + "/" + rel)}${GH.branch ? "?ref=" + encodeURIComponent(GH.branch) : ""}`, { headers: { ...ghHead(), accept: "application/vnd.github.raw+json" } });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error("GitHub read failed (" + r.status + ")");
  return Buffer.from(await r.arrayBuffer());
}
const enc = b => b.split("/").map(encodeURIComponent).join("/");

// ---- the library (index.json lists every game) ----
let index = null;
const readJson = f => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (_) { return null; } };
async function loadIndex() {
  if (index) return index;
  const c = [readJson(path.join(LOCAL, "index.json")), readJson(path.join(DEPLOYED, "index.json"))].filter(Boolean);
  if (!c.length && useGH) { try { const b = await ghRaw("index.json"); if (b) c.push(JSON.parse(b.toString())); } catch (_) {} }
  c.sort((a, b) => String(b.updated).localeCompare(String(a.updated)));
  return index = c[0] || { updated: "", games: [] };
}
async function readFile(rel) { // this server first, then the deployed repo folder, then GitHub itself
  for (const d of [LOCAL, DEPLOYED]) { try { return fs.readFileSync(path.join(d, rel)); } catch (_) {} }
  if (useGH) { const b = await ghRaw(rel); if (b) { fs.mkdirSync(LOCAL, { recursive: true }); fs.writeFileSync(path.join(LOCAL, rel), b); return b; } }
  return null;
}
const pending = { put: new Set(), del: new Set() };
function saveIndex() {
  index.updated = new Date().toISOString(); fs.mkdirSync(LOCAL, { recursive: true });
  fs.writeFileSync(path.join(LOCAL, "index.json"), JSON.stringify(index, null, 1)); pending.put.add("index.json");
}
let lock = Promise.resolve(); // one change at a time
const locked = fn => { const p = lock.then(fn, fn); lock = p.catch(() => {}); return p; };

// ---- save everything new to GitHub as ONE commit ----
async function pushTree(put, del) {
  const branch = GH.branch || (await gh("GET", "")).default_branch;
  const head = (await gh("GET", `/git/ref/heads/${enc(branch)}`)).object.sha;
  const treeSha = (await gh("GET", `/git/commits/${head}`)).tree.sha;
  const existing = new Set((await gh("GET", `/git/trees/${treeSha}?recursive=1`)).tree.map(x => x.path));
  const entries = [];
  for (const rel of put) {
    const buf = await readFile(rel); if (!buf) continue;
    const b = await gh("POST", "/git/blobs", { content: buf.toString("base64"), encoding: "base64" });
    entries.push({ path: DIR + "/" + rel, mode: "100644", type: "blob", sha: b.sha });
  }
  for (const rel of del) if (existing.has(DIR + "/" + rel)) entries.push({ path: DIR + "/" + rel, mode: "100644", type: "blob", sha: null });
  if (!entries.length) return;
  const tree = await gh("POST", "/git/trees", { base_tree: treeSha, tree: entries });
  const c = await gh("POST", "/git/commits", { message: "RatOS games: update library", tree: tree.sha, parents: [head] });
  try { await gh("PATCH", `/git/refs/heads/${enc(branch)}`, { sha: c.sha }); }
  catch (e) { if (/fast.forward/i.test(e.message)) e.retry = true; throw e; }
}
async function commit() {
  if (!useGH) return { persisted: false, note: "Saved on this server only. Without GITHUB_TOKEN and GITHUB_REPO set, hosts like Render lose the games when they restart." };
  for (let i = 0; i < 3; i++) {
    const put = [...pending.put], del = [...pending.del];
    if (!put.length && !del.length) return { persisted: true };
    try { await pushTree(put, del); put.forEach(x => pending.put.delete(x)); del.forEach(x => pending.del.delete(x)); return { persisted: true }; }
    catch (e) { if (!e.retry || i === 2) return { persisted: false, note: "Couldn't save to GitHub: " + e.message }; }
  }
}

// ---- web routes ----
const slug = s => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
async function serve(res, id, ext) {
  const ix = await loadIndex(), g = ix.games.find(x => x.id === id);
  if (!g || (ext === "png" && !g.icon) || (ext === "voice.json" && !g.voice)) { res.writeHead(404); return res.end("not found"); }
  const buf = await readFile(id + "." + ext); if (!buf) { res.writeHead(404); return res.end("missing"); }
  const h = { "cache-control": "public, max-age=86400", "x-content-type-options": "nosniff", "content-length": buf.length };
  if (ext === "png") h["content-type"] = "image/png"; else if (ext === "voice.json") h["content-type"] = "application/json";
  else { h["content-type"] = "text/html; charset=utf-8"; h["content-security-policy"] = "sandbox allow-scripts allow-forms allow-popups allow-pointer-lock allow-modals allow-downloads"; }
  res.writeHead(200, h); res.end(buf);
}
async function route(req, res, act) {
  const s = await accounts.session(req);
  if (!s || s.role !== "owner") return send(res, 403, { error: "Owner only" });
  if (req.method !== "POST") return send(res, 405, { error: "Use POST" });
  const b = await readBody(req);
  if (act === "commit") return send(res, 200, await commit());
  if (act === "upload") return locked(async () => {
    const name = String(b.name || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 60); if (!name) throw fail("Give the game a name", 400);
    const html = b.html; if (typeof html !== "string" || html.length > MAX_HTML) throw fail("The game must be an HTML file under 12 MB", 400);
    if (!/<\s*(html|head|body|script|canvas|div)\b/i.test(html)) throw fail(name + " doesn't look like an HTML game", 400);
    const ix = await loadIndex(), id = slug(name) || "game-" + Date.now().toString(36), prev = ix.games.find(g => g.id === id);
    if (!prev && ix.games.length >= MAX_GAMES) throw fail("The library is full (" + MAX_GAMES + " games)", 400);
    let icon = null; const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(b.icon || ""));
    if (m && m[1].length < MAX_ICON * 1.4) icon = Buffer.from(m[1], "base64");
    fs.mkdirSync(LOCAL, { recursive: true });
    fs.writeFileSync(path.join(LOCAL, id + ".html"), html); pending.put.add(id + ".html"); pending.del.delete(id + ".html");
    if (icon) { fs.writeFileSync(path.join(LOCAL, id + ".png"), icon); pending.put.add(id + ".png"); pending.del.delete(id + ".png"); }
    const entry = { id, name, icon: !!icon || !!(prev && prev.icon), size: html.length, added: Date.now(), ...(prev && prev.voice ? { voice: prev.voice } : {}) };
    ix.games = prev ? ix.games.map(g => g.id === id ? entry : g) : [...ix.games, entry];
    ix.games.sort((a, c) => a.name.localeCompare(c.name)); saveIndex();
    return send(res, 200, { ok: true, id, replaced: !!prev });
  }).catch(e => send(res, st(e), { error: e.message }));
  /* the announcer's lines for a game, made by the owner inside the game: { line name: base64 sound } */
  if (act === "voice") return locked(async () => {
    const ix = await loadIndex(), g = ix.games.find(x => x.id === String(b.id || "")); if (!g) throw fail("No such game", 404);
    const v = b.voice, L = v && typeof v === "object" && !Array.isArray(v) ? Object.entries(v) : []; if (!L.length || L.length > 150 || !L.every(([k, t]) => /^[a-z0-9]{1,16}$/.test(k) && typeof t === "string" && t.length < 6e5 && /^[A-Za-z0-9+/]+=*$/.test(t))) throw fail("Those announcer lines don't look right", 400);
    const out = JSON.stringify(Object.fromEntries(L)); if (out.length > 6e6) throw fail("Those announcer lines are too big (6 MB max)", 400);
    fs.mkdirSync(LOCAL, { recursive: true }); fs.writeFileSync(path.join(LOCAL, g.id + ".voice.json"), out); pending.put.add(g.id + ".voice.json"); pending.del.delete(g.id + ".voice.json"); g.voice = Date.now(); saveIndex();
    return send(res, 200, { ok: true, at: g.voice, ...await commit() });
  }).catch(e => send(res, st(e), { error: e.message }));
  if (act === "remove") return locked(async () => {
    const ix = await loadIndex(), g = ix.games.find(x => x.id === String(b.id || "")); if (!g) throw fail("No such game", 404);
    ix.games = ix.games.filter(x => x !== g); saveIndex();
    for (const rel of [g.id + ".html", g.id + ".png", g.id + ".voice.json"]) { try { fs.unlinkSync(path.join(LOCAL, rel)); } catch (_) {} pending.put.delete(rel); pending.del.add(rel); }
    return send(res, 200, { ok: true });
  }).catch(e => send(res, st(e), { error: e.message }));
  send(res, 404, { error: "Not found" });
}
function handle(req, res) {
  const p = new URL(req.url, "http://x").pathname, f = /^\/games\/([a-z0-9-]{1,40})\.(html|png|voice\.json)$/.exec(p), bad = e => { if (!res.headersSent) send(res, st(e), { error: e.message }); console.error("games:", e.message); };
  if (f && req.method === "GET") { serve(res, f[1], f[2]).catch(bad); return true; }
  if (p === "/api/games" && req.method === "GET") { loadIndex().then(ix => send(res, 200, { games: ix.games, persistent: useGH })).catch(bad); return true; }
  if (!p.startsWith("/api/games/")) return false;
  route(req, res, p.slice("/api/games/".length)).catch(bad); return true;
}
module.exports = { handle };
