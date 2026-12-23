export interface PendingPizza {
  workItemId: string;
  orderNumber: string;
  name: string;
  sizeName: string;
  acceptanceSequence: number;
}

export type PendingPizzaFeedStatus = 'connecting' | 'live' | 'stale' | 'unavailable';

export interface PendingPizzaFeedState {
  status: PendingPizzaFeedStatus;
  pizzas: PendingPizza[];
  lastUpdatedAt: number | null;
}
