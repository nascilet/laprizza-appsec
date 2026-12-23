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

import { ConfirmService } from '../../../../core/feedback/confirm.service';
import { FeedbackService } from '../../../../core/feedback/feedback.service';
import { AllergensPage } from './allergens-page';

describe('AllergensPage', () => {
  let fixture: ComponentFixture<AllergensPage>;
  let page: AllergensPage;
  let httpMock: HttpTestingController;

  const element = () => fixture.nativeElement as HTMLElement;

  function flushList(allergens = [{ code: 'a1', name: 'Gluten' }]): void {
    httpMock
      .expectOne(req => req.method === 'GET' && req.url === '/api/allergens')
      .flush({ count: allergens.length, allergens });
    fixture.detectChanges();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [AllergensPage, TRANSLOCO],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])]
    });

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AllergensPage);
    page = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => httpMock.verify());

  it('should list the allergens', () => {
    flushList();

    expect(element().querySelector('tbody tr')?.textContent).toContain('Gluten');
  });

  it('should explain an empty list', () => {
    flushList([]);

    expect(element().querySelector('table')).toBeNull();
    expect(element().textContent).toContain('management.allergens.empty');
  });

  it('should not send an empty name', () => {
    flushList();

    page.create();

    httpMock.expectNone(req => req.method === 'POST');
    expect(page.createForm.controls.name.touched).toBe(true);
  });

  it('should create an allergen and refresh the list', () => {
    flushList();
    const success = vi.spyOn(TestBed.inject(FeedbackService), 'success');

    page.createForm.setValue({ name: ' Soy ' });
    page.create();

    const request = httpMock.expectOne(req => req.method === 'POST' && req.url === '/api/allergens');
    expect(request.request.body).toEqual({ name: 'Soy' });
    request.flush({ code: 'a2', name: 'Soy' });

    expect(success).toHaveBeenCalledWith('management.allergens.created', { name: 'Soy' });
    flushList([{ code: 'a1', name: 'Gluten' }, { code: 'a2', name: 'Soy' }]);
    expect(element().querySelectorAll('tbody tr').length).toBe(2);
  });

  it('should explain that an allergen in use cannot be deleted', async () => {
    flushList();
    vi.spyOn(TestBed.inject(ConfirmService), 'confirm').mockResolvedValue(true);
    const error = vi.spyOn(TestBed.inject(FeedbackService), 'error');

    await page.delete({ code: 'a1', name: 'Gluten' });

    httpMock
      .expectOne(req => req.method === 'DELETE' && req.url === '/api/allergens/a1')
      .flush({ message: 'in use' }, { status: 409, statusText: 'Conflict' });

    expect(error).toHaveBeenCalledWith('management.allergens.inUse', { name: 'Gluten' });
  });
});
