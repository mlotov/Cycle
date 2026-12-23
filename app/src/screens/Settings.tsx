import { useEffect, useState } from "react";
import { E } from "../lib/cycle";
import {
  confirmDialog,
  exportJSON,
  openSheet,
  resetAll,
  showToast,
  updateProfile,
  updateSettings,
  useAppState,
} from "../lib/store";
import { cloudAvailable, haptic } from "../lib/tg";
import { Group, Icon, LargeTitle, NavBar, Row, Segmented, Switch, Tile } from "../components/ui";
import { cleanName } from "./Today";

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

export function Settings() {
  const state = useAppState();
  const today = E.todayISO();
  const [name, setName] = useState(cleanName(state.user.name));
  const [partner, setPartner] = useState(cleanName(state.user.partner));
  const [rel, setRel] = useState<string>(state.user.relationshipStart || "");

  useEffect(() => {
    setName(cleanName(state.user.name));
    setPartner(cleanName(state.user.partner));
    setRel(state.user.relationshipStart || "");
  }, [state.user.name, state.user.partner, state.user.relationshipStart]);

  const saveProfile = (nextRel = rel) => {
    if (nextRel && (!E.isValidISO(nextRel) || nextRel > today)) {
      showToast("Дата начала отношений не может быть в будущем", "error");
      setRel(state.user.relationshipStart || "");
      return;
    }
    updateProfile(name.trim().slice(0, 40), partner.trim().slice(0, 40), nextRel);
  };

  const download = () => {
    try {
      const blob = new Blob([exportJSON()], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `cycle-backup-${today}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      haptic.success();
      showToast("Копия скачана. Файл не зашифрован — храни его бережно.", "success");
    } catch {
      showToast("Не удалось сохранить файл. Попробуй «Скопировать».", "error");
    }
  };

  const copy = async () => {
    const ok = await copyText(exportJSON());
    if (ok) {
      haptic.success();
      showToast("Копия скопирована в буфер обмена", "success");
    } else showToast("Не удалось скопировать", "error");
  };

  const reset = async () => {
    const ok = await confirmDialog({
      title: "Очистить все данные?",
      text: "Все отметки месячных и записи дневника будут удалены без возможности восстановления.",
      confirmLabel: "Очистить",
      danger: true,
    });
    if (ok) resetAll();
  };

  const cloud = cloudAvailable();
  const s = state.settings;

  return (
    <>
      <NavBar title="Настройки" />
      <LargeTitle title="Настройки" />

      <Group label="Профиль">
        <Row
          icon={
            <Tile color="var(--pink)">
              <Icon name="person" size={18} />
            </Tile>
          }
          as="label"
        >
          <span className="t-body shrink-0">Имя</span>
          <input
            className="field"
            value={name}
            maxLength={40}
            placeholder="Как тебя зовут?"
            autoComplete="given-name"
            onChange={e => setName(e.target.value)}
            onBlur={() => saveProfile()}
            onKeyDown={e => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
          />
        </Row>
        <Row
          icon={
            <Tile color="var(--purple)">
              <Icon name="heart" size={18} fill strokeWidth={0} />
            </Tile>
          }
          as="label"
        >
          <span className="t-body shrink-0">Подпись</span>
          <input
            className="field"
            value={partner}
            maxLength={40}
            placeholder="От кого открытка"
            onChange={e => setPartner(e.target.value)}
            onBlur={() => saveProfile()}
            onKeyDown={e => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
          />
        </Row>
        <Row
          icon={
            <Tile color="var(--orange)">
              <Icon name="calendar" size={18} />
            </Tile>
          }
          as="label"
        >
          <span className="t-body min-w-0 flex-1">Вместе с</span>
          <input
            type="date"
            className="field"
            max={today}
            value={rel}
            onChange={e => {
              setRel(e.target.value);
              saveProfile(e.target.value);
            }}
          />
        </Row>
      </Group>

      <Group label="Оформление">
        <div className="px-4 py-3">
          <Segmented
            value={s.theme}
            onChange={v => updateSettings({ theme: v })}
            options={[
              { value: "system", label: "Авто" },
              { value: "light", label: "Светлая" },
              { value: "dark", label: "Тёмная" },
            ]}
          />
        </div>
      </Group>

      <Group label="Отображение" footer="Фертильное окно — примерная календарная оценка. Это не метод контрацепции.">
        <Row
          icon={
            <Tile color="var(--teal)">
              <Icon name="sun" size={18} />
            </Tile>
          }
          title="Фертильное окно"
          subtitle="Показывать в календаре и прогнозе"
        >
          <Switch checked={!!s.showFertility} onChange={v => updateSettings({ showFertility: v })} label="Показывать фертильное окно" />
        </Row>
        <Row
          icon={
            <Tile color="var(--pink)">
              <Icon name="heart" size={18} fill strokeWidth={0} />
            </Tile>
          }
          title="Тёплые сообщения"
          subtitle="Маленькие напоминания на главной"
        >
          <Switch checked={!!s.romantic} onChange={v => updateSettings({ romantic: v })} label="Показывать тёплые сообщения" />
        </Row>
      </Group>

      <Group
        label="Данные"
        footer={
          cloud
            ? "Данные синхронизируются через облако Telegram и доступны на всех твоих устройствах. Никаких сторонних серверов."
            : "Всё хранится только на этом устройстве — без аккаунта и сервера. Делай резервные копии."
        }
      >
        {cloud && (
          <Row
            icon={
              <Tile color="#0a84ff">
                <Icon name="cloud" size={18} />
              </Tile>
            }
            title="Синхронизация Telegram"
            value={<span className="text-green">Включена</span>}
          />
        )}
        <Row
          icon={
            <Tile color="var(--green)">
              <Icon name="copy" size={17} />
            </Tile>
          }
          title="Скопировать резервную копию"
          chevron
          onClick={copy}
        />
        <Row
          icon={
            <Tile color="#0a84ff">
              <Icon name="download" size={18} />
            </Tile>
          }
          title="Скачать файл копии"
          chevron
          onClick={download}
        />
        <Row
          icon={
            <Tile color="var(--indigo, #5856d6)">
              <Icon name="upload" size={18} />
            </Tile>
          }
          title="Импортировать копию"
          chevron
          onClick={() => openSheet({ type: "import" })}
        />
        <Row title="Очистить все данные" danger center onClick={reset} />
      </Group>

      <Group label="О приложении">
        <Row
          icon={
            <Tile color="var(--pink)">
              <Icon name="drop" size={18} fill strokeWidth={0} />
            </Tile>
          }
          title="Cycle"
          value={E.APP_VERSION}
        />
        <Row
          icon={
            <Tile color="var(--teal)">
              <Icon name="shield" size={18} />
            </Tile>
          }
          title="Приватность"
          subtitle="Расчёты выполняются на устройстве. Данные не отправляются на сервер."
        />
        <div className="t-foot p-4 text-label-2">
          Cycle — личный трекер цикла, а не медицинское изделие: он не определяет «безопасные дни» и не заменяет врача. Если месячные задерживаются дольше обычного
          или есть повод для беспокойства, обратись к гинекологу.
        </div>
      </Group>
    </>
  );
}
