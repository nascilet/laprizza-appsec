import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';

import { Product } from '../product.service';
import { ProductSizesPage } from './product-sizes-page';

const HAM: Product = {
  id: 'p1',
  name: 'Ham',
  description: 'Sliced ham',
  categoryCode: 'c1',
  allergenCodes: [],
  isSellable: false,
  sellingInformation: null,
  stockInformation: { stockUnits: 10 },
  pizzaComponentTypeCode: 't1',
  active: true,
  defaultPizzaConfiguration: null,
  componentSizeConfigurations: []
};

describe('ProductSizesPage', () => {
  let fixture: ComponentFixture<ProductSizesPage>;
  let page: ProductSizesPage;
  let httpMock: HttpTestingController;

  const element = () => fixture.nativeElement as HTMLElement;

  function flushLoad(product: Product | null = HAM): void {
    httpMock.expectOne('/api/pizza-sizes').flush({
      count: 2,
      pizzaSizes: [{ code: 's1', name: 'Medium' }, { code: 's2', name: 'Large' }]
    });
    httpMock.expectOne('/api/products/p1/size-configurations').flush({
      count: 1,
      componentSizeConfigurations: [{ pizzaSizeCode: 's1', price: 1.2, stockUnitsConsumed: 2 }]
    });

    const productRequest = httpMock.expectOne('/api/products/p1');

    if (product) {
      productRequest.flush(product);
    } else {
      productRequest.flush(null, { status: 404, statusText: 'Not Found' });
    }

    fixture.detectChanges();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [
        ProductSizesPage,
        TranslocoTestingModule.forRoot({
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }
        })
      ],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ id: 'p1' }) } }
        }
      ]
    });

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ProductSizesPage);
    page = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should show every pizza size, configured or not', () => {
    flushLoad();

    const rows = element().querySelectorAll('tbody tr');
    expect(rows.length).toBe(2);
    expect(rows[0].textContent).toContain('1.20 €');
    expect(rows[1].textContent).toContain('management.productSizes.notConfigured');
  });

  it('should explain when the product does not exist', () => {
    flushLoad(null);

    expect(element().textContent).toContain('management.productSizes.productNotFound');
  });

  it('should require the stock units consumed for a stock-controlled component', () => {
    flushLoad();

    page.startEdit(page.rows()[1]);
    page.form.setValue({ price: 2, stockUnitsConsumed: null });
    page.save(page.rows()[1]);

    expect(page.form.controls.stockUnitsConsumed.hasError('required')).toBe(true);
    httpMock.expectNone('/api/products/p1/size-configurations/s2');
  });

  it('should save a size configuration and refresh', () => {
    flushLoad();

    page.startEdit(page.rows()[1]);
    page.form.setValue({ price: 2, stockUnitsConsumed: 3 });
    page.save(page.rows()[1]);

    const request = httpMock.expectOne('/api/products/p1/size-configurations/s2');
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({ price: 2, stockUnitsConsumed: 3 });
    request.flush({ pizzaSizeCode: 's2', price: 2, stockUnitsConsumed: 3 });

    flushLoad();
  });

  it('should let the measurement unit of the product be changed here', () => {
    flushLoad();

    const select = element().querySelector<HTMLSelectElement>('#size-measurement-unit');
    expect(select).not.toBeNull();

    select!.value = 'G';
    select!.dispatchEvent(new Event('change'));

    const request = httpMock.expectOne(req => req.method === 'PATCH' && req.url === '/api/products/p1');
    expect(request.request.body).toEqual({ measurementUnit: 'G' });
    request.flush({ ...HAM, measurementUnit: 'G' });
    fixture.detectChanges();

    expect(page.productUnitKey()).toBe('management.measurementUnits.short.G');
  });
});
