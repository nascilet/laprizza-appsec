import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting
} from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';

import { ManagementRoleService } from '../../../../core/auth/management-role.service';
import { ProductInfoDetail } from './product-info-detail';

const MARGHERITA = {
  id: 'z1',
  name: 'Margherita',
  description: 'Tomato and cheese',
  category: { code: 'c2', name: 'Pizzas' },
  isPredefinedPizza: true,
  price: null,
  allergens: [{ code: 'a1', name: 'Gluten' }],
  availability: 'PARTIALLY_AVAILABLE',
  defaultConfiguration: [{ productId: 'm1', name: 'Mozzarella', pizzaComponentType: 'Cheese' }],
  availableSizes: [{ code: 's1', name: 'Small', price: 6 }],
  unavailableSizes: [{ code: 's2', name: 'Large' }]
};

describe('ProductInfoDetail', () => {
  let fixture: ComponentFixture<ProductInfoDetail>;
  let httpMock: HttpTestingController;

  const element = () => fixture.nativeElement as HTMLElement;

  // Opened from the catalogue, as a Manager or as Staff.
  function open(roles: string[]): void {
    TestBed.configureTestingModule({
      imports: [
        ProductInfoDetail,
        TranslocoTestingModule.forRoot({
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }
        })
      ],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ManagementRoleService, useValue: { roles: signal(roles) } }
      ]
    });

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ProductInfoDetail);
    fixture.componentRef.setInput('productId', 'z1');
    fixture.detectChanges();

    httpMock.expectOne('/api/catalogue/products/z1').flush(MARGHERITA);
  }

  afterEach(() => {
    httpMock.verify();
  });

  it('should show the prices as badges and explain the unavailable sizes to a Manager', () => {
    open(['manager']);

    httpMock.expectOne('/api/predefined-pizzas/z1/available-sizes').flush({
      predefinedPizzaId: 'z1',
      count: 1,
      availablePizzaSizes: [{ code: 's1', name: 'Small', price: 6 }],
      unavailablePizzaSizes: [{
        code: 's2',
        name: 'Large',
        problems: [
          { componentId: 'm1', componentName: 'Mozzarella', reason: 'SIZE_NOT_CONFIGURED' },
          { componentId: 'd1', componentName: 'Dough', reason: 'SIZE_NOT_CONFIGURED' },
          { componentId: 'h1', componentName: 'Ham', reason: 'INSUFFICIENT_STOCK' }
        ]
      }]
    });
    fixture.detectChanges();

    expect(element().querySelector('.badge.success')?.textContent).toContain('Small · 6.00 €');

    // One sentence per reason, naming every component it applies to.
    const page = fixture.componentInstance;
    expect(page.sizeExplanations('s2')).toEqual([
      {
        key: 'management.predefinedPizzas.reasonsPlural.SIZE_NOT_CONFIGURED',
        params: { component: 'Mozzarella', components: 'Mozzarella and Dough' }
      },
      {
        key: 'management.predefinedPizzas.reasons.INSUFFICIENT_STOCK',
        params: { component: 'Ham', components: 'Ham' }
      }
    ]);
    expect(element().querySelectorAll('.size-problems li').length).toBe(2);
    // Information only: no links to other pages.
    expect(element().querySelector('.size-problems a')).toBeNull();
  });

  it('should not ask Staff for the size problems nor offer the size configuration', () => {
    open(['staff']);
    fixture.detectChanges();

    httpMock.expectNone('/api/predefined-pizzas/z1/available-sizes');
    expect(element().querySelector('.size-problems')).toBeNull();
    expect(element().textContent).toContain('Small · 6.00 €');
  });
});
