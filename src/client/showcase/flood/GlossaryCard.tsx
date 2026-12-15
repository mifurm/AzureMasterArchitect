import { defaultOperations } from "../../../shared/ministry/flood/profiles";
import { useI18n } from "../../i18n";
import { Card } from "../core";

/** The words of the lab in plain language, so that nobody has to know the system to read the page. */
export function GlossaryCard() {
  const { t, tr } = useI18n();
  const { overload, signatureBuckets } = defaultOperations;
  const terms: readonly (readonly [string, string])[] = [
    ["Fake call", tr("A call made to tie up the operators or to bring a response that nobody needs. The lab has five kinds, from a silent robot to a convincing hoax.")],
    ["Signature", t("What the telephone network can say about where a call came from without anyone listening: the carrier and the number range. The lab sorts it into {count} buckets.", { count: signatureBuckets })],
    ["Rung", tr("One step of the ladder of defences. Each rung includes everything below it.")],
    ["Overload", t("The duty manager sees that fewer than {share} % of calls have been answered in time for {minutes} minutes.", { share: Math.round(overload.serviceLevelBelow * 100), minutes: Math.round(overload.sustainedSeconds / 60) })],
    ["AI plane", tr("The part of Northstar that answers a silent or doubtful call with an assistant. It never decides: it flags, and a person confirms.")],
    ["Flag", tr("The assistant's note to the operator that a call looks fake. The operator still answers the call and confirms it.")],
    ["Campaign lane", tr("A queue behind the normal one for the calls that carry a detected signature, with a small guaranteed share of service so that nobody waits for ever.")],
    ["Located-first lane", tr("A queue behind the normal one for calls that cannot be placed on a map.")],
    ["Carrier block", tr("The telephone carrier stops forwarding most calls from one origin to 112, and lifts the block when the calls have stopped.")]
  ];
  return (
    <Card title="Words used on this page">
      <dl className="fl-glossary">
        {terms.map(([term, meaning]) => (
          <div key={term}>
            <dt>{tr(term)}</dt>
            <dd>{meaning}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}
