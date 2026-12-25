// The Assistant window: four looks (Claude, Claude Code, ChatGPT, Gemini), answers that write themselves, saved chats and pictures.
//   The look only changes layout, animation and tone. Which AI answers is still the model picked at the top (ai.js on the server).
//   Screen sharing, Watch Mode, the microphone and the owner's model list are in index.html. The snow and the snowman are in snow.js.
const AISTY = {
  claude: { n: "Claude", about: "Warm and thoughtful, with snow and a snowman to build", tone: "Tone: warm, thoughtful and natural, like a smart friend. Prefer flowing prose; use lists only when they really help." },
  code: { n: "Claude Code", about: "A terminal: short answers, slash commands, code first", tone: "Tone: a terse coding partner in a terminal. Lead with the result, skip pleasantries, keep prose to a few short lines, and prefer working code over description." },
  chatgpt: { n: "ChatGPT", about: "Clean and friendly, neatly organized answers", tone: "Tone: friendly, upbeat and clear. Give well organized answers with short headings, bullet points and bold key words when the answer is longer than a paragraph." },
  gemini: { n: "Gemini", about: "Bright gradients, quick facts and tables", tone: "Tone: informative and concise. Start with a one-sentence answer, then the key facts as bullet points or a table when comparing things." },
};
const aiSty = () => { const s = LS.get("aistyle", "claude"); return Object.hasOwn(AISTY, s) ? s : "claude"; };
const aiCalm = () => !OS.motion || matchMedia("(prefers-reduced-motion: reduce)").matches;
const aiNote = () => `You are the Assistant in RatOS, a desktop that runs in the browser. Answer the actual question first, correctly and completely, and check your work. If you aren't sure, say so instead of making something up. Reply in the user's language. Use Markdown, and put code in fenced blocks with the language name. When someone asks for a game, page or tool, give one complete HTML file: RatOS can run it with one click. If asked which AI you are, say you are the RatOS Assistant and don't claim to be a product you aren't.\n${AISTY[aiSty()].tone}\nToday is ${new Date().toDateString()}.`;

/* ---- marks ---- */
let gemN = 0;
const GEM = n => { const g = "gem" + ++gemN; return `<svg viewBox="0 0 24 24" width="${n}" height="${n}" aria-hidden="true"><defs><linearGradient id="${g}" x1="0" y1="1" x2="1" y2="0"><stop stop-color="#4a8cff"/><stop offset=".5" stop-color="#9b72f2"/><stop offset="1" stop-color="#f0708a"/></linearGradient></defs><path fill="url(#${g})" d="M12 0c.6 6.700 5.300 11.400 12 12-6.700.6-11.400 5.300-12 12-.6-6.700-5.300-11.400-12-12C6.700 11.400 11.400 6.700 12 0z"/></svg>`; };
const ORB = n => `<svg viewBox="0 0 24 24" width="${n}" height="${n}" fill="none" stroke="currentColor" stroke-width="1.700" aria-hidden="true">${[0, 60, 120].map(a => `<ellipse cx="12" cy="12" rx="10" ry="4.600" transform="rotate(${a} 12 12)"/>`).join("")}</svg>`;
const aiLogo = (n, s = aiSty()) => s === "gemini" ? GEM(n) : s === "chatgpt" ? ORB(n) : SPARK(n, "#d97757");
const aiIcon = d => `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.900" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const AIC = { chats: '<path d="M4 6h16M4 12h16M4 18h10"/>', add: '<path d="M12 5v14M5 12h14"/>', gear: '<circle cx="12" cy="12" r="3.200"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.100 2.100M16.300 16.300l2.100 2.100M18.400 5.600l-2.100 2.100M7.700 16.300l-2.100 2.100"/>', clip: '<path d="M20 11.500l-8.300 8.200a5 5 0 0 1-7.100-7.100l8.700-8.600a3.300 3.300 0 0 1 4.700 4.700l-8.600 8.500a1.600 1.600 0 0 1-2.300-2.300l7.700-7.600"/>', down: '<path d="M6 9l6 6 6-6"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>' };

/* ---- Markdown. Everything is escaped before any tag is added, so an answer can never put its own HTML into the page ---- */
const KW = /^(?:abstract|and|as|async|await|break|case|catch|class|const|continue|def|del|do|elif|else|enum|except|export|extends|false|finally|fn|for|from|func|function|if|impl|import|in|instanceof|interface|is|lambda|let|local|match|new|nil|None|not|null|of|or|pass|print|private|public|raise|return|self|static|struct|super|switch|then|this|throw|true|True|False|try|type|typeof|undefined|use|var|void|while|with|yield)$/;
function hiCode(src, lang) {
  if (src.length > 60000 || /^(text|txt|plain|output)$/i.test(lang)) return esc(src);
  if (/^(html|vue)$/i.test(lang)) { const x = src.split(/(<(?:script|style)\b[^>]*>)([\s\S]*?)(?=<\/(?:script|style)>|$)/i); if (x.length > 1) return x.map((p, i) => hiCode(p, i % 3 === 2 ? (/^<style/i.test(x[i - 1]) ? "css" : "js") : "xml")).join(""); }
  const web = /^(html|xml|svg|vue)$/i.test(lang), hash = /^(py|python|sh|bash|zsh|shell|rb|ruby|yaml|yml|toml|r|perl)$/i.test(lang);
  const re = new RegExp([web ? "<!--[\\s\\S]*?(?:-->|$)" : "\\/\\*[\\s\\S]*?(?:\\*\\/|$)", web ? "<\\/?[A-Za-z][\\w-]*|\\/?>" : hash ? "#[^\\n]*" : "(?<![:\\w])\\/\\/[^\\n]*", "\"(?:\\\\.|[^\"\\\\\\n])*\"|'(?:\\\\.|[^'\\\\\\n])*'|`(?:\\\\.|[^`\\\\])*`", "\\b\\d[\\w.]*\\b", "[A-Za-z_$][\\w$]*(?=\\s*\\()|[A-Za-z_$][\\w$-]*"].map(x => `(${x})`).join("|"), "g");
  let out = "", at = 0; for (const m of src.matchAll(re)) {
    out += esc(src.slice(at, m.index)); at = m.index + m[0].length; const w = m[0], k = m[1] ? "c" : m[2] ? (web ? "k" : "c") : m[3] ? "s" : m[4] ? "n" : KW.test(w) && !web ? "k" : /^\s*\(/.test(src.slice(at, at + 3)) ? "f" : "";
    out += k ? `<i class="h${k}">${esc(w)}</i>` : esc(w);
  } return out + esc(src.slice(at));
}
function mdLine(s) { // bold, code, links and so on inside one line
  const keep = [], hold = h => `\u0001${keep.push(h) - 1}\u0002`;
  s = String(s).replace(/[\u0001\u0002]/g, "").replace(/(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)/g, (_, q, c) => hold(`<code>${esc(c.trim() || c)}</code>`));
  s = esc(s).replace(/\[([^\]\n]+)\]\((https?:\/\/(?:[^\s()]|\([^\s()]*\))+)(?:\s+&quot;[^)]*?&quot;)?\)/g, (_, t, u) => hold(`<a href="${u}" target="_blank" rel="noopener noreferrer">`) + t + hold("</a>")).replace(/(^|[\s(])(https?:\/\/[^\s<]*[^\s<.,;:!?)&])/g, (_, a, u) => a + hold(`<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`));
  s = s.replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, "<b>$1</b>").replace(/(^|[^\w])__(?=\S)([\s\S]*?\S)__(?!\w)/g, "$1<b>$2</b>").replace(/(^|[^*\w])\*(?=[^\s*])([^*\n]*?[^\s*])\*(?![*\w])/g, "$1<em>$2</em>").replace(/(^|[^\w])_(?=[^\s_])([^_\n]*?[^\s_])_(?!\w)/g, "$1<em>$2</em>").replace(/~~(?=\S)([\s\S]*?\S)~~/g, "<s>$1</s>");
  for (let i = 0; i < 3 && /\u0001/.test(s); i++) s = s.replace(/\u0001(\d+)\u0002/g, (_, n) => keep[n] ?? ""); return s;
}
const codeBox = (src, lang) => { const run = /^(html|svg)$/i.test(lang) || (!lang && /^\s*<(!doctype|html)/i.test(src)); return `<div class="cb"><div class="cbh"><span>${esc(lang || "code")}</span>${run ? '<button type="button" data-ai="run">Run</button>' : ""}<button type="button" data-ai="code">Copy</button></div><pre><code>${hiCode(src, lang)}</code></pre></div>`; };
function mdBlocks(lines, deep = 0) {
  let out = "", i = 0, m; const LI = /^(\s*)([-*+•]|\d{1,4}[.)])\s+(.*)$/, cells = l => l.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map(c => c.replace(/\\\|/g, "|").trim());
  const starts = l => /^\s*(```|~~~)/.test(l) || /^#{1,6}\s/.test(l) || /^\s*([-*_])(\s*\1){2,}\s*$/.test(l) || /^\s*>/.test(l) || LI.test(l);
  while (i < lines.length) {
    const l = lines[i]; if (!l.trim()) { i++; continue; }
    if (m = /^(\s*)(`{3,}|~{3,})\s*([\w+#.-]*).*$/.exec(l)) { const body = [], pad = m[1].length, end = new RegExp("^\\s*" + m[2][0] + "{" + m[2].length + ",}\\s*$"); i++; while (i < lines.length && !end.test(lines[i])) body.push(lines[i++].replace(new RegExp("^\\s{0," + pad + "}"), "")); i++; out += codeBox(body.join("\n"), m[3]); continue; }
    if (m = /^(#{1,6})\s+(.*?)\s*#*$/.exec(l)) { const h = Math.min(6, m[1].length + 2); out += `<h${h}>${mdLine(m[2])}</h${h}>`; i++; continue; }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { out += "<hr>"; i++; continue; }
    if (/^\s*>/.test(l) && deep < 6) { const q = []; while (i < lines.length && /^\s*>/.test(lines[i])) q.push(lines[i++].replace(/^\s*> ?/, "")); out += `<blockquote>${mdBlocks(q, deep + 1)}</blockquote>`; continue; }
    if (l.includes("|") && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(lines[i + 1] || "") && lines[i + 1].includes("|")) {
      const head = cells(l), al = cells(lines[i + 1]).map(c => /^:.*:$/.test(c) ? "center" : /:$/.test(c) ? "right" : ""), td = (t, c, k) => `<${t}${al[k] ? ` style="text-align:${al[k]}"` : ""}>${mdLine(c ?? "")}</${t}>`; i += 2; let rows = "";
      while (i < lines.length && lines[i].includes("|") && lines[i].trim()) { const c = cells(lines[i++]); rows += `<tr>${head.map((_, k) => td("td", c[k], k)).join("")}</tr>`; }
      out += `<div class="tbw"><table><thead><tr>${head.map((c, k) => td("th", c, k)).join("")}</tr></thead><tbody>${rows}</tbody></table></div>`; continue;
    }
    if ((m = LI.exec(l)) && deep < 6) {
      const ind = m[1].length, num = /\d/.test(m[2]), items = [], from = parseInt(m[2]) || 1;
      while (i < lines.length) {
        const n = LI.exec(lines[i]); if (n && n[1].length <= ind + 1 && n[1].length >= ind) { if (/\d/.test(n[2]) !== num) break; items.push([n[3]]); i++; }
        else if (!lines[i].trim()) { const nx = lines[i + 1] || "", k = LI.exec(nx); if ((k && k[1].length >= ind && (k[1].length > ind + 1 || /\d/.test(k[2]) === num)) || /^\s{2,}\S/.test(nx) && nx.search(/\S/) > ind) { items.at(-1).push(""); i++; } else break; }
        else if (lines[i].search(/\S/) > ind || !starts(lines[i])) items.at(-1).push(lines[i++].replace(new RegExp("^\\s{0," + (ind + (num ? 3 : 2)) + "}"), "")); else break;
      }
      const t = num ? "ol" : "ul"; out += `<${t}${num && from !== 1 ? ` start="${from}"` : ""}>${items.map(it => { const c = /^\[([ xX])\]\s+/.exec(it[0]); if (c) it[0] = (c[1] === " " ? "☐ " : "☑ ") + it[0].slice(c[0].length); const b = mdBlocks(it, deep + 1); return `<li>${b.replace(/^<p>([\s\S]*?)<\/p>/, "$1")}</li>`; }).join("")}</${t}>`; continue;
    }
    const p = [l]; i++; while (i < lines.length && lines[i].trim() && !starts(lines[i]) && !(lines[i].includes("|") && /^\s*\|?\s*:?-+:?\s*\|/.test(lines[i + 1] || ""))) p.push(lines[i++]); out += `<p>${p.map(x => mdLine(x.trim())).join("<br>")}</p>`;
  } return out;
}
const md = t => `<div class="mdx">${mdBlocks(String(t ?? "").replace(/\r\n?/g, "\n").replace(/\t/g, "    ").split("\n"))}</div>`;

/* ---- saved chats: only in this browser, one list per account, without the pictures ---- */
let AICHAT = "", AILIVE = null, AICTL = null, AIPIC = null, aiWho = null;
const aiUser = () => ME ? ME.username : "", aiChats = () => { const l = LS.get("aichats", {})[aiUser()]; return Array.isArray(l) ? l : []; };
function aiKeep(list) { const all = LS.get("aichats", {}); while (list.length > 30 || (list.length > 1 && JSON.stringify(list).length > 1.2e6)) list.pop(); if (list.length) all[aiUser()] = list; else delete all[aiUser()]; LS.set("aichats", all); }
function aiSave(H, id) { const first = H.find(m => m.role === "user"); if (!first) return; aiKeep([{ id, at: Date.now(), t: first.text.replace(/\s+/g, " ").slice(0, 60), m: H.slice(-60).map(m => ({ role: m.role, text: m.text, ...(m.label ? { label: m.label } : {}), ...(m.noticed ? { noticed: true } : {}) })) }, ...aiChats().filter(c => c.id !== id)]); }
function aiNew() { if (AICTL) AICTL.abort(); aiHist = []; AICHAT = ""; aiDraw(); const q = $("#ai"); if (q) q.focus(); }
function aiOpenChat(id) { const c = aiChats().find(x => x.id === id); if (!c) return; if (AICTL) AICTL.abort(); aiHist = c.m.map(m => ({ ...m })); AICHAT = id; aiDraw(); }
addEventListener("oslook", () => { if (aiWho !== null && aiWho !== aiUser()) { if (AICTL) AICTL.abort(); aiHist = []; AICHAT = ""; aiDraw(); } aiWho = aiUser(); }); // someone else signed in: they start with an empty chat

/* ---- asking ---- */
async function aiStream(body, signal, onText) { // the answer arrives in pieces; see "b.stream" in ai.js on the server
  const h = { "content-type": "application/json", "x-device": DEV }; if (AUTH.tok) h.authorization = "Bearer " + AUTH.tok;
  const r = await fetch("/api/ai/chat", { method: "POST", headers: h, signal, body: JSON.stringify({ ...body, stream: true }) });
  if (!r.ok || !/ndjson/.test(r.headers.get("content-type") || "")) { const d = await r.json().catch(() => ({})); if (!r.ok) { if (d.banned) showBan(d.reason, d.until); throw Object.assign(new Error(d.error || "Server error " + r.status), { status: r.status, limit: !!d.limit }); } return d; }
  const rd = r.body.getReader(), dec = new TextDecoder(); let buf = "", text = "", done = null;
  try { for (;;) { const { value, done: end } = await rd.read(); if (end) break; buf += dec.decode(value, { stream: true }); const l = buf.split("\n"); buf = l.pop(); for (const x of l) { if (!x) continue; const j = JSON.parse(x); if (j.done) done = j.done; else { text += j.t; onText(text); } } } }
  catch (e) { if (signal && signal.aborted || !text) throw e; }
  if (done) return done; if (text) return { text, cut: "lost" }; throw new Error("The connection dropped. Try again.");
}
async function chat(text, img, o = {}) {
  const H = aiHist, sh = (await aiShared()).shared, p = aiCfg.p, key = aiCfg.keys[p], model = aiCfg.models[p] || PROV[p].model;
  if (sh && !AUTH.tok) throw new Error("Sign in to a RatOS account (Account app) to use the Assistant.");
  if (!sh && !key && p !== "custom") throw new Error("Add your API key first: open the Assistant app and tap the gear."); if (!sh && !model) throw new Error("Enter a model name in the Assistant settings.");
  const msg = o.again ? H.at(-1) : { role: "user", text: text || (o.pic ? "What is in this picture?" : "Help me with what's on my screen."), img, pic: !!o.pic }; if (!o.again) { H.forEach(m => m.img = null); H.push(msg); }
  const id = AICHAT = AICHAT || Date.now().toString(36); let sofar = ""; const on = t => { sofar = t; if (o.onText) o.onText(t); };
  const add = a => { H.push({ role: "assistant", text: a.text, label: a.label, switched: a.switched, cut: a.cut }); LASTAI = a; if (H === aiHist || aiChats().some(c => c.id === id)) aiSave(H, id); return a.text; };
  try {
    return add(sh ? await aiStream({ messages: H.slice(-20).map(m => ({ role: m.role, text: m.text, img: m.img || undefined })), model: aiSelId(), voice: !!o.voice, style: aiSty(), pic: !!(img && o.pic) }, o.signal, on)
      : await askAny(model, H.slice(-20), !!img, [aiNote(), noteFor(img, false, o.voice)].filter(Boolean).join("\n\n"), o.signal));
  } catch (e) {
    if (o.signal && o.signal.aborted) { if (sofar) return add({ text: sofar, cut: "stop" }); e = new Error("Stopped."); e.stopped = true; }
    const i = H.indexOf(msg); if (i >= 0 && !o.again) H.splice(i, 1); throw e;
  }
}
const WORDS = ["Pondering", "Sniffing around", "Nibbling on it", "Percolating", "Following crumbs", "Noodling", "Gnawing through it", "Connecting dots", "Scurrying", "Simmering", "Checking the maze", "Putting it together"];
/* what you see until the first word arrives */
function aiThink(L) {
  const s = aiSty(), t0 = Date.now(); let n = Math.random() * WORDS.length | 0, k = 0; const calm = aiCalm();
  const html = () => { const w = WORDS[n % WORDS.length]; return s === "code" ? `<span class="cth"><i>✻</i> <em>${w}…</em> <small>(0s · esc to stop)</small></span>` : s === "chatgpt" ? `<span class="gth"><i></i><em class="shim">Thinking</em></span>` : s === "gemini" ? `<span class="mth"><span class="bars"><i></i><i></i><i></i></span></span>` : `<span class="typer">${TYPER(78)}<em class="shim">${w}…</em></span>`; };
  const put = () => { if (L.box) { L.box.innerHTML = html(); L.box.parentNode.classList.add("busy"); L.seen = L.box; } }; put();
  const t = setInterval(() => {
    if (L.box !== L.seen) put(); const b = L.box; if (!b || !b.isConnected) return; k++; const swap = k % 22 === 0; if (swap) n++;
    if (s === "code") { const i = b.querySelector(".cth i"), sm = b.querySelector(".cth small"); if (!i) return; if (!calm) i.textContent = "·✢✳✶✻✽✻✶✳✢"[k % 10]; sm.textContent = `(${Math.round((Date.now() - t0) / 1000)}s · esc to stop)`; }
    const em = b.querySelector("em"); if (swap && em && s !== "chatgpt") em.textContent = WORDS[n % WORDS.length] + "…"; if (s === "chatgpt" && k === 45 && em) em.textContent = "Still working on it";
  }, 120);
  return () => { clearInterval(t); if (L.box) { L.box.parentNode.classList.remove("busy"); if (L.box.querySelector(".cth,.gth,.mth,.typer")) L.box.innerHTML = ""; } };
}
/* writes the text out smoothly, however lumpy it arrives */
function aiReveal(L) {
  let goal = "", n = 0, t = 0, fin = null;
  const paint = () => { const b = L.box; if (!b || !b.isConnected) return; const c = $("#ac"), near = c && c.scrollHeight - c.scrollTop - c.clientHeight < 90; b.classList.add("live"); b.innerHTML = md(goal.slice(0, n)); if (near) c.scrollTop = 1e9; };
  const step = () => {
    t = 0; const left = goal.length - n; if (document.hidden || aiCalm()) n = goal.length; else if (left > 0) n = Math.min(goal.length, n + Math.max(fin ? 8 : 2, Math.ceil(left / 12))); if (/[\ud800-\udbff]/.test(goal[n - 1] || "")) n = Math.min(goal.length, n + 1);
    if (left > 0) paint(); if (n >= goal.length) { if (fin) fin(); return; } t = setTimeout(step, 33);
  };
  return { set(x) { goal = x; if (!t) step(); }, end(x) { return new Promise(ok => { goal = x; fin = ok; clearTimeout(t); step(); }); } };
}
const aiActs = m => `<div class="acts"><button type="button" data-ai="copy">Copy</button><button type="button" class="ag" data-ai="again">Try again</button>${m && m.cut ? `<button type="button" class="ag" data-ai="more">Continue</button><span>${{ length: "The answer was too long and stops here.", lost: "The connection dropped halfway.", stop: "You stopped this answer." }[m.cut] || ""}</span>` : ""}</div>`;
/* one way in for typed, spoken and floating-panel questions: attaches your picture, or the screen when you're sharing, and keeps the same chat history */
async function sendAI(t, o = {}) {
  if (AIBUSY) throw new Error("Still answering your last question."); AIBUSY = true; if (WATCH.ctl) WATCH.ctl.abort();
  const ctl = AICTL = new AbortController(), L = AILIVE = { box: null }; let quit = () => {}; aiBusy();
  try {
    let img = null, pic = false; if (o.again) { const u = aiHist.at(-1); img = u.img; pic = !!u.pic; } else if (AIPIC && !o.voice) { img = AIPIC; pic = true; AIPIC = null; aiPicUI(); } else img = await frame();
    if (!o.again) addM("user", t || (pic ? "" : "(screen)"), img); const m = addM("assistant", ""); L.box = m && m.querySelector(".ab"); quit = aiThink(L); { const c = $("#ac"); if (c) c.scrollTop = 1e9; }
    const rv = aiReveal(L), r = await chat(t, img, { ...o, pic, signal: ctl.signal, onText: x => { quit(); rv.set(x); if (o.onText) o.onText(x); } }), a = LASTAI, v = viaOf(a); quit(); await rv.end(r);
    if (L.box) { L.box.classList.remove("live"); L.box.innerHTML = md(r) + v + aiActs(a); L.box.parentNode._t = r; } if (o.voice && !aiSeen()) aiToast(r); return { r, v };
  } catch (e) { quit(); if (L.box) { L.box.classList.remove("live"); L.box.innerHTML = `<span class="aerr${e.stopped ? " st" : ""}">${e.stopped ? "" : "Error: "}${esc(e.message)}</span>`; } else if (o.voice) aiToast("Error: " + e.message); throw e; }
  finally { AIBUSY = false; if (AICTL === ctl) AICTL = null; if (AILIVE === L) AILIVE = null; aiBusy(); const c = $("#ac"); if (c && c.scrollHeight - c.scrollTop - c.clientHeight < 160) c.scrollTop = 1e9; }
}

/* ---- drawing the chat ---- */
function addM(role, text, img, pre, post) {
  const c = $("#ac"); if (!c) return; const w = c.closest(".cl"), comp = w.querySelector(".comp"), was = w.classList.contains("fresh") ? comp.getBoundingClientRect().top : null;
  const e = c.querySelector(".empty"); if (e && aiSty() !== "code") e.remove(); w.classList.remove("fresh"); const d = document.createElement("div"); d.className = "cm " + (role === "user" ? "u" : "a"); d._t = text;
  d.innerHTML = role === "user" ? (img ? `<img src="${esc(img)}" alt="Attached picture">` : "") + esc(text) : `<span class="sl">${aiLogo(20)}</span><div class="ab">${pre || ""}${text ? md(text) : ""}${post || ""}</div>`; c.appendChild(d); c.scrollTop = 1e9;
  if (was !== null && !aiCalm() && aiSty() !== "code") { const dy = was - comp.getBoundingClientRect().top; if (dy) comp.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], { duration: 420, easing: "cubic-bezier(.2,.8,.2,1)" }); } return d;
}
const aiHour = () => { const h = new Date().getHours(); return h < 5 ? "Up late" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"; };
function aiHello() {
  const s = aiSty(), who = aiUser(), nm = who ? ", " + esc(who) : "", xmas = new Date().getMonth() === 11;
  if (s === "code") { const l = aiChats().slice(0, 3); return `<div class="empty"><div class="wbox"><b class="wt">RatOS Code</b><div class="wl"><p>Welcome back${who ? " " + esc(who) : ""}!</p>${TYPER(96)}<small class="wm"></small><small>~/ratos</small></div><div class="wr"><b>Tips for getting started</b><p>Ask for a game or a page, then press Run</p><p>Type / to see the commands</p><hr><b>Recent chats</b>${l.map(c => `<p><button type="button" data-chat="${esc(c.id)}">${esc(c.t)}</button></p>`).join("") || "<p>No recent chats</p>"}</div></div></div>`; }
  if (s === "chatgpt") return `<div class="empty"><h2>What can I help with?</h2></div>`;
  if (s === "gemini") return `<div class="empty"><h2><span class="gg">Hello${nm}</span></h2><p>Where should we start?</p></div>`;
  return `<div class="empty"><h2>${SPARK(38, "#d97757")}<span>${xmas ? "Warm wishes" : aiHour()}${nm}</span></h2></div>`;
}
const CHIPS = [["Make a game", "Make a small, polished browser game about a rat collecting cheese, in one HTML file."], ["Explain something", "Explain in simple words: "], ["Help me write", "Help me write "], ["Quiz me", "Quiz me with 5 questions, one at a time, about "], ["Fix my code", "Find and fix the bug in this code:\n"]];
function aiDraw() {
  const c = $("#ac"); if (!c) return; const w = c.closest(".cl"), s = aiSty(); w.dataset.sty = s; c.innerHTML = ""; w.classList.toggle("fresh", !aiHist.length && !AILIVE);
  w.querySelector("#alogo").innerHTML = aiLogo(20); w.querySelector("#asty span").textContent = AISTY[s].n + " style"; $("#ai").placeholder = { claude: "How can I help you today?", code: 'Try "make a snake game"', chatgpt: "Ask anything", gemini: "Ask the Assistant" }[s];
  w.querySelector(".afoot").innerHTML = s === "code" ? '<span class="hint0">/ for commands · shift + enter for a new line</span>' : CHIPS.map(([n], i) => `<button type="button" data-chip="${i}">${n}</button>`).join("");
  const fr = w.classList.contains("fresh"); if (fr || s === "code") c.innerHTML = aiHello(); if (!fr) { aiHist.forEach(m => { const d = addM(m.role, m.text, m.img, m.noticed ? '<span class="ntc">Noticed on your screen</span>\n' : "", m.role === "assistant" ? viaOf(m) + (m.noticed ? "" : aiActs(m)) : ""); d.classList.add("old"); }); if (AILIVE) { const m = addM("assistant", ""); AILIVE.box = m.querySelector(".ab"); } }
  aiModelName(); aiSnow(w, s === "claude");
}
function aiModelName() { const e = document.querySelector("#ac .wm"), m = (AIST.models || []).find(x => x.id === aiSelId()); if (e) e.textContent = m ? m.label : aiCfg.models[aiCfg.p] || PROV[aiCfg.p].model || "no model yet"; }
let aiFlakes = null;
function aiSnow(w, on) { if (aiFlakes && (!on || aiFlakes.w !== w)) { aiFlakes.stop(); aiFlakes = null; } if (on && !aiFlakes) need("/shell/snow.js").then(() => { if (!aiFlakes && w.isConnected && aiSty() === "claude") aiFlakes = snowScene(w); }).catch(() => {}); }
function aiBusy() { const b = $("#as"); if (!b) return; b.classList.toggle("stop", AIBUSY); b.innerHTML = AIBUSY ? '<i></i>' : "&#8593;"; b.title = AIBUSY ? "Stop" : "Send"; b.setAttribute("aria-label", b.title); }
function aiPicUI() { const e = $("#apic"); if (e) { e.hidden = !AIPIC; e.innerHTML = AIPIC ? `<img src="${esc(AIPIC)}" alt="Picture to send"><button type="button" aria-label="Remove the picture">${aiIcon(AIC.x)}</button>` : ""; } }
async function aiPicFile(f) {
  try { if (!f || !/^image\//.test(f.type)) throw 0; const im = await createImageBitmap(f), k = Math.min(1, 1600 / Math.max(im.width, im.height)), c = document.createElement("canvas"); c.width = Math.max(1, Math.round(im.width * k)); c.height = Math.max(1, Math.round(im.height * k)); const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height); AIPIC = picOf(c, .85); aiPicUI(); const q = $("#ai"); if (q) q.focus(); }
  catch (_) { const t = $("#ast"); if (t) t.textContent = "That file isn't a picture this browser can read"; }
}
function setAiStyle(s) { if (!Object.hasOwn(AISTY, s)) return; LS.set("aistyle", s); aiDraw(); const w = $("#ac")?.closest(".cl"); if (w && !aiCalm()) w.animate([{ opacity: .25 }, { opacity: 1 }], 320); }

/* ---- slash commands (Claude Code look) ---- */
const aiSay = (h, q) => { if (q) addM("user", q); const d = addM("assistant", "", null, h); return d; };
const SLASH = {
  help: ["Show the commands", q => aiSay(`<div class="mdx"><p>Commands</p><ul>${Object.entries(SLASH).map(([k, v]) => `<li><b>/${k}</b> ${v[0]}</li>`).join("")}</ul></div>`, q)],
  clear: ["Start a new chat", () => aiNew()],
  chats: ["Open an earlier chat", () => aiPanel(true)],
  model: ["Show or switch the model: /model name", (q, a) => { const ms = AIST.models || []; if (!ms.length) return aiSay("Using your own API key. The gear at the top changes the model.", q); const m = a && ms.find(x => x.label.toLowerCase().includes(a.toLowerCase())); if (m) { LS.set("aimodel", m.id); const s = $("#amodel"); if (s) s.value = m.id; } aiSay((a && !m ? `No model called "${esc(a)}". ` : "") + ms.map(x => (x.id === aiSelId() ? "● " : "○ ") + esc(x.label)).join("<br>"), q); }],
  style: ["Change the look: /style claude, chatgpt, gemini or code", (q, a) => Object.hasOwn(AISTY, a) ? setAiStyle(a) : aiSay("Pick one: " + Object.keys(AISTY).join(", "), q)],
  copy: ["Copy the last answer", async q => { const m = aiHist.filter(x => x.role === "assistant").at(-1); aiSay(m && await aiCopy(m.text) ? "Copied." : "There is nothing to copy yet.", q); }],
  santa: ["Call Santa", q => { aiSay("Listen for the bells…", q); santaFly(true); }],
};
function runSlash(t) { const m = /^\/([a-z]+)(?:\s+(.*))?$/i.exec(t); if (!m) return false; const c = Object.hasOwn(SLASH, m[1].toLowerCase()) && SLASH[m[1].toLowerCase()]; if (c) c[1](t, (m[2] || "").trim()); else aiSay(`Unknown command: /${esc(m[1])}. Type /help to see them all.`, t); return true; }
function slashMenu(v) { const e = $("#aslash"); if (!e) return; const l = aiSty() === "code" && /^\/[a-z]*$/i.test(v) ? Object.entries(SLASH).filter(([k]) => k.startsWith(v.slice(1).toLowerCase())) : []; e.hidden = !l.length; e.innerHTML = l.map(([k, d], i) => `<button type="button" data-sl="${k}" class="${i ? "" : "on"}"><b>/${k}</b><span>${esc(d[0])}</span></button>`).join(""); }
async function aiCopy(t) { try { await navigator.clipboard.writeText(t); return true; } catch (_) { const a = document.createElement("textarea"); a.value = t; a.style.cssText = "position:fixed;opacity:0"; document.body.append(a); a.select(); let ok = false; try { ok = document.execCommand("copy"); } catch (_) {} a.remove(); return ok; } }
function aiPanel(open) {
  const e = $("#ahp"); if (!e) return; e.hidden = open === undefined ? !e.hidden : !open; if (e.hidden) return; const l = aiChats();
  e.innerHTML = `<div class="ahh"><b>Chats</b><button type="button" data-hx="close" aria-label="Close">${aiIcon(AIC.x)}</button></div><button type="button" class="ahn" data-hx="new">${aiIcon(AIC.add)} New chat</button><div class="ahl">${l.map(c => `<div class="ahr${c.id === AICHAT ? " on" : ""}"><button type="button" data-chat="${esc(c.id)}"><span>${esc(c.t)}</span><small>${esc(new Date(c.at).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }))}</small></button><button type="button" data-del="${esc(c.id)}" aria-label="Delete this chat">${aiIcon(AIC.x)}</button></div>`).join("") || "<p>Your chats show up here.</p>"}</div><p>Kept in this browser only.</p>`;
}

function openAI() {
  openWin("ai", "Assistant", 780, 680, b => {
    b.classList.add("cl"); const sel = () => aiCfg.p, save = () => LS.set("ai", aiCfg), P = () => PROV[sel()];
    b.innerHTML = `<canvas class="aflk" aria-hidden="true"></canvas><div class="clh"><button id="ahist" title="Chats" aria-label="Chats">${aiIcon(AIC.chats)}</button><span id="alogo"></span><button id="asty" title="Change the look" aria-haspopup="true"><b>Assistant</b><span></span>${aiIcon(AIC.down)}</button><i class="sp0"></i><select id="amodel" hidden title="Choose the AI model" aria-label="AI model"></select><button id="acl" title="New chat" aria-label="New chat">${aiIcon(AIC.add)}</button><button id="cg" title="Settings" aria-label="Settings">${aiIcon(AIC.gear)}</button></div>
  <div id="asm" hidden role="menu">${Object.entries(AISTY).map(([k, v]) => `<button type="button" role="menuitem" data-s="${k}"><span class="pv ${k}">${k === "code" ? "<i>&gt; _</i>" : aiLogo(22, k)}<u></u></span><b>${v.n} style</b><small>${v.about}</small></button>`).join("")}<p>The look changes the design and the tone. The model you pick still gives the answers.</p></div>
  <div id="ahp" hidden></div>
  <div id="cset" hidden><div id="mgr" hidden></div><div id="mine"><select id="ap">${Object.entries(PROV).map(([k, v]) => `<option value="${k}">${v.n}</option>`).join("")}</select><input id="am" placeholder="Model"><input id="ak" type="password" placeholder="API key"><input id="ab" placeholder="Base URL"><div class="note" id="anote"></div></div></div>
  <div class="shv" id="shv" hidden><div class="shp0" title="Drag over anything you want to cover. Click a black box to remove it."><video muted playsinline></video></div><div class="shc"><b>Sharing your screen</b>${CTL()}<div class="wst" aria-live="polite"></div><div class="wct"><button type="button" class="stshr">Stop Sharing</button></div><span class="note">Drag on the picture to black out private parts.</span></div></div>
  <div class="chat" id="ac"></div>
  <div class="comp"><div id="aslash" hidden></div><div id="apic" hidden></div><div class="cin"><textarea id="ai" rows="1" aria-label="Message"></textarea></div><div class="crow"><button id="aatt" type="button" title="Add a picture" aria-label="Add a picture">${aiIcon(AIC.clip)}</button><input id="aaf" type="file" accept="image/*" hidden><button class="shbtn" id="ash"></button><button class="micb" id="amic" type="button"></button><span class="note" id="ast"></span><button class="go" id="as"></button></div></div><div class="afoot"></div>`;
    const fill = () => { $("#ap").value = sel(); $("#am").value = aiCfg.models[sel()] || P().model; $("#ak").value = aiCfg.keys[sel()] || ""; $("#ab").hidden = sel() !== "custom" && sel() !== "openai"; $("#ab").value = aiCfg.bases[sel()] || P().base || ""; };
    /* the owner adds models once and saves; everybody else just picks one. Keys never leave the server */
    const owner = !!(ME && ME.role === "owner"), pick = () => { const sel = $("#amodel"); if (!sel) return; const ms = AIST.models || []; sel.hidden = ms.length < 2; sel.innerHTML = ms.map(m => `<option value="${esc(m.id)}">${esc(m.label)}</option>`).join(""); sel.value = aiSelId(); aiModelName(); };
    const shared = async () => { const s = await aiShared(); if (!b.isConnected) return; pick();
      $("#cg").hidden = s.shared && !owner; if (!owner) { if (s.shared) $("#cset").hidden = true; return; }
      $("#mine").hidden = true; $("#mgr").hidden = false; buildMgr(s, shared); };
    $("#amodel").onchange = e => { LS.set("aimodel", e.target.value); aiModelName(); };
    shared();
    bindCtl(b); b.querySelector(".stshr").onclick = stopShare;
    { const x = b.querySelector(".shp0"), at = e => { const r = x.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))]; }; let s = null;
      x.onpointerdown = e => { e.preventDefault(); x.setPointerCapture(e.pointerId); s = at(e); };
      x.onpointerup = e => { if (!s) return; const z = at(e), h = { x: Math.min(s[0], z[0]), y: Math.min(s[1], z[1]), w: Math.abs(s[0] - z[0]), h: Math.abs(s[1] - z[1]) }; s = null; if (h.w < .01 && h.h < .01) { const i = CAP.hides.findIndex(q => z[0] >= q.x && z[0] <= q.x + q.w && z[1] >= q.y && z[1] <= q.y + q.h); if (i >= 0) CAP.hides.splice(i, 1); } else CAP.hides.push(h); shareUI(); }; }
    fill(); shareUI(); $("#cg").onclick = () => $("#cset").hidden = !$("#cset").hidden; $("#ap").onchange = e => { aiCfg.p = e.target.value; save(); fill(); };
    $("#am").oninput = e => { aiCfg.models[sel()] = e.target.value; save(); }; $("#ak").oninput = e => { aiCfg.keys[sel()] = e.target.value.trim(); save(); }; $("#ab").oninput = e => { aiCfg.bases[sel()] = e.target.value.trim(); save(); };
    $("#ash").onclick = toggleShare; $("#acl").onclick = aiNew;
    const q = $("#ai"), size = () => { q.style.height = "auto"; q.style.height = q.scrollHeight + "px"; };
    const send = () => { const t = q.value.trim(); if (AIBUSY || (!t && !stream && !AIPIC)) return; q.value = ""; q.style.height = ""; slashMenu(""); if (VOICE.on) { clearTimeout(VOICE.t); VOICE.text = VOICE.base = ""; } if (aiSty() === "code" && runSlash(t)) return; sendAI(t).catch(() => {}); };
    $("#as").onclick = () => AIBUSY ? AICTL && AICTL.abort() : send(); q.oninput = () => { size(); slashMenu(q.value); };
    q.onkeydown = e => {
      const m = $("#aslash"), on = m.querySelector(".on");
      if (!m.hidden && (e.key === "ArrowDown" || e.key === "ArrowUp")) { e.preventDefault(); const l = [...m.children], n = l[(l.indexOf(on) + (e.key === "ArrowDown" ? 1 : l.length - 1)) % l.length]; on.classList.remove("on"); n.classList.add("on"); n.scrollIntoView({ block: "nearest" }); return; }
      if (!m.hidden && (e.key === "Tab" || e.key === "Enter" && !e.shiftKey)) { e.preventDefault(); q.value = "/" + on.dataset.sl; if (e.key === "Tab") { q.value += " "; slashMenu(q.value); } else send(); return; }
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
    };
    q.onpaste = e => { const f = [...(e.clipboardData?.files || [])].find(f => /^image\//.test(f.type)); if (f) { e.preventDefault(); aiPicFile(f); } };
    b.addEventListener("dragover", e => { if ([...e.dataTransfer.types].includes("Files")) { e.preventDefault(); e.stopPropagation(); } }); b.addEventListener("drop", e => { const f = e.dataTransfer.files[0]; if (f) { e.preventDefault(); e.stopPropagation(); aiPicFile(f); } });
    $("#aatt").onclick = () => $("#aaf").click(); $("#aaf").onchange = e => { aiPicFile(e.target.files[0]); e.target.value = ""; }; $("#apic").onclick = e => { if (e.target.closest("button")) { AIPIC = null; aiPicUI(); } };
    $("#ahist").onclick = () => aiPanel(); $("#asty").onclick = () => { const m = $("#asm"); m.hidden = !m.hidden; m.querySelectorAll("[data-s]").forEach(x => x.classList.toggle("on", x.dataset.s === aiSty())); };
    b.addEventListener("keydown", e => { if (e.key !== "Escape") return; if (!$("#asm").hidden || !$("#ahp").hidden || !$("#aslash").hidden) { $("#asm").hidden = $("#ahp").hidden = $("#aslash").hidden = true; q.focus(); } else if (AIBUSY && AICTL) AICTL.abort(); });
    b.addEventListener("click", async e => {
      const t = e.target; if (!t.closest("#asm,#asty")) $("#asm").hidden = true; const c = t.closest("[data-chat],[data-del],[data-hx],[data-s],[data-chip],[data-sl],[data-ai]"); if (!c) { if (!t.closest("#ahp,#ahist")) $("#ahp").hidden = true; return; } const d = c.dataset;
      if (d.s) { $("#asm").hidden = true; setAiStyle(d.s); q.focus(); } else if (d.chat) { aiPanel(false); aiOpenChat(d.chat); } else if (d.del) { aiKeep(aiChats().filter(x => x.id !== d.del)); if (d.del === AICHAT) aiNew(); aiPanel(true); } else if (d.hx) { aiPanel(false); if (d.hx === "new") aiNew(); }
      else if (d.chip) { q.value = CHIPS[d.chip][1]; size(); q.focus(); q.selectionStart = q.value.length; } else if (d.sl) { q.value = "/" + d.sl; send(); }
      else if (d.ai === "copy" || d.ai === "code") { const ok = await aiCopy(d.ai === "code" ? c.closest(".cb").querySelector("code").textContent : c.closest(".cm")._t); c.textContent = ok ? "Copied" : "Couldn't copy"; setTimeout(() => c.textContent = "Copy", 1400); }
      else if (d.ai === "run") { closeW("play:Preview"); playGame("Preview", c.closest(".cb").querySelector("code").textContent); }
      else if (d.ai === "more" && !AIBUSY) sendAI("Continue exactly where you stopped.").catch(() => {});
      else if (d.ai === "again" && !AIBUSY) { const i = aiHist.findLastIndex(m => m.role === "user"); if (i < 0) return; aiHist.length = i + 1; const u = aiHist[i]; aiDraw(); sendAI(u.text, { again: true }).catch(() => {}); }
    });
    aiBusy(); aiPicUI(); aiDraw(); setTimeout(() => { if (matchMedia("(pointer:fine)").matches) q.focus(); }, 60);
  });
}
