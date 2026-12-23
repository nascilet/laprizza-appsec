import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { saveGuestOrderToken } from './guest-order-access';
import { OrderApi } from './order-api.service';

const request = { items: [{ kind: 'PREDEFINED' as const, productId: 'p1', pizzaSizeCode: 'MEDIUM', quantity: 1 }],
  fulfilment: { type: 'NON_TABLE' as const, markerCode: null } };

// WEB08: client side of the order API.
describe('OrderApi', () => {
  let api: OrderApi;
  let backend: HttpTestingController;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(OrderApi);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  it('submits with the idempotency key of the draft', () => {
    api.submit(request, 'draft-key-0001').subscribe();

    const sent = backend.expectOne('/api/orders');
    expect(sent.request.method).toBe('POST');
    expect(sent.request.headers.get('Idempotency-Key')).toBe('draft-key-0001');
    expect(sent.request.body).toEqual(request);
    sent.flush({});
  });

  it('quotes without storing anything', () => {
    api.quote(request).subscribe();

    const sent = backend.expectOne('/api/orders/quote');
    expect(sent.request.method).toBe('POST');
    sent.flush({});
  });

  it('reads a guest order with the token of this browser session', () => {
    saveGuestOrderToken('order-1', 'secret-token');

    api.get('order-1').subscribe();
    expect(backend.expectOne('/api/orders/order-1').request.headers.get('X-Order-Access-Token')).toBe('secret-token');

    api.get('order-2').subscribe();
    expect(backend.expectOne('/api/orders/order-2').request.headers.has('X-Order-Access-Token')).toBe(false);
  });

  it('reads the pizza builder options and the customer orders', () => {
    api.pizzaBuilderOptions().subscribe();
    backend.expectOne('/api/catalogue/pizza-builder').flush({});

    api.mine().subscribe();
    backend.expectOne('/api/customers/me/orders').flush([]);
  });
});
