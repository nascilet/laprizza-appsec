import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { OrderApi } from '../../../ordering/order-api.service';
import { order, transloco } from '../../../ordering/testing';
import { MyOrders } from './my-orders';

// WEB08: the signed-in customer's orders, newest first.
describe('MyOrders', () => {
  let fixture: ComponentFixture<MyOrders>;

  function open(mine: ReturnType<OrderApi['mine']>): HTMLElement {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [MyOrders, transloco],
      providers: [provideRouter([]), { provide: OrderApi, useValue: { mine: () => mine } }]
    });
    fixture = TestBed.createComponent(MyOrders);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('lists the orders newest first, each linking to its acknowledgement', () => {
    const el = open(of([
      order({ id: 'a', orderNumber: 'ORD-000001', confirmedAt: '2026-12-01T10:00:00Z' }),
      order({ id: 'b', orderNumber: 'ORD-000002', confirmedAt: '2026-12-09T10:00:00Z' })
    ]));

    const rows = Array.from(el.querySelectorAll('.order-row'));
    expect(rows.map(row => row.querySelector('.number')?.textContent)).toEqual(['ORD-000002', 'ORD-000001']);
    expect(rows[0].getAttribute('href')).toBe('/orders/b');
  });

  it('shows the empty and error states', () => {
    expect(open(of([])).textContent).toContain('account.orders.empty');
    expect(open(throwError(() => new Error('down'))).querySelector('[role="alert"]')).not.toBeNull();
  });
});
