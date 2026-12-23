import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { Observable, concat, finalize, last, map } from 'rxjs';

import { AuthService } from '../../../../core/auth/auth.service';
import { FeedbackService } from '../../../../core/feedback/feedback.service';
import { LoadingIndicator } from '../../../../shared/ui/loading-indicator/loading-indicator';
import { AccountSettings } from '../../../auth/account-settings/account-settings';
import {
  CustomerAccountService,
  CustomerProfile,
} from '../../services/customer-account.service';

/**
 * "My details", like "Os meus dados" on take-away sites: one form with the
 * Customer's name and phone number, which they keep up to date (the email
 * identifies the account and stays read-only), and their own
 * optional marketing consent (GDP01, never granted by default, AA07), saved
 * together with "Update details"; then signing in (a link to reset the
 * password, the link with Google, AA02). The addresses have a page of their
 * own.
 */
@Component({
  selector: 'app-personal-information',
  standalone: true,
  imports: [TranslocoPipe, FormsModule, RouterLink, LoadingIndicator, AccountSettings],
  templateUrl: './personal-information.html',
  styleUrl: './personal-information.scss',
})
export class PersonalInformation implements OnInit {
  private readonly customerAccountService = inject(CustomerAccountService);
  private readonly feedback = inject(FeedbackService);
  private readonly auth = inject(AuthService);

  readonly profile = signal<CustomerProfile | null>(null);

  // What the form holds, saved with "Update details".
  readonly name = signal('');
  readonly phoneNumber = signal('');
  readonly marketing = signal(false);

  readonly isLoading = signal(false);
  readonly isSaving = signal(false);
  readonly errorMessage = signal('');

  // Something to save: a new phone number or another consent choice.
  readonly hasChanges = computed(() => {
    const profile = this.profile();

    return !!profile && (
      this.name().trim() !== profile.user.name ||
      this.phoneNumber().trim() !== profile.phoneNumber ||
      this.marketing() !== (profile.marketingConsent?.granted ?? false)
    );
  });

  get nameValue(): string {
    return this.name();
  }

  set nameValue(value: string) {
    this.name.set(value);
  }

  get phoneNumberValue(): string {
    return this.phoneNumber();
  }

  set phoneNumberValue(value: string) {
    this.phoneNumber.set(value);
  }

  ngOnInit(): void {
    this.loadProfile();
  }

  loadProfile(): void {
    if (this.isLoading()) {
      return;
    }

    this.isLoading.set(true);
    this.errorMessage.set('');

    this.customerAccountService
      .getMyProfile()
      .pipe(finalize(() => this.isLoading.set(false)))
      .subscribe({
        next: profile => this.show(profile),
        error: () => this.errorMessage.set('account.personal.errors.load'),
      });
  }

  // Saves what changed: the name (it belongs to the user account), the phone
  // number, then the consent (its own request, so the consent keeps its date
  // of change, GDP01).
  save(): void {
    const profile = this.profile();

    if (!profile || this.isSaving() || this.isLoading() || !this.hasChanges()) {
      return;
    }

    const name = this.name().trim();
    const phoneNumber = this.phoneNumber().trim();

    if (!name) {
      this.errorMessage.set('account.personal.errors.requiredName');
      return;
    }

    if (!phoneNumber) {
      this.errorMessage.set('account.personal.errors.requiredPhone');
      return;
    }

    const requests: Observable<CustomerProfile>[] = [];

    if (name !== profile.user.name) {
      requests.push(this.auth.updateMyName(name).pipe(
        map(user => ({ ...this.profile()!, user: { ...profile.user, name: user.name ?? name } }))
      ));
    }

    if (phoneNumber !== profile.phoneNumber) {
      requests.push(this.customerAccountService.updateMyProfile({ phoneNumber }));
    }

    if (this.marketing() !== (profile.marketingConsent?.granted ?? false)) {
      requests.push(this.customerAccountService.updateMyMarketingConsent(this.marketing()));
    }

    this.isSaving.set(true);
    this.errorMessage.set('');

    concat(...requests)
      .pipe(last(), finalize(() => this.isSaving.set(false)))
      .subscribe({
        next: saved => {
          this.show(saved);
          this.feedback.success('account.personal.saveSuccess');
        },
        error: () => this.errorMessage.set('account.personal.errors.update'),
      });
  }

  private show(profile: CustomerProfile): void {
    this.profile.set(profile);
    this.name.set(profile.user.name);
    this.phoneNumber.set(profile.phoneNumber);
    this.marketing.set(profile.marketingConsent?.granted ?? false);
  }
}
