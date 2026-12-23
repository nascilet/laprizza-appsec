import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map } from 'rxjs';

import { AuthService } from './auth.service';
import { can, type Permission } from './permissions';

/**
 * AA08: opens a route only to the holders of a permission of the operational
 * matrix. The session is checked first, so a guest permission (e.g. ordering)
 * works without signing in, and role changes apply on the next navigation.
 * A guest asked to sign in goes to the login page; a signed-in user without
 * the permission sees the access-denied page. The back end enforces the same
 * matrix on every request.
 */
export function permissionGuard(permission: Permission): CanActivateFn {
  return (_route, state) => {
    const auth = inject(AuthService);
    const router = inject(Router);

    return auth.checkSession().pipe(
      map(authenticated => {
        const roles = authenticated ? auth.user()?.roles ?? [] : [];

        if (can(roles, permission)) {
          return true;
        }

        return authenticated
          ? router.createUrlTree(['/access-denied'])
          : router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
      })
    );
  };
}
