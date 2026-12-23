import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';

import { PermissionService } from '../../../../core/auth/permissions';
import { OrderDraftStore } from '../../../ordering/order-draft.store';
import { GARLIC_BREAD, MARGHERITA, transloco } from '../../../ordering/testing';
import { ProductDetail } from './product-detail';

// WEB08: the details of a menu product. On the home menu they only inform,
// like the catalogue of the Manager; on the order page pizzas are ordered
// from here, other products only shown (Sprint 3 orders contain pizzas only).
describe('ProductDetail', () => {
  let fixture: ComponentFixture<ProductDetail>;
  let draft: OrderDraftStore;
  let canOrder: boolean;

  const el = () => fixture.nativeElement as HTMLElement;
  const byTestId = (id: string) => el().querySelector(`[data-testid="${id}"]`) as HTMLElement | null;

  function open(entry: typeof MARGHERITA | null, ordering = true): void {
    fixture.componentRef.setInput('ordering', ordering);
    fixture.componentRef.setInput('entry', entry);
    fixture.detectChanges();
  }

  beforeEach(() => {
    sessionStorage.clear();
    canOrder = true;
    TestBed.configureTestingModule({
      imports: [ProductDetail, transloco],
      providers: [
        provideRouter([]),
        { provide: PermissionService, useValue: { can: () => canOrder } }
      ]
    });
    fixture = TestBed.createComponent(ProductDetail);
    draft = TestBed.inject(OrderDraftStore);
    fixture.detectChanges();
  });

  it('shows a pizza with its ingredients and the price of each size, starting from its "from" size', () => {
    open(MARGHERITA);

    expect(el().querySelector('h2')?.textContent).toContain('Margherita');
    expect(el().querySelector('.components')?.textContent).toContain('Dough');
    expect([...el().querySelectorAll('.size .size-price')].map(price => price.textContent?.trim())).toEqual(['9.00 €', '12.00 €']);
    expect(byTestId('detail-price')?.textContent?.trim()).toBe('9.00 €');
  });

  it('orders the pizza in the chosen size and quantity, and confirms it', () => {
    open(MARGHERITA);
    fixture.componentInstance.sizeCode.set('LARGE');
    fixture.componentInstance.changeQuantity(1);
    fixture.detectChanges();

    byTestId('detail-order')!.click();
    fixture.detectChanges();

    expect(draft.toRequest().items).toEqual([{ kind: 'PREDEFINED', productId: 'pizza-1', pizzaSizeCode: 'LARGE', quantity: 2 }]);
    expect(byTestId('product-added')).not.toBeNull();
  });

  it('choosing another size after adding hides the confirmation and brings the order button back', () => {
    open(MARGHERITA);
    byTestId('detail-order')!.click();
    fixture.detectChanges();

    const sizes = el().querySelectorAll<HTMLInputElement>('.size input');
    sizes[1].click();
    fixture.detectChanges();

    expect(byTestId('product-added')).toBeNull();
    expect(byTestId('detail-order')).not.toBeNull();
  });

  it('shows other products without ordering, explaining that only pizzas are ordered online', () => {
    open(GARLIC_BREAD);

    expect(byTestId('detail-price')?.textContent?.trim()).toBe('5.50 €');
    expect(byTestId('detail-order')).toBeNull();
    expect(byTestId('detail-customize')).toBeNull();
    expect(byTestId('pizzas-only')).not.toBeNull();
  });

  it('offers no ordering to staff (AA08)', () => {
    canOrder = false;
    open(MARGHERITA);

    expect(byTestId('detail-order')).toBeNull();
    expect(byTestId('detail-sizes')).not.toBeNull();
  });

  it('only informs on the home menu, like the catalogue of the Manager', () => {
    open({ ...MARGHERITA, unavailableSizes: [{ code: 'SMALL', name: 'Small' }] }, false);

    expect(byTestId('detail-availability')?.textContent?.trim()).toBe('management.catalogue.available');
    const rows = [...el().querySelectorAll('[data-testid="detail-sizes"] div')]
      .map(row => [row.querySelector('dt')?.textContent?.trim(), row.querySelector('dd')?.textContent?.trim()]);
    expect(rows).toEqual([['Medium', '9.00 €'], ['Large', '12.00 €'], ['Small', 'management.catalogue.unavailableSize']]);
    expect(byTestId('detail-order')).toBeNull();
    expect(byTestId('detail-customize')).toBeNull();

    // Other products say they are ordered at the restaurant.
    open(GARLIC_BREAD, false);
    expect(byTestId('detail-price')?.textContent?.trim()).toBe('5.50 €');
    expect(byTestId('pizzas-only')).not.toBeNull();
  });
});
