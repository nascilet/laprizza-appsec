import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { TranslocoPipe } from '@jsverse/transloco';

import { describeApiError } from '../../../../core/feedback/api-error';
import { FeedbackService } from '../../../../core/feedback/feedback.service';
import { integer } from '../../../../shared/forms/validators';
import { FieldError } from '../../../../shared/ui/field-error/field-error';
import { Icon } from '../../../../shared/ui/icon/icon';
import { LoadingIndicator } from '../../../../shared/ui/loading-indicator/loading-indicator';

import { PRODUCT_PAGE_SIZE } from '../../products/product.service';
import { CategoryService, ProductCategory } from '../../categories/category.service';
import { StockEntry, StockService } from '../stock.service';

type Adjustment = 'increase' | 'decrease';

// WEB05: stock information of BCK08.
// Lists the stock-controlled products and increases or decreases their units.
@Component({
  selector: 'app-stock-page',
  standalone: true,
  imports: [ReactiveFormsModule, TranslocoPipe, FieldError, LoadingIndicator, Icon],
  templateUrl: './stock-page.html'
})
export class StockPage implements OnInit {
  private readonly stockService = inject(StockService);
  private readonly categoryService = inject(CategoryService);
  private readonly feedback = inject(FeedbackService);
  private readonly fb = inject(FormBuilder);

  readonly pageSize = PRODUCT_PAGE_SIZE;

  readonly entries = signal<StockEntry[]>([]);
  readonly loading = signal(false);
  readonly loadErrorKey = signal('');
  readonly filtered = signal(false);
  readonly skip = signal(0);
  readonly hasNextPage = signal(false);

  readonly categories = signal<ProductCategory[]>([]);

  readonly adjustingId = signal<string | null>(null);
  readonly saving = signal(false);
  readonly adjustErrorKey = signal('');

  private readonly categoryNames = computed(
    () => new Map(this.categories().map(category => [category.code, category.name]))
  );

  readonly filterForm = this.fb.nonNullable.group({
    name: [''],
    categoryCode: [''],
    active: ['']
  });

  readonly adjustForm = this.fb.group({
    quantity: this.fb.control<number | null>(null, [
      Validators.required,
      Validators.min(1),
      integer
    ])
  });

  ngOnInit(): void {
    // The category names are a convenience: the page works without them.
    this.categoryService.list().subscribe({
      next: categories => this.categories.set(categories),
      error: () => this.categories.set([])
    });

    this.load();
  }

  load(): void {
    const value = this.filterForm.getRawValue();

    this.loading.set(true);
    this.loadErrorKey.set('');

    this.stockService
      .search({
        name: value.name,
        categoryCode: value.categoryCode,
        active: value.active === '' ? undefined : value.active === 'true',
        limit: this.pageSize + 1,
        skip: this.skip()
      })
      .subscribe({
        next: entries => {
          this.entries.set(entries.slice(0, this.pageSize));
          this.hasNextPage.set(entries.length > this.pageSize);
          this.filtered.set(
            Object.values(value).some(filter => filter.trim() !== '')
          );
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

  startAdjust(entry: StockEntry): void {
    this.adjustingId.set(entry.productId);
    this.adjustErrorKey.set('');
    this.adjustForm.reset({ quantity: null });
  }

  cancelAdjust(): void {
    this.adjustingId.set(null);
    this.adjustErrorKey.set('');
  }

  adjust(entry: StockEntry, adjustment: Adjustment): void {
    if (this.saving()) {
      return;
    }

    if (this.adjustForm.invalid) {
      this.adjustForm.markAllAsTouched();
      return;
    }

    const quantity = Number(this.adjustForm.controls.quantity.value);

    // The stock can never become negative.
    if (adjustment === 'decrease' && quantity > entry.stockUnits) {
      this.adjustErrorKey.set('management.stock.insufficient');
      return;
    }

    const request = adjustment === 'increase'
      ? this.stockService.increase(entry.productId, quantity)
      : this.stockService.decrease(entry.productId, quantity);

    this.saving.set(true);
    this.adjustErrorKey.set('');

    request.subscribe({
      next: level => {
        this.saving.set(false);
        this.adjustingId.set(null);
        this.feedback.success('management.stock.adjusted', {
          name: level.productName,
          units: level.stockUnits
        });
        this.load();
      },
      error: error => {
        this.saving.set(false);

        const apiError = describeApiError(error);

        if (apiError.kind === 'notFound') {
          this.adjustingId.set(null);
          this.feedback.error('management.stock.notFound');
          this.load();
        } else if (apiError.kind === 'validation') {
          this.adjustErrorKey.set('management.stock.rejected');
        } else if (apiError.kind === 'conflict') {
          // Someone else changed the stock meanwhile: show the current value.
          this.adjustingId.set(null);
          this.feedback.error('management.stock.changedMeanwhile');
          this.load();
        } else {
          this.adjustErrorKey.set(apiError.messageKey);
        }
      }
    });
  }

  categoryName(id: string): string {
    return this.categoryNames().get(id) ?? '—';
  }
}
