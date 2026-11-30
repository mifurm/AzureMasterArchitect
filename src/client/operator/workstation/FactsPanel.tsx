import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useI18n } from "../../i18n";
import type { TranscriptLine } from "../../../shared/types";
import { Icon, type IconName } from "../icons";
import { readLetterKeys, useLetterKeys } from "../letterKeys";
import type { CallActions } from "../shift/actions";
import type { FactGroupId, FactView } from "../shift/callView";
import type { CallView } from "../shift/callView";
import { focusSoon } from "../ui/focus";
import { useKeyContext } from "../ui/keyContext";
import { LetterKbd } from "../ui/LetterKbd";
import { percent } from "../ui/format";
import { Radio, RadioGroup } from "../ui/RadioGroup";
import { formatOffset } from "../ui/time";
import { useMediaQuery } from "../ui/useMediaQuery";
import { useScrollFade } from "../ui/useScrollFade";
import { originLabel, readingOf } from "./callPresentation";

const groupMeta: Record<FactGroupId, { icon: IconName; label: "Location" | "What is happening" | "Who" }> = {
  location: { icon: "map-pin", label: "Location" },
  event: { icon: "activity", label: "What is happening" },
  people: { icon: "users", label: "Who" }
};

type Assertion = "present" | "absent" | "uncertain";

interface Draft { value: string; assertion?: Assertion; reviewedSource: string }

interface FactsPanelProps {
  view: CallView;
  actions: CallActions;
  busy: boolean;
  readOnly: boolean;
  /** The fact the keyboard cursor is on, or none until the operator moves to one. */
  cursor?: string;
  onCursor(key: string | undefined): void;
  /** Asks the transcript to show the line a fact was taken from. */
  onShowSource(lineId: string): void;
}

/**
 * The address of the incident is verified in the Location panel, which is what the response and the record are built on.
 * A fact of the same name is only what the caller said, so changing its text here would leave the two apart.
 */
const lockedValue = (key: string) => key === "location";

function FactRow({ item, source, active, tabStop, autoQuote, busy, readOnly, onCursor, actions, editing, onEdit, onQuickConfirm, onConfirmed, onShowSource }: {
  item: FactView; source?: { time: string; text: string }; active: boolean; tabStop: boolean; autoQuote: boolean; busy: boolean; readOnly: boolean; onCursor(): void; actions: CallActions; editing: boolean; onEdit(editing: boolean): void;
  onQuickConfirm(): void; onConfirmed(): void; onShowSource(): void;
}) {
  const { t, tr, locale } = useI18n();
  const [quoted, setQuoted] = useState(false);
  const { fact } = item;
  const suggested = fact.status === "unconfirmed";
  const conflict = fact.status === "conflict";
  const uncertain = fact.assertion === "uncertain";
  const [draft, setDraft] = useState<Draft>();
  const row = useRef<HTMLLIElement>(null);

  useEffect(() => {
    if (editing && !draft) setDraft({ value: fact.value, assertion: fact.assertion, reviewedSource: fact.sourceLineId });
    if (!editing && draft) setDraft(undefined);
  }, [editing, draft, fact.value, fact.assertion, fact.sourceLineId]);
  // The box is drawn one render after the edit begins, so it takes the keyboard when it appears (autoFocus below), and
  // gives it back to the row it came from when it goes: otherwise typing would reach the shortcuts, or nothing.
  const wasEditing = useRef(false);
  useEffect(() => {
    if (wasEditing.current && !editing && !row.current?.contains(document.activeElement)) row.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  const stale = !!draft && draft.reviewedSource !== fact.sourceLineId;
  const value = draft?.value ?? fact.value;
  const assertion = draft?.assertion ?? fact.assertion;
  const canConfirmEdit = !busy && !readOnly && !!value.trim() && !stale && assertion !== "uncertain" && !(fact.assertion === "uncertain" && value === fact.value);
  // Quick confirm accepts the value as it stands, so a finding whose meaning is unclear must be edited first.
  const canQuickConfirm = !busy && !readOnly && !uncertain && !conflict;
  const canEdit = !readOnly && !lockedValue(fact.key);

  const reviewOf = (source: string, chosen: Assertion | undefined) => ({
    ...(chosen === "present" || chosen === "absent" ? { assertion: chosen } : {}),
    expectedSourceLineId: source
  });

  const quickConfirm = onQuickConfirm;
  const saveEdit = () => {
    if (!draft || !canConfirmEdit) return;
    void actions.confirmFact(fact.key, value, reviewOf(draft.reviewedSource, assertion)).then(success => { if (success) { onEdit(false); onConfirmed(); } });
  };

  const state = t(readOnly && suggested ? "Left unconfirmed" : originLabel(item));
  // The value this one replaced, when it replaced a different one: a confirmation that changed nothing has no "was".
  const history = [...(fact.history ?? [])].reverse().find(entry => entry.value !== fact.value);
  // What decides a fact is the words it came from, so the quote of a fact still waiting for the operator is open while the
  // cursor is on it, unless the screen is short and the quote would take the room the transcript needs.
  const showQuote = !!source && !editing && (quoted || (autoQuote && active && (suggested || conflict)));

  return (
    <li
      ref={row}
      id={`op-fact-${fact.key}`}
      className={`op-f-row ${conflict ? "conflict" : suggested ? "suggested" : "confirmed"} ${active ? "is-cursor" : ""} ${editing ? "editing" : ""}`}
      data-fact={fact.key}
      tabIndex={tabStop ? 0 : -1}
      aria-label={`${tr(fact.label)}: ${tr(fact.value)}. ${state}.`}
      onFocus={event => { if (event.target === event.currentTarget) onCursor(); }}
      onClick={event => { if (!(event.target as HTMLElement).closest("button, input, select")) onCursor(); }}
    >
      <span className="op-f-label">{tr(fact.label)}</span>
      <div className="op-f-value">
        {editing && draft ? (
          <div className="op-f-edit">
            <input className="op-input" value={draft.value} aria-label={`${t("Reviewed value")}: ${tr(fact.label)}`} maxLength={500} autoFocus
              onChange={event => setDraft({ ...draft, value: event.target.value })}
              onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); saveEdit(); } if (event.key === "Escape") { event.stopPropagation(); onEdit(false); } }} />
            {fact.assertion && (
              <RadioGroup className="op-seg op-seg-assertion" label={`${t("Finding assertion")}: ${tr(fact.label)}`}>
                {(["present", "absent"] as const).map(option => (
                  <Radio key={option} checked={draft.assertion === option} entry={option === "present" && draft.assertion !== "absent"} onSelect={() => setDraft({ ...draft, assertion: option })}>
                    {option === "present" ? t("Reported present") : t("Reported absent")}
                  </Radio>
                ))}
              </RadioGroup>
            )}
            {assertion === "uncertain" && <p className="op-f-note warn"><Icon name="alert-circle" size={13} />{t("Mark the finding present or absent before confirming it.")}</p>}
            {stale && (
              <p className="op-f-note warn">
                <Icon name="alert" size={13} />{t("The fact source changed. Reload this review before confirming.")}
                <button type="button" className="op-btn ghost sm" onClick={() => setDraft({ value: fact.value, assertion: fact.assertion, reviewedSource: fact.sourceLineId })}>{t("Reload latest fact")}</button>
              </p>
            )}
            <div className="op-f-edit-actions">
              <button type="button" className="op-btn primary sm" disabled={!canConfirmEdit} onClick={saveEdit}><Icon name="check" size={14} />{t("Confirm fact")}</button>
              <button type="button" className="op-btn ghost sm" onClick={() => onEdit(false)}>{t("Cancel")}</button>
            </div>
          </div>
        ) : (
          <>
            <span className="op-f-text" dir="auto">{tr(fact.value)}</span>
            {uncertain && <span className="op-f-note warn"><Icon name="alert-circle" size={13} />{t("Meaning unclear: edit and mark present or absent")}</span>}
            {conflict && !lockedValue(fact.key) && <span className="op-f-note warn"><Icon name="alert" size={13} />{t("Two answers disagree: edit to the right value, then confirm.")}</span>}
            {history && <span className="op-f-note"><Icon name="history" size={12} />{t("was: {value}", { value: tr(history.value) })}</span>}
            {lockedValue(fact.key) && (suggested || conflict) && <span className="op-f-note"><Icon name="map-pin" size={12} />{t("The address is verified in the Location panel.")}</span>}
            {showQuote && <span className="op-f-note op-f-src"><Icon name="quote" size={12} /><b>{source.time}</b><q dir="auto">{source.text}</q></span>}
          </>
        )}
      </div>
      <div className="op-f-state">
        <span className={`op-f-badge ${conflict ? "conflict" : suggested ? "suggested" : item.origin === "operator" ? "operator" : "heard"}`}>
          <Icon name={conflict ? "alert" : suggested ? "sparkles" : item.origin === "operator" ? "check-circle" : item.origin === "caller-id" ? "phone" : "quote"} size={13} />{state}
        </span>
        {suggested && <span className="op-f-conf">AI {percent(fact.confidence * 100, locale)}</span>}
      </div>
      <div className="op-f-act">
        {!editing && !readOnly && suggested && (
          <button type="button" className="op-btn confirm sm" tabIndex={tabStop ? 0 : -1} disabled={!canQuickConfirm} aria-label={`${t("Confirm fact")}: ${tr(fact.label)}`}
            title={uncertain ? t("Edit the fact first: its meaning is unclear.") : undefined} onClick={quickConfirm}>
            <Icon name="check" size={14} />{t("Confirm")}
          </button>
        )}
        {!editing && !readOnly && conflict && canEdit && (
          <button type="button" className="op-btn confirm sm" tabIndex={tabStop ? 0 : -1} disabled={busy} aria-label={`${t("Resolve")}: ${tr(fact.label)}`} onClick={() => onEdit(true)}>
            <Icon name="edit" size={14} />{t("Resolve")}
          </button>
        )}
        {!editing && source && item.origin !== "operator" && (
          <button type="button" className="op-icon-btn" tabIndex={tabStop ? 0 : -1} aria-label={`${t("Show where this was said")}: ${tr(fact.label)}`} aria-pressed={showQuote}
            title={`${source.time} ${source.text}`} onClick={() => { setQuoted(!showQuote); if (!showQuote) onShowSource(); }}><Icon name="quote" size={14} /></button>
        )}
        {!editing && canEdit && !conflict && (
          <button type="button" className="op-icon-btn" tabIndex={tabStop ? 0 : -1} aria-label={`${t("Edit")}: ${tr(fact.label)}`} disabled={busy} onClick={() => onEdit(true)}><Icon name="edit" size={14} /></button>
        )}
      </div>
    </li>
  );
}

export function FactsPanel({ view, actions, busy, readOnly, cursor, onCursor, onShowSource }: FactsPanelProps) {
  const { t, tr, language } = useI18n();
  const [letters] = useLetterKeys();
  const [editing, setEditing] = useState<string>();
  const { ref: list, fade } = useScrollFade<HTMLDivElement>();
  // What still needs the operator comes first, whichever group it belongs to; settled facts follow in the order of the call.
  const pending = view.factGroups.flatMap(group => group.facts).filter(item => item.fact.status !== "confirmed");
  const settled = view.factGroups
    .map(group => ({ ...group, facts: group.facts.filter(item => item.fact.status === "confirmed") }))
    .filter(group => group.facts.length > 0);
  const settledCount = settled.reduce((count, group) => count + group.facts.length, 0);
  const byYou = settled.reduce((count, group) => count + group.facts.filter(item => item.origin === "operator").length, 0);
  // On a short screen what is settled folds into one line, so the transcript keeps its height; the operator can open it.
  const short = useMediaQuery("(max-height: 959px)");
  // On a laptop the quote under a fact would take the room the transcript needs, so it opens only when asked for.
  const compact = useMediaQuery("(max-height: 859px)");
  // While an alert waits for its confirmation Enter belongs to it, so a fact is not confirmed by the same key.
  const armed = useKeyContext().context === "armed";
  const [unfolded, setUnfolded] = useState<boolean>();
  const showSettled = unfolded ?? !short;
  const rows = [...pending, ...(showSettled ? settled.flatMap(group => group.facts) : [])];
  const total = pending.length + settledCount;
  const lineOf = (id: string): TranscriptLine | undefined => view.transcript.find(line => line.id === id);
  const sourceOf = (item: FactView) => {
    const line = lineOf(item.fact.sourceLineId);
    return line && item.origin !== "caller-id" ? { time: formatOffset(line.atSeconds), text: readingOf(line, language, tr).text } : undefined;
  };

  // A fact the operator went to from the transcript is shown even when what is settled is folded.
  useEffect(() => {
    if (cursor && !showSettled && settled.some(group => group.facts.some(item => item.fact.key === cursor))) setUnfolded(true);
  }, [cursor, showSettled, settled]);

  // Keep the cursor on a fact that still exists; drop an edit when its fact disappears.
  useEffect(() => {
    if (cursor && !rows.some(item => item.fact.key === cursor) && !(!showSettled && settled.some(group => group.facts.some(item => item.fact.key === cursor)))) onCursor(undefined);
    if (editing && !rows.some(item => item.fact.key === editing)) setEditing(undefined);
  }, [rows, cursor, editing, onCursor, showSettled, settled]);

  // An editor left open when the incident closes goes with it: a closed record takes no more writes.
  useEffect(() => { if (readOnly) setEditing(undefined); }, [readOnly]);

  // A fact selected elsewhere (a chip in the transcript) is brought into view and given the keyboard.
  useEffect(() => {
    if (!cursor) return;
    const element = list.current?.querySelector<HTMLElement>(`[data-fact="${CSS.escape(cursor)}"]`);
    element?.scrollIntoView?.({ block: "nearest" });
  }, [cursor]);

  const focusFact = (key: string) => focusSoon(`[data-fact="${CSS.escape(key)}"]`, ".op-f-fold");

  const move = (delta: number) => {
    const keys = rows.map(item => item.fact.key);
    const index = cursor ? keys.indexOf(cursor) : -1;
    const next = keys[Math.min(keys.length - 1, Math.max(0, index + delta))];
    if (!next) return;
    onCursor(next);
    focusFact(next);
  };

  // A confirmed fact leaves the top group, so the cursor moves to the next one that still needs a decision. With none left
  // the keyboard stays on the fact just settled (or the fold that now holds it) instead of falling to the page.
  const advance = (key: string, keepFocus: boolean) => {
    const keys = pending.map(item => item.fact.key);
    const index = keys.indexOf(key);
    const target = keys[index + 1] ?? keys[index - 1];
    if (!target) {
      if (keepFocus) focusFact(key);
      return;
    }
    onCursor(target);
    if (keepFocus) focusFact(target);
  };

  const quickConfirm = (item: FactView) => {
    const { fact } = item;
    const keepFocus = !!list.current?.contains(document.activeElement);
    void actions.confirmFact(fact.key, fact.value, {
      ...(fact.assertion === "present" || fact.assertion === "absent" ? { assertion: fact.assertion } : {}),
      expectedSourceLineId: fact.sourceLineId
    }).then(success => { if (success) advance(fact.key, keepFocus); });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const row = (event.target as HTMLElement).closest<HTMLElement>("[data-fact]");
    // Keys act on the fact row itself, never on a button or field inside it.
    if (!row || event.target !== row) return;
    const key = row.dataset.fact!;
    if (event.key === "ArrowDown") { event.preventDefault(); move(1); }
    else if (event.key === "ArrowUp") { event.preventDefault(); move(-1); }
    else if (readOnly) return;
    else if (event.key === "Enter" && !event.shiftKey) {
      const item = rows.find(candidate => candidate.fact.key === key);
      if (!armed && item && item.fact.status === "unconfirmed" && item.fact.assertion !== "uncertain" && !busy) {
        event.preventDefault();
        quickConfirm(item);
      } else if (!armed && item && item.fact.status === "conflict" && !lockedValue(key) && !busy) {
        // A conflict is not confirmed as it stands: Enter opens it for the operator to say which answer is right.
        event.preventDefault();
        setEditing(key);
      }
    } else if (event.key.toLowerCase() === "e" && !event.ctrlKey && !event.metaKey && !event.altKey && !lockedValue(key) && !armed && readLetterKeys()) {
      event.preventDefault();
      setEditing(key);
    }
  };

  const open = view.openFacts;
  // One row is in the tab order, with its buttons: the cursor's, or the first. ↑ ↓ move between rows, so a tab stop is not spent on every button of every row.
  const tabStopKey = cursor && rows.some(item => item.fact.key === cursor) ? cursor : rows[0]?.fact.key;
  const renderRow = (item: FactView) => (
    <FactRow key={item.fact.key} item={item} source={sourceOf(item)} active={cursor === item.fact.key} tabStop={tabStopKey === item.fact.key} autoQuote={!compact} busy={busy} readOnly={readOnly}
      actions={actions} editing={!readOnly && editing === item.fact.key}
      onCursor={() => onCursor(item.fact.key)} onEdit={value => setEditing(value ? item.fact.key : undefined)}
      onQuickConfirm={() => quickConfirm(item)} onConfirmed={() => advance(item.fact.key, true)}
      onShowSource={() => onShowSource(item.fact.sourceLineId)} />
  );
  return (
    <section className="op-facts" aria-labelledby="op-facts-h">
      <header className="op-sec-h">
        <h2 id="op-facts-h"><Icon name="list-checks" size={15} />{t("Facts")}</h2>
        <span className="op-sub">
          {total === 0 ? t("none yet") : <><b className="op-sug-n">{open}</b> {readOnly ? t("left unconfirmed") : t("to confirm")} · <b className="op-ok-n">{total - open}</b> {t("settled")}{byYou > 0 && <> ({t("{count} by you", { count: byYou })})</>}</>}
        </span>
        {!readOnly && open > 0 && <span className="op-sub op-push op-hint"><LetterKbd>F</LetterKbd>{letters && t("go to facts")}<kbd className="op-kbd">Enter</kbd>{t("confirm")}</span>}
      </header>
      <div className="op-facts-list" ref={list} onKeyDown={onKeyDown} {...fade}>
        {total === 0 ? (
          <p className="op-empty-line">{t("Facts appear here with their source as the caller speaks.")}</p>
        ) : (
          <>
            {pending.length > 0 && (
              <div className="op-f-group pending" role="group" aria-label={readOnly ? t("Left unconfirmed") : t("To confirm")}>
                <h3 className="op-f-gh pending"><Icon name="sparkles" size={13} />{readOnly ? t("Left unconfirmed") : t("To confirm")}<span className="op-chip sm op-t-violet">{pending.length}</span></h3>
                <ul>{pending.map(renderRow)}</ul>
              </div>
            )}
            {settledCount > 0 && short && (
              <button type="button" className="op-f-fold" aria-expanded={showSettled} onClick={() => setUnfolded(!showSettled)}>
                <Icon name={showSettled ? "chevron-down" : "chevron-right"} size={13} />
                {showSettled ? t("Hide settled facts") : settledCount === 1 ? t("1 settled fact") : t("{count} settled facts", { count: settledCount })}
              </button>
            )}
            {showSettled && settled.map(group => (
              <div key={group.id} className="op-f-group" role="group" aria-label={t(groupMeta[group.id].label)}>
                <h3 className="op-f-gh"><Icon name={groupMeta[group.id].icon} size={13} />{t(groupMeta[group.id].label)}</h3>
                <ul>{group.facts.map(renderRow)}</ul>
              </div>
            ))}
          </>
        )}
      </div>
    </section>
  );
}
