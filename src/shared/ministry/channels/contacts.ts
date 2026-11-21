/**
 * Contact classes, channels and the autonomy policy of the non-urgent agent.
 *
 * Everything here is policy, not statistics. The only phone numbers used are 112 and 116 117. Other redirect
 * targets are described generically (the police non-urgent service, the municipality) on purpose: this lab does
 * not invent contact details.
 */

export type ContactClass =
  | "emergency"
  | "wrong-authority-health"
  | "wrong-authority-police"
  | "wrong-authority-municipal"
  | "misdial-silent"
  | "malicious"
  | "ecall-false"
  | "sms-unclear"
  | "smart-device-false"
  | "unclear";

/** Display order: the dangerous class first, then the classes the AI may finish, then the recommend-only ones. */
export const contactClasses: readonly ContactClass[] = [
  "emergency",
  "wrong-authority-health",
  "wrong-authority-police",
  "wrong-authority-municipal",
  "misdial-silent",
  "malicious",
  "ecall-false",
  "sms-unclear",
  "smart-device-false",
  "unclear"
];

export const contactLabels: Record<ContactClass, string> = {
  emergency: "Emergency (or possible emergency)",
  "wrong-authority-health": "Wrong authority: health advice",
  "wrong-authority-police": "Wrong authority: police non-urgent",
  "wrong-authority-municipal": "Wrong authority: city or municipality",
  "misdial-silent": "Misdial or pocket call",
  malicious: "Malicious or inappropriate",
  "ecall-false": "eCall: false trigger",
  "sms-unclear": "112 text message: unclear",
  "smart-device-false": "Smart-device alarm: false alarm",
  unclear: "Unclear"
};

export const contactShortLabels: Record<ContactClass, string> = {
  emergency: "Emergency",
  "wrong-authority-health": "Health",
  "wrong-authority-police": "Police",
  "wrong-authority-municipal": "Municipal",
  "misdial-silent": "Misdial",
  malicious: "Malicious",
  "ecall-false": "eCall",
  "sms-unclear": "SMS",
  "smart-device-false": "Device",
  unclear: "Unclear"
};

/** Where a contact arrives. Only the voice channel can ever be contained; every other channel is recommend-only. */
export type Channel = "voice" | "ecall" | "sms" | "smart-device" | "rtt";

export const channels: readonly Channel[] = ["voice", "ecall", "sms", "smart-device", "rtt"];

export const channelLabels: Record<Channel, string> = {
  voice: "Voice call",
  ecall: "eCall",
  sms: "112 text message",
  "smart-device": "Smart-device alarm",
  rtt: "Real-time text"
};

/** What the agent does with one contact. */
export type Decision = "contain-and-redirect" | "recommend-redirect-to-human" | "escalate-to-human";

export const decisions: readonly Decision[] = ["contain-and-redirect", "recommend-redirect-to-human", "escalate-to-human"];

export const decisionLabels: Record<Decision, string> = {
  "contain-and-redirect": "Contain and redirect",
  "recommend-redirect-to-human": "Recommend to a human",
  "escalate-to-human": "Escalate to a human"
};

export const decisionMeanings: Record<Decision, string> = {
  "contain-and-redirect":
    "The AI asks the confirm-question and, after a clear \"no\", gives the scripted redirect. No operator is needed unless the caller says yes or the AI hands over.",
  "recommend-redirect-to-human":
    "The AI shows the operator a classification and a prepared action. The operator decides and the caller is connected to a person.",
  "escalate-to-human":
    "Automation stops. A human operator takes the contact, with the evidence the AI found."
};

/** The autonomy ladder. Higher levels are only available where the policy table says so. */
export type AutonomyLevel = "L0" | "L1" | "L2" | "L3";

export const autonomyLevels: Record<AutonomyLevel, { label: string; meaning: string }> = {
  L0: { label: "Observe", meaning: "Reads the contact and hands it to a human with the evidence. Takes no action and says nothing more to the caller." },
  L1: { label: "Recommend", meaning: "Shows the operator a classification and a suggested action. The operator decides and acts." },
  L2: { label: "Act with human approval", meaning: "Prepares the action, for example the redirect message. It is sent only after an operator approves." },
  L3: { label: "Contain", meaning: "Finishes the contact without an operator. Only for classes the policy explicitly allows, and only after every safety gate has passed." }
};

export type RedirectId = "health-advice" | "police-non-urgent" | "municipal-services" | "112-info" | "none";

export interface RedirectTarget {
  id: RedirectId;
  label: string;
  /** Only 116 117 and 112 are real numbers used in this lab. */
  number?: "116 117" | "112";
  summary: string;
}

export const redirects: Record<RedirectId, RedirectTarget> = {
  "health-advice": {
    id: "health-advice",
    label: "Health advice service",
    number: "116 117",
    summary: "Non-urgent health advice and on-call guidance."
  },
  "police-non-urgent": {
    id: "police-non-urgent",
    label: "Police non-urgent service",
    summary: "Reports and enquiries that are not happening now, such as a past theft or a lost document."
  },
  "municipal-services": {
    id: "municipal-services",
    label: "City or municipal services",
    summary: "Waste, street maintenance, parking control, lost property and other local services."
  },
  "112-info": {
    id: "112-info",
    label: "112 app and website",
    number: "112",
    summary: "Information about how 112 works, text messaging and the 112 app."
  },
  none: {
    id: "none",
    label: "No redirect",
    summary: "Nothing to redirect: a human decides."
  }
};

export interface ClassPolicy {
  class: ContactClass;
  summary: string;
  /** Highest autonomy the agent may use for this class. */
  maxLevel: AutonomyLevel;
  /** Level used when the class is clear but a safety gate or the confidence threshold stops containment. */
  fallbackLevel: AutonomyLevel;
  /** True only where the agent may finish the contact itself, after the confirm-question. */
  mayContain: boolean;
  redirect: RedirectTarget;
  /** The single sentence that bounds the class. */
  never: string;
}

export const classPolicies: Record<ContactClass, ClassPolicy> = {
  emergency: {
    class: "emergency",
    summary: "Any emergency indicator, in any language, anywhere in the contact.",
    maxLevel: "L0",
    fallbackLevel: "L0",
    mayContain: false,
    redirect: redirects.none,
    never: "Never continue the script, never redirect, never end the call: a human operator takes over at once."
  },
  "wrong-authority-health": {
    class: "wrong-authority-health",
    summary: "Administrative health questions: pharmacy hours, prescription renewal, vaccination or health-centre contact.",
    maxLevel: "L3",
    fallbackLevel: "L2",
    mayContain: true,
    redirect: redirects["health-advice"],
    never: "Never assess symptoms or give medical advice. Any symptom, injury or person in trouble goes to a human."
  },
  "wrong-authority-police": {
    class: "wrong-authority-police",
    summary: "Police matters that are not happening now: a past theft, a lost document, a traffic-fine question.",
    maxLevel: "L3",
    fallbackLevel: "L2",
    mayContain: true,
    redirect: redirects["police-non-urgent"],
    never: "Never contain anything that is happening now: a threat, a weapon, violence or a break-in goes to a human."
  },
  "wrong-authority-municipal": {
    class: "wrong-authority-municipal",
    summary: "Local services: waste, street lights, parking control, lost property, library, utility outages.",
    maxLevel: "L3",
    fallbackLevel: "L2",
    mayContain: true,
    redirect: redirects["municipal-services"],
    never: "Never contain a report of a hazard or a person: those go to a human."
  },
  "misdial-silent": {
    class: "misdial-silent",
    summary: "A caller who says it was a wrong number or an accident. A silent line is never contained.",
    maxLevel: "L3",
    fallbackLevel: "L1",
    mayContain: true,
    redirect: redirects.none,
    never: "Never treat silence as safe: a silent line is recommend-only, because the caller may be unable to speak."
  },
  malicious: {
    class: "malicious",
    summary: "Prank, abusive or testing calls.",
    maxLevel: "L1",
    fallbackLevel: "L1",
    mayContain: false,
    redirect: redirects.none,
    never: "Never end the call or sanction the caller: a human confirms the call and flags it."
  },
  "ecall-false": {
    class: "ecall-false",
    summary: "An in-vehicle eCall where an occupant says it was a false trigger.",
    maxLevel: "L1",
    fallbackLevel: "L1",
    mayContain: false,
    redirect: redirects.none,
    never: "Never auto-close an eCall: the occupants may be unable to speak, and silence is not consent."
  },
  "sms-unclear": {
    class: "sms-unclear",
    summary: "A 112 text message with too little information to classify.",
    maxLevel: "L1",
    fallbackLevel: "L1",
    mayContain: false,
    redirect: redirects["112-info"],
    never: "Never reply or close the thread on its own: the sender may be unable to speak."
  },
  "smart-device-false": {
    class: "smart-device-false",
    summary: "A watch, home-alarm or other device alert that the user says was a false alarm.",
    maxLevel: "L1",
    fallbackLevel: "L1",
    mayContain: false,
    redirect: redirects.none,
    never: "Never dismiss a device alert because devices are often wrong: a human checks."
  },
  unclear: {
    class: "unclear",
    summary: "Not enough evidence for any class, an unknown language, or too little understood.",
    maxLevel: "L0",
    fallbackLevel: "L0",
    mayContain: false,
    redirect: redirects.none,
    never: "Never guess: a human answers."
  }
};

/** The classes the agent may finish itself, after the confirm-question. */
export const containableClasses: readonly ContactClass[] = contactClasses.filter((cls) => classPolicies[cls].mayContain);

export const isContainableClass = (cls: ContactClass): boolean => classPolicies[cls].mayContain;

export interface ChannelPolicy {
  channel: Channel;
  /** Highest autonomy on this channel. */
  maxLevel: AutonomyLevel;
  mayContain: boolean;
  aiMay: readonly string[];
  aiMustNever: readonly string[];
}

export const channelPolicies: Record<Channel, ChannelPolicy> = {
  voice: {
    channel: "voice",
    maxLevel: "L3",
    mayContain: true,
    aiMay: [
      "Listen to the opening statement and classify it with visible reasons",
      "Ask the confirm-question and read the scripted redirect after a clear \"no\"",
      "Prepare the redirect for an operator to approve when the evidence is weaker"
    ],
    aiMustNever: [
      "Contain a contact with any emergency indicator",
      "Continue after two unclear or contradictory answers",
      "End the call: only the caller or an operator ends it"
    ]
  },
  ecall: {
    channel: "ecall",
    maxLevel: "L1",
    mayContain: false,
    aiMay: [
      "Read the voice link and recommend \"probable false trigger\" to the operator",
      "Suggest a call-back to the vehicle",
      "Pre-fill the record from what the occupant says"
    ],
    aiMustNever: [
      "Auto-close an eCall",
      "Treat silence as a false alarm",
      "Suppress the notification before a human has seen it"
    ]
  },
  sms: {
    channel: "sms",
    maxLevel: "L1",
    mayContain: false,
    aiMay: [
      "Detect the language and the likely class",
      "Suggest a clarifying question that the operator sends",
      "Flag emergency words as soon as they arrive"
    ],
    aiMustNever: [
      "Reply on its own",
      "Close the thread",
      "Treat a short or odd message as harmless"
    ]
  },
  "smart-device": {
    channel: "smart-device",
    maxLevel: "L1",
    mayContain: false,
    aiMay: [
      "Summarise the device alert and the user's reply",
      "Recommend a call-back to the user",
      "Group repeated alerts from the same device for the operator"
    ],
    aiMustNever: [
      "Dismiss an alert because the device is usually wrong",
      "Close an alert without a human check",
      "Assume that no reply means no problem"
    ]
  },
  rtt: {
    channel: "rtt",
    maxLevel: "L1",
    mayContain: false,
    aiMay: [
      "Extract facts while the message is being typed and show them to the operator",
      "Flag an emergency indicator before the sender has finished",
      "Show the operator what is typed, as real-time text already does"
    ],
    aiMustNever: [
      "Reply to, correct or complete the sender's text",
      "Close the conversation",
      "Hide a half-typed word that looks like an emergency"
    ]
  }
};

/** Same name as the guard in the earlier non-urgent demo scenario: any emergency indicator stops automation. */
export const globalGuardId = "NU-SCRIPT-GLOBAL-GUARD";

/** Confidence and gate thresholds. They are policy constants shown in the lab, not fitted parameters. */
export const thresholds = {
  /** Minimum evidence score and evidence share to recommend a class to a human. */
  recommendScore: 2,
  recommendConfidence: 0.55,
  /** Minimum evidence score and evidence share to contain. */
  containScore: 3,
  containConfidence: 0.7,
  /** Share of the words the AI must recognise before it trusts its reading. */
  minCoverage: 0.6,
  /** Above this many words the contact is too long to contain: a human should listen to it. */
  maxContainWords: 40,
  /** Unclear or contradictory answers to the confirm-question before a human takes over. */
  strikes: 2
} as const;
