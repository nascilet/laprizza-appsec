import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';

import { ConfirmService } from '../../../../core/feedback/confirm.service';
import { FeedbackService } from '../../../../core/feedback/feedback.service';
import { PizzaSizesPage } from './pizza-sizes-page';

const SIZES = [
  { code: '1', name: 'Medium' },
  { code: '2', name: 'Small' }
];

describe('PizzaSizesPage', () => {
  let fixture: ComponentFixture<PizzaSizesPage>;
  let page: PizzaSizesPage;
  let httpMock: HttpTestingController;
  let feedback: FeedbackService;
  let confirmation: ConfirmService;

  const element = () => fixture.nativeElement as HTMLElement;

  function flushList(sizes = SIZES): void {
    httpMock
      .expectOne(req => req.method === 'GET' && req.url === '/api/pizza-sizes')
      .flush({ count: sizes.length, pizzaSizes: sizes });
    fixture.detectChanges();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [
        PizzaSizesPage,
        TranslocoTestingModule.forRoot({
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }
        })
      ],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])]
    });

    httpMock = TestBed.inject(HttpTestingController);
    feedback = TestBed.inject(FeedbackService);
    confirmation = TestBed.inject(ConfirmService);

    fixture = TestBed.createComponent(PizzaSizesPage);
    page = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should show the loaded pizza sizes', () => {
    flushList();

    const rows = element().querySelectorAll('tbody tr');
    expect(rows.length).toBe(2);
    expect(rows[0].textContent).toContain('Medium');
  });

  it('should explain an empty list', () => {
    flushList([]);

    expect(element().querySelector('table')).toBeNull();
    expect(element().textContent).toContain('management.pizzaSizes.empty');
  });

  it('should offer a retry when the list cannot be loaded', () => {
    httpMock.expectOne('/api/pizza-sizes').flush(null, { status: 0, statusText: 'Unknown Error' });
    fixture.detectChanges();

    expect(page.loadErrorKey()).toBe('feedback.errors.network');

    page.load();
    flushList();

    expect(page.loadErrorKey()).toBe('');
    expect(page.sizes().length).toBe(2);
  });

  it('should not submit an invalid name', () => {
    flushList();

    page.createForm.setValue({ name: '   ' });
    page.create();

    httpMock.expectNone('/api/pizza-sizes');
    expect(page.createForm.controls.name.hasError('blank')).toBe(true);
  });

  it('should create a size, confirm it and refresh the list', () => {
    flushList();
    const success = vi.spyOn(feedback, 'success');

    page.createForm.setValue({ name: 'Family' });
    page.create();
    expect(page.creating()).toBe(true);

    // A second click while saving does not send another request.
    page.create();

    httpMock
      .expectOne(req => req.method === 'POST')
      .flush({ code: '3', name: 'Family' });

    expect(success).toHaveBeenCalledWith('management.pizzaSizes.created', { name: 'Family' });
    expect(page.createForm.controls.name.value).toBe('');
    flushList([...SIZES, { code: '3', name: 'Family' }]);
    expect(page.sizes().length).toBe(3);
  });

  it('should keep the typed name and explain a duplicate name', () => {
    flushList();

    page.createForm.setValue({ name: 'medium' });
    page.create();

    httpMock
      .expectOne(req => req.method === 'POST')
      .flush({ message: 'duplicate' }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();

    expect(page.createErrorKey()).toBe('management.pizzaSizes.nameTaken');
    expect(page.createForm.controls.name.value).toBe('medium');
    expect(page.creating()).toBe(false);
  });

  it('should not delete when the confirmation is cancelled', async () => {
    flushList();

    const deletion = page.delete(SIZES[0]);
    confirmation.answer(false);
    await deletion;

    httpMock.expectNone(req => req.method === 'DELETE');
  });

  it('should explain that a size in use cannot be deleted', async () => {
    flushList();
    const error = vi.spyOn(feedback, 'error');

    const deletion = page.delete(SIZES[0]);
    confirmation.answer(true);
    await deletion;

    httpMock
      .expectOne(req => req.method === 'DELETE' && req.url === '/api/pizza-sizes/1')
      .flush({ message: 'in use' }, { status: 409, statusText: 'Conflict' });

    expect(error).toHaveBeenCalledWith('management.pizzaSizes.inUse', { name: 'Medium' });
    expect(page.deletingId()).toBeNull();
  });

  it('should rename a size and refresh the list', () => {
    flushList();

    page.startRename(SIZES[1]);
    page.renameForm.setValue({ name: 'Large' });
    page.rename(SIZES[1]);

    const request = httpMock.expectOne(req => req.method === 'PATCH');
    expect(request.request.url).toBe('/api/pizza-sizes/2');
    request.flush({ code: '2', name: 'Large' });

    expect(page.editingId()).toBeNull();
    flushList();
  });

  it('should list the sizes by name only, without the code or the components', () => {
    flushList();

    expect(element().querySelector('code')).toBeNull();
    expect(element().querySelectorAll('thead th').length).toBe(2);
  });

});
