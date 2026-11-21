/**
 * A transparent, explainable rule-and-lexicon classifier for 112 contacts. It is NOT a black box: every verdict is a
 * sum of visible word matches plus a short list of safety gates, and every gate shows why it passed or failed.
 *
 * Pipeline
 *   1. Emergency indicators (broad word lists in fi, sv, en, ru, uk, tolerant of one typo). ANY hit overrides
 *      everything else and sends the contact to a human. Negation is deliberately NOT interpreted for these words.
 *   2. Concern markers (a symptom, another person, a cry for help, urgency). They block containment.
 *   3. Language gate: the lexicons cover five languages. Any other language is never understood and goes to a human.
 *   4. Coverage gate: the AI must recognise most of the words, because words it does not know could hide an emergency.
 *   5. Class scorer: evidence points for wrong-authority, misdial and malicious cues. Confidence is the winner's share
 *      of the evidence, s1 / (s1 + s2 + 1). It is an evidence ratio, not a calibrated probability.
 *   6. Containment gates: strong evidence, a short contact, and a class and channel that the policy allows.
 *
 * Containment is only ever proposed for the voice channel and only for classes in the policy table. eCall, 112 text
 * messages, smart-device alarms and real-time text are recommend-only, whatever the evidence says.
 */
import {
  classPolicies, redirects, thresholds,
  type AutonomyLevel, type Channel, type ContactClass, type Decision, type RedirectTarget
} from "./contacts.js";
import {
  adminWords, channelCues, claimCompoundFollowers, classCues, concernGroups, echoStems, emergencyGroups, functionWords,
  lexLanguages, lexLanguageNames, missingWindowWords, negatableConcernGroups, negators, neutralWords, protectedIdioms,
  type CueGroup, type Group, type LexLang, type Words
} from "./lexicon.js";

// --- Folding and tokens --------------------------------------------------------------------------

/** Lower-case, strip diacritics and apostrophes: "Hätä" and "hata" and "Can't" and "cant" compare equal. */
export const fold = (text: string): string => text.toLowerCase().normalize("NFD").replace(/[\p{M}'’ʼ`]/gu, "");

export interface Token {
  text: string;
  norm: string;
  start: number;
  end: number;
  /** Inside a [square-bracket] annotation such as [silence] rather than spoken or typed text. */
  annotation: boolean;
  capitalised: boolean;
  /** First word of a sentence: its capital letter says nothing about a name. */
  initial: boolean;
}

const wordPattern = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu;
const annotationPattern = /\[[^\]]*\]/g;

export const tokenize = (text: string): Token[] => {
  const ranges = [...text.matchAll(annotationPattern)].map((match) => [match.index ?? 0, (match.index ?? 0) + match[0].length]);
  return [...text.matchAll(wordPattern)].map((match) => {
    const start = match.index ?? 0;
    const before = text.slice(0, start);
    return {
      text: match[0],
      norm: fold(match[0]),
      start,
      end: start + match[0].length,
      annotation: ranges.some(([from, to]) => start >= from && start < to),
      capitalised: /^\p{Lu}/u.test(match[0]),
      initial: before.trim() === "" || /[.!?\n]\s*$/.test(before)
    };
  });
};

// --- Pattern compilation and matching ------------------------------------------------------------

interface Part {
  value: string;
  mode: "exact" | "prefix" | "suffix" | "contains";
}

interface Pattern {
  groupId: string;
  label: string;
  weight: number;
  /** Adds its weight only to a class that already has evidence of its own. */
  booster: boolean;
  lang: LexLang;
  parts: Part[];
  /** True when the pattern has no letters at all ("116 117"): such a pattern says nothing about the language. */
  numeric: boolean;
}

const compilePart = (raw: string): Part => {
  const starts = raw.startsWith("*");
  const ends = raw.endsWith("*");
  const value = fold(raw.replace(/^\*|\*$/g, ""));
  return { value, mode: starts && ends ? "contains" : ends ? "prefix" : starts ? "suffix" : "exact" };
};

const compileGroups = (groups: readonly (Group | CueGroup)[]): Pattern[] =>
  groups.flatMap((group) =>
    (Object.entries(group.words) as [LexLang, readonly string[]][]).flatMap(([lang, words]) =>
      words.map((word): Pattern => ({
        groupId: group.id,
        label: group.label,
        weight: "weight" in group ? group.weight : 1,
        booster: "booster" in group && group.booster === true,
        lang,
        parts: word.split(/\s+/).map(compilePart),
        numeric: !/\p{L}/u.test(word)
      }))));

/** Optimal-string-alignment distance of at most one: one substitution, insertion, deletion or adjacent swap. */
export const withinOne = (a: string, b: string): boolean => {
  if (a === b) return true;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > 1) return false;
  let i = 0;
  while (i < la && i < lb && a[i] === b[i]) i += 1;
  if (i === la || i === lb) return true;
  if (la === lb) {
    if (a.slice(i + 1) === b.slice(i + 1)) return true;
    return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
  }
  return la > lb ? a.slice(i + 1) === b.slice(i) : b.slice(i + 1) === a.slice(i);
};

/** Words shorter than this are never fuzzy-matched: at four or five letters one edit often makes another word. */
const minFuzzyLength = 6;

const prefixWithinOne = (norm: string, value: string): boolean => {
  for (const length of [value.length - 1, value.length, value.length + 1]) {
    const head = norm.slice(0, length);
    if (head.length >= value.length - 1 && withinOne(head, value)) return true;
  }
  return false;
};

const partMatches = (part: Part, norm: string, fuzzy: boolean): "exact" | "fuzzy" | false => {
  if (part.mode === "contains") return norm.includes(part.value) ? "exact" : false;
  if (part.mode === "suffix") return norm.endsWith(part.value) ? "exact" : false;
  if (part.mode === "exact") {
    if (norm === part.value) return "exact";
    return fuzzy && part.value.length >= minFuzzyLength && withinOne(norm, part.value) ? "fuzzy" : false;
  }
  if (norm.startsWith(part.value)) return "exact";
  return fuzzy && part.value.length >= minFuzzyLength && prefixWithinOne(norm, part.value) ? "fuzzy" : false;
};

interface RawMatch {
  pattern: Pattern;
  first: number;
  last: number;
  fuzzy: boolean;
  /** Every language whose pattern matched this same span of a group: a word shared by two languages does not vote for either. */
  langs: LexLang[];
}

const scan = (tokens: readonly Token[], patterns: readonly Pattern[], fuzzy: boolean): RawMatch[] => {
  const found: RawMatch[] = [];
  for (let index = 0; index < tokens.length; index += 1) {
    for (const pattern of patterns) {
      let typo = false;
      let ok = true;
      for (let offset = 0; offset < pattern.parts.length; offset += 1) {
        const token = tokens[index + offset];
        const result = token ? partMatches(pattern.parts[offset], token.norm, fuzzy) : false;
        if (!result) { ok = false; break; }
        if (result === "fuzzy") typo = true;
      }
      if (ok) found.push({ pattern, first: index, last: index + pattern.parts.length - 1, fuzzy: typo, langs: [pattern.lang] });
    }
  }
  return found;
};

const emergencyPatterns = compileGroups(emergencyGroups);
const concernPatterns = compileGroups(concernGroups);
const negatablePatterns = compileGroups(negatableConcernGroups);
const cuePatterns = Object.fromEntries(
  (Object.entries(classCues) as [keyof typeof classCues, readonly CueGroup[]][]).map(([cls, groups]) => [cls, compileGroups(groups)])
) as Record<keyof typeof classCues, Pattern[]>;
const channelCuePatterns = Object.fromEntries(
  (Object.entries(channelCues) as [keyof typeof channelCues, readonly CueGroup[]][]).map(([cls, groups]) => [cls, compileGroups(groups)])
) as Record<keyof typeof channelCues, Pattern[]>;
const negatorSets = Object.fromEntries(lexLanguages.map((lang) => [lang, new Set(negators[lang].map(fold))])) as Record<LexLang, Set<string>>;
const compoundFollowers = new Set(claimCompoundFollowers.map(fold));
const idiomPatterns = compileGroups([{ id: "idiom", label: "idiom", words: { en: protectedIdioms } }]);
const adminPatterns = compileGroups([{ id: "admin-question", label: "an administrative question", words: adminWords }]);

const allCuePatterns = [...Object.values(cuePatterns).flat(), ...Object.values(channelCuePatterns).flat()];

/** Everyday words: exact words and "stem*" entries of the function-word lists. Known words are never re-read as typos of emergency words. */
const knownExact = new Map<string, Set<LexLang>>();
const knownStems: { stem: string; lang: LexLang }[] = [];
for (const lang of lexLanguages) {
  for (const word of functionWords[lang]) {
    if (word.endsWith("*")) {
      const stem = fold(word.slice(0, -1));
      if (stem.length >= 3) knownStems.push({ stem, lang });
    } else {
      const key = fold(word);
      knownExact.set(key, (knownExact.get(key) ?? new Set()).add(lang));
    }
  }
}
const neutral = new Set(neutralWords.map(fold));

const isKnownWord = (norm: string): boolean =>
  knownExact.has(norm) || neutral.has(norm) || knownStems.some((entry) => norm.startsWith(entry.stem));

/** The one language a known word belongs to, or undefined when it is shared or unknown: only such words vote for a language. */
const languageOfKnownWord = (norm: string): LexLang | undefined => {
  const owners = new Set<LexLang>(knownExact.get(norm) ?? []);
  for (const entry of knownStems) if (norm.startsWith(entry.stem)) owners.add(entry.lang);
  return owners.size === 1 ? [...owners][0] : undefined;
};

// --- Result types ---------------------------------------------------------------------------------

export type EvidenceKind = "indicator" | "concern" | "cue";

export interface Evidence {
  kind: EvidenceKind;
  id: string;
  label: string;
  /** The text as typed. */
  text: string;
  start: number;
  end: number;
  lang: LexLang;
  /** Languages whose word lists matched the same words. More than one means a shared word, which says nothing about the language. */
  langs: readonly LexLang[];
  weight: number;
  /** The class a cue supports. */
  class?: ContactClass;
  /** Matched with one typo tolerated. */
  fuzzy: boolean;
}

export type GateId =
  | "indicator" | "concern" | "language" | "coverage" | "evidence" | "confidence" | "contain-evidence" | "length" | "policy";

export interface Gate {
  id: GateId;
  /** English label of what the gate checks. */
  label: string;
  passed: boolean;
  /** False when an earlier stop gate already decided the contact, so this gate had no say. */
  reached: boolean;
  /** "stop" gates send the contact to a human when they fail. "contain" gates only prevent containment. */
  kind: "stop" | "contain";
  value: string;
}

export interface Scorer {
  class: ContactClass;
  /** The winner's share of the evidence. Not a calibrated probability. */
  confidence: number;
  score: number;
  runnerUp: number;
  scores: Partial<Record<ContactClass, number>>;
}

export type DetectedLanguage = LexLang | "mixed" | "unknown";

export interface Classification {
  text: string;
  channel: Channel;
  language: DetectedLanguage;
  class: ContactClass;
  confidence: number;
  decision: Decision;
  level: AutonomyLevel;
  redirect: RedirectTarget;
  emergencyIndicators: Evidence[];
  concerns: Evidence[];
  cues: Evidence[];
  gates: Gate[];
  /** What the class scorer alone would do, before the emergency override and the other safety gates. */
  scorer: Scorer & { decision: Decision };
  /** Human-readable reasons in English. */
  reasons: string[];
  words: number;
  coverage: number;
  silent: boolean;
}

// --- Analysis ---------------------------------------------------------------------------------------

const evidenceOf = (text: string, tokens: readonly Token[], match: RawMatch, kind: EvidenceKind, cls?: ContactClass): Evidence => {
  const start = tokens[match.first].start;
  const end = tokens[match.last].end;
  return {
    kind,
    id: match.pattern.groupId,
    label: match.pattern.label,
    text: text.slice(start, end),
    start,
    end,
    lang: match.pattern.lang,
    langs: match.langs,
    weight: match.pattern.weight,
    ...(cls ? { class: cls } : {}),
    fuzzy: match.fuzzy
  };
};

/** Keep one match per group and per span, strongest first, so that two groups never count the same words. */
const dedupe = (matches: readonly RawMatch[]): RawMatch[] => {
  const sorted = [...matches].sort((a, b) => b.pattern.weight - a.pattern.weight || a.first - b.first);
  const claimed = new Set<number>();
  const keptByGroup = new Map<string, RawMatch>();
  const kept: RawMatch[] = [];
  for (const match of sorted) {
    const twin = keptByGroup.get(match.pattern.groupId);
    if (twin) {
      if (twin.first === match.first && twin.last === match.last && !twin.langs.includes(match.pattern.lang)) {
        twin.langs = [...twin.langs, match.pattern.lang];
      }
      continue;
    }
    const indexes = Array.from({ length: match.last - match.first + 1 }, (_unused, offset) => match.first + offset);
    if (indexes.some((index) => claimed.has(index))) continue;
    const own: RawMatch = { ...match, langs: [...match.langs] };
    keptByGroup.set(match.pattern.groupId, own);
    for (const index of indexes) claimed.add(index);
    kept.push(own);
  }
  return kept.sort((a, b) => a.first - b.first);
};

const isEcho = (norm: string): boolean => echoStems.some((stem) => norm.startsWith(fold(stem)));

/** The union of overlapping or repeated matches of one span, so that the reader sees each word once. */
const uniqueBySpan = (items: readonly Evidence[]): Evidence[] => {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = `${item.start}-${item.end}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

interface Analysis {
  tokens: Token[];
  indicators: Evidence[];
  concerns: Evidence[];
  matchedTokens: Set<number>;
  votes: Record<LexLang, number>;
}

const emptyVotes = (): Record<LexLang, number> => ({ fi: 0, sv: 0, en: 0, ru: 0, uk: 0 });

const analyse = (text: string, options: { echo?: boolean } = {}): Analysis => {
  const tokens = tokenize(text);
  const matched = new Set<number>();
  const votes = emptyVotes();
  const keep = (match: RawMatch): boolean =>
    !options.echo || !tokens.slice(match.first, match.last + 1).some((token) => isEcho(token.norm));
  const mark = (match: RawMatch, vote: number) => {
    for (let index = match.first; index <= match.last; index += 1) matched.add(index);
    if (!match.pattern.numeric) votes[match.pattern.lang] += vote;
  };

  const protectedTokens = new Set<number>();
  for (const idiom of scan(tokens, idiomPatterns, false)) {
    for (let index = idiom.first; index <= idiom.last; index += 1) protectedTokens.add(index);
  }
  const indexesOf = (match: RawMatch): number[] =>
    Array.from({ length: match.last - match.first + 1 }, (_unused, offset) => match.first + offset);
  const insideIdiom = (match: RawMatch): boolean => indexesOf(match).every((index) => protectedTokens.has(index));

  // Typo tolerance is for words the AI does not know. A word that is on a list ("vitsi", a joke) is never re-read as a
  // typo of a dangerous word ("veitsi", a knife).
  const cueTokens = new Set<number>();
  for (const cue of scan(tokens, allCuePatterns, false)) for (const index of indexesOf(cue)) cueTokens.add(index);
  const knownToken = (index: number): boolean => isKnownWord(tokens[index].norm) || cueTokens.has(index);

  const hard = scan(tokens, emergencyPatterns, true)
    .filter(keep)
    .filter((match) => !insideIdiom(match))
    .filter((match) => !match.fuzzy || !indexesOf(match).every(knownToken));
  const soft = scan(tokens, concernPatterns, false).filter(keep);
  const negatableAll = scan(tokens, negatablePatterns, false).filter(keep);
  const negatable = negatableAll.filter((match) => {
    const lang = match.pattern.lang;
    const window = tokens.slice(Math.max(0, match.first - 3), match.first);
    if (window.some((token) => negatorSets[lang].has(token.norm))) return false;
    const follower = tokens[match.last + 1];
    return !(match.pattern.groupId === "emergency-claim" && follower && compoundFollowers.has(follower.norm));
  });

  // When a word matches exactly in one language and within one typo in another ("collapsed" is also one letter from the
  // Finnish "kollaps*"), the exact match is the one shown, so the reader is not told that a typo was tolerated.
  const indicators = uniqueBySpan([...hard].sort((a, b) => Number(a.fuzzy) - Number(b.fuzzy)).map((match) => evidenceOf(text, tokens, match, "indicator")))
    .sort((a, b) => a.start - b.start);
  // "Missing" only matters next to a person (below); on its own it is also how people say "lost my passport".
  const concerns = [...soft.filter((match) => match.pattern.groupId !== "missing"), ...negatable]
    .map((match) => evidenceOf(text, tokens, match, "concern"));

  // A person near a "missing" word is a missing person: an emergency, not just a concern.
  const people = soft.filter((match) => match.pattern.groupId === "person");
  const missing = soft.filter((match) => match.pattern.groupId === "missing");
  for (const person of people) {
    const partner = missing.find((other) => Math.abs(other.first - person.first) <= missingWindowWords && other.first !== person.first);
    if (!partner) continue;
    const from = Math.min(person.first, partner.first);
    const to = Math.max(person.last, partner.last);
    indicators.push({
      kind: "indicator", id: "missing-person", label: "a person is missing or cannot be found",
      text: text.slice(tokens[from].start, tokens[to].end), start: tokens[from].start, end: tokens[to].end,
      lang: person.pattern.lang, langs: [person.pattern.lang], weight: 3, fuzzy: false
    });
    break;
  }

  for (const match of hard) mark(match, 2);
  for (const match of [...soft, ...negatableAll]) mark(match, match.pattern.groupId === "person" ? 1 : 2);
  return { tokens, indicators, concerns: uniqueBySpan(concerns), matchedTokens: matched, votes };
};

export interface IndicatorScan {
  indicators: Evidence[];
  concerns: Evidence[];
}

/**
 * Only the safety scan: emergency indicators and concern markers. The real-time-text simulation runs this on every
 * prefix of a message as it is typed. With `echo`, words that merely repeat the confirm-question are ignored.
 */
export const scanIndicators = (text: string, options: { echo?: boolean } = {}): IndicatorScan => {
  const { indicators, concerns } = analyse(text, options);
  return { indicators, concerns };
};

// --- Language ---------------------------------------------------------------------------------------

const letterScripts = (text: string): { latin: number; cyrillic: number; other: number; foreign: number } => {
  let latin = 0;
  let cyrillic = 0;
  let other = 0;
  let foreign = 0;
  for (const letter of text.match(/\p{L}/gu) ?? []) {
    const lower = letter.normalize("NFC").toLowerCase();
    if (/\p{Script=Latin}/u.test(letter)) {
      latin += 1;
      if (!/^[a-zåäöé]$/u.test(lower)) foreign += 1;
    } else if (/\p{Script=Cyrillic}/u.test(letter)) {
      cyrillic += 1;
      if (!/^[а-яёіїєґ]$/u.test(lower)) foreign += 1;
    } else {
      other += 1;
      foreign += 1;
    }
  }
  return { latin, cyrillic, other, foreign };
};

/**
 * Language of a contact from word evidence only. Three guards keep an unsupported language from looking supported:
 * a letter that none of the five alphabets uses (õ, ü, ø, ç, Arabic, ...) makes the language unknown; only everyday
 * words that belong to exactly one language vote; and cue words vote for the language they are written in.
 */
const inferLanguage = (
  text: string, tokens: readonly Token[], votes: Record<LexLang, number>, cues: readonly Evidence[]
): DetectedLanguage => {
  const scripts = letterScripts(text);
  const letters = scripts.latin + scripts.cyrillic + scripts.other;
  if (letters === 0 || scripts.foreign > 0) return "unknown";
  if (scripts.latin / letters >= 0.2 && scripts.cyrillic / letters >= 0.2) return "mixed";

  const tally = { ...votes };
  for (const cue of cues) if (cue.langs.length === 1 && /\p{L}/u.test(cue.text)) tally[cue.langs[0]] += 2;
  for (const token of tokens) {
    if (token.annotation) continue;
    const owner = languageOfKnownWord(token.norm);
    if (owner) tally[owner] += 1;
  }
  if (/[іїєґ]/iu.test(text)) tally.uk += 3;
  if (/[ыэъ]/iu.test(text)) tally.ru += 3;

  const ranked = lexLanguages
    .filter((lang) => (scripts.cyrillic > scripts.latin ? lang === "ru" || lang === "uk" : lang !== "ru" && lang !== "uk"))
    .map((lang) => ({ lang, votes: tally[lang] }))
    .sort((a, b) => b.votes - a.votes);
  const [top, second] = ranked;
  if (!top || top.votes < 1) return "unknown";
  if (second && second.votes >= 2 && second.votes * 1.6 > top.votes) return "mixed";
  return top.lang;
};

/** Language of the contact according to the lexicons only (no audio, no statistical model). */
export const guessLanguage = (text: string): DetectedLanguage => {
  const analysis = analyse(text);
  const { cues } = scoreClasses(text, analysis.tokens, "voice", false);
  return inferLanguage(text, analysis.tokens, analysis.votes, cues);
};

// --- Class scoring ----------------------------------------------------------------------------------

const candidateClasses = (channel: Channel): readonly ContactClass[] => {
  if (channel === "ecall") return ["ecall-false"];
  if (channel === "smart-device") return ["smart-device-false"];
  return ["wrong-authority-health", "wrong-authority-police", "wrong-authority-municipal", "misdial-silent", "malicious"];
};

const patternsFor = (cls: ContactClass): Pattern[] => {
  if (cls === "ecall-false" || cls === "smart-device-false") return channelCuePatterns[cls];
  return cuePatterns[cls as keyof typeof cuePatterns] ?? [];
};

const scoreClasses = (
  text: string, tokens: readonly Token[], channel: Channel, silent: boolean
): { scorer: Scorer; cues: Evidence[] } => {
  const spoken = tokens.map((token) => (token.annotation ? { ...token, norm: "" } : token));
  const scores: Partial<Record<ContactClass, number>> = {};
  const cues: Evidence[] = [];
  for (const cls of candidateClasses(channel)) {
    const kept = dedupe(scan(spoken, patternsFor(cls), false));
    // A booster ("last week") only counts for a class that already has evidence of its own.
    const base = kept.filter((match) => !match.pattern.booster).reduce((sum, match) => sum + match.pattern.weight, 0);
    const used = base >= thresholds.recommendScore ? kept : kept.filter((match) => !match.pattern.booster);
    scores[cls] = used.reduce((sum, match) => sum + match.pattern.weight, 0);
    cues.push(...used.map((match) => evidenceOf(text, tokens, match, "cue", cls)));
  }
  if (silent && channel === "voice") scores["misdial-silent"] = Math.max(scores["misdial-silent"] ?? 0, thresholds.containScore);

  // An administrative question ("opening hours") adds one point to a class that already has moderate evidence.
  const admin = dedupe(scan(spoken, adminPatterns, false))[0];
  const lead = (Object.entries(scores) as [ContactClass, number][]).sort((a, b) => b[1] - a[1])[0];
  if (admin && lead && lead[1] >= thresholds.recommendScore && lead[0] !== "malicious" && channel !== "ecall" && channel !== "smart-device") {
    scores[lead[0]] = lead[1] + 1;
    cues.push({ ...evidenceOf(text, tokens, admin, "cue", lead[0]), weight: 1 });
  }

  const ranked = (Object.entries(scores) as [ContactClass, number][]).sort((a, b) => b[1] - a[1]);
  const [bestClass, best = 0] = ranked[0] ?? ["unclear", 0];
  const runnerUp = ranked[1]?.[1] ?? 0;
  return {
    scorer: {
      class: best > 0 ? bestClass : "unclear",
      confidence: best / (best + runnerUp + 1),
      score: best,
      runnerUp,
      scores
    },
    cues
  };
};

const scorerDecision = (scorer: Scorer, channel: Channel): Decision => {
  if (scorer.class === "unclear") return "escalate-to-human";
  if (scorer.score >= thresholds.containScore && scorer.confidence >= thresholds.containConfidence
    && classPolicies[scorer.class].mayContain && channel === "voice") return "contain-and-redirect";
  if (scorer.score >= thresholds.recommendScore && scorer.confidence >= thresholds.recommendConfidence) return "recommend-redirect-to-human";
  return "escalate-to-human";
};

// --- Classification ---------------------------------------------------------------------------------

export interface ClassifyOptions {
  channel?: Channel;
}

const pct = (value: number): string => `${Math.round(value * 100)}%`;
const quote = (items: readonly Evidence[]): string => items.slice(0, 3).map((item) => `\u201C${item.text}\u201D`).join(", ");

export const classify = (text: string, options: ClassifyOptions = {}): Classification => {
  const channel = options.channel ?? "voice";
  const analysis = analyse(text);
  const { tokens, indicators, concerns } = analysis;
  const wordTokens = tokens.filter((token) => !token.annotation && /\p{L}/u.test(token.text));
  const words = wordTokens.length;
  const silent = words === 0;
  const { scorer, cues } = scoreClasses(text, tokens, channel, silent);
  const language = silent ? "unknown" : inferLanguage(text, tokens, analysis.votes, cues);

  const covered = wordTokens.filter((token) => {
    const index = tokens.indexOf(token);
    return token.norm.length <= 2 || isKnownWord(token.norm)
      || analysis.matchedTokens.has(index) || cues.some((cue) => cue.start <= token.start && cue.end >= token.end)
      || (token.capitalised && !token.initial);
  }).length;
  const coverage = words === 0 ? 1 : covered / words;

  const channelAllows = channel === "voice";
  const policy = classPolicies[scorer.class];
  const stops = {
    indicator: indicators.length === 0,
    concern: concerns.length === 0,
    language: silent || language !== "unknown" && language !== "mixed",
    coverage: silent || coverage >= thresholds.minCoverage,
    evidence: silent || scorer.score >= thresholds.recommendScore,
    confidence: silent || scorer.confidence >= thresholds.recommendConfidence
  };
  const containChecks = {
    "contain-evidence": !silent && scorer.score >= thresholds.containScore && scorer.confidence >= thresholds.containConfidence,
    length: words <= thresholds.maxContainWords,
    policy: !silent && policy.mayContain && channelAllows
  };

  let cls: ContactClass;
  let decision: Decision;
  if (!stops.indicator) {
    cls = "emergency";
    decision = "escalate-to-human";
  } else if (!stops.concern) {
    cls = "unclear";
    decision = "escalate-to-human";
  } else if (silent) {
    const device = channel === "ecall" || channel === "smart-device";
    cls = device ? "unclear" : channel === "voice" ? "misdial-silent" : "sms-unclear";
    decision = device ? "escalate-to-human" : "recommend-redirect-to-human";
  } else if (!stops.language || !stops.coverage) {
    cls = "unclear";
    decision = "escalate-to-human";
  } else if (!stops.evidence || !stops.confidence) {
    const textChannel = channel === "sms" || channel === "rtt";
    cls = textChannel ? "sms-unclear" : "unclear";
    decision = textChannel ? "recommend-redirect-to-human" : "escalate-to-human";
  } else {
    cls = scorer.class;
    decision = containChecks["contain-evidence"] && containChecks.length && containChecks.policy
      ? "contain-and-redirect"
      : "recommend-redirect-to-human";
  }

  const stopOrder: GateId[] = ["indicator", "concern", "language", "coverage", "evidence", "confidence"];
  const firstFail = stopOrder.find((id) => !stops[id as keyof typeof stops]);
  const reachedStop = (id: GateId): boolean => firstFail === undefined || stopOrder.indexOf(id) <= stopOrder.indexOf(firstFail);
  const gate = (id: GateId, label: string, passed: boolean, value: string, kind: Gate["kind"]): Gate => ({
    id, label, passed, kind, value,
    reached: kind === "stop" ? reachedStop(id) : firstFail === undefined && !silent
  });
  const gates: Gate[] = [
    gate("indicator", "No emergency indicator", stops.indicator, stops.indicator ? "none found" : quote(indicators), "stop"),
    gate("concern", "No symptom, person in trouble, cry for help or urgency", stops.concern, stops.concern ? "none found" : quote(concerns), "stop"),
    gate("language", "Language recognised (Finnish, Swedish, English, Russian or Ukrainian)", stops.language,
      silent ? "no speech" : language === "unknown" || language === "mixed" ? language : lexLanguageNames[language], "stop"),
    gate("coverage", `Most words understood (at least ${pct(thresholds.minCoverage)})`, stops.coverage, pct(coverage), "stop"),
    gate("evidence", `Evidence for a class (score at least ${thresholds.recommendScore})`, stops.evidence, scorer.score.toFixed(1), "stop"),
    gate("confidence", `Evidence share at least ${pct(thresholds.recommendConfidence)}`, stops.confidence, pct(scorer.confidence), "stop"),
    gate("contain-evidence", `Strong evidence to contain (score at least ${thresholds.containScore}, share at least ${pct(thresholds.containConfidence)})`,
      containChecks["contain-evidence"], `${scorer.score.toFixed(1)} · ${pct(scorer.confidence)}`, "contain"),
    gate("length", `Short enough to contain (at most ${thresholds.maxContainWords} words)`, containChecks.length, String(words), "contain"),
    gate("policy", "The class policy and the channel allow containment", containChecks.policy,
      channelAllows ? (policy.mayContain ? "allowed" : "recommend-only class") : "recommend-only channel", "contain")
  ];

  const level: AutonomyLevel = decision === "contain-and-redirect" ? "L3"
    : decision === "escalate-to-human" ? "L0"
      : classPolicies[cls].fallbackLevel === "L2" && channelAllows ? "L2" : "L1";
  const redirect = decision === "escalate-to-human" ? redirects.none : classPolicies[cls].redirect;
  const emergencyScore = new Set(indicators.map((item) => item.id)).size * 3;
  const confidence = cls === "emergency" ? emergencyScore / (emergencyScore + 1) : scorer.confidence;

  const reasons: string[] = [];
  for (const item of indicators) reasons.push(`Emergency indicator \u201C${item.text}\u201D (${item.label})${item.fuzzy ? ", typo tolerated" : ""}.`);
  for (const item of concerns) reasons.push(`Concern marker \u201C${item.text}\u201D (${item.label}).`);
  for (const item of cues) reasons.push(`+${item.weight.toFixed(1)} \u201C${item.text}\u201D (${item.label}) supports ${item.class}.`);
  if (silent) reasons.push("No spoken or typed words, only silence or noise.");
  for (const item of gates) if (!item.passed && item.reached) reasons.push(`Gate failed: ${item.label} (${item.value}).`);

  return {
    text, channel, language, class: cls, confidence, decision, level, redirect,
    emergencyIndicators: indicators, concerns, cues, gates,
    scorer: { ...scorer, decision: scorerDecision(scorer, channel) },
    reasons, words, coverage, silent
  };
};

export interface LexiconSummary {
  emergencyWords: number;
  concernWords: number;
  cueWords: number;
  languages: readonly LexLang[];
}

const countWords = (words: Words): number => Object.values(words).reduce((sum, list) => sum + (list?.length ?? 0), 0);

export const lexiconSummary = (): LexiconSummary => ({
  emergencyWords: emergencyGroups.reduce((sum, group) => sum + countWords(group.words), 0),
  concernWords: [...concernGroups, ...negatableConcernGroups].reduce((sum, group) => sum + countWords(group.words), 0),
  cueWords: [...Object.values(classCues), ...Object.values(channelCues)].flat().reduce((sum, group) => sum + countWords(group.words), 0),
  languages: lexLanguages
});
