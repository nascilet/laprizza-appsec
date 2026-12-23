import { contractPlan, planPizzas, seedResources, TWO_OVEN_SCENE } from '../testing/plan-fixtures';
import type { KitchenSchedule } from './kitchen-schedule';
import { validatePlan } from './plan-contract.validator';
import { playbackAt, readinessNotices } from './plan-playback';

function schedule(): KitchenSchedule {
  const result = validatePlan({
    plan: contractPlan(), pizzas: planPizzas(), resources: seedResources(), scene: TWO_OVEN_SCENE, nowMs: 0,
  });
  if (!result.ok) throw new Error('fixture plan must be valid');
  return result.schedule;
}

const phase = (frame: ReturnType<typeof playbackAt>, id: string) =>
  frame.pizzas.find(pizza => pizza.pizza.workItemId === id)!;

describe('VIS08 plan playback', () => {
  it('runs activities by their offsets, so two employees assemble in parallel', () => {
    const frame = playbackAt(schedule(), 10);

    expect(phase(frame, 'ORD-000103-01').phase).toBe('assembling');
    expect(phase(frame, 'ORD-000102-02').phase).toBe('assembling');
    expect(phase(frame, 'ORD-000102-02').assemblyProgress).toBeCloseTo(8 / 58);
    expect(phase(frame, 'ORD-000101-01').phase).toBe('pending');
    expect(frame.resources.find(r => r.resourceId === 'employee-1')?.busyWith).toEqual(['ORD-000102-02']);
    expect(frame.resources.find(r => r.resourceId === 'employee-2')?.busyWith).toEqual(['ORD-000103-01']);
  });

  it('shows concurrent cooking in the AI-assigned oven slots, up to the oven capacity', () => {
    const frame = playbackAt(schedule(), 100);

    expect(frame.resources.find(r => r.resourceId === 'oven-2')?.busyWith).toEqual(['ORD-000103-01', 'ORD-000102-01']);
    expect(frame.resources.find(r => r.resourceId === 'oven-1')?.busyWith).toEqual(['ORD-000102-02', null, null]);
    expect(phase(frame, 'ORD-000103-01').cookingProgress).toBeCloseTo(56 / 65);
  });

  it('keeps an assembled pizza staged until its planned cooking start', () => {
    const frame = playbackAt(schedule(), 130);
    // ORD-000101-02: assembly ends at 119, cooking starts at 158.
    expect(phase(frame, 'ORD-000101-02').phase).toBe('staged');
  });

  it('ends a pizza workflow with baking and a three-second readiness notice in playback time', () => {
    const atEnd = playbackAt(schedule(), 110);
    expect(phase(atEnd, 'ORD-000103-01').phase).toBe('ready');
    expect(readinessNotices(atEnd)).toEqual([
      expect.objectContaining({ remainingS: 2, pizza: expect.objectContaining({ workItemId: 'ORD-000103-01' }) }),
    ]);

    expect(phase(playbackAt(schedule(), 112), 'ORD-000103-01').phase).toBe('done');
  });

  it('finishes only when no scheduled pending or in-flight work remains', () => {
    const plan = schedule();
    expect(playbackAt(plan, -5).finished).toBe(false);
    expect(playbackAt(plan, 239).finished).toBe(false);
    expect(playbackAt(plan, 240).inFlightCount).toBe(3);
    expect(playbackAt(plan, 240).completedCount).toBe(3);
    expect(playbackAt(plan, 241).completedCount).toBe(6);
    expect(playbackAt(plan, -5).completedCount).toBe(0);
    expect(playbackAt(plan, 241).finished).toBe(true);
    expect(playbackAt(plan, 0).endS).toBe(241);
  });

  it('orders pizzas by the AI dispatch sequence (tie-breaking), not by FIFO', () => {
    const frame = playbackAt(schedule(), 0);
    expect(frame.pizzas.map(pizza => pizza.pizza.workItemId)).toEqual(
      ['ORD-000102-02', 'ORD-000103-01', 'ORD-000102-01', 'ORD-000101-02', 'ORD-000101-03', 'ORD-000101-01']);
  });

  it('is a pure function of the instant: the same instant always gives the same state', () => {
    const plan = schedule();
    expect(playbackAt(plan, 77)).toEqual(playbackAt(plan, 77));
  });
});
