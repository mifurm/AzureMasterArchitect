import { useState } from "react";
import { actualH12026, operatorSecondsPerNotification, sources } from "../../../shared/ministry/core/baseline";
import {
  capacityTightFrom, concurrentCalls, defaultCallVolume, lossOfOneHub, naiveSizingHeadroom, requiredPerHubCapacity, type HubCapacity
} from "../../../shared/ministry/resilience/sovereignty";
import { Bar, Callout, Card, ProvenanceBadge, Slider, SourceList, Stat } from "../core";
import { useI18n } from "../../i18n";

const peakCalls = Math.round(concurrentCalls(defaultCallVolume));
const naivePerHub = Math.ceil((peakCalls / 2) * naiveSizingHeadroom);

const barTone = (capacity: HubCapacity): "mint" | "amber" | "red" =>
  capacity.status === "ok" ? "mint" : capacity.status === "tight" ? "amber" : "red";

const percent = (fraction: number): string => (Number.isFinite(fraction) ? `${Math.round(fraction * 100)}%` : "\u221e");

export function CapacityPanel() {
  const { tr, locale } = useI18n();
  const [calls, setCalls] = useState(peakCalls);
  const [perHub, setPerHub] = useState(naivePerHub);
  const { normal, afterLoss, sizedForLossOfOne } = lossOfOneHub({ callsInProgress: calls, perHubCapacity: perHub });
  const required = requiredPerHubCapacity(calls);
  const number = (value: number, digits = 0) => value.toLocaleString(locale, { maximumFractionDigits: digits });

  return (
    <Card title="Two hubs must be sized for the loss of one" aside="modelled capacity">
      <p className="res-hint">
        {tr("Average demand is the wrong yardstick. If hub A fails, hub B must carry every call in progress; whatever it cannot carry continues without AI.")}
      </p>
      <Slider label="Calls in progress at the peak" value={calls} min={20} max={500} step={1} unit=" calls" provenance="modelled" onChange={setCalls}
        hint={`Default: published Midsummer 2026 volume x published operator time per notification x an assumed intraday peak of ${defaultCallVolume.intradayPeakFactor}, by Little's law.`} />
      <Slider label="Capacity per hub" value={perHub} min={20} max={500} step={1} unit=" calls" provenance="unmeasured" onChange={setPerHub}
        hint={`Default: naive sizing, each hub takes half the peak plus ${Math.round((naiveSizingHeadroom - 1) * 100)}% headroom. GPU benchmarks must replace this.`} />

      <div className="res-stages-head">
        <h4>{tr("Utilisation of the pooled GPUs")}</h4>
        <ProvenanceBadge kind="modelled" />
      </div>
      <div className="res-latency">
        <Bar value={normal.utilisation * 100} max={150} tone={barTone(normal)} label={tr("Both hubs up")}
          trailing={`${percent(normal.utilisation)} · ${number(normal.callsPerHub)} ${tr("calls per hub")}`} />
        <Bar value={Number.isFinite(afterLoss.utilisation) ? afterLoss.utilisation * 100 : 150} max={150} tone={barTone(afterLoss)} label={tr("One hub lost")}
          trailing={`${percent(afterLoss.utilisation)} · ${number(afterLoss.callsPerHub)} ${tr("calls on the survivor")}`} />
      </div>

      <p className="res-hint">{`${tr("Amber from")} ${Math.round(capacityTightFrom * 100)}% ${tr("utilisation, red above 100% (assumed thresholds).")}`}</p>

      <div className="k-grid stats">
        <Stat label="Utilisation, both hubs up" value={percent(normal.utilisation)} tone={normal.status === "ok" ? "good" : normal.status === "tight" ? "warn" : "bad"} provenance="modelled" />
        <Stat label="Utilisation, one hub lost" value={percent(afterLoss.utilisation)} tone={afterLoss.status === "ok" ? "good" : afterLoss.status === "tight" ? "warn" : "bad"} provenance="modelled" />
        <Stat label="Calls without AI after the loss" value={number(afterLoss.unassistedCalls)} tone={afterLoss.unassistedCalls === 0 ? "good" : "bad"}
          sub="Load shed on the surviving hub." provenance="modelled" />
      </div>

      {sizedForLossOfOne ? (
        <Callout tone="good" title="Sized for the loss of one hub">
          {tr("The surviving hub can assist every call in progress at this peak.")}
        </Callout>
      ) : (
        <Callout tone="warn" title="Not sized for the loss of one hub">
          {`${tr("Each hub needs capacity for at least")} ${number(required)} ${tr("calls so that one hub can carry the whole peak.")} ${tr("Until then")} ${number(afterLoss.unassistedCalls)} ${tr("calls would continue without AI.")}`}
        </Callout>
      )}
      <button type="button" className="res-btn res-btn-plain" disabled={perHub >= required} onClick={() => setPerHub(Math.min(500, required))}>
        {tr("Size each hub for the loss of one")}
      </button>

      <div className="res-stages-head">
        <h4>{tr("Where the default peak comes from")}</h4>
        <ProvenanceBadge kind="published" />
      </div>
      <ul className="res-derivation">
        <li>{number(actualH12026.midsummer2026Notifications)} {tr("notifications on Midsummer 2026 (published)")}</li>
        <li>{number(operatorSecondsPerNotification())} {tr("operator seconds per notification, from the published")} {number(actualH12026.notificationsPerOperatorHour, 1)} {tr("per operator hour (all operator work, so an upper bound on call duration)")}</li>
        <li>{number(defaultCallVolume.intradayPeakFactor, 1)} {tr("assumed intraday peak factor (assumption)")}</li>
        <li>{"\u2192"} {number(peakCalls)} {tr("calls in progress (modelled)")}</li>
      </ul>
      <SourceList sources={[sources.statisticsH12026]} />
    </Card>
  );
}
