// RatMusic's server half: search, charts, playlists and artists from the YouTube Data API v3. Plain module; server.js calls handle() before the proxy.
// The owner's Google key is sealed like the AI keys and never goes to a browser. Songs play in YouTube's own player, in shell/music.js.
// Google gives a key about 100 searches a day (everything else is cheap), so answers are kept for a while and shared by everyone.
const accounts = require("./accounts"), words = require("./words");
const API = process.env.YOUTUBE_API || "https://www.googleapis.com/youtube/v3", OEMBED = process.env.YOUTUBE_OEMBED || "https://www.youtube.com/oembed", ENV = (process.env.YOUTUBE_API_KEY || "").trim();
const MINE = Math.max(1, +process.env.MUSIC_SEARCHES_PER_DAY || 25), H = 36e5, DAY = 24 * H;
const send = (res, code, o) => { res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store" }); res.end(JSON.stringify(o)); };
const fail = (m, code = 400) => Object.assign(new Error(m), { code });
const body = req => new Promise((ok, no) => { let b = ""; req.on("data", d => { b += d; if (b.length > 2048) { no(fail("too big", 413)); req.destroy(); } }); req.on("end", () => { try { const j = JSON.parse(b || "{}"); ok(j && typeof j === "object" ? j : {}); } catch (_) { no(fail("bad json")); } }); req.on("error", no); });

const GENV = (process.env.GENIUS_ACCESS_TOKEN || "").trim(); let gkey = "", gkeyAt = 0;
async function getGenius() { if (GENV) return GENV; if (Date.now() - gkeyAt > 6e4) { const c = await accounts.getConf("genius"); gkey = (c && accounts.unseal(c.key)) || ""; gkeyAt = Date.now(); } return gkey; }
let key = "", keyAt = 0;
async function getKey() { if (ENV) return ENV; if (Date.now() - keyAt > 6e4) { const c = await accounts.getConf("youtube"); key = (c && accounts.unseal(c.key)) || ""; keyAt = Date.now(); } return key; }

// what Google says, in words the owner can act on
const WHY = [
  [/API_KEY_INVALID|keyInvalid|badRequest.*key/i, "Google says this API key isn't valid. Copy it again from Google Cloud.", 502],
  [/HTTP_REFERRER_BLOCKED/i, "This key only works for websites. In Google Cloud, set its application restrictions to None (the RatOS server uses it, not the browser).", 502],
  [/IP_ADDRESS_BLOCKED|ipRefererBlocked/i, "This key doesn't allow the RatOS server's address. In Google Cloud, set its application restrictions to None.", 502],
  [/API_KEY_SERVICE_BLOCKED/i, "This key isn't allowed to use YouTube. In Google Cloud, add YouTube Data API v3 to its API restrictions.", 502],
  [/accessNotConfigured|SERVICE_DISABLED/i, "YouTube Data API v3 isn't switched on for this key's project. Enable it in Google Cloud, wait a few minutes and try again.", 502],
  [/quotaExceeded|dailyLimit|RATE_LIMIT_EXCEEDED|rateLimitExceeded/i, "Today's YouTube limit is used up. It resets at midnight Pacific time. Your library and pasted links still work.", 429],
];
async function yt(path, q, k) {
  let r, j; try { r = await fetch(`${API}/${path}?${new URLSearchParams(q)}`, { headers: { "x-goog-api-key": k || await getKey() }, signal: AbortSignal.timeout(12e3) }); j = await r.json(); } catch (_) { throw fail("Can't reach YouTube right now", 502); }
  if (r.ok) return j;
  const e = JSON.stringify(j.error || {}), w = WHY.find(x => x[0].test(e)); if (w) throw Object.assign(fail(w[1], w[2]), { setup: w[2] === 502 });
  throw r.status === 404 ? fail("YouTube can't find that. It may be private or deleted.", 404) : fail("YouTube didn't answer that request (" + r.status + ")", 502);
}

const cache = new Map(); // question -> { at, p }; a failed answer isn't kept
function keep(id, ms, make) {
  const old = cache.get(id); if (old && Date.now() - old.at < ms) return old.p;
  const x = { at: Date.now(), p: make() }; cache.delete(id); cache.set(id, x); if (cache.size > 600) cache.delete(cache.keys().next().value); x.p.catch(() => { if (cache.get(id) === x) cache.delete(id); }); return x.p;
}
const fresh = (id, ms) => { const o = cache.get(id); return !!o && Date.now() - o.at < ms; };
const plain = s => String(s || "").replace(/&(amp|lt|gt|quot|#39);/g, (_, x) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" })[x]); // search answers come HTML-escaped
const secs = d => { const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(d || ""); return m ? (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0) : 0; };
const pic = t => { const u = ((t || {}).medium || (t || {}).high || (t || {}).default || {}).url || ""; return /^https:\/\/[\w.-]+\.(ytimg|ggpht|googleusercontent)\.com\//.test(u) ? u : ""; };
const song = v => ({ i: v.id, t: v.snippet.title, a: v.snippet.channelTitle, c: v.snippet.channelId, d: secs((v.contentDetails || {}).duration), m: v.snippet.categoryId === "10" });
const good = v => v && v.snippet && secs((v.contentDetails || {}).duration) > 0 && (!v.status || v.status.embeddable !== false);
async function songs(ids) { if (!ids.length) return []; const by = new Map(((await yt("videos", { part: "snippet,contentDetails,status", id: ids.join(","), maxResults: 50 })).items || []).filter(good).map(v => [v.id, song(v)])); return ids.map(i => by.get(i)).filter(Boolean); }
async function items(list, page) { const r = await yt("playlistItems", { part: "contentDetails", playlistId: list, maxResults: 50, ...(page ? { pageToken: page } : {}) }); return { songs: await songs([...new Set((r.items || []).map(x => x.contentDetails.videoId))]), next: r.nextPageToken || "" }; }

const uses = new Map(); // account -> { min: [times], day: [times of real searches] }
function meter(me, real) {
  const now = Date.now(), u = uses.get(me.key) || { min: [], day: [] }; uses.set(me.key, u); u.min = u.min.filter(t => now - t < 6e4); u.day = u.day.filter(t => now - t < DAY);
  if (u.min.length >= 90) throw fail("Slow down a little and try again in a minute", 429); u.min.push(now);
  if (real) { if (me.role !== "owner" && u.day.length >= MINE) throw fail(`You've used your ${MINE} new searches for today. Charts, artists and your library still work.`, 429); u.day.push(now); }
}
const VID = /^[\w-]{11}$/, LIST = /^[\w-]{2,64}$/, CHAN = /^UC[\w-]{22}$/, PAGE = /^[\w=-]{0,200}$/;

async function route(req, res, act, url) {
  const me = await accounts.session(req); if (!me) return send(res, 401, { error: "Sign in to RatOS to use RatMusic" });
  const owner = me.role === "owner", k = await getKey(), g = n => String(url.searchParams.get(n) || "").trim();
  if (req.method === "POST" && act === "key") {
    if (!owner) throw fail("Only the owner can do that", 403); if (ENV) throw fail("The key is set on the server as YOUTUBE_API_KEY. Change it there.", 409);
    const b = await body(req); if (b.clear) { await accounts.setConf("youtube", null); key = ""; keyAt = Date.now(); cache.clear(); return send(res, 200, { ok: true }); }
    const n = String(b.key || "").trim(); if (!/^[\w.-]{20,200}$/.test(n)) throw fail("That doesn't look like a Google API key");
    await yt("videos", { part: "id", chart: "mostPopular", maxResults: 1 }, n); // tried before it's saved
    await accounts.setConf("youtube", { key: accounts.seal(n) }); key = n; keyAt = Date.now(); cache.clear(); return send(res, 200, { ok: true });
  }
  if (req.method === "POST" && act === "genius") {
    if (!owner) throw fail("Only the owner can do that", 403); if (GENV) throw fail("The token is set on the server as GENIUS_ACCESS_TOKEN. Change it there.", 409);
    const b = await body(req), drop = () => { for (const x of cache.keys()) if (/^facts /.test(x)) cache.delete(x); gkeyAt = Date.now(); }; if (b.clear) { await accounts.setConf("genius", null); gkey = ""; drop(); return send(res, 200, { ok: true }); }
    const n = String(b.key || "").trim(); if (!/^[\w-]{30,200}$/.test(n)) throw fail("That doesn't look like a Genius access token"); await words.test(n); await accounts.setConf("genius", { key: accounts.seal(n) }); gkey = n; drop(); return send(res, 200, { ok: true });
  }
  if (req.method !== "GET") return send(res, 405, { error: "Use GET" });
  if (act === "status") return send(res, 200, { ready: !!k, owner, genius: !!(await getGenius()), ...(owner ? { env: !!ENV, genv: !!GENV, persistent: accounts.persistent } : {}) });
  if (act === "words" || act === "facts") { // lyrics and song facts: neither needs the YouTube key
    const t = g("t").slice(0, 200), a = g("a").slice(0, 100), d = Math.max(0, Math.min(36000, Math.round(+g("d")) || 0)); if (!t) throw fail("Which song?"); meter(me);
    if (act === "words") return send(res, 200, await keep(`words ${d} ${a} ${t}`.toLowerCase(), DAY, () => words.lyrics(t, a, d))); const gk = await getGenius(); return send(res, 200, gk ? await keep(`facts ${a} ${t}`.toLowerCase(), DAY, () => words.facts(t, a, gk)) : { none: true });
  }
  if (act === "link") { // one pasted video: works without a key
    const id = g("id"); if (!VID.test(id)) throw fail("That isn't a YouTube link"); meter(me);
    return send(res, 200, await keep("link " + id, DAY, async () => {
      if (k) { const [s] = await songs([id]); if (s) return { song: s }; }
      let r; try { r = await fetch(`${OEMBED}?${new URLSearchParams({ format: "json", url: "https://www.youtube.com/watch?v=" + id })}`, { signal: AbortSignal.timeout(9e3) }); } catch (_) { throw fail("Can't reach YouTube right now", 502); }
      if (!r.ok) throw fail("That video can't be played here", 404); const j = await r.json(); return { song: { i: id, t: String(j.title || "YouTube video").slice(0, 200), a: String(j.author_name || "").slice(0, 100), c: "", d: 0, m: true } };
    }));
  }
  if (!k) throw Object.assign(fail(owner ? "Add your YouTube key first" : "The owner hasn't connected YouTube yet", 503), { setup: true });
  if (act === "search") {
    const q = g("q").replace(/\s+/g, " ").toLowerCase().slice(0, 100), type = g("type") || "song", page = g("page"); if (!q) throw fail("Type something to search for"); if (!["song", "artist", "list"].includes(type) || !PAGE.test(page)) throw fail("Unknown search");
    const id = `s ${type} ${page} ${q}`; meter(me, !fresh(id, DAY));
    return send(res, 200, await keep(id, DAY, async () => {
      const r = await yt("search", { part: "snippet", q, maxResults: type === "song" ? 50 : 24, type: { song: "video", artist: "channel", list: "playlist" }[type], ...(type === "song" ? { videoCategoryId: "10", videoEmbeddable: "true" } : {}), ...(page ? { pageToken: page } : {}) }), l = (r.items || []).filter(x => x.id && x.snippet), next = r.nextPageToken || "";
      if (type === "song") return { songs: await songs(l.map(x => x.id.videoId).filter(Boolean)), next };
      return { cards: l.map(x => ({ id: x.id.channelId || x.id.playlistId, n: plain(x.snippet.title), by: type === "list" ? plain(x.snippet.channelTitle) : "", p: pic(x.snippet.thumbnails) })).filter(x => x.id), next };
    }));
  }
  meter(me);
  if (act === "chart") { const rc = /^[A-Z]{2}$/.test(g("region")) ? g("region") : "US"; const get = c => keep("c " + c, 3 * H, async () => ({ region: c, songs: ((await yt("videos", { part: "snippet,contentDetails,status", chart: "mostPopular", videoCategoryId: "10", regionCode: c, maxResults: 50 })).items || []).filter(good).map(song) })); let r; try { r = await get(rc); } catch (e) { if (e.setup || e.code === 429 || rc === "US") throw e; } return send(res, 200, r && r.songs.length ? r : await get("US")); }
  if (act === "list") {
    const id = g("id"), page = g("page"); if (!LIST.test(id) || !PAGE.test(page)) throw fail("That isn't a playlist");
    return send(res, 200, await keep(`l ${id} ${page}`, H, async () => { const [x, p] = await Promise.all([items(id, page), page ? null : yt("playlists", { part: "snippet", id })]), s = p && (p.items || [])[0]; return { ...x, ...(s ? { n: s.snippet.title, by: s.snippet.channelTitle, p: pic(s.snippet.thumbnails) } : {}) }; }));
  }
  if (act === "artist") {
    const id = g("id"), page = g("page"); if (!CHAN.test(id) || !PAGE.test(page)) throw fail("That isn't an artist");
    return send(res, 200, await keep(`a ${id} ${page}`, 6 * H, async () => {
      const c = ((await yt("channels", { part: "snippet,contentDetails", id })).items || [])[0]; if (!c) throw fail("YouTube can't find that artist", 404);
      const x = await items(c.contentDetails.relatedPlaylists.uploads, page), m = x.songs.filter(s => s.m); return { n: c.snippet.title, p: pic(c.snippet.thumbnails), songs: m.length ? m : x.songs, next: x.next };
    }));
  }
  if (act === "songs") { const ids = [...new Set(g("ids").split(","))]; if (!ids.length || ids.length > 50 || !ids.every(x => VID.test(x))) throw fail("Unknown songs"); return send(res, 200, { songs: await songs(ids) }); }
  send(res, 404, { error: "Not found" });
}
function handle(req, res) {
  const url = new URL(req.url, "http://x"), m = /^\/api\/music\/(\w+)$/.exec(url.pathname); if (!m) return false;
  route(req, res, m[1], url).catch(e => { if (!e.code || typeof e.code !== "number") console.error("music:", e.message); if (!res.headersSent) send(res, typeof e.code === "number" ? e.code : 500, { error: typeof e.code === "number" ? e.message : "Something went wrong", ...(e.setup ? { setup: true } : {}) }); }); return true;
}
module.exports = { handle };
