import { describe, expect, it } from 'vitest';

import type { ActivePlanReference } from '../models/active-plan.model';
import { incompatiblePlans } from './plan-compatibility';

const plan = (planId: string, code: string, revision: number): ActivePlanReference => ({
  planId,
  kitchenConfiguration: { code, revision },
});

describe('incompatiblePlans', () => {
  const activeKitchen = { code: 'main-kitchen', revision: 3 };

  it('accepts plans calculated with the active kitchen revision', () => {
    expect(incompatiblePlans([plan('P1', 'main-kitchen', 3)], activeKitchen)).toEqual([]);
  });

  it('rejects plans calculated with an older revision', () => {
    expect(incompatiblePlans([plan('P1', 'main-kitchen', 3), plan('P2', 'main-kitchen', 2)], activeKitchen))
      .toEqual(['P2']);
  });

  it('rejects plans calculated with another kitchen configuration', () => {
    expect(incompatiblePlans([plan('P1', 'second-kitchen', 3)], activeKitchen)).toEqual(['P1']);
  });
});
