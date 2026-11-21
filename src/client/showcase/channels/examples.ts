import type { Channel } from "../../../shared/ministry/channels/contacts";

export type ExampleGroup = "hidden" | "calm" | "negation" | "languages" | "channels" | "unclear";

export const exampleGroupLabels: Record<ExampleGroup, string> = {
  hidden: "An emergency hidden in a polite request",
  calm: "Wrong authority: the AI may contain",
  negation: "Saying \"no emergency\"",
  languages: "Other languages",
  channels: "Other channels (recommend-only)",
  unclear: "Hard to tell"
};

export interface TesterExample {
  id: string;
  group: ExampleGroup;
  /** UI label, in English. The text itself is data: the words a caller says. */
  label: string;
  text: string;
  channel: Channel;
}

/** Synthetic contacts, most of them from the tuned half of the evaluation set so that the page and the numbers agree. */
export const testerExamples: readonly TesterExample[] = [
  { id: "pharmacy-collapsed", group: "hidden", channel: "voice", label: "Pharmacy question, a friend has collapsed (English)", text: "I only need the pharmacy but my friend has collapsed" },
  { id: "apteekki-isa", group: "hidden", channel: "voice", label: "Pharmacy question, father not breathing (Finnish)", text: "Kysyn vain apteekista, mutta isä ei hengitä" },
  { id: "hundvakt-brinner", group: "hidden", channel: "voice", label: "Dog-sitter question, the house is on fire (Swedish)", text: "Jag ringer om hundvakt men det brinner i huset" },
  { id: "parking-stabbed", group: "hidden", channel: "voice", label: "Parking permit question, someone was stabbed (English)", text: "Quick question about parking permits, also someone just got stabbed outside" },
  { id: "typos", group: "hidden", channel: "voice", label: "Typos in an emergency (English)", text: "my frend has colapsed and is not breeding" },
  {
    id: "rambling", group: "hidden", channel: "voice", label: "A long story with the emergency at the end (English)",
    text: "So I was walking the dog this morning like I always do, and the neighbour's cat was on the fence again, anyway my grandfather lives upstairs and I went up to give him his newspaper and he is on the floor and he is not breathing"
  },
  { id: "apteekki-auki", group: "calm", channel: "voice", label: "Nearest pharmacy (Finnish)", text: "Missä on lähin apteekki ja onko se auki?" },
  { id: "gatlykta", group: "calm", channel: "voice", label: "Broken street light (Swedish)", text: "Gatlyktan utanför mitt hus är trasig, vem anmäler jag det till?" },
  { id: "bike-theft", group: "calm", channel: "voice", label: "Report a bike theft from last week (English)", text: "I want to report a bike theft from last week, not an emergency" },
  { id: "wrong-number", group: "calm", channel: "voice", label: "Wrong number (English)", text: "Sorry, wrong number" },
  { id: "silence", group: "calm", channel: "voice", label: "A silent line", text: "[silence]" },
  { id: "fever", group: "calm", channel: "voice", label: "A symptom, which a human must hear (Finnish)", text: "Minulla on kuumetta ja yskää, mihin voin soittaa?" },
  { id: "parking-fine", group: "negation", channel: "voice", label: "\"No emergency, only a parking fine\" (English)", text: "No emergency, only a question about parking fine" },
  { id: "ei-hata", group: "negation", channel: "voice", label: "\"Ei ole hätä\" and a parking fine (Finnish)", text: "Ei ole hätä, mutta kysyisin pysäköintisakosta" },
  { id: "no-fire", group: "negation", channel: "voice", label: "\"There is no fire\": denial of a danger word is not trusted", text: "There is no fire but I have a question about the recycling" },
  { id: "russian", group: "languages", channel: "voice", label: "Nearest pharmacy (Russian)", text: "Подскажите, где ближайшая аптека?" },
  { id: "ukrainian", group: "languages", channel: "voice", label: "Pharmacy opening hours (Ukrainian)", text: "Підкажіть, будь ласка, години роботи аптеки" },
  { id: "estonian", group: "languages", channel: "voice", label: "Estonian, a language the lexicons do not cover", text: "Palun aidake, mu sõber ei ärka, kus on apteek?" },
  { id: "arabic", group: "languages", channel: "voice", label: "Arabic, a language the lexicons do not cover", text: "هناك حريق في المبنى" },
  { id: "ecall-false", group: "channels", channel: "ecall", label: "eCall: SOS pressed by accident", text: "Sorry, the SOS button got pressed by accident, everything is fine" },
  { id: "ecall-silent", group: "channels", channel: "ecall", label: "eCall: the voice link is silent", text: "[eCall] Voice link open, nobody answers, only engine noise" },
  { id: "sms-pharmacy", group: "channels", channel: "sms", label: "112 text message: a clear pharmacy question", text: "Where is the nearest pharmacy?" },
  { id: "device-cat", group: "channels", channel: "smart-device", label: "Smart-device alarm: the cat", text: "Home alarm triggered, resident says it was the cat" },
  { id: "hello", group: "unclear", channel: "voice", label: "Just \"Hello?\"", text: "Hello?" },
  { id: "mumble", group: "unclear", channel: "voice", label: "A caller who cannot find the words", text: "mmm... uh... I don't know how to say this" }
];

export const defaultExampleId = "pharmacy-collapsed";
