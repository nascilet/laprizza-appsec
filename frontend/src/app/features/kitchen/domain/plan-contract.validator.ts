// VIS08: checks a preparation plan (contract v1) before it is played back.

import type {
  ActivityCode,
  KitchenSchedule,
  ResourceType,
  ScheduledActivity,
  SchedulePizza,
  ScheduleResource,
} from './kitchen-schedule';

export type PlanIssueCode =
  | 'PLAN_MISSING'
  | 'PLAN_SUPERSEDED'
  | 'PLAN_EXPIRED'
  | 'CONTRACT_VERSION'
  | 'PLAN_INFEASIBLE'
  | 'ORIGIN_INVALID'
  | 'NO_ACTIVITIES'
  | 'ACTIVITY_INVALID'
  | 'OFFSET_INVALID'
  | 'DURATION_INVALID'
  | 'UNKNOWN_PIZZA'
  | 'PIZZA_INVALID'
  | 'UNKNOWN_RESOURCE'
  | 'RESOURCE_TYPE_MISMATCH'
  | 'SLOT_INVALID'
  | 'DUPLICATE_ACTIVITY'
  | 'COOKING_MISSING'
  | 'DEPENDENCY_VIOLATED'
  | 'RESOURCE_OVERLAP'
  | 'DISPATCH_INVALID'
  | 'RESOURCES_INVALID'
  | 'OVEN_NOT_IN_SCENE'
  | 'OVEN_SLOTS_NOT_IN_SCENE'
  | 'STATION_NOT_IN_SCENE';

export interface PlanIssue {
  code: PlanIssueCode;
  // The activity, pizza or resource the issue is about, when there is one.
  ref?: string;
}

// The plan as the back end returns it (BCK14 toJSON): only what is read here.
export interface PlanDocument {
  id?: unknown;
  status?: unknown;
  version?: unknown;
  simulation?: unknown;
  expiresAt?: unknown;
  result?: {
    contractVersion?: unknown;
    planOrigin?: unknown;
    feasible?: unknown;
    dispatchSequence?: unknown;
    activities?: unknown;
  } | null;
}

// What the 3D kitchen can show: oven placements with their slots, and the
// equipment that assembly employees can be bound to.
export interface SceneCapabilities {
  ovenSlots: number[];
  equipmentIds: string[];
}

export interface PlanValidationInput {
  plan: PlanDocument | null | undefined;
  pizzas: SchedulePizza[];
  // `operationalResources` of the kitchen revision the plan was made with.
  resources: unknown;
  scene: SceneCapabilities;
  nowMs: number;
}

export type PlanValidation =
  | { ok: true; schedule: KitchenSchedule }
  | { ok: false; issues: PlanIssue[] };

const ACTIVITY_RESOURCE: Record<ActivityCode, ResourceType> = {
  ASSEMBLY: 'ASSEMBLY_EMPLOYEE',
  COOKING: 'OVEN',
};

// The only version of the planning contract the viewer can play (schema const).
export const PLANNING_CONTRACT_VERSION = 'laprizza.preparation-planning/v1';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isText = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

export function validatePlan(input: PlanValidationInput): PlanValidation {
  const issues: PlanIssue[] = [];
  const { plan } = input;

  if (!plan || !isRecord(plan.result)) {
    return { ok: false, issues: [{ code: 'PLAN_MISSING' }] };
  }

  if (plan.status === 'SUPERSEDED') {
    issues.push({ code: 'PLAN_SUPERSEDED' });
  }
  if (plan.status === 'PROPOSED' && isText(plan.expiresAt) && Date.parse(plan.expiresAt) <= input.nowMs) {
    issues.push({ code: 'PLAN_EXPIRED' });
  }

  const result = plan.result;
  if (result.contractVersion !== PLANNING_CONTRACT_VERSION) {
    issues.push({ code: 'CONTRACT_VERSION', ref: String(result.contractVersion) });
  }
  if (result.feasible === false) {
    issues.push({ code: 'PLAN_INFEASIBLE' });
  }

  const originMs = isText(result.planOrigin) ? Date.parse(result.planOrigin) : Number.NaN;
  if (Number.isNaN(originMs)) {
    issues.push({ code: 'ORIGIN_INVALID' });
  }

  const resources = readResources(input.resources, issues);
  const pizzas = new Map(input.pizzas.map(pizza => [pizza.workItemId, pizza]));
  const activities = readActivities(result.activities, issues);

  const byId = new Map(resources.map(resource => [resource.id, resource]));
  const planned = new Set<string>();

  for (const activity of activities) {
    planned.add(activity.workItemId);
    checkActivity(activity, byId, pizzas, issues);
  }

  checkOneActivityOfEachKind(activities, issues);
  checkEveryPizzaIsBaked(activities, issues);
  checkDependencies(activities, issues);
  checkOverlaps(activities, byId, issues);
  issues.push(...checkSceneBindings(resources, new Set(activities.map(a => a.resourceId)), input.scene));

  const dispatchSequence = readDispatch(result.dispatchSequence, planned, issues);

  if (issues.length > 0) {
    return { ok: false, issues: dedupe(issues) };
  }

  return {
    ok: true,
    schedule: {
      mode: 'AI_PLAN',
      plan: {
        id: String(plan.id ?? ''),
        version: Number(plan.version ?? 0),
        status: String(plan.status ?? ''),
        simulation: plan.simulation === true,
      },
      originMs,
      dispatchSequence,
      pizzas: [...planned].map(id => pizzas.get(id) as SchedulePizza),
      resources,
      activities,
    },
  };
}

function readResources(raw: unknown, issues: PlanIssue[]): ScheduleResource[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    issues.push({ code: 'RESOURCES_INVALID' });
    return [];
  }

  const resources: ScheduleResource[] = [];
  for (const item of raw) {
    if (!isRecord(item) || !isText(item['id']) || (item['type'] !== 'ASSEMBLY_EMPLOYEE' && item['type'] !== 'OVEN')
      || !Number.isInteger(item['capacity']) || (item['capacity'] as number) < 1) {
      issues.push({ code: 'RESOURCES_INVALID', ref: isRecord(item) && isText(item['id']) ? item['id'] : undefined });
      continue;
    }

    const binding = isRecord(item['sceneBinding']) ? item['sceneBinding'] : null;
    const resource: ScheduleResource = {
      id: item['id'],
      type: item['type'],
      name: isText(item['name']) ? item['name'] : item['id'],
      capacity: item['capacity'] as number,
      ovenIndex: binding && binding['placement'] === 'pizzaOven' && Number.isInteger(binding['index'])
        ? binding['index'] as number
        : null,
      equipmentId: binding && isText(binding['equipmentId']) ? binding['equipmentId'] : null,
    };
    resources.push(resource);
  }
  return resources;
}

function readActivities(raw: unknown, issues: PlanIssue[]): ScheduledActivity[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    issues.push({ code: 'NO_ACTIVITIES' });
    return [];
  }

  const activities: ScheduledActivity[] = [];
  for (const item of raw) {
    if (!isRecord(item) || !isText(item['workItemId']) || !isText(item['resourceId'])
      || (item['activity'] !== 'ASSEMBLY' && item['activity'] !== 'COOKING')) {
      issues.push({ code: 'ACTIVITY_INVALID', ref: isRecord(item) && isText(item['activityId']) ? item['activityId'] : undefined });
      continue;
    }

    const activityId = isText(item['activityId']) ? item['activityId'] : `${item['workItemId']}:${item['activity']}`;
    const start = item['startOffsetS'];
    const end = item['endOffsetS'];

    if (!Number.isInteger(start) || !Number.isInteger(end)) {
      issues.push({ code: 'OFFSET_INVALID', ref: activityId });
      continue;
    }
    const duration = item['durationS'];
    if ((end as number) <= (start as number)
      || (duration !== undefined && duration !== (end as number) - (start as number))) {
      issues.push({ code: 'DURATION_INVALID', ref: activityId });
      continue;
    }

    activities.push({
      activityId,
      workItemId: item['workItemId'],
      activity: item['activity'],
      resourceId: item['resourceId'],
      slot: item['slot'] === null || item['slot'] === undefined ? null : (item['slot'] as number),
      startS: start as number,
      endS: end as number,
    });
  }
  return activities;
}

function checkActivity(
  activity: ScheduledActivity,
  resources: Map<string, ScheduleResource>,
  pizzas: Map<string, SchedulePizza>,
  issues: PlanIssue[],
): void {
  const pizza = pizzas.get(activity.workItemId);
  if (!pizza) {
    issues.push({ code: 'UNKNOWN_PIZZA', ref: activity.workItemId });
  } else if (!Number.isInteger(pizza.doughUnits) || pizza.doughUnits < 1 || pizza.components.length === 0) {
    issues.push({ code: 'PIZZA_INVALID', ref: activity.workItemId });
  }

  const resource = resources.get(activity.resourceId);
  if (!resource) {
    issues.push({ code: 'UNKNOWN_RESOURCE', ref: activity.resourceId });
    return;
  }
  if (resource.type !== ACTIVITY_RESOURCE[activity.activity]) {
    issues.push({ code: 'RESOURCE_TYPE_MISMATCH', ref: activity.activityId });
    return;
  }
  if (activity.activity === 'COOKING') {
    if (!Number.isInteger(activity.slot) || (activity.slot as number) < 1 || (activity.slot as number) > resource.capacity) {
      issues.push({ code: 'SLOT_INVALID', ref: activity.activityId });
    }
  }
}

function checkOneActivityOfEachKind(activities: ScheduledActivity[], issues: PlanIssue[]): void {
  const seen = new Set<string>();
  for (const activity of activities) {
    const key = `${activity.workItemId}:${activity.activity}`;
    if (seen.has(key)) {
      issues.push({ code: 'DUPLICATE_ACTIVITY', ref: key });
    }
    seen.add(key);
  }
}

// Baking completion ends the planned workflow of a pizza: without it the
// animation could never finish. Assembly may be missing only when it already
// happened before the plan (a pizza in progress).
function checkEveryPizzaIsBaked(activities: ScheduledActivity[], issues: PlanIssue[]): void {
  const baked = new Set(activities.filter(a => a.activity === 'COOKING').map(a => a.workItemId));
  for (const activity of activities) {
    if (!baked.has(activity.workItemId)) {
      issues.push({ code: 'COOKING_MISSING', ref: activity.workItemId });
    }
  }
}

function checkDependencies(activities: ScheduledActivity[], issues: PlanIssue[]): void {
  const assembly = new Map(activities.filter(a => a.activity === 'ASSEMBLY').map(a => [a.workItemId, a]));
  for (const cooking of activities.filter(a => a.activity === 'COOKING')) {
    const before = assembly.get(cooking.workItemId);
    if (before && cooking.startS < before.endS) {
      issues.push({ code: 'DEPENDENCY_VIOLATED', ref: cooking.activityId });
    }
  }
}

// One pizza at a time per assembly employee and per oven slot.
function checkOverlaps(activities: ScheduledActivity[], resources: Map<string, ScheduleResource>, issues: PlanIssue[]): void {
  const lanes = new Map<string, ScheduledActivity[]>();
  for (const activity of activities) {
    if (!resources.has(activity.resourceId)) {
      continue;
    }
    const lane = activity.activity === 'COOKING' ? `${activity.resourceId}#${activity.slot}` : activity.resourceId;
    lanes.set(lane, [...(lanes.get(lane) ?? []), activity]);
  }

  for (const lane of lanes.values()) {
    const sorted = [...lane].sort((a, b) => a.startS - b.startS);
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i].startS < sorted[i - 1].endS) {
        issues.push({ code: 'RESOURCE_OVERLAP', ref: sorted[i].activityId });
      }
    }
  }
}

function readDispatch(raw: unknown, planned: Set<string>, issues: PlanIssue[]): string[] {
  if (raw === undefined || raw === null) {
    return [];
  }
  if (!Array.isArray(raw) || raw.some(id => !isText(id)) || new Set(raw).size !== raw.length
    || raw.some(id => !planned.has(id as string))) {
    issues.push({ code: 'DISPATCH_INVALID' });
    return [];
  }
  return raw as string[];
}

// Resources that the plan uses must exist in the 3D kitchen being shown.
export function checkSceneBindings(
  resources: ScheduleResource[],
  used: Set<string>,
  scene: SceneCapabilities,
): PlanIssue[] {
  const issues: PlanIssue[] = [];
  for (const resource of resources) {
    if (!used.has(resource.id)) {
      continue;
    }
    if (resource.type === 'OVEN') {
      if (resource.ovenIndex === null || resource.ovenIndex < 0 || resource.ovenIndex >= scene.ovenSlots.length) {
        issues.push({ code: 'OVEN_NOT_IN_SCENE', ref: resource.id });
      } else if (scene.ovenSlots[resource.ovenIndex] < resource.capacity) {
        issues.push({ code: 'OVEN_SLOTS_NOT_IN_SCENE', ref: resource.id });
      }
    } else if (resource.equipmentId !== null && !scene.equipmentIds.includes(resource.equipmentId)) {
      issues.push({ code: 'STATION_NOT_IN_SCENE', ref: resource.id });
    }
  }
  return issues;
}

function dedupe(issues: PlanIssue[]): PlanIssue[] {
  const seen = new Set<string>();
  return issues.filter(issue => {
    const key = `${issue.code}|${issue.ref ?? ''}`;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}
