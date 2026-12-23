import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';

import { AuthService } from './auth.service';
import { csrfInterceptor, CsrfTokenService } from './csrf.interceptor';

// AA02 / AA04: the SPA keeps only the user returned by the back end; the
// session token stays in the HttpOnly cookie and is never handled here.
describe('AuthService', () => {
  let auth: AuthService;
  let http: HttpTestingController;
  let csrf: CsrfTokenService;

  const USER = { id: 'u1', name: 'Ana', email: 'ana@example.com', roles: ['Customer'] };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([csrfInterceptor])),
        provideHttpClientTesting(),
      ],
    });

    auth = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
    csrf = TestBed.inject(CsrfTokenService);
  });

  afterEach(() => http.verify());

  // Opens a session and caches a CSRF token, as after any login.
  async function signedIn(): Promise<void> {
    const session = firstValueFrom(auth.checkSession());
    http.expectOne('/api/users/me').flush(USER);
    await session;
  }

  describe('session check (refresh / navigation)', () => {
    it('loads the user and roles from the back end', async () => {
      const result = firstValueFrom(auth.checkSession());

      const request = http.expectOne('/api/users/me');
      expect(request.request.method).toBe('GET');
      expect(request.request.withCredentials).toBe(true);
      request.flush(USER);

      expect(await result).toBe(true);
      expect(auth.user()).toEqual(USER);
      expect(auth.authenticated()).toBe(true);
    });

    it('treats an expired or invalid session as signed out', async () => {
      await signedIn();

      const result = firstValueFrom(auth.checkSession());
      http.expectOne('/api/users/me').flush({ message: 'expired' }, { status: 401, statusText: 'Unauthorized' });

      expect(await result).toBe(false);
      expect(auth.user()).toBeNull();
    });

    it('treats a back end that cannot confirm the roles as signed out (AA03)', async () => {
      const result = firstValueFrom(auth.checkSession());
      http.expectOne('/api/users/me').error(new ProgressEvent('error'));

      expect(await result).toBe(false);
      expect(auth.authenticated()).toBe(false);
    });

    it('reports loading while the session is being checked', () => {
      auth.checkSession().subscribe();
      expect(auth.loading()).toBe(true);

      http.expectOne('/api/users/me').flush(USER);
      expect(auth.loading()).toBe(false);
    });
  });

  describe('local login', () => {
    it('sends the credentials with cookies, then loads the user from the back end', async () => {
      const result = firstValueFrom(auth.login({ email: 'ana@example.com', password: 'secret-pass' }));

      const login = http.expectOne('/api/auth/login');
      expect(login.request.method).toBe('POST');
      expect(login.request.withCredentials).toBe(true);
      // Public endpoint: no CSRF token is requested before the session exists.
      expect(login.request.headers.has('X-CSRF-Token')).toBe(false);
      login.flush({ id: 'u1', roles: ['Customer'] });

      http.expectOne('/api/users/me').flush(USER);

      expect(await result).toBe(true);
      expect(auth.user()?.roles).toEqual(['Customer']);
    });

    it('does not trust roles from the login answer: they come from /users/me', async () => {
      const result = firstValueFrom(auth.login({ email: 'a@b.c', password: 'x' }));

      http.expectOne('/api/auth/login').flush({ id: 'u1', roles: ['Administrator'] });
      http.expectOne('/api/users/me').flush(USER);

      await result;
      expect(auth.user()?.roles).toEqual(['Customer']);
    });

    it('clears any previous state when the login fails', async () => {
      await signedIn();

      const result = firstValueFrom(auth.login({ email: 'a@b.c', password: 'wrong' }));
      http.expectOne('/api/auth/login').flush({ message: 'invalid' }, { status: 401, statusText: 'Unauthorized' });

      await expect(result).rejects.toMatchObject({ status: 401 });
      expect(auth.user()).toBeNull();
    });
  });

  describe('external login (AA02)', () => {
    it('starts the Google flow by navigating the browser to the back end, never collecting a password', () => {
      const assign = vi.fn();
      const original = window.location;

      Object.defineProperty(window, 'location', {
        configurable: true,
        value: { ...original, assign },
      });

      try {
        auth.startGoogleLogin();
      } finally {
        Object.defineProperty(window, 'location', { configurable: true, value: original });
      }

      expect(assign).toHaveBeenCalledWith('/api/auth/google');
    });

    it('starts linking Google with the CSRF token of the session', async () => {
      await signedIn();

      const result = firstValueFrom(auth.linkGoogleAccount());

      http.expectOne('/api/auth/csrf').flush({ csrfToken: 'token-1' });

      const link = http.expectOne('/api/auth/google/link');
      expect(link.request.headers.get('X-CSRF-Token')).toBe('token-1');
      link.flush({ authorizationUrl: 'https://accounts.google.com/o/oauth2/v2/auth' });

      expect((await result).authorizationUrl).toContain('accounts.google.com');
    });

    it('reads the Google link status of the account', async () => {
      const result = firstValueFrom(auth.getGoogleLinkStatus());

      const request = http.expectOne('/api/auth/google/status');
      expect(request.request.withCredentials).toBe(true);
      request.flush({ linked: true });

      expect(await result).toEqual({ linked: true });
    });
  });

  describe('logout (AA04)', () => {
    it('ends the session with the CSRF token and clears the user and the cached token', async () => {
      await signedIn();

      const result = firstValueFrom(auth.logout());
      http.expectOne('/api/auth/csrf').flush({ csrfToken: 'token-1' });

      const logout = http.expectOne('/api/auth/logout');
      expect(logout.request.method).toBe('POST');
      expect(logout.request.headers.get('X-CSRF-Token')).toBe('token-1');
      logout.flush({ message: 'ok' });

      expect(await result).toBe(true);
      expect(auth.user()).toBeNull();

      // The next protected request asks for a new token (bound to the next session).
      firstValueFrom(auth.linkGoogleAccount()).catch(() => undefined);
      http.expectOne('/api/auth/csrf').flush({ csrfToken: 'token-2' });
      http.expectOne('/api/auth/google/link').flush({ authorizationUrl: 'x' });
    });

    it('treats a session that had already expired as logged out', async () => {
      await signedIn();

      const result = firstValueFrom(auth.logout());
      http.expectOne('/api/auth/csrf').flush({ message: 'expired' }, { status: 401, statusText: 'Unauthorized' });

      expect(await result).toBe(true);
      expect(auth.user()).toBeNull();
    });

    it('keeps the user signed in when the logout fails for another reason', async () => {
      await signedIn();

      const result = firstValueFrom(auth.logout());
      http.expectOne('/api/auth/csrf').flush({ csrfToken: 'token-1' });
      http.expectOne('/api/auth/logout').flush({ message: 'down' }, { status: 500, statusText: 'Server Error' });

      await expect(result).rejects.toMatchObject({ status: 500 });
      expect(auth.user()).toEqual(USER);
    });

    it('clearLocalState forgets the user and the CSRF token', async () => {
      await signedIn();
      const clear = vi.spyOn(csrf, 'clear');

      auth.clearLocalState();

      expect(auth.user()).toBeNull();
      expect(clear).toHaveBeenCalled();
    });
  });
});
