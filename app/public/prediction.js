/*
 * Cycle — ядро прогноза начала месячных.
 *
 * Чистый модуль: не знает про DOM, localStorage и глобальное состояние.
 * Работает в браузере (window.CyclePrediction) и в Node (require) — для тестов.
 *
 *   CyclePrediction.predict({
 *     starts: ["2025-01-03", "2025-01-31", ...],   // даты начала месячных
 *     today: "2025-03-10",
 *     periodLength: 5,                              // средняя длительность месячных (необязательно)
 *     excludeStarts: ["2025-01-31"]                 // циклы, которые пользователь исключил вручную (необязательно)
 *   })
 *
 * Конвейер (каждый шаг — отдельная функция ниже):
 *   1. buildCycles       — даты начала → длины циклов
 *   2. classifyCycles    — отсев невозможных и выбивающихся циклов (пропущенные записи)
 *   3. MODELS + backtest — 3 разные по смыслу модели, веса по бэктесту (только при достаточных данных)
 *   4. spreadFromHistory — масштаб неопределённости со сжатием к приору (мало данных → шире)
 *   5. predictiveDistribution — распределение Стьюдента, усечённое «цикл уже идёт N дней»
 *   6. projectFuture     — следующие циклы; неопределённость растёт как √k
 *   7. confidenceLevel   — уровень уверенности (код, не текст)
 *
 * Модуль возвращает коды причин (noteCode, reason), а не русские тексты: текст — дело интерфейса.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.CyclePrediction = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // ============================================================
  // Настройки: все «магические числа» — здесь
  // ============================================================

  const CONFIG = {
    // Физиологически допустимая длина цикла (вне — это ошибка записи).
    minLength: 15,
    maxLength: 90,

    // Приор для малого числа данных.
    priorLength: 28,
    priorSd: 4,
    priorSdWeight: 2, // «вес» приора в наблюдениях при оценке разброса

    // Отсев выбросов (только при достаточной истории).
    outlierMinCycles: 5,
    outlierMadK: 4, // порог в робастных σ
    outlierMinDeviationRatio: 0.35, // и не меньше 35% от медианы
    outlierMaxShare: 0.25, // не исключаем больше четверти истории

    // Модели.
    medianWindow: 9,
    ewmaAlpha: 0.35,
    trendMinCycles: 8, // тренд по меньшему числу точек — это шум
    trendWindow: 12,
    trendDamping: 0.5,

    // Веса по бэктесту включаются только когда проверок достаточно.
    weightsMinBacktests: 6,
    weightsStrength: 6,

    // Интервал: 80% (квантили 10% и 90%).
    lowerQuantile: 0.1,
    upperQuantile: 0.9,
    minSigma: 1.5,
    minHalfRange: 2,
    maxHalfRange: 21,

    // Если вероятность «цикл ещё идёт» ниже порога — опереться не на что.
    noEvidenceSurvival: 0.05,
    conditionalSurvival: 0.9, // усечение заметно сдвигает прогноз

    // Календарная оценка овуляции и фертильного окна.
    lutealLength: 14,
    fertileDaysBefore: 5,
    fertileDaysAfter: 1,

    futureCycles: 3,
    defaultPeriodLength: 5
  };

  const MS_DAY = 86400000;

  // ============================================================
  // Даты (ISO "YYYY-MM-DD", всё в UTC — без сюрпризов с переводом часов)
  // ============================================================

  function dayNumber(iso) {
    const [y, m, d] = String(iso).split("-").map(Number);
    return Math.round(Date.UTC(y, m - 1, d) / MS_DAY);
  }

  function isoFromDayNumber(n) {
    const d = new Date(n * MS_DAY);
    const pad = v => String(v).padStart(2, "0");
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  }

  function addDays(iso, days) {
    return isoFromDayNumber(dayNumber(iso) + days);
  }

  function diffDays(aISO, bISO) {
    return dayNumber(bISO) - dayNumber(aISO);
  }

  // ============================================================
  // Статистика
  // ============================================================

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  function mean(arr) {
    if (!arr || !arr.length) return null;
    return arr.reduce((s, x) => s + x, 0) / arr.length;
  }

  function median(arr) {
    if (!arr || !arr.length) return null;
    const s = [...arr].sort((a, b) => a - b);
    const mid = Math.floor(s.length / 2);
    return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  }

  function std(arr) {
    if (!arr || arr.length < 2) return 0;
    const m = mean(arr);
    return Math.sqrt(arr.reduce((s, x) => s + (x - m) ** 2, 0) / (arr.length - 1));
  }

  // Робастное σ: 1.4826 · MAD.
  function robustSd(arr) {
    const m = median(arr);
    return 1.4826 * median(arr.map(x => Math.abs(x - m)));
  }

  function ewma(arr, alpha) {
    let v = arr[0];
    for (let i = 1; i < arr.length; i++) v = alpha * arr[i] + (1 - alpha) * v;
    return v;
  }

  // Линейный тренд по окну; экстраполяция гасится коэффициентом damping.
  function dampedTrend(arr) {
    const w = arr.slice(-CONFIG.trendWindow);
    const n = w.length;
    const xs = w.map((_, i) => i + 1);
    const mx = mean(xs);
    const my = mean(w);
    let num = 0;
    let den = 0;
    for (let i = 0; i < n; i++) {
      num += (xs[i] - mx) * (w[i] - my);
      den += (xs[i] - mx) ** 2;
    }
    const slope = den ? num / den : 0;
    return my + CONFIG.trendDamping * slope * (n + 1 - mx);
  }

  // ============================================================
  // 1. Циклы из дат начала
  // ============================================================

  function normalizeStarts(starts, today) {
    const set = new Set();
    for (const s of starts || []) {
      if (typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && s <= today) set.add(s);
    }
    return [...set].sort();
  }

  function buildCycles(starts) {
    const cycles = [];
    for (let i = 1; i < starts.length; i++) {
      const length = diffDays(starts[i - 1], starts[i]);
      if (length > 0) cycles.push({ start: starts[i - 1], nextStart: starts[i], length });
    }
    return cycles;
  }

  // ============================================================
  // 2. Выбросы: невозможные длины и пропущенные записи
  // ============================================================

  function classifyCycles(cycles, excludeStarts) {
    const manual = new Set(excludeStarts || []);
    const excluded = [];
    let pool = [];

    for (const c of cycles) {
      if (manual.has(c.start)) excluded.push({ ...c, reason: "manual" });
      else if (c.length < CONFIG.minLength || c.length > CONFIG.maxLength) excluded.push({ ...c, reason: "implausible" });
      else pool.push(c);
    }

    if (pool.length >= CONFIG.outlierMinCycles) {
      const lens = pool.map(c => c.length);
      const m = median(lens);
      const limit = Math.max(CONFIG.outlierMadK * robustSd(lens), CONFIG.outlierMinDeviationRatio * m);
      const candidates = pool
        .map(c => ({ c, dev: Math.abs(c.length - m) }))
        .filter(x => x.dev > limit)
        .sort((a, b) => b.dev - a.dev)
        .slice(0, Math.floor(pool.length * CONFIG.outlierMaxShare));

      if (candidates.length) {
        const drop = new Set(candidates.map(x => x.c));
        for (const { c } of candidates) {
          // Длина ≈ k · медиана — почти наверняка пропущена отметка месячных.
          const ratio = c.length / m;
          const missed = ratio >= 1.7 && Math.abs(ratio - Math.round(ratio)) <= 0.2;
          excluded.push({ ...c, reason: missed ? "missed_entry" : "outlier" });
        }
        pool = pool.filter(c => !drop.has(c));
      }
    }

    excluded.sort((a, b) => (a.start < b.start ? -1 : 1));
    return { kept: pool, excluded };
  }

  // ============================================================
  // 3. Модели и бэктест
  // ============================================================

  const MODELS = [
    { id: "median", name: "Медиана последних циклов", minObs: 2, fn: a => median(a.slice(-CONFIG.medianWindow)) },
    { id: "ewma", name: "Адаптивное сглаживание", minObs: 2, fn: a => ewma(a, CONFIG.ewmaAlpha) },
    { id: "trend", name: "Затухающий тренд", minObs: CONFIG.trendMinCycles, fn: dampedTrend }
  ];

  function modelValue(model, history) {
    if (!history || history.length < model.minObs) return null;
    const v = model.fn(history);
    return Number.isFinite(v) ? clamp(v, CONFIG.minLength, CONFIG.maxLength) : null;
  }

  // Сжатие к приору: один-два цикла — слишком мало, чтобы верить им полностью.
  function shrinkToPrior(value, n) {
    const k = Math.max(0, 3 - n) * 0.5;
    return k ? (n * value + k * CONFIG.priorLength) / (n + k) : value;
  }

  function backtest(lens) {
    const perModel = {};
    for (const m of MODELS) perModel[m.id] = [];
    const ensemble = [];

    for (let i = 2; i < lens.length; i++) {
      const history = lens.slice(0, i);
      const preds = [];
      for (const m of MODELS) {
        const p = modelValue(m, history);
        if (p != null) {
          perModel[m.id].push(Math.abs(p - lens[i]));
          preds.push(p);
        }
      }
      if (preds.length) ensemble.push(Math.abs(shrinkToPrior(mean(preds), i) - lens[i]));
    }

    const summarize = errors => ({ n: errors.length, mae: errors.length ? mean(errors) : null });
    const models = {};
    for (const m of MODELS) models[m.id] = summarize(perModel[m.id]);
    return { models, ensemble: summarize(ensemble) };
  }

  // Равные веса, пока проверок мало; затем плавно переходим к весам по точности.
  function computeWeights(activeIds, bt) {
    const k = activeIds.length;
    const uniform = 1 / k;
    const stats = activeIds.map(id => bt.models[id]);
    const enough = stats.every(s => s.n > 0 && s.mae != null);
    const n = enough ? Math.min(...stats.map(s => s.n)) : 0;
    const lambda = n >= CONFIG.weightsMinBacktests ? n / (n + CONFIG.weightsStrength) : 0;

    const inv = stats.map(s => (enough ? 1 / (s.mae + 0.5) ** 2 : 1));
    const invSum = inv.reduce((a, b) => a + b, 0);

    const weights = {};
    activeIds.forEach((id, i) => {
      weights[id] = lambda * (inv[i] / invSum) + (1 - lambda) * uniform;
    });
    return weights;
  }

  function combineModels(lens, bt) {
    const active = [];
    for (const m of MODELS) {
      const p = modelValue(m, lens);
      if (p != null) active.push({ id: m.id, name: m.name, prediction: p });
    }
    // Один цикл в истории: моделям нечего усреднять, берём его как есть (дальше — сжатие к приору).
    if (!active.length) return { value: shrinkToPrior(mean(lens), lens.length), active, weights: {} };
    const weights = computeWeights(active.map(a => a.id), bt);
    const raw = active.reduce((s, a) => s + weights[a.id] * a.prediction, 0);
    return { value: shrinkToPrior(raw, lens.length), active, weights };
  }

  // ============================================================
  // 4. Масштаб неопределённости
  // ============================================================

  // Разброс длины цикла: выборочное σ, сжатое к приору, умноженное на √(1+1/n) —
  // стандартная поправка для прогноза одного нового наблюдения.
  function spreadFromHistory(lens) {
    const n = lens.length;
    const k0 = CONFIG.priorSdWeight;
    const sd = n >= 2 ? std(lens) : 0;
    const variance = (k0 * CONFIG.priorSd ** 2 + (n - 1) * sd ** 2) / (k0 + n - 1);
    const sigma = Math.max(CONFIG.minSigma, Math.sqrt(variance) * Math.sqrt(1 + 1 / n));
    return { sigma, nu: Math.max(2, n - 1 + k0) };
  }

  // ============================================================
  // 5. Предсказательное распределение (Стьюдент), усечённое по elapsed
  // ============================================================

  const GRID_STEP = 0.25;
  const GRID_MAX = 150;

  function predictiveDistribution(center, sigma, nu, cutoff) {
    const lo = CONFIG.minLength - 5;
    const xs = [];
    const pdf = [];
    let full = 0;
    for (let x = lo + GRID_STEP / 2; x < GRID_MAX; x += GRID_STEP) {
      const p = Math.pow(1 + ((x - center) / sigma) ** 2 / nu, -(nu + 1) / 2);
      xs.push(x);
      pdf.push(p);
      full += p;
    }

    let tail = 0;
    for (let i = 0; i < xs.length; i++) if (xs[i] >= cutoff) tail += pdf[i];

    const survival = full ? tail / full : 0;

    function quantile(q) {
      if (tail <= 1e-12) return null;
      const target = q * tail;
      let acc = 0;
      for (let i = 0; i < xs.length; i++) {
        if (xs[i] < cutoff) continue;
        acc += pdf[i];
        if (acc >= target) return xs[i];
      }
      return xs[xs.length - 1];
    }

    return { survival, quantile };
  }

  // ============================================================
  // 7. Уверенность
  // ============================================================

  function confidenceLevel({ n, halfRange, survival, noEvidence }) {
    if (noEvidence) return "very_low";
    if (n < 3) return "low";
    if (n >= 7 && halfRange <= 3.5 && survival >= 0.5) return "high";
    if (n >= 4 && halfRange <= 6.5 && survival >= 0.2) return "medium";
    return "low";
  }

  // ============================================================
  // 6. Будущие циклы
  // ============================================================

  function projectFuture({ lastStart, firstOffset, firstLow, firstHigh, cycleLength, unconditionalHalf, periodLength }) {
    const items = [];
    const luteal = CONFIG.lutealLength;
    for (let k = 1; k <= CONFIG.futureCycles; k++) {
      // Длины считаем дробными и округляем один раз — без накопления ошибки округления.
      const offset = k === 1 ? firstOffset : Math.round(firstOffset + (k - 1) * cycleLength);
      // Независимые циклы: дисперсии складываются, неопределённость растёт как √k.
      const grow = Math.sqrt(k - 1) * unconditionalHalf;
      const low = Math.round(Math.sqrt((firstOffset - firstLow) ** 2 + grow ** 2));
      const high = Math.round(Math.sqrt((firstHigh - firstOffset) ** 2 + grow ** 2));

      const start = addDays(lastStart, offset);
      const ovulation = addDays(start, -luteal);
      items.push({
        start,
        end: addDays(start, Math.max(1, periodLength) - 1),
        rangeStart: addDays(start, -low),
        rangeEnd: addDays(start, high),
        ovulation,
        ovulationRangeStart: addDays(ovulation, -low),
        ovulationRangeEnd: addDays(ovulation, high),
        fertileStart: addDays(ovulation, -CONFIG.fertileDaysBefore),
        fertileEnd: addDays(ovulation, CONFIG.fertileDaysAfter)
      });
    }
    return items;
  }

  // ============================================================
  // Главная функция
  // ============================================================

  function predict(input) {
    const today = input.today;
    const periodLength = Math.max(1, Math.round(input.periodLength || CONFIG.defaultPeriodLength));
    const starts = normalizeStarts(input.starts, today);

    if (!starts.length) return { available: false, reason: "no_periods", future: [] };

    const lastStart = starts[starts.length - 1];
    const elapsed = Math.max(0, diffDays(lastStart, today));
    const currentDay = elapsed + 1;

    const cycles = buildCycles(starts);
    if (!cycles.length) {
      return { available: false, reason: "not_enough", lastStart, elapsed, currentDay, future: [] };
    }

    const { kept, excluded } = classifyCycles(cycles, input.excludeStarts);
    if (!kept.length) {
      return { available: false, reason: "implausible", lastStart, elapsed, currentDay, excluded, future: [] };
    }

    const lens = kept.map(c => c.length);
    const n = lens.length;

    // Центр прогноза и разброс.
    const bt = backtest(lens);
    const combined = combineModels(lens, bt);
    const center = combined.value;
    const { sigma, nu } = spreadFromHistory(lens);

    // «Цикл уже идёт elapsed дней и месячные ещё не начались» → усечение распределения.
    const cutoff = elapsed > 0 ? elapsed - 0.5 : -Infinity;
    const unconditional = predictiveDistribution(center, sigma, nu, -Infinity);
    const conditional = elapsed > 0 ? predictiveDistribution(center, sigma, nu, cutoff) : unconditional;
    const survival = conditional.survival;

    const unconditionalHalf = unconditional.quantile(CONFIG.upperQuantile) - center;
    const eligibleCount = lens.filter(l => l >= elapsed).length;

    let noEvidence = false;
    let offset;
    let low;
    let high;

    if (elapsed > 0 && survival < CONFIG.noEvidenceSurvival) {
      // Цикл длиннее почти всего, что допускает модель: честно говорим, что опереться не на что.
      noEvidence = true;
      offset = elapsed + Math.max(3, Math.round(0.6 * sigma));
      low = elapsed;
      high = offset + Math.max(7, Math.round(2.5 * sigma));
    } else {
      const q = p => (elapsed > 0 ? conditional.quantile(p) : p === 0.5 ? center : unconditional.quantile(p));
      offset = Math.max(elapsed, Math.round(q(0.5)));
      low = Math.floor(q(CONFIG.lowerQuantile));
      high = Math.ceil(q(CONFIG.upperQuantile));
      low = clamp(Math.min(low, offset - CONFIG.minHalfRange), Math.max(elapsed, offset - CONFIG.maxHalfRange), offset);
      high = clamp(Math.max(high, offset + CONFIG.minHalfRange), offset, offset + CONFIG.maxHalfRange);
    }

    const usedConditional = !noEvidence && elapsed > 0 && survival < CONFIG.conditionalSurvival;
    const halfRange = Math.max(offset - low, high - offset);

    const confidence = confidenceLevel({
      n,
      halfRange: noEvidence ? Infinity : Math.min(halfRange, unconditionalHalf * (usedConditional ? 1.5 : 1)),
      survival,
      noEvidence
    });

    let noteCode;
    if (noEvidence) noteCode = "no_evidence";
    else if (usedConditional) noteCode = "conditional";
    else if (n < 3) noteCode = "few_data";
    else if (unconditionalHalf > 7) noteCode = "irregular";
    else noteCode = "regular";

    const future = projectFuture({
      lastStart,
      firstOffset: offset,
      firstLow: low,
      firstHigh: high,
      cycleLength: center,
      unconditionalHalf,
      periodLength
    });

    const models = MODELS.map(m => {
      const a = combined.active.find(x => x.id === m.id);
      const stat = bt.models[m.id];
      return {
        id: m.id,
        name: m.name,
        prediction: modelValue(m, lens),
        mae: stat.mae,
        n: stat.n,
        weight: a ? combined.weights[m.id] : 0,
        share: a ? combined.weights[m.id] : 0,
        active: !!a
      };
    });

    const predictedStart = future[0].start;

    return {
      available: true,
      lastStart,
      elapsed,
      currentDay,
      cycleCount: n,
      lengths: lens,
      excluded,
      unconditionalLength: center,
      centralLength: offset,
      predictedStart,
      rangeStart: future[0].rangeStart,
      rangeEnd: future[0].rangeEnd,
      rangeDays: halfRange,
      confidence,
      noteCode,
      usedConditional,
      noEvidence,
      eligibleCount,
      survival,
      sigma,
      backtestMae: bt.ensemble.mae,
      models,
      future,
      daysUntilStart: diffDays(today, predictedStart)
    };
  }

  return {
    predict,
    CONFIG,
    // Для тестов и отладки.
    _internals: { buildCycles, classifyCycles, backtest, computeWeights, spreadFromHistory, predictiveDistribution, MODELS }
  };
});
