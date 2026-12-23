import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';

import { ConfirmService } from '../../../../core/feedback/confirm.service';
import { FeedbackService } from '../../../../core/feedback/feedback.service';
import { CategoriesPage } from './categories-page';

const DRINKS = { code: 'c2', name: 'Drinks', description: '', forPredefinedPizzas: false };

// WEB05 (with WEB04): validation, empty results, refresh after saving,
// confirmation and clear errors on the product categories page.
describe('CategoriesPage - management behaviour', () => {
  let fixture: ComponentFixture<CategoriesPage>;
  let page: CategoriesPage;
  let http: HttpTestingController;
  let feedback: FeedbackService;
  let confirm: ReturnType<typeof vi.fn>;

  const el = () => fixture.nativeElement as HTMLElement;
  const listRequest = () =>
    http.expectOne(r => r.method === 'GET' && r.url === '/api/product-categories');

  function flushList(categories: unknown[] = [DRINKS]): void {
    listRequest().flush({ count: categories.length, categories });
    fixture.detectChanges();
  }

  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
    confirm = vi.fn(async () => true);

    TestBed.configureTestingModule({
      imports: [
        CategoriesPage,
        TranslocoTestingModule.forRoot({
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ConfirmService, useValue: { confirm } },
      ],
    });

    http = TestBed.inject(HttpTestingController);
    feedback = TestBed.inject(FeedbackService);
    fixture = TestBed.createComponent(CategoriesPage);
    page = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  it('shows a loading indicator while the categories are obtained', () => {
    expect(el().querySelector('app-loading-indicator')).not.toBeNull();
    flushList();
    expect(el().querySelector('app-loading-indicator')).toBeNull();
  });

  it('explains an empty list and offers to create the first category', () => {
    flushList([]);

    expect(el().textContent).toContain('management.categories.emptyTitle');
    expect(el().querySelector('table')).toBeNull();
  });

  it('explains a search without results and lets the user clear it', () => {
    flushList();

    page.searchForm.setValue({ name: 'zzz' });
    page.load();
    const search = listRequest();
    expect(search.request.params.get('name')).toBe('zzz');
    search.flush({ count: 0, categories: [] });
    fixture.detectChanges();

    expect(el().textContent).toContain('management.common.noResults');

    page.clearSearch();
    const all = listRequest();
    expect(all.request.params.has('name')).toBe(false);
    all.flush({ count: 1, categories: [DRINKS] });
    fixture.detectChanges();
    expect(el().textContent).toContain('Drinks');
  });

  it('identifies the invalid field and does not call the back end', () => {
    flushList();

    page.form.setValue({ name: ' ', description: '', forPredefinedPizzas: false });
    page.save();
    fixture.detectChanges();

    http.expectNone(r => r.method === 'POST');
    expect(el().querySelector('#category-name')?.getAttribute('aria-invalid')).toBe('true');
  });

  it('confirms the creation and refreshes the list with the saved state', () => {
    flushList();
    const success = vi.spyOn(feedback, 'success');

    page.form.setValue({ name: 'Sides', description: '', forPredefinedPizzas: false });
    page.save();

    http.expectOne(r => r.method === 'POST').flush({ code: 'c3', name: 'Sides' });

    expect(success).toHaveBeenCalledWith('management.categories.created', { name: 'Sides' });
    flushList([DRINKS, { code: 'c3', name: 'Sides', description: '', forPredefinedPizzas: false }]);
    expect(el().textContent).toContain('Sides');
  });

  it('keeps the input and explains a repeated name, without presenting it as saved', () => {
    flushList();
    const success = vi.spyOn(feedback, 'success');

    page.form.setValue({ name: 'Drinks', description: 'Cold', forPredefinedPizzas: false });
    page.save();
    http.expectOne(r => r.method === 'POST').flush({ message: 'exists' }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();

    expect(success).not.toHaveBeenCalled();
    expect(el().querySelector('.form-error')?.textContent).toContain('management.categories.nameTaken');
    expect(page.form.getRawValue().description).toBe('Cold');
  });

  it('prevents a second submission while saving', () => {
    flushList();

    page.form.setValue({ name: 'Sides', description: '', forPredefinedPizzas: false });
    page.save();
    page.save();

    expect(http.match(r => r.method === 'POST')).toHaveLength(1);
  });

  it('asks for confirmation before deleting and does nothing when cancelled', async () => {
    flushList();
    confirm.mockResolvedValueOnce(false);

    await page.delete(DRINKS);

    expect(confirm).toHaveBeenCalled();
    http.expectNone(r => r.method === 'DELETE');
  });

  it('deletes after confirmation and refreshes the list', async () => {
    flushList();

    await page.delete(DRINKS);
    http.expectOne(r => r.method === 'DELETE' && r.url === '/api/product-categories/c2').flush(null);

    flushList([]);
    expect(el().textContent).toContain('management.categories.emptyTitle');
  });

  it('explains a category in use and reloads the real state', async () => {
    flushList();
    const error = vi.spyOn(feedback, 'error');

    await page.delete(DRINKS);
    http.expectOne(r => r.method === 'DELETE').flush({ message: 'in use' }, { status: 409, statusText: 'Conflict' });

    expect(error).toHaveBeenCalledWith('management.categories.inUse', { name: 'Drinks' });
    flushList();
  });

  it('shows a retry action when the list cannot be loaded', () => {
    listRequest().error(new ProgressEvent('error'));
    fixture.detectChanges();

    const state = el().querySelector('[role="alert"]');
    expect(state).not.toBeNull();

    (state?.querySelector('button') as HTMLButtonElement).click();
    flushList();
    expect(el().textContent).toContain('Drinks');
  });
});
