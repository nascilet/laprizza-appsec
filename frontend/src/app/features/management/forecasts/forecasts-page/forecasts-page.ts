import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { TranslocoPipe } from '@jsverse/transloco';
import { finalize, forkJoin } from 'rxjs';

import { apiErrorCode, apiErrorDetails, describeApiError } from '../../../../core/feedback/api-error';
import { ConfirmService } from '../../../../core/feedback/confirm.service';
import { PizzaSize, PizzaSizeService } from '../../pizza-sizes/pizza-size.service';
import { planningErrorKey } from '../../planning/planning.service';
import { Product, ProductService } from '../../products/product.service';
import { SupplierScenario, SupplierScenarioService, supplierLabel } from '../../suppliers/supplier-scenario.service';
import {
  ConsumptionForecastService,
  ExecutionSummary,
  ForecastDraft,
  ForecastEntry,
  ForecastExecution,
  ForecastSummary
} from '../consumption-forecast.service';

@Component({
  selector: 'app-forecasts-page',
  standalone: true,
  imports: [FormsModule, DatePipe, DecimalPipe, TranslocoPipe],
  templateUrl: './forecasts-page.html',
  styleUrl: './forecasts-page.scss'
})
export class ForecastsPage implements OnInit {
  private readonly service = inject(ConsumptionForecastService);
  private readonly productService = inject(ProductService);
  private readonly sizeService = inject(PizzaSizeService);
  private readonly supplierService = inject(SupplierScenarioService);
  private readonly confirmation = inject(ConfirmService);

  readonly forecasts = signal<ForecastSummary[]>([]);
  readonly products = signal<Product[]>([]);
  readonly sizes = signal<PizzaSize[]>([]);
  readonly scenarios = signal<SupplierScenario[]>([]);
  readonly history = signal<ExecutionSummary[]>([]);
  readonly selected = signal<ForecastExecution | null>(null);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly running = signal(false);
  readonly refreshingHistory = signal(false);
  readonly historyRefreshedAt = signal<Date | null>(null);
  readonly errorKey = signal('');
  readonly problems = signal<string[]>([]);

  forecastId = '';
  supplierScenarioId = '';
  referenceDate = '';
  draft: ForecastDraft | null = null;
  editingId?: string;

  private readonly supplierNames = signal<ReadonlyMap<string, string | null>>(new Map());
  private readonly productsById = computed(() => new Map(this.products().map(product => [product.id, product])));
  readonly sellableProducts = computed(() => this.products().filter(product => product.active && product.isSellable));

  readonly dailyPlan = computed(() => {
    const execution = this.selected();
    if (!execution?.result) return [];

    let opening = new Map(execution.inputs.stockSnapshot.items.map(item => [item.productId, item.stockUnits]));
    return execution.result.days.map(day => {
      const delivered = new Map<string, number>();
      for (const item of day.delivered ?? []) {
        delivered.set(item.itemId, (delivered.get(item.itemId) ?? 0) + item.quantity);
      }
      const withdrawals = new Map((day.withdrawals ?? []).map(item => [item.itemId, item.quantity]));
      const shortages = new Map((day.shortages ?? []).map(item => [item.itemId, item.quantity]));
      const remaining = new Map((day.remainingStock ?? []).map(item => [item.itemId, item.quantity]));
      const ids = new Set([...delivered.keys(), ...withdrawals.keys(), ...shortages.keys()]);
      const items = [...ids].map(id => ({
        id,
        opening: opening.get(id) ?? 0,
        delivered: delivered.get(id) ?? 0,
        required: (withdrawals.get(id) ?? 0) + (shortages.get(id) ?? 0),
        shortage: shortages.get(id) ?? 0,
        remaining: remaining.get(id) ?? 0
      }));
      if (day.remainingStock) opening = remaining;
      return { date: day.date, items };
    });
  });

  ngOnInit(): void {
    this.load();
    // Optional: without names, the supplier identifiers are shown.
    this.supplierService.suppliers().subscribe({
      next: suppliers => this.supplierNames.set(new Map(suppliers.map(s => [s.id, s.name]))),
      error: () => this.supplierNames.set(new Map())
    });
  }

  supplierName(id: string): string {
    return supplierLabel(this.supplierNames(), id);
  }

  load(): void {
    this.clearError();
    this.loading.set(true);
    forkJoin({
      forecasts: this.service.list(),
      products: this.productService.searchAll(),
      sizes: this.sizeService.search(),
      scenarios: this.supplierService.list(),
      history: this.service.history()
    }).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: data => {
        this.forecasts.set(data.forecasts);
        this.products.set(data.products);
        this.sizes.set(data.sizes);
        this.scenarios.set(data.scenarios.filter(scenario => scenario.confirmed));
        this.history.set(data.history);
      },
      error: error => this.showError(error)
    });
  }

  productName(id: string): string {
    return this.productsById().get(id)?.name ?? id;
  }

  sizeName(id: string): string {
    return this.sizes().find(size => size.code === id)?.name ?? id;
  }

  isSelectableProduct(id: string): boolean {
    const product = this.productsById().get(id);
    return product?.isSellable === true && product.active;
  }

  isPizza(id: string): boolean {
    return !!this.productsById().get(id)?.defaultPizzaConfiguration;
  }

  availableSizes(id: string) {
    const components = this.productsById().get(id)?.defaultPizzaConfiguration?.components ?? [];
    return this.sizes().filter(size => components.length > 0 && components.every(componentId =>
      this.productsById().get(componentId)?.componentSizeConfigurations.some(config => config.pizzaSizeCode === size.code)));
  }

  newForecast(): void {
    this.clearError();
    this.editingId = undefined;
    this.draft = { name: '', startDate: '', endDate: '', entries: [] };
  }

  edit(id: string): void {
    this.clearError();
    this.saving.set(true);
    this.service.get(id).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: ({ name, startDate, endDate, entries, version }) => {
        this.editingId = id;
        this.draft = { name, startDate, endDate, entries, version };
      },
      error: error => this.showError(error)
    });
  }

  addEntry(draft: ForecastDraft): void {
    draft.entries.push({ date: draft.startDate, productId: '', pizzaSizeCode: null, quantity: 0 });
  }

  changeProduct(entry: ForecastEntry, productId: string): void {
    entry.productId = productId;
    entry.pizzaSizeCode = null;
  }

  save(form: NgForm, draft: ForecastDraft): void {
    if (!form.valid || this.saving()) return;
    this.clearError();
    this.saving.set(true);
    this.service.save(draft, this.editingId).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: forecast => {
        this.forecastId = forecast.id;
        this.draft = null;
        this.refreshForecasts();
      },
      error: error => this.showError(error)
    });
  }

  async delete(forecast: ForecastSummary): Promise<void> {
    if (this.saving() || this.running()) return;
    this.saving.set(true);
    try {
      const confirmed = await this.confirmation.confirm({
        titleKey: 'management.forecasts.deleteTitle',
        messageKey: 'management.forecasts.deleteMessage',
        confirmKey: 'management.common.delete',
        params: { name: forecast.name }
      });
      if (!confirmed) {
        this.saving.set(false);
        return;
      }
      this.clearError();
      this.service.delete(forecast.id).pipe(finalize(() => this.saving.set(false))).subscribe({
        next: () => {
          if (this.forecastId === forecast.id) this.forecastId = '';
          if (this.editingId === forecast.id) this.draft = null;
          this.refreshForecasts();
        },
        error: error => this.showError(error)
      });
    } catch (error) {
      this.saving.set(false);
      this.showError(error);
    }
  }

  execute(): void {
    if (!this.forecastId || this.running()) return;
    this.clearError();
    this.running.set(true);
    this.service.execute(this.forecastId, {
      ...(this.referenceDate ? { referenceDate: this.referenceDate } : {}),
      ...(this.supplierScenarioId ? { supplierScenarioId: this.supplierScenarioId } : {})
    }).pipe(finalize(() => {
      this.running.set(false);
      this.refreshHistory();
    })).subscribe({
      next: result => this.selected.set(result),
      error: error => this.showError(error, true)
    });
  }

  refreshHistory(): void {
    if (this.refreshingHistory()) return;
    this.refreshingHistory.set(true);
    this.service.history().pipe(finalize(() => this.refreshingHistory.set(false))).subscribe({
      next: history => {
        this.history.set(history);
        this.historyRefreshedAt.set(new Date());
      },
      error: error => {
        if (!this.errorKey()) this.showError(error);
      }
    });
  }

  view(id: string): void {
    this.clearError();
    this.service.execution(id).subscribe({
      next: execution => this.selected.set(execution),
      error: error => this.showError(error)
    });
  }

  private refreshForecasts(): void {
    this.service.list().subscribe({
      next: forecasts => this.forecasts.set(forecasts),
      error: error => this.showError(error)
    });
  }

  private clearError(): void {
    this.errorKey.set('');
    this.problems.set([]);
  }

  private showError(error: unknown, execution = false): void {
    const status = (error as { status?: number })?.status ?? 0;
    this.errorKey.set(execution && status !== 409
      ? planningErrorKey(apiErrorCode(error), status)
      : describeApiError(error).messageKey);
    const problems = apiErrorDetails(error);
    const message = (error as { error?: { message?: string } })?.error?.message;
    this.problems.set(problems.length > 0 ? problems : message ? [message] : []);
  }
}
