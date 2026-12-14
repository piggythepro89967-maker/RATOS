// Serves RatOS (index.html) and a small allow-listed proxy at /p?url=...
const http = require("http"), fs = require("fs"), path = require("path");
const proxy = require("./proxy");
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

async function handle(req, res) {
  if (proxy.handle(req, res)) return;
  const url = new URL(req.url, "http://x");
  if (url.pathname === "/studio.mp4" || url.pathname === "/gameplay.mp4") {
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
  if (url.pathname === "/browser.js" || url.pathname === "/music.js" || url.pathname === "/music.json" || url.pathname === "/tube.html") {
    if (!fs.existsSync(path.join(__dirname, url.pathname.slice(1)))) { res.writeHead(404); return res.end(url.pathname.slice(1) + " is missing"); }
    res.writeHead(200, { "content-type": url.pathname.endsWith(".html") ? "text/html; charset=utf-8" : url.pathname.endsWith(".json") ? "application/json; charset=utf-8" : "text/javascript; charset=utf-8", "cache-control": "no-cache" });
    return pipeFile(res, path.join(__dirname, url.pathname.slice(1)));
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
  if (url.pathname === "/" || url.pathname === "/index.html") {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    return pipeFile(res, path.join(__dirname, "index.html"));
  }
  res.writeHead(404); res.end("not found");
}

const server = http.createServer((req, res) => {
  handle(req, res).catch(() => { try { if (!res.headersSent) res.writeHead(500); res.end(); } catch (_) {} });
});

// If the port is taken (usually an old copy still running), try the next one instead of crashing.
// On Render the port is fixed by the PORT variable, so there it just reports the problem.
let port = Number(process.env.PORT) || 3000, tries = 0;
server.on("error", (e) => {
  if (e.code === "EADDRINUSE" && !process.env.PORT && tries++ < 20) {
    console.log(`Port ${port} is busy (an old copy is probably still running). Trying ${port + 1}...`);
    port++; server.listen(port);
  } else {
    console.error(e.code === "EADDRINUSE" ? `Port ${port} is already in use. Stop the other copy of the server, then try again.` : e);
    process.exit(1);
  }
});
server.on("listening", () => console.log(`RatOS is running at http://localhost:${port}`));
server.listen(port);
