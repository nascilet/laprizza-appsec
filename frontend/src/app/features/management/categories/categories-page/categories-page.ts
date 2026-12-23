import { Component, ElementRef, inject, OnInit, signal, viewChild } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { TranslocoPipe } from '@jsverse/transloco';

import { describeApiError } from '../../../../core/feedback/api-error';
import { ConfirmService } from '../../../../core/feedback/confirm.service';
import { FeedbackService } from '../../../../core/feedback/feedback.service';
import { notBlank } from '../../../../shared/forms/validators';
import { FieldError } from '../../../../shared/ui/field-error/field-error';
import { Icon } from '../../../../shared/ui/icon/icon';
import { LoadingIndicator } from '../../../../shared/ui/loading-indicator/loading-indicator';

import { CategoryService, ProductCategory } from '../category.service';
import { revealAndFocus } from '../../../../shared/forms/reveal-and-focus';

// WEB05: product categories of BCK03, used to classify the products.
// Categories referenced by products cannot be removed (409 from the back end).
@Component({
  selector: 'app-categories-page',
  standalone: true,
  imports: [ReactiveFormsModule, TranslocoPipe, FieldError, LoadingIndicator, Icon],
  templateUrl: './categories-page.html'
})
export class CategoriesPage implements OnInit {
  private readonly categoryService = inject(CategoryService);
  private readonly feedback = inject(FeedbackService);
  private readonly confirmation = inject(ConfirmService);
  private readonly fb = inject(FormBuilder);

  readonly categories = signal<ProductCategory[]>([]);
  readonly loading = signal(false);
  readonly loadErrorKey = signal('');
  readonly searchedTerm = signal('');
  readonly editing = signal<ProductCategory | null>(null);
  readonly saving = signal(false);
  readonly saveErrorKey = signal('');
  readonly deletingId = signal<string | null>(null);
  // The row being edited in place.
  readonly updating = signal(false);
  readonly editErrorKey = signal('');

  private readonly nameInput = viewChild<ElementRef<HTMLInputElement>>('nameInput');
  private readonly editInput = viewChild<ElementRef<HTMLInputElement>>('editInput');

  readonly searchForm = this.fb.nonNullable.group({ name: [''] });

  // New categories, at the top of the page.
  readonly form = this.newForm();

  // The category edited in its row.
  readonly editForm = this.newForm();

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    const term = this.searchForm.controls.name.value.trim();

    this.loading.set(true);
    this.loadErrorKey.set('');

    this.categoryService.search(term).subscribe({
      next: categories => {
        this.categories.set(categories);
        this.searchedTerm.set(term);
        this.loading.set(false);
      },
      error: error => {
        this.categories.set([]);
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
    this.form.reset();
  }

  // Edits the category in its own row, where it is.
  startEdit(category: ProductCategory): void {
    this.editing.set(category);
    this.editErrorKey.set('');
    this.editForm.reset({
      name: category.name,
      description: category.description ?? '',
      forPredefinedPizzas: category.forPredefinedPizzas ?? false
    });
    setTimeout(() => this.editInput()?.nativeElement.focus());
  }

  cancelEdit(): void {
    this.editing.set(null);
    this.editErrorKey.set('');
    this.editForm.reset();
  }

  save(): void {
    if (this.saving()) {
      return;
    }

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.saving.set(true);
    this.saveErrorKey.set('');

    this.categoryService.create(this.form.getRawValue()).subscribe({
      next: category => {
        this.saving.set(false);
        this.feedback.success('management.categories.created', { name: category.name });
        this.clearForm();
        this.load();
      },
      error: error => {
        this.saving.set(false);
        this.saveErrorKey.set(this.errorKey(error, 'management.categories.nameTaken'));
      }
    });
  }

  saveEdit(): void {
    const current = this.editing();

    if (!current || this.updating()) {
      return;
    }

    if (this.editForm.invalid) {
      this.editForm.markAllAsTouched();
      return;
    }

    const value = this.editForm.getRawValue();

    this.updating.set(true);
    this.editErrorKey.set('');

    this.categoryService.update(current.code, value).subscribe({
      next: category => {
        this.updating.set(false);
        this.feedback.success('management.categories.updated', { name: category.name });
        this.cancelEdit();
        this.load();
      },
      error: error => {
        this.updating.set(false);
        // 409 is either a repeated name or a pizza category that still has pizzas.
        const unmarkedPizzaCategory = current.forPredefinedPizzas === true && !value.forPredefinedPizzas;

        this.editErrorKey.set(this.errorKey(
          error,
          unmarkedPizzaCategory ? 'management.categories.pizzaCategoryInUse' : 'management.categories.nameTaken'
        ));
      }
    });
  }

  async delete(category: ProductCategory): Promise<void> {
    if (this.deletingId()) {
      return;
    }

    const confirmed = await this.confirmation.confirm({
      titleKey: 'management.categories.deleteTitle',
      messageKey: 'management.categories.deleteMessage',
      confirmKey: 'management.common.delete',
      params: { name: category.name }
    });

    if (!confirmed) {
      return;
    }

    this.deletingId.set(category.code);

    this.categoryService.delete(category.code).subscribe({
      next: () => {
        this.deletingId.set(null);
        this.feedback.success('management.categories.deleted', { name: category.name });

        if (this.editing()?.code === category.code) {
          this.cancelEdit();
        }

        this.load();
      },
      error: error => {
        this.deletingId.set(null);
        this.reportDeleteError(error, 'management.categories.inUse', category.name);
        this.load();
      }
    });
  }

  private newForm() {
    return this.fb.nonNullable.group({
      name: ['', [Validators.required, notBlank, Validators.minLength(2), Validators.maxLength(100)]],
      description: ['', [Validators.maxLength(500)]],
      forPredefinedPizzas: [false]
    });
  }

  private errorKey(error: unknown, conflictKey: string): string {
    const apiError = describeApiError(error);

    if (apiError.kind === 'conflict') {
      return conflictKey;
    }

    return apiError.kind === 'notFound' ? 'management.common.notFound' : apiError.messageKey;
  }

  private reportDeleteError(error: unknown, inUseKey: string, name: string): void {
    const apiError = describeApiError(error);

    if (apiError.kind === 'conflict') {
      this.feedback.error(inUseKey, { name });
    } else {
      this.feedback.error(apiError.kind === 'notFound' ? 'management.common.notFound' : apiError.messageKey);
    }
  }
}
