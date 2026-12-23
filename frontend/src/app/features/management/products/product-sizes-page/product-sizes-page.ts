import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { forkJoin } from 'rxjs';

import { describeApiError } from '../../../../core/feedback/api-error';
import { ConfirmService } from '../../../../core/feedback/confirm.service';
import { FeedbackService } from '../../../../core/feedback/feedback.service';
import { integer } from '../../../../shared/forms/validators';
import { FieldError } from '../../../../shared/ui/field-error/field-error';
import { Icon } from '../../../../shared/ui/icon/icon';
import { LoadingIndicator } from '../../../../shared/ui/loading-indicator/loading-indicator';

import { PizzaSize, PizzaSizeService } from '../../pizza-sizes/pizza-size.service';
import {
  ComponentSizeConfiguration,
  MEASUREMENT_UNITS,
  MeasurementUnit,
  Product,
  ProductService
} from '../product.service';

interface SizeRow {
  size: PizzaSize;
  configuration: ComponentSizeConfiguration | null;
}

// WEB05: size-dependent component configurations of BCK07.
// For one pizza component, the price and the stock units consumed per pizza size.
@Component({
  selector: 'app-product-sizes-page',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, TranslocoPipe, FieldError, LoadingIndicator, Icon],
  templateUrl: './product-sizes-page.html'
})
export class ProductSizesPage implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly productService = inject(ProductService);
  private readonly pizzaSizeService = inject(PizzaSizeService);
  private readonly feedback = inject(FeedbackService);
  private readonly confirmation = inject(ConfirmService);
  private readonly fb = inject(FormBuilder);

  private readonly productId = this.route.snapshot.paramMap.get('id') ?? '';

  readonly product = signal<Product | null>(null);
  readonly measurementUnits = MEASUREMENT_UNITS;
  readonly savingUnit = signal(false);

  // The measure belongs to the product (not to each size), so changing it
  // here updates the product and every quantity shown on this page.
  changeMeasurementUnit(unit: MeasurementUnit): void {
    const current = this.product();

    if (!current || this.savingUnit() || current.measurementUnit === unit) {
      return;
    }

    this.savingUnit.set(true);

    this.productService.update(current.id, { measurementUnit: unit }).subscribe({
      next: updated => {
        this.savingUnit.set(false);
        this.product.set(updated);
        this.feedback.success('management.productSizes.unitSaved', { name: updated.name });
      },
      error: error => {
        this.savingUnit.set(false);
        // Restore the select to the saved measure.
        this.product.set({ ...current });
        this.feedback.error(describeApiError(error).messageKey);
      }
    });
  }

  // Short label of the measure the product counts its stock in.
  productUnitKey(): string {
    return `management.measurementUnits.short.${this.product()?.measurementUnit ?? 'UNIT'}`;
  }
  readonly sizes = signal<PizzaSize[]>([]);
  readonly configurations = signal<ComponentSizeConfiguration[]>([]);
  readonly loading = signal(false);
  readonly loadErrorKey = signal('');

  readonly editingSizeId = signal<string | null>(null);
  readonly saving = signal(false);
  readonly saveErrorKey = signal('');
  readonly removingSizeId = signal<string | null>(null);

  // Stock-controlled components must say how many units each size consumes.
  readonly stockControlled = computed(
    () => this.product()?.stockInformation != null
  );

  readonly rows = computed<SizeRow[]>(() => {
    const bySize = new Map(
      this.configurations().map(configuration => [configuration.pizzaSizeCode, configuration])
    );

    return this.sizes().map(size => ({
      size,
      configuration: bySize.get(size.code) ?? null
    }));
  });

  readonly form = this.fb.group({
    price: this.fb.control<number | null>(null, [Validators.required, Validators.min(0)]),
    stockUnitsConsumed: this.fb.control<number | null>(null)
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadErrorKey.set('');

    forkJoin({
      product: this.productService.getById(this.productId),
      sizes: this.pizzaSizeService.search(),
      configurations: this.productService.sizeConfigurations(this.productId)
    }).subscribe({
      next: data => {
        this.product.set(data.product);
        this.sizes.set(data.sizes);
        this.configurations.set(data.configurations);
        this.loading.set(false);
      },
      error: error => {
        const apiError = describeApiError(error);

        this.product.set(null);
        // An invalid identifier in the address is also an unknown product.
        this.loadErrorKey.set(
          apiError.kind === 'notFound' || apiError.kind === 'validation'
            ? 'management.productSizes.productNotFound'
            : apiError.messageKey
        );
        this.loading.set(false);
      }
    });
  }

  startEdit(row: SizeRow): void {
    this.editingSizeId.set(row.size.code);
    this.saveErrorKey.set('');

    const units = this.form.controls.stockUnitsConsumed;
    units.setValidators(
      this.stockControlled() ? [Validators.required, Validators.min(0), integer] : null
    );

    this.form.reset({
      price: row.configuration?.price ?? null,
      stockUnitsConsumed: row.configuration?.stockUnitsConsumed ?? null
    });
  }

  cancelEdit(): void {
    this.editingSizeId.set(null);
    this.saveErrorKey.set('');
  }

  save(row: SizeRow): void {
    if (this.saving()) {
      return;
    }

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const value = this.form.getRawValue();

    this.saving.set(true);
    this.saveErrorKey.set('');

    this.productService
      .configureSize(this.productId, row.size.code, {
        price: Number(value.price),
        stockUnitsConsumed: this.stockControlled() ? Number(value.stockUnitsConsumed) : null
      })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.editingSizeId.set(null);
          this.feedback.success('management.productSizes.saved', { size: row.size.name });
          this.load();
        },
        error: error => {
          this.saving.set(false);

          const apiError = describeApiError(error);

          if (apiError.kind === 'notFound') {
            this.editingSizeId.set(null);
            this.feedback.error('management.productSizes.sizeNotFound');
            this.load();
          } else if (apiError.kind === 'validation') {
            this.saveErrorKey.set('management.productSizes.rejected');
          } else {
            this.saveErrorKey.set(apiError.messageKey);
          }
        }
      });
  }

  async remove(row: SizeRow): Promise<void> {
    if (this.removingSizeId()) {
      return;
    }

    const confirmed = await this.confirmation.confirm({
      titleKey: 'management.productSizes.removeTitle',
      messageKey: 'management.productSizes.removeMessage',
      confirmKey: 'management.productSizes.remove',
      params: { size: row.size.name, name: this.product()?.name }
    });

    if (!confirmed) {
      return;
    }

    this.removingSizeId.set(row.size.code);

    this.productService.removeSize(this.productId, row.size.code).subscribe({
      next: () => {
        this.removingSizeId.set(null);
        this.feedback.success('management.productSizes.removed', { size: row.size.name });
        this.load();
      },
      error: error => {
        this.removingSizeId.set(null);

        const apiError = describeApiError(error);

        if (apiError.kind === 'notFound') {
          this.feedback.error('management.productSizes.sizeNotFound');
          this.load();
        } else {
          this.feedback.error(apiError.messageKey);
        }
      }
    });
  }
}
