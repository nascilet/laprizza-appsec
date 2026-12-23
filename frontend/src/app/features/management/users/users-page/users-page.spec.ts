import { TestBed } from '@angular/core/testing';
import { of, throwError, NEVER } from 'rxjs';
import { describe, it, expect, beforeEach, vi } from 'vitest';

import { Users } from './users-page';
import {
  UserManagementService,
  type ManagedUser,
} from '../user-management.service';

describe('Users', () => {
  let component: Users;

  const mockUsers: ManagedUser[] = [
    {
      id: 'user-1',
      name: 'Ana Silva',
      email: 'ana@example.com',
      roles: ['Customer'],
      active: true,
      activatedAt: '2026-10-01T10:00:00.000Z',
      createdAt: '2026-09-20T10:00:00.000Z',
      updatedAt: '2026-10-01T10:00:00.000Z',
    },
    {
      id: 'user-2',
      name: 'João Costa',
      email: 'joao@example.com',
      roles: ['Manager'],
      active: true,
      activatedAt: '2026-10-02T10:00:00.000Z',
      createdAt: '2026-09-21T10:00:00.000Z',
      updatedAt: '2026-10-02T10:00:00.000Z',
    },
    {
      id: 'user-3',
      name: 'Maria Santos',
      email: 'maria@example.com',
      roles: ['Staff'],
      active: false,
      activatedAt: null,
      createdAt: '2026-09-22T10:00:00.000Z',
      updatedAt: '2026-09-22T10:00:00.000Z',
    },
  ];

  const userManagementServiceMock = {
    getUsers: vi.fn(),
    getUserById: vi.fn(),
    updateUserRoles: vi.fn(),
    updateUserStatus: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();

    userManagementServiceMock.getUsers.mockReturnValue(
      of({
        count: mockUsers.length,
        users: mockUsers,
      }),
    );

    userManagementServiceMock.getUserById.mockReturnValue(
      of(mockUsers[0]),
    );

    userManagementServiceMock.updateUserRoles.mockReturnValue(
      of(mockUsers[0]),
    );

    userManagementServiceMock.updateUserStatus.mockReturnValue(
      of(mockUsers[0]),
    );

    TestBed.configureTestingModule({
      providers: [
        {
          provide: UserManagementService,
          useValue: userManagementServiceMock,
        },
      ],
    });

    component = TestBed.runInInjectionContext(
      () => new Users(),
    );
  });

  describe('ngOnInit', () => {
    it('should load users when the component initializes', () => {
      component.ngOnInit();

      expect(userManagementServiceMock.getUsers).toHaveBeenCalledOnce();
      expect(component.users()).toEqual(mockUsers);
    });
  });

  describe('loadUsers', () => {
    it('should load users successfully', () => {
      component.loadUsers();

      expect(component.users()).toEqual(mockUsers);
      expect(component.isLoading()).toBe(false);
      expect(component.errorMessage()).toBe('');
    });

    it('should display an error when loading users fails', () => {
      userManagementServiceMock.getUsers.mockReturnValue(
        throwError(() => new Error('Request failed')),
      );

      component.loadUsers();

      expect(component.errorMessage()).toBe(
        'management.users.loadError',
      );
      expect(component.isLoading()).toBe(false);
    });

    it('should not start another request while users are loading', () => {
      userManagementServiceMock.getUsers.mockReturnValue(NEVER);

      component.loadUsers();
      component.loadUsers();

      expect(userManagementServiceMock.getUsers).toHaveBeenCalledOnce();
      expect(component.isLoading()).toBe(true);
    });

    it('should clear previous messages before loading', () => {
      component.errorMessage.set('previous error');
      component.successMessage.set('previous success');

      component.loadUsers();

      expect(component.errorMessage()).toBe('');
      expect(component.successMessage()).toBe('');
    });
  });

  describe('filteredUsers', () => {
    beforeEach(() => {
      component.users.set(mockUsers);
    });

    it('should return all users when no filters are applied', () => {
      expect(component.filteredUsers()).toHaveLength(3);
    });

    it('should filter users by name', () => {
      component.searchName.set('ana');

      expect(component.filteredUsers()).toEqual([
        mockUsers[0],
      ]);
    });

    it('should filter users by email', () => {
      component.searchEmail.set('joao@example.com');

      expect(component.filteredUsers()).toEqual([
        mockUsers[1],
      ]);
    });

    it('should filter active users', () => {
      component.statusFilter.set('active');

      expect(component.filteredUsers()).toEqual([
        mockUsers[0],
        mockUsers[1],
      ]);
    });

    it('should filter inactive users', () => {
      component.statusFilter.set('inactive');

      expect(component.filteredUsers()).toEqual([
        mockUsers[2],
      ]);
    });

    it('should combine name, email and status filters', () => {
      component.searchName.set('ana');
      component.searchEmail.set('ana@example.com');
      component.statusFilter.set('active');

      expect(component.filteredUsers()).toEqual([
        mockUsers[0],
      ]);
    });

    it('should return an empty array when no users match the filters', () => {
      component.searchName.set('nonexistent');

      expect(component.filteredUsers()).toEqual([]);
    });
  });

  describe('user counts', () => {
    beforeEach(() => {
      component.users.set(mockUsers);
    });

    it('should calculate the number of active users', () => {
      expect(component.activeUsersCount()).toBe(2);
    });

    it('should calculate the number of inactive users', () => {
      expect(component.inactiveUsersCount()).toBe(1);
    });
  });

  describe('startEditingRoles', () => {
    it('should select the user and copy their roles for editing', () => {
      component.startEditingRoles(mockUsers[1]);

      expect(component.editingUser()).toEqual(mockUsers[1]);
      expect(component.editRoles()).toEqual(['Manager']);
    });

    it('should clear previous editing messages', () => {
      component.editErrorMessage.set('previous error');
      component.successMessage.set('previous success');

      component.startEditingRoles(mockUsers[0]);

      expect(component.editErrorMessage()).toBe('');
      expect(component.successMessage()).toBe('');
    });

    it('should copy the roles instead of modifying the original array', () => {
      component.startEditingRoles(mockUsers[0]);

      expect(component.editRoles()).not.toBe(mockUsers[0].roles);
    });
  });

  describe('cancelEditingRoles', () => {
    it('should cancel role editing', () => {
      component.startEditingRoles(mockUsers[0]);

      component.cancelEditingRoles();

      expect(component.editingUser()).toBeNull();
      expect(component.editRoles()).toEqual([]);
      expect(component.editErrorMessage()).toBe('');
    });
  });

  describe('toggleRole', () => {
    beforeEach(() => {
      component.startEditingRoles(mockUsers[0]);
    });

    it('should add a role when it is selected', () => {
      component.toggleRole('Manager', true);

      expect(component.editRoles()).toEqual([
        'Customer',
        'Manager',
      ]);
    });

    it('should remove a role when it is deselected', () => {
      component.toggleRole('Customer', false);

      expect(component.editRoles()).toEqual([]);
    });

    it('should not add a role that is already selected', () => {
      component.toggleRole('Customer', true);

      expect(component.editRoles()).toEqual(['Customer']);
    });
  });

  describe('saveRoles', () => {
    beforeEach(() => {
      component.users.set(mockUsers);
      component.startEditingRoles(mockUsers[0]);
    });

    it('should display an error when no roles are selected', () => {
      component.editRoles.set([]);

      component.saveRoles();

      expect(component.editErrorMessage()).toBe(
        'management.users.rolesRequired',
      );
      expect(
        userManagementServiceMock.updateUserRoles,
      ).not.toHaveBeenCalled();
    });

    it('should update user roles successfully', () => {
      const updatedUser: ManagedUser = {
        ...mockUsers[0],
        roles: ['Customer', 'Manager'],
      };

      component.editRoles.set(['Customer', 'Manager']);

      userManagementServiceMock.updateUserRoles.mockReturnValue(
        of(updatedUser),
      );

      component.saveRoles();

      expect(
        userManagementServiceMock.updateUserRoles,
      ).toHaveBeenCalledWith(
        mockUsers[0].id,
        { roles: ['Customer', 'Manager'] },
      );

      expect(component.users()[0]).toEqual(updatedUser);
      expect(component.editingUser()).toBeNull();
      expect(component.editRoles()).toEqual([]);
      expect(component.successMessage()).toBe(
        'management.users.rolesUpdated',
      );
      expect(component.isSavingRoles()).toBe(false);
    });

    it('should display an error when updating roles fails', () => {
      userManagementServiceMock.updateUserRoles.mockReturnValue(
        throwError(() => ({
          error: {
            message: 'Cannot update roles',
          },
        })),
      );

      component.saveRoles();

      expect(component.editErrorMessage()).toBe(
        'Cannot update roles',
      );
      expect(component.isSavingRoles()).toBe(false);
    });

    it('should use the default error message when the API does not provide one', () => {
      userManagementServiceMock.updateUserRoles.mockReturnValue(
        throwError(() => new Error('Request failed')),
      );

      component.saveRoles();

      expect(component.editErrorMessage()).toBe(
        'management.users.updateRolesError',
      );
    });

    it('should not save when no user is being edited', () => {
      component.cancelEditingRoles();

      component.saveRoles();

      expect(
        userManagementServiceMock.updateUserRoles,
      ).not.toHaveBeenCalled();
    });
  });

  describe('toggleUserStatus', () => {
    beforeEach(() => {
      component.users.set(mockUsers);
    });

    it('should deactivate an active user', () => {
      const updatedUser: ManagedUser = {
        ...mockUsers[0],
        active: false,
      };

      userManagementServiceMock.updateUserStatus.mockReturnValue(
        of(updatedUser),
      );

      component.toggleUserStatus(mockUsers[0]);

      expect(
        userManagementServiceMock.updateUserStatus,
      ).toHaveBeenCalledWith(
        mockUsers[0].id,
        { active: false },
      );

      expect(component.users()[0]).toEqual(updatedUser);
      expect(component.successMessage()).toBe(
        'management.users.accountDeactivated',
      );
      expect(component.savingStatusUserId()).toBeNull();
    });

    it('should activate an inactive user', () => {
      const updatedUser: ManagedUser = {
        ...mockUsers[2],
        active: true,
        activatedAt: '2026-11-01T10:00:00.000Z',
      };

      userManagementServiceMock.updateUserStatus.mockReturnValue(
        of(updatedUser),
      );

      component.toggleUserStatus(mockUsers[2]);

      expect(
        userManagementServiceMock.updateUserStatus,
      ).toHaveBeenCalledWith(
        mockUsers[2].id,
        { active: true },
      );

      expect(component.users()[2]).toEqual(updatedUser);
      expect(component.successMessage()).toBe(
        'management.users.accountActivated',
      );
      expect(component.savingStatusUserId()).toBeNull();
    });

    it('should display an error when updating account status fails', () => {
      userManagementServiceMock.updateUserStatus.mockReturnValue(
        throwError(() => ({
          error: {
            message: 'Cannot update status',
          },
        })),
      );

      component.toggleUserStatus(mockUsers[0]);

      expect(component.errorMessage()).toBe(
        'Cannot update status',
      );
      expect(component.savingStatusUserId()).toBeNull();
    });

    it('should use the default error message when the API does not provide one', () => {
      userManagementServiceMock.updateUserStatus.mockReturnValue(
        throwError(() => new Error('Request failed')),
      );

      component.toggleUserStatus(mockUsers[0]);

      expect(component.errorMessage()).toBe(
        'management.users.updateStatusError',
      );
    });

    it('should not start another status update while one is in progress', () => {
      userManagementServiceMock.updateUserStatus.mockReturnValue(
        NEVER,
      );

      component.toggleUserStatus(mockUsers[0]);
      component.toggleUserStatus(mockUsers[1]);

      expect(
        userManagementServiceMock.updateUserStatus,
      ).toHaveBeenCalledOnce();
    });
  });

  describe('clearFilters', () => {
    it('should clear all search and status filters', () => {
      component.searchName.set('Ana');
      component.searchEmail.set('ana@example.com');
      component.statusFilter.set('inactive');

      component.clearFilters();

      expect(component.searchName()).toBe('');
      expect(component.searchEmail()).toBe('');
      expect(component.statusFilter()).toBe('all');
    });
  });
});
