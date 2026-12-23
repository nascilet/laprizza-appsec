import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { of, throwError } from 'rxjs';

import { Addresses } from './addresses';
import {
  CustomerAccountService,
  type CustomerProfile,
} from '../../services/customer-account.service';
import { FeedbackService } from '../../../../core/feedback/feedback.service';
import { ConfirmService } from '../../../../core/feedback/confirm.service';

function successKeys(): string[] {
  return TestBed.inject(FeedbackService)
    .messages()
    .filter(message => message.kind === 'success')
    .map(message => message.messageKey);
}

// GDP01: the Customer's addresses, in a page of their own.
describe('Addresses', () => {
  let component: Addresses;

  const mockProfile: CustomerProfile = {
    customerNumber: 'customer-1',
    userId: 'user-1',
    user: { name: 'João Silva', email: 'joao@example.com' },
    phoneNumber: '+351912345678',
    dietaryRestrictions: [],
    addresses: [],
    marketingConsent: { granted: false, updatedAt: null },
  };

  const customerAccountService = {
    getMyProfile: vi.fn(),
    updateMyProfile: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    customerAccountService.getMyProfile.mockReturnValue(of(mockProfile));
    customerAccountService.updateMyProfile.mockReturnValue(of(mockProfile));

    TestBed.configureTestingModule({
      providers: [{ provide: CustomerAccountService, useValue: customerAccountService }],
    });

    component = TestBed.runInInjectionContext(() => new Addresses());
  });

  it('loads the addresses of the signed-in customer', () => {
    component.ngOnInit();

    expect(customerAccountService.getMyProfile).toHaveBeenCalledTimes(1);
    expect(component.profile()).toEqual(mockProfile);
  });

  it('explains when the addresses cannot be loaded', () => {
    customerAccountService.getMyProfile.mockReturnValue(throwError(() => new Error('down')));

    component.loadProfile();

    expect(component.loadErrorKey()).toBe('account.personal.errors.load');
    expect(component.isLoading()).toBe(false);
  });

  describe('adding and removing', () => {
    const home = { street: 'Rua de Santa Catarina, 123', city: 'Porto', postalCode: '4000-447' };

    beforeEach(() => {
      component.profile.set({ ...mockProfile, addresses: [home] });
    });

    function fill(street: string, postalCode: string, city: string): void {
      component.addressForm.setValue({ street, postalCode, city });
    }

    it('should open the form with "Add a new address" and close it, cleared, on cancel', () => {
      component.adding.set(true);
      fill('Rua Nova, 1', '4000-001', 'Porto');

      component.cancelAdding();

      expect(component.adding()).toBe(false);
      expect(component.addressForm.getRawValue().street).toBe('');
    });

    it('should not send an incomplete address and should mark the fields', () => {
      fill('', '', '');

      component.addAddress();

      expect(customerAccountService.updateMyProfile).not.toHaveBeenCalled();
      expect(component.addressForm.controls.street.touched).toBe(true);
    });

    it('should reject an invalid postal code before sending it', () => {
      fill('Avenida da Boavista, 10', '4100#12', 'Porto');

      component.addAddress();

      expect(component.addressForm.controls.postalCode.hasError('pattern')).toBe(true);
      expect(customerAccountService.updateMyProfile).not.toHaveBeenCalled();
    });

    it('should reject an address that is already saved, ignoring case', () => {
      fill('rua de santa catarina, 123', '4000-447', 'PORTO');

      component.addAddress();

      expect(component.addressErrorKey()).toBe('account.personal.addresses.duplicate');
      expect(customerAccountService.updateMyProfile).not.toHaveBeenCalled();
    });

    it('should add an address, keeping the existing ones, and clear the form', () => {
      const work = { street: 'Avenida da Boavista, 10', postalCode: '4100-112', city: 'Porto' };
      customerAccountService.updateMyProfile.mockReturnValue(of({ ...mockProfile, addresses: [home, work] }));
      fill(work.street, '4100-112', work.city);

      component.addAddress();

      expect(customerAccountService.updateMyProfile).toHaveBeenCalledWith({ addresses: [home, work] });
      expect(component.profile()?.addresses).toEqual([home, work]);
      expect(component.addressForm.getRawValue().street).toBe('');
      expect(successKeys()).toContain('account.personal.addresses.added');
      // Saved, the form closes again.
      expect(component.adding()).toBe(false);
    });

    it('should keep the typed address when saving fails', () => {
      customerAccountService.updateMyProfile.mockReturnValue(throwError(() => new Error('down')));
      fill('Avenida da Boavista, 10', '4100-112', 'Porto');

      component.addAddress();

      expect(component.addressErrorKey()).toBe('account.personal.addresses.saveError');
      expect(component.addressForm.getRawValue().street).toBe('Avenida da Boavista, 10');
      expect(component.savingAddresses()).toBe(false);
    });

    it('should remove an address only after confirmation', async () => {
      const confirm = vi.spyOn(TestBed.inject(ConfirmService), 'confirm');
      customerAccountService.updateMyProfile.mockReturnValue(of({ ...mockProfile, addresses: [] }));

      confirm.mockResolvedValue(false);
      await component.removeAddress(home);
      expect(customerAccountService.updateMyProfile).not.toHaveBeenCalled();

      confirm.mockResolvedValue(true);
      await component.removeAddress(home);
      expect(customerAccountService.updateMyProfile).toHaveBeenCalledWith({ addresses: [] });
      expect(component.profile()?.addresses).toEqual([]);
    });
  });
});
