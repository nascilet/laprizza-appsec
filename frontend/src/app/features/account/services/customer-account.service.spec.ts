
import { TestBed } from '@angular/core/testing';
import {
  provideHttpClient,
} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';

import { describe, beforeEach, afterEach, it, expect } from 'vitest';

import {
  CustomerAccountService,
  CustomerProfile,
} from './customer-account.service';

describe('CustomerAccountService', () => {
  let service: CustomerAccountService;
  let httpTestingController: HttpTestingController;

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
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });

    service = TestBed.inject(CustomerAccountService);
    httpTestingController = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTestingController.verify();
  });

  // --------------------------------------------------
  // GET MY PROFILE
  // --------------------------------------------------

  describe('getMyProfile', () => {
    it('should send a GET request to retrieve the customer profile', () => {
      service.getMyProfile().subscribe();

      const request = httpTestingController.expectOne(apiUrl);

      expect(request.request.method).toBe('GET');
      expect(request.request.url).toBe(apiUrl);

      request.flush(mockProfile);
    });

    it('should send the request with credentials enabled', () => {
      service.getMyProfile().subscribe();

      const request = httpTestingController.expectOne(apiUrl);

      expect(request.request.withCredentials).toBe(true);

      request.flush(mockProfile);
    });

    it('should return the customer profile received from the API', () => {
      let receivedProfile: CustomerProfile | undefined;

      service.getMyProfile().subscribe(profile => {
        receivedProfile = profile;
      });

      const request = httpTestingController.expectOne(apiUrl);

      request.flush(mockProfile);

      expect(receivedProfile).toEqual(mockProfile);
    });

    it('should propagate an HTTP error', () => {
      let receivedError: unknown;

      service.getMyProfile().subscribe({
        error: error => {
          receivedError = error;
        },
      });

      const request = httpTestingController.expectOne(apiUrl);

      request.flush(
        { message: 'Internal server error' },
        {
          status: 500,
          statusText: 'Internal Server Error',
        },
      );

      expect(receivedError).toBeDefined();
    });
  });

  // --------------------------------------------------
  // UPDATE MY PROFILE
  // --------------------------------------------------

  describe('updateMyProfile', () => {
    it('should send a PATCH request with the updated phone number', () => {
      const updateData = {
        phoneNumber: '+351923456789',
      };

      service.updateMyProfile(updateData).subscribe();

      const request = httpTestingController.expectOne(apiUrl);

      expect(request.request.method).toBe('PATCH');
      expect(request.request.body).toEqual(updateData);

      request.flush({
        ...mockProfile,
        phoneNumber: '+351923456789',
      });
    });

    it('should send a PATCH request with updated dietary restrictions', () => {
      const updateData = {
        dietaryRestrictions: ['Gluten', 'Nuts'],
      };

      service.updateMyProfile(updateData).subscribe();

      const request = httpTestingController.expectOne(apiUrl);

      expect(request.request.method).toBe('PATCH');
      expect(request.request.body).toEqual(updateData);

      request.flush({
        ...mockProfile,
        dietaryRestrictions: ['Gluten', 'Nuts'],
      });
    });

    it('should send a PATCH request with credentials enabled', () => {
      const updateData = {
        phoneNumber: '+351923456789',
      };

      service.updateMyProfile(updateData).subscribe();

      const request = httpTestingController.expectOne(apiUrl);

      expect(request.request.withCredentials).toBe(true);

      request.flush(mockProfile);
    });

    it('should return the updated customer profile received from the API', () => {
      const updatedProfile: CustomerProfile = {
        ...mockProfile,
        phoneNumber: '+351923456789',
        dietaryRestrictions: ['Gluten', 'Nuts'],
      };

      let receivedProfile: CustomerProfile | undefined;

      service.updateMyProfile({
        phoneNumber: '+351923456789',
        dietaryRestrictions: ['Gluten', 'Nuts'],
      }).subscribe(profile => {
        receivedProfile = profile;
      });

      const request = httpTestingController.expectOne(apiUrl);

      request.flush(updatedProfile);

      expect(receivedProfile).toEqual(updatedProfile);
    });

    it('should propagate an HTTP error when updating the profile fails', () => {
      let receivedError: unknown;

      service.updateMyProfile({
        phoneNumber: '+351923456789',
      }).subscribe({
        error: error => {
          receivedError = error;
        },
      });

      const request = httpTestingController.expectOne(apiUrl);

      request.flush(
        { message: 'Update failed' },
        {
          status: 500,
          statusText: 'Internal Server Error',
        },
      );

      expect(receivedError).toBeDefined();
    });
  });
});
