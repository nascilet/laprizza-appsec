import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { TranslocoPipe } from '@jsverse/transloco';

import { ConfirmService } from '../../../../core/feedback/confirm.service';
import { FeedbackService } from '../../../../core/feedback/feedback.service';
import { notBlank } from '../../../../shared/forms/validators';
import { FieldError } from '../../../../shared/ui/field-error/field-error';
import { LoadingIndicator } from '../../../../shared/ui/loading-indicator/loading-indicator';
import { finalize } from 'rxjs';

import {
  CustomerAccountService,
  CustomerAddress,
  CustomerProfile,
} from '../../services/customer-account.service';

// Same limits as the back end (domain/customer/Address.js and Customer.js).
export const MAX_ADDRESSES = 10;
export const ADDRESS_LIMITS = { street: 200, city: 100, postalCode: 20 };
// Letters, digits, spaces and hyphens: Portuguese (4200-072) and foreign codes.
const POSTAL_CODE_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9 -]*[A-Za-z0-9])?$/;

function sameAddress(a: CustomerAddress, b: CustomerAddress): boolean {
  return (
    a.street.trim().toLowerCase() === b.street.trim().toLowerCase() &&
    a.city.trim().toLowerCase() === b.city.trim().toLowerCase() &&
    a.postalCode.trim().toUpperCase() === b.postalCode.trim().toUpperCase()
  );
}

/**
 * GDP01: the Customer keeps their own addresses up to date, in a page of
 * their own in the account area (like "Moradas favoritas" on take-away
 * sites), apart from the personal details.
 */
@Component({
  selector: 'app-addresses',
  standalone: true,
  imports: [TranslocoPipe, ReactiveFormsModule, FieldError, LoadingIndicator],
  templateUrl: './addresses.html',
  styleUrl: './addresses.scss',
})
export class Addresses implements OnInit {
  private readonly customerAccountService = inject(CustomerAccountService);
  private readonly feedback = inject(FeedbackService);
  private readonly confirmation = inject(ConfirmService);
  private readonly fb = inject(FormBuilder);

  readonly addressLimits = ADDRESS_LIMITS;
  readonly maxAddresses = MAX_ADDRESSES;

  readonly addressForm = this.fb.nonNullable.group({
    street: ['', [Validators.required, notBlank, Validators.maxLength(ADDRESS_LIMITS.street)]],
    city: ['', [Validators.required, notBlank, Validators.maxLength(ADDRESS_LIMITS.city)]],
    postalCode: [
      '',
      [
        Validators.required,
        notBlank,
        Validators.maxLength(ADDRESS_LIMITS.postalCode),
        Validators.pattern(POSTAL_CODE_PATTERN),
      ],
    ],
  });
  readonly addressErrorKey = signal('');
  // The form opens with "Add a new address", as on take-away sites.
  readonly adding = signal(false);
  readonly savingAddresses = signal(false);

  readonly profile = signal<CustomerProfile | null>(null);
  readonly isLoading = signal(false);
  readonly loadErrorKey = signal('');

  ngOnInit(): void {
    this.loadProfile();
  }

  loadProfile(): void {
    if (this.isLoading()) {
      return;
    }

    this.isLoading.set(true);
    this.loadErrorKey.set('');

    this.customerAccountService
      .getMyProfile()
      .pipe(finalize(() => this.isLoading.set(false)))
      .subscribe({
        next: profile => this.profile.set(profile),
        error: () => this.loadErrorKey.set('account.personal.errors.load'),
      });
  }

  addAddress(): void {
    const profile = this.profile();

    if (!profile || this.savingAddresses()) {
      return;
    }

    this.addressErrorKey.set('');

    if (this.addressForm.invalid) {
      this.addressForm.markAllAsTouched();
      return;
    }

    const value = this.addressForm.getRawValue();
    const address: CustomerAddress = {
      street: value.street.trim(),
      city: value.city.trim(),
      postalCode: value.postalCode.trim().toUpperCase(),
    };

    if (profile.addresses.some(existing => sameAddress(existing, address))) {
      this.addressErrorKey.set('account.personal.addresses.duplicate');
      return;
    }

    if (profile.addresses.length >= MAX_ADDRESSES) {
      this.addressErrorKey.set('account.personal.addresses.limit');
      return;
    }

    this.saveAddresses([...profile.addresses, address], 'account.personal.addresses.added', () => {
      this.addressForm.reset();
      this.adding.set(false);
    });
  }

  cancelAdding(): void {
    this.addressForm.reset();
    this.addressErrorKey.set('');
    this.adding.set(false);
  }

  async removeAddress(address: CustomerAddress): Promise<void> {
    const profile = this.profile();

    if (!profile || this.savingAddresses()) {
      return;
    }

    const confirmed = await this.confirmation.confirm({
      titleKey: 'account.personal.addresses.removeTitle',
      messageKey: 'account.personal.addresses.removeMessage',
      confirmKey: 'account.personal.addresses.remove',
      params: { address: `${address.street}, ${address.postalCode} ${address.city}` },
    });

    if (!confirmed) {
      return;
    }

    this.saveAddresses(
      profile.addresses.filter(existing => !sameAddress(existing, address)),
      'account.personal.addresses.removed'
    );
  }

  private saveAddresses(addresses: CustomerAddress[], successKey: string, onSaved?: () => void): void {
    this.savingAddresses.set(true);
    this.addressErrorKey.set('');

    this.customerAccountService
      .updateMyProfile({ addresses })
      .pipe(finalize(() => this.savingAddresses.set(false)))
      .subscribe({
        next: profile => {
          this.profile.set(profile);
          this.feedback.success(successKey);
          onSaved?.();
        },
        error: () => {
          // The typed address stays in the form so it can be corrected.
          this.addressErrorKey.set('account.personal.addresses.saveError');
        },
      });
  }
}
