// RatOS's own files, sent small and cached well. Plain module (never listens on a port); server.js calls handle().
//   - text files are compressed once (brotli or gzip) and kept in memory until they change on disk
//   - everything has an ETag, so an unchanged file costs one tiny "304" answer
//   - the page links shell files as ?v=<fingerprint>; such an address never changes, so browsers keep it for a year and
//     a new deploy (new fingerprint) is picked up on the next load
//   - the song list may be shown from the cache while the browser checks for a new one in the background
const fs = require("fs"), path = require("path"), zlib = require("zlib"), crypto = require("crypto");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".png": "image/png", ".webp": "image/webp", ".mp3": "audio/mpeg" };
const ROOT = new Set(["browser.js", "music.js", "music.json", "tube.html", "chat.html", "terminal.html"]), SHELL = path.join(__dirname, "shell");
const cache = new Map(), sha = b => crypto.createHash("sha256").update(b).digest("hex").slice(0, 16);
let ver = "", verAt = 0;
function version() { // one fingerprint for all files the page loads by version
  if (ver && Date.now() - verAt < 2000) return ver; verAt = Date.now();
  const files = [...fs.readdirSync(SHELL).sort().map(f => path.join(SHELL, f)), path.join(__dirname, "browser.js"), path.join(__dirname, "music.js")], stamp = files.map(f => { try { const s = fs.statSync(f); return f + s.size + s.mtimeMs; } catch (_) { return ""; } }).join();
  if (version.stamp !== stamp) { const h = crypto.createHash("sha256"); for (const f of files) try { h.update(fs.readFileSync(f)); } catch (_) {} ver = h.digest("hex").slice(0, 12); version.stamp = stamp; }
  return ver;
}
function load(file, page) {
  const st = fs.statSync(file), v = page ? version() : "", key = st.size + "-" + st.mtimeMs + v, old = cache.get(file); if (old && old.key === key) return old;
  let body = fs.readFileSync(file); if (page) body = Buffer.from(body.toString("utf8").replace(/__V__/g, v));
  const x = { key, body, etag: `"${sha(body)}"`, zip: {}, text: /\.(html|js|css|json)$/.test(file) }; cache.set(file, x); return x;
}
const zip = (x, how) => x.zip[how] || (x.zip[how] = new Promise((ok, no) => { const cb = (e, b) => e ? no(e) : ok(b); how === "br" ? zlib.brotliCompress(x.body, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 6, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: x.body.length } }, cb) : zlib.gzip(x.body, { level: 7 }, cb); }));

function handle(req, res, url) {
  if (req.method !== "GET" && req.method !== "HEAD") return false;
  const p = url.pathname, page = p === "/" || p === "/index.html", m = /^\/shell\/([\w-]+\.(js|css|png|webp|mp3))$/.exec(p), name = page ? "index.html" : m ? m[1] : ROOT.has(p.slice(1)) ? p.slice(1) : "";
  if (!name) return false;
  const file = path.join(m ? SHELL : __dirname, name); let x; try { x = load(file, page); } catch (_) { res.writeHead(404, { "content-type": "text/plain" }); res.end(name + " is missing"); return true; }
  const pinned = !page && url.searchParams.get("v") === version(), art = /\.(png|webp|mp3)$/.test(name);
  const h = { "content-type": TYPES[path.extname(name)], etag: x.etag, "cache-control": pinned ? "public, max-age=31536000, immutable" : art ? "public, max-age=86400, stale-while-revalidate=604800" : name === "music.json" ? "public, max-age=300, stale-while-revalidate=86400" : "no-cache", ...(x.text ? { vary: "accept-encoding" } : {}) };
  if ((req.headers["if-none-match"] || "").split(/,\s*/).some(t => t.replace(/^W\//, "") === x.etag)) { res.writeHead(304, h); res.end(); return true; }
  const ae = String(req.headers["accept-encoding"] || ""), how = !x.text ? "" : /\bbr\b/.test(ae) ? "br" : /\bgzip\b/.test(ae) ? "gzip" : "";
  (async () => { let b = x.body; if (how) try { b = await zip(x, how); h["content-encoding"] = how; } catch (_) { b = x.body; } h["content-length"] = b.length; res.writeHead(200, h); res.end(req.method === "HEAD" ? undefined : b); })().catch(() => res.end());
  return true;
}
module.exports = { handle, version };
