"use client";

import { createContext, type CSSProperties, type ReactNode, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import { flagOf, hueOf, initialsOf, stageLabel, toneOf } from "./model";

/* ---------- icons: 24px line icons, drawn here so there is no icon dependency ---------- */

const PATHS: Record<string, ReactNode> = {
  focus: <><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3.5" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /></>,
  pipeline: <><rect x="3" y="4" width="18" height="4" rx="1.5" /><rect x="3" y="10" width="18" height="4" rx="1.5" /><rect x="3" y="16" width="12" height="4" rx="1.5" /></>,
  discover: <><circle cx="12" cy="12" r="9" /><path d="m15.5 8.5-2 5-5 2 2-5z" /></>,
  progress: <><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></>,
  settings: <><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  lock: <><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  x: <path d="M6 6l12 12M18 6 6 18" />,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m4 7 8 6 8-6" /></>,
  external: <><path d="M14 4h6v6M20 4l-9 9" /><path d="M19 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h4" /></>,
  star: <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z" />,
  chevronDown: <path d="m6 9 6 6 6-6" />,
  chevronRight: <path d="m9 6 6 6-6 6" />,
  chevronLeft: <path d="m15 6-6 6 6 6" />,
  undo: <><path d="M9 14 4 9l5-5" /><path d="M4 9h11a5 5 0 0 1 0 10h-3" /></>,
  sparkle: <path d="M12 3c.6 4.2 2.8 6.4 7 7-4.2.6-6.4 2.8-7 7-.6-4.2-2.8-6.4-7-7 4.2-.6 6.4-2.8 7-7Z" />,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
  phone: <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />,
  trash: <><path d="M4 7h16M10 11v6M14 11v6" /><path d="M6 7l1 13h10l1-13M9 7V4h6v3" /></>,
  copy: <><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></>,
  edit: <><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="m13.5 6.5 4 4" /></>,
  more: <><circle cx="5" cy="12" r="1.2" /><circle cx="12" cy="12" r="1.2" /><circle cx="19" cy="12" r="1.2" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>,
  moon: <path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5Z" />,
  refresh: <><path d="M20 11a8 8 0 0 0-14.5-4.5L4 8" /><path d="M4 4v4h4M4 13a8 8 0 0 0 14.5 4.5L20 16" /><path d="M20 20v-4h-4" /></>,
  arrowRight: <path d="M5 12h14M13 6l6 6-6 6" />,
  bell: <><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z" /><path d="M10 21h4" /></>,
  snooze: <><path d="M4 4h6l-6 7h6" /><path d="M13 13h7l-7 8h7" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
  bookmark: <path d="M6 3h12v18l-6-4-6 4z" />,
  file: <><path d="M14 3H6v18h12V7z" /><path d="M14 3v4h4M9 13h6M9 17h6" /></>,
  globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></>,
  download: <path d="M12 4v12M7 11l5 5 5-5M5 20h14" />,
  upload: <path d="M12 20V8M7 13l5-5 5 5M5 4h14" />,
  ghost: <><path d="M6 20V10a6 6 0 0 1 12 0v10l-3-2-3 2-3-2z" /><circle cx="10" cy="11" r=".6" /><circle cx="14" cy="11" r=".6" /></>,
  flame: <path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5.3 1.5 1 2.5 2 2.5-1-3 0-5.5 1-8Z" />,
  zap: <path d="M13 2 4 14h7l-1 8 9-12h-7z" />,
  link: <><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></>,
  building: <><rect x="4" y="3" width="16" height="18" rx="1.5" /><path d="M9 7h1M14 7h1M9 11h1M14 11h1M9 15h1M14 15h1M10 21v-3h4v3" /></>,
  briefcase: <><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18" /></>,
  layers: <><path d="m12 3 9 5-9 5-9-5z" /><path d="m3 13 9 5 9-5" /></>,
  home: <><path d="m3 11 9-7 9 7" /><path d="M5 10v10h14V10M10 20v-5h4v5" /></>,
  plane: <path d="M10 14 3 11l1.5-1.5 7 1.5 4.5-5c1-1 2.5-1.5 3.5-.5s.5 2.5-.5 3.5l-5 4.5 1.5 7L14 21l-3-7-3 3v3l-1.5 1L5 18.5 2 17l1-1.5h3z" />,
  language: <><path d="M4 5h8M8 3v2M6 5c0 4 2.5 7 6 8M10 5c-.5 3-3 6.5-6 8" /><path d="m13 21 4-9 4 9M14.5 18h5" /></>,
  sort: <><path d="M7 4v16M3 16l4 4 4-4" /><path d="M14 6h7M14 11h5M14 16h3" /></>,
  filter: <path d="M3 5h18l-7 8v6l-4 2v-8z" />,
  rocket: <><path d="M5 15c-1.5 1.3-2 4-2 6 2 0 4.7-.5 6-2M9 15l-3-3c1-3 3.5-6.5 7-8.5 2-1.1 4.5-1.5 8-1.5 0 3.5-.4 6-1.5 8-2 3.5-5.5 6-8.5 7z" /><circle cx="15" cy="9" r="1.6" /></>,
  graduation: <><path d="m2 9 10-5 10 5-10 5z" /><path d="M6 11v5c2 2 10 2 12 0v-5M22 9v6" /></>,
};
export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 18, className = "", strokeWidth = 1.8 }: { name: IconName; size?: number; className?: string; strokeWidth?: number }) {
  return <svg className={`icon ${className}`} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{PATHS[name]}</svg>;
}

/* ---------- small display pieces ---------- */

export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  return <span className="avatar" style={{ "--hue": hueOf(name || "?"), width: size, height: size, fontSize: size * 0.38 } as CSSProperties} aria-hidden="true">{initialsOf(name)}</span>;
}

export function StageChip({ status, size = "md" }: { status: string; size?: "sm" | "md" }) {
  return <span className={`stage-chip ${size}`} data-tone={toneOf(status)}><i />{stageLabel(status)}</span>;
}

/** Fit score as a small ring; colour by band. */
export function FitRing({ score, size = 34 }: { score: number | null; size?: number }) {
  if (score === null || score === undefined) return <span className="fit-ring empty" style={{ width: size, height: size }} title="No job description to score">–</span>;
  const band = score >= 75 ? "high" : score >= 55 ? "mid" : "low";
  const radius = 15.5;
  const circumference = 2 * Math.PI * radius;
  return <span className="fit-ring" data-band={band} style={{ width: size, height: size }} title={`Fit ${score}/100`}>
    <svg viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r={radius} className="track" /><circle cx="18" cy="18" r={radius} className="value" strokeDasharray={`${(score / 100) * circumference} ${circumference}`} /></svg>
    <b style={{ fontSize: size * 0.34 }}>{score}</b>
  </span>;
}

export function Flag({ country }: { country: string }) {
  const flag = flagOf(country);
  return flag ? <span className="flag" title={country} aria-label={country}>{flag}</span> : null;
}

export function Kbd({ children }: { children: ReactNode }) { return <kbd className="kbd">{children}</kbd>; }

export function Empty({ icon, title, children, action }: { icon: IconName; title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="empty"><span className="empty-icon"><Icon name={icon} size={22} /></span><h3>{title}</h3>{children && <p>{children}</p>}{action}</div>;
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; label: ReactNode; count?: number }[]; onChange: (value: T) => void; label: string }) {
  return <div className="segmented" role="tablist" aria-label={label}>{options.map((option) => <button key={option.id} type="button" role="tab" aria-selected={value === option.id} className={value === option.id ? "on" : ""} onClick={() => onChange(option.id)}>{option.label}{option.count !== undefined && <span className="count">{option.count}</span>}</button>)}</div>;
}

/* ---------- side sheet (drawer) ---------- */

export function Sheet({ title, subtitle, onClose, children, footer, width = 560 }: { title: ReactNode; subtitle?: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; width?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") { event.stopPropagation(); onClose(); } };
    window.addEventListener("keydown", onKey, true);
    document.body.classList.add("sheet-open");
    const first = ref.current?.querySelector<HTMLElement>(".sheet-body textarea, .sheet-body input, .sheet-body select") || ref.current?.querySelector<HTMLElement>("button");
    first?.focus();
    return () => { window.removeEventListener("keydown", onKey, true); document.body.classList.remove("sheet-open"); previous?.focus?.(); };
  }, [onClose]);
  return <div className="sheet-layer" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="sheet" ref={ref} role="dialog" aria-modal="true" aria-label={typeof title === "string" ? title : undefined} style={{ "--sheet-width": `${width}px` } as CSSProperties}>
      <header className="sheet-head"><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div><button className="icon-btn" type="button" onClick={onClose} aria-label="Close"><Icon name="x" /></button></header>
      <div className="sheet-body">{children}</div>
      {footer && <footer className="sheet-foot">{footer}</footer>}
    </div>
  </div>;
}

/* ---------- popover menu ---------- */

export function Menu({ trigger, children, align = "end", label }: { trigger: (open: boolean) => ReactNode; children: (close: () => void) => ReactNode; align?: "start" | "end"; label: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => { if (!ref.current?.contains(event.target as Node)) setOpen(false); };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") { event.stopPropagation(); setOpen(false); } };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey, true);
    return () => { document.removeEventListener("mousedown", onDown); window.removeEventListener("keydown", onKey, true); };
  }, [open]);
  return <div className="menu-wrap" ref={ref}>
    <span onClick={() => setOpen((value) => !value)}>{trigger(open)}</span>
    {open && <div className={`menu ${align}`} role="menu" aria-label={label}>{children(() => setOpen(false))}</div>}
  </div>;
}

/* ---------- toasts with undo ---------- */

type Toast = { id: number; message: string; undo?: () => void | Promise<void> };
const ToastContext = createContext<(message: string, undo?: () => void | Promise<void>) => void>(() => undefined);
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const dismiss = useCallback((id: number) => setToasts((current) => current.filter((toast) => toast.id !== id)), []);
  const push = useCallback((message: string, undo?: () => void | Promise<void>) => {
    const id = Date.now() + Math.random();
    setToasts((current) => [...current.slice(-2), { id, message, undo }]);
    window.setTimeout(() => dismiss(id), undo ? 6500 : 3800);
  }, [dismiss]);
  return <ToastContext.Provider value={push}>
    {children}
    <div className="toasts" role="status" aria-live="polite">{toasts.map((toast) => <div className="toast" key={toast.id}>
      <span>{toast.message}</span>
      {toast.undo && <button type="button" onClick={() => { void toast.undo?.(); dismiss(toast.id); }}><Icon name="undo" size={15} />Undo</button>}
    </div>)}</div>
  </ToastContext.Provider>;
}

/* ---------- keyboard shortcuts (ignored while typing) ---------- */

export function isTyping(event: KeyboardEvent) {
  const target = event.target as HTMLElement | null;
  return Boolean(target && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable));
}

export function useHotkeys(map: Record<string, (event: KeyboardEvent) => void>, enabled = true) {
  const ref = useRef(map);
  useEffect(() => { ref.current = map; });
  useEffect(() => {
    if (!enabled) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || isTyping(event) || document.body.classList.contains("sheet-open") || document.body.classList.contains("palette-open")) return;
      const handler = ref.current[event.key] || ref.current[event.key.toLowerCase()];
      if (handler) { event.preventDefault(); handler(event); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled]);
}

/* ---------- a short burst of confetti for real milestones (interview, offer) ---------- */

export function Confetti({ onDone }: { onDone: () => void }) {
  useEffect(() => { const timer = window.setTimeout(onDone, 2600); return () => window.clearTimeout(timer); }, [onDone]);
  const pieces = useMemo(() => Array.from({ length: 70 }, (_, index) => ({ x: (index * 37) % 100, delay: (index % 10) * 0.05, hue: (index * 47) % 360, spin: (index * 73) % 360, drift: ((index * 29) % 60) - 30 })), []);
  return <div className="confetti" aria-hidden="true">{pieces.map((piece, index) => <i key={index} style={{ "--x": `${piece.x}%`, "--delay": `${piece.delay}s`, "--hue": piece.hue, "--spin": `${piece.spin}deg`, "--drift": `${piece.drift}px` } as CSSProperties} />)}</div>;
}

export async function copyText(value: string) {
  try { await navigator.clipboard.writeText(value); return true; } catch { return false; }
}

/* ---------- text input with a suggestion list (works the same in every browser, unlike <datalist>) ---------- */

const fold = (value: string) => value.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");

export function SuggestInput({ value, onChange, onPick, options, placeholder, required, ariaLabel, max = 8 }: {
  value: string; onChange: (value: string) => void; onPick?: (value: string) => void; options: string[]; placeholder?: string; required?: boolean; ariaLabel?: string; max?: number;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const query = fold(value.trim());
  const matches = useMemo(() => {
    const unique = [...new Set(options.filter(Boolean))];
    if (!query) return unique.slice(0, max);
    const starts = unique.filter((option) => fold(option).startsWith(query));
    const contains = unique.filter((option) => !fold(option).startsWith(query) && fold(option).includes(query));
    return [...starts, ...contains].filter((option) => fold(option) !== query).slice(0, max);
  }, [options, query, max]);
  const pick = (option: string) => { onChange(option); onPick?.(option); setOpen(false); };
  const shown = open && matches.length > 0;
  return <span className="suggest">
    <input value={value} placeholder={placeholder} required={required} aria-label={ariaLabel} autoComplete="off" role="combobox" aria-expanded={shown} aria-controls={listId} aria-autocomplete="list"
      onChange={(event) => { onChange(event.target.value); setOpen(true); setActive(0); }}
      onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 120)}
      onKeyDown={(event) => {
        if (!shown) { if (event.key === "ArrowDown") setOpen(true); return; }
        if (event.key === "ArrowDown") { event.preventDefault(); setActive((active + 1) % matches.length); }
        else if (event.key === "ArrowUp") { event.preventDefault(); setActive((active - 1 + matches.length) % matches.length); }
        else if (event.key === "Enter" || event.key === "Tab") { if (event.key === "Enter") event.preventDefault(); pick(matches[Math.min(active, matches.length - 1)]); }
        else if (event.key === "Escape") { event.stopPropagation(); setOpen(false); }
      }} />
    {shown && <ul className="suggest-menu" role="listbox" id={listId}>{matches.map((option, index) => <li key={option} role="option" aria-selected={index === active} className={index === active ? "on" : ""}
      onMouseDown={(event) => { event.preventDefault(); pick(option); }} onMouseEnter={() => setActive(index)}>{option}</li>)}</ul>}
  </span>;
}
