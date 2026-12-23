import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  viewChild
} from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';

import { CatalogueEntry, CatalogueService } from '../../../management/catalogue/catalogue.service';
import { CatalogueGrid } from '../../../catalogue/components/catalogue-grid/catalogue-grid';
import { ProductDetail } from '../../../catalogue/components/product-detail/product-detail';
import { MenuSection, toSections } from '../../../catalogue/menu-sections';
import { LoadingIndicator } from '../../../../shared/ui/loading-indicator/loading-indicator';
import { OrderBuilder } from '../order-builder/order-builder';

type CatalogueState =
  | { state: 'loading' }
  | { state: 'error' }
  | { state: 'ready'; entries: CatalogueEntry[] };

/**
 * WEB08: "Order now". The pizzas of the public catalogue by category, under
 * a bar of categories, like a take-away site: Sprint 3 orders contain pizzas
 * only (BCK12), so the other products stay on the home menu. Pizzas are
 * ordered from their details, or customized in the pizza studio, which opens
 * in a dialog over the page, with the chosen pizza or empty ("Build your
 * pizza").
 * A search field above the pizzas filters them by name as the client types.
 */
@Component({
  selector: 'app-order-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslocoPipe, CatalogueGrid, ProductDetail, LoadingIndicator, OrderBuilder],
  templateUrl: './order-page.html',
  styleUrl: './order-page.scss'
})
export class OrderPage {
  private readonly catalogue = inject(CatalogueService);

  private readonly studioDialog = viewChild.required<ElementRef<HTMLDialogElement>>('studioDialog');

  readonly products = signal<CatalogueState>({ state: 'loading' });

  // Typed in the search field above the pizzas.
  readonly query = signal('');
  readonly term = computed(() => this.query().trim());

  // Only pizzas are ordered online (BCK12): the other products stay on the
  // home menu, where they say they are ordered at the restaurant.
  private readonly pizzas = computed(() => {
    const state = this.products();
    return state.state === 'ready' ? state.entries.filter(entry => entry.isPredefinedPizza) : [];
  });

  readonly sections = computed(() => toSections(this.pizzas()));

  // A search shows every matching pizza together, whatever its category.
  readonly results = computed(() => {
    const term = this.term().toLowerCase();
    return term ? this.pizzas().filter(entry => entry.name.toLowerCase().includes(term)) : [];
  });

  private readonly selectedId = signal<string | null>(null);

  // The category shown: the one picked, or the first.
  readonly selected = computed(() =>
    this.sections().find(section => section.id === this.selectedId()) ?? this.sections()[0] ?? null);

  // The studio: closed, or open with a menu pizza (or null, from scratch).
  readonly studio = signal<{ pizza: CatalogueEntry | null } | null>(null);

  // The product whose details are open.
  readonly detail = signal<CatalogueEntry | null>(null);

  // Confirmation of the last pizza added from the studio.
  readonly added = signal<string | null>(null);
  private addedTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    this.load();

    // The studio is a modal dialog, open while there is a studio to show.
    effect(() => {
      const dialog = this.studioDialog().nativeElement;

      if (this.studio() && !dialog.open) {
        dialog.showModal?.();
      } else if (!this.studio() && dialog.open) {
        dialog.close();
      }
    });

    inject(DestroyRef).onDestroy(() => clearTimeout(this.addedTimer));
  }

  load(): void {
    this.products.set({ state: 'loading' });
    this.catalogue.search({ limit: 100 }).subscribe({
      next: entries => this.products.set({ state: 'ready', entries }),
      error: () => this.products.set({ state: 'error' })
    });
  }

  selectSection(section: MenuSection): void {
    this.selectedId.set(section.id);
  }

  // Arrow keys move between the category tabs.
  moveSelection(step: number, event: Event): void {
    const sections = this.sections();
    const current = this.selected();

    if (!sections.length || !current) {
      return;
    }

    const next = sections[(sections.indexOf(current) + step + sections.length) % sections.length];
    this.selectSection(next);
    document.getElementById(`order-tab-${next.id}`)?.focus();
    event.preventDefault();
  }

  clearSearch(): void {
    this.query.set('');
  }

  openStudio(pizza: CatalogueEntry | null): void {
    this.detail.set(null);
    this.studio.set({ pizza });
  }

  closeStudio(): void {
    if (this.studio()) {
      this.studio.set(null);
    }
  }

  onAdded(name: string): void {
    this.studio.set(null);
    this.added.set(name);
    clearTimeout(this.addedTimer);
    this.addedTimer = setTimeout(() => this.added.set(null), 5000);
  }
}
