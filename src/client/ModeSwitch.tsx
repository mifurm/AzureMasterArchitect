import { useI18n } from "./i18n";
import { useAppMode } from "./mode";
import "./mode-switch.css";

/**
 * The switch between the two ways to use the product: the operator workstation and the guided demo.
 * It is the same control in both headers, so the way back is always where the user last found it.
 */
export function ModeSwitch({ disabled = false }: { disabled?: boolean }) {
  const { t } = useI18n();
  const { mode, setMode } = useAppMode();
  return (
    <div className="mode-switch" role="group" aria-label={t("Application mode")}>
      <button type="button" aria-pressed={mode === "operator"} disabled={disabled} onClick={() => setMode("operator")}>
        {t("Operator")}
      </button>
      <button type="button" aria-pressed={mode === "demo"} disabled={disabled} onClick={() => setMode("demo")}>
        {t("Demo")}
      </button>
    </div>
  );
}
