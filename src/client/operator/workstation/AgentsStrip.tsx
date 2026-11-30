import { useState } from "react";
import { useI18n } from "../../i18n";
import { Icon } from "../icons";
import type { CallView } from "../shift/callView";
import { useHealth } from "../shift/health";
import { languageCode } from "../shift/model";
import { percent } from "../ui/format";
import { translationTarget } from "./callPresentation";

type Tone = "ok" | "idle" | "warn" | "bad";
interface AgentRow { id: string; name: string; full: string; state: string; tone: Tone }

/** The five assistants in the operator's terms: what each is doing for this call right now, and whether it is healthy. */
export function AgentsStrip({ view }: { view?: CallView }) {
  const { t, tr, language, locale } = useI18n();
  const health = useHealth();
  const session = view?.session;
  const manual = !!view?.assistOff;
  const stopped = view?.byHand === "escalated";
  const down = health.assist === "down" || health.assist === "degraded";
  const downState = health.assist === "down" ? t("Offline") : t("Degraded");
  const source = view ? languageCode(view.call.template.language) : "";
  const translated = view ? translationTarget(view, language, tr) : undefined;
  const target = translated ? languageCode(translated) : source;

  const rows: AgentRow[] = [
    {
      id: "assist", name: t("Call Assist"), full: t("Call Assist"),
      ...(down ? { state: downState, tone: health.assist === "down" ? "bad" as const : "warn" as const }
        : !session ? { state: t("No call"), tone: "idle" as const }
          : manual ? { state: stopped ? t("Stopped") : t("Paused"), tone: "warn" as const }
            : { state: source === target ? t("Transcribing") : t("{from} → {to}", { from: source, to: target }), tone: "ok" as const })
    },
    {
      id: "triage", name: t("Triage"), full: t("Triage Guidance"),
      ...(down ? { state: downState, tone: "warn" as const }
        : view?.nextGuidance && !manual ? { state: t("Question ready"), tone: "ok" as const }
          : { state: manual ? (stopped ? t("Stopped") : t("Paused")) : t("Standing by"), tone: manual ? "warn" as const : "idle" as const })
    },
    {
      id: "location", name: t("Location"), full: t("Location Verification Agent"),
      ...(view?.verifiedLocation ? { state: t("Verified · {confidence}", { confidence: percent(view.verifiedLocation.confidence * 100, locale) }), tone: "ok" as const }
        : view?.locations.length ? { state: t("Needs verification"), tone: "warn" as const }
          : { state: t("No address"), tone: "idle" as const })
    },
    {
      id: "dispatch", name: t("Dispatch"), full: t("Dispatch Proposal"),
      ...(view?.decision === "awaiting" ? { state: t("Awaiting your decision"), tone: "ok" as const }
        : view?.decision === "approved" ? { state: t("Approved"), tone: "ok" as const }
          : view?.decision === "rejected" || view?.byHand ? { state: t("By hand"), tone: "warn" as const }
            : view?.decision === "blocked" ? { state: t("Blocked"), tone: "warn" as const }
              : { state: t("Standing by"), tone: "idle" as const })
    },
    {
      id: "record", name: t("Record"), full: t("Incident Record"),
      ...(view?.record ? { state: view.record.status === "approved" ? t("Approved") : t("Draft · {completeness}", { completeness: percent(view.record.completeness, locale) }), tone: "ok" as const }
        : { state: t("Standing by"), tone: "idle" as const })
    }
  ];
  const attention = rows.filter(row => row.tone === "warn" || row.tone === "bad").length;
  // Collapsed, it is one line: the details are there for whoever wants to see what each assistant is doing.
  const [open, setOpen] = useState(false);

  return (
    <section className="op-panel op-agents" aria-labelledby="op-agents-h">
      <header className="op-panel-h">
        <h2 id="op-agents-h"><Icon name="sparkles" size={16} />{t("AI assist")}</h2>
        <span className="op-sub op-push">
          <i className={`op-dot sm ${attention ? "warn" : ""}`} />
          {attention === 1 ? t("1 needs attention") : attention ? t("{count} need attention", { count: attention }) : t("All healthy")}
        </span>
        <button type="button" className="op-icon-btn sm" aria-expanded={open} aria-controls="op-a-list" aria-label={open ? t("Hide the assistants") : t("Show the assistants")} onClick={() => setOpen(value => !value)}>
          <Icon name={open ? "chevron-up" : "chevron-down"} size={14} />
        </button>
      </header>
      {open && (
        <ul id="op-a-list" className="op-a-list">
          {rows.map(row => (
            <li key={row.id}>
              <i className={`op-dot sm ${row.tone === "ok" ? "" : row.tone === "warn" ? "warn" : row.tone === "bad" ? "bad" : "hollow"}`} aria-hidden="true" />
              <span className="op-a-name" title={row.full}>{row.name}</span>
              <span className="op-a-state" title={row.state}>{row.state}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
