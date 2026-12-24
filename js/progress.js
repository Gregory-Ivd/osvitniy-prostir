/* ============================================================
   progress.js — прогрес і телеметрія (localStorage, офлайн)
   Збирає дані для майбутньої «Карти індивідуального плану та успішності».
   ============================================================ */
(function () {
  // Ключ привʼязаний до активного профілю кабінету (спільні ПК → кілька учнів).
  function KEYf() {
    const C = window.Cabinet;
    const id = C && C.activeId && C.activeId();
    return id ? C.progKey(id) : (window.OP8_NS || "op8") + ".progress.v1::guest";
  }

  const blank = () => ({
    learner: { name: "", group: "" },
    modules: {},          // id -> {visited, completed, reflection}
    quiz: {},             // id -> {best, total, attempts, lastScore}
    typing: {},           // lessonId -> {bestCpm, bestAcc, attempts, lastCpm, lastAcc}
    simulators: {},       // simId -> {done, attempts, doneAt}
    signals: {            // сигнали самостійності (телеметрія)
      hintsUsed: 0,       // скільки разів відкрито підказку
      optionalDone: 0,    // виконані опційні/просунуті задачі
      selfTaskDone: 0     // виконані задачі «сам собі вчитель»
    },
    survey: null,         // {rating, useful[], hard[], nps, comment, submittedAt}
    startedAt: null,
    updatedAt: null
  });

  let state = load();

  function load() {
    try {
      const raw = localStorage.getItem(KEYf());
      if (raw) {
        const parsed = JSON.parse(raw);
        const b = blank();
        const merged = Object.assign(b, parsed);
        merged.signals    = Object.assign(b.signals, parsed.signals || {});
        merged.modules    = parsed.modules    || {};
        merged.quiz       = parsed.quiz       || {};
        merged.typing     = parsed.typing     || {};
        merged.simulators = parsed.simulators || {};
        return merged;
      }
    } catch (e) { /* ignore */ }
    return blank();
  }
  function save() {
    state.updatedAt = stamp();
    if (!state.startedAt) state.startedAt = state.updatedAt;
    try { localStorage.setItem(KEYf(), JSON.stringify(state)); } catch (e) {
      if (!window._op8QuotaToast) {
        window._op8QuotaToast = true;
        const t = document.createElement("div");
        t.textContent = "⚠️ Пам’ять пристрою заповнена — прогрес не зберігається. Очистіть кеш браузера.";
        t.style.cssText = "position:fixed;bottom:16px;left:50%;transform:translateX(-50%);background:#c0392b;color:#fff;padding:10px 18px;border-radius:8px;font-size:.85rem;z-index:9999;max-width:90vw;text-align:center;box-shadow:0 4px 16px rgba(0,0,0,.3)";
        document.body.appendChild(t);
        setTimeout(()=>{t.remove();window._op8QuotaToast=false;},8000);
      }
    }
  }
  // дата без Date.now-залежності в коді движка не потрібна — беремо реальний час браузера користувача
  function stamp() { return new Date().toISOString(); }

  function mod(id) { return (state.modules[id] = state.modules[id] || { visited:false, completed:false, reflection:"" }); }

  const Progress = {
    raw: () => state,
    setLearner(name, group) { state.learner = { name: name||"", group: group||"" }; save(); },

    visit(id) { mod(id).visited = true; save(); },
    complete(id) { const m = mod(id); m.visited = true; m.completed = true; save(); },
    isCompleted(id) { return !!(state.modules[id] && state.modules[id].completed); },

    setReflection(id, text) { mod(id).reflection = text || ""; save(); },
    getReflection(id) { return (state.modules[id] && state.modules[id].reflection) || ""; },

    setQuiz(id, score, total) {
      const q = (state.quiz[id] = state.quiz[id] || { best:0, total:total, attempts:0, lastScore:0 });
      q.attempts += 1; q.lastScore = score; q.total = total;
      if (score > q.best) q.best = score;
      save();
    },
    getQuiz(id) { return state.quiz[id] || null; },

    /* Тренажер сліпого набору: зберігаємо найкращий результат на кожен урок. */
    setTyping(lessonId, rec) {
      const t = (state.typing[lessonId] = state.typing[lessonId] || { bestCpm:0, bestAcc:0, attempts:0, lastCpm:0, lastAcc:0 });
      t.attempts += 1; t.lastCpm = rec.cpm||0; t.lastAcc = rec.acc||0;
      if ((rec.cpm||0) > t.bestCpm) t.bestCpm = rec.cpm||0;
      if ((rec.acc||0) > t.bestAcc) t.bestAcc = rec.acc||0;
      save();
      return t;
    },
    getTyping(lessonId) { return state.typing[lessonId] || null; },

    setSimulatorDone(simId) {
      const s = (state.simulators[simId] = state.simulators[simId] || { done:false, attempts:0, doneAt:null });
      s.attempts += 1; s.done = true; s.doneAt = stamp(); save();
    },
    getSimulatorDone(simId) { return state.simulators[simId] || null; },
    simulatorsDoneCount() { return Object.values(state.simulators).filter(s => s.done).length; },

    addHint() { state.signals.hintsUsed += 1; save(); },
    addOptional() { state.signals.optionalDone += 1; save(); },
    addSelfTask() { state.signals.selfTaskDone += 1; save(); },

    completedCount() { return Object.values(state.modules).filter(m => m.completed).length; },

    /* Зведення для сертифіката/карти профілю (використається пізніше). */
    summary(totalModules) {
      const done = this.completedCount();
      const quizzes = Object.entries(state.quiz).map(([id,q]) => ({ id, best:q.best, total:q.total }));
      const avg = quizzes.length
        ? Math.round(100 * quizzes.reduce((a,q)=>a+(q.total?q.best/q.total:0),0) / quizzes.length)
        : 0;
      return {
        learner: state.learner,
        completed: done, totalModules: totalModules || 13,
        quizAvgPercent: avg,
        signals: { ...state.signals },
        startedAt: state.startedAt, updatedAt: state.updatedAt
      };
    },

    setModuleRating(id, data) {
      const m = mod(id);
      m.rating = Object.assign({ ratedAt: stamp() }, data);
      save();
    },
    getModuleRating(id) { return (state.modules[id] && state.modules[id].rating) || null; },

    setSurvey(data) { state.survey = Object.assign({ submittedAt: stamp() }, data); save(); },
    getSurvey() { return state.survey || null; },

    reset() { state = blank(); save(); },

    /* Перечитати стан після зміни активного профілю (вхід/вихід). */
    rebind() { state = load(); }
  };

  window.Progress = Progress;
})();
