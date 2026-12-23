import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { guestOrderToken } from '../../guest-order-access';
import { OrderApi } from '../../order-api.service';
import { OrderDraftStore } from '../../order-draft.store';
import type { Order } from '../../ordering.models';
import { BUILDER, order, transloco } from '../../testing';
import { OrderCart } from './order-cart';

const label = { name: 'Margherita', sizeName: 'Medium', components: [], estimatedUnitPrice: 9 };

// WEB08: review, quote and submit; the submission confirms the order.
describe('OrderCart', () => {
  let fixture: ComponentFixture<OrderCart>;
  let draft: OrderDraftStore;
  let submit: ReturnType<typeof vi.fn<(...args: unknown[]) => Observable<Order>>>;
  let navigate: ReturnType<typeof vi.spyOn>;

  const el = () => fixture.nativeElement as HTMLElement;
  const component = () => fixture.componentInstance;

  beforeEach(() => {
    sessionStorage.clear();
    submit = vi.fn(() => of(order({ accessToken: 'guest-token' })));

    TestBed.configureTestingModule({
      imports: [OrderCart, transloco],
      providers: [
        provideRouter([]),
        {
          provide: OrderApi,
          useValue: {
            submit,
            quote: () => of({ fulfilment: { type: 'NON_TABLE', markerCode: null }, items: [], pizzaCount: 1, totalPrice: 9, allergenCodes: [] }),
            pizzaBuilderOptions: () => of(BUILDER)
          }
        }
      ]
    });

    draft = TestBed.inject(OrderDraftStore);
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });

  function open(): void {
    fixture = TestBed.createComponent(OrderCart);
    fixture.detectChanges();
  }

  it('shows the empty state when there is nothing to order', () => {
    open();

    expect(el().querySelector('.state.empty')).not.toBeNull();
    expect(el().querySelector('[data-testid="submit-order"]')).toBeNull();
  });

  it('does not submit a table order without a valid marker', () => {
    draft.add({ kind: 'PREDEFINED', productId: 'p1', pizzaSizeCode: 'MEDIUM' }, 1, label);
    open();

    component().marker.setValue('M00');
    component().submit();

    expect(submit).not.toHaveBeenCalled();
    expect(component().marker.touched).toBe(true);
  });

  it('submits with the draft key, keeps the guest token and shows the acknowledgement', () => {
    draft.add({ kind: 'PREDEFINED', productId: 'p1', pizzaSizeCode: 'MEDIUM' }, 2, label);
    open();
    component().marker.setValue('M07');
    const key = draft.idempotencyKey();

    component().submit();

    expect(submit).toHaveBeenCalledWith(
      { items: [{ kind: 'PREDEFINED', productId: 'p1', pizzaSizeCode: 'MEDIUM', quantity: 2 }], fulfilment: { type: 'TABLE', markerCode: 'M07' } },
      key
    );
    expect(guestOrderToken('order-1')).toBe('guest-token');
    expect(draft.isEmpty()).toBe(true);
    expect(navigate).toHaveBeenCalledWith(['/orders', 'order-1'], expect.anything());
  });

  it('keeps the draft and points at the marker when it is already in use', () => {
    submit.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409, error: { code: 'MARKER_IN_USE' } })));
    draft.add({ kind: 'PREDEFINED', productId: 'p1', pizzaSizeCode: 'MEDIUM' }, 1, label);
    open();
    component().marker.setValue('M07');

    component().submit();
    fixture.detectChanges();

    expect(draft.pizzaCount()).toBe(1);
    expect(component().markerError()).toBe('ordering.errors.MARKER_IN_USE');
    expect(el().querySelector('#marker-error')?.textContent).toContain('ordering.errors.MARKER_IN_USE');
    expect(component().submitting()).toBe(false);
  });

  it('retries the same draft with the same key after a network failure', () => {
    submit.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 0 })));
    draft.add({ kind: 'PREDEFINED', productId: 'p1', pizzaSizeCode: 'MEDIUM' }, 1, label);
    open();
    draft.setFulfilment({ type: 'NON_TABLE', markerCode: null });
    const key = draft.idempotencyKey();

    component().submit();
    expect(component().submitError()).toBe('ordering.errors.NETWORK');

    component().submit();
    expect(submit.mock.calls.map(call => call[1])).toEqual([key, key]);
  });
});
