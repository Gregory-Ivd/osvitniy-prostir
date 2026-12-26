/* ============================================================
   cabinet.js — локальні кабінети учнів (офлайн, для спільних ПК).
   Кілька профілів на одній машині, вхід за іменем + PIN,
   експорт/імпорт профілю файлом. Дані не покидають пристрій.
   PIN — лише захист від випадкового перегляду, НЕ криптостійкий.
   ============================================================ */
(function () {
  const REG_KEY = "op8.cabinets.v1";
  const progKey = (id) => (window.OP8_NS || "op8") + ".progress.v1::" + id;  // OP8_NS задає окремий трек (напр. nmt.html)

  // НМТ-тренажер завжди пише у свій простір імен, незалежно від того, з якої сторінки викликано кабінет
  const nmtProgKey = (id) => "op8nmt.progress.v1::" + id;
  const nmtAttKey  = (id) => "op8nmt.attempts.v1::" + (id || "guest");
  const readJSON = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };

  function loadReg() {
    try { return Object.assign({ profiles:{}, active:null }, JSON.parse(localStorage.getItem(REG_KEY) || "{}")); }
    catch (e) { return { profiles:{}, active:null }; }
  }
  function saveReg(r) { try { localStorage.setItem(REG_KEY, JSON.stringify(r)); } catch (e) {} }

  // простий хеш (djb2) — не для безпеки, лише щоб PIN не лежав відкрито
  function hash(str) {
    let h = 5381; for (let i=0;i<str.length;i++) h = ((h<<5)+h) ^ str.charCodeAt(i);
    return (h >>> 0).toString(36);
  }
  function uid(name) {
    return name.trim().toLowerCase().replace(/\s+/g,"-").replace(/[^a-zа-яіїєґ0-9-]/gi,"")
      .slice(0,24) + "-" + hash(name + Math.random().toString());
  }
  function now() { return new Date().toISOString(); }

  let reg = loadReg();

  // Захист від ін'єкції через підмінений файл/введення: прибираємо кутові дужки й
  // обмежуємо довжину. Імʼя/група виводяться як innerHTML — тож знешкоджуємо на вході.
  const clean = s => String(s == null ? "" : s).replace(/[<>]/g, "").trim().slice(0, 80);

  const Cabinet = {
    list() {
      return Object.values(reg.profiles).map(p => ({ id:p.id, name:p.name, group:p.group }));
    },
    activeId() { return reg.active; },
    active() { return reg.active ? reg.profiles[reg.active] : null; },

    create(name, group, pin) {
      name = clean(name); group = clean(group);
      if (!name) throw new Error("Вкажіть імʼя");
      const id = uid(name);
      reg.profiles[id] = { id, name, group, pin: hash(String(pin||"")), createdAt: now() };
      reg.active = id; saveReg(reg);
      return id;
    },
    login(id, pin) {
      const p = reg.profiles[id];
      if (!p) return false;
      if (p.pin && p.pin !== hash(String(pin||""))) return false;
      reg.active = id; saveReg(reg);
      return true;
    },
    logout() { reg.active = null; saveReg(reg); },

    setPin(id, newPin) {
      const p = reg.profiles[id]; if (!p) return false;
      p.pin = hash(String(newPin || ""));
      saveReg(reg); return true;
    },

    remove(id) {
      delete reg.profiles[id];
      try { localStorage.removeItem(progKey(id)); localStorage.removeItem("op8.progress.v1::" + id); localStorage.removeItem(nmtProgKey(id)); localStorage.removeItem(nmtAttKey(id)); } catch(e) {}
      if (reg.active === id) reg.active = null;
      saveReg(reg);
    },

    /* Пакет профілю: курс + трек НМТ + спроби тренажера НМТ. id=null — гість (спроби без кабінету). */
    buildPack(id, guestName) {
      const p = id ? reg.profiles[id] : null;
      if (id && !p) return null;
      return {
        kind:"op8-profile", version:2,
        profile: p ? { name:p.name, group:p.group, createdAt:p.createdAt } : { name: clean(guestName) || "Гість", group:"", createdAt: now() },
        progress: id ? readJSON("op8.progress.v1::" + id, {}) : {},
        nmtProgress: id ? readJSON(nmtProgKey(id), {}) : {},
        nmtAttempts: readJSON(nmtAttKey(id), []),
        exportedAt: now()
      };
    },

    /* Експорт профілю (meta + прогрес + спроби НМТ) у файл. */
    exportProfile(id, guestName) {
      id = (id === null) ? null : (id || reg.active);
      const data = this.buildPack(id, guestName); if (!data) return;
      const json = JSON.stringify(data, null, 2);
      const filename = "OP8_" + (data.profile.name||"учень").replace(/\s+/g,"_") + ".json";
      // Десктоп (Electron) — нативне збереження на флешку; браузер — завантаження файлу.
      const notify = window.toast || ((m) => alert(m));
      if (window.electronAPI && window.electronAPI.saveResults) {
        window.electronAPI.saveResults(filename, json).then(res => {
          if (res && res.ok) notify("Збережено: " + res.path + (res.usb ? " (на флешку)" : ""), "t-success");
          else if (!(res && res.canceled)) notify("Не вдалося зберегти" + (res && res.error ? ": " + res.error : "."), "t-error");
        });
        return;
      }
      // Android WebView не підтримує blob-download — показуємо явне повідомлення
      if (window.Capacitor && window.Capacitor.isNativePlatform()) {
        notify("На Android збереження файлу недоступне. Попросіть викладача імпортувати дані через кабінет викладача.", "t-warn");
        return;
      }
      const blob = new Blob([json], { type:"application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      document.body.appendChild(a); a.click(); a.remove();
    },

    /* Імпорт профілю з файлу (повертає id). Той самий учень (імʼя + дата створення) оновлюється, а не дублюється. */
    importProfile(obj, pin) {
      if (!obj || obj.kind !== "op8-profile") throw new Error("Невірний файл профілю");
      const name = clean(obj.profile?.name) || "Учень";
      const created = obj.profile?.createdAt || now();
      const same = Object.values(reg.profiles).find(p => p.name.toLowerCase() === name.toLowerCase() && p.createdAt === created);
      const id = same ? same.id : uid(name);
      if (!same) reg.profiles[id] = { id, name, group: clean(obj.profile?.group), pin: hash(String(pin||"")), createdAt: created };
      try {
        localStorage.setItem("op8.progress.v1::" + id, JSON.stringify(obj.progress || {}));
        if (obj.nmtProgress) localStorage.setItem(nmtProgKey(id), JSON.stringify(obj.nmtProgress));
        if (Array.isArray(obj.nmtAttempts)) {
          /* зливаємо з наявними спробами за id (старі файли без id — за часом); дублікати пропускаємо */
          const have = readJSON(nmtAttKey(id), []), seen = new Set(), merged = have.slice();
          have.forEach(a => { if (a.id) seen.add(a.id); if (a.at) seen.add(a.at); });
          obj.nmtAttempts.forEach(a => {
            if (!a || !(a.id || a.at) || (a.id && seen.has(a.id)) || (a.at && seen.has(a.at))) return;
            if (a.id) seen.add(a.id); if (a.at) seen.add(a.at); merged.push(a);
          });
          merged.sort((x, y) => String(x.at).localeCompare(String(y.at)));
          localStorage.setItem(nmtAttKey(id), JSON.stringify(merged.slice(-30)));
        }
      } catch(e){}
      saveReg(reg);
      return id;
    },

    getProfile(id) { return reg.profiles[id] || null; },
    readProgress(id) {
      try { return JSON.parse(localStorage.getItem(progKey(id)) || "{}"); } catch(e) { return {}; }
    },

    readNmtAttempts(id) { return readJSON(nmtAttKey(id), []); },
    progKey
  };

  window.Cabinet = Cabinet;
})();
