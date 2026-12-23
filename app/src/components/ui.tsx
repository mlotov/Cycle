import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { cn } from "../utils/cn";
import { getTg, haptic, type TgWebApp } from "../lib/tg";
import { useUi } from "../lib/store";

/* =====================================================================
   Иконки в духе SF Symbols (линейные, скруглённые окончания)
   ===================================================================== */

const PATHS: Record<string, ReactNode> = {
  drop: <path d="M12 3.4c3.4 4.1 6 7.3 6 10.4a6 6 0 1 1-12 0c0-3.1 2.6-6.3 6-10.4Z" />,
  calendar: (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="4" />
      <path d="M8 3v4M16 3v4M3.5 10.2h17" />
    </>
  ),
  chart: <path d="M6 20v-7M12 20V5M18 20v-5" strokeWidth="2.6" />,
  sliders: (
    <>
      <path d="M4 7h8M18 7h2M4 17h2M12 17h8" />
      <circle cx="15" cy="7" r="2.6" />
      <circle cx="9" cy="17" r="2.6" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  xmark: <path d="M6 6l12 12M18 6 6 18" />,
  chevronRight: <path d="m9.5 5 7 7-7 7" />,
  chevronLeft: <path d="m14.5 5-7 7 7 7" />,
  book: (
    <>
      <path d="M12 6.6C10.4 5.3 8 4.8 4.5 5v13.2c3.5-.2 5.9.3 7.5 1.5 1.6-1.2 4-1.7 7.5-1.5V5c-3.5-.2-5.9.3-7.5 1.6Z" />
      <path d="M12 6.6v13" />
    </>
  ),
  sparkle: <path d="m12 3 1.9 5.4L19.5 10l-5.6 1.7L12 17.5l-1.9-5.8L4.5 10l5.6-1.6L12 3Zm6.5 12.5.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7.7-1.8Z" strokeLinejoin="round" />,
  heart: <path d="M12 20.2S3.8 15 3.8 9.2A4.5 4.5 0 0 1 12 6.9a4.5 4.5 0 0 1 8.2 2.3C20.2 15 12 20.2 12 20.2Z" strokeLinejoin="round" />,
  moon: <path d="M20 14.2A8 8 0 0 1 9.8 4a8 8 0 1 0 10.2 10.2Z" strokeLinejoin="round" />,
  download: <path d="M12 3.5v11M7.5 10.5l4.5 4.5 4.5-4.5M5 20h14" />,
  upload: <path d="M12 15.5v-12M7.5 8 12 3.5 16.5 8M5 20h14" />,
  copy: (
    <>
      <rect x="8.5" y="8.5" width="11" height="11" rx="3" />
      <path d="M15.5 8.5V7a3 3 0 0 0-3-3H7a3 3 0 0 0-3 3v5.5a3 3 0 0 0 3 3h1.5" />
    </>
  ),
  trash: <path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l.8 12.2a1.5 1.5 0 0 0 1.5 1.3h6.4a1.5 1.5 0 0 0 1.5-1.3L17.5 7M10 11v5.5M14 11v5.5" />,
  flame: <path d="M12 3c.6 3-1.6 4.4-3 6.3-1.2 1.6-1.6 3-1.4 4.7a5.4 5.4 0 0 0 10.8 0c.1-2-.9-3.7-2.2-5-.2 1-.7 1.8-1.5 2.2.4-2.6-.3-5.7-2.7-8.2Z" strokeLinejoin="round" />,
  shield: <path d="M12 3.2 19 6v5.6c0 4.2-2.8 7.4-7 9.2-4.2-1.8-7-5-7-9.2V6l7-2.8Zm-3 8.8 2.2 2.2L15.3 10" strokeLinejoin="round" />,
  person: (
    <>
      <circle cx="12" cy="8.4" r="3.6" />
      <path d="M5 20c.7-3.6 3.5-5.6 7-5.6s6.3 2 7 5.6" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.8v2M12 19.2v2M2.8 12h2M19.2 12h2M5.5 5.5l1.4 1.4M17.1 17.1l1.4 1.4M5.5 18.5l1.4-1.4M17.1 6.9l1.4-1.4" />
    </>
  ),
  cloud: <path d="M7.5 18.5a4.3 4.3 0 0 1-.5-8.6 5.5 5.5 0 0 1 10.7 1.2 3.7 3.7 0 0 1-.7 7.4H7.5Z" strokeLinejoin="round" />,
  info: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 11v5.2M12 7.8v.1" />
    </>
  ),
  edit: <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Zm9-13 4 4" strokeLinejoin="round" />,
  alert: <path d="M12 4 3 19.5h18L12 4Zm0 5.5v4.5m0 2.7v.1" strokeLinejoin="round" />,
  pill: (
    <>
      <rect x="2.8" y="8.6" width="18.4" height="6.8" rx="3.4" transform="rotate(-45 12 12)" />
      <path d="m9.6 9.6 4.8 4.8" />
    </>
  ),
};

export function Icon({
  name,
  size = 22,
  className,
  strokeWidth = 1.9,
  fill,
}: {
  name: keyof typeof PATHS | string;
  size?: number;
  className?: string;
  strokeWidth?: number;
  fill?: boolean;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={fill ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  );
}

/* =====================================================================
   Навигация: большой заголовок + компактный бар при скролле
   ===================================================================== */

function useScrolled(threshold = 36) {
  const [s, setS] = useState(false);
  useEffect(() => {
    const on = () => setS(window.scrollY > threshold);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, [threshold]);
  return s;
}

export function NavBar({ title, trailing }: { title: string; trailing?: ReactNode }) {
  const scrolled = useScrolled();
  return (
    <header className={cn("navbar", scrolled && "scrolled")}>
      <span className="navbar-title" aria-hidden={!scrolled}>
        {title}
      </span>
      {trailing && <div className="absolute right-3 top-[var(--safe-top)] flex h-11 items-center">{trailing}</div>}
    </header>
  );
}

export function LargeTitle({
  title,
  eyebrow,
  subtitle,
}: {
  title: string;
  eyebrow?: string;
  subtitle?: string;
}) {
  return (
    <div className="pb-4 pt-1">
      {eyebrow && <div className="t-foot mb-0.5 font-semibold uppercase tracking-wide text-label-2">{eyebrow}</div>}
      <h1 className="t-large">{title}</h1>
      {subtitle && <p className="t-sub mt-1 text-label-2">{subtitle}</p>}
    </div>
  );
}

/* =====================================================================
   Группы и строки (inset grouped list)
   ===================================================================== */

export function Group({
  label,
  footer,
  children,
  className,
  action,
}: {
  label?: string;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
  action?: ReactNode;
}) {
  return (
    <section className={cn("mb-7", className)}>
      {(label || action) && (
        <div className="flex items-end justify-between">
          {label ? <h2 className="group-label">{label}</h2> : <span />}
          {action && <div className="pb-[7px] pr-4">{action}</div>}
        </div>
      )}
      <div className="group">{children}</div>
      {footer && <div className="group-footer">{footer}</div>}
    </section>
  );
}

export function Tile({ color, children }: { color: string; children: ReactNode }) {
  return (
    <span className="icon-tile" style={{ background: color }}>
      {children}
    </span>
  );
}

export function Row({
  icon,
  title,
  subtitle,
  value,
  chevron,
  onClick,
  children,
  danger,
  center,
  className,
  as,
}: {
  icon?: ReactNode;
  title?: ReactNode;
  subtitle?: ReactNode;
  value?: ReactNode;
  chevron?: boolean;
  onClick?: () => void;
  children?: ReactNode;
  danger?: boolean;
  center?: boolean;
  className?: string;
  as?: "div" | "label";
}) {
  const inner = (
    <>
      {icon}
      {(title || subtitle) && (
        <div className={cn("min-w-0 flex-1", center && "text-center")}>
          {title && <div className={cn("t-body", danger && "text-red")}>{title}</div>}
          {subtitle && <div className="t-foot mt-0.5 text-label-2">{subtitle}</div>}
        </div>
      )}
      {value != null && <div className="t-body shrink-0 text-label-2">{value}</div>}
      {children}
      {chevron && <Icon name="chevronRight" size={16} strokeWidth={2.4} className="-mr-1 shrink-0 text-label-3" />}
    </>
  );
  const cls = cn("row", icon ? "has-icon" : "", className);
  if (onClick) {
    return (
      <button type="button" className={cls} onClick={onClick}>
        {inner}
      </button>
    );
  }
  const Tag = as ?? "div";
  return <Tag className={cls}>{inner}</Tag>;
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className="switch"
      onClick={() => {
        haptic.select();
        onChange(!checked);
      }}
    />
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  const idx = Math.max(
    0,
    options.findIndex(o => o.value === value),
  );
  return (
    <div role="tablist" className="segmented">
      <span
        className="thumb"
        style={{
          width: `calc((100% - 4px) / ${options.length})`,
          transform: `translateX(${idx * 100}%)`,
        }}
      />
      {options.map(o => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={o.value === value}
          onClick={() => {
            if (o.value !== value) haptic.select();
            onChange(o.value);
          }}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Chip({
  selected,
  onClick,
  children,
}: {
  selected?: boolean;
  onClick?: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={() => {
        haptic.select();
        onClick?.();
      }}
      className={cn(
        "t-sub min-h-[40px] rounded-full px-3.5 transition active:scale-95",
        selected ? "bg-pink font-semibold text-white" : "bg-fill text-label",
      )}
    >
      {children}
    </button>
  );
}

export function Badge({ color, children }: { color: "pink" | "teal" | "purple" | "gray" | "green" | "orange" | "red"; children: ReactNode }) {
  const map: Record<string, string> = {
    pink: "bg-pink-tint text-pink",
    teal: "bg-teal-tint text-teal",
    purple: "bg-purple-tint text-purple",
    gray: "bg-fill text-label-2",
    green: "bg-green/15 text-green",
    orange: "bg-orange/15 text-orange",
    red: "bg-red-tint text-red",
  };
  return <span className={cn("t-cap inline-flex items-center rounded-full px-2.5 py-1 font-semibold", map[color])}>{children}</span>;
}

export function EmptyState({ icon, title, text }: { icon: string; title: string; text: string }) {
  return (
    <div className="flex flex-col items-center px-6 py-8 text-center">
      <div className="mb-2 text-4xl">{icon}</div>
      <div className="t-headline">{title}</div>
      <p className="t-sub mt-1 text-label-2">{text}</p>
    </div>
  );
}

/* =====================================================================
   Лист (sheet) — модальная презентация снизу с жестом закрытия
   ===================================================================== */

const SheetCtx = createContext<{ close: () => void }>({ close: () => {} });
export const useSheetClose = () => useContext(SheetCtx).close;

export function Sheet({
  title,
  onClose,
  action,
  cancelLabel = "Отмена",
  children,
}: {
  title: string;
  onClose: () => void;
  action?: { label: string; onClick: (close: () => void) => void; disabled?: boolean };
  cancelLabel?: string;
  children: ReactNode;
}) {
  const [closing, setClosing] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; dy: number } | null>(null);

  const close = useCallback(() => {
    setClosing(true);
    setTimeout(onClose, 260);
  }, [onClose]);

  // Esc + Telegram BackButton + блокировка прокрутки фона
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    let bb: TgWebApp["BackButton"] | null = null;
    const webApp = getTg();
    if (webApp && webApp.isVersionAtLeast("6.1")) {
      bb = webApp.BackButton;
      bb.onClick(close);
      bb.show();
    }
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
      if (bb) {
        bb.offClick(close);
        bb.hide();
      }
    };
  }, [close]);

  const onDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("button")) return;
    drag.current = { y: e.clientY, dy: 0 };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    if (!drag.current || !ref.current) return;
    const dy = Math.max(0, e.clientY - drag.current.y);
    drag.current.dy = dy;
    ref.current.style.animation = "none";
    ref.current.style.transform = `translateY(${dy}px)`;
  };
  const onUp = () => {
    if (!drag.current || !ref.current) return;
    const { dy } = drag.current;
    drag.current = null;
    if (dy > 110) {
      ref.current.style.transform = "";
      close();
    } else {
      ref.current.style.transition = "transform 0.3s cubic-bezier(0.22,1,0.36,1)";
      ref.current.style.transform = "translateY(0)";
      setTimeout(() => ref.current && (ref.current.style.transition = ""), 320);
    }
  };

  return (
    <SheetCtx.Provider value={{ close }}>
      <div className="backdrop" onClick={close} style={closing ? { opacity: 0, transition: "opacity .26s" } : undefined} />
      <div ref={ref} className={cn("sheet", closing && "closing")} role="dialog" aria-modal="true" aria-label={title}>
        <div className="sheet-head" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
          <span className="grabber" />
          <div className="justify-self-start">
            <button type="button" className="nav-btn px-3" onClick={close}>
              {cancelLabel}
            </button>
          </div>
          <h2 className="t-headline px-2 text-center">{title}</h2>
          <div className="justify-self-end">
            {action && (
              <button
                type="button"
                className="nav-btn px-3 font-semibold disabled:opacity-35"
                disabled={action.disabled}
                onClick={() => action.onClick(close)}
              >
                {action.label}
              </button>
            )}
          </div>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </SheetCtx.Provider>
  );
}

/* =====================================================================
   Alert (UIAlertController) и Toast
   ===================================================================== */

export function AlertHost() {
  const { alert } = useUi();
  useEffect(() => {
    if (!alert) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && alert.resolve(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [alert]);
  if (!alert) return null;
  return (
    <>
      <div className="backdrop" style={{ zIndex: 79 }} onClick={() => alert.resolve(false)} />
      <div className="alert" role="alertdialog" aria-modal="true" aria-label={alert.title}>
        <div className="px-4 pb-4 pt-5">
          <h3 className="t-headline">{alert.title}</h3>
          {alert.text && <p className="t-foot mt-1">{alert.text}</p>}
        </div>
        <div className="grid grid-cols-2">
          <button type="button" className="alert-btn" onClick={() => alert.resolve(false)}>
            Отмена
          </button>
          <button
            type="button"
            className="alert-btn border-l-[0.5px] border-l-sep font-semibold"
            style={alert.danger ? { color: "var(--red)" } : undefined}
            onClick={() => alert.resolve(true)}
          >
            {alert.confirmLabel}
          </button>
        </div>
      </div>
    </>
  );
}

export function ToastHost() {
  const { toast } = useUi();
  if (!toast) return null;
  const color = toast.kind === "success" ? "var(--green)" : toast.kind === "error" ? "var(--red)" : "var(--label-2)";
  return (
    <div key={toast.id} className="toast" role="status" aria-live="polite">
      <span style={{ color }} className="shrink-0">
        <Icon name={toast.kind === "success" ? "check" : toast.kind === "error" ? "alert" : "info"} size={20} strokeWidth={2.4} />
      </span>
      <span className="t-sub font-medium">{toast.text}</span>
    </div>
  );
}

/* =====================================================================
   Tab bar
   ===================================================================== */

export function TabBar<T extends string>({
  tabs,
  active,
  onChange,
}: {
  tabs: { id: T; label: string; icon: string }[];
  active: T;
  onChange: (t: T) => void;
}) {
  return (
    <div className="tabbar-wrap">
      <nav className="tabbar" aria-label="Основная навигация">
        {tabs.map(t => (
          <button
            key={t.id}
            type="button"
            className="tab"
            aria-current={t.id === active ? "page" : undefined}
            onClick={() => onChange(t.id)}
          >
            <Icon name={t.icon} size={24} strokeWidth={t.id === active ? 2.2 : 1.8} />
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}

export const cssVar = (name: string, value: string): CSSProperties => ({ [name]: value }) as CSSProperties;
