import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';

import { CatalogueEntry } from '../catalogue.service';
import { CataloguePage } from './catalogue-page';

const WATER: CatalogueEntry = {
  id: 'p1',
  name: 'Water',
  description: 'Still water',
  category: { code: 'c1', name: 'Drinks' },
  isPredefinedPizza: false,
  price: 1.5,
  allergens: []
};

const MARGHERITA: CatalogueEntry = {
  id: 'p2',
  name: 'Margherita',
  description: 'Tomato and mozzarella',
  category: { code: 'c2', name: 'Pizzas' },
  isPredefinedPizza: true,
  price: null,
  allergens: [{ code: 'a1', name: 'Milk' }],
  availability: 'PARTIALLY_AVAILABLE',
  defaultConfiguration: [{ productId: 'm1', name: 'Mozzarella', pizzaComponentType: 'Cheese' }],
  availableSizes: [{ code: 's1', name: 'Medium', price: 9 }],
  unavailableSizes: [{ code: 's2', name: 'Large' }]
};

describe('CataloguePage', () => {
  let fixture: ComponentFixture<CataloguePage>;
  let page: CataloguePage;
  let httpMock: HttpTestingController;

  const element = () => fixture.nativeElement as HTMLElement;

  function flushList(entries: CatalogueEntry[]): void {
    httpMock
      .expectOne(req => req.url === '/api/catalogue/products')
      .flush({ count: entries.length, products: entries });
    fixture.detectChanges();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [
        CataloguePage,
        TranslocoTestingModule.forRoot({
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }
        })
      ],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])]
    });

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(CataloguePage);
    page = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should ignore an older search that answers after a newer one', () => {
    flushList([WATER, MARGHERITA]);

    page.filterForm.controls.name.setValue('Marg');
    page.search();
    const older = httpMock.expectOne(req => req.params.get('name') === 'Marg');

    page.filterForm.controls.name.setValue('nothing');
    page.search();
    const newer = httpMock.expectOne(req => req.params.get('name') === 'nothing');

    // The older request was cancelled when the newer search started.
    expect(older.cancelled).toBe(true);

    newer.flush({ count: 0, products: [] });
    fixture.detectChanges();

    expect(page.entries()).toEqual([]);
    expect(element().querySelector('.empty-state')).not.toBeNull();
  });

  it('should show prices, availability per size and allergens', () => {
    flushList([WATER, MARGHERITA]);

    const text = element().textContent ?? '';
    expect(text).toContain('Water');
    expect(text).toContain('1.50 €');
    expect(text).toContain('Medium');
    expect(text).toContain('9.00 €');
    expect(text).toContain('management.catalogue.unavailableSize');
    expect(text).toContain('Milk');
    expect(text).toContain('management.catalogue.partiallyAvailable');
  });

  it('should show the picture of a product, or a placeholder without one', () => {
    flushList([{ ...WATER, imageUrl: '/api/catalogue/products/w1/image?v=1' }, MARGHERITA]);

    const cards = element().querySelectorAll('.entry');
    expect(cards[0].querySelector('img')?.getAttribute('src')).toBe('/api/catalogue/products/w1/image?v=1');
    expect(cards[1].querySelector('img')).toBeNull();
    expect(cards[1].querySelector('.entry-image.placeholder')).not.toBeNull();
  });

  it('should offer the categories found in the catalogue as filters', () => {
    flushList([WATER, MARGHERITA]);

    expect(page.categoryOptions().map(option => option.name)).toEqual(['Drinks', 'Pizzas']);
  });

  it('should explain when no products match the filters', () => {
    flushList([WATER]);

    page.filterForm.setValue({ name: 'xyz', categoryCode: '' });
    page.search();

    const request = httpMock.expectOne(req => req.url === '/api/catalogue/products');
    expect(request.request.params.get('name')).toBe('xyz');
    request.flush({ count: 0, products: [] });
    fixture.detectChanges();

    expect(element().textContent).toContain('management.catalogue.noResults');
  });

  it('should open the full information of a product over the list, and close it', () => {
    flushList([WATER, MARGHERITA]);

    (element().querySelectorAll<HTMLButtonElement>('[data-testid="entry-details"]')[0]).click();
    fixture.detectChanges();

    expect(page.detailId()).toBe('p1');
    httpMock.expectOne('/api/catalogue/products/p1').flush(WATER);
    fixture.detectChanges();

    expect(element().querySelector('dialog app-product-info-detail')?.textContent).toContain('Still water');

    page.closeDetails();
    fixture.detectChanges();

    expect(element().querySelector('app-product-info-detail')).toBeNull();
  });
});
