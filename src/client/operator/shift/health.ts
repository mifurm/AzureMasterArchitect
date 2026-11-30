import { createContext, createElement, useContext, useEffect, useState, type ReactNode } from "react";
import { api, type HealthSnapshot } from "../../api";

export type Level = "ok" | "degraded" | "down" | "unknown";

export type Dependency = HealthSnapshot["dependencies"][number];

export interface HealthView {
  /** The workstation's own service: answers the deep health check. */
  service: Level;
  /** Saved calls: the database behind the sessions. */
  storage: Level;
  /** The assistant's dependencies (speech, translation, local model): any open circuit breaker degrades it. */
  assist: Level;
  /** Whether a street map is configured; otherwise the schematic is the map. */
  maps: "azure" | "schematic" | "unknown";
  version?: string;
  /** Each outbound dependency and the state of its circuit breaker, as the service reports it. */
  dependencies: readonly Dependency[];
}

const unknown: HealthView = { service: "unknown", storage: "unknown", assist: "unknown", maps: "unknown", dependencies: [] };

export const healthFrom = (snapshot: HealthSnapshot): Omit<HealthView, "maps"> => {
  const open = snapshot.dependencies.filter(dependency => dependency.state === "open").map(dependency => dependency.name);
  return {
    service: snapshot.status === "ok" ? "ok" : "degraded",
    storage: snapshot.database.status === "ok" ? "ok" : "down",
    assist: open.some(name => name !== "azure-maps") ? "degraded" : "ok",
    version: snapshot.version,
    dependencies: snapshot.dependencies
  };
};

/**
 * What the status bar reports, from the real health endpoint. Telephony and the ERICA link are not here on purpose:
 * this system has neither, so the bar must say "simulated" for them rather than imply a connection.
 */
function useHealthPoll(intervalMs: number): HealthView {
  const [health, setHealth] = useState<HealthView>(unknown);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const check = () => {
      api.health(controller.signal).then(snapshot => {
        if (active) setHealth(current => ({ ...current, ...healthFrom(snapshot) }));
      }).catch(() => {
        if (active && !controller.signal.aborted) setHealth(current => ({ ...current, service: "down", storage: "unknown", assist: "down" }));
      });
    };
    check();
    const timer = setInterval(check, intervalMs);
    api.fleetConfiguration().then(configuration => {
      if (active) setHealth(current => ({ ...current, maps: configuration.clientId ? "azure" : "schematic" }));
    }).catch(() => {
      if (active) setHealth(current => ({ ...current, maps: "schematic" }));
    });
    return () => {
      active = false;
      controller.abort();
      clearInterval(timer);
    };
  }, [intervalMs]);

  return health;
}

const HealthContext = createContext<HealthView>(unknown);

/** Polls the health endpoint once for the whole workstation; the status bar and the assistant strip share the result. */
export function HealthProvider({ children, intervalMs = 20_000 }: { children: ReactNode; intervalMs?: number }) {
  return createElement(HealthContext.Provider, { value: useHealthPoll(intervalMs) }, children);
}

export const useHealth = (): HealthView => useContext(HealthContext);
