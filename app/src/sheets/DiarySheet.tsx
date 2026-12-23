import { useState, type CSSProperties } from "react";
import { E } from "../lib/cycle";
import { confirmDialog, deleteDiary, saveDiary, useAppState } from "../lib/store";
import { Group, Icon, Row, Sheet, Switch, useSheetClose } from "../components/ui";
import { haptic } from "../lib/tg";
import { cn } from "../utils/cn";

type Opt = [string, string];

function cycleDayText(iso: string) {
  if (!E.isValidISO(iso) || iso > E.todayISO()) return "";
  const starts: string[] = E.sortPeriods()
    .map((p: { start: string }) => p.start)
    .filter((s: string) => s <= iso);
  if (!starts.length) return "";
  return ` · день ${E.diffDays(starts[starts.length - 1], iso) + 1} цикла`;
}

function SelectRow({ label, value, options, onChange }: { label: string; value: string; options: Opt[]; onChange: (v: string) => void }) {
  return (
    <Row as="label">
      <span className="t-body shrink-0">{label}</span>
      <select className="field" value={value} onChange={e => onChange(e.target.value)}>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
      <Icon name="chevronRight" size={14} strokeWidth={2.6} className="-mr-1 shrink-0 rotate-90 text-label-3" />
    </Row>
  );
}

function NumRow({ label, unit, value, placeholder, onChange }: { label: string; unit: string; value: string; placeholder: string; onChange: (v: string) => void }) {
  return (
    <Row as="label">
      <span className="t-body shrink-0">{label}</span>
      <input
        className="field"
        inputMode="decimal"
        value={value}
        placeholder={placeholder}
        onChange={e => onChange(e.target.value)}
      />
      <span className="t-body w-12 shrink-0 text-label-2">{unit}</span>
    </Row>
  );
}

function SliderRow({ label, value, onChange, color }: { label: string; value: number; onChange: (v: number) => void; color: string }) {
  return (
    <div className="row !block py-3">
      <div className="flex items-baseline justify-between">
        <span className="t-body">{label}</span>
        <span className="t-body font-semibold num" style={{ color: value ? color : "var(--label-3)" }}>
          {value ? `${value} / 10` : "нет"}
        </span>
      </div>
      <input
        type="range"
        min={0}
        max={10}
        step={1}
        value={value}
        aria-label={label}
        style={{ "--p": `${value * 10}%`, "--c": color } as CSSProperties}
        onChange={e => {
          haptic.select();
          onChange(Number(e.target.value));
        }}
      />
    </div>
  );
}

function DeleteRow({ onDelete }: { onDelete: (close: () => void) => void }) {
  const close = useSheetClose();
  return <Row title="Удалить запись" danger center onClick={() => onDelete(close)} />;
}

export function DiarySheet({ date, onClose }: { date: string; onClose: () => void }) {
  const state = useAppState();
  const raw = state.daily[date];
  const existing = raw && !E.isEmptyEntry(raw) ? raw : null;
  const d = existing || {};

  const str = (v: unknown) => (v != null && Number.isFinite(Number(v)) ? String(v) : "");
  const [mood, setMood] = useState<string>(d.mood || "");
  const [symptoms, setSymptoms] = useState<string[]>(Array.isArray(d.symptoms) ? d.symptoms : []);
  const [pain, setPain] = useState<number>(Number(d.pain) || 0);
  const [stress, setStress] = useState<number>(Number(d.stress) || 0);
  const [sleep, setSleep] = useState(str(d.sleep));
  const [water, setWater] = useState(str(d.water));
  const [weight, setWeight] = useState(str(d.weight));
  const [bt, setBt] = useState(str(d.bt));
  const [flow, setFlow] = useState<string>(d.flow || "");
  const [discharge, setDischarge] = useState<string>(d.discharge || "");
  const [energy, setEnergy] = useState<string>(d.energy != null ? String(d.energy) : "");
  const [ovu, setOvu] = useState<string>(d.ovulationTest || "");
  const [preg, setPreg] = useState<string>(d.pregnancyTest || "");
  const [intimacy, setIntimacy] = useState<boolean>(!!d.intimacy);
  const [notes, setNotes] = useState<string>(d.notes || "");
  const [meds, setMeds] = useState<string>(d.meds || "");
  const [error, setError] = useState("");

  const toggleSymptom = (id: string) => setSymptoms(s => (s.includes(id) ? s.filter(x => x !== id) : [...s, id]));

  const num = (raw: string, label: string, range: string, min: number, max: number): { v: number | null; err?: string } => {
    const t = raw.trim().replace(",", ".");
    if (!t) return { v: null };
    const v = Number(t);
    if (!Number.isFinite(v) || v < min || v > max) return { v: null, err: `${label}: допустимое значение от ${range}.` };
    return { v };
  };

  const submit = (close: () => void) => {
    const checks = [
      num(sleep, "Сон", "0 до 24 часов", 0, 24),
      num(water, "Вода", "0 до 30 стаканов", 0, 30),
      num(weight, "Вес", "20 до 300 кг", 20, 300),
      num(bt, "Базальная температура", "33 до 43 °C", 33, 43),
    ];
    const bad = checks.find(c => c.err);
    if (bad) {
      haptic.error();
      setError(bad.err!);
      return;
    }
    const entry = {
      mood,
      symptoms: symptoms.filter(id => E.SYMPTOM_MAP[id]),
      pain: pain > 0 ? pain : null,
      stress: stress > 0 ? stress : null,
      sleep: checks[0].v,
      water: checks[1].v,
      weight: checks[2].v,
      bt: checks[3].v,
      flow,
      discharge,
      energy: energy ? Number(energy) : null,
      ovulationTest: ovu,
      pregnancyTest: preg,
      intimacy,
      notes: notes.trim().slice(0, 2000),
      meds: meds.trim().slice(0, 500),
    };
    saveDiary(date, entry, !!existing);
    close();
  };

  const remove = async (close: () => void) => {
    const ok = await confirmDialog({
      title: "Удалить запись дневника?",
      text: `Запись за ${E.fmtDate(date)} будет удалена. Отметки месячных останутся.`,
      confirmLabel: "Удалить",
      danger: true,
    });
    if (!ok) return;
    deleteDiary(date);
    close();
  };

  return (
    <Sheet title="Дневник" onClose={onClose} action={{ label: "Готово", onClick: submit }}>
      <div className="mb-5 px-1">
        <div className="t-title2">{E.fmtDateLongWeekday(date)}</div>
        <div className="t-sub text-label-2">{cycleDayText(date).replace(/^ · /, "") || "Запись дня"}</div>
      </div>

      <Group
        label="Настроение"
        action={
          mood ? (
            <button type="button" className="t-sub link" onClick={() => setMood("")}>
              Сбросить
            </button>
          ) : undefined
        }
      >
        <div className="grid grid-cols-4 gap-1 p-2">
          {E.MOODS.map((m: { id: string; emoji: string; label: string }) => (
            <button
              key={m.id}
              type="button"
              aria-pressed={mood === m.id}
              onClick={() => {
                haptic.select();
                setMood(mood === m.id ? "" : m.id);
              }}
              className={cn(
                "flex min-h-[74px] flex-col items-center justify-center gap-1 rounded-2xl px-0.5 transition active:scale-90",
                mood === m.id ? "bg-pink-tint ring-[1.5px] ring-pink" : "",
              )}
            >
              <span className="text-[28px] leading-none">{m.emoji}</span>
              <span className={cn("t-cap2 text-center font-medium leading-tight", mood === m.id ? "text-pink" : "text-label-2")}>{m.label}</span>
            </button>
          ))}
        </div>
      </Group>

      <Group label="Симптомы">
        <div className="flex flex-wrap gap-2 p-3.5">
          {E.SYMPTOMS.map((s: { id: string; emoji: string; label: string }) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={symptoms.includes(s.id)}
              onClick={() => {
                haptic.select();
                toggleSymptom(s.id);
              }}
              className={cn(
                "t-sub min-h-[38px] rounded-full px-3 transition active:scale-95",
                symptoms.includes(s.id) ? "bg-pink font-semibold text-white" : "bg-fill",
              )}
            >
              {s.emoji} {s.label}
            </button>
          ))}
        </div>
      </Group>

      <Group label="Самочувствие">
        <SliderRow label="Боль" value={pain} onChange={setPain} color="var(--red)" />
        <SliderRow label="Стресс" value={stress} onChange={setStress} color="var(--orange)" />
        <SelectRow label="Энергия" value={energy} options={E.ENERGY_OPTIONS} onChange={setEnergy} />
      </Group>

      <Group label="Показатели">
        <NumRow label="Сон" unit="часов" value={sleep} placeholder="7,5" onChange={setSleep} />
        <NumRow label="Вода" unit="стаканов" value={water} placeholder="6" onChange={setWater} />
        <NumRow label="Вес" unit="кг" value={weight} placeholder="58,4" onChange={setWeight} />
        <NumRow label="Базальная темп." unit="°C" value={bt} placeholder="36,6" onChange={setBt} />
      </Group>

      <Group label="Наблюдения">
        <SelectRow label="Выделения" value={flow} options={E.FLOW_OPTIONS} onChange={setFlow} />
        <SelectRow label="Характер" value={discharge} options={E.DISCHARGE_OPTIONS} onChange={setDischarge} />
        <SelectRow label="Тест на овуляцию" value={ovu} options={E.OVULATION_TEST_OPTIONS} onChange={setOvu} />
        <SelectRow label="Тест на беременность" value={preg} options={E.PREGNANCY_TEST_OPTIONS} onChange={setPreg} />
        <Row title="Была близость">
          <Switch checked={intimacy} onChange={setIntimacy} label="Была близость" />
        </Row>
      </Group>

      <Group label="Заметки">
        <Row as="label" className="!items-start">
          <textarea
            className="field"
            maxLength={2000}
            placeholder="Как ты себя чувствуешь, что помогает…"
            value={notes}
            onChange={e => setNotes(e.target.value)}
          />
        </Row>
        <Row as="label">
          <span className="t-body shrink-0">Лекарства</span>
          <input className="field" maxLength={500} placeholder="Если принимала" value={meds} onChange={e => setMeds(e.target.value)} />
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
