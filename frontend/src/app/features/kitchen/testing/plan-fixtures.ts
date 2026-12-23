// VIS08 test data: the example of the preparation planning contract v1
// (docs/contracts/preparation-planning-v1.example.json), with the pizzas the
// queue returns for it and the BCK13 seed resources.

import type { SchedulePizza } from '../domain/kitchen-schedule';
import type { PlanDocument, SceneCapabilities } from '../domain/plan-contract.validator';

export const PLAN_ORIGIN = '2026-12-09T19:30:00+00:00';

const activity = (workItemId: string, kind: 'ASSEMBLY' | 'COOKING', resourceId: string, slot: number | null,
  start: number, end: number) => ({
  activityId: `${workItemId}:${kind}`,
  workItemId,
  groupId: workItemId.slice(0, 10),
  activity: kind,
  resourceId,
  slot,
  startOffsetS: start,
  endOffsetS: end,
  durationS: end - start,
  dependsOn: kind === 'COOKING' ? [`${workItemId}:ASSEMBLY`] : [],
  fixed: false,
});

export function contractPlan(): PlanDocument & { id: string; status: string; version: number; simulation: boolean;
  kitchenConfiguration: { code: string; revision: number } } {
  return {
    id: 'plan-1',
    status: 'ACTIVE',
    version: 3,
    simulation: false,
    kitchenConfiguration: { code: 'laprizza-kitchen-conf-a', revision: 2 },
    result: {
      contractVersion: 'laprizza.preparation-planning/v1',
      planOrigin: PLAN_ORIGIN,
      feasible: true,
      dispatchSequence: ['ORD-000102-02', 'ORD-000103-01', 'ORD-000102-01', 'ORD-000101-02', 'ORD-000101-03', 'ORD-000101-01'],
      activities: [
        activity('ORD-000102-02', 'ASSEMBLY', 'employee-1', null, 2, 60),
        activity('ORD-000102-02', 'COOKING', 'oven-1', 1, 60, 145),
        activity('ORD-000103-01', 'ASSEMBLY', 'employee-2', null, 0, 44),
        activity('ORD-000103-01', 'COOKING', 'oven-2', 1, 44, 109),
        activity('ORD-000102-01', 'ASSEMBLY', 'employee-2', null, 44, 85),
        activity('ORD-000102-01', 'COOKING', 'oven-2', 2, 85, 145),
        activity('ORD-000101-02', 'ASSEMBLY', 'employee-1', null, 64, 119),
        activity('ORD-000101-02', 'COOKING', 'oven-2', 1, 158, 238),
        activity('ORD-000101-03', 'ASSEMBLY', 'employee-2', null, 85, 148),
        activity('ORD-000101-03', 'COOKING', 'oven-1', 1, 148, 238),
        activity('ORD-000101-01', 'ASSEMBLY', 'employee-1', null, 119, 168),
        activity('ORD-000101-01', 'COOKING', 'oven-1', 2, 168, 238),
      ],
    },
  };
}

export function seedResources(): unknown[] {
  return [
    { id: 'employee-1', type: 'ASSEMBLY_EMPLOYEE', name: 'Assembly employee 1', capacity: 1,
      sceneBinding: { equipmentId: 'preparation-counter-01' } },
    { id: 'employee-2', type: 'ASSEMBLY_EMPLOYEE', name: 'Assembly employee 2', capacity: 1,
      sceneBinding: { equipmentId: 'preparation-counter-02' } },
    { id: 'oven-1', type: 'OVEN', name: 'Oven 1', capacity: 3, sceneBinding: { placement: 'pizzaOven', index: 0 } },
    { id: 'oven-2', type: 'OVEN', name: 'Oven 2', capacity: 2, sceneBinding: { placement: 'pizzaOven', index: 1 } },
  ];
}

export function queuePizza(workItemId: string, doughUnits = 2): SchedulePizza {
  return {
    workItemId,
    orderNumber: workItemId.slice(0, 10),
    kind: 'REGULAR',
    name: 'Margherita',
    sizeCode: 'MEDIUM',
    sizeName: 'Média',
    doughUnits,
    components: [
      { id: 'dough', name: 'Massa tradicional', typeCode: 'BASE_DOUGH' },
      { id: 'sauce', name: 'Molho de tomate', typeCode: 'BASE_SAUCE' },
      { id: 'cheese', name: 'Mozzarella', typeCode: 'CHEESE' },
      { id: 'basil', name: 'Manjericão fresco', typeCode: 'TOPPING' },
    ],
    arrivedAt: PLAN_ORIGIN,
    acceptanceSequence: 1,
  };
}

export function planPizzas(): SchedulePizza[] {
  return ['ORD-000101-01', 'ORD-000101-02', 'ORD-000101-03', 'ORD-000102-01', 'ORD-000102-02', 'ORD-000103-01']
    .map(id => queuePizza(id));
}

export const TWO_OVEN_SCENE: SceneCapabilities = {
  ovenSlots: [5, 5],
  equipmentIds: ['preparation-counter-01', 'preparation-counter-02'],
};
