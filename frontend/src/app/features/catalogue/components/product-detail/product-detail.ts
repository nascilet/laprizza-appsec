import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';

import { PermissionService } from '../../../../core/auth/permissions';
import { Icon } from '../../../../shared/ui/icon/icon';
import { AllergenNamePipe } from '../../../management/allergens/allergen-name';
import { CatalogueEntry } from '../../../management/catalogue/catalogue.service';
import { OrderDraftStore } from '../../../ordering/order-draft.store';
import { MAX_QUANTITY_PER_LINE } from '../../../ordering/ordering.models';
import { canBeOrdered, startingSize } from '../../catalogue-prices';

/**
 * Details of a product of the public catalogue (BCK11), opened from its card:
 * description, ingredients, availability, sizes and prices, allergens, like
 * the catalogue card of the Manager. On the home menu it only informs; other
 * products than pizzas say they are ordered at the restaurant, since Sprint 3
 * orders contain pizzas only (BCK12). On the order page (`ordering`), a
 * predefined pizza is ordered here in any orderable size (WEB08), starting
 * from the size of its "from" price.
 */
@Component({
  selector: 'app-product-detail',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslocoPipe, RouterLink, Icon, AllergenNamePipe],
  templateUrl: './product-detail.html',
  styleUrl: './product-detail.scss'
})
export class ProductDetail {
  private readonly permissions = inject(PermissionService);
  readonly draft = inject(OrderDraftStore);

  // The product shown; null closes the dialog.
  readonly entry = input<CatalogueEntry | null>(null);
  // The order page: pizzas can be ordered from the details.
  readonly ordering = input(false);

  readonly closed = output<void>();

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  readonly maxQuantity = MAX_QUANTITY_PER_LINE;
  readonly sizeCode = signal<string | null>(null);
  readonly quantity = signal(1);
  // Name of the pizza just added, for the confirmation.
  readonly added = signal<string | null>(null);

  // AA08: ordering is for guests and customers.
  readonly canOrder = computed(() => {
    const entry = this.entry();
    return this.ordering() && !!entry && canBeOrdered(entry) && this.permissions.can('SUBMIT_OWN_ORDER');
  });

  // As in the catalogue of the Manager.
  availabilityKey(entry: CatalogueEntry): string {
    switch (entry.availability) {
      case 'PARTIALLY_AVAILABLE':
        return 'management.catalogue.partiallyAvailable';
      case 'UNAVAILABLE':
        return 'management.catalogue.unavailable';
      default:
        return 'management.catalogue.available';
    }
  }

  readonly price = computed(() => {
    const entry = this.entry();

    if (!entry) {
      return null;
    }

    return entry.isPredefinedPizza
      ? entry.availableSizes?.find(size => size.code === this.sizeCode())?.price ?? null
      : entry.price;
  });

  constructor() {
    // Each product opens in the size of its "from" price, with one unit.
    effect(() => {
      const entry = this.entry();
      const dialog = this.dialog().nativeElement;

      if (entry) {
        this.sizeCode.set(startingSize(entry)?.code ?? null);
        this.quantity.set(1);
        this.added.set(null);

        if (!dialog.open) {
          dialog.showModal?.();
        }
      } else if (dialog.open) {
        dialog.close();
      }
    });
  }

  close(): void {
    this.closed.emit();
  }

  // A click on the backdrop (outside the content) closes the dialog.
  onBackdropClick(event: MouseEvent): void {
    if (event.target === this.dialog().nativeElement) {
      this.close();
    }
  }

  // Another size is a new choice: the confirmation of the last one goes away
  // and the order buttons come back.
  selectSize(code: string): void {
    this.sizeCode.set(code);
    this.added.set(null);
  }

  changeQuantity(delta: number): void {
    this.quantity.update(quantity => Math.min(this.maxQuantity, Math.max(1, quantity + delta)));
  }

  order(): void {
    const entry = this.entry();
    const size = entry?.availableSizes?.find(candidate => candidate.code === this.sizeCode());

    if (!entry || !size || !this.canOrder() || !this.draft.canAddPizzas()) {
      return;
    }

    this.draft.add(
      { kind: 'PREDEFINED', productId: entry.id, pizzaSizeCode: size.code },
      this.quantity(),
      {
        name: entry.name,
        sizeName: size.name,
        components: (entry.defaultConfiguration ?? []).map(component => component.name ?? '').filter(Boolean),
        estimatedUnitPrice: size.price
      }
    );
    this.added.set(entry.name);
  }
}
