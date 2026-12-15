import type { ComponentType } from "react";
import type { LabMeta } from "./core/types";
import { YourNumbers, yourNumbersMeta } from "./NumbersChapter";
import { SameCallTwice, sameCallMeta } from "./hero";
import { PullThePlugLab, pullThePlugMeta } from "./resilience";
import { SurgeTwinLab, surgeTwinMeta } from "./capacity";
import { BenchmarkLab, BreakItLab, benchmarkMeta, breakItMeta } from "./truth";
import {
  EvidencePackLab, PilotDesignLab, QaCopilotLab, evidencePackMeta, pilotDesignMeta, qaCopilotMeta
} from "./assurance";
import { AgentTraceLab, LocationLab, agentTraceMeta, locationMeta } from "./agents";
import { AgentCityLab, agentCityMeta } from "./city";
import { RogueFloodLab, rogueFloodMeta } from "./flood";
import { ChannelsLab, NonUrgentLab, channelsMeta, nonUrgentMeta } from "./channels";
import { InterpreterBridgeLab, interpreterBridgeMeta } from "./language";
import { TrustCockpitLab, trustCockpitMeta } from "./trust";

export interface LabEntry {
  meta: LabMeta;
  Component: ComponentType;
}

/**
 * Every showcase lab. Labs with a chapter number form the guided story in order; the others are listed as "more labs".
 * Each lab owns its own directory and exports a component and a LabMeta.
 */
export const labs: LabEntry[] = [
  { meta: yourNumbersMeta, Component: YourNumbers },
  { meta: sameCallMeta, Component: SameCallTwice },
  { meta: interpreterBridgeMeta, Component: InterpreterBridgeLab },
  { meta: benchmarkMeta, Component: BenchmarkLab },
  { meta: breakItMeta, Component: BreakItLab },
  { meta: trustCockpitMeta, Component: TrustCockpitLab },
  { meta: pullThePlugMeta, Component: PullThePlugLab },
  { meta: surgeTwinMeta, Component: SurgeTwinLab },
  { meta: evidencePackMeta, Component: EvidencePackLab },
  { meta: pilotDesignMeta, Component: PilotDesignLab },
  { meta: qaCopilotMeta, Component: QaCopilotLab },
  { meta: locationMeta, Component: LocationLab },
  { meta: agentTraceMeta, Component: AgentTraceLab },
  { meta: agentCityMeta, Component: AgentCityLab },
  { meta: rogueFloodMeta, Component: RogueFloodLab },
  { meta: nonUrgentMeta, Component: NonUrgentLab },
  { meta: channelsMeta, Component: ChannelsLab }
];

export const storyLabs = (entries: readonly LabEntry[] = labs): LabEntry[] =>
  entries.filter((entry) => entry.meta.chapter !== null)
    .sort((a, b) => (a.meta.chapter as number) - (b.meta.chapter as number));

export const moreLabs = (entries: readonly LabEntry[] = labs): LabEntry[] =>
  entries.filter((entry) => entry.meta.chapter === null);
