/* updates-ui.js — сторінка onovlennya.html: встановлення пакетів з файлу чи з інтернету, відкат. */
(function () {
  const MANIFEST = "https://gregory-ivd.github.io/osvitniy-prostir/updates/manifest.json";
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;" }[c]));
  const logEl = $("#log");
  function log(msg, cls) {
    if (logEl.classList.contains("muted")) { logEl.classList.remove("muted"); logEl.innerHTML = ""; }
    logEl.insertAdjacentHTML("beforeend", `<div class="${cls || ""}">${esc(new Date().toLocaleTimeString("uk-UA"))} · ${esc(msg)}</div>`);
  }

  function renderState() {
    const list = Updates.list();
    $("#state").innerHTML = `<p>Матеріали на цьому комп’ютері: <b>${Updates.installedLevel() ? "оновлення №" + Updates.installedLevel() : "базова версія"}</b>.</p>` +
      (list.length ? `<table class="tbl"><thead><tr><th>№</th><th>Назва</th><th>Вміст</th><th>Встановлено</th><th></th></tr></thead><tbody>` +
        list.map(p => `<tr><td><b>${p.v}</b></td><td>${esc(p.name)}<div class="muted small">${esc(p.notes)}</div></td>` +
          `<td class="small">завдань: ${p.counts.bank}${p.counts.modules ? ", модулів: " + p.counts.modules : ""}${p.counts.exams ? ", тестів етапів: " + p.counts.exams : ""}${p.counts.remove ? ", вилучено: " + p.counts.remove : ""}</td>` +
          `<td class="small">${p.installedAt ? new Date(p.installedAt).toLocaleString("uk-UA") : "—"}</td>` +
          `<td><button class="btn ghost" data-rm="${p.v}">Видалити</button></td></tr>`).join("") + `</tbody></table>`
        : `<p class="muted">Оновлень ще не встановлено.</p>`);
    $("#state").querySelectorAll("[data-rm]").forEach(b => b.onclick = () => {
      if (!confirm("Видалити оновлення №" + b.dataset.rm + "? Програма повернеться до стану без нього. Результати студентів не змінюються.")) return;
      Updates.remove(+b.dataset.rm); log("Видалено оновлення №" + b.dataset.rm + ". Перезавантажте сторінки тренажера.", "ok"); renderState();
    });
  }

  function installObj(obj, label) {
    const r = Updates.install(obj);
    if (r.ok) log(`✓ ${label}: оновлення №${obj.v} «${obj.name}» ${r.replaced ? "перевстановлено" : "встановлено"}.`, "ok");
    else log(`✗ ${label}: не встановлено.\n   - ` + r.errors.slice(0, 8).join("\n   - ") + (r.errors.length > 8 ? "\n   … ще " + (r.errors.length - 8) : ""), "err");
    return r.ok;
  }

  $("#file").addEventListener("change", e => {
    const files = Array.from(e.target.files || []); let left = files.length;
    files.forEach(f => {
      const rd = new FileReader();
      rd.onload = () => { try { installObj(JSON.parse(rd.result), f.name); } catch (err) { log("✗ " + f.name + ": не вдалося прочитати файл (" + err.message + ")", "err"); } if (!--left) { renderState(); e.target.value = ""; } };
      rd.onerror = () => { log("✗ " + f.name + ": помилка читання", "err"); if (!--left) renderState(); };
      rd.readAsText(f);
    });
  });

  function saveFile(name, json) {
    if (window.electronAPI && window.electronAPI.saveResults) {
      return window.electronAPI.saveResults(name, json).then(res => {
        if (res && res.ok) log("Файл збережено: " + res.path + (res.usb ? " (на флешку)" : ""), "ok");
        else if (!(res && res.canceled)) log("Не вдалося зберегти" + (res && res.error ? ": " + res.error : "."), "err");
      });
    }
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove(); log("Файл завантажено: " + name, "ok");
  }

  $("#check").onclick = async () => {
    const box = $("#remote"); box.innerHTML = `<p class="muted">Перевіряю…</p>`;
    try {
      const m = await (await fetch(MANIFEST + "?t=" + Date.now(), { cache: "no-store" })).json();
      const have = new Set(Updates.list().map(p => p.v));
      const fresh = (m.packs || []).filter(p => !have.has(p.v));
      if (!fresh.length) { box.innerHTML = `<p class="ok">Нових оновлень немає. Остання доступна: №${m.latest || 0}.</p>`; return; }
      box.innerHTML = `<table class="tbl"><thead><tr><th>№</th><th>Назва</th><th></th></tr></thead><tbody>` + fresh.map(p =>
        `<tr><td><b>${p.v}</b></td><td>${esc(p.name)}<div class="muted small">${esc(p.notes || "")}</div></td>` +
        `<td><button class="btn" data-i="${p.v}">Встановити тут</button> <button class="btn ghost" data-s="${p.v}">Зберегти на флешку</button></td></tr>`).join("") + `</tbody></table>`;
      const get = async v => { const p = fresh.find(x => x.v === v); const url = new URL(p.file, MANIFEST).href; const txt = await (await fetch(url + "?t=" + Date.now(), { cache: "no-store" })).text(); return { p, txt }; };
      box.querySelectorAll("[data-i]").forEach(b => b.onclick = async () => { try { const { p, txt } = await get(+b.dataset.i); if (installObj(JSON.parse(txt), "інтернет")) { renderState(); b.disabled = true; } } catch (e) { log("✗ Завантаження не вдалося: " + e.message, "err"); } });
      box.querySelectorAll("[data-s]").forEach(b => b.onclick = async () => { try { const { p, txt } = await get(+b.dataset.s); await saveFile("OP8_update_" + p.v + ".json", txt); } catch (e) { log("✗ Завантаження не вдалося: " + e.message, "err"); } });
    } catch (e) { box.innerHTML = `<p class="err">Немає зв’язку із сервером оновлень (${esc(e.message)}). Перевірте інтернет або скористайтеся файлом із флешки.</p>`; }
  };

  renderState();
})();
