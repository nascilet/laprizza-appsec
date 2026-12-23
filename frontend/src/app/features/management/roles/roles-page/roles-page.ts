import { Component } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';

import {
  MANAGEMENT_PAGE_GROUPS,
  MANAGEMENT_ROLES,
  type ManagementPageDefinition,
  type ManagementRole,
} from '../../../../core/auth/management-pages';
import { Icon } from '../../../../shared/ui/icon/icon';

@Component({
  selector: 'app-roles',
  standalone: true,
  imports: [TranslocoPipe, Icon],
  templateUrl: './roles-page.html',
  styleUrl: './roles-page.scss',
})
export class Roles {
  readonly roles = [
    {
      key: 'administrator',
      name: 'Administrator',
      description: 'management.roles.administratorDescription',
      scope: 'management.roles.administratorScope',
    },
    {
      key: 'manager',
      name: 'Manager',
      description: 'management.roles.managerDescription',
      scope: 'management.roles.managerScope',
    },
    {
      key: 'staff',
      name: 'Staff',
      description: 'management.roles.staffDescription',
      scope: 'management.roles.staffScope',
    },
    {
      key: 'customer',
      name: 'Customer',
      description: 'management.roles.customerDescription',
      scope: 'management.roles.customerScope',
    },
    {
      key: 'guest',
      name: 'Guest',
      description: 'management.roles.guestDescription',
      scope: 'management.roles.guestScope',
    },
  ];

  readonly managementRoles = MANAGEMENT_ROLES;

  // The matrix shows the same table the access guard enforces (WEB03).
  readonly permissionGroups = MANAGEMENT_PAGE_GROUPS;

  hasPermission(
    page: ManagementPageDefinition,
    role: ManagementRole,
  ): boolean {
    return page.roles.includes(role);
  }
}
