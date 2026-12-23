import { TestBed } from '@angular/core/testing';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import {
  provideHttpClient,
} from '@angular/common/http';

import {
  InvitationManagementService,
  Invitation,
  InvitationListResponse,
  InvitationActionResponse,
} from './invitation-management.service';

describe('InvitationManagementService', () => {
  let service: InvitationManagementService;
  let httpMock: HttpTestingController;

  const apiUrl = '/api/invitations';

  const mockInvitation: Invitation = {
    id: 'invitation-1',
    userId: 'user-1',
    email: 'staff@laprizza.pt',
    status: 'pending',
    expiresAt: '2026-11-20T12:00:00.000Z',
    createdBy: 'admin-1',
    createdAt: '2026-11-15T12:00:00.000Z',
    updatedAt: '2026-11-15T12:00:00.000Z',
    usedAt: null,
    revokedAt: null,
  };

  const mockInvitationListResponse: InvitationListResponse = {
    success: true,
    data: [mockInvitation],
  };

  const mockActionResponse: InvitationActionResponse = {
    success: true,
    message: 'Operation completed successfully.',
    data: {
      id: 'invitation-1',
    },
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        InvitationManagementService,
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });

    service = TestBed.inject(InvitationManagementService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  describe('Service initialization', () => {
    it('should be created', () => {
      expect(service).toBeTruthy();
    });
  });

  describe('getInvitations', () => {
    it('should send a GET request to the invitations endpoint', () => {
      service.getInvitations().subscribe();

      const request = httpMock.expectOne(apiUrl);

      expect(request.request.method).toBe('GET');

      request.flush(mockInvitationListResponse);
    });

    it('should include credentials in the request', () => {
      service.getInvitations().subscribe();

      const request = httpMock.expectOne(apiUrl);

      expect(request.request.withCredentials).toBe(true);

      request.flush(mockInvitationListResponse);
    });

    it('should return the invitation list response', () => {
      let response: InvitationListResponse | undefined;

      service.getInvitations().subscribe(result => {
        response = result;
      });

      const request = httpMock.expectOne(apiUrl);
      request.flush(mockInvitationListResponse);

      expect(response).toEqual(mockInvitationListResponse);
      expect(response?.data).toHaveLength(1);
      expect(response?.data[0]).toEqual(mockInvitation);
    });

    it('should return an empty list when the API has no invitations', () => {
      const emptyResponse: InvitationListResponse = {
        success: true,
        data: [],
      };

      let response: InvitationListResponse | undefined;

      service.getInvitations().subscribe(result => {
        response = result;
      });

      const request = httpMock.expectOne(apiUrl);
      request.flush(emptyResponse);

      expect(response).toEqual(emptyResponse);
      expect(response?.data).toHaveLength(0);
    });

    it('should propagate HTTP errors', () => {
      let receivedError: unknown;

      service.getInvitations().subscribe({
        error: error => {
          receivedError = error;
        },
      });

      const request = httpMock.expectOne(apiUrl);

      request.flush(
        { message: 'Internal server error' },
        {
          status: 500,
          statusText: 'Internal Server Error',
        },
      );

      expect(receivedError).toBeTruthy();
    });
  });

  describe('resendInvitation', () => {
    it('should send a POST request to the resend endpoint', () => {
      service.resendInvitation('invitation-1').subscribe();

      const request = httpMock.expectOne(
        `${apiUrl}/invitation-1/resend`,
      );

      expect(request.request.method).toBe('POST');

      request.flush(mockActionResponse);
    });

    it('should send an empty object as the request body', () => {
      service.resendInvitation('invitation-1').subscribe();

      const request = httpMock.expectOne(
        `${apiUrl}/invitation-1/resend`,
      );

      expect(request.request.body).toEqual({});

      request.flush(mockActionResponse);
    });

    it('should include credentials in the request', () => {
      service.resendInvitation('invitation-1').subscribe();

      const request = httpMock.expectOne(
        `${apiUrl}/invitation-1/resend`,
      );

      expect(request.request.withCredentials).toBe(true);

      request.flush(mockActionResponse);
    });

    it('should return the action response', () => {
      let response: InvitationActionResponse | undefined;

      service.resendInvitation('invitation-1').subscribe(result => {
        response = result;
      });

      const request = httpMock.expectOne(
        `${apiUrl}/invitation-1/resend`,
      );

      request.flush(mockActionResponse);

      expect(response).toEqual(mockActionResponse);
      expect(response?.success).toBe(true);
      expect(response?.message).toBe(
        'Operation completed successfully.',
      );
    });

    it('should encode special characters in the invitation ID', () => {
      const invitationId = 'invitation/id with spaces';
      const encodedId = encodeURIComponent(invitationId);

      service.resendInvitation(invitationId).subscribe();

      const request = httpMock.expectOne(
        `${apiUrl}/${encodedId}/resend`,
      );

      expect(request.request.method).toBe('POST');

      request.flush(mockActionResponse);
    });

    it('should propagate HTTP errors', () => {
      let receivedError: unknown;

      service.resendInvitation('invitation-1').subscribe({
        error: error => {
          receivedError = error;
        },
      });

      const request = httpMock.expectOne(
        `${apiUrl}/invitation-1/resend`,
      );

      request.flush(
        { message: 'Invitation could not be resent' },
        {
          status: 400,
          statusText: 'Bad Request',
        },
      );

      expect(receivedError).toBeTruthy();
    });
  });

  describe('revokeInvitation', () => {
    it('should send a PATCH request to the revoke endpoint', () => {
      service.revokeInvitation('invitation-1').subscribe();

      const request = httpMock.expectOne(
        `${apiUrl}/invitation-1/revoke`,
      );

      expect(request.request.method).toBe('PATCH');

      request.flush(mockActionResponse);
    });

    it('should send an empty object as the request body', () => {
      service.revokeInvitation('invitation-1').subscribe();

      const request = httpMock.expectOne(
        `${apiUrl}/invitation-1/revoke`,
      );

      expect(request.request.body).toEqual({});

      request.flush(mockActionResponse);
    });

    it('should include credentials in the request', () => {
      service.revokeInvitation('invitation-1').subscribe();

      const request = httpMock.expectOne(
        `${apiUrl}/invitation-1/revoke`,
      );

      expect(request.request.withCredentials).toBe(true);

      request.flush(mockActionResponse);
    });

    it('should return the action response', () => {
      let response: InvitationActionResponse | undefined;

      service.revokeInvitation('invitation-1').subscribe(result => {
        response = result;
      });

      const request = httpMock.expectOne(
        `${apiUrl}/invitation-1/revoke`,
      );

      request.flush(mockActionResponse);

      expect(response).toEqual(mockActionResponse);
      expect(response?.success).toBe(true);
      expect(response?.message).toBe(
        'Operation completed successfully.',
      );
    });

    it('should encode special characters in the invitation ID', () => {
      const invitationId = 'invitation/id with spaces';
      const encodedId = encodeURIComponent(invitationId);

      service.revokeInvitation(invitationId).subscribe();

      const request = httpMock.expectOne(
        `${apiUrl}/${encodedId}/revoke`,
      );

      expect(request.request.method).toBe('PATCH');

      request.flush(mockActionResponse);
    });

    it('should propagate HTTP errors', () => {
      let receivedError: unknown;

      service.revokeInvitation('invitation-1').subscribe({
        error: error => {
          receivedError = error;
        },
      });

      const request = httpMock.expectOne(
        `${apiUrl}/invitation-1/revoke`,
      );

      request.flush(
        { message: 'Invitation could not be revoked' },
        {
          status: 404,
          statusText: 'Not Found',
        },
      );

      expect(receivedError).toBeTruthy();
    });

  });
});
