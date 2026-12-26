import { Component, DestroyRef, effect, ElementRef, inject, OnInit, signal, viewChild } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { Subscription } from 'rxjs';
import { AllergenNamePipe } from '../../allergens/allergen-name';

import { describeApiError } from '../../../../core/feedback/api-error';
import { Icon } from '../../../../shared/ui/icon/icon';
import { LoadingIndicator } from '../../../../shared/ui/loading-indicator/loading-indicator';

import { ProductInfoDetail } from '../../product-info/product-info-detail/product-info-detail';
import { PRODUCT_PAGE_SIZE } from '../../products/product.service';
import { CatalogueEntry, CatalogueService } from '../catalogue.service';

interface CategoryOption {
  code: string;
  name: string;
}

// WEB05: sellable catalogue of BCK11, for managers and staff.
// Read only: it shows the active products as they are offered for sale,
// with their prices, availability and allergens. "Details" opens the full
// information of a product (BCK11) over the list; the product is kept in the
// URL (?id=) so the details can be shared.
@Component({
  selector: 'app-catalogue-page',
  standalone: true,
  imports: [ReactiveFormsModule, TranslocoPipe, LoadingIndicator, Icon, AllergenNamePipe, ProductInfoDetail],
  templateUrl: './catalogue-page.html',
  styleUrl: './catalogue-page.scss'
})
export class CataloguePage implements OnInit {
  private readonly catalogueService = inject(CatalogueService);
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly pageSize = PRODUCT_PAGE_SIZE;

  readonly entries = signal<CatalogueEntry[]>([]);
  readonly loading = signal(false);
  readonly loadErrorKey = signal('');
  readonly filtered = signal(false);
  readonly skip = signal(0);
  readonly hasNextPage = signal(false);

  // Staff cannot read the category list, so the options come from the
  // catalogue itself (from the unfiltered results).
  readonly categoryOptions = signal<CategoryOption[]>([]);

  readonly filterForm = this.fb.nonNullable.group({
    name: [''],
    categoryCode: ['']
  });

  // The product whose details are open, if any.
  readonly detailId = signal<string | null>(null);

  private readonly detailDialog = viewChild.required<ElementRef<HTMLDialogElement>>('detailDialog');

  // Only the latest search may update the page: a slower earlier response
  // must not overwrite the results of a newer one.
  private loadSubscription?: Subscription;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.loadSubscription?.unsubscribe());

    // The details dialog follows the chosen product.
    effect(() => {
      const dialog = this.detailDialog().nativeElement;

      if (this.detailId() && !dialog.open) {
        dialog.showModal?.();
      } else if (!this.detailId() && dialog.open) {
        dialog.close?.();
      }
    });
  }

  ngOnInit(): void {
    this.load();
    this.detailId.set(this.route.snapshot.queryParamMap.get('id'));
  }

  openDetails(entry: CatalogueEntry): void {
    this.detailId.set(entry.id);
    void this.router.navigate([], { relativeTo: this.route, queryParams: { id: entry.id }, replaceUrl: true });
  }

  closeDetails(): void {
    this.detailId.set(null);
    void this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
  }

  load(): void {
    const value = this.filterForm.getRawValue();

    this.loadSubscription?.unsubscribe();
    this.loading.set(true);
    this.loadErrorKey.set('');

    this.loadSubscription = this.catalogueService
      .search({
        name: value.name,
        categoryCode: value.categoryCode,
        limit: this.pageSize + 1,
        skip: this.skip()
      })
      .subscribe({
        next: entries => {
          this.entries.set(entries.slice(0, this.pageSize));
          this.hasNextPage.set(entries.length > this.pageSize);
          this.filtered.set(value.name.trim() !== '' || value.categoryCode !== '');

          if (!value.categoryCode) {
            this.addCategoryOptions(entries);
          }

          this.loading.set(false);
        },
        error: error => {
          this.entries.set([]);
          this.hasNextPage.set(false);
          this.loadErrorKey.set(describeApiError(error).messageKey);
          this.loading.set(false);
        }
      });
  }

  search(): void {
    this.skip.set(0);
    this.load();
  }

  clearFilters(): void {
    this.filterForm.reset();
    this.search();
  }

  previousPage(): void {
    this.skip.update(skip => Math.max(0, skip - this.pageSize));
    this.load();
  }

  nextPage(): void {
    this.skip.update(skip => skip + this.pageSize);
    this.load();
  }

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

  private addCategoryOptions(entries: CatalogueEntry[]): void {
    const options = new Map(
      this.categoryOptions().map(option => [option.code, option])
    );

    for (const entry of entries) {
      if (entry.category) {
        options.set(entry.category.code, entry.category);
      }
    }

    this.categoryOptions.set(
      [...options.values()].sort((a, b) => a.name.localeCompare(b.name))
    );
  }
}
