import { describe, expect, it } from 'vitest';

import { GARLIC_BREAD, MARGHERITA } from '../ordering/testing';
import { canBeOrdered, startingPrice, startingSize } from './catalogue-prices';

// The "from" price of a pizza is the price of its cheapest orderable size,
// and it opens in that size; only pizzas are ordered online (BCK12).
describe('catalogue prices', () => {
  const cheaperLarge = {
    ...MARGHERITA,
    availableSizes: [{ code: 'MEDIUM', name: 'Medium', price: 9 }, { code: 'LARGE', name: 'Large', price: 7 }]
  };

  it('finds the cheapest orderable size of a pizza, whatever the order of its sizes', () => {
    expect(startingSize(MARGHERITA)?.code).toBe('MEDIUM');
    expect(startingSize(cheaperLarge)?.code).toBe('LARGE');
    expect(startingSize({ ...MARGHERITA, availableSizes: [] })).toBeNull();
  });

  it('shows the "from" price of a pizza and the price of other products', () => {
    expect(startingPrice(cheaperLarge)).toBe(7);
    expect(startingPrice(GARLIC_BREAD)).toBe(5.5);
  });

  it('orders available pizzas only', () => {
    expect(canBeOrdered(MARGHERITA)).toBe(true);
    expect(canBeOrdered({ ...MARGHERITA, availability: 'UNAVAILABLE' })).toBe(false);
    expect(canBeOrdered({ ...MARGHERITA, availableSizes: [] })).toBe(false);
    expect(canBeOrdered(GARLIC_BREAD)).toBe(false);
  });
});
