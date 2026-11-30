import { useMemo } from "react";
import { useI18n } from "../../i18n";
import { Icon } from "../icons";
import { buildCallView } from "../shift/callView";
import { fleetSummary } from "../shift/fleetSummary";
import { useShiftState } from "../shift/ShiftProvider";
import { ServiceBadge, serviceShort } from "../ui/ServiceBadge";

/** Availability of the synthetic fleet by service, as stacked bars: available, alerted from here, unavailable. */
export function UnitsPanel({ onOpenUnits }: { onOpenUnits(): void }) {
  const { t } = useI18n();
  const { calls, runtime } = useShiftState();
  const rows = useMemo(() => {
    const alerted = new Set<string>();
    for (const call of calls) {
      const unit = buildCallView(call, runtime[call.id]).alertedUnitId;
      if (unit) alerted.add(unit);
    }
    return fleetSummary(alerted);
  }, [calls, runtime]);

  return (
    <section className="op-panel op-units" aria-labelledby="op-units-h">
      <header className="op-panel-h">
        <h2 id="op-units-h" title={t("synthetic fleet")}><Icon name="truck" size={16} />{t("Units")}</h2>
        <button type="button" className="op-btn ghost sm op-push" onClick={onOpenUnits}>{t("All units")}<Icon name="chevron-right" size={13} /></button>
      </header>
      <ul className="op-u-rows">
        {rows.map(row => (
          <li key={row.service}>
            <ServiceBadge service={row.service} size={22} />
            <span className="op-u-name">{t(serviceShort[row.service])}</span>
            <span
              className="op-u-bar"
              role="img"
              aria-label={t("{available} available, {alerted} alerted, {unavailable} unavailable of {total}", {
                available: row.available, alerted: row.alerted, unavailable: row.unavailable, total: row.total
              })}
            >
              <i className="a" style={{ flexGrow: row.available }} />
              <i className="b" style={{ flexGrow: row.alerted }} />
              <i className="c" style={{ flexGrow: row.unavailable }} />
            </span>
            <span className="op-u-n"><b>{row.available}</b><span>/{row.total}</span></span>
          </li>
        ))}
      </ul>
      <p className="op-u-legend">
        <span><i className="a" />{t("available")}</span>
        <span><i className="b" />{t("alerted")}</span>
        <span><i className="c" />{t("unavailable")}</span>
      </p>
    </section>
  );
}
