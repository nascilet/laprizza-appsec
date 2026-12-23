import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NgForm } from '@angular/forms';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';

import { ConfirmService } from '../../../../core/feedback/confirm.service';
import { PlanningPage } from './planning-page';

const TRANSLOCO = TranslocoTestingModule.forRoot({
  langs: { en: {} },
  translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }
});

const product = (id: string, extra: object = {}) => ({
  id, name: id, active: true, isSellable: false, defaultPizzaConfiguration: null, componentSizeConfigurations: [], ...extra
});

const PRODUCTS = [
  product('dough', { componentSizeConfigurations: [{ pizzaSizeCode: 'm' }, { pizzaSizeCode: 'l' }] }),
  product('cheese', { componentSizeConfigurations: [{ pizzaSizeCode: 'm' }] }),
  product('margherita', { isSellable: true, defaultPizzaConfiguration: { components: ['dough', 'cheese'] } }),
  product('water', { isSellable: true })
];

const CALCULATION = {
  id: 'c1',
  mode: 'OPERATIONAL',
  simulated: false,
  orders: [{ orderId: 'T-1', items: [{ productId: 'margherita', pizzaSizeCode: 'm', quantity: 2 }] }],
  status: 'COMPLETED',
  error: null,
  needsReplenishment: false,
  consumptionConfirmedAt: null,
  startedAt: '2026-11-21T10:00:00Z',
  inputs: {
    source: 'ACTUAL',
    stockSnapshot: { capturedAt: '2026-11-21T10:00:00Z', items: [] },
    bom: { version: 'abcdef1234567890', capturedAt: '2026-11-21T10:00:00Z' }
  },
  result: {
    calculation: { id: 'c1', type: 'BOM', executedAt: '2026-11-21T10:00:00Z', simulation: false },
    orders: [],
    items: [{ itemId: 'dough', name: 'Dough', required: 6, available: 4, withdrawn: 4, produced: 2, remaining: 0, replenishment: 0 }],
    warnings: []
  },
  consumption: null
};

describe('PlanningPage (AI01)', () => {
  let fixture: ComponentFixture<PlanningPage>;
  let page: PlanningPage;
  let http: HttpTestingController;
  let confirmAnswer: boolean;

  beforeEach(() => {
    confirmAnswer = true;
    TestBed.configureTestingModule({
      imports: [PlanningPage, TRANSLOCO],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ConfirmService, useValue: { confirm: async () => confirmAnswer } }
      ]
    });

    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PlanningPage);
    page = fixture.componentInstance;
    fixture.detectChanges();

    http.expectOne(req => req.url === '/api/products').flush(PRODUCTS);
    http.expectOne('/api/pizza-sizes').flush({ pizzaSizes: [{ code: 'm', name: 'Medium' }, { code: 'l', name: 'Large' }] });
    http.expectOne('/api/bom-calculations').flush({ calculations: [] });
    http.expectOne('/api/bom-calculations/demo-scenarios').flush({
      scenarios: [{ id: 'bom-pizzeria', name: 'Pizzeria', description: 'Demo', orderIds: ['order-lunch', 'order-dinner'] }]
    });
  });

  afterEach(() => http.verify());

  it('offers only predefined pizzas, with the sizes configured for every component', () => {
    expect(page.pizzas().map(pizza => pizza.id)).toEqual(['margherita']);
    expect(page.availableSizes('margherita').map(size => size.code)).toEqual(['m']);
  });

  it('sends the composed orders on the catalogue and shows the result', () => {
    page.mode = 'SIMULATION';
    page.orders = [{ orderId: ' T-1 ', items: [{ productId: 'margherita', pizzaSizeCode: 'm', quantity: 2 }] },
                   { orderId: '', items: [{ productId: 'margherita', pizzaSizeCode: 'm', quantity: 1 }] }];

    page.calculate({ valid: true } as NgForm);
    page.calculate({ valid: true } as NgForm);

    const request = http.expectOne(req => req.method === 'POST' && req.url === '/api/bom-calculations');
    expect(request.request.body).toEqual({
      mode: 'SIMULATION',
      orders: [
        { orderId: 'T-1', items: [{ productId: 'margherita', pizzaSizeCode: 'm', quantity: 2 }] },
        { items: [{ productId: 'margherita', pizzaSizeCode: 'm', quantity: 1 }] }
      ]
    });
    request.flush(CALCULATION);
    http.expectOne('/api/bom-calculations').flush({ calculations: [] });

    fixture.detectChanges();
    expect(page.shown()?.calculation?.id).toBe('c1');
    expect(page.canConfirm(page.shown()!.calculation)).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('Dough');
  });

  it('sends only the order numbers of actual orders: their pizzas come from the orders', () => {
    page.mode = 'OPERATIONAL';
    page.orders = [{ orderId: ' ORD-000123 ', items: [{ productId: 'margherita', pizzaSizeCode: 'm', quantity: 2 }] }];

    page.calculate({ valid: true } as NgForm);

    const request = http.expectOne(req => req.method === 'POST' && req.url === '/api/bom-calculations');
    expect(request.request.body).toEqual({ mode: 'OPERATIONAL', orders: [{ orderId: 'ORD-000123' }] });
  });

  it('asks for the order number of actual orders and hides their pizza lines', async () => {
    const pizzaSelect = () => fixture.nativeElement.querySelector('#pizza-0-0');

    page.mode = 'OPERATIONAL';
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(pizzaSelect()).toBeNull();

    page.mode = 'SIMULATION';
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(pizzaSelect()).not.toBeNull();
  });

  it('requires the identifier of actual orders, but not of simulated ones', async () => {
    const input = () => fixture.nativeElement.querySelector('#order-id-0') as HTMLInputElement;

    page.mode = 'OPERATIONAL';
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(input().required).toBe(true);

    page.mode = 'SIMULATION';
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(input().required).toBe(false);
  });

  it('explains the problems reported by the planning service', () => {
    page.orders[0].items[0] = { productId: 'margherita', pizzaSizeCode: 'm', quantity: 1 };
    page.calculate({ valid: true } as NgForm);

    http.expectOne(req => req.method === 'POST' && req.url === '/api/bom-calculations').flush(
      { code: 'MISSING_INFORMATION', message: 'Invalid', problems: [{ code: 'CYCLIC_RECIPE', message: 'Cyclic recipes: a, b.' }] },
      { status: 422, statusText: 'Unprocessable' }
    );
    http.expectOne('/api/bom-calculations').flush({ calculations: [] });

    expect(page.errorKey()).toBe('management.planning.errors.missingInformation');
    expect(page.problems()).toEqual(['Cyclic recipes: a, b.']);
  });

  it('runs a demonstration scenario with the selected orders', () => {
    page.selectScenario('bom-pizzeria');
    page.toggleOrder('order-lunch', false);

    page.calculateScenario();

    const request = http.expectOne('/api/planning/calculations/bom');
    expect(request.request.body).toEqual({ scenarioId: 'bom-pizzeria', orderIds: ['order-dinner'] });
    request.flush(CALCULATION.result);
    expect(page.shown()?.calculation).toBeNull();
  });

  it('confirms the consumption only after the Manager agrees', async () => {
    page.shown.set({ result: CALCULATION.result as never, calculation: CALCULATION as never });

    confirmAnswer = false;
    await page.confirmConsumption(CALCULATION as never);
    http.expectNone('/api/bom-calculations/c1/consumption');

    confirmAnswer = true;
    await page.confirmConsumption(CALCULATION as never);
    http.expectOne('/api/bom-calculations/c1/consumption').flush({
      ...CALCULATION, consumption: { confirmedAt: '2026-11-21T10:05:00Z', withdrawals: [] }
    });
    http.expectOne('/api/bom-calculations').flush({ calculations: [] });

    expect(page.shown()?.calculation?.consumption).not.toBeNull();
    expect(page.canConfirm(page.shown()!.calculation)).toBe(false);
  });

  it('never offers confirmation for simulations or calculations with shortages', () => {
    expect(page.canConfirm({ ...CALCULATION, mode: 'SIMULATION' } as never)).toBe(false);
    expect(page.canConfirm({ ...CALCULATION, needsReplenishment: true } as never)).toBe(false);
  });
});
