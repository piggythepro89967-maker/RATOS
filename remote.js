// Desktop view: the owner can see, and if allowed control, somebody's RatOS desktop. Plain module; server.js calls upgrade().
//   - nothing starts until that person clicks Allow on their own screen, and a bar with a Stop button stays there until it ends
//   - only the RatOS page is shown (see shell/remote.js for what is left out). It is passed on, never saved
//   - one viewer per person; every request goes into the audit log
const crypto = require("crypto"), accounts = require("./accounts"), { Sock } = require("./chat");
const live = new Map(); // session id -> { id, key, name, byKey, by, ctl, on, boss, user, t }
const ASK = +process.env.REMOTE_ASK_MS || 60e3, BEAT = +process.env.REMOTE_BEAT_MS || 20e3; let total = 0;
const fail = m => Object.assign(new Error(m), { shown: true }), other = (s, c) => c === s.boss ? s.user : s.boss;
function end(s, why) { if (!live.delete(s.id)) return; clearTimeout(s.t); for (const c of [s.boss, s.user]) if (c) { c.s = null; c.ws.json({ e: "end", why }); setTimeout(() => c.ws.gone(), 300).unref(); } }

async function hello(c, b, cookie) {
  c.auth = { token: b.token, device: b.device, cookie }; const me = await accounts.chatUser(c.auth); if (!me) throw fail("Sign in first"); if (!c.ws.open) return; c.key = me.key;
  if (b.o === "watch") {
    if (me.role !== "owner") throw fail("Only the owner can do that"); c.boss = true;
    const k = String(b.user || "").trim().toLowerCase(), all = await accounts.people(), u = Object.hasOwn(all, k) ? all[k] : null;
    if (!u) throw fail("There is no account with that name"); if (k === me.key) throw fail("That's your own desktop"); if (!accounts.online(k)) throw fail(u.name + " isn't on RatOS right now");
    if ([...live.values()].some(s => s.key === k)) throw fail("That desktop is already being viewed"); for (const s of [...live.values()]) if (s.byKey === me.key) end(s, "You opened another desktop");
    const s = c.s = { id: crypto.randomBytes(12).toString("hex"), key: k, name: u.name, byKey: me.key, by: me.name, ctl: b.ctl === true, on: false, boss: c, user: null }; live.set(s.id, s);
    s.t = setTimeout(() => end(s, s.name + " didn't answer"), ASK); c.ws.json({ e: "asked", name: s.name });
    accounts.note(me.key, s.ctl ? "asked to control the desktop of" : "asked to view the desktop of", s.name); return;
  }
  const s = live.get(String(b.id)); if (b.o !== "share" || !s || s.key !== me.key || s.on) throw fail("That request is over");
  if (b.ok !== true) return end(s, s.name + " said no");
  clearTimeout(s.t); s.on = true; s.user = c; c.s = s; s.ctl = s.ctl && b.ctl === true; for (const x of [s.boss, c]) x.ws.json({ e: "on", ctl: s.ctl, name: s.name, by: s.by });
}
const num = v => Number.isFinite(v) ? Math.max(-1e5, Math.min(1e5, v)) : 0;
function text(c, b) {
  const s = c.s; if (!s) return; if (b.o === "stop") return end(s, c.boss ? "The owner stopped" : s.name + " stopped sharing"); if (!s.on) return;
  if (!c.boss) { if (b.o === "m") s.boss.ws.json({ e: "m", x: num(b.x), y: num(b.y) }); else if (b.o === "no") s.boss.ws.json({ e: "no" }); return; }
  if (b.o === "again") return s.user.ws.json({ e: "again" });
  if (!s.ctl) return; // the server checks this too, not only the page
  if (["move", "down", "up", "wheel"].includes(b.o)) s.user.ws.json({ e: b.o, x: num(b.x), y: num(b.y), b: b.b === 2 ? 2 : 0, n: num(b.n), dx: num(b.dx), dy: num(b.dy) });
  else if (b.o === "key" && typeof b.k === "string" && b.k.length <= 20) s.user.ws.json({ e: "key", k: b.k, c: b.c === true, h: b.h === true, a: b.a === true });
}
function upgrade(req, socket) {
  if (req.url !== "/remote/ws") return false;
  let from = ""; try { from = new URL(req.headers.origin).host; } catch (_) {}
  const key = req.headers["sec-websocket-key"]; if (!from || (from !== req.headers.host && from !== req.headers["x-forwarded-host"]) || !key || total >= 200) { socket.destroy(); return true; }
  socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + crypto.createHash("sha1").update(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64") + "\r\n\r\n");
  const ws = new Sock(socket), c = { ws, key: null, boss: false, s: null, n: 0, at: 0 }; total++;
  const late = setTimeout(() => { if (!c.key) ws.gone(); }, 15e3); late.unref();
  const beat = setInterval(async () => { if (Date.now() - ws.seen > 60e3) return ws.gone(); ws.raw(9, Buffer.alloc(0)); if (c.key) try { const u = await accounts.chatUser(c.auth); if (!u || (c.boss && u.role !== "owner")) ws.gone(); } catch (_) {} }, BEAT); beat.unref();
  ws.onclose = () => { total--; clearTimeout(late); clearInterval(beat); const s = c.s; if (s) { c.s = null; if (s.boss === c) s.boss = null; else s.user = null; end(s, c.boss ? "The owner left" : s.name + " left"); } };
  ws.onbin = d => { const s = c.s; if (!s || !s.on || c.boss) return; if (s.boss.ws.busy() > 1e6) { s.user.ws.json({ e: "slow" }); return; } s.boss.ws.raw(2, d); };
  ws.ontext = async t => {
    let b; try { b = JSON.parse(t); } catch (_) { return ws.gone(); } if (!b || typeof b !== "object") return ws.gone();
    if (Date.now() - c.at > 1e4) { c.at = Date.now(); c.n = 0; } if (++c.n > 600) return ws.gone();
    if (c.key || c.busy) { if (c.key) text(c, b); return; } c.busy = true;
    try { await hello(c, b, req.headers.cookie); } catch (e) { if (!e.shown) console.error("remote:", e.message); ws.json({ e: "end", why: e.shown ? e.message : "That didn't work, try again" }); setTimeout(() => ws.gone(), 300).unref(); }
  };
  return true;
}
accounts.onAsk(k => { for (const s of live.values()) if (s.key === k && !s.on) return { id: s.id, by: s.by, ctl: s.ctl }; return undefined; });
module.exports = { upgrade, closeAll: () => { for (const s of [...live.values()]) end(s, "RatOS is restarting"); } };
