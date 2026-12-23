import { Component, computed, input } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl } from '@angular/forms';
import { TranslocoPipe } from '@jsverse/transloco';
import { startWith, switchMap } from 'rxjs';

interface FieldErrorMessage {
  key: string;
  params?: Record<string, unknown>;
}

// WEB04: explains, next to the field, how to correct an invalid value.
@Component({
  selector: 'app-field-error',
  standalone: true,
  imports: [TranslocoPipe],
  template: `
    @if (message(); as error) {
      <span class="field-error" [id]="errorId()">
        {{ error.key | transloco: error.params }}
      </span>
    }
  `,
  styles: `
    .field-error {
      display: block;
      margin-top: 6px;
      color: var(--lp-danger);
      font-size: 12px;
    }
  `
})
export class FieldError {
  readonly control = input.required<AbstractControl>();
  readonly errorId = input.required<string>();

  // Value, status and touched changes, so the message follows the control.
  private readonly controlEvents = toSignal(
    toObservable(this.control).pipe(
      switchMap(control => control.events.pipe(startWith(null)))
    )
  );

  readonly message = computed<FieldErrorMessage | null>(() => {
    this.controlEvents();
    const control = this.control();

    if (!control.invalid || !(control.touched || control.dirty)) {
      return null;
    }

    const errors = control.errors ?? {};

    if (errors['required'] || errors['blank']) {
      return { key: 'forms.errors.required' };
    }

    if (errors['maxlength']) {
      return {
        key: 'forms.errors.maxLength',
        params: { max: errors['maxlength'].requiredLength }
      };
    }

    if (errors['min']) {
      return {
        key: 'forms.errors.min',
        params: { min: errors['min'].min }
      };
    }

    if (errors['integer']) {
      return { key: 'forms.errors.integer' };
    }

    return { key: 'forms.errors.invalid' };
  });
}
