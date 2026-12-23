import { Component, DestroyRef, ElementRef, inject, OnInit, signal, viewChild, type WritableSignal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { TranslocoPipe } from '@jsverse/transloco';

import { describeApiError } from '../../../../core/feedback/api-error';
import { ConfirmService } from '../../../../core/feedback/confirm.service';
import { FeedbackService } from '../../../../core/feedback/feedback.service';
import { integer, notBlank } from '../../../../shared/forms/validators';
import { FieldError } from '../../../../shared/ui/field-error/field-error';
import { Icon } from '../../../../shared/ui/icon/icon';
import { LoadingIndicator } from '../../../../shared/ui/loading-indicator/loading-indicator';

import { PizzaComponentType, PizzaComponentTypeInput, PizzaComponentTypeService } from '../pizza-component-type.service';
import { revealAndFocus } from '../../../../shared/forms/reveal-and-focus';

// The maximum, when bounded, cannot be lower than the minimum.
function minNotAboveMax(group: AbstractControl): ValidationErrors | null {
  const min = group.get('minComponents')?.value;
  const max = group.get('maxComponents')?.value;
  const unbounded = group.get('unbounded')?.value;

  return !unbounded && typeof min === 'number' && typeof max === 'number' && max < min
    ? { minAboveMax: true }
    : null;
}

const EMPTY_TYPE = { name: '', assemblyOrder: null, minComponents: 0, maxComponents: null, unbounded: false };

// WEB05: pizza component types of BCK07. Each type defines its assembly
// order (unique), and the minimum and maximum (possibly unbounded) number of
// components of that type in a pizza. Types referenced by products cannot be
// removed (409 from the back end).
@Component({
  selector: 'app-pizza-component-types-page',
  standalone: true,
  imports: [ReactiveFormsModule, TranslocoPipe, FieldError, LoadingIndicator, Icon],
  templateUrl: './pizza-component-types-page.html'
})
export class PizzaComponentTypesPage implements OnInit {
  private readonly service = inject(PizzaComponentTypeService);
  private readonly feedback = inject(FeedbackService);
  private readonly confirmation = inject(ConfirmService);
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);

  readonly types = signal<PizzaComponentType[]>([]);
  readonly loading = signal(false);
  readonly loadErrorKey = signal('');
  readonly searchedTerm = signal('');

  readonly editing = signal<PizzaComponentType | null>(null);
  readonly saving = signal(false);
  readonly saveErrorKey = signal('');
  readonly deletingId = signal<string | null>(null);
  // The row being edited in place.
  readonly updating = signal(false);
  readonly editErrorKey = signal('');

  private readonly nameInput = viewChild<ElementRef<HTMLInputElement>>('nameInput');
  private readonly editInput = viewChild<ElementRef<HTMLInputElement>>('editInput');

  readonly searchForm = this.fb.nonNullable.group({ name: [''] });

  // New types, at the top of the page.
  readonly form = this.newForm();

  // The type edited in its row.
  readonly editForm = this.newForm();

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    const term = this.searchForm.controls.name.value.trim();

    this.loading.set(true);
    this.loadErrorKey.set('');

    this.service.search(term).subscribe({
      next: types => {
        this.types.set([...types].sort((a, b) => a.assemblyOrder - b.assemblyOrder));
        this.searchedTerm.set(term);
        this.loading.set(false);
      },
      error: error => {
        this.types.set([]);
        this.loadErrorKey.set(describeApiError(error).messageKey);
        this.loading.set(false);
      }
    });
  }

  clearSearch(): void {
    this.searchForm.reset();
    this.load();
  }

  focusForm(): void {
    revealAndFocus(this.nameInput()?.nativeElement);
  }

  clearForm(): void {
    this.saveErrorKey.set('');
    this.form.reset(EMPTY_TYPE);
  }

  // Edits the type in its own row, where it is.
  startEdit(type: PizzaComponentType): void {
    this.editing.set(type);
    this.editErrorKey.set('');
    this.editForm.reset({
      name: type.name,
      assemblyOrder: type.assemblyOrder,
      minComponents: type.minComponents ?? 0,
      maxComponents: type.maxComponents ?? null,
      unbounded: type.maxComponents === null || type.maxComponents === undefined
    });
    setTimeout(() => this.editInput()?.nativeElement.focus());
  }

  cancelEdit(): void {
    this.editing.set(null);
    this.editErrorKey.set('');
    this.editForm.reset(EMPTY_TYPE);
  }

  save(): void {
    if (this.saving()) {
      return;
    }

    const input = this.inputOf(this.form, this.saveErrorKey);

    if (!input) {
      return;
    }

    this.saving.set(true);
    this.saveErrorKey.set('');

    this.service.create(input).subscribe({
      next: type => {
        this.saving.set(false);
        this.feedback.success('management.componentTypes.created', { name: type.name });
        this.clearForm();
        this.load();
      },
      error: error => {
        // The typed values are kept so they can be corrected.
        this.saving.set(false);
        this.saveErrorKey.set(this.errorKey(error));
      }
    });
  }

  saveEdit(): void {
    const current = this.editing();

    if (!current || this.updating()) {
      return;
    }

    const input = this.inputOf(this.editForm, this.editErrorKey);

    if (!input) {
      return;
    }

    this.updating.set(true);
    this.editErrorKey.set('');

    this.service.update(current.code, input).subscribe({
      next: type => {
        this.updating.set(false);
        this.feedback.success('management.componentTypes.updated', { name: type.name });
        this.cancelEdit();
        this.load();
      },
      error: error => {
        this.updating.set(false);
        this.editErrorKey.set(this.errorKey(error));
      }
    });
  }

  async delete(type: PizzaComponentType): Promise<void> {
    if (this.deletingId()) {
      return;
    }

    const confirmed = await this.confirmation.confirm({
      titleKey: 'management.componentTypes.deleteTitle',
      messageKey: 'management.componentTypes.deleteMessage',
      confirmKey: 'management.common.delete',
      params: { name: type.name }
    });

    if (!confirmed) {
      return;
    }

    this.deletingId.set(type.code);

    this.service.delete(type.code).subscribe({
      next: () => {
        this.deletingId.set(null);
        this.feedback.success('management.componentTypes.deleted', { name: type.name });

        if (this.editing()?.code === type.code) {
          this.cancelEdit();
        }

        this.load();
      },
      error: error => {
        this.deletingId.set(null);

        const apiError = describeApiError(error);

        if (apiError.kind === 'conflict') {
          this.feedback.error('management.componentTypes.inUse', { name: type.name });
        } else {
          this.feedback.error(apiError.kind === 'notFound' ? 'management.common.notFound' : apiError.messageKey);
          this.load();
        }
      }
    });
  }

  private newForm() {
    const form = this.fb.group(
      {
        name: this.fb.nonNullable.control('', [Validators.required, notBlank]),
        assemblyOrder: this.fb.control<number | null>(null, [Validators.required, Validators.min(1), integer]),
        minComponents: this.fb.control<number | null>(0, [Validators.required, Validators.min(0), integer]),
        maxComponents: this.fb.control<number | null>(null, [Validators.min(0), integer]),
        unbounded: this.fb.nonNullable.control(false)
      },
      { validators: minNotAboveMax }
    );

    // An unbounded type has no maximum to type in.
    form.controls.unbounded.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(unbounded => {
        const max = form.controls.maxComponents;

        if (unbounded) {
          max.setValue(null);
          max.disable();
        } else {
          max.enable();
        }
      });

    return form;
  }

  // The request of a valid form, or null after showing what is missing.
  private inputOf(form: ReturnType<PizzaComponentTypesPage['newForm']>, errorKey: WritableSignal<string>): PizzaComponentTypeInput | null {
    const value = form.getRawValue();
    const missingMax = !value.unbounded && value.maxComponents === null;

    if (form.invalid || missingMax) {
      form.markAllAsTouched();
      errorKey.set(missingMax ? 'management.componentTypes.maxRequired' : '');
      return null;
    }

    return {
      name: value.name,
      assemblyOrder: value.assemblyOrder as number,
      minComponents: value.minComponents as number,
      maxComponents: value.unbounded ? null : value.maxComponents
    };
  }

  private errorKey(error: unknown): string {
    const apiError = describeApiError(error);

    return apiError.kind === 'conflict'
      ? 'management.componentTypes.orderTaken'
      : apiError.kind === 'notFound' ? 'management.common.notFound' : apiError.messageKey;
  }
}
