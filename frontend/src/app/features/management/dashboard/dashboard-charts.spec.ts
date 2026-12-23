import { describe, expect, it } from 'vitest';

import type { Order } from '../../ordering/ordering.models';
import { lowestStock, niceMax, ordersByDay, ordersOfToday, revenueOf, topIngredients, topPizzas } from './dashboard-charts';

const now = new Date(2026, 11, 15, 18, 30);
const order = (confirmedAt: Date, totalPrice: number, lines: [string, number][] = []): Order =>
  ({
    confirmedAt: confirmedAt.toISOString(),
    totalPrice,
    items: lines.map(([name, quantity]) => ({ quantity, pizza: { name } })),
  }) as unknown as Order;

describe('dashboard charts', () => {
  it('gives one bar per day, oldest first, with the days without orders at zero', () => {
    const bars = ordersByDay([
      order(new Date(2026, 11, 15, 9), 10),
      order(new Date(2026, 11, 15, 20), 5.5),
      order(new Date(2026, 11, 13, 12), 8),
      order(new Date(2026, 10, 1, 12), 99), // before the chart
    ], now);

    expect(bars.length).toBe(30);
    expect(bars[0].date).toEqual(new Date(2026, 10, 16));
    expect(bars[29]).toEqual({ date: new Date(2026, 11, 15), orders: 2, revenue: 15.5 });
    expect(bars[27].orders).toBe(1);
    expect(bars[28].orders).toBe(0);
  });

  it('counts the orders of today and sums the revenue to the cent', () => {
    const orders = [order(new Date(2026, 11, 15, 1), 0.1), order(new Date(2026, 11, 14, 23), 0.2)];

    expect(ordersOfToday(orders, now)).toBe(1);
    expect(revenueOf(orders)).toBe(0.3);
  });

  it('ranks the pizzas by units ordered, ties by name', () => {
    const orders = [
      order(now, 0, [['Margherita', 2], ['Diavola', 1]]),
      order(now, 0, [['Margherita', 1], ['Capricciosa', 1]]),
    ];

    expect(topPizzas(orders, 2)).toEqual([
      { label: 'Margherita', value: 3 },
      { label: 'Capricciosa', value: 1 },
    ]);
  });

  it('ranks the ingredients within each component type, in assembly order, by pizza units', () => {
    const line = (quantity: number, components: [string, string][]) =>
      ({ quantity, pizza: { name: 'P', components: components.map(([name, type]) => ({ productId: name, name, pizzaComponentTypeCode: type })) } });
    const orders = [
      { confirmedAt: now.toISOString(), totalPrice: 0, items: [line(2, [['Thin', 'dough'], ['Tomato', 'sauce'], ['Ham', 'top'], ['Olives', 'top']])] },
      { confirmedAt: now.toISOString(), totalPrice: 0, items: [line(1, [['Thick', 'dough'], ['Tomato', 'sauce'], ['Olives', 'top']])] },
    ] as unknown as Order[];
    const types = [
      { code: 'top', name: 'Topping', assemblyOrder: 4 },
      { code: 'cheese', name: 'Cheese', assemblyOrder: 3 },
      { code: 'dough', name: 'Dough', assemblyOrder: 1 },
      { code: 'sauce', name: 'Sauce', assemblyOrder: 2 },
    ];

    expect(topIngredients(orders, types, 1)).toEqual([
      { type: 'Dough', bars: [{ label: 'Thin', value: 2 }] },
      { type: 'Sauce', bars: [{ label: 'Tomato', value: 3 }] },
      { type: 'Topping', bars: [{ label: 'Olives', value: 3 }] },
    ]);
  });

  it('lists the active products with the fewest units first', () => {
    const entry = (productName: string, stockUnits: number, active = true) =>
      ({ productId: productName, productName, categoryCode: 'c', pizzaComponentTypeCode: null, active, stockUnits });

    expect(lowestStock([entry('Flour', 40), entry('Basil', 0), entry('Old', 0, false), entry('Ham', 3)], 2)).toEqual([
      { label: 'Basil', value: 0 },
      { label: 'Ham', value: 3 },
    ]);
  });

  it('rounds the top of the axis to an even number, so its middle is whole', () => {
    expect(niceMax(0)).toBe(2);
    expect(niceMax(3)).toBe(4);
    expect(niceMax(7)).toBe(8);
    expect(niceMax(13)).toBe(20);
    expect(niceMax(50)).toBe(60);
  });
});
