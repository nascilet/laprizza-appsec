import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ActiveOrderStore, READY_ORDER_KEPT_MS } from './active-order.store';
import { OrderApi } from './order-api.service';
import { order } from './testing';

// WEB08: the order just placed stays in the header until it is received.
describe('ActiveOrderStore', () => {
  const get = vi.fn();

  function create(): ActiveOrderStore {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: OrderApi, useValue: { get } }] });
    return TestBed.inject(ActiveOrderStore);
  }

  beforeEach(() => {
    sessionStorage.clear();
    get.mockReset();
  });

  it('keeps the order placed for the rest of the browser session', () => {
    create().track(order());

    expect(create().order()).toEqual({ id: 'order-1', orderNumber: 'ORD-000123', status: 'CONFIRMED', readyAt: null });
  });

  it('follows the status until the order is ready, and keeps it until it is received', () => {
    const store = create();
    store.track(order());
    expect(store.inProgress()).toBe(true);

    get.mockReturnValue(of(order({ status: 'READY', readyAt: new Date().toISOString() })));
    store.refresh();

    expect(store.order()?.status).toBe('READY');
    expect(store.inProgress()).toBe(false);

    store.clear();
    expect(create().order()).toBeNull();
  });

  it('lets a ready order go some hours after it was ready', () => {
    const store = create();
    store.track(order());
    const longAgo = new Date(Date.now() - READY_ORDER_KEPT_MS - 60_000).toISOString();

    get.mockReturnValue(of(order({ status: 'READY', readyAt: longAgo })));
    store.refresh();

    expect(store.order()).toBeNull();
  });

  it('forgets an order that can no longer be read, but not after a passing failure', () => {
    const store = create();
    store.track(order());

    get.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 0 })));
    store.refresh();
    expect(store.order()).not.toBeNull();

    get.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 404 })));
    store.refresh();
    expect(store.order()).toBeNull();
  });
});
