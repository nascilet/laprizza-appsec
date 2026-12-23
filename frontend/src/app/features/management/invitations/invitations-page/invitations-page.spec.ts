
import { Pipe, PipeTransform } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { of, throwError } from 'rxjs';
import { TranslocoPipe } from '@jsverse/transloco';

import { Invitations } from './invitations-page';
import { ConfirmService } from '../../../../core/feedback/confirm.service';

import {
  InvitationManagementService,
  type Invitation,
  type InvitationListResponse,
  type InvitationActionResponse,
} from '../invitation-management.service';

// Pipe simplificado para os testes.
// Evita inicializar o TranslocoService.
@Pipe({
  name: 'transloco',
  standalone: true,
})
class MockTranslocoPipe implements PipeTransform {
  transform(value: string): string {
    return value;
  }
}

describe('Invitations', () => {
  let fixture: ComponentFixture<Invitations>;
  let component: Invitations;

  let invitationService: {
    getInvitations: ReturnType<typeof vi.fn>;
    resendInvitation: ReturnType<typeof vi.fn>;
    revokeInvitation: ReturnType<typeof vi.fn>;
  };

  let confirmSpy: ReturnType<typeof vi.spyOn>;

  const createInvitation = (
    overrides: Partial<Invitation> = {},
  ): Invitation => ({
    id: 'invitation-1',
    userId: 'user-1',
    email: 'customer@example.com',
    status: 'pending',
    expiresAt: '2026-12-01T12:00:00.000Z',
    createdBy: 'admin-1',
    createdAt: '2026-11-16T10:00:00.000Z',
    updatedAt: '2026-11-16T10:00:00.000Z',
    usedAt: null,
    revokedAt: null,
    ...overrides,
  });

  const invitations: Invitation[] = [
    createInvitation({
      id: 'invitation-1',
      email: 'alice@example.com',
      status: 'pending',
    }),
    createInvitation({
      id: 'invitation-2',
      email: 'bob@example.com',
      status: 'expired',
    }),
    createInvitation({
      id: 'invitation-3',
      email: 'carol@example.com',
      status: 'used',
      usedAt: '2026-11-15T10:00:00.000Z',
    }),
    createInvitation({
      id: 'invitation-4',
      email: 'david@example.com',
      status: 'revoked',
      revokedAt: '2026-11-15T11:00:00.000Z',
    }),
    createInvitation({
      id: 'invitation-5',
      email: 'alice.other@example.com',
      status: 'pending',
    }),
  ];

  const listResponse: InvitationListResponse = {
    success: true,
    data: invitations,
  };

  const actionResponse: InvitationActionResponse = {
    success: true,
    message: 'Operation completed successfully.',
    data: {},
  };

  const createComponent = () => {
    fixture = TestBed.createComponent(Invitations);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };

  beforeEach(async () => {
    TestBed.resetTestingModule();

    invitationService = {
      getInvitations: vi.fn().mockReturnValue(of(listResponse)),
      resendInvitation: vi.fn().mockReturnValue(of(actionResponse)),
      revokeInvitation: vi.fn().mockReturnValue(of(actionResponse)),
    };

    await TestBed.configureTestingModule({
      imports: [Invitations],
      providers: [
        {
          provide: InvitationManagementService,
          useValue: invitationService,
        },
      ],
    })
      .overrideComponent(Invitations, {
        remove: {
          imports: [TranslocoPipe],
        },
        add: {
          imports: [MockTranslocoPipe],
        },
      })
      .compileComponents();
  });

  afterEach(() => {
    fixture?.destroy();
    vi.restoreAllMocks();
  });

  // ==========================================
  // INITIALIZATION
  // ==========================================

  describe('Initialization', () => {
    it('should create the component', () => {
      createComponent();

      expect(component).toBeTruthy();
    });

    it('should load invitations on initialization', () => {
      createComponent();

      expect(invitationService.getInvitations).toHaveBeenCalledTimes(1);
    });

    it('should display the invitations returned by the service', () => {
      createComponent();

      expect(component.invitations()).toEqual(invitations);
    });

    it('should initialize with empty messages', () => {
      createComponent();

      expect(component.errorMessage()).toBe('');
      expect(component.successMessage()).toBe('');
    });

    it('should finish loading after a successful response', () => {
      createComponent();

      expect(component.isLoading()).toBe(false);
    });

    it('should display an error when loading invitations fails', () => {
      invitationService.getInvitations.mockReturnValue(
        throwError(() => ({
          error: {
            message: 'Unable to load invitations.',
          },
        })),
      );

      createComponent();

      expect(component.errorMessage()).toBe(
        'Unable to load invitations.',
      );
      expect(component.isLoading()).toBe(false);
    });

    it('should use the fallback error key when no server message is available', () => {
      invitationService.getInvitations.mockReturnValue(
        throwError(() => ({})),
      );

      createComponent();

      expect(component.errorMessage()).toBe(
        'management.invitations.loadError',
      );
    });
  });

  // ==========================================
  // INVITATION STATISTICS
  // ==========================================

  describe('Invitation statistics', () => {
    beforeEach(() => {
      createComponent();
    });

    it('should calculate the total number of invitations', () => {
      expect(component.totalInvitationsCount()).toBe(5);
    });

    it('should calculate the number of pending invitations', () => {
      expect(component.pendingInvitationsCount()).toBe(2);
    });

    it('should calculate the number of expired invitations', () => {
      expect(component.expiredInvitationsCount()).toBe(1);
    });

    it('should calculate the number of used invitations', () => {
      expect(component.usedInvitationsCount()).toBe(1);
    });

    it('should return zero counts when there are no invitations', () => {
      component.invitations.set([]);

      expect(component.totalInvitationsCount()).toBe(0);
      expect(component.pendingInvitationsCount()).toBe(0);
      expect(component.expiredInvitationsCount()).toBe(0);
      expect(component.usedInvitationsCount()).toBe(0);
    });

    it('should update statistics when invitations change', () => {
      component.invitations.set([
        createInvitation({ id: 'new-1', status: 'pending' }),
        createInvitation({ id: 'new-2', status: 'pending' }),
        createInvitation({ id: 'new-3', status: 'used' }),
      ]);

      expect(component.totalInvitationsCount()).toBe(3);
      expect(component.pendingInvitationsCount()).toBe(2);
      expect(component.usedInvitationsCount()).toBe(1);
    });
  });

  // ==========================================
  // SEARCH AND FILTERS
  // ==========================================

  describe('Search and filters', () => {
    beforeEach(() => {
      createComponent();
    });

    it('should initially display all invitations', () => {
      expect(component.filteredInvitations()).toEqual(invitations);
    });

    it('should filter invitations by email', () => {
      component.searchEmail.set('alice');

      expect(component.filteredInvitations()).toHaveLength(2);
      expect(
        component.filteredInvitations().every(
          invitation => invitation.email.toLowerCase().includes('alice'),
        ),
      ).toBe(true);
    });

    it('should search emails without case sensitivity', () => {
      component.searchEmail.set('ALICE');

      expect(component.filteredInvitations()).toHaveLength(2);
    });

    it('should ignore leading and trailing spaces in email search', () => {
      component.searchEmail.set('  alice  ');

      expect(component.filteredInvitations()).toHaveLength(2);
    });

    it('should return an empty list when no email matches', () => {
      component.searchEmail.set('not-found@example.com');

      expect(component.filteredInvitations()).toHaveLength(0);
    });

    it('should filter invitations by status', () => {
      component.statusFilter.set('pending');

      expect(component.filteredInvitations()).toHaveLength(2);
      expect(
        component.filteredInvitations().every(
          invitation => invitation.status === 'pending',
        ),
      ).toBe(true);
    });

    it('should filter expired invitations', () => {
      component.statusFilter.set('expired');

      expect(component.filteredInvitations()).toHaveLength(1);
      expect(component.filteredInvitations()[0].id).toBe('invitation-2');
    });

    it('should filter used invitations', () => {
      component.statusFilter.set('used');

      expect(component.filteredInvitations()).toHaveLength(1);
      expect(component.filteredInvitations()[0].id).toBe('invitation-3');
    });

    it('should filter revoked invitations', () => {
      component.statusFilter.set('revoked');

      expect(component.filteredInvitations()).toHaveLength(1);
      expect(component.filteredInvitations()[0].id).toBe('invitation-4');
    });

    it('should combine email search and status filter', () => {
      component.searchEmail.set('alice');
      component.statusFilter.set('pending');

      expect(component.filteredInvitations()).toHaveLength(2);
      expect(
        component.filteredInvitations().every(
          invitation =>
            invitation.email.toLowerCase().includes('alice') &&
            invitation.status === 'pending',
        ),
      ).toBe(true);
    });

    it('should return all statuses when filter is all', () => {
      component.statusFilter.set('all');

      expect(component.filteredInvitations()).toEqual(invitations);
    });

    it('should clear search and status filters', () => {
      component.searchEmail.set('alice');
      component.statusFilter.set('pending');

      component.clearFilters();

      expect(component.searchEmail()).toBe('');
      expect(component.statusFilter()).toBe('all');
      expect(component.filteredInvitations()).toEqual(invitations);
    });
  });

  // ==========================================
  // LOADING INVITATIONS
  // ==========================================

  describe('Loading invitations', () => {
    beforeEach(() => {
      createComponent();
    });

    it('should clear messages when loading invitations', () => {
      component.errorMessage.set('Previous error');
      component.successMessage.set('Previous success');

      component.loadInvitations();

      expect(component.errorMessage()).toBe('');
      expect(component.successMessage()).toBe('');
    });

    it('should preserve messages when clearMessages is false', () => {
      component.errorMessage.set('Previous error');
      component.successMessage.set('Previous success');

      component.loadInvitations(false);

      expect(component.errorMessage()).toBe('Previous error');
      expect(component.successMessage()).toBe('Previous success');
    });

    it('should not start another load while already loading', () => {
      component.isLoading.set(true);

      const callsBefore =
        invitationService.getInvitations.mock.calls.length;

      component.loadInvitations();

      expect(invitationService.getInvitations).toHaveBeenCalledTimes(
        callsBefore,
      );
    });
  });

  // ==========================================
  // RESEND INVITATION
  // ==========================================

  describe('Resend invitation', () => {
    beforeEach(() => {
      createComponent();
    });

    it('should resend an invitation using its id', () => {
      const invitation = invitations[0];

      component.resendInvitation(invitation);

      expect(invitationService.resendInvitation).toHaveBeenCalledWith(
        invitation.id,
      );
    });

    it('should display the success message after resending', () => {
      component.resendInvitation(invitations[0]);

      expect(component.successMessage()).toBe(
        'Operation completed successfully.',
      );
    });

    it('should reload invitations after successful resend', () => {
      const callsBefore =
        invitationService.getInvitations.mock.calls.length;

      component.resendInvitation(invitations[0]);

      expect(invitationService.getInvitations).toHaveBeenCalledTimes(
        callsBefore + 1,
      );
    });

    it('should clear previous messages before resending', () => {
      component.errorMessage.set('Previous error');
      component.successMessage.set('Previous success');

      component.resendInvitation(invitations[0]);

      expect(component.errorMessage()).toBe('');
    });

    it('should display an error when resend fails', () => {
      invitationService.resendInvitation.mockReturnValue(
        throwError(() => ({
          error: {
            message: 'Unable to resend invitation.',
          },
        })),
      );

      component.resendInvitation(invitations[0]);

      expect(component.errorMessage()).toBe(
        'Unable to resend invitation.',
      );
      expect(component.successMessage()).toBe('');
    });

    it('should use a fallback error key when resend fails without a server message', () => {
      invitationService.resendInvitation.mockReturnValue(
        throwError(() => ({})),
      );

      component.resendInvitation(invitations[0]);

      expect(component.errorMessage()).toBe(
        'management.invitations.resendError',
      );
    });

    it('should not resend when another action is being processed', () => {
      component.processingAction.set({
        id: 'another-invitation',
        action: 'revoke',
      });

      component.resendInvitation(invitations[0]);

      expect(invitationService.resendInvitation).not.toHaveBeenCalled();
    });

    it('should not resend while invitations are loading', () => {
      component.isLoading.set(true);

      component.resendInvitation(invitations[0]);

      expect(invitationService.resendInvitation).not.toHaveBeenCalled();
    });

    it('should clear processing state after resend completes', () => {
      component.resendInvitation(invitations[0]);

      expect(component.processingAction()).toBeNull();
    });

    it('should clear processing state after resend fails', () => {
      invitationService.resendInvitation.mockReturnValue(
        throwError(() => new Error('Resend failed')),
      );

      component.resendInvitation(invitations[0]);

      expect(component.processingAction()).toBeNull();
    });
  });

  // ==========================================
  // REVOKE INVITATION
  // ==========================================

  describe('Revoke invitation', () => {
    beforeEach(() => {
      createComponent();
      confirmSpy = vi.spyOn(TestBed.inject(ConfirmService), 'confirm');
    });

    it('should ask for confirmation before revoking an invitation', async () => {
      confirmSpy.mockResolvedValue(true);

      await component.revokeInvitation(invitations[0]);

      expect(confirmSpy).toHaveBeenCalledWith(
        expect.objectContaining({ titleKey: 'management.invitations.revokeTitle' }),
      );
    });

    it('should revoke an invitation after confirmation', async () => {
      confirmSpy.mockResolvedValue(true);

      await component.revokeInvitation(invitations[0]);

      expect(invitationService.revokeInvitation).toHaveBeenCalledWith(
        invitations[0].id,
      );
    });

    it('should not revoke an invitation when confirmation is cancelled', async () => {
      confirmSpy.mockResolvedValue(false);

      await component.revokeInvitation(invitations[0]);

      expect(invitationService.revokeInvitation).not.toHaveBeenCalled();
    });

    it('should update invitation status to revoked after success', async () => {
      confirmSpy.mockResolvedValue(true);

      await component.revokeInvitation(invitations[0]);

      const revokedInvitation = component.invitations().find(
        invitation => invitation.id === invitations[0].id,
      );

      expect(revokedInvitation?.status).toBe('revoked');
    });

    it('should set revokedAt after successful revocation', async () => {
      confirmSpy.mockResolvedValue(true);

      await component.revokeInvitation(invitations[0]);

      const revokedInvitation = component.invitations().find(
        invitation => invitation.id === invitations[0].id,
      );

      expect(revokedInvitation?.revokedAt).toBeTruthy();
      expect(
        Number.isNaN(Date.parse(revokedInvitation!.revokedAt!)),
      ).toBe(false);
    });

    it('should preserve other invitations when revoking one', async () => {
      confirmSpy.mockResolvedValue(true);

      await component.revokeInvitation(invitations[0]);

      expect(component.invitations()).toHaveLength(5);
      expect(component.invitations()[1]).toEqual(invitations[1]);
    });

    it('should display the success message after revocation', async () => {
      confirmSpy.mockResolvedValue(true);

      await component.revokeInvitation(invitations[0]);

      expect(component.successMessage()).toBe(
        'Operation completed successfully.',
      );
    });

    it('should not revoke an invitation that is not pending', async () => {
      confirmSpy.mockResolvedValue(true);

      await component.revokeInvitation(invitations[1]);

      expect(confirmSpy).not.toHaveBeenCalled();
      expect(invitationService.revokeInvitation).not.toHaveBeenCalled();
    });

    it('should display an error when revocation fails', async () => {
      confirmSpy.mockResolvedValue(true);

      invitationService.revokeInvitation.mockReturnValue(
        throwError(() => ({
          error: {
            message: 'Unable to revoke invitation.',
          },
        })),
      );

      await component.revokeInvitation(invitations[0]);

      expect(component.errorMessage()).toBe(
        'Unable to revoke invitation.',
      );
      expect(component.successMessage()).toBe('');
    });

    it('should use a fallback error key when revocation fails without a server message', async () => {
      confirmSpy.mockResolvedValue(true);

      invitationService.revokeInvitation.mockReturnValue(
        throwError(() => ({})),
      );

      await component.revokeInvitation(invitations[0]);

      expect(component.errorMessage()).toBe(
        'management.invitations.revokeError',
      );
    });

    it('should not revoke while another action is being processed', async () => {
      confirmSpy.mockResolvedValue(true);

      component.processingAction.set({
        id: 'another-invitation',
        action: 'resend',
      });

      await component.revokeInvitation(invitations[0]);

      expect(invitationService.revokeInvitation).not.toHaveBeenCalled();
    });

    it('should not revoke while invitations are loading', async () => {
      confirmSpy.mockResolvedValue(true);
      component.isLoading.set(true);

      await component.revokeInvitation(invitations[0]);

      expect(invitationService.revokeInvitation).not.toHaveBeenCalled();
    });

    it('should clear processing state after revocation completes', async () => {
      confirmSpy.mockResolvedValue(true);

      await component.revokeInvitation(invitations[0]);

      expect(component.processingAction()).toBeNull();
    });

    it('should clear processing state after revocation fails', async () => {
      confirmSpy.mockResolvedValue(true);

      invitationService.revokeInvitation.mockReturnValue(
        throwError(() => new Error('Revoke failed')),
      );

      await component.revokeInvitation(invitations[0]);

      expect(component.processingAction()).toBeNull();
    });
  });

  // ==========================================
  // PROCESSING STATE
  // ==========================================

  describe('Processing state', () => {
    beforeEach(() => {
      createComponent();
    });

    it('should return false when no action is being processed', () => {
      expect(component.isProcessing('invitation-1')).toBe(false);
    });

    it('should identify a processing invitation', () => {
      component.processingAction.set({
        id: 'invitation-1',
        action: 'resend',
      });

      expect(component.isProcessing('invitation-1')).toBe(true);
    });

    it('should return false for a different invitation', () => {
      component.processingAction.set({
        id: 'invitation-1',
        action: 'resend',
      });

      expect(component.isProcessing('invitation-2')).toBe(false);
    });

    it('should identify a specific processing action', () => {
      component.processingAction.set({
        id: 'invitation-1',
        action: 'resend',
      });

      expect(component.isProcessing('invitation-1', 'resend')).toBe(true);
      expect(component.isProcessing('invitation-1', 'revoke')).toBe(false);
    });

  });
});
