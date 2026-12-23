import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { OrderDraftStore } from './order-draft.store';

const label = { name: 'Margherita', sizeName: 'Medium', components: [], estimatedUnitPrice: 9 };

// WEB08: the client's draft, kept in the browser session.
describe('OrderDraftStore', () => {
  let store: OrderDraftStore;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.resetTestingModule();
    store = TestBed.inject(OrderDraftStore);
  });

  it('starts empty, delivered to a table', () => {
    expect(store.isEmpty()).toBe(true);
    expect(store.fulfilment()).toEqual({ type: 'TABLE', markerCode: '' });
  });

  it('builds the order request from its lines and fulfilment', () => {
    store.add({ kind: 'PREDEFINED', productId: 'p1', pizzaSizeCode: 'MEDIUM' }, 2, label);
    store.add({ kind: 'PERSONALIZED', components: ['d', 's'], pizzaSizeCode: 'LARGE' }, 1, label);
    store.setFulfilment({ type: 'TABLE', markerCode: ' M07 ' });

    expect(store.pizzaCount()).toBe(3);
    expect(store.toRequest()).toEqual({
      items: [
        { kind: 'PREDEFINED', productId: 'p1', pizzaSizeCode: 'MEDIUM', quantity: 2 },
        { kind: 'PERSONALIZED', components: ['d', 's'], pizzaSizeCode: 'LARGE', quantity: 1 }
      ],
      fulfilment: { type: 'TABLE', markerCode: 'M07' }
    });

    store.setFulfilment({ type: 'NON_TABLE', markerCode: null });
    expect(store.toRequest().fulfilment).toEqual({ type: 'NON_TABLE', markerCode: null });
  });

  it('estimates the total shown next to the cart, without floating-point drift', () => {
    expect(store.estimatedTotal()).toBe(0);

    store.add({ kind: 'PREDEFINED', productId: 'p1', pizzaSizeCode: 'MEDIUM' }, 2, label);
    store.add({ kind: 'PERSONALIZED', components: ['d'], pizzaSizeCode: 'LARGE' }, 3, { ...label, estimatedUnitPrice: 0.1 });

    expect(store.estimatedTotal()).toBe(18.3);
  });

  it('keeps the same idempotency key until the draft changes', () => {
    store.add({ kind: 'PREDEFINED', productId: 'p1', pizzaSizeCode: 'MEDIUM' }, 1, label);
    const key = store.idempotencyKey();

    expect(store.idempotencyKey()).toBe(key);
    expect(key).toMatch(/^[A-Za-z0-9_-]{8,128}$/);

    store.setQuantity(store.lines()[0].id, 3);
    expect(store.idempotencyKey()).not.toBe(key);
  });

  it('never goes beyond 20 pizzas in an order or in a line', () => {
    store.add({ kind: 'PREDEFINED', productId: 'p1', pizzaSizeCode: 'MEDIUM' }, 50, label);
    expect(store.pizzaCount()).toBe(20);
    expect(store.canAddPizzas()).toBe(false);

    store.add({ kind: 'PREDEFINED', productId: 'p2', pizzaSizeCode: 'MEDIUM' }, 1, label);
    expect(store.lines()).toHaveLength(1);
  });

  it('survives a reload of the page and is cleared after submission', () => {
    store.add({ kind: 'PREDEFINED', productId: 'p1', pizzaSizeCode: 'MEDIUM' }, 2, label);
    const key = store.idempotencyKey();

    TestBed.resetTestingModule();
    const reloaded = TestBed.inject(OrderDraftStore);
    expect(reloaded.pizzaCount()).toBe(2);
    expect(reloaded.idempotencyKey()).toBe(key);

    reloaded.clear();
    expect(reloaded.isEmpty()).toBe(true);
    expect(reloaded.idempotencyKey()).not.toBe(key);
  });

  it('removes lines', () => {
    store.add({ kind: 'PREDEFINED', productId: 'p1', pizzaSizeCode: 'MEDIUM' }, 1, label);
    store.remove(store.lines()[0].id);
    expect(store.isEmpty()).toBe(true);
  });
});
