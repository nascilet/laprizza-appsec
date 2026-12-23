import {
  Component,
  ElementRef,
  effect,
  inject,
  OnInit,
  signal,
  viewChild
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { TranslocoPipe } from '@jsverse/transloco';

import { describeApiError } from '../../../../core/feedback/api-error';
import { ConfirmService } from '../../../../core/feedback/confirm.service';
import { FeedbackService } from '../../../../core/feedback/feedback.service';
import { notBlank } from '../../../../shared/forms/validators';
import { FieldError } from '../../../../shared/ui/field-error/field-error';
import { Icon } from '../../../../shared/ui/icon/icon';
import { LoadingIndicator } from '../../../../shared/ui/loading-indicator/loading-indicator';

import {
  PIZZA_SIZE_NAME_MAX_LENGTH,
  PizzaSize,
  PizzaSizeService
} from '../pizza-size.service';
import { revealAndFocus } from '../../../../shared/forms/reveal-and-focus';

// WEB05: management page for the pizza sizes of BCK06.
@Component({
  selector: 'app-pizza-sizes-page',
  standalone: true,
  imports: [ReactiveFormsModule, TranslocoPipe, FieldError, LoadingIndicator, Icon],
  templateUrl: './pizza-sizes-page.html'
})
export class PizzaSizesPage implements OnInit {
  private readonly pizzaSizes = inject(PizzaSizeService);
  private readonly feedback = inject(FeedbackService);
  private readonly confirmation = inject(ConfirmService);
  private readonly fb = inject(FormBuilder);

  readonly maxLength = PIZZA_SIZE_NAME_MAX_LENGTH;

  readonly sizes = signal<PizzaSize[]>([]);
  readonly loading = signal(false);
  readonly loadErrorKey = signal('');
  readonly searchedTerm = signal('');

  readonly creating = signal(false);
  readonly createErrorKey = signal('');

  readonly editingId = signal<string | null>(null);
  readonly renaming = signal(false);
  readonly renameErrorKey = signal('');

  readonly deletingId = signal<string | null>(null);

  private readonly renameInput =
    viewChild<ElementRef<HTMLInputElement>>('renameInput');

  private readonly nameInput =
    viewChild<ElementRef<HTMLInputElement>>('nameInput');

  private readonly nameValidators = [
    Validators.required,
    Validators.maxLength(PIZZA_SIZE_NAME_MAX_LENGTH),
    notBlank
  ];

  readonly searchForm = this.fb.nonNullable.group({
    name: ['', Validators.maxLength(PIZZA_SIZE_NAME_MAX_LENGTH)]
  });

  readonly createForm = this.fb.nonNullable.group({
    name: ['', this.nameValidators]
  });

  readonly renameForm = this.fb.nonNullable.group({
    name: ['', this.nameValidators]
  });

  constructor() {
    // Keyboard focus moves to the name field when a row enters edit mode.
    effect(() => {
      this.renameInput()?.nativeElement.focus();
    });
  }

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    const term = this.searchForm.controls.name.value.trim();

    this.loading.set(true);
    this.loadErrorKey.set('');

    this.pizzaSizes.search(term).subscribe({
      next: sizes => {
        this.sizes.set(sizes);
        this.searchedTerm.set(term);
        this.loading.set(false);
      },
      error: error => {
        this.sizes.set([]);
        this.loadErrorKey.set(describeApiError(error).messageKey);
        this.loading.set(false);
      }
    });
  }

  search(): void {
    if (this.searchForm.invalid) {
      this.searchForm.markAllAsTouched();
      return;
    }

    this.load();
  }

  clearSearch(): void {
    this.searchForm.reset();
    this.load();
  }

  clearForm(): void {
    this.createForm.reset();
    this.createErrorKey.set('');
  }

  // Call to action of the empty list: brings the creation form into view.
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

    this.pizzaSizes.create(this.createForm.controls.name.value).subscribe({
      next: size => {
        this.creating.set(false);
        this.createForm.reset();
        this.feedback.success('management.pizzaSizes.created', { name: size.name });
        this.load();
      },
      error: error => {
        // The typed name is kept so the user can correct it or try again.
        this.creating.set(false);
        this.createErrorKey.set(this.saveErrorKey(error));
      }
    });
  }

  startRename(size: PizzaSize): void {
    this.editingId.set(size.code);
    this.renameErrorKey.set('');
    this.renameForm.reset({ name: size.name });
  }

  cancelRename(): void {
    this.editingId.set(null);
    this.renameErrorKey.set('');
  }

  rename(size: PizzaSize): void {
    if (this.renaming()) {
      return;
    }

    if (this.renameForm.invalid) {
      this.renameForm.markAllAsTouched();
      return;
    }

    this.renaming.set(true);
    this.renameErrorKey.set('');

    this.pizzaSizes.rename(size.code, this.renameForm.controls.name.value).subscribe({
      next: renamed => {
        this.renaming.set(false);
        this.editingId.set(null);
        this.feedback.success('management.pizzaSizes.renamed', { name: renamed.name });
        this.load();
      },
      error: error => {
        this.renaming.set(false);
        this.renameErrorKey.set(this.saveErrorKey(error));

        if (describeApiError(error).kind === 'notFound') {
          this.editingId.set(null);
          this.feedback.error('management.pizzaSizes.notFound');
          this.load();
        }
      }
    });
  }

  async delete(size: PizzaSize): Promise<void> {
    if (this.deletingId()) {
      return;
    }

    const confirmed = await this.confirmation.confirm({
      titleKey: 'management.pizzaSizes.deleteTitle',
      messageKey: 'management.pizzaSizes.deleteMessage',
      confirmKey: 'management.pizzaSizes.delete',
      params: { name: size.name }
    });

    if (!confirmed) {
      return;
    }

    this.deletingId.set(size.code);

    this.pizzaSizes.delete(size.code).subscribe({
      next: () => {
        this.deletingId.set(null);
        this.feedback.success('management.pizzaSizes.deleted', { name: size.name });
        this.load();
      },
      error: error => {
        this.deletingId.set(null);

        const apiError = describeApiError(error);

        if (apiError.kind === 'conflict') {
          this.feedback.error('management.pizzaSizes.inUse', { name: size.name });
        } else if (apiError.kind === 'notFound') {
          this.feedback.error('management.pizzaSizes.notFound');
          this.load();
        } else {
          this.feedback.error(apiError.messageKey);
        }
      }
    });
  }

  private saveErrorKey(error: unknown): string {
    const apiError = describeApiError(error);

    if (apiError.kind === 'conflict') {
      return 'management.pizzaSizes.nameTaken';
    }

    if (apiError.kind === 'notFound') {
      return 'management.pizzaSizes.notFound';
    }

    return apiError.messageKey;
  }
}
