import { useEffect } from "react";
import { DatabaseNotice } from "./database/DatabaseNotice";
import { DemoApplication } from "./demo/DemoApp";
import { I18nProvider, useI18n } from "./i18n";
import { Launcher } from "./Launcher";
import { ModeProvider, useAppMode, type AppMode } from "./mode";
import { OperatorApp } from "./operator/OperatorApp";
import type { CallAudio } from "./operator/voice/callAudio";
import { useWaitingBadge, useActivePage } from "./operator/titleBadge";
import { ThemeProvider } from "./theme";

/** The tab title names what is open: the workstation page, the guided demo or the launcher. Calls waiting show as a count. */
function useDocumentTitle() {
  const { mode } = useAppMode();
  const { t, language } = useI18n();
  const waiting = useWaitingBadge();
  const page = useActivePage();
  useEffect(() => {
    const count = mode === "operator" && waiting > 0 ? `(${waiting}) ` : "";
    const name = { workstation: t("112 operator workstation"), incidents: t("Incidents"), units: t("Units"), shift: t("Shift") }[page];
    document.title = mode === "operator"
      ? `${count}${name} | Northstar 112`
      : `Northstar 112 | ${t("AI OPERATIONS POC")}`;
  }, [mode, language, t, waiting, page]);
}

function ModeHost({ audio }: { audio?: CallAudio }) {
  const { mode } = useAppMode();
  useDocumentTitle();
  // The workstation reports storage in its own status bar and starts the database from there.
  if (mode === "operator") return <OperatorApp audio={audio} />;
  return (
    <>
      <DatabaseNotice />
      {mode === "demo" ? <DemoApplication /> : <Launcher />}
    </>
  );
}

/** Entry point: the launcher offers the operator workstation and the guided demo; `?mode=` opens one directly. */
export function App({ initialMode, audio }: { initialMode?: AppMode; audio?: CallAudio }) {
  return (
    <ThemeProvider>
      <I18nProvider>
        <ModeProvider initialMode={initialMode}>
          <ModeHost audio={audio} />
        </ModeProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}
