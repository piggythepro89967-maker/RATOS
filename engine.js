// Fast page engine for the OPSEC browser: serves Scramjet (sw.js + sj/) and runs the Wisp relay it sends traffic through.
// Ported from aydenluong4-dev/proxy-site. Plain module: server.js calls handle() and upgrade().
const fs = require("fs"), path = require("path"), zlib = require("zlib"), crypto = require("crypto");

let wisp = null;
try {
  wisp = require("./lib/wisp-server.cjs");
  Object.assign(wisp.server.options, {
    port_whitelist: [80, 443, 8080, 8443], // websites only
    allow_udp_streams: false,
    allow_private_ips: false, allow_loopback_ips: false, // never this server's own network
    stream_limit_total: 400, // per visitor connection
    dns_result_order: "ipv4first", dns_ttl: 300,
  });
  wisp.logging.set_level(wisp.logging.WARN);
} catch (e) { console.log("Fast engine relay unavailable, pages will use the classic proxy:", e.message); }

// If PROXY_PASSWORD is set, the relay needs it too: /api/relay (which checks the password) hands out this cookie.
const pass = () => process.env.PROXY_PASSWORD ? crypto.createHmac("sha256", process.env.PROXY_PASSWORD).update("wisp-relay").digest("hex") : "";
const grant = req => pass() && `rxrelay=${pass()}; Path=/wisp/; HttpOnly; SameSite=Strict; Max-Age=2592000` + (/^https/.test(req.headers["x-forwarded-proto"] || "") ? "; Secure" : "");

const TYPES = { ".js": "text/javascript; charset=utf-8", ".wasm": "application/wasm", ".txt": "text/plain; charset=utf-8" };
const files = new Map();
function send(req, res, name, maxAge) {
  let f = files.get(name);
  if (!f) {
    let raw; try { raw = fs.readFileSync(path.join(__dirname, name)); } catch (_) { res.writeHead(404); return res.end(name + " is missing"); }
    files.set(name, f = { raw, gz: zlib.gzipSync(raw), type: TYPES[path.extname(name)] });
  }
  const gz = /\bgzip\b/.test(req.headers["accept-encoding"] || "");
  res.writeHead(200, { "content-type": f.type, "cache-control": maxAge ? "public, max-age=" + maxAge : "no-cache", vary: "Accept-Encoding", ...(gz && { "content-encoding": "gzip" }) });
  res.end(gz ? f.gz : f.raw);
}

// returns true when the request belongs to the engine
function handle(req, res) {
  const url = new URL(req.url, "http://x");
  if (url.pathname === "/sw.js") { send(req, res, "sw.js", 0); return true; }
  const m = /^\/sj\/([a-z.]+\.(?:js|wasm))$/.exec(url.pathname) || /^\/sj\/(NOTICE\.txt)$/.exec(url.pathname);
  if (m) { send(req, res, "sj/" + m[1], 604800); return true; }
  // The service worker was not running for this page: tell the OPSEC window to use the classic proxy instead.
  if (url.pathname.startsWith("/scramjet/") || url.pathname === "/go") {
    let real = ""; try { real = url.pathname === "/go" ? url.searchParams.get("url") || "" : decodeURIComponent(url.pathname.slice(10) + url.search); } catch (_) {}
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    res.end(`<script>parent===window?location.replace("/"):parent.postMessage({ratos:1,type:"fallback",url:${JSON.stringify(real).replace(/</g, "\\u003c")}},location.origin)</script>`);
    return true;
  }
  return false;
}

function upgrade(req, socket, head) {
  let from = ""; try { from = new URL(req.headers.origin).host; } catch (_) {}
  // only pages of this site may use the relay, so other websites cannot borrow this server's bandwidth
  const ours = from && (from === req.headers.host || from === req.headers["x-forwarded-host"]);
  const allowed = !pass() || (req.headers.cookie || "").includes("rxrelay=" + pass());
  if (!wisp || req.url !== "/wisp/" || !ours || !allowed) return socket.destroy();
  socket.on("error", () => socket.destroy());
  wisp.server.routeRequest(req, socket, head);
}
module.exports = { handle, upgrade, grant, ready: () => !!wisp };
