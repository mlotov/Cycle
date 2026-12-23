import { E } from "../lib/cycle";
import { calendarToday, openSheet, selectDay, shiftCalendar, useAppState, useUi } from "../lib/store";
import { Badge, Group, Icon, LargeTitle, NavBar, Row, Tile } from "../components/ui";
import { cn } from "../utils/cn";

export function Calendar() {
  const state = useAppState();
  const ui = useUi();
  const today = E.todayISO();
  const pred = E.getPrediction();
  const selected: string = E.isValidISO(ui.selectedDate) ? ui.selectedDate : today;

  const cursor = E.parseISO(ui.calendarMonth);
  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const offset = (new Date(year, month, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const total = Math.ceil((offset + daysInMonth) / 7) * 7;

  const cells = Array.from({ length: total }, (_, idx) => {
    const date = new Date(year, month, 1 - offset + idx);
    const iso: string = E.isoFromDate(date);
    const actual = E.isActualPeriodDate(iso);
    const predicted = !actual && iso >= today && E.isPredictedPeriodDate(iso, pred);
    const fert = actual ? null : E.getFertilityStatus(iso, pred);
    const log = !!(state.daily[iso] && !E.isEmptyEntry(state.daily[iso]));
    const labels = [E.fmtDateLongWeekday(iso)];
    if (actual) labels.push("месячные");
    if (predicted) labels.push("прогноз месячных");
    if (fert === "fertile") labels.push("фертильное окно");
    if (fert === "ovulation") labels.push("овуляция");
    if (log) labels.push("есть запись дневника");
    return { date, iso, actual, predicted, fert, log, label: labels.join(", ") };
  });

  const isFuture = selected > today;
  const rawEntry = state.daily[selected];
  const entry = rawEntry && !E.isEmptyEntry(rawEntry) ? rawEntry : null;
  const selPeriod = E.findPeriodOn(selected);
  const selPredicted = selected >= today && E.isPredictedPeriodDate(selected, pred);
  const selFert = E.getFertilityStatus(selected, pred);

  let cycleDay: number | null = null;
  if (selected <= today) {
    const starts: string[] = E.sortPeriods()
      .map((p: { start: string }) => p.start)
      .filter((s: string) => s <= selected);
    if (starts.length) cycleDay = E.diffDays(starts[starts.length - 1], selected) + 1;
  }

  const summary = entry ? E.dailyEntrySummary(entry) : [];

  return (
    <>
      <NavBar title="Календарь" />
      <LargeTitle title="Календарь" subtitle="Отмечай первый день месячных — Cycle подскажет окно следующего начала." />

      <section className="card rise mb-4 px-3 pb-3 pt-3">
        <div className="flex items-center justify-between px-2 pb-2">
          <h2 className="t-title3 capitalize">
            {E.MONTHS[month]} <span className="text-label-2">{year}</span>
          </h2>
          <div className="flex items-center gap-1">
            <button type="button" className="glass-btn" onClick={() => shiftCalendar(-1)} aria-label="Предыдущий месяц">
              <Icon name="chevronLeft" size={18} strokeWidth={2.6} />
            </button>
            <button
              type="button"
              className="t-sub min-h-[38px] rounded-full bg-fill px-3.5 font-medium text-pink transition active:scale-95"
              onClick={calendarToday}
            >
              Сегодня
            </button>
            <button type="button" className="glass-btn" onClick={() => shiftCalendar(1)} aria-label="Следующий месяц">
              <Icon name="chevronRight" size={18} strokeWidth={2.6} />
            </button>
          </div>
        </div>

        <div className="cal-grid mb-1">
          {E.WEEKDAYS.map((d: string) => (
            <span key={d} className="t-cap2 py-1 text-center font-semibold uppercase text-label-2">
              {d}
            </span>
          ))}
        </div>

        <div className="cal-grid" key={ui.calendarMonth}>
          {cells.map(c => (
            <button
              key={c.iso}
              type="button"
              className="cal-cell"
              onClick={() => selectDay(c.iso)}
              aria-label={c.label}
              aria-pressed={c.iso === selected}
            >
              <span
                className={cn(
                  "cal-day",
                  c.date.getMonth() !== month && "outside",
                  c.iso === today && "today",
                  c.actual && "period",
                  c.predicted && "predicted",
                  c.fert === "fertile" && "fertile",
                  c.fert === "ovulation" && "ovulation",
                  c.iso === selected && "selected",
                )}
              >
                {c.date.getDate()}
                {c.log && <i className="cal-dot" />}
              </span>
            </button>
          ))}
        </div>

        <div className="t-cap mt-3 flex flex-wrap gap-x-4 gap-y-1.5 border-t-[0.5px] border-sep px-2 pt-3 text-label-2">
          <Legend className="bg-pink" label="Месячные" />
          <Legend className="border-[1.5px] border-dashed border-pink bg-pink-tint" label="Прогноз" />
          {state.settings.showFertility && <Legend className="bg-teal-tint ring-1 ring-teal/60" label="Фертильное окно" />}
          {state.settings.showFertility && <Legend className="bg-teal" label="Овуляция" />}
          <Legend className="bg-purple" label="Дневник" dot />
        </div>
      </section>

      {/* Детали дня */}
      <Group
        label={E.fmtDateLongWeekday(selected)}
        footer={isFuture ? "На будущие даты дневник не заполняется — здесь только прогноз." : undefined}
      >
        <div className="p-4 pb-3">
          <div className="flex flex-wrap gap-2">
            {selPeriod && <Badge color="pink">Месячные · день {E.diffDays(selPeriod.start, selected) + 1}</Badge>}
            {selPredicted && <Badge color="pink">Прогноз начала</Badge>}
            {selFert === "fertile" && <Badge color="teal">Фертильное окно · оценка</Badge>}
            {selFert === "ovulation" && <Badge color="teal">Овуляция ≈ · оценка</Badge>}
            {cycleDay != null && <Badge color="gray">День {cycleDay} цикла</Badge>}
            {selected === today && <Badge color="purple">Сегодня</Badge>}
            {!selPeriod && !selPredicted && !selFert && cycleDay == null && selected !== today && <Badge color="gray">Без отметок</Badge>}
          </div>
          <p className="t-sub mt-3 text-label-2">
            {entry
              ? summary.join(" · ") || "Есть запись дневника"
              : isFuture
                ? "Прогноз основан на истории твоих циклов."
                : "Записей за этот день пока нет."}
          </p>
        </div>

        {!isFuture && (
          <Row
            icon={
              <Tile color="var(--purple)">
                <Icon name="book" size={18} />
              </Tile>
            }
            title={entry ? "Изменить запись дневника" : "Добавить запись в дневник"}
            chevron
            onClick={() => openSheet({ type: "diary", date: selected })}
          />
        )}
        {!isFuture &&
          (selPeriod ? (
            <Row
              icon={
                <Tile color="var(--pink)">
                  <Icon name="edit" size={18} />
                </Tile>
              }
              title="Изменить месячные"
              chevron
              onClick={() => openSheet({ type: "period", existingStart: selPeriod.start, defaultStart: selPeriod.start })}
            />
          ) : (
            <Row
              icon={
                <Tile color="var(--pink)">
                  <Icon name="drop" size={18} />
                </Tile>
              }
              title="Отметить начало месячных"
              chevron
              onClick={() => openSheet({ type: "period", existingStart: null, defaultStart: selected })}
            />
          ))}
      </Group>
    </>
  );
}

function Legend({ className, label, dot }: { className: string; label: string; dot?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <i className={cn("inline-block rounded-full", dot ? "size-[7px]" : "size-3", className)} />
      {label}
    </span>
  );
}
