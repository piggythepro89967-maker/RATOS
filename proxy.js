// RatOS web proxy. Adapted from the ideas in aydenluong4-dev/proxy-site (server fetch, rewriting, cookie jar).
// Proxied pages always run in an opaque origin (CSP sandbox), so they can never read RatOS storage or keys.
const http = require("http"), https = require("https"), dns = require("dns"), net = require("net"), zlib = require("zlib"), crypto = require("crypto");
const engine = require("./engine");
const cfg = { allowPrivate: false }; // only tests change this
const KEY = process.env.SESSION_SECRET || crypto.randomBytes(32);
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36";
const MAX = 15e6, tokens = new Map(), jars = new Map(), cache = new Map(), searches = new Map();
let cacheSize = 0;
const cap = (m, n) => { while (m.size > n) m.delete(m.keys().next().value); };

const blocked = new net.BlockList(), global6 = new net.BlockList(), special6 = new net.BlockList();
for (const [a, p] of [["0.0.0.0",8],["10.0.0.0",8],["100.64.0.0",10],["127.0.0.0",8],["169.254.0.0",16],["172.16.0.0",12],["192.0.0.0",24],["192.168.0.0",16],["198.18.0.0",15],["224.0.0.0",3]]) blocked.addSubnet(a, p, "ipv4");
global6.addSubnet("2000::", 3, "ipv6");
for (const [a, p] of [["2001::", 23], ["2001:db8::", 32], ["2002::", 16]]) special6.addSubnet(a, p, "ipv6"); // tunnels and reserved ranges (not all of 2001:, Google lives there)
const isPrivate = ip => net.isIPv4(ip) ? blocked.check(ip) : !global6.check(ip, "ipv6") || special6.check(ip, "ipv6");
// checked at connect time, so DNS rebinding cannot slip past
function lookup(host, opts, cb) {
  dns.lookup(host, { all: true }, (e, list) => {
    if (e) return cb(e);
    if (!cfg.allowPrivate && list.some(a => isPrivate(a.address))) return cb(new Error("That address is private and blocked"));
    opts.all ? cb(null, list) : cb(null, list[0].address, list[0].family);
  });
}

const siteOf = u => u.hostname.replace(/^www\./, "");
function mint(sid, site) {
  const t = crypto.createHmac("sha256", KEY).update(sid + "|" + site).digest("base64url").slice(0, 32);
  tokens.delete(t); tokens.set(t, { sid, site }); cap(tokens, 5000); return t;
}
const jar = sid => { if (!jars.has(sid)) { jars.set(sid, new Map()); cap(jars, 500); } return jars.get(sid); };
const cookiesFor = (sid, u) => [...jar(sid).values()].filter(c => (c.hostOnly ? u.hostname === c.domain : u.hostname === c.domain || u.hostname.endsWith("." + c.domain)) && u.pathname.startsWith(c.path) && (!c.secure || u.protocol === "https:") && c.expires > Date.now());
function storeCookies(sid, u, list = []) {
  for (const line of list) {
    const [pair, ...attrs] = line.split(";"), i = pair.indexOf("="); if (i < 1) continue;
    const c = { name: pair.slice(0, i).trim(), value: pair.slice(i + 1).trim(), domain: u.hostname, path: "/", hostOnly: true, expires: Infinity };
    for (const a of attrs) {
      const [k, v = ""] = a.trim().split("="), key = k.toLowerCase();
      if (key === "domain") { const d = v.replace(/^\./, "").toLowerCase(); if (d.includes(".") && (u.hostname === d || u.hostname.endsWith("." + d))) { c.domain = d; c.hostOnly = false; } }
      else if (key === "path" && v[0] === "/") c.path = v;
      else if (key === "secure") c.secure = true;
      else if (key === "httponly") c.httpOnly = true;
      else if (key === "max-age") c.expires = Date.now() + Number(v) * 1000;
      else if (key === "expires" && c.expires === Infinity) c.expires = Date.parse(a.slice(a.indexOf("=") + 1)) || Infinity;
    }
    const id = c.domain + c.path + c.name, j = jar(sid);
    c.expires > Date.now() ? j.set(id, c) : j.delete(id); cap(j, 300);
  }
}

function request(u, { method = "GET", headers = {}, body } = {}) {
  return new Promise((ok, fail) => {
    if (!/^https?:$/.test(u.protocol) || u.username) return fail(new Error("Only plain http and https addresses work"));
    const h = u.hostname.replace(/^\[|\]$/g, "");
    if (!cfg.allowPrivate && (net.isIP(h) ? isPrivate(h) : /(^localhost|\.local|\.internal)$/i.test(h))) return fail(new Error("That address is private and blocked"));
    const r = (u.protocol === "https:" ? https : http).request(u, { method, lookup, headers: { "user-agent": UA, "accept-language": "en-US,en;q=0.9", "accept-encoding": "gzip, br", ...headers } }, res => {
      const enc = res.headers["content-encoding"], s = enc === "gzip" ? res.pipe(zlib.createGunzip()) : enc === "br" ? res.pipe(zlib.createBrotliDecompress()) : res;
      const parts = []; let n = 0;
      s.on("data", d => { if ((n += d.length) > MAX) r.destroy(new Error("Page is too large")); else parts.push(d); });
      s.on("end", () => { clearTimeout(timer); ok({ status: res.statusCode, headers: res.headers, body: Buffer.concat(parts) }); });
      s.on("error", fail);
    });
    const timer = setTimeout(() => r.destroy(new Error("The site took too long to answer")), 15000);
    r.on("error", e => { clearTimeout(timer); fail(e); });
    r.end(body);
  });
}

const attr = s => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const js = v => JSON.stringify(v).replace(/</g, "\\u003c");
function wrap(value, base, token) {
  if (!/^(https?:)?\/|^https?:/i.test(value)) return value; // relative URLs already resolve inside the proxy path
  try { const u = new URL(value, base); return `/x/${token}/${u.protocol.slice(0, -1)}/${u.host}${u.pathname}${u.search}${u.hash}`; } catch { return value; }
}
const css = (s, base, t) => s.replace(/(url\(\s*['"]?|@import\s+['"])((?:https?:)?\/[^'")\s]*)/gi, (m, p, v) => p + wrap(v, base, t));
function html(src, page, token, cookie) {
  let base = page.href;
  src = src.replace(/<base\b[^>]*>/i, m => { const h = /href\s*=\s*["']([^"']*)/i.exec(m); if (!h) return ""; base = new URL(h[1], page).href; return `<base href="${attr(wrap(base, page, token))}">`; });
  const parts = src.split(/(<script\b[^>]*>[\s\S]*?<\/script\s*>)/i).map(part => {
    const script = /^<script\b/i.test(part), end = script ? part.indexOf(">") + 1 : part.length;
    let tags = part.slice(0, end)
      .replace(/<meta[^>]+http-equiv\s*=\s*["']?content-security-policy[^>]*>/gi, "")
      .replace(/\s(integrity|nonce)\s*=\s*("[^"]*"|'[^']*')/gi, "")
      .replace(/(\s(?:src|href|action|formaction|poster|data-src)\s*=\s*)(["'])(.*?)\2/gi, (m, p, q, v) => p + q + wrap(v.replace(/&amp;/g, "&"), base, token).replace(/&/g, "&amp;") + q)
      .replace(/(\ssrcset\s*=\s*)(["'])(.*?)\2/gi, (m, p, q, v) => p + q + v.split(/,\s+/).map(x => { const [u, ...d] = x.trim().split(/\s+/); return [wrap(u, base, token), ...d].join(" "); }).join(", ") + q)
      .replace(/<img\b(?![^>]*\sloading=)/gi, '<img loading="lazy"');
    if (!script) tags = css(tags, base, token);
    return tags + part.slice(end);
  }).join("");
  const based = /<base\b/i.test(parts) ? "" : `<base href="${attr(wrap(page.href, page, token))}">`;
  const boot = based + `<script>(${shim})(${js(token)},${js(page.href)},${js(cookie)})</script>`;
  return /<head\b[^>]*>/i.test(parts) ? parts.replace(/<head\b[^>]*>/i, m => m + boot) : boot + parts;
}

// Runs inside every proxied page.
function shim(token, real, cookie) {
  const root = location.origin + "/x/" + token + "/";
  const send = m => parent.postMessage({ ratos: 1, ...m }, "*");
  const mark = "__rx=" + token + "~" + real.split(":")[0] + "~" + new URL(real).host;
  const clean = v => { const u = new URL(v); return u.pathname + u.search + (u.search ? "&" : "?") + mark + u.hash; };
  const bare = s => s.replace(/([?&])__rx=[^&#]*&?/, "$1").replace(/[?&](?=#|$)/, "");
  try { history.replaceState(history.state, "", clean(real)); } catch {}
  Object.defineProperty(navigator, "serviceWorker", { value: undefined, configurable: true });
  for (const k of ["indexedDB", "caches"]) Object.defineProperty(window, k, { value: undefined, configurable: true });
  const toReal = v => { const u = new URL(bare(String(v)), document.baseURI); if (u.href.startsWith(root)) { const m = u.href.slice(root.length).match(/^(https?)\/(.*)$/); if (m) return m[1] + "://" + m[2]; } if (u.origin === location.origin) return new URL(u.pathname + u.search + u.hash, real).href; return u.href; };
  const wrap = v => { try { const u = new URL(toReal(v)); return /^https?:$/.test(u.protocol) ? root + u.protocol.slice(0, -1) + "/" + u.host + u.pathname + u.search + u.hash : v; } catch { return v; } };
  // opaque origins have no storage or cookies, so give scripts in-memory stand-ins
  const store = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), clear: () => m.clear(), key: i => [...m.keys()][i] ?? null, get length() { return m.size; } }; };
  for (const k of ["localStorage", "sessionStorage"]) Object.defineProperty(window, k, { value: store(), configurable: true });
  const ck = new Map(cookie.split("; ").filter(Boolean).map(c => [c.split("=")[0], c]));
  Object.defineProperty(document, "cookie", { get: () => [...ck.values()].join("; "), set: v => { const p = String(v).split(";")[0]; ck.set(p.split("=")[0].trim(), p); } });
  const f = window.fetch;
  window.fetch = (i, o) => { const r = i instanceof Request ? new Request(wrap(i.url), i) : wrap(String(i)); return f(r, { ...o, credentials: "omit" }); };
  const open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (m, u, ...a) { open.call(this, m, wrap(String(u)), ...a); Object.defineProperty(this, "withCredentials", { get: () => false, set() {} }); };
  const set = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function (n, v) { set.call(this, n, /^(src|href|action)$/i.test(n) && /^(https?:)?\//.test(v) ? wrap(v) : v); };
  for (const [C, p] of [[HTMLScriptElement, "src"], [HTMLImageElement, "src"], [HTMLLinkElement, "href"], [HTMLIFrameElement, "src"]]) {
    const d = Object.getOwnPropertyDescriptor(C.prototype, p);
    Object.defineProperty(C.prototype, p, { ...d, set(v) { d.set.call(this, /^(https?:)?\//.test(v) ? wrap(String(v)) : v); } });
  }
  const moved = () => send({ type: "page", url: toReal(location.href), title: document.title });
  for (const k of ["pushState", "replaceState"]) { const o = history[k].bind(history); history[k] = (s, t, u) => { if (u != null) real = toReal(u); try { o(s, t, u == null ? u : clean(real)); } catch {} send({ type: "page", url: real, title: document.title }); }; }
  window.open = u => { if (u) send({ type: "open", url: toReal(u), tab: true }); return null; };
  addEventListener("click", e => {
    const a = e.target.closest && e.target.closest("a[href]"); if (!a || e.defaultPrevented) return;
    const h = a.getAttribute("href"); if (h[0] === "#") { e.preventDefault(); location.hash = h; return; }
    if (/^(javascript:|mailto:|tel:)/i.test(h)) return;
    e.preventDefault(); send({ type: "open", url: toReal(a.href), tab: e.ctrlKey || e.metaKey || a.target === "_blank" });
  });
  addEventListener("submit", e => {
    const fm = e.target; if (e.defaultPrevented) return; fm.target = "_self";
    const action = toReal(fm.getAttribute("action") || real);
    if ((fm.getAttribute("method") || "get").toLowerCase() === "get") { e.preventDefault(); const u = new URL(action); u.search = new URLSearchParams(new FormData(fm, e.submitter)); send({ type: "open", url: u.href }); }
    else fm.setAttribute("action", wrap(action));
  });
  addEventListener("DOMContentLoaded", moved); addEventListener("load", moved); addEventListener("hashchange", moved);
}

const SANDBOX = "sandbox allow-scripts allow-forms allow-modals allow-pointer-lock";
function reply(req, res, status, type, body, extra = {}) {
  const h = { "content-type": type, "access-control-allow-origin": "*", "content-security-policy": SANDBOX, "referrer-policy": "unsafe-url", "x-content-type-options": "nosniff", "cache-control": "no-store", ...extra };
  if (body.length > 1000 && /text|javascript|json|xml|svg/.test(type) && /gzip/.test(req.headers["accept-encoding"] || "")) { body = zlib.gzipSync(body); h["content-encoding"] = "gzip"; }
  res.writeHead(status, h); res.end(body);
}
const notice = (req, res, url, why) => reply(req, res, 200, "text/html; charset=utf-8", Buffer.from(`<meta name="viewport" content="width=device-width"><body style="font:15px system-ui;background:#0a141c;color:#dce8ee;text-align:center;padding:60px 20px"><h2>This page can't be shown here</h2><p>${attr(why)}</p><p>${attr(url)}</p><button style="padding:10px 18px" onclick="parent.postMessage({ratos:1,type:'external'},'*')">Open in new tab</button><script>parent.postMessage({ratos:1,type:'page',url:${js(url)},title:'Unavailable'},'*')</script>`));
const readBody = req => new Promise((ok, fail) => { const p = []; let n = 0; req.on("data", d => { if ((n += d.length) > 2e6) { fail(new Error("Form is too large")); req.destroy(); } else p.push(d); }); req.on("end", () => ok(Buffer.concat(p))); });

async function proxy(req, res, token, target) {
  const info = tokens.get(token);
  if (req.method === "OPTIONS") { res.writeHead(204, { "access-control-allow-origin": "*", "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE", "access-control-allow-headers": req.headers["access-control-request-headers"] || "*" }); return res.end(); }
  if (!info) return notice(req, res, target.href, "This tab's session expired. Press reload.");
  const own = siteOf(target) === info.site, doc = /^(iframe|document)$/.test(req.headers["sec-fetch-dest"] || "");
  const headers = {};
  for (const k of ["accept", "content-type", "authorization", "x-requested-with", "range"]) if (req.headers[k]) headers[k] = req.headers[k];
  for (const k in req.headers) if (/^x-(?!forwarded|real-ip|ratos|key|render)/.test(k)) headers[k] = req.headers[k];
  const sent = own ? cookiesFor(info.sid, target) : [];
  if (sent.length) headers.cookie = sent.map(c => c.name + "=" + c.value).join("; ");
  if (req.method !== "GET" && req.method !== "HEAD") { headers.origin = target.origin; headers.referer = target.href; }
  const body = /GET|HEAD/.test(req.method) ? undefined : await readBody(req);
  if (body) headers["content-length"] = body.length;
  const plain = req.method === "GET" && !doc && !sent.length && !headers.authorization && !headers.range;
  let r = plain && cache.get(target.href);
  if (!r || r.until < Date.now()) {
    r = await request(target, { method: req.method, headers, body });
    if (own) storeCookies(info.sid, target, r.headers["set-cookie"]);
    const cc = r.headers["cache-control"] || "", age = Number(/max-age=(\d+)/.exec(cc)?.[1] || 0);
    if (plain && r.status === 200 && age && !/no-store|private/.test(cc) && !r.headers["set-cookie"] && !r.headers.vary?.includes("*") && /css|javascript|image|font/.test(r.headers["content-type"] || "")) {
      r.until = Date.now() + Math.min(age, 3600) * 1000;
      cacheSize -= cache.get(target.href)?.body.length || 0; cache.set(target.href, r); cacheSize += r.body.length;
      for (const [k, v] of cache) { if (cacheSize <= 40e6) break; cache.delete(k); cacheSize -= v.body.length; }
    }
  }
  if (r.status >= 300 && r.status < 400 && r.headers.location) {
    const next = new URL(r.headers.location, target);
    // a new site needs a new token, which only the RatOS window can ask for
    if (doc && siteOf(next) !== info.site) return reply(req, res, 200, "text/html", Buffer.from(`<script>parent.postMessage({ratos:1,type:'redirect',url:${js(next.href)}},'*')</script>`));
    res.writeHead(r.status, { location: wrap(next.href, target, token), "access-control-allow-origin": "*", "referrer-policy": "unsafe-url" }); return res.end();
  }
  // the OPSEC window answers this by showing quick results from another engine
  if (doc && searchBlocked(target, r.status, r.body.toString())) return reply(req, res, 200, "text/html", Buffer.from(`<script>parent.postMessage({ratos:1,type:'blocked',url:${js(target.href)}},'*')</script>`));
  let type = r.headers["content-type"] || "application/octet-stream", out = r.body;
  if (/text\/(html|css)/i.test(type)) {
    let text; try { text = new TextDecoder(/charset=["']?([\w-]+)/i.exec(type)?.[1] || "utf-8").decode(out); } catch { text = out.toString(); }
    const visible = own ? cookiesFor(info.sid, target).filter(c => !c.httpOnly).map(c => c.name + "=" + c.value).join("; ") : "";
    const isHtml = /html/i.test(type);
    out = Buffer.from(isHtml ? html(text, target, token, visible) : css(text, target.href, token));
    type = (isHtml ? "text/html" : "text/css") + "; charset=utf-8";
  }
  const extra = r.until ? { "cache-control": "private, max-age=" + Math.floor((r.until - Date.now()) / 1000) } : {};
  if (r.headers["content-disposition"]) extra["content-disposition"] = r.headers["content-disposition"];
  for (const k of ["content-range", "accept-ranges"]) if (r.headers[k]) extra[k] = r.headers[k];
  reply(req, res, r.status, type, out, extra);
}

const text = s => s.replace(/<[^>]*>/g, "").replace(/&#x([\da-f]+);/gi, (m, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(+n)).replace(/&(amp|lt|gt|quot|nbsp);/g, (m, k) => ({ amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " " })[k]).trim();
function parseResults(engine, page) {
  const out = [];
  for (const block of page.split(engine === "bing" ? /<li class="b_algo/ : /<div class="result results_links/).slice(1)) {
    const a = (engine === "bing" ? /<h2[^>]*>\s*<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/ : /<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/).exec(block); if (!a) continue;
    let url = text(a[1]);
    const ddg = /[?&]uddg=([^&]+)/.exec(url), bing = /bing\.com\/ck\/a.*[?&]u=a1([\w-]+)/.exec(url);
    if (ddg) url = decodeURIComponent(ddg[1]); else if (bing) url = Buffer.from(bing[1], "base64url").toString();
    if (!/^https?:/.test(url) || /duckduckgo\.com\/y\.js/.test(url)) continue;
    const s = (engine === "bing" ? /<p[^>]*>([\s\S]*?)<\/p>/ : /class="result__snippet"[^>]*>([\s\S]*?)<\/a>/).exec(block);
    out.push({ url, title: text(a[2]), snippet: s ? text(s[1]) : "" });
  }
  return out;
}

function parseBingRss(xml) {
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(m => {
    const g = t => text((new RegExp(`<${t}>([\\s\\S]*?)</${t}>`).exec(m[1])?.[1] || "").replace(/^<!\[CDATA\[|\]\]>$/g, ""));
    return { url: g("link"), title: g("title"), snippet: g("description") };
  }).filter(r => /^https?:/.test(r.url));
}
function parseDdgLite(page) {
  const snips = [...page.matchAll(/class=['"]result-snippet['"][^>]*>([\s\S]*?)<\/td>/g)].map(m => text(m[1]));
  return [...page.matchAll(/<a[^>]*href=["']([^"']+)["'][^>]*class=['"]result-link['"][^>]*>([\s\S]*?)<\/a>/g)].map((m, i) => {
    let url = text(m[1]); const d = /[?&]uddg=([^&]+)/.exec(url); if (d) url = decodeURIComponent(d[1]);
    return { url, title: text(m[2]), snippet: snips[i] || "" };
  }).filter(r => /^https?:/.test(r.url) && !/duckduckgo\.com\/y\.js/.test(r.url));
}
// Ask the chosen engine first; if it refuses or sends nothing useful, ask the other one. Each result says who it came from.
async function findResults(engine, q) {
  const e = encodeURIComponent(q);
  const ask = async (from, url, parse) => {
    const r = await request(new URL(url), { headers: { accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8" } });
    const list = parse(r.body.toString()); if (!list.length) throw new Error("no results");
    return list.map(x => ({ ...x, from }));
  };
  const bing = () => Promise.any([ask("Bing", "https://www.bing.com/search?q=" + e, p => parseResults("bing", p)), ask("Bing", "https://www.bing.com/search?format=rss&count=20&q=" + e, parseBingRss)]);
  const ddg = () => ask("DuckDuckGo", "https://html.duckduckgo.com/html/?q=" + e, p => parseResults("ddg", p)).catch(() => ask("DuckDuckGo", "https://lite.duckduckgo.com/lite/?q=" + e, parseDdgLite));
  for (const f of engine === "bing" ? [bing, ddg] : [ddg, bing]) try { return await f(); } catch {}
  return [];
}
// did a search engine answer with a robot check (or, for Google, a page that is blank without its own scripts) instead of results?
function searchBlocked(u, status, page) {
  if (/(^|\.)duckduckgo\.com$/.test(u.hostname)) return [202, 403, 418].includes(status) || /anomaly-modal|challenge-form/i.test(page);
  if (/(^|\.)google\.com$/.test(u.hostname)) return u.pathname.startsWith("/sorry") || (u.pathname === "/search" && (status === 429 || /unusual traffic|\/httpservice\/retry\/enablejs/i.test(page)));
  if (u.hostname === "www.bing.com") return u.pathname === "/search" && /captcha|challenge/i.test(page) && !/b_algo/.test(page);
  if (/^(www\.mojeek|search\.yahoo)\.com$/.test(u.hostname)) return u.pathname === "/search" && (status >= 400 || /<title>\s*captcha/i.test(page));
  return false;
}

async function api(req, res, url) {
  const send = (status, data) => { res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }); res.end(JSON.stringify(data)); };
  // custom header: proxied pages cannot pass the CORS preflight, so only the RatOS window gets in
  if (req.headers["x-ratos"] !== "1") return send(403, { error: "forbidden: this API only answers requests from the RatOS browser window (missing x-ratos header)" });
  if (process.env.PROXY_PASSWORD && req.headers["x-key"] !== process.env.PROXY_PASSWORD) return send(401, { error: "password" });
  if (req.method !== "GET" && req.method !== "HEAD") return send(405, { error: "Use GET for " + url.pathname });
  if (url.pathname === "/api/relay") { const c = engine.grant(req); if (c) res.setHeader("set-cookie", c); return send(200, { ok: engine.ready() }); }
  const q = (url.searchParams.get("q") || "").slice(0, 300);
  if (url.pathname === "/api/token") {
    const sid = url.searchParams.get("sid") || "";
    let t; try { t = new URL(url.searchParams.get("url") || ""); } catch { return send(400, { error: "bad address: the url parameter is missing or not a valid web address" }); }
    if (!/^[\w-]{20,64}$/.test(sid)) return send(400, { error: "bad session id" });
    if (!/^https?:$/.test(t.protocol)) return send(400, { error: "bad address: only http and https addresses work" });
    return send(200, { src: wrap(t.href, t, mint(sid, siteOf(t))) });
  }
  if (url.pathname === "/api/suggest") {
    const r = await request(new URL("https://duckduckgo.com/ac/?type=list&q=" + encodeURIComponent(q)));
    let list; try { list = JSON.parse(r.body)[1]; } catch { list = null; }
    if (!Array.isArray(list)) return send(502, { error: "Search suggestions are unavailable right now" });
    return send(200, list.slice(0, 8));
  }
  if (url.pathname === "/api/search") {
    const name = url.searchParams.get("engine") === "bing" ? "bing" : "ddg", key = name + q, hit = searches.get(key);
    if (hit && hit.until > Date.now()) return send(200, await hit.p);
    const p = findResults(name, q);
    searches.set(key, { p, until: Date.now() + 300000 }); cap(searches, 100);
    try { const list = await p; if (!list.length) searches.delete(key); return send(200, list); } catch (e) { searches.delete(key); throw e; }
  }
  send(404, { error: "Unknown API route " + url.pathname, routes: ["/api/token", "/api/search", "/api/suggest", "/api/relay"] });
}

// returns true when the request belongs to the proxy
function handle(req, res) {
  const run = (p, fallback) => p.catch(e => { if (!res.headersSent) fallback(e); });
  const m = /^\/x\/([\w-]+)\/(https?)\/(.*)$/.exec(req.url);
  if (m) { let t; try { t = new URL(m[2] + "://" + m[3]); } catch { res.writeHead(400); res.end(); return true; } run(proxy(req, res, m[1], t), e => /^(iframe|document)$/.test(req.headers["sec-fetch-dest"]) ? notice(req, res, t.href, e.message) : reply(req, res, 502, "text/plain", Buffer.from(e.message))); return true; }
  if (req.url.startsWith("/api/")) { run(Promise.resolve().then(() => api(req, res, new URL(req.url, "http://x"))), e => { res.writeHead(502, { "content-type": "application/json" }); res.end(JSON.stringify({ error: e.message })); }); return true; }
  // root-relative requests made by a proxied page: send them back to that page's site
  const mk = /[?&]__rx=([\w-]+)~(https?)~([^&#]+)/, own = mk.exec(req.url), from = mk.exec(req.headers.referer || "");
  const back = own || (from && !/^\/(x|api)\//.test(req.url) && from);
  if (back) { res.writeHead(307, { location: `/x/${back[1]}/${back[2]}/${back[3]}` + req.url.replace(/([?&])__rx=[^&#]*&?/, "$1").replace(/[?&]$/, ""), "access-control-allow-origin": "*" }); res.end(); return true; }
  const ref = /^https?:\/\/([^/]+)(\/x\/[\w-]+\/https?\/[^/?#]+)/.exec(req.headers.referer || "");
  if (ref && ref[1] === req.headers.host) { res.writeHead(307, { location: ref[2] + req.url, "access-control-allow-origin": "*" }); res.end(); return true; }
  return false;
}
module.exports = { handle, cfg, isPrivate, parseResults, parseBingRss, parseDdgLite, searchBlocked };
