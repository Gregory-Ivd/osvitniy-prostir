#!/usr/bin/env node
/* make-update.js — збирає пакет оновлення з вихідного JSON.
   Використання:  node scripts/make-update.js <вихідний.json>
   Вихідний файл: {v, name, notes, bank?, remove?, topics?, modules?, exams?} (без kind/created/hash).
   Робить: перевіряє пакет проти реального банку (з урахуванням попередніх пакетів із updates/),
   додає kind, created, hash; пише updates/OP8_update_<v>.json й оновлює updates/manifest.json. */
const fs = require("fs"), path = require("path"), vm = require("vm");
const root = path.join(__dirname, "..");
global.window = global;
["content/nmt-topics.js", "content/nmt.js", "content/nmt-bank.js", "content/nmt-bank-2.js", "content/nmt-bank-3.js", "content/nmt-bank-4.js"]
  .forEach(f => vm.runInThisContext(fs.readFileSync(path.join(root, f), "utf8"), { filename: f }));
const U = require(path.join(root, "js", "updates.js"));

const src = process.argv[2];
if (!src) { console.error("Вкажіть вихідний JSON."); process.exit(2); }
const p = JSON.parse(fs.readFileSync(src, "utf8"));
const dir = path.join(root, "updates"); fs.mkdirSync(dir, { recursive: true });
const manPath = path.join(dir, "manifest.json");
const man = fs.existsSync(manPath) ? JSON.parse(fs.readFileSync(manPath, "utf8")) : { latest: 0, packs: [] };

// застосувати попередні пакети (v менше за поточний), щоб тести етапів могли посилатися на їхні завдання
man.packs.filter(x => x.v < p.v).sort((a, b) => a.v - b.v).forEach(x => {
  const prev = JSON.parse(fs.readFileSync(path.join(dir, x.file), "utf8")); U.applyTo(prev, global);
});
const pack = Object.assign({ kind: "op8-update", created: new Date().toISOString() }, p);
delete pack.hash; pack.hash = U.sign(pack);
const ids = () => { const B = global.NMT_BANK || {}; return id => Object.keys(B).some(k => B[k].some(q => q.id === id)) || (global.COURSE.modules || []).some(m => (m.quiz || []).some(q => q.id === id)); };
const errs = U.check(pack, { topics: global.NMT_TOPICS, hasId: ids() });
if (errs.length) { console.error("✗ Пакет не пройшов перевірку:\n - " + errs.join("\n - ")); process.exit(1); }

const file = "OP8_update_" + pack.v + ".json";
fs.writeFileSync(path.join(dir, file), JSON.stringify(pack, null, 1));
man.packs = man.packs.filter(x => x.v !== pack.v).concat([{ v: pack.v, name: pack.name, notes: pack.notes || "", file, created: pack.created }]).sort((a, b) => a.v - b.v);
man.latest = man.packs.reduce((m, x) => Math.max(m, x.v), 0);
fs.writeFileSync(manPath, JSON.stringify(man, null, 1));
const n = Object.values(pack.bank || {}).reduce((s, a) => s + a.length, 0);
console.log(`✓ ${file}: завдань ${n}, модулів ${(pack.modules || []).length}, тестів етапів ${Object.keys(pack.exams || {}).length}, вилучено ${(pack.remove || []).length}; хеш ${pack.hash}`);
