// Serves RatOS (index.html) and a small allow-listed proxy at /p?url=...
// Fast path: gzip, ETag, and a 5-minute in-memory cache for search results.
const http = require("http"), fs = require("fs"), path = require("path"), zlib = require("zlib"), crypto = require("crypto");
const OK = /^https:\/\/(html\.duckduckgo\.com\/|duckduckgo\.com\/ac\/|www\.bing\.com\/search\?|raw\.githubusercontent\.com\/|[\w-]+\.github\.io\/)/;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

async function grab(u) {
  for (let i = 0; i < 4; i++) {
    if (!OK.test(u)) throw new Error("blocked");
    const r = await fetch(u, {
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
      headers: { "user-agent": UA, "accept": "text/html,application/json;q=0.9,*/*;q=0.8", "accept-language": "en-US,en;q=0.9" },
    });
    if (r.status >= 300 && r.status < 400 && r.headers.get("location")) { u = new URL(r.headers.get("location"), u).href; continue; }
    return r;
  }
  throw new Error("too many redirects");
}

// pre-compress the page once
const INDEX = fs.readFileSync(path.join(__dirname, "index.html"));
const INDEX_GZ = zlib.gzipSync(INDEX, { level: 9 });
const INDEX_TAG = '"' + crypto.createHash("md5").update(INDEX).digest("hex") + '"';

const cache = new Map(), TTL = 5 * 60e3, MAX = 300;
const wantsGzip = req => /\bgzip\b/.test(req.headers["accept-encoding"] || "");
function send(req, res, status, type, buf, extra = {}) {
  const h = { "content-type": type, ...extra };
  let body = buf;
  if (wantsGzip(req) && buf.length > 1024 && /text|json|javascript/.test(type)) { body = zlib.gzipSync(buf, { level: 5 }); h["content-encoding"] = "gzip"; h.vary = "accept-encoding"; }
  res.writeHead(status, h); res.end(body);
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname === "/p") {
    const target = url.searchParams.get("url") || "";
    const hit = cache.get(target);
    if (hit && Date.now() - hit.t < TTL) return send(req, res, 200, hit.type, hit.buf, { "access-control-allow-origin": "*", "x-cache": "hit" });
    try {
      const r = await grab(target);
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length > 15e6) throw new Error("too big");
      const type = r.headers.get("content-type") || "text/html";
      if (r.status === 200) {
        if (cache.size >= MAX) cache.delete(cache.keys().next().value);
        cache.set(target, { t: Date.now(), type, buf });
      }
      return send(req, res, r.status, type, buf, { "access-control-allow-origin": "*" });
    } catch (e) {
      res.writeHead(403, { "content-type": "text/plain" });
      return res.end(String(e.message));
    }
  }
  if (url.pathname === "/" || url.pathname === "/index.html") {
    const h = { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache", etag: INDEX_TAG, vary: "accept-encoding" };
    if (req.headers["if-none-match"] === INDEX_TAG) { res.writeHead(304, h); return res.end(); }
    if (wantsGzip(req)) { res.writeHead(200, { ...h, "content-encoding": "gzip" }); return res.end(INDEX_GZ); }
    res.writeHead(200, h); return res.end(INDEX);
  }
  res.writeHead(404); res.end("not found");
}).listen(process.env.PORT || 3000);
