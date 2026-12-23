import { contractPlan, planPizzas, seedResources, TWO_OVEN_SCENE } from '../testing/plan-fixtures';
import { validatePlan, type PlanValidationInput } from './plan-contract.validator';

const NOW = Date.parse('2026-12-09T19:00:00Z');

function input(overrides: Partial<PlanValidationInput> = {}): PlanValidationInput {
  return {
    plan: contractPlan(),
    pizzas: planPizzas(),
    resources: seedResources(),
    scene: TWO_OVEN_SCENE,
    nowMs: NOW,
    ...overrides,
  };
}

type Activities = Array<Record<string, unknown>>;

function withActivities(change: (activities: Activities) => void): PlanValidationInput {
  const plan = contractPlan();
  change(plan.result!.activities as Activities);
  return input({ plan });
}

function codes(result: ReturnType<typeof validatePlan>): string[] {
  return result.ok ? [] : result.issues.map(issue => issue.code);
}

describe('VIS08 plan contract validator', () => {
  it('accepts the contract v1 example and keeps the AI timing, resources and dispatch order', () => {
    const result = validatePlan(input());

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const { schedule } = result;
    expect(schedule.mode).toBe('AI_PLAN');
    expect(schedule.plan).toEqual({ id: 'plan-1', version: 3, status: 'ACTIVE', simulation: false });
    expect(schedule.originMs).toBe(Date.parse('2026-12-09T19:30:00Z'));
    expect(schedule.dispatchSequence[0]).toBe('ORD-000102-02');
    expect(schedule.activities).toHaveLength(12);
    expect(schedule.activities.find(a => a.activityId === 'ORD-000103-01:COOKING'))
      .toMatchObject({ resourceId: 'oven-2', slot: 1, startS: 44, endS: 109 });
    expect(schedule.resources.find(r => r.id === 'oven-2')).toMatchObject({ capacity: 2, ovenIndex: 1 });
    expect(schedule.resources.find(r => r.id === 'employee-1')?.equipmentId).toBe('preparation-counter-01');
    // Identifiers, sizes and ingredients are preserved.
    expect(schedule.pizzas.map(p => p.workItemId)).toHaveLength(6);
    expect(schedule.pizzas[0].components.map(c => c.typeCode)).toEqual(['BASE_DOUGH', 'BASE_SAUCE', 'CHEESE', 'TOPPING']);
  });

  it('blocks a result without the contract version', () => {
    const plan = contractPlan();
    delete plan.result!.contractVersion;
    expect(codes(validatePlan(input({ plan })))).toContain('CONTRACT_VERSION');
  });

  it('blocks a missing plan instead of inventing one', () => {
    expect(codes(validatePlan(input({ plan: null })))).toEqual(['PLAN_MISSING']);
    expect(codes(validatePlan(input({ plan: { id: 'x', result: null } })))).toEqual(['PLAN_MISSING']);
  });

  it('blocks a stale plan: superseded, or an expired proposal', () => {
    expect(codes(validatePlan(input({ plan: { ...contractPlan(), status: 'SUPERSEDED' } })))).toContain('PLAN_SUPERSEDED');
    expect(codes(validatePlan(input({
      plan: { ...contractPlan(), status: 'PROPOSED', expiresAt: '2026-12-09T18:00:00Z' },
    })))).toContain('PLAN_EXPIRED');
  });

  it('blocks invalid durations and offsets, never using a default baking time', () => {
    expect(codes(validatePlan(withActivities(a => { a[1]['endOffsetS'] = 60; a[1]['durationS'] = 0; }))))
      .toContain('DURATION_INVALID');
    expect(codes(validatePlan(withActivities(a => { a[1]['durationS'] = 99; })))).toContain('DURATION_INVALID');
    expect(codes(validatePlan(withActivities(a => { a[1]['startOffsetS'] = 'soon'; })))).toContain('OFFSET_INVALID');
    expect(codes(validatePlan(withActivities(a => { a[1]['startOffsetS'] = 60.5; })))).toContain('OFFSET_INVALID');
  });

  it('blocks unknown pizzas and resources, and resources of the wrong type', () => {
    expect(codes(validatePlan(input({ pizzas: planPizzas().slice(1) })))).toContain('UNKNOWN_PIZZA');
    expect(codes(validatePlan(withActivities(a => { a[0]['resourceId'] = 'employee-9'; })))).toContain('UNKNOWN_RESOURCE');
    expect(codes(validatePlan(withActivities(a => { a[0]['resourceId'] = 'oven-1'; })))).toContain('RESOURCE_TYPE_MISMATCH');
  });

  it('blocks slots outside the oven capacity and overlapping work on one slot or employee', () => {
    expect(codes(validatePlan(withActivities(a => { a[3]['slot'] = 3; })))).toContain('SLOT_INVALID');
    expect(codes(validatePlan(withActivities(a => { a[5]['slot'] = 1; })))).toContain('RESOURCE_OVERLAP');
    expect(codes(validatePlan(withActivities(a => { a[4]['resourceId'] = 'employee-1'; })))).toContain('RESOURCE_OVERLAP');
  });

  it('blocks cooking before assembly ends, a pizza without cooking and repeated activities', () => {
    expect(codes(validatePlan(withActivities(a => { a[1]['startOffsetS'] = 50; a[1]['durationS'] = 95; }))))
      .toContain('DEPENDENCY_VIOLATED');
    expect(codes(validatePlan(withActivities(a => { a.splice(1, 1); })))).toContain('COOKING_MISSING');
    expect(codes(validatePlan(withActivities(a => { a.push({ ...a[0] }); })))).toContain('DUPLICATE_ACTIVITY');
  });

  it('blocks a dispatch sequence with repeated or unplanned pizzas', () => {
    const plan = contractPlan();
    plan.result!.dispatchSequence = ['ORD-000102-02', 'ORD-000102-02'];
    expect(codes(validatePlan(input({ plan })))).toContain('DISPATCH_INVALID');
    plan.result!.dispatchSequence = ['ORD-999'];
    expect(codes(validatePlan(input({ plan })))).toContain('DISPATCH_INVALID');
  });

  it('blocks an infeasible plan, an invalid origin and an unsupported contract version', () => {
    const plan = contractPlan();
    plan.result = { ...plan.result, feasible: false, planOrigin: 'yesterday', contractVersion: 'laprizza.preparation-planning/v2' };
    expect(codes(validatePlan(input({ plan })))).toEqual(
      expect.arrayContaining(['PLAN_INFEASIBLE', 'ORIGIN_INVALID', 'CONTRACT_VERSION']));
  });

  it('blocks a plan whose ovens or stations the 3D kitchen cannot show', () => {
    expect(codes(validatePlan(input({ scene: { ...TWO_OVEN_SCENE, ovenSlots: [5] } })))).toContain('OVEN_NOT_IN_SCENE');
    expect(codes(validatePlan(input({ scene: { ...TWO_OVEN_SCENE, ovenSlots: [5, 1] } }))))
      .toContain('OVEN_SLOTS_NOT_IN_SCENE');
    expect(codes(validatePlan(input({ scene: { ...TWO_OVEN_SCENE, equipmentIds: [] } }))))
      .toContain('STATION_NOT_IN_SCENE');
  });

  it('blocks missing or malformed kitchen resources', () => {
    expect(codes(validatePlan(input({ resources: null })))).toContain('RESOURCES_INVALID');
    expect(codes(validatePlan(input({ resources: [{ id: 'oven-1', type: 'OVEN', capacity: 0 }] }))))
      .toContain('RESOURCES_INVALID');
  });
});
