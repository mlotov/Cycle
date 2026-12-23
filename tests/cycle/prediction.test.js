// Запуск: node --test tests/cycle/
const test = require("node:test");
const assert = require("node:assert/strict");
const { predict, CONFIG, _internals } = require("../../prediction.js");

const MS = 86400000;
const iso = n => new Date(n * MS).toISOString().slice(0, 10);
const num = s => Math.round(Date.parse(s + "T00:00:00Z") / MS);
const diff = (a, b) => num(b) - num(a);

// Из списка длин циклов собираем даты начала, заканчивая lastStart.
function startsFromLengths(lengths, first = "2024-01-05") {
  const out = [first];
  let cur = num(first);
  for (const l of lengths) {
    cur += l;
    out.push(iso(cur));
  }
  return out;
}

function run(lengths, daysAfterLast, extra = {}) {
  const starts = startsFromLengths(lengths);
  const today = iso(num(starts[starts.length - 1]) + daysAfterLast);
  return { starts, today, pred: predict({ starts, today, ...extra }) };
}

test("нет данных / одна дата", () => {
  assert.equal(predict({ starts: [], today: "2025-01-01" }).reason, "no_periods");
  assert.equal(predict({ starts: ["2025-01-01"], today: "2025-01-10" }).reason, "not_enough");
});

test("будущие даты начала игнорируются", () => {
  const p = predict({ starts: ["2025-01-01", "2025-03-01"], today: "2025-01-20" });
  assert.equal(p.reason, "not_enough");
});

test("регулярный цикл: прогноз около 28 дней, узкий диапазон, хорошая уверенность", () => {
  const { starts, pred } = run([28, 28, 29, 27, 28, 28, 29, 28], 10);
  assert.ok(pred.available);
  const last = starts[starts.length - 1];
  assert.equal(diff(last, pred.predictedStart), 28);
  assert.ok(diff(pred.rangeStart, pred.rangeEnd) <= 8, "диапазон должен быть узким");
  assert.ok(["high", "medium"].includes(pred.confidence));
  assert.equal(pred.noteCode, "regular");
  assert.equal(pred.excluded.length, 0);
});

test("мало данных: один цикл → низкая уверенность и широкий диапазон", () => {
  const { pred } = run([30], 5);
  assert.equal(pred.confidence, "low");
  assert.equal(pred.noteCode, "few_data");
  assert.ok(diff(pred.rangeStart, pred.rangeEnd) >= 8);
  // Прогноз сжат к 28, а не слепо равен 30.
  assert.ok(pred.unconditionalLength > 28 && pred.unconditionalLength < 30);
});

test("пропущенная отметка (цикл ≈ 2× медианы) исключается из обучения", () => {
  const { pred } = run([28, 29, 27, 28, 57, 28, 29], 5);
  assert.equal(pred.excluded.length, 1);
  assert.equal(pred.excluded[0].length, 57);
  assert.equal(pred.excluded[0].reason, "missed_entry");
  assert.ok(Math.abs(pred.unconditionalLength - 28) < 1);
});

test("невозможная длина цикла отсеивается всегда, даже при малой истории", () => {
  const { pred } = run([28, 120, 28], 3);
  assert.equal(pred.excluded.length, 1);
  assert.equal(pred.excluded[0].reason, "implausible");
});

test("нет ни одного допустимого цикла → reason=implausible", () => {
  const { pred } = run([200], 3);
  assert.equal(pred.available, false);
  assert.equal(pred.reason, "implausible");
});

test("ручное исключение цикла", () => {
  const lengths = [28, 28, 28, 40];
  const starts = startsFromLengths(lengths);
  const today = iso(num(starts[starts.length - 1]) + 3);
  const withAll = predict({ starts, today });
  const without = predict({ starts, today, excludeStarts: [starts[3]] });
  assert.equal(without.excluded[0].reason, "manual");
  assert.ok(without.unconditionalLength < withAll.unconditionalLength);
});

test("нерегулярные циклы: диапазон заметно шире, чем у регулярных", () => {
  const regular = run([28, 28, 29, 27, 28, 28, 29, 28], 5).pred;
  const irregular = run([24, 35, 28, 41, 26, 33, 22, 38], 5).pred;
  const width = p => diff(p.rangeStart, p.rangeEnd);
  assert.ok(width(irregular) > width(regular) * 1.8);
  assert.ok(["low", "medium"].includes(irregular.confidence));
});

test("цикл идёт дольше обычного: прогноз не в прошлом, диапазон не раньше сегодня", () => {
  const { today, pred } = run([26, 30, 28, 32, 27, 31], 31);
  assert.ok(pred.usedConditional);
  assert.equal(pred.noteCode, "conditional");
  assert.ok(pred.predictedStart >= today);
  assert.ok(pred.rangeStart >= today);
});

test("цикл намного длиннее всех прошлых → noEvidence, очень низкая уверенность", () => {
  const { today, pred } = run([28, 28, 29, 27, 28, 28], 55);
  assert.ok(pred.noEvidence);
  assert.equal(pred.confidence, "very_low");
  assert.ok(pred.predictedStart >= today);
  assert.ok(diff(pred.rangeStart, pred.rangeEnd) >= 10);
});

test("будущие циклы: три штуки, неопределённость растёт", () => {
  const { pred } = run([26, 30, 28, 32, 27, 31, 29, 28], 5);
  assert.equal(pred.future.length, CONFIG.futureCycles);
  const widths = pred.future.map(f => diff(f.rangeStart, f.rangeEnd));
  assert.ok(widths[1] > widths[0]);
  assert.ok(widths[2] > widths[1]);
  for (let i = 1; i < pred.future.length; i++) {
    assert.ok(pred.future[i].start > pred.future[i - 1].start);
  }
});

test("нет накопления ошибки округления: 3-й цикл = 2 × 28.5, а не 2 × 29", () => {
  const { pred } = run([28, 29, 28, 29, 28, 29, 28, 29], 5);
  const span = diff(pred.future[0].start, pred.future[2].start);
  assert.equal(span, 57);
});

test("овуляция = старт − 14, фертильное окно 7 дней", () => {
  const { pred } = run([28, 28, 29, 27, 28], 5);
  const f = pred.future[0];
  assert.equal(diff(f.ovulation, f.start), CONFIG.lutealLength);
  assert.equal(diff(f.fertileStart, f.fertileEnd), 6);
});

test("длительность месячных отражается в end", () => {
  const { pred } = run([28, 28, 28], 5, { periodLength: 6 });
  assert.equal(diff(pred.future[0].start, pred.future[0].end), 5);
});

test("устойчивость к переходу на летнее время (даты считаются в UTC)", () => {
  const p = predict({ starts: ["2025-03-01", "2025-03-29", "2025-04-26", "2025-05-24"], today: "2025-05-30" });
  assert.equal(p.lengths.join(","), "28,28,28");
  assert.equal(diff(p.lastStart, p.predictedStart), 28);
});

test("веса: сумма = 1, при малой истории равные, тренд выключен до 8 циклов", () => {
  const { pred: short } = run([28, 29, 27, 28], 5);
  const active = short.models.filter(m => m.active);
  assert.equal(active.length, 2);
  assert.ok(Math.abs(active.reduce((s, m) => s + m.weight, 0) - 1) < 1e-9);
  assert.ok(Math.abs(active[0].weight - active[1].weight) < 1e-9);
  assert.equal(short.models.find(m => m.id === "trend").active, false);

  const { pred: long } = run([28, 29, 27, 28, 29, 28, 27, 28, 29, 28], 5);
  const act = long.models.filter(m => m.active);
  assert.equal(act.length, 3);
  assert.ok(Math.abs(act.reduce((s, m) => s + m.weight, 0) - 1) < 1e-9);
});

test("предсказательное распределение: без усечения медиана = центр, с усечением — правее", () => {
  const { predictiveDistribution } = _internals;
  const free = predictiveDistribution(28, 2, 8, -Infinity);
  assert.ok(Math.abs(free.quantile(0.5) - 28) < 0.3);
  const cut = predictiveDistribution(28, 2, 8, 30);
  assert.ok(cut.quantile(0.5) > 30);
  assert.ok(cut.survival < 0.25);
});
