import { Component, computed, ElementRef, inject, OnInit, signal, viewChild } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';

import { apiErrorDetails, describeApiError } from '../../../../core/feedback/api-error';
import { ConfirmService } from '../../../../core/feedback/confirm.service';
import { FeedbackService } from '../../../../core/feedback/feedback.service';
import { downloadJson, parseJson, readJsonFile } from '../../../../shared/files/json-file';
import { Icon } from '../../../../shared/ui/icon/icon';
import { LoadingIndicator } from '../../../../shared/ui/loading-indicator/loading-indicator';

import {
  KitchenConfigurationRecord,
  KitchenConfigurationsManagementService
} from '../kitchen-configurations-management.service';
import { revealAndFocus } from '../../../../shared/forms/reveal-and-focus';

type EditorMode = 'create' | 'edit';

interface PageError {
  key: string;
  params?: Record<string, unknown>;
  problems: string[];
}

const EMPTY_CONFIGURATION = {
  version: 1,
  units: 'meters',
  coordinateSystem: {
    widthAxis: 'x',
    depthAxis: 'y',
    upAxis: 'z',
    origin: 'floor-center',
    positionReference: 'base-center',
    rotationUnit: 'radians'
  },
  dimensions: { width: 12, depth: 8, height: 3 },
  environment: {
    decor: {
      pantryShelves: null,
      ingredientStation: null,
      sink: null,
      plateRack: null,
      takeawayBoxes: null,
      pizzaPeel: null
    }
  },
  assemblyLine: {
    id: 'pizza-assembly-line',
    name: 'Pizza Assembly Line',
    direction: 'positive-x',
    mainCounterId: '',
    flowEquipmentIds: [],
    supportingEquipmentIds: [],
    placements: {
      counter: null,
      receivingPlatform: null,
      conveyor: null,
      doughDispenser: null,
      feedPipe: null,
      pizzaOven: null,
      chimney: null,
      robotArms: [],
      exitRollers: null
    }
  },
  equipment: []
};

@Component({
  selector: 'app-kitchen-configurations',
  standalone: true,
  imports: [DatePipe, FormsModule, TranslocoPipe, Icon, LoadingIndicator],
  templateUrl: './kitchen-configurations-page.html',
  styleUrl: './kitchen-configurations-page.scss'
})
export class KitchenConfigurations implements OnInit {
  private readonly service = inject(KitchenConfigurationsManagementService);
  private readonly feedback = inject(FeedbackService);
  private readonly confirmation = inject(ConfirmService);
  private readonly router = inject(Router);

  readonly configurations = signal<KitchenConfigurationRecord[]>([]);
  readonly loading = signal(false);
  readonly loadErrorKey = signal('');

  readonly active = computed(() => this.configurations().find(configuration => configuration.isActive) ?? null);
  readonly activeCount = computed(() => (this.active() ? 1 : 0));

  readonly importing = signal(false);
  readonly activatingId = signal<string | null>(null);
  readonly deletingId = signal<string | null>(null);

  readonly pageError = signal<PageError | null>(null);

  readonly editorMode = signal<EditorMode | null>(null);
  readonly editingId = signal<string | null>(null);
  readonly editorName = signal('');
  readonly editorContent = signal('');
  readonly editorError = signal<PageError | null>(null);
  readonly saving = signal(false);

  readonly selected = signal<KitchenConfigurationRecord | null>(null);
  readonly detailLoading = signal(false);

  readonly busy = computed(
    () => this.loading() || this.importing() || this.saving() || this.activatingId() !== null || this.deletingId() !== null
  );

  private readonly nameInput = viewChild<ElementRef<HTMLInputElement>>('nameInput');

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadErrorKey.set('');

    this.service.getAll().subscribe({
      next: configurations => {
        this.configurations.set(configurations);
        this.loading.set(false);
      },
      error: error => {
        this.configurations.set([]);
        this.loadErrorKey.set(describeApiError(error).messageKey);
        this.loading.set(false);
      }
    });
  }

  async onFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';

    if (!file) {
      return;
    }

    this.clearMessages();

    const read = await readJsonFile(file);

    if (!read.ok) {
      this.pageError.set({ key: `management.kitchenConfig.errors.${read.reason}`, problems: [] });
      return;
    }

    this.importing.set(true);

    this.service.importConfiguration(read.value).subscribe({
      next: () => {
        this.importing.set(false);
        this.feedback.success('management.kitchenConfig.imported', { file: file.name });
        this.load();
      },
      error: error => {
        this.importing.set(false);
        this.pageError.set(this.describe(error, 'management.kitchenConfig.errors.rejected'));
      }
    });
  }

  startCreate(): void {
    this.clearMessages();
    this.selected.set(null);
    this.editorMode.set('create');
    this.editingId.set(null);
    this.editorName.set('');
    this.editorContent.set(JSON.stringify(this.active()?.content ?? EMPTY_CONFIGURATION, null, 2));
    this.focusEditor();
  }

  startEdit(configuration: KitchenConfigurationRecord): void {
    this.clearMessages();
    this.selected.set(null);
    this.editorMode.set('edit');
    this.editingId.set(configuration.code);
    this.editorName.set(configuration.name);
    this.editorContent.set(JSON.stringify(configuration.content, null, 2));
    this.focusEditor();
  }

  cancelEditor(): void {
    this.editorMode.set(null);
    this.editingId.set(null);
    this.editorName.set('');
    this.editorContent.set('');
    this.editorError.set(null);
  }

  save(): void {
    if (this.saving()) {
      return;
    }

    const name = this.editorName().trim();

    if (!name) {
      this.editorError.set({ key: 'management.kitchenConfig.errors.nameRequired', problems: [] });
      return;
    }

    const parsed = parseJson(this.editorContent());

    if (!parsed.ok || !parsed.value || typeof parsed.value !== 'object' || Array.isArray(parsed.value)) {
      this.editorError.set({ key: 'management.kitchenConfig.errors.syntax', problems: [] });
      return;
    }

    const id = this.editingId();
    const request = this.editorMode() === 'edit' && id
      ? this.service.updateConfiguration(id, name, parsed.value as KitchenConfigurationRecord['content'])
      : this.service.createConfiguration(name, parsed.value);

    this.saving.set(true);
    this.editorError.set(null);

    request.subscribe({
      next: () => {
        this.saving.set(false);
        this.feedback.success(
          id ? 'management.kitchenConfig.updated' : 'management.kitchenConfig.created',
          { name }
        );
        this.cancelEditor();
        this.load();
      },
      error: error => {
        this.saving.set(false);
        this.editorError.set(this.describe(error, 'management.kitchenConfig.errors.rejected'));
      }
    });
  }

  activate(configuration: KitchenConfigurationRecord): void {
    if (this.activatingId()) {
      return;
    }

    this.clearMessages();
    this.activatingId.set(configuration.code);

    this.service.activateConfiguration(configuration.code).subscribe({
      next: () => {
        // The point of activating a kitchen is to see it: the viewer opens
        // with it straight away.
        this.activatingId.set(null);
        this.feedback.success('management.kitchenConfig.activated', { name: configuration.name });
        void this.router.navigateByUrl('/management/kitchen');
      },
      error: error => {
        this.activatingId.set(null);
        this.pageError.set(this.describe(error, 'management.kitchenConfig.errors.activation'));
      }
    });
  }

  async delete(configuration: KitchenConfigurationRecord): Promise<void> {
    if (configuration.isActive || this.deletingId()) {
      return;
    }

    const confirmed = await this.confirmation.confirm({
      titleKey: 'management.kitchenConfig.deleteTitle',
      messageKey: 'management.kitchenConfig.deleteMessage',
      confirmKey: 'management.common.delete',
      params: { name: configuration.name }
    });

    if (!confirmed) {
      return;
    }

    this.clearMessages();
    this.deletingId.set(configuration.code);

    this.service.deleteConfiguration(configuration.code).subscribe({
      next: () => {
        this.deletingId.set(null);
        this.feedback.success('management.kitchenConfig.deleted', { name: configuration.name });

        if (this.editingId() === configuration.code) {
          this.cancelEditor();
        }

        if (this.selected()?.code === configuration.code) {
          this.selected.set(null);
        }

        this.load();
      },
      error: error => {
        this.deletingId.set(null);
        this.pageError.set(this.describe(error, 'management.kitchenConfig.errors.delete'));
        this.load();
      }
    });
  }

  view(configuration: KitchenConfigurationRecord): void {
    this.clearMessages();
    this.cancelEditor();
    this.detailLoading.set(true);

    this.service.getById(configuration.code).subscribe({
      next: detail => {
        this.selected.set(detail);
        this.detailLoading.set(false);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      },
      error: error => {
        this.detailLoading.set(false);
        this.pageError.set(this.describe(error, 'management.common.notFound'));
        this.load();
      }
    });
  }

  download(configuration: KitchenConfigurationRecord): void {
    downloadJson(`${configuration.name.replace(/[^\w.-]+/g, '-').toLowerCase() || 'kitchen'}.json`, configuration.content);
  }

  private focusEditor(): void {
    setTimeout(() => revealAndFocus(this.nameInput()?.nativeElement));
  }

  private clearMessages(): void {
    this.pageError.set(null);
  }

  private describe(error: unknown, validationKey: string): PageError {
    const apiError = describeApiError(error);
    const problems = apiErrorDetails(error);

    if (apiError.kind === 'validation' || apiError.kind === 'conflict') {
      const message = (error as { error?: { message?: unknown } })?.error?.message;

      if (problems.length === 0 && typeof message === 'string') {
        problems.push(message);
      }

      return { key: validationKey, problems };
    }

    return {
      key: apiError.kind === 'notFound' ? 'management.common.notFound' : apiError.messageKey,
      problems
    };
  }
}
