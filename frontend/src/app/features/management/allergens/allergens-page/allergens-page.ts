import { Component, effect, ElementRef, inject, OnInit, signal, viewChild } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { TranslocoPipe } from '@jsverse/transloco';
import { AllergenNamePipe } from '../allergen-name';

import { describeApiError } from '../../../../core/feedback/api-error';
import { ConfirmService } from '../../../../core/feedback/confirm.service';
import { FeedbackService } from '../../../../core/feedback/feedback.service';
import { notBlank } from '../../../../shared/forms/validators';
import { FieldError } from '../../../../shared/ui/field-error/field-error';
import { Icon } from '../../../../shared/ui/icon/icon';
import { LoadingIndicator } from '../../../../shared/ui/loading-indicator/loading-indicator';

import { Allergen, AllergenService } from '../allergen.service';
import { revealAndFocus } from '../../../../shared/forms/reveal-and-focus';

// Same limit as the back end (Allergen.NAME_MAX_LENGTH).
const NAME_MAX_LENGTH = 100;

// WEB05: allergen management of BCK04.
// Allergens referenced by products cannot be removed (409 from the back end).
@Component({
  selector: 'app-allergens-page',
  standalone: true,
  imports: [ReactiveFormsModule, TranslocoPipe, FieldError, LoadingIndicator, Icon, AllergenNamePipe],
  templateUrl: './allergens-page.html'
})
export class AllergensPage implements OnInit {
  private readonly service = inject(AllergenService);
  private readonly feedback = inject(FeedbackService);
  private readonly confirmation = inject(ConfirmService);
  private readonly fb = inject(FormBuilder);

  readonly maxLength = NAME_MAX_LENGTH;

  readonly allergens = signal<Allergen[]>([]);
  readonly loading = signal(false);
  readonly loadErrorKey = signal('');
  readonly searchedTerm = signal('');

  readonly creating = signal(false);
  readonly createErrorKey = signal('');

  readonly editingId = signal<string | null>(null);
  readonly renaming = signal(false);
  readonly renameErrorKey = signal('');

  readonly deletingId = signal<string | null>(null);

  private readonly nameInput = viewChild<ElementRef<HTMLInputElement>>('nameInput');
  private readonly renameInput = viewChild<ElementRef<HTMLInputElement>>('renameInput');

  readonly searchForm = this.fb.nonNullable.group({ name: [''] });

  readonly createForm = this.fb.nonNullable.group({
    name: ['', [Validators.required, notBlank, Validators.maxLength(NAME_MAX_LENGTH)]]
  });

  readonly renameForm = this.fb.nonNullable.group({
    name: ['', [Validators.required, notBlank, Validators.maxLength(NAME_MAX_LENGTH)]]
  });

  constructor() {
    effect(() => {
      if (this.editingId()) {
        this.renameInput()?.nativeElement.focus();
      }
    });
  }

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    const term = this.searchForm.controls.name.value.trim();

    this.loading.set(true);
    this.loadErrorKey.set('');

    this.service.search(term).subscribe({
      next: allergens => {
        this.allergens.set(allergens);
        this.searchedTerm.set(term);
        this.loading.set(false);
      },
      error: error => {
        this.allergens.set([]);
        this.loadErrorKey.set(describeApiError(error).messageKey);
        this.loading.set(false);
      }
    });
  }

  clearSearch(): void {
    this.searchForm.reset();
    this.load();
  }

  clearForm(): void {
    this.createForm.reset();
    this.createErrorKey.set('');
  }

  focusForm(): void {
    revealAndFocus(this.nameInput()?.nativeElement);
  }

  create(): void {
    if (this.creating()) {
      return;
    }

    if (this.createForm.invalid) {
      this.createForm.markAllAsTouched();
      return;
    }

    this.creating.set(true);
    this.createErrorKey.set('');

    this.service.create(this.createForm.controls.name.value).subscribe({
      next: allergen => {
        this.creating.set(false);
        this.createForm.reset();
        this.feedback.success('management.allergens.created', { name: allergen.name });
        this.load();
      },
      error: error => {
        this.creating.set(false);
        this.createErrorKey.set(this.saveErrorKey(error));
      }
    });
  }

  startRename(allergen: Allergen): void {
    this.editingId.set(allergen.code);
    this.renameErrorKey.set('');
    this.renameForm.reset({ name: allergen.name });
  }

  cancelRename(): void {
    this.editingId.set(null);
    this.renameErrorKey.set('');
  }

  rename(allergen: Allergen): void {
    if (this.renaming()) {
      return;
    }

    if (this.renameForm.invalid) {
      this.renameForm.markAllAsTouched();
      return;
    }

    this.renaming.set(true);
    this.renameErrorKey.set('');

    this.service.rename(allergen.code, this.renameForm.controls.name.value).subscribe({
      next: renamed => {
        this.renaming.set(false);
        this.editingId.set(null);
        this.feedback.success('management.allergens.renamed', { name: renamed.name });
        this.load();
      },
      error: error => {
        this.renaming.set(false);
        this.renameErrorKey.set(this.saveErrorKey(error));

        if (describeApiError(error).kind === 'notFound') {
          this.editingId.set(null);
          this.load();
        }
      }
    });
  }

  async delete(allergen: Allergen): Promise<void> {
    if (this.deletingId()) {
      return;
    }

    const confirmed = await this.confirmation.confirm({
      titleKey: 'management.allergens.deleteTitle',
      messageKey: 'management.allergens.deleteMessage',
      confirmKey: 'management.common.delete',
      params: { name: allergen.name }
    });

    if (!confirmed) {
      return;
    }

    this.deletingId.set(allergen.code);

    this.service.delete(allergen.code).subscribe({
      next: () => {
        this.deletingId.set(null);
        this.feedback.success('management.allergens.deleted', { name: allergen.name });
        this.load();
      },
      error: error => {
        this.deletingId.set(null);

        const apiError = describeApiError(error);

        if (apiError.kind === 'conflict') {
          this.feedback.error('management.allergens.inUse', { name: allergen.name });
        } else {
          this.feedback.error(apiError.kind === 'notFound' ? 'management.common.notFound' : apiError.messageKey);
          this.load();
        }
      }
    });
  }

  private saveErrorKey(error: unknown): string {
    const apiError = describeApiError(error);

    if (apiError.kind === 'conflict') {
      return 'management.allergens.nameTaken';
    }

    if (apiError.kind === 'notFound') {
      return 'management.common.notFound';
    }

    return apiError.messageKey;
  }
}
