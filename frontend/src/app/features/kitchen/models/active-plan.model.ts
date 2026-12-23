export interface KitchenRevisionReference {
  code: string;
  revision: number;
}

export interface ActivePlanReference {
  planId: string;
  kitchenConfiguration: KitchenRevisionReference;
}
