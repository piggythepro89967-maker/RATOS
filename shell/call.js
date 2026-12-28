// The incoming call screen: shows over everything in RatOS while somebody rings on RatChat and RatChat isn't in front.
// index.html calls it from the normal check (RatChat closed), chat.html calls it when RatChat is open but not in front. Styles: call.css
let CALLS = null; // the call on screen: { c, by, u, g, video, el, off, t }
function callScreen(d) {
  if (!d) return callGone("", true); if (CALLS && CALLS.c === d.c && CALLS.at === d.at) return; callGone();
  if (!$("#iccss")) { const l = document.createElement("link"); l.id = "iccss"; l.rel = "stylesheet"; l.href = "/shell/call.css" + (V ? "?v=" + V : ""); document.head.appendChild(l); }
  const u = d.u || {}, P = { phone: "M6.600 3.500l3 .6 1.300 4-2 1.700a12.500 12.500 0 005.300 5.300l1.700-2 4 1.300.6 3c.1 1.600-1 3.100-2.700 3.100C10.500 20.500 3.500 13.500 3.500 6.200c0-1.700 1.500-2.800 3.100-2.700z", bell: "M12 4a7.500 7.500 0 100 15 7.500 7.500 0 000-15M12 8v4l2.500 1.500M4.500 4.500L3 6M19.500 4.500L21 6", msg: "M12 4.500c-4.700 0-8.500 3-8.500 6.800 0 2.200 1.300 4.100 3.200 5.300L6 20l3.700-2.100c.7.1 1.500.2 2.300.2 4.700 0 8.500-3 8.500-6.800S16.700 4.500 12 4.500z" }, I = (k, f) => `<svg viewBox="0 0 24 24" aria-hidden="true"${f ? ' class="f"' : ""}><path d="${P[k]}"/></svg>`;
  const hex = c => /^#[0-9a-f]{6}$/i.test(c || "") ? c : "", pic = /^\/chat(pic\/[0-9a-f]{20}|gif\/[a-z]+\/[0-9a-f-]{36}\.gif)$/.test(u.av || "") || /^https:\/\/[\w./?=&%~:-]+$/.test(u.av || "") ? u.av : "", locked = $("#lock").style.display !== "none", slide = locked || matchMedia("(pointer:coarse)").matches, by = d.by || "Somebody";
  const e = osEl(`<div class="icall" role="alertdialog" aria-labelledby="icn" aria-describedby="ick" style="--a:${hex(u.c1) || "#5b2bd0"};--b:${hex(u.c2) || hex(u.c1) || "#2b6cff"}"><div class="icp"><div class="ich"><small id="ick">${d.video ? "RatChat video" : "RatChat audio"}${d.g ? `, ${esc(d.g)}` : ""}</small><h2 id="icn">${esc(by)}</h2></div><div class="ica"><i${pic ? ` style="background-image:url('${esc(pic)}')"` : ""}>${pic ? "" : esc((by[0] || "?").toUpperCase())}</i></div>
    <div class="ics"><button data-c="later">${I("bell")}<span>Remind Me</span></button><button data-c="msg">${I("msg", 1)}<span>Message</span></button></div><p class="icw" role="status"></p>
    <div class="icb${slide ? " icslide" : ""}"><button class="no" data-c="no"><i>${I("phone", 1)}</i><span>Decline</span></button>${slide ? `<button class="icknob" data-c="yes" aria-label="Answer"><i>${I("phone", 1)}</i><span>slide to answer</span></button>` : `<button class="yes" data-c="yes"><i>${I("phone", 1)}</i><span>Accept</span></button>`}</div></div></div>`);
  document.body.append(e); const me = CALLS = { ...d, by, el: e, title: document.title, off: callTone() }; document.title = `${by} is calling`; me.t = setTimeout(() => callGone(d.c, true), Math.max(1500, Math.min(6e4, d.left || 35e3)));
  const small = () => { e.classList.add("mini"); me.off(); me.off = () => {}; };
  const no = async () => { callGone(d.c); try { const r = await fetch("/api/chat/decline", { method: "POST", headers: { "content-type": "application/json", "x-device": DEV, ...(AUTH.tok ? { authorization: "Bearer " + AUTH.tok } : {}) }, body: JSON.stringify({ c: d.c }) }); if (!r.ok) throw 0; } catch (_) { notify("RatChat", "The call couldn't be declined. It stops ringing by itself.", { ico: "chat", id: "chatcall" }); } };
  const yes = () => { if ($("#lock").style.display === "none") { callGone(d.c); return openChat(d.c, true); } e.querySelector(".icw").textContent = "Unlock RatOS to answer"; small(); clearInterval(me.un); me.un = setInterval(() => { if (CALLS !== me) return clearInterval(me.un); if ($("#lock").style.display === "none") yes(); }, 250); };
  e.onclick = x => {
    const k = x.target.closest("[data-c]")?.dataset.c; if (!k) { if (x.target === e && !me.drag) small(); else if (e.classList.contains("mini")) e.classList.remove("mini"); return; }
    if (k === "yes") { if (slide && x.detail && !me.go) return; return yes(); } if (k === "no") return no(); if (k === "msg") { no(); return openChat(d.c); }
    no(); notify("Reminder set", `RatOS will remind you to call ${by} back in 5 minutes, as long as this page stays open.`, { ico: "chat", id: "chatcall" }); setTimeout(() => { notify(`Call ${by} back`, "You asked to be reminded.", { ico: "chat", id: "chatback", act: () => openChat(d.c), actName: "Open chat" }); chime(1); }, +window.__later || 3e5);
  };
  const s = e.querySelector(".icknob"); if (s) { // drag the knob to the right end. Enter and Space work too
    const k = s.firstElementChild; let x0 = null, w = 0; const at = v => { k.style.transform = `translateX(${v}px)`; s.style.setProperty("--o", 1 - Math.min(1, v / (w * .6 || 1))); };
    s.onpointerdown = x => { x0 = x.clientX; w = s.clientWidth - k.offsetWidth - 10; me.go = false; s.setPointerCapture(x.pointerId); k.style.transition = "none"; }; s.onpointermove = x => { if (x0 !== null) at(Math.max(0, Math.min(w, x.clientX - x0))); };
    s.onpointerup = s.onpointercancel = x => { if (x0 === null) return; const v = x.clientX - x0; x0 = null; k.style.transition = ""; if (x.type === "pointerup" && v > w * .8) { at(w); me.go = true; yes(); if (CALLS === me) setTimeout(() => at(0), 500); } else at(0); };
  }
  me.key = x => { if (x.key === "Escape" && !e.classList.contains("mini")) { x.stopPropagation(); x.preventDefault(); small(); } }; addEventListener("keydown", me.key, true);
}
function callGone(c, missed) { const x = CALLS; if (!x || (c && x.c !== c)) return; CALLS = null; clearTimeout(x.t); clearInterval(x.un); x.off(); removeEventListener("keydown", x.key, true); if (document.title === `${x.by} is calling`) document.title = x.title; if (missed) notify(`${x.by} called`, `${x.video ? "Video" : "Voice"} call on RatChat${x.g ? ` in ${x.g}` : ""}, ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`, { ico: "chat", id: "chatcall", quiet: true, act: () => openChat(x.c), actName: "Open chat" }); x.el.classList.add("bye"); setTimeout(() => x.el.remove(), 260); }
/* RatOS's own ringtone: a small wooden melody, over and over. Browsers only allow sound after the first click on the page */
function callTone() {
  if (!LS.get("chatsnd", true)) return () => {}; let on = true, g = null, t = 0;
  try {
    const a = ringAc = ringAc || new AudioContext(); if (a.state === "suspended") a.resume(); g = a.createGain(); g.connect(a.destination);
    const N = [[659, 0], [988, .14], [831, .28], [1319, .42], [988, .7], [1109, .84], [831, 1.12]], once = () => { if (!on) return; g.gain.value = volNow(); if (a.state === "running") for (const [f, s] of N) for (const [m, v, l] of [[1, .2, .42], [3.98, .05, .09]]) { const o = a.createOscillator(), e = a.createGain(), at = a.currentTime + .03 + s; o.frequency.value = f * m; e.gain.setValueAtTime(0, at); e.gain.linearRampToValueAtTime(v, at + .008); e.gain.exponentialRampToValueAtTime(.0004, at + l); o.connect(e).connect(g); o.start(at); o.stop(at + l + .02); } };
    once(); t = setInterval(once, 2300);
  } catch (_) {}
  return () => { on = false; clearInterval(t); try { g.disconnect(); } catch (_) {} };
}
