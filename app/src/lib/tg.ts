// Тонкая обёртка над Telegram Mini Apps SDK (window.Telegram.WebApp).
// SDK подгружается лениво и только внутри Telegram, чтобы не блокировать запуск
// приложения в обычном браузере и офлайн. Все вызовы безопасны вне Telegram.

type Cb = () => void;

export interface TgWebApp {
  initData: string;
  version: string;
  platform: string;
  colorScheme: "light" | "dark";
  ready: Cb;
  expand: Cb;
  close: Cb;
  isVersionAtLeast: (v: string) => boolean;
  setHeaderColor?: (c: string) => void;
  setBackgroundColor?: (c: string) => void;
  setBottomBarColor?: (c: string) => void;
  disableVerticalSwipes?: Cb;
  enableClosingConfirmation?: Cb;
  onEvent: (e: string, cb: Cb) => void;
  offEvent: (e: string, cb: Cb) => void;
  BackButton: { show: Cb; hide: Cb; onClick: (cb: Cb) => void; offClick: (cb: Cb) => void; isVisible: boolean };
  HapticFeedback?: {
    impactOccurred: (s: "light" | "medium" | "heavy" | "rigid" | "soft") => void;
    notificationOccurred: (t: "error" | "success" | "warning") => void;
    selectionChanged: Cb;
  };
  CloudStorage?: {
    getItem: (k: string, cb: (err: unknown, v?: string) => void) => void;
    getItems: (k: string[], cb: (err: unknown, v?: Record<string, string>) => void) => void;
    setItem: (k: string, v: string, cb?: (err: unknown, ok?: boolean) => void) => void;
    removeItems: (k: string[], cb?: (err: unknown, ok?: boolean) => void) => void;
  };
  user?: { first_name?: string };
  initDataUnsafe?: { user?: { first_name?: string } };
}

const TG_SDK_URL = "https://telegram.org/js/telegram-web-app.js";

export function getTg(): TgWebApp | null {
  if (typeof window === "undefined") return null;
  return (window as unknown as { Telegram?: { WebApp?: TgWebApp } }).Telegram?.WebApp ?? null;
}

export function isTelegram(): boolean {
  const t = getTg();
  return !!t && !!t.initData;
}

let sdkPromise: Promise<void> | null = null;

/** Загружает telegram-web-app.js, только если страница открыта как Mini App. */
export function ensureTelegramSdk(): Promise<void> {
  if (typeof window === "undefined" || typeof document === "undefined") return Promise.resolve();
  if (getTg()) return Promise.resolve();
  const launch = `${window.location.hash} ${window.location.search}`;
  if (!/tgWebApp(Data|Platform|Version|StartParam|ThemeParams)/.test(launch)) return Promise.resolve();
  if (!sdkPromise) {
    sdkPromise = new Promise<void>(resolve => {
      const script = document.createElement("script");
      script.src = TG_SDK_URL;
      script.async = true;
      let done = false;
      const timer = window.setTimeout(finish, 4000);
      function finish() {
        if (done) return;
        done = true;
        window.clearTimeout(timer);
        resolve();
      }
      script.onload = finish;
      script.onerror = finish;
      document.head.appendChild(script);
    });
  }
  return sdkPromise;
}

export function tgInit() {
  const tg = getTg();
  if (!tg) return;
  try {
    tg.ready();
    tg.expand();
    // Вертикальный свайп закрывал бы приложение при прокрутке внутри листов.
    if (tg.isVersionAtLeast("7.7")) tg.disableVerticalSwipes?.();
  } catch {
    /* noop */
  }
}

export function tgColors(header: string, bottom: string) {
  const tg = getTg();
  if (!tg) return;
  try {
    if (tg.isVersionAtLeast("6.1")) {
      tg.setHeaderColor?.(header);
      tg.setBackgroundColor?.(header);
    }
    if (tg.isVersionAtLeast("7.10")) tg.setBottomBarColor?.(bottom);
  } catch {
    /* noop */
  }
}

export function tgColorScheme(): "light" | "dark" | null {
  return getTg()?.colorScheme ?? null;
}

export function tgOnEvent(event: string, cb: Cb) {
  const tg = getTg();
  if (!tg) return;
  try { tg.onEvent(event, cb); } catch { /* noop */ }
}

export function tgOffEvent(event: string, cb: Cb) {
  const tg = getTg();
  if (!tg) return;
  try { tg.offEvent(event, cb); } catch { /* noop */ }
}

export function tgUserName(): string {
  return getTg()?.initDataUnsafe?.user?.first_name ?? "";
}

function canHaptic() {
  const tg = getTg();
  return !!(tg && isTelegram() && tg.isVersionAtLeast && tg.isVersionAtLeast("6.1") && tg.HapticFeedback);
}

export const haptic = {
  light() {
    if (!canHaptic()) return;
    try { getTg()!.HapticFeedback!.impactOccurred("light"); } catch { /* noop */ }
  },
  medium() {
    if (!canHaptic()) return;
    try { getTg()!.HapticFeedback!.impactOccurred("medium"); } catch { /* noop */ }
  },
  select() {
    if (!canHaptic()) return;
    try { getTg()!.HapticFeedback!.selectionChanged(); } catch { /* noop */ }
  },
  success() {
    if (!canHaptic()) return;
    try { getTg()!.HapticFeedback!.notificationOccurred("success"); } catch { /* noop */ }
  },
  warning() {
    if (!canHaptic()) return;
    try { getTg()!.HapticFeedback!.notificationOccurred("warning"); } catch { /* noop */ }
  },
  error() {
    if (!canHaptic()) return;
    try { getTg()!.HapticFeedback!.notificationOccurred("error"); } catch { /* noop */ }
  },
};

/* ---------- Telegram CloudStorage (синхронизация между устройствами) ---------- */

const CHUNK = 3000;
const META = "cycle_meta";

export function cloudAvailable() {
  const tg = getTg();
  return !!(tg && isTelegram() && tg.CloudStorage && tg.isVersionAtLeast("6.9"));
}

export interface CloudSnapshot {
  updatedAt: number;
  json: string;
}

export function cloudLoad(): Promise<CloudSnapshot | null> {
  return new Promise(resolve => {
    if (!cloudAvailable()) return resolve(null);
    const cs = getTg()!.CloudStorage!;
    const timer = setTimeout(() => resolve(null), 4000);
    cs.getItem(META, (err, meta) => {
      if (err || !meta) {
        clearTimeout(timer);
        return resolve(null);
      }
      try {
        const { n, updatedAt } = JSON.parse(meta) as { n: number; updatedAt: number };
        const keys = Array.from({ length: n }, (_, i) => `cycle_${i}`);
        cs.getItems(keys, (e2, values) => {
          clearTimeout(timer);
          if (e2 || !values) return resolve(null);
          const json = keys.map(k => values[k] ?? "").join("");
          resolve({ updatedAt, json });
        });
      } catch {
        clearTimeout(timer);
        resolve(null);
      }
    });
  });
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let lastChunkCount = 0;

export function cloudSave(json: string, updatedAt: number) {
  if (!cloudAvailable()) return;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const cs = getTg()!.CloudStorage!;
    const chunks: string[] = [];
    for (let i = 0; i < json.length; i += CHUNK) chunks.push(json.slice(i, i + CHUNK));
    if (chunks.length > 200) return; // защита от аномально большого состояния
    chunks.forEach((c, i) => cs.setItem(`cycle_${i}`, c));
    cs.setItem(META, JSON.stringify({ n: chunks.length, updatedAt }));
    if (lastChunkCount > chunks.length) {
      cs.removeItems(Array.from({ length: lastChunkCount - chunks.length }, (_, i) => `cycle_${chunks.length + i}`));
    }
    lastChunkCount = chunks.length;
  }, 1200);
}

export function cloudClear() {
  if (!cloudAvailable()) return;
  const cs = getTg()!.CloudStorage!;
  const keys = Array.from({ length: Math.max(lastChunkCount, 40) }, (_, i) => `cycle_${i}`);
  cs.removeItems([...keys, META]);
  lastChunkCount = 0;
}
