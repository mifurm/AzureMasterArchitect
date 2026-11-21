import type { Actor, HumanRole } from "../shared/types";

export type RoleView =
  | "showcase"
  | "operations"
  | "demo"
  | "executive"
  | "evaluation"
  | "assurance"
  | "roles";

export interface HumanRoleProfile {
  id: HumanRole;
  label: string;
  organization: string;
  summary: string;
  responsibilities: string[];
  permissions: string[];
  defaultView: RoleView;
  canApproveDispatch: boolean;
  initials: string;
}

export interface AutomatedActorProfile {
  actor: Actor;
  summary: string;
  inputs: string[];
  outputs: string[];
  boundary: string;
}

export const humanRoles: HumanRoleProfile[] = [
  {
    id: "caller",
    label: "Emergency caller",
    organization: "Member of the public",
    summary: "Provides incident facts, location, language, corrections, and consent-relevant interaction.",
    responsibilities: ["Describe the emergency", "Confirm location", "Correct misunderstood facts"],
    permissions: ["Use guided call demonstration", "Request a human", "Provide or withhold information"],
    defaultView: "demo",
    canApproveDispatch: false,
    initials: "EC"
  },
  {
    id: "operator",
    label: "112 call taker",
    organization: "Emergency Response Centre",
    summary: "Owns the call, validates AI output, asks questions, handles fallback, and makes an emergency response decision.",
    responsibilities: ["Control the call", "Confirm critical facts", "Approve or reject recommendations", "Review the incident record"],
    permissions: ["Run scenarios", "Use transcription fallback", "Approve simulated dispatch", "Approve incident records"],
    defaultView: "operations",
    canApproveDispatch: true,
    initials: "OP"
  },
  {
    id: "dispatcher",
    label: "Dispatch coordinator",
    organization: "Emergency Response Centre",
    summary: "Reviews verified location, unit eligibility, capability, availability, and the proposed operational response.",
    responsibilities: ["Review eligible units", "Validate operational feasibility", "Approve or reject the response"],
    permissions: ["View call evidence", "Approve simulated dispatch", "Review resource exclusions"],
    defaultView: "operations",
    canApproveDispatch: true,
    initials: "DC"
  },
  {
    id: "supervisor",
    label: "Shift supervisor",
    organization: "Emergency Response Centre",
    summary: "Handles escalations, exceptions, overrides, staffing pressure, and call-quality supervision.",
    responsibilities: ["Resolve exceptions", "Review overrides", "Monitor safety and workload", "Support manual fallback"],
    permissions: ["All operational views", "Approve simulated dispatch", "Review complete audit trail"],
    defaultView: "operations",
    canApproveDispatch: true,
    initials: "SS"
  },
  {
    id: "quality",
    label: "Quality & training evaluator",
    organization: "Emergency Response Centre",
    summary: "Replays scenarios, compares baselines, reviews protocol adherence, and identifies coaching needs.",
    responsibilities: ["Run held-out tests", "Assess protocol coverage", "Review operator-AI interaction"],
    permissions: ["Evaluation dashboard", "Scenario replay", "Audit review"],
    defaultView: "evaluation",
    canApproveDispatch: false,
    initials: "QA"
  },
  {
    id: "hospital-clinician",
    label: "Hospital receiving lead",
    organization: "Receiving hospital",
    summary: "Uses structured pre-alert information to prepare the appropriate clinical pathway and handoff.",
    responsibilities: ["Review incoming pathway demand", "Monitor pre-alert completeness", "Prepare receiving capacity"],
    permissions: ["Executive KPI view", "Clinical pathway readiness", "Handoff reporting"],
    defaultView: "executive",
    canApproveDispatch: false,
    initials: "HR"
  },
  {
    id: "executive",
    label: "Agency / hospital executive",
    organization: "Executive leadership",
    summary: "Monitors public value, response targets, capacity, safety, workforce impact, and investment evidence.",
    responsibilities: ["Review value realization", "Monitor safety", "Fund or stop the next phase"],
    permissions: ["Executive dashboard", "Evaluation summary", "Assurance status"],
    defaultView: "executive",
    canApproveDispatch: false,
    initials: "EX"
  },
  {
    id: "protocol-owner",
    label: "Emergency protocol owner",
    organization: "Medical, police, fire, or rescue service",
    summary: "Owns approved protocol content, versions, citations, effective dates, and conflict resolution.",
    responsibilities: ["Approve protocol corpus", "Resolve conflicting guidance", "Review mandatory questions"],
    permissions: ["Evaluation detail", "Protocol evidence", "Assurance controls"],
    defaultView: "assurance",
    canApproveDispatch: false,
    initials: "PO"
  },
  {
    id: "governance",
    label: "Privacy, security & AI governance",
    organization: "Agency / Ministry assurance",
    summary: "Reviews legal basis, privacy, security, high-risk AI controls, evidence, and human oversight.",
    responsibilities: ["Review controls", "Assess risks", "Approve pilot readiness", "Monitor language claims"],
    permissions: ["Assurance register", "Audit evidence", "Evaluation and fairness results"],
    defaultView: "assurance",
    canApproveDispatch: false,
    initials: "GV"
  },
  {
    id: "administrator",
    label: "Platform administrator",
    organization: "Operations engineering",
    summary: "Operates environments, provider adapters, versions, observability, resilience, and rollback.",
    responsibilities: ["Monitor service health", "Manage versions", "Operate fallback", "Protect secrets and identity"],
    permissions: ["Architecture view", "Technical evidence", "Service and fallback status"],
    defaultView: "assurance",
    canApproveDispatch: false,
    initials: "PA"
  },
  {
    id: "language-specialist",
    label: "Language & accessibility specialist",
    organization: "Quality and inclusion",
    summary: "Reviews translation quality, language fairness, accessibility, and support-claim evidence.",
    responsibilities: ["Review language sets", "Validate critical translations", "Identify evidence gaps"],
    permissions: ["Language reporting", "Fairness evaluation", "Scenario replay"],
    defaultView: "evaluation",
    canApproveDispatch: false,
    initials: "LA"
  },
  {
    id: "employee-representative",
    label: "Employee representative",
    organization: "Workforce representation",
    summary: "Reviews workload, role change, automation bias, training, and workforce impacts.",
    responsibilities: ["Review workload evidence", "Represent operator concerns", "Assess training needs"],
    permissions: ["Executive workforce metrics", "Evaluation summary", "Role boundaries"],
    defaultView: "executive",
    canApproveDispatch: false,
    initials: "ER"
  }
];

export const automatedActors: AutomatedActorProfile[] = [
  {
    actor: "Call Assist Agent",
    summary: "Creates the real-time transcript, translation, speaker turns, and structured facts.",
    inputs: ["Synthetic audio stream", "Language evidence", "Prior confirmed facts"],
    outputs: ["Transcript", "Translation", "Fact candidates", "Confidence and source"],
    boundary: "Cannot confirm low-confidence facts or take an operational action."
  },
  {
    actor: "Triage Guidance Agent",
    summary: "Retrieves the applicable approved protocol and recommends the next question.",
    inputs: ["Confirmed facts", "Versioned protocol corpus"],
    outputs: ["Next question", "Rationale", "Citation", "Missing mandatory fields"],
    boundary: "Cannot diagnose, invent guidance, or autonomously determine a disposition."
  },
  {
    actor: "Location Verification Agent",
    summary: "Resolves spoken addresses and landmarks to ranked location candidates.",
    inputs: ["Location phrases", "Synthetic geocoder"],
    outputs: ["Candidates", "Coordinates", "Confidence", "Conflict state"],
    boundary: "An unverified location keeps the resource and dispatch gates closed."
  },
  {
    actor: "Dispatch Proposal Agent",
    summary: "Ranks eligible units by location, availability, capability, and deterministic rules.",
    inputs: ["Verified location", "Incident needs", "Synthetic unit status"],
    outputs: ["Ranked response proposal", "Exclusions", "Reasoning evidence"],
    boundary: "Can propose only; it has no dispatch execution authority."
  },
  {
    actor: "Incident Record Agent",
    summary: "Builds a source-aware structured record draft from confirmed call state.",
    inputs: ["Confirmed facts", "Call events", "Human response decision"],
    outputs: ["Draft record", "Completeness", "Unconfirmed fields"],
    boundary: "The operator owns review and final approval."
  },
  {
    actor: "Non-Urgent Contact Agent",
    summary: "Completes one eligible information script while monitoring every turn for danger.",
    inputs: ["Caller intent", "Approved script", "Emergency indicators"],
    outputs: ["Approved information", "Disposition", "Escalation reason"],
    boundary: "Stops immediately on urgency, uncertainty, unsupported intent, or caller request."
  },
  {
    actor: "Safety Policy",
    summary: "Enforces authority, location, confidence, language, fallback, and human-approval gates.",
    inputs: ["Session state", "Role", "Agent outputs", "Policy versions"],
    outputs: ["Allow", "Block", "Escalate", "Manual fallback", "Audit evidence"],
    boundary: "Policy cannot be changed by caller speech or another agent."
  }
];

export const getHumanRole = (id: HumanRole): HumanRoleProfile =>
  humanRoles.find((role) => role.id === id) ?? humanRoles[1];
