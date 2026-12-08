import { useEffect, useRef, useState } from "react";
import { useI18n } from "../i18n";
import { HealthProvider } from "./shift/health";
import { OperatorIdentityProvider } from "./shift/identity";
import { nextToAnswer, isOpen, isWaiting, type ShiftCall } from "./shift/model";
import { ShiftProvider, useShift, useShiftState } from "./shift/ShiftProvider";
import type { CallAudio } from "./voice/callAudio";
import { CallStrip } from "./chrome/CallStrip";
import { HelpDialog } from "./chrome/HelpDialog";
import { NavRail, type Page } from "./chrome/NavRail";
import { StatusBar } from "./chrome/StatusBar";
import { Toasts } from "./chrome/Toasts";
import { TopBar } from "./chrome/TopBar";
import { TrainingDialog } from "./chrome/TrainingDialog";
import { IncidentsPage } from "./pages/IncidentsPage";
import { ShiftPage } from "./pages/ShiftPage";
import { UnitsPage } from "./pages/UnitsPage";
import { setActivePage, setWaitingBadge } from "./titleBadge";
import { useKeyboardContinuity } from "./ui/continuity";
import { focusSoon, showDecisionEvent } from "./ui/focus";
import { KeyContextProvider, useKeyContext } from "./ui/keyContext";
import { useHotkeys } from "./useHotkeys";
import { waitingTitle } from "./workstation/callPresentation";
import { Workstation } from "./workstation/Workstation";
import "./operator.css";
import "./workstation.css";
import "./pages.css";
import "./overlays.css";
import "./responsive.css";

/**
 * A call that arrives has to be noticed on any page, by ear as well as by eye: the tab title carries the count, and a
 * live region says who is calling. Calls already waiting on the first render would not be announced (a shift starts empty,
 * so every call is an arrival).
 */
function useIncomingCue(calls: readonly ShiftCall[]): { text: string; nonce: number } {
  const { t, tr } = useI18n();
  const waiting = calls.filter(isWaiting);
  const ids = waiting.map(call => call.id).join(",");
  const known = useRef<Set<string> | undefined>(undefined);
  const [cue, setCue] = useState({ text: "", nonce: 0 });

  useEffect(() => {
    setWaitingBadge(waiting.length);
    return () => setWaitingBadge(0);
  }, [waiting.length]);

  useEffect(() => {
    const before = known.current;
    known.current = new Set(ids ? ids.split(",") : []);
    if (!before) return;
    const arrived = waiting.filter(call => !before.has(call.id));
    if (!arrived.length) return;
    const [first] = arrived;
    const text = arrived.length > 1
      ? t("{count} new calls are waiting.", { count: arrived.length })
      : `${t("Incoming call: {caller}", { caller: tr(waitingTitle(first)) })}${first.template.highPriority ? `. ${t("High priority")}` : ""}`;
    setCue(current => ({ text, nonce: current.nonce + 1 }));
  }, [ids]); // eslint-disable-line react-hooks/exhaustive-deps

  return cue;
}

function Console() {
  const { t } = useI18n();
  const store = useShift();
  const { calls, presence } = useShiftState();
  const { context: keys } = useKeyContext();
  const [page, setPage] = useState<Page>("workstation");
  const [dialog, setDialog] = useState<"help" | "training">();
  const callOnDesk = calls.some(call => isOpen(call) || call.state === "ended");
  const showStrip = page !== "workstation" && callOnDesk;
  const incoming = useIncomingCue(calls);
  useKeyboardContinuity();

  useEffect(() => {
    setActivePage(page);
    return () => setActivePage("workstation");
  }, [page]);

  useHotkeys([
    // While an alert waits for its confirmation the help would only run the clock out behind a dialog, like A, H and F.
    { key: "?", when: keys !== "armed", handler: () => setDialog("help") },
    {
      key: "a",
      // Answering puts the call on the desk on hold, so it waits while an alert is armed and the operator is deciding.
      when: presence === "ready" && keys !== "armed" && keys !== "deciding" && !!nextToAnswer(calls),
      handler: () => { setPage("workstation"); void store.answerNext(); }
    }
  ]);

  return (
    <div className="op-app">
      <a
        className="op-skip"
        href="#op-main"
        onClick={event => {
          event.preventDefault();
          // With a call open the way past the chrome and the queue is to the call itself; otherwise the page.
          (document.querySelector<HTMLElement>('[role="tablist"] [role="tab"][aria-selected="true"]') ?? document.getElementById("op-main"))?.focus();
        }}
      >{t("Skip to the workspace")}</a>
      {keys === "deciding" && (
        // The alert is the last stop in the call column's order; a response waiting for the operator is the one thing worth jumping to.
        <a
          className="op-skip"
          href="#op-prop-h"
          onClick={event => {
            event.preventDefault();
            // On a narrow window the decision is one of three panes: bring it forward before looking for its button.
            window.dispatchEvent(new Event(showDecisionEvent));
            focusSoon(".op-u-decide .op-btn.alert");
          }}
        >{t("Skip to the response proposal")}</a>
      )}
      <TopBar onNavigate={setPage} onHelp={() => setDialog("help")} onTraining={() => setDialog("training")} />
      <div className="op-shell">
        <NavRail page={page} onNavigate={setPage} />
        <main className="op-page" id="op-main" tabIndex={-1} data-strip={showStrip}>
          {showStrip && <CallStrip onReturn={() => setPage("workstation")} />}
          {page === "workstation" && <Workstation onOpenUnits={() => setPage("units")} />}
          {page === "incidents" && <IncidentsPage />}
          {page === "units" && <UnitsPage />}
          {page === "shift" && <ShiftPage />}
        </main>
      </div>
      <StatusBar onTraining={() => setDialog("training")} />
      <Toasts />
      <div className="op-sr-only" role="status">{incoming.text && <p key={incoming.nonce}>{incoming.text}</p>}</div>
      {dialog === "help" && <HelpDialog onClose={() => setDialog(undefined)} />}
      {dialog === "training" && <TrainingDialog onClose={() => setDialog(undefined)} />}
    </div>
  );
}

/** The 112 operator workstation: a simulated shift worked through the real API. */
export function OperatorApp({ audio }: { audio?: CallAudio }) {
  return (
    <OperatorIdentityProvider>
      <HealthProvider>
        <ShiftProvider audio={audio}>
          <KeyContextProvider>
            <Console />
          </KeyContextProvider>
        </ShiftProvider>
      </HealthProvider>
    </OperatorIdentityProvider>
  );
}
