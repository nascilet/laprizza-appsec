import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';

import { FeedbackService } from '../../../../core/feedback/feedback.service';
import { Product } from '../product.service';
import { ProductsPage } from './products-page';

const HAM: Product = {
  id: 'p1',
  name: 'Ham',
  description: 'Sliced ham',
  categoryCode: 'c1',
  allergenCodes: ['a1'],
  isSellable: false,
  sellingInformation: null,
  stockInformation: { stockUnits: 10 },
  pizzaComponentTypeCode: 't1',
  active: true,
  defaultPizzaConfiguration: null,
  componentSizeConfigurations: []
};

const DOUGH: Product = {
  ...HAM,
  id: 'd1',
  name: 'Dough',
  allergenCodes: ['a2'],
  stockInformation: null,
  pizzaComponentTypeCode: 't2'
};

const MARGHERITA: Product = {
  ...HAM,
  id: 'z1',
  name: 'Margherita',
  description: 'Tomato and cheese',
  categoryCode: 'c2',
  allergenCodes: [],
  isSellable: true,
  stockInformation: null,
  pizzaComponentTypeCode: null,
  defaultPizzaConfiguration: { components: ['d1', 'p1'] }
};

describe('ProductsPage', () => {
  let fixture: ComponentFixture<ProductsPage>;
  let page: ProductsPage;
  let httpMock: HttpTestingController;
  let feedback: FeedbackService;

  const element = () => fixture.nativeElement as HTMLElement;

  function flushReferenceData(): void {
    httpMock.expectOne('/api/product-categories').flush({
      count: 1,
      categories: [
        { code: 'c1', name: 'Meat' },
        { code: 'c2', name: 'Pizzas', forPredefinedPizzas: true }
      ]
    });
    httpMock.expectOne('/api/allergens').flush({
      count: 2,
      allergens: [{ code: 'a1', name: 'Sulphites' }, { code: 'a2', name: 'Gluten' }]
    });
    httpMock.expectOne('/api/pizza-component-types').flush([
      { code: 't2', name: 'Base', assemblyOrder: 1, minComponents: 1, maxComponents: 1 },
      { code: 't1', name: 'Topping', assemblyOrder: 3, minComponents: 0, maxComponents: null }
    ]);
    httpMock.expectOne('/api/pizza-sizes').flush({
      count: 3,
      pizzaSizes: [{ code: 's1', name: 'Small' }, { code: 's2', name: 'Medium' }, { code: 's3', name: 'Large' }]
    });
    // Every product except the predefined pizzas: ingredients and components.
    httpMock
      .expectOne(req => req.url === '/api/products' && !req.params.has('skip'))
      .flush([HAM, DOUGH]);
  }

  const isListRequest = (req: { method: string; url: string; params: { has(name: string): boolean } }) =>
    req.method === 'GET' && req.url === '/api/products' && req.params.has('skip');

  function flushList(products: Product[] = [HAM]): void {
    httpMock
      .expectOne(isListRequest)
      .flush(products);
    fixture.detectChanges();
  }

  beforeEach(() => {
    // jsdom has no layout: editing scrolls the form into view.
    Element.prototype.scrollIntoView = vi.fn();
    // jsdom cannot preview files.
    URL.createObjectURL = vi.fn(() => 'blob:preview');
    URL.revokeObjectURL = vi.fn();

    TestBed.configureTestingModule({
      imports: [
        ProductsPage,
        TranslocoTestingModule.forRoot({
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }
        })
      ],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])]
    });

    httpMock = TestBed.inject(HttpTestingController);
    feedback = TestBed.inject(FeedbackService);

    fixture = TestBed.createComponent(ProductsPage);
    page = fixture.componentInstance;
    fixture.detectChanges();
    flushReferenceData();
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should list the products and the predefined pizzas, with their allergens', () => {
    const request = httpMock.expectOne(isListRequest);
    expect(request.request.params.has('isPredefinedPizza')).toBe(false);
    request.flush([HAM, MARGHERITA]);
    fixture.detectChanges();

    const rows = element().querySelectorAll('tbody tr');
    expect(rows[0].textContent).toContain('Ham');
    expect(rows[0].textContent).toContain('Meat');
    expect(rows[0].textContent).toContain('Sulphites');
    // A pizza is labelled as such and shows the allergens of its components.
    expect(rows[1].textContent).toContain('management.products.kindPizza');
    expect(rows[1].textContent).not.toContain('Dough, Ham');
    expect(rows[1].textContent).toContain('Gluten, Sulphites');
    // Its details open on the product information page.
    const details = rows[1].querySelector<HTMLAnchorElement>('a[href*="catalogue"]');
    expect(details?.getAttribute('href')).toBe('/management/catalogue?id=z1');
  });

  it('should filter the predefined pizzas', () => {
    flushList();

    page.filterForm.controls.kind.setValue('pizza');
    page.search();

    const request = httpMock.expectOne(isListRequest);
    expect(request.request.params.get('isPredefinedPizza')).toBe('true');
    request.flush([MARGHERITA]);
  });

  it('should ask for the components instead of a price when a pizza category is chosen', () => {
    flushList();

    page.form.controls.categoryCode.setValue('c2');
    fixture.detectChanges();

    expect(page.pizzaMode()).toBe(true);
    expect(element().querySelector('#product-price')).toBeNull();
    // A pizza's allergens come from its components.
    expect(element().querySelector('form.card')?.textContent).not.toContain('Sulphites');
    expect(element().querySelector('#product-production-mode')).toBeNull();
    expect(element().textContent).toContain('Dough');

    page.form.controls.categoryCode.setValue('c1');
    fixture.detectChanges();

    expect(page.pizzaMode()).toBe(false);
    expect(element().querySelector('#product-production-mode')).not.toBeNull();
  });

  it('should check the components of each type before creating a pizza', () => {
    flushList();

    page.form.patchValue({ name: 'Ham only', description: 'Just ham', categoryCode: 'c2' });
    page.togglePizzaComponent('p1', true);
    page.save();

    expect(page.componentsError()).toEqual({
      key: 'management.predefinedPizzas.tooFewComponents',
      params: { type: 'Base', min: 1 }
    });
    httpMock.expectNone('/api/predefined-pizzas');
  });

  it('should create a predefined pizza with its components', () => {
    flushList();

    page.form.patchValue({ name: 'Basic', description: 'Dough and ham', categoryCode: 'c2' });
    page.togglePizzaComponent('d1', true);
    page.togglePizzaComponent('p1', true);
    page.save();

    const request = httpMock.expectOne('/api/predefined-pizzas');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({
      name: 'Basic',
      description: 'Dough and ham',
      categoryCode: 'c2',
      allergenCodes: [],
      components: ['d1', 'p1']
    });
    request.flush({ ...MARGHERITA, id: 'z2', name: 'Basic' });
    flushList();
    flushReferenceData();
  });

  it('should save the details and the changed components of a pizza', () => {
    flushList([MARGHERITA]);

    page.startEdit(MARGHERITA);
    expect(page.pizzaMode()).toBe(true);
    // A pizza can only move to another pizza category.
    expect(page.formCategories().map(category => category.code)).toEqual(['c2']);

    page.form.patchValue({ name: 'Margherita DOP' });
    page.togglePizzaComponent('p1', false);
    page.save();

    const patch = httpMock.expectOne(req => req.method === 'PATCH' && req.url === '/api/products/z1');
    expect(patch.request.body).toEqual({
      name: 'Margherita DOP',
      description: 'Tomato and cheese',
      categoryCode: 'c2'
    });
    patch.flush({ ...MARGHERITA, name: 'Margherita DOP' });

    const put = httpMock.expectOne('/api/predefined-pizzas/z1/default-configuration');
    expect(put.request.method).toBe('PUT');
    put.flush({ predefinedPizzaId: 'z1', name: 'Margherita DOP', components: [] });

    flushList([MARGHERITA]);
    flushReferenceData();
  });

  it('should not offer the pizza categories to an existing product', () => {
    flushList();

    page.startEdit(HAM);

    expect(page.pizzaMode()).toBe(false);
    expect(page.formCategories().map(category => category.code)).toEqual(['c1']);
  });

  it('should explain an empty list', () => {
    flushList([]);

    expect(element().querySelector('table')).toBeNull();
    expect(element().textContent).toContain('management.products.empty');
  });

  it('should require the product to be sellable or a pizza component', () => {
    flushList();

    page.form.patchValue({
      name: 'Water',
      description: 'Still water',
      categoryCode: 'c1',
      isSellable: false,
      isPizzaComponent: false
    });
    page.save();

    expect(page.form.hasError('purpose')).toBe(true);
    httpMock.expectNone('/api/products');
  });

  it('should require a price for a product sold directly', () => {
    flushList();

    page.form.patchValue({ isSellable: true, price: null });

    expect(page.form.controls.price.hasError('required')).toBe(true);

    page.form.patchValue({ isSellable: false });

    expect(page.form.controls.price.valid).toBe(true);
  });

  it('should create a product and refresh the list', () => {
    flushList();
    const success = vi.spyOn(feedback, 'success');

    page.form.patchValue({
      name: 'Water',
      description: 'Still water',
      categoryCode: 'c1',
      isSellable: true,
      price: 1.5
    });
    page.save();

    const request = httpMock.expectOne(req => req.method === 'POST' && req.url === '/api/products');
    expect(request.request.body).toEqual({
      name: 'Water',
      description: 'Still water',
      categoryCode: 'c1',
      allergenCodes: [],
      isSellable: true,
      sellingInformation: { price: 1.5, stockUnitsConsumed: null },
      pizzaComponentTypeCode: null,
      productionMode: null,
      measurementUnit: 'UNIT',
      recipe: null
    });
    request.flush({ ...HAM, name: 'Water' });

    expect(success).toHaveBeenCalledWith('management.products.created', { name: 'Water' });
    flushList();
    flushReferenceData();
  });

  it('should not send the stock quantity when editing a stock-controlled product', () => {
    flushList();

    page.startEdit(HAM);
    page.save();

    const request = httpMock.expectOne(req => req.method === 'PATCH' && req.url === '/api/products/p1');
    expect('stockInformation' in request.request.body).toBe(false);
    expect(request.request.body.pizzaComponentTypeCode).toBe('t1');
    request.flush(HAM);
    flushList();
    flushReferenceData();
  });

  it('should send the stock units per sale of a sellable stock-controlled product', () => {
    flushList();

    page.form.patchValue({
      name: 'Cola',
      description: 'Can',
      categoryCode: 'c1',
      isSellable: true,
      price: 2,
      stockControlled: true,
      stockUnits: 24
    });
    fixture.detectChanges();

    // The measure is chosen in the initial stock field.
    const unitSelect = element().querySelector<HTMLSelectElement>('.input-group .unit-select');
    expect(unitSelect).not.toBeNull();
    unitSelect!.value = 'ML';
    unitSelect!.dispatchEvent(new Event('change'));
    expect(page.form.controls.measurementUnit.value).toBe('ML');
    page.save();

    // Required: planning needs the stock consumed per unit sold.
    expect(page.form.controls.stockUnitsPerSale.hasError('required')).toBe(true);

    page.form.controls.stockUnitsPerSale.setValue(1);
    page.save();

    const request = httpMock.expectOne(req => req.method === 'POST' && req.url === '/api/products');
    expect(request.request.body.sellingInformation).toEqual({ price: 2, stockUnitsConsumed: 1 });
    expect(request.request.body.stockInformation).toEqual({ stockUnits: 24 });
    expect(request.request.body.measurementUnit).toBe('ML');
    request.flush({ ...HAM, name: 'Cola' });
    flushList();
    flushReferenceData();
  });

  it('should send the recipe of an internally produced product', () => {
    flushList();

    page.form.patchValue({
      name: 'Dough',
      description: 'House dough',
      categoryCode: 'c1',
      isSellable: false,
      isPizzaComponent: true,
      pizzaComponentTypeCode: 't1',
      productionMode: 'INTERNAL'
    });
    page.addRecipeItem();
    page.save();

    // A row without a product is not sent.
    expect(page.recipeErrorKey()).toBe('management.products.recipe.productRequired');

    page.setRecipeProduct(0, 'p1');
    page.setRecipeQuantity(0, '3');
    page.save();

    const request = httpMock.expectOne(req => req.method === 'POST' && req.url === '/api/products');
    expect(request.request.body.productionMode).toBe('INTERNAL');
    expect(request.request.body.recipe).toEqual({ items: [{ productId: 'p1', quantity: 3 }] });
    request.flush({ ...HAM, name: 'Dough' });
    flushList();
    flushReferenceData();
  });

  it('should not send a recipe for a purchased product', () => {
    flushList();

    page.form.patchValue({
      name: 'Flour',
      description: 'Type 00',
      categoryCode: 'c1',
      isSellable: false,
      isPizzaComponent: true,
      pizzaComponentTypeCode: 't1',
      productionMode: 'PURCHASED'
    });
    page.addRecipeItem();
    page.save();

    const request = httpMock.expectOne(req => req.method === 'POST' && req.url === '/api/products');
    expect(request.request.body.productionMode).toBe('PURCHASED');
    expect(request.request.body.recipe).toBeNull();
    request.flush({ ...HAM, name: 'Flour' });
    flushList();
    flushReferenceData();
  });

  function chooseFile(file: File): void {
    const input = document.createElement('input');
    Object.defineProperty(input, 'files', { value: [file] });
    page.chooseImage(input);
  }

  // Only sellable products have a picture.
  const SELLABLE_HAM: Product = {
    ...HAM,
    isSellable: true,
    sellingInformation: { price: 2, stockUnitsConsumed: 1 }
  };

  it('should upload the chosen image after saving the product', () => {
    flushList();

    page.startEdit(SELLABLE_HAM);
    chooseFile(new File(['png'], 'ham.png', { type: 'image/png' }));
    expect(page.imagePreview()).toBe('blob:preview');
    page.save();

    httpMock.expectOne(req => req.method === 'PATCH' && req.url === '/api/products/p1').flush(SELLABLE_HAM);

    const upload = httpMock.expectOne(req => req.method === 'PUT' && req.url === '/api/products/p1/image');
    expect(upload.request.body instanceof FormData).toBe(true);
    expect((upload.request.body as FormData).get('image')).toBeInstanceOf(File);
    upload.flush({ productId: 'p1', imageUrl: '/api/catalogue/products/p1/image?v=2' });

    flushList();
    flushReferenceData();
  });

  it('should remove the current image when asked', () => {
    flushList();

    page.startEdit({ ...SELLABLE_HAM, imageUrl: '/api/catalogue/products/p1/image?v=1' });
    page.removeImage();
    page.save();

    httpMock.expectOne(req => req.method === 'PATCH' && req.url === '/api/products/p1').flush(SELLABLE_HAM);
    httpMock.expectOne(req => req.method === 'DELETE' && req.url === '/api/products/p1/image').flush(null);

    flushList();
    flushReferenceData();
  });

  it('should only offer a picture for sellable products', () => {
    flushList();

    page.startEdit(SELLABLE_HAM);
    expect(page.imageAllowed()).toBe(true);

    page.startEdit(HAM);
    expect(page.imageAllowed()).toBe(false);

    page.form.controls.isSellable.setValue(true);
    expect(page.imageAllowed()).toBe(true);
  });

  it('should not send a picture for a product that is not sellable', () => {
    flushList();

    page.startEdit(SELLABLE_HAM);
    chooseFile(new File(['png'], 'ham.png', { type: 'image/png' }));
    page.save();

    httpMock.expectOne(req => req.method === 'PATCH' && req.url === '/api/products/p1').flush(HAM);
    httpMock.expectNone(req => req.url === '/api/products/p1/image');

    flushList();
    flushReferenceData();
  });

  it('should refuse files that are not images or are too large', () => {
    flushList();

    chooseFile(new File(['%PDF'], 'menu.pdf', { type: 'application/pdf' }));
    expect(page.imageErrorKey()).toBe('management.products.image.invalidType');
    expect(page.imagePreview()).toBeNull();

    chooseFile(new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'big.png', { type: 'image/png' }));
    expect(page.imageErrorKey()).toBe('management.products.image.tooLarge');
  });

  it('should keep the product saved when its image cannot be uploaded', () => {
    const error = vi.spyOn(feedback, 'error');
    flushList();

    page.startEdit(SELLABLE_HAM);
    chooseFile(new File(['png'], 'ham.png', { type: 'image/png' }));
    page.save();

    httpMock.expectOne(req => req.method === 'PATCH' && req.url === '/api/products/p1').flush(SELLABLE_HAM);
    httpMock
      .expectOne(req => req.method === 'PUT' && req.url === '/api/products/p1/image')
      .flush({ message: 'Too large' }, { status: 400, statusText: 'Bad Request' });

    expect(error).toHaveBeenCalledWith('management.products.image.saveFailed', { name: 'Ham' });
    flushList();
    flushReferenceData();
  });

  it('should ask for the stock consumed per pizza size when stock control starts for a component', () => {
    const mozzarella: Product = {
      ...HAM,
      id: 'm1',
      name: 'Mozzarella',
      isSellable: true,
      sellingInformation: { price: 1.5, stockUnitsConsumed: null },
      stockInformation: null,
      componentSizeConfigurations: [
        { pizzaSizeCode: 's1', price: 1, stockUnitsConsumed: null },
        { pizzaSizeCode: 's2', price: 1.5, stockUnitsConsumed: null }
      ]
    };
    flushList([mozzarella]);

    page.startEdit(mozzarella);
    expect(page.sizesNeedingStock()).toEqual([]);

    page.form.patchValue({ stockControlled: true, stockUnits: 50, stockUnitsPerSale: 1 });
    fixture.detectChanges();

    expect(page.sizesNeedingStock().map(size => size.name)).toEqual(['Small', 'Medium']);
    expect(element().querySelector('#size-stock-s1')).not.toBeNull();

    // Every size needs its consumption before saving.
    page.setSizeStockUnits('s1', '1');
    page.save();
    expect(page.sizeStockErrorKey()).toBe('management.products.sizeStock.required');
    httpMock.expectNone(req => req.method === 'PATCH');

    page.setSizeStockUnits('s2', '2');
    page.save();

    const request = httpMock.expectOne(req => req.method === 'PATCH' && req.url === '/api/products/m1');
    expect(request.request.body.stockInformation).toEqual({ stockUnits: 50 });
    expect(request.request.body.sellingInformation).toEqual({ price: 1.5, stockUnitsConsumed: 1 });
    expect(request.request.body.componentSizeStockUnits).toEqual([
      { pizzaSizeCode: 's1', stockUnitsConsumed: 1 },
      { pizzaSizeCode: 's2', stockUnitsConsumed: 2 }
    ]);
    request.flush(mozzarella);
    flushList();
    flushReferenceData();
  });

  it('should show the measure of each recipe ingredient once it is chosen', () => {
    flushList();

    page.form.patchValue({
      isPizzaComponent: true,
      pizzaComponentTypeCode: 't2',
      productionMode: 'INTERNAL'
    });
    page.addRecipeItem();
    fixture.detectChanges();

    const row = () => element().querySelector('.recipe-row')!;
    expect(row().querySelector('.unit')).toBeNull();

    const select = row().querySelector<HTMLSelectElement>('#recipe-product-0')!;
    expect(Array.from(select.options).map(option => option.textContent?.trim()))
      .toContain('Dough (management.measurementUnits.short.UNIT)');

    select.value = 'd1';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(page.recipeItems()[0].productId).toBe('d1');
    expect(row().querySelector('.unit')?.textContent).toContain('management.measurementUnits.short.UNIT');
  });

  it('should only offer a recipe to internally produced pizza components', () => {
    flushList();

    page.form.patchValue({
      isSellable: true,
      isPizzaComponent: false,
      productionMode: 'INTERNAL'
    });
    fixture.detectChanges();

    expect(page.showsRecipe()).toBe(false);
    expect(element().querySelector('.recipe')).toBeNull();
    expect(element().textContent).toContain('management.products.recipe.componentsOnly');

    page.form.patchValue({ isPizzaComponent: true, pizzaComponentTypeCode: 't1' });
    fixture.detectChanges();

    expect(page.showsRecipe()).toBe(true);
    expect(element().querySelector('.recipe')).not.toBeNull();
  });

  it('should only offer pizza components as recipe ingredients', () => {
    flushList();

    const ids = page.recipeOptions().map(product => product.id);

    expect(ids).toContain('d1');
    expect(ids).not.toContain('z1');
    expect(page.recipeOptions().every(product => product.pizzaComponentTypeCode !== null)).toBe(true);
  });

  it('should keep a component with size configurations valid while its component option is locked', () => {
    flushList();

    page.startEdit({
      ...HAM,
      componentSizeConfigurations: [{ pizzaSizeCode: 's1', price: 1, stockUnitsConsumed: 40 }]
    });

    expect(page.form.controls.isPizzaComponent.disabled).toBe(true);
    expect(page.form.hasError('purpose')).toBe(false);
    expect(page.form.valid).toBe(true);
  });
});
