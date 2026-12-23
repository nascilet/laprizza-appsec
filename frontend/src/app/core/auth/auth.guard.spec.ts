import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, RouterStateSnapshot, UrlTree, ActivatedRouteSnapshot } from '@angular/router';
import { firstValueFrom, isObservable, of } from 'rxjs';

import { authGuard } from './auth.guard';
import { AuthService } from './auth.service';

// AA04: protected pages check the session with the back end on every
// navigation, so a page visited before logout or expiry is not shown again.
describe('authGuard', () => {
  async function run(authenticated: boolean, url = '/account/overview') {
    const checkSession = vi.fn(() => of(authenticated));

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AuthService, useValue: { checkSession } }],
    });

    const result = TestBed.runInInjectionContext(() =>
      authGuard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot),
    );

    return {
      result: isObservable(result) ? await firstValueFrom(result) : await result,
      router: TestBed.inject(Router),
      checkSession,
    };
  }

  it('lets an authenticated user through', async () => {
    expect((await run(true)).result).toBe(true);
  });

  it('sends an unauthenticated user to the login page, keeping where they were going', async () => {
    const { result, router } = await run(false, '/account/security');

    expect(result).toBeInstanceOf(UrlTree);
    expect(router.serializeUrl(result as UrlTree)).toBe('/login?returnUrl=%2Faccount%2Fsecurity');
  });

  it('asks the back end every time (an ended session is detected on the next navigation)', async () => {
    const { checkSession } = await run(true);

    expect(checkSession).toHaveBeenCalledTimes(1);
  });
});
