import { TestBed } from '@angular/core/testing';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  CustomerManagementService,
  type ManagedCustomer,
} from './customer-management.service';

describe('CustomerManagementService', () => {
  let service: CustomerManagementService;
  let httpMock: HttpTestingController;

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

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });

    service = TestBed.inject(CustomerManagementService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  // GET /api/customers

  describe('getCustomers()', () => {
    it('should retrieve all customers', () => {
      const mockResponse = {
        count: 1,
        customers: [mockCustomer],
      };

      service.getCustomers().subscribe(response => {
        expect(response.count).toBe(1);
        expect(response.customers).toEqual([mockCustomer]);
      });

      const request = httpMock.expectOne('/api/customers');

      expect(request.request.method).toBe('GET');
      expect(request.request.withCredentials).toBe(true);

      request.flush(mockResponse);
    });

    it('should send the search filters in the body, not in the URL', () => {
      service.getCustomers({
        name: 'João Silva',
        email: 'joao@example.com',
        phoneNumber: '+351912345678',
      }).subscribe();

      const request = httpMock.expectOne('/api/customers/search');

      expect(request.request.method).toBe('POST');
      expect(request.request.params.keys()).toHaveLength(0);
      expect(request.request.body).toEqual({
        name: 'João Silva',
        email: 'joao@example.com',
        phoneNumber: '+351912345678',
      });

      request.flush({
        count: 0,
        customers: [],
      });
    });

    it('should trim whitespace from search filters', () => {
      service.getCustomers({
        name: '  João Silva  ',
        email: '  joao@example.com  ',
        phoneNumber: '  +351912345678  ',
      }).subscribe();

      const request = httpMock.expectOne('/api/customers/search');

      expect(request.request.method).toBe('POST');
      expect(request.request.params.keys()).toHaveLength(0);
      expect(request.request.body).toEqual({
        name: 'João Silva',
        email: 'joao@example.com',
        phoneNumber: '+351912345678',
      });

      request.flush({
        count: 0,
        customers: [],
      });
    });

    it('should not send empty search filters', () => {
      service.getCustomers({
        name: '   ',
        email: '',
        phoneNumber: ' ',
      }).subscribe();

      const request = httpMock.expectOne('/api/customers');

      expect(request.request.params.keys()).toHaveLength(0);

      request.flush({
        count: 0,
        customers: [],
      });
    });
  });

  // GET /api/customers/:customerNumber

  describe('getCustomerById()', () => {
    it('should retrieve a customer by ID', () => {
      service.getCustomerById('customer-1').subscribe(customer => {
        expect(customer).toEqual(mockCustomer);
      });

      const request = httpMock.expectOne('/api/customers/customer-1');

      expect(request.request.method).toBe('GET');
      expect(request.request.withCredentials).toBe(true);

      request.flush(mockCustomer);
    });

    it('should encode the customer ID in the URL', () => {
      service.getCustomerById('customer 1').subscribe();

      const request = httpMock.expectOne(
        '/api/customers/customer%201',
      );

      expect(request.request.method).toBe('GET');

      request.flush(mockCustomer);
    });
  });

  // PATCH /api/customers/:customerNumber

  describe('updateCustomer()', () => {
    it('should update a customer with the provided data', () => {
      const updates = {
        phoneNumber: '+351934567890',
        dietaryRestrictions: ['Gluten', 'Lactose'],
      };

      const updatedCustomer: ManagedCustomer = {
        ...mockCustomer,
        ...updates,
      };

      service.updateCustomer('customer-1', updates).subscribe(customer => {
        expect(customer).toEqual(updatedCustomer);
      });

      const request = httpMock.expectOne(
        '/api/customers/customer-1',
      );

      expect(request.request.method).toBe('PATCH');
      expect(request.request.body).toEqual(updates);
      expect(request.request.withCredentials).toBe(true);

      request.flush(updatedCustomer);
    });

    it('should encode the customer ID in the update URL', () => {
      service.updateCustomer('customer 1', {
        phoneNumber: '+351934567890',
      }).subscribe();

      const request = httpMock.expectOne(
        '/api/customers/customer%201',
      );

      expect(request.request.method).toBe('PATCH');

      request.flush({
        ...mockCustomer,
        phoneNumber: '+351934567890',
      });
    });
  });
});
