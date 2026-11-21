import { agentById, type Span } from "../../../shared/ministry/agents/orchestrator";
import { useI18n } from "../../i18n";
import { formatMs } from "./format";

const statusLabel: Record<Span["status"], string> = { ok: "ok", blocked: "blocked", "waiting for human": "waiting for human" };

/**
 * The spans of a pipeline run on one time axis. Real code ("measured") is solid; model calls ("simulated") are hatched.
 * Measured spans last well under a millisecond, so every bar has a minimum width and carries its duration as text.
 * The human gate is an open-ended bar: it has no end, because only a human can end it.
 */
export function TraceWaterfall({ spans, revealed, totalMs, selectedId, onSelect }: {
  spans: readonly Span[];
  revealed: number;
  totalMs: number;
  selectedId: string | null;
  onSelect(id: Span["id"]): void;
}) {
  const { tr } = useI18n();
  // The axis runs a little past the end of the pipeline so that the open-ended human gate has room to show that it has no end.
  const scale = Math.max(totalMs, 0.001) * 1.18;
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  return (
    <div className="agt-wf">
      <div className="agt-wf-axis" aria-hidden="true">
        <span />
        <div>{ticks.map((tick) => <i key={tick} style={{ left: `${((tick * Math.max(totalMs, 0.001)) / scale) * 100}%` }}>{formatMs(Math.max(totalMs, 0.001) * tick)}</i>)}</div>
        <span />
      </div>
      <ol className="agt-wf-list" aria-label={tr("Pipeline spans")}>
        {spans.map((span, index) => {
          const visible = index < revealed;
          const duration = span.endMs - span.startMs;
          const open = span.status === "waiting for human";
          const left = (span.startMs / scale) * 100;
          const width = open ? 100 - left : (duration / scale) * 100;
          const agent = agentById(span.agent);
          return (
            <li key={span.id} className={`agt-wf-row ${visible ? "shown" : "pending"} ${span.status === "ok" ? "" : span.status === "blocked" ? "is-blocked" : "is-waiting"}`.trim()}>
              <button type="button" className={`agt-wf-label${selectedId === span.id ? " selected" : ""}`} disabled={!visible}
                aria-pressed={selectedId === span.id}
                aria-label={`${index + 1}. ${tr(agent.name)}, ${span.tool}, ${tr(span.kind)}, ${open ? tr("waiting for human") : formatMs(duration)}, ${tr(statusLabel[span.status])}`}
                onClick={() => onSelect(span.id)}>
                <b>{index + 1}. {tr(agent.name)}</b>
                <small>{span.tool}</small>
              </button>
              <div className="agt-wf-track">
                {visible && (
                  <>
                    <i className={`agt-bar agt-bar-${span.kind}${span.status === "blocked" ? " blocked" : ""}${open ? " waiting" : ""}`}
                      style={{ left: `${left}%`, width: `${Math.max(width, 0.4)}%` }} />
                    {(() => {
                      // Label inside a long bar, to the right of a short one that ends early, to the left of one that ends late.
                      const label = open ? tr("waiting for human…") : `${formatMs(duration)} · ${span.kind === "simulated" ? tr("SIMULATED") : tr("MEASURED")}`;
                      const end = left + Math.max(width, 0.4);
                      if (!open && width >= 38) return <span className="agt-wf-time inside" style={{ left: `${left + 1}%` }}>{label}</span>;
                      if (open || end > 55) return <span className="agt-wf-time" style={{ right: `${100 - left}%` }}>{label}</span>;
                      return <span className="agt-wf-time" style={{ left: `${end}%` }}>{label}</span>;
                    })()}
                  </>
                )}
              </div>
              <span className={`agt-wf-status agt-status-${span.status.replace(/\s+/g, "-")}`}>{visible ? tr(statusLabel[span.status]) : ""}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
