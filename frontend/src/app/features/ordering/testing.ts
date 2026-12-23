import { TranslocoTestingModule } from '@jsverse/transloco';

import type { CatalogueEntry } from '../management/catalogue/catalogue.service';
import type { Order, PizzaBuilderOptions } from './ordering.models';

// Test data shared by the ordering page specs.

export const transloco = TranslocoTestingModule.forRoot({
  langs: { en: {} },
  translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }
});

export const MARGHERITA: CatalogueEntry = {
  id: 'pizza-1',
  name: 'Margherita',
  description: 'Tomato and mozzarella',
  category: null,
  isPredefinedPizza: true,
  price: null,
  allergens: [{ code: 'MILK', name: 'Milk', euCode: 'milk' }],
  availability: 'AVAILABLE',
  defaultConfiguration: [{ productId: 'dough', name: 'Dough', pizzaComponentType: 'BASE_DOUGH' }],
  availableSizes: [
    { code: 'MEDIUM', name: 'Medium', price: 9 },
    { code: 'LARGE', name: 'Large', price: 12 }
  ]
};

// A directly sold product: shown with its details, never ordered (BCK12).
export const GARLIC_BREAD: CatalogueEntry = {
  id: 'bread-1',
  name: 'Garlic Bread',
  description: 'Oven-baked bread with garlic butter',
  category: { code: 'starters', name: 'Starters' },
  isPredefinedPizza: false,
  price: 5.5,
  allergens: []
};

export const BUILDER: PizzaBuilderOptions = {
  pizzaSizes: [{ code: 'MEDIUM', name: 'Medium' }, { code: 'LARGE', name: 'Large' }],
  componentTypes: [
    { code: 'BASE_DOUGH', name: 'Dough', assemblyOrder: 1, minComponents: 1, maxComponents: 1 },
    { code: 'TOPPING', name: 'Toppings', assemblyOrder: 4, minComponents: 0, maxComponents: 2 }
  ],
  components: [
    { id: 'dough', name: 'Dough', pizzaComponentTypeCode: 'BASE_DOUGH', allergens: [], sizes: [{ code: 'MEDIUM', price: 2 }, { code: 'LARGE', price: 3 }] },
    { id: 'ham', name: 'Ham', pizzaComponentTypeCode: 'TOPPING', allergens: [], sizes: [{ code: 'MEDIUM', price: 1.5 }] },
    { id: 'olives', name: 'Olives', pizzaComponentTypeCode: 'TOPPING', allergens: [], sizes: [{ code: 'MEDIUM', price: 1 }] },
    { id: 'corn', name: 'Corn', pizzaComponentTypeCode: 'TOPPING', allergens: [], sizes: [{ code: 'MEDIUM', price: 1 }] }
  ]
};

export function order(overrides: Partial<Order> = {}): Order {
  return {
    id: 'order-1',
    orderNumber: 'ORD-000123',
    client: { kind: 'GUEST', customerNumber: null },
    fulfilment: { type: 'TABLE', markerCode: 'M07' },
    items: [{
      lineNo: 1, quantity: 2, unitPrice: 9, lineTotal: 18,
      pizza: { kind: 'PREDEFINED', name: 'Margherita', pizzaSizeCode: 'MEDIUM', sizeName: 'Medium', components: [], allergenCodes: [], unitPrice: 9 }
    }],
    pizzaCount: 2,
    totalPrice: 18,
    allergenCodes: [],
    status: 'CONFIRMED',
    confirmedAt: '2026-12-10T19:30:00.000Z',
    readyAt: null,
    pizzas: [
      { id: 'ORD-000123-01', lineNo: 1, unitIndex: 1, status: 'PENDING' },
      { id: 'ORD-000123-02', lineNo: 1, unitIndex: 2, status: 'PENDING' }
    ],
    ...overrides
  };
}
