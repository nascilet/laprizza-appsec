import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';

import { csrfInterceptor, CsrfTokenService } from './csrf.interceptor';

// AA04: state-changing API requests carry the CSRF token bound to the session;
// cookies are sent only to the API.
describe('csrfInterceptor', () => {
  let http: HttpClient;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([csrfInterceptor])),
        provideHttpClientTesting(),
      ],
    });

    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  it.each(['POST', 'PUT', 'PATCH', 'DELETE'])('adds the token to %s requests to the API', method => {
    http.request(method, '/api/products/1', { body: {} }).subscribe();

    const token = backend.expectOne('/api/auth/csrf');
    expect(token.request.method).toBe('GET');
    expect(token.request.withCredentials).toBe(true);
    token.flush({ csrfToken: 'abc.def' });

    const request = backend.expectOne('/api/products/1');
    expect(request.request.headers.get('X-CSRF-Token')).toBe('abc.def');
    expect(request.request.withCredentials).toBe(true);
    request.flush({});
  });

  it('does not add a token to safe requests but still sends the session cookie', () => {
    http.get('/api/products').subscribe();

    const request = backend.expectOne('/api/products');
    expect(request.request.headers.has('X-CSRF-Token')).toBe(false);
    expect(request.request.withCredentials).toBe(true);
    request.flush([]);
  });

  it.each([
    '/api/auth/login',
    '/api/auth/register',
    '/api/auth/google/registration',
    '/api/invitations/accept',
    '/api/auth/password-recovery',
    '/api/auth/password-reset',
  ])('does not ask for a token on the public endpoint %s (no session yet)', url => {
    http.post(url, {}).subscribe();

    const request = backend.expectOne(url);
    expect(request.request.headers.has('X-CSRF-Token')).toBe(false);
    request.flush({});
  });

  it('keeps the exceptions exact: a neighbouring endpoint still needs the token', () => {
    http.post('/api/auth/google/link', {}).subscribe();

    backend.expectOne('/api/auth/csrf').flush({ csrfToken: 't' });
    expect(backend.expectOne('/api/auth/google/link').request.headers.get('X-CSRF-Token')).toBe('t');
  });

  it('ignores the query string when matching the public endpoints', () => {
    http.post('/api/auth/login?returnUrl=%2Fmanagement', {}).subscribe();

    expect(backend.expectOne('/api/auth/login?returnUrl=%2Fmanagement').request.headers.has('X-CSRF-Token')).toBe(false);
  });

  it('never sends cookies or the token to other origins', () => {
    http.post('https://accounts.google.com/token', {}).subscribe();

    const request = backend.expectOne('https://accounts.google.com/token');
    expect(request.request.headers.has('X-CSRF-Token')).toBe(false);
    expect(request.request.withCredentials).toBe(false);
    request.flush({});
  });

  it('requests the token once and reuses it for later requests', () => {
    http.post('/api/a', {}).subscribe();
    backend.expectOne('/api/auth/csrf').flush({ csrfToken: 'one' });
    backend.expectOne('/api/a').flush({});

    http.delete('/api/b').subscribe();
    backend.expectNone('/api/auth/csrf');
    expect(backend.expectOne('/api/b').request.headers.get('X-CSRF-Token')).toBe('one');
  });

  it('shares a single token request between concurrent requests', () => {
    http.post('/api/a', {}).subscribe();
    http.post('/api/b', {}).subscribe();

    backend.expectOne('/api/auth/csrf').flush({ csrfToken: 'shared' });

    expect(backend.expectOne('/api/a').request.headers.get('X-CSRF-Token')).toBe('shared');
    expect(backend.expectOne('/api/b').request.headers.get('X-CSRF-Token')).toBe('shared');
  });

  it.each([401, 403])('forgets the token after a %s so the next request asks for a new one', async status => {
    const first = firstValueFrom(http.post('/api/a', {}));
    backend.expectOne('/api/auth/csrf').flush({ csrfToken: 'old' });
    backend.expectOne('/api/a').flush({}, { status, statusText: 'Denied' });
    await expect(first).rejects.toMatchObject({ status });

    http.post('/api/b', {}).subscribe();
    backend.expectOne('/api/auth/csrf').flush({ csrfToken: 'new' });
    expect(backend.expectOne('/api/b').request.headers.get('X-CSRF-Token')).toBe('new');
  });

  it('keeps the token after other errors (for example a validation error)', async () => {
    const first = firstValueFrom(http.post('/api/a', {}));
    backend.expectOne('/api/auth/csrf').flush({ csrfToken: 'kept' });
    backend.expectOne('/api/a').flush({ message: 'invalid' }, { status: 400, statusText: 'Bad Request' });
    await expect(first).rejects.toMatchObject({ status: 400 });

    http.post('/api/b', {}).subscribe();
    backend.expectNone('/api/auth/csrf');
    expect(backend.expectOne('/api/b').request.headers.get('X-CSRF-Token')).toBe('kept');
  });

  it('does not send the request when the token cannot be obtained, and retries the token next time', async () => {
    const first = firstValueFrom(http.post('/api/a', {}));
    backend.expectOne('/api/auth/csrf').flush({}, { status: 401, statusText: 'Unauthorized' });
    await expect(first).rejects.toMatchObject({ status: 401 });
    backend.expectNone('/api/a');

    http.post('/api/b', {}).subscribe();
    backend.expectOne('/api/auth/csrf').flush({ csrfToken: 'again' });
    backend.expectOne('/api/b').flush({});
  });

  // WEB08 / ADR-0028: guests order without a session.
  it.each(['/api/orders', '/api/orders/quote'])('sends %s without a token when there is no session', path => {
    http.post(path, {}).subscribe();

    backend.expectOne('/api/auth/csrf').flush({}, { status: 401, statusText: 'Unauthorized' });

    const request = backend.expectOne(path);
    expect(request.request.headers.has('X-CSRF-Token')).toBe(false);
    expect(request.request.withCredentials).toBe(true);
    request.flush({});
  });

  it('still sends the token with an order when there is a session', () => {
    http.post('/api/orders', {}).subscribe();

    backend.expectOne('/api/auth/csrf').flush({ csrfToken: 'customer' });

    expect(backend.expectOne('/api/orders').request.headers.get('X-CSRF-Token')).toBe('customer');
  });

  it('does not send an order when the token request fails for another reason', async () => {
    const order = firstValueFrom(http.post('/api/orders', {}));

    backend.expectOne('/api/auth/csrf').flush({}, { status: 500, statusText: 'Server Error' });

    await expect(order).rejects.toMatchObject({ status: 500 });
    backend.expectNone('/api/orders');
  });

  it('rejects an answer without a token', async () => {
    const service = TestBed.inject(CsrfTokenService);
    const token = firstValueFrom(service.getToken());

    backend.expectOne('/api/auth/csrf').flush({});

    await expect(token).rejects.toThrow();
  });
});
