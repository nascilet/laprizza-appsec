
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';

import { describe, beforeEach, afterEach, it, expect } from 'vitest';

import { DietaryRestrictions } from './dietary-restrictions';
import { CustomerProfile } from '../../services/customer-account.service';
import { ConfirmService } from '../../../../core/feedback/confirm.service';
import { FeedbackService } from '../../../../core/feedback/feedback.service';


// Success messages now go through the shared FeedbackService (WEB04).
function successKeys(): string[] {
  return TestBed.inject(FeedbackService)
    .messages()
    .filter(message => message.kind === 'success')
    .map(message => message.messageKey);
}

describe('DietaryRestrictions Integration', () => {
  let component: DietaryRestrictions;
  let httpTestingController: HttpTestingController;

  const apiUrl = '/api/customers/me';

  const mockProfile: CustomerProfile = {
    customerNumber: 'customer-1',
    userId: 'user-1',
    phoneNumber: '+351912345678',
    dietaryRestrictions: ['Gluten', 'Lactose'],
    addresses: [],
    marketingConsent: { granted: false, updatedAt: null },
    dietaryConsent: { granted: true, updatedAt: '2026-11-22T10:00:00.000Z' },
    user: {
      name: 'João Silva',
      email: 'joao@example.com',
    },
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [
        DietaryRestrictions,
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
        provideRouter([]),
      ],
    });

    const fixture = TestBed.createComponent(DietaryRestrictions);
    component = fixture.componentInstance;

    httpTestingController = TestBed.inject(HttpTestingController);

    // Executa ngOnInit e inicia o carregamento das restrições.
    fixture.detectChanges();
  });

  afterEach(() => {
    httpTestingController.verify();
  });

  // --------------------------------------------------
  // LOAD RESTRICTIONS
  // --------------------------------------------------

  describe('Restrictions loading integration', () => {
    it('should load dietary restrictions through the real service', () => {
      const request = httpTestingController.expectOne(apiUrl);

      expect(request.request.method).toBe('GET');
      expect(request.request.withCredentials).toBe(true);

      request.flush(mockProfile);

      expect(component.restrictions()).toEqual([
        'Gluten',
        'Lactose',
      ]);
      expect(component.hasLoadedProfile()).toBe(true);
      expect(component.isLoading()).toBe(false);
      expect(component.errorMessage()).toBe('');
    });

    it('should display an error when the API fails to load restrictions', () => {
      const request = httpTestingController.expectOne(apiUrl);

      request.flush(
        { message: 'Internal server error' },
        {
          status: 500,
          statusText: 'Internal Server Error',
        },
      );

      expect(component.errorMessage()).toBe(
        'account.dietary.errors.load',
      );
      expect(component.isLoading()).toBe(false);
      expect(component.hasLoadedProfile()).toBe(false);
      expect(component.restrictions()).toEqual([]);
    });
  });

  // --------------------------------------------------
  // SAVE RESTRICTIONS
  // --------------------------------------------------

  describe('Restrictions update integration', () => {
    beforeEach(() => {
      // Carrega primeiro o perfil do cliente.
      const request = httpTestingController.expectOne(apiUrl);
      request.flush(mockProfile);
    });

    it('should save dietary restrictions through the real service', () => {
      component.newRestriction.set('Nuts');
      component.addRestriction();

      component.saveRestrictions();

      const request = httpTestingController.expectOne(apiUrl);

      expect(request.request.method).toBe('PATCH');
      expect(request.request.withCredentials).toBe(true);
      expect(request.request.body).toEqual({
        dietaryRestrictions: [
          'Gluten',
          'Lactose',
          'Nuts',
        ],
        dietaryConsent: true,
      });

      const updatedProfile: CustomerProfile = {
        ...mockProfile,
        dietaryRestrictions: [
          'Gluten',
          'Lactose',
          'Nuts',
        ],
      };

      request.flush(updatedProfile);

      expect(component.restrictions()).toEqual([
        'Gluten',
        'Lactose',
        'Nuts',
      ]);
      expect(successKeys()).toContain('account.dietary.saveSuccess');
      expect(component.errorMessage()).toBe('');
      expect(component.isSaving()).toBe(false);
    });

    it('should save the removal of a dietary restriction', () => {
      component.removeRestriction('Lactose');

      component.saveRestrictions();

      const request = httpTestingController.expectOne(apiUrl);

      expect(request.request.method).toBe('PATCH');
      expect(request.request.body).toEqual({
        dietaryRestrictions: ['Gluten'],
        dietaryConsent: true,
      });

      const updatedProfile: CustomerProfile = {
        ...mockProfile,
        dietaryRestrictions: ['Gluten'],
      };

      request.flush(updatedProfile);

      expect(component.restrictions()).toEqual(['Gluten']);
      expect(successKeys()).toContain('account.dietary.saveSuccess');
      expect(component.isSaving()).toBe(false);
    });

    it('should withdraw the consent only after confirmation', async () => {
      const confirm = TestBed.inject(ConfirmService);

      component.setConsent(false);
      const cancelled = component.saveRestrictions();
      confirm.answer(false);
      await cancelled;
      httpTestingController.expectNone(apiUrl);

      const confirmed = component.saveRestrictions();
      confirm.answer(true);
      await confirmed;

      const request = httpTestingController.expectOne(apiUrl);

      expect(request.request.body).toEqual({ dietaryConsent: false });

      request.flush({
        ...mockProfile,
        dietaryRestrictions: [],
        dietaryConsent: { granted: false, updatedAt: '2026-11-22T11:00:00.000Z' },
      });

      expect(component.restrictions()).toEqual([]);
      expect(component.consent()).toBe(false);
    });

    it('should display an error when the API fails to save restrictions', () => {
      component.newRestriction.set('Nuts');
      component.addRestriction();

      component.saveRestrictions();

      const request = httpTestingController.expectOne(apiUrl);

      expect(request.request.method).toBe('PATCH');

      request.flush(
        { message: 'Update failed' },
        {
          status: 500,
          statusText: 'Internal Server Error',
        },
      );

      expect(component.errorMessage()).toBe(
        'account.dietary.errors.update',
      );
      expect(successKeys()).toEqual([]);
      expect(component.isSaving()).toBe(false);
      expect(component.restrictions()).toEqual([
        'Gluten',
        'Lactose',
        'Nuts',
      ]);
    });
  });
});
