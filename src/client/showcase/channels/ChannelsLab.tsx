import type { ReactNode } from "react";
import {
  autonomyLevels, channelLabels, channelPolicies, classPolicies, contactClasses, contactLabels
} from "../../../shared/ministry/channels/contacts";
import { actual2025, actualH12026, eCall, sources, targets } from "../../../shared/ministry/core/baseline";
import type { Provenance } from "../../../shared/ministry/core/provenance";
import { useI18n } from "../../i18n";
import { Callout, Card, LabFrame, ProvenanceBadge, ProvenanceLegend, SourceList, Stat } from "../core";
import { RttSimulator } from "./RttSimulator";
import "./channels.css";

interface Fact {
  label: string;
  value: string;
  sub: ReactNode;
  provenance: Provenance;
}

type FactChannel = "ecall" | "sms" | "smart-device" | "rtt";

const policyChannels: FactChannel[] = ["ecall", "sms", "smart-device", "rtt"];

export function ChannelsLab() {
  const { tr, locale } = useI18n();
  const n = (value: number) => value.toLocaleString(locale);
  const goLive = new Date(`${targets.realTimeTextDeadline}T12:00:00Z`).toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

  const facts: Record<FactChannel, Fact> = {
    ecall: {
      label: "eCall notifications that are unnecessary",
      value: `≈ ${Math.round(eCall.unnecessaryNotificationShare * 100)}%`,
      sub: "Published by 112.fi in March 2026: false triggers load the centres while real crashes need them.",
      provenance: "published"
    },
    sms: {
      label: "Emergency text messages in 2025",
      value: n(actual2025.emergencyTextMessages),
      sub: `${(actual2025.emergencyTextMessages / actual2025.emergencyTextMessagesPrevYear).toFixed(1)}× ${tr("the")} ${n(actual2025.emergencyTextMessagesPrevYear)} ${tr("of 2024; in the first half of 2026 alone")}: ${n(actualH12026.emergencyTextMessages)}`,
      provenance: "published"
    },
    "smart-device": {
      label: "Smart-device alarms reaching 112",
      value: "no figure",
      sub: "No published Finnish count is in the baseline, so none is shown and none is invented. The pilot measures how many arrive and how many are false.",
      provenance: "unmeasured"
    },
    rtt: {
      label: "Real-time text goes live",
      value: goLive,
      sub: "The deadline for real-time text in emergency notifications. A target and a legal deadline, not an observed result.",
      provenance: "target"
    }
  };

  return (
    <LabFrame
      className="chn"
      eyebrow="More labs · Other ways into 112"
      title="eCall, text, devices and real-time text"
      subtitle="Four channels where a person may be unable to speak. Each has a published fact behind it, and on each the AI may only recommend: it never closes a contact, because silence is not consent."
    >
      <div className="chn-root" data-lab="channels">
        <div className="k-grid chn-channels">
          {policyChannels.map((channel) => {
            const policy = channelPolicies[channel];
            const fact = facts[channel];
            return (
              <Card key={channel} title={channelLabels[channel]} aside={<span className="chn-chip chn-chip-recommend">{policy.maxLevel} · {tr("Recommend-only")}</span>} className={`chn-channel chn-channel-${channel}`}>
                <Stat label={fact.label} value={fact.value} sub={fact.sub} provenance={fact.provenance} tone={fact.provenance === "unmeasured" ? "plain" : "accent"} />
                <div>
                  <h4 className="chn-h4">{tr("The AI may")}</h4>
                  <ul className="chn-plain chn-may">{policy.aiMay.map((item) => <li key={item}>{tr(item)}</li>)}</ul>
                </div>
                <div>
                  <h4 className="chn-h4">{tr("The AI must never")}</h4>
                  <ul className="chn-plain chn-never">{policy.aiMustNever.map((item) => <li key={item}>{tr(item)}</li>)}</ul>
                </div>
              </Card>
            );
          })}
        </div>

        <RttSimulator />

        <Card title="What the AI may do, by class" className="chn-policy">
          <ul className="chn-ladder" aria-label={tr("The autonomy ladder")}>
            {(Object.keys(autonomyLevels) as (keyof typeof autonomyLevels)[]).map((level) => (
              <li key={level}><b>{level} · {tr(autonomyLevels[level].label)}</b><span>{tr(autonomyLevels[level].meaning)}</span></li>
            ))}
          </ul>
          <div className="chn-scroll">
            <table className="k-table chn-table chn-textual">
              <caption className="chn-visually-hidden">{tr("Policy table: what the agent may do per class")}</caption>
              <thead>
                <tr>
                  <th scope="col">{tr("Class")}</th>
                  <th scope="col">{tr("Highest level")}</th>
                  <th scope="col">{tr("May the AI finish it?")}</th>
                  <th scope="col">{tr("Redirect")}</th>
                  <th scope="col">{tr("Never")}</th>
                </tr>
              </thead>
              <tbody>
                {contactClasses.map((cls) => {
                  const policy = classPolicies[cls];
                  return (
                    <tr key={cls} className={cls === "emergency" ? "chn-row-key" : undefined}>
                      <th scope="row">{tr(contactLabels[cls])}<small className="chn-sub">{tr(policy.summary)}</small></th>
                      <td><span className={`chn-chip chn-level-${policy.maxLevel}`}>{policy.maxLevel} · {tr(autonomyLevels[policy.maxLevel].label)}</span></td>
                      <td>{policy.mayContain ? tr("Yes, after the confirm-question and every gate") : tr("No: recommend or hand over")}</td>
                      <td>{policy.redirect.id === "none" ? "–" : `${tr(policy.redirect.label)}${policy.redirect.number ? ` ${policy.redirect.number}` : ""}`}</td>
                      <td>{tr(policy.never)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <small className="chn-muted">
            {tr("Only the voice channel can ever be contained, and only for the four classes marked yes. Redirect targets are described generically on purpose: the only numbers in this lab are 112 and 116 117.")}
          </small>
        </Card>

        <Callout tone="warn" title="What is and is not shown here">
          {tr("The policy table is a design proposal, not an approved procedure. eCall data, device protocols and text-message metadata are not parsed here: the classifier reads text only. Whether these channels contain emergencies the AI would mishandle is exactly what a shadow pilot has to measure.")}
        </Callout>

        <ProvenanceLegend />
        <SourceList sources={[sources.ecall, sources.statistics2025, sources.statisticsH12026, sources.rtt]} />
      </div>
    </LabFrame>
  );
}
