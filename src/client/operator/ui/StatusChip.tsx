import type { ReactNode } from "react";
import { Icon, type IconName } from "../icons";

export type Tone = "ok" | "info" | "warn" | "bad" | "mute";

/** A status as a coloured word with an icon, never colour alone. */
export function StatusChip({ tone, icon, children }: { tone: Tone; icon?: IconName; children: ReactNode }) {
  return <span className={`op-status op-status-${tone}`}>{icon && <Icon name={icon} size={12} />}{children}</span>;
}
