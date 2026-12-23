import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map } from 'rxjs';

import { AuthService } from './auth.service';
import { hasManagementAccess } from './role-access';

/**
 * Allows only authenticated users with the Customer role
 * to access the personal account area.
 */
export const customerAccessGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  return auth.checkSession().pipe(
    map(authenticated => {
      if (!authenticated) {
        return router.createUrlTree(['/login'], {
          queryParams: { returnUrl: state.url }
        });
      }

      const roles = auth.user()?.roles ?? [];

      const isCustomer = roles.some(
        role => role.trim().toLowerCase() === 'customer'
      );

      if (!isCustomer) {
        // Staff without the Customer role keep their settings in the
        // management portal: the Google linking result (sent back by the
        // back end to /account/security, which redirects to "My details")
        // is shown there.
        const target = router.parseUrl(state.url);
        const googleResult = 'success' in target.queryParams || 'error' in target.queryParams;

        if (hasManagementAccess(roles) && googleResult) {
          return router.createUrlTree(['/management/settings'], {
            queryParams: target.queryParams
          });
        }

        return router.createUrlTree(['/access-denied']);
      }

      return true;
    })
  );
};
