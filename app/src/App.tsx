import { useEffect, useState } from "react";
import {
  closeSheet,
  refreshDay,
  seedNameFromTelegram,
  setTab,
  syncFromCloud,
  useAppState,
  useUi,
  type Tab,
} from "./lib/store";
import { ensureTelegramSdk, tgColorScheme, tgColors, tgInit, tgOffEvent, tgOnEvent } from "./lib/tg";
import { AlertHost, TabBar, ToastHost } from "./components/ui";
import { Today } from "./screens/Today";
import { Calendar } from "./screens/Calendar";
import { Insights } from "./screens/Insights";
import { Settings } from "./screens/Settings";
import { DiarySheet } from "./sheets/DiarySheet";
import { PeriodSheet } from "./sheets/PeriodSheet";
import { ImportSheet } from "./sheets/ImportSheet";

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: "today", label: "Сегодня", icon: "drop" },
  { id: "calendar", label: "Календарь", icon: "calendar" },
  { id: "insights", label: "Аналитика", icon: "chart" },
  { id: "settings", label: "Настройки", icon: "sliders" },
];

function useTheme(theme: string, tgReady: boolean) {
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const scheme = tgColorScheme();
      const systemDark = scheme ? scheme === "dark" : mq.matches;
      const dark = theme === "dark" || (theme === "system" && systemDark);
      document.documentElement.classList.toggle("dark", dark);
      const bg = dark ? "#000000" : "#f2f2f7";
      tgColors(bg, dark ? "#1c1c1e" : "#f2f2f7");
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", bg);
    };
    apply();
    mq.addEventListener("change", apply);
    tgOnEvent("themeChanged", apply);
    return () => {
      mq.removeEventListener("change", apply);
      tgOffEvent("themeChanged", apply);
    };
  }, [theme, tgReady]);
}

export default function App() {
  const state = useAppState();
  const ui = useUi();
  const [tgReady, setTgReady] = useState(false);
  useTheme(state.settings.theme, tgReady);

  useEffect(() => {
    let cancelled = false;
    ensureTelegramSdk().then(() => {
      if (cancelled) return;
      tgInit();
      setTgReady(true);
      syncFromCloud().finally(seedNameFromTelegram);
    });
    const onVisible = () => !document.hidden && refreshDay();
    document.addEventListener("visibilitychange", onVisible);
    const timer = setInterval(refreshDay, 60_000);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(timer);
    };
  }, []);

  const sheet = ui.sheet;

  return (
    <div className="min-h-dvh">
      <main className="page" key={ui.tab} style={{ animation: "fade-in .28s ease both" }}>
        {ui.tab === "today" && <Today />}
        {ui.tab === "calendar" && <Calendar />}
        {ui.tab === "insights" && <Insights />}
        {ui.tab === "settings" && <Settings />}
      </main>

      <TabBar tabs={TABS} active={ui.tab} onChange={setTab} />

      {sheet?.type === "diary" && <DiarySheet key={sheet.date} date={sheet.date} onClose={closeSheet} />}
      {sheet?.type === "period" && (
        <PeriodSheet
          key={`${sheet.existingStart}-${sheet.defaultStart}`}
          existingStart={sheet.existingStart}
          defaultStart={sheet.defaultStart}
          onClose={closeSheet}
        />
      )}
      {sheet?.type === "import" && <ImportSheet onClose={closeSheet} />}

      <AlertHost />
      <ToastHost />
    </div>
  );
}
