import { HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom, of, throwError } from 'rxjs';

import { contractPlan, planPizzas, seedResources, TWO_OVEN_SCENE } from '../testing/plan-fixtures';
import { LoadKitchenSchedule, preferredActivePlan, type KitchenPlanSource } from './load-kitchen-schedule';

function source(overrides: Partial<KitchenPlanSource> = {}): KitchenPlanSource {
  return {
    activePlans: vi.fn(() => of([contractPlan()])),
    plan: vi.fn(() => of(contractPlan())),
    kitchenResources: vi.fn(() => of(seedResources())),
    openPizzas: vi.fn(() => of(planPizzas())),
    ...overrides,
  };
}

const NOW = () => Date.parse('2026-12-09T19:00:00Z');

describe('VIS08 LoadKitchenSchedule', () => {
  it('loads the active plan with its pizzas and the kitchen revision it was made with', async () => {
    const plans = source();
    const result = await firstValueFrom(new LoadKitchenSchedule(plans, NOW).execute(null, TWO_OVEN_SCENE));

    expect(result.kind).toBe('ready');
    expect(plans.kitchenResources).toHaveBeenCalledWith('laprizza-kitchen-conf-a', 2);
  });

  it('loads a plan chosen by the Manager', async () => {
    const plans = source();
    await firstValueFrom(new LoadKitchenSchedule(plans, NOW).execute('plan-1', TWO_OVEN_SCENE));
    expect(plans.plan).toHaveBeenCalledWith('plan-1');
  });

  it('prefers the active plan of the real kitchen over a simulation plan', () => {
    expect(preferredActivePlan([{ simulation: true, id: 'sim' }, { simulation: false, id: 'real' }])?.id).toBe('real');
    expect(preferredActivePlan([])).toBeNull();
  });

  it('is unavailable without an active plan, and never falls back to the standalone simulation', async () => {
    const result = await firstValueFrom(new LoadKitchenSchedule(source({ activePlans: () => of([]) }), NOW)
      .execute(null, TWO_OVEN_SCENE));
    expect(result).toEqual({ kind: 'unavailable', reason: 'NO_ACTIVE_PLAN' });
  });

  it('blocks an invalid plan with its reasons', async () => {
    const invalid = contractPlan();
    (invalid.result!.activities as Array<Record<string, unknown>>)[1]['slot'] = 9;
    const result = await firstValueFrom(new LoadKitchenSchedule(source({ activePlans: () => of([invalid]) }), NOW)
      .execute(null, TWO_OVEN_SCENE));

    expect(result.kind).toBe('blocked');
    expect(result.kind === 'blocked' && result.issues.map(issue => issue.code)).toContain('SLOT_INVALID');
  });

  it('blocks a stale plan whose pizzas are no longer in the queue', async () => {
    const result = await firstValueFrom(new LoadKitchenSchedule(source({ openPizzas: () => of([]) }), NOW)
      .execute(null, TWO_OVEN_SCENE));
    expect(result.kind === 'blocked' && result.issues[0].code).toBe('UNKNOWN_PIZZA');
  });

  it('blocks a plan whose kitchen revision no longer exists', async () => {
    const notFound = new HttpErrorResponse({ status: 404 });
    const result = await firstValueFrom(new LoadKitchenSchedule(
      source({ kitchenResources: () => throwError(() => notFound) }), NOW).execute(null, TWO_OVEN_SCENE));
    expect(result.kind === 'blocked' && result.issues[0].code).toBe('RESOURCES_INVALID');
  });

  it('reports a failed request as unavailable', async () => {
    const result = await firstValueFrom(new LoadKitchenSchedule(
      source({ openPizzas: () => throwError(() => new HttpErrorResponse({ status: 0 })) }), NOW).execute(null, TWO_OVEN_SCENE));
    expect(result).toMatchObject({ kind: 'unavailable', reason: 'LOAD_FAILED' });
  });
});
