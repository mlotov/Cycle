import { useSyncExternalStore } from "react";
import { E } from "./cycle";
import { cloudClear, cloudLoad, cloudSave, haptic, tgUserName } from "./tg";

/* =====================================================================
   Состояние данных (localStorage + Telegram CloudStorage)
   ===================================================================== */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AppState = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Entry = any;

const UPDATED_KEY = "cycle_updated_at";

function loadLocal(): AppState {
  try {
    const raw = localStorage.getItem(E.STORAGE_KEY);
    if (!raw) return E.createDefaultState();
    return E.normalizeState(JSON.parse(raw));
  } catch {
    return E.createDefaultState();
  }
}

let state: AppState = loadLocal();
{
  E.setEngineState(state);
  const r = E.repairOpenPeriods();
  const before = JSON.stringify(state.periods);
  E.normalizePeriodsForOpen();
  if (r || before !== JSON.stringify(state.periods)) persist(false);
}

const listeners = new Set<() => void>();
const emit = () => listeners.forEach(l => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useAppState(): AppState {
  return useSyncExternalStore(subscribe, () => state);
}

function persist(sync = true) {
  try {
    const json = JSON.stringify(state);
    localStorage.setItem(E.STORAGE_KEY, json);
    const now = Date.now();
    localStorage.setItem(UPDATED_KEY, String(now));
    if (sync) cloudSave(json, now);
  } catch {
    showToast("Не удалось сохранить изменения", "error");
  }
}

/** Применяет мутацию к копии состояния; при ошибке откатывает. */
function mutate(fn: (s: AppState) => string | void): string {
  const prev = state;
  const next = structuredClone(prev);
  E.setEngineState(next);
  const err = fn(next);
  if (err) {
    E.setEngineState(prev);
    return err;
  }
  state = next;
  E.invalidatePrediction();
  persist();
  emit();
  return "";
}

function replaceState(next: AppState, sync = true) {
  state = next;
  E.setEngineState(state);
  persist(sync);
  emit();
}

/** Подтягивает данные из облака Telegram, если они свежее локальных. */
export async function syncFromCloud() {
  const snap = await cloudLoad();
  if (!snap) return;
  const localAt = Number(localStorage.getItem(UPDATED_KEY) || 0);
  const hasLocal = state.periods.length > 0 || Object.keys(state.daily).length > 0;
  if (snap.updatedAt > localAt || !hasLocal) {
    try {
      const incoming = E.normalizeState(JSON.parse(snap.json));
      state = incoming;
      E.setEngineState(state);
      E.repairOpenPeriods();
      E.normalizePeriodsForOpen();
      localStorage.setItem(E.STORAGE_KEY, JSON.stringify(state));
      localStorage.setItem(UPDATED_KEY, String(snap.updatedAt));
      emit();
    } catch {
      /* облачные данные повреждены — оставляем локальные */
    }
  } else if (localAt > snap.updatedAt) {
    cloudSave(JSON.stringify(state), localAt);
  }
}

/* =====================================================================
   Действия
   ===================================================================== */

export function validatePeriods(periods: AppState[]): string {
  const sorted = [...periods].sort((a, b) => a.start.localeCompare(b.start));
  const today = E.todayISO();
  for (let i = 0; i < sorted.length; i++) {
    const p = sorted[i];
    if (!E.isValidISO(p.start)) return "Некорректная дата начала.";
    if (p.start > today) return "Дата начала не может быть в будущем.";
    if (p.end !== null && p.end !== undefined) {
      if (!E.isValidISO(p.end)) return "Некорректная дата окончания.";
      if (p.end < p.start) return "Окончание месячных раньше их начала.";
      if (p.end > today) return "Дата окончания не может быть в будущем.";
    }
    if (i > 0) {
      const prev = sorted[i - 1];
      const prevEnd = prev.end || today;
      if (prevEnd >= p.start) return "Отметки пересекаются. Проверь даты окончания и начала.";
    }
  }
  return "";
}

export function startPeriodToday() {
  const today = E.todayISO();
  if (E.findPeriodOn(today)) {
    showToast("Сегодня месячные уже отмечены", "info");
    return;
  }
  const err = mutate(s => {
    s.periods.push({ id: E.uid(), start: today, end: null });
    s.periods.sort((a: AppState, b: AppState) => a.start.localeCompare(b.start));
    E.normalizePeriodsForOpen();
    return validatePeriods(s.periods);
  });
  if (err) {
    haptic.error();
    showToast(err + " Открой календарь и поправь предыдущую отметку.", "error");
  } else {
    haptic.success();
    showToast("Начало месячных отмечено", "success");
  }
}

export function endPeriodToday() {
  const today = E.todayISO();
  const open = E.getOpenPeriod() as AppState | null;
  if (!open || today < open.start) {
    showToast("Сейчас нет открытой отметки месячных", "info");
    return;
  }
  mutate(s => {
    const p = s.periods.find((x: AppState) => x.id === open.id);
    if (p) p.end = today;
  });
  haptic.success();
  showToast("Месячные отмечены завершёнными", "success");
}

export function savePeriod(existingStart: string | null, start: string, end: string): string {
  const today = E.todayISO();
  if (!E.isValidISO(start)) return "Укажи корректный первый день месячных.";
  if (start > today) return "Первый день не может быть в будущем.";
  if (end && !E.isValidISO(end)) return "Проверь последний день месячных.";
  if (end && end < start) return "Последний день не может быть раньше первого.";
  if (end && end > today) return "Последний день не может быть в будущем.";

  const err = mutate(s => {
    const existing = existingStart ? s.periods.find((p: AppState) => p.start === existingStart) : null;
    const sameStart = s.periods.find((p: AppState) => p.start === start);
    const id = existing ? existing.id : sameStart ? sameStart.id : E.uid();
    s.periods = s.periods.filter((p: AppState) => p.start !== start && p.start !== (existing ? existing.start : ""));
    s.periods.push({ id, start, end: end || null });
    s.periods.sort((a: AppState, b: AppState) => a.start.localeCompare(b.start));
    E.normalizePeriodsForOpen();
    return validatePeriods(s.periods);
  });
  if (!err) {
    haptic.success();
    showToast(existingStart ? "Даты месячных обновлены" : "Начало месячных отмечено", "success");
  }
  return err;
}

export function deletePeriod(start: string) {
  mutate(s => {
    s.periods = s.periods.filter((p: AppState) => p.start !== start);
  });
  haptic.warning();
  showToast("Отметка удалена", "info");
}

export function saveDiary(date: string, entry: Entry, wasExisting: boolean) {
  const empty = E.isEmptyEntry(entry);
  mutate(s => {
    if (empty) delete s.daily[date];
    else s.daily[date] = entry;
  });
  if (empty) showToast(wasExisting ? "Пустая запись — день удалён" : "Пустая запись не сохранена", "info");
  else {
    haptic.success();
    showToast(wasExisting ? "Запись обновлена" : "Запись добавлена", "success");
  }
}

export function deleteDiary(date: string) {
  mutate(s => {
    delete s.daily[date];
  });
  haptic.warning();
  showToast("Запись дневника удалена", "info");
}

export function setQuickMood(moodId: string) {
  const today = E.todayISO();
  mutate(s => {
    const cur = s.daily[today] && !E.isEmptyEntry(s.daily[today]) ? s.daily[today] : {};
    const next = { ...cur, mood: cur.mood === moodId ? "" : moodId };
    if (E.isEmptyEntry(next)) delete s.daily[today];
    else s.daily[today] = next;
  });
  haptic.select();
}

export function updateProfile(name: string, partner: string, rel: string) {
  mutate(s => {
    s.user.name = name;
    s.user.partner = partner;
    s.user.relationshipStart = rel && E.isValidISO(rel) ? rel : "";
  });
}

export function updateSettings(patch: Partial<{ theme: string; showFertility: boolean; romantic: boolean }>) {
  mutate(s => {
    Object.assign(s.settings, patch);
  });
}

/** Новому пользователю подставляем имя из Telegram. */
export function seedNameFromTelegram() {
  const n = tgUserName();
  const name = (state.user.name || "").trim();
  const isNew = !state.periods.length && !Object.keys(state.daily).length;
  if (n && isNew && (!name || name === "-")) {
    mutate(s => {
      s.user.name = n;
    });
  }
}

export function exportJSON(): string {
  return JSON.stringify({ app: "Cycle", version: E.APP_VERSION, exportedAt: new Date().toISOString(), state }, null, 2);
}

export interface ImportPreview {
  incoming: AppState;
  periodCount: number;
  dailyCount: number;
}

export function parseImport(text: string): ImportPreview | string {
  let parsed: AppState;
  try {
    parsed = JSON.parse(text.replace(/^\uFEFF/, "").trim());
  } catch {
    return "Это не JSON резервной копии";
  }
  const raw = parsed && typeof parsed === "object" && parsed.state && typeof parsed.state === "object" ? parsed.state : parsed;
  if (!raw || typeof raw !== "object" || (!Array.isArray(raw.periods) && !raw.daily)) return "В файле нет данных Cycle";
  const incoming = E.normalizeState(raw);
  incoming.daily = Object.fromEntries(
    Object.entries(incoming.daily || {}).filter(
      ([date, entry]) => E.isValidISO(date) && entry && typeof entry === "object" && !Array.isArray(entry) && !E.isEmptyEntry(entry),
    ),
  );
  return { incoming, periodCount: incoming.periods.length, dailyCount: Object.keys(incoming.daily).length };
}

export function applyImport(incoming: AppState) {
  E.setEngineState(incoming);
  E.repairOpenPeriods();
  E.normalizePeriodsForOpen();
  replaceState(incoming);
  haptic.success();
  showToast("Данные из копии загружены", "success");
}

export function resetAll() {
  try {
    localStorage.removeItem(E.STORAGE_KEY);
  } catch {
    /* noop */
  }
  cloudClear();
  replaceState(E.createDefaultState(), false);
  ui.selectedDate = E.todayISO();
  ui.calendarMonth = monthStart(E.todayISO());
  emitUi();
  haptic.warning();
  showToast("Все данные удалены", "info");
}

/* =====================================================================
   UI-состояние (вкладка, листы, алерты, тосты)
   ===================================================================== */

export type Tab = "today" | "calendar" | "insights" | "settings";
export type Sheet =
  | { type: "diary"; date: string }
  | { type: "period"; existingStart: string | null; defaultStart: string }
  | { type: "import" }
  | { type: "models" }
  | null;

export interface AlertOpts {
  title: string;
  text?: string;
  confirmLabel: string;
  danger?: boolean;
}
export interface ToastItem {
  id: number;
  text: string;
  kind: "success" | "error" | "info";
}

function monthStart(iso: string) {
  const d = E.parseISO(iso);
  return E.isoFromDate(new Date(d.getFullYear(), d.getMonth(), 1));
}

interface UiState {
  tab: Tab;
  selectedDate: string;
  calendarMonth: string; // ISO первого числа месяца
  sheet: Sheet;
  alert: (AlertOpts & { resolve: (v: boolean) => void }) | null;
  toast: ToastItem | null;
  day: string;
}

let ui: UiState = {
  tab: "today",
  selectedDate: E.todayISO(),
  calendarMonth: monthStart(E.todayISO()),
  sheet: null,
  alert: null,
  toast: null,
  day: E.todayISO(),
};

const uiListeners = new Set<() => void>();
function emitUi() {
  ui = { ...ui };
  uiListeners.forEach(l => l());
}
const subscribeUi = (l: () => void) => {
  uiListeners.add(l);
  return () => uiListeners.delete(l);
};

export function useUi(): UiState {
  return useSyncExternalStore(subscribeUi, () => ui);
}

export function setTab(tab: Tab) {
  if (ui.tab === tab) {
    window.scrollTo({ top: 0, behavior: "smooth" });
    return;
  }
  haptic.select();
  ui.tab = tab;
  emitUi();
  window.scrollTo(0, 0);
}

export function selectDay(iso: string, goToCalendar = false) {
  if (!E.isValidISO(iso)) return;
  ui.selectedDate = iso;
  ui.calendarMonth = monthStart(iso);
  if (goToCalendar) {
    ui.tab = "calendar";
    window.scrollTo(0, 0);
  }
  haptic.select();
  emitUi();
}

export function shiftCalendar(delta: number) {
  const d = E.parseISO(ui.calendarMonth);
  ui.calendarMonth = E.isoFromDate(new Date(d.getFullYear(), d.getMonth() + delta, 1));
  haptic.select();
  emitUi();
}

export function calendarToday() {
  selectDay(E.todayISO());
}

export function openSheet(sheet: Sheet) {
  ui.sheet = sheet;
  emitUi();
}
export function closeSheet() {
  if (!ui.sheet) return;
  ui.sheet = null;
  emitUi();
}

export function confirmDialog(opts: AlertOpts): Promise<boolean> {
  return new Promise(resolve => {
    ui.alert = {
      ...opts,
      resolve: v => {
        ui.alert = null;
        emitUi();
        resolve(v);
      },
    };
    emitUi();
  });
}

let toastId = 0;
let toastTimer: ReturnType<typeof setTimeout> | null = null;
export function showToast(text: string, kind: ToastItem["kind"] = "info") {
  ui.toast = { id: ++toastId, text, kind };
  emitUi();
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    ui.toast = null;
    emitUi();
  }, 2800);
}

export function refreshDay() {
  const t = E.todayISO();
  if (t !== ui.day) {
    ui.day = t;
    E.invalidatePrediction();
    emitUi();
  }
}
