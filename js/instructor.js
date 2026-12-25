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
    if(!list.length){ root.appendChild(elc("p","muted","Поки немає жодного учня. Учні створюють кабінети на головній сторінці курсу.")); root.appendChild(renderNmt()); return; }
    const table = elc("table","tbl");
    table.innerHTML = `<thead><tr>
      <th>Учень</th><th>Модулі</th><th>Тести</th><th>Рівень</th><th>НМТ</th><th></th></tr></thead>`;
    const tb = elc("tbody");
    list.forEach(p=> tb.appendChild(row(p)));
    table.appendChild(tb);
    root.appendChild(table);
    root.appendChild(renderNmt());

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
