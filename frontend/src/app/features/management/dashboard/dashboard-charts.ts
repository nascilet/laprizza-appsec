import type { Order } from '../../ordering/ordering.models';
import type { StockEntry } from '../stock/stock.service';

// Pure figures behind the dashboard charts, computed in the browser from the
// orders and the stock the management pages already read.

// Days shown in the orders chart and summed in the revenue figure.
export const CHART_DAYS = 30;

export interface DayBar {
  // Local midnight of the day.
  date: Date;
  orders: number;
  revenue: number;
}

export interface RankBar {
  label: string;
  value: number;
}

// Local midnight `days - 1` days before `now`: the first day of the chart.
export function firstChartDay(now: Date, days = CHART_DAYS): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1));
}

const dayKey = (date: Date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;

// One bar per day, oldest first, days without orders included (as zero).
export function ordersByDay(orders: Order[], now: Date, days = CHART_DAYS): DayBar[] {
  const first = firstChartDay(now, days);
  const bars = Array.from({ length: days }, (_, index): DayBar => ({
    date: new Date(first.getFullYear(), first.getMonth(), first.getDate() + index),
    orders: 0,
    revenue: 0,
  }));
  const byKey = new Map(bars.map(bar => [dayKey(bar.date), bar]));

  for (const order of orders) {
    const bar = byKey.get(dayKey(new Date(order.confirmedAt)));

    if (bar) {
      bar.orders += 1;
      bar.revenue += order.totalPrice;
    }
  }

  return bars;
}

// Orders confirmed since local midnight of `now`.
export function ordersOfToday(orders: Order[], now: Date): number {
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return orders.filter(order => new Date(order.confirmedAt).getTime() >= midnight).length;
}

// Revenue of the orders, rounded to the cent.
export function revenueOf(orders: Order[]): number {
  return Math.round(orders.reduce((sum, order) => sum + order.totalPrice, 0) * 100) / 100;
}

// The pizzas ordered most (in units), best first; ties by name.
export function topPizzas(orders: Order[], count = 5): RankBar[] {
  const units = new Map<string, number>();

  for (const order of orders) {
    for (const line of order.items) {
      units.set(line.pizza.name, (units.get(line.pizza.name) ?? 0) + line.quantity);
    }
  }

  return [...units]
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label))
    .slice(0, count);
}

export interface IngredientGroup {
  // The pizza component type (Dough, Sauce, Cheese, Topping…).
  type: string;
  bars: RankBar[];
}

// The ingredients ordered most within each component type, in assembly
// order, counting every pizza (predefined or customised) once per unit.
// Types that no order used are left out.
export function topIngredients(
  orders: Order[],
  types: { code: string; name: string; assemblyOrder: number }[],
  count = 3,
): IngredientGroup[] {
  const units = new Map<string, Map<string, number>>();

  for (const order of orders) {
    for (const line of order.items) {
      for (const component of line.pizza.components ?? []) {
        const byName = units.get(component.pizzaComponentTypeCode) ?? new Map<string, number>();
        byName.set(component.name, (byName.get(component.name) ?? 0) + line.quantity);
        units.set(component.pizzaComponentTypeCode, byName);
      }
    }
  }

  return [...types]
    .sort((a, b) => a.assemblyOrder - b.assemblyOrder)
    .filter(type => units.has(type.code))
    .map(type => ({
      type: type.name,
      bars: [...units.get(type.code)!]
        .map(([label, value]) => ({ label, value }))
        .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label))
        .slice(0, count),
    }));
}

// The active products with the fewest units left, lowest first.
export function lowestStock(entries: StockEntry[], count = 8): RankBar[] {
  return entries
    .filter(entry => entry.active)
    .map(entry => ({ label: entry.productName, value: entry.stockUnits }))
    .sort((a, b) => a.value - b.value || a.label.localeCompare(b.label))
    .slice(0, count);
}

// A rounded, even top for the value axis (2, 4, 6, 8 or 10 × 10ⁿ, at least
// 2), so its middle line is a whole number of orders too.
export function niceMax(value: number): number {
  if (value <= 2) {
    return 2;
  }

  const magnitude = 10 ** Math.floor(Math.log10(value));
  const factor = [2, 4, 6, 8, 10].find(candidate => candidate * magnitude >= value) ?? 10;

  return factor * magnitude;
}
