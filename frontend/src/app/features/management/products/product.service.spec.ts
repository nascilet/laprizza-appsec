import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { ProductService, toProductParams } from './product.service';

describe('ProductService', () => {
  let service: ProductService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()]
    });

    service = TestBed.inject(ProductService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should send only the filters that have a value', () => {
    const params = toProductParams({
      name: '  Ham ',
      categoryCode: '',
      isPizzaComponent: true,
      active: false,
      allergenCode: undefined,
      skip: 0
    });

    expect(params.get('name')).toBe('Ham');
    expect(params.get('isPizzaComponent')).toBe('true');
    expect(params.get('active')).toBe('false');
    expect(params.get('skip')).toBe('0');
    expect(params.has('categoryCode')).toBe(false);
    expect(params.has('allergenCode')).toBe(false);
  });

  it('should search the products with the chosen filters', () => {
    service.search({ isPredefinedPizza: false, limit: 21 }).subscribe();

    const request = httpMock.expectOne(req => req.url === '/api/products');
    expect(request.request.method).toBe('GET');
    expect(request.request.params.get('isPredefinedPizza')).toBe('false');
    expect(request.request.params.get('limit')).toBe('21');
    request.flush([]);
  });

  it('should create, update, activate and deactivate a product', () => {
    service.create({ name: 'Ham', description: 'Sliced', categoryCode: 'c1' }).subscribe();
    const create = httpMock.expectOne('/api/products');
    expect(create.request.method).toBe('POST');
    create.flush({});

    service.update('p1', { name: 'Ham' }).subscribe();
    const update = httpMock.expectOne('/api/products/p1');
    expect(update.request.method).toBe('PATCH');
    expect(update.request.body).toEqual({ name: 'Ham' });
    update.flush({});

    service.activate('p1').subscribe();
    expect(httpMock.expectOne('/api/products/p1/activate').request.method).toBe('PATCH');

    service.deactivate('p1').subscribe();
    expect(httpMock.expectOne('/api/products/p1/deactivate').request.method).toBe('PATCH');
  });

  it('should list, configure and remove the size configurations of a component', () => {
    let result: unknown;

    service.sizeConfigurations('p1').subscribe(value => (result = value));
    httpMock.expectOne('/api/products/p1/size-configurations').flush({
      count: 1,
      componentSizeConfigurations: [{ pizzaSizeCode: 's1', price: 1, stockUnitsConsumed: null }]
    });
    expect(result).toEqual([{ pizzaSizeCode: 's1', price: 1, stockUnitsConsumed: null }]);

    service.configureSize('p1', 's1', { price: 2, stockUnitsConsumed: 3 }).subscribe();
    const put = httpMock.expectOne('/api/products/p1/size-configurations/s1');
    expect(put.request.method).toBe('PUT');
    expect(put.request.body).toEqual({ price: 2, stockUnitsConsumed: 3 });
    put.flush({});

    service.removeSize('p1', 's1').subscribe();
    expect(
      httpMock.expectOne('/api/products/p1/size-configurations/s1').request.method
    ).toBe('DELETE');
  });
});
