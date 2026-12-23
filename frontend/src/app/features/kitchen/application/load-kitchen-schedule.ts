// VIS08: loads the AI plan chosen in the viewer with the pizzas and the kitchen resources it refers
// to, and validates it before playback.

import { catchError, forkJoin, map, Observable, of, switchMap, throwError } from 'rxjs';

import type { SchedulePizza, KitchenSchedule } from '../domain/kitchen-schedule';
import {
  validatePlan,
  type PlanDocument,
  type PlanIssue,
  type SceneCapabilities,
} from '../domain/plan-contract.validator';

export interface PlanSummary {
  id: string;
  status: string;
  version: number;
  simulation: boolean;
  proposedAt?: string | null;
  activatedAt?: string | null;
}

export interface KitchenPlanSource {
  activePlans(): Observable<Array<PlanDocument & PlanSummary>>;
  plan(planId: string): Observable<PlanDocument & PlanSummary>;
  // `operationalResources` of the kitchen revision a plan was made with.
  kitchenResources(code: string, revision: number): Observable<unknown>;
  openPizzas(): Observable<SchedulePizza[]>;
}

export type ScheduleLoad =
  | { kind: 'ready'; schedule: KitchenSchedule }
  | { kind: 'blocked'; plan: PlanSummary | null; issues: PlanIssue[] }
  | { kind: 'unavailable'; reason: 'NO_ACTIVE_PLAN' | 'LOAD_FAILED'; error?: unknown };

// The active plan of the real kitchen first, then any other active plan.
export function preferredActivePlan<T extends { simulation?: unknown }>(plans: T[]): T | null {
  return plans.find(plan => plan.simulation !== true) ?? plans[0] ?? null;
}

export class LoadKitchenSchedule {
  constructor(private readonly source: KitchenPlanSource, private readonly nowMs: () => number = () => Date.now()) {}

  // planId null: the active plan.
  execute(planId: string | null, scene: SceneCapabilities): Observable<ScheduleLoad> {
    const plan$ = planId === null
      ? this.source.activePlans().pipe(map(plans => preferredActivePlan(plans)))
      : this.source.plan(planId);

    return plan$.pipe(
      switchMap(plan => {
        if (!plan) {
          return of<ScheduleLoad>({ kind: 'unavailable', reason: 'NO_ACTIVE_PLAN' });
        }
        return this.withInputs(plan, scene);
      }),
      catchError(error => of<ScheduleLoad>({ kind: 'unavailable', reason: 'LOAD_FAILED', error })),
    );
  }

  private withInputs(plan: PlanDocument & PlanSummary, scene: SceneCapabilities): Observable<ScheduleLoad> {
    const summary: PlanSummary = {
      id: String(plan.id),
      status: String(plan.status),
      version: Number(plan.version),
      simulation: plan.simulation === true,
    };
    const kitchen = (plan as { kitchenConfiguration?: { code?: unknown; revision?: unknown } | null }).kitchenConfiguration;
    if (!kitchen || typeof kitchen.code !== 'string' || !Number.isInteger(kitchen.revision)) {
      return of<ScheduleLoad>({ kind: 'blocked', plan: summary, issues: [{ code: 'RESOURCES_INVALID' }] });
    }

    const resources$ = this.source.kitchenResources(kitchen.code, kitchen.revision as number).pipe(
      // The revision the plan was made with is gone: the plan cannot be shown.
      catchError(error => (isNotFound(error) ? of(null) : throwError(() => error))),
    );

    return forkJoin([resources$, this.source.openPizzas()]).pipe(
      map(([resources, pizzas]): ScheduleLoad => {
        if (resources === null) {
          return { kind: 'blocked', plan: summary, issues: [{ code: 'RESOURCES_INVALID', ref: `${kitchen.code}@${kitchen.revision}` }] };
        }
        const validation = validatePlan({ plan, pizzas, resources, scene, nowMs: this.nowMs() });
        return validation.ok
          ? { kind: 'ready', schedule: validation.schedule }
          : { kind: 'blocked', plan: summary, issues: validation.issues };
      }),
    );
  }
}

function isNotFound(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { status?: unknown }).status === 404;
}
