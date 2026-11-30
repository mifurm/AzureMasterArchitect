import { Icon, type IconName } from "../icons";
import type { Service } from "../shift/fleetSummary";

const icon: Record<Service, IconName> = { Ambulance: "cross", Police: "shield", Fire: "flame" };
const cls: Record<Service, string> = { Ambulance: "ems", Police: "police", Fire: "fire" };

/** The responding service as a coloured badge: shape (cross, shield, flame) and colour, never colour alone. */
export function ServiceBadge({ service, size = 22, off = false }: { service: Service; size?: number; off?: boolean }) {
  return (
    <span className={`op-badge ${cls[service]} ${off ? "off" : ""}`} style={{ width: size, height: size }}>
      <Icon name={icon[service]} size={Math.round(size * 0.56)} strokeWidth={2.2} />
    </span>
  );
}

export const serviceName: Record<Service, "Emergency Medical Services" | "Police" | "Fire and Rescue"> = {
  Ambulance: "Emergency Medical Services", Police: "Police", Fire: "Fire and Rescue"
};

export const serviceShort: Record<Service, "EMS" | "Police" | "Fire"> = { Ambulance: "EMS", Police: "Police", Fire: "Fire" };
