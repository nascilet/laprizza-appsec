import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';

import { FeedbackService } from '../../../../core/feedback/feedback.service';
import { CategoriesPage } from './categories-page';

const PIZZAS = { code: 'c1', name: 'Pizzas', description: '', forPredefinedPizzas: true };
const BEVERAGES = { code: 'c2', name: 'Beverages', description: '', forPredefinedPizzas: false };

describe('CategoriesPage', () => {
  let fixture: ComponentFixture<CategoriesPage>;
  let page: CategoriesPage;
  let httpMock: HttpTestingController;

  const element = () => fixture.nativeElement as HTMLElement;

  function flushList(categories = [PIZZAS, BEVERAGES]): void {
    httpMock
      .expectOne(req => req.method === 'GET' && req.url === '/api/product-categories')
      .flush({ count: categories.length, categories });
    fixture.detectChanges();
  }

  beforeEach(() => {
    // jsdom has no layout: editing scrolls the form into view.
    Element.prototype.scrollIntoView = vi.fn();

    TestBed.configureTestingModule({
      imports: [
        CategoriesPage,
        TranslocoTestingModule.forRoot({
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }
        })
      ],
      providers: [provideHttpClient(), provideHttpClientTesting()]
    });

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(CategoriesPage);
    page = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should mark the categories for predefined pizzas in the list', () => {
    flushList();

    const rows = element().querySelectorAll('tbody tr');
    expect(rows[0].textContent).toContain('management.categories.pizzaBadge');
    expect(rows[1].textContent).not.toContain('management.categories.pizzaBadge');
  });

  it('should create a category for predefined pizzas', () => {
    flushList();

    page.form.patchValue({ name: 'Especiais', description: '', forPredefinedPizzas: true });
    page.save();

    const request = httpMock.expectOne(req => req.method === 'POST');
    expect(request.request.body).toEqual({
      name: 'Especiais',
      description: '',
      forPredefinedPizzas: true
    });
    request.flush({ code: 'c3', name: 'Especiais', description: '', forPredefinedPizzas: true });
    flushList();
  });

  it('should explain that a pizza category with pizzas cannot be unmarked', () => {
    const error = vi.spyOn(TestBed.inject(FeedbackService), 'error');
    flushList();

    page.startEdit(PIZZAS);
    expect(page.editForm.controls.forPredefinedPizzas.value).toBe(true);

    page.editForm.controls.forPredefinedPizzas.setValue(false);
    page.saveEdit();

    httpMock
      .expectOne(req => req.method === 'PATCH' && req.url === '/api/product-categories/c1')
      .flush({ message: 'in use' }, { status: 409, statusText: 'Conflict' });

    expect(page.editErrorKey()).toBe('management.categories.pizzaCategoryInUse');
    expect(error).not.toHaveBeenCalled();
  });

  it('should edit a category in its own row, without the code, and keep the new-category form empty', () => {
    flushList();

    page.startEdit(PIZZAS);
    fixture.detectChanges();

    const row = element().querySelector('tr.editing-row') as HTMLElement;
    expect(row).not.toBeNull();
    expect((row.querySelector('input[type="text"]') as HTMLInputElement).value).toBe(PIZZAS.name);
    expect(page.form.getRawValue().name).toBe('');
    expect(element().querySelector('code')).toBeNull();

    page.editForm.controls.name.setValue('Pizzas clássicas');
    page.saveEdit();

    const request = httpMock.expectOne(req => req.method === 'PATCH' && req.url === '/api/product-categories/c1');
    expect(request.request.body.name).toBe('Pizzas clássicas');
    request.flush({ ...PIZZAS, name: 'Pizzas clássicas' });

    expect(page.editing()).toBeNull();
    flushList();
  });
});
