import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { PendingPizzaService } from './pending-pizza.service';

describe('PendingPizzaService', () => {
  let service: PendingPizzaService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(PendingPizzaService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('reads only the pending pizzas of the preparation queue', async () => {
    const result = firstValueFrom(service.loadPending());
    const request = http.expectOne(req => req.url === '/api/preparation-queue/items');

    expect(request.request.method).toBe('GET');
    expect(request.request.params.get('status')).toBe('PENDING');

    request.flush({
      items: [{
        id: 'ORD-000123-02',
        orderId: 'ord_abc',
        orderNumber: 'ORD-000123',
        acceptanceSequence: 42,
        status: 'PENDING',
        pizza: { name: 'Margherita', sizeName: 'Medium', components: [] },
      }],
      lastSequence: 42,
    });

    await expect(result).resolves.toEqual([{
      workItemId: 'ORD-000123-02',
      orderNumber: 'ORD-000123',
      name: 'Margherita',
      sizeName: 'Medium',
      acceptanceSequence: 42,
    }]);
  });

  it('passes HTTP errors to the feed', async () => {
    const result = firstValueFrom(service.loadPending());
    http.expectOne(req => req.url === '/api/preparation-queue/items')
      .flush(null, { status: 503, statusText: 'Service Unavailable' });

    await expect(result).rejects.toMatchObject({ status: 503 });
  });
});
