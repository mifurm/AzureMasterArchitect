import type { ReactNode } from "react";
import { useI18n } from "../../i18n";
import { Icon } from "../icons";
import { useHealth, type Level } from "../shift/health";
import { useKeyContext } from "../ui/keyContext";
import { useLetterKeys } from "../letterKeys";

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

  const assistValue = health.assist === "ok" ? t("In service") : health.assist === "degraded" ? t("Degraded") : health.assist === "down" ? t("Offline") : "…";
  const storageValue = health.storage === "ok" ? t("In service") : health.storage === "down" ? t("Unavailable") : "…";

  return (
    <footer className="op-statusbar" aria-label={t("System status")}>
      <div className="op-sb-health">
        <Item tone="sim" label={t("Telephony")} value={t("Simulated")} title={t("This environment has no telephony; calls are simulated.")} />
        <Item tone="sim" label="ERICA" value={t("Simulated")} title={t("No ERICA integration: the workstation runs beside it and writes nothing to it.")} />
        <Item tone={toneOf(health.assist)} label={t("AI assist")} value={assistValue} />
        {/* The workstation draws its own schematic maps whatever the platform has configured, so this says what the desk has. */}
        <Item tone="sim" label={t("Maps")} value={t("Schematic")} title={t("The workstation draws schematic maps; it has no street-level base map.")} />
        <Item tone={toneOf(health.storage)} label={t("Storage")} value={storageValue} />
      </div>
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
