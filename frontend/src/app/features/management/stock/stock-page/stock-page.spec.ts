import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';

import { FeedbackService } from '../../../../core/feedback/feedback.service';
import { StockEntry } from '../stock.service';
import { StockPage } from './stock-page';

const MOZZARELLA: StockEntry = {
  productId: 'p1',
  productName: 'Mozzarella',
  categoryCode: 'c1',
  pizzaComponentTypeCode: 't1',
  active: true,
  stockUnits: 5
};

describe('StockPage', () => {
  let fixture: ComponentFixture<StockPage>;
  let page: StockPage;
  let httpMock: HttpTestingController;
  let feedback: FeedbackService;

  const element = () => fixture.nativeElement as HTMLElement;

  function flushList(entries: StockEntry[] = [MOZZARELLA]): void {
    httpMock
      .expectOne(req => req.method === 'GET' && req.url === '/api/stock')
      .flush(entries);
    fixture.detectChanges();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [
        StockPage,
        TranslocoTestingModule.forRoot({
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }
        })
      ],
      providers: [provideHttpClient(), provideHttpClientTesting()]
    });

    httpMock = TestBed.inject(HttpTestingController);
    feedback = TestBed.inject(FeedbackService);

    fixture = TestBed.createComponent(StockPage);
    page = fixture.componentInstance;
    fixture.detectChanges();

    httpMock.expectOne('/api/product-categories').flush({
      count: 1,
      categories: [{ code: 'c1', name: 'Cheese' }]
    });
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should list the stock-controlled products', () => {
    flushList();

    const row = element().querySelector('tbody tr');
    expect(row?.textContent).toContain('Mozzarella');
    expect(row?.textContent).toContain('Cheese');
    expect(row?.textContent).toContain('5');
  });

  it('should explain an empty list', () => {
    flushList([]);

    expect(element().textContent).toContain('management.stock.empty');
  });

  it('should not remove more units than there are in stock', () => {
    flushList();

    page.startAdjust(MOZZARELLA);
    page.adjustForm.setValue({ quantity: 6 });
    page.adjust(MOZZARELLA, 'decrease');

    expect(page.adjustErrorKey()).toBe('management.stock.insufficient');
    httpMock.expectNone('/api/stock/p1/decrease');
  });

  it('should reject a quantity with decimal places', () => {
    flushList();

    page.startAdjust(MOZZARELLA);
    page.adjustForm.setValue({ quantity: 1.5 });
    page.adjust(MOZZARELLA, 'increase');

    expect(page.adjustForm.controls.quantity.hasError('integer')).toBe(true);
    httpMock.expectNone('/api/stock/p1/increase');
  });

  it('should increase the stock and refresh the list', () => {
    flushList();
    const success = vi.spyOn(feedback, 'success');

    page.startAdjust(MOZZARELLA);
    page.adjustForm.setValue({ quantity: 3 });
    page.adjust(MOZZARELLA, 'increase');

    const request = httpMock.expectOne('/api/stock/p1/increase');
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({ quantity: 3 });
    request.flush({ productId: 'p1', productName: 'Mozzarella', stockUnits: 8 });

    expect(success).toHaveBeenCalledWith('management.stock.adjusted', {
      name: 'Mozzarella',
      units: 8
    });
    expect(page.adjustingId()).toBeNull();
    flushList([{ ...MOZZARELLA, stockUnits: 8 }]);
  });
});
