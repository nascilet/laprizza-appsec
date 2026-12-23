import { playbackAt } from '../domain/plan-playback';
import {
  initialLocalQueue,
  randomLocalPizza,
  STANDALONE_COOKING_S,
  standaloneAssemblySeconds,
  standaloneSchedule,
} from './standalone-simulation';

describe('VIS08 standalone simulation', () => {
  it('is labelled as standalone and has no AI plan', () => {
    const schedule = standaloneSchedule(initialLocalQueue(), [3], 0);
    expect(schedule.mode).toBe('STANDALONE');
    expect(schedule.plan).toBeNull();
  });

  it('serves the local queue in FIFO order, with five seconds of cooking per pizza', () => {
    const queue = initialLocalQueue();
    const schedule = standaloneSchedule(queue, [3], 0);

    expect(schedule.dispatchSequence).toEqual(queue.map(item => item.pizza.workItemId));
    const assembly = schedule.activities.filter(a => a.activity === 'ASSEMBLY');
    assembly.slice(1).forEach((activity, index) => expect(activity.startS).toBe(assembly[index].endS));
    assembly.forEach((activity, index) =>
      expect(activity.endS - activity.startS).toBe(standaloneAssemblySeconds(queue[index].pizza)));
    schedule.activities.filter(a => a.activity === 'COOKING')
      .forEach(activity => expect(activity.endS - activity.startS).toBe(STANDALONE_COOKING_S));
  });

  it('assembles each pizza for as long as the AI07 rule gives it (Sprint 3 values)', () => {
    const [margherita, pepperoni] = initialLocalQueue().map(item => item.pizza);
    // Medium (2 dough units), tomato, buffalo mozzarella, basil, oregano:
    // 20 + 5×2 + (10 + 3×2) + 3×3.
    expect(standaloneAssemblySeconds(margherita)).toBe(55);
    // Large (3 units), tomato, mozzarella, pepperoni, oregano: 20 + 15 + 19 + 9.
    expect(standaloneAssemblySeconds(pepperoni)).toBe(63);
    // No sauce: no sauce time.
    expect(standaloneAssemblySeconds({ ...margherita, components: margherita.components.filter(c => c.typeCode !== 'BASE_SAUCE') }))
      .toBe(39);
  });

  it('includes special pizzas', () => {
    expect(initialLocalQueue().some(item => item.pizza.kind === 'SPECIAL')).toBe(true);
  });

  it('never cooks more pizzas at once than the oven slots', () => {
    const queue = initialLocalQueue().map(item => ({ ...item, arrivedAtS: 0 }));
    const schedule = standaloneSchedule(queue, [1], 0);
    for (let t = 0; t < 80; t++) {
      const busy = playbackAt(schedule, t).resources.find(r => r.resourceId === 'local-oven-1')!.busyWith;
      expect(busy.filter(Boolean).length).toBeLessThanOrEqual(1);
    }
  });

  it('lets the ovens take turns, in the first free slot of each, reusing it once the previous pizza left', () => {
    const schedule = standaloneSchedule(initialLocalQueue(), [3, 3], 0);
    const cooking = schedule.activities.filter(a => a.activity === 'COOKING');
    // Assembly (at least 20 s) is longer than baking (5 s): slot 1 is always free again.
    expect(cooking.map(a => a.resourceId)).toEqual(cooking.map((_, i) => `local-oven-${(i % 2) + 1}`));
    cooking.forEach(activity => expect(activity.slot).toBe(1));
  });

  it('has pizzas with oregano and with buffalo mozzarella in the queue', () => {
    const names = initialLocalQueue().flatMap(item => item.pizza.components.map(c => c.name));
    expect(names).toContain('Orégãos');
    expect(names).toContain('Mozzarella de búfala');
  });

  it('uses the display names it is given for the local resources', () => {
    const schedule = standaloneSchedule(initialLocalQueue(), [1], 0, { line: 'Linha local', oven: n => `Forno ${n}` });
    expect(schedule.resources.map(r => r.name)).toEqual(['Linha local', 'Forno 1']);
  });

  it('creates random pizzas with a size and the required component types', () => {
    const values = [0.1, 0.9, 0.5, 0.3, 0.7, 0.2, 0.6, 0.4];
    let index = 0;
    const pizza = randomLocalPizza(7, () => values[index++ % values.length]);

    expect(pizza.workItemId).toBe('LOCAL-007');
    expect(pizza.doughUnits).toBeGreaterThanOrEqual(1);
    expect(pizza.components.map(c => c.typeCode).slice(0, 3)).toEqual(['BASE_DOUGH', 'BASE_SAUCE', 'CHEESE']);
    expect(pizza.components.length).toBeGreaterThan(3);
  });
});
