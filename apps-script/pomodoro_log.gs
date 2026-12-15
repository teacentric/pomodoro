/**
 * Фокус-помодоро → Google Таблиця. Записує кожен відрізок роботи рядком у вкладку "pomodoro".
 * Встановлення: Розширення → Apps Script у таблиці Personal OS, вставити цей файл,
 * Розгорнути → Нове розгортання → Вебзастосунок; Виконувати як: я; Доступ: усі.
 * Скопіювати URL вебзастосунку в налаштування таймера (розділ «Журнал у Таблиці»).
 */
const SHEET = 'pomodoro';
const HEAD = ['id', 'day', 'start', 'end', 'minutes', 'taskId', 'task', 'priority', 'kind'];

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const rows = (JSON.parse(e.postData.contents).rows || []);
    const sh = sheet_();
    const last = sh.getLastRow();
    const have = new Set(last > 1 ? sh.getRange(2, 1, last - 1, 1).getValues().map(r => String(r[0])) : []);
    const out = [], ids = [];
    rows.forEach(r => {
      ids.push(r.id);
      if (!r.id || have.has(String(r.id))) return;
      have.add(String(r.id));
      out.push([r.id, r.day, new Date(r.start), new Date(r.end), Math.round(r.ms / 600) / 100,
                r.taskId || '', r.taskName || '', r.priority || '', r.kind || 'work']);
    });
    if (out.length) sh.getRange(sh.getLastRow() + 1, 1, out.length, HEAD.length).setValues(out);
    return json_({ok: true, ids: ids, added: out.length});
  } catch (err) {
    return json_({ok: false, error: String(err)});
  } finally {
    lock.releaseLock();
  }
}

function doGet() { return json_({ok: true, sheet: SHEET}); }

function sheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET);
  if (!sh) {
    sh = ss.insertSheet(SHEET);
    sh.getRange(1, 1, 1, HEAD.length).setValues([HEAD]).setFontWeight('bold');
    sh.setFrozenRows(1);
    sh.getRange('C:D').setNumberFormat('yyyy-mm-dd hh:mm');
  }
  return sh;
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
