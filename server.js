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

http.createServer(async (req, res) => {
  if (proxy.handle(req, res)) return;
  const url = new URL(req.url, "http://x");
  if (url.pathname === "/browser.js" || url.pathname === "/music.js" || url.pathname === "/music.json" || url.pathname === "/tube.html") {
    res.writeHead(200, { "content-type": url.pathname.endsWith(".html") ? "text/html; charset=utf-8" : url.pathname.endsWith(".json") ? "application/json; charset=utf-8" : "text/javascript; charset=utf-8", "cache-control": "no-cache" });
    return fs.createReadStream(path.join(__dirname, url.pathname.slice(1))).pipe(res);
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
    return fs.createReadStream(path.join(__dirname, "index.html")).pipe(res);
  }
  res.writeHead(404); res.end("not found");
}).listen(process.env.PORT || 3000);
