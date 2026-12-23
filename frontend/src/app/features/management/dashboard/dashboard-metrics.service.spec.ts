import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';

import { DashboardMetricsService } from './dashboard-metrics.service';

// The dashboard figures come from the APIs the management pages already use.
describe('DashboardMetricsService', () => {
  let service: DashboardMetricsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(DashboardMetricsService);
    http = TestBed.inject(HttpTestingController);
  });

  it('reads the orders of the last 30 days, today included', async () => {
    const result = firstValueFrom(service.recentOrders(new Date(2026, 11, 15, 18, 30)));
    const request = http.expectOne(req => req.url === '/api/orders');

    expect(request.request.params.get('from')).toBe(new Date(2026, 10, 16).toISOString());
    expect(request.request.params.get('limit')).toBe('500');
    request.flush([{}, {}, {}]);

    expect((await result).length).toBe(3);
  });

  it('counts the pizzas waiting or being prepared', async () => {
    const result = firstValueFrom(service.pizzasToPrepare());
    const request = http.expectOne(req => req.url === '/api/preparation-queue/items');

    expect(request.request.params.get('status')).toBe('PENDING,IN_PROGRESS');
    request.flush({ items: [{}, {}], lastSequence: 2 });

    expect(await result).toBe(2);
  });

  it('reads every active stock-controlled product, page by page', async () => {
    const result = firstValueFrom(service.stockLevels());
    const entry = (stockUnits: number) => ({ productId: 'p', productName: 'P', categoryCode: 'c', pizzaComponentTypeCode: null, active: true, stockUnits });

    http.expectOne(req => req.url === '/api/stock' && req.params.get('skip') === '0')
      .flush(Array.from({ length: 100 }, () => entry(5)));
    http.expectOne(req => req.url === '/api/stock' && req.params.get('skip') === '100')
      .flush([entry(0), entry(3)]);

    expect((await result).length).toBe(102);
  });


  it('counts the invitations still pending', async () => {
    const result = firstValueFrom(service.pendingInvitations());

    http.expectOne('/api/invitations').flush({ success: true, data: [{ status: 'pending' }, { status: 'used' }, { status: 'pending' }] });

    expect(await result).toBe(2);
  });
});
