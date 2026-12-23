
import { TestBed } from '@angular/core/testing';
import {
  provideHttpClient,
} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';

import { describe, beforeEach, afterEach, it, expect } from 'vitest';

import { PersonalInformation } from './personal-information';
import {
  CustomerProfile,
} from '../../services/customer-account.service';
import { FeedbackService } from '../../../../core/feedback/feedback.service';


// Success messages now go through the shared FeedbackService (WEB04).
function successKeys(): string[] {
  return TestBed.inject(FeedbackService)
    .messages()
    .filter(message => message.kind === 'success')
    .map(message => message.messageKey);
}

describe('PersonalInformation Integration', () => {
  let component: PersonalInformation;
  let httpTestingController: HttpTestingController | undefined;

  const apiUrl = '/api/customers/me';

  const mockProfile: CustomerProfile = {
    customerNumber: 'customer-1',
    userId: 'user-1',
    phoneNumber: '+351912345678',
    dietaryRestrictions: ['Gluten', 'Lactose'],
    addresses: [],
    marketingConsent: { granted: false, updatedAt: null },
    user: {
      name: 'João Silva',
      email: 'joao@example.com',
    },
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [
        PersonalInformation,
        TranslocoTestingModule.forRoot({
          langs: {
            pt: {},
          },
          translocoConfig: {
            availableLangs: ['pt'],
            defaultLang: 'pt',
          },
        }),
      ],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });

    const fixture = TestBed.createComponent(PersonalInformation);
    component = fixture.componentInstance;

    httpTestingController = TestBed.inject(HttpTestingController);

    // Executa o ciclo de vida do componente, incluindo ngOnInit.
    fixture.detectChanges();
  });

  afterEach(() => {
    httpTestingController?.verify();
  });

  // --------------------------------------------------
  // LOAD PROFILE
  // --------------------------------------------------

  describe('Profile loading integration', () => {
    it('should load the profile through the real service', () => {
      const request = httpTestingController!.expectOne(apiUrl);

      expect(request.request.method).toBe('GET');
      expect(request.request.withCredentials).toBe(true);

      request.flush(mockProfile);

      expect(component.profile()).toEqual(mockProfile);
      expect(component.phoneNumber()).toBe('+351912345678');
      expect(component.isLoading()).toBe(false);
      expect(component.errorMessage()).toBe('');
    });

    it('should display an error when the API fails to load the profile', () => {
      const request = httpTestingController!.expectOne(apiUrl);

      request.flush(
        { message: 'Internal server error' },
        {
          status: 500,
          statusText: 'Internal Server Error',
        },
      );

      expect(component.errorMessage()).toBe(
        'account.personal.errors.load',
      );
      expect(component.isLoading()).toBe(false);
      expect(component.profile()).toBeNull();
    });
  });

  // --------------------------------------------------
  // UPDATE PHONE NUMBER
  // --------------------------------------------------

  describe('"Update details" integration', () => {
    beforeEach(() => {
      // O perfil é carregado antes de cada teste de atualização.
      const request = httpTestingController!.expectOne(apiUrl);
      request.flush(mockProfile);
    });

    it('should update the phone number through the real service', () => {
      component.phoneNumber.set(' +351923456789 ');
      component.save();

      const request = httpTestingController!.expectOne(apiUrl);

      expect(request.request.method).toBe('PATCH');
      expect(request.request.withCredentials).toBe(true);
      expect(request.request.body).toEqual({ phoneNumber: '+351923456789' });

      const updatedProfile: CustomerProfile = { ...mockProfile, phoneNumber: '+351923456789' };
      request.flush(updatedProfile);

      expect(component.profile()).toEqual(updatedProfile);
      expect(component.phoneNumber()).toBe('+351923456789');
      expect(component.isSaving()).toBe(false);
      expect(successKeys()).toContain('account.personal.saveSuccess');
      expect(component.errorMessage()).toBe('');
    });

    it('should save the phone number and then the marketing consent, each through its own request', () => {
      component.phoneNumber.set('+351923456789');
      component.marketing.set(true);
      component.save();

      const patch = httpTestingController!.expectOne(apiUrl);
      expect(patch.request.method).toBe('PATCH');
      patch.flush({ ...mockProfile, phoneNumber: '+351923456789' });

      const consent = httpTestingController!.expectOne(`${apiUrl}/marketing-consent`);
      expect(consent.request.method).toBe('PUT');
      expect(consent.request.body).toEqual({ granted: true });
      consent.flush({ ...mockProfile, phoneNumber: '+351923456789', marketingConsent: { granted: true, updatedAt: '2026-12-15T10:00:00.000Z' } });

      expect(component.marketing()).toBe(true);
      expect(component.hasChanges()).toBe(false);
    });

    it('should display an error when the API fails to update the phone number', () => {
      component.phoneNumber.set('+351923456789');
      component.save();

      const request = httpTestingController!.expectOne(apiUrl);
      expect(request.request.method).toBe('PATCH');
      request.flush({ message: 'Update failed' }, { status: 500, statusText: 'Internal Server Error' });

      expect(component.errorMessage()).toBe('account.personal.errors.update');
      expect(component.isSaving()).toBe(false);
      // The typed number stays, so it can be saved again.
      expect(component.phoneNumber()).toBe('+351923456789');
    });
  });
});
