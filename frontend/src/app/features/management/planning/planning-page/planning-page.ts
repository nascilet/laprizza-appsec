import { DatePipe } from '@angular/common';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { TranslocoPipe } from '@jsverse/transloco';
import { finalize, forkJoin } from 'rxjs';

import { apiErrorCode, apiErrorDetails, describeApiError } from '../../../../core/feedback/api-error';
import { ConfirmService } from '../../../../core/feedback/confirm.service';
import { FeedbackService } from '../../../../core/feedback/feedback.service';
import { Icon } from '../../../../shared/ui/icon/icon';
import { PizzaSize, PizzaSizeService } from '../../pizza-sizes/pizza-size.service';
import { Product, ProductService } from '../../products/product.service';
import {
  BomCalculation,
  BomCalculationSummary,
  BomDemoScenario,
  BomMode,
  BomResult,
  planningErrorKey,
  PlanningService
} from '../planning.service';

interface OrderDraft {
  orderId: string;
  items: { productId: string; pizzaSizeCode: string; quantity: number }[];
}

// What the result card shows: a catalogue calculation (with its inputs and
// confirmation) or the result of a demonstration scenario.
interface Shown {
  result: BomResult | null;
  calculation: BomCalculation | null;
}

// AI01 / AI05: Bill of Materials for ordered pizzas, calculated by the AI
// service. On the catalogue, the Manager composes simulated orders or picks
// actual orders by their order number (their pizzas come from the order);
// demonstration scenarios use reproducible simulated data. Results report
// required quantities, available, withdrawn, produced and remaining stock and
// replenishment needs. Calculations never change stock: only an explicit
// confirmation of actual orders records their consumption, once.
@Component({
  selector: 'app-planning-page',
  standalone: true,
  imports: [FormsModule, DatePipe, TranslocoPipe, Icon],
  templateUrl: './planning-page.html',
  styleUrl: './planning-page.scss'
})
export class PlanningPage implements OnInit {
  private readonly planning = inject(PlanningService);
  private readonly productService = inject(ProductService);
  private readonly sizeService = inject(PizzaSizeService);
  private readonly confirmation = inject(ConfirmService);
  private readonly feedback = inject(FeedbackService);

  readonly products = signal<Product[]>([]);
  readonly sizes = signal<PizzaSize[]>([]);
  readonly scenarios = signal<BomDemoScenario[]>([]);
  readonly history = signal<BomCalculationSummary[]>([]);
  readonly shown = signal<Shown | null>(null);

  readonly loading = signal(false);
  readonly running = signal(false);
  readonly confirming = signal(false);
  readonly errorKey = signal('');
  readonly problems = signal<string[]>([]);

  readonly orderNumberPattern = '^ORD-\\d{6,}$';

  mode: BomMode = 'SIMULATION';
  orders: OrderDraft[] = [this.emptyOrder()];
  scenarioId = '';
  selectedOrderIds: string[] = [];

  private readonly productsById = computed(() => new Map(this.products().map(product => [product.id, product])));
  readonly pizzas = computed(() =>
    this.products().filter(product => product.active && product.isSellable && !!product.defaultPizzaConfiguration));

  private readonly scenarioIdSignal = signal('');
  readonly selectedScenario = computed(() => this.scenarios().find(scenario => scenario.id === this.scenarioIdSignal()));

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    forkJoin({
      products: this.productService.searchAll(),
      sizes: this.sizeService.search(),
      history: this.planning.bomCalculations()
    }).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: data => {
        this.products.set(data.products);
        this.sizes.set(data.sizes);
        this.history.set(data.history);
      },
      error: error => this.showError(error)
    });

    // Optional: no scenarios when the demonstration data is disabled.
    this.planning.bomDemoScenarios().subscribe({
      next: scenarios => this.scenarios.set(scenarios),
      error: () => this.scenarios.set([])
    });
  }

  // --------------------------------------------------------- catalogue

  emptyOrder(): OrderDraft {
    return { orderId: '', items: [{ productId: '', pizzaSizeCode: '', quantity: 1 }] };
  }

  addOrder(): void {
    this.orders.push(this.emptyOrder());
  }

  removeOrder(index: number): void {
    this.orders.splice(index, 1);
    if (this.orders.length === 0) this.orders.push(this.emptyOrder());
  }

  addLine(order: OrderDraft): void {
    order.items.push({ productId: '', pizzaSizeCode: '', quantity: 1 });
  }

  removeLine(order: OrderDraft, index: number): void {
    order.items.splice(index, 1);
    if (order.items.length === 0) this.addLine(order);
  }

  changePizza(line: OrderDraft['items'][number], productId: string): void {
    line.productId = productId;
    line.pizzaSizeCode = '';
  }

  // Sizes for which every component of the pizza is configured.
  availableSizes(productId: string): PizzaSize[] {
    const components = this.productsById().get(productId)?.defaultPizzaConfiguration?.components ?? [];
    return this.sizes().filter(size => components.length > 0 && components.every(componentId =>
      this.productsById().get(componentId)?.componentSizeConfigurations.some(config => config.pizzaSizeCode === size.code)));
  }

  calculate(form: NgForm): void {
    if (!form.valid || this.running()) return;

    this.start();
    this.planning.createBomCalculation({
      mode: this.mode,
      orders: this.orders.map(order => this.mode === 'OPERATIONAL'
        ? { orderId: order.orderId.trim() }
        : {
          ...(order.orderId.trim() ? { orderId: order.orderId.trim() } : {}),
          items: order.items.map(({ productId, pizzaSizeCode, quantity }) => ({ productId, pizzaSizeCode, quantity }))
        })
    }).pipe(finalize(() => {
      this.running.set(false);
      this.refreshHistory();
    })).subscribe({
      next: calculation => this.shown.set({ result: calculation.result, calculation }),
      error: error => this.showError(error, true)
    });
  }

  // --------------------------------------------------------- demo

  selectScenario(id: string): void {
    this.scenarioId = id;
    this.scenarioIdSignal.set(id);
    this.selectedOrderIds = [...(this.selectedScenario()?.orderIds ?? [])];
  }

  toggleOrder(orderId: string, checked: boolean): void {
    this.selectedOrderIds = checked
      ? [...this.selectedOrderIds, orderId]
      : this.selectedOrderIds.filter(id => id !== orderId);
  }

  calculateScenario(): void {
    if (!this.scenarioId || this.selectedOrderIds.length === 0 || this.running()) return;

    this.start();
    this.planning.bom({ scenarioId: this.scenarioId, orderIds: this.selectedOrderIds })
      .pipe(finalize(() => this.running.set(false)))
      .subscribe({
        next: result => this.shown.set({ result, calculation: null }),
        error: error => this.showError(error, true)
      });
  }

  // --------------------------------------------------------- results

  view(id: string): void {
    this.clearError();
    this.planning.bomCalculation(id).subscribe({
      next: calculation => this.shown.set({ result: calculation.result, calculation }),
      error: error => this.showError(error)
    });
  }

  refreshHistory(): void {
    this.planning.bomCalculations().subscribe({
      next: history => this.history.set(history),
      error: () => undefined
    });
  }

  canConfirm(calculation: BomCalculation | null): boolean {
    return !!calculation && calculation.mode === 'OPERATIONAL' && calculation.status === 'COMPLETED' &&
      !calculation.consumption && !calculation.needsReplenishment;
  }

  async confirmConsumption(calculation: BomCalculation): Promise<void> {
    if (this.confirming()) return;

    this.confirming.set(true);
    const confirmed = await this.confirmation.confirm({
      titleKey: 'management.bom.confirmTitle',
      messageKey: 'management.bom.confirmMessage',
      confirmKey: 'management.bom.confirmConsumption',
      params: { orders: calculation.orders.map(order => order.orderId).join(', ') }
    }).catch(() => false);

    if (!confirmed) {
      this.confirming.set(false);
      return;
    }

    this.clearError();
    this.planning.confirmBomConsumption(calculation.id).pipe(finalize(() => {
      this.confirming.set(false);
      this.refreshHistory();
    })).subscribe({
      next: updated => {
        this.shown.set({ result: updated.result, calculation: updated });
        this.feedback.success('management.bom.consumptionConfirmed');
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

  private start(): void {
    this.clearError();
    this.running.set(true);
  }

  private clearError(): void {
    this.errorKey.set('');
    this.problems.set([]);
  }

  private showError(error: unknown, calculation = false): void {
    const status = (error as { status?: number })?.status ?? 0;
    this.errorKey.set(calculation && status !== 400 && status !== 409
      ? planningErrorKey(apiErrorCode(error), status)
      : describeApiError(error).messageKey);
    const problems = apiErrorDetails(error);
    const message = (error as { error?: { message?: string } })?.error?.message;
    this.problems.set(problems.length > 0 ? problems : message ? [message] : []);
  }
}
