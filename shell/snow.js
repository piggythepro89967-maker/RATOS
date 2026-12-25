// The Claude look's winter scene: falling snow, a snowy edge on the message box, and a snowball.
//   Roll the first ball until it's big, roll a second one, lift it onto the first: a snowman that hops after your pointer.
//   Loaded the first time that look is opened. snowScene(window body) returns { stop, w }.
function snowScene(w) {
  const NS = "http://www.w3.org/2000/svg", comp = w.querySelector(".comp"), cv = w.querySelector(".aflk"), g = cv.getContext("2d"), box = document.createElement("div"); box.className = "snowbox"; comp.appendChild(box);
  box.innerHTML = '<svg width="10" height="10"><g class="back"></g><path class="cap" fill="#ebe9e6"/><g class="front"></g><text class="shint" text-anchor="middle"></text></svg><button type="button" hidden>Build a new one</button>';
  const svg = box.querySelector("svg"), back = svg.querySelector(".back"), front = svg.querySelector(".front"), cap = svg.querySelector(".cap"), hint = svg.querySelector(".shint"), again = box.querySelector("button");
  const el = (t, a = {}, p) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); if (p) p.appendChild(e); return e; }, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const BIG = 27, HEAD = 22, START = 8; let W = 0, dead = false, raf = 0, last = 0;

  /* a ball, drawn at size 1 and scaled: a slightly lumpy circle, paper-like dots on the shaded side, and marks that turn as it rolls */
  const lump = s => { let d = ""; for (let i = 0; i <= 40; i++) { const a = i / 40 * Math.PI * 2, r = 1 + .022 * Math.sin(a * 3 + s) + .016 * Math.sin(a * 5 + s * 2); d += (i ? "L" : "M") + (Math.cos(a) * r).toFixed(3) + " " + (Math.sin(a) * r).toFixed(3); } return d + "Z"; };
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  function ball(s, label) {
    const G = el("g", { class: "grab", tabindex: 0, role: "button", "aria-label": label }, back), z = el("g", {}, G); el("path", { d: lump(s), fill: "#ebe9e6", class: "rim", "vector-effect": "non-scaling-stroke" }, z);
    const turn = el("g", {}, z); for (let i = 0; i < 9; i++) { const a = rnd() * 6.28, r = .25 + rnd() * .55; el("path", { d: `M${(Math.cos(a) * r).toFixed(2)} ${(Math.sin(a) * r).toFixed(2)}q.08 -.07 .17 .01`, stroke: "#c9c6c0", "stroke-width": .035, fill: "none", "stroke-linecap": "round" }, turn); }
    const sh = el("g", { fill: "#cfccc6" }, z); for (let i = 0; i < 70; i++) { const a = -.5 + rnd() * 2.1, r = Math.pow(rnd(), .4) * .95; if (Math.cos(a - .55) * r > .42) el("circle", { cx: (Math.cos(a) * r).toFixed(3), cy: (Math.sin(a) * r).toFixed(3), r: (.012 + rnd() * .02).toFixed(3) }, sh); }
    return { G, z, turn, x: 0, y: 0, r: START, a: 0, vy: 0 };
  }
  const kept = LS.get("snowman", {}); let phase = kept.done ? 3 : 0, A, B, face, eyes, nose, armL, armR, man = { x: 0, y: 0, vy: 0, s: 1, look: 0, lookY: 0, hop: 0, spin: 0, wave: 0, dir: 1 }, drag = null, px = null, py = null, moved = 0;
  const small = () => !w.classList.contains("fresh"), scale = () => small() ? .62 : 1;
  const TELL = ["Grab the snowball and roll it", "Now roll a second one for the head", "Lift it onto the big one", ""];

  function build() {
    back.innerHTML = ""; front.innerHTML = ""; seed = 7; A = ball(1, phase === 3 ? "Snowman. Press Enter to wave" : "Snowball. Drag it, or use the arrow keys, to roll it"); B = null; face = null;
    if (phase === 3) { A.r = BIG; A.x = man.x = clamp(kept.x || W * .14, 40, W - 40); B = ball(4, ""); B.r = HEAD; dress(); } else { A.x = clamp(W * .16, 30, W - 30); }
    wire(A); if (B) wire(B); again.hidden = phase !== 3; draw();
  }
  function dress() { // eyes, carrot and twig arms; both balls now move as one snowman
    B.G.removeAttribute("tabindex"); B.G.removeAttribute("role"); B.G.setAttribute("aria-hidden", "true"); A.G.setAttribute("aria-label", "Snowman. Press Enter to wave");
    const twig = s => { const G = el("g", { stroke: "#4a4643", "stroke-width": 2, fill: "none", "stroke-linecap": "round" }); el("path", { d: `M0 0q${7 * s} -2 ${13 * s} -8M${8 * s} -4l${6 * s} 0M${10 * s} -6l${-1 * s} -6` }, G); return G; };
    armL = twig(-1); armR = twig(1); back.insertBefore(armL, A.G); back.insertBefore(armR, A.G);
    face = el("g", {}, back); face.style.pointerEvents = "none"; eyes = [el("ellipse", { rx: 2.100, ry: 2.300, fill: "#33302e" }, face), el("ellipse", { rx: 2.100, ry: 2.300, fill: "#33302e" }, face)]; nose = el("path", { fill: "#d07a58" }, face);
  }
  const grow = (b, d) => { const max = b === A ? BIG : HEAD; b.r = Math.min(max, b.r + Math.abs(d) * .034); };
  function puff(x, y, n) { if (aiCalm()) return; for (let i = 0; i < n; i++) { const c = el("circle", { cx: x, cy: y, r: 1 + Math.random() * 1.800, fill: "#f4f2ef" }, front); c.animate([{ transform: "none", opacity: 1 }, { transform: `translate(${(Math.random() - .5) * 44}px,${-6 - Math.random() * 24}px)`, opacity: 0 }], { duration: 420 + Math.random() * 320, easing: "ease-out" }).onfinish = () => c.remove(); } }
  function roll(b, d) { const x = clamp(b.x + d, b.r + 4, W - b.r - 4); d = x - b.x; if (!d) return; b.x = x; b.a += d / b.r; grow(b, d); b.trail = (b.trail || 0) + Math.abs(d); if (b.trail > 16) { b.trail = 0; puff(b.x - Math.sign(d) * b.r * .6, -2, 1); } }
  function next() { // after letting go: is this ball ready?
    if (phase === 0 && A.r >= BIG) { phase = 1; A.G.removeAttribute("tabindex"); B = ball(4, "Second snowball. Drag it, or use the arrow keys, to roll it"); B.x = A.x > W / 2 ? W * .14 : W * .86; wire(B); puff(B.x, -6, 6); if (document.activeElement === document.body) B.G.focus?.({ preventScroll: true }); }
    else if (phase === 1 && B.r >= HEAD) { phase = 2; B.G.setAttribute("aria-label", "Finished head. Drag it onto the big snowball, or press Enter"); }
  }
  function finish() { phase = 3; man.x = A.x; man.s = .8; man.wave = 1.800; LS.set("snowman", { done: true, x: Math.round(A.x) }); back.appendChild(B.G); dress(); again.hidden = false; puff(A.x, -BIG * 2, 16); A.G.setAttribute("tabindex", 0); }
  const cheer = () => { if (!aiCalm()) { man.vy = -235; man.spin = 1; } man.wave = 1.600; puff(man.x, -4, 10); };
  function wire(b) {
    const G = b.G;
    G.onpointerdown = e => { if (e.button) return; e.preventDefault(); e.stopPropagation(); if (phase === 3) return cheer(); if (phase > 0 && b === A) return; G.setPointerCapture(e.pointerId); drag = { b, x: e.clientX, y: e.clientY, by: b.y }; hint.style.opacity = 0; };
    G.onpointermove = e => { if (!drag || drag.b !== b) return; const k = scale(), dx = (e.clientX - drag.x) / k; drag.x = e.clientX; if (phase === 2 && b === B) { b.x = clamp(b.x + dx, b.r, W - b.r); b.y = Math.min(0, drag.by + (e.clientY - drag.y) / k); if (b.y > -3) b.a += dx / b.r; } else roll(b, dx); };
    G.onpointerup = G.onpointercancel = () => { if (!drag || drag.b !== b) return; drag = null; hint.style.opacity = ""; if (phase === 2 && b === B && Math.abs(B.x - A.x) < A.r + 14 && B.y < -A.r * .55) return finish(); b.vy = 0; next(); };
    G.onkeydown = e => { const d = { ArrowLeft: -14, ArrowRight: 14 }[e.key]; if (phase === 3) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); cheer(); } return; } if (d) { e.preventDefault(); roll(b, d); next(); } else if ((e.key === "Enter" || e.key === " ") && phase === 2) { e.preventDefault(); finish(); A.G.focus({ preventScroll: true }); } };
  }
  again.onclick = e => { e.stopPropagation(); puff(man.x, -20, 20); delete kept.done; LS.set("snowman", {}); phase = 0; build(); };

  /* the snowy edge along the top of the message box */
  function capPath() {
    const R = 20, n = Math.max(6, Math.round(W / 46)); let d = `M-1 ${R + 1}C-2 6 5 -4 ${R + 6} -5`; for (let i = 1; i <= n; i++) { const x = R + 6 + (W - 2 * R - 12) * i / n, y = -5 + Math.sin(i * 1.700) * 1.500 + i / n * 1.500; d += `S${(x - 16).toFixed(1)} ${y.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`; } d += `C${W - 5} -4 ${W + 2} 6 ${W + 1} ${R + 1}`;
    d += `C${W - 2} 9 ${W - 9} 3 ${W - R - 4} 2.500`; for (let i = n - 1; i >= 0; i--) { const x = R + 4 + (W - 2 * R - 8) * i / n, y = 2.200 + Math.sin(i * 2.300 + 1) * 1.300; d += `S${(x + 14).toFixed(1)} ${y.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`; } cap.setAttribute("d", d + `C9 3 2 9 -1 ${R + 1}Z`);
  }
  let flakes = []; function size() { const n = comp.clientWidth; if (!n) return; const first = !W; if (n !== W) { const k = W ? n / W : 1; W = n; svg.setAttribute("width", W); capPath(); if (first) build(); else { A.x = clamp(A.x * k, 30, W - 30); if (B && phase < 3) B.x = clamp(B.x * k, 30, W - 30); man.x = clamp(man.x * k, 34, W - 34); } }
    const q = Math.min(2, devicePixelRatio || 1); cv.width = w.clientWidth * q; cv.height = w.clientHeight * q; g.setTransform(q, 0, 0, q, 0, 0); const want = clamp(w.clientWidth * w.clientHeight / 9500 | 0, 20, 90); while (flakes.length < want) flakes.push({ x: Math.random() * w.clientWidth, y: Math.random() * w.clientHeight, r: .9 + Math.random() * 1.900, v: 13 + Math.random() * 24, p: Math.random() * 6.28, a: .3 + Math.random() * .55, vx: 0 }); flakes.length = want; if (aiCalm()) snow(0, 0); }
  const ro = new ResizeObserver(size); ro.observe(comp); ro.observe(w);

  function snow(dt, t) { const w1 = w.clientWidth, h1 = w.clientHeight, dim = small() ? .45 : 1; g.clearRect(0, 0, w1, h1); g.fillStyle = "#f1efec"; for (const f of flakes) { f.y += f.v * dt; f.vx *= .97; if (px !== null && moved > 0) { const dx = f.x - px, dy = f.y - py, d = dx * dx + dy * dy; if (d < 4900 && d > 1) f.vx += dx / Math.sqrt(d) * 60 * dt * 4; } f.x += (Math.sin(t / 1400 + f.p) * 9 + f.vx) * dt; if (f.y > h1 + 4) { f.y = -4; f.x = Math.random() * w1; } if (f.x < -5) f.x = w1 + 4; else if (f.x > w1 + 5) f.x = -4; g.globalAlpha = f.a * dim; g.beginPath(); g.ellipse(f.x, f.y, f.r * 1.350, f.r * .9, f.p, 0, 6.3); g.fill(); } }
  const put = (b, x, y, r, a, sx = 1, sy = 1) => { b.G.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)})`); b.z.setAttribute("transform", `scale(${(r * sx).toFixed(2)} ${(r * sy).toFixed(2)})`); b.turn.setAttribute("transform", `rotate(${(a * 57.3).toFixed(1)})`); };
  function draw() {
    const k = scale(); for (const G of [back, front]) G.setAttribute("transform", k === 1 ? "" : `scale(${k})`); // smaller while you chat
    hint.textContent = small() ? "" : TELL[phase];
    if (phase < 3) { put(A, A.x, -A.r - 3, A.r, A.a); if (B) put(B, B.x, B.y - B.r - 3, B.r, B.a); const h = phase === 0 ? A : B; hint.setAttribute("x", clamp(phase === 2 ? A.x : h.x, 105, Math.max(105, W - 118))); hint.setAttribute("y", phase === 2 ? -A.r * 2 - 16 : -h.r * 2 - 14); return; }
    const X = man.x, Y = man.y - 3, sq = man.s, hx = X + man.look * 2.500, hy = Y - (BIG * 1.840 + HEAD * .74) * sq;
    put(A, X, Y - BIG * sq, BIG, man.spin ? 0 : man.look * .06, 2 - sq, sq); put(B, hx, hy, HEAD, man.look * .1, 1 + (1 - sq) * .4, 1);
    const wv = man.wave > 0 ? Math.sin(man.wave * 17) * 24 - 22 : 0, up = clamp(-man.y * .8, 0, 26); armL.setAttribute("transform", `translate(${X - BIG * .9} ${Y - BIG * 1.150 * sq}) rotate(${up - (man.look < 0 ? wv : 0)})`); armR.setAttribute("transform", `translate(${X + BIG * .9} ${Y - BIG * 1.150 * sq}) rotate(${-up + (man.look >= 0 ? wv : 0)})`);
    const fx = man.look * HEAD * .36, fy = man.lookY * HEAD * .24 - 3, blink = man.blink > 0 ? .12 : 1; face.setAttribute("transform", `translate(${(hx + fx).toFixed(1)} ${(hy + fy).toFixed(1)}) rotate(${(man.look * 5).toFixed(1)})`); const gap = 7 * (1 - Math.abs(man.look) * .18); eyes.forEach((e, i) => { e.setAttribute("cx", (i ? gap : -gap)); e.setAttribute("cy", -1.500); e.setAttribute("ry", 2.300 * blink); });
    const s = man.look, L = (Math.abs(s) < .3 ? .3 * (s < 0 ? -1 : 1) : s) * 14; nose.setAttribute("d", `M${-s * 2} 2.200Q${L * .7} 2.500 ${L + s * 2} ${6 + man.lookY * 2}Q${L * .4} 9 ${-s * 2} 7.200Q${-s * 4 - 1} 4.600 ${-s * 2} 2.200Z`);
  }
  let blinkIn = 3;
  function step(t) {
    if (dead) return; if (!w.isConnected) return stop(); raf = requestAnimationFrame(step); if (document.hidden || !w.offsetWidth || t - last < 15) return; const dt = Math.min(.05, (t - last) / 1000); last = t; const calm = aiCalm(); moved -= dt;
    if (!calm) snow(dt, t);
    if (!W) return;
    if (B && phase === 2 && !(drag && drag.b === B) && B.y < 0) { B.vy += 1500 * dt; B.y = Math.min(0, B.y + B.vy * dt); if (!B.y) { puff(B.x, -3, 5); B.vy = 0; } }
    if (phase === 3) {
      const k = scale(), r = comp.getBoundingClientRect(), tx = px === null ? man.x : (px + w.getBoundingClientRect().left - r.left) / k, ty = px === null ? -40 : (py + w.getBoundingClientRect().top - r.top) / k, dx = tx - man.x, ease = 1 - Math.exp(-dt * 8);
      man.look += (clamp(dx / 110, -1, 1) - man.look) * ease; man.lookY += (clamp((ty + 62) / 170, -1, 1) - man.lookY) * ease;
      const ground = man.y >= 0 && man.vy >= 0, lo = 34, hi = W / k - 34;
      if (!calm && ground && man.wait <= 0 && !man.spin && Math.abs(clamp(tx, lo, hi) - man.x) > 30) { man.vy = -125; man.vx = Math.sign(dx) * clamp(Math.abs(dx) * 3, 60, 190); } man.wait = (man.wait || 0) - dt;
      if (man.vy < 0 || man.y < 0) { man.vy += 760 * dt; man.y += man.vy * dt; man.x = clamp(man.x + (man.vx || 0) * dt, lo, hi); if (man.y >= 0) { man.y = 0; man.vy = 0; man.vx = 0; man.s = .86; man.wait = .07; man.spin = 0; puff(man.x, -2, 2); clearTimeout(man.t); man.t = setTimeout(() => { if (!dead && phase === 3) LS.set("snowman", { done: true, x: Math.round(man.x) }); }, 1500); } }
      else man.x = clamp(man.x, lo, hi);
      man.s += ((man.y < 0 ? 1.060 : 1 + (calm ? 0 : Math.sin(t / 700) * .012)) - man.s) * (1 - Math.exp(-dt * 11)); man.wave = Math.max(0, man.wave - dt); blinkIn -= dt; if (blinkIn < 0) { blinkIn = 2 + Math.random() * 4; man.blink = .13; } man.blink = (man.blink || 0) - dt;
    }
    draw();
  }
  const move = e => { const r = w.getBoundingClientRect(); px = e.clientX - r.left; py = e.clientY - r.top; moved = .25; }; addEventListener("pointermove", move, { passive: true });
  function stop() { dead = true; cancelAnimationFrame(raf); ro.disconnect(); removeEventListener("pointermove", move); clearTimeout(man.t); box.remove(); g.clearRect(0, 0, cv.width, cv.height); }
  size(); raf = requestAnimationFrame(step); return { stop, w };
}
