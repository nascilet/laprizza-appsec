import type { PendingPizza } from '../models/pending-pizza.model';

export function deduplicatePendingPizzas(pizzas: readonly PendingPizza[]): PendingPizza[] {
  const byWorkItem = new Map<string, PendingPizza>();

  for (const pizza of pizzas) {
    byWorkItem.set(pizza.workItemId, pizza);
  }

  return [...byWorkItem.values()].sort((a, b) => a.acceptanceSequence - b.acceptanceSequence);
}
