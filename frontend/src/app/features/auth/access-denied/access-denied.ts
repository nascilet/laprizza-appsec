
import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';

import { AuthService } from '../../../core/auth/auth.service';

@Component({
  selector: 'app-access-denied',
  standalone: true,
  imports: [RouterLink, TranslocoPipe],
  template: `
    <section class="access-denied">
      <div class="content">
        <div class="code">403</div>

        <h1>
          {{ 'accessDenied.title' | transloco }}
        </h1>

        <p>
          {{ 'accessDenied.message' | transloco }}
        </p>

        <a [routerLink]="returnRoute">
          {{ 'accessDenied.back' | transloco }}
        </a>
      </div>
    </section>
  `,
  styles: [`
    :host {
      display: block;
      min-height: 65vh;
    }

    .access-denied {
      display: grid;
      place-items: center;
      min-height: 65vh;
      padding: 32px 20px;
      background: #21130f;
      color: #fff4e8;
      text-align: center;
    }

    .content {
      max-width: 480px;
    }

    .code {
      font-size: 72px;
      font-weight: 800;
      color: #d77859;
    }

    h1 {
      font-size: 32px;
      margin: 12px 0;
    }

    p {
      color: #d1b7a9;
      line-height: 1.6;
      margin-bottom: 28px;
    }

    a {
      display: inline-block;
      padding: 13px 22px;
      border-radius: 10px;
      background: var(--lp-accent);
      color: white;
      text-decoration: none;
      font-weight: 600;
    }

    a:hover {
      background: #c45e42;
    }
  `]
})
export class AccessDenied {
  private readonly auth = inject(AuthService);

  get returnRoute(): string {
    const roles = this.auth.user()?.roles ?? [];

    const hasManagementRole = roles.some(role =>
      ['manager', 'staff', 'administrator'].includes(
        role.trim().toLowerCase()
      )
    );

    if (hasManagementRole) {
      return '/management';
    }

    const isCustomer = roles.some(role =>
      role.trim().toLowerCase() === 'customer'
    );

    if (isCustomer) {
      return '/account';
    }

    return '/';
  }
}
