
import { Routes } from '@angular/router';

import { CustomerLayout } from './layout/customer-layout/customer-layout';
import { ManagementLayout } from './layout/management-layout/management-layout';

import { Home } from './features/home/pages/home/home';

import { authGuard } from './core/auth/auth.guard';
import { managementGuard } from './core/auth/management.guard';
import { customerAccessGuard } from './core/auth/customer-access.guard';
import { permissionGuard } from './core/auth/permission.guard';

import { AccessDenied } from './features/auth/access-denied/access-denied';
import { ActivateAccount } from './features/auth/activate-account/activate-account';

export const routes: Routes = [
  {
    path: '',
    component: CustomerLayout,
    children: [
      {
        path: '',
        component: Home,
        pathMatch: 'full'
      },
      {
        // WEB08: "Order now": the products to order by category, and the
        // pizza studio to personalize a pizza (AA08: guests and customers).
        path: 'order',
        canActivate: [permissionGuard('SUBMIT_OWN_ORDER')],
        data: { titleKey: 'nav.orderNow' },
        loadComponent: () =>
          import('./features/ordering/pages/order-page/order-page')
            .then(m => m.OrderPage)
      },
      {
        // The former address of the pizza studio, now part of the order page.
        path: 'create',
        redirectTo: 'order',
        pathMatch: 'full'
      },
      {
        // WEB08: review, quote and submit the order draft.
        path: 'cart',
        canActivate: [permissionGuard('SUBMIT_OWN_ORDER')],
        data: { titleKey: 'nav.shoppingCart' },
        loadComponent: () =>
          import('./features/ordering/pages/order-cart/order-cart')
            .then(m => m.OrderCart)
      },
      {
        // WEB08: acknowledgement of a submitted order. Access is decided by the
        // back end: the owner's session, a guest's order token, or staff (AA08).
        path: 'orders/:orderId',
        loadComponent: () =>
          import('./features/ordering/pages/order-acknowledgement/order-acknowledgement')
            .then(m => m.OrderAcknowledgement)
      },
      {
        path: 'promotions',
        data: { titleKey: 'nav.promotions' },
        loadComponent: () =>
          import('./features/coming-soon/coming-soon-page')
            .then(m => m.ComingSoonPage)
      },
      {
        path: 'login',
        loadComponent: () =>
          import('./features/auth/login/login')
            .then(m => m.Login)
      },
      {
        path: 'register',
        loadComponent: () =>
          import('./features/auth/register/register')
            .then(m => m.Register)
      },
      {
        // GDP01 / GDP02: public privacy notice (Table 1: Guests included).
        path: 'privacy',
        loadComponent: () =>
          import('./features/privacy-notice/privacy-notice-page/privacy-notice-page')
            .then(m => m.PrivacyNoticePage)
      },
      {
        path: 'access-denied',
        component: AccessDenied
      },
      {
        path: 'activate-account',
        component: ActivateAccount
      },
      {
        path: 'forgot-password',
        loadComponent: () =>
          import('./features/auth/forgot-password/forgot-password')
            .then(m => m.ForgotPassword)
      },
      {
        path: 'reset-password',
        loadComponent: () =>
          import('./features/auth/reset-password/reset-password')
            .then(m => m.ResetPassword)
      },
      {
        path: 'account',
        canActivate: [authGuard],
        canActivateChild: [customerAccessGuard],
        loadChildren: () =>
          import('./features/account/account.routes')
            .then(m => m.ACCOUNT_ROUTES)
      }
    ]
  },
  {
    path: 'management',
    component: ManagementLayout,
    // Runs on every navigation inside /management, so role changes take
    // effect before the next protected page is shown (WEB03, AA03).
    canActivateChild: [managementGuard],
    loadChildren: () =>
      import('./features/management/management.routes')
        .then(m => m.MANAGEMENT_ROUTES)
  },
  {
    path: '**',
    redirectTo: ''
  }
];
