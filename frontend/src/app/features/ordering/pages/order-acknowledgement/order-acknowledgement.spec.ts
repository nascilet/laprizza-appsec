import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ActiveOrderStore } from '../../active-order.store';
import { OrderApi } from '../../order-api.service';
import { order, transloco } from '../../testing';
import { OrderAcknowledgement } from './order-acknowledgement';

// WEB08: acknowledgement with the order identity, marker, status and time.
describe('OrderAcknowledgement', () => {
  let fixture: ComponentFixture<OrderAcknowledgement>;
  const get = vi.fn();

  const el = () => fixture.nativeElement as HTMLElement;

  beforeEach(() => {
    history.replaceState({}, '');
    sessionStorage.clear();
    get.mockReset();
    TestBed.configureTestingModule({
      imports: [OrderAcknowledgement, transloco],
      providers: [
        provideRouter([]),
        { provide: OrderApi, useValue: { get } },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ orderId: 'order-1' }) } } }
      ]
    });
  });

  function open(): void {
    fixture = TestBed.createComponent(OrderAcknowledgement);
    fixture.detectChanges();
  }

  it('shows the order number, marker, recorded status, the pizzas and the total, without the kitchen identifiers', () => {
    get.mockReturnValue(of(order()));
    open();

    expect(el().querySelector('[data-testid="order-number"]')?.textContent).toContain('ORD-000123');
    expect(el().querySelector('[data-testid="order-status"]')?.textContent).toContain('ordering.status.CONFIRMED');
    expect(el().querySelector('[data-testid="order-marker"]')?.textContent).toContain('ordering.acknowledgement.table');
    expect(el().querySelector('time')?.getAttribute('datetime')).toBe('2026-12-10T19:30:00.000Z');
    expect(el().querySelector('.lines')).not.toBeNull();
    expect(el().querySelector('.total')).not.toBeNull();
    expect(el().textContent).not.toContain('ORD-000123-01');
  });

  it('uses the submission response without reading the order again', () => {
    history.replaceState({ order: order() }, '');
    open();

    expect(get).not.toHaveBeenCalled();
    expect(el().querySelector('[data-testid="order-number"]')).not.toBeNull();
  });

  it('explains an order that cannot be opened', () => {
    get.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
    open();

    expect(el().querySelector('[role="alert"]')?.textContent).toContain('ordering.acknowledgement.notFound');
  });

  it('follows the open order and, once ready, lets the client say it was received', () => {
    const store = TestBed.inject(ActiveOrderStore);
    store.track(order());
    get.mockReturnValue(of(order({ status: 'READY', readyAt: new Date().toISOString() })));
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    open();

    expect(el().querySelector('[data-testid="order-status"]')?.textContent).toContain('ordering.status.READY');
    expect(store.order()?.status).toBe('READY');

    (el().querySelector('[data-testid="order-received"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(store.order()).toBeNull();
    expect(navigate).toHaveBeenCalledWith('/');
  });

  it('offers nothing to receive for an order that is not the open one', () => {
    get.mockReturnValue(of(order({ status: 'READY' })));
    open();

    expect(el().querySelector('[data-testid="order-received"]')).toBeNull();
  });

  it('shows the kitchen status right after each pizza, without a new-order button', () => {
    get.mockReturnValue(of(order({
      pizzas: [
        { id: 'ORD-000123-01', lineNo: 1, unitIndex: 1, status: 'COMPLETED' },
        { id: 'ORD-000123-02', lineNo: 1, unitIndex: 2, status: 'IN_PROGRESS' },
      ],
    })));
    open();

    const states = Array.from(el().querySelectorAll('[data-testid="pizza-state"]')).map(state => state.textContent?.replace(/\s+/g, ' ').trim());
    expect(states).toEqual(['1 ordering.pizzaStatus.COMPLETED', '1 ordering.pizzaStatus.IN_PROGRESS']);
    expect(el().querySelector('a[href="/order"]')).toBeNull();
    expect(el().textContent).not.toContain('followsKitchen');
  });
});
