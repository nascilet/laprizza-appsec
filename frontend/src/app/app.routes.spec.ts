import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Route, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';

import { routes } from './app.routes';
import { authGuard } from './core/auth/auth.guard';
import { customerAccessGuard } from './core/auth/customer-access.guard';
import { managementGuard } from './core/auth/management.guard';
import { MANAGEMENT_ROUTES } from './features/management/management.routes';
import { CustomerLayout } from './layout/customer-layout/customer-layout';
import { ManagementLayout } from './layout/management-layout/management-layout';

const top = (path: string): Route => {
  const route = routes.find(r => r.path === path);
  if (!route) throw new Error(`No route ${path}`);
  return route;
};

const child = (parent: Route, path: string): Route | undefined =>
  parent.children?.find(r => r.path === path);

// WEB01: one SPA for every role, with shared layouts, lazy-loaded features and
// guarded areas.
describe('Application routes', () => {
  describe('structure', () => {
    it('serves the public and customer pages inside the customer layout', () => {
      const shell = top('');

      expect(shell.component).toBe(CustomerLayout);
      for (const path of ['', 'login', 'register', 'privacy', 'access-denied', 'activate-account', 'account']) {
        expect(child(shell, path), path).toBeDefined();
      }
    });

    it('serves every management page inside the management layout, behind the management guard', () => {
      const management = top('management');

      expect(management.component).toBe(ManagementLayout);
      expect(management.canActivateChild).toContain(managementGuard);
      expect(management.loadChildren).toBeTypeOf('function');
    });

    it('protects the customer account area with authentication and the Customer role', () => {
      const account = child(top(''), 'account')!;

      expect(account.canActivate).toContain(authGuard);
      expect(account.canActivateChild).toContain(customerAccessGuard);
    });

    it('lazy-loads the feature pages instead of bundling them at start-up', () => {
      const lazy = ['login', 'register', 'privacy', 'forgot-password', 'reset-password'];

      for (const path of lazy) {
        expect(child(top(''), path)?.loadComponent, path).toBeTypeOf('function');
      }

      const lazyManagement = MANAGEMENT_ROUTES.filter(r => r.path !== '' && r.redirectTo === undefined);
      expect(lazyManagement.length).toBeGreaterThan(0);
      for (const route of lazyManagement) {
        expect(route.loadComponent ?? route.loadChildren, route.path).toBeTypeOf('function');
      }
    });

    it('integrates the 3D viewer and the AI pages as management routes of the same SPA', () => {
      const paths = MANAGEMENT_ROUTES.map(r => r.path);

      for (const path of ['kitchen', 'kitchen-config', 'forecasts', 'suppliers', 'planning']) {
        expect(paths, path).toContain(path);
      }
    });

    it('sends unknown addresses back to the start page', () => {
      const fallback = routes[routes.length - 1];

      expect(fallback.path).toBe('**');
      expect(fallback.redirectTo).toBe('');
    });

    it('resolves every lazy-loaded page', async () => {
      const loaders = [
        ...(top('').children ?? []),
        ...MANAGEMENT_ROUTES,
      ].filter(route => route.loadComponent);

      for (const route of loaders) {
        const component = await (route.loadComponent as () => Promise<unknown>)();
        expect(component, route.path).toBeTruthy();
      }
    });
  });

  describe('client-side navigation', () => {
    @Component({ template: '' })
    class Blank {}

    beforeEach(() => {
      TestBed.configureTestingModule({
        imports: [
          TranslocoTestingModule.forRoot({
            langs: { en: {} },
            translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
          }),
        ],
        providers: [
          provideHttpClient(),
          provideHttpClientTesting(),
          provideRouter([
            { path: 'login', component: Blank },
            ...routes.filter(r => r.path === 'management' || r.path === '**'),
          ]),
        ],
      });
    });

    it('redirects an unknown address without reloading the page', async () => {
      const harness = await RouterTestingHarness.create();

      await harness.navigateByUrl('/no-such-page');

      expect(TestBed.inject(Router).url).toBe('/');
    });

    it('sends a visitor without a session who types a management address to the login page', async () => {
      const harness = await RouterTestingHarness.create();
      const http = TestBed.inject(HttpTestingController);

      const navigation = harness.navigateByUrl('/management/stock');

      // The guard runs once the lazy-loaded management routes are resolved.
      let pending = http.match('/api/users/me');
      for (let i = 0; i < 200 && pending.length === 0; i++) {
        await new Promise(resolve => setTimeout(resolve, 10));
        pending = http.match('/api/users/me');
      }
      expect(pending).toHaveLength(1);
      pending[0].flush({}, { status: 401, statusText: 'Unauthorized' });
      await navigation;

      expect(TestBed.inject(Router).url).toBe('/login?returnUrl=%2Fmanagement%2Fstock');
    });
  });
});
