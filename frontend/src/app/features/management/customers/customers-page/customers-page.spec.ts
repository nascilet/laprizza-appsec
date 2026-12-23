import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { of, throwError } from 'rxjs';

import { Customers } from './customers-page';
import {
  CustomerManagementService,
  type ManagedCustomer,
} from '../customer-management.service';

describe('Customers', () => {
  let component: Customers;

  const mockCustomer: ManagedCustomer = {
    customerNumber: 'customer-1',
    userId: 'user-1',
    user: {
      name: 'João Silva',
      email: 'joao@example.com',
    },
    phoneNumber: '+351912345678',
    dietaryRestrictions: ['Gluten'],
    createdAt: '2026-01-01T10:00:00.000Z',
    updatedAt: '2026-01-02T10:00:00.000Z',
  };

  const mockCustomer2: ManagedCustomer = {
    ...mockCustomer,
    customerNumber: 'customer-2',
    userId: 'user-2',
    user: {
      name: 'Maria Santos',
      email: 'maria@example.com',
    },
    phoneNumber: '+351923456789',
    dietaryRestrictions: ['Lactose'],
  };

  const customerManagementService = {
    getCustomers: vi.fn(),
    updateCustomer: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();

    customerManagementService.getCustomers.mockReturnValue(
      of({
        count: 2,
        customers: [mockCustomer, mockCustomer2],
      }),
    );

    customerManagementService.updateCustomer.mockReturnValue(
      of(mockCustomer),
    );

    TestBed.configureTestingModule({
      providers: [
        {
          provide: CustomerManagementService,
          useValue: customerManagementService,
        },
      ],
    });

    component = TestBed.runInInjectionContext(
      () => new Customers(),
    );
  });

  // Initialisation

  describe('ngOnInit()', () => {
    it('should load customers when the component initializes', () => {
      component.ngOnInit();

      expect(
        customerManagementService.getCustomers,
      ).toHaveBeenCalledWith({});

      expect(component.customers()).toEqual([
        mockCustomer,
        mockCustomer2,
      ]);

      expect(component.count()).toBe(2);
      expect(component.isLoading()).toBe(false);
    });
  });

  // Load customers

  describe('loadCustomers()', () => {
    it('should load and update the customer list', () => {
      component.loadCustomers();

      expect(component.customers()).toEqual([
        mockCustomer,
        mockCustomer2,
      ]);

      expect(component.count()).toBe(2);
    });

    it('should display an error when loading fails', () => {
      customerManagementService.getCustomers.mockReturnValue(
        throwError(() => new Error('Server error')),
      );

      component.loadCustomers();

      expect(component.errorMessage()).toBe(
        'management.customers.loadError',
      );

      expect(component.isLoading()).toBe(false);
    });

    it('should not load customers if a request is already running', () => {
      component.isLoading.set(true);

      component.loadCustomers();

      expect(
        customerManagementService.getCustomers,
      ).not.toHaveBeenCalled();
    });
  });

  // Search customers

  describe('searchCustomers()', () => {
    it('should search customers using the provided filters', () => {
      component.searchName.set(' João Silva ');
      component.searchEmail.set(' joao@example.com ');
      component.searchPhoneNumber.set(' +351912345678 ');

      component.searchCustomers();

      expect(
        customerManagementService.getCustomers,
      ).toHaveBeenCalledWith({
        name: 'João Silva',
        email: 'joao@example.com',
        phoneNumber: '+351912345678',
      });
    });

    it('should omit empty search filters', () => {
      component.searchName.set('   ');
      component.searchEmail.set('');
      component.searchPhoneNumber.set(' ');

      component.searchCustomers();

      expect(
        customerManagementService.getCustomers,
      ).toHaveBeenCalledWith({
        name: undefined,
        email: undefined,
        phoneNumber: undefined,
      });
    });
  });

  // Clear search

  describe('clearSearch()', () => {
    it('should clear all search fields and reload customers', () => {
      component.searchName.set('João');
      component.searchEmail.set('joao@example.com');
      component.searchPhoneNumber.set('+351912345678');

      component.clearSearch();

      expect(component.searchName()).toBe('');
      expect(component.searchEmail()).toBe('');
      expect(component.searchPhoneNumber()).toBe('');

      expect(
        customerManagementService.getCustomers,
      ).toHaveBeenCalledWith({});
    });
  });

  // Start editing

  describe('startEditing()', () => {
    it('should populate the editing fields with customer data', () => {
      component.startEditing(mockCustomer);

      expect(component.editingCustomer()).toEqual(mockCustomer);
      expect(component.editPhoneNumber()).toBe('+351912345678');
      expect(component.editDietaryRestrictions()).toEqual(['Gluten']);
      expect(component.newRestriction()).toBe('');
    });

    it('should create an independent copy of dietary restrictions', () => {
      component.startEditing(mockCustomer);

      component.editDietaryRestrictions.update(items => [
        ...items,
        'Lactose',
      ]);

      expect(mockCustomer.dietaryRestrictions).toEqual(['Gluten']);
    });
  });

  // Cancel editing

  describe('cancelEditing()', () => {
    it('should clear the editing state and fields', () => {
      component.startEditing(mockCustomer);
      component.editErrorMessage.set('Some error');

      component.cancelEditing();

      expect(component.editingCustomer()).toBeNull();
      expect(component.editPhoneNumber()).toBe('');
      expect(component.editDietaryRestrictions()).toEqual([]);
      expect(component.newRestriction()).toBe('');
      expect(component.editErrorMessage()).toBe('');
    });
  });

  // Add dietary restrictions

  describe('addRestriction()', () => {
    beforeEach(() => {
      component.startEditing(mockCustomer);
    });

    it('should add a valid dietary restriction', () => {
      component.newRestriction.set('Lactose');

      component.addRestriction();

      expect(component.editDietaryRestrictions()).toEqual([
        'Gluten',
        'Lactose',
      ]);

      expect(component.newRestriction()).toBe('');
      expect(component.editErrorMessage()).toBe('');
    });

    it('should not add an empty restriction', () => {
      component.newRestriction.set('   ');

      component.addRestriction();

      expect(component.editDietaryRestrictions()).toEqual(['Gluten']);
    });

    it('should not add a duplicate restriction ignoring case', () => {
      component.newRestriction.set('gluten');

      component.addRestriction();

      expect(component.editDietaryRestrictions()).toEqual(['Gluten']);

      expect(component.editErrorMessage()).toBe(
        'management.customers.edit.errors.duplicateRestriction',
      );
    });

    it('should trim whitespace from a new restriction', () => {
      component.newRestriction.set('  Lactose  ');

      component.addRestriction();

      expect(component.editDietaryRestrictions()).toEqual([
        'Gluten',
        'Lactose',
      ]);
    });
  });

  // Remove dietary restrictions

  describe('removeRestriction()', () => {
    it('should remove the selected dietary restriction', () => {
      component.startEditing(mockCustomer);

      component.editDietaryRestrictions.set([
        'Gluten',
        'Lactose',
      ]);

      component.removeRestriction('Gluten');

      expect(component.editDietaryRestrictions()).toEqual([
        'Lactose',
      ]);
    });
  });

  // Save customer

  describe('saveCustomer()', () => {
    beforeEach(() => {
      component.startEditing(mockCustomer);
    });

    it('should not save when the phone number is empty', () => {
      component.editPhoneNumber.set('   ');

      component.saveCustomer();

      expect(
        customerManagementService.updateCustomer,
      ).not.toHaveBeenCalled();

      expect(component.editErrorMessage()).toBe(
        'management.customers.edit.errors.requiredPhone',
      );
    });

    it('should not save when no customer is being edited', () => {
      component.cancelEditing();

      component.saveCustomer();

      expect(
        customerManagementService.updateCustomer,
      ).not.toHaveBeenCalled();
    });

    it('should update the customer successfully', () => {
      const updatedCustomer: ManagedCustomer = {
        ...mockCustomer,
        phoneNumber: '+351934567890',
        dietaryRestrictions: ['Gluten', 'Lactose'],
      };

      customerManagementService.updateCustomer.mockReturnValue(
        of(updatedCustomer),
      );

      component.editPhoneNumber.set(' +351934567890 ');
      component.editDietaryRestrictions.set([
        'Gluten',
        'Lactose',
      ]);

      component.customers.set([
        mockCustomer,
        mockCustomer2,
      ]);

      component.saveCustomer();

      expect(
        customerManagementService.updateCustomer,
      ).toHaveBeenCalledWith('customer-1', {
        phoneNumber: '+351934567890',
        dietaryRestrictions: ['Gluten', 'Lactose'],
      });

      expect(component.customers()[0].phoneNumber).toBe(
        '+351934567890',
      );

      expect(component.customers()[0].dietaryRestrictions).toEqual([
        'Gluten',
        'Lactose',
      ]);

      expect(component.editingCustomer()).toBeNull();

      expect(component.successMessage()).toBe(
        'management.customers.edit.saveSuccess',
      );

      expect(component.isSaving()).toBe(false);
    });

    it('should display an error when updating fails', () => {
      customerManagementService.updateCustomer.mockReturnValue(
        throwError(() => new Error('Update failed')),
      );

      component.saveCustomer();

      expect(component.editErrorMessage()).toBe(
        'management.customers.edit.errors.update',
      );

      expect(component.isSaving()).toBe(false);
    });

    it('should not save again if a save operation is already running', () => {
      component.isSaving.set(true);

      component.saveCustomer();

      expect(
        customerManagementService.updateCustomer,
      ).not.toHaveBeenCalled();
    });
  });
});
