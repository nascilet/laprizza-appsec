import {
  computed,
  inject,
  Injectable
} from '@angular/core';

import { AuthService } from './auth.service';

import {
  getManagementRoles,
  type ManagementRole
} from './role-access';

export type { ManagementRole } from './role-access';

@Injectable({
  providedIn: 'root'
})
export class ManagementRoleService {
  private readonly auth = inject(AuthService);

  readonly roles = computed(() =>
    getManagementRoles(this.auth.user()?.roles)
  );

  readonly activeRole = computed<ManagementRole | null>(() => {
    const roles = this.roles();

    if (roles.includes('administrator')) {
      return 'administrator';
    }

    if (roles.includes('manager')) {
      return 'manager';
    }

    if (roles.includes('staff')) {
      return 'staff';
    }

    return null;
  });

  readonly hasAccess = computed(() =>
    this.roles().length > 0
  );
}
