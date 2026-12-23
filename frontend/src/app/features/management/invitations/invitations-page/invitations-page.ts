
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslocoPipe } from '@jsverse/transloco';
import { finalize } from 'rxjs';

import { ConfirmService } from '../../../../core/feedback/confirm.service';
import { Icon } from '../../../../shared/ui/icon/icon';
import { LoadingIndicator } from '../../../../shared/ui/loading-indicator/loading-indicator';

import {
  InvitationManagementService,
  type Invitation,
  type InvitationStatus,
} from '../invitation-management.service';

type InvitationStatusFilter = 'all' | InvitationStatus;
type InvitationAction = 'resend' | 'revoke';

@Component({
  selector: 'app-invitations',
  standalone: true,
  imports: [FormsModule, TranslocoPipe, DatePipe, Icon, LoadingIndicator],
  templateUrl: './invitations-page.html',
})
export class Invitations implements OnInit {
  private readonly invitationManagementService =
    inject(InvitationManagementService);
  private readonly confirmation = inject(ConfirmService);

  readonly invitations = signal<Invitation[]>([]);

  readonly isLoading = signal(false);

  readonly processingAction = signal<{
    id: string;
    action: InvitationAction;
  } | null>(null);

  readonly errorMessage = signal('');
  readonly successMessage = signal('');

  readonly searchEmail = signal('');
  readonly statusFilter = signal<InvitationStatusFilter>('all');

  /** Convites filtrados localmente. */
  readonly filteredInvitations = computed(() => {
    const email = this.searchEmail().trim().toLowerCase();
    const status = this.statusFilter();

    return this.invitations().filter(invitation => {
      const matchesEmail =
        !email || invitation.email.toLowerCase().includes(email);

      const matchesStatus =
        status === 'all' || invitation.status === status;

      return matchesEmail && matchesStatus;
    });
  });

  /** Número total de convites. */
  readonly totalInvitationsCount = computed(
    () => this.invitations().length,
  );

  /** Número de convites pendentes. */
  readonly pendingInvitationsCount = computed(
    () =>
      this.invitations().filter(
        invitation => invitation.status === 'pending',
      ).length,
  );

  /** Número de convites expirados. */
  readonly expiredInvitationsCount = computed(
    () =>
      this.invitations().filter(
        invitation => invitation.status === 'expired',
      ).length,
  );

  /** Número de convites utilizados. */
  readonly usedInvitationsCount = computed(
    () =>
      this.invitations().filter(
        invitation => invitation.status === 'used',
      ).length,
  );

  ngOnInit(): void {
    this.loadInvitations();
  }

  /**
   * Carrega todos os convites através da API.
   */
  loadInvitations(clearMessages = true): void {
    if (this.isLoading()) {
      return;
    }

    this.isLoading.set(true);

    if (clearMessages) {
      this.errorMessage.set('');
      this.successMessage.set('');
    }

    this.invitationManagementService
      .getInvitations()
      .pipe(finalize(() => this.isLoading.set(false)))
      .subscribe({
        next: response => {
          this.invitations.set(response.data);
        },
        error: error => {
          this.errorMessage.set(
            error?.error?.message ??
              'management.invitations.loadError',
          );
        },
      });
  }

  /**
   * Reenvia um convite.
   */
  resendInvitation(invitation: Invitation): void {
    if (this.processingAction() || this.isLoading()) {
      return;
    }

    this.processingAction.set({
      id: invitation.id,
      action: 'resend',
    });

    this.errorMessage.set('');
    this.successMessage.set('');

    this.invitationManagementService
      .resendInvitation(invitation.id)
      .pipe(finalize(() => this.processingAction.set(null)))
      .subscribe({
        next: response => {
          this.successMessage.set(response.message);

          // Atualiza a lista porque o convite anterior pode ter sido
          // revogado e substituído por um novo.
          this.loadInvitations(false);
        },
        error: error => {
          this.errorMessage.set(
            error?.error?.message ??
              'management.invitations.resendError',
          );
        },
      });
  }

  /**
   * Revoga um convite pendente.
   */
  async revokeInvitation(invitation: Invitation): Promise<void> {
    if (
      invitation.status !== 'pending' ||
      this.processingAction() ||
      this.isLoading()
    ) {
      return;
    }

    const confirmed = await this.confirmation.confirm({
      titleKey: 'management.invitations.revokeTitle',
      messageKey: 'management.invitations.revokeMessage',
      confirmKey: 'management.invitations.revoke',
    });

    if (!confirmed) {
      return;
    }

    this.processingAction.set({
      id: invitation.id,
      action: 'revoke',
    });

    this.errorMessage.set('');
    this.successMessage.set('');

    this.invitationManagementService
      .revokeInvitation(invitation.id)
      .pipe(finalize(() => this.processingAction.set(null)))
      .subscribe({
        next: response => {
          this.invitations.update(current =>
            current.map(item =>
              item.id === invitation.id
                ? {
                    ...item,
                    status: 'revoked',
                    revokedAt: new Date().toISOString(),
                  }
                : item,
            ),
          );

          this.successMessage.set(response.message);
        },
        error: error => {
          this.errorMessage.set(
            error?.error?.message ??
              'management.invitations.revokeError',
          );
        },
      });
  }

  /**
   * Verifica se uma ação está a ser executada para determinado convite.
   */
  isProcessing(
    invitationId: string,
    action?: InvitationAction,
  ): boolean {
    const current = this.processingAction();

    return (
      current?.id === invitationId &&
      (!action || current.action === action)
    );
  }

  /**
   * Limpa os filtros da pesquisa.
   */
  clearFilters(): void {
    this.searchEmail.set('');
    this.statusFilter.set('all');
  }
}
