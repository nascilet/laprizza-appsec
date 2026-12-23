
import { TranslocoPipe } from '@jsverse/transloco';

import {
  Component,
  computed,
  inject,
  signal
} from '@angular/core';

import {
  Router,
  RouterLink,
  RouterLinkActive
} from '@angular/router';

import { AuthService } from '../../../../core/auth/auth.service';

import {
  hasManagementAccess
} from '../../../../core/auth/role-access';


@Component({
  selector: 'app-account-sidebar',
  standalone: true,
  imports: [
    RouterLink,
    RouterLinkActive,
    TranslocoPipe
  ],
  templateUrl: './account-sidebar.html',
  styleUrl: './account-sidebar.scss'
})
export class AccountSidebar {
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);

  readonly loggingOut = signal(false);
  readonly logoutError = signal(false);

  readonly canManage = computed(() =>
    hasManagementAccess(this.auth.user()?.roles)
  );

  // Each section with a line saying what it holds, as on take-away sites.
  readonly links: { label: string; path: string }[] = [
    { label: 'personal', path: '/account/personal-information' },
    { label: 'orders', path: '/account/orders' },
    { label: 'addresses', path: '/account/addresses' },
    { label: 'dietary', path: '/account/dietary-restrictions' },
    { label: 'sharedResources', path: '/account/shared-resources' },
  ];

  logout(): void {
    if (this.loggingOut()) return;

    this.logoutError.set(false);
    this.loggingOut.set(true);

    this.auth.logout().subscribe({
      next: () => {
        this.loggingOut.set(false);
        void this.router.navigateByUrl('/');
      },
      error: error => {
        console.error('Logout request failed:', error.status);
        this.loggingOut.set(false);
        this.logoutError.set(true);
      }
    });
  }
}
