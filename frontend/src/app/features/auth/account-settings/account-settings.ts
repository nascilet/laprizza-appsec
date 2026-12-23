import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, OnInit, signal, input } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';

import { AuthService } from '../../../core/auth/auth.service';
import { PasswordRecoveryService } from '../../../core/auth/password-recovery.service';
import { FeedbackService } from '../../../core/feedback/feedback.service';
import { Icon } from '../../../shared/ui/icon/icon';
import { LoadingIndicator } from '../../../shared/ui/loading-indicator/loading-indicator';

// Result codes the back end appends to the URL after the Google linking
// redirect (AA02), and how each one is reported.
const REDIRECT_RESULTS: Record<string, 'success' | 'info' | 'error'> = {
  google_linked: 'success',
  google_already_linked: 'info',
  google_already_linked_elsewhere: 'error',
  google_email_mismatch: 'error',
  google_link_cancelled: 'info',
  google_link_failed: 'error',
};

const ROLE_KEYS: Record<string, string> = {
  customer: 'settings.roles.customer',
  manager: 'settings.roles.manager',
  'laprizza manager': 'settings.roles.manager',
  staff: 'settings.roles.staff',
  employee: 'settings.roles.staff',
  'restaurant staff': 'settings.roles.staff',
  administrator: 'settings.roles.administrator',
  admin: 'settings.roles.administrator',
};

// Settings of the signed-in user's own account, shared by the customer
// account area and the management portal: account details (read only, roles
// are assigned by an Administrator, AA06) and sign-in security (Google linking, AA02; password change by a time-limited,
// single-use email link, AA01).
@Component({
  selector: 'app-account-settings',
  host: { '[class.plain]': 'plain()' },
  standalone: true,
  imports: [TranslocoPipe, Icon, LoadingIndicator],
  templateUrl: './account-settings.html',
  styleUrl: './account-settings.scss',
})
export class AccountSettings implements OnInit {
  // The account summary (name, e-mail, roles); off inside "My details",
  // which shows the person's details already.
  readonly showAccount = input(true);
  // Written straight on the page, without a card (the customer area).
  readonly plain = input(false);

  private readonly auth = inject(AuthService);
  private readonly passwordRecovery = inject(PasswordRecoveryService);
  private readonly feedback = inject(FeedbackService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly user = this.auth.user;

  readonly roleKeys = computed(() =>
    [...new Set((this.user()?.roles ?? []).map(role => ROLE_KEYS[role.trim().toLowerCase()]).filter(Boolean))]
  );

  readonly linked = signal(false);
  readonly loadingStatus = signal(true);
  readonly linking = signal(false);
  // Shown in the card, with a retry, when the link status cannot be checked.
  readonly statusErrorKey = signal('');

  readonly sendingPasswordLink = signal(false);

  ngOnInit(): void {
    this.readRedirectResult();
    this.loadGoogleStatus();
  }

  // ------------------------------------------------------------- Google

  loadGoogleStatus(): void {
    this.loadingStatus.set(true);
    this.statusErrorKey.set('');

    this.auth.getGoogleLinkStatus().subscribe({
      next: result => {
        this.linked.set(result.linked);
        this.loadingStatus.set(false);
      },
      error: (error: HttpErrorResponse) => {
        this.loadingStatus.set(false);
        this.statusErrorKey.set(
          error.status === 401 ? 'settings.security.errors.sessionExpired' : 'settings.security.errors.status'
        );
      },
    });
  }

  linkGoogle(): void {
    if (this.loadingStatus() || this.linking() || this.linked()) {
      return;
    }

    this.linking.set(true);

    this.auth.linkGoogleAccount().subscribe({
      next: ({ authorizationUrl }) => {
        try {
          const url = new URL(authorizationUrl);

          if (
            url.protocol !== 'https:' ||
            url.hostname !== 'accounts.google.com' ||
            url.username ||
            url.password
          ) {
            throw new Error('Invalid Google URL');
          }

          window.location.assign(url.toString());
        } catch {
          this.linking.set(false);
          this.feedback.error('settings.security.errors.invalidUrl');
        }
      },
      error: (error: HttpErrorResponse) => {
        this.linking.set(false);

        if (error.status === 409) {
          this.loadGoogleStatus();
          this.feedback.info('settings.security.notices.google_already_linked');
          return;
        }

        this.feedback.error(
          error.status === 401 ? 'settings.security.errors.sessionExpired' : 'settings.security.errors.linkFailed'
        );
      },
    });
  }

  // ------------------------------------------------------------- password

  // AA01: the password is changed through the same time-limited, single-use
  // link as the recovery flow, sent to the account's own email address.
  sendPasswordLink(): void {
    const email = this.user()?.email;

    if (!email || this.sendingPasswordLink()) {
      return;
    }

    this.sendingPasswordLink.set(true);

    this.passwordRecovery.requestLink(email).subscribe({
      next: () => {
        this.sendingPasswordLink.set(false);
        this.feedback.success('settings.security.passwordLinkSent', { email });
      },
      error: () => {
        this.sendingPasswordLink.set(false);
        this.feedback.error('settings.security.errors.passwordLink');
      },
    });
  }

  private readRedirectResult(): void {
    const params = this.route.snapshot.queryParamMap;
    const success = params.get('success');
    const error = params.get('error');
    const code = success || error;

    if (code && REDIRECT_RESULTS[code]) {
      const kind = success ? 'success' : REDIRECT_RESULTS[code];
      this.feedback[kind](`settings.security.notices.${code}`);
    }

    if (code) {
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { success: null, error: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
    }
  }
}
