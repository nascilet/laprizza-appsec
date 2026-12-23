// VIS08: the assembly times of the Sprint 3 specification (AI07, "Assembly Times"), the same rule
// the planning service applies (planning-service durations.pl, BCK13 timing-rule defaults). The
// three steps together form one assembly activity: the AI plan gives its total, and the viewer
// shares that total among the steps in these proportions.

import type { SchedulePizza } from './kitchen-schedule';

export const ASSEMBLY_TIMES = {
  doughBaseSeconds: 20,
  doughPerUnitSeconds: 5,
  sauceBaseSeconds: 10,
  saucePerDoughUnitSeconds: 3,
  perToppingOrCheeseEntrySeconds: 3,
} as const;

// Dough preparation: the crust dropped from the dispenser and carried along the belt.
export function doughSeconds(doughUnits: number): number {
  return ASSEMBLY_TIMES.doughBaseSeconds + ASSEMBLY_TIMES.doughPerUnitSeconds * units(doughUnits);
}

// Sauce application.
export function sauceSeconds(doughUnits: number): number {
  return ASSEMBLY_TIMES.sauceBaseSeconds + ASSEMBLY_TIMES.saucePerDoughUnitSeconds * units(doughUnits);
}

// One topping or cheese entry of the pizza BOM.
export const ENTRY_SECONDS = ASSEMBLY_TIMES.perToppingOrCheeseEntrySeconds;

// The whole assembly of a pizza: what the AI plan gives it.
export function assemblySeconds(pizza: Pick<SchedulePizza, 'doughUnits' | 'components'>): number {
  const types = pizza.components.map(component => component.typeCode);
  const sauce = types.includes('BASE_SAUCE') ? sauceSeconds(pizza.doughUnits) : 0;
  const entries = types.filter(type => type === 'CHEESE' || type === 'TOPPING').length;
  return doughSeconds(pizza.doughUnits) + sauce + ENTRY_SECONDS * entries;
}

function units(doughUnits: number): number {
  return Math.max(1, doughUnits);
}
