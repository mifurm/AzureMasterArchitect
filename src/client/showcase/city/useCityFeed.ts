import { useEffect, useMemo, useReducer, useRef } from "react";
import { beatsBetween, type Beat, type NodeId } from "../../../shared/ministry/city/beats";
import { observeSession, type CityObservation } from "../../../shared/ministry/city/observe";
import type { SimulationSession } from "../../../shared/types";
import { placeAlong, type Placement } from "./iso";
import { routeBetween } from "./layout";

interface Scheduled {
  uid: string;
  beat: Beat;
  startsAt: number;
  endsAt: number;
}

export interface Traveller {
  uid: string;
  beat: Beat;
  progress: number;
  place: Placement;
}

export interface Caption {
  key: string;
  node: NodeId;
  beat: Beat;
}

export interface CityFeed {
  observation?: CityObservation;
  travellers: Traveller[];
  captions: Caption[];
  /** Nodes that have something moving to or from them right now. */
  busy: ReadonlySet<NodeId>;
  /** True while an approval stamp is still on its way to the barrier: the barrier must not lift before it arrives. */
  approvalInFlight: boolean;
  /** True once the approved unit has left the depot. */
  unitLeft: boolean;
  /** True while the approved unit is still on its way. */
  unitDriving: boolean;
}

const travelling: ReadonlySet<Beat["kind"]> = new Set(["voice", "words", "fact", "pin", "question", "proposal", "draft", "script", "alert", "stamp", "unit"]);
/** How long a caption stays after its beat has arrived. What reaches the operator stays longer: it is the thing to read. */
const stay = (beat: Beat): number => (beat.to === "operator" ? 6500 : 2400);
const TICK_MS = 33;

const ease = (t: number): number => (t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2);

/**
 * Turns the stream of session snapshots into things that move. The observation (what is true) updates at once;
 * the beats (what travels) are scheduled from the moment a snapshot arrives, so a whole step plays out over a few seconds.
 */
export function useCityFeed(session: SimulationSession | undefined, reducedMotion: boolean): CityFeed {
  const [, tick] = useReducer((count: number) => count + 1, 0);
  const queue = useRef<Scheduled[]>([]);
  const previous = useRef<SimulationSession | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);

  const observation = useMemo(() => (session ? observeSession(session) : undefined), [session]);

  useEffect(() => {
    if (!session) {
      previous.current = undefined;
      queue.current = [];
      tick();
      return;
    }
    const arrived = Date.now();
    // Another call starts from nothing: whatever was still moving belongs to the one before.
    const sameCall = previous.current?.id === session.id;
    const beats = beatsBetween(sameCall ? previous.current : undefined, session);
    previous.current = session;
    queue.current = [
      // A unit that was sent is where the call left it, not a caption that fades: it stays for as long as the call is on the stage.
      ...(sameCall ? queue.current.filter((item) => item.beat.kind === "unit" || item.endsAt + stay(item.beat) > arrived) : []),
      ...beats.map((beat) => ({ uid: `${session.id}:${beat.id}`, beat, startsAt: arrived + beat.delayMs, endsAt: arrived + beat.delayMs + beat.durationMs }))
    ];
    tick();
  }, [session]);

  const now = Date.now();
  const live = queue.current.some((item) => item.endsAt + stay(item.beat) > now);

  useEffect(() => {
    if (!live) {
      if (timer.current) clearInterval(timer.current);
      timer.current = undefined;
      return undefined;
    }
    if (!timer.current) timer.current = setInterval(tick, TICK_MS);
    return () => {
      if (timer.current) clearInterval(timer.current);
      timer.current = undefined;
    };
  }, [live]);

  const travellers: Traveller[] = [];
  const captions: Caption[] = [];
  const busy = new Set<NodeId>();
  let approvalInFlight = false;
  let unitLeft = false;
  let unitDriving = false;
  for (const { uid, beat, startsAt, endsAt } of queue.current) {
    const span = endsAt - startsAt;
    if (beat.id === "approved" && now < endsAt) approvalInFlight = true;
    if (beat.kind === "unit") {
      if (now >= startsAt) unitLeft = true;
      if (now >= startsAt && now < endsAt) unitDriving = true;
    }
    if (now >= startsAt && now < endsAt + 500) {
      busy.add(beat.from);
      busy.add(beat.to);
    }
    if (!reducedMotion && travelling.has(beat.kind) && now >= startsAt && now < endsAt) {
      const progress = ease((now - startsAt) / span);
      travellers.push({ uid, beat, progress, place: placeAlong(routeBetween(beat.from, beat.to), progress) });
    }
    const shownFrom = beat.from === beat.to || reducedMotion ? startsAt : startsAt + span * 0.7;
    if (now >= shownFrom && now < endsAt + stay(beat)) captions.push({ key: uid, node: beat.to, beat });
  }
  return { observation, travellers, captions, busy, approvalInFlight, unitLeft, unitDriving };
}
