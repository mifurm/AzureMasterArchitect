import { useState } from "react";
import { api, type AuditIntegrity } from "../../api";
import { useI18n } from "../../i18n";
import type { Actor, AuditEvent } from "../../../shared/types";
import { Icon, type IconName } from "../icons";
import type { CallView } from "../shift/callView";
import { formatTimeOfDay } from "../ui/time";
import { Radio, RadioGroup } from "../ui/RadioGroup";
import { auditActionText, auditDetailText, evidenceText, type EvidenceContext } from "./callPresentation";

type Kind = "assistant" | "policy" | "system" | "human";

const kindOf = (actor: Actor): Kind =>
  actor.endsWith("Agent") ? "assistant" : actor === "Safety Policy" ? "policy" : actor === "System" ? "system" : "human";

const kindIcon: Record<Kind, IconName> = { assistant: "sparkles", policy: "shield", system: "cpu", human: "user" };

export function Actor({ actor }: { actor: Actor }) {
  const { tr } = useI18n();
  const kind = kindOf(actor);
  return <span className={`op-au-actor ${kind}`} title={tr(actor)}><Icon name={kindIcon[kind]} size={13} /><span className="op-au-actor-name">{tr(actor)}</span></span>;
}

/** Simulator bookkeeping ("Step 3: Response proposed", "Simulation session created"): in the chain, but nothing an operator did or saw. */
export const isPlaybackStep = (event: AuditEvent): boolean =>
  event.actor === "System" && (/^Step \d+:/.test(event.action) || event.action === "Simulation session created");

/** The last few events beside the decision: what the assistant did and what the operator decided, newest first. */
export function AuditMini({ view, onOpen }: { view: CallView; onOpen(): void }) {
  const { t, tr, locale } = useI18n();
  const events = [...view.audit].reverse().filter(event => event.actor !== "System").slice(0, 8);
  return (
    <section className="op-panel op-audit-mini" aria-labelledby="op-aud-h">
      <header className="op-panel-h">
        <h2 id="op-aud-h"><Icon name="history" size={16} />{t("Audit trail")}</h2>
        <button type="button" className="op-btn ghost sm op-push" onClick={onOpen}>{t("Full log")}<Icon name="arrow-right" size={13} /></button>
      </header>
      <ul className="op-au-mini">
        {events.map(event => (
          <li key={event.id} className={event.level}>
            <time>{formatTimeOfDay(event.timestamp, locale)}</time>
            <Actor actor={event.actor} />
            <span className="op-au-act">{auditActionText(event.action, t, tr)}</span>
          </li>
        ))}
        {events.length === 0 && <li className="empty">{t("Nothing recorded yet.")}</li>}
      </ul>
    </section>
  );
}

const filters = ["all", "human", "assistant", "policy"] as const;
type Filter = (typeof filters)[number];

/** Every recorded event of the call. The chain check proves the history was not changed after the fact. */
export function AuditPanel({ view }: { view: CallView }) {
  const { t, tr, locale } = useI18n();
  const [filter, setFilter] = useState<Filter>("all");
  const [integrity, setIntegrity] = useState<AuditIntegrity | { error: string }>();
  const [checking, setChecking] = useState(false);
  const sessionId = view.session?.id;
  const hidden = view.audit.filter(isPlaybackStep).length;
  const events = [...view.audit].reverse().filter((event: AuditEvent) => !isPlaybackStep(event) && (filter === "all" || kindOf(event.actor) === filter));
  const label: Record<Filter, string> = { all: t("All"), human: t("Your decisions"), assistant: t("Assistant"), policy: t("Policy") };
  const factLabels = new Map(view.factGroups.flatMap(group => group.facts).map(item => [item.fact.key, item.fact.label]));
  // What an event cites is a line of this call or one of its address candidates more often than a named rule.
  const evidence: EvidenceContext = {
    transcript: view.transcript,
    locations: view.locations,
    words: {
      transcriptAt: time => t("Transcript at {time}", { time }),
      entryAt: time => t("Your entry at {time}", { time }),
      candidate: letter => `${t("Address candidate")} ${letter}`
    }
  };

  const verify = async () => {
    if (!sessionId) return;
    setChecking(true);
    try {
      setIntegrity(await api.verifyAudit(sessionId));
    } catch (caught) {
      setIntegrity({ error: caught instanceof Error ? caught.message : "The audit chain could not be checked." });
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="op-audit">
      <div className="op-aud-bar">
        <RadioGroup label={t("Filter the audit trail")}>
          {filters.map(item => <Radio key={item} checked={filter === item} onSelect={() => setFilter(item)}>{label[item]}</Radio>)}
        </RadioGroup>
        <span className="op-grow" />
        <button type="button" className="op-btn sm" disabled={checking || !sessionId} onClick={() => void verify()}>
          <Icon name="shield-check" size={14} />{t("Verify integrity")}
        </button>
      </div>
      {/* The region is on the page before the result arrives, so what fills it in is announced. */}
      <div role="status" className="op-aud-live">
        {integrity && (
          <p className={`op-aud-integrity ${"error" in integrity ? "bad" : integrity.verified ? "ok" : "bad"}`}>
            {"error" in integrity
              ? <><Icon name="alert" size={14} />{tr(integrity.error)}</>
              : integrity.verified
                ? <><Icon name="check-circle" size={14} />{t("Audit chain verified: {count} events, head {head}…", { count: integrity.eventCount, head: integrity.expectedHead.slice(0, 10) })}</>
                : <><Icon name="alert" size={14} />{t("The audit chain does not match its stored head. Do not rely on this history.")}</>}
          </p>
        )}
      </div>
      {/* The roles are written out because a narrow column draws each row as a card, and a browser may drop a table's semantics then. */}
      <table className="op-aud-table" role="table">
        <thead role="rowgroup"><tr role="row"><th role="columnheader">{t("Time")}</th><th role="columnheader">{t("Who")}</th><th role="columnheader">{t("What happened")}</th><th role="columnheader">{t("Evidence")}</th></tr></thead>
        <tbody role="rowgroup">
          {events.map(event => (
            <tr key={event.id} className={event.level} role="row">
              <td className="op-num" role="cell">{formatTimeOfDay(event.timestamp, locale)}</td>
              <td role="cell"><Actor actor={event.actor} /></td>
              <td role="cell"><strong>{auditActionText(event.action, t, tr)}</strong><span>{auditDetailText(event, factLabels, tr)}</span></td>
              <td className="op-au-ev" role="cell" data-label={t("Evidence")}>{evidenceText(event.evidence, tr, evidence)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {events.length === 0 && <p className="op-empty-line">{t("No events match this filter.")}</p>}
      {hidden > 0 && <p className="op-aud-note">{hidden === 1 ? t("1 simulator step is part of the verified chain but not listed.") : t("{count} simulator steps are part of the verified chain but not listed.", { count: hidden })}</p>}
    </div>
  );
}
