import { useState } from "react";
import { E } from "../lib/cycle";
import { confirmDialog, deletePeriod, savePeriod, useAppState } from "../lib/store";
import { Group, Icon, Row, Sheet, Tile, useSheetClose } from "../components/ui";
import { haptic } from "../lib/tg";

function DeleteRow({ onDelete }: { onDelete: (close: () => void) => void }) {
  const close = useSheetClose();
  return <Row title="Удалить отметку" danger center onClick={() => onDelete(close)} />;
}

export function PeriodSheet({
  existingStart,
  defaultStart,
  onClose,
}: {
  existingStart: string | null;
  defaultStart: string;
  onClose: () => void;
}) {
  const state = useAppState();
  const today = E.todayISO();
  const existing = existingStart ? state.periods.find((p: { start: string }) => p.start === existingStart) : null;
  const [start, setStart] = useState<string>(existing ? existing.start : E.isValidISO(defaultStart) && defaultStart <= today ? defaultStart : today);
  const [end, setEnd] = useState<string>(existing?.end || "");
  const [error, setError] = useState("");

  const submit = (close: () => void) => {
    const err = savePeriod(existing ? existing.start : null, start, end);
    if (err) {
      haptic.error();
      setError(err);
      return;
    }
    close();
  };

  const remove = async (close: () => void) => {
    const ok = await confirmDialog({
      title: "Удалить отметку о месячных?",
      text: `${E.fmtDate(existing.start)}${existing.end ? " — " + E.fmtDate(existing.end) : ""}. Записи дневника останутся.`,
      confirmLabel: "Удалить",
      danger: true,
    });
    if (!ok) return;
    deletePeriod(existing.start);
    close();
  };

  return (
    <Sheet title={existing ? "Изменить месячные" : "Начало месячных"} onClose={onClose} action={{ label: "Сохранить", onClick: submit }}>
      <div className="mb-6 flex flex-col items-center px-4 pt-2 text-center">
        <span className="mb-3 grid size-16 place-items-center rounded-[22px] bg-pink text-white shadow-lg shadow-pink/30">
          <Icon name="drop" size={32} fill strokeWidth={0} />
        </span>
        <p className="t-sub text-label-2">
          Первый день — когда начались месячные. Последний день можно не указывать, если кровотечение ещё идёт.
        </p>
      </div>

      <Group footer="Если оставить последний день пустым, Cycle считает месячные идущими, пока не начнётся новый цикл или не пройдёт 10 дней.">
        <Row
          as="label"
          icon={
            <Tile color="var(--pink)">
              <Icon name="calendar" size={18} />
            </Tile>
          }
        >
          <span className="t-body min-w-0 flex-1 whitespace-nowrap">Первый день</span>
          <input
            type="date"
            className="field"
            max={today}
            value={start}
            onChange={e => {
              setStart(e.target.value);
              setError("");
            }}
          />
        </Row>
        <Row
          as="label"
          icon={
            <Tile color="var(--purple)">
              <Icon name="check" size={18} strokeWidth={2.4} />
            </Tile>
          }
        >
          <span className="t-body min-w-0 flex-1 whitespace-nowrap">Последний день</span>
          {end && (
            <button
              type="button"
              className="t-sub link mr-1"
              onClick={e => {
                e.preventDefault();
                setEnd("");
              }}
            >
              Сбросить
            </button>
          )}
          <input
            type="date"
            className="field"
            max={today}
            min={start}
            value={end}
            onChange={e => {
              setEnd(e.target.value);
              setError("");
            }}
          />
        </Row>
      </Group>

      {error && (
        <div role="alert" className="t-sub mb-5 flex items-start gap-2 rounded-2xl bg-red-tint p-3.5 text-red">
          <Icon name="alert" size={18} className="mt-0.5 shrink-0" />
          {error}
        </div>
      )}

      {existing && (
        <Group>
          <DeleteRow onDelete={remove} />
        </Group>
      )}
    </Sheet>
  );
}
