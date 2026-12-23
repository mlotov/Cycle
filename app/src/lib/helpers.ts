// @ts-nocheck
// Утилиты состояния, дат, периодов, дневника и аналитики.
// Прогноз цикла считается отдельным движком public/prediction.js (window.CyclePrediction).

import { P } from "./prediction";

// Движок Cycle: даты, модели прогноза, периоды, дневник. Портирован из оригинального index.html без изменения алгоритмов.

export const STORAGE_KEY = "cycle_state_v1";
export const APP_VERSION = "2.0.0";
const MS_DAY = 86400000;

export function esc(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, ch => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[ch]));
}

export function pad(n) {
  return String(n).padStart(2, "0");
}

export function isoFromDate(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseISO(iso) {
  const [y, m, d] = String(iso).split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function addDaysISO(iso, days) {
  const d = parseISO(iso);
  d.setDate(d.getDate() + days);
  return isoFromDate(d);
}

export function diffDays(aISO, bISO) {
  const a = parseISO(aISO);
  const b = parseISO(bISO);
  const aUTC = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const bUTC = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((bUTC - aUTC) / MS_DAY);
}

export function todayISO() {
  return isoFromDate(new Date());
}

export function isValidISO(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) return false;
  const d = parseISO(value);
  return !Number.isNaN(d.getTime()) && isoFromDate(d) === value;
}

export function uid() {
  if (window.crypto && typeof window.crypto.randomUUID === "function") {
    return window.crypto.randomUUID();
  }
  return "id-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function mean(arr) {
  if (!arr || !arr.length) return null;
  return arr.reduce((s, x) => s + x, 0) / arr.length;
}

export function median(arr) {
  if (!arr || !arr.length) return null;
  const sorted = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function std(arr) {
  if (!arr || arr.length < 2) return 0;
  const m = mean(arr);
  const variance = arr.reduce((s, x) => s + Math.pow(x - m, 2), 0) / (arr.length - 1);
  return Math.sqrt(variance);
}

export function weightedMean(arr) {
  if (!arr || !arr.length) return null;
  let sum = 0;
  let total = 0;
  arr.forEach((x, i) => {
    const w = i + 1;
    sum += x * w;
    total += w;
  });
  return total ? sum / total : null;
}

export function ewma(arr, alpha = 0.4) {
  if (!arr || !arr.length) return null;
  let value = arr[0];
  for (let i = 1; i < arr.length; i++) {
    value = alpha * arr[i] + (1 - alpha) * value;
  }
  return value;
}

export function trimmedMean(arr) {
  if (!arr || !arr.length) return null;
  if (arr.length < 4) return mean(arr);
  const sorted = [...arr].sort((a, b) => a - b);
  return mean(sorted.slice(1, -1));
}

export function trendForecast(arr) {
  if (!arr || !arr.length) return null;
  if (arr.length < 3) return arr[arr.length - 1];
  const n = arr.length;
  const xs = arr.map((_, i) => i + 1);
  const mx = mean(xs);
  const my = mean(arr);
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i] - mx) * (arr[i] - my);
    den += Math.pow(xs[i] - mx, 2);
  }
  const slope = den ? num / den : 0;
  const next = my + slope * ((n + 1) - mx);
  return clamp(next, 15, 75);
}

export function fmtDate(iso, options = { day: "numeric", month: "long" }) {
  try {
    return new Intl.DateTimeFormat("ru-RU", options).format(parseISO(iso));
  } catch (e) {
    return iso;
  }
}

export function fmtDateLongWeekday(iso) {
  try {
    const text = new Intl.DateTimeFormat("ru-RU", {
      weekday: "long", day: "numeric", month: "long"
    }).format(parseISO(iso));
    return text.charAt(0).toUpperCase() + text.slice(1);
  } catch (e) {
    return iso;
  }
}

export function fmtShort(iso) {
  return fmtDate(iso, { day: "numeric", month: "short" });
}

export function fmtMonthShort(iso) {
  return fmtDate(iso, { month: "short" }).replace(".", "");
}

export function fmtMonthLong(iso) {
  return fmtDate(iso, { month: "long" });
}

export function fmtRange(a, b) {
  if (!a || !b) return "";
  if (a === b) return fmtDate(a);
  const da = parseISO(a);
  const db = parseISO(b);
  if (da.getFullYear() === db.getFullYear() && da.getMonth() === db.getMonth()) {
    return `${da.getDate()}–${db.getDate()} ${fmtMonthLong(b)}`;
  }
  return `${fmtDate(a)} — ${fmtDate(b)}`;
}

export function fmt1(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  return (Math.round(n * 10) / 10).toLocaleString("ru-RU", {
    maximumFractionDigits: 1
  });
}

export function plural(n, forms) {
  const abs = Math.abs(Math.trunc(Number(n) || 0));
  const n10 = abs % 10;
  const n100 = abs % 100;
  if (n10 === 1 && n100 !== 11) return forms[0];
  if (n10 >= 2 && n10 <= 4 && (n100 < 10 || n100 >= 20)) return forms[1];
  return forms[2];
}

export function daysWord(n) {
  return plural(n, ["день", "дня", "дней"]);
}

export function daysLabel(n) {
  return `${Math.round(Number(n) || 0)} ${daysWord(n)}`;
}

export function capitalize(text) {
  if (!text) return "";
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function formatSleep(hours) {
  if (typeof hours !== "number" || !Number.isFinite(hours)) return "—";
  const totalMinutes = Math.round(hours * 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (!h) return `${m} мин`;
  return m ? `${h} ч ${m} м` : `${h} ч`;
}

export function truncate(text, max = 80) {
  const str = String(text || "");
  return str.length > max ? str.slice(0, max - 1) + "…" : str;
}

export function greetingForHour(hour) {
  if (hour >= 5 && hour < 12) return "Доброе утро";
  if (hour >= 12 && hour < 18) return "Добрый день";
  if (hour >= 18 && hour < 23) return "Добрый вечер";
  return "Доброй ночи";
}

export function hashString(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = ((h << 5) - h + str.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

// ============================================================
// Справочники
// ============================================================

export const WEEKDAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
export const MONTHS = [
  "Январь", "Февраль", "Март", "Апрель", "Май", "Июнь",
  "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"
];

export const MOODS = [
  { id: "loved", emoji: "😍", label: "Влюблена" },
  { id: "happy", emoji: "😊", label: "Счастлива" },
  { id: "calm", emoji: "😌", label: "Спокойна" },
  { id: "neutral", emoji: "😐", label: "Обычно" },
  { id: "tired", emoji: "😴", label: "Устала" },
  { id: "sad", emoji: "😢", label: "Грустно" },
  { id: "irritable", emoji: "😤", label: "Раздражена" },
  { id: "sensitive", emoji: "🥺", label: "Чувствительна" },
  { id: "anxious", emoji: "😰", label: "Тревожно" },
  { id: "angry", emoji: "😡", label: "Злюсь" },
  { id: "stressed", emoji: "🤯", label: "Стресс" }
];

export const MOOD_MAP = Object.fromEntries(MOODS.map(m => [m.id, m]));

export const SYMPTOMS = [
  { id: "cramps", emoji: "🌀", label: "Спазмы" },
  { id: "lower_pain", emoji: "💢", label: "Боль внизу живота" },
  { id: "back_pain", emoji: "🦴", label: "Боль в пояснице" },
  { id: "headache", emoji: "🤕", label: "Головная боль" },
  { id: "breast_tenderness", emoji: "💗", label: "Чувствительность груди" },
  { id: "bloating", emoji: "🎈", label: "Вздутие" },
  { id: "nausea", emoji: "🤢", label: "Тошнота" },
  { id: "fatigue", emoji: "😮‍💨", label: "Усталость" },
  { id: "dizziness", emoji: "💫", label: "Головокружение" },
  { id: "acne", emoji: "✨", label: "Акне" },
  { id: "swelling", emoji: "💧", label: "Отёчность" },
  { id: "appetite_up", emoji: "🍫", label: "Повышенный аппетит" },
  { id: "appetite_down", emoji: "🍃", label: "Сниженный аппетит" },
  { id: "insomnia", emoji: "🌙", label: "Бессонница" },
  { id: "drowsiness", emoji: "😴", label: "Сонливость" },
  { id: "irritability", emoji: "😤", label: "Раздражительность" }
];

export const SYMPTOM_MAP = Object.fromEntries(SYMPTOMS.map(s => [s.id, s]));

export const FLOW_OPTIONS = [
  ["", "Не отмечала"],
  ["spotting", "Мажущие выделения"],
  ["light", "Слабые"],
  ["medium", "Умеренные"],
  ["heavy", "Обильные"],
  ["very_heavy", "Очень обильные"]
];

export const DISCHARGE_OPTIONS = [
  ["", "Не отмечала"],
  ["none", "Нет"],
  ["creamy", "Сливочные"],
  ["watery", "Водянистые"],
  ["egg_white", "Как яичный белок"],
  ["sticky", "Липкие"],
  ["unusual", "Необычные"]
];

export const OVULATION_TEST_OPTIONS = [
  ["", "Не делала"],
  ["negative", "Отрицательный"],
  ["positive", "Положительный"],
  ["unclear", "Непонятный"]
];

export const PREGNANCY_TEST_OPTIONS = [
  ["", "Не делала"],
  ["negative", "Отрицательный"],
  ["positive", "Положительный"],
  ["unclear", "Непонятный"]
];

export const ENERGY_OPTIONS = [
  ["", "Не отмечала"],
  ["1", "1 — очень низкая"],
  ["2", "2 — низкая"],
  ["3", "3 — средняя"],
  ["4", "4 — хорошая"],
  ["5", "5 — отличная"]
];

export const CONF_LABEL = {
  high: "высокая",
  medium: "средняя",
  low: "низкая",
  very_low: "очень низкая"
};

export const LOVE_MESSAGES = {
  period: [
    "Сегодня можно немного больше отдыхать, укутаться в плед и не требовать от себя слишком многого.",
    "Пусть этот день будет мягким. Тёплый чай, любимый сериал и никакой спешки.",
    "Ты не обязана сегодня всё успевать. Позаботься о себе — это важнее.",
    "Обнимаю тебя крепко. Если хочется просто полежать — значит, так и нужно."
  ],
  pain: [
    "Если болит живот, не геройствуй. Тепло, отдых и любимая поза — сегодня можно.",
    "Тебе необязательно быть сильной каждую минуту. Побудь в своём темпе.",
    "Пусть боль поскорее отступит. Я рядом, даже если просто держу тебя за руку."
  ],
  sad: [
    "Даже если сегодня не самый лучший день, помни: ты очень любима.",
    "Ты можешь грустить. Я не буду торопить тебя становиться весёлой.",
    "Пусть за этим облачным днём обязательно будет солнечный. А пока — я рядом."
  ],
  good: [
    "Надеюсь, сегодня у тебя будет прекрасный день, моя любимая.",
    "Твоя улыбка делает этот мир заметно добрее.",
    "Если сегодня хорошее настроение — пусть оно побудет с тобой подольше."
  ],
  default: [
    "Ты самая прекрасная девочка на свете. Не забывай отдыхать и заботиться о себе.",
    "Пусть сегодня найдётся хотя бы пять минут только для тебя.",
    "Ты намного сильнее, чем иногда кажется. И намного любимее, чем ты думаешь.",
    "Маленькое напоминание: ты — моё самое любимое чудо."
  ]
};


export function computeStats(lens) {
  if (!lens || !lens.length) return null;
  const sorted = [...lens].sort((a, b) => a - b);
  return {
    n: lens.length,
    mean: mean(lens),
    median: median(lens),
    min: sorted[0],
    max: sorted[sorted.length - 1],
    std: std(lens),
    range: sorted[sorted.length - 1] - sorted[0],
    last3: mean(lens.slice(-3)),
    last5: mean(lens.slice(-5))
  };
}

// ============================================================
// Состояние
// ============================================================

export function createDefaultState() {
  return {
    version: 1,
    user: {
      name: "-",
      partner: "-",
      relationshipStart: ""
    },
    periods: [],
    daily: {},
    settings: {
      theme: "system",
      showFertility: true,
      romantic: true
    }
  };
}

export function normalizeState(raw) {
  const base = createDefaultState();
  const source = raw && typeof raw === "object" ? raw : {};

  const out = createDefaultState();
  out.version = 1;

  out.user = {
    ...base.user,
    ...(source.user && typeof source.user === "object" ? source.user : {})
  };
  out.user.name = String(out.user.name == null ? "" : out.user.name);
  out.user.partner = String(out.user.partner == null ? "" : out.user.partner);
  out.user.relationshipStart = isValidISO(out.user.relationshipStart)
    ? out.user.relationshipStart
    : "";

  const rawPeriods = Array.isArray(source.periods) ? source.periods : [];
  const byStart = new Map();

  for (const item of rawPeriods) {
    if (!item || !isValidISO(item.start)) continue;
    const start = item.start;
    let end = item.end && isValidISO(item.end) && item.end >= start ? item.end : null;
    byStart.set(start, {
      id: typeof item.id === "string" && item.id ? item.id : uid(),
      start,
      end
    });
  }

  out.periods = [...byStart.values()].sort((a, b) => a.start.localeCompare(b.start));

  out.daily = source.daily && typeof source.daily === "object" ? source.daily : {};

  out.settings = {
    ...base.settings,
    ...(source.settings && typeof source.settings === "object" ? source.settings : {})
  };
  out.settings.theme = ["system", "light", "dark"].includes(out.settings.theme)
    ? out.settings.theme
    : "system";
  out.settings.showFertility = !!out.settings.showFertility;
  out.settings.romantic = !!out.settings.romantic;

  return out;
}


let state = createDefaultState();
let predictionCache = null;
export function getState() { return state; }
export function setEngineState(next) { state = next; predictionCache = null; }
export function invalidatePrediction() { predictionCache = null; }

export function sortPeriods(periods = state.periods) {
  return [...periods].sort((a, b) => a.start.localeCompare(b.start));
}

export function periodContains(period, iso) {
  if (!period || !period.start) return false;
  const end = period.end || todayISO();
  return iso >= period.start && iso <= end;
}

export function findPeriodOn(iso) {
  return sortPeriods().find(period => periodContains(period, iso)) || null;
}

export function isActualPeriodDate(iso) {
  return !!findPeriodOn(iso);
}

export function getOpenPeriod() {
  const today = todayISO();
  const open = sortPeriods().filter(p => p.end === null && p.start <= today);
  return open.length ? open[open.length - 1] : null;
}

export function getPeriodDurations() {
  const durations = [];
  for (const p of state.periods) {
    if (!p.end) continue;
    const duration = diffDays(p.start, p.end) + 1;
    if (duration >= 1 && duration <= 30) {
      durations.push(duration);
    }
  }
  return durations;
}

export function getAveragePeriodDurationRaw() {
  const durations = getPeriodDurations();
  return durations.length ? mean(durations) : 5;
}

export function getAveragePeriodDuration() {
  return Math.max(1, Math.round(getAveragePeriodDurationRaw()));
}

export function getCycleLens(periods = state.periods) {
  const today = todayISO();
  const starts = sortPeriods(periods)
    .map(p => p.start)
    .filter(start => start <= today);

  const lens = [];
  for (let i = 1; i < starts.length; i++) {
    const d = diffDays(starts[i - 1], starts[i]);
    if (d > 0) lens.push(d);
  }
  return lens;
}

export function getCycleHistory() {
  const today = todayISO();
  const periods = sortPeriods().filter(p => p.start <= today);
  const history = [];

  for (let i = 0; i < periods.length; i++) {
    const p = periods[i];
    const next = periods[i + 1];

    if (next) {
      const length = diffDays(p.start, next.start);
      if (length > 0) {
        history.push({
          start: p.start,
          end: addDaysISO(next.start, -1),
          length,
          period: p,
          nextStart: next.start,
          current: false
        });
      }
    } else {
      const dayCount = diffDays(p.start, today) + 1;
      history.push({
        start: p.start,
        end: today,
        length: dayCount,
        period: p,
        nextStart: null,
        current: true
      });
    }
  }

  return history;
}

export function repairOpenPeriods() {
  const today = todayISO();
  const avg = getAveragePeriodDuration();
  let repaired = 0;

  for (const p of state.periods) {
    if (p.end !== null) continue;
    const limit = addDaysISO(p.start, 9); // больше 10 дней подряд — подозрительно
    if (today > limit) {
      const days = Math.max(2, Math.min(9, avg));
      p.end = addDaysISO(p.start, days - 1);
      repaired++;
    }
  }

  if (repaired) {
    state.periods.sort((a, b) => a.start.localeCompare(b.start));
  }
  return repaired;
}

export function normalizePeriodsForOpen() {
  state.periods.sort((a, b) => a.start.localeCompare(b.start));
  const sorted = sortPeriods();
  if (!sorted.length) return;

  const latest = sorted[sorted.length - 1];
  const avg = getAveragePeriodDuration();

  for (const p of sorted) {
    if (p.end !== null) continue;
    if (p.id === latest.id) continue;

    let close = addDaysISO(p.start, Math.max(1, avg - 1));
    if (close >= latest.start) close = addDaysISO(latest.start, -1);
    if (close < p.start) close = p.start;
    p.end = close;
  }

  state.periods.sort((a, b) => a.start.localeCompare(b.start));
}

export function mergePeriods(first, second) {
  const map = new Map();
  for (const p of [...first, ...second]) {
    if (!p || !isValidISO(p.start)) continue;
    if (!map.has(p.start)) {
      map.set(p.start, {
        id: p.id || uid(),
        start: p.start,
        end: p.end && isValidISO(p.end) && p.end >= p.start ? p.end : null
      });
    }
  }
  return [...map.values()].sort((a, b) => a.start.localeCompare(b.start));
}


// ============================================================
// Прогнозирование (движок лежит отдельно: public/prediction.js)
// ============================================================

const NOTE_BY_CODE = {
  regular: "Прогноз обновлён по твоей истории и пересчитается после каждого нового цикла.",
  few_data: "Данных пока мало — это предварительная оценка.",
  irregular: "Циклы довольно изменчивы, поэтому прогноз дан с запасом.",
  conditional: "",
  no_evidence: "Такой длинный цикл встретился впервые — опираться не на что, поэтому ориентир очень широкий."
};

function averagePeriodLength(periods) {
  const durations = [];
  for (const p of periods || []) {
    if (!p || !p.end) continue;
    const duration = diffDays(p.start, p.end) + 1;
    if (duration >= 1 && duration <= 30) durations.push(duration);
  }
  return durations.length ? Math.max(1, Math.round(mean(durations))) : P.CONFIG.defaultPeriodLength;
}

function withNote(pred) {
  if (!pred || !pred.available) return pred;
  let note = NOTE_BY_CODE[pred.noteCode] || NOTE_BY_CODE.regular;
  if (pred.noteCode === "conditional") {
    const days = daysLabel(pred.elapsed);
    note = `Цикл уже идёт ${days}. Прогноз сдвинут вперёд и стал шире, потому что месячные ещё не начались.`;
    if (pred.eligibleCount === 1) note += " Похожий цикл был только один, поэтому уверенность снижена.";
  }
  // Совместимые поля для UI: note и weightedMae (средняя ошибка ансамбля на прошлых циклах).
  return { ...pred, note, weightedMae: pred.backtestMae };
}

export function computePrediction(periods, todayIso) {
  const today = todayIso || todayISO();
  const starts = sortPeriods(periods)
    .map(p => p.start)
    .filter(start => isValidISO(start) && start <= today);
  return withNote(P.predict({
    starts,
    today,
    periodLength: averagePeriodLength(periods)
  }));
}

export function getPrediction() {
  const today = todayISO();
  if (!predictionCache || predictionCache._today !== today) {
    predictionCache = computePrediction(state.periods, today);
    predictionCache._today = today;
  }
  return predictionCache;
}

// ============================================================
// Прогнозные диапазоны в календаре
// ============================================================

export function getForecastItem(iso, pred) {
  if (!pred || !pred.available || !pred.future) return null;
  return pred.future.find(item => iso >= item.start && iso <= item.end) || null;
}

export function isPredictedPeriodDate(iso, pred) {
  if (iso < todayISO()) return false;
  return !!getForecastItem(iso, pred);
}

export function getFertilityStatus(iso, pred) {
  if (!state.settings.showFertility || iso < todayISO() || !pred || !pred.available) {
    return null;
  }

  for (const item of pred.future) {
    if (iso === item.ovulation) return "ovulation";
    if (iso >= item.fertileStart && iso <= item.fertileEnd) return "fertile";
  }
  return null;
}

export function isFertileDate(iso, pred) {
  const status = getFertilityStatus(iso, pred);
  return status === "fertile" || status === "ovulation";
}

export function phaseText(pred, todayPeriod) {
  if (todayPeriod) return "Месячные идут";
  if (!pred || !pred.available) return "Нужно ещё немного данных";

  const today = todayISO();
  const daysTo = diffDays(today, pred.predictedStart);

  if (daysTo === 0) return "Ожидаются сегодня";
  if (daysTo > 0 && daysTo <= 7) {
    return `До прогноза ${daysTo} ${daysWord(daysTo)}`;
  }
  if (state.settings.showFertility && isFertileDate(today, pred)) {
    return "Возможное фертильное окно";
  }
  if (pred.usedConditional && pred.elapsed > pred.unconditionalLength) {
    return "Цикл длиннее обычного";
  }
  if (daysTo < 0) return "Ожидаются месячные";
  return "Цикл продолжается";
}

// ============================================================
// Дневник
// ============================================================

export function isEmptyEntry(entry) {
  if (!entry) return true;
  const hasMood = !!entry.mood;
  const hasSymptoms = Array.isArray(entry.symptoms) && entry.symptoms.length > 0;
  const hasText = !!(entry.notes || entry.meds);
  const hasFlow = !!entry.flow;
  const hasDischarge = !!entry.discharge;
  const hasOvulationTest = !!entry.ovulationTest;
  const hasPregnancyTest = !!entry.pregnancyTest;
  const hasIntimacy = !!entry.intimacy;
  const hasSleep = typeof entry.sleep === "number" && Number.isFinite(entry.sleep);
  const hasWater = typeof entry.water === "number" && Number.isFinite(entry.water);
  const hasWeight = typeof entry.weight === "number" && Number.isFinite(entry.weight);
  const hasBt = typeof entry.bt === "number" && Number.isFinite(entry.bt);
  const hasEnergy = entry.energy != null && Number.isFinite(Number(entry.energy));
  const hasPain = typeof entry.pain === "number" && entry.pain > 0;
  const hasStress = typeof entry.stress === "number" && entry.stress > 0;

  return !(
    hasMood || hasSymptoms || hasText || hasFlow || hasDischarge ||
    hasOvulationTest || hasPregnancyTest || hasIntimacy ||
    hasSleep || hasWater || hasWeight || hasBt || hasEnergy ||
    hasPain || hasStress
  );
}

export function numOrNull(value) {
  if (value === "" || value == null) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}


export function dailyEntrySummary(entry) {
  if (!entry) return [];
  const parts = [];

  if (entry.mood && MOOD_MAP[entry.mood]) {
    parts.push(`${MOOD_MAP[entry.mood].emoji} ${MOOD_MAP[entry.mood].label}`);
  }

  if (Array.isArray(entry.symptoms) && entry.symptoms.length) {
    const labels = entry.symptoms.slice(0, 3)
      .map(id => (SYMPTOM_MAP[id] ? SYMPTOM_MAP[id].label : id));
    let text = labels.join(", ");
    if (entry.symptoms.length > 3) text += ` +${entry.symptoms.length - 3}`;
    parts.push(text);
  }

  if (typeof entry.pain === "number" && entry.pain > 0) {
    parts.push(`боль ${entry.pain}/10`);
  }

  if (typeof entry.sleep === "number") {
    parts.push(`сон ${formatSleep(entry.sleep)}`);
  }

  if (entry.flow) {
    const flow = FLOW_OPTIONS.find(([value]) => value === entry.flow);
    if (flow) parts.push(`выделения: ${flow[1].toLowerCase()}`);
  }

  if (entry.notes) {
    parts.push(`«${truncate(entry.notes, 70)}»`);
  }

  return parts;
}

export function getDailyStats() {
  const today = todayISO();
  const entries = Object.entries(state.daily)
    .filter(([date, entry]) => date <= today && entry && Object.keys(entry).length > 0);

  const sleepValues = entries
    .map(([, entry]) => entry.sleep)
    .filter(value => typeof value === "number" && Number.isFinite(value));

  const moodCounts = {};
  const symptomCounts = {};

  for (const [, entry] of entries) {
    if (entry.mood) {
      moodCounts[entry.mood] = (moodCounts[entry.mood] || 0) + 1;
    }
    if (Array.isArray(entry.symptoms)) {
      for (const id of entry.symptoms) {
        symptomCounts[id] = (symptomCounts[id] || 0) + 1;
      }
    }
  }

  const topEntry = counts => {
    let best = null;
    for (const [key, count] of Object.entries(counts)) {
      if (!best || count > best.count) best = { key, count };
    }
    return best;
  };

  const topMoodRaw = topEntry(moodCounts);
  const topSymptomRaw = topEntry(symptomCounts);

  return {
    count: entries.length,
    avgSleep: sleepValues.length ? mean(sleepValues) : null,
    topMood: topMoodRaw
      ? { ...(MOOD_MAP[topMoodRaw.key] || { id: topMoodRaw.key, emoji: "•", label: topMoodRaw.key }), count: topMoodRaw.count }
      : null,
    topSymptom: topSymptomRaw
      ? { ...(SYMPTOM_MAP[topSymptomRaw.key] || { id: topSymptomRaw.key, label: topSymptomRaw.key }), count: topSymptomRaw.count }
      : null
  };
}

export function premenstrualInsights() {
  const today = todayISO();
  const starts = sortPeriods()
    .map(p => p.start)
    .filter(start => start <= today);

  const totalSymptoms = {};
  const preSymptoms = {};
  const totalMoods = {};
  const preMoods = {};

  for (const [date, entry] of Object.entries(state.daily || {})) {
    if (!isValidISO(date) || date > today || !entry || isEmptyEntry(entry)) continue;
    if (isActualPeriodDate(date)) continue;

    const inPre = starts.some(start => {
      const delta = diffDays(date, start);
      return delta >= 1 && delta <= 5;
    });

    if (Array.isArray(entry.symptoms)) {
      for (const id of entry.symptoms) {
        if (!SYMPTOM_MAP[id]) continue;
        totalSymptoms[id] = (totalSymptoms[id] || 0) + 1;
        if (inPre) preSymptoms[id] = (preSymptoms[id] || 0) + 1;
      }
    }
    if (entry.mood && MOOD_MAP[entry.mood]) {
      totalMoods[entry.mood] = (totalMoods[entry.mood] || 0) + 1;
      if (inPre) preMoods[entry.mood] = (preMoods[entry.mood] || 0) + 1;
    }
  }

  const usable = Object.entries(state.daily || {}).filter(([date, entry]) =>
    isValidISO(date) && date <= today && entry && !isEmptyEntry(entry) && !isActualPeriodDate(date));
  const totalDays = usable.length;
  const preDays = usable.filter(([date]) => starts.some(start => {
    const delta = diffDays(date, start);
    return delta >= 1 && delta <= 5;
  })).length;

  const insights = [];
  if (preDays < 3 || !totalDays) return insights;

  const rank = (total, pre, isSymptom) => Object.keys(pre)
    .map(key => {
      const preCount = pre[key] || 0;
      const totalCount = total[key] || 0;
      const preRate = preCount / preDays;
      const restRate = Math.max(0, totalCount - preCount) / Math.max(1, totalDays - preDays);
      return { key, preCount, preRate, restRate };
    })
    .filter(item =>
      item.preCount >= 2 &&
      item.preRate >= 0.34 &&
      item.preRate >= item.restRate * 1.35 &&
      item.preRate - item.restRate >= 0.15)
    .sort((a, b) => (b.preRate - b.restRate) - (a.preRate - a.restRate))
    .slice(0, isSymptom ? 2 : 1)
    .map(item => {
      const label = isSymptom
        ? (SYMPTOM_MAP[item.key] ? SYMPTOM_MAP[item.key].label : item.key)
        : (MOOD_MAP[item.key] ? MOOD_MAP[item.key].label : item.key);
      const p1 = Math.round(item.preRate * 100);
      const p2 = Math.round(item.restRate * 100);
      return `${isSymptom ? "Симптом" : "Настроение"} «${label}» чаще отмечается накануне месячных: в ${p1}% дней за 5 дней до начала против ${p2}% в остальные дни.`;
    });

  insights.push(...rank(totalSymptoms, preSymptoms, true));
  insights.push(...rank(totalMoods, preMoods, false));
  return insights;
}

