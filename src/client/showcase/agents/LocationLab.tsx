import { useEffect, useMemo, useState } from "react";
import {
  compareWithHandset, defaultHandsetThresholds, handsetOverview, locationPolicyId, resolveDetailed, resolverSettings, topCandidates,
  type AddressCandidate, type AmlPoint, type HandsetThresholds
} from "../../../shared/ministry/agents/address";
import { evaluateNoise, evaluateResolver, type NoiseEvaluation, type SplitMetrics } from "../../../shared/ministry/agents/address-eval";
import { entryById, gazetteerDisclaimer, municipalities, municipalityById } from "../../../shared/ministry/agents/gazetteer";
import { formatDistance, haversineMeters, offsetPoint, type LatLon } from "../../../shared/ministry/agents/geo";
import { etaAssumptions, rankSyntheticUnits } from "../../../shared/ministry/agents/units";
import { actual2025, sources } from "../../../shared/ministry/core/baseline";
import { useI18n } from "../../i18n";
import { Bar, Callout, Card, LabFrame, ProvenanceBadge, ProvenanceLegend, Segmented, Slider, SourceList, Stat } from "../core";
import { formatCount, formatInterval, formatPercent } from "./format";
import { LocationSchematic } from "./LocationSchematic";
import { locationPresets } from "./presets";
import "./agents.css";

type AmlMode = "near" | "far" | "off";

/** The municipality centre that is farthest from every candidate, so that a "wrong city" handset position conflicts with all of them. */
const farthestCity = (points: readonly LatLon[]): LatLon =>
  municipalities.reduce((best, municipality) => {
    const reach = Math.min(...points.map((point) => haversineMeters(point, municipality.position)));
    return reach > best.reach ? { reach, position: municipality.position } : best;
  }, { reach: -1, position: municipalities[0].position }).position;

const barTone = (confidence: number): "mint" | "amber" | "grey" =>
  confidence >= resolverSettings.confidentFrom ? "mint" : confidence >= 0.5 ? "amber" : "grey";

function MetricRow({ label, tuned, heldOut, hint }: {
  label: string;
  tuned: { value: number; successes: number; total: number; low: number; high: number };
  heldOut: { value: number; successes: number; total: number; low: number; high: number };
  hint?: string;
}) {
  const { tr } = useI18n();
  return (
    <tr>
      <th scope="row">{tr(label)}{hint && <small>{tr(hint)}</small>}</th>
      <td><b>{formatCount(tuned)}</b><small>{tr("95% interval")} {formatInterval(tuned)}</small></td>
      <td><b>{formatCount(heldOut)}</b><small>{tr("95% interval")} {formatInterval(heldOut)}</small></td>
    </tr>
  );
}

function EvaluationCard() {
  const { tr } = useI18n();
  const evaluation = useMemo(() => evaluateResolver(), []);
  const [noise, setNoise] = useState<NoiseEvaluation | null>(null);
  const [running, setRunning] = useState(false);
  const held: SplitMetrics = evaluation.heldOut;
  const tuned: SplitMetrics = evaluation.tuned;

  const runNoise = () => {
    setRunning(true);
    setTimeout(() => { setNoise(evaluateNoise({ repetitions: 2 })); setRunning(false); }, 30);
  };

  return (
    <Card title="Measured: how often is the resolver right?" aside={<ProvenanceBadge kind="measured" />} className="agt-eval">
      <div className="k-grid stats">
        <Stat label="Top-1 correct, held-out half" tone="good" value={formatPercent(held.top1.value)}
          sub={`${held.top1.successes}/${held.top1.total} · ${tr("95% interval")} ${formatInterval(held.top1)}`} provenance="measured" />
        <Stat label="Top-3 correct, held-out half" tone="good" value={formatPercent(held.top3.value)}
          sub={`${held.top3.successes}/${held.top3.total} · ${tr("95% interval")} ${formatInterval(held.top3)}`} provenance="measured" />
        <Stat label="Equal candidates returned as a tie" tone="accent" value={formatPercent(held.ambiguous.value)}
          sub={`${held.ambiguous.successes}/${held.ambiguous.total} · ${tr("95% interval")} ${formatInterval(held.ambiguous)}`} provenance="measured" />
        <Stat label="Confident (80%+) and wrong, all utterances" tone={evaluation.all.falseConfident.successes === 0 ? "good" : "bad"}
          value={`${evaluation.all.falseConfident.successes}/${evaluation.all.falseConfident.total}`}
          sub={`${tr("95% interval")} ${formatInterval(evaluation.all.falseConfident)}`} provenance="measured" />
      </div>

      <div className="agt-table-wrap">
        <table className="k-table agt-eval-table">
          <thead>
            <tr><th scope="col">{tr("Metric")}</th><th scope="col">{tr("Tuned half")} (n={tuned.utterances})</th><th scope="col">{tr("Held-out half")} (n={held.utterances})</th></tr>
          </thead>
          <tbody>
            <MetricRow label="Top-1 correct" hint="Utterances with one correct address" tuned={tuned.top1} heldOut={held.top1} />
            <MetricRow label="Top-3 correct" tuned={tuned.top3} heldOut={held.top3} />
            <MetricRow label="Ambiguous, returned as a tie" hint="No municipality named, or a shared name" tuned={tuned.ambiguous} heldOut={held.ambiguous} />
            <MetricRow label="No address, none asserted" hint="No candidate scoring 50% or more" tuned={tuned.noAddress} heldOut={held.noAddress} />
            <MetricRow label="Confident and wrong" hint="Top answer 80%+ and wrong, over all utterances" tuned={tuned.falseConfident} heldOut={held.falseConfident} />
          </tbody>
        </table>
      </div>

      <p className="agt-muted">
        {tr("Languages (top-1):")} {evaluation.byLanguage.map((item) => `${item.lang} ${item.top1.successes}/${item.top1.total}`).join(" · ")}
        {" · "}{tr("Median time to resolve one utterance")}: {evaluation.medianResolveMicros < 1000 ? `${Math.round(evaluation.medianResolveMicros)} µs` : `${(evaluation.medianResolveMicros / 1000).toFixed(1)} ms`}
      </p>

      <Callout tone="warn" title="How to read these numbers">
        {tr("The utterances are typed, synthetic and were written by the engineer who wrote the resolver. The held-out half was written before tuning and never used to change it, but it is still an in-house test: it shows the cases we thought of, not real calls, and a real recogniser adds errors this set does not have. With this few cases even 100% only supports 'at least about 93%'. The pilot has to measure it on real, consented calls.")}
      </Callout>

      <details className="agt-details">
        <summary>{tr("What it gets wrong: known limitations")} ({evaluation.outOfScope.utterances})</summary>
        <p className="agt-muted">
          {tr("Written after the first measurement and reported separately. Nothing was changed to make them pass.")}{" "}
          {tr("Confident and wrong:")} <b>{evaluation.outOfScope.falseConfident.successes}</b>/{evaluation.outOfScope.falseConfident.total}.
        </p>
        <ul className="agt-limits">
          {evaluation.outOfScopeOutcomes.map((item) => (
            <li key={item.utterance.id} className={item.outcome === "none-ok" ? "ok" : "bad"}>
              <span lang={item.utterance.lang}>“{item.utterance.text}”</span>
              <small>
                {item.utterance.kinds.join(", ")} → {item.candidates[0] ? `${item.candidates[0].label} ${formatPercent(item.candidates[0].confidence)}` : tr("no address found")}
                {item.falseConfident ? ` · ${tr("CONFIDENT AND WRONG")}` : ""}
              </small>
            </li>
          ))}
        </ul>
        <p className="agt-muted">{tr("The digit-by-digit case is why every house number is read back to the caller: the wrong number looks exactly as sure as a right one.")}</p>
      </details>

      <details className="agt-details">
        <summary>{tr("Stress test: garble the street name")}</summary>
        <p className="agt-muted">{tr("Random character edits in the street word of every unambiguous utterance, seeded and reproducible. Synthetic noise, not the errors of a real recogniser.")}</p>
        <button type="button" className="ghost-button" onClick={runNoise} disabled={running}>{running ? tr("Running…") : tr("Run the noise stress test")}</button>
        {noise && (
          <div className="agt-table-wrap">
            <table className="k-table">
              <thead><tr><th scope="col">{tr("Character edits")}</th><th scope="col">{tr("Top-1 correct")}</th><th scope="col">{tr("Confident and wrong")}</th></tr></thead>
              <tbody>
                {noise.levels.map((level) => (
                  <tr key={level.edits}>
                    <th scope="row">{level.edits}</th>
                    <td><b>{formatCount(level.top1)}</b><small>{tr("95% interval")} {formatInterval(level.top1)}</small></td>
                    <td><b>{level.falseConfident.successes}/{level.falseConfident.total}</b></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="agt-muted">
              {tr("A street name that is not an exact match is capped below 80% by design, which is why 'confident and wrong' stays at zero while accuracy falls. The cap trades accuracy for caution.")}
            </p>
          </div>
        )}
      </details>
    </Card>
  );
}

export function LocationLab({ defaultPreset = "finnish", defaultAml = "near" }: { defaultPreset?: string; defaultAml?: AmlMode }) {
  const { tr } = useI18n();
  const initial = locationPresets.find((item) => item.id === defaultPreset) ?? locationPresets[0];
  const [presetId, setPresetId] = useState(initial.id);
  const [text, setText] = useState(initial.text);
  const [mode, setMode] = useState<AmlMode>(defaultAml);
  const [offset, setOffset] = useState(60);
  const [thresholds, setThresholds] = useState<HandsetThresholds>(defaultHandsetThresholds);
  const [picked, setPicked] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState<{ id: string; houseNumber: number | null; at: string } | null>(null);

  const preset = locationPresets.find((item) => item.id === presetId && item.text === text);
  const result = useMemo(() => resolveDetailed(text, preset ? { lang: preset.lang } : {}), [text, preset]);
  const candidates = result.candidates;
  const ties = useMemo(() => topCandidates(candidates), [candidates]);
  const truthEntry = preset ? entryById(preset.truth) : candidates[0]?.entry;

  const aml = useMemo<AmlPoint | undefined>(() => {
    if (mode === "off" || !truthEntry) return undefined;
    if (mode === "near") {
      const [lat, lon] = offsetPoint(truthEntry.position, offset, 0);
      return { lat, lon, accuracyMeters: 40 };
    }
    const [lat, lon] = farthestCity(candidates.length ? candidates.map((candidate) => candidate.entry.position) : [truthEntry.position]);
    return { lat, lon, accuracyMeters: 60 };
  }, [mode, offset, truthEntry, candidates]);

  const comparisons = useMemo(() => (aml ? compareWithHandset(candidates, aml, thresholds) : []), [aml, candidates, thresholds]);
  const overview = useMemo(() => (aml ? handsetOverview(comparisons) : null), [aml, comparisons]);

  const defaultSelected = ties.length === 1 ? ties[0].entry.id : null;
  const selectedId = picked && candidates.some((candidate) => candidate.entry.id === picked) ? picked : defaultSelected;
  const selected = candidates.find((candidate) => candidate.entry.id === selectedId);

  const inputKey = `${text}|${aml ? `${aml.lat.toFixed(5)},${aml.lon.toFixed(5)}` : "none"}|${thresholds.agreeMeters}|${thresholds.conflictMeters}`;
  useEffect(() => { setConfirmed(null); setPicked(null); }, [inputKey]);

  const confirmedEntry = confirmed ? entryById(confirmed.id) : null;
  const proposal = useMemo(
    () => (confirmedEntry ? rankSyntheticUnits(confirmedEntry.position, ["ALS"]).filter((unit) => unit.eligible).slice(0, 3) : []),
    [confirmedEntry]
  );

  const chooseThresholds = (next: Partial<HandsetThresholds>) =>
    setThresholds((current) => {
      const merged = { ...current, ...next };
      return { ...merged, conflictMeters: Math.max(merged.conflictMeters, merged.agreeMeters + 100) };
    });

  const supportedId = overview && overview.supportedIndex !== null && overview.agreeingCount === 1 ? comparisons[overview.supportedIndex].candidate.entry.id : null;

  const banner = (() => {
    if (!aml) {
      return (
        <Callout tone="warn" title="No handset position">
          {tr("The handset position (AML) is not always available or accurate. Without it the spoken address has no second source: only the operator can verify it, by asking the caller.")}
        </Callout>
      );
    }
    if (!overview || overview.status === "no-candidates") {
      return <Callout tone="warn" title="No address recognised">{tr("No street name of the synthetic gazetteer was found in the speech: ask the caller for the address. The handset position is still shown to the operator.")}</Callout>;
    }
    const nearest = overview.nearestMeters ?? 0;
    if (overview.status === "conflict") {
      return (
        <Callout tone="bad" title="Conflict: the spoken address and the handset position disagree">
          {tr("The nearest candidate is")} <b>{formatDistance(nearest)}</b> {tr("from the handset position, beyond the conflict distance of")} {formatDistance(thresholds.conflictMeters)}.{" "}
          {tr("Do not trust either: ask the caller to repeat the address and where they are before anything else.")}
        </Callout>
      );
    }
    if (overview.status === "handset-prefers-other") {
      return (
        <Callout tone="warn" title="The handset position supports a lower-ranked candidate">
          {tr("The best spoken match is not near the handset. The handset supports")} <b>{comparisons[overview.supportedIndex ?? 0].candidate.label}</b> ({formatDistance(nearest)}).{" "}
          {tr("The operator chooses.")}
        </Callout>
      );
    }
    if (overview.status === "agrees" && ties.length > 1 && !overview.resolvesAmbiguity) {
      return (
        <Callout tone="warn" title="The handset position cannot tell the equal candidates apart">
          {overview.agreeingCount} {tr("of the equally likely candidates are within")} {formatDistance(thresholds.agreeMeters)} {tr("of the handset position. Ask the caller which one.")}
        </Callout>
      );
    }
    if (overview.status === "agrees") {
      return (
        <Callout tone="good" title={overview.resolvesAmbiguity ? "The handset position singles out one of the equal candidates" : "The handset position agrees with the spoken address"}>
          {overview.resolvesAmbiguity
            ? <>{tr("Only")} <b>{comparisons[overview.supportedIndex ?? 0].candidate.label}</b> {tr("is within")} {formatDistance(thresholds.agreeMeters)} ({formatDistance(nearest)}); {tr("the others are far away.")}</>
            : <>{tr("The nearest candidate is")} <b>{formatDistance(nearest)}</b> {tr("from the handset position.")}</>}
          {" "}{tr("Still not confirmed: a human confirms the location.")}
        </Callout>
      );
    }
    return (
      <Callout tone="warn" title="Unclear: between the agree and the conflict distance">
        {tr("The nearest candidate is")} <b>{formatDistance(nearest)}</b> {tr("from the handset position: neither close enough to agree nor far enough to conflict. Ask the caller.")}
      </Callout>
    );
  })();

  const confirm = () => {
    if (!selected) return;
    setConfirmed({ id: selected.entry.id, houseNumber: selected.houseNumber, at: new Date().toLocaleTimeString() });
  };

  const candidateChips = (candidate: AddressCandidate, index: number) => {
    const comparison = comparisons[index];
    const isTie = ties.length > 1 && ties.some((item) => item.entry.id === candidate.entry.id);
    return (
      <span className="agt-chips">
        {isTie && <span className="agt-chip agt-chip-tie">{tr("equally likely")} · 1 {tr("of")} {ties.length}</span>}
        {comparison && <span className={`agt-chip agt-chip-${comparison.verdict}`}>{tr(comparison.verdict)} · {formatDistance(comparison.distanceMeters)}</span>}
        {supportedId === candidate.entry.id && <span className="agt-chip agt-chip-support">★ {tr("handset supports this one")}</span>}
        {candidate.confidence >= resolverSettings.confidentFrom && <span className="agt-chip agt-chip-sure">{tr("score 80%+")}</span>}
      </span>
    );
  };

  return (
    <LabFrame
      className="agt"
      eyebrow="Location truth"
      title="Where is the caller?"
      subtitle="A spoken address is the weak link of a call: inflected Finnish, Finnish and Swedish place names, the same street name in many municipalities, a Ukrainian caller naming a street in Cyrillic. The resolver proposes ranked candidates with reasons and cross-checks the handset position. It never confirms a location: a human does."
    >
      <div className="agt-root" data-lab="location-truth">
        <div className="agt-controls">
          <Segmented label="Example address" value={preset?.id ?? ""}
            options={locationPresets.map((item) => ({ value: item.id, label: item.label }))}
            onChange={(value) => {
              const next = locationPresets.find((item) => item.id === value);
              if (next) { setPresetId(next.id); setText(next.text); }
            }} />
          <label className="agt-field">
            <span>{tr("What the caller said (typed transcript)")}</span>
            <input type="text" value={text} maxLength={300} lang={preset?.lang} spellCheck={false}
              onChange={(event) => setText(event.target.value)} aria-label={tr("Spoken address (typed transcript)")} />
          </label>
          <Segmented<AmlMode> label="Handset position (AML)" value={mode}
            options={[{ value: "near", label: "Near the caller" }, { value: "far", label: "In a different city" }, { value: "off", label: "Not available" }]}
            onChange={setMode} />
        </div>
        {preset && <p className="agt-muted agt-note">{tr(preset.note)}</p>}

        <div className="agt-heard" role="group" aria-label={tr("What the resolver heard")}>
          <span className="agt-heard-title">{tr("Heard")}</span>
          {result.parsed.street
            ? <span className="agt-heard-item">{tr("street")} <b lang={preset?.lang}>“{result.parsed.street.heard}”</b></span>
            : <span className="agt-heard-item agt-dim">{tr("no street name")}</span>}
          {result.parsed.houseNumber
            ? <span className="agt-heard-item">{tr("number")} <b>{result.parsed.houseNumber.value}</b>{result.parsed.houseNumber.heard !== String(result.parsed.houseNumber.value) ? ` (“${result.parsed.houseNumber.heard}”)` : ""}</span>
            : result.parsed.street && <span className="agt-heard-item agt-dim">{tr("no house number")}</span>}
          {result.parsed.municipality
            ? <span className="agt-heard-item">{tr("municipality")} <b>“{result.parsed.municipality.heard}”</b> = {result.parsed.municipality.name}</span>
            : result.parsed.street && <span className="agt-heard-item agt-dim">{tr("no municipality")}</span>}
        </div>

        {banner}

        <div className="agt-loc-grid">
          <Card title="Candidates" aside={<span>{candidates.length} {tr(candidates.length === 1 ? "candidate" : "candidates")} · <ProvenanceBadge kind="modelled" /></span>}>
            {candidates.length === 0
              ? <p className="agt-muted">{tr("No candidate. The resolver found no street name of the synthetic gazetteer in this text.")}</p>
              : (
                <ol className="agt-cands" aria-label={tr("Address candidates")}>
                  {candidates.map((candidate, index) => (
                    <li key={candidate.entry.id} className={`agt-cand${selectedId === candidate.entry.id ? " selected" : ""}${confirmed?.id === candidate.entry.id ? " confirmed" : ""}`}>
                      <label>
                        <input type="radio" name="agt-candidate" checked={selectedId === candidate.entry.id}
                          onChange={() => setPicked(candidate.entry.id)} aria-label={candidate.label} />
                        <span className="agt-cand-main">
                          <span className="agt-cand-title">
                            <b>{candidate.label}</b>
                            {municipalityById(candidate.entry.municipalityId).sv !== municipalityById(candidate.entry.municipalityId).fi &&
                              <small>{municipalityById(candidate.entry.municipalityId).sv}</small>}
                          </span>
                          <Bar value={candidate.confidence * 100} max={100} tone={barTone(candidate.confidence)} trailing={formatPercent(candidate.confidence)} />
                          {candidateChips(candidate, index)}
                        </span>
                      </label>
                      <details open={index === 0 && ties.length === 1}>
                        <summary>{tr("Why")} · {candidate.reasons.length} {tr("reasons")}</summary>
                        <ul className="agt-reasons">{candidate.reasons.map((reason, position) => <li key={position}>{reason}</li>)}</ul>
                      </details>
                    </li>
                  ))}
                </ol>
              )}
            <p className="agt-muted">
              {tr("The score is a heuristic, not a probability: it cannot reach 80% without a named municipality, an exact street name and a house number in range.")}
            </p>
          </Card>

          <div className="agt-side">
            <Card title="Position check" aside={aml ? <ProvenanceBadge kind="measured" /> : undefined}>
              <LocationSchematic candidates={candidates} comparisons={comparisons} aml={aml} thresholds={thresholds}
                selectedId={selectedId} confirmedId={confirmed?.id ?? null} />
              {mode === "near" && truthEntry && (
                <Slider label="Handset offset from the street" value={offset} min={0} max={4000} step={50}
                  format={(value) => formatDistance(value)} hint="Move the handset away from the street to see the verdict change." onChange={setOffset} />
              )}
              <Slider label="Agree up to" value={thresholds.agreeMeters} min={50} max={1000} step={50}
                format={(value) => formatDistance(value)} provenance="modelled" hint="Editable assumption." onChange={(value) => chooseThresholds({ agreeMeters: value })} />
              <Slider label="Conflict beyond" value={thresholds.conflictMeters} min={1000} max={10_000} step={500}
                format={(value) => formatDistance(value)} provenance="modelled" hint="Editable assumption." onChange={(value) => chooseThresholds({ conflictMeters: value })} />
            </Card>
          </div>
        </div>

        <div className="k-grid two">
          <Card title="Operator decision" aside={<span className="agt-human">{tr("HUMAN")}</span>}>
            <p className="agt-muted">
              {selected
                ? <>{tr("Selected:")} <b>{selected.label}</b>. {tr("Nothing happens until the operator confirms.")}</>
                : candidates.length > 1 ? tr("Several candidates are equally likely: the operator picks one, or asks the caller.") : tr("There is nothing to confirm yet.")}
            </p>
            <button type="button" className="primary-button" disabled={!selected} onClick={confirm}>{tr("Confirm location (operator)")}</button>
            {confirmed && confirmedEntry && (
              <Callout tone="good" title="Location confirmed by the operator">
                <b>{confirmedEntry.street}{confirmed.houseNumber !== null ? ` ${confirmed.houseNumber}` : ""}, {municipalityById(confirmedEntry.municipalityId).fi}</b>
                {" · "}{confirmed.at} {tr("(synthetic demo: nothing was sent anywhere)")}
              </Callout>
            )}
          </Card>

          <Card title="Dispatch proposal" aside={<span className="agt-muted">{locationPolicyId}</span>}>
            {!confirmed ? (
              <Callout tone="warn" title="BLOCKED until a human verifies the location">
                {tr("No dispatch proposal until a human verifies the location. This is the existing safety policy POL-LOCATION-003: the demo's dispatch approval also refuses to run without exactly one verified location.")}
              </Callout>
            ) : (
              <>
                <p className="agt-muted"><b>{tr("PROPOSAL ONLY")}</b> · {tr("illustrative: the nearest synthetic ambulances with advanced life support. Nothing is dispatched; a human still approves a proposal (see “Inside the agents”).")}</p>
                <ul className="agt-units">
                  {proposal.map((unit) => (
                    <li key={unit.id}>
                      <b>{unit.id}</b> <span>{unit.label}</span>
                      <small>≈ {unit.etaMinutes} min · {unit.distanceKm} km <ProvenanceBadge kind="modelled" /></small>
                    </li>
                  ))}
                </ul>
                <p className="agt-muted">{tr("Time is straight-line distance at an assumed average speed, plus turn-out time. Not routed.")} ({etaAssumptions.averageSpeedKmh} km/h, {etaAssumptions.turnoutMinutes} min)</p>
              </>
            )}
          </Card>
        </div>

        <EvaluationCard />

        <Callout tone="info" title="Why this is a language problem too">
          {tr("Ukrainian and Russian are the two most interpreted languages at the 112 centres:")} {actual2025.interpreted.byLanguage.Ukrainian} {tr("and")} {actual2025.interpreted.byLanguage.Russian} {tr("interpreted calls in 2025")}{" "}
          <ProvenanceBadge kind="published" />. {tr("Their callers name Finnish streets in Cyrillic, and an interpreter may need minutes to connect. The handset position is the check that does not depend on language, but it is not always available or accurate.")}
        </Callout>
        <p className="agt-muted">{tr(gazetteerDisclaimer)}</p>
        <ProvenanceLegend />
        <SourceList sources={[sources.accounts2025, sources.languageService]} />
      </div>
    </LabFrame>
  );
}
