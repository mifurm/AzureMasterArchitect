// The Polish text of the interface, keyed by the English text like the Finnish and Swedish catalogues beside it.
// It is kept apart from them: messages.ts, messages.operator.ts and messages.scenarios.ts hold the Finnish and Swedish
// pair of each key, and each file here holds the Polish text of one slice of one of them, in the same order:
//   general-*   messages.ts            operator-*   messages.operator.ts            scenarios   messages.scenarios.ts
//   polish-calls   what the Polish calls put on screen (scenario text that is new with them, wherever its English key lives)
//   accident-calls   the same for the two road-accident calls (English and Ukrainian), whose English keys are in messages.scenarios.ts
//   city   messages.city.ts (Northstar City)
//   voice  messages.voice.ts (the sound of the calls)
//   flood  messages.flood.ts (the rogue flood lab)
// A key added to a source catalogue needs its Polish text here; i18n.test.ts fails on a missing, empty or stale entry,
// on a changed placeholder and on a key that two files both define.
import type { MessageKey } from "../messages";
import general1 from "./general-1";
import general2 from "./general-2";
import general3 from "./general-3";
import general4 from "./general-4";
import general5 from "./general-5";
import operator1 from "./operator-1";
import operator2 from "./operator-2";
import operator3 from "./operator-3";
import scenarios from "./scenarios";
import polishCalls from "./polish-calls";
import accidentCalls from "./accident-calls";
import database from "./database";
import city from "./city";
import voice from "./voice";
import flood from "./flood";

export const polishParts: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  "general-1": general1, "general-2": general2, "general-3": general3, "general-4": general4, "general-5": general5,
  "operator-1": operator1, "operator-2": operator2, "operator-3": operator3,
  scenarios, "polish-calls": polishCalls, "accident-calls": accidentCalls, database, city, voice, flood
};

export const polishMessages: Record<MessageKey, string> = {
  ...general1, ...general2, ...general3, ...general4, ...general5,
  ...operator1, ...operator2, ...operator3,
  ...scenarios, ...polishCalls, ...accidentCalls, ...database, ...city, ...voice, ...flood
};
