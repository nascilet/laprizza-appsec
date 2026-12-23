import { TestBed } from '@angular/core/testing';
import { Router, UrlTree, provideRouter, type ActivatedRouteSnapshot, type RouterStateSnapshot } from '@angular/router';
import { firstValueFrom, isObservable, of, type Observable } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { AuthService } from './auth.service';
import { permissionGuard } from './permission.guard';
import type { Permission } from './permissions';

function run(permission: Permission, roles: string[] | null): Promise<boolean | UrlTree> {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: AuthService,
        useValue: {
          checkSession: () => of(roles !== null),
          user: () => (roles === null ? null : { roles })
        }
      }
    ]
  });

  const result = TestBed.runInInjectionContext(() =>
    permissionGuard(permission)({} as ActivatedRouteSnapshot, { url: '/create' } as RouterStateSnapshot)
  );

  return isObservable(result)
    ? firstValueFrom(result as Observable<boolean | UrlTree>)
    : Promise.resolve(result as boolean | UrlTree);
}

const path = (result: boolean | UrlTree) =>
  typeof result === 'boolean' ? result : TestBed.inject(Router).serializeUrl(result);

// AA08 - routes opened by a permission of the operational matrix.
describe('permissionGuard', () => {
  it('should let guests and customers reach the ordering pages', async () => {
    expect(await run('SUBMIT_OWN_ORDER', null)).toBe(true);
    expect(await run('SUBMIT_OWN_ORDER', ['Customer'])).toBe(true);
  });

  it('should send signed-in users without the permission to access denied', async () => {
    expect(path(await run('SUBMIT_OWN_ORDER', ['Manager']))).toBe('/access-denied');
    expect(path(await run('MANAGE_PREPARATION_PLANS', ['Administrator']))).toBe('/access-denied');
  });

  it('should ask guests to sign in for internal pages', async () => {
    expect(path(await run('VIEW_ORDERS_AND_QUEUE', null))).toBe('/login?returnUrl=%2Fcreate');
  });

  it('should open internal pages to their holders', async () => {
    expect(await run('VIEW_ORDERS_AND_QUEUE', ['Staff'])).toBe(true);
  });
});
