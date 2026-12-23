// VIS08: what the kitchen viewer plays back, whatever its source.

export type PlaybackMode = 'AI_PLAN' | 'STANDALONE';

export type ActivityCode = 'ASSEMBLY' | 'COOKING';

export type ResourceType = 'ASSEMBLY_EMPLOYEE' | 'OVEN';

export interface PizzaComponentView {
  id: string;
  name: string;
  typeCode: string;
}

// One pizza to prepare, with the identifiers of the order and the work item
// kept as they came from the REST API (BCK12).
export interface SchedulePizza {
  workItemId: string;
  orderNumber: string | null;
  kind: 'REGULAR' | 'SPECIAL';
  name: string;
  sizeCode: string;
  sizeName: string;
  doughUnits: number;
  components: PizzaComponentView[];
  // Arrival metadata: when the order was confirmed and its place in the feed.
  arrivedAt: string | null;
  acceptanceSequence: number | null;
}

export interface ScheduleResource {
  id: string;
  type: ResourceType;
  name: string;
  capacity: number;
  // Where the resource is in the 3D kitchen: the oven placement index, or the
  // equipment an assembly employee works at.
  ovenIndex: number | null;
  equipmentId: string | null;
}

// Offsets in seconds from the plan origin, as in the contract v1.
export interface ScheduledActivity {
  activityId: string;
  workItemId: string;
  activity: ActivityCode;
  resourceId: string;
  // 1-based oven slot; null for assembly.
  slot: number | null;
  startS: number;
  endS: number;
}

export interface KitchenSchedule {
  mode: PlaybackMode;
  // AI plan identification; null in the standalone mode.
  plan: { id: string; version: number; status: string; simulation: boolean } | null;
  // Plan origin (epoch milliseconds): offset 0 of every activity.
  originMs: number;
  // Processing order given by the AI: used to break ties, never to re-plan.
  dispatchSequence: string[];
  pizzas: SchedulePizza[];
  resources: ScheduleResource[];
  activities: ScheduledActivity[];
}

// How long a finished pizza stays on the exit rollers, with its readiness
// notice, in playback seconds (VIS08: three-second readiness overlay).
export const READINESS_NOTICE_S = 3;

export function scheduleStartS(schedule: KitchenSchedule): number {
  return schedule.activities.reduce((min, activity) => Math.min(min, activity.startS), Infinity);
}

// The last instant with scheduled work (including the readiness notices).
export function scheduleEndS(schedule: KitchenSchedule): number {
  const lastEnd = schedule.activities.reduce((max, activity) => Math.max(max, activity.endS), -Infinity);
  return lastEnd + READINESS_NOTICE_S;
}
