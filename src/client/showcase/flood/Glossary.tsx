import { useI18n } from "../../i18n";

/**
 * The words of the lab in plain language, so that nobody has to know the system to read the page. Folded away under the answer:
 * it is for the reader who meets a word they do not know. It holds no figure of its own; the thresholds are in the table of
 * assumptions, with their reasons and their tags.
 */
export function Glossary() {
  const { tr } = useI18n();
  const terms: readonly (readonly [string, string])[] = [
    ["Fake call", "A call made to tie up the operators or to bring a response that nobody needs. The lab has five kinds, from a silent robot to a convincing hoax."],
    ["Signature", "What the telephone network can say about where a call came from without anyone listening: the carrier and the number range. The lab sorts it into a few hundred buckets."],
    ["Rung", "One step of the ladder of defences. Each rung includes everything below it."],
    ["Overload", "The duty manager sees that too few calls have been answered in time, for a while, while many more calls than usual are coming in."],
    ["AI plane", "The part of Northstar that listens to a copy of the calls a person has answered, and flags the doubtful ones. It never decides: a person confirms."],
    ["Flag", "The assistant's note to the operator that a call looks fake. The operator still answers the call and confirms it."],
    ["Campaign lane", "A queue behind the normal one for the calls that carry a detected signature, with a small guaranteed share of service so that nobody waits for ever."],
    ["Located-first lane", "A queue behind the normal one for calls that cannot be placed on a map."],
    ["Carrier block", "The telephone carrier, not Northstar and not the Agency, stops forwarding most calls from one origin to 112, and lifts the block when the calls have stopped. It is a third party's act, and it also cuts off the genuine callers who share that origin."],
    ["Needed a unit", "A genuine caller whose call would have become a task for an authority. It is not every genuine emergency, and not every task is one."]
  ];
  return (
    <details className="fl-details fl-glossary-box">
      <summary>{tr("Words used on this page")}</summary>
      <dl className="fl-glossary">
        {terms.map(([term, meaning]) => (
          <div key={term}>
            <dt>{tr(term)}</dt>
            <dd>{tr(meaning)}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
