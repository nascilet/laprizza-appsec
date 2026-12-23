import type { PizzaComponentView } from './kitchen-schedule';
import { planStations } from './arm-stations';
import {
  activeDeposit,
  ARM_PACE,
  armGesture,
  carriedPieces,
  depositProgress,
  depositSeconds,
  depositShown,
  depositSteps,
  DROP_S,
  DROP_SHARE,
  dropShare,
  GRIPPER_PIECES,
  jarHeld,
  MIN_TRAVEL_SHARE,
  toppingPiece,
  toppingTrips,
  pouring,
  stopsFor,
  trackPlacements,
  trackState,
  travelFor,
  type StepSeconds,
} from './assembly-track';
import { layerOf } from '../../../shared/pizza-visual/ingredient-visuals';
import type { PizzaFrame } from './plan-playback';
import { queuePizza } from '../testing/plan-fixtures';

function frame(id: string, phase: PizzaFrame['phase'], assemblyProgress: number, dispatchRank = 0): PizzaFrame {
  return {
    pizza: queuePizza(id),
    phase,
    assembly: null,
    cooking: null,
    assemblyProgress,
    cookingProgress: 0,
    readyForS: 0,
    dispatchRank,
  };
}

const c = (id: string, typeCode: string): PizzaComponentView => ({ id, name: id, typeCode });

// The steps of one pizza on a line of n arms stocked for it alone.
const stepsOn = (arms: number, components: PizzaComponentView[]) => depositSteps(components, planStations(arms, [components]));

// How long an arm takes for each step, at its own pace (toppings of 3 pieces).
const paced: StepSeconds = step => {
  const layer = layerOf(step.component.typeCode);
  return layer === 'dough' ? 0 : depositSeconds(layer, 3, 1);
};

describe('VIS08 assembly track', () => {
  it('drops the crust first, then carries the pizza along the belt with its assembly progress', () => {
    const [dropping] = trackPlacements([frame('a', 'assembling', DROP_SHARE / 2)], 0.1);
    expect(dropping).toMatchObject({ s: 0, drop: 0.5, inDispenser: false });

    const [half] = trackPlacements([frame('a', 'assembling', DROP_SHARE + (1 - DROP_SHARE) / 2)], 0.1);
    expect(half.s).toBeCloseTo(0.5);
    expect(half.drop).toBeNull();

    const [staged] = trackPlacements([frame('a', 'staged', 1)], 0.1);
    expect(staged.s).toBe(1);
  });

  it('never overlaps two pizzas assembled at the same time, and drops crusts one by one', () => {
    const placements = trackPlacements([
      frame('first', 'assembling', 0.5, 0),
      frame('second', 'assembling', 0.52, 1),
      frame('third', 'assembling', 0.01, 2),
    ], 0.2);
    const at = (id: string) => placements.find(p => p.workItemId === id)!;

    expect(at('second').s - at('first').s).toBeGreaterThanOrEqual(0.2 - 1e-9);
    expect(at('third').inDispenser).toBe(false);

    const crowded = trackPlacements([frame('on-platform', 'assembling', 0.13, 0), frame('next', 'assembling', 0.02, 1)], 0.2);
    expect(crowded.find(p => p.workItemId === 'next')?.inDispenser).toBe(true);
  });

  it('gives the crust to the dispenser and each ingredient to the arm whose station holds it', () => {
    const steps = stepsOn(6, [
      c('olives', 'TOPPING'), c('dough', 'BASE_DOUGH'), c('cheese', 'CHEESE'), c('sauce', 'BASE_SAUCE'),
      c('ham', 'TOPPING'), c('basil', 'TOPPING'), c('corn', 'TOPPING'), c('bacon', 'TOPPING'), c('onion', 'TOPPING'),
    ]);

    // Six arms: three sauce tanks (tomato first), the cheese arm (3) and two
    // topping arms (4, 5) sharing the toppings, each from its own bin.
    expect(steps.slice(0, 3).map(step => [step.component.id, step.armIndex])).toEqual([
      ['dough', null], ['sauce', 0], ['cheese', 3],
    ]);
    const toppingArms = steps.slice(3).map(step => step.armIndex);
    expect(toppingArms.every(arm => arm === 4 || arm === 5)).toBe(true);
    expect(Math.abs(toppingArms.filter(arm => arm === 4).length - toppingArms.filter(arm => arm === 5).length))
      .toBeLessThanOrEqual(1);
    const bins = steps.filter(step => step.armIndex === 4).map(step => step.bin);
    expect(new Set(bins).size).toBe(bins.length);
  });

  it('stops the pizza under each arm it needs, as long as the arm takes at its own pace, and moves it between stops', () => {
    // Two arms: sauce at 0.3, cheese at 0.6.
    const steps = stepsOn(2, [c('dough', 'BASE_DOUGH'), c('sauce', 'BASE_SAUCE'), c('cheese', 'CHEESE')]);
    const sauce = depositSeconds('sauce', undefined, 1);
    const cheese = depositSeconds('cheese');
    const stops = stopsFor(steps, [0.3, 0.6], paced);
    expect(stops).toEqual([{ arm: 0, s: 0.3, weight: sauce }, { arm: 1, s: 0.6, weight: cheese }]);
    // A 40 s assembly: the belt takes what the arms leave.
    const travel = travelFor(40, stops);
    expect(travel).toBeCloseTo(40 - sauce - cheese);
    const total = travel + sauce + cheese;
    const state = (p: number) => trackState(stops, p, travel);

    // Travel 0 → 0.3 takes 0.3 of the belt's time; then it stands under the sauce arm.
    const arrive = (travel / total) * 0.3;
    const sauceDwell = sauce / total;
    const cheeseDwell = cheese / total;
    expect(state(arrive / 2).stop).toBe(-1);
    // It leaves the platform at speed (the next crust lands behind it) and slows into the stop.
    expect(state(arrive / 2).s).toBeCloseTo(0.3 * 0.75);
    const standing = [arrive + 0.001, arrive + sauceDwell / 2, arrive + sauceDwell - 0.001].map(state);
    standing.forEach(item => {
      expect(item.s).toBe(0.3);
      expect(item.stop).toBe(0);
    });
    expect(standing[1].u).toBeCloseTo(0.5);
    expect(depositProgress(steps, stops, standing[1], paced)).toEqual([1, expect.closeTo(0.5), 0]);

    // Then on to the cheese arm, and to the end of the belt.
    expect(state(arrive + sauceDwell + (travel / total) * 0.15).s).toBeCloseTo(0.45);
    const atCheese = state(arrive + sauceDwell + (travel / total) * 0.3 + cheeseDwell / 2);
    expect(atCheese).toEqual({ s: 0.6, stop: 1, u: expect.closeTo(0.5), done: 1 });
    expect(depositProgress(steps, stops, atCheese, paced)).toEqual([1, 1, expect.closeTo(0.5)]);
    expect(trackState(stops, 1, travel)).toEqual({ s: 1, stop: -1, u: 0, done: 2 });
    expect(depositProgress(steps, stops, trackState(stops, 1, travel), paced)).toEqual([1, 1, 1]);
  });

  it('keeps the arms at their pace whatever the plan gives the assembly: the belt takes the rest', () => {
    const steps = stepsOn(2, [c('dough', 'BASE_DOUGH'), c('sauce', 'BASE_SAUCE'), c('cheese', 'CHEESE')]);
    const stops = stopsFor(steps, [0.3, 0.6], paced);
    const standing = stops.reduce((sum, stop) => sum + stop.weight, 0);
    // A long assembly: real seconds at each stop = the arm's own seconds.
    for (const seconds of [30, 60, 120]) {
      const travel = travelFor(seconds, stops);
      expect(travel + standing).toBeCloseTo(seconds);
    }
    // A short one: the belt keeps its minimum share and every stop is
    // shortened in the same proportion.
    const short = travelFor(5, stops);
    expect(short / (short + standing)).toBeCloseTo(MIN_TRAVEL_SHARE);
  });

  it('stands longer under an arm with more ingredients for the pizza, one ingredient after the other', () => {
    const steps = stepsOn(1, [c('dough', 'BASE_DOUGH'), c('ham', 'TOPPING'), c('corn', 'TOPPING')]);
    const stops = stopsFor(steps, [0.5], paced);
    expect(stops).toEqual([{ arm: 0, s: 0.5, weight: 2 * depositSeconds('topping', 3) }]);

    const state = { s: 0.5, stop: 0, u: 0.25, done: 0 };
    expect(depositProgress(steps, stops, state, paced)).toEqual([1, 0.5, 0]);
    expect(depositProgress(steps, stops, { ...state, u: 0.75 }, paced)).toEqual([1, 1, expect.closeTo(0.5)]);
  });

  it('moves a pizza evenly without arms, the ingredients appearing along the belt', () => {
    const steps = stepsOn(0, [c('dough', 'BASE_DOUGH'), c('sauce', 'BASE_SAUCE')]);
    expect(stopsFor(steps, [], paced)).toEqual([]);
    expect(trackState([], 0.5, 1).s).toBeCloseTo(0.5);
    expect(depositProgress(steps, [], { s: 0.25, stop: -1, u: 0, done: 0 }, paced)).toEqual([1, 0.5]);
  });

  it('drops a crust in a fraction of a second, however long the planned assembly is', () => {
    const assembled = (durationS: number): PizzaFrame => ({
      ...frame('a', 'assembling', 0),
      assembly: {
        activityId: 'a:ASSEMBLY', workItemId: 'a', activity: 'ASSEMBLY', resourceId: 'e1', slot: null,
        startS: 0, endS: durationS,
      },
    });
    // A one-minute assembly: the fall lasts DROP_S, not 12 % of it (7 s).
    expect(dropShare(assembled(60)) * 60).toBeCloseTo(DROP_S);
    // A very short assembly keeps the cap.
    expect(dropShare(assembled(2))).toBe(DROP_SHARE);

    const [falling] = trackPlacements([{ ...assembled(60), assemblyProgress: DROP_S / 60 / 2 }], 0.1);
    expect(falling.drop).toBeCloseTo(0.5);
    const [moving] = trackPlacements([{ ...assembled(60), assemblyProgress: 0.1 }], 0.1);
    expect(moving.drop).toBeNull();
    expect(moving.s).toBeGreaterThan(0);
  });

  it('moves the arm differently for sauce, cheese and toppings', () => {
    // Sauce: the nozzle comes down over the pizza and follows the head of the
    // sauce spiral (aim) while it pours, never turning round: the hose brings the sauce.
    expect(armGesture('sauce', 0.5).aim).toBe(1);
    expect(armGesture('sauce', 0.01).aim).toBeLessThan(0.1);
    [0.05, 0.5, 0.95].forEach(u => expect(armGesture('sauce', u).turn).toBe(0));

    // Cheese, once fetched: over the pizza, higher than for a topping, the wrist shaking.
    const grating = (g: number) => armGesture('cheese',
      (2 * ARM_PACE.turn + 2 * ARM_PACE.dip + ARM_PACE.grab + ARM_PACE.lower + g * ARM_PACE.grate) / depositSeconds('cheese'));
    const cheese = [0.3, 0.33, 0.6].map(grating);
    cheese.forEach(gesture => {
      expect(gesture.lower).toBeGreaterThan(0.5);
      expect(gesture.turn).toBe(0);
    });
    expect(new Set(cheese.map(gesture => Math.sign(gesture.wrist))).size).toBeGreaterThan(1);

    // Nothing to do outside the deposit: the raised rest pose.
    expect(armGesture('topping', 0)).toEqual({ yaw: 0, aim: 0, piece: 0, lower: 0, wrist: 0, turn: 0, dip: 0, grip: 0 });
    expect(armGesture('sauce', 1)).toEqual({ yaw: 0, aim: 0, piece: 0, lower: 0, wrist: 0, turn: 0, dip: 0, grip: 0 });
  });

  it('turns a topping or cheese arm round raised, dips into the bin behind it, and lowers only over the pizza', () => {
    for (const kind of ['topping', 'cheese'] as const) {
      const total = depositSeconds(kind, 3);
      const at = (seconds: number) => armGesture(kind, seconds / total, 3);
      const { turn, dip, grab } = ARM_PACE;
      // Swinging round: not lowered towards the pizza, not yet in the bin.
      const swinging = at(turn / 2);
      expect(swinging.turn).toBeGreaterThan(0);
      expect(swinging.turn).toBeLessThan(1);
      expect(swinging.lower).toBe(0);
      expect(swinging.dip).toBe(0);
      // Then down into the bin, behind, and closing on it.
      expect(at(turn + dip).turn).toBe(1);
      expect(at(turn + dip).dip).toBeCloseTo(1);
      expect(at(turn + dip + grab).grip).toBeCloseTo(1);
      // Up and back over the belt, still raised; only then down onto the pizza.
      const back = at(turn + 2 * dip + grab + turn / 2);
      expect(back.dip).toBe(0);
      expect(back.lower).toBe(0);
      expect(at(turn + 2 * dip + grab + turn + ARM_PACE.lower).lower).toBeGreaterThan(0.5);
    }
  });

  it('shows the cheese as it is grated and the sauce as it flows', () => {
    const total = depositSeconds('cheese');
    const fetched = (2 * ARM_PACE.turn + 2 * ARM_PACE.dip + ARM_PACE.grab + ARM_PACE.lower) / total;
    expect(depositShown('cheese', fetched * 0.9)).toBe(0);
    expect(pouring('cheese', fetched * 0.5)).toBeNull();
    expect(depositShown('cheese', fetched + (ARM_PACE.grate / total) / 2)).toBeCloseTo(0.5);
    expect(depositShown('cheese', 1)).toBe(1);
    // The sauce flows once the nozzle is over the pizza, until it leaves it,
    // and is on the pizza as far as it has flowed.
    expect(pouring('sauce', 0.01)).toBeNull();
    expect(pouring('sauce', 0.5)).toBeCloseTo(0.5);
    expect(depositShown('sauce', 0.5)).toBeCloseTo(0.5);
    expect(depositShown('sauce', 0.01)).toBe(0);
    expect(depositShown('sauce', 0.99)).toBe(1);
  });

  it('takes up to three pieces of a topping on each trip and puts each one on its own spot', () => {
    expect(GRIPPER_PIECES).toBe(3);
    expect(toppingTrips(1)).toBe(1);
    expect(toppingTrips(3)).toBe(1);
    expect(toppingTrips(7)).toBe(3);
    expect(toppingTrips(12)).toBe(4);

    // Three pieces, one trip: fetched together, then put down one by one.
    const total = depositSeconds('topping', 3);
    const at = (seconds: number) => seconds / total;
    const placing = 2 * ARM_PACE.turn + 2 * ARM_PACE.dip + ARM_PACE.grab + ARM_PACE.lower;
    const each = ARM_PACE.release + ARM_PACE.hop;
    expect(carriedPieces(at(ARM_PACE.turn / 2), 3)).toBeNull();
    expect(carriedPieces(at(placing - 0.01), 3)).toEqual({ held: 3, falling: null, trip: 0 });
    // The first one falls onto its spot while the gripper opens on it.
    expect(carriedPieces(at(placing + ARM_PACE.release / 2), 3))
      .toEqual({ held: 2, falling: { piece: 0, fall: expect.closeTo(0.5) }, trip: 0 });
    // Hopping to the next spot: aiming between the two, two pieces left.
    const hopping = armGesture('topping', at(placing + ARM_PACE.release + ARM_PACE.hop / 2), 3);
    expect(hopping.aim).toBe(1);
    expect(hopping.piece).toBeGreaterThan(0);
    expect(hopping.piece).toBeLessThan(1);
    expect(carriedPieces(at(placing + ARM_PACE.release + ARM_PACE.hop / 2), 3)).toEqual({ held: 2, falling: null, trip: 0 });
    expect(toppingPiece(at(placing + each + ARM_PACE.release / 2), 3)).toBe(1);
    expect(toppingPiece(at(placing + 2 * each + ARM_PACE.release / 2), 3)).toBe(2);
    // On the pizza one piece at a time, as each lands.
    expect(depositShown('topping', at(placing - 0.01), 3)).toBe(0);
    expect(depositShown('topping', at(placing + each), 3)).toBeCloseTo(1 / 3);
    expect(depositShown('topping', at(placing + 2 * each), 3)).toBeCloseTo(2 / 3);
    expect(depositShown('topping', 1, 3)).toBe(1);

    // Seven pieces: three trips of 3, 2 and 2, each one back to the rack.
    const seven = depositSeconds('topping', 7);
    expect(seven).toBeGreaterThan(3 * depositSeconds('topping', 2));
    expect(armGesture('topping', (ARM_PACE.turn + ARM_PACE.dip) / seven, 7).dip).toBeCloseTo(1);
  });

  it('never makes an arm jump: every gesture is continuous and starts and ends raised at rest', () => {
    const channels = ['yaw', 'aim', 'piece', 'lower', 'wrist', 'turn', 'dip', 'grip'] as const;
    for (const kind of ['sauce', 'cheese', 'topping', 'shake'] as const) {
      const at = (u: number) => armGesture(kind, u, 5);
      (['yaw', 'aim', 'lower', 'wrist', 'turn', 'dip', 'grip'] as const).forEach(channel => {
        expect(Math.abs(at(1e-6)[channel])).toBeLessThan(0.01);
        expect(Math.abs(at(1 - 1e-6)[channel])).toBeLessThan(0.01);
      });
      for (let u = 0; u < 1; u += 0.0001) {
        const now = at(u);
        const next = at(u + 0.0001);
        channels.forEach(channel => {
          // The target piece changes only while the arm is not aiming at it.
          if (channel === 'piece' && (now.aim < 1e-6 || next.aim < 1e-6)) {
            return;
          }
          expect(Math.abs(next[channel] - now[channel])).toBeLessThan(0.02);
        });
      }
    }
  });

  it('moves every arm at the same pace: a gesture lasts the same seconds whatever the deposit', () => {
    // Swinging round to the rack takes ARM_PACE.turn for a topping of 2 or of 12 pieces and for the cheese.
    for (const [kind, pieces] of [['topping', 2], ['topping', 12], ['cheese', 5]] as const) {
      const total = depositSeconds(kind, pieces);
      expect(armGesture(kind, (ARM_PACE.turn * 0.999) / total, pieces).turn).toBeLessThan(1);
      expect(armGesture(kind, (ARM_PACE.turn * 1.001) / total, pieces).turn).toBe(1);
    }
  });

  it('takes the shaker jar, shakes it up and down over the pizza and puts it back', () => {
    const total = depositSeconds('shake');
    const fetched = 2 * ARM_PACE.turn + 2 * ARM_PACE.dip + ARM_PACE.grab + ARM_PACE.lower;
    expect(armGesture('shake', 0.05).turn).toBeGreaterThan(0);
    expect(jarHeld(0.02)).toBe(false);
    expect(jarHeld(0.5)).toBe(true);
    expect(jarHeld(0.99)).toBe(false);
    const shaking = Array.from({ length: 21 }, (_, index) =>
      armGesture('shake', (fetched + (index / 20) * ARM_PACE.shake * 0.98 + 0.01) / total));
    shaking.forEach(gesture => {
      expect(gesture.turn).toBe(0);
      expect(gesture.grip).toBe(1);
    });
    expect(Math.max(...shaking.map(g => g.lower)) - Math.min(...shaking.map(g => g.lower))).toBeGreaterThan(0.1);
    expect(pouring('shake', (fetched + ARM_PACE.shake / 2) / total)).not.toBeNull();
    expect(pouring('shake', 0.95)).toBeNull();
    expect(depositShown('shake', 0.2)).toBe(0);
    expect(depositShown('shake', 0.9)).toBe(1);
    expect(armGesture('shake', (total - ARM_PACE.turn - ARM_PACE.dip - ARM_PACE.grab / 2) / total).turn).toBe(1);
  });

  it('finds the deposit an arm is doing for a pizza', () => {
    const steps = stepsOn(2, [c('dough', 'BASE_DOUGH'), c('sauce', 'BASE_SAUCE'), c('cheese', 'CHEESE')]);
    expect(activeDeposit(steps, [1, 0.4, 0], 0)).toEqual({ layer: 'sauce', u: 0.4, componentIndex: 1, bin: 0 });
    expect(activeDeposit(steps, [1, 1, 0.5], 1)).toEqual({ layer: 'cheese', u: 0.5, componentIndex: 2, bin: 0 });
    expect(activeDeposit(steps, [1, 1, 0], 1)).toBeNull();
  });
});
