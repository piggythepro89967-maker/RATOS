// Serves RatOS (index.html), the OPSEC browser backend (proxy.js: /api/* and /x/*) and a small allow-listed proxy at /p?url=...
// This file is the ONLY place that creates an HTTP server. proxy.js is a plain module and never listens on a port.
const http = require("http"), fs = require("fs"), path = require("path");
const proxy = require("./proxy");
const accounts = require("./accounts");
const ai = require("./ai");
const games = require("./games");
const chess = require("./chess"), uno = require("./uno"), music = require("./music"), movies = require("./movies");
const engine = require("./engine");
const statics = require("./statics");
const chat = require("./chat"), remote = require("./remote"), gamenet = require("./gamenet");
const OK = /^https:\/\/(html\.duckduckgo\.com|raw\.githubusercontent\.com|[\w-]+\.github\.io)\//;

async function grab(u) {
  for (let i = 0; i < 4; i++) {
    if (!OK.test(u)) throw new Error("blocked");
    const r = await fetch(u, {
      redirect: "manual",
      headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36", "accept-language": "en-US,en;q=0.9" },
    });
    if (r.status >= 300 && r.status < 400 && r.headers.get("location")) { u = new URL(r.headers.get("location"), u).href; continue; }
    return r;
  }
  throw new Error("too many redirects");
}

// stream a file; a missing or unreadable file never crashes the server
function pipeFile(res, file, opts) {
  const s = fs.createReadStream(file, opts);
  s.on("error", () => { if (!res.headersSent) res.writeHead(404); res.end(); });
  res.on("close", () => s.destroy());
  return s.pipe(res);
}

const wantsJson = (req, url) => url.pathname.startsWith("/api/") || /application\/json/.test(req.headers.accept || "") && !/text\/html/.test(req.headers.accept || "");
function notFound(req, res, url) {
  if (wantsJson(req, url)) { res.writeHead(404, { "content-type": "application/json", "cache-control": "no-store" }); return res.end(JSON.stringify({ error: "Not found: " + url.pathname })); }
  res.writeHead(404, { "content-type": "text/plain; charset=utf-8" }); res.end("not found");
}

async function handle(req, res) {
  // OPSEC browser backend first: /x/<token>/... (proxied pages) and /api/token, /api/search, /api/suggest
  if (accounts.handle(req, res)) return; // /api/auth/* (must come before the proxy, which claims every /api/ path)
  const gated = /^\/(api|x|p|games|scramjet|chatpic|chatgif|chatfile)(\/|\?|$)/.test(req.url) && await accounts.bannedNow(req);
  if (gated) { res.writeHead(403, { "content-type": "application/json", "cache-control": "no-store" }); return res.end(JSON.stringify({ banned: true, error: "You are banned", reason: gated.reason, until: gated.until || null })); }
  if (ai.handle(req, res)) return; // /api/ai/* (also before the proxy)
  if (games.handle(req, res)) return; // /api/games/* and /games/* (the game library)
  if (chess.handle(req, res)) return; // /api/chess/*, /chess.html and /chesscore.js (RatChess)
  if (uno.handle(req, res)) return; // /api/uno/* (online UNO tables)
  if (movies.handle(req, res)) return; // /api/movies/* (Rat Movies: the owner's list)
  if (music.handle(req, res)) return; // /api/music/* (RatMusic: search and charts)
  if (chat.handle(req, res)) return; // /chatpic/*, /chatgif/* and /chatfile (RatChat pictures and files)
  if (proxy.handle(req, res)) return;
  if (engine.handle(req, res)) return; // /sw.js, /sj/* and /scramjet/* (the fast page engine)
  const url = new URL(req.url, "http://x");
  if (url.pathname === "/healthz") { res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }); return res.end(JSON.stringify({ ok: true, uptime: Math.round(process.uptime()) })); }
  if (url.pathname === "/studio.mp4" || url.pathname === "/gameplay.mp4" || url.pathname === "/launch.mp4") {
    const name = url.pathname.slice(1), f = path.join(__dirname, name);
    let st; try { st = fs.statSync(f); } catch (_) { res.writeHead(404); return res.end(name + " is missing"); }
    const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || "");
    if (m && (m[1] || m[2])) {
      let a = m[1] ? +m[1] : st.size - +m[2], z = m[1] && m[2] ? +m[2] : st.size - 1;
      z = Math.min(z, st.size - 1);
      if (a > z || a >= st.size) { res.writeHead(416, { "content-range": `bytes */${st.size}` }); return res.end(); }
      res.writeHead(206, { "content-type": "video/mp4", "accept-ranges": "bytes", "content-range": `bytes ${a}-${z}/${st.size}`, "content-length": z - a + 1 });
      return pipeFile(res, f, { start: a, end: z });
    }
    res.writeHead(200, { "content-type": "video/mp4", "accept-ranges": "bytes", "content-length": st.size, "cache-control": "public, max-age=86400" });
    return pipeFile(res, f);
  }
  if (statics.handle(req, res, url)) return; // the page itself, /shell/*, browser.js and tube.html
  // images and sounds for the Doors prank (fixed list, so nothing else on disk is reachable)
  const asset = /^\/ransom\/([\w-]+\.(png|jpg|mp3|cur))$/.exec(url.pathname);
  if (asset) {
    const f = path.join(__dirname, "ransom", asset[1]);
    if (!fs.existsSync(f)) { res.writeHead(404); return res.end(asset[1] + " is missing"); }
    res.writeHead(200, { "content-type": { png: "image/png", jpg: "image/jpeg", mp3: "audio/mpeg", cur: "image/x-icon" }[asset[2]], "cache-control": "public, max-age=86400" });
    return pipeFile(res, f);
  }
  if (url.pathname === "/p") {
    try {
      const r = await grab(url.searchParams.get("url") || "");
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length > 15e6) throw new Error("too big");
      res.writeHead(r.status, { "content-type": r.headers.get("content-type") || "text/html", "access-control-allow-origin": "*", "content-security-policy": "sandbox allow-scripts" });
      return res.end(buf);
    } catch (e) {
      res.writeHead(403, { "content-type": "text/plain" });
      return res.end(String(e.message));
    }
  }
  notFound(req, res, url);
}

const server = http.createServer((req, res) => {
  handle(req, res).catch((e) => {
    try {
      if (!res.headersSent) { res.writeHead(500, { "content-type": "application/json" }); res.end(JSON.stringify({ error: "Server error: " + (e && e.message || e) })); }
      else res.end();
    } catch (_) {}
  });
});

server.on("upgrade", async (req, socket, head) => { socket.on("error", () => {}); if (await accounts.bannedNow(req)) return socket.destroy(); try { if (!chat.upgrade(req, socket) && !remote.upgrade(req, socket) && !gamenet.upgrade(req, socket)) engine.upgrade(req, socket, head); } catch (_) { socket.destroy(); } }); // /wisp/ (the relay the fast page engine uses)

// Render gives us the port in PORT (10000) and needs the server on 0.0.0.0.
// Locally, if the port is taken (usually an old copy still running), try the next one instead of crashing.
function start() {
  let port = Number(process.env.PORT) || 3000, tries = 0;
  server.on("error", (e) => {
    if (e.code === "EADDRINUSE" && !process.env.PORT && tries++ < 20) {
      console.log(`Port ${port} is busy (an old copy is probably still running). Trying ${port + 1}...`);
      port++; server.listen(port, "0.0.0.0");
    } else {
      console.error(e.code === "EADDRINUSE" ? `Port ${port} is already in use. Stop the other copy of the server, then try again.` : e);
      process.exit(1);
    }
  });
  server.on("listening", () => console.log(`RatOS is running on port ${server.address().port}`));
  server.listen(port, "0.0.0.0");
  const quit = () => { server.close(() => accounts.idle().finally(() => process.exit(0))); setTimeout(() => process.exit(0), 12000).unref(); chat.closeAll(); remote.closeAll(); gamenet.closeAll(); }; // the last saves (accounts, chat) finish first
  process.on("SIGTERM", quit); process.on("SIGINT", quit);
}
if (require.main === module) start();
module.exports = { server, handle, start };
