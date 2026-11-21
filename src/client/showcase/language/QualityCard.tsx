import { useMemo } from "react";
import { languages } from "../../../shared/ministry/core/languages";
import { useI18n } from "../../i18n";
import { Card, ProvenanceBadge, Stat } from "../core";
import { qualitySummary } from "./quality";

const pct = (value: number, digits = 1): string => `${(value * 100).toFixed(digits)}%`;

const limits: readonly string[] = [
  "Only seven labels exist. Text in another language is given the nearest known label. A distant language (German, Turkish, Somali) has few matching function words and is not accepted with confidence; a close relative (Danish or Norwegian next to Swedish, Estonian next to Finnish, Bulgarian next to Russian) stays confidently mislabelled.",
  "Northern Sámi is recognised from text only. Azure cannot transcribe Sámi speech, so in a live call that verdict would have to come from a Sámi-aware component or from the operator.",
  "It reads text, not audio. The training snippets and every figure here are synthetic and say nothing about real 112 audio, accents, stress, background noise or dialect.",
  "The confidence constants were set by hand after looking at truncated held-out sentences and a few unsupported-language sentences, so those results are a design check, not an out-of-sample measurement.",
  "The sentences were written for this proof of concept and have not been reviewed by native speakers."
];

/** Recomputes the identifier's quality on its held-out sentences, right now, and says what that does and does not show. */
export function QualityCard() {
  const { tr, locale } = useI18n();
  const quality = useMemo(() => qualitySummary(), []);
  const n = (value: number) => value.toLocaleString(locale);
  const unsupportedNames = quality.unsupported.byLanguage.map((entry) => entry.code.toUpperCase()).join(" · ");

  return (
    <Card title="How well does the identifier work? Measured just now, on synthetic text" aside={<ProvenanceBadge kind="measured" />}>
      <p className="lng-muted">
        {tr("The real identifier and router were just run in your browser over held-out sentences in the seven languages. They share no sentence with the training text. They are synthetic emergency sentences, not recordings, and not reviewed by native speakers.")}
      </p>

      <div className="k-grid stats lng-quality-tiles">
        <Stat label="Held-out sentences identified correctly" tone="good" provenance="measured"
          value={`${n(quality.correct)} / ${n(quality.total)}`}
          sub={`${pct(quality.accuracy.value)} · ${tr("95% interval")} ${pct(quality.accuracy.low)}–${pct(quality.accuracy.high)}. ${tr("A perfect score on a small synthetic set is not a promise for real calls.")}`} />
        <Stat label="Routed straight to the right route" tone="accent" provenance="measured"
          value={n(quality.routing.direct)}
          sub={`${n(quality.routing.confirm)} ${tr("asked the operator to confirm the language (the safe outcome)")} · ${n(quality.routing.misrouted)} ${tr("misrouted")}`} />
        <Stat label="First five words only" provenance="measured"
          value={`${n(quality.fragments.correct)} / ${n(quality.fragments.total)}`}
          sub={`${n(quality.fragments.wrongNotAsked)} ${tr("wrong answers that were not turned into a question to the caller")}`} />
        <Stat label="Languages it does not know" provenance="measured"
          value={`${n(quality.unsupported.guarded)} / ${n(quality.unsupported.total)}`}
          sub={`${tr("sentences in")} ${unsupportedNames} ${tr("were not routed as a supported language (distant languages only)")}`} />
        <Stat label="With 10% random letter errors" provenance="measured"
          value={pct(quality.noise.mean)}
          sub={`${tr("mean of three seeds")}: ${quality.noise.runs.map((run) => pct(run)).join(", ")}. ${tr("Random errors stand in for recogniser mistakes.")}`} />
      </div>

      <table className="k-table lng-quality">
        <caption>{tr("Per language, on the held-out sentences")}</caption>
        <thead>
          <tr>
            <th scope="col">{tr("Language")}</th>
            <th scope="col">{tr("Sentences")}</th>
            <th scope="col">{tr("Identified correctly")}</th>
            <th scope="col">{tr("Routed directly")}</th>
            <th scope="col">{tr("Asked to confirm")}</th>
            <th scope="col">{tr("Misrouted")}</th>
          </tr>
        </thead>
        <tbody>
          {quality.byLanguage.map((row) => (
            <tr key={row.lang}>
              <th scope="row">{tr(languages[row.lang].englishName)}</th>
              <td>{row.total}</td>
              <td>{row.correct} ({pct(row.correct / row.total, 0)})</td>
              <td>{row.direct}</td>
              <td>{row.confirm}</td>
              <td className={row.misrouted > 0 ? "lng-bad" : ""}>{row.misrouted}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="k-grid two">
        <div>
          <h4 className="lng-subhead">{tr("What this does not show: the engineer's stated limits")}</h4>
          <ul className="lng-limits">
            {limits.map((limit) => <li key={limit}>{tr(limit)}</li>)}
          </ul>
        </div>
        <div className="lng-pilot">
          <h4 className="lng-subhead">{tr("Not known yet")} <ProvenanceBadge kind="unmeasured" /></h4>
          <ul className="lng-limits">
            <li>{tr("Language identification on real telephony audio: accents, stress, background noise, mobile codecs.")}</li>
            <li>{tr("Recogniser errors upstream of the identifier on real calls, and Arabic dialects in particular.")}</li>
            <li>{tr("Finland-Swedish and Northern Sámi speech, for which Azure offers no locale or no language at all.")}</li>
            <li>{tr("How operators and callers react when the system asks to confirm the language.")}</li>
          </ul>
        </div>
      </div>
    </Card>
  );
}
