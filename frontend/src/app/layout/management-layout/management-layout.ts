
import {
  Component,
  computed,
  HostListener,
  inject,
  signal
} from '@angular/core';

import {
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet
} from '@angular/router';

import { TranslocoPipe } from '@jsverse/transloco';

import { AuthService } from '../../core/auth/auth.service';

import {
  canAccessManagementPage,
  type ManagementRole
} from '../../core/auth/role-access';

import {
  MANAGEMENT_PAGE_GROUPS,
  managementPagePath
} from '../../core/auth/management-pages';

import { Icon } from '../../shared/ui/icon/icon';

import { LanguagePreferenceService } from '../../core/i18n/language-preference.service';

import { ManagementRoleService } from '../../core/auth/management-role.service';

@Component({
  selector: 'app-management-layout',
  standalone: true,
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    TranslocoPipe,
    Icon
  ],
  templateUrl: './management-layout.html',
  styleUrl: './management-layout.scss'
})
export class ManagementLayout {
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly roleService = inject(ManagementRoleService);

  readonly i18n = inject(LanguagePreferenceService);
  readonly activeRole = this.roleService.activeRole;

  readonly sidebarOpen = signal(false);
  readonly profileMenuOpen = signal(false);
  readonly loggingOut = signal(false);
  readonly logoutError = signal(false);

  readonly user = this.auth.user;

  readonly roleLabels: Record<ManagementRole, string> = {
    manager: 'management.layout.managerRole',
    staff: 'management.layout.staffRole',
    administrator: 'management.layout.administrator'
  };

  readonly visibleGroups = computed(() => {
    const roles = this.auth.user()?.roles ?? [];

    return MANAGEMENT_PAGE_GROUPS
      .map(group => ({
        title: group.titleKey,
        items: group.pages
          .filter(page => !page.hiddenFromNavigation && canAccessManagementPage(roles, page.page))
          .map(page => ({
            label: page.labelKey,
            path: managementPagePath(page.page),
            icon: page.icon
          }))
      }))
      .filter(group => group.items.length > 0);
  });

  readonly displayName = computed(() =>
    this.user()?.name ||
    this.user()?.email ||
    'LaPrizza'
  );

  readonly initials = computed(() => {
    const name = this.displayName().trim();
    const parts = name.split(/\s+/);

    return parts
      .slice(0, 2)
      .map(part => part.charAt(0).toUpperCase())
      .join('');
  });

  toggleSidebar(): void {
    this.sidebarOpen.update(value => !value);
    this.closeProfileMenu();
  }

  closeSidebar(): void {
    this.sidebarOpen.set(false);
    this.closeProfileMenu();
  }

  toggleProfileMenu(): void {
    this.profileMenuOpen.update(value => !value);
  }

  closeProfileMenu(): void {
    this.profileMenuOpen.set(false);
  }

  logout(): void {
    if (this.loggingOut()) return;

    this.loggingOut.set(true);
    this.logoutError.set(false);

    this.auth.logout().subscribe({
      next: () => {
        this.loggingOut.set(false);
        this.closeProfileMenu();
        void this.router.navigateByUrl('/');
      },
      error: error => {
        console.error('Management logout:', error.status);
        this.loggingOut.set(false);
        this.logoutError.set(true);
      }
    });
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.profileMenuOpen()) return;

    const target = event.target;

    if (!(target instanceof Node)) return;

    const element =
      target instanceof Element
        ? target
        : target.parentElement;

    if (!element?.closest('.sidebar-bottom')) {
      this.closeProfileMenu();
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.closeProfileMenu();
    this.sidebarOpen.set(false);
  }

  readonly hasCustomerRole = computed(() => {
    const roles = this.auth.user()?.roles ?? [];

    return roles.some(
      role => role.trim().toLowerCase() === 'customer'
    );
  });
  readonly debugRoles = computed(() =>
    this.auth.user()?.roles ?? []
  );
}
