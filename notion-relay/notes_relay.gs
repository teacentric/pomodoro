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
 *   SHEET_ID      (optional) ID of the Personal OS spreadsheet, for the «Витрата» tab:
 *                 manual expenses and income go to its `ledger` tab as source "manual"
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
    if (req.action === "ping") return out_({ ok: true, notes: !!(p.NOTES_TOKEN && p.NOTES_DB), world: !!(p.WORLD_TOKEN && p.WORLD_DB), money: !!p.SHEET_ID });
    if (req.action === "categories") return out_({ ok: true, items: categories_(p) });
    if (req.action === "expense") return out_(expense_(p, req));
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

/* ---------- «Витрата»: one manual row in Personal OS → ledger ----------
   Columns: A id, B date, C source, D amount (minus = expense), E currency, I category, J note,
   N category_final (formula), O Direction, P amount_in, S Type (formula). The ledger is a table whose
   empty rows already hold the N and S formulas, so only the input columns are written. */
function ledger_(p) {
  if (!p.SHEET_ID) throw new Error("таблиця не налаштована (SHEET_ID)");
  const sh = SpreadsheetApp.openById(p.SHEET_ID).getSheetByName("ledger");
  if (!sh) throw new Error("у таблиці немає вкладки ledger");
  return sh;
}

function categories_(p) {
  const sh = SpreadsheetApp.openById(p.SHEET_ID).getSheetByName("category_rules");
  if (!sh) throw new Error("у таблиці немає вкладки category_rules");
  return sh.getRange(2, 1, Math.max(sh.getLastRow() - 1, 1), 2).getValues()
    .filter(r => r[0] && r[0] !== "Uncategorized")
    .map(r => ({ name: String(r[0]), pool: String(r[1] || "") }));
}

function expense_(p, req) {
  const amount = Math.abs(Number(String(req.amount || "").replace(",", ".").replace(/\s/g, "")));
  if (!amount) return { ok: false, error: "сума не вказана" };
  const category = String(req.category || "").trim();
  if (!category) return { ok: false, error: "категорія не вказана" };
  const income = req.direction === "Income";
  const m = String(req.date || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return { ok: false, error: "дата має бути РРРР-ММ-ДД" };
  // a date cell is a day count from 30.12.1899; writing the number avoids any timezone shift
  const serial = (Date.UTC(+m[1], +m[2] - 1, +m[3]) - Date.UTC(1899, 11, 30)) / 86400000;
  const id = "ps" + String(req.id || Utilities.getUuid()).replace(/-/g, "").slice(0, 8);

  const cache = CacheService.getScriptCache();
  if (cache.get("exp_" + id)) return { ok: true, id: id, dup: true };
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const sh = ledger_(p);
    const last = sh.getLastRow();
    const ids = sh.getRange(1, 1, last, 1).getValues();
    let row = ids.findIndex(r => r[0] === id) + 1;
    if (row) {
      // already there: done if complete, otherwise finish a row an earlier failed call started
      if (sh.getRange(row, 15).getValue() !== "") return { ok: true, id: id, dup: true };
    } else {
      row = 1; for (let i = ids.length - 1; i >= 0; i--) if (ids[i][0] !== "") { row = i + 2; break; }
      // the table's date column formats the day number itself (it refuses setNumberFormat)
      sh.getRange(row, 1, 1, 5).setValues([[id, serial, "manual", income ? amount : -amount, "UAH"]]);
    }
    sh.getRange(row, 9, 1, 2).setValues([[category, String(req.note || "").trim()]]);
    sh.getRange(row, 15, 1, 2).setValues([[income ? "Income" : "Expense", amount]]);
    // past the end of the table the formulas are missing: add them like the rows above
    if (!sh.getRange(row, 14).getFormula()) sh.getRange(row, 14).setFormula('=IF(I' + row + '<>"",I' + row + ',H' + row + ')');
    if (!sh.getRange(row, 19).getFormula()) sh.getRange(row, 19).setFormula('=IFERROR(XLOOKUP(N' + row + ',Fin_Cat[Category],Fin_Cat[Budget Pool]),"")');
    SpreadsheetApp.flush();
    cache.put("exp_" + id, "1", 21600);
    return { ok: true, id: id, row: row };
  } finally { lock.releaseLock(); }
}

function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

// Run once from the editor (▶ testExpense) after adding SHEET_ID: lists the categories, writes nothing.
function testExpense() {
  const p = PropertiesService.getScriptProperties().getProperties();
  Logger.log(categories_(p));
  const sh = ledger_(p); Logger.log("ledger rows: " + sh.getLastRow());
}

// Run once from the editor (▶ testSetup) after filling the properties: adds and lists a test note.
function testSetup() {
  const p = PropertiesService.getScriptProperties().getProperties();
  const t = target_(p, "notes");
  Logger.log(schema_(t));
  Logger.log(add_(t, "Тест скрипта-посередника (можна видалити)"));
  Logger.log(recent_(t, 3));
}
