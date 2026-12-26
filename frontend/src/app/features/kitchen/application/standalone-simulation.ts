// VIS08: the optional standalone mode — a local simulated queue served in FIFO order, with five
// seconds of cooking per pizza (regular and special). Each pizza takes as long to assemble as the
// AI plan would give it: the assembly rule of AI07, with the values of the Sprint 3 specification.

import type {
  KitchenSchedule,
  PizzaComponentView,
  ScheduledActivity,
  SchedulePizza,
  ScheduleResource,
} from '../domain/kitchen-schedule';
import { HOUSE_MENU, houseItem } from '../domain/arm-stations';
import { assemblySeconds } from '../domain/assembly-times';

export const STANDALONE_COOKING_S = 5;
export const STANDALONE_LINE_ID = 'local-line';

// Display names of the local resources, translated by the viewer.
export interface StandaloneLabels {
  line: string;
  oven: (number: number) => string;
}

export const DEFAULT_STANDALONE_LABELS: StandaloneLabels = {
  line: 'Local line',
  oven: number => `Oven ${number}`,
};

export interface LocalPizzaRequest {
  pizza: SchedulePizza;
  // Simulated second at which it joined the local queue.
  arrivedAtS: number;
}

// The local pizzas are made from the house catalogue, as the stations are stocked.
const DOUGHS = HOUSE_MENU.filter(item => item.typeCode === 'BASE_DOUGH');
const SAUCES = HOUSE_MENU.filter(item => item.typeCode === 'BASE_SAUCE');
const CHEESES = HOUSE_MENU.filter(item => item.typeCode === 'CHEESE');
const TOPPINGS = HOUSE_MENU.filter(item => item.typeCode === 'TOPPING');
const SIZES = [
  { code: 'LOCAL-S', name: 'Pequena', doughUnits: 1 },
  { code: 'LOCAL-M', name: 'Média', doughUnits: 2 },
  { code: 'LOCAL-L', name: 'Grande', doughUnits: 3 },
];

function localPizza(
  sequence: number,
  kind: SchedulePizza['kind'],
  name: string,
  size: (typeof SIZES)[number],
  components: PizzaComponentView[],
): SchedulePizza {
  return {
    workItemId: `LOCAL-${String(sequence).padStart(3, '0')}`,
    orderNumber: null,
    kind,
    name,
    sizeCode: size.code,
    sizeName: size.name,
    doughUnits: size.doughUnits,
    components,
    arrivedAt: null,
    acceptanceSequence: sequence,
  };
}

// How long the local line takes to assemble a pizza: what the AI plan would give it.
export function standaloneAssemblySeconds(pizza: SchedulePizza): number {
  return assemblySeconds(pizza);
}

// The queue the standalone mode starts with: regular and special pizzas.
export function initialLocalQueue(): LocalPizzaRequest[] {
  const [traditional, wholemeal] = ['dough-traditional', 'dough-wholemeal'].map(houseItem);
  const [tomato, cream] = ['sauce-tomato', 'sauce-cream'].map(houseItem);
  const [mozzarella, buffalo] = ['cheese-mozzarella', 'cheese-buffalo'].map(houseItem);
  const t = houseItem;

  return [
    localPizza(1, 'REGULAR', 'Margherita', SIZES[1], [traditional, tomato, buffalo, t('basil'), t('oregano')]),
    localPizza(2, 'REGULAR', 'Pepperoni', SIZES[2], [traditional, tomato, mozzarella, t('pepperoni'), t('oregano')]),
    localPizza(3, 'SPECIAL', 'Especial da casa', SIZES[1],
      [wholemeal, cream, mozzarella, t('mushrooms'), t('bacon'), t('onion')]),
    localPizza(4, 'REGULAR', 'Havaiana', SIZES[0], [traditional, tomato, mozzarella, t('ham'), t('pineapple')]),
    localPizza(5, 'SPECIAL', 'Vegetariana especial', SIZES[2],
      [traditional, tomato, mozzarella, t('peppers'), t('olives'), t('corn'), t('mushrooms')]),
    localPizza(6, 'REGULAR', 'Bufalina', SIZES[2], [traditional, tomato, buffalo, t('olives'), t('oregano')]),
  ].map((pizza, index) => ({ pizza, arrivedAtS: index }));
}

// A pizza with a random size and random ingredients (the "p" key): a
// regular pizza of the local queue, cooked for the same five seconds.
export function randomLocalPizza(sequence: number, random: () => number = Math.random): SchedulePizza {
  const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)];
  const toppings = shuffled(TOPPINGS, random).slice(0, 1 + Math.floor(random() * 4));

  return localPizza(sequence, 'REGULAR', 'Pizza aleatória', pick(SIZES),
    [pick(DOUGHS), pick(SAUCES), pick(CHEESES), ...toppings]);
}

// Fisher–Yates: every order equally likely (sorting by a random comparator is not).
function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

// FIFO: one local line assembles the pizzas in arrival order; each one then bakes for five seconds
// in a slot that is free when it is assembled.
export function standaloneSchedule(
  queue: LocalPizzaRequest[],
  ovenSlots: number[],
  originMs: number,
  labels: StandaloneLabels = DEFAULT_STANDALONE_LABELS,
): KitchenSchedule {
  const ordered = queue
    .map((request, index) => ({ request, index }))
    .sort((a, b) => a.request.arrivedAtS - b.request.arrivedAtS || a.index - b.index)
    .map(({ request }) => request);

  const ovens: ScheduleResource[] = ovenSlots.map((slots, index) => ({
    id: `local-oven-${index + 1}`,
    type: 'OVEN',
    name: labels.oven(index + 1),
    capacity: Math.max(1, slots),
    ovenIndex: index,
    equipmentId: null,
  }));
  const line: ScheduleResource = {
    id: STANDALONE_LINE_ID,
    type: 'ASSEMBLY_EMPLOYEE',
    name: labels.line,
    capacity: 1,
    ovenIndex: null,
    equipmentId: null,
  };

  const slotFree = ovens.flatMap(oven =>
    Array.from({ length: oven.capacity }, (_, slot) => ({ oven: oven.id, slot: slot + 1, freeAt: -Infinity })));

  const activities: ScheduledActivity[] = [];
  let lineFree = -Infinity;
  // When each oven was last loaded.
  const loadedAt = new Map<string, number>(ovens.map(oven => [oven.id, -Infinity]));

  for (const { pizza, arrivedAtS } of ordered) {
    const assemblyStart = Math.max(arrivedAtS, lineFree);
    const assemblyEnd = assemblyStart + standaloneAssemblySeconds(pizza);
    lineFree = assemblyEnd;
    activities.push({
      activityId: `${pizza.workItemId}:ASSEMBLY`,
      workItemId: pizza.workItemId,
      activity: 'ASSEMBLY',
      resourceId: line.id,
      slot: null,
      startS: assemblyStart,
      endS: assemblyEnd,
    });

    if (slotFree.length === 0) {
      continue;
    }
    const free = slotFree.filter(item => item.freeAt <= assemblyEnd);
    const slot = free.length > 0
      ? free.reduce((best, item) => ((loadedAt.get(item.oven) ?? 0) < (loadedAt.get(best.oven) ?? 0) ? item : best), free[0])
      : slotFree.reduce((best, item) => (item.freeAt < best.freeAt ? item : best), slotFree[0]);
    const cookingStart = Math.max(assemblyEnd, slot.freeAt);
    slot.freeAt = cookingStart + STANDALONE_COOKING_S;
    loadedAt.set(slot.oven, cookingStart);
    activities.push({
      activityId: `${pizza.workItemId}:COOKING`,
      workItemId: pizza.workItemId,
      activity: 'COOKING',
      resourceId: slot.oven,
      slot: slot.slot,
      startS: cookingStart,
      endS: cookingStart + STANDALONE_COOKING_S,
    });
  }

  return {
    mode: 'STANDALONE',
    plan: null,
    originMs,
    dispatchSequence: ordered.map(({ pizza }) => pizza.workItemId),
    pizzas: ordered.map(({ pizza }) => pizza),
    resources: [line, ...ovens],
    activities,
  };
}
