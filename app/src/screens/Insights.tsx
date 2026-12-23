import { E } from "../lib/cycle";
import { openSheet, useAppState, useUi } from "../lib/store";
import { EmptyState, Group, Icon, LargeTitle, NavBar, Row } from "../components/ui";

const CONF_LABEL: Record<string, string> = { high: "высокая", medium: "средняя", low: "низкая", very_low: "очень низкая" };

export function Insights() {
  useAppState();
  useUi();
  const today = E.todayISO();
  const lens: number[] = E.getCycleLens();
  const stats = E.computeStats(lens);
  const pred = E.getPrediction();
  const daily = E.getDailyStats();
  const durations: number[] = E.getPeriodDurations();
  const cycles: { start: string; length: number }[] = E.getCycleHistory()
    .filter((c: { current: boolean }) => !c.current)
    .slice(-12);

  const maxLen = Math.max(...cycles.map(c => c.length), 1);
  const avg = stats ? stats.mean : null;

  const tiles = [
    { label: "Средний цикл", value: stats ? E.fmt1(stats.mean) : "—", unit: "дн.", color: "var(--pink)" },
    { label: "Медиана", value: stats ? E.fmt1(stats.median) : "—", unit: "дн.", color: "var(--purple)" },
    { label: "Разброс", value: stats ? E.fmt1(stats.range) : "—", unit: "дн.", color: "var(--teal)" },
    { label: "Месячные", value: durations.length ? E.fmt1(E.mean(durations)) : "—", unit: "дн.", color: "var(--orange)" },
  ];

  const insights: string[] = [];
  if (stats) {
    insights.push(
      `Завершённых циклов в истории: ${stats.n}, от ${stats.min} до ${stats.max} ${E.daysWord(stats.max)}. ${
        stats.range <= 4 ? "Ритм довольно стабильный." : stats.range <= 8 ? "Есть умеренные колебания — это нормально." : "Длина циклов заметно меняется."
      }`,
    );
  }
  if (pred.available) {
    insights.push(
      `Сейчас идёт день ${pred.currentDay} цикла${
        pred.usedConditional ? " — он уже длиннее части прошлых циклов, и модель учла это в прогнозе." : "."
      }`,
    );
    if (pred.noEvidence) insights.push("Такой длинный цикл встретился впервые: опираться не на что, поэтому ориентир очень широкий.");
  }
  if (daily.avgSleep != null) insights.push(`Средний сон по записям — ${E.formatSleep(daily.avgSleep)}.`);
  if (daily.topMood)
    insights.push(`Чаще всего в дневнике отмечается настроение «${daily.topMood.label}» (${daily.topMood.count} ${E.daysWord(daily.topMood.count)}).`);
  if (daily.topSymptom)
    insights.push(`Самый частый симптом — ${daily.topSymptom.label.toLowerCase()} (${daily.topSymptom.count} ${E.daysWord(daily.topSymptom.count)}).`);
  insights.push(...E.premenstrualInsights());

  return (
    <>
      <NavBar title="Аналитика" />
      <LargeTitle title="Аналитика" subtitle="Только твои отметки. Всё считается прямо на устройстве." />

      <div className="rise mb-7 grid grid-cols-2 gap-3">
        {tiles.map(t => (
          <div key={t.label} className="card p-4">
            <div className="t-foot flex items-center gap-1.5 font-medium text-label-2">
              <i className="size-2 rounded-full" style={{ background: t.color }} />
              {t.label}
            </div>
            <div className="mt-1.5 flex items-baseline gap-1">
              <span className="font-rounded text-[34px] font-bold leading-none tracking-tight num" style={{ color: t.color }}>
                {t.value}
              </span>
              {t.value !== "—" && <span className="t-sub text-label-2">{t.unit}</span>}
            </div>
          </div>
        ))}
      </div>

      {/* График */}
      <Group
        label="Длительность циклов"
        footer={
          cycles.length
            ? `Последние ${cycles.length} ${E.plural(cycles.length, ["завершённый цикл", "завершённых цикла", "завершённых циклов"])}${
                stats ? ` · от ${stats.min} до ${stats.max} ${E.daysWord(stats.max)}` : ""
              }.`
            : undefined
        }
      >
        {cycles.length === 0 ? (
          <EmptyState icon="📈" title="Пока нечего показать" text="График появится после двух отмеченных начал месячных." />
        ) : (
          <div className="relative px-4 pb-4 pt-6">
            <div className="relative flex h-40 items-end gap-1.5">
              {avg != null && (
                <div
                  className="pointer-events-none absolute left-0 right-0 border-t border-dashed border-label-3"
                  style={{ bottom: `${(avg / maxLen) * 82}%` }}
                >
                  <span className="t-cap2 absolute -top-4 right-0 rounded bg-surface pl-1 text-label-2">среднее {E.fmt1(avg)}</span>
                </div>
              )}
              {cycles.map((c, i) => {
                const last = i === cycles.length - 1;
                return (
                  <div key={c.start} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                    <span className="t-cap2 font-semibold num text-label-2">{c.length}</span>
                    <span
                      className="w-full max-w-[26px] rounded-[7px]"
                      style={{
                        height: `${Math.max(5, (c.length / maxLen) * 82)}%`,
                        background: last ? "linear-gradient(180deg,#ff5e85,#ff2d55)" : "color-mix(in srgb, var(--pink) 32%, transparent)",
                      }}
                    />
                  </div>
                );
              })}
            </div>
            <div className="mt-2 flex gap-1.5">
              {cycles.map(c => (
                <span key={c.start} className="t-cap2 flex-1 text-center capitalize text-label-2">
                  {E.fmtMonthShort(c.start)}
                </span>
              ))}
            </div>
          </div>
        )}
      </Group>

      {/* Модели */}
      <Group
        label="Модели прогноза"
        footer={
          pred.available
            ? `Итоговый ориентир — ${E.fmtDate(pred.predictedStart)}. Уверенность: ${CONF_LABEL[pred.confidence]}.${
                Number.isFinite(pred.weightedMae) ? ` Средняя ошибка моделей на прошлых циклах: ${E.fmt1(pred.weightedMae)} дн.` : ""
              }`
            : undefined
        }
      >
        {!pred.available ? (
          <EmptyState icon="🧠" title="Модели пока учатся" text="Нужна хотя бы одна завершённая длина цикла — расстояние между двумя началами месячных." />
        ) : (
          pred.models
            .filter((m: { prediction: number | null }) => m.prediction != null)
            .map((m: { id: string; name: string; prediction: number; share: number; active: boolean; n: number; mae: number | null }) => {
              const nextDate = E.addDaysISO(pred.lastStart, Math.round(m.prediction));
              const pct = Math.round((m.share || 0) * 100);
              return (
                <div key={m.id} className="row !block py-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="t-body">{m.name}</span>
                    <span className="t-body font-semibold num">{E.fmtShort(nextDate)}</span>
                  </div>
                  <div className="my-2 h-1.5 overflow-hidden rounded-full bg-fill">
                    <i
                      className="block h-full rounded-full"
                      style={{ width: `${Math.max(pct, m.active ? 3 : 0)}%`, background: "linear-gradient(90deg,#ff5e85,#bf5af2)" }}
                    />
                  </div>
                  <div className="t-cap flex justify-between gap-3 text-label-2">
                    <span>{m.active ? `вес ${pct}%` : "вне итогового прогноза"}</span>
                    <span>{m.n ? `проверок: ${m.n}${m.mae != null ? ` · MAE ${E.fmt1(m.mae)} дн.` : ""}` : "проверок пока нет"}</span>
                  </div>
                </div>
              );
            })
        )}
      </Group>

      {/* Наблюдения */}
      <Group label="Наблюдения" footer={insights.length ? "Наблюдения по дневнику — не диагноз. Если что-то тревожит, обсуди это с врачом." : undefined}>
        {insights.length === 0 ? (
          <EmptyState icon="🌿" title="Наблюдений пока мало" text="Отмечай настроение, симптомы и сон в дневнике — здесь появятся твои личные закономерности." />
        ) : (
          insights.map((t, i) => (
            <div key={i} className="row items-start gap-3 py-3">
              <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-purple-tint text-purple">
                <Icon name="sparkle" size={15} strokeWidth={2} />
              </span>
              <span className="t-sub flex-1">{t}</span>
            </div>
          ))
        )}
      </Group>

      <Group label="Дневник">
        {daily.count ? (
          <>
            <Row title="Дней с записями" value={daily.count} />
            <Row title="Средний сон" value={daily.avgSleep != null ? E.formatSleep(daily.avgSleep) : "—"} />
            {daily.topMood && <Row title="Частое настроение" value={`${daily.topMood.emoji} ${daily.topMood.label}`} />}
          </>
        ) : (
          <div className="p-4">
            <p className="t-sub text-label-2">Пока нет записей. Отметь настроение, симптомы или сон — Cycle покажет личные наблюдения за 5 дней до месячных.</p>
          </div>
        )}
        <Row title="Заполнить дневник" chevron onClick={() => openSheet({ type: "diary", date: today })} className="text-pink" />
      </Group>
    </>
  );
}
