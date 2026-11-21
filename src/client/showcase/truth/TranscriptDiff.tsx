import { languages } from "../../../shared/ministry/core/languages";
import type { ChannelOperationType, Recognised } from "../../../shared/ministry/truth/channel";
import type { CorpusLang } from "../../../shared/ministry/truth/types";
import type { FlagPolicy } from "../../../shared/ministry/truth/uncertainty";
import { alignWords, tokenize, type AlignedWord, type WerResult } from "../../../shared/ministry/truth/wer";
import { useI18n } from "../../i18n";
import { ProvenanceBadge } from "../core";
import { percent } from "./format";

const operationLabels: Record<ChannelOperationType, readonly [singular: string, plural: string]> = {
  substitution: ["substitution", "substitutions"],
  deletion: ["deletion", "deletions"],
  insertion: ["insertion", "insertions"],
  merge: ["digit merge", "digit merges"],
  split: ["digit split", "digit splits"],
  truncation: ["cut-off", "cut-offs"],
  "cross-talk": ["cross-talk event", "cross-talk events"]
};

const isUncertain = (text: string, confidence: number, policy: FlagPolicy): boolean =>
  confidence < (/\p{Nd}/u.test(text) ? policy.digitConfidence : policy.tokenConfidence);

/** Reference and transcript side by side with a word-level diff: errors in red, words the recogniser doubts underlined in amber. */
export function TranscriptDiff({ reference, recognised, wer, lang, policy }: {
  reference: string;
  recognised: Recognised;
  wer: WerResult;
  lang: CorpusLang;
  policy: FlagPolicy;
}) {
  const { tr } = useI18n();
  const aligned: AlignedWord[] = alignWords(tokenize(reference), recognised.tokens.map((token) => token.text));
  const direction = languages[lang].rtl ? "rtl" : "ltr";
  const injected = new Map<ChannelOperationType, number>();
  for (const operation of recognised.operations ?? []) injected.set(operation.type, (injected.get(operation.type) ?? 0) + 1);

  return (
    <div className="truth-diff">
      <div>
        <h4>{tr("What the caller said")}</h4>
        <p className="truth-words" lang={lang} dir={direction}>
          {aligned.filter((word) => word.op !== "ins").map((word) => (
            <span key={`r${word.refIndex}`} className={`truth-word${word.op === "match" ? "" : " is-wrong"}${word.op === "del" ? " is-deleted" : ""}`}
              title={word.op === "sub" ? `${tr("heard as")} “${word.hyp}”` : word.op === "del" ? tr("missing from the transcript") : undefined}>
              {word.ref}
              {word.op === "sub" && <span className="truth-sr"> ({tr("misheard")})</span>}
              {word.op === "del" && <span className="truth-sr"> ({tr("missing from the transcript")})</span>}
            </span>
          ))}
        </p>
      </div>
      <div>
        <h4>{tr("What the pipeline received")}</h4>
        <p className="truth-words" lang={lang} dir={direction}>
          {aligned.filter((word) => word.op !== "del").map((word) => {
            const token = recognised.tokens[word.hypIndex!];
            const uncertain = isUncertain(token.text, token.confidence, policy);
            const classes = ["truth-word", word.op === "sub" ? "is-wrong" : "", word.op === "ins" ? "is-wrong is-inserted" : "", uncertain ? "is-uncertain" : ""]
              .filter(Boolean).join(" ");
            return (
              <span key={`h${word.hypIndex}`} className={classes} title={`${tr("confidence")} ${token.confidence.toFixed(2)}`}>
                {word.hyp}
                {word.op === "ins" && <span className="truth-sr"> ({tr("inserted word")})</span>}
                {uncertain && <span className="truth-sr"> ({tr("uncertain")})</span>}
              </span>
            );
          })}
        </p>
      </div>
      <p className="truth-diff-note">
        {tr("Word error rate of this utterance")} {percent(wer.wer)} <ProvenanceBadge kind="measured" /> ({wer.substitutions} {tr("substituted")}, {wer.deletions} {tr("deleted")}, {wer.insertions} {tr("inserted")}).
        {injected.size > 0 && (
          <> {tr("The channel injected")}: {[...injected].map(([type, count]) => `${count} ${tr(operationLabels[type][count === 1 ? 0 : 1])}`).join(", ")}.</>
        )}
        {" "}{tr("Shown lower-cased without punctuation, as word error rate is scored.")}
      </p>
    </div>
  );
}
