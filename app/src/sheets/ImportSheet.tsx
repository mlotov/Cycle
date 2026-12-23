import { useRef, useState } from "react";
import { E } from "../lib/cycle";
import { applyImport, confirmDialog, parseImport } from "../lib/store";
import { Group, Icon, Row, Sheet, Tile, useSheetClose } from "../components/ui";
import { haptic } from "../lib/tg";

export function ImportSheet({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const file = useRef<HTMLInputElement>(null);

  const run = async (source: string, close: () => void) => {
    if (!source.trim()) {
      setError("Вставь текст копии или выбери файл.");
      return;
    }
    const res = parseImport(source);
    if (typeof res === "string") {
      haptic.error();
      setError(res);
      return;
    }
    const ok = await confirmDialog({
      title: "Импортировать копию?",
      text: `В копии: ${res.periodCount} ${E.plural(res.periodCount, ["отметка", "отметки", "отметок"])} месячных и ${res.dailyCount} ${E.plural(
        res.dailyCount,
        ["запись", "записи", "записей"],
      )} дневника. Текущие данные будут заменены.`,
      confirmLabel: "Импортировать",
    });
    if (!ok) return;
    applyImport(res.incoming);
    close();
  };

  const pick = (f: File | undefined, close: () => void) => {
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) {
      setError("Файл слишком большой для резервной копии.");
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => setError("Не удалось прочитать файл.");
    reader.onload = () => run(String(reader.result || ""), close);
    reader.readAsText(f, "utf-8");
  };

  return (
    <Sheet title="Импорт" onClose={onClose} action={{ label: "Импорт", onClick: close => run(text, close), disabled: !text.trim() }}>
      <Group footer="Подойдёт файл JSON, скачанный из настроек Cycle, или скопированный текст копии.">
        <FileRow inputRef={file} onPick={pick} />
      </Group>

      <Group label="Или вставь текст копии">
        <Row as="label" className="!items-start">
          <textarea
            className="field !min-h-[160px] font-mono !text-[13px]"
            placeholder='{"app":"Cycle","state":{…}}'
            value={text}
            spellCheck={false}
            onChange={e => {
              setText(e.target.value);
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
    </Sheet>
  );
}

function FileRow({
  inputRef,
  onPick,
}: {
  inputRef: React.RefObject<HTMLInputElement | null>;
  onPick: (f: File | undefined, close: () => void) => void;
}) {
  const close = useSheetClose();
  return (
    <>
      <Row
        icon={
          <Tile color="#0a84ff">
            <Icon name="upload" size={18} />
          </Tile>
        }
        title="Выбрать файл…"
        chevron
        onClick={() => inputRef.current?.click()}
      />
      <input
        ref={inputRef}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={e => {
          const f = e.target.files?.[0];
          e.target.value = "";
          onPick(f, close);
        }}
      />
    </>
  );
}
