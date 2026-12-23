import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';

import { AllergenService } from './allergens/allergen.service';
import { CatalogueService } from './catalogue/catalogue.service';
import { CategoryService } from './categories/category.service';
import { PizzaComponentTypeService } from './pizza-component-types/pizza-component-type.service';
import { PredefinedPizzaService } from './predefined-pizzas/predefined-pizza.service';
import { StockService } from './stock/stock.service';

// WEB05: the management pages read and save business data only through the
// Sprint 1 REST API, using the back-end identifiers.
describe('WEB05 management services', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  describe('CategoryService', () => {
    const service = () => TestBed.inject(CategoryService);

    it('lists the categories sorted by name', async () => {
      const result = firstValueFrom(service().list());

      http.expectOne('/api/product-categories').flush({
        count: 2,
        categories: [{ code: '2', name: 'Pizzas' }, { code: '1', name: 'Drinks' }],
      });

      expect((await result).map(c => c.name)).toEqual(['Drinks', 'Pizzas']);
    });

    it('searches by trimmed name and omits an empty filter', () => {
      service().search('  Piz ').subscribe();
      expect(http.expectOne(r => r.url === '/api/product-categories').request.params.get('name')).toBe('Piz');

      service().search('   ').subscribe();
      expect(http.expectOne(r => r.url === '/api/product-categories').request.params.keys()).toEqual([]);
    });

    it('offers only the categories marked for predefined pizzas when creating a pizza', async () => {
      const result = firstValueFrom(service().listForPredefinedPizzas());

      http.expectOne('/api/product-categories').flush({
        count: 2,
        categories: [
          { code: '1', name: 'Pizzas', forPredefinedPizzas: true },
          { code: '2', name: 'Drinks', forPredefinedPizzas: false },
        ],
      });

      expect((await result).map(c => c.code)).toEqual(['1']);
    });

    it('creates and updates with trimmed values', () => {
      service().create({ name: ' Sides ', description: ' Small plates ', forPredefinedPizzas: false }).subscribe();
      const create = http.expectOne('/api/product-categories');
      expect(create.request.method).toBe('POST');
      expect(create.request.body).toEqual({ name: 'Sides', description: 'Small plates', forPredefinedPizzas: false });

      service().update('c/1', { name: 'A', description: '', forPredefinedPizzas: true }).subscribe();
      const update = http.expectOne('/api/product-categories/c%2F1');
      expect(update.request.method).toBe('PATCH');
    });

    it('deletes by identifier', () => {
      service().delete('c1').subscribe();

      expect(http.expectOne('/api/product-categories/c1').request.method).toBe('DELETE');
    });
  });

  describe('AllergenService', () => {
    const service = () => TestBed.inject(AllergenService);

    it('lists the allergens from the back end sorted by name', async () => {
      const result = firstValueFrom(service().list());

      http.expectOne('/api/allergens').flush({
        count: 2,
        allergens: [{ code: '2', name: 'Milk' }, { code: '1', name: 'Gluten' }],
      });

      expect((await result).map(a => a.name)).toEqual(['Gluten', 'Milk']);
    });

    it('searches by name', () => {
      service().search(' glu ').subscribe();

      expect(http.expectOne(r => r.url === '/api/allergens').request.params.get('name')).toBe('glu');
    });

    it('creates, renames and deletes through the REST API', () => {
      service().create(' Sesame ').subscribe();
      const create = http.expectOne('/api/allergens');
      expect(create.request.method).toBe('POST');
      expect(create.request.body).toEqual({ name: 'Sesame' });

      service().rename('a1', ' Sesame seeds ').subscribe();
      const rename = http.expectOne('/api/allergens/a1');
      expect(rename.request.method).toBe('PATCH');
      expect(rename.request.body).toEqual({ name: 'Sesame seeds' });

      service().delete('a1').subscribe();
      expect(http.expectOne('/api/allergens/a1').request.method).toBe('DELETE');
    });
  });

  describe('PizzaComponentTypeService', () => {
    const service = () => TestBed.inject(PizzaComponentTypeService);

    it('lists the types in assembly order', async () => {
      const result = firstValueFrom(service().list());

      http.expectOne('/api/pizza-component-types').flush([
        { code: 't', name: 'Topping', assemblyOrder: 4 },
        { code: 'd', name: 'Base Dough', assemblyOrder: 1 },
      ]);

      expect((await result).map(t => t.name)).toEqual(['Base Dough', 'Topping']);
    });

    it('saves the configuration rules (minimum and maximum components)', () => {
      const input = { name: ' Cheese ', assemblyOrder: 3, minComponents: 0, maxComponents: 2 };

      service().create(input).subscribe();
      const create = http.expectOne('/api/pizza-component-types');
      expect(create.request.method).toBe('POST');
      expect(create.request.body).toEqual({ ...input, name: 'Cheese' });

      service().update('t1', { ...input, maxComponents: null }).subscribe();
      const update = http.expectOne('/api/pizza-component-types/t1');
      expect(update.request.method).toBe('PUT');
      expect(update.request.body.maxComponents).toBeNull();
    });
  });

  describe('StockService', () => {
    const service = () => TestBed.inject(StockService);

    it('searches the stock-controlled products with the filters that have a value', () => {
      service().search({ name: ' mozza ', categoryCode: 'c1', active: true, limit: undefined }).subscribe();

      const request = http.expectOne(r => r.url === '/api/stock');
      expect(request.request.params.get('name')).toBe('mozza');
      expect(request.request.params.get('categoryCode')).toBe('c1');
      expect(request.request.params.get('active')).toBe('true');
      expect(request.request.params.has('limit')).toBe(false);
      request.flush([]);
    });

    it('increases and decreases stock by a quantity of abstract units', async () => {
      const increased = firstValueFrom(service().increase('p/1', 5));
      const increase = http.expectOne('/api/stock/p%2F1/increase');
      expect(increase.request.method).toBe('PATCH');
      expect(increase.request.body).toEqual({ quantity: 5 });
      increase.flush({ productId: 'p/1', productName: 'Mozzarella', stockUnits: 25 });
      expect((await increased).stockUnits).toBe(25);

      service().decrease('p1', 3).subscribe();
      const decrease = http.expectOne('/api/stock/p1/decrease');
      expect(decrease.request.body).toEqual({ quantity: 3 });
    });

    it('passes a rejected decrease (insufficient stock) on to the page', async () => {
      const result = firstValueFrom(service().decrease('p1', 1000));

      http.expectOne('/api/stock/p1/decrease').flush({ message: 'Insufficient stock units.' }, { status: 409, statusText: 'Conflict' });

      await expect(result).rejects.toMatchObject({ status: 409 });
    });
  });

  describe('PredefinedPizzaService', () => {
    const service = () => TestBed.inject(PredefinedPizzaService);

    it('creates a predefined pizza with its default components', () => {
      const pizza = { name: 'Margherita', description: 'Classic', categoryCode: 'c1', allergenCodes: [], components: ['dough', 'cheese'] };

      service().create(pizza).subscribe();

      const request = http.expectOne('/api/predefined-pizzas');
      expect(request.request.method).toBe('POST');
      expect(request.request.body).toEqual(pizza);
    });

    it('reads and replaces the default configuration', () => {
      service().defaultConfiguration('p1').subscribe();
      expect(http.expectOne('/api/predefined-pizzas/p1/default-configuration').request.method).toBe('GET');

      service().updateDefaultConfiguration('p1', ['dough', 'ham']).subscribe();
      const update = http.expectOne('/api/predefined-pizzas/p1/default-configuration');
      expect(update.request.method).toBe('PUT');
      expect(JSON.stringify(update.request.body)).toContain('ham');
    });

    it('reads the available and unavailable sizes with their reasons', async () => {
      const result = firstValueFrom(service().availableSizes('p1'));

      http.expectOne('/api/predefined-pizzas/p1/available-sizes').flush({
        predefinedPizzaId: 'p1',
        count: 1,
        availablePizzaSizes: [{ code: 's1', name: 'Medium', price: 9.5 }],
        unavailablePizzaSizes: [{ code: 's2', name: 'Large', problems: [{ componentId: 'c', componentName: 'Ham', reason: 'NOT_CONFIGURED' }] }],
      });

      const sizes = await result;
      expect(sizes.availablePizzaSizes[0].price).toBe(9.5);
      expect(sizes.unavailablePizzaSizes[0].problems[0].componentName).toBe('Ham');
    });
  });

  describe('CatalogueService', () => {
    const service = () => TestBed.inject(CatalogueService);

    it('reads the sellable catalogue with its allergen information', async () => {
      const result = firstValueFrom(service().search({ name: 'margh' }));

      const request = http.expectOne(r => r.url === '/api/catalogue/products');
      expect(request.request.params.get('name')).toBe('margh');
      request.flush({
        count: 1,
        products: [{ id: 'p1', name: 'Margherita', description: '', category: null, isPredefinedPizza: true, price: 9, allergens: [{ code: 'a1', name: 'Gluten' }] }],
      });

      expect((await result)[0].allergens.map(a => a.name)).toEqual(['Gluten']);
    });

    it('reads one product by identifier', () => {
      service().get('p/1').subscribe();

      expect(http.expectOne('/api/catalogue/products/p%2F1').request.method).toBe('GET');
    });
  });
});
