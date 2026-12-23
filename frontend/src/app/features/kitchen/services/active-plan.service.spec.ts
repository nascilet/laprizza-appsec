import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ActivePlanService } from './active-plan.service';

describe('ActivePlanService', () => {
  let service: ActivePlanService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(ActivePlanService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('reads the kitchen revision of each Active plan', async () => {
    const result = firstValueFrom(service.loadActive());
    http.expectOne({ method: 'GET', url: '/api/preparation-plans/active' }).flush([{
      id: 'PLAN-1',
      status: 'ACTIVE',
      kitchenConfiguration: { code: 'main-kitchen', revision: 3 },
      result: { operations: [] },
    }]);

    await expect(result).resolves.toEqual([
      { planId: 'PLAN-1', kitchenConfiguration: { code: 'main-kitchen', revision: 3 } },
    ]);
  });

  it('retains HTTP errors for the caller to display', async () => {
    const result = firstValueFrom(service.loadActive());
    http.expectOne('/api/preparation-plans/active').flush(null, { status: 403, statusText: 'Forbidden' });

    await expect(result).rejects.toMatchObject({ status: 403 });
  });
});
