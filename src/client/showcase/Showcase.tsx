import { Component, useCallback, useEffect, useMemo, useState, type ErrorInfo, type ReactNode } from "react";
import { actual2025, targets } from "../../shared/ministry/core/baseline";
import { canonicalSummary, nationalCapacity } from "../../shared/ministry/core/call-model";
import { finnishChestPainScript, ukrainianCollapseScript } from "../../shared/ministry/core/scripts";
import { useI18n } from "../i18n";
import { useOptionalAppMode } from "../mode";
import { ThemeGallery } from "../ThemePicker";
import { Callout, ProvenanceLegend, Stat } from "./core";
import { labs, moreLabs, storyLabs, type LabEntry } from "./registry";
import "./showcase.css";

class LabBoundary extends Component<{ children: ReactNode; onBack(): void; label: string }, { error?: Error }> {
  state: { error?: Error } = {};

  static getDerivedStateFromError(error: Error) { return { error }; }

  componentDidCatch(error: Error, info: ErrorInfo) { console.error("Showcase lab failed to render.", error, info.componentStack); }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="sc-failed">
        <Callout tone="bad" title={`${this.props.label} could not be displayed`}>
          {this.state.error.message}
        </Callout>
        <button type="button" className="ghost-button" onClick={this.props.onBack}>Back to the overview</button>
      </div>
    );
  }
}

const isTypingTarget = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) return false;
  return ["INPUT", "SELECT", "TEXTAREA"].includes(target.tagName) || target.isContentEditable;
};

function LabCard({ entry, onOpen, step }: { entry: LabEntry; onOpen(): void; step?: number }) {
  const { tr } = useI18n();
  return (
    <button type="button" className="sc-card" onClick={onOpen}>
      {step !== undefined && <span className="sc-card-step">{step}</span>}
      <strong>{tr(entry.meta.title)}</strong>
      <span className="sc-card-tag">{tr(entry.meta.tagline)}</span>
      <small>{tr("Moves")}: {tr(entry.meta.kpi)}</small>
    </button>
  );
}

const clock = (ms: number): string => {
  const whole = Math.round(ms / 1000);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
};

/** The four numbers that frame the whole story: where 112 stands (published) and what the model says (modelled). */
function HeadlineStrip() {
  const { tr, locale } = useI18n();
  const figures = useMemo(() => {
    const finnish = canonicalSummary(finnishChestPainScript);
    const ukrainian = canonicalSummary(ukrainianCollapseScript);
    return { capacity: nationalCapacity(finnish), ukrainian };
  }, []);
  const n = (value: number, digits = 0) => value.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return (
    <section className="sc-headline" aria-label={tr("Headline numbers")}>
      <Stat
        label="Mean answer time, 2025" value={`${actual2025.meanAnswerSeconds} s`} provenance="published" tone="good"
        sub={`${tr("target")} < ${targets.meanAnswerSecondsBelow} s · ${tr("answering is not the problem")}`}
      />
      <Stat
        label="Notifications per duty FTE" value={`${n(actual2025.notificationsPerDutyFte)} → ${n(targets.notificationsPerDutyFte)}`}
        provenance="published" tone="warn" sub="actual 2025 → steering target · productivity is the gap"
      />
      <Stat
        label="Operator time the assistant could return" value={`≈ ${n(figures.capacity.operatorHoursPerDay.p50)} h/day`} provenance="modelled" tone="accent"
        sub={`P10–P90 ${n(figures.capacity.operatorHoursPerDay.p10)}–${n(figures.capacity.operatorHoursPerDay.p90)} h ≈ ${n(figures.capacity.fte.p50, 0)} FTE`}
      />
      <Stat
        label="Ukrainian call, time to alarm" value={`${clock(figures.ukrainian.alarmToday.p50)} → ${clock(figures.ukrainian.alarmAssisted.p50)}`}
        provenance="modelled" tone="accent" sub="waiting for an interpreter vs a live bridge, human decides"
      />
    </section>
  );
}

export function Showcase({ initialLab, entries = labs }: { initialLab?: string; entries?: readonly LabEntry[] }) {
  const { tr } = useI18n();
  const modes = useOptionalAppMode();
  const [active, setActive] = useState<string>(initialLab ?? "overview");
  const [notes, setNotes] = useState(false);
  const story = useMemo(() => storyLabs(entries), [entries]);
  const extra = useMemo(() => moreLabs(entries), [entries]);
  const chapters = useMemo(() => [...new Set(story.map((entry) => entry.meta.chapter as number))], [story]);
  const index = story.findIndex((entry) => entry.meta.id === active);
  const current = entries.find((entry) => entry.meta.id === active);

  const open = useCallback((id: string) => {
    setActive(id);
    setNotes(false);
    window.scrollTo?.({ top: 0 });
  }, []);
  const step = useCallback((delta: number) => {
    const next = index === -1 ? (delta > 0 ? 0 : story.length - 1) : index + delta;
    if (next >= 0 && next < story.length) open(story[next].meta.id);
    else if (next < 0) open("overview");
  }, [index, story, open]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (isTypingTarget(event.target) || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === "ArrowRight") step(1);
      else if (event.key === "ArrowLeft") step(-1);
      else if (event.key === "Escape") open("overview");
      else if (event.key.toLowerCase() === "n" && current) setNotes((value) => !value);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step, open, current]);

  return (
    <div className="sc-root" data-showcase={active}>
      <nav className="sc-bar" aria-label={tr("Showcase chapters")}>
        <button type="button" className={active === "overview" ? "active" : ""} onClick={() => open("overview")}>{tr("Overview")}</button>
        <ol>
          {story.map((entry) => (
            <li key={entry.meta.id}>
              <button type="button" className={active === entry.meta.id ? "active" : ""} aria-current={active === entry.meta.id ? "step" : undefined}
                title={tr(entry.meta.title)} onClick={() => open(entry.meta.id)}>
                <span>{entry.meta.chapter}</span><em>{tr(entry.meta.title)}</em>
              </button>
            </li>
          ))}
        </ol>
        <div className="sc-bar-actions">
          <button type="button" className="ghost-button" onClick={() => step(-1)} aria-label={tr("Previous chapter")}>←</button>
          <button type="button" className="ghost-button" onClick={() => step(1)} aria-label={tr("Next chapter")}>→</button>
          <button type="button" className={notes ? "secondary-button" : "ghost-button"} disabled={!current} aria-pressed={notes}
            onClick={() => setNotes((value) => !value)}>{tr("Presenter notes")}</button>
        </div>
      </nav>

      {notes && current && (
        <aside className="sc-notes" aria-label={tr("Presenter notes")}>
          <div><span className="eyebrow">{tr("Message")}</span><p>{tr(current.meta.notes.message)}</p></div>
          <div><span className="eyebrow">{tr("Transition")}</span><p>{tr(current.meta.notes.transition)}</p></div>
        </aside>
      )}

      {current ? (
        <LabBoundary key={current.meta.id} label={current.meta.title} onBack={() => open("overview")}>
          <current.Component />
        </LabBoundary>
      ) : (
        <main className="sc-overview">
          <header>
            <span className="eyebrow">{tr("Northstar 112 · Ministry showcase")}</span>
            <h1>{tr("Every operator-minute back.")}<br /><em>{tr("In every language. Every decision human.")}</em></h1>
            <p>{tr("A guided story of about 15 minutes, built on the Ministry's own numbers. Every figure is tagged as published, target, modelled, measured, or still to be measured in the pilot. Nothing here is a real emergency call: all calls, voices and results are synthetic.")}</p>
            <div className="sc-start">
              {story[0] && <button type="button" className="primary-button" onClick={() => open(story[0].meta.id)}>{tr("▶ Start the story")}</button>}
              {modes && <button type="button" className="ghost-button" onClick={() => modes.setMode("operator")}>{tr("Open the workstation")}</button>}
              <span>{tr("Use ← → to move between chapters, N for presenter notes, Esc for this overview.")}</span>
            </div>
          </header>
          <HeadlineStrip />
          <section aria-label={tr("The guided story")}>
            <h2>{tr("The story")}</h2>
            <div className="sc-grid">
              {story.map((entry) => (
                <LabCard key={entry.meta.id} entry={entry} step={chapters.indexOf(entry.meta.chapter as number) + 1}
                  onOpen={() => open(entry.meta.id)} />
              ))}
            </div>
          </section>
          {extra.length > 0 && (
            <section aria-label={tr("More labs")}>
              <h2>{tr("More labs")}</h2>
              <div className="sc-grid">
                {extra.map((entry) => <LabCard key={entry.meta.id} entry={entry} onOpen={() => open(entry.meta.id)} />)}
              </div>
            </section>
          )}
          <section aria-label={tr("How to read the numbers")} className="sc-legend">
            <h2>{tr("How to read the numbers")}</h2>
            <ProvenanceLegend />
          </section>
          <ThemeGallery />
        </main>
      )}
    </div>
  );
}
