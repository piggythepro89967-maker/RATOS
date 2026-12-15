// Shared Assistant key: the owner saves it once; it is encrypted on the server and never sent to any browser.
const accounts = require("./accounts");
const BASES = { openai: "https://api.openai.com/v1", openrouter: "https://openrouter.ai/api/v1", custom: "" };
const PROVIDERS = ["openai", "anthropic", "gemini", "openrouter", "custom"];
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

async function ask(cfg, key, h) {
  const b64 = u => u.split(",")[1], p = cfg.provider, model = cfg.model;
  let url, headers = { "content-type": "application/json" }, body;
  if (p === "anthropic") {
    url = "https://api.anthropic.com/v1/messages"; headers["x-api-key"] = key; headers["anthropic-version"] = "2023-06-01";
    body = { model, max_tokens: 2000, messages: h.map(m => ({ role: m.role, content: m.img ? [{ type: "image", source: { type: "base64", media_type: "image/jpeg", data: b64(m.img) } }, { type: "text", text: m.text }] : m.text })) };
  } else if (p === "gemini") {
    url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`; headers["x-goog-api-key"] = key;
    body = { contents: h.map(m => ({ role: m.role === "user" ? "user" : "model", parts: [...(m.img ? [{ inlineData: { mimeType: "image/jpeg", data: b64(m.img) } }] : []), { text: m.text }] })) };
  } else {
    url = (cfg.base || BASES[p]).replace(/\/$/, "") + "/chat/completions"; if (key) headers.authorization = "Bearer " + key;
    body = { model, messages: h.map(m => ({ role: m.role, content: m.img ? [{ type: "image_url", image_url: { url: m.img } }, { type: "text", text: m.text }] : m.text })) };
  }
  const r = await fetch(url, { method: "POST", headers, body: JSON.stringify(body), redirect: "error", signal: AbortSignal.timeout(90000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j.error && j.error.message) || "status " + r.status);
  if (p === "anthropic") return j.content.map(c => c.text || "").join("");
  if (p === "gemini") return j.candidates?.[0]?.content?.parts?.map(x => x.text || "").join("") || "(no reply)";
  return j.choices[0].message.content;
}

async function route(req, res, act) {
  const me = await accounts.session(req), cfg = await accounts.getAI();
  if (act === "status" && req.method === "GET") {
    const ready = !!(cfg && (accounts.unseal(cfg.key) !== null));
    return send(res, 200, { shared: ready, provider: ready ? cfg.provider : null, model: ready ? cfg.model : null, ...(me && me.role === "owner" ? { persistent: accounts.persistent } : {}) });
  }
  if (req.method !== "POST") return send(res, 405, { error: "Use POST" });
  if (!me) return send(res, 401, { error: "Sign in to a RatOS account to use the Assistant" });
  if (act === "config") {
    if (me.role !== "owner") return send(res, 403, { error: "Owner only" });
    const b = await readBody(req);
    if (b.remove) { await accounts.setAI(null); return send(res, 200, { ok: true }); }
    const provider = String(b.provider), model = String(b.model || "").trim().slice(0, 200), key = String(b.key || "").trim().slice(0, 500), base = String(b.base || "").trim().slice(0, 300);
    if (!PROVIDERS.includes(provider) || !model) return send(res, 400, { error: "Pick a provider and a model" });
    if (provider === "custom" && !/^https?:\/\//.test(base)) return send(res, 400, { error: "Enter the base URL" });
    const keep = !key && cfg && cfg.provider === provider && (cfg.base || "") === base; // changing only the model
    if (!key && !keep && provider !== "custom") return send(res, 400, { error: "Enter the API key" });
    await accounts.setAI({ provider, model, base, key: keep ? cfg.key : accounts.seal(key) });
    return send(res, 200, { ok: true });
  }
  if (act === "chat") {
    const key = cfg ? accounts.unseal(cfg.key) : null;
    if (key === null) return send(res, 503, { error: "The owner hasn't saved an API key yet" });
    const h = clean((await readBody(req)).messages);
    if (!h.length) return send(res, 400, { error: "Empty message" });
    if (tooMany(me.key)) return send(res, 429, { error: "Too many messages, try again in a bit" });
    try { return send(res, 200, { text: await ask(cfg, key, h) }); }
    catch (e) {
      const detail = key ? String(e.message).split(key).join("[key]") : String(e.message);
      console.error("assistant:", detail);
      return send(res, 502, { error: me.role === "owner" ? detail : "The AI service returned an error. Tell the owner." });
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
