import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { KitchenConfigService } from './kitchen-config.service';

describe('KitchenConfigService', () => {
  let service: KitchenConfigService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(KitchenConfigService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('unwraps the active configuration and keeps its revision', async () => {
    const content = { id: 'main-kitchen' };
    const result = firstValueFrom(service.loadActive());
    http.expectOne({ method: 'GET', url: '/api/kitchen-configurations/active' })
      .flush({ code: 'main-kitchen', revision: 3, content });

    await expect(result).resolves.toEqual({ code: 'main-kitchen', revision: 3, layout: content });
  });

  it('maps a missing active configuration to the empty state', async () => {
    const result = firstValueFrom(service.loadActive());
    http.expectOne('/api/kitchen-configurations/active').flush(null, { status: 404, statusText: 'Not Found' });

    await expect(result).resolves.toBeNull();
  });

  it('retains HTTP errors for the caller to display', async () => {
    const result = firstValueFrom(service.loadActive());
    http.expectOne('/api/kitchen-configurations/active').flush(null, { status: 403, statusText: 'Forbidden' });

    await expect(result).rejects.toMatchObject({ status: 403 });
  });

  it('loads the revision a plan was calculated with (WEB10)', async () => {
    const content = { id: 'main-kitchen' };
    const result = firstValueFrom(service.loadRevision('main-kitchen', 2));
    http.expectOne({ method: 'GET', url: '/api/kitchen-configurations/main-kitchen/revisions/2' })
      .flush({ code: 'main-kitchen', revision: 2, content });

    await expect(result).resolves.toEqual({ code: 'main-kitchen', revision: 2, layout: content });
  });

  it('maps a revision that no longer exists to null (WEB10)', async () => {
    const result = firstValueFrom(service.loadRevision('main-kitchen', 9));
    http.expectOne('/api/kitchen-configurations/main-kitchen/revisions/9')
      .flush(null, { status: 404, statusText: 'Not Found' });

    await expect(result).resolves.toBeNull();
  });

  // WEB11: a plan made for another revision is shown as stale.
  it('reads the code and revision of the active configuration', async () => {
    const result = firstValueFrom(service.loadActiveRevision());
    http.expectOne('/api/kitchen-configurations/active').flush({ code: 'laprizza-kitchen-conf-a', revision: 3, content: {} });

    await expect(result).resolves.toEqual({ code: 'laprizza-kitchen-conf-a', revision: 3 });
  });

  it('has no active revision without an active configuration', async () => {
    const result = firstValueFrom(service.loadActiveRevision());
    http.expectOne('/api/kitchen-configurations/active').flush(null, { status: 404, statusText: 'Not Found' });

    await expect(result).resolves.toBeNull();
  });
});
