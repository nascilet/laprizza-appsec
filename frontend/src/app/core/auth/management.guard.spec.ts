import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  provideRouter,
  Router,
  RouterStateSnapshot,
  UrlTree,
} from '@angular/router';
import { firstValueFrom, isObservable, of } from 'rxjs';
import { describe, it, expect } from 'vitest';

import { AuthService } from './auth.service';
import { managementGuard } from './management.guard';
import type { ManagementPage } from './role-access';

async function runGuard(
  roles: string[] | null,
  page?: ManagementPage,
) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: AuthService,
        useValue: {
          checkSession: () => of(roles !== null),
          user: () => (roles === null ? null : { roles }),
        },
      },
    ],
  });

  const router = TestBed.inject(Router);

  const route = {
    data: page ? { managementPage: page } : {},
  } as unknown as ActivatedRouteSnapshot;

  const result = TestBed.runInInjectionContext(() =>
    managementGuard(route, { url: `/management/${page ?? ''}` } as RouterStateSnapshot),
  );

  const resolved = isObservable(result) ? await firstValueFrom(result) : await result;

  return { result: resolved, router };
}

function urlOf(router: Router, result: unknown): string {
  expect(result).toBeInstanceOf(UrlTree);
  return router.serializeUrl(result as UrlTree);
}

describe('managementGuard', () => {
  it('redirects unauthenticated users to login with the return URL', async () => {
    const { result, router } = await runGuard(null, 'stock');

    expect(urlOf(router, result)).toBe('/login?returnUrl=%2Fmanagement%2Fstock');
  });

  it('denies users without a management role', async () => {
    const { result, router } = await runGuard(['Customer']);

    expect(urlOf(router, result)).toBe('/access-denied');
  });

  it('allows any management role on the dashboard', async () => {
    for (const role of ['Manager', 'Staff', 'Administrator']) {
      expect((await runGuard([role])).result).toBe(true);
    }
  });

  // VIS01 / Table 1: the kitchen viewer is for the Manager and Restaurant Staff.
  it('allows the Manager and Staff in the kitchen viewer', async () => {
    expect((await runGuard(['Manager'], 'kitchen')).result).toBe(true);
    expect((await runGuard(['Staff'], 'kitchen')).result).toBe(true);
  });

  it('denies the Administrator in the kitchen viewer', async () => {
    const { result, router } = await runGuard(['Administrator'], 'kitchen');

    expect(urlOf(router, result)).toBe('/access-denied');
  });

  it('applies the page roles even when typed in the URL (WEB03)', async () => {
    const { result, router } = await runGuard(['Staff'], 'stock');

    expect(urlOf(router, result)).toBe('/access-denied');
    expect((await runGuard(['Administrator'], 'users')).result).toBe(true);
  });

  it('grants the pages of every role a user holds', async () => {
    expect((await runGuard(['Administrator', 'Manager'], 'stock')).result).toBe(true);
    expect((await runGuard(['Administrator', 'Manager'], 'users')).result).toBe(true);
  });
});
