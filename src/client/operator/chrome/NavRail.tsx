import { useI18n } from "../../i18n";
import { Icon, type IconName } from "../icons";
import { buildCallView } from "../shift/callView";
import { isOpen, isWaiting } from "../shift/model";
import { useShiftState } from "../shift/ShiftProvider";

export type Page = "workstation" | "incidents" | "units" | "shift";

const items: { id: Page; icon: IconName; label: "Calls" | "Incidents" | "Units" | "Shift" }[] = [
  { id: "workstation", icon: "monitor", label: "Calls" },
  { id: "incidents", icon: "clipboard", label: "Incidents" },
  { id: "units", icon: "truck", label: "Units" },
  { id: "shift", icon: "calendar", label: "Shift" }
];

export function NavRail({ page, onNavigate }: { page: Page; onNavigate(page: Page): void }) {
  const { t } = useI18n();
  const { calls, runtime } = useShiftState();
  const waiting = calls.filter(isWaiting).length;
  // The decision is the one thing that cannot wait unseen: from any other page, the Calls item says so.
  const deciding = page !== "workstation" && calls.some(call => isOpen(call) && buildCallView(call, runtime[call.id]).decision === "awaiting");
  return (
    <nav className="op-rail op-chrome" aria-label={t("Primary navigation")}>
      {items.map(item => (
        <button
          key={item.id}
          type="button"
          className="op-rail-item"
          aria-current={page === item.id ? "page" : undefined}
          onClick={() => onNavigate(item.id)}
        >
          <Icon name={item.icon} size={20} />
          <span>{t(item.label)}</span>
          {item.id === "workstation" && waiting > 0 && (
            <span className="op-rail-badge" role="img" aria-label={t("{count} waiting", { count: waiting })}>{waiting}</span>
          )}
          {item.id === "workstation" && deciding && <i className="op-dot live op-rail-decide" role="img" aria-label={t("Awaiting your decision")} />}
        </button>
      ))}
    </nav>
  );
}
