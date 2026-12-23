
import { inject } from '@angular/core';

import {
  CanActivateFn,
  Router
} from '@angular/router';

import { map } from 'rxjs';

import { AuthService } from './auth.service';

import {
  canAccessManagementPage,
  hasManagementAccess,
  type ManagementPage
} from './role-access';

export const managementGuard: CanActivateFn = (
  route,
  state
) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  return auth.checkSession().pipe(
    map(authenticated => {
      if (!authenticated) {
        return router.createUrlTree(
          ['/login'],
          {
            queryParams: {
              returnUrl: state.url
            }
          }
        );
      }

      const roles = auth.user()?.roles ?? [];

      if (!hasManagementAccess(roles)) {
        return router.createUrlTree(
          ['/access-denied']
        );
      }

      const page = route.data['managementPage'] as
        ManagementPage | undefined;

      if (
        page &&
        !canAccessManagementPage(roles, page)
      ) {
        return router.createUrlTree(
          ['/access-denied']
        );
      }

      return true;
    })
  );
};
