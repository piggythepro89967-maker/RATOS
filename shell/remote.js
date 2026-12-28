// Desktop view, both sides. The server part is remote.js.
//   remoteAsk(req)        on the person's screen: asks them, then shares this page until they press Stop
//   remoteView(name, ctl) on the owner's screen: a window that shows, and if allowed controls, that desktop
// Never sent: typed text, passwords, RatChat, the Assistant, the Account window, notifications, and whatever is inside embedded pages.
(() => {
  const st = document.createElement("style"); st.textContent = `
  .rcbar{position:fixed;left:50%;top:6px;transform:translateX(-50%);z-index:99999;display:flex;align-items:center;gap:12px;padding:7px 8px 7px 16px;border-radius:99px;background:#a01c26;color:#fff;font:600 13.500px var(--font);box-shadow:0 6px 24px #0008;max-width:calc(100vw - 20px)}.rcbar button{background:#fff;color:#7a0f18;border-radius:99px;padding:6px 14px;font-weight:700;flex:none}.rcbar button:hover{background:#ffe3e5}
  .rcask{position:fixed;inset:0;z-index:99998;background:#000a;display:grid;place-items:center;padding:16px}.rcask>div{width:min(440px,100%);background:var(--win);color:var(--txt);border:1px solid var(--edge);border-radius:var(--r);box-shadow:var(--sh);padding:22px;font:14.500px/1.5 var(--font)}.rcask h2{margin:0 0 8px;font-size:19px}.rcask p{margin:0 0 10px;color:var(--mute)}.rcask .bar{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;margin-top:16px}.rcask button{padding:9px 16px}.rcask .go{background:var(--acc);color:var(--acct);font-weight:600}
  .rcgh{position:fixed;left:0;top:0;z-index:99997;pointer-events:none;color:#fff;font:600 12px var(--font);filter:drop-shadow(0 1px 3px #000a)}.rcgh span{background:#a01c26;border-radius:6px;padding:2px 7px;position:absolute;left:14px;top:16px;white-space:nowrap}
  .rv{display:flex;flex-direction:column;flex:1;min-height:0;background:#0a0d10}.rvb{display:flex;align-items:center;gap:10px;padding:8px 12px;background:var(--win2);border-bottom:1px solid var(--edge);flex:none}.rvb span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.rvb button{padding:6px 14px}
  .rvs{flex:1;min-height:0;position:relative;overflow:hidden;outline:0}.rvs iframe{position:absolute;left:0;top:0;transform-origin:0 0;border:0;background:#101418;flex:none}.rvo{position:absolute;inset:0;touch-action:none}.rvs.ctl .rvo{cursor:crosshair}.rvs.ctl:focus-within{box-shadow:inset 0 0 0 2px var(--acc)}.rvc{position:absolute;left:0;top:0;pointer-events:none;color:#fff;font:600 12px var(--font);filter:drop-shadow(0 1px 3px #000)}.rvc span{position:absolute;left:14px;top:16px;background:#1b5fd1;border-radius:6px;padding:2px 7px;white-space:nowrap}.rvm{position:absolute;inset:0;display:grid;place-items:center;text-align:center;color:#d7e0e6;padding:24px;pointer-events:none}`; document.head.append(st);
  const ARROW = '<svg width="20" height="22" viewBox="0 0 20 22" aria-hidden="true"><path d="M2 1.500l14.500 11.500-6.700.8-3.600 6z" fill="#fff" stroke="#111" stroke-width="1.500" stroke-linejoin="round"/></svg>';
  const link = first => { const ws = new WebSocket(location.origin.replace(/^http/, "ws") + "/remote/ws"); ws.binaryType = "arraybuffer"; ws.onopen = () => ws.send(JSON.stringify({ token: AUTH.tok, device: DEV, ...first })); ws.tell = o => { if (ws.readyState === 1) ws.send(JSON.stringify(o)); }; return ws; };
  const zip = async t => new Uint8Array(await new Response(new Blob([t]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer()), unzip = b => new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();

  /* ---- the person's side ---- */
  const HIDDEN = '.win[data-id="acct"] .body,.win[data-id="ai"] .body,.win[data-id="chat"] .body,.win[data-id="oterm"] .body,.win[data-id="rview"] .body,.win[data-id="cam"] .body,.win[data-id="rec"] .body,.win[data-id="cal"] .body,#snip,.icall,#toasts,#flyn,#qb,#shp,.ait'; // replaced by "Private"
  const NOTOUCH = HIDDEN + ",.rcbar,.rcask,#banscr,#lock,#setup,#launch,#capbar,.dlg,iframe,input[type=password]"; // the owner can't click or type here
  const TYPED = "input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=range]):not([type=color])";
  function copy() {
    const skip = "script,style,link,template,#boot,#launch,.rcbar,.rcask,.rcgh,.closing,noscript", box = document.createElement("div"), pos = [];
    for (const n of document.body.children) {
      if (n.matches(skip) || (n.id === "bg")) continue; const c = n.cloneNode(true), A = [n, ...n.querySelectorAll("*")], B = [c, ...c.querySelectorAll("*")];
      A.forEach((a, i) => { if (a.scrollTop || a.scrollLeft) { B[i].dataset.rs = pos.length; pos.push([Math.round(a.scrollTop), Math.round(a.scrollLeft)]); } if (a.tagName === "INPUT" && (a.type === "checkbox" || a.type === "radio")) B[i].toggleAttribute("checked", a.checked); });
      B.forEach(e => { const t = e.tagName; if (e !== c && !c.contains(e)) return;
        if (e.matches(HIDDEN)) { e.innerHTML = e.matches(".body") ? '<div style="flex:1;display:grid;place-items:center;opacity:.7">Private</div>' : ""; return; }
        if (e.matches(skip)) return e.remove(); if (e.matches(TYPED)) e.removeAttribute("value"); if (t === "TEXTAREA" || e.isContentEditable) e.textContent = "";
        if (/^(IFRAME|CANVAS|VIDEO|AUDIO|OBJECT|EMBED)$/.test(t)) { const d = document.createElement("div"); d.className = e.className; d.style.cssText = e.getAttribute("style") || ""; if (t === "IFRAME") { d.style.cssText += ";flex:1;display:grid;place-items:center;background:#20262c;color:#9fb0bc"; d.textContent = "Not shown: the page inside this app"; } else if (t !== "AUDIO") d.style.background = "#000"; e.replaceWith(d); return; }
        const s = e.getAttribute("src"); if (s && (s.startsWith("blob:") || s.length > 60000)) e.removeAttribute("src"); e.classList.remove("opening"); });
      box.append(c);
    }
    const at = e => Object.fromEntries([...e.attributes].filter(a => /^(class|style|data-[\w-]+)$/.test(a.name)).map(a => [a.name, a.value]));
    return { w: innerWidth, h: innerHeight, html: box.innerHTML, ha: at(document.documentElement), ba: at(document.body), pos };
  }
  function wall() { try { const b = $("#bg"), c = document.createElement("canvas"), k = 640 / Math.max(1, b.width); c.width = 640; c.height = Math.max(1, Math.round(b.height * k)); c.getContext("2d").drawImage(b, 0, 0, c.width, c.height); return c.toDataURL("image/jpeg", .6); } catch (_) { return ""; } }
  let share = null, asked = "";
  window.remoteAsk = req => {
    if (share || asked === req.id) return; asked = req.id; document.querySelector(".rcask")?.remove();
    const d = osEl(`<div class="rcask" role="dialog" aria-modal="true" aria-labelledby="rcat"><div><h2 id="rcat">${esc(req.by)} wants to ${req.ctl ? "see and control" : "see"} your RatOS desktop</h2><p>They would see your open windows and your mouse${req.ctl ? ", and could click and type for you" : ""}. You can stop it at any time.</p><p>They won't see your passwords, what you type, RatChat, the Assistant, or anything outside RatOS.</p><div class="bar"><button data-r="no">No</button>${req.ctl ? '<button data-r="see">Only let them look</button>' : ""}<button class="go" data-r="yes">Allow</button></div></div></div>`);
    document.body.append(d); d.querySelector('[data-r="no"]').focus(); const t = setTimeout(() => d.remove(), 58e3);
    d.onkeydown = e => { e.stopPropagation(); if (e.key === "Escape") d.querySelector('[data-r="no"]').click(); };
    d.onclick = e => { const r = e.target.dataset.r; if (!r || !e.isTrusted) return; clearTimeout(t); d.remove(); r === "no" ? answerNo(req) : start(req, r === "yes" && req.ctl); };
  };
  const answerNo = q => { const ws = link({ o: "share", id: q.id, ok: false }); setTimeout(() => ws.close(), 4000); };
  function start(req, ctl) {
    const ws = link({ o: "share", id: req.id, ok: true, ctl }), S = share = { ws, last: "", wall: "", t: 0 };
    const bar = osEl(`<div class="rcbar" role="status"><span>${esc(req.by)} can ${ctl ? "see and control" : "see"} your RatOS desktop</span><button>Stop</button></div>`), gh = osEl(`<div class="rcgh" hidden>${ARROW}<span>${esc(req.by)}</span></div>`); document.body.append(bar, gh);
    let busy = false, dirty = true, wallAt = 0, mt = 0, over = false;
    const push = async force => { if (over || busy || ws.readyState !== 1 || !S.on) return; busy = true; dirty = false; try { const c = copy(); if (force || performance.now() - wallAt > 15e3) { wallAt = performance.now(); S.wall = wall(); } const s = JSON.stringify({ ...c, wall: S.wall }); if (force || s !== S.last) { S.last = s; const b = await zip(s); if (b.length < 390e3 && ws.readyState === 1) ws.send(b); } } catch (e) { console.warn("remote:", e); } busy = false; };
    const mo = new MutationObserver(l => { if (l.some(m => !(m.target.closest ? m.target.closest(".rcbar,.rcgh") : 0))) dirty = true; }); mo.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
    const tick = setInterval(() => { if (!bar.isConnected) document.body.append(bar); if (dirty || performance.now() - wallAt > 15e3) push(); }, 350), mark = () => { dirty = true; }; addEventListener("scroll", mark, true); addEventListener("resize", mark);
    const mv = e => { if (!e.isTrusted) return; const n = performance.now(); if (n - mt > 45) { mt = n; ws.tell({ o: "m", x: e.clientX, y: e.clientY }); } }; addEventListener("pointermove", mv, true); addEventListener("pointerdown", mv, true);
    const stop = why => { if (over) return; over = true; clearInterval(tick); mo.disconnect(); removeEventListener("scroll", mark, true); removeEventListener("resize", mark); removeEventListener("pointermove", mv, true); removeEventListener("pointerdown", mv, true); bar.remove(); gh.remove(); if (share === S) share = null; ws.tell({ o: "stop" }); setTimeout(() => ws.close(), 200); notify("Desktop view ended", why || "Nobody can see your desktop now.", { ico: "s-info", id: "rc" }); };
    S.stop = stop; bar.querySelector("button").onclick = e => { if (e.isTrusted) stop(); }; const act = hands(ws, gh);
    ws.onmessage = e => { const m = JSON.parse(e.data); if (m.e === "on") { S.on = true; S.ctl = m.ctl; push(true); } else if (m.e === "end") stop(/said no|is over/.test(m.why) ? m.why : ""); else if (m.e === "again") push(true); else if (m.e === "slow") { S.last = ""; dirty = true; } else if (S.ctl && ctl) act(m); }; ws.onclose = () => stop();
  }
  window.remoteStop = () => share && share.stop();
  // the owner's clicks and keys, replayed on this page
  function hands(ws, gh) {
    let held = null, press = null, lastNo = 0; const opt = (m, x = {}) => ({ bubbles: true, cancelable: true, composed: true, view: window, clientX: m.x, clientY: m.y, button: m.b, buttons: held ? 1 : 0, pointerId: 77, pointerType: "mouse", isPrimary: true, ...x });
    const no = () => { if (Date.now() - lastNo > 2500) { lastNo = Date.now(); ws.tell({ o: "no" }); } }, off = e => !e || !!e.closest(NOTOUCH);
    const fire = (e, k, m, x) => e.dispatchEvent(new (k.startsWith("pointer") ? PointerEvent : MouseEvent)(k, opt(m, x)));
    return m => {
      if (m.e === "key") return key(m); gh.hidden = false; gh.style.transform = `translate(${m.x}px,${m.y}px)`; const e = document.elementFromPoint(m.x, m.y);
      if (m.e === "move") { const t = held || e; if (held || !off(e)) { fire(t, "pointermove", m); fire(t, "mousemove", m); } return; }
      if (m.e === "up" && held) { const h = held; held = null; fire(h, "pointerup", m); fire(h, "mouseup", m); const t = e && (h.contains(e) ? h : e.contains(h) ? e : null); if (t && !off(e) && press && Math.hypot(m.x - press.x, m.y - press.y) < 6) { fire(t, "click", m, { detail: m.n || 1 }); if (m.n === 2) fire(t, "dblclick", m, { detail: 2 }); } return; }
      if (off(e)) { if (m.e === "down") no(); return; }
      if (m.e === "down") { if (m.b === 2) { fire(e, "pointerdown", m); fire(e, "mousedown", m); fire(e, "contextmenu", m); fire(e, "pointerup", m); return; } held = e; press = m; const go = fire(e, "pointerdown", m), ok = fire(e, "mousedown", m, { detail: m.n || 1 }); if (go && ok) { const f = e.closest("input,textarea,select,button,a[href],[tabindex],[contenteditable]"); f ? f.focus({ preventScroll: true }) : document.activeElement && document.activeElement !== document.body && document.activeElement.blur(); } }
      if (m.e === "wheel") { let s = e; while (s && s !== document.body && !(s.scrollHeight > s.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(s).overflowY))) s = s.parentElement; if (s) s.scrollBy(m.dx, m.dy); fire(e, "wheel", m); }
    };
    function key(m) {
      const a = document.activeElement || document.body; if (a !== document.body && off(a)) return no();
      const o = { key: m.k, ctrlKey: m.c, shiftKey: m.h, altKey: m.a, bubbles: true, cancelable: true, composed: true }, ok = a.dispatchEvent(new KeyboardEvent("keydown", o)); a.dispatchEvent(new KeyboardEvent("keyup", o)); if (!ok || m.c || m.a) return;
      const box = a.matches("textarea," + TYPED) && !a.readOnly && !a.disabled; if (m.k === "Enter" && a.tagName !== "TEXTAREA") { if (box) { a.form && a.form.requestSubmit(); a.dispatchEvent(new Event("change", { bubbles: true })); } else if (a.matches("button,a")) a.click(); return; } if (m.k === " " && a.matches("button")) return a.click();
      if (!box) return; try { let s = a.selectionStart, e = a.selectionEnd; if (s === null) { if (m.k === "Backspace") a.value = a.value.slice(0, -1); else if (m.k.length === 1) a.value += m.k; else return; }
        else if (m.k === "ArrowLeft" || m.k === "ArrowRight") return a.setSelectionRange(...[0, 0].fill(Math.max(0, m.k === "ArrowLeft" ? s - 1 : e + 1))); else if (m.k === "Backspace") a.setRangeText("", s === e ? Math.max(0, s - 1) : s, e, "end"); else if (m.k === "Delete") a.setRangeText("", s, s === e ? e + 1 : e, "end"); else if (m.k === "Enter" || m.k.length === 1) a.setRangeText(m.k === "Enter" ? "\n" : m.k, s, e, "end"); else return;
        a.dispatchEvent(new Event("input", { bubbles: true })); } catch (_) {}
    }
  }

  /* ---- the owner's side ---- */
  window.remoteView = async (name, ctl) => {
    if (!ME || ME.role !== "owner") return; for (const s of [...APPJS, "/shell/browser-themes.js"]) await need(s).catch(() => {}); if (wins.rview) closeW("rview");
    openWin("rview", "Desktop of " + esc(name), 1080, 700, b => {
      b.innerHTML = `<div class="rv"><div class="rvb"><span role="status">Asking ${esc(name)}</span><button data-x>End</button></div><div class="rvs" tabindex="-1"><iframe title="Desktop of ${esc(name)}" sandbox="allow-same-origin" tabindex="-1"></iframe><div class="rvc" hidden>${ARROW}<span>${esc(name)}</span></div><div class="rvo" tabindex="0" aria-label="Desktop of ${esc(name)}"></div><div class="rvm">Waiting for ${esc(name)} to allow it.<br>They have one minute.</div></div></div>`;
      const q = s => b.querySelector(s), f = q("iframe"), box = q(".rvs"), o = q(".rvo"), cur = q(".rvc"), msg = q(".rvm"), say = t => q(".rvb span").textContent = t, ws = link({ o: "watch", user: name, ctl: !!ctl }); let W = 1280, H = 800, k = 1, ox = 0, oy = 0, on = false, can = false, last = null, over = false, cx = 0, cy = 0;
      /* scripts can't run in this frame and it may load pictures only from RatOS, whatever the other side sends */
      f.srcdoc = `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline' ${location.origin};img-src ${location.origin} data:;font-src ${location.origin} data:">${[...document.querySelectorAll("style")].map(s => "<style>" + s.textContent.replace(/<\//g, "<\\/") + "</style>").join("")}${[...document.querySelectorAll('link[rel="stylesheet"]')].map(l => `<link rel="stylesheet" href="${esc(l.href)}">`).join("")}<style>*{animation:none!important;transition:none!important}</style></head><body></body></html>`;
      const fit = () => { k = Math.min(box.clientWidth / W, box.clientHeight / H) || 1; ox = (box.clientWidth - W * k) / 2; oy = (box.clientHeight - H * k) / 2; f.style.width = W + "px"; f.style.height = H + "px"; f.style.transform = `translate(${ox}px,${oy}px) scale(${k})`; cur.style.transform = `translate(${ox + cx * k}px,${oy + cy * k}px)`; }; new ResizeObserver(fit).observe(box);
      const loaded = new Promise(r => f.addEventListener("load", r, { once: true })); let seq = 0;
      const show = async buf => { const n = ++seq, t = await unzip(buf); await loaded; if (n !== seq || over) return; let s; try { s = JSON.parse(t); } catch (_) { return; } const d = f.contentDocument; if (!d) return; W = Math.min(8000, Math.max(200, +s.w || 1280)); H = Math.min(8000, Math.max(200, +s.h || 800)); fit();
        for (const [e, a] of [[d.documentElement, s.ha], [d.body, s.ba]]) { for (const x of [...e.attributes]) e.removeAttribute(x.name); for (const x in a) if (/^(class|style|data-[\w-]+)$/.test(x)) e.setAttribute(x, a[x]); }
        d.body.innerHTML = String(s.html); if (/^data:image\/jpeg;base64,[\w+/=]+$/.test(s.wall)) d.body.style.background = `#101418 url(${s.wall}) center/100% 100% no-repeat`; d.querySelectorAll("[data-rs]").forEach(e => { const p = (s.pos || [])[+e.dataset.rs]; if (p) { e.scrollTop = p[0]; e.scrollLeft = p[1]; } }); b._shown = (b._shown || 0) + 1; msg.hidden = true; };
      const finish = why => { if (over) return; over = true; on = can = false; say(why || "Ended"); msg.hidden = false; msg.textContent = why || "Ended"; f.style.visibility = "hidden"; cur.hidden = true; box.classList.remove("ctl"); q("[data-x]").textContent = "Close"; };
      ws.onmessage = e => { if (typeof e.data !== "string") return void show(e.data); const m = JSON.parse(e.data); if (m.e === "on") { on = true; can = m.ctl; box.classList.toggle("ctl", can); say(can ? `You can see and control ${m.name}'s desktop` : `You can see ${m.name}'s desktop${ctl ? ". They only allowed looking" : ""}`); if (can) o.focus(); } else if (m.e === "m") { cx = m.x; cy = m.y; cur.hidden = false; cur.style.transform = `translate(${ox + cx * k}px,${oy + cy * k}px)`; } else if (m.e === "no") notify("You can't use that part", "Passwords, private apps and pages inside apps are only for them.", { id: "rcno" }); else if (m.e === "end") finish(m.why); }; ws.onclose = () => finish("The connection ended");
      const at = e => { const r = box.getBoundingClientRect(); return { x: Math.round((e.clientX - r.left - ox) / k), y: Math.round((e.clientY - r.top - oy) / k), b: e.button === 2 ? 2 : 0 }; }; let mt = 0, cn = 0, ct = 0, cp = null;
      o.onpointermove = e => { const n = performance.now(); if (can && n - mt > 30) { mt = n; ws.tell({ o: "move", ...at(e) }); } }; o.oncontextmenu = e => e.preventDefault();
      o.onpointerdown = e => { if (!can) return; e.preventDefault(); o.focus(); try { o.setPointerCapture(e.pointerId); } catch (_) {} const p = at(e), n = performance.now(); cn = cp && n - ct < 450 && Math.hypot(p.x - cp.x, p.y - cp.y) < 8 ? cn + 1 : 1; ct = n; cp = p; ws.tell({ o: "down", ...p, n: cn }); }; o.onpointerup = e => { if (can) ws.tell({ o: "up", ...at(e), n: cn }); };
      o.addEventListener("wheel", e => { if (!can) return; e.preventDefault(); ws.tell({ o: "wheel", ...at(e), dx: e.deltaX, dy: e.deltaY }); }, { passive: false }); o.onkeydown = e => { if (!can || e.metaKey || /^(Tab|Shift|Control|Alt|Meta|F\d+)$/.test(e.key)) return; e.preventDefault(); e.stopPropagation(); ws.tell({ o: "key", k: e.key, c: e.ctrlKey, h: e.shiftKey, a: e.altKey }); };
      q("[data-x]").onclick = () => closeW("rview"); const gone = new MutationObserver(() => { if (!wins.rview || !wins.rview.el.contains(b)) { gone.disconnect(); over = true; ws.tell({ o: "stop" }); setTimeout(() => ws.close(), 200); } }); gone.observe($("#desk"), { childList: true, subtree: false, attributes: true, attributeFilter: ["class"] }); gone.observe(b.closest(".win"), { attributes: true, attributeFilter: ["class"] });
    });
  };
})();
