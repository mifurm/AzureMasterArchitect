import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import type { HumanRole } from "../../../shared/types";
import { getHumanRole } from "../../roles";

/** The roles that work calls and may approve a response; the server enforces the same list. */
export const operationalRoles = ["operator", "dispatcher", "supervisor"] as const satisfies readonly HumanRole[];
export type OperationalRole = (typeof operationalRoles)[number];

const roleStorageKey = "northstar112.operator-role";

/** Synthetic people, so no real name appears anywhere. */
const people: Record<OperationalRole, { name: string; initials: string }> = {
  operator: { name: "Aino Virtanen", initials: "AV" },
  dispatcher: { name: "Jari Koskinen", initials: "JK" },
  supervisor: { name: "Liisa Nieminen", initials: "LN" }
};

export interface OperatorIdentity {
  name: string;
  initials: string;
  role: OperationalRole;
  /** The English role label; translate with `tr` before showing it. */
  roleLabel: string;
  desk: string;
  centre: string;
  setRole(role: OperationalRole): void;
}

const readRole = (): OperationalRole => {
  try {
    const saved = localStorage.getItem(roleStorageKey);
    if (operationalRoles.some(role => role === saved)) return saved as OperationalRole;
  } catch (error) {
    console.warn("The operator role could not be read:", error);
  }
  return "operator";
};

const IdentityContext = createContext<OperatorIdentity | undefined>(undefined);

export function OperatorIdentityProvider({ children, centre = "Kerava", desk = "14" }: { children: ReactNode; centre?: string; desk?: string }) {
  const [role, setCurrent] = useState<OperationalRole>(readRole);
  const setRole = useCallback((next: OperationalRole) => {
    setCurrent(next);
    try {
      localStorage.setItem(roleStorageKey, next);
    } catch (error) {
      console.warn("The operator role could not be saved:", error);
    }
  }, []);
  const value = useMemo<OperatorIdentity>(() => ({
    ...people[role], role, roleLabel: getHumanRole(role).label, desk, centre, setRole
  }), [role, desk, centre, setRole]);
  return <IdentityContext.Provider value={value}>{children}</IdentityContext.Provider>;
}

export function useOperator(): OperatorIdentity {
  const value = useContext(IdentityContext);
  if (!value) throw new Error("The operator identity provider is missing.");
  return value;
}
