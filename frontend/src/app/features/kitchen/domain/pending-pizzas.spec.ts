import { describe, expect, it } from 'vitest';

import type { PendingPizza } from '../models/pending-pizza.model';
import { deduplicatePendingPizzas } from './pending-pizzas';

function pizza(workItemId: string, acceptanceSequence: number): PendingPizza {
  return { workItemId, orderNumber: workItemId.slice(0, 10), name: 'Margherita', sizeName: 'Medium', acceptanceSequence };
}

describe('deduplicatePendingPizzas', () => {
  it('keeps a single entry for a work item received twice', () => {
    const result = deduplicatePendingPizzas([pizza('ORD-000001-01', 1), pizza('ORD-000001-01', 1)]);

    expect(result).toHaveLength(1);
    expect(result[0].workItemId).toBe('ORD-000001-01');
  });

  it('keeps different pizzas of the same order', () => {
    const result = deduplicatePendingPizzas([pizza('ORD-000001-01', 1), pizza('ORD-000001-02', 2)]);

    expect(result.map(item => item.workItemId)).toEqual(['ORD-000001-01', 'ORD-000001-02']);
  });

  it('returns the pizzas in queue order', () => {
    const result = deduplicatePendingPizzas([pizza('ORD-000002-01', 7), pizza('ORD-000001-01', 3)]);

    expect(result.map(item => item.acceptanceSequence)).toEqual([3, 7]);
  });
});
