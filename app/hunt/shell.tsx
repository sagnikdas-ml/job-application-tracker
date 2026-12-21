"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { computeActions } from "../../lib/actions";
import type { Application, JobLead } from "../../lib/types";
import AddSheet, { type Draft } from "./add-sheet";
import { appMetaMap, tierOf } from "../../lib/shortlist";
import CommandPalette, { type Command } from "./command";
import { type Route, type Space, type Workspace, WorkspaceContext } from "./context";
import Discover from "./discover";
import { fundingDetails } from "../../lib/funding";
import Funding from "./funding";
import { PHD_SECTION_ENABLED } from "../../lib/phd";
import Phd from "./phd";
import Focus from "./focus";
import { Wordmark } from "./login";
import { isTerminal, stageIndex, stageLabel } from "./model";
import Pipeline from "./pipeline";
import Progress from "./progress";
import { useRadar } from "./radar";
import Settings, { downloadCsv } from "./settings";
import { clearCache, useHunt } from "./store";
import { Confetti, Icon, type IconName, Kbd, isTyping, useToast } from "./ui";

const SPACES: { id: Space; label: string; icon: IconName; hint: string }[] = [
  { id: "focus", label: "Focus", icon: "focus", hint: "What needs you today" },
  { id: "pipeline", label: "Pipeline", icon: "pipeline", hint: "Every application" },
  { id: "discover", label: "Discover", icon: "discover", hint: "New roles to triage" },
  ...(PHD_SECTION_ENABLED ? [{ id: "phd" as Space, label: "PhD", icon: "graduation" as IconName, hint: "PhD positions" }] : []),
  { id: "funding", label: "Funding", icon: "rocket", hint: "German startups that just raised money" },
  { id: "progress", label: "Progress", icon: "progress", hint: "What's working" },
];
const ALL_SPACES: Space[] = ["focus", "pipeline", "discover", "phd", "funding", "progress", "settings"];

function parseRoute(hash: string): Route {
  const [space = "focus", ...rest] = hash.replace(/^#\/?/, "").split("/");
  return ALL_SPACES.includes(space as Space) ? { space: space as Space, sub: decodeURIComponent(rest.join("/")) } : { space: "focus", sub: "" };
}

type Theme = "system" | "light" | "dark";
function applyTheme(theme: Theme) {
  const dark = theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}

type SheetState = { kind: "add"; prefill: Draft; lead?: JobLead } | { kind: "edit"; application: Application } | null;

export default function Shell({ onLock }: { onLock: () => void }) {
  const notify = useToast();
  const hunt = useHunt(notify);
  const radar = useRadar(notify, hunt.mode === "live");
  const [route, setRoute] = useState<Route>(() => (typeof window === "undefined" ? { space: "focus", sub: "" } : parseRoute(window.location.hash)));
  const [sheet, setSheet] = useState<SheetState>(null);
  const [palette, setPalette] = useState(false);
  const [celebrate, setCelebrate] = useState(0);
  const [theme, setThemeState] = useState<Theme>(() => (typeof window === "undefined" ? "system" : (localStorage.getItem("hunt-theme") as Theme) || "system"));

  useEffect(() => {
    const onHash = () => setRoute(parseRoute(window.location.hash));
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    applyTheme(theme);
    if (theme !== "system") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyTheme("system");
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [theme]);
  const setTheme = useCallback((next: Theme) => { localStorage.setItem("hunt-theme", next); setThemeState(next); }, []);

  const navigate = useCallback((space: Space, sub = "") => {
    const hash = `#/${space}${sub ? `/${encodeURIComponent(sub)}` : ""}`;
    if (window.location.hash !== hash) window.location.hash = hash;
    else setRoute(parseRoute(hash));
    if (!sub) window.scrollTo({ top: 0 });
  }, []);

  const openApplication = useCallback((id: string, tab?: string) => navigate("pipeline", tab ? `${id}:${tab}` : id), [navigate]);
  const openAdd = useCallback((prefill: Draft = {}) => setSheet({ kind: "add", prefill }), []);
  const openEdit = useCallback((application: Application) => setSheet({ kind: "edit", application }), []);

  const setStatus = useCallback(async (application: Application, status: string) => {
    if (status === application.status) return;
    const saved = await hunt.update(application.id, { status }, `${application.company} → ${stageLabel(status)}`, true);
    const milestone = status === "Selected" || (["Interview", "Offer"].includes(status) && stageIndex(status) > stageIndex(application.status));
    if (saved && milestone) setCelebrate(Date.now());
  }, [hunt]);

  const trackLead = useCallback((lead: JobLead) => {
    const city = lead.location.split(/[;,]/)[0].replace(/\s*\(.*\)$/, "").trim();
    setSheet({ kind: "add", lead, prefill: { company: lead.company, position: lead.title, city, country: lead.country, jobUrl: lead.url, source: "Job radar", fitScore: lead.fitScore, languageRequirement: lead.languageSignal || "Unknown", visaSponsorship: lead.visaSignal || "Unknown" } });
  }, []);

  async function save(payload: Record<string, unknown>) {
    if (!sheet) return false;
    if (sheet.kind === "edit") return Boolean(await hunt.update(sheet.application.id, payload, "Saved"));
    try {
      const created = await hunt.create(payload);
      if (sheet.lead) {
        await radar.setLead(sheet.lead, "applied", undefined, created.id);
        // Keep the shortlist tier and the posting date with the application (settings.appMeta: no schema change).
        const stored = hunt.settings.leadTiers;
        const { tier } = tierOf(sheet.lead, stored && typeof stored === "object" ? stored as Record<string, string> : {});
        const meta = appMetaMap(hunt.settings.appMeta);
        void hunt.saveSettings({ appMeta: { ...meta, [created.id]: { tier, qualified: tier !== "C", postedAt: sheet.lead.postedAt || sheet.lead.firstSeenAt, leadId: sheet.lead.id } } });
      }
      notify(`Added ${created.company}. Good luck!`);
      if (route.space === "pipeline") openApplication(created.id);
      return true;
    } catch (error) { notify(error instanceof Error ? error.message : "Couldn't save it"); return false; }
  }

  const lock = useCallback(async () => {
    await fetch("/api/auth", { method: "DELETE" }).catch(() => undefined);
    clearCache();
    onLock();
  }, [onLock]);

  useEffect(() => {
    const onLocked = () => onLock();
    window.addEventListener("hunt:locked", onLocked);
    return () => window.removeEventListener("hunt:locked", onLocked);
  }, [onLock]);

  // Global shortcuts: ⌘K / Ctrl+K or "/" for the palette, N for a new application.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") { event.preventDefault(); setPalette((open) => !open); return; }
      if (event.metaKey || event.ctrlKey || event.altKey || isTyping(event) || sheet || palette) return;
      if (event.key === "/") { event.preventDefault(); setPalette(true); }
      else if (event.key.toLowerCase() === "n") { event.preventDefault(); openAdd(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheet, palette, openAdd]);

  const actions = useMemo(() => computeActions(hunt.applications), [hunt.applications]);
  const freshLeads = useMemo(() => (radar.state?.leads || []).filter((lead) => lead.state === "new" && lead.fitScore >= (radar.state?.settings.minScore ?? 0)).length, [radar.state]);
  const freshPhd = useMemo(() => (radar.state?.phdLeads || []).filter((lead) => lead.state === "new" && lead.fitScore >= (radar.state?.phd.minScore ?? 0)).length, [radar.state]);
  const counts: Partial<Record<Space, number>> = { focus: actions.length, discover: freshLeads, phd: freshPhd, funding: (radar.state?.fundingLeads || []).filter((lead) => lead.state === "new" && (!radar.state?.funding.aiOnly || fundingDetails(lead.snippet).ai)).length, pipeline: hunt.applications.filter((application) => !isTerminal(application.status)).length };
  const senderName = (Array.isArray(hunt.settings.formDetails) ? (hunt.settings.formDetails as { label: string; value: string }[]).find((detail) => /full name/i.test(detail.label))?.value : "") || "Sagnik Das";

  const commands: Command[] = useMemo(() => [
    { id: "add", group: "Actions", label: "Add an application", icon: "plus", hint: "N", keywords: "new create", run: () => openAdd() },
    { id: "scan", group: "Actions", label: radar.scanning ? "Scanning job boards…" : "Scan job boards for new roles", icon: "refresh", keywords: "radar search jobs", run: () => void radar.scan() },
    { id: "csv", group: "Actions", label: "Export applications as CSV", icon: "download", keywords: "download spreadsheet", run: () => downloadCsv(hunt.applications) },
    { id: "theme", group: "Actions", label: `Switch to ${document.documentElement.dataset.theme === "dark" ? "light" : "dark"} mode`, icon: document.documentElement.dataset.theme === "dark" ? "sun" : "moon", keywords: "theme appearance", run: () => setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark") },
    { id: "lock", group: "Actions", label: "Lock", icon: "lock", keywords: "logout sign out", run: () => void lock() },
    ...SPACES.map((space): Command => ({ id: `go-${space.id}`, group: "Go to", label: space.label, hint: space.hint, icon: space.icon, run: () => navigate(space.id) })),
    { id: "go-answers", group: "Go to", label: "Form answers", hint: "Copy your details into forms", icon: "copy", run: () => navigate("settings", "answers") },
    { id: "go-companies", group: "Go to", label: "Companies to explore", hint: "Discover", icon: "globe", run: () => navigate("discover", "companies") },
    { id: "go-sources", group: "Go to", label: "Job boards & radar filters", hint: "Discover", icon: "settings", run: () => navigate("discover", "sources") },
    { id: "go-data", group: "Go to", label: "Import, backup & export", hint: "Settings", icon: "upload", run: () => navigate("settings", "data") },
  ], [hunt.applications, navigate, openAdd, radar, setTheme, lock]);

  const workspace: Workspace = { hunt, radar, notify, route, navigate, openApplication, openAdd, openEdit, setStatus, trackLead, senderName };
  const syncText = hunt.mode === "live" ? "Synced" : hunt.mode === "cached" ? "Offline copy" : hunt.mode === "demo" ? "Preview data" : "Loading…";

  return <WorkspaceContext.Provider value={workspace}>
    <div className="app" data-space={route.space}>
      <aside className="rail">
        <div className="rail-top"><Wordmark /><span className={`sync-dot ${hunt.mode}`} title={syncText} /></div>
        <button type="button" className="search-trigger" onClick={() => setPalette(true)}><Icon name="search" size={16} /><span>Search or jump…</span><Kbd>⌘K</Kbd></button>
        <button type="button" className="btn primary block" onClick={() => openAdd()}><Icon name="plus" size={17} />Add application<Kbd>N</Kbd></button>
        <nav aria-label="Spaces">{SPACES.map((space) => <a key={space.id} href={`#/${space.id}`} className={route.space === space.id ? "on" : ""} aria-current={route.space === space.id ? "page" : undefined}>
          <Icon name={space.icon} /><span>{space.label}</span>{counts[space.id] ? <b>{counts[space.id]}</b> : null}
        </a>)}</nav>
        <div className="rail-foot">
          {radar.scanning && <p className="scan-note"><Icon name="refresh" size={14} className="spin" />Scanning {radar.scanning}</p>}
          <a href="#/settings" className={route.space === "settings" ? "on" : ""}><Icon name="settings" /><span>Settings</span></a>
          <div className="rail-row">
            <button type="button" className="icon-btn" onClick={() => setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark")} aria-label="Toggle dark mode" title="Toggle dark mode"><Icon name="moon" size={17} /></button>
            <button type="button" className="icon-btn" onClick={() => void lock()} aria-label="Lock" title="Lock"><Icon name="lock" size={17} /></button>
            <span className="sync-text">{syncText}</span>
          </div>
        </div>
      </aside>

      <header className="topbar-mobile"><Wordmark /><div><button type="button" className="icon-btn" onClick={() => setPalette(true)} aria-label="Search"><Icon name="search" /></button><a className="icon-btn" href="#/settings" aria-label="Settings"><Icon name="settings" /></a></div></header>

      <main className="main" id="main">
        {hunt.mode === "demo" && <div className="banner"><Icon name="bell" size={16} />Can&apos;t reach the database, so you&apos;re looking at sample data. Changes won&apos;t be saved.</div>}
        {hunt.mode === "loading" ? <div className="loading"><span /><span /><span /></div>
          : route.space === "focus" ? <Focus actions={actions} />
            : route.space === "pipeline" ? <Pipeline />
              : route.space === "discover" ? <Discover />
              : route.space === "phd" && PHD_SECTION_ENABLED ? <Phd />
              : route.space === "phd" ? <Discover />
              : route.space === "funding" ? <Funding />
                : route.space === "progress" ? <Progress />
                  : <Settings theme={theme} setTheme={setTheme} onLock={() => void lock()} />}
      </main>

      <nav className="tabbar" aria-label="Spaces">
        {SPACES.slice(0, 2).map((space) => <a key={space.id} href={`#/${space.id}`} className={route.space === space.id ? "on" : ""}><Icon name={space.icon} /><span>{space.label}</span>{counts[space.id] && space.id === "focus" ? <b>{counts[space.id]}</b> : null}</a>)}
        <button type="button" className="tab-add" onClick={() => openAdd()} aria-label="Add application"><Icon name="plus" size={22} /></button>
        {SPACES.slice(2).map((space) => <a key={space.id} href={`#/${space.id}`} className={route.space === space.id ? "on" : ""}><Icon name={space.icon} /><span>{space.label}</span>{counts[space.id] && space.id === "discover" ? <b>{counts[space.id]}</b> : null}</a>)}
      </nav>
    </div>

    {sheet && <AddSheet key={sheet.kind === "edit" ? sheet.application.id : "new"} application={sheet.kind === "edit" ? sheet.application : null} prefill={sheet.kind === "add" ? sheet.prefill : undefined} applications={hunt.applications} onClose={() => setSheet(null)} onSave={save} />}
    {palette && <CommandPalette commands={commands} applications={hunt.applications} leads={radar.state?.leads || []} onClose={() => setPalette(false)} onOpenApplication={(application) => openApplication(application.id)} onOpenLead={() => navigate("discover")} />}
    {celebrate > 0 && <Confetti key={celebrate} onDone={() => setCelebrate(0)} />}
  </WorkspaceContext.Provider>;
}
