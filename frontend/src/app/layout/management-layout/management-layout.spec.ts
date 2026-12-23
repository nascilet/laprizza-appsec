import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { of, throwError } from 'rxjs';

import { AuthService, AuthUser } from '../../core/auth/auth.service';
import { LanguagePreferenceService } from '../../core/i18n/language-preference.service';
import { ManagementLayout } from './management-layout';

@Component({ template: '<h1>Stock page</h1>' })
class StockStub {}

@Component({ template: '' })
class Blank {}

// WEB02: common layout (brand, primary navigation, main content), language
// switch, current section and keyboard use. WEB03: menu built from the roles.
describe('ManagementLayout', () => {
  let fixture: ComponentFixture<ManagementLayout>;
  let user: ReturnType<typeof signal<AuthUser | null>>;
  let logout: ReturnType<typeof vi.fn>;

  const el = () => fixture.nativeElement as HTMLElement;
  const navText = () => el().querySelector('nav')?.textContent ?? '';
  const links = () => Array.from(el().querySelectorAll<HTMLAnchorElement>('nav a.nav-item'));

  async function render(roles: string[], url = '/management') {
    user = signal<AuthUser | null>({ id: 'u1', name: 'Ana Silva', email: 'ana@example.com', roles });
    logout = vi.fn(() => of(true));

    TestBed.configureTestingModule({
      imports: [
        ManagementLayout,
        TranslocoTestingModule.forRoot({
          langs: { en: {}, pt: {} },
          translocoConfig: { availableLangs: ['en', 'pt'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideRouter([
          { path: 'management', component: Blank },
          { path: 'management/stock', component: StockStub },
          { path: '**', component: Blank },
        ]),
        { provide: AuthService, useValue: { user, logout, loading: () => false } },
      ],
    });

    fixture = TestBed.createComponent(ManagementLayout);
    await TestBed.inject(Router).navigateByUrl(url);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(() => localStorage.clear());

  describe('common layout', () => {
    beforeEach(async () => render(['Manager']));

    it('shows the restaurant logo with a text alternative, linking to the starting page', () => {
      const brand = el().querySelector<HTMLAnchorElement>('a.management-brand');

      expect(brand?.getAttribute('href')).toBe('/management');
      expect(brand?.querySelector('img')?.getAttribute('alt')).toBe('LaPrizza');
      expect(el().querySelector('.breadcrumb')?.textContent).toContain('LaPrizza');
    });

    it('has a labelled primary navigation and a main content area', () => {
      expect(el().querySelector('nav')?.getAttribute('aria-label')).toBe('management.layout.navigation');
      expect(el().querySelector('main#main-content')).not.toBeNull();
      expect(el().querySelector('main router-outlet')).not.toBeNull();
    });

    it('labels the icon-only controls for screen readers', () => {
      for (const selector of ['.menu-toggle', '.profile-more']) {
        expect(el().querySelector(selector)?.getAttribute('aria-label'), selector).toBeTruthy();
      }
    });

    it('uses real buttons for actions, so they work with the keyboard', () => {
      expect(el().querySelector('.menu-toggle')?.tagName).toBe('BUTTON');
      expect(el().querySelector('.profile-more')?.tagName).toBe('BUTTON');
      el().querySelectorAll('.language-switch button').forEach(button =>
        expect(button.getAttribute('type')).toBe('button'));
    });

    it('shows who is signed in', () => {
      expect(el().querySelector('.profile-info')?.textContent).toContain('Ana Silva');
      expect(el().querySelector('.profile-avatar')?.textContent?.trim()).toBe('AS');
    });
  });

  describe('language', () => {
    beforeEach(async () => render(['Manager']));

    it('switches to Portuguese and marks the active language', () => {
      const [pt, en] = Array.from(el().querySelectorAll<HTMLButtonElement>('.language-switch button'));

      expect(en.getAttribute('aria-pressed')).toBe('true');

      pt.click();
      fixture.detectChanges();

      expect(TestBed.inject(LanguagePreferenceService).language()).toBe('pt');
      expect(pt.getAttribute('aria-pressed')).toBe('true');
      expect(en.getAttribute('aria-pressed')).toBe('false');
    });
  });

  describe('navigation by role', () => {
    it('shows the Manager the restaurant management pages but not administration', async () => {
      await render(['Manager']);

      expect(navText()).toContain('management.navigation.stock');
      expect(navText()).toContain('management.navigation.kitchenConfigurations');
      expect(navText()).not.toContain('management.navigation.userAccounts');
    });

    it('shows Restaurant Staff only the catalogue, product information and kitchen viewer', async () => {
      await render(['Staff']);

      expect(navText()).toContain('management.navigation.sellableCatalogue');
      expect(navText()).toContain('management.navigation.kitchenViewer');
      expect(navText()).not.toContain('management.navigation.stock');
      expect(navText()).not.toContain('management.navigation.customers');
    });

    it('shows the Administrator the account pages but not restaurant management', async () => {
      await render(['Administrator']);

      expect(navText()).toContain('management.navigation.userAccounts');
      expect(navText()).not.toContain('management.navigation.products');
    });

    it('combines the pages of every role the user holds', async () => {
      await render(['Administrator', 'Manager']);

      expect(navText()).toContain('management.navigation.userAccounts');
      expect(navText()).toContain('management.navigation.products');
    });

    it('offers the customer area only to users who are also customers', async () => {
      await render(['Manager', 'Customer']);
      expect(navText()).toContain('management.navigation.customerArea');

      TestBed.resetTestingModule();
      await render(['Manager']);
      expect(navText()).not.toContain('management.navigation.customerArea');
    });

    it('does not show hidden pages (settings) in the menu', async () => {
      await render(['Manager']);

      expect(links().map(a => a.getAttribute('href'))).not.toContain('/management/settings');
    });
  });

  describe('current section', () => {
    it('highlights the page being shown', async () => {
      await render(['Manager'], '/management/stock');

      const active = links().filter(a => a.classList.contains('active'));
      expect(active.map(a => a.getAttribute('href'))).toEqual(['/management/stock']);
      expect(el().querySelector('main')?.textContent).toContain('Stock page');
    });
  });

  describe('small screens and keyboard', () => {
    beforeEach(async () => render(['Manager']));

    it('opens and closes the navigation with the menu button, reporting its state', () => {
      const toggle = el().querySelector<HTMLButtonElement>('.menu-toggle')!;

      toggle.click();
      fixture.detectChanges();
      expect(toggle.getAttribute('aria-expanded')).toBe('true');
      expect(el().querySelector('.sidebar')?.classList).toContain('sidebar-open');

      toggle.click();
      fixture.detectChanges();
      expect(toggle.getAttribute('aria-expanded')).toBe('false');
    });

    it('closes the navigation and the profile menu with Escape', () => {
      fixture.componentInstance.toggleSidebar();
      fixture.componentInstance.toggleProfileMenu();
      fixture.detectChanges();

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      fixture.detectChanges();

      expect(fixture.componentInstance.sidebarOpen()).toBe(false);
      expect(fixture.componentInstance.profileMenuOpen()).toBe(false);
    });

    it('opens the profile menu with its button and exposes the menu items', () => {
      const more = el().querySelector<HTMLButtonElement>('.profile-more')!;

      more.click();
      fixture.detectChanges();

      expect(more.getAttribute('aria-expanded')).toBe('true');
      const menu = el().querySelector('#profile-menu');
      expect(menu?.getAttribute('role')).toBe('menu');
      expect(menu?.querySelectorAll('[role="menuitem"]').length).toBeGreaterThanOrEqual(3);
    });
  });

  describe('logout', () => {
    it('ends the session and returns to the public start page', async () => {
      await render(['Manager']);
      const router = TestBed.inject(Router);
      const navigate = vi.spyOn(router, 'navigateByUrl');

      fixture.componentInstance.logout();

      expect(logout).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledWith('/');
    });

    it('does not send a second logout while the first is in progress', async () => {
      await render(['Manager']);
      logout.mockReturnValue(new (await import('rxjs')).Subject());

      fixture.componentInstance.logout();
      fixture.componentInstance.logout();

      expect(logout).toHaveBeenCalledTimes(1);
    });

    it('explains a failed logout and stays on the page', async () => {
      await render(['Manager']);
      logout.mockReturnValue(throwError(() => ({ status: 500 })));
      vi.spyOn(console, 'error').mockImplementation(() => undefined);

      fixture.componentInstance.toggleProfileMenu();
      fixture.componentInstance.logout();
      fixture.detectChanges();

      expect(el().querySelector('[role="alert"]')?.textContent).toContain('management.layout.logoutError');
    });
  });
});
