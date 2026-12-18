"use client";

import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import type { Application, JobLead } from "../../lib/types";
import { stageLabel } from "./model";
import { Avatar, FitRing, Icon, type IconName, Kbd } from "./ui";

export type Command = { id: string; group: "Actions" | "Go to" | "Applications" | "Leads"; label: string; hint?: string; icon?: IconName; visual?: ReactNode; keywords?: string; run: () => void };

const matches = (query: string, text: string) => query.toLowerCase().split(/\s+/).filter(Boolean).every((word) => text.toLowerCase().includes(word));

export default function CommandPalette({ commands, applications, leads, onOpenApplication, onOpenLead, onClose }: { commands: Command[]; applications: Application[]; leads: JobLead[]; onOpenApplication: (application: Application) => void; onOpenLead: (lead: JobLead) => void; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    document.body.classList.add("palette-open");
    return () => document.body.classList.remove("palette-open");
  }, []);

  const items = useMemo(() => {
    const trimmed = query.trim();
    const base = commands.filter((command) => !trimmed || matches(trimmed, `${command.label} ${command.keywords || ""}`));
    if (!trimmed) return base;
    const apps: Command[] = applications.filter((application) => matches(trimmed, `${application.company} ${application.position} ${application.city} ${application.country} ${application.status}`)).slice(0, 8).map((application) => ({
      id: `app-${application.id}`, group: "Applications", label: `${application.company} — ${application.position}`, hint: `${stageLabel(application.status)}${application.city ? ` · ${application.city}` : ""}`, visual: <Avatar name={application.company} size={22} />, run: () => onOpenApplication(application),
    }));
    const found: Command[] = leads.filter((lead) => lead.state === "new" || lead.state === "saved").filter((lead) => matches(trimmed, `${lead.company} ${lead.title} ${lead.location}`)).slice(0, 6).map((lead) => ({
      id: `lead-${lead.id}`, group: "Leads", label: `${lead.title}`, hint: `${lead.company} · ${lead.location.split(/[;,]/)[0]}`, visual: <FitRing score={lead.fitScore} size={22} />, run: () => onOpenLead(lead),
    }));
    return [...apps, ...base, ...found];
  }, [query, commands, applications, leads, onOpenApplication, onOpenLead]);

  const active = Math.min(index, Math.max(items.length - 1, 0));
  useEffect(() => { listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" }); }, [active]);

  function choose(item?: Command) { if (!item) return; onClose(); item.run(); }
  return <div className="palette-layer" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="palette" role="dialog" aria-modal="true" aria-label="Command palette">
      <div className="palette-input"><Icon name="search" />
        <input autoFocus value={query} placeholder="Search applications, leads, or type a command…" aria-label="Search or run a command"
          onChange={(event) => { setQuery(event.target.value); setIndex(0); }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") { event.preventDefault(); setIndex(Math.min(active + 1, items.length - 1)); }
            else if (event.key === "ArrowUp") { event.preventDefault(); setIndex(Math.max(active - 1, 0)); }
            else if (event.key === "Enter") { event.preventDefault(); choose(items[active]); }
            else if (event.key === "Escape") { event.preventDefault(); onClose(); }
          }} />
        <Kbd>esc</Kbd>
      </div>
      <ul className="palette-list" ref={listRef} role="listbox">
        {items.map((item, position) => {
          const header = item.group !== items[position - 1]?.group ? item.group : "";
          return <li key={item.id}>
            {header && <p className="palette-group">{header}</p>}
            <button type="button" data-index={position} role="option" aria-selected={position === active} className={position === active ? "on" : ""} onMouseMove={() => setIndex(position)} onClick={() => choose(item)}>
              <span className="palette-visual">{item.visual || (item.icon && <Icon name={item.icon} size={16} />)}</span>
              <span className="palette-label">{item.label}</span>
              {item.hint && <span className="palette-hint">{item.hint}</span>}
            </button>
          </li>;
        })}
        {!items.length && <li className="palette-empty">Nothing matches “{query}”.</li>}
      </ul>
      <footer className="palette-foot"><span><Kbd>↑</Kbd><Kbd>↓</Kbd> move</span><span><Kbd>↵</Kbd> open</span><span><Kbd>N</Kbd> new application anywhere</span></footer>
    </div>
  </div>;
}
