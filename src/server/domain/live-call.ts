import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type {
  AuditEvent,
  CallGap,
  Fact,
  HumanRole,
  IncidentRecord,
  IncidentRecordField,
  LiveTranscriptInput,
  Scenario,
  ShadowReviewInput,
  SimulationSession,
  TranscriptLine
} from "../../shared/types.js";
import { createSession, flagDispatchReview, rankResponseUnits, SimulationError } from "./simulation.js";
import { liveRequiredCapabilities, mayBePresent } from "../../shared/resources.js";
import { extractLiveFacts, isExtractionLanguage, polishNotSure } from "./live-facts.js";

const event = (
  actor: AuditEvent["actor"],
  action: string,
  detail: string,
  level: AuditEvent["level"] = "info",
  evidence?: string
): AuditEvent => ({
  id: randomUUID(), timestamp: new Date().toISOString(), actor, action, detail, level, evidence
});

const uncertainPattern = new RegExp(`not sure|uncertain|en tiedä|epävarma|vet inte|osäker|${polishNotSure}`, "iu");
// Polish word order is free ("Z człowiekiem chcę porozmawiać") and the person may be a human, an operator, a dispatcher or
// someone: a word of talking or connecting, then z or na and who, in either order.
const polishTalk = String.raw`(?:rozmow|rozmawia|porozmawia|m[óo]wi|po[łl][ąa]cz|prze[łl][ąa]cz)\p{L}*`;
const polishPerson = String.raw`(?:człowiek|operator|osob|dyspozytor|konsultant|pracownik|kim(?:ś|kolwiek))\p{L}*`;
const polishHuman = String.raw`(?<![\p{L}])(?:${polishTalk}(?:\s+\p{L}+){0,3}?\s+(?:z|na)\s+(?:\p{L}+\s+)?${polishPerson}|(?:z|na)\s+(?:\p{L}+\s+)?${polishPerson}(?:\s+\p{L}+){0,3}?\s+${polishTalk})`;
const humanPattern = new RegExp(`(?:speak|talk) to (?:a )?(?:human|operator)|ihmiselle|päivystäjälle|tala med (?:en )?(?:människa|operatör)|${polishHuman}`, "iu");
const incidentFactKeys = new Set(["symptoms", "condition", "breathing", "hazards", "bleeding", "collapse"]);
const scriptResponses = {
  English: "This is a synthetic automated information demonstration. A human can take over at any time. For lost-property enquiries, consult the municipal service directory. No emergency decision or live referral is made.",
  Finnish: "Tämä on synteettinen automaattinen tiedotusdemo. Ihminen voi ottaa käsittelyn vastuulleen milloin tahansa. Löytötavara-asioissa katso kunnan palveluhakemistoa. Hätätilanteesta ei tehdä päätöstä eikä todellista palveluohjausta tehdä.",
  Swedish: "Detta är en syntetisk demonstration av automatiserad information. En människa kan ta över när som helst. För hittegods, se kommunens servicekatalog. Inget beslut om en nödsituation eller någon verklig hänvisning görs.",
  Polish: "To jest syntetyczna, zautomatyzowana demonstracja informacyjna. Człowiek może przejąć rozmowę w dowolnym momencie. W sprawie rzeczy znalezionych prosimy skorzystać z miejskiego katalogu usług. Nie podejmuje się żadnej decyzji w sprawie zagrożenia ani rzeczywistego przekierowania."
};
const normalizePhrase = (text: string) => text.toLowerCase().replace(/[.,!?]/gu, "").replace(/\s+/gu, " ").trim();
type ScriptPhrases = Record<keyof typeof scriptResponses, ReadonlySet<string>>;
const scriptIntents: ScriptPhrases = {
  English: new Set(["i need lost property information", "lost property information please", "lost property", "lost-property information"]),
  Finnish: new Set(["tarvitsen löytötavaratietoja", "löytötavarat"]),
  Swedish: new Set(["jag behöver information om hittegods", "hittegods"]),
  Polish: new Set(["potrzebuję informacji o rzeczach znalezionych", "informacja o rzeczach znalezionych", "rzeczy znalezione"])
};
const scriptAcknowledgements: ScriptPhrases = {
  English: new Set(["thank you", "thank you that is all", "thank you that's all", "that is all", "that's all"]),
  Finnish: new Set(["kiitos"]),
  Swedish: new Set(["tack"]),
  Polish: new Set(["dziękuję", "dziękuję to wszystko", "to wszystko"])
};
const matchesScript = (
  input: Pick<TranscriptLine, "original" | "translated" | "language" | "translationLanguage">,
  phrases: ScriptPhrases
) => {
  if (!isExtractionLanguage(input.language) || !phrases[input.language].has(normalizePhrase(input.original))) return false;
  return !input.translated || (isExtractionLanguage(input.translationLanguage) &&
    phrases[input.translationLanguage].has(normalizePhrase(input.translated)));
};

const mergeFact = (facts: Fact[], incoming: Fact): Fact[] => {
  const previous = facts.find(item => item.key === incoming.key);
  if (!previous) return [...facts, incoming];
  if (previous.value === incoming.value && previous.assertion === incoming.assertion && incoming.status !== "conflict") return facts;
  return facts.map(item => item.key !== incoming.key ? item : {
    ...incoming,
    status: "conflict",
    history: [
      ...(item.history ?? []),
      { value: item.value, confidence: item.confidence, status: item.status, sourceLineId: item.sourceLineId, assertion: item.assertion },
      ...(incoming.history ?? [])
    ]
  });
};

const syntheticLocations = [
  { match: /mannerheimintie\s*20/iu, label: "Mannerheimintie 20, 00100 Helsinki", coordinates: [60.1719, 24.9325] as [number, number] },
  { match: /aurakatu\s*12/iu, label: "Aurakatu 12, 20100 Turku", coordinates: [60.4518, 22.2666] as [number, number] }
];

const hasNonUrgentDisposition = (session: SimulationSession) =>
  session.nonUrgent?.state === "active" || session.nonUrgent?.state === "completed";

const assessGaps = (session: SimulationSession, providerProblem?: string): CallGap[] => {
  const required: Omit<CallGap, "status">[] = [];
  const shadow = session.assistanceMode === "shadow";
  if (!shadow && session.nonUrgent?.state === "active") {
    required.push({
      id: "nonurgent:acknowledgement", kind: "fact",
      assessment: "The caller has not acknowledged the bounded script; automated completion is not established.",
      sourceLineIds: session.transcript.filter(line => line.source === "script").map(line => line.id)
    });
  }
  if (!shadow && !hasNonUrgentDisposition(session) && !session.facts.some(fact =>
    incidentFactKeys.has(fact.key) && fact.assertion !== "absent" && fact.assertion !== "uncertain")) {
    required.push({
      id: "fact:incident", kind: "fact", assessment: "The incident and required response capability are not established.",
      sourceLineIds: session.transcript.filter(line => line.speaker === "Caller").map(line => line.id)
    });
  }
  for (const fact of shadow ? [] : session.facts) {
    if (fact.status === "conflict" || (incidentFactKeys.has(fact.key) && fact.status !== "confirmed")) {
      required.push({
        id: `fact:${fact.key}`, kind: "fact",
        assessment: `${fact.label} requires explicit operator confirmation.`,
        sourceLineIds: [fact.sourceLineId, ...(fact.history ?? []).map(item => item.sourceLineId)]
      });
    }
  }
  if (!shadow && !hasNonUrgentDisposition(session) && !session.locations.some(location => location.verified)) {
    required.push({
      id: "location", kind: "location", assessment: "No location has been explicitly verified by the operator.",
      sourceLineIds: session.facts.filter(fact => fact.key === "location").map(fact => fact.sourceLineId)
    });
  }
  if (!shadow && session.facts.some(fact => incidentFactKeys.has(fact.key)) &&
      !session.resources.some(unit => unit.eligible)) {
    required.push({
      id: "resource", kind: "resource", assessment: "No suitable synthetic resource is available; human handling is required.",
      sourceLineIds: session.facts.filter(fact => incidentFactKeys.has(fact.key)).map(fact => fact.sourceLineId)
    });
  }
  if (providerProblem) required.push({
    id: "provider", kind: "provider", assessment: providerProblem, sourceLineIds: session.transcript.slice(-1).map(line => line.id)
  });
  else {
    const unresolvedProvider = session.gaps?.find(gap => gap.id === "provider" && gap.status === "open");
    if (unresolvedProvider) required.push(unresolvedProvider);
  }
  if (session.protocolEvidence?.status === "conflict") {
    required.push({
      id: "protocol:conflict", kind: "protocol", assessment: session.protocolEvidence.explanation,
      sourceLineIds: session.gaps?.find(gap => gap.id === "protocol:conflict")?.sourceLineIds ?? []
    });
  }
  const dispatchReview = session.gaps?.find(gap => gap.id === "dispatch:review" && gap.status === "open");
  if (dispatchReview) required.push(dispatchReview);
  const current = new Map(required.map(gap => [gap.id, gap]));
  const previous = session.gaps ?? [];
  return [
    ...required.map(gap => {
      const old = previous.find(item => item.id === gap.id);
      return { ...gap, status: "open" as const, ...(old?.action ? { action: old.action } : {}) };
    }),
    ...previous.filter(gap => !current.has(gap.id)).map(gap => gap.status === "open" ? {
      ...gap, status: "resolved" as const, check: "The latest call evidence no longer satisfies this gap condition.",
      adjustment: "Retain the previous assessment and review remaining gaps; resolution does not authorize resuming automation."
    } : gap)
  ];
};

const draftRecord = (session: SimulationSession): IncidentRecord => {
  const byKey = (key: string) => session.facts.find(fact => fact.key === key);
  const caller = byKey("caller");
  const callback = byKey("callback");
  const location = byKey("location");
  const people = byKey("people");
  const hazards = byKey("hazards");
  const statements = session.transcript.filter(line => line.speaker === "Caller");
  const values: Record<IncidentRecordField, string> = {
    classification: session.assistanceMode === "shadow" ? "Synthetic shadow draft — not an operational classification" :
      hasNonUrgentDisposition(session) ? "Non-urgent / municipal information (POC)" : "Unclassified incident — operator review required",
    summary: statements.slice(-8).map(line => line.translated || line.original).join("\n") || "No caller statements yet",
    location: session.locations.find(item => item.verified)?.label ?? location?.value ?? "Not confirmed",
    caller: [caller?.value, callback?.value].filter(Boolean).join("; ") || "Not confirmed",
    people: people?.value ?? "Not confirmed",
    hazards: hazards?.value ?? "Not confirmed",
    response: session.dispatchApproved ? session.record?.response ?? "Human decision recorded" : "No dispatch decision has been made"
  };
  const sources: IncidentRecord["fieldSources"] = {
    summary: statements.slice(-8).map(line => line.id),
    location: location ? [location.sourceLineId] : [],
    caller: [caller?.sourceLineId, callback?.sourceLineId].filter((id): id is string => Boolean(id)),
    people: people ? [people.sourceLineId] : [],
    hazards: hazards ? [hazards.sourceLineId] : []
  };
  const edited = session.record?.operatorEditedFields ?? [];
  for (const key of edited) {
    if (session.record) values[key] = session.record[key];
    sources[key] = session.record?.fieldSources?.[key] ?? [];
  }
  const unconfirmedFields = session.facts.filter(fact => fact.status !== "confirmed").map(fact => fact.label);
  for (const [key, value] of Object.entries(values)) {
    if (value === "Not confirmed" && !edited.includes(key as IncidentRecordField)) unconfirmedFields.push(key);
  }
  return {
    ...values, id: session.record?.id ?? `LIVE-${session.id}`, status: "draft",
    revision: (session.record?.revision ?? 0) + 1,
    completeness: Math.round(Object.values(values).filter(value => value !== "Not confirmed").length / 7 * 100),
    unconfirmedFields: [...new Set(unconfirmedFields)], fieldSources: sources, operatorEditedFields: edited
  };
};

export const beginLiveCall = (
  scenario: Scenario,
  assistanceMode: "demonstration" | "shadow" = "demonstration"
): SimulationSession => {
  const session = createSession(scenario);
  return {
    ...session, workflowMode: "live", assistanceMode, status: "active", callClosed: false, requiredCapabilities: [],
    resources: assistanceMode === "shadow" ? [] : rankResponseUnits(scenario.steps.flatMap(step => step.resources ?? [])
      .filter((unit, index, all) => all.findIndex(candidate => candidate.id === unit.id) === index), []),
    audit: [...session.audit, event("System", "Live synthetic call started",
      assistanceMode === "shadow"
        ? "Synthetic shadow evaluation only. No caller automation, resource proposal, dispatch, or operational integration is enabled."
        : "Continuous speech is linked to this session. Resource feeds and protocol content remain POC-only.",
      "info", "live-call-v1")]
  };
};

export const ingestLiveTurn = (
  session: SimulationSession,
  input: LiveTranscriptInput,
  budgetMs?: number
): SimulationSession => {
  const started = performance.now();
  const line: TranscriptLine = { ...input, source: "speech" };
  const existing = session.transcript.find(item => item.id === input.id);
  if (existing) {
    if (!isDeepStrictEqual(existing, line)) throw new SimulationError("A transcript event ID cannot be reused for different evidence.", 409);
    return session;
  }
  if (session.workflowMode !== "live") throw new SimulationError("Start a live synthetic call before submitting speech.");
  if (session.callClosed) throw new SimulationError("The live call is closed; no further speech may be appended.");
  if (!input.original.trim()) throw new SimulationError("Recognized speech must not be empty.");
  const text = `${input.original}\n${input.translated ?? ""}`;
  let next: SimulationSession = {
    ...session, transcript: [...session.transcript, line], updatedAt: new Date().toISOString(),
    audit: [...session.audit, event("Call Assist Agent", "Speech turn persisted",
      `Source ${line.id}; ${line.speaker}; ${line.language}; ${line.atSeconds}s; confidence ${line.confidence}.`,
      "info", line.id)]
  };
  const incomingFacts = line.speaker === "Caller" ? extractLiveFacts(line) : [];
  for (const fact of incomingFacts) next.facts = mergeFact(next.facts, fact);
  const locationFact = next.facts.find(fact => fact.key === "location");
  if (next.assistanceMode !== "shadow" && locationFact && locationFact.sourceLineId === line.id) {
    const match = syntheticLocations.find(location => location.match.test(locationFact.value));
    if (match && !next.locations.some(location => location.label === match.label)) {
      next.locations = [...next.locations, {
        id: `live-location-${line.id}`, label: match.label, coordinates: match.coordinates,
        confidence: input.confidence, verified: false,
        source: `Synthetic location registry; caller statement ${line.id}; operator verification required`
      }];
    }
    if (locationFact.status === "conflict") next.locations = next.locations.map(location => ({ ...location, verified: false }));
  }
  if (next.assistanceMode !== "shadow") {
    next.requiredCapabilities = liveRequiredCapabilities(next.facts);
    next.resources = rankResponseUnits(next.resources, next.requiredCapabilities);
  }
  const emergency = incomingFacts.some(fact => incidentFactKeys.has(fact.key) &&
    (fact.assertion !== "absent" || fact.status === "conflict"));
  const criticalContext = next.facts.some(fact => incidentFactKeys.has(fact.key) && mayBePresent(fact));
  const wantsHuman = input.speaker === "Caller" && humanPattern.test(text);
  const unsupported = !isExtractionLanguage(input.language) || input.translationStatus === "unavailable" ||
    (input.translated !== undefined && !isExtractionLanguage(input.translationLanguage));
  const lowConfidence = input.confidence < 0.8;
  const uncertain = input.speaker === "Caller" && uncertainPattern.test(text);
  const acknowledgement = input.speaker === "Caller" && matchesScript(input, scriptAcknowledgements);
  const boundedScriptContext = session.transcript.every(previous => matchesScript(previous, scriptIntents));
  let providerProblem: string | undefined;
  if (unsupported || lowConfidence) {
    providerProblem = unsupported ? "Supported translation is unavailable; use an interpreter or manual handling." : "Speech confidence is low; request repetition or confirm the source manually.";
    next = { ...next, manualMode: true, status: "manual", warning: providerProblem };
  }
  if (next.assistanceMode === "shadow") {
    next.nonUrgent = undefined;
  } else if (next.nonUrgent && next.nonUrgent.state !== "escalated" &&
      (next.nonUrgent.state === "completed" || next.manualMode || emergency || wantsHuman || uncertain || unsupported || lowConfidence || !acknowledgement)) {
    next = {
      ...next, nonUrgent: { ...next.nonUrgent, state: "escalated" }, status: "escalated", manualMode: true,
      warning: "Non-urgent automation stopped. A human must review the accumulated call evidence.",
      audit: [...next.audit, event("Safety Policy", "Non-urgent automation escalated",
        emergency ? "An emergency indicator was detected." : "Human request, uncertainty, unsupported input or an out-of-script turn.",
        "blocked", line.id)]
    };
  } else if (!next.nonUrgent && input.speaker === "Caller" && matchesScript(input, scriptIntents) && !boundedScriptContext) {
    next = {
      ...next, status: "manual", manualMode: true,
      warning: "Earlier call content is outside the bounded script. A human must review the full call; automation has not started.",
      audit: [...next.audit, event("Safety Policy", "Non-urgent entry blocked",
        "Earlier source content was not an exact bounded intent; absence of extracted critical facts is not proof of non-urgency.",
        "blocked", line.id)]
    };
  } else if (!next.dispatchApproved && !next.nonUrgent && !next.manualMode && !criticalContext && !emergency && !wantsHuman && !uncertain && !unsupported && !lowConfidence &&
      input.speaker === "Caller" && isExtractionLanguage(input.language) && matchesScript(input, scriptIntents)) {
    const scriptId = `script-${line.id}`;
    next.nonUrgent = { scriptId: "POC-LOST-PROPERTY", version: "1.3", state: "active" };
    next.transcript = [...next.transcript, {
      id: scriptId, atSeconds: input.atSeconds, speaker: "Automated service",
      original: scriptResponses[input.language],
      ...(isExtractionLanguage(input.translationLanguage) && input.translationLanguage !== input.language ? {
        translated: scriptResponses[input.translationLanguage], translationLanguage: input.translationLanguage
      } : {}),
      confidence: 1, language: input.language, source: "script",
      translationStatus: isExtractionLanguage(input.translationLanguage) && input.translationLanguage !== input.language ? "translated" : "not-required"
    }];
    next.audit = [...next.audit, event("Non-Urgent Contact Agent", "Bounded demo script selected",
      "Original and declared translation matched exact bounded intents in POC-LOST-PROPERTY version 1.3. No earlier out-of-script content or unscripted response is permitted.", "info", scriptId)];
  } else if (next.nonUrgent?.state === "active" && acknowledgement && !emergency) {
    next.nonUrgent = { ...next.nonUrgent, state: "completed" };
    next.audit = [...next.audit, event("Non-Urgent Contact Agent", "Bounded demo script completed",
      "The caller acknowledged the versioned response. Close the call explicitly to finish the record.", "success", line.id)];
  } else if (wantsHuman) {
    next.status = "escalated";
    next.manualMode = true;
    next.warning = "The caller requested a human. Automated handling is paused.";
  } else if (uncertain) {
    next.status = "manual";
    next.manualMode = true;
    next.warning = "Caller uncertainty requires human assessment; automated handling is paused.";
  }
  if (emergency && next.nonUrgent) {
    next.nonUrgent = { ...next.nonUrgent, state: "escalated" };
    next.status = "escalated";
    next.manualMode = true;
  }
  next.guidance = next.manualMode || next.assistanceMode === "shadow" ? [] : [{
    id: `clarification-${line.id}`,
    question: next.locations.some(location => location.verified) ? "Which reported details can the operator confirm?" : "What is the exact incident address?",
    rationale: "POC clarification only. Clinical protocol-owner approval and an authoritative protocol corpus are required for medical guidance.",
    citation: "POC-CALL-CONTEXT", protocolVersion: "demo-1.0", mandatory: true
  }];
  next.gaps = assessGaps(next, providerProblem);
  next.record = draftRecord(next);
  const elapsed = performance.now() - started;
  const exceeded = budgetMs !== undefined && elapsed > budgetMs;
  next.latency = [...(next.latency ?? []), {
    id: input.id, stage: "transcript-processing", durationMs: elapsed,
    timestamp: new Date().toISOString(), budgetMs, exceeded
  }];
  if (exceeded) {
    next.manualMode = true;
    next.status = "manual";
    next.warning = "The configured transcript-processing budget was exceeded. Continue manually.";
    next.audit = [...next.audit, event("System", "Processing budget exceeded",
      `${elapsed.toFixed(2)}ms exceeded configured ${budgetMs}ms. This threshold is deployment configuration, not an approved operational SLA.`, "warning", line.id)];
  }
  return flagDispatchReview(next, line.id);
};

export const closeLiveCall = (session: SimulationSession): SimulationSession => {
  if (session.workflowMode !== "live") throw new SimulationError("This is not a live synthetic call.");
  if (session.callClosed) return session;
  const gaps = assessGaps(session);
  if (session.assistanceMode === "shadow") {
    return {
      ...session, callClosed: true, gaps, updatedAt: new Date().toISOString(),
      status: session.manualMode ? "manual" : "completed",
      audit: [...session.audit, event("System", "Synthetic shadow capture ended",
        "No operational response or caller disposition was made. Synthetic outputs are available for evaluator review.", "info", "shadow-capture-v1")]
    };
  }
  const completedNonUrgent = session.nonUrgent?.state === "completed" && !session.manualMode &&
    gaps.every(gap => gap.status !== "open");
  const canPropose = !session.manualMode && gaps.every(gap => gap.status !== "open") &&
    session.locations.some(location => location.verified) && session.resources.some(unit => unit.eligible);
  const decided = session.dispatchApproved;
  const needsReview = session.manualMode || gaps.some(gap => gap.status === "open");
  return {
    ...session, callClosed: true, gaps, updatedAt: new Date().toISOString(),
    status: decided ? needsReview ? "manual" : "completed" : completedNonUrgent ? "completed" : canPropose ? "awaiting-approval" : "manual",
    manualMode: decided ? needsReview : completedNonUrgent ? false : !canPropose,
    audit: [...session.audit, event("Operator", "Live synthetic call ended",
      decided ? "The source stream is closed. The earlier simulated response is retained; any remaining gaps require human review." :
        completedNonUrgent ? "The bounded script was acknowledged and the source stream is closed. Incident-record review remains independent." :
        canPropose ? "The source stream is closed. An explicit human dispatch decision is still required." :
        "The source stream is closed. Unresolved gaps remain visible for operator review.", "info", "live-call-v1")]
  };
};

export const reportLiveFailure = (session: SimulationSession, reason: string): SimulationSession => {
  if (session.workflowMode !== "live") throw new SimulationError("This is not a live synthetic call.");
  if (session.callClosed) throw new SimulationError("The live call is closed; its decision cannot be reopened by a provider failure.");
  if (!reason.trim()) throw new SimulationError("A failure reason is required.");
  const failed: SimulationSession = {
    ...session, manualMode: true, status: "manual", warning: reason, updatedAt: new Date().toISOString(),
    ...(session.nonUrgent ? { nonUrgent: { ...session.nonUrgent, state: "escalated" } } : {}),
    audit: [...session.audit, event("System", "Live call entered manual fallback", reason, "warning", "live-call-fallback-v1")]
  };
  return { ...failed, gaps: assessGaps(failed, reason), record: draftRecord(failed) };
};

export const reassessLiveCall = (
  session: SimulationSession, role: string, note: string
): SimulationSession => {
  if (!["operator", "dispatcher", "supervisor"].includes(role)) throw new SimulationError("An authorized operational role must reassess the call.", 403);
  if (session.assistanceMode === "shadow") throw new SimulationError("Synthetic shadow evaluation does not propose responses.", 403);
  if (session.workflowMode !== "live" || !session.callClosed) throw new SimulationError("End the live call before its final gap review.");
  if (!note.trim()) throw new SimulationError("A gap-review reason is required.");
  if (session.dispatchApproved || session.status === "completed") throw new SimulationError("A completed decision cannot be reopened through gap review.");
  const reviewed = {
    ...session,
    gaps: (session.gaps ?? []).map(gap => gap.id === "provider" && gap.status === "open" ? {
      ...gap, status: "resolved" as const, action: "An operational reviewer accepted human-only continuation.",
      check: note.trim(), adjustment: "Provider recovery is not claimed. Source uncertainty remains subject to explicit record review."
    } : gap)
  };
  const gaps = assessGaps(reviewed);
  const open = gaps.filter(gap => gap.status === "open");
  if (open.length) throw new SimulationError(`Resolve the remaining call gaps before proposing resources: ${open.map(gap => gap.id).join(", ")}.`);
  if (!session.resources.some(unit => unit.eligible)) throw new SimulationError("No suitable resource is available.");
  return {
    ...session, gaps, status: "awaiting-approval", manualMode: false,
    updatedAt: new Date().toISOString(), warning: undefined,
    audit: [...session.audit, event(role === "supervisor" ? "Supervisor" : role === "dispatcher" ? "Dispatcher" : "Operator",
      "Call gaps reassessed", note.trim(), "success", "human-gap-review-v1")]
  };
};

export const addShadowReview = (
  session: SimulationSession,
  role: HumanRole,
  input: ShadowReviewInput
): SimulationSession => {
  if (session.workflowMode !== "live" || session.assistanceMode !== "shadow" || !session.callClosed) {
    throw new SimulationError("Close a synthetic shadow capture before reviewing its output.");
  }
  if (!["operator", "dispatcher", "supervisor", "quality", "language-specialist"].includes(role)) {
    throw new SimulationError("A simulated evaluator role is required.", 403);
  }
  const referenceId = input.referenceId.trim();
  const finding = input.finding.trim();
  const note = input.note.trim();
  if (!referenceId || !finding || !note) throw new SimulationError("A reference ID, finding and review note are required.");
  const normalized = { ...input, referenceId, finding, note };
  const existing = session.shadowReviews?.find(review => review.id === input.id);
  if (existing) {
    const { reviewedAt: _reviewedAt, reviewedBy, ...previous } = existing;
    if (reviewedBy !== role || !isDeepStrictEqual(previous, normalized)) {
      throw new SimulationError("A shadow review ID cannot be reused for a different assessment.", 409);
    }
    return session;
  }
  if (input.sourceLineId && !session.transcript.some(line => line.id === input.sourceLineId && line.source === "speech")) {
    throw new SimulationError("Select an existing synthetic speech turn or leave it unlinked.");
  }
  if ((session.shadowReviews?.length ?? 0) >= 1000) throw new SimulationError("The synthetic shadow review limit has been reached.");
  const previous = [...(session.shadowReviews ?? [])].reverse().find(review =>
    review.referenceId.toLocaleLowerCase() === referenceId.toLocaleLowerCase() &&
    review.area === input.area && review.finding.toLocaleLowerCase() === finding.toLocaleLowerCase());
  if (previous && input.supersedesId !== previous.id) {
    throw new SimulationError("This reference finding has already been reviewed. Correct the latest assessment explicitly.", 409);
  }
  if (!previous && input.supersedesId) {
    throw new SimulationError("The shadow review being corrected does not match this reference finding.", 409);
  }
  const timestamp = new Date().toISOString();
  const actor = role === "quality" ? "Quality Evaluator" : role === "language-specialist" ? "Language Specialist" :
    role === "supervisor" ? "Supervisor" : role === "dispatcher" ? "Dispatcher" : "Operator";
  return {
    ...session,
    updatedAt: timestamp,
    shadowReviews: [...(session.shadowReviews ?? []), { ...normalized, reviewedBy: role, reviewedAt: timestamp }],
    audit: [...session.audit, event(actor, "Synthetic shadow finding reviewed",
      `${referenceId}; ${input.referenceLanguage}; ${input.area}: ${input.outcome}. ${finding}. ${note} Reviewer role ${role} is simulated, not authenticated.`,
      "info", input.sourceLineId ?? referenceId)]
  };
};
