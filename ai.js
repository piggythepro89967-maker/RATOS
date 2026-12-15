// Shared Assistant models: the owner adds several models (each with its own key) once and saves; everyone signed in can pick from them.
// Keys are encrypted on the server (accounts.seal) and are never sent to any browser, not even the owner's.
const crypto = require("crypto");
const accounts = require("./accounts");
const BASES = { openai: "https://api.openai.com/v1", openrouter: "https://openrouter.ai/api/v1", custom: "" };
const PROVIDERS = ["openai", "anthropic", "gemini", "openrouter", "custom"];
const MAX_MODELS = 20;
const send = (res, code, obj) => { res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store" }); res.end(JSON.stringify(obj)); };
const readBody = req => new Promise((ok, no) => {
  const parts = []; let n = 0;
  req.on("data", c => { n += c.length; if (n > 8e6) { no(new Error("That message is too big")); req.destroy(); } else parts.push(c); });
  req.on("end", () => { try { ok(JSON.parse(Buffer.concat(parts).toString() || "{}")); } catch (_) { no(new Error("bad json")); } });
  req.on("error", no);
});
const used = new Map(); // per account: 20 a minute, 300 a day, to protect the owner's bill
function tooMany(user) {
  const now = Date.now(), a = (used.get(user) || []).filter(t => now - t < 864e5);
  const over = a.length >= 300 || a.filter(t => now - t < 6e4).length >= 20;
  if (!over) a.push(now);
  used.set(user, a); return over;
}
const IMG = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;
const clean = list => (Array.isArray(list) ? list : []).slice(-12).map(m => ({
  role: m && m.role === "assistant" ? "assistant" : "user", text: String((m && m.text) || "").slice(0, 20000), img: m && IMG.test(m.img) ? m.img : null,
}));

// What's saved is { models: [{ id, label, provider, model, base, key (sealed), vision }], def }.
// The old single-key shape { provider, model, base, key } still works: it shows up as one model.
function listOf(cfg) {
  if (cfg && Array.isArray(cfg.models)) return { models: cfg.models, def: cfg.def || (cfg.models[0] || {}).id || "" };
  if (cfg && cfg.provider && cfg.key !== undefined) return { models: [{ id: "m1", label: cfg.model, provider: cfg.provider, model: cfg.model, base: cfg.base || "", key: cfg.key, vision: true }], def: "m1" };
  return { models: [], def: "" };
}
const usable = m => m && PROVIDERS.includes(m.provider) && m.model && accounts.unseal(m.key) !== null;

async function ask(m, key, h) {
  const b64 = u => u.split(",")[1], p = m.provider, model = m.model;
  let url, headers = { "content-type": "application/json" }, body;
  if (p === "anthropic") {
    url = "https://api.anthropic.com/v1/messages"; headers["x-api-key"] = key; headers["anthropic-version"] = "2023-06-01";
    body = { model, max_tokens: 2000, messages: h.map(x => ({ role: x.role, content: x.img ? [{ type: "image", source: { type: "base64", media_type: "image/jpeg", data: b64(x.img) } }, { type: "text", text: x.text }] : x.text })) };
  } else if (p === "gemini") {
    url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`; headers["x-goog-api-key"] = key;
    body = { contents: h.map(x => ({ role: x.role === "user" ? "user" : "model", parts: [...(x.img ? [{ inlineData: { mimeType: "image/jpeg", data: b64(x.img) } }] : []), { text: x.text }] })) };
  } else {
    url = (m.base || BASES[p]).replace(/\/$/, "") + "/chat/completions"; if (key) headers.authorization = "Bearer " + key;
    body = { model, messages: h.map(x => ({ role: x.role, content: x.img ? [{ type: "image_url", image_url: { url: x.img } }, { type: "text", text: x.text }] : x.text })) };
  }
  const r = await fetch(url, { method: "POST", headers, body: JSON.stringify(body), redirect: "error", signal: AbortSignal.timeout(90000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j.error && j.error.message) || "status " + r.status);
  if (p === "anthropic") return j.content.map(c => c.text || "").join("");
  if (p === "gemini") return j.candidates?.[0]?.content?.parts?.map(x => x.text || "").join("") || "(no reply)";
  return j.choices[0].message.content;
}
const scrub = (e, key) => (key ? String(e.message).split(key).join("[key]") : String(e.message));
const baseOf = (provider, base) => (provider === "openai" || provider === "custom" ? String(base || "").trim().slice(0, 300) : "");

async function route(req, res, act) {
  const me = await accounts.session(req), cfg = await accounts.getAI(), { models, def } = listOf(cfg), owner = !!me && me.role === "owner";
  const live = models.filter(usable), defId = live.some(m => m.id === def) ? def : (live[0] || {}).id || null;

  if (act === "status" && req.method === "GET") {
    return send(res, 200, {
      shared: live.length > 0, default: defId,
      models: live.map(m => ({ id: m.id, label: m.label || m.model })), // everyone: just names, no providers, no keys
      ...(owner ? { persistent: accounts.persistent, config: models.map(m => ({ id: m.id, label: m.label, provider: m.provider, model: m.model, base: m.base || "", vision: m.vision !== false, hasKey: accounts.unseal(m.key) !== null })) } : {}),
    });
  }
  if (req.method !== "POST") return send(res, 405, { error: "Use POST" });
  if (!me) return send(res, 401, { error: "Sign in to a RatOS account to use the Assistant" });

  if (act === "config") {
    if (!owner) return send(res, 403, { error: "Owner only" });
    const b = await readBody(req);
    if (b.remove) { await accounts.setAI(null); return send(res, 200, { ok: true }); }
    let inc = b.models;
    if (!Array.isArray(inc) && b.provider) inc = [{ id: models[0] && models[0].id, label: b.model, provider: b.provider, model: b.model, base: b.base, key: b.key, vision: true }]; // old single-model form
    if (!Array.isArray(inc) || !inc.length) return send(res, 400, { error: "Add at least one model" });
    if (inc.length > MAX_MODELS) return send(res, 400, { error: "That's too many models (max " + MAX_MODELS + ")" });
    const old = new Map(models.map(m => [m.id, m])), out = [], seen = new Set();
    for (const r of inc) {
      const provider = String(r.provider), model = String(r.model || "").trim().slice(0, 200), key = String(r.key || "").trim().slice(0, 500), base = baseOf(provider, r.base);
      const label = String(r.label || "").trim().slice(0, 40) || model;
      if (!PROVIDERS.includes(provider) || !model) return send(res, 400, { error: `"${label || "A model"}": pick a provider and enter the model name` });
      if (provider === "custom" && !/^https?:\/\//.test(base)) return send(res, 400, { error: `"${label}": enter the base URL` });
      let id = /^[a-z0-9]{3,12}$/.test(String(r.id || "")) ? String(r.id) : ""; if (!id || seen.has(id)) id = crypto.randomBytes(4).toString("hex"); seen.add(id);
      const before = old.get(id), same = before && before.provider === provider && (before.base || "") === base && accounts.unseal(before.key) !== null;
      let sealed;
      if (key) sealed = accounts.seal(key);
      else if (same) sealed = before.key; // nothing typed: keep the saved key
      else if (provider === "custom") sealed = accounts.seal(""); // local/custom servers often need no key
      else return send(res, 400, { error: `"${label}": enter the API key` });
      out.push({ id, label, provider, model, base, key: sealed, vision: r.vision !== false });
    }
    const wanted = (Number.isInteger(b.defaultIndex) && out[b.defaultIndex]) || out.find(m => m.id === b.default) || out[0];
    await accounts.setAI({ models: out, def: wanted.id });
    return send(res, 200, { ok: true, count: out.length });
  }

  if (act === "test") { // owner: try a model (even before saving) with a tiny question
    if (!owner) return send(res, 403, { error: "Owner only" });
    const r = await readBody(req), provider = String(r.provider), model = String(r.model || "").trim(), base = baseOf(provider, r.base);
    const known = models.find(m => m.id === r.id && m.provider === provider && (m.base || "") === base);
    const key = String(r.key || "").trim() || (known ? accounts.unseal(known.key) : "");
    if (!PROVIDERS.includes(provider) || !model) return send(res, 400, { error: "Pick a provider and enter the model name" });
    if (provider === "custom" && !/^https?:\/\//.test(base)) return send(res, 400, { error: "Enter the base URL" });
    if (!key && provider !== "custom") return send(res, 400, { error: "Enter the API key to test it" });
    try { const text = await ask({ provider, model, base }, key, [{ role: "user", text: "Reply with just the word ok", img: null }]); return send(res, 200, { ok: true, text: String(text).slice(0, 200) }); }
    catch (e) { return send(res, 502, { error: scrub(e, key) }); }
  }

  if (act === "chat") {
    const b = await readBody(req), m = live.find(x => x.id === String(b.model || "")) || live.find(x => x.id === defId);
    if (!m) return send(res, 503, { error: "The owner hasn't added an AI model yet" });
    const key = accounts.unseal(m.key);
    let h = clean(b.messages);
    if (!h.length) return send(res, 400, { error: "Empty message" });
    if (tooMany(me.key)) return send(res, 429, { error: "Too many messages, try again in a bit" });
    if (m.vision === false && h.some(x => x.img)) h = h.map(x => x.img ? { ...x, img: null, text: x.text + "\n(A screenshot was attached, but this model can't see images.)" } : x);
    try { return send(res, 200, { text: await ask(m, key, h), model: m.id }); }
    catch (e) {
      const detail = scrub(e, key);
      console.error("assistant:", detail);
      return send(res, 502, { error: owner ? detail : "The AI service returned an error. Tell the owner." });
    }
  }
  send(res, 404, { error: "Not found" });
}

function handle(req, res) {
  const url = new URL(req.url, "http://x");
  if (!url.pathname.startsWith("/api/ai/")) return false;
  route(req, res, url.pathname.slice(8)).catch(e => { console.error("assistant:", e.message); if (!res.headersSent) send(res, 500, { error: "Assistant server error" }); });
  return true;
}
module.exports = { handle };
