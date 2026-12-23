import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 64;

export const passwordPolicy: ValidatorFn = (
  control: AbstractControl
): ValidationErrors | null => {
  const value = control.value;

  if (typeof value !== 'string' || value === '') {
    return null;
  }

  const length = [...value].length;

  if (length < PASSWORD_MIN_LENGTH) {
    return { passwordTooShort: { min: PASSWORD_MIN_LENGTH } };
  }

  if (length > PASSWORD_MAX_LENGTH) {
    return { passwordTooLong: { max: PASSWORD_MAX_LENGTH } };
  }

  if (!value.trim()) {
    return { passwordBlank: true };
  }

  return null;
};

export function passwordsMatch(
  passwordField: string,
  confirmationField: string
): ValidatorFn {
  return (group: AbstractControl): ValidationErrors | null => {
    const password = group.get(passwordField)?.value;
    const confirmation = group.get(confirmationField)?.value;

    if (!confirmation) {
      return null;
    }

    return password === confirmation ? null : { passwordsMismatch: true };
  };
}
