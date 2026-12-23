import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { of, throwError } from 'rxjs';

import { PersonalInformation } from './personal-information';
import {
  CustomerAccountService,
  type CustomerProfile,
} from '../../services/customer-account.service';
import { FeedbackService } from '../../../../core/feedback/feedback.service';
import { AuthService } from '../../../../core/auth/auth.service';

// Success messages go through the shared FeedbackService (WEB04).
function successKeys(): string[] {
  return TestBed.inject(FeedbackService)
    .messages()
    .filter(message => message.kind === 'success')
    .map(message => message.messageKey);
}

// "My details": the details, the phone number and the optional marketing
// consent (GDP01) in one form saved with "Update details".
describe('PersonalInformation', () => {
  let component: PersonalInformation;

  const mockProfile: CustomerProfile = {
    customerNumber: 'customer-1',
    userId: 'user-1',
    user: { name: 'João Silva', email: 'joao@example.com' },
    phoneNumber: '+351912345678',
    dietaryRestrictions: ['Gluten'],
    addresses: [],
    marketingConsent: { granted: false, updatedAt: null },
  };

  const auth = {
    updateMyName: vi.fn(),
  };

  const customerAccountService = {
    getMyProfile: vi.fn(),
    updateMyProfile: vi.fn(),
    updateMyMarketingConsent: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    customerAccountService.getMyProfile.mockReturnValue(of(mockProfile));
    customerAccountService.updateMyProfile.mockImplementation(({ phoneNumber }) => of({ ...mockProfile, phoneNumber }));
    customerAccountService.updateMyMarketingConsent.mockImplementation(granted =>
      of({ ...mockProfile, marketingConsent: { granted, updatedAt: '2026-12-15T10:00:00.000Z' } }));

    auth.updateMyName.mockImplementation((name: string) => of({ id: 'user-1', name, email: 'joao@example.com', roles: ['Customer'] }));

    TestBed.configureTestingModule({
      providers: [
        { provide: CustomerAccountService, useValue: customerAccountService },
        { provide: AuthService, useValue: auth },
      ],
    });

    component = TestBed.runInInjectionContext(() => new PersonalInformation());
  });

  describe('loading', () => {
    it('shows the profile, its phone number and the stored consent choice', () => {
      customerAccountService.getMyProfile.mockReturnValue(of({ ...mockProfile, marketingConsent: { granted: true, updatedAt: null } }));

      component.ngOnInit();

      expect(component.profile()?.user.name).toBe('João Silva');
      expect(component.phoneNumber()).toBe('+351912345678');
      expect(component.marketing()).toBe(true);
      expect(component.hasChanges()).toBe(false);
    });

    it('never shows the marketing consent as granted by default (AA07)', () => {
      customerAccountService.getMyProfile.mockReturnValue(of({ ...mockProfile, marketingConsent: undefined as never }));

      component.loadProfile();

      expect(component.marketing()).toBe(false);
    });

    it('explains when the profile cannot be loaded', () => {
      customerAccountService.getMyProfile.mockReturnValue(throwError(() => new Error('down')));

      component.loadProfile();

      expect(component.errorMessage()).toBe('account.personal.errors.load');
      expect(component.isLoading()).toBe(false);
    });

    it('does not load twice at the same time', () => {
      component.isLoading.set(true);

      component.loadProfile();

      expect(customerAccountService.getMyProfile).not.toHaveBeenCalled();
    });
  });

  describe('"Update details"', () => {
    beforeEach(() => component.ngOnInit());

    it('sends nothing when nothing changed', () => {
      component.save();

      expect(customerAccountService.updateMyProfile).not.toHaveBeenCalled();
      expect(customerAccountService.updateMyMarketingConsent).not.toHaveBeenCalled();
    });

    it('saves a new phone number only', () => {
      component.phoneNumberValue = ' +351923456789 ';

      component.save();

      expect(customerAccountService.updateMyProfile).toHaveBeenCalledWith({ phoneNumber: '+351923456789' });
      expect(customerAccountService.updateMyMarketingConsent).not.toHaveBeenCalled();
      expect(component.profile()?.phoneNumber).toBe('+351923456789');
      expect(successKeys()).toContain('account.personal.saveSuccess');
    });

    it('saves a new name only, through the user account', () => {
      component.nameValue = '  João Pedro Silva ';

      component.save();

      expect(auth.updateMyName).toHaveBeenCalledWith('João Pedro Silva');
      expect(customerAccountService.updateMyProfile).not.toHaveBeenCalled();
      expect(component.profile()?.user.name).toBe('João Pedro Silva');
      expect(component.hasChanges()).toBe(false);
    });

    it('refuses an empty name before sending anything', () => {
      component.name.set('  ');

      component.save();

      expect(component.errorMessage()).toBe('account.personal.errors.requiredName');
      expect(auth.updateMyName).not.toHaveBeenCalled();
    });

    it('grants or withdraws the marketing consent only', () => {
      component.marketing.set(true);

      component.save();

      expect(customerAccountService.updateMyMarketingConsent).toHaveBeenCalledWith(true);
      expect(customerAccountService.updateMyProfile).not.toHaveBeenCalled();
      expect(component.profile()?.marketingConsent.granted).toBe(true);
    });

    it('refuses an empty phone number before sending anything', () => {
      component.phoneNumber.set('   ');

      component.save();

      expect(component.errorMessage()).toBe('account.personal.errors.requiredPhone');
      expect(customerAccountService.updateMyProfile).not.toHaveBeenCalled();
    });

    it('keeps the form as typed when saving fails', () => {
      customerAccountService.updateMyProfile.mockReturnValue(throwError(() => new Error('down')));
      component.phoneNumber.set('+351923456789');

      component.save();

      expect(component.errorMessage()).toBe('account.personal.errors.update');
      expect(component.phoneNumber()).toBe('+351923456789');
      expect(component.isSaving()).toBe(false);
    });

    it('does not save twice at the same time', () => {
      component.phoneNumber.set('+351923456789');
      component.isSaving.set(true);

      component.save();

      expect(customerAccountService.updateMyProfile).not.toHaveBeenCalled();
    });
  });
});
