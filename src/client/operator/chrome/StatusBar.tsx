import type { ReactNode } from "react";
import { detailText, failureText } from "../../database/text";
import { formatElapsed, useDatabase } from "../../database/use-database";
import { useI18n } from "../../i18n";
import { Icon } from "../icons";
import { useHealth, type Level } from "../shift/health";
import { useKeyContext } from "../ui/keyContext";
import { useLetterKeys } from "../letterKeys";
import "../../database/database.css";

type DotTone = "ok" | "warn" | "bad" | "sim" | "none";

const dotClass: Record<DotTone, string> = { ok: "", warn: "warn", bad: "bad", sim: "hollow", none: "off" };

function Item({ tone, label, value, title }: { tone: DotTone; label: string; value: ReactNode; title?: string }) {
  return (
    <span className="op-sb-item" title={title}>
      <i className={`op-dot sm ${dotClass[tone]}`} aria-hidden="true" />
      <span>{label}</span>
      <span className="op-sb-val">{value}</span>
    </span>
  );
}

const toneOf = (level: Level): DotTone =>
  level === "ok" ? "ok" : level === "degraded" ? "warn" : level === "down" ? "bad" : "none";

export function StatusBar({ onTraining }: { onTraining(): void }) {
  const { t } = useI18n();
  const health = useHealth();
  const { context: keys } = useKeyContext();
  const [letters] = useLetterKeys();
  // The server is asked about the database only while storage is down: nothing extra is requested in normal operation.
  const database = useDatabase({ enabled: health.storage === "down" });

  const assistValue = health.assist === "ok" ? t("In service") : health.assist === "degraded" ? t("Degraded") : health.assist === "down" ? t("Offline") : "…";
  const restarting = health.storage === "down" && (database.phase === "starting" || database.phase === "reconnecting");
  const storageValue = health.storage === "ok" ? t("In service")
    : health.storage === "down"
      ? database.phase === "starting" ? `${t("Starting")}${database.elapsed === undefined ? "" : ` ${formatElapsed(database.elapsed)}`}`
        : database.phase === "reconnecting" ? t("Reconnecting") : t("Unavailable")
      : "…";
  const storageDetail = health.storage === "down"
    ? [detailText(database, t), database.failure && failureText(database.failure, t)].filter(Boolean).join(" ") || undefined
    : undefined;
  // What a screen reader hears when the state changes; the clock in the value above is not announced every second. It includes why
  // there is no button where the application may not, or cannot, start the database: the tooltip alone does not reach everybody.
  const announcement = health.storage !== "down" ? "" : database.phase === "starting" ? t("Starting the database")
    : database.phase === "reconnecting" ? t("The database is running") : database.failure ? failureText(database.failure, t)
      : database.phase === "blocked" ? detailText(database, t) ?? "" : "";

  return (
    <footer className="op-statusbar" aria-label={t("System status")}>
      <div className="op-sb-health">
        <Item tone="sim" label={t("Telephony")} value={t("Simulated")} title={t("This environment has no telephony; calls are simulated.")} />
        <Item tone="sim" label="ERICA" value={t("Simulated")} title={t("No ERICA integration: the workstation runs beside it and writes nothing to it.")} />
        <Item tone={toneOf(health.assist)} label={t("AI assist")} value={assistValue} />
        {/* The workstation draws its own schematic maps whatever the platform has configured, so this says what the desk has. */}
        <Item tone="sim" label={t("Maps")} value={t("Schematic")} title={t("The workstation draws schematic maps; it has no street-level base map.")} />
        <Item tone={restarting ? "warn" : toneOf(health.storage)} label={t("Storage")} value={storageValue} title={storageDetail} />
      </div>
      {/* Outside the health group, which the responsive layout hides on a narrow screen: this is the one action the bar offers. */}
      {health.storage === "down" && database.phase === "stopped" && (
        <button type="button" className="op-btn primary sm op-sb-start" data-focus-next="#op-main" onClick={database.start}>
          {t("Start database")}
        </button>
      )}
      <span className="op-sr-only" role="status">{announcement}</span>
      {/* In priority order, laid out right to left: when the bar is narrow, what wraps out of sight is the least needed. */}
      <ul className="op-sb-keys" data-context={keys} aria-label={t("Keyboard shortcuts")}>
        {keys === "armed" && (
          // While an alert waits for its confirmation, Enter means that and nothing else.
          <>
            <li className="armed"><kbd className="op-kbd">Enter</kbd>{t("Confirm alert")}</li>
            <li><kbd className="op-kbd">Esc</kbd>{t("Cancel")}</li>
          </>
        )}
        {keys === "deciding" && <li><kbd className="op-kbd">Shift+Enter</kbd>{t("Alert")}</li>}
        {(keys === "call" || keys === "deciding") && <li><kbd className="op-kbd">Enter</kbd>{t("Confirm fact")}</li>}
        {/* Letter shortcuts are listed only while they work: switched off in the help, or set aside while an alert waits. */}
        {letters && keys !== "armed" && keys !== "deciding" && <li><kbd className="op-kbd">A</kbd>{t("Answer")}</li>}
        {letters && keys !== "armed" && keys !== "none" && <li><kbd className="op-kbd">H</kbd>{t("Hold")}</li>}
        {(keys === "call" || keys === "deciding") && <li><kbd className="op-kbd">↑↓</kbd>{t("Facts")}</li>}
      </ul>
      <button type="button" className="op-sb-train" onClick={onTraining} title={t("Training controls")}>
        <Icon name="alert" size={13} />
        {t("Training environment · synthetic data")}
      </button>
    </footer>
  );
}
