"use client";

import { useState } from "react";
import { ACTIVE_STATUSES, isTerminal, type Application } from "../../lib/types";
import { coldnessOf, daysSince, ScoreBadge, statusKey } from "./shared";

/** Kanban view of active applications. Drag a card (or use its menu) to change status. */
export default function PipelineBoard({ applications, onStatus, onView }: { applications: Application[]; onStatus: (id: string, status: string) => void; onView: (application: Application) => void }) {
  const [dragging, setDragging] = useState("");
  const [over, setOver] = useState("");
  const columns = [...ACTIVE_STATUSES, "Closed"];
  const byColumn = (column: string) => applications.filter((application) => column === "Closed" ? isTerminal(application.status) : application.status === column)
    .sort((a, b) => a.priority - b.priority || b.appliedAt.localeCompare(a.appliedAt));

  return <div className="pipeline-board" aria-label="Pipeline board">
    {columns.map((column) => {
      const cards = byColumn(column);
      const closed = column === "Closed";
      return <section key={column} className={`board-column ${over === column ? "drop-target" : ""}`} data-status={statusKey(column)}
        onDragOver={(event) => { if (!closed && dragging) { event.preventDefault(); setOver(column); } }}
        onDragLeave={() => setOver("")}
        onDrop={(event) => { event.preventDefault(); setOver(""); if (!closed && dragging) onStatus(dragging, column); setDragging(""); }}>
        <header><strong>{column}</strong><span>{cards.length}</span></header>
        <div className="board-cards">
          {(closed ? cards.slice(0, 12) : cards).map((application) => {
            const coldness = coldnessOf(application);
            return <article key={application.id} className="board-card" draggable={!closed} onDragStart={() => setDragging(application.id)} onDragEnd={() => { setDragging(""); setOver(""); }} data-priority={application.priority}>
              <button type="button" className="board-card-open" onClick={() => onView(application)}>
                <span className="board-card-company">{application.priority === 1 && <b aria-label="Priority">★ </b>}{application.company}</span>
                <span className="board-card-role">{application.position}</span>
              </button>
              <div className="board-card-meta">
                <small>{application.city || "—"} · {daysSince(application.appliedAt)}d</small>
                <ScoreBadge score={application.fitScore} size="small" />
                {coldness.level !== "none" && coldness.level !== "closed" && <span className="coldness-chip" data-level={coldness.level}>{coldness.label}</span>}
                {closed && <small className="board-card-status">{application.status}</small>}
              </div>
            </article>;
          })}
          {closed && cards.length > 12 && <p className="board-more">+{cards.length - 12} more in the table</p>}
          {!cards.length && <p className="board-empty">{closed ? "Nothing closed yet" : "Drop here"}</p>}
        </div>
      </section>;
    })}
  </div>;
}
