
import { Component, HostListener, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';

import {
  NavigationEnd,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet
} from '@angular/router';

import { TranslocoPipe } from '@jsverse/transloco';
import { filter, map, startWith, tap, timer } from 'rxjs';

import { ActiveOrderStore } from '../../features/ordering/active-order.store';
import { OrderDraftStore } from '../../features/ordering/order-draft.store';
import { PermissionService } from '../../core/auth/permissions';
import { AuthService } from '../../core/auth/auth.service';
import { LanguagePreferenceService } from '../../core/i18n/language-preference.service';
import { getManagementRoles } from '../../core/auth/role-access';

const ACTIVE_ORDER_REFRESH_MS = 20_000;

@Component({
  selector: 'app-customer-layout',
  standalone: true,
  imports: [
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    TranslocoPipe
  ],
  templateUrl: './customer-layout.html',
  styleUrl: './customer-layout.scss'
})
export class CustomerLayout {
  readonly i18n = inject(LanguagePreferenceService);
  readonly auth = inject(AuthService);
  readonly permissions = inject(PermissionService);
  // WEB08: pizzas in the order draft, shown on the cart icon.
  readonly draft = inject(OrderDraftStore);

  // WEB08: the client's open order, followed from the header ("My order").
  readonly activeOrder = inject(ActiveOrderStore);

  constructor() {
    // AA08: the public pages also show what the signed-in user may do (for
    // example, ordering only for guests and customers), so the session is
    // read once when the layout opens.
    if (!this.auth.user()) {
      this.auth.checkSession().subscribe();
    }

    // The status of the open order is read again every 20 seconds until it
    // is ready, so the header and the order page follow the kitchen.
    timer(0, ACTIVE_ORDER_REFRESH_MS)
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        if (this.activeOrder.inProgress()) {
          this.activeOrder.refresh();
        }
      });
  }

  private readonly router = inject(Router);

  readonly isHome = toSignal(
    this.router.events.pipe(
      filter(
        (event): event is NavigationEnd =>
          event instanceof NavigationEnd
      ),
      // The new page may start at any scroll position.
      tap(() => setTimeout(() => this.updateHomeSection())),
      map(() => this.isHomeUrl()),
      startWith(this.isHomeUrl())
    ),
    { initialValue: this.isHomeUrl() }
  );

  // The account icon stays highlighted on the pages it leads to.
  readonly isAccountPage = toSignal(
    this.router.events.pipe(
      filter(
        (event): event is NavigationEnd =>
          event instanceof NavigationEnd
      ),
      map(() => this.isAccountUrl()),
      startWith(this.isAccountUrl())
    ),
    { initialValue: this.isAccountUrl() }
  );

  // The cart belongs to ordering: shown on the order page and the cart.
  readonly isOrderingPage = toSignal(
    this.router.events.pipe(
      filter(
        (event): event is NavigationEnd =>
          event instanceof NavigationEnd
      ),
      map(() => this.isOrderingUrl()),
      startWith(this.isOrderingUrl())
    ),
    { initialValue: this.isOrderingUrl() }
  );

  private isOrderingUrl(): boolean {
    const path = this.router.url.split('?')[0].split('#')[0];
    return path === '/order' || path === '/cart';
  }

  private isAccountUrl(): boolean {
    const path = this.router.url.split('?')[0].split('#')[0];
    return path.startsWith('/account') || path === '/login';
  }

  // Section of the home page under the header, for the underline.
  readonly homeSection = signal<'home' | 'menu'>('home');

  private isHomeUrl(): boolean {
    return this.router.url.split('?')[0].split('#')[0] === '/';
  }

  // The menu counts as current once it fills the middle of the screen, since
  // being the last section it may never reach the top.
  @HostListener('window:scroll')
  @HostListener('window:resize')
  updateHomeSection(): void {
    const menu = document.getElementById('menu');

    this.homeSection.set(
      menu && menu.getBoundingClientRect().top <= window.innerHeight / 2
        ? 'menu'
        : 'home'
    );
  }

  goToHomeSection(event: Event, section: 'home' | 'menu'): void {
    event.preventDefault();

    void this.router
      .navigate(['/'], {
        fragment: section === 'menu' ? 'menu' : undefined
      })
      .then(() => {
        // On the home page already, the router does not scroll by itself.
        setTimeout(() => {
          if (section === 'home') {
            window.scrollTo({ top: 0, behavior: 'smooth' });
          } else {
            document
              .getElementById('menu')
              ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        });
      });
  }

  /*openAccount(): void {
    this.auth.checkSession().subscribe(authenticated => {
      void this.router.navigate(
        authenticated ? ['/account'] : ['/login']
      );
    });
  }*/
  openAccount(): void {
    this.auth.checkSession().subscribe(authenticated => {

      if (!authenticated) {
        void this.router.navigate(['/login']);
        return;
      }

      const roles = this.auth.user()?.roles ?? [];

      const hasManagementAccess =
        getManagementRoles(roles).length > 0;

      const isCustomer = roles.some(
        role => role.trim().toLowerCase() === 'customer'
      );

      if (hasManagementAccess && !isCustomer) {
        void this.router.navigate(['/management']);
        return;
      }

      if (isCustomer) {
        void this.router.navigate(['/account']);
        return;
      }

      void this.router.navigate(['/access-denied']);
    });
  }
}
