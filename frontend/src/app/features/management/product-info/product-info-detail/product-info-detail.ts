import { Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';

import { ManagementRoleService } from '../../../../core/auth/management-role.service';
import { describeApiError } from '../../../../core/feedback/api-error';
import { LanguagePreferenceService } from '../../../../core/i18n/language-preference.service';
import { Icon } from '../../../../shared/ui/icon/icon';
import { LoadingIndicator } from '../../../../shared/ui/loading-indicator/loading-indicator';
import { AllergenNamePipe } from '../../allergens/allergen-name';
import { CatalogueEntry, CatalogueService } from '../../catalogue/catalogue.service';
import {
  PredefinedPizzaService,
  SizeProblem,
  UnavailabilityReason
} from '../../predefined-pizzas/predefined-pizza.service';

// BCK11: the details of one sellable product (name, description, category,
// prices, allergens and, for a predefined pizza, its default configuration
// and sizes). Read only; Manager and Staff. Opened from the sellable
// catalogue, over the list.
@Component({
  selector: 'app-product-info-detail',
  standalone: true,
  imports: [TranslocoPipe, LoadingIndicator, Icon, AllergenNamePipe],
  templateUrl: './product-info-detail.html'
})
export class ProductInfoDetail {
  private readonly catalogue = inject(CatalogueService);
  private readonly pizzaService = inject(PredefinedPizzaService);
  private readonly managementRoles = inject(ManagementRoleService);
  private readonly languages = inject(LanguagePreferenceService);

  // The product to show.
  readonly productId = input.required<string>();
  readonly closed = output<void>();

  readonly selected = signal<CatalogueEntry | null>(null);
  readonly detailLoading = signal(false);
  readonly detailErrorKey = signal('');

  // Managers also see why a pizza size is unavailable; that information
  // comes from a Manager-only endpoint, so Staff does not ask for it.
  readonly isManager = computed(() => this.managementRoles.roles().includes('manager'));
  readonly sizeProblems = signal<Record<string, SizeProblem[]>>({});
  readonly hasSizeProblems = computed(() =>
    Object.values(this.sizeProblems()).some(problems => problems.length > 0)
  );

  constructor() {
    effect(() => {
      const id = this.productId();
      untracked(() => this.loadDetails(id));
    });
  }

  close(): void {
    this.closed.emit();
  }

  loadDetails(id: string): void {
    this.detailLoading.set(true);
    this.detailErrorKey.set('');

    this.catalogue.get(id).subscribe({
      next: product => {
        this.selected.set(product);
        this.detailLoading.set(false);
        this.loadSizeProblems(product);
      },
      error: error => {
        const apiError = describeApiError(error);

        this.selected.set(null);
        this.detailErrorKey.set(
          apiError.kind === 'notFound' ? 'management.productInfo.notFound' : apiError.messageKey
        );
        this.detailLoading.set(false);
      }
    });
  }

  // One sentence per reason, naming every component it applies to:
  // "Mozzarella and Dough have no price for this size."
  sizeExplanations(sizeId: string): { key: string; params: Record<string, string> }[] {
    const byReason = new Map<UnavailabilityReason, string[]>();

    for (const problem of this.sizeProblems()[sizeId] ?? []) {
      const names = byReason.get(problem.reason) ?? [];
      const name = problem.componentName ?? '—';

      if (!names.includes(name)) {
        names.push(name);
      }

      byReason.set(problem.reason, names);
    }

    return [...byReason].map(([reason, names]) => ({
      key: names.length > 1
        ? `management.predefinedPizzas.reasonsPlural.${reason}`
        : `management.predefinedPizzas.reasons.${reason}`,
      params: { component: names[0], components: this.joinNames(names) }
    }));
  }

  availabilityKey(entry: CatalogueEntry): string {
    switch (entry.availability) {
      case 'AVAILABLE':
        return 'management.catalogue.available';
      case 'PARTIALLY_AVAILABLE':
        return 'management.catalogue.partiallyAvailable';
      default:
        return 'management.catalogue.unavailable';
    }
  }

  priceLabel(entry: CatalogueEntry): string {
    if (entry.price !== null) {
      return `${entry.price.toFixed(2)} €`;
    }

    const prices = (entry.availableSizes ?? []).map(size => size.price);

    return prices.length ? `${Math.min(...prices).toFixed(2)} €+` : '—';
  }

  private joinNames(names: string[]): string {
    const locale = this.languages.language() === 'pt' ? 'pt-PT' : 'en';

    return new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' }).format(names);
  }

  private loadSizeProblems(product: CatalogueEntry): void {
    this.sizeProblems.set({});

    if (!product.isPredefinedPizza || !this.isManager() || !product.unavailableSizes?.length) {
      return;
    }

    this.pizzaService.availableSizes(product.id).subscribe({
      next: sizes => this.sizeProblems.set(
        Object.fromEntries(sizes.unavailablePizzaSizes.map(size => [size.code, size.problems]))
      ),
      // Only an explanation: the details stay usable without it.
      error: () => this.sizeProblems.set({})
    });
  }
}
