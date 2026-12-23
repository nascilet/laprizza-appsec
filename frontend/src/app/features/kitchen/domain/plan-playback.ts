// VIS08: the state of the kitchen at one simulated instant.

import {
  READINESS_NOTICE_S,
  scheduleEndS,
  scheduleStartS,
  type KitchenSchedule,
  type ScheduledActivity,
  type SchedulePizza,
} from './kitchen-schedule';

export type PizzaPhase =
  | 'pending'     // its first activity has not started
  | 'assembling'  // ASSEMBLY running
  | 'staged'      // assembled, waiting for its oven slot
  | 'cooking'     // COOKING running
  | 'ready'       // baked: readiness notice, on the exit rollers
  | 'done';       // workflow over: no longer shown

export interface PizzaFrame {
  pizza: SchedulePizza;
  phase: PizzaPhase;
  assembly: ScheduledActivity | null;
  cooking: ScheduledActivity | null;
  // 0..1 within the running activity (1 once it is over).
  assemblyProgress: number;
  cookingProgress: number;
  // Seconds since baking ended (ready phase).
  readyForS: number;
  // Place in the AI dispatch sequence (ties are broken by it).
  dispatchRank: number;
}

export interface ResourceFrame {
  resourceId: string;
  // Work items using the resource now; for ovens, indexed by slot - 1.
  busyWith: Array<string | null>;
}

export interface PlaybackFrame {
  t: number;
  startS: number;
  endS: number;
  pizzas: PizzaFrame[];
  resources: ResourceFrame[];
  pendingCount: number;
  inFlightCount: number;
  // Baked and out of the readiness window: their planned workflow is over.
  completedCount: number;
  // Nothing scheduled remains pending or in flight: the animation can stop.
  finished: boolean;
}

const progress = (activity: ScheduledActivity | null, t: number): number => {
  if (!activity) {
    return 1;
  }
  if (t <= activity.startS) {
    return 0;
  }
  if (t >= activity.endS) {
    return 1;
  }
  return (t - activity.startS) / (activity.endS - activity.startS);
};

function phaseOf(assembly: ScheduledActivity | null, cooking: ScheduledActivity | null, t: number): PizzaPhase {
  const first = assembly ?? cooking;
  if (!first || t < first.startS) {
    return 'pending';
  }
  if (assembly && t < assembly.endS) {
    return 'assembling';
  }
  if (!cooking) {
    return 'done';
  }
  if (t < cooking.startS) {
    return 'staged';
  }
  if (t < cooking.endS) {
    return 'cooking';
  }
  return t < cooking.endS + READINESS_NOTICE_S ? 'ready' : 'done';
}

interface ScheduleIndex {
  rank: Map<string, number>;
  activitiesOf: Map<string, { assembly: ScheduledActivity | null; cooking: ScheduledActivity | null }>;
}

// A schedule never changes once built (a new pizza makes a new one): its
// lookups are built once, not on every frame.
const indices = new WeakMap<KitchenSchedule, ScheduleIndex>();

function indexOf(schedule: KitchenSchedule): ScheduleIndex {
  let index = indices.get(schedule);
  if (!index) {
    const activitiesOf: ScheduleIndex['activitiesOf'] = new Map();
    for (const activity of schedule.activities) {
      const entry = activitiesOf.get(activity.workItemId) ?? { assembly: null, cooking: null };
      if (activity.activity === 'ASSEMBLY') {
        entry.assembly = activity;
      } else {
        entry.cooking = activity;
      }
      activitiesOf.set(activity.workItemId, entry);
    }
    index = { rank: new Map(schedule.dispatchSequence.map((id, i) => [id, i])), activitiesOf };
    indices.set(schedule, index);
  }
  return index;
}

export function playbackAt(schedule: KitchenSchedule, t: number): PlaybackFrame {
  const { rank, activitiesOf } = indexOf(schedule);

  const pizzas: PizzaFrame[] = schedule.pizzas.map(pizza => {
    const { assembly, cooking } = activitiesOf.get(pizza.workItemId) ?? { assembly: null, cooking: null };
    return {
      pizza,
      phase: phaseOf(assembly, cooking, t),
      assembly,
      cooking,
      assemblyProgress: progress(assembly, t),
      cookingProgress: progress(cooking, t),
      readyForS: cooking ? Math.max(0, t - cooking.endS) : 0,
      dispatchRank: rank.get(pizza.workItemId) ?? Number.MAX_SAFE_INTEGER,
    };
  });

  pizzas.sort((a, b) =>
    a.dispatchRank - b.dispatchRank
    || firstStart(a) - firstStart(b)
    || a.pizza.workItemId.localeCompare(b.pizza.workItemId));

  const resources: ResourceFrame[] = schedule.resources.map(resource => ({
    resourceId: resource.id,
    busyWith: resource.type === 'OVEN' ? Array.from({ length: resource.capacity }, () => null) : [],
  }));
  const resourceFrames = new Map(resources.map(frame => [frame.resourceId, frame]));

  for (const activity of schedule.activities) {
    if (t < activity.startS || t >= activity.endS) {
      continue;
    }
    const frame = resourceFrames.get(activity.resourceId);
    if (!frame) {
      continue;
    }
    if (activity.activity === 'COOKING' && activity.slot !== null) {
      frame.busyWith[activity.slot - 1] = activity.workItemId;
    } else {
      frame.busyWith.push(activity.workItemId);
    }
  }

  const pendingCount = pizzas.filter(frame => frame.phase === 'pending').length;
  const inFlightCount = pizzas.filter(frame => frame.phase !== 'pending' && frame.phase !== 'done').length;
  const completedCount = pizzas.filter(frame => frame.phase === 'done').length;

  return {
    t,
    startS: schedule.activities.length > 0 ? scheduleStartS(schedule) : 0,
    endS: schedule.activities.length > 0 ? scheduleEndS(schedule) : 0,
    pizzas,
    resources,
    pendingCount,
    inFlightCount,
    completedCount,
    finished: pendingCount === 0 && inFlightCount === 0,
  };
}

function firstStart(frame: PizzaFrame): number {
  return (frame.assembly ?? frame.cooking)?.startS ?? Infinity;
}

// Pizzas whose readiness notice is showing, with the playback seconds left.
export function readinessNotices(frame: PlaybackFrame): Array<{ pizza: SchedulePizza; remainingS: number }> {
  return frame.pizzas
    .filter(pizza => pizza.phase === 'ready')
    .map(pizza => ({ pizza: pizza.pizza, remainingS: READINESS_NOTICE_S - pizza.readyForS }));
}
