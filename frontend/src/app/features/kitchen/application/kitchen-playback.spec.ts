import { contractPlan, planPizzas, seedResources, TWO_OVEN_SCENE } from '../testing/plan-fixtures';
import { validatePlan } from '../domain/plan-contract.validator';
import type { KitchenSchedule } from '../domain/kitchen-schedule';
import { KitchenPlayback } from './kitchen-playback';

function plan(): KitchenSchedule {
  const result = validatePlan({
    plan: contractPlan(), pizzas: planPizzas(), resources: seedResources(), scene: TWO_OVEN_SCENE, nowMs: 0,
  });
  if (!result.ok) throw new Error('invalid fixture');
  return result.schedule;
}

describe('VIS08 KitchenPlayback', () => {
  let wall: number;
  let playback: KitchenPlayback;

  beforeEach(() => {
    wall = 0;
    playback = new KitchenPlayback(() => wall, () => Date.parse('2026-12-09T19:31:00Z'));
  });

  it('plays an AI plan from its first activity on one shared clock', () => {
    playback.loadPlan(plan());
    expect(playback.frame()?.t).toBe(0);

    playback.play();
    wall += 10_000;
    expect(playback.frame()?.t).toBe(10);
  });

  it('accelerates every activity alike and keeps the instant when the speed changes', () => {
    playback.loadPlan(plan());
    playback.play();
    wall += 30_000;
    const before = playback.frame()!;
    playback.setSpeed(10);
    const after = playback.frame()!;
    expect(after.t).toBe(before.t);
    expect(after.pizzas.map(p => p.assemblyProgress)).toEqual(before.pizzas.map(p => p.assemblyProgress));

    wall += 1_000;
    expect(playback.frame()?.t).toBe(40);
  });

  it('stops at the end, once no scheduled work remains', () => {
    playback.loadPlan(plan());
    playback.setSpeed(100);
    playback.play();
    wall += 10_000;
    const frame = playback.frame()!;
    expect(frame.finished).toBe(true);
    expect(frame.t).toBe(241);
    expect(playback.clock.isRunning).toBe(false);
  });

  it('never loads the standalone simulation as a plan', () => {
    playback.startStandalone([3]);
    const standalone = playback.schedule!;
    expect(standalone.mode).toBe('STANDALONE');
    expect(() => playback.loadPlan(standalone)).toThrow();
  });

  it('adds random pizzas to the standalone queue only, at the current instant', () => {
    playback.loadPlan(plan());
    expect(playback.addLocalPizza()).toBe(false);

    playback.startStandalone([3]);
    const count = playback.schedule!.pizzas.length;
    playback.play();
    wall += 4_000;
    expect(playback.addLocalPizza(() => 0.5)).toBe(true);
    expect(playback.schedule!.pizzas).toHaveLength(count + 1);
    expect(playback.frame()?.t).toBe(4);
  });

  it('jumps to the present of the kitchen', () => {
    playback.loadPlan(plan());
    playback.seekToNow();
    expect(playback.frame()?.t).toBe(60);
  });
});
