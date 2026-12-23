import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';

import { ConfirmService } from '../../../../core/feedback/confirm.service';
import { FeedbackService } from '../../../../core/feedback/feedback.service';
import { LoadingIndicator } from '../../../../shared/ui/loading-indicator/loading-indicator';

import { Icon } from '../../../../shared/ui/icon/icon';

import {
  CustomerAccountService,
  type CustomerProfile,
  type UpdateCustomerProfile,
} from '../../services/customer-account.service';

@Component({
  selector: 'app-dietary-restrictions',
  standalone: true,
  imports: [TranslocoPipe, FormsModule, RouterLink, Icon, LoadingIndicator],
  templateUrl: './dietary-restrictions.html',
  styleUrl: './dietary-restrictions.scss',
})
export class DietaryRestrictions implements OnInit {
  private readonly customerAccountService = inject(CustomerAccountService);
  private readonly feedback = inject(FeedbackService);
  private readonly confirmation = inject(ConfirmService);

  readonly restrictions = signal<string[]>([]);
  readonly newRestriction = signal('');

  // GDP01: explicit consent, never ticked by default.
  readonly consent = signal(false);
  readonly consentStored = signal(false);

  readonly isLoading = signal(false);
  readonly isSaving = signal(false);
  readonly hasLoadedProfile = signal(false);

  readonly errorMessage = signal('');

  get newRestrictionValue(): string {
    return this.newRestriction();
  }

  set newRestrictionValue(value: string) {
    this.newRestriction.set(value);
  }

  ngOnInit(): void {
    this.loadRestrictions();
  }

  loadRestrictions(): void {
    this.isLoading.set(true);
    this.errorMessage.set('');

    this.customerAccountService.getMyProfile().subscribe({
      next: (profile) => {
        this.showProfile(profile);
        this.hasLoadedProfile.set(true);
        this.isLoading.set(false);
      },
      error: () => {
        this.errorMessage.set('account.dietary.errors.load');
        this.isLoading.set(false);
      },
    });
  }

  setConsent(granted: boolean): void {
    this.consent.set(granted);
    this.errorMessage.set('');
  }

  addRestriction(): void {
    const restriction = this.newRestriction().trim();

    if (!restriction) {
      return;
    }

    const alreadyExists = this.restrictions().some(
      (item) => item.toLowerCase() === restriction.toLowerCase(),
    );

    if (alreadyExists) {
      this.errorMessage.set('account.dietary.errors.duplicate');
      return;
    }

    this.restrictions.update((current) => [...current, restriction]);
    this.newRestriction.set('');
    this.errorMessage.set('');
  }

  removeRestriction(restriction: string): void {
    this.restrictions.update((current) =>
      current.filter((item) => item !== restriction),
    );

    this.errorMessage.set('');
  }

  async saveRestrictions(): Promise<void> {
    if (this.isSaving()) {
      return;
    }

    const changes = this.pendingChanges();

    if (changes === null) {
      this.errorMessage.set('account.dietary.errors.consentRequired');
      return;
    }

    // WEB04: withdrawing the consent removes every restriction.
    if (changes.dietaryConsent === false && !(await this.confirmWithdrawal())) {
      return;
    }

    this.isSaving.set(true);
    this.errorMessage.set('');

    this.customerAccountService.updateMyProfile(changes).subscribe({
      next: (profile) => {
        this.showProfile(profile);
        this.feedback.success('account.dietary.saveSuccess');
        this.isSaving.set(false);
      },
      error: () => {
        this.errorMessage.set('account.dietary.errors.update');
        this.isSaving.set(false);
      },
    });
  }

  // What to send, or null when there are restrictions without consent.
  private pendingChanges(): UpdateCustomerProfile | null {
    if (this.consent()) {
      return { dietaryRestrictions: this.restrictions(), dietaryConsent: true };
    }

    if (this.consentStored()) {
      return { dietaryConsent: false };
    }

    return this.restrictions().length > 0 ? null : { dietaryRestrictions: [] };
  }

  private confirmWithdrawal(): Promise<boolean> {
    return this.confirmation.confirm({
      titleKey: 'account.dietary.consent.withdrawTitle',
      messageKey: 'account.dietary.consent.withdrawMessage',
      confirmKey: 'account.dietary.consent.withdraw',
    });
  }

  private showProfile(profile: CustomerProfile): void {
    const granted = profile.dietaryConsent?.granted === true;

    this.restrictions.set([...profile.dietaryRestrictions]);
    this.consent.set(granted);
    this.consentStored.set(granted);
  }
}
