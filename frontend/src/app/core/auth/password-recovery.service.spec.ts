import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting
} from '@angular/common/http/testing';

import { PasswordRecoveryService } from './password-recovery.service';

describe('PasswordRecoveryService', () => {
  let service: PasswordRecoveryService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()]
    });

    service = TestBed.inject(PasswordRecoveryService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('should ask for a recovery link', () => {
    service.requestLink('rita@example.com').subscribe();

    const request = http.expectOne('/api/auth/password-recovery');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ email: 'rita@example.com' });
    request.flush({ message: 'ok' }, { status: 202, statusText: 'Accepted' });
  });

  it('should send the token and the new password', () => {
    service.resetPassword('a'.repeat(64), 'Massa fina 2026').subscribe();

    const request = http.expectOne('/api/auth/password-reset');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({
      token: 'a'.repeat(64),
      newPassword: 'Massa fina 2026'
    });
    request.flush({ message: 'ok' });
  });
});
