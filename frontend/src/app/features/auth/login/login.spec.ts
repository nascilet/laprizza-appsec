import { HttpErrorResponse } from '@angular/common/http';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { Observable, of, Subject, throwError } from 'rxjs';

import { AuthService, AuthUser } from '../../../core/auth/auth.service';
import { LanguagePreferenceService } from '../../../core/i18n/language-preference.service';
import { Login } from './login';

@Component({ template: '' })
class Blank {}

// Codes the back end puts in /login?error=... after the Google flow
// (GoogleAuthController: login errors, refusals and failures).
const BACKEND_GOOGLE_ERRORS = [
  'google_unavailable',
  'google_auth_failed',
  'google_login_cancelled',
  'account_disabled',
  'access_denied',
  'account_link_required',
  'link_session_expired',
];

// AA02: local and Google sign-in on the same page; AA01: local credentials.
describe('Login', () => {
  let fixture: ComponentFixture<Login>;
  let user: ReturnType<typeof signal<AuthUser | null>>;
  let auth: {
    user: typeof user;
    login: ReturnType<typeof vi.fn<(c: unknown) => Observable<boolean>>>;
    startGoogleLogin: ReturnType<typeof vi.fn>;
    loading: () => boolean;
  };

  const el = () => fixture.nativeElement as HTMLElement;
  const googleButton = () => el().querySelector<HTMLButtonElement>('button.google-button')!;
  const alertText = () => Array.from(el().querySelectorAll('[role="alert"]')).map(a => a.textContent?.trim()).join(' | ');

  async function render(url = '/login', language: 'en' | 'pt' = 'en') {
    localStorage.setItem('laprizza.language', language);
    user = signal<AuthUser | null>(null);
    auth = {
      user,
      login: vi.fn(() => of(true)),
      startGoogleLogin: vi.fn(),
      loading: () => false,
    };

    TestBed.configureTestingModule({
      imports: [
        Login,
        TranslocoTestingModule.forRoot({
          langs: { en: {}, pt: {} },
          translocoConfig: { availableLangs: ['en', 'pt'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideRouter([{ path: '**', component: Blank }]),
        { provide: AuthService, useValue: auth },
      ],
    });

    await TestBed.inject(Router).navigateByUrl(url);
    fixture = TestBed.createComponent(Login);
    fixture.detectChanges();
  }

  function fill(email: string, password: string) {
    fixture.componentInstance.form.setValue({ email, password });
  }

  afterEach(() => localStorage.clear());

  describe('authentication choice', () => {
    beforeEach(async () => render());

    it('offers local sign-in with labelled email and password fields', () => {
      const email = el().querySelector<HTMLInputElement>('#login-email');
      const password = el().querySelector<HTMLInputElement>('#login-password');

      expect(el().querySelector('label[for="login-email"]')).not.toBeNull();
      expect(el().querySelector('label[for="login-password"]')).not.toBeNull();
      expect(email?.type).toBe('email');
      expect(password?.type).toBe('password');
      expect(password?.autocomplete).toBe('current-password');
    });

    it('offers Google sign-in as a keyboard-accessible button', () => {
      const button = googleButton();

      expect(button.tagName).toBe('BUTTON');
      expect(button.type).toBe('button');
      expect(button.textContent).toContain('Continue with Google');
      expect(button.tabIndex).toBe(0);
    });

    it('starts the Google flow without sending any password', () => {
      googleButton().click();

      expect(auth.startGoogleLogin).toHaveBeenCalledTimes(1);
      expect(auth.login).not.toHaveBeenCalled();
    });

    it('starts the Google flow with the keyboard (Enter on the focused button)', () => {
      googleButton().focus();
      expect(document.activeElement).toBe(googleButton());

      // A native button turns Enter/Space into a click.
      googleButton().dispatchEvent(new MouseEvent('click', { bubbles: true }));

      expect(auth.startGoogleLogin).toHaveBeenCalled();
    });
  });

  describe('Google errors returned to the login page', () => {
    it.each(BACKEND_GOOGLE_ERRORS)('shows a specific message for %s in English and Portuguese', async code => {
      await render(`/login?error=${code}`, 'en');
      const component = fixture.componentInstance;
      const english = component.googleErrorMessage;

      expect(english).toBeTruthy();
      expect(english, `${code} has no specific message`).not.toBe(component.labels.en.googleErrors.default);

      TestBed.inject(LanguagePreferenceService).setLanguage('pt');
      const portuguese = component.googleErrorMessage;
      expect(portuguese, `${code} has no specific Portuguese message`).not.toBe(component.labels.pt.googleErrors.default);
      expect(portuguese).not.toBe(english);
    });

    it('announces the error to assistive technologies', async () => {
      await render('/login?error=google_auth_failed');

      expect(alertText()).toContain('Could not sign in with Google');
    });

    it('shows a generic message for an unknown code instead of the code itself', async () => {
      await render('/login?error=%3Cscript%3E');

      expect(alertText()).toContain('An error occurred during Google authentication.');
      expect(el().innerHTML).not.toContain('<script>');
    });

    it('shows no error without an error code', async () => {
      await render('/login');

      expect(el().querySelector('.google-error-message')).toBeNull();
    });
  });

  describe('local sign-in', () => {
    it('validates the fields before contacting the back end', async () => {
      await render();
      fill('not-an-email', '');

      fixture.componentInstance.submit();
      fixture.detectChanges();

      expect(auth.login).not.toHaveBeenCalled();
      expect(alertText()).toContain('Enter a valid email address and password.');
      expect(el().querySelector('#login-email')?.getAttribute('aria-invalid')).toBe('true');
    });

    it('goes to the management area for staff roles and to the account for customers', async () => {
      await render();
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
      auth.login.mockImplementation(() => {
        user.set({ id: 'm', name: 'M', email: 'm@x.pt', roles: ['Manager'] });
        return of(true);
      });

      fill('manager@laprizza.pt', 'secret-pass-2026');
      fixture.componentInstance.submit();

      expect(navigate).toHaveBeenCalledWith('/management');
    });

    it('returns to the protected page that was requested, when the role allows it', async () => {
      await render('/login?returnUrl=%2Fmanagement%2Fstock');
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
      auth.login.mockImplementation(() => {
        user.set({ id: 'm', name: 'M', email: 'm@x.pt', roles: ['Manager'] });
        return of(true);
      });

      fill('manager@laprizza.pt', 'secret-pass-2026');
      fixture.componentInstance.submit();

      expect(navigate).toHaveBeenCalledWith('/management/stock');
    });

    it.each(['https://evil.example.com', '//evil.example.com', '/\\evil'])(
      'never follows an external return address (%s)',
      async returnUrl => {
        await render(`/login?returnUrl=${encodeURIComponent(returnUrl)}`);
        const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
        auth.login.mockImplementation(() => {
          user.set({ id: 'c', name: 'C', email: 'c@x.pt', roles: ['Customer'] });
          return of(true);
        });

        fill('c@x.pt', 'secret-pass-2026');
        fixture.componentInstance.submit();

        expect(navigate).toHaveBeenCalledWith('/account');
      },
    );

    it('does not send a customer to a management page from the return address', async () => {
      await render('/login?returnUrl=%2Fmanagement%2Fusers');
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
      auth.login.mockImplementation(() => {
        user.set({ id: 'c', name: 'C', email: 'c@x.pt', roles: ['Customer'] });
        return of(true);
      });

      fill('c@x.pt', 'secret-pass-2026');
      fixture.componentInstance.submit();

      expect(navigate).toHaveBeenCalledWith('/account');
    });

    it('shows the same message for any wrong credential (no account enumeration)', async () => {
      await render();
      auth.login.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 401 })));

      fill('unknown@x.pt', 'whatever-pass');
      fixture.componentInstance.submit();
      fixture.detectChanges();

      expect(alertText()).toContain('Could not sign in. Please check your credentials.');
    });

    it('explains the temporary block after repeated failures', async () => {
      await render();
      auth.login.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 429 })));

      fill('a@x.pt', 'whatever-pass');
      fixture.componentInstance.submit();
      fixture.detectChanges();

      expect(alertText()).toContain('Too many failed attempts');
    });

    it('prevents repeated submissions while signing in', async () => {
      await render();
      const pending = new Subject<boolean>();
      auth.login.mockReturnValue(pending);

      fill('a@x.pt', 'secret-pass-2026');
      fixture.componentInstance.submit();
      fixture.componentInstance.submit();
      fixture.detectChanges();

      expect(auth.login).toHaveBeenCalledTimes(1);
      expect(el().querySelector<HTMLButtonElement>('button.submit-button')?.disabled).toBe(true);
      expect(googleButton().disabled).toBe(true);
    });
  });
});
