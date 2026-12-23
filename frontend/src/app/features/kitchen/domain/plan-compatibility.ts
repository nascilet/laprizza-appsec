import type { ActivePlanReference, KitchenRevisionReference } from '../models/active-plan.model';

export function incompatiblePlans(
  plans: readonly ActivePlanReference[],
  activeKitchen: KitchenRevisionReference,
): string[] {
  return plans
    .filter(plan => plan.kitchenConfiguration.code !== activeKitchen.code
      || plan.kitchenConfiguration.revision !== activeKitchen.revision)
    .map(plan => plan.planId);
}
