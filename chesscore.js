// RatChess engine: the rules of chess, a small computer opponent, and the move scoring Coach Mittens uses.
// One file for both sides: the server uses it to check every online move, the browser uses it for the board.
// Squares are 0..63 starting at a8 (0) going right and down to h1 (63), like a FEN string reads.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(); else root.RC = factory();
})(this, function () {
  "use strict";
  const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", FILES = "abcdefgh";
  const sqName = i => FILES[i & 7] + (8 - (i >> 3)), sqIdx = s => (8 - +s[1]) * 8 + FILES.indexOf(s[0]);
  const white = p => p < "a"; // uppercase = white (only call on a real piece)
  const KN = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
  const KG = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
  const BD = [[-1, -1], [-1, 1], [1, -1], [1, 1]], RD = [[-1, 0], [1, 0], [0, -1], [0, 1]];

  function key(st) { // identifies a position for the repetition rule
    let ep = "-"; if (st.ep >= 0) { const er = st.ep >> 3, ef = st.ep & 7, pr = st.t === "w" ? er + 1 : er - 1, P = st.t === "w" ? "P" : "p"; if ([ef - 1, ef + 1].some(f => f >= 0 && f < 8 && st.b[pr * 8 + f] === P)) ep = st.ep; }
    return st.b.map(p => p || "1").join("") + st.t + st.c + ep;
  }
  function load(fen) {
    const [pl, t, c, ep, hm, fm] = fen.trim().split(/\s+/), b = [];
    for (const ch of pl) { if (ch === "/") continue; if (ch >= "1" && ch <= "8") for (let i = 0; i < +ch; i++) b.push(""); else b.push(ch); }
    if (b.length !== 64) throw new Error("bad position");
    const st = { b, t: t === "b" ? "b" : "w", c: c && c !== "-" ? c : "", ep: ep && ep !== "-" ? sqIdx(ep) : -1, hm: +hm || 0, fm: +fm || 1, kw: b.indexOf("K"), kb: b.indexOf("k"), keys: [] };
    st.keys = [key(st)]; return st;
  }
  function fen(st) {
    let s = ""; for (let r = 0; r < 8; r++) { let e = 0; for (let f = 0; f < 8; f++) { const p = st.b[r * 8 + f]; if (!p) e++; else { if (e) { s += e; e = 0; } s += p; } } if (e) s += e; if (r < 7) s += "/"; }
    return `${s} ${st.t} ${st.c || "-"} ${st.ep >= 0 ? sqName(st.ep) : "-"} ${st.hm} ${st.fm}`;
  }
  function attacked(b, sq, by) { // is square sq attacked by colour `by`?
    const r = sq >> 3, f = sq & 7, w = by === "w", pr = w ? r + 1 : r - 1, P = w ? "P" : "p";
    if (pr >= 0 && pr < 8) for (const df of [-1, 1]) { const ff = f + df; if (ff >= 0 && ff < 8 && b[pr * 8 + ff] === P) return true; }
    const N = w ? "N" : "n", K = w ? "K" : "k", B = w ? "B" : "b", R = w ? "R" : "r", Q = w ? "Q" : "q";
    for (const [dr, df] of KN) { const rr = r + dr, ff = f + df; if (rr >= 0 && rr < 8 && ff >= 0 && ff < 8 && b[rr * 8 + ff] === N) return true; }
    for (const [dr, df] of KG) { const rr = r + dr, ff = f + df; if (rr >= 0 && rr < 8 && ff >= 0 && ff < 8 && b[rr * 8 + ff] === K) return true; }
    for (const [dr, df] of BD) for (let rr = r + dr, ff = f + df; rr >= 0 && rr < 8 && ff >= 0 && ff < 8; rr += dr, ff += df) { const p = b[rr * 8 + ff]; if (p) { if (p === B || p === Q) return true; break; } }
    for (const [dr, df] of RD) for (let rr = r + dr, ff = f + df; rr >= 0 && rr < 8 && ff >= 0 && ff < 8; rr += dr, ff += df) { const p = b[rr * 8 + ff]; if (p) { if (p === R || p === Q) return true; break; } }
    return false;
  }
  const inCheck = st => attacked(st.b, st.t === "w" ? st.kw : st.kb, st.t === "w" ? "b" : "w");

  function gen(st) { // every move that follows the piece rules (may still leave the own king in check)
    const b = st.b, w = st.t === "w", opp = w ? "b" : "w", out = [];
    const add = (f, t, p, c, fl) => {
      if ((p === "P" && t < 8) || (p === "p" && t > 55)) for (const pr of "qrbn") out.push({ f, t, p, c, pr, fl: "" });
      else out.push({ f, t, p, c, pr: "", fl: fl || "" });
    };
    for (let i = 0; i < 64; i++) {
      const p = b[i]; if (!p || white(p) !== w) continue;
      const r = i >> 3, f = i & 7, u = p.toLowerCase();
      if (u === "p") {
        const dr = w ? -1 : 1, r1 = r + dr, t1 = r1 * 8 + f;
        if (!b[t1]) { add(i, t1, p, ""); if (r === (w ? 6 : 1) && !b[t1 + dr * 8]) add(i, t1 + dr * 8, p, "", "d"); }
        for (const df of [-1, 1]) {
          const ff = f + df; if (ff < 0 || ff > 7) continue; const to = r1 * 8 + ff, q = b[to];
          if (q && white(q) !== w) add(i, to, p, q); else if (to === st.ep) out.push({ f: i, t: to, p, c: w ? "p" : "P", pr: "", fl: "e" });
        }
      } else if (u === "n" || u === "k") {
        for (const [dr, df] of u === "n" ? KN : KG) { const rr = r + dr, ff = f + df; if (rr < 0 || rr > 7 || ff < 0 || ff > 7) continue; const to = rr * 8 + ff, q = b[to]; if (!q || white(q) !== w) add(i, to, p, q); }
      } else {
        for (const [dr, df] of u === "b" ? BD : u === "r" ? RD : BD.concat(RD))
          for (let rr = r + dr, ff = f + df; rr >= 0 && rr < 8 && ff >= 0 && ff < 8; rr += dr, ff += df) { const to = rr * 8 + ff, q = b[to]; if (!q) add(i, to, p, ""); else { if (white(q) !== w) add(i, to, p, q); break; } }
      }
    }
    const ks = w ? 60 : 4, rook = w ? "R" : "r", king = w ? "K" : "k";
    if (b[ks] === king && st.c && !attacked(b, ks, opp)) {
      if (st.c.includes(w ? "K" : "k") && b[ks + 3] === rook && !b[ks + 1] && !b[ks + 2] && !attacked(b, ks + 1, opp) && !attacked(b, ks + 2, opp)) out.push({ f: ks, t: ks + 2, p: king, c: "", pr: "", fl: "k" });
      if (st.c.includes(w ? "Q" : "q") && b[ks - 4] === rook && !b[ks - 1] && !b[ks - 2] && !b[ks - 3] && !attacked(b, ks - 1, opp) && !attacked(b, ks - 2, opp)) out.push({ f: ks, t: ks - 2, p: king, c: "", pr: "", fl: "q" });
    }
    return out;
  }
  function legal(st) {
    const w = st.t === "w", opp = w ? "b" : "w", b = st.b, out = [];
    for (const m of gen(st)) {
      const ks = m.p === "K" || m.p === "k" ? m.t : (w ? st.kw : st.kb), cf = b[m.f], ct = b[m.t]; let ep = -1, eq = "";
      b[m.t] = m.pr ? (w ? m.pr.toUpperCase() : m.pr) : m.p; b[m.f] = "";
      if (m.fl === "e") { ep = m.t + (w ? 8 : -8); eq = b[ep]; b[ep] = ""; }
      const ok = !attacked(b, ks, opp);
      b[m.f] = cf; b[m.t] = ct; if (ep >= 0) b[ep] = eq;
      if (ok) out.push(m);
    }
    return out;
  }
  function make(st, m, track) { // returns the new position (the old one is left alone)
    const w = st.t === "w", b = st.b.slice();
    b[m.t] = m.pr ? (w ? m.pr.toUpperCase() : m.pr) : m.p; b[m.f] = "";
    if (m.fl === "e") b[m.t + (w ? 8 : -8)] = "";
    if (m.fl === "k") { b[m.t - 1] = b[m.t + 1]; b[m.t + 1] = ""; }
    if (m.fl === "q") { b[m.t + 1] = b[m.t - 2]; b[m.t - 2] = ""; }
    let c = st.c;
    if (c) { if (m.p === "K") c = c.replace(/[KQ]/g, ""); else if (m.p === "k") c = c.replace(/[kq]/g, "");
      for (const sq of [m.f, m.t]) { if (sq === 63) c = c.replace("K", ""); else if (sq === 56) c = c.replace("Q", ""); else if (sq === 7) c = c.replace("k", ""); else if (sq === 0) c = c.replace("q", ""); } }
    const n = { b, t: w ? "b" : "w", c, ep: m.fl === "d" ? (m.f + m.t) >> 1 : -1, hm: m.p === "P" || m.p === "p" || m.c ? 0 : st.hm + 1, fm: st.fm + (w ? 0 : 1), kw: m.p === "K" ? m.t : st.kw, kb: m.p === "k" ? m.t : st.kb, keys: st.keys };
    if (track) n.keys = st.keys.concat(key(n));
    return n;
  }
  function insufficient(b) {
    const ps = []; for (let i = 0; i < 64; i++) { const p = b[i]; if (p && p !== "K" && p !== "k") ps.push([p.toLowerCase(), i]); }
    if (!ps.length) return true; if (ps.some(x => x[0] === "p" || x[0] === "r" || x[0] === "q")) return false;
    if (ps.length === 1) return true;
    return ps.every(x => x[0] === "b") && new Set(ps.map(x => ((x[1] >> 3) + (x[1] & 7)) & 1)).size === 1;
  }
  function canMate(b, color) { // could this side ever checkmate? (used when the other side runs out of time)
    let minors = 0; for (let i = 0; i < 64; i++) { const p = b[i]; if (!p || white(p) !== (color === "w")) continue; const u = p.toLowerCase(); if (u === "p" || u === "r" || u === "q") return true; if (u === "n" || u === "b") minors++; }
    return minors >= 2;
  }
  function status(st, ms) {
    ms = ms || legal(st);
    if (!ms.length) return inCheck(st) ? { over: true, res: st.t === "w" ? "0-1" : "1-0", why: "checkmate" } : { over: true, res: "1/2-1/2", why: "stalemate" };
    if (insufficient(st.b)) return { over: true, res: "1/2-1/2", why: "insufficient material" };
    if (st.hm >= 100) return { over: true, res: "1/2-1/2", why: "the 50-move rule" };
    const k = st.keys[st.keys.length - 1]; if (k && st.keys.filter(x => x === k).length >= 3) return { over: true, res: "1/2-1/2", why: "threefold repetition" };
    return { over: false };
  }
  function san(st, m, lm) { // standard notation like Nbd7+ or exd5 or O-O
    let s;
    if (m.fl === "k") s = "O-O"; else if (m.fl === "q") s = "O-O-O";
    else {
      const u = m.p.toLowerCase(), cap = m.c || m.fl === "e";
      if (u === "p") s = (cap ? FILES[m.f & 7] + "x" : "") + sqName(m.t) + (m.pr ? "=" + m.pr.toUpperCase() : "");
      else {
        let d = ""; const o = (lm || legal(st)).filter(x => x.t === m.t && x.p === m.p && x.f !== m.f);
        if (o.length) d = !o.some(x => (x.f & 7) === (m.f & 7)) ? FILES[m.f & 7] : !o.some(x => (x.f >> 3) === (m.f >> 3)) ? String(8 - (m.f >> 3)) : sqName(m.f);
        s = u.toUpperCase() + d + (cap ? "x" : "") + sqName(m.t);
      }
    }
    const n = make(st, m); return s + (inCheck(n) ? (legal(n).length ? "+" : "#") : "");
  }
  const find = (st, from, to, promo) => legal(st).find(m => m.f === from && m.t === to && (!m.pr || m.pr === (promo || "q")));
  const uci = m => sqName(m.f) + sqName(m.t) + m.pr;

  // ---- computer opponent + coach scoring ----
  const VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 }, MATE = 30000, TIMEOUT = {};
  let nodes = 0, deadline = 0;
  function evalSt(st) { // centipawns, from the point of view of the side to move
    let s = 0; const b = st.b;
    for (let i = 0; i < 64; i++) {
      const p = b[i]; if (!p) continue; const w = white(p), u = p.toLowerCase(), r = i >> 3, f = i & 7, adv = w ? 7 - r : r, cd = Math.max(Math.abs(f - 3.5), Math.abs(r - 3.5));
      let v = VAL[u];
      if (u === "p") v += adv * 6 + (f === 3 || f === 4 ? adv * 3 : 0) + (adv >= 5 ? 20 : 0);
      else if (u === "n" || u === "b") v += (3.5 - cd) * 8 - (adv === 0 ? 10 : 0);
      else if (u === "q") v += (3.5 - cd) * 2;
      else if (u === "r") v += adv === 6 ? 15 : 0;
      else v += adv === 0 ? 12 : -adv * 8;
      s += w ? v : -v;
    }
    return st.t === "w" ? s : -s;
  }
  const order = ms => ms.map(m => [m, (m.c ? 10 * VAL[m.c.toLowerCase()] - VAL[m.p.toLowerCase()] / 10 : 0) + (m.pr ? 900 : 0)]).sort((a, b) => b[1] - a[1]).map(x => x[0]);
  function qs(st, a, bt, qd) {
    if ((++nodes & 1023) === 0 && Date.now() > deadline) throw TIMEOUT;
    const sp = evalSt(st); if (qd <= 0 || sp >= bt) return sp; if (sp > a) a = sp;
    for (const m of order(legal(st).filter(m => m.c || m.pr))) { const s = -qs(make(st, m), -bt, -a, qd - 1); if (s >= bt) return s; if (s > a) a = s; }
    return a;
  }
  function neg(st, d, a, bt, ply) {
    if ((++nodes & 1023) === 0 && Date.now() > deadline) throw TIMEOUT;
    if (st.hm >= 100) return 0;
    const ms = legal(st); if (!ms.length) return inCheck(st) ? -MATE + ply : 0;
    if (d <= 0) return qs(st, a, bt, 4);
    for (const m of order(ms)) { const s = -neg(make(st, m), d - 1, -bt, -a, ply + 1); if (s >= bt) return s; if (s > a) a = s; }
    return a;
  }
  function analyse(st, depth, ms) { // scores EVERY legal move. Returns { list:[{m,s}] best first, depth }
    deadline = Date.now() + (ms || 700); nodes = 0; const root = legal(st); let done = null;
    for (let d = 1; d <= depth; d++) {
      try { const list = []; for (const m of order(root)) list.push({ m, s: -neg(make(st, m), d - 1, -MATE * 2, MATE * 2, 1) }); list.sort((x, y) => y.s - x.s); done = { list, depth: d }; }
      catch (e) { if (e !== TIMEOUT) throw e; break; }
    }
    return done || { list: root.map(m => ({ m, s: -evalSt(make(st, m)) })).sort((x, y) => y.s - x.s), depth: 0 };
  }
  const LEVELS = { 1: { depth: 1, ms: 400, pick: 160, blunder: .22 }, 2: { depth: 2, ms: 900, pick: 30, blunder: 0 }, 3: { depth: 3, ms: 1600, pick: 0, blunder: 0 } };
  function botMove(st, lv) { // 1 = Kitten, 2 = Cat, 3 = Tiger
    const L = LEVELS[lv] || LEVELS[2], list = analyse(st, L.depth, L.ms).list; if (!list.length) return null;
    if (L.blunder && Math.random() < L.blunder) return list[Math.floor(Math.random() * list.length)].m;
    const pool = list.filter(x => x.s >= list[0].s - L.pick); return pool[Math.floor(Math.random() * pool.length)].m;
  }
  const grade = loss => loss <= 25 ? "best" : loss <= 70 ? "good" : loss <= 160 ? "inaccuracy" : loss <= 350 ? "mistake" : "blunder"; // how much worse than the best move
  return { START, FILES, load, fen, legal, make, status, san, find, uci, sqName, sqIdx, inCheck, analyse, botMove, evalSt, canMate, white, grade, VAL, MATE };
});
