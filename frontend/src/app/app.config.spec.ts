import { HttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';

import { appConfig } from './app.config';
import { routes } from './app.routes';

// WEB01: global providers of the SPA (router, HTTP with the CSRF interceptor,
// English and Portuguese translations).
describe('appConfig', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [...appConfig.providers, provideHttpClientTesting()],
    });
  });

  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('registers the application routes', () => {
    expect(TestBed.inject(Router).config.map(route => route.path)).toEqual(routes.map(route => route.path));
  });

  it('registers the HTTP client with the CSRF interceptor', () => {
    const http = TestBed.inject(HttpClient);
    const backend = TestBed.inject(HttpTestingController);

    http.post('/api/products', {}).subscribe();

    backend.expectOne('/api/auth/csrf').flush({ csrfToken: 'token' });
    expect(backend.expectOne('/api/products').request.headers.get('X-CSRF-Token')).toBe('token');
  });

  it('offers English and Portuguese, English by default', () => {
    const transloco = TestBed.inject(TranslocoService);

    expect(transloco.getAvailableLangs()).toEqual(['en', 'pt']);
    expect(transloco.getDefaultLang()).toBe('en');
    expect(transloco.config.fallbackLang).toBe('en');
  });

  it('loads translations through HTTP from the files served with the SPA', () => {
    const transloco = TestBed.inject(TranslocoService);
    const backend = TestBed.inject(HttpTestingController);

    transloco.load('pt').subscribe();

    backend.expectOne('/i18n/pt.json').flush({});
  });
});
