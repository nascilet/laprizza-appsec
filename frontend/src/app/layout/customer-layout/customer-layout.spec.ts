import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { Observable, of } from 'rxjs';

import { AuthService, AuthUser } from '../../core/auth/auth.service';
import { LanguagePreferenceService } from '../../core/i18n/language-preference.service';
import { CustomerLayout } from './customer-layout';

@Component({ template: '' })
class Blank {}

// WEB02: common layout of the public and customer area (brand, primary
// navigation, main content, language). WEB01/WEB03: the account button leads
// each role to its own area.
describe('CustomerLayout', () => {
  let fixture: ComponentFixture<CustomerLayout>;
  let user: ReturnType<typeof signal<AuthUser | null>>;
  let checkSession: ReturnType<typeof vi.fn<() => Observable<boolean>>>;

  const el = () => fixture.nativeElement as HTMLElement;

  beforeEach(async () => {
    localStorage.clear();
    user = signal<AuthUser | null>(null);
    checkSession = vi.fn(() => of(false));

    TestBed.configureTestingModule({
      imports: [
        CustomerLayout,
        TranslocoTestingModule.forRoot({
          langs: { en: {}, pt: {} },
          translocoConfig: { availableLangs: ['en', 'pt'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: '**', component: Blank }]),
        { provide: AuthService, useValue: { user, checkSession, loading: () => false, authenticated: () => user() !== null } },
      ],
    });

    fixture = TestBed.createComponent(CustomerLayout);
    await TestBed.inject(Router).navigateByUrl('/');
    fixture.detectChanges();
  });

  it('shows the restaurant logo with a text alternative and a link to the start page', () => {
    const logo = el().querySelector<HTMLImageElement>('header img');

    expect(logo?.getAttribute('alt')).toBeTruthy();
    expect(logo?.closest('a')?.getAttribute('href')).toBe('/');
  });

  it('has a labelled primary navigation in the header and a main content area', () => {
    const nav = el().querySelector('header nav');

    expect(nav?.getAttribute('aria-label')).toBe('nav.mainNavigation');
    expect(el().querySelector('main#main-content router-outlet')).not.toBeNull();
    expect(el().querySelector('footer')).not.toBeNull();
  });

  it('reads the session once when it opens, so the navigation follows the signed-in role', () => {
    expect(checkSession).toHaveBeenCalledTimes(1);
  });

  // AA08: ordering is offered to guests and customers only.
  it('offers "Order now" to guests and customers but not to staff', () => {
    const orderNow = () => el().querySelectorAll('header a[href="/order"]').length;

    expect(orderNow()).toBe(1);

    user.set({ roles: ['Customer'] } as AuthUser);
    fixture.detectChanges();
    expect(orderNow()).toBe(1);

    user.set({ roles: ['Manager'] } as AuthUser);
    fixture.detectChanges();
    expect(orderNow()).toBe(0);
  });

  it('has no promotions link', () => {
    expect(el().querySelector('header a[href="/promotions"]')).toBeNull();
  });

  // WEB08: the cart belongs to ordering, like on take-away sites; the header
  // has no search (the order page filters its pizzas).
  it('shows the cart with the estimated total on the order pages only, and no search', async () => {
    expect(el().querySelector('header a[href="/cart"]')).toBeNull();

    await TestBed.inject(Router).navigateByUrl('/order');
    fixture.detectChanges();

    expect(el().querySelector('header a[href="/cart"]')).not.toBeNull();
    expect(el().querySelector('[data-testid="cart-total"]')?.textContent?.trim()).toBe('0.00 €');
    expect(el().querySelector('header [role="search"], header input[type="search"]')).toBeNull();
  });

  it('labels the icon-only controls', () => {
    const iconControls = Array.from(el().querySelectorAll('header .nav-icon'));

    expect(iconControls.length).toBeGreaterThan(0);
    iconControls.forEach(control => expect(control.getAttribute('aria-label')).toBeTruthy());
  });

  it('switches the language and keeps it for the next pages', () => {
    const buttons = Array.from(el().querySelectorAll<HTMLButtonElement>('.language-switch button'));
    const pt = buttons.find(b => b.textContent?.trim() === 'PT')!;

    pt.click();
    fixture.detectChanges();

    expect(TestBed.inject(LanguagePreferenceService).language()).toBe('pt');
    expect(pt.getAttribute('aria-pressed')).toBe('true');
    expect(localStorage.getItem('laprizza.language')).toBe('pt');
  });

  describe('account button', () => {
    const go = () => vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    it('sends a Guest to the login page', () => {
      const navigate = go();

      fixture.componentInstance.openAccount();

      expect(navigate).toHaveBeenCalledWith(['/login']);
    });

    it('sends a Customer to the account area', () => {
      checkSession.mockReturnValue(of(true));
      user.set({ id: 'c', name: 'C', email: 'c@x.pt', roles: ['Customer'] });
      const navigate = go();

      fixture.componentInstance.openAccount();

      expect(navigate).toHaveBeenCalledWith(['/account']);
    });

    it('sends staff without the Customer role to the management area', () => {
      checkSession.mockReturnValue(of(true));
      user.set({ id: 's', name: 'S', email: 's@x.pt', roles: ['Staff'] });
      const navigate = go();

      fixture.componentInstance.openAccount();

      expect(navigate).toHaveBeenCalledWith(['/management']);
    });

    it('denies a signed-in user without any usable role', () => {
      checkSession.mockReturnValue(of(true));
      user.set({ id: 'x', name: 'X', email: 'x@x.pt', roles: [] });
      const navigate = go();

      fixture.componentInstance.openAccount();

      expect(navigate).toHaveBeenCalledWith(['/access-denied']);
    });

    it('confirms the session with the back end before choosing', () => {
      go();

      fixture.componentInstance.openAccount();

      expect(checkSession).toHaveBeenCalled();
    });
  });
});
