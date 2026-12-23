import {
  PLANNING_CONTRACT_VERSION,
  type KitchenRevision,
  type PlanActivity,
  type PlanningInputSnapshot,
  type ScheduleResult
} from '../models/planning-contract.model';

// WEB11 (ADR-0036): the SPA shows and plays the planner's intervals as they
// are. These functions only read the result: they never recalculate
// durations, reorder activities or fill in missing values.

export type PlaybackProblemCode =
  | 'UNSUPPORTED_CONTRACT'
  | 'MISSING_ORIGIN'
  | 'NO_ACTIVITIES'
  | 'NON_POSITIVE_DURATION'
  | 'INCONSISTENT_INTERVAL'
  | 'UNKNOWN_DEPENDENCY'
  | 'DEPENDENCY_ORDER'
  | 'SNAPSHOT_MISMATCH'
  | 'UNKNOWN_WORK_ITEM'
  | 'UNKNOWN_RESOURCE'
  | 'INVALID_SLOT';

export interface PlaybackProblem {
  code: PlaybackProblemCode;
  activityId?: string;
  ref?: string;
}

export interface TimelineActivity extends PlanActivity {
  startsAt: string;
  endsAt: string;
}

export interface TimelineLane {
  resourceId: string;
  type: string;
  capacity: number | null;
  activities: TimelineActivity[];
}

export interface PlanTimeline {
  planOrigin: string;
  fromOffsetS: number;
  toOffsetS: number;
  lanes: TimelineLane[];
  activities: TimelineActivity[];
}

// The origin must be an absolute instant with its time zone.
const ABSOLUTE_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?([zZ]|[+-]\d{2}:\d{2})$/;

export function absoluteAt(planOrigin: string, offsetS: number): string {
  return new Date(Date.parse(planOrigin) + offsetS * 1000).toISOString();
}

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

export function checkPlayback(
  result: ScheduleResult | null | undefined,
  inputs?: PlanningInputSnapshot | null
): PlaybackProblem[] {
  if (!result || result.contractVersion !== PLANNING_CONTRACT_VERSION || result.timeUnit !== 'SECONDS') {
    return [{ code: 'UNSUPPORTED_CONTRACT', ref: result?.contractVersion }];
  }

  const problems: PlaybackProblem[] = [];

  if (typeof result.planOrigin !== 'string'
    || !ABSOLUTE_INSTANT.test(result.planOrigin)
    || Number.isNaN(Date.parse(result.planOrigin))) {
    problems.push({ code: 'MISSING_ORIGIN' });
  }

  const activities = Array.isArray(result.activities) ? result.activities : [];

  if (activities.length === 0) {
    problems.push({ code: 'NO_ACTIVITIES' });
  }

  const byId = new Map(activities.map(activity => [activity.activityId, activity]));

  for (const activity of activities) {
    const { activityId, startOffsetS, endOffsetS, durationS } = activity;

    if (!isNumber(durationS) || durationS <= 0) {
      problems.push({ code: 'NON_POSITIVE_DURATION', activityId });
    }

    if (!isNumber(startOffsetS) || !isNumber(endOffsetS) || endOffsetS - startOffsetS !== durationS) {
      problems.push({ code: 'INCONSISTENT_INTERVAL', activityId });
    }

    for (const dependency of activity.dependsOn ?? []) {
      const before = byId.get(dependency);

      if (!before) {
        problems.push({ code: 'UNKNOWN_DEPENDENCY', activityId, ref: dependency });
      } else if (before.endOffsetS > startOffsetS) {
        problems.push({ code: 'DEPENDENCY_ORDER', activityId, ref: dependency });
      }
    }
  }

  if (inputs) {
    problems.push(...checkAgainstInputs(result, activities, inputs));
  }

  return problems;
}

function checkAgainstInputs(
  result: ScheduleResult,
  activities: PlanActivity[],
  inputs: PlanningInputSnapshot
): PlaybackProblem[] {
  if (inputs.snapshotId !== result.snapshotId) {
    return [{ code: 'SNAPSHOT_MISMATCH', ref: inputs.snapshotId }];
  }

  const problems: PlaybackProblem[] = [];
  const workItems = new Set(inputs.groups.flatMap(group => group.workItems.map(item => item.workItemId)));
  const resources = new Map(inputs.resources.map(resource => [resource.id, resource]));

  for (const activity of activities) {
    if (!workItems.has(activity.workItemId)) {
      problems.push({ code: 'UNKNOWN_WORK_ITEM', activityId: activity.activityId, ref: activity.workItemId });
    }

    const resource = resources.get(activity.resourceId);

    if (!resource) {
      problems.push({ code: 'UNKNOWN_RESOURCE', activityId: activity.activityId, ref: activity.resourceId });
    } else if (activity.slot !== null && activity.slot !== undefined
      && (!Number.isInteger(activity.slot) || activity.slot < 1 || activity.slot > resource.capacity)) {
      problems.push({ code: 'INVALID_SLOT', activityId: activity.activityId, ref: activity.resourceId });
    }
  }

  return problems;
}

// A plan made for another kitchen configuration revision must not be played
// as the current kitchen (WEB10 blocks it; WEB11 shows it as stale).
export function isStale(result: ScheduleResult, active: KitchenRevision | null): boolean {
  return !active
    || active.code !== result.kitchenConfiguration?.code
    || active.revision !== result.kitchenConfiguration?.revision;
}

const RESOURCE_ORDER: Record<string, number> = { ASSEMBLY_EMPLOYEE: 0, OVEN: 1 };

// One lane per resource, in the order of the snapshot when it is known.
// Only call this for a result without playback problems.
export function buildTimeline(result: ScheduleResult, inputs?: PlanningInputSnapshot | null): PlanTimeline {
  const activities: TimelineActivity[] = result.activities.map(activity => ({
    ...activity,
    startsAt: absoluteAt(result.planOrigin, activity.startOffsetS),
    endsAt: absoluteAt(result.planOrigin, activity.endOffsetS)
  }));

  const resources = inputs?.resources
    ?? [...new Set(activities.map(activity => activity.resourceId))].map(id => ({
      id,
      type: activities.find(activity => activity.resourceId === id)?.activity === 'COOKING' ? 'OVEN' : 'ASSEMBLY_EMPLOYEE',
      capacity: null as number | null
    }));

  const lanes = [...resources]
    .sort((a, b) => (RESOURCE_ORDER[a.type] ?? 2) - (RESOURCE_ORDER[b.type] ?? 2))
    .map(resource => ({
      resourceId: resource.id,
      type: resource.type,
      capacity: resource.capacity ?? null,
      activities: activities
        .filter(activity => activity.resourceId === resource.id)
        .sort((a, b) => a.startOffsetS - b.startOffsetS || (a.slot ?? 0) - (b.slot ?? 0))
    }));

  return {
    planOrigin: result.planOrigin,
    fromOffsetS: Math.min(0, ...activities.map(activity => activity.startOffsetS)),
    toOffsetS: Math.max(0, ...activities.map(activity => activity.endOffsetS)),
    lanes,
    activities
  };
}

// Activities running at an offset: start <= offset < end. Several activities
// of one oven can run together, in different slots.
export function activeAt<T extends PlanActivity>(activities: readonly T[], offsetS: number): T[] {
  return activities.filter(activity => activity.startOffsetS <= offsetS && offsetS < activity.endOffsetS);
}
