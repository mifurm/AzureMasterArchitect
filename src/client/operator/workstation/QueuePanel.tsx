import { useMemo } from "react";
import { useI18n } from "../../i18n";
import { Icon } from "../icons";
import { buildCallView, type CallView } from "../shift/callView";
import { formatDuration, isOpen, isWaiting, languageCode, nextToAnswer, shiftMetrics, type ShiftCall } from "../shift/model";
import { useNow, useShift, useShiftState } from "../shift/ShiftProvider";
import { Elapsed, formatShortTime, useElapsedSeconds } from "../ui/time";
import { LetterKbd, useLetterShortcut } from "../ui/LetterKbd";
import { answeredPlace, answeredTitle, channelIcon, channelLabel, classificationText, priorityIcon, priorityLabel, waitingTitle } from "./callPresentation";

/** A wait grows louder only when it matters: past the expected answer time, then close to the overflow. */
function WaitTimer({ since }: { since: number }) {
  const seconds = useElapsedSeconds(since);
  return <Elapsed since={since} className={`op-q-timer ${seconds >= 35 ? "urgent" : seconds >= 20 ? "long" : ""}`} />;
}

function WaitingItem({ call, next, onAnswer }: { call: ShiftCall; next: boolean; onAnswer(): void }) {
  const { t, tr } = useI18n();
  const title = tr(waitingTitle(call));
  const ringing = call.template.channel === "voice" || call.template.channel === "ecall";
  const state = ringing ? t("Ringing") : t("Queued");
  return (
    <li className={`op-q-item ${call.template.highPriority ? "p-high" : ""} ${ringing ? "ringing" : ""}`}>
      <button type="button" className="op-q-link" onClick={onAnswer}>
        <span className="op-sr-only">{t("Answer")}: </span>
        <span className="op-q-ch"><Icon name={channelIcon[call.template.channel]} size={16} /></span>
        <span className="op-q-main">
          <span className="op-q-l1">
            <strong className={call.template.channel === "voice" ? "op-num" : ""}>{title}</strong>
            <WaitTimer since={call.arrivedAt} />
          </span>
          <span className="op-q-l2">
            <span className="op-lang" title={tr(call.template.language)}>{languageCode(call.template.language)}</span>
            <span>{state}</span>
            {next && <span className="op-chip sm op-t-accent">{t("Next")}</span>}
            {call.template.highPriority
              ? <span className="op-q-prio op-t-amber"><Icon name="chevrons-up" size={12} />{t("High priority")}</span>
              : call.template.channel !== "voice" && <span className="op-q-chan">{t(channelLabel[call.template.channel])}</span>}
          </span>
        </span>
      </button>
    </li>
  );
}

function OpenItem({ view, focused, onOpen }: { view: CallView; focused: boolean; onOpen(): void }) {
  const { t, tr } = useI18n();
  const { call } = view;
  const answered = answeredTitle(view, tr);
  const title = answered ?? (view.session ? t("Assessing…") : t("Connecting…"));
  const place = answeredPlace(view);
  const held = call.state === "held";
  const ended = call.state === "ended";
  const runtimeHeldAt = useShiftState().runtime[call.id]?.heldAt;
  const state = ended ? t("Wrap-up") : held ? t("On hold") : t("On call");
  return (
    <li className={`op-q-item ${view.priority === "critical" ? "p-critical" : view.priority === "standard" ? "p-low" : view.priority === "urgent" ? "p-high" : ""} ${focused ? "is-active" : ""}`}>
      <button type="button" className="op-q-link" aria-current={focused ? "true" : undefined} onClick={onOpen}>
        <span className={`op-q-ch ${held || ended ? "" : "live"}`}><Icon name={channelIcon[call.template.channel]} size={16} /></span>
        <span className="op-q-main">
          <span className="op-q-l1">
            <strong title={title}>{title}</strong>
            {ended
              ? <span className="op-q-timer">{formatDuration((call.endedAt ?? 0) - (call.answeredAt ?? 0))}</span>
              : held && runtimeHeldAt
                ? <Elapsed since={runtimeHeldAt} className="op-q-timer long" />
                : <Elapsed since={call.answeredAt ?? call.arrivedAt} className="op-q-timer live" />}
          </span>
          <span className="op-q-l2">
            <span className="op-lang" title={tr(call.template.language)}>{languageCode(call.template.language)}</span>
            {held ? <span className="op-q-hold"><Icon name="pause" size={12} />{state}</span>
              : ended ? <span className="op-q-hold"><Icon name="file-text" size={12} />{state}</span>
                : <span className="op-q-live"><i className="op-dot live sm" />{state}</span>}
            {view.priority !== "unassessed" && (
              <span
                className={`op-q-prio ${view.priority === "critical" ? "op-t-red" : view.priority === "urgent" ? "op-t-amber" : ""} ${view.assessmentConfirmed ? "" : "suggest"}`}
                title={view.assessmentConfirmed ? undefined : t("Suggested by the assistant. It becomes firm when you confirm the incident.")}
              >
                <Icon name={view.assessmentConfirmed ? priorityIcon[view.priority] : "sparkles"} size={12} />{t(priorityLabel[view.priority])}
                {!view.assessmentConfirmed && <span className="op-sr-only"> ({t("suggested")})</span>}
              </span>
            )}
          </span>
          {(!ended && (view.decision === "awaiting" || view.byHand)) || place ? (
            <span className="op-q-l3">
              {view.decision === "awaiting" && !ended && <span className="op-q-wait"><Icon name="hourglass" size={12} />{t("Awaiting your decision")}</span>}
              {view.decision !== "awaiting" && view.byHand && !ended && <span className="op-q-wait"><Icon name="alert-circle" size={12} />{view.byHand === "escalated" ? t("Automation stopped · by hand") : t("No unit proposed · by hand")}</span>}
              {place && <span className="op-q-town"><Icon name="map-pin" size={12} /><span>{tr(place)}</span></span>}
            </span>
          ) : null}
        </span>
      </button>
    </li>
  );
}

function RecentItem({ call, view, focused, onOpen }: { call: ShiftCall; view: CallView; focused: boolean; onOpen(): void }) {
  const { t, tr, locale } = useI18n();
  if (call.state === "overflowed") {
    return (
      <li className="op-q-item recent">
        <div className="op-q-link static">
          <span className="op-q-ch"><Icon name="transfer" size={16} /></span>
          <span className="op-q-main">
            <span className="op-q-l1"><strong>{tr(waitingTitle(call))}</strong><span className="op-q-time">{formatShortTime(call.overflowedAt ?? call.arrivedAt, locale)}</span></span>
            <span className="op-q-l2"><span className="op-lang">{languageCode(call.template.language)}</span><span>{t("Handed to ERC {centre}", { centre: call.overflowCentre ?? "" })}</span></span>
          </span>
        </div>
      </li>
    );
  }
  return (
    <li className={`op-q-item recent ${focused ? "is-active" : ""}`}>
      <button type="button" className="op-q-link" aria-current={focused ? "true" : undefined} onClick={onOpen}>
        <span className="op-q-ch"><Icon name="check-circle" size={16} /></span>
        <span className="op-q-main">
          <span className="op-q-l1">
            <strong className="op-num">{view.incidentNumber ?? tr(waitingTitle(call))}</strong>
            <span className="op-q-time">{formatShortTime(call.closedAt ?? call.arrivedAt, locale)}</span>
          </span>
          <span className="op-q-l2"><span>{view.classification ? classificationText(view.classification, tr) : answeredTitle(view, tr) ?? t("Not classified yet")}</span><span className="op-q-prio">{t("Closed")}</span></span>
        </span>
      </button>
    </li>
  );
}

export function QueuePanel({ idleScreen = false }: { idleScreen?: boolean }) {
  const { t, tr } = useI18n();
  const store = useShift();
  const answerKey = useLetterShortcut("A");
  const { calls, runtime, focusId, presence } = useShiftState();
  const now = useNow();
  const metrics = shiftMetrics(calls, now);

  const views = useMemo(() => new Map(calls.map(call => [call.id, buildCallView(call, runtime[call.id])])), [calls, runtime]);
  const waiting = calls.filter(isWaiting).sort((a, b) =>
    Number(!!b.template.highPriority) - Number(!!a.template.highPriority) || a.arrivedAt - b.arrivedAt);
  const mine = calls.filter(call => isOpen(call) || call.state === "ended");
  const recent = calls.filter(call => call.state === "closed" || call.state === "overflowed")
    .sort((a, b) => (b.closedAt ?? b.overflowedAt ?? 0) - (a.closedAt ?? a.overflowedAt ?? 0)).slice(0, 6);
  const next = nextToAnswer(calls);
  // While a live line is on the desk it is the work, and answering another is a choice, so Answer is a quiet button. With no
  // live line (wrap-up, or only a closed call in view) it is the next thing to do and says so. On the idle screen the centre
  // carries the one Answer button, so this one steps aside.
  const hasOwnCall = mine.length > 0;
  const lineOpen = mine.some(call => call.state === "active" || call.state === "held");
  const canAnswer = !!next && presence === "ready";
  const centreAnswers = idleScreen && presence === "ready";
  const nextDescription = next
    ? [tr(waitingTitle(next)), languageCode(next.template.language), next.template.highPriority ? t("High priority") : undefined].filter(Boolean).join(" · ")
    : presence === "break" ? t("You are on a break") : t("No calls waiting");

  return (
    <section className="op-panel op-queue" aria-labelledby="op-queue-h">
      <header className="op-panel-h">
        <h2 id="op-queue-h"><Icon name="list" size={16} />{t("Work queue")}</h2>
      </header>
      <div className="op-q-body">
        {!centreAnswers && (
          <button
            type="button"
            className={`op-btn op-answer ${lineOpen ? "" : hasOwnCall ? "ready" : "primary"}`}
            disabled={!canAnswer}
            aria-keyshortcuts={answerKey}
            data-focus="answer-next"
            data-focus-next="#op-tab-live"
            onClick={() => void store.answerNext()}
          >
            <Icon name="phone-incoming" size={20} />
            <span className="op-answer-text"><strong>{t("Answer next call")}</strong><small>{nextDescription}</small></span>
            <LetterKbd>A</LetterKbd>
          </button>
        )}

        <div className="op-q-group">
          <h3 className="op-q-gh"><span>{t("Waiting")}</span><span className="op-count">{waiting.length}</span>
            {waiting.length > 0 && <span className="op-q-gh-note">{t("longest")} {formatDuration(metrics.longestWaitMs)}</span>}</h3>
          {waiting.length ? (
            <ul className="op-q-list">
              {waiting.map(call => <WaitingItem key={call.id} call={call} next={call.id === next?.id} onAnswer={() => void store.answer(call.id)} />)}
            </ul>
          ) : <p className="op-q-empty">{t("No calls waiting.")}</p>}
        </div>

        {mine.length > 0 && (
          <div className="op-q-group">
            <h3 className="op-q-gh"><span>{t("My calls")}</span><span className="op-count">{mine.length}</span></h3>
            <ul className="op-q-list">
              {mine.map(call => <OpenItem key={call.id} view={views.get(call.id)!} focused={call.id === focusId} onOpen={() => store.open(call.id)} />)}
            </ul>
          </div>
        )}

        {recent.length > 0 && (
          <div className="op-q-group">
            <h3 className="op-q-gh"><span>{t("Recent")}</span><span className="op-count">{recent.length}</span><span className="op-q-gh-note">{t("this shift")}</span></h3>
            <ul className="op-q-list">
              {recent.map(call => <RecentItem key={call.id} call={call} view={views.get(call.id)!} focused={call.id === focusId} onOpen={() => store.focus(call.id)} />)}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
