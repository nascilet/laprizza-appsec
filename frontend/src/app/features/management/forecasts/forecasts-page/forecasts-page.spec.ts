import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { NgForm } from '@angular/forms';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';

import { ForecastsPage } from './forecasts-page';

const TRANSLOCO = TranslocoTestingModule.forRoot({
  langs: { en: {} },
  translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }
});

const FORECAST = { id: 'f1', name: 'Weekend', startDate: '2026-12-01', endDate: '2026-12-02', version: 1, entries: [] };
const RUN = {
  id: 'run1',
  forecastName: 'Weekend',
  forecastVersion: 1,
  referenceDate: '2026-12-01',
  status: 'COMPLETED',
  inputs: {
    forecast: FORECAST,
    bom: { version: 'bom1' },
    stockSnapshot: { items: [{ productId: 'flour', stockUnits: 20 }] }
  },
  result: {
    days: [{
      date: '2026-12-02',
      requests: [],
      withdrawals: [{ itemId: 'flour', quantity: 20 }],
      shortages: [{ itemId: 'flour', quantity: 30 }],
      delivered: [],
      remainingStock: [{ itemId: 'flour', quantity: 0 }]
    }],
    shortages: [{ itemId: 'flour', date: '2026-12-02', quantity: 30 }],
    shortageDiagnostics: [{ itemId: 'flour', date: '2026-12-02', quantity: 30, reason: 'LATE_DELIVERY' }],
    purchaseProposals: [],
    simulation: true
  }
};

describe('ForecastsPage', () => {
  let fixture: ComponentFixture<ForecastsPage>;
  let page: ForecastsPage;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [ForecastsPage, TRANSLOCO],
      providers: [provideHttpClient(), provideHttpClientTesting()]
    });

    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ForecastsPage);
    page = fixture.componentInstance;
    fixture.detectChanges();
    http.expectOne('/api/consumption-forecasts').flush({ forecasts: [{ ...FORECAST, entryCount: 0 }] });
    http.expectOne('/api/products?limit=100').flush([]);
    http.expectOne('/api/pizza-sizes').flush({ pizzaSizes: [] });
    http.expectOne('/api/supplier-scenarios').flush({ scenarios: [] });
    http.expectOne('/api/planning-executions').flush({ executions: [] });
    http.expectOne('/api/suppliers').flush({ count: 1, suppliers: [{ id: 'sup-a', name: 'Fresh Market' }, { id: 'sup-b', name: null }] });
  });

  afterEach(() => http.verify());

  it('requires a saved forecast to execute', () => {
    page.execute();
    http.expectNone(request => request.method === 'POST');
  });

  it('executes the saved forecast with its confirmed scenario and ignores duplicate submissions', () => {
    page.forecastId = 'f1';
    page.supplierScenarioId = 's1';
    page.referenceDate = '2026-12-01';

    page.execute();
    page.execute();
    const request = http.expectOne('/api/consumption-forecasts/f1/executions');
    expect(request.request.body).toEqual({ supplierScenarioId: 's1', referenceDate: '2026-12-01' });
    request.flush(RUN);
    http.expectOne('/api/planning-executions').flush({ executions: [RUN] });
    expect(page.running()).toBe(false);
    expect(page.history().map(run => run.id)).toEqual(['run1']);
  });

  it('consults a stored run and derives daily quantities from the Prolog response', () => {
    page.view('run1');
    http.expectOne('/api/planning-executions/run1').flush(RUN);
    fixture.detectChanges();
    expect(page.dailyPlan()[0].items).toEqual([
      { id: 'flour', opening: 20, delivered: 0, required: 50, shortage: 30, remaining: 0 }
    ]);
    expect(fixture.nativeElement.textContent).toContain('flour');
    expect(page.selected()?.result?.shortageDiagnostics[0].reason).toBe('LATE_DELIVERY');
  });

  it('shows progress while refreshing the history and the time of the last refresh', () => {
    page.refreshHistory();
    page.refreshHistory();
    expect(page.refreshingHistory()).toBe(true);
    http.expectOne('/api/planning-executions').flush({ executions: [RUN] });
    expect(page.refreshingHistory()).toBe(false);
    expect(page.historyRefreshedAt()).toBeInstanceOf(Date);
    expect(page.history().map(run => run.id)).toEqual(['run1']);
  });

  it('shows supplier names in the purchase plan, or the identifier when there is no name', () => {
    expect(page.supplierName('sup-a')).toBe('Fresh Market');
    expect(page.supplierName('sup-b')).toBe('sup-b');
    expect(page.supplierName('unknown')).toBe('unknown');
  });

  it('loads a forecast for editing and includes its version on save', () => {
    page.edit('f1');
    http.expectOne('/api/consumption-forecasts/f1').flush(FORECAST);
    page.save({ valid: true } as NgForm, page.draft!);
    const request = http.expectOne('/api/consumption-forecasts/f1');
    expect(request.request.method).toBe('PUT');
    expect(request.request.body.version).toBe(1);
    request.flush({ ...FORECAST, version: 2 });
    http.expectOne('/api/consumption-forecasts').flush({ forecasts: [] });
  });
});
