import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting
} from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../core/auth/auth.service';
import { FeedbackService } from '../../../core/feedback/feedback.service';
import { AccountSettings } from './account-settings';

describe('AccountSettings', () => {
  let fixture: ComponentFixture<AccountSettings>;
  let component: AccountSettings;
  let httpMock: HttpTestingController;

  const auth = {
    user: signal({ id: 'u1', name: 'Ana Costa', email: 'ana@laprizza.pt', roles: ['Manager', 'Customer'] }),
    getGoogleLinkStatus: vi.fn(() => of({ linked: false })),
    linkGoogleAccount: vi.fn()
  };

  function setUp(): void {
    TestBed.configureTestingModule({
      imports: [
        AccountSettings,
        TranslocoTestingModule.forRoot({
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' }
        })
      ],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: AuthService, useValue: auth }
      ]
    });

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AccountSettings);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  afterEach(() => {
    httpMock.verify();
    vi.restoreAllMocks();
  });

  it('should show the account details and every role, without duplicates', () => {
    setUp();

    expect(component.roleKeys()).toEqual(['settings.roles.manager', 'settings.roles.customer']);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('ana@laprizza.pt');
  });

  it('should send a password change link to the account email, once at a time', () => {
    setUp();
    const success = vi.spyOn(TestBed.inject(FeedbackService), 'success');

    component.sendPasswordLink();
    component.sendPasswordLink();

    const request = httpMock.expectOne('/api/auth/password-recovery');
    expect(request.request.body).toEqual({ email: 'ana@laprizza.pt' });
    request.flush({ message: 'ok' });

    expect(success).toHaveBeenCalledWith('settings.security.passwordLinkSent', { email: 'ana@laprizza.pt' });
    expect(component.sendingPasswordLink()).toBe(false);
  });

  it('should show the Google link status', () => {
    setUp();

    expect(auth.getGoogleLinkStatus).toHaveBeenCalled();
    expect(component.linked()).toBe(false);
    expect(component.loadingStatus()).toBe(false);
  });
});
