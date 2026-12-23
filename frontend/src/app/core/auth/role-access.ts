
import {
  managementPage,
  type ManagementPage,
  type ManagementRole
} from './management-pages';

export type { ManagementPage, ManagementRole } from './management-pages';

export function getManagementRoles(
  roles: readonly string[] | null | undefined
): ManagementRole[] {
  const values = new Set(
    (roles ?? []).map(role =>
      role.trim().toLowerCase()
    )
  );

  const result: ManagementRole[] = [];

  if (
    values.has('manager') ||
    values.has('laprizza manager')
  ) {
    result.push('manager');
  }

  if (
    values.has('employee') ||
    values.has('staff') ||
    values.has('restaurant staff')
  ) {
    result.push('staff');
  }

  if (
    values.has('administrator') ||
    values.has('admin')
  ) {
    result.push('administrator');
  }

  return result;
}

export function hasManagementAccess(
  roles: readonly string[] | null | undefined
): boolean {
  return getManagementRoles(roles).length > 0;
}

export function canAccessManagementPage(
  roles: readonly string[] | null | undefined,
  page: ManagementPage
): boolean {
  const userRoles = getManagementRoles(roles);

  return managementPage(page).roles.some(role =>
    userRoles.includes(role)
  );
}

export function getLoginDestination(
  roles: readonly string[] | null | undefined
): string {
  return hasManagementAccess(roles)
    ? '/management'
    : '/account';
}
