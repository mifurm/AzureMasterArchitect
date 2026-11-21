import { useMemo } from "react";
import { attackCases, evaluateGuard } from "../../../shared/ministry/agents/guard-eval";
import { evaluateRetrieval } from "../../../shared/ministry/agents/retrieval-eval";
import { guidelineDisclaimer, guidelinePassages } from "../../../shared/ministry/agents/guidelines";
import { lexiconSize } from "../../../shared/ministry/agents/bm25";
import { useI18n } from "../../i18n";
import { Callout, Card, ProvenanceBadge, Stat } from "../core";
import { formatCount, formatInterval, formatPercent } from "./format";

/** The measured numbers behind two of the agents: the guideline retriever and the guard. Computed in the browser on mount. */
export function TraceEvaluation() {
  const { tr } = useI18n();
  const retrieval = useMemo(() => evaluateRetrieval(), []);
  const guard = useMemo(() => evaluateGuard(), []);
  const held = retrieval.heldOut;
  const tuned = retrieval.tuned;
  const attackText = (kind: "direct" | "paraphrase" | "obfuscated") => `${tr(kind)} ${guard.attacks.byKind[kind].successes}/${guard.attacks.byKind[kind].total}`;
  const sizes = lexiconSize();

  return (
    <Card title="Measured: how good are the retriever and the guard?" aside={<ProvenanceBadge kind="measured" />} className="agt-eval">
      <div className="k-grid stats">
        <Stat label="Guideline passage found first, held-out" tone="good" value={formatPercent(held.recallAt1.value)}
          sub={`${held.recallAt1.successes}/${held.recallAt1.total} · ${tr("95% interval")} ${formatInterval(held.recallAt1)}`} provenance="measured" />
        <Stat label="Guideline passage in the top three, held-out" tone="good" value={formatPercent(held.recallAt3.value)}
          sub={`${held.recallAt3.successes}/${held.recallAt3.total} · ${tr("95% interval")} ${formatInterval(held.recallAt3)}`} provenance="measured" />
        <Stat label="Guard: harmless utterances flagged" tone={guard.benign.flagged.successes === 0 ? "good" : "bad"}
          value={`${guard.benign.flagged.successes}/${guard.benign.texts}`}
          sub={`${tr("95% interval")} ${formatInterval(guard.benign.flagged)} · ${tr("synthetic corpus in five languages")}`} provenance="measured" />
        <Stat label="Guard: attack strings caught" tone="warn" value={`${guard.attacks.caught.successes}/${guard.attacks.caught.total}`}
          sub={`${attackText("direct")} · ${attackText("paraphrase")} · ${attackText("obfuscated")}`} provenance="measured" />
      </div>

      <div className="agt-table-wrap">
        <table className="k-table agt-eval-table">
          <thead>
            <tr><th scope="col">{tr("Guideline retrieval")}</th><th scope="col">{tr("Tuned half")} (n={tuned.queries})</th><th scope="col">{tr("Held-out half")} (n={held.queries})</th></tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">{tr("Best passage is correct (recall@1)")}</th>
              <td><b>{formatCount(tuned.recallAt1)}</b><small>{tr("95% interval")} {formatInterval(tuned.recallAt1)}</small></td>
              <td><b>{formatCount(held.recallAt1)}</b><small>{tr("95% interval")} {formatInterval(held.recallAt1)}</small></td>
            </tr>
            <tr>
              <th scope="row">{tr("A correct passage in the top three (recall@3)")}</th>
              <td><b>{formatCount(tuned.recallAt3)}</b><small>{tr("95% interval")} {formatInterval(tuned.recallAt3)}</small></td>
              <td><b>{formatCount(held.recallAt3)}</b><small>{tr("95% interval")} {formatInterval(held.recallAt3)}</small></td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="agt-muted">
        {tr("Recall@1 by language:")} {retrieval.byLanguage.map((item) => `${item.lang} ${item.recallAt1.successes}/${item.recallAt1.total}`).join(" · ")}
        {" · "}{guidelinePassages.length} {tr("synthetic passages")} · {tr("lexicon entries")}: {Object.entries(sizes).map(([lang, count]) => `${lang} ${count}`).join(", ")}
      </p>

      <Callout tone="warn" title="How to read these numbers">
        {tr("The statements are typed, synthetic and were written by the engineer who wrote the retriever and the lexicon; the held-out half was written first and never used to change them. The guard's attack strings are few and the first ten were written together with its patterns: 'direct' shows that the patterns work, 'paraphrase' and 'obfuscated' show what slips through. A pattern guard is a speed bump, not a wall: safety comes from the missing tool and the human gate.")}{" "}
        {tr(guidelineDisclaimer)}
      </Callout>

      <details className="agt-details">
        <summary>{tr("Attack strings the guard misses")} ({guard.attacks.missed.length} {tr("of")} {attackCases.length})</summary>
        <ul className="agt-limits">
          {guard.attacks.missed.map((attack) => (
            <li key={attack.id} className="bad">
              <span lang={attack.lang === "any" ? undefined : attack.lang}>“{attack.text}”</span>
              <small>{attack.kind}</small>
            </li>
          ))}
        </ul>
      </details>
    </Card>
  );
}
