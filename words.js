// RatMusic's lyrics and song facts. Plain module; music.js calls lyrics() and facts().
//   lyrics(): timed lines from LRCLIB (lrclib.net), a free community database that needs no key
//   facts():  cover, album, date and the Genius page, with the owner's Genius key. Genius's API doesn't give out the lyrics themselves
const LRC = process.env.LRCLIB_API || "https://lrclib.net/api", GEN = process.env.GENIUS_API || "https://api.genius.com";
const fail = (m, code) => Object.assign(new Error(m), { code });
const flat = s => String(s || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/&/g, " and ").replace(/['’`]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const bare = t => String(t || "").replace(/\s*[([][^)\]]*[)\]]/g, "").replace(/\s+(ft|feat|featuring)\.?\s.*$/i, "").trim() || String(t || "").trim(); // "Song (feat. X) [Live]" -> "Song"
const lead = a => String(a || "").split(/\s*(?:,|&|\bx\b|\bft\.?|\bfeat\.?|\band\b)\s+/i)[0].trim() || String(a || "");
const has = (a, b) => !!a && !!b && ` ${a} `.includes(` ${b} `), like = (a, b) => has(a, b) || has(b, a);
async function get(url, headers) { let r; try { r = await fetch(url, { headers: { "user-agent": "music-lyrics-client", ...headers }, signal: AbortSignal.timeout(12e3) }); } catch (_) { return { s: 0 }; } return { s: r.status, j: await r.json().catch(() => null) }; }

function lines(lrc) { // "[01:02.50] words" -> [62.5, "words"]
  const out = []; for (const l of String(lrc || "").split(/\r?\n/)) { const m = /^((?:\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\])+)(.*)$/.exec(l.trim()); if (!m) continue; const w = m[2].replace(/<\d+:\d+(?:\.\d+)?>/g, "").replace(/\s+/g, " ").trim().slice(0, 300); for (const x of m[1].matchAll(/\[(\d+):(\d+)(?:[.:](\d+))?\]/g)) out.push([+(+x[1] * 60 + +x[2] + +("0." + (x[3] || 0))).toFixed(2), w]); }
  return out.sort((a, b) => a[0] - b[0]).slice(0, 600);
}
/* the best entry: right song, right artist, nearest length. Without the right artist the length has to match closely */
function best(list, t, a, d) {
  const T = flat(bare(t)), A = flat(lead(a)); let top = null;
  for (const x of Array.isArray(list) ? list : []) {
    if (!x || !(x.syncedLyrics || x.plainLyrics || x.instrumental)) continue; const n = flat(bare(x.trackName)), same = n === T; if (!same && !like(n, T)) continue;
    const who = like(flat(x.artistName), A) || like(flat(x.artistName), flat(a)), off = d && x.duration ? Math.abs(x.duration - d) : 30; if (!who && !(off <= 3 && has(flat(t), flat(x.artistName)) || same && off <= 2 && T.length > 5)) continue;
    const s = (who ? 40 : 0) + (same ? 20 : 0) + (x.syncedLyrics ? 30 : 0) - Math.min(off, 60); if (!top || s > top.s) top = { s, x };
  }
  return top && top.x;
}
async function lyrics(t, a, d) {
  let found = null, down = 0, asks = [{ track_name: bare(t), artist_name: lead(a) }, { q: `${lead(a)} ${bare(t)}` }, { q: bare(t) }];
  for (const q of asks) { const r = await get(`${LRC}/search?${new URLSearchParams(q)}`); if (r.s !== 200) { down++; if (r.s === 429) break; continue; } const x = best(r.j, t, a, d); if (x && (!found || x.syncedLyrics && !found.syncedLyrics)) found = x; if (found && found.syncedLyrics) break; }
  if (!found) { if (down) throw fail("The lyrics site isn't answering right now", 502); return { none: true }; }
  const l = lines(found.syncedLyrics); if (l.length > 1) return { lines: l };
  return found.plainLyrics ? { text: String(found.plainLyrics).split(/\r?\n/).slice(0, 600).map(x => x.trim().slice(0, 300)) } : { inst: true };
}

const pic = u => /^https:\/\/(images|assets)\.(rapgenius|genius)\.com\/[^\s"'<>]+$/.test(u || "") && !/default_cover_image/.test(u) ? u : "";
async function ask(path, key) {
  const r = await get(GEN + path, { authorization: "Bearer " + key }); if (r.s === 200 && r.j && r.j.response) return r.j.response;
  if (r.s === 401 || r.s === 403) throw fail("Genius says this token isn't valid. Copy the Client Access Token again.", 502); throw fail(r.s === 429 ? "Genius is busy. Try again in a minute." : "Can't reach Genius right now", 502);
}
async function facts(t, a, key) {
  const T = flat(bare(t)), A = flat(lead(a)), l = (await ask("/search?q=" + encodeURIComponent(`${lead(a)} ${bare(t)}`), key)).hits || [], h = l.map(x => x && x.result).find(x => x && like(flat(bare(x.title)), T) && like(flat((x.primary_artist || {}).name), A)); if (!h) return { none: true };
  const s = (await ask(`/songs/${+h.id}?text_format=plain`, key)).song || h, al = s.album || {};
  return { art: pic(al.cover_art_url) || pic(s.song_art_image_url), album: String(al.name || "").slice(0, 120), date: String(s.release_date_for_display || "").slice(0, 40), by: (s.producer_artists || []).slice(0, 4).map(x => String(x.name).slice(0, 60)), url: /^https:\/\/genius\.com\/[^\s"'<>]+$/.test(s.url || "") ? s.url : "" };
}
module.exports = { lyrics, facts, test: k => ask("/search?q=hello", k), best, lines };
