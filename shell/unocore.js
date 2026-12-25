// The rules of UNO, used by the browser (games against bots) and by the server (online tables). No drawing and no network in here.
//   A card is two letters: colour (r y g b, or w for wild) and value (0-9, S skip, R reverse, + draw two, W wild, 4 wild draw four).
(function (root, make) { if (typeof module === "object" && module.exports) module.exports = make(); else root.UNO = make(); })(typeof self === "undefined" ? this : self, function () {
  const COLS = "rygb", bad = m => Object.assign(new Error(m), { rule: true });
  function deck() { const d = []; for (const c of COLS) { d.push(c + "0"); for (const v of "123456789SR+") d.push(c + v, c + v); } for (let i = 0; i < 4; i++) d.push("wW", "w4"); return d; }
  function mix(a, rnd) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  const points = h => h.reduce((s, c) => s + (c[0] === "w" ? 50 : /\d/.test(c[1]) ? +c[1] : 20), 0);
  const ev = (g, k, i, o) => { g.evs.push({ n: ++g.n, k, i, ...o }); if (g.evs.length > 14) g.evs.shift(); };
  function start(n, opt) {
    const rnd = opt.rnd || Math.random, g = { rnd, stack: !!opt.stack, deck: mix(deck(), rnd), pile: [], hands: [], col: "", dir: 1, t: 0, pend: 0, drew: null, said: Array(n).fill(false), risk: null, win: null, evs: [], n: 0 };
    for (let i = 0; i < n; i++) g.hands.push(g.deck.splice(-7)); let k = g.deck.length - 1; while (!/\d/.test(g.deck[k][1]) || g.deck[k][0] === "w") k--; g.pile.push(...g.deck.splice(k, 1)); g.col = g.pile[0][0]; g.t = opt.first === undefined ? Math.floor(rnd() * n) : opt.first; ev(g, "deal", g.t, { c: g.pile[0] }); return g;
  }
  const top = g => g.pile[g.pile.length - 1], step = (g, i, k = 1) => ((i + g.dir * k) % g.hands.length + g.hands.length) % g.hands.length;
  function fits(g, i, c) { // may this card go on the pile right now?
    const t = top(g); if (g.pend) return c[1] === t[1] && (c[1] === "+" || c[1] === "4"); // only while stacking: answer a draw card with the same one
    if (g.drew !== null && g.t === i && c !== g.drew) return false; if (c === "w4") return !g.hands[i].some(x => x[0] === g.col); return c[0] === "w" || c[0] === g.col || t[0] !== "w" && c[1] === t[1];
  }
  const legal = (g, i) => g.win !== null || g.t !== i ? [] : g.hands[i].flatMap((c, k) => fits(g, i, c) && (g.drew === null || k === g.hands[i].length - 1) ? [k] : []);
  function take(g, i, n) { let got = 0; while (got < n) { if (!g.deck.length) { if (g.pile.length < 2) break; const t = g.pile.pop(); g.deck = mix(g.pile, g.rnd); g.pile = [t]; ev(g, "mix", i); } g.hands[i].push(g.deck.pop()); got++; } if (got) g.said[i] = false; return got; }
  function next(g, k = 1) { g.drew = null; g.t = step(g, g.t, k); }
  function act(g, i, a, o = {}) {
    if (g.win !== null) throw bad("This round is over"); if (!(i >= 0 && i < g.hands.length)) throw bad("You're not at this table"); const h = g.hands[i];
    if (a === "uno") { if (g.risk === i) g.risk = null; else if (!(h.length === 2 && g.t === i && legal(g, i).length) && h.length !== 1) throw bad("Call it when you're about to have one card"); if (!g.said[i]) { g.said[i] = true; ev(g, "uno", i); } return; }
    if (a === "catch") { const v = g.risk; if (v === null || v === i) throw bad("Nobody forgot to say UNO"); g.risk = null; take(g, v, 2); ev(g, "catch", i, { x: v }); return; }
    if (g.t !== i) throw bad("It's not your turn");
    if (a === "draw") {
      if (g.drew !== null) throw bad("You already drew a card"); g.risk = null;
      if (g.pend) { const n = take(g, i, g.pend); g.pend = 0; ev(g, "take", i, { x: n }); return next(g); }
      if (!take(g, i, 1)) { ev(g, "pass", i); return next(g); } ev(g, "draw", i, { x: 1 }); g.drew = h[h.length - 1]; if (!legal(g, i).length) next(g); return;
    }
    if (a === "pass") { if (g.drew === null) throw bad("Draw a card first"); ev(g, "pass", i); return next(g); }
    if (a !== "play") throw bad("Unknown move"); const k = +o.c, c = h[k]; if (!c || !legal(g, i).includes(k)) throw bad(c === "w4" && !g.pend && g.drew === null ? "You can only play this without a card in the current color" : "That card doesn't fit"); const wild = c[0] === "w"; if (wild && !(typeof o.col === "string" && o.col.length === 1 && COLS.includes(o.col))) throw bad("Pick a color");
    g.risk = null; h.splice(k, 1); g.pile.push(c); g.col = wild ? o.col : c[0]; ev(g, "play", i, { c, col: g.col }); if (h.length === 1 && !g.said[i]) g.risk = i; if (h.length !== 1) g.said[i] = false;
    if (!h.length) { if (c[1] === "+" || c[1] === "4") take(g, step(g, i), c[1] === "+" ? 2 : 4); g.win = i; g.pts = g.hands.reduce((s, x) => s + points(x), 0); ev(g, "win", i, { x: g.pts }); return; }
    const v = c[1], two = g.hands.length === 2;
    if (v === "R") { g.dir *= -1; return next(g, two ? 2 : 1); } if (v === "S") { ev(g, "skip", step(g, i)); return next(g, 2); }
    if (v === "+" || v === "4" && wild) { const n = v === "+" ? 2 : 4; if (g.stack) { g.pend += n; return next(g); } const w = step(g, i); take(g, w, n); ev(g, "take", w, { x: n }); return next(g, 2); } next(g);
  }
  function bot(g, i, clever = 1) { // what a computer player does; it only looks at its own cards and how many the others hold
    const l = legal(g, i), h = g.hands[i]; if (!l.length) return g.drew !== null ? ["pass"] : ["draw"]; const n = {}; for (const c of COLS) n[c] = h.filter(x => x[0] === c).length; const low = g.hands[step(g, i)].length < 3;
    const col = [...COLS].sort((a, b) => n[b] - n[a])[0], score = c => (c[0] === "w" ? (low ? 30 : -20) + (c[1] === "4" ? 5 : 0) : n[c[0]] * 3) + (/[SR+]/.test(c[1]) ? low ? 40 : 4 : +c[1] / 3 || 0) + (1 - clever) * g.rnd() * 60;
    const k = l.sort((a, b) => score(h[b]) - score(h[a]))[0]; return ["play", { c: k, col }];
  }
  // what one person may see: their own cards, and only the number of everybody else's
  const view = (g, i) => ({ you: i, hand: i >= 0 ? [...g.hands[i]] : [], legal: i >= 0 ? legal(g, i) : [], n: g.hands.map(h => h.length), top: top(g), under: g.pile.slice(-4, -1), col: g.col, dir: g.dir, t: g.t, pend: g.pend, drew: g.drew !== null && g.t === i, risk: g.risk, said: [...g.said], win: g.win, pts: g.pts, left: g.deck.length, evs: [...g.evs], ends: g.win !== null ? g.hands.map(h => [...h]) : undefined });
  return { COLS, deck, start, act, bot, legal, view, points, top };
});
