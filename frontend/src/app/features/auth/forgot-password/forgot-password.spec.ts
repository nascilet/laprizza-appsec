import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting
} from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

import { LanguagePreferenceService } from '../../../core/i18n/language-preference.service';
import { ForgotPassword } from './forgot-password';

describe('ForgotPassword', () => {
  let fixture: ComponentFixture<ForgotPassword>;
  let component: ForgotPassword;
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ForgotPassword],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        {
          provide: LanguagePreferenceService,
          useValue: { language: signal<'pt' | 'en'>('en') }
        }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(ForgotPassword);
    component = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  const page = (): HTMLElement => fixture.nativeElement;

  it('should not send the request with an invalid email', () => {
    component.form.setValue({ email: 'not-an-email' });
    component.submit();
    fixture.detectChanges();

    http.expectNone('/api/auth/password-recovery');
    expect(page().textContent).toContain('Enter a valid email address.');
  });

  it('should show the same neutral message after sending', () => {
    component.form.setValue({ email: 'rita@example.com' });
    component.submit();

    expect(component.submitting()).toBe(true);

    const request = http.expectOne('/api/auth/password-recovery');
    expect(request.request.body).toEqual({ email: 'rita@example.com' });
    request.flush({ message: 'ok' }, { status: 202, statusText: 'Accepted' });
    fixture.detectChanges();

    expect(component.sent()).toBe(true);
    expect(page().querySelector('form')).toBeNull();
    expect(page().textContent).toContain('If an active account exists with this email');
  });

  it('should not send a second request while the first is running', () => {
    component.form.setValue({ email: 'rita@example.com' });
    component.submit();
    component.submit();

    http.expectOne('/api/auth/password-recovery').flush({ message: 'ok' });
  });

  it('should show an error when the server fails', () => {
    component.form.setValue({ email: 'rita@example.com' });
    component.submit();

    http
      .expectOne('/api/auth/password-recovery')
      .flush({ message: 'error' }, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(component.sent()).toBe(false);
    expect(page().textContent).toContain('The request could not be sent.');
  });
});
