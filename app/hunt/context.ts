"use client";

import { createContext, useContext } from "react";
import type { Application, JobLead } from "../../lib/types";
import type { Draft } from "./add-sheet";
import type { Radar } from "./radar";
import type { Hunt, Notify } from "./store";

export type Space = "focus" | "pipeline" | "discover" | "phd" | "funding" | "progress" | "settings";
export type Route = { space: Space; sub: string };

export type Workspace = {
  hunt: Hunt;
  radar: Radar;
  notify: Notify;
  route: Route;
  navigate: (space: Space, sub?: string) => void;
  openApplication: (id: string, tab?: string) => void;
  openAdd: (prefill?: Draft) => void;
  openEdit: (application: Application) => void;
  setStatus: (application: Application, status: string) => Promise<void>;
  trackLead: (lead: JobLead) => void;
  senderName: string;
};

export const WorkspaceContext = createContext<Workspace | null>(null);

export function useWorkspace() {
  const value = useContext(WorkspaceContext);
  if (!value) throw new Error("useWorkspace outside the workspace");
  return value;
}
