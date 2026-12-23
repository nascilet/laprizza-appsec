import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { PizzaSize, PizzaSizeService } from './pizza-size.service';

describe('PizzaSizeService', () => {
  let service: PizzaSizeService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()]
    });

    service = TestBed.inject(PizzaSizeService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should list the pizza sizes from the response envelope', () => {
    const sizes: PizzaSize[] = [{ code: '1', name: 'Small' }];
    let result: PizzaSize[] | undefined;

    service.search().subscribe(value => (result = value));

    const request = httpMock.expectOne('/api/pizza-sizes');
    expect(request.request.method).toBe('GET');
    expect(request.request.params.has('name')).toBe(false);
    request.flush({ count: 1, pizzaSizes: sizes });

    expect(result).toEqual(sizes);
  });

  it('should search by a trimmed name', () => {
    service.search('  med ').subscribe();

    const request = httpMock.expectOne(
      req => req.url === '/api/pizza-sizes'
    );
    expect(request.request.params.get('name')).toBe('med');
    request.flush({ count: 0, pizzaSizes: [] });
  });

  it('should create, rename and delete using the BCK06 endpoints', () => {
    service.create('  Family ').subscribe();
    const create = httpMock.expectOne('/api/pizza-sizes');
    expect(create.request.method).toBe('POST');
    expect(create.request.body).toEqual({ name: 'Family' });
    create.flush({ code: '1', name: 'Family' });

    service.rename('1', 'Extra Large').subscribe();
    const rename = httpMock.expectOne('/api/pizza-sizes/1');
    expect(rename.request.method).toBe('PATCH');
    expect(rename.request.body).toEqual({ name: 'Extra Large' });
    rename.flush({ code: '1', name: 'Extra Large' });

    service.delete('1').subscribe();
    const remove = httpMock.expectOne('/api/pizza-sizes/1');
    expect(remove.request.method).toBe('DELETE');
    remove.flush(null, { status: 204, statusText: 'No Content' });
  });
});
