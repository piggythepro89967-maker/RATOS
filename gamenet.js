// Online matches for library games (Streamer Brawl). Plain module; server.js calls upgrade().
//   - the RatOS page signs in here with the RatOS account and passes messages between this server and the game window, so a game never sees the sign-in
//   - this server knows who has the game open, sets up matches, and hands each player's buttons to the other one. Nothing is saved
//   - players never learn anything about each other except the RatOS name and the fighter they picked
const crypto = require("crypto"), accounts = require("./accounts"), { Sock, hidden } = require("./chat");
const conns = new Set(), ASK = +process.env.GAMENET_ASK_MS || 30e3, BEAT = +process.env.GAMENET_BEAT_MS || 5e3; let ids = 0, askIds = 0;
const fail = m => Object.assign(new Error(m), { shown: true }), word = (v, d) => /^[a-z0-9]{1,16}$/.test(v) ? v : d, whole = (v, a, b, d) => Number.isInteger(v) && v >= a && v <= b ? v : d;
const rules = r => ({ stocks: whole(r && r.stocks, 1, 5, 3), time: whole(r && r.time, 0, 9, 4) }), find = id => [...conns].find(c => c.id === id && c.key), unseen = c => c.off || (hidden(c.key) && !c.looked);

// ---- who is here ----
const dirty = new Set(); let timer = null;
function changed(game) { dirty.add(game); if (timer) return; timer = setTimeout(() => { timer = null; for (const g of dirty) for (const c of conns) if (c.key && c.game === g) c.ws.json({ e: "list", list: list(c) }); dirty.clear(); }, 250); timer.unref(); }
function list(me) { const best = new Map(); for (const c of conns) if (c.key && c.game === me.game && c.key !== me.key && !unseen(c)) { const o = best.get(c.key); if (!o || c.room || !o.room && c.id > o.id) best.set(c.key, c); } return [...best.values()].slice(0, 200).map(c => ({ id: c.id, name: c.name, kind: c.kind, s: c.room ? "match" : c.busy ? "solo" : "free" })).sort((a, b) => a.name.localeCompare(b.name)); }

// ---- asking somebody, and matches ----
function drop(a, why) { // a challenge is over without a match
  if (!a || a.done) return; a.done = true; clearTimeout(a.t); a.from.ask = null; a.to.asks.delete(a.id); if (why !== "start") { a.from.ws.json({ e: "noask", why }); a.to.ws.json({ e: "askover", id: a.id }); }
}
const clear = (c, why) => { if (c.ask) drop(c.ask, why); for (const a of [...c.asks.values()]) drop(a, why); c.quick = false; };
function start(a, b, set) {
  for (const c of [a, b]) clear(c, "start"); for (const c of [a, b]) { c.asks.clear(); c.ask = null; } const r = { p: [a, b], set, again: new Set() }; a.room = b.room = r; begin(r); changed(a.game);
}
function begin(r) { r.again.clear(); const seed = crypto.randomInt(1, 1e9), lag = Math.round((r.p[0].ping + r.p[1].ping) / 2); r.p.forEach((c, i) => c.ws.json({ e: "go", side: i, seed, set: r.set, lag, p: r.p.map(x => ({ name: x.name, kind: x.kind })) })); }
function leave(c) { const r = c.room; if (!r) return; c.room = null; const o = r.p.find(x => x !== c); if (o && o.room === r) { o.room = null; o.ws.json({ e: "left", name: c.name }); } changed(c.game); }
const ops = {
  st(c, b) { c.kind = word(b.kind, c.kind); c.off = b.off === true; c.busy = b.busy === true; if (b.looking === true) c.looked = true; changed(c.game); },
  ask(c, b) {
    if (c.room) return; const now = Date.now(); c.lately = c.lately.filter(t => now - t < 60e3); if (c.lately.length >= 12) throw fail("That's a lot of challenges. Wait a minute."); c.lately.push(now); c.kind = word(b.kind, c.kind); if (c.ask) drop(c.ask, "stopped"); c.quick = false;
    const o = find(b.to); if (!o || o.game !== c.game || o.key === c.key) throw fail("They just left"); if (o.room) throw fail(o.name + " is in a match right now"); if (o.v !== c.v) throw fail("You and " + o.name + " have different versions of the game. Both of you, close it and open it again."); if (o.asks.size >= 5) throw fail(o.name + " has too many challenges right now");
    const a = c.ask = { id: ++askIds, from: c, to: o, set: rules(b.set), done: false }; a.t = setTimeout(() => drop(a, o.name + " didn't answer"), ASK); a.t.unref(); o.asks.set(a.id, a); o.ws.json({ e: "ask", id: a.id, name: c.name, kind: c.kind, set: a.set, ms: ASK }); c.ws.json({ e: "asked", name: o.name });
  },
  yes(c, b) { const a = c.asks.get(b.id); if (!a) throw fail("That challenge is over"); if (c.room || a.from.room) return drop(a, "stopped"); c.kind = word(b.kind, c.kind); start(a.from, c, a.set); },
  no(c, b) { const a = c.asks.get(b.id); if (a) drop(a, c.name + " said no"); },
  stop(c) { c.quick = false; if (c.ask) drop(c.ask, "stopped"); },
  quick(c, b) { if (c.room) return; c.kind = word(b.kind, c.kind); if (c.ask) drop(c.ask, "stopped"); const o = [...conns].find(x => x.quick && x !== c && x.key && x.key !== c.key && x.game === c.game && x.v === c.v && !x.room); if (o) return start(o, c, rules()); c.quick = true; c.ws.json({ e: "queue" }); },
  r(c, b) { const r = c.room, o = r && r.p.find(x => x !== c); if (!o || typeof b.d !== "string" || b.d.length > 6e4) return; if (o.ws.busy() > 1e6) return o.ws.gone(); o.ws.json({ e: "r", d: b.d }); },
  again(c) { const r = c.room; if (!r) throw fail("They already left"); r.again.add(c); if (r.again.size === 2) return begin(r); r.p.find(x => x !== c).ws.json({ e: "again" }); },
  leave(c) { leave(c); },
};
async function hello(c, b, cookie) {
  c.auth = { token: b.token, device: b.device, cookie }; const me = await accounts.chatUser(c.auth); if (!me) throw fail("Sign in to RatOS first"); if (!c.ws.open) return;
  if (!/^[a-z0-9-]{1,40}$/.test(b.game) || !word(b.v)) throw fail("bad hello"); if ([...conns].filter(x => x.key === me.key).length >= 4) throw fail("The game is already open in too many places");
  Object.assign(c, { key: me.key, name: me.name, game: b.game, v: b.v }); c.ws.json({ e: "hi", name: me.name }); beat(c); changed(c.game);
}
function beat(c) { c.sent = Date.now(); c.ws.raw(9, Buffer.alloc(0)); }
function upgrade(req, socket) {
  if (req.url !== "/gamenet/ws") return false;
  let from = ""; try { from = new URL(req.headers.origin).host; } catch (_) {}
  const key = req.headers["sec-websocket-key"]; if (!from || (from !== req.headers.host && from !== req.headers["x-forwarded-host"]) || !key || conns.size >= 500) { socket.destroy(); return true; }
  socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + crypto.createHash("sha1").update(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64") + "\r\n\r\n");
  const ws = new Sock(socket), c = { ws, id: ++ids, key: null, name: "", game: "", v: "", kind: "", ping: 80, off: false, busy: false, looked: false, room: null, ask: null, asks: new Map(), quick: false, lately: [], n: 0, at: 0, sent: 0 }; conns.add(c);
  const late = setTimeout(() => { if (!c.key) ws.gone(); }, 15e3); late.unref(); let k = 0;
  const pulse = setInterval(async () => { if (Date.now() - ws.seen > 45e3) return ws.gone(); if (!c.key) return; beat(c); if (++k % 6 === 0) try { if (!await accounts.chatUser(c.auth)) ws.gone(); } catch (_) {} }, BEAT); pulse.unref();
  ws.onpong = () => { if (c.sent) { c.ping = Math.round(c.ping * .5 + Math.min(600, Date.now() - c.sent) * .5); c.sent = 0; } };
  ws.onclose = () => { conns.delete(c); clearTimeout(late); clearInterval(pulse); if (!c.key) return; clear(c, c.name + " left"); leave(c); changed(c.game); };
  ws.onbin = () => ws.gone();
  ws.ontext = async t => {
    let b; try { b = JSON.parse(t); } catch (_) { return ws.gone(); } if (!b || typeof b !== "object") return ws.gone();
    if (Date.now() - c.at > 1e4) { c.at = Date.now(); c.n = 0; } if (++c.n > 1500) return ws.gone();
    try { if (c.key) { if (Object.hasOwn(ops, b.o)) ops[b.o](c, b); return; } if (c.wait) return; c.wait = true; await hello(c, b, req.headers.cookie); }
    catch (e) { if (!e.shown) console.error("gamenet:", e.message); ws.json({ e: "err", why: e.shown ? e.message : "That didn't work, try again" }); if (!c.key) setTimeout(() => ws.gone(), 300).unref(); }
  };
  return true;
}
module.exports = { upgrade, closeAll: () => { for (const c of [...conns]) c.ws.gone(); } };
