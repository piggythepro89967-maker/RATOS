// Panic button, panic key and tab cloak. Settings > "Panic and tab cloak" and the same section in OPSEC both draw panicPanel().
//   Everything here is kept in this browser only (LS "panic"). It changes what the tab looks like; it doesn't hide anything from the network or the computer's owner.
const PANIC0 = () => ({ url: "https://www.google.com/", button: true, key: null, title: "", icon: "", cloak: false, auto: false });
let PANIC = { ...PANIC0(), ...LS.get("panic", {}) };
const CLOAKS = [["Google", "https://www.google.com/favicon.ico"], ["My Drive - Google Drive", "https://ssl.gstatic.com/images/branding/product/1x/drive_2020q4_32dp.png"], ["Untitled document - Google Docs", "https://ssl.gstatic.com/docs/documents/images/kix-favicon7.ico"], ["Classes", "https://ssl.gstatic.com/classroom/favicon.png"], ["Wikipedia, the free encyclopedia", "https://en.wikipedia.org/favicon.ico"]];
const panicSave = o => { Object.assign(PANIC, o); LS.set("panic", PANIC); cloakTab(); dispatchEvent(new Event("panicset")); };
/* "example.com" becomes a full address. Only web addresses are allowed */
function panicUrl(v) { v = String(v || "").trim(); if (!v || /\s/.test(v)) return ""; if (!/^[a-z][a-z\d+.-]*:/i.test(v) || /^[\w.-]+:\d+(\/|$)/.test(v)) v = "https://" + v; try { const u = new URL(v); return /^https?:$/.test(u.protocol) && (u.hostname.includes(".") || u.hostname === "localhost") ? u.href : ""; } catch (_) { return ""; } }
const inBlank = () => { try { return top !== window && top.location.href === "about:blank"; } catch (_) { return false; } };
/* leave right now: hide the page, stop the sound, then open the link in place of this one so Back doesn't return here */
let panicking = false;
function panicGo() {
  if (panicking) return; panicking = true; const url = panicUrl(PANIC.url) || PANIC0().url; let w = window; if (inBlank()) w = top;
  const was = OS.mute; document.documentElement.style.visibility = "hidden"; try { OS.mute = true; applyVol(); } catch (_) {} OS.mute = was;
  w.location.replace(url); setTimeout(() => { panicking = false; document.documentElement.style.visibility = ""; applyVol(); }, 8000); // still here (no connection): bring the page back
}

/* ---- the key ---- */
const keyName = k => k ? [k.ctrl && "Ctrl", k.alt && "Alt", k.meta && (/Mac/.test(navigator.platform) ? "Cmd" : "Win"), k.shift && "Shift", { " ": "Space", ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→", Escape: "Esc" }[k.key] || (k.key.length === 1 ? k.key.toUpperCase() : k.key)].filter(Boolean).join(" + ") : "Not set";
const isPanicKey = (e, k = PANIC.key) => !!k && e.code === k.code && e.ctrlKey === k.ctrl && e.altKey === k.alt && e.metaKey === k.meta && e.shiftKey === k.shift;
const plainKey = k => k.key.length === 1 && !k.ctrl && !k.alt && !k.meta; // a letter or sign: it must not fire while someone types
let panicCatch = null;
function panicHook(w) { // every page RatOS may look into gets this, so the key also works inside apps, games and OPSEC pages
  try { if (!w || w.__pk) return; w.__pk = true; w.addEventListener("keydown", e => {
    if (panicCatch) return void panicCatch(e); if (e.repeat || !isPanicKey(e)) return; const t = e.composedPath ? e.composedPath()[0] : e.target;
    if (plainKey(PANIC.key) && t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;
    e.preventDefault(); e.stopImmediatePropagation(); panicGo();
  }, true); } catch (_) {}
}
/* sandboxed games can't be looked into, so they carry this line and report the key themselves */
const panicShim = () => PANIC.key ? `<script>(k=>addEventListener("keydown",e=>{const t=e.target;if(e.code===k.code&&e.ctrlKey===k.ctrl&&e.altKey===k.alt&&e.metaKey===k.meta&&e.shiftKey===k.shift&&!(k.key.length===1&&!k.ctrl&&!k.alt&&!k.meta&&/^(INPUT|TEXTAREA)$/.test(t&&t.tagName))){e.preventDefault();parent.postMessage({ratosPanic:1},"*")}},true))(${JSON.stringify(PANIC.key).replace(/</g, "\\u003c")})<\/script>` : "";
addEventListener("message", e => { if (e.data && e.data.ratosPanic === 1 && PANIC.key && [...document.querySelectorAll("iframe")].some(f => f.contentWindow === e.source)) panicGo(); });
function panicListen(done) { // waits for the next key
  panicCatch = e => { e.preventDefault(); e.stopImmediatePropagation(); if (/^(Control|Alt|Shift|Meta|CapsLock|Dead|Process)$/.test(e.key)) return; panicCatch = null; done({ code: e.code, key: e.key, ctrl: e.ctrlKey, alt: e.altKey, shift: e.shiftKey, meta: e.metaKey }); };
}

/* ---- the tab: name, picture and about:blank ---- */
const TAB0 = document.title;
function dressTab(d) { const on = PANIC.cloak; d.title = on && PANIC.title || TAB0; let l = d.querySelector("link[rel=icon]"); if (!on || !PANIC.icon) return void (l && l.remove()); if (!l) { l = d.createElement("link"); l.rel = "icon"; d.head.append(l); } if (l.getAttribute("href") !== PANIC.icon) l.href = PANIC.icon; }
function cloakTab() { dressTab(document); if (inBlank()) dressTab(top.document); }
/* RatOS inside a new about:blank tab. This tab then moves on to the panic link. Needs a click, or the browser blocks the new tab */
function openBlank() {
  if (inBlank()) return notify("Already in about:blank", "This tab doesn't show the RatOS address.", { ico: "s-panic", id: "panic" });
  const w = window.open("about:blank", "_blank"); if (!w) return notify("Your browser blocked the new tab", "Allow pop-ups for RatOS, then try again.", { ico: "s-panic", id: "panic" });
  const d = w.document, f = d.createElement("iframe"); dressTab(d); d.body.style.cssText = "margin:0;background:#000;overflow:hidden"; f.style.cssText = "position:fixed;inset:0;width:100%;height:100%;border:0"; f.allow = "autoplay; fullscreen; microphone; camera; display-capture; gamepad; clipboard-read; clipboard-write; encrypted-media; picture-in-picture; keyboard-map"; f.allowFullscreen = true; f.src = location.origin + location.pathname; d.body.append(f);
  setTimeout(() => panicGo(), 400); return true;
}

/* ---- the button ---- */
function panicButton() { const t = $("#tray"); if (!t) return; let b = t.querySelector("[data-t=panic]"); if (!PANIC.button) return void (b && b.remove()); if (!b) { b = osEl(`<button data-t="panic" aria-label="Panic button">${si("panic")}</button>`); b.addEventListener("click", e => { e.stopPropagation(); panicGo(); }); t.prepend(b); } b.title = "Panic: open your link now" + (PANIC.key ? ` (${keyName(PANIC.key)})` : ""); }

/* ---- the section, in Settings and in OPSEC ---- */
document.head.append(osEl(`<style>.pnl{display:flex;flex-direction:column;gap:6px;font-size:13px}.pnl h4{margin:12px 0 2px;font-size:13px;font-weight:600}.pnl p{margin:2px 0;color:var(--mute);line-height:1.45}.pnl .r{display:flex;align-items:center;gap:10px;min-height:48px;padding:9px 12px;background:var(--card);border:1px solid var(--edge);border-radius:var(--rc);flex-wrap:wrap}.pnl .r>div{flex:1 1 150px;min-width:0}.pnl .r b{display:block;font-weight:500}.pnl .r small{display:block;margin-top:2px;color:var(--mute);line-height:1.4}.pnl .r input:not([type=checkbox]){flex:1 1 190px;min-width:0;padding:7px 10px;background:var(--fld);color:var(--txt);border:1px solid var(--line);border-radius:var(--rc)}.pnl input[type=checkbox]{width:18px;height:18px;margin:0;flex:none}.pnl button{background:var(--btn);color:var(--txt);border-radius:var(--rc);padding:7px 12px}.pnl button:hover{background:var(--btnh)}.pnl button.go{background:var(--acc);color:var(--acct,#fff)}.pnl .kk{min-width:96px;font-weight:600}.pnl .kk.on{outline:2px solid var(--acc)}.pnl .ps{display:flex;gap:7px;flex-wrap:wrap}.pnl .ps button{display:flex;align-items:center;gap:8px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.pnl .ps button.on{outline:2px solid var(--acc)}.pnl .ps img,.pnl .tabp img{width:16px;height:16px;flex:none;object-fit:contain}.pnl .tabp{display:flex;align-items:center;gap:9px;max-width:230px;padding:9px 13px;border-radius:9px 9px 0 0;background:var(--card);border:1px solid var(--edge);border-bottom:0}.pnl .tabp span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.pnl .bad{color:var(--bad,#ff8b94)}</style>`));
function panicPanel(host) {
  const p = osEl('<div class="pnl"></div>'); host.replaceChildren(p); let msg = "", listening = false;
  const draw = () => { const c = PANIC, ck = (k, t, s) => `<label class="r"><div><b>${t}</b><small>${s}</small></div><input type="checkbox" data-k="${k}"${c[k] ? " checked" : ""} aria-label="${t}"></label>`, pic = c.cloak && c.icon ? `<img alt="" referrerpolicy="no-referrer" src="${esc(c.icon)}">` : "";
    p.innerHTML = `<h4>Panic</h4><div class="r"><div><b>Your link</b><small${msg ? ' class="bad"' : ""}>${msg || "Where the button and the key take you."}</small></div><input data-f="url" value="${esc(c.url)}" placeholder="https://" inputmode="url" spellcheck="false" autocomplete="off" aria-label="Panic link"></div>${ck("button", "Panic button", "An exit button next to the clock and in OPSEC's toolbar. One click and RatOS is gone.")}
    <div class="r"><div><b>Panic key</b><small>${listening ? "Press the key now. Hold Ctrl, Alt or Shift to use them too." : c.key && plainKey(c.key) ? "Doesn't fire while you type in a text box." : "Works in RatOS, its games and most OPSEC pages. Inside a YouTube player, use the button."}</small></div><button class="kk${listening ? " on" : ""}" data-x="key">${listening ? "Press a key..." : esc(keyName(c.key))}</button>${c.key && !listening ? '<button data-x="nokey">Remove</button>' : ""}</div><div class="ps"><button data-x="try">Try it now</button></div>
    <h4>Tab cloak</h4><div class="tabp">${pic}<span>${esc(c.cloak && c.title || TAB0)}</span></div>${ck("cloak", "Disguise this tab", "Changes the tab's name and picture. The address stays the same.")}<div class="ps">${CLOAKS.map(([t, i], n) => `<button data-c="${n}" class="${c.cloak && c.title === t && c.icon === i ? "on" : ""}"><img alt="" referrerpolicy="no-referrer" src="${i}">${esc(t)}</button>`).join("")}</div>
    <div class="r"><div><b>Tab name</b></div><input data-f="title" maxlength="80" value="${esc(c.title)}" placeholder="Any name" aria-label="Tab name"></div><div class="r"><div><b>Tab picture</b><small>A link, or a picture from this computer.</small></div><input data-f="icon" value="${esc(/^data:/.test(c.icon) ? "" : c.icon)}" placeholder="${/^data:/.test(c.icon) ? "Your own picture" : "https://"}" spellcheck="false" aria-label="Link to a tab picture"><button data-x="pic">Choose</button></div>
    <h4>about:blank</h4><div class="r"><div><b>Open RatOS in about:blank</b><small>${inBlank() ? "You're in about:blank now." : "A new tab opens that says about:blank instead of the RatOS address. This tab goes to your panic link."}</small></div><button class="go" data-x="blank"${inBlank() ? " disabled" : ""}>Open</button></div>${ck("auto", "Do this every time", "Happens on your first click, because browsers block new tabs without one.")}
    <p>These only change how the tab looks. A school or work computer, its network and its monitoring apps can still see what you visit.</p>`; };
  p.addEventListener("change", e => { const t = e.target, k = t.dataset.k, f = t.dataset.f; if (k) { panicSave({ [k]: t.checked }); if (k === "cloak" && t.checked && !PANIC.title && !PANIC.icon) panicSave({ title: CLOAKS[0][0], icon: CLOAKS[0][1] }); } if (f === "url") { const u = panicUrl(t.value); msg = u ? "" : "That isn't a web address. Your old link is still set."; if (u) panicSave({ url: u }); } if (f === "title") panicSave({ title: t.value.trim(), cloak: true }); if (f === "icon") panicSave(t.value.trim() ? { icon: panicUrl(t.value), cloak: true } : { icon: "" }); draw(); });
  p.addEventListener("click", async e => { const b = e.target.closest("button"); if (!b) return; const { c, x } = b.dataset;
    if (c) panicSave({ title: CLOAKS[c][0], icon: CLOAKS[c][1], cloak: true }); if (x === "nokey") panicSave({ key: null }); if (x === "try") return panicGo(); if (x === "blank") return void openBlank();
    if (x === "key") { if (listening) { listening = false; panicCatch = null; } else { listening = true; panicListen(k => { listening = false; panicSave({ key: k }); if (p.isConnected) draw(); }); } }
    if (x === "pic") return pickFiles(async f => { if (!f[0]) return; try { const s = await shrinkPic(f[0], 64, "image/png"), r = new FileReader(); r.onload = () => { panicSave({ icon: r.result, cloak: true }); draw(); }; r.readAsDataURL(s); } catch (_) { notify("That picture didn't work", "Try a PNG, JPG or WebP picture.", { ico: "s-panic" }); } }, "image/*", true);
    draw(); });
  const upd = () => { if (!p.isConnected) { removeEventListener("panicset", upd); if (listening) panicCatch = null; } else if (!p.contains(document.activeElement)) draw(); }; addEventListener("panicset", upd); draw();
}
addEventListener("panicset", panicButton); panicHook(window); cloakTab();
if (PANIC.auto && top === window) addEventListener("click", function f(e) { if (!e.isTrusted) return; removeEventListener("click", f, true); if (PANIC.auto) openBlank(); }, true);
