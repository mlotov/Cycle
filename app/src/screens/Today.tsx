import { useEffect, useState } from "react";
import { E } from "../lib/cycle";
import {
  endPeriodToday,
  openSheet,
  selectDay,
  setQuickMood,
  setTab,
  startPeriodToday,
  useAppState,
  useUi,
} from "../lib/store";
import { Badge, Icon, Tile, LargeTitle, NavBar, Row } from "../components/ui";
import { cn } from "../utils/cn";

export const cleanName = (v: string | undefined) => {
  const t = (v || "").trim();
  return t === "-" ? "" : t;
};

function Ring({ progress, children, period }: { progress: number; children: React.ReactNode; period: boolean }) {
  const size = 244;
  const stroke = 18;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const [p, setP] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => setP(progress), 60);
    return () => clearTimeout(t);
  }, [progress]);
  const angle = p * 2 * Math.PI - Math.PI / 2;
  const hx = size / 2 + r * Math.cos(angle);
  const hy = size / 2 + r * Math.sin(angle);
  return (
    <div className="relative mx-auto" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden="true">
        <defs>
          <linearGradient id="ring-g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#ff5e85" />
            <stop offset="55%" stopColor="#ff2d55" />
            <stop offset="100%" stopColor="#bf5af2" />
          </linearGradient>
          <linearGradient id="ring-p" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#ff2d55" />
            <stop offset="100%" stopColor="#ff6b8a" />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--pink-tint)" strokeWidth={stroke} />
        <circle
          className="ring-progress"
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={period ? "url(#ring-p)" : "url(#ring-g)"}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.max(0.015, p))}
        />
      </svg>
      {p > 0.02 && (
        <span
          className="absolute size-[7px] rounded-full bg-white/90"
          style={{ left: hx - 3.5, top: hy - 3.5, transition: "left 1.2s cubic-bezier(.22,1,.36,1), top 1.2s cubic-bezier(.22,1,.36,1)" }}
        />
      )}
      <div className="absolute inset-0 flex flex-col items-center justify-center px-12 text-center">{children}</div>
    </div>
  );
}

const CONF: Record<string, { label: string; color: "green" | "teal" | "orange" | "red" }> = {
  high: { label: "Высокая точность", color: "green" },
  medium: { label: "Средняя точность", color: "teal" },
  low: { label: "Низкая точность", color: "orange" },
  very_low: { label: "Очень низкая", color: "red" },
};

export function Today() {
  const state = useAppState();
  useUi();
  const today = E.todayISO();
  const pred = E.getPrediction();
  const open = E.getOpenPeriod();
  const name = cleanName(state.user.name);
  const partner = cleanName(state.user.partner);
  const lens = E.getCycleLens();
  const daily = E.getDailyStats();
  const raw = state.daily[today];
  const todayEntry = raw && !E.isEmptyEntry(raw) ? raw : null;

  const greeting = E.greetingForHour(new Date().getHours());
  const openDay = open ? E.diffDays(open.start, today) + 1 : null;

  let kicker: string, number: number, sub: string, progress: number;
  if (open) {
    kicker = "День месячных";
    number = openDay!;
    sub = `с ${E.fmtDate(open.start)}`;
    progress = E.clamp(openDay! / Math.max(1, E.getAveragePeriodDuration()), 0.04, 1);
  } else if (pred.available) {
    kicker = "День цикла";
    number = pred.currentDay;
    sub = E.phaseText(pred, null);
    progress = E.clamp(pred.currentDay / Math.max(1, pred.centralLength), 0.04, 1);
  } else {
    kicker = "Сегодня";
    number = E.parseISO(today).getDate();
    sub = "Отметь начало месячных";
    progress = 0;
  }

  /* ---- тёплое сообщение ---- */
  let love: { text: string; badge: string } | null = null;
  if (state.settings.romantic) {
    const moodId = todayEntry?.mood || "";
    let cat = "default";
    if (open) cat = "period";
    else if (todayEntry && typeof todayEntry.pain === "number" && todayEntry.pain >= 5) cat = "pain";
    else if (["sad", "sensitive", "anxious", "angry", "stressed", "irritable"].includes(moodId)) cat = "sad";
    else if (["loved", "happy", "calm"].includes(moodId)) cat = "good";
    const list = E.LOVE_MESSAGES[cat] || E.LOVE_MESSAGES.default;
    const text = list[E.hashString(today + "|" + cat) % list.length];
    let badge = "";
    if (E.isValidISO(state.user.relationshipStart) && state.user.relationshipStart <= today) {
      badge = `Вместе ${E.daysLabel(E.diffDays(state.user.relationshipStart, today) + 1)}`;
    }
    love = { text, badge };
  }

  /* ---- неделя ---- */
  const mondayOffset = (E.parseISO(today).getDay() + 6) % 7;
  const monday = E.addDaysISO(today, -mondayOffset);
  const week = Array.from({ length: 7 }, (_, i) => {
    const iso = E.addDaysISO(monday, i);
    return {
      iso,
      wd: E.WEEKDAYS[i],
      n: E.parseISO(iso).getDate(),
      actual: E.isActualPeriodDate(iso),
      predicted: iso >= today && E.isPredictedPeriodDate(iso, pred),
      log: !!(state.daily[iso] && !E.isEmptyEntry(state.daily[iso])),
      isToday: iso === today,
    };
  });

  const lastPeriod = E.sortPeriods().filter((p: { start: string }) => p.start <= today).slice(-1)[0] || null;
  const quickMoods = ["loved", "happy", "calm", "neutral", "sad"];

  const fert = pred.available && state.settings.showFertility && pred.future[0]?.fertileEnd >= today ? pred.future[0] : null;
  const d = pred.available ? pred.daysUntilStart : 0;

  return (
    <>
      <NavBar title="Сегодня" />
      <LargeTitle
        eyebrow={E.fmtDateLongWeekday(today)}
        title="Сегодня"
        subtitle={name ? `${greeting}, ${name}` : greeting}
      />

      {/* Hero */}
      <section className="card rise mb-5 px-5 pb-5 pt-7">
        <Ring progress={progress} period={!!open}>
          <div className="t-foot font-semibold uppercase tracking-wider text-label-2">{kicker}</div>
          <div className="font-rounded my-0.5 text-[76px] font-bold leading-[1] tracking-tight num">{number}</div>
          <div className="t-sub text-label-2">{sub}</div>
        </Ring>

        <div className="mt-6 flex flex-col gap-2.5">
          {open ? (
            <button type="button" className="btn btn-filled" onClick={endPeriodToday}>
              Месячные закончились
            </button>
          ) : (
            <button type="button" className="btn btn-filled" onClick={startPeriodToday}>
              <Icon name="drop" size={20} strokeWidth={2.2} /> Начались месячные
            </button>
          )}
          <button type="button" className="btn btn-tinted" onClick={() => openSheet({ type: "diary", date: today })}>
            <Icon name="book" size={20} /> {todayEntry ? "Изменить дневник" : "Заполнить дневник"}
          </button>
        </div>
        {open && (
          <button
            type="button"
            className="t-sub link mx-auto mt-3 flex min-h-[36px] items-center"
            onClick={() => openSheet({ type: "period", existingStart: open.start, defaultStart: open.start })}
          >
            Изменить даты
          </button>
        )}
      </section>

      {/* Тёплое сообщение */}
      {love && (
        <section
          className="rise relative mb-5 overflow-hidden rounded-[24px] p-5 text-white"
          style={{
            background: "linear-gradient(135deg, #ff5e85 0%, #ff2d55 45%, #af52de 100%)",
            animationDelay: "60ms",
          }}
        >
          <div className="pointer-events-none absolute -right-8 -top-10 size-36 rounded-full bg-white/15 blur-2xl" />
          <div className="t-foot flex items-center gap-1.5 font-semibold uppercase tracking-wider text-white/80">
            <Icon name="heart" size={15} fill strokeWidth={0} /> Маленькое напоминание{partner ? ` от ${partner}` : ""}
          </div>
          <p className="font-rounded mt-2 text-[19px] font-semibold leading-[1.3] tracking-normal">{love.text}</p>
          <div className="t-foot mt-3 flex items-center justify-between text-white/85">
            <span>— {partner || "Cycle"}</span>
            {love.badge && <span className="rounded-full bg-white/20 px-2.5 py-1 font-medium">{love.badge}</span>}
          </div>
        </section>
      )}

      {/* Прогноз */}
      <section className="rise mb-7" style={{ animationDelay: "120ms" }}>
        <h2 className="group-label">Прогноз</h2>
        <div className="group">
          {!pred.available ? (
            <div className="p-5">
              <div className="t-headline">
                {pred.reason === "not_enough" ? "Нужно ещё одно начало" : "Прогноз появится после первого начала"}
              </div>
              <p className="t-sub mt-1 text-label-2">
                {pred.reason === "not_enough"
                  ? "Пока известна только одна дата. После следующего начала месячных Cycle рассчитает длину цикла и даст первый прогноз."
                  : "Отметь первый день месячных — Cycle запомнит дату и начнёт считать цикл. Дневник можно вести уже сейчас."}
              </p>
            </div>
          ) : (
            <>
              <div className="p-5 pb-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="t-foot text-label-2">Следующие месячные</div>
                    <div className="t-title1 mt-0.5">{E.fmtDate(pred.predictedStart)}</div>
                    <div className={cn("t-callout mt-0.5 font-semibold", d < 0 ? "text-orange" : "text-pink")}>
                      {d > 0 ? `через ${E.daysLabel(d)}` : d === 0 ? "ожидаются сегодня" : `прогноз был ${E.daysLabel(Math.abs(d))} назад`}
                    </div>
                  </div>
                  <Badge color={CONF[pred.confidence].color}>{CONF[pred.confidence].label}</Badge>
                </div>
                <p className="t-foot mt-3 text-label-2">
                  {pred.note}
                  {lens.length ? ` Средняя длина цикла: ${E.fmt1(E.mean(lens))} дн.` : ""}
                </p>
                {d < 0 && (
                  <p className="t-foot mt-2 text-label-2">
                    Если месячные уже начались, отметь новое начало — прогноз пересчитается.
                  </p>
                )}
              </div>
              <Row title="Вероятное окно" value={E.fmtRange(pred.rangeStart, pred.rangeEnd)} />
              {fert && <Row title="Фертильное окно" value={E.fmtRange(fert.fertileStart, fert.fertileEnd)} />}
              {fert && <Row title="Овуляция ≈" value={E.fmtDate(fert.ovulation)} />}
              <Row title="Подробнее о расчёте" chevron onClick={() => setTab("insights")} />
            </>
          )}
        </div>
        {pred.available && fert && (
          <p className="group-footer">Фертильное окно — календарная оценка, не метод контрацепции.</p>
        )}
      </section>

      {/* Неделя */}
      <section className="rise mb-7" style={{ animationDelay: "160ms" }}>
        <div className="flex items-end justify-between">
          <h2 className="group-label">Эта неделя</h2>
          <button type="button" className="t-sub link pb-[7px] pr-4" onClick={() => setTab("calendar")}>
            Календарь
          </button>
        </div>
        <div className="card grid grid-cols-7 px-2 py-3">
          {week.map(w => (
            <button
              key={w.iso}
              type="button"
              onClick={() => selectDay(w.iso, true)}
              className="flex min-h-[64px] flex-col items-center justify-center gap-1.5"
              aria-label={E.fmtDateLongWeekday(w.iso)}
            >
              <span className={cn("t-cap2 font-semibold uppercase", w.isToday ? "text-pink" : "text-label-2")}>{w.wd}</span>
              <span
                className={cn(
                  "relative grid size-9 place-items-center rounded-full text-[17px] num",
                  w.actual && "bg-pink font-semibold text-white",
                  !w.actual && w.predicted && "border-[1.5px] border-dashed border-pink bg-pink-tint text-pink",
                  !w.actual && !w.predicted && w.isToday && "bg-fill font-bold text-pink",
                  !w.actual && !w.predicted && !w.isToday && "text-label",
                )}
              >
                {w.n}
                {w.log && <i className="absolute -bottom-1.5 size-[5px] rounded-full bg-purple" />}
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Настроение */}
      <section className="rise mb-7" style={{ animationDelay: "200ms" }}>
        <div className="flex items-end justify-between">
          <h2 className="group-label">Как ты сегодня?</h2>
          <button type="button" className="t-sub link pb-[7px] pr-4" onClick={() => openSheet({ type: "diary", date: today })}>
            Подробнее
          </button>
        </div>
        <div className="card grid grid-cols-5 gap-1 p-2">
          {quickMoods.map(id => {
            const m = E.MOOD_MAP[id];
            const sel = todayEntry?.mood === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={sel}
                onClick={() => setQuickMood(id)}
                className={cn(
                  "flex min-h-[72px] flex-col items-center justify-center gap-1 rounded-[18px] transition active:scale-90",
                  sel ? "bg-pink-tint" : "",
                )}
              >
                <span className={cn("text-[30px] leading-none transition", sel ? "scale-110" : "")}>{m.emoji}</span>
                <span className={cn("t-cap2 font-medium", sel ? "text-pink" : "text-label-2")}>{m.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Метрики */}
      <section className="rise mb-6 grid grid-cols-2 gap-3" style={{ animationDelay: "240ms" }}>
        <Stat
          icon="chart" color="var(--pink)"
          label="Средний цикл"
          value={lens.length ? `${E.fmt1(E.mean(lens))} дн.` : "—"}
          onClick={() => setTab("insights")}
        />
        <Stat
          icon="drop" color="var(--purple)"
          label="Последние месячные"
          value={lastPeriod ? E.fmtShort(lastPeriod.start) : "—"}
          onClick={() => (lastPeriod ? selectDay(lastPeriod.start, true) : startPeriodToday())}
        />
        <Stat
          icon="moon" color="var(--teal)"
          label="Сон в среднем"
          value={daily.avgSleep != null ? E.formatSleep(daily.avgSleep) : "—"}
          onClick={() => openSheet({ type: "diary", date: today })}
        />
        <Stat
          icon="book" color="var(--orange)"
          label="Записей в дневнике"
          value={`${daily.count} ${E.plural(daily.count, ["день", "дня", "дней"])}`}
          onClick={() => openSheet({ type: "diary", date: today })}
        />
      </section>

      <p className="t-foot px-4 text-center text-label-2">
        Cycle не является медицинским изделием. Прогноз основан на твоих отметках и не заменяет врача.
      </p>
    </>
  );
}

function Stat({ icon, color, label, value, onClick }: { icon: string; color: string; label: string; value: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="card flex flex-col items-start gap-1 p-4 text-left transition active:scale-[0.97]">
      <Tile color={color}>
        <Icon name={icon} size={18} />
      </Tile>
      <span className="t-foot mt-2 text-label-2">{label}</span>
      <span className="t-title3 num">{value}</span>
    </button>
  );
}


