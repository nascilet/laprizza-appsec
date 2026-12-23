import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';

import { describe, beforeEach, afterEach, it, expect } from 'vitest';

import { Customers } from './customers-page';
import { ManagedCustomer } from '../customer-management.service';

describe('Customers Integration', () => {
  let component: Customers;
  let httpTestingController: HttpTestingController;

  const apiUrl = '/api/customers';

  const mockCustomer: ManagedCustomer = {
    customerNumber: 'customer-1',
    userId: 'user-1',
    user: {
      name: 'João Silva',
      email: 'joao@example.com',
    },
    phoneNumber: '+351912345678',
    dietaryRestrictions: ['Gluten', 'Lactose'],
    createdAt: '2026-11-01T10:00:00.000Z',
    updatedAt: '2026-11-01T10:00:00.000Z',
  };

  const mockCustomer2: ManagedCustomer = {
    customerNumber: 'customer-2',
    userId: 'user-2',
    user: {
      name: 'Maria Santos',
      email: 'maria@example.com',
    },
    phoneNumber: '+351923456789',
    dietaryRestrictions: [],
    createdAt: '2026-11-02T10:00:00.000Z',
    updatedAt: '2026-11-02T10:00:00.000Z',
  };

  const mockCustomerList = {
    count: 2,
    customers: [mockCustomer, mockCustomer2],
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [
        Customers,
        TranslocoTestingModule.forRoot({
          langs: { pt: {} },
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

    const fixture = TestBed.createComponent(Customers);
    component = fixture.componentInstance;
    httpTestingController = TestBed.inject(HttpTestingController);

    fixture.detectChanges();
  });

  afterEach(() => {
    httpTestingController.verify();
  });

  describe('Customer loading integration', () => {
    it('should load customers through the real service', () => {
      const request = httpTestingController.expectOne(apiUrl);

      expect(request.request.method).toBe('GET');
      expect(request.request.withCredentials).toBe(true);

      request.flush(mockCustomerList);

      expect(component.customers()).toEqual([
        mockCustomer,
        mockCustomer2,
      ]);
      expect(component.count()).toBe(2);
      expect(component.isLoading()).toBe(false);
      expect(component.errorMessage()).toBe('');
    });

    it('should display an error when the API fails to load customers', () => {
      const request = httpTestingController.expectOne(apiUrl);

      expect(request.request.method).toBe('GET');

      request.flush(
        { message: 'Internal server error' },
        {
          status: 500,
          statusText: 'Internal Server Error',
        },
      );

      expect(component.errorMessage()).toBe(
        'management.customers.loadError',
      );
      expect(component.isLoading()).toBe(false);
      expect(component.customers()).toEqual([]);
    });
  });

  describe('Customer search integration', () => {
    beforeEach(() => {
      const request = httpTestingController.expectOne(apiUrl);
      request.flush(mockCustomerList);
    });

    it('should search customers using the selected filters', () => {
      component.searchName.set(' João Silva ');
      component.searchEmail.set(' joao@example.com ');
      component.searchPhoneNumber.set(' +351912345678 ');

      component.searchCustomers();

      const request = httpTestingController.expectOne(`${apiUrl}/search`);

      expect(request.request.method).toBe('POST');
      expect(request.request.withCredentials).toBe(true);
      expect(request.request.body).toEqual({
        name: 'João Silva',
        email: 'joao@example.com',
        phoneNumber: '+351912345678',
      });

      request.flush({
        count: 1,
        customers: [mockCustomer],
      });

      expect(component.customers()).toEqual([mockCustomer]);
      expect(component.count()).toBe(1);
      expect(component.isLoading()).toBe(false);
    });

    it('should clear search filters and reload all customers', () => {
      component.searchName.set('João');
      component.searchEmail.set('joao@example.com');
      component.searchPhoneNumber.set('+351912345678');

      component.clearSearch();

      expect(component.searchName()).toBe('');
      expect(component.searchEmail()).toBe('');
      expect(component.searchPhoneNumber()).toBe('');

      const request = httpTestingController.expectOne(apiUrl);

      expect(request.request.method).toBe('GET');
      expect(request.request.params.keys()).toEqual([]);

      request.flush(mockCustomerList);

      expect(component.customers()).toEqual([
        mockCustomer,
        mockCustomer2,
      ]);
      expect(component.count()).toBe(2);
    });
  });

  describe('Customer update integration', () => {
    beforeEach(() => {
      const request = httpTestingController.expectOne(apiUrl);
      request.flush(mockCustomerList);
    });

    it('should update a customer through the real service', () => {
      component.startEditing(mockCustomer);

      component.editPhoneNumber.set(' +351911111111 ');
      component.editDietaryRestrictions.set([
        'Gluten',
        'Nuts',
      ]);

      component.saveCustomer();

      const request = httpTestingController.expectOne(
        `${apiUrl}/customer-1`,
      );

      expect(request.request.method).toBe('PATCH');
      expect(request.request.withCredentials).toBe(true);
      expect(request.request.body).toEqual({
        phoneNumber: '+351911111111',
        dietaryRestrictions: ['Gluten', 'Nuts'],
      });

      const updatedCustomer: ManagedCustomer = {
        ...mockCustomer,
        phoneNumber: '+351911111111',
        dietaryRestrictions: ['Gluten', 'Nuts'],
        updatedAt: '2026-11-15T12:00:00.000Z',
      };

      request.flush(updatedCustomer);

      expect(component.customers()[0]).toEqual(updatedCustomer);
      expect(component.customers()[1]).toEqual(mockCustomer2);
      expect(component.editingCustomer()).toBeNull();
      expect(component.successMessage()).toBe(
        'management.customers.edit.saveSuccess',
      );
      expect(component.editErrorMessage()).toBe('');
      expect(component.isSaving()).toBe(false);
    });

    it('should display an error when the API fails to update a customer', () => {
      component.startEditing(mockCustomer);

      component.editPhoneNumber.set('+351911111111');
      component.saveCustomer();

      const request = httpTestingController.expectOne(
        `${apiUrl}/customer-1`,
      );

      expect(request.request.method).toBe('PATCH');

      request.flush(
        { message: 'Update failed' },
        {
          status: 500,
          statusText: 'Internal Server Error',
        },
      );

      expect(component.editErrorMessage()).toBe(
        'management.customers.edit.errors.update',
      );
      expect(component.successMessage()).toBe('');
      expect(component.isSaving()).toBe(false);

      // O cliente original permanece na lista.
      expect(component.customers()[0]).toEqual(mockCustomer);

      // O formulário continua aberto para permitir nova tentativa.
      expect(component.editingCustomer()).toEqual(mockCustomer);
    });
  });
});
