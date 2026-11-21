import {
  actual2025, actualH12026, costOverCapPercent, interpretedLanguageSharePercent, notBelongingSharePercent, sources,
  targets, throughputUpliftFromHandlingReductionPercent, throughputUpliftNeededPercent
} from "../../shared/ministry/core/baseline";
import { useI18n } from "../i18n";
import { Callout, Card, LabFrame, ProvenanceBadge, SourceList, Stat } from "./core";
import type { LabMeta } from "./core/types";
import "./numbers.css";

export const yourNumbersMeta: LabMeta = {
  id: "your-numbers",
  title: "Your numbers",
  tagline: "Finland's 112 in the Agency's own figures: speed is green, efficiency and language access are where AI must prove itself.",
  kpi: "Performance agreement 2026–29",
  chapter: 1,
  notes: {
    message: "Start with the Ministry's own steering numbers. Answer time is already inside target; the two efficiency KPIs are not, interpreters are the bottleneck for 1,844 calls, and one call in five does not belong to 112.",
    transition: "So the question is not 'can AI answer faster' but 'can it return operator capacity without touching who decides'. Here is the same call, twice."
  }
};

const euro = (value: number) => `€${value.toFixed(1)}`;

export function YourNumbers() {
  const { tr, locale } = useI18n();
  const n = (value: number) => value.toLocaleString(locale);
  const uplift = throughputUpliftNeededPercent();
  const aiUplift = throughputUpliftFromHandlingReductionPercent(0.15);

  return (
    <LabFrame
      eyebrow="Published figures"
      title="Speed is green. Efficiency, language and unneeded load are not."
      subtitle="Everything on this page is published by the Agency, the Ministry or the Government. Nothing is simulated here. The next chapters show what AI would have to move."
    >
      <div className="num-root" data-lab="your-numbers">
        <div className="k-grid stats">
          <Stat label="Mean answer time 2025" tone="good" value={`${actual2025.meanAnswerSeconds} s`}
            sub={`${tr("target below")} ${targets.meanAnswerSecondsBelow} s · H1 2026: ${actualH12026.meanAnswerSeconds} s`} provenance="published" />
          <Stat label="Answered within 30 s" tone="good" value={`${actual2025.answeredWithin30sPercent}%`}
            sub={`${tr("target")} ${targets.answeredWithin30sPercent}% · H1 2026: ${actualH12026.answeredWithin30sPercent}%`} provenance="published" />
          <Stat label="Notifications per duty FTE" tone="bad" value={n(actual2025.notificationsPerDutyFte)}
            sub={`${tr("target")} ${n(targets.notificationsPerDutyFte)} · ${tr("needs")} +${uplift.toFixed(1)}%`} provenance="published" />
          <Stat label="Cost per notification" tone="bad" value={euro(actual2025.costPerNotificationEur)}
            sub={`${tr("cap")} ${euro(targets.costPerNotificationMaxEur)} · +${costOverCapPercent().toFixed(1)}% ${tr("over")}`} provenance="published" />
          <Stat label="Resource utilisation" tone="warn" value={`${actual2025.resourceUtilisationPercent}%`}
            sub={`${actual2025.utilisationByCentrePercent.min}–${actual2025.utilisationByCentrePercent.max}% ${tr("across centres")} · ${tr("attrition")} ${actual2025.attritionPercent}%`} provenance="published" />
          <Stat label="Not 112 business" tone="warn" value={`${notBelongingSharePercent().toFixed(0)}%`}
            sub={`${n(actual2025.notBelongingToEmergencyNumber)} ${tr("notifications")} · ${tr("only")} ${actualH12026.forwardedAsTaskPercent}% ${tr("become a task")}`} provenance="published" />
        </div>

        <div className="k-grid two">
          <Card title="Language: the interpreter is the bottleneck" aside={<ProvenanceBadge kind="published" />}>
            <p className="num-lead">
              <b>{n(actual2025.interpreted.calls)}</b> {tr("calls were interpreted in")} <b>{actual2025.interpreted.languages}</b> {tr("languages in 2025")}
              {" "}(+{Math.round((actual2025.interpreted.calls / actual2025.interpreted.callsPrevYear - 1) * 100)}%).
            </p>
            <ul className="num-bars">
              {(Object.entries(actual2025.interpreted.byLanguage) as [keyof typeof actual2025.interpreted.byLanguage, number][]).map(([name, calls]) => (
                <li key={name}>
                  <span>{name}</span>
                  <i style={{ width: `${(calls / actual2025.interpreted.byLanguage.Russian) * 100}%` }} />
                  <b>{n(calls)} · {interpretedLanguageSharePercent(name).toFixed(0)}%</b>
                </li>
              ))}
            </ul>
            <p className="num-quote">
              “{tr("The challenge in interpreted emergency calls is that the caller hangs up before the interpreter is reached.")}” — <em>{tr("112.fi, translated from Finnish")}</em>.{" "}
              {tr("Connecting an interpreter can take minutes.")}
            </p>
          </Card>

          <Card title="Load the AI could take off the operators" aside={<ProvenanceBadge kind="published" />}>
            <ul className="num-list">
              <li><b>{n(actual2025.emergencyTextMessages)}</b> {tr("emergency text messages in 2025 (")}{(actual2025.emergencyTextMessages / actual2025.emergencyTextMessagesPrevYear).toFixed(1)}× {tr("the year before), mostly unnecessary after registration ended")}</li>
              <li><b>≈80%</b> {tr("of automatic eCall notifications are unnecessary, and eCall is becoming mandatory in new cars")}</li>
              <li><b>{n(actualH12026.midsummer2026Notifications)}</b> {tr("notifications over Midsummer 2026: peaks, not averages, hurt")}</li>
              <li><b>{actualH12026.notificationsPerOperatorHour}</b> {tr("notifications per operator-hour in H1 2026 (7.6 a year earlier)")}</li>
            </ul>
          </Card>
        </div>

        <div className="k-grid two">
          <Card title="What AI would have to move" aside={<ProvenanceBadge kind="modelled" />}>
            <p className="num-lead">
              {tr("A 15% shorter handling time lifts throughput by")} <b>+{aiUplift.toFixed(1)}%</b>
              {" "}{tr("(1 ÷ 0.85 − 1). The gap to the 6,100 target is")} <b>+{uplift.toFixed(1)}%</b>.
            </p>
            <p className="num-muted">
              {tr("That is arithmetic on a hypothesis, not a result: nobody has measured handling-time reduction with AI at the Agency. The training-room pilot exists to measure it.")}
            </p>
            <ol className="num-map">
              <li><b>{tr("Throughput and cost")}</b> → {tr("The same call, twice · The surge twin")}</li>
              <li><b>{tr("Language access")}</b> → {tr("The interpreter bridge")}</li>
              <li><b>{tr("Critical-fact safety")}</b> → {tr("Run the benchmark · Break it on purpose")}</li>
              <li><b>{tr("ERICA availability ≥ 99.996%")}</b> → {tr("Pull the plug")}</li>
              <li><b>{tr("AI Act and the 2027 pilot")}</b> → {tr("Evidence pack · Pilot design")}</li>
            </ol>
          </Card>

          <Card title="How the Ministry itself frames AI" aside={<ProvenanceBadge kind="published" />}>
            <ul className="num-list">
              <li>{tr("AI should not be a plaster on old processes; it is a reason to ask why work is done the way it is.")}</li>
              <li>{tr("Authorities should build shared experimentation environments and break administrative silos by doing.")}</li>
              <li>{tr("“Gliding autonomy”: authority may shift to the machine briefly, but the expert must be able to take the reins back instantly.")}</li>
              <li>{tr("Automation bias and over-trust are system-level risks; cognitive load can rise, not fall.")}</li>
              <li>{tr("74% expect generative AI to improve access to public services, yet 70% want to keep the option of a human.")}</li>
            </ul>
            <SourceList sources={[sources.ministryAiColumn, sources.agenticFinland]} />
          </Card>
        </div>

        <Card title="Dates that frame the pilot" aside={<ProvenanceBadge kind="target" />}>
          <div className="k-grid stats">
            <Stat label="AI mapped, then piloted" value="2026 → 2027" sub="Mittari 5 in the performance agreement" provenance="target" />
            <Stat label="Real-time text goes live" value="28 Jun 2027" sub="Accessibility law; a text channel with no speech-recognition error" provenance="target" />
            <Stat label="AI Act high-risk duties apply" value="2 Dec 2027" sub="Annex III 5(d): emergency-call evaluation and dispatch priority" provenance="target" />
          </div>
        </Card>

        <Callout tone="info" title="How to read this showcase">
          {tr("Every number carries a tag: PUBLISHED figures come from the cited sources; TARGET figures are steering goals or deadlines; MODELLED figures come from an editable model; MEASURED figures were computed by running the code; PILOT WILL MEASURE means it cannot be known from synthetic data.")}
        </Callout>

        <SourceList sources={[
          sources.performanceAgreement, sources.accounts2025, sources.statistics2025, sources.statisticsH12026,
          sources.budget2027, sources.languageService, sources.ecall, sources.rtt, sources.digitalOmnibus
        ]} />
      </div>
    </LabFrame>
  );
}
