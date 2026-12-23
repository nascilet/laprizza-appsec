import { AbstractControl, ValidationErrors } from '@angular/forms';

// Rejects values made only of spaces, which the back end trims to empty.
export function notBlank(control: AbstractControl): ValidationErrors | null {
  const value = control.value;

  return typeof value === 'string' && value.length > 0 && !value.trim()
    ? { blank: true }
    : null;
}

// Rejects numbers with decimal places, such as stock units.
export function integer(control: AbstractControl): ValidationErrors | null {
  const value = control.value;

  return typeof value === 'number' && !Number.isInteger(value)
    ? { integer: true }
    : null;
}
