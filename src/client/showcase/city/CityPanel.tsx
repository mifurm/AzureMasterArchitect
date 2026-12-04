import { useEffect, useRef, useState } from "react";
import type { CityRecording } from "../../../shared/ministry/city/recording";
import type { SimulationSession } from "../../../shared/types";
import { useI18n } from "../../i18n";
import { usePrefersReducedMotion } from "../channels/useReducedMotion";
import { ProvenanceBadge } from "../core";
import { CityScene, type Decision, type Selection } from "./CityScene";
import { Drawer, type Tab } from "./Drawer";
import { useCityFeed } from "./useCityFeed";
import "./city.css";

const tokens = [
  { tone: "recommend", label: "recommends" },
  { tone: "draft", label: "drafts" },
  { tone: "act", label: "acts alone" },
  { tone: "human", label: "a person decided" },
  { tone: "stop", label: "stopped" }
] as const;

function Legend() {
  const { tr } = useI18n();
  return (
    <div className="cty-legend">
      <ul aria-label={tr("The three controls")}>
        <li><svg viewBox="0 0 28 18" aria-hidden="true" className="cty-key barrier"><line x1="3" y1="15" x2="25" y2="5" /></svg><b>{tr("Barrier")}</b> {tr("a person must open it")}</li>
        <li><svg viewBox="0 0 28 18" aria-hidden="true" className="cty-key stamp"><circle cx="14" cy="9" r="7" /><path d="M10.5 9.4 L13 12 L18 6.5" /></svg><b>{tr("Stamp")}</b> {tr("a person signs off")}</li>
        <li><svg viewBox="0 0 28 18" aria-hidden="true" className="cty-key fence"><path d="M3 14 L14 16 L25 11 L25 5 L14 7 L3 4Z" /></svg><b>{tr("Fence")}</b> {tr("it may act alone only inside")}</li>
        <li><svg viewBox="0 0 28 18" aria-hidden="true" className="cty-key storeys"><rect x="8" y="12" width="12" height="4" /><rect x="8" y="7" width="12" height="4" /><rect x="8" y="2" width="12" height="4" /></svg><b>{tr("Storeys")}</b> {tr("the ceiling the scope gives it: L1 recommend, L2 prepare, L3 act inside limits")}</li>
      </ul>
      <ul aria-label={tr("What the colours mean")} className="cty-tokens">
        {tokens.map(({ tone, label }) => <li key={tone}><i className={`tone-${tone}`} aria-hidden="true" />{tr(label)}</li>)}
      </ul>
    </div>
  );
}

export interface CityPanelProps {
  session?: SimulationSession;
  /** Offered while a person has to decide. A live call takes the presenter to where the decision is made; a recording makes it. */
  onDecide?: (decision: Decision) => void;
  /** Offered while no call is running. */
  onStart?: () => void;
  /** A call has been asked for and nothing has come back yet. */
  starting?: boolean;
  /** Set when the city plays a recording of the real API instead of a live call. */
  recorded?: boolean;
  /** The live API could not be reached when the page loaded, so there is no live call to wait for. */
  unreachable?: boolean;
  /** The recording, once it has loaded: what the header says about it and what the proof drawer shows from it. */
  recording?: CityRecording;
}

/**
 * Five agents, one call, one person in charge. The city draws what the session recorded; the drawer shows the ceilings
 * from the case-study scope next to what each agent did, the raw ledger, and questions put to the real server.
 */
export function CityPanel({ session, onDecide, onStart, starting = false, recorded = false, unreachable = false, recording }: CityPanelProps) {
  const { t, tr, locale } = useI18n();
  const reduced = usePrefersReducedMotion();
  const feed = useCityFeed(session, reduced);
  const [selected, setSelected] = useState<Selection>();
  const [tab, setTab] = useState<Tab>("authority");
  const rootRef = useRef<HTMLElement>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const behavior: ScrollBehavior = reduced ? "auto" : "smooth";

  // The inspector sits in the drawer below the city: a choice made on a plate brings it into view, moving the page no more than needed.
  useEffect(() => {
    if (selected) drawerRef.current?.scrollIntoView?.({ behavior, block: "nearest" });
  }, [selected, behavior]);

  const select = (next: Selection | undefined) => {
    setSelected(next);
    if (next) setTab("authority");
  };
  const backToCity = () => rootRef.current?.querySelector(".cty-frame")?.scrollIntoView?.({ behavior, block: "start" });
  const when = recording ? new Date(recording.recordedAt).toLocaleDateString(locale, { dateStyle: "long" }) : "";

  return (
    <section className={`cty-root${recorded ? " recorded" : ""}`} aria-labelledby="cty-title" ref={rootRef}>
      <header className="cty-bar">
        <div>
          <span className="eyebrow">{tr(recorded ? "Northstar City · recorded run" : unreachable ? "Northstar City · API unreachable" : "Northstar City · live")}</span>
          <h2 id="cty-title">{tr("Five agents, one call, one person in charge")}</h2>
          <p>{tr("A person approves every emergency response. Only a bounded non-urgent script reaches a caller without a person; what the other agents prepare waits for one.")}</p>
        </div>
        <div className="cty-bar-meta">
          {recorded ? <span className="cty-chip recorded">{tr("Recorded run")}</span> : session ? <ProvenanceBadge kind="measured" /> : null}
          <small>
            {recorded
              ? recording
                ? t("Played from a recording of the real API made on {date}. It is not a live call. Synthetic call, simulated agents.", { date: when })
                : tr("Played from a recording of the real API. It is not a live call. Synthetic call, simulated agents.")
              : tr("What moves here is what the call's session recorded. Synthetic call, simulated agents.")}
          </small>
        </div>
      </header>
      <CityScene feed={feed} selected={selected} onSelect={select} reducedMotion={reduced} onDecide={onDecide} onStart={onStart} starting={starting} recorded={recorded} />
      <Legend />
      <Drawer session={session} observation={feed.observation} selected={selected} onSelect={select} tab={tab} onTab={setTab} recorded={recorded} recording={recording} onBack={backToCity} sectionRef={drawerRef} />
    </section>
  );
}
