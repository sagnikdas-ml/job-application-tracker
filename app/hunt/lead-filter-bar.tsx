"use client";

import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { EMPTY_FILTERS, filterLeads, groupOf, type LeadFilters, ROLE_TYPES, SENIORITY } from "../../lib/lead-filters";
import type { JobLead } from "../../lib/types";
import { Flag, Icon, type IconName } from "./ui";

type Option = { value: string; label: string; icon?: ReactNode };
type Facet = { key: "group" | "company" | "country" | "role" | "seniority" | "workMode" | "posted"; icon: IconName; name: string; options: Option[]; searchable?: boolean };

const WORK_MODES: Option[] = [{ value: "remote", label: "Remote" }, { value: "hybrid", label: "Hybrid" }, { value: "onsite", label: "On-site" }];
const POSTED: Option[] = [{ value: "1", label: "24 hours" }, { value: "7", label: "7 days" }, { value: "30", label: "30 days" }];

/** One filter as a pill: icon + current value. Clicking opens a menu of options, each with how many leads it would show. */
function FacetPill({ facet, filters, all, onChange }: { facet: Facet; filters: LeadFilters; all: JobLead[]; onChange: (patch: Partial<LeadFilters>) => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const value = filters[facet.key];
  const selected = facet.options.find((option) => option.value === value);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !ref.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, [open]);

  // Faceted counts: what each option would show with every other filter kept.
  const counts = useMemo(() => {
    if (!open) return new Map<string, number>();
    const base = filterLeads(all, { ...filters, [facet.key]: "" });
    return new Map(facet.options.map((option) => [option.value, filterLeads(base, { ...EMPTY_FILTERS, [facet.key]: option.value }).length]));
  }, [open, all, filters, facet]);

  const shown = facet.options.filter((option) => option.label.toLowerCase().includes(query.trim().toLowerCase()));
  const pick = (next: string) => { onChange({ [facet.key]: next, ...(facet.key === "group" ? { company: "" } : {}) }); setOpen(false); setQuery(""); };

  return <div className="facet" ref={ref}>
    <button type="button" className={`facet-pill ${selected ? "on" : ""}`} onClick={() => setOpen(!open)} aria-expanded={open} title={facet.name}>
      <Icon name={facet.icon} size={14} />
      <span>{selected ? selected.label : facet.name}</span>
      {selected
        ? <i role="button" aria-label={`Clear ${facet.name}`} onClick={(event) => { event.stopPropagation(); pick(""); }}><Icon name="x" size={12} /></i>
        : <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>}
    </button>
    {open && <div className="facet-menu" role="listbox" aria-label={facet.name}>
      {facet.searchable && <input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder={`Find ${facet.name.toLowerCase()}…`} aria-label={`Find ${facet.name}`} />}
      <div className="facet-options">
        {shown.map((option) => {
          const count = counts.get(option.value) ?? 0;
          return <button key={option.value} type="button" role="option" aria-selected={value === option.value} className={`facet-option ${value === option.value ? "on" : ""}`} disabled={!count && value !== option.value} onClick={() => pick(value === option.value ? "" : option.value)}>
            {option.icon}<span>{option.label}</span><em>{count}</em>
          </button>;
        })}
        {!shown.length && <p className="muted">No matches</p>}
      </div>
    </div>}
  </div>;
}

function IconToggle({ on, icon, label, onClick }: { on: boolean; icon: IconName; label: string; onClick: () => void }) {
  return <button type="button" className={`icon-toggle ${on ? "on" : ""}`} aria-pressed={on} title={label} aria-label={label} onClick={onClick}><Icon name={icon} size={15} /><s aria-hidden="true" /></button>;
}

export function LeadFilterBar({ all, shown, filters, onChange }: { all: JobLead[]; shown: number; filters: LeadFilters; onChange: (patch: Partial<LeadFilters>) => void }) {
  const facets = useMemo<Facet[]>(() => {
    const distinct = (values: string[]) => [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b));
    return [
      { key: "group", icon: "building", name: "Type", options: distinct(all.map(groupOf)).map((group) => ({ value: group, label: group })) },
      { key: "company", icon: "briefcase", name: "Company", searchable: true, options: distinct(all.filter((lead) => !filters.group || groupOf(lead) === filters.group).map((lead) => lead.company)).map((company) => ({ value: company, label: company })) },
      { key: "country", icon: "globe", name: "Country", options: distinct(all.map((lead) => lead.country)).map((country) => ({ value: country, label: country, icon: <Flag country={country} /> })) },
      { key: "role", icon: "zap", name: "Role", options: ROLE_TYPES.map((role) => ({ value: role.id, label: role.label })) },
      { key: "seniority", icon: "layers", name: "Level", options: SENIORITY.map((level) => ({ value: level.id, label: level.label })) },
      { key: "workMode", icon: "home", name: "Mode", options: WORK_MODES },
      { key: "posted", icon: "clock", name: "Posted", options: POSTED },
    ];
  }, [all, filters.group]);
  const active = Boolean(facets.some((facet) => filters[facet.key]) || filters.hideLanguage || filters.hideNoVisa || filters.query || filters.minFit);

  return <div className="filter-bar">
    {facets.map((facet) => <FacetPill key={facet.key} facet={facet} filters={filters} all={all} onChange={onChange} />)}
    <span className="filter-divider" aria-hidden="true" />
    <IconToggle on={filters.hideLanguage} icon="language" label={filters.hideLanguage ? "Showing only roles without a German/Dutch requirement" : "Hide roles that require German or Dutch"} onClick={() => onChange({ hideLanguage: !filters.hideLanguage })} />
    <IconToggle on={filters.hideNoVisa} icon="plane" label={filters.hideNoVisa ? "Hiding roles that say no visa sponsorship" : "Hide roles that say no visa sponsorship"} onClick={() => onChange({ hideNoVisa: !filters.hideNoVisa })} />
    <span className="filter-count" title={`${shown} of ${all.length} leads shown`}><b>{shown}</b>/{all.length}</span>
    {active && <button type="button" className="icon-btn tiny" title="Clear all filters" aria-label="Clear all filters" onClick={() => onChange({ ...EMPTY_FILTERS, sort: filters.sort })}><Icon name="undo" size={14} /></button>}
  </div>;
}
