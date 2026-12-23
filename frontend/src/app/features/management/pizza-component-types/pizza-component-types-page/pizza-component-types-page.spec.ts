import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';

import { ConfirmService } from '../../../../core/feedback/confirm.service';
import { FeedbackService } from '../../../../core/feedback/feedback.service';
import { PizzaComponentTypesPage } from './pizza-component-types-page';

const TYPES = [
  { code: 't4', name: 'Topping', assemblyOrder: 4, minComponents: 0, maxComponents: null },
  { code: 't1', name: 'Base Dough', assemblyOrder: 1, minComponents: 1, maxComponents: 1 }
];

describe('PizzaComponentTypesPage', () => {
  let fixture: ComponentFixture<PizzaComponentTypesPage>;
  let page: PizzaComponentTypesPage;
  let httpMock: HttpTestingController;

  const element = () => fixture.nativeElement as HTMLElement;

  function flushList(types: unknown[] = TYPES): void {
    httpMock
      .expectOne(req => req.method === 'GET' && req.url === '/api/pizza-component-types')
      .flush(types);
    fixture.detectChanges();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [
        PizzaComponentTypesPage,
        TranslocoTestingModule.forRoot({
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }
        })
      ],
      providers: [provideHttpClient(), provideHttpClientTesting()]
    });

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PizzaComponentTypesPage);
    page = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => httpMock.verify());

  it('should list the types in assembly order', () => {
    flushList();

    const rows = element().querySelectorAll('tbody tr');
    expect(rows.length).toBe(2);
    expect(rows[0].textContent).toContain('Base Dough');
    expect(rows[1].textContent).toContain('management.componentTypes.unboundedShort');
  });

  it('should explain an empty list', () => {
    flushList([]);

    expect(element().querySelector('table')).toBeNull();
    expect(element().textContent).toContain('management.componentTypes.empty');
  });

  it('should require a maximum unless the type is unbounded', () => {
    flushList();

    page.form.patchValue({ name: 'Cheese', assemblyOrder: 3, minComponents: 0 });
    page.save();

    httpMock.expectNone(req => req.method === 'POST');
    expect(page.saveErrorKey()).toBe('management.componentTypes.maxRequired');
  });

  it('should reject a maximum lower than the minimum', () => {
    flushList();

    page.form.patchValue({ name: 'Cheese', assemblyOrder: 3, minComponents: 2, maxComponents: 1 });
    page.save();

    httpMock.expectNone(req => req.method === 'POST');
    expect(page.form.hasError('minAboveMax')).toBe(true);
  });

  it('should create an unbounded type with a null maximum', () => {
    flushList();
    const success = vi.spyOn(TestBed.inject(FeedbackService), 'success');

    page.form.patchValue({ name: 'Extra', assemblyOrder: 5, minComponents: 0, maxComponents: 3 });
    page.form.controls.unbounded.setValue(true);
    page.save();

    const request = httpMock.expectOne(req => req.method === 'POST' && req.url === '/api/pizza-component-types');
    expect(request.request.body).toEqual({ name: 'Extra', assemblyOrder: 5, minComponents: 0, maxComponents: null });
    request.flush({ code: 't5', name: 'Extra', assemblyOrder: 5, minComponents: 0, maxComponents: null });

    expect(success).toHaveBeenCalledWith('management.componentTypes.created', { name: 'Extra' });
    flushList();
  });

  it('should explain a duplicated assembly order', () => {
    flushList();

    page.form.patchValue({ name: 'Sauce', assemblyOrder: 1, minComponents: 0, maxComponents: 1 });
    page.save();

    httpMock
      .expectOne(req => req.method === 'POST')
      .flush({ message: 'duplicated' }, { status: 409, statusText: 'Conflict' });

    expect(page.saveErrorKey()).toBe('management.componentTypes.orderTaken');
  });

  it('should explain that a type in use cannot be deleted', async () => {
    flushList();
    vi.spyOn(TestBed.inject(ConfirmService), 'confirm').mockResolvedValue(true);
    const error = vi.spyOn(TestBed.inject(FeedbackService), 'error');

    await page.delete(TYPES[1] as never);

    httpMock
      .expectOne(req => req.method === 'DELETE' && req.url === '/api/pizza-component-types/t1')
      .flush({ message: 'in use' }, { status: 409, statusText: 'Conflict' });

    expect(error).toHaveBeenCalledWith('management.componentTypes.inUse', { name: 'Base Dough' });
  });

  it('should edit a type in its own row, without the code', () => {
    flushList();

    page.startEdit(TYPES[1] as never);
    fixture.detectChanges();

    expect(element().querySelector('tr.editing-row')).not.toBeNull();
    expect(element().querySelector('code')).toBeNull();
    expect(page.form.getRawValue().name).toBe('');
    expect(page.editForm.controls.unbounded.value).toBe(false);

    page.editForm.patchValue({ maxComponents: 2 });
    page.saveEdit();

    const request = httpMock.expectOne(req => req.method === 'PUT' && req.url === '/api/pizza-component-types/t1');
    expect(request.request.body).toEqual({ name: 'Base Dough', assemblyOrder: 1, minComponents: 1, maxComponents: 2 });
    request.flush({ ...TYPES[1], maxComponents: 2 });

    expect(page.editing()).toBeNull();
    flushList();
  });

  it('should keep the row open and explain a duplicated assembly order', () => {
    flushList();

    page.startEdit(TYPES[0] as never);
    page.editForm.patchValue({ assemblyOrder: 1 });
    page.saveEdit();

    httpMock
      .expectOne(req => req.method === 'PUT')
      .flush({ message: 'duplicated' }, { status: 409, statusText: 'Conflict' });

    expect(page.editing()?.code).toBe('t4');
    expect(page.editErrorKey()).toBe('management.componentTypes.orderTaken');
  });
});
