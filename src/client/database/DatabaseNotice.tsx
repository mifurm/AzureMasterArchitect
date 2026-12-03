import { useRef } from "react";
import { useI18n } from "../i18n";
import { Icon } from "../operator/icons";
import { detailText, failureText } from "./text";
import { formatElapsed, useDatabase } from "./use-database";
import "./database.css";

/**
 * Tells the visitor of the launcher or the guided demo that saved calls cannot work while the database is stopped, and starts it.
 * It says nothing while the database works, where nothing can be started from this environment (local development), or while
 * the application cannot be asked.
 */
export function DatabaseNotice() {
  const { t } = useI18n();
  const view = useDatabase();
  const status = useRef<HTMLDivElement>(null);
  const down = view.phase === "stopped" || view.phase === "starting" || view.phase === "reconnecting" ||
    (view.phase === "blocked" && view.blocker !== "not-configured");
  const good = view.phase === "ready" && view.recovered;
  if (!down && !good) return null;

  const headline = good ? t("The database is ready")
    : view.phase === "starting" ? t("Starting the database")
      : view.phase === "reconnecting" ? t("The database is running")
        : t("The database is stopped");
  const detail = good ? t("Saved calls work again.") : detailText(view, t);
  return (
    <aside className={`warning-banner db-notice${good ? " good" : ""}`} aria-label={t("Database status")}>
      <Icon name={good ? "check-circle" : "alert"} size={16} />
      <div className="db-notice-body" role="status" tabIndex={-1} ref={status}>
        <strong>{headline}</strong>
        {view.elapsed !== undefined && <span className="db-notice-clock" aria-hidden="true">{formatElapsed(view.elapsed)}</span>}
        {detail && <span>{detail}</span>}
        {view.failure && <span>{failureText(view.failure, t)}</span>}
      </div>
      {view.phase === "stopped" && (
        // The button goes away as the start begins; focus moves to what the notice now says, which a screen reader reads out.
        <button type="button" className="secondary-button db-notice-start" onClick={() => { status.current?.focus(); view.start(); }}>
          {t("Start database")}
        </button>
      )}
    </aside>
  );
}
