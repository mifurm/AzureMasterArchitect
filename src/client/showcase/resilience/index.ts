import type { LabMeta } from "../core";

export { PullThePlugLab, type PullThePlugLabProps } from "./PullThePlugLab";
export { createHttpTransport, TransportError, type ResilienceTransport } from "./transport";

export const pullThePlugMeta: LabMeta = {
  id: "pull-the-plug",
  title: "Pull the plug",
  tagline: "Kill the AI mid-call: the call, ERICA and dispatch never notice.",
  kpi: "ERICA availability \u2265 99.996% per month",
  chapter: 7,
  notes: {
    message:
      "Kill ASR, translation, a whole hub, even the WAN while a call is running. The operator's banner changes exactly as the failure table says, the second hub takes over, and the operational plane badge never leaves UP. Then overflow the call to another centre and show that anything replication had not delivered is listed, not guessed.",
    transition:
      "The breakers, timeouts and failover are the real resilience layer; the model endpoints are simulated, and every number carries its provenance. Resilience answers whether the AI can hurt the call. Next: what the whole six-centre network looks like under stress, in the Ministry's own KPIs."
  }
};
