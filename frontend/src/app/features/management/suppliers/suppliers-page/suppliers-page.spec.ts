import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';

const TRANSLOCO = TranslocoTestingModule.forRoot({
  langs: { en: {} },
  translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }
});

import { SuppliersPage } from './suppliers-page';

const SCENARIO = {
  id: null,
  name: 'Quotes',
  source: 'LLM_ASSISTED',
  simulated: true,
  version: 1,
  confirmed: false,
  confirmedAt: null,
  confirmedBy: null,
  supplierIds: ['s1'],
  products: [],
  productsWithoutOffers: []
};

describe('SuppliersPage', () => {
  let fixture: ComponentFixture<SuppliersPage>;
  let page: SuppliersPage;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [SuppliersPage, TRANSLOCO],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])]
    });

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(SuppliersPage);
    page = fixture.componentInstance;
    fixture.detectChanges();

    httpMock.expectOne(req => req.url === '/api/supplier-scenarios').flush({ count: 0, scenarios: [] });
    httpMock.expectOne(req => req.url === '/api/products').flush([]);
    httpMock.expectOne('/api/suppliers').flush({ count: 1, suppliers: [{ id: 's1', name: 'Fresh Market' }] });
  });

  afterEach(() => httpMock.verify());

  it('should reject invalid JSON without contacting the back end', () => {
    page.documentText.set('{ broken');
    page.runPreview();

    httpMock.expectNone(req => req.method === 'POST');
    expect(page.importErrorKey()).toBe('management.suppliers.errors.syntax');
  });

  it('should only save after the preview is confirmed', () => {
    page.documentText.set(JSON.stringify({ name: 'Quotes' }));
    page.runPreview();

    httpMock
      .expectOne(req => req.method === 'POST' && req.url === '/api/supplier-scenarios/preview')
      .flush({ scenario: SCENARIO, suppliers: [{ id: 's1', name: null, isNew: true }] });

    expect(page.preview()?.scenario.name).toBe('Quotes');
    httpMock.expectNone(req => req.url === '/api/supplier-scenarios' && req.method === 'POST');

    page.confirmImport();

    const save = httpMock.expectOne(req => req.method === 'POST' && req.url === '/api/supplier-scenarios');
    expect(save.request.body).toEqual({ confirmed: true, scenario: { name: 'Quotes' } });
    save.flush({ ...SCENARIO, id: 'x', confirmed: true });

    httpMock.expectOne(req => req.method === 'GET' && req.url === '/api/supplier-scenarios').flush({ count: 0, scenarios: [] });
    httpMock.expectOne('/api/suppliers').flush({ count: 1, suppliers: [{ id: 's1', name: 'Fresh Market' }] });
    expect(page.preview()).toBeNull();
  });

  it('should show supplier names instead of identifiers', () => {
    expect(page.supplierName('s1')).toBe('Fresh Market');
    expect(page.supplierName('other')).toBe('other');
  });

  it('should fill the editor with a simulated demo scenario without saving it', () => {
    page.generateDemo();

    httpMock.expectOne('/api/planning-exports/products').flush({
      products: [
        { id: 'p1', name: 'Flour', productionMode: 'PURCHASED', stockUnits: 25000, sellingPrice: null, stockUnitsPerSale: null },
        { id: 'p2', name: 'Dough', productionMode: 'INTERNAL', stockUnits: 40, sellingPrice: null, stockUnitsPerSale: null }
      ]
    });

    const document = JSON.parse(page.documentText());
    expect(document.source).toBe('MANUAL');
    expect(document.products.map((p: { productId: string }) => p.productId)).toEqual(['p1']);
    httpMock.expectNone(req => req.method === 'POST');
  });

  it('should list the problems of an invalid scenario', () => {
    page.documentText.set('{}');
    page.runPreview();

    httpMock
      .expectOne('/api/supplier-scenarios/preview')
      .flush(
        { message: 'invalid', details: ['products[0].offers[0]: priceEur is required'] },
        { status: 400, statusText: 'Bad Request' }
      );

    expect(page.importErrorKey()).toBe('management.suppliers.errors.invalid');
    expect(page.importProblems()).toEqual(['products[0].offers[0]: priceEur is required']);
  });
});
