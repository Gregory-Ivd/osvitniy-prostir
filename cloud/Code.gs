/**
 * Code.gs — приймач анонімних звітів тренажера НМТ (Google Apps Script, прив'язаний до Google Таблиці).
 * Приймає лише коди студентів (С-01…) і відповіді за id завдань. Імен у звіті немає.
 *
 * Розгортання (один раз, у акаунті «Освітній простір»):
 *   script.google.com → Новий проєкт → вставити цей файл → Параметри проєкту → Властивості скрипта:
 *   додати KEY = <довгий випадковий рядок>. Потім «Розгорнути» → «Новий варіант розгортання» →
 *   тип «Веб-застосунок», «Виконувати від імені: я», «Доступ: усі». Скопіювати URL веб-застосунку.
 *   URL і KEY вписуються на головному ПК класу в кабінеті викладача (зберігаються лише там, у репозиторій не потрапляють).
 *
 * Таблиця: аркуші «Спроби», «Відповіді», «Теми» створюються автоматично.
 * Повторна відправка того самого звіту дублів не створює (ключ — id спроби).
 */
const SHEETS = {
  attempts: { name: 'Спроби', head: ['Прийнято', 'Код', 'ID спроби', 'Дата спроби', 'Етап', 'Рівень оновлення', 'Підвищена', 'Предмет за вибором', '% разом'] },
  answers:  { name: 'Відповіді', head: ['ID спроби', 'Код', 'ID завдання', 'Тема', 'Предмет', 'Відповідь', 'Бал', 'Макс', 'Секунда збереження'] },
  topics:   { name: 'Теми', head: ['Оновлено', 'Ключ теми', 'Тема', 'Предмет', 'Завдань', '% верно', 'У зоні ризику'] }
};
const MAX_BODY = 4 * 1024 * 1024;
// Таблиця «Звіти тренажера НМТ» в акаунті «Освітній простір» (id не секретний: доступ керується правами Google).
const SS_ID = '1IsN8NM6D_jgHr22w48_J5fiIiCc3Oa0KpFNPkoBYXbU';

function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function doGet() { return out_({ ok: true, service: 'op8-report', note: 'POST text/plain {action:"report", key, payload}' }); }

function sheet_(ss, def) {
  let sh = ss.getSheetByName(def.name);
  if (!sh) { sh = ss.insertSheet(def.name); sh.appendRow(def.head); sh.setFrozenRows(1); }
  return sh;
}

function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) || '';
    if (raw.length > MAX_BODY) return out_({ ok: false, error: 'too_big' });
    const req = JSON.parse(raw);
    const key = PropertiesService.getScriptProperties().getProperty('KEY');
    if (!key || req.key !== key) return out_({ ok: false, error: 'bad_key' });
    if (req.action === 'ping') return out_({ ok: true });
    if (req.action !== 'report') return out_({ ok: false, error: 'bad_action' });
    const r = req.payload;
    if (!r || r.kind !== 'op8-group-report' || !Array.isArray(r.students)) return out_({ ok: false, error: 'bad_payload' });

    const lock = LockService.getScriptLock(); lock.waitLock(20000);
    try {
      const ss = SpreadsheetApp.openById(SS_ID);
      const sa = sheet_(ss, SHEETS.attempts), sr = sheet_(ss, SHEETS.answers), st = sheet_(ss, SHEETS.topics);
      const last = sa.getLastRow();
      const known = {};
      if (last > 1) sa.getRange(2, 3, last - 1, 1).getValues().forEach(function (v) { known[v[0]] = 1; });
      const now = new Date(), aRows = [], rRows = [];
      let added = 0, skipped = 0;
      r.students.forEach(function (s) {
        const id = s.attemptId || (s.code + '|' + s.at);
        if (known[id]) { skipped++; return; }
        known[id] = 1; added++;
        aRows.push([now, String(s.code), id, s.at, s.stage || '', s.upd || 0, s.hard ? 'так' : 'ні', s.elective || '', s.pct]);
        (s.items || []).forEach(function (i) {
          rRows.push([id, String(s.code), i.q || '', i.t || '', i.s || '', JSON.stringify(i.a), i.p, i.m, i.sec === null || i.sec === undefined ? '' : i.sec]);
        });
      });
      if (aRows.length) sa.getRange(sa.getLastRow() + 1, 1, aRows.length, aRows[0].length).setValues(aRows);
      if (rRows.length) sr.getRange(sr.getLastRow() + 1, 1, rRows.length, rRows[0].length).setValues(rRows);
      // «Теми» — зріз останнього звіту, перезаписується
      if (st.getLastRow() > 1) st.getRange(2, 1, st.getLastRow() - 1, SHEETS.topics.head.length).clearContent();
      const tRows = (r.topics || []).map(function (t) { return [now, t.key, t.name, t.subj || '', t.items, t.pct, (t.risk || []).join(', ')]; });
      if (tRows.length) st.getRange(2, 1, tRows.length, tRows[0].length).setValues(tRows);
      return out_({ ok: true, added: added, skipped: skipped, answers: rRows.length });
    } finally { lock.releaseLock(); }
  } catch (err) {
    return out_({ ok: false, error: String(err) });
  }
}
