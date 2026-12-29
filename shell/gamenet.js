// The link between a library game (it runs in a sandbox with no access to RatOS) and gamenet.js on the server.
// The game only ever gets names, fighters and the other player's buttons. The sign-in stays on this side.
const gameNet = (() => {
  const open = new Map(); // game frame -> its connection
  const tell = (fr, o) => { try { fr.contentWindow.postMessage({ ratos: "net", ...o }, "*"); } catch (_) {} };
  setInterval(() => { for (const [fr, ws] of open) if (!fr.isConnected) { open.delete(fr); ws.close(); } }, 1500);
  function link(fr, id, v) {
    const old = open.get(fr); if (old) { open.delete(fr); old.close(); } if (!ME) return tell(fr, { e: "down", why: "Sign in to RatOS to play online." });
    const ws = new WebSocket(location.origin.replace(/^http/, "ws") + "/gamenet/ws"); open.set(fr, ws); let why = "", hi = false;
    ws.onopen = () => ws.send(JSON.stringify({ token: AUTH.tok, device: DEV, game: id, v }));
    ws.onmessage = m => { if (open.get(fr) !== ws) return; let o; try { o = JSON.parse(m.data); } catch (_) { return; } if (o.e === "hi") hi = true; if (o.e === "err" && !hi) { why = o.why; return; } tell(fr, o); };
    ws.onclose = () => { if (open.get(fr) !== ws) return; open.delete(fr); tell(fr, { e: "down", why: why || "Lost the connection to RatOS." }); };
  }
  return async (x, d) => {
    const g = GAMELIST.find(g => g.id === x.id), fr = x.fr; if (!g || !fr.isConnected) return;
    if (d.o === "open") return link(fr, g.id, String(d.v));
    if (d.o === "send") { const ws = open.get(fr); if (ws && ws.readyState === 1 && typeof d.d === "string" && d.d.length < 7e4) ws.send(d.d); return; }
    if (d.o === "voice") { let voice = null; if (g.voice) try { const r = await fetch(`/games/${g.id}.voice.json?v=${g.voice}`); if (r.ok) voice = await r.json(); } catch (_) {} return tell(fr, { e: "voice", voice, owner: !!ME && ME.role === "owner" }); }
    if (d.o === "share") { let e = { ok: true }; try { const r = await gapi("voice", { id: g.id, voice: d.voice }); g.voice = r.at; e = { ok: true, note: r.persisted ? "" : r.note }; } catch (y) { e = { ok: false, note: y.message }; } return tell(fr, { e: "shared", ...e }); }
  };
})();
