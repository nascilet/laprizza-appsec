import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';

const TRANSLOCO = TranslocoTestingModule.forRoot({
  langs: { en: {} },
  translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }
});

import { FeedbackService } from '../../../../core/feedback/feedback.service';
import { KitchenConfigurations } from './kitchen-configurations-page';

const CONTENT = {
  version: 1,
  units: 'meters',
  coordinateSystem: {},
  dimensions: { width: 12, depth: 8, height: 3 },
  assemblyLine: { flowEquipmentIds: [], supportingEquipmentIds: [] },
  equipment: []
};

const CONFIGURATIONS = [
  { code: 'k1', name: 'Main', isActive: true, content: CONTENT, createdAt: '2026-11-01', updatedAt: '2026-11-01' },
  { code: 'k2', name: 'Summer', isActive: false, content: CONTENT, createdAt: '2026-11-02', updatedAt: '2026-11-02' }
];

describe('KitchenConfigurations', () => {
  let fixture: ComponentFixture<KitchenConfigurations>;
  let page: KitchenConfigurations;
  let httpMock: HttpTestingController;

  const element = () => fixture.nativeElement as HTMLElement;

  function flushList(configurations: unknown[] = CONFIGURATIONS): void {
    httpMock
      .expectOne(req => req.method === 'GET' && req.url === '/api/kitchen-configurations')
      .flush(configurations);
    fixture.detectChanges();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [KitchenConfigurations, TRANSLOCO],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])]
    });

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(KitchenConfigurations);
    page = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => httpMock.verify());

  it('should list the configurations and mark the active one', () => {
    flushList();

    const rows = element().querySelectorAll('tbody tr');
    expect(rows.length).toBe(2);
    expect(page.active()?.code).toBe('k1');
  });

  it('should not delete the active configuration', async () => {
    flushList();

    await page.delete(CONFIGURATIONS[0] as never);

    httpMock.expectNone(req => req.method === 'DELETE');
  });

  it('should warn when no configuration is active', () => {
    flushList([{ ...CONFIGURATIONS[1] }]);

    expect(element().textContent).toContain('management.kitchenConfig.noActive');
  });

  it('should confirm the activation and open the kitchen viewer with it', () => {
    flushList();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const success = vi.spyOn(TestBed.inject(FeedbackService), 'success');

    page.activate(CONFIGURATIONS[1] as never);
    httpMock
      .expectOne(req => req.method === 'PATCH' && req.url === '/api/kitchen-configurations/k2/activate')
      .flush({});

    expect(success).toHaveBeenCalledWith('management.kitchenConfig.activated', { name: 'Summer' });
    expect(navigate).toHaveBeenCalledWith('/management/kitchen');
  });

  it('should reject invalid JSON before contacting the back end', () => {
    flushList();

    page.startCreate();
    page.editorName.set('Broken');
    page.editorContent.set('{ not json');
    page.save();

    httpMock.expectNone(req => req.method === 'POST');
    expect(page.editorError()?.key).toBe('management.kitchenConfig.errors.syntax');
  });

  it('should list the problems reported by the back end', () => {
    flushList();

    page.startCreate();
    page.editorName.set('Invalid');
    page.save();

    httpMock
      .expectOne(req => req.method === 'POST' && req.url === '/api/kitchen-configurations')
      .flush(
        { message: 'Invalid', details: ['equipment[0].id is duplicated'] },
        { status: 400, statusText: 'Bad Request' }
      );

    expect(page.editorError()).toEqual({
      key: 'management.kitchenConfig.errors.rejected',
      problems: ['equipment[0].id is duplicated']
    });
  });
});
