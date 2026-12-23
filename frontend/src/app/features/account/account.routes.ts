import { Routes } from '@angular/router';

export const ACCOUNT_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./account-page/account-page').then(
        (m) => m.AccountPage
      ),
    children: [
      {
        // Like take-away sites, the account opens on "My details".
        path: '',
        pathMatch: 'full',
        redirectTo: 'personal-information',
      },
      {
        // Former pages, now part of "My details". /account/security is also
        // where the back end sends the result of linking Google (AA02); the
        // query parameters go along with the redirect.
        path: 'overview',
        redirectTo: 'personal-information',
      },
      {
        path: 'security',
        redirectTo: 'personal-information',
      },
      {
        path: 'privacy-consents',
        redirectTo: 'personal-information',
      },
      {
        path: 'personal-information',
        loadComponent: () =>
          import('./pages/personal-information/personal-information').then(
            (m) => m.PersonalInformation
          ),
      },
      {
        path: 'dietary-restrictions',
        loadComponent: () =>
          import('./pages/dietary-restrictions/dietary-restrictions').then(
            (m) => m.DietaryRestrictions
          ),
      },
      {
        path: 'addresses',
        loadComponent: () =>
          import('./pages/addresses/addresses').then(
            (m) => m.Addresses
          ),
      },
      {
        path: 'orders',
        loadComponent: () =>
          import('./pages/my-orders/my-orders').then(
            (m) => m.MyOrders
          ),
      },
      {
        // SYS04 - Pasta partilhada. The page takes the look of the customer
        // area here (and of the management portal there).
        path: 'shared-resources',
        data: { area: 'account' },
        loadComponent: () =>
          import('../shared-resources/pages/shared-resources-page/shared-resources-page')
            .then(m => m.SharedResourcesPage)
      },
    ],
  },
];
