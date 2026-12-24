/* ============================================================
   quiz.js — рушій тестів. Рендерить питання, перевіряє, пише в Progress.
   Типи питань:
     single (за замовчуванням): { q, options:[...], answer:0, explain }
     match  (як у НМТ, «доберіть відповідність»):
            { type:"match", q, rows:["1 ...","2 ..."], cols:["А ...","Б ..."], answer:[1,0], explain }
            answer[i] — індекс колонки для рядка i; кожен вірний рядок = 1 бал.
     num    (коротка числова відповідь): { type:"num", q, answer:-35, explain }
            Кома = крапка; мінус — перед числом.
   Бали: single = 1, match = кількість рядків, num = 1.
   ============================================================ */
(function () {
  function el(tag, cls, html) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html != null) n.innerHTML = html;
    return n;
  }
  const LETTERS = "АБВГД";

  function weight(item) {
    return item.type === "match" ? item.rows.length : 1;
  }
  function normNum(s) {
    return String(s).trim().replace(/\s+/g, "").replace(/[−–—]/g, "-").replace(",", ".");
  }

  function render(container, questions, moduleId, onResult) {
    container.innerHTML = "";
    if (!questions || !questions.length) return;

    const wrap = el("div", "quiz");
    wrap.appendChild(el("h2", null, "✔ Перевір себе"));
    const qNodes = [];

    questions.forEach((item, qi) => {
      const q = el("div", "q");
      q.appendChild(el("div", "qtext", `${qi + 1}. ${item.q}`));

      if (item.type === "match") {
        const tbl = el("div", "match-table");
        const cols = el("div", "match-cols"); cols.style.cssText = "margin-top:10px;line-height:1.7";
        item.cols.forEach((c, ci) => cols.appendChild(el("div", null, `<strong>${LETTERS[ci]}</strong> ${c}`)));
        item.rows.forEach((r, ri) => {
          const row = el("div", "match-row"); row.style.cssText = "margin:8px 0";
          row.appendChild(el("span", "match-text", r));
          const sel = el("select");
          sel.dataset.ri = ri; sel.style.cssText = "margin:0 8px;padding:6px 10px;font-size:1rem;min-width:70px";
          sel.appendChild(el("option", null, "—")).value = "";
          item.cols.forEach((c, ci) => { const o = el("option", null, LETTERS[ci]); o.value = ci; sel.appendChild(o); });
          row.appendChild(sel);
          row.appendChild(el("span", "match-mark"));
          tbl.appendChild(row);
        });
        q.appendChild(tbl);
        q.appendChild(cols);
      } else if (item.type === "num") {
        const inp = el("input", "num-input");
        inp.type = "text"; inp.inputMode = "decimal"; inp.autocomplete = "off";
        inp.placeholder = "Відповідь"; inp.style.cssText = "max-width:180px;padding:8px 10px;font-size:1rem";
        q.appendChild(inp);
      } else {
        (item.options || []).forEach((opt, oi) => {
          const label = el("label", "opt");
          const input = el("input");
          input.type = "radio"; input.name = `${moduleId}-q${qi}`; input.value = oi;
          label.appendChild(input);
          label.appendChild(el("span", null, opt));
          q.appendChild(label);
        });
      }
      q.appendChild(el("div", "explain", item.explain || ""));
      wrap.appendChild(q);
      qNodes.push(q);
    });

    const bar = el("div");
    const checkBtn = el("button", "btn primary", "Перевірити");
    const result = el("div", "progress-label");
    result.style.marginTop = "10px";
    bar.appendChild(checkBtn);
    bar.appendChild(result);
    wrap.appendChild(bar);
    container.appendChild(wrap);

    let graded = false;
    const total = questions.reduce((s, it) => s + weight(it), 0);

    function gradeOne(item, q) {
      q.classList.add("answered");
      if (item.type === "match") {
        let pts = 0;
        q.querySelectorAll("select").forEach(sel => {
          const ri = +sel.dataset.ri, mark = sel.parentNode.querySelector(".match-mark");
          const ok = sel.value !== "" && +sel.value === item.answer[ri];
          if (ok) pts++;
          mark.textContent = ok ? " ✓" : ` ✗ (правильно: ${LETTERS[item.answer[ri]]})`;
          mark.style.color = ok ? "var(--ok,#2E9E5B)" : "var(--bad,#c0392b)";
          sel.disabled = true;
        });
        return pts;
      }
      if (item.type === "num") {
        const inp = q.querySelector("input");
        const ok = normNum(inp.value) !== "" && Math.abs(parseFloat(normNum(inp.value)) - item.answer) < 1e-9;
        inp.style.borderColor = ok ? "#2E9E5B" : "#c0392b";
        inp.disabled = true;
        if (!ok) q.querySelector(".qtext").insertAdjacentHTML("beforeend", ` <em style="color:#c0392b">(правильно: ${String(item.answer).replace(".", ",")})</em>`);
        return ok ? 1 : 0;
      }
      const chosen = q.querySelector("input:checked");
      const opts = q.querySelectorAll(".opt");
      opts.forEach(o => o.classList.remove("correct", "wrong"));
      let pts = 0;
      if (chosen) {
        const ci = +chosen.value;
        if (ci === item.answer) { pts = 1; opts[ci].classList.add("correct"); }
        else { opts[ci].classList.add("wrong"); opts[item.answer].classList.add("correct"); }
      } else {
        opts[item.answer].classList.add("correct");
      }
      q.querySelectorAll("input").forEach(i => i.disabled = true);
      return pts;
    }

    function resetOne(item, q) {
      q.classList.remove("answered");
      q.querySelectorAll(".opt").forEach(o => o.classList.remove("correct", "wrong"));
      q.querySelectorAll("input").forEach(i => { i.disabled = false; if (i.type === "radio") i.checked = false; else { i.value = ""; i.style.borderColor = ""; } });
      q.querySelectorAll("select").forEach(s => { s.disabled = false; s.value = ""; });
      q.querySelectorAll(".match-mark").forEach(m => m.textContent = "");
      const hint = q.querySelector(".qtext em"); if (hint) hint.remove();
    }

    checkBtn.addEventListener("click", () => {
      if (!graded) {
        let score = 0;
        questions.forEach((item, qi) => { score += gradeOne(item, qNodes[qi]); });
        if (!window._demo && window.Progress) Progress.setQuiz(moduleId, score, total);
        const pct = Math.round(100 * score / total);
        result.textContent = `Результат: ${score} із ${total} балів (${pct}%). ` +
          (pct >= 70 ? "Добре! Можна рухатися далі." : "Переглянь матеріал і спробуй ще.");
        checkBtn.textContent = "Спробувати ще";
        graded = true;
        if (onResult) onResult(score, total);
      } else {
        questions.forEach((item, qi) => resetOne(item, qNodes[qi]));
        result.textContent = "";
        checkBtn.textContent = "Перевірити";
        graded = false;
      }
    });
  }

  window.Quiz = { render };
})();
