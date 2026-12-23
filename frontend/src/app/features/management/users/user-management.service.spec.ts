import { TestBed } from '@angular/core/testing';
import {
  provideHttpClient,
} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';

import { describe, it, expect, beforeEach, afterEach } from 'vitest';

import {
  UserManagementService,
  type ManagedUser,
  type UserListResponse,
} from './user-management.service';

describe('UserManagementService', () => {
  let service: UserManagementService;
  let httpMock: HttpTestingController;

  const apiUrl = '/api/users';

  const mockUser: ManagedUser = {
    id: 'user-1',
    name: 'Ana Silva',
    email: 'ana@example.com',
    roles: ['Customer'],
    active: true,
    activatedAt: '2026-10-01T10:00:00.000Z',
    createdAt: '2026-09-20T10:00:00.000Z',
    updatedAt: '2026-10-01T10:00:00.000Z',
  };

  const mockUsersResponse: UserListResponse = {
    count: 1,
    users: [mockUser],
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });

    service = TestBed.inject(UserManagementService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  describe('getUsers', () => {
    it('should retrieve all users', () => {
      service.getUsers().subscribe(response => {
        expect(response).toEqual(mockUsersResponse);
      });

      const request = httpMock.expectOne(apiUrl);

      expect(request.request.method).toBe('GET');
      expect(request.request.withCredentials).toBe(true);

      request.flush(mockUsersResponse);
    });
  });

  describe('getUserById', () => {
    it('should retrieve a user by ID', () => {
      service.getUserById('user-1').subscribe(response => {
        expect(response).toEqual(mockUser);
      });

      const request = httpMock.expectOne(
        `${apiUrl}/user-1`,
      );

      expect(request.request.method).toBe('GET');
      expect(request.request.withCredentials).toBe(true);

      request.flush(mockUser);
    });

    it('should encode the user ID in the request URL', () => {
      const userId = 'user/with spaces';

      service.getUserById(userId).subscribe();

      const request = httpMock.expectOne(
        `${apiUrl}/${encodeURIComponent(userId)}`,
      );

      expect(request.request.method).toBe('GET');

      request.flush(mockUser);
    });
  });

  describe('updateUserRoles', () => {
    it('should update a user roles', () => {
      const data = {
        roles: ['Customer', 'Manager'],
      };

      const updatedUser: ManagedUser = {
        ...mockUser,
        roles: data.roles,
      };

      service.updateUserRoles('user-1', data).subscribe(response => {
        expect(response).toEqual(updatedUser);
      });

      const request = httpMock.expectOne(
        `${apiUrl}/user-1/roles`,
      );

      expect(request.request.method).toBe('PATCH');
      expect(request.request.body).toEqual(data);
      expect(request.request.withCredentials).toBe(true);

      request.flush(updatedUser);
    });

    it('should encode the user ID in the request URL', () => {
      const userId = 'user/with spaces';

      service.updateUserRoles(userId, {
        roles: ['Manager'],
      }).subscribe();

      const request = httpMock.expectOne(
        `${apiUrl}/${encodeURIComponent(userId)}/roles`,
      );

      expect(request.request.method).toBe('PATCH');

      request.flush(mockUser);
    });
  });

  describe('updateUserStatus', () => {
    it('should update a user account status', () => {
      const data = {
        active: false,
      };

      const updatedUser: ManagedUser = {
        ...mockUser,
        active: false,
      };

      service.updateUserStatus('user-1', data).subscribe(response => {
        expect(response).toEqual(updatedUser);
      });

      const request = httpMock.expectOne(
        `${apiUrl}/user-1/status`,
      );

      expect(request.request.method).toBe('PATCH');
      expect(request.request.body).toEqual(data);
      expect(request.request.withCredentials).toBe(true);

      request.flush(updatedUser);
    });

    it('should encode the user ID in the request URL', () => {
      const userId = 'user/with spaces';

      service.updateUserStatus(userId, {
        active: true,
      }).subscribe();

      const request = httpMock.expectOne(
        `${apiUrl}/${encodeURIComponent(userId)}/status`,
      );

      expect(request.request.method).toBe('PATCH');

      request.flush(mockUser);
    });
  });
});
