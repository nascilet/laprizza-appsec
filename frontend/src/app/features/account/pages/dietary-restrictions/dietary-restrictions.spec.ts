import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { vi, describe, beforeEach, it, expect } from 'vitest';

import { DietaryRestrictions } from './dietary-restrictions';
import {
  CustomerAccountService,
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

describe('DietaryRestrictions', () => {
  let component: DietaryRestrictions;

  const mockProfile: CustomerProfile = {
    customerNumber: 'customer-1',
    userId: 'user-1',
    user: {
      name: 'João Silva',
      email: 'joao@example.com',
    },
    phoneNumber: '+351912345678',
    dietaryRestrictions: ['Gluten', 'Lactose'],
    addresses: [],
    marketingConsent: { granted: false, updatedAt: null },
  };

  const customerAccountServiceMock = {
    getMyProfile: vi.fn(),
    updateMyProfile: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();

    TestBed.configureTestingModule({
      providers: [
        {
          provide: CustomerAccountService,
          useValue: customerAccountServiceMock,
        },
      ],
    });

    component = TestBed.runInInjectionContext(
      () => new DietaryRestrictions(),
    );
  });

  // --------------------------------------------------
  // INITIALIZATION
  // --------------------------------------------------

  describe('ngOnInit', () => {
    it('should load restrictions on initialization', () => {
      customerAccountServiceMock.getMyProfile.mockReturnValue(
        of(mockProfile),
      );

      component.ngOnInit();

      expect(customerAccountServiceMock.getMyProfile).toHaveBeenCalled();
      expect(component.restrictions()).toEqual(['Gluten', 'Lactose']);
      expect(component.hasLoadedProfile()).toBe(true);
      expect(component.isLoading()).toBe(false);
    });
  });

  // --------------------------------------------------
  // LOAD RESTRICTIONS
  // --------------------------------------------------

  describe('loadRestrictions', () => {
    it('should load dietary restrictions successfully', () => {
      customerAccountServiceMock.getMyProfile.mockReturnValue(
        of(mockProfile),
      );

      component.loadRestrictions();

      expect(customerAccountServiceMock.getMyProfile).toHaveBeenCalled();
      expect(component.restrictions()).toEqual(['Gluten', 'Lactose']);
      expect(component.hasLoadedProfile()).toBe(true);
      expect(component.isLoading()).toBe(false);
      expect(component.errorMessage()).toBe('');
    });

    it('should create an independent copy of the restrictions', () => {
      customerAccountServiceMock.getMyProfile.mockReturnValue(
        of(mockProfile),
      );

      component.loadRestrictions();

      expect(component.restrictions()).not.toBe(
        mockProfile.dietaryRestrictions,
      );
      expect(component.restrictions()).toEqual(
        mockProfile.dietaryRestrictions,
      );
    });

    it('should set an error message when loading fails', () => {
      customerAccountServiceMock.getMyProfile.mockReturnValue(
        throwError(() => new Error('Load error')),
      );

      component.loadRestrictions();

      expect(component.errorMessage()).toBe(
        'account.dietary.errors.load',
      );
      expect(component.isLoading()).toBe(false);
      expect(component.hasLoadedProfile()).toBe(false);
    });

    it('should clear previous messages when loading', () => {
      component.errorMessage.set('Previous error');

      customerAccountServiceMock.getMyProfile.mockReturnValue(
        of(mockProfile),
      );

      component.loadRestrictions();

      expect(component.errorMessage()).toBe('');
      expect(successKeys()).toEqual([]);
    });
  });

  // --------------------------------------------------
  // ADD RESTRICTION
  // --------------------------------------------------

  describe('addRestriction', () => {
    it('should add a new restriction', () => {
      component.restrictions.set(['Gluten']);
      component.newRestriction.set('Lactose');

      component.addRestriction();

      expect(component.restrictions()).toEqual([
        'Gluten',
        'Lactose',
      ]);
      expect(component.newRestriction()).toBe('');
      expect(component.errorMessage()).toBe('');
      expect(successKeys()).toEqual([]);
    });

    it('should trim whitespace before adding a restriction', () => {
      component.newRestriction.set('  Lactose  ');

      component.addRestriction();

      expect(component.restrictions()).toEqual(['Lactose']);
      expect(component.newRestriction()).toBe('');
    });

    it('should not add an empty restriction', () => {
      component.newRestriction.set('   ');

      component.addRestriction();

      expect(component.restrictions()).toEqual([]);
      expect(component.newRestriction()).toBe('   ');
    });

    it('should not add a duplicate restriction', () => {
      component.restrictions.set(['Gluten']);
      component.newRestriction.set('Gluten');

      component.addRestriction();

      expect(component.restrictions()).toEqual(['Gluten']);
      expect(component.errorMessage()).toBe(
        'account.dietary.errors.duplicate',
      );
      expect(successKeys()).toEqual([]);
    });

    it('should detect duplicates without considering uppercase or lowercase', () => {
      component.restrictions.set(['Gluten']);
      component.newRestriction.set('GLUTEN');

      component.addRestriction();

      expect(component.restrictions()).toEqual(['Gluten']);
      expect(component.errorMessage()).toBe(
        'account.dietary.errors.duplicate',
      );
    });

    it('should clear previous messages when adding a valid restriction', () => {
      component.errorMessage.set('Previous error');
      component.newRestriction.set('Lactose');

      component.addRestriction();

      expect(component.errorMessage()).toBe('');
      expect(successKeys()).toEqual([]);
    });
  });

  // --------------------------------------------------
  // REMOVE RESTRICTION
  // --------------------------------------------------

  describe('removeRestriction', () => {
    it('should remove the selected restriction', () => {
      component.restrictions.set(['Gluten', 'Lactose']);

      component.removeRestriction('Gluten');

      expect(component.restrictions()).toEqual(['Lactose']);
    });

    it('should not change the list when the restriction does not exist', () => {
      component.restrictions.set(['Gluten']);

      component.removeRestriction('Lactose');

      expect(component.restrictions()).toEqual(['Gluten']);
    });

    it('should clear previous messages when removing a restriction', () => {
      component.restrictions.set(['Gluten']);
      component.errorMessage.set('Previous error');

      component.removeRestriction('Gluten');

      expect(component.errorMessage()).toBe('');
      expect(successKeys()).toEqual([]);
    });
  });

  // --------------------------------------------------
  // SAVE RESTRICTIONS
  // --------------------------------------------------

  describe('saveRestrictions', () => {
    it('should save dietary restrictions successfully', () => {
      const updatedProfile: CustomerProfile = {
        ...mockProfile,
        dietaryRestrictions: ['Gluten', 'Lactose', 'Nuts'],
      };

      component.consent.set(true);
      component.restrictions.set(['Gluten', 'Lactose', 'Nuts']);

      customerAccountServiceMock.updateMyProfile.mockReturnValue(
        of(updatedProfile),
      );

      component.saveRestrictions();

      expect(
        customerAccountServiceMock.updateMyProfile,
      ).toHaveBeenCalledWith({
        dietaryRestrictions: ['Gluten', 'Lactose', 'Nuts'],
        dietaryConsent: true,
      });

      expect(component.restrictions()).toEqual([
        'Gluten',
        'Lactose',
        'Nuts',
      ]);
      expect(successKeys()).toContain('account.dietary.saveSuccess');
      expect(component.errorMessage()).toBe('');
      expect(component.isSaving()).toBe(false);
    });

    it('should set an error message when saving fails', () => {
      component.consent.set(true);
      component.restrictions.set(['Gluten']);

      customerAccountServiceMock.updateMyProfile.mockReturnValue(
        throwError(() => new Error('Save error')),
      );

      component.saveRestrictions();

      expect(
        customerAccountServiceMock.updateMyProfile,
      ).toHaveBeenCalledWith({
        dietaryRestrictions: ['Gluten'],
        dietaryConsent: true,
      });

      expect(component.errorMessage()).toBe(
        'account.dietary.errors.update',
      );
      expect(successKeys()).toEqual([]);
      expect(component.isSaving()).toBe(false);
    });

    it('should clear previous messages before saving', () => {
      component.errorMessage.set('Previous error');

      customerAccountServiceMock.updateMyProfile.mockReturnValue(
        of(mockProfile),
      );

      component.saveRestrictions();

      expect(component.errorMessage()).toBe('');
      expect(successKeys()).toContain('account.dietary.saveSuccess');
    });

    it('should not send restrictions without explicit consent (GDP01)', () => {
      component.restrictions.set(['Gluten']);

      component.saveRestrictions();

      expect(customerAccountServiceMock.updateMyProfile).not.toHaveBeenCalled();
      expect(component.errorMessage()).toBe(
        'account.dietary.errors.consentRequired',
      );
    });

    it('should allow removing every restriction without consent', () => {
      customerAccountServiceMock.updateMyProfile.mockReturnValue(
        of({ ...mockProfile, dietaryRestrictions: [] }),
      );
      component.restrictions.set([]);

      component.saveRestrictions();

      expect(customerAccountServiceMock.updateMyProfile).toHaveBeenCalledWith({
        dietaryRestrictions: [],
      });
    });

    it('should never tick the consent by default', () => {
      customerAccountServiceMock.getMyProfile.mockReturnValue(of(mockProfile));

      component.loadRestrictions();

      expect(component.consent()).toBe(false);
    });
  });

  // --------------------------------------------------
  // NEW RESTRICTION VALUE GETTER AND SETTER
  // --------------------------------------------------

  describe('newRestrictionValue', () => {
    it('should return the current new restriction value', () => {
      component.newRestriction.set('Lactose');

      expect(component.newRestrictionValue).toBe('Lactose');
    });

    it('should update the new restriction value', () => {
      component.newRestrictionValue = 'Nuts';

      expect(component.newRestriction()).toBe('Nuts');
    });
  });
});
