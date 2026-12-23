import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  provideRouter,
  Router,
  RouterStateSnapshot,
  UrlTree,
} from '@angular/router';
import { firstValueFrom, isObservable, of } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { AuthService } from './auth.service';
import { customerAccessGuard } from './customer-access.guard';

async function runGuard(roles: string[] | null, url: string) {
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
  const result = TestBed.runInInjectionContext(() =>
    customerAccessGuard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot),
  );
  const resolved = isObservable(result) ? await firstValueFrom(result) : await result;

  return { result: resolved, router };
}

function urlOf(router: Router, result: unknown): string {
  expect(result).toBeInstanceOf(UrlTree);
  return router.serializeUrl(result as UrlTree);
}

describe('customerAccessGuard', () => {
  it('lets customers into the account area', async () => {
    const { result } = await runGuard(['Customer'], '/account/overview');

    expect(result).toBe(true);
  });

  it('denies the account area to staff without the Customer role', async () => {
    const { result, router } = await runGuard(['Manager'], '/account/overview');

    expect(urlOf(router, result)).toBe('/access-denied');
  });

  it('sends staff without the Customer role back to the management settings after Google linking', async () => {
    const { result, router } = await runGuard(['Staff'], '/account/security?success=google_linked');

    expect(urlOf(router, result)).toBe('/management/settings?success=google_linked');
  });

  it('recognises the Google linking result after /account/security redirects to "My details"', async () => {
    const { result, router } = await runGuard(['Manager'], '/account/personal-information?error=google_already_linked');

    expect(urlOf(router, result)).toBe('/management/settings?error=google_already_linked');
  });

  it('denies staff an account page that is not a Google linking result', async () => {
    const { result, router } = await runGuard(['Manager'], '/account/personal-information');

    expect(urlOf(router, result)).toBe('/access-denied');
  });

  it('keeps denying users without any role', async () => {
    const { result, router } = await runGuard([], '/account/security?success=google_linked');

    expect(urlOf(router, result)).toBe('/access-denied');
  });
});
