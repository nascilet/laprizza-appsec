import type { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

// BCK12: the delivery marker is an uppercase M followed by 01-99 (M01-M99).
// Same pattern as the back end (domain/order/DeliveryMarker.js). The value is
// only trimmed, never upper-cased: "m07" is rejected, as in the API.
export const DELIVERY_MARKER_PATTERN = /^M(0[1-9]|[1-9][0-9])$/;

export function isValidDeliveryMarker(value: string | null | undefined): boolean {
  return typeof value === 'string' && DELIVERY_MARKER_PATTERN.test(value.trim());
}

export const deliveryMarkerValidator: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
  const value = control.value as string | null;

  if (value === null || value.trim() === '') {
    return { required: true };
  }

  return isValidDeliveryMarker(value) ? null : { deliveryMarker: true };
};
