import { useMemo, useRef, useState } from "react";
import type { Channel } from "../../../shared/ministry/channels/contacts";
import type { EvalItem } from "../../../shared/ministry/channels/eval-set";
import { defaultEvaluation } from "../../../shared/ministry/channels/evaluate";
import {
  actual2025, actualH12026, notBelongingSharePercent, operatorSecondsPerNotification, sources
} from "../../../shared/ministry/core/baseline";
import { useI18n } from "../../i18n";
import { Callout, LabFrame, ProvenanceLegend, SourceList, Stat } from "../core";
import { ContactTester } from "./ContactTester";
import { EvaluationPanel } from "./EvaluationPanel";
import { ValuePanel } from "./ValuePanel";
import { defaultExampleId, testerExamples } from "./examples";
import { usePrefersReducedMotion } from "./useReducedMotion";
import "./channels.css";

export function NonUrgentLab({ initialExampleId = defaultExampleId }: { initialExampleId?: string }) {
  const { tr, locale } = useI18n();
  const n = (value: number) => value.toLocaleString(locale);
  const evaluation = useMemo(() => defaultEvaluation(), []);
  const start = testerExamples.find((example) => example.id === initialExampleId) ?? testerExamples[0];
  const [text, setText] = useState(start.text);
  const [channel, setChannel] = useState<Channel>(start.channel);
  const testerRef = useRef<HTMLDivElement>(null);
  const reduced = usePrefersReducedMotion();

  const all = evaluation.all;
  const fc = all.falseContainment;
  const tryItem = (item: EvalItem) => {
    setText(item.text);
    setChannel(item.channel === "rtt" ? "voice" : item.channel);
    testerRef.current?.scrollIntoView?.({ behavior: reduced ? "auto" : "smooth", block: "start" });
  };

  return (
    <LabFrame
      className="chn"
      eyebrow="More labs · Contacts that do not belong"
      title="The calls that do not belong"
      subtitle={`${tr("Published")}: ${notBelongingSharePercent().toFixed(0)}% ${tr("of what reaches 112 does not belong there. An AI that safely recognises the obvious ones could return operator time. One contained emergency is unacceptable, so the number to read first is false containment.")}`}
    >
      <div className="chn-root" data-lab="non-urgent">
        <div className="k-grid stats chn-headline">
          <Stat label="Do not belong at 112, 2025" tone="warn" value={n(actual2025.notBelongingToEmergencyNumber)}
            sub={`${notBelongingSharePercent().toFixed(0)}% ${tr("of all notifications")} · ${tr("first half of 2026")}: ${n(actualH12026.notBelongingToEmergencyNumber)}`}
            provenance="published" />
          <Stat label="False containment" tone={fc.count === 0 ? "good" : "bad"} value={`${fc.count} / ${fc.of}`}
            sub={`${tr("emergencies contained. 95% upper bound")} ${(fc.high * 100).toFixed(1)}% · ${tr("0 is not proof of zero")}`}
            provenance="measured" />
          <Stat label="Emergencies escalated to a human" tone={all.escalationRecall.count === all.emergencies ? "good" : "bad"}
            value={`${all.escalationRecall.count} / ${all.emergencies}`}
            sub={all.escalationRecall.count === all.emergencies
              ? "every one, in both halves of the synthetic set"
              : `${all.emergencies - all.escalationRecall.count} ${tr("were not escalated. Read the table below.")}`}
            provenance="measured" />
          <Stat label="Contained safely (held-out half)" tone="accent" value={`${Math.round(evaluation.heldOut.containment.value * 100)}%`}
            sub={`${tr("of the contacts the policy lets the AI finish. Tuned half")}: ${Math.round(evaluation.tuned.containment.value * 100)}%`}
            provenance="measured" />
          <Stat label="Operator time per notification, all kinds" tone="plain" value={`${Math.round(operatorSecondsPerNotification())} s`}
            sub="3,600 s divided by the published notifications per operator hour: an upper reference, not the time of these contacts" provenance="published" />
        </div>

        <h3 className="chn-section">{tr("1 · Try a contact")}</h3>
        <div ref={testerRef}>
          <ContactTester text={text} channel={channel} onChange={(next) => {
            if (next.text !== undefined) setText(next.text);
            if (next.channel !== undefined) setChannel(next.channel);
          }} />
        </div>

        <h3 className="chn-section">{tr("2 · What the logic measured on a synthetic set")}</h3>
        <EvaluationPanel onTry={tryItem} />

        <h3 className="chn-section">{tr("3 · What it would be worth: modelled")}</h3>
        <ValuePanel />

        <Callout tone="warn" title="What none of this proves">
          {tr("The set is synthetic and written by the people who wrote the lexicon, so both share the same blind spots. The class mix is balanced for testing and says nothing about the real mix of what reaches 112. There is no audio and no speech recognition here, only text. Confidence is an evidence ratio, not a probability. A shadow pilot on real traffic, with a human deciding every contact, is the only way to measure false containment, containment and the real handling time.")}
        </Callout>

        <ProvenanceLegend />
        <SourceList sources={[sources.statistics2025, sources.statisticsH12026, sources.accounts2025, sources.performanceAgreement]} />
      </div>
    </LabFrame>
  );
}
