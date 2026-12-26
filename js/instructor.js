/* ============================================================
   instructor.js — кабінет викладача (офлайн).
   Бачить локальні профілі учнів, імпортує файли профілів,
   показує зведення й веде до сертифіката.
   ============================================================ */
(function () {
  const root = document.getElementById("teacher");
  const elc = (t,c,h)=>{const n=document.createElement(t); if(c)n.className=c; if(h!=null)n.innerHTML=h; return n;};

  function toast(msg, type) {
    let wrap = document.getElementById("toastWrap");
    if (!wrap) { wrap = elc("div","toast-wrap"); wrap.id="toastWrap"; document.body.appendChild(wrap); }
    const t = elc("div","toast"+(type?" t-"+type:""), msg);
    wrap.appendChild(t);
    requestAnimationFrame(()=>requestAnimationFrame(()=>t.classList.add("in")));
    setTimeout(()=>{ t.classList.remove("in"); setTimeout(()=>t.remove(),300); }, 3500);
  }

  const SUBJ = { ukr:"Укр. мова", math:"Математика", hist:"Історія", eng:"Англ. мова", bio:"Біологія", lit:"Укр. літ." };
  const sum = (a) => { let g=0, m=0; Object.values(a.results||{}).forEach(r=>{ g+=r.got; m+=r.max; }); return { got:g, max:m, pct: m ? Math.round(100*g/m) : 0 }; };
  function nmtStat(list) {
    const t = list.map(sum);
    return { n:list.length, last: t.length ? t[t.length-1].pct : null, best: t.length ? Math.max(...t.map(x=>x.pct)) : null };
  }

  function nmtBlock(title, list) {
    const d = document.createElement("details"); d.className = "nmt-det";
    const st = nmtStat(list);
    d.innerHTML = `<summary><b>${title}</b> · спроб: ${st.n} · остання ${st.last}% · краща ${st.best}%</summary>` +
      `<table class="tbl nmt-t"><thead><tr><th>Дата</th><th>Режим</th><th>Предмети (бали з макс.)</th><th>Разом</th></tr></thead><tbody>` +
      list.slice().reverse().map(a => {
        const t = sum(a);
        const subs = Object.keys(a.results||{}).map(k=>`${SUBJ[k]||k}: <b>${a.results[k].got}</b>/${a.results[k].max}`).join(" · ");
        return `<tr><td>${new Date(a.at).toLocaleString("uk-UA",{day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"})}</td>` +
          `<td>${a.hard ? "підвищена" : "базова"}</td><td class="small">${subs}</td><td><b>${t.got}</b>/${t.max} (${t.pct}%)</td></tr>`;
      }).join("") + `</tbody></table>`;
    return d;
  }

  function renderNmt() {
    const wrap = elc("div","nmt-sec");
    wrap.appendChild(elc("h2",null,"🎯 Тренажер НМТ — результати"));
    const items = Cabinet.list().map(p => ({ title:p.name, list:Cabinet.readNmtAttempts(p.id) }));
    const guest = Cabinet.readNmtAttempts(null);
    if (guest.length) items.push({ title:"Без кабінету (гість на цьому ПК)", list:guest });
    const withData = items.filter(x=>x.list.length);
    if (!withData.length) {
      wrap.appendChild(elc("p","muted","Поки жодної спроби. Тренажер: «Підготовка до НМТ → Тренажер НМТ». Учні здають результати файлом так само, як і роботи курсу."));
      return wrap;
    }
    withData.forEach(x => wrap.appendChild(nmtBlock(x.title, x.list)));
    return wrap;
  }


  /* ---------- Аналітика групи за темами (за протоколами спроб v2) ---------- */
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;" }[c]));
  const TOPICS = () => window.NMT_TOPICS || {};
  const WEAK = 50;       // «проблемна» тема: менше 50 % балів
  const MIN_ITEMS = 2;   // і щонайменше 2 завдання цієї теми в спробі

  /* Для кожного учня — остання спроба з докладним протоколом. Коди С-01… стабільні: за датою створення профілю. */
  function groupData() {
    const people = Cabinet.list().slice().sort((a,b)=> String(a.createdAt||"").localeCompare(String(b.createdAt||"")) || String(a.name).localeCompare(String(b.name)))
      .map(p => ({ name:p.name, list:Cabinet.readNmtAttempts(p.id) }));
    const guest = Cabinet.readNmtAttempts(null);
    if (guest.length) people.push({ name:"Гість", list:guest, guest:true });
    let si = 0, gi = 0;
    const students = [];
    people.forEach(p => {
      const withItems = p.list.filter(a => Array.isArray(a.items) && a.items.length);
      const code = p.guest ? "Г-" + String(++gi).padStart(2,"0") : "С-" + String(++si).padStart(2,"0");
      if (!withItems.length) { students.push({ code, name:p.name, attempts:p.list.length, last:null }); return; }
      const last = withItems[withItems.length-1];
      const byTopic = {};
      last.items.forEach(i => { if (!i.t) return; const b = byTopic[i.t] || (byTopic[i.t] = { got:0, max:0, n:0 }); b.got += i.p; b.max += i.m; b.n++; });
      const s = sum(last);
      students.push({ code, name:p.name, attempts:p.list.length, last:{ id:last.id||null, stage:last.stage||null, upd:last.upd||0, at:last.at, hard:!!last.hard, elective:last.elective, pct:s.pct, got:s.got, max:s.max, items:last.items, byTopic } });
    });
    const topics = {}, qs = {};
    students.forEach(s => {
      if (!s.last) return;
      Object.entries(s.last.byTopic).forEach(([k,b]) => {
        const t = topics[k] || (topics[k] = { got:0, max:0, n:0, risk:[] });
        t.got += b.got; t.max += b.max; t.n += b.n;
        if (b.n >= MIN_ITEMS && b.max && 100*b.got/b.max < WEAK) t.risk.push(s.code);
      });
      s.last.items.forEach(i => { if (!i.q) return; const q = qs[i.q] || (qs[i.q] = { t:i.t, s:i.s, got:0, max:0, n:0 }); q.got += i.p; q.max += i.m; q.n++; });
    });
    return { students, topics, qs };
  }

  const pctOf = o => o.max ? Math.round(100*o.got/o.max) : 0;

  function renderGroup() {
    const wrap = elc("div","nmt-sec");
    wrap.appendChild(elc("h2",null,"📊 Аналітика групи за темами"));
    const g = groupData();
    const have = g.students.filter(s=>s.last);
    if (!have.length) {
      wrap.appendChild(elc("p","muted","Немає докладних результатів. З’явиться, коли студенти здадуть файли після проходження оновленого тренажера (протокол спроби версії 2)."));
      return wrap;
    }
    const TP = TOPICS();
    const rows = Object.entries(g.topics).map(([k,t]) => ({ k, name:(TP[k]&&TP[k].name)||k, subj:SUBJ[(TP[k]||{}).subj]||"", pct:pctOf(t), n:t.n, risk:t.risk })).sort((a,b)=>a.pct-b.pct);
    wrap.appendChild(elc("p","muted small",`Враховано студентів: <b>${have.length}</b> з ${g.students.length} (остання спроба кожного). Проблемна тема — менше ${WEAK}% балів і ≥ ${MIN_ITEMS} завдань теми в спробі. Коди студентів — для анонімного звіту; відповідність кодів іменам нижче.`));
    const tbl = elc("table","tbl nmt-t");
    tbl.innerHTML = `<thead><tr><th>Тема</th><th>Предмет</th><th>Завдань</th><th>Верно</th><th>У зоні ризику</th></tr></thead><tbody>` +
      rows.map(r=>`<tr><td>${esc(r.name)}</td><td class="small">${esc(r.subj)}</td><td style="text-align:center">${r.n}</td>` +
        `<td style="text-align:center"><b style="color:${r.pct<WEAK?'#c8274b':r.pct<75?'#b7791f':'#2f855a'}">${r.pct}%</b></td>` +
        `<td class="small">${r.risk.length ? esc(r.risk.join(", ")) : "—"}</td></tr>`).join("") + `</tbody>`;
    wrap.appendChild(tbl);

    const hard = Object.entries(g.qs).filter(([,q])=>q.n>=2).map(([id,q])=>({ id, t:q.t, pct:pctOf(q), n:q.n })).sort((a,b)=>a.pct-b.pct||b.n-a.n).slice(0,10);
    if (hard.length) {
      const d = document.createElement("details"); d.className = "nmt-det";
      d.innerHTML = `<summary><b>Завдання з найбільшою часткою помилок</b> (де відповідало ≥ 2 студентів)</summary>` +
        `<table class="tbl nmt-t"><thead><tr><th>ID завдання</th><th>Тема</th><th>Верно</th><th>Студентів</th></tr></thead><tbody>` +
        hard.map(h=>`<tr><td><code>${esc(h.id)}</code></td><td class="small">${esc((TP[h.t]&&TP[h.t].name)||h.t||"")}</td><td><b>${h.pct}%</b></td><td>${h.n}</td></tr>`).join("") + `</tbody></table>`;
      wrap.appendChild(d);
    }
    const key = document.createElement("details"); key.className = "nmt-det";
    key.innerHTML = `<summary><b>Коди студентів</b> (тільки для вас, у звіт не потрапляють)</summary>` +
      `<table class="tbl nmt-t"><thead><tr><th>Код</th><th>Студент</th><th>Спроб</th><th>Остання</th></tr></thead><tbody>` +
      g.students.map(s=>`<tr><td><b>${s.code}</b></td><td>${esc(s.name)}</td><td>${s.attempts}</td><td>${s.last ? s.last.pct+"%" : "немає протоколу"}</td></tr>`).join("") + `</tbody></table>`;
    wrap.appendChild(key);

    const btn = elc("button","btn ghost","⬇ Звіт для аналізу (без імен)"); btn.style.marginTop = "10px";
    btn.addEventListener("click", () => exportGroup(g));
    wrap.appendChild(btn);
    const send = elc("button","btn ghost","☁ Відправити звіт у Таблицю"); send.style.cssText = "margin-top:10px;margin-left:8px";
    send.addEventListener("click", () => sendGroup(g, send));
    wrap.appendChild(send);
    wrap.appendChild(cloudBox(g));
    return wrap;
  }

  /* Анонімний звіт: тільки коди, відповіді по id завдань. Файл віддається розробнику для аналізу. */
  function buildReport(g) {
    const TP = TOPICS();
    return {
      kind:"op8-group-report", version:1, generatedAt:new Date().toISOString(),
      topics:Object.entries(g.topics).map(([k,t])=>({ key:k, name:(TP[k]&&TP[k].name)||k, subj:(TP[k]||{}).subj||null, items:t.n, pct:pctOf(t), risk:t.risk })).sort((a,b)=>a.pct-b.pct),
      students:g.students.filter(s=>s.last).map(s=>({
        code:s.code, attempts:s.attempts, attemptId:s.last.id, stage:s.last.stage, upd:s.last.upd, at:s.last.at, hard:s.last.hard, elective:s.last.elective, pct:s.last.pct,
        byTopic:Object.fromEntries(Object.entries(s.last.byTopic).map(([k,b])=>[k,{ got:b.got, max:b.max, n:b.n }])),
        items:s.last.items.map(i=>({ q:i.q, t:i.t, s:i.s, a:i.a, p:i.p, m:i.m, sec:i.sec }))
      }))
    };
  }
  function exportGroup(g) {
    const blob = new Blob([JSON.stringify(buildReport(g),null,1)],{type:"application/json"});
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
    a.download = "OP8_zvit_hrupy_" + new Date().toISOString().slice(0,10) + ".json";
    document.body.appendChild(a); a.click(); a.remove();
    toast("Звіт без імен збережено", "t-success");
  }
  const SEND_ERR = { bad_key:"неправильний ключ", bad_payload:"сервер не прийняв формат звіту", bad_action:"невідома дія", too_big:"звіт завеликий" };
  async function sendGroup(g, btn) {
    if (!window.Sync || !Sync.isEnabled()) { toast("Хмару не налаштовано: впишіть адресу й ключ нижче", "t-warn"); return; }
    btn.disabled = true; const old = btn.textContent; btn.textContent = "Надсилаю…";
    try {
      const r = await Sync.pushReport(buildReport(g));
      if (r && r.ok) toast(`Відправлено: нових спроб ${r.added}, вже були ${r.skipped}`, "t-success");
      else toast("Не відправлено: " + ((r && (SEND_ERR[r.error] || r.error)) || "невідома помилка"), "t-error");
    } catch (e) { toast("Немає зв’язку з Таблицею (" + e.message + "). Збережіть файл-звіт і віднесіть його іншим шляхом.", "t-error"); }
    btn.disabled = false; btn.textContent = old;
  }
  function cloudBox(g) {
    const d = document.createElement("details"); d.className = "nmt-det";
    d.innerHTML = `<summary><b>☁ Відправка звіту в Google Таблицю</b> ${window.Sync && Sync.isEnabled() ? "· налаштовано" : "· не налаштовано"}</summary>
      <div class="muted small" style="margin:8px 0">Потрібен інтернет. Відправляються лише коди студентів і відповіді за номерами завдань — без імен. Адреса й ключ зберігаються тільки на цьому комп’ютері.</div>
      <input class="fld" id="cu" placeholder="Адреса веб-застосунку (https://script.google.com/…)" style="width:100%;margin-bottom:6px">
      <input class="fld" id="ck" placeholder="Ключ" type="password" autocomplete="off" style="width:100%;margin-bottom:8px">
      <button class="btn ghost" id="cs">Зберегти налаштування</button> <button class="btn ghost" id="cp">Перевірити зв’язок</button> <button class="btn ghost" id="cx">Вимкнути</button>`;
    if (window.Sync) d.querySelector("#cu").value = Sync.url() || "";
    d.querySelector("#cs").onclick = () => { Sync.configure(d.querySelector("#cu").value, d.querySelector("#ck").value || null); d.querySelector("#ck").value = ""; toast("Збережено", "t-success"); render(); };
    d.querySelector("#cp").onclick = async () => { try { const r = await Sync.ping(); toast(r && r.ok ? "Зв’язок є, ключ підходить" : "Ключ не підійшов або сервер відхилив запит", r && r.ok ? "t-success" : "t-error"); } catch (e) { toast("Немає зв’язку: " + e.message, "t-error"); } };
    d.querySelector("#cx").onclick = () => { Sync.disable(); toast("Вимкнено", "t-success"); render(); };
    return d;
  }

  function row(p) {
    const prog = Cabinet.readProgress(p.id);
    const s = Certificate.summarize(prog);
    const lv = Certificate.level(s);
    const tr = elc("tr");
    tr.innerHTML = `
      <td><b>${p.name}</b><div class="muted small">${p.group||""}</div></td>
      <td style="text-align:center">${s.completed}/${s.total}</td>
      <td style="text-align:center">${s.quizAvgPercent}%</td>
      <td><span class="lvl lvl${lv.key}">Р${lv.key}</span> ${lv.label}</td>
      <td class="small" style="text-align:center">${(()=>{ const n = nmtStat(Cabinet.readNmtAttempts(p.id)); return n.n ? `<b>${n.last}%</b><div class="muted">краща ${n.best}% · ${n.n} сп.</div>` : "—"; })()}</td>
      <td style="text-align:right; white-space:nowrap">
        <a class="btn ghost" href="certificate/sertyfikat.html?id=${encodeURIComponent(p.id)}">Сертифікат</a>
        <button class="iconbtn" data-pin="${p.id}" title="Скинути PIN">🔑</button>
        <button class="iconbtn" data-del="${p.id}" title="Видалити профіль">🗑</button>
      </td>`;
    return tr;
  }

  function openPinReset(id, name) {
    const overlay = elc("div","pin-overlay"); overlay.id="pinResetOverlay";
    const box = elc("div","pin-box");
    box.appendChild(elc("h2",null,"🔑 Змінити PIN"));
    box.appendChild(elc("p","pin-sub","Учень: " + name));
    const inp = elc("input","fld"); inp.type="password"; inp.inputMode="numeric";
    inp.maxLength=4; inp.placeholder="Новий PIN (або порожньо — без PIN)"; inp.autocomplete="off";
    box.appendChild(inp);
    const actions = elc("div","pin-actions");
    const cancel = elc("button","btn ghost","Скасувати");
    const ok = elc("button","btn primary","Зберегти");
    actions.appendChild(cancel); actions.appendChild(ok);
    box.appendChild(actions);
    overlay.appendChild(box);
    overlay.addEventListener("click", e=>{ if(e.target===overlay) overlay.remove(); });
    document.body.appendChild(overlay);
    requestAnimationFrame(()=>inp.focus());
    ok.addEventListener("click", ()=>{
      Cabinet.setPin(id, inp.value);
      overlay.remove();
      toast("PIN учня змінено", "t-success");
    });
    cancel.addEventListener("click", ()=>overlay.remove());
    inp.addEventListener("keydown", e=>{ if(e.key==="Enter") ok.click(); });
  }

  function exportCSV() {
    const list = Cabinet.list();
    if (!list.length) { toast("Немає жодного учня", "t-warn"); return; }
    const rows = [["Імʼя","Група","Модулів","Із","Тести %","Рівень","Мітка рівня","НМТ спроб","НМТ остання %","НМТ краща %"]];
    list.forEach(p=>{
      const prog = Cabinet.readProgress(p.id);
      const s = Certificate.summarize(prog);
      const lv = Certificate.level(s);
      const n = nmtStat(Cabinet.readNmtAttempts(p.id));
      rows.push([p.name, p.group||"", s.completed, s.total, s.quizAvgPercent, "Р"+lv.key, lv.label, n.n, n.last==null?"":n.last, n.best==null?"":n.best]);
    });
    const csv = "﻿" + rows.map(r=>r.map(c=>'"'+String(c).replace(/"/g,'""')+'"').join(",")).join("\r\n");
    const blob = new Blob([csv],{type:"text/csv;charset=utf-8"});
    const a = document.createElement("a"); a.href=URL.createObjectURL(blob);
    a.download="OP8_students.csv"; document.body.appendChild(a); a.click(); a.remove();
    toast("CSV завантажено — відкрий у Excel", "t-success");
  }

  function printAll() {
    const list = Cabinet.list();
    if (!list.length) { toast("Немає жодного учня", "t-warn"); return; }
    const ids = list.map(p=>encodeURIComponent(p.id)).join(",");
    window.open("certificate/sertyfikat.html?ids="+ids, "_blank");
  }

  function render() {
    root.innerHTML = "";
    const list = Cabinet.list();

    const head = elc("div");
    head.innerHTML = `<h1>Кабінет викладача</h1>
      <p class="muted">Учнів на цьому комп'ютері: <b>${list.length}</b>. Дані зберігаються локально й не передаються в інтернет.</p>`;
    if (list.length) {
      const csvBtn = elc("button","btn ghost","⬇ Завантажити таблицю CSV");
      csvBtn.style.marginRight = "8px";
      csvBtn.addEventListener("click", exportCSV);
      head.appendChild(csvBtn);
      const printBtn = elc("button","btn ghost","🖨 Всі сертифікати");
      printBtn.addEventListener("click", printAll);
      head.appendChild(printBtn);
    }
    root.appendChild(head);

    // імпорт
    const imp = elc("div","callout info");
    imp.innerHTML = `<div class="c-title">⬆ Імпорт робіт учнів (файли .json — можна кілька одразу)</div>
      <div class="muted small">Обери один або кілька файлів, які учні здали (з флешки).</div>`;
    const file = elc("input"); file.type="file"; file.accept="application/json,.json"; file.multiple=true; file.className="fld";
    file.addEventListener("change", e=>{
      const files = Array.from(e.target.files||[]); if(!files.length) return;
      let ok=0, fail=0, pending=files.length;
      const done = ()=>{ render(); toast("Імпортовано: "+ok+(fail?(" · не вдалося: "+fail):""), fail?"t-warn":"t-success"); };
      files.forEach(f=>{
        const r = new FileReader();
        r.onload = ()=>{ try { Cabinet.importProfile(JSON.parse(r.result), ""); ok++; } catch(err){ fail++; }
          if(--pending===0) done(); };
        r.onerror = ()=>{ fail++; if(--pending===0) done(); };
        r.readAsText(f);
      });
    });
    imp.appendChild(file);
    root.appendChild(imp);

    // таблиця
    if(!list.length){ root.appendChild(elc("p","muted","Поки немає жодного учня. Учні створюють кабінети на головній сторінці курсу.")); root.appendChild(renderGroup()); root.appendChild(renderNmt()); return; }
    const table = elc("table","tbl");
    table.innerHTML = `<thead><tr>
      <th>Учень</th><th>Модулі</th><th>Тести</th><th>Рівень</th><th>НМТ</th><th></th></tr></thead>`;
    const tb = elc("tbody");
    list.forEach(p=> tb.appendChild(row(p)));
    table.appendChild(tb);
    root.appendChild(table);
    root.appendChild(renderGroup()); root.appendChild(renderNmt());

    table.addEventListener("click", e=>{
      const pinId = e.target.getAttribute && e.target.getAttribute("data-pin");
      if (pinId) {
        const prof = Cabinet.getProfile(pinId);
        openPinReset(pinId, prof ? prof.name : "");
        return;
      }
      const id = e.target.getAttribute && e.target.getAttribute("data-del");
      if(id && confirm("Видалити профіль цього учня з цього комп'ютера?")){ Cabinet.remove(id); render(); }
    });
  }

  // тема
  (function(){ try{ document.documentElement.setAttribute("data-theme", localStorage.getItem("op8.theme")||"light"); }catch(e){} })();
  render();
})();
