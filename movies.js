// Rat Movies' server half: the owner's list of movies. Plain module; server.js calls handle() before the proxy.
// The owner pastes a link or a site's embed code. Only the address is read from it, and only the players in SITES are accepted, so pasted HTML never reaches a page.
const accounts = require("./accounts"), crypto = require("crypto");
const send = (res, code, o) => { res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store" }); res.end(JSON.stringify(o)); };
const fail = (m, code = 400) => Object.assign(new Error(m), { code });
const body = req => new Promise((ok, no) => { let b = "", over = false; req.on("data", d => { if (over) return; b += d; if (b.length > 8192) { over = true; no(fail("That's too long", 413)); } }); req.on("end", () => { if (over) return; try { const j = JSON.parse(b || "{}"); ok(j && typeof j === "object" ? j : {}); } catch (_) { no(fail("bad json")); } }); req.on("error", no); });
const MAX = 500, HELP = "Use a link or embed code from YouTube, Vimeo, Dailymotion, the Internet Archive or Google Drive, or a direct https link to an .mp4 or .webm file.";
const yt = id => ({ s: "YouTube", u: `https://www.youtube.com/embed/${id}`, p: `https://i.ytimg.com/vi/${id}/hqdefault.jpg` });
const SITES = [ // [host, address -> player, or nothing when it isn't a video]
  [/^youtu\.be$/, u => { const m = /^\/([\w-]{11})$/.exec(u.pathname); return m && yt(m[1]); }],
  [/^((www|m)\.)?youtube(-nocookie)?\.com$/, u => { const v = u.searchParams.get("v") || (/^\/(?:embed|live|shorts)\/([\w-]{11})\/?$/.exec(u.pathname) || [])[1] || ""; return /^[\w-]{11}$/.test(v) && yt(v); }],
  [/^((www|player)\.)?vimeo\.com$/, u => { const m = /^\/(?:video\/)?(\d{5,12})(?:\/([\da-f]{6,20}))?\/?$/.exec(u.pathname), h = m && (m[2] || u.searchParams.get("h") || ""); return m && { s: "Vimeo", u: `https://player.vimeo.com/video/${m[1]}${/^[\da-f]{6,20}$/.test(h) ? "?h=" + h : ""}`, p: "" }; }],
  [/^((www|geo)\.)?dailymotion\.com$|^dai\.ly$/, u => { const v = u.searchParams.get("video") || (/^\/(?:embed\/)?(?:video\/)?([A-Za-z\d]{5,12})\/?$/.exec(u.pathname) || [])[1] || ""; return /^[A-Za-z\d]{5,12}$/.test(v) && { s: "Dailymotion", u: `https://geo.dailymotion.com/player.html?video=${v}`, p: `https://www.dailymotion.com/thumbnail/video/${v}` }; }],
  [/^(www\.)?archive\.org$/, u => { const m = /^\/(?:details|embed)\/([\w.-]{2,100})(?:\/.*)?$/.exec(u.pathname); return m && { s: "Internet Archive", u: `https://archive.org/embed/${m[1]}`, p: `https://archive.org/services/img/${m[1]}` }; }],
  [/^drive\.google\.com$/, u => { const v = (/^\/file\/(?:u\/\d+\/)?d\/([\w-]{20,80})(?:\/.*)?$/.exec(u.pathname) || [])[1] || (u.pathname === "/open" && u.searchParams.get("id")) || ""; return /^[\w-]{20,80}$/.test(v) && { s: "Google Drive", u: `https://drive.google.com/file/d/${v}/preview`, p: "" }; }],
];
const https = t => { try { const u = new URL(t); return u.protocol === "https:" && !u.username && !u.password && !u.port && /\.[a-z]{2,}$/i.test(u.hostname) ? u : null; } catch (_) { return null; } };
function player(t) {
  t = String(t || "").trim(); const f = /<iframe\b[^>]*?\ssrc\s*=\s*(?:"([^"]+)"|'([^']+)')/i.exec(t); if (f) t = (f[1] || f[2]).replace(/&amp;/g, "&"); if (/^\/\//.test(t)) t = "https:" + t; else if (!/^[a-z][a-z\d+.-]*:/i.test(t)) t = "https://" + t;
  const u = https(t.replace(/^http:/i, "https:")); if (!u || /[<>\s]/.test(t)) throw fail("That isn't a video link. " + HELP); const site = SITES.find(x => x[0].test(u.hostname.toLowerCase()));
  if (site) { const r = site[1](u); if (r) return r; throw fail("That page isn't a single video. Open the video itself and copy its link."); }
  if (/\.(mp4|m4v|webm|ogv)$/i.test(u.pathname) && u.href.length <= 600) return { s: "Video file", u: u.href, p: "", file: true };
  throw fail("Rat Movies can't play that site. " + HELP);
}
const text = (v, n) => typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u2028-\u202e\u2066-\u2069]+/g, " ").trim().slice(0, n) : "";
function clean(b) {
  const t = text(b.t, 100); if (!t) throw fail("Give the movie a title"); const x = player(b.u); let p = x.p; if (String(b.p || "").trim()) { const q = https(String(b.p).trim()); if (!q || q.href.length > 600) throw fail("The poster has to be an https link to a picture"); p = q.href; }
  const y = +b.y || 0; if (y && (y < 1880 || y > new Date().getFullYear() + 2 || y % 1)) throw fail("That year doesn't look right"); return { t, u: x.u, s: x.s, p, y, g: text(b.g, 24), d: text(b.d, 500), ...(x.file ? { file: true } : {}) };
}
let line = Promise.resolve(); // changes go one at a time, so two saves can't undo each other
const change = f => { const r = line.then(async () => { const l = ((await accounts.getConf("movies")) || []).slice(), out = f(l); await accounts.setConf("movies", l.length ? l : null); return { movies: l, id: out }; }); line = r.catch(() => {}); return r; };
async function route(req, res, act) {
  const me = await accounts.session(req); if (!me) return send(res, 401, { error: "Sign in to RatOS to use Rat Movies" }); const owner = me.role === "owner";
  if (act === "list") { if (req.method !== "GET") return send(res, 405, { error: "Use GET" }); return send(res, 200, { movies: (await accounts.getConf("movies")) || [], owner }); }
  if (req.method !== "POST") return send(res, 405, { error: "Use POST" }); if (!owner) throw fail("Only the owner can do that", 403); const b = await body(req);
  if (act === "save") { const m = clean(b), id = String(b.id || ""); return send(res, 200, await change(l => { const n = l.findIndex(x => x.id === id); if (id && n < 0) throw fail("That movie was removed", 404); if (n >= 0) { l[n] = { ...m, id, at: l[n].at }; return id; } if (l.length >= MAX) throw fail(`The list is full (${MAX} movies)`, 409); if (l.some(x => x.u === m.u)) throw fail("That movie is already in the list", 409); const k = crypto.randomBytes(5).toString("hex"); l.unshift({ ...m, id: k, at: Date.now() }); return k; })); }
  if (act === "remove") return send(res, 200, await change(l => { const n = l.findIndex(x => x.id === b.id); if (n < 0) throw fail("That movie was already removed", 404); l.splice(n, 1); }));
  send(res, 404, { error: "Not found" });
}
function handle(req, res) {
  const m = /^\/api\/movies\/(\w+)$/.exec(new URL(req.url, "http://x").pathname); if (!m) return false;
  route(req, res, m[1]).catch(e => { const k = typeof e.code === "number"; if (!k) console.error("movies:", e.message); if (!res.headersSent) send(res, k ? e.code : 500, { error: k ? e.message : "Something went wrong" }); }); return true;
}
module.exports = { handle, player };
