import { FormControl } from '@angular/forms';
import { describe, expect, it } from 'vitest';

import { deliveryMarkerValidator, isValidDeliveryMarker } from './delivery-marker';

// WEB08 / BCK12: the same marker rule as the API (M01-M99).
describe('delivery marker', () => {
  it.each(['M01', 'M07', 'M10', 'M99', ' M42 '])('accepts %s', value => {
    expect(isValidDeliveryMarker(value)).toBe(true);
  });

  it.each(['M00', 'm07', 'M7', 'M100', 'MA1', '07', '', 'M 07'])('rejects "%s"', value => {
    expect(isValidDeliveryMarker(value)).toBe(false);
  });

  it('asks for a marker when the field is empty and explains a malformed one', () => {
    expect(deliveryMarkerValidator(new FormControl(''))).toEqual({ required: true });
    expect(deliveryMarkerValidator(new FormControl('M00'))).toEqual({ deliveryMarker: true });
    expect(deliveryMarkerValidator(new FormControl('M07'))).toBeNull();
  });
});
