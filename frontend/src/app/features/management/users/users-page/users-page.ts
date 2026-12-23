import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoPipe } from '@jsverse/transloco';
import { finalize } from 'rxjs';
import { DatePipe } from '@angular/common';

import { Icon } from '../../../../shared/ui/icon/icon';
import { LoadingIndicator } from '../../../../shared/ui/loading-indicator/loading-indicator';

import {
  UserManagementService,
  type ManagedUser,
} from '../user-management.service';

type UserRole = 'Administrator' | 'Manager' | 'Staff' | 'Customer';
type UserStatusFilter = 'all' | 'active' | 'inactive';

@Component({
  selector: 'app-users',
  standalone: true,
  imports: [FormsModule, TranslocoPipe, DatePipe, Icon, LoadingIndicator],
  templateUrl: './users-page.html',
  styleUrl: './users-page.scss',
})
export class Users implements OnInit {
  private readonly userManagementService = inject(UserManagementService);

  readonly users = signal<ManagedUser[]>([]);
  readonly isLoading = signal(false);
  readonly isSavingRoles = signal(false);
  readonly savingStatusUserId = signal<string | null>(null);

  readonly errorMessage = signal('');
  readonly editErrorMessage = signal('');
  readonly successMessage = signal('');

  readonly searchName = signal('');
  readonly searchEmail = signal('');
  readonly statusFilter = signal<UserStatusFilter>('all');

  readonly editingUser = signal<ManagedUser | null>(null);
  readonly editRoles = signal<string[]>([]);

  /**
   * Phone for the customer record created when the Customer role is added to
   * an account that had none (forum clarification: every account with the
   * Customer role has a customer record). Ignored by the back end when the
   * account already has a record.
   */
  readonly customerPhone = signal('');

  readonly addsCustomerRole = computed(() => {
    const user = this.editingUser();

    return (
      user !== null &&
      !user.roles.includes('Customer') &&
      this.editRoles().includes('Customer')
    );
  });

  /** Roles que o Administrator pode atribuir a um utilizador. */
  readonly availableRoles: { value: UserRole; label: string }[] = [
    { value: 'Administrator', label: 'Administrator' },
    { value: 'Manager', label: 'Manager' },
    { value: 'Staff', label: 'Staff' },
    { value: 'Customer', label: 'Customer' },
  ];

  /** Utilizadores filtrados localmente. */
  readonly filteredUsers = computed(() => {
    const name = this.searchName().trim().toLowerCase();
    const email = this.searchEmail().trim().toLowerCase();
    const status = this.statusFilter();

    return this.users().filter(user => {
      const matchesName = !name || user.name.toLowerCase().includes(name);
      const matchesEmail = !email || user.email.toLowerCase().includes(email);

      const matchesStatus =
        status === 'all' ||
        (status === 'active' && user.active) ||
        (status === 'inactive' && !user.active);

      return matchesName && matchesEmail && matchesStatus;
    });
  });

  readonly activeUsersCount = computed(
    () => this.users().filter(user => user.active).length,
  );

  readonly inactiveUsersCount = computed(
    () => this.users().filter(user => !user.active).length,
  );

  ngOnInit(): void {
    this.loadUsers();
  }

  /**
   * Carrega todos os utilizadores através da API.
   */
  loadUsers(): void {
    if (this.isLoading()) {
      return;
    }

    this.isLoading.set(true);
    this.errorMessage.set('');
    this.successMessage.set('');

    this.userManagementService
      .getUsers()
      .pipe(finalize(() => this.isLoading.set(false)))
      .subscribe({
        next: response => {
          this.users.set(response.users);
        },
        error: () => {
          this.errorMessage.set('management.users.loadError');
        },
      });
  }

  /**
   * Abre a edição das roles do utilizador selecionado.
   */
  startEditingRoles(user: ManagedUser): void {
    this.editingUser.set(user);
    this.editRoles.set([...user.roles]);
    this.customerPhone.set('');
    this.editErrorMessage.set('');
    this.successMessage.set('');
  }

  /**
   * Fecha a edição sem guardar alterações.
   */
  cancelEditingRoles(): void {
    this.editingUser.set(null);
    this.editRoles.set([]);
    this.customerPhone.set('');
    this.editErrorMessage.set('');
  }

  /**
   * Adiciona ou remove uma role da seleção.
   */
  toggleRole(role: UserRole, checked: boolean): void {
    const currentRoles = this.editRoles();

    if (checked && !currentRoles.includes(role)) {
      this.editRoles.set([...currentRoles, role]);
      return;
    }

    if (!checked) {
      this.editRoles.set(currentRoles.filter(item => item !== role));
    }
  }

  /**
   * Guarda as roles selecionadas.
   */
  saveRoles(): void {
    const user = this.editingUser();
    const roles = this.editRoles();

    if (!user || this.isSavingRoles()) {
      return;
    }

    if (roles.length === 0) {
      this.editErrorMessage.set('management.users.rolesRequired');
      return;
    }

    const phoneNumber = this.customerPhone().trim();

    this.isSavingRoles.set(true);
    this.editErrorMessage.set('');
    this.successMessage.set('');

    this.userManagementService
      .updateUserRoles(
        user.id,
        this.addsCustomerRole() && phoneNumber
          ? { roles, phoneNumber }
          : { roles }
      )
      .pipe(finalize(() => this.isSavingRoles.set(false)))
      .subscribe({
        next: updatedUser => {
          this.replaceUser(updatedUser);
          this.editingUser.set(null);
          this.editRoles.set([]);
          this.successMessage.set('management.users.rolesUpdated');
        },
        error: error => {
          this.editErrorMessage.set(
            error?.error?.message ?? 'management.users.updateRolesError',
          );
        },
      });
  }

  /**
   * Ativa ou desativa a conta de um utilizador.
   */
  toggleUserStatus(user: ManagedUser): void {
    if (this.savingStatusUserId()) {
      return;
    }

    this.errorMessage.set('');
    this.successMessage.set('');
    this.savingStatusUserId.set(user.id);

    this.userManagementService
      .updateUserStatus(user.id, { active: !user.active })
      .pipe(finalize(() => this.savingStatusUserId.set(null)))
      .subscribe({
        next: updatedUser => {
          this.replaceUser(updatedUser);
          this.successMessage.set(
            updatedUser.active
              ? 'management.users.accountActivated'
              : 'management.users.accountDeactivated',
          );
        },
        error: error => {
          this.errorMessage.set(
            error?.error?.message ?? 'management.users.updateStatusError',
          );
        },
      });
  }

  /**
   * Substitui um utilizador na lista pelo resultado atualizado da API.
   */
  private replaceUser(updatedUser: ManagedUser): void {
    this.users.update(currentUsers =>
      currentUsers.map(user =>
        user.id === updatedUser.id ? updatedUser : user,
      ),
    );
  }

  /**
   * Limpa os filtros da pesquisa.
   */
  clearFilters(): void {
    this.searchName.set('');
    this.searchEmail.set('');
    this.statusFilter.set('all');
  }
}
