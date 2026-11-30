import { useI18n } from "../../i18n";
import type { Guidance, LocationCandidate } from "../../../shared/types";
import { Icon } from "../icons";
import type { CallView } from "../shift/callView";
import { useScrollFade } from "../ui/useScrollFade";

/** "Synthetic demo protocol §3.4 — Contraindication check (not an operational guideline)" -> ["§3.4", "Contraindication check"]. */
export const citationParts = (citation: string): { reference?: string; title: string } => {
  const match = citation.match(/(§\s?[\d.]+)\s*[—–-]\s*([^(]+)/);
  return match ? { reference: match[1].replace(/\s/g, ""), title: match[2].trim() } : { title: citation };
};

/** The version of the protocol pack as the operator reads it: "SYNTHETIC-DEMO-0.1" -> "0.1" with its synthetic status kept. */
export const protocolPackVersion = (version: string): { synthetic: boolean; version: string } => {
  const match = version.match(/^SYNTHETIC-DEMO-(.+)$/i);
  return match ? { synthetic: true, version: match[1] } : { synthetic: false, version };
};

/** "Old Church, Helsinki" -> { place: "Old Church", municipality: "Helsinki" }. */
const splitLabel = (label: string) => {
  const [place, ...rest] = label.split(",").map(part => part.trim());
  return { place, municipality: rest.join(", ") };
};

function Citation({ item }: { item: Guidance }) {
  const { t, tr } = useI18n();
  const { reference, title } = citationParts(item.citation);
  // The tooltip says the same in the language of the screen, and that the protocol is not a real one.
  const tip = `${[reference, tr(title)].filter(Boolean).join(" · ")} · ${t("Synthetic protocol, not an operational guideline")}`;
  return (
    <span className="op-chip op-t-blue op-cite" title={tip}>
      <Icon name="file-text" size={13} />
      {reference && <b>{reference}</b>}<span>{tr(title)}</span>
    </span>
  );
}

/** Until exactly one address is verified nothing else can move, so the first thing to ask is where. */
function LocationAsk({ candidates }: { candidates: readonly LocationCandidate[] }) {
  const { t, tr, locale } = useI18n();
  const list = (items: string[]) => new Intl.ListFormat(locale, { type: "disjunction" }).format(items);
  const parts = candidates.map(candidate => splitLabel(candidate.label));
  const samePlace = candidates.length > 1 && parts.every(part => part.place === parts[0].place && part.municipality);
  const question = candidates.length === 1
    ? t("Read the address back and confirm it: {place}", { place: tr(candidates[0].label) })
    : samePlace
      ? t("Which municipality is {place} in: {options}?", { place: tr(parts[0].place), options: list(parts.map(part => tr(part.municipality))) })
      : t("Which of these does the caller mean: {options}?", { options: list(candidates.map(candidate => tr(candidate.label))) });
  return (
    <div className="op-g-card location">
      <span className="op-g-label required">{t("Ask next · location")}</span>
      <p className="op-g-q">{question}</p>
      <p className="op-g-why">{t("Verify exactly one address before a unit can be alerted.")}</p>
      <span className="op-chip op-t-amber"><Icon name="map-pin" size={13} />{t("Location")}</span>
    </div>
  );
}

export function GuidancePanel({ view }: { view: CallView }) {
  const { t, tr } = useI18n();
  const next = view.nextGuidance;
  const manual = !!view.session?.manualMode;
  const evidence = view.session?.protocolEvidence;
  const locating = !manual && !view.verifiedLocation && view.locations.length > 0;
  const pack = next ? protocolPackVersion(next.protocolVersion) : undefined;
  const { ref: guide, fade } = useScrollFade<HTMLElement>();
  // Once the line is closed a question can no longer be put to the caller, so none is offered.
  const over = view.call.state === "ended" || view.call.state === "closed";

  return (
    <section className="op-guide" aria-labelledby="op-guide-h" tabIndex={0} ref={guide} {...fade}>
      <header className="op-sec-h">
        <h2 id="op-guide-h"><Icon name="shield-check" size={15} />{t("Protocol guidance")}</h2>
        {view.askedGuidance.length > 0 && (
          <span className="op-sub op-push op-g-count" title={t("{count} asked", { count: view.askedGuidance.length })}>
            <Icon name="check-circle" size={13} className="ok" />
            <span className="op-g-full">{t("{count} asked", { count: view.askedGuidance.length })}</span>
            <span className="op-g-short" aria-hidden="true">{view.askedGuidance.length}</span>
          </span>
        )}
      </header>

      {evidence && evidence.status !== "matched" && <p className="op-guide-warn"><Icon name="alert" size={13} />{evidence.explanation}</p>}

      {over ? (
        <p className="op-empty-line">{t("The call is over, so no more questions can be asked.")}</p>
      ) : manual ? (
        <p className="op-empty-line">{t("Guidance is paused while assistance is off.")}</p>
      ) : locating ? (
        <>
          <LocationAsk candidates={view.locations} />
          {next && <p className="op-g-then"><span>{t("Then, in the protocol")}</span>{tr(next.question)}</p>}
        </>
      ) : next ? (
        <div className="op-g-card">
          <span className={`op-g-label ${next.mandatory ? "required" : ""}`}>{next.mandatory ? t("Ask next · required") : t("Ask next · suggested")}</span>
          <p className="op-g-q">{tr(next.question)}</p>
          {next.rationale && <p className="op-g-why">{tr(next.rationale)}</p>}
          <Citation item={next} />
          <span className="op-g-meta">
            {pack?.synthetic ? t("Synthetic protocol {version}", { version: pack.version }) : pack?.version}
            {next.approval ? ` · ${t("Reviewed by")} ${next.approval.owner}` : ""}
          </span>
        </div>
      ) : (
        <p className="op-empty-line">
          {view.assistOff ? t("The assistant has stopped for this call, so it proposes no further questions.")
            : view.askedGuidance.length > 0 ? t("The protocol has no further questions for now.")
              : t("The next question appears once the call is under way.")}
        </p>
      )}

      {view.askedGuidance.length > 0 && (
        <ul className="op-g-done" aria-label={t("Questions already asked")}>
          {view.askedGuidance.map(item => {
            const { reference } = citationParts(item.citation);
            return (
              <li key={item.id}>
                <Icon name="check-circle" size={13} className="ok" />
                {reference && <span className="op-g-ref">{reference}</span>}
                <span>{tr(item.question)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
