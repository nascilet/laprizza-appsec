import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoPipe } from '@jsverse/transloco';
import { finalize } from 'rxjs';

import {
  CustomerManagementService,
  type ManagedCustomer,
  type CustomerSearchFilters,
  type UpdateManagedCustomer,
} from '../customer-management.service';
import { Icon } from '../../../../shared/ui/icon/icon';
import { LoadingIndicator } from '../../../../shared/ui/loading-indicator/loading-indicator';

@Component({
  selector: 'app-customers',
  standalone: true,
  imports: [FormsModule, TranslocoPipe, Icon, LoadingIndicator],
  templateUrl: './customers-page.html',
  styleUrl: './customers-page.scss',
})
export class Customers implements OnInit {
  private readonly customerManagementService =
    inject(CustomerManagementService);

  readonly customers = signal<ManagedCustomer[]>([]);
  readonly count = signal(0);

  readonly isLoading = signal(false);
  readonly isSaving = signal(false);
  readonly errorMessage = signal('');
  readonly editErrorMessage = signal('');
  readonly successMessage = signal('');

  readonly searchName = signal('');
  readonly searchEmail = signal('');
  readonly searchPhoneNumber = signal('');

  readonly editingCustomer = signal<ManagedCustomer | null>(null);
  readonly editPhoneNumber = signal('');
  readonly editDietaryRestrictions = signal<string[]>([]);
  readonly newRestriction = signal('');

  ngOnInit(): void {
    this.loadCustomers();
  }

  loadCustomers(filters: CustomerSearchFilters = {}): void {
    if (this.isLoading()) return;

    this.isLoading.set(true);
    this.errorMessage.set('');

    this.customerManagementService
      .getCustomers(filters)
      .pipe(finalize(() => this.isLoading.set(false)))
      .subscribe({
        next: (response) => {
          this.customers.set(response.customers);
          this.count.set(response.count);
        },
        error: () => {
          this.errorMessage.set('management.customers.loadError');
        },
      });
  }

  searchCustomers(): void {
    this.loadCustomers({
      name: this.searchName().trim() || undefined,
      email: this.searchEmail().trim() || undefined,
      phoneNumber: this.searchPhoneNumber().trim() || undefined,
    });
  }

  clearSearch(): void {
    this.searchName.set('');
    this.searchEmail.set('');
    this.searchPhoneNumber.set('');

    this.loadCustomers();
  }

  startEditing(customer: ManagedCustomer): void {
    this.editingCustomer.set(customer);
    this.editPhoneNumber.set(customer.phoneNumber);
    this.editDietaryRestrictions.set([
      ...customer.dietaryRestrictions,
    ]);
    this.newRestriction.set('');
    this.editErrorMessage.set('');
    this.successMessage.set('');
  }

  cancelEditing(): void {
    this.editingCustomer.set(null);
    this.editPhoneNumber.set('');
    this.editDietaryRestrictions.set([]);
    this.newRestriction.set('');
    this.editErrorMessage.set('');
  }

  addRestriction(): void {
    const restriction = this.newRestriction().trim();

    if (!restriction) return;

    const alreadyExists = this.editDietaryRestrictions().some(
      (item) => item.toLowerCase() === restriction.toLowerCase(),
    );

    if (alreadyExists) {
      this.editErrorMessage.set(
        'management.customers.edit.errors.duplicateRestriction',
      );
      return;
    }

    this.editDietaryRestrictions.update((items) => [
      ...items,
      restriction,
    ]);

    this.newRestriction.set('');
    this.editErrorMessage.set('');
  }

  removeRestriction(restriction: string): void {
    this.editDietaryRestrictions.update((items) =>
      items.filter((item) => item !== restriction),
    );
  }

  saveCustomer(): void {
    const customer = this.editingCustomer();
    const phoneNumber = this.editPhoneNumber().trim();

    if (!customer || this.isSaving()) return;

    if (!phoneNumber) {
      this.editErrorMessage.set(
        'management.customers.edit.errors.requiredPhone',
      );
      return;
    }

    const updates: UpdateManagedCustomer = {
      phoneNumber,
      dietaryRestrictions: this.editDietaryRestrictions(),
    };

    this.isSaving.set(true);
    this.editErrorMessage.set('');
    this.successMessage.set('');

    this.customerManagementService
      .updateCustomer(customer.customerNumber, updates)
      .pipe(finalize(() => this.isSaving.set(false)))
      .subscribe({
        next: (updatedCustomer) => {
          this.customers.update((customers) =>
            customers.map((item) =>
              item.customerNumber === updatedCustomer.customerNumber
                ? {
                    ...item,
                    ...updatedCustomer,
                    user: updatedCustomer.user ?? item.user,
                  }
                : item,
            ),
          );

          this.editingCustomer.set(null);
          this.successMessage.set(
            'management.customers.edit.saveSuccess',
          );
        },
        error: () => {
          this.editErrorMessage.set(
            'management.customers.edit.errors.update',
          );
        },
      });
  }
}
