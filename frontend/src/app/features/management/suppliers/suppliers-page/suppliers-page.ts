import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePipe, DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { TranslocoPipe } from '@jsverse/transloco';

import { apiErrorDetails, describeApiError } from '../../../../core/feedback/api-error';
import { ConfirmService } from '../../../../core/feedback/confirm.service';
import { FeedbackService } from '../../../../core/feedback/feedback.service';
import { downloadJson, parseJson } from '../../../../shared/files/json-file';
import { Icon } from '../../../../shared/ui/icon/icon';
import { LoadingIndicator } from '../../../../shared/ui/loading-indicator/loading-indicator';

import { Product, ProductService } from '../../products/product.service';
import { buildDemoSupplierScenario, ProductExport } from '../demo-supplier-scenario';
import {
  ScenarioPreview,
  SupplierScenario,
  SupplierScenarioService
} from '../supplier-scenario.service';

// Documented supplier JSON format (WEB07), offered as a downloadable template.
const SCENARIO_TEMPLATE = {
  name: 'Winter quotes',
  source: 'MANUAL',
  suppliers: [
    { id: 'supplier-a', name: 'Supplier A' },
    { id: 'supplier-b' }
  ],
  products: [
    {
      productId: '<product id from the exported products>',
      offers: [
        { supplierId: 'supplier-a', priceEur: 12.5, stockUnits: 100, leadTimeDays: 2 },
        { supplierId: 'supplier-b', priceEur: 11.9, stockUnits: 100, leadTimeDays: 4, supplyLimit: 500 }
      ]
    }
  ]
};

// WEB07: supplier scenarios used by requirements planning. A supplier JSON is
// imported, inspected and only saved after an explicit confirmation; an
// invalid document is explained and never replaces a valid scenario.
@Component({
  selector: 'app-suppliers-page',
  standalone: true,
  imports: [FormsModule, DatePipe, DecimalPipe, NgTemplateOutlet, TranslocoPipe, LoadingIndicator, Icon],
  templateUrl: './suppliers-page.html'
})
export class SuppliersPage implements OnInit {
  private readonly service = inject(SupplierScenarioService);
  private readonly productService = inject(ProductService);
  private readonly feedback = inject(FeedbackService);
  private readonly confirmation = inject(ConfirmService);

  readonly scenarios = signal<SupplierScenario[]>([]);
  readonly loading = signal(false);
  readonly loadErrorKey = signal('');

  readonly products = signal<Product[]>([]);
  private readonly productNames = computed(
    () => new Map(this.products().map(product => [product.id, product.name]))
  );

  // Import flow: document → preview → confirm.
  readonly documentText = signal('');
  readonly previewing = signal(false);
  readonly preview = signal<ScenarioPreview | null>(null);
  readonly importErrorKey = signal('');
  readonly importProblems = signal<string[]>([]);
  readonly confirming = signal(false);
  private previewedDocument: unknown = null;

  readonly selected = signal<SupplierScenario | null>(null);
  readonly detailLoading = signal(false);
  readonly deletingId = signal<string | null>(null);
  readonly exporting = signal(false);

  private readonly supplierNames = signal<ReadonlyMap<string, string | null>>(new Map());

  ngOnInit(): void {
    this.load();
    this.loadSupplierNames();
    this.productService.searchAll().subscribe({
      next: products => this.products.set(products),
      error: () => this.products.set([])
    });
  }

  load(): void {
    this.loading.set(true);
    this.loadErrorKey.set('');

    this.service.list().subscribe({
      next: scenarios => {
        this.scenarios.set(scenarios);
        this.loading.set(false);
      },
      error: error => {
        this.scenarios.set([]);
        this.loadErrorKey.set(describeApiError(error).messageKey);
        this.loading.set(false);
      }
    });
  }

  productName(id: string): string {
    return this.productNames().get(id) ?? id;
  }

  // Name of a supplier: saved suppliers, then the names in the previewed
  // document (new suppliers), then the identifier.
  supplierName(id: string): string {
    const fromPreview = this.preview()?.suppliers.find(supplier => supplier.id === id)?.name;
    return this.supplierNames().get(id) || fromPreview || id;
  }

  private loadSupplierNames(): void {
    this.service.suppliers().subscribe({
      next: suppliers => this.supplierNames.set(new Map(suppliers.map(s => [s.id, s.name]))),
      error: () => this.supplierNames.set(new Map())
    });
  }

  // ------------------------------------------------------------- import

  async onFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';

    if (!file) {
      return;
    }

    if (!file.name.toLowerCase().endsWith('.json')) {
      this.showImportError('management.suppliers.errors.extension');
      return;
    }

    this.documentText.set(await file.text());
    this.runPreview();
  }

  runPreview(): void {
    this.resetImportErrors();
    this.preview.set(null);

    const parsed = parseJson(this.documentText());

    if (!parsed.ok) {
      this.showImportError('management.suppliers.errors.syntax');
      return;
    }

    this.previewing.set(true);

    this.service.preview(parsed.value).subscribe({
      next: preview => {
        this.previewedDocument = parsed.value;
        this.preview.set(preview);
        this.previewing.set(false);
      },
      error: error => {
        this.previewing.set(false);
        this.showApiError(error);
      }
    });
  }

  confirmImport(): void {
    if (!this.preview() || this.confirming()) {
      return;
    }

    this.confirming.set(true);
    this.resetImportErrors();

    this.service.confirm(this.previewedDocument).subscribe({
      next: scenario => {
        this.confirming.set(false);
        this.feedback.success('management.suppliers.saved', { name: scenario.name });
        this.discardImport();
        this.load();
        this.loadSupplierNames();
      },
      error: error => {
        this.confirming.set(false);
        this.showApiError(error);
      }
    });
  }

  discardImport(): void {
    this.preview.set(null);
    this.previewedDocument = null;
    this.documentText.set('');
    this.resetImportErrors();
  }

  downloadTemplate(): void {
    downloadJson('supplier-scenario-template.json', SCENARIO_TEMPLATE);
  }

  // Simulated example with the real product identifiers, for demonstrations.
  // It only fills the editor: preview and confirmation are still required.
  generateDemo(): void {
    this.exporting.set(true);
    this.resetImportErrors();

    this.service.exportProducts().subscribe({
      next: document => {
        this.exporting.set(false);
        const scenario = buildDemoSupplierScenario(document as ProductExport);
        this.documentText.set(JSON.stringify(scenario, null, 2));
        this.preview.set(null);
        this.feedback.success('management.suppliers.demoGenerated');
      },
      error: error => {
        this.exporting.set(false);
        this.feedback.error(describeApiError(error).messageKey);
      }
    });
  }

  exportProducts(): void {
    this.exporting.set(true);

    this.service.exportProducts().subscribe({
      next: document => {
        this.exporting.set(false);
        downloadJson('laprizza-products.json', document);
      },
      error: error => {
        this.exporting.set(false);
        this.feedback.error(describeApiError(error).messageKey);
      }
    });
  }

  // ------------------------------------------------------------- list

  view(scenario: SupplierScenario): void {
    if (!scenario.id) {
      return;
    }

    this.detailLoading.set(true);

    this.service.get(scenario.id).subscribe({
      next: detail => {
        this.selected.set(detail);
        this.detailLoading.set(false);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      },
      error: error => {
        this.detailLoading.set(false);
        this.feedback.error(describeApiError(error).kind === 'notFound'
          ? 'management.common.notFound'
          : describeApiError(error).messageKey);
        this.load();
      }
    });
  }

  async delete(scenario: SupplierScenario): Promise<void> {
    if (!scenario.id || this.deletingId()) {
      return;
    }

    const confirmed = await this.confirmation.confirm({
      titleKey: 'management.suppliers.deleteTitle',
      messageKey: 'management.suppliers.deleteMessage',
      confirmKey: 'management.common.delete',
      params: { name: scenario.name }
    });

    if (!confirmed) {
      return;
    }

    this.deletingId.set(scenario.id);

    this.service.delete(scenario.id).subscribe({
      next: () => {
        this.deletingId.set(null);
        this.feedback.success('management.suppliers.deleted', { name: scenario.name });

        if (this.selected()?.id === scenario.id) {
          this.selected.set(null);
        }

        this.load();
      },
      error: error => {
        this.deletingId.set(null);
        this.feedback.error(describeApiError(error).messageKey);
        this.load();
      }
    });
  }

  sourceKey(source: string): string {
    return `management.suppliers.sources.${source}`;
  }

  offerCount(scenario: SupplierScenario): number {
    return scenario.products.reduce((total, product) => total + product.offers.length, 0);
  }

  private resetImportErrors(): void {
    this.importErrorKey.set('');
    this.importProblems.set([]);
  }

  private showImportError(key: string): void {
    this.importErrorKey.set(key);
    this.importProblems.set([]);
  }

  private showApiError(error: unknown): void {
    const apiError = describeApiError(error);

    this.importErrorKey.set(
      apiError.kind === 'validation' ? 'management.suppliers.errors.invalid' : apiError.messageKey
    );
    this.importProblems.set(apiErrorDetails(error));
  }
}
