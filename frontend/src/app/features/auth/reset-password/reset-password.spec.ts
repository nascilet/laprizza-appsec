import { signal } from '@angular/core';
import { Location } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting
} from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';

import { LanguagePreferenceService } from '../../../core/i18n/language-preference.service';
import { ResetPassword } from './reset-password';

const VALID_TOKEN = 'a1'.repeat(32);
const NEW_PASSWORD = 'Massa fina e estaladiça';

describe('ResetPassword', () => {
  let fixture: ComponentFixture<ResetPassword>;
  let component: ResetPassword;
  let http: HttpTestingController;
  let replaceState: ReturnType<typeof vi.fn>;

  const create = async (token: string | null) => {
    replaceState = vi.fn();

    await TestBed.configureTestingModule({
      imports: [ResetPassword],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: Location, useValue: { replaceState } },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              queryParamMap: convertToParamMap(token ? { token } : {})
            }
          }
        },
        {
          provide: LanguagePreferenceService,
          useValue: { language: signal<'pt' | 'en'>('en') }
        }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(ResetPassword);
    component = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  };

  const page = (): HTMLElement => fixture.nativeElement;

  const fill = (newPassword: string, confirmation = newPassword) => {
    component.form.setValue({ newPassword, confirmation });
    component.form.markAllAsTouched();
  };

  afterEach(() => http.verify());

  it('should show the invalid link message when there is no token', async () => {
    await create(null);

    expect(page().querySelector('form')).toBeNull();
    expect(page().textContent).toContain('The recovery link is invalid');
    expect(page().querySelector('a[href="/forgot-password"]')).not.toBeNull();
  });

  it('should remove the token from the address bar', async () => {
    await create(VALID_TOKEN);

    expect(replaceState).toHaveBeenCalledWith('/reset-password');
  });

  it('should validate the password rules before sending', async () => {
    await create(VALID_TOKEN);

    fill('curta');
    component.submit();
    fixture.detectChanges();

    http.expectNone('/api/auth/password-reset');
    expect(page().textContent).toContain('at least 8 characters');
  });

  it('should require the same password in both fields', async () => {
    await create(VALID_TOKEN);

    fill(NEW_PASSWORD, 'Outra coisa qualquer');
    component.submit();
    fixture.detectChanges();

    http.expectNone('/api/auth/password-reset');
    expect(page().textContent).toContain('The two passwords do not match.');
  });

  it('should send the token and the new password and confirm the change', async () => {
    await create(VALID_TOKEN);

    fill(NEW_PASSWORD);
    component.submit();

    const request = http.expectOne('/api/auth/password-reset');
    expect(request.request.body).toEqual({
      token: VALID_TOKEN,
      newPassword: NEW_PASSWORD
    });
    request.flush({ message: 'ok' });
    fixture.detectChanges();

    expect(component.done()).toBe(true);
    expect(page().textContent).toContain('Your password has been changed.');
    expect(page().querySelector('a[href="/login"]')).not.toBeNull();
  });

  it('should explain when the link was already used or expired', async () => {
    await create(VALID_TOKEN);

    fill(NEW_PASSWORD);
    component.submit();

    http.expectOne('/api/auth/password-reset').flush(
      { message: 'O link de recuperação é inválido, já foi usado ou expirou.' },
      { status: 400, statusText: 'Bad Request' }
    );
    fixture.detectChanges();

    expect(page().querySelector('form')).toBeNull();
    expect(page().textContent).toContain('has already been used or has expired');
  });

  it('should translate a rule that only the server checks', async () => {
    await create(VALID_TOKEN);

    fill('rita@example.com');
    component.submit();

    http.expectOne('/api/auth/password-reset').flush(
      { message: 'A password não pode ser igual ao email.' },
      { status: 400, statusText: 'Bad Request' }
    );
    fixture.detectChanges();

    // The form stays available to try another password.
    expect(page().querySelector('form')).not.toBeNull();
    expect(page().textContent).toContain('The password cannot be the same as your email.');
  });

  it('should not send twice while saving', async () => {
    await create(VALID_TOKEN);

    fill(NEW_PASSWORD);
    component.submit();
    component.submit();

    http.expectOne('/api/auth/password-reset').flush({ message: 'ok' });
  });
});
