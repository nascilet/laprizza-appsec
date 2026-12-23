import { Injectable, computed, inject } from '@angular/core';

import { AuthService } from './auth.service';
import { getManagementRoles, type ManagementRole } from './role-access';
import matrix from './permission-matrix.json';

/**
 * AA08 - Operational permission matrix in the SPA.
 *
 * The matrix is a copy of the back-end one (domain/user/Permission.js); a
 * back-end test fails if they diverge. The SPA uses it to show, hide or
 * disable navigation and actions, but the back end always enforces it.
 * "Guest" is the anonymous client of the ordering workflow, not a role.
 */

export type Permission = keyof typeof matrix.permissions;

export type PermissionHolder = 'Administrator' | 'Manager' | 'Staff' | 'Customer' | 'Guest';

export const PERMISSION_MATRIX: Readonly<Record<Permission, readonly PermissionHolder[]>> =
  matrix.permissions as Record<Permission, PermissionHolder[]>;

const MANAGEMENT_HOLDERS: Record<ManagementRole, PermissionHolder> = {
  administrator: 'Administrator',
  manager: 'Manager',
  staff: 'Staff'
};

// Canonical holders of a user's roles (accepts the same spellings as the
// management area, e.g. "restaurant staff"). Without roles the user is a guest.
export function holdersOf(roles: readonly string[] | null | undefined): PermissionHolder[] {
  const holders: PermissionHolder[] = getManagementRoles(roles).map(role => MANAGEMENT_HOLDERS[role]);

  if ((roles ?? []).some(role => role.trim().toLowerCase() === 'customer')) {
    holders.push('Customer');
  }

  return holders.length > 0 ? holders : ['Guest'];
}

export function can(roles: readonly string[] | null | undefined, permission: Permission): boolean {
  const allowed = PERMISSION_MATRIX[permission];

  return holdersOf(roles).some(holder => allowed.includes(holder));
}

// Management roles that hold a permission, for the management page registry.
export function managementRolesWith(permission: Permission): ManagementRole[] {
  const allowed = PERMISSION_MATRIX[permission];

  return (Object.keys(MANAGEMENT_HOLDERS) as ManagementRole[])
    .filter(role => allowed.includes(MANAGEMENT_HOLDERS[role]));
}

/**
 * can(permission) for the current user, as a signal-friendly service:
 * templates use `permissions.can('MANAGE_PREPARATION_PLANS')` to hide or
 * disable actions not permitted to the current role.
 */
@Injectable({ providedIn: 'root' })
export class PermissionService {
  private readonly auth = inject(AuthService);

  private readonly roles = computed(() => this.auth.user()?.roles ?? []);

  can(permission: Permission): boolean {
    return can(this.roles(), permission);
  }
}
