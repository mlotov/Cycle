const $ = id => document.getElementById(id);
const text = (id, value) => { $(id).textContent = value; };
const node = (tag, value, cls = "") => {
  const el = document.createElement(tag);
  el.className = cls;
  if (value != null) el.textContent = value;
  return el;
};
const check = (ok, message) => { if (!ok) throw new Error(message); };
const obj = x => x != null && typeof x === "object" && !Array.isArray(x);
const clone = x => JSON.parse(JSON.stringify(x));
const on = (id, event, fn) => $(id).addEventListener(event, fn);
let toastTimer, busy = false;

function say(message) {
  text("toast", message);
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $("toast").hidden = true; }, 7000);
}
function action(fn) {
  return async event => {
    event.preventDefault();
    if (busy) return;
    busy = true;
    try { await fn(); }
    catch (e) { say(e.message || "Не удалось выполнить действие."); }
    finally { busy = false; }
  };
}

// Дата устройства — локальная. Разности календарных дат считаются в UTC,
// поэтому перевод часов не добавляет и не отнимает день.
const DAY = 86400000;
const num = s => Date.parse(s + "T00:00:00Z") / DAY;
const iso = n => new Date(n * DAY).toISOString().slice(0, 10);
const plus = (s, days) => iso(num(s) + days);
const diff = (a, b) => num(b) - num(a);
function today() {
  const d = new Date();
  return iso(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY);
}
function validDate(s) {
  return typeof s === "string" && /^(19|20|21)\d\d-\d\d-\d\d$/.test(s)
    && Number.isFinite(num(s)) && iso(num(s)) === s;
}
const format = options => new Intl.DateTimeFormat("ru-RU", { ...options, timeZone:"UTC" });
const fullFmt = format({ day:"numeric", month:"long", year:"numeric" });
const shortFmt = format({ day:"numeric", month:"short" });
const monthFmt = format({ month:"long", year:"numeric" });
const dateText = (s, f = fullFmt) => f.format(num(s) * DAY);
const decimal = n => n.toLocaleString("ru-RU", { maximumFractionDigits:1 });

const sum = a => a.reduce((s, x) => s + x, 0);
const mean = a => sum(a) / a.length;
function quantile(a, p) {
  const sorted = [...a].sort((x, y) => x - y);
  const j = (sorted.length - 1) * p, k = Math.floor(j);
  return sorted[k] + (j - k) * (sorted[Math.ceil(j)] - sorted[k]);
}

// В каждом тесте i модель видит только интервалы [0, i).
// Ошибка i меняет веса только для СЛЕДУЮЩИХ прогнозов.
function forecast(lengths) {
  if (lengths.length < 3) return null;
  const errors = [], baselineErrors = [];
  let total = 0, losses = [7, 7, 7, 7];

  for (let i = 0; i <= lengths.length; i++) {
    if (i >= 3) {
      const tail = lengths.slice(Math.max(0, i - 12), i);
      const recency = tail.map((_, j) => 0.8 ** (tail.length - 1 - j));
      const candidates = [
        total / i,
        quantile(tail, 0.5),
        mean(tail.slice(-3)),
        sum(tail.map((v, j) => v * recency[j])) / sum(recency)
      ];

      const scores = losses.map(loss => 1 / (4 + loss) ** 2);
      const z = sum(scores);
      // Часть веса всегда распределена поровну: несколько удачных
      // совпадений не должны делать одну модель единственной.
      const weights = scores.map(s => 0.2 / scores.length + 0.8 * s / z);
      const point = Math.round(sum(candidates.map((v, j) => v * weights[j])));

      if (i === lengths.length) {
        const recentErrors = errors.slice(-12);
        const pad = Math.max(2, recentErrors.length ? Math.ceil(quantile(recentErrors, 0.8)) : 0);
        const small = tail.length < 10;
        const low = Math.max(1, Math.min(point - pad,
          Math.floor(small ? Math.min(...tail) : quantile(tail, 0.1))));
        const high = Math.max(point + pad,
          Math.ceil(small ? Math.max(...tail) : quantile(tail, 0.9)));
        return { point, low, high, errors, baselineErrors };
      }

      const actual = lengths[i];
      errors.push(Math.abs(point - actual));
      baselineErrors.push(Math.abs(Math.round(candidates[0]) - actual));
      losses = losses.map((old, j) =>
        0.8 * old + 0.2 * Math.abs(Math.round(candidates[j]) - actual));
    }
    total += lengths[i];
  }
}

const MOODS = ["Радостное", "Спокойное", "Обычное", "Грустное", "Тревожное", "Раздражённое"];
const FLOWS = ["Нет", "Мажущие", "Слабые", "Умеренные", "Обильные", "Очень обильные"];
const SYM = ["Спазмы", "Головная боль", "Боль в пояснице", "Усталость",
             "Вздутие", "Тошнота", "Чувствительность груди", "Акне"];
const blankPrefs = () => ({ name:"", sender:"", theme:"auto", love:false });
const blank = () => ({ version:1, cycles:[], diary:{}, prefs:blankPrefs() });

function cleanCycles(list) {
  check(Array.isArray(list) && list.length <= 2400, "Некорректный список начал.");
  const seen = new Set();
  const cycles = list.map(r => {
    check(obj(r) && validDate(r.start), "В истории есть некорректная дата начала.");
    check(!seen.has(r.start), "В файле два начала с одной датой: " + r.start);
    seen.add(r.start);
    let end = r.end || null;

    // Поддержка первоначального JSON: {start, periodDays}.
    if (r.periodDays != null) {
      check(Number.isInteger(r.periodDays) && r.periodDays >= 1 && r.periodDays <= 366,
        "Некорректное число дней кровотечения.");
      const inferred = plus(r.start, r.periodDays - 1);
      check(!end || end === inferred, "Конец записи не совпадает с её длительностью.");
      end = inferred;
    }
    check(!end || (validDate(end) && end >= r.start), "Проверь последний день кровотечения.");
    check(r.gapBefore == null || typeof r.gapBefore === "boolean", "Некорректная отметка пропуска.");
    return { start:r.start, end, gapBefore:r.gapBefore === true };
  }).sort((a, b) => a.start.localeCompare(b.start));

  for (let i = 1; i < cycles.length; i++) {
    check(!cycles[i - 1].end || cycles[i - 1].end < cycles[i].start,
      "Две записи о кровотечении пересекаются. Проверь даты.");
  }
  return cycles;
}
function shortString(v, max) {
  if (v == null) return "";
  check(typeof v === "string" && v.length <= max, "В файле некорректное текстовое поле.");
  return v;
}
function optionalNumber(v, max, integer = false) {
  if (v == null || v === "") return null;
  check(typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max
    && (!integer || Number.isInteger(v)), "Проверь числовые показатели дневника.");
  return v;
}
function cleanState(raw) {
  check(obj(raw) && raw.version === 1, "Неизвестный формат дневника.");
  const cycles = cleanCycles(raw.cycles);
  const entries = raw.diary ?? {};
  check(obj(entries) && Object.keys(entries).length <= 40000, "Некорректный дневник.");
  const diary = {};
  for (const [day, d] of Object.entries(entries)) {
    check(validDate(day) && obj(d), "Некорректная запись дня.");
    const mood = d.mood || "", flow = d.flow || "", symptoms = d.symptoms ?? [];
    check((!mood || MOODS.includes(mood)) && (!flow || FLOWS.includes(flow)), "Неизвестная отметка дня.");
    check(Array.isArray(symptoms) && symptoms.every(s => SYM.includes(s)), "Некорректный список симптомов.");
    diary[day] = {
      mood, flow, symptoms:[...new Set(symptoms)], pain:optionalNumber(d.pain, 10, true),
      sleep:optionalNumber(d.sleep, 24), note:shortString(d.note, 3000)
    };
  }
  const p = raw.prefs ?? blankPrefs();
  check(obj(p) && ["auto", "light", "dark"].includes(p.theme), "Некорректная тема.");
  return { version:1, cycles, diary, prefs:{
    name:shortString(p.name, 48), sender:shortString(p.sender, 48),
    theme:p.theme, love:p.love === true
  }};
}

// На диск записывается только зашифрованный контейнер.
// Соль создаётся при создании дневника, новый IV — при каждом сохранении.
const STORE = "cycle:v1:" + new URL("./", location.href).pathname;
const enc = new TextEncoder(), dec = new TextDecoder();
const random = n => crypto.getRandomValues(new Uint8Array(n));
let key, salt, snapshot = null, state = null, fresh;

function b64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 16384)
    s += String.fromCharCode(...bytes.subarray(i, i + 16384));
  return btoa(s);
}
function bytes(s) {
  check(typeof s === "string" && s.length <= 10000000, "Повреждённый контейнер.");
  return Uint8Array.from(atob(s), c => c.charCodeAt(0));
}
async function derive(password, s) {
  const material = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name:"PBKDF2", hash:"SHA-256", iterations:600000, salt:s }, material,
    { name:"AES-GCM", length:256 }, false, ["encrypt", "decrypt"]);
}
async function unpack(box, password) {
  check(obj(box) && box.format === "Cycle-v1", "Неизвестный формат копии.");
  const s = bytes(box.salt), iv = bytes(box.iv), ct = bytes(box.data);
  check(s.length === 16 && iv.length === 12 && ct.length >= 16, "Повреждённый файл.");
  const k = await derive(password, s);
  let plain;
  try { plain = await crypto.subtle.decrypt({ name:"AES-GCM", iv }, k, ct); }
  catch { throw new Error("Не подошёл пароль или повреждена копия. Данные не изменены."); }
  return { key:k, salt:s, state:cleanState(JSON.parse(dec.decode(plain))) };
}
async function save(next) {
  const clean = cleanState(next), iv = random(12);
  const ct = await crypto.subtle.encrypt({ name:"AES-GCM", iv }, key, enc.encode(JSON.stringify(clean)));
  const value = JSON.stringify({ format:"Cycle-v1", salt:b64(salt), iv:b64(iv), data:b64(new Uint8Array(ct)) });
  const write = () => {
    check(localStorage.getItem(STORE) === snapshot,
      "Дневник изменился в другой вкладке. Закрой эту вкладку и открой дневник заново.");
    try { localStorage.setItem(STORE, value); }
    catch { throw new Error("Браузер не сохранил изменения. Проверь свободное место и разрешение на хранение данных."); }
    snapshot = value;
    state = clean;
  };
  if (navigator.locks) await navigator.locks.request(STORE, write);
  else write();
}

let chosen = today(), month = chosen.slice(0, 7), asOf = today();
let actual = [], rows = [], last = null, model = null;
const media = matchMedia("(prefers-color-scheme: dark)");
function applyTheme() {
  const pref = state?.prefs.theme || "auto";
  document.documentElement.dataset.theme = pref === "auto" ? (media.matches ? "dark" : "light") : pref;
}
media.addEventListener("change", applyTheme);

function page(id) {
  document.querySelectorAll(".page").forEach(el => { el.hidden = el.id !== id; });
  document.querySelectorAll("[data-page]").forEach(el => {
    if (el.dataset.page === id) el.setAttribute("aria-current", "page");
    else el.removeAttribute("aria-current");
  });
  window.scrollTo(0, 0);
}
function analyze() {
  asOf = today();
  actual = state.cycles.filter(c => c.start <= asOf);
  last = actual.at(-1) || null;
  rows = [];
  for (let i = 1; i < actual.length; i++) {
    if (!actual[i].gapBefore)
      rows.push({ start:actual[i - 1].start, length:diff(actual[i - 1].start, actual[i].start) });
  }
  model = forecast(rows.map(r => r.length));
}
function drawHome() {
  const p = state.prefs;
  text("dateline", dateText(asOf));
  text("hello", p.name ? `Привет, ${p.name} ♡` : "Мой ритм ♡");
  const elapsed = last ? diff(last.start, asOf) : null;
  text("cycleDay", last ? elapsed + 1 : "—");
  text("homeTitle", last ? "С последнего начала" : "Начнём с первой даты");
  text("homeText", last ? `Последняя отметка: ${dateText(last.start)}.`
    : "Отметь первый день месячных или импортируй свою историю в разделе «Мой Cycle».");

  if (last && elapsed >= 90)
    $("homeText").append(" Если новых месячных действительно не было, стоит обратиться к врачу, а не ждать прогноза.");

  $("loveCard").hidden = !p.love;
  text("loveFrom", p.sender ? `Я рядом. С любовью, ${p.sender} ♡` : "Побереги себя сегодня ♡");

  const future = state.cycles.some(c => c.start > asOf || (c.end && c.end > asOf));
  $("dateWarning").hidden = !future;
  text("dateWarning", "Есть даты позже сегодняшнего дня на устройстве. Проверь год в истории и часы телефона. Будущие начала не участвуют в прогнозе.");

  if (!model) {
    text("point", "Пока собираем историю");
    text("windowText", `Для первого прогноза нужны 3 завершённых интервала. Сейчас: ${rows.length}.`);
    text("conditional", "Длительность цикла — расстояние между началами двух менструаций, а не число дней кровотечения.");
    return;
  }
  text("point", `Ориентир: ${dateText(plus(last.start, model.point))}`);
  text("windowText", `Окно начала: ${dateText(plus(last.start, model.low))} — ${dateText(plus(last.start, model.high))}.`);
  let info = "Это исходный прогноз по завершённым циклам. Окно отражает прошлый разброс и ошибки, но не гарантирует дату.";
  if (elapsed >= model.point) {
    const longer = rows.map(r => r.length).filter(n => n > elapsed);
    info = longer.length >= 3
      ? `Если нового начала до сегодняшнего дня ещё не было: в истории есть ${longer.length} более длинных интервала(ов). В них от этой отметки до начала оставалось ${Math.min(...longer) - elapsed}–${Math.max(...longer) - elapsed} дн. Исходный прогноз выше не сдвигается.`
      : "Если нового начала ещё не было, сопоставимых длинных циклов слишком мало для уточнения. Новую дату приложение не придумывает.";
  }
  text("conditional", info);
}

function choose(s) {
  if (!validDate(s)) return;
  chosen = s; month = s.slice(0, 7);
  drawCalendar(); fillDay();
}
function openDay(s, diary = false) {
  choose(s); page("cal");
  $("cycleDetails").open = !diary;
  $("diaryDetails").open = diary;
  $(diary ? "diaryDetails" : "cycleDetails").scrollIntoView({ block:"nearest" });
}
function drawCalendar() {
  const first = month + "-01";
  const [y, m] = month.split("-").map(Number);
  const offset = (new Date(num(first) * DAY).getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  text("monthLabel", dateText(first, monthFmt));
  const grid = $("grid");
  grid.replaceChildren();
  for (let i = 0; i < offset; i++) grid.append(node("span"));
  const low = model ? plus(last.start, model.low) : "";
  const high = model ? plus(last.start, model.high) : "";

  for (let d = 1; d <= count; d++) {
    const s = month + "-" + String(d).padStart(2, "0");
    const fact = s <= asOf && actual.some(c => c.start <= s && s <= (c.end || c.start));
    const pred = !fact && !!model && s >= low && s <= high;
    const noted = !!state.diary[s];
    const b = node("button", d, "day");
    for (const [cls, yes] of Object.entries({ fact, pred, noted, selected:s === chosen, today:s === asOf }))
      if (yes) b.classList.add(cls);
    b.setAttribute("aria-pressed", String(s === chosen));
    b.setAttribute("aria-label", [dateText(s), fact && "отмеченные месячные", pred && "окно начала",
      noted && "есть дневник"].filter(Boolean).join(", "));
    b.onclick = () => choose(s);
    grid.append(b);
  }
  $("jump").value = chosen;
}
function shiftMonth(delta) {
  const [y, m] = month.split("-").map(Number);
  const first = iso(Date.UTC(y, m - 1 + delta, 1) / DAY);
  if (validDate(first)) { month = first.slice(0, 7); drawCalendar(); }
}
function fillDay() {
  const c = state.cycles.find(v => v.start === chosen);
  const recent = actual.filter(v => v.start <= chosen).at(-1);
  const d = state.diary[chosen];
  text("picked", dateText(chosen));
  text("dayInfo", chosen > asOf ? "Будущая дата — фактическое самочувствие пока не отмечается."
    : recent ? `День ${diff(recent.start, chosen) + 1} от последнего отмеченного начала.`
    : "До этой даты нет отмеченного начала.");
  text("cycleSummary", c ? "Изменить начало или окончание месячных" : "Отметить начало месячных");
  $("start").value = chosen; $("start").max = asOf;
  $("end").value = c?.end || ""; $("end").max = asOf;
  $("gap").checked = !!c?.gapBefore;
  $("dropCycle").hidden = !c;
  $("mood").value = d?.mood || ""; $("flow").value = d?.flow || "";
  $("pain").value = d?.pain ?? ""; $("sleep").value = d?.sleep ?? "";
  $("note").value = d?.note || "";
  $("symptoms").querySelectorAll("input").forEach(el => { el.checked = d?.symptoms.includes(el.value) || false; });
  $("dropDiary").hidden = !d;
}

function drawStats() {
  const lengths = rows.map(r => r.length);
  const bleeding = actual.filter(c => c.end && c.end <= asOf).map(c => diff(c.start, c.end) + 1);
  const metrics = $("metrics");
  metrics.replaceChildren();
  for (const [title, value] of [
    ["Завершённых в расчёте", String(rows.length)],
    ["Средний цикл", lengths.length ? decimal(mean(lengths)) + " дн." : "—"],
    ["Медиана цикла", lengths.length ? decimal(quantile(lengths, 0.5)) + " дн." : "—"],
    ["Кровотечение в среднем", bleeding.length ? decimal(mean(bleeding)) + " дн." : "—"]
  ]) {
    const card = node("div", null, "metric");
    card.append(node("small", title), node("b", value));
    metrics.append(card);
  }
  const bars = $("bars"); bars.replaceChildren();
  const tail = rows.slice(-12);
  if (!tail.length) bars.append(node("p", "График появится после второго отмеченного начала.", "muted"));
  else {
    const max = Math.max(...tail.map(r => r.length));
    for (const r of tail) {
      const line = node("div", null, "barRow"), track = node("div", null, "track"), bar = node("div", null, "bar");
      bar.style.width = (100 * r.length / max) + "%"; track.append(bar);
      line.append(node("span", dateText(r.start, shortFmt)), track, node("b", r.length + " д."));
      bars.append(line);
    }
    bars.append(node("small", `Последние ${tail.length} завершённых. Диапазон всей истории: ${Math.min(...lengths)}–${Math.max(...lengths)} дн.`));
  }

  if (model?.errors.length) {
    text("backtest", `Последовательных проверок: ${model.errors.length}. Средняя абсолютная ошибка Cycle: ${decimal(mean(model.errors))} дн.; простого среднего: ${decimal(mean(model.baselineErrors))} дн. Меньше — лучше.`);
  } else {
    text("backtest", "Для первого сравнения нужны 4 полных интервала: 3 для начального расчёта и ещё 1 для проверки.");
  }
  text("method", "Для каждого прошлого прогноза использовались только более ранние циклы. Сравниваются среднее, медиана недавней истории, последние три цикла и среднее с большим весом свежих наблюдений. Это ретроспективная проверка, не обещание будущей точности.");

  const diary = Object.entries(state.diary).filter(([s]) => s <= asOf).map(([, d]) => d);
  const top = SYM.map(s => [s, diary.filter(d => d.symptoms.includes(s)).length])
    .filter(([, n]) => n).sort((a, b) => b[1] - a[1]).slice(0, 3);
  text("symStats", diary.length
    ? `Дней с записями: ${diary.length}. ` + (top.length
      ? "Частые отметки: " + top.map(([s, n]) => `${s.toLowerCase()} — ${n} дн.`).join("; ") + "."
      : "Симптомы пока не отмечены.")
    : "Пока нет записей. Здесь появится частота отмеченных симптомов, без медицинских выводов.");

  const history = $("history"); history.replaceChildren();
  if (!state.cycles.length) history.append(node("p", "История пока пустая.", "muted"));
  for (let i = state.cycles.length - 1; i >= 0; i--) {
    const c = state.cycles[i], next = state.cycles[i + 1];
    let desc = c.start > asOf ? "позже даты устройства"
      : !next || next.start > asOf ? "текущий, не завершён"
      : next.gapBefore ? "неполная история, исключён"
      : `цикл: ${diff(c.start, next.start)} дн.`;
    if (c.end) desc += ` · кровотечение: ${diff(c.start, c.end) + 1} дн.`;
    const line = node("div", null, "histRow");
    const b = node("button", dateText(c.start), "quiet");
    b.onclick = () => openDay(c.start);
    line.append(b, node("small", desc)); history.append(line);
  }
}
function render() {
  analyze(); applyTheme(); drawHome(); drawCalendar(); fillDay(); drawStats();
  const p = state.prefs;
  $("name").value = p.name; $("sender").value = p.sender;
  $("theme").value = p.theme; $("love").checked = p.love;
}

for (const [id, options] of [["mood", MOODS], ["flow", FLOWS]]) {
  $(id).add(new Option("Не отмечено", ""));
  options.forEach(s => $(id).add(new Option(s, s)));
}
for (const s of SYM) {
  const label = node("label", null, "chip"), input = node("input");
  input.type = "checkbox"; input.value = s;
  label.append(input, document.createTextNode(s)); $("symptoms").append(label);
}
document.querySelectorAll("[data-page]").forEach(b => { b.onclick = () => page(b.dataset.page); });
on("prev", "click", () => shiftMonth(-1));
on("next", "click", () => shiftMonth(1));
on("jump", "change", () => choose($("jump").value));
on("quickStart", "click", () => openDay(today()));
on("quickDiary", "click", () => openDay(today(), true));
on("print", "click", () => window.print());
on("lock", "click", () => location.reload());

on("entry", "submit", action(async () => {
  const password = $("pass").value;
  snapshot = localStorage.getItem(STORE);
  check((snapshot === null) === fresh, "Состояние дневника изменилось. Обнови страницу.");
  if (fresh) {
    check(password.length >= 10, "Придумай пароль длиной не менее 10 символов.");
    check(password === $("repeat").value, "Пароли не совпали.");
    salt = random(16); key = await derive(password, salt);
    await save(blank());
  } else {
    const opened = await unpack(JSON.parse(snapshot), password);
    key = opened.key; salt = opened.salt; state = opened.state;
  }
  $("pass").value = ""; $("repeat").value = "";
  $("gate").hidden = true; $("shell").hidden = false; $("lock").hidden = false;
  render(); page("home");
}));

on("cycleForm", "submit", action(async () => {
  const start = $("start").value, end = $("end").value || null;
  check(validDate(start) && start <= today(), "Начало не может быть в будущем.");
  check(!end || (validDate(end) && end >= start && end <= today()), "Проверь дату окончания.");
  const d = clone(state);
  d.cycles = d.cycles.filter(c => c.start !== chosen);
  check(!d.cycles.some(c => c.start === start), "На эту дату уже есть начало.");
  d.cycles.push({ start, end, gapBefore:$("gap").checked });
  await save(d); chosen = start; month = start.slice(0, 7);
  render(); say("Запись сохранена. Прогноз пересчитан.");
}));
on("dropCycle", "click", action(async () => {
  if (!confirm("Удалить это начало? Записи самочувствия останутся.")) return;
  const d = clone(state);
  d.cycles = d.cycles.filter(c => c.start !== chosen);
  await save(d); render(); say("Начало удалено.");
}));
on("diaryForm", "submit", action(async () => {
  check(chosen <= today(), "Нельзя записать фактическое самочувствие на будущую дату.");
  const d = clone(state);
  const val = id => $(id).value === "" ? null : $(id).valueAsNumber;
  const entry = {
    mood:$("mood").value, flow:$("flow").value, pain:val("pain"), sleep:val("sleep"),
    symptoms:[...$("symptoms").querySelectorAll("input:checked")].map(el => el.value),
    note:$("note").value.trim()
  };
  if (!entry.mood && !entry.flow && entry.pain == null && entry.sleep == null && !entry.symptoms.length && !entry.note)
    delete d.diary[chosen];
  else d.diary[chosen] = entry;
  await save(d); render(); say("Дневник сохранён.");
}));
on("dropDiary", "click", action(async () => {
  if (!confirm("Удалить запись самочувствия за выбранный день?")) return;
  const d = clone(state); delete d.diary[chosen];
  await save(d); render(); say("Запись дня удалена.");
}));
on("prefsForm", "submit", action(async () => {
  const d = clone(state);
  d.prefs = { name:$("name").value.trim(), sender:$("sender").value.trim(),
    theme:$("theme").value, love:$("love").checked };
  await save(d); render(); say("Оформление сохранено.");
}));

on("backup", "click", action(async () => {
  const url = URL.createObjectURL(new Blob([snapshot], { type:"application/json" }));
  const a = node("a"); a.href = url; a.download = "cycle-backup-" + today() + ".json";
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}));
on("importForm", "submit", action(async () => {
  const file = $("file").files[0];
  check(file && file.size <= 8 * 1024 * 1024, "Выбери JSON-файл размером до 8 МБ.");
  let raw;
  try { raw = JSON.parse((await file.text()).replace(/^\uFEFF/, "")); }
  catch { throw new Error("Это не JSON-файл. Скопируй содержимое без тройных обратных кавычек."); }

  if (raw?.format === "Cycle-v1") {
    const password = $("backupPass").value;
    $("backupPass").value = "";
    check(password, "Введи пароль, которым была защищена эта копия.");
    const restored = await unpack(raw, password);
    if (!confirm("Заменить все текущие записи содержимым копии? Пароль этого устройства не изменится.")) return;
    await save(restored.state);
  } else {
    check(raw?.version === 1 && Array.isArray(raw.cycles), "Нужен файл истории с version: 1 и массивом cycles.");
    const incoming = cleanCycles(raw.cycles);
    const d = clone(state), map = new Map(d.cycles.map(c => [c.start, c]));
    const duplicates = incoming.filter(c => map.has(c.start)).length;
    if (!confirm(`Начал в файле: ${incoming.length}. Совпадающих дат на замену: ${duplicates}. Дневник самочувствия останется. Импортировать?`)) return;
    incoming.forEach(c => map.set(c.start, c)); d.cycles = [...map.values()];
    await save(d);
  }
  $("file").value = ""; $("backupPass").value = "";
  render(); page("home"); say("Импорт завершён на этом устройстве.");
}));
on("erase", "click", action(async () => {
  if (!confirm("Удалить все локальные записи? Восстановление возможно только из отдельной копии.")) return;
  localStorage.removeItem(STORE); location.reload();
}));

window.addEventListener("storage", e => { if (e.key === STORE || e.key === null) location.reload(); });
window.addEventListener("pageshow", e => { if (e.persisted) location.reload(); });
let hiddenAt = null;
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { hiddenAt = Date.now(); return; }
  if (state && hiddenAt != null && Date.now() - hiddenAt > 5 * 60000) location.reload();
  else if (state && today() !== asOf) render();
  hiddenAt = null;
});

applyTheme();
try {
  check(globalThis.isSecureContext && globalThis.crypto?.subtle, "Для защищённого дневника нужен HTTPS или localhost.");
  fresh = localStorage.getItem(STORE) === null;
  $("repeatRow").hidden = !fresh; $("repeat").required = fresh;
  $("pass").autocomplete = fresh ? "new-password" : "current-password";
  text("gateTitle", fresh ? "Твой ритм. Твой дневник." : "С возвращением ♡");
  text("gateText", fresh
    ? "Придумай личный пароль от 10 символов. Сброса по почте нет — сохрани пароль в надёжном месте."
    : "Введи пароль, чтобы открыть записи на этом устройстве.");
  text("enter", fresh ? "Создать личный дневник" : "Открыть дневник");
} catch (e) {
  text("gateText", e.message || "Браузер не разрешает локальное хранение.");
  $("enter").disabled = true;
}

if ("serviceWorker" in navigator && globalThis.isSecureContext) {
  navigator.serviceWorker.register("./sw.js").catch(() => {
    say("Офлайн-режим не включился. Онлайн-версия остаётся доступной.");
  });
}
