/* ============================================================
   Тренажер НМТ — симулятор тестувальника (офлайн).
   Логіка за інструкцією УЦОЯО: два етапи, таймер на етап, вкладки предметів,
   праворуч панель завдань (червоне = збережено), «Зберегти відповідь», підтвердження завершення.
   Банк завдань береться з ../content/nmt.js (window.COURSE).
   ============================================================ */
(function () {
  const $app = document.getElementById("app");
  const LS = "op8nmt.exam.v1";
  const LET = "АБВГД";
  const el = (t, c, h) => { const n = document.createElement(t); if (c) n.className = c; if (h != null) n.innerHTML = h; return n; };
  const esc = s => String(s).replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));

  /* ---------- Банк завдань ---------- */
  const M = (window.COURSE && window.COURSE.modules) || [];
  const qOf = id => (M.find(m => m.id === id) || { quiz: [] }).quiz;
  const diag = qOf("n1");
  const X = window.NMT_BANK || {};
  const BANK = {
    ukr:  { name: "Українська мова", items: [...diag.slice(6, 10), ...qOf("n6"), ...qOf("n7"), ...qOf("n8"), ...(X.ukr || [])], pick: [15, 2, 3] },
    math: { name: "Математика", items: [...diag.slice(0, 6), ...qOf("n2"), ...qOf("n3"), ...qOf("n4"), ...qOf("n5"), ...(X.math || [])], pick: [15, 3, 4] },
    hist: { name: "Історія України", items: [...diag.slice(10, 16), ...qOf("n9"), ...qOf("n10"), ...qOf("n11"), ...(X.hist || [])], pick: [16, 3, 3] },
    eng:  { name: "Англійська мова", items: X.eng || [], pick: [12, 2, 2] },
    bio:  { name: "Біологія", items: X.bio || [], pick: [10, 2, 2] },
    lit:  { name: "Українська література", items: X.lit || [], pick: [10, 2, 2] }
  };
  const blocks = () => [["ukr", "math"], ["hist", st.elective || "lit"]];
  const typeOf = q => q.type || "single";
  const weight = q => typeOf(q) === "match" ? q.rows.length : 1;

  function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  /* Пошук завдання за id (банк + тести модулів) — для фіксованих тестів етапів з пакетів оновлення. */
  const byId = {};
  Object.keys(BANK).forEach(k => BANK[k].items.forEach(q => { if (q.id) byId[q.id] = q; }));
  M.forEach(m => (m.quiz || []).forEach(q => { if (q.id) byId[q.id] = q; }));
  const exams = () => (window.Updates ? window.Updates.exams() : {});

  function buildTest(hard, stage) {
    const fixed = stage && exams()[stage];
    if (fixed) {
      const t = {};
      Object.keys(BANK).forEach(k => {
        const ids = fixed.test[k];
        t[k] = ids && ids.length ? ids.map(id => byId[id]).filter(Boolean) : null;
      });
      Object.keys(t).forEach(k => { if (!t[k]) t[k] = buildTest(hard)[k]; });
      return t;
    }
    const t = {};
    const order = arr => hard ? [...shuffle(arr.filter(q => q.d)), ...shuffle(arr.filter(q => !q.d))] : shuffle(arr);
    Object.keys(BANK).forEach(k => {
      const b = BANK[k], by = { single: [], match: [], num: [] };
      b.items.forEach(q => by[typeOf(q) === "multi" ? "single" : typeOf(q)].push(q));
      t[k] = [...order(by.single).slice(0, b.pick[0]), ...order(by.match).slice(0, b.pick[1]), ...order(by.num).slice(0, b.pick[2])];
    });
    return t;
  }

  /* ---------- Профіль кабінету й історія спроб ---------- */
  function profile() {
    try {
      const r = JSON.parse(localStorage.getItem("op8.cabinets.v1") || "{}");
      const p = r.active && r.profiles && r.profiles[r.active];
      return p ? { id: r.active, name: p.name } : null;
    } catch (e) { return null; }
  }
  const attKey = () => "op8nmt.attempts.v1::" + (profile() ? profile().id : "guest");
  function attempts() { try { return JSON.parse(localStorage.getItem(attKey())) || []; } catch (e) { return []; } }
  /* Унікальний id спроби — за ним імпорт у кабінеті пропускає дублікати. */
  function attemptId() {
    if (!st.attId) st.attId = "a" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    return st.attId;
  }
  /* Докладний протокол: по кожному завданню — id банку, тема, відповідь учня, правильна відповідь, бал, секунда збереження. */
  function buildItems() {
    const out = [];
    blocks().forEach((bl, b) => bl.forEach(k => st.test[k].forEach((q, i) => {
      const key = keyOf(k, i), ans = st.saved[key], w = weight(q);
      out.push({ q: q.id || null, t: q.t || null, s: k, b: b + 1, n: i + 1, ty: typeOf(q),
        a: ans === undefined ? null : ans, k: q.answer, p: score(q, ans), m: w,
        sec: st.times && st.times[key] !== undefined ? st.times[key] : null });
    })));
    return out;
  }
  function logAttempt() {
    if (st.logged) return;
    const list = attempts(), res = {};
    Object.keys(st.results).forEach(k => res[k] = st.results[k]);
    list.push({ id: attemptId(), v: 2, stage: st.stage || null, upd: window.Updates ? window.Updates.level() : 0, at: new Date().toISOString(), name: st.name, hard: !!st.hard, elective: st.elective, dur: st.dur, results: res, items: buildItems() });
    try { localStorage.setItem(attKey(), JSON.stringify(list.slice(-30))); } catch (e) {}
    st.logged = true; save();
  }

  /* ---------- Стан ---------- */
  let st = loadState();
  function loadState() { try { return JSON.parse(localStorage.getItem(LS)) || null; } catch (e) { return null; } }
  function save() { try { localStorage.setItem(LS, JSON.stringify(st)); } catch (e) {} }
  function reset() { st = null; try { localStorage.removeItem(LS); } catch (e) {} }

  /* ---------- Екрани ---------- */
  let tickTimer = null, timerHidden = false;

  function header(withTimer) {
    const h = el("div", "top");
    h.innerHTML = `<img src="../brand/logo-mark.svg" alt=""><span class="ttl">НМТ · Тренувальний тест</span><span class="sp"></span>${withTimer ? "" : '<a href="../nmt.html" style="color:var(--mut);font-size:.9rem;margin-right:12px">Теорія та теми →</a><a href="../index.html" style="color:var(--mut);font-size:.9rem;margin-right:12px">До курсу</a>'}`;
    if (st && st.name) h.appendChild(el("span", "who", esc(st.name)));
    if (withTimer) {
      const t = el("div", "timer"); t.id = "timer";
      t.innerHTML = `<span id="tv">--:--:--</span><button class="eye" title="Сховати / показати таймер (Esc)" id="eye">👁</button>`;
      h.appendChild(t);
    }
    return h;
  }

  function handIn() {
    const pr = profile(), all = attempts(), nm = (pr && pr.name) || (all.length && all[all.length - 1].name) || "";
    window.toast = m => alert(m);
    Cabinet.exportProfile(pr ? pr.id : null, nm);
  }

  function screenLogin() {
    $app.innerHTML = ""; $app.appendChild(header(false));
    const c = el("div", "center");
    c.innerHTML = `<div class="panel">
      <h1>Тренувальне тестування НМТ</h1>
      <p class="mut">Тренажер відтворює роботу тестувальника НМТ: два етапи, таймер, вкладки предметів,
      збереження відповідей. Працює без інтернету. Бали тренувальні, не офіційні.</p>
      <p class="mut" style="font-size:.85rem">Матеріали: ${window.Updates ? window.Updates.label() : "базова версія"} · <a href="../onovlennya.html">Оновлення програми</a></p>
      <div class="field"><label>Прізвище та ім’я</label><input id="nm" placeholder="Напр., Королов Євген" value="${profile() ? esc(profile().name) : ""}"></div>
      <div class="field"><label>Предмет за вибором (другий етап)</label>
        <select id="el"><option value="eng">Англійська мова</option><option value="bio">Біологія</option><option value="lit" selected>Українська література</option></select></div>
      ${Object.keys(exams()).length ? `<div class="field"><label>Тест</label><select id="stg"><option value="">Вільний — випадкові завдання з банку</option>${Object.keys(exams()).map(k => `<option value="${esc(k)}">${esc(exams()[k].title)}</option>`).join("")}</select></div>` : ""}
      <div class="field"><label>Складність завдань</label>
        <select id="hd"><option value="1" selected>Підвищена — складніше, ніж на реальному НМТ</option><option value="0">Базова</option></select></div>
      <div class="field"><label>Тривалість одного етапу</label>
        <select id="dur"><option value="120">120 хвилин (як на НМТ)</option><option value="60">60 хвилин</option><option value="30" selected>30 хвилин (тренувальний режим)</option></select></div>
      <button class="btn" id="go">Перейти до тесту</button>
    </div>`;
    const prev = attempts().slice(-5).reverse();
    if (prev.length) {
      const h = el("div", "panel"); h.style.marginTop = "16px";
      h.innerHTML = "<h3 style='margin-top:0'>Ваші попередні спроби</h3>" + prev.map(a => {
        const got = Object.values(a.results).reduce((s, r) => s + r.got, 0), max = Object.values(a.results).reduce((s, r) => s + r.max, 0);
        return `<div>${new Date(a.at).toLocaleDateString("uk-UA")} · ${a.hard ? "підвищена" : "базова"} · <b>${got} з ${max}</b> (${Math.round(100 * got / max)} %)</div>`;
      }).join("");
      c.appendChild(h);
    }
    if (prev.length || attempts().length) {
      const b = el("div", "panel"); b.style.marginTop = "16px";
      b.innerHTML = `<h3 style="margin-top:0">Здати результати викладачу</h3><p class="mut">Збережіть файл і віддайте його викладачу (на флешці). У файлі — ваші спроби цього тренажера.</p><button class="btn" id="hand">📤 Зберегти файл для викладача</button>`;
      c.appendChild(b);
      b.querySelector("#hand").onclick = handIn;
    }
    $app.appendChild(c);
    $app.querySelector("#go").onclick = () => {
      const nm = $app.querySelector("#nm").value.trim();
      if (!nm) { $app.querySelector("#nm").focus(); return; }
      const stg = $app.querySelector("#stg") ? $app.querySelector("#stg").value : "";
      const hard0 = stg && exams()[stg] && exams()[stg].hard != null ? !!exams()[stg].hard : $app.querySelector("#hd").value === "1";
      st = { name: nm, stage: stg || null, dur: +$app.querySelector("#dur").value, phase: "rules", block: 0, elective: $app.querySelector("#el").value, hard: hard0, test: buildTest(hard0, stg), saved: {}, drafts: {}, endsAt: null, subj: null, results: {}, tab: "exam" };
      save(); screenRules();
    };
  }

  function screenRules() {
    $app.innerHTML = ""; $app.appendChild(header(false));
    const c = el("div", "center");
    c.innerHTML = `<div class="panel">
      <h2>Правила проходження тестування</h2>
      <ul>
        <li>Тест складається з <strong>двох етапів</strong>. Перший етап — українська мова та математика,
            Другий етап — історія України та обраний вами предмет.</li>
        <li>У межах етапу ви самі розподіляєте час між предметами й можете перемикатися між ними.</li>
        <li>Таймер запускається після кнопки «Розпочати тест». Його можна сховати значком 👁, клавіша <b>Esc</b> повертає.</li>
        <li><strong>Щоб відповідь зарахували, натисніть «Зберегти відповідь».</strong> Щоб змінити — оберіть інший варіант і збережіть ще раз.</li>
        <li>Червоний номер на панелі справа — відповідь збережено, сірий — ні.</li>
        <li>Після завершення етапу повернутися до його завдань не можна.</li>
      </ul>
      <label><input type="checkbox" id="agree"> Я погоджуюсь з правилами тесту</label>
      <div style="margin-top:14px"><button class="btn" id="start" disabled>Розпочати тест</button></div>
    </div>`;
    $app.appendChild(c);
    const a = c.querySelector("#agree"), s = c.querySelector("#start");
    a.onchange = () => s.disabled = !a.checked;
    s.onclick = () => beginBlock(0);
  }

  function beginBlock(b) {
    st.phase = "exam"; st.block = b; st.t0 = Date.now(); st.endsAt = Date.now() + st.dur * 60000;
    st.subj = blocks()[b][0]; st.tab = "exam"; save(); screenExam();
  }

  function fmt(ms) {
    ms = Math.max(0, ms); const s = Math.floor(ms / 1000);
    return [Math.floor(s / 3600), Math.floor(s % 3600 / 60), s % 60].map(x => String(x).padStart(2, "0")).join(":");
  }
  function startTick() {
    clearInterval(tickTimer);
    const upd = () => {
      const left = st.endsAt - Date.now(), tv = document.getElementById("tv"), t = document.getElementById("timer");
      if (!tv) return;
      tv.textContent = timerHidden ? "••:••:••" : fmt(left);
      t.classList.toggle("low", left < 5 * 60000);
      if (left <= 0) { clearInterval(tickTimer); finishBlock(true); }
    };
    upd(); tickTimer = setInterval(upd, 500);
  }
  document.addEventListener("keydown", e => { if (e.key === "Escape" && timerHidden) { timerHidden = false; } });

  function keyOf(s, i) { return s + ":" + i; }
  function isSaved(s, i) { return st.saved[keyOf(s, i)] !== undefined; }

  function screenExam() {
    $app.innerHTML = ""; $app.appendChild(header(true));
    const tabs = el("div", "tabs");
    [["exam", "Іспит"], ["ref", "Довідкові матеріали"], ["ins", "Інструкція"]].forEach(([id, n]) => {
      const b = el("button", "tab" + (st.tab === id ? " on" : ""), n); b.onclick = () => { st.tab = id; save(); screenExam(); }; tabs.appendChild(b);
    });
    $app.appendChild(tabs);
    document.getElementById("eye").onclick = () => { timerHidden = !timerHidden; };
    startTick();

    if (st.tab === "ref") return $app.appendChild(refTab());
    if (st.tab === "ins") return $app.appendChild(insTab());

    const subs = el("div", "subtabs");
    blocks()[st.block].forEach(k => {
      const done = st.test[k].filter((_, i) => isSaved(k, i)).length;
      const b = el("button", "subtab" + (st.subj === k ? " on" : ""), `${BANK[k].name} <span class="cnt">(${done}/${st.test[k].length})</span>`);
      b.onclick = () => { st.subj = k; save(); screenExam(); }; subs.appendChild(b);
    });
    $app.appendChild(subs);

    const wrap = el("div", "wrap"), tasks = el("div", "tasks"), side = el("div", "side");
    const list = st.test[st.subj];
    list.forEach((q, i) => tasks.appendChild(card(q, i)));
    side.innerHTML = `<h4>Завдання</h4>`;
    const grid = el("div", "grid");
    list.forEach((_, i) => {
      const n = el("button", "num" + (isSaved(st.subj, i) ? " saved" : ""), i + 1); n.dataset.i = i;
      n.onclick = () => document.getElementById("t" + i).scrollIntoView({ behavior: "smooth", block: "start" });
      grid.appendChild(n);
    });
    side.appendChild(grid);
    side.appendChild(el("div", "legend", `<i style="background:var(--red)"></i>збережено &nbsp; <i style="background:var(--grey)"></i>не збережено`));
    wrap.appendChild(tasks); wrap.appendChild(side); $app.appendChild(wrap);

    const f = el("div", "footer");
    f.innerHTML = `<span class="sp"></span><button class="btn" id="fin">Завершити роботу над тестом</button>`;
    $app.appendChild(f);
    f.querySelector("#fin").onclick = confirmFinish;
  }

  /* ---------- Картка завдання ---------- */
  function card(q, i) {
    const k = keyOf(st.subj, i), type = typeOf(q);
    const c = el("div", "card"); c.id = "t" + i;
    c.appendChild(el("h3", null, "Завдання " + (i + 1)));
    if (q.ctx) c.appendChild(el("div", "ctx", q.ctx));
    if (q.svg) c.appendChild(el("div", "fig", q.svg));
    c.appendChild(el("div", "q", q.q));
    const cur = st.drafts[k] !== undefined ? st.drafts[k] : st.saved[k];
    const getDraft = { fn: null };

    if (type === "single") {
      q.options.forEach((o, oi) => {
        const l = el("label", "opt");
        l.innerHTML = `<input type="radio" name="r${i}" value="${oi}" ${cur === oi ? "checked" : ""}><b>${LET[oi]}</b><span>${o}</span>`;
        l.querySelector("input").onchange = () => { st.drafts[k] = oi; save(); };
        c.appendChild(l);
      });
    } else if (type === "multi") {
      const sel = new Set(Array.isArray(cur) ? cur : []);
      c.appendChild(el("div", "mut", "Позначте ТРИ правильні відповіді."));
      q.options.forEach((o, oi) => {
        const l = el("label", "opt");
        l.innerHTML = `<input type="checkbox" value="${oi}" ${sel.has(oi) ? "checked" : ""}><b>${LET[oi]}</b><span>${o}</span>`;
        l.querySelector("input").onchange = e => { e.target.checked ? sel.add(oi) : sel.delete(oi); st.drafts[k] = [...sel].sort(); save(); };
        c.appendChild(l);
      });
    } else if (type === "num") {
      const inp = el("input", "numin"); inp.placeholder = "Відповідь"; inp.value = cur !== undefined ? cur : "";
      inp.oninput = () => { st.drafts[k] = inp.value; save(); };
      c.appendChild(inp);
      c.appendChild(el("div", "mut", "Число запишіть десятковим дробом; кома й крапка зараховуються однаково."));
    } else {
      c.appendChild(matchUI(q, k, cur));
    }

    const r = el("div", "row-save");
    const b = el("button", "btn", "Зберегти відповідь");
    const note = el("span", "saved-note", isSaved(st.subj, i) ? "✓ Відповідь збережено" : "");
    b.onclick = () => {
      const d = st.drafts[k];
      const empty = d === undefined || d === "" || (Array.isArray(d) && d.every(x => x == null));
      if (empty) { note.style.color = "var(--red)"; note.textContent = "Спершу оберіть або введіть відповідь"; return; }
      st.saved[k] = d; (st.times = st.times || {})[k] = Math.max(0, Math.round((Date.now() - (st.t0 || Date.now())) / 1000)); save();
      note.style.color = ""; note.textContent = "✓ Відповідь збережено";
      document.querySelector(`.num[data-i="${i}"]`).classList.add("saved");
      const sub = [...document.querySelectorAll(".subtab")].find(x => x.classList.contains("on"));
      if (sub) sub.querySelector(".cnt").textContent = `(${st.test[st.subj].filter((_, j) => isSaved(st.subj, j)).length}/${st.test[st.subj].length})`;
    };
    r.appendChild(b); r.appendChild(note); c.appendChild(r);
    return c;
  }

  function matchUI(q, k, cur) {
    const wrap = el("div", "m-wrap"), left = el("div", "m-left"), pool = el("div", "m-pool");
    const slots = [];
    let selChip = null;
    const state = Array.isArray(cur) ? cur.slice() : new Array(q.rows.length).fill(null);
    const chips = q.cols.map((c, ci) => {
      const ch = el("div", "chip", `<b>${LET[ci]}.</b> ${c}`); ch.draggable = true; ch.dataset.ci = ci;
      ch.addEventListener("dragstart", e => { e.dataTransfer.setData("text/plain", ci); });
      ch.addEventListener("click", ev => { ev.stopPropagation(); if (selChip) selChip.classList.remove("sel"); selChip = (selChip === ch) ? null : ch; if (selChip) ch.classList.add("sel"); });
      return ch;
    });
    function sync() { st.drafts[k] = slots.map(s => s.firstChild ? +s.firstChild.dataset.ci : null); save(); }
    function place(target, ch) {
      if (target.classList.contains("m-slot") && target.firstChild && target.firstChild !== ch) pool.appendChild(target.firstChild);
      target.appendChild(ch); if (selChip) { selChip.classList.remove("sel"); selChip = null; } sync();
    }
    function dropzone(z) {
      z.addEventListener("dragover", e => e.preventDefault());
      z.addEventListener("drop", e => { e.preventDefault(); const ch = chips[+e.dataTransfer.getData("text/plain")]; if (ch) place(z, ch); });
      z.addEventListener("click", () => { if (selChip) place(z, selChip); });
    }
    q.rows.forEach((r, ri) => {
      const row = el("div", "m-row"), slot = el("div", "m-slot");
      row.appendChild(el("div", "m-text", r)); row.appendChild(el("div", "m-arrow", "→")); row.appendChild(slot);
      left.appendChild(row); slots.push(slot); dropzone(slot);
    });
    dropzone(pool);
    chips.forEach((ch, ci) => { const ri = state.indexOf(ci); (ri >= 0 ? slots[ri] : pool).appendChild(ch); });
    wrap.appendChild(left); wrap.appendChild(pool);
    const hint = el("div", "mut", "Перетягніть варіант у поле навпроти рядка (або клацніть варіант, потім поле).");
    hint.style.cssText = "width:100%;font-size:.85rem";
    wrap.appendChild(hint);
    return wrap;
  }

  /* ---------- Завершення ---------- */
  function confirmFinish() {
    const miss = [];
    blocks()[st.block].forEach(k => st.test[k].forEach((_, i) => { if (!isSaved(k, i)) miss.push(BANK[k].name + " №" + (i + 1)); }));
    const back = el("div", "modal-back"), m = el("div", "modal");
    m.innerHTML = `<h3>Завершити роботу над етапом?</h3>
      ${miss.length ? `<p>Ви не надали або не зберегли відповіді на <b>${miss.length}</b> завдань.</p>` : `<p>Усі відповіді збережено.</p>`}
      <p class="mut">Після підтвердження повернутися до завдань цього етапу буде неможливо. Зараховуються лише збережені відповіді.</p>
      <div class="acts"><button class="btn grey" id="no">Ні, повернутися до виконання завдань</button><button class="btn" id="yes">Так, завершити роботу</button></div>`;
    back.appendChild(m); document.body.appendChild(back);
    m.querySelector("#no").onclick = () => back.remove();
    m.querySelector("#yes").onclick = () => { back.remove(); finishBlock(false); };
  }

  function score(q, ans) {
    if (ans === undefined) return 0;
    const t = typeOf(q);
    if (t === "single") return ans === q.answer ? 1 : 0;
    if (t === "multi") return (Array.isArray(ans) && ans.length === q.answer.length && ans.every((v, i) => v === q.answer[i])) ? 1 : 0;
    if (t === "num") { const v = parseFloat(String(ans).replace(/\s+/g, "").replace(/[−–—]/g, "-").replace(",", ".")); return Math.abs(v - q.answer) < 1e-9 ? 1 : 0; }
    return q.rows.reduce((s, _, ri) => s + (ans[ri] === q.answer[ri] ? 1 : 0), 0);
  }

  function finishBlock(byTime) {
    clearInterval(tickTimer);
    blocks()[st.block].forEach(k => {
      let got = 0, max = 0;
      st.test[k].forEach((q, i) => { got += score(q, st.saved[keyOf(k, i)]); max += weight(q); });
      st.results[k] = { got, max };
    });
    save();
    if (st.block === 0) screenBreak(byTime); else screenResults();
  }

  function screenBreak(byTime) {
    st.phase = "break"; save();
    $app.innerHTML = ""; $app.appendChild(header(false));
    const c = el("div", "center");
    c.innerHTML = `<div class="panel"><h2>Перший етап завершено</h2>
      <p>${byTime ? "Час етапу вичерпано. " : ""}Збережено відповідей: <b>${["ukr", "math"].reduce((s, k) => s + st.test[k].filter((_, i) => isSaved(k, i)).length, 0)}</b>.
      Повернутися до завдань першого етапу неможливо.</p>
      <p class="mut">На справжньому НМТ між етапами — перерва 20 хвилин.</p>
      <button class="btn" id="n">Почати другий етап</button></div>`;
    $app.appendChild(c); c.querySelector("#n").onclick = () => beginBlock(1);
  }

  function screenResults() {
    st.phase = "done"; save(); logAttempt();
    $app.innerHTML = ""; $app.appendChild(header(false));
    const c = el("div", "center");
    let rows = "", tg = 0, tm = 0;
    Object.keys(st.results).forEach(k => { const r = st.results[k]; tg += r.got; tm += r.max; rows += `<tr><td>${BANK[k].name}</td><td>${r.got} з ${r.max}</td><td>${Math.round(100 * r.got / r.max)} %</td></tr>`; });
    c.innerHTML = `<div class="panel"><h2>Результати тренувального тесту</h2>
      <p>Учасник: <b>${esc(st.name)}</b></p>
      <table class="res"><tr><th>Предмет</th><th>Тестові бали</th><th>Частка</th></tr>${rows}
      <tr><td><b>Разом</b></td><td><b>${tg} з ${tm}</b></td><td><b>${Math.round(100 * tg / tm)} %</b></td></tr></table>
      <p><b>Збережіть файл і віддайте його викладачу</b> (на флешці) — за ним складають вашу програму підготовки.</p><p class="mut">Це тренувальні бали, а не офіційні. Шкалу 100–200 офіційно застосовує УЦОЯО до результатів реального НМТ.</p>
      <div class="acts" style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn" id="hand">📤 Зберегти файл для викладача</button><button class="btn" id="rev">Розбір помилок</button><button class="btn ghost" id="again">Пройти ще раз</button></div>
      <div id="review"></div></div>`;
    $app.appendChild(c);
    c.querySelector("#hand").onclick = handIn;
    c.querySelector("#again").onclick = () => { reset(); screenLogin(); };
    c.querySelector("#rev").onclick = () => {
      const box = c.querySelector("#review"); box.innerHTML = "";
      Object.keys(st.results).forEach(k => {
        box.appendChild(el("h3", null, BANK[k].name));
        st.test[k].forEach((q, i) => {
          const s = score(q, st.saved[keyOf(k, i)]), w = weight(q);
          box.appendChild(el("div", "rev " + (s === w ? "ok" : "bad"),
            `<b>${i + 1}.</b> ${q.ctx ? "<i class='mut'>" + q.ctx + "</i><br>" : ""}${q.q}<br><span class="mut">${s === w ? "Вірно" : "Невірно або без відповіді"} (${s}/${w}). ${correctText(q)}</span><br>${q.explain || ""}`));
        });
      });
    };
  }
  function correctText(q) {
    const t = typeOf(q);
    if (t === "single") return "Правильно: " + LET[q.answer] + ". " + q.options[q.answer];
    if (t === "multi") return "Правильно: " + q.answer.map(a => LET[a]).join(", ");
    if (t === "num") return "Правильно: " + String(q.answer).replace(".", ",");
    return "Правильно: " + q.answer.map((a, i) => (i + 1) + "–" + LET[a]).join(", ");
  }

  /* ---------- Довідкові матеріали й інструкція ---------- */
  function refTab() {
    const c = el("div", "center ref");
    c.innerHTML = `<div class="panel"><h2>Довідкові матеріали (математика)</h2>
      <h3>Скорочене множення</h3><p>(a ± b)² = a² ± 2ab + b²; a² − b² = (a − b)(a + b)</p>
      <h3>Квадратне рівняння</h3><p>ax² + bx + c = 0; D = b² − 4ac; x = (−b ± √D) / 2a. Вієта: x₁ + x₂ = −b/a, x₁·x₂ = c/a</p>
      <h3>Степені</h3><p>aᵐ·aⁿ = aᵐ⁺ⁿ; a⁻ⁿ = 1/aⁿ; a⁰ = 1</p>
      <h3>Прогресії</h3><p>aₙ = a₁ + (n−1)d; bₙ = b₁·qⁿ⁻¹</p>
      <h3>Геометрія</h3><p>Піфагор: c² = a² + b²; S△ = ½·a·h; S кола = πr²; C = 2πr; V куба = a³; S куба = 6a²</p>
      <p class="mut">Офіційні довідкові матеріали НМТ — на сайті УЦОЯО; це скорочений перелік для тренування.</p></div>`;
    return c;
  }
  function insTab() {
    const c = el("div", "center");
    c.innerHTML = `<div class="panel"><h2>Інструкція</h2>
      <ol><li>Виберіть вкладку предмета, прокручуйте завдання вниз або переходьте за номером на панелі праворуч.</li>
      <li>Завдання з вибором: поставте позначку й натисніть «Зберегти відповідь».</li>
      <li>Відповідність: перетягніть варіант (А–Д) у поле навпроти рядка й збережіть.</li>
      <li>Числова відповідь: впишіть число з клавіатури й збережіть.</li>
      <li>Червоні номери — збережені відповіді, сірі — ні.</li>
      <li>«Завершити роботу над тестом» — система покаже, що не збережено, і попросить підтвердження.</li></ol></div>`;
    return c;
  }

  /* ---------- Старт ---------- */
  if (st && st.phase === "exam" && st.endsAt) { screenExam(); }
  else if (st && st.phase === "rules") { screenRules(); }
  else if (st && st.phase === "break") { screenBreak(false); }
  else if (st && st.phase === "done") { screenResults(); }
  else { screenLogin(); }
})();
