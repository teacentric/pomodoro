/**
 * Notes relay: the pomodoro «Передати» panel sends a short note here, and this script
 * adds it as a row to a Notion database. A browser can't call the Notion API directly
 * (Notion blocks cross-site requests), so this small Google Apps Script web app sits between them.
 *
 * Script properties (Project Settings → Script properties):
 *   SECRET        any long random string; the panel sends it with every request
 *   NOTES_TOKEN   Notion integration secret for the main workspace
 *   NOTES_DB      ID of the «Нотатки» database (from its link)
 *   WORLD_TOKEN   (optional) Notion integration secret for the world workspace
 *   WORLD_DB      (optional) ID of the world notebook database
 *
 * Deploy → New deployment → Web app: Execute as «Me», Who has access «Anyone».
 * Without the SECRET nobody else can write or read anything.
 */
const NOTION_VERSION = "2022-06-28";

function doPost(e) {
  let req = {};
  try { req = JSON.parse((e && e.postData && e.postData.contents) || "{}"); } catch (err) { return out_({ ok: false, error: "bad json" }); }
  const p = PropertiesService.getScriptProperties().getProperties();
  if (!p.SECRET || req.key !== p.SECRET) return out_({ ok: false, error: "wrong key" });
  try {
    if (req.action === "ping") return out_({ ok: true, notes: !!(p.NOTES_TOKEN && p.NOTES_DB), world: !!(p.WORLD_TOKEN && p.WORLD_DB) });
    const t = target_(p, req.target);
    if (req.action === "recent") return out_({ ok: true, items: recent_(t, Math.min(Number(req.limit) || 15, 50)) });
    if (req.action === "add") return out_(add_(t, String(req.text || ""), req.id));
    return out_({ ok: false, error: "unknown action" });
  } catch (err) {
    return out_({ ok: false, error: String(err && err.message || err) });
  }
}

function target_(p, name) {
  const t = name === "world" ? { token: p.WORLD_TOKEN, db: p.WORLD_DB, name: "world" } : { token: p.NOTES_TOKEN, db: p.NOTES_DB, name: "notes" };
  if (!t.token || !t.db) throw new Error(name === "world" ? "нотатник світу не налаштований" : "нотатник не налаштований");
  const m = t.db.replace(/-/g, "").match(/[0-9a-f]{32}/i);  // accepts a bare ID or a whole Notion link
  if (m) t.db = m[0];
  return t;
}

function notion_(t, method, path, body) {
  const r = UrlFetchApp.fetch("https://api.notion.com/v1/" + path, {
    method: method, muteHttpExceptions: true, contentType: "application/json",
    headers: { Authorization: "Bearer " + t.token, "Notion-Version": NOTION_VERSION },
    payload: body ? JSON.stringify(body) : undefined
  });
  const j = JSON.parse(r.getContentText() || "{}");
  if (r.getResponseCode() >= 300) throw new Error(j.message || ("Notion HTTP " + r.getResponseCode()));
  return j;
}

// Property names of the database, cached for 6 hours: which one is the title, and the optional ones we fill.
function schema_(t) {
  const cache = CacheService.getScriptCache(), k = "schema_" + t.db;
  const hit = cache.get(k); if (hit) return JSON.parse(hit);
  const props = notion_(t, "get", "databases/" + t.db).properties || {};
  const s = { title: null, source: null };
  Object.keys(props).forEach(n => {
    if (props[n].type === "title") s.title = n;
    if (n === "Джерело" && props[n].type === "select") s.source = n;
  });
  cache.put(k, JSON.stringify(s), 21600);
  return s;
}

const rt_ = s => [{ type: "text", text: { content: s } }];
function chunks_(s, n) { const a = []; for (let i = 0; i < s.length; i += n) a.push(s.slice(i, i + n)); return a; }

function add_(t, text, id) {
  text = text.trim();
  if (!text) return { ok: false, error: "порожня нотатка" };
  const cache = CacheService.getScriptCache();
  if (id) { const seen = cache.get("id_" + id); if (seen) return { ok: true, url: seen, dup: true }; }
  const s = schema_(t);
  const lines = text.split(/\r?\n/);
  let title = lines[0].trim(), rest = lines.slice(1).join("\n").trim();
  if (title.length > 200) { rest = (title.slice(200) + (rest ? "\n" + rest : "")).trim(); title = title.slice(0, 200) + "…"; }
  const props = {}; props[s.title] = { title: rt_(title) };
  if (s.source) props[s.source] = { select: { name: "Я" } };
  const children = rest ? rest.split(/\n{2,}/).slice(0, 90).map(par => ({
    object: "block", type: "paragraph", paragraph: { rich_text: chunks_(par, 1900).slice(0, 50).map(c => rt_(c)[0]) }
  })) : undefined;
  const page = notion_(t, "post", "pages", { parent: { database_id: t.db }, properties: props, children: children });
  if (id) cache.put("id_" + id, page.url, 21600);
  return { ok: true, url: page.url };
}

function recent_(t, limit) {
  const s = schema_(t);
  const j = notion_(t, "post", "databases/" + t.db + "/query", { page_size: limit, sorts: [{ timestamp: "created_time", direction: "descending" }] });
  return (j.results || []).map(pg => ({
    title: ((pg.properties[s.title] || {}).title || []).map(x => x.plain_text).join(""),
    created: pg.created_time, url: pg.url
  }));
}

function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

// Run once from the editor (▶ testSetup) after filling the properties: adds and lists a test note.
function testSetup() {
  const p = PropertiesService.getScriptProperties().getProperties();
  const t = target_(p, "notes");
  Logger.log(schema_(t));
  Logger.log(add_(t, "Тест скрипта-посередника (можна видалити)"));
  Logger.log(recent_(t, 3));
}
