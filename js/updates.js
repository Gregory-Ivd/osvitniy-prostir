/* ============================================================
   updates.js — «пакети оновлення» треку НМТ (офлайн, без пересборки .exe).

   Пакет — один JSON-файл {kind:"op8-update", v, name, notes, created, hash, ...вміст}.
   Вміст (усе необов'язкове):
     bank    {предмет:[завдання]}  — нові завдання; той самий id замінює старе
     remove  [id…]                 — прибрати завдання з банку
     topics  {ключ:{subj,name}}    — нові теми
     modules [модуль…]             — нові/замінені модулі теорії (лише для треку НМТ)
     exams   {ключ:{title,hard,test:{ukr:[id…],math:[…],hist:[…],eng:[…],bio:[…],lit:[…]}}}
                                   — фіксовані тести етапів (одні й ті самі завдання для всіх)
   Пакет містить лише ДАНІ (жодного виконуваного коду); небезпечна розмітка відхиляється.
   Пакети зберігаються в localStorage (op8.updates.v1) і накладаються при кожному завантаженні сторінки,
   тому «відкат» — це просто видалення пакета. Контрольна сума ловить пошкодження файлу (не захист від підробки).
   Файл працює і в браузері, і в Node (make-update.js використовує той самий валідатор).
   ============================================================ */
(function () {
  const W = typeof window !== "undefined" ? window : global;
  const KEY = "op8.updates.v1";
  const KEEP = 12; // скільки пакетів можна тримати одночасно

  /* ---- контрольна сума (cyrb53): виявляє пошкодження файлу при копіюванні на флешку ---- */
  function hash(str) {
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0, ch; i < str.length; i++) { ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
  }
  const body = p => { const o = {}; Object.keys(p).forEach(k => { if (k !== "hash") o[k] = p[k]; }); return JSON.stringify(o); };
  const sign = p => hash(body(p));

  /* ---- читання / запис ---- */
  function read() { try { const s = JSON.parse(localStorage.getItem(KEY)); return s && Array.isArray(s.packs) ? s : { packs: [] }; } catch (e) { return { packs: [] }; } }
  function write(s) { localStorage.setItem(KEY, JSON.stringify(s)); }

  /* ---- перевірка пакета ---- */
  const UNSAFE = /<\s*(script|iframe|object|embed|link|meta|style)\b|javascript\s*:|\bon[a-z]+\s*=|data\s*:\s*text\/html/i;
  function scan(v, path, errs) {
    if (typeof v === "string") { if (UNSAFE.test(v)) errs.push("небезпечна розмітка в " + path); }
    else if (Array.isArray(v)) v.forEach((x, i) => scan(x, path + "[" + i + "]", errs));
    else if (v && typeof v === "object") Object.keys(v).forEach(k => scan(v[k], path + "." + k, errs));
  }
  const TYPES = ["single", "multi", "num", "match"];
  function checkQ(q, where, errs, topics) {
    if (!q || typeof q !== "object") return errs.push(where + ": не об’єкт");
    if (typeof q.id !== "string" || !q.id) errs.push(where + ": немає id");
    if (!q.t || !topics[q.t]) errs.push(where + ": невідома тема «" + q.t + "»");
    if (typeof q.q !== "string" || !q.q) errs.push(where + ": немає тексту");
    const ty = q.type || "single";
    if (TYPES.indexOf(ty) < 0) return errs.push(where + ": невідомий тип " + ty);
    if (ty === "single") {
      if (!Array.isArray(q.options) || q.options.length < 2) errs.push(where + ": потрібні options");
      else if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= q.options.length) errs.push(where + ": answer поза межами options");
    } else if (ty === "multi") {
      if (!Array.isArray(q.options) || !Array.isArray(q.answer) || !q.answer.length || q.answer.some(a => !Number.isInteger(a) || a < 0 || a >= q.options.length)) errs.push(where + ": некоректні options/answer");
    } else if (ty === "num") {
      if (typeof q.answer !== "number" || !isFinite(q.answer)) errs.push(where + ": answer має бути числом");
    } else {
      if (!Array.isArray(q.rows) || !Array.isArray(q.cols) || !Array.isArray(q.answer) || q.answer.length !== q.rows.length || q.answer.some(a => !Number.isInteger(a) || a < 0 || a >= q.cols.length)) errs.push(where + ": некоректні rows/cols/answer");
    }
  }
  /* ctx — середовище перевірки: {topics, hasId(id)} */
  function check(p, ctx) {
    const errs = [];
    if (!p || p.kind !== "op8-update") return ["це не файл оновлення"];
    if (!Number.isInteger(p.v) || p.v < 1) errs.push("поле v має бути цілим числом ≥ 1");
    if (typeof p.name !== "string" || !p.name) errs.push("немає назви (name)");
    if (!p.hash) errs.push("немає контрольної суми");
    else if (p.hash !== sign(p)) errs.push("контрольна сума не збігається — файл пошкоджено або змінено");
    scan(p, "пакет", errs);
    const topics = Object.assign({}, ctx.topics || {}, p.topics || {});
    const ids = {};
    Object.keys(p.bank || {}).forEach(subj => {
      if (!Array.isArray(p.bank[subj])) return errs.push("bank." + subj + " має бути масивом");
      p.bank[subj].forEach((q, i) => {
        checkQ(q, "bank." + subj + "[" + i + "]", errs, topics);
        if (q && q.id) { if (ids[q.id]) errs.push("повторний id " + q.id); ids[q.id] = 1; }
        if (q && q.t && topics[q.t] && topics[q.t].subj !== subj) errs.push("bank." + subj + "[" + i + "] (" + q.id + "): тема " + q.t + " належить предмету " + topics[q.t].subj);
      });
    });
    Object.keys(p.exams || {}).forEach(ek => {
      const e = p.exams[ek];
      if (!e || !e.title || !e.test) return errs.push("exams." + ek + ": потрібні title і test");
      Object.keys(e.test).forEach(s => (e.test[s] || []).forEach(id => { if (!ids[id] && !ctx.hasId(id)) errs.push("exams." + ek + "." + s + ": невідоме завдання " + id); }));
    });
    (p.remove || []).forEach(id => { if (!ids[id] && !ctx.hasId(id)) errs.push("remove: невідоме завдання " + id); });
    (p.modules || []).forEach((m, i) => { if (!m || !m.id || !m.title) errs.push("modules[" + i + "]: потрібні id і title"); });
    return errs;
  }

  /* ---- накладання на банки й модулі (виконується при завантаженні сторінки) ---- */
  const model = { level: 0, exams: {}, names: [] };
  function applyTo(p, G) {
    const B = G.NMT_BANK = G.NMT_BANK || {};
    if (p.topics) G.NMT_TOPICS = Object.assign(G.NMT_TOPICS || {}, p.topics);
    if (p.remove && p.remove.length) {
      const rm = {}; p.remove.forEach(id => rm[id] = 1);
      Object.keys(B).forEach(k => B[k] = B[k].filter(q => !rm[q.id]));
      ((G.COURSE && G.COURSE.modules) || []).forEach(m => { if (m.quiz) m.quiz = m.quiz.filter(q => !rm[q.id]); });
    }
    Object.keys(p.bank || {}).forEach(k => {
      const a = B[k] = B[k] || [];
      p.bank[k].forEach(q => { const i = a.findIndex(x => x.id === q.id); if (i >= 0) a[i] = q; else a.push(q); });
    });
    if (p.modules && G.COURSE && G.COURSE.meta && G.COURSE.meta.track === "nmt") {
      p.modules.forEach(m => { const i = G.COURSE.modules.findIndex(x => x.id === m.id); if (i >= 0) G.COURSE.modules[i] = m; else G.COURSE.modules.push(m); });
    }
    Object.keys(p.exams || {}).forEach(k => { model.exams[k] = Object.assign({ key: k, v: p.v }, p.exams[k]); });
    model.level = Math.max(model.level, p.v); model.names.push("№" + p.v + " " + p.name);
  }
  function applyAll(G) { read().packs.slice().sort((a, b) => a.v - b.v).forEach(p => applyTo(p, G)); }

  function hasIdIn(G) {
    return id => {
      const B = G.NMT_BANK || {};
      if (Object.keys(B).some(k => B[k].some(q => q.id === id))) return true;
      return ((G.COURSE && G.COURSE.modules) || []).some(m => (m.quiz || []).some(q => q.id === id));
    };
  }

  /* ---- публічний API ---- */
  const API = {
    hash, sign, check, KEY,
    list() { return read().packs.slice().sort((a, b) => a.v - b.v).map(p => ({ v: p.v, name: p.name, notes: p.notes || "", created: p.created || "", installedAt: p.installedAt || "", counts: { bank: Object.values(p.bank || {}).reduce((s, a) => s + a.length, 0), modules: (p.modules || []).length, exams: Object.keys(p.exams || {}).length, remove: (p.remove || []).length } })); },
    level() { return model.level; },            // який рівень вже застосовано на цій сторінці
    installedLevel() { return read().packs.reduce((m, p) => Math.max(m, p.v), 0); },
    exams() { return model.exams; },
    label() { return model.level ? "оновлення №" + model.level : "базова версія"; },
    /* Установка: повертає {ok, errors, replaced}. Перевірка йде проти ПОТОЧНОГО стану (з уже накладеними пакетами). */
    install(obj) {
      const errors = check(obj, { topics: W.NMT_TOPICS, hasId: hasIdIn(W) });
      if (errors.length) return { ok: false, errors };
      const s = read(), i = s.packs.findIndex(p => p.v === obj.v), rec = Object.assign({}, obj, { installedAt: new Date().toISOString() });
      if (i >= 0) s.packs[i] = rec; else s.packs.push(rec);
      if (s.packs.length > KEEP) return { ok: false, errors: ["забагато пакетів (максимум " + KEEP + ") — видаліть старі"] };
      try { write(s); } catch (e) { return { ok: false, errors: ["не вистачає місця в сховищі браузера: " + e.message] }; }
      return { ok: true, replaced: i >= 0 };
    },
    remove(v) { const s = read(); s.packs = s.packs.filter(p => p.v !== v); write(s); },
    applyTo, applyAll: applyAll
  };
  W.Updates = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  /* У браузері накладаємо одразу: скрипт підключається після content/*.js і до app.js */
  if (typeof localStorage !== "undefined" && W.document) { try { applyAll(W); } catch (e) { if (W.console) console.error("Оновлення не застосовано:", e); } }
})();
