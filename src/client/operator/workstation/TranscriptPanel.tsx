import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { useI18n } from "../../i18n";
import type { Language, TranscriptLine } from "../../../shared/types";
import { Icon } from "../icons";
import type { CallActions } from "../shift/actions";
import type { CallView, FactView } from "../shift/callView";
import { formatDuration, languageCode } from "../shift/model";
import { useNow } from "../shift/ShiftProvider";
import { emphasise } from "../ui/emphasis";
import { focusSoon } from "../ui/focus";
import { percent } from "../ui/format";
import { useScrollFade } from "../ui/useScrollFade";
import { formatOffset, formatTimeOfDay } from "../ui/time";
import { originLabel, readingOf, systemNoteOf } from "./callPresentation";
import { HeardNote, SoundLine } from "../voice/CallAudioControls";

/** Below this a recognised line is flagged for the operator to listen again. Original audio is always the authority. */
const lowConfidence = 0.9;
/** A caller silent this long is worth noticing; a pause shorter than this is just a pause. */
const silenceNoticeSeconds = 6;

const speakerIcon = { Caller: "user", Operator: "headset", "Automated service": "sparkles" } as const;

/** What a screen reader needs to pronounce a caller's own words: the language they were spoken in (unset when it is not known). */
const spoken: Partial<Record<Language, string>> = { Finnish: "fi", Swedish: "sv", English: "en", Polish: "pl", Russian: "ru", Ukrainian: "uk", Arabic: "ar", "Sámi": "se" };

function FactChip({ item, onSelect }: { item: FactView; onSelect(key: string): void }) {
  const { tr, t } = useI18n();
  const settled = item.fact.status === "confirmed";
  const conflict = item.fact.status === "conflict";
  // A check is a person's confirmation; what the caller said is a quotation mark, so a fact nobody has clicked never wears a tick.
  // The chip is a pointer shortcut to a fact the keyboard reaches in the facts list (F), so it is not a tab stop of its own.
  return (
    <button
      type="button"
      tabIndex={-1}
      className={`op-chip sm op-fact-chip ${conflict ? "op-t-red" : settled ? "op-t-mint" : "op-t-violet"} ${settled ? "" : "dotted"}`}
      title={`${tr(item.fact.label)}: ${tr(item.fact.value)}`}
      aria-label={`${tr(item.fact.label)}: ${tr(item.fact.value)}. ${t(originLabel(item))}. ${t("Go to this fact")}`}
      onClick={() => onSelect(item.fact.key)}
    >
      <Icon name={conflict ? "alert" : item.origin === "operator" ? "check" : settled ? "quote" : "sparkles"} size={11} />{tr(item.fact.label)}
    </button>
  );
}

function Line({ line, facts, lit, onSelectFact }: { line: TranscriptLine; facts: FactView[]; lit: boolean; onSelectFact(key: string): void }) {
  const { t, tr, locale, language } = useI18n();
  const speaker = line.speaker;
  const entry = systemNoteOf(line);
  const low = line.confidence < lowConfidence;
  const spokenAs = spoken[line.language];
  // A speaker of the language of the screen needs no translation beside what they said; anyone else is translated into it where the catalogue allows.
  const reading = readingOf(line, language, tr);
  const translated = reading.translated;
  // What the operator has to read comes first: the translation, when the caller speaks something other than the language of the screen.
  const translationFirst = translated && speaker === "Caller";
  // What the operator did on the call is theirs and in the language of the screen, never the server's English wording.
  if (entry) {
    const icon = entry.kind === "confirmed" ? "check" : entry.kind === "address" ? "map-pin" : "edit";
    // Inside a sentence a field name is a common noun, in every language: "Confirmed incident", "Vahvistettu sijainti".
    const noun = (label: string) => tr(label).toLocaleLowerCase(locale);
    return (
      <li className={`op-tx-line entry ${entry.kind} ${lit ? "lit" : ""}`} data-line={line.id}>
        <time>{formatOffset(line.atSeconds)}</time>
        <span className="op-spk"><Icon name={icon} size={13} />{t("You")}</span>
        <div className="op-tx-body">
          <p className="op-orig" dir="auto">
            {entry.kind === "confirmed" ? emphasise(t("Confirmed {label}: {value}", { label: "{label}", value: "{value}" }), { label: noun(entry.label), value: tr(entry.value) })
              : entry.kind === "address" ? emphasise(t("Confirmed address: {address}", { address: "{address}" }), { address: tr(entry.label) })
                : entry.text}
          </p>
          {facts.length > 0 && <p className="op-tx-chips">{facts.map(item => <FactChip key={item.fact.key} item={item} onSelect={onSelectFact} />)}</p>}
        </div>
        <span className="op-conf" />
      </li>
    );
  }
  const original = (
    <p className={`op-orig ${translationFirst ? "sub" : ""}`} dir="auto" lang={spokenAs}>
      {translationFirst && <span className="op-tr-lang">{languageCode(line.language)}</span>}
      <span>{line.original}</span>
    </p>
  );
  const translation = translated && (
    <p className={`op-tr ${translationFirst ? "main" : ""}`} dir="auto" lang={reading.target}>
      <span className="op-tr-lang">{(reading.target ?? "en").toUpperCase()}</span>
      {reading.text}
    </p>
  );
  return (
    <li className={`op-tx-line ${speaker === "Caller" ? "caller" : "op"} ${low ? "low" : ""} ${lit ? "lit" : ""}`} data-line={line.id}>
      <time>{formatOffset(line.atSeconds)}</time>
      <span className="op-spk"><Icon name={speakerIcon[speaker]} size={13} />{tr(speaker)}</span>
      <div className="op-tx-body">
        {translationFirst ? <>{translation}{original}</> : <>{original}{translation}</>}
        <HeardNote line={line} lang={spokenAs} />
        {facts.length > 0 && <p className="op-tx-chips">{facts.map(item => <FactChip key={item.fact.key} item={item} onSelect={onSelectFact} />)}</p>}
      </div>
      {/* Confidence is shown where it matters: a line recognised with doubt, which the operator should listen to again. */}
      <span className="op-conf" title={low ? t("Recognition confidence") : undefined}>
        {low && <><Icon name="alert" size={13} />{percent(line.confidence * 100, locale)}</>}
      </span>
    </li>
  );
}

/** A line the operator asked to see, because a fact cites it. The nonce makes asking twice for the same line work. */
export interface LineHighlight { id: string; nonce: number }

/** What the operator does or hears goes in the log as a note, in their own words. With the assistant off the box is always there; otherwise it opens on request. */
function NoteComposer({ actions, busy, autoFocus, onClose }: { actions: CallActions; busy: boolean; autoFocus?: boolean; onClose?(): void }) {
  const { t } = useI18n();
  const [text, setText] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const note = text.trim();
    if (!note || busy) return;
    if (await actions.addNote(note)) {
      setText("");
      // The button the operator pressed is disabled again, so the keyboard goes back to the box for the next note.
      input.current?.focus();
    }
  };
  return (
    <form className="op-tx-compose" onSubmit={event => void submit(event)}>
      <Icon name="edit" size={14} />
      <input ref={input} type="text" className="op-input" maxLength={500} value={text} autoFocus={autoFocus} onChange={event => setText(event.target.value)}
        onKeyDown={event => { if (event.key === "Escape" && onClose) { event.stopPropagation(); onClose(); } }}
        aria-label={t("Add a note to the call log")} placeholder={t("Note what you did, for example who you phoned")} />
      <button type="submit" className="op-btn sm" disabled={busy || !text.trim()}>{t("Add note")}</button>
      {onClose && <button type="button" className="op-icon-btn sm" aria-label={t("Close the note box")} onClick={onClose}><Icon name="x" size={14} /></button>}
    </form>
  );
}

export function TranscriptPanel({ view, actions, busy, highlight, onSelectFact }: {
  view: CallView; actions: CallActions; busy: boolean; highlight?: LineHighlight; onSelectFact(key: string): void;
}) {
  const { t, tr, locale } = useI18n();
  const now = useNow();
  const { ref: scroller, fade } = useScrollFade<HTMLDivElement>();
  const [pinned, setPinned] = useState(true);
  const pinnedRef = useRef(true);
  const lastLineAt = useRef(Date.now());
  const count = view.transcript.length;
  const manual = view.assistOff;
  const live = view.call.state === "active" && !manual;
  const open = view.call.state === "active" || view.call.state === "held";
  // With the assistant on the note box is out of the way until it is asked for; with it off, the call is the operator's and the box stays.
  const [noting, setNoting] = useState(false);
  const closeNote = () => { setNoting(false); focusSoon('[data-focus="note-toggle"]'); };

  useLayoutEffect(() => {
    if (pinned && scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight;
  }, [count, pinned]);
  useEffect(() => { lastLineAt.current = Date.now(); }, [count]);

  // Chips arrive after a line and the panels below can change height; either way a pinned transcript stays on the latest line.
  useEffect(() => {
    const element = scroller.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const stick = () => { if (pinnedRef.current) element.scrollTop = element.scrollHeight; };
    const observer = new ResizeObserver(stick);
    observer.observe(element);
    for (const child of element.children) observer.observe(child);
    return () => observer.disconnect();
  }, [count > 0]);

  const lastTop = useRef(0);
  const onScroll = () => {
    const element = scroller.current;
    if (!element) return;
    const atBottom = element.scrollHeight - element.scrollTop - element.clientHeight < 48;
    // Only the operator scrolling up lets go of the latest line: a pane that resizes around the transcript must not.
    const movedUp = element.scrollTop < lastTop.current;
    lastTop.current = element.scrollTop;
    if (atBottom) { pinnedRef.current = true; setPinned(true); }
    else if (movedUp) { pinnedRef.current = false; setPinned(false); }
  };
  const jump = () => {
    pinnedRef.current = true;
    setPinned(true);
    if (scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight;
  };

  // A callback number comes from the line the call arrived on, not from anything said, so no spoken line wears it.
  const factsOn = (id: string) => view.factGroups.flatMap(group => group.facts).filter(item => item.fact.sourceLineId === id && item.origin !== "caller-id");
  const [lit, setLit] = useState<string>();
  useEffect(() => {
    if (!highlight) return;
    setLit(highlight.id);
    const target = scroller.current?.querySelector<HTMLElement>(`[data-line="${typeof CSS !== "undefined" && CSS.escape ? CSS.escape(highlight.id) : highlight.id}"]`);
    target?.scrollIntoView?.({ block: "nearest" });
    const timer = window.setTimeout(() => setLit(undefined), 2800);
    return () => window.clearTimeout(timer);
  }, [highlight]);
  const silent = Math.max(0, Math.floor((now - lastLineAt.current) / 1000));
  const source = tr(view.call.template.language);

  return (
    <section className="op-tx">
      <header className="op-sec-h">
        <h2 id="op-tx-h"><Icon name="message" size={15} />{t("Live transcript")}</h2>
        <span className="op-sub op-tx-lang">{source}{view.call.template.language !== "English" ? ` → ${t("translated")}` : ""}</span>
        <span className="op-sub op-push op-legend">
          <span className="op-tx-state" aria-hidden="true">
            <span className="op-wave"><i /><i /><i /><i /><i /></span>
            {view.call.state === "active" && count > 0 ? (live ? (silent >= silenceNoticeSeconds ? t("caller silent {time}", { time: formatDuration(silent * 1000) }) : t("Listening…")) : t("Transcription paused")) : ""}
          </span>
          {open && !manual && (
            <button type="button" className="op-icon-btn sm op-tx-note-toggle" data-focus="note-toggle" aria-expanded={noting} aria-label={t("Add a note to the call log")} title={t("Add a note to the call log")}
              onClick={() => setNoting(value => !value)}><Icon name="edit" size={14} /></button>
          )}
          <span className="op-chip sm op-t-violet dotted" title={t("Suggested")}><Icon name="sparkles" size={11} /><span className="op-lg-t">{t("Suggested")}</span></span>
          <span className="op-chip sm op-t-mint" title={t("Stated by caller")}><Icon name="quote" size={11} /><span className="op-lg-t">{t("Stated by caller")}</span></span>
          <span className="op-chip sm op-t-mint" title={t("Confirmed by you")}><Icon name="check" size={11} /><span className="op-lg-t">{t("Confirmed by you")}</span></span>
        </span>
      </header>
      <SoundLine callId={view.call.id} />
      <div className="op-tx-stage">
        <div className="op-tx-scroll" ref={scroller} onScroll={onScroll} data-fade-top={fade["data-fade-top"]} role="log" aria-live="polite" aria-relevant="additions" aria-label={t("Live transcript")} tabIndex={0}>
          {count === 0 ? (
            <p className="op-tx-empty">{view.session ? t("Waiting for the first words…") : t("Connecting the call…")}</p>
          ) : (
            <ol className="op-tx-list">
              {view.call.answeredAt !== undefined && (
                <li className="op-tx-start">{t("Call answered {time}", { time: formatTimeOfDay(view.call.answeredAt, locale) })}</li>
              )}
              {view.transcript.map(line => <Line key={line.id} line={line} facts={factsOn(line.id)} lit={lit === line.id} onSelectFact={onSelectFact} />)}
            </ol>
          )}
          {view.call.state === "active" && count > 0 && (
            <div className={`op-tx-listen ${live ? "" : "paused"}`}>
              <span className="op-wave" aria-hidden="true"><i /><i /><i /><i /><i /></span>
              <span className="op-listen-t">{live ? t("Listening…") : t("Transcription paused")}</span>
              <span className="op-listen-s">
                {live ? (silent >= silenceNoticeSeconds ? t("caller silent {time}", { time: formatDuration(silent * 1000) }) : t("waiting for the next utterance")) : t("Carry the call by hand")}
              </span>
            </div>
          )}
        </div>
        {!pinned && (
          <button type="button" className="op-tx-jump op-btn sm" onClick={jump}><Icon name="chevron-down" size={14} />{t("Latest")}</button>
        )}
      </div>
      {open && manual && <NoteComposer actions={actions} busy={busy} />}
      {open && !manual && noting && <NoteComposer actions={actions} busy={busy} autoFocus onClose={closeNote} />}
    </section>
  );
}
